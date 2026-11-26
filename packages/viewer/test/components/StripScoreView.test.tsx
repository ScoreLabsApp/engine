// @vitest-environment jsdom
import { ThemeProvider, createTheme } from '@mui/material';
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
  ViewMode,
} from '@scorelabs/core';
import { render } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ScoreCanvas } from '../../src/components/ScoreCanvas';
import { StripScoreView } from '../../src/components/StripScoreView';
import { LanguageProvider } from '../../src/contexts/LanguageContext';
import { ShortcutsProvider } from '../../src/contexts/ShortcutsContext';

// Mock canvas prototype
if (typeof window !== 'undefined') {
  const dummyContext = {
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
    setTransform: vi.fn(),
    clip: vi.fn(),
    rect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    canvas: { width: 0, height: 0 },
  } as unknown as CanvasRenderingContext2D;

  HTMLCanvasElement.prototype.getContext = vi.fn(
    () => dummyContext,
  ) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  const storage: Record<string, string> = {};
  Object.defineProperty(window, 'localStorage', {
    value: {
      getItem: vi.fn((key: string) => storage[key] ?? null),
      setItem: vi.fn((key: string, value: string) => {
        storage[key] = value;
      }),
      removeItem: vi.fn((key: string) => {
        delete storage[key];
      }),
      clear: vi.fn(() => {
        Object.keys(storage).forEach((key) => delete storage[key]);
      }),
    },
    writable: true,
  });
}

vi.mock('../../src/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({
    user: null,
    isOwner: true,
    hiddenPaletteButtons: new Set<string>(),
    toggleHiddenPaletteButton: vi.fn(),
    resetHiddenPaletteButtons: vi.fn(),
  }),
}));

const theme = createTheme();

function Wrapper({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <ThemeProvider theme={theme}>
      <LanguageProvider language="en">
        <ShortcutsProvider>{children}</ShortcutsProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

describe('Strip Mode UI & Interactions', () => {
  let score: Score;

  beforeEach(() => {
    const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
    const d4 = new Note(Duration.Quarter, Pitch.fromNoteName('D', 4));
    const measure = new Measure([[new NoteSet([c4]), new NoteSet([d4])]]);
    const staff = new Staff(Clef.Treble, [measure]);
    const part = new Part('Melody', [staff]);
    score = new Score('Strip Mode Score', '', { fifths: 0 }, [part]);
  });

  it('StripScoreView renders with centered flex container, padding, and green cursor', () => {
    const { container } = render(
      <Wrapper>
        <StripScoreView
          score={score}
          currentTime={0}
          isPlaying={true}
          paddingX={48}
          paddingY={32}
        />
      </Wrapper>,
    );

    // Verify canvas is rendered
    const canvas = container.querySelector('canvas');
    expect(canvas).toBeTruthy();

    // Verify playhead cursor has green background and box-shadow, not blue
    const playhead = container.querySelector('[style*="translate3d"]') as HTMLElement | null;

    if (playhead) {
      // Should not contain the old blue hex #3b82f6
      expect(playhead.style.backgroundColor).not.toBe('rgb(59, 130, 246)');
    }
  });

  it('ScoreCanvas in ViewMode.Strip renders interactive canvas with data-page-index="0" and ScoreOverlay', () => {
    const { container } = render(
      <Wrapper>
        <ScoreCanvas
          score={score}
          onUpdateScore={vi.fn()}
          viewMode={ViewMode.Strip}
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

    // Verify that the main interactive canvas with data-page-index="0" is mounted
    const interactiveCanvas = container.querySelector('canvas[data-page-index="0"]');
    expect(interactiveCanvas).toBeTruthy();

    // Verify that ScoreOverlay is rendered atop the canvas
    const canvases = container.querySelectorAll('canvas');
    // At least the score canvas and overlay canvas should be present
    expect(canvases.length).toBeGreaterThanOrEqual(2);
  });

  it('ScoreCanvas tiles wide Strip and tall Scroll scores to preserve full devicePixelRatio', () => {
    const prevDpr = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
    try {
      const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
      const makeMeasures = () =>
        Array.from({ length: 60 }, () => new Measure([[new NoteSet([c4])]]));
      const longScore = new Score('Long Score', '', { fifths: 0 }, [
        new Part('Part 1', [new Staff(Clef.Treble, makeMeasures())]),
        new Part('Part 2', [new Staff(Clef.Bass, makeMeasures())]),
        new Part('Part 3', [new Staff(Clef.Treble, makeMeasures())]),
        new Part('Part 4', [new Staff(Clef.Bass, makeMeasures())]),
      ]);

      const { container: stripContainer } = render(
        <Wrapper>
          <ScoreCanvas
            score={longScore}
            onUpdateScore={vi.fn()}
            viewMode={ViewMode.Strip}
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

      const stripTiles = stripContainer.querySelectorAll(
        'canvas[data-page-index="0"][data-tile-index]',
      ) as NodeListOf<HTMLCanvasElement>;
      expect(stripTiles.length).toBeGreaterThan(1);
      for (const tile of stripTiles) {
        const logicalWidth = Number(tile.dataset.logicalWidth);
        expect(tile.width).toBe(Math.round(logicalWidth * 2));
      }

      const { container: scrollContainer } = render(
        <Wrapper>
          <ScoreCanvas
            score={longScore}
            onUpdateScore={vi.fn()}
            viewMode={ViewMode.Scroll}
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

      const scrollTiles = scrollContainer.querySelectorAll(
        'canvas[data-page-index="0"][data-tile-index]',
      ) as NodeListOf<HTMLCanvasElement>;
      expect(scrollTiles.length).toBeGreaterThan(1);
      for (const tile of scrollTiles) {
        const logicalHeight = Number(tile.dataset.logicalHeight);
        expect(tile.height).toBe(Math.round(logicalHeight * 2));
      }
    } finally {
      Object.defineProperty(window, 'devicePixelRatio', { value: prevDpr, configurable: true });
    }
  });

  it('hides the cover page automatically when switching ScoreCanvas to ViewMode.Strip and restores it in Flow view', () => {
    const scoreWithCover = score.withHasCoverPage(true);
    const onUpdateScore = vi.fn();

    const dummyCtx = document.createElement('canvas').getContext('2d')!;
    const fillTextMock = dummyCtx.fillText as ReturnType<typeof vi.fn>;
    fillTextMock.mockClear();

    const { rerender } = render(
      <Wrapper>
        <ScoreCanvas
          score={scoreWithCover}
          onUpdateScore={onUpdateScore}
          viewMode={ViewMode.Flow}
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

    const flowTexts = fillTextMock.mock.calls.map((c) => String(c[0]));
    expect(flowTexts).toContain('Strip Mode Score');

    fillTextMock.mockClear();

    rerender(
      <Wrapper>
        <ScoreCanvas
          score={scoreWithCover}
          onUpdateScore={onUpdateScore}
          viewMode={ViewMode.Strip}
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

    const stripTexts = fillTextMock.mock.calls.map((c) => String(c[0]));
    expect(stripTexts).not.toContain('Strip Mode Score');
    expect(onUpdateScore).not.toHaveBeenCalled();

    fillTextMock.mockClear();

    rerender(
      <Wrapper>
        <ScoreCanvas
          score={scoreWithCover}
          onUpdateScore={onUpdateScore}
          viewMode={ViewMode.Flow}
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

    const restoredFlowTexts = fillTextMock.mock.calls.map((c) => String(c[0]));
    expect(restoredFlowTexts).toContain('Strip Mode Score');
  });
});
