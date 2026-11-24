/**
 * Specialized note & sustain-pedal decoders turning ONNX frame posteriors into
 * sub-frame accurate note events:
 *   1. `decodePianoPosteriors`: Kong et al. analytical sub-frame onset/offset regression
 *      + sustain-pedal finger-offset de-smearing + reverb-echo & overtone-ghost suppression.
 *   2. `decodeBowedStringPosteriors`: Hysteresis + tail-guarded vibrato-locked bowed-string
 *      decoder preserving double-stops & rolled chords without Melodia tail double-splitting.
 *   3. `decodeVocalHumPosteriors`: Global forward-backward Viterbi monophonic decoder fusing
 *      `solo_hcqt` contours + offline MPM (`detectPitchMpm`) clarity, vibrato-immune smoothed
 *      RMS syllable splitting, vocal scoop trimming, and `mergePitchWobbles`.
 */
import { mergePitchWobbles } from '../../src/utils/humTranscription';
import { detectPitchMpm } from '../mpm';
import type { PianoRawPosteriors, SoloHcqtPosteriors } from './amtRuntime';
import type { SpectralEnvelope } from './audioDsp';

export interface DecodedNoteEvent {
  midi: number;
  onsetSec: number;
  /** True acoustic offset (including pedaled ring if sustained). */
  offsetSec: number;
  /** Finger / notation offset (de-smeared under sustain pedal for clean sheet music!). */
  notationOffsetSec: number;
  velocity: number;
  confidence: number;
}

export interface DecodedPedalSpan {
  onsetSec: number;
  offsetSec: number;
}

export interface PianoDecodeOptions {
  onsetThreshold?: number;
  offsetThreshold?: number;
  frameThreshold?: number;
  pedalOffsetThreshold?: number;
  minDurationSec?: number;
}

// ---------------------------------------------------------------------------
// 1. High-Resolution Piano + Pedal Decoder
// ---------------------------------------------------------------------------

function isMonotonicNeighbour1D(
  data: Float32Array,
  stride: number,
  col: number,
  frame: number,
  neighbour: number,
): boolean {
  for (let i = 0; i < neighbour; i++) {
    const leftCurr = data[(frame - i) * stride + col];
    const leftPrev = data[(frame - i - 1) * stride + col];
    if (leftCurr < leftPrev) return false;

    const rightCurr = data[(frame + i) * stride + col];
    const rightNext = data[(frame + i + 1) * stride + col];
    if (rightCurr < rightNext) return false;
  }
  return true;
}

function extractRegressionPeaks(
  regOutput: Float32Array,
  frames: number,
  classes: number,
  threshold: number,
  neighbour: number,
): { binary: Uint8Array; shift: Float32Array } {
  const binary = new Uint8Array(frames * classes);
  const shift = new Float32Array(frames * classes);

  for (let k = 0; k < classes; k++) {
    for (let n = neighbour; n < frames - neighbour; n++) {
      const idx = n * classes + k;
      const xn = regOutput[idx];

      if (xn > threshold && isMonotonicNeighbour1D(regOutput, classes, k, n, neighbour)) {
        binary[idx] = 1;
        const xPrev = regOutput[(n - 1) * classes + k];
        const xNext = regOutput[(n + 1) * classes + k];
        let s = 0;

        if (xPrev > xNext) {
          const denom = xn - xNext;
          if (Math.abs(denom) > 1e-6) s = (xNext - xPrev) / denom / 2;
        } else {
          const denom = xn - xPrev;
          if (Math.abs(denom) > 1e-6) s = (xNext - xPrev) / denom / 2;
        }
        shift[idx] = Math.max(-0.5, Math.min(0.5, s));
      }
    }
  }

  return { binary, shift };
}

