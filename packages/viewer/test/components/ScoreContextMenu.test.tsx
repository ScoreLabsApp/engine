// @vitest-environment jsdom
import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ScoreContextMenu, useScoreContextMenu } from '../../src/components/ContextMenu';
import { ScoreContextMenuActions } from '../../src/components/ContextMenu/types';
import { LanguageProvider } from '../../src/contexts/LanguageContext';
import { ShortcutsProvider } from '../../src/contexts/ShortcutsContext';

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <LanguageProvider language="en">
      <ShortcutsProvider>{ui}</ShortcutsProvider>
    </LanguageProvider>,
  );
}

describe('ScoreContextMenu', () => {
  const dummyActions: ScoreContextMenuActions = {
    onPlay: vi.fn(),
    onPause: vi.fn(),
    isPlaying: false,
    isEditMode: true,
    onDurationChange: vi.fn(),
    onCut: vi.fn(),
    onCopy: vi.fn(),
    onPaste: vi.fn(),
    onDelete: vi.fn(),
    hasClipboardContent: true,
    onAddMeasureBefore: vi.fn(),
    onAddMeasureAfter: vi.fn(),
    onHarmonize: vi.fn(),
    onChordify: vi.fn(),
  };

  it('renders nothing when contextMenu is null', () => {
    const { container } = renderWithProviders(
      <ScoreContextMenu contextMenu={null} onClose={vi.fn()} actions={dummyActions} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders note context menu and executes action when clicked', () => {
    const onClose = vi.fn();
    const onCut = vi.fn();

    renderWithProviders(
      <ScoreContextMenu
        contextMenu={{
          position: { x: 100, y: 100 },
          target: {
            type: 'note',
            note: { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 },
          },
        }}
        onClose={onClose}
        actions={{ ...dummyActions, onCut }}
      />,
    );

    // Duration, Pitch, Articulations, Voice submenus should be listed
    expect(screen.getByText('Duration')).toBeDefined();
    expect(screen.getByText('Pitch & Accidentals')).toBeDefined();
    expect(screen.getByText('Cut')).toBeDefined();
    expect(screen.getByText('Copy')).toBeDefined();
    expect(screen.getByText('Delete')).toBeDefined();

    // Click "Cut"
    fireEvent.click(screen.getByText('Cut'));
    expect(onCut).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
  });

  it('ensures every note context menu item and submenu item has an icon', () => {
    renderWithProviders(
      <ScoreContextMenu
        contextMenu={{
          position: { x: 100, y: 100 },
          target: {
            type: 'note',
            note: { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 },
          },
        }}
        onClose={vi.fn()}
        actions={dummyActions}
      />,
    );

    // Every item in the main note context menu must have an icon
    const mainItems = screen.getAllByRole('menuitem');
    expect(mainItems.length).toBeGreaterThan(0);
    mainItems.forEach((item) => {
      expect(item.querySelector('.MuiListItemIcon-root')).not.toBeNull();
    });

    // Test Duration submenu items
    const durationItem = screen.getByText('Duration').closest('li')!;
    fireEvent.click(durationItem);
    const wholeNote = screen.getByText('Whole Note').closest('li');
    expect(wholeNote?.querySelector('.MuiListItemIcon-root')).not.toBeNull();

    // Test Pitch & Accidentals submenu items
    const pitchItem = screen.getByText('Pitch & Accidentals').closest('li')!;
    fireEvent.click(pitchItem);
    const sharpItem = screen.getByText('Sharp').closest('li');
    expect(sharpItem?.querySelector('.MuiListItemIcon-root')).not.toBeNull();
  });

  it('ensures every measure context menu item and submenu item has an icon', () => {
    renderWithProviders(
      <ScoreContextMenu
        contextMenu={{
          position: { x: 200, y: 200 },
          target: { type: 'measures', measureIndex: 2 },
        }}
        onClose={vi.fn()}
        actions={dummyActions}
      />,
    );

    // Every item in the measures menu must have an icon
    const mainItems = screen.getAllByRole('menuitem');
    expect(mainItems.length).toBeGreaterThan(0);
    mainItems.forEach((item) => {
      expect(item.querySelector('.MuiListItemIcon-root')).not.toBeNull();
    });

    // Test Barline submenu items
    const barlineItem = screen.getByText('Barline style').closest('li')!;
    fireEvent.mouseEnter(barlineItem);
    const normalBar = screen.getByText('Normal').closest('li');
    expect(normalBar?.querySelector('.MuiListItemIcon-root')).not.toBeNull();
    const doubleBar = screen.getByText('Double').closest('li');
    expect(doubleBar?.querySelector('.MuiListItemIcon-root')).not.toBeNull();
    const finalBar = screen.getByText('Final').closest('li');
    expect(finalBar?.querySelector('.MuiListItemIcon-root')).not.toBeNull();
  });

  it('opens submenu smoothly when hovering over item with children', () => {
    const onDurationChange = vi.fn();

    renderWithProviders(
      <ScoreContextMenu
        contextMenu={{
          position: { x: 100, y: 100 },
          target: {
            type: 'note',
            note: { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 },
          },
        }}
        onClose={vi.fn()}
        actions={{ ...dummyActions, onDurationChange }}
      />,
    );

    const durationItem = screen.getByText('Duration').closest('li')!;
    durationItem.getBoundingClientRect = () =>
      ({
        width: 120,
        height: 32,
        top: 100,
        left: 100,
        right: 220,
        bottom: 132,
        x: 100,
        y: 100,
        toJSON: () => {},
      }) as DOMRect;
    fireEvent.mouseEnter(durationItem);

    // Subitems should now be visible
    expect(screen.getByText('Quarter Note')).toBeDefined();
    expect(screen.getByText('Half Note')).toBeDefined();
    expect(screen.getByText('Whole Note')).toBeDefined();

    fireEvent.click(screen.getByText('Quarter Note'));
    expect(onDurationChange).toHaveBeenCalledWith(Duration.Quarter);
  });

  it('renders measure context menu items correctly', () => {
    const onPlay = vi.fn();
    const onAddMeasureBefore = vi.fn();

    renderWithProviders(
      <ScoreContextMenu
        contextMenu={{
          position: { x: 200, y: 200 },
          target: { type: 'measures', measureIndex: 2 },
        }}
        onClose={vi.fn()}
        actions={{ ...dummyActions, onPlay, onAddMeasureBefore }}
      />,
    );

    expect(screen.getByText('Play from this measure')).toBeDefined();
    expect(screen.getByText('Add measure before selection')).toBeDefined();
    expect(screen.getByText('Add measure after selection')).toBeDefined();
    expect(screen.getByText('Harmonize (AI)')).toBeDefined();
    expect(screen.getByText('Chordify')).toBeDefined();
    expect(screen.getByText('Cut')).toBeDefined();
    expect(screen.getByText('Copy')).toBeDefined();
    expect(screen.getByText('Paste')).toBeDefined();
    expect(screen.getByText('Duplicate')).toBeDefined();

    fireEvent.click(screen.getByText('Play from this measure'));
    expect(onPlay).toHaveBeenCalledWith(2);
  });

  it('renders "Play from this measure" without trailing divider in read-only mode', () => {
    const onPlay = vi.fn();

    renderWithProviders(
      <ScoreContextMenu
        contextMenu={{
          position: { x: 200, y: 200 },
          target: { type: 'measures', measureIndex: 2 },
        }}
        onClose={vi.fn()}
        actions={{ ...dummyActions, isEditMode: false, onPlay }}
      />,
    );

    expect(screen.getByText('Play from this measure')).toBeDefined();
    expect(screen.queryByText('Add measure before selection')).toBeNull();
    // No divider should be rendered
    expect(document.querySelector('hr')).toBeNull();
  });

  it('renders global score background context menu when right-clicking canvas margins', () => {
    const onSelectAll = vi.fn();

    renderWithProviders(
      <ScoreContextMenu
        contextMenu={{
          position: { x: 300, y: 300 },
          target: { type: 'score' },
        }}
        onClose={vi.fn()}
        actions={{ ...dummyActions, onSelectAll }}
      />,
    );

    expect(screen.getByText('Play')).toBeDefined();
    expect(screen.getByText('Select All')).toBeDefined();
    expect(screen.getByText('Edit Score Info…')).toBeDefined();
    expect(screen.getByText('Instruments…')).toBeDefined();
    expect(screen.getByText('Zoom')).toBeDefined();

    fireEvent.click(screen.getByText('Select All'));
    expect(onSelectAll).toHaveBeenCalledTimes(1);
  });

  it('shifts context menu to the left when clicked too close to the right edge of the window', () => {
    vi.stubGlobal('innerWidth', 1000);

    const { baseElement } = renderWithProviders(
      <ScoreContextMenu
        contextMenu={{
          position: { x: 800, y: 100 },
          target: {
            type: 'note',
            note: { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 },
          },
        }}
        onClose={vi.fn()}
        actions={dummyActions}
      />,
    );

    const paper = baseElement.querySelector('.MuiMenu-paper') as HTMLElement;
    expect(paper).toBeDefined();
    const leftStyle = parseInt(paper.style.left || '0', 10);
    // Anchor position was shifted to 1000 - 506 = 494 so submenus fit on the right
    expect(leftStyle).toBeLessThanOrEqual(500);

    vi.unstubAllGlobals();
  });
});

describe('useScoreContextMenu', () => {
  const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
  const d4 = new Note(Duration.Quarter, Pitch.fromNoteName('D', 4));
  const e4 = new Note(Duration.Quarter, Pitch.fromNoteName('E', 4));
  const f4 = new Note(Duration.Quarter, Pitch.fromNoteName('F', 4));
  const measure = new Measure([
    [new NoteSet([c4]), new NoteSet([d4]), new NoteSet([e4]), new NoteSet([f4])],
  ]);
  const staff = new Staff(Clef.Treble, [measure]);
  const part = new Part('Piano', [staff]);
  const testScore = new Score('Test', '', { fifths: 0 }, [part]);

  const mockCanvas = {
    getAttribute: (attr: string) => (attr === 'data-page-index' ? '0' : null),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 1000 }),
    width: 800,
    height: 1000,
  } as unknown as HTMLCanvasElement;

  const createContextMenuEvent = (clientX: number, clientY: number) =>
    ({
      preventDefault: vi.fn(),
      currentTarget: mockCanvas,
      clientX,
      clientY,
      button: 2,
    }) as unknown as React.MouseEvent<HTMLCanvasElement>;

  it('opens context menu targeting a note when right-clicking on note coordinates', () => {
    const setSelection = vi.fn();
    const setIsFullMeasureSelection = vi.fn();
    const onSelectMarking = vi.fn();
    const noteHit = { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 };

    const { result } = renderHook(() =>
      useScoreContextMenu({
        score: testScore,
        currentPage: 0,
        selection: [],
        setSelection,
        isFullMeasureSelection: false,
        setIsFullMeasureSelection,
        findMarkingAt: () => null,
        onSelectMarking,
        findNoteAt: () => noteHit,
        findMeasureAt: () => null,
      }),
    );

    const event = createContextMenuEvent(100, 150);
    act(() => {
      result.current.handleContextMenu(event);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(setSelection).toHaveBeenCalledWith([noteHit]);
    expect(result.current.contextMenu).toEqual({
      position: { x: 100, y: 150 },
      target: {
        type: 'note',
        note: noteHit,
      },
    });
  });

  it('opens context menu targeting measure when right-clicking empty measure area', () => {
    const setSelection = vi.fn();
    const setIsFullMeasureSelection = vi.fn();
    const onSelectMarking = vi.fn();

    const { result } = renderHook(() =>
      useScoreContextMenu({
        score: testScore,
        currentPage: 0,
        selection: [],
        setSelection,
        isFullMeasureSelection: false,
        setIsFullMeasureSelection,
        findMarkingAt: () => null,
        onSelectMarking,
        findNoteAt: () => null,
        findMeasureAt: () => ({ index: 1, x: 200, y: 100, height: 120 }),
      }),
    );

    const event = createContextMenuEvent(220, 150);
    act(() => {
      result.current.handleContextMenu(event);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(setIsFullMeasureSelection).toHaveBeenCalledWith(true);
    expect(result.current.contextMenu).toEqual({
      position: { x: 220, y: 150 },
      target: {
        type: 'measures',
        measureIndex: 1,
      },
    });
  });

  it('preserves multi-note selection if clicked note is already inside active range', () => {
    const activeSelection = [
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 },
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 1 },
    ];
    const setSelection = vi.fn();

    const { result } = renderHook(() =>
      useScoreContextMenu({
        score: testScore,
        currentPage: 0,
        selection: activeSelection,
        setSelection,
        isFullMeasureSelection: false,
        setIsFullMeasureSelection: vi.fn(),
        findMarkingAt: () => null,
        onSelectMarking: vi.fn(),
        findNoteAt: () => activeSelection[0],
        findMeasureAt: () => null,
      }),
    );

    const event = createContextMenuEvent(100, 150);
    act(() => {
      result.current.handleContextMenu(event);
    });

    // Selection must NOT be collapsed to single note
    expect(setSelection).not.toHaveBeenCalled();
    expect(result.current.contextMenu?.target).toEqual({
      type: 'range',
      selection: activeSelection,
    });
  });
});
