import {
  Clef,
  Duration,
  KeySignature,
  Pitch,
  PreMeasure,
  Score,
  Staff,
  TimeSignature,
  isSymbolicTimeSignature,
  toRomanNumeral,
} from '../models';
import { keySignatureAccidentalCount } from '../models/types';
import { DrumKeyLayout, drumKeyEntries, drumKeyHeight } from './DrumKeyLayout';
import { withKeylessStaves } from './KeylessStaves';
import { DEFAULT_LAYOUT_CONFIG, LayoutConfig, resolveLayoutConfig } from './LayoutConfig';
import {
  CHORD_SYMBOL_SPACES,
  courtesyContextAt,
  getClefWidth,
  getFontString,
  getKeySignatureWidth,
  keySignatureAt,
  lyricFontOf,
  measureText,
  midSystemClefReserve,
  namesOnLaterSystems,
  partNameStyle,
  partNamesVisible,
  registerColumnOnsets,
  timeSignatureDrawnWidth,
} from './LayoutUtils';
import {
  MEASURE_LEADING_PADDING,
  collectSpacingSegments,
  measureRhythmicWidth,
  resolveColumnBarDuration,
} from './MeasureLayout';
import { condenseMultiMeasureRests, isSilentBar } from './MultiRestLayout';
import { noteNameFont, noteNameLines } from './NoteNameLabels';
import { calculatePreMeasureLayout } from './PreMeasureLayout';
import {
  StaffSystemLayout,
  calculateStaffSystemLayout,
  translateStaffSystemLayout,
} from './StaffSystemLayout';

/**
 * Helper to calculate the minimum required width for a measure index across all staves.
 */
function calculateMeasureRequiredWidth(
  score: Score,
  mIdx: number,
  allStaves: { staff: Staff }[],
  config: LayoutConfig,
): number {
  let maxMeasureReqWidth = 0;
  const lyricFont = lyricFontOf(config);
  const chordFont = `bold ${config.staffLineSpacing * CHORD_SYMBOL_SPACES}px serif`;
  const barDuration = resolveColumnBarDuration(score, mIdx, allStaves);

  for (const { staff } of allStaves) {
    const measure = staff.measures[mIdx];

    if (measure) {
      // Width follows the bar's *rhythm*, using the same spacing law the notes inside it are
      // laid out with, so a quarter note occupies the same room in every bar of a system.
      // Weighting by note count — as this did — gave two bars of the same total duration
      // different space per unit of time depending on how they were divided.
      //
      // `collectSpacingSegments` already carries the duration curve, the collision floor and
      // the room accidentals, dots and clusters need, so the sum of its segments *is* the
      // bar's width. It used to have two other terms on top: a `spacingWeight` added in raw
      // duration units rather than pixels, which contributed about half a pixel a segment,
      // and a `noteCount × minNoteSpacing` alternative that was the flat model the curve
      // replaces — and, being flat, was usually the larger of the two.
      const noteCount = measure.voices.reduce((max, v) => (v.length > max ? v.length : max), 0);
      const segments = collectSpacingSegments(
        measure,
        config,
        staff.clef,
        keySignatureAt(staff.measures, mIdx, score.keySignature),
        courtesyContextAt(staff.measures, mIdx, score.keySignature, config),
        barDuration,
      );
      let req = measureRhythmicWidth(segments, config.staffLineSpacing);

      // Account for lyrics, note names (when above/below), and chords in a single zero-allocation pass.
      let maxLyricWidth = 0;
      const measureNoteNames =
        config.noteNamePlacement === 'above' || config.noteNamePlacement === 'below';
      const nameFont = measureNoteNames ? noteNameFont(config.staffLineSpacing) : '';
      let maxNameWidth = 0;

      for (let v = 0; v < measure.voices.length; v++) {
        const voice = measure.voices[v];

        for (let k = 0; k < voice.length; k++) {
          const ns = voice[k];
          const lyrics = ns.allLyrics;

          if (lyrics.length > 0) {
            for (let l = 0; l < lyrics.length; l++) {
              const totalWidth = measureText(lyrics[l].text, lyricFont) + 5;
              if (totalWidth > maxLyricWidth) maxLyricWidth = totalWidth;
            }
          }

          if (measureNoteNames) {
            const names = noteNameLines(ns, staff.clef, config.noteNameStyle ?? 'alphabetical');

            for (let nIdx = 0; nIdx < names.length; nIdx++) {
              const w = measureText(names[nIdx], nameFont);
              if (w > maxNameWidth) maxNameWidth = w;
            }
          }

          if (ns.chord) {
            const chordReq = measureText(ns.chord, chordFont) + 10;
            if (chordReq > req) req = chordReq;
          }
        }
      }

      if (maxLyricWidth > 0) {
        const lyricReq = noteCount * maxLyricWidth;
        if (lyricReq > req) req = lyricReq;
      }

      if (maxNameWidth > 0) {
        const nameReq = noteCount * (maxNameWidth + config.staffLineSpacing * 0.6);
        if (nameReq > req) req = nameReq;
      }

      // The clef, key and metre at the very start of the score are the system's opening
      // block, and every system is already charged `config.clefWidth` for that block.
      // Charging them again here reserved the opening twice over: the first bar of Op. 27
      // asked for forty-one staff spaces against the thirty-one its notes need, and the
      // first system lost a bar to a header it was paying for at both ends.
      //
      // The same marks later in the score are changes printed inside the line, and pay for
      // themselves. Where such a bar happens to open a system it is charged twice, which
      // errs towards a system that is slightly short rather than one that overruns.
      if (mIdx > 0) {
        if (measure.clef) req += midSystemClefReserve(config);
        if (measure.keySignature)
          req += keySignatureAccidentalCount(measure.keySignature) * config.keySignatureStepWidth;
        if (score.measureMetadata[mIdx]?.timeSignature) req += config.timeSignatureWidth;
      }
      if (req > maxMeasureReqWidth) maxMeasureReqWidth = req;
    }
  }

  // Measure header footprint: leading padding + start repeat + mid-measure clef/key/meter
  let headerReq = config.staffLineSpacing * MEASURE_LEADING_PADDING;
  const hasStartRepeat = (score.measureMetadata[mIdx]?.repeats || []).some(
    (r) => r.type === 'start',
  );

  if (hasStartRepeat) {
    headerReq += config.repeatBarlinePadding;
  }
  if (mIdx > 0) {
    let maxSigWidth = 0;

    for (const { staff } of allStaves) {
      const measure = staff.measures[mIdx];
      if (!measure) continue;
      let sig = 0;
      if (measure.clef) sig += midSystemClefReserve(config);
      if (measure.keySignature)
        sig += keySignatureAccidentalCount(measure.keySignature) * config.keySignatureStepWidth;
      if (score.measureMetadata[mIdx]?.timeSignature) sig += config.timeSignatureWidth;
      if (sig > maxSigWidth) maxSigWidth = sig;
    }
    headerReq += maxSigWidth;
  }

  return Math.max(maxMeasureReqWidth, config.staffLineSpacing * 5) + headerReq;
}

function calculateSystemPreMeasureWidth(
  allStaves: { staff: Staff }[],
  config: LayoutConfig,
  isFirstSystem: boolean,
  keySignature: KeySignature,
  timeSignature: TimeSignature,
): number {
  if (config.scoreType === 'chordChart') return 0;

  let maxClefWidth = 0;

  for (const { staff } of allStaves) {
    const clef = staff.clef;

    if (clef) {
      const cw = getClefWidth(clef, config);
      if (cw > maxClefWidth) maxClefWidth = cw;
    }
  }

  let maxKeySigWidth = 0;

  if (keySignature && keySignatureAccidentalCount(keySignature) !== 0) {
    maxKeySigWidth = getKeySignatureWidth(keySignature, config);
  }

  let maxTimeSigWidth = 0;

  if (isFirstSystem && timeSignature && !timeSignature.hidden) {
    const isSymbol = isSymbolicTimeSignature(timeSignature);
    const drawnW = timeSignatureDrawnWidth(timeSignature, config.staffLineSpacing);
    maxTimeSigWidth = Math.max((isSymbol ? 2.5 : 3.5) * config.staffLineSpacing, drawnW);
  }

  const dummyPreMeasure = new PreMeasure(
    allStaves[0]?.staff.clef ?? Clef.Treble,
    keySignature,
    isFirstSystem ? timeSignature : undefined,
  );

  const pml = calculatePreMeasureLayout(
    dummyPreMeasure,
    0,
    config,
    maxClefWidth,
    maxKeySigWidth,
    maxTimeSigWidth,
  );

  return pml.width;
}

/**
 * How much of a page's block the music must cover before the leftover is spread across the
 * gaps rather than left at the foot.
 *
 * Every page but the last breaks because the next system would not fit, so most pages are
 * full by construction and the remainder is small. The threshold is for the ones that are
 * not — a forced page break, the end of a movement — where the systems belong together at
 * the top of the page and the white space belongs at the bottom.
 */
const PAGE_FULL_ENOUGH = 0.55;

/**
 * How far down a numbered page its first staff's top line stands at least, in staff spaces:
 * clear of the page number above it, which is set about 2.6 spaces from the top of the paper.
 */
const FIRST_STAFF_BELOW_PAGE_NUMBER = 5.5;

