import type { CourtesyAccidentalMode } from './AccidentalDisplay.js';
import type { MusicBlockMood } from './MusicBlock.js';
import type { NoteNameStyle } from './NoteNameStyle.js';

/** Where a note's printed name goes: see `LayoutConfig.noteNamePlacement`. */
export type NoteNamePlacement = 'none' | 'notehead' | 'above' | 'below';

/** Score-wide shape-note system: Aikin 7-shape (Do–Ti) or Sacred Harp 4-shape (Fa–Sol–La–Mi). */
export type ShapeNoteSystem = 'none' | 'aikin-7' | 'sacred-harp-4';

/**
 * Layout engine configuration
 */
export interface LayoutConfig {
  // No canvasWidth, we use pageWidth/pageHeight derived from paper size
  marginTop: number;
  marginLeft: number;
  marginRight: number;
  marginBottom: number;
  titleHeight: number;
  staffLineSpacing: number; // Space between staff lines (the base unit 'U')
  staffMargin: number; // Multiplier of staffLineSpacing
  partMargin?: number; // Multiplier of staffLineSpacing between staves of different parts
  systemMargin: number; // Multiplier of staffLineSpacing
  /**
   * A ceiling on how many bars a system may hold — not a target.
   *
   * The break search is decided by width; this only bounds how far back it looks. Set low it
   * overrides the engraving, which is why it is a setting at all, but the default has to be
   * high enough never to argue with a well-spaced page: six was fewer than a page of 3/8 bars
   * wants, and capped Für Elise at six where the width allowed seven.
   */
  measuresPerLine: number;
  clefWidth: number; // Multiplier of staffLineSpacing
  trebleClefYOffset: number; // Multiplier of staffLineSpacing
  bassClefYOffset: number; // Multiplier of staffLineSpacing
  noteDotDistance: number; // Multiplier of staffLineSpacing
  titleSubtitleSpacing: number; // Multiplier of staffLineSpacing
  subtitleScoreSpacing: number; // Multiplier of staffLineSpacing
  /**
   * The closest two onsets may ever be, in staff spaces — the floor under the spacing law,
   * not the spacing itself. Two noteheads are a little over one space wide between them.
   */
  minNoteSpacing: number; // Multiplier of staffLineSpacing
  /**
   * The room a quarter note earns, in staff spaces, before the duration curve is applied.
   *
   * Gould's spacing table (*Behind Bars* p. 39) reads as a square-root law anchored here: at
   * four spaces to the crotchet it gives a minim 5.7, a quaver 2.8 and a semiquaver 2.
   */
  quarterNoteSpacing: number;
  /**
   * Exponent of the horizontal spacing curve: how much extra room a longer note earns.
   * 1.0 divides space linearly by duration; 0.5 (the default, and conventional practice)
   * gives a whole note twice a quarter's discretionary space rather than four times.
   * Optional so a LayoutConfig persisted before the curve existed still resolves.
   */
  spacingExponent?: number;
  firstSystemIndentation: number; // Multiplier of staffLineSpacing
  musicFont: 'Standard' | 'Leland' | 'Jazz';
  showMeasureNumbers: boolean;
  measureNumberMode: 'system' | 'interval' | 'measure';
  measureNumberInterval: number;
  /**
   * `auto`: full names on the first system and abbreviations on every later one, where more
   * than one part is shown (Gould); nothing on a solo part. The others are explicit choices.
   */
  partNameDisplay: 'auto' | 'everywhere' | 'firstSystem' | 'never';
  /**
   * Hide abbreviated part names inside the sticky left header while scrolling horizontally in
   * Strip view (keeping only the brace/brackets, clef, key signature and time signature).
   */
  hideStripStickyPartNames?: boolean;
  groupMultiMeasureRests: boolean;
  /**
   * Automatically choose page breaks at multi-bar rests or silent bars near the bottom of a page
   * so performers have time to turn the page, and print "V.S." (Volti Subito) when no rest is
   * available (*Behind Bars* pp. 483–485).
   */
  optimizePageTurns?: boolean;
  titleStyle: TextStyle;
  subtitleStyle: TextStyle;
  composerStyle: TextStyle;
  arrangerStyle?: TextStyle;
  dedicationStyle?: TextStyle;
  pageWidth: number;
  pageHeight: number;
  tempoStyle: TextStyle;
  lyricsStyle: TextStyle;
  /** Instrument names down the left of a system. */
  partNameStyle?: TextStyle;
  /** Bar numbers above the staff. */
  measureNumberStyle?: TextStyle;
  clefKeySignatureSpacing: number; // Multiplier of staffLineSpacing
  /**
   * Where each note's name is printed, for beginner and classroom scores: inside its notehead,
   * above or below it, or not at all.
   */
  noteNamePlacement: NoteNamePlacement;
  /**
   * Shape-note system mapping diatonic scale degrees to distinct notehead shapes
   * (*Behind Bars* / Aikin 7-shape / Sacred Harp 4-shape).
   */
  shapeNotes?: ShapeNoteSystem;
  /**
   * Whether those names read `C D E` or `Do Re Mi`. The reader's preference, not the score's:
   * the viewer fills it in at render time and `sanitizeStoredLayoutConfig` keeps it out of
   * anything saved.
   */
  noteNameStyle?: NoteNameStyle;
  /**
   * Fine-tune multipliers on top of the conventional clef sizes. These used to carry the
   * correction for a base scale that was simply too small — the bass sat at 0.8 — which is now
   * fixed in the glyph itself, so both rest at 1. Neither is exposed in the UI, and a score's
   * stored config is a partial, so no saved score carries the old value.
   */
  bassClefScale: number;
  trebleClefScale: number;
  clefLeftPadding: number; // Multiplier of staffLineSpacing
  midMeasureClefWidth: number; // Multiplier of staffLineSpacing
  keySignatureStepWidth: number; // Multiplier of staffLineSpacing
  keySignatureRightPadding: number; // Multiplier of staffLineSpacing
  timeSignatureWidth: number; // Multiplier of staffLineSpacing
  timeSignatureYOffset: number; // Multiplier of staffLineSpacing
  stemXOffset: number; // Multiplier of staffLineSpacing (horizontal offset from notehead)
  stemYOffset: number; // Multiplier of staffLineSpacing (vertical offset adjustment)
  repeatBarlinePadding: number; // Multiplier of staffLineSpacing
  graceNotePadding: number; // Multiplier of staffLineSpacing
  graceNoteAccidentalPadding: number; // Multiplier of staffLineSpacing
  graceNoteScale: number; // Scale factor for grace notes
  cueNoteScale: number; // Scale factor for cue-sized notes
  /**
   * Stroke weights, all multipliers of `staffLineSpacing`.
   *
   * These are not interchangeable. Engraved music relies on the hierarchy between them —
   * a barline reads heavier than a staff line, a ledger line heavier still — so a single
   * shared "thin" weight erases information the reader uses at small staff sizes. Defaults
   * follow standard trade practice (the SMuFL engraving defaults encode the same values).
   */
  thinLineWidth: number; // Generic hairline: diagrams, brackets, incidental rules
  thickLineWidth: number; // Heavy barline
  beamThickness: number; // Beam
  beamSpacing: number; // Gap between adjacent beams
  staffLineWidth: number; // Staff line
  barlineWidth: number; // Thin barline, and the system's left joining line
  ledgerLineWidth: number; // Ledger line — deliberately heavier than a staff line
  stemWidth: number; // Stem, both the flagged and the beamed path
  /**
   * Drawn marks that are neither staff furniture nor stems: hairpins, tuplet and volta
   * brackets, ottava, pedal and glissando lines, lyric extensions, the rehearsal-mark box.
   * These were fixed pixel values, so they stayed hairline as the staff grew and crowded it
   * as the staff shrank.
   *
   * 0.16 is Bravura's, and it is Bravura's for every one of them: `hairpinThickness`,
   * `tupletBracketThickness`, `repeatEndingLineThickness`, `octaveLineThickness`,
   * `pedalLineThickness`, `lyricLineThickness` and `textEnclosureThickness` are all the same
   * number in the font's `engravingDefaults`. That unanimity is why they can go on sharing
   * one constant. It was 0.13 — chosen to reproduce the older fixed-pixel appearance, which
   * is not a reason to keep it now there is a reference value.
   */
  markWidth: number;
  /** Bravura engraving defaults for barlines and brackets */
  barlineSeparation: number; // Multiplier of staffLineSpacing (Bravura: 0.4)
  repeatBarlineDotSeparation: number; // Multiplier of staffLineSpacing (Bravura: 0.16)
  dashedBarlineDashLength: number; // Multiplier of staffLineSpacing (Bravura: 0.5)
  dashedBarlineGapLength: number; // Multiplier of staffLineSpacing (Bravura: 0.25)
  bracketThickness: number; // Multiplier of staffLineSpacing (Bravura: 0.5)
  subBracketThickness: number; // Multiplier of staffLineSpacing (Bravura: 0.16)
  aboveStaffMarkYOffset: number; // Multiplier for rehearsal marks, text above staff
  paperSize: PaperSize | 'Custom';
  /**
   * Set when auto-fit had to move the whole score onto bigger paper to fit its staves,
   * recording what it grew from. A view showing only a few of those staves reverts to it:
   * one flute line does not need the conductor's A3.
   */
  autoPaperEscalatedFrom?: PaperSize | 'Custom';
  orientation: 'portrait' | 'landscape';
  showLayoutBreaks?: boolean;
  /**
   * Suppress whole-bar rests in empty measures — used during stylus / handwriting note entry
   * so empty bars present a clean staff to write on, like StaffPad.
   */
  hideEmptyMeasureRests?: boolean;
  theme?: 'light' | 'dark';
  connectBarlines?: boolean;
  /**
   * Drop staves that rest for a whole system, the way a printed orchestral score
   * does. The first system always shows everything, so the reader learns the
   * instrumentation before staves start disappearing.
   *
   * Unset, it is on for a full score — twelve staves or more — where Gould expects it and where
   * a page of silent staves costs a system a page, and off otherwise. `false` keeps every staff.
   */
  hideEmptyStaves?: boolean;
  /**
   * The score's own tempo is a playback setting only: no metronome mark opens the score. Set by
   * the importer for a file that writes none — a *Larghetto* with no `♩ =` — so that the
   * default 120 is not printed as if the composer had written it. Setting a tempo clears it.
   */
  hideScoreTempo?: boolean;
  /**
   * Which courtesy accidentals are printed, in parentheses (`RUL-A1`); see
   * `CourtesyAccidentalMode`. Absent means `'none'`: an imported score already prints what its
   * editor chose, and adding signs to it would overrule them. Scores begun in ScoreLabs start
   * at `'nextBar'`, which is what *Behind Bars* recommends.
   */
  courtesyAccidentals?: CourtesyAccidentalMode;
  /**
   * Print a drum key at the head of the first page: a short percussion staff with each drum the
   * kit part uses, on its line and with its head, and its name beneath — the legend a drum chart
   * opens with, so a reader does not have to guess which line is the floor tom.
   */
  drumKey?: boolean;
  /**
   * The names the drum key prints, by General MIDI number, in the language of whoever turned the
   * key on — what a part name is too. A drum missing here prints its English name.
   */
  drumKeyLabels?: Record<string, string>;
  /**
   * Stretch the final system of the score to the full width, as every other system is.
   *
   * Off by default, which is what a printed score does: a two-bar ending is left two bars
   * long rather than spread across the page. On, every system including the last fills the
   * measure — the look most software defaults to, and what some engravers prefer for lead
   * sheets and worksheets where a ragged final line reads as unfinished.
   */
  justifyLastSystem?: boolean;
  showCourtesySignatures?: boolean;
  annotations?: ScoreAnnotation[];
  /**
   * Translated prefix shown before the arranger's name on the cover page, e.g. "Arr." or "Arr."
   * Defaults to the English "Arr." when not provided.
   */
  coverPageArrangedBy?: string;
  /**
   * Translated prefix shown before the lyricist's name on the cover page, e.g. "Words by" or "Lletra de".
   * Defaults to the English "Words by" when not provided.
   */
  coverPageWordsBy?: string;
  isResolved?: boolean;
  pageless?: boolean;
  stripMode?: boolean;
  isFreeStyle?: boolean;
  hideFreeStyleToolbar?: boolean;
  scoreType?: 'classic' | 'chordChart' | 'kids';
  /**
   * Maximum instruments allowed for this score on a free tier.
   * Defaults to 6, or higher if the score was copied/opened with more parts.
   */
  maxInstruments?: number;
  /**
   * Kids mode's multi-instrument grid state, JSON-serialised (an array of
   * per-part block placements, each with a beat offset). Riding along here
   * means undo/reload restore the grid exactly, with no signature-matching
   * needed to reverse-engineer it from the synthesised measures.
   */
  kidsGrid?: string;
  /** The mood chosen at creation time, used to curate which chord blocks the Kids palette shows. */
  kidsMood?: MusicBlockMood;
  /**
   * PDF OCR import metadata (measure confidence, checked bars) preserved for the review bar.
   */
  pdfOcrV2?: unknown;
  /**
   * Audio-to-score import metadata (bar confidence, audio spans, checked bars) for the review bar.
   */
  audioImportV1?: unknown;
  /**
   * Indices of movements that are hidden in the viewer/editor.
   * A hidden movement is represented as a single white placeholder page showing only its name,
   * without laying out or rendering its measures/notes.
   */
  hiddenMovementIndices?: number[];
  /**
   * Whether the score is displayed in concert pitch (sounding pitch).
   */
  isConcertPitch?: boolean;
  /**
   * Whether system divider marks (//) are shown between systems.
   */
  systemDivider?: boolean;
  /**
   * Whether repeat barlines carry angled wings at top and bottom (*Behind Bars* p. 232).
   */
  wingedRepeats?: boolean;
  /**
   * Whether barlines are drawn only in the spaces between staves (*Mensurstrich*, *Behind Bars* p. 221).
   */
  mensurstrich?: boolean;
  /**
   * Whether an Ambitus pitch-range indicator is displayed before the first system (*Behind Bars* p. 574).
   */
  showAmbitus?: boolean;
  /**
   * Whether out-of-range noteheads are tinted amber (extreme professional register) or red
   * (physically unplayable on the part's InstrumentPreset).
   */
  showRangeWarnings?: boolean;
}

