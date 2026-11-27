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
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
  global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
  global.Element = dom.window.Element as unknown as typeof Element;
  global.Document = dom.window.Document as unknown as typeof Document;
  global.Node = dom.window.Node as unknown as typeof Node;
});

const bar = () => [new NoteSet([new Note(Duration.Whole, new Pitch(60, 0, 0, 4))])];

/** `repeatAt` maps a measure index to the bar count of a repeat sign on it. */
function scoreOf(measureCount: number, repeatAt: Record<number, number> = {}): Score {
  const measures = Array.from({ length: measureCount }, (_, i) => {
    const m = new Measure([bar()], { fifths: 0 });
    return repeatAt[i] !== undefined ? m.withMeasureRepeatCount(repeatAt[i]) : m;
  });
  return new Score(
    'Vamp',
    '',
    { fifths: 0 },
    [new Part('Guitar', [new Staff(Clef.Treble, measures)])],
    120,
    Duration.Quarter,
  );
}

function render(score: Score) {
  const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 4 };
  const layout = calculateScoreLayout(score, config);
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const fill = vi.spyOn(ctx, 'fill');
  const fillText = vi.spyOn(ctx, 'fillText');

  new ScoreRenderer(ctx, config).render(score, layout, 0);

  return {
    fills: fill.mock.calls.length,
    // The repeat sign is drawn as a Path2D; noteheads and everything else fill the current
    // path with no argument. Counting *all* fills cannot tell them apart — the totals happen
    // to coincide once a whole note is filled rather than stroked.
    pathFills: fill.mock.calls.filter((c) => c[0] !== undefined && typeof c[0] !== 'string').length,
    texts: fillText.mock.calls.map((c) => String(c[0])),
  };
}

describe('measure repeat', () => {
  it('is distinct from a multi-measure rest', () => {
    // The two are opposites: one is N bars of silence, the other is N bars of
    // music copied from before. They must not be the same field.
    const m = new Measure([bar()], { fifths: 0 }).withMeasureRepeatCount(2);
    expect(m.measureRepeatCount).toBe(2);
    expect(m.multiMeasureRestCount).toBeUndefined();
  });

  it('survives an unrelated edit to the measure', () => {
    const m = new Measure([bar()], { fifths: 0 }).withMeasureRepeatCount(2).withStaffText('vamp');
    expect(m.measureRepeatCount).toBe(2);
  });

  it('round-trips through JSON', () => {
    const m = new Measure([bar()], { fifths: 0 }).withMeasureRepeatCount(4);
    const restored = Measure.fromJSON(JSON.parse(JSON.stringify(m.toJSON())));
    expect(restored.measureRepeatCount).toBe(4);
  });

  it('draws the sign instead of the notes it stands in for', () => {
    const plain = render(scoreOf(4));
    const repeated = render(scoreOf(4, { 1: 1 }));

    // The sign is a Path2D fill, and nothing else in a plain bar of whole notes is.
    expect(plain.pathFills).toBe(0);
    expect(repeated.pathFills).toBe(1);
  });

  it('shows the bar count above the staff for multi-bar forms', () => {
    expect(render(scoreOf(6, { 2: 2 })).texts).toContain('2');
    expect(render(scoreOf(8, { 4: 4 })).texts).toContain('4');
  });

  it('does not label the single-bar form', () => {
    // A one-bar repeat carries no numeral; only 2 and 4 do.
    const texts = render(scoreOf(4, { 1: 1 })).texts;
    expect(texts).not.toContain('1');
  });

  it('exports as <measure-repeat> and reimports', () => {
    const xml = MusicXMLExporter.export(scoreOf(4, { 2: 2 }));
    expect(xml).toContain('<measure-repeat type="start">2</measure-repeat>');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(reimported.parts[0].staves[0].measures[2].measureRepeatCount).toBe(2);
  });

  it('exports a repeat on a bar with no other attribute change', () => {
    // <measure-repeat> lives inside <attributes>, which is otherwise only
    // emitted when the key, time or clef changes.
    const xml = MusicXMLExporter.export(scoreOf(4, { 3: 1 }));
    expect(xml).toContain('<measure-repeat type="start">1</measure-repeat>');
  });
});