export function decodePianoPosteriors(
  post: PianoRawPosteriors,
  opts: PianoDecodeOptions = {},
): { notes: DecodedNoteEvent[]; pedals: DecodedPedalSpan[] } {
  const onsetThreshold = opts.onsetThreshold ?? (post.calibrated ? 0.3 : 0.38);
  const offsetThreshold = opts.offsetThreshold ?? 0.3;
  const frameThreshold = opts.frameThreshold ?? 0.12;
  const pedalOffsetThreshold = opts.pedalOffsetThreshold ?? 0.2;
  const minDurationSec = opts.minDurationSec ?? 0.022;

  const { frames, fps } = post;
  const onsetPeaks = extractRegressionPeaks(post.regOnset, frames, 88, onsetThreshold, 2);
  const offsetPeaks = extractRegressionPeaks(post.regOffset, frames, 88, offsetThreshold, 4);
  const pedalOffPeaks = extractRegressionPeaks(
    post.pedalOffset,
    frames,
    1,
    pedalOffsetThreshold,
    4,
  );

  // Decode sustain pedal spans
  const pedals: DecodedPedalSpan[] = [];
  let pBgn: number | null = null;
  let pDisappear: number | null = null;
  let pOffOccur: number | null = null;

  for (let i = 1; i < frames; i++) {
    const pf = post.pedalFrame[i];

    if (pf >= 0.5 && pf > post.pedalFrame[i - 1] && pBgn === null) {
      pBgn = i;
    }
    if (pBgn !== null && i > pBgn) {
      if (pf <= 0.5 && pDisappear === null) pDisappear = i;
      if (pedalOffPeaks.binary[i] === 1 && pOffOccur === null) pOffOccur = i;

      let fin: number | null = null;
      let shift = 0;

      if (pOffOccur !== null) {
        fin = pOffOccur;
        shift = pedalOffPeaks.shift[fin];
      } else if (pDisappear !== null && i - pDisappear >= 10) {
        fin = pDisappear;
      }

      if (fin !== null) {
        const onsetSec = pBgn / fps;
        const offsetSec = Math.max(onsetSec + 0.08, (fin + shift) / fps);
        pedals.push({ onsetSec, offsetSec });
        pBgn = null;
        pDisappear = null;
        pOffOccur = null;
      }
    }
  }

  // Decode 88 piano keys (MIDI 21 .. 108)
  const rawNotes: DecodedNoteEvent[] = [];

  for (let k = 0; k < 88; k++) {
    let bgn: number | null = null;
    let frameDisappear: number | null = null;
    let offsetOccur: number | null = null;
    let fingerOffsetFrame: number | null = null;

    const emitNote = (
      startFrame: number,
      endFrame: number,
      endShift: number,
      fOff: number | null,
    ) => {
      const startIdx = startFrame * 88 + k;
      const conf = post.regOnset[startIdx];
      const onsetSec = Math.max(0, (startFrame + onsetPeaks.shift[startIdx]) / fps);
      const rawEndSec = (endFrame + endShift) / fps;
      const rawDurSec = rawEndSec - onsetSec;
      // Reject genuine 1..3-frame transient clicks / reverb blips BEFORE clamping!
      if (rawDurSec < minDurationSec) return;
      const offsetSec = rawEndSec;

      // Reject audio-start boundary step artifacts (< 25ms) unless onset confidence is high
      if (onsetSec < 0.025 && conf < 0.68) return;

      // Verify actual vibrating-string frame sustain over the opening 4-5 frames:
      // kills both marginal MP3 pre-echo AND 1-frame transient clicks (`conf >= 0.6`, `frameProb ~ 0.08`)!
      const checkEnd = Math.min(frames, startFrame + 5);
      let fSum = 0;
      for (let f = startFrame; f < checkEnd; f++) fSum += post.frameProb[f * 88 + k];
      const meanEarlyFrame = fSum / Math.max(1, checkEnd - startFrame);
      if (conf < 0.47 && meanEarlyFrame < 0.24) return;
      // Only gate brief staccato notes on `meanEarlyFrame` when onset peak is weak (`< 0.58`),
      // preserving crisp Presto staccato (`mn_piano_1775`) while still rejecting reverb blips!
      if (conf < 0.58 && rawDurSec < 0.065 && meanEarlyFrame < 0.21) return;

      const velNorm = Math.max(0.1, Math.min(1, post.velocity[startIdx]));
      const notationEndSec =
        fOff !== null ? Math.max(onsetSec + 0.08, Math.min(offsetSec, fOff / fps)) : offsetSec;

      rawNotes.push({
        midi: k + 21,
        onsetSec,
        offsetSec,
        notationOffsetSec: notationEndSec,
        velocity: Math.max(20, Math.min(127, Math.round(velNorm * 127))),
        confidence: conf,
      });
    };

    for (let i = 0; i < frames; i++) {
      const idx = i * 88 + k;

      if (onsetPeaks.binary[idx] === 1) {
        if (bgn !== null) {
          // Guard against early room-reverb reflections (40-75ms wall echo):
          // if the same key fired < 8 frames (80ms) ago, frameProb stayed high, and the new
          // onset peak is weaker (< 0.62), ignore the echo reflection instead of re-striking!
          const dtFrames = i - bgn;

          if (
            dtFrames <= 11 &&
            post.regOnset[idx] < 0.76 &&
            post.frameProb[(i - 1) * 88 + k] > 0.28
          ) {
            // Keep `bgn` open without splitting!
          } else {
            const fin = Math.max(i - 1, bgn + 1);
            emitNote(bgn, fin, 0, fingerOffsetFrame);
            frameDisappear = null;
            offsetOccur = null;
            fingerOffsetFrame = null;
            bgn = i;
          }
        } else {
          bgn = i;
        }
      }

      if (bgn !== null && i > bgn) {
        const fp = post.frameProb[idx];
        const ro = post.regOffset[idx];

        if (fingerOffsetFrame === null && post.pedalFrame[i] >= 0.5 && ro >= 0.24 && i - bgn >= 6) {
          fingerOffsetFrame = i;
        }

        if (fp <= frameThreshold && frameDisappear === null) {
          frameDisappear = i;
        }
        if (offsetPeaks.binary[idx] === 1 && offsetOccur === null) {
          offsetOccur = i;
        }

        if (frameDisappear !== null) {
          let fin = frameDisappear;

          if (offsetOccur !== null && offsetOccur - bgn > frameDisappear - offsetOccur) {
            fin = offsetOccur;
          }
          emitNote(bgn, fin, offsetPeaks.shift[fin * 88 + k], fingerOffsetFrame);
          bgn = null;
          frameDisappear = null;
          offsetOccur = null;
          fingerOffsetFrame = null;
        } else if (i - bgn >= 600 || i === frames - 1) {
          emitNote(bgn, i, offsetPeaks.shift[idx], fingerOffsetFrame);
          bgn = null;
          frameDisappear = null;
          offsetOccur = null;
          fingerOffsetFrame = null;
        }
      }
    }
  }

  rawNotes.sort((a, b) => a.onsetSec - b.onsetSec || a.midi - b.midi);

  // Damper-clamped overtone & hammer-transient ghost veto:
  // On a piano, unplayed upper strings have their felt dampers down, so hammer/harmonic
  // crosstalk dies out within 35..160ms while the played fundamental sustains 3x..10x longer!
  // Real played octaves/chords lift together (`candDur ~ fundDur`).
  const filtered = rawNotes.filter((cand) => {
    const candDur = cand.offsetSec - cand.onsetSec;

    // 1. Ultra-brief (< 82ms) low-velocity sympathetic blip struck simultaneously with a strong longer chord note
    if (candDur < 0.082) {
      const hasStrongLongChordMate = rawNotes.some(
        (other) =>
          other !== cand &&
          Math.abs(other.onsetSec - cand.onsetSec) <= 0.032 &&
          other.offsetSec - other.onsetSec > Math.max(0.22, candDur * 3.0) &&
          (candDur < 0.058 || (cand.velocity <= 48 && other.confidence >= 0.8)),
      );
      if (hasStrongLongChordMate) return false;
    }

    // 2. Harmonic partial veto (+12 octave, +19 twelfth, +24 double-octave ONLY — never +28/+31
    // major 3rds/5ths which pianists frequently voice in upper chords!):
    const isOvertoneGhost = rawNotes.some((fund) => {
      const interval = cand.midi - fund.midi;

      if (interval !== 12 && interval !== 19 && interval !== 24) {
        return false;
      }
      if (Math.abs(cand.onsetSec - fund.onsetSec) > 0.035) return false;
      const fundDur = fund.offsetSec - fund.onsetSec;
      const isDamperClamped = candDur < 0.25 && fundDur > Math.max(0.24, candDur * 2.2);
      const isWeakPartial =
        fund.confidence >= 0.65 &&
        ((fund.velocity >= cand.velocity + 15 && cand.confidence < 0.58) ||
          (fund.confidence >= 0.8 && cand.confidence < fund.confidence * 0.65));
      return isDamperClamped || isWeakPartial;
    });

    if (isOvertoneGhost) return false;

    // 3. Reverb-tail & concert-hall back-wall slapback bounce suppression:
    // Suppresses decaying room reflections (80..220ms after a stronger strike or <130ms after damper release).
    if (cand.confidence < 0.56 || (cand.velocity <= 54 && candDur < 0.28)) {
      const hasRecentStrongerSamePitch = rawNotes.some(
        (prev) =>
          prev !== cand &&
          prev.midi === cand.midi &&
          prev.onsetSec < cand.onsetSec - 0.08 &&
          ((cand.onsetSec - prev.offsetSec >= -0.02 &&
            cand.onsetSec - prev.offsetSec <= 0.13 &&
            (cand.confidence < 0.56 || prev.velocity >= cand.velocity + 15)) ||
            (cand.onsetSec - prev.onsetSec >= 0.16 &&
              cand.onsetSec - prev.onsetSec <= 0.225 &&
              prev.velocity >= cand.velocity + 15 &&
              prev.confidence >= 0.72 &&
              cand.confidence < 0.78)),
      );
      if (hasRecentStrongerSamePitch) return false;
    }

    // 4. Low-velocity sympathetic crosstalk concurrent with a loud chord strike
    if (cand.velocity <= 42 && candDur < 0.18 && cand.confidence < 0.62) {
      const hasLoudSimultaneousStrike = rawNotes.some(
        (other) =>
          other !== cand &&
          Math.abs(other.onsetSec - cand.onsetSec) <= 0.03 &&
          other.velocity >= cand.velocity + 28 &&
          other.confidence >= 0.82 &&
          other.offsetSec - other.onsetSec > candDur * 1.8,
      );
      if (hasLoudSimultaneousStrike) return false;
    }

    return true;
  });

  return { notes: filtered, pedals };
}

