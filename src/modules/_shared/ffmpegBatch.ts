import { useCallback, useEffect, useRef } from 'react';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { ProgressInfo } from './types';

// src/modules/_shared/ffmpegBatch.ts
// Shared helpers for modules that shell out to FFmpeg:
//   • runPool          — bounded worker pool honouring Settings → parallelJobs
//   • makeUniqueName   — per-batch collision-free output names (concurrency-safe)
//   • BatchProgressTracker / useFfmpegBatch — jobId-scoped progress aggregation
//     so concurrent FFmpeg runs never overwrite each other's progress or leak
//     raw stderr lines into the progress bar.

export interface FFmpegProgressPayload {
  current: number;
  total: number;
  message?: string;
  jobId?: string | null;
}

/** Clamp parallel FFmpeg processes to a sane range (ffmpeg itself is multi-threaded). */
export const clampParallelJobs = (value: number): number => {
  const n = Number.isFinite(value) ? Math.round(value) : 1;
  return Math.max(1, Math.min(n, 4));
};

/** Run tasks with bounded concurrency; results preserve input order. */
export async function runPool<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const concurrency = Math.max(1, Math.floor(limit));
  const results: R[] = new Array(items.length);
  let cursor = 0;

  const runner = async (): Promise<void> => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  };

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runner(),
  );
  await Promise.all(workers);
  return results;
}

/**
 * Pick a batch-unique `base_ext.ext` name (case-insensitive for Windows).
 * The check + reservation is synchronous so parallel workers cannot race.
 */
export const makeUniqueName = (
  base: string,
  ext: string,
  used: Set<string>,
): string => {
  const cleanExt = ext.replace(/^\./, '');
  let candidate = `${base}.${cleanExt}`;
  let i = 1;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base}_${i}.${cleanExt}`;
    i += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
};

interface JobSlot {
  label: string;
  ratio: number;
  from: number;
  to: number;
}

/**
 * Aggregates per-FFmpeg-process ratios into one monotonic overall progress.
 * A job maps its [0, 1] completion onto [from, to]; removing a sub-step job
 * before adding the next sub-step keeps the overall value continuous.
 */
export class BatchProgressTracker {
  private completed = 0;
  private slots = new Map<string, JobSlot>();
  private readonly total: number;

  constructor(totalFiles: number) {
    this.total = Math.max(1, totalFiles);
  }

  totalFiles(): number {
    return this.total;
  }

  addJob(jobId: string, label: string, from = 0, to = 1): void {
    this.slots.set(jobId, { label, ratio: from, from, to });
  }

  /** Returns true when the payload belongs to a tracked job. */
  ingest(payload: FFmpegProgressPayload): boolean {
    const { jobId, current, total } = payload;
    if (!jobId) return false;
    const slot = this.slots.get(jobId);
    if (!slot) return false;
    if (total <= 0) return true; // known job, but unknown duration → keep ratio
    const local = Math.min(1, Math.max(0, current / total));
    slot.ratio = Math.min(slot.to, Math.max(slot.ratio, slot.from + (slot.to - slot.from) * local));
    return true;
  }

  /** Remove a sub-step without counting the whole file as finished. */
  removeJob(jobId: string): void {
    this.slots.delete(jobId);
  }

  /** Finish one file: count it as 1 done and drop its live slot. */
  completeJob(jobId: string): void {
    if (!this.slots.delete(jobId)) return;
    this.completed = Math.min(this.total, this.completed + 1);
  }

  /** Fractional completed-file count feeding ProgressBar (current / total). */
  value(): number {
    let sum = 0;
    for (const slot of this.slots.values()) sum += slot.ratio;
    return Math.min(this.total, this.completed + sum);
  }

  currentLabel(): string | undefined {
    const first = this.slots.values().next();
    return first.done ? undefined : first.value.label;
  }
}

/**
 * Hook binding a BatchProgressTracker to a module's ProgressInfo state.
 * Only listens to FFmpeg events whose jobId was registered via `addJob`.
 */
export function useFfmpegBatch(setProgress: React.Dispatch<React.SetStateAction<ProgressInfo>>) {
  const trackerRef = useRef<BatchProgressTracker | null>(null);

  useEffect(() => {
    let cancelled = false;
    let unlisten: UnlistenFn | null = null;

    const setup = async () => {
      try {
        unlisten = await listen<FFmpegProgressPayload>('ffmpeg://progress', (event) => {
          if (cancelled) return;
          const tracker = trackerRef.current;
          if (!tracker || !tracker.ingest(event.payload)) return;
          setProgress((prev) => ({
            ...prev,
            current: tracker.value(),
            total: tracker.totalFiles(),
            fileName: tracker.currentLabel() ?? prev.fileName,
            status: 'running',
          }));
        });
        if (cancelled) unlisten();
      } catch {
        // Outside Tauri runtime (browser preview) — ignore.
      }
    };

    void setup();
    return () => {
      cancelled = true;
      unlisten?.();
      trackerRef.current = null;
    };
  }, [setProgress]);

  const begin = useCallback((totalFiles: number) => {
    trackerRef.current = new BatchProgressTracker(totalFiles);
  }, []);

  const add = useCallback((jobId: string, label: string, from = 0, to = 1) => {
    trackerRef.current?.addJob(jobId, label, from, to);
  }, []);

  const remove = useCallback((jobId: string) => {
    trackerRef.current?.removeJob(jobId);
  }, []);

  const complete = useCallback(
    (jobId: string) => {
      const tracker = trackerRef.current;
      if (!tracker) return;
      tracker.completeJob(jobId);
      setProgress((prev) => ({
        ...prev,
        current: tracker.value(),
        total: tracker.totalFiles(),
      }));
    },
    [setProgress],
  );

  const end = useCallback(() => {
    trackerRef.current = null;
  }, []);

  return { begin, add, remove, complete, end };
}
