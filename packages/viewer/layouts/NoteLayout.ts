import { Note, Pitch } from '../models';
import { NoteSet } from '../models/NoteSet';
import {
  Accidental,
  AccidentalDisplay,
  Articulation,
  Clef,
  Duration,
  NoteheadShape,
  Ornament,
  StemDirection,
  printedAccidental,
} from '../models/types';
import { accidentalAdvanceSpaces, accidentalInkSpaces } from '../rendering/glyphs/AccidentalGlyphs';
import { noteheadExtents } from '../rendering/glyphs/NoteGlyphs';
import { ENGRAVING_DEFAULTS } from '../rendering/glyphs/engravingDefaults';
import { SMUFL, smuflAdvanceSpaces } from '../rendering/glyphs/smufl';
import { isMusicFontReady } from '../rendering/musicFont';

export interface NoteLayout {
  noteSet: NoteSet; // Renamed from note to noteSet
  x: number;
  y: number; // Repositioned center or average Y
  stemX: number;
  stemTopY: number;
  stemBottomY: number;
  stemDirection: StemDirection;
  noteheadLayouts: NoteheadLayout[];
  clef: Clef;
  /** Lines on the staff this note sits on — ledger line geometry is derived from it. */
  lineCount: number;
  voiceIndex: number;
  activeVoices: number;
  noteIndex: number;
  measureIndex?: number;
  staffIndex?: number;
  /**
   * This rest is the whole of its voice's bar.
   *
   * A bar's rest is a statement about the bar rather than an event inside it, so it is
   * centred — and drawn with the semibreve rest whatever the metre (Gould p. 160). Only the
   * centring was done: a silent bar of 3/8 was set with a dotted crotchet rest, which reads
   * as a rest that happens to fill the bar rather than as the bar's own.
   */
  isWholeBarRest?: boolean;
  /**
   * A rest moved right of the chord it would have collided with (Gould p. 50): the x of the
   * column it belongs to. What is placed against that moment — a mid-bar clef — goes by it.
   */
  displacedFromX?: number;
  /**
   * This rest is not printed: every voice of the staff rests here for the same length, and the
   * voice named prints the one rest that stands for all of them (`RUL-R1`). The layout stays
   * so that selection and playback still see this voice's rest.
   */
  restSharedWithVoice?: number;
  /**
   * The secondary beams stop before this note and start again on it; only the first beam
   * carries across. Set at a beat the group is beamed over, and wherever the writer asked for
   * a break (`RUL-B1`).
   */
  breaksSecondaryBeams?: boolean;
  /**
   * Where the layout put a rest inside a beamed group, before the renderer moved it clear of
   * the beam. Kept so that every repaint starts from the same place.
   */
  restUnderBeamBaseY?: number;
  /**
   * Articulations suppressed because another voice on the staff at this onset
   * already provides them (e.g. unison notehead or single staff-wide fermata).
   */
  suppressedArticulations?: Articulation[];
}

export interface NoteheadLayout {
  note: Note;
  y: number;
  x: number; // Absolute X position adjusted for collisions (seconds)
  staffPosition: number;
  accidentalX?: number;
  /**
   * What the bar's context says this note should print — `null` for none, absent when nothing
   * decided. It is not the last word: `printedAccidental` weighs it against what the source
   * asked for outright.
   */
  resolvedAccidental?: Accidental | null;
  /**
   * The printed sign is a courtesy the layout added (`RUL-A1`), not one the bar requires, and
   * is set in parentheses like any cautionary accidental.
   */
  courtesyAccidental?: boolean;
}

/** How a courtesy accidental is drawn when its note asks for nothing of its own. */
export const COURTESY_ACCIDENTAL_DISPLAY: AccidentalDisplay = {
  cautionary: true,
  parenthesized: true,
};

/**
 * The enclosure a note's printed sign is drawn with: what the source asked for, or the
 * parentheses of a courtesy sign. Everything that reserves room for the sign and everything
 * that draws it reads this, so the two agree.
 */
export function accidentalDisplayOf(item: {
  note: Note;
  courtesyAccidental?: boolean;
}): AccidentalDisplay | undefined {
  return (
    item.note.accidentalDisplay ??
    (item.courtesyAccidental ? COURTESY_ACCIDENTAL_DISPLAY : undefined)
  );
}

