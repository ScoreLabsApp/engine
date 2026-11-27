import { curveArchHeight } from './glyphs/DecorationGlyphs';
import { ENGRAVING_DEFAULTS } from './glyphs/engravingDefaults';

/**
 * Where a tie sits against the staff lines (`RUL-T1`).
 *
 * *Behind Bars* is explicit that a tie must not lie along a staff line: its curve belongs in a
 * space, and a tie whose arch runs into a line thickens that line into something that reads as
 * neither. The ends are the same — a tip sitting on a line disappears into it.
 *
 * `drawCurve` starts a tie level with the notehead's centre and arches it by a fixed amount, so
 * whether it lands in a space or on a line was an accident of pitch. On a note in a space the
 * arch of an ordinary tie reaches almost exactly the next line — the common case was the bad
 * one. This finds the smallest vertical nudge that puts the arch in a space and the tips off
 * the lines, and it only ever looks inside the staff: above or below it there is nothing to
 * collide with.
 */

/** Clear air the tie keeps from a staff line, beyond both inks, in staff spaces. */
export const TIE_LINE_CLEARANCE = 0.08;

/** How far a tip may sit from a line's centre before it is "on" it, in staff spaces. */
const TIE_TIP_LINE_MARGIN = 0.14;

/** The furthest a tie is nudged outward (away from its notehead), in staff spaces. */
const MAX_OUTWARD_NUDGE = 0.5;

/** The furthest a tie is nudged inward (toward the other side of its notehead). */
const MAX_INWARD_NUDGE = 0.2;

/** Nudges are tried in these steps, in staff spaces. */
const NUDGE_STEP = 0.02;

/** The arch `drawCurve` gives a curve of this width and curvature, in pixels. */
export { curveArchHeight };

export interface TieLineInput {
  /** The y both ends of the tie start from — the notehead's centre. */
  y: number;
  direction: 'up' | 'down';
  /** Horizontal span of the tie, in pixels. */
  width: number;
  /** The y of the staff's middle line. */
  staffMiddleY: number;
  lineCount: number;
  ls: number;
  /** Staff-line thickness, in pixels. */
  staffLineWidth: number;
  /** Defaults to the tie curvature `NoteRenderer` draws with. */
  curvature?: number;
}

/** Every staff line's y, top to bottom. */
function staffLineYs(staffMiddleY: number, lineCount: number, ls: number): number[] {
  const ys: number[] = [];
  for (let i = 0; i < lineCount; i++) ys.push(staffMiddleY + (i - (lineCount - 1) / 2) * ls);
  return ys;
}

/**
 * The vertical offset to add to both ends of a tie, in pixels, so that neither its arch nor
 * its tips lie on a staff line. Zero where the tie is already clear, and where no nudge within
 * reach would help — a tie is never moved further than it can travel and still read as
 * leaving its note.
 */
export function tieLineNudge(input: TieLineInput): number {
  const { y, direction, width, staffMiddleY, lineCount, ls, staffLineWidth } = input;
  if (lineCount < 2 || ls <= 0) return 0;

  const lines = staffLineYs(staffMiddleY, lineCount, ls);
  const top = lines[0];
  const bottom = lines[lines.length - 1];

  const dir = direction === 'up' ? -1 : 1;
  const arch = curveArchHeight(width, ls, input.curvature ?? 0.5);
  const mid = ls * ENGRAVING_DEFAULTS.slurMidpointThickness;
  // The ink at the apex runs from `0.75·arch − mid` to `0.75·arch` beyond the ends; see the
  // derivation in `drawCurve`.
  const apexCentreOffset = 0.75 * arch - mid / 2;
  const reach = mid / 2 + staffLineWidth / 2 + TIE_LINE_CLEARANCE * ls;
  const tipMargin = TIE_TIP_LINE_MARGIN * ls;

  const clearAt = (nudge: number): boolean => {
    const tipY = y + nudge;
    const apexY = tipY + dir * apexCentreOffset;

    for (const lineY of lines) {
      if (Math.abs(apexY - lineY) < reach) return false;
      if (Math.abs(tipY - lineY) < tipMargin) return false;
    }
    return true;
  };

  // Outside the staff altogether: no line to meet.
  const apexY = y + dir * apexCentreOffset;
  const inside = (v: number) => v > top - reach && v < bottom + reach;
  if (!inside(y) && !inside(apexY)) return 0;

  if (clearAt(0)) return 0;

  // The smallest nudge wins. Outward is preferred at equal size, since moving a tie toward
  // its own arch keeps the tip against the notehead's edge rather than across its middle.
  const step = NUDGE_STEP * ls;
  const maxOut = MAX_OUTWARD_NUDGE * ls;
  const maxIn = MAX_INWARD_NUDGE * ls;

  for (let d = step; d <= maxOut + 1e-9; d += step) {
    if (clearAt(dir * d)) return dir * d;
    if (d <= maxIn + 1e-9 && clearAt(-dir * d)) return -dir * d;
  }

  return 0;
}
