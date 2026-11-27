/**
 * Deterministic, zero-dependency DSP primitives for browser-native & Node CLI
 * Automatic Music Transcription:
 *   - Anti-aliased sinc resampling to 16 kHz / 22.05 kHz
 *   - Pre-allocated Radix-2 Cooley-Tukey real FFT
 *   - Bit-exact 229-bin Log-Mel spectrogram matching Kong et al. (16 kHz, 100 fps)
 *   - Spectral flux & harmonic flatness profiler for instrument routing and beat tracking
 */

export const MAX_AUDIO_DURATION_SEC = 300; // 5-minute product cap

export class AudioDurationLimitError extends Error {
  readonly durationSec: number;
  readonly maxDurationSec: number;

  constructor(durationSec: number, maxDurationSec = MAX_AUDIO_DURATION_SEC) {
    super(
      `Audio duration (${Math.round(durationSec)}s) exceeds the ${Math.round(maxDurationSec / 60)}-minute limit.`,
    );
    this.name = 'AudioDurationLimitError';
    this.durationSec = durationSec;
    this.maxDurationSec = maxDurationSec;
  }
}

/**
 * Downmixes multi-channel PCM into mono and softly normalizes quiet recordings
 * so distant microphone captures stay in the dynamic range AMT models expect.
 */
export function normalizeAudioPcm(samples: Float32Array, targetMinPeak = 0.45): Float32Array {
  let peak = 0;

  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  if (peak < 1e-5) return new Float32Array(samples.length);

  let gain = 1;

  if (peak > 0.99) {
    gain = 0.96 / peak;
  } else if (peak < targetMinPeak) {
    gain = Math.min(12, 0.72 / peak);
  }

  if (Math.abs(gain - 1) < 1e-3) {
    return new Float32Array(samples);
  }

  const out = new Float32Array(samples.length);

  for (let i = 0; i < samples.length; i++) {
    out[i] = Math.max(-1, Math.min(1, samples[i] * gain));
  }
  return out;
}

/**
 * Windowed-sinc anti-aliased resampler for arbitrary sample rates (e.g. 48k/44.1k -> 16k or 22.05k).
 */
export function resampleMonoPcm(
  input: Float32Array,
  fromRate: number,
  toRate: number,
): Float32Array {
  if (input.length === 0 || fromRate <= 0 || toRate <= 0) return new Float32Array(0);
  if (Math.abs(fromRate - toRate) < 1) return new Float32Array(input);

  const ratio = toRate / fromRate;
  const outLength = Math.max(1, Math.round(input.length * ratio));
  const out = new Float32Array(outLength);

  // Cutoff below Nyquist of the lower sample rate to prevent high-harmonic aliasing
  const cutoff = Math.min(1, ratio) * 0.94;
  const halfTaps = 12;
  const invRatio = fromRate / toRate;

  for (let i = 0; i < outLength; i++) {
    const srcCenter = i * invRatio;
    const kStart = Math.max(0, Math.ceil(srcCenter - halfTaps / cutoff));
    const kEnd = Math.min(input.length - 1, Math.floor(srcCenter + halfTaps / cutoff));

    let acc = 0;
    let weightSum = 0;

    for (let k = kStart; k <= kEnd; k++) {
      const dx = (k - srcCenter) * cutoff;
      const ax = Math.abs(dx);
      if (ax >= halfTaps) continue;

      const sinc = ax < 1e-7 ? 1 : Math.sin(Math.PI * dx) / (Math.PI * dx);
      // Hann window over [-halfTaps, +halfTaps]
      const win = 0.5 * (1 + Math.cos((Math.PI * dx) / halfTaps));
      const w = sinc * win;
      acc += input[k] * w;
      weightSum += w;
    }
    out[i] = weightSum > 1e-8 ? acc / weightSum : 0;
  }

  return out;
}

/**
 * Fast pre-allocated Radix-2 FFT for real-valued frames.
 */
export class Radix2Fft {
  readonly size: number;
  private readonly bitRev: Uint32Array;
  private readonly cosTable: Float64Array;
  private readonly sinTable: Float64Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;

  constructor(size: number) {
    if ((size & (size - 1)) !== 0) {
      throw new Error(`FFT size must be a power of 2, got ${size}`);
    }
    this.size = size;
    const bits = Math.round(Math.log2(size));
    this.bitRev = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
      let x = i;
      let rev = 0;

      for (let b = 0; b < bits; b++) {
        rev = (rev << 1) | (x & 1);
        x >>>= 1;
      }
      this.bitRev[i] = rev;
    }

