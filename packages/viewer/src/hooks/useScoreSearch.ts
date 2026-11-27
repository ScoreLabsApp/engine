import {
  DIVISI_VOICE_OFFSET,
  OSSIA_VOICE_OFFSET,
  keySignatureAccidentalCount,
} from '@scorelabs/core';

import { LayoutConfig } from '../../layouts/LayoutConfig';
import {
  getFontString,
  getKeySignatureWidth,
  measureText,
  namesOnLaterSystems,
  partNameStyle,
  partNamesVisible,
} from '../../layouts/LayoutUtils';
import { MeasureLayout, getAllMeasureNoteLayouts } from '../../layouts/MeasureLayout';
import { ScoreLayout } from '../../layouts/ScoreLayout';
import { StaffLayout } from '../../layouts/StaffLayout';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Clef } from '../../models/types';
import { Point, Quadtree } from '../utils/Quadtree';
import { MusicalLocation, NoteSelection } from './types';

export interface InstrumentNameHit {
  partIndex: number;
  staffIndex: number;
  staffLayouts: StaffLayout[];
}

interface SpatialNote extends Point, NoteSelection {}

interface SearchProps {
  score: Score;
  layout: ScoreLayout | null;
  currentPage: number;
  layoutConfig: LayoutConfig;
  noteSpatialIndex?: Quadtree<SpatialNote> | null;
  getPageSpatialIndex?: (pageIndex: number) => Quadtree<SpatialNote> | null;
}

export interface ScoreSearch {
  findNoteAt: (
    x: number,
    y: number,
    pageIndex?: number,
    hitRadius?: number,
  ) => NoteSelection | null;
  findNotesInRect: (
    rect: { x: number; y: number; w: number; h: number },
    pageIndex?: number,
  ) => NoteSelection[];
  findRoadmapDirectionAt: (x: number, y: number, pageIndex?: number) => RoadmapItemBounds | null;
  findStaffHit: (
    x: number,
    y: number,
    pageIndex?: number,
    preferredVoiceOffset?: number,
  ) => {
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    pitch: Pitch;
    voiceOffset?: number;
  } | null;
  findChordAt: (x: number, y: number, pageIndex?: number) => NoteSelection | null;
  findClefAt: (
    x: number,
    y: number,
    pageIndex?: number,
  ) => { partIndex: number; staffIndex: number; measureIndex: number } | null;
  findKeySignatureAt: (
    x: number,
    y: number,
    pageIndex?: number,
  ) => { partIndex: number; staffIndex: number; measureIndex: number } | null;
  findTimeSignatureAt: (
    x: number,
    y: number,
    pageIndex?: number,
  ) => { partIndex: number; staffIndex: number; measureIndex: number } | null;
  findInstrumentNameAt: (x: number, y: number, pageIndex?: number) => InstrumentNameHit | null;
  findMeasureHeaderAt: (
    x: number,
    y: number,
    pageIndex?: number,
  ) => { measureIndex: number; partIndex: number; staffIndex: number } | null;
  findInsertionPointAt: (
    x: number,
    y: number,
    pageIndex?: number,
  ) => {
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    noteIndex: number;
    x: number;
    y: number;
    height: number;
  } | null;
}