/**
 * A teacher annotation attached to a specific measure of a student submission.
 */
export interface ScoreAnnotation {
  id: number;
  submission_id: number;
  user_id?: number;
  parent_id?: number;
  author_name?: string;
  /**
   * Stable measure identifier — survives measure insertions/deletions anywhere in the score.
   * Null for a general comment: one about the submission as a whole, not a bar of it.
   */
  measure_uuid: string | null;
  comment: string;
  /**
   * GENERAL (a comment on a bar or the whole work), or a review mark drawn over the score:
   * NOTE_COMMENT, HIGHLIGHT, CROSS_OUT, INK, TEXT. Marks may have an empty `comment`.
   */
  type: string;
  /** Where a review mark sits; null for a GENERAL comment. */
  data?: ReviewMarkData | null;
  /** A review mark's ink, `#rrggbb`. */
  color?: string | null;
  created_at?: string;
}

/**
 * One of the student's notes a review mark points at. A turned-in score no longer changes, so
 * bar + part/staff/voice/index is a stable address. The bar goes by index, not uuid: a
 * MusicXML submission is parsed afresh on every load and gets new bar uuids each time.
 */
export interface MarkedNoteRef {
  measureIndex: number;
  partIndex: number;
  staffIndex: number;
  voiceIndex: number;
  noteIndex: number;
}

