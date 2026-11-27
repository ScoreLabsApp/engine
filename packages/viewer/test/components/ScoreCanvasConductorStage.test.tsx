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
import { act, render } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ScoreCanvas } from '../../src/components/ScoreCanvas';
import { LanguageProvider } from '../../src/contexts/LanguageContext';
import { ShortcutsProvider } from '../../src/contexts/ShortcutsContext';

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  HandLandmarker: { createFromOptions: vi.fn() },
}));
vi.mock('../../src/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({ user: null, isOwner: true }),
}));

const dummyContext = new Proxy(
  { measureText: () => ({ width: 0 }), canvas: { width: 0, height: 0 } },
  { get: (target, key) => (key in target ? target[key as keyof typeof target] : vi.fn()) },
) as unknown as CanvasRenderingContext2D;
HTMLCanvasElement.prototype.getContext = vi.fn(
  () => dummyContext,
) as unknown as typeof HTMLCanvasElement.prototype.getContext;

const storage = new Map<string, string>([
  ['scorelabs_maestro_card_conduct', 'true'],
  ['scorelabs_maestro_card_listen', 'true'],
]);
Object.defineProperty(window, 'localStorage', {
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
    clear: () => storage.clear(),
  },
  writable: true,
});

interface ViewerApi {
  toggleConductorStage: () => void;
}

function makeScore(): Score {
  const measure = new Measure([
    [new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))])],
  ]);
  return new Score('Stage', '', { fifths: 0 }, [
    new Part('Violin', [new Staff(Clef.Treble, [measure])]),
  ]);
}

describe('ScoreCanvas and the Conductor Stage', () => {
  it('returns to the view the stage was entered from, not always Flow', () => {
    const score = makeScore();
    const onViewModeChange = vi.fn();
    const canvas = (viewMode: ViewMode) => (
      <ThemeProvider theme={createTheme()}>
        <LanguageProvider language="en">
          <ShortcutsProvider>
            <ScoreCanvas
              score={score}
              onUpdateScore={vi.fn()}
              viewMode={viewMode}
              onViewModeChange={onViewModeChange}
              zoomLevel={1}
              onZoomIn={vi.fn()}
              onZoomOut={vi.fn()}
              onResetZoom={vi.fn()}
              onTranspose={vi.fn()}
              onAbout={vi.fn()}
            />
          </ShortcutsProvider>
        </LanguageProvider>
      </ThemeProvider>
    );

    const { rerender } = render(canvas(ViewMode.Paginated));
    rerender(canvas(ViewMode.Maestro));

    const api = (window as unknown as { scoreViewerAPI: ViewerApi }).scoreViewerAPI;
    act(() => api.toggleConductorStage());

    expect(onViewModeChange).toHaveBeenLastCalledWith(ViewMode.Paginated);
  });
});
