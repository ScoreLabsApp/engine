// @vitest-environment jsdom
import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { renderHook } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { useCanvasInteraction } from '../../src/hooks/useCanvasInteraction';

describe('useCanvasInteraction - Floating Measure Play Button', () => {
  const mockCanvas = {
    getAttribute: (attr: string) => (attr === 'data-page-index' ? '0' : null),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 1000 }),
    width: 800,
    height: 1000,
  } as unknown as HTMLCanvasElement;

  const createMouseEvent = (clientX: number, clientY: number) =>
    ({
      preventDefault: vi.fn(),
      currentTarget: mockCanvas,
      clientX,
      clientY,
      shiftKey: false,
      metaKey: false,
      ctrlKey: false,
    }) as unknown as React.MouseEvent<HTMLCanvasElement>;

  // 1-page layout with 2 measures
  // System at y: 100, height: 120
  // Measure 0 at x: 50, width: 200 -> Play button at (50+22, 100+22) = (72, 122)
  // Measure 1 at x: 250, width: 200 -> Play button at (250+22, 100+22) = (272, 122)
  const mockLayout = {
    pages: [
      {
        width: 800,
        height: 1000,
        systemLayouts: [
          {
            y: 100,
            height: 120,
            staffLayouts: [
              {
                partIndex: 0,
                staffIndex: 0,
                measureLayouts: [
                  {
                    measureIndex: 0,
                    x: 50,
                    width: 200,
                    noteLayouts: [],
                  },
                  {
                    measureIndex: 1,
                    x: 250,
                    width: 200,
                    noteLayouts: [],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
  const measure = new Measure([[new NoteSet([c4])]]);
  const staff = new Staff(Clef.Treble, [measure]);
  const part = new Part('Piano', [staff]);
  const testScore = new Score('Test', '', { fifths: 0 }, [part]);

  const createProps = (overrides: Record<string, unknown> = {}) => ({
    score: testScore,
    layout: mockLayout as never,
    currentPage: 0,
    layoutConfig: DEFAULT_LAYOUT_CONFIG,
    selection: [],
    setSelection: vi.fn(),
    toolState: { duration: 'quarter', accidental: null, isInsertMode: false, dotCount: 0 },
    activeVoice: 0,
    isPlaying: false,
    isPaused: false,
    dragStart: null,
    setDragStart: vi.fn(),
    dragCurrent: null,
    setDragCurrent: vi.fn(),
    draggedNote: null,
    setDraggedNote: vi.fn(),
    draggedNotePitch: null,
    setDraggedNotePitch: vi.fn(),
    markingDrag: null,
    setMarkingDrag: vi.fn(),
    onDropMarking: vi.fn(),
    markingGrip: vi.fn(),
    isOnSpanGuide: vi.fn(() => false),
    setCanvasCursor: vi.fn(),
    hoveredMeasure: null,
    setHoveredMeasure: vi.fn(),
    selectedMarking: null,
    onSelectMarking: vi.fn(),
    setHoveredMarking: vi.fn(),
    findMarkingAt: vi.fn(() => null),
    getSpanHandles: vi.fn(() => null),
    setIsScoreInfoDialogOpen: vi.fn(),
    setIsTempoDialogOpen: vi.fn(),
    setShowChordDialog: vi.fn(),
    onPlay: vi.fn(),
    findNoteAt: vi.fn(() => null),
    findNotesInRect: vi.fn(() => []),
    findStaffHit: vi.fn(() => null),
    findChordAt: vi.fn(() => null),
    findClefAt: vi.fn(() => null),
    findKeySignatureAt: vi.fn(() => null),
    findTimeSignatureAt: vi.fn(() => null),
    findInsertionPointAt: vi.fn(() => null),
    dropTarget: null,
    setDropTarget: vi.fn(),
    isDraggingNote: false,
    setIsDraggingNote: vi.fn(),
    setIsKeyDialogOpen: vi.fn(),
    setIsTimeDialogOpen: vi.fn(),
    setIsClefDialogOpen: vi.fn(),
    isAnnotationMode: false,
    onAddAnnotation: vi.fn(),
    setIsFullMeasureSelection: vi.fn(),
    isFullMeasureSelection: false,
    isEditMode: false,
    ...overrides,
  });

  it('triggers onPlay with measure index when clicking the floating play button in view mode', () => {
    const onPlay = vi.fn();
    const props = createProps({ onPlay, isEditMode: false, isPlaying: false });
    const { result } = renderHook(() => useCanvasInteraction(props as never));

    // Button center for measure 0 is at (72, 122)
    const mouseDownEvent = createMouseEvent(72, 122);
    result.current.handleMouseDown(mouseDownEvent);

    expect(onPlay).toHaveBeenCalledWith(0);

    // Mouse up should consume the event without calling onPlay again
    const mouseUpEvent = createMouseEvent(72, 122);
    result.current.handleMouseUp(mouseUpEvent);

    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('triggers onPlay for measure 1 when clicking measure 1 play button', () => {
    const onPlay = vi.fn();
    const props = createProps({ onPlay, isEditMode: false, isPlaying: false });
    const { result } = renderHook(() => useCanvasInteraction(props as never));

    // Button center for measure 1 is at (272, 122)
    const mouseDownEvent = createMouseEvent(272, 122);
    result.current.handleMouseDown(mouseDownEvent);

    expect(onPlay).toHaveBeenCalledWith(1);
  });

  it('does not trigger onPlay when clicking outside the button radius', () => {
    const onPlay = vi.fn();
    const props = createProps({ onPlay, isEditMode: false, isPlaying: false });
    const { result } = renderHook(() => useCanvasInteraction(props as never));

    // Button center is at (72, 122). Click at (150, 150) inside the measure but away from button
    const mouseDownEvent = createMouseEvent(150, 150);
    result.current.handleMouseDown(mouseDownEvent);

    expect(onPlay).not.toHaveBeenCalled();
  });

  it('does not trigger onPlay when in edit mode', () => {
    const onPlay = vi.fn();
    const props = createProps({ onPlay, isEditMode: true, isPlaying: false });
    const { result } = renderHook(() => useCanvasInteraction(props as never));

    const mouseDownEvent = createMouseEvent(72, 122);
    result.current.handleMouseDown(mouseDownEvent);

    expect(onPlay).not.toHaveBeenCalled();
  });

  it('does not trigger onPlay when already playing', () => {
    const onPlay = vi.fn();
    const props = createProps({ onPlay, isEditMode: false, isPlaying: true });
    const { result } = renderHook(() => useCanvasInteraction(props as never));

    const mouseDownEvent = createMouseEvent(72, 122);
    result.current.handleMouseDown(mouseDownEvent);

    expect(onPlay).not.toHaveBeenCalled();
  });
});
