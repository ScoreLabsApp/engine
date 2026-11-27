/**
 * Timing marks for the edit → screen path, read by `scripts/bench-edit.ts`.
 *
 * Off unless the page was opened with `?perf=1` (or `window.__scorelabsPerf = true` before
 * load), so a normal session pays one boolean check per call. When on, each phase is recorded
 * as a User Timing measure named `scorelabs:<phase>`, which the benchmark collects with
 * `performance.getEntriesByType('measure')` and DevTools shows in the Performance panel's
 * Timings track.
 */
const enabled: boolean = (() => {
  if (typeof window === 'undefined' || typeof performance === 'undefined') return false;
  try {
    if ((window as unknown as { __scorelabsPerf?: boolean }).__scorelabsPerf) return true;
    return new URLSearchParams(window.location.search).has('perf');
  } catch {
    return false;
  }
})();

export function perfEnabled(): boolean {
  return enabled;
}

/** A start time to hand to {@link perfEnd}; 0 when marks are off. */
export function perfStart(): number {
  return enabled ? performance.now() : 0;
}

/** Records `scorelabs:<phase>` from `start` to now. */
export function perfEnd(phase: string, start: number, detail?: Record<string, unknown>): void {
  if (!enabled) return;
  try {
    performance.measure(`scorelabs:${phase}`, { start, end: performance.now(), detail });
  } catch {
    // An old browser without the options form of measure(): the bench needs a current one.
  }
}
