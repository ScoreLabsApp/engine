/**
 * How a notehead is presented, independently of what shape it is.
 *
 * Deliberately separate from `NoteheadShape`. Any of the six shapes can be
 * parenthesized, bracketed or hidden, so folding these in as extra shape values
 * would multiply the enum out to twenty-four entries and still leave no way to
 * say "a parenthesized diamond". This mirrors what `AccidentalDisplay` already
 * does for accidentals.
 */
export interface NoteheadDisplay {
  /** Ghost notes and editorial pitches: `(♩)`. */
  parenthesized?: boolean;
  /** Editorial suggestion: `[♩]`. */
  bracketed?: boolean;
  /**
   * The note keeps its duration — and so its horizontal space, its beam and its
   * playback — but nothing is drawn. MusicXML's `print-object="no"`.
   */
  hidden?: boolean;
}

/** True when nothing about this display differs from a plain notehead. */
export function isDefaultNoteheadDisplay(display?: NoteheadDisplay): boolean {
  return !display || (!display.parenthesized && !display.bracketed && !display.hidden);
}
