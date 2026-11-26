import { PreMeasure, Score, Staff, isSymbolicTimeSignature } from '../models';
import {
  Accidental,
  Articulation,
  Clef,
  Duration,
  KeySignature,
  OttavaType,
  TimeSignature,
  sameKeySignature,
} from '../models/types';
import { LayoutConfig } from './LayoutConfig';
import {
  BRACKET_LINE_HEIGHT_SPACES,
  BRACKET_LINE_PAD_SPACES,
  CHORD_SYMBOL_ROW_SPACES,
  PEDAL_CLEARANCE_SPACES,
  PEDAL_IDEAL_SPACES,
  PEDAL_SIGN_SPACES,
  STAFF_TEXT_HEIGHT_SPACES,
  STAFF_TEXT_IDEAL_SPACES,
  courtesyContextAt,
  courtesySignatureGap,
  getClefWidth,
  getKeySignatureWidth,
  keySignatureAt,
  timeSignatureDrawnWidth,
} from './LayoutUtils';
import {
  MEASURE_LEADING_PADDING,
  MeasureSpacingData,
  SpacingSegment,
  calculateMeasureHeader,
  collectSpacingSegments,
  distributeSpacing,
  leadingAccidentalSpaces,
  mergeSpacingSegments,
  printsSomething,
  resolveColumnBarDuration,
  spacingWeight,
} from './MeasureLayout';
import {
  NoteLayout,
  calculateNoteLayout,
  fileRestStaffPosition,
  headStaffPosition,
  singleStemTremoloExtraSpaces,
} from './NoteLayout';
import {
  NOTE_NAME_GAP_SPACES,
  NOTE_NAME_LINE_SPACES,
  NOTE_NAME_ROW_SPACES,
  noteNameLines,
} from './NoteNameLabels';
import { calculatePreMeasureLayout } from './PreMeasureLayout';
import { StaffLayout, calculateStaffLayout } from './StaffLayout';

/**
 * Layout for a staff system (one horizontal row of staves).
 */
export interface StaffSystemLayout {
  y: number; // Top Y position
  height: number; // Total height including all staves
  staffLayouts: StaffLayout[];
  measureStartIndex: number;
  measuresInSystem: number;
  legroom?: number;
  headroom?: number;
  /** How far a tempo marking stands beyond `headroom`, which reserves its baseline only. */
  overhang?: number;
  /** Per-column top reserve above the top staff's top line across horizontal bins (`SKY-1`). */
  topSkyline?: number[];
  /** Per-column bottom reserve below the bottom staff's bottom line across horizontal bins (`SKY-1`). */
  bottomSkyline?: number[];
}

/**
 * Calculate staff system layout
 */
/**
 * Air between the music of one staff and the next, in staff spaces, and the closest their
 * middle lines may ever come.
 *
 * The floor matters where two staves are both empty in the same bar: without it a grand staff
 * of whole rests would close up to nothing. Six and a half spaces of clear paper between the
 * staves is what an engraved piano part uses when nothing intrudes — the reference engravings
 * of all five scores measured here hold it — and it has to stay clearly under the distance
 * between one system and the next, or a reader groups the staves wrongly.
 */
const STAFF_GAP_AIR = 1.5;
const MIN_STAFF_GAP = 6.5;

/**
 * The same floor in a full score, where staves are set closer than a keyboard's two hands.
 *
 * Forty-four staves at six and a half spaces apart need a page half again as tall as the
 * Nutcracker's own, so the staff came down to 2.4 px to fit one system. The file's engraver fit
 * it at 2.9 px with about 5.8 spaces between staves, and orchestral scores are commonly set
 * closer still. Only the floor moves: where two staves' music reaches toward each other they
 * still stand as far apart as it needs, and a new instrument family keeps `partMargin`.
 */
const MIN_STAFF_GAP_FULL_SCORE = 5;

/**
 * How finely a bar is read when measuring how close two staves may come.
 *
 * The two staves of a system share one map from onset to x, so the notes at a given onset sit
 * at the same place on both — and an eighth-note's worth of the bar is a narrow enough column
 * that two notes inside it really are above one another. Reading a whole bar at a time, as
 * this did, held the staves apart by the lowest note of the upper staff against the highest of
 * the lower *anywhere in the bar*, even at opposite ends of it: on K545, where the right hand
 * dips at the start of a bar and the Alberti bass climbs at the end, that was four spaces of
 * air that nothing was ever set in.
 *
 * A sixteenth is as fine as it is safe to go. Two notes a sixteenth apart stand about two
 * staff spaces apart at the spacing a crotchet is given, which is wider than a notehead; at a
 * thirty-second they are 1.4 apart, which is not, and columns that narrow would start
 * reporting clearance where the ink actually touches.
 */
const SLICE_QUARTERS = 0.25;

/**
 * Where a staff's first verse stands when nothing hangs under the staff: the top of the words five
 * spaces under the middle line, three under the bottom one.
 */
const LYRICS_DEFAULT_SPACES = 5;

/** The air the words keep under the lowest ink over them, and under the lowest head, in positions. */
const LYRIC_INK_AIR = 2;
const LYRIC_HEAD_AIR = 3;

/** How far an ottava's line and figure reach beyond the notes under it, in positions. */
const OTTAVA_POSITIONS = 5;

/** How far a tuplet's bracket and number reach beyond the stems they stand on, in positions. */
const TUPLET_POSITIONS = 5;

/** How far either side of a column a slur over it is looked for, in slices (a crotchet). */
const CURVE_REACH_SLICES = 4;

/** How much of a bar, from its start, the marks over the top staff stand over, in quarters. */
const MARK_SPAN_QUARTERS = 2;

/** A stem's own length, in positions — three and a half staff spaces. */
const STEM_POSITIONS = 7;

/** The steepest a beam is drawn, whatever the interval it spans: a space and a half. */
const MAX_BEAM_SLANT_POSITIONS = 3;

/**
 * Where a beam sits over (or under) each note of its group, in positions.
 *
 * A beam is a straight line, not a shelf at the height of the group's outermost note: over a
 * run that climbs an octave it starts low and ends high, and charging every note in the group
 * with the peak reserved the whole width of the group for something only its last note
 * reaches. That cost Fur Elise a system a page.
 *
 * But the line is not the one through the two stem ends either. A beam's slant is capped at a
 * space and a half however far the music climbs (Gould p. 17), so a run that rises an octave
 * is beamed almost flat — and to clear its last note the whole beam has to sit high. Taking
 * the uncapped line reserved nothing at the near end, and `marcato` was set through the left
 * hand's beams on K545.
 *
 * So: the line through the first stem end at the steepest slant a beam is allowed, lifted
 * until it clears every note in the group, which is how a beam is placed.
 */
function beamLine(heads: number[], direction: 1 | -1): number[] {
  const ends = heads.map((p) => p + direction * STEM_POSITIONS);
  const last = ends.length - 1;
  if (last <= 0) return ends;

  const rise = ends[last] - ends[0];
  const capped = Math.sign(rise) * Math.min(Math.abs(rise), MAX_BEAM_SLANT_POSITIONS);
  const line = ends.map((_end, i) => ends[0] + (capped / last) * i);
  let lift = 0;

  for (let i = 0; i <= last; i += 1) {
    lift = Math.max(lift, direction * (ends[i] - line[i]));
  }

  return line.map((y) => y + direction * lift);
}

/**
 * The clear band a dynamic asks for between the two staves of a grand staff, in positions.
 *
 * It is set there rather than under the upper staff — see `dynamicPlacementFor` — so what it
 * needs is room between the two hands, not legroom below one of them. Its glyph takes 3.2
 * positions and wants a staff space of clear air either side of it — `DYNAMIC_CLEARANCE_SPACES`,
 * which the renderer applies twice on each side. Reserve less than the renderer asks for and it
 * cannot place the line clear of both hands, so it splits the difference and draws it through
 * them; that was Op. 13's `fp` printed on a notehead.
 */
const DYNAMIC_BAND_POSITIONS = 8.4;

/**
 * How far each hand's dynamic steps off the shared line when the two hands are marked
 * differently at the same moment, in staff spaces — `f` in the right against `p` in the left.
 *
 * The renderer sets the two a level apart (`dynamicPlacementFor`), so the band between the
 * staves has to hold both: twice this more than the one line. Reserving only the one line put
 * L'Inverno's left-hand `p` on the whole note it marks.
 *
 * The two levels, twice this apart, have to hold the letters themselves: Bravura's `f` reaches
 * 1.78 spaces over its baseline and 0.61 under, 2.39 in all. At 1.1 an `f` over an `mf` touched
 * it (Haydn's minuet, the *Pathétique*); this leaves an eighth of a space.
 */
export const DYNAMIC_SPLIT_SPACES = 1.25;

/**
 * The closest a dynamic hung under a single staff comes to its middle line, in staff spaces,
 * before the air the renderer adds (`DYNAMIC_CLEARANCE_SPACES`): with it, the letters' centre
 * stands two and a half spaces under the bottom line where nothing hangs lower. It was four, and
 * in a string score each part's `pp` stood nearer the staff below than its own. A hairpin is
 * drawn on the same line, so it asks for no more.
 */
export const SINGLE_STAFF_DYNAMIC_FLOOR_SPACES = 3.5;

/**
 * The least distance between two staves' middle lines that keeps their music apart.
 *
 * Measured bar by bar rather than across the whole system. A staff's `legroom` is the deepest
 * its music reaches *anywhere* in the system and its neighbour's `headroom` the highest, so
 * stacking one under the other forces every bar apart by the worst pair — even when the low
 * note is in the first bar and the high one in the last. On the opening of Op. 27 that came to
 * seventeen staff spaces between the middle lines where an engraved edition uses twelve, and
 * it cost the page a system.
 *
 * Bar granularity is coarser than the note-by-note outline an engraver works to, so it errs
 * the safe way: two bars that each keep to themselves are never pushed together.
 */
/**
 * The key a courtesy key signature cancels: the one in force at the end of the system.
 *
 * The courtesy announces the signature the next system opens with, and has to be that
 * signature. Drawn without the key it replaces, it left out the naturals the real one prints —
 * a lone sharp at the end of a line, then three naturals and a sharp at the start of the next.
 */
export function courtesyCancelKey(
  staff: Staff,
  lastMeasureIdx: number,
  fallback: KeySignature | undefined,
): KeySignature | number {
  return keySignatureAt(staff.measures, lastMeasureIdx, fallback) ?? 0;
}

/** How many staves make a full score, where empty staves are hidden unless asked otherwise. */
export const FULL_SCORE_STAVES = 12;

/** What each system-level mark above the top staff takes when stacked, in staff positions. */
const SYSTEM_TEXT_BAND = 5;
const VOLTA_BAND = 5;
const TEMPO_BAND = 8;

/**
 * How far a tempo marking reaches over the middle line when nothing lifts it, in positions: the
 * six spaces its baseline stands at (`aboveStaffMarkYOffset`) and the marking's own height above
 * that. The headroom keeps only the baseline (eleven), so the glyph stands four and a half spaces
 * outside its system's own reserve — harmless over a plain gap, drawn on the system above's
 * pedal row where that reaches down (EYE-T7).
 */
const TEMPO_REACH = 12 + TEMPO_BAND;
const REHEARSAL_BAND = 6;
const ROADMAP_BAND = 7;
const BAR_NUMBER_BAND = 3;
const STACK_BASE_AIR = 2;

/** How far a slur or tuplet number arches over the note it starts from, in positions. */
const CURVE_POSITIONS = 5;

/** Where `drawArticulationsAndOrnaments` sets the marks on a note, and how far they reach. */
function marksOnNote(
  note:
    | { articulations?: Articulation[]; ornament?: string; placement?: { aboveBelow?: string } }
    | undefined,
  stem: 'up' | 'down',
  polyphonic: boolean,
  outerVoice: boolean,
): { above: number; below: number; clearsStaff: boolean; belowClearsStaff: boolean } {
  let above = 0;
  let below = 0;
  let clearsStaff = false;
  let belowClearsStaff = false;
  if (!note) return { above, below, clearsStaff, belowClearsStaff };

  const forced = note.placement?.aboveBelow;

  // The side a mark that has one goes to: the file's, or the stem side of an outer voice among
  // several, or the notehead side.
  const side = (): 'above' | 'below' => {
    if (forced === 'above' || forced === 'below') return forced;
    if (polyphonic && outerVoice) return stem === 'up' ? 'above' : 'below';
    if (polyphonic) return stem === 'up' ? 'below' : 'above';
    return stem === 'up' ? 'below' : 'above';
  };

  for (const art of note.articulations ?? []) {
    // A space for a dot or a wedge; a fermata is bigger and always over the staff.
    const alwaysAbove =
      art === Articulation.Fermata ||
      art === Articulation.Caesura ||
      art === Articulation.BreathMark ||
      art === Articulation.Marcato ||
      art === Articulation.Stopped ||
      art === Articulation.Open ||
      art === Articulation.SnapPizzicato;
    const reach = art === Articulation.Fermata ? 3 : 2;

    if (alwaysAbove || side() === 'above') {
      above += reach;
      if (art === Articulation.Fermata) clearsStaff = true;
    } else {
      below += reach;
    }
  }

  // An ornament clears the staff; over the note unless the file or the lower voice says under.
  if (note.ornament && !note.ornament.startsWith('tremolo')) {
    const under =
      forced === 'below' || (polyphonic && outerVoice && stem === 'down' && forced !== 'above');

    if (under) {
      below += 3.4;
      belowClearsStaff = true;
    } else {
      above += 3.4;
      clearsStaff = true;
    }
  }

  return { above, below, clearsStaff, belowClearsStaff };
}

