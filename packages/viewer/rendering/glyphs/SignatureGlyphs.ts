import {
  Accidental,
  Clef,
  FLAT_ORDER,
  KeySignature,
  KeySignatureAccidental,
  Pitch,
  SHARP_ORDER,
  accidentalForAlter,
  keySignatureAccidentals,
  keySignatureCancellations,
  toKeySignature,
} from '../../models/types';
import { isMusicFontReady } from '../musicFont';
import { accidentalAdvanceSpaces, drawAccidental } from './AccidentalGlyphs';
import { SMUFL, drawSmuflGlyph } from './smufl';

/**
 * Draw time signature
 */
/** Common time: a plain C, spanning two staff spaces. */
const COMMON_TIME_PATH =
  'M5.65,-0.4L5.7,2.85Q5.75,4.7 6.45,6.3Q7.25,8.6 10.65,9.05Q13.7,9.05 15.35,7Q17.05,4.85 17.4,2.35L18.55,2.35Q18.25,5.9 16,8.15Q13.7,10.4 9.8,10.45Q7.65,10.4 5.6,9.4Q3.55,8.35 2.3,6.8Q-0.15,3.75 0,-0.1Q0,-4.35 3.55,-7.35Q4.85,-8.5 6.65,-9.25L10.3,-10Q13,-10 15.45,-8.65Q17.9,-7.3 18.4,-4.7Q18.65,-3.3 17.75,-1.9Q16.85,-0.5 14.8,-0.4Q13.4,-0.4 12.3,-1.15Q11.25,-1.9 11.15,-3.3Q11.45,-5.65 14,-6.4Q14.75,-6.45 15.2,-6.85Q15.2,-7.35 14.8,-7.65Q13.55,-8.55 11.95,-8.65Q10.25,-8.75 9,-8.15Q7.75,-7.55 7.1,-6.75Q5.35,-3.95 5.65,-0.4';

/** Cut time: the C with its vertical stroke, taller than the common-time C. */
const CUT_TIME_PATH =
  'M9.65,-17L9.65,-10.2Q12.8,-10.2 15.35,-8.85Q17.95,-7.5 18.4,-4.9Q18.65,-3.55 17.75,-2.15Q16.85,-0.75 14.8,-0.65Q13.4,-0.65 12.3,-1.4Q11.25,-2.15 11.15,-3.55Q11.45,-5.85 14,-6.65Q14.75,-6.65 15.2,-7.05Q15.25,-7.85 13.95,-8.3L11.95,-8.85L9.65,-8.6L9.65,8.6Q12.2,9.5 14.4,7.55Q16.6,5.6 17.4,2.1L18.55,2.1Q18.25,5.6 15.95,7.9Q13.65,10.15 9.65,10.25L9.65,17.05L8.25,17.05L8.25,10.05Q4.15,9.25 2.05,6.25Q0,3.3 0,-0.35Q0.1,-3.85 2.35,-6.45Q4.6,-9.1 8.25,-9.9L8.25,-17L9.65,-17M5.65,-2.5L5.65,2.8Q5.65,4 6.15,5.6Q6.7,7.15 8.25,8.15L8.25,-8Q5.65,-6.4 5.65,-2.5';

/**
 * Geometry of the two signs, measured from their own path data.
 *
 * Both carry a C of the same height, which is what lets one scale serve both.
 * The centres differ slightly, so each is centred on the middle line by its own.
 */
const SIGNATURE_C_HEIGHT = 20.45;
const SIGNATURE_C_CENTRE_X = 9.27;
const COMMON_TIME_C_CENTRE = 0.225;
const CUT_TIME_C_CENTRE = 0.025;

let cachedCommonTime: Path2D | null = null;
let cachedCutTime: Path2D | null = null;

function getCommonTimePath(): Path2D {
  if (!cachedCommonTime) cachedCommonTime = new Path2D(COMMON_TIME_PATH);
  return cachedCommonTime;
}

function getCutTimePath(): Path2D {
  if (!cachedCutTime) cachedCutTime = new Path2D(CUT_TIME_PATH);
  return cachedCutTime;
}

