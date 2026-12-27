// src/player/lyrics/LyricsView.tsx
// Vertical scrolling lyrics view with spring-driven centering, distance-based
// opacity fade, click-to-seek, and optional word-by-word (karaoke) highlight
// for TTML/QRC-style lines.
//
// Rendering strategy:
//   - ≤100 lines: render all, center the active line by animating a MotionValue
//     `y` (spring physics from ../lib/motion) — smooth and transform-only.
//   - >100 lines: virtualize with @tanstack/react-virtual and use native
//     `scrollToIndex({ align: 'center' })`.
//
// `prefers-reduced-motion` disables the active-line scale and makes centering
// instant; opacity fading is preserved (it is non-motion content).
//
// Styling uses the player's CSS variables (var(--color-accent) etc.) to match
// PlayerPanel conventions.

import { memo, useEffect, useRef } from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useVirtualizer } from '@tanstack/react-virtual';
import { usePlayer } from '../usePlayer';
import { useReducedMotion } from '../../lib/useReducedMotion';
import { spring } from '../../lib/motion';
import type { LyricLine, Word } from '../types';

export interface LyricsViewProps {
  lines: LyricLine[];
  currentIndex: number;
  onSeek?: (time: number) => void;
  /** Visual scale applied to the active line (default 1.1). */
  activeScale?: number;
  /** Whether to render word-by-word highlight when a line carries `words`. */
  showWordHighlight?: boolean;
}

/** px row estimate used only by the virtualizer's size heuristic. */
const VIRTUAL_LINE_HEIGHT = 56;

/** Top/bottom fade mask so lyrics dissolve at the container edges. */
const EDGE_MASK =
  'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)';

/** Hides the native scrollbar (webkit + firefox) for the virtualized path. */
const HIDE_SCROLLBAR_CSS =
  '.lyrics-scroll-hidden::-webkit-scrollbar{display:none}.lyrics-scroll-hidden{scrollbar-width:none}';

/** Non-active line opacity: 0.4 at distance 1, decaying to a 0.1 floor. */
function opacityForDistance(distance: number): number {
  if (distance <= 1) return 0.4;
  return Math.max(0.1, 0.4 - (distance - 1) * 0.075);
}

// ---------------------------------------------------------------------------
// Word-by-word (karaoke) highlight — Apple-Music-style left-to-right fill.
// ---------------------------------------------------------------------------

interface WordHighlightProps {
  words: Word[];
  currentTime: number;
}

