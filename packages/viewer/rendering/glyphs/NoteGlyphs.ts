import { Duration, NoteheadShape } from '../../models/types';
import { isMusicFontReady } from '../musicFont';
import { SMUFL, drawSmuflGlyph, smuflAdvanceSpaces, smuflInkBox } from './smufl';

/**
 * The music font's notehead for a shape at a duration.
 *
 * The duration matters for most shapes and deliberately not for the cross: SMuFL's whole and
 * half X heads are an X inside an oval rather than a hollow version of this one, and the plain
 * X is what percussion writing uses at every duration — the same decision the hand-drawn head
 * made, kept here so switching fonts does not silently change what a drum part looks like.
 */
export function noteheadGlyph(duration: Duration, shape: NoteheadShape): string {
  const isBreve = duration === Duration.Breve || duration === Duration.Longa;
  const isWhole = duration === Duration.Whole;
  const isHalf = duration === Duration.Half;

  switch (shape) {
    case NoteheadShape.Cross:
      return SMUFL.noteheadXBlack;
    case NoteheadShape.CircleX:
      return SMUFL.noteheadCircleX;
    case NoteheadShape.Slashed:
      if (isBreve || isWhole) return SMUFL.noteheadSlashedWhole1;
      return isHalf ? SMUFL.noteheadSlashedHalf1 : SMUFL.noteheadSlashedBlack1;
    case NoteheadShape.Diamond:
    case NoteheadShape.Mi:
      if (isBreve || isWhole) return SMUFL.noteheadDiamondWhole;
      return isHalf ? SMUFL.noteheadDiamondHalf : SMUFL.noteheadDiamondBlack;
    case NoteheadShape.Triangle:
      if (isBreve || isWhole) return SMUFL.noteheadTriangleUpWhole;
      return isHalf ? SMUFL.noteheadTriangleUpHalf : SMUFL.noteheadTriangleUpBlack;
    case NoteheadShape.Do:
      return isBreve || isWhole || isHalf
        ? SMUFL.noteheadShapeTriangleUpWhite
        : SMUFL.noteheadShapeTriangleUpBlack;
    case NoteheadShape.Re:
      return isBreve || isWhole || isHalf
        ? SMUFL.noteheadShapeMoonWhite
        : SMUFL.noteheadShapeMoonBlack;
    case NoteheadShape.Fa:
      return isBreve || isWhole || isHalf
        ? SMUFL.noteheadShapeTriangleRightWhite
        : SMUFL.noteheadShapeTriangleRightBlack;
    case NoteheadShape.Ti:
      return isBreve || isWhole || isHalf
        ? SMUFL.noteheadShapeIsoscelesTriangleWhite
        : SMUFL.noteheadShapeIsoscelesTriangleBlack;
    case NoteheadShape.Square:
    case NoteheadShape.La:
      return isBreve || isWhole || isHalf ? SMUFL.noteheadSquareWhite : SMUFL.noteheadSquareBlack;
    case NoteheadShape.Cluster:
      return isBreve || isWhole || isHalf
        ? SMUFL.noteheadClusterSquareWhite
        : SMUFL.noteheadClusterSquareBlack;
    case NoteheadShape.Slash:
      if (isBreve || isWhole) return SMUFL.noteheadSlashWhiteWhole;
      return isHalf ? SMUFL.noteheadSlashWhiteHalf : SMUFL.noteheadSlashVerticalEnds;
    case NoteheadShape.So:
    case NoteheadShape.Normal:
    default:
      if (isBreve) return SMUFL.noteheadDoubleWhole;
      if (isWhole) return SMUFL.noteheadWhole;
      return isHalf ? SMUFL.noteheadHalf : SMUFL.noteheadBlack;
  }
}

/** How far a drawn glyph reaches from its anchor, in page pixels. */
export interface GlyphExtents {
  /** Negative: pixels left of the anchor. */
  left: number;
  right: number;
  /** Negative: pixels above the anchor. */
  top: number;
  bottom: number;
}

