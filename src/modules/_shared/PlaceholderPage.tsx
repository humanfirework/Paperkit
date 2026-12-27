import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Check, Circle, Loader2, type LucideIcon } from 'lucide-react';

// src/modules/_shared/PlaceholderPage.tsx
// Shared "preview" surface for launcher-level modules (Plugins, AI
// Assistant, Workflows) that are still filling out. Deliberately plain:
// page header + roadmap card, no animated glow, no gradient hero.

export type FeatureStatus = 'done' | 'in-progress' | 'planned';

export interface RoadmapFeature {
  label: string;
  status: FeatureStatus;
}

export interface PlaceholderPageProps {
  icon: LucideIcon;
  title: string;
  description: string;
  features: RoadmapFeature[];
  /** Optional extra content rendered below the roadmap (e.g. quick-start buttons). */
  children?: ReactNode;
}

const STATUS_STYLE: Record<
  FeatureStatus,
  { color: string; bg: string; icon: LucideIcon; label: string }
> = {
  done: {
    color: 'var(--color-success)',
    bg: 'var(--color-success-soft)',
    icon: Check,
    label: '已上线',
  },
  'in-progress': {
    color: 'var(--color-warning)',
    bg: 'var(--color-warning-soft)',
    icon: Loader2,
    label: '开发中',
  },
  planned: {
    color: 'var(--color-text-subtle)',
    bg: 'var(--color-surface-2)',
    icon: Circle,
    label: '规划中',
  },
};

export default function PlaceholderPage({
  icon: Icon,
  title,
  description,
  features,
  children,
}: PlaceholderPageProps) {
  return (
    <div className="mx-auto w-full max-w-[1080px] px-8 py-8">
      {/* ===== Page header ===== */}
      <motion.header
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="mb-6 flex items-start gap-3"
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
          style={{ backgroundColor: 'var(--color-accent-soft)' }}
        >
          <Icon size={20} color="var(--color-accent)" />
        </span>
        <div className="min-w-0 flex-1">
          <h1
            className="text-[20px] font-semibold"
            style={{ color: 'var(--color-text)' }}
          >
            {title}
          </h1>
          <p
            className="mt-1 text-[13px]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {description}
          </p>
        </div>
      </motion.header>

      {/* ===== Roadmap ===== */}
      <motion.section
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1], delay: 0.04 }}
        className="rounded-[var(--radius-lg)] border p-5"
        style={{
          borderColor: 'var(--color-border-subtle)',
          backgroundColor: 'var(--color-surface)',
        }}
      >
        <h2
          className="mb-3 text-[11px] font-semibold uppercase"
          style={{
            color: 'var(--color-text-subtle)',
            letterSpacing: 'var(--tracking-caps)',
          }}
        >
          功能路线图
        </h2>
        <ul className="flex flex-col gap-1.5">
          {features.map((f) => {
            const style = STATUS_STYLE[f.status];
            const StatusIcon = style.icon;
            return (
              <li
                key={f.label}
                className="flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2"
                style={{ backgroundColor: 'var(--color-surface-2)' }}
              >
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: style.bg, color: style.color }}
                >
                  <StatusIcon
                    size={13}
                    style={
                      f.status === 'in-progress'
                        ? { animation: 'spin 1.4s linear infinite' }
                        : undefined
                    }
                  />
                </span>
                <span
                  className="min-w-0 flex-1 text-[13px]"
                  style={{ color: 'var(--color-text)' }}
                >
                  {f.label}
                </span>
                <span
                  className="shrink-0 text-[10px] font-semibold uppercase"
                  style={{ color: style.color }}
                >
                  {style.label}
                </span>
              </li>
            );
          })}
        </ul>
      </motion.section>

      {children && <div className="mt-4">{children}</div>}

      {/* Inline keyframes for the spinning loader (avoids importing a CSS file). */}
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
