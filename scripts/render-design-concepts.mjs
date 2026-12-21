import { chromium } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const browser = await chromium.launch();
try {
  for (const concept of ["atelier", "studio", "notes"]) {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      await page.goto(`${pathToFileURL(resolve("docs/ui-audit/concepts/index.html"))}?concept=${concept}`);
      await page.screenshot({ path: `docs/ui-audit/concepts/${concept}-${width}.png`, fullPage: true });
      await page.close();
    }
  }
} finally { await browser.close(); }
console.log("Rendered three dashboard, lesson and mobile navigation concepts.");
