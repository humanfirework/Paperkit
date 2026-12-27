// scripts/screenshot.mjs
// Capture screenshots of Nexus at multiple routes for visual verification.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const OUT_DIR = resolve('screenshots');
mkdirSync(OUT_DIR, { recursive: true });

const BASE = process.env.BASE_URL ?? 'http://localhost:5173/';

const SHOTS = [
  { name: 'home.png', route: '', viewport: { width: 1440, height: 900 } },
  { name: 'palette.png', route: '', viewport: { width: 1440, height: 900 }, openPalette: true },
  { name: 'workflows.png', route: '#paperkit/module/workflows', viewport: { width: 1440, height: 900 }, freezeAnimations: true },
  { name: 'ai-assistant.png', route: '#paperkit/module/ai-assistant', viewport: { width: 1440, height: 900 } },
  { name: 'plugins.png', route: '#paperkit/module/plugins-center', viewport: { width: 1440, height: 900 } },
  { name: 'home-mobile.png', route: '', viewport: { width: 390, height: 844 } },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ headless: true });

try {
  for (const shot of SHOTS) {
    const context = await browser.newContext({
      viewport: shot.viewport,
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    const url = BASE + (shot.route ?? '');
    console.log(`[${shot.name}] -> ${url}`);
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => {
      console.warn(`  goto warning: ${e.message}`);
    });
    // Give React/3D/particles time to paint.
    await sleep(1800);

    // For routes with continuous animation (e.g. React Flow's viewport
    // interpolation, particle fields), freeze all CSS animations/transitions
    // so Playwright's screenshot can settle. We inject a style tag that
    // disables them globally without touching the React tree.
    if (shot.freezeAnimations) {
      await page.addStyleTag({
        content: `
          *, *::before, *::after {
            animation: none !important;
            transition: none !important;
            animation-duration: 0s !important;
            transition-duration: 0s !important;
          }
          canvas { pointer-events: none !important; }
        `,
      }).catch(() => {});
      await sleep(400);
    }

    if (shot.openPalette) {
      // The most reliable way to open the palette is to click Home's
      // "Quick launch" quick-action button — its onClick calls
      // useCommandPalette.open() directly. Dispatching a synthetic Ctrl+K
      // keydown doesn't always trigger the React-level window listener in
      // headless Chromium, so we fall back to a real click.
      const opened = await page.evaluate(() => {
        // Find the quick-action tile whose text matches the i18n label for
        // home.qaPalette ("快速启动" / "Quick launch"). The label sits in
        // a button somewhere in the hero region.
        const buttons = Array.from(document.querySelectorAll('button'));
        const target = buttons.find((b) => {
          const txt = (b.textContent ?? '').replace(/\s+/g, ' ').trim();
          return /快速启动|Quick launch/i.test(txt);
        });
        if (target) {
          target.click();
          return true;
        }
        // Fallback: dispatch Ctrl+K.
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }),
        );
        return false;
      }).catch(() => false);
      await sleep(800);
      // If the click path failed, try keyboard.press as a last resort.
      if (!opened) {
        await page.keyboard.press('Control+k').catch(() => {});
        await sleep(700);
      }
      // Type a sample query to show inline + fallback behavior.
      await page.keyboard.type('base64', { delay: 40 }).catch(() => {});
      await sleep(900);
    }

    const outPath = resolve(OUT_DIR, shot.name);
    mkdirSync(dirname(outPath), { recursive: true });
    try {
      await page.screenshot({ path: outPath, fullPage: false, timeout: 20000 });
      console.log(`  saved ${outPath}`);
    } catch (e) {
      console.warn(`  screenshot failed: ${e.message}`);
      // Fallback: try a quick screenshot without waiting for animations.
      try {
        await page.screenshot({ path: outPath, fullPage: false, timeout: 5000, animations: 'disabled' });
        console.log(`  saved (fallback) ${outPath}`);
      } catch (e2) {
        console.warn(`  fallback also failed: ${e2.message}`);
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
}
console.log('done');