/** What a teacher can write by hand on a staff. */
export type InkGlyph =
  | 'whole'
  | 'half'
  | 'quarter'
  | 'eighth'
  | 'sixteenth'
  | 'rest-whole'
  | 'rest-half'
  | 'rest-quarter'
  | 'rest-eighth'
  | 'rest-sixteenth'
  | 'sharp'
  | 'flat'
  | 'natural';

/**
 * A handwritten glyph placed freely on a staff — it belongs to no voice and need not fit the
 * bar. It sits at a fraction of its bar's width and a staff step (0 = middle line, +1 = one
 * line or space up), so it follows the bar when the page reflows.
 */
export interface InkMarkData {
  glyph: InkGlyph;
  measureIndex: number;
  partIndex: number;
  staffIndex: number;
  xFrac: number;
  staffPos: number;
}

/** Words a teacher writes on the score, placed like handwriting (see InkMarkData). */
export interface TextMarkData {
  text: string;
  measureIndex: number;
  partIndex: number;
  staffIndex: number;
  xFrac: number;
  staffPos: number;
}

export type ReviewMarkData = { notes: MarkedNoteRef[] } | InkMarkData | TextMarkData;

export type PaperSize = 'A4' | 'A3' | 'Letter' | 'Legal' | 'Tabloid';