function requiredMiddleDistance(
  upper: {
    measureInkBottom: number[][];
    measureGapNeed: number[][];
    measureDynamics?: (string | undefined)[][];
    measureHairpins?: (string | undefined)[][];
    measureMarked?: boolean[][];
    legroom: number;
    lyricsBelow?: boolean;
    /** Per bar, how deep the line of words under the staff reaches, where the bar has words. */
    measureLyricRow?: (number | undefined)[];
    /** How deep the row of pedal marks under the staff reaches, in positions, where it has one. */
    pedalRowBottom?: number;
  },
  lower: {
    measureInkTop: number[][];
    measureGapNeed: number[][];
    measureDynamics?: (string | undefined)[][];
    measureHairpins?: (string | undefined)[][];
    headroom: number;
    measureCurveTop?: (number | undefined)[];
    measureCurveSlices?: number[][];
    measureFixedCurveSlices?: number[][];
    measureTrueTop?: number[][];
    /** The line of chord symbols over the staff, in positions — one level across the system. */
    chordRowTop?: number;
  },
  staffLineSpacing: number,
  separateParts = false,
): number {
  const bars = Math.min(upper.measureInkBottom.length, lower.measureInkTop.length);
  if (bars === 0) return upper.legroom + lower.headroom + staffLineSpacing * STAFF_GAP_AIR;

  const air = STAFF_GAP_AIR * 2;
  let widest = 0;

  for (let i = 0; i < bars; i++) {
    const below = [...upper.measureInkBottom[i]];
    // The words are set on one line under the staff, and the hyphens and extenders between the
    // syllables run along it: every column of a bar with words is that deep, not only those with a
    // syllable. *Agnus Dei*'s alto `p` was set on the soprano's hyphen in "Cre - do" (EYE-L8).
    const lyricRow = upper.measureLyricRow?.[i];

    if (lyricRow !== undefined) {
      for (let k = 0; k < Math.max(below.length, lower.measureInkTop[i]?.length ?? 0, 1); k += 1) {
        below[k] = Math.min(below[k] ?? -4, lyricRow);
      }
    }

    // The pedal row too, which runs under the whole system: counted in the legroom only, the
    // Pathétique's slur over the next staff's notes was drawn through its `Ped.` signs.
    const pedalRow = upper.pedalRowBottom;

    if (pedalRow !== undefined) {
      for (let k = 0; k < Math.max(below.length, lower.measureInkTop[i]?.length ?? 0, 1); k += 1) {
        below[k] = Math.min(below[k] ?? -4, pedalRow);
      }
    }

    // Under lyrics, the slurs and tuplet numbers over the staff below are part of what has to
    // clear them.
    const curveTop = lower.measureCurveTop?.[i];
    // What hangs under the upper staff there — a dynamic or a hairpin — comes down onto the
    // slurs of the one below just as lyrics do. Brahms's Hungarian Dance had the first
    // violins' `sf` set on the seconds' slur.
    const marked = upper.measureMarked?.[i] ?? [];
    // The slurs near a column, a beat either side: a slur is drawn between its notes, and a
    // mark between two of them is under the arch that joins them. Not the bar's highest, which
    // is taken over every note in it and set the staves apart for a slur somewhere else.
    const curves = lower.measureCurveSlices?.[i] ?? [];
    const fixedCurves = lower.measureFixedCurveSlices?.[i] ?? [];

    const curveNear = (k: number, source: number[] = curves): number | undefined => {
      let top: number | undefined;

      for (let j = Math.max(0, k - CURVE_REACH_SLICES); j <= k + CURVE_REACH_SLICES; j += 1) {
        if (source[j] !== undefined) top = Math.max(top ?? -Infinity, source[j]);
      }
      return top;
    };

    // Every column, not `map`: the slices are sparse, and a column with no note of its own in
    // the lower staff still has the slur over it.
    const above =
      curveTop === undefined && !upper.lyricsBelow
        ? [...lower.measureInkTop[i]]
        : Array.from(
            { length: Math.max(lower.measureInkTop[i].length, below.length, marked.length) },
            (_, k) => {
              const top = lower.measureInkTop[i][k];

              // Under words, the stems as they are drawn: the layout's own guess at a single
              // note's stem sends it down, and a left hand's up-stem reached into the syllables
              // over it in Fauré's *Libera me*.
              if (upper.lyricsBelow) {
                return Math.max(top ?? 4, curveTop ?? 4, lower.measureTrueTop?.[i]?.[k] ?? 4);
              }

              // Not where the mark is set *between* two staves of one instrument: that has a band
              // of its own, and the slurs there turn outward, away from it.
              const hangs = marked[k] && !upper.measureGapNeed[i]?.[k];
              // Between two instruments the slurs over the lower one count wherever they are:
              // nothing turns them aside, and a baritone sax's slur over its grace notes was drawn
              // up through the bass trombone's beam. A keyboard's slurs facing the other hand turn
              // outward instead (`clearOfSharedDynamics`), and keep the gap they always had —
              // except when the lower staff carries multiple voices or an explicit upward slur,
              // where the upper voice's slur must stay above its stems (`q123` bar 3 — QUE-4).
              const near = hangs || separateParts ? curveNear(k) : curveNear(k, fixedCurves);
              return near === undefined ? top : Math.max(top ?? 4, near);
            },
          );
    // Chord symbols stand on one line across the whole staff (`drawChordSymbolLevel`), so every
    // column carries them, whether or not it has a chord of its own: the bass's words in *The
    // Lord's Prayer* were set on the piano's symbols, which no column of the gap had counted.
    const row = lower.chordRowTop;

    if (row !== undefined) {
      for (let k = 0; k < Math.max(below.length, above.length, 1); k += 1) {
        above[k] = Math.max(above[k] ?? 4, row);
      }
    }

    const slices = Math.max(below.length, above.length);

    for (let k = 0; k < slices; k += 1) {
      // Between separate instruments, marks hanging under the upper staff need clear air
      // above the lower staff's top line and elements (Gould p. 102).
      const hangs =
        (marked[k] || upper.measureDynamics?.[i]?.[k] !== undefined) &&
        !upper.measureGapNeed[i]?.[k];
      const colAir = separateParts ? (hangs ? 5 : 4) : air;
      // A slice with nothing in it reaches only as far as the staff's own outer line, and
      // what is set between the staves in that column asks for a band of its own.
      const band = Math.max(
        colAir,
        upper.measureGapNeed[i]?.[k] ?? 0,
        lower.measureGapNeed[i]?.[k] ?? 0,
      );

      widest = Math.max(widest, -(below[k] ?? -4) + (above[k] ?? 4) + band);
    }
  }

  // A staff position is half a staff space.
  let reqDist = (widest / 2) * staffLineSpacing;

  // On a grand staff, shared dynamics/hairpins are placed on a single horizontal baseline
  // across the system (ScoreRenderer.ts dynamicPlacementFor). Slices alone only measure
  // vertical gap beat-by-beat; when upper staff notes reach down on one beat and lower staff
  // notes reach up on another, the flat dynamic line requires room clear of both extremes.
  const hasBetweenDynamics =
    upper.measureGapNeed.some((bar) => bar.some((band) => band >= DYNAMIC_BAND_POSITIONS)) ||
    lower.measureGapNeed.some((bar) => bar.some((band) => band >= DYNAMIC_BAND_POSITIONS));

  // Hands marked differently at the same moment each take a level of their own.
  // Opposite hairpins opening together count too: a crescendo in one hand against a
  // diminuendo in the other cannot share a line, and drawn on one they cross (CHO-C10).
  const disagree = (a?: (string | undefined)[][], b?: (string | undefined)[][]) =>
    (a ?? []).some((bar, i) =>
      bar.some((mark, k) => {
        const other = b?.[i]?.[k];
        return mark !== undefined && other !== undefined && mark !== other;
      }),
    );
  const handsDisagree =
    disagree(upper.measureDynamics, lower.measureDynamics) ||
    disagree(upper.measureHairpins, lower.measureHairpins);

  if (hasBetweenDynamics) {
    const dynamicGapDist =
      upper.legroom +
      lower.headroom +
      (DYNAMIC_BAND_POSITIONS / 2 + (handsDisagree ? 2 * DYNAMIC_SPLIT_SPACES : 0)) *
        staffLineSpacing;
    reqDist = Math.max(reqDist, dynamicGapDist);
  }

  return reqDist;
}

/**
 * The reach of a single sharp beside its note, in spaces (clearance and Bravura's advance): what
 * the padding after a barline, or after a system's signatures, is already set for.
 */
const ONE_ACCIDENTAL_SPACES = 1.3;

