/**
 * Rhythm quantisation tuned for the sung/hummed voice.
 *
 * The keyboard quantiser (`quantizePerformance` in `./midiQuantizer`) expects
 * a pianist: triplets, chords, a second voice, brushed wrong keys. A voice has
 * none of those but its own problems — singers breathe between phrases, slide
 * between pitches and never land exactly on a subdivision — so a hum gets a
 * simpler grid built for the voice.
 *
 * This module instead:
 *   1. merges out momentary pitch slips that return to the same note
 *      (`mergePitchWobbles`) — a vocal artifact, not a melody note;
 *   2. derives the finest note a voice can actually sing at the current tempo
 *      (`computeSingableGrid`) — e.g. a 16th at 120bpm;
 *   3. snaps every note onset and release onto that grid;
 *   4. absorbs short gaps between consecutive notes (up to two grid units) as
 *      breaths rather than rests — the later note simply came in late, so it and
 *      everything after it are pulled earlier to close the gap.
 */
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { KeySignature, decomposeDuration } from '../../models/types';
import { estimateKeyFifths } from './audioTranscribe/keyAndSpelling';
import { spellMidiInKey } from './humToScoreUtils';
import {
  RecordedMidiNote,
  TranscribeStaffTarget,
  buildMeasureTimelineFrom,
  getQuarterMs,
} from './transcribe';

const EPSILON = 1e-6;

/** Shortest note a person can reliably sing or hum, in milliseconds. */
export const MIN_SINGABLE_NOTE_MS = 125;

/** Binary beat subdivisions in quarter notes, coarsest first. */
const GRID_SUBDIVISIONS = [1, 0.5, 0.25, 0.125]; // quarter, 8th, 16th, 32nd

export interface SingableGrid {
  /** Grid resolution in quarter notes (0.25 = a 16th note). */
  gridQuarters: number;
  /** That grid unit's real duration in milliseconds at the current tempo. */
  gridMs: number;
}

/**
 * The finest binary subdivision of the beat whose real-time length is still at
 * least `MIN_SINGABLE_NOTE_MS`, given how long a quarter note lasts while
 * recording. At 120bpm a quarter is 500ms so a 16th (125ms) is the floor;
 * slower tempos allow a 32nd, faster tempos back off to an 8th.
 */
export function computeSingableGrid(quarterMs: number): SingableGrid {
  let gridQuarters = GRID_SUBDIVISIONS[0];

  for (const subdivision of GRID_SUBDIVISIONS) {
    if (subdivision * quarterMs >= MIN_SINGABLE_NOTE_MS - EPSILON) {
      gridQuarters = subdivision;
    } else {
      break;
    }
  }

  return { gridQuarters, gridMs: gridQuarters * quarterMs };
}

interface GridNote {
  midi: number;
  /** Grid-aligned onset in quarter notes, measured from the recording start. */
  onset: number;
  /** Grid-aligned duration in quarter notes (at least one grid unit). */
  duration: number;
}

export interface WobbleOptions {
  /** A note this short (ms) may be an unintended pitch slip. */
  maxWobbleMs?: number;
  /** …or one that is this fraction (or less) of its shorter neighbour. */
  maxWobbleRatio?: number;
  /** How far (semitones) the slip may stray from the notes around it. */
  maxWobbleSemitones?: number;
}

const WOBBLE_DEFAULTS: Required<WobbleOptions> = {
  maxWobbleMs: 180,
  maxWobbleRatio: 0.4,
  maxWobbleSemitones: 2,
};

/**
 * Merge out pitch wobbles: when a singer holds a note, slips a semitone or two
 * for a moment, and comes straight back, the segmenter sees three notes
 * (`A · B · A`). That middle note is a vocal artifact, not a melody note — if it
 * is short and its neighbours are the same pitch, absorb all three into one
 * sustained `A`. Runs to a fixed point so a nervous run of slips collapses fully.
 */
