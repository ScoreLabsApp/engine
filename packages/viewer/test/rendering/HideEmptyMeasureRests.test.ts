import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

function makeScore(measures: Measure[]): Score {
  return new Score(
    'Stylus',
    '',
    { fifths: 0 },
    [new Part('Piano', [new Staff(Clef.Treble, measures)])],
    120,
    Duration.Quarter,
  );
}

function renderStats(score: Score, hideEmptyMeasureRests: boolean) {
  const config = {
    ...DEFAULT_LAYOUT_CONFIG,
    measuresPerLine: 4,
    hideEmptyMeasureRests,
  };
  const layout = calculateScoreLayout(score, config);
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const fillRect = vi.spyOn(ctx, 'fillRect');
  const fill = vi.spyOn(ctx, 'fill');

  new ScoreRenderer(ctx, config).render(score, layout, 0);

  return {
    fillRectCalls: fillRect.mock.calls.length,
    fillCalls: fill.mock.calls.length,
  };
}

describe('hideEmptyMeasureRests', () => {
  it('suppresses whole-bar rests in empty measures when enabled', () => {
    const emptyBar = new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], {
      fifths: 0,
    });
    const score = makeScore([emptyBar, emptyBar]);

    const visible = renderStats(score, false);
    const hidden = renderStats(score, true);

    // Whole rests draw via fillRect (hand-drawn fallback in jsdom without SMuFL font).
    expect(visible.fillRectCalls).toBeGreaterThan(hidden.fillRectCalls);
    expect(visible.fillRectCalls - hidden.fillRectCalls).toBe(2);
  });

  it('keeps explicit rests in measures that contain notes', () => {
    const mixedBar = new Measure(
      [
        [
          new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))]),
          new NoteSet([new Note(Duration.Quarter, undefined, true)]),
          new NoteSet([new Note(Duration.Half, undefined, true)]),
        ],
      ],
      { fifths: 0 },
    );
    const score = makeScore([mixedBar]);

    const visible = renderStats(score, false);
    const hidden = renderStats(score, true);

    expect(hidden.fillRectCalls).toBe(visible.fillRectCalls);
    expect(hidden.fillCalls).toBe(visible.fillCalls);
  });
});