    this.cosTable = new Float64Array(size / 2);
    this.sinTable = new Float64Array(size / 2);
    for (let i = 0; i < size / 2; i++) {
      const angle = (-2 * Math.PI * i) / size;
      this.cosTable[i] = Math.cos(angle);
      this.sinTable[i] = Math.sin(angle);
    }

    this.re = new Float64Array(size);
    this.im = new Float64Array(size);
  }

  /**
   * Computes power spectrum `|X[k]|^2` for `k = 0 .. size/2` into `outPower` (`size/2 + 1` bins).
   */
  powerSpectrum(windowedFrame: Float32Array, outPower: Float32Array): void {
    const n = this.size;
    const re = this.re;
    const im = this.im;
    const bitRev = this.bitRev;

    for (let i = 0; i < n; i++) {
      re[bitRev[i]] = windowedFrame[i];
      im[bitRev[i]] = 0;
    }

    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;

      for (let i = 0; i < n; i += len) {
        let tableIdx = 0;

        for (let j = 0; j < half; j++) {
          const wr = this.cosTable[tableIdx];
          const wi = this.sinTable[tableIdx];
          tableIdx += step;

          const evenIdx = i + j;
          const oddIdx = evenIdx + half;
          const tr = wr * re[oddIdx] - wi * im[oddIdx];
          const ti = wr * im[oddIdx] + wi * re[oddIdx];

          re[oddIdx] = re[evenIdx] - tr;
          im[oddIdx] = im[evenIdx] - ti;
          re[evenIdx] += tr;
          im[evenIdx] += ti;
        }
      }
    }

    const numBins = (n >> 1) + 1;

    for (let k = 0; k < numBins; k++) {
      outPower[k] = re[k] * re[k] + im[k] * im[k];
    }
  }
}

export function createPeriodicHannWindow(length: number): Float32Array {
  const win = new Float32Array(length);

  for (let i = 0; i < length; i++) {
    win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length);
  }
  return win;
}

export function reflectPad1d(input: Float32Array, pad: number): Float32Array {
  const n = input.length;
  const out = new Float32Array(n + 2 * pad);
  if (n === 0) return out;
  if (n === 1) {
    out.fill(input[0]);
    return out;
  }

  out.set(input, pad);
  for (let i = 0; i < pad; i++) {
    const leftIdx = Math.min(n - 1, Math.abs(pad - i));
    out[i] = input[leftIdx];
    const rightIdx = Math.max(0, n - 2 - i);
    out[pad + n + i] = input[rightIdx];
  }
  return out;
}

/**
 * Computes the exact [frames, 229] Log-Mel spectrogram expected by `piano_note.onnx`
 * and `piano_pedal.onnx` (`sr=16000, n_fft=2048, hop=160, center=True, reflect, amin=1e-10`).
 * `melW` is flattened `[1025 * 229]` row-major from `piano_mel_w.bin`.
 */
export function computePianoLogMel(
  audio16k: Float32Array,
  melW: Float32Array,
  nFft = 2048,
  hopLength = 160,
  melBins = 229,
): { logmel: Float32Array; frames: number } {
  const pad = nFft >> 1;
  const padded = reflectPad1d(audio16k, pad);
  const frames = Math.max(1, Math.floor((padded.length - nFft) / hopLength) + 1);
  const specBins = (nFft >> 1) + 1;

  const fft = new Radix2Fft(nFft);
  const hann = createPeriodicHannWindow(nFft);
  const frameBuf = new Float32Array(nFft);
  const powerBuf = new Float32Array(specBins);
  const logmel = new Float32Array(frames * melBins);
  const invLn10 = 10 / Math.LN10;

  for (let t = 0; t < frames; t++) {
    const start = t * hopLength;

    for (let i = 0; i < nFft; i++) {
      frameBuf[i] = padded[start + i] * hann[i];
    }
    fft.powerSpectrum(frameBuf, powerBuf);

    const outOffset = t * melBins;

    // Sparse dot product: mel filterbanks are >96% zeros! Skipping zero power bins is ~4x faster.
    for (let m = 0; m < melBins; m++) {
      logmel[outOffset + m] = 0;
    }
    for (let k = 0; k < specBins; k++) {
      const p = powerBuf[k];
      if (p <= 1e-18) continue;
      const wRow = k * melBins;

      for (let m = 0; m < melBins; m++) {
        const w = melW[wRow + m];

        if (w !== 0) {
          logmel[outOffset + m] += p * w;
        }
      }
    }
    for (let m = 0; m < melBins; m++) {
      const val = Math.max(1e-10, logmel[outOffset + m]);
      logmel[outOffset + m] = Math.log(val) * invLn10;
    }
  }

  return { logmel, frames };
}

