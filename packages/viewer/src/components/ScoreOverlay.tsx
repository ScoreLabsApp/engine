import { DIVISI_VOICE_OFFSET, OSSIA_VOICE_OFFSET } from '@scorelabs/core';
import React, { useEffect, useMemo, useRef } from 'react';

import { AudioPlayer } from '../../audio/AudioPlayer';
import { FollowerPositionState } from '../../audio/follower';
import {
  MeasureLayout,
  ScoreLayout,
  StaffLayout,
  StaffSystemLayout,
  getAllMeasureNoteLayouts,
} from '../../layouts';
import { LayoutConfig } from '../../layouts/LayoutConfig';
import { headStaffPosition } from '../../layouts/NoteLayout';
import { Pitch } from '../../models/Pitch';
import { Clef, Duration, NoteheadShape, isDrumKit } from '../../models/types';
import { MarkingBox } from '../../rendering/Markings';
import { useTranslation } from '../contexts/LanguageContext';
import { EngraveDrag, MarkingDrag, NoteSelection, SelectedRoadmap } from '../hooks/types';
import { getRoadmapItemsForMeasure } from '../hooks/useScoreSearch';
import {
  CanvasTile,
  canvasBackingScale,
  isNearView,
  pageTiles,
  scrollingAncestor,
} from '../utils/canvasBackingScale';
import { kitPieceAtPosition, kitPiecesForPart } from '../utils/drumEntry';
import { perfEnd, perfStart } from '../utils/perfMarks';
import { CursorMeasure, cursorMeasureOf, followerCursorX, playbackCursorX } from './PlaybackUtils';

// Default latency compensation for visual cursor (in seconds) when AudioPlayer does not report one
const VISUAL_LATENCY_OFFSET = 0.16;

const FLAG_COUNT: Partial<Record<Duration, number>> = {
  [Duration.Eighth]: 1,
  [Duration.Sixteenth]: 2,
  [Duration.ThirtySecond]: 3,
  [Duration.SixtyFourth]: 4,
  [Duration.OneHundredTwentyEighth]: 5,
  [Duration.TwoHundredFiftySixth]: 6,
};

/**
 * A plain drawn note of the given length — head, stem, flags and dots — centred on (x, y).
 * Used for previews, where the point is to show the value a click or key will enter, not to
 * engrave it.
 */
function drawNoteShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  duration: Duration,
  dotCount: number,
  ls: number,
  stemUp: boolean,
  head: NoteheadShape = NoteheadShape.Normal,
): void {
  const hw = ls * 0.62;
  const hh = ls * 0.44;
  const open =
    duration === Duration.Longa ||
    duration === Duration.Breve ||
    duration === Duration.Whole ||
    duration === Duration.Half;

  ctx.beginPath();
  if (head === NoteheadShape.Cross || head === NoteheadShape.CircleX) {
    // A drum's cross: two strokes through the head's box.
    ctx.lineWidth = Math.max(1.2, ls * 0.16);
    ctx.moveTo(x - hw * 0.8, y - hh * 1.1);
    ctx.lineTo(x + hw * 0.8, y + hh * 1.1);
    ctx.moveTo(x - hw * 0.8, y + hh * 1.1);
    ctx.lineTo(x + hw * 0.8, y - hh * 1.1);
    ctx.stroke();
  } else if (head === NoteheadShape.Diamond) {
    ctx.moveTo(x - hw, y);
    ctx.lineTo(x, y - hh * 1.3);
    ctx.lineTo(x + hw, y);
    ctx.lineTo(x, y + hh * 1.3);
    ctx.closePath();
    ctx.lineWidth = Math.max(1.2, ls * 0.16);
    if (open) ctx.stroke();
    else ctx.fill();
  } else {
    ctx.ellipse(x, y, hw, hh, -0.35, 0, Math.PI * 2);
    if (open) {
      ctx.lineWidth = Math.max(1.2, ls * 0.16);
      ctx.stroke();
    } else {
      ctx.fill();
    }
  }

  if (duration !== Duration.Whole && duration !== Duration.Breve) {
    const stemX = stemUp ? x + hw - 0.8 : x - hw + 0.8;
    const stemEnd = stemUp ? y - ls * 3.3 : y + ls * 3.3;

    ctx.lineWidth = Math.max(1, ls * 0.11);
    ctx.beginPath();
    ctx.moveTo(stemX, y);
    ctx.lineTo(stemX, stemEnd);

    for (let f = 0; f < (FLAG_COUNT[duration] ?? 0); f++) {
      const fy = stemEnd + (stemUp ? 1 : -1) * f * ls * 0.6;
      ctx.moveTo(stemX, fy);
      ctx.quadraticCurveTo(
        stemX + ls * 0.9,
        fy + (stemUp ? 1 : -1) * ls * 0.5,
        stemX + ls * 0.7,
        fy + (stemUp ? 1 : -1) * ls * 1.3,
      );
    }
    ctx.stroke();
  }

  for (let d = 0; d < dotCount; d++) {
    ctx.beginPath();
    ctx.arc(x + hw + ls * 0.45 + d * ls * 0.45, y, ls * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** How long the note-entry cursor stays on, and off, as it blinks. */
const CURSOR_BLINK_MS = 530;
interface ScoreOverlayProps {
  layout: ScoreLayout | null;
  currentPage: number;
  audioPlayer?: AudioPlayer;
  isPlaying: boolean;
  layoutConfig: LayoutConfig;
  measureToPageMap: Map<number, number>;
  onPageChange: (page: number) => void;
  onMeasureChange?: (measureIndex: number) => void;
  selection: NoteSelection[];
  hoveredMeasure: { index: number; x: number; y: number; height: number } | null;
  isEditMode: boolean;
  isEngraveMode?: boolean;
  engraveDrag?: EngraveDrag | null;
  dragStart: { x: number; y: number } | null;
  /** Every piece of the mark under the pointer drawn on this page. */
  hoveredMarkingBoxes?: MarkingBox[];
  /** Every piece of the selected mark drawn on this page. */
  selectedMarkingBoxes?: MarkingBox[];
  /** Where the selected hairpin, ottava or slur's end handles are on this page. */
  spanHandles?: { start?: { x: number; y: number }; end?: { x: number; y: number } } | null;
  /** The first note of the selected span, which a dragged end is kept on the staff of. */
  /**
   * Dashed lines joining the pieces of a selected span that is not itself drawn as a line —
   * a lettered pedal's `Ped.` and release — so it reads as something to stretch.
   */
  spanGuides?: { x1: number; x2: number; y: number }[];
  /** The selected mark while it is dragged, and what the drag would do if let go now. */
  markingDrag?: MarkingDrag | null;
  markingDropPreview?: {
    target: { x: number; y: number; w: number; h: number } | null;
    offset: { dx: number; dy: number } | null;
    fixedEnd: { x: number; y: number } | null;
  } | null;
  selectedRoadmap?: SelectedRoadmap | null;
  hoveredRoadmap?: SelectedRoadmap | null;
  dragCurrent: { x: number; y: number } | null;
  isFullMeasureSelection?: boolean;
  isDraggingNote?: boolean;
  /** The duration a typed or clicked note will get, drawn into the preview and at the cursor. */
  entryDuration?: { duration: Duration; dotCount: number };
  /** Insert mode pushes music along instead of overwriting it; the cursor says which is on. */
  isInsertMode?: boolean;
  ghostNote?: {
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    noteIndex: number;
    voiceIndex: number;
    pitch: Pitch;
  } | null;
  dropTarget?: {
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    noteIndex: number;
    x: number;
    y: number;
    height: number;
  } | null;
  followerState?: FollowerPositionState | null;
  tiles?: readonly CanvasTile[];
  zoomLevel?: number;
  scaleWithCssTransform?: boolean;
}

export const ScoreOverlay: React.FC<ScoreOverlayProps> = ({
  layout,
  currentPage,
  audioPlayer,
  isPlaying,
  layoutConfig,
  measureToPageMap,
  onPageChange,
  onMeasureChange,
  selection,
  hoveredMeasure,
  isEditMode,
  isEngraveMode = false,
  engraveDrag = null,
  dragStart,
  hoveredMarkingBoxes,
  selectedMarkingBoxes,
  spanHandles,
  markingDrag,
  markingDropPreview,
  spanGuides,
  selectedRoadmap,
  hoveredRoadmap,
  dragCurrent,
  isFullMeasureSelection = false,
  isDraggingNote = false,
  ghostNote,
  dropTarget,
  entryDuration,
  isInsertMode = false,
  followerState,
  tiles: tilesProp,
  zoomLevel = 1,
  scaleWithCssTransform = true,
}) => {
  const { t } = useTranslation();
  const tileCanvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const lastReportedMeasureIndexRef = useRef<number>(-1);
  const lastReportedSystemKeyRef = useRef<string | null>(null);
  const timingIndexRef = useRef<number>(0);
  const lastStartMeasureRef = useRef<number | null>(null);

  const activeTiles = useMemo<readonly CanvasTile[]>(() => {
    if (tilesProp && tilesProp.length > 0) return tilesProp;
    const overlayPage = layout?.pages[currentPage];
    if (!overlayPage) return [{ index: 0, x: 0, y: 0, width: 100, height: 100 }];
    return pageTiles(overlayPage.width, overlayPage.height, overlayPage.systemLayouts);
  }, [tilesProp, layout, currentPage]);

  useEffect(() => {
    if (!isPlaying) {
      timingIndexRef.current = 0;
      lastStartMeasureRef.current = null;
      lastReportedMeasureIndexRef.current = -1;
      lastReportedSystemKeyRef.current = null;
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!layout) return;

    // Back each overlay tile canvas with enough pixels for the display's pixel density
    // and zoom level, matching the main score canvas tiles.
    const effectiveZoom = scaleWithCssTransform ? Math.max(1, zoomLevel) : Math.max(0.1, zoomLevel);
    const deviceDpr = window.devicePixelRatio || 1;
    const rawDpr = deviceDpr * effectiveZoom;
    const tileContexts: {
      canvas: HTMLCanvasElement;
      ctx: CanvasRenderingContext2D;
      tile: CanvasTile;
      dpr: number;
    }[] = [];

    for (const tile of activeTiles) {
      const canvas = tileCanvasRefs.current.get(tile.index);
      if (!canvas) continue;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      tileContexts.push({ canvas, ctx, tile, dpr: 0 });
    }

    if (tileContexts.length === 0) return;

    // Like the score's strips, only tiles near the view get the full zoomed density; the rest,
    // mostly empty, stay as at 100% until they scroll near. Resizing clears a canvas, so this
    // runs only before a draw.
    const scroller = scaleWithCssTransform ? null : scrollingAncestor(tileContexts[0].canvas);

    const sizeTiles = () => {
      const view = scroller?.getBoundingClientRect() ?? null;

      for (const entry of tileContexts) {
        const { canvas, tile } = entry;
        const near = !view || isNearView(canvas, view);
        const dpr = canvasBackingScale(
          tile.width,
          tile.height,
          near ? rawDpr : deviceDpr * Math.min(1, effectiveZoom),
        );
        const targetW = Math.round(tile.width * dpr);
        const targetH = Math.round(tile.height * dpr);

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        entry.dpr = dpr;
      }
    };
    sizeTiles();

    let animationFrameId: number;
    const pageMeasureGeometry = new Map<number, CursorMeasure>();
    const pageMeasureSystemKey = new Map<number, string>();

    if (currentPage < layout.pages.length) {
      const page = layout.pages[currentPage];

      page.systemLayouts.forEach((system: StaffSystemLayout) => {
        system.staffLayouts.forEach((staff: StaffLayout) => {
          staff.measureLayouts.forEach((measure: MeasureLayout) => {
            if (!pageMeasureGeometry.has(measure.measureIndex)) {
              pageMeasureGeometry.set(
                measure.measureIndex,
                cursorMeasureOf(
                  measure,
                  system.y,
                  system.y + system.height,
                  layoutConfig.staffLineSpacing,
                ),
              );
              pageMeasureSystemKey.set(measure.measureIndex, `${currentPage}:${system.y}`);
            }
          });
        });
      });
    }

    const drawTile = (ctx: CanvasRenderingContext2D, tile: CanvasTile, dpr: number) => {
      ctx.save();
      ctx.scale(dpr, dpr);
      if (tile.x !== 0 || tile.y !== 0) {
        ctx.translate(-tile.x, -tile.y);
      }
      ctx.clearRect(tile.x, tile.y, tile.width, tile.height);

      // 0. Draw Selected Measure Highlights (Pale green background + distinct border)
      if (layout && selection.length > 0 && currentPage < layout.pages.length) {
        const page = layout.pages[currentPage];
        const selectionsByMeasure = new Map<string, Set<string>>();
        const selectedMeasureIndices = new Set<number>();

        selection.forEach((s) => {
          const key = `${s.partIndex}-${s.staffIndex}-${s.measureIndex}`;
          if (!selectionsByMeasure.has(key)) selectionsByMeasure.set(key, new Set());
          selectionsByMeasure.get(key)!.add(`${s.voiceIndex || 0}-${s.noteIndex}`);
          selectedMeasureIndices.add(s.measureIndex);
        });

        page.systemLayouts.forEach((system: StaffSystemLayout) => {
          system.staffLayouts.forEach((staff: StaffLayout) => {
            staff.measureLayouts.forEach((measure: MeasureLayout) => {
              const key = `${staff.partIndex}-${staff.staffIndex}-${measure.measureIndex}`;
              const selectedNotesInMeasure = selectionsByMeasure.get(key);
              const hasCrossStaffSelected = measure.noteLayouts.some((nl) => {
                const sIdx = nl.staffIndex ?? staff.staffIndex;
                return (
                  sIdx !== staff.staffIndex &&
                  selectionsByMeasure
                    .get(`${staff.partIndex}-${sIdx}-${measure.measureIndex}`)
                    ?.has(`${nl.voiceIndex}-${nl.noteIndex}`)
                );
              });

              const isMainMeasureSelected =
                (isFullMeasureSelection && selectedMeasureIndices.has(measure.measureIndex)) ||
                Boolean(
                  selectedNotesInMeasure &&
                  (measure.noteLayouts.length === 0 ||
                    measure.noteLayouts.every((nl) =>
                      selectedNotesInMeasure.has(`${nl.voiceIndex}-${nl.noteIndex}`),
                    )),
                );

              const isDivisiMeasureSelected =
                !isFullMeasureSelection &&
                Boolean(
                  selectedNotesInMeasure &&
                  measure.divisiMeasureLayout &&
                  measure.divisiMeasureLayout.noteLayouts.length > 0 &&
                  measure.divisiMeasureLayout.noteLayouts.every((nl) =>
                    selectedNotesInMeasure.has(`${nl.voiceIndex}-${nl.noteIndex}`),
                  ),
                );

              const isOssiaMeasureSelected =
                !isFullMeasureSelection &&
                Boolean(
                  selectedNotesInMeasure &&
                  measure.ossiaMeasureLayout &&
                  measure.ossiaMeasureLayout.noteLayouts.length > 0 &&
                  measure.ossiaMeasureLayout.noteLayouts.every((nl) =>
                    selectedNotesInMeasure.has(`${nl.voiceIndex}-${nl.noteIndex}`),
                  ),
                );

              const drawMeasureHighlightBox = (rectY: number, rectH: number) => {
                const rectX = measure.x;
                const rectW = measure.width;
                ctx.save();
                ctx.fillStyle = 'rgba(42, 170, 89, 0.12)';
                if (typeof ctx.roundRect === 'function') {
                  ctx.beginPath();
                  ctx.roundRect(rectX, rectY, rectW, rectH, 5);
                  ctx.fill();
                } else {
                  ctx.fillRect(rectX, rectY, rectW, rectH);
                }

                ctx.strokeStyle = 'rgba(42, 170, 89, 0.5)';
                ctx.lineWidth = 1;
                if (typeof ctx.roundRect === 'function') {
                  ctx.beginPath();
                  ctx.roundRect(rectX + 0.5, rectY + 0.5, rectW - 1, rectH - 1, 4);
                  ctx.stroke();
                } else {
                  ctx.strokeRect(rectX + 0.5, rectY + 0.5, rectW - 1, rectH - 1);
                }
                ctx.restore();
              };

              if (isMainMeasureSelected) {
                const ls = layoutConfig.staffLineSpacing;
                let rectY = system.y;
                let rectH = system.height;

                if (!isFullMeasureSelection) {
                  const padding = ls * 2;
                  rectY = staff.y - staff.height / 2 - padding;
                  rectH = staff.height + padding * 2;
                }
                drawMeasureHighlightBox(rectY, rectH);
              }

              if (isDivisiMeasureSelected) {
                const ls = layoutConfig.staffLineSpacing;
                const padding = ls * 2;
                const divisiY = staff.y + staff.staffLineSpacing * 7.5;
                drawMeasureHighlightBox(
                  divisiY - staff.height / 2 - padding,
                  staff.height + padding * 2,
                );
              }

              if (isOssiaMeasureSelected) {
                const ls = layoutConfig.staffLineSpacing * 0.75;
                const padding = ls * 2;
                const ossiaY = staff.y - staff.staffLineSpacing * 6.5;
                const ossiaH = staff.height * 0.75;
                drawMeasureHighlightBox(ossiaY - ossiaH / 2 - padding, ossiaH + padding * 2);
              }

              if ((selectedNotesInMeasure || hasCrossStaffSelected) && !isFullMeasureSelection) {
                // Draw individual note / chord highlights on the overlay
                const ls = layoutConfig.staffLineSpacing;
                const selectionColor = '#2aaa59';

                getAllMeasureNoteLayouts(measure).forEach((nl) => {
                  const vIdx = nl.voiceIndex || 0;
                  if (vIdx >= DIVISI_VOICE_OFFSET && isDivisiMeasureSelected) return;
                  if (
                    vIdx >= OSSIA_VOICE_OFFSET &&
                    vIdx < DIVISI_VOICE_OFFSET &&
                    isOssiaMeasureSelected
                  )
                    return;
                  if (vIdx < OSSIA_VOICE_OFFSET && isMainMeasureSelected) return;
                  const sIdx = nl.staffIndex ?? staff.staffIndex;
                  const setForStaff = selectionsByMeasure.get(
                    `${staff.partIndex}-${sIdx}-${measure.measureIndex}`,
                  );
                  const noteKey = `${nl.voiceIndex}-${nl.noteIndex}`;
                  if (!setForStaff?.has(noteKey)) return;

                  // Find which pitch indices are selected for this note layout
                  const pitchSelections = selection.filter(
                    (s) =>
                      s.partIndex === staff.partIndex &&
                      s.staffIndex === sIdx &&
                      s.measureIndex === measure.measureIndex &&
                      (s.voiceIndex || 0) === nl.voiceIndex &&
                      s.noteIndex === nl.noteIndex,
                  );

                  const hasPitchSpecificSelection = pitchSelections.some(
                    (s) => s.pitchIndex !== undefined,
                  );
                  const selectedPitchIndices = new Set(
                    pitchSelections
                      .map((s) => s.pitchIndex)
                      .filter((p): p is number => p !== undefined),
                  );

                  // Highlight noteheads
                  nl.noteheadLayouts.forEach((nh, pitchIdx) => {
                    if (hasPitchSpecificSelection && !selectedPitchIndices.has(pitchIdx)) {
                      return;
                    }

                    ctx.save();
                    // Draw glowing pill/pill halo around selected notehead
                    const rx = ls * 0.9;
                    const ry = ls * 0.65;
                    ctx.fillStyle = 'rgba(42, 170, 89, 0.25)';
                    ctx.beginPath();
                    ctx.ellipse(nh.x, nh.y, rx, ry, -0.2, 0, 2 * Math.PI);
                    ctx.fill();

                    ctx.strokeStyle = selectionColor;
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                    ctx.restore();
                  });

                  // If it's a rest, draw a bounding highlight box around rest
                  if (nl.noteSet.isRest) {
                    ctx.save();
                    const restW = ls * 1.6;
                    const restH = ls * 2.2;
                    ctx.fillStyle = 'rgba(42, 170, 89, 0.22)';
                    ctx.strokeStyle = selectionColor;
                    ctx.lineWidth = 1.5;
                    if (typeof ctx.roundRect === 'function') {
                      ctx.beginPath();
                      ctx.roundRect(nl.x - restW / 2, nl.stemTopY - restH / 2, restW, restH, 3);
                      ctx.fill();
                      ctx.stroke();
                    } else {
                      ctx.fillRect(nl.x - restW / 2, nl.stemTopY - restH / 2, restW, restH);
                      ctx.strokeRect(nl.x - restW / 2, nl.stemTopY - restH / 2, restW, restH);
                    }
                    ctx.restore();
                  }
                });
              }
            });
          });
        });

        // 0.5 Draw chordChart measure selection if in chordChart mode
        if (layoutConfig.scoreType === 'chordChart') {
          page.systemLayouts.forEach((system: StaffSystemLayout) => {
            system.staffLayouts.forEach((staff: StaffLayout) => {
              staff.measureLayouts.forEach((measure: MeasureLayout) => {
                const isSelected = selection.some(
                  (s) =>
                    s.partIndex === staff.partIndex &&
                    s.staffIndex === staff.staffIndex &&
                    s.measureIndex === measure.measureIndex,
                );

                if (isSelected) {
                  ctx.save();
                  ctx.strokeStyle = '#2aaa59';
                  ctx.lineWidth = 2;
                  const ls = layoutConfig.staffLineSpacing;
                  const boxY = staff.y - 3.5 * ls;
                  const boxHeight = 5 * ls;
                  ctx.strokeRect(measure.x, boxY, measure.width, boxHeight);
                  ctx.restore();
                }
              });
            });
          });
        }
      }

      // 0.6 Draw Roadmap direction selection / hover highlight
      if (layout && (selectedRoadmap || hoveredRoadmap) && currentPage < layout.pages.length) {
        const page = layout.pages[currentPage];
        const target = selectedRoadmap || hoveredRoadmap;
        const isSelected = !!selectedRoadmap;

        if (target) {
          for (const system of page.systemLayouts) {
            const topStaff = system.staffLayouts[0];
            if (!topStaff) continue;

            for (const measure of topStaff.measureLayouts) {
              if (measure.measureIndex !== target.measureIndex) continue;

              const items = getRoadmapItemsForMeasure(measure, topStaff, layoutConfig);
              const matchedItem = items.find((it) => it.text === target.text);

              if (matchedItem) {
                ctx.save();
                const pad = 4;
                const rx = matchedItem.x - pad;
                const ry = matchedItem.y - pad;
                const rw = matchedItem.width + pad * 2;
                const rh = matchedItem.height + pad * 2;

                ctx.fillStyle = isSelected ? 'rgba(42, 170, 89, 0.22)' : 'rgba(42, 170, 89, 0.08)';
                ctx.strokeStyle = isSelected ? '#2aaa59' : 'rgba(42, 170, 89, 0.5)';
                ctx.lineWidth = isSelected ? 1.5 : 1;

                if (typeof ctx.roundRect === 'function') {
                  ctx.beginPath();
                  ctx.roundRect(rx, ry, rw, rh, 4);
                  ctx.fill();
                  ctx.stroke();
                } else {
                  ctx.fillRect(rx, ry, rw, rh);
                  ctx.strokeRect(rx, ry, rw, rh);
                }
                ctx.restore();
              }
            }
          }
        }
      }

      // 1. Draw Playback Cursor
      if (isPlaying && audioPlayer) {
        const timings = audioPlayer.getMeasureTimings();
        const latencyOffset = audioPlayer.getVisualLatencyOffset?.() ?? VISUAL_LATENCY_OFFSET;
        const time = Math.max(0, audioPlayer.getCurrentTime() - latencyOffset);

        if (timings.length > 0) {
          const currentStartMeasure = timings[0].measureIndex;

          if (lastStartMeasureRef.current !== currentStartMeasure) {
            lastStartMeasureRef.current = currentStartMeasure;
            timingIndexRef.current = 0;
          }

          let timingIdx = Math.min(Math.max(timingIndexRef.current, 0), timings.length - 1);

          if (time < timings[0].startTime) {
            timingIdx = 0;
          } else if (
            time >=
            timings[timings.length - 1].startTime + timings[timings.length - 1].duration
          ) {
            timingIdx = timings.length - 1;
          } else {
            while (
              timingIdx < timings.length - 1 &&
              time >= timings[timingIdx].startTime + timings[timingIdx].duration
            ) {
              timingIdx += 1;
            }
            while (timingIdx > 0 && time < timings[timingIdx].startTime) {
              timingIdx -= 1;
            }
          }

          timingIndexRef.current = timingIdx;
          const activeMeasureTiming = timings[timingIdx];

          if (activeMeasureTiming) {
            const targetPage = measureToPageMap.get(activeMeasureTiming.measureIndex);

            // Only draw playback cursor on this overlay if the active measure belongs to this page.
            // Do NOT return early when targetPage !== currentPage, so the requestAnimationFrame loop
            // remains running and is ready to draw the cursor as soon as playback moves to this page.
            if (targetPage === currentPage) {
              if (activeMeasureTiming.measureIndex !== lastReportedMeasureIndexRef.current) {
                lastReportedMeasureIndexRef.current = activeMeasureTiming.measureIndex;
                const systemKey =
                  pageMeasureSystemKey.get(activeMeasureTiming.measureIndex) || null;

                if (systemKey !== lastReportedSystemKeyRef.current) {
                  lastReportedSystemKeyRef.current = systemKey;
                  onMeasureChange?.(activeMeasureTiming.measureIndex);
                }
              }

              const geometry = pageMeasureGeometry.get(activeMeasureTiming.measureIndex);

              if (geometry) {
                const nextTiming = timings[timingIdx + 1];
                const x = playbackCursorX(
                  geometry,
                  activeMeasureTiming,
                  time,
                  nextTiming && pageMeasureGeometry.get(nextTiming.measureIndex),
                );

                ctx.beginPath();
                ctx.moveTo(x, geometry.top);
                ctx.lineTo(x, geometry.bottom);
                ctx.strokeStyle = '#33a854';
                ctx.lineWidth = 2;
                ctx.stroke();
              }
            }
          }
        }
      }

      // 1.2 Draw Smart Page Turner Follower Cursor
      if (followerState) {
        const targetPage = measureToPageMap.get(followerState.measureIndex);

        if (targetPage === currentPage) {
          const geometry = pageMeasureGeometry.get(followerState.measureIndex);

          if (geometry) {
            const nextGeometry = pageMeasureGeometry.get(followerState.measureIndex + 1);
            const x = followerCursorX(geometry, followerState.interpolatedQuarters, nextGeometry);

            ctx.save();
            // Highlight the active measure with a soft tint
            ctx.fillStyle =
              followerState.status === 'tracking-accompaniment'
                ? 'rgba(14, 165, 233, 0.06)'
                : followerState.status === 'tracking'
                  ? 'rgba(16, 185, 129, 0.06)'
                  : 'rgba(245, 158, 11, 0.06)';
            ctx.fillRect(geometry.x, geometry.top, geometry.width, geometry.bottom - geometry.top);

            // Confidence-styled vertical follower cursor
            let strokeColor = '#10b981'; // emerald

            if (followerState.status === 'tracking-accompaniment') {
              strokeColor = '#0ea5e9'; // sky blue
            } else if (
              followerState.status === 'waiting-for-start' ||
              followerState.status === 'coasting'
            ) {
              strokeColor = '#f59e0b'; // amber
              ctx.setLineDash([5, 4]);
            }

            ctx.beginPath();
            ctx.moveTo(x, geometry.top - 4);
            ctx.lineTo(x, geometry.bottom + 4);
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = 2.5;
            ctx.stroke();

            // Small glowing anchor dot at top of system
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.arc(x, geometry.top - 4, 4, 0, Math.PI * 2);
            ctx.fillStyle = strokeColor;
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // 1.5 Selected and hovered marks, and the handles that drag a span's ends.
      //
      // The mark itself is drawn green by the renderer; this adds a soft box around every
      // piece of it, so a staccato dot or a thin tie reads as selected at a glance. Everything
      // is taken from where the renderer recorded the ink — never re-derived.
      const drawMarkingBox = (box: MarkingBox, selected: boolean) => {
        const pad = layoutConfig.staffLineSpacing * 0.3;
        const rx = box.left - pad;
        const ry = box.top - pad;
        const rw = box.right - box.left + pad * 2;
        const rh = box.bottom - box.top + pad * 2;

        ctx.save();
        if (isEngraveMode) {
          ctx.fillStyle = selected ? 'rgba(2, 132, 199, 0.14)' : 'rgba(2, 132, 199, 0.08)';
          ctx.strokeStyle = selected ? '#0284c7' : 'rgba(2, 132, 199, 0.45)';
        } else {
          ctx.fillStyle = selected ? 'rgba(42, 170, 89, 0.12)' : 'rgba(42, 170, 89, 0.07)';
          ctx.strokeStyle = selected ? 'rgba(42, 170, 89, 0.55)' : 'rgba(42, 170, 89, 0.35)';
        }
        ctx.lineWidth = selected && isEngraveMode ? 1.5 : 1;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(rx, ry, rw, rh, 4);
        else ctx.rect(rx, ry, rw, rh);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };

      if (isEditMode) {
        hoveredMarkingBoxes?.forEach((box) => drawMarkingBox(box, false));
        selectedMarkingBoxes?.forEach((box) => drawMarkingBox(box, true));
      }

      // 1.6 Engrave Mode Visual Guides, Bezier Handles, Beam/Stem Handles, Tether Lines & Spacing Rulers
      if (isEngraveMode && layout && currentPage < layout.pages.length) {
        const page = layout.pages[currentPage];
        const ls = layoutConfig.staffLineSpacing;
        const marginL = layoutConfig.marginLeft;
        const marginT = layoutConfig.marginTop;
        const marginR = layoutConfig.marginRight;
        const marginB = layoutConfig.marginBottom;
        const cyan = '#0284c7';
        const amber = '#f59e0b';

        // (a) Subtle dashed Page Margin Frame
        ctx.save();
        ctx.strokeStyle = 'rgba(2, 132, 199, 0.28)';
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(
          marginL,
          marginT,
          page.width - marginL - marginR,
          page.height - marginT - marginB,
        );
        ctx.restore();

        // (b) System Lock Badges & Left-Margin Vertical Staff/System Spacing Handles
        page.systemLayouts.forEach((system: StaffSystemLayout) => {
          const topStaff = system.staffLayouts[0];
          const firstMeasure = topStaff?.measureLayouts[0];
          const lastMeasure = topStaff?.measureLayouts[topStaff.measureLayouts.length - 1];
          const firstMeasureIdx = firstMeasure?.measureIndex ?? 0;
          const systemLeftX = firstMeasure?.x ?? marginL;
          const systemRightX = lastMeasure
            ? lastMeasure.x + lastMeasure.width
            : page.width - marginR;

          // Check if any measure in this system has a system/page lock or break
          const isSystemLocked =
            topStaff?.measureLayouts.some((ml) => {
              const meta = layout.score?.measureMetadata[ml.measureIndex];
              return !!(meta?.keepWithNext || meta?.systemBreak || meta?.pageBreak);
            }) ?? false;

          if (isSystemLocked) {
            const badgeX = systemRightX + 12;
            const badgeY = system.y - 4;
            ctx.save();
            ctx.strokeStyle = cyan;
            ctx.lineWidth = 1.5;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            // Outlined padlock body (matching Heroicons LockClosedIcon)
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') {
              ctx.roundRect(badgeX - 5, badgeY - 1, 10, 7.5, 1.5);
            } else {
              ctx.rect(badgeX - 5, badgeY - 1, 10, 7.5);
            }
            ctx.stroke();
            // Outlined shackle arch
            ctx.beginPath();
            ctx.moveTo(badgeX - 2.8, badgeY - 1);
            ctx.lineTo(badgeX - 2.8, badgeY - 3.2);
            ctx.arc(badgeX, badgeY - 3.2, 2.8, Math.PI, 0, false);
            ctx.lineTo(badgeX + 2.8, badgeY - 1);
            ctx.stroke();
            // Keyhole vertical tick
            ctx.beginPath();
            ctx.moveTo(badgeX, badgeY + 1.8);
            ctx.lineTo(badgeX, badgeY + 3.8);
            ctx.stroke();
            ctx.restore();
          }

          const drawOutlinedUpDownIcon = (cx: number, cy: number, stroke: string) => {
            ctx.save();
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1.35;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            // Vertical shaft
            ctx.moveTo(cx, cy - 4.5);
            ctx.lineTo(cx, cy + 4.5);
            // Top chevron
            ctx.moveTo(cx - 2.6, cy - 2);
            ctx.lineTo(cx, cy - 4.8);
            ctx.lineTo(cx + 2.6, cy - 2);
            // Bottom chevron
            ctx.moveTo(cx - 2.6, cy + 2);
            ctx.lineTo(cx, cy + 4.8);
            ctx.lineTo(cx + 2.6, cy + 2);
            ctx.stroke();
            ctx.restore();
          };

          // Top-of-system vertical gap handle (↕ Sys)
          const sysHandleX = Math.max(14, systemLeftX - 22);
          const isSystemDrag =
            engraveDrag?.kind === 'staff-distance' &&
            engraveDrag.target === 'system' &&
            engraveDrag.measureIndex === firstMeasureIdx;
          const sysDragDy = isSystemDrag && dragCurrent ? dragCurrent.y - engraveDrag.startY : 0;
          const sysHandleY = system.y + sysDragDy;
          ctx.save();
          if (isSystemDrag && Math.abs(sysDragDy) > 1) {
            // Amber dashed reference line at original system Y
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(systemLeftX, system.y);
            ctx.lineTo(systemRightX, system.y);
            ctx.stroke();

            ctx.strokeStyle = cyan;
            ctx.lineWidth = 1.4;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(systemLeftX, sysHandleY);
            ctx.lineTo(systemRightX, sysHandleY);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.fillStyle = isSystemDrag ? cyan : 'rgba(2, 132, 199, 0.14)';
          ctx.strokeStyle = cyan;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(sysHandleX - 10, sysHandleY - 8, 20, 16, 4);
          } else {
            ctx.rect(sysHandleX - 10, sysHandleY - 8, 20, 16);
          }
          ctx.fill();
          ctx.stroke();
          drawOutlinedUpDownIcon(sysHandleX, sysHandleY, isSystemDrag ? '#fff' : cyan);
          ctx.restore();

          // Inter-staff vertical gap handles (↕ Staff) for staves after the first
          for (let sIdx = 1; sIdx < system.staffLayouts.length; sIdx++) {
            const prevStaff = system.staffLayouts[sIdx - 1];
            const currStaff = system.staffLayouts[sIdx];
            const mIdx = currStaff.measureLayouts[0]?.measureIndex ?? firstMeasureIdx;
            const isActiveDrag =
              engraveDrag?.kind === 'staff-distance' &&
              engraveDrag.target === 'staff' &&
              engraveDrag.partIndex === currStaff.partIndex &&
              engraveDrag.staffIndex === currStaff.staffIndex &&
              engraveDrag.measureIndex === mIdx;
            const staffDragDy =
              isActiveDrag && dragCurrent ? dragCurrent.y - engraveDrag.startY : 0;
            const midY = (prevStaff.y + ls * 4 + currStaff.y) / 2 + staffDragDy;

            ctx.save();
            if (isActiveDrag && Math.abs(staffDragDy) > 1) {
              // Amber dashed reference line at original staff Y
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
              ctx.lineWidth = 1.2;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(systemLeftX, currStaff.y);
              ctx.lineTo(systemRightX, currStaff.y);
              ctx.stroke();

              ctx.strokeStyle = cyan;
              ctx.lineWidth = 1.4;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(systemLeftX, currStaff.y + staffDragDy);
              ctx.lineTo(systemRightX, currStaff.y + staffDragDy);
              ctx.stroke();
              ctx.setLineDash([]);
            }
            ctx.fillStyle = isActiveDrag ? cyan : 'rgba(2, 132, 199, 0.12)';
            ctx.strokeStyle = cyan;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') {
              ctx.roundRect(sysHandleX - 10, midY - 8, 20, 16, 4);
            } else {
              ctx.rect(sysHandleX - 10, midY - 8, 20, 16);
            }
            ctx.fill();
            ctx.stroke();
            drawOutlinedUpDownIcon(sysHandleX, midY, isActiveDrag ? '#fff' : cyan);
            ctx.restore();
          }
        });

        // (c) Horizontal Note-Column Spacing Ruler above the active measure
        const activeMeasureIdx =
          selection[0]?.measureIndex ?? selectedMarkingBoxes?.[0]?.measureIndex;

        if (activeMeasureIdx !== undefined) {
          for (const system of page.systemLayouts) {
            const staffWithMeasure =
              system.staffLayouts.find(
                (st) =>
                  st.partIndex === (selection[0]?.partIndex ?? st.partIndex) &&
                  st.staffIndex === (selection[0]?.staffIndex ?? st.staffIndex) &&
                  st.measureLayouts.some((m) => m.measureIndex === activeMeasureIdx),
              ) ??
              system.staffLayouts.find((st) =>
                st.measureLayouts.some((m) => m.measureIndex === activeMeasureIdx),
              );
            const ml = staffWithMeasure?.measureLayouts.find(
              (m) => m.measureIndex === activeMeasureIdx,
            );

            if (staffWithMeasure && ml) {
              const rulerY = system.y - Math.max(16, ls * 1.8);
              ctx.save();
              // Horizontal ruler track
              ctx.strokeStyle = cyan;
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(ml.x, rulerY);
              ctx.lineTo(ml.x + ml.width, rulerY);
              ctx.stroke();

              // Collect distinct note X columns in this measure
              const seenX = new Set<number>();
              ml.noteLayouts.forEach((nl) => {
                const colKey = Math.round(nl.x * 2) / 2;
                if (seenX.has(colKey)) return;
                seenX.add(colKey);
                const onsetKey = String(nl.noteIndex);
                const isDraggingCol =
                  engraveDrag?.kind === 'column-spacing' &&
                  engraveDrag.pageIndex === currentPage &&
                  engraveDrag.measureIndex === ml.measureIndex &&
                  engraveDrag.onsetKey === onsetKey &&
                  dragCurrent;
                const dragDx = isDraggingCol ? dragCurrent.x - engraveDrag.startX : 0;
                const drawX = nl.x + dragDx;
                const liveOverrideSp =
                  (ml.measure.columnSpacingOverrides?.[onsetKey] ?? 0) + dragDx / ls;
                const hasOverride = Math.abs(liveOverrideSp) > 1e-3;

                // Vertical dashed guide tick to staff
                ctx.save();
                if (isDraggingCol && Math.abs(dragDx) > 1) {
                  // Amber dashed reference line at original beat column X
                  ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
                  ctx.lineWidth = 1.2;
                  ctx.setLineDash([3, 3]);
                  ctx.beginPath();
                  ctx.moveTo(nl.x, rulerY + 5);
                  ctx.lineTo(nl.x, staffWithMeasure.y + ls * 4);
                  ctx.stroke();
                  ctx.setLineDash([]);
                  ctx.beginPath();
                  ctx.arc(nl.x, rulerY, 3, 0, Math.PI * 2);
                  ctx.fillStyle = amber;
                  ctx.fill();
                }
                ctx.strokeStyle = isDraggingCol ? cyan : 'rgba(2, 132, 199, 0.35)';
                ctx.lineWidth = isDraggingCol ? 1.5 : 1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(drawX, rulerY + 5);
                ctx.lineTo(drawX, staffWithMeasure.y + ls * 4);
                ctx.stroke();
                ctx.restore();

                // Column handle circle
                ctx.beginPath();
                ctx.arc(drawX, rulerY, isDraggingCol ? 5.5 : 4.5, 0, Math.PI * 2);
                ctx.fillStyle = hasOverride || isDraggingCol ? cyan : '#fff';
                ctx.fill();
                ctx.strokeStyle = isDraggingCol ? '#fff' : cyan;
                ctx.lineWidth = 1.5;
                ctx.stroke();

                if (isDraggingCol && Math.abs(dragDx) > 1) {
                  // Ghost notehead preview & (Δx) readout pill
                  ctx.save();
                  ctx.strokeStyle = cyan;
                  ctx.fillStyle = 'rgba(2, 132, 199, 0.22)';
                  ctx.lineWidth = 1.8;
                  ctx.beginPath();
                  ctx.arc(drawX, nl.y, ls * 0.65, 0, Math.PI * 2);
                  ctx.fill();
                  ctx.stroke();

                  const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
                  const label = `Δx: ${fmt(liveOverrideSp)} sp`;
                  ctx.font = '600 10px system-ui, sans-serif';
                  const tw = ctx.measureText(label).width;
                  const pillW = tw + 10;
                  const pillH = 16;
                  const pillX = drawX - pillW / 2;
                  const pillY = rulerY - 22;
                  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
                  ctx.beginPath();
                  if (typeof ctx.roundRect === 'function') {
                    ctx.roundRect(pillX, pillY, pillW, pillH, 4);
                  } else {
                    ctx.rect(pillX, pillY, pillW, pillH);
                  }
                  ctx.fill();
                  ctx.fillStyle = '#38bdf8';
                  ctx.textAlign = 'center';
                  ctx.textBaseline = 'middle';
                  ctx.fillText(label, drawX, pillY + pillH / 2);
                  ctx.restore();
                }
              });
              ctx.restore();
              break;
            }
          }
        }

        // (d) Selected Marking Handles: 4 Bezier Slur/Tie Points, Beam Tilt Handles, Stem Tip, & Amber Anchor Tether
        selectedMarkingBoxes?.forEach((box) => {
          // 1. 4-point Cubic Bezier Handles on Slurs & Ties
          if ((box.kind === 'slur' || box.kind === 'tie') && box.bezierPoints) {
            const rawBp = box.bezierPoints;
            const isDraggingThisCurve =
              engraveDrag?.kind === 'bezier' &&
              engraveDrag.pageIndex === currentPage &&
              engraveDrag.box === box &&
              dragCurrent;
            const dragDx = isDraggingThisCurve ? dragCurrent.x - engraveDrag.startX : 0;
            const dragDy = isDraggingThisCurve ? dragCurrent.y - engraveDrag.startY : 0;
            const bp = {
              x1: rawBp.x1 + (isDraggingThisCurve && engraveDrag.point === 'start' ? dragDx : 0),
              y1: rawBp.y1 + (isDraggingThisCurve && engraveDrag.point === 'start' ? dragDy : 0),
              cp1x: rawBp.cp1x + (isDraggingThisCurve && engraveDrag.point === 'cp1' ? dragDx : 0),
              cp1y: rawBp.cp1y + (isDraggingThisCurve && engraveDrag.point === 'cp1' ? dragDy : 0),
              cp2x: rawBp.cp2x + (isDraggingThisCurve && engraveDrag.point === 'cp2' ? dragDx : 0),
              cp2y: rawBp.cp2y + (isDraggingThisCurve && engraveDrag.point === 'cp2' ? dragDy : 0),
              x2: rawBp.x2 + (isDraggingThisCurve && engraveDrag.point === 'end' ? dragDx : 0),
              y2: rawBp.y2 + (isDraggingThisCurve && engraveDrag.point === 'end' ? dragDy : 0),
            };
            ctx.save();
            if (isDraggingThisCurve) {
              // Faint amber dashed reference curve at starting geometry
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
              ctx.lineWidth = 1.4;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(rawBp.x1, rawBp.y1);
              ctx.bezierCurveTo(rawBp.cp1x, rawBp.cp1y, rawBp.cp2x, rawBp.cp2y, rawBp.x2, rawBp.y2);
              ctx.stroke();
              ctx.setLineDash([]);

              ctx.strokeStyle = cyan;
              ctx.lineWidth = 2.2;
              ctx.beginPath();
              ctx.moveTo(bp.x1, bp.y1);
              ctx.bezierCurveTo(bp.cp1x, bp.cp1y, bp.cp2x, bp.cp2y, bp.x2, bp.y2);
              ctx.stroke();
            }
            // Dashed tangent lines: start -> cp1 and end -> cp2
            ctx.strokeStyle = cyan;
            ctx.lineWidth = 1.2;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(bp.x1, bp.y1);
            ctx.lineTo(bp.cp1x, bp.cp1y);
            ctx.moveTo(bp.x2, bp.y2);
            ctx.lineTo(bp.cp2x, bp.cp2y);
            ctx.stroke();
            ctx.setLineDash([]);

            // Square endpoint handles (start, end)
            const sq = 8;
            [
              { x: bp.x1, y: bp.y1 },
              { x: bp.x2, y: bp.y2 },
            ].forEach((pt) => {
              ctx.fillStyle = '#fff';
              ctx.strokeStyle = cyan;
              ctx.lineWidth = 1.8;
              ctx.fillRect(pt.x - sq / 2, pt.y - sq / 2, sq, sq);
              ctx.strokeRect(pt.x - sq / 2, pt.y - sq / 2, sq, sq);
            });

            // Circular inner control handles (cp1, cp2)
            [
              { x: bp.cp1x, y: bp.cp1y },
              { x: bp.cp2x, y: bp.cp2y },
            ].forEach((pt) => {
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
              ctx.fillStyle = cyan;
              ctx.fill();
              ctx.strokeStyle = '#fff';
              ctx.lineWidth = 1.5;
              ctx.stroke();
            });

            if (isDraggingThisCurve && (Math.abs(dragDx) > 1 || Math.abs(dragDy) > 1)) {
              const activePt =
                engraveDrag.point === 'start'
                  ? { x: bp.x1, y: bp.y1 }
                  : engraveDrag.point === 'cp1'
                    ? { x: bp.cp1x, y: bp.cp1y }
                    : engraveDrag.point === 'cp2'
                      ? { x: bp.cp2x, y: bp.cp2y }
                      : { x: bp.x2, y: bp.y2 };
              const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}sp`;
              const label = `Δx ${fmt(dragDx / ls)} · Δy ${fmt(dragDy / ls)}`;
              ctx.font = '600 10px system-ui, sans-serif';
              const tw = ctx.measureText(label).width;
              const pillW = tw + 12;
              const pillH = 18;
              const pillX = activePt.x - pillW / 2;
              const pillY = activePt.y - pillH - 10;
              ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
              ctx.beginPath();
              if (typeof ctx.roundRect === 'function') {
                ctx.roundRect(pillX, pillY, pillW, pillH, 4);
              } else {
                ctx.rect(pillX, pillY, pillW, pillH);
              }
              ctx.fill();
              ctx.fillStyle = '#38bdf8';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, activePt.x, pillY + pillH / 2);
            }
            ctx.restore();
          }

          // 2. Beam Left/Right Slope & Height Handles
          if (box.kind === 'beam' && box.beamGeometry) {
            const rawBg = box.beamGeometry;
            const isDraggingBeam =
              engraveDrag?.kind === 'beam' &&
              engraveDrag.pageIndex === currentPage &&
              engraveDrag.box === box &&
              dragCurrent;
            const dragDy = isDraggingBeam ? dragCurrent.y - engraveDrag.startY : 0;
            const leftY =
              rawBg.leftY +
              (isDraggingBeam && (engraveDrag.side === 'left' || engraveDrag.side === 'both')
                ? dragDy
                : 0);
            const rightY =
              rawBg.rightY +
              (isDraggingBeam && (engraveDrag.side === 'right' || engraveDrag.side === 'both')
                ? dragDy
                : 0);
            const sq = 9;
            ctx.save();
            if (isDraggingBeam) {
              // Amber dashed reference line at original beam position
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
              ctx.lineWidth = 1.5;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(rawBg.leftX, rawBg.leftY);
              ctx.lineTo(rawBg.rightX, rawBg.rightY);
              ctx.stroke();
              ctx.setLineDash([]);

              ctx.strokeStyle = cyan;
              ctx.lineWidth = Math.max(3, ls * 0.45);
              ctx.beginPath();
              ctx.moveTo(rawBg.leftX, leftY);
              ctx.lineTo(rawBg.rightX, rightY);
              ctx.stroke();
            }
            [
              { x: rawBg.leftX, y: leftY },
              { x: rawBg.rightX, y: rightY },
            ].forEach((pt) => {
              ctx.fillStyle = cyan;
              ctx.strokeStyle = '#fff';
              ctx.lineWidth = 1.5;
              ctx.fillRect(pt.x - sq / 2, pt.y - sq / 2, sq, sq);
              ctx.strokeRect(pt.x - sq / 2, pt.y - sq / 2, sq, sq);
            });
            if (isDraggingBeam && Math.abs(dragDy) > 1) {
              const midX =
                engraveDrag.side === 'left'
                  ? rawBg.leftX
                  : engraveDrag.side === 'right'
                    ? rawBg.rightX
                    : (rawBg.leftX + rawBg.rightX) / 2;
              const midY =
                engraveDrag.side === 'left'
                  ? leftY
                  : engraveDrag.side === 'right'
                    ? rightY
                    : (leftY + rightY) / 2;
              const dySp = dragDy / ls;
              const label = `Δy ${dySp >= 0 ? '+' : ''}${dySp.toFixed(2)}sp`;
              ctx.font = '600 10px system-ui, sans-serif';
              const tw = ctx.measureText(label).width;
              const pillW = tw + 10;
              const pillH = 16;
              ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
              ctx.beginPath();
              if (typeof ctx.roundRect === 'function') {
                ctx.roundRect(midX - pillW / 2, midY - pillH - 10, pillW, pillH, 4);
              } else {
                ctx.rect(midX - pillW / 2, midY - pillH - 10, pillW, pillH);
              }
              ctx.fill();
              ctx.fillStyle = '#38bdf8';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, midX, midY - pillH / 2 - 10);
            }
            ctx.restore();
          }

          // 3. Stem Tip Handle
          if (box.kind === 'stem') {
            const stemX = (box.left + box.right) / 2;
            const isDraggingStem =
              engraveDrag?.kind === 'stem' &&
              engraveDrag.pageIndex === currentPage &&
              engraveDrag.box === box &&
              dragCurrent;
            const dragDy = isDraggingStem ? dragCurrent.y - engraveDrag.startY : 0;
            const isStemDown = box.detail === 'down';
            const origTipY = isStemDown ? box.bottom : box.top;
            const stemTipY = origTipY + dragDy;
            const stemBaseY = isStemDown ? box.top : box.bottom;
            ctx.save();
            if (isDraggingStem) {
              ctx.strokeStyle = cyan;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(stemX, stemTipY);
              ctx.lineTo(stemX, stemBaseY);
              ctx.stroke();

              // Amber dot at original stem tip
              ctx.beginPath();
              ctx.arc(stemX, origTipY, 3, 0, Math.PI * 2);
              ctx.fillStyle = amber;
              ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(stemX, stemTipY, 5, 0, Math.PI * 2);
            ctx.fillStyle = cyan;
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            if (isDraggingStem && Math.abs(dragDy) > 1) {
              const lenDeltaSp = (isStemDown ? dragDy : -dragDy) / ls;
              const label = `ΔL ${lenDeltaSp >= 0 ? '+' : ''}${lenDeltaSp.toFixed(2)}sp`;
              ctx.font = '600 10px system-ui, sans-serif';
              const tw = ctx.measureText(label).width;
              const pillW = tw + 10;
              const pillH = 16;
              ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
              ctx.beginPath();
              if (typeof ctx.roundRect === 'function') {
                ctx.roundRect(stemX - pillW / 2, stemTipY - pillH - 10, pillW, pillH, 4);
              } else {
                ctx.rect(stemX - pillW / 2, stemTipY - pillH - 10, pillW, pillH);
              }
              ctx.fill();
              ctx.fillStyle = '#38bdf8';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, stemX, stemTipY - pillH / 2 - 10);
            }
            ctx.restore();
          }

          // 4. Amber Dashed Anchor Tether Line & (Δx, Δy) Readout Pill
          if (
            box.anchorX !== undefined &&
            box.anchorY !== undefined &&
            box.kind !== 'slur' &&
            box.kind !== 'tie' &&
            box.kind !== 'beam' &&
            box.kind !== 'stem'
          ) {
            const isDraggingOffset =
              engraveDrag?.kind === 'marking-offset' &&
              engraveDrag.pageIndex === currentPage &&
              engraveDrag.box === box &&
              dragCurrent;
            const dragDx = isDraggingOffset ? dragCurrent.x - engraveDrag.startX : 0;
            const dragDy = isDraggingOffset ? dragCurrent.y - engraveDrag.startY : 0;
            const cx = (box.left + box.right) / 2 + dragDx;
            const cy = (box.top + box.bottom) / 2 + dragDy;
            const baseOff = box.offsetStaffSpaces ?? { dx: 0, dy: 0 };
            const off = {
              dx: baseOff.dx + dragDx / ls,
              dy: baseOff.dy + dragDy / ls,
            };
            const hasOffset = Math.abs(off.dx) > 0.01 || Math.abs(off.dy) > 0.01;

            if (hasOffset || isDraggingOffset) {
              ctx.save();
              if (isDraggingOffset) {
                const pad = ls * 0.3;
                ctx.strokeStyle = cyan;
                ctx.lineWidth = 1.5;
                ctx.setLineDash([4, 3]);
                ctx.strokeRect(
                  box.left - pad + dragDx,
                  box.top - pad + dragDy,
                  box.right - box.left + pad * 2,
                  box.bottom - box.top + pad * 2,
                );
              }
              // Amber tether line from original anchor to shifted center
              ctx.strokeStyle = amber;
              ctx.lineWidth = 1.5;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(box.anchorX, box.anchorY);
              ctx.lineTo(cx, cy);
              ctx.stroke();
              ctx.setLineDash([]);

              // Anchor origin dot
              ctx.beginPath();
              ctx.arc(box.anchorX, box.anchorY, 3, 0, Math.PI * 2);
              ctx.fillStyle = amber;
              ctx.fill();

              // Coordinate readout pill (in staff spaces)
              const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}sp`;
              const label = `Δx ${fmt(off.dx)} · Δy ${fmt(off.dy)}`;
              ctx.font = '600 10px system-ui, sans-serif';
              const textW = ctx.measureText(label).width;
              const pillW = textW + 12;
              const pillH = 18;
              const pillX = cx - pillW / 2;
              const pillY = box.top + dragDy - pillH - 6;

              ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
              ctx.beginPath();
              if (typeof ctx.roundRect === 'function') {
                ctx.roundRect(pillX, pillY, pillW, pillH, 4);
              } else {
                ctx.rect(pillX, pillY, pillW, pillH);
              }
              ctx.fill();

              ctx.fillStyle = '#f8fafc';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, cx, pillY + pillH / 2);
              ctx.restore();
            }
          }
        });

        // (e) Live preview for Staff/System Distance drags
        if (
          engraveDrag &&
          engraveDrag.pageIndex === currentPage &&
          dragCurrent &&
          engraveDrag.kind === 'staff-distance'
        ) {
          const deltaPx = dragCurrent.y - engraveDrag.startY;
          const deltaSp = deltaPx / ls;
          const nextTenths = Math.max(10, Math.round(engraveDrag.initialDistance + deltaSp * 10));
          const nextSp = nextTenths / 10;
          const fmtDelta = `${deltaSp >= 0 ? '+' : ''}${deltaSp.toFixed(2)}sp`;
          const label = `${engraveDrag.target === 'system' ? 'System gap' : 'Staff gap'}: ${nextSp.toFixed(1)}sp (Δy ${fmtDelta})`;
          ctx.save();
          ctx.font = '600 10px system-ui, sans-serif';
          const pw = ctx.measureText(label).width + 12;
          const ph = 18;
          const px = marginL + 8;
          const py = dragCurrent.y - 24;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(px, py, pw, ph, 4);
          } else {
            ctx.rect(px, py, pw, ph);
          }
          ctx.fill();
          ctx.fillStyle = '#38bdf8';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, px + pw / 2, py + ph / 2);
          ctx.restore();
        }
      }

      if (isEditMode && markingDropPreview) {
        // A mark being dragged: its outline follows the pointer — or, for one end of a span, a
        // line runs from the end that stays put — and the note or bar it would land on is
        // outlined. Drawn in the same orange as a note being dragged.
        ctx.save();
        ctx.strokeStyle = '#ea580c';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);

        const { offset, fixedEnd, target } = markingDropPreview;

        if (offset) {
          const pad = layoutConfig.staffLineSpacing * 0.3;
          selectedMarkingBoxes?.forEach((box) => {
            ctx.strokeRect(
              box.left - pad + offset.dx,
              box.top - pad + offset.dy,
              box.right - box.left + pad * 2,
              box.bottom - box.top + pad * 2,
            );
          });
        }

        if (fixedEnd && dragCurrent) {
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(fixedEnd.x, fixedEnd.y);
          ctx.lineTo(dragCurrent.x, dragCurrent.y);
          ctx.stroke();
        }

        if (target) {
          ctx.setLineDash([]);
          ctx.lineWidth = 2;
          ctx.fillStyle = 'rgba(234, 88, 12, 0.08)';
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function')
            ctx.roundRect(target.x, target.y, target.w, target.h, 4);
          else ctx.rect(target.x, target.y, target.w, target.h);
          ctx.fill();
          ctx.stroke();
        }

        ctx.restore();
      }

      // The line a selected lettered pedal is held along, drawn under its handles.
      if (isEditMode && spanGuides?.length && markingDrag?.handle !== 'body') {
        ctx.save();
        ctx.strokeStyle = '#2aaa59';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        for (const guide of spanGuides) {
          ctx.beginPath();
          ctx.moveTo(guide.x1, guide.y);
          ctx.lineTo(guide.x2, guide.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // The handles that stretch a selected span, hidden while it is being dragged bodily.
      if (isEditMode && spanHandles && markingDrag?.handle !== 'body') {
        const handleSize = 10;
        ctx.save();
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = '#2aaa59';
        ctx.lineWidth = 1.5;
        [spanHandles.start, spanHandles.end].forEach((h) => {
          if (!h) return;
          ctx.fillRect(h.x - handleSize / 2, h.y - handleSize / 2, handleSize, handleSize);
          ctx.strokeRect(h.x - handleSize / 2, h.y - handleSize / 2, handleSize, handleSize);
        });
        ctx.restore();
      }

      // 2. Draw measure play button on hover
      if (!isPlaying && hoveredMeasure && !isEditMode && !dragStart) {
        const { x, y } = hoveredMeasure;
        const buttonSize = 24;
        const bx = x + 10;
        const by = y + 10;

        ctx.beginPath();
        ctx.arc(bx + buttonSize / 2, by + buttonSize / 2, buttonSize / 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(51, 168, 84, 0.9)';
        ctx.fill();

        ctx.beginPath();
        const tx = bx + buttonSize * 0.35;
        const ty = by + buttonSize * 0.3;
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + buttonSize * 0.4, ty + buttonSize * 0.2);
        ctx.lineTo(tx, ty + buttonSize * 0.4);
        ctx.closePath();
        ctx.fillStyle = 'white';
        ctx.fill();
      }

      // 3. Draw Drag Selection Box
      if (dragStart && dragCurrent && !markingDrag && !isDraggingNote) {
        const dx = dragCurrent.x - dragStart.x;
        const dy = dragCurrent.y - dragStart.y;

        if (Math.sqrt(dx * dx + dy * dy) > 5) {
          const x = Math.min(dragStart.x, dragCurrent.x);
          const y = Math.min(dragStart.y, dragCurrent.y);
          const w = Math.abs(dragCurrent.x - dragStart.x);
          const h = Math.abs(dragCurrent.y - dragStart.y);

          ctx.fillStyle = 'rgba(51, 168, 84, 0.2)';
          ctx.fillRect(x, y, w, h);
          ctx.strokeStyle = '#33a854';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, w, h);
        }
      }

      // 4. Draw Ghost Note (suppressed in Engrave Mode)
      if (ghostNote && layout && isEditMode && !isEngraveMode) {
        const page = layout.pages[currentPage];
        const gn = ghostNote;

        const system = page.systemLayouts.find((s: StaffSystemLayout) =>
          s.staffLayouts.some(
            (st: StaffLayout) =>
              st.partIndex === gn.partIndex &&
              st.staffIndex === gn.staffIndex &&
              st.measureLayouts.some((m) => m.measureIndex === gn.measureIndex),
          ),
        );

        if (system) {
          const staff = system.staffLayouts.find(
            (st: StaffLayout) => st.partIndex === gn.partIndex && st.staffIndex === gn.staffIndex,
          );

          if (staff) {
            const measure = staff.measureLayouts.find(
              (m: MeasureLayout) => m.measureIndex === gn.measureIndex,
            );

            if (measure) {
              const noteLayout = getAllMeasureNoteLayouts(measure).find(
                (nl) =>
                  nl.noteIndex === gn.noteIndex && (nl.voiceIndex || 0) === (gn.voiceIndex || 0),
              );

              if (noteLayout) {
                const ls = layoutConfig.staffLineSpacing;
                const clef =
                  measure.measure.clef || staff.preMeasureLayout.preMeasure.clef || Clef.Treble;

                // On a drum staff the preview is the drum a click would enter: on its own line,
                // with its own head, its stem the way its limb's voice goes, and its name.
                const drumPieces = layout.score
                  ? kitPiecesForPart(layout.score, gn.partIndex)
                  : undefined;
                const drum = drumPieces && kitPieceAtPosition(drumPieces, gn.pitch.midiNumber);
                const lineCount = staff.staff?.lineCount ?? 5;
                const staffPos = drum
                  ? headStaffPosition(new Pitch(drum.staffPosition), clef, lineCount)
                  : gn.pitch.getStaffPosition(clef);
                const vIdx = gn.voiceIndex || 0;
                const isDivisi = vIdx >= DIVISI_VOICE_OFFSET;
                const isOssia = !isDivisi && vIdx >= OSSIA_VOICE_OFFSET;
                const staffMiddleY = isDivisi
                  ? staff.y + staff.staffLineSpacing * 7.5
                  : isOssia
                    ? staff.y - staff.staffLineSpacing * 6.5
                    : staff.y;
                const effectiveLs = isOssia ? ls * 0.75 : ls;
                const y = staffMiddleY - (staffPos * effectiveLs) / 2;
                const x = noteLayout.x;

                ctx.save();
                ctx.globalAlpha = 0.55;
                ctx.fillStyle = '#2aaa59'; // Lighter green ghost note

                ctx.strokeStyle = '#2aaa59';
                drawNoteShape(
                  ctx,
                  x,
                  y,
                  entryDuration?.duration ?? Duration.Quarter,
                  entryDuration?.dotCount ?? 0,
                  effectiveLs,
                  drum && drumPieces && isDrumKit(drumPieces) ? drum.limb === 'hand' : staffPos < 0,
                  drum?.notehead,
                );

                if (drum) {
                  const name =
                    (t as unknown as Record<string, string>)[`drum${drum.unpitched}`] ??
                    `#${drum.unpitched}`;
                  ctx.globalAlpha = 0.9;
                  ctx.font = `600 ${Math.max(10, effectiveLs * 1.15)}px system-ui, sans-serif`;
                  ctx.textBaseline = 'middle';
                  ctx.fillText(name, x + effectiveLs * 1.4, y - effectiveLs * 1.1);
                  ctx.globalAlpha = 0.55;
                }

                // Draw ledger lines
                if (staffPos <= -6 || staffPos >= 6) {
                  const ledgerW = effectiveLs * 1.6;
                  ctx.lineWidth = 1;
                  ctx.strokeStyle = '#2aaa59';
                  ctx.beginPath();

                  if (staffPos <= -6) {
                    for (let p = -6; p >= staffPos; p -= 2) {
                      const ly = staffMiddleY - (p * effectiveLs) / 2;
                      ctx.moveTo(x - ledgerW / 2, ly);
                      ctx.lineTo(x + ledgerW / 2, ly);
                    }
                  } else if (staffPos >= 6) {
                    for (let p = 6; p <= staffPos; p += 2) {
                      const ly = staffMiddleY - (p * effectiveLs) / 2;
                      ctx.moveTo(x - ledgerW / 2, ly);
                      ctx.lineTo(x + ledgerW / 2, ly);
                    }
                  }
                  ctx.stroke();
                }

                ctx.restore();
              }
            }
          }
        }
      }

      // 5. Draw Insertion Point (Drop Target)
      if (dropTarget && isEditMode && isDraggingNote) {
        ctx.save();
        ctx.strokeStyle = '#f9791e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(dropTarget.x, dropTarget.y);
        ctx.lineTo(dropTarget.x, dropTarget.y + dropTarget.height);
        ctx.stroke();

        // Draw small triangles at top and bottom of line
        const triangleSize = 6;
        ctx.fillStyle = '#f9791e';

        // Top triangle
        ctx.beginPath();
        ctx.moveTo(dropTarget.x - triangleSize, dropTarget.y);
        ctx.lineTo(dropTarget.x + triangleSize, dropTarget.y);
        ctx.lineTo(dropTarget.x, dropTarget.y + triangleSize);
        ctx.fill();

        // Bottom triangle
        ctx.beginPath();
        ctx.moveTo(dropTarget.x - triangleSize, dropTarget.y + dropTarget.height);
        ctx.lineTo(dropTarget.x + triangleSize, dropTarget.y + dropTarget.height);
        ctx.lineTo(dropTarget.x, dropTarget.y + dropTarget.height - triangleSize);
        ctx.fill();

        ctx.restore();
      }

      // 6. Draw Blinking Musical Cursor before selected note (suppressed in Engrave Mode)
      if (
        isEditMode &&
        !isEngraveMode &&
        selection.length > 0 &&
        !isFullMeasureSelection &&
        layout
      ) {
        const cursorVisible = Math.floor(Date.now() / CURSOR_BLINK_MS) % 2 === 0;

        if (currentPage < layout.pages.length) {
          const page = layout.pages[currentPage];
          const activeSel = selection[0];

          const system = page.systemLayouts.find((s: StaffSystemLayout) =>
            s.staffLayouts.some(
              (st: StaffLayout) =>
                st.partIndex === activeSel.partIndex &&
                st.staffIndex === activeSel.staffIndex &&
                st.measureLayouts.some((m) => m.measureIndex === activeSel.measureIndex),
            ),
          );

          if (system) {
            const staff = system.staffLayouts.find(
              (st: StaffLayout) =>
                st.partIndex === activeSel.partIndex && st.staffIndex === activeSel.staffIndex,
            );

            if (staff) {
              const measure = staff.measureLayouts.find(
                (m: MeasureLayout) => m.measureIndex === activeSel.measureIndex,
              );

              if (measure) {
                let noteLayout = getAllMeasureNoteLayouts(measure).find(
                  (nl) =>
                    nl.noteIndex === activeSel.noteIndex &&
                    (nl.voiceIndex || 0) === (activeSel.voiceIndex || 0),
                );
                let targetStaff = staff;

                if (!noteLayout) {
                  for (const otherStaff of system.staffLayouts) {
                    if (otherStaff.partIndex !== activeSel.partIndex) continue;
                    const otherMsr = otherStaff.measureLayouts.find(
                      (m) => m.measureIndex === activeSel.measureIndex,
                    );
                    const found = otherMsr
                      ? getAllMeasureNoteLayouts(otherMsr).find(
                          (nl) =>
                            nl.noteIndex === activeSel.noteIndex &&
                            (nl.voiceIndex || 0) === (activeSel.voiceIndex || 0) &&
                            (nl.staffIndex ?? otherStaff.staffIndex) === activeSel.staffIndex,
                        )
                      : undefined;

                    if (found) {
                      noteLayout = found;
                      targetStaff = otherStaff;
                      break;
                    }
                  }
                }

                const ls = layoutConfig.staffLineSpacing;
                const vIdx = activeSel.voiceIndex || 0;
                const isDivisi = vIdx >= DIVISI_VOICE_OFFSET;
                const isOssia = !isDivisi && vIdx >= OSSIA_VOICE_OFFSET;
                const cursorStaffY = isDivisi
                  ? targetStaff.y + targetStaff.staffLineSpacing * 7.5
                  : isOssia
                    ? targetStaff.y - targetStaff.staffLineSpacing * 6.5
                    : targetStaff.y;
                const effectiveLs = isOssia ? ls * 0.75 : ls;
                const cursorX = (noteLayout ? noteLayout.x - ls * 0.8 : measure.x + ls * 1.5) - 3;
                const isTab = targetStaff.staff.clef === Clef.Tab;
                const halfHeight = ((targetStaff.staff.lineCount - 1) / 2) * effectiveLs;
                const cursorTopY = cursorStaffY - (isTab ? halfHeight : 2.5 * effectiveLs);
                const cursorBottomY = cursorStaffY + (isTab ? halfHeight : 2.5 * effectiveLs);

                // On tablature, show which string the next fret number will land on.
                // Without it there is no way to tell where typing a digit will put the note.
                if (isTab && cursorVisible) {
                  const notes = noteLayout?.noteSet.notes ?? [];
                  const index =
                    activeSel.pitchIndex !== undefined && activeSel.pitchIndex >= 0
                      ? activeSel.pitchIndex
                      : 0;
                  const activeString = notes[index]?.string ?? notes[0]?.string ?? 1;
                  const staffPos = staff.staff.lineCount - 1 - 2 * (activeString - 1);
                  const stringY = staff.y - (staffPos * ls) / 2;
                  const bandX = noteLayout ? noteLayout.x : measure.x + ls * 1.5;

                  ctx.save();
                  ctx.fillStyle = '#46c273';
                  ctx.globalAlpha = 0.18;
                  ctx.fillRect(measure.x, stringY - ls * 0.45, measure.width, ls * 0.9);
                  ctx.globalAlpha = 0.9;
                  ctx.fillRect(bandX - ls * 0.55, stringY - ls * 0.5, ls * 1.1, ls);
                  ctx.restore();
                }

                // Only the line blinks; the badge above it stays put.
                ctx.save();
                ctx.globalAlpha = cursorVisible ? 0.85 : 0;
                ctx.strokeStyle = '#46c273'; // Lighter green cursor
                ctx.lineWidth = 2;
                ctx.lineCap = 'round';

                ctx.beginPath();
                ctx.moveTo(cursorX, cursorTopY);
                ctx.lineTo(cursorX, cursorBottomY);
                ctx.stroke();

                // Top & Bottom serif cap ticks
                const capW = ls * 0.35;
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(cursorX - capW, cursorTopY);
                ctx.lineTo(cursorX + capW, cursorTopY);
                ctx.moveTo(cursorX - capW, cursorBottomY);
                ctx.lineTo(cursorX + capW, cursorBottomY);
                ctx.stroke();
                ctx.restore();

                // In insert mode, a tag above the cursor says the music after it will be
                // pushed along rather than overwritten.
                if (isInsertMode && !isTab && selection.length === 1) {
                  ctx.save();
                  ctx.fillStyle = '#f9791e';
                  ctx.font = `bold ${Math.round(ls * 1.05)}px sans-serif`;
                  ctx.textAlign = 'center';
                  ctx.textBaseline = 'alphabetic';
                  ctx.fillText('INS', cursorX, cursorTopY - ls * 0.6);
                  ctx.restore();
                }
              }
            }
          }
        }
      }

      ctx.restore();
    };

    // Redrawn only when something on it moves by itself: every frame while the playback cursor
    // runs, at each blink of the note-entry cursor, and otherwise once, here, when what it shows
    // changes. It used to clear and redraw every frame for good — at a high zoom on a tablet that
    // canvas is thousands of pixels wide, and the redraws took most of every frame.
    const animates = isPlaying && !!audioPlayer;
    const blinks = isEditMode && !isEngraveMode && selection.length > 0 && !isFullMeasureSelection;
    let blinkTimer: number | undefined;

    const cursorOnly =
      animates &&
      selection.length === 0 &&
      !followerState &&
      !dragStart &&
      !isEngraveMode &&
      !hoveredMeasure &&
      !selectedRoadmap &&
      !hoveredRoadmap &&
      !ghostNote &&
      !dropTarget &&
      !(hoveredMarkingBoxes && hoveredMarkingBoxes.length > 0) &&
      !(selectedMarkingBoxes && selectedMarkingBoxes.length > 0) &&
      !markingDrag &&
      !markingDropPreview &&
      !(spanGuides && spanGuides.length > 0) &&
      !spanHandles;

    const computePlaybackCursor = (): { x: number; top: number; bottom: number } | null => {
      if (!isPlaying || !audioPlayer) return null;
      const timings = audioPlayer.getMeasureTimings();
      if (timings.length === 0) return null;

      const latencyOffset = audioPlayer.getVisualLatencyOffset?.() ?? VISUAL_LATENCY_OFFSET;
      const time = Math.max(0, audioPlayer.getCurrentTime() - latencyOffset);
      const currentStartMeasure = timings[0].measureIndex;

      if (lastStartMeasureRef.current !== currentStartMeasure) {
        lastStartMeasureRef.current = currentStartMeasure;
        timingIndexRef.current = 0;
      }

      let timingIdx = Math.min(Math.max(timingIndexRef.current, 0), timings.length - 1);

      if (time < timings[0].startTime) {
        timingIdx = 0;
      } else if (
        time >=
        timings[timings.length - 1].startTime + timings[timings.length - 1].duration
      ) {
        timingIdx = timings.length - 1;
      } else {
        while (
          timingIdx < timings.length - 1 &&
          time >= timings[timingIdx].startTime + timings[timingIdx].duration
        ) {
          timingIdx += 1;
        }
        while (timingIdx > 0 && time < timings[timingIdx].startTime) {
          timingIdx -= 1;
        }
      }

      timingIndexRef.current = timingIdx;
      const activeMeasureTiming = timings[timingIdx];
      if (!activeMeasureTiming) return null;

      const targetPage = measureToPageMap.get(activeMeasureTiming.measureIndex);
      if (targetPage !== currentPage) return null;

      if (activeMeasureTiming.measureIndex !== lastReportedMeasureIndexRef.current) {
        lastReportedMeasureIndexRef.current = activeMeasureTiming.measureIndex;
        const systemKey = pageMeasureSystemKey.get(activeMeasureTiming.measureIndex) || null;

        if (systemKey !== lastReportedSystemKeyRef.current) {
          lastReportedSystemKeyRef.current = systemKey;
          onMeasureChange?.(activeMeasureTiming.measureIndex);
        }
      }

      const geometry = pageMeasureGeometry.get(activeMeasureTiming.measureIndex);
      if (!geometry) return null;

      const nextTiming = timings[timingIdx + 1];
      const x = playbackCursorX(
        geometry,
        activeMeasureTiming,
        time,
        nextTiming && pageMeasureGeometry.get(nextTiming.measureIndex),
      );

      return { x, top: geometry.top, bottom: geometry.bottom };
    };

    const prevCursorByTile: ({ x: number; top: number; bottom: number } | null)[] =
      tileContexts.map(() => null);
    let hadFullDraw = false;

    const draw = () => {
      if (animates && hadFullDraw) {
        const cursor = computePlaybackCursor();

        for (let i = 0; i < tileContexts.length; i++) {
          const { ctx, tile, dpr } = tileContexts[i];
          const prev = prevCursorByTile[i];
          const intersects =
            cursor !== null && cursor.bottom >= tile.y && cursor.top <= tile.y + tile.height;

          if (!prev && !intersects) continue;

          if (cursorOnly) {
            ctx.save();
            ctx.scale(dpr, dpr);
            if (tile.x !== 0 || tile.y !== 0) {
              ctx.translate(-tile.x, -tile.y);
            }
            if (prev) {
              ctx.clearRect(prev.x - 4, prev.top - 2, 8, prev.bottom - prev.top + 4);
            }
            if (intersects && cursor) {
              ctx.beginPath();
              ctx.moveTo(cursor.x, cursor.top);
              ctx.lineTo(cursor.x, cursor.bottom);
              ctx.strokeStyle = '#33a854';
              ctx.lineWidth = 2;
              ctx.stroke();
              prevCursorByTile[i] = cursor;
            } else {
              prevCursorByTile[i] = null;
            }
            ctx.restore();
          } else {
            drawTile(ctx, tile, dpr);
            prevCursorByTile[i] = intersects ? cursor : null;
          }
        }
      } else {
        const cursor = animates ? computePlaybackCursor() : null;

        for (let i = 0; i < tileContexts.length; i++) {
          const { ctx, tile, dpr } = tileContexts[i];
          drawTile(ctx, tile, dpr);
          prevCursorByTile[i] =
            cursor !== null && cursor.bottom >= tile.y && cursor.top <= tile.y + tile.height
              ? cursor
              : null;
        }
        hadFullDraw = true;
      }

      if (animates) {
        animationFrameId = requestAnimationFrame(draw);
      } else if (blinks) {
        // Just past the next flip of `Math.floor(Date.now() / CURSOR_BLINK_MS)`.
        const wait = CURSOR_BLINK_MS - (Date.now() % CURSOR_BLINK_MS) + 5;
        blinkTimer = window.setTimeout(() => {
          animationFrameId = requestAnimationFrame(draw);
        }, wait);
      }
    };

    // Only this first draw is timed: it is the one an edit or a selection change waits for.
    const overlayStart = perfStart();
    draw();
    perfEnd('overlay', overlayStart);

    // Tiles that scrolled near are sharpened, and redrawn, once the scrolling stops.
    let scrollTimer: number | undefined;

    const onScroll = () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        sizeTiles();
        hadFullDraw = false;
        prevCursorByTile.fill(null);
        if (!animates) for (const { ctx, tile, dpr } of tileContexts) drawTile(ctx, tile, dpr);
      }, 120);
    };
    scroller?.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      scroller?.removeEventListener('scroll', onScroll);
      window.clearTimeout(scrollTimer);
      window.clearTimeout(blinkTimer);
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [
    isPlaying,
    audioPlayer,
    currentPage,
    layout,
    measureToPageMap,
    onPageChange,
    selection,
    hoveredMarkingBoxes,
    selectedMarkingBoxes,
    spanHandles,
    markingDrag,
    markingDropPreview,
    spanGuides,
    dragCurrent,
    layoutConfig,
    hoveredMeasure,
    isEditMode,
    isEngraveMode,
    engraveDrag,
    dragStart,
    selectedRoadmap,
    hoveredRoadmap,
    onMeasureChange,
    ghostNote,
    t,
    dropTarget,
    entryDuration,
    isInsertMode,
    isDraggingNote,
    isFullMeasureSelection,
    followerState,
    activeTiles,
    zoomLevel,
    scaleWithCssTransform,
  ]);

  const cssScale = scaleWithCssTransform ? 1 : zoomLevel;

  return (
    <>
      {activeTiles.map((tile) => (
        <canvas
          key={tile.index}
          ref={(el) => {
            if (el) tileCanvasRefs.current.set(tile.index, el);
            else tileCanvasRefs.current.delete(tile.index);
          }}
          style={{
            position: 'absolute',
            top: tile.y * cssScale,
            left: tile.x * cssScale,
            pointerEvents: 'none',
            zIndex: 10,
            width: tile.width * cssScale,
            height: tile.height * cssScale,
          }}
        />
      ))}
    </>
  );
};
