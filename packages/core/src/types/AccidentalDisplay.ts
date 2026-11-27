export interface AccidentalDisplay {
  cautionary?: boolean;
  editorial?: boolean;
  parenthesized?: boolean;
  bracketed?: boolean;
}

/**
 * Which courtesy accidentals a score prints.
 *
 * - `'none'` — only the signs the bar's own rules require (see `resolveMeasureAccidentals`).
 * - `'nextBar'` — a reminder on the first note of the same letter and octave in the bar after
 *   an alteration, where the barline has quietly cancelled it.
 * - `'nextBarAndOctaves'` — that, and a reminder on a note whose letter is altered in another
 *   octave earlier in the same bar, since an accidental governs its own octave only.
 */
export type CourtesyAccidentalMode = 'none' | 'nextBar' | 'nextBarAndOctaves';