export function drawTimeSignature(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number, // Middle line Y
  beats: number,
  beatType: number,
  staffLineSpacing: number,
  musicFont: 'Standard' | 'Leland' | 'Jazz' = 'Standard',
  symbol: 'common' | 'cut' | 'normal' = 'normal',
  yOffset: number = 0, // Vertical offset adjustment
  scale: number = 1.0,
  /** Additive meter groups, printed as `3+2` in place of the single numeral. */
  beatGroups?: number[],
  color: string = '#000',
  /** Second meter of an alternating / dual time signature (*Behind Bars* pp. 172–174). */
  alternating?: { beats: number; beatType: number },
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  const ls = staffLineSpacing;
  const adjustedY = y + yOffset; // Apply vertical offset

  if (alternating) {
    const gap = ls * 1.1 * scale;
    drawTimeSignature(
      ctx,
      x - gap,
      y,
      beats,
      beatType,
      staffLineSpacing,
      musicFont,
      symbol,
      yOffset,
      scale,
      beatGroups,
      color,
    );
    drawTimeSignature(
      ctx,
      x + gap,
      y,
      alternating.beats,
      alternating.beatType,
      staffLineSpacing,
      musicFont,
      'normal',
      yOffset,
      scale,
      undefined,
      color,
    );
    ctx.restore();
    return;
  }

  // The engraved signs, when the music font is there to draw them with. A serif bold `4` is
  // not a time-signature numeral — it is narrower, lighter, and has the wrong terminals — and
  // it is one of the two things `ENG-W3` was left open for. Jazz keeps its handwritten face.
  const useMusicFont = musicFont === 'Standard' && isMusicFontReady();

  if (useMusicFont) {
    drawSmuflTimeSignature(ctx, x, y, beats, beatType, ls, symbol, scale, beatGroups, color);
    ctx.restore();
    return;
  }

  if (symbol === 'common' || symbol === 'cut') {
    // Two distinct glyphs, not one glyph with a line through it. The cut-time
    // sign carries its own vertical stroke as part of the letterform — drawing
    // a separate bar over it, as this used to, doubled the stroke.
    //
    // The C spans the second staff line to the fourth, so it is scaled from its
    // own height rather than from a nominal unit size, and centred on the middle
    // line by its own centre. Both glyphs share a C of the same height; the cut
    // stroke then extends past the staff on its own, which is correct.
    const finalScale = ((2 * ls) / SIGNATURE_C_HEIGHT) * scale;
    const centre = symbol === 'cut' ? CUT_TIME_C_CENTRE : COMMON_TIME_C_CENTRE;

    // `timeSignatureYOffset` positions the two stacked numerals; applying it to
    // the symbol as well is what used to push the C below the middle line.
    ctx.translate(x - SIGNATURE_C_CENTRE_X * finalScale, y - centre * finalScale);
    ctx.scale(finalScale, finalScale);
    ctx.fill(symbol === 'cut' ? getCutTimePath() : getCommonTimePath());
  } else {
    // Normal numeric signature
    const fontFamily = musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
    ctx.font = `bold ${ls * 2.5 * scale}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Top number. An additive meter prints its groups — "3+2" — which is wider
    // than a single numeral, so it is condensed to keep the signature's width
    // in line with what the layout reserved for it.
    const numerator = beatGroups && beatGroups.length > 1 ? beatGroups.join('+') : String(beats);
    const maxWidth = ls * 3.4 * scale;
    const measured = ctx.measureText(numerator).width;

    if (measured > maxWidth) {
      ctx.save();
      ctx.translate(x, adjustedY - ls);
      ctx.scale(maxWidth / measured, 1);
      ctx.fillText(numerator, 0, 0);
      ctx.restore();
    } else {
      ctx.fillText(numerator, x, adjustedY - ls);
    }
    // Bottom number
    ctx.fillText(String(beatType), x, adjustedY + ls);
  }

  ctx.restore();
}

/**
 * A time signature in the music font.
 *
 * SMuFL digits are designed centred on the baseline and two staff spaces tall, so the numerator
 * and denominator need no offsets of their own: the baseline *is* the line each is centred on,
 * one space either side of the middle. The same is true of the common- and cut-time signs.
 *
 * The condense-to-fit rule is kept from the hand-set version — an additive meter prints `3+2`,
 * which is wider than the single numeral the layout reserved room for.
 */
function drawSmuflTimeSignature(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  beats: number,
  beatType: number,
  ls: number,
  symbol: 'common' | 'cut' | 'normal',
  scale: number,
  beatGroups?: number[],
  color: string = '#000',
): void {
  const size = ls * scale;

  if (symbol === 'common' || symbol === 'cut') {
    const glyph = symbol === 'cut' ? SMUFL.timeSigCutCommon : SMUFL.timeSigCommon;
    drawSmuflGlyph(ctx, glyph, x, y, size, { align: 'center', color });
    return;
  }

  const digits = (n: number) =>
    String(Math.abs(Math.trunc(n)))
      .split('')
      .map((d) => SMUFL.timeSigDigit(Number(d)))
      .join('');

  const numerator =
    beatGroups && beatGroups.length > 1
      ? beatGroups.map(digits).join(SMUFL.timeSigPlus)
      : digits(beats);

  // `yOffset` is deliberately not applied. It is a nudge tuned for the serif numerals, which
  // are set with `textBaseline: 'middle'` and need one; a SMuFL digit is cut symmetrically
  // about its own baseline — a shade over one staff space above it and the same below — so a
  // baseline one space either side of the middle line centres the numerator in the upper half
  // of the staff and the denominator in the lower, which is where they belong. Adding the
  // nudge on top of that just printed the whole signature a fifth of a space low.
  //
  // The common- and cut-time branch above already ignored it, so the two halves of this
  // function disagreed about whether the offset applied.
  //
  // No condensing here either. The layout reserves the numerator's own width from the same
  // advances this draws with (`timeSignatureNumeralWidth`), so `2+2+3` is given room to be
  // printed at full size rather than squeezed to a third of its width to fit a plain meter's
  // slot.
  drawSmuflGlyph(ctx, numerator, x, y - ls, size, { align: 'center', color });
  drawSmuflGlyph(ctx, digits(beatType), x, y + ls, size, { align: 'center', color });
}

/**
 * Where each accidental of a key signature sits, in half staff spaces from the middle line.
 *
 * Every clef has its own layout: the accidentals follow the same up-a-5th / down-a-4th chain
 * in all of them, but the chain is anchored to a different pitch, and it is shifted by an
 * octave where that is what keeps it inside the staff. Tenor clef is the case that shows
 * this — its first sharp is F3, an octave below the F4 the pattern would otherwise reach for,
 * which is why its table is not a transposition of the alto one.
 *
 * The two positions that fall a step outside the staff — G♯ above the top line in treble,
 * F♭ below the bottom line in bass — are conventional and deliberate.
 */
function keySignaturePositions(clef: Clef, isSharp: boolean): number[] {
  switch (clef) {
    case Clef.Soprano:
      // C4 on line 1 (-4); F#4(-1), C#5(3), G#4(0), D#5(4), A#4(1), E#5(5), B#4(2)
      return isSharp ? [-1, 3, 0, 4, 1, 5, 2] : [2, -2, 1, -3, 0, -4, -1];
    case Clef.MezzoSoprano:
      // C4 on line 2 (-2)
      return isSharp ? [1, -2, 2, -1, 3, 0, 4] : [-3, 0, -4, -1, 2, -2, 1];
    case Clef.Alto:
      // F C G D A E B / B E A D G C F, anchored on C4
      return isSharp ? [3, 0, 4, 1, -2, 2, -1] : [-1, 2, -2, 1, -3, 0, -4];
    case Clef.Tenor:
      // Anchored on A3, with the leading F♯ an octave down
      return isSharp ? [-2, 2, -1, 3, 0, 4, 1] : [1, 4, 0, 3, -1, 2, -2];
    case Clef.Baritone:
      // C4 on line 5 (+4)
      return isSharp ? [0, -3, 1, -2, 2, -1, 3] : [3, -1, 2, -2, 1, -3, 0];
    case Clef.FrenchViolin:
      // G4 on line 1 (-4), 2 diatonic steps below Treble
      return isSharp ? [2, -1, 3, 0, -3, 1, -2] : [-2, 1, -3, 0, -4, -1, 2];
    case Clef.Bass:
    case Clef.Bass8vaBassa:
    case Clef.Bass8vaAlta:
    case Clef.Bass15maBassa:
      return isSharp ? [2, -1, 3, 0, -3, 1, -2] : [-2, 1, -3, 0, -4, -1, -5];
    default:
      // Treble and its octave-transposing variants
      return isSharp ? [4, 1, 5, 2, -1, 3, 0] : [0, 3, -1, 2, -2, 1, -3];
  }
}

/**
 * Draw key signature accidentals
 */
/**
 * How many naturals cancel a key change from `fromFifths` to `toFifths`.
 *
 * An accidental in the outgoing key that the incoming key does not carry has to be cancelled,
 * or it silently stays in force. The two cases are: the key moves toward the open signature
 * along the same side of the circle, leaving the surplus accidentals to cancel; or it changes
 * side entirely, in which case every one of the outgoing accidentals goes.
 *
 * A change *to* the open key is the extreme case — all of them — which is why it used to
 * render as nothing at all.
 */
export function keySignatureCancelCount(
  fromFifths: number | KeySignature,
  toFifths: number | KeySignature,
): number {
  return keySignatureCancellations(toKeySignature(fromFifths), toKeySignature(toFifths)).length;
}

/**
 * Where one accidental of a key signature sits, in half staff spaces from the middle line.
 *
 * With an octave stated — MusicXML's `<key-octave>`, and the only way a source can insist —
 * it goes where that pitch goes. Without one, it goes where the traditional signature writes
 * that letter, which keeps a custom signature's accidentals in the octaves a reader's eye
 * already expects and inside the staff (Gould p. 91).
 */
function keySignatureAccidentalPosition(clef: Clef, acc: KeySignatureAccidental): number {
  if (acc.octave !== undefined) return Pitch.staffPositionOf(acc.step, acc.octave, clef);

  const sharpSide = acc.alter >= 0;
  const order = sharpSide ? SHARP_ORDER : FLAT_ORDER;
  const index = order.indexOf(acc.step);

  return keySignaturePositions(clef, sharpSide)[index === -1 ? 0 : index];
}

/**
 * Air between one accidental of a key signature and the next, in staff spaces.
 *
 * Small: the accidentals of a signature are read as one group, so they sit closer together than
 * accidentals anywhere else. It only has to be visible (Gould *Behind Bars* p. 11).
 */
const KEY_SIGNATURE_GAP = 0.12;

/**
 * How far the cursor moves after drawing one accidental of a key signature, in staff spaces.
 *
 * The glyph's own advance, plus the gap — so a run of flats sets more closely than a run of
 * sharps, which is how the two are engraved. A single step for every sign, as this used to use,
 * has to pick one width: at 0.9 spaces it was narrower than a sharp (0.98 in Bravura), so every
 * sharp signature overlapped itself, and wider than a natural, so cancellations straggled.
 */
function keySignatureStride(glyph: Accidental, fallbackSpaces: number): number {
  const advance = accidentalAdvanceSpaces(glyph);
  return advance === undefined ? fallbackSpaces : advance + KEY_SIGNATURE_GAP;
}

/**
 * The width a key signature is drawn at, in the same units as `staffLineSpacing`.
 *
 * The layout reserves room with this and the renderer steps through the signature with the same
 * rule, so the time signature that follows can never be written over.
 */
export function keySignatureSpan(
  key: number | KeySignature,
  cancelKey: number | KeySignature,
  staffLineSpacing: number,
  fallbackStep: number,
  scaleFactor: number = 1.0,
): number {
  const fallbackSpaces = fallbackStep / staffLineSpacing;
  const signature = toKeySignature(key);
  const outgoing = toKeySignature(cancelKey);

  const cancellations = keySignatureCancellations(outgoing, signature);
  const accidentals = keySignatureAccidentals(signature).slice(0, 7);

  let spaces = cancellations.length * keySignatureStride(Accidental.Natural, fallbackSpaces);

  for (const acc of accidentals) {
    const glyph = acc.accidental ?? accidentalForAlter(acc.alter);
    if (glyph) spaces += keySignatureStride(glyph, fallbackSpaces);
  }

  if (cancellations.length > 0 && accidentals.length > 0) spaces += KEY_SIGNATURE_CANCEL_GAP;

  return spaces * staffLineSpacing * scaleFactor;
}

/** The gap that keeps a cancellation from reading as part of the signature that replaces it. */
const KEY_SIGNATURE_CANCEL_GAP = 0.35;

export function drawKeySignature(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number, // Middle line Y
  key: number | KeySignature,
  clef: Clef,
  staffLineSpacing: number,
  scaleFactor: number = 1.0,
  /** The key being left behind, when this signature is a change rather than a system's opener. */
  cancelKey: number | KeySignature = 0,
  /** The per-accidental step the layout reserved with, used until the music font is loaded. */
  fallbackStep: number = staffLineSpacing * 0.9,
  color: string = '#000',
): void {
  if (clef === Clef.Percussion || clef === Clef.Tab) return;

  const signature = toKeySignature(key);
  const outgoing = toKeySignature(cancelKey);
  // What the layout reserved room with, and so what this falls back to before the font loads.
  const fallbackSpaces = fallbackStep / staffLineSpacing;
  let cursor = x;

  const draw = (acc: KeySignatureAccidental, sign?: Accidental) => {
    const glyph = sign ?? acc.accidental ?? accidentalForAlter(acc.alter);
    if (!glyph) return;

    const position = keySignatureAccidentalPosition(clef, acc);
    const accY = y - position * staffLineSpacing * 0.5 * scaleFactor;

    drawAccidental(ctx, cursor, accY, glyph, staffLineSpacing * scaleFactor, color);
    cursor += keySignatureStride(glyph, fallbackSpaces) * staffLineSpacing * scaleFactor;
  };

  // Naturals first: they undo the old key, and are read before the new one.
  const cancellations = keySignatureCancellations(outgoing, signature);
  const accidentals = keySignatureAccidentals(signature).slice(0, 7);

  // Each natural stands where the accidental it cancels stood, which is why the outgoing
  // accidentals are what is iterated here rather than a list of naturals.
  for (const acc of cancellations) draw(acc, Accidental.Natural);

  // A gap between the cancellation and the new signature, so they do not read as one run.
  if (cancellations.length > 0 && accidentals.length > 0) {
    cursor += staffLineSpacing * KEY_SIGNATURE_CANCEL_GAP * scaleFactor;
  }

  for (const acc of accidentals) draw(acc);
}