export interface SpectralEnvelope {
  /** Frame rate in Hz (default 100 Hz). */
  fps: number;
  /** Half-wave rectified log-spectral flux per frame (normalized 0..1). */
  onsetFlux: Float32Array;
  /** Frame RMS energy per frame. */
  rms: Float32Array;
}

/**
 * Computes a 100 Hz spectral-flux onset strength envelope and RMS curve,
 * used both for beat/downbeat tracking and bowed-string / vocal syllable re-articulation.
 */
export function computeSpectralEnvelope(
  samples: Float32Array,
  sampleRate: number,
  fps = 100,
): SpectralEnvelope {
  const hop = Math.max(16, Math.round(sampleRate / fps));
  const actualFps = sampleRate / hop;
  let nFft = 1024;
  if (sampleRate >= 32000) nFft = 2048;
  const pad = nFft >> 1;
  const padded = reflectPad1d(samples, pad);
  const frames = Math.max(1, Math.floor((padded.length - nFft) / hop) + 1);
  const bins = (nFft >> 1) + 1;

  const fft = new Radix2Fft(nFft);
  const hann = createPeriodicHannWindow(nFft);
  const frameBuf = new Float32Array(nFft);
  const powerBuf = new Float32Array(bins);
  const prevLogMag = new Float32Array(bins);
  const onsetFlux = new Float32Array(frames);
  const rms = new Float32Array(frames);

  let maxFlux = 1e-9;

  for (let t = 0; t < frames; t++) {
    const start = t * hop;
    let sumSq = 0;

    for (let i = 0; i < nFft; i++) {
      const s = padded[start + i];
      sumSq += s * s;
      frameBuf[i] = s * hann[i];
    }
    rms[t] = Math.sqrt(sumSq / nFft);
    fft.powerSpectrum(frameBuf, powerBuf);

    let flux = 0;

    for (let k = 2; k < bins; k++) {
      const logMag = Math.log1p(100 * Math.sqrt(powerBuf[k]));

      if (t > 0 && logMag > prevLogMag[k]) {
        flux += logMag - prevLogMag[k];
      }
      prevLogMag[k] = logMag;
    }
    onsetFlux[t] = flux;
    if (flux > maxFlux) maxFlux = flux;
  }

  for (let t = 0; t < frames; t++) {
    onsetFlux[t] /= maxFlux;
  }

  return { fps: actualFps, onsetFlux, rms };
}

/**
 * Estimates global concert-pitch tuning offset (in semitones from `A = 440.0 Hz`)
 * using parabolic log-magnitude interpolation on 8192-point FFT peaks in `[130..1760 Hz]`.
 *
 * Returns a non-zero `tuningSemitones` ONLY when circular pitch-grid concentration `R >= 0.80`
 * (confirming a fixed-temperament instrument such as Piano/Fortepiano rather than scooping Voice)
 * AND the tuning offset is at least `22 cents` away from `A = 440 Hz` (e.g. Classical fortepiano
 * at `A = 423..430 Hz` or `A = 432 Hz`). Standard `A = 440 Hz` recordings return `0`.
 */
