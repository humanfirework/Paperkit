import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  toast,
  useToast,
  TOAST_DEFAULT_DURATION,
  TOAST_MAX_VISIBLE,
} from '../../src/components/ui/Toast';

// test/unit/toast.test.ts
// Regression tests for the toast store: every severity auto-dismisses, an
// explicit duration: 0 stays sticky, identical messages de-dupe, the stack is
// capped, and hovering pauses / leaving resumes the countdown.

describe('toast store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useToast.setState({ toasts: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('auto-dismisses success toasts after 3s', () => {
    toast.success('done');
    expect(useToast.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(TOAST_DEFAULT_DURATION.success - 1);
    expect(useToast.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(useToast.getState().toasts).toHaveLength(0);
  });

  it('auto-dismisses error toasts instead of leaving them forever', () => {
    toast.error('conversion failed');
    expect(useToast.getState().toasts[0].duration).toBe(TOAST_DEFAULT_DURATION.error);
    vi.advanceTimersByTime(TOAST_DEFAULT_DURATION.error - 1);
    expect(useToast.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(useToast.getState().toasts).toHaveLength(0);
  });

  it('keeps duration: 0 toasts sticky until removed manually', () => {
    const id = toast.info('sticky', 0);
    vi.advanceTimersByTime(60_000);
    expect(useToast.getState().toasts).toHaveLength(1);
    useToast.getState().remove(id);
    expect(useToast.getState().toasts).toHaveLength(0);
  });

  it('deduplicates identical type + message and restarts the timer', () => {
    toast.error('same failure');
    vi.advanceTimersByTime(4000);
    toast.error('same failure');
    expect(useToast.getState().toasts).toHaveLength(1);
    // 2s more would have expired the first one; the restarted timer keeps it.
    vi.advanceTimersByTime(2000);
    expect(useToast.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(4000);
    expect(useToast.getState().toasts).toHaveLength(0);
  });

  it('caps the stack and drops the oldest toast first', () => {
    for (let i = 0; i < TOAST_MAX_VISIBLE + 2; i++) toast.info(`msg-${i}`);
    const messages = useToast.getState().toasts.map((t) => t.message);
    expect(messages).toHaveLength(TOAST_MAX_VISIBLE);
    expect(messages[0]).toBe('msg-2');
    expect(messages[messages.length - 1]).toBe(`msg-${TOAST_MAX_VISIBLE + 1}`);
  });

  it('pause freezes the countdown and resume continues with the remainder', () => {
    toast.success('hover me');
    const id = useToast.getState().toasts[0].id;
    vi.advanceTimersByTime(1000); // 2000ms remaining
    useToast.getState().pause(id);
    vi.advanceTimersByTime(10_000); // paused → must not expire
    expect(useToast.getState().toasts).toHaveLength(1);
    useToast.getState().resume(id);
    vi.advanceTimersByTime(1999);
    expect(useToast.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(useToast.getState().toasts).toHaveLength(0);
  });
});