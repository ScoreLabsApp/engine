/**
 * Drawing with a SMuFL music font.
 *
 * Every other glyph in this folder is a hand-drawn `Path2D` or a letterform borrowed from a
 * serif text face. That works, and it is why a rendered page reads as software before any
 * individual rule is examined: a serif italic `f` is not a forte sign, and a serif `4` is not a
 * time-signature numeral — they are the wrong weight, the wrong proportion and the wrong shape.
 *
 * SMuFL (Standard Music Font Layout) settles the codepoints, and a SMuFL font settles the
 * shapes. Two facts make the geometry fall out rather than needing fudge factors:
 *
 * - **One em is one staff — four staff spaces.** So the font size to draw at is simply
 *   `4 × staffLineSpacing`, and every glyph then has its engraved proportions automatically.
 * - **Staff-relative glyphs are centred on the baseline.** A notehead measures half a space
 *   above the baseline and half below; a time-signature digit one space above and one below.
 *   So the baseline *is* the staff position the glyph belongs on, and `textBaseline:
 *   'alphabetic'` puts it there with no offset.
 *
 * Dynamics are the exception, and deliberately so: they are letterforms set on a baseline like
 * text, which is what lets `mf` and `sfz` be composed from single letters with the font's own
 * advances rather than positioned by hand.
 *
 * Nothing here assumes the font is available — see `musicFont.ts`. Every caller keeps its
 * hand-drawn path as the fallback.
 */

/** SMuFL fonts are drawn on a staff one em tall (SMuFL §2.1). */
export const STAFF_SPACES_PER_EM = 4;

/** The default family name Bravura registers under. */
export const MUSIC_FONT_FAMILY = 'Bravura';

export type SmuflFontFamily = 'Bravura' | 'Leland' | 'Petaluma';

let activeMusicFontFamily: SmuflFontFamily = 'Bravura';

export function getActiveMusicFontFamily(): SmuflFontFamily {
  return activeMusicFontFamily;
}

export function setActiveMusicFontFamily(family: SmuflFontFamily): void {
  if (activeMusicFontFamily === family) return;
  activeMusicFontFamily = family;
  advanceCache.clear();
  inkCache.clear();
}

/**
 * The font size that makes one em span one staff.
 *
 * Everything else follows from this, which is why no glyph below needs a scale factor.
 */
export function musicFontSize(staffLineSpacing: number): number {
  return staffLineSpacing * STAFF_SPACES_PER_EM;
}

/**
 * The SMuFL codepoints this renderer uses.
 *
 * Deliberately small. A name is added here when a caller is ready to draw it, so that every
 * entry is one that has been looked at on a rendered page — the alternative is a transcribed
 * table of 3,000 codepoints, most of them never exercised and any of them capable of being
 * silently wrong, which is exactly the failure the hand-drawn mordents already demonstrated.
 */
