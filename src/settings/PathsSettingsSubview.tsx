import { FileVideo, FolderOpen, Terminal } from 'lucide-react';
import { useSettings } from './useSettings';

// src/settings/PathsSettingsSubview.tsx
// FFmpeg executable path + temp directory. Both default to sensible values
// (use PATH / system temp) and can be overridden via a directory/file dialog.

const cardClass = 'rounded-[var(--radius-lg)] border p-4';
const cardStyle = {
  borderColor: 'var(--color-border-subtle)',
  backgroundColor: 'var(--color-surface)',
} as const;

export default function PathsSettingsSubview() {
  const ffmpegPath = useSettings((s) => s.ffmpegPath);
  const setFfmpegPath = useSettings((s) => s.setFfmpegPath);
  const tempDir = useSettings((s) => s.tempDir);
  const setTempDir = useSettings((s) => s.setTempDir);

  const pickFfmpeg = async () => {
    try {
      const { open } = await import('../lib/dialog');
      const selected = await open({
        multiple: false,
        // No directory: true → file picker for the executable.
      });
      if (typeof selected === 'string' && selected.length > 0) {
        setFfmpegPath(selected);
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[settings] dialog unavailable:', err);
    }
  };

  const pickTempDir = async () => {
    try {
      const { open } = await import('../lib/dialog');
      const selected = await open({ directory: true, multiple: false });
      if (typeof selected === 'string' && selected.length > 0) {
        setTempDir(selected);
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[settings] dialog unavailable:', err);
    }
  };

  return (
    <div className="space-y-6">
      {/* ----- FFmpeg path ----- */}
      <section>
        <h3
          className="mb-3 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          <FileVideo size={14} /> FFmpeg 路径
        </h3>
        <div className={`${cardClass} space-y-2`} style={cardStyle}>
          <div className="flex items-center gap-2">
            <div
              className="flex items-center gap-2 rounded-[var(--radius-md)] border px-2 py-1.5"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <Terminal
                size={14}
                style={{ color: 'var(--color-text-subtle)' }}
              />
            </div>
            <input
              type="text"
              value={ffmpegPath}
              onChange={(e) => setFfmpegPath(e.target.value)}
              placeholder="ffmpeg"
              className="min-w-0 flex-1 rounded-[var(--radius-md)] border px-3 py-1.5 text-[13px] outline-none"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text)',
              }}
            />
            <button
              type="button"
              onClick={pickFfmpeg}
              className="flex shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors hover:bg-[var(--color-surface-2)]"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-muted)',
              }}
            >
              <FolderOpen size={14} />
              浏览…
            </button>
          </div>
          <div
            className="text-[11px]"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            留空或填写 "ffmpeg" 时使用系统 PATH 中的可执行文件。
          </div>
        </div>
      </section>

      {/* ----- Temp directory ----- */}
      <section>
        <h3
          className="mb-3 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          <FolderOpen size={14} /> 临时目录
        </h3>
        <div className={`${cardClass} space-y-2`} style={cardStyle}>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={tempDir}
              onChange={(e) => setTempDir(e.target.value)}
              placeholder="系统默认（如 /tmp）"
              className="min-w-0 flex-1 rounded-[var(--radius-md)] border px-3 py-1.5 text-[13px] outline-none"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text)',
              }}
            />
            <button
              type="button"
              onClick={pickTempDir}
              className="flex shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors hover:bg-[var(--color-surface-2)]"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-muted)',
              }}
            >
              <FolderOpen size={14} />
              浏览…
            </button>
          </div>
          <div
            className="text-[11px]"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            转换过程中的中间文件存放位置；留空时使用系统临时目录。
          </div>
        </div>
      </section>
    </div>
  );
}
