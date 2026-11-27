// @vitest-environment jsdom
import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { renderHook } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { NoteSelection, ToolState } from '../../src/hooks/types';
import { useCanvasInteraction } from '../../src/hooks/useCanvasInteraction';

describe('useCanvasInteraction - Instrument Name Interaction', () => {
  const mockCanvas = {
    getAttribute: (attr: string) => (attr === 'data-page-index' ? '0' : null),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 1000 }),
    width: 800,
    height: 1000,
  } as unknown as HTMLCanvasElement;

  const createMouseEvent = (
    clientX: number,
    clientY: number,
    modifiers: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean } = {},
  ) =>
    ({
      preventDefault: vi.fn(),
      currentTarget: mockCanvas,
      clientX,
      clientY,
      button: 0,
      shiftKey: modifiers.shiftKey ?? false,
      metaKey: modifiers.metaKey ?? false,
      ctrlKey: modifiers.ctrlKey ?? false,
    }) as unknown as React.MouseEvent<HTMLCanvasElement>;

  const quarters = () => [0, 1, 2, 3].map(() => new NoteSet([new Note(Duration.Quarter)]));
  const score = new Score('Title', 'Composer', { fifths: 0 }, [
    new Part('Flute', [
      new Staff(Clef.Treble, [new Measure([quarters()]), new Measure([quarters()])]),
    ]),
    new Part('Violin', [
      new Staff(Clef.Treble, [new Measure([quarters()]), new Measure([quarters()])]),
    ]),
  ]);

  const defaultToolState = {
    duration: Duration.Quarter,
    isRest: false,
    accidental: null,
    articulation: null,
    ornament: null,
    dynamic: null,
    tie: false,
    isSlurred: false,
    dotCount: 0,
    hairpin: null,
    textHairpin: null,
    glissando: null,
    arpeggio: null,
    ottava: null,
  } as ToolState;

  const setupHook = (overrides: Record<string, unknown> = {}) => {
    const setSelection = vi.fn();
    const setIsFullMeasureSelection = vi.fn();
    const onInstruments = vi.fn();
    const onSelectMarking = vi.fn();

    const findInstrumentNameAt = vi.fn((x: number, _y: number) => {
      // Simulate instrument name located at x: 20-80
      if (x >= 20 && x <= 80) {
        return { partIndex: 0, staffIndex: 0, staffLayouts: [] };
      }
      return null;
    });

    const defaultProps = {
      score,
      onUpdateScore: vi.fn(),
      layout: null,
      currentPage: 0,
      layoutConfig: DEFAULT_LAYOUT_CONFIG,
      selection: [] as NoteSelection[],
      setSelection,
      toolState: defaultToolState,
      activeVoice: 0,
      audioPlayer: undefined,
      setIsFullMeasureSelection,
      isFullMeasureSelection: false,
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
      markingGrip: vi.fn(() => null),
      isOnSpanGuide: vi.fn(() => false),
      setCanvasCursor: vi.fn(),
      selectedRoadmap: null,
      setSelectedRoadmap: vi.fn(),
      setHoveredRoadmap: vi.fn(),
      hoveredMeasure: null,
      setHoveredMeasure: vi.fn(),
      selectedMarking: null,
      onSelectMarking,
      setHoveredMarking: vi.fn(),
      findMarkingAt: vi.fn(() => null),
      getSpanHandles: vi.fn(() => null),
      onOpenMovementDialog: vi.fn(),
      setIsScoreInfoDialogOpen: vi.fn(),
      setIsTempoDialogOpen: vi.fn(),
      setShowChordDialog: vi.fn(),
      findNoteAt: vi.fn(() => null),
      findNotesInRect: vi.fn(() => []),
      findRoadmapDirectionAt: vi.fn(() => null),
      findStaffHit: vi.fn(() => null),
      findTimeSignatureAt: vi.fn(() => null),
      findInsertionPointAt: vi.fn(() => null),
      dropTarget: null,
      setDropTarget: vi.fn(),
      isDraggingNote: false,
      setIsDraggingNote: vi.fn(),
      findChordAt: vi.fn(() => null),
      findClefAt: vi.fn(() => null),
      findKeySignatureAt: vi.fn(() => null),
      findInstrumentNameAt,
      onInstruments,
      setIsKeyDialogOpen: vi.fn(),
      setIsTimeDialogOpen: vi.fn(),
      setIsClefDialogOpen: vi.fn(),
      ...overrides,
    };

    const { result } = renderHook(() => useCanvasInteraction(defaultProps as never));

    return {
      result,
      setSelection,
      setIsFullMeasureSelection,
      onInstruments,
      findInstrumentNameAt,
    };
  };

  it('highlights the whole staff on single click at the instrument name', () => {
    const { result, setSelection, setIsFullMeasureSelection, findInstrumentNameAt } = setupHook();

    const mouseDownEvent = createMouseEvent(50, 100);
    result.current.handleMouseDown(mouseDownEvent);

    expect(findInstrumentNameAt).toHaveBeenCalled();
    expect(setSelection).toHaveBeenCalled();
    expect(setIsFullMeasureSelection).toHaveBeenCalledWith(false);

    // Selected notes should belong to part 0 (Flute) across all measures
    const selectedNotes = setSelection.mock.calls[0][0] as NoteSelection[];
    expect(selectedNotes).toHaveLength(8); // 2 measures * 4 quarter notes
    expect(selectedNotes.every((n) => n.partIndex === 0 && n.staffIndex === 0)).toBe(true);

    // Mouse up should not clear the selection
    const mouseUpEvent = createMouseEvent(50, 100);
    setSelection.mockClear();
    result.current.handleMouseUp(mouseUpEvent);
    expect(setSelection).not.toHaveBeenCalled();
  });

  it('opens the instruments dialog on double click at the instrument name', () => {
    const { result, onInstruments, findInstrumentNameAt } = setupHook();

    const dblClickEvent = createMouseEvent(50, 100);
    result.current.handleDoubleClick(dblClickEvent);

    expect(findInstrumentNameAt).toHaveBeenCalled();
    expect(onInstruments).toHaveBeenCalledTimes(1);
  });

  it('does not open instruments dialog when double clicking outside the instrument name', () => {
    const { result, onInstruments } = setupHook();

    const dblClickEvent = createMouseEvent(200, 100);
    result.current.handleDoubleClick(dblClickEvent);

    expect(onInstruments).not.toHaveBeenCalled();
  });

  it('adds to selection when Cmd/Ctrl clicking another instrument', () => {
    const existingSelection: NoteSelection[] = [
      { partIndex: 1, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
    ];
    const { result, setSelection } = setupHook({ selection: existingSelection });

    const cmdClickEvent = createMouseEvent(50, 100, { metaKey: true });
    result.current.handleMouseDown(cmdClickEvent);

    expect(setSelection).toHaveBeenCalled();
    const updateFn = setSelection.mock.calls[0][0] as (prev: NoteSelection[]) => NoteSelection[];
    const newSel = updateFn(existingSelection);
    expect(newSel).toHaveLength(1 + 8); // 1 existing note + 8 notes from part 0
  });

  it('toggles off when Cmd/Ctrl clicking already selected instrument', () => {
    const existingSelection: NoteSelection[] = [
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
    ];
    const { result, setSelection } = setupHook({ selection: existingSelection });

    const cmdClickEvent = createMouseEvent(50, 100, { metaKey: true });
    result.current.handleMouseDown(cmdClickEvent);

    expect(setSelection).toHaveBeenCalled();
    const updateFn = setSelection.mock.calls[0][0] as (prev: NoteSelection[]) => NoteSelection[];
    const newSel = updateFn(existingSelection);
    expect(newSel).toHaveLength(0); // part 0 filtered out
  });

  it('plays note sound when a note is selected on mouse down in edit mode', () => {
    const audioPlayer = { playPitch: vi.fn(), playDrum: vi.fn() };
    const pitchedScore = new Score('Title', 'Composer', { fifths: 0 }, [
      new Part('Flute', [
        new Staff(Clef.Treble, [
          new Measure([[new NoteSet([new Note(Duration.Quarter, new Pitch(60))])]]),
        ]),
      ]),
    ]);
    const targetSel: NoteSelection = {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 0,
      noteIndex: 0,
      voiceIndex: 0,
      pitchIndex: 0,
    };
    const { result, setSelection } = setupHook({
      score: pitchedScore,
      isEditMode: true,
      audioPlayer,
      findNoteAt: vi.fn(() => targetSel),
    });

    result.current.handleMouseDown(createMouseEvent(200, 200));

    expect(setSelection).toHaveBeenCalledWith([targetSel]);
    expect(audioPlayer.playPitch).toHaveBeenCalledTimes(1);
    expect(audioPlayer.playPitch).toHaveBeenCalledWith(
      pitchedScore.parts[0].staves[0].measures[0].voices[0][0].notes[0].pitch,
      undefined,
      pitchedScore.parts[0].instrument,
    );
  });
});
