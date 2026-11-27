import { getAllMeasureNoteLayouts } from '../../layouts/MeasureLayout';
import type { ScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { NoteSelection } from '../hooks/types';
import { isMeasureLevelSelection, sortSelection } from './measureClipboard';

export interface SelectionHandlePoint {
  x: number;
  topY: number;
  bottomY: number;
}

export interface SelectionEndpoints {
  isMeasureMode: boolean;
  start?: SelectionHandlePoint;
  end?: SelectionHandlePoint;
  firstSel: NoteSelection;
  lastSel: NoteSelection;
}

/**
 * Computes the layout-space coordinates of the left (`start`) and right (`end`) selection
 * range handles drawn on `pageIndex`. A multi-page selection shows whichever end sits on
 * the current page.
 */
export function computeSelectionEndpoints(
  score: Score,
  layout: ScoreLayout | null | undefined,
  pageIndex: number,
  selection: NoteSelection[],
  isFullMeasureSelection: boolean,
  staffLineSpacing = 10,
): SelectionEndpoints | null {
  if (!layout || selection.length === 0) return null;
  const page = layout.pages[pageIndex];
  if (!page) return null;

  const sorted = sortSelection(selection);
  const firstSel = sorted[0];
  const lastSel = sorted[sorted.length - 1];
  const measureMode = isMeasureLevelSelection(score, selection, isFullMeasureSelection);

  if (measureMode) {
    const minM = Math.min(...selection.map((s) => s.measureIndex));
    const maxM = Math.max(...selection.map((s) => s.measureIndex));

    const locateMeasureBox = (measureIdx: number): SelectionHandlePoint | undefined => {
      for (const system of page.systemLayouts) {
        const topStaff = system.staffLayouts[0];
        const ml = topStaff?.measureLayouts.find((m) => m.measureIndex === measureIdx);
        if (!ml) continue;

        if (isFullMeasureSelection) {
          return {
            x: ml.x,
            topY: system.y,
            bottomY: system.y + system.height,
          };
        }

        const matchingStaves = system.staffLayouts.filter((st) =>
          selection.some(
            (s) =>
              s.measureIndex === measureIdx &&
              s.partIndex === st.partIndex &&
              s.staffIndex === st.staffIndex,
          ),
        );
        const stavesToBound = matchingStaves.length > 0 ? matchingStaves : [topStaff];
        const pad = staffLineSpacing * 1.6;
        const topY = Math.min(...stavesToBound.map((st) => st.y - st.height / 2 - pad));
        const bottomY = Math.max(...stavesToBound.map((st) => st.y + st.height / 2 + pad));
        return { x: ml.x, topY, bottomY };
      }
      return undefined;
    };

    const startMeasure = locateMeasureBox(minM);
    let endMeasure: SelectionHandlePoint | undefined;

    for (const system of page.systemLayouts) {
      const topStaff = system.staffLayouts[0];
      const ml = topStaff?.measureLayouts.find((m) => m.measureIndex === maxM);

      if (ml) {
        const base = locateMeasureBox(maxM);

        if (base) {
          endMeasure = {
            x: ml.x + ml.width,
            topY: base.topY,
            bottomY: base.bottomY,
          };
        }
        break;
      }
    }

    if (!startMeasure && !endMeasure) return null;

    return {
      isMeasureMode: true,
      start: startMeasure,
      end: endMeasure,
      firstSel,
      lastSel,
    };
  }

  const locateNotePoint = (
    sel: NoteSelection,
    side: 'start' | 'end',
  ): SelectionHandlePoint | undefined => {
    for (const system of page.systemLayouts) {
      const staff = system.staffLayouts.find(
        (st) =>
          st.partIndex === sel.partIndex &&
          st.staffIndex === sel.staffIndex &&
          st.measureLayouts.some((m) => m.measureIndex === sel.measureIndex),
      );
      const measure = staff?.measureLayouts.find((m) => m.measureIndex === sel.measureIndex);
      if (!staff || !measure) continue;

      const nl = getAllMeasureNoteLayouts(measure).find(
        (n) => n.noteIndex === sel.noteIndex && (n.voiceIndex || 0) === (sel.voiceIndex || 0),
      );
      const baseX = nl ? nl.x : measure.x + measure.width / 2;
      const offsetX = (side === 'start' ? -1 : 1) * staffLineSpacing * 0.95;
      const pad = staffLineSpacing * 1.1;
      return {
        x: Math.max(measure.x, Math.min(measure.x + measure.width, baseX + offsetX)),
        topY: staff.y - staff.height / 2 - pad,
        bottomY: staff.y + staff.height / 2 + pad,
      };
    }
    return undefined;
  };

  const start = locateNotePoint(firstSel, 'start');
  const end = locateNotePoint(lastSel, 'end');
  if (!start && !end) return null;

  return {
    isMeasureMode: false,
    start,
    end,
    firstSel,
    lastSel,
  };
}

/** Finds the measure index on `pageIndex` closest to `(x, y)` in layout units. */
export function findNearestMeasureOnPage(
  layout: ScoreLayout,
  pageIndex: number,
  x: number,
  y: number,
): number | null {
  const page = layout.pages[pageIndex];
  if (!page || page.systemLayouts.length === 0) return null;

  let bestSystem = page.systemLayouts[0];
  let bestSysDist = Infinity;

  for (const sys of page.systemLayouts) {
    const sysMid = sys.y + sys.height / 2;
    const dist =
      y >= sys.y && y <= sys.y + sys.height
        ? 0
        : Math.min(Math.abs(y - sys.y), Math.abs(y - (sys.y + sys.height)), Math.abs(y - sysMid));

    if (dist < bestSysDist) {
      bestSysDist = dist;
      bestSystem = sys;
    }
  }

  const topStaff = bestSystem.staffLayouts[0];
  if (!topStaff || topStaff.measureLayouts.length === 0) return null;

  let bestMeasure = topStaff.measureLayouts[0].measureIndex;
  let bestXDist = Infinity;

  for (const ml of topStaff.measureLayouts) {
    const dist =
      x >= ml.x && x <= ml.x + ml.width
        ? 0
        : Math.min(Math.abs(x - ml.x), Math.abs(x - (ml.x + ml.width)));

    if (dist < bestXDist) {
      bestXDist = dist;
      bestMeasure = ml.measureIndex;
    }
  }

  return bestMeasure;
}

/** Finds the note/rest slot on `pageIndex` closest to `(x, y)` in layout units. */
export function findNearestNoteSlotOnPage(
  layout: ScoreLayout,
  pageIndex: number,
  x: number,
  y: number,
  preferredVoice = 0,
): NoteSelection | null {
  const page = layout.pages[pageIndex];
  if (!page) return null;

  let bestStaff: {
    partIndex: number;
    staffIndex: number;
    staff: (typeof page.systemLayouts)[0]['staffLayouts'][0];
  } | null = null;
  let bestStaffDist = Infinity;

  for (const sys of page.systemLayouts) {
    for (const st of sys.staffLayouts) {
      const dist = Math.abs(y - st.y);

      if (dist < bestStaffDist) {
        bestStaffDist = dist;
        bestStaff = { partIndex: st.partIndex, staffIndex: st.staffIndex, staff: st };
      }
    }
  }

  if (!bestStaff) return null;

  let bestSel: NoteSelection | null = null;
  let bestXDist = Infinity;

  for (const ml of bestStaff.staff.measureLayouts) {
    const notes = getAllMeasureNoteLayouts(ml);

    if (notes.length === 0) {
      const midDist = Math.abs(x - (ml.x + ml.width / 2));

      if (midDist < bestXDist) {
        bestXDist = midDist;
        bestSel = {
          partIndex: bestStaff.partIndex,
          staffIndex: bestStaff.staffIndex,
          measureIndex: ml.measureIndex,
          noteIndex: 0,
          voiceIndex: preferredVoice,
        };
      }
      continue;
    }

    for (const nl of notes) {
      const vBias = (nl.voiceIndex || 0) === preferredVoice ? 0 : 4;
      const dist = Math.abs(x - nl.x) + vBias;

      if (dist < bestXDist) {
        bestXDist = dist;
        bestSel = {
          partIndex: bestStaff.partIndex,
          staffIndex: bestStaff.staffIndex,
          measureIndex: ml.measureIndex,
          noteIndex: nl.noteIndex,
          voiceIndex: nl.voiceIndex || 0,
        };
      }
    }
  }

  return bestSel;
}
