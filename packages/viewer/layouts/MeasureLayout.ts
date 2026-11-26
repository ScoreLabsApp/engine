import {
  CourtesyAccidentalContext,
  Measure,
  MeasureMetadata,
  NoteSet,
  courtesyAccidentalNotes,
  isSymbolicTimeSignature,
  metricPulseBoundaries,
  resolveMeasureAccidentals,
} from '../models';
import {
  Articulation,
  Clef,
  Duration,
  KeySignature,
  StemDirection,
  Syllabic,
  TimeSignature,
  printedAccidental,
  sameKeySignature,
} from '../models/types';
import { curveArchHeight } from '../rendering/TiePlacement';
import { restExtents } from '../rendering/glyphs/RestGlyphs';
import { keySignatureSpan } from '../rendering/glyphs/SignatureGlyphs';
import { LayoutConfig } from './LayoutConfig';
import {
  courtesySignatureGap,
  lyricFontOf,
  measureText,
  midSystemClefReserve,
  onsetSnapper,
  quantizeOnset,
  timeSignatureNumeralWidth,
} from './LayoutUtils';
import {
  ACCIDENTAL_CHORD_CLEARANCE,
  AccidentalColumnItem,
  NoteLayout,
  accidentalEdgeOf,
  calculateNoteLayout,
  packAccidentalColumns,
} from './NoteLayout';

/**
 * Layout information for a measure.
 */
export interface MeasureLayout {
  measure: Measure;
  x: number; // Left edge of measure
  width: number; // Total width
  voiceLayouts: NoteLayout[][]; // Layouts for each voice
  noteLayouts: NoteLayout[]; // For backward compatibility (flattened)
  measureNumber: number;
  measureIndex: number;
  /**
   * Where each moment of the bar stands: every onset any voice starts a note at, in quarters
   * from the barline, with the x its noteheads are centred on — and the bar's end, at the end
   * of its body. Sorted by onset, so x only grows. Every staff of a system shares one spacing,
   * which is what lets the playback cursor read it from any of them.
   */
  onsetColumns?: { onset: number; x: number }[];
  /** Stable UUID from the Measure model — use this to anchor annotations. */
  measureUuid: string;
  metadata?: MeasureMetadata;
  /**
   * The key this measure's signature change is leaving behind, when it makes one. The
   * naturals that cancel it are drawn from this; a measure that does not change key leaves
   * it unset.
   */
  cancelKeySignature?: KeySignature;

  headerConfig?: {
    clefX: number;
    keySigX: number;
    timeSigX: number;
  };
  courtesyConfig?: {
    clef?: Clef;
    keySignature?: KeySignature;
    timeSignature?: TimeSignature;
    clefX?: number;
    keySigX?: number;
    timeSigX?: number;
    totalWidth: number;
  };
  /**
   * Horizontal X positions for staff-local polymeter barlines when a part has an independent
   * bar length inside this system measure (*Behind Bars* pp. 180–181).
   */
  internalBarlineXs?: number[];
  /**
   * Layout for the auxiliary 0.75x ossia staff above this measure (*Behind Bars* pp. 556–559).
   */
  ossiaMeasureLayout?: MeasureLayout;
  /**
   * Layout for the companion divisi staff below this measure (*Behind Bars* pp. 502–508).
   */
  divisiMeasureLayout?: MeasureLayout;
}

/**
 * Returns all interactive NoteLayouts in a MeasureLayout, including any auxiliary ossia or
 * companion divisi staves attached to this measure.
 */
export function getAllMeasureNoteLayouts(ml: MeasureLayout): NoteLayout[] {
  if (!ml.ossiaMeasureLayout && !ml.divisiMeasureLayout) {
    return ml.noteLayouts;
  }

  const all = [...ml.noteLayouts];

  if (ml.ossiaMeasureLayout) {
    all.push(...ml.ossiaMeasureLayout.noteLayouts);
  }
  if (ml.divisiMeasureLayout) {
    all.push(...ml.divisiMeasureLayout.noteLayouts);
  }
  return all;
}

export interface MeasureSpacingData {
  headerWidth: number;
  components: {
    padding: number;
    clefWidth: number;
    keySigWidth: number;
    timeSigWidth: number;
  };
  onsetToX: Map<number, number>; // Relative to header end (0 = start of music body)
  courtesyWidths?: {
    /** Reserved *after* the closing barline: the warning key and time signature. */
    total: number;
    /** Reserved *before* it: the warning clef, with a gap on each side. */
    clefBlock: number;
    clef: number;
    keySig: number;
    timeSig: number;
  };
}

/**
 * Where the music of a measure stops — the closing barline, less anything drawn inside it.
 *
 * A warning clef at the end of a system is drawn before the barline, so it eats into the bar
 * rather than hanging past it; anything positioned from the end of the bar has to know that.
 */
function bodyRightX(x: number, width: number, spacingData?: MeasureSpacingData): number {
  const cw = spacingData?.courtesyWidths;
  return x + width - (cw?.total ?? 0) - (cw?.clefBlock ?? 0);
}

// Helper: Calculate measure header (padding + signatures)
export function calculateMeasureHeader(
  measure: Measure,
  measureIndex: number,
  isSystemStart: boolean,
  currentKeySignature: KeySignature | undefined,
  currentTimeSignature: TimeSignature,
  config: LayoutConfig,
  excludeSignatures: boolean = false,
  meta?: MeasureMetadata,
): {
  padding: number;
  clefWidth: number;
  keySigWidth: number;
  timeSigWidth: number;
  repeatPadding: number;
  totalHeaderWidth: number;
} {
  const { staffLineSpacing } = config;
  let padding = staffLineSpacing * MEASURE_LEADING_PADDING;

  if (isSystemStart) {
    // Basic padding for the very first measure of a system
    padding = staffLineSpacing * 1.5;

    if (measureIndex > 0) {
      padding += staffLineSpacing * 0.6;
    }
  }

  // Calculate component widths
  let clefWidth = 0;

  if (measure.clef && !excludeSignatures) {
    clefWidth = midSystemClefReserve(config);
  }

  let keySigWidth = 0;

  if (measure.keySignature && !excludeSignatures) {
    // Naturals cancelling the outgoing key are part of the signature and need room too, or
    // they overlap the first note of the bar. The span is asked of the routine that draws the
    // signature: each sign strides by its own width, so a run of flats needs less room than the
    // same number of sharps and neither can be written over what follows it.
    keySigWidth =
      keySignatureSpan(
        measure.keySignature,
        currentKeySignature ?? 0,
        config.staffLineSpacing,
        config.keySignatureStepWidth,
      ) + config.keySignatureRightPadding;
  }

  let timeSigWidth = 0;
  // A staff's own meter, where it writes one, is what it prints and so what it needs room for.
  // An unmetered bar prints none: there is no meter for it to be in.
  const printedTimeSignature = measure.unmetered
    ? undefined
    : (measure.timeSignature ?? meta?.timeSignature);

  if (printedTimeSignature && !excludeSignatures) {
    timeSigWidth = config.timeSignatureWidth + staffLineSpacing;
    if (isSymbolicTimeSignature(printedTimeSignature)) {
      const sym = printedTimeSignature.symbol;
      if (sym === 'cut') timeSigWidth += staffLineSpacing * 0.6;
      else if (sym === 'common') timeSigWidth += staffLineSpacing * 0.3;
    } else {
      // An additive meter's numerator is several numerals and the signs between them, and it
      // is wider than the slot a plain one needs. Reserved from the numerals' own advances so
      // that it is printed at full size rather than condensed to fit.
      const numeralWidth = timeSignatureNumeralWidth(printedTimeSignature, staffLineSpacing);
      timeSigWidth = Math.max(timeSigWidth, numeralWidth + staffLineSpacing * 1.3);
    }
  }

  const hasStartRepeat = (meta?.repeats || []).some((r) => r.type === 'start');
  const repeatPadding = hasStartRepeat ? config.repeatBarlinePadding : 0;

  if (isSystemStart && hasStartRepeat) {
    padding += staffLineSpacing * 0.7;
  }

  const firstNotesHaveAccidentals = measure.voices.some((v) =>
    v[0]?.notes.some((n) => n.accidental),
  );

  if (firstNotesHaveAccidentals) {
    padding += staffLineSpacing * 1.0;
  }

  // Account for leading grace notes at the start of the measure so they never collide with key signature or previous measure
  let maxLeadingGraceNotes = 0;
  let leadingGraceHasAccidental = false;

  measure.voices.forEach((voice) => {
    let graceCount = 0;

    for (const noteSet of voice) {
      const isGrace = noteSet.isGrace || noteSet.notes.some((n) => n.isGrace);

      if (isGrace) {
        graceCount++;
        if (noteSet.notes.some((n) => n.accidental)) {
          leadingGraceHasAccidental = true;
        }
      } else {
        break;
      }
    }
    if (graceCount > maxLeadingGraceNotes) {
      maxLeadingGraceNotes = graceCount;
    }
  });

  if (maxLeadingGraceNotes > 0) {
    let leadingGracePadding =
      maxLeadingGraceNotes * config.graceNotePadding * 0.85 + staffLineSpacing * 0.7;

    if (leadingGraceHasAccidental) {
      leadingGracePadding += staffLineSpacing * 0.8;
    }
    padding += leadingGracePadding;
  }

  const totalHeaderWidth = padding + clefWidth + keySigWidth + timeSigWidth + repeatPadding;

  return {
    padding,
    clefWidth,
    keySigWidth,
    timeSigWidth,
    repeatPadding,
    totalHeaderWidth,
  };
}

export interface SpacingSegment {
  onset: number;
  nextOnset: number;
  /** The room this stretch of the bar asks for: its duration's share, and what it holds. */
  minWidth: number;
  /**
   * The part of `minWidth` that cannot give without ink colliding — a rest's own width, the
   * accidentals and dots it has to clear. What is left above it is the duration's share, which
   * is elastic: a crowded line can take it back, the floor it cannot. Absent means none, so
   * the whole width is elastic.
   */
  floor?: number;
}

/**
 * Whether a chord contains a second, and so will have a notehead displaced across the stem.
 *
 * The displacement itself is decided in {@link calculateNoteLayout}; this only needs to know
 * that it will happen, so that the space is reserved before positions are assigned.
 */
function hasDisplacedNotehead(noteSet: NoteSet, clef: Clef): boolean {
  const positions = noteSet.notes
    .filter((n) => !n.isRest && n.pitch)
    .map((n) => n.pitch!.getStaffPosition(clef))
    .sort((a, b) => a - b);

  for (let i = 1; i < positions.length; i++) {
    if (Math.abs(positions[i] - positions[i - 1]) === 1) return true;
  }

  return false;
}

/**
 * One stem direction for each note of a two-note tremolo.
 *
 * The beams of a fingered tremolo are drawn *between* the two stems, so the pair has to be
 * stemmed as one gesture (Gould p. 228) — the direction decided from the note furthest from
 * the middle line, exactly as a beam group's is. Left to themselves the two notes decide
 * separately, and a pair straddling the middle line ended up with one stem up and one down,
 * with the beams floating between two noteheads and attached to neither.
 *
 * Keyed by index within the voice. An explicit direction on either note wins for both.
 */
function tremoloPairDirections(voice: NoteSet[], clef: Clef): Map<number, StemDirection> {
  const directions = new Map<number, StemDirection>();
  let openIndex = -1;

  voice.forEach((noteSet, index) => {
    const span = noteSet.notes[0].tremoloSpan;
    if (!span) return;

    if (span.placement === 'start') {
      openIndex = index;
      return;
    }
    if (openIndex === -1) return;

    const pair = [voice[openIndex], noteSet];
    const explicit = pair.find((ns) => ns.notes[0].stemDirection)?.notes[0].stemDirection;
    let reachAbove = -Infinity;
    let reachBelow = -Infinity;

    for (const ns of pair) {
      for (const n of ns.notes) {
        if (n.isRest || !n.pitch) continue;
        const staffPos = n.pitch.getStaffPosition(clef);
        reachAbove = Math.max(reachAbove, staffPos);
        reachBelow = Math.max(reachBelow, -staffPos);
      }
    }

    const direction =
      explicit ??
      (reachAbove === -Infinity || reachAbove >= reachBelow
        ? StemDirection.Down
        : StemDirection.Up);

    directions.set(openIndex, direction);
    directions.set(index, direction);
    openIndex = -1;
  });

  return directions;
}

/** The size a laid-out note is drawn at, relative to a full-size note. */
function scaleOf(nl: NoteLayout, config: LayoutConfig): number {
  const note = nl.noteSet.notes[0];
  if (note.isGrace) return config.graceNoteScale;
  if (note.isCue) return config.cueNoteScale;
  return 1;
}

/**
 * How far to the left of a laid-out note's origin its accidental reaches, in pixels.
 *
 * Zero for a note that prints none. This is what a grace note standing in front of the note
 * has to clear, and it is only knowable once the note is laid out: reading `note.accidental`
 * instead — which is what the grace spacing used to do — sees nothing at all in a score whose
 * accidentals are decided from the bar's context rather than carried in the file, which is
 * every score written in the app.
 */
function accidentalReach(nl: NoteLayout, staffLineSpacing: number, scale: number): number {
  let reach = 0;

  for (const nh of nl.noteheadLayouts) {
    if (nh.accidentalX === undefined) continue;
    // `accidentalX` anchors the glyph's centre, so half a glyph lies further left again.
    reach = Math.max(reach, nl.x - (nh.accidentalX - staffLineSpacing * scale * 0.5));
  }

  return reach;
}

