// @vitest-environment jsdom
import { ThemeProvider, createTheme } from '@mui/material';
import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { act, render } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { ScoreCanvas } from '../../src/components/ScoreCanvas';
import { LanguageProvider } from '../../src/contexts/LanguageContext';
import { ShortcutsProvider } from '../../src/contexts/ShortcutsContext';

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

  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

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

const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};
vi.stubGlobal('localStorage', localStorageMock);

vi.mock('../../src/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({
    advancedPalette: false,
    activeSchool: null,
  }),
}));

const theme = createTheme();

const Wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThemeProvider theme={theme}>
    <LanguageProvider language="en">
      <ShortcutsProvider>{children}</ShortcutsProvider>
    </LanguageProvider>
  </ThemeProvider>
);

describe('ScoreCanvas metadata repaint', () => {
  let initialScore: Score;

  beforeEach(() => {
    const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
    const d4 = new Note(Duration.Quarter, Pitch.fromNoteName('D', 4));
    const measure = new Measure([[new NoteSet([c4]), new NoteSet([d4])]]);
    const staff = new Staff(Clef.Treble, [measure]);
    const part = new Part('Piano', [staff]);
    initialScore = new Score('Initial Title', 'Initial Composer', { fifths: 0 }, [part])
      .withSubtitle('Initial Subtitle')
      .withCopyright('Initial Copyright');
  });

  it('repaints canvas when title changes without any note changes', async () => {
    const renderSpy = vi.spyOn(ScoreRenderer.prototype, 'render');

    const { rerender } = render(
      <Wrapper>
        <ScoreCanvas
          score={initialScore}
          zoomLevel={1}
          onZoomIn={vi.fn()}
          onZoomOut={vi.fn()}
          onResetZoom={vi.fn()}
          onTranspose={vi.fn()}
          onAbout={vi.fn()}
        />
      </Wrapper>,
    );

    const initialRenderCalls = renderSpy.mock.calls.length;
    expect(initialRenderCalls).toBeGreaterThan(0);

    // Re-rendering with identical score should not trigger a repaint
    await act(async () => {
      rerender(
        <Wrapper>
          <ScoreCanvas
            score={initialScore}
            zoomLevel={1}
            onZoomIn={vi.fn()}
            onZoomOut={vi.fn()}
            onResetZoom={vi.fn()}
            onTranspose={vi.fn()}
            onAbout={vi.fn()}
          />
        </Wrapper>,
      );
    });
    expect(renderSpy.mock.calls.length).toBe(initialRenderCalls);

    // Re-rendering with changed title MUST trigger a repaint
    const retitledScore = initialScore.withTitle('Updated Title');
    await act(async () => {
      rerender(
        <Wrapper>
          <ScoreCanvas
            score={retitledScore}
            zoomLevel={1}
            onZoomIn={vi.fn()}
            onZoomOut={vi.fn()}
            onResetZoom={vi.fn()}
            onTranspose={vi.fn()}
            onAbout={vi.fn()}
          />
        </Wrapper>,
      );
    });
    expect(renderSpy.mock.calls.length).toBeGreaterThan(initialRenderCalls);

    renderSpy.mockRestore();
  });

  it('repaints canvas when composer, subtitle, or copyright changes', async () => {
    const renderSpy = vi.spyOn(ScoreRenderer.prototype, 'render');

    const { rerender } = render(
      <Wrapper>
        <ScoreCanvas
          score={initialScore}
          zoomLevel={1}
          onZoomIn={vi.fn()}
          onZoomOut={vi.fn()}
          onResetZoom={vi.fn()}
          onTranspose={vi.fn()}
          onAbout={vi.fn()}
        />
      </Wrapper>,
    );

    let previousCalls = renderSpy.mock.calls.length;

    // Change composer
    const newComposerScore = initialScore.withComposer('Beethoven');
    await act(async () => {
      rerender(
        <Wrapper>
          <ScoreCanvas
            score={newComposerScore}
            zoomLevel={1}
            onZoomIn={vi.fn()}
            onZoomOut={vi.fn()}
            onResetZoom={vi.fn()}
            onTranspose={vi.fn()}
            onAbout={vi.fn()}
          />
        </Wrapper>,
      );
    });
    expect(renderSpy.mock.calls.length).toBeGreaterThan(previousCalls);
    previousCalls = renderSpy.mock.calls.length;

    // Change subtitle
    const newSubtitleScore = newComposerScore.withSubtitle('Op. 27 No. 2');
    await act(async () => {
      rerender(
        <Wrapper>
          <ScoreCanvas
            score={newSubtitleScore}
            zoomLevel={1}
            onZoomIn={vi.fn()}
            onZoomOut={vi.fn()}
            onResetZoom={vi.fn()}
            onTranspose={vi.fn()}
            onAbout={vi.fn()}
          />
        </Wrapper>,
      );
    });
    expect(renderSpy.mock.calls.length).toBeGreaterThan(previousCalls);
    previousCalls = renderSpy.mock.calls.length;

    // Change copyright
    const newCopyrightScore = newSubtitleScore.withCopyright('© 2026 ScoreLabs');
    await act(async () => {
      rerender(
        <Wrapper>
          <ScoreCanvas
            score={newCopyrightScore}
            zoomLevel={1}
            onZoomIn={vi.fn()}
            onZoomOut={vi.fn()}
            onResetZoom={vi.fn()}
            onTranspose={vi.fn()}
            onAbout={vi.fn()}
          />
        </Wrapper>,
      );
    });
    expect(renderSpy.mock.calls.length).toBeGreaterThan(previousCalls);

    renderSpy.mockRestore();
  });
});