/** The air between a chord's leftmost notehead edge and the accidental column nearest it, in staff spaces. */
export const ACCIDENTAL_CHORD_CLEARANCE = 0.25;

/** The air between a ledger line's left end and the accidental column nearest it, in staff spaces. */
const ACCIDENTAL_LEDGER_CLEARANCE = 0.15;

/** Clear air between two accidentals sharing a column, in staff spaces. */
const ACCIDENTAL_STACK_AIR = 0.15;

/**
 * Anything that can be given an accidental column: its pitch on the staff, and enough to say
 * which sign it prints. `NoteheadLayout` satisfies this as it stands.
 */
export interface AccidentalColumnItem {
  staffPosition: number;
  note: Note;
  resolvedAccidental?: Accidental | null;
  courtesyAccidental?: boolean;
}

/** The sign an item will actually print — a sharp where nothing says otherwise. */
function signOf(item: AccidentalColumnItem): Accidental {
  return printedAccidental(item.note, item.resolvedAccidental) ?? Accidental.Sharp;
}

/**
 * Sort a chord's accidentals into columns to the left of it.
 *
 * Zig-zag staggering (Gould *Behind Bars* p. 91): the outermost note takes the column nearest
 * the chord, then as many others as will fit beside it, working inward from the far end. Two
 * accidentals clear each other from a sixth apart — five staff steps.
 *
 * Shared with the spacing pass, which has to reserve exactly the room this will use: a flat
 * allowance of one and a bit spaces for "the chord has an accidental" is right for one sign
 * and short by a whole column for two, and the second column is then written over whatever
 * stands to the left of the chord.
 */
export function packAccidentalColumns<T extends AccidentalColumnItem>(
  items: T[],
): { columnOf: Map<T, number>; columnOffsets: number[]; totalSpaces: number } {
  const toAssign = [...items].sort((a, b) => b.staffPosition - a.staffPosition);
  const columnOf = new Map<T, number>();
  let columnCount = 0;

  /**
   * Whether two signs can share a column: the upper one's ink has to finish above the lower
   * one's, with a little air between.
   *
   * A flat count of staff steps cannot say this, because the signs are not the same height. A
   * sixth apart clears two flats — a flat sits almost wholly above the note it alters — and
   * leaves two sharps a quarter space inside one another, which is what Albéniz's chords were
   * printing. Measuring the glyphs answers both.
   */
  const clearOf = (upper: T, lower: T): boolean => {
    const separation = Math.abs(upper.staffPosition - lower.staffPosition) / 2;
    const above = accidentalInkSpaces(signOf(upper));
    const below = accidentalInkSpaces(signOf(lower));

    return separation >= above.bottom - below.top + ACCIDENTAL_STACK_AIR;
  };

  while (toAssign.length > 0) {
    const colItems: T[] = [];

    const highest = toAssign.shift()!;
    colItems.push(highest);
    columnOf.set(highest, columnCount);

    for (let i = toAssign.length - 1; i >= 0; i--) {
      const candidate = toAssign[i];
      const fits = colItems.every((assigned) =>
        assigned.staffPosition > candidate.staffPosition
          ? clearOf(assigned, candidate)
          : clearOf(candidate, assigned),
      );

      if (fits) {
        colItems.push(candidate);
        columnOf.set(candidate, columnCount);
        toAssign.splice(i, 1);
      }
    }
    columnCount++;
  }

  // Column widths follow the accidental actually in each column, rather than one flat step for
  // all of them: a flat and a double-sharp are visibly narrower than a sharp, and a double-flat
  // is half again as wide. A column is as wide as its widest occupant.
  const columnWidths = new Map<number, number>();

  items.forEach((item) => {
    const column = columnOf.get(item) ?? 0;
    columnWidths.set(
      column,
      Math.max(
        columnWidths.get(column) ?? 0,
        accidentalWidth(signOf(item), accidentalDisplayOf(item)),
      ),
    );
  });

  /**
   * Distance from the chord's accidental edge (leftmost notehead edge minus chord clearance)
   * to each column's sign centre, in staff spaces.
   *
   * Because each sign is centred on its offset, column 0 stands half its own width off the
   * clearance line — keeping the air between the sign's right edge and the notehead uniform
   * across narrow signs (natural, quarter-tones) and wide ones (double flat, cautionary).
   * Each further column steps half the width of the column before and half its own.
   */
  const columnOffsets: number[] = [];

  for (let column = 0; column < columnCount; column++) {
    const width = columnWidths.get(column) ?? 0;
    columnOffsets[column] =
      column === 0
        ? width / 2
        : columnOffsets[column - 1] + ((columnWidths.get(column - 1) ?? 0) + width) / 2;
  }

  const lastWidth = columnCount === 0 ? 0 : (columnWidths.get(columnCount - 1) ?? 0);

  return {
    columnOf,
    columnOffsets,
    totalSpaces:
      columnCount === 0
        ? 0
        : ACCIDENTAL_CHORD_CLEARANCE + columnOffsets[columnCount - 1] + lastWidth / 2,
  };
}

