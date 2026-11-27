import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import {
  Duration,
  TimeSignature,
  calculateDurationValue,
  decomposeDuration,
} from '../../models/types';
import { spellMidiInKey } from './humToScoreUtils';
import { QuantizedNote, RecordedMidiNote, quantizePerformance } from './midiQuantizer';

export type { RecordedMidiNote } from './midiQuantizer';

export interface TranscribeStaffTarget {
  partIndex: number;
  staffIndex: number;
}

export interface TranscribeStaffOption extends TranscribeStaffTarget {
  label: string;
}

export interface TranscriptionOptions {
  /** Finest straight subdivision of a quarter note (0.25 = 16th, the default). */
  finestSubdivision?: number;
  /** Allow eighth-note triplets (default true). */
  allowTriplets?: boolean;
  /** Skip constant-tempo refit when notes were already beat-warped onto the grid. */
  preWarpedBeats?: boolean;
}

const EPS = 1e-6;

export function buildMeasureTimelineFrom(
  score: Score,
  startMeasure: number,
  minimumMeasureCount: number,
  targetEndQuarters: number,
) {
  const timeline: Array<{ measureIndex: number; startQuarters: number; lengthQuarters: number }> =
    [];
  let startQuarters = 0;
  let measureIndex = Math.max(0, startMeasure);

  while (timeline.length < minimumMeasureCount || startQuarters < targetEndQuarters - 0.001) {
    const timeSignature = score.getTimeSignatureAt(measureIndex);
    const lengthQuarters = getMeasureLengthQuarters(timeSignature);
    timeline.push({ measureIndex, startQuarters, lengthQuarters });
    startQuarters += lengthQuarters;
    measureIndex += 1;
    if (measureIndex > 512) break;
  }

  return timeline;
}

export function getQuarterMs(score: Score, playbackSpeed: number): number {
  const bpm = score.bpm || 120;
  const tempoValue = calculateDurationValue(
    score.tempoDuration || Duration.Quarter,
    score.tempoDotCount,
  );
  const speedFactor = Math.max(0.1, playbackSpeed / 100);
  return 60000 / (bpm * speedFactor) / tempoValue;
}

export function getMeasureLengthQuarters(timeSignature: TimeSignature): number {
  return timeSignature.beats * (4 / timeSignature.beatType);
}

/**
 * One beat in quarter notes: a dotted quarter in compound metres (6/8, 9/8,
 * 12/8, 3/8), otherwise the time signature's lower number (a half in 2/2).
 */
export function getBeatLengthQuarters(timeSignature: TimeSignature): number {
  const { beats, beatType } = timeSignature;
  if (beatType === 8 && beats % 3 === 0) return 1.5;
  return 4 / beatType;
}

export interface BeatTiming {
  /** Milliseconds per notated beat. */
  beatMs: number;
  /** Beats in a full measure (accent falls on beat 0). */
  beatsPerMeasure: number;
  /** Milliseconds for one full count-in measure. */
  countInMs: number;
}

/**
 * Beat/measure timing for the recording flows' metronome and count-in, derived
 * from the time signature in effect at `measureIndex` and the current playback
 * speed.
 */
export function getBeatTiming(
  score: Score,
  measureIndex: number,
  playbackSpeed: number,
): BeatTiming {
  const timeSignature = score.getTimeSignatureAt(Math.max(0, measureIndex));
  const beatMs = getQuarterMs(score, playbackSpeed) * (4 / timeSignature.beatType);
  const beatsPerMeasure = Math.max(1, timeSignature.beats);
  return { beatMs, beatsPerMeasure, countInMs: beatMs * beatsPerMeasure };
}

export function getTranscribeStaffOptions(score: Score): TranscribeStaffOption[] {
  return score.parts.flatMap((part, partIndex) =>
    part.staves.map((staff, staffIndex) => ({
      partIndex,
      staffIndex,
      label: `${part.name || `Part ${partIndex + 1}`} · Staff ${staffIndex + 1} · ${staff.clef}`,
    })),
  );
}

// ---------------------------------------------------------------------------
// Writing a quantized performance into measures
// ---------------------------------------------------------------------------

/** Notes of one voice that start and end together, in quarters from the downbeat. */
interface ChordSpan {
  midis: number[];
  start: number;
  end: number;
  voice: number;
}

/** One notated value: a note, chord or rest at an absolute position. */
interface Piece {
  start: number;
  duration: Duration;
  dotCount: number;
  midis: number[] | null;
  tie: boolean;
  triplet: boolean;
}

