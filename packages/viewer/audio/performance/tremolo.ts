import { Duration, Ornament } from '../../models/types';

/**
 * How a tremolo's strokes are to be read.
 *
 * - `measured`: the strokes are written rhythm — exactly that many subdivisions.
 * - `unmeasured`: as fast as the player can go; the strokes only say "tremolo".
 * - `conventional`: the stroke count decides. Fewer than three beams in all
 *   (strokes plus the note's own flags) is a shorthand for written repeated
 *   notes; three or more reads as unmeasured.
 *   This is what a plain `<tremolo type="single">` from MusicXML means, since
 *   the format rarely says which kind it is.
 */
export type TremoloKind = 'measured' | 'unmeasured' | 'conventional';

export interface TremoloMarking {
  strokes: number;
  kind: TremoloKind;
}

/** A single-stem tremolo ornament, or null for any other ornament. */
export function readTremolo(ornament: Ornament | undefined): TremoloMarking | null {
  if (!ornament) return null;
  // A bare tremolo names no count; it is the unmeasured sign. So is the buzz roll's Z, which
  // plays as close a roll as the stick allows.
  if (ornament === Ornament.Tremolo || ornament === Ornament.BuzzRoll) {
    return { strokes: 3, kind: 'unmeasured' };
  }

  const match = /^tremolo(-measured)?-(\d)$/.exec(ornament);
  if (!match) return null;
  return { strokes: Number(match[2]), kind: match[1] ? 'measured' : 'conventional' };
}

/** Beams a written value already carries before any tremolo strokes: a quaver has one. */
export function ownBeams(duration: Duration): number {
  switch (duration) {
    case Duration.Eighth:
      return 1;
    case Duration.Sixteenth:
      return 2;
    case Duration.ThirtySecond:
      return 3;
    case Duration.SixtyFourth:
      return 4;
    case Duration.OneHundredTwentyEighth:
      return 5;
    case Duration.TwoHundredFiftySixth:
      return 6;
    default:
      return 0;
  }
}

/**
 * How many strokes a tremolo spanning `writtenQuarters` plays.
 *
 * The strokes add beams to the note's own, so the subdivision is the value with
 * that many beams in all — not a fixed halving per stroke. Three strokes on a
 * minim are demisemiquavers, sixteen of them; the old reading of `2^strokes`
 * played eight, and gave a dotted crotchet two strokes where it has three.
 *
 * An unmeasured tremolo is never slower than its written subdivision, but is
 * otherwise as fast as `unmeasuredStrokeSec` allows.
 */
export function tremoloStrokeCount(
  writtenQuarters: number,
  beams: number,
  kind: TremoloKind,
  durationSec: number,
  unmeasuredStrokeSec: number,
): number {
  const measured = Math.max(1, Math.round(writtenQuarters * Math.pow(2, beams)));
  const unmeasured = kind === 'unmeasured' || (kind === 'conventional' && beams >= 3);
  if (!unmeasured) return measured;
  return Math.max(measured, Math.round(durationSec / unmeasuredStrokeSec));
}