/**
 * Longest run of grace notes standing immediately before each onset, across every voice.
 *
 * A grace note has no duration of its own, so nothing in the ordinary spacing arithmetic
 * reserves room for it: the space has to be added to the segment that ends at the note it
 * decorates. A run written at the end of a bar decorates the first note of the *next* bar
 * and is keyed on the bar's total duration, so it is paid for by the segment that runs up
 * to the barline rather than being crushed against it.
 */
function graceRunsBefore(measure: Measure): Map<number, { notes: number; accidentals: number }> {
  const runs = new Map<number, { notes: number; accidentals: number }>();
  const isGraceSet = (ns: NoteSet) => ns.isGrace || ns.notes.some((n) => n.isGrace);

  const keep = (onset: number, notes: number, accidentals: number) => {
    const key = onsetSnapper(measure)(onset);
    const held = runs.get(key);
    runs.set(key, {
      notes: Math.max(held?.notes ?? 0, notes),
      accidentals: Math.max(held?.accidentals ?? 0, accidentals),
    });
  };

  for (const voice of measure.voices) {
    let onset = 0;
    let run = 0;
    // The run's graces that carry an accidental, which stands to the left of its head and
    // needs the room too: the Polonaise's grace E♮ had its natural set on the note before it
    // (EYE-G2).
    let accidentals = 0;

    for (const noteSet of voice) {
      if (isGraceSet(noteSet)) {
        run++;
        if (noteSet.notes.some((n) => n.accidental)) accidentals++;
        continue;
      }
      if (run > 0) keep(onset, run, accidentals);
      run = 0;
      accidentals = 0;
      onset += noteSet.getDurationValue();
    }

    // A trailing run has no principal to anchor to; the barline is its anchor.
    if (run > 0) keep(onset, run, accidentals);
  }

  return runs;
}

/** Clear paper either side of a clef changed between notes, in staff spaces. */
export const MID_BAR_CLEF_GAP_SPACES = 0.6;

// Helper: Collect spacing segments
/** How far a dot and the gap before it reach past its notehead, in staff spaces. */
/** How far right of its note's centre an up-stem flag's ink reaches, in staff spaces. */
const FLAG_REACH_SPACES = 1.7;
const FLAGGED_DURATIONS = new Set<Duration>([
  Duration.Eighth,
  Duration.Sixteenth,
  Duration.ThirtySecond,
  Duration.SixtyFourth,
  Duration.OneHundredTwentyEighth,
  Duration.TwoHundredFiftySixth,
]);
const DOT_REACH_SPACES = 1.2;
/** The least distance between two tied notes, centre to centre, in staff spaces. */
const TIE_FLOOR_SPACES = 2.5;

/**
 * How far the first chord of a bar reaches left of its notes, in staff spaces: its accidentals,
 * packed in the columns the layout will set them in across every voice, and a head displaced
 * across the stem. The gap after the barline is a flat `MEASURE_LEADING_PADDING`, which pays
 * for one sign; two columns hung back over the barline into the bar before — the Pathétique's
 * double sharp chord — EYE-A7.
 */
export function leadingAccidentalSpaces(
  measure: Measure,
  clef: Clef,
  keySignature?: KeySignature,
  courtesy?: CourtesyAccidentalContext,
): number {
  const printed = resolveMeasureAccidentals(measure, keySignature, clef, courtesy);
  const courtesyNotes = courtesyAccidentalNotes(measure, keySignature, courtesy);
  const items: AccidentalColumnItem[] = [];
  let cluster = false;

  for (const voice of measure.voices) {
    const first = voice.find((ns) => !(ns.isGrace || ns.notes.some((n) => n.isGrace)));
    if (!first || voice.indexOf(first) !== 0 || first.isRest) continue;
    if (hasDisplacedNotehead(first, clef)) cluster = true;

    for (const note of first.notes) {
      if (!note.pitch) continue;
      const resolvedAccidental = printed.get(note);
      if (!printedAccidental(note, resolvedAccidental)) continue;
      items.push({
        note,
        resolvedAccidental,
        courtesyAccidental: courtesyNotes.has(note) || undefined,
        staffPosition: note.pitch.getStaffPosition(clef),
      });
    }
  }

  const accidentals = items.length > 0 ? packAccidentalColumns(items).totalSpaces : 0;

  return accidentals + (cluster && accidentals > 0 ? 1.1 : 0);
}

/**
 * Whether a voice consists solely of a single un-dotted whole or breve rest (which represents a
 * full-bar rest whatever the time signature or pickup length).
 */
export function isWholeBarRestVoice(voice: readonly NoteSet[]): boolean {
  return (
    voice.length === 1 &&
    voice[0].isRest &&
    !voice[0].isDotted &&
    (voice[0].duration === Duration.Whole ||
      voice[0].duration === Duration.Breve ||
      voice[0].duration === Duration.Longa)
  );
}

/**
 * Effective duration (in quarter notes) of a measure column across all staves in a score:
 * for a pickup bar with written notes/rests on at least one staff, the longest non-whole-rest
 * voice in the column; otherwise the column's active time signature duration (or longer if a
 * voice has more written notes).
 */
export function resolveColumnBarDuration(
  score: {
    getTimeSignatureAt(measureIndex: number): TimeSignature;
    readonly measureMetadata: readonly (MeasureMetadata | undefined)[];
  },
  mIdx: number,
  staves: readonly { staff: { readonly measures: readonly (Measure | undefined)[] } }[],
): number {
  const ts = score.getTimeSignatureAt(mIdx);
  const tsDuration = (ts.beats * 4) / ts.beatType;
  let writtenMax = 0;
  let isPickup = Boolean(score.measureMetadata[mIdx]?.isPickup);

  for (let sIdx = 0; sIdx < staves.length; sIdx++) {
    const m = staves[sIdx].staff.measures[mIdx];
    if (!m) continue;
    if (m.isPickup) isPickup = true;
    const voices = m.voices;

    for (let vIdx = 0; vIdx < voices.length; vIdx++) {
      const v = voices[vIdx];
      if (isWholeBarRestVoice(v)) continue;
      let dur = 0;
      for (let k = 0; k < v.length; k++) dur += v[k].getDurationValue();
      if (dur > writtenMax) writtenMax = dur;
    }
  }

  if (isPickup && writtenMax > 0) {
    return writtenMax;
  }
  return Math.max(tsDuration, writtenMax);
}

const spacingSegmentsCache = new WeakMap<Measure, Map<string, SpacingSegment[]>>();