/**
 * How much paper a notehead actually covers, measured from its centre.
 *
 * The collision engine used to be handed the notehead's centre point and nothing else, which
 * made every head a zero-height line — invisible on a stemmed note, where the stem covers for
 * it, and catastrophic on a semibreve, which has no stem at all and so claimed no space in
 * either direction.
 *
 * Every shape in `drawNotehead` is drawn inside the same 0–13 × −5.2–5.2 glyph box, scaled by
 * `staffLineSpacing / 10.4` and centred on 6.5, so the box is the answer for all of them. The
 * semibreve is the one exception: its ellipse is half again as wide.
 */
export function noteheadExtents(
  duration: Duration,
  shape: NoteheadShape,
  staffLineSpacing: number,
): GlyphExtents {
  // Whatever is actually drawn is what has to be reported, or the collision engine reserves
  // room for a shape nobody can see. The font's heads are narrower than the hand-drawn ones
  // — 1.18 spaces against 1.25 for a black head — so this has to follow the same branch
  // `drawNotehead` takes.
  if (isMusicFontReady()) {
    const halfWidth = (smuflAdvanceSpaces(noteheadGlyph(duration, shape)) / 2) * staffLineSpacing;

    // Every notehead in a SMuFL font is one staff space tall, centred on the baseline. The
    // slashes are the exception — they span two — and they are measured, not assumed.
    const halfHeight = staffLineSpacing * (shape === NoteheadShape.Slash ? 1 : 0.5);

    return { left: -halfWidth, right: halfWidth, top: -halfHeight, bottom: halfHeight };
  }

  const scale = staffLineSpacing / 10.4;
  const halfWidth =
    (shape === NoteheadShape.Normal &&
    (duration === Duration.Whole || duration === Duration.Breve || duration === Duration.Longa)
      ? 9.1
      : 6.5) * scale;
  const halfHeight = 5.2 * scale;

  return { left: -halfWidth, right: halfWidth, top: -halfHeight, bottom: halfHeight };
}

/**
 * Draw a notehead
 */