// ---------------------------------------------------------------------------
// 2. Bowed-Strings Polyphonic + Vibrato-Locked Decoder
// ---------------------------------------------------------------------------

export interface BowedStringDecodeOptions {
  onsetThreshold?: number;
  sustainThreshold?: number;
  melodiaSeedThreshold?: number;
  minNoteFrames?: number;
  energyToleranceFrames?: number;
  minMidi?: number;
  maxMidi?: number;
  /** True when `vibratoScore < 0.16` (senza vibrato / baroque / studio synth strings). */
  lowVibrato?: boolean;
}

function buildInferredOnsets(
  noteProb: Float32Array,
  onsetProb: Float32Array,
  frames: number,
  nDiff = 3,
): Float32Array {
  const frameDiff = new Float32Array(frames * 88);
  let maxOnset = 1e-6;
  let maxDiff = 1e-6;

  for (let i = 0; i < frames * 88; i++) {
    if (onsetProb[i] > maxOnset) maxOnset = onsetProb[i];
  }

  for (let t = nDiff; t < frames; t++) {
    const row = t * 88;

    for (let k = 0; k < 88; k++) {
      // Positive rise over 3 frames (~35ms) catches smooth bow starts FROM SILENCE,
      // while `wasActive` suppresses vibrato/beating swells inside an already-sustaining pitch!
      const rise = Math.max(0, noteProb[row + k] - noteProb[(t - nDiff) * 88 + k]);
      const prevVal = noteProb[(t - nDiff) * 88 + k];
      const wasActive = prevVal > 0.22;
      const val = wasActive ? rise * 0.22 : rise;
      frameDiff[row + k] = val;
      if (val > maxDiff) maxDiff = val;
    }
  }

  const scale = (maxOnset * 0.85) / maxDiff;
  const combined = new Float32Array(frames * 88);

  for (let i = 0; i < frames * 88; i++) {
    combined[i] = Math.max(onsetProb[i], frameDiff[i] * scale);
  }
  return combined;
}

function sharpenFramesWithContour(solo: SoloHcqtPosteriors): Float32Array {
  const sharpened = new Float32Array(solo.frames * 88);

  for (let t = 0; t < solo.frames; t++) {
    const nRow = t * 88;
    const cRow = t * 264;

    for (let k = 0; k < 88; k++) {
      const baseNote = solo.noteProb[nRow + k];
      const cCenter = 3 * k + 1;
      const cMax = Math.max(
        solo.contourProb[cRow + Math.max(0, cCenter - 1)],
        solo.contourProb[cRow + cCenter],
        solo.contourProb[cRow + Math.min(263, cCenter + 1)],
      );
      sharpened[nRow + k] = 0.78 * baseNote + 0.22 * cMax;
    }
  }

  // 3-frame temporal smoothing along each pitch bin so single-frame vibrato notches don't break notes
  const smoothed = new Float32Array(sharpened);

  for (let t = 1; t < solo.frames - 1; t++) {
    const r = t * 88;

    for (let k = 0; k < 88; k++) {
      smoothed[r + k] =
        0.25 * sharpened[(t - 1) * 88 + k] +
        0.5 * sharpened[r + k] +
        0.25 * sharpened[(t + 1) * 88 + k];
    }
  }
  return smoothed;
}