export function mergePitchWobbles(
  notes: RecordedMidiNote[],
  options: WobbleOptions = {},
): RecordedMidiNote[] {
  const { maxWobbleMs, maxWobbleRatio, maxWobbleSemitones } = { ...WOBBLE_DEFAULTS, ...options };
  const result = [...notes].sort((a, b) => a.startMs - b.startMs).map((note) => ({ ...note }));

  for (let stable = false; !stable; ) {
    stable = true;

    for (let i = 1; i < result.length - 1; i++) {
      const prev = result[i - 1];
      const cur = result[i];
      const next = result[i + 1];

      const curMs = cur.endMs - cur.startMs;
      const neighbourMs = Math.min(prev.endMs - prev.startMs, next.endMs - next.startMs);
      const isShort = curMs <= maxWobbleMs || curMs <= maxWobbleRatio * neighbourMs;

      if (
        isShort &&
        prev.midi === next.midi &&
        cur.midi !== prev.midi &&
        Math.abs(cur.midi - prev.midi) <= maxWobbleSemitones
      ) {
        prev.endMs = next.endMs;
        prev.velocity = Math.max(prev.velocity, cur.velocity, next.velocity);
        result.splice(i, 2);
        stable = false;
        break;
      }
    }
  }

  return result;
}

/** How strong a position in the bar is: the longest binary note value it falls on. */
function metricWeight(quarters: number): number {
  for (const unit of [4, 2, 1, 0.5, 0.25, 0.125, 0.0625]) {
    if (Math.abs(quarters / unit - Math.round(quarters / unit)) < EPSILON) return unit;
  }
  return 0;
}

/**
 * How far (ms) the take as a whole sits behind the click.
 *
 * Mic input latency and a singer's reaction both delay every onset by roughly the
 * same amount, and a grid as fine as a 32nd turns that constant lag into notes a
 * 32nd late all through. The lag is the shift, within a quarter of a beat either
 * way, that brings the onsets closest to the eighth-note grid — ties go to the
 * smaller shift, so a take that is already on the beat stays where it is.
 */
export function estimateTakeOffsetMs(notes: RecordedMidiNote[], quarterMs: number): number {
  if (notes.length < 2) return 0;

  const eighthMs = quarterMs / 2;
  const maxShift = quarterMs / 4;
  let best = 0;
  let bestCost = Infinity;

  for (let shift = -maxShift; shift <= maxShift; shift += 5) {
    let cost = 0;

    for (const note of notes) {
      const pos = (note.startMs - shift) / eighthMs;
      cost += Math.abs(pos - Math.round(pos));
    }

    // A whisker of preference for no shift at all, so ties go to the take as recorded.
    cost += (Math.abs(shift) / maxShift) * 0.01;

    if (cost < bestCost) {
      bestCost = cost;
      best = shift;
    }
  }

  return best;
}

/**
 * Metric-gravity snap: when a fine grid (16th/32nd) is active, human vocal jitter
 * of ~70–90ms easily nudges a beat-aligned note onto an adjacent 16th. Comparing
 * nearby grid slots with a mild bonus for stronger metric beats pulls jittery beat
 * onsets back onto the beat while preserving genuine 16th/32nd rhythms.
 */
function snapOnsetWithMetricGravity(rawQuarters: number, gridQuarters: number): number {
  const nearest = Math.round(rawQuarters / gridQuarters) * gridQuarters;
  if (gridQuarters >= 0.5 - EPSILON) return Math.max(0, nearest);

  let bestPos = Math.max(0, nearest);
  let bestScore = Infinity;

  for (let k = -1; k <= 1; k++) {
    const cand = nearest + k * gridQuarters;
    if (cand < -EPSILON) continue;
    const clamped = Math.max(0, cand);
    const err = Math.abs(rawQuarters - clamped);
    const w = metricWeight(clamped);
    // Mild gravity toward quarter/half/whole beats (0.06q) and eighth beats (0.025q).
    const bonus = w >= 1 - EPSILON ? 0.06 : w >= 0.5 - EPSILON ? 0.025 : 0;
    const score = err - bonus;

    if (score < bestScore - EPSILON) {
      bestScore = score;
      bestPos = clamped;
    }
  }

  return bestPos;
}

/**
 * Snap recorded notes onto the grid, drop notes that collapse onto an occupied
 * slot, clip monophonic overlaps, then remove breaths: a silence of up to
 * `2 * grid` before the first note or between two notes is treated as imprecise
 * timing rather than a rest. The first note is pulled to the downbeat. Between
 * two notes, either the earlier note ended early (a breath, or a repeated note
 * sung again) or the later one came in late: the gap goes to whichever reading
 * puts the later note on the stronger beat. The take's constant lag behind the
 * click (`estimateTakeOffsetMs`) is taken off first.
 */