export function calculateStaffSystemLayout(
  score: Score,
  x: number,
  y: number,
  width: number,
  measureStartIndex: number,
  measuresPerLine: number,
  keySignature: KeySignature,
  timeSignature: TimeSignature,
  currentClefs: Clef[],
  config: LayoutConfig,
  measureNumberStartIndex: number = 1,
  visiblePartIndices?: number[],
  currentStaffDistances?: Map<number, number>,
): StaffSystemLayout {
  const { staffMargin } = config;
  const staffLayouts: StaffLayout[] = [];

  // Each staff keeps its index among the staves ScoreLayout lays out, which is how its cursors
  // (`currentClefs`, `currentStaffDistances`) are indexed. Hiding empty staves below removes
  // staves from this list, so a staff's position in it is not that index: reading the cursors by
  // position gave every staff under a hidden one the clef of the staff above it (VER-C1).
  let allStaves = score
    .getAllStaves()
    .filter((s) => (visiblePartIndices ? visiblePartIndices.includes(s.partIndex) : true))
    .map((s, i) => ({ ...s, globalIndex: i }));

  if (config.scoreType === 'chordChart') {
    allStaves = allStaves.slice(0, 1);
  }

  // Hide empty staves, as a printed orchestral score does. Three rules keep it
  // from making the score unreadable:
  //  - the first system always shows every staff, so the reader learns the
  //    instrumentation before anything starts disappearing;
  //  - a part is judged as a whole, so the left hand of a piano does not vanish
  //    while the right hand plays;
  //  - at least one staff always survives, or the system would have nothing to
  const isFirstSystemOfMovement =
    measureStartIndex === 0 ||
    !!score.measureMetadata[measureStartIndex]?.movementNumber ||
    !!score.measureMetadata[measureStartIndex]?.movementTitle;

  const isFullScore = allStaves.length >= FULL_SCORE_STAVES;
  // Unset means automatic: a full score hides them, anything smaller keeps them (FIV-E1).
  const hideEmptyStaves = config.hideEmptyStaves ?? isFullScore;

  if (hideEmptyStaves && !isFirstSystemOfMovement) {
    const systemEnd = measureStartIndex + measuresPerLine;

    const partHasContent = new Map<number, boolean>();

    for (const s of allStaves) {
      if (partHasContent.get(s.partIndex)) continue;

      const sounds = s.staff.measures
        .slice(measureStartIndex, systemEnd)
        .some((measure) => measure?.voices.some((voice) => voice.some((ns) => !ns.isRest)));

      partHasContent.set(s.partIndex, partHasContent.get(s.partIndex) || sounds);
    }

    const kept = allStaves.filter((s) => partHasContent.get(s.partIndex));
    if (kept.length > 0) allStaves = kept;
  }

  // Helper to calculate vertical extents (headroom/legroom) for a staff
  const calculateExtents = (
    staff: Staff,
    startingClef: Clef,
    isTopStaff: boolean,
    inGrandStaff: boolean,
    /** This staff carries its instrument's row of pedal marks — see `pedalledParts`. */
    carriesPedalRow: boolean,
    /** The lowest staff of its instrument: what is written under it is outside the part. */
    isLowestOfPart: boolean,
    /** Per measure in this system, whether this instrument has an active pedal mark or span. */
    measureHasPedal?: boolean[],
  ) => {
    const staffLineCount = staff.lineCount ?? 5;
    // The staff's own unit, so a staff engraved smaller claims correspondingly less of the
    // system's height. Every extent below is measured in staff positions, which are the same
    // numbers whatever the size — only what a position is worth in pixels changes.
    const ls = config.staffLineSpacing * (staff.sizeScale ?? 1);
    const actualMeasuresInSystem = Math.min(
      measuresPerLine,
      staff.measures.length - measureStartIndex,
    );
    const measures = staff.measures.slice(
      measureStartIndex,
      measureStartIndex + actualMeasuresInSystem,
    );

    let maxPos = 4; // Top line of standard 5-line staff
    let minPos = -4; // Bottom line

    /**
     * How far down each measure's own music reaches, stem directions included.
     *
     * The second pass stacks lyrics and dynamics under the music, and used to re-derive this
     * as `lowest notehead - 7` — a whole stem's length below every note, whichever way its
     * stem actually points. On a piano right hand, where the low notes of a chord carry an
     * up-stem, that reserved three and a half empty staff spaces under every system.
     */
    const measureInkBottom: number[][] = [];
    const measureInkTop: number[][] = [];
    /**
     * How high a slur or tuplet number over each bar may reach, in positions — or nothing where
     * the bar has none. Both are placed at draw time, long after the staves are, so the gap under
     * a singer's lyrics never counted them: Debussy's piano slurs arched up through
     * "viè- re em-". Only read where the staff above carries lyrics (`FIV-L3`).
     */
    const measureCurveTop: (number | undefined)[] = [];
    /** Slurs still open from an earlier bar of this system. */
    let openSlurs = 0;
    /** Whether the slurs open over the note being read arch over the staff rather than under. */
    let slurOver = false;
    /** A syllable's extension line is running on from an earlier note of voice 1. */
    let lyricExtending = false;
    let barCurveTop: number | undefined;
    let barHasCurve = false;
    /** A clear band each column needs between this staff and its neighbour, in positions. */
    const measureGapNeed: number[][] = [];
    let slicesBottom: number[] = [];
    let slicesTop: number[] = [];
    /** Which slices of the bar carry a dynamic, a hairpin or a lyric. */
    let slicesMarked: boolean[] = [];
    const markedSlices: boolean[][] = [];
    /** The dynamic each slice of the bar is marked with, to tell whether the hands agree. */
    let slicesDynamic: (string | undefined)[] = [];
    /** The kind of hairpin each slice of the bar opens, to tell whether the hands agree. */
    let slicesHairpin: (string | undefined)[] = [];
    /** How high the notes and stems of each slice really reach, as drawn. */
    let slicesTrueTop: number[] = [];
    const measureTrueTop: number[][] = [];
    const measureDynamics: (string | undefined)[][] = [];
    const measureHairpins: (string | undefined)[][] = [];
    /** How high the slurs and tuplet numbers over each slice reach, where there are any. */
    let slicesCurve: number[] = [];
    const measureCurveSlices: number[][] = [];
    /** Slurs over each slice that cannot flip downward on a grand staff (polyphonic upper voice or explicit direction='up'). */
    let slicesFixedCurve: number[] = [];
    const measureFixedCurveSlices: number[][] = [];
    /** Which slice of the bar the notes being read belong to. */
    let slice = 0;
    /** The lowest the notes, stems and accidentals really reach, in positions: the lyric line. */
    let trueInkBottom = -4;
    /** Whether an ottava under the staff — 8vb, 15mb — is running over the note being read. */
    let ottavaBelowOpen = false;
    /** Whether an ottava over the staff — 8va, 15ma — is running over the note being read. */
    let ottavaAboveOpen = false;

    const lower = (pos: number) => {
      minPos = Math.min(minPos, pos);
      slicesBottom[slice] = Math.min(slicesBottom[slice] ?? -4, pos);
    };

    const raise = (pos: number) => {
      maxPos = Math.max(maxPos, pos);
      slicesTop[slice] = Math.max(slicesTop[slice] ?? 4, pos);
    };

    let notesMaxPos = -4; // Track highest notehead
    let notesMinPos = 4; // Track lowest notehead
    let currentActiveClef = startingClef;

    // Note names printed beside the notes (`noteNamePlacement`), in positions: how far the
    // highest block above and the lowest block below reach. Each sits where `drawNoteNamesBeside`
    // puts it — off the staff, and past the note's stem, ledger lines and marks on that side.
    const nameSide =
      config.scoreType !== 'chordChart' &&
      (config.noteNamePlacement === 'above' || config.noteNamePlacement === 'below')
        ? config.noteNamePlacement
        : undefined;
    let namesMaxPos = 4;
    let namesMinPos = -4;
    /** How far the marks above this staff that stack outside the names reach, in positions. */
    let marksMaxPos = 4;
    /** How high a tempo marking alone over this staff reaches, in positions. */
    let tempoTopPos = 0;
    /** How high a slur over this staff reaches, in positions. */
    let slurTopPos = 0;

    const mark = (pos: number) => {
      maxPos = Math.max(maxPos, pos);
      marksMaxPos = Math.max(marksMaxPos, pos);
    };

    // First pass: collect note ranges and fixed system-level elements
    for (let i = 0; i < measures.length; i++) {
      const measure = measures[i];
      // The clef the bar before ended in, which may have changed between its notes.
      if (i > 0) currentActiveClef = measures[i - 1].closingClef ?? currentActiveClef;
      if (measure.clef) currentActiveClef = measure.clef;
      slicesBottom = [];
      slicesTop = [];
      slicesMarked = [];
      slicesDynamic = [];
      slicesHairpin = [];
      slicesTrueTop = [];
      slicesCurve = [];
      slicesFixedCurve = [];
      barCurveTop = undefined;
      barHasCurve = openSlurs > 0;

      if (isTopStaff) {
        if (score.measureMetadata[measureStartIndex + i]?.volta) mark(8);
        if (score.measureMetadata[measureStartIndex + i]?.tempo) mark(11);
        if (score.measureMetadata[measureStartIndex + i]?.rehearsalMark) mark(16);
        if (
          (score.measureMetadata[measureStartIndex + i]?.roadmapDirections || []) &&
          (score.measureMetadata[measureStartIndex + i]?.roadmapDirections || []).length > 0
        )
          mark(Math.max(16, notesMaxPos + 10));
        if (score.measureMetadata[measureStartIndex + i]?.systemText) {
          const sysTextCount = Array.from(
            { length: actualMeasuresInSystem },
            (_, idx) => score.measureMetadata[measureStartIndex + idx]?.systemText,
          ).filter(Boolean).length;
          mark(15 + (sysTextCount - 1) * 8);
        }

        // Where several of these share a bar they are drawn stacked — words nearest the staff,
        // then the ending bracket, then the tempo (STK-Y1) — so the reserve is their sum, not
        // the tallest of them. Taking the tallest, Chopin's `a tempo` / `2.` / `♩ = 79` over
        // one bar reached two spaces past it and into the pedal row of the system above.
        const md = score.measureMetadata[measureStartIndex + i];
        const hasRoadmap = (md?.roadmapDirections ?? []).length > 0;
        const bands = [
          md?.systemText ? SYSTEM_TEXT_BAND : 0,
          md?.volta ? VOLTA_BAND : 0,
          md?.tempo ? TEMPO_BAND : 0,
          md?.rehearsalMark ? REHEARSAL_BAND : 0,
          hasRoadmap ? ROADMAP_BAND : 0,
        ].filter((band) => band > 0);

        if (bands.length > 1) {
          const barNumber = i === 0 ? BAR_NUMBER_BAND : 0;
          mark(4 + STACK_BASE_AIR + barNumber + bands.reduce((a, b) => a + b, 0));
        }

        const systemBlock = score.measureMetadata[measureStartIndex + i]?.systemBlock;

        if (systemBlock) {
          // Boxed, possibly multi-line — reserve extra headroom per line beyond the first.
          const lineCount = systemBlock.split('\n').length;
          // The block is drawn above any tempo marking on this system (default score
          // tempo on the very first system, or a per-measure override), so reserve
          // additional stacked headroom when one will also be shown.
          const hasTempoHere =
            !!score.measureMetadata[measureStartIndex + i]?.tempo ||
            (measureStartIndex + i === 0 &&
              !score.measureMetadata[0]?.tempo &&
              !config.hideScoreTempo);
          mark(15 + (hasTempoHere ? 9 : 0) + (lineCount - 1) * 3);
        }
      }

      // How far a beamed stem actually reaches.
      //
      // A stem was taken as seven positions from its own notehead, which is what an unbeamed
      // one is. Beamed stems all run to the same beam, so a group rising out of the staff
      // carries its first notes' stems up with it — the Alberti bass of K545 beams four
      // thirty-seconds from below the staff to a beam above it, and none of that was reserved.
      // The beam sits at least at the outermost note of the group, so that is what each stem
      // in it is charged with.
      const groupHeads = new Map<number, { top: number[]; bottom: number[] }>();

      for (const voice of measure.voices) {
        let groupOnset = 0;

        for (const ns of voice) {
          // Each in the clef in force at it: a group after a change between notes measured in
          // the bar's opening clef was reserved an octave and more from where it stands.
          const groupClef = measure.clefAt(groupOnset, currentActiveClef) ?? currentActiveClef;
          groupOnset += ns.getDurationValue();
          const pitched = ns.notes.filter((n) => n.beamGroup !== undefined && n.pitch);
          if (pitched.length === 0) continue;

          const group = pitched[0].beamGroup!;
          const heads = pitched.map((n) => headStaffPosition(n.pitch!, groupClef, staffLineCount));
          const seen = groupHeads.get(group) ?? { top: [], bottom: [] };

          // One entry per chord: they share a stem, so only its outer note reaches the beam.
          seen.top.push(Math.max(...heads));
          seen.bottom.push(Math.min(...heads));
          groupHeads.set(group, seen);
        }
      }

      const beamIndex = new Map<(typeof measure.voices)[number][number], number>();
      const seenSoFar = new Map<number, number>();

      for (const voice of measure.voices) {
        for (const ns of voice) {
          const group = ns.notes.find((n) => n.beamGroup !== undefined && n.pitch)?.beamGroup;
          if (group === undefined) continue;

          const next = seenSoFar.get(group) ?? 0;
          beamIndex.set(ns, next);
          seenSoFar.set(group, next + 1);
        }
      }

      const groupBeam = new Map<number, { up: number[]; down: number[] }>();

      for (const [group, heads] of groupHeads) {
        groupBeam.set(group, {
          up: beamLine(heads.top, 1),
          down: beamLine(heads.bottom, -1),
        });
      }

      /**
       * How the stems of this bar point where the staff carries more than one voice.
       *
       * The same rule `calculateMeasureLayout` lays them out by: the upper half of the voices
       * take up-stems and the lower half down-stems. Reading the direction from pitch alone —
       * a note above the middle line has its stem down — is only true of a single voice, so
       * under a second voice every up-stem went unreserved and the staff above could be set
       * into it. On a hymn that is the last verse of lyrics written through the tenor's stems.
       */
      const activeVoiceCount = measure.voices.filter((v) => v.some(printsSomething)).length;

      for (const [voiceIdx, voice] of measure.voices.entries()) {
        const voiceStem =
          activeVoiceCount > 1 ? (voiceIdx < activeVoiceCount / 2 ? 'up' : 'down') : undefined;
        let onset = 0;

        for (const ns of voice) {
          slice = Math.floor(onset / SLICE_QUARTERS);
          // In the clef in force at this note, which a change between notes may have moved.
          const nsClef = measure.clefAt(onset, currentActiveClef) ?? currentActiveClef;
          onset += ns.getDurationValue();

          if (ns.dynamic || ns.hairpin || ns.allLyrics.length > 0) slicesMarked[slice] = true;

          // A held syllable's extension line runs under the notes after it, to the next word
          // or rest, so their columns carry the words' line too (VER-L1).
          if (voiceIdx === 0) {
            if (ns.allLyrics.some((l) => l?.text?.trim())) {
              lyricExtending = ns.allLyrics.some((l) => l?.isExtension);
            } else if (ns.isRest) {
              lyricExtending = false;
            } else if (lyricExtending) {
              slicesMarked[slice] = true;
            }
          }
          if (ns.dynamic) slicesDynamic[slice] = ns.dynamic;
          if (ns.hairpin?.placement === 'start' || ns.hairpin?.placement === 'startStop') {
            slicesHairpin[slice] = ns.hairpin.type;
          }

          if (ns.isRest) {
            for (const n of ns.notes) {
              // A rest the file hides is drawn nowhere and reserves nothing.
              if (n.noteheadDisplay?.hidden) continue;
              // Where the file placed it, or else where a pitched rest sits.
              const p = fileRestStaffPosition(n, nsClef) ?? n.pitch?.getStaffPosition(nsClef);
              if (p === undefined) continue;
              notesMaxPos = Math.max(notesMaxPos, p);
              notesMinPos = Math.min(notesMinPos, p);
              raise(p + 2.0);
              lower(p - 2.0);
            }
          } else {
            const positions: number[] = [];

            for (const n of ns.notes) {
              if (!n.pitch) continue;
              positions.push(headStaffPosition(n.pitch, nsClef, staffLineCount));
            }

            if (positions.length > 0) {
              const minP = Math.min(...positions);
              const maxP = Math.max(...positions);
              notesMaxPos = Math.max(notesMaxPos, maxP);
              notesMinPos = Math.min(notesMinPos, minP);

              const forcedStem = ns.notes.find((n) => n.stemDirection)?.stemDirection;

              const beamGroup = ns.notes.find((n) => n.beamGroup !== undefined)?.beamGroup;
              const beam = beamGroup !== undefined ? groupBeam.get(beamGroup) : undefined;
              const atBeam = beam ? beamIndex.get(ns) : undefined;
              const stemTop =
                beam && atBeam !== undefined
                  ? Math.max(maxP, beam.up[atBeam] - STEM_POSITIONS)
                  : maxP;
              const stemBottom =
                beam && atBeam !== undefined
                  ? Math.min(minP, beam.down[atBeam] + STEM_POSITIONS)
                  : minP;

              // The stem the note is drawn with: its beam group's direction where it is beamed,
              // else the direction of the note furthest from the middle line, as `NoteLayout`
              // has it. Everything below reserves room for that stem. This used to be read from
              // `Math.abs(minP) > Math.abs(maxP)`, which calls every single note a tie and so
              // stems it down: it reserved a down-stem under a low note whose stem points up,
              // nothing over it, and a stem for a semibreve.
              const drawnGroup = ns.notes.find((n) => n.beamGroup !== undefined)?.beamGroup;
              const drawnHeads = drawnGroup !== undefined ? groupHeads.get(drawnGroup) : undefined;
              const [reachDown, reachUp] = drawnHeads
                ? [-Math.min(...drawnHeads.bottom), Math.max(...drawnHeads.top)]
                : [-minP, maxP];
              // A grace note's stem is up in a single voice whatever its pitch (Gould p. 126).
              const graceUp = ns.notes[0]?.isGrace ? 'up' : undefined;
              const drawnDir =
                forcedStem ?? voiceStem ?? graceUp ?? (reachDown > reachUp ? 'up' : 'down');
              const stemmed = ns.duration !== 'whole';
              const flagExtraPositions =
                ns.duration === Duration.ThirtySecond
                  ? 1.0
                  : ns.duration === Duration.SixtyFourth
                    ? 3.0
                    : ns.duration === Duration.OneHundredTwentyEighth
                      ? 5.0
                      : ns.duration === Duration.TwoHundredFiftySixth
                        ? 7.0
                        : 0;
              const tremoloExtraPositions =
                singleStemTremoloExtraSpaces(ns.duration, ns.notes[0]?.ornament) * 2;
              const stemLenPositions = 7.0 + flagExtraPositions + tremoloExtraPositions;
              // The far end of the stem's ink, or the notehead where there is no stem.
              const upReach = stemmed ? stemTop + stemLenPositions : maxP + 1;
              const downReach = stemmed ? stemBottom - stemLenPositions : minP - 1;
              trueInkBottom = Math.min(
                trueInkBottom,
                drawnDir === 'down' && ns.duration !== 'whole'
                  ? stemBottom - stemLenPositions
                  : minP - 1,
              );

              // An 8vb's line and figure run under the notes it covers, and the words go under
              // those: the carol's "ce - lla" was set on the dashes of its 8vb.
              const ottava = ns.ottava;
              const bassa =
                ottava?.type === OttavaType.OttavaBassa ||
                ottava?.type === OttavaType.QuindicesimaBassa ||
                ottava?.type === OttavaType.VigesimaSecondaBassa;
              if (bassa && ottava?.placement === 'start') ottavaBelowOpen = true;
              if (ottavaBelowOpen || (bassa && ottava?.placement === 'startStop')) {
                const under =
                  Math.min(-4, drawnDir === 'down' ? stemBottom - 7.0 : minP) - OTTAVA_POSITIONS;
                lower(under);
                trueInkBottom = Math.min(trueInkBottom, under);
              }

              // An 8va's over them, which nothing reserved: the marks over the top staff are
              // lifted clear of its line, and Chopin's `♩ = 225` over one was set in the pedal row
              // of the system above (CHO-C15).
              const alta =
                ottava?.type === OttavaType.OttavaAlta ||
                ottava?.type === OttavaType.QuindicesimaAlta ||
                ottava?.type === OttavaType.VigesimaSecondaAlta;
              if (alta && ottava?.placement === 'start') ottavaAboveOpen = true;
              // Over one chord alone (`startStop`) it stands over that chord too (Asturias).
              const altaHere = alta && ottava?.placement === 'startStop';

              if (ottavaAboveOpen || altaHere) {
                raise(Math.max(4, drawnDir === 'up' ? stemTop + 7.0 : maxP) + OTTAVA_POSITIONS);
              }
              if (ottava?.placement === 'stop') {
                ottavaBelowOpen = false;
                ottavaAboveOpen = false;
              }
              // And over it, for the words of the staff above.
              slicesTrueTop[slice] = Math.max(
                slicesTrueTop[slice] ?? 4,
                drawnDir === 'up' && ns.duration !== 'whole' ? stemTop + 7.0 : maxP + 1,
              );

              // A notehead's ink reaches a position past its centre.
              if (drawnDir === 'up') {
                raise(upReach);
                lower(minP - 1);
                if (minP < -10) lower(minP - 3.0);
              } else {
                raise(maxP + 1);
                lower(downReach);
                if (maxP > 10) raise(maxP + 3.0);
              }

              // A tuplet's bracket and number on the stem side, beyond the stem: under the staff
              // for a group whose stems go down. Only the side over the notes was reserved (with
              // the slurs), so Debussy's oboe triplet under its staff took its `p` down onto the
              // cor anglais's top line.
              if (ns.tuplet && drawnDir === 'down') lower(downReach - TUPLET_POSITIONS);
              // And over the staff for one whose stems go up: unreserved, the Prelude in E minor's
              // triplet figures over the right hand's beams met the pedal row of the system above
              // (EYE-S6).
              if (ns.tuplet && drawnDir === 'up') raise(upReach + TUPLET_POSITIONS);

              // The accidentals, which reach past their heads: a flat almost two spaces over its
              // note and half a space under, a sharp or a natural a space and a half each way.
              // Uncounted, `La puerta del vino` set the `mp` between the hands on a natural
              // hanging under the right hand's lowest note.
              let accidentalTop = -Infinity;
              let accidentalBottom = Infinity;

              for (const n of ns.notes) {
                if (!n.accidental || !n.pitch) continue;
                const p = headStaffPosition(n.pitch, nsClef, staffLineCount);
                const flat =
                  n.accidental === Accidental.Flat ||
                  n.accidental === Accidental.DoubleFlat ||
                  n.accidental === Accidental.TripleFlat;
                raise(p + (flat ? 4 : 3));
                lower(p - (flat ? 1 : 3));
                trueInkBottom = Math.min(trueInkBottom, p - (flat ? 1 : 3));
                accidentalTop = Math.max(accidentalTop, p + (flat ? 4 : 3));
                accidentalBottom = Math.min(accidentalBottom, p - (flat ? 1 : 3));
              }

              // The marks on the note, on the side `drawArticulationsAndOrnaments` sets them.
              // They were not measured at all, so the staff above was set onto them: Handel's
              // continuo had the violas' `f` on its first staccato.
              const marks = marksOnNote(
                ns.notes[0],
                drawnDir,
                activeVoiceCount > 1,
                voiceIdx === 0 || voiceIdx === activeVoiceCount - 1,
              );
              // The renderer stacks the marks clear of everything in the column, the accidentals
              // too: a timpani's accent over its flat stood two spaces clear of the staff, where
              // one from the notehead was kept (La puerta del vino).
              const noteTop = Math.max(drawnDir === 'up' ? upReach : maxP, accidentalTop - 1);
              const noteBottom = Math.min(
                drawnDir === 'up' ? minP : downReach,
                accidentalBottom + 1,
              );
              if (marks.above > 0)
                raise(Math.max(noteTop + 1, marks.clearsStaff ? 5 : 0) + marks.above);
              if (marks.below > 0) {
                lower(Math.min(noteBottom - 1, marks.belowClearsStaff ? -5 : 0) - marks.below);
                trueInkBottom = Math.min(
                  trueInkBottom,
                  Math.min(minP - 1, marks.belowClearsStaff ? -5 : 0) - marks.below,
                );
              }

              // Under a slur or a tuplet's number: one already open, or one that begins or
              // ends on this note.
              const underCurve = openSlurs > 0 || (ns.slurs?.length ?? 0) > 0 || !!ns.tuplet;

              const slurAlreadyOpen = openSlurs > 0;

              // Where a slur or tuplet number over this note would begin to arch.
              for (const slur of ns.slurs ?? []) {
                barHasCurve = true;
                if (slur.placement === 'start') openSlurs += 1;
              }

              if (ns.tuplet) barHasCurve = true;

              // Nested slurs stack outward, and a tuplet's number sits under them.
              const curveBase = drawnDir === 'up' ? upReach : maxP + 1;
              const layers =
                CURVE_POSITIONS * Math.max(1, openSlurs) + (ns.tuplet ? CURVE_POSITIONS : 0);
              barCurveTop = Math.max(barCurveTop ?? -Infinity, curveBase + layers);
              // A slur under the notes (their stems up) is drawn after the words are set, so
              // the verse's line has to have allowed for it already: under the Requiem's
              // syllables the slurs were drawn through them.
              // And in the column, for what is stacked under it: Verdi's `fp` was set on the
              // slur under the Brindisi's up-stemmed notes, which nothing there had reserved.
              if (underCurve && drawnDir === 'up') {
                const curveBottom =
                  minP - 1 - marks.below - CURVE_POSITIONS * Math.max(1, openSlurs);
                trueInkBottom = Math.min(trueInkBottom, curveBottom);
                lower(curveBottom);
              }

              // Only where it will be drawn over the staff: a slur on the notehead side, under
              // up-stems unless an upper voice takes it to its stem side, and a tuplet's number on
              // the stem side. Counted over every note, the piano's slurs under its up-stemmed
              // chords in Fauré's *Élégie* set the viola a page further away.
              const upperVoice = activeVoiceCount > 1 && voiceIdx === 0;

              // A lower voice's slur sharing the staff goes the way of its stems (Gould p. 118),
              // under them, where the words are: a hymn's alto slur was drawn through "skies;".
              if (
                underCurve &&
                !ns.tuplet &&
                activeVoiceCount > 1 &&
                !upperVoice &&
                drawnDir === 'down'
              ) {
                const curveBottom = downReach - CURVE_POSITIONS * Math.max(1, openSlurs);
                trueInkBottom = Math.min(trueInkBottom, curveBottom);
                lower(curveBottom);
              }

              const ownSideOver = drawnDir === 'down' || upperVoice;
              // A slur takes its side from every stem it covers, and once they are mixed it goes
              // over (`NoteRenderer.slurDirection`). A grace note does not choose it: its stem is
              // up whatever the slur does, and read from that alone the slur over a pair of
              // graces among stem-down quavers was taken to pass under them (Hungarian Dance).
              const isGrace = !!ns.notes[0]?.isGrace;

              if (underCurve && !isGrace) {
                slurOver = slurAlreadyOpen ? slurOver || ownSideOver : ownSideOver;
              }

              const slurSideOver = isGrace && slurAlreadyOpen ? slurOver : ownSideOver;
              const curveOver =
                (underCurve && !ns.tuplet && slurSideOver) || (!!ns.tuplet && drawnDir === 'up');

              if (curveOver) {
                slicesCurve[slice] = Math.max(slicesCurve[slice] ?? -Infinity, curveBase + layers);
                if (underCurve && !ns.tuplet && upperVoice) {
                  slicesFixedCurve[slice] = Math.max(
                    slicesFixedCurve[slice] ?? -Infinity,
                    curveBase + layers,
                  );
                }

                // A slur's arch alone, for the overhang: a tuplet's number is in the headroom.
                if (underCurve && !ns.tuplet) {
                  slurTopPos = Math.max(
                    slurTopPos,
                    curveBase + CURVE_POSITIONS * Math.max(1, openSlurs),
                  );
                }
              }

              for (const slur of ns.slurs ?? []) {
                if (slur.placement === 'stop') openSlurs = Math.max(0, openSlurs - 1);
              }
              if (openSlurs === 0) slurOver = false;

              // Fingerings
              const firstNote = ns.notes[0];

              if (firstNote && firstNote.fingering) {
                raise(maxP + 7.0 + 3.0);
                lower(minP - 7.0 - 3.0);
              }

              const nameCount = nameSide
                ? noteNameLines(ns, nsClef, config.noteNameStyle ?? 'alphabetical').length
                : 0;

              if (nameCount > 0) {
                const block = 2 * (NOTE_NAME_GAP_SPACES + nameCount * NOTE_NAME_LINE_SPACES);
                // An articulation on the same side is stacked between the note and its name.
                const marks = firstNote?.articulations.length ? 2 : 0;

                if (nameSide === 'above') {
                  const inkTop = drawnDir === 'up' ? upReach : maxP + 1;
                  const top = Math.max(4 + 2 * NOTE_NAME_ROW_SPACES, inkTop + marks) + block;
                  raise(top);
                  namesMaxPos = Math.max(namesMaxPos, top);
                } else {
                  const inkBottom = drawnDir === 'down' ? downReach : minP - 1;
                  const bottom = Math.min(-4 - 2 * NOTE_NAME_ROW_SPACES, inkBottom - marks) - block;
                  lower(bottom);
                  namesMinPos = Math.min(namesMinPos, bottom);
                }
              }
            }
          }
          if (ns.chord) {
            mark(ns.fretboardDiagram ? 19 : 9);
          } else if (ns.fretboardDiagram) {
            mark(18);
          }
          // The row of instructions beside this staff, reserved where `drawStaffTexts` puts
          // it — on whichever side the file wrote it.
          if (ns.staffText) {
            const band = (STAFF_TEXT_IDEAL_SPACES + STAFF_TEXT_HEIGHT_SPACES) * 2;
            // `drawStaffTexts` sets words below the staff with their *top* at the ideal distance
            // plus their height, so they reach a whole text height further than words above it
            // do. Reserving the same band both ways left a *sine Ped.* a space and a half deeper
            // than the legroom, and the pedal row stacked under it ran into the next system.
            // Measured from what the column's notes already reach, as the words are placed.
            if (ns.staffTextPlacement === 'below') {
              // Between the hands the words share the dynamics' line instead, and keep the
              // reserve they always had.
              const belowCount = measures.reduce(
                (acc, m) =>
                  acc +
                  m.voices.reduce(
                    (vacc, v) =>
                      vacc +
                      v.filter((ns) => ns.staffText && ns.staffTextPlacement === 'below').length,
                    0,
                  ),
                0,
              );
              const extraRows = Math.max(0, belowCount - 1);
              lower(
                isLowestOfPart
                  ? Math.min(-4, slicesBottom[slice] ?? -4) -
                      band -
                      extraRows * band -
                      STAFF_TEXT_HEIGHT_SPACES * 2
                  : -4 - band - extraRows * band,
              );
            } else raise(Math.max(4, slicesTop[slice] ?? 4) + band);
          }
          // A line carrying the writer's words — `cresc. - - -`, `sul pont.` — as
          // `NoteRenderer` places it: clear of this column's ink by `BRACKET_LINE_PAD`, one
          // text height deep. With nothing reserved, the trio sonata's `cresc.` under one staff
          // was set on the next staff's top line, its words among that staff's notes.
          if (ns.bracketLine?.placement === 'start') {
            const band = (BRACKET_LINE_PAD_SPACES + BRACKET_LINE_HEIGHT_SPACES) * 2;
            if (ns.bracketLine.placementSide === 'below') {
              lower(Math.min(-4, slicesBottom[slice] ?? -4) - band);
            } else raise(Math.max(4, slicesTop[slice] ?? 4) + band);
          }
        }
      }
      if (measure.ossiaVoices && measure.ossiaVoices.length > 0) {
        // An ossia staff (Behind Bars pp. 556–559) sits above the parent staff at 0.75x scale
        // (middle line at y - 6.5 * ls, plus its own 4 half-spaces and stems/ledger lines).
        raise(18);
        const span = Math.max(slicesTop.length, 4);

        for (let k = 0; k < span; k++) {
          slicesTop[k] = Math.max(slicesTop[k] ?? 4, 18);
        }
      }
      if (measure.divisiVoices && measure.divisiVoices.length > 0) {
        // A companion divisi staff (Behind Bars pp. 502–508) sits below the parent staff at
        // y + 7.5 * ls (15 half-spaces) plus its own 4 half-spaces and stems/ledger lines.
        lower(-22);
        const span = Math.max(slicesBottom.length, 4);

        for (let k = 0; k < span; k++) {
          slicesBottom[k] = Math.min(slicesBottom[k] ?? -4, -22);
        }
      }
      measureInkBottom.push(slicesBottom);
      measureInkTop.push(slicesTop);
      measureCurveTop.push(barHasCurve ? barCurveTop : undefined);
      markedSlices.push(slicesMarked);
      measureDynamics.push(slicesDynamic);
      measureHairpins.push(slicesHairpin);
      measureTrueTop.push(slicesTrueTop);
      measureCurveSlices.push(slicesCurve);
      measureFixedCurveSlices.push(slicesFixedCurve);
      measureGapNeed.push([]);
    }

    // The row of pedal marks, once every note has been measured.
    //
    // `drawPedalLevel` puts the row at its ideal level below the staff, or below this staff's
    // own ink where that reaches further, and the sign is drawn centred on it. So the legroom
    // is whichever of those is lower, plus the sign's own half-height and a space of air.
    //
    // This used to be a flat -26 — thirteen staff spaces below the middle line — with a
    // comment saying pedal marks are drawn eleven spaces below the staff, which they were
    // until the row moved up to sit under the notes it belongs to. Left behind, it reserved
    // five spaces of air under every system carrying a pedal, and cost Op. 27 a system a page.

    // The marks over the top staff stand on the bar's own music, not on the staff: the renderer
    // stacks them clear of whatever is under them. Reserving them at fixed heights, as the first
    // pass does, was right only for a bar that stays inside the staff. The Pathétique's
    // `♪ = 60` over a right hand two ledger lines up, slurred, was drawn eight spaces over the
    // top line where the system had kept five and a half, and landed in the pedal row of the
    // system above.
    if (isTopStaff) {
      for (let i = 0; i < measures.length; i++) {
        const md = score.measureMetadata[measureStartIndex + i];
        // What each mark reserves where the music stays low — the first pass's heights — and
        // how high the music under it may reach before the renderer has to lift it off its
        // ideal level. A mark is lifted only by the difference, so only the difference is
        // added: adding the whole height of the ink over-reserved every bar that reached
        // a little above the staff, and put pages on scores that had no collision to fix.
        const hasRoadmap = (md?.roadmapDirections ?? []).length > 0;
        const marks = [
          md?.systemText ? { reserve: 15, band: SYSTEM_TEXT_BAND, liftsAbove: 9 } : undefined,
          md?.volta ? { reserve: 8, band: VOLTA_BAND, liftsAbove: 5 } : undefined,
          md?.tempo ? { reserve: 11, band: TEMPO_BAND, liftsAbove: 9 } : undefined,
          md?.rehearsalMark ? { reserve: 16, band: REHEARSAL_BAND, liftsAbove: 10 } : undefined,
          hasRoadmap ? { reserve: 16, band: ROADMAP_BAND, liftsAbove: 10 } : undefined,
        ].filter((m) => m !== undefined);
        if (marks.length === 0) continue;

        const underMarks = (measureInkTop[i] ?? []).slice(0, MARK_SPAN_QUARTERS / SLICE_QUARTERS);
        // The slurs over the bar's opening too, column by column (`measureCurveSlices`): the
        // renderer lifts the marks over them, and uncounted, Chopin's `♩ = 105` over a slur
        // coming in from the bar before rose into the pedal row of the system above (CHO-C15).
        const curvesUnder = (measureCurveSlices[i] ?? []).slice(
          0,
          MARK_SPAN_QUARTERS / SLICE_QUARTERS,
        );
        const inkTop = Math.max(
          4,
          ...underMarks.filter(Number.isFinite),
          ...curvesUnder.filter(Number.isFinite),
        );

        if (marks.length === 1) {
          const lift = Math.max(0, inkTop - marks[0].liftsAbove);
          mark(marks[0].reserve + lift);
          if (md?.tempo) tempoTopPos = Math.max(tempoTopPos, TEMPO_REACH + lift);
        } else {
          // Stacked, they start from the lowest one's level, words nearest the staff.
          const stack = 4 + STACK_BASE_AIR + marks.reduce((a, m) => a + m.band, 0);
          mark(stack + Math.max(0, inkTop - Math.min(...marks.map((m) => m.liftsAbove))));
        }
      }
    }

    // Chord symbols, tempo, rehearsal marks and the rest are placed clear of everything under
    // them, names included, so names above the staff lift them by as far as the names reach.
    if (namesMaxPos > 4 && marksMaxPos > 4) {
      maxPos = Math.max(maxPos, marksMaxPos + (namesMaxPos - 4));
    }

    // Calculate lyrics offset (matches logic in NoteRenderer). Lyrics go under the names.
    //
    // From what the music actually reaches — heads, stems, beams and the marks on them — and not
    // a stem's length under the lowest notehead whichever way its stem points. The words were set
    // four and a half spaces under the staff where nothing hung below it, nearer the next staff
    // than their own: under the bass of Soler's *Christus factus est* they read as the organ's.
    const inkBottom = Math.min(-4, trueInkBottom);
    const requiredLyricsPos = Math.min(
      inkBottom - LYRIC_INK_AIR,
      notesMinPos - LYRIC_HEAD_AIR,
      namesMinPos - 1,
    );
    const lyricsYOffset = Math.max(LYRICS_DEFAULT_SPACES, -requiredLyricsPos / 2);

    /*
     * A singer's dynamics go over the staff, where the words below leave them room
     * (`dynamicPlacementFor`), on one line for the whole staff: clear of its highest note in the
     * system. They were reserved *under* it, with the lyrics, where they are never drawn — and
     * over it nothing was kept, so in Handel's Hallelujah each voice's `f` was set in the words
     * of the part above.
     */
    const dynamicsAbove =
      !inGrandStaff &&
      measures.some((m) => m.voices.some((v) => v.some((ns) => ns.allLyrics.length > 0)));
    const highestInk = Math.max(4, ...measureInkTop.flatMap((bar) => bar.filter(Number.isFinite)));
    /*
     * The line of chord symbols, where `drawChordSymbolLevel` sets it: four spaces over the middle
     * line or clear of the highest ink on the staff, and a symbol's height above that. The
     * first pass reserved nine positions in the headroom only, short of the line and in no
     * column of the gap below the staff above.
     */
    const hasChordSymbols = measures.some((m) =>
      m.voices.some((v) => v.some((ns) => !!(ns.chord ?? ns.notes[0]?.chord))),
    );
    const chordRowTop = hasChordSymbols
      ? Math.max(8, highestInk + 1.2) + CHORD_SYMBOL_ROW_SPACES * 2
      : undefined;
    if (chordRowTop !== undefined) maxPos = Math.max(maxPos, chordRowTop);
    // The letters' top: their centre four positions over the ink, or ten over the middle line,
    // and half their height again (`aboveStaffDynamicY`).
    const dynamicsAboveTop = Math.max(10, highestInk + 4) + 2.5;

    /** The deepest the music under this staff reaches anywhere in the system, in positions. */
    const systemInkBottom = Math.min(
      -4,
      ...measureInkBottom.flatMap((bar) => bar.filter(Number.isFinite)),
    );

    /**
     * How many verses' extension lines are still running, from a syllable held over the notes
     * after it. A bar the line reaches carries the words' line though it has no syllable of its
     * own: Azucena's "rò!… ___" ran into a bar with none, where nothing was reserved under her
     * staff, and Manrico's `p` was set on it (VER-L1).
     */
    let extending = 0;
    const measureLyricRow: (number | undefined)[] = [];

    /**
     * The side a hairpin still open from an earlier bar is drawn on, where it opened on a
     * dynamic moved off the staff's line: the renderer draws the wedge on that dynamic's level
     * (`hairpinPlacement`), so the bars it runs through need the room there too.
     */
    let hairpinSide: 'above' | 'below' | undefined;

    // Second pass: measure-by-measure element stacking (lyrics -> dynamics)
    for (let i = 0; i < measures.length; i++) {
      const measure = measures[i];
      let maxLyrics = 0;
      let hasDynamics = false;
      let hasHairpin = false;
      // Dynamics their writer moved to the other side of the staff (`Note.dynamicPlacement`),
      // which the renderer sets on that side's own level and so need room there.
      let ownBelow = hairpinSide === 'below';
      let ownAbove = hairpinSide === 'above';
      const usual = inGrandStaff
        ? isLowestOfPart
          ? 'above'
          : 'below'
        : dynamicsAbove
          ? 'above'
          : 'below';

      for (const ns of measure.voices[0] ?? []) {
        if (ns.allLyrics.some((l) => l?.text?.trim())) {
          extending = ns.allLyrics.some((l) => l?.isExtension) ? ns.allLyrics.length : 0;
        } else if (ns.isRest) {
          extending = 0;
        } else if (extending > maxLyrics) {
          maxLyrics = extending;
        }
      }

      for (const voice of measure.voices) {
        for (const ns of voice) {
          if (ns.allLyrics.length > maxLyrics) maxLyrics = ns.allLyrics.length;
          const moved =
            ns.dynamic && ns.dynamicPlacement !== usual ? ns.dynamicPlacement : undefined;

          if (ns.dynamic) {
            hasDynamics = true;
            if (moved === 'below') ownBelow = true;
            if (moved === 'above') ownAbove = true;
          }
          if (ns.hairpin) {
            hasDynamics = true;
            hasHairpin = true;
            const { placement } = ns.hairpin;
            if (placement === 'start') hairpinSide = moved;
            else if (placement === 'stop' || placement === 'startStop') hairpinSide = undefined;
          }
        }
      }

      const bar = measureInkBottom[i] ?? [];
      const marked = markedSlices[i] ?? [];

      // A hairpin is a long horizontal thing: it runs under the bar rather than under one
      // note of it, so every column of the bar has to hold it.
      if (hasHairpin) {
        const span = Math.max(bar.length, marked.length, 1);
        for (let k = 0; k < span; k += 1) marked[k] = true;
      }

      /**
       * How far down a column of this bar reaches once what hangs under it is stacked.
       *
       * Measured from that column's own music. The renderer places a dynamic clear of the
       * ink in *its own column* — that is what `clear: 'elements'` means — so reading the
       * depth from the deepest note anywhere in the bar reserved room under the `f` for a
       * run that happens somewhere else entirely. On K545 that was two and a half staff
       * spaces of nothing under every bar carrying a dynamic.
       */
      const columnBottom = (from: number, withDynamics: boolean): number => {
        let bottom = Math.min(from, -4);

        if (maxLyrics > 0) {
          const F = config.lyricsStyle.fontSize;
          const LH = F * 1.2; // Line height
          const depthPx = lyricsYOffset * ls + (maxLyrics - 1) * LH + F;
          bottom = Math.min(bottom, -(depthPx * 2) / ls);
        }

        if (hasDynamics && withDynamics) {
          // The letters' centre at the renderer's floor or further (`SINGLE_STAFF_DYNAMIC_FLOOR_SPACES`)
          const minBaselinePos = -2 * (SINGLE_STAFF_DYNAMIC_FLOOR_SPACES + 1);
          // Under the deepest ink anywhere under the staff in this system, not this column's
          // own: the renderer sets a staff's dynamics on one line for the system
          // (`staffDynamicBaseline`), and a low passage elsewhere takes it down here too.
          // `calculateMeasureDynamicY` applies `DYNAMIC_CLEARANCE_SPACES` (1.0 space = 2 positions)
          // twice between `maxY` and the returned baseline, which is 4 positions in all.
          const finalBaselinePos = Math.min(minBaselinePos, Math.min(bottom, systemInkBottom) - 4);

          // Dynamic text extends ~1.1 ls below its center. We reserve 3.2 positions
          // (~1.6 ls) to cover text height and safety gap.
          bottom = finalBaselinePos - 3.2;
        }

        return bottom;
      };

      measureLyricRow[i] = maxLyrics > 0 ? columnBottom(-4, false) : undefined;

      for (let k = 0; k < marked.length; k += 1) {
        if (!marked[k]) continue;

        // On a grand staff a dynamic is not hung under the upper staff at all: the renderer
        // sets it *between* the two, clear of both, which is what `'between'` placement
        // means. So it asks for a clear band in the gap rather than for legroom under the
        // staff — reserving it as legroom held K545's staves seven and a half spaces apart
        // for a mark that is drawn two spaces under the staff.
        if (inGrandStaff && hasDynamics) {
          measureGapNeed[i][k] = DYNAMIC_BAND_POSITIONS;
        }

        const bottom = columnBottom(bar[k] ?? -4, (!inGrandStaff && !dynamicsAbove) || ownBelow);
        bar[k] = Math.min(bar[k] ?? -4, bottom);
        minPos = Math.min(minPos, bottom);
      }

      // The staff's own legroom still answers for every bar, marked or not.
      minPos = Math.min(minPos, ...bar.filter(Number.isFinite), -4);

      if (measures[i]?.harpPedals && measures[i].harpPedals!.length === 7) {
        const harpSlices = Math.max(1, Math.ceil(bar.length / 2));

        for (let k = 0; k < harpSlices; k += 1) {
          const harpBottom = Math.min(-6.4, (bar[k] ?? -4) - 1.3) - 3.6;
          bar[k] = Math.min(bar[k] ?? -4, harpBottom);
          minPos = Math.min(minPos, harpBottom);
        }
      }

      if (ownAbove && !dynamicsAbove) maxPos = Math.max(maxPos, dynamicsAboveTop);

      // Over the staff instead, in the columns that carry one — a hairpin runs the whole bar.
      if (dynamicsAbove && hasDynamics) {
        const top = measureInkTop[i];
        const dynamics = measureDynamics[i] ?? [];
        const span = Math.max(top.length, dynamics.length, marked.length, 1);

        // Where a slur arches over a column, how high it reaches: over the notes *and* the
        // marks on them, which `measureCurveSlices` does not count — an accent under the slur
        // lifts it as far again. Read before this loop raises `top` itself.
        const curves = (measureCurveSlices[i] ?? []).map((c, j) =>
          c === undefined ? undefined : Math.max(c, (top[j] ?? 4) + CURVE_POSITIONS),
        );

        for (let k = 0; k < span; k += 1) {
          if (!hasHairpin && dynamics[k] === undefined) continue;

          // The renderer lifts the letters clear of a slur arching over the notes there, which
          // the line over the highest note never counted: Azucena's `fff` rose over her slur
          // into the bassoon's `f` hanging down from the staff above (VER-D1).
          let curveTop = -Infinity;

          for (let j = Math.max(0, k - CURVE_REACH_SLICES); j <= k + CURVE_REACH_SLICES; j += 1) {
            const c = curves[j];
            if (c !== undefined) curveTop = Math.max(curveTop, c);
          }

          const columnTop = Math.max(dynamicsAboveTop, curveTop + 4 + 2.5);

          top[k] = Math.max(top[k] ?? 4, columnTop);
          maxPos = Math.max(maxPos, columnTop);
        }

        maxPos = Math.max(maxPos, dynamicsAboveTop);
      }
    }

    let pedalRowBottom: number | undefined;

    if (carriesPedalRow) {
      const idealPos = -(PEDAL_IDEAL_SPACES * 2);
      // The sign, and the clear paper `drawPedalLevel` leaves above it. Reserving the sign
      // alone left the row half a space deeper than the legroom allowed for.
      // Under the slurs too: the row is stacked outside them, and reserved from the notes alone
      // it was drawn three spaces deeper than the system allowed, into the next system's tempo
      // marks (Chopin's Ballade, bars 14-16 — CHO-C15). `trueInkBottom` counts the slurs under
      // up-stemmed notes, as the lyric line does. And under the words and dynamics: it is the
      // outermost row, so it is reserved after the second pass has stacked those — under a
      // singer's line in the piano, *Libera me*'s `Ped.` signs were set in the next system's
      // tempo marks (EYE-P4).
      const lowest = Math.min(minPos, trueInkBottom);
      minPos = Math.min(idealPos, lowest - PEDAL_CLEARANCE_SPACES * 2) - PEDAL_SIGN_SPACES * 2;
      pedalRowBottom = minPos;
    }

    if (config.scoreType === 'chordChart') {
      // Chord charts stack three bands: diagram, chord symbol, then the words. Headroom
      // covers the first two; legroom only needs to exist when there are lyrics.
      const hasDiagram = measures.some((m) =>
        m.voices.some((v) => v.some((ns) => ns.notes[0]?.fretboardDiagram)),
      );
      const lyricLines = Math.max(
        0,
        ...measures.map((m) =>
          Math.max(0, ...m.voices.map((v) => Math.max(0, ...v.map((ns) => ns.allLyrics.length)))),
        ),
      );

      return {
        headroom: ls * (hasDiagram ? 9 : 3.5),
        overhang: 0,
        legroom: ls * (1.5 + lyricLines * 1.8),
        lyricsYOffset: 1.5,
        measureInkBottom,
        measureInkTop,
        measureCurveTop,
        measureGapNeed,
        measureDynamics,
        measureHairpins,
        measureTrueTop,
        measureMarked: markedSlices,
        measureCurveSlices,
        measureFixedCurveSlices,
        lyricsBelow: lyricLines > 0,
        measureLyricRow,
      };
    }

    return {
      chordRowTop,
      headroom: (maxPos * ls) / 2,
      // Slurs over the top staff too, which rise past the headroom where the music stays low
      // under them: they are ink in the gap, not height of the system (EYE-S6).
      overhang: (Math.max(0, tempoTopPos - maxPos, slurTopPos - maxPos) * ls) / 2,
      legroom: (-minPos * ls) / 2,
      lyricsYOffset,
      measureInkBottom,
      measureInkTop,
      measureCurveTop,
      measureGapNeed,
      measureDynamics,
      measureHairpins,
      measureTrueTop,
      measureMarked: markedSlices,
      measureCurveSlices,
      measureFixedCurveSlices,
      measureLyricRow,
      pedalRowBottom,
      measureHasPedal,
      lyricsBelow: measures.some((m) =>
        m.voices.some((v) => v.some((ns) => ns.allLyrics.some((l) => l?.text?.trim()))),
      ),
    };
  };

  let currentY = y;
  let lastLegroom = 0;
  /**
   * Which staves the pedal rows hang under: the lowest staff of each instrument that pedals
   * anywhere in this system, on whichever of its staves the file wrote the marks (`LIB-P1`).
   *
   * The reserve used to follow the marks, so a part pedalled on its upper staff reserved the
   * row between the hands, where it is never drawn, and nothing under the lower staff, where
   * it is. Chopin's waltz writes some on each: its pedal row and its *sine Ped.* were drawn
   * into the next system's tempo marks.
   */
  const pedalledParts = new Set(
    allStaves
      .filter((s) =>
        s.staff.measures
          .slice(measureStartIndex, measureStartIndex + measuresPerLine)
          .some((m) => m.voices.some((v) => v.some((ns) => ns.pedal))),
      )
      .map((s) => s.partIndex),
  );
  const partMeasureHasPedal = new Map<number, boolean[]>();

  for (const pIdx of pedalledParts) {
    const partStaves = allStaves.filter((s) => s.partIndex === pIdx);
    const flags: boolean[] = [];
    let pedalOpen = false;
    const endMeasure = measureStartIndex + measuresPerLine;

    for (let mIdx = 0; mIdx < endMeasure; mIdx++) {
      let activeInBar = pedalOpen;

      for (const s of partStaves) {
        const m = s.staff.measures[mIdx];
        if (!m) continue;

        for (const v of m.voices) {
          for (const ns of v) {
            if (!ns.pedal) continue;
            activeInBar = true;

            if (ns.pedal.placement === 'start' || ns.pedal.placement === 'change') {
              pedalOpen = !ns.pedal.atMeasureEnd;
            } else if (ns.pedal.placement === 'stop') {
              pedalOpen = false;
            }
          }
        }
      }

      if (mIdx >= measureStartIndex) {
        flags.push(activeInBar);
      }
    }

    partMeasureHasPedal.set(pIdx, flags);
  }

  /**
   * Keyboards whose upper staff carries words in this system — a reduction that writes the
   * singer's line into the right hand. Their dynamics stay out of the gap between the hands, which
   * the words take: the right hand's go over its staff as a singer's do, the left hand's under
   * its own (EYE-L6). `dynamicPlacementFor` makes the same choice.
   */
  const keyboardsWithWords = new Set<number>();
  const systemMeasureEnd = measureStartIndex + measuresPerLine;

  for (let idx = 0; idx < allStaves.length; idx++) {
    const s = allStaves[idx];

    if (
      allStaves[idx + 1]?.partIndex !== s.partIndex ||
      allStaves[idx - 1]?.partIndex === s.partIndex
    ) {
      continue;
    }

    const measures = s.staff.measures;
    let hasWords = false;

    for (let m = measureStartIndex; m < systemMeasureEnd && m < measures.length && !hasWords; m++) {
      const voices = measures[m].voices;

      for (let v = 0; v < voices.length && !hasWords; v++) {
        const voice = voices[v];

        for (let k = 0; k < voice.length && !hasWords; k++) {
          const lyrics = voice[k].allLyrics;

          for (let l = 0; l < lyrics.length; l++) {
            if (lyrics[l]?.text?.trim()) {
              hasWords = true;
              break;
            }
          }
        }
      }
    }
    if (hasWords) keyboardsWithWords.add(s.partIndex);
  }

  const stavesWithExtents = allStaves.map((s, idx) => {
    const firstMeasure = s.staff.measures[measureStartIndex];
    const startingClef = firstMeasure?.clef || currentClefs[s.globalIndex] || s.staff.clef;
    return {
      ...s,
      visibleIndex: idx,
      extents: calculateExtents(
        s.staff,
        startingClef,
        idx === 0,
        !keyboardsWithWords.has(s.partIndex) &&
          (allStaves[idx - 1]?.partIndex === s.partIndex ||
            allStaves[idx + 1]?.partIndex === s.partIndex),
        pedalledParts.has(s.partIndex) && allStaves[idx + 1]?.partIndex !== s.partIndex,
        allStaves[idx + 1]?.partIndex !== s.partIndex,
        partMeasureHasPedal.get(s.partIndex),
      ),
    };
  });

  // 1. Calculate PreMeasure for each staff and find max widths for alignment
  let maxSystemClefWidth = 0;
  let maxSystemKeySigWidth = 0;
  let maxSystemTimeSigWidth = 0;

  const stavesWithPreMeasures = stavesWithExtents.map((s) => {
    const { staff, globalIndex, ...rest } = s;
    const firstMeasure = staff.measures[measureStartIndex];
    const effectiveClef = firstMeasure?.clef || currentClefs[globalIndex] || staff.clef;

    // Time signature is only drawn at start of score or if explicitly changed in this system's
    // first measure. A staff writing its own meter — polymeter — states it here rather than the
    // score's, and states it again whenever it changes for that staff alone.
    const isFirstSystemOfScore =
      measureStartIndex === 0 ||
      !!score.measureMetadata[measureStartIndex]?.movementNumber ||
      !!score.measureMetadata[measureStartIndex]?.movementTitle;
    const ownTS = firstMeasure?.timeSignature;
    const hasExplicitTS = ownTS ?? score.measureMetadata[measureStartIndex]?.timeSignature;
    const staffRunningTS = Score.staffTimeSignatureAt(staff, measureStartIndex);
    const effectiveTS =
      isFirstSystemOfScore || hasExplicitTS
        ? (hasExplicitTS ?? staffRunningTS ?? timeSignature)
        : undefined;

    // A system that *opens on a key change* carries the key it is leaving, so the signature
    // can cancel it. A system merely restating the running key has nothing to cancel.
    // The very first system of a score or movement has no prior key to cancel (Gould p. 94).
    let staffIncomingKey: KeySignature | undefined;

    if (measureStartIndex > 0 && !isFirstSystemOfScore) {
      const currentMovement = score.getMovementAt(measureStartIndex);
      const movementStart = currentMovement ? currentMovement.startMeasureIndex : 0;

      for (let m = measureStartIndex - 1; m >= movementStart; m--) {
        if (staff.measures[m]?.keySignature) {
          staffIncomingKey = staff.measures[m].keySignature!;
          break;
        }
      }
      if (!staffIncomingKey) staffIncomingKey = keySignature;
    }

    const changesKeyHere =
      measureStartIndex > 0 && !isFirstSystemOfScore && !!firstMeasure?.keySignature;
    const outgoingKey =
      changesKeyHere &&
      staffIncomingKey &&
      !sameKeySignature(firstMeasure!.keySignature, staffIncomingKey)
        ? staffIncomingKey
        : undefined;

    const preMeasure = new PreMeasure(
      effectiveClef,
      effectiveClef === Clef.Percussion
        ? undefined
        : firstMeasure?.keySignature || staffIncomingKey || keySignature,
      effectiveTS,
      effectiveClef === Clef.Percussion ? undefined : outgoingKey,
    );

    // Track max widths
    if (preMeasure.clef) {
      const cw = getClefWidth(preMeasure.clef, config);
      if (cw > maxSystemClefWidth) maxSystemClefWidth = cw;
    }
    if (preMeasure.keySignature) {
      const kw = getKeySignatureWidth(
        preMeasure.keySignature,
        config,
        undefined,
        1.0,
        preMeasure.cancelKeySignature ?? 0,
      );
      if (kw > maxSystemKeySigWidth) maxSystemKeySigWidth = kw;
    }
    if (preMeasure.timeSignature) {
      const isSymbol = preMeasure.timeSignature
        ? isSymbolicTimeSignature(preMeasure.timeSignature)
        : false;
      const drawnW = timeSignatureDrawnWidth(preMeasure.timeSignature, config.staffLineSpacing);
      const tw = Math.max((isSymbol ? 2.5 : 3.5) * config.staffLineSpacing, drawnW);
      if (tw > maxSystemTimeSigWidth) maxSystemTimeSigWidth = tw;
    }

    return { staff, globalIndex, preMeasure, ...rest };
  });

  // 2. Finalize PreMeasureLayouts for all staves using max widths
  let maxPreMeasureWidth = 0;
  const staffPreMeasures = stavesWithPreMeasures.map((s) => {
    const pml = calculatePreMeasureLayout(
      s.preMeasure,
      x, // Start at system X
      config,
      maxSystemClefWidth,
      maxSystemKeySigWidth,
      maxSystemTimeSigWidth,
    );
    if (pml.width > maxPreMeasureWidth) maxPreMeasureWidth = pml.width;
    return pml;
  });

  const musicStartX = x + maxPreMeasureWidth;
  let contentWidth = width - maxPreMeasureWidth;
  const measuresInSystem = Math.min(measuresPerLine, score.getMeasureCount() - measureStartIndex);

  // --- COURTESY SIGNATURES START ---
  const lastMeasureIdx = measureStartIndex + measuresInSystem - 1;
  const nextMeasureIdx = lastMeasureIdx + 1;
  let hasCourtesyKeyChange = false;
  let hasCourtesyTimeChange = false;
  let hasCourtesyClefChange = false;

  const courtesyKeySignatures: (KeySignature | undefined)[] = [];
  const courtesyTimeSignatures: (TimeSignature | undefined)[] = [];
  const courtesyClefs: (Clef | undefined)[] = [];

  // Gould (*Behind Bars*, pp. 10, 182, 248): Warning clefs, key signatures, and time
  // signatures are NEVER given at the end of a movement or piece.
  const currentMovement = score.getMovementAt(lastMeasureIdx);
  const isMovementEnd =
    (currentMovement !== undefined && currentMovement.endMeasureIndex === lastMeasureIdx) ||
    Boolean(
      score.measureMetadata[nextMeasureIdx]?.movementNumber ||
      score.measureMetadata[nextMeasureIdx]?.movementTitle,
    );

  if (
    config.showCourtesySignatures !== false &&
    nextMeasureIdx < score.getMeasureCount() &&
    !isMovementEnd
  ) {
    for (let i = 0; i < stavesWithExtents.length; i++) {
      const { staff } = stavesWithExtents[i];
      const nextMeasure = staff.measures[nextMeasureIdx];

      if (nextMeasure) {
        const runningKey = keySignatureAt(staff.measures, lastMeasureIdx, score.keySignature);

        if (nextMeasure.keySignature && !sameKeySignature(nextMeasure.keySignature, runningKey)) {
          hasCourtesyKeyChange = true;
          courtesyKeySignatures[i] = nextMeasure.keySignature;
        }

        const nextTimeSig =
          nextMeasure.timeSignature ?? score.measureMetadata[nextMeasureIdx]?.timeSignature;
        const runningTimeSig =
          Score.staffTimeSignatureAt(staff, lastMeasureIdx) ?? score.timeSignature;
        const isTimeChange =
          nextTimeSig !== undefined &&
          (runningTimeSig === undefined ||
            nextTimeSig.beats !== runningTimeSig.beats ||
            nextTimeSig.beatType !== runningTimeSig.beatType ||
            nextTimeSig.symbol !== runningTimeSig.symbol);

        if (isTimeChange) {
          hasCourtesyTimeChange = true;
          courtesyTimeSignatures[i] = nextTimeSig;
        }

        let runningClef = staff.clef;

        for (let m = lastMeasureIdx; m >= 0; m--) {
          const c = staff.measures[m]?.closingClef ?? staff.measures[m]?.clef;

          if (c) {
            runningClef = c;
            break;
          }
        }
        if (nextMeasure.clef && nextMeasure.clef !== runningClef) {
          hasCourtesyClefChange = true;
          courtesyClefs[i] = nextMeasure.clef;
        }
      }
    }
  }

  let maxCourtesyClefWidth = 0;
  let maxCourtesyKeySigWidth = 0;
  let maxCourtesyTimeSigWidth = 0;

  if (hasCourtesyClefChange || hasCourtesyKeyChange || hasCourtesyTimeChange) {
    for (let i = 0; i < stavesWithExtents.length; i++) {
      if (courtesyClefs[i]) {
        const w = getClefWidth(courtesyClefs[i]!, config) * 0.8;
        if (w > maxCourtesyClefWidth) maxCourtesyClefWidth = w;
      }
      if (courtesyKeySignatures[i]) {
        // The courtesy is the new signature as the next system will print it, cancelling
        // naturals included — see `courtesyCancelKey`.
        const w = getKeySignatureWidth(
          courtesyKeySignatures[i]!,
          config,
          undefined,
          0.8,
          courtesyCancelKey(stavesWithExtents[i].staff, lastMeasureIdx, keySignature),
        );
        if (w > maxCourtesyKeySigWidth) maxCourtesyKeySigWidth = w;
      }
      if (courtesyTimeSignatures[i]) {
        const isSymbol = isSymbolicTimeSignature(courtesyTimeSignatures[i]!);
        const w = (isSymbol ? 2.5 : 3.5) * config.staffLineSpacing * 0.8;
        if (w > maxCourtesyTimeSigWidth) maxCourtesyTimeSigWidth = w;
      }
    }
  }

  // A warning clef and a warning key or time signature sit on opposite sides of the closing
  // barline. Gould (*Behind Bars* p. 10) puts the clef *inside* the bar, before the line — it
  // belongs to the music that has just been played, and a system that ends with a clef hanging
  // past its own barline reads as unfinished. The key and time changes stay after it, where a
  // reader expects the new signature to be announced.
  const courtesyGap = courtesySignatureGap(config);
  // A gap on each side: one off the last note, one before the barline.
  const courtesyClefBlock =
    maxCourtesyClefWidth > 0 ? courtesyGap + maxCourtesyClefWidth + courtesyGap : 0;
  const courtesySigGlyphs = maxCourtesyKeySigWidth + maxCourtesyTimeSigWidth;
  // The gap after the barline is part of what the courtesy signature needs. Reserving only the
  // glyphs left the signature standing one staff space past the end of the staff lines.
  const courtesySigBlock = courtesySigGlyphs > 0 ? courtesyGap + courtesySigGlyphs : 0;
  const totalCourtesyWidth = courtesyClefBlock + courtesySigBlock;

  // Subtract courtesy width from the total content width available for measures
  contentWidth -= totalCourtesyWidth;
  // --- COURTESY SIGNATURES END ---

  // Find fully collapsed blocks (where all visible staves share the exact same multi-measure rest boundaries).
  const fullyCollapsedBlocks: { start: number; count: number }[] = [];

  if (allStaves.length > 0 && measuresInSystem > 0) {
    const firstMeasures = allStaves[0].staff.measures;
    let activeStart = -1;
    let activeCount = 0;

    // Find any multi-measure rest on staff 0 that opened before this system and still covers it.
    for (let k = measureStartIndex - 1; k >= 0; k--) {
      const c = firstMeasures[k]?.multiMeasureRestCount;

      if (c !== undefined) {
        if (k + c > measureStartIndex) {
          activeStart = k;
          activeCount = c;
        }
        break;
      }
    }

    for (let i = 0; i < measuresInSystem; i++) {
      const mIdx = measureStartIndex + i;
      const c = firstMeasures[mIdx]?.multiMeasureRestCount;

      if (c !== undefined) {
        activeStart = c > 0 ? mIdx : -1;
        activeCount = c > 0 ? c : 0;
      } else if (activeStart !== -1 && activeStart + activeCount <= mIdx) {
        activeStart = -1;
        activeCount = 0;
      }

      if (activeStart === -1) continue;
      if (fullyCollapsedBlocks.some((b) => b.start === activeStart)) continue;

      let allMatch = true;

      for (let j = 1; j < allStaves.length; j++) {
        if (allStaves[j].staff.measures[activeStart]?.multiMeasureRestCount !== activeCount) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        fullyCollapsedBlocks.push({ start: activeStart, count: activeCount });
      }
    }
  }

  interface ColumnHeader {
    padding: number;
    clefWidth: number;
    keySigWidth: number;
    timeSigWidth: number;
    repeatPadding: number;
    totalHeaderWidth: number;
  }

  const columnHeaders: ColumnHeader[] = [];
  const columnAtomicSegments: SpacingSegment[][] = [];
  const columnMinWs: number[] = [];
  const columnElasticWeights: number[] = [];

  for (let i = 0; i < measuresInSystem; i++) {
    const mIdx = measureStartIndex + i;
    const isSystemStart = i === 0;
    const block = fullyCollapsedBlocks.find((b) => mIdx >= b.start && mIdx < b.start + b.count);

    if (block) {
      if (mIdx === block.start) {
        columnMinWs.push(
          config.staffLineSpacing * Math.min(24, 8 + 2.5 * Math.log2(block.count + 1)),
        );
        columnElasticWeights.push(0);
      } else {
        columnMinWs.push(0);
        columnElasticWeights.push(0);
      }
      columnAtomicSegments.push([]);
      columnHeaders.push({
        padding: 0,
        clefWidth: 0,
        keySigWidth: 0,
        timeSigWidth: 0,
        repeatPadding: 0,
        totalHeaderWidth: 0,
      });
      continue;
    }

    // 1. Calculate Max Header Widths per Component for this column
    let maxClefWidth = 0;
    let maxKeySigWidth = 0;
    let maxTimeSigWidth = 0;
    let padding = config.staffLineSpacing * MEASURE_LEADING_PADDING;

    if (isSystemStart) {
      padding = config.staffLineSpacing * 1.5;
    }

    let maxRepeatPadding = 0;

    for (const { staff } of stavesWithExtents) {
      const measure = staff.measures[mIdx];
      if (!measure) continue;

      const header = calculateMeasureHeader(
        measure,
        mIdx,
        isSystemStart,
        keySignature,
        timeSignature,
        config,
        isSystemStart, // excludeSignatures
        score.measureMetadata[mIdx],
      );

      if (header.clefWidth > maxClefWidth) maxClefWidth = header.clefWidth;
      if (header.keySigWidth > maxKeySigWidth) maxKeySigWidth = header.keySigWidth;
      if (header.timeSigWidth > maxTimeSigWidth) maxTimeSigWidth = header.timeSigWidth;
      if (header.repeatPadding > maxRepeatPadding) maxRepeatPadding = header.repeatPadding;

      if (header.padding > padding) padding = header.padding;

      // Room for the first chord's accidentals beyond the one sign the padding already pays for
      // (EYE-A7): a second column, or a head displaced across the stem.
      const lead = leadingAccidentalSpaces(
        measure,
        measure.clef ?? staff.clef,
        keySignatureAt(staff.measures, mIdx, keySignature),
        courtesyContextAt(staff.measures, mIdx, keySignature, config),
      );
      padding = Math.max(
        padding,
        header.padding + config.staffLineSpacing * Math.max(0, lead - ONE_ACCIDENTAL_SPACES),
      );
    }

    const totalHeaderWidth =
      padding + maxClefWidth + maxKeySigWidth + maxTimeSigWidth + maxRepeatPadding;

    columnHeaders.push({
      padding,
      clefWidth: maxClefWidth,
      keySigWidth: maxKeySigWidth,
      timeSigWidth: maxTimeSigWidth,
      repeatPadding: maxRepeatPadding,
      totalHeaderWidth,
    });

    // 2. Collect all spacing segments from all staves for this measure column
    const allSegments: SpacingSegment[] = [];
    const barDuration = resolveColumnBarDuration(score, mIdx, stavesWithExtents);

    for (const { staff } of stavesWithExtents) {
      const measure = staff.measures[mIdx];
      if (!measure) continue;
      const segments = collectSpacingSegments(
        measure,
        config,
        measure.clef ?? staff.clef,
        keySignatureAt(staff.measures, mIdx, keySignature),
        courtesyContextAt(staff.measures, mIdx, keySignature, config),
        barDuration,
      );
      allSegments.push(...segments);
    }

    // 3. Resolve Constraints (Flatten to atomic segments)
    const atomicSegments = mergeSpacingSegments(allSegments);
    columnAtomicSegments.push(atomicSegments);

    const minW = atomicSegments.reduce((sum, s) => sum + s.minWidth, 0);
    const elasticW = atomicSegments.reduce(
      (sum, s) => sum + spacingWeight(s.nextOnset - s.onset, config.spacingExponent),
      0,
    );

    if (atomicSegments.length === 0) {
      columnMinWs.push(config.staffLineSpacing * 2);
      columnElasticWeights.push(spacingWeight(4, config.spacingExponent));
    } else {
      columnMinWs.push(minW);
      columnElasticWeights.push(elasticW);
    }
  }

  const totalHeaderWidth = columnHeaders.reduce((sum, h) => sum + h.totalHeaderWidth, 0);
  const totalMinNotesWidth = columnMinWs.reduce((a, b) => a + b, 0);
  const totalElasticWeight = columnElasticWeights.reduce((a, b) => a + b, 0);
  const availableForNotes = Math.max(0, contentWidth - totalHeaderWidth);
  const surplus = availableForNotes - totalMinNotesWidth;

  // System-wide expansion factor: every bar in the system shares the exact same K
  // so notes of identical duration receive identical discretionary space.
  const K = surplus > 0 && totalElasticWeight > 0 ? surplus / totalElasticWeight : 0;

  // The bars a multi-bar rest stands for after its first are not drawn: they take no width.
  // A system of nothing but multi-bar rests has no elastic weight to share its surplus by,
  // and handing an even share to every bar gave each covered bar a sliver — drawn as a stack
  // of barlines beside the rest, which then read as not collapsed and was greyed. The drawn
  // columns share it instead, each in proportion to the rest it carries.
  const isCoveredColumn = (idx: number): boolean => {
    const mIdx = measureStartIndex + idx;
    return fullyCollapsedBlocks.some((b) => mIdx > b.start && mIdx < b.start + b.count);
  };

  const drawnColumns = columnMinWs.filter((_, idx) => !isCoveredColumn(idx)).length;

  const evenShare = (amount: number, idx: number): number => {
    if (isCoveredColumn(idx)) return 0;
    return totalMinNotesWidth > 0
      ? (columnMinWs[idx] / totalMinNotesWidth) * amount
      : amount / Math.max(1, drawnColumns);
  };

  const columnBodyWs = columnMinWs.map((minW, idx) => {
    if (surplus >= 0) {
      const extra =
        totalElasticWeight > 0 ? K * columnElasticWeights[idx] : evenShare(surplus, idx);
      return minW + extra;
    }
    return totalMinNotesWidth > 0
      ? (minW / totalMinNotesWidth) * availableForNotes
      : evenShare(availableForNotes, idx);
  });

  const measureWidths = columnBodyWs.map((bodyW, idx) => {
    const isSystemEnd = idx === measuresInSystem - 1;
    const courtesy = isSystemEnd ? totalCourtesyWidth : 0;
    const headerW = columnHeaders[idx].totalHeaderWidth;
    return bodyW + headerW + courtesy;
  });

  // --- VERTICAL ALIGNMENT START ---
  // Compute global spacing for each measure column across all staves
  const spacingDatas: MeasureSpacingData[] = [];

  for (let i = 0; i < measuresInSystem; i++) {
    const mIdx = measureStartIndex + i;
    const availableWidth = measureWidths[i];

    const block = fullyCollapsedBlocks.find((b) => mIdx >= b.start && mIdx < b.start + b.count);

    if (block && mIdx > block.start) {
      // For fully collapsed measures beyond the first, we emit empty spacing data
      // so the downstream layout engine can safely skip or collapse it.
      spacingDatas.push({
        headerWidth: 0,
        components: { padding: 0, clefWidth: 0, keySigWidth: 0, timeSigWidth: 0 },
        onsetToX: new Map(),
      });
      continue;
    }

    // 1. Retrieve Precalculated Header Widths for this column
    const colHeader = columnHeaders[i];
    const maxClefWidth = colHeader.clefWidth;
    const maxKeySigWidth = colHeader.keySigWidth;
    const maxTimeSigWidth = colHeader.timeSigWidth;
    const padding = colHeader.padding;
    const maxHeaderWidth = colHeader.totalHeaderWidth;

    const atomicSegments = columnAtomicSegments[i];

    // 4. Distribute Spacing
    const isSystemEnd = i === measuresInSystem - 1;
    const bodyWidth = Math.max(
      0,
      availableWidth - maxHeaderWidth - (isSystemEnd ? totalCourtesyWidth : 0),
    );
    const onsetToX = distributeSpacing(atomicSegments, bodyWidth, config.spacingExponent);

    spacingDatas.push({
      headerWidth: maxHeaderWidth,
      components: {
        padding,
        clefWidth: maxClefWidth,
        keySigWidth: maxKeySigWidth,
        timeSigWidth: maxTimeSigWidth,
      },
      onsetToX,
      courtesyWidths:
        isSystemEnd && totalCourtesyWidth > 0
          ? {
              // `total` is what stands *after* the closing barline, so every position already
              // measured back from the end of the bar still lands on the barline itself.
              total: courtesySigBlock,
              clefBlock: courtesyClefBlock,
              clef: maxCourtesyClefWidth,
              keySig: maxCourtesyKeySigWidth,
              timeSig: maxCourtesyTimeSigWidth,
            }
          : undefined,
    });
  }
  // --- VERTICAL ALIGNMENT END ---

  for (let i = 0; i < stavesWithExtents.length; i++) {
    const { partIndex, staffIndex, staff, extents, visibleIndex, globalIndex } =
      stavesWithExtents[i];

    // This staff's middle line Y
    const staffY = currentY + extents.headroom;

    const staffLayout = calculateStaffLayout(
      staff,
      partIndex,
      staffIndex,
      visibleIndex,
      musicStartX,
      staffY,
      contentWidth + totalCourtesyWidth,
      measureStartIndex,
      measuresPerLine,
      keySignature,
      timeSignature,
      currentClefs[globalIndex],
      config,
      measureNumberStartIndex,
      staffPreMeasures[i],
      measureWidths,
      extents.lyricsYOffset,
      spacingDatas, // Pass the computed spacing datas
      courtesyClefs[i],
      courtesyKeySignatures[i],
      courtesyTimeSignatures[i],
      score,
    );

    staffLayouts.push(staffLayout);

    // Default gap between bottom-most element of staff i and top-most element of staff i+1
    const isDifferentPart =
      i < stavesWithExtents.length - 1 &&
      stavesWithExtents[i].partIndex !== stavesWithExtents[i + 1].partIndex;
    let margin = isDifferentPart ? (config.partMargin ?? config.staffMargin) : config.staffMargin;

    if (i < stavesWithExtents.length - 1) {
      const nextStaff = stavesWithExtents[i + 1];
      const nextStaffMsr = nextStaff.staff.measures[measureStartIndex];
      // The `<staff-layout>` the file carries, but only where the reader asked to keep the
      // file's own layout — the distance was measured against the line breaks it was written
      // with, and otherwise we choose our own. Failing that, from the music itself.
      const staffDist =
        nextStaffMsr?.staffDistance ?? currentStaffDistances?.get(nextStaff.globalIndex + 1);
      const fromMusic = () =>
        requiredMiddleDistance(
          extents,
          nextStaff.extents,
          config.staffLineSpacing,
          isDifferentPart,
        );
      // The file's distance was set for its own engraving, whose slurs it had already placed.
      // Under a singer's lyrics that is not a promise ours keep, so there it is a floor.
      const desiredMiddleDist =
        staffDist === undefined
          ? fromMusic()
          : Math.max(
              4 * config.staffLineSpacing + (staffDist / 10) * config.staffLineSpacing,
              fromMusic(),
            );

      // The floor is on the distance between the staves, not on the gap left over after their
      // reserves: a reserve is the deepest a staff's music reaches anywhere in the system, and
      // demanding a further two and a half spaces beyond *both* of them added five spaces of
      // air to every grand staff whose hands happen to reach towards each other.
      //
      // `partMargin` still sets how far a new instrument stands off the one above it; within
      // one instrument the floor is the music's own, which an engraver sets at about five and
      // a half spaces of clear paper between the staves.
      // A new instrument stands at least as far off as two staves of the same one, and
      // `partMargin` may widen that but never close it: it is 5.6 spaces against the staff
      // floor's 6.5, so taking it as written set the two hands of a piano *closer* together
      // when a file exports them as two parts — which is how both of these Fur Elise files,
      // and a good deal of the library, are written.
      const minGap = Math.max(
        config.staffLineSpacing * (isFullScore ? MIN_STAFF_GAP_FULL_SCORE : MIN_STAFF_GAP),
        isDifferentPart ? (config.partMargin ?? config.staffMargin) : 0,
      );

      margin =
        nextStaffMsr?.staffDistance !== undefined
          ? Math.max(
              5 * config.staffLineSpacing,
              4 * config.staffLineSpacing +
                (nextStaffMsr.staffDistance / 10) * config.staffLineSpacing,
            ) -
            extents.legroom -
            nextStaff.extents.headroom
          : Math.max(desiredMiddleDist, 4 * config.staffLineSpacing + minGap) -
            extents.legroom -
            nextStaff.extents.headroom;
    }

    lastLegroom = extents.legroom;
    currentY = staffY + extents.legroom + margin;
  }

  // --- CROSS-STAFF NOTE ROUTING ---
  // Re-route any notes marked with crossStaff ('up' | 'down') to their target staff layout,
  // recalculating their NoteLayout using the target staff's Y and clef, but keeping their X onset.
  for (const staffLayout of staffLayouts) {
    for (const measureLayout of staffLayout.measureLayouts) {
      const remainingNotes: NoteLayout[] = [];

      for (const nl of measureLayout.noteLayouts) {
        const crossDir = nl.noteSet.crossStaff;

        if (!crossDir) {
          remainingNotes.push(nl);
          continue;
        }

        const targetStaffIndex = staffLayout.staffIndex + (crossDir === 'up' ? -1 : 1);
        const targetStaffLayout = staffLayouts.find(
          (sl) => sl.partIndex === staffLayout.partIndex && sl.staffIndex === targetStaffIndex,
        );
        const targetMeasureLayout = targetStaffLayout?.measureLayouts.find(
          (ml) => ml.measureIndex === measureLayout.measureIndex,
        );

        if (!targetStaffLayout || !targetMeasureLayout) {
          remainingNotes.push(nl);
          continue;
        }

        const targetClef =
          targetMeasureLayout.measure.clef || targetStaffLayout.staff.clef || Clef.Treble;
        const targetStaffY = targetStaffLayout.y;
        const targetLineCount = targetStaffLayout.staff?.lineCount ?? 5;

        const newNl = calculateNoteLayout({
          noteSet: nl.noteSet,
          x: nl.x,
          staffY: targetStaffY,
          staffLineSpacing: config.staffLineSpacing,
          clef: targetClef,
          lineCount: targetLineCount,
          voiceIndex: nl.voiceIndex,
          noteIndex: nl.noteIndex,
          measureIndex: measureLayout.measureIndex,
          stemXOffset: config.stemXOffset,
          stemYOffset: config.stemYOffset,
          forcedStemDirection: nl.stemDirection,
          graceNoteScale: config.graceNoteScale,
          cueNoteScale: config.cueNoteScale,
          activeVoices: nl.activeVoices,
          staffIndex: staffLayout.staffIndex, // preserve home staff index for interaction
        });

        targetMeasureLayout.noteLayouts.push(newNl);
        targetMeasureLayout.noteLayouts.sort((a, b) => a.x - b.x);

        if (targetMeasureLayout.voiceLayouts) {
          const vIdx = nl.voiceIndex || 0;

          if (!targetMeasureLayout.voiceLayouts[vIdx]) {
            targetMeasureLayout.voiceLayouts[vIdx] = [];
          }
          targetMeasureLayout.voiceLayouts[vIdx].push(newNl);
          targetMeasureLayout.voiceLayouts[vIdx].sort((a, b) => a.x - b.x);
        }
        if (measureLayout.voiceLayouts) {
          measureLayout.voiceLayouts = measureLayout.voiceLayouts.map((v) =>
            v.filter((n) => n !== nl),
          );
        }
      }
      measureLayout.noteLayouts = remainingNotes;
    }
  }

  // --- INTER-SYSTEM SKYLINE PROFILE (SKY-1) ---
  const SKYLINE_BINS = 32;
  const topSkyline = new Array<number>(SKYLINE_BINS).fill(0);
  const bottomSkyline = new Array<number>(SKYLINE_BINS).fill(0);
  const spanWidth = Math.max(1, width);
  const binIndex = (px: number): number =>
    Math.min(SKYLINE_BINS - 1, Math.max(0, Math.floor(((px - x) / spanWidth) * SKYLINE_BINS)));

  const topEntry = stavesWithExtents[0];
  const topStaffLayout = staffLayouts[0];

  if (topEntry && topStaffLayout) {
    const topLs = config.staffLineSpacing * (topEntry.staff.sizeScale ?? 1);

    for (let i = 0; i < topStaffLayout.measureLayouts.length; i++) {
      const ml = topStaffLayout.measureLayouts[i];
      if (!ml || ml.width <= 0) continue;

      const inkTop = topEntry.extents.measureInkTop[i] ?? [];
      const curveSlices = topEntry.extents.measureCurveSlices[i] ?? [];
      const S = Math.max(inkTop.length, curveSlices.length, 1);

      const md = score.measureMetadata[measureStartIndex + i];
      const hasRoadmap = (md?.roadmapDirections ?? []).length > 0;
      const marks = [
        md?.systemText ? { reserve: 15, band: SYSTEM_TEXT_BAND, liftsAbove: 9 } : undefined,
        md?.volta ? { reserve: 8, band: VOLTA_BAND, liftsAbove: 5 } : undefined,
        md?.tempo ? { reserve: 11, band: TEMPO_BAND, liftsAbove: 9 } : undefined,
        md?.rehearsalMark ? { reserve: 16, band: REHEARSAL_BAND, liftsAbove: 10 } : undefined,
        hasRoadmap ? { reserve: 16, band: ROADMAP_BAND, liftsAbove: 10 } : undefined,
      ].filter((m) => m !== undefined);

      let openingMarkPos = 4;
      let voltaPos = 4;

      if (marks.length > 0) {
        const markSpanSlices = Math.ceil(MARK_SPAN_QUARTERS / SLICE_QUARTERS);
        const underMarks = inkTop.slice(0, markSpanSlices);
        const curvesUnder = curveSlices.slice(0, markSpanSlices);
        const inkUnderMark = Math.max(
          4,
          ...underMarks.filter(Number.isFinite),
          ...curvesUnder.filter(Number.isFinite),
        );

        if (marks.length === 1) {
          const lift = Math.max(0, inkUnderMark - marks[0].liftsAbove);
          openingMarkPos = marks[0].reserve + lift;
          if (md?.tempo) openingMarkPos = Math.max(openingMarkPos, TEMPO_REACH + lift);
        } else {
          const stack = 4 + STACK_BASE_AIR + marks.reduce((a, m) => a + m.band, 0);
          const lift = Math.max(0, inkUnderMark - Math.min(...marks.map((m) => m.liftsAbove)));
          openingMarkPos = stack + lift;
          if (md?.tempo) openingMarkPos = Math.max(openingMarkPos, TEMPO_REACH + lift);
        }

        if (md?.volta) {
          const liftAll = Math.max(0, Math.max(4, ...inkTop.filter(Number.isFinite)) - 5);
          voltaPos = 8 + liftAll;
        }
      }

      const markSlices = Math.ceil(MARK_SPAN_QUARTERS / SLICE_QUARTERS);

      for (let k = 0; k < S; k++) {
        const sx1 = ml.x + (k / S) * ml.width;
        const sx2 = ml.x + ((k + 1) / S) * ml.width;
        let pos = Math.max(4, inkTop[k] ?? 4, curveSlices[k] ?? 4);

        if (topEntry.extents.chordRowTop !== undefined) {
          pos = Math.max(pos, topEntry.extents.chordRowTop);
        }
        if (voltaPos > 4) {
          pos = Math.max(pos, voltaPos);
        }
        if (k < markSlices && openingMarkPos > 4) {
          pos = Math.max(pos, openingMarkPos);
        }

        const reservePx = Math.max(0, ((pos - 4) * topLs) / 2);
        const b1 = binIndex(sx1);
        const b2 = binIndex(sx2);

        for (let b = b1; b <= b2; b++) {
          topSkyline[b] = Math.max(topSkyline[b], reservePx);
        }
      }
    }
  }

  const bottomEntry = stavesWithExtents[stavesWithExtents.length - 1];
  const bottomStaffLayout = staffLayouts[staffLayouts.length - 1];

  if (bottomEntry && bottomStaffLayout) {
    const bottomLs = config.staffLineSpacing * (bottomEntry.staff.sizeScale ?? 1);

    for (let i = 0; i < bottomStaffLayout.measureLayouts.length; i++) {
      const ml = bottomStaffLayout.measureLayouts[i];
      if (!ml || ml.width <= 0) continue;

      const inkBottom = bottomEntry.extents.measureInkBottom[i] ?? [];
      const lyricRow = bottomEntry.extents.measureLyricRow?.[i];
      const pedalRow = bottomEntry.extents.pedalRowBottom;
      const hasPedalHere = bottomEntry.extents.measureHasPedal?.[i] ?? true;
      const S = Math.max(inkBottom.length, 1);

      for (let k = 0; k < S; k++) {
        const sx1 = ml.x + (k / S) * ml.width;
        const sx2 = ml.x + ((k + 1) / S) * ml.width;
        let pos = Math.min(-4, inkBottom[k] ?? -4);

        if (lyricRow !== undefined) {
          pos = Math.min(pos, lyricRow);
        }
        if (pedalRow !== undefined && hasPedalHere) {
          pos = Math.min(pos, pedalRow);
        }

        const reservePx = Math.max(0, ((-pos - 4) * bottomLs) / 2);
        const b1 = binIndex(sx1);
        const b2 = binIndex(sx2);

        for (let b = b1; b <= b2; b++) {
          bottomSkyline[b] = Math.max(bottomSkyline[b], reservePx);
        }
      }
    }
  }

  return {
    y,
    height: currentY - y - staffMargin,
    staffLayouts,
    measureStartIndex,
    measuresInSystem,
    // How far the music reaches past the outer staff lines at each end, so the page can
    // separate one system from the next by what is actually there.
    legroom: lastLegroom,
    headroom: stavesWithExtents[0]?.extents.headroom ?? 0,
    overhang: stavesWithExtents[0]?.extents.overhang ?? 0,
    topSkyline,
    bottomSkyline,
  };
}