export const SMUFL = {
  /** Time-signature digits 0–9 are consecutive from U+E080. */
  timeSigDigit: (digit: number): string => String.fromCharCode(0xe080 + digit),
  timeSigCommon: '\uE08A',
  timeSigCutCommon: '\uE08B',
  timeSigPlus: '\uE08C',

  /**
   * Dynamics are single letters, combined into words by the caller.
   *
   * SMuFL also defines pre-composed `mf`, `sfz` and the rest, but composing from the letters
   * covers every dynamic anyone can type — including the ones the `Dynamic` enum does not
   * have — and depends on six codepoints rather than thirty.
   */
  dynamicPiano: '\uE520',
  dynamicMezzo: '\uE521',
  dynamicForte: '\uE522',
  dynamicRinforzando: '\uE523',
  dynamicSforzando: '\uE524',
  dynamicZ: '\uE525',
  dynamicNiente: '\uE526',

  /**
   * Noteheads, by shape and by duration.
   *
   * Three of these are genuinely different glyphs rather than one shape filled or stroked: a
   * minim is a ring whose counter runs along the oval's own tilt, and a semibreve is wider,
   * upright, and has its counter across the tilt. That distinction is the reason the hand-drawn
   * versions needed three separate paths, and the font makes it for free.
   */
  noteheadDoubleWhole: '\uE0A0',
  noteheadWhole: '\uE0A2',
  noteheadHalf: '\uE0A3',
  noteheadBlack: '\uE0A4',
  noteheadXWhole: '\uE0A7',
  noteheadXHalf: '\uE0A8',
  noteheadXBlack: '\uE0A9',
  noteheadCircleX: '\uE0B3',
  noteheadSlashedBlack1: '\uE0CF',
  noteheadSlashedHalf1: '\uE0D1',
  noteheadSlashedWhole1: '\uE0D3',
  buzzRoll: '\uE22A',
  noteheadSquareWhite: '\uE0B8',
  noteheadSquareBlack: '\uE0B9',
  noteheadTriangleUpWhole: '\uE0BC',
  noteheadTriangleUpHalf: '\uE0BD',
  noteheadTriangleUpBlack: '\uE0BE',
  noteheadDiamondWhole: '\uE0D8',
  noteheadDiamondHalf: '\uE0D9',
  noteheadDiamondBlack: '\uE0DB',
  noteheadSlashVerticalEnds: '\uE100',
  noteheadSlashWhiteWhole: '\uE102',
  noteheadSlashWhiteHalf: '\uE103',
  noteheadClusterSquareWhite: '\uE120',
  noteheadClusterSquareBlack: '\uE121',
  noteheadShapeTriangleUpWhite: '\uE1B0',
  noteheadShapeTriangleUpBlack: '\uE1B1',
  noteheadShapeMoonWhite: '\uE1B2',
  noteheadShapeMoonBlack: '\uE1B3',
  noteheadShapeTriangleRightWhite: '\uE1B4',
  noteheadShapeTriangleRightBlack: '\uE1B5',
  noteheadShapeIsoscelesTriangleWhite: '\uE1B8',
  noteheadShapeIsoscelesTriangleBlack: '\uE1B9',

  /**
   * Rests. Each is drawn with its origin on the staff line it belongs to — the semibreve
   * hanging below it, the minim sitting on it, the rest centred across it.
   */
  restLonga: '\uE4E1',
  restDoubleWhole: '\uE4E2',
  restWhole: '\uE4E3',
  restHalf: '\uE4E4',
  restQuarter: '\uE4E5',
  rest8th: '\uE4E6',
  rest16th: '\uE4E7',
  rest32nd: '\uE4E8',
  rest64th: '\uE4E9',
  rest128th: '\uE4EA',
  rest256th: '\uE4EB',

  /**
   * Accidentals, including the quarter-tone signs in the Stein and Zimmermann spellings the
   * hand-drawn versions approximate, and the font's own enclosures — which are cut for the job
   * rather than borrowed from a text face's brackets.
   */
  accidentalFlat: '\uE260',
  accidentalNatural: '\uE261',
  accidentalSharp: '\uE262',
  accidentalDoubleSharp: '\uE263',
  accidentalDoubleFlat: '\uE264',
  accidentalTripleSharp: '\uE265',
  accidentalTripleFlat: '\uE266',
  accidentalQuarterToneFlat: '\uE280',
  accidentalThreeQuarterTonesFlat: '\uE281',
  accidentalQuarterToneSharp: '\uE282',
  accidentalThreeQuarterTonesSharp: '\uE283',
  accidentalParensLeft: '\uE26A',
  accidentalParensRight: '\uE26B',
  accidentalBracketLeft: '\uE26C',
  accidentalBracketRight: '\uE26D',

  /**
   * Clefs. Each is drawn with its baseline on the staff line it names — the G clef's curl on
   * the G line, the F clef's dots astride the F line, the C clef centred on its own — which is
   * why `clefAnchorOffset` exists rather than a table of vertical fudge factors.
   */
  gClef: '\uE050',
  gClef8vb: '\uE052',
  gClef8va: '\uE053',
  gClef15ma: '\uE054',
  fClef: '\uE062',
  fClef15mb: '\uE063',
  fClef8vb: '\uE064',
  fClef8va: '\uE065',
  cClef: '\uE05C',
  unpitchedPercussionClef: '\uE069',
  tabClef6: '\uE06D',
  tabClef4: '\uE06E',

  /**
   * Ornaments.
   *
   * The two mordents are the pair this codebase has already had wrong once: the vertical stroke
   * belongs to the *mordent*, which drops to the note below, and the plain zigzag is the
   * inverted one, which rises (Gould p. 123). SMuFL calls the plain one `ornamentShortTrill`,
   * which is why the names here do not line up with the enum's and the mapping says so.
   */
  ornamentTrill: '\uE566',
  ornamentTurn: '\uE567',
  ornamentTurnInverted: '\uE568',
  ornamentShortTrill: '\uE56C',
  ornamentMordent: '\uE56D',
  ornamentTremblement: '\uE56E',
  ornamentHaydn: '\uE56F',
  ornamentSchleifer: '\uE587',

  /**
   * Articulations, in the above/below pairs SMuFL cuts them as.
   *
   * The pairs are not mirror images of each other — an accent below is redrawn, not flipped —
   * which is the reason to take them from the font rather than reflect one glyph.
   */
  articStaccatoAbove: '\uE4A2',
  stringsDownBow: '\uE610',
  stringsUpBow: '\uE612',
  articStaccatoBelow: '\uE4A3',
  articAccentAbove: '\uE4A0',
  articAccentBelow: '\uE4A1',
  articTenutoAbove: '\uE4A4',
  articTenutoBelow: '\uE4A5',
  articStaccatissimoAbove: '\uE4A6',
  articStaccatissimoBelow: '\uE4A7',
  articMarcatoAbove: '\uE4AC',
  articMarcatoBelow: '\uE4AD',
  articTenutoStaccatoAbove: '\uE4B2',
  articTenutoStaccatoBelow: '\uE4B3',
  articSoftAccentAbove: '\uED40',
  articSoftAccentBelow: '\uED41',
  articStressAbove: '\uE4B6',
  articStressBelow: '\uE4B7',
  articUnstressAbove: '\uE4B8',
  articUnstressBelow: '\uE4B9',

  /**
   * The fermatas, one pair per length. The round one says only "pause"; the angled one is a
   * shorter hold and the square ones longer (Gould p. 118).
   */
  fermataAbove: '\uE4C0',
  fermataBelow: '\uE4C1',
  fermataShortAbove: '\uE4C4',
  fermataShortBelow: '\uE4C5',
  fermataLongAbove: '\uE4C6',
  fermataLongBelow: '\uE4C7',
  fermataVeryLongAbove: '\uE4C8',
  fermataVeryLongBelow: '\uE4C9',
  breathMarkComma: '\uE4CE',
  caesura: '\uE4D1',
  brassMuteClosed: '\uE5E5',
  brassMuteHalfClosed: '\uE5E6',
  brassMuteOpen: '\uE5E7',
  brassMuteStraight: '\uE5E8',
  brassMuteCup: '\uE5E9',
  brassMuteHarmonStemIn: '\uE5EA',
  stringsBowOnBridge: '\uE620',
  stringsBowOnTailpiece: '\uE621',
  stringsThumbPosition: '\uE624',
  pluckedSnapPizzicatoAbove: '\uE631',
  pluckedDamp: '\uE635',
  harpPedalDamp: '\uE680',
  pictWoodBlock: '\uE6F0',
  pictTamTam: '\uE710',
  pictSuspendedCymbal: '\uE712',
  pictTriangle: '\uE726',
  pictBeaterSoftYarnUp: '\uE770',
  pictBeaterHardYarnUp: '\uE778',
  pictBeaterSoftTimpaniUp: '\uE788',
  pictBeaterWoodXylophoneUp: '\uE790',
  pictBeaterMetalHammerUp: '\uE79C',
  pictBeaterWireBrushesUp: '\uE7A0',
  pictBeaterHand: '\uE7E3',

  /**
   * Flags, anchored at the stem tip.
   *
   * The up and down forms are separate cuts rather than one shape reflected, and the extra
   * tails of the shorter values stack *past* the attachment point — which is why an engraved
   * demisemiquaver needs a longer stem than a quaver.
   */
  flag8thUp: '\uE240',
  flag8thDown: '\uE241',
  flag16thUp: '\uE242',
  flag16thDown: '\uE243',
  flag32ndUp: '\uE244',
  flag32ndDown: '\uE245',
  flag64thUp: '\uE246',
  flag64thDown: '\uE247',
  flag128thUp: '\uE248',
  flag128thDown: '\uE249',
  flag256thUp: '\uE24A',
  flag256thDown: '\uE24B',

  /** Navigation signs and the marks that float above or below the staff. */
  segno: '\uE047',
  coda: '\uE048',
  keyboardPedalPed: '\uE650',
  keyboardPedalUp: '\uE655',
  keyboardPedalHalf: '\uE656',
  keyboardPedalHeel1: '\uE661',
  keyboardPedalToe1: '\uE664',
  keyboardPedalToe2: '\uE665',
  repeat1Bar: '\uE500',
  repeat2Bars: '\uE501',
  repeat4Bars: '\uE502',
} as const;