export function snapHumNotesToGrid(
  notes: RecordedMidiNote[],
  quarterMs: number,
  gridQuarters: number,
): GridNote[] {
  const snap = (quarters: number) => Math.round(quarters / gridQuarters) * gridQuarters;
  const offsetMs = estimateTakeOffsetMs(notes, quarterMs);

  const snapped = [...notes]
    .sort((a, b) => a.startMs - b.startMs)
    .map((note) => {
      const rawOnsetQ = Math.max(0, note.startMs - offsetMs) / quarterMs;
      const onset = snapOnsetWithMetricGravity(rawOnsetQ, gridQuarters);
      const end = snap(Math.max(0, note.endMs - offsetMs) / quarterMs);
      return { midi: note.midi, onset, duration: Math.max(gridQuarters, end - onset) };
    });

  const merged: GridNote[] = [];

  for (const note of snapped) {
    const prev = merged[merged.length - 1];

    if (prev && note.onset < prev.onset + gridQuarters - EPSILON) {
      // Collapsed onto (or before) the previous slot — keep the longer note.
      if (note.duration > prev.duration) {
        prev.midi = note.midi;
        prev.duration = note.duration;
      }
      continue;
    }

    if (prev && prev.onset + prev.duration > note.onset + EPSILON) {
      prev.duration = note.onset - prev.onset;
    }

    merged.push({ ...note });
  }

  if (merged.length === 0) return merged;

  const breathMax = 2 * gridQuarters + EPSILON;

  // A short lead-in silence is the singer coming in slightly late, not a rest.
  if (merged[0].onset > EPSILON && merged[0].onset <= breathMax) {
    merged[0].duration += merged[0].onset;
    merged[0].onset = 0;
  }

  // A short gap between two notes is a breath, not a rest. Singing along to the
  // click, the onsets are what lands on the beat and the releases are what wander,
  // so the earlier note normally just held on to the next onset. Only when the
  // later note sits off the beat and closing the gap from its side puts it on a
  // stronger one did it come in late: then pull it earlier. If a subsequent note
  // recovers back onto a strong click beat on its own, drop `carry` so one late
  // breath never permanently shifts the rest of the song off the barlines.
  let carry = 0;

  for (let i = 1; i < merged.length; i++) {
    if (carry > EPSILON) {
      const shiftedOnset = merged[i].onset - carry;
      const unshiftedWeight = metricWeight(merged[i].onset);
      const shiftedWeight = metricWeight(shiftedOnset);

      if (unshiftedWeight >= 0.5 - EPSILON && unshiftedWeight > shiftedWeight + EPSILON) {
        // Singer recovered onto the click beat — absorb the carry into the previous note's duration.
        carry = 0;
      } else {
        merged[i].onset = shiftedOnset;
      }
    }

    const gap = merged[i].onset - (merged[i - 1].onset + merged[i - 1].duration);

    if (gap > EPSILON && gap <= breathMax) {
      const pulled = merged[i].onset - gap;

      if (metricWeight(pulled) > metricWeight(merged[i].onset)) {
        merged[i].onset = pulled;
        carry += gap;
      } else {
        merged[i - 1].duration += gap;
      }
    }
  }

  // The release of the final note is the least precise moment of a take; round
  // its duration to the nearest clean note value when close, so a phrase doesn't
  // end on a stray tied 16th that spills into an extra measure.
  const last = merged[merged.length - 1];
  const cleanDurations = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
  const nearest = cleanDurations.reduce((best, value) =>
    Math.abs(value - last.duration) < Math.abs(best - last.duration) ? value : best,
  );

  if (Math.abs(nearest - last.duration) <= breathMax) {
    last.duration = nearest;
  }

  return merged;
}

interface MeasureFragment {
  midi: number;
  onset: number;
  duration: number;
  /** The note continues past this measure and should tie forward. */
  tiesForward: boolean;
}

