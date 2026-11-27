/**
 * A synthetic room impulse response for the convolution reverb.
 *
 * Built from a handful of early reflections followed by a diffuse tail: noise
 * that decays by 60 dB over `rt60` seconds and is low-passed so the tail gets
 * darker as it goes, the way air and soft surfaces take the top end away. Nothing
 * is recorded, so there is no licence to carry and no file to download.
 *
 * The noise is seeded, not random. The MP3 export renders the mix a second time,
 * and a reverb that differs on every render would not match what the user heard.
 */

export interface RoomImpulseOptions {
  sampleRate: number;
  /** Seconds for the tail to fall by 60 dB. */
  rt60: number;
  /** Cutoff in Hz of the low-pass on the tail. Lower means a more muffled room. */
  dampeningHz: number;
  /** Length of the response in seconds. Defaults to the tail plus a little. */
  seconds?: number;
  /** Span of early wall reflections in seconds (smaller for studio/salon, wider for concert hall). */
  earlyReflectionSpanSec?: number;
  /** Time in seconds for the diffuse late tail to bloom behind early reflections. */
  diffusionBloomSec?: number;
}

const EARLY_REFLECTION_COUNT = 12;
const EARLY_REFLECTION_MAX_SEC = 0.07;
const DEFAULT_DIFFUSION_BLOOM_SEC = 0.018;
/** Largest tail the convolver is asked to carry, to keep the per-note cost bounded. */
const MAX_SECONDS = 4;

/** A small seeded generator, so each channel gets its own fixed noise stream. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function renderChannel(
  options: Required<Omit<RoomImpulseOptions, 'seconds'>> & { length: number },
  seed: number,
): Float32Array<ArrayBuffer> {
  const { sampleRate, rt60, dampeningHz, earlyReflectionSpanSec, diffusionBloomSec, length } =
    options;
  const random = seededRandom(seed);
  const out = new Float32Array(length);

  // 60 dB of decay over rt60: amplitude is 10^(-3t / rt60).
  const decayPerSec = (3 * Math.LN10) / rt60;
  const bloomTau = Math.max(0.002, diffusionBloomSec);

  let lowPassed = 0;

  for (let n = 0; n < length; n++) {
    const t = n / sampleRate;
    // Progressive high-frequency air absorption: early reflections start brighter and
    // cool down toward a warm, dark late tail as high frequencies are absorbed by air/walls.
    const currentHz = Math.min(
      sampleRate * 0.42,
      dampeningHz * (0.65 + 1.35 * Math.exp((-2.4 * t) / Math.max(0.2, rt60))),
    );
    const alpha = 1 - Math.exp((-2 * Math.PI * currentHz) / sampleRate);
    const white = random() * 2 - 1;
    lowPassed += alpha * (white - lowPassed);
    const bloom = 1 - 0.55 * Math.exp(-t / bloomTau);
    out[n] = lowPassed * bloom * Math.exp(-decayPerSec * t);
  }

  // Early reflections: sparse, decaying taps in the first few tens of milliseconds,
  // smoothed across a 3-sample kernel so wooden wall reflections never click at Nyquist.
  for (let k = 0; k < EARLY_REFLECTION_COUNT; k++) {
    const at = Math.floor((0.004 + random() * earlyReflectionSpanSec) * sampleRate);
    if (at >= length) continue;
    const sign = random() < 0.5 ? -1 : 1;
    const tap = sign * 0.6 * Math.pow(0.8, k);
    out[at] += tap * 0.6;
    if (at > 0) out[at - 1] += tap * 0.2;
    if (at + 1 < length) out[at + 1] += tap * 0.2;
  }

  // Normalise to a unit peak so the wet level is set by the mixer, not the room size.
  let peak = 0;
  for (let n = 0; n < length; n++) peak = Math.max(peak, Math.abs(out[n]));
  if (peak > 0) for (let n = 0; n < length; n++) out[n] /= peak;

  return out;
}

/**
 * Two channels of impulse response. The channels use different noise streams, so
 * the reverb is decorrelated between the ears instead of collapsing to mono.
 */
export function roomImpulseChannels(
  options: RoomImpulseOptions,
): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const seconds = Math.min(options.seconds ?? options.rt60 + 0.1, MAX_SECONDS);
  const length = Math.max(1, Math.floor(seconds * options.sampleRate));
  const shared = {
    sampleRate: options.sampleRate,
    rt60: options.rt60,
    dampeningHz: options.dampeningHz,
    earlyReflectionSpanSec: options.earlyReflectionSpanSec ?? EARLY_REFLECTION_MAX_SEC,
    diffusionBloomSec: options.diffusionBloomSec ?? DEFAULT_DIFFUSION_BLOOM_SEC,
    length,
  };

  return [renderChannel(shared, 1), renderChannel(shared, 2)];
}
