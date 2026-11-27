import type { MeasureTiming } from './types';

/**
 * Where a moment of one performance falls in the same music played at another speed: the same
 * bar, the same share of the way through it. Null when it falls outside every bar.
 */
export function mapAcrossTimings(
  from: readonly MeasureTiming[],
  to: readonly MeasureTiming[],
  sec: number,
): number | null {
  if (from.length === 0 || to.length === 0) return null;

  // Map proportionally through a count-in preceding the first measure
  if (sec >= 0 && sec < from[0].startTime && from[0].startTime > 0) {
    const share = sec / from[0].startTime;
    return share * to[0].startTime;
  }

  const index = from.findIndex(
    (t) => sec >= t.startTime - 1e-4 && sec <= t.startTime + t.duration + 1e-4,
  );
  const source = from[index];
  const target = to[index];
  if (!source || !target) return null;
  const share = Math.max(
    0,
    Math.min(1, (sec - source.startTime) / Math.max(source.duration, 0.001)),
  );
  return target.startTime + share * Math.max(target.duration, 0.001);
}
