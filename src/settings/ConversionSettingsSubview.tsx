import { Gauge, Layers, ListChecks } from 'lucide-react';
import { Slider } from '../components/ui';
import { useSettings, type OverwriteStrategy } from './useSettings';

// src/settings/ConversionSettingsSubview.tsx
// Default quality slider + overwrite strategy + parallel jobs.

const STRATEGIES: { value: OverwriteStrategy; label: string; hint: string }[] = [
  { value: 'rename', label: '重命名', hint: '保留原文件，新文件追加序号' },
  { value: 'overwrite', label: '覆盖', hint: '直接替换原文件' },
  { value: 'skip', label: '跳过', hint: '保留原文件，不生成新文件' },
];

const cardClass = 'rounded-[var(--radius-lg)] border p-4';
const cardStyle = {
  borderColor: 'var(--color-border-subtle)',
  backgroundColor: 'var(--color-surface)',
} as const;

export default function ConversionSettingsSubview() {
  const defaultQuality = useSettings((s) => s.defaultQuality);
  const setDefaultQuality = useSettings((s) => s.setDefaultQuality);
  const overwriteStrategy = useSettings((s) => s.overwriteStrategy);
  const setOverwriteStrategy = useSettings((s) => s.setOverwriteStrategy);
  const parallelJobs = useSettings((s) => s.parallelJobs);
  const setParallelJobs = useSettings((s) => s.setParallelJobs);

  return (
    <div className="space-y-6">
      {/* ----- Default quality ----- */}
      <section>
        <h3
          className="mb-3 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          <Gauge size={14} /> 默认质量
        </h3>
        <div className={`${cardClass} space-y-2`} style={cardStyle}>
          <Slider
            value={defaultQuality}
            min={50}
            max={100}
            step={1}
            onChange={setDefaultQuality}
            label={`默认质量 · 50 - 100`}
            format={(v) => `${v}`}
          />
          <div
            className="text-[11px]"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            预留全局默认值；各模块当前以右侧设置面板中的质量参数为准。
          </div>
        </div>
      </section>

      {/* ----- Overwrite strategy ----- */}
      <section>
        <h3
          className="mb-3 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          <ListChecks size={14} /> 覆盖策略
        </h3>
        <div className={`${cardClass} space-y-2`} style={cardStyle}>
          {STRATEGIES.map((opt) => {
            const active = overwriteStrategy === opt.value;
            return (
              <label
                key={opt.value}
                className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-md)] p-2 transition-colors hover:bg-[var(--color-surface)]"
                style={{
                  backgroundColor: active
                    ? 'var(--color-accent-soft)'
                    : 'transparent',
                }}
              >
                <input
                  type="radio"
                  name="overwrite-strategy"
                  checked={active}
                  onChange={() => setOverwriteStrategy(opt.value)}
                  className="mt-0.5 h-4 w-4"
                  style={{ accentColor: 'var(--color-accent)' }}
                />
                <div>
                  <div
                    className="text-[13px] font-medium"
                    style={{ color: 'var(--color-text)' }}
                  >
                    {opt.label}
                    <span
                      className="ml-1.5 text-[11px] font-normal"
                      style={{ color: 'var(--color-text-subtle)' }}
                    >
                      （当前版本重名自动加序号，此项暂不生效）
                    </span>
                  </div>
                  <div
                    className="text-[11px]"
                    style={{ color: 'var(--color-text-subtle)' }}
                  >
                    {opt.hint}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </section>

      {/* ----- Parallel jobs ----- */}
      <section>
        <h3
          className="mb-3 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          <Layers size={14} /> 并行数
        </h3>
        <div className={`${cardClass} space-y-2`} style={cardStyle}>
          <Slider
            value={parallelJobs}
            min={1}
            max={4}
            step={1}
            onChange={setParallelJobs}
            label="并行数 · 1 - 4"
            format={(v) => `${v} 个并发`}
          />
          <div
            className="text-[11px]"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            音频 / 视频 / GIF 批量转换时同时运行的 FFmpeg 进程数（1-4，过高会占用大量 CPU 与内存）。
          </div>
        </div>
      </section>
    </div>
  );
}
