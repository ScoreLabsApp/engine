/**
 * String tunings for fretted instruments.
 *
 * Convention throughout: strings are indexed by MusicXML string number minus one, so
 * `strings[0]` is string 1 — the highest-sounding string, drawn on the top line of a
 * tablature staff. This matches `Note.string` directly, so no re-indexing is ever needed
 * between the model and the layout.
 */
export interface Tuning {
  /** Stable identifier, e.g. `guitar-standard`. `custom` for user-defined tunings. */
  id: string;
  /** Display name, e.g. "Drop D". */
  name: string;
  /** Open-string MIDI numbers, highest-sounding string first. */
  strings: number[];
  /** Which instrument family this tuning belongs to, used to filter the preset list. */
  family: TuningFamily;
}

export type TuningFamily = 'guitar' | 'bass' | 'ukulele' | 'banjo' | 'mandolin';

const STEP_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/**
 * Scientific pitch notation to MIDI number: `noteToMidi('E2') === 40`, middle C is `C4`.
 * Accepts `#`/`b` after the letter, e.g. `Eb3`, `F#2`.
 */
export function noteToMidi(name: string): number {
  const match = /^([A-Ga-g])([#b]*)(-?\d+)$/.exec(name.trim());
  if (!match) throw new Error(`Invalid note name: ${name}`);
  const [, letter, accidentals, octave] = match;
  let alter = 0;
  for (const ch of accidentals) alter += ch === '#' ? 1 : -1;
  return (parseInt(octave, 10) + 1) * 12 + STEP_SEMITONES[letter.toUpperCase()] + alter;
}

/** MIDI number back to a note name, favouring sharps. Used for tuning-peg labels. */
export function midiToNoteName(midi: number, useFlats: boolean = false): string {
  const sharps = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const flats = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const names = useFlats ? flats : sharps;
  const pc = ((midi % 12) + 12) % 12;
  return `${names[pc]}${Math.floor(midi / 12) - 1}`;
}

/** Build a tuning from note names written highest string first. */
function tuning(id: string, name: string, family: TuningFamily, notes: string): Tuning {
  return { id, name, family, strings: notes.split(/\s+/).map(noteToMidi) };
}

export const TUNING_PRESETS: Tuning[] = [
  // ── Six-string guitar (string 1 first: high E → low E) ──
  tuning('guitar-standard', 'Standard — E A D G B E', 'guitar', 'E4 B3 G3 D3 A2 E2'),
  tuning('guitar-drop-d', 'Drop D', 'guitar', 'E4 B3 G3 D3 A2 D2'),
  tuning('guitar-half-step-down', 'Half step down (E♭)', 'guitar', 'Eb4 Bb3 Gb3 Db3 Ab2 Eb2'),
  tuning('guitar-whole-step-down', 'Whole step down (D)', 'guitar', 'D4 A3 F3 C3 G2 D2'),
  tuning('guitar-drop-c', 'Drop C', 'guitar', 'D4 A3 F3 C3 G2 C2'),
  tuning('guitar-dadgad', 'DADGAD', 'guitar', 'D4 A3 G3 D3 A2 D2'),
  tuning('guitar-open-d', 'Open D', 'guitar', 'D4 A3 F#3 D3 A2 D2'),
  tuning('guitar-open-g', 'Open G', 'guitar', 'D4 B3 G3 D3 G2 D2'),
  tuning('guitar-open-e', 'Open E', 'guitar', 'E4 B3 G#3 E3 B2 E2'),
  tuning('guitar-open-c', 'Open C', 'guitar', 'E4 C4 G3 C3 G2 C2'),
  tuning('guitar-7-string', '7-string — B standard', 'guitar', 'E4 B3 G3 D3 A2 E2 B1'),
  tuning('guitar-8-string', '8-string — F♯ standard', 'guitar', 'E4 B3 G3 D3 A2 E2 B1 F#1'),

  // ── Bass ──
  tuning('bass-standard', 'Bass standard — E A D G', 'bass', 'G2 D2 A1 E1'),
  tuning('bass-drop-d', 'Bass drop D', 'bass', 'G2 D2 A1 D1'),
  tuning('bass-5-string', 'Bass 5-string — B E A D G', 'bass', 'G2 D2 A1 E1 B0'),
  tuning('bass-6-string', 'Bass 6-string — B E A D G C', 'bass', 'C3 G2 D2 A1 E1 B0'),

  // ── Ukulele ──
  tuning('ukulele-standard', 'Ukulele — G C E A (re-entrant)', 'ukulele', 'A4 E4 C4 G4'),
  tuning('ukulele-low-g', 'Ukulele — low G', 'ukulele', 'A4 E4 C4 G3'),
  tuning('ukulele-baritone', 'Ukulele baritone — D G B E', 'ukulele', 'E4 B3 G3 D3'),

  // ── Banjo & mandolin ──
  tuning('banjo-open-g', 'Banjo open G — g D G B D', 'banjo', 'D4 B3 G3 D3 G4'),
  tuning('banjo-double-c', 'Banjo double C — g C G C D', 'banjo', 'D4 C4 G3 C3 G4'),
  tuning('mandolin-standard', 'Mandolin — G D A E', 'mandolin', 'E5 A4 D4 G3'),
];

export const STANDARD_GUITAR_TUNING = TUNING_PRESETS[0];
export const STANDARD_BASS_TUNING = TUNING_PRESETS.find((t) => t.id === 'bass-standard')!;
export const STANDARD_UKULELE_TUNING = TUNING_PRESETS.find((t) => t.id === 'ukulele-standard')!;

export function getTuningPreset(id: string): Tuning | undefined {
  return TUNING_PRESETS.find((t) => t.id === id);
}

/**
 * Best-guess tuning for a staff with `stringCount` strings, used when a score has a
 * tablature staff but no explicit tuning — which covers every tab score created before
 * tunings existed and every MusicXML file that omits <staff-tuning>.
 */
export function defaultTuningForStringCount(stringCount: number): Tuning {
  switch (stringCount) {
    case 4:
      return STANDARD_BASS_TUNING;
    case 5:
      return getTuningPreset('bass-5-string')!;
    case 7:
      return getTuningPreset('guitar-7-string')!;
    case 8:
      return getTuningPreset('guitar-8-string')!;
    default:
      return STANDARD_GUITAR_TUNING;
  }
}

/** Find the preset matching a set of open-string pitches, if there is one. */
export function matchTuningPreset(strings: number[]): Tuning | undefined {
  return TUNING_PRESETS.find(
    (t) => t.strings.length === strings.length && t.strings.every((m, i) => m === strings[i]),
  );
}

/**
 * Default tuning for an instrument preset key (the `sound` field on Instrument). Falls back
 * to standard guitar for anything not obviously fretted.
 */
export function defaultTuningForInstrument(preset: string | undefined): Tuning {
  switch (preset) {
    case 'bass':
    case 'electric-bass':
      return STANDARD_BASS_TUNING;
    case 'double-bass':
      return STANDARD_BASS_TUNING;
    case 'ukulele':
      return STANDARD_UKULELE_TUNING;
    case 'banjo':
      return getTuningPreset('banjo-open-g')!;
    case 'mandolin':
      return getTuningPreset('mandolin-standard')!;
    default:
      return STANDARD_GUITAR_TUNING;
  }
}