export const PAPER_DIMENSIONS: Record<PaperSize, { width: number; height: number }> = {
  A4: { width: 794, height: 1123 }, // 210mm x 297mm @ 96 DPI
  A3: { width: 1123, height: 1587 }, // 297mm x 420mm @ 96 DPI
  Letter: { width: 816, height: 1056 }, // 8.5in x 11in @ 96 DPI
  Legal: { width: 816, height: 1344 }, // 8.5in x 14in @ 96 DPI
  Tabloid: { width: 1056, height: 1632 }, // 11in x 17in @ 96 DPI
};

/**
 * Text style configuration
 */
export interface TextStyle {
  fontFamily: string;
  fontSize: number; // Absolute pixels (usually scaled with zoom elsewhere)
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
}

/**
 * Default layout configuration
 */
export const DEFAULT_LAYOUT_CONFIG: LayoutConfig = {
  paperSize: 'A4',
  orientation: 'portrait',
  pageWidth: 794, // A4 Portrait width
  pageHeight: 1123, // A4 Portrait height
  // Absolute pixels, on a 794 × 1123 A4 page — so 3.78 px to the millimetre.
  //
  // The head and foot carry more than the staves: a page number and the bar number above the
  // first system, the pedalling and the lyrics under the last. At 35 and 30 — 9 mm and 8 mm —
  // the marks above the top staff were printed 4 mm from the trim, closer to the edge of the
  // paper than a printer will reliably hold, and there was nowhere to put a page number at
  // all. 50 and 42 are 13 mm and 11 mm, inside the 12–15 mm a printed edition uses.
  marginTop: 50,
  marginLeft: 35,
  marginRight: 25,
  marginBottom: 42,
  titleHeight: 5.0, // 60 / 12
  staffLineSpacing: 9, // The Unit 'U'
  staffMargin: 2.5,
  partMargin: 50 / 9,
  // How far one system keeps from the next, measured staff line to staff line — not air
  // added on top of whatever the music already reaches down to.
  //
  // It has to read as clearly wider than the gap between the staves *within* a system, or a
  // reader groups them wrongly: Gould is explicit about it, and at 5 a page of Fur Elise came
  // out with 7.2 spaces between its systems against 5.7 inside them, which is no distinction
  // at all.
  //
  // 8.5 is the floor; a page with room to spare stretches past it when it justifies. The
  // reference engravings of the five scores measured here sit between 8.7 and 11.3, and the
  // tightest of them is a page with nothing to spare.
  systemMargin: 8.5,
  measuresPerLine: 32,
  clefWidth: 10.5, // Reserved header space at start of system
  trebleClefYOffset: 1.0,
  bassClefYOffset: 1,
  noteDotDistance: 1.2,
  titleSubtitleSpacing: 1.0,
  subtitleScoreSpacing: 6.0,
  // A floor, not the spacing: see `quarterNoteSpacing`. It was 2.5 while it *was* the
  // spacing — every onset got the same room whatever its duration.
  minNoteSpacing: 1.5,
  quarterNoteSpacing: 4.0,
  spacingExponent: 0.5,
  firstSystemIndentation: 2.5,
  musicFont: 'Standard',
  showMeasureNumbers: true,
  measureNumberMode: 'system',
  measureNumberInterval: 5,
  partNameDisplay: 'auto',
  hideStripStickyPartNames: false,
  groupMultiMeasureRests: false,
  titleStyle: {
    fontFamily: 'Georgia, serif',
    fontSize: 24,
    fontWeight: 'bold',
    fontStyle: 'normal',
  },
  subtitleStyle: {
    fontFamily: 'Georgia, serif',
    fontSize: 18,
    fontWeight: 'normal',
    fontStyle: 'normal',
  },
  composerStyle: {
    fontFamily: 'Georgia, serif',
    fontSize: 16,
    fontWeight: 'normal',
    fontStyle: 'italic',
  },
  arrangerStyle: {
    fontFamily: 'Georgia, serif',
    fontSize: 14,
    fontWeight: 'normal',
    fontStyle: 'italic',
  },
  dedicationStyle: {
    fontFamily: 'Georgia, serif',
    fontSize: 14,
    fontWeight: 'normal',
    fontStyle: 'italic',
  },
  tempoStyle: {
    fontFamily: 'serif',
    fontSize: 16,
    fontWeight: 'bold',
    fontStyle: 'normal',
  },
  clefKeySignatureSpacing: 0.3,
  hiddenMovementIndices: [],
  noteNamePlacement: 'none',
  bassClefScale: 1.0,
  trebleClefScale: 1.0,
  clefLeftPadding: 1.8,
  midMeasureClefWidth: 3.0,
  keySignatureStepWidth: 0.9,
  keySignatureRightPadding: 1.8,
  timeSignatureWidth: 3.5,
  timeSignatureYOffset: 0.2,
  stemXOffset: 0.58,
  stemYOffset: 0.2,
  repeatBarlinePadding: 1.5,
  graceNotePadding: 1.5,
  graceNoteAccidentalPadding: 1.5,
  graceNoteScale: 0.7,
  cueNoteScale: 0.8,
  thinLineWidth: 0.08,
  thickLineWidth: 0.5,
  beamThickness: 0.5,
  beamSpacing: 0.25,
  staffLineWidth: 0.13,
  barlineWidth: 0.16,
  ledgerLineWidth: 0.16,
  stemWidth: 0.12,
  markWidth: 0.16,
  barlineSeparation: 0.4,
  repeatBarlineDotSeparation: 0.16,
  dashedBarlineDashLength: 0.5,
  dashedBarlineGapLength: 0.25,
  bracketThickness: 0.5,
  subBracketThickness: 0.16,
  aboveStaffMarkYOffset: 6.0,
  lyricsStyle: {
    fontFamily: 'serif',
    fontSize: 20, // Scaled by U
    fontWeight: 'normal',
    fontStyle: 'normal',
  },
  partNameStyle: {
    fontFamily: 'Georgia, serif',
    fontSize: 14,
    fontWeight: 'normal',
    fontStyle: 'italic',
  },
  measureNumberStyle: {
    fontFamily: 'sans-serif',
    fontSize: 12,
    fontWeight: 'normal',
    fontStyle: 'italic',
  },
  theme: 'light',
  connectBarlines: false,
  justifyLastSystem: false,
  showCourtesySignatures: true,
  pageless: false,
  stripMode: false,
  isFreeStyle: false,
  hideFreeStyleToolbar: false,
  scoreType: 'classic',
};

