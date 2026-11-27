/**
 * McLeod Pitch Method (MPM) — a normalised square-difference function with
 * key-maximum picking and parabolic interpolation. Pure and DOM-free so it can
 * be unit tested directly.
 *
 * Reference: Philip McLeod & Geoff Wyvill, "A Smarter Way to Find Pitch" (2005).
 */

export interface MpmOptions {
  minFrequency?: number;
  maxFrequency?: number;
  /** Fraction of the strongest key maximum a candidate must reach to be chosen. */
  peakCutoff?: number;
}

export interface MpmResult {
  /** Fundamental frequency in Hz. */
  frequency: number;
  /** Periodicity confidence in 0..1. */
  clarity: number;
}

const DEFAULT_MIN_FREQUENCY = 65;
const DEFAULT_MAX_FREQUENCY = 1200;
const DEFAULT_PEAK_CUTOFF = 0.93;

export function detectPitchMpm(
  buf: Float32Array | number[],
  sampleRate: number,
  options: MpmOptions = {},
  /** Optional scratch buffer to avoid per-call allocation. */
  scratch?: Float32Array,
): MpmResult | null {
  const minFrequency = options.minFrequency ?? DEFAULT_MIN_FREQUENCY;
  const maxFrequency = options.maxFrequency ?? DEFAULT_MAX_FREQUENCY;
  const peakCutoff = options.peakCutoff ?? DEFAULT_PEAK_CUTOFF;

  const n = buf.length;
  const maxLag = Math.min(n - 1, Math.ceil(sampleRate / minFrequency));
  const minLag = Math.max(1, Math.floor(sampleRate / maxFrequency));
  if (maxLag <= minLag + 2) return null;

  const nsdf = scratch && scratch.length > maxLag ? scratch : new Float32Array(maxLag + 1);

  for (let tau = 0; tau <= maxLag; tau++) {
    let acf = 0;
    let divisor = 0;

    for (let i = 0; i < n - tau; i++) {
      acf += buf[i] * buf[i + tau];
      divisor += buf[i] * buf[i] + buf[i + tau] * buf[i + tau];
    }
    nsdf[tau] = divisor > 0 ? (2 * acf) / divisor : 0;
  }

  // Key maxima: the highest local maximum within each positive lobe of the NSDF,
  // after the initial lobe around tau = 0.
  const keyMaxima: number[] = [];
  let tau = minLag;
  while (tau < maxLag && nsdf[tau] > 0) tau++;
  while (tau < maxLag && nsdf[tau] <= 0) tau++;

  let currentMax = -1;

  for (; tau < maxLag; tau++) {
    if (nsdf[tau] > nsdf[tau - 1] && nsdf[tau] >= nsdf[tau + 1]) {
      if (currentMax < 0 || nsdf[tau] > nsdf[currentMax]) currentMax = tau;
    }
    if (nsdf[tau + 1] <= 0) {
      if (currentMax >= 0) {
        keyMaxima.push(currentMax);
        currentMax = -1;
      }
      while (tau < maxLag && nsdf[tau + 1] <= 0) tau++;
    }
  }
  if (currentMax >= 0) keyMaxima.push(currentMax);
  if (keyMaxima.length === 0) return null;

  let strongest = 0;
  for (const pos of keyMaxima) strongest = Math.max(strongest, nsdf[pos]);
  if (strongest <= 0) return null;

  const threshold = peakCutoff * strongest;
  const chosen = keyMaxima.find((pos) => nsdf[pos] >= threshold) ?? keyMaxima[0];

  const a = chosen > 0 ? nsdf[chosen - 1] : nsdf[chosen];
  const b = nsdf[chosen];
  const c = chosen < maxLag ? nsdf[chosen + 1] : nsdf[chosen];
  const denom = a + c - 2 * b;
  const delta = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  const period = chosen + delta;
  if (period <= 0) return null;

  const clarity = Math.max(0, Math.min(1, b - 0.25 * (a - c) * delta));
  const frequency = sampleRate / period;

  if (frequency < minFrequency || frequency > maxFrequency || !Number.isFinite(frequency)) {
    return null;
  }

  return { frequency, clarity };
}
