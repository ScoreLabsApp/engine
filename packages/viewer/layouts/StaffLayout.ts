import {
  DIVISI_VOICE_OFFSET,
  Measure,
  OSSIA_VOICE_OFFSET,
  Score as ScoreModel,
  Staff,
} from '../models';
import type { Score } from '../models';
import { Clef, KeySignature, TimeSignature } from '../models/types';
import { LayoutConfig, scaleLayoutConfig } from './LayoutConfig';
import { courtesyContextAt, getClefWidth, midSystemClefOffsets } from './LayoutUtils';
import { MeasureLayout, MeasureSpacingData, calculateMeasureLayout } from './MeasureLayout';
import { PreMeasureLayout } from './PreMeasureLayout';

/**
 * Layout information for a staff.
 */
export interface StaffLayout {
  staff: Staff;
  /**
   * The staff unit this staff is drawn at.
   *
   * The score's own `staffLineSpacing` for almost every staff, and a fraction of it for one
   * engraved smaller — a cue staff, an ossia. Everything inside the staff is measured from
   * this rather than from the config, which is what lets one system hold staves of two sizes.
   */
  staffLineSpacing: number;
  x: number;
  y: number; // Y position of middle line
  width: number;
  height: number; // Distance from top line to bottom line
  preMeasureLayout: PreMeasureLayout;
  measureLayouts: MeasureLayout[];
  partIndex: number;
  staffIndex: number;
  visibleIndex: number;
  lyricsYOffset: number;
}

/**
 * Calculate staff layout
 */