/**
 * Resolves a LayoutConfig by multiplying all relative values by staffLineSpacing.
 * This ensures that proportions remain constant as staffLineSpacing (zoom) changes.
 */
function scaleTextStyle(style: TextStyle, U: number): TextStyle {
  return { ...style, fontSize: (style.fontSize / 12) * U };
}

/**
 * The same layout, at a different staff size.
 *
 * For a staff engraved smaller than the score around it — a cue staff, an ossia, the small
 * staff of a reduction. The whole geometry *inside* the staff scales together: the lines, the
 * notes and their stems and beams, the clef and signatures, the note spacing, the stroke
 * weights. That is what makes a small staff read as a small staff rather than as a normal one
 * with everything slightly wrong.
 *
 * What does not scale is the page: its size, its margins, the title block, and the distances
 * *between* staves and systems. Those belong to the score, not to any one staff — a cue staff
 * still needs a normal gap above it — so they stay in the score's own unit.
 *
 * Takes a resolved config and returns a resolved config: the fields listed here are exactly the
 * ones {@link resolveLayoutConfig} multiplied by the staff unit, which is what keeps the two
 * lists from drifting apart.
 */
export function scaleLayoutConfig(config: LayoutConfig, scale: number): LayoutConfig {
  if (scale === 1) return config;

  const k = (value: number) => value * scale;

  return {
    ...config,
    staffLineSpacing: k(config.staffLineSpacing),
    clefWidth: k(config.clefWidth),
    minNoteSpacing: k(config.minNoteSpacing),
    quarterNoteSpacing: k(config.quarterNoteSpacing),
    clefKeySignatureSpacing: k(config.clefKeySignatureSpacing),
    clefLeftPadding: k(config.clefLeftPadding),
    midMeasureClefWidth: k(config.midMeasureClefWidth),
    keySignatureStepWidth: k(config.keySignatureStepWidth),
    keySignatureRightPadding: k(config.keySignatureRightPadding),
    timeSignatureWidth: k(config.timeSignatureWidth),
    timeSignatureYOffset: k(config.timeSignatureYOffset),
    repeatBarlinePadding: k(config.repeatBarlinePadding),
    graceNotePadding: k(config.graceNotePadding),
    graceNoteAccidentalPadding: k(config.graceNoteAccidentalPadding),
    thinLineWidth: k(config.thinLineWidth),
    thickLineWidth: k(config.thickLineWidth),
    beamThickness: k(config.beamThickness),
    beamSpacing: k(config.beamSpacing),
    staffLineWidth: k(config.staffLineWidth),
    barlineWidth: k(config.barlineWidth),
    ledgerLineWidth: k(config.ledgerLineWidth),
    stemWidth: k(config.stemWidth),
    markWidth: k(config.markWidth),
    barlineSeparation: k(config.barlineSeparation),
    repeatBarlineDotSeparation: k(config.repeatBarlineDotSeparation),
    dashedBarlineDashLength: k(config.dashedBarlineDashLength),
    dashedBarlineGapLength: k(config.dashedBarlineGapLength),
    bracketThickness: k(config.bracketThickness),
    subBracketThickness: k(config.subBracketThickness),
    aboveStaffMarkYOffset: k(config.aboveStaffMarkYOffset),
    // Lyrics and bar numbers belong to the staff they annotate and shrink with it. The title,
    // composer and tempo belong to the page and do not.
    lyricsStyle: { ...config.lyricsStyle, fontSize: k(config.lyricsStyle.fontSize) },
    measureNumberStyle: config.measureNumberStyle
      ? { ...config.measureNumberStyle, fontSize: k(config.measureNumberStyle.fontSize) }
      : undefined,
  };
}

