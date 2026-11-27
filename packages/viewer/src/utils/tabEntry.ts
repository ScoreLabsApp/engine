import { Clef, DEFAULT_MAX_FRET, NoteSet, Score, Staff, Tuning } from '../../models/types';
import { NoteSelection } from '../hooks/types';

/**
 * Keyboard entry for tablature.
 *
 * The model every tab editor uses — Guitar Pro, MuseScore, Noteflight — is: arrows pick the
 * string, digits set the fret. Everything here supports that, including the small piece of
 * state that makes two-digit frets work (typing `1` then `2` means fret 12, not fret 1 then
 * fret 2).
 */

/** How long after a digit a second one still counts as the same fret number. */
export const MULTI_DIGIT_WINDOW_MS = 900;

export interface FretDigitBuffer {
  /** Location the digits are being typed at, so moving away starts a new number. */
  key: string;
  value: number;
  at: number;
}

export function selectionKey(sel: NoteSelection): string {
  return [
    sel.partIndex,
    sel.staffIndex,
    sel.measureIndex,
    sel.voiceIndex ?? 0,
    sel.noteIndex,
    sel.pitchIndex ?? 0,
  ].join(':');
}

/**
 * Fold a freshly typed digit into any number already in progress. Returns the fret to apply
 * and the buffer to remember. A second digit only extends the first when it lands on the
 * same note, soon enough, and produces a fret the instrument actually has.
 */
export function accumulateFretDigit(
  digit: number,
  sel: NoteSelection,
  buffer: FretDigitBuffer | null,
  maxFret: number = DEFAULT_MAX_FRET,
  now: number = Date.now(),
): { fret: number; buffer: FretDigitBuffer } {
  const key = selectionKey(sel);
  const isContinuation =
    buffer !== null && buffer.key === key && now - buffer.at < MULTI_DIGIT_WINDOW_MS;

  if (isContinuation) {
    const combined = buffer.value * 10 + digit;

    if (combined <= maxFret) {
      return { fret: combined, buffer: { key, value: combined, at: now } };
    }
  }

  return { fret: digit, buffer: { key, value: digit, at: now } };
}

export function getStaff(score: Score, sel: NoteSelection): Staff | undefined {
  return score.parts[sel.partIndex]?.staves[sel.staffIndex];
}

export function isTabSelection(score: Score, selection: NoteSelection[]): boolean {
  if (selection.length === 0) return false;
  return selection.every((sel) => getStaff(score, sel)?.clef === Clef.Tab);
}

export interface TabContext {
  staff: Staff;
  tuning: Tuning;
  capo: number;
  stringCount: number;
}

export function getTabContext(score: Score, sel: NoteSelection): TabContext | null {
  const staff = getStaff(score, sel);
  if (!staff || staff.clef !== Clef.Tab) return null;
  return {
    staff,
    tuning: staff.getTuning(),
    capo: staff.capo ?? 0,
    stringCount: staff.getTuning().strings.length,
  };
}

/** The string a selection is currently on, defaulting to the top string. */
export function currentString(note: NoteSet | null, sel: NoteSelection): number {
  if (!note) return 1;
  const index = sel.pitchIndex !== undefined && sel.pitchIndex >= 0 ? sel.pitchIndex : 0;
  return note.notes[index]?.string ?? note.notes[0]?.string ?? 1;
}

/** Clamp a string number into the range this staff actually has. */
export function clampString(string: number, stringCount: number): number {
  return Math.min(stringCount, Math.max(1, string));
}
