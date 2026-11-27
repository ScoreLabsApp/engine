import { DIVISI_VOICE_OFFSET, OSSIA_VOICE_OFFSET } from '@scorelabs/core';
import { useRef } from 'react';

import { AudioPlayer } from '../../audio/AudioPlayer';
import { LayoutConfig } from '../../layouts/LayoutConfig';
import { getAllMeasureNoteLayouts } from '../../layouts/MeasureLayout';
import { ScoreLayout } from '../../layouts/ScoreLayout';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Duration } from '../../models/types';
import { MarkingBox, MarkingSelection } from '../../rendering/Markings';
import { isPenGhostTap, isPenPitchDrag } from '../pen/penEvents';
import { trackEditorAction, trackNoteEntry } from '../services/analytics';
import { canvasEventPageCoords } from '../utils/canvasBackingScale';
import {
  addDrumToChord,
  enterDrum,
  insertDrum,
  kitPieceAtPosition,
  kitPiecesForPart,
} from '../utils/drumEntry';
import { enterNote, nextEntrySlot } from '../utils/noteEntry';
import { getNoteFromScore, moveNotes, playSelectedNote } from '../utils/scoreUtils';
import {
  sameNotePosition,
  selectMeasureRange,
  selectNoteRange,
  selectStaff,
} from '../utils/selectRange';
import { EngraveDrag, MarkingDrag, NoteSelection, SelectedRoadmap, ToolState } from './types';

interface InteractionHandlersProps {
  score: Score;
  onUpdateScore: ((newScore: Score) => void) | undefined;
  layout: ScoreLayout | null;
  currentPage: number;
  layoutConfig: LayoutConfig;
  selection: NoteSelection[];
  setSelection: React.Dispatch<React.SetStateAction<NoteSelection[]>>;
  toolState: ToolState;
  activeVoice: number;
  isPlaying?: boolean;
  isPaused?: boolean;
  audioPlayer: AudioPlayer | undefined;
  setIsFullMeasureSelection: (val: boolean) => void;
  isFullMeasureSelection: boolean;

  dragStart: { x: number; y: number } | null;
  setDragStart: (val: { x: number; y: number } | null) => void;
  dragCurrent: { x: number; y: number } | null;
  setDragCurrent: (val: { x: number; y: number } | null) => void;

  draggedNote: NoteSelection | null;
  setDraggedNote: (val: NoteSelection | null) => void;
  draggedNotePitch: Pitch | null;
  setDraggedNotePitch: (val: Pitch | null) => void;