export function decodeBowedStringPosteriors(
  solo: SoloHcqtPosteriors,
  env?: SpectralEnvelope,
  opts: BowedStringDecodeOptions = {},
): DecodedNoteEvent[] {
  const isCalib = Boolean(solo.calibrated);
  const lowVib = opts.lowVibrato ?? false;
  const onsetThresh = opts.onsetThreshold ?? (isCalib ? 0.28 : lowVib ? 0.43 : 0.45);
  const sustainThresh = opts.sustainThreshold ?? (isCalib ? 0.25 : 0.19);
  const melodiaSeedThresh = opts.melodiaSeedThreshold ?? (isCalib ? 0.39 : lowVib ? 0.38 : 0.41);
  const minNoteLen = opts.minNoteFrames ?? 6; // ~70 ms
  const energyTol = opts.energyToleranceFrames ?? (isCalib ? 5 : lowVib ? 5 : 7);
  const minK = Math.max(0, (opts.minMidi ?? 28) - 21); // E1 (Contrabass)
  const maxK = Math.min(87, (opts.maxMidi ?? 100) - 21); // E7 (Violin)

  const nFrames = solo.frames;
  if (nFrames < 4) return [];

  const framesMat = isCalib ? new Float32Array(solo.noteProb) : sharpenFramesWithContour(solo);
  const onsetsMat = isCalib
    ? new Float32Array(solo.onsetProb)
    : buildInferredOnsets(framesMat, solo.onsetProb, nFrames, 3);
  const remaining = new Float32Array(framesMat);

  // Helper: uncalibrated `solo.onsetProb` peaks near the TOP of a bowed-string attack ramp.
  // When `solo.calibrated === true`, `solo_calib.onnx` is already centered on the true onset!
  const refineBowAttackStart = (peakFrame: number, k: number): number => {
    if (isCalib) return peakFrame;
    const maxBackSteps = k < 35 ? 9 : 5;

    if (k >= 35 && solo.onsetProb[peakFrame * 88 + k] >= 0.62) {
      // Crisp upper-string attack: walk back at most 3 frames onto initial bow contact
      let f = peakFrame;

      for (let step = 0; step < 3 && f > 0; step++) {
        const prevProb = solo.noteProb[(f - 1) * 88 + k];
        const currProb = solo.noteProb[f * 88 + k];
        if (prevProb >= 0.14 && prevProb <= currProb * 0.85) f--;
        else break;
      }
      return f;
    }

    let f = peakFrame;

    for (let step = 0; step < maxBackSteps && f > 0; step++) {
      if (
        step >= 2 &&
        f >= 2 &&
        solo.onsetProb[(f - 1) * 88 + k] >= 0.38 &&
        solo.onsetProb[(f - 1) * 88 + k] > solo.onsetProb[f * 88 + k]
      ) {
        break;
      }

      const prevProb = solo.noteProb[(f - 1) * 88 + k];
      const currProb = solo.noteProb[f * 88 + k];

      if (prevProb >= 0.12 && prevProb <= currProb + 0.05) {
        f--;
      } else {
        break;
      }
    }
    return f;
  };

  for (let t = 0; t < nFrames; t++) {
    const row = t * 88;

    for (let k = 0; k < minK; k++) {
      remaining[row + k] = 0;
      onsetsMat[row + k] = 0;
    }
    for (let k = maxK + 1; k < 88; k++) {
      remaining[row + k] = 0;
      onsetsMat[row + k] = 0;
    }
  }

  // 1. Onset pass (processed backwards in time so re-articulated bow strokes cleanly bound earlier strokes)
  const onsetCandidates: Array<{ t: number; k: number }> = [];

  for (let t = 1; t < nFrames - 1; t++) {
    const row = t * 88;

    for (let k = minK; k <= maxK; k++) {
      const v = onsetsMat[row + k];

      if (v >= onsetThresh && v > onsetsMat[(t - 1) * 88 + k] && v >= onsetsMat[(t + 1) * 88 + k]) {
        onsetCandidates.push({ t, k });
      }
    }
  }
  onsetCandidates.reverse();

  const rawSpans: Array<{ startF: number; endF: number; midi: number; amp: number }> = [];

  // Zero `k` across `[startF - 1 .. endF + 3]`, and zero `k +- 1` ONLY on frames where `k +- 1`
  // is weaker than `k` (vibrato sideband), NEVER wiping out a real semitone slur (`53 -> 52`)!
  const zeroSpanAndTail = (startF: number, endF: number, k: number) => {
    const zStart = Math.max(0, startF - 1);
    const zEnd = Math.min(nFrames, endF + 4);

    for (let t = zStart; t < zEnd; t++) {
      const r = t * 88;
      const centerVal = framesMat[r + k];
      remaining[r + k] = 0;
      if (k > 0 && framesMat[r + k - 1] < centerVal * 0.65) {
        remaining[r + k - 1] = 0;
      }
      if (k < 87 && framesMat[r + k + 1] < centerVal * 0.65) {
        remaining[r + k + 1] = 0;
      }
    }
  };

  for (const { t: rawStartF, k } of onsetCandidates) {
    const startF = refineBowAttackStart(rawStartF, k);
    if (startF >= nFrames - 2) continue;
    // Skip if already consumed by a stronger overlapping onset
    if (remaining[Math.min(nFrames - 1, rawStartF + 1) * 88 + k] <= 0.05) continue;

    let i = rawStartF + 1;
    let belowCount = 0;

    while (i < nFrames - 1 && belowCount < energyTol) {
      if (remaining[i * 88 + k] < sustainThresh) belowCount++;
      else belowCount = 0;
      i++;
    }

    const endF = i - belowCount;
    if (endF - startF < minNoteLen) continue;

    let ampSum = 0;
    for (let f = startF; f < endF; f++) ampSum += framesMat[f * 88 + k];
    const amp = ampSum / (endF - startF);
    if (amp < 0.29) continue;

    zeroSpanAndTail(startF, endF, k);
    rawSpans.push({ startF, endF, midi: k + 21, amp });
  }

  // 2. Melodia pass (`melodiaSeedThresh = 0.41`) for slurred legato scale/arpeggio transitions
  while (true) {
    let maxVal = melodiaSeedThresh;
    let maxIdx = -1;

    for (let idx = 0; idx < remaining.length; idx++) {
      if (remaining[idx] > maxVal) {
        maxVal = remaining[idx];
        maxIdx = idx;
      }
    }
    if (maxIdx < 0) break;

    const midF = Math.floor(maxIdx / 88);
    const k = maxIdx % 88;

    let i = midF + 1;
    let below = 0;

    while (i < nFrames - 1 && below < energyTol) {
      if (remaining[i * 88 + k] < sustainThresh) below++;
      else below = 0;
      i++;
    }

    const endF = Math.max(midF + 1, i - 1 - below);

    i = midF - 1;
    below = 0;
    while (i > 0 && below < energyTol) {
      if (remaining[i * 88 + k] < sustainThresh) below++;
      else below = 0;
      i--;
    }

    const startF = refineBowAttackStart(Math.min(midF, i + 1 + below), k);

    zeroSpanAndTail(startF, endF, k);
    if (endF - startF < minNoteLen) continue;

    let ampSum = 0;
    for (let f = startF; f < endF; f++) ampSum += framesMat[f * 88 + k];
    const amp = ampSum / (endF - startF);

    if (amp >= 0.3) {
      rawSpans.push({ startF, endF, midi: k + 21, amp });
    }
  }

  // 3. Same-string reverb-tail clipping: on a bowed string, two pitches within 1..4 semitones
  // are almost always stopped on the SAME physical string (cannot both sustain unless double-stopped
  // across adjacent strings with high energy). If `prev` decays below 0.34 right after `next` enters,
  // truncate `prev`'s room-reverb tail at `next.startF`!
  rawSpans.sort((a, b) => a.startF - b.startF || a.midi - b.midi);
  for (let a = 0; a < rawSpans.length; a++) {
    const prev = rawSpans[a];

    for (let b = a + 1; b < rawSpans.length; b++) {
      const next = rawSpans[b];
      if (next.startF >= prev.endF) break;
      const semiDist = Math.abs(next.midi - prev.midi);

      if (semiDist >= 1 && semiDist <= 4 && next.startF > prev.startF + 3) {
        const checkF = Math.min(nFrames - 1, next.startF + 2);
        const prevEnergyAfter = framesMat[checkF * 88 + (prev.midi - 21)];
        const nextEnergyAfter = framesMat[checkF * 88 + (next.midi - 21)];

        if (prevEnergyAfter < 0.35 && nextEnergyAfter > prevEnergyAfter * 1.35) {
          prev.endF = next.startF;
        }
      }
    }
  }

  // 4. Merge vibrato swells & continuous bow strokes on the same MIDI pitch:
  rawSpans.sort((a, b) => a.midi - b.midi || a.startF - b.startF);
  const mergedSpans: typeof rawSpans = [];

  for (const sp of rawSpans) {
    if (sp.endF - sp.startF < minNoteLen - 1) continue;
    const prev = mergedSpans[mergedSpans.length - 1];

    if (prev && prev.midi === sp.midi && sp.startF - prev.endF <= 6) {
      const k = sp.midi - 21;
      let minValleyFrame = 1;
      const vStart = Math.max(prev.startF + 1, prev.endF - 2);
      const vEnd = Math.min(nFrames - 1, sp.startF + 1);

      for (let f = vStart; f <= vEnd; f++) {
        minValleyFrame = Math.min(minValleyFrame, framesMat[f * 88 + k]);
      }

      let boundaryOnset = 0;
      // `refineBowAttackStart` shifts `sp.startF` back up to 10 frames onto the bow-attack foot,
      // so inspect `[sp.startF - 1 .. min(sp.endF - 1, sp.startF + 10)]` to read the true peak!
      const oStart = Math.max(0, sp.startF - 1);
      const oEnd = Math.min(
        nFrames - 1,
        Math.min(Math.max(sp.startF + 1, sp.endF - 1), sp.startF + 10),
      );

      for (let f = oStart; f <= oEnd; f++) {
        boundaryOnset = Math.max(boundaryOnset, solo.onsetProb[f * 88 + k]);
      }

      // Check whether the audio waveform actually dipped in RMS at the bow change:
      // sustained vibrato / sample loops keep RMS flat (`rmsDipRatio >= 0.78`), whereas real
      // détaché bow reversals either dip in RMS (`< 0.75`), dip in `noteProb`, or have crisp attack transient.
      let rmsDipRatio = 0.7;

      if (env && env.rms.length > 6) {
        const bSec = solo.frameTimesSec[Math.min(nFrames - 1, sp.startF)];
        const bIdx = Math.min(env.rms.length - 1, Math.max(0, Math.round(bSec * env.fps)));
        let prevPeak = 1e-5;
        let nextPeak = 1e-5;
        let valley = Infinity;

        for (let e = Math.max(0, bIdx - 7); e <= Math.max(0, bIdx - 2); e++) {
          prevPeak = Math.max(prevPeak, env.rms[e]);
        }
        for (
          let e = Math.min(env.rms.length - 1, bIdx + 2);
          e <= Math.min(env.rms.length - 1, bIdx + 7);
          e++
        ) {
          nextPeak = Math.max(nextPeak, env.rms[e]);
        }
        for (let e = Math.max(0, bIdx - 2); e <= Math.min(env.rms.length - 1, bIdx + 3); e++) {
          valley = Math.min(valley, env.rms[e]);
        }

        const refPeak = Math.min(prevPeak, nextPeak);
        rmsDipRatio = refPeak > 0.015 ? valley / refPeak : 1;
      }

      const prevLen = prev.endF - prev.startF;
      const isAttackRampPreStub =
        sp.startF - prev.endF <= 2 &&
        prevLen <= 9 &&
        prev.amp < sp.amp * 0.82 &&
        rmsDipRatio >= 0.78;
      const isFlatSustainedLfo =
        minValleyFrame >= 0.52 && rmsDipRatio >= 0.8 && boundaryOnset < (isCalib ? 0.34 : 0.68);
      const isContinuousVibrato = isCalib
        ? isAttackRampPreStub ||
          isFlatSustainedLfo ||
          (minValleyFrame >= 0.45 && boundaryOnset < 0.25)
        : lowVib
          ? isAttackRampPreStub ||
            isFlatSustainedLfo ||
            (minValleyFrame >= 0.48 && boundaryOnset < 0.44)
          : isAttackRampPreStub ||
            isFlatSustainedLfo ||
            (minValleyFrame >= 0.36 &&
              ((boundaryOnset < 0.56 && rmsDipRatio >= 0.74) ||
                boundaryOnset < 0.48 ||
                (prevLen < 12 && boundaryOnset < 0.54 && rmsDipRatio >= 0.78)));
      const isSoftMicroGap = isCalib
        ? sp.startF - prev.endF <= 2 && boundaryOnset < 0.22
        : sp.startF - prev.endF <= (lowVib ? 2 : 4) && boundaryOnset < (lowVib ? 0.42 : 0.48);

      if (isContinuousVibrato || isSoftMicroGap) {
        prev.endF = Math.max(prev.endF, sp.endF);
        prev.amp = Math.max(prev.amp, sp.amp);
        continue;
      }
    }
    mergedSpans.push({ ...sp });
  }

  const events: DecodedNoteEvent[] = mergedSpans
    .map((s) => {
      const onsetSec = solo.frameTimesSec[Math.min(nFrames - 1, s.startF)];
      const offsetSec = Math.max(
        onsetSec + 0.065,
        solo.frameTimesSec[Math.min(nFrames - 1, s.endF)],
      );
      return {
        midi: s.midi,
        onsetSec,
        offsetSec,
        notationOffsetSec: offsetSec,
        velocity: Math.max(35, Math.min(124, Math.round(s.amp * 127))),
        confidence: s.amp,
      };
    })
    .slice()
    .sort((a, b) => a.onsetSec - b.onsetSec || a.midi - b.midi);

  // Filter bowed-string upper partials (+12, +19, +24) while keeping true played double-stops!
  return events.filter((cand) => {
    const isHarmonicGhost = events.some(
      (fund) =>
        (cand.midi - fund.midi === 12 ||
          cand.midi - fund.midi === 19 ||
          cand.midi - fund.midi === 24) &&
        cand.onsetSec >= fund.onsetSec - 0.045 &&
        cand.offsetSec <= fund.offsetSec + 0.09 &&
        cand.confidence < fund.confidence * 0.68 &&
        cand.confidence < 0.6,
    );
    return !isHarmonicGhost;
  });
}

