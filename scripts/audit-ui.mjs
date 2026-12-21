// Local-only, reproducible screenshots, layout/axe checks and lab measurements.
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { signUpAndOnboard, freshEmail, adminTestClient, promoteToAdminByEmail } from "../tests/e2e/helpers.js";

const stage = process.argv[2] || "final";
if (!["baseline", "final"].includes(stage)) throw new Error("Use baseline or final");
const baseURL = process.env.E2E_BASE_URL || "http://localhost:3418";
for (const url of [baseURL, process.env.SUPABASE_URL]) {
  if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Audit is localhost-only");
}
const directory = `docs/ui-audit/${stage}`;
mkdirSync(directory, { recursive: true });
const report = { stage, capturedAt: new Date().toISOString(), checks: [], performance: [], assets: {} };
function assets(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) assets(path);
    else {
      const extension = entry.name.split(".").pop();
      report.assets[extension] = (report.assets[extension] || 0) + statSync(path).size;
    }
  }
}
assets("out/_next/static");
const browser = await chromium.launch();
const admin = adminTestClient();
const email = freshEmail(`visual-${stage}`);
let userId;
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await signUpAndOnboard(page, { displayName: "Local Audit Learner", email });
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  userId = users.users.find((u) => u.email === email)?.id;
  const lessonURL = await page.getByRole("link", { name: "Start lesson", exact: true }).getAttribute("href");
  const state = await context.storageState();
  const routes = stage === "baseline" ? ["dashboard", "lesson", "learn", "practice", "settings"]
    : ["dashboard", "lesson", "learn", "practice", "vocabulary", "grammar", "groups", "assessments", "progress", "resources", "settings", "admin"];
  if (stage === "final") await promoteToAdminByEmail(email);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => localStorage.setItem("theme", theme), theme);
      for (const route of routes) {
        await page.goto(route === "lesson" ? lessonURL : `/${route}`);
        await page.locator("main h1").waitFor();
        await page.evaluate(() => document.fonts.ready);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        const violations = stage === "final" ? (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map(({ id, impact, nodes }) => ({ id, impact, nodes: nodes.map((n) => ({ target: n.target, summary: n.failureSummary })) })) : [];
        report.checks.push({ route, width, theme, overflow, violations });
        await page.screenshot({ path: `${directory}/${route}-${width}-${theme}.png`, fullPage: true });
        if (route === "dashboard" && width === 390) {
          await page.getByRole("button", { name: "Open navigation" }).click();
          await page.screenshot({ path: `${directory}/navigation-${width}-${theme}.png`, fullPage: true });
          await page.keyboard.press("Escape");
        }
      }
    }
  }
  if (stage === "final") {
    for (const width of [320, 360, 390, 430, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of ["dashboard", "lesson", "settings", "admin"]) {
        await page.goto(route === "lesson" ? lessonURL : `/${route}`);
        await page.locator("main h1").waitFor();
        report.checks.push({ route, width, theme: "dark", overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1) });
      }
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    report.reducedMotion = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  await context.close();
  for (const width of [390, 1440]) {
    for (const theme of ["light", "dark"]) {
      const publicContext = await browser.newContext({ baseURL, viewport: { width, height: 1000 }, colorScheme: theme });
      const publicPage = await publicContext.newPage();
      for (const route of stage === "baseline" ? ["/", "/login"] : ["/", "/login", "/signup", "/forgot-password", "/reset-password"]) {
        await publicPage.goto(route);
        await publicPage.locator("h1, [data-slot=card-title]").first().waitFor();
        await publicPage.evaluate(() => document.fonts.ready);
        const violations = stage === "final" ? (await new AxeBuilder({ page: publicPage }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map(({ id, impact, nodes }) => ({ id, impact, nodes: nodes.map((n) => ({ target: n.target, summary: n.failureSummary })) })) : [];
        report.checks.push({ route, width, theme, overflow: await publicPage.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), violations });
        await publicPage.screenshot({ path: `${directory}/${route === "/" ? "landing" : route.slice(1)}-${width}-${theme}.png`, fullPage: true });
      }
      await publicContext.close();
    }
  }
  for (const route of ["/", "/dashboard"]) {
    for (let sample = 0; sample < 3; sample++) {
      const perfContext = await browser.newContext({ baseURL, storageState: route === "/" ? undefined : state, serviceWorkers: "block", viewport: { width: 390, height: 844 } });
      const perfPage = await perfContext.newPage();
      const cdp = await perfContext.newCDPSession(perfPage);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await perfPage.addInitScript(() => {
        window.auditMetrics = { lcp: 0, cls: 0 };
        new PerformanceObserver((list) => { for (const e of list.getEntries()) window.auditMetrics.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.auditMetrics.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
      });
      await perfPage.goto(route);
      await perfPage.locator("h1").waitFor();
      if (route === "/dashboard") await perfPage.getByRole("link", { name: "Start lesson", exact: true }).waitFor();
      await perfPage.evaluate(() => document.fonts.ready);
      report.performance.push({ route, sample, ...(await perfPage.evaluate(() => ({ ...window.auditMetrics, readyMs: performance.now(), transferBytes: performance.getEntriesByType("resource").reduce((n, r) => n + r.transferSize, 0), domNodes: document.querySelectorAll("*").length }))) });
      await perfContext.close();
    }
  }
} finally {
  writeFileSync(`${directory}/measurements.json`, JSON.stringify(report, null, 2));
  if (userId) await admin.auth.admin.deleteUser(userId);
  await admin.from("beta_invitations").delete().eq("email", email);
  await browser.close();
}
const failures = report.checks.filter((c) => c.overflow || c.violations?.length);
console.log(JSON.stringify({ stage, checks: report.checks.length, failures, performance: report.performance, assets: report.assets }, null, 2));
if (failures.length) process.exitCode = 1;
