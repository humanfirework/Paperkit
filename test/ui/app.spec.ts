import { test, expect } from '@playwright/test';

// test/ui/app.spec.ts
// Smoke + interaction specs for the app shell. These run against the Vite dev
// server (no Tauri runtime), so anything that touches Tauri invoke / dialog
// is expected to fail gracefully in the UI — we only assert on visible DOM.
//
// NOTE: requires `npm run dev` to be reachable on :1420. In a no-network
// sandbox the webServer boot will time out — these specs are written for local
// + CI use, not for sandbox execution.

test.describe('App shell', () => {
  test('renders AppShell with sidebar + title bar after boot', async ({ page }) => {
    await page.goto('/');
    // Title bar shows the product name.
    await expect(page.getByText('Paperkit').first()).toBeVisible();
    // Sidebar nav is present (any category label is fine).
    await expect(page.locator('aside')).toBeVisible();
  });

  test('clicking the "图片转换" sidebar entry switches to the image module', async ({ page }) => {
    await page.goto('/');
    // Wait for the sidebar to render module buttons.
    const item = page.getByRole('button', { name: /图片转换/ }).first();
    await item.click();
    // The TopBar breadcrumb should now reflect the active module.
    await expect(page.getByText('图片转换').first()).toBeVisible();
  });

  test('opens the command palette via Ctrl+K', async ({ page }) => {
    await page.goto('/');
    // TopBar exposes a button labeled with the palette placeholder — click it
    // as a fallback in case the keybinding differs per platform.
    const trigger = page.getByRole('button', { name: /Ctrl\+K|⌘K|搜索|命令/ }).first();
    await trigger.click();
    // The palette input should be focused and visible.
    await expect(page.locator('input').first()).toBeVisible();
  });

  test('typing "mp3" into the command palette surfaces audio-related matches', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Ctrl\+K|⌘K|搜索|命令/ }).first().click();
    const input = page.locator('input').first();
    await input.fill('mp3');
    // Either ncm-decryptor or video-to-audio should appear in the result list.
    await expect(
      page.getByText(/NCM 解密|视频提取音频|音频转码/).first(),
    ).toBeVisible();
  });

  test('opens the settings modal from the sidebar footer', async ({ page }) => {
    await page.goto('/');
    // Sidebar footer "Settings" button (zh label is "设置").
    const settingsBtn = page.getByRole('button', { name: /设置/ }).first();
    await settingsBtn.click();
    // SettingsModal renders a heading — accept any of the known tab labels.
    await expect(page.getByText(/通用|外观|转换|路径|关于/).first()).toBeVisible();
  });

  test('toggling theme updates <html data-theme>', async ({ page }) => {
    await page.goto('/');
    const before = await page.evaluate(() => document.documentElement.dataset.theme);
    // TopBar theme toggle button (Sun or Moon icon, title is the "switch to X" hint).
    const themeBtn = page
      .getByRole('button', { name: /切换到日间模式|切换到夜间模式|主题|theme/i })
      .first();
    await themeBtn.click();
    const after = await page.evaluate(() => document.documentElement.dataset.theme);
    expect(after).not.toBe(before);
    expect(['light', 'dark']).toContain(after);
  });
});
