import { useState } from 'react';
import { ExternalLink, Heart, RefreshCw } from 'lucide-react';

// src/settings/AboutSettingsSubview.tsx
// App identity + real GitHub release check + external links + credits.

import { open as shellOpen } from '@tauri-apps/plugin-shell';

const APP_VERSION = 'v2.0.5';
const REPO_URL = 'https://github.com/humanfirework/Paperkit';
const RELEASES_URL = `${REPO_URL}/releases`;

const LINKS: { label: string; url: string }[] = [
  { label: 'GitHub 仓库', url: REPO_URL },
  { label: '下载与更新日志', url: RELEASES_URL },
];

function isNewerVersion(latestTag: string, currentTag: string): boolean {
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const a = parse(latestTag);
  const b = parse(currentTag);
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

const CREDITS: string[] = [
  'FFmpeg — 多媒体处理',
  'Tauri — 应用框架',
  'React + Zustand — 前端栈',
  'lucide-react — 图标库',
  'framer-motion — 动画',
];

export default function AboutSettingsSubview() {
  const [checking, setChecking] = useState(false);
  const [updateResult, setUpdateResult] = useState<string | null>(null);
  const [latestUrl, setLatestUrl] = useState<string | null>(null);

  const openExternal = (url: string) => {
    void shellOpen(url).catch(() => {
      window.open(url, '_blank', 'noopener,noreferrer');
    });
  };

  const checkForUpdates = async () => {
    setChecking(true);
    setUpdateResult(null);
    setLatestUrl(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    try {
      const resp = await fetch(
        'https://api.github.com/repos/humanfirework/Paperkit/releases/latest',
        {
          headers: { Accept: 'application/vnd.github+json' },
          signal: controller.signal,
        }
      );
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as { tag_name?: string; html_url?: string };
      const tag = data.tag_name ?? '';
      const pageUrl = data.html_url || RELEASES_URL;
      if (tag && isNewerVersion(tag, APP_VERSION)) {
        setUpdateResult(`发现新版本 ${tag}！`);
        setLatestUrl(pageUrl);
      } else {
        setUpdateResult(`当前已是最新版本（${APP_VERSION}）。`);
      }
    } catch (err) {
      setUpdateResult('检查更新失败：请检查网络连接，或前往下方「下载与更新日志」查看。');
      // eslint-disable-next-line no-console
      console.warn('[about] update check failed:', err);
    } finally {
      window.clearTimeout(timer);
      setChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ----- App identity ----- */}
      <section>
        <h3
          className="mb-3 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          关于
        </h3>
        <div
          className="rounded-[var(--radius-lg)] border p-6 text-center"
          style={{
            borderColor: 'var(--color-border-subtle)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          <div
            className="text-[20px] font-semibold tracking-tight"
            style={{ color: 'var(--color-text)' }}
          >
            Paperkit
          </div>
          <div
            className="mt-1 text-[12px]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            全能工具枢纽 · {APP_VERSION}
          </div>

          <button
            type="button"
            onClick={checkForUpdates}
            disabled={checking}
            className="mt-4 inline-flex items-center gap-2 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors hover:bg-[var(--color-surface)] disabled:opacity-50"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-text-muted)',
            }}
          >
            <RefreshCw size={13} className={checking ? 'animate-spin' : ''} />
            {checking ? '检查中…' : '检查更新'}
          </button>

          {updateResult && (
            <div
              className="mt-3 text-[12px]"
              style={{ color: 'var(--color-text-muted)' }}
            >
              {updateResult}
            </div>
          )}

          {latestUrl && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => openExternal(latestUrl)}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3 py-1.5 text-[12px] font-medium transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--color-accent)',
                  color: 'var(--color-on-accent, #ffffff)',
                }}
              >
                前往下载新版本 <ExternalLink size={12} />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* ----- Links ----- */}
      <section>
        <h3
          className="mb-3 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          链接
        </h3>
        <div
          className="rounded-[var(--radius-lg)] border p-2"
          style={{
            borderColor: 'var(--color-border-subtle)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          {LINKS.map((link) => (
            <a
              key={link.label}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.preventDefault();
                openExternal(link.url);
              }}
              className="flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2 text-[13px] transition-colors hover:bg-[var(--color-surface)]"
              style={{ color: 'var(--color-text)' }}
            >
              <span>{link.label}</span>
              <ExternalLink
                size={14}
                style={{ color: 'var(--color-text-subtle)' }}
              />
            </a>
          ))}
        </div>
      </section>

      {/* ----- Credits ----- */}
      <section>
        <h3
          className="mb-3 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          <Heart size={14} /> 致谢
        </h3>
        <div
          className="rounded-[var(--radius-lg)] border p-4"
          style={{
            borderColor: 'var(--color-border-subtle)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          <ul className="space-y-1.5">
            {CREDITS.map((c) => (
              <li
                key={c}
                className="text-[12px]"
                style={{ color: 'var(--color-text-muted)' }}
              >
                {c}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
