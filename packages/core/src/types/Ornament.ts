import { Accidental } from './Accidental.js';

export enum Ornament {
  Trill = 'trill',
  Mordent = 'mordent',
  InvertedMordent = 'inverted-mordent',
  Turn = 'turn',
  InvertedTurn = 'inverted-turn',
  DelayedTurn = 'delayed-turn',
  /**
   * The Baroque table, beyond the four signs common practice kept.
   *
   * A *schleifer* slides up into the note from two below it; a *tremblement* is a long trill
   * begun from the upper note, which is what the sign's extra peaks say; and the sign Haydn
   * used is a turn crossed by the note it starts from. The Pralltriller is not here because it
   * is already: SMuFL calls it `ornamentShortTrill`, and `InvertedMordent` draws it.
   */
  Schleifer = 'schleifer',
  Haydn = 'haydn',
  Tremblement = 'tremblement',
  Tremolo = 'tremolo',
  Tremolo1 = 'tremolo-1',
  Tremolo2 = 'tremolo-2',
  Tremolo3 = 'tremolo-3',
  Tremolo4 = 'tremolo-4',
  /**
   * The buzz roll: a Z through the stem. Unmeasured — as many bounces of the stick as the note
   * lasts — and the snare drummer's everyday roll, written where a tremolo's strokes would be.
   */
  BuzzRoll = 'buzz-roll',
  TremoloMeasured1 = 'tremolo-measured-1',
  TremoloMeasured2 = 'tremolo-measured-2',
  TremoloMeasured3 = 'tremolo-measured-3',
  TremoloMeasured4 = 'tremolo-measured-4',
}

export interface OrnamentAccidentalMark {
  accidental: Accidental;
  placement?: 'above' | 'below';
}

export interface OrnamentWavyLine {
  type: 'start' | 'stop' | 'continue';
  number?: number;
}

/**
 * A tremolo shared between two notes — the beams are drawn *between* their
 * stems rather than through one.
 *
 * The two notes are each written at the full value of the pair, so the bar
 * appears to hold twice its duration; that is the convention, and it is why
 * this cannot be expressed by the single-stem `Ornament.Tremolo*` values.
 */
export interface TremoloSpan {
  /** Beams between the stems, 1–3, each halving the alternation. */
  beams: number;
  placement: 'start' | 'stop';
}

export interface OrnamentDetails {
  wavyLine?: OrnamentWavyLine;
  accidentalMarks?: OrnamentAccidentalMark[];
}