  /**
   * A mark being dragged: by one of a span's end handles, or bodily to another note or bar.
   * `pageIndex` is where the drag began, whose coordinates the pointer is read in.
   */
  markingDrag: MarkingDrag | null;
  setMarkingDrag: (val: MarkingDrag | null) => void;
  /**
   * What pressing on a piece of a mark takes hold of: the whole mark, one end of a span (a
   * lettered pedal's `Ped.` or its release), or nothing, for a mark that cannot be dragged.
   */
  markingGrip: (box: MarkingBox, pageIndex: number) => MarkingDrag['handle'] | null;
  /** Whether a point is on the dashed line drawn along a selected lettered pedal. */
  isOnSpanGuide: (x: number, y: number, pageIndex: number) => boolean;
  /** Show what pressing here would do: move a mark, or stretch one end of a span. */
  setCanvasCursor: (cursor: string) => void;
  /** Drop the dragged mark where the pointer was let go. */
  onDropMarking: (
    drag: MarkingDrag,
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => void;

  selectedRoadmap?: SelectedRoadmap | null;
  setSelectedRoadmap?: (val: SelectedRoadmap | null) => void;
  setHoveredRoadmap?: (val: SelectedRoadmap | null) => void;

  hoveredMeasure?: { index: number; x: number; y: number; height: number } | null;
  setHoveredMeasure: (val: { index: number; x: number; y: number; height: number } | null) => void;

  /** The selected mark — a dynamic, hairpin, slur, lyric… — if any. */
  selectedMarking: MarkingSelection | null;
  /** Select the mark a click landed on (resolved to the whole of it), or clear it. */
  onSelectMarking: (box: MarkingBox | null) => void;
  setHoveredMarking: (box: MarkingBox | null) => void;
  /** The mark drawn under a point, from where the renderer actually put it. */
  findMarkingAt: (x: number, y: number, pageIndex: number) => MarkingBox | null;
  /** Where the selected hairpin, ottava or slur's end handles are drawn on a page. */
  getSpanHandles: (
    pageIndex: number,
  ) => { start?: { x: number; y: number }; end?: { x: number; y: number } } | null;
  /** Open the editor for a mark that has one; false when it has none. */
  onEditMarking?: (box: MarkingBox) => boolean;
  onOpenMovementDialog?: (measureIndex?: number) => void;
  setIsScoreInfoDialogOpen: (val: boolean) => void;
  setIsTempoDialogOpen: (val: boolean, target?: 'global' | number) => void;
  setShowChordDialog: (val: boolean) => void;
  setIsKeyDialogOpen: (val: boolean) => void;
  setIsTimeDialogOpen: (val: boolean) => void;
  setIsClefDialogOpen: (val: boolean) => void;
  onPlay?: (startMeasure?: number) => void;

  findNoteAt: (x: number, y: number, pageIndex?: number) => NoteSelection | null;
  findNotesInRect: (
    rect: { x: number; y: number; w: number; h: number },
    pageIndex?: number,
  ) => NoteSelection[];
  findRoadmapDirectionAt?: (
    x: number,
    y: number,
    pageIndex?: number,
  ) => { measureIndex: number; text: string } | null;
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
  findInstrumentNameAt?: (
    x: number,
    y: number,
    pageIndex?: number,
  ) => { partIndex: number; staffIndex: number } | null;
  findMeasureHeaderAt?: (
    x: number,
    y: number,
    pageIndex?: number,
  ) => { measureIndex: number; partIndex: number; staffIndex: number } | null;
  /** On touch/stylus, tapping a second bar's header while a single bar is selected extends the range without Shift. */
  extendMeasureRangeOnHeaderTap?: boolean;
  onInstruments?: () => void;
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
  dropTarget: {
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    noteIndex: number;
    x: number;
    y: number;
    height: number;
  } | null;
  setDropTarget: (
    val: {
      partIndex: number;
      staffIndex: number;
      measureIndex: number;
      noteIndex: number;
      x: number;
      y: number;
      height: number;
    } | null,
  ) => void;
  isDraggingNote: boolean;
  setIsDraggingNote: (val: boolean) => void;
  isAnnotationMode?: boolean;
  onAddAnnotation?: (measureUuid: string) => void;
  isEditMode?: boolean;
  isEngraveMode?: boolean;
  engraveDrag?: EngraveDrag | null;
  setEngraveDrag?: (val: EngraveDrag | null) => void;
  getSelectedMarkingBoxes?: (pageIndex: number) => MarkingBox[];
  onCommitEngraveDrag?: (drag: EngraveDrag, to: { x: number; y: number }) => void;
  onGhostNoteChange?: (
    val: {
      partIndex: number;
      staffIndex: number;
      measureIndex: number;
      noteIndex: number;
      voiceIndex: number;
      pitch: Pitch;
    } | null,
  ) => void;
  /** The note a click would enter, as previewed while hovering — what a stylus tap enters. */
  ghostNote?: {
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    noteIndex: number;
    voiceIndex: number;
    pitch: Pitch;
  } | null;
  /**
   * The note just entered while the cursor has moved past it. Clicking at its position adds to
   * the chord, as clicking the selected note does, without selecting it first.
   */
  typedNote?: NoteSelection | null;
  /** Called after a click enters a note, with where it went and where the cursor moved on to. */
  onNoteEntered?: (entered: NoteSelection, cursor: NoteSelection) => void;
}

/** `insertDrum` with `enterDrum`'s options, so a click picks between them by mode. */
const insertDrumAt: typeof enterDrum = (score, sel, piece, pieces, duration, dotCount, opts) =>
  insertDrum(score, sel, piece, pieces, duration, dotCount, opts?.tieOverBarline ?? true);

export function useCanvasInteraction(props: InteractionHandlersProps) {
  const {
    score,
    onUpdateScore,
    layout,
    currentPage,
    layoutConfig,
    selection,
    setSelection,
    toolState,
    activeVoice,
    isPlaying,
    isPaused,
    audioPlayer,
    setIsFullMeasureSelection,
    dragStart,
    setDragStart,
    dragCurrent,
    setDragCurrent,
    draggedNote,
    setDraggedNote,
    draggedNotePitch,
    setDraggedNotePitch,
    markingDrag,
    setMarkingDrag,
    onDropMarking,
    markingGrip,
    isOnSpanGuide,
    setCanvasCursor,
    selectedRoadmap: _selectedRoadmap,
    setSelectedRoadmap,
    setHoveredRoadmap,
    hoveredMeasure,
    setHoveredMeasure,
    selectedMarking,
    onSelectMarking,
    setHoveredMarking,
    findMarkingAt,
    getSpanHandles,
    onEditMarking,
    onOpenMovementDialog,
    setIsScoreInfoDialogOpen,
    setIsTempoDialogOpen,
    setShowChordDialog,
    setIsKeyDialogOpen,
    setIsTimeDialogOpen,
    setIsClefDialogOpen,
    onPlay,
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
    extendMeasureRangeOnHeaderTap = false,
    onInstruments,
    findInsertionPointAt,
    dropTarget,
    setDropTarget,
    setIsDraggingNote,
    isAnnotationMode,
    // Bar comments are now made from the review panel; the callback stays in the interface.
    onAddAnnotation: _onAddAnnotation,
    isEditMode,
    isEngraveMode = false,
    engraveDrag = null,
    setEngraveDrag,
    getSelectedMarkingBoxes,
    onCommitEngraveDrag,
    onGhostNoteChange,
    ghostNote,
    isFullMeasureSelection,
    typedNote,
    onNoteEntered,
  } = props;

  /** Whether a click at `target` acts on it straight away: it is selected, or was just typed. */
  const isArmed = (target: NoteSelection) =>
    selection.some((s) => sameNotePosition(s, target)) ||
    (!!typedNote && sameNotePosition(typedNote, target));

  const wasSelectedOnMouseDownRef = useRef(false);
  // A stylus held on a note: the drag changes its pitch only, never its place in the bar.
  const pitchOnlyDragRef = useRef(false);
  // A stylus tap on the hover ghost: it enters that note, not whatever note is near it.
  const ghostTapRef = useRef<NonNullable<typeof ghostNote> | null>(null);
  const measurePlayButtonClickedRef = useRef(false);
  const instrumentNameClickedRef = useRef(false);
  // Where a Shift+Click range starts: the note or measure last picked by a plain click.
  const rangeAnchorRef = useRef<{ sel: NoteSelection; measure: boolean } | null>(null);

  const setRangeAnchor = (sel: NoteSelection, measure = false) => {
    rangeAnchorRef.current = { sel, measure };
  };

  /**
   * Shift+Click: select everything from the anchor to `target` — whole measures when the
   * anchor was a measure, otherwise the notes in between. Returns false when there is
   * nothing selected to extend from.
   */
  const selectRangeTo = (target: NoteSelection): boolean => {
    if (selection.length === 0) return false;

    const stored = rangeAnchorRef.current;
    const anchor =
      stored && selection.some((s) => sameNotePosition(s, stored.sel))
        ? stored
        : { sel: selection[0], measure: isFullMeasureSelection };
    rangeAnchorRef.current = anchor;

    if (anchor.measure) {
      setSelection(selectMeasureRange(score, anchor.sel.measureIndex, target.measureIndex));
      setIsFullMeasureSelection(true);
    } else {
      setSelection(selectNoteRange(score, anchor.sel, target));
      setIsFullMeasureSelection(false);
    }
    return true;
  };

  const cleanupDrag = () => {
    setMarkingDrag(null);
    setEngraveDrag?.(null);
    setDragStart(null);
    setDragCurrent(null);
    setDraggedNote(null);
    setDraggedNotePitch(null);
    setDropTarget(null);
    setIsDraggingNote(false);
    pitchOnlyDragRef.current = false;
    ghostTapRef.current = null;
  };

  /**
   * Which of a selected span's end handles a point is on. Generous, at a staff space and a
   * bit either way: the handles are small, and a missed grab moves the whole span instead.
   */
  const nearSpanHandle = (
    handles: { start?: { x: number; y: number }; end?: { x: number; y: number } },
    x: number,
    y: number,
  ): 'start' | 'end' | null => {
    const reach = Math.max(10, layoutConfig.staffLineSpacing * 1.2);
    const near = (p?: { x: number; y: number }) =>
      !!p && Math.abs(x - p.x) < reach && Math.abs(y - p.y) < reach;
    return near(handles.start) ? 'start' : near(handles.end) ? 'end' : null;
  };

  const findMeasureAt = (
    x: number,
    y: number,
    pageIdx: number,
  ): { index: number; x: number; y: number; height: number } | null => {
    if (!layout || pageIdx >= layout.pages.length) return null;
    const page = layout.pages[pageIdx];
    if (!page) return null;

    for (const system of page.systemLayouts) {
      if (y >= system.y && y <= system.y + system.height) {
        for (const staff of system.staffLayouts) {
          for (const measure of staff.measureLayouts) {
            if (x >= measure.x && x <= measure.x + measure.width) {
              return {
                index: measure.measureIndex,
                x: measure.x,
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

  const isPointInMeasurePlayButton = (
    px: number,
    py: number,
    measure: { x: number; y: number },
  ): boolean => {
    // Play button is drawn centered at (measure.x + 22, measure.y + 22) with radius 12.
    // Use an 18px hit radius for easy clicking.
    const btnX = measure.x + 22;
    const btnY = measure.y + 22;
    const hitRadius = 18;
    const dx = px - btnX;
    const dy = py - btnY;
    return dx * dx + dy * dy <= hitRadius * hitRadius;
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== undefined && e.button !== 0) return;
    pitchOnlyDragRef.current = isPenPitchDrag(e.nativeEvent);
    ghostTapRef.current = null;
    const canvas = e.currentTarget;

    if (isPenGhostTap(e.nativeEvent) && ghostNote && isEditMode && !isPlaying) {
      // Nothing is picked up or selected on the way down: the release enters the ghost note.
      ghostTapRef.current = ghostNote;
      const at = canvasEventPageCoords(canvas, e.clientX, e.clientY);
      setDragStart(at);
      return;
    }

    const pageIdxAttr = canvas.getAttribute('data-page-index');
    const pIdx = pageIdxAttr !== null ? parseInt(pageIdxAttr) : currentPage;

    const { x, y } = canvasEventPageCoords(canvas, e.clientX, e.clientY);

    // Check measure hover play button click in view mode. Reviewing has no play buttons.
    if (!isEditMode && !isAnnotationMode && !isPlaying && onPlay) {
      const targetMeasure = findMeasureAt(x, y, pIdx) || hoveredMeasure;

      if (targetMeasure && isPointInMeasurePlayButton(x, y, targetMeasure)) {
        measurePlayButtonClickedRef.current = true;
        onPlay(targetMeasure.index);
        cleanupDrag();
        return;
      }
    }

    // Check Roadmap direction click (Segno, Coda) immediately on MouseDown
    const roadmapHit = findRoadmapDirectionAt ? findRoadmapDirectionAt(x, y, pIdx) : null;

    if (roadmapHit) {
      if (setSelectedRoadmap) setSelectedRoadmap(roadmapHit);
      onSelectMarking(null);
      setSelection([]);
      setIsFullMeasureSelection(false);
      cleanupDrag();
      return;
    }

    // Check instrument name click next to the system
    const instrumentHit = findInstrumentNameAt ? findInstrumentNameAt(x, y, pIdx) : null;

    if (instrumentHit) {
      instrumentNameClickedRef.current = true;
      if (setSelectedRoadmap) setSelectedRoadmap(null);
      onSelectMarking(null);
      if (onGhostNoteChange) onGhostNoteChange(null);

      if (e.metaKey || e.ctrlKey) {
        const staffSel = selectStaff(score, instrumentHit.partIndex);
        const isPartSelected = selection.some((s) => s.partIndex === instrumentHit.partIndex);

        if (isPartSelected) {
          setSelection((prev) => prev.filter((s) => s.partIndex !== instrumentHit.partIndex));
        } else {
          setSelection((prev) => [...prev, ...staffSel]);
        }
      } else if (e.shiftKey && rangeAnchorRef.current) {
        const anchorPart = rangeAnchorRef.current.sel.partIndex;
        const targetPart = instrumentHit.partIndex;
        const startPart = Math.min(anchorPart, targetPart);
        const endPart = Math.max(anchorPart, targetPart);
        const rangeSel: NoteSelection[] = [];

        for (let p = startPart; p <= endPart; p++) {
          rangeSel.push(...selectStaff(score, p));
        }
        setSelection(rangeSel);
      } else {
        const newSel = selectStaff(score, instrumentHit.partIndex);
        setSelection(newSel);
        if (newSel.length > 0) {
          setRangeAnchor(newSel[0]);
        }
      }

      setIsFullMeasureSelection(false);
      cleanupDrag();
      return;
    }

    if (isEngraveMode && isEditMode && layout && setEngraveDrag) {
      const ls = layoutConfig.staffLineSpacing;
      const reach = Math.max(10, ls * 1.15);
      const selBoxes = getSelectedMarkingBoxes?.(pIdx) ?? [];

      // 1. Check 4 Bezier handles (start, cp1, cp2, end) on selected slur/tie
      for (const box of selBoxes) {
        if ((box.kind === 'slur' || box.kind === 'tie') && box.bezierPoints) {
          const bp = box.bezierPoints;
          const pts: { point: 'cp1' | 'cp2' | 'start' | 'end'; x: number; y: number }[] = [
            { point: 'cp1', x: bp.cp1x, y: bp.cp1y },
            { point: 'cp2', x: bp.cp2x, y: bp.cp2y },
            { point: 'start', x: bp.x1, y: bp.y1 },
            { point: 'end', x: bp.x2, y: bp.y2 },
          ];
          const hitPt = pts.find((p) => Math.hypot(x - p.x, y - p.y) <= reach);

          if (hitPt) {
            setEngraveDrag({
              kind: 'bezier',
              point: hitPt.point,
              box,
              pageIndex: pIdx,
              startX: x,
              startY: y,
            });
            setDragStart({ x, y });
            setDragCurrent({ x, y });
            return;
          }
        }

        // 2. Check Beam left/right handles on selected beam
        if (box.kind === 'beam' && box.beamGeometry) {
          const bg = box.beamGeometry;

          if (Math.hypot(x - bg.leftX, y - bg.leftY) <= reach) {
            setEngraveDrag({
              kind: 'beam',
              side: 'left',
              box,
              pageIndex: pIdx,
              startX: x,
              startY: y,
            });
            setDragStart({ x, y });
            setDragCurrent({ x, y });
            return;
          }
          if (Math.hypot(x - bg.rightX, y - bg.rightY) <= reach) {
            setEngraveDrag({
              kind: 'beam',
              side: 'right',
              box,
              pageIndex: pIdx,
              startX: x,
              startY: y,
            });
            setDragStart({ x, y });
            setDragCurrent({ x, y });
            return;
          }
        }

        // 3. Check Stem tip handle on selected stem
        if (box.kind === 'stem') {
          const stemX = (box.left + box.right) / 2;
          const tipY = box.detail === 'down' ? box.bottom : box.top;

          if (Math.hypot(x - stemX, y - tipY) <= reach) {
            setEngraveDrag({
              kind: 'stem',
              box,
              pageIndex: pIdx,
              startX: x,
              startY: y,
            });
            setDragStart({ x, y });
            setDragCurrent({ x, y });
            return;
          }
        }
      }

      // 4. Check Horizontal Note-Column Spacing Ruler handles above active measure
      const page = layout.pages[pIdx];
      const activeMeasureIdx = selection[0]?.measureIndex ?? selBoxes[0]?.measureIndex;

      if (page && activeMeasureIdx !== undefined) {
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

            if (Math.abs(y - rulerY) <= 14 && x >= ml.x - 14 && x <= ml.x + ml.width + 14) {
              const hitNl = [...ml.noteLayouts]
                .filter((nl) => Math.abs(x - nl.x) <= 14)
                .sort((a, b) => Math.abs(x - a.x) - Math.abs(x - b.x))[0];

              if (hitNl) {
                const onsetKey = String(hitNl.noteIndex);
                setEngraveDrag({
                  kind: 'column-spacing',
                  partIndex: staffWithMeasure.partIndex,
                  staffIndex: staffWithMeasure.staffIndex,
                  measureIndex: ml.measureIndex,
                  onsetKey,
                  pageIndex: pIdx,
                  startX: x,
                  initialOverride: ml.measure.columnSpacingOverrides?.[onsetKey] ?? 0,
                });
                setDragStart({ x, y });
                setDragCurrent({ x, y });
                return;
              }
            }
            break;
          }
        }
      }

      // 5. Check Left-Margin Vertical Staff/System Spacing Handles
      if (page) {
        for (let sysIdx = 0; sysIdx < page.systemLayouts.length; sysIdx++) {
          const system = page.systemLayouts[sysIdx];
          const topStaff = system.staffLayouts[0];
          const systemLeftX = topStaff?.measureLayouts[0]?.x ?? layoutConfig.marginLeft;
          const sysHandleX = Math.max(14, systemLeftX - 22);
          const firstMeasureIdx = topStaff?.measureLayouts[0]?.measureIndex ?? 0;

          if (Math.abs(x - sysHandleX) <= 14 && Math.abs(y - system.y) <= 12) {
            const prevSys = sysIdx > 0 ? page.systemLayouts[sysIdx - 1] : undefined;
            const defaultSystemDistTenths = prevSys
              ? Math.max(10, Math.round(((system.y - (prevSys.y + prevSys.height)) / ls) * 10))
              : Math.max(10, Math.round((system.y / ls) * 10));
            setEngraveDrag({
              kind: 'staff-distance',
              target: 'system',
              partIndex: 0,
              staffIndex: 0,
              measureIndex: firstMeasureIdx,
              pageIndex: pIdx,
              startY: y,
              initialDistance:
                score.measureMetadata[firstMeasureIdx]?.topSystemDistance ??
                defaultSystemDistTenths,
            });
            setDragStart({ x, y });
            setDragCurrent({ x, y });
            return;
          }

          for (let sIdx = 1; sIdx < system.staffLayouts.length; sIdx++) {
            const prevStaff = system.staffLayouts[sIdx - 1];
            const currStaff = system.staffLayouts[sIdx];
            const midY = (prevStaff.y + ls * 4 + currStaff.y) / 2;
            const mIdx = currStaff.measureLayouts[0]?.measureIndex ?? firstMeasureIdx;

            if (Math.abs(x - sysHandleX) <= 14 && Math.abs(y - midY) <= 12) {
              const defaultStaffDistTenths = Math.max(
                10,
                Math.round(((currStaff.y - prevStaff.y - 4 * ls) / ls) * 10),
              );
              setEngraveDrag({
                kind: 'staff-distance',
                target: 'staff',
                partIndex: currStaff.partIndex,
                staffIndex: currStaff.staffIndex,
                measureIndex: mIdx,
                pageIndex: pIdx,
                startY: y,
                initialDistance:
                  currStaff.measureLayouts[0]?.measure.staffDistance ?? defaultStaffDistTenths,
              });
              setDragStart({ x, y });
              setDragCurrent({ x, y });
              return;
            }
          }
        }
      }

      // 6. Check clicking any Marking (including beams, stems, slurs, ties, dynamics, etc.)
      const marking = findMarkingAt(x, y, pIdx);

      if (marking) {
        if (setSelectedRoadmap) setSelectedRoadmap(null);
        onSelectMarking(marking);
        cleanupDrag();

        if (marking.kind === 'beam' && marking.beamGeometry) {
          const bg = marking.beamGeometry;
          const distLeft = Math.abs(x - bg.leftX);
          const distRight = Math.abs(x - bg.rightX);
          const side: 'left' | 'right' | 'both' =
            distLeft < ls * 1.5 ? 'left' : distRight < ls * 1.5 ? 'right' : 'both';
          setEngraveDrag({
            kind: 'beam',
            side,
            box: marking,
            pageIndex: pIdx,
            startX: x,
            startY: y,
          });
        } else if (marking.kind === 'stem') {
          setEngraveDrag({
            kind: 'stem',
            box: marking,
            pageIndex: pIdx,
            startX: x,
            startY: y,
          });
        } else if (marking.kind === 'slur' || marking.kind === 'tie') {
          setEngraveDrag({
            kind: 'bezier',
            point: 'cp1',
            box: marking,
            pageIndex: pIdx,
            startX: x,
            startY: y,
          });
        } else {
          setEngraveDrag({
            kind: 'marking-offset',
            box: marking,
            pageIndex: pIdx,
            startX: x,
            startY: y,
          });
        }
        setDragStart({ x, y });
        setDragCurrent({ x, y });
        return;
      }

      // 7. Clicking/dragging a notehead in Engrave Mode selects it AND starts a horizontal column-spacing drag
      const foundNote = findNoteAt(x, y, pIdx);

      if (foundNote) {
        if (setSelectedRoadmap) setSelectedRoadmap(null);
        onSelectMarking(null);

        const isSelected = selection.some(
          (s) =>
            s.partIndex === foundNote.partIndex &&
            s.staffIndex === foundNote.staffIndex &&
            s.measureIndex === foundNote.measureIndex &&
            s.noteIndex === foundNote.noteIndex &&
            s.voiceIndex === foundNote.voiceIndex,
        );

        if (e.shiftKey) {
          if (!selectRangeTo(foundNote)) {
            setIsFullMeasureSelection(false);
            setSelection([foundNote]);
            setRangeAnchor(foundNote);
          }
        } else if (e.metaKey || e.ctrlKey) {
          setIsFullMeasureSelection(false);
          setSelection((prev) => {
            const exists = prev.some(
              (s) =>
                s.partIndex === foundNote.partIndex &&
                s.staffIndex === foundNote.staffIndex &&
                s.measureIndex === foundNote.measureIndex &&
                s.noteIndex === foundNote.noteIndex &&
                s.voiceIndex === foundNote.voiceIndex,
            );
            return exists
              ? prev.filter(
                  (s) =>
                    !(
                      s.partIndex === foundNote.partIndex &&
                      s.staffIndex === foundNote.staffIndex &&
                      s.measureIndex === foundNote.measureIndex &&
                      s.noteIndex === foundNote.noteIndex &&
                      s.voiceIndex === foundNote.voiceIndex
                    ),
                )
              : [...prev, foundNote];
          });
        } else {
          setIsFullMeasureSelection(false);
          setSelection([foundNote]);
          setRangeAnchor(foundNote);
        }

        if (!((e.metaKey || e.ctrlKey) && isSelected)) {
          playSelectedNote(score, foundNote, audioPlayer);
        }

        cleanupDrag();
        const onsetKey = String(foundNote.noteIndex);
        const targetMeasure =
          score.parts[foundNote.partIndex]?.staves[foundNote.staffIndex]?.measures[
            foundNote.measureIndex
          ];
        setEngraveDrag({
          kind: 'column-spacing',
          partIndex: foundNote.partIndex,
          staffIndex: foundNote.staffIndex,
          measureIndex: foundNote.measureIndex,
          onsetKey,
          pageIndex: pIdx,
          startX: x,
          initialOverride: targetMeasure?.columnSpacingOverrides?.[onsetKey] ?? 0,
        });
        setDragStart({ x, y });
        setDragCurrent({ x, y });
        return;
      }

      const staffHit = findStaffHit(x, y, pIdx);

      if (staffHit) {
        const msr =
          score.parts[staffHit.partIndex]?.staves[staffHit.staffIndex]?.measures[
            staffHit.measureIndex
          ];
        const hitVoiceOffset = staffHit.voiceOffset ?? 0;
        const targetVoices =
          hitVoiceOffset === DIVISI_VOICE_OFFSET
            ? msr?.divisiVoices
            : hitVoiceOffset === OSSIA_VOICE_OFFSET
              ? msr?.ossiaVoices
              : msr?.voices;
        const newSel: NoteSelection[] = [];

        if (targetVoices) {
          targetVoices.forEach((v, vIdx) =>
            v.forEach((_, nIdx) =>
              newSel.push({
                partIndex: staffHit.partIndex,
                staffIndex: staffHit.staffIndex,
                measureIndex: staffHit.measureIndex,
                noteIndex: nIdx,
                voiceIndex: hitVoiceOffset + vIdx,
              }),
            ),
          );
        }
        if (newSel.length === 0) {
          newSel.push({
            partIndex: staffHit.partIndex,
            staffIndex: staffHit.staffIndex,
            measureIndex: staffHit.measureIndex,
            noteIndex: 0,
            voiceIndex: hitVoiceOffset,
          });
        }
        setSelection(newSel);
        setIsFullMeasureSelection(false);
        setRangeAnchor(newSel[0], true);
        onSelectMarking(null);
        cleanupDrag();
        return;
      }
    }

    if (isEditMode) {
      // The ends of a selected hairpin, ottava or slur can be dragged onto other notes.
      const handles = selectedMarking ? getSpanHandles(pIdx) : null;

      if (handles && selectedMarking) {
        const handle = nearSpanHandle(handles, x, y);

        if (handle) {
          setMarkingDrag({ handle, pageIndex: pIdx });
          setDragStart({ x, y });
          setDragCurrent({ x, y });
          return;
        }
      }

      // Everything on the page that is not a note — dynamics, hairpins, articulations, words,
      // lyrics, pedalling, tempo… — is found where the renderer actually drew it. Words above
      // the staff sit where a click would otherwise add a ledger-line pitch, so marks are
      // claimed before the staff is. A curve's box covers the notes it arches over, though, so
      // a click on one of those notes is still the note's.
      const marking = findMarkingAt(x, y, pIdx);

      if (marking && !(marking.path && findNoteAt(x, y, pIdx))) {
        if (setSelectedRoadmap) setSelectedRoadmap(null);
        onSelectMarking(marking);
        cleanupDrag();

        // Pressed and dragged, the mark moves to the note (or bar) it is let go over — or,
        // for a lettered pedal's sign, that end of the pedal does.
        const grip = markingGrip(marking, pIdx);

        if (grip) {
          setMarkingDrag({ handle: grip, pageIndex: pIdx });
          setDragStart({ x, y });
        }
        return;
      }

      // The dashed line along a selected lettered pedal carries the whole pedal.
      if (selectedMarking && isOnSpanGuide(x, y, pIdx)) {
        cleanupDrag();
        setMarkingDrag({ handle: 'body', pageIndex: pIdx });
        setDragStart({ x, y });
        return;
      }
    }

    if (isEditMode && layout && layoutConfig.scoreType === 'chordChart') {
      let clickedMeasure: { measureIndex: number; partIndex: number; staffIndex: number } | null =
        null;
      const page = layout.pages[pIdx];

      if (page) {
        for (const system of page.systemLayouts) {
          if (y >= system.y && y <= system.y + system.height) {
            for (const staff of system.staffLayouts) {
              for (const measure of staff.measureLayouts) {
                if (x >= measure.x && x <= measure.x + measure.width) {
                  clickedMeasure = {
                    measureIndex: measure.measureIndex,
                    partIndex: staff.partIndex,
                    staffIndex: staff.staffIndex,
                  };
                  break;
                }
              }
              if (clickedMeasure) break;
            }
          }
          if (clickedMeasure) break;
        }
      }
      if (clickedMeasure) {
        const found = {
          partIndex: clickedMeasure.partIndex,
          staffIndex: clickedMeasure.staffIndex,
          measureIndex: clickedMeasure.measureIndex,
          noteIndex: 0,
          voiceIndex: 0,
        };

        if (!e.shiftKey || !selectRangeTo(found)) {
          setSelection([found]);
          setIsFullMeasureSelection(true);
          setRangeAnchor(found, true);
        }
        setDragStart({ x, y });
        return;
      }
    }

    if (isEditMode) {
      const found = findNoteAt(x, y, pIdx);

      if (found) {
        const ns = getNoteFromScore(score, found);

        if (ns && !ns.isRest) {
          // Select on MouseDown to support both clicking and dragging
          const isSelected = selection.some(
            (s) =>
              s.partIndex === found.partIndex &&
              s.staffIndex === found.staffIndex &&
              s.measureIndex === found.measureIndex &&
              s.noteIndex === found.noteIndex &&
              s.voiceIndex === found.voiceIndex &&
              s.pitchIndex === found.pitchIndex,
          );

          wasSelectedOnMouseDownRef.current = isSelected;

          if (e.shiftKey) {
            if (!selectRangeTo(found)) {
              setSelection([found]);
              setRangeAnchor(found);
            }
          } else if (!isSelected) {
            if (e.metaKey || e.ctrlKey) {
              setSelection((prev) => [...prev, found]);
            } else {
              setSelection([found]);
              setIsFullMeasureSelection(false);
              setRangeAnchor(found);
            }
          }

          if (!((e.metaKey || e.ctrlKey) && isSelected)) {
            playSelectedNote(score, found, audioPlayer);
          }

          setDraggedNote(found);
          const targetNote =
            found.pitchIndex !== undefined &&
            found.pitchIndex >= 0 &&
            found.pitchIndex < ns.notes.length
              ? ns.notes[found.pitchIndex]
              : ns.notes[0];
          setDraggedNotePitch(targetNote.pitch ?? null);
          setDragStart({ x, y });
          return;
        }
      }
    }

    setDragStart({ x, y });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isPlaying) return;
    const canvas = e.currentTarget;
    const pageIdxAttr = canvas.getAttribute('data-page-index');
    const pIdx = pageIdxAttr !== null ? parseInt(pageIdxAttr) : currentPage;

    const { x, y } = canvasEventPageCoords(canvas, e.clientX, e.clientY);

    if (dragStart) {
      const dx = x - dragStart.x;
      const dy = y - dragStart.y;

      if (dragCurrent || Math.sqrt(dx * dx + dy * dy) > 2) {
        setDragCurrent({ x, y });
      }

      if (draggedNote) {
        const dx = x - dragStart.x;
        const dy = y - dragStart.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 5) {
          setIsDraggingNote(true);
        }

        // Horizontal Drag: Find Insertion Point
        const insertion =
          !pitchOnlyDragRef.current && (Math.abs(dx) > 15 || Math.abs(dy) > 30)
            ? findInsertionPointAt(x, y, pIdx)
            : null;
        setDropTarget(insertion);

        // Only update pitch if we are NOT moving the note to a new rhythmic position
        if (!insertion) {
          const draggedVoiceOffset =
            (draggedNote.voiceIndex || 0) >= DIVISI_VOICE_OFFSET
              ? DIVISI_VOICE_OFFSET
              : (draggedNote.voiceIndex || 0) >= OSSIA_VOICE_OFFSET
                ? OSSIA_VOICE_OFFSET
                : 0;
          // A pitch-only drag reads the staff straight above or below where it started, so a
          // pen drifting sideways stays on the note's own bar.
          const hitX = pitchOnlyDragRef.current ? dragStart.x : x;
          const hit = findStaffHit(hitX, y, pIdx, draggedVoiceOffset);

          if (
            hit &&
            hit.partIndex === draggedNote.partIndex &&
            hit.staffIndex === draggedNote.staffIndex
          ) {
            if (
              !draggedNotePitch ||
              hit.pitch.midiNumber !== draggedNotePitch.midiNumber ||
              hit.pitch.step !== draggedNotePitch.step ||
              hit.pitch.alter !== draggedNotePitch.alter
            ) {
              setDraggedNotePitch(hit.pitch);
              if (audioPlayer) {
                audioPlayer.playPitch(hit.pitch, undefined, score.parts[hit.partIndex].instrument);
              }
            }
          }
        }
        return;
      }
    } else {
      const foundMeasure = findMeasureAt(x, y, pIdx);
      setHoveredMeasure(foundMeasure);
      const hovered = isEditMode ? findMarkingAt(x, y, pIdx) : null;
      setHoveredMarking(hovered);

      // The pointer says what pressing would do: stretch an end, or move the mark.
      const handles = isEditMode && selectedMarking ? getSpanHandles(pIdx) : null;
      const grip = hovered ? markingGrip(hovered, pIdx) : null;
      setCanvasCursor(
        (handles && nearSpanHandle(handles, x, y)) || grip === 'start' || grip === 'end'
          ? 'ew-resize'
          : grip === 'body' || (isEditMode && isOnSpanGuide(x, y, pIdx))
            ? 'move'
            : 'pointer',
      );
      if (findRoadmapDirectionAt && setHoveredRoadmap) {
        setHoveredRoadmap(findRoadmapDirectionAt(x, y, pIdx));
      }

      // Preview the note a click would enter: at the cursor, or stacked on the note just typed.
      if (
        isEditMode &&
        !isEngraveMode &&
        onGhostNoteChange &&
        selection.length > 0 &&
        !isFullMeasureSelection
      ) {
        const hit = findStaffHit(x, y, pIdx);
        const candidates = [selection[0], ...(typedNote ? [typedNote] : [])];

        for (const activeSel of candidates) {
          const activeVoiceOffset =
            (activeSel.voiceIndex || 0) >= DIVISI_VOICE_OFFSET
              ? DIVISI_VOICE_OFFSET
              : (activeSel.voiceIndex || 0) >= OSSIA_VOICE_OFFSET
                ? OSSIA_VOICE_OFFSET
                : 0;

          if (
            !hit ||
            !layout ||
            hit.partIndex !== activeSel.partIndex ||
            hit.staffIndex !== activeSel.staffIndex ||
            hit.measureIndex !== activeSel.measureIndex ||
            (hit.voiceOffset ?? 0) !== activeVoiceOffset
          ) {
            continue;
          }

          const page = layout.pages[pIdx];
          const system = page.systemLayouts.find((s) =>
            s.staffLayouts.some(
              (st) =>
                st.partIndex === hit.partIndex &&
                st.staffIndex === hit.staffIndex &&
                st.measureLayouts.some((m) => m.measureIndex === hit.measureIndex),
            ),
          );
          const staff = system?.staffLayouts.find(
            (st) => st.partIndex === hit.partIndex && st.staffIndex === hit.staffIndex,
          );
          const measure = staff?.measureLayouts.find((m) => m.measureIndex === hit.measureIndex);
          if (!measure) continue;

          const noteLayout = getAllMeasureNoteLayouts(measure).find(
            (nl) =>
              nl.noteIndex === activeSel.noteIndex &&
              (nl.voiceIndex || 0) === (activeSel.voiceIndex || 0),
          );
          const ls = layoutConfig.staffLineSpacing;
          const noteX = noteLayout ? noteLayout.x : measure.x + ls * 1.5;

          if (Math.abs(x - noteX) <= ls * 3) {
            onGhostNoteChange({
              partIndex: activeSel.partIndex,
              staffIndex: activeSel.staffIndex,
              measureIndex: activeSel.measureIndex,
              noteIndex: activeSel.noteIndex,
              voiceIndex: activeSel.voiceIndex ?? 0,
              pitch: hit.pitch,
            });
            return;
          }
        }
        onGhostNoteChange(null);
      }
    }
  };

  const checkTempoHit = (x: number, y: number, pIdx: number): 'global' | number | null => {
    if (!layout || !layout.pages[pIdx]) return null;
    const page = layout.pages[pIdx];
    const ls = layoutConfig.staffLineSpacing;

    // 1. Check global score tempo (only on first system of first page)
    if (pIdx === 0 && page.systemLayouts.length > 0) {
      const system = page.systemLayouts[0];
      const staff = system.staffLayouts[0];

      if (staff) {
        const tempoX = staff.x - (layoutConfig.clefWidth || 30) + 10;
        const tempoY = staff.y - ls * 5;

        if (x >= tempoX - 10 && x <= tempoX + ls * 10 && y >= tempoY - ls && y <= tempoY + ls * 2) {
          return 'global';
        }
      }
    }

    // 2. Check measure-specific tempo markings
    for (const system of page.systemLayouts) {
      const topStaff = system.staffLayouts[0];
      if (!topStaff) continue;
      for (let i = 0; i < topStaff.measureLayouts.length; i++) {
        const ml = topStaff.measureLayouts[i];

        if (score.measureMetadata[ml.measureIndex]?.tempo) {
          const isFirstInSystem = i === 0;
          const tempoX = ml.x - (isFirstInSystem ? topStaff.preMeasureLayout.width : 0);
          const tempoY = topStaff.y - ls * 5;

          if (
            x >= tempoX - 10 &&
            x <= tempoX + ls * 10 &&
            y >= tempoY - ls * 2 &&
            y <= tempoY + ls * 2
          ) {
            return ml.measureIndex;
          }
        }
      }
    }
    return null;
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const canvas = e.currentTarget;
    const pageIdxAttr = canvas.getAttribute('data-page-index');
    const pIdx = pageIdxAttr !== null ? parseInt(pageIdxAttr) : currentPage;

    const { x, y } = canvasEventPageCoords(canvas, e.clientX, e.clientY);

    if (measurePlayButtonClickedRef.current) {
      measurePlayButtonClickedRef.current = false;
      cleanupDrag();
      return;
    }

    if (instrumentNameClickedRef.current) {
      instrumentNameClickedRef.current = false;
      cleanupDrag();
      return;
    }

    if (draggedNote && draggedNotePitch) {
      const dx = x - dragStart!.x;
      const dy = y - dragStart!.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Only update the score if the note was actually moved
      const originalNoteSet = getNoteFromScore(score, draggedNote);
      const originalPitch = originalNoteSet?.notes[draggedNote.pitchIndex ?? 0]?.pitch;
      const pitchChanged =
        originalPitch &&
        (originalPitch.midiNumber !== draggedNotePitch.midiNumber ||
          originalPitch.step !== draggedNotePitch.step ||
          originalPitch.alter !== draggedNotePitch.alter);

      if (dist > 5 && onUpdateScore) {
        if (dropTarget) {
          // Horizontal Move
          const sources = selection.length > 0 ? selection : [draggedNote];
          const newScore = moveNotes(score, sources, dropTarget, layoutConfig.isFreeStyle);
          onUpdateScore(newScore);
          trackNoteEntry('canvas_drag', 'note');
        } else if (pitchChanged) {
          // Vertical Move (Pitch)
          const ns = getNoteFromScore(score, draggedNote);

          if (ns) {
            const updatedNoteSet = ns.withPitch(draggedNotePitch, draggedNote.pitchIndex);
            const newScore = score.replaceNote(
              draggedNote.partIndex,
              draggedNote.staffIndex,
              draggedNote.measureIndex,
              draggedNote.noteIndex,
              updatedNoteSet,
              draggedNote.voiceIndex || 0,
            );
            onUpdateScore(newScore);
            trackNoteEntry('canvas_drag', 'pitch_change');
          }
        }
      } else if (dist <= 5) {
        // It was a click, not a drag.
        // Shift: the range was already selected at MouseDown.
        // Cmd/Ctrl: toggle — a note that was already selected at MouseDown comes OFF
        // (one that was not was added at MouseDown).
        // Plain: select ONLY this note.
        if (e.shiftKey) {
          // Nothing to do.
        } else if (e.metaKey || e.ctrlKey) {
          if (wasSelectedOnMouseDownRef.current) {
            setSelection((prev) =>
              prev.filter(
                (s) =>
                  !(
                    s.partIndex === draggedNote.partIndex &&
                    s.staffIndex === draggedNote.staffIndex &&
                    s.measureIndex === draggedNote.measureIndex &&
                    s.noteIndex === draggedNote.noteIndex &&
                    s.voiceIndex === draggedNote.voiceIndex &&
                    s.pitchIndex === draggedNote.pitchIndex
                  ),
              ),
            );
          }
        } else {
          setSelection([draggedNote]);
          setIsFullMeasureSelection(false);
          setRangeAnchor(draggedNote);
        }
        onSelectMarking(null);
      }

      cleanupDrag();
      return;
    }

    if (!dragStart) {
      cleanupDrag();
      return;
    }

    // Chord Chart mode: measure selection is already fully handled by the mousedown
    // handler (setSelection + setIsFullMeasureSelection). None of the generic
    // note-click/drag-select logic below applies to chord-chart measure clicks, so skip
    // it entirely — otherwise it overwrites the measure selection on every click.
    if (layoutConfig.scoreType === 'chordChart') {
      cleanupDrag();
      return;
    }

    // Engrave Mode direct-manipulation drag commit on release
    if (engraveDrag) {
      if (dragCurrent && Math.hypot(x - dragStart.x, y - dragStart.y) >= 2) {
        onCommitEngraveDrag?.(engraveDrag, { x, y });
      }
      cleanupDrag();
      return;
    }

    // A mark dragged by its body or one of its ends. A press that did not move was only a
    // click — it selected the mark, and there is nothing to drop.
    if (markingDrag) {
      if (dragCurrent && Math.hypot(x - dragStart.x, y - dragStart.y) >= 3) {
        onDropMarking(markingDrag, dragStart, { x, y });
      }
      cleanupDrag();
      return;
    }

    const dx = x - dragStart.x;
    const dy = y - dragStart.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < 5) {
      // Check measure hover play button click on mouse release as fallback
      if (!isEditMode && !isAnnotationMode && !isPlaying && onPlay) {
        const targetMeasure = findMeasureAt(x, y, pIdx) || hoveredMeasure;

        if (targetMeasure && isPointInMeasurePlayButton(x, y, targetMeasure)) {
          onPlay(targetMeasure.index);
          cleanupDrag();
          return;
        }
      }

      // Reviewing, a click on a note selects it, and a click on the bar around the notes selects
      // every note of that bar on that staff: the review panel then comments on, highlights or
      // crosses out what is selected. It used to open a bar-comment dialog, which a click that
      // only just missed a notehead opened by surprise.
      if (isAnnotationMode && layout && !isEditMode && !findNoteAt(x, y, pIdx)) {
        const hit = findStaffHit(x, y, pIdx);
        const page = layout.pages[pIdx];
        const staff = hit
          ? page?.systemLayouts
              .flatMap((system) => system.staffLayouts)
              .find(
                (st) =>
                  st.partIndex === hit.partIndex &&
                  st.staffIndex === hit.staffIndex &&
                  st.measureLayouts.some((m) => m.measureIndex === hit.measureIndex),
              )
          : undefined;
        const measure = staff?.measureLayouts.find((m) => m.measureIndex === hit?.measureIndex);

        if (hit && measure) {
          setSelection(
            measure.noteLayouts.map((nl) => ({
              partIndex: hit.partIndex,
              staffIndex: hit.staffIndex,
              measureIndex: hit.measureIndex,
              noteIndex: nl.noteIndex,
              voiceIndex: nl.voiceIndex,
            })),
          );
          onSelectMarking(null);
        } else {
          setSelection([]);
        }
        cleanupDrag();
        return;
      }

      const chord = findChordAt(x, y, pIdx);

      if (chord) {
        if (isEditMode) {
          setSelection([chord]);
          setShowChordDialog(true);
        }
        cleanupDrag();
        return;
      }

      // Score Info / Cover Page Click (supports page 0 and page 1+ when a cover page precedes music)
      if (layout && pIdx >= 0 && pIdx < layout.pages.length) {
        const page = layout.pages[pIdx];

        if (page.isCoverPage) {
          if (isEditMode) setIsScoreInfoDialogOpen(true);
          cleanupDrag();
          return;
        }

        const ty = page.titleY;
        const sy = page.subtitleY;
        const cy = page.composerY;
        const ly = page.lyricistY;
        const copyY = page.copyrightY;
        const tx = page.width / 2;
        const marginR = layoutConfig.marginRight || 40;
        const marginL = layoutConfig.marginLeft || 40;
        const cx = page.width - marginR;

        if (ty !== undefined && Math.abs(y - ty) < 35 && Math.abs(x - tx) < 250) {
          if (isEditMode) setIsScoreInfoDialogOpen(true);
          cleanupDrag();
          return;
        }
        if (sy !== undefined && Math.abs(y - sy) < 18 && Math.abs(x - tx) < 200) {
          if (isEditMode) setIsScoreInfoDialogOpen(true);
          cleanupDrag();
          return;
        }
        if (page.dateY !== undefined && Math.abs(y - page.dateY) < 15 && Math.abs(x - tx) < 150) {
          if (isEditMode) setIsScoreInfoDialogOpen(true);
          cleanupDrag();
          return;
        }
        if (cy !== undefined && Math.abs(y - cy) < 18 && x > cx - 200 && x < cx + 20) {
          if (isEditMode) setIsScoreInfoDialogOpen(true);
          cleanupDrag();
          return;
        }
        if (ly !== undefined && Math.abs(y - ly) < 15 && x > marginL - 20 && x < marginL + 180) {
          if (isEditMode) setIsScoreInfoDialogOpen(true);
          cleanupDrag();
          return;
        }
        if (copyY !== undefined && Math.abs(y - copyY) < 15 && Math.abs(x - tx) < 250) {
          if (isEditMode) setIsScoreInfoDialogOpen(true);
          cleanupDrag();
          return;
        }

        // Tempo Click
        const tempoHitTarget = checkTempoHit(x, y, pIdx);

        if (tempoHitTarget !== null) {
          if (isEditMode) setIsTempoDialogOpen(true, tempoHitTarget);
          cleanupDrag();
          return;
        }
      }

      // Movement Header Click (on any page)
      if (
        layout &&
        layout.pages[pIdx]?.movementHeader &&
        layout.pages[pIdx].movementHeaderY !== undefined
      ) {
        const mPage = layout.pages[pIdx];
        const mhy = mPage.movementHeaderY!;
        const tx = mPage.width / 2;

        if (Math.abs(y - mhy) < 35 && Math.abs(x - tx) < 200) {
          if (isEditMode) {
            const firstMeasureIdx =
              mPage.systemLayouts[0]?.staffLayouts[0]?.measureLayouts[0]?.measureIndex;
            onOpenMovementDialog?.(firstMeasureIdx);
          }
          cleanupDrag();
          return;
        }
      }

      const ghostTap = ghostTapRef.current;
      const found = ghostTap ? null : findNoteAt(x, y, pIdx);

      // Tapping the bar-number / measure-header strip directly above a system's top staff selects
      // that full measure in one tap (when no notehead or marking occupies that spot). On touch or
      // stylus, tapping a second measure's header while a single measure is selected extends the
      // measure range without requiring Shift.
      if (isEditMode && !found && !e.metaKey && !e.ctrlKey && findMeasureHeaderAt) {
        const headerHit = findMeasureHeaderAt(x, y, pIdx);

        if (headerHit) {
          const targetMeasure = headerHit.measureIndex;
          const selectedMeasures = new Set(selection.map((s) => s.measureIndex));
          const storedAnchor = rangeAnchorRef.current;

          if (e.shiftKey && selection.length > 0) {
            const anchorMeasure = storedAnchor?.sel.measureIndex ?? selection[0].measureIndex;
            const rangeSel = selectMeasureRange(score, anchorMeasure, targetMeasure);
            setSelection(rangeSel);
            setIsFullMeasureSelection(true);
          } else if (
            extendMeasureRangeOnHeaderTap &&
            isFullMeasureSelection &&
            selectedMeasures.size === 1 &&
            !selectedMeasures.has(targetMeasure)
          ) {
            const anchorMeasure =
              storedAnchor?.measure && storedAnchor.sel
                ? storedAnchor.sel.measureIndex
                : selection[0].measureIndex;
            const rangeSel = selectMeasureRange(score, anchorMeasure, targetMeasure);
            setSelection(rangeSel);
            setIsFullMeasureSelection(true);
          } else {
            const singleBarSel = selectMeasureRange(score, targetMeasure, targetMeasure);
            setSelection(singleBarSel);
            setIsFullMeasureSelection(true);
            if (singleBarSel.length > 0) {
              setRangeAnchor(singleBarSel[0], true);
            }
          }

          if (setSelectedRoadmap) setSelectedRoadmap(null);
          onSelectMarking(null);
          onGhostNoteChange?.(null);
          trackEditorAction('select_measure', 'canvas_double_click');
          cleanupDrag();
          return;
        }
      }

      // Convert Rest to Note on click (with lenient vertical search for ledger positions)
      if (isEditMode && !e.shiftKey && !e.metaKey && !e.ctrlKey && onUpdateScore) {
        let conversionTarget = found;
        const staffHit = findStaffHit(x, y, pIdx);
        // A stylus tap on the ghost enters the ghost exactly as shown — its slot and its pitch —
        // even if the nib landed a step off it.
        const hit = ghostTap
          ? {
              partIndex: ghostTap.partIndex,
              staffIndex: ghostTap.staffIndex,
              measureIndex: ghostTap.measureIndex,
              pitch: ghostTap.pitch,
              voiceOffset: staffHit?.voiceOffset,
            }
          : staffHit;

        if (ghostTap) {
          conversionTarget = {
            partIndex: ghostTap.partIndex,
            staffIndex: ghostTap.staffIndex,
            measureIndex: ghostTap.measureIndex,
            noteIndex: ghostTap.noteIndex,
            voiceIndex: ghostTap.voiceIndex,
          };
        }

        if (!ghostTap && hit && layout && (!found || !getNoteFromScore(score, found)?.isRest)) {
          // If direct click missed a rest, check horizontally in the measure.
          // Also look for the nearest selected non-rest note (for chord addition via ghost note).
          const page = layout.pages[pIdx];
          const system = page.systemLayouts.find((s) =>
            s.staffLayouts.some(
              (st) =>
                st.partIndex === hit.partIndex &&
                st.staffIndex === hit.staffIndex &&
                st.measureLayouts.some((m) => m.measureIndex === hit.measureIndex),
            ),
          );
          const staff = system?.staffLayouts.find(
            (st) => st.partIndex === hit.partIndex && st.staffIndex === hit.staffIndex,
          );
          const measure = staff?.measureLayouts.find((m) => m.measureIndex === hit.measureIndex);

          if (measure) {
            const hitVoiceOffset = hit.voiceOffset ?? 0;
            const targetNoteLayouts =
              hitVoiceOffset === DIVISI_VOICE_OFFSET
                ? (measure.divisiMeasureLayout?.noteLayouts ?? [])
                : hitVoiceOffset === OSSIA_VOICE_OFFSET
                  ? (measure.ossiaMeasureLayout?.noteLayouts ?? [])
                  : measure.noteLayouts;

            const searchRadiusX = Math.max(20, layoutConfig.staffLineSpacing * 3);
            let minDistXRest = searchRadiusX;
            let minDistXSelected = searchRadiusX;
            let bestSelectedTarget: typeof conversionTarget = null;

            for (const nl of targetNoteLayouts) {
              const dx = Math.abs(nl.x - x);
              const nlSel = {
                partIndex: hit.partIndex,
                staffIndex: hit.staffIndex,
                measureIndex: hit.measureIndex,
                noteIndex: nl.noteIndex,
                voiceIndex: nl.voiceIndex,
              };
              const noteSet = getNoteFromScore(score, nlSel);

              if (!found && noteSet && noteSet.isRest && dx < minDistXRest) {
                minDistXRest = dx;
                conversionTarget = nlSel;
              } else if (noteSet && !noteSet.isRest && dx < minDistXSelected && isArmed(nlSel)) {
                minDistXSelected = dx;
                bestSelectedTarget = nlSel;
              }
            }

            // Only use the selected note target if no rest was found closer
            if (!conversionTarget && bestSelectedTarget) {
              conversionTarget = bestSelectedTarget;
            }
          }
        }

        if (conversionTarget) {
          if (!isArmed(conversionTarget)) {
            // First click: Just move selection / cursor to this position without adding a note!
            setSelection([conversionTarget]);
            playSelectedNote(score, conversionTarget, audioPlayer);
            onSelectMarking(null);
            cleanupDrag();
            return;
          }

          const noteSet = getNoteFromScore(score, conversionTarget);

          // On a drum staff a click enters the drum written where it lands, with its head and
          // in its limb's voice — the same entry the drum keys make.
          const drumPieces = hit ? kitPiecesForPart(score, hit.partIndex) : undefined;
          const drum = drumPieces && hit && kitPieceAtPosition(drumPieces, hit.pitch.midiNumber);

          if (drumPieces && drum && noteSet) {
            if (toolState.isInsertMode || noteSet.isRest) {
              const enter = toolState.isInsertMode ? insertDrumAt : enterDrum;
              const result = enter(
                score,
                conversionTarget,
                drum,
                drumPieces,
                toolState.duration as Duration,
                toolState.dotCount,
                { tieOverBarline: !layoutConfig.isFreeStyle },
              );
              onUpdateScore(result.score);
              setSelection([result.cursor]);
              onNoteEntered?.(result.entered, result.cursor);
              trackNoteEntry('canvas_mouse', 'note');
            } else {
              const added = addDrumToChord(score, conversionTarget, drum, drumPieces);

              if (added) {
                onUpdateScore(added.score);
                trackNoteEntry('canvas_mouse', 'chord');
                // Building a chord on the note just entered leaves the cursor where it is.
                if (typedNote && sameNotePosition(typedNote, conversionTarget)) {
                  onNoteEntered?.(added.entered, selection[0]);
                } else {
                  setSelection([conversionTarget]);
                }
              }
            }
            audioPlayer?.playDrum(drum.unpitched);
            onGhostNoteChange?.(null);
            cleanupDrag();
            return;
          }

          if (noteSet && noteSet.isRest && hit) {
            const accidental = toolState.accidental || undefined;
            const pitched = noteSet
              .withRest(false)
              .withPitch(hit.pitch)
              .applyAccidental(accidental);
            const toolDuration = toolState.duration as Duration;

            // Overwriting lands at the chosen duration, tied over the barline if it has to be,
            // and the cursor moves on like typing does — so the next click enters the next note.
            let entered: NoteSelection = conversionTarget;
            let cursor: NoteSelection;
            let newScore: Score;

            if (toolState.isInsertMode) {
              const next = nextEntrySlot(
                score.insertNote(
                  conversionTarget.partIndex,
                  conversionTarget.staffIndex,
                  conversionTarget.measureIndex,
                  conversionTarget.noteIndex,
                  pitched.withDuration(toolDuration, toolState.dotCount),
                  conversionTarget.voiceIndex || 0,
                  !layoutConfig.isFreeStyle,
                ),
                conversionTarget,
              );
              newScore = next.score;
              cursor = next.sel;
            } else {
              const result = enterNote(
                score,
                conversionTarget,
                pitched,
                toolDuration,
                toolState.dotCount,
                { tieOverBarline: !layoutConfig.isFreeStyle },
              );
              newScore = result.score;
              entered = result.entered;
              cursor = result.cursor;
            }

            onUpdateScore(newScore);
            trackNoteEntry('canvas_mouse', 'note');
            if (audioPlayer)
              audioPlayer.playPitch(
                pitched.notes[0]?.pitch ?? hit.pitch,
                undefined,
                score.parts[hit.partIndex].instrument,
              );
            setSelection([cursor]);
            onGhostNoteChange?.(null);
            onNoteEntered?.(entered, cursor);
            cleanupDrag();
            return;
          }

          // Add pitch to a selected non-rest note (create a chord)
          if (noteSet && !noteSet.isRest && hit) {
            if (isArmed(conversionTarget)) {
              const chordAccidental = toolState.accidental || undefined;
              const newNote = new Note(
                noteSet.duration,
                hit.pitch,
                false,
                noteSet.dotCount,
              ).applyAccidental(chordAccidental);
              const soundPitch = newNote.pitch || hit.pitch;

              // Check that this pitch is not already in the noteset
              const pitchAlreadyPresent = noteSet.notes.some(
                (n) => n.pitch && n.pitch.midiNumber === soundPitch.midiNumber,
              );

              if (!pitchAlreadyPresent) {
                const updatedNoteSet = noteSet.withNotes([...noteSet.notes, newNote]);
                const newScore = score.replaceNote(
                  conversionTarget.partIndex,
                  conversionTarget.staffIndex,
                  conversionTarget.measureIndex,
                  conversionTarget.noteIndex,
                  updatedNoteSet,
                  conversionTarget.voiceIndex || 0,
                );
                onUpdateScore(newScore);
                trackNoteEntry('canvas_mouse', 'chord');
                if (audioPlayer)
                  audioPlayer.playPitch(
                    soundPitch,
                    undefined,
                    score.parts[hit.partIndex].instrument,
                  );

                // Building a chord on the note just entered leaves the cursor where it is.
                if (typedNote && sameNotePosition(typedNote, conversionTarget)) {
                  const added = getNoteFromScore(newScore, conversionTarget)?.notes.findIndex(
                    (n) => n.pitch?.midiNumber === soundPitch.midiNumber,
                  );
                  onNoteEntered?.(
                    { ...conversionTarget, pitchIndex: added !== -1 ? added : undefined },
                    selection[0],
                  );
                } else {
                  setSelection([conversionTarget]);
                }
                cleanupDrag();
                return;
              }
            }
          }
        }
      }

      // Marks are claimed on MouseDown, so a click that gets this far is on a note or the staff.
      if (setSelectedRoadmap) setSelectedRoadmap(null);
      onSelectMarking(null);

      if (e.shiftKey) {
        if (found && !selectRangeTo(found)) {
          setIsFullMeasureSelection(false);
          setSelection([found]);
          setRangeAnchor(found);
        }
      } else if (e.metaKey || e.ctrlKey) {
        if (found) {
          setIsFullMeasureSelection(false);
          setSelection((prev) => {
            const exists = prev.some(
              (s) =>
                s.partIndex === found.partIndex &&
                s.staffIndex === found.staffIndex &&
                s.measureIndex === found.measureIndex &&
                s.noteIndex === found.noteIndex &&
                s.voiceIndex === found.voiceIndex,
            );
            return exists
              ? prev.filter(
                  (s) =>
                    !(
                      s.partIndex === found.partIndex &&
                      s.staffIndex === found.staffIndex &&
                      s.measureIndex === found.measureIndex &&
                      s.noteIndex === found.noteIndex &&
                      s.voiceIndex === found.voiceIndex
                    ),
                )
              : [...prev, found];
          });
        }
      } else {
        setIsFullMeasureSelection(false);
        setSelection(found ? [found] : []);
        if (found) setRangeAnchor(found);
        if (!found && onGhostNoteChange) {
          onGhostNoteChange(null);
        }
      }

      if (found && !draggedNote) {
        const wasDeselected =
          (e.metaKey || e.ctrlKey) &&
          selection.some(
            (s) =>
              s.partIndex === found.partIndex &&
              s.staffIndex === found.staffIndex &&
              s.measureIndex === found.measureIndex &&
              s.noteIndex === found.noteIndex &&
              s.voiceIndex === found.voiceIndex,
          );

        if (!wasDeselected) {
          playSelectedNote(score, found, audioPlayer);
        }
      }

      if (!found && onUpdateScore) {
        const hit = findStaffHit(x, y, pIdx);

        if (hit) {
          if (isPaused && onPlay) {
            onPlay(hit.measureIndex);
            cleanupDrag();
            return;
          }

          if (!e.shiftKey) {
            const msr =
              score.parts[hit.partIndex]?.staves[hit.staffIndex]?.measures[hit.measureIndex];
            const hitVoiceOffset = hit.voiceOffset ?? 0;
            const targetVoices =
              hitVoiceOffset === DIVISI_VOICE_OFFSET
                ? msr?.divisiVoices
                : hitVoiceOffset === OSSIA_VOICE_OFFSET
                  ? msr?.ossiaVoices
                  : msr?.voices;
            const newSel: NoteSelection[] = [];

            if (targetVoices) {
              targetVoices.forEach((v, vIdx) =>
                v.forEach((_, nIdx) =>
                  newSel.push({
                    partIndex: hit.partIndex,
                    staffIndex: hit.staffIndex,
                    measureIndex: hit.measureIndex,
                    noteIndex: nIdx,
                    voiceIndex: hitVoiceOffset + vIdx,
                  }),
                ),
              );
            }
            if (newSel.length === 0) {
              newSel.push({
                partIndex: hit.partIndex,
                staffIndex: hit.staffIndex,
                measureIndex: hit.measureIndex,
                noteIndex: 0,
                voiceIndex: hitVoiceOffset,
              });
            }
            setSelection(newSel);
            setIsFullMeasureSelection(false);
            setRangeAnchor(newSel[0], true);
          } else if (selection.length > 0) {
            // MEASURE RANGE SELECTION
            const stored = rangeAnchorRef.current;
            const anchor =
              stored && selection.some((s) => sameNotePosition(s, stored.sel))
                ? stored.sel
                : selection[0];
            const newSel = selectMeasureRange(score, anchor.measureIndex, hit.measureIndex);

            if (newSel.length > 0) {
              rangeAnchorRef.current = { sel: anchor, measure: true };
              setSelection(newSel);
              setIsFullMeasureSelection(true);
            }
          } else {
            // ORIGINAL INSERT NOTE LOGIC (Shift+Click on empty staff when nothing is selected)
            const hitVoiceOffset = hit.voiceOffset ?? 0;
            const targetVoice = hitVoiceOffset > 0 ? hitVoiceOffset : activeVoice;
            const hitMeasure =
              score.parts[hit.partIndex].staves[hit.staffIndex].measures[hit.measureIndex];
            const accidental = toolState.accidental || undefined;
            const newNote = new Note(toolState.duration, hit.pitch, false, 0)
              .applyAccidental(accidental)
              .withGrace(toolState.isGrace)
              .withCue(toolState.isCue)
              .withAccidentalDisplay(
                accidental && toolState.isCautionaryAccidental
                  ? { cautionary: true, parenthesized: true }
                  : undefined,
              )
              .withColor(toolState.color);
            const noteSet = new NoteSet([newNote]);

            // Find which note/rest the user clicked on to replace it
            const selectionInMeasure = findNoteAt(x, y, pIdx);

            let finalScore: Score;

            if (selectionInMeasure && selectionInMeasure.measureIndex === hit.measureIndex) {
              // Replace the existing note/rest at that position
              finalScore = toolState.isInsertMode
                ? score.insertNote(
                    hit.partIndex,
                    hit.staffIndex,
                    hit.measureIndex,
                    selectionInMeasure.noteIndex,
                    noteSet,
                    targetVoice,
                    !layoutConfig.isFreeStyle,
                  )
                : score.replaceNote(
                    hit.partIndex,
                    hit.staffIndex,
                    hit.measureIndex,
                    selectionInMeasure.noteIndex,
                    noteSet,
                    targetVoice,
                    !!layoutConfig.isFreeStyle,
                  );
            } else {
              // Fallback: Append/Set if nothing found (existing behavior but safer)
              const existingVoice = hitMeasure.getVoice(targetVoice) ?? [];
              const newMeasure = hitMeasure.withVoice(targetVoice, [...existingVoice, noteSet]);
              finalScore = score.replaceMeasure(
                hit.partIndex,
                hit.staffIndex,
                hit.measureIndex,
                newMeasure,
                !layoutConfig.isFreeStyle,
              );
            }
            onUpdateScore(finalScore);
            trackNoteEntry('canvas_mouse', 'note');
            setIsFullMeasureSelection(false);
            if (audioPlayer)
              audioPlayer.playPitch(
                newNote.pitch || hit.pitch,
                undefined,
                score.parts[hit.partIndex].instrument,
              );
          }
        }
      }
    } else {
      const sx = Math.min(dragStart.x, x);
      const sy = Math.min(dragStart.y, y);
      const sw = Math.abs(x - dragStart.x);
      const sh = Math.abs(y - dragStart.y);
      const foundNotes = findNotesInRect({ x: sx, y: sy, w: sw, h: sh }, pIdx);

      if (e.shiftKey) {
        setSelection((prev) => [
          ...prev,
          ...foundNotes.filter((fn) => !prev.some((p) => p.noteIndex === fn.noteIndex)),
        ]);
      } else {
        setSelection(foundNotes);
      }
    }

    cleanupDrag();
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const pageIdxAttr = canvas.getAttribute('data-page-index');
    const pIdx = pageIdxAttr !== null ? parseInt(pageIdxAttr) : currentPage;

    const { x, y } = canvasEventPageCoords(canvas, e.clientX, e.clientY);

    if (isEngraveMode && onUpdateScore && layout) {
      cleanupDrag();
      const page = layout.pages[pIdx];
      const ls = layoutConfig.staffLineSpacing;

      // 1. Double-clicking left-margin system/staff vertical distance handle resets it
      if (page) {
        for (const system of page.systemLayouts) {
          const topStaff = system.staffLayouts[0];
          const systemLeftX = topStaff?.measureLayouts[0]?.x ?? layoutConfig.marginLeft;
          const sysHandleX = Math.max(14, systemLeftX - 22);
          const firstMeasureIdx = topStaff?.measureLayouts[0]?.measureIndex ?? 0;

          if (Math.abs(x - sysHandleX) <= 14 && Math.abs(y - system.y) <= 12) {
            onUpdateScore(
              score.withMeasureMetadata(firstMeasureIdx, { topSystemDistance: undefined }),
            );
            return;
          }

          for (let sIdx = 1; sIdx < system.staffLayouts.length; sIdx++) {
            const prevStaff = system.staffLayouts[sIdx - 1];
            const currStaff = system.staffLayouts[sIdx];
            const midY = (prevStaff.y + ls * 4 + currStaff.y) / 2;
            const mIdx = currStaff.measureLayouts[0]?.measureIndex ?? firstMeasureIdx;

            if (Math.abs(x - sysHandleX) <= 14 && Math.abs(y - midY) <= 12) {
              const targetM =
                score.parts[currStaff.partIndex]?.staves[currStaff.staffIndex]?.measures[mIdx];

              if (targetM) {
                onUpdateScore(
                  score.replaceMeasure(
                    currStaff.partIndex,
                    currStaff.staffIndex,
                    mIdx,
                    targetM.withStaffDistance(undefined),
                  ),
                );
              }
              return;
            }
          }
        }
      }

      // 2. Double-clicking a notehead in Engrave Mode resets its engraving overrides & column spacing
      const foundNote = findNoteAt(x, y, pIdx);

      if (foundNote) {
        const onsetKey = String(foundNote.noteIndex);
        const noteSet = getNoteFromScore(score, foundNote);
        let nextScore = noteSet
          ? score.replaceNote(
              foundNote.partIndex,
              foundNote.staffIndex,
              foundNote.measureIndex,
              foundNote.noteIndex,
              noteSet.resetEngraveOverrides(),
              foundNote.voiceIndex || 0,
            )
          : score;
        nextScore.parts.forEach((part, partIdx) => {
          part.staves.forEach((staff, staffIdx) => {
            const m = staff.measures[foundNote.measureIndex];
            if (!m) return;
            nextScore = nextScore.replaceMeasure(
              partIdx,
              staffIdx,
              foundNote.measureIndex,
              m.withColumnSpacingOverride(onsetKey, undefined),
            );
          });
        });
        onUpdateScore(nextScore);
        return;
      }

      // 3. Double-clicking a marking (beam, stem, slur, tie, dynamic, etc.) resets its offset/shape
      const engraveMarking = findMarkingAt(x, y, pIdx) ?? selectedMarking;

      if (engraveMarking) {
        const anchor = 'start' in engraveMarking ? engraveMarking.start : engraveMarking;
        const anchorNs = getNoteFromScore(score, anchor);

        if (engraveMarking.kind === 'beam' && anchorNs) {
          onUpdateScore(
            score.replaceNote(
              anchor.partIndex,
              anchor.staffIndex,
              anchor.measureIndex,
              anchor.noteIndex,
              anchorNs.withBeamOverride(undefined),
              anchor.voiceIndex || 0,
            ),
          );
          return;
        }
        if (engraveMarking.kind === 'stem' && anchorNs) {
          onUpdateScore(
            score.replaceNote(
              anchor.partIndex,
              anchor.staffIndex,
              anchor.measureIndex,
              anchor.noteIndex,
              anchorNs.withStemLengthDelta(undefined),
              anchor.voiceIndex || 0,
            ),
          );
          return;
        }
        if (engraveMarking.kind === 'slur' && anchorNs) {
          const slurNum = typeof engraveMarking.detail === 'number' ? engraveMarking.detail : 1;
          onUpdateScore(
            score.replaceNote(
              anchor.partIndex,
              anchor.staffIndex,
              anchor.measureIndex,
              anchor.noteIndex,
              anchorNs.withSlurBezierOffsets(slurNum, undefined),
              anchor.voiceIndex || 0,
            ),
          );
          return;
        }
        if (engraveMarking.kind === 'tie' && anchorNs) {
          const tieIdx = typeof engraveMarking.detail === 'number' ? engraveMarking.detail : 0;
          onUpdateScore(
            score.replaceNote(
              anchor.partIndex,
              anchor.staffIndex,
              anchor.measureIndex,
              anchor.noteIndex,
              anchorNs.withTieBezierOffsets(undefined, tieIdx),
              anchor.voiceIndex || 0,
            ),
          );
          return;
        }
        if (anchor.noteIndex < 0) {
          onUpdateScore(
            score.withMeasureMarkingOffset(anchor.measureIndex, engraveMarking.kind, undefined),
          );
          return;
        }
        if (anchorNs) {
          const key =
            engraveMarking.detail !== undefined
              ? `${engraveMarking.kind}:${engraveMarking.detail}`
              : engraveMarking.kind;
          onUpdateScore(
            score.replaceNote(
              anchor.partIndex,
              anchor.staffIndex,
              anchor.measureIndex,
              anchor.noteIndex,
              anchorNs
                .withMarkingOffset(key, undefined)
                .withMarkingOffset(engraveMarking.kind, undefined),
              anchor.voiceIndex || 0,
            ),
          );
          return;
        }
      }
    }

    // A mark opens its own editor — staff text, a chord symbol, a tempo. One with none stays
    // selected rather than falling through to selecting the bar under it.
    const marking = isEditMode ? findMarkingAt(x, y, pIdx) : null;

    if (marking && !(marking.path && findNoteAt(x, y, pIdx))) {
      trackEditorAction(`edit_marking:${marking.kind}`, 'canvas_double_click');
      onEditMarking?.(marking);
      return;
    }

    if (isEditMode && layout && layoutConfig.scoreType === 'chordChart') {
      let clickedMeasure: { measureIndex: number; partIndex: number; staffIndex: number } | null =
        null;
      const page = layout.pages[pIdx];

      if (page) {
        for (const system of page.systemLayouts) {
          if (y >= system.y && y <= system.y + system.height) {
            for (const staff of system.staffLayouts) {
              for (const measure of staff.measureLayouts) {
                if (x >= measure.x && x <= measure.x + measure.width) {
                  clickedMeasure = {
                    measureIndex: measure.measureIndex,
                    partIndex: staff.partIndex,
                    staffIndex: staff.staffIndex,
                  };
                  break;
                }
              }
              if (clickedMeasure) break;
            }
          }
          if (clickedMeasure) break;
        }
      }
      if (clickedMeasure) {
        const found = {
          partIndex: clickedMeasure.partIndex,
          staffIndex: clickedMeasure.staffIndex,
          measureIndex: clickedMeasure.measureIndex,
          noteIndex: 0,
          voiceIndex: 0,
        };
        setSelection([found]);
        setIsFullMeasureSelection(true);
        setShowChordDialog(true);
        trackEditorAction('chordSymbol', 'canvas_double_click');
        return;
      }
    }

    const instrumentHit = findInstrumentNameAt ? findInstrumentNameAt(x, y, pIdx) : null;

    if (instrumentHit) {
      if (onInstruments) {
        trackEditorAction('instruments', 'canvas_double_click');
        onInstruments();
      }
      return;
    }

    const clefHit = findClefAt(x, y, pIdx);

    if (clefHit) {
      if (isEditMode) {
        setSelection([{ ...clefHit, noteIndex: -1 }]);
        setIsClefDialogOpen(true);
        trackEditorAction('clef', 'canvas_double_click');
      }
      return;
    }

    const keyHit = findKeySignatureAt(x, y, pIdx);

    if (keyHit) {
      if (isEditMode) {
        setSelection([{ ...keyHit, noteIndex: -1 }]);
        setIsKeyDialogOpen(true);
        trackEditorAction('keySignature', 'canvas_double_click');
      }
      return;
    }

    const timeHit = findTimeSignatureAt(x, y, pIdx);

    if (timeHit) {
      if (isEditMode) {
        setSelection([{ ...timeHit, noteIndex: -1 }]);
        setIsTimeDialogOpen(true);
        trackEditorAction('timeSignature', 'canvas_double_click');
      }
      return;
    }

    // Tempo Click
    const tempoHitTarget = checkTempoHit(x, y, pIdx);

    if (tempoHitTarget !== null) {
      if (isEditMode) {
        setIsTempoDialogOpen(true, tempoHitTarget);
        trackEditorAction('tempo', 'canvas_double_click');
      }
      return;
    }

    // Double-click on measure: select entire measure across staves and voices
    const mHit = findStaffHit(x, y, pIdx);

    if (mHit) {
      const allStaves = score.getAllStaves();
      const newSel: NoteSelection[] = [];
      allStaves.forEach((s) => {
        const msr = s.staff.measures[mHit.measureIndex];

        if (msr) {
          msr.voices.forEach((v, vIdx) => {
            v.forEach((_, nIdx) => {
              newSel.push({
                partIndex: s.partIndex,
                staffIndex: s.staffIndex,
                measureIndex: mHit.measureIndex,
                noteIndex: nIdx,
                voiceIndex: vIdx,
              });
            });
          });
        }
      });

      if (newSel.length === 0) {
        newSel.push({
          partIndex: mHit.partIndex,
          staffIndex: mHit.staffIndex,
          measureIndex: mHit.measureIndex,
          noteIndex: 0,
          voiceIndex: 0,
        });
      }

      setSelection(newSel);
      setIsFullMeasureSelection(true);
      return;
    }

    if (isEditMode) {
      const found = findNoteAt(x, y, pIdx);

      if (found) {
        const chordSelection = {
          ...found,
          pitchIndex: undefined,
        };
        setSelection([chordSelection]);
        return;
      }
    }
  };

  return { handleMouseDown, handleMouseMove, handleMouseUp, handleDoubleClick, findMeasureAt };
}
