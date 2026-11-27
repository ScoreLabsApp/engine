// @vitest-environment jsdom
import {
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
  defaultTuningForStringCount,
  kitPiecesFor,
} from '@scorelabs/core';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { MeasureLayout } from '../../layouts/MeasureLayout';
import { NoteLayout } from '../../layouts/NoteLayout';
import { ScoreLayout } from '../../layouts/ScoreLayout';
import { StaffLayout } from '../../layouts/StaffLayout';
import { StaffSystemLayout } from '../../layouts/StaffSystemLayout';
import { ScoreContextMenu } from '../../src/components/ContextMenu/ScoreContextMenu';
import { QuickActionsPanel } from '../../src/components/QuickActionsPanel';
import { SelectionHandlesOverlay } from '../../src/components/SelectionHandlesOverlay';
import { TabletGestureGuideDialog } from '../../src/components/TabletGestureGuideDialog';
import { DrumPadDock, TabInputDock } from '../../src/components/TabletInstrumentDock';
import { TouchTextEntryBar } from '../../src/components/TouchTextEntryBar';
import { VirtualKeyboard } from '../../src/components/VirtualKeyboard';
import { LanguageProvider } from '../../src/contexts/LanguageContext';
import { ShortcutsProvider } from '../../src/contexts/ShortcutsContext';
import { NoteSelection } from '../../src/hooks/types';
import { useScoreSearch } from '../../src/hooks/useScoreSearch';
import { useTouchCanvasGestures } from '../../src/hooks/useTouchCanvasGestures';
import { useTouchNavigation } from '../../src/hooks/useTouchNavigation';
import { DrawFab } from '../../src/pen/DrawFab';
import { PenOverlay } from '../../src/pen/PenOverlay';
import { resetPalmGuard } from '../../src/pen/palmGuard';
import { scratchOut } from '../../src/pen/penCommit';
import { isPenGhostTap } from '../../src/pen/penEvents';
import {
  computeSelectionEndpoints,
  findNearestMeasureOnPage,
  findNearestNoteSlotOnPage,
} from '../../src/utils/selectionHandles';

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <LanguageProvider language="en">
      <ShortcutsProvider>{ui}</ShortcutsProvider>
    </LanguageProvider>,
  );
}

const quarterNote = (name: string, octave = 4) =>
  new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName(name, octave))]);

function makeThreeMeasureScore(): { score: Score; layout: ScoreLayout } {
  const m0 = new Measure([
    [quarterNote('C'), quarterNote('D'), quarterNote('E'), quarterNote('F')],
  ]);
  const m1 = new Measure([
    [quarterNote('G'), quarterNote('A'), quarterNote('B'), quarterNote('C', 5)],
  ]);
  const m2 = new Measure([
    [quarterNote('D', 5), quarterNote('C', 5), quarterNote('B'), quarterNote('A')],
  ]);
  const score = new Score('Tablet Test', '', { fifths: 0 }, [
    new Part('Piano', [new Staff(Clef.Treble, [m0, m1, m2])]),
  ]);

  const mkNotes = (xs: number[]) =>
    xs.map((x, idx) => ({ noteIndex: idx, x, voiceIndex: 0 }) as NoteLayout);

  const ml0 = {
    measureIndex: 0,
    x: 40,
    width: 160,
    noteLayouts: mkNotes([60, 95, 130, 165]),
  } as MeasureLayout;
  const ml1 = {
    measureIndex: 1,
    x: 200,
    width: 160,
    noteLayouts: mkNotes([220, 255, 290, 325]),
  } as MeasureLayout;
  const ml2 = {
    measureIndex: 2,
    x: 360,
    width: 160,
    noteLayouts: mkNotes([380, 415, 450, 485]),
  } as MeasureLayout;

  const staff = {
    partIndex: 0,
    staffIndex: 0,
    y: 120,
    height: 40,
    staffLineSpacing: 10,
    measureLayouts: [ml0, ml1, ml2],
  } as StaffLayout;

  const system = {
    y: 100,
    height: 80,
    measureStartIndex: 0,
    measuresInSystem: 3,
    staffLayouts: [staff],
  } as StaffSystemLayout;

  const layout = {
    pages: [{ width: 600, height: 400, systemLayouts: [system] }],
  } as ScoreLayout;

  return { score, layout };
}

