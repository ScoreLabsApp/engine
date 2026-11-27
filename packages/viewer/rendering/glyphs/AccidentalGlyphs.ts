import { Accidental, AccidentalDisplay } from '../../models/types';
import { isMusicFontReady } from '../musicFont';
import { SMUFL, drawSmuflGlyph, smuflAdvanceSpaces, smuflInkBox } from './smufl';

/** The music font's sign for an accidental. */
export function accidentalGlyph(accidental: Accidental): string | undefined {
  switch (accidental) {
    case Accidental.Sharp:
      return SMUFL.accidentalSharp;
    case Accidental.Flat:
      return SMUFL.accidentalFlat;
    case Accidental.Natural:
      return SMUFL.accidentalNatural;
    case Accidental.DoubleSharp:
      return SMUFL.accidentalDoubleSharp;
    case Accidental.DoubleFlat:
      return SMUFL.accidentalDoubleFlat;
    case Accidental.TripleSharp:
      return SMUFL.accidentalTripleSharp;
    case Accidental.TripleFlat:
      return SMUFL.accidentalTripleFlat;
    case Accidental.QuarterSharp:
      return SMUFL.accidentalQuarterToneSharp;
    case Accidental.QuarterFlat:
      return SMUFL.accidentalQuarterToneFlat;
    case Accidental.ThreeQuartersSharp:
      return SMUFL.accidentalThreeQuarterTonesSharp;
    case Accidental.ThreeQuartersFlat:
      return SMUFL.accidentalThreeQuarterTonesFlat;
    default:
      return undefined;
  }
}

/** How wide the sign is drawn, in staff spaces — the font's own advance where it is in use. */
/**
 * How far an accidental's ink reaches above and below the note it alters, in staff spaces.
 *
 * A SMuFL accidental is drawn from the staff position it alters, so its ink box is already
 * measured from there. The sign is much taller than the notehead beside it — a sharp reaches
 * nearly a space and a half each way against the head's half — which is what anything set
 * under the staff has to clear.
 */
export function accidentalInkSpaces(accidental: Accidental): { top: number; bottom: number } {
  const glyph = accidentalGlyph(accidental);

  if (glyph && isMusicFontReady()) {
    const ink = smuflInkBox(glyph);
    if (ink.bottom > ink.top) return { top: ink.top, bottom: ink.bottom };
  }

  // The hand-drawn signs, before the font is loaded: a flat sits almost wholly above the note
  // it alters, the rest straddle it.
  const flat =
    accidental === Accidental.Flat ||
    accidental === Accidental.DoubleFlat ||
    accidental === Accidental.TripleFlat;
  return flat ? { top: -1.9, bottom: 0.5 } : { top: -1.5, bottom: 1.5 };
}

export function accidentalAdvanceSpaces(accidental: Accidental): number | undefined {
  // Before the font is loaded there is no advance to read — a codepoint measured in a fallback
  // font is a tofu box — and the caller's own fallback step is the right answer.
  if (!isMusicFontReady()) return undefined;
  const glyph = accidentalGlyph(accidental);
  return glyph ? smuflAdvanceSpaces(glyph) : undefined;
}

/**
 * The outline of a flat, in the 10-units-per-staff-space frame the signs are drawn in.
 *
 * Traced rather than filled so that the reversed flat of the quarter-tone signs can be the
 * very same shape under a mirrored transform, instead of a second hand-copied outline that
 * would drift from this one the first time either was touched.
 */
function traceFlat(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(1.2, -4.35);
  ctx.quadraticCurveTo(2.75, -5.7, 4.75, -5.85);
  ctx.quadraticCurveTo(6, -5.85, 6.95, -4.85);
  ctx.quadraticCurveTo(7.9, -3.9, 7.9, -2.5);
  ctx.quadraticCurveTo(7.75, -0.7, 6.5, 0.65);
  ctx.lineTo(3.9, 3);
  ctx.lineTo(0, 6.8);
  ctx.lineTo(0, -20);
  ctx.lineTo(1.2, -20);
  ctx.lineTo(1.2, -4.35);

  ctx.moveTo(3.4, -4.3);
  ctx.quadraticCurveTo(2.65, -4.35, 1.95, -3.7);
  ctx.quadraticCurveTo(1.25, -3, 1.2, -2.55);
  ctx.lineTo(1.2, 4.2);
  ctx.lineTo(3.55, 1.25);
  ctx.quadraticCurveTo(4.85, -0.45, 4.95, -2.15);
  ctx.quadraticCurveTo(4.8, -4.05, 3.4, -4.3);
}

/**
 * A sharp with an arbitrary number of uprights, centred on the origin.
 *
 * The ordinary sharp keeps its own hand-tuned outline; this draws only the quarter-tone signs,
 * which need one upright or three. Both crossbars slant up to the right and span the full
 * width of the figure whatever the uprights do, which is what makes a one-upright sharp read
 * as a sharp with something taken away.
 */