/** The letters a dynamic marking is spelled with, in the music font. */
const DYNAMIC_LETTERS: Record<string, string> = {
  p: SMUFL.dynamicPiano,
  m: SMUFL.dynamicMezzo,
  f: SMUFL.dynamicForte,
  r: SMUFL.dynamicRinforzando,
  s: SMUFL.dynamicSforzando,
  z: SMUFL.dynamicZ,
  n: SMUFL.dynamicNiente,
};

/**
 * A dynamic marking spelled in music-font letters, or `undefined` if it is not a dynamic.
 *
 * Anything with a character outside the dynamic alphabet — "cresc.", "dolce", a stray digit —
 * is not a dynamic marking and belongs in the text font, so it is refused here rather than
 * being drawn as a row of wrong glyphs.
 */
export function dynamicToSmufl(text: string): string | undefined {
  if (text.length === 0) return undefined;

  let out = '';

  for (const ch of text.toLowerCase()) {
    const glyph = DYNAMIC_LETTERS[ch];
    if (!glyph) return undefined;
    out += glyph;
  }

  return out;
}

export interface SmuflDrawOptions {
  /** Defaults to `'left'`, as canvas does. `'center'` centres on the glyph's advance width. */
  align?: CanvasTextAlign;
  color?: string;
}

/**
 * Draw one or more SMuFL glyphs with the baseline at `y`.
 *
 * For a staff-relative glyph that means `y` is the staff position it sits on, with no offset:
 * a time-signature digit centred on `y`, a notehead centred on `y`.
 */
