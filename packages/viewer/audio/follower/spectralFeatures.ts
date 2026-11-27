import { detectPitchMpm } from '../mpm';
import { FollowerInstrumentProfile, FollowerObservationFrame } from './ScoreFollowerEngine';
import { normalizeChroma } from './scoreCompiler';

const MIN_PIANO_FREQ = 27.5; // A0
const MAX_PIANO_FREQ = 4186.0; // C8
const MIN_VIOLIN_FREQ = 190.0; // Below G3 (196 Hz)
const MAX_VIOLIN_FREQ = 3520.0; // A7

export interface SpectralExtractorOptions {
  sampleRate?: number;
  fftSize?: number;
  instrumentProfile?: FollowerInstrumentProfile;
}

/**
 * Zero-allocation real-time acoustic feature extractor for the Score Follower.
 *
 * Converts raw time-domain PCM frames (`Float32Array`) into `FollowerObservationFrame`
 * objects containing:
 * - RMS level
 * - 12-bin Pitch-Class Chroma (via Hann-windowed radix-2 FFT)
 * - 12-bin Onset-Diff Chroma (half-wave rectified positive spectral difference, isolating
 *   newly attacked piano/violin notes from sustain-pedal tail resonance)
 * - Spectral Flux onset strength (`0..1`)
 * - Monophonic fundamental pitch (`pitchMidiFloat` & `pitchClarity`) via McLeod Pitch Method (MPM)
 */
export class SpectralFeatureExtractor {
  private readonly sampleRate: number;
  private readonly fftSize: number;
  private instrumentProfile: FollowerInstrumentProfile;

  private readonly hannWindow: Float32Array;
  private readonly fftReal: Float32Array;
  private readonly fftImag: Float32Array;
  private readonly magSpectrum: Float32Array;
  private readonly prevMagSpectrum: Float32Array;
  private readonly binToPitchClass: Int8Array;
  private readonly binWeight: Float32Array;
  private readonly mpmScratch: Float32Array;
  private readonly prevRawChroma: Float32Array;

  private runningFluxMean = 0.02;

  constructor(options: SpectralExtractorOptions = {}) {
    this.sampleRate = options.sampleRate ?? 44100;
    this.fftSize = options.fftSize ?? 2048;
    this.instrumentProfile = options.instrumentProfile ?? 'piano';

    const n = this.fftSize;
    const halfN = n >> 1;

    this.hannWindow = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.hannWindow[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    }

    this.fftReal = new Float32Array(n);
    this.fftImag = new Float32Array(n);
    this.magSpectrum = new Float32Array(halfN);
    this.prevMagSpectrum = new Float32Array(halfN);
    this.binToPitchClass = new Int8Array(halfN);
    this.binWeight = new Float32Array(halfN);
    this.mpmScratch = new Float32Array(n);
    this.prevRawChroma = new Float32Array(12);

    this.precomputeBinMappings();
  }

  setInstrumentProfile(profile: FollowerInstrumentProfile): void {
    if (this.instrumentProfile !== profile) {
      this.instrumentProfile = profile;
      this.precomputeBinMappings();
    }
  }

  reset(): void {
    this.prevMagSpectrum.fill(0);
    this.prevRawChroma.fill(0);
    this.runningFluxMean = 0.02;
  }

  private precomputeBinMappings(): void {
    const halfN = this.fftSize >> 1;
    const minFreq = this.instrumentProfile === 'violin' ? MIN_VIOLIN_FREQ : MIN_PIANO_FREQ;
    const maxFreq = this.instrumentProfile === 'violin' ? MAX_VIOLIN_FREQ : MAX_PIANO_FREQ;

    for (let bin = 0; bin < halfN; bin++) {
      const freq = (bin * this.sampleRate) / this.fftSize;

      if (freq < minFreq || freq > maxFreq) {
        this.binToPitchClass[bin] = -1;
        this.binWeight[bin] = 0;
        continue;
      }

      const midiFloat = 69 + 12 * Math.log2(freq / 440);
      const nearestMidi = Math.round(midiFloat);
      const centsOff = Math.abs(midiFloat - nearestMidi) * 100;

      // Weight bins closest to semitone centers higher to reduce spectral leakage between adjacent keys
      const tuningWeight = Math.exp(-(centsOff * centsOff) / (2 * 28 * 28));
      // Mild high-frequency rolloff so upper partials don't overwhelm fundamentals
      const rolloff = 1 / (1 + Math.max(0, freq - 800) / 1800);

      this.binToPitchClass[bin] = ((nearestMidi % 12) + 12) % 12;
      this.binWeight[bin] = tuningWeight * rolloff;
    }
  }