function pushDecomposed(
  voice: NoteSet[],
  quarters: number,
  midi: number | null,
  tiesForward: boolean,
  fifths: number,
): void {
  const parts = decomposeDuration(quarters);

  parts.forEach((part, index) => {
    if (midi === null) {
      voice.push(new NoteSet([new Note(part.duration, undefined, true, part.dotCount)]));
      return;
    }

    const { step, alter, octave } = spellMidiInKey(midi, fifths);
    // Internal parts of a split duration always tie to the next part.
    const tie = tiesForward || index < parts.length - 1;
    voice.push(
      new NoteSet([
        new Note(part.duration, new Pitch(midi, step, alter, octave), false, part.dotCount).withTie(
          tie,
        ),
      ]),
    );
  });
}

function buildHumMeasureVoice(
  fragments: MeasureFragment[],
  measureLengthQuarters: number,
  gridQuarters: number,
  fifths: number,
): NoteSet[] {
  const voice: NoteSet[] = [];
  const snap = (quarters: number) => Math.round(quarters / gridQuarters) * gridQuarters;
  let cursor = 0;

  for (const fragment of [...fragments].sort((a, b) => a.onset - b.onset)) {
    const onset = Math.max(0, Math.min(snap(fragment.onset), measureLengthQuarters));
    const start = Math.max(onset, cursor);
    const duration = Math.min(
      measureLengthQuarters - start,
      Math.max(gridQuarters, snap(fragment.duration)),
    );
    if (duration <= EPSILON) continue;

    if (start > cursor + EPSILON) {
      pushDecomposed(voice, start - cursor, null, false, fifths);
    }

    pushDecomposed(voice, duration, fragment.midi, fragment.tiesForward, fifths);
    cursor = start + duration;
  }

  if (cursor < measureLengthQuarters - EPSILON) {
    pushDecomposed(voice, measureLengthQuarters - cursor, null, false, fifths);
  }

  return voice;
}

/**
 * Write a hummed melody onto `target`, replacing that staff from `startMeasure`.
 * Rhythm is quantised to the singable grid; breaths and imprecise timing are
 * removed rather than notated as rests.
 *
 * `recordingQuarterMs` is how long a quarter note lasted *while recording* —
 * pass it when the take was recorded at a different tempo than the score (the
 * 60bpm slow-record option). Note values are tempo-independent, so the result
 * still plays back correctly at the score's own tempo. Defaults to the score
 * tempo.
 */
export function applyHumTranscriptionToScore(
  score: Score,
  target: TranscribeStaffTarget,
  notes: RecordedMidiNote[],
  playbackSpeed: number,
  startMeasure = 0,
  recordingQuarterMs?: number,
): Score {
  const part = score.parts[target.partIndex];
  const staff = part?.staves[target.staffIndex];
  if (!part || !staff) return score;

  const quarterMs = recordingQuarterMs ?? getQuarterMs(score, playbackSpeed);
  const { gridQuarters } = computeSingableGrid(quarterMs);
  const gridNotes = snapHumNotesToGrid(mergePitchWobbles(notes), quarterMs, gridQuarters);
  if (gridNotes.length === 0) return score;

  const start = Math.max(0, startMeasure);
  const lastEndQuarters = gridNotes.reduce(
    (max, note) => Math.max(max, note.onset + note.duration),
    0,
  );
  const timeline = buildMeasureTimelineFrom(
    score,
    start,
    Math.max(1, staff.measures.length - start),
    lastEndQuarters,
  );

  const newMeasures: Measure[] = [...staff.measures.slice(0, start)];

  for (const span of timeline) {
    const template = staff.measures[span.measureIndex] || staff.measures[staff.measures.length - 1];
    const keySignature: KeySignature =
      template?.keySignature || score.getKeySignatureAt(span.measureIndex);
    const measureEnd = span.startQuarters + span.lengthQuarters;

    const fragments: MeasureFragment[] = gridNotes.flatMap((note) => {
      const noteStart = note.onset;
      const noteEnd = note.onset + note.duration;
      if (noteEnd <= span.startQuarters + EPSILON || noteStart >= measureEnd - EPSILON) return [];

      const clippedStart = Math.max(noteStart, span.startQuarters);
      const clippedEnd = Math.min(noteEnd, measureEnd);
      if (clippedEnd <= clippedStart + EPSILON) return [];

      return [
        {
          midi: note.midi,
          onset: clippedStart - span.startQuarters,
          duration: clippedEnd - clippedStart,
          tiesForward: noteEnd > measureEnd + EPSILON,
        },
      ];
    });

    const voice = buildHumMeasureVoice(
      fragments,
      span.lengthQuarters,
      gridQuarters,
      keySignature.fifths,
    );
    const measure = template?.withVoices([voice]) || new Measure([voice], keySignature, staff.clef);
    newMeasures.push(measure);
  }

  return score.replaceStaff(target.partIndex, target.staffIndex, staff.withMeasures(newMeasures));
}