export function calculateStaffLayout(
  staff: Staff,
  partIndex: number,
  staffIndex: number,
  visibleIndex: number,
  x: number,
  y: number,
  width: number,
  measureStartIndex: number,
  measuresPerLine: number,
  keySignature: KeySignature,
  timeSignature: TimeSignature,
  currentClef: Clef,
  config: LayoutConfig,
  measureNumberStartIndex: number = 1,
  preMeasureLayout: PreMeasureLayout,
  measureWidths?: number[],
  lyricsYOffset: number = 6.5,
  spacingDatas?: MeasureSpacingData[],
  courtesyClef?: Clef,
  courtesyKey?: KeySignature,
  courtesyTime?: TimeSignature,
  score?: Score,
): StaffLayout {
  // A staff engraved smaller than the score works from a layout scaled to its own size; every
  // measurement below then follows without knowing anything about it.
  const staffConfig = scaleLayoutConfig(config, staff.sizeScale ?? 1);
  const { staffLineSpacing } = staffConfig;
  // Staff height = spaces between lines (lineCount-1)
  const height = staffLineSpacing * (staff.lineCount - 1);

  // Calculate measure layouts
  const measureLayouts: MeasureLayout[] = [];

  const measuresToRender = staff.measures.slice(
    measureStartIndex,
    measureStartIndex + measuresPerLine,
  );

  // If widths are provided, use them; otherwise distribute equally
  const widths =
    measureWidths && measureWidths.length >= measuresToRender.length
      ? measureWidths
      : Array(measuresToRender.length).fill(width / measuresPerLine);

  // Check if first measure overrides the system clef
  const firstMeasureHasClef = measuresToRender[0]?.clef;
  const startClef = firstMeasureHasClef || currentClef;
  let runningClef = startClef;
  // Polymeter: a staff that has stated its own meter reads from that; one that has not follows
  // the score's, which is every staff of every ordinary score.
  let currentT = ScoreModel.staffTimeSignatureAt(staff, measureStartIndex) ?? timeSignature;
  let staffIncomingKey = keySignature;

  if (measureStartIndex > 0) {
    for (let m = measureStartIndex - 1; m >= 0; m--) {
      if (staff.measures[m]?.keySignature) {
        staffIncomingKey = staff.measures[m].keySignature!;
        break;
      }
    }
  } else if (measuresToRender[0]?.keySignature) {
    staffIncomingKey = measuresToRender[0].keySignature;
  }

  let runningKey = staffIncomingKey;
  let nextMeasureNumber = measureNumberStartIndex;
  let currentX = x;

  // Behind Bars p. 9: A mid-system preparatory clef is drawn before the barline, shifting the
  // barline right by clefShift on all staves joined with it. Compute the joined staves once per
  // staff (not once per measure).
  const joinedStaves: Staff[] = (() => {
    if (!score) return [staff];
    if (config.connectBarlines) {
      const all: Staff[] = [];

      for (let pIdx = 0; pIdx < score.parts.length; pIdx++) {
        const staves = score.parts[pIdx].staves;
        for (let sIdx = 0; sIdx < staves.length; sIdx++) all.push(staves[sIdx]);
      }
      return all;
    }

    const joinedPartIndices = new Set<number>([partIndex]);

    if (score.staffGroups) {
      const currentPartId = score.parts[partIndex]?.id;

      if (currentPartId) {
        for (const sg of score.staffGroups) {
          if (sg.barlinesThrough && sg.partIds && sg.partIds.includes(currentPartId)) {
            const partIdSet = new Set(sg.partIds);

            for (let pIdx = 0; pIdx < score.parts.length; pIdx++) {
              if (partIdSet.has(score.parts[pIdx].id)) joinedPartIndices.add(pIdx);
            }
          }
        }
      }
    }

    const list: Staff[] = [];

    for (const pIdx of joinedPartIndices) {
      const staves = score.parts[pIdx]?.staves;
      if (staves) for (let sIdx = 0; sIdx < staves.length; sIdx++) list.push(staves[sIdx]);
    }
    return list;
  })();

  const maxClefBarlineShiftAt = (barIdx: number): number => {
    let maxShift = 0;

    for (let sIdx = 0; sIdx < joinedStaves.length; sIdx++) {
      const c = joinedStaves[sIdx].measures[barIdx]?.clef;

      if (c) {
        const shift = midSystemClefOffsets(c, staffConfig).barlineX;
        if (shift > maxShift) maxShift = shift;
      }
    }
    return maxShift;
  };

  for (let i = 0; i < measuresToRender.length; i++) {
    const measure = measuresToRender[i];
    const ownTimeSignature = measure.timeSignature;

    if (ownTimeSignature) {
      currentT = ownTimeSignature;
    } else if (
      score?.measureMetadata[measureStartIndex + i]?.timeSignature &&
      !ScoreModel.staffTimeSignatureAt(staff, measureStartIndex + i)
    ) {
      currentT = score.measureMetadata[measureStartIndex + i]!.timeSignature!;
    }

    const measureWidth = widths[i];

    if (measureWidth === 0) {
      continue;
    }

    if (
      (score?.measureMetadata[measureStartIndex + i]?.movementNumber ||
        score?.measureMetadata[measureStartIndex + i]?.movementTitle) &&
      measureStartIndex + i > 0
    ) {
      nextMeasureNumber = score.measureMetadata[measureStartIndex + i]?.isPickup ? 0 : 1;
    }

    // If first measure has a clef change that acts as the system clef,
    // mask it from the measure layout to avoid duplicate rendering/spacing
    const measureForLayout = i === 0 && firstMeasureHasClef ? measure.withClef(undefined) : measure;

    const currentMvt = score?.getMovementAt(measureStartIndex + i);
    const isMovementStart =
      (currentMvt !== undefined && currentMvt.startMeasureIndex === measureStartIndex + i) ||
      Boolean(
        score?.measureMetadata[measureStartIndex + i]?.movementNumber ||
        score?.measureMetadata[measureStartIndex + i]?.movementTitle,
      );

    const mIdx = measureStartIndex + i;
    const nextMIdx = mIdx + 1;
    const nextRepeats = score?.measureMetadata[nextMIdx]?.repeats;
    const hasNextStart = nextRepeats ? nextRepeats.some((r) => r.type === 'start') : false;
    const closingClefShift =
      !hasNextStart && i < measuresToRender.length - 1 ? maxClefBarlineShiftAt(nextMIdx) : 0;
    const currRepeats = score?.measureMetadata[mIdx]?.repeats;
    const hasCurrentStart = currRepeats ? currRepeats.some((r) => r.type === 'start') : false;
    const openingClefShift = i > 0 && !hasCurrentStart ? maxClefBarlineShiftAt(mIdx) : 0;

    const measureLayout = calculateMeasureLayout(
      measureForLayout,
      measureStartIndex + i,
      nextMeasureNumber,
      currentX,
      measureWidth,
      y, // y is the middle line
      runningClef,
      currentT,
      staffConfig,
      staff.lineCount,
      i === 0, // isSystemStart
      runningKey, // currentKeySignature
      spacingDatas ? spacingDatas[i] : undefined, // Pass spacing data
      i === 0, // excludeSignatures
      i === measuresToRender.length - 1 ? courtesyClef : undefined,
      i === measuresToRender.length - 1 ? courtesyKey : undefined,
      i === measuresToRender.length - 1 ? courtesyTime : undefined,
      score?.measureMetadata[measureStartIndex + i],
      courtesyContextAt(
        staff.measures,
        measureStartIndex + i,
        score?.keySignature,
        staffConfig,
        isMovementStart,
      ),
      openingClefShift,
      closingClefShift,
    );

    if (measure.ossiaVoices && measure.ossiaVoices.length > 0) {
      const prevHasOssia = Boolean(measuresToRender[i - 1]?.ossiaVoices?.length);
      const ossiaConfig = scaleLayoutConfig(staffConfig, 0.75);
      const ossiaLs = ossiaConfig.staffLineSpacing;
      const ossiaY = y - staffLineSpacing * 6.5;
      const clefReserve = !prevHasOssia
        ? getClefWidth(measure.clef ?? runningClef, ossiaConfig) + ossiaLs * 0.8
        : 0;
      const ossiaMeasure = new Measure(measure.ossiaVoices, measure.keySignature, measure.clef);
      const ossiaML = calculateMeasureLayout(
        ossiaMeasure,
        measureStartIndex + i,
        nextMeasureNumber,
        currentX + clefReserve,
        Math.max(ossiaLs * 4, measureWidth - clefReserve),
        ossiaY,
        measure.clef ?? runningClef,
        currentT,
        ossiaConfig,
        5,
        false,
        runningKey,
        undefined,
        true,
      );

      for (const nl of ossiaML.noteLayouts) {
        nl.voiceIndex = (nl.voiceIndex ?? 0) + OSSIA_VOICE_OFFSET;
      }
      measureLayout.ossiaMeasureLayout = ossiaML;
    }

    if (measure.divisiVoices && measure.divisiVoices.length > 0) {
      const prevHasDivisi = Boolean(measuresToRender[i - 1]?.divisiVoices?.length);
      const divisiY = y + staffLineSpacing * 7.5;
      const clefReserve = !prevHasDivisi
        ? getClefWidth(measure.clef ?? runningClef, staffConfig) * 0.8 + staffLineSpacing * 0.8
        : 0;
      const divisiMeasure = new Measure(measure.divisiVoices, measure.keySignature, measure.clef);
      const divisiML = calculateMeasureLayout(
        divisiMeasure,
        measureStartIndex + i,
        nextMeasureNumber,
        currentX + clefReserve,
        Math.max(staffLineSpacing * 4, measureWidth - clefReserve),
        divisiY,
        measure.clef ?? runningClef,
        currentT,
        staffConfig,
        5,
        false,
        runningKey,
        undefined,
        true,
      );

      for (const nl of divisiML.noteLayouts) {
        nl.voiceIndex = (nl.voiceIndex ?? 0) + DIVISI_VOICE_OFFSET;
      }
      measureLayout.divisiMeasureLayout = divisiML;
    }

    // The clef the bar ends in — its own, or the last change between its notes — is the one
    // the next bar is read in.
    const closing = measure.closingClef;

    if (closing) {
      runningClef = closing;
    }

    // Tracked across the system so a *second* key change within one system cancels the key
    // that was actually in force, not the one the system opened in.
    if (measure.keySignature) {
      runningKey = measure.keySignature;
    }

    if (!score?.measureMetadata[measureStartIndex + i]?.isPickup) {
      nextMeasureNumber++;
    }

    measureLayouts.push(measureLayout);
    currentX += measureWidth;
  }

  return {
    staff,
    staffLineSpacing,
    x,
    y,
    width,
    height,
    preMeasureLayout,
    measureLayouts,
    partIndex,
    staffIndex,
    visibleIndex,
    lyricsYOffset,
  };
}
