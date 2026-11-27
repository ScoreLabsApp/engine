import { Score } from '../../models/Score';
import { DURATION_VALUES, Duration, TieSpan } from '../../models/types';
import { getOttavaSpans, spanAt } from '../performance/spans';
import { buildTimeline } from '../performance/timeline';

/**
 * Harmonic overtone weights used when building expected 12-bin Chroma vectors.
 *
 * A real piano or violin tone puts significant energy into its 2nd, 3rd, 4th, and 5th
 * harmonics (octave, octave+fifth, double octave, major third). Including these weights
 * in the score's expected chroma template makes cosine similarity against live acoustic
 * FFT chroma dramatically cleaner.
 */
const HARMONIC_SEMITONE_OFFSETS = [0, 12, 19, 24, 28, 31];
const HARMONIC_WEIGHTS = [1.0, 0.55, 0.35, 0.2, 0.12, 0.08];

export interface CompileFollowerOptions {
  /** Which part in `score.parts` the user is playing (0-based). */
  partIndex: number;
  /**
   * When true, skips repeat barlines, 1st-ending voltas, and D.C./D.S. jumps,
   * stepping forward linearly. Default: `false`.
   */
  skipRepeats?: boolean;
  /**
   * When true (in multi-part scores), blends the accompaniment parts into
   * `combinedChroma` and marks solo rests where accompaniment is playing so the
   * follower can track the accompaniment during solo rests. Default: `false`.
   */
  hearAccompaniment?: boolean;
  /** Starting measure index (0-based). Default: `0`. */
  startMeasure?: number;
  /**
   * Relative weight (0..1) given to accompaniment parts when `hearAccompaniment`
   * is enabled and both primary and accompaniment parts are playing. Default: `0.35`.
   */
  accompanimentWeight?: number;
}

export interface FollowerStep {
  /** Sequential index in `CompiledFollowerScore.steps`. */
  stepIndex: number;
  /** Index into `playbackSequence` (distinguishes 1st pass vs 2nd pass of a repeat). */
  sequenceIndex: number;
  /** 0-based measure index in the Score model. */
  measureIndex: number;
  /** Position within the measure, in quarter notes from the barline. */
  onsetQuarters: number;
  /** Duration of this step in quarter notes until the next step (or end of measure). */
  durationQuarters: number;
  /** Cumulative quarter notes from the start of the compiled sequence. */
  cumulativeQuarters: number;
  /** Written tempo at this measure, in quarter-note BPM. */
  tempoBpm: number;
  /** Expected duration of this step at written tempo, in seconds. */
  expectedDurationSec: number;
  /**
   * Sounding MIDI pitches newly attacked at this exact onset on the selected part.
   * Empty if this step is a rest or only holds tied/sustained notes from an earlier onset.
   */
  attackedMidis: number[];
  /**
   * All sounding MIDI pitches active (either newly attacked or sustaining) during this step
   * on the selected part.
   */
  soundingMidis: number[];
  /** Sounding MIDI pitches active in non-selected accompaniment parts during this step. */
  accompanimentMidis: number[];
  /** L2-normalized 12-bin harmonic chroma vector for the selected part alone. */
  primaryChroma: Float32Array;
  /**
   * L2-normalized 12-bin harmonic chroma vector combining primary and accompaniment
   * (when `hearAccompaniment` is true, or during accompaniment-active solo rests).
   */
  combinedChroma: Float32Array;
  /** True when the selected part has no sounding notes during this step. */
  isRest: boolean;
  /** True when `isRest` is true on the selected part, but accompaniment parts have sounding notes. */
  hasAccompanimentNotes: boolean;
}

export interface CompiledFollowerScore {
  partIndex: number;
  skipRepeats: boolean;
  hearAccompaniment: boolean;
  /** Sequence of measure indices in playback order. */
  playbackSequence: number[];
  /** Ordered sequence of score states for the alignment engine. */
  steps: FollowerStep[];
  /** Fast lookup from `measureIndex` to the first `stepIndex` that visits that measure. */
  firstStepByMeasure: Map<number, number>;
}

/**
 * Builds an L2-normalized 12-bin pitch-class chroma vector from a list of sounding MIDI notes,
 * incorporating natural harmonic overtone weights.
 */
export function buildHarmonicChroma(midis: readonly number[], out?: Float32Array): Float32Array {
  const chroma = out ?? new Float32Array(12);
  chroma.fill(0);

  if (midis.length === 0) return chroma;

  for (let i = 0; i < midis.length; i++) {
    const midi = midis[i];

    for (let h = 0; h < HARMONIC_SEMITONE_OFFSETS.length; h++) {
      const pitchClass = (((Math.round(midi) + HARMONIC_SEMITONE_OFFSETS[h]) % 12) + 12) % 12;
      chroma[pitchClass] += HARMONIC_WEIGHTS[h];
    }
  }

  return normalizeChroma(chroma);
}