export function useScoreSearch(props: SearchProps): ScoreSearch {
  const { score, layout, currentPage, layoutConfig, noteSpatialIndex, getPageSpatialIndex } = props;

  const findNoteAt = (
    x: number,
    y: number,
    pageIndex?: number,
    hitRadius = 15,
  ): NoteSelection | null => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return null;
    const HIT_RADIUS = hitRadius; // Native resolution radius

    const spatialIndex = getPageSpatialIndex
      ? getPageSpatialIndex(pIdx)
      : pIdx === currentPage
        ? noteSpatialIndex
        : null;

    if (spatialIndex) {
      const candidates = spatialIndex.retrieveRect({
        x: x - HIT_RADIUS,
        y: y - HIT_RADIUS,
        w: HIT_RADIUS * 2,
        h: HIT_RADIUS * 2,
      });

      for (const p of candidates) {
        const dx = p.x - x;
        const dy = p.y - y;

        if (dx * dx + dy * dy < HIT_RADIUS * HIT_RADIUS) {
          // Retrieve actual NoteLayout to find closest notehead
          const page = layout.pages[pIdx];
          const system = page.systemLayouts.find((sys) =>
            sys.staffLayouts.some(
              (st) => st.partIndex === p.partIndex && st.staffIndex === p.staffIndex,
            ),
          );
          const staff = system?.staffLayouts.find(
            (st) => st.partIndex === p.partIndex && st.staffIndex === p.staffIndex,
          );
          const measure = staff?.measureLayouts.find((m) => m.measureIndex === p.measureIndex);
          const nl = measure
            ? getAllMeasureNoteLayouts(measure).find(
                (n) => n.noteIndex === p.noteIndex && n.voiceIndex === p.voiceIndex,
              )
            : undefined;

          let pitchIndex: number | undefined;

          if (nl && nl.noteheadLayouts && nl.noteheadLayouts.length > 1) {
            let closestNhIndex = -1;
            let minDistanceSq = Infinity;
            nl.noteheadLayouts.forEach((nh, index) => {
              const ndx = nh.x - x;
              const ndy = nh.y - y;
              const distSq = ndx * ndx + ndy * ndy;

              if (distSq < minDistanceSq) {
                minDistanceSq = distSq;
                closestNhIndex = index;
              }
            });
            if (closestNhIndex !== -1) {
              const clickedNh = nl.noteheadLayouts[closestNhIndex];
              const idx = nl.noteSet.notes.indexOf(clickedNh.note);

              if (idx !== -1) {
                pitchIndex = idx;
              }
            }
          }

          return {
            partIndex: p.partIndex,
            staffIndex: p.staffIndex,
            measureIndex: p.measureIndex,
            noteIndex: p.noteIndex,
            voiceIndex: p.voiceIndex,
            pitchIndex,
          };
        }
      }
    }

    // Fallback: Scan layout directly (including individual chord notehead positions)
    const page = layout.pages[pIdx];

    for (const system of page.systemLayouts) {
      for (const staff of system.staffLayouts) {
        for (const measure of staff.measureLayouts) {
          for (const nl of getAllMeasureNoteLayouts(measure)) {
            const dx = nl.x - x;
            const dy = nl.y - y;
            let hitCenter = dx * dx + dy * dy < HIT_RADIUS * HIT_RADIUS;
            let closestNhIndex = -1;
            let minDistanceSq = Infinity;

            if (nl.noteheadLayouts && nl.noteheadLayouts.length > 0) {
              nl.noteheadLayouts.forEach((nh, index) => {
                const ndx = nh.x - x;
                const ndy = nh.y - y;
                const distSq = ndx * ndx + ndy * ndy;

                if (distSq < minDistanceSq) {
                  minDistanceSq = distSq;
                  closestNhIndex = index;
                }
              });
              if (minDistanceSq < HIT_RADIUS * HIT_RADIUS) {
                hitCenter = true;
              }
            }

            if (hitCenter) {
              let pitchIndex: number | undefined;

              if (nl.noteheadLayouts && nl.noteheadLayouts.length > 1 && closestNhIndex !== -1) {
                const clickedNh = nl.noteheadLayouts[closestNhIndex];
                const idx = nl.noteSet.notes.indexOf(clickedNh.note);

                if (idx !== -1) {
                  pitchIndex = idx;
                }
              }

              return {
                partIndex: staff.partIndex,
                staffIndex: staff.staffIndex,
                measureIndex: measure.measureIndex,
                noteIndex: nl.noteIndex,
                voiceIndex: nl.voiceIndex,
                pitchIndex,
              };
            }
          }
        }
      }
    }
    return null;
  };

  const findNotesInRect = (
    rect: { x: number; y: number; w: number; h: number },
    pageIndex?: number,
  ): NoteSelection[] => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return [];
    const rx = Math.min(rect.x, rect.x + rect.w);
    const ry = Math.min(rect.y, rect.y + rect.h);
    const rw = Math.abs(rect.w);
    const rh = Math.abs(rect.h);
    const spatialIndex = getPageSpatialIndex
      ? getPageSpatialIndex(pIdx)
      : pIdx === currentPage
        ? noteSpatialIndex
        : null;

    if (spatialIndex) {
      const candidates = spatialIndex.retrieveRect({ x: rx, y: ry, w: rw, h: rh });
      return candidates.map((p) => ({
        partIndex: p.partIndex,
        staffIndex: p.staffIndex,
        measureIndex: p.measureIndex,
        noteIndex: p.noteIndex,
        voiceIndex: p.voiceIndex,
      }));
    } else {
      const page = layout.pages[pIdx];
      const results: NoteSelection[] = [];

      for (const system of page.systemLayouts) {
        for (const staff of system.staffLayouts) {
          for (const measure of staff.measureLayouts) {
            for (const nl of getAllMeasureNoteLayouts(measure)) {
              if (nl.x >= rx && nl.x <= rx + rw && nl.y >= ry && nl.y <= ry + rh) {
                results.push({
                  partIndex: staff.partIndex,
                  staffIndex: staff.staffIndex,
                  measureIndex: measure.measureIndex,
                  noteIndex: nl.noteIndex,
                  voiceIndex: nl.voiceIndex,
                });
              }
            }
          }
        }
      }
      return results;
    }
  };

  const findStaffHit = (
    x: number,
    y: number,
    pageIndex?: number,
    preferredVoiceOffset?: number,
  ): {
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    pitch: Pitch;
    voiceOffset: number;
  } | null => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return null;
    const page = layout.pages[pIdx];
    const ls = layoutConfig.staffLineSpacing;

    let bestHit: {
      partIndex: number;
      staffIndex: number;
      measureIndex: number;
      pitch: Pitch;
      voiceOffset: number;
      dist: number;
    } | null = null;

    for (const system of page.systemLayouts) {
      for (const staff of system.staffLayouts) {
        for (const measure of staff.measureLayouts) {
          if (x >= measure.x && x <= measure.x + measure.width) {
            const staffLs = staff.staffLineSpacing;
            const candidates: { middleY: number; lineSpacing: number; voiceOffset: number }[] = [
              { middleY: staff.y, lineSpacing: staffLs, voiceOffset: 0 },
            ];

            if (measure.ossiaMeasureLayout) {
              candidates.push({
                middleY: staff.y - staffLs * 6.5,
                lineSpacing: staffLs * 0.75,
                voiceOffset: OSSIA_VOICE_OFFSET,
              });
            }
            if (measure.divisiMeasureLayout) {
              candidates.push({
                middleY: staff.y + staffLs * 7.5,
                lineSpacing: staffLs,
                voiceOffset: DIVISI_VOICE_OFFSET,
              });
            }

            const filteredCandidates =
              preferredVoiceOffset !== undefined &&
              candidates.some((c) => c.voiceOffset === preferredVoiceOffset)
                ? candidates.filter((c) => c.voiceOffset === preferredVoiceOffset)
                : candidates;

            const clef =
              measure.measure.clef || staff.preMeasureLayout.preMeasure.clef || Clef.Treble;

            for (const cand of filteredCandidates) {
              const diffY = y - cand.middleY;
              const dist = Math.abs(diffY);

              if (!bestHit || dist < bestHit.dist) {
                const staffPos = Math.round(-diffY / (cand.lineSpacing / 2));
                const pitch = Pitch.fromStaffPosition(clef, staffPos);

                bestHit = {
                  partIndex: staff.partIndex,
                  staffIndex: staff.staffIndex,
                  measureIndex: measure.measureIndex,
                  pitch,
                  voiceOffset: cand.voiceOffset,
                  dist,
                };
              }
            }
            break;
          }
        }
      }
    }

    if (bestHit && bestHit.dist < ls * 12) {
      const { dist: _dist, ...result } = bestHit;
      return result;
    }
    return null;
  };

  const findChordAt = (x: number, y: number, pageIndex?: number): NoteSelection | null => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return null;
    const page = layout.pages[pIdx];
    const ls = layoutConfig.staffLineSpacing;

    for (const system of page.systemLayouts) {
      if (y < system.y - ls * 12 || y > system.y + system.height) continue;
      for (const staff of system.staffLayouts) {
        for (const measure of staff.measureLayouts) {
          for (const nl of measure.noteLayouts) {
            const firstNote = nl.noteSet.notes[0];

            if (firstNote && firstNote.chord) {
              const staffY = staff.y;
              let chordYOffset = 4.5;

              if (firstNote.fretboardDiagram) {
                chordYOffset += 5;
              }

              const chordY = staffY - ls * chordYOffset;
              const hitRadiusX = ls * 2;
              const hitRadiusY = ls;

              if (Math.abs(x - nl.x) < hitRadiusX && Math.abs(y - chordY) < hitRadiusY) {
                return {
                  partIndex: staff.partIndex,
                  staffIndex: staff.staffIndex,
                  measureIndex: measure.measureIndex,
                  noteIndex: nl.noteIndex,
                  voiceIndex: nl.voiceIndex,
                };
              }
            }
          }
        }
      }
    }
    return null;
  };

  const findClefAt = (x: number, y: number, pageIndex?: number): MusicalLocation | null => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return null;
    const page = layout.pages[pIdx];
    const ls = layoutConfig.staffLineSpacing;
    const clefWidth = layoutConfig.clefWidth || 30;

    for (const system of page.systemLayouts) {
      if (y < system.y - ls * 5 || y > system.y + system.height + ls * 5) continue;
      for (const staff of system.staffLayouts) {
        if (Math.abs(y - staff.y) > ls * 5) continue;

        const pml = staff.preMeasureLayout;
        const startX = staff.x - pml.width;

        // 1. Clef Hit Test
        if (pml.clefX !== undefined) {
          const clefX = startX + pml.clefX; // Wait, pml.clefX is already absolute if I updated StaffSystemLayout

          // Let's check StaffSystemLayout. I set pml.x to 'x'.
          // So pml.clefX is absolute.
          if (x >= pml.clefX - 10 && x <= pml.clefX + (layoutConfig.clefWidth || 30)) {
            const m0 = staff.measureLayouts[0];

            if (m0) {
              return {
                partIndex: staff.partIndex,
                staffIndex: staff.staffIndex,
                measureIndex: m0.measureIndex,
              };
            }
          }
        }

        for (const ml of staff.measureLayouts) {
          if (ml.measure.clef && ml !== staff.measureLayouts[0]) {
            if (Math.abs(x - ml.x) < ls * 2) {
              return {
                partIndex: staff.partIndex,
                staffIndex: staff.staffIndex,
                measureIndex: ml.measureIndex,
              };
            }
          }
        }
      }
    }
    return null;
  };

  const findKeySignatureAt = (x: number, y: number, pageIndex?: number): MusicalLocation | null => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return null;
    const page = layout.pages[pIdx];
    const ls = layoutConfig.staffLineSpacing;
    const clefWidth = layoutConfig.clefWidth || 30;

    for (let sysIdx = 0; sysIdx < page.systemLayouts.length; sysIdx++) {
      const system = page.systemLayouts[sysIdx];
      if (y < system.y - ls * 5 || y > system.y + system.height + ls * 5) continue;
      for (const staff of system.staffLayouts) {
        if (Math.abs(y - staff.y) > ls * 5) continue;

        const pml = staff.preMeasureLayout;

        // System start key signature
        if (pml.keySigX !== undefined) {
          const ksWidth = getKeySignatureWidth(pml.preMeasure.keySignature ?? 0, layoutConfig);

          if (x >= pml.keySigX - 5 && x <= pml.keySigX + ksWidth + 5) {
            const m0 = staff.measureLayouts[0];

            if (m0) {
              return {
                partIndex: staff.partIndex,
                staffIndex: staff.staffIndex,
                measureIndex: m0.measureIndex,
              };
            }
          }
        }

        // Mid-measure key signature
        for (const ml of staff.measureLayouts) {
          if (
            ml.measure.keySignature &&
            ml !== staff.measureLayouts[0] &&
            keySignatureAccidentalCount(ml.measure.keySignature) !== 0
          ) {
            const midX = ml.x + 10;
            const midW = getKeySignatureWidth(ml.measure.keySignature, layoutConfig);

            if (x >= midX - 5 && x <= midX + midW + 5) {
              return {
                partIndex: staff.partIndex,
                staffIndex: staff.staffIndex,
                measureIndex: ml.measureIndex,
              };
            }
          }
        }
      }
    }
    return null;
  };

  const findTimeSignatureAt = (
    x: number,
    y: number,
    pageIndex?: number,
  ): MusicalLocation | null => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return null;
    const page = layout.pages[pIdx];
    const ls = layoutConfig.staffLineSpacing;
    const clefWidth = layoutConfig.clefWidth || 30;

    for (let sysIdx = 0; sysIdx < page.systemLayouts.length; sysIdx++) {
      const system = page.systemLayouts[sysIdx];
      if (y < system.y - ls * 5 || y > system.y + system.height + ls * 5) continue;
      for (const staff of system.staffLayouts) {
        if (Math.abs(y - staff.y) > ls * 5) continue;

        const pml = staff.preMeasureLayout;

        if (pml.timeSigX !== undefined) {
          const tsWidth = ls * 4; // Generous width

          if (x >= pml.timeSigX - 5 && x <= pml.timeSigX + tsWidth) {
            const m0 = staff.measureLayouts[0];

            if (m0) {
              return {
                partIndex: staff.partIndex,
                staffIndex: staff.staffIndex,
                measureIndex: m0.measureIndex,
              };
            }
          }
        }

        // Mid-measure time signature
        for (const ml of staff.measureLayouts) {
          if (
            score.measureMetadata[ml.measureIndex]?.timeSignature &&
            ml !== staff.measureLayouts[0]
          ) {
            // If measure has key sig change, offset by it?
            const ksOffset = ml.measure.keySignature
              ? getKeySignatureWidth(ml.measure.keySignature, layoutConfig)
              : 0;
            const midX = ml.x + ksOffset + ls * 2.0;

            if (Math.abs(x - midX) < ls * 2.5) {
              return {
                partIndex: staff.partIndex,
                staffIndex: staff.staffIndex,
                measureIndex: ml.measureIndex,
              };
            }
          }
        }
      }
    }
    return null;
  };

  const findInsertionPointAt = (
    x: number,
    y: number,
    pageIndex?: number,
  ): {
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    noteIndex: number;
    x: number;
    y: number;
    height: number;
  } | null => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return null;
    const page = layout.pages[pIdx];
    const ls = layoutConfig.staffLineSpacing;

    for (const system of page.systemLayouts) {
      if (y >= system.y - ls * 10 && y <= system.y + system.height + ls * 12) {
        for (const staff of system.staffLayouts) {
          if (Math.abs(y - staff.y) > ls * 12) continue;

          for (const measure of staff.measureLayouts) {
            if (x >= measure.x - 20 && x <= measure.x + measure.width + 20) {
              // Find the horizontal position for the insertion line
              let bestNoteIndex = 0;
              let bestX = measure.x;
              let minDist = Math.abs(x - measure.x);

              const staffLs = staff.staffLineSpacing;
              const isDivisi =
                Boolean(measure.divisiMeasureLayout) &&
                Math.abs(y - (staff.y + staffLs * 7.5)) < Math.abs(y - staff.y);
              const isOssia =
                Boolean(measure.ossiaMeasureLayout) &&
                Math.abs(y - (staff.y - staffLs * 6.5)) < Math.abs(y - staff.y);

              const targetLayout = isDivisi
                ? measure.divisiMeasureLayout!
                : isOssia
                  ? measure.ossiaMeasureLayout!
                  : measure;
              const targetVoice = isDivisi ? DIVISI_VOICE_OFFSET : isOssia ? OSSIA_VOICE_OFFSET : 0;
              const voice0Layouts = targetLayout.noteLayouts.filter(
                (nl) => (nl.voiceIndex || 0) === targetVoice,
              );

              for (let i = 0; i < voice0Layouts.length; i++) {
                const nl = voice0Layouts[i];
                // Distance to before this note
                const dBefore = Math.abs(x - nl.x);

                if (dBefore < minDist) {
                  minDist = dBefore;
                  bestNoteIndex = nl.noteIndex;
                  bestX = nl.x;
                }

                // Distance to after this note (before next or end of measure)
                const nextX =
                  i < voice0Layouts.length - 1 ? voice0Layouts[i + 1].x : measure.x + measure.width;
                const dAfter = Math.abs(x - nextX);

                if (dAfter < minDist) {
                  minDist = dAfter;
                  bestNoteIndex = nl.noteIndex + 1;
                  bestX = nextX;
                }
              }

              return {
                partIndex: staff.partIndex,
                staffIndex: staff.staffIndex,
                measureIndex: measure.measureIndex,
                noteIndex: bestNoteIndex,
                x: bestX,
                y: system.y,
                height: system.height,
              };
            }
          }
        }
      }
    }
    return null;
  };

  const findRoadmapDirectionAt = (
    x: number,
    y: number,
    pageIndex?: number,
  ): RoadmapItemBounds | null => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return null;
    const page = layout.pages[pIdx];
    const hitPadding = 8;

    for (const system of page.systemLayouts) {
      const topStaff = system.staffLayouts[0];
      if (!topStaff) continue;

      for (const measure of topStaff.measureLayouts) {
        const items = getRoadmapItemsForMeasure(measure, topStaff, layoutConfig);

        for (const item of items) {
          if (
            x >= item.x - hitPadding &&
            x <= item.x + item.width + hitPadding &&
            y >= item.y - hitPadding &&
            y <= item.y + item.height + hitPadding
          ) {
            return item;
          }
        }
      }
    }
    return null;
  };

  const findInstrumentNameAt = (
    x: number,
    y: number,
    pageIndex?: number,
  ): InstrumentNameHit | null => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return null;
    if (layoutConfig.scoreType === 'chordChart') return null;

    const page = layout.pages[pIdx];
    const ls = layoutConfig.staffLineSpacing;
    const isAbsoluteFirstSystem = pIdx === 0;

    for (let sysIdx = 0; sysIdx < page.systemLayouts.length; sysIdx++) {
      const systemLayout = page.systemLayouts[sysIdx];
      if (!systemLayout.staffLayouts || systemLayout.staffLayouts.length === 0) continue;

      const isFirstSystemOfScore = isAbsoluteFirstSystem && sysIdx === 0;
      const namedParts = new Set(systemLayout.staffLayouts.map((s) => s.partIndex)).size;
      const showNames =
        partNamesVisible(namedParts, layoutConfig) &&
        (isFirstSystemOfScore || namesOnLaterSystems(namedParts, layoutConfig));

      if (!showNames) continue;

      const firstAny = systemLayout.staffLayouts[0];
      const textRightX = firstAny.x - firstAny.preMeasureLayout.width - 5.5 * ls;

      const style = partNameStyle(layoutConfig);
      const labelFont = getFontString(style, layoutConfig.musicFont);

      const partGroups = new Map<number, StaffLayout[]>();

      for (const sl of systemLayout.staffLayouts) {
        if (!partGroups.has(sl.partIndex)) {
          partGroups.set(sl.partIndex, []);
        }
        partGroups.get(sl.partIndex)!.push(sl);
      }

      for (let pIdxPart = 0; pIdxPart < score.parts.length; pIdxPart++) {
        const partStaffLayouts = partGroups.get(pIdxPart);
        if (!partStaffLayouts || partStaffLayouts.length === 0) continue;

        const part = score.parts[pIdxPart];
        if (part?.nameVisible === false) continue;

        const firstStaff = partStaffLayouts[0];
        const lastStaff = partStaffLayouts[partStaffLayouts.length - 1];
        const centerY = (firstStaff.y + lastStaff.y) / 2;

        const name = isFirstSystemOfScore
          ? part.name
          : part.abbreviation || part.name.substring(0, 3);

        if (!name || !name.trim()) continue;

        const textWidth = measureText(name, labelFont);
        const fontSize = style.fontSize;

        const padX = Math.max(6, ls);
        const padY = Math.max(6, fontSize * 0.5);

        const left = textRightX - textWidth - padX;
        const right = textRightX + padX;
        const top = centerY - fontSize / 2 - padY;
        const bottom = centerY + fontSize / 2 + padY;

        if (x >= left && x <= right && y >= top && y <= bottom) {
          let bestStaffIndex = firstStaff.staffIndex;

          if (partStaffLayouts.length > 1) {
            let minDist = Math.abs(y - firstStaff.y);

            for (const sl of partStaffLayouts) {
              const d = Math.abs(y - sl.y);

              if (d < minDist) {
                minDist = d;
                bestStaffIndex = sl.staffIndex;
              }
            }
          }
          return {
            partIndex: pIdxPart,
            staffIndex: bestStaffIndex,
            staffLayouts: partStaffLayouts,
          };
        }
      }
    }
    return null;
  };

  /**
   * Hits the bar-number / measure-header strip directly above the top staff of any system
   * (`[topStaff.y - 5.8 * ls, topStaff.y - 2.4 * ls]`), so a musician on touch or stylus
   * can select a full measure (or extend a measure range) in one clean tap.
   */
  const findMeasureHeaderAt = (
    x: number,
    y: number,
    pageIndex?: number,
  ): { measureIndex: number; partIndex: number; staffIndex: number } | null => {
    const pIdx = pageIndex ?? currentPage;
    if (!layout || pIdx >= layout.pages.length) return null;
    const page = layout.pages[pIdx];
    if (!page || page.isCoverPage) return null;

    for (const system of page.systemLayouts) {
      const topStaff = system.staffLayouts[0];
      if (!topStaff) continue;
      const ls = topStaff.staffLineSpacing || layoutConfig.staffLineSpacing;
      const topBand = topStaff.y - ls * 5.8;
      const bottomBand = topStaff.y - ls * 2.4;

      if (y < topBand || y > bottomBand) continue;

      for (let i = 0; i < topStaff.measureLayouts.length; i++) {
        const measure = topStaff.measureLayouts[i];
        const leftEdge =
          i === 0
            ? topStaff.x - (topStaff.preMeasureLayout?.width ?? 0) - ls * 0.5
            : measure.x - ls * 0.5;
        const rightEdge = measure.x + measure.width;

        if (x >= leftEdge && x <= rightEdge) {
          return {
            measureIndex: measure.measureIndex,
            partIndex: topStaff.partIndex,
            staffIndex: topStaff.staffIndex,
          };
        }
      }
    }
    return null;
  };

  return {
    findNoteAt,
    findNotesInRect,
    findRoadmapDirectionAt,
    findStaffHit,
    findChordAt,
    findClefAt,
    findKeySignatureAt,
    findTimeSignatureAt,
    findInstrumentNameAt,
    findMeasureHeaderAt,
    findInsertionPointAt,
  };
}

