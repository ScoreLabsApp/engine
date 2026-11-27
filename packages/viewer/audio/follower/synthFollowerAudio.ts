import { FollowerInstrumentProfile, FollowerObservationFrame } from './ScoreFollowerEngine';
import { CompiledFollowerScore } from './scoreCompiler';
import { SpectralFeatureExtractor } from './spectralFeatures';

const SAMPLE_RATE = 44100;
const FFT_SIZE = 2048;

const PIANO_HARMONICS = [1.0, 0.55, 0.32, 0.18, 0.09, 0.04];
const VIOLIN_HARMONICS = [1.0, 0.72, 0.5, 0.35, 0.22, 0.12];

export interface SynthPcmStreamOptions {
  instrumentProfile: FollowerInstrumentProfile;
  frameHopSec?: number;
  tempoMultiplier?: (stepIdx: number) => number;
  vibratoCents?: number;
  wrongNoteStepIndices?: Set<number>;
  skippedStepIndices?: Set<number>;
  /** Additive room noise amplitude (e.g. 0.005). Default: `0.002`. */
  noiseAmplitude?: number;
  /** Fraction of previous chord energy that rings into the next chord (sustain pedal). */
  sustainTailFactor?: number;
  includeAccompanimentInAudio?: boolean;
}

export interface SynthesizedPcmFrame {
  frame: FollowerObservationFrame;
  trueStep: number;
  trueMeasure: number;
  trueBeat: number;
}

/**
 * Synthesizes a 2048-sample 44.1kHz PCM buffer for a given set of sounding MIDI notes
 * with realistic harmonic overtones, attack transients, vibrato, and additive room noise.
 */
export function synthesizeChordPcmBuffer(
  midis: readonly number[],
  instrumentProfile: FollowerInstrumentProfile,
  timeSec: number,
  options: {
    vibratoCents?: number;
    noiseAmplitude?: number;
    isAttackFrame?: boolean;
    tailMidis?: readonly number[];
    sustainTailFactor?: number;
  } = {},
): Float32Array {
  const {
    vibratoCents = 0,
    noiseAmplitude = 0.002,
    isAttackFrame = false,
    tailMidis = [],
    sustainTailFactor = 0,
  } = options;

  const buf = new Float32Array(FFT_SIZE);
  const harmonics = instrumentProfile === 'violin' ? VIOLIN_HARMONICS : PIANO_HARMONICS;

  // Deterministic pseudo-random noise from timeSec so unit tests are 100% reproducible
  let seed = Math.floor(timeSec * 100000) + 12345;

  const nextRand = (): number => {
    seed = (seed * 1664525 + 1013904223) | 0;
    return ((seed >>> 0) / 4294967296) * 2 - 1;
  };

  if (midis.length === 0 && (tailMidis.length === 0 || sustainTailFactor <= 0)) {
    for (let i = 0; i < FFT_SIZE; i++) {
      buf[i] = noiseAmplitude * 0.4 * nextRand();
    }
    return buf;
  }

  const vibratoSemitones = (vibratoCents / 100) * Math.sin(2 * Math.PI * 6.0 * timeSec);
  const attackBoost = isAttackFrame ? 1.35 : 1.0;

  for (let i = 0; i < FFT_SIZE; i++) {
    const t = timeSec + i / SAMPLE_RATE;
    let sample = 0;

    // Primary sounding notes
    for (let m = 0; m < midis.length; m++) {
      const midi = midis[m] + (instrumentProfile === 'violin' ? vibratoSemitones : 0);
      const f0 = 440 * Math.pow(2, (midi - 69) / 12);

      for (let h = 0; h < harmonics.length; h++) {
        const freq = f0 * (h + 1);
        if (freq >= SAMPLE_RATE * 0.45) break;
        sample += harmonics[h] * Math.sin(2 * Math.PI * freq * t);
      }
    }

    // Sustain pedal tail notes from previous step
    if (sustainTailFactor > 0 && tailMidis.length > 0) {
      for (let m = 0; m < tailMidis.length; m++) {
        const f0 = 440 * Math.pow(2, (tailMidis[m] - 69) / 12);

        for (let h = 0; h < 3; h++) {
          const freq = f0 * (h + 1);
          if (freq >= SAMPLE_RATE * 0.45) break;
          sample += sustainTailFactor * harmonics[h] * Math.sin(2 * Math.PI * freq * t);
        }
      }
    }

    const normDiv = Math.max(1, midis.length * 1.8);
    buf[i] = (sample / normDiv) * 0.35 * attackBoost + noiseAmplitude * nextRand();
  }

  return buf;
}

/**
 * Renders a compiled score into a sequence of raw 44.1kHz PCM audio buffers and passes
 * every buffer through `SpectralFeatureExtractor` (FFT -> Chroma / OnsetChroma / MPM).
 */
export function renderPcmObservationStream(
  compiled: CompiledFollowerScore,
  options: SynthPcmStreamOptions,
): SynthesizedPcmFrame[] {
  const {
    instrumentProfile,
    frameHopSec = 0.03,
    tempoMultiplier = () => 1.0,
    vibratoCents = 0,
    wrongNoteStepIndices = new Set(),
    skippedStepIndices = new Set(),
    noiseAmplitude = 0.002,
    sustainTailFactor = 0,
    includeAccompanimentInAudio = false,
  } = options;

  const extractor = new SpectralFeatureExtractor({
    sampleRate: SAMPLE_RATE,
    fftSize: FFT_SIZE,
    instrumentProfile,
  });

  const out: SynthesizedPcmFrame[] = [];
  let timeSec = 0;
  let prevAudioMidis: number[] = [];

  for (const step of compiled.steps) {
    if (skippedStepIndices.has(step.stepIndex)) continue;

    const mult = tempoMultiplier(step.stepIndex);
    const stepDurSec = step.expectedDurationSec / mult;
    const numFrames = Math.max(2, Math.round(stepDurSec / frameHopSec));

    let playedMidis = [...step.soundingMidis];

    if (wrongNoteStepIndices.has(step.stepIndex) && playedMidis.length > 0) {
      playedMidis = playedMidis.map((m) => m + 5);
    }

    const audioMidis = includeAccompanimentInAudio
      ? [...playedMidis, ...step.accompanimentMidis]
      : playedMidis;

    for (let f = 0; f < numFrames; f++) {
      const frac = f / numFrames;
      const pcm = synthesizeChordPcmBuffer(audioMidis, instrumentProfile, timeSec, {
        vibratoCents,
        noiseAmplitude,
        isAttackFrame: f === 0 && audioMidis.length > 0,
        tailMidis: prevAudioMidis,
        sustainTailFactor: f < Math.ceil(numFrames * 0.5) ? sustainTailFactor : 0,
      });

      const obs = extractor.extractFrame(pcm, timeSec);

      out.push({
        frame: obs,
        trueStep: step.stepIndex,
        trueMeasure: step.measureIndex,
        trueBeat: step.onsetQuarters + frac * step.durationQuarters,
      });

      timeSec += frameHopSec;
    }

    if (audioMidis.length > 0) {
      prevAudioMidis = audioMidis;
    }
  }

  return out;
}