/** Normalizes a 12-bin chroma vector in-place to unit L2 norm. */
export function normalizeChroma(chroma: Float32Array): Float32Array {
  let normSq = 0;

  for (let i = 0; i < 12; i++) {
    normSq += chroma[i] * chroma[i];
  }
  if (normSq > 1e-9) {
    const invNorm = 1 / Math.sqrt(normSq);

    for (let i = 0; i < 12; i++) {
      chroma[i] *= invNorm;
    }
  }
  return chroma;
}

/** Cosine similarity in `[0, 1]` between two L2-normalized 12-bin chroma vectors. */
export function chromaCosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < 12; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA <= 1e-9 || normB <= 1e-9) return 0;
  return Math.max(0, Math.min(1, dot / Math.sqrt(normA * normB)));
}

/**
 * Produces a score copy with repeats stripped and voltas resolved so `buildTimeline`
 * walks straight through without jumping back or playing 1st-ending branches.
 */
function stripRepeatsForStraightThrough(score: Score): Score {
  const totalMeasures = score.parts[0]?.staves[0]?.measures.length ?? 0;
  if (totalMeasures === 0) return score;

  // Identify 1st-ending volta measures to skip when playing straight through.
  // In standard practice, when skipping repeats, players skip the 1st ending and
  // jump directly into the last ending.
  let newScore = score;

  for (let m = 0; m < totalMeasures; m++) {
    const existing = score.measureMetadata[m];
    const filteredDirs = (existing?.roadmapDirections ?? []).filter((d) => {
      const n = d.toLowerCase();
      return (
        !n.includes('d.s.') &&
        !n.includes('dal segno') &&
        !n.includes('d.c.') &&
        !n.includes('da capo') &&
        !n.includes('to coda') &&
        !n.includes('al coda')
      );
    });
    newScore = newScore.withMeasureMetadata(m, {
      repeats: [],
      volta: undefined,
      roadmapDirections: filteredDirs,
    });
  }
  return newScore;
}

/**
 * Computes the straight-through measure sequence when `skipRepeats` is true:
 * skips non-final volta brackets (e.g. 1st endings) and plays linearly.
 */
function getStraightThroughSequence(score: Score, startMeasure: number): number[] {
  const totalMeasures = score.parts[0]?.staves[0]?.measures.length ?? 0;
  const seq: number[] = [];
  let activeVoltaNumbers: number[] = [];

  // Pre-scan voltas to know which numbers are non-final vs final in a group
  for (let m = Math.max(0, startMeasure); m < totalMeasures; m++) {
    const meta = score.measureMetadata[m];

    if (meta?.volta) {
      if (meta.volta.type === 'start' || meta.volta.type === 'both') {
        activeVoltaNumbers = meta.volta.numbers;
      }
    }

    const nums = meta?.volta?.numbers?.length ? meta.volta.numbers : activeVoltaNumbers;

    // If this measure is exclusively a 1st ending (e.g., [1]) and the next measure has a higher volta (e.g., [2]),
    // skip the 1st ending in straight-through mode.
    let isNonFinalVolta = false;

    if (nums.length > 0 && !nums.includes(2) && nums.includes(1)) {
      // Look ahead within a few bars for a 2nd ending
      for (let look = m + 1; look < Math.min(totalMeasures, m + 8); look++) {
        const lookVolta = score.measureMetadata[look]?.volta;

        if (lookVolta && lookVolta.numbers.some((n) => n >= 2)) {
          isNonFinalVolta = true;
          break;
        }
      }
    }

    if (!isNonFinalVolta) {
      seq.push(m);
    }

    if (meta?.volta && (meta.volta.type === 'stop' || meta.volta.type === 'both')) {
      activeVoltaNumbers = [];
    }
  }

  return seq;
}

function hasTieStart(tie: boolean | undefined, tieSpans: TieSpan[] | undefined): boolean {
  if (tieSpans && tieSpans.length > 0) {
    return tieSpans.some((s) => s.placement === 'start' || s.placement === 'continue');
  }
  return !!tie;
}

interface RawNoteSpan {
  partIndex: number;
  midi: number;
  onsetQuarters: number;
  endQuarters: number;
  isNewAttack: boolean;
}

/**
 * Compiles a `Score` into a sequence of `FollowerStep` items for real-time alignment.
 */
