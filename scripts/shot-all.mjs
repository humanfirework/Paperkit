// Full screenshot capture for visual verification of all key views.
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173/';

const SHOTS = [
  { name: 'home.png', route: '', viewport: { width: 1440, height: 900 } },
  { name: 'palette.png', route: '', viewport: { width: 1440, height: 900 }, openPalette: true },
  { name: 'home-mobile.png', route: '', viewport: { width: 390, height: 844 } },
  { name: 'workflows.png', route: '#paperkit/module/workflows', viewport: { width: 1440, height: 900 }, freezeAnimations: true },
  { name: 'ai-assistant.png', route: '#paperkit/module/ai-assistant', viewport: { width: 1440, height: 900 } },
  { name: 'plugins.png', route: '#paperkit/module/plugins-center', viewport: { width: 1440, height: 900 } },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({
  headless: true,
  // Optional: PW_CHANNEL=msedge reuses a system browser instead of the bundled Chromium.
  channel: process.env.PW_CHANNEL || undefined,
});
const allErrors = [];

try {
  for (const shot of SHOTS) {
    const context = await browser.newContext({
      viewport: shot.viewport,
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(String(err)));

    const url = BASE + (shot.route ?? '');
    console.log(`[${shot.name}] -> ${url}`);
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => {
      console.warn(`  goto warning: ${e.message}`);
    });
    await sleep(2200);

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
      await page.keyboard.press('Control+k').catch(() => {});
      await sleep(600);
      await page.keyboard.type('image', { delay: 50 }).catch(() => {});
      await sleep(900);
    }

    const outPath = resolve('screenshots', shot.name);
    try {
      await page.screenshot({ path: outPath, fullPage: false, timeout: 20000 });
      console.log(`  saved ${outPath}`);
    } catch (e) {
      console.warn(`  screenshot failed: ${e.message}`);
      try {
        await page.screenshot({ path: outPath, fullPage: false, timeout: 5000, animations: 'disabled' });
        console.log(`  saved (fallback) ${outPath}`);
      } catch (e2) {
        console.warn(`  fallback also failed: ${e2.message}`);
      }
    }
    console.log(`  console errors: ${consoleErrors.length}`);
    if (consoleErrors.length) {
      consoleErrors.slice(0, 3).forEach((e) => console.log('    ERR:', e));
      allErrors.push(...consoleErrors);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
console.log('---');
console.log(`total console errors across all shots: ${allErrors.length}`);
