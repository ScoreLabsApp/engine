import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  PAPER_DIMENSIONS,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { calculateScoreLayout } from '../layouts/ScoreLayout';
import { Score as ViewerScore } from '../models/Score';

describe('Score.autoFitNoteSize', () => {
  it('does not reduce note size for small 1-staff scores that fit', () => {
    const part = new Part('Solo', [
      new Staff(Clef.Treble, [
        new Measure(
          [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
          { fifths: 0 },
          Clef.Treble,
        ),
      ]),
    ]);
    const score = new Score('Simple Score', 'Composer', { fifths: 0 }, [part]);
    const fitted = ViewerScore.autoFitNoteSize(score);

    expect(fitted.layoutConfig.staffLineSpacing).toBeUndefined();
    expect(fitted.layoutConfig.paperSize).toBeUndefined();
  });

  it('keeps A4 paper size when note size can fit with note size > 3.0', () => {
    // 12 staves on A4: has to come down, but lands well clear of 3.0. Eight used to need
    // shrinking too, and now fits at the full size — staves are no longer held apart by the
    // deepest note anywhere in the system.
    const parts: Part[] = [];

    for (let p = 0; p < 12; p++) {
      parts.push(
        new Part(`Instrument ${p + 1}`, [
          new Staff(Clef.Treble, [
            new Measure(
              [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
              { fifths: 0 },
              Clef.Treble,
            ),
          ]),
        ]),
      );
    }

    const medScore = new Score('Ensemble Score', 'Composer', { fifths: 0 }, parts);
    const fitted = ViewerScore.autoFitNoteSize(medScore);

    expect(fitted.layoutConfig.staffLineSpacing).toBeDefined();
    expect(fitted.layoutConfig.staffLineSpacing!).toBeGreaterThan(3.0);
    // Should stay on A4
    expect(fitted.layoutConfig.paperSize).toBeUndefined(); // or 'A4'

    const fittedConfig = { ...DEFAULT_LAYOUT_CONFIG, ...fitted.layoutConfig };
    const fittedLayout = calculateScoreLayout(fitted as unknown as ViewerScore, fittedConfig);
    const overflowsAfter = fittedLayout.pages.some(
      (p) =>
        !p.isCoverPage &&
        p.systemLayouts.some((s) => s.y + s.height > p.height - fittedConfig.marginBottom),
    );
    expect(overflowsAfter).toBe(false);
  });

  it('switches paper size to A3 when note size on A4 would need to be <= 3.0', () => {
    // 36 staves: on A4 needs note size <= 3.0, so it changes to A3. Twenty-five used to be
    // enough, and now fits on A4 at a legible size.
    const parts: Part[] = [];

    for (let p = 0; p < 36; p++) {
      parts.push(
        new Part(`Instrument ${p + 1}`, [
          new Staff(Clef.Treble, [
            new Measure(
              [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
              { fifths: 0 },
              Clef.Treble,
            ),
          ]),
        ]),
      );
    }

    const hugeScore = new Score('Orchestral Score', 'Composer', { fifths: 0 }, parts);

    // Run autoFitNoteSize
    const fitted = ViewerScore.autoFitNoteSize(hugeScore);

    expect(fitted.layoutConfig.paperSize).toBe('A3');
    expect(fitted.layoutConfig.pageWidth).toBe(PAPER_DIMENSIONS.A3.width);
    expect(fitted.layoutConfig.pageHeight).toBe(PAPER_DIMENSIONS.A3.height);
    expect(fitted.layoutConfig.staffLineSpacing).toBeDefined();
    expect(fitted.layoutConfig.staffLineSpacing!).toBeGreaterThanOrEqual(2);

    // Verify the fitted score now fits without overflow on A3
    const fittedConfig = { ...DEFAULT_LAYOUT_CONFIG, ...fitted.layoutConfig };
    const fittedLayout = calculateScoreLayout(fitted as unknown as ViewerScore, fittedConfig);
    const overflowsAfter = fittedLayout.pages.some(
      (p) =>
        !p.isCoverPage &&
        p.systemLayouts.some((s) => s.y + s.height > p.height - fittedConfig.marginBottom),
    );
    expect(overflowsAfter).toBe(false);
  });
});