export function drawNotehead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  duration: Duration,
  staffLineSpacing: number,
  color: string = '#000',
  shape: NoteheadShape = NoteheadShape.Normal,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  // The engraved head, when the font is there to draw it with. Centred on the anchor by its own
  // advance, and sitting on the baseline — which for a staff-relative SMuFL glyph *is* the staff
  // position, so there is no vertical offset to get wrong.
  if (isMusicFontReady()) {
    const glyph = noteheadGlyph(duration, shape);
    const halfWidth = (smuflAdvanceSpaces(glyph) / 2) * staffLineSpacing;

    drawSmuflGlyph(ctx, glyph, x - halfWidth, y, staffLineSpacing, { color });
    if (duration === Duration.Longa) {
      ctx.beginPath();
      ctx.lineWidth = Math.max(1, staffLineSpacing * 0.14);
      ctx.moveTo(x + halfWidth - staffLineSpacing * 0.1, y - staffLineSpacing * 0.55);
      ctx.lineTo(x + halfWidth - staffLineSpacing * 0.1, y + staffLineSpacing * 1.9);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Scale factor: want the notehead to fill one staff space (staffLineSpacing)
  const scale = staffLineSpacing / 10.4;

  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-6.5, 0); // Center horizontally. Vertically it's already centered around 0.

  const isHollow =
    duration === Duration.Longa ||
    duration === Duration.Breve ||
    duration === Duration.Whole ||
    duration === Duration.Half;

  ctx.beginPath();

  switch (shape) {
    case NoteheadShape.Cross:
      // Left duration-independent on purpose. SMuFL does define separate whole
      // and half X heads, but they are a different glyph — an X inside an oval —
      // rather than a hollow version of this one, and the plain X is what most
      // percussion writing uses at every duration.
      ctx.lineWidth = (0.16 * staffLineSpacing) / scale;
      ctx.moveTo(3.5, -3.5);
      ctx.lineTo(9.5, 3.5);
      ctx.moveTo(3.5, 3.5);
      ctx.lineTo(9.5, -3.5);
      ctx.stroke();
      break;

    case NoteheadShape.Diamond:
    case NoteheadShape.Mi:
      ctx.moveTo(6.5, -4.8);
      ctx.lineTo(11, 0);
      ctx.lineTo(6.5, 4.8);
      ctx.lineTo(2, 0);
      ctx.closePath();
      if (isHollow) {
        ctx.lineWidth = (0.12 * staffLineSpacing) / scale;
        ctx.stroke();
      } else {
        ctx.fill();
      }
      break;

    case NoteheadShape.Triangle:
    case NoteheadShape.Do:
      ctx.moveTo(6.5, -4.5);
      ctx.lineTo(10.5, 4);
      ctx.lineTo(2.5, 4);
      ctx.closePath();
      if (isHollow) {
        ctx.lineWidth = (0.12 * staffLineSpacing) / scale;
        ctx.stroke();
      } else {
        ctx.fill();
      }
      break;

    case NoteheadShape.Re:
      // Semicircle / bowl (flat top, rounded bottom)
      ctx.moveTo(2.2, -3.2);
      ctx.lineTo(10.8, -3.2);
      ctx.arc(6.5, -3.2, 4.3, 0, Math.PI, false);
      ctx.closePath();
      if (isHollow) {
        ctx.lineWidth = (0.12 * staffLineSpacing) / scale;
        ctx.stroke();
      } else {
        ctx.fill();
      }
      break;

    case NoteheadShape.Fa:
      // Right-angled triangle (flag shape)
      ctx.moveTo(2.5, -4.2);
      ctx.lineTo(10.5, -4.2);
      ctx.lineTo(10.5, 4.2);
      ctx.closePath();
      if (isHollow) {
        ctx.lineWidth = (0.12 * staffLineSpacing) / scale;
        ctx.stroke();
      } else {
        ctx.fill();
      }
      break;

    case NoteheadShape.Ti:
      // Rounded-arch cone pointing down (Aikin Ti)
      ctx.moveTo(2.5, -2);
      ctx.quadraticCurveTo(6.5, -5.2, 10.5, -2);
      ctx.lineTo(6.5, 4.2);
      ctx.closePath();
      if (isHollow) {
        ctx.lineWidth = (0.12 * staffLineSpacing) / scale;
        ctx.stroke();
      } else {
        ctx.fill();
      }
      break;

    case NoteheadShape.Slash:
      // A rhythm slash is a parallelogram. Like every other head it follows the
      // duration: filled for a quarter and shorter, open for a half or whole,
      // which is how a slash chart shows a held chord.
      ctx.moveTo(2.5, 5);
      ctx.lineTo(9.5, -5);
      ctx.lineTo(11.5, -5);
      ctx.lineTo(4.5, 5);
      ctx.closePath();
      if (isHollow) {
        ctx.lineWidth = (0.12 * staffLineSpacing) / scale;
        ctx.stroke();
      } else {
        ctx.fill();
      }
      break;

    case NoteheadShape.CircleX:
      // The cross, ringed. Cymbal chokes and half-open hi-hat.
      ctx.lineWidth = (0.13 * staffLineSpacing) / scale;
      ctx.moveTo(3.9, -3.1);
      ctx.lineTo(9.1, 3.1);
      ctx.moveTo(3.9, 3.1);
      ctx.lineTo(9.1, -3.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(6.5, 0, 5.2, 4.6, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;

    case NoteheadShape.Square:
    case NoteheadShape.La:
      ctx.rect(3, -3.5, 7, 7);
      if (isHollow) {
        ctx.lineWidth = (0.12 * staffLineSpacing) / scale;
        ctx.stroke();
      } else {
        ctx.fill();
      }
      break;

    case NoteheadShape.Cluster:
      ctx.rect(3, -4.5, 7, 9);
      if (isHollow) {
        ctx.lineWidth = (0.15 * staffLineSpacing) / scale;
        ctx.stroke();
      } else {
        ctx.fill();
      }
      break;

    case NoteheadShape.So:
    case NoteheadShape.Normal:
    default:
      // Three genuinely different glyphs, not one shape drawn filled or stroked.
      //
      // A minim is not the outline of a crotchet: it is a ring whose counter runs along the
      // oval's own tilt, leaving it thin at the upper left and lower right. A semibreve is
      // different again — half again as wide, upright, and with its counter across the tilt,
      // so the weight falls at the left and right. Stroking the black head for both, as this
      // used to, gave a minim that read as a smudge at small staff sizes and a semibreve
      // indistinguishable from it.
      if (duration === Duration.Longa || duration === Duration.Breve) {
        // Double whole / longa notehead: ellipse with two vertical lines on each side
        ctx.ellipse(6.5, 0, 9.1, 5.2, 0, 0, Math.PI * 2);
        ctx.ellipse(6.5, 0, 4.3, 2.4, (70 * Math.PI) / 180, 0, Math.PI * 2);
        ctx.fill('evenodd');
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-1.0, -6.5);
        ctx.lineTo(-1.0, 6.5);
        ctx.moveTo(14.0, -6.5);
        ctx.lineTo(14.0, duration === Duration.Longa ? 19.5 : 6.5);
        ctx.stroke();
      } else if (duration === Duration.Whole) {
        // 1.75 spaces wide against the black head's 1.25.
        ctx.ellipse(6.5, 0, 9.1, 5.2, 0, 0, Math.PI * 2);
        ctx.ellipse(6.5, 0, 4.3, 2.4, (70 * Math.PI) / 180, 0, Math.PI * 2);
        ctx.fill('evenodd');
      } else if (duration === Duration.Half) {
        // Same footprint as the black head, tilted the same way.
        ctx.ellipse(6.5, 0, 6.68, 4.97, (-20 * Math.PI) / 180, 0, Math.PI * 2);
        ctx.ellipse(6.5, 0, 4.8, 2.0, (-20 * Math.PI) / 180, 0, Math.PI * 2);
        ctx.fill('evenodd');
      } else {
        ctx.moveTo(13, -1.55);
        ctx.quadraticCurveTo(12.8, 1.2, 10.15, 3.15);
        ctx.quadraticCurveTo(7.4, 5.1, 4.4, 5.2);
        ctx.quadraticCurveTo(2.5, 5.15, 1.3, 4.2);
        ctx.quadraticCurveTo(0.05, 3.15, 0, 1.45);
        ctx.quadraticCurveTo(0.2, -1.15, 2.85, -3.1);
        ctx.quadraticCurveTo(5.45, -5.1, 8.25, -5.2);
        ctx.quadraticCurveTo(10.45, -5.25, 11.65, -4.3);
        ctx.quadraticCurveTo(12.95, -3.45, 13, -1.55);
        ctx.fill();
      }
      break;
  }

  ctx.restore();
}

/**
 * Draw a flag for eighth/sixteenth notes
 */
export function drawFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number, // Stem end position
  direction: 'up' | 'down',
  duration: Duration,
  staffLineSpacing: number,
  color: string = '#000',
): void {
  if (
    duration === Duration.Longa ||
    duration === Duration.Breve ||
    duration === Duration.Whole ||
    duration === Duration.Half ||
    duration === Duration.Quarter
  )
    return;

  ctx.save();
  ctx.fillStyle = color;

  const ls = staffLineSpacing;
  const scale = staffLineSpacing / 10;

  // The engraved flag, hung from the stem tip — which is what a SMuFL flag's baseline means,
  // so `y` needs no adjustment and the up and down forms are separate cuts rather than one
  // shape reflected.
  const fontGlyph = isMusicFontReady() ? flagGlyph(duration, direction) : undefined;

  if (fontGlyph) {
    drawSmuflGlyph(ctx, fontGlyph, x, y, ls, { color });
    ctx.restore();
    return;
  }

  let flagCount = 1;
  if (duration === Duration.Sixteenth) flagCount = 2;
  if (duration === Duration.ThirtySecond) flagCount = 3;
  if (duration === Duration.SixtyFourth) flagCount = 4;
  if (duration === Duration.OneHundredTwentyEighth) flagCount = 5;
  if (duration === Duration.TwoHundredFiftySixth) flagCount = 6;

  // Use specific paths for ultra-short durations if available,
  // otherwise fallback to repeating the standard flag.
  const useHiFi = false; // Temporarily disable to test loop-based rendering

  if (
    useHiFi &&
    (duration === Duration.ThirtySecond ||
      duration === Duration.SixtyFourth ||
      duration === Duration.OneHundredTwentyEighth ||
      duration === Duration.TwoHundredFiftySixth)
  ) {
    let pathData = '';

    if (duration === Duration.ThirtySecond) {
      pathData =
        'M1.85,-3.5Q4.9,-0.9 6.85,1.5Q9.5,4.65 9.65,8.7Q9.65,10.95 9.05,13.05Q9.6,14.65 9.65,16.45Q9.65,18.45 9.05,20.4Q10.1,22.45 10.15,24.85Q10,29.05 8.1,31.9L7.45,31.9L8.7,29Q9.25,27.2 9.2,25.65L8.9,23Q8.6,21.85 7.6,20.6Q6.3,19.15 3.95,17.75L-0.2,15.15L-0.2,15.95L-1.25,15.95L-1.25,-8.5L-0.2,-8.5L0.2,-6.05Q0.6,-4.7 1.85,-3.5M6.1,3.65Q3.5,0.75 -0.2,-1.15L-0.2,-0.7L0.2,1.75Q0.6,3.05 1.85,4.25Q4.9,6.9 6.85,9.25Q7.9,10.5 8.55,11.85L8.6,10.85L8.6,9.1Q8.3,6.05 6.1,3.65M8.6,16.85Q8.3,13.8 6.1,11.4Q3.5,8.55 -0.2,6.6Q-0.05,8.8 1.05,10.8Q2.15,12.75 3.5,14L5.85,16.15L7.55,18.05L8.5,19.45L8.6,16.85';
    } else if (duration === Duration.SixtyFourth) {
      pathData =
        'M1.85,-11Q4.9,-8.4 6.85,-6Q9.5,-2.85 9.65,1.2Q9.65,3.45 9,5.6Q9.6,7.2 9.65,9.05Q9.65,11.3 9.05,13.4Q9.6,15 9.65,16.8Q9.65,18.8 9.05,20.75Q10.1,22.8 10.15,25.15Q10,29.35 8.1,32.2L7.45,32.2L8.7,29.3Q9.25,27.5 9.2,25.95L8.9,23.35Q8.6,22.2 7.6,20.95Q6.3,19.5 3.95,18.1L-0.2,15.5L-0.2,16.3L-1.25,16.3L-1.25,-16L-0.2,-16L0.2,-13.55Q0.6,-12.2 1.85,-11M1.85,-3.15Q4.9,-0.55 6.85,1.85L8.55,4.45L8.6,3.35L8.6,1.6Q8.3,-1.45 6.1,-3.85Q3.5,-6.75 -0.2,-8.65L-0.2,-8.15L0.2,-5.7Q0.6,-4.35 1.85,-3.15M1.85,4.6Q4.9,7.25 6.85,9.6Q7.9,10.85 8.55,12.2L8.6,11.2L8.6,9.45Q8.3,6.4 6.1,4Q3.5,1.1 -0.2,-0.8L-0.2,-0.35L0.2,2.1Q0.6,3.4 1.85,4.6M8.6,17.2Q8.3,14.15 6.1,11.75Q3.5,8.9 -0.2,6.95Q-0.05,9.15 1.05,11.15Q2.15,13.1 3.5,14.35L5.85,16.5L7.55,18.4L8.5,19.8L8.6,17.2';
    } else if (duration === Duration.OneHundredTwentyEighth) {
      pathData =
        'M1.85,-18.5Q4.9,-15.9 6.85,-13.5Q9.5,-10.35 9.65,-6.3Q9.65,-4.15 9.1,-2.15Q9.6,-0.6 9.65,1.1Q9.65,3.35 9,5.5Q9.6,7.1 9.65,8.95Q9.65,11.2 9.05,13.3Q9.6,14.9 9.65,16.7Q9.65,18.7 9.05,20.65Q10.1,22.7 10.15,25.1Q10,29.25 8.1,32.1L7.45,32.1L8.7,29.2Q9.25,27.45 9.2,25.9L8.9,23.25Q8.6,22.1 7.6,20.85Q6.3,19.4 3.95,18L-0.2,15.4L-0.2,16.2L-1.25,16.2L-1.25,-23.5L-0.2,-23.5L0.2,-21.05Q0.6,-19.7 1.85,-18.5M6.85,-6.1L8.55,-3.45L8.6,-4.15L8.6,-5.9Q8.3,-8.95 6.1,-11.35Q3.5,-14.25 -0.2,-16.15L-0.2,-16.1L0.2,-13.65Q0.6,-12.3 1.85,-11.1Q4.9,-8.5 6.85,-6.1M1.85,-3.25Q4.9,-0.65 6.85,1.75L8.55,4.35L8.6,3.25L8.6,1.5Q8.3,-1.55 6.1,-3.95Q3.5,-6.85 -0.2,-8.75L-0.2,-8.25L0.2,-5.8Q0.6,-4.45 1.85,-3.25M1.85,4.5Q4.9,7.15 6.85,9.5Q7.9,10.75 8.55,12.1L8.6,11.1L8.6,9.35Q8.3,6.3 6.1,3.9Q3.5,1 -0.2,-0.9L-0.2,-0.45L0.2,2Q0.6,3.3 1.85,4.5M8.6,17.1Q8.3,14.05 6.1,11.65Q3.5,8.8 -0.2,6.85Q-0.05,9.05 1.05,11.05Q2.15,13 3.5,14.25L5.85,16.4L7.55,18.3L8.5,19.7L8.6,17.1';
    } else if (duration === Duration.TwoHundredFiftySixth) {
      pathData =
        'M1.85,-25.5Q4.9,-22.9 6.85,-20.5Q9.5,-17.35 9.65,-13.3Q9.65,-11.3 9.15,-9.35Q9.6,-7.9 9.65,-6.3Q9.65,-4.15 9.1,-2.15Q9.6,-0.6 9.65,1.1Q9.65,3.35 9,5.5Q9.6,7.1 9.65,8.95Q9.65,11.2 9.05,13.3Q9.6,14.9 9.65,16.7Q9.65,18.7 9.05,20.65Q10.1,22.7 10.15,25.1Q10,29.25 8.1,32.1L7.45,32.1L8.7,29.2Q9.25,27.45 9.2,25.9L8.9,23.25Q8.6,22.1 7.6,20.85Q6.3,19.4 3.95,18L-0.2,15.4L-0.2,16.2L-1.25,16.2L-1.25,-30.5L-0.2,-30.5L0.2,-28.05Q0.6,-26.7 1.85,-25.5M6.1,-18.35Q3.5,-21.25 -0.15,-23.1L0.2,-21.05Q0.6,-19.7 1.85,-18.5Q4.9,-15.9 6.85,-13.5L8.6,-10.8L8.6,-11.15L8.6,-12.9Q8.3,-15.95 6.1,-18.35M1.85,-3.25Q4.9,-0.65 6.85,1.75L8.55,4.35L8.6,3.25L8.6,1.5Q8.3,-1.55 6.1,-3.95Q3.5,-6.85 -0.2,-8.75L-0.2,-8.25L0.2,-5.8Q0.6,-4.45 1.85,-3.25M8.6,-5.9Q8.3,-8.95 6.1,-11.35Q3.5,-14.25 -0.2,-16.15L-0.2,-16.1L0.2,-13.65Q0.6,-12.3 1.85,-11.1Q4.9,-8.5 6.85,-6.1L8.55,-3.45L8.6,-4.15L8.6,-5.9M1.85,4.5Q4.9,7.15 6.85,9.5Q7.9,10.75 8.55,12.1L8.6,11.1L8.6,9.35Q8.3,6.3 6.1,3.9Q3.5,1 -0.2,-0.9L-0.2,-0.45L0.2,2Q0.6,3.3 1.85,4.5M8.6,17.1Q8.3,14.05 6.1,11.65Q3.5,8.8 -0.2,6.85Q-0.05,9.05 1.05,11.05Q2.15,13 3.5,14.25L5.85,16.4L7.55,18.3L8.5,19.7L8.6,17.1';
    }

    if (pathData) {
      ctx.save();
      ctx.translate(x, y);
      // Use standard scale if * 0.6 was too small
      const hifiScale = scale; // Let's try standard scale first

      if (direction === 'up') {
        ctx.scale(hifiScale, hifiScale);
      } else {
        ctx.scale(hifiScale, -hifiScale);
      }

      ctx.fill(new Path2D(pathData));
      ctx.restore();
      ctx.restore();
      return;
    }
  }

  for (let i = 0; i < flagCount; i++) {
    const yOffset = i * ls * 0.7; // Closer packing for many flags

    ctx.save();
    ctx.translate(x, y + yOffset);

    if (direction === 'up') {
      ctx.scale(scale, scale);
    } else {
      ctx.scale(scale, -scale);
    }

    ctx.beginPath();
    ctx.moveTo(9.65, 19.45);
    ctx.quadraticCurveTo(9.6, 22.6, 8.45, 25.45);
    ctx.lineTo(6.2, 30);
    ctx.lineTo(5.6, 30);
    ctx.lineTo(7.35, 25.85);
    ctx.quadraticCurveTo(8.3, 23.35, 8.3, 20.5);
    ctx.quadraticCurveTo(8.15, 17.1, 6.05, 14.4);
    ctx.quadraticCurveTo(4.9, 12.9, 3.2, 11.9);
    ctx.quadraticCurveTo(1.5, 10.9, -0.2, 10.7);
    ctx.lineTo(-0.2, 11.5);
    ctx.lineTo(-1.25, 11.5);
    ctx.lineTo(-1.25, 0);
    ctx.lineTo(-0.2, 0);
    ctx.lineTo(0.35, 3.3);
    ctx.quadraticCurveTo(0.7, 5.15, 2.2, 7.05);
    ctx.lineTo(6.8, 12.25);
    ctx.quadraticCurveTo(9.45, 15.45, 9.65, 19.45);

    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draw a dot for dotted notes
 */
export function drawDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  staffLineSpacing: number,
  distanceFactor: number = 0.8, // Default distance factor
  color: string = '#000',
): void {
  ctx.save();
  ctx.fillStyle = color;

  ctx.beginPath();
  ctx.arc(x + staffLineSpacing * distanceFactor, y, staffLineSpacing * 0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Draw a slash for grace notes
 */
export function drawGraceSlash(
  ctx: CanvasRenderingContext2D,
  x: number,
  stemEndY: number,
  direction: 'up' | 'down',
  staffLineSpacing: number,
  color: string = '#000',
): void {
  const ls = staffLineSpacing;
  const stemX = x;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = ls * 0.15;
  ctx.beginPath();
  if (direction === 'up') {
    ctx.moveTo(stemX - ls * 0.6, stemEndY + ls * 0.4);
    ctx.lineTo(stemX + ls * 0.6, stemEndY - ls * 0.4);
  } else {
    ctx.moveTo(stemX - ls * 0.6, stemEndY - ls * 0.4);
    ctx.lineTo(stemX + ls * 0.6, stemEndY + ls * 0.4);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw a note's name inside its notehead.
 *
 * Used by `noteNamePlacement: 'notehead'` for beginner and classroom scores.
 * The name comes from the note's own spelling, so an E♭ reads "E" with the flat
 * drawn beside it as usual, rather than being respelled.
 *
 * A filled head has no interior to write on, so the text is knocked out in the
 * page colour; a hollow head keeps the note colour and writes inside the ring.
 * Solfège names are up to three characters, so the text is condensed to fit the
 * head rather than allowed to spill over the staff lines.
 */
export function drawNoteName(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  name: string,
  duration: Duration,
  staffLineSpacing: number,
  color: string,
  knockoutColor: string,
): void {
  if (!name) return;

  const ls = staffLineSpacing;
  const isHollow = duration === Duration.Whole || duration === Duration.Half;

  // One glyph fills the head comfortably; "Sol" needs to be squeezed.
  const baseSize = ls * (name.length > 2 ? 0.5 : 0.62);

  ctx.save();
  ctx.font = `600 ${baseSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isHollow ? color : knockoutColor;

  // The notehead is about 1.3 staff spaces wide; keep the text inside the ring.
  const maxWidth = ls * (isHollow ? 0.82 : 0.95);
  const measured = ctx.measureText(name).width;

  if (measured > maxWidth) {
    ctx.translate(x, y);
    ctx.scale(maxWidth / measured, 1);
    ctx.fillText(name, 0, 0);
  } else {
    ctx.fillText(name, x, y);
  }

  ctx.restore();
}

/**
 * Draw parentheses or brackets around a notehead.
 *
 * Ghost notes and editorial pitches. The same construction `AccidentalGlyphs`
 * uses for a cautionary accidental — the enclosure is genuinely text, so it is
 * drawn as text rather than as a hand-built path.
 */
export function drawNoteheadEnclosure(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  staffLineSpacing: number,
  color: string,
  kind: 'parenthesis' | 'bracket',
): void {
  const ls = staffLineSpacing;
  const [left, right] = kind === 'bracket' ? ['[', ']'] : ['(', ')'];

  // A notehead is about 1.3 staff spaces wide, so the marks sit a little wider
  // than the head rather than touching it.
  const halfWidth = ls * 0.95;

  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `${ls * 2.1}px serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(left, x - halfWidth, y);
  ctx.fillText(right, x + halfWidth, y);
  ctx.restore();
}

/**
 * The music font's flag for a duration and stem direction.
 *
 * Nothing shorter than a quaver has one, and nothing longer than a demisemihemidemisemiquaver
 * exists — both ends return `undefined` and leave the caller's own loop in charge.
 */
export function flagGlyph(duration: Duration, direction: 'up' | 'down'): string | undefined {
  const up = direction === 'up';

  switch (duration) {
    case Duration.Eighth:
      return up ? SMUFL.flag8thUp : SMUFL.flag8thDown;
    case Duration.Sixteenth:
      return up ? SMUFL.flag16thUp : SMUFL.flag16thDown;
    case Duration.ThirtySecond:
      return up ? SMUFL.flag32ndUp : SMUFL.flag32ndDown;
    case Duration.SixtyFourth:
      return up ? SMUFL.flag64thUp : SMUFL.flag64thDown;
    case Duration.OneHundredTwentyEighth:
      return up ? SMUFL.flag128thUp : SMUFL.flag128thDown;
    case Duration.TwoHundredFiftySixth:
      return up ? SMUFL.flag256thUp : SMUFL.flag256thDown;
    default:
      return undefined;
  }
}

/**
 * How much further a stem must run to meet its own flag, in page pixels.
 *
 * A SMuFL flag hangs from the stem tip, and the extra tails of the shorter values stack past
 * that point rather than inside it — so a demisemiquaver's flag reaches above where a quaver's
 * stem would end. Engraving lengthens the stem to match (Gould p. 15); this measures by how
 * much from the glyph itself, and answers zero for a quaver and for the hand-drawn fallback.
 */
export function flagStemReach(
  duration: Duration,
  direction: 'up' | 'down',
  staffLineSpacing: number,
): number {
  if (!isMusicFontReady()) return 0;

  const glyph = flagGlyph(duration, direction);
  if (!glyph) return 0;

  const ink = smuflInkBox(glyph);
  // Up-stems hang the flag downward, so anything above the baseline is overshoot; down-stems
  // are the mirror of that.
  const overshoot = direction === 'up' ? -ink.top : ink.bottom;

  return Math.max(0, overshoot * staffLineSpacing);
}