export interface CalculateNoteLayoutOptions {
  noteSet: NoteSet;
  x: number;
  staffY: number;
  staffLineSpacing: number;
  clef: Clef;
  lineCount?: number;
  voiceIndex?: number;
  noteIndex?: number;
  measureIndex?: number;
  stemXOffset?: number;
  stemYOffset?: number;
  forcedStemDirection?: StemDirection;
  /** Per-note accidental decisions for the whole bar; see `resolveMeasureAccidentals`. */
  resolvedAccidentals?: Map<Note, Accidental | null>;
  /** The notes whose printed sign is a courtesy; see `courtesyAccidentalNotes`. */
  courtesyAccidentals?: ReadonlySet<Note>;
  graceNoteScale?: number;
  cueNoteScale?: number;
  activeVoices?: number;
  staffIndex?: number;
}

/**
 * How much horizontal room an accidental needs, in staff spaces.
 *
 * Roughly the engraved glyph widths plus a little air. One flat step for every kind — as this
 * used to use — gives a flat the same slot as a sharp and squeezes a double-flat.
 */
function accidentalWidth(accidental: Accidental, display?: AccidentalDisplay): number {
  const enclosed = !!display?.cautionary || !!display?.parenthesized || !!display?.bracketed;

  // Where the font is drawing the sign, its own advance is the width to reserve — the two
  // disagree by enough to matter: a natural is a third narrower than the hand-drawn one and a
  // double flat is wider.
  if (isMusicFontReady()) {
    const advance = accidentalAdvanceSpaces(accidental);

    if (advance !== undefined) {
      const enclosureWidth =
        (smuflAdvanceSpaces(SMUFL.accidentalParensLeft) +
          smuflAdvanceSpaces(SMUFL.accidentalParensRight) +
          0.2) *
        (enclosed ? 1 : 0);

      return advance + enclosureWidth;
    }
  }

  let width: number;

  switch (accidental) {
    case Accidental.TripleFlat:
      width = 1.95;
      break;
    case Accidental.TripleSharp:
      width = 1.6;
      break;
    case Accidental.DoubleFlat:
      width = 1.4;
      break;
    case Accidental.DoubleSharp:
      width = 0.8;
      break;
    case Accidental.Flat:
    case Accidental.QuarterFlat:
      width = 0.85;
      break;
    case Accidental.ThreeQuartersFlat:
      width = 1.4;
      break;
    case Accidental.Natural:
      width = 0.9;
      break;
    case Accidental.ThreeQuartersSharp:
      width = 1.3;
      break;
    default:
      width = 1.0; // Sharp, and anything unrecognised
  }

  // Parentheses or brackets add a glyph either side.
  return enclosed ? width + 0.7 : width;
}

/**
 * Where a file's `display-step` puts a rest, in staff positions, or undefined if it leaves the
 * rest to us.
 *
 * Shared with the system layout's reserve, which has to know how far a placed rest reaches: a
 * snare part's upper-voice rests written at C6 stand three spaces over its one line, and
 * skipping them — they carry no pitch — let the dynamic under the staff above be set on them.
 */
export function fileRestStaffPosition(note: Note, clef: Clef): number | undefined {
  const display = note.restDisplay;
  if (display?.displayStep === undefined || display.displayOctave === undefined) return undefined;

  const diatonicToChromatic = [0, 2, 4, 5, 7, 9, 11];
  const midi = (display.displayOctave + 1) * 12 + diatonicToChromatic[display.displayStep];
  return new Pitch(midi, display.displayStep, 0, display.displayOctave).getStaffPosition(clef);
}

