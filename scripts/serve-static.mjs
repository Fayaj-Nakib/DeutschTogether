// Serves the static-export production build (`npm run build`'s `out/`
// directory) on a local HTTP port, for running the Playwright E2E suite
// against prebuilt production output instead of the Next.js dev server --
// see docs/TESTING.md's "End-to-end browser tests against the production
// build" section for why this matters: several investigated E2E flakes this
// project hit (a forced full-page reload on first navigation to a
// recently-invalidated route; per-route on-demand compile latency) are
// Turbopack dev-server-only behaviour that does not exist once the app is a
// prebuilt static export, which is exactly what every real deployment of
// this app actually serves (docs/DEPLOYMENT.md).
//
// Deliberately zero dependencies (no `serve`/`http-server`/etc. added to
// package.json for what is test-only tooling) -- just Node's built-in
// `http`/`fs`/`path`, mirroring the handful of conventions a static host
// (Netlify, Cloudflare Pages, GitHub Pages) applies to a Next.js static
// export: a path with no file extension resolves to `<path>.html` (Next's
// "clean URLs" export shape -- confirmed against this project's own `out/`
// directory: `/dashboard` has no `out/dashboard/index.html`, the real file
// is `out/dashboard.html`), `/` resolves to `index.html`, everything else
// (`_next/static/...`, images, fonts) is served byte-for-byte with a
// content-type guessed from its extension, and a 404 serves `out/404.html`
// with a real 404 status rather than silently falling back to `index.html`
// (this is a static multi-page export, not a client-routed SPA that needs a
// catch-all rewrite).
import { createServer } from "node:http";
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, "..", "out");
const port = Number(process.env.PORT || process.env.E2E_PORT || 3417);

if (!existsSync(outDir)) {
  console.error(`\n${outDir} does not exist -- run "npm run build" first.\n`);
  process.exit(1);
}

// NETLIFY_HEADERS=1 applies the [[headers]] rules from netlify.toml, so the E2E
// suite can run under the same Content-Security-Policy and security headers as
// production. CSP_CONNECT_EXTRA adds origins to connect-src (for example the
// local Supabase API, http://127.0.0.1:54321). This checks the configuration
// locally; it does not prove what Netlify actually sends.
function readNetlifyHeaderRules() {
  const toml = readFileSync(path.join(__dirname, "..", "netlify.toml"), "utf8");
  const rules = [];
  for (const block of toml.split(/^\[\[headers\]\]\s*$/m).slice(1)) {
    const pattern = block.match(/^\s*for\s*=\s*"([^"]+)"/m)?.[1];
    const values = block.split(/^\s*\[headers\.values\]\s*$/m)[1] ?? "";
    const headers = {};
    for (const [, key, value] of values.split(/^\s*\[/m)[0].matchAll(/^\s*([A-Za-z-]+)\s*=\s*"([^"]*)"\s*$/gm)) headers[key] = value;
    if (pattern) rules.push({ pattern, headers });
  }
  return rules;
}
const headerRules = process.env.NETLIFY_HEADERS === "1" ? readNetlifyHeaderRules() : [];
const connectExtra = process.env.CSP_CONNECT_EXTRA || "";
function headersFor(urlPath) {
  const p = urlPath.split("?")[0];
  const out = {};
  for (const { pattern, headers } of headerRules) {
    const matches = pattern.endsWith("*") ? p.startsWith(pattern.slice(0, -1)) : p === pattern;
    if (matches) Object.assign(out, headers);
  }
  if (out["Content-Security-Policy"] && connectExtra) {
    out["Content-Security-Policy"] = out["Content-Security-Policy"].replace(/connect-src ([^;]*)/, (_, v) => `connect-src ${v} ${connectExtra}`);
  }
  return out;
}

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
};

// Next's client router prefetches an RSC "flight" payload for soft
// (client-side) navigations using a flat, dot-encoded file name, e.g. it
// requests /dashboard/__next.!KGFwcCk.dashboard.__PAGE__.txt -- but the
// static export actually writes that payload nested under a directory,
// e.g. out/dashboard/__next.!KGFwcCk/dashboard/__PAGE__.txt (a route-group
// segment like "!KGFwcCk" gets its own directory level on disk that the
// flat request path just dot-joins instead of slash-joins; a route
// outside any group, e.g. /login, instead nests one level less:
// out/login/__next.login/__PAGE__.txt). Serving a 404 here makes Next's
// router silently fall back to a full hard navigation, which produces
// exactly the "element was detached from the DOM" flakiness this server
// exists to rule out. Rather than reverse-engineer Next's internal name
// encoding, just search the route's own output directory for the real
// nested file once a flat lookup misses -- every route has exactly one
// file with each such basename under its `__next.*` subtree.
function findNestedPayload(dir, filename) {
  if (!existsSync(dir)) return null;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === filename) return full;
    if (entry.isDirectory()) {
      const nested = findNestedPayload(full, filename);
      if (nested) return nested;
    }
  }
  return null;
}

function resolveFile(urlPath) {
  // Strip query string/hash -- the app's own client-side code reads
  // location.search; the static server only needs the path.
  let p = decodeURIComponent(urlPath.split("?")[0].split("#")[0]);
  if (p === "/") p = "/index.html";

  const direct = path.join(outDir, p);
  const relative = path.relative(outDir, direct);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  if (existsSync(direct) && statSync(direct).isFile()) return direct;

  // Next's static export writes a clean-URL route (e.g. /dashboard) as
  // dashboard.html, not dashboard/index.html -- try that shape next,
  // trying both with and without a trailing slash.
  const withoutTrailingSlash = p.endsWith("/") ? p.slice(0, -1) : p;
  const asHtml = path.join(outDir, `${withoutTrailingSlash}.html`);
  if (existsSync(asHtml) && statSync(asHtml).isFile()) return asHtml;

  const segments = withoutTrailingSlash.split("/").filter(Boolean);
  const last = segments[segments.length - 1] || "";
  if (last.startsWith("__next.") && last.endsWith(".txt")) {
    const routeDir = path.join(outDir, ...segments.slice(0, -1));
    const relativeRouteDir = path.relative(outDir, routeDir);
    if (relativeRouteDir.startsWith("..") || path.isAbsolute(relativeRouteDir)) return null;
    const marker = last.slice("__next.".length, -".txt".length).split(".").pop();
    const found = findNestedPayload(routeDir, `${marker}.txt`);
    if (found) return found;
  }

  return null;
}

const server = createServer((req, res) => {
  let file;
  try {
    file = resolveFile(req.url);
  } catch {
    res.writeHead(400);
    res.end("Bad request");
    return;
  }
  if (!file) {
    const notFound = path.join(outDir, "404.html");
    res.writeHead(404, { ...headersFor(req.url), "Content-Type": "text/html; charset=utf-8" });
    if (existsSync(notFound)) createReadStream(notFound).pipe(res);
    else res.end("404 Not Found");
    return;
  }
  const ext = path.extname(file);
  res.writeHead(200, { ...headersFor(req.url), "Content-Type": CONTENT_TYPES[ext] || "application/octet-stream" });
  createReadStream(file).pipe(res);
});

server.listen(port, "127.0.0.1", () => {
  // Playwright's webServer / this project's E2E helpers look for a line
  // confirming readiness before navigating.
  console.log(`Serving ${outDir} at http://localhost:${port} (production static export)`);
  if (headerRules.length) console.log(`Applying ${headerRules.length} netlify.toml header rule(s)${connectExtra ? ` (+ connect-src ${connectExtra})` : ""}`);
});