function traceSharpFigure(ctx: CanvasRenderingContext2D, uprights: number[]): void {
  const HALF_WIDTH = 4.5;
  const BAR_THICKNESS = 4.05;
  const BAR_SLANT = 2.25;
  const UPRIGHT_HALF = 0.625;
  const UPRIGHT_TOP = -14.5;
  const UPRIGHT_BOTTOM = 14.5;

  ctx.beginPath();

  for (const cx of uprights) {
    ctx.rect(cx - UPRIGHT_HALF, UPRIGHT_TOP, UPRIGHT_HALF * 2, UPRIGHT_BOTTOM - UPRIGHT_TOP);
  }

  // The two crossbars, at the same heights as the ordinary sharp's.
  for (const centre of [-3.85, 2.6]) {
    ctx.moveTo(-HALF_WIDTH, centre + BAR_SLANT / 2);
    ctx.lineTo(HALF_WIDTH, centre - BAR_SLANT / 2);
    ctx.lineTo(HALF_WIDTH, centre - BAR_SLANT / 2 + BAR_THICKNESS);
    ctx.lineTo(-HALF_WIDTH, centre + BAR_SLANT / 2 + BAR_THICKNESS);
    ctx.closePath();
  }

  ctx.fill();
}

/**
 * Draw an accidental
 */
