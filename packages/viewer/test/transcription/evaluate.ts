/**
 * Scores a transcribed staff against the reference melody it came from.
 *
 * The transcription is read back as notes (tied notes merged into one) and
 * matched to the reference by pitch and onset. Because the output is notation,
 * matching is exact: a note one 16th early is a wrong note, not a near miss.
 */
import { Measure } from '../../models/Measure';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { getMeasureLengthQuarters } from '../../src/utils/transcribe';
import { ReferenceMelody, ReferenceNote } from './references';

const EPS = 1e-3;

export interface TranscribedNote extends ReferenceNote {
  /** Index of the measure the note starts in. */
  measure: number;
}

export interface TranscriptionMetrics {
  /** Reference notes found with the right pitch and onset / reference notes. */
  recall: number;
  /** Transcribed notes that match a reference note / transcribed notes. */
  precision: number;
  noteF1: number;
  /** Of the matched notes, the fraction with the exact written duration. */
  durationAccuracy: number;
  /**
   * F1 counting only notes right in pitch, onset *and* duration. Unlike
   * `durationAccuracy` it can't drop when more notes are found.
   */
  exactNoteF1: number;
  /** Reference measures transcribed exactly: same notes, onsets and durations, and a valid length. */
  measureAccuracy: number;
  /** Measures (in the transcribed range) whose voices don't add up to the time signature. */
  invalidMeasures: number;
  /** Notes and rests notated shorter than any span the reference needs (and shorter than a 16th). */
  fragments: number;
  /** Transcribed notes or rests in tuplets when the reference has none. */
  spuriousTuplets: number;
}

function measureStarts(score: Score, staff: Staff): number[] {
  const starts: number[] = [];
  let start = 0;

  staff.measures.forEach((_, index) => {
    starts.push(start);
    start += getMeasureLengthQuarters(score.getTimeSignatureAt(index));
  });
  return starts;
}

/** Every pitched note in the staff, with ties merged, in absolute quarters. */
export function readTranscription(score: Score, partIndex = 0, staffIndex = 0): TranscribedNote[] {
  const staff = score.parts[partIndex].staves[staffIndex];
  const starts = measureStarts(score, staff);
  const raw: Array<TranscribedNote & { tie: boolean }> = [];

  staff.measures.forEach((measure: Measure, measureIndex) => {
    for (const voice of measure.voices) {
      let cursor = starts[measureIndex];

      for (const noteSet of voice) {
        const first = noteSet.notes[0];
        if (!first || first.isGrace) continue;
        const duration = first.getDurationValue();

        for (const note of noteSet.notes) {
          if (note.isRest || !note.pitch) continue;
          raw.push({
            midi: note.pitch.midiNumber,
            onset: cursor,
            duration: note.getDurationValue(),
            measure: measureIndex,
            tie: !!note.tie,
          });
        }
        cursor += duration;
      }
    }
  });

  raw.sort((a, b) => a.onset - b.onset || a.midi - b.midi);
  const merged: TranscribedNote[] = [];
  const openTies = new Map<number, TranscribedNote>();

  for (const note of raw) {
    const open = openTies.get(note.midi);

    if (open && Math.abs(open.onset + open.duration - note.onset) < EPS) {
      open.duration += note.duration;
      if (!note.tie) openTies.delete(note.midi);
      continue;
    }

    const entry: TranscribedNote = {
      midi: note.midi,
      onset: note.onset,
      duration: note.duration,
      measure: note.measure,
    };
    merged.push(entry);
    if (note.tie) openTies.set(note.midi, entry);
    else openTies.delete(note.midi);
  }

  return merged;
}