/** How many spaces past its outer line a file may set a rest before we stop believing it. */
const FILE_REST_MAX_REACH = 4;

/**
 * Where a file's `default-y` puts a rest, in spaces below the staff's middle line (negative is
 * up), or undefined if it gives none we can use.
 *
 * MusicXML measures a note's `default-y` in tenths up from the staff's *top* line, not its
 * middle: MuseScore's rest on the middle line of five is written -20. Read from the middle,
 * every such rest stood two spaces low.
 *
 * Some exporters measure it from the top of the system instead, so each staff's rests carry
 * the height of every staff above them: *Robin Hood opening scene* gives its horn's rests -90
 * and its piano's -350, and read as written they stood a staff or more below their own. A rest
 * belongs to the staff it is written on, so a position further out than any rest is set is
 * not taken as one; the rest is placed as if the file had said nothing.
 */
export function fileRestOffsetSpaces(note: Note, lineCount: number): number | undefined {
  const display = note.restDisplay;
  const defaultY = display?.defaultY;
  const relativeY = display?.relativeY;
  const hasDefault = defaultY !== undefined && Number.isFinite(defaultY);
  const hasRelative = relativeY !== undefined && Number.isFinite(relativeY);
  if (!hasDefault && !hasRelative) return undefined;

  const halfHeight = (Math.max(1, lineCount) - 1) / 2;
  const tenths = (hasDefault ? defaultY : 0) + (hasRelative ? relativeY : 0);
  const offset = -halfHeight - tenths / 10;

  return Math.abs(offset) <= halfHeight + FILE_REST_MAX_REACH ? offset : undefined;
}

/**
 * Whether a file positioned a rest itself — by `display-step`, or by a `default-y` we believe —
 * so the layout leaves it where it was put rather than moving it by its own rules.
 */
export function restPlacedByFile(note: Note | undefined, lineCount: number): boolean {
  if (!note) return false;
  return (
    note.restDisplay?.displayStep !== undefined ||
    fileRestOffsetSpaces(note, lineCount) !== undefined
  );
}

/**
 * Where a notehead sits on its staff, in half spaces from the middle line.
 *
 * A one-line percussion staff puts every head on the line whatever pitch the file gave it. The
 * layout has to read it the same way as the drawing: measured from the pitch, *Brindisi*'s
 * snare drum was reckoned a space and a half below where its stems and accents stood, and the
 * staff above was set onto them.
 */
/**
 * Where a rest of one voice stands, as a y offset from the staff's middle (negative is up).
 *
 * A semibreve rest hangs from a line and a minim rest sits on one; that is the only thing that
 * tells the two blocks apart (Gould p. 160). On five lines the semibreve hangs from the fourth
 * and the minim sits on the third, the middle. A staff with fewer lines has to find its own: a
 * one-line staff hangs the one and sits the other on its line, and a two-line staff — whose
 * middle is a space — hangs the semibreve from the top line and sits the minim on the bottom.
 * Measured from the middle for five lines, the semibreve on a two-line staff hung half a space
 * clear of the top line and read as a minim rest above the staff.
 */
export function restLineOffset(duration: Duration, lineCount: number, ls: number): number {
  if (duration === Duration.Whole || duration === Duration.Breve || duration === Duration.Longa) {
    if (lineCount === 1) return 0;
    if (lineCount === 2) return -ls * 0.5;
    return -ls;
  }
  if (duration === Duration.Half && lineCount === 2) return ls * 0.5;
  return 0;
}

export function headStaffPosition(pitch: Pitch, clef: Clef, lineCount: number): number {
  return clef === Clef.Percussion && lineCount === 1 ? 0 : pitch.getStaffPosition(clef);
}

/**
 * Where a head's accidentals are measured from: its actual left edge, pushed out further when
 * the head carries a ledger line so the sign clears the ledger line rather than letting the
 * line pierce it.
 *
 * `nh.x` is a head's centre, so adding `noteheadExtents(...).left` gives the left edge of the
 * glyph whatever its duration or shape (quarter, semibreve, displaced second).
 */