/**
 * The same system moved down by `dy`, without laying it out again.
 *
 * A system's layout depends on its `y` only by translation, and only these fields hold an
 * absolute y: the system's and each staff's `y`, and each note's `y`, stem ends, notehead
 * `y`s and `restUnderBeamBaseY` (written by the renderer). `test/layouts/TranslateSystem.test.ts`
 * holds that to account: across the test scores, translating a system must give exactly what
 * laying it out at the new y gives. An edit that changes a system's height moves every system
 * below it, and before this each of those was laid out again (all 76 systems of a long score
 * for one pitch change at the top).
 *
 * Returns undefined for a system it cannot vouch for — ossia and divisi staves carry their own
 * nested measure layouts, which no test score exercises — so the caller lays that one out.
 * The result is new objects throughout (the cached system stays as it was, and repaints
 * compare systems by identity); the model (`staff`, `noteSet`, `note`…) is shared.
 */
export function translateStaffSystemLayout(
  system: StaffSystemLayout,
  dy: number,
): StaffSystemLayout | undefined {
  if (
    system.staffLayouts.some((sl) =>
      sl.measureLayouts.some((ml) => ml.ossiaMeasureLayout || ml.divisiMeasureLayout),
    )
  ) {
    return undefined;
  }

  const moved = new Map<NoteLayout, NoteLayout>();

  const moveNote = (nl: NoteLayout): NoteLayout => {
    let copy = moved.get(nl);

    if (!copy) {
      copy = {
        ...nl,
        y: nl.y + dy,
        stemTopY: nl.stemTopY + dy,
        stemBottomY: nl.stemBottomY + dy,
        noteheadLayouts: nl.noteheadLayouts.map((head) => ({ ...head, y: head.y + dy })),
        ...(nl.restUnderBeamBaseY !== undefined
          ? { restUnderBeamBaseY: nl.restUnderBeamBaseY + dy }
          : {}),
      };
      moved.set(nl, copy);
    }
    return copy;
  };

  return {
    ...system,
    y: system.y + dy,
    staffLayouts: system.staffLayouts.map((sl) => ({
      ...sl,
      y: sl.y + dy,
      measureLayouts: sl.measureLayouts.map((ml) => ({
        ...ml,
        voiceLayouts: ml.voiceLayouts.map((voice) => voice.map(moveNote)),
        noteLayouts: ml.noteLayouts.map(moveNote),
      })),
    })),
  };
}