export function collectSpacingSegments(
  measure: Measure,
  config: LayoutConfig,
  clef: Clef = Clef.Treble,
  keySignature?: KeySignature,
  /** The bar before, when courtesy accidentals are printed; see `courtesyContextAt`. */
  courtesy?: CourtesyAccidentalContext,
  /**
   * Effective duration of the bar in quarter notes (e.g. 3 in 3/4, or 2.5 in a pickup bar),
   * so a whole-bar rest (`Duration.Whole` / `Duration.Breve`) spans the bar's actual length
   * rather than claiming 4 or 8 beats and stretching shorter bars.
   */
  barDuration?: number,
): SpacingSegment[] {
  const fontsReady =
    typeof document === 'undefined' || !document.fonts || document.fonts.status === 'loaded';
  const canCache = fontsReady && !courtesy && onsetSnapper(measure) === quantizeOnset;
  const cacheKey = canCache
    ? `${config.staffLineSpacing}|${config.musicFont}|${config.spacingExponent}|${config.lyricsStyle?.fontSize ?? ''}|${config.noteNamePlacement ?? ''}|${clef}|${keySignature?.fifths ?? 0}|${barDuration ?? ''}`
    : '';

  if (canCache) {
    const byKey = spacingSegmentsCache.get(measure);
    const cached = byKey?.get(cacheKey);
    if (cached) return cached;
  }

  const { staffLineSpacing } = config;
  const allOnsets = new Set<number>();
  const nonWholeMax = Math.max(
    0,
    ...measure.voices
      .filter((v) => !isWholeBarRestVoice(v))
      .map((v) => v.reduce((sum, ns) => sum + ns.getDurationValue(), 0)),
  );
  const effectiveWholeRestDuration =
    barDuration ??
    (measure.isPickup && nonWholeMax > 0
      ? nonWholeMax
      : measure.timeSignature
        ? (measure.timeSignature.beats * 4) / measure.timeSignature.beatType
        : nonWholeMax > 0
          ? nonWholeMax
          : undefined);
  /**
   * How far the accidentals of the chord starting at each onset reach to its left, in staff
   * spaces — the same columns `calculateNoteLayout` will set them in.
   *
   * A flat allowance for "this chord has an accidental" is right for one sign and a whole
   * column short for two, and the second column is then written over whatever stands to the
   * left of the chord. On the chromatic writing in Liszt and Debussy that is the previous
   * semiquaver's noteheads.
   */
  const accidentalNotesByOnset = new Map<number, AccidentalColumnItem[]>();

  // Which signs this bar prints, on the same rule the notes themselves are laid out with.
  // Reading `Note.accidental` instead — as this did — asks a question nothing answers: the
  // field says the note is altered, not that a sign appears. Across the audit corpus that
  // reserved room for 95 signs that were never drawn and left 69 that were drawn unpaid for,
  // which is how a natural came to be printed through the previous notehead in a scale run.
  const printed = resolveMeasureAccidentals(measure, keySignature, clef, courtesy);
  const courtesyNotes = courtesyAccidentalNotes(measure, keySignature, courtesy);
  const onsetsWithDots = new Set<number>();
  /** Onsets a tie leaves from, to the next note of its pitch. */
  const onsetsWithTies = new Set<number>();

  // Onsets whose chord has noteheads displaced across the stem: a cluster is a full notehead
  // wider than a plain chord, and the spacing pass has to budget for that or it eats into the
  // following note's room.
  const onsetsWithClusters = new Set<number>();

  /**
   * How far each onset's rests reach right and left of their position, in pixels. The floor
   * between onsets assumes noteheads; a demisemiquaver or hemidemisemiquaver rest is wider, and
   * two side by side were set touching (Beethoven's Op. 2 No. 3, `rest×rest` — EYE-R6).
   */
  const restRightByOnset = new Map<number, number>();
  /** Onsets with an unbeamed flagged note, whose flag reaches right past its head. */
  const onsetsWithFlags = new Set<number>();
  const manualBeaming = measure.voices.some((v) => v.some((n) => n.beamGroup !== undefined));
  const restLeftByOnset = new Map<number, number>();
  const restsByOnset = new Map<number, { vIdx: number; duration: Duration }[]>();
  const soundingByOnset = new Map<
    number,
    { vIdx: number; minPos: number; maxPos: number; maxDots: number; hasUpFlag: boolean }[]
  >();
  const extremesByOnset = new Map<number, { minPos: number; maxPos: number }>();
  const beamedForSpacing =
    measure.voices.length > 1 && !manualBeaming ? measure.autoBeam() : measure;

  measure.voices.forEach((voice, vIdx) => {
    let onset = 0;
    voice.forEach((noteSet, noteIdx) => {
      const isGrace = noteSet.isGrace || noteSet.notes.some((n) => n.isGrace);

      if (!isGrace) {
        const qOnset = onsetSnapper(measure)(onset);
        allOnsets.add(qOnset);
        // Gathered across the voices, because the layout packs them into shared columns —
        // everything sounding at one onset stands to the left of one chord. Measuring each
        // voice on its own and taking the widest, as this did, paid for the deepest single
        // stack and not for the columns the voices need between them.
        for (const note of noteSet.notes) {
          if (!note.pitch) continue;
          const resolvedAccidental = printed.get(note);
          if (!printedAccidental(note, resolvedAccidental)) continue;

          const at = accidentalNotesByOnset.get(qOnset);
          const entry = {
            note,
            resolvedAccidental,
            courtesyAccidental: courtesyNotes.has(note) || undefined,
            staffPosition: note.pitch.getStaffPosition(clef),
          };

          if (at) at.push(entry);
          else accidentalNotesByOnset.set(qOnset, [entry]);
        }
        if (noteSet.isDotted) {
          onsetsWithDots.add(qOnset);
        }
        if (
          noteSet.notes.some((n) =>
            (n.tieSpans ?? []).some((t) => t.placement === 'start' || t.placement === 'continue'),
          )
        ) {
          onsetsWithTies.add(qOnset);
        }
        if (hasDisplacedNotehead(noteSet, clef)) {
          onsetsWithClusters.add(qOnset);
        }
        // Only where the file beams the bar itself: otherwise beams are assigned after this,
        // by `autoBeam`, and every quaver here would look unbeamed.
        if (
          manualBeaming &&
          !noteSet.isRest &&
          noteSet.beamGroup === undefined &&
          FLAGGED_DURATIONS.has(noteSet.duration)
        ) {
          onsetsWithFlags.add(qOnset);
        }
        if (noteSet.isRest && voice.length > 1) {
          const ext = restExtents(noteSet.duration, staffLineSpacing);
          restRightByOnset.set(qOnset, Math.max(restRightByOnset.get(qOnset) ?? 0, ext.right));
          restLeftByOnset.set(qOnset, Math.max(restLeftByOnset.get(qOnset) ?? 0, -ext.left));
        }
        if (!noteSet.isRest && printsSomething(noteSet)) {
          const positions = noteSet.notes
            .filter((n) => n.pitch)
            .map((n) => n.pitch!.getStaffPosition(clef));

          if (positions.length > 0) {
            const minP = Math.min(...positions);
            const maxP = Math.max(...positions);
            const prevExt = extremesByOnset.get(qOnset);
            extremesByOnset.set(qOnset, {
              minPos: prevExt ? Math.min(prevExt.minPos, minP) : minP,
              maxPos: prevExt ? Math.max(prevExt.maxPos, maxP) : maxP,
            });
          }
        }
        if (measure.voices.length > 1 && printsSomething(noteSet)) {
          if (noteSet.isRest) {
            const list = restsByOnset.get(qOnset) ?? [];
            list.push({ vIdx, duration: noteSet.duration });
            restsByOnset.set(qOnset, list);
          } else {
            const positions = noteSet.notes.map((n) =>
              n.pitch ? n.pitch.getStaffPosition(clef) : 0,
            );

            if (positions.length > 0) {
              const beamedSet = beamedForSpacing.voices[vIdx]?.[noteIdx] ?? noteSet;
              const list = soundingByOnset.get(qOnset) ?? [];
              list.push({
                vIdx,
                minPos: Math.min(...positions),
                maxPos: Math.max(...positions),
                maxDots: Math.max(0, ...noteSet.notes.map((n) => n.dotCount || 0)),
                hasUpFlag:
                  vIdx === 0 &&
                  beamedSet.beamGroup === undefined &&
                  FLAGGED_DURATIONS.has(noteSet.duration),
              });
              soundingByOnset.set(qOnset, list);
            }
          }
        }

        const dur =
          effectiveWholeRestDuration !== undefined && isWholeBarRestVoice(voice)
            ? effectiveWholeRestDuration
            : noteSet.getDurationValue();
        onset += dur;
      }
    });
    allOnsets.add(onsetSnapper(measure)(onset));
  });

  // Budget horizontal displacement floor when a polyphonic rest at `qOnset` cannot fit on the
  // staff alongside a sounding chord's stem/noteheads (Pass 4b, `REST-CROWD-FULL`). Raising
  // `displacedRestFloorByOnset` protects the segment from elastic compression in crowded
  // systems without inflating `minWidth` on loose systems.
  const displacedRestFloorByOnset = new Map<number, number>();

  if (measure.voices.length > 1) {
    const staffTop = -2 * staffLineSpacing;
    const staffBottom = 2 * staffLineSpacing;

    restsByOnset.forEach((restItems, qOnset) => {
      const sounding = soundingByOnset.get(qOnset);
      if (!sounding || sounding.length === 0) return;

      const nhYs = sounding.flatMap((s) => [
        -s.maxPos * 0.5 * staffLineSpacing,
        -s.minPos * 0.5 * staffLineSpacing,
      ]);
      const nhAbove = nhYs.filter((y) => y < 0);
      const nhBelow = nhYs.filter((y) => y > 0);
      const allTopReach = Math.min(
        ...sounding.map((s) => {
          const headTop = -s.maxPos * 0.5 * staffLineSpacing;
          const stemTop = s.vIdx === 0 ? -(s.maxPos + 7) * 0.5 * staffLineSpacing : headTop;

          return Math.min(headTop, stemTop);
        }),
      );
      const allBottomReach = Math.max(
        ...sounding.map((s) => {
          const headBottom = -s.minPos * 0.5 * staffLineSpacing;
          const stemBottom = s.vIdx > 0 ? -(s.minPos - 7) * 0.5 * staffLineSpacing : headBottom;

          return Math.max(headBottom, stemBottom);
        }),
      );
      const maxDots = Math.max(0, ...sounding.map((s) => s.maxDots));
      const maxRightReach =
        maxDots > 0 ? staffLineSpacing * (1.1 + (maxDots - 1) * 0.4) : staffLineSpacing * 0.6;

      for (const { vIdx: restVIdx, duration: d } of restItems) {
        const ext = restExtents(d, staffLineSpacing);
        const restHeight = ext.bottom - ext.top;
        const magnitude = 2 + Math.floor(restVIdx / 2) * 2;
        const restStaffPos = restVIdx % 2 === 0 ? magnitude : -magnitude;
        const restY = -(restStaffPos * staffLineSpacing) / 2;
        const collidesVertically = sounding.some((s) => {
          const headTop = -s.maxPos * 0.5 * staffLineSpacing;
          const headBottom = -s.minPos * 0.5 * staffLineSpacing;
          const stemTop = s.vIdx === 0 ? -(s.maxPos + 7) * 0.5 * staffLineSpacing : headTop;
          const stemBottom = s.vIdx > 0 ? -(s.minPos - 7) * 0.5 * staffLineSpacing : headBottom;
          const top = Math.min(headTop - 0.5 * staffLineSpacing, stemTop);
          const bottom = Math.max(headBottom + 0.5 * staffLineSpacing, stemBottom);

          return restY + ext.bottom > top && restY + ext.top < bottom;
        });
        const trapped =
          nhAbove.length > 0 &&
          nhBelow.length > 0 &&
          Math.min(...nhBelow) - Math.max(...nhAbove) < restHeight + staffLineSpacing;
        const canFitUp = allTopReach - restHeight >= staffTop - 0.1 * staffLineSpacing;
        const canFitDown = allBottomReach + restHeight <= staffBottom + 0.1 * staffLineSpacing;

        if (collidesVertically && (trapped || (!canFitUp && !canFitDown))) {
          const hitsUpFlag = sounding.some((s) => {
            if (!s.hasUpFlag) return false;
            const flagTopY = -(s.maxPos + 7) * 0.5 * staffLineSpacing;
            const flagBottomY = flagTopY + 3.0 * staffLineSpacing;

            return ext.bottom > flagTopY && ext.top < flagBottomY;
          });
          const effectiveRightReach = hitsUpFlag
            ? Math.max(maxRightReach, staffLineSpacing * (0.6 + FLAG_REACH_SPACES))
            : maxRightReach;
          const shift = Math.max(
            staffLineSpacing * 1.2,
            effectiveRightReach - ext.left + staffLineSpacing * 0.3,
          );
          const neededFloor = shift + ext.right + staffLineSpacing * 1.3;
          displacedRestFloorByOnset.set(
            qOnset,
            Math.max(displacedRestFloorByOnset.get(qOnset) ?? 0, neededFloor),
          );
        }
      }
    });
  }

  const accidentalReachByOnset = new Map<number, number>();

  accidentalNotesByOnset.forEach((notes, onset) => {
    accidentalReachByOnset.set(onset, packAccidentalColumns(notes).totalSpaces);
  });

  const sortedOnsets = Array.from(allOnsets).sort((a, b) => a - b);
  const graceRuns = graceRunsBefore(measure);
  const segments: SpacingSegment[] = [];
  // A clef changed between notes stands before the note it is written at; the note before
  // pays for it, as it pays for that note's accidentals.
  const clefChangeOnsets = new Set(measure.clefChanges.map((c) => onsetSnapper(measure)(c.onset)));

  for (let i = 0; i < sortedOnsets.length - 1; i++) {
    const onset = sortedOnsets[i];
    const nextOnset = sortedOnsets[i + 1];
    // The room a note earns is set by how long it lasts, not by how many notes share the bar.
    //
    // Gould's spacing table (*Behind Bars* p. 39) is a square-root law with a crotchet at four
    // staff spaces: a minim gets 5.7, a quaver 2.8, a semiquaver 2. This used to hand every
    // onset the same `minNoteSpacing` whatever it was, so a bar of sixteen semiquavers claimed
    // four times the width of a bar of four crotchets instead of twice — and a bar of triplets
    // was spaced as if each note were a crotchet, which is what made Op. 27 run to two bars a
    // system where an edition fits three.
    //
    // `minNoteSpacing` is the floor under it: two noteheads are a shade over a space wide
    // between them, and past a certain speed notes stop getting closer and the bar simply gets
    // wider (Gould's "crowded" spacing).
    let minW = Math.max(
      config.minNoteSpacing,
      config.quarterNoteSpacing * spacingWeight(nextOnset - onset, config.spacingExponent),
    );
    // What the two columns' ink needs whatever their durations — two noteheads, by default.
    let floor = config.minNoteSpacing;

    // A rest either side takes its own width, not a notehead's (EYE-R6).
    const restRight = restRightByOnset.get(onset);
    const restLeft = restLeftByOnset.get(nextOnset);

    if (restRight !== undefined || restLeft !== undefined) {
      const head = staffLineSpacing * 0.6;
      // A flag stands out to the right of its head and stem: a quaver rest set at a
      // notehead's distance after an unbeamed quaver touched its flag (the Nutcracker, `q43`).
      const left = onsetsWithFlags.has(onset)
        ? Math.max(restRight ?? head, staffLineSpacing * FLAG_REACH_SPACES)
        : (restRight ?? head);
      floor = Math.max(floor, left + (restLeft ?? head) + staffLineSpacing * 0.4);
      minW = Math.max(minW, floor);
    }

    const displacedFloor = displacedRestFloorByOnset.get(onset);

    if (displacedFloor !== undefined) {
      floor = Math.max(floor, Math.min(minW, displacedFloor));
    }

    // Everything added from here on is ink to clear, so it raises the floor as much as the
    // width. `extra` is gathered and applied to both at the end.
    let extra = 0;

    // Half a notehead of the reach is already covered by the space between one note's centre
    // and the next's, which is what the old flat 1.2 was standing in for.
    const accidentalSpaces = accidentalReachByOnset.get(nextOnset) ?? 0;

    if (accidentalSpaces > 0) {
      extra += staffLineSpacing * (accidentalSpaces + 0.6);
    }

    // A dot stands in the room its note's duration earns (Gould p. 41): a dotted crotchet is
    // spaced as a note half again as long, no more. Added on top of that room, as it was, it
    // gave the dotted note more than the undotted one twice as long — a dotted crotchet 6.1
    // spaces against a minim's 5.7. Its ink only raises the floor, for where notes crowd.
    if (onsetsWithDots.has(onset)) {
      floor += staffLineSpacing * DOT_REACH_SPACES;
      minW = Math.max(minW, floor);
    }

    // A tie has to be seen between its heads: at two semiquavers' floor it lay flat across
    // both of them (Bach's Air). Gould wants about a space of curve showing.
    if (onsetsWithTies.has(onset)) {
      floor = Math.max(floor, staffLineSpacing * TIE_FLOOR_SPACES);
      minW = Math.max(minW, floor);
    }

    // A displaced notehead reaches a full head beyond the chord's own column, on whichever
    // side the stem is not.
    if (onsetsWithClusters.has(onset) || onsetsWithClusters.has(nextOnset)) {
      extra += staffLineSpacing * 1.1;
    }

    // Grace notes take no time, so they earn no space from the duration they carry; the
    // segment that runs up to the note they decorate has to pay for them. A run at the very
    // end of a bar is anchored on the barline instead — see `graceRunsBefore`.
    const graceRun = graceRuns.get(onsetSnapper(measure)(nextOnset));
    const maxGraceBeforeNext = graceRun?.notes ?? 0;

    if (maxGraceBeforeNext > 0) {
      // The step `graceNotePadding` is the one the grace positioning takes between them; the
      // reserve was seven tenths of it, and a run of thirty graces closing a bar of the easy
      // *Moonlight* overflowed out of the bar and the system into the margin (EYE-G3).
      extra += maxGraceBeforeNext * config.graceNotePadding + staffLineSpacing * 0.7;
      // A grace's accidental at cue size, and the gap before it.
      extra += (graceRun?.accidentals ?? 0) * staffLineSpacing * 1.1;
    }

    if (clefChangeOnsets.has(onsetSnapper(measure)(nextOnset))) {
      extra += config.midMeasureClefWidth + staffLineSpacing * MID_BAR_CLEF_GAP_SPACES;
    }

    if (
      measure.polymeterBarlines &&
      measure.polymeterBarlines.some((b) => Math.abs(b - nextOnset) < 1e-4)
    ) {
      extra += staffLineSpacing * 1.4;
    }

    // Optical Horizontal Spacing (OPT-1, Behind Bars pp. 42–49):
    // 1. Consecutive multi-ledger-line notes on the same side of the staff need extra horizontal
    //    room so their ledger lines never visually fuse into a single unbroken line (p. 44).
    // 2. When an up-stem note (stem on right of head) is followed by a down-stem note (stem on
    //    left of head), the two stems face each other across the gap, narrowing the optical white
    //    space between them (pp. 42–43).
    const extA = extremesByOnset.get(onset);
    const extB = extremesByOnset.get(nextOnset);

    if (extA && extB) {
      const bothHighLedger = extA.maxPos >= 6 && extB.maxPos >= 6;
      const bothLowLedger = extA.minPos <= -6 && extB.minPos <= -6;

      if (bothHighLedger || bothLowLedger) {
        const deepLedger =
          (bothHighLedger && extA.maxPos >= 8 && extB.maxPos >= 8) ||
          (bothLowLedger && extA.minPos <= -8 && extB.minPos <= -8);
        const ledgerExtra = staffLineSpacing * (deepLedger ? 0.45 : 0.25);
        extra += ledgerExtra;
      } else if (measure.voices.length === 1 && extA.maxPos < 0 && extB.minPos >= 0) {
        // Up-stem followed by down-stem: stems face each other across the gap
        extra += staffLineSpacing * 0.2;
      }
    }

    let segMinW = minW + extra;
    let segFloor = floor + extra;

    if (measure.columnSpacingOverrides) {
      const scaleDelta = measure.columnSpacingOverrides['scale'] ?? 0;
      const totalDeltaPx = scaleDelta * staffLineSpacing;

      if (Math.abs(totalDeltaPx) > 1e-3) {
        const minAllowed = staffLineSpacing * 0.75;
        segMinW = Math.max(minAllowed, segMinW + totalDeltaPx);
        segFloor = Math.max(minAllowed, segFloor + totalDeltaPx);
      }
    }

    segments.push({ onset, nextOnset, minWidth: segMinW, floor: segFloor });
  }

  widenForLyrics(measure, config, segments);

  if (canCache) {
    let byKey = spacingSegmentsCache.get(measure);

    if (!byKey) {
      byKey = new Map();
      spacingSegmentsCache.set(measure, byKey);
    }
    byKey.set(cacheKey, segments);
  }

  return segments;
}

