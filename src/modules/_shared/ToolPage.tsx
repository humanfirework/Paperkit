import { useState, type CSSProperties, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// src/modules/_shared/ToolPage.tsx
// Compact layout primitives shared by the pure-frontend utility modules
// (timestamp / hash / diff / unit converter ...). Keeps visual language
// consistent with converters while keeping each page well under 300 lines.

export const fieldCls =
  'w-full rounded-[var(--radius-md)] border px-3 py-2 text-[13px] outline-none transition-colors focus:border-[var(--color-accent)]';

export const fieldStyle: CSSProperties = {
  borderColor: 'var(--color-border)',
  backgroundColor: 'var(--color-surface-2)',
  color: 'var(--color-text)',
};

export const monoCls = 'font-mono text-[12px] leading-relaxed';

/** Returns a picker function: L(中文, English) based on current i18n language. */
export function useLang(): (zh: string, en: string) => string {
  const { i18n } = useTranslation();
  const en = (i18n?.language ?? 'zh').toLowerCase().startsWith('en');
  return (zh: string, enText: string) => (en ? enText : zh);
}

export function ToolPage({
  title,
  description,
  icon,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-5 px-8 py-8">
      <header className="flex items-start gap-3">
        {icon ? (
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
            style={{ backgroundColor: 'var(--color-accent-soft)' }}
          >
            {icon}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <h1
            className="text-[20px] font-semibold tracking-tight"
            style={{ color: 'var(--color-text)' }}
          >
            {title}
          </h1>
          {description ? (
            <p className="mt-1 text-[13px]" style={{ color: 'var(--color-text-muted)' }}>
              {description}
            </p>
          ) : null}
        </div>
      </header>
      {children}
    </div>
  );
}

export function ToolCard({
  title,
  right,
  children,
  className = '',
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-[var(--radius-lg)] border p-4 ${className}`}
      style={{
        borderColor: 'var(--color-border)',
        backgroundColor: 'var(--color-surface)',
      }}
    >
      {title || right ? (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title ? (
            <h2 className="text-[13px] font-semibold" style={{ color: 'var(--color-text)' }}>
              {title}
            </h2>
          ) : (
            <span />
          )}
          {right}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function CopyButton({
  text,
  label,
  copiedLabel,
  className = '',
}: {
  text: string;
  label: string;
  copiedLabel?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const onCopy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1300);
    } catch {
      // Clipboard unavailable — ignore.
    }
  };
  return (
    <button
      type="button"
      onClick={() => void onCopy()}
      className={`flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border px-2 py-1 text-[11px] font-medium transition-colors duration-150 hover:bg-[var(--color-surface-2)] ${className}`}
      style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
    >
      {copied ? (
        <Check size={12} color="var(--color-success)" />
      ) : (
        <Copy size={12} />
      )}
      {copied ? (copiedLabel ?? label) : label}
    </button>
  );
}

/** Small label + control row used across tool forms. */
export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1.5">
      <span className="text-[12px] font-medium" style={{ color: 'var(--color-text-muted)' }}>
        {label}
      </span>
      {children}
    </label>
  );
}

/** Toggle pill used by option groups (regex flags, password charsets ...). */
export function ToggleChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="rounded-[var(--radius-sm)] border px-2.5 py-1 text-[12px] transition-colors duration-150"
      style={{
        borderColor: active ? 'var(--color-accent)' : 'var(--color-border)',
        backgroundColor: active ? 'var(--color-accent-soft)' : 'var(--color-surface-2)',
        color: active ? 'var(--color-accent)' : 'var(--color-text-muted)',
        fontWeight: active ? 600 : 400,
      }}
    >
      {children}
    </button>
  );
}