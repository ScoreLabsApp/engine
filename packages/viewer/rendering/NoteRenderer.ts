import {
  LayoutConfig,
  MeasureLayout,
  NoteLayout,
  NoteheadLayout,
  StaffLayout,
  TextStyle,
  accidentalDisplayOf,
  getAllMeasureNoteLayouts,
  restLineOffset,
  restPlacedByFile,
  scaleLayoutConfig,
  singleStemTremoloExtraSpaces,
} from '../layouts';
import {
  BRACKET_LINE_HEIGHT_SPACES,
  BRACKET_LINE_PAD_SPACES,
  CHORD_SYMBOL_ROW_SPACES,
  CHORD_SYMBOL_SPACES,
  PEDAL_CLEARANCE_SPACES,
  PEDAL_IDEAL_SPACES,
  STAFF_TEXT_HEIGHT_SPACES,
  STAFF_TEXT_IDEAL_SPACES,
  lyricFontOf,
} from '../layouts/LayoutUtils';
import {
  NOTE_NAME_GAP_SPACES,
  NOTE_NAME_LINE_SPACES,
  NOTE_NAME_ROW_SPACES,
  noteNameFont,
  noteNameLines,
} from '../layouts/NoteNameLabels';
import { SINGLE_STAFF_DYNAMIC_FLOOR_SPACES } from '../layouts/StaffSystemLayout';
import {
  Accidental,
  Arpeggio,
  Articulation,
  Bend,
  Bowing,
  BracketLine,
  Clef,
  Duration,
  FEATHERED_BEAM_MIN_BEAMS,
  FretboardDiagram,
  GlissandoType,
  Hairpin,
  HairpinType,
  Harmonic,
  Lyric,
  Note,
  NoteheadShape,
  Ornament,
  OttavaPlacement,
  OttavaType,
  Pedal,
  PercussionMapEntry,
  Slur,
  SlurControlOffsets,
  StemDirection,
  Syllabic,
  Tuplet,
  isCrescendo,
  printedAccidental,
  resolveNotehead,
  stepName,
} from '../models/types';
import {
  MarkingAnchor,
  MarkingBox,
  MarkingKind,
  MarkingPieceSide,
  MarkingSelection,
  SELECTED_MARKING_COLOR,
  markingMatches,
} from './Markings';
import { StackCategory, stackRank } from './StackPriority';
import { tieLineNudge } from './TiePlacement';
import { VerticalStackEngine } from './VerticalStackEngine';
import {
  SMUFL,
  accidentalAdvanceSpaces,
  accidentalInkSpaces,
  curveControlPoints,
  curvePath,
  curveSpanArch,
  drawAccidental,
  drawArpeggio,
  drawArticulation,
  drawBowing,
  drawCurve,
  drawDot,
  drawFlag,
  drawGraceSlash,
  drawNoteName,
  drawNotehead,
  drawNoteheadEnclosure,
  drawOrnament,
  drawRest,
  drawSmuflGlyph,
  drawSmuflGlyphCentred,
  drawTrillWavyLine,
  dynamicToSmufl,
  exactArchCurvature,
  flagGlyph,
  flagStemReach,
  noteheadExtents,
  restExtents,
  slurCurvatureFor,
  smuflAdvanceSpaces,
  smuflInkBox,
  smuflInkHeightSpaces,
} from './glyphs';
import { ENGRAVING_DEFAULTS } from './glyphs/engravingDefaults';
import { isMusicFontReady } from './musicFont';

/**
 * How far a tie broken by a system break runs past its notehead, in staff spaces.
 *
 * Gould (*Behind Bars* p. 64) draws such a tie as two short curves, one leaving the note at
 * the end of one system and one arriving at it on the next — the same shape an unbroken tie
 * has at each end. It is not a line stretched to the edge of the system.
 */
const BROKEN_TIE_STUB_SPACES = 2.2;

/**
 * The gap between a notehead and the tip of the tie that leaves or meets it, in staff spaces.
 *
 * Gould (*Behind Bars* p. 66) starts and ends a tie just clear of its noteheads: the gap is what
 * shows the tie belongs to the note rather than growing out of it. This used to be a flat half
 * space measured from the note's centre, which is *inside* the head — a SMuFL black notehead
 * reaches 0.59 spaces from its centre and a semibreve further still — so on every tied note the
 * curve began a tenth of a space under the ink it was supposed to stand off from.
 */
const TIE_NOTEHEAD_GAP = 0.2;
/** How far a broken slur's half may arch off the line `clearFragmentY` sets it on, in spaces. */
const FRAGMENT_ARCH_ROOM_SPACES = 1.5;

/**
 * The radius of a *niente* circle at a hairpin's point, in staff spaces.
 *
 * Small enough to read as part of the hairpin rather than as a letter o, and large enough to
 * survive a reduced part: half a space across.
 */
export const NIENTE_CIRCLE_RADIUS_SPACES = 0.25;

/** Clear air between a rest and the beam passing over it, in staff spaces. */
export const REST_UNDER_BEAM_CLEARANCE = 0.25;

/**
 * How far past the staff a rest under a beam may be moved before the beam moves instead, in
 * staff spaces. One space keeps it reading as part of the staff; further out, it reads as a
 * mark above or below it.
 */
export const REST_UNDER_BEAM_MAX_REACH = 1;

/**
 * The most a beam spanning two staves is allowed to lean, in staff spaces.
 *
 * The notes such a beam joins are an octave and more apart, so their contour is no guide: it
 * leans the way the group moves and no further. Engraved Beethoven and Chopin keep these
 * beams within a space of horizontal, and often exactly horizontal.
 */
const CROSS_STAFF_MAX_SLANT_SPACES = 1;

/** How far a beam stands from the notes that carry it, in staff spaces. */
const BEAMED_STEM_SPACES = 3.5;

/**
 * The steps, in staff spaces, a dynamic on the line between a keyboard's hands may be moved to
 * clear what stands on it: the least first, to where a slur on the stem side of the hand above
 * leaves room under it.
 */
const NUDGES = [0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 3, -3, 4, -4, 5, -5];

/**
 * Clear air between the music and a dynamic, in staff spaces — applied twice, once to reach
 * past the ink and once more to the letters' own centre.
 *
 * It has to fit inside the band the layout reserves between the two staves of a keyboard part
 * (`DYNAMIC_BAND_POSITIONS`), or the line cannot be placed clear of both hands at all and falls
 * back to splitting the difference — which is to say, to being drawn through them.
 */
const DYNAMIC_CLEARANCE_SPACES = 1;

/**
 * A chord symbol as it is printed: the flats and sharps of its root, its bass and its
 * alterations as the signs, not the letters a file types for them — "E♭", "B♭7", "F♯m7(♭5)",
 * where Brahms's lullaby printed "Eb" and "Bb7" (Gould, chord symbols).
 */
export function chordSymbolDisplay(chord: string): string {
  const sign = (accidental: string) => accidental.replace(/b/g, '♭').replace(/#/g, '♯');

  return chord
    .replace(/^([A-G])(bb|b|##|#)/, (_, root: string, acc: string) => root + sign(acc))
    .replace(/\/([A-G])(bb|b|##|#)/, (_, bass: string, acc: string) => `/${bass}${sign(acc)}`)
    .replace(/(bb|b|##|#)(?=\d)/g, (acc: string) => sign(acc));
}

/**
 * How far a printed accidental reaches past its notehead, in staff spaces — the same figures the
 * system layout reserves: a flat almost two over and half under, the rest a space and a half.
 */
function accidentalReachSpaces(
  nh: { note: { accidental?: Accidental }; resolvedAccidental?: Accidental | null },
  side: 'above' | 'below',
): number {
  const sign = nh.resolvedAccidental ?? nh.note.accidental;
  const flat =
    sign === Accidental.Flat || sign === Accidental.DoubleFlat || sign === Accidental.TripleFlat;
  if (side === 'above') return flat ? 2 : 1.5;
  return flat ? 0.5 : 1.5;
}

/** How close two pedal marks of one instrument are to count as one moment, in staff spaces. */
const PEDAL_SAME_MOMENT_SPACES = 1.5;

/** How many stretches a slur or tie is registered with the stacking engine in. */
const CURVE_BAND_SEGMENTS = 8;

/** The space left between one hairpin's end and the next one opening on the same note. */
const HAIRPIN_JOIN_GAP_SPACES = 0.5;

/**
 * How far such a beam may move off the middle of the gap to even up the stems either side.
 *
 * Bounded so that whatever places the dynamics between the staves can say where the beam will
 * be before it is drawn — see `crossStaffBeamBand`.
 */
const CROSS_STAFF_BALANCE_SPACES = 0.75;

const PEDAL_DOWN_PATH_1 =
  'M22.95,4.75Q20.65,3.65 18.15,3.15L18.25,2.4Q23,3 27.2,5.6Q31.35,8.2 31.45,13Q31.4,14.8 30.1,16.45Q28.8,18.1 26.65,18.25Q23.95,17.95 23.2,15.4L19.25,18.2Q18.35,18.7 17.6,17.95L16.6,16.65L16.05,15.4L12.3,18.25Q11.55,18 11.4,16.9Q10.7,15.15 9.05,14.25L7.05,16.5Q5.55,18.05 4.4,18.25Q3.8,18.35 3.65,17.65Q3.75,16.4 5.25,15.35Q6.75,14.3 7.85,13.75Q9.55,12.8 9.65,11.1L9.2,9.85L7,7.05Q6.6,6.6 6.6,6L7.65,4.05Q8.6,2.65 9.1,0.75Q6.8,0.85 4.45,2Q2.05,3.2 1.9,5.55Q1.9,7.25 3.65,7Q4.95,6.3 5,4.75L5.85,4.8Q6.1,6.7 5.2,8.05Q4.35,9.45 2.85,9.5Q1.35,9.45 0.6,8.5Q-0.15,7.55 0,6.2Q0.2,3.6 3.05,1.8Q5.85,0 9.65,0Q12.25,0.05 14.45,1.45Q16.65,2.8 16.85,5.25Q16.8,7.1 14.75,7.45Q13.25,7.4 12.3,6.4Q11.35,5.35 10.9,4.15L11.7,3.85Q12,4.5 12.65,5L14.1,5.15Q14.95,4.7 14.8,3.9Q14.45,2.45 13.1,1.7Q11.7,0.95 10.2,0.7L8.75,3.8Q8.55,4.8 9.15,5.5L11.35,8.35Q11.8,8.75 11.85,9.5Q11.75,10.45 10.95,11.55L9.5,13.55Q11.3,13.8 12.25,14.35L14.35,15.4L15.8,14.5Q15.55,12.55 16.45,10.5Q17.35,8.45 19.7,8.1Q21.5,8.3 21.65,10Q21.35,11.4 20.2,12.35Q19.1,13.35 17.85,14.05L18.55,15.45Q19.05,16.1 19.9,16.25Q21.75,15.95 22.95,4.75M25.3,11.2Q24.95,12.55 24.95,13.45Q24.85,14.8 25.55,16Q26.25,17.2 27.25,17.05Q28.75,16.65 28.7,13.75Q28.6,10.7 27.25,8.9Q25.65,9.85 25.3,11.2M34.9,16.75Q34.75,18.1 33.25,18.25Q31.8,18.1 31.65,16.75Q31.8,15.4 33.25,15.3Q34.75,15.4 34.9,16.75M17.6,11Q17.4,12.35 17.75,13.3Q20.35,11.55 20.1,10.5Q19.9,9.5 19.15,9.5Q17.8,9.65 17.6,11';

const PEDAL_DOWN_PATH_2 =
  'M10.65,7.65Q10.85,6.15 12.5,6.05Q14.1,6.25 14.25,7.75Q14.15,8.95 12.95,9.3L11.4,9.35Q10.25,9.65 10.45,10.7Q10.95,11.15 11.7,11.1Q12.4,10.9 12.95,10.3Q13.45,9.7 14.4,9.75Q15.95,10 16,11.4Q15.95,12.95 14.4,13.15Q13.45,13.2 12.95,12.6Q12.4,12 11.7,11.8Q10.95,11.8 10.45,12.15Q10.25,13.2 11.4,13.55L12.95,13.55Q14.15,13.95 14.25,15.15Q14.1,16.6 12.5,16.85Q10.85,16.7 10.65,15.3L10.55,14.1Q10.35,13.45 9.55,13.4Q8.1,13.4 8.3,14.6Q8.45,15.2 8.95,15.55Q9.45,15.9 9.6,16.65Q9.85,18.4 7.75,18.4Q5.9,18.4 6.15,16.65Q6.35,15.9 6.85,15.55Q7.4,15.15 7.55,14.55Q7.7,13.75 6.85,13.3Q5.65,13.2 5.45,14.05Q5.25,14.9 5.35,15.25Q5.2,16.7 3.55,16.85Q1.85,16.6 1.7,15.15Q1.8,13.95 3.15,13.55L4.6,13.5Q5.75,13.2 5.55,12.25Q5.1,11.8 4.3,11.8Q3.6,12 3.05,12.6Q2.55,13.2 1.65,13.1Q0.1,12.95 0,11.4Q0.1,10 1.65,9.75Q2.55,9.7 3.05,10.3Q3.6,10.9 4.3,11.1Q5.1,11.15 5.55,10.7Q5.75,9.65 4.6,9.35L3.15,9.25Q1.8,8.95 1.7,7.75Q1.85,6.25 3.55,6.05Q5.2,6.15 5.35,7.65Q5.25,7.95 5.45,8.8Q5.65,9.7 6.8,9.5Q7.7,9.1 7.55,8.3L6.8,7.4Q6.25,7.05 6.05,6.3Q5.85,4.5 7.9,4.4Q9.95,4.5 9.75,6.3Q9.55,7.05 9,7.4Q8.45,7.75 8.25,8.3Q8.15,9.1 9,9.5Q10.35,9.7 10.55,8.85L10.65,7.65M7.85,10.25Q6.8,10.35 6.7,11.4Q6.7,12.5 7.85,12.6Q9.1,12.6 9.3,11.4Q9.15,10.35 7.85,10.25';

/**
 * Renders notes, rests, stems, beams, and related elements.
 */
/**
 * Where a staff's dynamics sit. A grand staff shares one line *between* its two staves; a
 * vocal staff puts them above, out of the lyrics' way; everything else keeps them below.
 */
export type DynamicPlacement = {
  /**
   * Which side of the staff the dynamics live on. `between` is a grand staff's shared line,
   * which nothing is allowed to move.
   */
  mode: 'below' | 'above' | 'between';
  /**
   * The baseline, resolved once for the whole staff rather than per bar. Deriving it from
   * each measure's own content made the level step up and down from bar to bar across a
   * system; dynamics hold one level along a passage and step only when something forces it.
   */
  y: number;
  /**
   * Set where the two hands are marked differently and so keep a level each: the only way this
   * one's letters may be moved off what stands on the line, away from the other hand's level.
   */
  towards?: 'up' | 'down';
  /**
   * On the shared line between the hands: which side of this staff that line is on. A dynamic
   * whose note asks for that side stays on the line; one asking for the other goes outside.
   */
  gap?: 'above' | 'below';
};

/**
 * The side a dynamic is written on when its note chose one that is not its staff's — or
 * nothing, when the staff's own placement holds.
 */
export function dynamicSideOverride(
  chosen: 'above' | 'below' | undefined,
  placement: DynamicPlacement,
): 'above' | 'below' | undefined {
  if (!chosen) return undefined;
  if (placement.mode === 'between') return chosen === placement.gap ? undefined : chosen;
  return chosen === placement.mode ? undefined : chosen;
}

/** One mark in the above-staff stack of a single note, before it is given a place. */
type AboveElement =
  | { type: 'articulation'; value: Articulation }
  | { type: 'ornament'; value: Ornament }
  | { type: 'bowing'; value: Bowing }
  | { type: 'harmonic'; value: Harmonic }
  | { type: 'bend'; value: Bend }
  | { type: 'vibrato'; value: 'single' };

/** A staff text as drawn, in page coordinates, with the note that carries it. */
export interface StaffTextBox {
  partIndex: number;
  staffIndex: number;
  measureIndex: number;
  voiceIndex: number;
  noteIndex: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const staffNoteLayoutsCache = new WeakMap<StaffLayout, NoteLayout[]>();

function getStaffNoteLayouts(staffLayout: StaffLayout): NoteLayout[] {
  let cached = staffNoteLayoutsCache.get(staffLayout);

  if (!cached) {
    cached = [];
    const mls = staffLayout.measureLayouts;

    for (let i = 0; i < mls.length; i++) {
      const nls = mls[i].noteLayouts;
      for (let j = 0; j < nls.length; j++) cached.push(nls[j]);
    }
    staffNoteLayoutsCache.set(staffLayout, cached);
  }
  return cached;
}

export class NoteRenderer {
  /**
   * The side each slur still open at the end of a system was drawn on, so its continuation on
   * the next system keeps it. Systems are drawn in order; where one is drawn without the one
   * before, the continuation falls back to judging its own notes.
   */
  private openSlurDirections = new Map<string, 'up' | 'down'>();
  /**
   * The side a slur over mixed stems takes on the staff being drawn: away from the part's other
   * staves. Above is the rule for one staff, and on a keyboard's lower staff it arched the left
   * hand's slurs into the gap between the hands, through the shared dynamics and up into the
   * right hand's beams. Keyboard slurs go outward, away from the other hand, which is how the
   * engraver of the Moonlight Sonata's file wrote them.
   */
  private mixedStemSlurSide: 'up' | 'down' = 'up';

  /** Which way the gap between this staff and the part's other staff lies, if there is one. */
  private gapSide: 'up' | 'down' | undefined;
  private gapSibling?: StaffLayout;

  /** The horizontal extent of each dynamic on the shared line between the hands. */
  private sharedLineDynamics: { x1: number; x2: number }[] = [];

  /** The horizontal extent of slurs on the sibling staff that face into the gap between the hands. */
  private siblingGapSlurs: { x1: number; x2: number }[] = [];

  private stackEngine?: VerticalStackEngine;
  private staffY?: number;
  /** Where the staff currently being drawn puts its dynamics; see {@link DynamicPlacement}. */
  private dynamicPlacement: DynamicPlacement = { mode: 'below', y: 0 };
  /** Where the beam drawing the current note ends its stem, while that note is drawn. */
  private beamedStemEndY: number | undefined;

  /** The score's own layout, kept so `setStaffScale` can always scale from the original. */
  private readonly baseConfig: LayoutConfig;

  constructor(
    private ctx: CanvasRenderingContext2D,
    private config: LayoutConfig,
  ) {
    this.baseConfig = config;
  }

  /**
   * Draw everything that follows at this staff's own size.
   *
   * A staff engraved smaller than the score — a cue staff, an ossia — is not a matter of one
   * smaller number: its noteheads, stems, beams, clef, signatures, note spacing and stroke
   * weights all shrink together. Swapping the whole layout for one scaled to the staff is what
   * makes that true without every measurement below having to know about it.
   *
   * A staff at the score's own size gets the score's own layout object back, unchanged, so the
   * ordinary case is not merely equivalent but identical.
   */
  setStaffScale(scale: number): void {
    this.config = scaleLayoutConfig(this.baseConfig, scale);
  }

  setStackEngine(engine: VerticalStackEngine) {
    this.stackEngine = engine;
  }

  /**
   * The percussion map of the part being drawn, which decides what its noteheads look like.
   *
   * Set per staff rather than once per score, because two parts in the same system can map the
   * kit differently. Left undefined for anything that is not percussion, so a pitched note is
   * never looked up in a drum map.
   */
  setPercussionMap(map: PercussionMapEntry[] | undefined): void {
    this.percussionMap = map;
  }

  private percussionMap: PercussionMapEntry[] | undefined;

  /** Per staff, whether the last system drawn left a hairpin running into the next. */
  private hairpinCarry = new Map<string, boolean>();

  /**
   * Whether the staff being drawn belongs to a string instrument, whose notes may carry a
   * circled string number. Set per staff with the percussion map. A keyboard file carrying
   * `<string>` — the Schubert theme's first notes have one beside their fingering — printed
   * a circled numeral no pianist has a use for.
   */
  setStringInstrument(isString: boolean): void {
    this.isStringInstrument = isString;
  }

  private isStringInstrument = true;

  /** Active key signature fifths (-7..+7) for shape-note scale-degree resolution. */
  setKeyFifths(fifths: number): void {
    this.keyFifths = fifths;
  }

  private keyFifths = 0;

  /**
   * The shape to draw a notehead with.
   *
   * An explicit shape on the note always wins. Otherwise a note on a percussion staff takes
   * the shape its part's map gives the drum it names, or — when `config.shapeNotes` is enabled —
   * a pitched note takes the Aikin 7-shape or Sacred Harp 4-shape head for its scale degree.
   */
  private noteheadFor(note: Note, clef: Clef): NoteheadShape | undefined {
    if (note.notehead !== undefined) return note.notehead;
    if (clef === Clef.Percussion) {
      return resolveNotehead(note, this.percussionMap);
    }
    if (
      clef !== Clef.Tab &&
      note.pitch &&
      this.config.shapeNotes &&
      this.config.shapeNotes !== 'none'
    ) {
      const tonicStep = (((this.keyFifths * 4) % 7) + 7) % 7;
      const degree = (((note.pitch.step - tonicStep) % 7) + 7) % 7;

      if (this.config.shapeNotes === 'aikin-7') {
        const aikin: NoteheadShape[] = [
          NoteheadShape.Do,
          NoteheadShape.Re,
          NoteheadShape.Mi,
          NoteheadShape.Fa,
          NoteheadShape.So,
          NoteheadShape.La,
          NoteheadShape.Ti,
        ];
        return aikin[degree];
      }
      if (this.config.shapeNotes === 'sacred-harp-4') {
        const sacredHarp: NoteheadShape[] = [
          NoteheadShape.Fa,
          NoteheadShape.So,
          NoteheadShape.La,
          NoteheadShape.Fa,
          NoteheadShape.So,
          NoteheadShape.La,
          NoteheadShape.Mi,
        ];
        return sacredHarp[degree];
      }
    }
    return undefined;
  }

  /**
   * The dynamic level and side this staff resolved to.
   *
   * Set per measure while the notes are drawn, but `drawStaffConnections` runs later, after
   * every staff of the system has had its turn — so without this the hairpins of the *first*
   * staff would be placed from the *last* staff's baseline.
   */
  /**
   * Dynamics already printed on this system, keyed by what and where.
   *
   * Exporters routinely write one `<direction>` per voice, so a grand staff's single `mf`
   * arrives as six identical directions — two on the upper staff, four on the lower. On a
   * keyboard score every one of them is placed on the same line between the staves, so they
   * were printed on top of one another: the letters came out heavy and smudged rather than
   * doubled, which is why it reads as a font problem rather than as six marks. An engraver
   * writes the instruction once (Gould *Behind Bars* p. 100), and that is what this keeps to.
   */
  private dynamicsOnSystem = new Set<string>();

  /**
   * Where each dynamic's letters were printed on this system.
   *
   * A hairpin opening on the *same* note as its dynamic already steps around it. One opening on
   * the next note knows nothing about it, and on a close pair — the Sinfonia's `mp <` — the
   * wedge began inside the `p`. The letters are drawn in the note pass and the wedges in the
   * span pass that follows, so by then this is a complete record of them.
   */
  private dynamicSpans: { x1: number; x2: number; y: number }[] = [];

  /**
   * Where each syllable was set — the top of its line — by note and verse. The hyphen and the
   * extension line after a syllable are drawn at its height, not at the ideal verse level: where
   * the level was pushed down, or the file placed the syllable itself, they floated a space or
   * more off the words (Fauré's *Libera me*, "Li - be - ra").
   */
  private lyricTops = new Map<NoteLayout, number[]>();
  /** The rendered horizontal bounds [left, right] of each drawn syllable, by note and verse. */
  private lyricBounds = new Map<NoteLayout, { left: number; right: number }[]>();

  /** The hairpins already drawn on this system's line between a keyboard's hands. */
  private sharedLineHairpins: { x1: number; x2: number; y: number; type: HairpinType }[] = [];

  /** The words written on the staff whose spans are being drawn, and where they start. */
  private wordsOnStaff: { x: number; text: string }[] = [];

  /** Every dynamic drawn on this system: where its letters stand, on which line. */
  private drawnDynamics: { dynamic: string; x: number; y: number }[] = [];

  /** Called at the start of each system, before any of its staves are drawn. */
  beginSystem(): void {
    this.dynamicsOnSystem.clear();
    this.dynamicSpans = [];
    this.sharedLineHairpins = [];
    this.drawnDynamics = [];
    this.lyricTops.clear();
    this.lyricBounds.clear();
  }

  /**
   * A hairpin end moved clear of any dynamic printed on its own line.
   *
   * `side` says which end: a wedge's opening is pushed to the right of the letters it runs
   * into, its closing pulled to the left of them.
   */
  private clearOfDynamics(x: number, y: number, side: 'start' | 'end'): number {
    const ls = this.staffLineSpacing;
    const gap = ls * 0.5;
    let out = x;

    for (const span of this.dynamicSpans) {
      // Only the letters on this line: a dynamic under the other hand is not in the way.
      if (Math.abs(span.y - y) > ls * 1.5) continue;

      if (side === 'start') {
        if (x < span.x2 + gap && x > span.x1 - gap) out = Math.max(out, span.x2 + gap);
      } else if (x > span.x1 - gap && x < span.x2 + gap) {
        out = Math.min(out, span.x1 - gap);
      }
    }

    return out;
  }

  /**
   * A wedge that would run through a dynamic printed *inside* its span.
   *
   * `clearOfDynamics` only moves the two ends. A dynamic further in was drawn straight through:
   * Chopin's `sf < p` had the crescendo ruled across the `p`. Gould ends a hairpin at the
   * dynamic it leads to, so the wedge stops before the first one in its way — unless that one
   * stands right at the opening, in which case the wedge starts after it instead.
   */
  private clearInteriorDynamics(open: number, close: number, y: number): [number, number] {
    const ls = this.staffLineSpacing;
    const gap = ls * 0.5;
    let start = open;
    let end = Math.max(open + ls, close);

    const inside = this.dynamicSpans
      .filter((span) => Math.abs(span.y - y) <= ls * 1.5)
      .filter((span) => span.x2 > start + gap && span.x1 < end - gap)
      .sort((a, b) => a.x1 - b.x1);

    for (const span of inside) {
      if (span.x1 - start < ls * 2) start = Math.max(start, span.x2 + gap);
      else {
        end = Math.min(end, span.x1 - gap);
        break;
      }
    }

    return [start, Math.max(start + ls, end)];
  }

  setDynamicPlacement(placement: DynamicPlacement) {
    this.dynamicPlacement = placement;
  }

  private get staffLineSpacing(): number {
    return this.config.staffLineSpacing;
  }

  private get theme(): string {
    return this.config.theme || 'light';
  }

  private get musicFont(): 'Standard' | 'Leland' | 'Jazz' {
    return this.config.musicFont;
  }

  private get noteNamePlacement(): LayoutConfig['noteNamePlacement'] {
    return this.config.noteNamePlacement ?? 'none';
  }

  private get noteDotDistance(): number {
    return this.config.noteDotDistance;
  }

  private get lyricsStyle(): TextStyle {
    return this.config.lyricsStyle;
  }

  /**
   * Measure a string in the font it will actually be drawn in.
   *
   * `measureText` reports against whatever font the context is carrying, and every drawing
   * routine here sets its own inside its own save/restore — so measuring first, as the callers
   * used to, sized a box against the previously drawn glyph's font and registered a width that
   * had nothing to do with the text. `getDynamicWidth` always did this correctly; this is that
   * pattern, named.
   */
  private measureTextWidth(text: string, font: string): number {
    this.ctx.save();
    this.ctx.font = font;
    const { width } = this.ctx.measureText(text);
    this.ctx.restore();
    return width;
  }

  /**
   * Where each staff text landed on this page. Its line is only settled here, at paint time,
   * so this is the one place the editor can learn what a click on the words should hit.
   */
  readonly staffTextBoxes: StaffTextBox[] = [];

  /**
   * Every mark drawn on this page that the editor can select, with the box its ink took —
   * recorded for the same reason as `staffTextBoxes`: the stack engine only settles where a
   * mark goes at paint time. See `Markings.ts`.
   */
  readonly markingBoxes: MarkingBox[] = [];

  /** The mark the editor has selected, which is drawn in the selection colour. */
  private selectedMarking: MarkingSelection | null = null;

  setSelectedMarking(selection: MarkingSelection | null): void {
    this.selectedMarking = selection;
  }

  private activeInstrumentRange?: {
    comfortableMin: number;
    comfortableMax: number;
    absoluteMin: number;
    absoluteMax: number;
  };

  setInstrumentRange(range?: {
    comfortableMin: number;
    comfortableMax: number;
    absoluteMin: number;
    absoluteMax: number;
  }): void {
    this.activeInstrumentRange = range;
  }

  /**
   * The note each layout on the current system stands for.
   *
   * A `NoteLayout` knows its voice and index but not its part or bar, and most marks are drawn
   * from a staff-wide list of layouts where that context is gone. `indexStaff` fills this in
   * for every staff of a system before any of it is drawn.
   */
  private anchors = new WeakMap<NoteLayout, MarkingAnchor>();

  indexStaff(staffLayout: StaffLayout): void {
    for (const ml of staffLayout.measureLayouts) {
      for (const nl of getAllMeasureNoteLayouts(ml)) {
        this.anchors.set(nl, {
          partIndex: staffLayout.partIndex,
          // A note drawn on the other staff of a grand staff still belongs to its own.
          staffIndex: nl.staffIndex ?? staffLayout.staffIndex,
          measureIndex: ml.measureIndex,
          voiceIndex: nl.voiceIndex,
          noteIndex: nl.noteIndex,
        });
      }
    }
  }

  /** The colour to draw a mark in: its own, or the selection colour when it is selected. */
  private markInk(
    kind: MarkingKind,
    nl: NoteLayout,
    color: string,
    detail?: string | number,
    side?: MarkingPieceSide,
  ): string {
    const anchor = this.anchors.get(nl);
    return anchor && markingMatches(this.selectedMarking, kind, anchor, detail, side)
      ? SELECTED_MARKING_COLOR
      : color;
  }

  private activeMarkingOffset: {
    dx: number;
    dy: number;
    dxPx: number;
    dyPx: number;
  } | null = null;

  /**
   * Resolves the Engrave Mode `(dx, dy)` offset (in staff spaces and pixels) for a marking on `nl`.
   */
  private getNoteMarkingOffset(
    nl: NoteLayout,
    kind: MarkingKind,
    detail?: string | number,
  ): { dx: number; dy: number; dxPx: number; dyPx: number } {
    const offsets = nl.noteSet.markingOffsets;
    if (!offsets) return { dx: 0, dy: 0, dxPx: 0, dyPx: 0 };
    const specificKey = detail !== undefined ? `${kind}:${detail}` : kind;
    const entry = offsets[specificKey] ?? offsets[kind];
    if (!entry) return { dx: 0, dy: 0, dxPx: 0, dyPx: 0 };
    const ls = this.staffLineSpacing;
    return {
      dx: entry.dx,
      dy: entry.dy,
      dxPx: entry.dx * ls,
      dyPx: entry.dy * ls,
    };
  }

  /**
   * Executes `fn` with a canvas translation matching the marking's Engrave Mode `(dx, dy)` offset,
   * while `recordMarking` shifts the recorded hit-box and stores the unshifted anchor position.
   */
  private withNoteMarkingOffset(
    nl: NoteLayout,
    kind: MarkingKind,
    detail: string | number | undefined,
    fn: () => void,
  ): void {
    const off = this.getNoteMarkingOffset(nl, kind, detail);
    const prev = this.activeMarkingOffset;
    this.activeMarkingOffset = off;
    const hasOffset = off.dxPx !== 0 || off.dyPx !== 0;

    if (hasOffset) {
      this.ctx.save();
      this.ctx.translate(off.dxPx, off.dyPx);
    }
    try {
      fn();
    } finally {
      if (hasOffset) {
        this.ctx.restore();
      }
      this.activeMarkingOffset = prev;
    }
  }

  /** Note where a mark was drawn, so a click there can find it. */
  private recordMarking(
    kind: MarkingKind,
    nl: NoteLayout,
    x1: number,
    x2: number,
    y1: number,
    y2: number,
    detail?: string | number,
    path?: { x: number; y: number }[],
    arriving?: boolean,
    role?: MarkingBox['role'],
    extra?: Partial<Pick<MarkingBox, 'bezierPoints' | 'beamGeometry'>>,
  ): void {
    const anchor = this.anchors.get(nl);
    if (!anchor) return;

    const off = this.activeMarkingOffset ?? this.getNoteMarkingOffset(nl, kind, detail);
    const dxPx = this.activeMarkingOffset ? off.dxPx : 0;
    const dyPx = this.activeMarkingOffset ? off.dyPx : 0;
    const anchorX = (x1 + x2) / 2;
    const anchorY = (y1 + y2) / 2;

    this.markingBoxes.push({
      ...anchor,
      kind,
      ...(detail !== undefined ? { detail } : {}),
      left: Math.min(x1, x2) + dxPx,
      right: Math.max(x1, x2) + dxPx,
      top: Math.min(y1, y2) + dyPx,
      bottom: Math.max(y1, y2) + dyPx,
      ...(path
        ? {
            path:
              dxPx !== 0 || dyPx !== 0 ? path.map((p) => ({ x: p.x + dxPx, y: p.y + dyPx })) : path,
          }
        : {}),
      ...(arriving ? { arriving } : {}),
      ...(role ? { role } : {}),
      anchorX,
      anchorY,
      offsetStaffSpaces: { dx: off.dx, dy: off.dy },
      ...extra,
    });
  }

  /** `recordMarking` for a curve, boxed by the points `drawCurve` actually runs through. */
  private recordCurve(
    kind: MarkingKind,
    nl: NoteLayout,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    direction: 'up' | 'down',
    curvature: number,
    detail?: string | number,
    arriving?: boolean,
    sCurve?: boolean,
    bezierOffsets?: SlurControlOffsets,
  ): void {
    const cp = curveControlPoints(
      x1,
      y1,
      x2,
      y2,
      direction,
      this.staffLineSpacing,
      curvature,
      sCurve,
      bezierOffsets,
    );
    const path = curvePath(
      x1,
      y1,
      x2,
      y2,
      direction,
      this.staffLineSpacing,
      curvature,
      16,
      sCurve,
      bezierOffsets,
    );
    const xs = path.map((p) => p.x);
    const ys = path.map((p) => p.y);
    this.recordMarking(
      kind,
      nl,
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...ys),
      Math.max(...ys),
      detail,
      path,
      arriving,
      undefined,
      {
        bezierPoints: {
          x1: cp.x1,
          y1: cp.y1,
          cp1x: cp.cp1x,
          cp1y: cp.cp1y,
          cp2x: cp.cp2x,
          cp2y: cp.cp2y,
          x2: cp.x2,
          y2: cp.y2,
        },
      },
    );
  }

  /** An ottava's numeral and dashed line, including the hook at its far end. */
  private recordOttava(
    nl: NoteLayout,
    startX: number,
    endX: number,
    y: number,
    arriving = false,
  ): void {
    const ls = this.staffLineSpacing;
    const box = [startX, endX, y - ls * 0.9, y + ls * 0.9] as const;
    this.recordMarking('ottava', nl, ...box, undefined, undefined, arriving);
  }

  /** A palm mute's `P.M.` and the line after it — the text starts at `startX`. */
  private recordPalmMute(nl: NoteLayout, startX: number, endX: number, y: number): void {
    const ls = this.staffLineSpacing;
    const textRight =
      startX + this.measureTextWidth('P.M.', `italic bold ${ls * 0.9}px sans-serif`);
    this.recordMarking(
      'palmMute',
      nl,
      startX,
      Math.max(endX, textRight),
      y - ls * 0.6,
      y + ls * 0.6,
    );
  }

  /** The font `drawStaffTextAt` draws in. Kept here so the measurement cannot drift from it. */
  private get staffTextFont(): string {
    const family = this.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
    return `italic ${this.staffLineSpacing * 1.2}px ${family}`;
  }

  /** The font percussion sticking is drawn in. */
  private get stickingFont(): string {
    return `bold ${this.staffLineSpacing * 1.05}px sans-serif`;
  }

  /**
   * The font harmonic analysis is drawn in: lyric size (two spaces), as analytical editions set
   * it. At 1.15 spaces a numeral came out half the height of the words above it and smaller than
   * a notehead — unreadable once the page was zoomed to fit.
   */
  private get analysisFont(): string {
    return `italic ${this.staffLineSpacing * 2}px serif`;
  }

  /** The font `drawChordSymbolAt` draws in, at the scale it is drawn at. */
  private chordSymbolFont(scale: number = 1.0): string {
    const family = this.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
    // 1.8 spaces, near the lyrics' two: at 1.2 a chord symbol was smaller than a notehead and
    // the hardest thing on a lead sheet to read, though it is the thing a player reads first.
    return `bold ${this.staffLineSpacing * scale * CHORD_SYMBOL_SPACES}px ${family}`;
  }

  /** The font `drawLyricAt` draws in. */
  private get lyricFont(): string {
    return lyricFontOf(this.config);
  }

  /**
   * Stacking order outward from the notehead.
   *
   * Staccato and staccatissimo sit closest, then tenuto — in portato the dot goes *inside*
   * the line, which giving both the same rank left to the order they happened to arrive in.
   */
  private static ARTICULATION_PRIORITY: Record<string, number> = {
    [Articulation.Staccato]: 0,
    [Articulation.Staccatissimo]: 0,
    [Articulation.Spiccato]: 0,
    [Articulation.Tenuto]: 1,
    [Articulation.Accent]: 2,
    [Articulation.SoftAccent]: 2,
    [Articulation.Stress]: 2,
    [Articulation.Unstress]: 2,
    [Articulation.Marcato]: 3,
    [Articulation.Fermata]: 10, // Furthest
  };

  /**
   * Which category of the stack an above-staff note mark belongs to.
   *
   * The fermata is the reason this is a function and not a lookup on `type`: it arrives as an
   * articulation and belongs at the fermata's rank, outside the ornaments and bowing signs
   * rather than in among the dots.
   */
  private static aboveCategory(el: AboveElement): StackCategory {
    switch (el.type) {
      case 'articulation':
        return el.value === Articulation.Fermata ? 'fermata' : 'articulation';
      case 'ornament':
        return 'ornament';
      case 'bowing':
        return 'bowing';
      default:
        return 'technical';
    }
  }

  private parseTremolo(
    ornament?: Ornament,
  ): { measured: boolean; strokes: number; buzz?: boolean } | null {
    if (!ornament) return null;
    // The buzz roll sits where a tremolo's strokes would, as a Z.
    if (ornament === Ornament.BuzzRoll) return { measured: false, strokes: 1, buzz: true };

    const match = ornament.match(/^tremolo(?:-measured)?-(\d)$/);

    if (match) {
      const strokes = Math.max(1, Math.min(4, parseInt(match[1], 10) || 3));
      return {
        measured: ornament.includes('measured'),
        strokes,
      };
    }

    if (ornament === Ornament.Tremolo) {
      return { measured: false, strokes: 3 };
    }

    return null;
  }

  private get defaultColor(): string {
    return this.theme === 'dark' ? '#f8fafc' : '#000';
  }

  /**
   * Register a note's noteheads, stems, ledger lines, and accidentals with the stackEngine
   * so that decorations, articulations, and marks in any voice can avoid them.
   */
  registerNoteStructuralOccupancy(noteLayout: NoteLayout, isBeamed: boolean = false): void {
    if (!this.stackEngine || !noteLayout.noteSet.notes || noteLayout.noteSet.notes.length === 0) {
      return;
    }

    const { noteSet, x, stemTopY, noteheadLayouts } = noteLayout;
    const firstNote = noteSet.notes[0];

    // A rest that is not drawn is not in the way. A file's hidden rests — the second voice's
    // placeholders in a Pathétique bar — were reserved as crotchet rests over the notes, and a
    // slur ending on the note under one was lifted two spaces into the empty air above it.
    // (A hidden notehead still draws its stem, so a hidden note keeps its claim.)
    if (isUndrawnRest(noteLayout)) return;

    const noteScale = firstNote.isGrace
      ? this.config.graceNoteScale
      : firstNote.isCue
        ? this.config.cueNoteScale
        : 1;
    const actualLs = this.staffLineSpacing * noteScale;
    const ls = this.staffLineSpacing;

    const barsRest = noteSet.isRest && noteLayout.isWholeBarRest === true;
    if (barsRest && this.config.hideEmptyMeasureRests) return;
    const drawnRestDuration = barsRest
      ? noteSet.duration === Duration.Longa
        ? Duration.Longa
        : noteSet.duration === Duration.Breve
          ? Duration.Breve
          : Duration.Whole
      : noteSet.duration;
    const restNeedsHang =
      barsRest &&
      noteSet.duration !== Duration.Whole &&
      noteSet.duration !== Duration.Breve &&
      noteSet.duration !== Duration.Longa &&
      !restPlacedByFile(firstNote, noteLayout.lineCount);
    // Drawn as a semibreve or breve rest, so hung where one hangs on this staff — from where the
    // layout set the rest's own value.
    const restY = restNeedsHang
      ? stemTopY -
        restLineOffset(noteSet.duration, noteLayout.lineCount, actualLs) +
        restLineOffset(drawnRestDuration, noteLayout.lineCount, actualLs)
      : stemTopY;

    const allX = [x, ...noteheadLayouts.map((nh) => nh.x)];
    const allY: number[] = [stemTopY, noteLayout.stemBottomY, ...noteheadLayouts.map((nh) => nh.y)];

    if (this.beamedStemEndY !== undefined) allY.push(this.beamedStemEndY);

    if (noteSet.isRest) {
      const e = restExtents(drawnRestDuration, actualLs);
      allX.push(x + e.left, x + e.right);
      allY.push(restY + e.top, restY + e.bottom);
    }

    if (
      noteSet.duration !== Duration.Whole &&
      noteSet.duration !== Duration.Breve &&
      noteSet.duration !== Duration.Longa &&
      !isBeamed
    ) {
      allX.push(noteLayout.stemX);
    }

    const accidentalBoxes: { x1: number; x2: number; y1: number; y2: number }[] = [];

    noteheadLayouts.forEach((nh) => {
      const e = noteheadExtents(
        nh.note.duration,
        this.noteheadFor(nh.note, noteLayout.clef) ?? NoteheadShape.Normal,
        actualLs,
      );
      allX.push(nh.x + e.left, nh.x + e.right);
      allY.push(nh.y + e.top, nh.y + e.bottom);

      // An accidental is its own box, in its own column left of the head. Folded into the
      // note's rectangle, a flat's height stood over the notehead too, and a slur starting on a
      // B flat was lifted over the top of the flat — two spaces off its note.
      const printed =
        nh.accidentalX !== undefined
          ? printedAccidental(nh.note, nh.resolvedAccidental)
          : undefined;

      if (nh.accidentalX !== undefined && printed) {
        const reach = accidentalInkSpaces(printed);
        const halfWidth = ((accidentalAdvanceSpaces(printed) ?? 1) / 2) * actualLs;
        accidentalBoxes.push({
          x1: nh.accidentalX - halfWidth,
          x2: nh.accidentalX + halfWidth,
          y1: nh.y + reach.top * actualLs,
          y2: nh.y + reach.bottom * actualLs,
        });
      }
      if (Math.abs(nh.staffPosition) >= NoteRenderer.firstLedgerPosition(noteLayout.lineCount)) {
        const ledgerWidth = actualLs * 1.6;
        allX.push(nh.x - ledgerWidth / 2);
        allX.push(nh.x + ledgerWidth / 2);
      }
    });

    const buffer = actualLs * 0.3;
    const minX = Math.min(...allX) - buffer;
    const maxX = Math.max(...allX) + buffer;

    noteheadLayouts.forEach((nh) => {
      if (Math.abs(nh.staffPosition) >= NoteRenderer.firstLedgerPosition(noteLayout.lineCount)) {
        const staffY = nh.y + (nh.staffPosition * ls) / 2;

        if (nh.staffPosition >= 6) {
          const topLedgerY = staffY - (Math.floor(nh.staffPosition / 2) * 2 * ls) / 2;
          allY.push(topLedgerY);
        } else if (nh.staffPosition <= -6) {
          const bottomLedgerY = staffY - (Math.ceil(nh.staffPosition / 2) * 2 * ls) / 2;
          allY.push(bottomLedgerY);
        }
      }
    });

    const validY = allY.filter((y): y is number => y !== undefined && Number.isFinite(y));
    if (validY.length === 0) return;

    const minY = Math.min(...validY);
    const maxY = Math.max(...validY);

    this.stackEngine.registerOccupancy(minX, maxX, minY, maxY, 'note', false, noteLayout);
    for (const box of accidentalBoxes) {
      this.stackEngine.registerOccupancy(box.x1, box.x2, box.y1, box.y2, 'note', false, noteLayout);
    }
  }

  /**
   * Draw a single note with stem
   */
  drawNoteSet(
    noteLayout: NoteLayout,
    isBeamed: boolean = false,
    lyricsYOffset: number = 6.5,
    forcedDynamicY?: number,
    measuredPairs?: Set<NoteLayout>,
  ): void {
    const { noteSet, x, stemTopY, noteheadLayouts } = noteLayout;

    if (!noteSet.notes || noteSet.notes.length === 0) return;

    const firstNote = noteSet.notes[0];
    const color = firstNote.color || this.defaultColor;
    const noteScale = firstNote.isGrace
      ? this.config.graceNoteScale
      : firstNote.isCue
        ? this.config.cueNoteScale
        : 1;
    const actualLs = this.staffLineSpacing * noteScale;
    const ls = this.staffLineSpacing;
    // A bar's rest is drawn with the semibreve rest whatever the metre (Gould p. 160): it says
    // the bar is silent rather than counting a duration out, and the dots that would spell that
    // duration go with it. A silent bar of 3/8 used to be set with a dotted crotchet rest, which
    // reads as a rest that happens to fill the bar. Resolved here rather than at the draw call,
    // because the box registered with the stacking engine has to describe the glyph that is
    // actually drawn — a semibreve rest's box is a different shape, and a space higher.
    const barsRest = noteSet.isRest && noteLayout.isWholeBarRest === true;
    const drawnRestDuration = barsRest
      ? noteSet.duration === Duration.Longa
        ? Duration.Longa
        : noteSet.duration === Duration.Breve
          ? Duration.Breve
          : Duration.Whole
      : noteSet.duration;

    // Where the rest is drawn from.
    //
    // The semibreve rest hangs *under the second line from the top* (Gould p. 148) rather than
    // being anchored on the middle line like every other rest, and `NoteLayout` already hangs
    // it there — but only when the rest's *written* duration is a semibreve. A bar's rest in
    // any other metre is written as some other duration and only becomes a semibreve rest at
    // the moment it is drawn, by the substitution above, so it was anchored on the middle line
    // and set a space low. It overlaps nothing there, which is why no collision pass has ever
    // seen it; a silent bar of 3/8 is the case.
    //
    // A file that positions its own rest — MusicXML's `display-step` or `default-y`, which
    // `NoteLayout` has already resolved into this y — is left where it asked to be.
    const restNeedsHang =
      barsRest &&
      noteSet.duration !== Duration.Whole &&
      noteSet.duration !== Duration.Breve &&
      noteSet.duration !== Duration.Longa &&
      !restPlacedByFile(firstNote, noteLayout.lineCount);
    // Drawn as a semibreve or breve rest, so hung where one hangs on this staff — from where the
    // layout set the rest's own value.
    const restY = restNeedsHang
      ? stemTopY -
        restLineOffset(noteSet.duration, noteLayout.lineCount, actualLs) +
        restLineOffset(drawnRestDuration, noteLayout.lineCount, actualLs)
      : stemTopY;

    if (noteSet.isRest) {
      // Hidden by the user, printed once for every voice by the voice that keeps it,
      // or suppressed in empty measures while handwriting with a stylus.
      if (
        firstNote.noteheadDisplay?.hidden ||
        noteLayout.restSharedWithVoice !== undefined ||
        (barsRest && this.config.hideEmptyMeasureRests)
      ) {
        return;
      }

      // Render at stemTopY (which defaults to staffY in layout).
      drawRest(this.ctx, x, restY, drawnRestDuration, actualLs, color);

      if (firstNote.dotCount > 0 && !barsRest) {
        // Dot next to rest
        let rOffset = actualLs * 0.6;
        if (noteSet.duration === Duration.Sixteenth) rOffset = actualLs * 0.8;
        else if (noteSet.duration === Duration.ThirtySecond) rOffset = actualLs * 1.0;
        else if (noteSet.duration === Duration.SixtyFourth) rOffset = actualLs * 1.2;
        else if (noteSet.duration === Duration.OneHundredTwentyEighth) rOffset = actualLs * 1.4;
        else if (noteSet.duration === Duration.TwoHundredFiftySixth) rOffset = actualLs * 1.4;

        // The dot goes in the space above the rest, measured from the line the rest is
        // actually drawn on rather than from the middle line it was anchored to.
        const dotY = restY - actualLs * 0.5;

        for (let i = 0; i < firstNote.dotCount; i++) {
          const currentDistance = this.noteDotDistance + i * 0.4;
          drawDot(this.ctx, x + rOffset, dotY, actualLs, currentDistance, color);
        }
      }
    } else {
      // Draw structural note components first
      for (const nh of noteheadLayouts) {
        if (noteLayout.clef === Clef.Tab && nh.note.fret !== undefined) {
          // A dead note has no fret worth reading — tab writes an X on the string.
          this.drawFretNumber(
            noteLayout.x,
            nh.y,
            nh.note.deadNote ? 'X' : String(nh.note.fret),
            actualLs,
            color,
          );
        } else {
          // Draw ledger lines
          if (
            Math.abs(nh.staffPosition) >= NoteRenderer.firstLedgerPosition(noteLayout.lineCount) &&
            !nh.note.noteheadDisplay?.hidden
          ) {
            // The staff's own spacing, not the note's: a grace note is drawn small on a
            // full-size staff, and this is recovering where that staff's middle line is.
            const staffY = nh.y + (nh.staffPosition * ls) / 2;
            const head = noteheadExtents(
              nh.note.duration,
              this.noteheadFor(nh.note, noteLayout.clef) ?? NoteheadShape.Normal,
              actualLs,
            );
            this.drawLedgerLines(
              nh.x,
              nh.staffPosition,
              staffY,
              noteLayout.lineCount,
              head.right - head.left,
            );
          }
          // A hidden notehead keeps its duration, and so its spacing, beam and
          // playback — it simply isn't drawn. Its ledger lines would give it
          // away, so they are skipped above too.
          if (!nh.note.noteheadDisplay?.hidden) {
            let headColor = nh.note.color || color;

            if (
              !nh.note.color &&
              !firstNote.color &&
              this.config.showRangeWarnings &&
              this.activeInstrumentRange &&
              nh.note.pitch &&
              noteLayout.clef !== Clef.Percussion
            ) {
              const midi = nh.note.pitch.midiNumber;

              if (
                midi < this.activeInstrumentRange.absoluteMin ||
                midi > this.activeInstrumentRange.absoluteMax
              ) {
                headColor = '#dc2626'; // Red: physically unplayable on instrument
              } else if (
                midi < this.activeInstrumentRange.comfortableMin ||
                midi > this.activeInstrumentRange.comfortableMax
              ) {
                headColor = '#d97706'; // Amber: extreme professional register
              }
            }
            drawNotehead(
              this.ctx,
              nh.x,
              nh.y,
              nh.note.duration,
              actualLs,
              headColor,
              this.noteheadFor(nh.note, noteLayout.clef),
            );
            this.drawNoteNameLabel(nh, actualLs, headColor);
            this.drawNoteheadEnclosureFor(nh, actualLs, headColor);
          }
        }
      }
      if (
        noteSet.duration !== Duration.Whole &&
        noteSet.duration !== Duration.Breve &&
        noteSet.duration !== Duration.Longa &&
        !isBeamed
      ) {
        this.drawStemAndFlags(noteLayout, actualLs, color, measuredPairs);
      }
    }

    this.registerNoteStructuralOccupancy(noteLayout, isBeamed);

    if (!noteSet.isRest) {
      // Draw decorations which will now use the stackEngine and aware of the note's own structural elements
      this.drawNoteheadDecorations(noteLayout, actualLs, color);
    }

    // Calculate staffY (approximate)

    // Calculate staffY (approximate from notehead layouts average or stem middle)
    const refNh = noteheadLayouts[0];
    const staffYLine = refNh ? refNh.y + (refNh.staffPosition * ls) / 2 : stemTopY;

    this.drawGuitarTechniqueMarks(noteLayout, staffYLine, actualLs, color);
    this.drawArticulationsAndOrnaments(noteLayout, staffYLine, actualLs, color);
    this.drawNoteNamesBeside(noteLayout, staffYLine, color);
    this.drawTextComponents(noteLayout, staffYLine, color, lyricsYOffset, forcedDynamicY);
    this.drawChordAndFretboard(noteLayout, staffYLine);
    this.drawArpeggioBlock(noteLayout, color);
  }

  /**
   * The note's name inside its notehead, when `noteNamePlacement` puts it there — `E` or `Mi`,
   * in the reader's `noteNameStyle`.
   *
   * Rests have no pitch to name, and a slash notehead is deliberately pitchless
   * — writing a letter in either would be saying something the notation does not
   * mean. Everything else takes its name from its own spelling.
   */
  private drawNoteNameLabel(nh: NoteheadLayout, actualLs: number, color: string): void {
    if (this.noteNamePlacement !== 'notehead') return;

    const note = nh.note;
    if (note.isRest || !note.pitch || note.notehead === NoteheadShape.Slash) return;

    const name = stepName(note.pitch.step, this.config.noteNameStyle ?? 'alphabetical');

    drawNoteName(
      this.ctx,
      nh.x,
      nh.y,
      name,
      note.duration,
      actualLs,
      color,
      this.config.theme === 'dark' ? '#1e293b' : '#fff',
    );
  }

  /**
   * The names of a note's pitches above or below it, when `noteNamePlacement` asks for that.
   *
   * Drawn once the note's own marks — articulations, ornaments, fermata — have claimed their
   * places, and registered as `noteName`, so everything spanning notes (slurs, dynamics, chord
   * symbols, lyrics) then stacks outside the names. The name starts just off the staff rather
   * than on its lines, and the stack engine carries it past whatever of the note reaches
   * further: a stem, a ledger line, a staccato.
   *
   * A chord lists its pitches top to bottom, the way they sit on the staff. The geometry is
   * `NoteNameLabels`', which the layout reserves room from.
   */
  private drawNoteNamesBeside(noteLayout: NoteLayout, staffYLine: number, color: string): void {
    const placement = this.noteNamePlacement;
    if (placement !== 'above' && placement !== 'below') return;
    if (this.config.scoreType === 'chordChart') return;

    const names = noteNameLines(
      noteLayout.noteSet,
      noteLayout.clef,
      this.config.noteNameStyle ?? 'alphabetical',
    );
    if (names.length === 0) return;

    const ls = this.staffLineSpacing;
    const font = noteNameFont(ls);
    const lineHeight = ls * NOTE_NAME_LINE_SPACES;
    const height = lineHeight * names.length;
    const gap = ls * NOTE_NAME_GAP_SPACES;
    const width = Math.max(...names.map((name) => this.measureTextWidth(name, font) || ls));
    const x = noteLayout.x;
    const rowOffset =
      (Math.max(1, noteLayout.lineCount) - 1) * 0.5 * ls + NOTE_NAME_ROW_SPACES * ls;

    // For `above` the engine's y is the name block's bottom edge; for `below`, its top edge.
    const side = placement === 'above' ? 'above' : 'below';
    const idealY = side === 'above' ? staffYLine - rowOffset - gap : staffYLine + rowOffset + gap;
    const y =
      this.stackEngine?.getAvailableY(
        x - width / 2,
        x + width / 2,
        idealY,
        height,
        side,
        'noteName',
        gap,
      ) ?? idealY;
    const top = side === 'above' ? y - height : y;

    this.ctx.save();
    this.ctx.font = font;
    this.ctx.fillStyle = color;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    names.forEach((name, i) => this.ctx.fillText(name, x, top + lineHeight * (i + 0.5)));
    this.ctx.restore();

    this.stackEngine?.registerOccupancy(
      x - width / 2,
      x + width / 2,
      top,
      top + height,
      'noteName',
    );
  }

  /** Parentheses or brackets around a notehead, per `NoteheadDisplay`. */
  private drawNoteheadEnclosureFor(nh: NoteheadLayout, actualLs: number, color: string): void {
    const display = nh.note.noteheadDisplay;
    if (!display) return;

    // Parentheses win when both are set, matching how `AccidentalGlyphs`
    // resolves the same pair.
    if (display.parenthesized) {
      drawNoteheadEnclosure(this.ctx, nh.x, nh.y, actualLs, color, 'parenthesis');
    } else if (display.bracketed) {
      drawNoteheadEnclosure(this.ctx, nh.x, nh.y, actualLs, color, 'bracket');
    }
  }

  private drawNoteheadDecorations(noteLayout: NoteLayout, actualLs: number, color: string): void {
    const ls = this.staffLineSpacing;

    // Augmentation dots line up in one column clear of the whole chord (Behind Bars). Placing
    // each dot relative to its own notehead made a chord's dots zig-zag wherever a head was
    // displaced across the stem by a second.
    const dotColumnX =
      Math.max(noteLayout.x, ...noteLayout.noteheadLayouts.map((nh) => nh.x)) + actualLs * 0.15;

    // A dot on a line-note moves into the space above. Two notes a second apart both want
    // that same space, so the lower of the pair goes into the space *below* instead — each
    // dot ends up in its own space rather than on top of its neighbour's.
    const dotPositions = new Map<NoteheadLayout, number>();

    for (const nh of noteLayout.noteheadLayouts) {
      const onLine = Math.abs(nh.staffPosition) % 2 === 0;
      dotPositions.set(nh, onLine ? nh.staffPosition + 1 : nh.staffPosition);
    }

    const takenPositions = new Set<number>();
    // Bottom-up, so a clash pushes the lower note down and leaves the upper one where the
    // simple rule put it.
    const ascending = [...noteLayout.noteheadLayouts].sort(
      (a, b) => a.staffPosition - b.staffPosition,
    );

    for (let i = ascending.length - 1; i >= 0; i--) {
      const nh = ascending[i];
      let position = dotPositions.get(nh)!;

      if (takenPositions.has(position)) position -= 2;
      dotPositions.set(nh, position);
      takenPositions.add(position);
    }

    const dotYFor = (nh: NoteheadLayout): number =>
      nh.y + ((nh.staffPosition - dotPositions.get(nh)!) * actualLs) / 2;

    for (const nh of noteLayout.noteheadLayouts) {
      const note = nh.note;

      const accidentalToDraw = printedAccidental(nh.note, nh.resolvedAccidental);

      if (accidentalToDraw) {
        const accX = nh.accidentalX !== undefined ? nh.accidentalX : noteLayout.x - actualLs * 1.2;
        drawAccidental(
          this.ctx,
          accX,
          nh.y,
          accidentalToDraw,
          actualLs,
          color,
          accidentalDisplayOf(nh),
        );
      }

      // Never on tablature: the staff line already identifies the string. This also
      // cleans up scores saved before the importer stopped inferring the flag.
      if (
        note.string !== undefined &&
        note.isStringCircled &&
        this.isStringInstrument &&
        noteLayout.clef !== Clef.Tab
      ) {
        this.drawCircledString(nh.x - actualLs * 1.5, nh.y, note.string, actualLs, color);
      }

      if (note.dotCount > 0) {
        const dotY = dotYFor(nh);

        for (let i = 0; i < note.dotCount; i++) {
          const currentDistance = this.noteDotDistance + i * 0.4;
          drawDot(this.ctx, dotColumnX, dotY, actualLs, currentDistance, color);
        }
      }
    }

    /*
     * The fingering, after every head is drawn, in the chord's own order: a stack of numbers
     * reads like the chord it fingers, the top note's number on top. Over the staff that is the
     * lowest note first, nearest the staff; under it the highest. Taken in the heads' own order
     * both ways, the left hand's 1-3-5 under a chord was printed 5-3-1.
     */
    const fingered = noteLayout.noteheadLayouts.filter((nh) => nh.note.fingering !== undefined);
    const sideOf = (nh: (typeof fingered)[number]): 'above' | 'below' =>
      nh.note.fingeringPlacement ??
      (noteLayout.activeVoices > 1
        ? noteLayout.voiceIndex < noteLayout.activeVoices / 2
          ? 'above'
          : 'below'
        : noteLayout.stemDirection === StemDirection.Up
          ? 'below'
          : 'above');
    fingered.sort((a, b) =>
      sideOf(a) === 'below' ? b.staffPosition - a.staffPosition : a.staffPosition - b.staffPosition,
    );

    for (const nh of fingered) {
      const note = nh.note;
      if (note.fingering === undefined) continue;

      /*
       * Which side of the note the fingering is written on.
       *
       * With one voice it goes on the notehead side, opposite the stem. With two it goes on
       * the outside of the texture instead — above the upper voice, below the lower (Gould
       * *Behind Bars* p. 139) — because the inside is where the other voice is. The
       * single-voice rule put the upper voice's fingering below its own note, which on a
       * keyboard score is directly on top of the left hand's chord, and the stack engine
       * could not save it: the other voice had not been drawn yet, so there was nothing
       * registered there to avoid.
       */
      // The file's side first, where it gives one: Lemoine's left-hand chords are fingered
      // under the staff, and set over them they stood in the right hand's way.
      const fDir = sideOf(nh);

      let fY = nh.y + (fDir === 'below' ? ls * 1.8 : -ls * 1.8);

      if (this.stackEngine) {
        /*
         * The number is drawn centred on what it is given, and registered centred below; the
         * stack engine places an *edge* — the top of a mark going down, the bottom of one
         * going up. Handing it the centre asked it to clear only half the glyph, so a
         * fingering stepped under a chord came to rest with its upper half back inside the
         * notehead it had just been moved off.
         */
        const half = ls * 0.5;
        const edge = fDir === 'below' ? fY - half : fY + half;
        const placed = this.stackEngine.getAvailableY(
          noteLayout.x - ls * 0.6,
          noteLayout.x + ls * 0.6,
          edge,
          ls,
          fDir,
          'fingering',
          ls * 0.2, // Increased padding
        );

        fY = fDir === 'below' ? placed + half : placed - half;
      }

      // Inside the staff, in a space: stacked straight under a chord at the top of the bass
      // staff, a children's study's left-hand 1-2-5 had its 2 struck through by a line. A number is
      // under a space tall, so it moves on, away from its note, to the middle of the next one.
      const top = nh.y + (nh.staffPosition * ls) / 2 - ((noteLayout.lineCount - 1) / 2) * ls;
      const bottom = top + (noteLayout.lineCount - 1) * ls;

      if (fY > top && fY < bottom) {
        const spaces = (fY - top) / ls - 0.5;
        const space = fDir === 'below' ? Math.ceil(spaces - 1e-6) : Math.floor(spaces + 1e-6);
        fY = top + (space + 0.5) * ls;
      }

      // Fingering belongs to one note of a chord, so it is known by that note's place.
      const pitchIndex = noteLayout.noteSet.notes.indexOf(note);
      this.withNoteMarkingOffset(noteLayout, 'fingering', pitchIndex, () => {
        this.drawFingering(
          noteLayout.x,
          fY,
          note.fingering!,
          ls,
          this.markInk('fingering', noteLayout, color, pitchIndex),
        );
        this.recordMarking(
          'fingering',
          noteLayout,
          noteLayout.x - ls * 0.6,
          noteLayout.x + ls * 0.6,
          fY - ls * 0.5,
          fY + ls * 0.5,
          pitchIndex,
        );
      });

      if (this.stackEngine) {
        this.stackEngine.registerOccupancy(
          noteLayout.x - ls * 0.6,
          noteLayout.x + ls * 0.6,
          fY - ls * 0.5,
          fY + ls * 0.5,
          'fingering',
        );
      }
    }
  }

  /**
   * A grace note's flag. Its own frame so the library audit's ink probe can tell it from a
   * principal's: a grace note's slur is drawn across its flag (Gould p. 125), which is a
   * collision anywhere else.
   */
  private drawGraceFlag(
    stemX: number,
    flagY: number,
    stemDirection: StemDirection,
    duration: Duration,
    ls: number,
    color: string,
  ): void {
    drawFlag(this.ctx, stemX, flagY, stemDirection, duration, ls, color);
  }

  private drawStemAndFlags(
    noteLayout: NoteLayout,
    actualLs: number,
    color: string,
    measuredPairs?: Set<NoteLayout>,
  ): void {
    const { noteSet, stemX, stemTopY, stemBottomY, stemDirection } = noteLayout;
    const firstNote = noteSet.notes[0];

    // An engraved flag of a short value stacks its extra tails *past* its attachment point, so
    // the flag is hung that far inside the stem's end: the outermost tail then finishes at the
    // tip. How far is the glyph's own business, so it is measured rather than tabulated — and
    // it is zero for a quaver, which is why an ordinary flag is untouched.
    //
    // The layout has already lengthened the stem for the extra tails (`calculateNoteLayout`),
    // and reserved the staff's room up to that tip. This used to lengthen the stem by the
    // overshoot again *and* hang the flag from the new end, so the tails went out a second
    // overshoot beyond that: a hemidemisemiquaver's flag finished some five spaces past
    // anything the layout knew about, on the staff below.
    const reach = noteSet.isBeamable()
      ? flagStemReach(noteSet.duration, stemDirection, actualLs)
      : 0;

    const stemColor = this.markInk('stem', noteLayout, color);
    this.drawStem(stemX, stemTopY, stemBottomY, stemDirection, actualLs, stemColor);
    if (firstNote.articulations?.includes(Articulation.Sprechstimme)) {
      this.drawSprechstimmeCross(stemX, stemTopY, stemBottomY, actualLs, stemColor);
    }
    this.recordMarking(
      'stem',
      noteLayout,
      stemX - actualLs * 0.4,
      stemX + actualLs * 0.4,
      stemTopY - actualLs * 0.3,
      stemBottomY + actualLs * 0.3,
      stemDirection,
    );

    // This runs only for a note no beam was drawn for, so a beamable one gets its flag —
    // whatever group id it happens to carry. Testing the id instead left a note in a group of
    // one with neither beam nor flag, which is what an imported `<beam>begin</beam>` with no
    // matching `end` produces.
    if (noteSet.isBeamable()) {
      const flagY = stemDirection === 'up' ? stemTopY + reach : stemBottomY - reach;

      if (firstNote.isGrace) {
        this.drawGraceFlag(stemX, flagY, stemDirection, noteSet.duration, actualLs, color);
      } else {
        drawFlag(this.ctx, stemX, flagY, stemDirection, noteSet.duration, actualLs, color);
      }
    }

    const shouldDrawGraceSlash =
      firstNote.isGrace && (firstNote.grace?.slash ?? noteSet.duration === Duration.Eighth);

    if (shouldDrawGraceSlash) {
      const slashY = stemDirection === 'up' ? stemTopY : stemBottomY;
      drawGraceSlash(this.ctx, stemX, slashY, stemDirection, actualLs, color);
    }

    const tremolo = this.parseTremolo(firstNote.ornament);

    if (tremolo) {
      const isPair = measuredPairs && measuredPairs.has(noteLayout);

      if (!tremolo.measured || !isPair) {
        const flagClear = noteSet.isBeamable() ? reach + actualLs * 0.8 : 0;
        const topY = stemDirection === 'up' ? stemTopY + flagClear : stemTopY;
        const bottomY = stemDirection === 'up' ? stemBottomY : stemBottomY - flagClear;
        this.drawStemTremolo(
          noteLayout,
          tremolo.strokes,
          actualLs,
          color,
          topY,
          bottomY,
          tremolo.buzz,
        );
      }
    }
  }

  private drawArticulationsAndOrnaments(
    noteLayout: NoteLayout,
    staffYLine: number,
    actualLs: number,
    color: string,
  ): void {
    const { noteSet, x, stemTopY, stemBottomY, stemDirection } = noteLayout;
    const firstNote = noteSet.notes[0];
    const ls = this.staffLineSpacing;

    const suppressed = new Set(noteLayout.suppressedArticulations ?? []);
    const rawArticulations = firstNote.articulations || [];
    const articulations = rawArticulations.filter(
      (art) => !suppressed.has(art) && art !== Articulation.Sprechstimme,
    );
    const aboveArticulations: Articulation[] = [];
    const belowArticulations: Articulation[] = [];

    const forcedAboveBelow = firstNote.placement?.aboveBelow;

    articulations.forEach((art) => {
      if (
        art === Articulation.Fermata ||
        art === Articulation.Caesura ||
        art === Articulation.BreathMark ||
        // The marcato wedge and technical stopped/open/snap-pizzicato signs are always above,
        // whichever way the stem points (Behind Bars pp. 388, 406).
        art === Articulation.Marcato ||
        art === Articulation.Stopped ||
        art === Articulation.Open ||
        art === Articulation.SnapPizzicato ||
        art === Articulation.ThumbPosition ||
        art === Articulation.SulPonticello ||
        art === Articulation.SulTasto ||
        art === Articulation.Choke ||
        art === Articulation.BeaterSoftYarn ||
        art === Articulation.BeaterHardYarn ||
        art === Articulation.BeaterWood ||
        art === Articulation.BeaterMetal ||
        art === Articulation.BeaterWireBrush ||
        art === Articulation.BeaterSoftTimpani ||
        art === Articulation.BeaterHand ||
        art === Articulation.PictSuspendedCymbal ||
        art === Articulation.PictTamTam ||
        art === Articulation.PictTriangle ||
        art === Articulation.PictWoodBlock ||
        art === Articulation.HarpDamped ||
        art === Articulation.HalfStopped ||
        art === Articulation.MuteStraight ||
        art === Articulation.MuteCup ||
        art === Articulation.MuteHarmon
      ) {
        aboveArticulations.push(art);
      } else if (forcedAboveBelow === 'above') {
        aboveArticulations.push(art);
      } else if (forcedAboveBelow === 'below') {
        belowArticulations.push(art);
      } else if (noteLayout.activeVoices > 1) {
        // Multi-voice: articulations should go on the stem side for outer voices,
        // and notehead side for inner voices to avoid collisions between voices.
        const isOuter =
          noteLayout.voiceIndex === 0 || noteLayout.voiceIndex === noteLayout.activeVoices - 1;

        if (isOuter) {
          if (stemDirection === StemDirection.Up) aboveArticulations.push(art);
          else belowArticulations.push(art);
        } else {
          // Inner voice: place on notehead side
          if (stemDirection === StemDirection.Up) belowArticulations.push(art);
          else aboveArticulations.push(art);
        }
      } else if (stemDirection === StemDirection.Up) {
        belowArticulations.push(art);
      } else {
        aboveArticulations.push(art);
      }
    });

    // Articulations sit close to the note they belong to, inside the staff when there is room
    // (Behind Bars). Forcing every above-placed mark clear of the top line — as this did —
    // sent a staccato on a stem-down note a long way from its own notehead, and did so
    // asymmetrically, since the below-staff path had no equivalent rule. Collisions are the
    // stack engine's job, not this offset's.
    const safeAboveBaseY = stemTopY - ls * 0.6;
    const staffTopLineY = staffYLine - 2 * ls;
    const staffBottomLineY = staffYLine + 2 * ls;

    /**
     * Where a mark that must clear the staff starts from.
     *
     * The rule above is right for articulations and wrong for everything else in the stack. A
     * trill or a fermata belongs above the top line whatever the stem is doing; anchoring it
     * to `stemTopY` put it between the staff lines on any stem-up note low in the staff, where
     * it is simply unreadable.
     */
    const clearOfStaffY = (side: 'above' | 'below'): number =>
      side === 'above'
        ? Math.min(safeAboveBaseY, staffTopLineY - ls * 0.6)
        : Math.max(stemBottomY + ls, staffBottomLineY + ls * 0.6);

    /**
     * Move a mark outward to the centre of the next staff space.
     *
     * A staccato dot centred on a staff line reads as a smudge. Only the small marks that
     * belong in a space are snapped, and only while they are still within the staff — once a
     * mark is clear of the staff there is no space to sit in and it simply needs clearance.
     *
     * Outward, never to the nearest: this runs *after* the stack engine has found the mark a
     * clear level, so snapping toward the staff would put it back into space the engine had
     * just said was taken — and the snapped position is what gets registered, so the mistake
     * would propagate to whatever stacked on top of it. Rounding away from the staff lands in
     * a space just the same and can only increase the clearance.
     */
    const snapToSpace = (
      y: number,
      articulation: Articulation,
      side: 'above' | 'below',
    ): number => {
      const inSpaces: Articulation[] = [
        Articulation.Staccato,
        Articulation.Staccatissimo,
        Articulation.Tenuto,
        Articulation.Spiccato,
      ];
      if (!inSpaces.includes(articulation)) return y;

      const position = ((staffYLine - y) * 2) / ls;
      // Spaces are the odd staff positions; above the staff is the positive direction.
      const step = (position - 1) / 2;
      const snapped = (side === 'above' ? Math.ceil(step) : Math.floor(step)) * 2 + 1;
      // In the staff, and among the note's own ledger lines, which are staff lines too for it:
      // *Asturias*'s left-hand dots under notes two ledger lines down were set on the second.
      const heads = noteLayout.noteheadLayouts.map((nh) => nh.staffPosition);
      const ledgerReach = Math.max(
        4,
        ...heads.map((p) => (side === 'above' ? p : -p)).map((p) => Math.floor(p / 2) * 2),
      );
      if (Math.abs(snapped) > ledgerReach + 1) return y;

      let candidateY = staffYLine - (snapped * ls) / 2;

      if (this.stackEngine) {
        const occ = this.stackEngine.getAvailableY(
          x - ls * 0.6,
          x + ls * 0.6,
          candidateY,
          ls * 0.8,
          side,
          'articulation',
          ls * 0.2,
        );

        if (side === 'above' ? occ < candidateY : occ > candidateY) {
          candidateY = occ;
        }
      }

      return candidateY;
    };

    const aboveElements: AboveElement[] = [];

    const uniqueAbove = [...new Set(aboveArticulations)];

    uniqueAbove.forEach((art) => aboveElements.push({ type: 'articulation', value: art }));
    const tremolo = this.parseTremolo(firstNote.ornament);

    /*
     * An ornament goes over the note — except where the file puts it under, or where the note
     * is the lowest of several voices with its stem down. There, as with its articulations, the
     * mark goes on the stem side (Behind Bars): set over the note it lands on the voice above.
     * Bach's D major Sinfonia had the alto's mordent drawn through the soprano's notehead.
     */
    const ornamentBelow =
      !!firstNote.ornament &&
      !tremolo &&
      forcedAboveBelow !== 'above' &&
      (forcedAboveBelow === 'below' ||
        (noteLayout.activeVoices > 1 &&
          noteLayout.voiceIndex > 0 &&
          noteLayout.voiceIndex === noteLayout.activeVoices - 1 &&
          stemDirection === StemDirection.Down));

    if (firstNote.ornament && !tremolo && !ornamentBelow) {
      aboveElements.push({ type: 'ornament', value: firstNote.ornament });
    }
    if (firstNote.bowing) aboveElements.push({ type: 'bowing', value: firstNote.bowing });
    if (firstNote.harmonic) aboveElements.push({ type: 'harmonic', value: firstNote.harmonic });
    if (firstNote.bend) aboveElements.push({ type: 'bend', value: firstNote.bend });
    if (firstNote.vibrato === 'single') aboveElements.push({ type: 'vibrato', value: 'single' });

    // Outward in the order `STACK_PRIORITY` states, not in the order the marks were collected.
    // The two tables this replaces disagreed about the fermata: `ARTICULATION_PRIORITY` put it
    // furthest out *among articulations*, and then `ELEMENT_PRIORITY` placed the articulations
    // as a group innermost — so a fermata over a trilled note came out underneath the trill.
    // Within one category the finer table still decides: staccato inside tenuto inside accent.
    aboveElements.sort((a, b) => {
      const rankA = stackRank(NoteRenderer.aboveCategory(a));
      const rankB = stackRank(NoteRenderer.aboveCategory(b));
      if (rankA !== rankB) return rankA - rankB;
      if (a.type === 'articulation' && b.type === 'articulation') {
        return (
          (NoteRenderer.ARTICULATION_PRIORITY[a.value] ?? 0) -
          (NoteRenderer.ARTICULATION_PRIORITY[b.value] ?? 0)
        );
      }
      return 0;
    });

    aboveElements.forEach((el) => {
      // An articulation may sit inside the staff, in a space. An ornament, a fermata, a
      // bowing sign, or a technical stopped/open/snap-pizzicato sign is read as a label for
      // the note and always clears the top line.
      const insideStaffAllowed =
        el.type === 'articulation' &&
        el.value !== Articulation.Fermata &&
        el.value !== Articulation.Stopped &&
        el.value !== Articulation.Open &&
        el.value !== Articulation.SnapPizzicato;
      // A breath mark and a caesura are not marks on the note at all: they interrupt the line
      // after it, and belong at the top of the staff whatever the stem is doing — the comma
      // just above the top line, the caesura straddling it (Gould pp. 138–139). Anchored to
      // the stem like the rest, they drifted a space or two higher on every stem-up note.
      const staffAnchored =
        el.type === 'articulation' &&
        (el.value === Articulation.BreathMark || el.value === Articulation.Caesura);
      const baseY = staffAnchored
        ? staffTopLineY
        : insideStaffAllowed
          ? safeAboveBaseY
          : clearOfStaffY('above');

      const category = NoteRenderer.aboveCategory(el);

      let markX = x;
      let y = baseY;
      let elementHeight = ls * 0.8;
      let elementWidth = ls * 1.2;
      // Most of these are centred on the note; a trill runs to the right of it, so the box
      // is described by its edges rather than by a width around a centre.
      let elementLeft = -ls * 0.6;
      let elementRight = ls * 0.6;

      if (el.type === 'articulation') {
        if (el.value === Articulation.Fermata) {
          elementHeight = ls * 1.5;
          elementLeft = -ls * 1.1;
          elementRight = ls * 1.1;
        } else if (el.value === Articulation.Caesura) {
          markX = x + ls * 1.2;
          elementHeight = ls * 1.2;
          elementLeft = -ls * 0.8;
          elementRight = ls * 0.8;
          const flagRight = this.flagRightX(noteLayout);

          if (flagRight !== undefined && noteLayout.stemDirection === StemDirection.Up) {
            markX = Math.max(markX, flagRight - elementLeft + ls * 0.2);
          }
        } else if (el.value === Articulation.BreathMark) {
          markX = x + ls * 1.4;
          elementHeight = ls * 1.0;
          elementLeft = -ls * 0.4;
          elementRight = ls * 0.4;
          const flagRight = this.flagRightX(noteLayout);

          if (flagRight !== undefined && noteLayout.stemDirection === StemDirection.Up) {
            markX = Math.max(markX, flagRight - elementLeft + ls * 0.2);
          }
        }
      } else if (el.type === 'bend') {
        elementWidth = ls * 2.5;
        elementHeight = ls * 1.5;
        elementLeft = -elementWidth / 2;
        elementRight = elementWidth / 2;
      } else if (el.type === 'vibrato') {
        elementWidth = ls * 2.0;
        elementLeft = -elementWidth / 2;
        elementRight = elementWidth / 2;
      } else if (el.type === 'bowing') {
        // The engraved signs: about a notehead wide, as tall as the font draws them — the up-bow
        // is near two spaces, and claimed at one and a bit, a segno over the bar was set on its
        // point.
        const glyph = el.value === Bowing.DownBow ? SMUFL.stringsDownBow : SMUFL.stringsUpBow;
        const inkBox = isMusicFontReady() ? smuflInkBox(glyph) : undefined;
        elementHeight = inkBox ? Math.max(ls * 1.2, (inkBox.bottom - inkBox.top) * ls) : ls * 1.2;
        elementLeft = -ls * 0.65;
        elementRight = ls * 0.65;
      } else if (el.type === 'ornament') {
        // The union of the ornament shapes, with the trill's wavy tail on the right. An
        // accidental above the sign is part of it and has to be inside the box, or whatever
        // stacks next comes down on top of it.
        const isMordent = el.value === Ornament.Mordent || el.value === Ornament.InvertedMordent;
        elementHeight = firstNote.ornamentDetails?.accidentalMarks?.length ? ls * 3.4 : ls * 1.7;
        elementLeft = isMordent ? -ls * 1.5 : -ls * 1.0;
        elementRight =
          el.value === Ornament.Trill && !firstNote.ornamentDetails?.wavyLine
            ? ls * 2.7
            : isMordent
              ? ls * 1.5
              : ls * 1.0;
      }

      if (this.stackEngine) {
        y = this.stackEngine.getAvailableY(
          markX + elementLeft,
          markX + elementRight,
          baseY,
          elementHeight,
          'above',
          category,
          ls * 0.4,
        );
      }

      // Each mark is selected on its own: an accent can go and leave the staccato under it.
      const markKind: MarkingKind = el.type;
      const markDetail = el.type === 'articulation' ? el.value : undefined;
      const ink = this.markInk(markKind, noteLayout, color, markDetail);

      if (el.type === 'articulation') {
        y = snapToSpace(y, el.value, 'above');
      }

      const bottomReach =
        el.type === 'articulation' && el.value === Articulation.Caesura ? ls * 1.1 : ls * 0.2;

      this.withNoteMarkingOffset(noteLayout, markKind, markDetail, () => {
        if (el.type === 'articulation') {
          drawArticulation(
            this.ctx,
            markX,
            y,
            el.value,
            'down',
            actualLs,
            ink,
            this.musicFont,
            firstNote.fermataShape,
          );
        } else if (el.type === 'ornament') {
          drawOrnament(
            this.ctx,
            markX,
            y,
            el.value,
            ls,
            ink,
            this.musicFont,
            firstNote.ornamentDetails,
          );
          this.drawOrnamentAccidentalMarks(
            markX,
            y,
            actualLs,
            ink,
            firstNote.ornamentDetails?.accidentalMarks,
          );
        } else if (el.type === 'bowing') {
          drawBowing(this.ctx, markX, y, el.value, ls, true, ink);
        } else if (el.type === 'harmonic') {
          this.drawHarmonicCircle(markX, y, ink);
        } else if (el.type === 'bend') {
          this.drawBend(markX, y, el.value, ink);
        } else if (el.type === 'vibrato') {
          this.drawVibratoSegment(markX - ls, markX + ls, y, ink);
        }

        this.recordMarking(
          markKind,
          noteLayout,
          markX + elementLeft,
          markX + elementRight,
          y - elementHeight,
          y + bottomReach,
          markDetail,
        );
      });

      if (this.stackEngine) {
        this.stackEngine.registerOccupancy(
          markX + elementLeft,
          markX + elementRight,
          y - elementHeight,
          y + (el.type === 'articulation' && el.value === Articulation.Caesura ? ls * 1.1 : 0),
          category,
        );
      }
    });

    if (ornamentBelow && firstNote.ornament) {
      const height = firstNote.ornamentDetails?.accidentalMarks?.length ? ls * 3.4 : ls * 1.7;
      const left = -ls * 1.0;
      const right =
        firstNote.ornament === Ornament.Trill && !firstNote.ornamentDetails?.wavyLine
          ? ls * 2.7
          : ls * 1.0;
      const top = this.stackEngine
        ? this.stackEngine.getAvailableY(
            x + left,
            x + right,
            clearOfStaffY('below'),
            height,
            'below',
            'ornament',
            ls * 0.4,
          )
        : clearOfStaffY('below');
      // Drawn from its bottom edge, as over the staff.
      const y = top + height;
      const ink = this.markInk('ornament', noteLayout, color);

      this.withNoteMarkingOffset(noteLayout, 'ornament', undefined, () => {
        drawOrnament(
          this.ctx,
          x,
          y,
          firstNote.ornament!,
          ls,
          ink,
          this.musicFont,
          firstNote.ornamentDetails,
        );
        this.drawOrnamentAccidentalMarks(
          x,
          y,
          actualLs,
          ink,
          firstNote.ornamentDetails?.accidentalMarks,
        );
        this.recordMarking('ornament', noteLayout, x + left, x + right, top, y + ls * 0.2);
      });
      this.stackEngine?.registerOccupancy(x + left, x + right, top, y, 'ornament');
    }

    const uniqueBelow = [...new Set(belowArticulations)];
    const sortedBelowArticulations = uniqueBelow.sort(
      (a, b) =>
        (NoteRenderer.ARTICULATION_PRIORITY[a] ?? 0) - (NoteRenderer.ARTICULATION_PRIORITY[b] ?? 0),
    );

    sortedBelowArticulations.forEach((articulation) => {
      let y = stemBottomY + ls;
      const elementHeight = ls * 0.8;
      const elementWidth = ls * 1.2;

      if (this.stackEngine) {
        y = this.stackEngine.getAvailableY(
          x - elementWidth / 2,
          x + elementWidth / 2,
          stemBottomY + ls,
          elementHeight,
          'below',
          articulation === Articulation.Fermata ? 'fermata' : 'articulation',
          ls * 0.4,
        );
      }

      y = snapToSpace(y, articulation, 'below');
      this.withNoteMarkingOffset(noteLayout, 'articulation', articulation, () => {
        drawArticulation(
          this.ctx,
          x,
          y,
          articulation,
          'up',
          actualLs,
          this.markInk('articulation', noteLayout, color, articulation),
          this.musicFont,
          firstNote.fermataShape,
        );
        this.recordMarking(
          'articulation',
          noteLayout,
          x - elementWidth / 2,
          x + elementWidth / 2,
          y - ls * 0.2,
          y + elementHeight,
          articulation,
        );
      });

      if (this.stackEngine) {
        this.stackEngine.registerOccupancy(
          x - elementWidth / 2,
          x + elementWidth / 2,
          y,
          y + elementHeight,
          articulation === Articulation.Fermata ? 'fermata' : 'articulation',
        );
      }
    });
  }

  private drawTextComponents(
    noteLayout: NoteLayout,
    staffYLine: number,
    color: string,
    lyricsYOffset: number,
    _forcedDynamicY?: number,
  ): void {
    const { noteSet, x } = noteLayout;
    const firstNote = noteSet.notes[0];
    const ls = this.staffLineSpacing;

    // Lyrics and chord symbols are not drawn here. Both need one level for the whole system,
    // which cannot be found while the notes are still being drawn one at a time — see
    // `drawStaffLevels`, which runs once every note on the staff has registered.

    // Percussion sticking: which hand plays the note. Sits above the staff,
    // where a drummer reads it without it colliding with the rhythm below.
    if (firstNote.sticking) {
      const width = this.measureTextWidth(firstNote.sticking, this.stickingFont) || ls;
      const height = ls * 1.2;
      const idealY = staffYLine - ls * 3.6;
      let y = idealY;

      if (this.stackEngine) {
        y = this.stackEngine.getAvailableY(
          x - width / 2,
          x + width / 2,
          idealY,
          height,
          'above',
          'words',
          ls * 0.3,
        );
      }

      this.ctx.save();
      this.ctx.fillStyle = this.markInk('sticking', noteLayout, color);
      this.ctx.font = this.stickingFont;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(firstNote.sticking, x, y - height / 2);
      this.ctx.restore();
      this.recordMarking('sticking', noteLayout, x - width / 2, x + width / 2, y - height, y);

      this.stackEngine?.registerOccupancy(x - width / 2, x + width / 2, y - height, y, 'words');
    }

    // Figured bass: the stacked figures under a bass note. Drawn below the
    // staff and below any lyrics, since both compete for the same space.
    if (firstNote.figuredBass?.length) {
      const figures = firstNote.figuredBass;
      const figureSize = ls * 1.1;
      const lineHeight = ls * 1.25;
      let figureY = staffYLine + ls * (lyricsYOffset - 1.2);

      const figuresTop = figureY;

      this.ctx.save();
      this.ctx.fillStyle = this.markInk('figuredBass', noteLayout, color);
      this.ctx.font = `${figureSize}px serif`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';

      for (const figure of figures) {
        if (this.stackEngine) {
          figureY = this.stackEngine.getAvailableY(
            x - figureSize,
            x + figureSize,
            figureY,
            lineHeight,
            'below',
            'figuredBass',
            ls * 0.2,
          );
        }
        this.ctx.fillText(figure, x, figureY);
        this.stackEngine?.registerOccupancy(
          x - figureSize,
          x + figureSize,
          figureY,
          figureY + lineHeight,
          'figuredBass',
        );
        figureY += lineHeight;
      }
      this.ctx.restore();
      this.recordMarking(
        'figuredBass',
        noteLayout,
        x - figureSize,
        x + figureSize,
        figuresTop - lineHeight / 2,
        figureY,
      );
    }

    // Staff text is placed in drawStaffConnections, once every note in the
    // staff has registered its occupancy — see drawStaffTexts.

    // Dynamics are placed in drawStaffConnections (via drawStaffDynamics), once slurs and
    // tuplets have registered their occupancy — ensuring dynamics step outside slurs
    // according to StackPriority (Behind Bars p. 113-114).

    // Roman-numeral analysis is drawn with the staff's spans, last — see `drawStaffAnalysis`.
  }

  /**
   * How far below the staff line a chord chart's lyrics sit, in staff spaces.
   *
   * Chord and diagram are drawn as a stack centred on the staff line, so the words have to
   * clear whatever that stack reaches down to — otherwise the lyric lands on top of the
   * fretboard grid.
   */
  private chordChartLyricOffset(noteLayout: NoteLayout, fallback: number): number {
    const firstNote = noteLayout.noteSet.notes[0];
    if (!firstNote) return fallback;

    // Mirrors the geometry in drawChordAndFretboard.
    const scale = 1.5;
    let totalHeight = 0;
    if (firstNote.fretboardDiagram) totalHeight += scale * 5;
    if (firstNote.chord) {
      totalHeight += scale * 1.5;
      if (firstNote.fretboardDiagram) totalHeight += scale * 1.5;
    }

    return Math.max(fallback, totalHeight / 2 + 1.4);
  }

  private drawChordAndFretboard(
    noteLayout: NoteLayout,
    staffYLine: number,
    measureLeftX?: number,
  ): void {
    const { noteSet, x, stemTopY, noteheadLayouts } = noteLayout;
    const firstNote = noteSet.notes[0];
    const ls = this.staffLineSpacing;

    if (firstNote.fretboardDiagram || firstNote.chord) {
      if (this.config.scoreType === 'chordChart') {
        // The chords are what a chart is read for: well over a staff's chord size.
        const scale = 1.7;
        const scaledLs = ls * scale;
        const diagramHeight = scaledLs * 5;
        const diagramWidth = scaledLs * 4;
        const chordHeight = scaledLs * 1.5;

        let totalHeight = 0;

        if (firstNote.fretboardDiagram) {
          totalHeight += diagramHeight;
        }
        if (firstNote.chord) {
          totalHeight += chordHeight;
          if (firstNote.fretboardDiagram) {
            totalHeight += scaledLs * 1.5; // padding
          }
        }

        let currentY = staffYLine + totalHeight / 2;

        if (firstNote.fretboardDiagram) {
          let drawX = x;

          if (measureLeftX !== undefined) {
            const minX = measureLeftX + ls * 0.4 + diagramWidth / 2;

            if (drawX < minX) {
              drawX = minX;
            }
          }
          this.drawFretboardDiagramAt(drawX, currentY, firstNote.fretboardDiagram, scale);
          currentY -= diagramHeight + scaledLs * 1.5;
        }

        if (firstNote.chord) {
          let drawX = x;
          this.ctx.save();
          this.ctx.font = this.chordSymbolFont(scale);
          // What is drawn (B♭, not Bb), so the symbol clears the barline it starts against.
          const chordWidth =
            this.ctx.measureText(chordSymbolDisplay(firstNote.chord)).width || scaledLs * 3;
          this.ctx.restore();

          if (measureLeftX !== undefined) {
            const minX = measureLeftX + ls * 1.6 + chordWidth / 2;

            if (drawX < minX) {
              drawX = minX;
            }
          }
          this.drawChordSymbolAt(drawX, currentY, firstNote.chord, scale);
        }
        return;
      }

      const topOfNotes =
        noteheadLayouts.length > 0 ? Math.min(...noteheadLayouts.map((nh) => nh.y)) : stemTopY;
      const idealBaseY = Math.min(topOfNotes, staffYLine - ls * 2) - ls * 2;

      let currentY = idealBaseY;

      if (firstNote.fretboardDiagram) {
        const diagramHeight = ls * 5;
        const diagramWidth = ls * 4;

        if (this.stackEngine) {
          currentY = this.stackEngine.getAvailableY(
            x - diagramWidth / 2,
            x + diagramWidth / 2,
            currentY,
            diagramHeight,
            'above',
            'chordSymbol',
            ls * 0.5,
          );
        }

        this.drawFretboardDiagramAt(
          x,
          currentY,
          firstNote.fretboardDiagram,
          1,
          this.markInk('fretboard', noteLayout, this.defaultColor),
        );
        this.recordMarking(
          'fretboard',
          noteLayout,
          x - diagramWidth / 2,
          x + diagramWidth / 2,
          currentY - diagramHeight,
          currentY,
        );

        if (this.stackEngine) {
          this.stackEngine.registerOccupancy(
            x - diagramWidth / 2,
            x + diagramWidth / 2,
            currentY - diagramHeight,
            currentY,
            'chordSymbol',
          );
        }
        currentY -= ls * 1.5; // Padding for possible chord symbol above diagram
      }

      // The chord symbol itself is drawn by `drawStaffLevels`, once every note on the staff
      // has registered: symbols run on one line across a system, and that line cannot be
      // found while the notes are still being drawn one at a time. Only the fretboard
      // diagram, which belongs to its own note, stays here.
    }
  }

  private drawArpeggioBlock(noteLayout: NoteLayout, color: string): void {
    const { noteSet, x, stemTopY, noteheadLayouts } = noteLayout;
    const firstNote = noteSet.notes[0];
    const ls = this.staffLineSpacing;

    if (firstNote.arpeggio) {
      const topY =
        noteheadLayouts.length > 0 ? Math.min(...noteheadLayouts.map((nh) => nh.y)) : stemTopY;
      const bottomY =
        noteheadLayouts.length > 0 ? Math.max(...noteheadLayouts.map((nh) => nh.y)) : stemTopY;
      drawArpeggio(
        this.ctx,
        x - ls * 1.5,
        topY - ls * 0.5,
        bottomY + ls * 0.5,
        ls,
        this.markInk('arpeggio', noteLayout, color),
        firstNote.arpeggio,
      );
      this.recordMarking(
        'arpeggio',
        noteLayout,
        x - ls * 2.1,
        x - ls * 0.9,
        topY - ls * 0.5,
        bottomY + ls * 0.5,
      );
      // The squiggle stands beside the chord, not above or below it, so what it claims is a
      // column of its own — enough that a mark on the previous note does not land in it.
      this.stackEngine?.registerOccupancy(
        x - ls * 2.1,
        x - ls * 0.9,
        topY - ls * 0.5,
        bottomY + ls * 0.5,
        'note',
      );
    }
  }

  /**
   * Draw beams connecting notes in a beam group
   */
  drawBeamGroup(
    noteLayouts: NoteLayout[],
    lyricsYOffset: number = 6.5,
    forcedDynamicY?: number,
    measuredPairs?: Set<NoteLayout>,
    /**
     * Set when the group spans two staves. Its notes are deliberately far apart vertically,
     * so the slant cap and the minimum-stem correction — both of which assume one staff — are
     * skipped: the beam sits where the two hands put it and each stem runs to meet it.
     */
    crossStaff: boolean = false,
    allStaffNotes: NoteLayout[] = [],
  ): void {
    // A beam may now carry a rest through the middle of a beat, so the notes are separated
    // from the group here: rests take no stem and contribute nothing to the slope, but the
    // beam still spans over them. `autoBeam` guarantees the group begins and ends on a note.
    const soundingNotes = noteLayouts.filter((nl) => !nl.noteSet.isRest);
    const beamedNotes = noteLayouts.filter((nl) => !nl.noteSet.isRest || nl.noteSet.stemlet);
    if (soundingNotes.length < 1 || beamedNotes.length < 2) return;

    // Check if grace notes
    const firstSounding = soundingNotes[0];
    const lastSounding = soundingNotes[soundingNotes.length - 1];
    const firstNote = firstSounding.noteSet.notes[0];
    const groupScale = firstNote.isGrace
      ? this.config.graceNoteScale
      : firstNote.isCue
        ? this.config.cueNoteScale
        : 1;
    const ls = this.staffLineSpacing * groupScale;
    const first = beamedNotes[0];
    const last = beamedNotes[beamedNotes.length - 1];

    const direction = firstSounding.stemDirection;
    // Scaled by the group's own size so a cue or grace-note beam thins with its notes.
    const beamScale = groupScale;
    const beamThickness = this.config.beamThickness * beamScale;
    const beamGap = this.config.beamSpacing * beamScale;

    const staffLs = this.staffLineSpacing;

    /**
     * The middle line of the staff a note is written on, recovered from the note itself.
     *
     * A beam group is handed to this routine as a flat list; nothing in it says which staff
     * each note came from. A notehead knows its own position on its staff, which is all that
     * is needed to put the middle line back.
     */
    const staffMiddleOf = (nl: NoteLayout): number => {
      const nh = nl.noteheadLayouts[0];
      return nh ? nh.y + (nh.staffPosition * staffLs) / 2 : nl.y;
    };

    const middles = soundingNotes.map(staffMiddleOf);
    const upperMiddle = Math.min(...middles);
    const lowerMiddle = Math.max(...middles);
    /** Two staves really are involved — not one staff whose notes merely range widely. */
    const spansStaves = crossStaff && lowerMiddle - upperMiddle > staffLs * 4;

    /**
     * Which way a note stems when the group spans two staves.
     *
     * Gould (*Behind Bars* p. 316): the beam is set in the gap between the staves, so the
     * upper staff's notes stem *down* to it and the lower staff's stem *up*. The group's
     * single direction is the one-staff answer, and using it for both sides is what sent
     * every stem of this figure the same way.
     */
    const stemDirOf = (nl: NoteLayout): 'up' | 'down' => {
      if (!spansStaves) return direction;
      const middle = staffMiddleOf(nl);
      return middle - upperMiddle < lowerMiddle - middle ? 'down' : 'up';
    };

    /** A stem stands on the right of its notehead going up and on the left going down. */
    const stemXOf = (nl: NoteLayout): number => {
      if (nl.noteSet.isRest) return nl.x;
      if (!spansStaves) return nl.stemX;
      const side = stemDirOf(nl) === 'up' ? 1 : -1;
      return nl.x + side * staffLs * this.config.stemXOffset;
    };

    /** The notehead a stem leaves from — its centre, on the side the beam is. */
    const stemAnchorY = (nl: NoteLayout): number => {
      const ys = nl.noteheadLayouts.map((nh) => nh.y);

      if (!spansStaves || ys.length === 0) {
        return direction === 'up' ? nl.stemBottomY : nl.stemTopY;
      }

      return stemDirOf(nl) === 'up' ? Math.max(...ys) : Math.min(...ys);
    };

    const getStemEndY = (nl: NoteLayout) => (direction === 'up' ? nl.stemTopY : nl.stemBottomY);

    // Initial endpoints based on standard stem lengths
    let startY = getStemEndY(firstSounding);
    let endY = getStemEndY(lastSounding);

    const run = stemXOf(last) - stemXOf(first);

    // How many beams this group carries. Needed *before* the clearance check below, because
    // the beams stack toward the noteheads and so eat into the stem.
    const getLevel = (duration: Duration): number => {
      if (duration === Duration.Sixteenth) return 1;
      if (duration === Duration.ThirtySecond) return 2;
      if (duration === Duration.SixtyFourth) return 3;
      if (duration === Duration.OneHundredTwentyEighth) return 4;
      if (duration === Duration.TwoHundredFiftySixth) return 5;
      return 0;
    };

    const explicitBeamLevels = noteLayouts.map((nl) => nl.noteSet.beamLevels);
    // A break the writer asked for in the app outranks the levels a file came with: those were
    // written before the break existed, and would silently undo it.
    const hasManualBreak = noteLayouts.some(
      (nl) => nl.breaksSecondaryBeams && nl.noteSet.secondaryBeamBreak,
    );
    const hasExplicitBeamLevels =
      !hasManualBreak && explicitBeamLevels.some((levels) => levels !== undefined);

    let maxExplicitLevel = 1;

    if (hasExplicitBeamLevels) {
      explicitBeamLevels.forEach((levels) => {
        if (!levels) return;
        Object.keys(levels).forEach((key) => {
          const level = parseInt(key, 10);

          if (Number.isFinite(level) && level > maxExplicitLevel) {
            maxExplicitLevel = level;
          }
        });
      });
    }

    // Explicit levels are 1-based; the duration-derived ones are 0-based.
    const beamCount = hasExplicitBeamLevels
      ? maxExplicitLevel
      : Math.max(...beamedNotes.map((nl) => getLevel(nl.noteSet.duration))) + 1;

    // --- Slant (Behind Bars) ---
    //
    // A beam's slant is not whatever the outer notes happen to imply, nor a gradient clamped
    // after the fact. Gould (*Behind Bars* p. 17) reads it off the *interval* between the
    // first and last notes of the group, and the answer is one of a handful of values: a
    // second slants a quarter space, a third or fourth a half, a fifth or sixth a whole one,
    // a seventh or octave one and a half, wider than that two. Snapping the raw drop to the
    // nearest of those values, as this did, gave an ascending sixth a space and a half — the
    // arithmetic's answer rounded, not the engraver's.
    const MAX_SLANT_SPACES = 2;
    // Indexed by the interval in staff steps: 0 = unison, 1 = second, 2 = third, and so on.
    const SLANT_BY_INTERVAL = [0, 0.25, 0.5, 0.5, 1, 1, 1.5, 1.5, 1.5];
    // A short group should not reach the full slant either; this is the old gradient cap,
    // kept as a second limit.
    const MAX_GRADIENT = 0.2;

    const rawRise = endY - startY;

    if (spansStaves) {
      /*
       * The beam goes in the gap between the two staves (Gould p. 316), not from one staff's
       * notes to the other's. Following the notes gave this figure a beam that rose six and a
       * half spaces across three notes and cut diagonally through the upper staff.
       *
       * The slant stays shallow: the notes a cross-staff beam joins are an octave and more
       * apart, so their contour is no guide at all. It leans the way the group moves and no
       * further than a space, which is what the engraved Beethoven and Chopin editions use.
       */
      // The facing edges of the two staves: the upper one's bottom line, the lower one's top.
      const bandTop = upperMiddle + staffLs * 2;
      const bandBottom = lowerMiddle - staffLs * 2;
      const mid = (bandTop + bandBottom) / 2;

      const lean =
        Math.sign(rawRise) * Math.min(Math.abs(rawRise), staffLs * CROSS_STAFF_MAX_SLANT_SPACES);

      startY = mid - lean / 2;
      endY = mid + lean / 2;

      /*
       * Then moved off centre until the shortest stem on each side is the same.
       *
       * Gould (p. 317) asks for stems of comparable length either side of a cross-staff beam.
       * The middle of the gap is only the right place when the two hands sit symmetrically in
       * it; on this figure the upper staff's notes hang well below their staff, so centring
       * alone gave them stems of two spaces against three and a bit underneath.
       */
      const beamAtX = (x: number) => ((endY - startY) / (run || 1)) * (x - stemXOf(first)) + startY;

      let shortestAbove = Infinity;
      let shortestBelow = Infinity;

      for (const nl of soundingNotes) {
        const reach = beamAtX(stemXOf(nl)) - stemAnchorY(nl);
        if (stemDirOf(nl) === 'down') shortestAbove = Math.min(shortestAbove, reach);
        else shortestBelow = Math.min(shortestBelow, -reach);
      }

      if (Number.isFinite(shortestAbove) && Number.isFinite(shortestBelow)) {
        const limit = staffLs * CROSS_STAFF_BALANCE_SPACES;
        const shift = Math.max(-limit, Math.min(limit, (shortestBelow - shortestAbove) / 2));
        startY += shift;
        endY += shift;
      }

      // Whatever the slant, the beam and the beams stacked under it stay clear of both staves.
      const stackDepth = (beamCount - 1) * (beamThickness + beamGap);
      const clear = staffLs * 0.75;
      const highest = Math.min(startY, endY);
      const lowest = Math.max(startY, endY) + stackDepth;
      const overflowTop = bandTop + clear - highest;
      const overflowBottom = lowest - (bandBottom - clear);

      if (overflowTop > 0) {
        startY += overflowTop;
        endY += overflowTop;
      } else if (overflowBottom > 0) {
        startY -= overflowBottom;
        endY -= overflowBottom;
      }
    } else if (crossStaff) {
      endY = startY + rawRise;
    } else {
      // The notehead the beam is nearest on each outer note — the top one of a chord under an
      // up-stem beam, the bottom one over a down-stem beam.
      const beamSidePosition = (nl: NoteLayout): number | undefined => {
        const heads = nl.noteheadLayouts;
        if (heads.length === 0) return undefined;

        return heads.reduce(
          (best, head) =>
            direction === 'up'
              ? Math.max(best, head.staffPosition)
              : Math.min(best, head.staffPosition),
          direction === 'up' ? -Infinity : Infinity,
        );
      };

      const firstPosition = beamSidePosition(firstSounding);
      const lastPosition = beamSidePosition(lastSounding);
      const interval =
        firstPosition !== undefined && lastPosition !== undefined
          ? Math.round(Math.abs(lastPosition - firstPosition))
          : Math.round(Math.abs(rawRise) / (ls / 2));
      const byInterval =
        interval < SLANT_BY_INTERVAL.length ? SLANT_BY_INTERVAL[interval] : MAX_SLANT_SPACES;

      // Check intermediate notes for arch or valley contour (Behind Bars p. 19).
      // If intermediate notes change direction (arch or valley):
      // - Unison, 2nd, 3rd (interval <= 2): the beam is horizontal (slant = 0).
      // - 4th or wider (interval > 2): slant is capped at shallow 0.5 spaces.
      const innerNotes = soundingNotes.slice(1, -1);
      let isArchOrValley = false;

      if (innerNotes.length > 0 && firstPosition !== undefined && lastPosition !== undefined) {
        const innerPositions: number[] = [];

        for (const nl of innerNotes) {
          const pos = beamSidePosition(nl);
          if (pos !== undefined) innerPositions.push(pos);
        }

        if (innerPositions.length > 0) {
          const minInner = Math.min(...innerPositions);
          const maxInner = Math.max(...innerPositions);
          const minOuter = Math.min(firstPosition, lastPosition);
          const maxOuter = Math.max(firstPosition, lastPosition);

          if (maxInner > maxOuter || minInner < minOuter) {
            isArchOrValley = true;
          }
        }
      }

      let maxAllowedSlant = byInterval;

      if (isArchOrValley) {
        maxAllowedSlant = interval <= 2 ? 0 : Math.min(0.5, byInterval);
      }

      // Discrete allowed slants in staff spaces (Behind Bars pp. 20-24):
      // Beams must adhere to discrete slants [0, 0.25, 0.5, 1.0, 1.5, 2.0] spaces to prevent
      // non-standard fractional slopes and hairline wedges against staff lines.
      const ALLOWED_SLANTS = [0, 0.25, 0.5, 1.0, 1.5, 2.0];
      const maxGradientSlant = (Math.abs(run) * MAX_GRADIENT) / ls;
      const targetCeiling = Math.min(maxAllowedSlant, maxGradientSlant);

      let slantSpaces = 0;

      for (const allowed of ALLOWED_SLANTS) {
        if (allowed <= targetCeiling + 1e-4) {
          slantSpaces = allowed;
        }
      }

      // Which way it slants is the notes' contour too, not the stem tips': a semiquaver's
      // stem is lengthened for its extra beams, so the tips of a falling second from a dotted
      // semiquaver to a demisemiquaver can rise, and Azucena's beam rose a quarter space over
      // notes that fall (VER-B1).
      const fall =
        firstPosition !== undefined && lastPosition !== undefined
          ? Math.sign(firstPosition - lastPosition)
          : Math.sign(rawRise);

      endY = startY + fall * slantSpaces * ls;
    }

    // --- Vertical placement ---
    //
    // The beam should come to rest on a line, straddling one, or centred in a space, rather
    // than wherever the arithmetic left it. Positions are in half staff spaces from the middle
    // line, so snapping to a whole one of those does it.
    const refNh = firstSounding.noteheadLayouts[0];
    // `ls` here is the *group's* spacing, shrunk for a grace or cue beam. Recovering the middle
    // line is a question about the staff, so it takes the staff's own spacing — using the
    // group's put the snap reference a staff space or more off for every grace-note beam.
    const staffMiddleY = refNh ? refNh.y + (refNh.staffPosition * staffLs) / 2 : undefined;

    const snapOffset = (y: number): number => {
      if (staffMiddleY === undefined) return 0;
      const position = ((staffMiddleY - y) * 2) / staffLs;
      return staffMiddleY - (Math.round(position) * staffLs) / 2 - y;
    };

    if (!crossStaff) {
      const snap = snapOffset(startY);
      startY += snap;
      endY += snap;
    }

    // --- Clearance ---
    //
    // The beam has to sit clear of *every* notehead, on the stem's side of it, by at least a
    // usable stem length. The clearance is therefore signed: measuring `Math.abs(beam -
    // notehead)`, as this did, reports a perfectly healthy stem when the beam has ended up on
    // the *wrong side* of a note — so nothing was corrected, the stem ran backwards, and the
    // notehead hung off the far edge of the beam.
    //
    // A group spanning a wide range is where this shows: the stems all point one way, the
    // slant is capped, and so the beam cannot simply tilt to meet an outlying note. It has to
    // move clear of it instead.
    //
    // Measured after the slant and the snap, and the correction is itself rounded to a half
    // space so it does not undo the snap. Applied once, from the largest shortfall.
    const dirMult = direction === 'up' ? -1 : 1;
    const beamYAt = (x: number) => ((endY - startY) / (run || 1)) * (x - stemXOf(first)) + startY;
    // The beams stack *toward* the noteheads — a sixteenth's second beam sits between the
    // primary beam and the note — so a group carrying more of them needs a correspondingly
    // longer stem, or the innermost beam crowds the notehead nearest it. Measuring only to
    // the primary beam, as this did, left a 16th group 1.25 spaces of visible stem, a 32nd
    // group half a space, and a 64th group a beam actually overlapping the notehead.
    //
    // Behind Bars: the stem is measured to the *nearest* beam, and extra beams lengthen the
    // stem rather than eating it. Reserving the stack depth here keeps the visible stem the
    // same whatever the group's shortest value.
    const beamStackDepth = (beamCount - 1) * (beamThickness + beamGap);
    const minStemLength = ls * 2.5 + beamStackDepth;
    let worstShortfall = 0;

    for (const nl of soundingNotes) {
      // The notehead the stem has to clear is the one furthest along the stem's direction.
      const noteheadY =
        direction === 'up'
          ? Math.min(...nl.noteheadLayouts.map((nh) => nh.y))
          : Math.max(...nl.noteheadLayouts.map((nh) => nh.y));

      const beamY = beamYAt(stemXOf(nl));
      // Canvas y grows downward, so an up-stem beam clears its notehead by sitting at a
      // smaller y. A negative clearance means the beam is on the wrong side entirely.
      const clearance = direction === 'up' ? noteheadY - beamY : beamY - noteheadY;
      const tremolo = this.parseTremolo(nl.noteSet.notes[0]?.ornament);
      const hasSingleTrem =
        tremolo !== null && (!tremolo.measured || !(measuredPairs && measuredPairs.has(nl)));
      const noteMinStem =
        minStemLength +
        (hasSingleTrem
          ? singleStemTremoloExtraSpaces(nl.noteSet.duration, nl.noteSet.notes[0]?.ornament) * ls
          : 0);

      if (noteMinStem - clearance > worstShortfall) {
        worstShortfall = noteMinStem - clearance;
      }
    }

    // Also clear other voice noteheads on the same staff that sit under the beam span
    // (Behind Bars pp. 24-25, 307: beams must not cut through notes in another voice).
    if (allStaffNotes.length > 0 && !spansStaves) {
      const minX = Math.min(stemXOf(first), stemXOf(last));
      const maxX = Math.max(stemXOf(first), stemXOf(last));
      const beamSafety = ls * 0.6 + beamStackDepth;

      for (const nl of allStaffNotes) {
        if (nl.noteSet.isRest || beamedNotes.includes(nl)) continue;

        for (const nh of nl.noteheadLayouts) {
          if (nh.x >= minX - ls * 1.2 && nh.x <= maxX + ls * 1.2) {
            const clampedX = Math.max(minX, Math.min(maxX, nh.x));
            const beamY = beamYAt(clampedX);
            const clearance = direction === 'up' ? nh.y - beamY : beamY - nh.y;

            if (beamSafety - clearance > worstShortfall) {
              worstShortfall = beamSafety - clearance;
            }
          }
        }
      }
    }

    if (worstShortfall > 0 && !crossStaff) {
      const quantised = Math.ceil(worstShortfall / (staffLs / 2)) * (staffLs / 2);
      startY += quantised * dirMult;
      endY += quantised * dirMult;
    }

    // --- Rests under the beam ---
    //
    // A rest carried inside a beamed group sits in the staff beneath the beam and must not
    // touch it (Behind Bars, on rests within beamed groups). The slant above is worked out from
    // the notes alone, so a steep beam — a ledger-line note to one in the staff — can run
    // straight through a rest left at its ordinary height. The rest steps away from the beam a
    // whole space at a time; where that would carry it too far out of the staff, the beam is
    // moved away from the notes instead.
    if (!crossStaff) {
      const lift = this.clearRestsUnderBeam(
        noteLayouts,
        direction,
        (x: number) => ((endY - startY) / (run || 1)) * (x - stemXOf(first)) + startY,
        staffMiddleOf(firstSounding),
        ls,
        beamThickness,
        beamGap,
        first.noteSet.beamFan ? Math.max(beamCount, FEATHERED_BEAM_MIN_BEAMS) : undefined,
      );

      if (lift > 0) {
        startY += lift * dirMult;
        endY += lift * dirMult;
      }
    }

    const beamOverride = first.noteSet.beamOverride;

    if (beamOverride) {
      if (beamOverride.flat) {
        const flatY = direction === 'up' ? Math.min(startY, endY) : Math.max(startY, endY);
        startY = flatY;
        endY = flatY;
      }
      if (beamOverride.leftDy !== undefined) {
        startY += beamOverride.leftDy * staffLs;
      }
      if (beamOverride.rightDy !== undefined) {
        endY += beamOverride.rightDy * staffLs;
      }
    }

    const finalBeamY = (x: number) =>
      ((endY - startY) / (run || 1)) * (x - stemXOf(first)) + startY;
    const beamColor = this.markInk(
      'beam',
      first,
      first.noteSet.notes[0].color || this.defaultColor,
    );

    const thickOffset = direction === 'up' ? beamThickness : -beamThickness;
    const gapOffset = direction === 'up' ? beamThickness + beamGap : -(beamThickness + beamGap);

    const leftBeamX = stemXOf(first);
    const rightBeamX = stemXOf(last);
    this.recordMarking(
      'beam',
      first,
      leftBeamX - staffLs * 0.3,
      rightBeamX + staffLs * 0.3,
      Math.min(startY, endY, startY + thickOffset, endY + thickOffset) - staffLs * 0.3,
      Math.max(startY, endY, startY + thickOffset, endY + thickOffset) + staffLs * 0.3,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        beamGeometry: {
          leftX: leftBeamX,
          leftY: startY,
          rightX: rightBeamX,
          rightY: endY,
          stemDirection: direction,
          endNoteIndex: last.noteIndex,
        },
      },
    );

    this.ctx.save();
    this.ctx.fillStyle = beamColor;
    this.ctx.strokeStyle = beamColor;
    this.ctx.lineWidth = 1.0;

    // --- Helper to draw a single beam segment ---
    const drawBeamSegment = (x1: number, x2: number, level: number) => {
      const y1 = finalBeamY(x1) + level * gapOffset;
      const y2 = finalBeamY(x2) + level * gapOffset;
      this.ctx.beginPath();
      this.ctx.moveTo(x1, y1);
      this.ctx.lineTo(x2, y2);
      this.ctx.lineTo(x2, y2 + thickOffset);
      this.ctx.lineTo(x1, y1 + thickOffset);
      this.ctx.fill();
    };

    /*
     * A feathered beam: the stack opens through the group instead of running parallel.
     *
     * Every beam spans the whole group, and what changes along it is the gap between them —
     * nothing at the closed end, the full stack at the open one. So the group reads as one
     * shape that widens or narrows, which is what tells the player the tempo is moving.
     *
     * Drawn instead of the partial beams below, not as well: a fan is about the group, and a
     * secondary beam covering part of it would be saying something about the rhythm at the
     * same time. The notes keep their written values either way.
     */
    const fan = first.noteSet.beamFan;

    if (fan) {
      const x1 = stemXOf(first);
      const x2 = stemXOf(last);
      const width = x2 - x1 || 1;
      const fanBeams = Math.max(beamCount, FEATHERED_BEAM_MIN_BEAMS);

      for (let level = 1; level < fanBeams; level++) {
        // How far this beam has opened at each end: none at the closed end, all at the open.
        const openAt = (x: number) => {
          const t = (x - x1) / width;
          return level * gapOffset * (fan === 'accel' ? t : 1 - t);
        };

        this.ctx.beginPath();
        this.ctx.moveTo(x1, finalBeamY(x1) + openAt(x1));
        this.ctx.lineTo(x2, finalBeamY(x2) + openAt(x2));
        this.ctx.lineTo(x2, finalBeamY(x2) + openAt(x2) + thickOffset);
        this.ctx.lineTo(x1, finalBeamY(x1) + openAt(x1) + thickOffset);
        this.ctx.fill();
      }
    }

    // 1. Draw Primary Beam (connecting all notes)
    drawBeamSegment(stemXOf(first), stemXOf(last), 0);

    // 2. Draw Secondary/Tertiary+ Beams
    if (fan) {
      // The fan above already drew them, across the whole group.
    } else if (hasExplicitBeamLevels) {
      for (let level = 2; level <= maxExplicitLevel; level++) {
        for (let i = 0; i < noteLayouts.length; i++) {
          const nl = noteLayouts[i];
          const state = nl.noteSet.beamLevels?.[level];
          if (!state) continue;

          if (state === 'forward hook' || state === 'backward hook') {
            const hookDir = state === 'forward hook' ? 1 : -1;
            drawBeamSegment(stemXOf(nl), stemXOf(nl) + hookDir * ls * 0.75, level - 1);
            continue;
          }

          if (state !== 'begin') {
            continue;
          }

          let endIndex = i;

          for (let j = i + 1; j < noteLayouts.length; j++) {
            const nextState = noteLayouts[j].noteSet.beamLevels?.[level];
            if (!nextState) break;
            endIndex = j;
            if (nextState === 'end') break;
            if (nextState === 'forward hook' || nextState === 'backward hook') break;
          }

          if (endIndex > i) {
            drawBeamSegment(stemXOf(nl), stemXOf(noteLayouts[endIndex]), level - 1);
            i = endIndex;
          } else {
            // Fallback for malformed input where a begin has no matching continuation.
            drawBeamSegment(stemXOf(nl), stemXOf(nl) + ls * 0.75, level - 1);
          }
        }
      }
    } else {
      const maxLevel = Math.max(...beamedNotes.map((nl) => getLevel(nl.noteSet.duration)));

      // Which beat of the group each note belongs to. The secondary beams break between two
      // of them (`RUL-B1`), and a partial beam points at the note it is counted with — into
      // its own beat, not across the break into the next one.
      const subgroupOf: number[] = [];
      noteLayouts.forEach((nl, i) => {
        const prev = i === 0 ? 0 : subgroupOf[i - 1];
        subgroupOf.push(i > 0 && nl.breaksSecondaryBeams ? prev + 1 : prev);
      });

      const beamletDir = (k: number): 1 | -1 => {
        const first = k === 0 || subgroupOf[k - 1] !== subgroupOf[k];
        const lastInGroup = k === noteLayouts.length - 1;
        const lastInSub = lastInGroup || subgroupOf[k + 1] !== subgroupOf[k];
        if (first && !lastInSub) return 1;
        if (lastInSub && !first) return -1;
        // Alone in its beat: toward the rest of the group.
        return k === 0 ? 1 : -1;
      };

      for (let level = 1; level <= maxLevel; level++) {
        let segmentStartIndex: number | null = null;

        const closeSegment = (endIndex: number) => {
          if (segmentStartIndex === null) return;
          const startNl = noteLayouts[segmentStartIndex];

          if (segmentStartIndex === endIndex) {
            const dir = beamletDir(endIndex);
            drawBeamSegment(stemXOf(startNl), stemXOf(startNl) + dir * ls * 0.75, level);
          } else {
            drawBeamSegment(stemXOf(startNl), stemXOf(noteLayouts[endIndex]), level);
          }
          segmentStartIndex = null;
        };

        for (let i = 0; i < noteLayouts.length; i++) {
          const nl = noteLayouts[i];
          // Behind Bars (Gould pp. 160-167): ordinary rests never carry secondary or fractional
          // beams, whereas a rest with an explicit stemlet carries the beams of its duration.
          const currentLevel =
            nl.noteSet.isRest && !nl.noteSet.stemlet ? 0 : getLevel(nl.noteSet.duration);

          // A beat boundary ends every beam but the first.
          if (nl.breaksSecondaryBeams && segmentStartIndex !== null) closeSegment(i - 1);

          if (currentLevel >= level) {
            if (segmentStartIndex === null) segmentStartIndex = i;
            if (i === noteLayouts.length - 1) closeSegment(i);
          } else {
            closeSegment(i - 1);
          }
        }
      }
    }

    const isFrenchBeam = noteLayouts.some((nl) => nl.noteSet.frenchBeam);

    // 3. Draw stems to the primary beam (or innermost beam for French beaming inner notes)
    this.ctx.lineWidth = this.config.stemWidth;
    for (const nl of noteLayouts) {
      if (nl.noteSet.isRest) {
        if (nl.noteSet.stemlet) {
          const targetY = finalBeamY(stemXOf(nl));
          const restLevel = getLevel(nl.noteSet.duration);
          const innerBeamEdge =
            targetY + restLevel * gapOffset + (direction === 'up' ? beamThickness : -beamThickness);
          const stemletEnd = innerBeamEdge + (direction === 'up' ? 1 : -1) * ls * 0.75;
          this.ctx.beginPath();
          this.ctx.moveTo(stemXOf(nl), targetY);
          this.ctx.lineTo(stemXOf(nl), stemletEnd);
          this.ctx.stroke();
        }
        // Under the beam, not attached to it (or with short stemlet above).
        this.drawNoteSet(nl, true, lyricsYOffset, forcedDynamicY, measuredPairs);
        continue;
      }

      const targetY = finalBeamY(stemXOf(nl));
      const isOuter = nl === first || nl === last;
      const noteLevel = getLevel(nl.noteSet.duration);
      const stemTargetY =
        isFrenchBeam && !isOuter && noteLevel > 0 ? targetY + noteLevel * gapOffset : targetY;
      const stemStart = stemAnchorY(nl);

      this.ctx.beginPath();
      this.ctx.moveTo(stemXOf(nl), stemStart);
      this.ctx.lineTo(stemXOf(nl), stemTargetY);
      this.ctx.stroke();

      if (nl.noteSet.notes[0]?.articulations?.includes(Articulation.Sprechstimme)) {
        const topY = Math.min(stemStart, stemTargetY);
        const bottomY = Math.max(stemStart, stemTargetY);
        const color = nl.noteSet.notes[0].color || this.defaultColor;
        this.drawSprechstimmeCross(stemXOf(nl), topY, bottomY, ls, color);
      }

      this.beamedStemEndY = targetY;
      this.drawNoteSet(nl, true, lyricsYOffset, forcedDynamicY, measuredPairs);
      this.beamedStemEndY = undefined;

      const tremolo = this.parseTremolo(nl.noteSet.notes[0].ornament);

      if (tremolo) {
        const isPair = measuredPairs && measuredPairs.has(nl);

        if (!tremolo.measured || !isPair) {
          const innerBeamY =
            targetY + (direction === 'up' ? 1 : -1) * (beamStackDepth + beamThickness);
          const topY = direction === 'up' ? innerBeamY : nl.stemTopY;
          const bottomY = direction === 'up' ? nl.stemBottomY : innerBeamY;
          const color = nl.noteSet.notes[0].color || this.defaultColor;
          this.drawStemTremolo(nl, tremolo.strokes, ls, color, topY, bottomY, tremolo.buzz);
        }
      }
    }

    // An acciaccatura group takes one slash, not one per note (Gould p. 126): a single stroke
    // across the beam just after the first stem. The unbeamed case is handled where the flag
    // is drawn — see `drawStemAndFlags`.
    if (firstNote.isGrace && (firstNote.grace?.slash ?? true)) {
      const slashX = stemXOf(first) + ls * 0.5;
      const beamBlock = (beamCount - 1) * (beamThickness + beamGap) + beamThickness;
      const centreY = finalBeamY(slashX) + (direction === 'up' ? beamBlock : -beamBlock) / 2;

      this.ctx.save();
      this.ctx.strokeStyle = beamColor;
      this.ctx.lineWidth = ls * 0.15;
      this.ctx.beginPath();
      this.ctx.moveTo(slashX - ls * 0.9, centreY + ls * 0.7);
      this.ctx.lineTo(slashX + ls * 0.9, centreY - ls * 0.7);
      this.ctx.stroke();
      this.ctx.restore();
    }

    // The beam is ink too. The stack engine knew the notes and where their stems would end
    // unbeamed, so a mark set against it was placed clear of the stem tips and drawn across the
    // beam, which stands further out: the Polonaise's `f` between the hands, on a group of
    // thirty-seconds' beams (EYE-D6).
    if (this.stackEngine) {
      const sounding = noteLayouts.filter((nl) => !nl.noteSet.isRest);

      if (sounding.length > 0) {
        const x1 = Math.min(...sounding.map((nl) => stemXOf(nl)));
        const x2 = Math.max(...sounding.map((nl) => stemXOf(nl)));
        const ends = [finalBeamY(x1), finalBeamY(x2)];

        for (const nl of sounding) this.beamTips.set(nl, finalBeamY(stemXOf(nl)));
        const block = (beamCount - 1) * (beamThickness + beamGap) + beamThickness;

        this.stackEngine.registerOccupancy(
          x1 - ls * 0.2,
          x2 + ls * 0.2,
          direction === 'up' ? Math.min(...ends) : Math.min(...ends) - block,
          direction === 'up' ? Math.max(...ends) + block : Math.max(...ends),
          'note',
        );
      }
    }

    this.ctx.restore();
  }

  /**
   * Draw all notes in a measure, handling beam groups
   */
  /**
   * Draw a bar as rhythm slashes on the middle line.
   *
   * Every note keeps its own duration and horizontal position, so the rhythm
   * still reads; only the vertical placement and the head are replaced. Rests
   * are drawn as usual — a rest in a slash bar still means silence.
   */
  private drawSlashMeasure(measureLayout: MeasureLayout, lyricsYOffset: number): void {
    const ls = this.staffLineSpacing;

    for (const noteLayout of measureLayout.noteLayouts) {
      if (noteLayout.noteSet.isRest) {
        this.drawNoteSet(noteLayout, false, lyricsYOffset);
        continue;
      }

      const color = noteLayout.noteSet.notes[0].color || this.defaultColor;

      // The middle line, derived from a notehead's own offset from it — the
      // same relation the ledger-line code uses. NoteLayout carries no staff
      // reference of its own.
      const head = noteLayout.noteheadLayouts[0];
      const middleY = head ? head.y + (head.staffPosition * ls) / 2 : noteLayout.y;
      const duration = noteLayout.noteSet.duration;

      drawNotehead(this.ctx, noteLayout.x, middleY, duration, ls, color, NoteheadShape.Slash);

      // Stem and flags still matter: the whole point of a slash bar is that it
      // keeps the rhythm. Without them a quarter and an eighth would look the
      // same. Stems go up from the middle line, as slash notation conventionally
      // draws them, so they are not recomputed from the hidden pitch.
      if (
        duration !== Duration.Whole &&
        duration !== Duration.Breve &&
        duration !== Duration.Longa
      ) {
        const stemX = noteLayout.x + ls * 0.55;
        const stemTopY = middleY - ls * 3.2;

        this.ctx.save();
        this.ctx.strokeStyle = color;
        this.ctx.lineWidth = Math.max(1, ls * 0.13);
        this.ctx.beginPath();
        this.ctx.moveTo(stemX, middleY - ls * 0.4);
        this.ctx.lineTo(stemX, stemTopY);
        this.ctx.stroke();
        this.ctx.restore();

        drawFlag(this.ctx, stemX, stemTopY, 'up', duration, ls, color);
      }
    }
  }

  drawMeasureNotes(
    measureLayout: MeasureLayout,
    lyricsYOffset: number = 6.5,
    dynamicPlacement: DynamicPlacement = { mode: 'below', y: 0 },
    /**
     * Beam groups spread across more than one staff. This pass sees only its own staff's
     * share of them, so drawing one would put a partial beam under part of the group — they
     * are left whole for `ScoreRenderer.drawCrossStaffBeams`.
     */
    crossStaffBeamGroups: Set<number> = new Set(),
    /** Notes drawn as part of a cross-barline beam group across adjacent measures (`T5B-6`). */
    crossBarlineBeamNotes: Set<NoteLayout> = new Set(),
  ): void {
    const { noteLayouts } = measureLayout;
    if (noteLayouts.length === 0) return;

    // Rhythm slashes: the bar keeps its rhythm but shows no pitch, so a rhythm
    // section reads when to play and takes what to play from the chord symbols.
    // The pitches stay in the model — this is a way of displaying the bar, not
    // of emptying it.
    if (measureLayout.measure.slashNotation) {
      this.drawSlashMeasure(measureLayout, lyricsYOffset);
      return;
    }

    if (this.config.scoreType === 'chordChart') {
      const firstNl = noteLayouts[0];
      const refNh = firstNl.noteheadLayouts[0];
      const ls = this.staffLineSpacing;
      const staffYLine = refNh ? refNh.y + (refNh.staffPosition * ls) / 2 : firstNl.stemTopY;

      for (const nl of noteLayouts) {
        this.drawChordAndFretboard(nl, staffYLine, measureLayout.x);
        // Words belong under the chords. Chord charts used to return before ever reaching
        // the lyric pass, so a chart could show chords or lyrics but never both — which is
        // exactly what a song sheet is.
        if (nl.noteSet.allLyrics.length > 0) {
          this.drawTextComponents(
            nl,
            staffYLine,
            this.defaultColor,
            this.chordChartLyricOffset(nl, lyricsYOffset),
          );
        }
      }
      return;
    }

    this.dynamicPlacement = dynamicPlacement;
    // Resolved once for the whole staff by `staffDynamicBaseline`, not per bar.
    const dynamicY = dynamicPlacement.y;

    if (this.stackEngine) {
      for (const nl of noteLayouts) {
        this.registerNoteStructuralOccupancy(nl);
      }
    }

    const beamGroups = new Map<number, NoteLayout[]>();
    const nonBeamedNotes: NoteLayout[] = [];

    for (const nl of noteLayouts) {
      if (crossBarlineBeamNotes.has(nl)) continue;
      if (nl.noteSet.beamGroup !== undefined) {
        if (crossStaffBeamGroups.has(nl.noteSet.beamGroup)) continue;
        if (!beamGroups.has(nl.noteSet.beamGroup)) {
          beamGroups.set(nl.noteSet.beamGroup, []);
        }
        beamGroups.get(nl.noteSet.beamGroup)!.push(nl);
      } else {
        nonBeamedNotes.push(nl);
      }
    }

    const measuredPairs = this.drawMeasuredTremoloPairs(noteLayouts);

    for (const group of beamGroups.values()) {
      if (group.length < 2) {
        nonBeamedNotes.push(...group);
      } else {
        this.drawBeamGroup(group, lyricsYOffset, dynamicY, measuredPairs, false, noteLayouts);
      }
    }

    for (const nl of nonBeamedNotes) {
      this.drawNoteSet(nl, false, lyricsYOffset, dynamicY, measuredPairs);
    }

    this.drawOrnamentWavyLines(noteLayouts);
  }

  /**
   * The accidental that says which note a trill or turn goes to.
   *
   * It is written *above* the sign, centred on it (Gould p. 121) — not beside it. Offsetting it
   * to the right, as this did, put it between the `tr` and its wavy tail, clipping both.
   */
  private drawOrnamentAccidentalMarks(
    ornamentX: number,
    ornamentY: number,
    actualLs: number,
    color: string,
    marks?: { accidental: Accidental; placement?: 'above' | 'below' }[],
  ): void {
    if (!marks || marks.length === 0) return;

    marks.forEach((mark, index) => {
      const yDir = mark.placement === 'below' ? 1 : -1;
      // A second mark — a turn takes one above and one below — sits beside the first.
      // Over the sign itself, which starts a little left of the note's own column.
      const ax = ornamentX + actualLs * (index * 0.9 - 0.35);
      const ay = ornamentY + yDir * actualLs * 2.7;
      drawAccidental(this.ctx, ax, ay, mark.accidental, actualLs * 0.7, color);
    });
  }

  private drawStemTremolo(
    noteLayout: NoteLayout,
    strokes: number,
    actualLs: number,
    color: string,
    topY?: number,
    bottomY?: number,
    buzz = false,
  ): void {
    const { stemX, stemDirection } = noteLayout;
    const y1 = Math.min(topY ?? noteLayout.stemTopY, bottomY ?? noteLayout.stemBottomY);
    const y2 = Math.max(topY ?? noteLayout.stemTopY, bottomY ?? noteLayout.stemBottomY);
    const stemLen = y2 - y1;
    if (stemLen <= 0.1) return;

    const centerY = (y1 + y2) / 2;

    if (buzz) {
      // SMuFL's buzz-roll Z, centred on the stem by its ink.
      if (isMusicFontReady()) {
        drawSmuflGlyphCentred(this.ctx, SMUFL.buzzRoll, stemX, centerY, actualLs, { color });
        return;
      }

      const w = actualLs * 0.5;
      const h = actualLs * 0.45;
      this.ctx.save();
      this.ctx.strokeStyle = color;
      this.ctx.lineWidth = Math.max(1.0, actualLs * 0.13);
      this.ctx.beginPath();
      this.ctx.moveTo(stemX - w, centerY - h);
      this.ctx.lineTo(stemX + w, centerY - h);
      this.ctx.lineTo(stemX - w, centerY + h);
      this.ctx.lineTo(stemX + w, centerY + h);
      this.ctx.stroke();
      this.ctx.restore();
      return;
    }

    const step = actualLs * 0.48;
    const startY = centerY - ((strokes - 1) * step) / 2;
    const slashLen = actualLs * 1.0;
    const rise = stemDirection === 'up' ? -actualLs * 0.45 : actualLs * 0.45;

    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = Math.max(1.0, actualLs * 0.14);
    this.ctx.lineCap = 'round';

    for (let i = 0; i < strokes; i++) {
      const y = startY + i * step;
      this.ctx.beginPath();
      this.ctx.moveTo(stemX - slashLen * 0.5, y);
      this.ctx.lineTo(stemX + slashLen * 0.5, y + rise);
      this.ctx.stroke();
    }
    this.ctx.restore();
  }

  private drawMeasuredTremoloPairs(noteLayouts: NoteLayout[]): Set<NoteLayout> {
    const sorted = [...noteLayouts].sort((a, b) => a.x - b.x);
    const inPair = new Set<NoteLayout>();

    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      const ta = this.parseTremolo(a.noteSet.notes[0].ornament);
      const tb = this.parseTremolo(b.noteSet.notes[0].ornament);

      if (!ta || !tb || !ta.measured || !tb.measured) continue;
      if (ta.strokes !== tb.strokes) continue;

      this.drawMeasuredTremoloBetween(a, b, ta.strokes);
      inPair.add(a);
      inPair.add(b);
      i += 1;
    }
    return inPair;
  }

  private drawMeasuredTremoloBetween(a: NoteLayout, b: NoteLayout, strokes: number): void {
    const color = a.noteSet.notes[0].color || this.defaultColor;
    const ls = this.staffLineSpacing;
    const x1 = a.stemX;
    const x2 = b.stemX;
    const y1 = (a.stemTopY + a.stemBottomY) / 2;
    const y2 = (b.stemTopY + b.stemBottomY) / 2;
    const spacing = ls * 0.48;
    const thickness = Math.max(1.0, ls * 0.2);
    const offsetBase = ((strokes - 1) * spacing) / 2;

    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = thickness;
    this.ctx.lineCap = 'round';

    for (let i = 0; i < strokes; i++) {
      const off = i * spacing - offsetBase;
      this.ctx.beginPath();
      this.ctx.moveTo(x1, y1 + off);
      this.ctx.lineTo(x2, y2 + off);
      this.ctx.stroke();
    }
    this.ctx.restore();
  }

  private drawOrnamentWavyLines(noteLayouts: NoteLayout[]): void {
    const activeByNumber = new Map<number, NoteLayout>();
    const sorted = [...noteLayouts].sort((a, b) => a.x - b.x);

    for (const nl of sorted) {
      const details = nl.noteSet.notes[0].ornamentDetails;
      const wavy = details?.wavyLine;
      if (!wavy) continue;

      const number = wavy.number ?? 1;

      if (wavy.type === 'start' || wavy.type === 'continue') {
        const prev = activeByNumber.get(number);

        if (prev && wavy.type === 'continue') {
          this.drawWavyLineSegment(prev, nl);
        }
        activeByNumber.set(number, nl);
      } else if (wavy.type === 'stop') {
        const prev = activeByNumber.get(number);

        if (prev) {
          this.drawWavyLineSegment(prev, nl);
          activeByNumber.delete(number);
        }
      }
    }
  }

  /**
   * Two-note tremolo beams, drawn between a pair of stems.
   *
   * Walks the staff the same way the trill wavy line does — tracking an open
   * `start` until its `stop` — because both are spans expressed as a marker on
   * each of two notes rather than as a single object.
   */
  private drawTremoloSpans(staffLayout: StaffLayout): void {
    const sorted = staffLayout.measureLayouts
      .flatMap((ml) => ml.noteLayouts)
      .sort((a, b) => a.x - b.x);

    let open: NoteLayout | null = null;

    for (const nl of sorted) {
      const span = nl.noteSet.notes[0].tremoloSpan;
      if (!span) continue;

      if (span.placement === 'start') {
        open = nl;
      } else if (open) {
        this.drawTremoloBeams(open, nl, span.beams);
        open = null;
      }
    }
  }

  private drawTremoloBeams(start: NoteLayout, end: NoteLayout, beams: number): void {
    const ls = this.staffLineSpacing;
    const color = start.noteSet.notes[0].color || this.defaultColor;

    // The beams sit between the two stem ends, angled to follow them.
    const x1 = start.stemX;
    const x2 = end.stemX;
    if (x2 <= x1) return;

    const up = start.stemDirection === StemDirection.Up;
    const y1 = up ? start.stemTopY : start.stemBottomY;
    const y2 = up ? end.stemTopY : end.stemBottomY;

    // Kept clear of the stem ends so the beams read as joining them rather than
    // continuing them.
    const inset = (x2 - x1) * 0.22;
    const beamThickness = ls * 0.45;
    const gap = ls * 0.28;
    const midX1 = x1 + inset;
    const midX2 = x2 - inset;
    const slope = (y2 - y1) / (x2 - x1);
    const midY1 = y1 + slope * inset + (up ? ls * 0.9 : -ls * 0.9);
    const midY2 = y2 - slope * inset + (up ? ls * 0.9 : -ls * 0.9);

    this.ctx.save();
    this.ctx.fillStyle = color;

    for (let i = 0; i < beams; i++) {
      const offset = i * (beamThickness + gap) * (up ? 1 : -1);
      this.ctx.beginPath();
      this.ctx.moveTo(midX1, midY1 + offset);
      this.ctx.lineTo(midX2, midY2 + offset);
      this.ctx.lineTo(midX2, midY2 + offset + beamThickness);
      this.ctx.lineTo(midX1, midY1 + offset + beamThickness);
      this.ctx.closePath();
      this.ctx.fill();
    }

    this.ctx.restore();
  }

  private drawWavyLineSegment(start: NoteLayout, end: NoteLayout): void {
    const ls = this.staffLineSpacing;
    const x1 = start.x + ls * 0.2;
    const x2 = end.x - ls * 0.2;
    if (x2 <= x1 + ls * 0.5) return;

    const topStart = Math.min(start.stemTopY, start.y - ls * 2.6);
    const topEnd = Math.min(end.stemTopY, end.y - ls * 2.6);
    const yBase = Math.min(topStart, topEnd) - ls * 0.4;
    // The wavy line is the trill's tail, so it is selected — and deleted — with the trill.
    const color = this.markInk(
      'ornament',
      start,
      start.noteSet.notes[0].color || this.defaultColor,
    );

    drawTrillWavyLine(this.ctx, x1, x2, yBase, ls, color);
    this.recordMarking('ornament', start, x1, x2, yBase - ls * 0.6, yBase + ls * 0.6);
  }

  // --- Private Helper Methods (Restored) ---

  private drawFingering(x: number, y: number, fingering: number, ls: number, color: string): void {
    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.font = `bold ${ls * 0.9}px sans-serif`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(fingering.toString(), x, y);
    this.ctx.restore();
  }

  /**
   * Marks that only fretted instruments use: slide lines, "let ring", tapping, and the
   * slashes of tremolo picking. Each one is drawn against the notehead or fret number it
   * belongs to rather than the staff, so they stay put on a six-line tab staff too.
   */
  private drawGuitarTechniqueMarks(
    noteLayout: NoteLayout,
    staffYLine: number,
    ls: number,
    color: string,
  ): void {
    const note = noteLayout.noteSet.notes[0];
    if (!note) return;

    const nh = noteLayout.noteheadLayouts[0];
    const y = nh ? nh.y : staffYLine;
    const x = noteLayout.x;

    // Spanning slides are already drawn as a connecting line between the two notes; only
    // the one-note gestures — a scoop into the note or a fall away from it — need a mark here.
    if (note.slide && note.slide.type !== 'legato' && note.slide.type !== 'shift') {
      this.ctx.save();
      this.ctx.strokeStyle = color;
      this.ctx.lineWidth = Math.max(1, ls * 0.12);
      this.ctx.lineCap = 'round';
      this.ctx.beginPath();

      const rising = note.slide.type === 'in-below' || note.slide.type === 'out-up';
      const leading = note.slide.type === 'in-below' || note.slide.type === 'in-above';
      const dx = ls * 1.1;
      const startX = leading ? x - dx * 1.6 : x + ls * 0.75;
      const endX = leading ? x - ls * 0.75 : x + dx * 1.6;
      const lift = ls * 0.5;

      this.ctx.moveTo(startX, rising ? y + lift : y - lift);
      this.ctx.lineTo(endX, rising ? y - lift : y + lift);
      this.ctx.stroke();
      this.ctx.restore();
    }

    if (note.whammyBar) {
      this.ctx.save();
      this.ctx.strokeStyle = color;
      this.ctx.fillStyle = color;
      this.ctx.lineWidth = Math.max(1, ls * 0.12);
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';

      if (note.whammyBar === 'dive') {
        const startX = x + ls * 0.7;
        const endX = x + ls * 2.0;
        const endY = y + ls * 1.3;
        this.ctx.beginPath();
        this.ctx.moveTo(startX, y);
        this.ctx.lineTo(endX, endY);
        this.ctx.stroke();

        // Down-right arrowhead
        this.ctx.beginPath();
        this.ctx.moveTo(endX, endY);
        this.ctx.lineTo(endX - ls * 0.32, endY - ls * 0.1);
        this.ctx.lineTo(endX - ls * 0.1, endY - ls * 0.32);
        this.ctx.closePath();
        this.ctx.fill();
      } else if (note.whammyBar === 'scoop') {
        const startX = x - ls * 1.5;
        const startY = y + ls * 0.65;
        const endX = x - ls * 0.6;
        this.ctx.beginPath();
        this.ctx.moveTo(startX, startY);
        this.ctx.quadraticCurveTo(x - ls * 1.0, startY, endX, y);
        this.ctx.stroke();
      } else if (note.whammyBar === 'dip') {
        const dipY = Math.min(noteLayout.stemTopY, y - ls * 1.2) - ls * 0.8;
        this.ctx.beginPath();
        this.ctx.moveTo(x - ls * 0.45, dipY - ls * 0.45);
        this.ctx.lineTo(x, dipY + ls * 0.15);
        this.ctx.lineTo(x + ls * 0.45, dipY - ls * 0.45);
        this.ctx.stroke();
      }

      this.ctx.restore();
    }

    if (note.tremoloPicking) {
      this.ctx.save();
      this.ctx.strokeStyle = color;
      this.ctx.lineWidth = Math.max(1.5, ls * 0.22);
      this.ctx.lineCap = 'round';
      const stemX = noteLayout.stemX ?? x;
      // Sit the slashes on the stem itself, wherever it happens to run — tab stems hang
      // below the staff, so anchoring to a direction alone would put them in mid-air.
      const stemMidY = (noteLayout.stemTopY + noteLayout.stemBottomY) / 2;
      const base = stemMidY - ((note.tremoloPicking - 1) * ls * 0.45) / 2;

      for (let i = 0; i < note.tremoloPicking; i++) {
        const sy = base + i * ls * 0.45;
        this.ctx.beginPath();
        this.ctx.moveTo(stemX - ls * 0.45, sy + ls * 0.22);
        this.ctx.lineTo(stemX + ls * 0.45, sy - ls * 0.22);
        this.ctx.stroke();
      }
      this.ctx.restore();
    }

    const labels: string[] = [];
    if (note.letRing) labels.push('let ring');
    if (note.tapping) labels.push('T');
    if (note.rake) labels.push('rake');
    if (labels.length === 0) return;

    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.font = `italic ${ls * 0.95}px serif`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'bottom';
    let labelY = staffYLine - ls * 3.2;

    labels.forEach((label) => {
      const width = this.ctx.measureText(label).width;

      if (this.stackEngine) {
        labelY = this.stackEngine.getAvailableY(
          x - width / 2,
          x + width / 2,
          labelY,
          ls * 1.2,
          'above',
          'words',
        );
        this.stackEngine.registerOccupancy(
          x - width / 2,
          x + width / 2,
          labelY - ls,
          labelY,
          'words',
        );
      }
      this.ctx.fillText(label, x, labelY);
      labelY -= ls * 1.3;
    });
    this.ctx.restore();
  }

  private drawFretNumber(
    x: number,
    y: number,
    label: string,
    ls: number,
    color: string = this.defaultColor,
  ): void {
    this.ctx.save();
    const fontSize = ls * 1.2;
    this.ctx.font = `bold ${fontSize}px sans-serif`;
    const text = label;
    const metrics = this.ctx.measureText(text);
    const padding = ls * 0.16;

    this.ctx.fillStyle = this.theme === 'dark' ? '#1e293b' : '#fff';
    this.ctx.fillRect(
      x - metrics.width / 2 - padding,
      y - fontSize / 2 - padding,
      metrics.width + padding * 2,
      fontSize + padding * 2,
    );

    this.ctx.fillStyle = color;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(text, x, y);
    this.ctx.restore();
  }

  private drawChordSymbolAt(
    x: number,
    y: number,
    chord: string,
    scale: number = 1.0,
    color: string = this.defaultColor,
  ): void {
    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.font = this.chordSymbolFont(scale);
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'bottom';
    this.ctx.fillText(chordSymbolDisplay(chord), x, y);
    this.ctx.restore();
  }

  private drawCircledString(
    x: number,
    y: number,
    stringNum: number,
    ls: number,
    color: string,
  ): void {
    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.fillStyle = color;
    this.ctx.lineWidth = ls * 0.1;

    const radius = ls * 0.55;
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.stroke();

    this.ctx.font = `bold ${ls * 0.75}px sans-serif`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(stringNum.toString(), x, y);
    this.ctx.restore();
  }

  private drawPalmMute(startX: number, endX: number, y: number, color: string): void {
    const ls = this.staffLineSpacing;
    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.fillStyle = color;
    this.ctx.lineWidth = 1;
    this.ctx.font = `italic bold ${ls * 0.9}px sans-serif`;
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'middle';

    this.ctx.fillText('P.M.', startX, y);
    const textWidth = this.ctx.measureText('P.M.').width;

    // Draw dashed line with hooks
    this.ctx.setLineDash([5, 3]);
    this.ctx.beginPath();
    this.ctx.moveTo(startX + textWidth + 5, y);
    this.ctx.lineTo(endX, y);
    this.ctx.stroke();

    // End hook
    this.ctx.setLineDash([]);
    this.ctx.beginPath();
    this.ctx.moveTo(endX, y);
    this.ctx.lineTo(endX, y + ls * 0.4);
    this.ctx.stroke();

    this.ctx.restore();
  }

  private drawSlurText(x: number, y: number, text: string, color: string): void {
    const ls = this.staffLineSpacing;
    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.font = `bold ${ls * 0.8}px sans-serif`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(text, x, y);
    this.ctx.restore();
  }

  private drawFretboardDiagramAt(
    x: number,
    bottomY: number,
    diagram: FretboardDiagram,
    scale: number = 1.0,
    color: string = this.defaultColor,
  ): void {
    const ls = this.staffLineSpacing * scale;
    this.ctx.save();
    const fgColor = color;
    this.ctx.strokeStyle = fgColor;
    this.ctx.fillStyle = fgColor;
    this.ctx.lineWidth = 1;

    const stringCount = diagram.strings || 6;
    const fretCount = diagram.frets || 5;
    const stringSpacing = ls * 0.6;
    const fretSpacing = ls * 0.8;
    const width = (stringCount - 1) * stringSpacing;
    const height = fretCount * fretSpacing;

    // Center diagram
    const topY = bottomY - height;
    const leftX = x - width / 2;

    // Draw Frets (Horizontal)
    for (let i = 0; i <= fretCount; i++) {
      const y = topY + i * fretSpacing;
      this.ctx.beginPath();
      // Nut handling
      if (i === 0 && (diagram.startingFret === undefined || diagram.startingFret <= 1)) {
        this.ctx.lineWidth = ls * 0.25; // Thick Nut
        this.ctx.lineCap = 'square';
      } else {
        this.ctx.lineWidth = this.config.thinLineWidth;
        this.ctx.lineCap = 'butt';
      }
      this.ctx.moveTo(leftX, y);
      this.ctx.lineTo(leftX + width, y);
      this.ctx.stroke();
    }

    // Draw Strings (Vertical)
    this.ctx.lineWidth = this.config.thinLineWidth;
    this.ctx.lineCap = 'butt';
    for (let i = 0; i < stringCount; i++) {
      const sx = leftX + i * stringSpacing;
      this.ctx.beginPath();
      this.ctx.moveTo(sx, topY);
      this.ctx.lineTo(sx, bottomY);
      this.ctx.stroke();
    }

    // Starting Fret Label
    if (diagram.startingFret && diagram.startingFret > 1) {
      this.ctx.font = `bold ${ls * 0.8}px sans-serif`;
      this.ctx.textAlign = 'right';
      this.ctx.textBaseline = 'top';
      this.ctx.fillText(diagram.startingFret + 'fr', leftX - ls * 0.2, topY);
    }

    // Helper: Get X for string number (1=High E=Right)
    const getStringX = (strNum: number) => leftX + (stringCount - strNum) * stringSpacing;
    const dotRadius = stringSpacing * 0.35;

    // Draw Dots
    if (diagram.dots) {
      diagram.dots.forEach((dot) => {
        const cx = getStringX(dot.string);
        const cy = topY + (dot.fret - 0.5) * fretSpacing;

        this.ctx.beginPath();
        this.ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
        this.ctx.fill();

        // Finger Label
        if (dot.label) {
          this.ctx.save();
          this.ctx.fillStyle = this.theme === 'dark' ? '#0f172a' : '#fff';
          this.ctx.font = `bold ${ls * 0.6}px sans-serif`;
          this.ctx.textAlign = 'center';
          this.ctx.textBaseline = 'middle';
          this.ctx.fillText(dot.label, cx, cy);
          this.ctx.restore();
        }
      });
    }

    // Draw Open/Muted Strings
    const symbolY = topY - ls * 0.6;

    if (diagram.openStrings) {
      this.ctx.lineWidth = this.config.thinLineWidth;
      diagram.openStrings.forEach((str) => {
        const cx = getStringX(str);
        this.ctx.beginPath();
        this.ctx.arc(cx, symbolY, dotRadius * 0.7, 0, Math.PI * 2);
        this.ctx.stroke();
      });
    }

    if (diagram.mutedStrings) {
      this.ctx.lineWidth = this.config.thinLineWidth;
      diagram.mutedStrings.forEach((str) => {
        const cx = getStringX(str);
        const r = dotRadius * 0.7;
        this.ctx.beginPath();
        this.ctx.moveTo(cx - r, symbolY - r);
        this.ctx.lineTo(cx + r, symbolY + r);
        this.ctx.moveTo(cx + r, symbolY - r);
        this.ctx.lineTo(cx - r, symbolY + r);
        this.ctx.stroke();
      });
    }

    // Draw Barres
    if (diagram.barres) {
      diagram.barres.forEach((barre) => {
        const startX = getStringX(barre.startString);
        const endX = getStringX(barre.endString);
        const minX = Math.min(startX, endX);
        const maxX = Math.max(startX, endX);

        const cy = topY + (barre.fret - 0.5) * fretSpacing;

        this.ctx.save();
        this.ctx.lineWidth = dotRadius * 1.6;
        this.ctx.lineCap = 'round';
        this.ctx.beginPath();
        this.ctx.moveTo(minX, cy);
        this.ctx.lineTo(maxX, cy);
        this.ctx.stroke();
        this.ctx.restore();
      });
    }

    this.ctx.restore();
  }

  private drawStem(
    x: number,
    startY: number,
    endY: number,
    direction: 'up' | 'down',
    actualLs: number,
    color: string = this.defaultColor,
  ): void {
    this.ctx.save();
    this.ctx.strokeStyle = color;
    // The same weight the beamed path uses, scaled for grace and cue notes by the caller's
    // `actualLs`. These two paths drew stems at different widths until the weights were split.
    this.ctx.lineWidth = (this.config.stemWidth * actualLs) / this.staffLineSpacing;

    this.ctx.beginPath();
    this.ctx.moveTo(x, startY);
    this.ctx.lineTo(x, endY);
    this.ctx.stroke();
    this.ctx.restore();
  }

  /**
   * Draw the per-note staff text ("pizz.", "con sord.", anything typed in) for a
   * whole staff.
   *
   * This runs after every note has been drawn, so the stack engine knows where
   * all of them are; and it places the text above everything in its horizontal
   * span rather than in the first gap that fits. A wide instruction reaches over
   * the notes that follow it, and those had not been registered yet back when
   * this was done note-by-note.
   */
  /**
   * The staff's instructions — "sul pont.", "senza sord." — on the one line the passage needs.
   *
   * Words label the passage under them and belong at the outer edge of the stack, so each one
   * already asked to go outside everything in its own column. Asking per note left two
   * instructions on neighbouring beats at two heights, with nothing but luck keeping a long
   * one off its neighbour; a shared line is both the convention and the fix.
   */
  drawStaffTexts(staffLayout: StaffLayout): void {
    const ls = this.staffLineSpacing;
    const staffYLine = staffLayout.y;
    const elementHeight = ls * STAFF_TEXT_HEIGHT_SPACES;

    const all = staffLayout.measureLayouts.flatMap((ml) =>
      ml.noteLayouts.flatMap((nl) => {
        const text = nl.noteSet.notes[0]?.staffText;
        if (!text) return [];
        return [
          {
            x: nl.x,
            text,
            width: this.measureTextWidth(text, this.staffTextFont) || ls * 3,
            below: nl.noteSet.notes[0]?.staffTextPlacement === 'below',
            layout: nl,
            note: {
              partIndex: staffLayout.partIndex,
              staffIndex: staffLayout.staffIndex,
              measureIndex: ml.measureIndex,
              voiceIndex: nl.voiceIndex,
              noteIndex: nl.noteIndex,
            },
          },
        ];
      }),
    );

    // Each side keeps its own line. An instruction written under the staff shares the room
    // below it with the dynamics — they are the marks it is written beside, and the stack
    // this staff keeps is what stops the two from being set on top of each other.
    // Words written into the gap between a keyboard's hands that would land on the other hand's
    // notes go to the outer side of their own staff instead: the Nocturne's right-hand "più
    // rinforzando" was set on the left hand's high D♭ (EYE-T6).
    const facing = (side: 'above' | 'below') =>
      this.siblingEngines.filter((s) => (side === 'below' ? s.y > staffYLine : s.y < staffYLine));

    for (const t of all) {
      const side = t.below ? 'below' : 'above';
      const others = facing(side);
      if (others.length === 0) continue;
      const ideal =
        side === 'above'
          ? staffYLine - ls * STAFF_TEXT_IDEAL_SPACES
          : staffYLine + ls * (4 + STAFF_TEXT_IDEAL_SPACES + STAFF_TEXT_HEIGHT_SPACES);
      const own =
        this.stackEngine?.getTopmostY(
          t.x,
          t.x + t.width,
          ideal,
          elementHeight,
          side,
          'words',
          ls * 0.5,
        ) ?? ideal;
      // The text occupies [own, own + elementHeight] when below, and [own - elementHeight, own] when above.
      const testY = side === 'below' ? own + elementHeight : own - elementHeight;
      const testSide = side === 'below' ? 'above' : 'below';
      const struck = others.some(
        (o) =>
          // The other hand's notes, their marks and slurs — not the band reserved there for the
          // dynamics, which the words share by design.
          o.engine.getAvailableY(
            t.x,
            t.x + t.width,
            testY,
            elementHeight,
            testSide,
            'tuplet',
            0,
          ) !== testY,
      );
      if (struck) t.below = !t.below;
    }

    for (const side of ['above', 'below'] as const) {
      const texts = all.filter((t) => (side === 'below') === t.below);
      if (texts.length === 0) continue;

      // Four spaces from the top line to the bottom one.
      const staffEdge = side === 'above' ? staffYLine : staffYLine + ls * 4;
      // Partition texts into non-overlapping rows so texts that horizontally overlap
      // don't draw on top of each other at the exact same Y level.
      const rows: (typeof texts)[] = [];
      const sorted = [...texts].sort((a, b) => a.x - b.x);

      for (const t of sorted) {
        let placed = false;

        for (const row of rows) {
          const last = row[row.length - 1];

          if (t.x >= last.x + last.width + ls * 0.5) {
            row.push(t);
            placed = true;
            break;
          }
        }
        if (!placed) {
          rows.push([t]);
        }
      }

      for (const row of rows) {
        const levelY = this.resolveSharedLevel({
          columns: row.map((t) => ({ left: t.x, right: t.x + t.width })),
          category: 'words',
          side,
          idealY:
            side === 'above'
              ? staffEdge - ls * STAFF_TEXT_IDEAL_SPACES
              : staffEdge + ls * STAFF_TEXT_IDEAL_SPACES,
          height: elementHeight,
          padding: ls * 0.5,
          // A long instruction has to clear what it actually spans, and a bar with no
          // instruction should not push the line outward — so each word's own column, folded.
          clear: 'elements',
          staffLeft: staffLayout.x,
          staffRight: staffLayout.x + staffLayout.width,
        });

        const baseline = side === 'above' ? levelY : levelY + elementHeight;
        const boxTop = side === 'above' ? levelY - elementHeight : levelY;
        const boxBottom = side === 'above' ? levelY : levelY + elementHeight;

        for (const t of row) {
          this.withNoteMarkingOffset(t.layout, 'staffText', undefined, () => {
            this.drawStaffTextAt(
              t.x,
              baseline,
              t.text,
              this.markInk('staffText', t.layout, this.defaultColor),
            );
            this.recordMarking('staffText', t.layout, t.x, t.x + t.width, boxTop, boxBottom);
          });
          this.stackEngine?.registerOccupancy(t.x, t.x + t.width, boxTop, boxBottom, 'words');
          this.staffTextBoxes.push({
            ...t.note,
            left: t.x,
            right: t.x + t.width,
            top: boxTop,
            bottom: boxBottom,
          });
        }
      }
    }
  }

  /**
   * Roman-numeral analysis, last and outermost.
   *
   * After everything else under the staff, the dynamics included. They are drawn in the
   * connections pass, after the notes, and an analysis placed with its note was then sat on by
   * the `f` beside it (`q85`): a dynamic does not give way to what ranks outside it.
   */
  private drawStaffAnalysis(staffLayout: StaffLayout): void {
    const ls = this.staffLineSpacing;
    const staffYLine = staffLayout.y;
    const lyricsYOffset = staffLayout.lyricsYOffset;

    for (const noteLayout of getStaffNoteLayouts(staffLayout)) {
      const firstNote = noteLayout.noteSet.notes[0];
      if (!firstNote?.romanNumeral) continue;
      const x = noteLayout.x;
      const color = noteLayout.noteSet.color || this.defaultColor;

      // Roman-numeral analysis, last and outermost. A bass line can carry figures, words and a
      // dynamic all at once, and the analysis reads as the layer under all of them — so it is
      // placed after they have claimed their levels, and asks to go outside everything in its
      // column rather than into the first gap. Drawing it at a fixed offset, as this did, put
      // it straight under a below-staff dynamic.
      //
      // Behind Bars does not cover harmonic analysis; this is the convention analytical
      // editions use, not a rule from the book.
      const width = this.measureTextWidth(firstNote.romanNumeral, this.analysisFont) || ls * 2;
      const height = ls * 2.2;
      const idealY = staffYLine + ls * (lyricsYOffset + 1.4);
      let y = idealY;

      if (this.stackEngine) {
        y = this.stackEngine.getTopmostY(
          x - width / 2,
          x + width / 2,
          idealY,
          height,
          'below',
          'analysis',
          ls * 0.4,
        );
      }

      this.ctx.save();
      this.ctx.fillStyle = this.markInk('romanNumeral', noteLayout, color);
      this.ctx.font = this.analysisFont;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(firstNote.romanNumeral, x, y + height / 2);
      this.ctx.restore();
      this.recordMarking('romanNumeral', noteLayout, x - width / 2, x + width / 2, y, y + height);

      this.stackEngine?.registerOccupancy(x - width / 2, x + width / 2, y, y + height, 'analysis');
    }
  }

  /**
   * Which side of the notes a slur sits on.
   *
   * The rule looks at every stem the slur covers, not just the one it starts on: while they
   * all point the same way the slur goes on the notehead side, opposite them; as soon as they
   * are mixed it goes above, which is the only side clear of both. Deciding from the first
   * note alone meant a slur over a phrase that changes stem direction mid-way was guaranteed
   * to run through something.
   */
  /**
   * What a curve or a bracket has to arch clear of.
   *
   * Normally the marks that belong closer to the staff than it does: a slur is drawn outside
   * the staccato dots and *inside* the dynamics, which step outside it when their turn comes.
   *
   * A grand staff's dynamics are the exception. They are set on one line between the staves,
   * chosen before a single slur is drawn and deliberately not free to move — both hands read
   * the same mark — so nothing will step over the slur later. To the slur they are fixed
   * furniture, and it has to clear them like a notehead. Left out, the phrase marks of the
   * Sinfonia were drawn straight through its `mf` and `f`.
   *
   * The same holds for anything else the gap has to accommodate — an ottava bracket is
   * ranked inside the dynamics, so it never steps around them, and on a grand staff neither
   * of them could move: the bracket was drawn over the `p` it shared the gap with.
   *
   * Only there: where a staff keeps its own line the dynamic is free to step outside when its
   * turn comes, and making the mark clear it as well only pushed both further out.
   */
  private obstacleCategory(base: StackCategory): StackCategory {
    return this.dynamicPlacement.mode === 'between' ? 'dynamic' : base;
  }

  /**
   * Which side a slur arches on, from the stems of the notes it covers.
   *
   * On its own a slur goes opposite the stems. When another voice shares the staff under the
   * slur, it goes with them instead — each voice's slurs outward, on its stem side (Gould
   * p. 118) — because the notehead side is where the other voice is. Arching the upper voice's
   * slur down into the lower voice drew it straight through those notes, or, where the slur
   * was short, into a loop around them.
   */
  /**
   * A slur facing the gap between the hands, turned outward where the gap is taken: either by
   * a dynamic on the shared line standing at one of its ends, or by a slur from the other hand
   * also facing into the gap.
   *
   * That line is fixed — both hands read it — so the slur is what has to give, and it cannot
   * give at an end: an endpoint lifts at most two and a half spaces off its note, and the
   * letters stand about that far under a chord. Every slur that started over a shared `mf` or
   * `sf` was drawn out of the letters. Similarly, when both hands slur into the gap across the
   * same bars, their curves cross in an X (`35` Fauré Élégie m. 2). Turned to the outside, it
   * is clear of dynamics and of the other hand, which is where keyboard slurs go when the inside
   * is taken (Behind Bars p. 118, 120).
   */
  private clearOfSharedDynamics(
    dir: 'up' | 'down',
    start: NoteLayout,
    stop: NoteLayout | undefined,
    sharesStaff = false,
  ): 'up' | 'down' {
    if (sharesStaff || this.gapSide === undefined || dir !== this.gapSide) return dir;

    const reach = this.staffLineSpacing * 1.5;
    const atEnd = (note: NoteLayout | undefined) =>
      !!note && this.sharedLineDynamics.some((d) => note.x + reach > d.x1 && note.x - reach < d.x2);

    if (atEnd(start) || atEnd(stop)) return dir === 'up' ? 'down' : 'up';

    const stopX = stop ? stop.x : start.x + this.staffLineSpacing * 4;
    const inGapConflict = this.siblingGapSlurs.some(
      (s) => Math.max(start.x, s.x1) < Math.min(stopX, s.x2),
    );

    return inGapConflict ? (dir === 'up' ? 'down' : 'up') : dir;
  }

  /**
   * Finds slurs on the sibling staff across the keyboard gap that face into the gap.
   *
   * In keyboard music, when both hands slur into the gap between the staves, their curves
   * cross and meet in an X (Behind Bars p. 118, 120). Knowing where the other hand has
   * slurs directed into the gap allows this hand's slurs facing the gap to turn outward,
   * keeping the gap clear and matching Gould's rule: where both hands are slurred at the
   * same time, slurs go on the outer side of each staff.
   */
  private collectSiblingGapSlurs(
    sibling: StaffLayout,
    targetDir: 'up' | 'down',
  ): { x1: number; x2: number }[] {
    const sibNotes = sibling.measureLayouts
      .flatMap((ml) => ml.noteLayouts)
      .sort((a, b) => a.x - b.x);
    if (sibNotes.length === 0) return [];

    const result: { x1: number; x2: number }[] = [];
    const reach = this.staffLineSpacing * 1.5;
    const atSharedDyn = (note: NoteLayout | undefined) =>
      !!note && this.sharedLineDynamics.some((d) => note.x + reach > d.x1 && note.x - reach < d.x2);

    for (let i = 0; i < sibNotes.length; i++) {
      const current = sibNotes[i];
      const startSlurs = getNoteSetSlurs(current.noteSet).filter((s) => s.placement === 'start');
      if (startSlurs.length === 0) continue;

      for (const startSlur of startSlurs) {
        const slurNumber = startSlur.number || 1;
        const stopsHere = (nl: NoteLayout, idx: number) =>
          idx > i &&
          getNoteSetSlurs(nl.noteSet).some(
            (s) => s.placement === 'stop' && (s.number || 1) === slurNumber,
          );
        const ownVoiceStop = sibNotes.findIndex(
          (nl, idx) => nl.voiceIndex === current.voiceIndex && stopsHere(nl, idx),
        );
        const stopIndex = ownVoiceStop !== -1 ? ownVoiceStop : sibNotes.findIndex(stopsHere);
        const sibStop = stopIndex !== -1 ? sibNotes[stopIndex] : undefined;

        const slurRange = stopIndex !== -1 ? sibNotes.slice(i, stopIndex + 1) : sibNotes.slice(i);
        const stopVoice = stopIndex !== -1 ? sibNotes[stopIndex].voiceIndex : undefined;
        const covered =
          stopVoice === undefined || stopVoice === current.voiceIndex
            ? slurRange.filter((nl) => nl.voiceIndex === current.voiceIndex)
            : slurRange;
        const fromGrace = !!current.noteSet.notes[0]?.isGrace;
        const sharesStaff =
          !fromGrace &&
          (current.activeVoices > 1 ||
            slurRange.some((nl) => nl.voiceIndex !== current.voiceIndex && !nl.noteSet.isRest));
        const ruledDir = fromGrace
          ? this.graceSlurDirection(current, covered, sibNotes)
          : this.slurDirection(covered, sharesStaff);

        // A sibling slur with a shared dynamic turns outward away from the gap
        const sibFinalDir =
          startSlur.direction ||
          (fromGrace
            ? ruledDir
            : atSharedDyn(current) || atSharedDyn(sibStop)
              ? ruledDir === 'up'
                ? 'down'
                : 'up'
              : ruledDir);

        if (sibFinalDir === targetDir) {
          result.push({
            x1: current.x,
            x2: sibStop ? sibStop.x : current.x + this.staffLineSpacing * 4,
          });
        }
      }
    }

    return result;
  }

  /**
   * Which side a grace note's slur goes on.
   *
   * The notehead side, head to head (Gould p. 125), even with another voice on the staff —
   * the slur is a space long and fits between the voices. It goes outward, on the stem side,
   * where it cannot fit: when the other voice stands within two spaces of either end, or when
   * the other voice has a grace note of its own in the same column and the gap between them is
   * already the upper voice's. Left inward, two grace slurs crossed there, and one squeezed
   * between voices a second apart was drawn through the other voice's note.
   */
  private graceSlurDirection(
    grace: NoteLayout,
    covered: NoteLayout[],
    sortedLayouts: NoteLayout[],
  ): 'up' | 'down' {
    const ls = this.staffLineSpacing;
    const sharesStaff =
      grace.activeVoices > 1 || sortedLayouts.some((nl) => nl.voiceIndex !== grace.voiceIndex);
    const principal = covered[covered.length - 1];
    const hasVoiceAbove = sortedLayouts.some(
      (nl) =>
        nl.voiceIndex !== grace.voiceIndex &&
        !nl.noteSet.isRest &&
        Math.abs(nl.x - grace.x) < ls &&
        nl.y < grace.y,
    );
    const dir =
      principal && principal.stemDirection === StemDirection.Down && !hasVoiceAbove
        ? 'up'
        : this.slurDirection(covered, sharesStaff);
    const outward = dir === 'up' ? 'down' : 'up';
    // The other voice's rests stand in the way as much as its notes: Albéniz's *Tango* had a
    // lower-voice grace slur turned up into the upper voice's crotchet rest.
    const printedRest = (nl: NoteLayout) =>
      nl.noteSet.isRest &&
      !nl.noteSet.notes[0]?.noteheadDisplay?.hidden &&
      nl.restSharedWithVoice === undefined;
    const others = (col: NoteLayout) =>
      sortedLayouts.filter(
        (nl) =>
          nl.voiceIndex !== grace.voiceIndex &&
          (!nl.noteSet.isRest || printedRest(nl)) &&
          Math.abs(nl.x - col.x) < ls,
      );

    const obstacleYs = (nl: NoteLayout) => {
      if (nl.noteSet.isRest) return [nl.y - ls * 1.5, nl.y + ls * 1.5];
      const ys = nl.noteheadLayouts.flatMap((nh) => {
        const sign = nh.resolvedAccidental ?? nh.note.accidental;
        const ink = sign ? accidentalInkSpaces(sign) : undefined;
        return [nh.y, ...(ink ? [nh.y + ink.top * ls, nh.y + ink.bottom * ls] : [])];
      });
      if (nl.stemTopY !== undefined) ys.push(nl.stemTopY);
      if (nl.stemBottomY !== undefined) ys.push(nl.stemBottomY);
      return ys.length > 0 ? ys : [nl.y];
    };

    const partnerAbove = others(grace).some(
      (nl) => !!nl.noteSet.notes[0]?.isGrace && nl.y < grace.y,
    );
    if (dir === 'up' && partnerAbove) return outward;

    const partnerBelow = others(grace).some(
      (nl) =>
        nl.stemDirection === StemDirection.Down ||
        (nl.stemBottomY !== undefined && nl.stemBottomY > grace.y + ls * 0.5) ||
        nl.y > grace.y,
    );
    if (dir === 'down' && partnerBelow) return outward;

    const ends = [grace, covered[covered.length - 1]];
    const crowded = (side: 'up' | 'down') =>
      ends.some((end) => {
        const own = obstacleYs(end);
        const edge = side === 'up' ? Math.min(...own) : Math.max(...own);
        return others(end)
          .flatMap(obstacleYs)
          .some((y) =>
            side === 'up' ? y < edge && edge - y < ls * 4.5 : y > edge && y - edge < ls * 4.5,
          );
      });

    return crowded(dir) && !crowded(outward) ? outward : dir;
  }

  private slurDirection(
    covered: NoteLayout[],
    sharesStaff = false,
    siblingNotes?: readonly NoteLayout[],
  ): 'up' | 'down' {
    const pitched = covered.filter((nl) => !nl.noteSet.isRest);
    if (pitched.length === 0) return 'up';

    const first = pitched[0].stemDirection;
    const uniform = pitched.every((nl) => nl.stemDirection === first);

    // Stems pointing both ways under one slur settle it by the stems alone only where the staff
    // has one voice. Where voices share it, the part's own stems say which part it is — the upper
    // part's slurs go up, the lower part's down (Behind Bars p. 119) — and a voice whose notes are
    // stemmed both ways belongs to the part most of them are in.
    if (!uniform) {
      if (!sharesStaff) return this.mixedStemSlurSide;

      const up = pitched.filter((nl) => nl.stemDirection === StemDirection.Up).length;

      if (up * 2 !== pitched.length) {
        return up * 2 > pitched.length ? 'up' : 'down';
      }

      // When stem directions are tied 50/50, determine side by relative pitch against sibling voice(s)
      if (siblingNotes && siblingNotes.length > 0) {
        const ls = this.staffLineSpacing;
        const concurrentCovered = pitched.filter((n) =>
          siblingNotes.some((s) => !s.noteSet.isRest && Math.abs(n.x - s.x) < ls * 1.5),
        );
        const concurrentSiblings = siblingNotes.filter(
          (s) => !s.noteSet.isRest && pitched.some((n) => Math.abs(n.x - s.x) < ls * 1.5),
        );

        if (concurrentCovered.length > 0 && concurrentSiblings.length > 0) {
          const covY =
            concurrentCovered.reduce((sum, n) => sum + n.y, 0) / concurrentCovered.length;
          const sibY =
            concurrentSiblings.reduce((sum, s) => sum + s.y, 0) / concurrentSiblings.length;

          return covY <= sibY ? 'up' : 'down';
        }

        const coveredAvgY = pitched.reduce((sum, n) => sum + n.y, 0) / pitched.length;
        const siblingPitched = siblingNotes.filter((n) => !n.noteSet.isRest);

        if (siblingPitched.length > 0) {
          const sibAvgY = siblingPitched.reduce((sum, n) => sum + n.y, 0) / siblingPitched.length;

          return coveredAvgY <= sibAvgY ? 'up' : 'down';
        }
      }

      return this.mixedStemSlurSide;
    }
    if (sharesStaff) {
      // Two parts on a staff are told apart by their stems, and each takes its outer side: the
      // upper part's slurs up, the lower part's down (Behind Bars p. 119). Reading it from where
      // the notes happen to stand sent a stem-up voice that dipped below its neighbour's notes
      // into the gap between the two (EYE-S8).
      const siblingStems = (siblingNotes ?? []).filter((n) => !n.noteSet.isRest);
      const opposite = siblingStems.filter((n) => n.stemDirection !== first).length;

      if (siblingStems.length > 0 && opposite === siblingStems.length) {
        return first === StemDirection.Up ? 'up' : 'down';
      }

      if (siblingNotes && siblingNotes.length > 0) {
        // Behind Bars p. 119: In two-part writing on a single staff, slurs for the upper part
        // curve upwards, and slurs for the lower part curve downwards.
        // Compare at concurrent onsets where both voices sound together to avoid descending melodies
        // skewing the overall average below a single held/isolated sibling note.
        const ls = this.staffLineSpacing;
        const concurrentCovered = pitched.filter((n) =>
          siblingNotes.some((s) => !s.noteSet.isRest && Math.abs(n.x - s.x) < ls * 1.5),
        );
        const concurrentSiblings = siblingNotes.filter(
          (s) => !s.noteSet.isRest && pitched.some((n) => Math.abs(n.x - s.x) < ls * 1.5),
        );

        if (concurrentCovered.length > 0 && concurrentSiblings.length > 0) {
          const covY =
            concurrentCovered.reduce((sum, n) => sum + n.y, 0) / concurrentCovered.length;
          const sibY =
            concurrentSiblings.reduce((sum, s) => sum + s.y, 0) / concurrentSiblings.length;

          return covY <= sibY ? 'up' : 'down';
        }

        const coveredAvgY = pitched.reduce((sum, n) => sum + n.y, 0) / pitched.length;
        const siblingPitched = siblingNotes.filter((n) => !n.noteSet.isRest);

        if (siblingPitched.length > 0) {
          const sibAvgY = siblingPitched.reduce((sum, n) => sum + n.y, 0) / siblingPitched.length;

          return coveredAvgY <= sibAvgY ? 'up' : 'down';
        }
      }

      return first === StemDirection.Up ? 'up' : 'down';
    }
    return first === StemDirection.Up ? 'down' : 'up';
  }

  /**
   * Which way a tie curves away from one notehead.
   *
   * A single note ties on the side opposite its stem. In a *chord* the ties fan: those on the
   * upper notes curve up and those on the lower notes curve down, so each clears its own
   * notehead. Taking the stem's direction for every note of the chord — as this did — sent
   * them all the same way and ran the inner ties straight through the notes beyond them.
   *
   * A note exactly at the chord's midpoint has no side to prefer, so it keeps the single-note
   * rule.
   */
  /**
   * Where a hairpin that opens and closes on one note ends: where that note does.
   *
   * MusicXML writes the stop of a diminuendo under a whole-bar note *after* the note, and the
   * importer folds both ends onto it. Drawn two spaces long, as it was, the wedge under Verdi's
   * tied semibreves was a `>` beside the notehead — an accent, not a diminuendo. Gould runs a
   * hairpin to where the change ends: here the next note on the staff, or the barline if that
   * comes first, with a little air before either.
   */
  /** Where a note stops sounding on the page: its voice's next note, or its barline. */
  private noteEndX(note: NoteLayout, staffLayout: StaffLayout): number {
    const ls = this.staffLineSpacing;
    const bar = staffLayout.measureLayouts.find((ml) => note.x >= ml.x && note.x < ml.x + ml.width);
    const barEnd = bar ? bar.x + bar.width : staffLayout.x + staffLayout.width;
    const next = (bar?.noteLayouts ?? [])
      .filter(
        (nl) =>
          nl.voiceIndex === note.voiceIndex && nl.x > note.x + ls * 0.5 && !nl.noteSet.isGrace,
      )
      .reduce((min, nl) => Math.min(min, nl.x), Infinity);

    return Math.min(barEnd, next) - ls;
  }

  private singleNoteHairpinEnd(current: NoteLayout, staffLayout: StaffLayout): number {
    const ls = this.staffLineSpacing;
    const bar = staffLayout.measureLayouts.find(
      (ml) => current.x >= ml.x && current.x < ml.x + ml.width,
    );
    const barEnd = bar ? bar.x + bar.width : staffLayout.x + staffLayout.width;
    const next = staffLayout.measureLayouts
      .flatMap((ml) => ml.noteLayouts)
      .filter((nl) => nl.x > current.x + ls * 0.5 && !nl.noteSet.isGrace)
      .reduce((min, nl) => Math.min(min, nl.x), Infinity);

    return Math.min(barEnd, next) - ls;
  }

  /**
   * Where a tie's tip sits horizontally: clear of the notehead's own ink, by `TIE_NOTEHEAD_GAP`.
   *
   * `side` is +1 for the tie leaving a note to the right and -1 for the one arriving from the
   * left. The head's drawn extent is asked for rather than assumed, so a semibreve — half again
   * as wide as a crotchet head — pushes its ties out without a second case for it.
   */
  /** Every notehead standing in this note's column on the staff, whichever voice drew it. */
  private columnHeads(layout: NoteLayout | undefined, all: NoteLayout[]): NoteheadLayout[] {
    if (!layout) return [];
    // Two voices a second apart stand side by side, a head's width and a little more apart.
    const reach = this.staffLineSpacing * 1.6;
    return all
      .filter((nl) => !nl.noteSet.isRest && Math.abs(nl.x - layout.x) < reach)
      .flatMap((nl) => nl.noteheadLayouts);
  }

  /** Where a flagged note's flag ends on the right, or `undefined` for a note without one. */
  private flagRightX(nl: NoteLayout): number | undefined {
    const ns = nl.noteSet;
    if (ns.isRest || ns.beamGroup !== undefined || ns.notes[0]?.isGrace) return undefined;

    const glyph = flagGlyph(ns.duration, nl.stemDirection === StemDirection.Up ? 'up' : 'down');
    if (!glyph) return undefined;

    // The font's own width where it is measured; the engraved quaver flag is about a space.
    const ink = smuflInkBox(glyph);
    const width = ink.right > ink.left ? ink.right : 1.1;
    return nl.stemX + width * this.staffLineSpacing;
  }

  private tieAnchorX(
    nh: NoteheadLayout,
    clef: Clef,
    side: 1 | -1,
    column: readonly NoteheadLayout[] = [],
  ): number {
    const ls = this.staffLineSpacing;

    const edgeOf = (h: NoteheadLayout) => {
      const head = noteheadExtents(
        h.note.duration,
        this.noteheadFor(h.note, clef) ?? NoteheadShape.Normal,
        ls,
      );
      return h.x + (side === 1 ? head.right : head.left);
    };

    // A tie to one note of a second starts and ends clear of the pair, not of its own head.
    // The second's other head stands half a space away on the far side of the stem, so a tie
    // measured from its own head ran straight through its neighbour — in either voice, which
    // is why `column` is every head at this x on the staff, not only this chord's.
    const neighbours = column.filter((h) => h !== nh && Math.abs(h.y - nh.y) <= ls * 0.6);
    const edges = [nh, ...neighbours].map(edgeOf);
    const edge = side === 1 ? Math.max(...edges) : Math.min(...edges);
    const clearOfHead = edge + side * ls * TIE_NOTEHEAD_GAP;

    // A tie into a chord ends short of the chord's accidentals (Gould, ties), whichever of its
    // notes carries them: measured from the head alone, a tie across the barline ran into the
    // natural of the note a third below the one it was tied to.
    if (side === -1) {
      let end = clearOfHead;

      for (const h of [nh, ...column]) {
        const sign = h.resolvedAccidental ?? h.note.accidental;
        if (h.accidentalX === undefined || !sign) continue;

        const ink = accidentalInkSpaces(sign);

        if (nh.y + ls * 0.5 < h.y + ink.top * ls || nh.y - ls * 0.5 > h.y + ink.bottom * ls) {
          continue;
        }

        const halfWidth = ((accidentalAdvanceSpaces(sign) ?? 1) / 2) * ls;
        end = Math.min(end, h.accidentalX - halfWidth - ls * TIE_NOTEHEAD_GAP);
      }

      return end;
    }

    // A tie leaving a dotted note starts after the dot (Gould, ties): measured from the head
    // alone it began on the dot, and on a dotted minim the arc and the dot read as one blot.
    // Same geometry as `drawNoteSet`'s dot column: 0.15 space off the head, then the dots.
    const dots = nh.note.dotCount;

    if (side === 1 && dots > 0) {
      const lastDotRight = nh.x + ls * (0.15 + this.noteDotDistance + (dots - 1) * 0.4 + 0.15);
      return Math.max(clearOfHead, lastDotRight + ls * TIE_NOTEHEAD_GAP);
    }

    return clearOfHead;
  }

  /**
   * Keep every rest inside a beamed group clear of the beam over it.
   *
   * Each rest is placed from where the layout put it — remembered on the layout the first time,
   * so drawing the same page again, or a system reused after an edit elsewhere, starts from the
   * same place and cannot drift. It steps away from the beam by whole staff spaces, so it lands
   * on a line or in a space like any rest, but never further than `REST_UNDER_BEAM_MAX_REACH`
   * beyond the staff. What it still lacks is returned: how far the beam itself has to move away
   * from the notes, rounded up to a half space as the stem correction above is.
   *
   * Only the beams that actually pass over the rest are counted. Secondary beams stop at a rest
   * in the ordinary path; a file's own levels may carry one through, and a feathered beam spans
   * the whole group.
   */
  private clearRestsUnderBeam(
    noteLayouts: NoteLayout[],
    direction: StemDirection,
    beamYAt: (x: number) => number,
    staffMiddleY: number,
    ls: number,
    beamThickness: number,
    beamGap: number,
    fanBeams?: number,
  ): number {
    const staffLs = this.staffLineSpacing;
    const up = direction === StemDirection.Up;
    const clearance = staffLs * REST_UNDER_BEAM_CLEARANCE;
    const staffEdge = staffMiddleY + (up ? 2 : -2) * staffLs;
    const limit = staffEdge + (up ? 1 : -1) * REST_UNDER_BEAM_MAX_REACH * staffLs;
    let lift = 0;

    for (const nl of noteLayouts) {
      if (!nl.noteSet.isRest || nl.restSharedWithVoice !== undefined) continue;
      if (nl.noteSet.notes[0]?.noteheadDisplay?.hidden) continue;
      // A rest the file placed itself stays where it was put.
      if (restPlacedByFile(nl.noteSet.notes[0], nl.lineCount)) continue;

      const base = nl.restUnderBeamBaseY ?? nl.stemTopY;
      nl.restUnderBeamBaseY = base;

      const levels =
        fanBeams ??
        1 +
          Object.entries(nl.noteSet.beamLevels ?? {}).filter(
            ([level, state]) => Number(level) >= 2 && state === 'continue',
          ).length;
      const depth = (levels - 1) * (beamThickness + beamGap) + beamThickness;
      const beamEdgeY = beamYAt(nl.x);
      // The beam's edge nearest the rest: under an up-stem beam its bottom, over a down-stem one
      // its top.
      const innerEdge = up ? beamEdgeY + depth : beamEdgeY - depth;

      const ext = restExtents(nl.noteSet.duration, ls);
      const clearAt = (y: number) =>
        up ? y + ext.top >= innerEdge + clearance : y + ext.bottom <= innerEdge - clearance;
      const withinReach = (y: number) => (up ? y + ext.bottom <= limit : y + ext.top >= limit);

      let y = base;

      for (let step = 0; step < 8 && !clearAt(y); step++) {
        const next = y + (up ? staffLs : -staffLs);
        if (!withinReach(next)) break;
        y = next;
      }

      if (!clearAt(y)) {
        const short = up
          ? innerEdge + clearance - (y + ext.top)
          : y + ext.bottom - (innerEdge - clearance);
        lift = Math.max(lift, Math.ceil(short / (staffLs / 2)) * (staffLs / 2));
      }

      nl.y = y;
      nl.stemTopY = y;
      nl.stemBottomY = y;
    }

    return lift;
  }

  /** How far a tie moves to keep its arch and tips off the staff lines; see `tieLineNudge`. */
  private tieNudge(
    y: number,
    direction: 'up' | 'down',
    width: number,
    staffMiddleY: number,
    lineCount: number,
  ): number {
    return tieLineNudge({
      y,
      direction,
      width,
      staffMiddleY,
      lineCount,
      ls: this.staffLineSpacing,
      staffLineWidth: this.config.staffLineWidth,
    });
  }

  /** Whether a voice other than this note's sounds on the staff between two x positions. */
  private otherVoiceBetween(
    layouts: NoteLayout[],
    note: NoteLayout,
    fromX: number,
    toX: number,
  ): boolean {
    return layouts.some(
      (nl) =>
        nl.voiceIndex !== note.voiceIndex &&
        nl.restSharedWithVoice === undefined &&
        nl.x >= fromX &&
        nl.x <= toX,
    );
  }

  /**
   * The note a held tie ends on: the first later note of the voice that sounds the pitch, if the
   * file closes the tie there, and every note between is itself held on — the tied arpeggio.
   */
  private heldTieEnd(
    layouts: NoteLayout[],
    from: number,
    voice: number,
    midi: number,
    tieNumber: number,
  ): NoteLayout | undefined {
    for (const nl of layouts.slice(from + 1)) {
      if (nl.voiceIndex !== voice || nl.noteSet.notes[0]?.isGrace) continue;
      if (nl.noteSet.isRest) return undefined;
      const head = nl.noteheadLayouts.find((h) => h.note.pitch?.midiNumber === midi);

      // Only a run of held notes, each tied on in its turn, is a tied arpeggio: a note between
      // that is let go means the tie the file left open has nothing to do with the later note.
      if (!head) {
        const heldOn = nl.noteheadLayouts.some((h) =>
          (h.note.tieSpans ?? []).some(
            (t) => t.placement === 'start' || t.placement === 'continue',
          ),
        );
        if (!heldOn) return undefined;
        continue;
      }

      return (head.note.tieSpans ?? []).some(
        (s) =>
          (s.placement === 'stop' || s.placement === 'continue') && (s.number || 1) === tieNumber,
      )
        ? nl
        : undefined;
    }
    return undefined;
  }

  /**
   * Whether a tie leaving `nh` on this side would run through what stands between its ends: the
   * heads and accidentals of the other voices, in the band the arc occupies.
   */
  private tieBlocked(
    dir: 'up' | 'down',
    nh: NoteheadLayout,
    from: NoteLayout,
    endX: number,
    layouts: NoteLayout[],
  ): boolean {
    const ls = this.staffLineSpacing;
    const sign = dir === 'up' ? -1 : 1;
    // The arc stands off its head by up to a space and a quarter.
    const top = Math.min(nh.y + sign * ls * 0.2, nh.y + sign * ls * 1.3);
    const bottom = Math.max(nh.y + sign * ls * 0.2, nh.y + sign * ls * 1.3);
    const x1 = from.x + ls * 0.4;
    const x2 = endX - ls * 0.4;

    return layouts.some(
      (nl) =>
        nl.voiceIndex !== from.voiceIndex &&
        !nl.noteSet.isRest &&
        nl.noteheadLayouts.some((h) => {
          if (h.x + ls * 0.9 > x1 && h.x < x2 && h.y + ls * 0.5 > top && h.y - ls * 0.5 < bottom)
            return true;
          const accidental = printedAccidental(h.note, h.resolvedAccidental);
          if (h.accidentalX === undefined || !accidental) return false;
          if (h.accidentalX < x1 - ls * 0.5 || h.accidentalX > x2) return false;
          const ink = accidentalInkSpaces(accidental);
          return h.y + ink.bottom * ls > top && h.y + ink.top * ls < bottom;
        }),
    );
  }

  private tieDirection(
    noteLayout: NoteLayout,
    nh: NoteheadLayout,
    sharesStaff = false,
  ): 'up' | 'down' {
    const opposite = noteLayout.stemDirection === StemDirection.Up ? 'down' : 'up';
    const heads = noteLayout.noteheadLayouts;

    // With another voice sounding under/over it, a single note's tie curves away from the
    // other voice: upper voice curves up, lower voice curves down (Behind Bars p. 64).
    if (heads.length < 2) {
      if (!sharesStaff) return opposite;
      if (noteLayout.voiceIndex !== undefined && noteLayout.voiceIndex > 0) return 'down';
      return noteLayout.stemDirection === StemDirection.Down ? 'down' : 'up';
    }

    const positions = heads.map((h) => h.staffPosition);
    const midpoint = (Math.min(...positions) + Math.max(...positions)) / 2;

    if (nh.staffPosition > midpoint) return 'up';
    if (nh.staffPosition < midpoint) return 'down';
    return opposite;
  }

  /**
   * The one level a whole category of marks shares across a staff.
   *
   * This is the shape `STK-E2` asks for, and the thing chord symbols, lyric verses and staff
   * instructions had each grown their own copy of. A level shared by a category cannot be found
   * one note at a time — that is the whole finding behind `STK-L1`–`L3` — so it is resolved
   * once here, from what is already registered, and every member of the category is then drawn
   * on it.
   *
   * `clear` says what the level has to get out of the way of:
   *
   * - `'staff'` — everything under the staff's whole width. The safe answer, and the right one
   *   for a category whose members are read as a continuous line across the system.
   * - `'elements'` — the outermost of what each member's own column requires. Tighter, because
   *   a bar with nothing in this category does not push the line outward.
   *
   * Returns the ideal untouched when there is no stack engine, which is what keeps the
   * measurement-free paths (tests, first paint) drawing something sensible.
   */
  private resolveSharedLevel(options: {
    columns: { left: number; right: number }[];
    category: StackCategory;
    side: 'above' | 'below';
    idealY: number;
    height: number;
    padding: number;
    clear: 'staff' | 'elements';
    staffLeft: number;
    staffRight: number;
    extraEngines?: VerticalStackEngine[];
  }): number {
    const { columns, category, side, idealY, height, padding, clear, extraEngines } = options;
    const engines = [this.stackEngine, ...(extraEngines ?? [])].filter(
      (e): e is VerticalStackEngine => e !== undefined,
    );

    if (engines.length === 0 || columns.length === 0) return idealY;

    const ranges =
      clear === 'staff' ? [{ left: options.staffLeft, right: options.staffRight }] : columns;

    let level = idealY;

    for (const engine of engines) {
      for (const range of ranges) {
        const candidate = engine.getTopmostY(
          range.left,
          range.right,
          idealY,
          height,
          side,
          category,
          padding,
        );
        // Outermost wins: the line has to clear the deepest thing any member sits over.
        level = side === 'above' ? Math.min(level, candidate) : Math.max(level, candidate);
      }
    }

    return level;
  }

  /**
   * The two families that share one level across a staff: chord symbols above, lyric verses
   * below.
   *
   * Both used to be placed note by note, each syllable and each symbol asking the stack engine
   * for room of its own — so four chord symbols over a leaping bar came out at four heights,
   * and a syllable whose note also carried fingering and two articulations was pushed below
   * its neighbours, breaking the line of the text under exactly the notes that are hardest to
   * read. A level shared by a category cannot be found one note at a time.
   *
   * Run once per staff, after every note has registered and before the spans are drawn: the
   * level clears the notes and their marks, and the pedal and the words placed later then
   * stack outside these in turn.
   */
  drawStaffLevels(staffLayout: StaffLayout): void {
    // A chord chart draws its own symbols as part of the bar, centred on the staff line.
    if (this.config.scoreType === 'chordChart') return;

    const staffYLine = staffLayout.y;
    const noteLayouts = getStaffNoteLayouts(staffLayout);
    if (noteLayouts.length === 0) return;

    const left = staffLayout.x - staffLayout.preMeasureLayout.width;
    const right = staffLayout.x + staffLayout.width;

    this.drawLyricBaselines(noteLayouts, staffYLine, staffLayout.lyricsYOffset, left, right);
  }

  private drawStaffChordSymbols(staffLayout: StaffLayout): void {
    if (this.config.scoreType === 'chordChart') return;

    const staffYLine = staffLayout.y;
    const noteLayouts = getStaffNoteLayouts(staffLayout);
    if (noteLayouts.length === 0) return;

    const left = staffLayout.x - staffLayout.preMeasureLayout.width;
    const right = staffLayout.x + staffLayout.width;

    this.drawChordSymbolLevel(noteLayouts, staffYLine, left, right);
  }

  /** Every chord symbol on the staff, on the one line the highest of them needs. */
  private drawChordSymbolLevel(
    noteLayouts: NoteLayout[],
    staffYLine: number,
    left: number,
    right: number,
  ): void {
    const ls = this.staffLineSpacing;
    const withChords = noteLayouts.filter((nl) => nl.noteSet.notes[0]?.chord);
    if (withChords.length === 0) return;

    const height = ls * CHORD_SYMBOL_ROW_SPACES;
    const measured = withChords.map((nl) => {
      const chord = nl.noteSet.notes[0].chord!;
      const width =
        this.measureTextWidth(chordSymbolDisplay(chord), this.chordSymbolFont()) || ls * 3;
      return { nl, chord, width };
    });
    const y = this.resolveSharedLevel({
      columns: measured.map(({ nl, width }) => ({
        left: nl.x - width / 2,
        right: nl.x + width / 2,
      })),
      category: 'chordSymbol',
      side: 'above',
      idealY: staffYLine - ls * 4,
      height,
      padding: ls * 0.6,
      // A line of chord symbols is read straight across, so it clears the whole staff.
      clear: 'staff',
      staffLeft: left,
      staffRight: right,
    });

    for (const { nl, chord, width } of measured) {
      this.withNoteMarkingOffset(nl, 'chordSymbol', undefined, () => {
        this.drawChordSymbolAt(
          nl.x,
          y,
          chord,
          1,
          this.markInk('chordSymbol', nl, this.defaultColor),
        );
        this.recordMarking('chordSymbol', nl, nl.x - width / 2, nl.x + width / 2, y - height, y);
      });
      this.stackEngine?.registerOccupancy(
        nl.x - width / 2,
        nl.x + width / 2,
        y - height,
        y,
        'chordSymbol',
      );
    }
  }

  /** Every verse on the staff, each on its own baseline, evenly spaced. */
  private drawLyricBaselines(
    noteLayouts: NoteLayout[],
    staffYLine: number,
    lyricsYOffset: number,
    left: number,
    right: number,
  ): void {
    const ls = this.staffLineSpacing;
    const verses = Math.max(0, ...noteLayouts.map((nl) => nl.noteSet.allLyrics.length));
    if (verses === 0) return;

    const lineHeight = ls * 1.5;
    const top = this.resolveSharedLevel({
      columns: noteLayouts.map((nl) => ({ left: nl.x, right: nl.x })),
      category: 'lyric',
      side: 'below',
      idealY: staffYLine + ls * lyricsYOffset,
      height: lineHeight,
      padding: ls * 0.3,
      // The text has to run in a straight line under the whole system, so it clears all of it.
      clear: 'staff',
      staffLeft: left,
      staffRight: right,
    });

    /**
     * The syllables already set, per verse. Two voices of one staff singing the same word carry
     * it twice in the file; set twice they print on top of each other as one heavy, blurred
     * syllable (*Laudate Dominum*'s "te", `lyric×lyric` 0.86 — EYE-L7). The second is dropped.
     */
    const set: { verse: number; text: string; x: number; right: number }[] = [];

    for (const nl of noteLayouts) {
      nl.noteSet.allLyrics.forEach((lyric, verse) => {
        let lyricX = nl.x;
        const y = top + verse * lineHeight;
        const placement = lyric.placement;
        const text = NoteRenderer.lyricText(lyric);

        if (
          text.trim() &&
          set.some(
            (s) =>
              s.verse === verse &&
              (Math.abs(s.x - nl.x) < ls * 0.5 ||
                (s.text === text && Math.abs(s.x - nl.x) < ls * 1.5)),
          )
        ) {
          return;
        }

        // The file's sideways nudge is kept. Its height is not: MusicXML's `default-y` names
        // the syllable's baseline in the exporter's own spacing, which the system layout neither
        // measures nor reserves, and read as the top of the line it set the words a space and a
        // half low — onto the next system in `47`, and under Fauré's left hand in `30`. Every
        // syllable of a verse stands on the verse's own line, where the layout left room for it.
        if (placement?.relativeX !== undefined) lyricX += (placement.relativeX / 10) * ls;

        const width =
          this.measureTextWidth(NoteRenderer.lyricText(lyric), this.lyricFont) || ls * 2;

        // Behind Bars p. 433: syllables on the same verse baseline must keep clear of each other.
        // Where notes are spaced closely (e.g. polyphonic clashes on a second), nudge the syllable
        // rightward so adjacent syllables maintain at least 0.2 spaces of clear paper.
        const prevOnVerse = set.filter((s) => s.verse === verse && s.x <= nl.x).pop();

        if (prevOnVerse && lyricX - width / 2 < prevOnVerse.right + ls * 0.2) {
          lyricX = prevOnVerse.right + ls * 0.2 + width / 2;
        }

        set.push({ verse, text, x: nl.x, right: lyricX + width / 2 });

        const tops = this.lyricTops.get(nl) ?? [];
        tops[verse] = y;
        this.lyricTops.set(nl, tops);

        const bounds = this.lyricBounds.get(nl) ?? [];
        bounds[verse] = { left: lyricX - width / 2, right: lyricX + width / 2 };
        this.lyricBounds.set(nl, bounds);

        this.withNoteMarkingOffset(nl, 'lyric', verse, () => {
          this.drawLyricAt(
            lyricX,
            y,
            lyric,
            this.markInk('lyric', nl, nl.noteSet.color || this.defaultColor, verse),
          );
          this.recordMarking(
            'lyric',
            nl,
            lyricX - width / 2,
            lyricX + width / 2,
            y,
            y + lineHeight,
            verse,
          );
        });
        this.stackEngine?.registerOccupancy(
          lyricX - width / 2,
          lyricX + width / 2,
          y,
          y + lineHeight,
          'lyric',
        );
      });
    }
  }

  /**
   * Claim the band a drawn curve occupies — the strip between its endpoints and its arch.
   *
   * The same shape the slur block registers, factored out so a tie can use it too. A tie is
   * drawn on the notehead side, which is exactly where that note's articulations are, so a
   * curve nothing else can see is a curve something else will be stacked on top of.
   */
  /**
   * The curvature that arches a slur between these ends clear of the notes under it.
   *
   * `ownColumns` reads what is already stacked in each note's column from the stack engine,
   * which holds one staff's marks: a slur crossing to another staff passes notes the engine
   * does not hold, and asking it about their columns returned this staff's ink instead.
   */
  private slurCurvatureClearing(
    betweenNotes: NoteLayout[],
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    finalDir: 'up' | 'down',
    ownColumns = true,
    destNote?: NoteLayout,
    isFragment = false,
  ): { curvature: number; startY: number; endY: number } {
    const ls = this.staffLineSpacing;
    const clearance = ls * 1.2;
    const span = endX - startX;

    /** How much of the arch the curve has reached at this fraction of its span. */
    const archProfile = (t: number) => 3 * t * (1 - t);

    interface Obstacle {
      t: number;
      needed: number;
      /** What an end may be lifted for here — `needed` without the line between the hands. */
      lift: number;
      nearLift?: number;
    }
    // Two readings of what the slur passes over. `under`: the notes and whatever is stacked
    // on them, with a mark that has room beneath it left above the slur as a ceiling. `over`:
    // everything in the column, the slur outside all of it.
    const under: Obstacle[] = [];
    const over: Obstacle[] = [];
    const ceilings: { t: number; limit: number }[] = [];
    const outwardOf = (a: number, b: number) =>
      finalDir === 'up' ? Math.min(a, b) : Math.max(a, b);
    const offset = (baselineY: number, y: number) =>
      finalDir === 'up' ? baselineY - y : y - baselineY;
    /** Room a slur needs to thread between a note's ink and a mark beyond it. */
    //
    // Threaded under a mark, a slur keeps half a space off the notes rather than its usual
    // clearance: a long slur under a right hand's beams, with the `pp cresc.` between the hands a
    // space and a half below them, is drawn nearly flat between the two (Behind Bars p. 107: a
    // long slur may be flat), not dived under the words or lifted into them (`23`).
    const threadClearance = ls * 0.6;
    const threadGap = threadClearance + ls * 0.6;

    for (const note of betweenNotes) {
      if (isUndrawnRest(note)) continue;
      const validNoteYs = note.noteheadLayouts.flatMap((nh) => [nh.y - ls * 0.5, nh.y + ls * 0.5]);
      const hasFlag = this.flagRightX(note) !== undefined;
      const flagY = hasFlag
        ? finalDir === 'up'
          ? note.stemTopY - ls * 0.8
          : note.stemBottomY + ls * 0.8
        : undefined;

      // A beamed stem ends at its beam's outer edge, not at the unbeamed tip the layout gives
      // it: read from the tip, an arch over a rising beamed scale ran into the beam, and a
      // broken half over one was stepped up three and a half spaces to clear it (`23`).
      const beamTip = this.beamTips.get(note);
      const noteYs = [
        ...(validNoteYs.length > 0 ? validNoteYs : [note.y - ls * 0.5, note.y + ls * 0.5]),
        note.stemTopY,
        note.stemBottomY,
        ...(flagY !== undefined ? [flagY] : []),
        ...(beamTip !== undefined ? [beamTip] : []),
      ].filter((y) => Number.isFinite(y));
      const noteReach = noteYs.length > 0 ? noteYs.reduce(outwardOf) : note.y;

      // Whatever is already stacked in this note's own column — staccato dots, accents,
      // ornaments, bowing. A slur is drawn outside them, not between them and the note.
      //
      // Taken outward from the notes a box at a time. A mark that leaves room to pass under it
      // is where the stack stops: a `cresc.` three spaces over a beam is not something a slur
      // on that beam goes over, and arching over it turned the slur into a spike (`11`).
      const stack = ownColumns
        ? this.stackEngine?.stackFrom(
            note.x - ls * 0.75,
            note.x + ls * 0.75,
            finalDir === 'up' ? 'above' : 'below',
            noteReach,
            threadGap,
            this.obstacleCategory('slur'),
          )
        : undefined;
      const reach = stack?.reach ?? noteReach;
      const ceiling = stack?.ceiling;
      const everything = stack?.outermost ?? noteReach;
      // The same column without the wedges between a keyboard's hands: what an end may be
      // lifted for. A wedge steps off the slur, and a left hand's slur ending a space under one
      // was lifted into it; the arch clears it, or the slur ends under it.
      const liftReach = ownColumns
        ? (this.stackEngine?.stackFrom(
            note.x - ls * 0.75,
            note.x + ls * 0.75,
            finalDir === 'up' ? 'above' : 'below',
            noteReach,
            threadGap,
            this.obstacleCategory('slur'),
            true,
          ).reach ?? noteReach)
        : reach;

      const t = span === 0 ? 0 : (note.x - startX) / span;
      const baselineY = startY + (endY - startY) * t;

      const nearBaseY = t <= 0.5 ? startY : endY;
      const nearLiftUnder = offset(nearBaseY, liftReach);
      const nearLiftOver = offset(nearBaseY, liftReach) + clearance;

      // How far the curve has to stand off the chord line here to clear this note.
      under.push({
        t,
        needed: offset(baselineY, reach),
        lift: offset(baselineY, liftReach),
        nearLift: nearLiftUnder,
      });
      over.push({
        t,
        needed: offset(baselineY, everything) + clearance,
        lift: offset(baselineY, liftReach) + clearance,
        nearLift: nearLiftOver,
      });
      if (ceiling !== undefined) {
        ceilings.push({ t, limit: offset(baselineY, ceiling) - ls * 0.4 });
      }

      // Check intermediate chord accidentals (Behind Bars p. 113)
      for (const nh of note.noteheadLayouts) {
        const sign = nh.resolvedAccidental ?? nh.note.accidental;

        if (nh.accidentalX !== undefined && sign && span !== 0) {
          const tAcc = (nh.accidentalX - startX) / span;

          if (tAcc > 0 && tAcc < 1) {
            const baselineYAcc = startY + (endY - startY) * tAcc;
            const ink = accidentalInkSpaces(sign);
            const accReach = finalDir === 'up' ? nh.y + ink.top * ls : nh.y + ink.bottom * ls;
            const accIntrusion =
              finalDir === 'up' ? baselineYAcc - accReach : accReach - baselineYAcc;
            const nearBaseYAcc = tAcc <= 0.5 ? startY : endY;
            const accNearIntrusion =
              finalDir === 'up' ? nearBaseYAcc - accReach : accReach - nearBaseYAcc;
            under.push({
              t: tAcc,
              needed: accIntrusion,
              lift: accIntrusion,
              nearLift: accNearIntrusion,
            });
            over.push({
              t: tAcc,
              needed: accIntrusion + clearance,
              lift: accIntrusion + clearance,
              nearLift: accNearIntrusion + clearance,
            });
          }
        }
      }
    }

    // Check intermediate accidentals on the destination note (e.g. for grace notes slurring
    // into a note with an accidental, where the accidental stands between the notes).
    if (destNote) {
      for (const nh of destNote.noteheadLayouts) {
        const sign = nh.resolvedAccidental ?? nh.note.accidental;

        if (nh.accidentalX !== undefined && sign && span !== 0) {
          const tAcc = (nh.accidentalX - startX) / span;

          if (tAcc > 0 && tAcc < 1) {
            const baselineYAcc = startY + (endY - startY) * tAcc;
            const ink = accidentalInkSpaces(sign);
            const accReach = finalDir === 'up' ? nh.y + ink.top * ls : nh.y + ink.bottom * ls;
            const accIntrusion =
              finalDir === 'up' ? baselineYAcc - accReach : accReach - baselineYAcc;
            const nearBaseYAcc = tAcc <= 0.5 ? startY : endY;
            const accNearIntrusion =
              finalDir === 'up' ? nearBaseYAcc - accReach : accReach - nearBaseYAcc;
            under.push({
              t: tAcc,
              needed: accIntrusion,
              lift: accIntrusion,
              nearLift: accNearIntrusion,
            });
            over.push({
              t: tAcc,
              needed: accIntrusion + clearance,
              lift: accIntrusion + clearance,
              nearLift: accNearIntrusion + clearance,
            });
          }
        }

        // When a slur approaches a destination chord or notehead from the side, ensure the curve
        // does not cut across the notehead's edge (Behind Bars p. 110).
        if (span > 0) {
          const nhEdgeX = startX < endX ? nh.x - ls * 0.6 : nh.x + ls * 0.6;
          const tNh = (nhEdgeX - startX) / span;

          if (tNh > 0.05 && tNh < 0.98) {
            const baselineYNh = startY + (endY - startY) * tNh;
            const nhReach = finalDir === 'up' ? nh.y - ls * 0.5 : nh.y + ls * 0.5;
            const nhIntrusion = finalDir === 'up' ? baselineYNh - nhReach : nhReach - baselineYNh;
            const nearBaseYNh = tNh <= 0.5 ? startY : endY;
            const nhNearIntrusion =
              finalDir === 'up' ? nearBaseYNh - nhReach : nhReach - nearBaseYNh;

            if (nhIntrusion > -ls * 0.2) {
              under.push({
                t: tNh,
                needed: nhIntrusion + ls * 0.4,
                lift: nhIntrusion + ls * 0.4,
                nearLift: nhNearIntrusion + ls * 0.4,
              });
              over.push({
                t: tNh,
                needed: nhIntrusion + ls * 0.4,
                lift: nhIntrusion + ls * 0.4,
                nearLift: nhNearIntrusion + ls * 0.4,
              });
            }
          }
        }
      }
    }

    // Check intermediate marks in the stack engine between notes (Behind Bars p. 113, EYE-H4).
    // Marks like text hairpins or dynamics that span between noteheads may not be caught by
    // per-note column checks if no intermediate notehead sits directly underneath them.
    if (ownColumns && span > 0 && this.stackEngine) {
      const spanBoxes = this.stackEngine.boxesIn(startX, endX, this.obstacleCategory('slur'));

      for (const box of spanBoxes) {
        if (box.rank === 0 || box.yields) continue;
        const bx1 = Math.max(box.x1, startX);
        const bx2 = Math.min(box.x2, endX);
        if (bx2 <= bx1) continue;

        const midX = (bx1 + bx2) / 2;
        if (betweenNotes.some((n) => Math.abs(n.x - midX) < ls * 0.75)) continue;

        const boxReach = finalDir === 'up' ? box.y1 : box.y2;
        const boxInner = finalDir === 'up' ? box.y2 : box.y1;

        for (const sx of [midX, (bx1 + midX) / 2, (midX + bx2) / 2]) {
          const tBox = (sx - startX) / span;
          if (tBox <= 0.02 || tBox >= 0.98) continue;

          const baselineYBox = startY + (endY - startY) * tBox;
          const intrusion = offset(baselineYBox, boxReach);
          const ceilingOffset = offset(baselineYBox, boxInner);
          const nearBaseYBox = tBox <= 0.5 ? startY : endY;
          const nearIntrusion = offset(nearBaseYBox, boxReach);

          if (ceilingOffset >= threadGap) {
            ceilings.push({ t: tBox, limit: ceilingOffset - ls * 0.4 });
          } else {
            under.push({
              t: tBox,
              needed: intrusion + clearance,
              lift: intrusion + clearance,
              nearLift: nearIntrusion + clearance,
            });
          }

          over.push({
            t: tBox,
            needed: intrusion + clearance,
            lift: intrusion + clearance,
            nearLift: nearIntrusion + clearance,
          });
        }
      }
    }

    // Never shallower than the span alone would give it: a long slur is a deep one even
    // when there is nothing under it to clear (Gould p. 107).
    const spanArch = isFragment ? 0 : curveSpanArch(span, ls, false);
    const graceful = spanArch + (isFragment ? 0 : ls * 0.4);
    // The deepest arch a slur may take (the ceiling below); an end is lifted only for what even
    // that cannot clear. For very long phrases across many bars, allow proportional height.
    const archCap = isFragment
      ? Math.min(ls * 3.5, Math.max(ls * 2.8, span * 0.07))
      : Math.max(ls * 7, Math.min(ls * 10, span * 0.22));

    // Two-pass elevation (Behind Bars pp. 110-115): where the arch, at its graceful height,
    // cannot clear a note near one end, that *end* is moved outward — the one beside the note,
    // by as much as the note needs there and no more. Lifting both ends by the worst deficit,
    // as this did, stood every slur with a tall neighbour beside one end a space or more off
    // both its notes (SLR-3), and across a cross-staff span, whose other hand reads as an
    // obstacle of many spaces, flung slurs over the systems above (SLR-5, Chopin bar 1).
    // A space at most: past that the end no longer reads as belonging to its note.
    const MAX_END_LIFT = ls;
    const END_ZONE = span > 0 ? Math.max(0.15, Math.min(0.35, (ls * 6) / span)) : 0.3;

    const solve = (obstacles: Obstacle[]) => {
      let startLift = 0;
      let endLift = 0;

      for (const { t, lift, nearLift } of obstacles) {
        if (nearLift !== undefined && nearLift <= 0) continue;
        const deficit = lift - archCap * archProfile(t);
        // Only beside an end, where the arch barely rises: in the middle a deeper arch is the
        // answer, and lifting an end there detached it from its note for a rest mid-span.
        if (deficit <= 0 || (t > END_ZONE && t < 1 - END_ZONE)) continue;
        const effective = nearLift !== undefined ? Math.min(deficit, nearLift) : deficit;
        if (t <= 0.5) startLift = Math.max(startLift, effective / Math.max(1 - t, 0.5));
        else endLift = Math.max(endLift, effective / Math.max(t, 0.5));
      }
      startLift = Math.min(startLift, MAX_END_LIFT);
      endLift = Math.min(endLift, MAX_END_LIFT);

      let required = 0;

      for (const { t, needed } of obstacles) {
        if (isFragment && (t < 0.15 || t > 0.85)) continue;
        const remaining = needed - (startLift * (1 - t) + endLift * t);
        if (remaining <= 0) continue;

        // A note close to an endpoint is barely reached by the arch however deep it is drawn;
        // the floor stops it demanding a rainbow.
        required = Math.max(required, remaining / Math.max(archProfile(t), 0.4));
      }
      return { startLift, endLift, required };
    };

    // Under the marks that leave room, if the arch the notes need stays under them all; the
    // graceful height gives way to them first. Otherwise over everything, as before.
    // `under` holds how far each obstacle stands off the chord, without the clearance: with a
    // mark to thread under, the slur keeps its threading distance along all of its length —
    // a high note between the marks asked the full clearance, and the arch that met it no
    // longer fitted under the wedge beside it (the Moonlight, bar 41).
    const keeping = (gap: number) =>
      under.map(({ t, needed, lift }) => ({ t, needed: needed + gap, lift: lift + gap }));
    const threaded = solve(keeping(ceilings.length > 0 ? threadClearance : clearance));
    const roof = ceilings.reduce((low, { t, limit }) => {
      const p = archProfile(t);
      const lift = threaded.startLift * (1 - t) + threaded.endLift * t;
      return p <= 0 ? low : Math.min(low, (limit - lift) / p);
    }, Infinity);
    const fits = threaded.required <= roof;
    const { startLift, endLift, required } = fits ? threaded : solve(over);

    // A ceiling, so that one outlying note cannot turn a slur into a rainbow.
    // For cross-staff slurs, allow the arch to reach whatever is required to clear notes on the other staff.
    const effectiveCap = !ownColumns ? Math.max(archCap, required) : archCap;
    const archTarget = Math.min(
      fits ? Math.max(required, Math.min(graceful, roof)) : Math.max(required, graceful),
      effectiveCap,
    );
    const elevatedStartY = startY + (finalDir === 'up' ? -startLift : startLift);
    const elevatedEndY = endY + (finalDir === 'up' ? -endLift : endLift);

    return {
      // Threaded under a mark and flatter than its span alone would draw it: the arch asked for
      // exactly, or the span's own depth carries it back into the mark.
      curvature: isFragment
        ? required > 0
          ? exactArchCurvature(Math.min(required + ls * 0.2, archCap), ls)
          : 0.4
        : fits && archTarget < graceful
          ? exactArchCurvature(archTarget, ls)
          : slurCurvatureFor(span, archTarget, ls),
      startY: elevatedStartY,
      endY: elevatedEndY,
    };
  }

  /**
   * Slurs that start on one staff of a part and stop on another in the same system.
   *
   * MusicXML numbers a slur within the part, not the staff, and an arpeggio passed between the
   * hands is slurred from the left hand's note to the right hand's. Each staff looked for the
   * stop among its own notes only, so the start drew half a slur off the end of the system and
   * the stop drew another in from its start — flat lines ruled across whole systems of the
   * Moonlight Sonata. The part's staves are walked together in time order and each stop paired
   * with the slur of its number still open; only the pairs that change staff are kept, keyed
   * by both of their notes.
   */
  private crossStaffSlurs(
    staffLayout: StaffLayout,
    siblings: readonly StaffLayout[],
  ): Map<NoteLayout, CrossStaffSlur[]> {
    const pairs = new Map<NoteLayout, CrossStaffSlur[]>();
    if (siblings.length === 0) return pairs;

    const events = [staffLayout, ...siblings]
      .flatMap((staff) =>
        staff.measureLayouts.flatMap((ml) => ml.noteLayouts.map((note) => ({ note, staff }))),
      )
      .sort((a, b) => a.note.x - b.note.x);
    // Open slurs by number, per staff: exporters reuse a number in both hands at once, so a
    // stop closes its own staff's slur of that number if one is open, and crosses to another
    // staff only when none is — and only to a start that came before it.
    const open = new Map<number, { note: NoteLayout; staff: StaffLayout }[]>();
    const add = (key: NoteLayout, pair: CrossStaffSlur) =>
      pairs.set(key, [...(pairs.get(key) ?? []), pair]);

    for (const { note, staff } of events) {
      const slurs = getNoteSetSlurs(note.noteSet);

      for (const slur of slurs.filter((s) => s.placement === 'stop')) {
        const number = slur.number || 1;
        const candidates = open.get(number) ?? [];
        // Look in the slur's own voice first, then fallback to any on the same staff
        const ownVoice = candidates.findIndex(
          (o) => o.staff === staff && o.note.voiceIndex === note.voiceIndex,
        );
        const own = ownVoice !== -1 ? ownVoice : candidates.findIndex((o) => o.staff === staff);

        if (own !== -1) {
          candidates.splice(own, 1);
          continue;
        }

        // Two notes struck together, one in each hand, are not a slur's two ends: a stop whose
        // own slur began on the system before took the other hand's start directly above it,
        // and drew a vertical line between the staves.
        const otherVoice = candidates.findIndex(
          (o) =>
            o.note.voiceIndex === note.voiceIndex && o.note.x < note.x - this.staffLineSpacing * 2,
        );
        const other =
          otherVoice !== -1
            ? otherVoice
            : candidates.findIndex((o) => o.note.x < note.x - this.staffLineSpacing * 2);
        if (other === -1) continue;
        const [start] = candidates.splice(other, 1);

        const pair = {
          start: start.note,
          startStaff: start.staff,
          stop: note,
          stopStaff: staff,
          number,
        };
        add(start.note, pair);
        add(note, pair);
      }
      for (const slur of slurs.filter((s) => s.placement === 'start')) {
        const number = slur.number || 1;
        // A new start on a staff in the same voice supersedes an unclosed one of its number there.
        const kept = (open.get(number) ?? []).filter(
          (o) => o.staff !== staff || o.note.voiceIndex !== note.voiceIndex,
        );
        open.set(number, [...kept, { note, staff }]);
      }
    }

    return pairs;
  }

  /**
   * A slur from a note on this staff to one on another staff of the part.
   *
   * Each end is anchored on its own staff, so each is kept off its own staff's lines, and the
   * side is chosen from the stems of the two notes it joins. It is not arched over what lies
   * between: that is the other staff, and the gap between the hands, not notes under the slur.
   */
  /**
   * The side a slur takes when an end on the side it would take lands on another voice's note.
   *
   * An endpoint is lifted clear of what stands in its own column, but only so far; past that it
   * is drawn on the note. Where the other side's ends are clear, the slur goes there instead
   * (Behind Bars p. 113: a slur keeps clear of notes it does not belong to). The Pathétique's
   * upper voice dipped its slur's end onto the lower voice's minim.
   */
  private sideClearOfHeads(
    dir: 'up' | 'down',
    start: NoteLayout,
    stop: NoteLayout,
    staffLayout: StaffLayout,
    layouts: NoteLayout[],
  ): 'up' | 'down' {
    const ls = this.staffLineSpacing;
    const onAHead = (p: { x: number; y: number }) =>
      layouts.some((nl) =>
        nl.noteheadLayouts.some(
          (h) => Math.abs(h.x - p.x) < ls * 0.9 && Math.abs(h.y - p.y) < ls * 0.6,
        ),
      );

    const hasConflictingHead = (end: NoteLayout, d: 'up' | 'down') => {
      const onStemSide =
        (d === 'up' && end.stemDirection === StemDirection.Up) ||
        (d === 'down' && end.stemDirection === StemDirection.Down);
      const limitY = onStemSide
        ? d === 'up'
          ? end.stemTopY + ls * 0.2
          : end.stemBottomY - ls * 0.2
        : d === 'up'
          ? end.y - ls * 0.2
          : end.y + ls * 0.2;

      return layouts.some(
        (nl) =>
          nl.voiceIndex !== end.voiceIndex &&
          !nl.noteSet.isRest &&
          Math.abs(nl.x - end.x) < ls * 1.5 &&
          nl.noteheadLayouts.some((h) => (d === 'up' ? h.y < limitY : h.y > limitY)),
      );
    };

    const blocked = (d: 'up' | 'down') =>
      onAHead(this.slurEndpointCoords(start, d, staffLayout)) ||
      onAHead(this.slurEndpointCoords(stop, d, staffLayout)) ||
      hasConflictingHead(start, d) ||
      hasConflictingHead(stop, d);
    const other = dir === 'up' ? 'down' : 'up';

    return blocked(dir) && !blocked(other) ? other : dir;
  }

  private drawCrossStaffSlur(
    pair: CrossStaffSlur,
    written: 'up' | 'down' | undefined,
    ink: string,
  ): void {
    // Opposite the stems when the two agree; over the top when they do not. Not the outward
    // side `mixedStemSlurSide` gives a slur kept to one staff: this one has no outside, and
    // turned away from the other hand it dropped into its own staff's chords.
    const stems = [pair.start.stemDirection, pair.stop.stemDirection];
    const defaultDir = pair.startStaff.y < pair.stopStaff.y ? 'down' : 'up';
    const ruled: 'up' | 'down' =
      written ||
      (stems[0] === stems[1] ? (stems[0] === StemDirection.Up ? 'down' : 'up') : defaultDir);

    // An end that cannot get clear of another voice's note in its own column — the lift an
    // endpoint may take runs out first — lands on that note. The other side, where it can, is
    // the one taken: the Ballade's bar 38 slur left the left hand's chord through the G under it
    // (Behind Bars p. 113: a slur keeps clear of the notes it does not belong to).
    const ends = (d: 'up' | 'down') => ({
      start: this.slurEndpointCoords(pair.start, d, pair.startStaff, false, true),
      end: this.slurEndpointCoords(pair.stop, d, pair.stopStaff, false, true),
    });
    const columns = [pair.startStaff, pair.stopStaff].flatMap((staff) =>
      staff.measureLayouts.flatMap((ml) => ml.noteLayouts),
    );
    const onAHead = (p: { x: number; y: number }) =>
      columns.some((nl) =>
        nl.noteheadLayouts.some(
          (h) =>
            Math.abs(h.x - p.x) < this.staffLineSpacing * 0.9 &&
            Math.abs(h.y - p.y) < this.staffLineSpacing * 0.6,
        ),
      );

    const hasConflictingHead = (end: NoteLayout, d: 'up' | 'down') => {
      const onStemSide =
        (d === 'up' && end.stemDirection === StemDirection.Up) ||
        (d === 'down' && end.stemDirection === StemDirection.Down);
      const limitY = onStemSide
        ? d === 'up'
          ? end.stemTopY + this.staffLineSpacing * 0.2
          : end.stemBottomY - this.staffLineSpacing * 0.2
        : d === 'up'
          ? end.y - this.staffLineSpacing * 0.2
          : end.y + this.staffLineSpacing * 0.2;

      return columns.some(
        (nl) =>
          nl.voiceIndex !== end.voiceIndex &&
          !nl.noteSet.isRest &&
          Math.abs(nl.x - end.x) < this.staffLineSpacing * 1.5 &&
          nl.noteheadLayouts.some((h) => (d === 'up' ? h.y < limitY : h.y > limitY)),
      );
    };

    const blocked = (d: 'up' | 'down') => {
      const e = ends(d);
      return (
        onAHead(e.start) ||
        onAHead(e.end) ||
        hasConflictingHead(pair.start, d) ||
        hasConflictingHead(pair.stop, d)
      );
    };

    const other: 'up' | 'down' = ruled === 'up' ? 'down' : 'up';
    const flip = !written && blocked(ruled) && !blocked(other);
    const dir = flip ? other : ruled;
    const { start, end } = ends(dir);

    // Arched clear of every note and rest it passes over, on both staves.
    const between = [pair.startStaff, pair.stopStaff]
      .flatMap((staff) => staff.measureLayouts.flatMap((ml) => ml.noteLayouts))
      .filter((nl) => nl.x > start.x + 0.5 && nl.x < end.x - 0.5);
    const { curvature, startY, endY } = this.slurCurvatureClearing(
      between,
      start.x,
      start.y,
      end.x,
      end.y,
      dir,
      false,
      pair.stop,
    );

    const startSlurObj = (pair.start.noteSet.slurs || []).find(
      (s) => s.placement === 'start' && (s.number || 1) === pair.number,
    );
    const isSCurve =
      startSlurObj?.sCurve ||
      (pair.start.stemDirection !== pair.stop.stemDirection &&
        Math.abs(pair.startStaff.y - pair.stopStaff.y) > 0);

    drawCurve(
      this.ctx,
      start.x,
      startY,
      end.x,
      endY,
      dir,
      this.staffLineSpacing,
      curvature,
      ink,
      startSlurObj?.lineType,
      isSCurve,
      startSlurObj?.bezierOffsets,
    );
    this.recordCurve(
      'slur',
      pair.start,
      start.x,
      startY,
      end.x,
      endY,
      dir,
      curvature,
      pair.number,
      undefined,
      isSCurve,
      startSlurObj?.bezierOffsets,
    );
    this.registerCurveBand(start.x, end.x, startY, endY, dir, curvature, 'slur');
  }

  private registerCurveBand(
    startX: number,
    endX: number,
    startY: number,
    endY: number,
    dir: 'up' | 'down',
    curvature: number,
    category: StackCategory,
  ): void {
    if (!this.stackEngine) return;

    // Along the curve that is drawn, a stretch at a time. One box from end to end, up to a
    // peak estimated with a formula of its own, was lower than the arch `curvePath` draws:
    // a tempo marking stacked on it was set on the slur itself (`= 66` in `23`). And being one
    // box, it lifted a mark over a slur's end as high as over its middle.
    const ls = this.staffLineSpacing;
    const [x1, y1, x2, y2] =
      startX <= endX ? [startX, startY, endX, endY] : [endX, endY, startX, startY];
    const path = curvePath(x1, y1, x2, y2, dir, ls, curvature, CURVE_BAND_SEGMENTS * 2);
    const half = ls * 0.15;

    const engines = [this.stackEngine, ...this.siblingEngines.map((s) => s.engine)];

    for (let i = 0; i < path.length - 1; i += 2) {
      const stretch = path.slice(i, i + 3);
      const xs = stretch.map((p) => p.x);
      const ys = stretch.map((p) => p.y);

      for (const engine of engines) {
        engine.registerOccupancy(
          Math.min(...xs),
          Math.max(...xs),
          Math.min(...ys) - half,
          Math.max(...ys) + half,
          category,
        );
      }
    }
  }

  /**
   * Where a slur may attach at one of its own notes.
   *
   * The arch is lifted clear of what it spans elsewhere; this is the other half of the same
   * rule, and the half that shows in a portato figure. A note carrying a staccato dot has the
   * dot next to the notehead and the slur outside it — anchoring the slur to the notehead
   * alone put the endpoint underneath its own dot.
   *
   * Only the note's own column is consulted, so a mark on a neighbour does not drag this
   * endpoint out with it; the span is the arch's business.
   *
   * The lift is capped: an endpoint belongs beside the note it attaches to, and a slur whose
   * first note happens to carry a trill should arch over the sign, not begin above it. Past
   * the cap the arch takes over — it is measured against the same marks.
   */
  /**
   * The shape of one half of a slur broken across a system: where it stands at its note, where
   * at the system's edge, and how it arches between.
   *
   * Flat at the height `clearFragmentY` finds, as long as that is near the note. Where the span
   * holds something high, the flat half was lifted bodily, its note end too: a slur in the
   * Polonaise began eight spaces over its chord, in the gap between the hands. The note end
   * stays where a whole slur's would, the edge end goes to the cleared height, and the arch
   * clears what stands between, as a whole slur's does.
   */
  /**
   * The boundary toward `gapSibling` that ink on this staff must not cross.
   * If `dir === 'up'`, `gapSibling` is above us: returns the lowest Y of `gapSibling`
   * near `x` (including staff lines, noteheads, down-stems, down-flags, and articulations),
   * plus clearance.
   * If `dir === 'down'`, `gapSibling` is below us: returns the highest Y of `gapSibling`
   * near `x` (including staff lines, noteheads, up-stems, up-flags, and articulations),
   * minus clearance.
   */
  private gapSiblingBoundaryY(
    x: number,
    dir: 'up' | 'down',
    sibling: StaffLayout,
  ): number | undefined {
    const ls = this.staffLineSpacing;

    if (dir === 'up') {
      let lowestY = sibling.y + 4 * ls;
      const nearNotes = sibling.measureLayouts
        .flatMap((ml) => ml.noteLayouts)
        .filter((nl) => Math.abs(nl.x - x) < ls * 1.2);

      for (const nl of nearNotes) {
        for (const nh of nl.noteheadLayouts) {
          lowestY = Math.max(lowestY, nh.y + ls * 0.5);
        }
        if (nl.stemDirection === StemDirection.Down && nl.stemBottomY !== undefined) {
          const hasFlag = this.flagRightX(nl) !== undefined;
          lowestY = Math.max(lowestY, nl.stemBottomY + (hasFlag ? ls * 0.3 : 0));
        }
      }
      return lowestY + ls * 0.2;
    } else {
      let highestY = sibling.y;
      const nearNotes = sibling.measureLayouts
        .flatMap((ml) => ml.noteLayouts)
        .filter((nl) => Math.abs(nl.x - x) < ls * 1.2);

      for (const nl of nearNotes) {
        for (const nh of nl.noteheadLayouts) {
          highestY = Math.min(highestY, nh.y - ls * 0.5);
        }
        if (nl.stemDirection === StemDirection.Up && nl.stemTopY !== undefined) {
          const hasFlag = this.flagRightX(nl) !== undefined;
          highestY = Math.min(highestY, nl.stemTopY - (hasFlag ? ls * 0.3 : 0));
        }
      }
      return highestY - ls * 0.2;
    }
  }

  private brokenSlurHalf(
    note: { x: number; y: number },
    edge: { x: number; y: number },
    dir: 'up' | 'down',
    notes: readonly NoteLayout[],
  ): { atNote: number; atEdge: number; curvature: number } {
    const ls = this.staffLineSpacing;
    const leftIsNote = note.x < edge.x;

    const intrudesGap = (path: { x: number; y: number }[]) => {
      if (!this.gapSibling || dir !== this.gapSide) return false;
      return path.some((pt) => {
        const bound = this.gapSiblingBoundaryY(pt.x, dir, this.gapSibling!);
        if (bound === undefined) return false;
        return dir === 'up' ? pt.y < bound : pt.y > bound;
      });
    };

    const flatterCurvatures = [
      0.3,
      0.2,
      exactArchCurvature(ls * 1.0, ls),
      exactArchCurvature(ls * 0.75, ls),
      exactArchCurvature(ls * 0.5, ls),
      exactArchCurvature(ls * 0.3, ls),
      exactArchCurvature(ls * 0.2, ls),
    ];

    if (!leftIsNote || Math.abs(edge.y - note.y) <= ls) {
      const atNote = edge.y;
      const atEdge = edge.y;
      const [sx1, sx2] = leftIsNote ? [note.x, edge.x] : [edge.x, note.x];
      let curvature = 0.4;

      if (this.gapSibling && dir === this.gapSide) {
        const path = curvePath(sx1, atNote, sx2, atEdge, dir, ls, curvature);

        if (intrudesGap(path)) {
          let bestFlat = flatterCurvatures[flatterCurvatures.length - 1];

          for (const c of flatterCurvatures) {
            const testPath = curvePath(sx1, atNote, sx2, atEdge, dir, ls, c);

            if (!intrudesGap(testPath)) {
              bestFlat = c;
              break;
            }
          }
          curvature = bestFlat;
        }
      }
      return { atNote, atEdge, curvature };
    }

    const [x1, x2] = [note.x, edge.x];
    const between = notes.filter((nl) => nl.x > x1 + ls * 0.75 && nl.x < x2 - ls * 0.75);

    let firstCleared: { startY: number; endY: number; curvature: number } | undefined;

    for (const share of [0, 0.25, 0.5, 0.75]) {
      const rawLift = (edge.y - note.y) * share;
      if (Math.abs(rawLift) > ls) continue;
      const atNoteY = note.y + rawLift;
      const cleared = this.slurCurvatureClearing(
        between,
        x1,
        atNoteY,
        x2,
        edge.y,
        dir,
        true,
        undefined,
        true,
      );
      if (!firstCleared) firstCleared = cleared;

      let bestCurvature = cleared.curvature;
      let path = curvePath(x1, cleared.startY, x2, cleared.endY, dir, ls, bestCurvature);

      if (intrudesGap(path)) {
        let bestFlat = flatterCurvatures[flatterCurvatures.length - 1];

        for (const c of flatterCurvatures) {
          const testPath = curvePath(x1, cleared.startY, x2, cleared.endY, dir, ls, c);

          if (!intrudesGap(testPath)) {
            bestFlat = c;
            path = testPath;
            break;
          }
        }
        bestCurvature = bestFlat;
      }

      const intrudes = path.some((pt, k) => {
        if (k === 0 || k === path.length - 1) return false;
        const flat = this.clearFragmentY(pt.x - ls * 0.5, pt.x + ls * 0.5, pt.y, dir, notes);
        return Math.abs(flat - pt.y) > ls * 0.1;
      });
      if (intrudes || intrudesGap(path)) continue;

      return {
        atNote: cleared.startY,
        atEdge: cleared.endY,
        curvature: bestCurvature,
      };
    }

    // If all shares intrude, do NOT lift the note end all the way to edge.y.
    // The note end must stay at the note (within MAX_END_LIFT), while edge end is at edge.y.
    const fallbackCleared =
      firstCleared ??
      this.slurCurvatureClearing(between, x1, note.y, x2, edge.y, dir, true, undefined, true);
    let fallbackCurvature = fallbackCleared.curvature;
    const fallbackPath = curvePath(
      x1,
      fallbackCleared.startY,
      x2,
      fallbackCleared.endY,
      dir,
      ls,
      fallbackCurvature,
    );

    if (intrudesGap(fallbackPath)) {
      let bestFlat = flatterCurvatures[flatterCurvatures.length - 1];

      for (const c of flatterCurvatures) {
        const testPath = curvePath(
          x1,
          fallbackCleared.startY,
          x2,
          fallbackCleared.endY,
          dir,
          ls,
          c,
        );

        if (!intrudesGap(testPath)) {
          bestFlat = c;
          break;
        }
      }
      fallbackCurvature = bestFlat;
    }

    return {
      atNote: fallbackCleared.startY,
      atEdge: fallbackCleared.endY,
      curvature: fallbackCurvature,
    };
  }

  /**
   * A broken slur's flat half, lifted clear of whatever its span runs over.
   *
   * The two halves of a slur split across a system break are drawn flat and at a fixed depth:
   * there is no second endpoint to arch between, so the shape a whole slur derives from its
   * span cannot be derived at all. What a whole slur does have is an obstacle scan, and these
   * had none — the half carried into a new system was ruled straight across the dynamics and
   * noteheads standing under it.
   *
   * The whole fragment moves rather than bending, because bending it would give the two
   * halves different shapes and they are meant to read as one slur.
   */
  private clearFragmentY(
    x1: number,
    x2: number,
    y: number,
    dir: 'up' | 'down',
    notes: readonly NoteLayout[] = [],
  ): number {
    if (x2 <= x1) return y;

    const ls = this.staffLineSpacing;
    const clearance = ls * 0.6;

    // What the line would run into, walked outward from just inside it: a mark that leaves the
    // line room is not climbed. Cleared to the outermost thing in its span, as it was, a half
    // over a `dim. - - -` or a wedge between the hands rose above them, nine spaces off its
    // note (`23`, `28`, the Ballade).
    const from = dir === 'up' ? y + clearance : y - clearance;
    const stack = this.stackEngine?.stackFrom(
      x1,
      x2,
      dir === 'up' ? 'above' : 'below',
      from,
      // Room for the line and the arch a broken half is drawn with (`brokenSlurHalf`), which
      // rises off it: with room for the line alone, the arch met the `dim.` above it.
      clearance * 2 + ls * FRAGMENT_ARCH_ROOM_SPACES,
      this.obstacleCategory('slur'),
      // Not over a wedge between the hands, which steps off the slur: cleared over one, the
      // left hand's half in `23` began eleven spaces over its note.
      true,
    );
    const registered = stack && stack.reach !== from ? stack.reach : undefined;

    // And the staff's own noteheads, read from the notes themselves. A chord whose stem runs
    // into the other staff is registered with that staff's engine, so this one knew nothing
    // under it: Liszt's tenth study had the left hand's slur ruled through its chords.
    let extreme = registered ?? undefined;

    for (const nl of notes) {
      if (nl.x < x1 || nl.x > x2) continue;
      for (const nh of nl.noteheadLayouts) {
        let edge = dir === 'up' ? nh.y - ls * 0.5 : nh.y + ls * 0.5;

        if (dir === 'down') {
          if (nl.stemDirection === StemDirection.Down && nl.stemBottomY !== undefined) {
            const hasFlag = this.flagRightX(nl) !== undefined;
            edge = Math.max(edge, nl.stemBottomY + (hasFlag ? ls * 0.3 : 0));
          }
        } else {
          if (nl.stemDirection === StemDirection.Up && nl.stemTopY !== undefined) {
            const hasFlag = this.flagRightX(nl) !== undefined;
            edge = Math.min(edge, nl.stemTopY - (hasFlag ? ls * 0.3 : 0));
          }
        }
        extreme =
          extreme === undefined
            ? edge
            : dir === 'up'
              ? Math.min(extreme, edge)
              : Math.max(extreme, edge);
      }
    }

    const clearedY =
      extreme === undefined
        ? y
        : dir === 'up'
          ? Math.min(y, extreme - clearance)
          : Math.max(y, extreme + clearance);

    if (this.gapSibling && dir === this.gapSide) {
      let clampedY = clearedY;

      for (const sx of [x1, (x1 + x2) / 2, x2]) {
        const bound = this.gapSiblingBoundaryY(sx, dir, this.gapSibling);

        if (bound !== undefined) {
          clampedY = dir === 'up' ? Math.max(clampedY, bound) : Math.min(clampedY, bound);
        }
      }
      return clampedY;
    }

    return clearedY;
  }

  /**
   * Where the beam stands at each beamed note's stem, outer edge: what a slur on the stem side
   * starts from. The layout's stem end is the unbeamed one, which lies inside the beam.
   */
  private beamTips = new WeakMap<NoteLayout, number>();

  private slurEndpointY(
    noteLayout: NoteLayout,
    idealY: number,
    dir: 'up' | 'down',
    wholeColumn = false,
    staffLayout?: StaffLayout,
  ): number {
    const ls = this.staffLineSpacing;

    // A grace note's slur is anchored on its notehead (Gould p. 125), and the only thing in
    // its column is its own stem, flag and acciaccatura slash — furniture the slur is drawn
    // across, not lifted over. Clearing it pushed the endpoint two and a half spaces above a
    // notehead the slur is supposed to touch, and the arch grew to match.
    if (noteLayout.noteSet.notes[0].isGrace) return idealY;

    // Not over a wedge on the line between a keyboard's hands: an end belongs to its note
    // (Gould p. 106), and the wedge steps off a slur drawn before it. Lifted over one a space
    // above its chord, a left hand's slur ended three spaces off its note (`33`); one from hand
    // to hand, four (`q41`). The arch still keeps clear of it where it can. The line's words
    // stay where they are, so an end is kept off those (`EYE-H4`).
    //
    // Nor over its own accidental, which stands left of the head the end is centred on. A
    // natural or a sharp is set close enough to its head to reach into this column, and lifted
    // over one, a slur leaving the note started at the top of the sign.
    const engine =
      staffLayout && this.staffY !== undefined && Math.abs(staffLayout.y - this.staffY) > 1
        ? (this.siblingEngines.find((s) => Math.abs(s.y - staffLayout.y) < 1)?.engine ??
          this.stackEngine)
        : this.stackEngine;
    const boxes = (
      engine?.boxesIn(noteLayout.x - ls * 0.75, noteLayout.x + ls * 0.75, 'slur') ?? []
    ).filter((box) => !box.yields && box.owner !== noteLayout);

    /*
     * How far an endpoint may be lifted to clear what stands in its column.
     *
     * A space and a half was not enough to get over the other voice's notehead on a second,
     * and the cap landed the slur *exactly* on the ink it was arching away from — the worst
     * of both. Two and a half clears a notehead and its ledger line, and a slur that still
     * cannot get over what is in front of it is better left at its own note than stretched
     * further (Gould p. 106: the endpoint belongs to its notehead).
     */
    const maxLift = ls * 3.5;
    const pad = ls * 0.5;
    const join = ls;
    const epsilon = ls * 0.01;

    // Moved only past what the end would touch where it stands, and then past whatever that
    // brings it to, one box at a time. Lifted past everything in the column, as it was, the
    // end of a slur over a beam rose for a `cresc.` three spaces above it, ran out of lift,
    // and was set on the letters it had room to pass under (`11`).
    //
    // Except across the staves: a slur from one hand to the other leaves its note steeply and
    // runs through whatever stands in the column beside it, so it is taken over all of it
    // (the Ballade's opening, `11`'s left hand into the right).
    let y = idealY;

    if (wholeColumn) {
      const outermost = boxes.reduce(
        (edge, box) => (dir === 'up' ? Math.min(edge, box.y1 - pad) : Math.max(edge, box.y2 + pad)),
        idealY,
      );
      y = outermost;
    }

    for (let moved = !wholeColumn; moved; ) {
      moved = false;
      for (const box of boxes) {
        // Touching, or too near beyond the end for the slur to run between: the end of an
        // upper voice's slur under its note, a space over the lower voice's, went down through
        // that voice's notes.
        const touches =
          dir === 'up'
            ? box.y2 > y - join + epsilon && box.y1 < y + pad - epsilon
            : box.y1 < y + join - epsilon && box.y2 > y - pad + epsilon;
        if (!touches) continue;
        const cleared = dir === 'up' ? box.y1 - pad : box.y2 + pad;
        if (dir === 'up' ? cleared >= y : cleared <= y) continue;
        y = cleared;
        moved = true;
      }
    }

    return dir === 'up' ? Math.max(idealY - maxLift, y) : Math.min(idealY + maxLift, y);
  }

  /**
   * Determine the anchor (x, y) coordinates for a slur endpoint according to Behind Bars (Gould pp. 110-112).
   *
   * 1. Stem side: When a slur starts or ends on the stem side of an unflagged note (e.g. quarter or half note),
   *    the slur begins/ends at the stem tip, centered on the stem (x = stemX). It clears the stem tip by ~0.65 spaces,
   *    nudged if it touches a staff line.
   * 2. Notehead side: When on the notehead side, it is centered on the notehead (x = noteLayout.x).
   *    Vertical clearance is at least 0.5 spaces from the notehead edge (ideal offset ~1.0 ls from center).
   *    Crucially, Gould p. 110 notes: "Slur ends must not touch a staff line. If the end of a slur falls on
   *    a staff line, move it into the staff space." When a notehead is on a line, a 1.0 ls offset lands directly
   *    on the adjacent staff line; it must be shifted into the space beyond (approx 1.45 ls).
   */
  private slurEndpointCoords(
    noteLayout: NoteLayout,
    finalDir: 'up' | 'down',
    staffLayout: StaffLayout,
    graceSlur = false,
    crossStaff = false,
  ): { x: number; y: number } {
    const ls = this.staffLineSpacing;
    const isGrace = !!noteLayout.noteSet.notes[0]?.isGrace;
    // A grace note's slur runs head to head at both ends (Gould p. 125). On the principal's stem
    // side, taking its stem tip turned a slur a space long into a spike up the stem.
    const hasStem =
      !isGrace &&
      !graceSlur &&
      !noteLayout.noteSet.isRest &&
      noteLayout.noteSet.duration !== Duration.Whole &&
      noteLayout.noteSet.duration !== Duration.Breve &&
      noteLayout.noteSet.duration !== Duration.Longa;

    const onStemSide =
      hasStem &&
      ((finalDir === 'up' && noteLayout.stemDirection === StemDirection.Up) ||
        (finalDir === 'down' && noteLayout.stemDirection === StemDirection.Down));

    let x: number;
    let idealY: number;

    if (onStemSide) {
      // Behind Bars pp. 111-112: Slur at stem end starts/ends at the stem tip, centered on stem
      x = noteLayout.stemX;
      const hasFlag = this.flagRightX(noteLayout) !== undefined;
      const stemClearance = ls * (hasFlag ? 1.2 : 0.65);
      // A beamed stem ends at its beam, and the slur starts beyond that (Behind Bars p. 112).
      const beamTip = this.beamTips.get(noteLayout);
      const stemTipY =
        beamTip ?? (finalDir === 'up' ? noteLayout.stemTopY : noteLayout.stemBottomY);

      if (finalDir === 'up') {
        idealY = (beamTip ?? noteLayout.stemTopY) - stemClearance;
        // Avoid landing directly on a staff line (Behind Bars p. 110)
        const relY = (idealY - staffLayout.y) / ls;
        const distToLine = Math.abs(relY - Math.round(relY));

        if (distToLine < 0.2) {
          idealY = staffLayout.y + (Math.round(relY) - 0.4) * ls;
        }
      } else {
        idealY = stemTipY + stemClearance;
        const relY = (idealY - staffLayout.y) / ls;
        const distToLine = Math.abs(relY - Math.round(relY));

        if (distToLine < 0.2) {
          idealY = staffLayout.y + (Math.round(relY) + 0.4) * ls;
        }
      }
    } else {
      // Behind Bars p. 110: Slur on notehead side starts/ends centered over/under notehead
      x = noteLayout.x;
      const ys = noteLayout.noteheadLayouts.map((n) => n.y);
      const minY = ys.length > 0 ? Math.min(...ys) : noteLayout.y;
      const maxY = ys.length > 0 ? Math.max(...ys) : noteLayout.y;

      if (finalDir === 'up') {
        idealY = minY - ls * 1.0;
        // Gould p. 110: Slur ends must not touch a staff line. If the notehead is on a line,
        // the end should be in the second space from the notehead (in the space beyond the line).
        const relY = (idealY - staffLayout.y) / ls;
        const distToLine = Math.abs(relY - Math.round(relY));

        if (distToLine < 0.22) {
          idealY = staffLayout.y + (Math.round(relY) - 0.45) * ls;
        }
      } else {
        idealY = maxY + ls * 1.0;
        const relY = (idealY - staffLayout.y) / ls;
        const distToLine = Math.abs(relY - Math.round(relY));

        if (distToLine < 0.22) {
          idealY = staffLayout.y + (Math.round(relY) + 0.45) * ls;
        }
      }
    }

    // Nor is a grace slur's end lifted over its column: at the principal that holds the other
    // voice's note, and clearing it hung the end two spaces off its own.
    const y = graceSlur
      ? idealY
      : this.slurEndpointY(noteLayout, idealY, finalDir, crossStaff, staffLayout);
    return { x, y };
  }

  /**
   * Draw dynamic markings on a staff, after slurs and tuplets have registered their occupancy.
   *
   * Behind Bars p. 113-114: dynamics step outside slurs. Placing dynamics after curves are drawn
   * ensures the stack engine places the dynamic letters clear of the slur envelope.
   */
  /**
   * Claim a grand staff's shared dynamic line before the curves are drawn over it.
   *
   * Every other mark is placed against what is already registered, and the dynamics are
   * registered by `drawStaffDynamics` — which runs at the *end* of this pass, after the slurs.
   * That order is deliberate for the marks that can step aside; a dynamic on the shared line
   * between two staves cannot. It is pinned there, so the slur is the one that has to move,
   * and it could not: when it asked what stood in its way the line had not been claimed yet,
   * and it was drawn through the letters.
   *
   * Only for `between`. On a single staff the dynamic moves instead, which is what the later
   * pass is for, and reserving it here would freeze it where a slur wants to be.
   *
   * The line is shared, so it is claimed with the other hand's marks as well. Each staff has its
   * own stack engine, and claiming only this staff's left the right hand's slurs blind to the
   * left hand's `sf` on the same line: they were drawn from the chord straight through it.
   */
  private reserveBetweenStaffDynamics(
    staffLayout: StaffLayout,
    siblings: readonly StaffLayout[] = [],
  ): void {
    this.sharedLineDynamics = [];
    if (!this.stackEngine || this.dynamicPlacement.mode !== 'between') return;

    const ls = this.staffLineSpacing;
    const y = this.dynamicPlacement.y;
    // By the letters' own ink and a margin, not the two and a half spaces a dynamic claims
    // elsewhere: a slur under a right hand's beams has the space down to the letters to run in,
    // and the full claim reached a space up into it — the end was lifted into the `pp` (`23`).
    // Slurs and ends keep their own clearance from it; this only rounds the glyph boxes out.
    const margin = ls * 0.15;
    // Italic words on the line: an ascender's reach above it, the letters' feet below.
    const wordsTop = y - ls * 0.8 - margin;
    const wordsBottom = y + ls * 0.6 + margin;
    const sharing = [staffLayout, ...siblings];
    // Where each worded hairpin's dashes run to: the next hairpin mark in either hand, or the
    // system's end.
    const runs = NoteRenderer.hairpinReach(
      sharing
        .flatMap((staff) => staff.measureLayouts.flatMap((ml) => ml.noteLayouts))
        .sort((p, q) => p.x - q.x),
      staffLayout.x + staffLayout.width,
    );

    const topY = Math.min(...sharing.map((staff) => staff.y));

    for (const staff of sharing) {
      // The side of this staff the shared line is on, for telling which marks left it.
      const onLine: DynamicPlacement = {
        mode: 'between',
        y,
        gap: staff.y === topY ? 'below' : 'above',
      };

      for (const noteLayout of staff.measureLayouts.flatMap((ml) => ml.noteLayouts)) {
        const dynamic = noteLayout.noteSet.notes[0]?.dynamic;
        const hairpin = noteLayout.noteSet.hairpin;
        if (!dynamic && !hairpin) continue;
        // Moved off the line by its writer, with any wedge it opens (`hairpinPlacement`).
        if (dynamic && dynamicSideOverride(noteLayout.noteSet.notes[0]?.dynamicPlacement, onLine)) {
          continue;
        }

        if (dynamic) {
          const width = this.getDynamicWidth(dynamic);
          // The same step aside a wedge's own dynamic makes, or the claim is made where the
          // letters are not.
          const shift = width / 2 + ls * 0.5;
          const x =
            hairpin?.placement === 'start'
              ? noteLayout.x - shift
              : hairpin?.placement === 'stop'
                ? noteLayout.x + shift
                : noteLayout.x;

          const [inkTop, inkBottom] = this.dynamicInkVertical(dynamic, y);
          this.stackEngine.registerOccupancy(
            x - width / 2,
            x + width / 2,
            inkTop - margin,
            inkBottom + margin,
            'dynamic',
          );
          this.sharedLineDynamics.push({ x1: x - width / 2, x2: x + width / 2 });
        }

        if (hairpin && (hairpin.placement === 'start' || hairpin.placement === 'startStop')) {
          if (hairpin.style === 'text') {
            const isJazz = this.musicFont === 'Jazz';
            const fontFamily = isJazz ? '"Patrick Hand", cursive' : 'serif';
            const fontSize = ls * 1.5;
            const font = `italic ${fontSize}px ${fontFamily}`;
            const label = hairpin.type === HairpinType.Crescendo ? 'cresc.' : 'dim.';
            const textWidth = this.measureTextWidth(label, font) || ls * 3.5;

            let startX = noteLayout.x;

            if (dynamic) {
              startX = noteLayout.x + this.getDynamicWidth(dynamic) / 2 + ls * 0.5;
            }

            // Not where the staff's words already say it: the hairpin's word is left out
            // there (`drawTextHairpin`), and its claim kept the words off the line.
            const stem = label.slice(0, -1);
            const echoed = sharing.some((staff) =>
              staff.measureLayouts.some((ml) =>
                ml.noteLayouts.some(
                  (nl) =>
                    Math.abs(nl.x - startX) < ls * 3 &&
                    !!nl.noteSet.notes[0]?.staffText?.trim().toLowerCase().startsWith(stem),
                ),
              ),
            );

            if (!echoed) {
              this.stackEngine.registerOccupancy(
                startX,
                startX + textWidth,
                wordsTop,
                wordsBottom,
                'dynamic',
              );
              this.sharedLineDynamics.push({ x1: startX, x2: startX + textWidth });
            }

            // And its dashes, which are on the line as surely as the word: a slur threaded
            // under `cresc.` had its middle on the `- - -` after it.
            const runEnd = runs.get(noteLayout)?.[1];

            if (runEnd !== undefined && runEnd > startX + textWidth) {
              this.stackEngine.registerOccupancy(
                startX + textWidth,
                runEnd,
                y - ls * 0.3,
                y + ls * 0.3,
                'dynamic',
              );
            }
          } else {
            // A wedge is on the line just as fixedly, and a left hand's slur rising into the
            // gap was drawn through the Moonlight's diminuendo (bar 41) for not knowing it.
            const startX = dynamic
              ? noteLayout.x + this.getDynamicWidth(dynamic) / 2 + ls * 0.5
              : noteLayout.x;
            const runEnd = Math.max(runs.get(noteLayout)?.[1] ?? startX, startX + ls * 2);
            const half = ls * 0.6 + margin;
            this.stackEngine.registerOccupancy(startX, runEnd, y - half, y + half, 'dynamic', true);
          }
        }
      }
    }
  }

  /** The levels of dynamics moved off their staff's line, per staff and side; see below. */
  private ownDynamicLevels = new WeakMap<StaffLayout, Map<'above' | 'below', number>>();

  /**
   * Where a note's dynamic goes when its writer put it on the other side of the staff
   * (`Note.dynamicPlacement`) — that side's own level, one for the whole staff as the shared
   * one is — or nothing, when the staff's own placement holds.
   */
  private ownDynamicPlacement(
    staffLayout: StaffLayout,
    nl: NoteLayout | undefined,
  ): DynamicPlacement | undefined {
    const note = nl?.noteSet.notes[0];
    if (!note?.dynamic) return undefined;
    const side = dynamicSideOverride(note.dynamicPlacement, this.dynamicPlacement);
    if (!side) return undefined;

    let levels = this.ownDynamicLevels.get(staffLayout);

    if (!levels) {
      levels = new Map();
      this.ownDynamicLevels.set(staffLayout, levels);
    }

    let y = levels.get(side);

    if (y === undefined) {
      y = this.staffDynamicBaseline(staffLayout, side, staffLayout.lyricsYOffset);
      levels.set(side, y);
    }
    return { mode: side, y };
  }

  /**
   * The line a hairpin is drawn on: the side of the dynamic it opens on, or else of the one it
   * closes on, where that dynamic was moved off the staff's line — `p < f` is one instruction
   * on one level, so a wedge does not stay between the hands when its `p` went under them.
   */
  private hairpinPlacement(
    staffLayout: StaffLayout,
    start: NoteLayout | undefined,
    stop: NoteLayout | undefined,
  ): DynamicPlacement {
    const opening = start?.noteSet.notes[0]?.dynamic ? start : stop;
    return this.ownDynamicPlacement(staffLayout, opening) ?? this.dynamicPlacement;
  }

  public drawStaffDynamics(staffLayout: StaffLayout): void {
    // A chord chart is the chords, the words and the bars: no staff for a dynamic to sit on.
    if (this.config.scoreType === 'chordChart') return;
    const ls = this.staffLineSpacing;
    const placementOf = (nl: NoteLayout): DynamicPlacement =>
      this.ownDynamicPlacement(staffLayout, nl) ?? this.dynamicPlacement;

    const allNoteLayouts = getStaffNoteLayouts(staffLayout);
    const reach = NoteRenderer.hairpinReach(
      [...allNoteLayouts].sort((a, b) => a.x - b.x),
      staffLayout.x + staffLayout.width,
    );

    // One dynamic per moment, whichever voices the file wrote it in. The copies were told
    // apart by where they would be drawn, and a copy on a voice that also opens a hairpin is
    // drawn half its width further left — so the Polonaise printed `mp` twice, overlapping
    // (EYE-D4). They are grouped by the note's column instead, and the one carrying the hairpin
    // is the one drawn, so the wedge starts after it.
    const chosen = new Map<string, NoteLayout>();

    for (const nl of allNoteLayouts) {
      const dynamic = nl.noteSet.notes?.[0]?.dynamic;
      if (!dynamic) continue;
      const key = `${dynamic}@${Math.round(nl.x / ls)}`;
      const held = chosen.get(key);
      if (!held || (!held.noteSet.hairpin && nl.noteSet.hairpin)) chosen.set(key, nl);
    }

    for (const noteLayout of allNoteLayouts) {
      const { noteSet, x } = noteLayout;
      if (!noteSet.notes || noteSet.notes.length === 0) continue;
      const firstNote = noteSet.notes[0];
      if (!firstNote.dynamic) continue;
      if (chosen.get(`${firstNote.dynamic}@${Math.round(x / ls)}`) !== noteLayout) continue;
      const placement = placementOf(noteLayout);
      const idealY = placement.y;

      let dynamicX = x;
      const hp = noteSet.hairpin;

      if (hp) {
        const dynamicOffset = this.getDynamicWidth(firstNote.dynamic) / 2 + ls * 0.5;
        if (hp.placement === 'start') dynamicX -= dynamicOffset;
        else if (hp.placement === 'stop') dynamicX += dynamicOffset;
      }

      const dynamicWidth = this.getDynamicWidth(firstNote.dynamic);
      const dynamicHeight = ls * 2.5;
      let y = idealY;
      // Near enough is the same moment — voices of one chord stand a head apart, and a rounded
      // key split them either side of a boundary (the Polonaise's bar 30, `mp` three times).
      // By where the letters stand, anywhere on the one line the two would overlap: the left
      // hand's `mp` a semiquaver after the right hand's is the same instruction (Polonaise,
      // bar 46), and a copy in a voice opening a hairpin is only shifted by it (EYE-D4).
      const sameReach = Math.max(ls * 1.5, this.getDynamicWidth(firstNote.dynamic) + ls * 0.5);
      const repeated = this.drawnDynamics.some(
        (d) =>
          d.dynamic === firstNote.dynamic &&
          Math.abs(d.x - dynamicX) < sameReach &&
          Math.abs(d.y - idealY) < ls,
      );

      // Compared on the line before it is placed: a copy stacked clear of the first was a
      // second `mp` a level further out, overlapping it.
      if (repeated) continue;

      if (this.stackEngine && placement.mode !== 'between') {
        // The letters are centred on `y` and registered centred below, but the stack engine
        // places an edge. Handing it the centre asked it to clear half the letters, and the
        // other half stayed inside whatever it had just stepped around.
        const side = placement.mode === 'above' ? 'above' : 'below';
        const half = dynamicHeight / 2;
        // A dynamic that opens or closes a hairpin shares its line (Gould p. 103): the level is
        // the one the whole run needs, so the wedge does not step away from its letters over a
        // slur in the middle of it (VER-H2).
        const run = reach.get(noteLayout);
        const placed = this.stackEngine.getAvailableY(
          Math.min(dynamicX - dynamicWidth / 2, run?.[0] ?? Infinity),
          Math.max(dynamicX + dynamicWidth / 2, run?.[1] ?? -Infinity),
          side === 'below' ? idealY - half : idealY + half,
          dynamicHeight,
          side,
          'dynamic',
          ls * 0.8,
        );

        y = side === 'below' ? placed + half : placed - half;
      }

      // Between a keyboard's hands the line is shared and fixed, but not through either hand's
      // notes or beams: where one reaches into the gap under the letters they move the least
      // they can, half a space at a time and at most two — as a hairpin there does (EYE-H5).
      if (this.stackEngine && placement.mode === 'between') {
        const engines = [this.stackEngine, ...this.siblingEngines.map((s) => s.engine)];
        const x1 = dynamicX - dynamicWidth / 2;
        const x2 = dynamicX + dynamicWidth / 2;
        // By the letters' own ink, not the two and a half spaces claimed for them: between a
        // right hand's beams and a left hand's ledger notes two spaces apart, the claim fitted
        // at no step and an `mp` that fits stayed on the notehead (Polonaise, bar 16).
        const [inkTop, inkBottom] = this.dynamicInkVertical(firstNote.dynamic, 0);
        const hits = (cy: number) =>
          engines.some(
            (e) =>
              e.getAvailableY(x1, x2, cy + inkBottom, inkBottom - inkTop, 'above', 'tuplet', 0) !==
              cy + inkBottom,
          );

        if (hits(y)) {
          for (const offset of NUDGES) {
            if (placement.towards === 'up' && offset > 0) continue;
            if (placement.towards === 'down' && offset < 0) continue;
            if (!hits(y + offset * ls)) {
              y += offset * ls;
              break;
            }
          }
        }
      }

      // Two instructions a note apart on the shared line between the hands — the Pathétique's
      // `rf` and the `p` a semiquaver after it — cannot step to another level, so the later one
      // steps aside along the line, away from the other, until the letters stand clear.
      if (placement.mode === 'between') {
        dynamicX = this.clearOfDrawnDynamics(firstNote.dynamic, dynamicX, y);
      }

      this.drawnDynamics.push({ dynamic: firstNote.dynamic, x: dynamicX, y: idealY });
      const color = this.markInk('dynamic', noteLayout, firstNote.color || this.defaultColor);
      this.withNoteMarkingOffset(noteLayout, 'dynamic', undefined, () => {
        this.drawDynamic(dynamicX, y, firstNote.dynamic!, color, 0, true);
        this.recordMarking(
          'dynamic',
          noteLayout,
          dynamicX - dynamicWidth / 2,
          dynamicX + dynamicWidth / 2,
          y - ls,
          y + ls,
        );
      });
      // By the letters' ink, which an italic `f` carries past its advance on the left: a
      // hairpin stopped half a space short of the advance was drawn into the `fff`.
      const [inkLeft, inkRight] = this.dynamicInkExtent(firstNote.dynamic, dynamicX);
      this.dynamicSpans.push({
        x1: Math.min(dynamicX - dynamicWidth / 2, inkLeft),
        x2: Math.max(dynamicX + dynamicWidth / 2, inkRight),
        y,
      });

      // By the ink too, so what is placed beside it later clears the italic `f`'s overhang:
      // the *Agnus Dei*'s "Tutti" ran into the `f` after it (EYE-D5).
      if (this.stackEngine) {
        this.stackEngine.registerOccupancy(
          Math.min(dynamicX - dynamicWidth / 2, inkLeft),
          Math.max(dynamicX + dynamicWidth / 2, inkRight),
          y - dynamicHeight / 2,
          y + dynamicHeight / 2,
          'dynamic',
        );
      }
    }
  }

  /**
   * Draw connections (Ties, Slurs, Dynamics, Hairpins, etc.) for all notes in a staff layout
   */
  /**
   * Everything that connects notes on one staff, in two phases.
   *
   * `marks`: ties, slurs, tuplets and the dynamics that step outside them. `spans`: hairpins and
   * the other lines that have to clear those dynamics. `ScoreRenderer` runs the first phase for
   * every staff of the system before the second for any, because a keyboard's two hands share
   * one dynamics line: drawn staff by staff, the right hand's crescendo was ruled through the
   * left hand's `mf` before that `mf` existed (`FIV-H2`). `all`, the default, does both.
   */
  drawStaffConnections(
    staffLayout: StaffLayout,
    phase: 'marks' | 'spans' | 'all' = 'all',
    siblings: readonly StaffLayout[] = [],
    /** The dynamics are drawn later, under another staff — see `ScoreRenderer` (CHO-C16). */
    deferDynamics = false,
  ): void {
    // Slurs, ties, hairpins and the rest join notes a chord chart does not draw: drawn anyway they
    // hung in the empty space between the chord symbols.
    if (this.config.scoreType === 'chordChart') return;
    if (phase === 'spans') {
      this.drawStaffSpans(staffLayout);
      return;
    }

    this.staffY = staffLayout.y;

    // Where the dynamics are going, before anything is drawn over them.
    this.reserveBetweenStaffDynamics(staffLayout, siblings);

    // Spans between pairs of notes, drawn once the stems on both are placed.
    this.drawTremoloSpans(staffLayout);

    const allNoteLayouts = getStaffNoteLayouts(staffLayout);
    const sortedLayouts = [...allNoteLayouts].sort((a, b) => a.x - b.x);
    const crossSlurs = this.crossStaffSlurs(staffLayout, siblings);
    const belowAnother =
      siblings.some((s) => s.y < staffLayout.y) && !siblings.some((s) => s.y > staffLayout.y);
    this.mixedStemSlurSide = belowAnother ? 'down' : 'up';
    const aboveAnother = siblings.some((s) => s.y > staffLayout.y);
    this.gapSide = belowAnother ? 'up' : aboveAnother ? 'down' : undefined;
    const gapSibling =
      this.gapSide === 'down'
        ? siblings.filter((s) => s.y > staffLayout.y).sort((a, b) => a.y - b.y)[0]
        : this.gapSide === 'up'
          ? siblings.filter((s) => s.y < staffLayout.y).sort((a, b) => b.y - a.y)[0]
          : undefined;
    this.gapSibling = gapSibling;
    const siblingGapSide = this.gapSide === 'down' ? 'up' : 'down';
    this.siblingGapSlurs =
      gapSibling && this.gapSide !== undefined
        ? this.collectSiblingGapSlurs(gapSibling, siblingGapSide)
        : [];

    const slurJobs: { span: number; run: () => void }[] = [];
    /** The ties drawn on this staff, by pitch and the x of the two columns they join. */
    const drawnTies: { pitch: number | undefined; from: number; to: number | undefined }[] = [];
    /** Unbracketed tuplets under a slur of their own, numbered once the slur is drawn. */
    const slurredTuplets: NoteLayout[][] = [];
    /** Outer nested tuplets (*Behind Bars* pp. 203–208), drawn after inner tuplets have registered. */
    const nestedTupletGroups: { notes: NoteLayout[]; tuplet: Tuplet }[] = [];
    /**
     * The spans already given a slur, by the x of their two ends. A file often writes the same
     * slur twice — a slur and a phrase mark, or one in each of two voices in unison — and both
     * were drawn, the second stacked three spaces over the first with its ends standing off
     * the notes (the *Brindisi*'s every bar). An engraver draws it once.
     */
    const slurSpans = new Set<string>();

    for (let i = 0; i < sortedLayouts.length; i++) {
      const current = sortedLayouts[i];

      // Laissez vibrer: a tie that begins and never ends, so the note rings on.
      // Drawn here rather than in the tie loop below because that loop pairs a
      // start with a stop, and this one has no partner to find.
      for (const nh of current.noteheadLayouts) {
        if (!nh.note.laissezVibrer) continue;

        const ls = this.staffLineSpacing;
        const pitchKey = nh.note.pitch?.midiNumber;
        const color = this.markInk(
          'laissezVibrer',
          current,
          nh.note.color || this.defaultColor,
          pitchKey,
        );
        const below = current.stemDirection === StemDirection.Up;
        const y = nh.y + (below ? ls * 0.85 : -ls * 0.85);
        const startX = this.tieAnchorX(nh, current.clef, 1);
        const endX = startX + ls * 1.6;
        const bulge = below ? ls * 0.55 : -ls * 0.55;

        this.ctx.save();
        this.ctx.strokeStyle = color;
        this.ctx.lineWidth = Math.max(1, ls * 0.11);
        this.ctx.beginPath();
        this.ctx.moveTo(startX, y);
        this.ctx.quadraticCurveTo((startX + endX) / 2, y + bulge, endX, y + bulge * 0.45);
        this.ctx.stroke();
        this.ctx.restore();
        this.recordMarking('laissezVibrer', current, startX, endX, y, y + bulge, pitchKey);

        this.stackEngine?.registerOccupancy(
          startX,
          endX,
          Math.min(y, y + bulge),
          Math.max(y, y + bulge),
          'tie',
        );
      }

      // Draw Ties (iterate over noteheads for chords)
      for (const nh of current.noteheadLayouts) {
        const tieSpans = nh.note.tieSpans || [];
        const tieStarts =
          tieSpans.length > 0
            ? tieSpans.filter((s) => s.placement === 'start' || s.placement === 'continue')
            : nh.note.tie
              ? [{ placement: 'start' as const, number: 1 }]
              : [];

        for (const tieSpan of tieStarts) {
          const tieNumber = tieSpan.number || 1;
          // A tie joins a note to the next one in its voice, and nothing further (Gould p. 64).
          // Searching on for the next note of the same pitch let a tie the file never closed
          // run to wherever that pitch next turned up — a bar and more away, flat across every
          // note between. When the next note does not carry the pitch the tie is left as the
          // stub a tie broken at a system end is drawn as.
          const adjacent = sortedLayouts
            .slice(i + 1)
            .find((nl) => nl.voiceIndex === current.voiceIndex && !nl.noteSet.notes[0]?.isGrace);
          const adjacentLayout = [adjacent].find((nl): nl is NoteLayout => {
            if (!nl || nl.noteSet.isRest) return false;

            return nl.noteheadLayouts.some((nextNh) => {
              if (
                nextNh.note.isRest ||
                !nextNh.note.pitch ||
                !nh.note.pitch ||
                nextNh.note.pitch.midiNumber !== nh.note.pitch.midiNumber
              ) {
                return false;
              }

              const nextTieSpans = nextNh.note.tieSpans || [];

              if (nextTieSpans.length === 0) {
                return true; // Legacy fallback data without explicit stop ties.
              }

              return nextTieSpans.some(
                (s) =>
                  (s.placement === 'stop' || s.placement === 'continue') &&
                  (s.number || 1) === tieNumber,
              );
            });
          });

          /*
           * A note held while others of its voice sound after it — the tied arpeggio, each note
           * kept down into the chord (Behind Bars p. 64) — is tied to the note that ends it, past
           * the ones between. Only where the file closes the tie there explicitly and nothing
           * between strikes the pitch again; any other tie the next note does not continue stays
           * the stub it was. Left as stubs, the Moonlight arrangement's tied arpeggios ran three
           * spaces into the next notes' sharps and stopped there.
           */
          const heldTo =
            adjacentLayout === undefined && nh.note.pitch
              ? this.heldTieEnd(
                  sortedLayouts,
                  i,
                  current.voiceIndex,
                  nh.note.pitch.midiNumber,
                  tieNumber,
                )
              : undefined;
          // Closed in the other voice: two voices meeting in a unison write each one's tie and
          // stop it on the other's note. Looked for only in its own voice, each was drawn as a
          // stub, the two through each other's heads (`36`, page 5). The first note of the
          // pitch after this one, in any voice, if it closes the tie.
          const pitch = nh.note.pitch?.midiNumber;
          const firstOfPitch =
            adjacentLayout === undefined && heldTo === undefined && pitch !== undefined
              ? sortedLayouts.slice(i + 1).find(
                  (nl) =>
                    // In a later column: the other voice's head a second away stands in this
                    // one, and it starts the tie rather than closing it.
                    nl.x > current.x + this.staffLineSpacing * 1.6 &&
                    nl.noteheadLayouts.some((h) => h.note.pitch?.midiNumber === pitch),
                )
              : undefined;
          // And no further than this voice's own next note: a tie joins a note to the next
          // (Gould p. 64), and paired past it, `23`'s ties ran six spaces over that note.
          const withinNext = !adjacent || (firstOfPitch && firstOfPitch.x <= adjacent.x + 0.5);
          const crossVoice =
            withinNext &&
            firstOfPitch?.noteheadLayouts.some(
              (h) =>
                h.note.pitch?.midiNumber === pitch &&
                (h.note.tieSpans ?? []).some(
                  (s) =>
                    (s.placement === 'stop' || s.placement === 'continue') &&
                    (s.number || 1) === tieNumber,
                ),
            )
              ? firstOfPitch
              : undefined;
          const nextLayout = adjacentLayout ?? heldTo ?? crossVoice;
          const tieEndX = nextLayout?.x ?? staffLayout.x + staffLayout.width;
          const ruledTieDir = this.tieDirection(
            current,
            nh,
            this.otherVoiceBetween(sortedLayouts, current, current.x, tieEndX),
          );
          // On the other side where the rule's would run through another voice's note or sign
          // standing between its ends and the other side is clear (Behind Bars p. 64: a tie keeps
          // clear of what is in its way). *Asturias* tied a chord over the inner voice's quaver.
          const otherTieDir = ruledTieDir === 'up' ? 'down' : 'up';
          const dir =
            this.tieBlocked(ruledTieDir, nh, current, tieEndX, sortedLayouts) &&
            !this.tieBlocked(otherTieDir, nh, current, tieEndX, sortedLayouts)
              ? otherTieDir
              : ruledTieDir;
          const startColumn = this.columnHeads(current, sortedLayouts);
          const endColumn = this.columnHeads(nextLayout, sortedLayouts);
          // On its stem's side, a tie leaving a flagged note starts after the flag: from the head
          // it ran under the flag's tip, in the upper voice of the Alabama Jigger's bar 24.
          const flagEnd =
            dir === (current.stemDirection === StemDirection.Up ? 'up' : 'down')
              ? this.flagRightX(current)
              : undefined;
          const startX = Math.max(
            this.tieAnchorX(nh, current.clef, 1, startColumn),
            flagEnd !== undefined ? flagEnd + this.staffLineSpacing * TIE_NOTEHEAD_GAP : -Infinity,
          );
          const tieOffset = (tieNumber - 1) * this.staffLineSpacing * 0.35;
          const tieOffsetSign = dir === 'up' ? -1 : 1;
          const rawNoteY = nh.y + tieOffset * tieOffsetSign;
          const nextNh = nextLayout?.noteheadLayouts.find(
            (n) => n.note.pitch?.midiNumber === nh.note.pitch?.midiNumber,
          );
          // A tie over a system break is only a stub, and is judged at the stub's length.
          const tieWidth =
            nextLayout && nextNh
              ? this.tieAnchorX(nextNh, nextLayout.clef, -1, endColumn) - startX
              : this.staffLineSpacing * BROKEN_TIE_STUB_SPACES;
          const nudge = this.tieNudge(rawNoteY, dir, tieWidth, staffLayout.y, current.lineCount);
          const noteY = rawNoteY + nudge;

          // A tie is one pitch of a chord, so it is known by that pitch.
          const tiePitch = nh.note.pitch?.midiNumber;
          const tieInk = this.markInk('tie', current, nh.note.color || this.defaultColor, tiePitch);

          // One tie per pitch between two columns. Two voices in unison each tie their own
          // note, and both ties were drawn, a head's width apart, through each other's heads
          // (`36`, page 5).
          // By where the tie starts, not its note's column: a second's other head stands a
          // head's width to the side, and the two voices' ties start from the same edge.
          const tieKey = { pitch: tiePitch, from: startX, to: nextLayout?.x };
          const tiedAlready = drawnTies.some(
            (t) =>
              t.pitch === tieKey.pitch &&
              Math.abs(t.from - tieKey.from) < this.staffLineSpacing * 1.6 &&
              // A stub where a tie of the pitch already leaves the head says nothing more.
              (tieKey.to === undefined ||
                (t.to !== undefined && Math.abs(t.to - tieKey.to) < this.staffLineSpacing * 1.6)),
          );
          if (tiedAlready) continue;
          drawnTies.push(tieKey);

          if (nextLayout) {
            if (nextNh) {
              const endX = this.tieAnchorX(nextNh, nextLayout.clef, -1, endColumn);
              const endY = nextNh.y + tieOffset * tieOffsetSign + nudge;
              // A tie arches over what sounds between its ends, as a slur would (Behind Bars p. 64).
              // Grace notes are ornamentation and are not sustained obstacles between tied notes,
              // and another voice's notes far above or below the tied pitch are not in its way.
              const betweenNotes = sortedLayouts.filter(
                (nl) =>
                  nl.x > current.x + 0.5 &&
                  nl.x < nextLayout.x - 0.5 &&
                  !nl.noteSet.notes[0]?.isGrace &&
                  nl.noteheadLayouts.some(
                    (h) => Math.abs(h.y - noteY) <= this.staffLineSpacing * 1.5,
                  ),
              );
              const curvature =
                heldTo || betweenNotes.length > 0
                  ? this.slurCurvatureClearing(betweenNotes, startX, noteY, endX, endY, dir, false)
                      .curvature
                  : 0.5;
              drawCurve(
                this.ctx,
                startX,
                noteY,
                endX,
                endY,
                dir,
                this.staffLineSpacing,
                curvature,
                tieInk,
                tieSpan.lineType,
                undefined,
                tieSpan.bezierOffsets,
              );
              this.recordCurve(
                'tie',
                current,
                startX,
                noteY,
                endX,
                endY,
                dir,
                curvature,
                tiePitch,
                undefined,
                undefined,
                tieSpan.bezierOffsets,
              );
              this.registerCurveBand(startX, endX, noteY, endY, dir, curvature, 'tie');
            }
          } else {
            // Tie continues on the next system: a short curve leaving the note and stopping
            // clear of the final barline and any subsequent note or accidental in the bar
            // (Behind Bars p. 64). Running it to `staffLayout.width` instead turned every
            // tie over a break into a flat line the width of the system — for a whole note
            // early in the bar, fifty staff spaces of it, lying along the staff line.
            const systemRight = staffLayout.x + staffLayout.width;
            let maxStubX = Math.min(
              startX + this.staffLineSpacing * BROKEN_TIE_STUB_SPACES,
              systemRight - this.staffLineSpacing * 0.4,
            );
            const nextNotes = sortedLayouts.filter(
              (nl) => nl.x > current.x + 0.5 && nl.x < staffLayout.x + staffLayout.width,
            );

            for (const nl of nextNotes) {
              for (const h of nl.noteheadLayouts) {
                const sign = h.resolvedAccidental ?? h.note.accidental;
                const ink = sign ? accidentalInkSpaces(sign) : undefined;
                const accTop = ink
                  ? h.y + ink.top * this.staffLineSpacing
                  : h.y - this.staffLineSpacing * 0.5;
                const accBottom = ink
                  ? h.y + ink.bottom * this.staffLineSpacing
                  : h.y + this.staffLineSpacing * 0.5;

                if (
                  noteY >= accTop - this.staffLineSpacing * 0.5 &&
                  noteY <= accBottom + this.staffLineSpacing * 0.5
                ) {
                  const leftEdge =
                    h.accidentalX !== undefined
                      ? h.accidentalX - this.staffLineSpacing * 0.5
                      : h.x - this.staffLineSpacing * 0.6;

                  if (leftEdge > startX) {
                    maxStubX = Math.min(maxStubX, leftEdge - this.staffLineSpacing * 0.5);
                  } else {
                    maxStubX = startX - 1;
                  }
                }
              }
            }

            if (maxStubX < startX + this.staffLineSpacing * 0.6) {
              continue;
            }

            const endX = maxStubX;
            drawCurve(
              this.ctx,
              startX,
              noteY,
              endX,
              noteY,
              dir,
              this.staffLineSpacing,
              0.5,
              tieInk,
            );
            this.recordCurve('tie', current, startX, noteY, endX, noteY, dir, 0.5, tiePitch);
            this.registerCurveBand(startX, endX, noteY, noteY, dir, 0.5, 'tie');
          }
        }

        const tieStops =
          tieSpans.length > 0
            ? tieSpans.filter((s) => s.placement === 'stop' || s.placement === 'continue')
            : [];

        for (const tieStop of tieStops) {
          const tieNumber = tieStop.number || 1;
          const hasStartInCurrentSystem = sortedLayouts.some((nl, idx) => {
            if (idx >= i) return false;
            // In any voice: two voices in unison tie into each other's notes, and a stop whose
            // start was in the other voice was drawn as a tie arriving from the system before,
            // through the heads it ran past (`36`, page 5).
            if (nl.voiceIndex !== current.voiceIndex && nl.x >= current.x - 0.5) return false;
            if (nl.noteSet.isRest) return false;

            return nl.noteheadLayouts.some((prevNh) => {
              if (
                prevNh.note.isRest ||
                !prevNh.note.pitch ||
                !nh.note.pitch ||
                prevNh.note.pitch.midiNumber !== nh.note.pitch.midiNumber
              ) {
                return false;
              }

              const prevTieSpans = prevNh.note.tieSpans || [];

              if (prevTieSpans.length === 0) {
                return !!prevNh.note.tie;
              }
              return prevTieSpans.some(
                (s) =>
                  (s.placement === 'start' || s.placement === 'continue') &&
                  (s.number || 1) === tieNumber,
              );
            });
          });

          if (hasStartInCurrentSystem) continue;

          // An arriving tie from the previous system can only arrive at the beginning of a
          // continuation system (not the score's opening system, and only in the staff's
          // first measure on that system, with no preceding sounding notes in the same voice).
          const firstMeasure = staffLayout.measureLayouts[0];
          if (!firstMeasure || firstMeasure.measureIndex === 0) continue;
          if (
            current.measureIndex !== undefined &&
            current.measureIndex !== firstMeasure.measureIndex
          )
            continue;

          const hasPriorInVoice = sortedLayouts.some(
            (nl, idx) =>
              idx < i &&
              nl.voiceIndex === current.voiceIndex &&
              !nl.noteSet.notes[0]?.isGrace &&
              !nl.noteSet.isRest,
          );
          if (hasPriorInVoice) continue;

          const dir = this.tieDirection(
            current,
            nh,
            this.otherVoiceBetween(sortedLayouts, current, staffLayout.x, current.x),
          );
          const endX = this.tieAnchorX(
            nh,
            current.clef,
            -1,
            this.columnHeads(current, sortedLayouts),
          );
          const tieOffset = (tieNumber - 1) * this.staffLineSpacing * 0.35;
          const tieOffsetSign = dir === 'up' ? -1 : 1;
          const rawEndY = nh.y + tieOffset * tieOffsetSign;
          // The same nudge the leaving half was given, measured at the same stub length, so
          // the two halves of one tie sit at one height either side of the break.
          const endY =
            rawEndY +
            this.tieNudge(
              rawEndY,
              dir,
              this.staffLineSpacing * BROKEN_TIE_STUB_SPACES,
              staffLayout.y,
              current.lineCount,
            );
          // The arriving half of the same broken tie, the same length as the one that left
          // the note on the system before, and never reaching back past the clef and key.
          let startX = Math.max(
            staffLayout.x - 1.66 * this.staffLineSpacing,
            endX - this.staffLineSpacing * BROKEN_TIE_STUB_SPACES,
          );

          // If another voice or grace note has ink before current, clamp startX clear of it.
          const priorNotes = sortedLayouts.filter(
            (nl) => nl.x < current.x - 0.5 && !nl.noteSet.isRest,
          );

          for (const nl of priorNotes) {
            const rightEdge = nl.x + this.staffLineSpacing * 1.5;

            if (rightEdge > startX && rightEdge < endX) {
              startX = Math.max(startX, rightEdge + this.staffLineSpacing * 0.2);
            }
          }
          if (startX >= endX - this.staffLineSpacing * 0.5) continue;

          const tiePitch = nh.note.pitch?.midiNumber;
          drawCurve(
            this.ctx,
            startX,
            endY,
            endX,
            endY,
            dir,
            this.staffLineSpacing,
            0.5,
            this.markInk('tie', current, nh.note.color || this.defaultColor, tiePitch),
          );
          this.recordCurve('tie', current, startX, endY, endX, endY, dir, 0.5, tiePitch, true);
        }
      }

      // Draw Slurs (supports multiple concurrent slurs via MusicXML slur number)

      // Tuplets before slurs: the bracket sits just outside the stems and the slur outside
      // the bracket (Behind Bars), and the slur reads what is already registered — so the
      // group has to have claimed its band by the time the slur over it is placed.
      if (current.noteSet.tuplet && current.noteSet.tuplet.type === 'start') {
        const tupletNumber = current.noteSet.tuplet.number || 1;
        const stopIndex = sortedLayouts.findIndex(
          (nl, idx) =>
            idx > i &&
            nl.voiceIndex === current.voiceIndex &&
            nl.noteSet.tuplet &&
            nl.noteSet.tuplet.type === 'stop' &&
            (nl.noteSet.tuplet.number || 1) === tupletNumber,
        );

        if (stopIndex !== -1) {
          // Only this voice's notes. `sortedLayouts` is in x order across the whole staff, so
          // the slice between a tuplet's start and its stop also contains whatever the other
          // voice happens to play in the same span — and the group was then measured against
          // those. An upper voice's triplet took the lower voice's stem directions, decided it
          // pointed down, and drew its figure below the staff, under a group it had nothing to
          // do with. The stop is already found by voice; the span between has to be too.
          const tupletNotes = sortedLayouts
            .slice(i, stopIndex + 1)
            .filter((nl) => nl.voiceIndex === current.voiceIndex);

          if (this.tupletUnderOwnSlur(tupletNotes, sortedLayouts)) {
            slurredTuplets.push(tupletNotes);
          } else {
            this.drawTupletGroup(tupletNotes);
          }
        }
      }

      if (current.noteSet.nestedTuplets && current.noteSet.nestedTuplets.length > 0) {
        current.noteSet.nestedTuplets.forEach((nt, nIdx) => {
          if (nt.type !== 'start') return;
          const targetNum = nt.number ?? nIdx + 2;
          const stopIndex = sortedLayouts.findIndex(
            (nl, idx) =>
              idx > i &&
              nl.voiceIndex === current.voiceIndex &&
              (nl.noteSet.nestedTuplets ?? []).some(
                (s, sIdx) => s.type === 'stop' && (s.number ?? sIdx + 2) === targetNum,
              ),
          );

          if (stopIndex !== -1) {
            const nestedNotes = sortedLayouts
              .slice(i, stopIndex + 1)
              .filter((nl) => nl.voiceIndex === current.voiceIndex);
            nestedTupletGroups.push({ notes: nestedNotes, tuplet: nt });
          }
        });
      }

      const currentSlurs = getNoteSetSlurs(current.noteSet);
      const startSlurs = currentSlurs.filter((s) => s.placement === 'start');

      const activeStartSlurs = startSlurs.map((startSlur) => {
        const slurNumber = startSlur.number || 1;
        const stopsHere = (nl: NoteLayout, idx: number) =>
          idx > i &&
          getNoteSetSlurs(nl.noteSet).some(
            (s) => s.placement === 'stop' && (s.number || 1) === slurNumber,
          );
        // A slur number is unique within a part, not within a staff's voices, so two voices can
        // each have slur 1 open at once — Bach's appoggiaturas in both hands of one staff. The
        // next stop in x order then belonged to the other voice, and the slur was drawn from a
        // grace note to a note it has nothing to do with. Look in the slur's own voice first; a
        // slur that genuinely crosses voices still finds its stop in the fallback.
        const ownVoiceStop = sortedLayouts.findIndex(
          (nl, idx) => nl.voiceIndex === current.voiceIndex && stopsHere(nl, idx),
        );
        const ownStop = ownVoiceStop !== -1 ? ownVoiceStop : sortedLayouts.findIndex(stopsHere);
        // A slur between the hands ends on the other staff: taken when this staff has no stop
        // of its own for it, or only a later one that belongs to a later slur.
        const cross = crossSlurs
          .get(current)
          ?.find((pair) => pair.start === current && pair.number === slurNumber);
        const crossFirst =
          cross !== undefined && (ownStop === -1 || sortedLayouts[ownStop].x > cross.stop.x);
        const stopIndex = crossFirst ? -1 : ownStop;
        const crossPair = crossFirst ? cross : undefined;
        const dist =
          stopIndex !== -1
            ? sortedLayouts[stopIndex].x - current.x
            : crossPair
              ? crossPair.stop.x - current.x
              : Infinity;
        return { startSlur, slurNumber, stopIndex, crossPair, dist };
      });

      // Sort by distance ascending so shortest is closest to notes (layer 0)
      activeStartSlurs.sort((a, b) => a.dist - b.dist);

      const uniqueStartSlurs = activeStartSlurs.filter(({ stopIndex, crossPair }) => {
        if (crossPair || stopIndex === -1) return true;
        // By the heads at both ends too: two voices' slurs from graces at one x to principals at
        // another are two slurs, a sixth apart (GRC-11); one slur written twice shares its notes.
        const at = (nl: NoteLayout) =>
          `${Math.round(nl.x)},${nl.noteheadLayouts.map((h) => h.staffPosition).join('/')}`;
        const span = `${at(current)}:${at(sortedLayouts[stopIndex])}`;
        if (slurSpans.has(span)) return false;
        slurSpans.add(span);
        return true;
      });

      uniqueStartSlurs.forEach(
        ({ startSlur, slurNumber, stopIndex, crossPair, dist }, layerIndex) => {
          slurJobs.push({
            span: dist,
            run: () => {
              const slurInk = this.markInk(
                'slur',
                current,
                current.noteSet.color || this.defaultColor,
                slurNumber,
              );

              if (crossPair) {
                this.drawCrossStaffSlur(crossPair, startSlur.direction, slurInk);
                return;
              }

              // Calculate the final curvature direction first so we can anchor startY correctly.
              // Decided from every stem the slur covers, not only the note it starts on — in its own
              // voice. The other voice's stems point the other way by definition, and counting them
              // made every slur in two-voice writing arch up whatever its own notes did.
              const slurRange =
                stopIndex !== -1 ? sortedLayouts.slice(i, stopIndex + 1) : sortedLayouts.slice(i);
              const stopVoice = stopIndex !== -1 ? sortedLayouts[stopIndex].voiceIndex : undefined;
              const covered =
                stopVoice === undefined || stopVoice === current.voiceIndex
                  ? slurRange.filter((nl) => nl.voiceIndex === current.voiceIndex)
                  : slurRange;
              const fromGrace = !!current.noteSet.notes[0]?.isGrace;
              const siblingNotes = sortedLayouts.filter(
                (nl) =>
                  nl.voiceIndex !== current.voiceIndex &&
                  nl.x >= current.x - this.staffLineSpacing * 1.5 &&
                  (stopIndex === -1 ||
                    nl.x <= sortedLayouts[stopIndex].x + this.staffLineSpacing * 1.5),
              );
              const sharesStaff =
                !fromGrace &&
                (current.activeVoices > 1 || siblingNotes.some((nl) => !nl.noteSet.isRest));
              const ruledDir = fromGrace
                ? this.graceSlurDirection(current, covered, sortedLayouts)
                : this.slurDirection(covered, sharesStaff, siblingNotes);
              const stopNote = stopIndex !== -1 ? sortedLayouts[stopIndex] : undefined;
              const preferredDir =
                startSlur.direction ||
                (fromGrace
                  ? ruledDir
                  : this.clearOfSharedDynamics(ruledDir, current, stopNote, sharesStaff));
              const finalDir =
                startSlur.direction || fromGrace || !stopNote
                  ? preferredDir
                  : this.sideClearOfHeads(
                      preferredDir,
                      current,
                      stopNote,
                      staffLayout,
                      sortedLayouts,
                    );

              if (stopIndex === -1) {
                this.openSlurDirections.set(openSlurKey(staffLayout, slurNumber), finalDir);
              }

              // Dynamically assign layer offset based on physical span
              const slurLayerOffset = layerIndex * this.staffLineSpacing * 0.45;

              const startCoords = this.slurEndpointCoords(
                current,
                finalDir,
                staffLayout,
                fromGrace,
              );
              const startX = startCoords.x;
              const startY =
                startCoords.y + (finalDir === 'up' ? -slurLayerOffset : slurLayerOffset);

              if (stopIndex !== -1) {
                const stop = sortedLayouts[stopIndex];

                const stopCoords = this.slurEndpointCoords(stop, finalDir, staffLayout, fromGrace);
                const endX = stopCoords.x;
                const endY =
                  stopCoords.y + (finalDir === 'up' ? -slurLayerOffset : slurLayerOffset);

                // --- Clearing what the slur spans (Behind Bars p. 113) ---
                //
                // Measured against the curve, not against the straight line between its ends. A
                // cubic is shallow near its endpoints and deepest in the middle: at a fifth of the
                // way along it has only about half the height it reaches at the apex. Comparing
                // every note to the chord line, as this did, assumed the full arch was available
                // everywhere — so a note a little way past the start was reported clear, and the
                // slur was drawn through it.
                //
                // The notes *between* the ends, and only those. The curve is pinned at its
                // endpoints — no amount of arching lifts it off a note it starts on — so a mark in
                // an endpoint's own column is `slurEndpointY`'s business, and it lifts the endpoint
                // clear of it. Feeding those columns into the arch instead asked for a height the
                // shape cannot deliver, and turned a grace note's slur into a spike.
                //
                // Between in x, too: the other voice's note struck with the first or last one sorts
                // into the slice, but it stands in an endpoint's column, and a two-voice grace slur
                // made to arch over its neighbour's grace became a loop.
                //
                // A grace note's slur spans nothing: it joins two adjacent notes of its voice, and
                // whatever sorts between them is the other voice beside the principal. Arching over
                // that note's column meant clearing this voice's own stem, and drew a loop.
                const betweenNotes = fromGrace
                  ? []
                  : sortedLayouts
                      .slice(i + 1, stopIndex)
                      .filter((nl) => nl.x > current.x + 0.5 && nl.x < stop.x - 0.5);
                const {
                  curvature: finalCurvature,
                  startY: elevatedStartY,
                  endY: elevatedEndY,
                } = this.slurCurvatureClearing(
                  betweenNotes,
                  startX,
                  startY,
                  endX,
                  endY,
                  finalDir,
                  true,
                  stop,
                );

                drawCurve(
                  this.ctx,
                  startX,
                  elevatedStartY,
                  endX,
                  elevatedEndY,
                  finalDir,
                  this.staffLineSpacing,
                  finalCurvature,
                  slurInk,
                  startSlur.lineType,
                  startSlur.sCurve,
                  startSlur.bezierOffsets,
                );
                this.recordCurve(
                  'slur',
                  current,
                  startX,
                  elevatedStartY,
                  endX,
                  elevatedEndY,
                  finalDir,
                  finalCurvature,
                  slurNumber,
                  undefined,
                  startSlur.sCurve,
                  startSlur.bezierOffsets,
                );

                this.registerCurveBand(
                  startX,
                  endX,
                  elevatedStartY,
                  elevatedEndY,
                  finalDir,
                  finalCurvature,
                  'slur',
                );

                // Draw H/P annotation
                const firstNote = current.noteSet.notes[0];
                const hpText =
                  firstNote.hammerOn === 'start' ? 'H' : firstNote.pullOff === 'start' ? 'P' : '';

                if (hpText) {
                  const midX = (startX + endX) / 2;
                  const midY =
                    (elevatedStartY + elevatedEndY) / 2 +
                    (finalDir === 'up'
                      ? -this.staffLineSpacing * 1.2
                      : this.staffLineSpacing * 1.2);
                  this.drawSlurText(midX, midY, hpText, current.noteSet.color || this.defaultColor);
                }
              } else {
                // Slur continues to next system
                const endX = staffLayout.x + staffLayout.width;
                const headY = this.clearFragmentY(
                  startX + this.staffLineSpacing * 0.75,
                  endX,
                  startY,
                  finalDir,
                  sortedLayouts,
                );

                const half = this.brokenSlurHalf(
                  { x: startX, y: startY },
                  { x: endX, y: headY },
                  finalDir,
                  sortedLayouts,
                );

                drawCurve(
                  this.ctx,
                  startX,
                  half.atNote,
                  endX,
                  half.atEdge,
                  finalDir,
                  this.staffLineSpacing,
                  half.curvature,
                  slurInk,
                );
                this.recordCurve(
                  'slur',
                  current,
                  startX,
                  half.atNote,
                  endX,
                  half.atEdge,
                  finalDir,
                  half.curvature,
                  slurNumber,
                );

                this.registerCurveBand(
                  startX,
                  endX,
                  half.atNote,
                  half.atEdge,
                  finalDir,
                  half.curvature,
                  'slur',
                );
              }
            },
          });
        },
      );

      const stopSlurs = currentSlurs.filter((s) => s.placement === 'stop');

      const activeStopSlurs = stopSlurs.map((stopSlur) => {
        const slurNumber = stopSlur.number || 1;
        const startIndex = sortedLayouts.findIndex(
          (nl, idx) =>
            idx < i &&
            getNoteSetSlurs(nl.noteSet).some(
              (s) => s.placement === 'start' && (s.number || 1) === slurNumber,
            ),
        );
        const dist = startIndex !== -1 ? current.x - sortedLayouts[startIndex].x : Infinity;
        return { stopSlur, slurNumber, startIndex, dist };
      });

      // Sort ascending by distance (shortest first)
      activeStopSlurs.sort((a, b) => a.dist - b.dist);

      activeStopSlurs.forEach(({ stopSlur, slurNumber, startIndex, dist }, layerIndex) => {
        slurJobs.push({
          span: dist,
          run: () => {
            // Drawn whole from its start on the other staff.
            const fromOtherStaff = crossSlurs
              .get(current)
              ?.some((pair) => pair.stop === current && pair.number === slurNumber);
            if (startIndex === -1 && fromOtherStaff) return;

            if (startIndex === -1) {
              // Slur comes from previous system
              // Only the tail of this slur is on this system, so that is what it is judged from.
              // The first half has already chosen a side on the system before, and a broken slur
              // keeps it (Gould): judging this tail from its own notes alone turned Teče voda's
              // slur over bars 47–48 from above to below at the break.
              const key = openSlurKey(staffLayout, slurNumber);
              const finalDir =
                stopSlur.direction ||
                this.openSlurDirections.get(key) ||
                this.slurDirection(sortedLayouts.slice(0, i + 1));
              this.openSlurDirections.delete(key);

              // The same standoff the whole-slur path uses. This half was set at 0.6 of a space
              // from the notehead's *centre* — a tenth of a space clear of its edge, which the
              // curve's own weight is enough to close — while a slur that stayed on one system
              // stood a full space off. A slur is not drawn differently for having been broken.
              const startX = staffLayout.x - 1.66 * this.staffLineSpacing;

              // Dynamically assign layer offset based on sorted distance
              const slurLayerOffset = layerIndex * this.staffLineSpacing * 0.45;
              const stopCoords = this.slurEndpointCoords(current, finalDir, staffLayout);
              const endX = stopCoords.x;
              const endY = stopCoords.y + (finalDir === 'up' ? -slurLayerOffset : slurLayerOffset);

              const tailY = this.clearFragmentY(
                startX,
                endX - this.staffLineSpacing * 0.75,
                endY,
                finalDir,
                sortedLayouts,
              );

              if (Number.isFinite(tailY)) {
                const half = this.brokenSlurHalf(
                  { x: endX, y: endY },
                  { x: startX, y: tailY },
                  finalDir,
                  sortedLayouts,
                );

                drawCurve(
                  this.ctx,
                  startX,
                  half.atEdge,
                  endX,
                  half.atNote,
                  finalDir,
                  this.staffLineSpacing,
                  half.curvature,
                  this.markInk(
                    'slur',
                    current,
                    current.noteSet.color || this.defaultColor,
                    slurNumber,
                  ),
                );
                this.recordCurve(
                  'slur',
                  current,
                  startX,
                  half.atEdge,
                  endX,
                  half.atNote,
                  finalDir,
                  half.curvature,
                  slurNumber,
                  true,
                );

                // A fragment is ink like any other: unregistered, the marks placed afterwards
                // were stacked straight through it.
                this.registerCurveBand(
                  startX,
                  endX,
                  half.atEdge,
                  half.atNote,
                  finalDir,
                  half.curvature,
                  'slur',
                );
              }
            }
          },
        });
      });
    }

    // The shortest slur first, so a longer one that encloses it is stacked outside it and not
    // the other way about: drawn in the order they start, a phrase slur claimed the space over
    // the notes and the slurs under it were thrown out past it, their ends hung in the air
    // (Behind Bars p. 113: the shorter slur is nearest the notes). They are drawn after every
    // tie and tuplet of the staff, which they stand outside, too.
    // Outer nested tuplets stack outside inner tuplets before slurs are placed.
    nestedTupletGroups.forEach(({ notes, tuplet }) => this.drawTupletGroup(notes, tuplet, true));
    slurJobs.sort((a, b) => a.span - b.span).forEach((job) => job.run());
    // Their numbers stack outside the slurs now registered over them.
    slurredTuplets.forEach((group) => this.drawTupletGroup(group));

    // Chord symbols and lyric verses, each on one level for the whole staff. After slurs and
    // tuplets so lyrics stack outside tuplets, and before spans so pedal and words stack outside them.
    this.drawStaffLevels(staffLayout);

    // Two-pass dynamic placement (LIB-OPEN-1): dynamics step outside slurs registered above
    if (!deferDynamics) this.drawStaffDynamics(staffLayout);

    if (phase === 'all') this.drawStaffSpans(staffLayout);
  }

  /** Hairpins and the lines after them — the second phase of `drawStaffConnections`. */
  private drawStaffSpans(staffLayout: StaffLayout): void {
    const allNoteLayouts = getStaffNoteLayouts(staffLayout);
    this.wordsOnStaff = allNoteLayouts.flatMap((nl) => {
      const text = nl.noteSet.notes[0]?.staffText;
      return text ? [{ x: nl.x, text }] : [];
    });
    const sortedLayouts = [...allNoteLayouts].sort((a, b) => a.x - b.x);
    const carryKey = `${staffLayout.partIndex}:${staffLayout.staffIndex}`;
    // Whether the system before left a hairpin open on this staff — unknown when it was not
    // drawn by this renderer, as when a page is rendered on its own. The score's first system
    // has nothing before it: the Requiem's stray stop in bar 7 drew a hairpin across the
    // whole of its opening system.
    const opensScore = staffLayout.measureLayouts[0]?.measureIndex === 0;
    const carriedIn = opensScore ? false : this.hairpinCarry.get(carryKey);
    let carriesOut = false;

    for (let i = 0; i < sortedLayouts.length; i++) {
      const current = sortedLayouts[i];

      // Draw Hairpin
      const hairpin = current.noteSet.hairpin;

      if (hairpin && (hairpin.placement === 'start' || hairpin.placement === 'startStop')) {
        // For 'startStop', the hairpin starts and ends on this single note — find no stop needed.
        const pairedStop =
          hairpin.placement === 'startStop'
            ? -1
            : sortedLayouts.findIndex(
                (nl, idx) =>
                  idx > i && nl.noteSet.hairpin && nl.noteSet.hairpin.placement === 'stop',
              );
        // A stop closes whatever wedge is open — MusicXML's `<wedge type="stop">` has no kind of
        // its own, and the kind the importer gives it is whichever was open when it was *read*.
        // Chopin's bar 99 writes the stop in the upper voice before the crescendo it closes,
        // which comes later in the file in the voice below, so the two did not pair: the
        // crescendo ran to the end of the system and the stop drew a phantom diminuendo across
        // it from the system's start (CHO-C10).
        // A hairpin ends where the next one on its staff begins, if not before. A file that
        // never stops a crescendo let it run on to the next stop of its kind — through the
        // diminuendo written in between, two wedges laid over each other for three bars of the
        // Schubert theme.
        const nextStart =
          hairpin.placement === 'startStop'
            ? -1
            : sortedLayouts.findIndex(
                (nl, idx) =>
                  idx > i &&
                  nl.x > current.x + 0.5 &&
                  (nl.noteSet.hairpin?.placement === 'start' ||
                    nl.noteSet.hairpin?.placement === 'startStop'),
              );
        const stopIndex =
          nextStart !== -1 && (pairedStop === -1 || nextStart < pairedStop)
            ? nextStart
            : pairedStop;

        // Check for dynamic on first note to avoid collision
        let dynamicOffset = 0;
        const firstNote = current.noteSet.notes[0];

        if (firstNote.dynamic) {
          dynamicOffset = this.getDynamicWidth(firstNote.dynamic) / 2 + this.staffLineSpacing * 0.5;
        }

        // The wedge always begins to the right of the mark it opens on, whichever way it
        // points — see the matching note in `drawTextComponents`, which moves the letters.
        const startX = current.x + dynamicOffset;

        let endX: number;

        if (stopIndex !== -1) {
          const stop = sortedLayouts[stopIndex];

          let stopDynamicOffset = 0;
          const stopNote = stop.noteSet.notes[0];

          if (stopNote.dynamic) {
            stopDynamicOffset =
              this.getDynamicWidth(stopNote.dynamic) / 2 + this.staffLineSpacing * 0.5;
          }

          // Where the next wedge opens on the note this one ends on, the two stop short of each
          // other: meeting at their open ends, the Schubert theme's crescendo and diminuendo
          // read as one closed diamond.
          const nextOpensHere =
            stopIndex === nextStart && stop.noteSet.hairpin?.placement !== 'stop';
          const joinGap = nextOpensHere ? this.staffLineSpacing * HAIRPIN_JOIN_GAP_SPACES : 0;

          // A stop written once its note had finished runs the wedge to the end of that note
          // (`endsAfter`): to the voice's next note, or the barline.
          const stopAt = stop.noteSet.hairpin?.endsAfter
            ? this.noteEndX(stop, staffLayout)
            : stop.x - stopDynamicOffset;

          // Run to the end of its note, it reaches the note the next wedge opens on, and the
          // two lay over each other for a space (`29`): it stops short of that one too.
          const opensAfter = stop.noteSet.hairpin?.endsAfter
            ? sortedLayouts.find(
                (nl, idx) =>
                  idx > stopIndex &&
                  nl.x > stop.x + 0.5 &&
                  nl.x <= stopAt + 0.5 &&
                  (nl.noteSet.hairpin?.placement === 'start' ||
                    nl.noteSet.hairpin?.placement === 'startStop'),
              )
            : undefined;
          const limit = opensAfter
            ? Math.min(
                stopAt - joinGap,
                opensAfter.x - this.staffLineSpacing * HAIRPIN_JOIN_GAP_SPACES,
              )
            : stopAt - joinGap;

          // Ensure we don't draw backwards if dynamic pushes start past end
          endX = Math.max(startX + 10, limit);
        } else if (hairpin.placement === 'startStop') {
          endX = Math.max(
            startX + this.staffLineSpacing * 2,
            this.singleNoteHairpinEnd(current, staffLayout),
          );
        } else {
          // Hairpin continues to next system
          endX = staffLayout.x + staffLayout.width;
        }

        const placement = this.hairpinPlacement(
          staffLayout,
          current,
          stopIndex !== -1 ? sortedLayouts[stopIndex] : undefined,
        );
        const hpY = this.placeHairpin(startX, endX, placement);
        // Clear of any dynamic already printed on this line, not only of one on its own note.
        const [openAt, closeAt] = this.clearInteriorDynamics(
          this.clearOfDynamics(startX, hpY, 'start'),
          this.clearOfDynamics(endX, hpY, 'end'),
          hpY,
        );

        // The circle goes where the hairpin meets silence. A diminuendo carried over to the
        // next system meets it there, not at this system's edge.
        const stopHairpin = stopIndex !== -1 ? sortedLayouts[stopIndex].noteSet.hairpin : undefined;
        const niente = !!(hairpin.niente || stopHairpin?.niente);
        const endIsReal = stopIndex !== -1 || hairpin.placement === 'startStop';

        this.withNoteMarkingOffset(current, 'hairpin', undefined, () => {
          const drawn = this.drawHairpinMark(
            openAt,
            closeAt,
            hpY,
            hairpin,
            this.markInk('hairpin', current, current.noteSet.color || this.defaultColor),
            {
              atStart: niente && isCrescendo(hairpin),
              atEnd: niente && endIsReal && !isCrescendo(hairpin),
            },
            placement.mode === 'between',
          );
          const ls = this.staffLineSpacing;
          if (drawn) this.recordMarking('hairpin', current, openAt, closeAt, hpY - ls, hpY + ls);
        });
        if (!endIsReal) carriesOut = true;
      } else if (hairpin && hairpin.placement === 'stop') {
        const startIndex = sortedLayouts.findIndex(
          (nl, idx) =>
            idx < i &&
            nl.noteSet.hairpin &&
            (nl.noteSet.hairpin.placement === 'start' ||
              nl.noteSet.hairpin.placement === 'startStop'),
        );

        // A stop with nothing open behind it — the Schubert theme writes one on its own — is not
        // the end of a hairpin carried over the break, and drawing it as one laid a phantom
        // wedge across the opening of the system.
        if (startIndex === -1 && carriedIn !== false) {
          // Hairpin comes from previous system
          const startX = staffLayout.x - 20;

          // Check for dynamic on stop note (current note)
          let stopDynamicOffset = 0;
          const stopNote = current.noteSet.notes[0];

          if (stopNote.dynamic) {
            stopDynamicOffset =
              this.getDynamicWidth(stopNote.dynamic) / 2 + this.staffLineSpacing * 0.5;
          }

          // Ends to the left of the mark it closes on, whichever way it points — or at the end
          // of its note, where the file wrote the stop after it (`endsAfter`).
          const endX = hairpin.endsAfter
            ? this.noteEndX(current, staffLayout)
            : current.x - stopDynamicOffset;
          const ls0 = this.staffLineSpacing;
          const placement = this.hairpinPlacement(staffLayout, undefined, current);
          const hpY = this.placeHairpin(startX, endX, placement);
          // Clear of the letters it arrives at, as a wedge opened on this system is: the
          // Moonlight Sonata's closing diminuendo ran into its `pp` (CHO-C17).
          // And short of a wedge opened on this system before it arrives: two voices' stop and
          // start a few pixels apart laid the two wedges over each other (`29`, bar 14).
          const opensFirst = sortedLayouts.find(
            (nl) =>
              nl.x < endX &&
              (nl.noteSet.hairpin?.placement === 'start' ||
                nl.noteSet.hairpin?.placement === 'startStop'),
          );
          const arriveBy = opensFirst
            ? Math.min(endX, opensFirst.x - ls0 * HAIRPIN_JOIN_GAP_SPACES)
            : endX;
          const firstNoteX = sortedLayouts[0]?.x ?? startX;
          const afterOpeningDynamic =
            arriveBy > firstNoteX + ls0 * 2
              ? this.clearOfDynamics(Math.max(startX, firstNoteX), hpY, 'start')
              : this.clearOfDynamics(startX, hpY, 'start');
          const [openAt, closeAt] = this.clearInteriorDynamics(
            afterOpeningDynamic > firstNoteX
              ? afterOpeningDynamic
              : this.clearOfDynamics(startX, hpY, 'start'),
            Math.max(startX + ls0, this.clearOfDynamics(arriveBy, hpY, 'end')),
            hpY,
          );

          // Only the arriving half of a diminuendo meets the silence; a crescendo's circle was
          // drawn on the system before, where it began.
          const drawn = this.drawHairpinMark(
            openAt,
            closeAt,
            hpY,
            hairpin,
            this.markInk('hairpin', current, current.noteSet.color || this.defaultColor),
            {
              atStart: false,
              atEnd: !!hairpin.niente && !isCrescendo(hairpin),
            },
            placement.mode === 'between',
          );
          const ls = this.staffLineSpacing;

          if (drawn) {
            this.recordMarking(
              'hairpin',
              current,
              openAt,
              closeAt,
              hpY - ls,
              hpY + ls,
              undefined,
              undefined,
              true,
            );
          }
        }
      }

      // Draw Glissando
      const gliss = current.noteSet.glissando;

      if (gliss && gliss.placement === 'start') {
        const stopIndex = sortedLayouts.findIndex(
          (nl, idx) => idx > i && nl.noteSet.glissando && nl.noteSet.glissando.placement === 'stop',
        );

        const currentYs = current.noteheadLayouts.map((n) => n.y);
        const startY = (Math.min(...currentYs) + Math.max(...currentYs)) / 2;

        if (stopIndex !== -1) {
          const stop = sortedLayouts[stopIndex];
          const stopYs = stop.noteheadLayouts.map((n) => n.y);
          const stopY = (Math.min(...stopYs) + Math.max(...stopYs)) / 2;

          this.drawGlissLine(
            current.x,
            startY,
            stop.x,
            stopY,
            gliss.type,
            this.markInk('glissando', current, current.noteSet.color || this.defaultColor),
            gliss.text,
            gliss.arrow,
          );
          this.recordMarking('glissando', current, current.x, stop.x, startY, stopY, undefined, [
            { x: current.x, y: startY },
            { x: stop.x, y: stopY },
          ]);
          this.stackEngine?.registerOccupancy(
            current.x,
            stop.x,
            Math.min(startY, stopY),
            Math.max(startY, stopY),
            'glissando',
          );
        } else {
          const isPitchlessArrow = gliss.arrow || gliss.type === GlissandoType.Arrow;
          const endX = isPitchlessArrow
            ? current.x + this.staffLineSpacing * 3.5
            : staffLayout.x + staffLayout.width;
          const endY = isPitchlessArrow ? startY - this.staffLineSpacing * 1.2 : startY;
          this.drawGlissLine(
            current.x,
            startY,
            endX,
            endY,
            gliss.type,
            this.markInk('glissando', current, current.noteSet.color || this.defaultColor),
            gliss.text,
            gliss.arrow,
          );
          this.recordMarking('glissando', current, current.x, endX, startY, endY, undefined, [
            { x: current.x, y: startY },
            { x: endX, y: endY },
          ]);
        }
      } else if (gliss && gliss.placement === 'stop') {
        const startIndex = sortedLayouts.findIndex(
          (nl, idx) =>
            idx < i && nl.noteSet.glissando && nl.noteSet.glissando.placement === 'start',
        );

        if (startIndex === -1) {
          const startX = staffLayout.x;
          const currentYs = current.noteheadLayouts.map((n) => n.y);
          const endY = (Math.min(...currentYs) + Math.max(...currentYs)) / 2;

          this.drawGlissLine(
            startX,
            endY,
            current.x,
            endY,
            gliss.type,
            this.markInk('glissando', current, current.noteSet.color || this.defaultColor),
          );
          this.recordMarking(
            'glissando',
            current,
            startX,
            current.x,
            endY,
            endY,
            undefined,
            [
              { x: startX, y: endY },
              { x: current.x, y: endY },
            ],
            true,
          );
        }
      }

      // A line with the writer's own words, which no named spanner covers.
      const bracket = current.noteSet.bracketLine;

      if (bracket?.placement === 'start') {
        const number = bracket.number ?? 1;
        const stopIndex = sortedLayouts.findIndex(
          (nl, idx) =>
            idx > i &&
            nl.noteSet.bracketLine?.placement === 'stop' &&
            (nl.noteSet.bracketLine.number ?? 1) === number,
        );
        // A line over its own note alone ends short of the next one, where the file stops it.
        const nextX = sortedLayouts.find((nl) => nl.x > current.x)?.x;
        const endX = bracket.closesOnItsNote
          ? (nextX ?? staffLayout.x + staffLayout.width) - this.staffLineSpacing * 0.75
          : stopIndex !== -1
            ? sortedLayouts[stopIndex].x
            : staffLayout.x + staffLayout.width;
        const below = bracket.placementSide === 'below';
        const height = this.staffLineSpacing * BRACKET_LINE_HEIGHT_SPACES;

        const edge = this.stackEngine
          ? this.stackEngine.getTopmostY(
              current.x,
              endX,
              below ? staffLayout.y + this.staffLineSpacing * 4 : staffLayout.y,
              height,
              below ? 'below' : 'above',
              this.obstacleCategory('words'),
              this.staffLineSpacing * BRACKET_LINE_PAD_SPACES,
            )
          : staffLayout.y - this.staffLineSpacing * 4;

        const y = below ? edge + height / 2 : edge - height / 2;

        this.drawBracketLine(
          current.x,
          endX,
          y,
          bracket,
          this.markInk('bracketLine', current, current.noteSet.color || this.defaultColor, number),
        );
        this.recordMarking(
          'bracketLine',
          current,
          current.x,
          endX,
          y - height / 2,
          y + height / 2,
          number,
        );
        this.stackEngine?.registerOccupancy(
          current.x,
          endX,
          y - height / 2,
          y + height / 2,
          'words',
        );
      }

      // Draw Ottava
      const ottava = current.noteSet.ottava;

      if (
        ottava &&
        (ottava.placement === OttavaPlacement.Start ||
          ottava.placement === OttavaPlacement.StartStop)
      ) {
        // Over one note alone (`StartStop`) the bracket closes past that note's head.
        const single = ottava.placement === OttavaPlacement.StartStop;
        const stopIndex = single
          ? i
          : sortedLayouts.findIndex(
              (nl, idx) =>
                idx > i &&
                nl.noteSet.ottava &&
                nl.noteSet.ottava.placement === OttavaPlacement.Stop,
            );

        const endX = single
          ? current.x + this.staffLineSpacing * 1.5
          : stopIndex !== -1
            ? sortedLayouts[stopIndex].x
            : staffLayout.x + staffLayout.width;
        const ottY = this.placeOttava(current.x, endX, staffLayout.y, ottava.type);

        // Left open where it carries on into the next system: the carol's 8va, broken at the
        // system's end, was closed there with a hook as though it stopped.
        this.drawOttavaLine(
          current.x,
          endX,
          ottY,
          ottava.type,
          this.markInk('ottava', current, current.noteSet.color || this.defaultColor),
          stopIndex !== -1,
        );
        this.recordOttava(current, current.x, endX, ottY);
      } else if (ottava && ottava.placement === OttavaPlacement.Stop) {
        const startIndex = sortedLayouts.findIndex(
          (nl, idx) =>
            idx < i && nl.noteSet.ottava && nl.noteSet.ottava.placement === OttavaPlacement.Start,
        );

        if (startIndex === -1) {
          const startX = staffLayout.x;
          const ottY = this.placeOttava(startX, current.x, staffLayout.y, ottava.type);

          this.drawOttavaLine(
            startX,
            current.x,
            ottY,
            ottava.type,
            this.markInk('ottava', current, current.noteSet.color || this.defaultColor),
          );
          this.recordOttava(current, startX, current.x, ottY, true);
        }
      }

      // Draw Vibrato Line (Span)
      const vibrato = current.noteSet.notes[0]?.vibrato;

      if (vibrato === 'start') {
        const stopIndex = sortedLayouts.findIndex(
          (nl, idx) => idx > i && nl.noteSet.notes[0]?.vibrato === 'stop',
        );
        const ys = current.noteheadLayouts.map((n) => n.y);
        const minY = Math.min(...ys, current.stemTopY);
        const vibY = minY - this.staffLineSpacing * 3.0;

        const vibratoInk = this.markInk(
          'vibrato',
          current,
          current.noteSet.color || this.defaultColor,
        );
        const endX =
          stopIndex !== -1 ? sortedLayouts[stopIndex].x : staffLayout.x + staffLayout.width;
        this.drawVibratoSegment(current.x, endX, vibY, vibratoInk);
        this.recordMarking(
          'vibrato',
          current,
          current.x,
          endX,
          vibY - this.staffLineSpacing * 0.6,
          vibY + this.staffLineSpacing * 0.6,
        );
      }

      // Draw Palm Muting
      const firstNoteForPM = current.noteSet.notes[0];
      const palmMute = firstNoteForPM?.palmMute;

      if (palmMute === 'single') {
        // A palm mute over one note: a short bracket rather than a line to nowhere.
        const ys = current.noteheadLayouts.map((n) => n.y);
        const pmY = Math.min(...ys, current.stemTopY) - this.staffLineSpacing * 3.5;
        const pmEnd = current.x + this.staffLineSpacing * 1.2;
        this.drawPalmMute(
          current.x,
          pmEnd,
          pmY,
          this.markInk('palmMute', current, current.noteSet.color || this.defaultColor),
        );
        this.recordPalmMute(current, current.x, pmEnd, pmY);
      }

      if (palmMute === 'start') {
        const stopIndex = sortedLayouts.findIndex(
          (nl, idx) => idx > i && nl.noteSet.notes[0]?.palmMute === 'stop',
        );

        const ys = current.noteheadLayouts.map((n) => n.y);
        const minY = Math.min(...ys);
        const pmY = minY - this.staffLineSpacing * 3.5;

        const pmEnd =
          stopIndex !== -1 ? sortedLayouts[stopIndex].x : staffLayout.x + staffLayout.width;
        this.drawPalmMute(
          current.x,
          pmEnd,
          pmY,
          this.markInk('palmMute', current, current.noteSet.color || this.defaultColor),
        );
        this.recordPalmMute(current, current.x, pmEnd, pmY);
      }

      // Lyrics hyphens and extensions
      const lyrics = current.noteSet.allLyrics;
      lyrics.forEach((lyric, verseIndex) => {
        if (
          lyric.hasHyphen ||
          lyric.syllabic === Syllabic.Begin ||
          lyric.syllabic === Syllabic.Middle
        ) {
          const top = this.lyricTops.get(current)?.[verseIndex];
          const currBounds = this.lyricBounds.get(current)?.[verseIndex];

          // If this syllable was suppressed/dropped by baseline layout, do not draw a hyphen.
          if (top !== undefined && currBounds !== undefined) {
            const nextLayout = sortedLayouts.slice(i + 1).find((nl) => {
              const nextLyrics = nl.noteSet.allLyrics;
              const l = nextLyrics[verseIndex];
              return (
                l &&
                l.text &&
                l.text.trim().length > 0 &&
                this.lyricTops.get(nl)?.[verseIndex] !== undefined
              );
            });

            const gapStart = currBounds.right;

            if (nextLayout) {
              const nextBounds = this.lyricBounds.get(nextLayout)?.[verseIndex];
              const gapEnd = nextBounds
                ? nextBounds.left
                : nextLayout.x - this.lyricHalfWidth(nextLayout, verseIndex);
              this.drawHyphen(
                gapStart,
                gapEnd,
                staffLayout.y,
                verseIndex,
                staffLayout.lyricsYOffset,
                top,
              );
            } else {
              const endX = staffLayout.x + staffLayout.width;
              this.drawHyphen(
                gapStart,
                endX,
                staffLayout.y,
                verseIndex,
                staffLayout.lyricsYOffset,
                top,
              );
            }
          }
        }

        if (lyric.isExtension) {
          const top = this.lyricTops.get(current)?.[verseIndex];
          const currBounds = this.lyricBounds.get(current)?.[verseIndex];

          // If this syllable was suppressed/dropped by baseline layout, do not draw an extension.
          if (top !== undefined && currBounds !== undefined) {
            let stopX: number | undefined;
            /** The last note the syllable is still sung on: the one before a rest ends it. */
            let held = current;

            for (let j = i + 1; j < sortedLayouts.length; j++) {
              const next = sortedLayouts[j];
              const nextL = next.noteSet.allLyrics[verseIndex];

              if (
                nextL &&
                nextL.text &&
                nextL.text.trim().length > 0 &&
                this.lyricTops.get(next)?.[verseIndex] !== undefined
              ) {
                // Stopped at the syllable's own edge, not at the note it is centred on: the line
                // used to run half a word past it and was drawn through "no-" and its like
                // (Gould *Behind Bars* p. 449 — the extension stops clear of the next word).
                const nextBounds = this.lyricBounds.get(next)?.[verseIndex];
                stopX = nextBounds
                  ? nextBounds.left
                  : next.x - this.lyricHalfWidth(next, verseIndex);
                break;
              }

              if (next.voiceIndex !== current.voiceIndex) continue;

              // A rest ends the syllable, and the line with it: it stops under the end of the
              // last note sung (Gould p. 449). A file's `<extend/>` names no stop, so the line
              // used to run on until the next word — through the rests to the end of the system,
              // and under the next singer's dynamic ("rò!… ___ p", VER-L1).
              if (next.noteSet.isRest) {
                // `drawLyricExtension` insets each end by 0.3 spaces; this lands it on the
                // notehead's right edge.
                stopX = held.x + this.staffLineSpacing * 0.9;
                break;
              }
              held = next;
            }

            const startX = currBounds.right;
            const endX = stopX ?? staffLayout.x + staffLayout.width;

            // A syllable on one note, with a rest after it, has nothing to extend over.
            if (endX - startX > this.staffLineSpacing) {
              this.drawLyricExtension(
                startX,
                endX,
                staffLayout.y,
                verseIndex,
                staffLayout.lyricsYOffset,
                top,
              );
            }
          }
        }
      });
    }

    // Chord symbols stand outside slurs, tuplets, and ottava brackets over the staff (`q143` bar 170, `q168` bars 74 & 85).
    this.drawStaffChordSymbols(staffLayout);

    // Words last, once every span on this staff has claimed its level. An instruction labels
    // the passage under it and belongs at the outer edge of the stack (Behind Bars) — placing
    // it before the slurs and ottava lines, as this did, let a bracket be drawn over it.
    this.drawStaffTexts(staffLayout);
    this.drawStaffAnalysis(staffLayout);

    // The pedalling is not drawn here: on a keyboard it belongs under the whole instrument
    // rather than under each of its staves, so `ScoreRenderer` calls `drawPedalRow` once per
    // part, after every staff of the system has been through this pass.

    this.hairpinCarry.set(carryKey, carriesOut);
  }

  /**
   * Every pedal mark on the staff, on the one line the lowest of them needs.
   *
   * Gould (*Behind Bars* p. 187) sets the pedalling of a system on a single horizontal line,
   * clear of everything above it. It used to be placed mark by mark inside the note loop, and
   * each depression registered the whole span from itself to its release as occupied — so the
   * next `Ped.` found that band in its way and was pushed a further space down, and the next
   * one further still. Four pedal changes in a bar came out as a descending staircase, and by
   * the third or fourth the sign had dropped into the system below.
   *
   * Two things follow from the lettered style being a mark at a point rather than a span: the
   * level is resolved once for the staff, and only the ink of each sign is registered, not the
   * gap between a depression and its release.
   */
  /**
   * The row of pedal marks for one instrument, on the line below its lowest staff.
   *
   * Gould (*Behind Bars* p. 187) writes keyboard pedalling under the instrument, not under
   * each hand: one line for the system, read straight across. It used to be drawn per staff,
   * so a piano part whose file hangs pedal marks on both staves — which most of them do — got
   * a second row of `Ped.` signs *between* the hands, where the lower staff's upward stems run
   * through it.
   *
   * `above` are the instrument's other staves, whose pedal marks join this row. They share the
   * system's onset-to-x map, so their marks land in the right place from the bottom staff's
   * geometry.
   *
   * Drawn last of all: it is the outermost category below the staff, so it has to see every
   * other mark first.
   */
  public drawPedalRow(
    staffLayout: StaffLayout,
    above: StaffLayout[] = [],
    aboveEngines: VerticalStackEngine[] = [],
  ): void {
    if (this.config.scoreType === 'chordChart') return;

    const ls = this.staffLineSpacing;
    const noteLayouts = [staffLayout, ...above].flatMap((sl) =>
      sl.measureLayouts.flatMap((ml) => ml.noteLayouts),
    );
    const sorted = [...noteLayouts].sort((a, b) => a.x - b.x);
    // Most files write a keyboard part's pedalling on both staves, so gathering the instrument
    // into one row hands it every mark twice, and the two print on top of each other — the
    // signs come out heavy rather than doubled, which is why it reads as a font problem. One
    // instruction, one sign; the same rule the dynamics keep.
    //
    // Near enough in x is the same moment, not a rounded key: two notes a hair either side of a
    // half-space boundary rounded apart, and Fauré's *Libera me* printed its `Ped.` twice, one
    // over the other, at the head of every bar.
    //
    // A depression and a retake at one moment are one `Ped.` too — the staves of one keyboard
    // can say `start` and `change` for the same pedal — and the retake, which also lifts, is
    // the one kept.
    // Gould (Behind Bars p. 187): keyboard pedalling uses a single shared line under the
    // instrument. If a release on one staff coincides with a depression on another, it is a
    // retake ('change') and the release sign is omitted, because Ped. implies lifting before
    // depressing again.
    const marked: NoteLayout[] = [];

    for (const nl of sorted) {
      const pedal = nl.noteSet.pedal;
      if (!pedal) continue;

      const at = marked.findIndex((k) => Math.abs(k.x - nl.x) < ls * PEDAL_SAME_MOMENT_SPACES);

      if (at === -1) {
        marked.push(nl);
        continue;
      }

      const existing = marked[at];
      const existPlacement = existing.noteSet.pedal!.placement;
      const newPlacement = pedal.placement;

      if (existPlacement === newPlacement) {
        continue;
      }

      // If one is stop and the other is start (or change):
      // A release and depression at the same moment merge into a single retake ('change').
      if (
        (existPlacement === 'stop' && (newPlacement === 'start' || newPlacement === 'change')) ||
        (newPlacement === 'stop' && (existPlacement === 'start' || existPlacement === 'change'))
      ) {
        const baseNl = newPlacement === 'stop' ? existing : nl;
        const basePedal = baseNl.noteSet.pedal!;

        marked[at] = {
          ...baseNl,
          noteSet: baseNl.noteSet.withPedal({ ...basePedal, placement: 'change' }),
        };
      } else if (newPlacement === 'change') {
        marked[at] = nl;
      }
    }
    if (marked.length === 0) return;

    /** The barline a note's measure ends at, for a release written after the last note of a bar. */
    const barlineX = new Map<NoteLayout, number>();

    for (const sl of [staffLayout, ...above]) {
      for (const ml of sl.measureLayouts) {
        for (const nl of ml.noteLayouts) barlineX.set(nl, ml.x + ml.width);
      }
    }

    const releaseX = (nl: NoteLayout, fallback: number) =>
      nl.noteSet.pedal?.atMeasureEnd
        ? Math.max(nl.x + ls * 2, (barlineX.get(nl) ?? fallback) - ls * 1.5)
        : fallback;

    const staffLeft = staffLayout.x - staffLayout.preMeasureLayout.width;
    const staffRight = staffLayout.x + staffLayout.width;

    const anyBracket = marked.some((nl) => nl.noteSet.pedal!.style !== 'text');
    const signHeight =
      isMusicFontReady() && !anyBracket
        ? Math.max(2.0, smuflInkHeightSpaces(SMUFL.keyboardPedalPed)) * ls
        : ls * 2.2;

    const y = this.resolveSharedLevel({
      columns: marked.map((nl) => ({ left: nl.x, right: nl.x })),
      category: 'pedal',
      side: 'below',
      idealY: staffLayout.y + ls * PEDAL_IDEAL_SPACES - signHeight / 2,
      height: signHeight,
      padding: ls * PEDAL_CLEARANCE_SPACES,
      // A row of pedal marks is read straight across, so it clears the whole system.
      clear: 'staff',
      staffLeft,
      staffRight,
      extraEngines: aboveEngines,
    });
    const centreY = y + signHeight / 2;

    /** Claim only the ink of a sign centred on `x`, so the next one is not pushed off the line. */
    const claimSign = (x: number) =>
      this.stackEngine?.registerOccupancy(x - ls * 2, x + ls * 2, y, y + signHeight, 'pedal');

    /*
     * Where the last lettered sign on the row ends. Changes on consecutive chords come faster
     * than a `Ped.` is wide, and each was centred on its own note: `Ped.` printed over `Ped.`,
     * and over the star before it (`23`, the Pathétique). A sign that would reach back into the
     * one before it moves right until a third of a space stands between them.
     */
    const halves = this.pedalSignHalves();
    let signsEnd = -Infinity;

    for (let i = 0; i < marked.length; i++) {
      const current = marked[i];
      const pedal = current.noteSet.pedal!;
      const base = current.noteSet.color || this.defaultColor;
      const isText = (pedal.style || 'text') === 'text';
      // A lettered pedal's signs are coloured by the pedal each belongs to — the `Ped.` by the
      // one it begins, the release by the one it ends — since a change's `Ped.` is both.
      const color = this.markInk(
        'pedal',
        current,
        base,
        undefined,
        isText ? { role: 'press' } : {},
      );
      /** The ink of a lettered sign centred on `x`, as something a click can land on. */
      const recordSign = (x: number, at: NoteLayout, role: 'press' | 'release', arriving = false) =>
        this.recordMarking(
          'pedal',
          at,
          x - ls * 1.6,
          x + ls * 1.6,
          y,
          y + signHeight,
          undefined,
          undefined,
          arriving,
          role,
        );

      if (
        pedal.placement === 'start' ||
        pedal.placement === 'change' ||
        pedal.placement === 'half'
      ) {
        const stop = marked.find(
          (nl, idx) =>
            idx > i &&
            (nl.noteSet.pedal!.placement === 'stop' ||
              nl.noteSet.pedal!.placement === 'change' ||
              nl.noteSet.pedal!.placement === 'half'),
        );
        const isChangeAtEnd =
          stop?.noteSet.pedal!.placement === 'change' || stop?.noteSet.pedal!.placement === 'half';
        const isHalfAtEnd = stop?.noteSet.pedal!.placement === 'half';
        // Released at this bar's barline, at a later note, or — when neither — still held at
        // the end of the system, where the lettered style simply has nothing to draw yet.
        const endsThisBar = pedal.atMeasureEnd === true;
        const endX = endsThisBar ? releaseX(current, staffRight) : stop ? stop.x : staffRight;
        const hasRelease = endsThisBar || (stop !== undefined && !isChangeAtEnd);
        // The release is the note the pedal comes up on, whichever note drew it.
        const releasedAt = endsThisBar || !stop ? current : stop;
        const releaseColor = this.markInk('pedal', releasedAt, base, undefined, {
          role: 'release',
        });

        const signX = isText ? Math.max(current.x, signsEnd + ls * 0.3 + halves.sign) : current.x;
        const starX = this.drawPedalLine(
          signX,
          Math.max(endX, signX),
          centreY,
          pedal,
          isChangeAtEnd === true,
          color,
          // A change is a release and a re-depression at one point: the `Ped.` the next mark
          // draws there says so, and a `*` under it would only crowd it.
          isText && hasRelease,
          releaseColor,
          isHalfAtEnd,
        );

        claimSign(signX);
        if (isText) {
          signsEnd = starX !== undefined ? starX + halves.release : signX + halves.sign;
          if (starX !== undefined) claimSign(starX);
          recordSign(signX, current, 'press');
          if (starX !== undefined) recordSign(starX, releasedAt, 'release');
        } else {
          this.stackEngine?.registerOccupancy(current.x, endX, y, y + signHeight, 'pedal');
          this.recordMarking('pedal', current, current.x, endX, y, y + signHeight);
        }
      } else if (pedal.placement === 'stop') {
        const heldFromEarlier = marked.some(
          (nl, idx) =>
            idx < i &&
            (nl.noteSet.pedal!.placement === 'start' ||
              nl.noteSet.pedal!.placement === 'change' ||
              nl.noteSet.pedal!.placement === 'half'),
        );
        if (heldFromEarlier) continue;

        // A pedal depressed on the previous system. The bracket carries its line in from the
        // staff edge; the lettered style prints the release alone, and must not invent a `Ped.`
        // for a depression that happened on another page.
        const x = releaseX(current, current.x);

        const arrivingColor = this.markInk('pedal', current, base, undefined, {
          role: isText ? 'release' : undefined,
          arriving: true,
        });

        if (isText) {
          this.drawPedalRelease(x, centreY, arrivingColor);
          signsEnd = x + halves.release;
          claimSign(x);
          // The release of a pedal put down on an earlier system: the arriving half.
          recordSign(x, current, 'release', true);
        } else {
          this.drawPedalLine(staffLeft, x, centreY, pedal, false, arrivingColor, false);
          this.stackEngine?.registerOccupancy(staffLeft, x, y, y + signHeight, 'pedal');
          this.recordMarking(
            'pedal',
            current,
            staffLeft,
            x,
            y,
            y + signHeight,
            undefined,
            undefined,
            true,
          );
        }
      }
    }
  }

  private drawHairpin(
    startX: number,
    endX: number,
    y: number,
    type: HairpinType,
    color: string = this.defaultColor,
    niente: { atStart: boolean; atEnd: boolean } = { atStart: false, atEnd: false },
  ): void {
    const height = this.staffLineSpacing * 1.2;
    const r = this.staffLineSpacing * NIENTE_CIRCLE_RADIUS_SPACES;
    // The point of the wedge begins at the circle's far edge, so the circle stands in for it.
    const pointAtStart = niente.atStart ? startX + 2 * r : startX;
    const pointAtEnd = niente.atEnd ? endX - 2 * r : endX;

    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = this.config.markWidth;
    this.ctx.beginPath();
    if (type === 'crescendo') {
      this.ctx.moveTo(endX, y - height / 2);
      this.ctx.lineTo(pointAtStart, y);
      this.ctx.lineTo(endX, y + height / 2);
    } else {
      this.ctx.moveTo(startX, y - height / 2);
      this.ctx.lineTo(pointAtEnd, y);
      this.ctx.lineTo(startX, y + height / 2);
    }
    this.ctx.stroke();

    for (const cx of [niente.atStart ? startX + r : null, niente.atEnd ? endX - r : null]) {
      if (cx === null) continue;
      this.ctx.beginPath();
      this.ctx.arc(cx, y, r, 0, Math.PI * 2);
      this.ctx.stroke();
    }

    this.ctx.restore();
  }

  /**
   * Draws a hairpin, choosing the wedge shape or the "cresc."/"dim." + dashed-line
   * style based on hairpin.style.
   */
  private drawHairpinMark(
    startX: number,
    endX: number,
    y: number,
    hairpin: Hairpin,
    color: string = this.defaultColor,
    niente: { atStart: boolean; atEnd: boolean } = { atStart: false, atEnd: false },
    onSharedLine = this.dynamicPlacement.mode === 'between',
  ): boolean {
    // Written once however many voices the file hung it on — the same exporters that repeat a
    // dynamic per voice repeat its hairpin, and on a grand staff all the copies are placed on
    // one line between the staves. See `dynamicsOnSystem`.
    const ls = this.staffLineSpacing;
    const key = [
      'hairpin',
      hairpin.type,
      Math.round(startX / ls),
      Math.round(endX / ls),
      Math.round(y / ls),
    ].join('@');

    if (this.dynamicsOnSystem.has(key)) return false;
    this.dynamicsOnSystem.add(key);

    // One line says one thing: where the other hand is already marked the same way over the
    // same bars on the line between the staves, this is that instruction again. Granados's
    // *Valses poéticos* had the right hand's "cresc. - - -" and the left hand's wedge drawn
    // through each other; the book writes it once (the same rule the dynamics keep).
    if (onSharedLine) {
      const repeated = this.sharedLineHairpins.some(
        (h) =>
          h.type === hairpin.type &&
          Math.abs(h.y - y) < ls &&
          Math.min(h.x2, endX) - Math.max(h.x1, startX) > ls,
      );
      if (repeated) return false;
      this.sharedLineHairpins.push({ x1: startX, x2: endX, y, type: hairpin.type });
    }

    if (hairpin.style === 'text') {
      this.drawTextHairpin(startX, endX, y, hairpin.type, color);
    } else {
      this.drawHairpin(startX, endX, y, hairpin.type, color, niente);
    }
    return true;
  }

  /** Draws "cresc."/"dim." in italic text, followed by a dashed line to endX. */
  private drawTextHairpin(
    startX: number,
    endX: number,
    y: number,
    type: HairpinType,
    color: string = this.defaultColor,
  ): void {
    const ls = this.staffLineSpacing;
    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.strokeStyle = color;

    const isJazz = this.musicFont === 'Jazz';
    const fontFamily = isJazz ? '"Patrick Hand", cursive' : 'serif';
    const fontSize = ls * 1.5;
    this.ctx.font = `italic ${fontSize}px ${fontFamily}`;
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'alphabetic';

    const label = type === HairpinType.Crescendo ? 'cresc.' : 'dim.';

    // Said once. A file that writes the words "dim. sempre" and a worded diminuendo at the
    // same note printed "dim." on top of "dim." (`39`); where the staff's own words at the
    // start already say it, the dashes follow them and the hairpin's word is left out.
    const stem = label.slice(0, -1);
    const echo = this.wordsOnStaff.find(
      (w) => Math.abs(w.x - startX) < ls * 3 && w.text.trim().toLowerCase().startsWith(stem),
    );
    let dashStartX: number;

    if (echo) {
      const wordsEnd = echo.x + (this.measureTextWidth(echo.text, this.staffTextFont) || 0);
      dashStartX = Math.max(startX, wordsEnd + ls * 0.4);
    } else {
      this.ctx.fillText(label, startX, y + fontSize * 0.32);
      dashStartX = startX + this.ctx.measureText(label).width + ls * 0.4;
    }

    if (dashStartX < endX) {
      this.ctx.lineWidth = this.config.markWidth;
      this.ctx.setLineDash([ls * 0.3, ls * 0.4]);
      this.ctx.beginPath();
      this.ctx.moveTo(dashStartX, y);
      this.ctx.lineTo(endX, y);
      this.ctx.stroke();
      this.ctx.setLineDash([]);
    }

    this.ctx.restore();
  }

  /**
   * The line a hairpin is drawn on, and the space it then claims.
   *
   * It is the dynamics' own line — `p — < — f` is one instruction on one level, not three
   * marks on two (Behind Bars). That means the resolved `staffDynamicBaseline` the dynamics
   * were placed from, on whichever side of the staff they went; re-deriving a per-bar level
   * here, as this used to, meant the wedge and the letters it joins were measuring from two
   * different numbers and only agreed by accident.
   *
   * The level is taken as given rather than re-checked against the stack: the baseline has
   * already cleared this staff's notes, articulations and lyrics for the whole system, and
   * letting the wedge give way on its own is exactly what pulled it off the letters' line.
   */
  /**
   * The x-span of each hairpin, keyed by the notes it opens and closes on: from the opening note
   * to the note that stops it (or opens the next one), or to the end of the system.
   */
  private static hairpinReach(
    sortedLayouts: NoteLayout[],
    systemEnd: number,
  ): Map<NoteLayout, [number, number]> {
    const reach = new Map<NoteLayout, [number, number]>();

    sortedLayouts.forEach((nl, i) => {
      const hp = nl.noteSet.hairpin;
      if (!hp || (hp.placement !== 'start' && hp.placement !== 'startStop')) return;
      const stop =
        hp.placement === 'startStop'
          ? undefined
          : sortedLayouts
              .slice(i + 1)
              .find(
                (other) =>
                  other.x > nl.x + 0.5 &&
                  (other.noteSet.hairpin?.placement === 'stop' ||
                    other.noteSet.hairpin?.placement === 'start' ||
                    other.noteSet.hairpin?.placement === 'startStop'),
              );
      const span: [number, number] = [
        nl.x,
        stop?.x ?? (hp.placement === 'startStop' ? nl.x : systemEnd),
      ];

      reach.set(nl, span);
      if (stop)
        reach.set(stop, [
          Math.min(span[0], reach.get(stop)?.[0] ?? Infinity),
          Math.max(span[1], reach.get(stop)?.[1] ?? -Infinity),
        ]);
    });

    return reach;
  }

  /**
   * The stack engine the hairpins are placed against, where it is not the staff's own: a staff
   * whose dynamics have gone under the whole instrument places them among the lowest staff's
   * marks (CHO-C16). Everything else on the staff keeps its own engine.
   */
  private dynamicsEngine: VerticalStackEngine | undefined;

  setDynamicsEngine(engine: VerticalStackEngine | undefined): void {
    this.dynamicsEngine = engine;
  }

  /**
   * The other staves of this staff's instrument, with their stack engines: what words written
   * into the gap between them have to keep clear of (EYE-T6).
   */
  private siblingEngines: { y: number; engine: VerticalStackEngine }[] = [];

  setSiblingEngines(engines: { y: number; engine: VerticalStackEngine }[]): void {
    this.siblingEngines = engines;
  }

  private placeHairpin(
    startX: number,
    endX: number,
    placement: DynamicPlacement = this.dynamicPlacement,
  ): number {
    const ls = this.staffLineSpacing;
    let y = placement.y;
    const engine = this.dynamicsEngine ?? this.stackEngine;

    // Outside the slurs, as the letters are (`drawStaffDynamics`): the wedge took the line as
    // it stood, and Manrico's slurs arched up through his crescendos (VER-H1). Between a
    // keyboard's hands the line is a band of its own and the slurs there turn away from it.
    if (engine && placement.mode !== 'between') {
      const side = placement.mode === 'above' ? 'above' : 'below';
      const half = ls * 0.6;
      const placed = engine.getAvailableY(
        startX,
        endX,
        side === 'below' ? y - half : y + half,
        half * 2,
        side,
        // What lies inside the dynamics — notes, their marks, slurs, tuplets — and not the
        // letters on the line itself, which the wedge already stops short of.
        'tuplet',
        ls * 0.4,
      );
      y = side === 'below' ? placed + half : placed - half;

      // On the line of the letters at its ends, which were placed for this whole span — not a
      // hair inside them, wherever the wedge's own height let it sit (VER-H2).
      for (const letters of this.dynamicSpans) {
        // The wedge stops half a space and half the letters' width short of its note, so the
        // letters' near edge is within a few spaces of its end.
        const atEnd =
          (startX - letters.x2 > -ls && startX - letters.x2 < ls * 3) ||
          (letters.x1 - endX > -ls && letters.x1 - endX < ls * 3);
        if (!atEnd || Math.abs(letters.y - y) > ls * 2) continue;
        y = side === 'above' ? Math.min(y, letters.y) : Math.max(y, letters.y);
      }
    }

    // Between a keyboard's hands the line is fixed, but not through either hand's notes: where
    // they dip into the gap under the wedge, it moves the least it can, half a space at a time
    // and at most two, to where neither hand's notes are (the Moonlight Sonata's closing
    // diminuendo — EYE-H5).
    if (placement.mode === 'between' && engine) {
      const half = ls * 0.6;
      const engines = [engine, ...this.siblingEngines.map((s) => s.engine)];
      const hits = (cy: number) =>
        engines.some(
          (e) =>
            e.getAvailableY(startX, endX, cy + half, half * 2, 'above', 'note', 0) !== cy + half,
        );

      if (hits(y)) {
        for (const offset of [0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2]) {
          if (!hits(y + offset * ls)) {
            y += offset * ls;
            break;
          }
        }
      }
    }

    engine?.registerOccupancy(
      startX,
      endX,
      y - this.staffLineSpacing * 0.6,
      y + this.staffLineSpacing * 0.6,
      'dynamic',
    );

    return y;
  }

  /**
   * Whether a tuplet's number belongs outside a slur rather than under it.
   *
   * Behind Bars (tuplets, with slurs): where a slur covers the whole group the number goes on
   * the outside of the slur, at its middle — the slur's ends stay on the notes. Placed first,
   * as everything else here is, the number stood between the beam and the slur, and the slur
   * either had its ends lifted onto it, three and a half spaces off their notes, or bulged into
   * a hump to get over it (`11`, every bar of its triplets).
   *
   * Only for a group without a bracket (a beamed one): a bracket stands next to the stems and
   * the slur goes outside it. And only for a slur of the group's own voice that starts on its
   * first note and runs at least to its last. Which side the slur takes is decided when it is
   * drawn; the number, drawn after it, goes outside it only if it is on the number's side.
   */
  private tupletUnderOwnSlur(group: NoteLayout[], sortedLayouts: NoteLayout[]): boolean {
    const first = group[0];
    const last = group[group.length - 1];
    const beam = first.noteSet.beamGroup;
    if (group.length < 2 || beam === undefined) return false;
    if (group.some((nl) => nl.noteSet.beamGroup !== beam)) return false;

    return getNoteSetSlurs(first.noteSet).some((slur) => {
      if (slur.placement !== 'start') return false;
      const number = slur.number || 1;
      const stop = sortedLayouts.find(
        (nl) =>
          nl.x > first.x + 0.5 &&
          nl.voiceIndex === first.voiceIndex &&
          getNoteSetSlurs(nl.noteSet).some(
            (s) => s.placement === 'stop' && (s.number || 1) === number,
          ),
      );
      return stop !== undefined && stop.x >= last.x - 0.5;
    });
  }

  private drawTupletGroup(
    noteLayouts: NoteLayout[],
    customTuplet?: Tuplet,
    isNestedOuter: boolean = false,
  ): void {
    const first = noteLayouts[0];
    const last = noteLayouts[noteLayouts.length - 1];
    const ls = this.staffLineSpacing;
    const tuplet = customTuplet ?? first.noteSet.tuplet;
    if (!tuplet) return;

    const actual = tuplet.actual || 3;
    const normal = tuplet.normal || 2;
    const color = first.noteSet.color || this.defaultColor;
    const showNumber = tuplet.showNumber || 'actual';
    const actualDisplay = tuplet.actualDisplay || actual;
    const normalDisplay = tuplet.normalDisplay || normal;
    const displayText =
      showNumber === 'none'
        ? ''
        : showNumber === 'both'
          ? `${actualDisplay}:${normalDisplay}`
          : `${actualDisplay}`;

    // Which side the figure goes on: the stem side of its own voice.
    //
    // In polyphony that is what puts the upper voice's tuplets above the staff and the lower
    // voice's below — the stems already say which line a voice is, and they say it even when
    // the file numbers its voices the other way round, as Op. 27 does with the melody in voice
    // 1 and the accompaniment in voice 0. Reading the voice *number* instead gets that backwards.
    //
    // This is only reliable because the group is filtered to one voice before it arrives here.
    // Scanning a span that still held the other voice's notes is what put an upper voice's
    // figure below the staff.
    const allUp = noteLayouts.every((nl) => nl.stemDirection === 'up');
    const automaticDir: 'up' | 'down' = allUp ? 'up' : 'down';
    const dir: 'up' | 'down' =
      tuplet.placement === 'above' ? 'up' : tuplet.placement === 'below' ? 'down' : automaticDir;

    // Calculate stem end Y for each note
    const stemYs = noteLayouts.map((nl) =>
      nl.stemDirection === 'up' ? nl.stemTopY : nl.stemBottomY,
    );

    // The bracket follows the notes' contour rather than lying flat, the way a beam does —
    // a flat bracket over a rising figure drifts away from the notes at one end and crowds
    // them at the other. It is anchored on the outer stems, clamped to the same slant limit
    // beams use, and then pushed clear of anything it would otherwise cross.
    const outerRise = stemYs[stemYs.length - 1] - stemYs[0];
    const span = last.x - first.x;
    const MAX_TUPLET_SLANT = ls * 1.5;
    const rise =
      Math.sign(outerRise) * Math.min(Math.abs(outerRise), MAX_TUPLET_SLANT, Math.abs(span) * 0.2);

    const clearance = ls * 1.0;
    const bracketAt = (x: number) => stemYs[0] + (span === 0 ? 0 : (rise * (x - first.x)) / span);

    // Lift (or drop) the whole bracket until every stem end clears it.
    let shift = 0;

    noteLayouts.forEach((nl, i) => {
      const gap = stemYs[i] - bracketAt(nl.x);
      shift = dir === 'up' ? Math.min(shift, gap) : Math.max(shift, gap);

      // ...and clear of whatever else stands in that note's column. The bracket used to know
      // about stem ends and nothing more, so a tuplet over accents was drawn through them —
      // and being drawn inside `drawStaffConnections` it won wherever they overlapped.
      //
      // Up to the first mark that leaves the figure room under it, not past everything in the
      // column: a beamed triplet's `3` went over a `cresc.` three spaces above its beam (`11`).
      const columnExtreme = this.stackEngine?.stackFrom(
        nl.x - ls * 0.75,
        nl.x + ls * 0.75,
        dir === 'up' ? 'above' : 'below',
        stemYs[i],
        // The figure is centred a clearance out and its ink stands half a space past that.
        clearance + ls * 0.6,
        isNestedOuter ? 'tuplet' : this.obstacleCategory('tuplet'),
      ).reach;

      if (columnExtreme !== null && columnExtreme !== undefined) {
        const marksGap = columnExtreme - bracketAt(nl.x);
        shift = dir === 'up' ? Math.min(shift, marksGap) : Math.max(shift, marksGap);
      }
    });

    const bracketStartY = stemYs[0] + shift + (dir === 'up' ? -clearance : clearance);
    const bracketEndY = bracketStartY + rise;

    const firstBeamGroup = noteLayouts[0].noteSet.beamGroup;
    const hasUnifiedBeamGroup =
      firstBeamGroup !== undefined &&
      noteLayouts.every(
        (nl) => nl.noteSet.beamGroup !== undefined && nl.noteSet.beamGroup === firstBeamGroup,
      );
    const bracketPreference = tuplet.bracket || 'auto';
    // Standard notation (Behind Bars p. 203, 210): Fully beamed tuplets omit brackets, except outer nested tuplets which always show brackets.
    const shouldDrawBracket = isNestedOuter
      ? bracketPreference !== 'no'
      : bracketPreference !== 'no' && !hasUnifiedBeamGroup;
    const shouldDrawText = displayText.length > 0;

    if (!shouldDrawBracket && !shouldDrawText) {
      return;
    }

    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = this.config.markWidth;

    const font = this.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
    this.ctx.font = `italic bold ${ls * 1.2}px ${font}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    const textX = (first.x + last.x) / 2;

    if (shouldDrawBracket) {
      const endCap = dir === 'up' ? ls * 0.5 : -ls * 0.5;
      const textHalfWidth = shouldDrawText
        ? (this.ctx.measureText(displayText).width + ls * 0.8) / 2
        : 0;
      const lineGap = shouldDrawText ? Math.max(ls * 0.8, textHalfWidth) : 0;
      const leftEnd = Math.max(first.x + ls * 0.8, textX - lineGap);
      const rightStart = Math.min(last.x - ls * 0.8, textX + lineGap);

      const yAt = (x: number) =>
        bracketStartY + (span === 0 ? 0 : ((bracketEndY - bracketStartY) * (x - first.x)) / span);

      this.ctx.beginPath();
      this.ctx.moveTo(first.x, bracketStartY + endCap);
      this.ctx.lineTo(first.x, bracketStartY);
      this.ctx.lineTo(leftEnd, yAt(leftEnd));
      this.ctx.moveTo(rightStart, yAt(rightStart));
      this.ctx.lineTo(last.x, bracketEndY);
      this.ctx.lineTo(last.x, bracketEndY + endCap);
      this.ctx.stroke();
    }

    if (shouldDrawText) {
      this.ctx.fillStyle = this.defaultColor;
      // On the sloped line, not on a notional flat one.
      const textY =
        bracketStartY +
        (span === 0 ? 0 : ((bracketEndY - bracketStartY) * (textX - first.x)) / span);
      this.ctx.fillText(displayText, textX, textY);
    }
    this.ctx.restore();

    // Claim the band the bracket and its number used, so a slur over the group goes outside
    // them rather than between them and the notes.
    //
    // Without a bracket only the number is there. Claiming the bracket's whole span anyway put
    // an invisible bar over the beam at the number's height, and a slur from before the group
    // to after it had an end lifted onto it wherever the bar reached the end's column.
    const numberHeight = shouldDrawText ? ls * 1.4 : 0;

    if (shouldDrawBracket) {
      const top = Math.min(bracketStartY, bracketEndY) - (dir === 'up' ? numberHeight : 0);
      const bottom = Math.max(bracketStartY, bracketEndY) + (dir === 'up' ? 0 : numberHeight);
      this.stackEngine?.registerOccupancy(first.x, last.x, top, bottom, 'tuplet');
    } else {
      this.ctx.save();
      this.ctx.font = `italic bold ${ls * 1.2}px ${font}`;
      const halfWidth = this.ctx.measureText(displayText).width / 2 + ls * 0.15;
      this.ctx.restore();
      const textY =
        bracketStartY +
        (span === 0 ? 0 : ((bracketEndY - bracketStartY) * (textX - first.x)) / span);
      // Outward as far as the bracket's band reached, and the number's inner half too.
      const outward = dir === 'up' ? -numberHeight : numberHeight;
      const inward = dir === 'up' ? ls * 0.6 : -ls * 0.6;
      this.stackEngine?.registerOccupancy(
        textX - halfWidth,
        textX + halfWidth,
        textY + outward,
        textY + inward,
        'tuplet',
      );
    }
  }

  private drawGlissLine(
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    type: GlissandoType,
    color: string = this.defaultColor,
    text?: string,
    arrow?: boolean,
  ): void {
    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.fillStyle = color;
    this.ctx.lineWidth = this.config.markWidth;

    const x1 = startX + 10;
    const x2 = endX - 10;
    const isWavy = type === GlissandoType.Wavy;
    const hasArrow = arrow || type === GlissandoType.Arrow;
    const labelText =
      text ??
      (type === GlissandoType.StraightGliss
        ? 'gliss.'
        : type === GlissandoType.StraightPort
          ? 'port.'
          : undefined);

    if (!isWavy) {
      this.ctx.beginPath();
      this.ctx.moveTo(x1, startY);
      this.ctx.lineTo(x2, endY);
      this.ctx.stroke();
    } else {
      const dx = x2 - x1;
      const dy = endY - startY;
      const segments = Math.max(1, Math.floor(Math.abs(dx) / 5));
      this.ctx.beginPath();
      this.ctx.moveTo(x1, startY);
      for (let i = 0; i <= segments; i++) {
        const px = x1 + (dx * i) / segments;
        const py = startY + (dy * i) / segments + (i % 2 === 0 ? 3 : -3);
        this.ctx.lineTo(px, py);
      }
      this.ctx.stroke();
    }

    if (hasArrow) {
      const angle = Math.atan2(endY - startY, x2 - x1);
      const headLen = this.staffLineSpacing * 0.65;
      this.ctx.beginPath();
      this.ctx.moveTo(x2, endY);
      this.ctx.lineTo(
        x2 - headLen * Math.cos(angle - Math.PI / 6),
        endY - headLen * Math.sin(angle - Math.PI / 6),
      );
      this.ctx.moveTo(x2, endY);
      this.ctx.lineTo(
        x2 - headLen * Math.cos(angle + Math.PI / 6),
        endY - headLen * Math.sin(angle + Math.PI / 6),
      );
      this.ctx.stroke();
    }

    if (labelText) {
      const midX = (x1 + x2) / 2;
      const midY = (startY + endY) / 2;
      const angle = Math.atan2(endY - startY, Math.max(1, x2 - x1));
      const font = this.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
      this.ctx.save();
      this.ctx.translate(midX, midY);
      this.ctx.rotate(angle);
      this.ctx.font = `italic ${this.staffLineSpacing * 1.15}px ${font}`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'bottom';
      this.ctx.fillText(labelText, 0, -this.staffLineSpacing * 0.25);
      this.ctx.restore();
    }

    this.ctx.restore();
  }

  private drawArpeggio(
    x: number,
    y: number,
    noteCount: number,
    type: Arpeggio,
    color: string = this.defaultColor,
  ): void {
    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = this.config.markWidth;
    const ls = this.staffLineSpacing;
    const ax = x - ls * 1.2;
    const totalHeight = noteCount * ls;
    const startY = y - totalHeight / 2;

    if (type === Arpeggio.NonArpeggiate) {
      this.ctx.beginPath();
      this.ctx.moveTo(ax + 3, startY);
      this.ctx.lineTo(ax, startY);
      this.ctx.lineTo(ax, startY + totalHeight);
      this.ctx.lineTo(ax + 3, startY + totalHeight);
      this.ctx.stroke();
    } else {
      const segments = Math.floor(totalHeight / 4);

      this.ctx.beginPath();
      this.ctx.moveTo(ax, startY);
      for (let i = 0; i <= segments; i++) {
        const py = startY + (totalHeight * i) / segments;
        const px = ax + (i % 2 === 0 ? 2 : -2);
        this.ctx.lineTo(px, py);
      }
      this.ctx.stroke();

      // Arrow
      if (type === Arpeggio.Up || type === Arpeggio.Down) {
        this.ctx.beginPath();
        const ay = type === Arpeggio.Up ? startY : startY + totalHeight;
        const ady = type === Arpeggio.Up ? -4 : 4;
        this.ctx.moveTo(ax - 3, ay + ady);
        this.ctx.lineTo(ax, ay);
        this.ctx.lineTo(ax + 3, ay + ady);
        this.ctx.stroke();
      }
    }
    this.ctx.restore();
  }

  /**
   * The dynamic line for a staff that keeps its dynamics above — a vocal part, where the
   * space below the staff belongs to the lyrics.
   *
   * Mirrors the downward computation: clear of the highest notehead, stem or above-staff
   * articulation in the bar, with extra room when a hairpin has to fit under the mark.
   */
  /**
   * How far the beams of a bar stand beyond the notes that carry them, on one side.
   *
   * A beamed note's stem runs to the beam, not to the length `calculateNoteLayout` gave it:
   * the beam is levelled across the group and can stand well past any one stem's own end.
   * Reading `stemTopY`/`stemBottomY` alone — which is all the dynamic line ever looked at —
   * put Asturias's hairpins straight across the left hand's beams, because the beam lies
   * three and a half spaces past the notes and nothing in the layout said so.
   *
   * Three and a half spaces is the stem length the spacing pass reserves for the same reason
   * (`STEM_POSITIONS` in `StaffSystemLayout`), so the two agree.
   */
  private beamedStemReach(measureLayout: MeasureLayout, side: 'above' | 'below'): number {
    const ls = this.staffLineSpacing;
    const groups = new Map<number, number>();

    for (const nl of measureLayout.noteLayouts) {
      const group = nl.noteSet.beamGroup;
      if (group === undefined || nl.noteSet.isRest) continue;

      // Only the side the beam is actually on: an up-stem group says nothing about how far
      // the bar reaches below the staff.
      const up = nl.stemDirection === StemDirection.Up;
      if ((side === 'above') !== up) continue;

      const ys = nl.noteheadLayouts.map((nh) => nh.y);
      if (ys.length === 0) continue;

      const extreme = side === 'above' ? Math.min(...ys) : Math.max(...ys);
      const prev = groups.get(group);
      groups.set(
        group,
        prev === undefined
          ? extreme
          : side === 'above'
            ? Math.min(prev, extreme)
            : Math.max(prev, extreme),
      );
    }

    let reach = side === 'above' ? Infinity : -Infinity;

    for (const extreme of groups.values()) {
      const y =
        side === 'above' ? extreme - ls * BEAMED_STEM_SPACES : extreme + ls * BEAMED_STEM_SPACES;
      reach = side === 'above' ? Math.min(reach, y) : Math.max(reach, y);
    }

    return reach;
  }

  private aboveStaffDynamicY(measureLayout: MeasureLayout, between = false): number {
    const ls = this.staffLineSpacing;
    let minY = Infinity;
    let staffY = measureLayout.noteLayouts[0]?.y ?? 0;

    for (const nl of measureLayout.noteLayouts) {
      for (const nh of nl.noteheadLayouts) {
        if (nh.y < minY) minY = nh.y;
        if (nh.accidentalX !== undefined) {
          minY = Math.min(minY, nh.y - ls * accidentalReachSpaces(nh, 'above'));
        }
      }
      if (!nl.noteSet.isRest && nl.stemTopY < minY) minY = nl.stemTopY;
    }

    minY = Math.min(minY, this.beamedStemReach(measureLayout, 'above'));

    for (const nl of measureLayout.noteLayouts) {
      if (nl.noteheadLayouts.length > 0) {
        const refNh = nl.noteheadLayouts[0];
        staffY = refNh.y + (refNh.staffPosition * ls) / 2;
        break;
      }
    }

    // Four spaces from the middle line — two clear of the top line — or one and a half above
    // the highest thing in the bar, whichever is further out. It used to be six spaces and
    // then another one and a half, which put a vocal part's dynamics eight spaces above the
    // top line: correct in order, roughly twice the distance a printed score uses, and it
    // inflated the height of every system carrying one.
    //
    // The hairpin no longer needs an allowance of its own. It is drawn on this very line now
    // (`STK-D1`), so there is no second level below it to make room for — which is why this
    // no longer takes a `hasHairpin` at all.
    // Over the lower staff of a keyboard, two spaces from the top line to the letters' centre,
    // for the reason `calculateMeasureDynamicY` gives.
    const fromStaff = staffY - (between ? 3.0 : 4.0) * ls;
    const fromContent = Number.isFinite(minY) ? minY - ls * DYNAMIC_CLEARANCE_SPACES : fromStaff;

    return Math.min(fromStaff, fromContent) - ls * DYNAMIC_CLEARANCE_SPACES;
  }

  /**
   * The one dynamic baseline a whole staff uses in this system.
   *
   * Takes the most extreme level any of its bars requires, so a passage keeps a single level
   * instead of stepping wherever one bar happens to reach lower than its neighbours. A system
   * break resets it, which is where a printed score is also free to start again.
   */
  /**
   * The band a cross-staff beam takes out of the gap between two staves of one instrument.
   *
   * `drawBeamGroup` sets such a beam midway between the staves, which is exactly where a
   * keyboard score's dynamics go. Neither staff's own layout knows the beam is there — it
   * belongs to both — so whatever places the dynamics has to be told separately.
   *
   * `upperMiddleY` and `lowerMiddleY` are the two middle lines. The band is generous: the
   * beam's own thickness, the beams stacked under it, and the lean it is allowed.
   */
  public crossStaffBeamBand(
    upperMiddleY: number,
    lowerMiddleY: number,
    beamCount: number = 1,
  ): { top: number; bottom: number } {
    const ls = this.staffLineSpacing;
    const centre = (upperMiddleY + 2 * ls + (lowerMiddleY - 2 * ls)) / 2;
    const stack =
      this.config.beamThickness +
      (beamCount - 1) * (this.config.beamThickness + this.config.beamSpacing);
    const reach = ls * (CROSS_STAFF_MAX_SLANT_SPACES / 2 + CROSS_STAFF_BALANCE_SPACES) + stack;

    return { top: centre - reach, bottom: centre + reach };
  }

  public staffDynamicBaseline(
    staffLayout: StaffLayout,
    mode: 'below' | 'above',
    lyricsYOffset: number,
    between = false,
  ): number {
    let baseline = mode === 'below' ? -Infinity : Infinity;

    for (const measureLayout of staffLayout.measureLayouts) {
      if (measureLayout.noteLayouts.length === 0) continue;

      const y = this.calculateMeasureDynamicY(measureLayout, lyricsYOffset, mode, between);

      baseline = mode === 'below' ? Math.max(baseline, y) : Math.min(baseline, y);
    }

    if (!Number.isFinite(baseline)) {
      const ls = this.staffLineSpacing;
      return mode === 'below' ? staffLayout.y + ls * 6 : staffLayout.y - ls * 6;
    }

    return baseline;
  }

  /**
   * The dynamic baseline one measure would need on its own — folded across a staff by
   * {@link staffDynamicBaseline}. No measure uses its own value directly, or the level would
   * step bar by bar.
   */
  private calculateMeasureDynamicY(
    measureLayout: MeasureLayout,
    lyricsYOffset: number,
    mode: 'below' | 'above' = 'below',
    between = false,
  ): number {
    const ls = this.staffLineSpacing;

    if (mode === 'above') return this.aboveStaffDynamicY(measureLayout, between);

    let maxY = -Infinity;

    // 1. Consider all notes in the measure, and the accidentals hanging under them
    measureLayout.noteLayouts.forEach((nl) => {
      nl.noteheadLayouts.forEach((nh) => {
        if (nh.y > maxY) maxY = nh.y;
        if (nh.accidentalX !== undefined) {
          maxY = Math.max(maxY, nh.y + ls * accidentalReachSpaces(nh, 'below'));
        }
      });
      if (!nl.noteSet.isRest && nl.stemBottomY > maxY) maxY = nl.stemBottomY;
    });

    maxY = Math.max(maxY, this.beamedStemReach(measureLayout, 'below'));

    // 2. Consider the staff bottom line
    // Deduce actual staffY (middle line of staff) from the first notehead we find.
    let staffY = measureLayout.noteLayouts[0]?.y || 0;

    for (const nl of measureLayout.noteLayouts) {
      if (nl.noteheadLayouts.length > 0) {
        const refNh = nl.noteheadLayouts[0];
        staffY = refNh.y + (refNh.staffPosition * ls) / 2;
        break;
      } else if (nl.stemTopY !== undefined) {
        staffY = nl.stemTopY;
        break;
      }
    }

    // No extra allowance for a hairpin: it is drawn on this line now (`STK-D1`), not two
    // spaces above it, so there is no second level to leave room for.
    // Three staff spaces under the bottom line, which is where an engraved score sets a
    // dynamic that has nothing to clear. It was four, and on a grand staff that floor and the
    // matching one above the lower staff (`4.0` in `aboveStaffDynamicY`) together asked for ten
    // spaces between the middle lines — more than the twelve-space norm leaves once both hands
    // have reached into the gap, so the line had nowhere legal to go and was drawn through the
    // music instead.
    //
    // Between the two staves of a keyboard the gap's edge is the staff line itself, and the
    // floor is only what keeps the letters off it: two spaces from the line to their centre.
    // The single staff's three spaces, doubly padded, came to four under the right hand and
    // three over the left, which on L'Inverno's six-and-a-half-space gap left no band at all.
    const dynamicOffset = (between ? 3.0 : SINGLE_STAFF_DYNAMIC_FLOOR_SPACES) * ls;
    // A staff space of clear air above the letters, which is what Gould leaves. It was one and
    // a half, and with the same again added at the end each side of a grand staff's shared
    // line demanded three spaces of clearance — where the layout reserves a band of four
    // between the hands. The two could not both be satisfied, so the line fell back to
    // splitting the difference and was drawn straight through the music.
    const safetyPadding = ls * DYNAMIC_CLEARANCE_SPACES;
    let finalDynamicY = Math.max(staffY + dynamicOffset, maxY + safetyPadding);

    // 2.5 Consider below-staff articulations so dynamics do not collide with them.
    for (const nl of measureLayout.noteLayouts) {
      const firstNote = nl.noteSet.notes[0];
      if (!firstNote || firstNote.isRest) continue;

      const articulations = firstNote.articulations || [];
      let belowCount = 0;

      articulations.forEach((art) => {
        const isAlwaysAbove =
          art === Articulation.Fermata ||
          art === Articulation.Caesura ||
          art === Articulation.BreathMark ||
          art === Articulation.Marcato ||
          art === Articulation.Stopped ||
          art === Articulation.Open ||
          art === Articulation.SnapPizzicato;

        if (!isAlwaysAbove && nl.stemDirection === 'up') {
          belowCount += 1;
        }
      });

      if (belowCount > 0) {
        const lowestArticulationY = nl.stemBottomY + (ls + (belowCount - 1) * ls * 1.2);
        const articulationBottom = lowestArticulationY + ls * 0.8;

        if (articulationBottom + safetyPadding > finalDynamicY) {
          finalDynamicY = articulationBottom + safetyPadding;
        }
      }
    }
    maxY = finalDynamicY;

    // 3. Consider lyrics if they exist
    let maxLyricsLines = 0;
    measureLayout.noteLayouts.forEach((nl) => {
      if (nl.noteSet.allLyrics.length > maxLyricsLines) {
        maxLyricsLines = nl.noteSet.allLyrics.length;
      }
    });

    if (maxLyricsLines > 0) {
      const lyricsTopY = staffY + ls * lyricsYOffset;
      const lyricsBottomY = lyricsTopY + maxLyricsLines * (ls * 1.5);
      if (lyricsBottomY > maxY) maxY = lyricsBottomY;
    }

    // 4. Final dynamic Y starts at maxY + some padding
    return maxY + ls * DYNAMIC_CLEARANCE_SPACES;
  }

  /** True for the brackets that sit above the staff rather than below it. */
  private static ottavaIsAbove(type: OttavaType): boolean {
    return (
      type === OttavaType.OttavaAlta ||
      type === OttavaType.QuindicesimaAlta ||
      type === OttavaType.VigesimaSecondaAlta
    );
  }

  /**
   * The line an ottava bracket runs along, and the space it then claims.
   *
   * Taken from what is under it, not from a fixed offset. `staffLayout.y − 6 spaces` clears
   * a passage that sits near the staff and nothing else: an 8va three ledger lines up — which
   * is the only kind anyone writes — had its numeral and dashed line drawn straight through
   * the noteheads.
   *
   * The whole bracket takes one level, so it is asked for the clearance its entire span needs
   * rather than a level per note: a bracket that sagged toward the notes under it and rose
   * again would be worse than one that is simply too high.
   */
  private placeOttava(startX: number, endX: number, staffY: number, type: OttavaType): number {
    const ls = this.staffLineSpacing;
    const above = NoteRenderer.ottavaIsAbove(type);
    const height = ls * 1.5;
    const ideal = above ? staffY - ls * 4 : staffY + ls * 4;

    let edge = ideal;

    if (this.stackEngine) {
      edge = this.stackEngine.getTopmostY(
        startX,
        endX,
        ideal,
        height,
        above ? 'above' : 'below',
        this.obstacleCategory('ottava'),
        ls * 0.8,
      );
    }

    // `getTopmostY` returns the near edge; the numeral is drawn centred on its baseline.
    const y = above ? edge - height / 2 : edge + height / 2;
    this.stackEngine?.registerOccupancy(startX, endX, y - height / 2, y + height / 2, 'ottava');

    return y;
  }

  /**
   * A line over or under a passage, carrying whatever words were written on it.
   *
   * Everything about its look is the writer's: solid, dashed or dotted; hooks turned in at the
   * ends or no hooks at all; above the staff or below. The words sit at the left end and the
   * line starts clear of them, the way an ottava's `8va` does — a line that ran under its own
   * text would read as a strikethrough.
   */
  private drawBracketLine(
    startX: number,
    endX: number,
    y: number,
    line: BracketLine,
    color: string,
  ): void {
    const ls = this.staffLineSpacing;
    const below = line.placementSide === 'below';

    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = this.config.markWidth;

    let lineStart = startX;

    if (line.text) {
      const font = this.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
      this.ctx.font = `italic ${ls * 1.3}px ${font}`;
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(line.text, startX, y);
      lineStart = startX + this.ctx.measureText(line.text).width + ls * 0.4;
    }

    if (lineStart < endX) {
      this.ctx.beginPath();
      this.ctx.setLineDash(
        line.lineType === 'dashed'
          ? [ls * 0.6, ls * 0.45]
          : line.lineType === 'dotted'
            ? [this.config.markWidth, ls * 0.35]
            : [],
      );
      this.ctx.moveTo(lineStart, y);
      this.ctx.lineTo(endX, y);
      this.ctx.stroke();

      // The hooks turn toward the music, so a bracket above the staff reaches down into it and
      // one below reaches up. `lineEnd: 'none'` is the plain line an instruction is carried on.
      const hook = line.lineEnd ?? 'down';

      if (hook !== 'none') {
        const reach = (hook === 'down' ? 1 : -1) * ls * (below ? -1 : 1);

        this.ctx.setLineDash([]);
        this.ctx.beginPath();
        this.ctx.moveTo(lineStart, y);
        this.ctx.lineTo(lineStart, y + reach);
        this.ctx.moveTo(endX, y);
        this.ctx.lineTo(endX, y + reach);
        this.ctx.stroke();
      }
    }

    this.ctx.restore();
  }

  private drawOttavaLine(
    startX: number,
    endX: number,
    y: number,
    type: OttavaType,
    color: string = this.defaultColor,
    /** False where the line runs on into the next system: the hook says the shift ends. */
    closed: boolean = true,
  ): void {
    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = this.config.markWidth;

    const font = this.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
    this.ctx.font = `italic bold ${this.staffLineSpacing * 1.5}px ${font}`;
    this.ctx.textBaseline = 'middle';

    // Draw text
    this.ctx.fillText(type, startX, y);
    const textWidth = this.ctx.measureText(type).width;

    // Draw dashed line
    this.ctx.beginPath();
    this.ctx.setLineDash([5, 5]);
    this.ctx.moveTo(startX + textWidth + 5, y);
    this.ctx.lineTo(endX, y);
    if (closed) this.ctx.lineTo(endX, y + (type.includes('va') || type.includes('ma') ? 10 : -10));
    this.ctx.stroke();

    this.ctx.restore();
  }

  /**
   * Ledger lines for one notehead.
   *
   * `x` is the *notehead's* x, not the note group's: a head displaced across the stem by a
   * second has to carry its own lines, or it floats beside them. The line is also symmetrical
   * about the head — it used to be trimmed on the left when the note had an accidental, which
   * is backwards, since it is the accidental that clears the ledger line.
   */
  /**
   * The first ledger position for a staff, in half spaces from the middle line — two beyond
   * the outermost staff line. Five lines gives the familiar 6.
   */
  private static firstLedgerPosition(lineCount: number): number {
    return lineCount - 1 + 2;
  }

  private drawLedgerLines(
    x: number,
    staffPosition: number,
    middleY: number,
    lineCount: number = 5,
    noteheadWidth?: number,
  ): void {
    // Derived from the staff rather than assuming five lines: a one-line percussion staff and
    // a six-line tab staff both put their outermost line somewhere else, and hardcoding ±4
    // drew their ledger lines in the wrong places.
    //
    // Positions are half staff spaces from the middle line, so the outermost line sits at
    // ±(lineCount - 1) and the first ledger line is two beyond it.
    const outermost = lineCount - 1;
    const firstLedger = outermost + 2;

    if (Math.abs(staffPosition) < firstLedger - 1) return;

    const ls = this.staffLineSpacing;

    // A ledger line reaches past the notehead by a fixed amount on each side — Bravura's
    // `legerLineExtension`, 0.4 spaces — so its length is the head's width plus twice that,
    // not a constant. It was a flat 1.6 spaces, which is barely 0.2 clear of a 1.18-space
    // black head and, worse, the same length under a grace note drawn at 70%: a stub of a
    // line sticking a long way out either side of a small head.
    //
    // The positions below still step by the real staff spacing. Only the length follows the
    // notehead — a grace note sits on the same ledger lines as everything else, it is just
    // smaller on them.
    const headWidth = noteheadWidth ?? ls * 1.18;
    const ledgerWidth = headWidth + 2 * ENGRAVING_DEFAULTS.legerLineExtension * ls;
    const leftX = x - ledgerWidth / 2;
    const rightX = x + ledgerWidth / 2;

    this.ctx.save();
    this.ctx.strokeStyle = this.defaultColor;
    this.ctx.lineWidth = this.config.ledgerLineWidth;

    if (staffPosition >= firstLedger - 1) {
      for (let pos = firstLedger; pos <= staffPosition + 0.1; pos += 2) {
        const ledgerY = middleY - (pos * ls) / 2;
        this.ctx.beginPath();
        this.ctx.moveTo(leftX, ledgerY);
        this.ctx.lineTo(rightX, ledgerY);
        this.ctx.stroke();
      }
    } else if (staffPosition <= -(firstLedger - 1)) {
      for (let pos = -firstLedger; pos >= staffPosition - 0.1; pos -= 2) {
        const ledgerY = middleY - (pos * ls) / 2;
        this.ctx.beginPath();
        this.ctx.moveTo(leftX, ledgerY);
        this.ctx.lineTo(rightX, ledgerY);
        this.ctx.stroke();
      }
    }

    this.ctx.restore();
  }

  private drawPedalLine(
    x1: number,
    x2: number,
    y: number,
    pedal: Pedal,
    isChangeAtEnd: boolean,
    color: string = this.defaultColor,
    /**
     * Whether the lettered style should print its release at `x2`.
     *
     * The caller knows whether a release actually falls inside this system; this function only
     * ever saw the *depression*'s `Pedal`, whose placement is `start`, so the branch that drew
     * the release could never fire and every pedal in the score was left open.
     */
    drawRelease: boolean = false,
    /** The release sign's colour, when it is not the depression's — see `drawPedalRow`. */
    releaseColor: string = color,
    /** Whether the change at `x2` is a half-pedal (`1/2 Ped.`, Behind Bars p. 332). */
    isHalfAtEnd: boolean = false,
  ): number | undefined {
    const ls = this.staffLineSpacing;
    /** Where the lettered style's release star was centred, if it drew one. */
    let releasedAt: number | undefined;
    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.strokeStyle = color;
    // The pedal bracket is one of the marks `markWidth` covers — Bravura's
    // `pedalLineThickness`. It was carrying its own 0.15, a third weight for a line that
    // sits directly under hairpins drawn at another.
    this.ctx.lineWidth = this.config.markWidth;

    const style = pedal.style || 'text';

    if (pedal.placement === 'half' && style !== 'bracket') {
      this.ctx.save();
      this.ctx.fillStyle = color;
      const font = this.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
      this.ctx.font = `italic bold ${ls * 1.3}px ${font}`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText('½ Ped.', x1, y);
      this.ctx.restore();
    } else if (
      (pedal.placement === 'start' || pedal.placement === 'change') &&
      style !== 'bracket'
    ) {
      this.drawDynamic(x1, y, 'pedal_down', color, 0, true);
    }

    const useBracket = style === 'bracket' || style === 'mixed';

    if (useBracket) {
      // Reserve space for the Ped. sign glyph only when it's actually drawn (mixed style);
      // a pure bracket has no glyph, so the line can start right at x1.
      const pedalWidth = style === 'mixed' ? ((ls * 1.6) / 18.0) * 0.9 * (35 + 36.72 + 16) : 0;
      const startX = x1 + pedalWidth + (pedalWidth > 0 ? ls * 0.3 : 0);

      if (startX < x2) {
        this.ctx.beginPath();
        this.ctx.moveTo(startX, y);
        this.ctx.lineTo(x2, y);

        if (isChangeAtEnd) {
          // Draw the "V" shape for change (shallow half-depth notch for half-pedal, Behind Bars p. 332)
          const notchDepth = isHalfAtEnd ? ls * 0.6 : ls * 1.2;
          this.ctx.lineTo(x2 - ls * 0.4, y);
          this.ctx.lineTo(x2, y + notchDepth);
          this.ctx.lineTo(x2 + ls * 0.4, y);
        } else {
          // End hook (upwards vertical line)
          this.ctx.lineTo(x2, y - ls * 1);
        }

        // The bracket is hooked at both ends (Gould p. 187). Only the release was drawn, so
        // a pure-bracket pedal marking began with a bare line and no visible depression.
        if (style === 'bracket') {
          this.ctx.moveTo(startX, y);
          this.ctx.lineTo(startX, y - ls * 1);
        }
        this.ctx.stroke();
      }
    } else if (drawRelease) {
      // The release has to clear the `Ped.` it belongs to. A span shorter than the sign is
      // wide — a change marked on consecutive chords, which is how Fauré's organ part is
      // written — printed the star inside the word.
      const { sign, release } = this.pedalSignHalves();
      releasedAt = Math.max(x2, x1 + sign + release + ls * 0.4);
      this.drawPedalRelease(releasedAt, y, releaseColor);
    }

    this.ctx.restore();
    return releasedAt;
  }

  /** Half the advance of the lettered `Ped.` and of the release star, in pixels. */
  private pedalSignHalves(): { sign: number; release: number } {
    const ls = this.staffLineSpacing;
    return isMusicFontReady()
      ? {
          sign: (smuflAdvanceSpaces(SMUFL.keyboardPedalPed) / 2) * ls,
          release: (smuflAdvanceSpaces(SMUFL.keyboardPedalUp) / 2) * ls,
        }
      : { sign: ls * 2, release: ls };
  }

  /**
   * The release sign, centred on the pedal line like the depression it answers.
   *
   * `keyboardPedalUp` is the engraved star — a six-pointed asterisk with a ring, not the
   * typographic `*` of a text face, which is set high on the line and a third of the size.
   */
  private drawPedalRelease(x: number, y: number, color: string = this.defaultColor): void {
    const ls = this.staffLineSpacing;

    if (isMusicFontReady()) {
      drawSmuflGlyphCentred(this.ctx, SMUFL.keyboardPedalUp, x, y, ls, { color });
      return;
    }

    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    const font = this.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
    this.ctx.font = `${ls * 2.6}px ${font}`;
    this.ctx.fillText('*', x, y + ls * 0.35);
    this.ctx.restore();
  }

  public drawDynamic(
    x: number,
    staffYOrAbsoluteY: number,
    dynamic: string,
    color: string = this.defaultColor,
    yOffset: number = 0,
    isAbsoluteY: boolean = false,
  ): void {
    const ls = this.staffLineSpacing;
    this.ctx.save();

    if (dynamic === 'pedal_down' || dynamic === 'pedal' || dynamic === 'Pedal down') {
      const y = isAbsoluteY ? staffYOrAbsoluteY : staffYOrAbsoluteY + ls * 6.5 + yOffset;

      // The engraved `Ped.`, which is a piece of script lettering rather than the word set in
      // a text face — and a little over two staff spaces tall, where the hand-drawn one was one
      // and a half. Centred on the anchor by its own ink, as the hand-drawn one was by its box,
      // so the extra size grows evenly rather than reaching up into the notes.
      if (isMusicFontReady()) {
        drawSmuflGlyphCentred(this.ctx, SMUFL.keyboardPedalPed, x, y, ls, { color });
        this.ctx.restore();
        return;
      }

      const scale = (ls * 1.6) / 18.0;
      const renderScale = scale * 0.9;
      this.ctx.save();
      this.ctx.translate(x - 12 * renderScale, y - 9 * renderScale);
      this.ctx.scale(renderScale, renderScale);
      this.ctx.fillStyle = color;
      const p1 = new Path2D(PEDAL_DOWN_PATH_1);
      this.ctx.fill(p1);
      this.ctx.save();
      this.ctx.translate(36.72, 0);
      const p2 = new Path2D(PEDAL_DOWN_PATH_2);
      this.ctx.fill(p2);
      this.ctx.restore();
      this.ctx.restore();
      this.ctx.restore();
      return;
    }

    const isJazz = this.musicFont === 'Jazz';
    const y = isAbsoluteY ? staffYOrAbsoluteY : staffYOrAbsoluteY + ls * 6.5 + yOffset;

    // The engraved letters, when the music font is there to draw them with. A serif bold
    // italic `f` is a letter `f`; a forte sign is a different shape with a different weight and
    // a different slope, and it is one of the two things `ENG-W3` was left open for.
    //
    // They are set on a baseline, not centred one by one: `p` and `f` differ in height, and
    // centring each on the dynamics line would make a passage of them bob up and down. The
    // offset puts a typical marking's body on the line the old centred text sat on.
    const smufl = !isJazz && isMusicFontReady() ? dynamicToSmufl(dynamic) : undefined;

    if (smufl) {
      drawSmuflGlyph(this.ctx, smufl, x, y + ls * 0.55, ls, { align: 'center', color });
      this.ctx.restore();
      return;
    }

    const fontFamily = isJazz ? '"Patrick Hand", cursive' : 'serif';
    const fontSize = ls * 2.2;
    this.ctx.font = `bold italic ${fontSize}px ${fontFamily}`;
    this.ctx.fillStyle = color;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';

    this.ctx.fillText(dynamic, x, y);
    this.ctx.restore();
  }

  /**
   * Half the width of a syllable's drawn text. Each is set centred on its note, so this is how
   * far it reaches either side of it — which is where the gap a hyphen or an extension line
   * has to stop in begins.
   */
  private lyricHalfWidth(nl: NoteLayout, verse: number): number {
    const lyric = nl.noteSet.allLyrics[verse];
    if (!lyric) return 0;

    const fallback = this.staffLineSpacing * 2;
    return (this.measureTextWidth(NoteRenderer.lyricText(lyric), this.lyricFont) || fallback) / 2;
  }

  /**
   * What a syllable actually prints: its own text, and nothing else.
   *
   * The hyphen between two syllables is drawn by `drawHyphen`, centred in the gap between
   * them (Gould *Behind Bars* p. 446). This used to append a second one to every mid-word
   * syllable as well, so every hyphenated word printed two — "Mi- - lý" — and the appended
   * one widened the syllable, pulled it left of its note, and where syllables were close ran
   * into the next one: "L'om-" over "bre" printed as "L'omb̶re".
   */
  /**
   * Draws the Sprechstimme cross (`×`) centred on a note stem (*Behind Bars* p. 453).
   */
  private drawSprechstimmeCross(
    stemX: number,
    stemTopY: number,
    stemBottomY: number,
    actualLs: number,
    color: string,
  ): void {
    const midY = (stemTopY + stemBottomY) / 2;
    const arm = actualLs * 0.45;
    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = Math.max(1.2, actualLs * 0.14);
    this.ctx.lineCap = 'round';
    this.ctx.beginPath();
    this.ctx.moveTo(stemX - arm, midY - arm);
    this.ctx.lineTo(stemX + arm, midY + arm);
    this.ctx.moveTo(stemX - arm, midY + arm);
    this.ctx.lineTo(stemX + arm, midY - arm);
    this.ctx.stroke();
    this.ctx.restore();
  }

  private static lyricText(lyric: Lyric): string {
    return lyric.text.replace(/_/g, '‿');
  }

  private drawLyricAt(x: number, y: number, lyric: Lyric, color: string): void {
    const rendered = NoteRenderer.lyricText(lyric);
    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.font = this.lyricFont;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'top';
    this.ctx.fillText(rendered, x, y);
    if (rendered.includes('‿')) {
      const ls = this.staffLineSpacing;
      const arcW = ls * 0.85;
      const arcY = y + ls * 1.35;
      this.ctx.strokeStyle = color;
      this.ctx.lineWidth = Math.max(1, ls * 0.11);
      this.ctx.beginPath();
      this.ctx.moveTo(x - arcW / 2, arcY);
      this.ctx.quadraticCurveTo(x, arcY + ls * 0.35, x + arcW / 2, arcY);
      this.ctx.stroke();
    }
    this.ctx.restore();
  }

  private drawStaffTextAt(
    x: number,
    y: number,
    text: string,
    color: string = this.defaultColor,
  ): void {
    this.ctx.save();
    this.ctx.font = this.staffTextFont;
    this.ctx.fillStyle = color;
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'alphabetic';
    this.ctx.fillText(text, x, y);
    this.ctx.restore();
  }

  /**
   * How wide a dynamic marking is drawn.
   *
   * This is what hairpins are held clear of, so it has to measure the glyphs `drawDynamic`
   * will actually put on the page. Once the font arrived that stopped being the serif text:
   * a Bravura `ff` is not the width of a bold-italic Times `ff`, and measuring the one while
   * drawing the other left hairpins starting inside the marking or a gap short of it.
   */
  /** The horizontal ink of a dynamic drawn centred on `x`, as `drawDynamic` sets it. */
  /**
   * Where a dynamic's letters stand clear of those already drawn on its line: moved along the
   * line, away from the one it meets, by as little as leaves a third of a space between the
   * inks. Once each way at most, so two neighbours cannot push it back and forth.
   */
  private clearOfDrawnDynamics(dynamic: string, x: number, y: number): number {
    const ls = this.staffLineSpacing;
    const gap = ls * 0.35;
    const onLine = this.dynamicSpans.filter((d) => Math.abs(d.y - y) < ls);
    let moved = x;

    for (let pass = 0; pass < onLine.length; pass++) {
      const [left, right] = this.dynamicInkExtent(dynamic, moved);
      const met = onLine.find((d) => left < d.x2 + gap && right > d.x1 - gap);
      if (!met) return moved;
      moved += moved >= (met.x1 + met.x2) / 2 ? met.x2 + gap - left : met.x1 - gap - right;
    }
    return moved;
  }

  private dynamicInkExtent(dynamic: string, x: number): [number, number] {
    const ls = this.staffLineSpacing;
    const width = this.getDynamicWidth(dynamic);
    const smufl =
      this.musicFont !== 'Jazz' && isMusicFontReady() ? dynamicToSmufl(dynamic) : undefined;
    if (!smufl) return [x - width / 2, x + width / 2];

    const ink = smuflInkBox(smufl);
    if (ink.left === 0 && ink.right === 0) return [x - width / 2, x + width / 2];

    return [x - width / 2 + ink.left * ls, x - width / 2 + ink.right * ls];
  }

  /**
   * How far above and below the dynamics line `y` the letters' ink reaches, as `drawDynamic`
   * sets them: on a baseline a little under the line, so a `p` hangs further below it than an
   * `f` stands above. Without the music font, the two and a half spaces claimed for them.
   */
  private dynamicInkVertical(dynamic: string, y: number): [number, number] {
    const ls = this.staffLineSpacing;
    const smufl =
      this.musicFont !== 'Jazz' && isMusicFontReady() ? dynamicToSmufl(dynamic) : undefined;
    const ink = smufl ? smuflInkBox(smufl) : undefined;
    if (!ink || (ink.top === 0 && ink.bottom === 0)) return [y - ls * 1.25, y + ls * 1.25];

    return [y + ls * (0.55 + ink.top), y + ls * (0.55 + ink.bottom)];
  }

  private getDynamicWidth(dynamic: string): number {
    const ls = this.staffLineSpacing;

    if (dynamic === 'pedal_down' || dynamic === 'pedal' || dynamic === 'Pedal down') {
      if (isMusicFontReady()) return smuflAdvanceSpaces(SMUFL.keyboardPedalPed) * ls;

      return ((ls * 1.6) / 18.0) * 0.5 * (35 + 36.72 + 16);
    }

    const smufl =
      this.musicFont !== 'Jazz' && isMusicFontReady() ? dynamicToSmufl(dynamic) : undefined;

    if (smufl) return smuflAdvanceSpaces(smufl) * ls;

    const fontFamily = this.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
    return this.measureTextWidth(dynamic, `bold italic ${ls * 2.2}px ${fontFamily}`);
  }

  /**
   * The hyphen joining two syllables of a word, centred in the gap between them.
   *
   * `startX` and `endX` are the facing edges of the two syllables, not the notes they sit on.
   * Centring the stroke between the *notes*, as this did, put it inside the words wherever one
   * of them was wide: "d'u- na" came out as "d'u=na", the hyphen touching both. Gould (*Behind
   * Bars* p. 446) centres it in the space between the words — and where there is no space for
   * one to stand clear, no hyphen is written at all.
   */
  private drawHyphen(
    startX: number,
    endX: number,
    staffY: number,
    verseIndex: number,
    yOffset: number = 6.5,
    /** The top of the syllable's line, where it was set; see `lyricTops`. */
    lineTop?: number,
  ): void {
    const ls = this.staffLineSpacing;

    // The stroke itself is 0.4 spaces; a quarter space of clear paper either side is the least
    // that still reads as a hyphen rather than as a ligature.
    if (endX - startX < ls * 0.9) return;

    const fontHeight = ls * 1.05;
    const top = lineTop ?? staffY + ls * yOffset + verseIndex * ls * 1.5;
    const y = top + fontHeight * 0.6; // Centered vertically in lyric line
    const centerX = (startX + endX) / 2;

    this.ctx.save();
    this.ctx.strokeStyle = this.defaultColor;
    this.ctx.lineWidth = this.config.markWidth;
    this.ctx.beginPath();
    this.ctx.moveTo(centerX - ls * 0.2, y);
    this.ctx.lineTo(centerX + ls * 0.2, y);
    this.ctx.stroke();
    this.ctx.restore();
  }

  private drawLyricExtension(
    startX: number,
    endX: number,
    staffY: number,
    verseIndex: number,
    yOffset: number = 6.5,
    lineTop?: number,
  ): void {
    const ls = this.staffLineSpacing;
    const fontHeight = ls * 1.05;
    const top = lineTop ?? staffY + ls * yOffset + verseIndex * ls * 1.5;
    const y = top + fontHeight * 1.1; // Baseline/Underscore
    this.ctx.save();
    this.ctx.strokeStyle = this.defaultColor;
    this.ctx.lineWidth = this.config.markWidth;
    this.ctx.beginPath();
    // Both ends are the syllables' own edges now, so the line only needs a little air either
    // side of itself rather than a guess at half a word.
    this.ctx.moveTo(startX + ls * 0.3, y);
    this.ctx.lineTo(endX - ls * 0.3, y);
    this.ctx.stroke();
    this.ctx.restore();
  }

  private drawHarmonicCircle(x: number, y: number, color: string): void {
    const ls = this.staffLineSpacing;
    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = Math.max(1.0, ls * 0.1);
    this.ctx.beginPath();
    this.ctx.arc(x, y - ls * 0.3, ls * 0.3, 0, Math.PI * 2);
    this.ctx.stroke();
    this.ctx.restore();
  }

  private drawBend(x: number, y: number, bend: Bend, color: string): void {
    const ls = this.staffLineSpacing;
    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.fillStyle = color;
    this.ctx.lineWidth = Math.max(1.0, ls * 0.1);

    const peakX = bend.preBend ? x : x + ls * 0.5;
    const peakY = y - ls * 1.5;

    // Pre-bend rises straight up before the note is struck; normal bend curves up and right.
    this.ctx.beginPath();
    if (bend.preBend) {
      this.ctx.moveTo(x, y);
      this.ctx.lineTo(peakX, peakY);
    } else {
      this.ctx.moveTo(x - ls * 0.5, y);
      this.ctx.quadraticCurveTo(x + ls * 0.5, y, peakX, peakY);
    }
    this.ctx.stroke();

    // Upward arrowhead at peak
    this.ctx.beginPath();
    this.ctx.moveTo(peakX, peakY);
    this.ctx.lineTo(peakX - ls * 0.25, peakY + ls * 0.3);
    this.ctx.lineTo(peakX + ls * 0.25, peakY + ls * 0.3);
    this.ctx.fill();

    // Optional bend release: curve from peak back down to staff level with a downward arrowhead
    if (bend.release) {
      const relX = peakX + ls * 0.7;
      const relY = y;
      this.ctx.beginPath();
      this.ctx.moveTo(peakX, peakY);
      this.ctx.quadraticCurveTo(relX, peakY, relX, relY);
      this.ctx.stroke();

      this.ctx.beginPath();
      this.ctx.moveTo(relX, relY);
      this.ctx.lineTo(relX - ls * 0.25, relY - ls * 0.3);
      this.ctx.lineTo(relX + ls * 0.25, relY - ls * 0.3);
      this.ctx.fill();
    }

    // Text (1/4, 1/2, Full, etc.)
    const text =
      bend.alter === 0.5
        ? '1/4'
        : bend.alter === 1
          ? '1/2'
          : bend.alter === 2
            ? 'Full'
            : bend.alter.toString();
    this.ctx.font = `bold ${ls * 0.8}px sans-serif`;
    this.ctx.textAlign = 'center';
    this.ctx.fillText(text, peakX, peakY - ls * 0.3);

    this.ctx.restore();
  }

  private drawVibratoSegment(startX: number, endX: number, y: number, color: string): void {
    const ls = this.staffLineSpacing;
    const amp = ls * 0.15;
    const wavelength = ls * 0.5;

    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = Math.max(1.0, ls * 0.12);
    this.ctx.beginPath();
    this.ctx.moveTo(startX, y);
    for (let x = startX; x <= endX; x += 2) {
      const curY = y + Math.sin(((x - startX) / wavelength) * Math.PI * 2) * amp;
      this.ctx.lineTo(x, curY);
    }
    this.ctx.stroke();
    this.ctx.restore();
  }
}

/** Which open slur a continuation belongs to: same staff, same slur number. */
/** Every slur on a note set, whether it carries the `slurs` array or a single `slur`. */
function getNoteSetSlurs(noteSet: { slurs?: Slur[]; slur?: Slur }): Slur[] {
  const sls = noteSet.slurs;
  const raw = noteSet.slur;
  if (Array.isArray(sls) && sls.length > 0) return sls;
  if (raw) return [raw];
  return [];
}

/** A slur whose two notes stand on different staves of one part, in one system. */
interface CrossStaffSlur {
  start: NoteLayout;
  startStaff: StaffLayout;
  stop: NoteLayout;
  stopStaff: StaffLayout;
  number: number;
}

/** A rest the file hides, or one printed once for every voice by the voice that keeps it. */
function isUndrawnRest(noteLayout: NoteLayout): boolean {
  return (
    noteLayout.noteSet.isRest &&
    (!!noteLayout.noteSet.notes[0]?.noteheadDisplay?.hidden ||
      noteLayout.restSharedWithVoice !== undefined)
  );
}

function openSlurKey(staffLayout: StaffLayout, slurNumber: number): string {
  return `${staffLayout.partIndex}:${staffLayout.staffIndex}:${slurNumber}`;
}
