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

describe('Cover Page Rendering', () => {
  it('renders cover page with word-wrapped multi-line title and dynamic vertical flow', () => {
    const part = new Part('Piano', [
      new Staff(Clef.Treble, [
        new Measure(
          [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
          { fifths: 0 },
          Clef.Treble,
        ),
      ]),
    ]);

    const longTitle =
      'Symphony No. 9 in D Minor, Op. 125 "Choral" - An Extremely Long Masterpiece Title for Orchestra and Choir';
    const score = new Score(
      longTitle,
      'Ludwig van Beethoven',
      { fifths: 0 },
      [part],
      120,
      Duration.Quarter,
      'Public Domain',
      'Friedrich Schiller',
      false,
      'Fourth Movement: Presto - Allegro assai with Final Chorus',
      undefined,
      '',
      0,
      {},
      [],
      'Arranged by Test',
      true, // hasCoverPage = true
      '1824',
      'Dedicated to the King of Prussia',
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    expect(layout.pages[0].isCoverPage).toBe(true);

    const canvas = document.createElement('canvas');
    canvas.width = 794;
    canvas.height = 1123;
    const ctx = canvas.getContext('2d')!;

    const fillTextSpy = vi.spyOn(ctx, 'fillText');

    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);

    renderer.render(score, layout, 0);

    // Verify fillText was called multiple times for the wrapped title, dedication, subtitle, composer, etc.
    const renderedTexts = fillTextSpy.mock.calls.map((call) => call[0]);

    // Dedication rendered
    expect(renderedTexts).toContain('Dedicated to the King of Prussia');

    // Title was wrapped into multiple lines
    const titleCalls = fillTextSpy.mock.calls.filter((call) => {
      const text = String(call[0]);
      return (
        text.includes('Symphony No. 9') ||
        text.includes('Op. 125') ||
        text.includes('Extremely Long') ||
        text.includes('Orchestra')
      );
    });
    expect(titleCalls.length).toBeGreaterThan(1);

    // Subtitle was rendered
    const subtitleCalls = fillTextSpy.mock.calls.filter((call) =>
      String(call[0]).includes('Fourth Movement'),
    );
    expect(subtitleCalls.length).toBeGreaterThan(0);

    // Composer, Arranger, Lyricist, Date, Copyright rendered
    expect(renderedTexts).toContain('Ludwig van Beethoven');
    expect(renderedTexts).toContain('Arranged by Test');
    expect(renderedTexts).toContain('Words by Friedrich Schiller');
    expect(renderedTexts).toContain('1824');
    expect(renderedTexts).toContain('Public Domain');
  });

  it('respects explicit newlines in score title', () => {
    const part = new Part('Solo', [
      new Staff(Clef.Treble, [
        new Measure(
          [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
          { fifths: 0 },
          Clef.Treble,
        ),
      ]),
    ]);

    const titleWithNewlines = 'Rule Britannia\nRichard Wagner\nOverture';
    const score = new Score(
      titleWithNewlines,
      'Richard Wagner',
      { fifths: 0 },
      [part],
      120,
      Duration.Quarter,
      '',
      '',
      false,
      '',
      undefined,
      '',
      0,
      {},
      [],
      '',
      true, // hasCoverPage
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const canvas = document.createElement('canvas');
    canvas.width = 794;
    canvas.height = 1123;
    const ctx = canvas.getContext('2d')!;
    const fillTextSpy = vi.spyOn(ctx, 'fillText');

    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);

    renderer.render(score, layout, 0);

    const renderedTexts = fillTextSpy.mock.calls.map((call) => call[0]);
    expect(renderedTexts).toContain('Rule Britannia');
    expect(renderedTexts).toContain('Richard Wagner');
    expect(renderedTexts).toContain('Overture');
  });

  it('hides the cover page and renders music in stripMode even when score.hasCoverPage is true', () => {
    const part = new Part('Piano', [
      new Staff(Clef.Treble, [
        new Measure(
          [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
          { fifths: 0 },
          Clef.Treble,
        ),
      ]),
    ]);

    const score = new Score(
      'Hidden Cover Title',
      'Test Composer',
      { fifths: 0 },
      [part],
      120,
      Duration.Quarter,
    ).withHasCoverPage(true);

    const stripConfig = { ...DEFAULT_LAYOUT_CONFIG, stripMode: true, pageless: true };
    const layout = calculateScoreLayout(score, stripConfig);
    expect(layout.pages).toHaveLength(1);
    expect(layout.pages[0].isCoverPage).toBeFalsy();
    expect(layout.pages[0].systemLayouts.length).toBeGreaterThan(0);

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(layout.pages[0].width);
    canvas.height = Math.ceil(layout.pages[0].height);
    const ctx = canvas.getContext('2d')!;
    const fillTextSpy = vi.spyOn(ctx, 'fillText');
    const strokeSpy = vi.spyOn(ctx, 'stroke');

    const renderer = new ScoreRenderer(ctx, stripConfig);
    renderer.render(score, layout, 0);

    const renderedTexts = fillTextSpy.mock.calls.map((call) => String(call[0]));
    expect(renderedTexts).not.toContain('Hidden Cover Title');
    expect(renderedTexts).not.toContain('Test Composer');
    expect(strokeSpy).toHaveBeenCalled();
  });
});
