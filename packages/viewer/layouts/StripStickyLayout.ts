import {
  Clef,
  KeySignature,
  PreMeasure,
  Score,
  TimeSignature,
  isSymbolicTimeSignature,
} from '../models';
import { keySignatureAccidentalCount } from '../models/types';
import { LayoutConfig } from './LayoutConfig';
import {
  getClefWidth,
  getFontString,
  getKeySignatureWidth,
  measureText,
  partNameStyle,
  partNamesVisible,
  timeSignatureDrawnWidth,
} from './LayoutUtils';
import { PreMeasureLayout, calculatePreMeasureLayout } from './PreMeasureLayout';
import { StaffSystemLayout } from './StaffSystemLayout';

export interface StripStickyStaffState {
  clef: Clef;
  keySignature?: KeySignature;
  timeSignature?: TimeSignature;
}

export interface StripStickyMetrics {
  /** Whether abbreviated part names are rendered in the sticky header. */
  showPartNames: boolean;
  /** Short label per visible part index (when `showPartNames` is true). */
  partLabels: Map<number, string>;
  /** Right-aligned X coordinate for short part names (logical page units). */
  nameRightX: number;
  /** X coordinate of the initial barline / start of the staff lines (logical page units). */
  systemStartX: number;
  /** Total logical width of the sticky header (from 0 to the end of the pre-measure). */
  width: number;
  /** Per-staff PreMeasureLayout aligned across all staves in the system. */
  preMeasureLayouts: PreMeasureLayout[];
  /** Stable key capturing every visual input that requires a sticky-canvas repaint. */
  stateKey: string;
}

/**
 * Determine the active clef, key signature and time signature for every staff in a Strip-view
 * system at `anchorLogicalX` (the logical X coordinate passing under the sticky header).
 */
export function computeStripStickyStaffStates(
  score: Score,
  systemLayout: StaffSystemLayout,
  anchorLogicalX: number,
): StripStickyStaffState[] {
  return systemLayout.staffLayouts.map((staffLayout) => {
    let clef =
      staffLayout.preMeasureLayout.preMeasure.clef ?? staffLayout.staff.clef ?? Clef.Treble;
    let keySignature: KeySignature | undefined =
      staffLayout.preMeasureLayout.preMeasure.keySignature ?? score.keySignature;
    let timeSignature: TimeSignature | undefined =
      staffLayout.preMeasureLayout.preMeasure.timeSignature ?? score.timeSignature;

    for (const ml of staffLayout.measureLayouts) {
      if (ml.x > anchorLogicalX) break;

      if (ml.measure.clef) {
        clef = ml.measure.clef;
      }
      if (ml.measure.keySignature) {
        keySignature = ml.measure.keySignature;
      }

      const nextTimeSig = ml.measure.timeSignature ?? ml.metadata?.timeSignature;

      if (nextTimeSig) {
        timeSignature = nextTimeSig;
      }

      // If the measure has scrolled past the anchor, adopt any mid-measure clef change it ended in.
      if (ml.x + ml.width <= anchorLogicalX && ml.measure.closingClef) {
        clef = ml.measure.closingClef;
      }
    }

    return {
      clef,
      keySignature: clef === Clef.Percussion || clef === Clef.Tab ? undefined : keySignature,
      timeSignature,
    };
  });
}

function estimateBraceReserve(score: Score, systemLayout: StaffSystemLayout, ls: number): number {
  const staffLayouts = systemLayout.staffLayouts;
  if (staffLayouts.length < 2) return 0.8 * ls;

  // Multi-staff systems draw at least a system barline plus any part brace/bracket and staff groups.
  const visibleParts = new Set(staffLayouts.map((sl) => sl.partIndex));
  const partStaffCounts = new Map<number, number>();

  for (const sl of staffLayouts) {
    partStaffCounts.set(sl.partIndex, (partStaffCounts.get(sl.partIndex) ?? 0) + 1);
  }

  const hasMultiStaffPart = [...partStaffCounts.values()].some((count) => count >= 2);

  const partIdToIndex = new Map(score.parts.map((part, index) => [part.id, index]));
  const activeGroups = (score.staffGroups ?? [])
    .map((g) =>
      g.partIds
        .map((id) => partIdToIndex.get(id))
        .filter((i): i is number => i !== undefined && visibleParts.has(i)),
    )
    .filter((indices) => indices.length >= 2);

  let maxGroupDepth = 0;

  for (const g of activeGroups) {
    const gSet = new Set(g);
    const depth =
      1 +
      activeGroups.filter(
        (other) => other !== g && other.length > g.length && g.every((i) => other.includes(i)),
      ).length;
    if (depth > maxGroupDepth) maxGroupDepth = depth;
    void gSet;
  }

  let reserve = 0.6 * ls;

  if (maxGroupDepth > 0) {
    reserve += maxGroupDepth * 1.55 * ls;
  }
  if (hasMultiStaffPart) {
    reserve += 1.75 * ls;
  }
  return Math.max(1.2 * ls, reserve);
}