export function accidentalEdgeOf(
  nh: { x: number; staffPosition?: number; note: { duration: Duration; notehead?: NoteheadShape } },
  ls: number,
  lineCount: number = 5,
): number {
  const headLeft =
    nh.x + noteheadExtents(nh.note.duration, nh.note.notehead ?? NoteheadShape.Normal, ls).left;
  const firstLedger = lineCount + 1;

  if (nh.staffPosition !== undefined && Math.abs(nh.staffPosition) >= firstLedger) {
    const ledgerExtra = Math.max(
      0,
      ENGRAVING_DEFAULTS.legerLineExtension +
        ACCIDENTAL_LEDGER_CLEARANCE -
        ACCIDENTAL_CHORD_CLEARANCE,
    );
    return headLeft - ledgerExtra * ls;
  }
  return headLeft;
}

export function calculateNoteLayout(options: CalculateNoteLayoutOptions): NoteLayout {
  const {
    noteSet,
    x,
    staffY,
    staffLineSpacing,
    clef,
    lineCount = 5,
    voiceIndex = 0,
    noteIndex = 0,
    measureIndex,
    stemXOffset = 0,
    stemYOffset = 0,
    forcedStemDirection,
    resolvedAccidentals,
    courtesyAccidentals,
    graceNoteScale = 0.7,
    cueNoteScale = 0.8,
    activeVoices = 1,
    staffIndex,
  } = options;
  const noteheads: NoteheadLayout[] = [];
  const notes = noteSet.notes;
  const firstNote = notes[0];
  const isGrace = notes.length > 0 && notes[0].isGrace;
  const isCue = notes.length > 0 && !!notes[0].isCue;
  const noteScale = isGrace ? graceNoteScale : isCue ? cueNoteScale : 1;

  /**
   * `ls` is the note's own size; `staffLs` is the staff's.
   *
   * They are the same for an ordinary note and differ for a grace or cue note, which is drawn
   * smaller on a staff that has not changed. Everything belonging to the note — its head, its
   * stem, the offsets that attach one to the other — scales. Nothing belonging to the *staff*
   * does: a staff position is a position on those five lines, and a grace note sits on the
   * same line as anything else of its pitch.
   *
   * These were one variable, so a grace note's pitch was scaled along with its size and it
   * was drawn 30% of the way from its true position toward the middle line — a grace E6 came
   * out below a full-size D6, and the error grew the further from the middle line it sat.
   */
  const ls = staffLineSpacing * noteScale;
  const staffLs = staffLineSpacing;

  // Calculate vertical positions and staff positions for all notes
  let minStaffPos = Infinity;
  let maxStaffPos = -Infinity;
  let _avgStaffPos = 0;

  notes.forEach((note) => {
    let staffPos = 0;

    if (clef === Clef.Tab && note.string !== undefined) {
      staffPos = lineCount - 1 - 2 * (note.string - 1);
    } else if (note.pitch && !note.isRest) {
      staffPos = headStaffPosition(note.pitch, clef, lineCount);
    }
    // Rests are placed further down, in the `avgY` block: the guard below drops them from
    // `noteheads`, so anything computed for one here would be discarded.

    if (!note.isRest) {
      minStaffPos = Math.min(minStaffPos, staffPos);
      maxStaffPos = Math.max(maxStaffPos, staffPos);
      _avgStaffPos += staffPos;

      const y = staffY - (staffPos * staffLs) / 2;

      noteheads.push({
        note,
        y,
        x, // Will be adjusted for seconds below
        staffPosition: staffPos,
        resolvedAccidental: resolvedAccidentals?.get(note),
        courtesyAccidental: courtesyAccidentals?.has(note) || undefined,
      });
    }
  });

  if (notes.length > 0 && !notes[0].isRest) {
    _avgStaffPos /= notes.length;
  }

  // Determine stem direction
  let stemDirection: StemDirection = forcedStemDirection || StemDirection.Up;

  if (!forcedStemDirection) {
    if (activeVoices > 1) {
      // Voices 1 & 3 (indices 0, 2) point Up; Voices 2 & 4 (indices 1, 3) point Down (Behind Bars pp. 49-61)
      stemDirection = voiceIndex % 2 === 0 ? StemDirection.Up : StemDirection.Down;
    } else {
      // Single voice. The direction is set by the note *furthest from the middle line*, not
      // by the chord's average position (Behind Bars) — the two disagree whenever a chord is
      // lopsided, e.g. positions -6/1/2/3 average to the middle line but reach a sixth below
      // it and only a third above, so the stem belongs up. A tie goes down.
      const reachAbove = noteheads.length > 0 ? maxStaffPos : 0;
      const reachBelow = noteheads.length > 0 ? -minStaffPos : 0;

      stemDirection = reachAbove >= reachBelow ? StemDirection.Down : StemDirection.Up;

      // Special case for rests in single voice (usually up)
      if (noteSet.isRest) {
        stemDirection = StemDirection.Up;
      }

      // Gould p. 126: Grace notes are usually placed with stems pointing upwards
      if (isGrace) {
        stemDirection = StemDirection.Up;
      }
    }
  }

  // Handle seconds (adjacent notes collision)
  // Sort by pitch (staff position) ascending
  noteheads.sort((a, b) => a.staffPosition - b.staffPosition);

  // Group into clusters of seconds
  const clusters: NoteheadLayout[][] = [];

  if (noteheads.length > 0) {
    let currentCluster: NoteheadLayout[] = [noteheads[0]];

    for (let i = 1; i < noteheads.length; i++) {
      const prev = noteheads[i - 1];
      const curr = noteheads[i];

      if (Math.abs(curr.staffPosition - prev.staffPosition) === 1) {
        currentCluster.push(curr);
      } else {
        clusters.push(currentCluster);
        currentCluster = [curr];
      }
    }
    clusters.push(currentCluster);
  }

  // Apply shifts for seconds
  // Standard Rule: Lower note on LEFT, Higher note on RIGHT.
  // Stem UP: Main column is LEFT. Shifted column is RIGHT.
  // Stem DOWN: Main column is RIGHT. Shifted column is LEFT.
  const noteWidth = ls * 1.1; // Approximate notehead width

  clusters.forEach((cluster) => {
    if (cluster.length > 1) {
      cluster.forEach((nh, index) => {
        // The note at the stem end stays in normal position and the cluster alternates away
        // from it, so the alternation is counted from the bottom for an up stem and from the
        // top for a down stem. Counting from the bottom in both — as this did — comes out
        // right for a two-note cluster and mirrored for any odd-sized one, putting the outer
        // notes on the far side of the stem.
        const stepsFromStemEnd =
          stemDirection === StemDirection.Up ? index : cluster.length - 1 - index;

        if (stepsFromStemEnd % 2 === 0) return; // Normal position

        nh.x = stemDirection === StemDirection.Up ? x + noteWidth : x - noteWidth;
      });
    }
  });

  // Calculate Stem Start/End - Use configurable stemXOffset instead of hardcoded 0.5
  const stemStartX =
    x + (stemDirection === StemDirection.Up ? ls * stemXOffset : -ls * stemXOffset);

  let stemTopY = staffY; // Default center
  let stemBottomY = staffY;

  const performStemming =
    !noteSet.isRest &&
    noteSet.duration !== Duration.Whole &&
    noteSet.duration !== Duration.Breve &&
    noteSet.duration !== Duration.Longa;

  if (performStemming && noteheads.length > 0) {
    const highestNoteY = Math.min(...noteheads.map((nh) => nh.y));
    const lowestNoteY = Math.max(...noteheads.map((nh) => nh.y));

    // Standard length
    // One octave — the conventional length (Behind Bars). Applies to almost every note on
    // the page, so the old 3.25 read as very slightly undersized throughout.
    let stemLength = ls * 3.5;
    if (isGrace) stemLength = ls * 3.0; // Slightly shorter relatively for grace notes
    // Adjust for duration flags
    if (noteSet.duration === Duration.ThirtySecond) stemLength += ls * 0.5;
    else if (noteSet.duration === Duration.SixtyFourth) stemLength += ls * 1.5;
    else if (noteSet.duration === Duration.OneHundredTwentyEighth) stemLength += ls * 2.5;
    else if (noteSet.duration === Duration.TwoHundredFiftySixth) stemLength += ls * 3.5;

    // Behind Bars p. 225: single-stem tremolo strokes lengthen the stem when combined with
    // flags/beams or 4+ strokes so the slashes fit cleanly between notehead and flag/beam.
    stemLength += ls * singleStemTremoloExtraSpaces(noteSet.duration, noteSet.notes[0]?.ornament);
    const stemLengthDelta = noteSet.notes[0]?.stemLengthDelta ?? 0;

    if (stemLengthDelta !== 0) {
      stemLength = Math.max(ls * 1.5, stemLength + stemLengthDelta * ls);
    }

    if (stemDirection === StemDirection.Up) {
      // Up: Attach to right side of notehead.
      // Start at bottom of bottom note (excluding shifted seconds?)
      // Actually standard stems start at the notehead on the "correct" side.
      // Correct side for Up is Left (Lowest note).
      // So lowestNoteY is correct.
      // For stem-up, positive offset moves stem UP (away from notehead), so subtract
      stemBottomY = lowestNoteY + ls * 0.1 - ls * stemYOffset;
      stemTopY = highestNoteY - stemLength - ls * stemYOffset;

      // Feature: Stem must reach middle line (staffY)
      if (stemTopY > staffY && !isGrace) {
        stemTopY = staffY;
      }
    } else {
      // Down: Attach to left side of notehead.
      // Correct side for Down is Right (Highest note).
      // So highestNoteY is correct.
      // For stem-down, positive offset moves stem DOWN (away from notehead), so add
      stemTopY = highestNoteY - ls * 0.1 + ls * stemYOffset;
      stemBottomY = lowestNoteY + stemLength + ls * stemYOffset;

      // Feature: Stem must reach middle line (staffY)
      if (stemBottomY < staffY && !isGrace) {
        stemBottomY = staffY;
      }
    }
  }

  let avgY = staffY;

  if (noteheads.length > 0) {
    avgY = noteheads.reduce((sum, nh) => sum + nh.y, 0) / noteheads.length;
  } else if (noteSet.isRest) {
    const placedAt = firstNote ? fileRestStaffPosition(firstNote, clef) : undefined;
    const fileOffset = firstNote ? fileRestOffsetSpaces(firstNote, lineCount) : undefined;

    if (placedAt !== undefined) {
      avgY = staffY - (placedAt * staffLs) / 2;
    } else if (fileOffset !== undefined) {
      avgY = staffY + fileOffset * staffLs;
    } else if (activeVoices > 1) {
      // In polyphony a rest moves off centre so the reader can tell whose it is, by about a
      // space — it stays inside the staff, where it still reads as that voice's rest.
      // Displacing it clear of the staff (this used to reach ±6, a space above the top line)
      // makes it read as an above-staff mark instead, and costs the system headroom it does
      // not need. Voices alternate up and down, stepping outward a space at a time.
      const magnitude = 2 + Math.floor(voiceIndex / 2) * 2;
      const isUpper = forcedStemDirection
        ? forcedStemDirection === StemDirection.Up
        : voiceIndex % 2 === 0;
      const restStaffPos = isUpper ? magnitude : -magnitude;

      avgY = staffY - (restStaffPos * staffLs) / 2;
    } else {
      // Monophony specific placements so drawRest can use a unified Y logic
      // A semibreve hangs from its line, a minim sits on its line, the rest are centred.
      avgY = staffY + restLineOffset(noteSet.duration, lineCount, staffLs);
    }
    stemTopY = avgY;
    stemBottomY = avgY;
  }

  // Accidental staggering logic for chords
  // Only the accidentals that will actually be drawn get a column. Reserving one for a
  // suppressed accidental would leave a gap where nothing is printed — so this asks the same
  // question the renderer will ask, rather than a restatement of it that can fall out of step.
  const notesWithAccidentals = noteheads.filter(
    (nh) => printedAccidental(nh.note, nh.resolvedAccidental) !== undefined,
  );

  if (notesWithAccidentals.length > 0) {
    const layoutLs = ls;
    const { columnOf, columnOffsets } = packAccidentalColumns(notesWithAccidentals);

    // Accidentals sit to the left of the *chord*, not of each notehead, so the columns are
    // measured from the chord's left edge. Measuring from `x` — the note group's origin —
    // left a notehead displaced across the stem by a second sitting on top of its own
    // accidental, because the displacement never reached the accidental.
    //
    // Each head by its own width. `nh.x` is a head's centre and the clearance assumes a black
    // head's half-width from it; a semibreve is half a space wider, so a displaced one reached
    // that much further left and sat on the accidental in front of it.
    const chordLeftX = Math.min(...noteheads.map((nh) => accidentalEdgeOf(nh, ls, lineCount)));

    notesWithAccidentals.forEach((nh) => {
      // Clearance between the chord and the first column.
      nh.accidentalX =
        chordLeftX - layoutLs * (ACCIDENTAL_CHORD_CLEARANCE + columnOffsets[columnOf.get(nh) ?? 0]);
    });
  }

  // Apply Placement attributes (default-x, default-y, relative-x, relative-y)
  // We ignore default-y and relative-y for now because they often cause broken layouts
  // when the exporter uses a different coordinate system or origin.
  /*
  const placement = firstNote?.placement;
  let finalX = x;
  let finalY = avgY;

  if (placement) {
    if (placement.defaultY !== undefined) {
      // relative to top line of staff (line 4)
      const topLineY = staffY - (lineCount - 1) * (fullLs / 2);
      finalY = topLineY - (placement.defaultY / 10) * fullLs;
    }
    if (placement.relativeY !== undefined) {
      finalY -= (placement.relativeY / 10) * fullLs;
    }
    if (placement.defaultX !== undefined) {
      // default-x is relative to measure left.
    }
    if (placement.relativeX !== undefined) {
      finalX += (placement.relativeX / 10) * fullLs;
    }

    // Update NoteheadLayouts and avgY
    const yDiff = finalY - avgY;
    const xDiff = finalX - x;
    noteheads.forEach((nh) => {
      nh.y += yDiff;
      nh.x += xDiff;
    });
    avgY = finalY;
    stemTopY += yDiff;
    stemBottomY += yDiff;
    stemStartX += xDiff;
  }
  */
  const finalX = x;
  const finalY = avgY;

  // Tablature hangs its rhythm below the staff on short, downward stems centred under the
  // fret number — there are no noteheads for a stem to attach to, and a stem running up
  // through the numbers would be unreadable.
  let tabStemX = stemStartX;
  let tabStemTop = stemTopY;
  let tabStemBottom = stemBottomY;
  let tabStemDirection = stemDirection;

  if (clef === Clef.Tab && performStemming) {
    const staffBottomY = staffY + ((lineCount - 1) * staffLs) / 2;
    tabStemDirection = StemDirection.Down;
    tabStemX = finalX;
    tabStemTop = staffBottomY + ls * 0.9;
    tabStemBottom = tabStemTop + ls * 2.2;
  }

  return {
    noteSet,
    x: finalX,
    y: finalY,
    stemX: tabStemX,
    stemTopY: tabStemTop,
    stemBottomY: tabStemBottom,
    stemDirection: tabStemDirection,
    noteheadLayouts: noteheads,
    clef,
    lineCount,
    voiceIndex,
    activeVoices,
    noteIndex,
    measureIndex,
    staffIndex,
  };
}

