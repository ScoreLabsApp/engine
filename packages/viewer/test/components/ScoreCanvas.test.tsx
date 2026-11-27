// @vitest-environment jsdom
import { ThemeProvider, createTheme } from '@mui/material';
import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AudioPlayer } from '../../audio/AudioPlayer';
import { ScoreCanvas } from '../../src/components/ScoreCanvas';
import { LanguageProvider } from '../../src/contexts/LanguageContext';
import { ShortcutsProvider } from '../../src/contexts/ShortcutsContext';

// Mock to capture setSelection
const mockState = vi.hoisted(() => ({
  setSelection: null as ((sel: unknown) => void) | null,
}));

vi.mock('../../src/hooks/useCanvasInteraction', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/hooks/useCanvasInteraction')>();
  return {
    ...actual,
    useCanvasInteraction: (
      props: Parameters<typeof actual.useCanvasInteraction>[0],
    ) => {
      const result = actual.useCanvasInteraction(props);
      mockState.setSelection = props.setSelection as (sel: unknown) => void;
      return result;
    },
  };
});

// Mock canvas and audio context to avoid JSDOM errors
vi.mock('../../src/components/AudioPlayer', () => ({
  useAudioPlayer: () => ({
    play: vi.fn(),
    stop: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    prepare: vi.fn(),
    getMeasureTimings: vi.fn(() => []),
  }),
}));

// Mock window.speechSynthesis to prevent initialization errors
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'speechSynthesis', {
    value: {
      speak: vi.fn(),
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      getVoices: vi.fn(() => []),
    },
    writable: true,
  });

  // Mock ResizeObserver
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  // Mock canvas prototype
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    clearRect: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    roundRect: vi.fn(),
    setLineDash: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    measureText: vi.fn(() => ({ width: 0 })),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    scale: vi.fn(),
    translate: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    canvas: { width: 0, height: 0 },
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

// Mock localStorage
const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};
vi.stubGlobal('localStorage', localStorageMock);

// Mock useWorkspace with every field the toolbar reads; a missing one (say
// `hiddenPaletteButtons`) crashes NoteInputToolbar and takes the whole canvas down.
const noHiddenPaletteButtons: ReadonlySet<string> = new Set();
vi.mock('../../src/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({
    workspaceType: 'PERSONAL',
    activeSchool: null,
    advancedPalette: true,
    simplifiedMode: false,
    hiddenPaletteButtons: noHiddenPaletteButtons,
    pinnedPaletteButtons: [],
    showNoteInputStrip: false,
    setWorkspace: vi.fn(),
    toggleAdvancedPalette: vi.fn(),
    toggleSimplifiedMode: vi.fn(),
    toggleHiddenPaletteButton: vi.fn(),
    resetHiddenPaletteButtons: vi.fn(),
    togglePinnedPaletteButton: vi.fn(),
    clearPinnedPaletteButtons: vi.fn(),
    toggleNoteInputStrip: vi.fn(),
  }),
  WorkspaceProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Provide a basic theme wrapper
const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <ThemeProvider theme={createTheme()}>
    <LanguageProvider language="en">
      <ShortcutsProvider>{children}</ShortcutsProvider>
    </LanguageProvider>
  </ThemeProvider>
);