export function drawAccidental(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  accidental: Accidental,
  staffLineSpacing: number,
  color: string = '#000',
  display?: AccidentalDisplay,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;

  const ls = staffLineSpacing;

  // The engraved sign, centred on the anchor by its own advance. A SMuFL accidental's baseline
  // is the staff position it alters, so `y` needs no adjustment.
  const fontGlyph = isMusicFontReady() ? accidentalGlyph(accidental) : undefined;

  if (fontGlyph) {
    const halfWidth = (smuflAdvanceSpaces(fontGlyph) / 2) * ls;

    drawSmuflGlyph(ctx, fontGlyph, x - halfWidth, y, ls, { color });
    drawEnclosure(ctx, x, y, ls, halfWidth, color, display);
    ctx.restore();
    return;
  }

  switch (accidental) {
    case Accidental.Sharp: {
      ctx.save();
      ctx.translate(x, y);
      const s = ls / 10;
      ctx.scale(s, s);
      ctx.translate(-4.5, 0);

      ctx.beginPath();
      ctx.moveTo(3.2, -14.05);
      ctx.lineTo(3.2, -6.55);
      ctx.lineTo(5.85, -7.25);
      ctx.lineTo(5.85, -15);
      ctx.lineTo(7.1, -15);
      ctx.lineTo(7.1, -7.5);
      ctx.lineTo(9, -8);
      ctx.lineTo(9, -3.95);
      ctx.lineTo(7.1, -3.5);
      ctx.lineTo(7.1, 2.25);
      ctx.lineTo(9, 1.75);
      ctx.lineTo(9, 5.9);
      ctx.lineTo(7.1, 6.4);
      ctx.lineTo(7.1, 13.8);
      ctx.lineTo(5.85, 13.8);
      ctx.lineTo(5.85, 6.7);
      ctx.lineTo(3.2, 7.35);
      ctx.lineTo(3.2, 15.1);
      ctx.lineTo(1.95, 15.1);
      ctx.lineTo(1.95, 7.65);
      ctx.lineTo(0, 8.1);
      ctx.lineTo(0, 4);
      ctx.lineTo(1.95, 3.5);
      ctx.lineTo(1.95, -2.2);
      ctx.lineTo(0, -1.7);
      ctx.lineTo(0, -5.75);
      ctx.lineTo(1.95, -6.25);
      ctx.lineTo(1.95, -14.05);
      ctx.lineTo(3.2, -14.05);

      ctx.moveTo(3.2, -2.5);
      ctx.lineTo(3.2, 3.2);
      ctx.lineTo(5.85, 2.5);
      ctx.lineTo(5.85, -3.2);
      ctx.lineTo(3.2, -2.5);

      ctx.fill('evenodd');
      ctx.restore();
      break;
    }

    case Accidental.Flat: {
      ctx.save();
      ctx.translate(x, y);
      const sf = ls / 10;
      ctx.scale(sf, sf);
      ctx.translate(-4, 0);

      traceFlat(ctx);

      ctx.fill('evenodd');
      ctx.restore();
      break;
    }

    // The quarter-tone signs. They are built from the same two figures as the whole-tone ones —
    // the flat reversed, the sharp with one upright or three — because that is what they are:
    // Stein's notation deliberately reads as a modified sharp or flat rather than a new symbol.
    case Accidental.QuarterFlat:
    case Accidental.ThreeQuartersFlat: {
      ctx.save();
      ctx.translate(x, y);
      const sf = ls / 10;
      ctx.scale(sf, sf);

      // A reversed flat, mirrored about its own stem so the bowl opens to the left. The
      // three-quarter sign is that reversed flat followed by an ordinary one.
      const pair = accidental === Accidental.ThreeQuartersFlat;

      ctx.save();
      ctx.translate(pair ? -3.6 : 0, 0);
      ctx.save();
      ctx.scale(-1, 1);
      ctx.translate(-4, 0);
      ctx.beginPath();
      traceFlat(ctx);
      ctx.fill('evenodd');
      ctx.restore();

      if (pair) {
        ctx.translate(3.6, 0);
        ctx.save();
        ctx.translate(-4, 0);
        ctx.beginPath();
        traceFlat(ctx);
        ctx.fill('evenodd');
        ctx.restore();
      }
      ctx.restore();
      ctx.restore();
      break;
    }

    case Accidental.QuarterSharp:
    case Accidental.ThreeQuartersSharp: {
      ctx.save();
      ctx.translate(x, y);
      const ss = ls / 10;
      ctx.scale(ss, ss);

      // One upright for the half sharp, three for the three-quarter one, evenly spaced about
      // the centre, with the pair of crossbars the sharp always carries.
      traceSharpFigure(ctx, accidental === Accidental.QuarterSharp ? [0] : [-2.65, 0, 2.65]);

      ctx.restore();
      break;
    }

    case Accidental.Natural: {
      ctx.save();
      ctx.translate(x, y);
      const nScale = ls / 10;
      ctx.scale(nScale, nScale);
      ctx.translate(-3.5, 0);

      ctx.beginPath();
      ctx.moveTo(7, -7.4);
      ctx.lineTo(7, 13.9);
      ctx.lineTo(5.75, 13.9);
      ctx.lineTo(5.75, 5.65);
      ctx.lineTo(0, 7.1);
      ctx.lineTo(0, -14.2);
      ctx.lineTo(1.25, -14.2);
      ctx.lineTo(1.25, -5.95);
      ctx.lineTo(7, -7.4);

      ctx.moveTo(1.25, -2.1);
      ctx.lineTo(1.25, 3);
      ctx.lineTo(5.75, 1.8);
      ctx.lineTo(5.75, -3.25);
      ctx.lineTo(1.25, -2.1);

      ctx.fill('evenodd');
      ctx.restore();
      break;
    }

    case Accidental.DoubleSharp: {
      ctx.save();
      ctx.translate(x, y);
      const dsScale = ls / 10;
      ctx.scale(dsScale, dsScale);
      ctx.translate(-5.35, 0);

      ctx.beginPath();
      ctx.moveTo(3.9, -2.6);
      ctx.quadraticCurveTo(3.9, -2.3, 4.25, -1.7);
      ctx.quadraticCurveTo(4.55, -1.15, 5.35, -1.1);
      ctx.quadraticCurveTo(6.7, -1.35, 6.8, -2.65);
      ctx.lineTo(7.1, -5);
      ctx.lineTo(10.7, -5);
      ctx.lineTo(10.7, -1.55);
      ctx.lineTo(8.4, -1.1);
      ctx.quadraticCurveTo(7.2, -0.95, 7, 0.35);
      ctx.quadraticCurveTo(7.2, 1.7, 8.5, 1.75);
      ctx.lineTo(10.7, 2.1);
      ctx.lineTo(10.7, 5.6);
      ctx.lineTo(7.1, 5.6);
      ctx.lineTo(6.8, 3.1);
      ctx.quadraticCurveTo(6.6, 1.8, 5.35, 1.7);
      ctx.quadraticCurveTo(4.6, 1.8, 4.3, 2.3);
      ctx.lineTo(3.95, 3.15);
      ctx.lineTo(3.5, 5.6);
      ctx.lineTo(0, 5.6);
      ctx.lineTo(0, 2.1);
      ctx.lineTo(2.25, 1.65);
      ctx.quadraticCurveTo(3.6, 1.5, 3.7, 0.2);
      ctx.quadraticCurveTo(3.65, -0.55, 3.1, -0.9);
      ctx.lineTo(2.25, -1.25);
      ctx.lineTo(0, -1.55);
      ctx.lineTo(0, -5);
      ctx.lineTo(3.5, -5);
      ctx.lineTo(3.9, -2.6);

      ctx.fill();
      ctx.restore();
      break;
    }

    case Accidental.DoubleFlat: {
      ctx.save();
      ctx.translate(x, y);
      const dfScale = ls / 12;
      ctx.scale(dfScale, dfScale);
      ctx.translate(-4, 0);

      ctx.beginPath();
      ctx.moveTo(7.95, -20);
      ctx.lineTo(7.95, -4.3);
      ctx.quadraticCurveTo(9.5, -5.65, 11.5, -5.8);
      ctx.quadraticCurveTo(12.75, -5.8, 13.7, -4.8);
      ctx.quadraticCurveTo(14.65, -3.85, 14.7, -2.45);
      ctx.quadraticCurveTo(14.55, -0.65, 13.3, 0.7);
      ctx.quadraticCurveTo(12.05, 2.05, 10.7, 3.05);
      ctx.quadraticCurveTo(8.55, 4.85, 6.7, 6.8);
      ctx.lineTo(6.7, 0.4);
      ctx.lineTo(3.95, 3.05);
      ctx.lineTo(0, 6.8);
      ctx.lineTo(0, -20);
      ctx.lineTo(1.25, -20);
      ctx.lineTo(1.25, -4.3);
      ctx.quadraticCurveTo(2.75, -5.65, 4.75, -5.8);
      ctx.quadraticCurveTo(5.85, -5.8, 6.7, -5);
      ctx.lineTo(6.7, -20);
      ctx.lineTo(7.95, -20);

      ctx.moveTo(3.4, -4.25);
      ctx.quadraticCurveTo(2.7, -4.3, 2, -3.65);
      ctx.quadraticCurveTo(1.3, -2.95, 1.25, -2.5);
      ctx.lineTo(1.25, 4.2);
      ctx.lineTo(3.6, 1.3);
      ctx.quadraticCurveTo(4.85, -0.4, 4.95, -2.1);
      ctx.quadraticCurveTo(4.8, -4, 3.4, -4.25);

      ctx.moveTo(7.95, -2.5);
      ctx.lineTo(7.95, 4.2);
      ctx.lineTo(10.35, 1.3);
      ctx.quadraticCurveTo(11.6, -0.4, 11.7, -2.1);
      ctx.quadraticCurveTo(11.6, -4, 10.15, -4.25);
      ctx.quadraticCurveTo(9.45, -4.3, 8.75, -3.65);
      ctx.lineTo(7.95, -2.5);

      ctx.fill('evenodd');
      ctx.restore();
      break;
    }

    case Accidental.TripleSharp: {
      drawAccidental(ctx, x - 0.45 * ls, y, Accidental.DoubleSharp, ls, color);
      drawAccidental(ctx, x + 0.45 * ls, y, Accidental.Sharp, ls, color);
      break;
    }

    case Accidental.TripleFlat: {
      drawAccidental(ctx, x - 0.5 * ls, y, Accidental.DoubleFlat, ls, color);
      drawAccidental(ctx, x + 0.5 * ls, y, Accidental.Flat, ls, color);
      break;
    }
  }

  if (display?.cautionary || display?.parenthesized || display?.bracketed) {
    const ls = staffLineSpacing;
    const isBracketed = display.bracketed && !display.parenthesized && !display.cautionary;
    const enclosureLeft = isBracketed ? '[' : '(';
    const enclosureRight = isBracketed ? ']' : ')';
    const isTriple = accidental === Accidental.TripleSharp || accidental === Accidental.TripleFlat;
    const wide =
      isTriple ||
      accidental === Accidental.DoubleSharp ||
      accidental === Accidental.DoubleFlat ||
      accidental === Accidental.ThreeQuartersFlat ||
      accidental === Accidental.ThreeQuartersSharp;
    const enclosureHalfWidth = isTriple ? ls * 1.35 : wide ? ls * 1.05 : ls * 0.8;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.font = `${ls * 2.1}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(enclosureLeft, x - enclosureHalfWidth, y);
    ctx.fillText(enclosureRight, x + enclosureHalfWidth, y);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * The parentheses or brackets around a cautionary accidental.
 *
 * The font cuts these for the job — tall enough to clear a sharp, and weighted to match it —
 * where the hand-drawn version borrows a serif face's `(` and `)`, which are neither. They sit
 * just outside the sign's own advance rather than at a fixed distance, so a double flat gets
 * the room it needs and a natural does not get a gap.
 */
function drawEnclosure(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  staffLineSpacing: number,
  halfWidth: number,
  color: string,
  display?: AccidentalDisplay,
): void {
  if (!display?.cautionary && !display?.parenthesized && !display?.bracketed) return;

  const bracketed = display.bracketed && !display.parenthesized && !display.cautionary;
  const left = bracketed ? SMUFL.accidentalBracketLeft : SMUFL.accidentalParensLeft;
  const right = bracketed ? SMUFL.accidentalBracketRight : SMUFL.accidentalParensRight;
  const gap = staffLineSpacing * 0.1;

  drawSmuflGlyph(
    ctx,
    left,
    x - halfWidth - gap - smuflAdvanceSpaces(left) * staffLineSpacing,
    y,
    staffLineSpacing,
    { color },
  );
  drawSmuflGlyph(ctx, right, x + halfWidth + gap, y, staffLineSpacing, { color });
}
