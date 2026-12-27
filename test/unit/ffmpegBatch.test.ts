import { describe, expect, it } from 'vitest';
import {
  BatchProgressTracker,
  clampParallelJobs,
  makeUniqueName,
  runPool,
} from '../../src/modules/_shared/ffmpegBatch';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('ffmpegBatch helpers', () => {
  it('clamps parallel job count into [1, 4]', () => {
    expect(clampParallelJobs(0)).toBe(1);
    expect(clampParallelJobs(-3)).toBe(1);
    expect(clampParallelJobs(2)).toBe(2);
    expect(clampParallelJobs(99)).toBe(4);
    expect(clampParallelJobs(Number.NaN)).toBe(1);
  });

  it('runPool never exceeds the concurrency limit and preserves order', async () => {
    let active = 0;
    let peak = 0;
    const items = [30, 10, 20, 5, 25, 15];
    const out = await runPool(items, 2, async (ms, index) => {
      active += 1;
      peak = Math.max(peak, active);
      await sleep(ms);
      active -= 1;
      return index * 10;
    });
    expect(peak).toBeLessThanOrEqual(2);
    expect(out).toEqual([0, 10, 20, 30, 40, 50]);
  });

  it('runPool handles empty input', async () => {
    expect(await runPool([], 3, async (x) => x)).toEqual([]);
  });

  it('makeUniqueName produces collision-free names case-insensitively', () => {
    const used = new Set<string>();
    expect(makeUniqueName('clip', 'mp3', used)).toBe('clip.mp3');
    expect(makeUniqueName('CLIP', '.mp3', used)).toBe('CLIP_1.mp3');
    expect(makeUniqueName('clip', 'mp3', used)).toBe('clip_2.mp3');
  });

  it('BatchProgressTracker ignores untracked jobIds and total=0 events', () => {
    const t = new BatchProgressTracker(2);
    t.addJob('a', 'a.mp4');
    expect(t.ingest({ current: 5000, total: 0, jobId: 'a' })).toBe(true);
    expect(t.value()).toBe(0);
    expect(t.ingest({ current: 9000, total: 10000, jobId: 'other' })).toBe(false);
    expect(t.value()).toBe(0);
    expect(t.ingest({ current: 2500, total: 10000, jobId: 'a' })).toBe(true);
    expect(t.value()).toBeCloseTo(0.25);
  });

  it('BatchProgressTracker progresses monotonically across two-pass jobs', () => {
    const t = new BatchProgressTracker(1);
    t.addJob('p1', 'x.gif', 0, 0.4);
    t.ingest({ current: 5000, total: 10000, jobId: 'p1' });
    expect(t.value()).toBeCloseTo(0.2);
    t.removeJob('p1');
    t.addJob('g1', 'x.gif', 0.4, 1);
    expect(t.value()).toBeCloseTo(0.4);
    t.ingest({ current: 5000, total: 10000, jobId: 'g1' });
    expect(t.value()).toBeCloseTo(0.7);
    t.completeJob('g1');
    expect(t.value()).toBe(1);
    expect(t.currentLabel()).toBeUndefined();
  });
});