describe('ScoreCanvas Interaction', () => {
  let initialScore: Score;

  beforeEach(() => {
    // Create a score with one measure containing two notes
    const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
    const d4 = new Note(Duration.Quarter, Pitch.fromNoteName('D', 4));
    const measure = new Measure([[new NoteSet([c4]), new NoteSet([d4])]]);
    const staff = new Staff(Clef.Treble, [measure]);
    const part = new Part('Test', [staff]);
    initialScore = new Score('Toggle Test', '', { fifths: 0 }, [part]);
  });

  // These two mount the whole canvas editor and lay a score out. They take about 4.5s on an
  // idle machine and tipped past the 5s default when the rest of the suite was running beside
  // them; the suite-wide `testTimeout` in vitest.config.ts covers them now.
  it('should toggle a start repeat when multiple notes are selected in the same measure without cancelling itself out', async () => {
    const handleUpdateScore = vi.fn();

    // We mock the child renderer and simulate a selection state update directly
    // because interacting with the raw HTML canvas to select notes is impossible in JSDOM

    render(
      <Wrapper>
        <ScoreCanvas
          score={initialScore}
          onUpdateScore={handleUpdateScore}
          initialEditMode={true}
          audioPlayer={
            {
              getTrackedNotes: vi.fn(() => []),
              getMeasureTimings: vi.fn(() => []),
              prepare: vi.fn(),
              stop: vi.fn(),
              play: vi.fn(),
              pause: vi.fn(),
              seek: vi.fn(),
              getTotalDuration: vi.fn(() => 100),
              getCurrentTime: vi.fn(() => 0),
            } as unknown as AudioPlayer
          }
          zoomLevel={1}
          onZoomIn={vi.fn()}
          onZoomOut={vi.fn()}
          onResetZoom={vi.fn()}
          onTranspose={vi.fn()}
          onAbout={vi.fn()}
        />
      </Wrapper>,
    );

    // Simulate user dragging to select both notes in measure 0
    await act(async () => {
      mockState.setSelection?.([
        { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
        { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 1, voiceIndex: 0 },
      ]);
    });

    // Repeats have their own "Repeats & Bars" tab (split out of Measures)
    // The rail shortens the visible label, so find the tab by its accessible name.
    const repeatsTab = screen.getByLabelText(/^Repeats & Bars$/i);
    fireEvent.click(repeatsTab);

    // Find and click the Start Repeat button (||:)
    const startRepeatBtn = screen.getByText('||:');
    fireEvent.click(startRepeatBtn);

    // Verify onUpdateScore was called
    expect(handleUpdateScore).toHaveBeenCalledTimes(1);

    // Verify the new score contains exactly one start repeat for the measure
    const newScore = handleUpdateScore.mock.calls[0][0] as Score;
    const metadata = newScore.measureMetadata[0];

    expect(metadata).toBeDefined();
    expect(metadata.repeats).toEqual([{ type: 'start' }]);
  });

  /**
   * A glissando is a spanner: it needs a `stop` as well as a `start`. With only
   * a start the renderer has no end point and falls back to drawing all the way
   * to the edge of the system, which is what this guards against.
   */
  it('slides a glissando to the next note, not to the end of the system', async () => {
    const handleUpdateScore = vi.fn();

    render(
      <Wrapper>
        <ScoreCanvas
          score={initialScore}
          onUpdateScore={handleUpdateScore}
          initialEditMode={true}
          audioPlayer={
            {
              getTrackedNotes: vi.fn(() => []),
              getMeasureTimings: vi.fn(() => []),
              prepare: vi.fn(),
              stop: vi.fn(),
              play: vi.fn(),
              pause: vi.fn(),
              seek: vi.fn(),
              getTotalDuration: vi.fn(() => 100),
              getCurrentTime: vi.fn(() => 0),
            } as unknown as AudioPlayer
          }
          zoomLevel={1}
          onZoomIn={vi.fn()}
          onZoomOut={vi.fn()}
          onResetZoom={vi.fn()}
          onTranspose={vi.fn()}
          onAbout={vi.fn()}
        />
      </Wrapper>,
    );

    // One note selected — the first of the two in the measure.
    await act(async () => {
      mockState.setSelection?.([
        { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
      ]);
    });

    fireEvent.click(screen.getAllByText(/Ornaments/i)[0]);

    // The first button under the "Glissandi" heading is the straight glissando.
    const glissSection = screen.getByText('Glissandi').parentElement!;
    fireEvent.click(glissSection.querySelectorAll('button')[0]);

    expect(handleUpdateScore).toHaveBeenCalledTimes(1);

    const newScore = handleUpdateScore.mock.calls[0][0] as Score;
    const voice = newScore.parts[0].staves[0].measures[0].voices[0];

    expect(voice[0].glissando).toEqual({ type: 'straight', placement: 'start' });
    // The stop lands on the following note, which is what bounds the line.
    expect(voice[1].glissando).toEqual({ type: 'straight', placement: 'stop' });
  });

  it('opens a PDF import as a plain score, with no bars to review', () => {
    const shortBar = new Measure([[new NoteSet([new Note(Duration.Quarter)])]]);
    const score = new Score('Imported', '', { fifths: 0 }, [
      new Part('Part 1', [new Staff(Clef.Treble, [shortBar])]),
    ]).setInitialTimeSignature({ beats: 4, beatType: 4 });

    render(
      <Wrapper>
        <ScoreCanvas
          score={score}
          onUpdateScore={vi.fn()}
          initialEditMode={true}
          isImportedPDF={true}
          zoomLevel={1}
          onZoomIn={vi.fn()}
          onZoomOut={vi.fn()}
          onResetZoom={vi.fn()}
          onTranspose={vi.fn()}
          onAbout={vi.fn()}
        />
      </Wrapper>,
    );

    expect(screen.queryByTestId('import-review-bar')).not.toBeInTheDocument();
    expect(screen.queryByText('Bars to check', { exact: false })).not.toBeInTheDocument();
  });

  describe('Notation element selection keyboard behavior', () => {
    it('prevents default on ArrowDown and ArrowUp when a note is selected in edit mode', async () => {
      const handleUpdateScore = vi.fn();
      render(
        <Wrapper>
          <ScoreCanvas
            score={initialScore}
            onUpdateScore={handleUpdateScore}
            initialEditMode={true}
            zoomLevel={1}
            onZoomIn={vi.fn()}
            onZoomOut={vi.fn()}
            onResetZoom={vi.fn()}
            onTranspose={vi.fn()}
            onAbout={vi.fn()}
          />
        </Wrapper>,
      );

      await act(async () => {
        mockState.setSelection?.([
          { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
        ]);
      });

      const arrowDownEvent = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      });
      const preventDownSpy = vi.spyOn(arrowDownEvent, 'preventDefault');
      window.dispatchEvent(arrowDownEvent);

      expect(preventDownSpy).toHaveBeenCalled();

      const arrowUpEvent = new KeyboardEvent('keydown', {
        key: 'ArrowUp',
        bubbles: true,
        cancelable: true,
      });
      const preventUpSpy = vi.spyOn(arrowUpEvent, 'preventDefault');
      window.dispatchEvent(arrowUpEvent);

      expect(preventUpSpy).toHaveBeenCalled();
    });

    it('prevents default on ArrowDown and ArrowUp when a note is selected even in view mode', async () => {
      const handleUpdateScore = vi.fn();
      render(
        <Wrapper>
          <ScoreCanvas
            score={initialScore}
            onUpdateScore={handleUpdateScore}
            initialEditMode={false}
            zoomLevel={1}
            onZoomIn={vi.fn()}
            onZoomOut={vi.fn()}
            onResetZoom={vi.fn()}
            onTranspose={vi.fn()}
            onAbout={vi.fn()}
          />
        </Wrapper>,
      );

      await act(async () => {
        mockState.setSelection?.([
          { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
        ]);
      });

      const arrowDownEvent = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      });
      const preventDownSpy = vi.spyOn(arrowDownEvent, 'preventDefault');
      window.dispatchEvent(arrowDownEvent);

      expect(preventDownSpy).toHaveBeenCalled();
      expect(handleUpdateScore).not.toHaveBeenCalled();
    });

    it('plays the note sound when selecting a note via keyboard navigation in edit mode', async () => {
      const c4 = Pitch.fromNoteName('C', 4);
      const d4 = Pitch.fromNoteName('D', 4);
      const m1 = new Measure([
        [new NoteSet([new Note(Duration.Quarter, c4)]), new NoteSet([new Note(Duration.Quarter, d4)])],
      ]);
      const score = new Score('Playback Selection Test', '', { fifths: 0 }, [
        new Part('Piano', [new Staff(Clef.Treble, [m1])]),
      ]);
      const playPitch = vi.fn().mockResolvedValue(undefined);
      const mockAudioPlayer = {
        playPitch,
        getTrackedNotes: vi.fn(() => []),
        getMeasureTimings: vi.fn(() => []),
        prepare: vi.fn(),
        stop: vi.fn(),
        play: vi.fn(),
        pause: vi.fn(),
        seek: vi.fn(),
        getTotalDuration: vi.fn(() => 100),
        getCurrentTime: vi.fn(() => 0),
      } as unknown as AudioPlayer;

      render(
        <Wrapper>
          <ScoreCanvas
            score={score}
            onUpdateScore={vi.fn()}
            initialEditMode={true}
            audioPlayer={mockAudioPlayer}
            zoomLevel={1}
            onZoomIn={vi.fn()}
            onZoomOut={vi.fn()}
            onResetZoom={vi.fn()}
            onTranspose={vi.fn()}
            onAbout={vi.fn()}
          />
        </Wrapper>,
      );

      await act(async () => {
        mockState.setSelection?.([
          { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
        ]);
      });

      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'ArrowRight',
            code: 'ArrowRight',
            bubbles: true,
            cancelable: true,
          }),
        );
      });

      expect(playPitch).toHaveBeenCalledWith(d4, undefined, score.parts[0].instrument);
    });

    it('opens movement break dialog for following measure when an existing measure is selected and breaks into a new movement', async () => {
      const handleUpdateScore = vi.fn();
      const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
      const m1 = new Measure([[new NoteSet([c4])]]);
      const m2 = new Measure([[new NoteSet([c4])]]);
      const staff = new Staff(Clef.Treble, [m1, m2]);
      const part = new Part('Test', [staff]);
      const twoMeasureScore = new Score('Movement Break Test', '', { fifths: 0 }, [part]);

      render(
        <Wrapper>
          <ScoreCanvas
            score={twoMeasureScore}
            onUpdateScore={handleUpdateScore}
            initialEditMode={true}
            isEngraveMode={true}
            zoomLevel={1}
            onZoomIn={vi.fn()}
            onZoomOut={vi.fn()}
            onResetZoom={vi.fn()}
            onTranspose={vi.fn()}
            onAbout={vi.fn()}
          />
        </Wrapper>,
      );

      // Select measure 0
      await act(async () => {
        mockState.setSelection?.([
          { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
        ]);
      });

      // Breaks live in Engrave Mode's "Layout & Spacing" tab
      const layoutTab = screen.getByLabelText(/^Layout & Spacing$/i);
      fireEvent.click(layoutTab);

      // Click Movement Break button (Mvt)
      const mvtButtons = screen.getAllByRole('button');
      const mvtButton = mvtButtons.find(
        (b) =>
          b.getAttribute('value') === 'movementBreak' ||
          b.getAttribute('title')?.includes('Movement Break') ||
          b.textContent === 'Mvt',
      );

      expect(mvtButton).toBeDefined();
      if (mvtButton) {
        fireEvent.click(mvtButton);
      }

      // Dialog should open targeting Measure 2 (index 1)
      expect(screen.getByText(/Measure 2/i)).toBeInTheDocument();

      // Click save in the dialog
      const saveButton = screen.getByRole('button', { name: /save/i });
      fireEvent.click(saveButton);

      expect(handleUpdateScore).toHaveBeenCalled();
      const updatedScore: Score = handleUpdateScore.mock.calls[0][0];

      // Measure 0 gets pageBreak and movementNumber 'I'
      expect(updatedScore.measureMetadata[0]?.pageBreak).toBe(true);
      expect(updatedScore.measureMetadata[0]?.movementNumber).toBe('I');

      // Measure 1 gets movementNumber 'II'
      expect(updatedScore.measureMetadata[1]?.movementNumber).toBe('II');
    });
  });
});
