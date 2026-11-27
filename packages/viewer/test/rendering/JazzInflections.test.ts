import {
  Articulation,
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

function scoreWith(note: Note): Score {
  const part = new Part('Trumpet', [
    new Staff(Clef.Treble, [new Measure([[new NoteSet([note])]], { fifths: 0 }, Clef.Treble)]),
  ]);
  return new Score('Jazz', '', { fifths: 0 }, [part], 120, Duration.Quarter);
}

const middleC = () => new Note(Duration.Quarter, new Pitch(60, 0, 0, 4));

/** Counts path fills, which is how the inflection curves are drawn. */
function fillCount(score: Score): number {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 300;
  const ctx = canvas.getContext('2d')!;
  const fill = vi.spyOn(ctx, 'fill');
  new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);
  return fill.mock.calls.length;
}

const INFLECTIONS = [
  ['doit', Articulation.Doit, 'doit'],
  ['fall', Articulation.Fall, 'falloff'],
  ['scoop', Articulation.Scoop, 'scoop'],
  ['plop', Articulation.Plop, 'plop'],
] as const;

/** The four marks added alongside the inflections. Two live under <technical>. */
const TECHNIQUES = [
  ['spiccato', Articulation.Spiccato, 'spiccato'],
  ['stopped', Articulation.Stopped, 'stopped'],
  ['open', Articulation.Open, 'open'],
  ['snap pizzicato', Articulation.SnapPizzicato, 'snap-pizzicato'],
] as const;

describe('technique articulations', () => {
  it.each(TECHNIQUES)('exports %s as MusicXML <%s>', (_name, articulation, tag) => {
    const xml = MusicXMLExporter.export(scoreWith(middleC().withArticulation(articulation)));
    expect(xml).toContain(`<${tag}/>`);
  });

  it.each(TECHNIQUES)('round-trips %s through MusicXML', (_name, articulation) => {
    const xml = MusicXMLExporter.export(scoreWith(middleC().withArticulation(articulation)));
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));

    const note = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.articulations).toContain(articulation);
  });
});

describe('jazz inflections', () => {
  it.each(INFLECTIONS)('draws a %s', (_name, articulation) => {
    const plain = fillCount(scoreWith(middleC()));
    const marked = fillCount(scoreWith(middleC().withArticulation(articulation)));

    expect(marked).toBeGreaterThan(plain);
  });

  it.each(INFLECTIONS)('exports %s as MusicXML <%s>', (_name, articulation, tag) => {
    const xml = MusicXMLExporter.export(scoreWith(middleC().withArticulation(articulation)));
    expect(xml).toContain(`<${tag}/>`);
  });

  it.each(INFLECTIONS)('round-trips %s through MusicXML', (_name, articulation) => {
    const xml = MusicXMLExporter.export(scoreWith(middleC().withArticulation(articulation)));
    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));

    const note = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.articulations).toContain(articulation);
  });
});