function serializeKeySignature(ks?: KeySignature): string {
  if (!ks) return '';
  if (ks.accidentals) {
    return `acc:${ks.accidentals.map((a) => `${a.step}:${a.alter}:${a.accidental ?? ''}`).join(',')}`;
  }
  return String(ks.fifths);
}

function serializeTimeSignature(ts?: TimeSignature): string {
  if (!ts || ts.hidden) return '';
  const groups = ts.beatGroups?.join('+') ?? '';
  const alt = ts.alternating ? `|${ts.alternating.beats}/${ts.alternating.beatType}` : '';
  return `${ts.beats}/${ts.beatType}:${ts.symbol ?? ''}:${groups}${alt}`;
}

/**
 * Compute layout geometry and aligned PreMeasureLayouts for the Strip-view sticky left header.
 */
export function computeStripStickyMetrics(
  score: Score,
  systemLayout: StaffSystemLayout,
  config: LayoutConfig,
  anchorLogicalX: number,
): StripStickyMetrics | null {
  const staffLayouts = systemLayout.staffLayouts;
  if (staffLayouts.length === 0) return null;

  const ls = config.staffLineSpacing;
  const staffStates = computeStripStickyStaffStates(score, systemLayout, anchorLogicalX);

  const visiblePartIndices = new Set<number>();
  for (const sl of staffLayouts) visiblePartIndices.add(sl.partIndex);

  let namedPartCount = 0;

  for (const pIdx of visiblePartIndices) {
    const part = score.parts[pIdx];
    if (part && part.nameVisible !== false) namedPartCount++;
  }

  const showPartNames =
    !config.hideStripStickyPartNames && partNamesVisible(namedPartCount, config);

  const partLabels = new Map<number, string>();
  let maxPartLabelWidth = 0;

  if (showPartNames) {
    const labelFont = getFontString(partNameStyle(config), config.musicFont);

    for (const pIdx of visiblePartIndices) {
      const part = score.parts[pIdx];
      if (!part || part.nameVisible === false) continue;
      const shortName = (part.abbreviation || part.name.substring(0, 3)).trim();
      if (!shortName) continue;
      partLabels.set(pIdx, shortName);
      const w = measureText(shortName, labelFont);
      if (w > maxPartLabelWidth) maxPartLabelWidth = w;
    }
  }

  const braceReserve = estimateBraceReserve(score, systemLayout, ls);
  const leftPad = 1.0 * ls;
  const nameToBraceGap = 0.7 * ls;

  const hasVisibleLabels = showPartNames && maxPartLabelWidth > 0;
  const systemStartX = hasVisibleLabels
    ? leftPad + maxPartLabelWidth + nameToBraceGap + braceReserve
    : leftPad + braceReserve;
  const nameRightX = systemStartX - braceReserve - nameToBraceGap;

  // Build per-staff PreMeasures and align clef / key / time signature columns across staves.
  let maxClefWidth = 0;
  let maxKeySigWidth = 0;
  let maxTimeSigWidth = 0;

  const preMeasures = staffStates.map((state) => {
    const pm = new PreMeasure(state.clef, state.keySignature, state.timeSignature);

    if (pm.clef) {
      const cw = getClefWidth(pm.clef, config);
      if (cw > maxClefWidth) maxClefWidth = cw;
    }
    if (pm.keySignature && keySignatureAccidentalCount(pm.keySignature) !== 0) {
      const kw = getKeySignatureWidth(pm.keySignature, config);
      if (kw > maxKeySigWidth) maxKeySigWidth = kw;
    }
    if (pm.timeSignature && !pm.timeSignature.hidden) {
      const isSymbol = isSymbolicTimeSignature(pm.timeSignature);
      const drawnW = timeSignatureDrawnWidth(pm.timeSignature, ls);
      const tw = Math.max((isSymbol ? 2.5 : 3.5) * ls, drawnW);
      if (tw > maxTimeSigWidth) maxTimeSigWidth = tw;
    }
    return pm;
  });

  let maxPreMeasureWidth = 0;
  const preMeasureLayouts = preMeasures.map((pm) => {
    const pml = calculatePreMeasureLayout(
      pm,
      systemStartX,
      config,
      maxClefWidth,
      maxKeySigWidth,
      maxTimeSigWidth,
    );
    if (pml.width > maxPreMeasureWidth) maxPreMeasureWidth = pml.width;
    return pml;
  });

  const width = Math.ceil(systemStartX + maxPreMeasureWidth);

  const stateParts = staffStates.map(
    (s) =>
      `${s.clef}|${serializeKeySignature(s.keySignature)}|${serializeTimeSignature(s.timeSignature)}`,
  );
  const labelKey = hasVisibleLabels
    ? [...partLabels.entries()].map(([k, v]) => `${k}:${v}`).join(',')
    : '';
  const stateKey = `${width}|${Math.round(systemStartX)}|${labelKey}|${stateParts.join(';')}`;

  return {
    showPartNames: hasVisibleLabels,
    partLabels,
    nameRightX,
    systemStartX,
    width,
    preMeasureLayouts,
    stateKey,
  };
}