export function drawSmuflGlyph(
  ctx: CanvasRenderingContext2D,
  glyph: string,
  x: number,
  y: number,
  staffLineSpacing: number,
  options: SmuflDrawOptions = {},
): void {
  ctx.save();
  ctx.font = `${musicFontSize(staffLineSpacing)}px "${activeMusicFontFamily}"`;
  ctx.textAlign = options.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  if (options.color) ctx.fillStyle = options.color;
  ctx.fillText(glyph, x, y);
  ctx.restore();
}

/** How wide a run of SMuFL glyphs will be drawn, in the same units as the staff. */
export function smuflGlyphWidth(
  ctx: CanvasRenderingContext2D,
  glyph: string,
  staffLineSpacing: number,
): number {
  ctx.save();
  ctx.font = `${musicFontSize(staffLineSpacing)}px "${activeMusicFontFamily}"`;
  const { width } = ctx.measureText(glyph);
  ctx.restore();
  return width;
}

/**
 * The advance width of a glyph, in staff spaces.
 *
 * Measured from the font rather than tabulated, because the two must not be able to disagree:
 * whatever answers this is also what decides where a stem attaches and how much paper the
 * collision engine thinks the glyph covers. A table would be one more thing capable of being
 * quietly wrong about a shape nobody looks at often.
 *
 * Spaces rather than pixels, so one measurement serves every staff size — and cached, because
 * `measureText` is the expensive call in a render loop that draws thousands of noteheads.
 */
const advanceCache = new Map<string, number>();

/**
 * Whether a measurement can be kept.
 *
 * Until the music font has loaded, a SMuFL codepoint is measured in whatever font the browser
 * falls back to — a tofu box or a blank, nothing like the glyph. Caching that answer poisoned
 * every later layout: a sharp measured during the first paint came back 2.9 spaces wide for
 * the life of the page, and a key signature stepped by it walked straight through the time
 * signature. So nothing is kept until the loader says the font is real (`musicFont.ts`), and
 * the loader clears whatever was measured before that.
 */
let measurementsTrusted = false;