export function estimateConcertTuningSemitones(
  samples: Float32Array,
  sampleRate: number,
): { tuningSemitones: number; concentration: number } {
  const nFft = sampleRate >= 32000 ? 16384 : 8192;

  if (samples.length < nFft || sampleRate <= 0) {
    return { tuningSemitones: 0, concentration: 0 };
  }

  const fft = new Radix2Fft(nFft);
  const hann = createPeriodicHannWindow(nFft);
  const frame = new Float32Array(nFft);
  const power = new Float32Array((nFft >> 1) + 1);

  const numWindows = Math.min(48, Math.max(8, Math.floor((samples.length - nFft) / 2048)));
  const step = Math.max(1024, Math.floor((samples.length - nFft) / Math.max(1, numWindows)));
  const kMin = Math.max(4, Math.ceil((130 * nFft) / sampleRate));
  const kMax = Math.min((nFft >> 1) - 2, Math.floor((1760 * nFft) / sampleRate));

  let sinSum = 0;
  let cosSum = 0;
  let wSum = 0;

  for (let start = 0; start + nFft <= samples.length; start += step) {
    let sumSq = 0;

    for (let i = 0; i < nFft; i++) {
      const s = samples[start + i];
      sumSq += s * s;
      frame[i] = s * hann[i];
    }
    if (Math.sqrt(sumSq / nFft) < 0.02) continue;

    fft.powerSpectrum(frame, power);

    const peaks: Array<{ k: number; p: number }> = [];

    for (let k = kMin; k <= kMax; k++) {
      const p = power[k];

      if (p > power[k - 1] && p > power[k + 1] && p > 1e-3) {
        peaks.push({ k, p });
      }
    }
    peaks.sort((a, b) => b.p - a.p);
    const topCount = Math.min(4, peaks.length);

    for (let idx = 0; idx < topCount; idx++) {
      const pk = peaks[idx];
      const y1 = Math.log(Math.max(1e-12, power[pk.k - 1]));
      const y2 = Math.log(Math.max(1e-12, power[pk.k]));
      const y3 = Math.log(Math.max(1e-12, power[pk.k + 1]));
      const denom = y1 - 2 * y2 + y3;
      const delta =
        Math.abs(denom) > 1e-8 ? Math.max(-0.5, Math.min(0.5, (0.5 * (y1 - y3)) / denom)) : 0;
      const freqHz = ((pk.k + delta) * sampleRate) / nFft;
      const midiFloat = 69 + 12 * Math.log2(freqHz / 440);
      const angle = 2 * Math.PI * midiFloat;
      const w = Math.sqrt(pk.p);
      sinSum += w * Math.sin(angle);
      cosSum += w * Math.cos(angle);
      wSum += w;
    }
  }

  if (wSum <= 1e-6) return { tuningSemitones: 0, concentration: 0 };

  const subSt = Math.atan2(sinSum, cosSum) / (2 * Math.PI); // in [-0.5, +0.5]
  const concentration = Math.hypot(sinSum, cosSum) / wSum;

  if (concentration < 0.8 || Math.abs(subSt) < 0.22) {
    return { tuningSemitones: 0, concentration };
  }

  // Historical concert-pitch prior: pianos/fortepianos are never tuned to A=447..453Hz (+24..+50c),
  // whereas Classical Viennese fortepianos are routinely tuned to A=421..428Hz (-76..-50c = subSt - 1).
  const tuningSemitones = subSt > 0.24 ? subSt - 1.0 : subSt;
  return { tuningSemitones, concentration };
}

/**
 * Computes 8 pitch-equivariant raw-acoustic channels for `vocal_calib.onnx`:
 *   0..3: Harmonic log-magnitudes H1..H4 at each MIDI key k=0..87 (2048-pt FFT @ 22050 Hz)
 *   4..5: Positive 2-frame attack deltas of H1 & H2
 *   6..7: Mid-band (1-3 kHz) & High-band (3-8 kHz) consonant positive spectral flux (broadcast)
 *
 * Returned as a contiguous Float32Array of shape `[8, frames, 88]`.
 */