function groupChords(notes: QuantizedNote[]): ChordSpan[] {
  const spans: ChordSpan[] = [];

  for (const note of [...notes].sort((a, b) => a.onset - b.onset || a.midi - b.midi)) {
    const end = note.onset + note.duration;
    const match = spans.find(
      (span) =>
        span.voice === note.voice &&
        Math.abs(span.start - note.onset) < EPS &&
        Math.abs(span.end - end) < EPS,
    );

    if (match) {
      if (!match.midis.includes(note.midi)) match.midis.push(note.midi);
      continue;
    }
    spans.push({ midis: [note.midi], start: note.onset, end, voice: note.voice });
  }
  return spans;
}

const isOnBeat = (position: number) => Math.abs(position - Math.round(position)) < EPS;

/** A quarter-note triplet stepping from two thirds into a beat across into the next. */
function crossesAsQuarterTriplet(start: number, end: number, tripletBeats: Set<number>): boolean {
  const beat = Math.floor(start + EPS);
  return (
    Math.abs(start - beat - 2 / 3) < EPS &&
    Math.abs(end - beat - 4 / 3) < EPS &&
    tripletBeats.has(beat) &&
    tripletBeats.has(beat + 1)
  );
}

/**
 * Splits `[start, end)` into notatable values. Triplet beats are written one
 * beat at a time (an eighth triplet is a third of a beat, a quarter triplet two
 * thirds) — except a quarter triplet stepping over the beat, which stays one
 * note; a rest that starts off the beat first fills up to the beat, so rests
 * show where the beat falls.
 */
function piecesFor(
  start: number,
  end: number,
  midis: number[] | null,
  tiesForward: boolean,
  tripletBeats: Set<number>,
): Piece[] {
  const cuts = [start];

  for (let beat = Math.floor(start + EPS) + 1; beat < end - EPS; beat++) {
    const touchesTriplet =
      (tripletBeats.has(beat - 1) || tripletBeats.has(beat)) &&
      !crossesAsQuarterTriplet(start, end, tripletBeats);
    const alignsRest = midis === null && beat === Math.floor(start + EPS) + 1 && !isOnBeat(start);
    if (touchesTriplet || alignsRest) cuts.push(beat);
  }
  cuts.push(end);

  const pieces: Piece[] = [];

  for (let i = 0; i < cuts.length - 1; i++) {
    const from = cuts[i];
    const to = cuts[i + 1];
    const beat = Math.floor(from + EPS);
    const thirds = Math.round((to - from) * 3);
    const wholeBeat = isOnBeat(from) && Math.abs(to - from - 1) < EPS;

    if (
      tripletBeats.has(beat) &&
      (to <= beat + 1 + EPS || crossesAsQuarterTriplet(from, to, tripletBeats)) &&
      !wholeBeat &&
      (thirds === 1 || thirds === 2) &&
      Math.abs(to - from - thirds / 3) < EPS
    ) {
      pieces.push({
        start: from,
        duration: thirds === 1 ? Duration.Eighth : Duration.Quarter,
        dotCount: 0,
        midis,
        tie: false,
        triplet: true,
      });
      continue;
    }

    let cursor = from;

    for (const part of decomposeDuration(to - from)) {
      pieces.push({
        start: cursor,
        duration: part.duration,
        dotCount: part.dotCount,
        midis,
        tie: false,
        triplet: false,
      });
      cursor += part.val;
    }
  }

  if (midis) {
    pieces.forEach((piece, index) => {
      piece.tie = index < pieces.length - 1 || tiesForward;
    });
  }
  return pieces;
}

function buildVoice(
  spans: ChordSpan[],
  measureStart: number,
  measureEnd: number,
  tripletBeats: Set<number>,
  fifths: number,
): NoteSet[] {
  const pieces: Piece[] = [];
  let cursor = measureStart;

  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const start = Math.max(span.start, measureStart, cursor);
    const end = Math.min(span.end, measureEnd);
    if (end <= start + EPS) continue;

    if (start > cursor + EPS) pieces.push(...piecesFor(cursor, start, null, false, tripletBeats));
    const midis = [...span.midis].sort((a, b) => a - b);
    pieces.push(...piecesFor(start, end, midis, span.end > measureEnd + EPS, tripletBeats));
    cursor = end;
  }
  if (cursor < measureEnd - EPS) {
    pieces.push(...piecesFor(cursor, measureEnd, null, false, tripletBeats));
  }

  // Bracket each triplet group — a beat, or two when quarter triplets step over
  // the beat: the first piece starts it, the one that lands back on a beat stops it.
  let groupOpen = false;
  const tripletType = pieces.map((piece): 'start' | 'middle' | 'stop' | undefined => {
    if (!piece.triplet) {
      groupOpen = false;
      return undefined;
    }

    const end = piece.start + (piece.duration === Duration.Eighth ? 1 / 3 : 2 / 3);
    const type = groupOpen ? (isOnBeat(end) ? 'stop' : 'middle') : 'start';
    groupOpen = !isOnBeat(end);
    return type;
  });

  return pieces.map((piece, index) => {
    const type = tripletType[index];
    const tuplet = type ? { actual: 3, normal: 2, type } : undefined;

    if (!piece.midis) {
      return new NoteSet([
        new Note(piece.duration, undefined, true, piece.dotCount).withTuplet(tuplet),
      ]);
    }
    return new NoteSet(
      piece.midis.map((midi) => {
        const { step, alter, octave } = spellMidiInKey(midi, fifths);
        return new Note(piece.duration, new Pitch(midi, step, alter, octave), false, piece.dotCount)
          .withTie(piece.tie)
          .withTuplet(tuplet);
      }),
    );
  });
}