export function resolveLayoutConfig(config: LayoutConfig): LayoutConfig {
  if (config.isResolved) return config;
  const U = config.staffLineSpacing;
  return {
    ...config,
    isResolved: true,
    marginTop: config.marginTop,
    marginLeft: config.marginLeft,
    marginRight: config.marginRight,
    marginBottom: config.marginBottom,
    titleHeight: config.titleHeight * U,
    staffMargin: config.staffMargin * U,
    partMargin: (config.partMargin ?? 50 / 9) * U,
    systemMargin: config.systemMargin * U,
    clefWidth: config.clefWidth * U,
    titleSubtitleSpacing: config.titleSubtitleSpacing * U,
    subtitleScoreSpacing: config.subtitleScoreSpacing * U,
    minNoteSpacing: config.minNoteSpacing * U,
    quarterNoteSpacing: config.quarterNoteSpacing * U,
    firstSystemIndentation: config.firstSystemIndentation * U,
    clefKeySignatureSpacing: config.clefKeySignatureSpacing * U,
    clefLeftPadding: config.clefLeftPadding * U,
    midMeasureClefWidth: config.midMeasureClefWidth * U,
    keySignatureStepWidth: config.keySignatureStepWidth * U,
    keySignatureRightPadding: config.keySignatureRightPadding * U,
    timeSignatureWidth: config.timeSignatureWidth * U,
    timeSignatureYOffset: config.timeSignatureYOffset * U,
    stemXOffset: config.stemXOffset,
    stemYOffset: config.stemYOffset,
    repeatBarlinePadding: config.repeatBarlinePadding * U,
    graceNotePadding: config.graceNotePadding * U,
    graceNoteAccidentalPadding: config.graceNoteAccidentalPadding * U,
    thinLineWidth: config.thinLineWidth * U,
    thickLineWidth: config.thickLineWidth * U,
    beamThickness: config.beamThickness * U,
    // Defaulted rather than required, so a LayoutConfig persisted before these weights were
    // split apart still resolves — it simply gets the standard value for the new ones.
    beamSpacing: (config.beamSpacing ?? DEFAULT_LAYOUT_CONFIG.beamSpacing) * U,
    staffLineWidth: (config.staffLineWidth ?? DEFAULT_LAYOUT_CONFIG.staffLineWidth) * U,
    barlineWidth: (config.barlineWidth ?? DEFAULT_LAYOUT_CONFIG.barlineWidth) * U,
    ledgerLineWidth: (config.ledgerLineWidth ?? DEFAULT_LAYOUT_CONFIG.ledgerLineWidth) * U,
    stemWidth: (config.stemWidth ?? DEFAULT_LAYOUT_CONFIG.stemWidth) * U,
    markWidth: (config.markWidth ?? DEFAULT_LAYOUT_CONFIG.markWidth) * U,
    barlineSeparation: (config.barlineSeparation ?? DEFAULT_LAYOUT_CONFIG.barlineSeparation) * U,
    repeatBarlineDotSeparation:
      (config.repeatBarlineDotSeparation ?? DEFAULT_LAYOUT_CONFIG.repeatBarlineDotSeparation) * U,
    dashedBarlineDashLength:
      (config.dashedBarlineDashLength ?? DEFAULT_LAYOUT_CONFIG.dashedBarlineDashLength) * U,
    dashedBarlineGapLength:
      (config.dashedBarlineGapLength ?? DEFAULT_LAYOUT_CONFIG.dashedBarlineGapLength) * U,
    bracketThickness: (config.bracketThickness ?? DEFAULT_LAYOUT_CONFIG.bracketThickness) * U,
    subBracketThickness:
      (config.subBracketThickness ?? DEFAULT_LAYOUT_CONFIG.subBracketThickness) * U,
    aboveStaffMarkYOffset: config.aboveStaffMarkYOffset * U,
    titleStyle: {
      ...config.titleStyle,
      fontSize: (config.titleStyle.fontSize / 12) * U,
    },
    subtitleStyle: {
      ...config.subtitleStyle,
      fontSize: (config.subtitleStyle.fontSize / 12) * U,
    },
    composerStyle: {
      ...config.composerStyle,
      fontSize: (config.composerStyle.fontSize / 12) * U,
    },
    arrangerStyle: config.arrangerStyle
      ? {
          ...config.arrangerStyle,
          fontSize: (config.arrangerStyle.fontSize / 12) * U,
        }
      : {
          fontFamily: config.composerStyle?.fontFamily || 'Georgia, serif',
          fontSize: (14 / 12) * U,
          fontWeight: 'normal',
          fontStyle: 'italic',
        },
    dedicationStyle: config.dedicationStyle
      ? {
          ...config.dedicationStyle,
          fontSize: (config.dedicationStyle.fontSize / 12) * U,
        }
      : {
          fontFamily: config.subtitleStyle?.fontFamily || 'Georgia, serif',
          fontSize: (14 / 12) * U,
          fontWeight: 'normal',
          fontStyle: 'italic',
        },
    tempoStyle: {
      ...config.tempoStyle,
      fontSize: (config.tempoStyle.fontSize / 12) * U,
    },
    lyricsStyle: {
      ...config.lyricsStyle,
      fontSize: (config.lyricsStyle.fontSize / 12) * U,
    },
    partNameStyle: scaleTextStyle(config.partNameStyle ?? DEFAULT_LAYOUT_CONFIG.partNameStyle!, U),
    measureNumberStyle: scaleTextStyle(
      config.measureNumberStyle ?? DEFAULT_LAYOUT_CONFIG.measureNumberStyle!,
      U,
    ),
  };
}

/**
 * Clean a layout config on its way into or out of a score.
 *
 * - `noteNameMode` (`'none' | 'alphabetical' | 'solfege'`) used to decide both whether names
 *   were shown and how they read. Whether (and where) is now `noteNamePlacement`; how is the
 *   reader's preference, so an old score keeps its names in the noteheads but no longer
 *   dictates the style.
 * - `noteNameStyle` belongs to whoever is reading and is never stored.
 */
export function sanitizeStoredLayoutConfig(
  config: Partial<LayoutConfig> & { noteNameMode?: unknown },
): Partial<LayoutConfig> {
  if (!('noteNameMode' in config) && !('noteNameStyle' in config)) return config;
  const { noteNameMode, noteNameStyle: _style, ...rest } = config;

  if (noteNameMode !== undefined && rest.noteNamePlacement === undefined) {
    rest.noteNamePlacement =
      noteNameMode === 'alphabetical' || noteNameMode === 'solfege' ? 'notehead' : 'none';
  }
  return rest;
}