/**
 * Number of single-stem tremolo strokes carried by a note's ornament (`0` if none).
 */
export function singleStemTremoloStrokes(ornament?: Ornament): number {
  if (!ornament) return 0;
  if (ornament === Ornament.BuzzRoll) return 1;
  if (ornament === Ornament.Tremolo) return 3;
  const match = ornament.match(/^tremolo(?:-measured)?-(\d)$/);

  if (match) {
    return Math.max(1, Math.min(4, parseInt(match[1], 10) || 3));
  }
  return 0;
}

/**
 * Extra stem length (in staff spaces) needed to fit single-stem tremolo strokes alongside
 * any flags or beams (*Behind Bars*, p. 225).
 */
export function singleStemTremoloExtraSpaces(duration: Duration, ornament?: Ornament): number {
  const strokes = singleStemTremoloStrokes(ornament);
  if (strokes === 0) return 0;

  if (duration === Duration.Half || duration === Duration.Quarter) {
    return strokes >= 4 ? 0.5 : 0;
  }

  if (duration === Duration.Eighth) {
    return Math.max(0, strokes - 1) * 0.5;
  }

  if (
    duration === Duration.Sixteenth ||
    duration === Duration.ThirtySecond ||
    duration === Duration.SixtyFourth ||
    duration === Duration.OneHundredTwentyEighth ||
    duration === Duration.TwoHundredFiftySixth
  ) {
    return strokes * 0.5;
  }
  return 0;
}
