import { Clef, InstrumentPreset } from '../../models/types';
import type { SoloHcqtPosteriors } from './amtRuntime';
import type { SpectralEnvelope } from './audioDsp';

export type AudioInstrumentMode =
  | 'auto'
  | 'piano'
  | 'piano_1h'
  | 'violin'
  | 'viola'
  | 'cello'
  | 'contrabass'
  | 'voice_hum';

export type DetectedFamily = 'piano' | 'bowed_strings' | 'voice_hum';
export type DetectedInstrumentFamily = DetectedFamily;

export interface InstrumentProfileResult {
  family: DetectedFamily;
  preset: InstrumentPreset;
  staves: 1 | 2;
  clef: Clef;
  medianMidi: number;
  pitchSpanSemitones: number;
  polyphony90: number;
  vibratoScore: number;
  percussiveness: number;
}

/**
 * Profiles an audio recording using a fast `solo_hcqt` pass + spectral envelope
 * to determine whether the solo instrument is Piano (1 or 2 hands), Bowed Strings
 * (Violin / Viola / Cello / Contrabass), or Voice / Hum.
 */
export function profileAudioInstrument(
  solo: SoloHcqtPosteriors,
  env: SpectralEnvelope,
  mode: AudioInstrumentMode = 'auto',
): InstrumentProfileResult {
  // Gather active frame statistics from solo_hcqt noteProb [frames * 88] (MIDI 21..108)
  const activeCounts: number[] = [];
  const strictNonHarmonicCounts: number[] = [];
  const activeMidis: number[] = [];
  let wideSimultaneousFrames = 0;
  let totalNoteOnsets = 0;
  let sharpHammerOnsets = 0;

  for (let t = 0; t < solo.frames; t++) {
    const row = t * 88;
    const rawPeaks: Array<{ k: number; p: number }> = [];

    for (let k = 0; k < 88; k++) {
      const p = solo.noteProb[row + k];
      const left = k > 0 ? solo.noteProb[row + k - 1] : 0;
      const right = k < 87 ? solo.noteProb[row + k + 1] : 0;

      if (p >= 0.36 && p >= left && p >= right) {
        rawPeaks.push({ k, p });
      }
    }

    // Strip upper harmonic partials (+12 octave, +19 twelfth, +24 double-octave) of lower fundamentals
    // so solo Cello/Viola/Violin overtones never masquerade as 2-hand Piano chords!
    const fundPeaks = rawPeaks.filter(
      (pk) =>
        !rawPeaks.some(
          (low) =>
            (pk.k - low.k === 12 || pk.k - low.k === 19 || pk.k - low.k === 24) &&
            pk.p < low.p * 0.92,
        ),
    );

    // Also compute vowel-formant & vibrato-tolerant non-harmonic polyphony (12+-1, 19+-1, 24+-1, 28)
    // so strong vocal formant harmonics on solo singers never masquerade as polyphonic double-stops!
    const strictFundPeaks = rawPeaks.filter(
      (pk) =>
        !rawPeaks.some((low) => {
          const d = pk.k - low.k;
          return (
            (Math.abs(d - 12) <= 1 || Math.abs(d - 19) <= 1 || Math.abs(d - 24) <= 1 || d === 28) &&
            pk.p < low.p * 1.8
          );
        }),
    );

    if (strictFundPeaks.length > 0) {
      strictNonHarmonicCounts.push(strictFundPeaks.length);
    }

    if (fundPeaks.length > 0) {
      activeCounts.push(fundPeaks.length);
      const minK = fundPeaks[0].k;
      const maxK = fundPeaks[fundPeaks.length - 1].k;
      if (maxK - minK >= 13) wideSimultaneousFrames++;
      for (const fp of fundPeaks) {
        activeMidis.push(fp.k + 21);
        if (t > 0 && t < solo.frames - 1) {
          const onVal = solo.onsetProb[row + fp.k];

          if (
            onVal >= 0.24 &&
            onVal >= solo.onsetProb[(t - 1) * 88 + fp.k] &&
            onVal >= solo.onsetProb[(t + 1) * 88 + fp.k]
          ) {
            totalNoteOnsets++;
            if (onVal >= 0.56) sharpHammerOnsets++;
          }
        }
      }
    }
  }

  const sharpOnsetRatio = totalNoteOnsets >= 4 ? sharpHammerOnsets / totalNoteOnsets : 0;
  const sortedCounts = activeCounts.slice().sort((a, b) => a - b);
  const polyphony90 =
    sortedCounts.length > 0
      ? sortedCounts[Math.min(sortedCounts.length - 1, Math.floor(sortedCounts.length * 0.9))]
      : 1;
  const meanPoly =
    activeCounts.length > 0 ? activeCounts.reduce((s, c) => s + c, 0) / activeCounts.length : 1;

  const sortedMidis = activeMidis.slice().sort((a, b) => a - b);
  const p05Midi = sortedMidis.length > 0 ? sortedMidis[Math.floor(sortedMidis.length * 0.05)] : 60;
  const p95Midi =
    sortedMidis.length > 0
      ? sortedMidis[Math.min(sortedMidis.length - 1, Math.floor(sortedMidis.length * 0.95))]
      : 60;
  const medianMidi =
    sortedMidis.length > 0 ? sortedMidis[Math.floor(sortedMidis.length * 0.5)] : 60;
  const pitchSpanSemitones = Math.max(0, p95Midi - p05Midi);

  const sortedStrictCounts = strictNonHarmonicCounts.slice().sort((a, b) => a - b);
  const nonHarmonicPoly90 =
    sortedStrictCounts.length > 0
      ? sortedStrictCounts[
          Math.min(sortedStrictCounts.length - 1, Math.floor(sortedStrictCounts.length * 0.9))
        ]
      : 1;

  // Measure tuning-invariant frame-to-frame pitch derivative (`vibratoScore`) AND circular
  // pitch-grid concentration (`pitchConcentration`) on the 264-bin contour (3 bins/semitone):
  //   - Piano/Fortepiano strings have fixed frequency (`vibratoScore < 0.045`, `pitchConcentration > 0.80`)
  //     even when tuned off A=440Hz (e.g. Classical A=423Hz or A=432Hz!).
  //   - Bowed strings center notes on equal/just temperament (`pitchConcentration >= 0.48`) with
  //     5-7 Hz vibrato modulation (`vibratoScore ~ 0.05..0.28`).
  //   - Solo human singing/humming scoops & drifts across semitone centers (`pitchConcentration < 0.45`).
  let glideFrames = 0;
  let voicedContourFrames = 0;
  let sinSum = 0;
  let cosSum = 0;
  let weightSum = 0;
  let prevAngle: number | null = null;
  let prevNearK = -1;

  for (let t = 0; t < solo.frames; t++) {
    const cRow = t * 264;
    let bestBin = -1;
    let bestVal = 0.35;

    for (let b = 2; b < 262; b++) {
      const v = solo.contourProb[cRow + b];

      if (v > bestVal) {
        bestVal = v;
        bestBin = b;
      }
    }
    if (bestBin < 0) {
      prevAngle = null;
      prevNearK = -1;
      continue;
    }

    // Center local centroid around `bestBin` (not `3*k+1`) so non-440Hz concert tuning never clips!
    let num = 0;
    let den = 0;

    for (let d = -2; d <= 2; d++) {
      const idx = bestBin + d;

      if (idx >= 0 && idx < 264) {
        const w = solo.contourProb[cRow + idx];
        num += idx * w;
        den += w;
      }
    }

    const exactBin = den > 1e-5 ? num / den : bestBin;
    const midiFloat = (exactBin - 1) / 3;
    const angle = 2 * Math.PI * midiFloat;
    sinSum += bestVal * Math.sin(angle);
    cosSum += bestVal * Math.cos(angle);
    weightSum += bestVal;

    const nearK = Math.round(midiFloat);
    voicedContourFrames++;
    if (prevNearK === nearK && prevAngle !== null) {
      let deltaSt = (angle - prevAngle) / (2 * Math.PI);
      deltaSt -= Math.round(deltaSt);
      if (Math.abs(deltaSt) > 0.036) {
        glideFrames++;
      }
    }
    prevNearK = nearK;
    prevAngle = angle;
  }

  const vibratoScore = voicedContourFrames > 10 ? glideFrames / voicedContourFrames : 0;
  const pitchConcentration = weightSum > 1e-5 ? Math.hypot(sinSum, cosSum) / weightSum : 0.8;

  // Measure attack percussiveness from spectral flux peaks vs sustained RMS
  let highFluxPeaks = 0;
  let activeEnvFrames = 0;

  for (let t = 1; t < env.onsetFlux.length - 1; t++) {
    if (env.rms[t] > 0.015) activeEnvFrames++;
    if (
      env.onsetFlux[t] > 0.32 &&
      env.onsetFlux[t] >= env.onsetFlux[t - 1] &&
      env.onsetFlux[t] >= env.onsetFlux[t + 1]
    ) {
      highFluxPeaks++;
    }
  }

  const percussiveness = activeEnvFrames > 0 ? (highFluxPeaks * env.fps) / activeEnvFrames : 0;

  // Explicit mode overrides
  if (mode !== 'auto') {
    if (mode === 'piano') {
      return {
        family: 'piano',
        preset: InstrumentPreset.Piano,
        staves: pitchSpanSemitones >= 14 || p05Midi < 57 ? 2 : 1,
        clef: medianMidi < 55 ? Clef.Bass : Clef.Treble,
        medianMidi,
        pitchSpanSemitones,
        polyphony90,
        vibratoScore,
        percussiveness,
      };
    }
    if (mode === 'piano_1h') {
      return {
        family: 'piano',
        preset: InstrumentPreset.Piano,
        staves: 1,
        clef: medianMidi < 55 ? Clef.Bass : Clef.Treble,
        medianMidi,
        pitchSpanSemitones,
        polyphony90,
        vibratoScore,
        percussiveness,
      };
    }
    if (mode === 'voice_hum') {
      return {
        family: 'voice_hum',
        preset: InstrumentPreset.Voice,
        staves: 1,
        clef: medianMidi < 55 ? Clef.Bass : Clef.Treble,
        medianMidi,
        pitchSpanSemitones,
        polyphony90,
        vibratoScore,
        percussiveness,
      };
    }

    const clefMap: Record<'violin' | 'viola' | 'cello' | 'contrabass', [Clef, InstrumentPreset]> = {
      violin: [Clef.Treble, InstrumentPreset.Violin],
      viola: [Clef.Alto, InstrumentPreset.Viola],
      cello: [Clef.Bass, InstrumentPreset.Cello],
      contrabass: [Clef.Bass, InstrumentPreset.DoubleBass],
    };
    const [clef, preset] = clefMap[mode];
    return {
      family: 'bowed_strings',
      preset,
      staves: 1,
      clef,
      medianMidi,
      pitchSpanSemitones,
      polyphony90,
      vibratoScore,
      percussiveness,
    };
  }

  // Automatic classification (`mode === 'auto'`):
  // 1. Piano/Fortepiano strings have low frame-to-frame pitch derivative (`vibratoScore < 0.045`),
  // tight circular pitch-grid concentration (`>= 0.72`), AND multi-voice chords or sharp hammer attacks.
  // (Any low-vibrato solo Cello that passes this check is caught by `isWeakPianoOnStrings` in Stage A.)
  const wideShare = activeCounts.length > 0 ? wideSimultaneousFrames / activeCounts.length : 0;
  const isClearlyPiano =
    vibratoScore < 0.045 &&
    pitchConcentration >= 0.72 &&
    (wideShare > 0.045 ||
      (polyphony90 >= 2 && sharpOnsetRatio >= 0.25) ||
      meanPoly >= 1.24 ||
      sharpOnsetRatio >= 0.5);

  if (isClearlyPiano) {
    const needsGrandStaff =
      wideShare > 0.04 ||
      polyphony90 >= 2 ||
      (p05Midi <= 58 && p95Midi >= 63) ||
      pitchSpanSemitones >= 15;
    return {
      family: 'piano',
      preset: InstrumentPreset.Piano,
      staves: needsGrandStaff ? 2 : 1,
      clef: needsGrandStaff ? Clef.Treble : medianMidi < 55 ? Clef.Bass : Clef.Treble,
      medianMidi,
      pitchSpanSemitones,
      polyphony90,
      vibratoScore,
      percussiveness,
    };
  }

  // 2. Distinguish Bowed Strings vs Monophonic Voice/Hum:
  // Solo Voice/Hum sits in vocal register `[40..80]` and either scoops/drifts across semitone
  // centers (`pitchConcentration < 0.36` with vibrato and no wide chords) or is monophonic
  // (`nonHarmonicPoly90 <= 1`) with vocal pitch concentration (`< 0.45`, or `< 0.54` with vibrato).
  const isMonophonicVoice =
    medianMidi >= 40 &&
    medianMidi <= 80 &&
    ((pitchConcentration < 0.36 && vibratoScore >= 0.14 && nonHarmonicPoly90 <= 2) ||
      (nonHarmonicPoly90 <= 1 &&
        (pitchConcentration < 0.45 ||
          (polyphony90 <= 1 && pitchConcentration < 0.54 && vibratoScore >= 0.19))));

  if (!isMonophonicVoice) {
    let clef = Clef.Treble;
    let preset = InstrumentPreset.Violin;

    if (medianMidi < 45) {
      clef = Clef.Bass;
      preset = InstrumentPreset.DoubleBass;
    } else if (medianMidi < 58) {
      clef = Clef.Bass;
      preset = InstrumentPreset.Cello;
    } else if (
      (p05Midi >= 48 && p05Midi < 55) ||
      (p05Midi >= 48 && p95Midi <= 77 && medianMidi < 65)
    ) {
      // Violin's lowest open string is G3 (MIDI 55), so C3..F#3 (48..54) is physically Viola!
      clef = Clef.Alto;
      preset = InstrumentPreset.Viola;
    }
    return {
      family: 'bowed_strings',
      preset,
      staves: 1,
      clef,
      medianMidi,
      pitchSpanSemitones,
      polyphony90,
      vibratoScore,
      percussiveness,
    };
  }

  return {
    family: 'voice_hum',
    preset: InstrumentPreset.Voice,
    staves: 1,
    clef: medianMidi < 55 ? Clef.Bass : Clef.Treble,
    medianMidi,
    pitchSpanSemitones,
    polyphony90,
    vibratoScore,
    percussiveness,
  };
}
