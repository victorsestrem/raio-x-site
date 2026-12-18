/** Monotonic time, waiting and deadlines, injectable so pacing and timeouts use a fake clock in tests. */
export interface Timer {
  nowMs(): number;
  sleep(ms: number): Promise<void>;
  /** A signal that aborts with a `TimeoutError` once `ms` have passed on this clock. */
  deadline(ms: number): AbortSignal;
}

export const systemTimer: Timer = {
  nowMs: () => performance.now(),
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
  // AbortSignal.timeout only takes whole milliseconds, and performance.now() is fractional.
  deadline: (ms) => AbortSignal.timeout(Math.max(1, Math.ceil(ms))),
};
