import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { Score } from '../../models/Score';
import { drawCurve } from '../../rendering/glyphs/DecorationGlyphs';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
global.Element = dom.window.Element as unknown as typeof Element;
global.Document = dom.window.Document as unknown as typeof Document;
global.Node = dom.window.Node as unknown as typeof Node;

describe('S-Shaped Slurs (SLR-S1) & Editorial Dashed/Dotted Slurs and Ties (SLR-DASH)', () => {
  it('exposes tieDashed, slurDashed, and slurSCurve in the Note Palette under tiesAndSlurs', () => {
    const tieDashed = paletteButtons.note.find((b) => b.id === 'tieDashed');
    const slurDashed = paletteButtons.note.find((b) => b.id === 'slurDashed');
    const slurSCurve = paletteButtons.note.find((b) => b.id === 'slurSCurve');

    expect(tieDashed?.actionKey).toBe('onTieDashedChange');
    expect(slurDashed?.actionKey).toBe('onSlurDashedChange');
    expect(slurSCurve?.actionKey).toBe('onSlurSCurveChange');

    const tiesAndSlursSection = paletteSubmenus.note.find((s) => s.id === 'tiesAndSlurs');
    expect(tiesAndSlursSection?.items).toEqual(
      expect.arrayContaining(['tieDashed', 'slurDashed', 'slurSCurve']),
    );
  });

  it('draws dashed and dotted editorial curves with setLineDash (SLR-DASH)', () => {
    const setLineDashSpy = vi.fn();
    const strokeSpy = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      stroke: strokeSpy,
      fill: vi.fn(),
      setLineDash: setLineDashSpy,
    } as unknown as CanvasRenderingContext2D;

    drawCurve(mockCtx, 100, 200, 220, 200, 'up', 10, 0.8, '#000', 'dashed');
    expect(setLineDashSpy).toHaveBeenCalledWith([4.5, 3.5]);
    expect(strokeSpy).toHaveBeenCalledTimes(1);

    drawCurve(mockCtx, 100, 200, 220, 200, 'up', 10, 0.8, '#000', 'dotted');
    expect(setLineDashSpy).toHaveBeenCalledWith([1.5, expect.closeTo(2.8, 5)]);
    expect(strokeSpy).toHaveBeenCalledTimes(2);
  });

  it('inflects the second Bezier control point in the opposite direction for an S-shaped slur (SLR-S1)', () => {
    const bezierSpy = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      bezierCurveTo: bezierSpy,
      stroke: vi.fn(),
      fill: vi.fn(),
      setLineDash: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    // Normal arch ('up' on horizontal segment -> both cp1y and cp2y < 200)
    drawCurve(mockCtx, 100, 200, 220, 200, 'up', 10, 0.8, '#000', 'solid', false);
    const [, normalCp1Y, , normalCp2Y] = bezierSpy.mock.calls[0];
    expect(normalCp1Y).toBeLessThan(200);
    expect(normalCp2Y).toBeLessThan(200);

    bezierSpy.mockClear();

    // S-curve ('up' on horizontal segment -> cp1y < 200, cp2y > 200)
    drawCurve(mockCtx, 100, 200, 220, 200, 'up', 10, 0.8, '#000', 'solid', true);
    const [, sCp1Y, , sCp2Y] = bezierSpy.mock.calls[0];
    expect(sCp1Y).toBeLessThan(200);
    expect(sCp2Y).toBeGreaterThan(200);
  });

  it('round-trips dashed/dotted slurs, dashed ties, and S-curve slurs through MusicXML', () => {
    const n1 = new Note(Duration.Half, new Pitch(60)).copyWith({
      tie: true,
      tieSpans: [{ placement: 'start', number: 1, lineType: 'dashed' }],
      slurs: [{ placement: 'start', number: 1, lineType: 'dotted', sCurve: true }],
    });
    const n2 = new Note(Duration.Half, new Pitch(60)).copyWith({
      tieSpans: [{ placement: 'stop', number: 1, lineType: 'dashed' }],
      slurs: [{ placement: 'stop', number: 1 }],
    });

    const measure = new Measure([[new NoteSet([n1]), new NoteSet([n2])]]);
    const score = new Score('Slur Styles XML', '', { fifths: 0 }, [
      new Part('Violin', [new Staff(Clef.Treble, [measure])]),
    ]);

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<tied type="start" line-type="dashed"/>');
    expect(xml).toContain('<slur type="start" number="1" line-type="dotted" s-curve="yes"/>');

    const parser = new MusicXMLParser();
    const parsed = Score.fromJSON(parser.parse(xml));
    const parsedN1 = parsed.parts[0].staves[0].measures[0].voices[0][0].notes[0];

    expect(parsedN1.tieSpans?.[0].lineType).toBe('dashed');
    expect(parsedN1.slurs?.[0].lineType).toBe('dotted');
    expect(parsedN1.slurs?.[0].sCurve).toBe(true);
  });
});
