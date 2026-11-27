import {
  BarlineStyle,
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

const quarter = (midi = 60) => new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]);

function scoreOf(measures: Measure[]): Score {
  return new Score(
    'T2',
    '',
    { fifths: 0 },
    [new Part('Piano', [new Staff(Clef.Treble, measures)])],
    120,
    Duration.Quarter,
  );
}

function render(score: Score) {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const fillText = vi.spyOn(ctx, 'fillText');
  const stroke = vi.spyOn(ctx, 'stroke');
  new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);
  return {
    texts: fillText.mock.calls.map((c) => String(c[0])),
    strokes: stroke.mock.calls.length,
  };
}

describe('repeat play count', () => {
  const withCount = (times?: number) =>
    scoreOf([new Measure([[quarter()]], { fifths: 0 })]).withMeasureMetadata(0, {
      repeats: [{ type: 'end', times }],
    });

  it('draws the count above the repeat', () => {
    expect(render(withCount(3)).texts).toContain('×3');
  });

  it('says nothing for two, which a bare repeat already means', () => {
    expect(render(withCount(2)).texts.some((t) => t.startsWith('×'))).toBe(false);
    expect(render(withCount(undefined)).texts.some((t) => t.startsWith('×'))).toBe(false);
  });

  it('round-trips through MusicXML', () => {
    const xml = MusicXMLExporter.export(withCount(4));
    expect(xml).toContain('times="4"');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(reimported.measureMetadata[0]?.repeats?.[0]?.times).toBe(4);
  });
});

describe('tick and short barlines', () => {
  it.each([BarlineStyle.Tick, BarlineStyle.Short])('draws a %s barline', (style) => {
    const plain = scoreOf([new Measure([[quarter()]], { fifths: 0 })]);
    const styled = scoreOf([new Measure([[quarter()]], { fifths: 0 }).withBarlineStyle(style)]);
    // Both are strokes, and they replace the full barline rather than adding to
    // it — so the count differs rather than simply growing.
    expect(render(styled).strokes).not.toBe(render(plain).strokes);
  });

  it.each([BarlineStyle.Tick, BarlineStyle.Short])('round-trips %s', (style) => {
    const xml = MusicXMLExporter.export(
      scoreOf([new Measure([[quarter()]], { fifths: 0 }).withBarlineStyle(style)]),
    );
    expect(xml).toContain(`<bar-style>${style}</bar-style>`);

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(reimported.parts[0].staves[0].measures[0].barlineStyle).toBe(style);
  });
});

describe('laissez vibrer', () => {
  it('draws a curve where an ordinary tie would find no partner', () => {
    const plain = scoreOf([new Measure([[quarter()]], { fifths: 0 })]);
    const ringing = scoreOf([new Measure([[quarter().withLaissezVibrer(true)]], { fifths: 0 })]);
    expect(render(ringing).strokes).toBeGreaterThan(render(plain).strokes);
  });

  it('round-trips through JSON', () => {
    const note = new Note(Duration.Quarter, new Pitch(60)).withLaissezVibrer(true);
    expect(Note.fromJSON(JSON.parse(JSON.stringify(note.toJSON()))).laissezVibrer).toBe(true);
  });
});

describe('roman numeral analysis', () => {
  const analysed = () =>
    scoreOf([new Measure([[quarter(48).withRomanNumeral('V7')]], { fifths: 0 })]);

  it('draws the numeral', () => {
    expect(render(analysed()).texts).toContain('V7');
  });

  it('round-trips through MusicXML as <function>', () => {
    const xml = MusicXMLExporter.export(analysed());
    expect(xml).toContain('<function>V7</function>');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const note = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.romanNumeral).toBe('V7');
  });

  it('is not mistaken for a chord symbol', () => {
    // `<function>` and `<root>`/`<kind>` are different things; a numeral must
    // not come back as a chord.
    const reimported = Score.fromJSON(
      new MusicXMLParser().parse(MusicXMLExporter.export(analysed())),
    );
    const note = reimported.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(note.chord).toBeUndefined();
  });
});

describe('percussion sticking', () => {
  it.each(['L', 'R'] as const)('draws %s above the note', (hand) => {
    const score = scoreOf([new Measure([[quarter().withSticking(hand)]], { fifths: 0 })]);
    expect(render(score).texts).toContain(hand);
  });

  it('round-trips through JSON', () => {
    const note = new Note(Duration.Quarter, new Pitch(60)).withSticking('R');
    expect(Note.fromJSON(JSON.parse(JSON.stringify(note.toJSON()))).sticking).toBe('R');
  });
});

describe('metric modulation', () => {
  it('draws both note values and the equivalence', () => {
    const score = scoreOf([new Measure([[quarter()]], { fifths: 0 })]).withMeasureMetadata(0, {
      tempo: {
        bpm: 120,
        duration: Duration.Quarter,
        metricModulation: {
          fromDuration: Duration.Quarter,
          toDuration: Duration.Quarter,
          toDots: 1,
        },
      },
    });

    expect(render(score).texts).toContain('=');
  });

  it('survives a JSON round trip on the measure metadata', () => {
    const score = scoreOf([new Measure([[quarter()]], { fifths: 0 })]).withMeasureMetadata(0, {
      tempo: {
        bpm: 90,
        duration: Duration.Quarter,
        metricModulation: { fromDuration: Duration.Half, toDuration: Duration.Quarter },
      },
    });

    const restored = Score.fromJSON(JSON.parse(JSON.stringify(score.toJSON())));
    expect(restored.measureMetadata[0]?.tempo?.metricModulation?.fromDuration).toBe(Duration.Half);
  });
});
