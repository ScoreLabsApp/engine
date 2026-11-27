import { useCallback, useState } from 'react';

import { Score } from '../../../models/Score';
import { MarkingBox } from '../../../rendering/Markings';
import { NoteSelection } from '../../hooks/types';
import { canvasEventPageCoords } from '../../utils/canvasBackingScale';
import { resolveMarking } from '../../utils/markings';
import { isMeasureLevelSelection } from '../../utils/measureClipboard';
import { getNoteFromScore } from '../../utils/scoreUtils';
import { ContextMenuState } from './types';

interface UseScoreContextMenuProps {
  score: Score;
  currentPage: number;
  selection: NoteSelection[];
  setSelection: React.Dispatch<React.SetStateAction<NoteSelection[]>>;
  isFullMeasureSelection: boolean;
  setIsFullMeasureSelection: (val: boolean) => void;
  findMarkingAt: (x: number, y: number, pageIndex: number) => MarkingBox | null;
  onSelectMarking: (marking: MarkingBox | null) => void;
  findNoteAt: (x: number, y: number, pageIndex?: number) => NoteSelection | null;
  findMeasureAt: (
    x: number,
    y: number,
    pageIdx: number,
  ) => { index: number; x: number; y: number; height: number } | null;
}

export function useScoreContextMenu({
  score,
  currentPage,
  selection,
  setSelection,
  isFullMeasureSelection,
  setIsFullMeasureSelection,
  findMarkingAt,
  onSelectMarking,
  findNoteAt,
  findMeasureAt,
}: UseScoreContextMenuProps) {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const closeContextMenu = useCallback(() => {
    setContextMenu(null);
  }, []);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      e.preventDefault();

      const canvas = e.currentTarget;
      const pageIdxAttr = canvas.getAttribute('data-page-index');
      const pIdx = pageIdxAttr !== null ? parseInt(pageIdxAttr, 10) : currentPage;

      const { x, y } = canvasEventPageCoords(canvas, e.clientX, e.clientY);

      // 1. Check if right-click hit a marking (dynamics, text, hairpins, etc.)
      const marking = findMarkingAt(x, y, pIdx);

      if (marking && !(marking.path && findNoteAt(x, y, pIdx))) {
        onSelectMarking(marking);
        setSelection([]);
        setIsFullMeasureSelection(false);
        const resolvedMarking = resolveMarking(score, marking);
        setContextMenu({
          position: { x: e.clientX, y: e.clientY },
          target: { type: 'marking', marking: resolvedMarking },
        });
        return;
      }

      // 2. Check if right-click hit a note or rest
      const noteHit = findNoteAt(x, y, pIdx);

      if (noteHit) {
        const isAlreadySelected = selection.some(
          (s) =>
            s.partIndex === noteHit.partIndex &&
            s.staffIndex === noteHit.staffIndex &&
            s.measureIndex === noteHit.measureIndex &&
            s.noteIndex === noteHit.noteIndex,
        );

        // Preserve active multi-selection if the user clicked inside it
        if (isAlreadySelected && selection.length > 1) {
          if (isMeasureLevelSelection(score, selection, isFullMeasureSelection)) {
            setContextMenu({
              position: { x: e.clientX, y: e.clientY },
              target: { type: 'measures', measureIndex: noteHit.measureIndex },
            });
          } else {
            setContextMenu({
              position: { x: e.clientX, y: e.clientY },
              target: { type: 'range', selection },
            });
          }
          return;
        }

        // Single note/rest target
        setSelection([noteHit]);
        setIsFullMeasureSelection(false);
        onSelectMarking(null);

        const noteSet = getNoteFromScore(score, noteHit);
        const isRest = noteSet?.isRest ?? false;

        setContextMenu({
          position: { x: e.clientX, y: e.clientY },
          target: {
            type: isRest ? 'rest' : 'note',
            note: noteHit,
          },
        });
        return;
      }

      // 3. Check if right-click hit a measure
      const measureHit = findMeasureAt(x, y, pIdx);

      if (measureHit) {
        const isMeasureAlreadySelected =
          isFullMeasureSelection && selection.some((s) => s.measureIndex === measureHit.index);

        if (!isMeasureAlreadySelected) {
          const found: NoteSelection = {
            partIndex: 0,
            staffIndex: 0,
            measureIndex: measureHit.index,
            noteIndex: 0,
            voiceIndex: 0,
          };
          setSelection([found]);
          setIsFullMeasureSelection(true);
          onSelectMarking(null);
        }

        setContextMenu({
          position: { x: e.clientX, y: e.clientY },
          target: { type: 'measures', measureIndex: measureHit.index },
        });
        return;
      }

      // 4. Blank canvas / margins
      setContextMenu({
        position: { x: e.clientX, y: e.clientY },
        target: { type: 'score' },
      });
    },
    [
      currentPage,
      findMarkingAt,
      findNoteAt,
      findMeasureAt,
      onSelectMarking,
      setSelection,
      setIsFullMeasureSelection,
      score,
      selection,
      isFullMeasureSelection,
    ],
  );

  return {
    contextMenu,
    handleContextMenu,
    closeContextMenu,
  };
}