/**
 * Widen the bar until each verse's syllables stand clear of each other.
 *
 * Gould (*Behind Bars*, lyrics): the notes are spread to fit the words, with at least a space
 * between two words and room for a hyphen between two syllables of one. Spacing used to budget
 * for noteheads, accidentals and dots only, so under semiquavers "bres dans" printed as
 * "bresdans" and a hyphen had no gap to stand in. Each syllable is centred on its note, so the
 * distance two neighbours need is half of each plus the gap; whatever the segments between them
 * do not already give is added to the last of them.
 */
function widenForLyrics(measure: Measure, config: LayoutConfig, segments: SpacingSegment[]): void {
  const ls = config.staffLineSpacing;
  const font = lyricFontOf(config);
  const verses = new Map<number, { onset: number; half: number; hyphen: boolean }[]>();

  for (const voice of measure.voices) {
    let onset = 0;

    for (const noteSet of voice) {
      if (noteSet.isGrace || noteSet.notes.some((n) => n.isGrace)) continue;

      noteSet.allLyrics.forEach((lyric, verse) => {
        if (!lyric?.text?.trim()) return;
        const list = verses.get(verse) ?? [];
        list.push({
          onset: onsetSnapper(measure)(onset),
          half: measureText(lyric.text, font) / 2,
          hyphen:
            lyric.hasHyphen ||
            lyric.syllabic === Syllabic.Begin ||
            lyric.syllabic === Syllabic.Middle,
        });
        verses.set(verse, list);
      });
      onset += noteSet.getDurationValue();
    }
  }

  verses.forEach((syllables) => {
    syllables.sort((a, b) => a.onset - b.onset);

    for (let i = 0; i < syllables.length - 1; i++) {
      const a = syllables[i];
      const b = syllables[i + 1];
      if (b.onset <= a.onset) continue;

      const between = segments.filter((seg) => seg.onset >= a.onset && seg.nextOnset <= b.onset);
      if (between.length === 0) continue;

      const need = a.half + b.half + ls * (a.hyphen ? LYRIC_HYPHEN_GAP : LYRIC_WORD_GAP);
      const have = between.reduce((sum, seg) => sum + seg.minWidth, 0);
      if (have < need) between[between.length - 1].minWidth += need - have;
      // Two syllables set over each other are a collision, not a tight line.
      const last = between[between.length - 1];
      const haveFloor = between.reduce((sum, seg) => sum + (seg.floor ?? 0), 0);
      if (haveFloor < need) last.floor = (last.floor ?? 0) + need - haveFloor;
    }
  });
}

/** The least paper between two words of a verse, and between two syllables and their hyphen. */
const LYRIC_WORD_GAP = 0.9;
const LYRIC_HYPHEN_GAP = 1.6;

// Helper: Distribute spacing
/**
 * How much horizontal space a duration earns, relative to a quarter note.
 *
 * Engraved spacing is deliberately *not* linear in duration: each doubling earns
 * progressively less than double the space. Dividing space linearly — as this did — leaves
 * holes around long notes and crushes short ones in any bar that mixes the two.
 *
 * The exponent is the whole model. At 1.0 this is the old linear behaviour; at 0.5 a whole
 * note takes twice a quarter's discretionary space rather than four times, an eighth about
 * 0.71, which is the ratio conventional spacing tables use. Values outside 0.3–1.0 are not
 * musically meaningful, so the setting is clamped rather than trusted.
 *
 * Durations are in quarter notes (`NoteSet.getDurationValue`).
 */
export const DEFAULT_SPACING_EXPONENT = 0.5;

/**
 * The gap from a barline to the first note of the bar, in staff spaces.
 *
 * Gould puts it at a little over a space — enough to keep the notehead off the line without
 * reading as a pause. It is the only per-bar overhead the spacing pass adds: the segments
 * themselves run from the first onset to the barline at the end, so everything else in the
 * bar is already accounted for.
 */
export const MEASURE_LEADING_PADDING = 2.2;

/**
 * The room a bar needs for its own rhythm, in pixels.
 *
 * Two passes ask this question — the one that decides how many bars go in a line, and the one
 * that divides a line's width between the bars in it — and they have to give the same answer
 * or the bars are packed by one law and drawn by another. They were two copies that had
 * drifted apart: one still carried a `spacingWeight` added in raw duration units rather than
 * pixels, and a flat `noteCount x minNoteSpacing` alternative that was usually the larger of
 * the two, which is the model the duration curve replaced.
 *
 * `collectSpacingSegments` already carries the duration curve, the collision floor and the
 * room accidentals, dots and clusters need, so the sum of its segments *is* the bar's width.
 * The padding on top is the only per-bar overhead: a little over three spaces, which is what
 * the head of a bar takes before its first notehead.
 */
export const MEASURE_WIDTH_PADDING = 3.33;

export function measureRhythmicWidth(
  segments: SpacingSegment[],
  staffLineSpacing: number,
  durationRatio: number = 1.0,
): number {
  return (
    segments.reduce((sum, seg) => sum + seg.minWidth, 0) +
    staffLineSpacing * MEASURE_WIDTH_PADDING * durationRatio
  );
}

/**
 * Every staff's spacing segments for one bar, flattened onto the columns they share.
 *
 * The staves of a system are laid out in common onset columns, so a bar has a column wherever
 * *any* staff has a note. Each staff's segment is spread over the columns it spans, in
 * proportion to their duration, and each column keeps the largest claim made on it.
 */
export function mergeSpacingSegments(segments: SpacingSegment[]): SpacingSegment[] {
  const onsets = new Set<number>();

  for (const s of segments) {
    onsets.add(quantizeOnset(s.onset));
    onsets.add(quantizeOnset(s.nextOnset));
  }

  const sorted = Array.from(onsets).sort((a, b) => a - b);
  const indexOf = new Map(sorted.map((onset, i) => [onset, i]));
  const atomic: SpacingSegment[] = [];

  for (let k = 0; k < sorted.length - 1; k++) {
    atomic.push({ onset: sorted[k], nextOnset: sorted[k + 1], minWidth: 0, floor: 0 });
  }

  for (const constraint of segments) {
    const start = indexOf.get(quantizeOnset(constraint.onset)) ?? 0;
    const end = indexOf.get(quantizeOnset(constraint.nextOnset)) ?? 0;
    const relevant = atomic.slice(start, end);
    const total = relevant.reduce((sum, s) => sum + (s.nextOnset - s.onset), 0);
    if (!(total > 0)) continue;

    for (const s of relevant) {
      const share = (s.nextOnset - s.onset) / total;
      s.minWidth = Math.max(s.minWidth, constraint.minWidth * share);
      s.floor = Math.max(s.floor ?? 0, (constraint.floor ?? 0) * share);
    }
  }

  return atomic;
}

/**
 * The room a bar needs for the rhythm of all its staves together, in pixels.
 *
 * Not the widest single staff: when the staves' rhythms interleave, their columns add up. A
 * run of short rests on beat one of one staff and on beat two of another needs both runs'
 * width, and budgeting only the wider of the two left the bar about half the room its columns
 * claimed — at which point every gap in it was scaled down together and the rests were set
 * over each other.
 */
export function systemRhythmicWidth(
  segmentsPerStaff: SpacingSegment[][],
  staffLineSpacing: number,
  durationRatio: number = 1.0,
): number {
  return measureRhythmicWidth(
    mergeSpacingSegments(segmentsPerStaff.flat()),
    staffLineSpacing,
    durationRatio,
  );
}

export function spacingWeight(duration: number, exponent = DEFAULT_SPACING_EXPONENT): number {
  if (!(duration > 0)) return 0;
  const e = Math.min(1, Math.max(0.3, exponent));
  return Math.pow(duration, e);
}

export function distributeSpacing(
  segments: SpacingSegment[],
  availableWidth: number,
  exponent: number = DEFAULT_SPACING_EXPONENT,
): Map<number, number> {
  const onsetToX = new Map<number, number>();

  if (segments.length === 0) {
    onsetToX.set(0, 0);
    return onsetToX;
  }

  const sortedSegments = [...segments].sort((a, b) => a.onset - b.onset);
  const totalMinWidth = sortedSegments.reduce((sum, s) => sum + s.minWidth, 0);
  // The discretionary space is divided by weight, not by raw duration.
  const totalWeight = sortedSegments.reduce(
    (sum, s) => sum + spacingWeight(s.nextOnset - s.onset, exponent),
    0,
  );

  let K = totalWeight > 0 ? (availableWidth - totalMinWidth) / totalWeight : 0;
  // Below the minimums, each segment gives up its elastic share first — the room its duration
  // earns above its floor — and only a line too short even for the floors squeezes them.
  // Shrinking everything by one factor, as this did, took a run of short rests below their own
  // width while a minim in the next staff kept room it could have spared.
  let elasticFactor = 1.0;
  let floorFactor = 1.0;

  if (K < 0) {
    K = 0;
    const floorOf = (s: SpacingSegment) => Math.min(s.floor ?? 0, s.minWidth);
    const totalFloor = sortedSegments.reduce((sum, s) => sum + floorOf(s), 0);
    const totalElastic = totalMinWidth - totalFloor;

    if (availableWidth >= totalFloor && totalElastic > 0) {
      elasticFactor = (availableWidth - totalFloor) / totalElastic;
    } else {
      elasticFactor = 0;
      floorFactor = totalFloor > 0 ? availableWidth / totalFloor : 1;
    }
  }

  let currentX = 0;
  onsetToX.set(quantizeOnset(sortedSegments[0].onset), 0);

  for (const seg of sortedSegments) {
    const floor = Math.min(seg.floor ?? 0, seg.minWidth);
    const segW =
      floor * floorFactor +
      (seg.minWidth - floor) * elasticFactor +
      K * spacingWeight(seg.nextOnset - seg.onset, exponent);
    currentX += segW;
    onsetToX.set(quantizeOnset(seg.nextOnset), currentX);
  }

  return onsetToX;
}

// TODO: Write tests
/**
 * Calculate measure layout
 */
/**
 * Whether two voices' rests at one onset say the same silence and can be printed as one.
 *
 * Same written value, same dots, same tuplet or none, and neither placed by the file: a rest a
 * MusicXML file positioned itself was put there on purpose, usually to show whose it is.
 */
function canShareRest(a: NoteLayout, b: NoteLayout): boolean {
  if (!a.noteSet.isRest || !b.noteSet.isRest) return false;
  if (a.noteSet.duration !== b.noteSet.duration) return false;
  if (a.noteSet.dotCount !== b.noteSet.dotCount) return false;
  if (Boolean(a.noteSet.tuplet) !== Boolean(b.noteSet.tuplet)) return false;
  if (Math.abs(a.noteSet.getDurationValue() - b.noteSet.getDurationValue()) > 1e-6) return false;

  const hidden = (nl: NoteLayout) => !!nl.noteSet.notes[0]?.noteheadDisplay?.hidden;

  return !hidden(a) && !hidden(b);
}

/** Whether a note set puts anything on the page: not a rest the file keeps hidden. */
export function printsSomething(ns: {
  isRest: boolean;
  notes: readonly { noteheadDisplay?: { hidden?: boolean } }[];
}): boolean {
  return !(ns.isRest && ns.notes[0]?.noteheadDisplay?.hidden);
}