// ---------------------------------------------------------------------------
// 3. Bidirectional Vocal / Hum Decoder (Unifying Hum-to-Score & Vocal Audio)
// ---------------------------------------------------------------------------

export function decodeVocalHumPosteriors(
  solo: SoloHcqtPosteriors,
  audio22k: Float32Array,
  sampleRate = 22050,
): DecodedNoteEvent[] {
  const nFrames = solo.frames;
  if (nFrames < 4) return [];

  const MIN_MIDI = 36;
  const MAX_MIDI = 96;
  const NUM_PITCHES = MAX_MIDI - MIN_MIDI + 1;
  const NUM_STATES = NUM_PITCHES + 1; // state 0 = unvoiced

  const mpmWin = 1024;
  const mpmScratch = new Float32Array(mpmWin);
  const mpmFrameBuf = new Float32Array(mpmWin);
  const rawFrameRms = new Float32Array(nFrames);
  const mpmMidiFloat = new Float32Array(nFrames).fill(-1);
  const mpmClarity = new Float32Array(nFrames);

  let maxRms = 1e-6;

  for (let t = 0; t < nFrames; t++) {
    const centerSample = Math.round(solo.frameTimesSec[t] * sampleRate);
    const start = Math.max(0, Math.min(audio22k.length - mpmWin, centerSample - (mpmWin >> 1)));
    if (start + mpmWin > audio22k.length) continue;

    let sumSq = 0;

    for (let i = 0; i < mpmWin; i++) {
      const s = audio22k[start + i];
      mpmFrameBuf[i] = s;
      sumSq += s * s;
    }

    const rms = Math.sqrt(sumSq / mpmWin);
    rawFrameRms[t] = rms;
    if (rms > maxRms) maxRms = rms;

    if (rms >= 0.008) {
      const res = detectPitchMpm(
        mpmFrameBuf,
        sampleRate,
        { minFrequency: 70, maxFrequency: 1050 },
        mpmScratch,
      );

      if (res && res.clarity >= 0.78) {
        mpmMidiFloat[t] = 69 + 12 * Math.log2(res.frequency / 440);
        mpmClarity[t] = res.clarity;
      }
    }

    // Fuse MIT SwiftF0 neural pitch when available: fills breathy/noisy phone frames where MPM
    // drops out, and resolves MPM autocorrelation octave errors.
    if (solo.swiftMidi && solo.swiftConf && t < solo.swiftMidi.length) {
      const sfM = solo.swiftMidi[t];
      const sfC = solo.swiftConf[t];

      if (sfM > 0 && sfC >= 0.55) {
        if (mpmMidiFloat[t] <= 0) {
          mpmMidiFloat[t] = sfM;
          mpmClarity[t] = Math.min(0.95, 0.72 + 0.25 * sfC);
        } else if (Math.abs(Math.abs(mpmMidiFloat[t] - sfM) - 12) <= 1.2 && sfC >= 0.7) {
          mpmMidiFloat[t] = sfM;
          mpmClarity[t] = Math.min(0.95, 0.75 + 0.22 * sfC);
        } else if (Math.abs(mpmMidiFloat[t] - sfM) <= 0.6) {
          mpmMidiFloat[t] = 0.5 * (mpmMidiFloat[t] + sfM);
          mpmClarity[t] = Math.max(mpmClarity[t], 0.92);
        }
      }
    }
  }

  // Smooth RMS over 5 frames (~58ms) so 5-7 Hz vocal vibrato amplitude shimmer never splits notes!
  const smoothRms = new Float32Array(nFrames);

  for (let t = 0; t < nFrames; t++) {
    let s = 0;
    let c = 0;

    for (let d = -2; d <= 2; d++) {
      const idx = t + d;

      if (idx >= 0 && idx < nFrames) {
        s += rawFrameRms[idx];
        c++;
      }
    }
    smoothRms[t] = s / c;
  }

  // Vibrato-stabilized MPM pitch center (9-frame ~105ms local median when within +-1.2 semitones)
  // Cancels +-0.6 semitone 5.5Hz vocal vibrato oscillations without blurring fast step melismas!
  const smoothMpmMidi = new Float32Array(nFrames).fill(-1);

  for (let t = 0; t < nFrames; t++) {
    if (mpmMidiFloat[t] <= 0) continue;
    const base = mpmMidiFloat[t];
    const winVals: number[] = [];

    for (let d = -4; d <= 4; d++) {
      const idx = t + d;

      if (
        idx >= 0 &&
        idx < nFrames &&
        mpmMidiFloat[idx] > 0 &&
        Math.abs(mpmMidiFloat[idx] - base) <= 1.25
      ) {
        winVals.push(mpmMidiFloat[idx]);
      }
    }
    winVals.sort((a, b) => a - b);
    smoothMpmMidi[t] = winVals[Math.floor(winVals.length * 0.5)];
  }

  // Estimate global a-cappella singer tuning offset via circular mean so +-45c singers never wrap!
  let tunSin = 0;
  let tunCos = 0;
  let tunCount = 0;

  for (let t = 0; t < nFrames; t++) {
    if (mpmClarity[t] >= 0.88 && smoothMpmMidi[t] > 0) {
      const ang = 2 * Math.PI * smoothMpmMidi[t];
      tunSin += Math.sin(ang);
      tunCos += Math.cos(ang);
      tunCount++;
    }
  }

  const rawCircularSemi = tunCount >= 12 ? Math.atan2(tunSin, tunCos) / (2 * Math.PI) : 0;
  const circularR = tunCount >= 12 ? Math.hypot(tunSin, tunCos) / tunCount : 0;
  const tuningOffsetSemi = circularR >= 0.35 ? Math.max(-0.44, Math.min(0.44, rawCircularSemi)) : 0;
  const prevScores = new Float64Array(NUM_STATES).fill(-1e9);
  const currScores = new Float64Array(NUM_STATES);
  const backptr = new Int16Array(nFrames * NUM_STATES);
  prevScores[0] = 0;

  const absTun = Math.abs(tuningOffsetSemi);
  const tunSign = tuningOffsetSemi >= 0 ? 1 : -1;

  // Adaptive room-noise floor: in noisy/reverberant phone rooms the 10th-percentile RMS is higher
  // than studio recordings, so lifting the unvoiced gate above the ambient floor trims reverb tails
  // without clipping soft vocals in quiet rooms.
  const sortedNormRms = new Float32Array(nFrames);
  for (let t = 0; t < nFrames; t++) sortedNormRms[t] = smoothRms[t] / maxRms;
  sortedNormRms.sort();
  const p10NormRms = sortedNormRms[Math.floor(nFrames * 0.1)] ?? 0;
  const adaptiveUnvoicedRms = Math.max(0.042, Math.min(0.11, p10NormRms * 2.1));

  const stateOnset = new Float64Array(NUM_STATES);
  const onsetBoostWeight = solo.calibrated ? 0.8 : 0;

  for (let t = 0; t < nFrames; t++) {
    const nRow = t * 88;
    const cRow = t * 264;
    const normRms = smoothRms[t] / maxRms;

    let maxNoteProb = 0;
    const emitLog = new Float64Array(NUM_STATES);
    stateOnset[0] = 0;

    for (let s = 1; s < NUM_STATES; s++) {
      const midi = MIN_MIDI + (s - 1);
      const k = midi - 21;
      const kShift = Math.max(0, Math.min(87, k + tunSign));
      const hcqtNote =
        absTun >= 0.12
          ? (1 - absTun) * solo.noteProb[nRow + k] + absTun * solo.noteProb[nRow + kShift]
          : solo.noteProb[nRow + k];
      const cCenter = Math.max(1, Math.min(262, Math.round(3 * k + 1 + tuningOffsetSemi * 3)));
      const hcqtContour = Math.max(
        solo.contourProb[cRow + cCenter - 1],
        solo.contourProb[cRow + cCenter],
        solo.contourProb[cRow + cCenter + 1],
      );
      let prob = solo.calibrated
        ? 0.82 * hcqtNote + 0.18 * hcqtContour
        : 0.56 * hcqtNote + 0.44 * hcqtContour;

      if (smoothMpmMidi[t] > 0) {
        const correctedMpm = smoothMpmMidi[t] - tuningOffsetSemi;
        const dist = Math.abs(midi - correctedMpm);
        const mpmWeight = solo.calibrated ? 0.22 : 0.42;

        if (dist <= 0.78) {
          prob = Math.min(0.99, prob + mpmWeight * mpmClarity[t] * (1 - dist * 0.9));
        } else if (Math.abs(midi - (correctedMpm + 12)) <= 0.85) {
          prob *= 0.22;
        }
      }

      if (prob > maxNoteProb) maxNoteProb = prob;
      emitLog[s] = Math.log(Math.max(1e-4, prob));
      if (onsetBoostWeight > 0) {
        stateOnset[s] =
          absTun >= 0.15
            ? Math.max(solo.onsetProb[nRow + k], solo.onsetProb[nRow + kShift] * 0.85)
            : solo.onsetProb[nRow + k];
      }
    }

    // Reject true inter-phrase breath & room noise while preserving soft sustained vowels!
    const isSilentOrUnvoiced =
      normRms < adaptiveUnvoicedRms || (maxNoteProb < 0.23 && mpmClarity[t] < 0.78);
    const unvoicedProb = isSilentOrUnvoiced
      ? 0.96
      : Math.max(0.05, Math.min(0.88, 1 - maxNoteProb * 1.12));
    emitLog[0] = Math.log(unvoicedProb);

    for (let s = 0; s < NUM_STATES; s++) {
      let bestPrev = 0;
      let bestVal = -1e12;
      const enterBonus = onsetBoostWeight > 0 && s > 0 ? onsetBoostWeight * stateOnset[s] : 0;

      for (let p = 0; p < NUM_STATES; p++) {
        let trans = 0;

        if (p === s) {
          trans = 0;
        } else if (p === 0 || s === 0) {
          trans = -2.4 + enterBonus;
        } else {
          const jump = Math.abs(s - p);

          if (jump === 12 || jump === 24) {
            trans = -4.5;
          } else {
            trans = -1.95 - 0.11 * Math.min(12, jump) + enterBonus;
          }
        }

        const cand = prevScores[p] + trans;

        if (cand > bestVal) {
          bestVal = cand;
          bestPrev = p;
        }
      }
      currScores[s] = bestVal + emitLog[s];
      backptr[t * NUM_STATES + s] = bestPrev;
    }

    prevScores.set(currScores);
  }

  const statePath = new Int16Array(nFrames);
  let bestFinalState = 0;
  let bestFinalScore = prevScores[0];

  for (let s = 1; s < NUM_STATES; s++) {
    if (prevScores[s] > bestFinalScore) {
      bestFinalScore = prevScores[s];
      bestFinalState = s;
    }
  }
  statePath[nFrames - 1] = bestFinalState;
  for (let t = nFrames - 1; t >= 1; t--) {
    statePath[t - 1] = backptr[t * NUM_STATES + statePath[t]];
  }

  // Segment contiguous pitch runs, splitting same-pitch repeated syllables on consonant closures
  // (`smoothRms < 0.30 * peak` recovering to `>= 0.70 * peak`) or clear neural onset peaks (`>= 0.44`)!
  const rawRuns: Array<{ startF: number; endF: number; midi: number }> = [];
  let runStart = -1;
  let runMidi = -1;
  let runPeakRms = 0;
  let dipFrame: number | null = null;
  let dipMinRms = 0;

  for (let t = 0; t < nFrames; t++) {
    const st = statePath[t];
    const midi = st === 0 ? -1 : MIN_MIDI + (st - 1);

    if (midi < 0) {
      if (runMidi >= 0) {
        rawRuns.push({ startF: runStart, endF: t, midi: runMidi });
        runMidi = -1;
      }
      continue;
    }

    if (runMidi < 0) {
      runStart = t;
      runMidi = midi;
      runPeakRms = smoothRms[t];
      dipFrame = null;
      dipMinRms = smoothRms[t];
      continue;
    }

    if (midi !== runMidi) {
      rawRuns.push({ startF: runStart, endF: t, midi: runMidi });
      runStart = t;
      runMidi = midi;
      runPeakRms = smoothRms[t];
      dipFrame = null;
      dipMinRms = smoothRms[t];
      continue;
    }

    const k = midi - 21;
    const kShift = Math.max(0, Math.min(87, k + tunSign));
    const onsetAt = (f: number) =>
      absTun >= 0.15
        ? Math.max(solo.onsetProb[f * 88 + k], solo.onsetProb[f * 88 + kShift] * 0.85)
        : solo.onsetProb[f * 88 + k];
    const onsetVal = onsetAt(t);
    let prevOnset = t >= 1 ? onsetAt(t - 1) : 0;

    for (let j = Math.max(runStart, t - 4); j < t; j++) {
      prevOnset = Math.min(prevOnset, onsetAt(j));
    }

    let localMinRms = smoothRms[t];

    for (let j = Math.max(runStart, t - 4); j <= Math.min(nFrames - 1, t + 1); j++) {
      localMinRms = Math.min(localMinRms, smoothRms[j]);
    }

    const isStrongSyllableOnset =
      t - runStart >= 8 &&
      t < nFrames - 1 &&
      (solo.calibrated
        ? (onsetVal >= 0.32 && localMinRms < 0.88 * runPeakRms) || onsetVal >= 0.48
        : (onsetVal >= 0.5 && localMinRms < 0.68 * runPeakRms) || onsetVal >= 0.72) &&
      onsetVal > prevOnset * 1.45 &&
      onsetVal >= onsetAt(t - 1) &&
      onsetVal >= onsetAt(t + 1);

    if (smoothRms[t] < 0.36 * runPeakRms) {
      if (dipFrame === null) {
        dipFrame = t;
        dipMinRms = smoothRms[t];
      } else {
        dipMinRms = Math.min(dipMinRms, smoothRms[t]);
      }
    } else if (dipFrame === null) {
      runPeakRms = Math.max(runPeakRms, smoothRms[t]);
    } else if (t - dipFrame > 18) {
      // Sustained decrescendo rather than a consonant closure — re-baseline!
      runPeakRms = smoothRms[t];
      dipFrame = null;
    }

    const isConsonantClosureSplit =
      dipFrame !== null &&
      dipFrame - runStart >= 8 &&
      smoothRms[t] >= Math.max(dipMinRms * 2.0, 0.52 * runPeakRms);

    if (isStrongSyllableOnset || isConsonantClosureSplit) {
      const splitAt = dipFrame ?? t;
      rawRuns.push({ startF: runStart, endF: splitAt, midi: runMidi });
      runStart = t;
      runPeakRms = smoothRms[t];
      dipFrame = null;
      dipMinRms = smoothRms[t];
    }
  }
  if (runMidi >= 0) {
    rawRuns.push({ startF: runStart, endF: nFrames - 1, midi: runMidi });
  }

  // Trim brief vocal attack scoops (< 75ms adjacent-step glide into a much longer sustained vowel)
  const cleanedRuns: Array<{ startF: number; endF: number; midi: number }> = [];

  for (let i = 0; i < rawRuns.length; i++) {
    const cur = rawRuns[i];
    const next = rawRuns[i + 1];
    const curDur =
      solo.frameTimesSec[Math.min(nFrames - 1, cur.endF)] -
      solo.frameTimesSec[Math.min(nFrames - 1, cur.startF)];

    if (
      next &&
      curDur < 0.075 &&
      next.startF - cur.endF <= 1 &&
      Math.abs(next.midi - cur.midi) <= 2 &&
      next.endF - next.startF > (cur.endF - cur.startF) * 2.8
    ) {
      next.startF = cur.startF;
      continue;
    }
    if (curDur >= 0.068) {
      cleanedRuns.push(cur);
    }
  }

  const asRecordedMidi = cleanedRuns.map((r) => ({
    midi: r.midi,
    velocity: 92,
    startMs: solo.frameTimesSec[Math.min(nFrames - 1, r.startF)] * 1000,
    endMs: solo.frameTimesSec[Math.min(nFrames - 1, r.endF)] * 1000,
  }));

  // Collapse operatic wide-vibrato 1-semitone trill oscillations (`A -> B -> A [-> B ...]`
  // with zero breath gap and half-cycles <= 165ms) into one sustained note!
  const trillCollapsed: typeof asRecordedMidi = [];
  let idx = 0;

  while (idx < asRecordedMidi.length) {
    const first = asRecordedMidi[idx];
    let j = idx + 1;

    while (j < asRecordedMidi.length) {
      const prev = asRecordedMidi[j - 1];
      const cur = asRecordedMidi[j];
      const gapMs = cur.startMs - prev.endMs;
      const curDurMs = cur.endMs - cur.startMs;

      if (
        gapMs <= 25 &&
        Math.abs(cur.midi - first.midi) <= 1 &&
        Math.abs(cur.midi - prev.midi) === 1 &&
        curDurMs <= 185
      ) {
        j++;
      } else {
        break;
      }
    }

    const spanLen = j - idx;

    // Require either 3+ alternating segments (`A -> B -> A` where middle lobe <= 145ms, or `A -> B -> A -> B...`)
    if (
      spanLen >= 4 ||
      (spanLen === 3 &&
        asRecordedMidi[idx + 2].midi === first.midi &&
        asRecordedMidi[idx + 1].endMs - asRecordedMidi[idx + 1].startMs <= 145)
    ) {
      const pitchDur = new Map<number, number>();

      for (let m = idx; m < j; m++) {
        const seg = asRecordedMidi[m];
        pitchDur.set(seg.midi, (pitchDur.get(seg.midi) ?? 0) + (seg.endMs - seg.startMs));
      }

      let domMidi = first.midi;
      let bestDur = -1;

      for (const [mPitch, d] of pitchDur) {
        if (d > bestDur) {
          bestDur = d;
          domMidi = mPitch;
        }
      }
      trillCollapsed.push({
        midi: domMidi,
        velocity: first.velocity,
        startMs: first.startMs,
        endMs: asRecordedMidi[j - 1].endMs,
      });
      idx = j;
      continue;
    }

    trillCollapsed.push({ ...first });
    idx++;
  }

  // Merge remaining micro-glitches (< 95ms, 1 semitone) and adjacent identical pitches with zero gap
  const wobbleMerged = mergePitchWobbles(trillCollapsed, {
    maxWobbleMs: 95,
    maxWobbleRatio: 0.24,
    maxWobbleSemitones: 1,
  });

  return wobbleMerged.map((n) => ({
    midi: n.midi,
    onsetSec: n.startMs / 1000,
    offsetSec: Math.max(n.startMs / 1000 + 0.07, n.endMs / 1000),
    notationOffsetSec: Math.max(n.startMs / 1000 + 0.07, n.endMs / 1000),
    velocity: n.velocity,
    confidence: 0.88,
  }));
}
