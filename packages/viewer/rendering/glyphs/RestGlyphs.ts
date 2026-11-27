import { Duration } from '../../models/types';
import { isMusicFontReady } from '../musicFont';
import { GlyphExtents } from './NoteGlyphs';
import {
  SMUFL,
  drawSmuflGlyph,
  drawSmuflGlyphCentred,
  smuflAdvanceSpaces,
  smuflInkBox,
} from './smufl';

/**
 * The music font's rest for a duration.
 *
 * SMuFL draws every rest with its origin on the staff line it belongs to, which is the same
 * anchor `drawRest` has always been given — so the glyph lands where the hand-drawn one did
 * without any offset of its own.
 */
function restGlyph(duration: Duration): string {
  switch (duration) {
    case Duration.Longa:
      return SMUFL.restLonga;
    case Duration.Breve:
      return SMUFL.restDoubleWhole;
    case Duration.Whole:
      return SMUFL.restWhole;
    case Duration.Half:
      return SMUFL.restHalf;
    case Duration.Quarter:
      return SMUFL.restQuarter;
    case Duration.Eighth:
      return SMUFL.rest8th;
    case Duration.Sixteenth:
      return SMUFL.rest16th;
    case Duration.ThirtySecond:
      return SMUFL.rest32nd;
    case Duration.SixtyFourth:
      return SMUFL.rest64th;
    case Duration.OneHundredTwentyEighth:
      return SMUFL.rest128th;
    case Duration.TwoHundredFiftySixth:
      return SMUFL.rest256th;
    default:
      return SMUFL.restQuarter;
  }
}

/** Where the glyph is drawn from, so that its ink is centred on the anchor as before. */
function restOriginOffset(duration: Duration, staffLineSpacing: number): number {
  return (smuflAdvanceSpaces(restGlyph(duration)) / 2) * staffLineSpacing;
}

/**
 * The bounding box of each rest, in staff spaces from the middle-line anchor `drawRest` is
 * given. Read off the same path data the shapes below are drawn from — control points
 * included, so a curve's true extent is never under-reported.
 *
 * A rest has no noteheads and no stem, so before this existed it registered a zero-height box
 * with the collision engine and anything at all could be stacked on top of it. A fermata over
 * a rest is the case that shows it.
 */
const REST_EXTENTS: Partial<Record<Duration, GlyphExtents>> = {
  [Duration.Longa]: { left: -0.6, right: 0.6, top: 0, bottom: 2.0 },
  [Duration.Breve]: { left: -0.6, right: 0.6, top: 0, bottom: 1.0 },
  [Duration.Whole]: { left: -0.6, right: 0.6, top: 0, bottom: 0.5 },
  [Duration.Half]: { left: -0.6, right: 0.6, top: -0.5, bottom: 0 },
  [Duration.Quarter]: { left: -0.5, right: 0.54, top: -1.5, bottom: 1.54 },
  [Duration.Eighth]: { left: -0.5, right: 0.54, top: -1.02, bottom: 0.85 },
  [Duration.Sixteenth]: { left: -0.6, right: 0.73, top: -1.02, bottom: 1.84 },
  [Duration.ThirtySecond]: { left: -0.7, right: 0.91, top: -2.02, bottom: 1.85 },
  [Duration.SixtyFourth]: { left: -0.7, right: 1.19, top: -2.02, bottom: 2.85 },
  [Duration.OneHundredTwentyEighth]: { left: -0.8, right: 1.35, top: -3.02, bottom: 2.85 },
  [Duration.TwoHundredFiftySixth]: { left: -1.16, right: 1.25, top: -3.02, bottom: 3.8 },
};

/** How much paper a rest covers, measured from the anchor it is drawn at. */
export function restExtents(duration: Duration, staffLineSpacing: number): GlyphExtents {
  // The font's rests are not the hand-drawn ones re-cut: a quaver rest sits lower against the
  // line, and the longer tails reach further down. Measuring what is drawn is the only way the
  // box and the ink can be guaranteed to agree.
  if (isMusicFontReady()) {
    const ink = smuflInkBox(restGlyph(duration));
    const offset = restOriginOffset(duration, staffLineSpacing);

    return {
      left: ink.left * staffLineSpacing - offset,
      right: ink.right * staffLineSpacing - offset,
      top: ink.top * staffLineSpacing,
      bottom: ink.bottom * staffLineSpacing,
    };
  }

  const e = REST_EXTENTS[duration] ?? REST_EXTENTS[Duration.Quarter]!;

  return {
    left: e.left * staffLineSpacing,
    right: e.right * staffLineSpacing,
    top: e.top * staffLineSpacing,
    bottom: e.bottom * staffLineSpacing,
  };
}

