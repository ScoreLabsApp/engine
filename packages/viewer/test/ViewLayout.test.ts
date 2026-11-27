import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  PAPER_DIMENSIONS,
  PRESET_INSTRUMENTS,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { fitNoteSize, overflowsPage } from '../layouts/NoteSizeFit';
import {
  PART_NOTE_SIZE_MAX,
  resolveViewLayoutConfig,
  viewHasOverrides,
} from '../layouts/ViewLayout';
import { Score as ViewerScore } from '../models/Score';

function makePart(name: string, preset: string): Part {
  return new Part(
    name,
    [
      new Staff(Clef.Treble, [
        new Measure(
          [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
          { fifths: 0 },
          Clef.Treble,
        ),
      ]),
    ],
    undefined,
    PRESET_INSTRUMENTS[preset],
  );
}

/** 36 staves — enough that the full score has to shrink hard and move to A3. */
function makeOrchestralScore(): Score {
  const presets = ['flute', 'clarinet', 'trumpet', 'violin', 'cello'];
  const parts = Array.from({ length: 36 }, (_, i) =>
    makePart(`Instrument ${i + 1}`, presets[i % presets.length]),
  );
  return new Score('Orchestral', 'Composer', { fifths: 0 }, parts);
}

describe('fitNoteSize', () => {
  it('grows a single part well past the size the full score needed', () => {
    const score = makeOrchestralScore();
    const config = { ...DEFAULT_LAYOUT_CONFIG };

    const wholeScore = fitNoteSize(score, config);
    const onePart = fitNoteSize(score, config, { visiblePartIndices: [0] });

    expect(onePart).toBeGreaterThan(wholeScore);
    expect(onePart).toBeGreaterThanOrEqual(8);
  });

  it('returns a size that actually fits the page', () => {
    const score = makeOrchestralScore();
    const config = { ...DEFAULT_LAYOUT_CONFIG };
    const fitted = fitNoteSize(score, config, { visiblePartIndices: [0, 1, 2] });

    expect(overflowsPage(score, { ...config, staffLineSpacing: fitted }, [0, 1, 2])).toBe(false);
  });

  it('respects the requested bounds', () => {
    const score = makeOrchestralScore();
    const fitted = fitNoteSize(score, { ...DEFAULT_LAYOUT_CONFIG }, { max: 5 });

    expect(fitted).toBeLessThanOrEqual(5);
    expect(fitted).toBeGreaterThanOrEqual(2);
  });
});

describe('resolveViewLayoutConfig', () => {
  it('leaves the score view on the score’s own settings', () => {
    const score = makeOrchestralScore();
    const base = { ...DEFAULT_LAYOUT_CONFIG, staffLineSpacing: 2 };

    expect(overflowsPage(score, base)).toBe(false);
    expect(resolveViewLayoutConfig(score, base, 'score')).toBe(base);
  });

  /**
   * FIV-P1: a system taller than the page cannot be helped by breaking pages — it was drawn
   * off the bottom of the paper, and every staff below the margin was never seen.
   */
  it('brings the score view down when one system is taller than the page', () => {
    const score = makeOrchestralScore();
    const base = { ...DEFAULT_LAYOUT_CONFIG, staffLineSpacing: 3 };
    expect(overflowsPage(score, base)).toBe(true);

    const resolved = resolveViewLayoutConfig(score, base, 'score');

    expect(resolved.staffLineSpacing).toBeLessThan(3);
    expect(overflowsPage(score, resolved)).toBe(false);
  });

  // The half-pixel ladder alone settled a fifth under what the page could take.
  it('fits a tall system to within a fraction of a pixel, not the half-pixel ladder', () => {
    const score = makeOrchestralScore();
    const base = { ...DEFAULT_LAYOUT_CONFIG, staffLineSpacing: 3 };
    const fitted = resolveViewLayoutConfig(score, base, 'score').staffLineSpacing;

    expect(overflowsPage(score, { ...base, staffLineSpacing: fitted })).toBe(false);
    expect(overflowsPage(score, { ...base, staffLineSpacing: fitted + 0.1 })).toBe(true);
  });

  it('fits a part view to the page rather than inheriting the score size', () => {
    const score = makeOrchestralScore();
    const base = { ...DEFAULT_LAYOUT_CONFIG, staffLineSpacing: 3 };
    const resolved = resolveViewLayoutConfig(score, base, score.parts[0].id);

    expect(resolved.staffLineSpacing).toBeGreaterThan(3);
  });

  it('grows a sparse part only to the size parts are printed at', () => {
    // One bar of music fits the page at any size; it used to grow to the 12 px ceiling.
    const score = makeOrchestralScore();
    const base = { ...DEFAULT_LAYOUT_CONFIG, staffLineSpacing: 6 };
    const resolved = resolveViewLayoutConfig(score, base, score.parts[0].id);

    expect(resolved.staffLineSpacing).toBe(PART_NOTE_SIZE_MAX);
  });

  it('keeps a score engraved larger than a part at its own size in its parts', () => {
    const score = makeOrchestralScore();
    const base = { ...DEFAULT_LAYOUT_CONFIG, staffLineSpacing: 9 };
    const resolved = resolveViewLayoutConfig(score, base, score.parts[0].id);

    expect(resolved.staffLineSpacing).toBe(9);
  });

  it('does not grow an auto-sized score view past the size it is shown at', () => {
    // One bar of one flute fits the page at any size; with no ceiling it grew to 12 px.
    const score = new Score('Short', '', { fifths: 0 }, [makePart('Flute', 'flute')]);
    const base = { ...DEFAULT_LAYOUT_CONFIG, staffLineSpacing: 6 };
    const withAuto = score.withView({ id: 'score', kind: 'score', noteSize: 'auto' });
    const resolved = resolveViewLayoutConfig(withAuto, base, 'score');

    expect(resolved.staffLineSpacing).toBeLessThanOrEqual(6);
  });

  it('honours a hand-set size instead of fitting', () => {
    const score = makeOrchestralScore();
    const flute = score.parts[0];
    const customised = score.withView({
      id: flute.id,
      kind: 'part',
      partIds: [flute.id],
      noteSize: 7.5,
    });

    const resolved = resolveViewLayoutConfig(customised, { ...DEFAULT_LAYOUT_CONFIG }, flute.id);
    expect(resolved.staffLineSpacing).toBe(7.5);
  });

  it('applies a view’s page overrides', () => {
    const score = makeOrchestralScore();
    const flute = score.parts[0];
    const customised = score.withView({
      id: flute.id,
      kind: 'part',
      partIds: [flute.id],
      noteSize: 9,
      layout: { orientation: 'landscape', measuresPerLine: 3, partNameDisplay: 'never' },
    });

    const resolved = resolveViewLayoutConfig(customised, { ...DEFAULT_LAYOUT_CONFIG }, flute.id);
    expect(resolved.orientation).toBe('landscape');
    expect(resolved.measuresPerLine).toBe(3);
    expect(resolved.partNameDisplay).toBe('never');
  });

  it('drops back to the original paper when the score was escalated to A3', () => {
    const fitted = ViewerScore.autoFitNoteSize(makeOrchestralScore());
    expect(fitted.layoutConfig.paperSize).toBe('A3');
    expect(fitted.layoutConfig.autoPaperEscalatedFrom).toBe('A4');

    const base = { ...DEFAULT_LAYOUT_CONFIG, ...fitted.layoutConfig };
    const resolved = resolveViewLayoutConfig(fitted, base, fitted.parts[0].id);

    expect(resolved.paperSize).toBe('A4');
    expect(resolved.pageWidth).toBe(PAPER_DIMENSIONS.A4.width);
    expect(resolved.pageHeight).toBe(PAPER_DIMENSIONS.A4.height);
  });

  it('keeps the bigger paper when the view asks for it explicitly', () => {
    const fitted = ViewerScore.autoFitNoteSize(makeOrchestralScore());
    const flute = fitted.parts[0];
    const customised = fitted.withView({
      id: flute.id,
      kind: 'part',
      partIds: [flute.id],
      noteSize: 'auto',
      layout: { paperSize: 'A3', pageWidth: PAPER_DIMENSIONS.A3.width },
    });

    const base = { ...DEFAULT_LAYOUT_CONFIG, ...fitted.layoutConfig };
    expect(resolveViewLayoutConfig(customised, base, flute.id).paperSize).toBe('A3');
  });
});

describe('viewHasOverrides', () => {
  it('is false for a derived view and true once the user sets a size', () => {
    const score = makeOrchestralScore();
    const flute = score.parts[0];

    expect(viewHasOverrides(score.getView(flute.id))).toBe(false);
    expect(
      viewHasOverrides(
        score
          .withView({ id: flute.id, kind: 'part', partIds: [flute.id], noteSize: 9 })
          .getView(flute.id),
      ),
    ).toBe(true);
  });
});