  /**
   * Extracts a complete `FollowerObservationFrame` from a time-domain PCM buffer.
   */
  extractFrame(timeDomain: Float32Array, timeSec: number): FollowerObservationFrame {
    const n = Math.min(this.fftSize, timeDomain.length);
    const halfN = this.fftSize >> 1;

    // 1. Compute RMS & apply Hann window for FFT
    let sumSq = 0;
    this.fftReal.fill(0);
    this.fftImag.fill(0);

    for (let i = 0; i < n; i++) {
      const sample = timeDomain[i];
      sumSq += sample * sample;
      this.fftReal[i] = sample * this.hannWindow[i];
    }

    const rms = Math.sqrt(sumSq / Math.max(1, n));

    if (rms < 0.003) {
      // Near-silent frame: decay previous spectrum and return fast
      for (let b = 0; b < halfN; b++) {
        this.prevMagSpectrum[b] *= 0.5;
      }
      for (let c = 0; c < 12; c++) {
        this.prevRawChroma[c] *= 0.5;
      }
      return {
        timeSec,
        rms,
        pitchMidiFloat: null,
        pitchClarity: 0,
        chroma: new Float32Array(12),
        onsetChroma: new Float32Array(12),
        onsetStrength: 0,
      };
    }

    // 2. In-place Radix-2 Cooley-Tukey FFT
    fftInPlace(this.fftReal, this.fftImag);

    // 3. Magnitude spectrum, Spectral Flux, and 12-bin Chroma projection
    const rawChroma = new Float32Array(12);
    const onsetChroma = new Float32Array(12);
    let rawFlux = 0;

    for (let bin = 1; bin < halfN; bin++) {
      const re = this.fftReal[bin];
      const im = this.fftImag[bin];
      const mag = Math.sqrt(re * re + im * im);
      this.magSpectrum[bin] = mag;

      const pc = this.binToPitchClass[bin];

      if (pc >= 0) {
        const w = this.binWeight[bin];
        const weightedMag = mag * w;
        rawChroma[pc] += weightedMag;

        // Half-wave rectified spectral difference for onset detection & onset chroma
        const diff = mag - this.prevMagSpectrum[bin];

        if (diff > 0) {
          rawFlux += diff * w;
          onsetChroma[pc] += diff * w;
        }
      }

      // Exponentially smooth previous magnitude so sustain tails are suppressed in onsetChroma
      this.prevMagSpectrum[bin] = Math.max(mag, this.prevMagSpectrum[bin] * 0.72);
    }

    // Also include positive chroma-level jumps in onsetChroma
    for (let c = 0; c < 12; c++) {
      const chromaDiff = Math.max(0, rawChroma[c] - this.prevRawChroma[c] * 0.8);
      onsetChroma[c] = 0.6 * onsetChroma[c] + 0.4 * chromaDiff;
      this.prevRawChroma[c] = rawChroma[c];
    }

    // Normalize chroma vectors
    const chroma = normalizeChroma(rawChroma);
    normalizeChroma(onsetChroma);

    // Adaptive spectral flux normalization into `0..1`
    this.runningFluxMean = 0.92 * this.runningFluxMean + 0.08 * Math.max(0.005, rawFlux);
    const fluxRatio = rawFlux / Math.max(0.005, this.runningFluxMean * 2.2);
    const onsetStrength = Math.max(0, Math.min(1, fluxRatio));

    // 4. Monophonic Pitch Detection (MPM)
    // Always run MPM for violin/generic, and for piano when a single note might be sounding
    const minFreq = this.instrumentProfile === 'violin' ? MIN_VIOLIN_FREQ : 65;
    const maxFreq = this.instrumentProfile === 'violin' ? MAX_VIOLIN_FREQ : 1600;

    let pitchMidiFloat: number | null = null;
    let pitchClarity = 0;

    const mpm = detectPitchMpm(
      timeDomain,
      this.sampleRate,
      { minFrequency: minFreq, maxFrequency: maxFreq },
      this.mpmScratch,
    );

    if (mpm && Number.isFinite(mpm.frequency) && mpm.clarity >= 0.55) {
      pitchMidiFloat = 69 + 12 * Math.log2(mpm.frequency / 440);
      pitchClarity = mpm.clarity;
    }

    return {
      timeSec,
      rms,
      pitchMidiFloat,
      pitchClarity,
      chroma,
      onsetChroma,
      onsetStrength,
    };
  }
}

/**
 * Fast in-place Radix-2 Cooley-Tukey FFT.
 * `real` and `imag` must have power-of-2 length.
 */
export function fftInPlace(real: Float32Array, imag: Float32Array): void {
  const n = real.length;

  // Bit-reversal permutation
  let j = 0;

  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }

    let m = n >> 1;

    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Butterfly updates
  for (let size = 2; size <= n; size <<= 1) {
    const halfSize = size >> 1;
    const angleStep = (-2 * Math.PI) / size;
    const wStepReal = Math.cos(angleStep);
    const wStepImag = Math.sin(angleStep);

    for (let i = 0; i < n; i += size) {
      let wReal = 1.0;
      let wImag = 0.0;

      for (let k = 0; k < halfSize; k++) {
        const evenIdx = i + k;
        const oddIdx = evenIdx + halfSize;

        const oddReal = real[oddIdx];
        const oddImag = imag[oddIdx];

        const tReal = wReal * oddReal - wImag * oddImag;
        const tImag = wReal * oddImag + wImag * oddReal;

        real[oddIdx] = real[evenIdx] - tReal;
        imag[oddIdx] = imag[evenIdx] - tImag;
        real[evenIdx] += tReal;
        imag[evenIdx] += tImag;

        const nextWReal = wReal * wStepReal - wImag * wStepImag;
        wImag = wReal * wStepImag + wImag * wStepReal;
        wReal = nextWReal;
      }
    }
  }
}