function WordHighlight({ words, currentTime }: WordHighlightProps) {
  // Active word = last word whose start is <= currentTime.
  let activeIdx = -1;
  for (let i = 0; i < words.length; i++) {
    if (words[i].time <= currentTime) activeIdx = i;
    else break;
  }

  return (
    <span>
      {words.map((w, i) => {
        if (i === activeIdx) {
          const span = w.endTime > w.time ? w.endTime - w.time : 0.001;
          const progress = Math.max(0, Math.min(1, (currentTime - w.time) / span));
          // Two stacked copies: muted base + accent overlay clipped to progress.
          return (
            <span key={i} style={{ position: 'relative', display: 'inline-block' }}>
              <span style={{ color: 'var(--color-text-muted)', whiteSpace: 'pre' }}>{w.text}</span>
              <span
                aria-hidden
                style={{
                  position: 'absolute',
                  inset: 0,
                  color: 'var(--color-accent)',
                  clipPath: `inset(0 ${(1 - progress) * 100}% 0 0)`,
                  whiteSpace: 'pre',
                  overflow: 'hidden',
                }}
              >
                {w.text}
              </span>
            </span>
          );
        }
        const color = i < activeIdx ? 'var(--color-accent)' : 'var(--color-text-muted)';
        return (
          <span key={i} style={{ color }}>
            {w.text}
          </span>
        );
      })}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Single lyric line
// ---------------------------------------------------------------------------

interface LineItemProps {
  line: LyricLine;
  isActive: boolean;
  distance: number;
  /** Only the active line receives currentTime (keeps inactive lines static). */
  currentTime: number | undefined;
  onSeek?: (time: number) => void;
  activeScale: number;
  reduced: boolean;
  showWordHighlight: boolean;
}

const LineItem = memo(function LineItem({
  line,
  isActive,
  distance,
  currentTime,
  onSeek,
  activeScale,
  reduced,
  showWordHighlight,
}: LineItemProps) {
  const opacity = isActive ? 1 : opacityForDistance(distance);
  const scale = isActive && !reduced ? activeScale : 1;
  const color = isActive ? 'var(--color-accent)' : 'var(--color-text)';
  const useWords =
    showWordHighlight && isActive && Array.isArray(line.words) && line.words.length > 0;

  return (
    <motion.div
      role="button"
      tabIndex={0}
      onClick={() => onSeek?.(line.time)}
      animate={{ opacity, scale }}
      transition={reduced ? { duration: 0.01 } : spring}
      style={{
        color,
        cursor: onSeek ? 'pointer' : 'default',
        transformOrigin: 'center',
        padding: '10px 28px',
        textAlign: 'center',
        fontSize: isActive ? '1.15rem' : '1.05rem',
        fontWeight: isActive ? 600 : 400,
        lineHeight: 1.4,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        userSelect: 'none',
      }}
    >
      {useWords && currentTime !== undefined ? (
        <WordHighlight words={line.words!} currentTime={currentTime} />
      ) : (
        line.text
      )}
      {line.translation ? (
        <span
          style={{
            display: 'block',
            marginTop: 4,
            fontSize: '0.82em',
            fontWeight: 400,
            color: 'var(--color-text-muted)',
            opacity: 0.85,
          }}
        >
          {line.translation}
        </span>
      ) : null}
    </motion.div>
  );
});

// ---------------------------------------------------------------------------
// Shared props for the two rendering strategies
// ---------------------------------------------------------------------------

interface LyricsListProps {
  lines: LyricLine[];
  currentIndex: number;
  currentTime: number;
  onSeek?: (time: number) => void;
  activeScale: number;
  reduced: boolean;
  showWordHighlight: boolean;
}

// ---------------------------------------------------------------------------
// Simple (non-virtualized) list — spring-driven translateY centering
// ---------------------------------------------------------------------------

function SimpleLyrics({
  lines,
  currentIndex,
  currentTime,
  onSeek,
  activeScale,
  reduced,
  showWordHighlight,
}: LyricsListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const y = useMotionValue(0);

  useEffect(() => {
    const container = containerRef.current;
    const el = currentIndex >= 0 ? lineRefs.current[currentIndex] : null;
    if (!container || !el) return;
    const target = container.clientHeight / 2 - (el.offsetTop + el.offsetHeight / 2);
    if (reduced) {
      y.set(target);
      return;
    }
    const controls = animate(y, target, spring);
    return () => controls.stop();
  }, [currentIndex, lines, reduced, y]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        height: '100%',
        overflow: 'hidden',
        background: 'var(--color-surface)',
        maskImage: EDGE_MASK,
        WebkitMaskImage: EDGE_MASK,
      }}
    >
      <motion.div style={{ y, position: 'relative' }}>
        {lines.map((line, i) => (
          <div
            key={i}
            ref={(el) => {
              lineRefs.current[i] = el;
            }}
          >
            <LineItem
              line={line}
              isActive={i === currentIndex}
              distance={Math.abs(i - currentIndex)}
              currentTime={i === currentIndex ? currentTime : undefined}
              onSeek={onSeek}
              activeScale={activeScale}
              reduced={reduced}
              showWordHighlight={showWordHighlight}
            />
          </div>
        ))}
      </motion.div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Virtualized list — @tanstack/react-virtual + native scrollToIndex
// ---------------------------------------------------------------------------

function VirtualizedLyrics({
  lines,
  currentIndex,
  currentTime,
  onSeek,
  activeScale,
  reduced,
  showWordHighlight,
}: LyricsListProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: lines.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => VIRTUAL_LINE_HEIGHT,
    overscan: 8,
  });

  useEffect(() => {
    if (currentIndex < 0) return;
    virtualizer.scrollToIndex(currentIndex, {
      align: 'center',
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [currentIndex, virtualizer, reduced]);

  const items = virtualizer.getVirtualItems();

  return (
    <div
      ref={parentRef}
      className="lyrics-scroll-hidden"
      style={{
        position: 'relative',
        height: '100%',
        overflowY: 'auto',
        background: 'var(--color-surface)',
        maskImage: EDGE_MASK,
        WebkitMaskImage: EDGE_MASK,
      }}
    >
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
        {items.map((vItem) => {
          const line = lines[vItem.index];
          return (
            <div
              key={vItem.key}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${vItem.start}px)`,
              }}
            >
              <LineItem
                line={line}
                isActive={vItem.index === currentIndex}
                distance={Math.abs(vItem.index - currentIndex)}
                currentTime={vItem.index === currentIndex ? currentTime : undefined}
                onSeek={onSeek}
                activeScale={activeScale}
                reduced={reduced}
                showWordHighlight={showWordHighlight}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Public component — picks the strategy and renders the empty state
// ---------------------------------------------------------------------------

export default function LyricsView({
  lines,
  currentIndex,
  onSeek,
  activeScale = 1.1,
  showWordHighlight = true,
}: LyricsViewProps) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const currentTime = usePlayer((s) => s.currentTime);

  if (lines.length === 0) {
    return (
      <div
        style={{
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--color-surface)',
          color: 'var(--color-text-muted)',
        }}
      >
        <span style={{ fontSize: '0.95rem' }}>{t('player.noLyrics')}</span>
      </div>
    );
  }

  const listProps: LyricsListProps = {
    lines,
    currentIndex,
    currentTime,
    onSeek,
    activeScale,
    reduced,
    showWordHighlight,
  };

  if (lines.length > 100) {
    return (
      <>
        <style dangerouslySetInnerHTML={{ __html: HIDE_SCROLLBAR_CSS }} />
        <VirtualizedLyrics {...listProps} />
      </>
    );
  }

  return <SimpleLyrics {...listProps} />;
}
