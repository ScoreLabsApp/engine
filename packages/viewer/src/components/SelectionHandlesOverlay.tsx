import { Box } from '@mui/material';
import React, { useCallback, useMemo, useRef } from 'react';

import type { ScoreLayout } from '../../layouts/ScoreLayout';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { spelledNoteName } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { NoteSelection } from '../hooks/types';
import { trackEditorAction } from '../services/analytics';
import { selectMeasureRange, selectNoteRange } from '../utils/selectRange';
import {
  type SelectionHandlePoint,
  computeSelectionEndpoints,
  findNearestMeasureOnPage,
  findNearestNoteSlotOnPage,
} from '../utils/selectionHandles';

interface SelectionHandlesOverlayProps {
  score: Score;
  layout: ScoreLayout | null;
  pageIndex: number;
  /** Coordinate multiplier: `1` inside CSS-scaled page containers, `zoomLevel` otherwise. */
  scale: number;
  zoomLevel: number;
  staffLineSpacing: number;
  enabled: boolean;
  selection: NoteSelection[];
  isFullMeasureSelection: boolean;
  setSelection: React.Dispatch<React.SetStateAction<NoteSelection[]>>;
  setIsFullMeasureSelection: (val: boolean) => void;
  /** Live pitch feedback while dragging a note with finger (`touch`) or stylus (`pen`). */
  pitchFeedback?: {
    pitch: Pitch;
    x: number;
    y: number;
    pointerType: 'touch' | 'pen' | 'mouse';
  } | null;
}

const HANDLE_COLOR = '#16a34a';