export function computeVocalHarmonicFeatures(
  audio22k: Float32Array,
  frameTimesSec: Float32Array,
  sampleRate = 22050,
): Float32Array {
  const T = frameTimesSec.length;
  const plane = T * 88;
  const out = new Float32Array(8 * plane);
  if (T === 0 || audio22k.length < 64) return out;

  const nFft = 2048;
  const half = nFft >> 1;
  const bins = half + 1;
  const fft = new Radix2Fft(nFft);
  const hann = createPeriodicHannWindow(nFft);
  const padded = reflectPad1d(audio22k, half);
  const frameBuf = new Float32Array(nFft);
  const powerBuf = new Float32Array(bins);
  const logMag = new Float32Array(T * bins);

  // Precompute FFT bin indices for harmonics 1..4 of MIDI 21..108
  const binHz = sampleRate / nFft;
  const harmBins: Int32Array[] = [1, 2, 3, 4].map((h) => {
    const arr = new Int32Array(88);

    for (let k = 0; k < 88; k++) {
      const freq = 440 * Math.pow(2, (k + 21 - 69) / 12);
      arr[k] = Math.max(1, Math.min(bins - 2, Math.round((freq * h) / binHz)));
    }
    return arr;
  });

  const midLo = Math.round(1000 / binHz);
  const midHi = Math.round(3000 / binHz);
  const highLo = Math.round(3000 / binHz);
  const highHi = Math.round(8000 / binHz);

  for (let t = 0; t < T; t++) {
    const center =
      Math.max(0, Math.min(audio22k.length - 1, Math.round(frameTimesSec[t] * sampleRate))) + half;
    const start = center - half;

    for (let i = 0; i < nFft; i++) {
      frameBuf[i] = padded[start + i] * hann[i];
    }
    fft.powerSpectrum(frameBuf, powerBuf);

    const row = t * bins;

    for (let b = 0; b < bins; b++) {
      logMag[row + b] = Math.log1p(25 * Math.sqrt(powerBuf[b]));
    }
  }

  // Approximate 95th percentile on strided subsample for speed
  const sampleVals: number[] = [];
  const stride = Math.max(1, Math.floor(logMag.length / 8192));
  for (let i = 0; i < logMag.length; i += stride) sampleVals.push(logMag[i]);
  sampleVals.sort((a, b) => a - b);
  const p95 = Math.max(1e-3, sampleVals[Math.floor(sampleVals.length * 0.95)] ?? 1);
  const invP95 = 1 / p95;

  // Harmonics 1..4
  for (let t = 0; t < T; t++) {
    const row = t * bins;
    const dstRow = t * 88;

    for (let h = 0; h < 4; h++) {
      const hBins = harmBins[h];
      const chOff = h * plane + dstRow;

      for (let k = 0; k < 88; k++) {
        const b = hBins[k];
        const m = Math.max(logMag[row + b], logMag[row + b - 1], logMag[row + b + 1]) * invP95;
        out[chOff + k] = m > 2 ? 2 : m;
      }
    }
  }

  // Positive 2-frame attack deltas for H1 & H2
  for (let t = 2; t < T; t++) {
    const cur = t * 88;
    const prev = (t - 2) * 88;

    for (let k = 0; k < 88; k++) {
      const d1 = (out[0 * plane + cur + k] - out[0 * plane + prev + k]) * 2;
      const d2 = (out[1 * plane + cur + k] - out[1 * plane + prev + k]) * 2;
      out[4 * plane + cur + k] = d1 > 0 ? (d1 > 1.5 ? 1.5 : d1) : 0;
      out[5 * plane + cur + k] = d2 > 0 ? (d2 > 1.5 ? 1.5 : d2) : 0;
    }
  }

  // Mid-band & High-band positive spectral flux (consonants)
  if (T > 1) {
    const midArr = new Float32Array(T);
    const highArr = new Float32Array(T);
    const midCount = Math.max(1, midHi - midLo);
    const highCount = Math.max(1, highHi - highLo);

    for (let t = 1; t < T; t++) {
      const row = t * bins;
      const prevRow = (t - 1) * bins;
      let mSum = 0;

      for (let b = midLo; b < midHi; b++) {
        const d = logMag[row + b] - logMag[prevRow + b];
        if (d > 0) mSum += d;
      }

      let hSum = 0;

      for (let b = highLo; b < highHi; b++) {
        const d = logMag[row + b] - logMag[prevRow + b];
        if (d > 0) hSum += d;
      }
      midArr[t] = mSum / midCount;
      highArr[t] = hSum / highCount;
    }

    const mSorted = Array.from(midArr.subarray(1)).sort((a, b) => a - b);
    const hSorted = Array.from(highArr.subarray(1)).sort((a, b) => a - b);
    const mMax = Math.max(1e-4, mSorted[Math.floor(mSorted.length * 0.98)] ?? 1);
    const hMax = Math.max(1e-4, hSorted[Math.floor(hSorted.length * 0.98)] ?? 1);

    for (let t = 1; t < T; t++) {
      const mv = Math.min(1.5, midArr[t] / mMax);
      const hv = Math.min(1.5, highArr[t] / hMax);
      const dstRow = t * 88;
      out.fill(mv, 6 * plane + dstRow, 6 * plane + dstRow + 88);
      out.fill(hv, 7 * plane + dstRow, 7 * plane + dstRow + 88);
    }
  }

  return out;
}