export function calculateMeasureLayout(
  measure: Measure,
  measureIndex: number,
  measureNumber: number,
  x: number,
  width: number,
  staffY: number,
  clef: Clef,
  currentTimeSignature: TimeSignature,
  config: LayoutConfig,
  lineCount: number = 5,
  isSystemStart: boolean = false,
  currentKeySignature?: KeySignature,
  spacingData?: MeasureSpacingData,
  excludeSignatures: boolean = false,
  courtesyClef?: Clef,
  courtesyKey?: KeySignature,
  courtesyTime?: TimeSignature,
  meta?: MeasureMetadata,
  /** The bar before, when courtesy accidentals are printed; see `courtesyContextAt`. */
  courtesyAccidentals?: CourtesyAccidentalContext,
  openingClefShift?: number,
  closingClefShift?: number,
): MeasureLayout {
  const { staffLineSpacing } = config;
  const hasManualBeaming = measure.voices.some((v) => v.some((n) => n.beamGroup !== undefined));
  const effectiveMeasure = hasManualBeaming ? measure : measure.autoBeam(currentTimeSignature);
  const effectiveClef = measure.clef || clef;
  // Each note set's clef: the bar's, or a change written between its notes (`clefBefore`).
  const clefOfSet = new Map<NoteSet, Clef>();

  for (const voice of effectiveMeasure.voices) {
    let onset = 0;

    for (const ns of voice) {
      clefOfSet.set(ns, measure.clefAt(onset, effectiveClef) ?? effectiveClef);
      onset += ns.getDurationValue();
    }
  }

  // The key this bar's notes are read in. `currentKeySignature` is the key the bar was
  // *entered* in — which is what its cancellation naturals are measured against — so a bar that
  // changes key resolved its accidentals against the old one: G major's B and F♯ printed as B♮
  // and F♯ in the bar that turned 3♭ into 1♯ (Gould: a new signature is in force from its
  // barline). The width passes already ask `keySignatureAt`, which includes the bar itself.
  const barKeySignature = measure.keySignature ?? currentKeySignature;

  let startX: number;
  let onsetToX: Map<number, number>;
  let headerConfig: { clefX: number; keySigX: number; timeSigX: number } | undefined;
  /**
   * Width of the *signature* block only — clef, key, time and any start-repeat — without the
   * generic note-spacing padding that follows it. A whole-bar rest is centred from here, and
   * on an ordinary bar it is zero.
   */
  let signatureWidth: number;

  if (spacingData) {
    // Use global spacing
    startX = x + spacingData.headerWidth;
    signatureWidth = spacingData.headerWidth - spacingData.components.padding;
    onsetToX = new Map();
    spacingData.onsetToX.forEach((relX, onset) =>
      onsetToX.set(quantizeOnset(onset), startX + relX),
    );
    // `headerConfig` stays undefined here: the system-wide pass owns the header positions in
    // this flow, and `startX` already accounts for them. Recomputing the header locally, as
    // this used to, produced a value nothing read.
  } else {
    // Local calculation (Legacy flow)
    const header = calculateMeasureHeader(
      measure,
      measureIndex,
      isSystemStart,
      currentKeySignature,
      currentTimeSignature,
      config,
      excludeSignatures,
      meta,
    );
    startX = x + header.totalHeaderWidth;
    signatureWidth = header.totalHeaderWidth - header.padding;
    const availableWidthAfterSignatures = width - header.totalHeaderWidth;
    const segments = collectSpacingSegments(
      measure,
      config,
      effectiveClef,
      barKeySignature,
      courtesyAccidentals,
      (currentTimeSignature.beats * 4) / currentTimeSignature.beatType,
    );
    const relMap = distributeSpacing(
      segments,
      availableWidthAfterSignatures,
      config.spacingExponent,
    );
    onsetToX = new Map();
    relMap.forEach((relX, onset) => onsetToX.set(quantizeOnset(onset), startX + relX));

    // For local flow, we define headerConfig too
    const base = x + header.padding + header.repeatPadding;
    headerConfig = {
      clefX: base,
      keySigX: base + header.clefWidth,
      timeSigX: base + header.clefWidth + header.keySigWidth,
    };
  }

  // Which accidentals this bar actually prints, decided once for the whole bar because an
  // accidental in one voice governs the others on the same staff.
  const resolvedAccidentals = resolveMeasureAccidentals(
    effectiveMeasure,
    barKeySignature,
    effectiveClef,
    courtesyAccidentals,
  );
  const courtesyNotes = courtesyAccidentalNotes(
    effectiveMeasure,
    barKeySignature,
    courtesyAccidentals,
  );

  const voiceLayouts: NoteLayout[][] = [];

  // ... rest of the function (starting from Step 3: Process each voice)

  // 3. Process each voice using the calculated spacing map
  //
  // Laid out from `effectiveMeasure`, which is the auto-beamed one. Iterating the original
  // `measure` here meant the beam groups computed just above were thrown away: a score whose
  // notes carry explicit beam groups (anything imported from MusicXML) beamed correctly,
  // while anything entered in the app drew a flag on every note, because nothing auto-beamed
  // ever reached the renderer.
  // Voices with something printed. A voice made only of the rests a file leaves unprinted —
  // a gap `<forward>` skips — is not a second voice on the page, and counted as one it sent the
  // first voice's staccatos to its stem side: *Asturias* had its left hand's dots halfway up
  // the stems.
  const activeVoicesCount = effectiveMeasure.voices.filter((v) => v.some(printsSomething)).length;

  const voiceDominantDir: (StemDirection | undefined)[] = effectiveMeasure.voices.map((v) => {
    let upCount = 0;
    let downCount = 0;

    for (const ns of v) {
      if (ns.isRest) continue;
      if (ns.stemDirection === StemDirection.Up) upCount++;
      else if (ns.stemDirection === StemDirection.Down) downCount++;
      for (const n of ns.notes) {
        if (n.stemDirection === StemDirection.Up) upCount++;
        else if (n.stemDirection === StemDirection.Down) downCount++;
      }
    }
    if (upCount > downCount) return StemDirection.Up;
    if (downCount > upCount) return StemDirection.Down;
    return undefined;
  });

  // If dominant direction is not explicit from stem directions, check relative pitch or complement
  if (activeVoicesCount === 2) {
    if (voiceDominantDir[0] && !voiceDominantDir[1]) {
      voiceDominantDir[1] =
        voiceDominantDir[0] === StemDirection.Up ? StemDirection.Down : StemDirection.Up;
    } else if (voiceDominantDir[1] && !voiceDominantDir[0]) {
      voiceDominantDir[0] =
        voiceDominantDir[1] === StemDirection.Up ? StemDirection.Down : StemDirection.Up;
    } else if (!voiceDominantDir[0] && !voiceDominantDir[1]) {
      const avgPos = effectiveMeasure.voices.map((v) => {
        let sum = 0;
        let count = 0;

        for (const ns of v) {
          for (const n of ns.notes) {
            if (!n.isRest && n.pitch) {
              sum += n.pitch.getStaffPosition(clefOfSet.get(ns) ?? effectiveClef);
              count++;
            }
          }
        }
        return count > 0 ? sum / count : undefined;
      });

      if (avgPos[0] !== undefined && avgPos[1] !== undefined) {
        if (avgPos[0] > avgPos[1]) {
          voiceDominantDir[0] = StemDirection.Up;
          voiceDominantDir[1] = StemDirection.Down;
        } else if (avgPos[1] > avgPos[0]) {
          voiceDominantDir[0] = StemDirection.Down;
          voiceDominantDir[1] = StemDirection.Up;
        }
      }
    }
  }

  effectiveMeasure.voices.forEach((voice, voiceIdx) => {
    // Determine beam group directions for this voice
    const groupDirections = new Map<number, StemDirection>();
    const groups = new Map<
      number,
      {
        minStaffPos: number;
        maxStaffPos: number;
        allGrace: boolean;
        /** A direction the source asked for, where the whole group agrees on one. */
        explicitDir?: StemDirection;
        explicitConflict: boolean;
      }
    >();

    voice.forEach((noteSet) => {
      if (noteSet.beamGroup !== undefined && !noteSet.isRest) {
        if (!groups.has(noteSet.beamGroup)) {
          groups.set(noteSet.beamGroup, {
            minStaffPos: Infinity,
            maxStaffPos: -Infinity,
            allGrace: true,
            explicitConflict: false,
          });
        }

        const g = groups.get(noteSet.beamGroup)!;

        if (noteSet.stemDirection !== undefined) {
          if (g.explicitDir === undefined) g.explicitDir = noteSet.stemDirection;
          else if (g.explicitDir !== noteSet.stemDirection) g.explicitConflict = true;
        }

        if (!noteSet.isGrace) {
          g.allGrace = false;
        }

        // The extremes of the whole group, note by note. Averaging — per chord and then
        // across the group, as this did — smooths away exactly the lopsidedness that decides
        // the direction.
        for (const n of noteSet.notes) {
          if (n.isRest || !n.pitch) continue;
          const staffPos = n.pitch.getStaffPosition(clefOfSet.get(noteSet) ?? effectiveClef);
          if (staffPos < g.minStaffPos) g.minStaffPos = staffPos;
          if (staffPos > g.maxStaffPos) g.maxStaffPos = staffPos;
        }
      }
    });

    groups.forEach((data, groupId) => {
      // A direction the source stated for the whole group wins over the voice-number rule
      // below. That rule reads "first voice up, second down", which is the convention only
      // when the file numbered its voices by it — and an accompaniment written as voice 1
      // under a melody written as voice 2 is numbered the other way round. An unbeamed note
      // already deferred to `noteSet.stemDirection`; a beamed one did not, so in such a file
      // the two parts came out pointing the same way.
      if (data.explicitDir !== undefined && !data.explicitConflict) {
        groupDirections.set(groupId, data.explicitDir);
      } else if (activeVoicesCount > 1) {
        groupDirections.set(
          groupId,
          voiceDominantDir[voiceIdx] ??
            (voiceIdx % 2 === 0 ? StemDirection.Up : StemDirection.Down),
        );
      } else if (data.allGrace) {
        // Gould p. 126: Grace notes usually point Up (unless forced by multi-voice)
        groupDirections.set(groupId, StemDirection.Up);
      } else if (data.maxStaffPos === -Infinity) {
        // Nothing pitched in the group — nothing to decide from.
        groupDirections.set(groupId, StemDirection.Down);
      } else {
        // The note furthest from the middle line sets the direction for the whole beam
        // (Behind Bars); a tie goes down.
        const reachAbove = data.maxStaffPos;
        const reachBelow = -data.minStaffPos;

        groupDirections.set(
          groupId,
          reachAbove >= reachBelow ? StemDirection.Down : StemDirection.Up,
        );
      }
    });

    const tremoloDirections = tremoloPairDirections(voice, effectiveClef);
    const noteLayouts: NoteLayout[] = [];
    let currentOnset = 0;
    // The beats a beam carried across them has to show; the bar's own end is not one.
    const pulses = metricPulseBoundaries(currentTimeSignature).slice(0, -1);
    const onPulse = (onset: number) => pulses.some((b) => Math.abs(b - onset) < 1e-4);

    for (let i = 0; i < voice.length; i++) {
      const noteSet = voice[i];
      const noteDuration = noteSet.getDurationValue();
      const rawNoteX = onsetToX.get(onsetSnapper(measure)(currentOnset)) ?? startX;
      const onsetKey = String(Math.round(currentOnset * 1000) / 1000);
      const colDeltaSp =
        measure.columnSpacingOverrides?.[String(i)] ??
        measure.columnSpacingOverrides?.[onsetKey] ??
        0;
      const scaleDeltaSp = measure.columnSpacingOverrides?.['scale'] ?? 0;
      const noteX =
        rawNoteX +
        colDeltaSp * staffLineSpacing +
        (i > 0 ? i * scaleDeltaSp * staffLineSpacing : 0);

      // In a beam group, all notes must share the group's unified stem direction (Behind Bars p. 20)
      // Otherwise, individual explicit stem direction from NoteSet applies, followed by multi-voice rules
      let forcedDir: StemDirection | undefined =
        noteSet.beamGroup !== undefined ? groupDirections.get(noteSet.beamGroup) : undefined;

      if (forcedDir === undefined) {
        forcedDir = noteSet.stemDirection;
      }

      if (forcedDir === undefined) {
        forcedDir = tremoloDirections.get(i);
      }

      if (forcedDir === undefined && activeVoicesCount > 1) {
        forcedDir =
          voiceDominantDir[voiceIdx] ??
          (voiceIdx % 2 === 0 ? StemDirection.Up : StemDirection.Down);
      }

      const noteLayout = calculateNoteLayout({
        noteSet,
        x: noteX,
        staffY,
        staffLineSpacing,
        clef: measure.clefAt(currentOnset, effectiveClef) ?? effectiveClef,
        lineCount,
        voiceIndex: voiceIdx,
        noteIndex: i,
        measureIndex,
        stemXOffset: config.stemXOffset,
        stemYOffset: config.stemYOffset,
        forcedStemDirection: forcedDir,
        resolvedAccidentals,
        courtesyAccidentals: courtesyNotes,
        graceNoteScale: config.graceNoteScale,
        cueNoteScale: config.cueNoteScale,
        activeVoices: activeVoicesCount,
      });

      // `RUL-B1`: inside a group beamed across a beat, only the first beam carries over it.
      const sameGroupAsPrevious =
        noteSet.beamGroup !== undefined && i > 0 && voice[i - 1].beamGroup === noteSet.beamGroup;

      if (
        sameGroupAsPrevious &&
        !noteSet.isGrace &&
        (noteSet.secondaryBeamBreak || onPulse(currentOnset))
      ) {
        noteLayout.breaksSecondaryBeams = true;
      }

      noteLayouts.push(noteLayout);
      currentOnset += noteDuration;
    }

    voiceLayouts.push(noteLayouts);
  });

  // Post-process grace notes to position them before the main note.
  //
  // Walked backwards so a run of them stacks leftward from the note it decorates. A run at
  // the end of the bar has no such note — it decorates the first note of the next bar — so
  // it is anchored on the barline instead, which is where `anchorX` starts.
  //
  // When other voices sound at the same onset (polyphony), grace notes must precede ALL
  // accidentals of the chord across all voices on the staff (Gould p. 128).
  voiceLayouts.forEach((noteLayouts, voiceIdx) => {
    let anchorX: number | undefined;

    for (let i = noteLayouts.length - 1; i >= 0; i--) {
      const current = noteLayouts[i];
      const next = noteLayouts[i + 1];
      const isGrace = current.noteSet.notes[0].isGrace;

      if (!isGrace) {
        anchorX = undefined;
        continue;
      }

      // Check accidental reach across ALL voices at the next note's onset
      let maxAccReach = 0;

      if (next) {
        maxAccReach = accidentalReach(next, staffLineSpacing, scaleOf(next, config));

        for (const otherVoice of voiceLayouts) {
          const match = otherVoice.find(
            (nl) => !nl.noteSet.notes[0].isGrace && Math.abs(nl.x - next.x) < 1e-4,
          );

          if (match) {
            maxAccReach = Math.max(
              maxAccReach,
              accidentalReach(match, staffLineSpacing, scaleOf(match, config)),
            );
          }
        }
      }

      // The note this grace is placed against: the next note along (clear of all chord accidentals),
      // or — for a run that ends the bar — the barline itself.
      const nextAnchorX =
        anchorX ??
        (next ? next.x - maxAccReach : bodyRightX(x, width, spacingData) - staffLineSpacing * 0.6);

      {
        const graceMeta = current.noteSet.notes[0].grace;
        let offset = config.graceNotePadding;

        // Extra right padding of 0.7 staff line space between the grace note and the regular note set
        if (!next || !next.noteSet.notes[0].isGrace) {
          offset += staffLineSpacing * 0.7;
        }

        // Appoggiaturas (usually un-slashed) need a bit more visual breathing room.
        if (graceMeta?.slash === false) {
          offset *= 1.35;
        }

        // Honor timing hints with a mild spacing adjustment to keep attachment readable.
        // After-notes (Nachschlag, Behind Bars pp. 83–85) terminate the preceding note and sit
        // just before the next beat/barline with a slightly tighter gap to the following onset.
        if (graceMeta?.isAfterNote) {
          offset = Math.max(staffLineSpacing * 1.1, offset * 0.85);
        } else if (graceMeta?.stealTimeFollowing && graceMeta.stealTimeFollowing > 0) {
          offset += Math.min(
            config.minNoteSpacing * 0.5,
            (graceMeta.stealTimeFollowing / 100) * config.minNoteSpacing,
          );
        } else if (graceMeta?.stealTimePrevious && graceMeta.stealTimePrevious > 0) {
          offset += Math.min(
            config.minNoteSpacing * 0.35,
            (graceMeta.stealTimePrevious / 100) * config.minNoteSpacing,
          );
        } else if (graceMeta?.makeTime && graceMeta.makeTime > 0) {
          offset += Math.min(
            config.minNoteSpacing * 0.35,
            (graceMeta.makeTime / 100) * config.minNoteSpacing,
          );
        }

        current.x = nextAnchorX - offset;
        const updatedLayout = calculateNoteLayout({
          noteSet: current.noteSet,
          x: current.x,
          staffY,
          staffLineSpacing,
          clef: current.clef,
          lineCount,
          voiceIndex: voiceIdx,
          noteIndex: current.noteIndex,
          measureIndex,
          stemXOffset: config.stemXOffset,
          stemYOffset: config.stemYOffset,
          forcedStemDirection: current.stemDirection,
          resolvedAccidentals,
          courtesyAccidentals: courtesyNotes,
          graceNoteScale: config.graceNoteScale,
          cueNoteScale: config.cueNoteScale,
          activeVoices: activeVoicesCount,
        });
        noteLayouts[i] = updatedLayout;
        anchorX =
          updatedLayout.x -
          accidentalReach(updatedLayout, staffLineSpacing, scaleOf(updatedLayout, config));
      }
    }
  });

  // 3b. One rest where every voice rests together (`RUL-R1`).
  //
  // *Behind Bars* on rests in polyphony: when all the voices of a staff are silent at the same
  // moment for the same length, one rest is printed, in the normal single-voice position. Two
  // rests of the same value stacked a space apart say the same silence twice, and push the
  // pair of them toward the edges of the staff — which is how two silent voices came to print
  // two semibreve rests, one hanging above the staff.
  //
  // The lowest voice keeps its rest and is laid out again as if it were alone; the others are
  // marked, not removed, so that selection and the model still see every voice's rest.
  if (activeVoicesCount > 1) {
    const restsByOnset = new Map<number, NoteLayout[]>();
    /** Each voice's written stretch of the bar, from its first onset to where it stops. */
    const voiceSpans: { start: number; end: number }[][] = [];

    voiceLayouts.forEach((voice) => {
      let onset = 0;
      const spans: { start: number; end: number }[] = [];

      for (const nl of voice) {
        if (nl.noteSet.notes[0].isGrace) continue;
        const key = onsetSnapper(measure)(onset);
        onset += nl.noteSet.getDurationValue();
        // A rest nobody prints is the voice being absent, not the voice resting.
        if (nl.noteSet.isRest && nl.noteSet.notes[0]?.noteheadDisplay?.hidden) continue;

        if (!restsByOnset.has(key)) restsByOnset.set(key, []);
        restsByOnset.get(key)!.push(nl);
        spans.push({ start: key, end: onsetSnapper(measure)(onset) });
      }

      voiceSpans.push(spans);
    });

    /*
     * The voices with something written at this moment — a note, a rest, or a note still held.
     *
     * Every voice that has content somewhere in the bar used to be counted, so a voice that
     * simply stops partway through — which MusicXML writes by not writing anything — kept the
     * two voices still resting after it from sharing a rest. Corelli's Trio Sonata Op. 4 No. 2
     * printed two pairs of quaver rests a hair apart in bar 18 that way.
     */
    const voicesAt = (key: number) =>
      voiceSpans.filter((spans) => spans.some((span) => span.start <= key && key < span.end))
        .length;

    restsByOnset.forEach((layouts, key) => {
      if (layouts.length < 2 || layouts.length !== voicesAt(key)) return;
      if (new Set(layouts.map((nl) => nl.voiceIndex)).size !== layouts.length) return;
      if (!layouts.every((nl) => canShareRest(nl, layouts[0]))) return;

      const keep = layouts.reduce((a, b) => (b.voiceIndex < a.voiceIndex ? b : a));
      const vIdx = keep.voiceIndex;
      const idx = voiceLayouts[vIdx].indexOf(keep);

      const alone = calculateNoteLayout({
        noteSet: keep.noteSet,
        x: keep.x,
        staffY,
        staffLineSpacing,
        clef: keep.clef,
        lineCount,
        voiceIndex: vIdx,
        noteIndex: keep.noteIndex,
        measureIndex,
        stemXOffset: config.stemXOffset,
        stemYOffset: config.stemYOffset,
        resolvedAccidentals,
        courtesyAccidentals: courtesyNotes,
        graceNoteScale: config.graceNoteScale,
        cueNoteScale: config.cueNoteScale,
        activeVoices: 1,
      });
      voiceLayouts[vIdx][idx] = alone;

      for (const nl of layouts) {
        if (nl === keep) continue;
        nl.restSharedWithVoice = vIdx;
        // Where the printed rest is, so a click on it can reach this voice's rest as well.
        nl.x = alone.x;
        nl.y = alone.y;
        nl.stemX = alone.stemX;
        nl.stemTopY = alone.stemTopY;
        nl.stemBottomY = alone.stemBottomY;
      }
    });
  }

  // 4. Handle polyphonic collisions (same onset, different voice)
  if (activeVoicesCount > 1) {
    const onsetMap = new Map<number, NoteLayout[]>();
    voiceLayouts.forEach((voice) => {
      let onset = 0;
      voice.forEach((nl) => {
        // Grace notes take no time, so they land on their principal's onset — but they are
        // not sounded with it and are placed to its left by the pass above, well clear of
        // anything in another voice. Letting one into this map made it collide with the note
        // it decorates, a second away in the same voice, and shunt that note to the right.
        if (nl.noteSet.notes[0].isGrace) return;
        // A rest another voice prints for it is not on the page to collide with.
        if (nl.restSharedWithVoice !== undefined) {
          onset += nl.noteSet.getDurationValue();
          return;
        }

        const qOnset = onsetSnapper(measure)(onset);
        if (!onsetMap.has(qOnset)) onsetMap.set(qOnset, []);
        onsetMap.get(qOnset)!.push(nl);
        onset += nl.noteSet.getDurationValue();
      });
    });

    onsetMap.forEach((layouts) => {
      if (layouts.length < 2) return;

      for (let i = 0; i < layouts.length; i++) {
        for (let j = i + 1; j < layouts.length; j++) {
          const l1 = layouts[i];
          const l2 = layouts[j];

          // Notes of one voice are spaced by the voice's own rules; this pass is only about
          // two voices meeting at the same moment.
          if (l1.voiceIndex === l2.voiceIndex) continue;

          let hasSecond = false;
          let hasUnison = false;
          let hasSameStemOverlap = false;

          const isStemmed = (nl: NoteLayout) =>
            !nl.noteSet.isRest &&
            nl.noteSet.duration !== Duration.Whole &&
            nl.noteSet.duration !== Duration.Breve &&
            nl.noteSet.duration !== Duration.Longa;

          if (
            activeVoicesCount >= 3 &&
            isStemmed(l1) &&
            isStemmed(l2) &&
            l1.stemDirection === l2.stemDirection &&
            Math.abs(l1.x - l2.x) < 0.1
          ) {
            const overlapTop = Math.max(l1.stemTopY, l2.stemTopY);
            const overlapBottom = Math.min(l1.stemBottomY, l2.stemBottomY);

            if (overlapTop <= overlapBottom + staffLineSpacing * 0.25) {
              hasSameStemOverlap = true;
            }
          }

          for (const nh1 of l1.noteheadLayouts) {
            for (const nh2 of l2.noteheadLayouts) {
              const diff = Math.abs(nh1.staffPosition - nh2.staffPosition);

              if (diff === 1) {
                // Secondary interval collision
                hasSecond = true;
              } else if (diff === 0) {
                // Same staff position
                const n1 = nh1.note;
                const n2 = nh2.note;

                const isHollow1 = l1.noteSet.duration === 'whole' || l1.noteSet.duration === 'half';
                const isHollow2 = l2.noteSet.duration === 'whole' || l2.noteSet.duration === 'half';

                if (n1.isRest || n2.isRest) {
                  hasUnison = true;
                } else if (isHollow1 !== isHollow2) {
                  // Gould p. 313: Hollow vs Filled unisons must be side-by-side
                  hasUnison = true;
                } else if (
                  n1.pitch?.midiNumber !== n2.pitch?.midiNumber ||
                  n1.pitch?.step !== n2.pitch?.step ||
                  n1.accidental !== n2.accidental
                ) {
                  // Cluster or cross-relation at same position
                  hasUnison = true;
                }
              }
            }
          }

          if (hasSecond || hasUnison || hasSameStemOverlap) {
            // Shift one voice to the right to resolve the collision.
            const shift = staffLineSpacing * 1.25;

            let target: NoteLayout;

            if (hasSecond) {
              // Gould Behind Bars p. 49:
              // On opposing stems at a second, the higher pitch (stem up) is placed
              // on the right, and the lower pitch (stem down) on the left, so stems
              // remain on the outside edges of the cluster.
              if (
                l1.stemDirection === StemDirection.Up &&
                l2.stemDirection === StemDirection.Down
              ) {
                target = l1;
              } else if (
                l2.stemDirection === StemDirection.Up &&
                l1.stemDirection === StemDirection.Down
              ) {
                target = l2;
              } else {
                // Stems in same direction: higher pitch on the right
                const avgPos1 =
                  l1.noteheadLayouts.reduce((sum, nh) => sum + nh.staffPosition, 0) /
                  (l1.noteheadLayouts.length || 1);
                const avgPos2 =
                  l2.noteheadLayouts.reduce((sum, nh) => sum + nh.staffPosition, 0) /
                  (l2.noteheadLayouts.length || 1);
                target = avgPos1 >= avgPos2 ? l1 : l2;
              }
            } else {
              // Gould Behind Bars p. 51:
              // Unisons that cannot share a notehead: stem-up note on the left,
              // stem-down note on the right.
              if (
                l1.stemDirection === StemDirection.Down &&
                l2.stemDirection === StemDirection.Up
              ) {
                target = l1;
              } else if (
                l2.stemDirection === StemDirection.Down &&
                l1.stemDirection === StemDirection.Up
              ) {
                target = l2;
              } else {
                target = l1.voiceIndex > l2.voiceIndex ? l1 : l2;
              }
            }

            target.x += shift;
            target.stemX += shift;
            target.noteheadLayouts.forEach((nh) => {
              nh.x += shift;
              // The accidental travels with its notehead. Left behind, as it used to be, it
              // ends up sitting under the other voice's note instead of in front of its own.
              if (nh.accidentalX !== undefined) nh.accidentalX += shift;
            });
          }
        }
      }
    });

    // 4b. Polyphonic rest collision with sounding chords (Gould *Behind Bars* p. 50).
    // When a rest coincides with sounding notes in other voices and cannot fit vertically
    // between them without colliding (or without being forced far off the staff), displace
    // the rest horizontally to the right of the sounding noteheads.
    onsetMap.forEach((layouts) => {
      const restLayouts = layouts.filter(
        (nl) => nl.noteSet.isRest && nl.restSharedWithVoice === undefined,
      );
      const soundingLayouts = layouts.filter((nl) => !nl.noteSet.isRest);

      const soundingNoteheads = soundingLayouts.flatMap((nl) => nl.noteheadLayouts);
      if (soundingNoteheads.length === 0) return;

      for (const rest of restLayouts) {
        const ext = restExtents(
          rest.isWholeBarRest === true ? Duration.Whole : rest.noteSet.duration,
          staffLineSpacing,
        );
        const restHeight = ext.bottom - ext.top;

        // Check if there are noteheads both above and below the rest's natural baseline
        const nhAbove = soundingNoteheads.filter((nh) => nh.y < staffY);
        const nhBelow = soundingNoteheads.filter((nh) => nh.y > staffY);

        const collidesVertically = soundingLayouts.some((nl) => {
          const top = Math.min(
            ...nl.noteheadLayouts.map((nh) => nh.y - 0.5 * staffLineSpacing),
            nl.stemTopY ?? Infinity,
          );
          const bottom = Math.max(
            ...nl.noteheadLayouts.map((nh) => nh.y + 0.5 * staffLineSpacing),
            nl.stemBottomY ?? -Infinity,
          );
          return rest.y + ext.bottom > top && rest.y + ext.top < bottom;
        });

        const trappedBetweenVoices =
          nhAbove.length > 0 &&
          nhBelow.length > 0 &&
          Math.min(...nhBelow.map((nh) => nh.y)) - Math.max(...nhAbove.map((nh) => nh.y)) <
            restHeight + staffLineSpacing;

        const staffHalfHeight = ((lineCount - 1) / 2) * staffLineSpacing;
        const staffTop = staffY - staffHalfHeight;
        const staffBottom = staffY + staffHalfHeight;

        const allTopReach = Math.min(
          ...soundingLayouts.map((nl) =>
            Math.min(...nl.noteheadLayouts.map((nh) => nh.y), nl.stemTopY ?? Infinity),
          ),
        );
        const canFitUp = allTopReach - restHeight >= staffTop - 0.1 * staffLineSpacing;
        const allBottomReach = Math.max(
          ...soundingLayouts.map((nl) =>
            Math.max(...nl.noteheadLayouts.map((nh) => nh.y), nl.stemBottomY ?? -Infinity),
          ),
        );
        const canFitDown = allBottomReach + restHeight <= staffBottom + 0.1 * staffLineSpacing;
        const cannotFitOnStaff = !canFitUp && !canFitDown;

        if (collidesVertically && (trappedBetweenVoices || cannotFitOnStaff)) {
          // Find rightmost edge of the sounding chord (noteheads, stems, and augmentation dots)
          let maxRightReach = rest.x;

          for (const nl of soundingLayouts) {
            maxRightReach = Math.max(maxRightReach, nl.x + staffLineSpacing * 0.6);
            if (nl.stemX !== undefined) {
              maxRightReach = Math.max(maxRightReach, nl.stemX + staffLineSpacing * 0.2);
              const hasUpFlag =
                nl.stemDirection === StemDirection.Up &&
                nl.noteSet.beamGroup === undefined &&
                FLAGGED_DURATIONS.has(nl.noteSet.duration);

              if (hasUpFlag && nl.stemTopY !== undefined) {
                const flagTopY = nl.stemTopY;
                const flagBottomY = nl.stemTopY + 3.0 * staffLineSpacing;

                if (staffY + ext.bottom > flagTopY && staffY + ext.top < flagBottomY) {
                  maxRightReach = Math.max(
                    maxRightReach,
                    nl.stemX + staffLineSpacing * FLAG_REACH_SPACES,
                  );
                }
              }
            }
            for (const nh of nl.noteheadLayouts) {
              maxRightReach = Math.max(maxRightReach, nh.x + staffLineSpacing * 0.6);
            }

            const maxDots = Math.max(0, ...nl.noteSet.notes.map((n) => n.dotCount || 0));

            if (maxDots > 0) {
              const chordRight = Math.max(nl.x, ...nl.noteheadLayouts.map((nh) => nh.x));
              const dotReach = chordRight + staffLineSpacing * (1.1 + (maxDots - 1) * 0.4);
              maxRightReach = Math.max(maxRightReach, dotReach);
            }
          }

          // Rest's left ink edge is at rest.x + ext.left (where ext.left is negative).
          // Place rest so its left ink edge clears maxRightReach with air.
          const targetX = maxRightReach - ext.left + staffLineSpacing * 0.3;
          let shift = Math.max(staffLineSpacing * 1.2, targetX - rest.x);
          const nextInMeasure = voiceLayouts
            .flat()
            .filter((nl) => printsSomething(nl.noteSet) && nl.x > rest.x + 0.1 * staffLineSpacing)
            .sort((a, b) => a.x - b.x)[0];
          const nextHasAccidental =
            nextInMeasure !== undefined &&
            nextInMeasure.noteheadLayouts.some((nh) => nh.accidentalX !== undefined);
          // `nextInMeasure.x` is the notehead's centre, so the air is measured from the head's
          // left edge, half a notehead out. Measured from the centre, a rest squeezed in between
          // two 16ths on the same staff ended two pixels off the next head.
          const nextLeftMargin =
            (nextHasAccidental ? 1.4 : 0.7) * staffLineSpacing + 0.6 * staffLineSpacing;
          let hasRoom =
            nextInMeasure === undefined ||
            rest.x + shift + ext.right <= nextInMeasure.x - nextLeftMargin;

          if (!hasRoom && nextInMeasure !== undefined && !nextHasAccidental) {
            const minClearShift = Math.max(
              staffLineSpacing * 1.0,
              maxRightReach - ext.left + staffLineSpacing * 0.2 - rest.x,
            );
            const tightLeftMargin = 1.0 * staffLineSpacing;

            if (rest.x + minClearShift + ext.right <= nextInMeasure.x - tightLeftMargin) {
              shift = minClearShift;
              hasRoom = true;
            }
          }

          if (hasRoom) {
            rest.displacedFromX = rest.x;
            rest.x += shift;
            rest.stemX += shift;
            rest.y = staffY;
            rest.stemTopY = staffY;
            rest.stemBottomY = staffY;
          }
        }
      }
    });

    // 4c. Deduplicate shared articulations and fermatas across voices at the same onset (Gould pp. 116, 118, 189).
    // - Gould p. 116 & 118: A single articulation applies to the whole chord / unison across voices.
    // - Gould p. 189: A single fermata placed above the stave applies to all voices on that stave.
    onsetMap.forEach((layouts) => {
      if (layouts.length < 2) return;

      const sorted = [...layouts].sort((a, b) => a.voiceIndex - b.voiceIndex);
      const claimedSides = new Map<'above' | 'below', Set<Articulation>>();

      claimedSides.set('above', new Set());
      claimedSides.set('below', new Set());

      for (const nl of sorted) {
        if (nl.noteSet.isRest || !nl.noteSet.notes || nl.noteSet.notes.length === 0) continue;
        const firstNote = nl.noteSet.notes[0];
        const arts = firstNote.articulations || [];

        if (arts.length === 0) continue;

        const suppressed: Articulation[] = [];

        for (const art of arts) {
          const side = articulationSide(
            art,
            nl.stemDirection,
            nl.voiceIndex,
            nl.activeVoices,
            firstNote.placement?.aboveBelow,
          );

          if (claimedSides.get(side)!.has(art)) {
            // An earlier voice already claims this articulation on this side at this onset
            suppressed.push(art);
          } else {
            claimedSides.get(side)!.add(art);
          }
        }

        if (suppressed.length > 0) {
          nl.suppressedArticulations = [...(nl.suppressedArticulations ?? []), ...suppressed];
        }
      }

      // Also for unisons across voices: unison noteheads share a single articulation
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const l1 = sorted[i];
          const l2 = sorted[j];

          if (l1.noteSet.isRest || l2.noteSet.isRest) continue;
          const hasUnison = l1.noteheadLayouts.some((nh1) =>
            l2.noteheadLayouts.some((nh2) => Math.abs(nh1.staffPosition - nh2.staffPosition) === 0),
          );

          if (hasUnison) {
            const arts1 = new Set(l1.noteSet.notes[0]?.articulations ?? []);
            const arts2 = l2.noteSet.notes[0]?.articulations ?? [];

            for (const art of arts2) {
              if (arts1.has(art)) {
                l2.suppressedArticulations = l2.suppressedArticulations ?? [];

                if (!l2.suppressedArticulations.includes(art)) {
                  l2.suppressedArticulations.push(art);
                }
              }
            }
          }
        }
      }
    });

    /*
     * Accidentals belong to the chord, and at one onset the voices share it.
     *
     * Each voice packed its own columns and both started at the first one, so two notes a
     * third apart in different voices had their sharps printed one over the other. The same
     * zig-zag rule (Gould p. 91) applied to everything sounding at once separates them, and
     * it has to run after the pass above: that one displaces noteheads across the stem, which
     * moves the chord's left edge the columns are measured from.
     */
    onsetMap.forEach((layouts) => {
      const marked = layouts.flatMap((nl) =>
        nl.noteheadLayouts.filter((nh) => nh.accidentalX !== undefined),
      );
      // One accidental is enough: it is placed from its own chord, and the other voice's heads
      // at the same moment are just as much in its way.
      if (marked.length === 0 || layouts.length < 2) return;

      // Each head by its own width, as within one chord: Fauré's *Libera me* had a natural in
      // the lower voice set into the semibreves over it.
      const leftX = Math.min(
        ...layouts.flatMap((nl) =>
          nl.noteheadLayouts.map((nh) =>
            accidentalEdgeOf(nh, staffLineSpacing * scaleOf(nl, config), nl.lineCount),
          ),
        ),
      );
      const { columnOf, columnOffsets } = packAccidentalColumns(marked);

      marked.forEach((nh) => {
        nh.accidentalX =
          leftX -
          staffLineSpacing * (ACCIDENTAL_CHORD_CLEARANCE + columnOffsets[columnOf.get(nh) ?? 0]);
      });
    });
  }

  // 5. Centre a whole-bar rest.
  //
  // A rest that is the whole of a voice's bar is a statement about the bar, not an event
  // at beat one, so it sits in the middle of it whatever the metre (Behind Bars). Every
  // other rest keeps the onset position the spacing pass gave it.
  //
  // Centred between the barlines, less anything that is not the bar's own music: a clef or
  // key change at the start, courtesy signatures at the end. Note that the *signature* width
  // is what is excluded, not the whole header — the header also carries the generic spacing
  // padding every bar gets before its first note, and measuring from beyond that pushed the
  // rest about a staff space right of centre on every ordinary empty bar.
  //
  // And the signature is only excluded on the staff that actually prints one. `signatureWidth`
  // is a property of the *column*: the spacing pass reserves the widest signature block across
  // every staff at this measure, so one clef change anywhere in the score widens the block on
  // all of them. Charging that to a staff that prints nothing there moves its rest off the
  // centre of its own bar by half another instrument's clef — 1.5 spaces on all 35 staves of a
  // full score, which is what this looked like when it was found.
  const openingShift = openingClefShift ?? 0;
  const closingShift = closingClefShift ?? 0;
  const printsOwnSignature =
    !excludeSignatures &&
    (measure.clef !== undefined ||
      measure.keySignature !== undefined ||
      (!measure.unmetered && (measure.timeSignature ?? meta?.timeSignature) !== undefined));
  const hasStartRepeatHere = (meta?.repeats || []).some((r) => r.type === 'start');
  const ownAfterBarlineSig =
    !excludeSignatures &&
    (measure.keySignature !== undefined ||
      (!measure.unmetered && (measure.timeSignature ?? meta?.timeSignature) !== undefined));
  const afterBarlineSigWidth =
    spacingData && !isSystemStart
      ? (spacingData.components.keySigWidth ?? 0) + (spacingData.components.timeSigWidth ?? 0)
      : signatureWidth;
  const bodyStartX =
    x +
    openingShift +
    (hasStartRepeatHere
      ? signatureWidth
      : ownAfterBarlineSig
        ? afterBarlineSigWidth
        : isSystemStart && printsOwnSignature
          ? signatureWidth
          : 0);
  // The same at the bar's end: the courtesy signatures before a system break are reserved across
  // the column, and a staff that prints none centres its rest in the whole of its bar. Charged
  // the other staves' courtesy clef, Vivaldi's *Siciliana* had a silent bar's rest two and a
  // half spaces left of centre. If a mid-system preparatory clef follows on the joined group,
  // closingShift accounts for the shifted barline.
  const printsOwnCourtesy =
    courtesyClef !== undefined || courtesyKey !== undefined || courtesyTime !== undefined;
  const bodyEndX =
    (printsOwnCourtesy ? bodyRightX(x, width, spacingData) : x + width) + closingShift;
  const barCentreX = (bodyStartX + bodyEndX) / 2;

  for (const noteLayouts of voiceLayouts) {
    const visibleLayouts = noteLayouts.filter((nl) => printsSomething(nl.noteSet));
    if (visibleLayouts.length !== 1) continue;
    const only = visibleLayouts[0];
    if (!only.noteSet.isRest || only.noteSet.isGrace) continue;

    // Drawn with the semibreve rest, but only when it really is the bar's own rest — its
    // duration is the bar's, or it is a semibreve rest filling the bar with all other padding
    // rests in the voice kept hidden. A lone crotchet rest in a bar of 4/4 is a bar that does
    // not add up, not a silent one, and saying so with a semibreve would hide the fact.
    // In an upbeat/pickup bar, rests show their metric position and must not be centred (Behind Bars p. 160).
    const barQuarters = currentTimeSignature.beats * (4 / currentTimeSignature.beatType);
    const isPickupBar = Boolean(measure.isPickup || meta?.isPickup);
    const isWholeBar =
      (!isPickupBar && Math.abs(only.noteSet.getDurationValue() - barQuarters) < 1e-6) ||
      (only.noteSet.duration === Duration.Whole &&
        !only.noteSet.isDotted &&
        noteLayouts.every((nl) => nl === only || !printsSomething(nl.noteSet)));

    only.isWholeBarRest = isWholeBar;

    if ((isPickupBar && !isWholeBar) || only.displacedFromX !== undefined) continue;

    const shift = barCentreX - only.x;
    only.x += shift;
    only.stemX += shift;
  }

  // 6. Move a rest clear of the other voice's notes.
  //
  // A rest in polyphony is already displaced a space off centre so the reader can tell whose
  // it is (see `calculateNoteLayout`), but a space is only a guess: it is measured from the
  // staff, not from the voice it has to avoid. Where the other voice happens to be playing
  // there — Op. 27's twenty-eighth bar, whose accompaniment begins on the middle line under
  // the melody's opening rest — the two are drawn on top of each other, notehead, accidental
  // and all.
  //
  // So the guess is checked. The rest keeps the direction its voice was given and steps
  // outward a staff space at a time until it clears; whole spaces, so that it lands on a line
  // or in a space rather than between them.
  if (activeVoicesCount > 1) {
    const ls = staffLineSpacing;

    /**
     * The rest `NoteRenderer` will actually draw for this layout.
     *
     * A bar's rest is set with the semibreve rest whatever the metre, and that glyph hangs a
     * space higher than the one its written duration would have. Displacing the voice by the
     * written duration's box moves it from the wrong starting point.
     */
    const restDurationOf = (nl: NoteLayout) =>
      nl.isWholeBarRest === true ? Duration.Whole : nl.noteSet.duration;

    /** What a note occupies horizontally, its accidental and stem included. */
    const noteBox = (nl: NoteLayout) => {
      if (nl.restSharedWithVoice !== undefined) return undefined;
      if (!printsSomething(nl.noteSet)) return undefined;
      const ys = nl.noteheadLayouts.map((nh) => nh.y);

      if (ys.length === 0 && nl.noteSet.isRest) {
        const ext = restExtents(restDurationOf(nl), ls);
        return {
          x1: nl.x + ext.left,
          x2: nl.x + ext.right,
          y1: nl.y + ext.top,
          y2: nl.y + ext.bottom,
        };
      }
      if (ys.length === 0) return undefined;

      const accidentalXs = nl.noteheadLayouts
        .map((nh) => nh.accidentalX)
        .filter((ax): ax is number => ax !== undefined);

      const stemYs = [nl.stemTopY, nl.stemBottomY].filter((y): y is number => y !== undefined);
      const allYs = [...ys, ...stemYs];

      return {
        x1: Math.min(nl.x, ...accidentalXs) - ls * 0.8,
        x2: Math.max(nl.x, nl.stemX ?? nl.x) + ls * 0.8,
        // Half a notehead, and a little air on top of it: a rest that merely fails to
        // overlap still reads as touching.
        y1: Math.min(...allYs) - ls * 0.5,
        y2: Math.max(...allYs) + ls * 0.5,
      };
    };

    const boxesByVoice = voiceLayouts.map((layouts, vIdx) => {
      const boxes = layouts.map(noteBox).filter((b): b is NonNullable<typeof b> => b !== undefined);

      const hasOtherVoice = voiceLayouts.some((other, i) => i !== vIdx && other.length > 0);

      for (let i = 0; i < layouts.length; i++) {
        const nl = layouts[i];
        if (nl.noteSet.isRest || nl.noteSet.isGrace) continue;
        const hasTie = nl.noteSet.notes.some(
          (n) =>
            n.tie || n.tieSpans?.some((s) => s.placement === 'start' || s.placement === 'continue'),
        );
        if (!hasTie) continue;

        const nextInVoice = layouts.slice(i + 1).find((other) => !other.noteSet.isGrace);
        const startX = nl.x;
        const endX = nextInVoice ? nextInVoice.x : x + width;
        if (endX <= startX) continue;

        const span = endX - startX;
        const arch = curveArchHeight(span, ls, 0.5);

        // In polyphony, a single note's tie curves on its stem side; alone, opposite its stem.
        const dir =
          nl.noteheadLayouts.length < 2
            ? hasOtherVoice
              ? nl.stemDirection === StemDirection.Up
                ? 'up'
                : 'down'
              : nl.stemDirection === StemDirection.Up
                ? 'down'
                : 'up'
            : undefined;

        for (const nh of nl.noteheadLayouts) {
          const nhDir =
            dir ??
            (nl.noteheadLayouts.length > 1 ? (nh.staffPosition > 0 ? 'up' : 'down') : 'down');

          if (nhDir === 'up') {
            boxes.push({
              x1: startX,
              x2: endX,
              y1: nh.y - arch - ls * 0.4,
              y2: nh.y + ls * 0.1,
            });
          } else {
            boxes.push({
              x1: startX,
              x2: endX,
              y1: nh.y - ls * 0.1,
              y2: nh.y + arch + ls * 0.4,
            });
          }
        }
      }

      return boxes;
    });

    /**
     * The rests already set, by voice. A rest steps clear of the other voices' notes and ties,
     * and must clear their rests as well: the *Agnus Dei*'s alto quaver rest and the soprano's
     * crotchet rest, both stepped off the same notes, landed on the same spot (EYE-R5).
     */
    const placedRests: { vIdx: number; x1: number; x2: number; y1: number; y2: number }[] = [];

    voiceLayouts.forEach((layouts, vIdx) => {
      const noteObstacles = boxesByVoice.filter((_, i) => i !== vIdx).flat();

      for (const nl of layouts) {
        if (!nl.noteSet.isRest || nl.noteSet.isGrace) continue;
        if (nl.restSharedWithVoice !== undefined || nl.displacedFromX !== undefined) continue;
        if (!printsSomething(nl.noteSet)) continue;

        const others = [...noteObstacles, ...placedRests.filter((r) => r.vIdx !== vIdx)];
        const ext = restExtents(restDurationOf(nl), ls);

        if (others.length === 0) {
          placedRests.push({
            vIdx,
            x1: nl.x + ext.left,
            x2: nl.x + ext.right,
            y1: nl.y + ext.top,
            y2: nl.y + ext.bottom,
          });
          continue;
        }

        const isUpper =
          nl.stemDirection !== undefined
            ? nl.stemDirection === StemDirection.Up
            : voiceDominantDir[vIdx] !== undefined
              ? voiceDominantDir[vIdx] === StemDirection.Up
              : vIdx % 2 === 0;
        const step = isUpper ? -ls : ls;
        const maxSteps = 6;

        // The rest steps outward until it clears, and is allowed off the staff to do it.
        //
        // Keeping it on the staff was tried, twice, and both were measured over the 50-score
        // corpus and reverted. Refusing to leave the staff at all took `rest-outside-staff` to
        // zero and collisions from 108 to **136** — the rests that leave the staff are the ones
        // with nowhere on it to go, and holding them there puts them through a notehead.
        // Trying the opposite direction on the staff first was gentler and still negative:
        // 4 fewer off-staff rests for 5 more collisions. A rest overlapping a notehead is a
        // worse fault than a rest set high, so the excursion stands.
        //
        // The 13 that go off the staff are a spacing problem wearing a rest's clothes — the bar
        // is too narrow for the two voices to be written apart — and moving the rest is the
        // wrong lever. See `LIB-OPEN-4`.
        for (let taken = 0; taken < maxSteps; taken++) {
          const x1 = nl.x + ext.left;
          const x2 = nl.x + ext.right;
          const y1 = nl.y + ext.top;
          const y2 = nl.y + ext.bottom;
          // The boxes stand half a space off each head's centre, which is where a notehead's ink
          // ends, so a rest stopping at the box edge touches the head. It keeps the air the audit's
          // `rest-crowds-note` asks for (0.6 of a space) beyond that edge.
          const air = 0.6 * ls;
          const hits = others.some(
            (b) => x1 < b.x2 && x2 > b.x1 && y1 < b.y2 + air && y2 > b.y1 - air,
          );

          if (!hits) break;

          nl.y += step;
          nl.stemTopY = nl.y;
          nl.stemBottomY = nl.y;
        }

        placedRests.push({
          vIdx,
          x1: nl.x + ext.left,
          x2: nl.x + ext.right,
          y1: nl.y + ext.top,
          y2: nl.y + ext.bottom,
        });
      }
    });
  }

  // 6. A rest inside a beamed group is kept clear of the beams over it (Gould p. 178).
  //
  // The beams are drawn later, from the stems either side, so the line is estimated here from
  // their tips and the beam count: a demisemiquaver rest under a semiquaver group's beams was
  // set with its top in the third beam, sixty times through Beethoven's Op. 2 No. 3 (EYE-R7).
  // The rest steps away from the beam by whole spaces.
  const beamLevels = (d: Duration): number =>
    d === Duration.Eighth
      ? 1
      : d === Duration.Sixteenth
        ? 2
        : d === Duration.ThirtySecond
          ? 3
          : d === Duration.SixtyFourth
            ? 4
            : d === Duration.OneHundredTwentyEighth
              ? 5
              : 0;

  for (const layouts of voiceLayouts) {
    for (let i = 1; i < layouts.length - 1; i++) {
      const rest = layouts[i];
      if (!rest.noteSet.isRest || rest.noteSet.isGrace || rest.isWholeBarRest) continue;

      const before = layouts
        .slice(0, i)
        .reverse()
        .find((nl) => !nl.noteSet.isRest && !nl.noteSet.isGrace);
      const after = layouts.slice(i + 1).find((nl) => !nl.noteSet.isRest && !nl.noteSet.isGrace);
      if (!before || !after) continue;
      const group = before.noteSet.beamGroup;
      if (group === undefined || after.noteSet.beamGroup !== group) continue;
      if (before.stemDirection !== after.stemDirection) continue;

      const up = before.stemDirection === StemDirection.Up;
      const tipOf = (nl: NoteLayout) => (up ? nl.stemTopY : nl.stemBottomY);
      const span = after.x - before.x;
      if (!(span > 0)) continue;
      const tip = tipOf(before) + ((tipOf(after) - tipOf(before)) * (rest.x - before.x)) / span;
      const levels = Math.max(
        beamLevels(before.noteSet.duration),
        beamLevels(after.noteSet.duration),
      );
      if (levels === 0) continue;
      // The beams' inner edge: the first is half a space thick, each further one three quarters
      // of a space on, and a quarter space of air past it.
      const inner = staffLineSpacing * (0.5 + 0.75 * (levels - 1) + 0.25);
      const ext = restExtents(rest.noteSet.duration, staffLineSpacing);

      for (let step = 0; step < 4; step++) {
        const clear = up ? rest.y + ext.top >= tip + inner : rest.y + ext.bottom <= tip - inner;
        if (clear) break;
        rest.y += up ? staffLineSpacing : -staffLineSpacing;
        rest.stemTopY = rest.y;
        rest.stemBottomY = rest.y;
      }
    }
  }

  let courtesyConfig: MeasureLayout['courtesyConfig'];

  if (spacingData?.courtesyWidths) {
    const cw = spacingData.courtesyWidths;
    const bodyEndX =
      x +
      spacingData.headerWidth +
      (spacingData.onsetToX.get(quantizeOnset(measure.getTotalDuration())) ?? 0);
    const courtesyPadding = courtesySignatureGap(config);
    // The warning clef goes before the closing barline and the key and time after it
    // (Gould p. 10), so the barline sits at the end of the clef's block, not before it.
    const barlineX = bodyEndX + cw.clefBlock;

    courtesyConfig = {
      totalWidth: cw.total,
      clef: courtesyClef,
      keySignature: courtesyKey,
      timeSignature: courtesyTime,
      clefX: cw.clef > 0 ? bodyEndX + courtesyPadding : undefined,
      keySigX: cw.keySig > 0 ? barlineX + courtesyPadding : undefined,
      timeSigX: cw.timeSig > 0 ? barlineX + courtesyPadding + cw.keySig : undefined,
    };
  }

  const onsetColumns = Array.from(onsetToX, ([onset, columnX]) => ({ onset, x: columnX })).sort(
    (a, b) => a.onset - b.onset,
  );

  // Compute staff-local internal barline X positions for independent-bar-length polymeter
  // (Behind Bars pp. 180–181).
  const systemBarQuarters = Math.max(
    (currentTimeSignature.beats * 4) / currentTimeSignature.beatType,
    ...measure.voices.map((_, vIdx) => measure.getTotalDuration(vIdx, currentTimeSignature)),
  );
  const internalBarlineOffsets = measure.getInternalBarlineOffsets(systemBarQuarters);
  let internalBarlineXs: number[] | undefined;

  if (internalBarlineOffsets.length > 0 && onsetColumns.length > 0) {
    const xs: number[] = [];

    for (const offset of internalBarlineOffsets) {
      const exactIdx = onsetColumns.findIndex((c) => Math.abs(c.onset - offset) < 1e-3);

      if (exactIdx !== -1) {
        const colX = onsetColumns[exactIdx].x;
        const prevX = exactIdx > 0 ? onsetColumns[exactIdx - 1].x : startX;
        // Place the local barline just before the notehead at `offset`
        xs.push(Math.max((prevX + colX) / 2, colX - staffLineSpacing * 1.1));
      } else {
        // Interpolate between surrounding onset columns
        const afterIdx = onsetColumns.findIndex((c) => c.onset > offset);

        if (afterIdx > 0) {
          const prev = onsetColumns[afterIdx - 1];
          const next = onsetColumns[afterIdx];
          const t = (offset - prev.onset) / Math.max(1e-4, next.onset - prev.onset);
          xs.push(prev.x + t * (next.x - prev.x));
        }
      }
    }
    if (xs.length > 0) internalBarlineXs = xs;
  }

  return {
    measure: effectiveMeasure,
    x,
    width,
    voiceLayouts,
    noteLayouts: voiceLayouts.flat(), // Flattened for simple renderers
    measureNumber,
    measureIndex,
    onsetColumns,
    measureUuid: measure.uuid,
    metadata: meta,
    cancelKeySignature:
      measureIndex > 0 &&
      measure.keySignature &&
      !sameKeySignature(currentKeySignature, measure.keySignature)
        ? currentKeySignature
        : undefined,
    headerConfig,
    courtesyConfig,
    internalBarlineXs,
  };
}

/**
 * Resolves whether an articulation lands above or below the staff/notes for a given voice.
 * Matches Gould *Behind Bars* pp. 116–118, 189 and NoteRenderer logic.
 */
export function articulationSide(
  art: Articulation,
  stemDirection: StemDirection,
  voiceIndex: number,
  activeVoices: number,
  forcedAboveBelow?: 'above' | 'below',
): 'above' | 'below' {
  if (
    art === Articulation.Fermata ||
    art === Articulation.Caesura ||
    art === Articulation.BreathMark ||
    art === Articulation.Marcato
  ) {
    return 'above';
  }

  if (forcedAboveBelow === 'above') return 'above';
  if (forcedAboveBelow === 'below') return 'below';

  if (activeVoices > 1) {
    const isOuter = voiceIndex === 0 || voiceIndex === activeVoices - 1;

    if (isOuter) {
      return stemDirection === StemDirection.Up ? 'above' : 'below';
    }

    // Inner voice: place on notehead side
    return stemDirection === StemDirection.Up ? 'below' : 'above';
  }

  return stemDirection === StemDirection.Up ? 'below' : 'above';
}