export interface RoadmapItemBounds {
  measureIndex: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function getRoadmapItemsForMeasure(
  measureLayout: MeasureLayout,
  staffLayout: StaffLayout,
  layoutConfig: LayoutConfig,
): RoadmapItemBounds[] {
  const meta = measureLayout.metadata;
  if (!meta?.roadmapDirections || meta.roadmapDirections.length === 0) return [];

  const ls = layoutConfig.staffLineSpacing;
  const elementPadding = ls * 1.5;
  let currentXOffset = 0;

  if (meta.tempo) {
    const text = meta.tempo.text;
    let tempoWidth = ls * 4.5;

    if (text) {
      tempoWidth += text.length * ls * 0.8;
    }
    currentXOffset += tempoWidth;
  }

  if (meta.rehearsalMark) {
    const fontSize = ls * 1.5;
    const padding = ls * 0.4;
    const textWidth = meta.rehearsalMark.length * fontSize * 0.65;
    const boxWidth = Math.max(textWidth + padding * 2, ls * 2);
    currentXOffset += boxWidth + elementPadding;
  }

  const yOffset = layoutConfig.isResolved
    ? layoutConfig.aboveStaffMarkYOffset
    : (layoutConfig.aboveStaffMarkYOffset ?? 6.0) * ls;

  let highestNotationY = staffLayout.y - yOffset;

  for (const nl of measureLayout.noteLayouts) {
    if (nl.stemTopY !== undefined && nl.stemTopY - ls * 1.5 < highestNotationY) {
      highestNotationY = nl.stemTopY - ls * 1.5;
    }
    for (const nh of nl.noteheadLayouts) {
      if (nh.y - ls * 1.8 < highestNotationY) {
        highestNotationY = nh.y - ls * 1.8;
      }
    }

    const firstNote = nl.noteSet.notes[0];

    if (firstNote?.chord) {
      const chordTop = staffLayout.y - ls * 6.0;

      if (chordTop < highestNotationY) highestNotationY = chordTop;
    }
    if (firstNote?.fretboardDiagram) {
      const diagTop = staffLayout.y - ls * 10.0;

      if (diagTop < highestNotationY) highestNotationY = diagTop;
    }
  }

  const yPos = highestNotationY;
  const gh = ls * 2.2;
  const itemGap = ls * 0.8;
  let currentX = measureLayout.x + currentXOffset;

  const results: RoadmapItemBounds[] = [];

  for (const dir of meta.roadmapDirections) {
    const norm = dir.trim();
    const lower = norm.toLowerCase();
    const startX = currentX;
    let itemWidth = 0;

    if (lower === 'segno' || lower === '𝄋' || lower === '𝄋 segno') {
      const scale = gh / 27.2;
      const gw = 22.7 * scale;
      itemWidth = gw;
      currentX += gw + itemGap;
    } else if (lower === 'coda' || lower === '𝄌' || lower === '𝄌 coda') {
      const scale = gh / 28.5;
      const gw = 26.8 * scale;
      itemWidth = gw;
      currentX += gw + itemGap;
    } else {
      let compX = 0;

      if (lower.includes('𝄋') || lower.includes('segno')) {
        const scale = gh / 27.2;
        const gw = 22.7 * scale;
        compX += gw + ls * 0.4;
      }
      if (lower.includes('𝄌') && !lower.includes('segno')) {
        const scale = gh / 28.5;
        const gw = 26.8 * scale;
        compX += gw + ls * 0.4;
      }

      const cleanText = norm.replace(/[𝄋𝄌]/gu, '').trim();

      if (
        cleanText.length > 0 &&
        cleanText.toLowerCase() !== 'segno' &&
        cleanText.toLowerCase() !== 'coda'
      ) {
        const fontSize = ls * 1.35;
        const textWidth = cleanText.length * fontSize * 0.6;
        compX += textWidth;
      }
      itemWidth = Math.max(compX, ls * 2.0);
      currentX += itemWidth + itemGap;
    }

    results.push({
      measureIndex: measureLayout.measureIndex,
      text: dir,
      x: startX,
      y: yPos - gh * 0.5,
      width: itemWidth,
      height: gh,
    });
  }

  return results;
}