export interface PolishedHumScoreResult {
  score: Score;
  keyFifths: number;
  noteCount: number;
  measureCount: number;
  medianMidi: number | null;
}

/**
 * Post-processes a newly recorded phone Hum Idea score:
 *  1. Trims trailing all-rest measures past the last sounding bar (keeping at least 1 bar).
 *  2. Estimates the musical key signature (when >= 4 notes) and re-spells every pitch in that key.
 *  3. Returns summary stats (`keyFifths`, `noteCount`, `measureCount`, `medianMidi`) for preview UI.
 */
export function polishHumIdeaScore(
  score: Score,
  options: { autoKey?: boolean; trimTrailingEmptyBars?: boolean } = {},
): PolishedHumScoreResult {
  const autoKey = options.autoKey ?? true;
  const trimTrailing = options.trimTrailingEmptyBars ?? true;

  const keyInput: Array<{ midi: number; onsetQuarter: number; durationQuarter: number }> = [];
  const midis: number[] = [];
  let lastSoundingMeasure = 0;

  for (const part of score.parts) {
    for (const staff of part.staves) {
      let barStartQ = 0;

      staff.measures.forEach((measure, mIdx) => {
        let hasSound = false;
        const ts = score.getTimeSignatureAt(mIdx);
        const barLenQ = ts.beats * (4 / ts.beatType);

        for (const voice of measure.voices) {
          let cursor = 0;

          for (const ns of voice) {
            const first = ns.notes[0];
            if (!first) continue;
            const durQ = first.getDurationValue();

            for (const n of ns.notes) {
              if (!n.isRest && n.pitch) {
                hasSound = true;
                midis.push(n.pitch.midiNumber);
                keyInput.push({
                  midi: n.pitch.midiNumber,
                  onsetQuarter: barStartQ + cursor,
                  durationQuarter: durQ,
                });
              }
            }
            cursor += durQ;
          }
        }

        if (hasSound && mIdx > lastSoundingMeasure) {
          lastSoundingMeasure = mIdx;
        }
        barStartQ += barLenQ;
      });
    }
  }

  const keyFifths =
    autoKey && keyInput.length >= 4
      ? estimateKeyFifths(keyInput).fifths
      : score.keySignature.fifths;
  const targetMeasureCount = trimTrailing
    ? lastSoundingMeasure + 1
    : (score.parts[0]?.staves[0]?.measures.length ?? 1);

  const newParts = score.parts.map((part) => {
    const newStaves = part.staves.map((staff) => {
      const sliced = trimTrailing
        ? staff.measures.slice(0, Math.max(1, targetMeasureCount))
        : staff.measures;
      const respelled = sliced.map((measure) => {
        const nextVoices = measure.voices.map((voice) =>
          voice.map((ns) => {
            const nextNotes = ns.notes.map((n) => {
              if (n.isRest || !n.pitch) return n;
              const { step, alter, octave } = spellMidiInKey(n.pitch.midiNumber, keyFifths);
              return n.withPitch(new Pitch(n.pitch.midiNumber, step, alter, octave));
            });
            return new NoteSet(nextNotes);
          }),
        );
        return measure.withVoices(nextVoices).withKeySignature({ fifths: keyFifths });
      });
      return new Staff(staff.clef, respelled);
    });
    return new Part(part.name, newStaves, part.abbreviation, part.instrument);
  });

  midis.sort((a, b) => a - b);
  const medianMidi = midis.length > 0 ? midis[Math.floor(midis.length / 2)] : null;
  const polished = new Score(
    score.title,
    score.composer,
    { fifths: keyFifths },
    newParts,
    score.bpm,
  );

  return {
    score: polished,
    keyFifths,
    noteCount: midis.length,
    measureCount: Math.max(1, targetMeasureCount),
    medianMidi,
  };
}