export function compileScoreForFollower(
  score: Score,
  options: CompileFollowerOptions,
): CompiledFollowerScore {
  const {
    partIndex,
    skipRepeats = false,
    hearAccompaniment = false,
    startMeasure = 0,
    accompanimentWeight = 0.35,
  } = options;

  const workingScore = skipRepeats ? stripRepeatsForStraightThrough(score) : score;
  const timeline = buildTimeline(workingScore, startMeasure, false, 100);

  const fullSequence = skipRepeats
    ? getStraightThroughSequence(score, startMeasure)
    : timeline.playbackSequence;

  // Trim sequence before startMeasure on first appearance
  const startSeqIdx = Math.max(0, fullSequence.indexOf(startMeasure));
  const playbackSequence = fullSequence.slice(startSeqIdx);

  // Pre-collect ottava spans per part/staff using timeline
  const ottavaMap = new Map<string, ReturnType<typeof getOttavaSpans>>();
  workingScore.parts.forEach((part, pIdx) => {
    part.staves.forEach((staff, sIdx) => {
      if (staff.mirror) return;
      ottavaMap.set(`${pIdx}-${sIdx}`, getOttavaSpans(staff, workingScore, timeline));
    });
  });

  // Track quarter-note tempo per measure
  let currentQuarterBpm = score.bpm || 120;

  if (score.tempoDuration) {
    let beatVal = DURATION_VALUES[score.tempoDuration] || 1;
    if ((score.tempoDotCount || 0) > 0) beatVal *= 1.5;
    currentQuarterBpm = (score.bpm || 120) * beatVal;
  }

  const steps: FollowerStep[] = [];
  const firstStepByMeasure = new Map<number, number>();
  let cumulativeQuarters = 0;

  // Track ties across measure boundaries per `${partIndex}-${staffIndex}-${voiceIndex}-${midi}`
  const activeTieAcrossBar = new Set<string>();

  for (let seqIdx = 0; seqIdx < playbackSequence.length; seqIdx++) {
    const mIdx = playbackSequence[seqIdx];
    const tempoMeta = score.measureMetadata[mIdx]?.tempo;

    if (tempoMeta?.bpm) {
      let beatVal = DURATION_VALUES[tempoMeta.duration || Duration.Quarter] || 1;
      if ((tempoMeta.dotCount || 0) > 0) beatVal *= 1.5;
      currentQuarterBpm = tempoMeta.bpm * beatVal;
    }

    const ts = score.getTimeSignatureAt(mIdx);
    const primaryMeasure = score.parts[partIndex]?.staves[0]?.measures[mIdx];
    const measureLengthQuarters =
      score.measureMetadata[mIdx]?.isPickup && primaryMeasure
        ? primaryMeasure.getTotalDuration(0)
        : ts.beats * (4 / ts.beatType);

    if (measureLengthQuarters <= 1e-6) continue;

    // Collect all note spans in this measure across all parts
    const noteSpans: RawNoteSpan[] = [];
    const onsetSet = new Set<number>([0]);

    score.parts.forEach((part, pIdx) => {
      if (pIdx !== partIndex && !hearAccompaniment) return;
      const transposition = part.instrument?.transposition || 0;

      part.staves.forEach((staff, sIdx) => {
        if (staff.mirror) return;
        const measure = staff.measures[mIdx];
        if (!measure) return;

        const ottavas = ottavaMap.get(`${pIdx}-${sIdx}`) ?? [];
        const rawBarStart = timeline.measureStartRaw[seqIdx] ?? 0;
        const msPerQ = timeline.msPerQuarterList[seqIdx] ?? 60000 / currentQuarterBpm;

        measure.voices.forEach((voice, vIdx) => {
          let cursorQ = 0;

          voice.forEach((noteSet) => {
            if (noteSet.isGrace) return;
            const durQ = noteSet.getDurationValue();
            if (durQ <= 1e-6) return;

            const onsetQ = Math.round(cursorQ * 1000) / 1000;
            const endQ = Math.round(Math.min(measureLengthQuarters, cursorQ + durQ) * 1000) / 1000;

            if (!noteSet.isRest) {
              const rawSec = rawBarStart + (onsetQ * msPerQ) / 1000;
              const ottavaShift = spanAt(ottavas, rawSec)?.value ?? 0;

              noteSet.notes.forEach((note) => {
                if (note.isRest || !note.pitch) return;
                const soundingMidi = note.pitch.midiNumber + transposition + ottavaShift;
                const tieKey = `${pIdx}-${sIdx}-${vIdx}-${soundingMidi}`;
                const continuesTie = activeTieAcrossBar.has(tieKey);
                const startsTie = hasTieStart(note.tie, note.tieSpans);

                if (startsTie) {
                  activeTieAcrossBar.add(tieKey);
                } else {
                  activeTieAcrossBar.delete(tieKey);
                }

                noteSpans.push({
                  partIndex: pIdx,
                  midi: soundingMidi,
                  onsetQuarters: onsetQ,
                  endQuarters: endQ,
                  isNewAttack: !continuesTie,
                });

                if (pIdx === partIndex || hearAccompaniment) {
                  onsetSet.add(onsetQ);
                  if (endQ < measureLengthQuarters - 1e-4) {
                    onsetSet.add(endQ);
                  }
                }
              });
            } else {
              // Rest clears any dangling ties on this voice
              for (const key of Array.from(activeTieAcrossBar)) {
                if (key.startsWith(`${pIdx}-${sIdx}-${vIdx}-`)) {
                  activeTieAcrossBar.delete(key);
                }
              }
            }

            cursorQ += durQ;
          });
        });
      });
    });

    // Subdivide long spans (e.g., whole notes or full-measure rests) into beat-sized steps
    // (at most 2.0 quarters) so the OLTW follower advances smoothly across long held notes.
    const sortedRawOnsets = Array.from(onsetSet)
      .filter((q) => q >= 0 && q < measureLengthQuarters - 1e-4)
      .sort((a, b) => a - b);

    const expandedOnsets: number[] = [];
    const maxStepQuarters = 2.0;

    for (let i = 0; i < sortedRawOnsets.length; i++) {
      const cur = sortedRawOnsets[i];
      const next = i + 1 < sortedRawOnsets.length ? sortedRawOnsets[i + 1] : measureLengthQuarters;
      expandedOnsets.push(cur);

      let sub = cur + 1.0;

      if (next - cur > maxStepQuarters + 1e-4) {
        while (sub < next - 0.5) {
          expandedOnsets.push(Math.round(sub * 1000) / 1000);
          sub += 1.0;
        }
      }
    }

    for (let i = 0; i < expandedOnsets.length; i++) {
      const onsetQ = expandedOnsets[i];
      const nextQ = i + 1 < expandedOnsets.length ? expandedOnsets[i + 1] : measureLengthQuarters;
      const durationQ = Math.max(0.05, nextQ - onsetQ);
      const midQ = onsetQ + durationQ * 0.5;

      const attackedSet = new Set<number>();
      const primarySoundingSet = new Set<number>();
      const accompSoundingSet = new Set<number>();

      for (const span of noteSpans) {
        if (span.partIndex === partIndex) {
          if (Math.abs(span.onsetQuarters - onsetQ) < 1e-3 && span.isNewAttack) {
            attackedSet.add(span.midi);
          }
          if (span.onsetQuarters <= midQ && span.endQuarters >= midQ) {
            primarySoundingSet.add(span.midi);
          }
        } else if (hearAccompaniment) {
          if (span.onsetQuarters <= midQ && span.endQuarters >= midQ) {
            accompSoundingSet.add(span.midi);
          }
        }
      }

      const attackedMidis = Array.from(attackedSet).sort((a, b) => a - b);
      const soundingMidis = Array.from(primarySoundingSet).sort((a, b) => a - b);
      const accompanimentMidis = Array.from(accompSoundingSet).sort((a, b) => a - b);

      const primaryChroma = buildHarmonicChroma(soundingMidis);
      const combinedChroma = new Float32Array(12);

      if (hearAccompaniment && accompanimentMidis.length > 0) {
        const accompChroma = buildHarmonicChroma(accompanimentMidis);

        if (soundingMidis.length > 0) {
          const pWeight = 1 - accompanimentWeight;

          for (let c = 0; c < 12; c++) {
            combinedChroma[c] = pWeight * primaryChroma[c] + accompanimentWeight * accompChroma[c];
          }
          normalizeChroma(combinedChroma);
        } else {
          combinedChroma.set(accompChroma);
        }
      } else {
        combinedChroma.set(primaryChroma);
      }

      const stepIndex = steps.length;

      if (!firstStepByMeasure.has(mIdx)) {
        firstStepByMeasure.set(mIdx, stepIndex);
      }

      const expectedDurationSec = (durationQ * 60) / currentQuarterBpm;

      steps.push({
        stepIndex,
        sequenceIndex: seqIdx,
        measureIndex: mIdx,
        onsetQuarters: onsetQ,
        durationQuarters: durationQ,
        cumulativeQuarters,
        tempoBpm: currentQuarterBpm,
        expectedDurationSec,
        attackedMidis,
        soundingMidis,
        accompanimentMidis,
        primaryChroma,
        combinedChroma,
        isRest: soundingMidis.length === 0,
        hasAccompanimentNotes: soundingMidis.length === 0 && accompanimentMidis.length > 0,
      });

      cumulativeQuarters += durationQ;
    }
  }

  return {
    partIndex,
    skipRepeats,
    hearAccompaniment,
    playbackSequence,
    steps,
    firstStepByMeasure,
  };
}
