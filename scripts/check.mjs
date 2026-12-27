// scripts/check.mjs
// Visit each route, capture console errors + page title + body text snippet.
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173/';

const ROUTES = [
  { name: 'home', route: '' },
  { name: 'palette', route: '', openPalette: true },
  { name: 'workflows', route: '#paperkit/module/workflows' },
  { name: 'ai-assistant', route: '#paperkit/module/ai-assistant' },
  { name: 'plugins', route: '#paperkit/module/plugins-center' },
  { name: 'pdf-tools', route: '#paperkit/module/pdf-tools' },
  { name: 'docs', route: '#paperkit/module/docs' },
  { name: 'sheets', route: '#paperkit/module/sheets' },
  { name: 'screenshot', route: '#paperkit/module/screenshot' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ headless: true });

try {
  for (const r of ROUTES) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const errors = [];
    const warnings = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
      else if (m.type() === 'warning') warnings.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));

    const url = BASE + (r.route ?? '');
    console.log(`\n=== [${r.name}] ${url} ===`);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((e) => {
      console.warn(`  goto warning: ${e.message}`);
    });
    await sleep(2200);

    if (r.openPalette) {
      await page.keyboard.press('Control+k').catch(() => {});
      await sleep(800);
      await page.keyboard.type('base64', { delay: 40 }).catch(() => {});
      await sleep(600);
    }

    const title = await page.title();
    const bodyText = (await page.evaluate(() => document?.body?.innerText?.slice(0, 400) ?? '')).replace(/\s+/g, ' ').trim();
    const hasCanvas = await page.evaluate(() => document.querySelectorAll('canvas').length);
    const hasReactRoot = await page.evaluate(() => !!document.getElementById('root')?.children?.length);

    console.log(`  title: ${title}`);
    console.log(`  react root populated: ${hasReactRoot}`);
    console.log(`  canvas count: ${hasCanvas}`);
    console.log(`  body snippet: ${bodyText.slice(0, 280)}`);
    console.log(`  errors (${errors.length}):`);
    errors.slice(0, 12).forEach((e) => console.log(`    - ${e}`));
    if (warnings.length) {
      console.log(`  warnings (${warnings.length}, first 5):`);
      warnings.slice(0, 5).forEach((w) => console.log(`    - ${w}`));
    }
    await context.close();
  }
} finally {
  await browser.close();
}
