// One-off script: rasterizes public/icons/icon.svg into the PNG sizes a
// PWA manifest needs. Run with `node scripts/generate-icons.mjs` whenever
// the source SVG changes. Not part of the build pipeline (no dependency on
// sharp is declared in package.json; this reuses whatever copy Next.js
// already vendors for its own image optimizer, so it may not be available
// in every environment).
import sharp from "sharp";
import { readFileSync } from "node:fs";
import path from "node:path";

const svgPath = path.resolve("public/icons/icon.svg");
const svg = readFileSync(svgPath);

const targets = [
  { file: "icon-192.png", size: 192 },
  { file: "icon-512.png", size: 512 },
  { file: "maskable-512.png", size: 512, padding: true },
];

for (const t of targets) {
  const out = path.resolve("public/icons", t.file);
  let pipeline = sharp(svg, { density: 384 }).resize(t.size, t.size);
  await pipeline.png().toFile(out);
  console.log("wrote", out);
}