/**
 * Draw a rest symbol
 */
export function drawRest(
  ctx: CanvasRenderingContext2D,
  x: number,
  /** The staff line the rest is drawn on — for a semibreve, the line it hangs under. */
  y: number,
  duration: Duration,
  staffLineSpacing: number,
  color: string = '#000',
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = staffLineSpacing * 0.16;

  const ls = staffLineSpacing;

  // The engraved rest, centred on the anchor by its own advance. `y` is the staff line the rest
  // is drawn on, which is exactly what a SMuFL rest's baseline means, so nothing is offset.
  if (isMusicFontReady()) {
    const glyph = restGlyph(duration);

    drawSmuflGlyph(ctx, glyph, x - restOriginOffset(duration, ls), y, ls, { color });
    ctx.restore();
    return;
  }

  switch (duration) {
    case Duration.Longa:
      // Rectangle filling two spaces hanging from y (Behind Bars p. 14)
      ctx.fillRect(x - ls * 0.5, y, ls * 1.0, ls * 2.0);
      break;

    case Duration.Breve:
      // Rectangle filling the space hanging from y
      ctx.fillRect(x - ls * 0.5, y, ls * 1.0, ls);
      break;

    case Duration.Whole:
      // Rectangle hanging from y
      ctx.fillRect(x - ls * 0.6, y, ls * 1.2, ls * 0.5);
      break;

    case Duration.Half:
      // Rectangle sitting on y
      ctx.fillRect(x - ls * 0.6, y - ls * 0.5, ls * 1.2, ls * 0.5);
      break;

    case Duration.Quarter: {
      ctx.save();
      ctx.translate(x, y);
      const qScale = ls / 10;
      ctx.scale(qScale, qScale);
      ctx.translate(-5, 0);

      ctx.beginPath();
      ctx.moveTo(10.4, -7.2);
      ctx.quadraticCurveTo(6.65, -3.15, 6.3, 0.2);
      ctx.quadraticCurveTo(6.35, 2.3, 7.6, 4.2);
      ctx.lineTo(10.2, 7.65);
      ctx.lineTo(9.6, 8.45);
      ctx.quadraticCurveTo(8.15, 7.65, 6.8, 7.55);
      ctx.quadraticCurveTo(5.5, 7.5, 4.65, 8.75);
      ctx.quadraticCurveTo(3.6, 10.6, 4.4, 12.2);
      ctx.quadraticCurveTo(5.15, 13.8, 6.1, 14.55);
      ctx.lineTo(5.55, 15.35);
      ctx.lineTo(1.95, 12.2);
      ctx.quadraticCurveTo(0.25, 10.45, 0, 8.1);
      ctx.quadraticCurveTo(0.35, 4.7, 3.85, 4.65);
      ctx.quadraticCurveTo(5.2, 4.65, 6.95, 5.6);
      ctx.lineTo(6.95, 5.5);
      ctx.lineTo(0.65, -2.7);
      ctx.quadraticCurveTo(2.4, -4.2, 3.6, -6.25);
      ctx.quadraticCurveTo(4.8, -8.3, 4.6, -10.65);
      ctx.quadraticCurveTo(4, -13.05, 2.25, -15);
      ctx.lineTo(3.95, -15);
      ctx.lineTo(10.4, -7.2);

      ctx.fill();
      ctx.restore();
      break;
    }

    case Duration.Eighth: {
      ctx.save();
      ctx.translate(x, y);
      const eScale = ls / 10;
      ctx.scale(eScale, eScale);
      ctx.translate(-5, 0);

      ctx.beginPath();
      ctx.moveTo(5.35, -6.25);
      ctx.lineTo(5.25, -5.8);
      ctx.quadraticCurveTo(5.55, -5.15, 6.25, -5.5);
      ctx.quadraticCurveTo(8.65, -6.6, 9.75, -8.9);
      ctx.lineTo(10.4, -8.9);
      ctx.lineTo(5.65, 8.5);
      ctx.lineTo(4.25, 8.5);
      ctx.lineTo(8.1, -5.15);
      ctx.quadraticCurveTo(6.05, -3.85, 3.75, -3.65);
      ctx.quadraticCurveTo(2.25, -3.7, 1.15, -4.6);
      ctx.quadraticCurveTo(0.1, -5.5, 0, -6.95);
      ctx.quadraticCurveTo(0.05, -9.35, 2.45, -9.95);
      ctx.quadraticCurveTo(3.7, -10.15, 4.6, -9.35);
      ctx.quadraticCurveTo(5.5, -8.55, 5.55, -7.25);
      ctx.lineTo(5.35, -6.25);

      ctx.fill();
      ctx.restore();
      break;
    }

    case Duration.Sixteenth: {
      ctx.save();
      ctx.translate(x, y);
      const sScale = ls / 10;
      ctx.scale(sScale, sScale);
      ctx.translate(-6, 0);

      ctx.beginPath();
      ctx.moveTo(3.85, -4.55);
      ctx.quadraticCurveTo(2.75, -5.45, 2.7, -6.9);
      ctx.quadraticCurveTo(2.7, -9.3, 5.15, -9.95);
      ctx.quadraticCurveTo(6.35, -10.15, 7.25, -9.3);
      ctx.quadraticCurveTo(8.15, -8.5, 8.2, -7.2);
      ctx.lineTo(8, -6.15);
      ctx.lineTo(7.9, -5.7);
      ctx.quadraticCurveTo(8.2, -5.1, 8.9, -5.45);
      ctx.quadraticCurveTo(11.25, -6.5, 12.55, -8.85);
      ctx.lineTo(13.3, -8.85);
      ctx.lineTo(5.7, 18.4);
      ctx.lineTo(4.3, 18.4);
      ctx.lineTo(8.1, 4.75);
      ctx.quadraticCurveTo(6.1, 6.05, 3.8, 6.25);
      ctx.quadraticCurveTo(2.3, 6.2, 1.2, 5.3);
      ctx.quadraticCurveTo(0.1, 4.4, 0, 2.95);
      ctx.quadraticCurveTo(0.15, 0.15, 2.95, -0.15);
      ctx.quadraticCurveTo(4.2, -0.1, 4.9, 0.8);
      ctx.quadraticCurveTo(5.65, 1.7, 5.6, 2.9);
      ctx.lineTo(5.3, 4.25);
      ctx.quadraticCurveTo(5.45, 4.55, 5.8, 4.5);
      ctx.quadraticCurveTo(6.5, 4.5, 7.35, 3.85);
      ctx.lineTo(8.65, 2.8);
      ctx.lineTo(10.75, -5.1);
      ctx.quadraticCurveTo(8.7, -3.8, 6.4, -3.6);
      ctx.quadraticCurveTo(5, -3.65, 3.85, -4.55);

      ctx.fill();
      ctx.restore();
      break;
    }

    case Duration.ThirtySecond: {
      ctx.save();
      ctx.translate(x, y);
      const scale = ls / 10;
      ctx.scale(scale, scale);
      ctx.translate(-7, 0);

      ctx.beginPath();
      ctx.moveTo(10.9, -16.2);
      ctx.lineTo(10.75, -15.75);
      ctx.quadraticCurveTo(11.05, -15.1, 11.75, -15.45);
      ctx.quadraticCurveTo(14.1, -16.55, 15.4, -18.85);
      ctx.lineTo(16.1, -18.85);
      ctx.lineTo(5.75, 18.5);
      ctx.lineTo(4.35, 18.5);
      ctx.lineTo(8.15, 4.85);
      ctx.quadraticCurveTo(6.1, 6.15, 3.8, 6.35);
      ctx.quadraticCurveTo(2.3, 6.3, 1.2, 5.4);
      ctx.quadraticCurveTo(0.1, 4.5, 0, 3.05);
      ctx.quadraticCurveTo(0.15, 0.25, 2.95, -0.05);
      ctx.quadraticCurveTo(5.45, 0.3, 5.6, 2.8);
      ctx.lineTo(5.3, 4.35);
      ctx.quadraticCurveTo(5.45, 4.65, 5.8, 4.6);
      ctx.quadraticCurveTo(6.55, 4.6, 7.4, 3.95);
      ctx.lineTo(8.75, 2.75);
      ctx.lineTo(10.8, -5.1);
      ctx.quadraticCurveTo(8.75, -3.8, 6.45, -3.6);
      ctx.quadraticCurveTo(5, -3.65, 3.85, -4.55);
      ctx.quadraticCurveTo(2.75, -5.45, 2.7, -6.85);
      ctx.quadraticCurveTo(2.8, -9.65, 5.65, -9.95);
      ctx.quadraticCurveTo(6.85, -9.85, 7.6, -8.95);
      ctx.quadraticCurveTo(8.3, -8.05, 8.25, -6.9);
      ctx.lineTo(7.95, -5.6);
      ctx.quadraticCurveTo(8.1, -5.3, 8.45, -5.35);
      ctx.quadraticCurveTo(9.2, -5.3, 10.05, -6);
      ctx.lineTo(11.4, -7.35);
      ctx.lineTo(13.6, -15.1);
      ctx.quadraticCurveTo(11.55, -13.8, 9.25, -13.6);
      ctx.quadraticCurveTo(7.8, -13.65, 6.65, -14.55);
      ctx.quadraticCurveTo(5.55, -15.45, 5.5, -16.9);
      ctx.quadraticCurveTo(5.55, -19.3, 7.95, -19.95);
      ctx.quadraticCurveTo(9.2, -20.15, 10.1, -19.3);
      ctx.quadraticCurveTo(11.05, -18.5, 11.05, -17.2);
      ctx.quadraticCurveTo(11.15, -16.65, 10.9, -16.2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case Duration.SixtyFourth: {
      ctx.save();
      ctx.translate(x, y);
      const scale = ls / 10;
      ctx.scale(scale, scale);
      ctx.translate(-7, 0);

      ctx.beginPath();
      ctx.moveTo(12.1, -13.6);
      ctx.quadraticCurveTo(10.65, -13.65, 9.5, -14.55);
      ctx.quadraticCurveTo(8.4, -15.45, 8.35, -16.9);
      ctx.quadraticCurveTo(8.4, -19.3, 10.8, -19.95);
      ctx.quadraticCurveTo(12.1, -20.15, 13, -19.3);
      ctx.quadraticCurveTo(13.9, -18.5, 13.95, -17.2);
      ctx.lineTo(13.75, -16.2);
      ctx.lineTo(13.6, -15.75);
      ctx.quadraticCurveTo(13.9, -15.1, 14.6, -15.45);
      ctx.quadraticCurveTo(17, -16.55, 18.2, -18.85);
      ctx.lineTo(18.9, -18.85);
      ctx.lineTo(5.75, 28.5);
      ctx.lineTo(4.35, 28.5);
      ctx.lineTo(8.1, 14.9);
      ctx.quadraticCurveTo(6.1, 16.2, 3.8, 16.4);
      ctx.quadraticCurveTo(2.3, 16.35, 1.2, 15.45);
      ctx.quadraticCurveTo(0.1, 14.55, 0, 13.1);
      ctx.quadraticCurveTo(0.15, 10.3, 2.95, 10);
      ctx.quadraticCurveTo(5.45, 10.35, 5.6, 12.85);
      ctx.lineTo(5.3, 14.4);
      ctx.quadraticCurveTo(5.45, 14.7, 5.8, 14.65);
      ctx.quadraticCurveTo(6.5, 14.65, 7.35, 14);
      ctx.lineTo(8.7, 12.8);
      ctx.lineTo(10.85, 4.9);
      ctx.quadraticCurveTo(8.8, 6.2, 6.45, 6.4);
      ctx.quadraticCurveTo(5, 6.35, 3.85, 5.45);
      ctx.quadraticCurveTo(2.75, 4.55, 2.7, 3.15);
      ctx.quadraticCurveTo(2.8, 0.35, 5.65, 0.05);
      ctx.quadraticCurveTo(6.85, 0.15, 7.6, 1.05);
      ctx.quadraticCurveTo(8.35, 1.95, 8.3, 3.1);
      ctx.lineTo(8, 4.4);
      ctx.quadraticCurveTo(8.15, 4.7, 8.5, 4.65);
      ctx.quadraticCurveTo(9.25, 4.7, 10.1, 4);
      ctx.lineTo(11.45, 2.65);
      ctx.lineTo(13.65, -5.1);
      ctx.quadraticCurveTo(11.6, -3.8, 9.3, -3.6);
      ctx.quadraticCurveTo(7.8, -3.65, 6.65, -4.55);
      ctx.quadraticCurveTo(5.55, -5.45, 5.5, -6.9);
      ctx.quadraticCurveTo(5.55, -9.3, 8, -9.95);
      ctx.quadraticCurveTo(9.25, -10.1, 10.15, -9.3);
      ctx.quadraticCurveTo(11.1, -8.45, 11.1, -7.2);
      ctx.lineTo(10.95, -6.15);
      ctx.lineTo(10.8, -5.75);
      ctx.quadraticCurveTo(11.1, -5.1, 11.8, -5.45);
      ctx.quadraticCurveTo(13.15, -5.9, 14.25, -7.25);
      ctx.lineTo(16.45, -15.1);
      ctx.quadraticCurveTo(14.45, -13.8, 12.1, -13.6);
      ctx.fill();
      ctx.restore();
      break;
    }

    case Duration.OneHundredTwentyEighth: {
      ctx.save();
      ctx.translate(x, y);
      const scale = ls / 10;
      ctx.scale(scale, scale);
      ctx.translate(-8, 0);

      ctx.beginPath();
      ctx.moveTo(21.5, -28.85);
      ctx.lineTo(5.75, 28.5);
      ctx.lineTo(4.35, 28.5);
      ctx.lineTo(8.05, 14.85);
      ctx.quadraticCurveTo(6.1, 16.15, 3.8, 16.35);
      ctx.quadraticCurveTo(2.3, 16.3, 1.2, 15.4);
      ctx.quadraticCurveTo(0.1, 14.5, 0, 13.05);
      ctx.quadraticCurveTo(0.15, 10.25, 2.95, 9.95);
      ctx.quadraticCurveTo(5.45, 10.3, 5.6, 12.8);
      ctx.lineTo(5.3, 14.35);
      ctx.quadraticCurveTo(5.45, 14.65, 5.8, 14.6);
      ctx.quadraticCurveTo(6.5, 14.6, 7.35, 13.95);
      ctx.lineTo(8.65, 12.75);
      ctx.lineTo(10.7, 4.85);
      ctx.quadraticCurveTo(8.75, 6.15, 6.45, 6.35);
      ctx.quadraticCurveTo(5, 6.3, 3.85, 5.4);
      ctx.quadraticCurveTo(2.75, 4.5, 2.7, 3.1);
      ctx.quadraticCurveTo(2.8, 0.35, 5.65, 0.05);
      ctx.quadraticCurveTo(6.85, 0.15, 7.6, 1.05);
      ctx.quadraticCurveTo(8.3, 1.95, 8.25, 3.05);
      ctx.lineTo(7.95, 4.35);
      ctx.quadraticCurveTo(8.1, 4.65, 8.45, 4.6);
      ctx.quadraticCurveTo(9.2, 4.65, 10, 3.95);
      ctx.lineTo(11.3, 2.6);
      ctx.lineTo(13.6, -5.1);
      ctx.quadraticCurveTo(11.55, -3.8, 9.25, -3.6);
      ctx.quadraticCurveTo(7.8, -3.65, 6.65, -4.55);
      ctx.quadraticCurveTo(5.55, -5.45, 5.5, -6.9);
      ctx.quadraticCurveTo(5.55, -9.3, 7.95, -9.95);
      ctx.quadraticCurveTo(9.2, -10.1, 10.1, -9.3);
      ctx.quadraticCurveTo(11.05, -8.45, 11.05, -7.2);
      ctx.lineTo(10.9, -6.15);
      ctx.lineTo(10.75, -5.75);
      ctx.quadraticCurveTo(11.05, -5.1, 11.75, -5.45);
      ctx.quadraticCurveTo(13.1, -5.9, 14.2, -7.25);
      ctx.lineTo(16.4, -15.1);
      ctx.quadraticCurveTo(14.4, -13.8, 12.05, -13.6);
      ctx.quadraticCurveTo(10.6, -13.65, 9.45, -14.55);
      ctx.quadraticCurveTo(8.35, -15.45, 8.3, -16.9);
      ctx.quadraticCurveTo(8.35, -19.3, 10.75, -19.95);
      ctx.quadraticCurveTo(12.05, -20.1, 12.95, -19.3);
      ctx.quadraticCurveTo(13.85, -18.45, 13.9, -17.2);
      ctx.lineTo(13.7, -16.15);
      ctx.lineTo(13.55, -15.75);
      ctx.quadraticCurveTo(13.85, -15.1, 14.55, -15.45);
      ctx.quadraticCurveTo(16.05, -16, 17, -17.25);
      ctx.lineTo(19.05, -25.1);
      ctx.quadraticCurveTo(17.05, -23.8, 14.75, -23.6);
      ctx.quadraticCurveTo(13.25, -23.65, 12.15, -24.55);
      ctx.quadraticCurveTo(11, -25.45, 10.95, -26.9);
      ctx.quadraticCurveTo(11, -29.3, 13.4, -29.95);
      ctx.quadraticCurveTo(14.7, -30.15, 15.6, -29.3);
      ctx.quadraticCurveTo(16.5, -28.5, 16.55, -27.2);
      ctx.lineTo(16.35, -26.2);
      ctx.lineTo(16.25, -25.75);
      ctx.quadraticCurveTo(16.5, -25.1, 17.25, -25.45);
      ctx.quadraticCurveTo(19.6, -26.55, 20.8, -28.85);
      ctx.lineTo(21.5, -28.85);
      ctx.fill();
      ctx.restore();
      break;
    }

    case Duration.TwoHundredFiftySixth: {
      ctx.save();
      ctx.translate(x, y);
      const scale = ls / 10;
      ctx.scale(scale, scale);
      ctx.translate(-9, 0);

      ctx.beginPath();
      ctx.moveTo(21.5, -28.85);
      ctx.lineTo(5.75, 28.5);
      ctx.lineTo(5.7, 28.5);
      ctx.lineTo(3.1, 38);
      ctx.lineTo(1.7, 38);
      ctx.lineTo(4.4, 28.5);
      ctx.lineTo(4.35, 28.5);
      ctx.lineTo(5.5, 24.4);
      ctx.quadraticCurveTo(3.45, 25.65, 1.2, 25.85);
      ctx.quadraticCurveTo(-0.3, 25.8, -1.4, 24.9);
      ctx.quadraticCurveTo(-2.45, 24, -2.55, 22.55);
      ctx.quadraticCurveTo(-2.5, 20.15, -0.1, 19.55);
      ctx.quadraticCurveTo(1.15, 19.35, 2.05, 20.15);
      ctx.quadraticCurveTo(2.95, 20.95, 3, 22.25);
      ctx.lineTo(2.8, 23.25);
      ctx.lineTo(2.7, 23.7);
      ctx.quadraticCurveTo(3, 24.35, 3.7, 24);
      ctx.lineTo(6.05, 22.35);
      ctx.lineTo(8.05, 14.85);
      ctx.quadraticCurveTo(6.1, 16.15, 3.8, 16.35);
      ctx.quadraticCurveTo(2.3, 16.3, 1.2, 15.4);
      ctx.quadraticCurveTo(0.1, 14.5, 0, 13.05);
      ctx.quadraticCurveTo(0.15, 10.25, 2.95, 9.95);
      ctx.quadraticCurveTo(5.45, 10.3, 5.6, 12.8);
      ctx.lineTo(5.3, 14.35);
      ctx.quadraticCurveTo(5.45, 14.65, 5.8, 14.6);
      ctx.quadraticCurveTo(6.5, 14.6, 7.35, 13.95);
      ctx.lineTo(8.65, 12.75);
      ctx.lineTo(10.7, 4.85);
      ctx.quadraticCurveTo(8.75, 6.15, 6.45, 6.35);
      ctx.quadraticCurveTo(5, 6.3, 3.85, 5.4);
      ctx.quadraticCurveTo(2.75, 4.5, 2.7, 3.1);
      ctx.quadraticCurveTo(2.8, 0.35, 5.65, 0.05);
      ctx.quadraticCurveTo(6.85, 0.15, 7.6, 1.05);
      ctx.quadraticCurveTo(8.3, 1.95, 8.25, 3.05);
      ctx.lineTo(7.95, 4.35);
      ctx.quadraticCurveTo(8.1, 4.65, 8.45, 4.6);
      ctx.quadraticCurveTo(9.2, 4.65, 10, 3.95);
      ctx.lineTo(11.3, 2.6);
      ctx.lineTo(13.6, -5.1);
      ctx.quadraticCurveTo(11.55, -3.8, 9.25, -3.6);
      ctx.quadraticCurveTo(7.8, -3.65, 6.65, -4.55);
      ctx.quadraticCurveTo(5.55, -5.45, 5.5, -6.9);
      ctx.quadraticCurveTo(5.55, -9.3, 7.95, -9.95);
      ctx.quadraticCurveTo(9.2, -10.1, 10.1, -9.3);
      ctx.quadraticCurveTo(11.05, -8.45, 11.05, -7.2);
      ctx.lineTo(10.9, -6.15);
      ctx.lineTo(10.75, -5.75);
      ctx.quadraticCurveTo(11.05, -5.1, 11.75, -5.45);
      ctx.quadraticCurveTo(13.1, -5.9, 14.2, -7.25);
      ctx.lineTo(16.4, -15.1);
      ctx.quadraticCurveTo(14.4, -13.8, 12.05, -13.6);
      ctx.quadraticCurveTo(10.6, -13.65, 9.45, -14.55);
      ctx.quadraticCurveTo(8.35, -15.45, 8.3, -16.9);
      ctx.quadraticCurveTo(8.35, -19.3, 10.75, -19.95);
      ctx.quadraticCurveTo(12.05, -20.1, 12.95, -19.3);
      ctx.quadraticCurveTo(13.85, -18.45, 13.9, -17.2);
      ctx.lineTo(13.7, -16.15);
      ctx.lineTo(13.55, -15.75);
      ctx.quadraticCurveTo(13.85, -15.1, 14.55, -15.45);
      ctx.quadraticCurveTo(16.05, -16, 17, -17.25);
      ctx.lineTo(19.05, -25.1);
      ctx.quadraticCurveTo(17.05, -23.8, 14.75, -23.6);
      ctx.quadraticCurveTo(13.25, -23.65, 12.15, -24.55);
      ctx.quadraticCurveTo(11, -25.45, 10.95, -26.9);
      ctx.quadraticCurveTo(11, -29.3, 13.4, -29.95);
      ctx.quadraticCurveTo(14.7, -30.15, 15.6, -29.3);
      ctx.quadraticCurveTo(16.5, -28.5, 16.55, -27.2);
      ctx.lineTo(16.35, -26.2);
      ctx.lineTo(16.25, -25.75);
      ctx.quadraticCurveTo(16.5, -25.1, 17.25, -25.45);
      ctx.quadraticCurveTo(19.6, -26.55, 20.8, -28.85);
      ctx.lineTo(21.5, -28.85);
      ctx.fill();
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}

/**
 * Draw a multi-measure rest (thick horizontal bar with measure count)
 */
export function drawMultiMeasureRest(
  ctx: CanvasRenderingContext2D,
  x: number,
  /** The staff line the rest is drawn on — for a semibreve, the line it hangs under. */
  y: number,
  width: number,
  measureCount: number,
  staffLineSpacing: number,
  musicFont: 'Standard' | 'Leland' | 'Jazz' = 'Standard',
): void {
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.strokeStyle = '#000';

  // Draw thick horizontal bar
  const barHeight = staffLineSpacing * 0.4;
  const barY = y - barHeight / 2;
  ctx.fillRect(x, barY, width, barHeight);

  // Draw vertical bars at ends (for measures > 1)
  if (measureCount > 1) {
    const endBarHeight = staffLineSpacing * 1.5;
    const barWidth = staffLineSpacing * 0.33;
    ctx.fillRect(x - barWidth / 2, y - endBarHeight / 2, barWidth, endBarHeight);
    ctx.fillRect(x + width - barWidth / 2, y - endBarHeight / 2, barWidth, endBarHeight);
  }

  drawBarCount(
    ctx,
    x + width / 2,
    y - staffLineSpacing * 2,
    measureCount,
    staffLineSpacing,
    '#000',
    musicFont,
  );

  ctx.restore();
}

/**
 * The bar count printed over a multi-bar rest or a measure-repeat sign.
 *
 * Engraved, these are the time-signature numerals rather than a bold serif digit — the same
 * letterforms, at the same weight, as the meter they sit under. Jazz keeps its handwritten
 * face, as it does everywhere else.
 */
export function drawBarCount(
  ctx: CanvasRenderingContext2D,
  centreX: number,
  baselineY: number,
  count: number,
  staffLineSpacing: number,
  color: string,
  musicFont: 'Standard' | 'Leland' | 'Jazz' = 'Standard',
): void {
  ctx.save();
  ctx.fillStyle = color;

  if (musicFont === 'Standard' && isMusicFontReady()) {
    const digits = String(count)
      .split('')
      .map((d) => SMUFL.timeSigDigit(Number(d)))
      .join('');

    drawSmuflGlyph(ctx, digits, centreX, baselineY, staffLineSpacing, {
      align: 'center',
      color,
    });
    ctx.restore();
    return;
  }

  const fontFamily = musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
  ctx.font = `bold ${staffLineSpacing * 1.8}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(String(count), centreX, baselineY);
  ctx.restore();
}

// ─── Measure repeat ───────────────────────────────────────────────────────────
//
// "Play the previous bar again." Not to be confused with the multi-measure rest
// above it in this file: that one is N bars of silence, this one is N bars of
// music copied from what came before.
//
// One slash per repeated bar, with a dot in the upper-left and lower-right of
// the whole group. From engraved reference glyphs, in the same unit system as
// the jazz inflections: one glyph unit is `ls / 5.2`.

/** Slash and dots for the 1-, 2- and 4-bar forms, keyed by bar count. */
const MEASURE_REPEAT_PATHS: Record<number, string> = {
  1: 'M0,10L17.14,-10L23.35,-10L6.2,10L0,10M3.67,-4.69Q3.67,-6.98 5.96,-6.98Q8.24,-6.98 8.24,-4.69Q8.24,-2.41 5.96,-2.41Q3.67,-2.41 3.67,-4.69M15.76,4.69Q15.76,2.41 18.04,2.41Q20.33,2.41 20.33,4.69Q20.33,6.98 18.04,6.98Q15.76,6.98 15.76,4.69',
  2: 'M 0 10 L 17.14 -10 L 23.35 -10 L 6.2 10 L 0 10 M 25.76 4.69 C 25.76 3.17 26.52 2.41 28.04 2.41 C 29.567 2.41 30.33 3.17 30.33 4.69 C 30.33 6.217 29.567 6.98 28.04 6.98 C 26.52 6.98 25.76 6.217 25.76 4.69 M 3.67 -4.69 C 3.67 -6.217 4.433 -6.98 5.96 -6.98 C 7.48 -6.98 8.24 -6.217 8.24 -4.69 C 8.24 -3.17 7.48 -2.41 5.96 -2.41 C 4.433 -2.41 3.67 -3.17 3.67 -4.69 M 10.498 9.917 L 27.638 -10.083 L 33.848 -10.083 L 16.698 9.917 L 10.498 9.917',
  4: 'M 0 10.083 L 17.14 -9.917 L 23.35 -9.917 L 6.2 10.083 L 0 10.083 M 10.498 10 L 27.638 -10 L 33.848 -10 L 16.698 10 L 10.498 10 M 3.67 -4.607 C 3.67 -6.134 4.433 -6.897 5.96 -6.897 C 7.48 -6.897 8.24 -6.134 8.24 -4.607 C 8.24 -3.087 7.48 -2.327 5.96 -2.327 C 4.433 -2.327 3.67 -3.087 3.67 -4.607 M 46.607 4.847 C 46.607 3.327 47.367 2.567 48.887 2.567 C 50.414 2.567 51.177 3.327 51.177 4.847 C 51.177 6.374 50.414 7.137 48.887 7.137 C 47.367 7.137 46.607 6.374 46.607 4.847 M 21.181 9.95 L 38.321 -10.05 L 44.531 -10.05 L 27.381 9.95 L 21.181 9.95 M 31.522 9.923 L 48.662 -10.077 L 54.872 -10.077 L 37.722 9.923 L 31.522 9.923',
};

/** Path-space width of each form, for centring it in the span it covers. */
const MEASURE_REPEAT_WIDTHS: Record<number, number> = { 1: 23.35, 2: 33.848, 4: 54.872 };

const cachedMeasureRepeatPaths = new Map<number, Path2D>();

function getMeasureRepeatPath(bars: number): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  const data = MEASURE_REPEAT_PATHS[bars];
  if (!data) return null;

  let cached = cachedMeasureRepeatPaths.get(bars);

  if (!cached) {
    cached = new Path2D(data);
    cachedMeasureRepeatPaths.set(bars, cached);
  }
  return cached;
}

/** The bar counts that have an engraved sign. */
export const MEASURE_REPEAT_BAR_COUNTS = [1, 2, 4];

/**
 * Draw a measure-repeat sign, centred on `middleY` within `x`…`x + width`.
 *
 * Two or more bars also carry the count above the staff, the way a
 * multi-measure rest carries its own — drawn as text for consistency with it
 * rather than as a second glyph.
 */
export function drawMeasureRepeat(
  ctx: CanvasRenderingContext2D,
  x: number,
  middleY: number,
  width: number,
  bars: number,
  staffLineSpacing: number,
  color: string = '#000',
): void {
  const ls = staffLineSpacing;

  // The engraved sign, centred in the bar it fills. SMuFL cuts a one-, two- and four-bar
  // version; anything else keeps the hand-drawn sign plus its printed count.
  const fontGlyph = isMusicFontReady() ? measureRepeatGlyph(bars) : undefined;

  if (fontGlyph) {
    drawSmuflGlyphCentred(ctx, fontGlyph, x + width / 2, middleY, ls, { color });

    if (bars > 1) drawRepeatCount(ctx, x + width / 2, middleY, bars, ls, color);
    return;
  }

  const path = getMeasureRepeatPath(bars);
  if (!path) return;
  // Same unit basis as the other reference glyphs, then halved as the reference
  // sprite does, so the sign stands two staff spaces tall.
  const scale = (0.5 * ls) / 5.2;
  const signWidth = MEASURE_REPEAT_WIDTHS[bars] * scale;

  ctx.save();
  ctx.fillStyle = color;
  ctx.translate(x + (width - signWidth) / 2, middleY);
  ctx.scale(scale, scale);
  ctx.fill(path);
  ctx.restore();

  if (bars > 1) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = `bold ${ls * 1.5}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(bars), x + width / 2, middleY - ls * 3.2);
    ctx.restore();
  }
}

/** SMuFL's measure-repeat signs, for the bar counts it cuts one for. */
function measureRepeatGlyph(bars: number): string | undefined {
  if (bars === 1) return SMUFL.repeat1Bar;
  if (bars === 2) return SMUFL.repeat2Bars;
  if (bars === 4) return SMUFL.repeat4Bars;
  return undefined;
}

/** The bar count printed above a multi-bar repeat sign. */
function drawRepeatCount(
  ctx: CanvasRenderingContext2D,
  centreX: number,
  middleY: number,
  bars: number,
  ls: number,
  color: string,
): void {
  drawBarCount(ctx, centreX, middleY - ls * 2.1, bars, ls, color);
}