/**
 * The air between what one system draws and what the next draws, in staff spaces.
 *
 * `systemMargin` sets how far apart two systems sit; this is the minimum that survives when
 * their own music has already used that distance up. Without it a system whose pedalling
 * reaches a long way down would be printed hard against the one below.
 */
const SYSTEM_GAP_AIR = 1.5;

/**
 * The furthest apart a page may set two systems when it justifies, staff line to staff line.
 *
 * A page is filled by spreading what is left over across its gaps, and with nothing to stop
 * it a page holding one system fewer than it might spreads that system's worth of paper into
 * the gaps instead: the Polonaise came out with 18.5 staff spaces between its systems where
 * the reference engraving holds 10.1. Past about fifteen they stop reading as one page of
 * music, and the surplus belongs at the foot of the page rather than between them.
 */
const MAX_SYSTEM_GAP = 15;

/** The share of the width a final line may fall short of before it reads as a widow. */
const WIDOW_FRACTION = 1 / 3;

/**
 * Where each system sits when the page is justified so every gap between them is the same.
 *
 * The gap measured is staff line to staff line — the last line of one system to the first of
 * the next — because that is the distance a reader sees. What each system reaches past those
 * lines (its pedalling, its dynamics, the stems under its last staff) sits inside the gap
 * rather than being added to it.
 *
 * Returns `undefined` when the page cannot be made even: if the equal gap would be tighter
 * than some pair's own music needs, forcing it would print one system over another. The
 * caller then falls back to growing every gap by the same amount, which is always safe.
 */
/**
 * Column-by-column skyline overlap between two adjacent systems (`SKY-1`, *Behind Bars* pp. 483–495).
 *
 * Instead of adding the worst-case bottom reach of system `N` anywhere across the page to the
 * worst-case top reach of system `N + 1` anywhere across the page, compares each horizontal bin
 * `b` of `upper.bottomSkyline` against `lower.topSkyline` at `b - 1 .. b + 1`. When the two
 * systems' vertical extremes lie in disjoint horizontal columns, their reserves interlock.
 */
export function skylineOverlapReserve(
  upper: { bottomReserve: number; bottomSkyline?: number[] },
  lower: { topReserve: number; overhang: number; topSkyline?: number[] },
): number {
  const worstCase = upper.bottomReserve + Math.max(lower.topReserve, lower.overhang);
  const bSky = upper.bottomSkyline;
  const tSky = lower.topSkyline;

  if (!bSky || !tSky || bSky.length === 0 || bSky.length !== tSky.length) {
    return worstCase;
  }

  const n = bSky.length;
  let maxCol = Math.max(upper.bottomReserve, lower.topReserve, lower.overhang);

  for (let b = 0; b < n; b++) {
    const lowerNear = Math.max(
      tSky[Math.max(0, b - 1)] ?? 0,
      tSky[b] ?? 0,
      tSky[Math.min(n - 1, b + 1)] ?? 0,
    );
    maxCol = Math.max(maxCol, (bSky[b] ?? 0) + lowerNear);
  }

  return Math.min(worstCase, maxCol);
}

function evenlySpacedYs(
  systems: {
    height: number;
    topReserve: number;
    bottomReserve: number;
    overhang: number;
    topSkyline?: number[];
    bottomSkyline?: number[];
  }[],
  pageTopY: number,
  blockBottom: number,
  air: number,
  maxGap: number,
): number[] | undefined {
  const n = systems.length;
  if (n < 2) return undefined;

  let fixed = 0;
  let tightest = 0;

  for (let i = 0; i < n - 1; i++) {
    fixed += systems[i].height - systems[i].bottomReserve - systems[i + 1].topReserve;
    tightest = Math.max(tightest, skylineOverlapReserve(systems[i], systems[i + 1]) + air);
  }

  const gap = Math.min((blockBottom - systems[n - 1].height - pageTopY - fixed) / (n - 1), maxGap);
  if (!Number.isFinite(gap) || gap < tightest) return undefined;

  const ys = [pageTopY];

  for (let i = 1; i < n; i++) {
    const prev = systems[i - 1];
    ys.push(ys[i - 1] + prev.height - prev.bottomReserve + gap - systems[i].topReserve);
  }

  return ys;
}

/**
 * Cache bookkeeping for {@link calculateScoreLayout}.
 *
 * A staff system's layout is a pure function of its inputs, and `y` only translates it:
 * `height` and every relative position are unaffected by where the system sits on the
 * page. So each computed system is tagged with a key covering every input *except* `y`,
 * which lets a relayout both reuse a system outright when it lands at the same `y`, and —
 * when it does not — still read the cached height to decide where the page breaks without
 * laying anything out. Keying on the flattened system index instead is what used to make
 * every system at the top of a page miss the cache and get laid out twice per keystroke.
 */
const systemInputKeys = new WeakMap<StaffSystemLayout, string>();

/**
 * What the last {@link calculateScoreLayout} call reused and recomputed, for the edit
 * benchmark (`scripts/bench-edit.ts`): after a one-note edit only that note's system should
 * be laid out again, so `systemsComputed` well above 1 means the cache is missing.
 */
export const lastLayoutStats = {
  systemsComputed: 0,
  systemsReused: 0,
  /** Reused systems that had moved up or down the page, translated rather than laid out. */
  systemsMoved: 0,
  /** First bar of each system laid out, and why it missed the cache: 'new' (no cached system
   *  with these inputs) or 'changed' (one, but its bars were edited). */
  misses: [] as string[],
  /** Whether the previous layout could be used at all (same config, staves, parts…). */
  incremental: false,
};

/** Two system positions that differ only by float rounding (far below a device pixel). */
function sameY(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-6;
}

function tuningKey(tuning: Pitch[] | undefined): string {
  return tuning ? tuning.map((pitch) => pitch.midiNumber).join('.') : '';
}

/**
 * Everything a staff contributes to a system's layout other than its measures. Measures
 * are compared by object identity instead (see `systemContentMatches` below), because they
 * are what an edit replaces.
 */
function staffShapeKey(entry: { partIndex: number; staffIndex: number; staff: Staff }): string {
  const { staff } = entry;
  return [
    entry.partIndex,
    entry.staffIndex,
    staff.clef,
    staff.lineCount,
    staff.capo ?? '',
    staff.mirror ?? '',
    staff.id,
    tuningKey(staff.tuning),
    staff.sizeScale ?? 1,
  ].join(',');
}

/**
 * A system collapses multi-measure rests by scanning *backwards* to the start of the
 * score, so its layout can depend on a rest count far outside its own measures. Those
 * counts are therefore compared score-wide rather than per system. Scores without
 * multi-measure rests produce an empty string here and pay nothing.
 */
function multiMeasureRestKey(allStaves: { staff: Staff }[]): string {
  let key = '';

  for (let s = 0; s < allStaves.length; s++) {
    const { measures } = allStaves[s].staff;

    for (let m = 0; m < measures.length; m++) {
      const count = measures[m]?.multiMeasureRestCount;
      if (count !== undefined) key += `${s}:${m}:${count};`;
    }
  }

  return key;
}

/**
 * Layout for a single page.
 */
export interface PageLayout {
  width: number;
  height: number;
  systemLayouts: StaffSystemLayout[];
  /** The drum key printed under the title, on the first page of a chart that asks for one. */
  drumKey?: DrumKeyLayout;
  isCoverPage?: boolean;
  isHiddenMovementPage?: boolean;
  hiddenMovement?: {
    index: number;
    number?: string;
    title?: string;
    displayName?: string;
  };
  titleY?: number; // Only present on first page usually
  subtitleY?: number;
  composerY?: number;
  arrangerY?: number;
  lyricistY?: number;
  dedicationY?: number;
  dateY?: number;
  copyrightY?: number;
  movementHeader?: {
    number: string;
    title?: string;
  };
  movementHeaderY?: number;
  /** Instrument header printed at the top-left of Page 1 and in running headers of Page 2+ for extracted parts. */
  partHeaderName?: string;
  /** True when a non-final page ends without a safe rest for turning the page while smart page turns are enabled ("V.S."). */
  voltiSubito?: boolean;
}

/**
 * Top-level layout for the entire score.
 */
export interface ScoreLayout {
  pages: PageLayout[];
  totalWidth?: number;
  totalHeight?: number;
  score?: Score;
  layoutConfig?: LayoutConfig;
  visiblePartIndices?: number[];
  _reqWidths?: number[];
  _measuresPerSystem?: number[];
  /** Score-wide inputs every system depends on; see {@link systemInputKeys}. */
  _sharedKey?: string;
}

function sameLayoutConfig(a?: LayoutConfig, b?: LayoutConfig): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a) as (keyof LayoutConfig)[];
  const keysB = Object.keys(b) as (keyof LayoutConfig)[];
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) {
      if (typeof a[k] === 'object' && typeof b[k] === 'object' && a[k] !== null && b[k] !== null) {
        if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false;
      } else {
        return false;
      }
    }
  }
  return true;
}

function sameVisiblePartIndices(a?: number[], b?: number[]): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

const RENDER_ONLY_LAYOUT_KEYS = new Set<string>([
  'theme',
  'annotations',
  'showMeasureNumbers',
  'hideEmptyMeasureRests',
  'showLayoutBreaks',
  'showRangeWarnings',
]);

