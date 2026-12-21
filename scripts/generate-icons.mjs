// One-off script: rasterizes public/icons/icon.svg into the PNG sizes a
// PWA manifest needs. Run with `node scripts/generate-icons.mjs` whenever
// the source SVG changes. Not part of the build pipeline (no dependency on
// sharp is declared in package.json; this reuses whatever copy Next.js
// already vendors for its own image optimizer, so it may not be available
// in every environment).
import sharp from "sharp";
import { readFileSync } from "node:fs";
import path from "node:path";

const svg = readFileSync(path.resolve("public/icons/icon.svg"));
// Separate source, not a resize-time flag: a maskable icon's artwork has to
// sit inside the ~80%-diameter safe zone platforms use when applying their
// own mask shape (circle, squircle, ...), or the mark gets clipped. The
// "any"-purpose icon can safely be full-bleed instead.
const maskableSvg = readFileSync(path.resolve("public/icons/icon-maskable.svg"));

const targets = [
  { file: "icon-192.png", size: 192, source: svg },
  { file: "icon-512.png", size: 512, source: svg },
  { file: "maskable-512.png", size: 512, source: maskableSvg },
];

for (const t of targets) {
  const out = path.resolve("public/icons", t.file);
  let pipeline = sharp(t.source, { density: 384 }).resize(t.size, t.size);
  await pipeline.png().toFile(out);
  console.log("wrote", out);
}
