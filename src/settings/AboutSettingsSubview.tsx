import { useState } from 'react';
import { ExternalLink, Heart, RefreshCw } from 'lucide-react';

// src/settings/AboutSettingsSubview.tsx
// App identity + check-for-updates (mocked) + external links + credits.

const APP_VERSION = 'v2.0.0';

const LINKS: { label: string; url: string }[] = [
  { label: 'GitHub', url: 'https://github.com/' },
  { label: '文档', url: 'https://github.com/' },
];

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

  const checkForUpdates = async () => {
    setChecking(true);
    setUpdateResult(null);
    try {
      // Tauri updater API wiring is deferred — mock the call so the button
      // does something visible. Later stages should replace this with
      // `import { check } from '@tauri-apps/plugin-updater'`.
      await new Promise((r) => setTimeout(r, 800));
      setUpdateResult('当前已是最新版本。');
    } catch (err) {
      setUpdateResult('检查更新失败，请稍后重试。');
      // eslint-disable-next-line no-console
      console.warn('[about] update check failed:', err);
    } finally {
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
