import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';
import { Duration } from '../../models/types';
import { NoteSelection } from '../hooks/types';
import { CopiedMeasureColumn } from './measureClipboard';
import { enterNote } from './noteEntry';

/**
 * The clipboard variants MuseScore offers on its Edit menu: paste at half or double speed, and
 * swap with clipboard. They work on the same clipboard as plain copy and paste.
 */

const ORDER: Duration[] = [
  Duration.Breve,
  Duration.Whole,
  Duration.Half,
  Duration.Quarter,
  Duration.Eighth,
  Duration.Sixteenth,
  Duration.ThirtySecond,
  Duration.SixtyFourth,
  Duration.OneHundredTwentyEighth,
  Duration.TwoHundredFiftySixth,
];

export type PasteSpeed = 'half' | 'double';

/**
 * Every note and rest at half or double its length, dots kept — an eighth becomes a sixteenth or
 * a quarter, a dotted quarter a dotted eighth or a dotted half. A breve note doubled has no single
 * value to become, so it is written as two tied breves. Null when a note is already as short as
 * notation goes and cannot be halved.
 */
export function scaleNoteSets(notes: NoteSet[], speed: PasteSpeed): NoteSet[] | null {
  const out: NoteSet[] = [];

  for (const ns of notes) {
    const index = ORDER.indexOf(ns.duration as Duration);
    if (index === -1) return null;

    if (speed === 'half') {
      if (index === ORDER.length - 1) return null;
      out.push(ns.withDuration(ORDER[index + 1], ns.dotCount));
    } else if (index > 0) {
      out.push(ns.withDuration(ORDER[index - 1], ns.dotCount));
    } else {
      // Twice a breve note: the note tied into another as long, the second keeping any tie
      // the original carried on to what follows.
      const doubleDur = ns.withDuration(Duration.Breve, ns.dotCount);
      out.push(doubleDur.withTie(true), doubleDur.withTie(!!ns.notes[0]?.tie));
    }
  }
  return out;
}

/**
 * Writes `notes` one after another from `at`, each at its own length and in `at`'s voice,
 * overwriting what is there, tying over barlines and adding bars at the end as needed.
 */
export function pasteSequence(
  score: Score,
  at: NoteSelection,
  notes: NoteSet[],
): { score: Score; end: NoteSelection } {
  let current = score;
  let cursor = at;

  for (const ns of notes) {
    const target =
      current.parts[cursor.partIndex]?.staves[cursor.staffIndex]?.measures[cursor.measureIndex]
        ?.voices[cursor.voiceIndex || 0]?.[cursor.noteIndex];
    if (!target) break;

    const result = enterNote(current, cursor, ns, ns.duration as Duration, ns.dotCount);
    current = result.score;
    cursor = result.cursor;
  }
  return { score: current, end: cursor };
}

/** A bar-level clipboard read as one run of notes per staff and voice, bar after bar. */
export function measureSequences(
  columns: CopiedMeasureColumn[],
): { staffOrder: number; voiceIndex: number; notes: NoteSet[] }[] {
  const runs = new Map<string, { staffOrder: number; voiceIndex: number; notes: NoteSet[] }>();

  for (const column of columns) {
    for (const staff of column.staves) {
      staff.measure.voices.forEach((voice, voiceIndex) => {
        if (voice.length === 0) return;
        const key = `${staff.staffOrder}:${voiceIndex}`;
        const run = runs.get(key) ?? { staffOrder: staff.staffOrder, voiceIndex, notes: [] };
        run.notes.push(...voice);
        runs.set(key, run);
      });
    }
  }
  return [...runs.values()];
}

/**
 * The items of one voice from `at` on that a paste of `length` quarter notes will write over —
 * what a swap hands back to the clipboard. The last item is taken whole even when the paste
 * only reaches into it.
 */
export function itemsCovered(score: Score, at: NoteSelection, length: number): NoteSelection[] {
  const staff = score.parts[at.partIndex]?.staves[at.staffIndex];
  const vIdx = at.voiceIndex || 0;
  const out: NoteSelection[] = [];
  let covered = 0;

  for (let m = at.measureIndex; staff && m < staff.measures.length; m++) {
    const voice = staff.measures[m].voices[vIdx] ?? [];

    for (let n = m === at.measureIndex ? at.noteIndex : 0; n < voice.length; n++) {
      if (covered >= length - 0.001) return out;
      out.push({ ...at, measureIndex: m, noteIndex: n, pitchIndex: undefined });
      covered += voice[n].getDurationValue();
    }
  }
  return out;
}

/** The total length of a run of notes, in quarter notes. */
export function lengthOf(notes: NoteSet[]): number {
  return notes.reduce((sum, ns) => sum + ns.getDurationValue(), 0);
}
