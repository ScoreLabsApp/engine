import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Hairpin,
  HairpinType,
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
import { NIENTE_CIRCLE_RADIUS_SPACES } from '../../rendering/NoteRenderer';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';

/**
 * `RUL-H1`: a hairpin whose quiet end is silence carries a small circle at its point — before
 * a crescendo, after a diminuendo — and round-trips through MusicXML's `niente`.
 */
function hairpinScore(type: HairpinType, niente: boolean) {
  const start: Hairpin = { type, placement: 'start', ...(niente ? { niente: true } : {}) };
  const stop: Hairpin = { type, placement: 'stop', ...(niente ? { niente: true } : {}) };
  const bar = new Measure([
    [
      new NoteSet([new Note(Duration.Half, new Pitch(67))]).withHairpin(start),
      new NoteSet([new Note(Duration.Half, new Pitch(69))]).withHairpin(stop),
    ],
  ]);
  return new Score('Niente', '', { fifths: 0 }, [
    new Part('Flute', [new Staff(Clef.Treble, [bar])]),
  ]);
}

function circlesOf(score: Score) {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const arc = vi.spyOn(ctx, 'arc');
  new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

  const r = NIENTE_CIRCLE_RADIUS_SPACES * DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
  return arc.mock.calls.filter((c) => Math.abs(Number(c[2]) - r) < 1e-6).map((c) => Number(c[0]));
}

describe('niente hairpins', () => {
  it('draws no circle on an ordinary hairpin', () => {
    expect(circlesOf(hairpinScore(HairpinType.Crescendo, false))).toHaveLength(0);
  });

  it('draws one circle at the point of a crescendo, and one at the point of a diminuendo', () => {
    const cresc = circlesOf(hairpinScore(HairpinType.Crescendo, true));
    const dim = circlesOf(hairpinScore(HairpinType.Decrescendo, true));
    expect(cresc).toHaveLength(1);
    expect(dim).toHaveLength(1);
    // The crescendo's point is its left end, the diminuendo's its right.
    expect(dim[0]).toBeGreaterThan(cresc[0]);
  });
});

describe('niente in MusicXML', () => {
  beforeAll(() => {
    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
    global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
    global.Element = dom.window.Element as unknown as typeof Element;
    global.Document = dom.window.Document as unknown as typeof Document;
    global.Node = dom.window.Node as unknown as typeof Node;
  });

  it('writes it on the wedge that meets the silence', () => {
    const cresc = MusicXMLExporter.export(hairpinScore(HairpinType.Crescendo, true));
    expect(cresc).toContain('<wedge type="crescendo" number="1" niente="yes"/>');
    expect(cresc).toContain('<wedge type="stop" number="1"/>');

    const dim = MusicXMLExporter.export(hairpinScore(HairpinType.Decrescendo, true));
    expect(dim).toContain('<wedge type="diminuendo" number="1"/>');
    expect(dim).toContain('<wedge type="stop" number="1" niente="yes"/>');
  });

  it('comes back from a round trip', () => {
    const xml = MusicXMLExporter.export(hairpinScore(HairpinType.Crescendo, true));
    const back = Score.fromJSON(new MusicXMLParser().parse(xml));
    const first = back.parts[0].staves[0].measures[0].voices[0][0];
    expect(first.notes[0].hairpin?.niente).toBe(true);
  });
});