export function SelectionHandlesOverlay({
  score,
  layout,
  pageIndex,
  scale,
  zoomLevel,
  staffLineSpacing,
  enabled,
  selection,
  isFullMeasureSelection,
  setSelection,
  setIsFullMeasureSelection,
  pitchFeedback = null,
}: SelectionHandlesOverlayProps): React.JSX.Element | null {
  const { t, noteNameStyle } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);

  const page = layout?.pages[pageIndex];
  const endpoints = useMemo(
    () =>
      enabled
        ? computeSelectionEndpoints(
            score,
            layout,
            pageIndex,
            selection,
            isFullMeasureSelection,
            staffLineSpacing,
          )
        : null,
    [enabled, score, layout, pageIndex, selection, isFullMeasureSelection, staffLineSpacing],
  );

  const dragRef = useRef<{
    pointerId: number;
    side: 'start' | 'end';
    measureMode: boolean;
    anchor: NoteSelection;
  } | null>(null);

  const toPageUnits = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const el = rootRef.current;
      if (!el || !page) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return {
        x: ((clientX - rect.left) / rect.width) * page.width,
        y: ((clientY - rect.top) / rect.height) * page.height,
      };
    },
    [page],
  );

  const startHandleDrag = useCallback(
    (side: 'start' | 'end') => (e: React.PointerEvent<HTMLButtonElement>) => {
      if (!endpoints || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const anchor = side === 'start' ? endpoints.lastSel : endpoints.firstSel;
      dragRef.current = {
        pointerId: e.pointerId,
        side,
        measureMode: endpoints.isMeasureMode,
        anchor,
      };
      try {
        if (typeof e.currentTarget.setPointerCapture === 'function') {
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      trackEditorAction(`selection_handle_${side}`, 'quick_actions');
    },
    [endpoints],
  );

  const moveHandleDrag = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const active = dragRef.current;
      if (!active || active.pointerId !== e.pointerId || !layout) return;
      e.preventDefault();
      e.stopPropagation();

      const pt = toPageUnits(e.clientX, e.clientY);
      if (!pt) return;

      if (active.measureMode) {
        const targetMeasure = findNearestMeasureOnPage(layout, pageIndex, pt.x, pt.y);
        if (targetMeasure === null) return;
        setSelection(selectMeasureRange(score, active.anchor.measureIndex, targetMeasure));
        setIsFullMeasureSelection(true);
      } else {
        const targetNote = findNearestNoteSlotOnPage(
          layout,
          pageIndex,
          pt.x,
          pt.y,
          active.anchor.voiceIndex || 0,
        );
        if (!targetNote) return;
        setSelection(selectNoteRange(score, active.anchor, targetNote));
        setIsFullMeasureSelection(false);
      }
    },
    [layout, pageIndex, score, setIsFullMeasureSelection, setSelection, toPageUnits],
  );

  const endHandleDrag = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (
      typeof e.currentTarget.hasPointerCapture === 'function' &&
      e.currentTarget.hasPointerCapture(e.pointerId)
    ) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  if (!page || (!endpoints && !pitchFeedback)) return null;

  // Counter-scale when inside a CSS `transform: scale(zoomLevel)` wrapper (`scale === 1`).
  const invScale = scale === 1 ? 1 / Math.max(0.1, zoomLevel) : 1;

  const renderHandle = (point: SelectionHandlePoint, side: 'start' | 'end') => {
    const isStart = side === 'start';
    const knobY = isStart ? point.topY : point.bottomY;
    const stemHeight = Math.max(12, (point.bottomY - point.topY) * scale);

    return (
      <React.Fragment key={side}>
        {/* Crisp vertical bar marking the edge of the selection */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: point.x * scale,
            top: point.topY * scale,
            width: Math.max(2, 2 * invScale),
            height: stemHeight,
            transform: 'translateX(-50%)',
            background: HANDLE_COLOR,
            borderRadius: 2,
            pointerEvents: 'none',
          }}
        />
        {/* 44x44 screen-pixel touch/stylus grab button anchored at the knob */}
        <Box
          component="button"
          type="button"
          aria-label={isStart ? t.selectionStartHandle : t.selectionEndHandle}
          data-selection-handle={side}
          onPointerDown={startHandleDrag(side)}
          onPointerMove={moveHandleDrag}
          onPointerUp={endHandleDrag}
          onPointerCancel={endHandleDrag}
          onLostPointerCapture={endHandleDrag}
          sx={{
            position: 'absolute',
            left: point.x * scale,
            top: knobY * scale,
            width: 44,
            height: 44,
            p: 0,
            border: 'none',
            background: 'transparent',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transform: `translate(-50%, ${isStart ? '-65%' : '-35%'}) scale(${invScale})`,
            transformOrigin: 'center center',
            cursor: 'ew-resize',
            pointerEvents: 'auto',
            touchAction: 'none',
            WebkitUserSelect: 'none',
            userSelect: 'none',
            '&:focus-visible': {
              outline: '2px solid',
              outlineColor: 'primary.main',
              borderRadius: '50%',
            },
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 14,
              height: 14,
              borderRadius: '50%',
              background: HANDLE_COLOR,
              border: '2px solid #ffffff',
              boxShadow: '0 2px 6px rgba(0, 0, 0, 0.28)',
              display: 'block',
            }}
          />
        </Box>
      </React.Fragment>
    );
  };

  const pitchLabel = pitchFeedback
    ? `${spelledNoteName(pitchFeedback.pitch.step, pitchFeedback.pitch.alter, noteNameStyle)}${pitchFeedback.pitch.octave}`
    : null;

  return (
    <div
      ref={rootRef}
      data-selection-handles-overlay={pageIndex}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: page.width * scale,
        height: page.height * scale,
        pointerEvents: 'none',
        zIndex: 26,
      }}
    >
      {endpoints?.start && renderHandle(endpoints.start, 'start')}
      {endpoints?.end && renderHandle(endpoints.end, 'end')}

      {pitchFeedback && pitchLabel && pitchFeedback.pointerType !== 'mouse' && (
        <div
          role="status"
          data-pitch-drag-loupe={pitchFeedback.pointerType}
          style={{
            position: 'absolute',
            left: pitchFeedback.x * scale,
            top: pitchFeedback.y * scale,
            // Finger loupe clears the fingertip 58px above; stylus shows a compact side pill.
            transform:
              pitchFeedback.pointerType === 'touch'
                ? `translate(-50%, calc(-100% - ${54 * invScale}px)) scale(${invScale})`
                : `translate(${16 * invScale}px, -50%) scale(${invScale})`,
            transformOrigin:
              pitchFeedback.pointerType === 'touch' ? 'bottom center' : 'left center',
            padding: pitchFeedback.pointerType === 'touch' ? '6px 12px' : '3px 8px',
            borderRadius: '999px',
            background: '#0f172a',
            color: '#f8fafc',
            fontWeight: 700,
            fontSize: pitchFeedback.pointerType === 'touch' ? 15 : 12,
            lineHeight: 1.2,
            letterSpacing: '0.02em',
            whiteSpace: 'nowrap',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.32)',
            border: '1.5px solid rgba(34, 197, 94, 0.85)',
            pointerEvents: 'none',
          }}
        >
          {pitchLabel}
        </div>
      )}
    </div>
  );
}