/** Called by the font loader: from now on the font is real and its measurements can be kept. */
export function setSmuflMeasurementsTrusted(trusted: boolean): void {
  measurementsTrusted = trusted;
}

/** Large enough that rounding in `measureText` does not show up in the ratio. */
const MEASURE_EM = 400;

export function smuflAdvanceSpaces(glyph: string): number {
  const cached = advanceCache.get(glyph);
  if (cached !== undefined) return cached;

  const ctx = measurementContext();
  if (!ctx) return 0;

  ctx.font = `${MEASURE_EM}px "${activeMusicFontFamily}"`;
  const spaces = ctx.measureText(glyph).width / (MEASURE_EM / STAFF_SPACES_PER_EM);

  if (measurementsTrusted) advanceCache.set(glyph, spaces);
  return spaces;
}

let measurementCtx: CanvasRenderingContext2D | null | undefined;

function measurementContext(): CanvasRenderingContext2D | null {
  if (measurementCtx !== undefined) return measurementCtx;
  measurementCtx = document.createElement('canvas').getContext('2d');
  return measurementCtx;
}

/**
 * The ink a glyph actually covers, in staff spaces from its origin.
 *
 * The advance is enough for a notehead, which is symmetric about the baseline and as wide as
 * it advances. A rest is neither: a quaver rest reaches further below the line than above it,
 * and a semiquaver further still. The collision engine is told this box, so it has to be the
 * real one rather than a nominal square — that is what stops a fermata landing on a rest's
 * tail.
 *
 * `actualBoundingBoxLeft` is positive *leftward* from the origin, which is why it is negated.
 */
export interface SmuflInkBox {
  left: number;
  right: number;
  /** Negative above the baseline, as canvas y runs downward. */
  top: number;
  bottom: number;
}

const inkCache = new Map<string, SmuflInkBox>();

export function smuflInkBox(glyph: string): SmuflInkBox {
  const cached = inkCache.get(glyph);
  if (cached !== undefined) return cached;

  const empty = { left: 0, right: 0, top: 0, bottom: 0 };
  const ctx = measurementContext();
  if (!ctx) return empty;

  ctx.font = `${MEASURE_EM}px "${activeMusicFontFamily}"`;
  const m = ctx.measureText(glyph);
  const perSpace = MEASURE_EM / STAFF_SPACES_PER_EM;

  // jsdom and other contexts without real text metrics report nothing here; an all-zero box is
  // better than a wrong one, and the callers only ask when the font is known to be loaded.
  if (m.actualBoundingBoxAscent === undefined) return empty;

  const box: SmuflInkBox = {
    left: -m.actualBoundingBoxLeft / perSpace,
    right: m.actualBoundingBoxRight / perSpace,
    top: -m.actualBoundingBoxAscent / perSpace,
    bottom: m.actualBoundingBoxDescent / perSpace,
  };

  if (measurementsTrusted) inkCache.set(glyph, box);
  return box;
}

/** Forget the cached measurements, for when the font arrives after something has measured. */
export function resetSmuflAdvanceCache(): void {
  advanceCache.clear();
  inkCache.clear();
}

/**
 * Draw a glyph centred on a point, both ways, by its own ink.
 *
 * Most SMuFL glyphs are placed by a staff line and so need no centring — a notehead's baseline
 * *is* its line. The signs that float instead are the exception: a segno, a coda, a pedal mark
 * sit at a point the layout chose, and their ink is not symmetric about the baseline, so
 * centring has to be measured rather than assumed.
 */
export function drawSmuflGlyphCentred(
  ctx: CanvasRenderingContext2D,
  glyph: string,
  x: number,
  y: number,
  staffLineSpacing: number,
  options: SmuflDrawOptions = {},
): void {
  const ink = smuflInkBox(glyph);
  const centreY = ((ink.top + ink.bottom) / 2) * staffLineSpacing;
  const centreX = ((ink.left + ink.right) / 2) * staffLineSpacing;

  drawSmuflGlyph(ctx, glyph, x - centreX, y - centreY, staffLineSpacing, options);
}

/** How tall a glyph's ink is, in staff spaces — for reserving the room it will actually need. */
export function smuflInkHeightSpaces(glyph: string): number {
  const ink = smuflInkBox(glyph);
  return ink.bottom - ink.top;
}