/**
 * Writes a recorded keyboard performance onto `target`, replacing that staff
 * from `startMeasure` on. `notes` are timed from the downbeat of `startMeasure`.
 */
export function applyTranscriptionToScore(
  score: Score,
  target: TranscribeStaffTarget,
  notes: RecordedMidiNote[],
  playbackSpeed: number,
  startMeasure: number = 0,
  options: TranscriptionOptions = {},
): Score {
  const part = score.parts[target.partIndex];
  const staff = part?.staves[target.staffIndex];
  if (!part || !staff) return score;

  const start = Math.max(0, startMeasure);
  // Barlines far enough ahead for any take; the quantizer only needs them to
  // end the last note sensibly.
  const bars = buildMeasureTimelineFrom(score, start, 1, 4 * 512);
  const { notes: quantized, tripletBeats } = quantizePerformance(notes, {
    quarterMs: getQuarterMs(score, playbackSpeed),
    measureStarts: bars.map((span) => span.startQuarters),
    beats: bars.flatMap((span) => {
      const beat = getBeatLengthQuarters(score.getTimeSignatureAt(span.measureIndex));
      const count = Math.max(1, Math.round(span.lengthQuarters / beat));
      return Array.from({ length: count }, (_, k) => span.startQuarters + k * beat);
    }),
    ...options,
  });
  if (quantized.length === 0) return score;

  return writeQuantizedNotesToStaff(score, target, quantized, tripletBeats, start);
}

/**
 * Writes pre-quantized notes (`QuantizedNote[]`) into `target` staff starting at
 * `startMeasure`, guaranteeing valid measure durations and matching `minimumMeasureCount`.
 */
export function writeQuantizedNotesToStaff(
  score: Score,
  target: TranscribeStaffTarget,
  quantized: QuantizedNote[],
  tripletBeats: Set<number>,
  startMeasure = 0,
  minimumTargetEndQuarters = 0,
): Score {
  const part = score.parts[target.partIndex];
  const staff = part?.staves[target.staffIndex];
  if (!part || !staff) return score;

  const start = Math.max(0, startMeasure);
  const lastEnd = Math.max(
    minimumTargetEndQuarters,
    quantized.length > 0 ? Math.max(...quantized.map((note) => note.onset + note.duration)) : 0,
  );
  const timeline = buildMeasureTimelineFrom(
    score,
    start,
    Math.max(1, staff.measures.length - start),
    lastEnd,
  );
  const spans = groupChords(quantized);
  const newMeasures: Measure[] = [...staff.measures.slice(0, start)];

  for (const span of timeline) {
    const template = staff.measures[span.measureIndex] || staff.measures[staff.measures.length - 1];
    const keySignature = template?.keySignature || score.getKeySignatureAt(span.measureIndex);
    const measureStart = span.startQuarters;
    const measureEnd = measureStart + span.lengthQuarters;
    const inMeasure = (voice: number) =>
      spans.filter(
        (chord) =>
          chord.voice === voice && chord.end > measureStart + EPS && chord.start < measureEnd - EPS,
      );

    const voices = [
      buildVoice(inMeasure(0), measureStart, measureEnd, tripletBeats, keySignature.fifths),
    ];
    const lower = inMeasure(1);

    if (lower.length > 0) {
      voices.push(buildVoice(lower, measureStart, measureEnd, tripletBeats, keySignature.fifths));
    }

    newMeasures.push(template?.withVoices(voices) || new Measure(voices, keySignature, staff.clef));
  }

  return score.replaceStaff(target.partIndex, target.staffIndex, staff.withMeasures(newMeasures));
}