function sameResolvedLayoutGeometry(a?: LayoutConfig, b?: LayoutConfig): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = new Set<string>([...Object.keys(a), ...Object.keys(b)]);

  for (const k of keys) {
    if (RENDER_ONLY_LAYOUT_KEYS.has(k)) continue;
    const va = (a as unknown as Record<string, unknown>)[k];
    const vb = (b as unknown as Record<string, unknown>)[k];

    if (va !== vb) {
      if (typeof va === 'object' && typeof vb === 'object' && va !== null && vb !== null) {
        if (JSON.stringify(va) !== JSON.stringify(vb)) return false;
      } else {
        return false;
      }
    }
  }
  return true;
}

const exactScoreLayoutCache = new WeakMap<
  Score,
  { resolvedConfig: LayoutConfig; visiblePartIndices?: number[]; layout: ScoreLayout }
>();

export interface ScoreLayoutOptions {
  /**
   * Stop laying out further pages as soon as any non-cover page has a system past its bottom
   * margin. Used by `overflowsPage` so fitting a tall orchestral score does not lay out all
   * remaining pages once page 1 already overflows.
   */
  stopOnOverflow?: boolean;
}

/**
 * Calculate complete score layout distributed across pages
 */
export function calculateScoreLayout(
  score: Score,
  configRaw: LayoutConfig = DEFAULT_LAYOUT_CONFIG,
  visiblePartIndices?: number[],
  previousLayout?: ScoreLayout,
  options?: ScoreLayoutOptions,
): ScoreLayout {
  const inputScore = score;
  const stopOnOverflow = Boolean(options?.stopOnOverflow);
  const config = resolveLayoutConfig(configRaw);
  const pages: PageLayout[] = [];
  lastLayoutStats.systemsComputed = 0;
  lastLayoutStats.systemsReused = 0;
  lastLayoutStats.systemsMoved = 0;
  lastLayoutStats.misses = [];
  lastLayoutStats.incremental = false;

  if (!stopOnOverflow) {
    const exactCached = exactScoreLayoutCache.get(inputScore);

    if (
      exactCached &&
      sameResolvedLayoutGeometry(exactCached.resolvedConfig, config) &&
      sameVisiblePartIndices(exactCached.visiblePartIndices, visiblePartIndices)
    ) {
      lastLayoutStats.systemsReused = exactCached.layout.pages.reduce(
        (n, p) => n + p.systemLayouts.length,
        0,
      );
      lastLayoutStats.incremental = true;
      return exactCached.layout;
    }
  }

  // Runs of empty bars are laid out as multi-bar rests when the score asks for it
  // (`RUL-M1`). A presentation of the bars, not an edit to them: the model keeps every bar.
  // Timpani are printed without a key signature, their accidentals written in.
  score = withKeylessStaves(score);

  const singleVisiblePart =
    visiblePartIndices && visiblePartIndices.length === 1
      ? score.parts[visiblePartIndices[0]]
      : undefined;

  if (singleVisiblePart?.layoutOverrides) {
    for (const [mIdxStr, override] of Object.entries(singleVisiblePart.layoutOverrides)) {
      const mIdx = Number(mIdxStr);

      if (Number.isInteger(mIdx) && mIdx >= 0 && mIdx < score.getMeasureCount()) {
        score = score.withMeasureMetadata(mIdx, {
          ...(override.systemBreak !== undefined ? { systemBreak: override.systemBreak } : {}),
          ...(override.pageBreak !== undefined ? { pageBreak: override.pageBreak } : {}),
          ...(override.keepWithNext !== undefined ? { keepWithNext: override.keepWithNext } : {}),
        });
      }
    }
  }

  const partHeaderName =
    singleVisiblePart &&
    score.parts.length > 1 &&
    singleVisiblePart.nameVisible !== false &&
    singleVisiblePart.name?.trim()
      ? singleVisiblePart.name.trim()
      : undefined;

  if (config.groupMultiMeasureRests && !config.stripMode) {
    score = condenseMultiMeasureRests(score, visiblePartIndices);
  }

  if (score.hasCoverPage && !config.stripMode) {
    pages.push({
      width: config.pageWidth,
      height: config.pageHeight,
      systemLayouts: [],
      isCoverPage: true,
      titleY: config.pageHeight * 0.3,
      subtitleY: config.pageHeight * 0.38,
      composerY: config.pageHeight * 0.52,
      arrangerY: config.pageHeight * 0.58,
      lyricistY: config.pageHeight * 0.64,
      dateY: config.pageHeight * 0.7,
      copyrightY: config.pageHeight - config.marginBottom * 2,
    });
  }

  const contentWidth = config.pageWidth - config.marginLeft - config.marginRight;
  let allStaves = score
    .getAllStaves()
    .filter((s) => (visiblePartIndices ? visiblePartIndices.includes(s.partIndex) : true));

  if (config.scoreType === 'chordChart') {
    allStaves = allStaves.slice(0, 1);
  }

  const totalMeasures = score.getMeasureCount();

  // One moment written inexactly in two staves is one column (`registerColumnOnsets`).
  for (let m = 0; m < totalMeasures; m += 1) {
    registerColumnOnsets(allStaves.map((s) => s.staff.measures[m]).filter((x) => x !== undefined));
  }

  const movements = score.getMovements();
  const hiddenMvtSet = new Set(config.hiddenMovementIndices ?? []);
  const hiddenMeasureIndices = new Set<number>();

  if (hiddenMvtSet.size > 0) {
    movements.forEach((mvt) => {
      if (hiddenMvtSet.has(mvt.index)) {
        for (let m = mvt.startMeasureIndex; m <= mvt.endMeasureIndex; m++) {
          hiddenMeasureIndices.add(m);
        }
      }
    });
  }

  let measureIndex = 0;
  let nextMeasureNumber = 1;

  // The copyright line belongs in the foot margin of the first page. Its baseline used to be the
  // bottom margin itself, so the line stood inside the music's area and a page filled to the
  // margin had it printed over the lowest staff — *Public Domain* across the Nutcracker's
  // clarinets. Centred in the margin, and on the first page only, as a printed edition has it.
  const copyrightY = config.pageHeight - Math.max(4, config.marginBottom / 2 - 4);

  // First Page Meta
  const titleFontSize = config.titleStyle.fontSize;
  const subtitleFontSize = config.subtitleStyle.fontSize;
  const ls = config.staffLineSpacing;
  const partHeaderSize = Math.max(12, Math.round(ls * 1.45));
  const partHeaderBoxH = partHeaderSize + ls * 0.7;
  const hasDedication = !!score.dedication && !!score.dedication.trim();
  const dedicationFontSize = (config.dedicationStyle || config.subtitleStyle).fontSize;
  const headingAscent = hasDedication
    ? titleFontSize * 0.75 + dedicationFontSize * 1.25
    : titleFontSize * 0.85;
  const minTitleBaselineForPartHeader = partHeaderName
    ? ls * 2.0 + partHeaderBoxH + ls * 1.0 + headingAscent
    : 0;
  const titleBaseline = Math.max(config.marginTop + titleFontSize, minTitleBaselineForPartHeader);
  const subtitleBaseline = titleBaseline + subtitleFontSize + config.titleSubtitleSpacing;
  // Use subtitle spacing only if subtitle exists
  const headingEndBaseline =
    score.subtitle && score.subtitle.trim() ? subtitleBaseline : titleBaseline;
  // The date sits centred under the subtitle (or the title), in the composer's type, as the
  // score-info dialog previews it. It takes room only when there is one, so an undated score
  // keeps its title block exactly where it was.
  const hasDate = !!score.date && !!score.date.trim();
  const dateBaseline = hasDate
    ? headingEndBaseline + config.composerStyle.fontSize + config.titleSubtitleSpacing
    : undefined;
  const metaEndBaseline = dateBaseline ?? headingEndBaseline;

  const composerY = metaEndBaseline + config.staffLineSpacing * 3.5;
  const lyricistY = composerY; // Positioned on the same line by default

  /**
   * A system that belongs to the page being built but has not been placed yet.
   *
   * Placement is deferred because vertical justification can only be decided once the page
   * is full: the systems then move down to spread the leftover space, and a system's layout
   * has to be produced at its final `y`. `height` does not depend on `y` (see
   * {@link systemInputKeys}), so it is known here and is what the page-break decision uses.
   */
  interface PendingSystem {
    place: (atY: number) => StaffSystemLayout;
    height: number;
    width: number;
    /** Gap between this system and the next one on the same page. */
    margin: number;
    hasExplicitMargin?: boolean;
    /** How far the music reaches above the first staff line and below the last. */
    topReserve: number;
    bottomReserve: number;
    /** How far a tempo marking stands beyond the system's own top (`headroom`). */
    overhang: number;
    topSkyline?: number[];
    bottomSkyline?: number[];
    startMeasureIndex: number;
    endMeasureIndex: number;
    hasSafeTurnAtEnd: boolean;
  }

  // Tracker for current page construction
  let pending: PendingSystem[] = [];

  let currentY = config.stripMode
    ? config.marginTop
    : Math.max(metaEndBaseline, lyricistY) + config.subtitleScoreSpacing;

  if (score.measureMetadata[0]?.topSystemDistance !== undefined && !config.stripMode) {
    currentY = (score.measureMetadata[0].topSystemDistance / 10) * config.staffLineSpacing;
  }

  if (score.measureMetadata[0]?.movementNumber && !config.stripMode) {
    const hasTitle =
      !!score.measureMetadata[0]?.movementTitle &&
      score.measureMetadata[0]?.movementTitle.trim().toUpperCase() !==
        score.measureMetadata[0]?.movementNumber?.toUpperCase();
    currentY += config.staffLineSpacing * (hasTitle ? 7.0 : 5.0);
  }

  // The drum key stands between the title block and the first system, and takes its room
  // from the first page the way the title does.
  const drumKeyEntriesForPage =
    config.drumKey && !config.stripMode ? drumKeyEntries(score, config) : undefined;
  let drumKey: DrumKeyLayout | undefined;

  if (drumKeyEntriesForPage) {
    drumKey = { y: currentY, entries: drumKeyEntriesForPage };
    currentY += drumKeyHeight(config.staffLineSpacing);
  }

  /** Y at which the page under construction places its first system. */
  let pageTopY = currentY;
  let isFirstPage = true;

  /**
   * Close the page under construction, placing its systems and pushing it.
   *
   * A printed page spreads its systems so the last one meets the bottom margin, rather than
   * stacking them from the top and leaving all the slack in a block at the foot. That only
   * applies to a page that is genuinely nearly full: a page carrying two systems out of a
   * possible six should keep them together at the top, not float them half a page apart. So
   * the slack is only distributed when it is small enough to read as spacing.
   *
   * The final page of a score is never justified — it ends where the music ends.
   */
  let abortedForOverflow = false;
  const OVERFLOW_CHECK_TOLERANCE = 0.25;

  const flushPage = (isLastPage: boolean): void => {
    if (pending.length === 0) return;

    const minAir = config.staffLineSpacing * SYSTEM_GAP_AIR;
    const naturalYs: number[] = [];
    let y = pageTopY;

    for (let i = 0; i < pending.length; i++) {
      naturalYs.push(y);
      const p = pending[i];
      const next = pending[i + 1];
      const worstCase = next ? p.bottomReserve + Math.max(next.topReserve, next.overhang) : 0;
      const skylineSaving = next ? Math.max(0, worstCase - skylineOverlapReserve(p, next)) : 0;
      const baseGap = next
        ? Math.max(p.margin, next.topReserve + minAir, next.overhang + minAir)
        : 0;
      const minLineToLineGap = next ? config.systemMargin - p.bottomReserve - next.topReserve : 0;
      const gap = next
        ? p.hasExplicitMargin
          ? p.margin
          : Math.max(minLineToLineGap, baseGap - skylineSaving)
        : 0;
      y += p.height + gap;
    }

    // Bottom of the last system's ink.
    const contentBottom = y;
    let ys = naturalYs;
    const anyExplicitMargin = pending.some((p) => p.hasExplicitMargin);

    if (
      !isLastPage &&
      !config.pageless &&
      !config.stripMode &&
      pending.length > 1 &&
      !anyExplicitMargin
    ) {
      const firstPageLimit = isFirstPage ? copyrightY - config.staffLineSpacing : Infinity;
      const blockBottom = Math.min(config.pageHeight - config.marginBottom, firstPageLimit);
      const slack = blockBottom - contentBottom;
      // How much of the page the music already covers. A page that is nearly full is meant to
      // be full: the break happened because the next system would not fit, and the remainder
      // is the rounding, which an engraver spreads across the gaps. A page well short of full
      // is short for a reason of its own — a forced break, or the end of a movement — and
      // floating its systems apart to reach the foot would look like a setting rather than a
      // page of music.
      //
      // The test used to be an absolute cap of one `config.systemMargin` per gap. That margin
      // is a *floor* on the gap, not a measure of how much a page may breathe, so a page
      // needing a little more than the floor allowed kept its whole surplus in a block at the
      // foot — a quarter of the paper on the opening page of Op. 27, against a neighbour that
      // came out flush.
      const available = blockBottom - pageTopY;
      const fill = available > 0 ? (contentBottom - pageTopY) / available : 1;
      const maxSlack =
        fill >= PAGE_FULL_ENOUGH ? slack : (pending.length - 1) * config.systemMargin;
      // Spread as much of the slack as that allows, rather than nothing at all once it is
      // exceeded. All-or-nothing made two consecutive pages of the same piece look like
      // different editions: one a hair under the limit came out evenly filled, the next a
      // hair over dropped its whole surplus — a quarter of the page — into a hole at the
      // foot. Capping the step keeps the gaps honest; abandoning the spread never did.
      const spread = Math.min(Math.max(slack, 0), maxSlack);

      // On a page that is meant to be full, the leftover goes where it makes the gaps *equal*
      // rather than where it grows each of them by the same amount. A system carrying pedal
      // marks under it reaches further down than one that does not, so adding the same step
      // to every gap leaves the page visibly irregular — Op. 27 came out at 10.0, 13.7, 14.2
      // and 10.1 staff spaces where the reference edition holds 9.9, 9.9, 10.0 and 9.9.
      //
      // Equal here means the distance from one system's last staff line to the next system's
      // first, which is what a reader sees; the reserves are inside it.
      const evenYs =
        spread >= slack
          ? evenlySpacedYs(
              pending,
              pageTopY,
              blockBottom,
              config.staffLineSpacing * SYSTEM_GAP_AIR,
              config.staffLineSpacing * MAX_SYSTEM_GAP,
            )
          : undefined;

      if (evenYs) {
        ys = evenYs;
      } else if (spread > 0) {
        // The same ceiling applies where the page cannot be made even: the widest gap it
        // already has may not be stretched past it.
        let widestNatural = 0;

        for (let i = 0; i < pending.length - 1; i += 1) {
          const prev = pending[i];
          widestNatural = Math.max(
            widestNatural,
            naturalYs[i + 1] +
              pending[i + 1].topReserve -
              (naturalYs[i] + prev.height - prev.bottomReserve),
          );
        }

        const headroom = Math.max(0, config.staffLineSpacing * MAX_SYSTEM_GAP - widestNatural);
        const step = Math.min(spread / (pending.length - 1), headroom);

        if (step > 0) ys = naturalYs.map((v, i) => v + step * i);
      }
    }

    const last = pending[pending.length - 1];
    // Pageless / stripMode keeps the trailing system margin, so the page does not end flush against the
    // final system the way a paged layout's bottom margin does.
    const bottomOfLast = ys[ys.length - 1] + last.height + last.margin;
    const maxPendingWidth = pending.reduce((max, p) => Math.max(max, p.width), config.pageWidth);

    const placedSystems = pending.map((p, i) => p.place(ys[i]));
    const firstSystemFirstMeasure = placedSystems[0]?.staffLayouts[0]?.measureLayouts[0];
    const firstMeasureIdx = firstSystemFirstMeasure?.measureIndex;
    const mvtMeta =
      firstMeasureIdx !== undefined ? score.measureMetadata[firstMeasureIdx] : undefined;
    let movementHeader: { number: string; title?: string } | undefined = undefined;
    let movementHeaderY: number | undefined = undefined;

    if (mvtMeta?.movementNumber || mvtMeta?.movementTitle) {
      movementHeader = {
        number: mvtMeta.movementNumber || '',
        title: mvtMeta.movementTitle,
      };
      movementHeaderY =
        isFirstPage && !config.stripMode
          ? Math.max(metaEndBaseline, composerY ?? 0) + config.staffLineSpacing * 3.2
          : config.marginTop + config.staffLineSpacing * 2.5;
    }

    const hasVoltiSubito =
      !isLastPage &&
      !config.pageless &&
      !config.stripMode &&
      !!config.optimizePageTurns &&
      !last.hasSafeTurnAtEnd;

    const flushedPage: PageLayout = {
      width: config.stripMode ? maxPendingWidth : config.pageWidth,
      height:
        config.pageless || config.stripMode
          ? bottomOfLast + config.marginBottom
          : config.pageHeight,
      systemLayouts: placedSystems,
      drumKey: isFirstPage ? drumKey : undefined,
      titleY: isFirstPage && !config.stripMode ? titleBaseline : undefined,
      subtitleY: isFirstPage && !config.stripMode ? subtitleBaseline : undefined,
      dateY: isFirstPage && !config.stripMode ? dateBaseline : undefined,
      composerY: isFirstPage && !config.stripMode ? composerY : undefined,
      lyricistY: isFirstPage && !config.stripMode ? lyricistY : undefined,
      movementHeader: !config.stripMode ? movementHeader : undefined,
      movementHeaderY: !config.stripMode ? movementHeaderY : undefined,
      copyrightY:
        config.pageless || config.stripMode ? bottomOfLast : isFirstPage ? copyrightY : undefined,
      partHeaderName: !config.stripMode ? partHeaderName : undefined,
      voltiSubito: hasVoltiSubito ? true : undefined,
    };
    pages.push(flushedPage);

    if (stopOnOverflow && !flushedPage.isCoverPage) {
      const marginBottom = config.marginBottom ?? 30;
      const copyrightLimit =
        flushedPage.copyrightY !== undefined
          ? flushedPage.copyrightY - config.staffLineSpacing
          : Infinity;
      const pageAvail = Math.min(flushedPage.height - marginBottom, copyrightLimit);

      if (
        flushedPage.systemLayouts.some(
          (sys) => sys.y + sys.height > pageAvail + OVERFLOW_CHECK_TOLERANCE,
        )
      ) {
        abortedForOverflow = true;
      }
    }

    pending = [];
    isFirstPage = false;
  };

  let currentKeySig = score.keySignature;
  let currentTimeSig = score.timeSignature;
  const currentClefs = allStaves.map((s) => s.staff.clef);
  const lastStaffDistances = new Map<number, number>();

  // Pre-calculate instrument label widths for consistent indentation across systems
  let maxPartNameWidth = 0;
  let maxPartAbbrWidth = 0;

  const visiblePartCount = new Set(allStaves.map((s) => s.partIndex)).size;

  if (partNamesVisible(visiblePartCount, config)) {
    // The same font the renderer draws these names in, so the indent this measures matches
    // what actually appears. Both used to be a fixed `italic 14px`, which only agreed with
    // each other at one staff size.
    const labelFont = getFontString(partNameStyle(config), config.musicFont);
    const padding = 2 * config.staffLineSpacing; // Space between label and staff line start

    const activePartIndices = new Set<number>();
    allStaves.forEach((s) => activePartIndices.add(s.partIndex));

    activePartIndices.forEach((pIdx) => {
      const part = score.parts[pIdx];

      // A name the file keeps off the page takes no room.
      if (part && part.nameVisible !== false) {
        if (part.name) {
          const width = measureText(part.name, labelFont);
          if (width > maxPartNameWidth) maxPartNameWidth = width;
        }
        if (part.abbreviation && namesOnLaterSystems(visiblePartCount, config)) {
          const width = measureText(part.abbreviation, labelFont);
          if (width > maxPartAbbrWidth) maxPartAbbrWidth = width;
        }
      }
    });

    if (maxPartNameWidth > 0) maxPartNameWidth += padding;
    if (maxPartAbbrWidth > 0) maxPartAbbrWidth += padding;
  }

  // Score-wide inputs that every system depends on. When any of them moves, nothing from
  // the previous layout can be trusted, so they are checked once here rather than folded
  // into each system's key.
  const sharedKey = [allStaves.map(staffShapeKey).join('|'), multiMeasureRestKey(allStaves)].join(
    '~',
  );

  const previousReqWidths: number[] = previousLayout?._reqWidths || [];
  /** Previous systems by input key; see {@link systemInputKeys}. */
  const previousByKey = new Map<string, StaffSystemLayout>();

  const prevStaffGroups = previousLayout?.score?.staffGroups;
  const nextStaffGroups = score.staffGroups;
  const sameStaffGroups =
    prevStaffGroups === nextStaffGroups ||
    JSON.stringify(prevStaffGroups ?? []) === JSON.stringify(nextStaffGroups ?? []);

  if (
    previousLayout &&
    previousLayout.score &&
    previousLayout._sharedKey === sharedKey &&
    sameStaffGroups &&
    sameLayoutConfig(previousLayout.layoutConfig, configRaw) &&
    sameVisiblePartIndices(previousLayout.visiblePartIndices, visiblePartIndices)
  ) {
    for (const page of previousLayout.pages) {
      for (const system of page.systemLayouts) {
        const key = systemInputKeys.get(system);
        if (key !== undefined && !previousByKey.has(key)) previousByKey.set(key, system);
      }
    }
    lastLayoutStats.incremental = true;
  } else {
    previousLayout = undefined;
  }

  // Resolved once: `getAllStaves()` rebuilds its array on every call, and this is compared
  // against for every measure of every system.
  const previousStaves = previousLayout?.score?.getAllStaves() ?? [];
  const previousScore = previousLayout?.score;

  /** Current staff for each (partIndex, staffIndex), for refreshing reused systems. */
  const staffByPosition = new Map<string, Staff>();

  for (const entry of allStaves) {
    staffByPosition.set(`${entry.partIndex}:${entry.staffIndex}`, entry.staff);
  }

  /**
   * Point a reused system at the current score's staff objects.
   *
   * Everything a system *draws* is content-checked before it is reused, but
   * `StaffLayout.staff` references the whole staff, and callers reach measures outside the
   * system through it. A carried-over system must therefore not keep pointing at the staff
   * as it was when the system was first laid out.
   */
  const refreshStaffRefs = (system: StaffSystemLayout): StaffSystemLayout => {
    for (const staffLayout of system.staffLayouts) {
      const current = staffByPosition.get(`${staffLayout.partIndex}:${staffLayout.staffIndex}`);
      if (current && current !== staffLayout.staff) staffLayout.staff = current;
    }

    return system;
  };

  /**
   * Whether a cached system still describes the score. Measures are compared by identity,
   * which is what an edit replaces. The measure *after* the system is included because its
   * clef, key and time signature drive the courtesy signatures drawn at the system's end.
   */
  // A courtesy accidental at a system's first bar is owed to the bar before it, which belongs
  // to the previous system — so with courtesy accidentals on, that bar is compared too.
  const readsPreviousBar = (config.courtesyAccidentals ?? 'none') !== 'none';

  const systemContentMatches = (start: number, count: number): boolean => {
    if (!previousScore) return false;
    for (
      let mIdx = readsPreviousBar ? Math.max(0, start - 1) : start;
      mIdx <= start + count;
      mIdx++
    ) {
      if (score.measureMetadata[mIdx] !== previousScore.measureMetadata[mIdx]) return false;
      for (let j = 0; j < allStaves.length; j++) {
        if (allStaves[j].staff.measures[mIdx] !== previousStaves[j]?.staff.measures[mIdx]) {
          return false;
        }
      }
    }
    return true;
  };

  // 1. Find fully collapsed blocks (where all visible staves share the exact same multi-measure rest boundaries).
  const fullyCollapsedBlocks: { start: number; count: number }[] = [];

  if (allStaves.length > 0) {
    const firstMeasures = allStaves[0].staff.measures;

    for (let i = 0; i < totalMeasures; i++) {
      const count = firstMeasures[i]?.multiMeasureRestCount;
      if (count === undefined || count < 1) continue;

      let allMatch = true;

      for (let j = 1; j < allStaves.length; j++) {
        if (allStaves[j].staff.measures[i]?.multiMeasureRestCount !== count) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        fullyCollapsedBlocks.push({ start: i, count });
      }
    }
  }

  /**
   * Runs of bars a break must not fall inside.
   *
   * A multi-bar measure-repeat sign is drawn once, centred across the bars it stands for — a
   * two-bar sign straddles the barline between them. Splitting the group across a system
   * break leaves the sign centred in the first half and the second half apparently empty, so
   * the group is kept whole the same way a collapsed multi-measure rest is.
   */
  const measureRepeatBlocks: { start: number; count: number }[] = [];

  for (const s of allStaves) {
    s.staff.measures.forEach((m, index) => {
      const count = m?.measureRepeatCount;
      if (count === undefined || count < 2) return;
      if (!measureRepeatBlocks.find((b) => b.start === index && b.count === count)) {
        measureRepeatBlocks.push({ start: index, count });
      }
    });
  }

  // 2. Pre-calculate the required width for every measure in the score.
  const reqWidths: number[] = [];

  for (let i = 0; i < totalMeasures; i++) {
    // Fast-path: Skip calculating required widths for hidden movements
    if (hiddenMeasureIndices.has(i)) {
      reqWidths.push(0);
      continue;
    }

    // Check if measure column matches previous layout at index `i`, or shifted by ±1
    // (when a measure was inserted or deleted earlier in the score).
    let reusedWidth: number | undefined;

    if (previousScore && previousReqWidths.length > 0 && allStaves.length > 0) {
      const firstMeasure = allStaves[0].staff.measures[i];
      const candidates = [i, i - 1, i + 1];

      for (let c = 0; c < candidates.length; c++) {
        const prevIdx = candidates[c];
        if (prevIdx < 0 || previousReqWidths[prevIdx] === undefined) continue;
        if (previousStaves[0]?.staff.measures[prevIdx] !== firstMeasure) continue;
        if (score.measureMetadata[i] !== previousScore.measureMetadata[prevIdx]) continue;

        let allMatch = true;

        for (let j = 1; j < allStaves.length; j++) {
          if (allStaves[j].staff.measures[i] !== previousStaves[j]?.staff.measures[prevIdx]) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          reusedWidth = previousReqWidths[prevIdx];
          break;
        }
      }
    }

    if (reusedWidth !== undefined) {
      reqWidths.push(reusedWidth);
      continue;
    }

    const block = fullyCollapsedBlocks.find((b) => i >= b.start && i < b.start + b.count);

    if (block) {
      if (i === block.start) {
        // Gould p. 224: a multi-bar rest is wide — wider than the bar it replaces — and grows
        // with the count, though far more slowly than the count does. One constant width made
        // an eight-bar rest the narrowest thing on its system.
        reqWidths.push(
          config.staffLineSpacing * Math.min(24, 8 + 2.5 * Math.log2(block.count + 1)),
        );
      } else {
        reqWidths.push(0); // The rest of the measures take 0 physical width
      }
    } else {
      reqWidths.push(calculateMeasureRequiredWidth(score, i, allStaves, config));
    }
  }

  // 2. Pre-calculate system indentation and effective available width.
  const firstSystemIndentationValue = maxPartNameWidth + config.firstSystemIndentation;
  const otherSystemIndentationValue = namesOnLaterSystems(visiblePartCount, config)
    ? maxPartAbbrWidth
    : 0;

  const firstSystemPreMeasureWidth = calculateSystemPreMeasureWidth(
    allStaves,
    config,
    true,
    score.keySignature,
    score.timeSignature,
  );
  const otherSystemPreMeasureWidth = calculateSystemPreMeasureWidth(
    allStaves,
    config,
    false,
    score.keySignature,
    score.timeSignature,
  );

  const firstSystemAvailable =
    contentWidth - firstSystemIndentationValue - firstSystemPreMeasureWidth;
  const otherSystemAvailable =
    contentWidth - otherSystemIndentationValue - otherSystemPreMeasureWidth;

  // 3. Dynamic Programming to find the optimal break points for balancing.
  const n = totalMeasures;

  /**
   * Whether bar `mIdx` offers a safe rest at the end of a system/page for turning the page
   * (*Behind Bars* pp. 483–485: a multi-bar rest, a completely silent bar, or a bar whose
   * active voices all end on a rest of at least one beat).
   */
  const isSafePageTurnBar = (mIdx: number): boolean => {
    if (mIdx < 0 || mIdx >= totalMeasures) return false;
    if (fullyCollapsedBlocks.some((b) => mIdx >= b.start && mIdx < b.start + b.count)) {
      return true;
    }
    if (allStaves.length === 0) return false;
    return allStaves.every((s) => {
      const m = s.staff.measures[mIdx];
      if (!m) return false;
      if (m.multiMeasureRestCount !== undefined && m.multiMeasureRestCount >= 1) return true;
      if (isSilentBar(m)) return true;
      const nonEmptyVoices = m.voices.filter((v) => v.length > 0);
      if (nonEmptyVoices.length === 0) return true;
      return nonEmptyVoices.every((v) => {
        const last = v[v.length - 1];
        return (
          !!last &&
          last.isRest &&
          (last.duration === Duration.Longa ||
            last.duration === Duration.Breve ||
            last.duration === Duration.Whole ||
            last.duration === Duration.Half ||
            last.duration === Duration.Quarter)
        );
      });
    });
  };

  /**
   * How many *drawn* elements precede each bar.
   *
   * `measuresPerLine` caps what a system may hold, and a run of bars collapsed into a single
   * multi-measure rest is one thing on the page however many bars it stands for. Counting the
   * bars themselves let a nine-bar rest exceed a six-bar cap on its own — and then the search
   * below could not reach past it from either side, found no legal break at all, and fell back
   * to one bar per system: a page of empty staves after the rest.
   */
  const slotIndex = new Int32Array(n + 1);

  for (let i = 0; i < n; i++) {
    const block = fullyCollapsedBlocks.find((b) => i > b.start && i < b.start + b.count);
    slotIndex[i + 1] = slotIndex[i] + (block ? 0 : 1);
  }

  const unbreakableBlocks = [...fullyCollapsedBlocks, ...measureRepeatBlocks];
  const hasHardBreakAfter = new Uint8Array(n);
  const hasStaves = allStaves.length > 0;

  for (let k = 0; k < n - 1; k++) {
    if (
      hasStaves &&
      (score.measureMetadata[k]?.systemBreak ||
        score.measureMetadata[k]?.pageBreak ||
        score.measureMetadata[k + 1]?.movementNumber ||
        score.measureMetadata[k + 1]?.movementTitle)
    ) {
      hasHardBreakAfter[k] = 1;
    }
  }

  const reqPrefix = new Float64Array(n + 1);

  for (let k = 0; k < n; k++) {
    reqPrefix[k + 1] = reqPrefix[k] + reqWidths[k];
  }

  const minBadness = new Float64Array(n + 1).fill(Infinity);
  const bestPrev = new Int32Array(n + 1).fill(-1);
  minBadness[0] = 0;

  for (let i = 1; i <= n; i++) {
    // A measure marked `keepWithNext` must stay on the same system as the measure after it.
    if (i < n && score.measureMetadata[i - 1]?.keepWithNext) {
      continue;
    }

    let lockedBridges = 0;

    for (let j = i - 1; j >= 0; j--) {
      if (j < i - 1) {
        if (hasHardBreakAfter[j]) break;
        if (score.measureMetadata[j]?.keepWithNext) lockedBridges++;
      }

      const hasLockedBridge = lockedBridges > 0;

      if (!hasLockedBridge && slotIndex[i] - slotIndex[j] > config.measuresPerLine) {
        break;
      }

      let skippedBreak = false;

      // Ensure we don't start a system right after a `keepWithNext` measure.
      if (j > 0 && score.measureMetadata[j - 1]?.keepWithNext) {
        skippedBreak = true;
      }

      // Ensure we don't break inside a fully collapsed block, or inside a measure-repeat
      // group whose sign spans more than one bar.
      if (!skippedBreak && unbreakableBlocks.length > 0) {
        for (const block of unbreakableBlocks) {
          if (i > block.start && i < block.start + block.count) {
            skippedBreak = true;
            break;
          }
          if (j > block.start && j < block.start + block.count) {
            skippedBreak = true;
            break;
          }
        }
      }

      if (skippedBreak) continue;

      const avail = j === 0 ? firstSystemAvailable : otherSystemAvailable;
      const lineReq = reqPrefix[i] - reqPrefix[j];
      const allLockedTogether = i > j + 1 && lockedBridges === i - 1 - j;

      if (lineReq <= avail || allLockedTogether) {
        const space = Math.max(0, avail - lineReq);
        const isLastLineOfScore = i === n;
        // The last line is left as long as its music, not stretched — but not so short that it
        // reads as a leftover: *Ode to Joy* set its final bar alone on a second page. A last
        // line under a third of the width costs what it falls short by, so the breaks above
        // give it a bar or take it in; a piece on one line is left alone.
        const widowShort = j > 0 ? Math.max(0, avail * WIDOW_FRACTION - lineReq) : 0;
        let badness = isLastLineOfScore ? widowShort * widowShort : space * space;

        if (config.optimizePageTurns && !isLastLineOfScore && isSafePageTurnBar(i - 1)) {
          badness *= 0.65;
        }

        if (minBadness[j] + badness < minBadness[i]) {
          minBadness[i] = minBadness[j] + badness;
          bestPrev[i] = j;
        }
      } else {
        // Nothing fits, so the shortest line that may legally end here is set overfull. That
        // is one bar, unless it cannot stand alone: a multi-bar rest (one thing however many
        // bars it stands for) or a measure-repeat group that may not be split. Accepting only
        // a one-bar line, a rest wider than a phone's line found no break at all, and the
        // fallback set every bar under it on an empty system of its own.
        if (minBadness[i] === Infinity) {
          minBadness[i] = minBadness[j] + 1e15;
          bestPrev[i] = j;
        }
        break;
      }
    }
  }

  // 4. Backtrack to find the sequence of measure counts per system.
  const measuresPerSystem: number[] = [];

  if (config.stripMode) {
    if (n > 0) {
      measuresPerSystem.push(n);
    }
  } else {
    let currBacktrack = n;

    while (currBacktrack > 0) {
      const prev = bestPrev[currBacktrack];

      if (prev === -1) {
        measuresPerSystem.unshift(1);
        currBacktrack -= 1;
      } else {
        measuresPerSystem.unshift(currBacktrack - prev);
        currBacktrack = prev;
      }
    }
  }

  /**
   * How wide the final system should be.
   *
   * Every other system is justified to the full measure — that is what the break DP is
   * optimising for. The last one is not: a printed score leaves a short final system short
   * rather than spreading two bars across the page. But it should not be squeezed to its bare
   * minimum either, or the ending reads denser than everything before it. So it is given the
   * *same note density* as the rest of the piece: the ratio of space granted to space
   * required on an earlier system, applied to its own requirement, and never more than the
   * full width.
   *
   * The ratio taken is the loosest, not the mean. Systems do not all have the same width to
   * fill — the first is indented by the part names — so averaging across them would hand the
   * final system a density no actual system has, and narrow an already-full last system.
   * Taking the maximum also fails safe: the `Math.min` at the call site still caps it at full
   * width, so the error can only ever be toward giving the ending more room.
   *
   * A score of a single system has no earlier system to compare against. It is left fully
   * justified rather than capped: `reqWidths` is a *minimum*, not a comfortable width, so
   * treating it as the target would squeeze a one-line exercise into the left half of the
   * page. The cap only applies where there is actual evidence of the piece's own density.
   *
   * `justifyLastSystem` turns the whole thing off, leaving the final system stretched to the
   * full width like every other one.
   */
  const lastSystemWidthCap = ((): number | undefined => {
    // Opt back in to stretching it, for anyone who wants every system to fill the measure.
    if (config.justifyLastSystem) return undefined;
    if (measuresPerSystem.length === 0) return undefined;

    let m = 0;
    let loosestDensity = 0;
    let lastReq = 0;

    for (let s = 0; s < measuresPerSystem.length; s++) {
      const count = measuresPerSystem[s];
      let req = 0;
      for (let k = m; k < m + count; k++) req += reqWidths[k] ?? 0;

      const avail = m === 0 ? firstSystemAvailable : otherSystemAvailable;

      if (s === measuresPerSystem.length - 1) {
        lastReq = req;
      } else if (req > 0) {
        loosestDensity = Math.max(loosestDensity, avail / req);
      }
      m += count;
    }

    if (lastReq <= 0 || loosestDensity <= 0) return undefined;

    return lastReq * loosestDensity;
  })();

  let systemIndex = 0;

  while (measureIndex < totalMeasures && !abortedForOverflow) {
    // Check if this measure starts a hidden movement
    const currentMvt = movements.find((m) => m.startMeasureIndex === measureIndex);

    if (currentMvt && hiddenMvtSet.has(currentMvt.index)) {
      flushPage(false);

      const roman = currentMvt.movementNumber || toRomanNumeral(currentMvt.index + 1);
      const title = currentMvt.movementTitle;
      const displayName = title ? `${roman}. ${title}` : `Movement ${roman}`;

      pages.push({
        width: config.pageWidth,
        height: config.pageHeight,
        systemLayouts: [],
        isHiddenMovementPage: true,
        hiddenMovement: {
          index: currentMvt.index,
          number: roman,
          title,
          displayName,
        },
      });

      measureIndex = currentMvt.endMeasureIndex + 1;
      nextMeasureNumber = 1;
      isFirstPage = false;
      currentY = config.marginTop;
      continue;
    }

    // Calculate system layout for next set of measures
    const isFirstSystem =
      measureIndex === 0 ||
      !!score.measureMetadata[measureIndex]?.movementNumber ||
      !!score.measureMetadata[measureIndex]?.movementTitle;

    // Use pre-calculated indentation
    const currentIndentation = isFirstSystem
      ? maxPartNameWidth + config.firstSystemIndentation
      : otherSystemIndentationValue;

    const currentSystemX = config.marginLeft + currentIndentation;
    const standardFullSystemWidth = contentWidth - currentIndentation;
    const stripSystemWidth = config.stripMode
      ? Math.max(
          reqWidths.reduce((a, b) => a + b, 0) * 1.35 +
            firstSystemPreMeasureWidth +
            config.staffLineSpacing * 12,
          standardFullSystemWidth,
        )
      : standardFullSystemWidth;
    const fullSystemWidth = config.stripMode ? stripSystemWidth : standardFullSystemWidth;

    // Determine how many measures fit in the current system.
    let measuresInLine = measuresPerSystem[systemIndex] || 1;

    const isLastSystem = measureIndex + measuresInLine >= totalMeasures;
    const activePreMeasureWidth = isFirstSystem
      ? firstSystemPreMeasureWidth
      : otherSystemPreMeasureWidth;
    const currentSystemWidth = config.stripMode
      ? fullSystemWidth
      : isLastSystem && lastSystemWidthCap !== undefined
        ? Math.min(fullSystemWidth, lastSystemWidthCap + activePreMeasureWidth)
        : fullSystemWidth;

    // Ensure we don't exceed total measures
    if (measureIndex + measuresInLine > totalMeasures) {
      measuresInLine = totalMeasures - measureIndex;
    }

    // The signature/clef cursors are deliberately *not* advanced past this system here:
    // they describe the state the system starts in, and are what both the cache key and a
    // page-break recalculation are built from. Advancing them early is what used to make a
    // system that moved to the top of a new page redraw with the wrong key signature. The
    // authoritative advance happens once, further down, after the system is placed.
    //
    // They are snapshotted rather than read through, because placement is now deferred to
    // flushPage — by which time the loop has moved on and the live cursors describe a later
    // system. Everything below this point must use the snapshot, not the cursor.
    const startKeySig = currentKeySig;
    const startTimeSig = currentTimeSig;
    const startClefs = [...currentClefs];
    const startMeasureNumber = nextMeasureNumber;
    const startStaffDistances = new Map(lastStaffDistances);
    const systemStartIndex = measureIndex;
    const systemMeasureCount = measuresInLine;

    const systemCacheKey = [
      systemStartIndex,
      systemMeasureCount,
      currentSystemX,
      currentSystemWidth,
      startKeySig.accidentals ? JSON.stringify(startKeySig) : String(startKeySig.fifths),
      `${startTimeSig.beats}/${startTimeSig.beatType}`,
      startClefs.join(','),
      startMeasureNumber,
      startStaffDistances.size === 0
        ? ''
        : [...startStaffDistances.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([k, v]) => `${k}:${v}`)
            .join(','),
    ].join('~');

    const computeSystemAt = (atY: number): StaffSystemLayout => {
      lastLayoutStats.systemsComputed++;
      const computed = calculateStaffSystemLayout(
        score,
        currentSystemX,
        atY,
        currentSystemWidth,
        systemStartIndex,
        systemMeasureCount,
        startKeySig,
        startTimeSig,
        [...startClefs],
        config,
        startMeasureNumber,
        visiblePartIndices,
        startStaffDistances,
      );
      systemInputKeys.set(computed, systemCacheKey);
      return computed;
    };

    const cachedSystem = previousByKey.get(systemCacheKey);
    const reusableSystem =
      cachedSystem && systemContentMatches(systemStartIndex, systemMeasureCount)
        ? cachedSystem
        : undefined;

    // Height does not depend on y, so a reusable system settles the page-break question
    // below without laying anything out. Only a genuine miss pays for a speculative
    // layout, and that one is kept if the system turns out to stay where it is.
    if (!reusableSystem) {
      lastLayoutStats.misses.push(`${systemStartIndex}:${cachedSystem ? 'changed' : 'new'}`);
    }

    const speculativeSystem = reusableSystem ? undefined : computeSystemAt(currentY);
    const systemHeight = (reusableSystem ?? speculativeSystem!).height;

    /**
     * The system placed at its final y — reusing or recomputing as needed. "Same y" allows
     * for float rounding: the page's running y is summed in a different order once a system
     * above has been recomputed, and comparing exactly made every later system on the page
     * miss the cache over a 1e-13 px difference (11 systems relaid per keystroke in a
     * 76-system score, instead of one).
     */
    const systemAt = (atY: number): StaffSystemLayout => {
      if (reusableSystem && sameY(reusableSystem.y, atY)) {
        lastLayoutStats.systemsReused++;
        return refreshStaffRefs(reusableSystem);
      }
      if (speculativeSystem && sameY(speculativeSystem.y, atY)) return speculativeSystem;
      // A system that only moved (an edit above changed a height) is moved, not laid out.
      const source = reusableSystem ?? speculativeSystem;
      const moved = source && translateStaffSystemLayout(source, atY - source.y);

      if (moved) {
        systemInputKeys.set(moved, systemCacheKey);
        if (reusableSystem) lastLayoutStats.systemsMoved++;
        return reusableSystem ? refreshStaffRefs(moved) : moved;
      }
      return computeSystemAt(atY);
    };

    systemIndex++;

    const lastMeasureInLineIdx = measureIndex + measuresInLine - 1;

    /**
     * The gap below this system, in pixels (MusicXML tenths converted).
     *
     * MusicXML's `<system-distance>` on a measure is the space *above* the system that
     * measure opens, so the margin below this system is whatever the *next* one declares —
     * reading it off this system's own first measure put every imported gap one system late.
     *
     * It is honoured only where the file's own break survives (`systemBreak` on this
     * system's last measure). A score that has been re-flowed keeps the distances but not
     * the breaks they were measured against: the stale value then lands on whichever
     * re-flowed system happens to start at an old break point and drops a hole into the
     * page. Without the original break there is nothing for the distance to describe, so
     * the configured margin is the honest answer.
     */
    const keepsOriginalBreakHere = !!score.measureMetadata[lastMeasureInLineIdx]?.systemBreak;
    const nextSystemStartIdx = measureIndex + measuresInLine;
    const explicitTopDist = score.measureMetadata[nextSystemStartIdx]?.topSystemDistance;
    const nextSystemDistance =
      explicitTopDist ??
      (keepsOriginalBreakHere
        ? score.measureMetadata[nextSystemStartIdx]?.systemDistance
        : undefined);
    // `systemMargin` is the distance one system keeps from the next, not air added on top of
    // whatever the music already reaches. The system's height stops at the bottom of its own
    // ink — the pedal row, the dynamics, the stems under the last staff — so adding a whole
    // margin beyond that separated two systems by their reserves *and* five staff spaces.
    // Op. 27 came out thirteen spaces apart where an engraved edition uses ten, which over a
    // page is a system's worth of paper.
    const bottomReserve = Math.max(
      0,
      ((reusableSystem ?? speculativeSystem!).legroom ?? 0) - 2 * config.staffLineSpacing,
    );
    let actualSystemMargin = Math.max(
      config.systemMargin - bottomReserve,
      config.staffLineSpacing * SYSTEM_GAP_AIR,
    );

    if (nextSystemDistance !== undefined) {
      actualSystemMargin = (nextSystemDistance / 10) * config.staffLineSpacing;
    }

    if (score.measureMetadata[measureIndex + measuresInLine]?.movementNumber) {
      const nextMvt = score.measureMetadata[measureIndex + measuresInLine];
      const hasTitle =
        !!nextMvt?.movementTitle &&
        nextMvt.movementTitle.trim().toUpperCase() !== nextMvt.movementNumber?.toUpperCase();
      actualSystemMargin += config.staffLineSpacing * (hasTitle ? 7.5 : 5.5);
    }

    // Where this system's music ends. Its trailing margin is deliberately not counted: the
    // last system on a page has nothing under it to be separated from, and charging it for a
    // gap it never draws would throw away a system's worth of page.
    const speculative = reusableSystem ?? speculativeSystem!;
    const topReserve = Math.max(0, (speculative.headroom ?? 0) - 2 * config.staffLineSpacing);
    const prevPending = pending[pending.length - 1];
    const overhang = speculative.overhang ?? 0;
    const worstCase = prevPending ? prevPending.bottomReserve + Math.max(topReserve, overhang) : 0;
    const skylineSaving = prevPending
      ? Math.max(
          0,
          worstCase -
            skylineOverlapReserve(prevPending, {
              topReserve,
              overhang,
              topSkyline: speculative.topSkyline,
            }),
        )
      : 0;
    const extraGap = prevPending
      ? Math.max(
          0,
          Math.max(topReserve, overhang) -
            skylineSaving +
            config.staffLineSpacing * SYSTEM_GAP_AIR -
            prevPending.margin,
        )
      : 0;
    const systemBottomY = currentY + extraGap + systemHeight;
    const forcePageBreak =
      allStaves.length > 0 && Boolean(score.measureMetadata[lastMeasureInLineIdx]?.pageBreak);

    // The bottom margin is the bottom of the page, not the trim. This used to break against
    // `config.pageHeight`, so a system could be laid into the margin and up to the edge of the
    // paper — while the pass that fits the staff size to the page asked whether anything
    // crossed the margin. The two disagreed by the whole margin, and the fit answered by
    // shrinking the staff until a rule the page breaker had never applied came out true:
    // Op. 27 was engraved at 1.59mm where its file, and every edition of it, asks for 1.76.
    const firstPageLimit = isFirstPage ? copyrightY - config.staffLineSpacing : Infinity;
    const pageBottom = Math.min(config.pageHeight - (config.marginBottom ?? 0), firstPageLimit);
    const shouldPageBreak =
      !config.pageless && !config.stripMode && systemBottomY > pageBottom && pending.length > 0;
    const hasForcePageBreak = !config.pageless && !config.stripMode && forcePageBreak;

    /** Where the next page starts, honouring a MusicXML top-system-distance if there is one. */
    const nextPageTopY = (atMeasureIdx: number): number => {
      const m = allStaves[0].staff.measures[atMeasureIdx];
      const distance = score.measureMetadata[atMeasureIdx]?.topSystemDistance;

      if (m && distance !== undefined) return (distance / 10) * config.staffLineSpacing;
      if (
        (score.measureMetadata[atMeasureIdx]?.movementNumber ||
          score.measureMetadata[atMeasureIdx]?.movementTitle) &&
        !config.stripMode
      ) {
        const mvt = score.measureMetadata[atMeasureIdx];
        const hasTitle =
          !!mvt?.movementTitle &&
          (!mvt.movementNumber ||
            mvt.movementTitle.trim().toUpperCase() !== mvt.movementNumber?.toUpperCase());
        return config.marginTop + config.staffLineSpacing * (hasTitle ? 7.0 : 5.0);
      }
      return config.marginTop;
    };

    if (shouldPageBreak) {
      let carriedSystems: PendingSystem[] = [];

      if (config.optimizePageTurns && !pending[pending.length - 1].hasSafeTurnAtEnd) {
        let safeIdx = -1;

        for (let k = pending.length - 2; k >= Math.max(0, Math.ceil(pending.length / 2) - 1); k--) {
          if (pending[k].hasSafeTurnAtEnd) {
            safeIdx = k;
            break;
          }
        }
        if (safeIdx !== -1) {
          carriedSystems = pending.splice(safeIdx + 1);
        }
      }
      // 1. Vertical Overflow: Must start new page BEFORE adding this system
      flushPage(false);
      const nextStartMeasure =
        carriedSystems.length > 0 ? carriedSystems[0].startMeasureIndex : measureIndex;
      pageTopY = nextPageTopY(nextStartMeasure);
      currentY = pageTopY;
      for (const carried of carriedSystems) {
        if (pending.length === 0 && !isFirstPage && !config.pageless && !config.stripMode) {
          const ls = config.staffLineSpacing;
          const clearTop = Math.max(ls * FIRST_STAFF_BELOW_PAGE_NUMBER, carried.topReserve + ls);

          if (clearTop > pageTopY) {
            currentY += clearTop - pageTopY;
            pageTopY = clearTop;
          }
        }
        pending.push(carried);
        currentY += carried.height + carried.margin;
      }
      if (carriedSystems.length > 0) {
        const newPageBottom = config.pageHeight - (config.marginBottom ?? 0);

        if (currentY + systemHeight > newPageBottom && pending.length > 0) {
          flushPage(false);
          pageTopY = nextPageTopY(measureIndex);
          currentY = pageTopY;
        }
      }
    } else if (extraGap > 0) {
      currentY += extraGap;
    }

    // The first system of a numbered page stands clear of the page number and keeps its ink on
    // the paper. It was set with its top line on the top margin, and a large-print Für Elise
    // with a 5 mm margin printed its page number on the treble staff and ran its stems off the
    // top edge. The page number sits at about 2.6 spaces from the top; ordinary margins already
    // clear both, and move nothing.
    if (pending.length === 0 && !isFirstPage && !config.pageless && !config.stripMode) {
      const ls = config.staffLineSpacing;
      const clearTop = Math.max(ls * FIRST_STAFF_BELOW_PAGE_NUMBER, topReserve + ls);

      if (clearTop > pageTopY) {
        currentY += clearTop - pageTopY;
        pageTopY = clearTop;
      }
    }

    // Add to the page under construction. Placement is deferred to flushPage, which may
    // move it down to justify the page.
    pending.push({
      place: systemAt,
      height: systemHeight,
      width: currentSystemX + currentSystemWidth + config.marginRight,
      margin: actualSystemMargin,
      hasExplicitMargin: explicitTopDist !== undefined,
      topReserve,
      bottomReserve,
      overhang,
      topSkyline: speculative.topSkyline,
      bottomSkyline: speculative.bottomSkyline,
      startMeasureIndex: measureIndex,
      endMeasureIndex: lastMeasureInLineIdx,
      hasSafeTurnAtEnd: isSafePageTurnBar(lastMeasureInLineIdx),
    });
    currentY += systemHeight + actualSystemMargin;

    // Explicit Page Break: finish the page after adding this system
    if (hasForcePageBreak) {
      flushPage(false);
      pageTopY = nextPageTopY(measureIndex + measuresInLine);
      currentY = pageTopY;
    }

    // Update current signatures/distances for the NEXT system
    for (let i = 0; i < measuresInLine; i++) {
      const mIdx = measureIndex + i;

      // Check all staves for changes (usually they align)
      for (let sIdx = 0; sIdx < allStaves.length; sIdx++) {
        const { staff } = allStaves[sIdx];
        const measure = staff.measures[mIdx];

        if (measure) {
          if (measure.keySignature) currentKeySig = measure.keySignature;
          if (score.measureMetadata[mIdx]?.timeSignature)
            currentTimeSig = score.measureMetadata[mIdx]!.timeSignature!;
          // The clef the bar ends in: its own, or the last change between its notes.
          const closing = measure.closingClef;
          if (closing) currentClefs[sIdx] = closing;
          if (measure.staffDistance !== undefined) {
            lastStaffDistances.set(sIdx + 1, measure.staffDistance);
          }
        }
      }
    }

    // Update nextMeasureNumber by checking for pickup status
    for (let i = 0; i < measuresInLine; i++) {
      const mIdx = measureIndex + i;
      // Standard rule: pickup measures do not increment the measure number
      const isPickup = allStaves.length > 0 && Boolean(score.measureMetadata[mIdx]?.isPickup);

      if (!isPickup) {
        nextMeasureNumber++;
      }
    }

    measureIndex += measuresInLine;

    // Reset nextMeasureNumber to 1 (or 0 for pickup) when entering a new movement
    if (
      (score.measureMetadata[measureIndex]?.movementNumber ||
        score.measureMetadata[measureIndex]?.movementTitle) &&
      measureIndex > 0
    ) {
      const isPickup =
        allStaves.length > 0 && Boolean(score.measureMetadata[measureIndex]?.isPickup);
      nextMeasureNumber = isPickup ? 0 : 1;
    }
  }

  // Push the last page. Never justified — the music ends where it ends.
  if (!abortedForOverflow) {
    flushPage(true);
  }

  const layout: ScoreLayout = {
    pages,
    totalWidth: config.pageWidth,
    totalHeight: pages.reduce((acc, p) => acc + p.height, 0),
    score,
    layoutConfig: configRaw,
    visiblePartIndices,
    _reqWidths: reqWidths,
    _measuresPerSystem: measuresPerSystem,
    _sharedKey: sharedKey,
  };

  if (!abortedForOverflow) {
    exactScoreLayoutCache.set(inputScore, {
      resolvedConfig: config,
      visiblePartIndices,
      layout,
    });
  }

  return layout;
}