export function evaluateTranscription(
  score: Score,
  melody: ReferenceMelody,
  partIndex = 0,
  staffIndex = 0,
): TranscriptionMetrics {
  const staff = score.parts[partIndex].staves[staffIndex];
  const transcribed = readTranscription(score, partIndex, staffIndex);
  const reference = [...melody.notes].sort((a, b) => a.onset - b.onset || a.midi - b.midi);
  const measureQuarters = getMeasureLengthQuarters(melody.timeSignature);
  const measureOf = (onset: number) => Math.floor((onset + EPS) / measureQuarters);

  const used = new Set<number>();
  const matches: Array<{ ref: ReferenceNote; got: TranscribedNote }> = [];

  for (const ref of reference) {
    const index = transcribed.findIndex(
      (got, i) => !used.has(i) && got.midi === ref.midi && Math.abs(got.onset - ref.onset) < EPS,
    );
    if (index === -1) continue;
    used.add(index);
    matches.push({ ref, got: transcribed[index] });
  }

  const recall = reference.length ? matches.length / reference.length : 1;
  const precision = transcribed.length ? matches.length / transcribed.length : 0;
  const noteF1 = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;
  const exactDuration = matches.filter(
    ({ ref, got }) => Math.abs(ref.duration - got.duration) < EPS,
  );
  const durationAccuracy = matches.length ? exactDuration.length / matches.length : 0;
  const exactRecall = reference.length ? exactDuration.length / reference.length : 1;
  const exactPrecision = transcribed.length ? exactDuration.length / transcribed.length : 0;
  const exactNoteF1 =
    exactRecall + exactPrecision > 0
      ? (2 * exactRecall * exactPrecision) / (exactRecall + exactPrecision)
      : 0;

  // Measures written by the transcription: everything from the first reference
  // measure to the last measure that holds any note.
  const lastMeasure = Math.max(
    melody.measures - 1,
    ...transcribed.map((note) => measureOf(note.onset + note.duration - EPS)),
  );
  // The shortest span a correct notation needs: the closest pair of onsets,
  // releases or barlines in the reference, capped at a 16th so that splitting a
  // longer rest into note values (a dotted quarter as 8th + quarter) never counts.
  const boundaries = [
    ...new Set(
      [
        ...reference.flatMap((note) => [note.onset, note.onset + note.duration]),
        ...Array.from({ length: melody.measures + 1 }, (_, m) => m * measureQuarters),
      ].map((q) => Math.round(q * 1e6) / 1e6),
    ),
  ].sort((a, b) => a - b);
  const shortestReference = Math.min(0.25, ...boundaries.slice(1).map((q, i) => q - boundaries[i]));
  const referenceHasTuplets = reference.some(
    (note) =>
      Math.abs(note.duration * 24 - Math.round(note.duration * 24)) < EPS &&
      Math.abs(note.duration * 16 - Math.round(note.duration * 16)) > EPS,
  );

  const invalid = new Set<number>();
  let fragments = 0;
  let spuriousTuplets = 0;

  staff.measures.slice(0, lastMeasure + 1).forEach((measure, measureIndex) => {
    for (const voice of measure.voices) {
      let total = 0;

      for (const noteSet of voice) {
        const first = noteSet.notes[0];
        if (!first || first.isGrace) continue;
        const value = first.getDurationValue();
        total += value;
        if (value < shortestReference - EPS) fragments++;
        if (first.tuplet && !referenceHasTuplets) spuriousTuplets++;
      }
      if (Math.abs(total - measureQuarters) > EPS) invalid.add(measureIndex);
    }
  });

  let exactMeasures = 0;

  for (let m = 0; m < melody.measures; m++) {
    const refs = reference.filter((note) => measureOf(note.onset) === m);
    const gots = transcribed.filter((note) => measureOf(note.onset) === m);
    const allExact =
      !invalid.has(m) &&
      refs.length === gots.length &&
      refs.every((ref) => exactDuration.some((match) => match.ref === ref));
    if (allExact) exactMeasures++;
  }

  return {
    recall,
    precision,
    noteF1,
    durationAccuracy,
    exactNoteF1,
    measureAccuracy: exactMeasures / melody.measures,
    invalidMeasures: invalid.size,
    fragments,
    spuriousTuplets,
  };
}
