// scripts/probe-palette.mjs
// Verify the command palette opens via the dispatched Ctrl+K keydown.
import { chromium } from 'playwright';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' }).catch(() => {});
await sleep(2000);

const before = await page.evaluate(() => ({
  paletteOpen: (window).__nexusPaletteOpen ?? null,
  hasPaletteRole: !!document.querySelector('[role="dialog"][aria-label*="palette" i], [role="dialog"][aria-label*="命令" i], [aria-modal="true"]'),
  bodyText: (document.body.innerText ?? '').slice(0, 200).replace(/\s+/g, ' '),
}));

await page.evaluate(() => {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }),
  );
});
await sleep(800);

const after = await page.evaluate(() => ({
  hasPaletteRole: !!document.querySelector('[role="dialog"][aria-label*="palette" i], [role="dialog"][aria-label*="命令" i], [aria-modal="true"]'),
  bodyText: (document.body.innerText ?? '').slice(0, 400).replace(/\s+/g, ' '),
  // Look for the palette's typical input placeholder text.
  hasSearchInput: !!document.querySelector('input[placeholder*="搜索" i], input[placeholder*="Search" i]'),
}));

console.log('BEFORE:', JSON.stringify(before, null, 2));
console.log('AFTER :', JSON.stringify(after, null, 2));

await page.keyboard.type('base64', { delay: 40 });
await sleep(800);

const typed = await page.evaluate(() => ({
  bodyText: (document.body.innerText ?? '').slice(0, 600).replace(/\s+/g, ' '),
}));
console.log('TYPED :', JSON.stringify(typed, null, 2));

await browser.close();
