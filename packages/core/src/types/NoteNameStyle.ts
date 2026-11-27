/**
 * How a reader names notes: `C D E` or `Do Re Mi`.
 *
 * A property of the *reader*, not the score — the same score is "C major" to one user and
 * "Do major" to another. It comes from the user's profile and is never saved into a score.
 *
 * Only labels change. Everything the program itself parses or writes — MusicXML, chord
 * symbols typed into a score, keyboard shortcuts — stays in letter names.
 */
export type NoteNameStyle = 'alphabetical' | 'solfege';

export const DEFAULT_NOTE_NAME_STYLE: NoteNameStyle = 'alphabetical';

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SOLFEGE = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];

/** Chromatic pitch class (0 = C) → diatonic step (0 = C) and alteration, sharp or flat. */
const SHARP_SPELLING: readonly [number, number][] = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
  [2, 0],
  [3, 0],
  [3, 1],
  [4, 0],
  [4, 1],
  [5, 0],
  [5, 1],
  [6, 0],
];
const FLAT_SPELLING: readonly [number, number][] = [
  [0, 0],
  [1, -1],
  [1, 0],
  [2, -1],
  [2, 0],
  [3, 0],
  [4, -1],
  [4, 0],
  [5, -1],
  [5, 0],
  [6, -1],
  [6, 0],
];

/**
 * Read a stored preference. Anything unrecognised — including the old `'none'`, from when
 * this setting also switched notehead names on and off — means letter names.
 */
export function parseNoteNameStyle(value: unknown): NoteNameStyle {
  return value === 'solfege' ? 'solfege' : 'alphabetical';
}

/** The bare name of a diatonic step (0 = C … 6 = B): `E` or `Mi`. */
export function stepName(step: number, style: NoteNameStyle): string {
  const names = style === 'solfege' ? SOLFEGE : LETTERS;
  return names[((step % 7) + 7) % 7];
}

/** `♯`, `♭`, `𝄪`, `𝄫`, or nothing. */
export function accidentalSymbol(alter: number): string {
  if (alter === 2) return '𝄪';
  if (alter === -2) return '𝄫';
  if (alter > 0) return '♯'.repeat(alter);
  if (alter < 0) return '♭'.repeat(-alter);
  return '';
}

/** A spelled note without octave: `F♯` or `Fa♯`. */
export function spelledNoteName(step: number, alter: number, style: NoteNameStyle): string {
  return stepName(step, style) + accidentalSymbol(alter);
}

/** A pitch class (0 = C), spelled with sharps unless `useFlats`: `C♯` / `Do♯`. */
export function pitchClassName(
  pitchClass: number,
  style: NoteNameStyle,
  useFlats: boolean = false,
): string {
  const [step, alter] = (useFlats ? FLAT_SPELLING : SHARP_SPELLING)[((pitchClass % 12) + 12) % 12];
  return spelledNoteName(step, alter, style);
}

/** A MIDI note with its octave, in scientific pitch notation: `C♯4` / `Do♯4`. */
export function midiNoteName(
  midi: number,
  style: NoteNameStyle,
  useFlats: boolean = false,
): string {
  return pitchClassName(midi, style, useFlats) + String(Math.floor(midi / 12) - 1);
}

/** A black key under both its names, for pickers that do not know the spelling: `C♯/D♭`. */
export function enharmonicPitchClassName(pitchClass: number, style: NoteNameStyle): string {
  const sharp = pitchClassName(pitchClass, style);
  const flat = pitchClassName(pitchClass, style, true);
  return sharp === flat ? sharp : `${sharp}/${flat}`;
}

/**
 * The tonic of the major key with this many fifths (−7 … 7): `B♭` for −2, `Fa♯` for 6.
 * Walks the circle of fifths so the spelling is the key's own — never `A♯` for B flat major.
 */
export function majorKeyTonicName(fifths: number, style: NoteNameStyle): string {
  // Each fifth up is four diatonic steps and seven semitones from C.
  const step = (((fifths * 4) % 7) + 7) % 7;
  const semitone = (((fifths * 7) % 12) + 12) % 12;
  const natural = [0, 2, 4, 5, 7, 9, 11][step];
  let alter = semitone - natural;
  if (alter > 6) alter -= 12;
  if (alter < -6) alter += 12;
  return spelledNoteName(step, alter, style);
}