describe('Tablet, Touch & Stylus UX', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    // A pen used in one test would make the next test's fingers the hand holding it.
    resetPalmGuard();
  });

  describe('SelectionHandlesOverlay & Range Dragging', () => {
    it('computes start/end handle geometry for both single notes and full measures', () => {
      const { score, layout } = makeThreeMeasureScore();

      const noteEndpoints = computeSelectionEndpoints(
        score,
        layout,
        0,
        [{ partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 1, voiceIndex: 0 }],
        false,
        10,
      );
      expect(noteEndpoints?.isMeasureMode).toBe(false);
      expect(noteEndpoints?.start?.x).toBeLessThan(95);
      expect(noteEndpoints?.end?.x).toBeGreaterThan(95);

      const measureEndpoints = computeSelectionEndpoints(
        score,
        layout,
        0,
        [{ partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 }],
        true,
        10,
      );
      expect(measureEndpoints?.isMeasureMode).toBe(true);
      expect(measureEndpoints?.start?.x).toBe(40);
      expect(measureEndpoints?.end?.x).toBe(200);
    });

    it('finds nearest measure and note slot across a page', () => {
      const { layout } = makeThreeMeasureScore();
      expect(findNearestMeasureOnPage(layout, 0, 260, 120)).toBe(1);
      expect(findNearestMeasureOnPage(layout, 0, 420, 120)).toBe(2);

      const slot = findNearestNoteSlotOnPage(layout, 0, 288, 120, 0);
      expect(slot).toEqual({
        partIndex: 0,
        staffIndex: 0,
        measureIndex: 1,
        noteIndex: 2,
        voiceIndex: 0,
      });
    });

    it('expands a 1-measure selection across 3 measures by dragging the end handle', () => {
      const { score, layout } = makeThreeMeasureScore();

      function Harness() {
        const [selection, setSelection] = useState<NoteSelection[]>([
          { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
        ]);
        const [fullMeasure, setFullMeasure] = useState(true);

        return (
          <div>
            <div data-testid="sel-measures">
              {Array.from(new Set(selection.map((s) => s.measureIndex))).join(',')}
            </div>
            <SelectionHandlesOverlay
              score={score}
              layout={layout}
              pageIndex={0}
              scale={1}
              zoomLevel={1}
              staffLineSpacing={10}
              enabled={true}
              selection={selection}
              isFullMeasureSelection={fullMeasure}
              setSelection={setSelection}
              setIsFullMeasureSelection={setFullMeasure}
            />
          </div>
        );
      }

      const { container } = renderWithProviders(<Harness />);
      const overlayRoot = container.querySelector(
        '[data-selection-handles-overlay="0"]',
      ) as HTMLElement;
      overlayRoot.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 600,
          height: 400,
          right: 600,
          bottom: 400,
          x: 0,
          y: 0,
          toJSON: () => {},
        }) as DOMRect;

      const endHandle = screen.getByLabelText('End of selection');
      fireEvent.pointerDown(endHandle, { pointerId: 1, button: 0, clientX: 200, clientY: 180 });
      fireEvent.pointerMove(endHandle, { pointerId: 1, clientX: 430, clientY: 180 });
      fireEvent.pointerUp(endHandle, { pointerId: 1, clientX: 430, clientY: 180 });

      expect(screen.getByTestId('sel-measures').textContent).toBe('0,1,2');
    });

    it('renders above-finger pitch loupe for touch and side pill for stylus', () => {
      const { score, layout } = makeThreeMeasureScore();
      const pitch = Pitch.fromNoteName('F', 5).withAlter(1);

      const { container, rerender } = renderWithProviders(
        <SelectionHandlesOverlay
          score={score}
          layout={layout}
          pageIndex={0}
          scale={1}
          zoomLevel={1}
          staffLineSpacing={10}
          enabled={false}
          selection={[]}
          isFullMeasureSelection={false}
          setSelection={vi.fn()}
          setIsFullMeasureSelection={vi.fn()}
          pitchFeedback={{ pitch, x: 120, y: 110, pointerType: 'touch' }}
        />,
      );

      const touchLoupe = container.querySelector('[data-pitch-drag-loupe="touch"]');
      expect(touchLoupe?.textContent).toBe('F♯5');

      rerender(
        <LanguageProvider language="en">
          <ShortcutsProvider>
            <SelectionHandlesOverlay
              score={score}
              layout={layout}
              pageIndex={0}
              scale={1}
              zoomLevel={1}
              staffLineSpacing={10}
              enabled={false}
              selection={[]}
              isFullMeasureSelection={false}
              setSelection={vi.fn()}
              setIsFullMeasureSelection={vi.fn()}
              pitchFeedback={{ pitch, x: 120, y: 110, pointerType: 'pen' }}
            />
          </ShortcutsProvider>
        </LanguageProvider>,
      );

      expect(container.querySelector('[data-pitch-drag-loupe="pen"]')?.textContent).toBe('F♯5');
    });
  });

  describe('QuickActionsPanel with Undo, Pitch Step & Clipboard', () => {
    it('renders Undo, Pitch Step, Copy, Duplicate, and Paste in touch/stylus mode', () => {
      const onUndo = vi.fn();
      const onPitchUp = vi.fn();
      const onCopy = vi.fn();
      const onPaste = vi.fn();
      const onOctaveShift = vi.fn();

      renderWithProviders(
        <QuickActionsPanel
          context="note"
          anchor={{ pageIndex: 0, x: 200, y: 160 }}
          pageWidth={600}
          zoomLevel={1}
          isTouchMode={true}
          hasClipboard={true}
          actions={{
            onUndo,
            canUndo: true,
            onPitchUp,
            onPitchDown: vi.fn(),
            onOctaveShift,
            onCopy,
            onPaste,
            onRepeatSelection: vi.fn(),
            onAccidentalChange: vi.fn(),
            onDelete: vi.fn(),
          }}
        />,
      );

      fireEvent.click(screen.getByLabelText('Undo'));
      expect(onUndo).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByLabelText('Step pitch up'));
      expect(onPitchUp).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByLabelText('Copy'));
      expect(onCopy).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByLabelText('Paste'));
      expect(onPaste).toHaveBeenCalledTimes(1);

      // Accidental picker exposes octave shifts on tablets
      fireEvent.click(screen.getByLabelText('Accidentals'));
      fireEvent.click(screen.getByLabelText('Octave up'));
      expect(onOctaveShift).toHaveBeenCalledWith(12);

      // Regression guard: toolbar inside the 0px centering flex wrapper must not collapse to 0px
      const toolbar = screen.getByRole('toolbar', { name: 'Quick actions' });
      const computed = window.getComputedStyle(toolbar);
      expect(computed.flexShrink).toBe('0');
    });
  });

  describe('DrawFab Stylus Dock', () => {
    it('switches stylus between Write and Select modes, toggles V1/V2, and triggers Undo/Redo', () => {
      const onPenInputModeChange = vi.fn();
      const onVoiceChange = vi.fn();
      const onUndo = vi.fn();

      renderWithProviders(
        <DrawFab
          active={false}
          onToggle={vi.fn()}
          stylusMode={true}
          penInputMode="write"
          onPenInputModeChange={onPenInputModeChange}
          activeVoice={0}
          onVoiceChange={onVoiceChange}
          onUndo={onUndo}
          onRedo={vi.fn()}
          canUndo={true}
          canRedo={false}
        />,
      );

      const writeBtn = screen.getByText('Write').closest('button')!;
      const selectBtn = screen.getByText('Select').closest('button')!;
      expect(writeBtn.getAttribute('aria-pressed')).toBe('true');
      expect(selectBtn.getAttribute('aria-pressed')).toBe('false');

      fireEvent.click(selectBtn);
      expect(onPenInputModeChange).toHaveBeenCalledWith('select');

      fireEvent.click(screen.getByLabelText('Voice 2'));
      expect(onVoiceChange).toHaveBeenCalledWith(1);

      fireEvent.click(screen.getByLabelText('Undo'));
      expect(onUndo).toHaveBeenCalledTimes(1);
      expect((screen.getByLabelText('Redo') as HTMLButtonElement).disabled).toBe(true);
    });
  });

  describe('PenOverlay Stylus Hold-to-Grab, No Context Menu & Select Mode', () => {
    it('delegates stylus drag to canvas when selectOnly is active without drawing ink', () => {
      const { score, layout } = makeThreeMeasureScore();
      const onWrite = vi.fn();
      const onMouseDown = vi.fn();
      const onMouseMove = vi.fn();
      const onMouseUp = vi.fn();

      const { container } = renderWithProviders(
        <div style={{ position: 'relative', width: 600, height: 400 }}>
          <canvas
            width={600}
            height={400}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
          />
          <PenOverlay
            layout={layout}
            pageIndex={0}
            score={score}
            voiceIndex={0}
            enabled={true}
            selectOnly={true}
            scale={1}
            onWrite={onWrite}
          />
        </div>,
      );

      const penRoot = container.querySelector('[data-pen-overlay="0"]') as HTMLElement;
      penRoot.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 600,
          height: 400,
          right: 600,
          bottom: 400,
          x: 0,
          y: 0,
          toJSON: () => {},
        }) as DOMRect;
      const canvas = container.querySelector('canvas')!;

      fireEvent.pointerDown(canvas, {
        pointerId: 7,
        pointerType: 'pen',
        button: 0,
        clientX: 60,
        clientY: 120,
      });
      fireEvent.pointerMove(canvas, {
        pointerId: 7,
        pointerType: 'pen',
        buttons: 1,
        clientX: 250,
        clientY: 140,
      });
      fireEvent.pointerUp(canvas, {
        pointerId: 7,
        pointerType: 'pen',
        button: 0,
        clientX: 250,
        clientY: 140,
      });

      expect(onWrite).not.toHaveBeenCalled();
      expect(onMouseDown).toHaveBeenCalledTimes(1);
      expect(onMouseMove).toHaveBeenCalledTimes(1);
      expect(onMouseUp).toHaveBeenCalledTimes(1);
    });

    it('switches a 450ms stationary stylus hold on a notehead from ink into canvas pitch drag', () => {
      vi.useFakeTimers();
      const { score, layout } = makeThreeMeasureScore();
      const onWrite = vi.fn();
      const onMouseDown = vi.fn();
      const onMouseMove = vi.fn();
      const onMouseUp = vi.fn();

      const { container } = renderWithProviders(
        <div style={{ position: 'relative', width: 600, height: 400 }}>
          <canvas
            width={600}
            height={400}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
          />
          <PenOverlay
            layout={layout}
            pageIndex={0}
            score={score}
            voiceIndex={0}
            enabled={true}
            scale={1}
            hasDraggableNoteAt={() => true}
            onWrite={onWrite}
          />
        </div>,
      );

      const penRoot = container.querySelector('[data-pen-overlay="0"]') as HTMLElement;
      penRoot.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 600,
          height: 400,
          right: 600,
          bottom: 400,
          x: 0,
          y: 0,
          toJSON: () => {},
        }) as DOMRect;
      const canvas = container.querySelector('canvas')!;

      act(() => {
        fireEvent.pointerDown(canvas, {
          pointerId: 9,
          pointerType: 'pen',
          button: 0,
          clientX: 95,
          clientY: 120,
        });
        vi.advanceTimersByTime(300);
      });
      // Not yet: a short rest on a note may still be the start of a head written over it.
      expect(onMouseDown).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(200);
      });

      expect(onMouseDown).toHaveBeenCalledTimes(1);
      // Slide stylus up to repitch
      act(() => {
        fireEvent.pointerMove(canvas, {
          pointerId: 9,
          pointerType: 'pen',
          buttons: 1,
          clientX: 95,
          clientY: 100,
        });
        fireEvent.pointerUp(canvas, {
          pointerId: 9,
          pointerType: 'pen',
          button: 0,
          clientX: 95,
          clientY: 100,
        });
      });

      expect(onMouseMove).toHaveBeenCalledTimes(1);
      expect(onMouseUp).toHaveBeenCalledTimes(1);
      expect(onWrite).not.toHaveBeenCalled();
    });

    it('keeps a small head scribbled over a note as ink instead of grabbing the note', () => {
      vi.useFakeTimers();
      const { score, layout } = makeThreeMeasureScore();
      const onMouseDown = vi.fn();

      const { container } = renderWithProviders(
        <div style={{ position: 'relative', width: 600, height: 400 }}>
          <canvas width={600} height={400} onMouseDown={onMouseDown} />
          <PenOverlay
            layout={layout}
            pageIndex={0}
            score={score}
            voiceIndex={0}
            enabled={true}
            scale={1}
            hasDraggableNoteAt={() => true}
            onWrite={vi.fn()}
          />
        </div>,
      );
      const penRoot = container.querySelector('[data-pen-overlay="0"]') as HTMLElement;
      penRoot.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 600,
          height: 400,
          right: 600,
          bottom: 400,
          x: 0,
          y: 0,
        }) as DOMRect;
      const canvas = container.querySelector('canvas')!;
      const space = layout.pages[0].systemLayouts[0].staffLayouts[0].staffLineSpacing;
      const k = 600 / layout.pages[0].width;
      // A tight, slow circle — never more than a quarter space from where it started.
      const r = space * 0.12 * k;

      act(() => {
        fireEvent.pointerDown(canvas, {
          pointerId: 12,
          pointerType: 'pen',
          button: 0,
          clientX: 95,
          clientY: 120,
        });
        for (let i = 1; i <= 12; i++) {
          vi.advanceTimersByTime(50);
          const a = (i / 6) * Math.PI * 2;
          fireEvent.pointerMove(canvas, {
            pointerId: 12,
            pointerType: 'pen',
            buttons: 1,
            clientX: 95 + r - r * Math.cos(a),
            clientY: 120 + r * Math.sin(a),
          });
        }
      });

      expect(onMouseDown).not.toHaveBeenCalled();
      expect(container.querySelectorAll('[data-pen-overlay="0"] path').length).toBe(1);
    });

    it('never opens the context menu from a stylus hold or its barrel button', () => {
      vi.useFakeTimers();
      const { score, layout } = makeThreeMeasureScore();
      const onContextMenu = vi.fn();

      const { container } = renderWithProviders(
        <div style={{ position: 'relative', width: 600, height: 400 }}>
          <canvas width={600} height={400} onContextMenu={onContextMenu} />
          <PenOverlay
            layout={layout}
            pageIndex={0}
            score={score}
            voiceIndex={0}
            enabled={true}
            scale={1}
            hasDraggableNoteAt={() => false}
            onWrite={vi.fn()}
          />
        </div>,
      );

      const penRoot = container.querySelector('[data-pen-overlay="0"]') as HTMLElement;
      penRoot.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 600,
          height: 400,
          right: 600,
          bottom: 400,
          x: 0,
          y: 0,
        }) as DOMRect;
      const canvas = container.querySelector('canvas')!;

      act(() => {
        fireEvent.pointerDown(canvas, {
          pointerId: 11,
          pointerType: 'pen',
          button: 0,
          clientX: 180,
          clientY: 120,
        });
        vi.advanceTimersByTime(1500);
        // The browser's own long-press menu event, as a pen hold fires it.
        fireEvent.contextMenu(canvas, { clientX: 180, clientY: 120 });
        fireEvent.pointerUp(canvas, { pointerId: 11, pointerType: 'pen', button: 0 });
        fireEvent.pointerDown(canvas, {
          pointerId: 13,
          pointerType: 'pen',
          button: 2,
          clientX: 180,
          clientY: 120,
        });
      });

      expect(onContextMenu).not.toHaveBeenCalled();
    });

    it('draws nothing for a stroke started far from every staff', () => {
      const { score, layout } = makeThreeMeasureScore();
      const page = layout.pages[0];

      const { container } = renderWithProviders(
        <div style={{ position: 'relative', width: 600, height: 400 }}>
          <canvas width={600} height={400} />
          <PenOverlay
            layout={layout}
            pageIndex={0}
            score={score}
            voiceIndex={0}
            enabled={true}
            scale={1}
            onWrite={vi.fn()}
          />
        </div>,
      );
      const penRoot = container.querySelector('[data-pen-overlay="0"]') as HTMLElement;
      const k = 600 / page.width;
      penRoot.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 600,
          height: page.height * k,
          right: 600,
          bottom: page.height * k,
          x: 0,
          y: 0,
        }) as DOMRect;
      const canvas = container.querySelector('canvas')!;
      // The bottom of the page, far under the only system.
      const y = (page.height - 5) * k;

      fireEvent.pointerDown(canvas, {
        pointerId: 14,
        pointerType: 'pen',
        button: 0,
        clientX: 300,
        clientY: y,
      });
      fireEvent.pointerMove(canvas, {
        pointerId: 14,
        pointerType: 'pen',
        buttons: 1,
        clientX: 340,
        clientY: y + 10,
      });

      expect(container.querySelectorAll('[data-pen-overlay="0"] path').length).toBe(0);
      fireEvent.pointerUp(canvas, {
        pointerId: 14,
        pointerType: 'pen',
        button: 0,
        clientX: 340,
        clientY: y + 10,
      });
    });
  });

  describe('PenOverlay ghost tap & palm rejection', () => {
    const mount = (props: Partial<React.ComponentProps<typeof PenOverlay>>, canvasProps = {}) => {
      const { score, layout } = makeThreeMeasureScore();
      const utils = renderWithProviders(
        <div style={{ position: 'relative', width: 600, height: 400 }}>
          <canvas width={600} height={400} {...canvasProps} />
          <PenOverlay
            layout={layout}
            pageIndex={0}
            score={score}
            voiceIndex={0}
            enabled={true}
            scale={1}
            onWrite={vi.fn()}
            {...props}
          />
        </div>,
      );
      const penRoot = utils.container.querySelector('[data-pen-overlay="0"]') as HTMLElement;
      const k = 600 / layout.pages[0].width;
      penRoot.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 600,
          height: 400,
          right: 600,
          bottom: 400,
          x: 0,
          y: 0,
        }) as DOMRect;
      const staff = layout.pages[0].systemLayouts[0].staffLayouts[0];
      return { ...utils, canvas: utils.container.querySelector('canvas')!, k, staff };
    };

    it('enters the hover ghost on a pen press that slid a little as it landed', () => {
      vi.useFakeTimers();
      const downs: Event[] = [];
      const onMouseUp = vi.fn();
      const { canvas, container, k, staff } = mount(
        { hasGhostNote: true },
        { onMouseDown: (e: React.MouseEvent) => downs.push(e.nativeEvent), onMouseUp },
      );
      const x = staff.measureLayouts[0].x * k + 30;
      const y = staff.y * k;
      // jsdom has no layout: the press is dispatched where the canvas is found.
      document.elementFromPoint = () => canvas;

      act(() => {
        fireEvent.pointerDown(canvas, {
          pointerId: 21,
          pointerType: 'pen',
          button: 0,
          clientX: x,
          clientY: y,
        });
        fireEvent.pointerMove(canvas, {
          pointerId: 21,
          pointerType: 'pen',
          buttons: 1,
          clientX: x + 2,
          clientY: y + 1.5,
        });
        fireEvent.pointerUp(canvas, {
          pointerId: 21,
          pointerType: 'pen',
          button: 0,
          clientX: x + 2,
          clientY: y + 1.5,
        });
      });
      expect(downs).toHaveLength(1);
      expect(isPenGhostTap(downs[0])).toBe(true);
      expect(container.querySelectorAll('[data-pen-overlay="0"] path').length).toBe(0);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(onMouseUp).toHaveBeenCalledTimes(1);
    });

    it('swallows the hand resting on the glass while the pen writes', () => {
      const onPointerDown = vi.fn();
      const { canvas, k, staff } = mount({}, {});
      canvas.parentElement!.parentElement!.addEventListener('pointerdown', onPointerDown);
      const x = staff.measureLayouts[0].x * k + 30;
      const y = staff.y * k;

      fireEvent.pointerDown(canvas, {
        pointerId: 31,
        pointerType: 'pen',
        button: 0,
        clientX: x,
        clientY: y,
      });
      fireEvent.pointerDown(canvas, {
        pointerId: 32,
        pointerType: 'touch',
        button: 0,
        clientX: x + 200,
        clientY: y + 150,
      });
      const palmEvents = onPointerDown.mock.calls.filter(
        ([e]) => (e as PointerEvent).pointerId === 32,
      );
      expect(palmEvents).toHaveLength(0);
      fireEvent.pointerUp(canvas, {
        pointerId: 31,
        pointerType: 'pen',
        button: 0,
        clientX: x,
        clientY: y,
      });
    });
  });

  describe('VirtualKeyboard Two-Handed Step Entry', () => {
    it('exposes step-entry controls and ignores horizontal swipe pan across keys', () => {
      const onNoteClick = vi.fn();
      const onDurationChange = vi.fn();
      const onEnterRest = vi.fn();
      const onChordModeChange = vi.fn();

      const { container } = renderWithProviders(
        <VirtualKeyboard
          isEditMode={true}
          selectedDuration={Duration.Quarter}
          onDurationChange={onDurationChange}
          onEnterRest={onEnterRest}
          chordMode={false}
          onChordModeChange={onChordModeChange}
          onNoteClick={onNoteClick}
          minMidi={60}
          maxMidi={72}
        />,
      );

      fireEvent.click(screen.getByLabelText('Eighth Note'));
      expect(onDurationChange).toHaveBeenCalledWith(Duration.Eighth);

      fireEvent.click(screen.getByLabelText('Enter rest'));
      expect(onEnterRest).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByLabelText('Chord mode'));
      expect(onChordModeChange).toHaveBeenCalledWith(true);

      const c4Label = screen.getByText('C4');
      const c4Key = c4Label.parentElement!;

      // Horizontal swipe (> 10px) scrolls the piano without firing a stray note
      fireEvent.pointerDown(c4Key, { pointerId: 1, button: 0, clientX: 100, clientY: 50 });
      fireEvent.pointerUp(c4Key, { pointerId: 1, button: 0, clientX: 145, clientY: 50 });
      expect(onNoteClick).not.toHaveBeenCalled();

      // Clean tap fires the note immediately on pointerUp
      fireEvent.pointerDown(c4Key, { pointerId: 2, button: 0, clientX: 100, clientY: 50 });
      fireEvent.pointerUp(c4Key, { pointerId: 2, button: 0, clientX: 102, clientY: 51 });
      expect(onNoteClick).toHaveBeenCalledWith(60);
      expect(container).toBeDefined();
    });
  });

  describe('Measure Header Hit-Testing, Pitch Long-Press, Multi-Finger Undo/Redo & Scrub Entry', () => {
    it('jumps a full octave on 380ms long-press of pitch-down / pitch-up without firing step click', () => {
      vi.useFakeTimers();
      const onPitchUp = vi.fn();
      const onPitchDown = vi.fn();
      const onOctaveShift = vi.fn();

      renderWithProviders(
        <QuickActionsPanel
          context="note"
          anchor={{ pageIndex: 0, x: 200, y: 160 }}
          pageWidth={600}
          zoomLevel={1}
          isTouchMode={true}
          actions={{
            onPitchUp,
            onPitchDown,
            onOctaveShift,
            onDelete: vi.fn(),
          }}
        />,
      );

      const upBtn = screen.getByLabelText('Step pitch up');
      act(() => {
        fireEvent.pointerDown(upBtn, { pointerId: 1, button: 0 });
        vi.advanceTimersByTime(400);
      });
      expect(onOctaveShift).toHaveBeenCalledWith(12);

      // Subsequent click on release must be suppressed after long-press
      fireEvent.pointerUp(upBtn, { pointerId: 1, button: 0 });
      fireEvent.click(upBtn);
      expect(onPitchUp).not.toHaveBeenCalled();
    });

    it('detects bar-number / measure-header hits above the top staff across measures', () => {
      const { score, layout } = makeThreeMeasureScore();
      (layout.pages[0].systemLayouts[0].staffLayouts[0] as unknown as { x: number }).x = 40;
      (
        layout.pages[0].systemLayouts[0].staffLayouts[0] as unknown as {
          preMeasureLayout: { width: number };
        }
      ).preMeasureLayout = { width: 20 };

      const { result } = renderHook(() =>
        useScoreSearch({
          score,
          layout,
          currentPage: 0,
          layoutConfig: DEFAULT_LAYOUT_CONFIG,
        }),
      );

      // staff.y = 120, ls = 10 -> header strip is [62, 96]
      expect(result.current.findMeasureHeaderAt(30, 80, 0)).toEqual({
        measureIndex: 0,
        partIndex: 0,
        staffIndex: 0,
      });
      expect(result.current.findMeasureHeaderAt(400, 80, 0)).toEqual({
        measureIndex: 2,
        partIndex: 0,
        staffIndex: 0,
      });
      expect(result.current.findMeasureHeaderAt(400, 120, 0)).toBeNull();
    });

    it('fires 2-finger tap Undo and 3-finger tap Redo without triggering on pans', () => {
      const onTwoFingerTap = vi.fn();
      const onThreeFingerTap = vi.fn();

      function NavHarness() {
        const [el, setEl] = useState<HTMLDivElement | null>(null);
        useTouchNavigation({
          root: el,
          scroller: el,
          zoom: 1,
          zoomEnabled: true,
          onTwoFingerTap,
          onThreeFingerTap,
        });
        return (
          <div ref={setEl} data-testid="nav-scroller">
            <div>score</div>
          </div>
        );
      }

      render(<NavHarness />);
      const scroller = screen.getByTestId('nav-scroller');
      const mkTouch = (id: number, x: number, y: number) =>
        ({ identifier: id, clientX: x, clientY: y, target: scroller }) as unknown as Touch;

      // Stationary 2-finger tap -> Undo
      fireEvent.touchStart(scroller, {
        touches: [mkTouch(1, 100, 100), mkTouch(2, 160, 100)],
      });
      fireEvent.touchEnd(scroller, {
        touches: [],
        changedTouches: [mkTouch(1, 100, 100), mkTouch(2, 160, 100)],
      });
      expect(onTwoFingerTap).toHaveBeenCalledTimes(1);

      // Stationary 3-finger tap -> Redo
      fireEvent.touchStart(scroller, {
        touches: [mkTouch(1, 100, 100), mkTouch(2, 150, 100), mkTouch(3, 200, 100)],
      });
      fireEvent.touchEnd(scroller, {
        touches: [],
        changedTouches: [mkTouch(1, 100, 100), mkTouch(2, 150, 100), mkTouch(3, 200, 100)],
      });
      expect(onThreeFingerTap).toHaveBeenCalledTimes(1);

      // 2-finger pan (> 12px movement) -> must NOT fire Undo
      fireEvent.touchStart(scroller, {
        touches: [mkTouch(1, 100, 100), mkTouch(2, 160, 100)],
      });
      fireEvent.touchMove(scroller, {
        touches: [mkTouch(1, 100, 140), mkTouch(2, 160, 140)],
      });
      fireEvent.touchEnd(scroller, {
        touches: [],
        changedTouches: [mkTouch(1, 100, 140), mkTouch(2, 160, 140)],
      });
      expect(onTwoFingerTap).toHaveBeenCalledTimes(1);
    });

    it('arms 1-gesture rest pitch scrubbing after 180ms hold and commits on vertical slide + release', () => {
      vi.useFakeTimers();
      const onScrubPreview = vi.fn();
      const onScrubCommit = vi.fn();

      function ScrubHarness() {
        const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
        useTouchCanvasGestures({
          scroller,
          enabled: true,
          canImmediateDragAt: () => false,
          canScrubNoteAt: () => true,
          onScrubPreview,
          onScrubCommit,
          currentPage: 0,
        });
        return (
          <div ref={setScroller}>
            <canvas data-testid="scrub-canvas" data-page-index="0" width={600} height={400} />
          </div>
        );
      }

      render(<ScrubHarness />);
      const canvas = screen.getByTestId('scrub-canvas') as HTMLCanvasElement;
      canvas.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 600,
          height: 400,
          right: 600,
          bottom: 400,
          x: 0,
          y: 0,
          toJSON: () => {},
        }) as DOMRect;
      const touchAt = (x: number, y: number) =>
        ({ identifier: 1, clientX: x, clientY: y, target: canvas }) as unknown as Touch;

      act(() => {
        fireEvent.touchStart(canvas, { touches: [touchAt(120, 120)] });
        vi.advanceTimersByTime(200);
      });
      expect(onScrubPreview).toHaveBeenCalledWith(120, 120, 0);

      act(() => {
        fireEvent.touchMove(canvas, { touches: [touchAt(120, 95)] });
        fireEvent.touchEnd(canvas, { touches: [], changedTouches: [touchAt(120, 95)] });
      });
      expect(onScrubPreview).toHaveBeenLastCalledWith(120, 95, 0);
      expect(onScrubCommit).toHaveBeenCalledWith(120, 95, 0);
    });

    it('keeps context menu submenus open on touch despite synthetic mouseleave events', () => {
      vi.useFakeTimers();
      renderWithProviders(
        <ScoreContextMenu
          contextMenu={{
            position: { x: 180, y: 160 },
            target: {
              type: 'note',
              note: { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 },
            },
          }}
          onClose={vi.fn()}
          actions={{
            isEditMode: true,
            onDurationChange: vi.fn(),
          }}
        />,
      );

      const durationItem = screen.getByText('Duration').closest('li')!;
      fireEvent.pointerDown(durationItem, { pointerType: 'touch', button: 0 });
      fireEvent.click(durationItem);
      expect(screen.getByText('Quarter Note')).toBeDefined();

      // Synthetic touch mouseLeave must not close the submenu after 280ms
      act(() => {
        fireEvent.mouseLeave(durationItem);
        vi.advanceTimersByTime(350);
      });
      expect(screen.getByText('Quarter Note')).toBeDefined();
    });
  });

  describe('Staff-Aware Tab & Drum Docks, Touch Chord/Lyric Bars, Movable Dock, Eraser & Gesture Guide', () => {
    it('renders TabInputDock fretboard + numpad and enters frets on strings', () => {
      const onSelectString = vi.fn();
      const onEnterFretOnString = vi.fn();
      const onTypeFretDigit = vi.fn();
      const onClearFret = vi.fn();

      renderWithProviders(
        <TabInputDock
          tuning={defaultTuningForStringCount(6)}
          activeString={1}
          activeFret={0}
          onSelectString={onSelectString}
          onEnterFretOnString={onEnterFretOnString}
          onTypeFretDigit={onTypeFretDigit}
          onClearFret={onClearFret}
        />,
      );

      fireEvent.click(screen.getByLabelText('String 3'));
      expect(onSelectString).toHaveBeenCalledWith(3);

      const s2f5 = screen.getByLabelText('String 2 fret 5');
      fireEvent.pointerDown(s2f5, { pointerId: 1, button: 0, clientX: 80, clientY: 40 });
      fireEvent.pointerUp(s2f5, { pointerId: 1, button: 0, clientX: 81, clientY: 40 });
      expect(onEnterFretOnString).toHaveBeenCalledWith(2, 5, false);

      fireEvent.click(screen.getByTestId('tab-digit-7'));
      expect(onTypeFretDigit).toHaveBeenCalledWith(7);

      fireEvent.click(screen.getByText('Clear'));
      expect(onClearFret).toHaveBeenCalledTimes(1);
    });

    it('renders DrumPadDock with localized kit pads and triggers drum hits', () => {
      const onHitPiece = vi.fn();
      const pieces = kitPiecesFor();

      renderWithProviders(<DrumPadDock pieces={pieces} chordMode={true} onHitPiece={onHitPiece} />);

      fireEvent.click(screen.getByText('Snare'));
      expect(onHitPiece).toHaveBeenCalledWith(expect.objectContaining({ unpitched: 38 }), true);
    });

    it('renders TouchTextEntryBar for both chord tokens and lyric syllables without stealing focus', () => {
      const onAppendToken = vi.fn();
      const onNextBeat = vi.fn();
      const onHyphenNext = vi.fn();
      const onDone = vi.fn();

      const { rerender } = renderWithProviders(
        <TouchTextEntryBar
          mode="chord"
          onAppendToken={onAppendToken}
          onPrevBeat={vi.fn()}
          onNextBeat={onNextBeat}
          onNextBar={vi.fn()}
          onDone={onDone}
        />,
      );

      fireEvent.click(screen.getByText('maj7'));
      expect(onAppendToken).toHaveBeenCalledWith('maj7');
      fireEvent.click(screen.getByLabelText('Next position'));
      expect(onNextBeat).toHaveBeenCalledTimes(1);

      rerender(
        <LanguageProvider language="en">
          <ShortcutsProvider>
            <TouchTextEntryBar
              mode="lyric"
              onHyphenNext={onHyphenNext}
              onMelismaNext={vi.fn()}
              onPrevNote={vi.fn()}
              onNextNote={vi.fn()}
              onDone={onDone}
            />
          </ShortcutsProvider>
        </LanguageProvider>,
      );

      fireEvent.click(screen.getByText('Syllable (-)'));
      expect(onHyphenNext).toHaveBeenCalledTimes(1);
    });

    it('cycles DrawFab dock position (right -> left -> center) and opens TabletGestureGuideDialog', () => {
      const onOpenGestureGuide = vi.fn();
      const { container } = renderWithProviders(
        <>
          <DrawFab
            active={false}
            onToggle={vi.fn()}
            stylusMode={true}
            onOpenGestureGuide={onOpenGestureGuide}
          />
          <TabletGestureGuideDialog open={true} onClose={vi.fn()} />
        </>,
      );

      const dock = container.querySelector('[data-dock-position]') as HTMLElement;
      expect(dock.getAttribute('data-dock-position')).toBe('right');

      const posHandle = screen.getByTestId('dock-position-handle');
      fireEvent.pointerDown(posHandle, { pointerId: 1, button: 0, clientX: 900 });
      fireEvent.pointerUp(posHandle, { pointerId: 1, button: 0, clientX: 900 });
      expect(dock.getAttribute('data-dock-position')).toBe('left');

      fireEvent.click(screen.getByLabelText('Touch & stylus guide'));
      expect(onOpenGestureGuide).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Touch & stylus gestures')).toBeDefined();
      expect(screen.getByText('Finger gestures')).toBeDefined();
    });

    it('silences notes across a barline with cross-bar scratchOut and hardware stylus eraser', () => {
      const { score, layout } = makeThreeMeasureScore();
      const staff = layout.pages[0].systemLayouts[0].staffLayouts[0];
      // Add y coordinates to noteLayouts so scratchOut bounding box hits notes in both bar 0 and bar 1
      staff.measureLayouts[0].noteLayouts.forEach((nl) => {
        (nl as unknown as { y: number }).y = 120;
      });
      staff.measureLayouts[1].noteLayouts.forEach((nl) => {
        (nl as unknown as { y: number }).y = 120;
      });

      const bar0 = {
        staff,
        measure: staff.measureLayouts[0],
        frame: { middleY: staff.y, space: 10 },
      };

      // Scratch spanning from last note of bar 0 (x=165) across barline into first note of bar 1 (x=220)
      const erased = scratchOut(score, bar0, 0, {
        minX: 160,
        maxX: 225,
        minY: 112,
        maxY: 128,
      });
      expect(erased?.count).toBe(2);
      expect(erased?.score.parts[0].staves[0].measures[0].voices[0][3].isRest).toBe(true);
      expect(erased?.score.parts[0].staves[0].measures[1].voices[0][0].isRest).toBe(true);

      // Also verify hardware stylus eraser tail (`button === 5`) in PenOverlay
      const onWrite = vi.fn();
      const { container } = renderWithProviders(
        <div style={{ position: 'relative', width: 600, height: 400 }}>
          <canvas width={600} height={400} />
          <PenOverlay
            layout={layout}
            pageIndex={0}
            score={score}
            voiceIndex={0}
            enabled={true}
            scale={1}
            onWrite={onWrite}
          />
        </div>,
      );

      const penRoot = container.querySelector('[data-pen-overlay="0"]') as HTMLElement;
      penRoot.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 600,
          height: 400,
          right: 600,
          bottom: 400,
          x: 0,
          y: 0,
          toJSON: () => {},
        }) as DOMRect;
      const canvas = container.querySelector('canvas')!;

      fireEvent.pointerDown(canvas, {
        pointerId: 41,
        pointerType: 'pen',
        button: 5,
        buttons: 32,
        clientX: 160,
        clientY: 120,
      });
      fireEvent.pointerMove(canvas, {
        pointerId: 41,
        pointerType: 'pen',
        buttons: 32,
        clientX: 228,
        clientY: 120,
      });
      fireEvent.pointerUp(canvas, {
        pointerId: 41,
        pointerType: 'pen',
        button: 5,
        buttons: 0,
        clientX: 228,
        clientY: 120,
      });

      expect(onWrite).toHaveBeenCalledWith(expect.objectContaining({ erased: 2 }));
    });
  });
});
