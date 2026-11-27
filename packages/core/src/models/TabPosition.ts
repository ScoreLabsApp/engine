import { Tuning, defaultTuningForStringCount } from '../types/Tuning.js';
import { Pitch } from './Pitch.js';

/**
 * Conversion between tablature positions (string + fret) and sounding pitch.
 *
 * This is the hinge the whole guitar feature turns on: a fret number and a pitch are two
 * views of one fact, and every edit to either has to update the other. Nothing here mutates
 * — callers rebuild notes from the results.
 */

export interface TabPosition {
  /** MusicXML string number: 1 is the highest-sounding string. */
  string: number;
  fret: number;
}

export interface FretOptions {
  /** Highest fret the instrument has. Beyond this a position is rejected. */
  maxFret?: number;
  /**
   * Fret the player's hand is already near. Candidates close to it are preferred, which
   * keeps a melody in one position instead of zig-zagging up and down the neck.
   */
  preferredFret?: number;
  /** Strings already taken by other notes in the same chord. */
  usedStrings?: ReadonlySet<number>;
  /** Capo position; 0 (or absent) means no capo. */
  capo?: number;
}

export const DEFAULT_MAX_FRET = 24;

/** Resolve whatever tuning information a staff has into a concrete tuning. */
export function resolveTuning(
  tuning: Tuning | Pitch[] | undefined,
  stringCount: number = 6,
): Tuning {
  if (!tuning) return defaultTuningForStringCount(stringCount);
  if (Array.isArray(tuning)) {
    if (tuning.length === 0) return defaultTuningForStringCount(stringCount);
    return {
      id: 'custom',
      name: 'Custom',
      family: 'guitar',
      strings: tuning.map((p) => p.midiNumber),
    };
  }
  return tuning;
}

/** Open-string MIDI number for a string, including any capo. */
export function openStringMidi(tuning: Tuning, string: number, capo: number = 0): number | null {
  const open = tuning.strings[string - 1];
  if (open === undefined) return null;
  return open + capo;
}

/**
 * The pitch produced by stopping `string` at `fret`. Fret numbers are relative to the capo,
 * matching how tab is written for a capoed guitar: 0 is the capoed open string.
 */
export function fretToMidi(
  tuning: Tuning,
  string: number,
  fret: number,
  capo: number = 0,
): number | null {
  const open = openStringMidi(tuning, string, capo);
  if (open === null || fret < 0) return null;
  return open + fret;
}

export function fretToPitch(
  tuning: Tuning,
  string: number,
  fret: number,
  capo: number = 0,
): Pitch | null {
  const midi = fretToMidi(tuning, string, fret, capo);
  return midi === null ? null : new Pitch(midi);
}

/**
 * Choose where to play a pitch. Returns null when the pitch is below the lowest open
 * string or above the top fret — i.e. genuinely unplayable in this tuning.
 *
 * Preference order, in the way a player actually thinks about it:
 *  1. stay near where the hand already is (`preferredFret`),
 *  2. failing that, keep the fret number low,
 *  3. break ties toward the higher string, which is the more common fingering.
 */
export function midiToFret(
  tuning: Tuning,
  midi: number,
  options: FretOptions = {},
): TabPosition | null {
  const { maxFret = DEFAULT_MAX_FRET, preferredFret, usedStrings, capo = 0 } = options;

  let best: TabPosition | null = null;
  let bestScore = Infinity;

  for (let string = 1; string <= tuning.strings.length; string++) {
    if (usedStrings?.has(string)) continue;
    const open = openStringMidi(tuning, string, capo);
    if (open === null) continue;

    const fret = midi - open;
    if (fret < 0 || fret > maxFret) continue;

    // Distance from the hand's current position dominates; a low fret is the tiebreak,
    // scaled down so it never outweighs staying in position.
    const positionCost = preferredFret === undefined ? 0 : Math.abs(fret - preferredFret);
    const score = positionCost * 10 + fret;

    if (score < bestScore) {
      bestScore = score;
      best = { string, fret };
    }
  }

  return best;
}

/**
 * Assign strings and frets to a chord. Notes are placed highest pitch on highest string so
 * the voicing reads the way it is played, and each string is used at most once.
 */
export function midisToChordFrets(
  tuning: Tuning,
  midis: number[],
  options: FretOptions = {},
): (TabPosition | null)[] {
  const { maxFret = DEFAULT_MAX_FRET, capo = 0 } = options;
  const result: (TabPosition | null)[] = new Array(midis.length).fill(null);
  const used = new Set<number>(options.usedStrings ?? []);

  // Work from the highest note down, so the top voice gets first pick of the top strings.
  const order = midis.map((midi, index) => ({ midi, index })).sort((a, b) => b.midi - a.midi);

  let anchorFret = options.preferredFret;

  for (const { midi, index } of order) {
    const position = midiToFret(tuning, midi, {
      maxFret,
      capo,
      usedStrings: used,
      preferredFret: anchorFret,
    });
    if (!position) continue;
    result[index] = position;
    used.add(position.string);
    // Anchor the rest of the chord around the first fret we committed to, so the voicing
    // stays inside one hand shape instead of spreading across the neck.
    if (anchorFret === undefined && position.fret > 0) anchorFret = position.fret;
  }

  return result;
}

/** True when the pitch can be played somewhere in this tuning. */
export function isPlayable(tuning: Tuning, midi: number, options: FretOptions = {}): boolean {
  return midiToFret(tuning, midi, options) !== null;
}
