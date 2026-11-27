import { SlurControlOffsets } from '../../models/types';
import { ENGRAVING_DEFAULTS } from './engravingDefaults';

/**
 * Draw dynamic marking
 */
export function drawDynamic(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number, // Reference Y marking position (usually separate from note Y)
  dynamic: string, // Cast from enum or pass string
  staffLineSpacing: number,
  color: string = '#000',
  musicFont: 'Standard' | 'Leland' | 'Jazz' = 'Standard',
): void {
  ctx.save();
  ctx.fillStyle = color;

  const fontFamily =
    musicFont === 'Jazz' ? '"Patrick Hand", cursive' : '"Times New Roman", Times, serif';
  const fontStyle = musicFont === 'Jazz' ? 'normal' : 'italic bold';

  ctx.font = `${fontStyle} ${staffLineSpacing * 2.2}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillText(dynamic, x, y);

  ctx.restore();
}

/**
 * Draw a tie or slur curve (Bezier)
 */
/**
 * Ties are drawn at a curvature of 0.5 or less; slurs start at 0.8 and rise from there. The
 * two shapes want different depth behaviour, and this is the only thing distinguishing them
 * at this level.
 */
const TIE_CURVATURE_LIMIT = 0.6;

/**
 * How fast a curve deepens with its span, and how deep it is allowed to get.
 *
 * Gould p. 107: a slur's depth grows with its length — a slur over a bar is visibly deeper
 * than one over two notes, and a curve that stops deepening while the span keeps growing
 * flattens into a line. A tie is the opposite: it stays shallow however far it runs, or it
 * reads as a slur, so it keeps a much harder cap.
 *
 * Exported because the caller has to predict the same number: it decides the curvature that
 * will make a slur clear the notes under it, which is only possible if it knows how much of
 * the arch the span has already provided.
 */
export const CURVE_ARCH_GRADIENT = 0.15;
// Measured against MuseScore's engraving of the same files: an unobstructed slur over two
// bars of K545 reaches about two staff spaces above the notes, which a cap of 2.5 produces
// once the cubic's apex (three quarters of the control offset) is taken into account. Four
// drew an arc half as deep again as the music needed, and a slur is part of a system's
// height — every one of them cost the page a system.
export const SLUR_ARCH_SPAN_CAP_SPACES = 2.5;
const TIE_ARCH_SPAN_CAP_SPACES = 0.5;

/** The part of a curve's arch its span contributes, in pixels. */
export function curveSpanArch(width: number, staffLineSpacing: number, isTie: boolean): number {
  const cap = staffLineSpacing * (isTie ? TIE_ARCH_SPAN_CAP_SPACES : SLUR_ARCH_SPAN_CAP_SPACES);

  return Math.min(Math.abs(width) * CURVE_ARCH_GRADIENT, cap);
}

/** The `baseCurvature` that arches a slur of this span by `target` pixels. */
export function slurCurvatureFor(width: number, target: number, staffLineSpacing: number): number {
  const fromSpan = curveSpanArch(width, staffLineSpacing, false);
  const fromCurvature = Math.max(0, target - fromSpan);

  // Never below the tie limit: `drawCurve` reads a low curvature as a tie and caps the span's
  // contribution far harder, which would undo the arithmetic this function just did.
  return Math.max(0.8, fromCurvature / (staffLineSpacing * 0.5));
}

/**
 * A curvature that asks for exactly `arch` pixels of control offset, the span adding nothing.
 *
 * `slurCurvatureFor` can only add to the arch the span already gives — two and a half spaces
 * for any long slur — so a slur that has to stay flat under a mark between a keyboard's hands
 * was drawn as deep as ever, through the words it had been fitted under. Encoded as a negative
 * curvature, which nothing else produces; `drawCurve` and `curvePath` read it back.
 */
export function exactArchCurvature(arch: number, staffLineSpacing: number): number {
  return -Math.max(arch, staffLineSpacing * 0.2) / staffLineSpacing;
}

/** The control offset a curve is drawn with, before it is fitted to its frame. */
export function curveArchHeight(
  width: number,
  staffLineSpacing: number,
  baseCurvature: number,
): number {
  if (baseCurvature < 0) return -baseCurvature * staffLineSpacing;
  const isTie = baseCurvature <= TIE_CURVATURE_LIMIT;
  return staffLineSpacing * baseCurvature * 0.5 + curveSpanArch(width, staffLineSpacing, isTie);
}

/**
 * How a curve between these ends is framed: its two control-point bases, and the unit direction
 * the arch is pushed along.
 *
 * A gently sloped curve arches straight up or down from control points level with its ends,
 * which is the shape every slur and tie had. A steep one cannot: pushed vertically, a slur
 * climbing an octave over a space or two bulged a fraction of a space off its own chord and was
 * drawn as a thin straight stroke — its thickness, measured vertically too, thinned with it.
 * Past a slope of about 22° the frame turns toward the chord's own, so the arch stands off the
 * line between the ends by its full height and swells across it (Gould p. 112: a slur keeps its
 * curve however steep). Up to that slope nothing changes, and the two meet smoothly by 40°.
 */
export function curveFrame(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  direction: 'up' | 'down',
): {
  b1x: number;
  b1y: number;
  b2x: number;
  b2y: number;
  ox: number;
  oy: number;
  a1Mult: number;
  a2Mult: number;
} {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dirMult = direction === 'up' ? -1 : 1;
  const slope = Math.abs(dx) < 1e-6 ? Infinity : Math.abs(dy / dx);
  const turn = Math.min(1, Math.max(0, (slope - STEEP_CURVE_FROM) / STEEP_CURVE_BLEND));

  // Asymmetric control point weights for steep rising/falling slurs (CHO-C14, Behind Bars p. 112).
  // Near the higher note (smaller y), taper the normal offset to avoid an exaggerated hump over
  // the destination, while preserving or slightly bolstering the bulge on the climbing/lower side.
  let a1Mult = 1;
  let a2Mult = 1;

  if (turn > 0 && Math.abs(dy) > 1e-3) {
    if (dy < 0) {
      // Rising curve: higher note is at (x2, y2)
      a1Mult = 1 + 0.1 * turn;
      a2Mult = 1 - 0.35 * turn;
    } else {
      // Falling curve: higher note is at (x1, y1)
      a1Mult = 1 - 0.35 * turn;
      a2Mult = 1 + 0.1 * turn;
    }
  }

  if (turn === 0) {
    return {
      b1x: x1 + dx / 4,
      b1y: y1,
      b2x: x2 - dx / 4,
      b2y: y2,
      ox: 0,
      oy: dirMult,
      a1Mult,
      a2Mult,
    };
  }

  const len = Math.hypot(dx, dy);
  // The chord's normal on the arch's side: the one whose vertical sense matches `direction`.
  let nx = -dy / len;
  let ny = dx / len;

  if (Math.sign(ny) !== dirMult) {
    nx = -nx;
    ny = -ny;
  }

  const vx = nx * turn;
  const vy = dirMult * (1 - turn) + ny * turn;
  const vLen = Math.hypot(vx, vy);

  return {
    b1x: x1 + dx / 4,
    b1y: y1 + (dy / 4) * turn,
    b2x: x2 - dx / 4,
    b2y: y2 - (dy / 4) * turn,
    ox: vx / vLen,
    oy: vy / vLen,
    a1Mult,
    a2Mult,
  };
}

/**
 * The share of its arch a curve may take and keep its control points near its ends horizontally.
 *
 * Turned toward a near-vertical chord's normal, the arch pushed its control points out sideways,
 * and a slur dropping two octaves across one semiquaver in Liszt's tenth study bulged past its
 * own start into a parenthesis. The arch is scaled down rather than clamped, so the stroke keeps
 * its weight.
 */
function archWithinSpan(
  frame: ReturnType<typeof curveFrame>,
  archHeight: number,
  x1: number,
  x2: number,
  ls: number,
): number {
  const span = Math.abs(x2 - x1);
  const overhang = Math.max(ls * CURVE_OVERHANG_SPACES, span * 0.15);
  const lo = Math.min(x1, x2) - overhang;
  const hi = Math.max(x1, x2) + overhang;
  const push = archHeight * frame.ox;
  if (push === 0) return 1;

  const fit = (base: number) => {
    const reached = base + push;
    if (reached < lo) return (lo - base) / push;
    if (reached > hi) return (hi - base) / push;
    return 1;
  };
  return Math.max(0, Math.min(1, fit(frame.b1x), fit(frame.b2x)));
}

/**
 * How far past its ends a curve's control points may reach, in staff spaces: enough for a
 * near-vertical slur to keep its swell and its weight, not enough to curl back on itself.
 */
const CURVE_OVERHANG_SPACES = 0.5;

const STEEP_CURVE_FROM = 0.4;
const STEEP_CURVE_BLEND = 0.45;

/**
 * Computes the outer cubic Bezier control points for a tie or slur, applying any
 * Engrave Mode `bezierOffsets` (in staff spaces).
 */
export function curveControlPoints(
  rawX1: number,
  rawY1: number,
  rawX2: number,
  rawY2: number,
  direction: 'up' | 'down',
  staffLineSpacing: number,
  baseCurvature: number = 0.8,
  sCurve?: boolean,
  bezierOffsets?: SlurControlOffsets,
): {
  x1: number;
  y1: number;
  cp1x: number;
  cp1y: number;
  cp2x: number;
  cp2y: number;
  x2: number;
  y2: number;
  frame: ReturnType<typeof curveFrame>;
  arch1: number;
  arch2: number;
} {
  const x1 = rawX1 + (bezierOffsets?.startDx ?? 0) * staffLineSpacing;
  const y1 = rawY1 + (bezierOffsets?.startDy ?? 0) * staffLineSpacing;
  const x2 = rawX2 + (bezierOffsets?.endDx ?? 0) * staffLineSpacing;
  const y2 = rawY2 + (bezierOffsets?.endDy ?? 0) * staffLineSpacing;
  const archHeight = curveArchHeight(x2 - x1, staffLineSpacing, baseCurvature);
  const frame = curveFrame(x1, y1, x2, y2, direction);
  const arch = archHeight * archWithinSpan(frame, archHeight, x1, x2, staffLineSpacing);
  const arch1 = arch * frame.a1Mult;
  const arch2 = (sCurve ? -1 : 1) * arch * frame.a2Mult;
  const cp1x = frame.b1x + arch1 * frame.ox + (bezierOffsets?.cp1Dx ?? 0) * staffLineSpacing;
  const cp1y = frame.b1y + arch1 * frame.oy + (bezierOffsets?.cp1Dy ?? 0) * staffLineSpacing;
  const cp2x = frame.b2x + arch2 * frame.ox + (bezierOffsets?.cp2Dx ?? 0) * staffLineSpacing;
  const cp2y = frame.b2y + arch2 * frame.oy + (bezierOffsets?.cp2Dy ?? 0) * staffLineSpacing;
  return { x1, y1, cp1x, cp1y, cp2x, cp2y, x2, y2, frame, arch1, arch2 };
}

export function drawCurve(
  ctx: CanvasRenderingContext2D,
  rawX1: number,
  rawY1: number,
  rawX2: number,
  rawY2: number,
  direction: 'up' | 'down',
  staffLineSpacing: number,
  baseCurvature: number = 0.8,
  color: string = '#000',
  lineType?: 'solid' | 'dashed' | 'dotted',
  sCurve?: boolean,
  bezierOffsets?: SlurControlOffsets,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  // The weight of the curve, from Bravura's own engraving defaults rather than a single
  // hand-set number (Gould p. 105: a slur swells toward the middle and ends in a blunt tip,
  // never a needle). The font gives the same pair for ties and slurs alike, so one applies
  // to both shapes this function draws.
  const endThickness = staffLineSpacing * ENGRAVING_DEFAULTS.slurEndpointThickness;
  const midThickness = staffLineSpacing * ENGRAVING_DEFAULTS.slurMidpointThickness;
  const controlInset = (midThickness - 0.25 * endThickness) / 0.75;

  const { x1, y1, cp1x, cp1y, cp2x, cp2y, x2, y2, frame, arch1, arch2 } = curveControlPoints(
    rawX1,
    rawY1,
    rawX2,
    rawY2,
    direction,
    staffLineSpacing,
    baseCurvature,
    sCurve,
    bezierOffsets,
  );

  // Editorial dashed or dotted slur/tie (SLR-DASH, Behind Bars p. 122)
  if (lineType === 'dashed' || lineType === 'dotted') {
    ctx.lineWidth = Math.max(1.2, staffLineSpacing * 0.16);
    ctx.setLineDash(
      lineType === 'dashed'
        ? [staffLineSpacing * 0.45, staffLineSpacing * 0.35]
        : [staffLineSpacing * 0.15, staffLineSpacing * 0.28],
    );
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }

  // Inner curve: endpoints pulled in by the endpoint thickness, controls by `controlInset` —
  // from the arch as drawn, so a reduced arch keeps the stroke's full weight.
  const innerHeight1 = arch1 - controlInset;
  const innerHeight2 = sCurve ? arch2 + controlInset : arch2 - controlInset;
  const icp1x =
    frame.b1x + innerHeight1 * frame.ox + (bezierOffsets?.cp1Dx ?? 0) * staffLineSpacing;
  const icp2x =
    frame.b2x + innerHeight2 * frame.ox + (bezierOffsets?.cp2Dx ?? 0) * staffLineSpacing;
  const icp1y =
    frame.b1y + innerHeight1 * frame.oy + (bezierOffsets?.cp1Dy ?? 0) * staffLineSpacing;
  const icp2y =
    frame.b2y + innerHeight2 * frame.oy + (bezierOffsets?.cp2Dy ?? 0) * staffLineSpacing;
  const ix1 = x1 - endThickness * frame.ox;
  const ix2 = x2 - (sCurve ? -1 : 1) * endThickness * frame.ox;
  const iy1 = y1 - endThickness * frame.oy;
  const iy2 = y2 - (sCurve ? -1 : 1) * endThickness * frame.oy;

  ctx.beginPath();
  // Start point
  ctx.moveTo(x1, y1);

  // Outer curve to end
  ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x2, y2);

  // Across the blunt tip, then the inner curve back to the start.
  ctx.lineTo(ix2, iy2);
  ctx.bezierCurveTo(icp2x, icp2y, icp1x, icp1y, ix1, iy1);

  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Points along the curve `drawCurve` draws with the same arguments, for hit-testing it.
 *
 * The outer edge only: the curve is a fraction of a space thick, far less than any click
 * tolerance, so the second edge would add nothing.
 */
export function curvePath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  direction: 'up' | 'down',
  staffLineSpacing: number,
  baseCurvature: number = 0.8,
  samples: number = 16,
  sCurve?: boolean,
  bezierOffsets?: SlurControlOffsets,
): { x: number; y: number }[] {
  const {
    x1: sx1,
    y1: sy1,
    cp1x,
    cp1y,
    cp2x,
    cp2y,
    x2: sx2,
    y2: sy2,
  } = curveControlPoints(
    x1,
    y1,
    x2,
    y2,
    direction,
    staffLineSpacing,
    baseCurvature,
    sCurve,
    bezierOffsets,
  );

  const points: { x: number; y: number }[] = [];

  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const u = 1 - t;
    points.push({
      x: u * u * u * sx1 + 3 * u * u * t * cp1x + 3 * u * t * t * cp2x + t * t * t * sx2,
      y: u * u * u * sy1 + 3 * u * u * t * cp1y + 3 * u * t * t * cp2y + t * t * t * sy2,
    });
  }

  return points;
}
