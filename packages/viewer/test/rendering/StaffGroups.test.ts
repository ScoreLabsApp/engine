import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  InstrumentPreset,
  Measure,
  Note,
  NoteSet,
  PRESET_INSTRUMENTS,
  Part,
  Pitch,
  Score,
  Staff,
  StaffGroupSymbol,
  newStaffGroupId,
  sanitizeStaffGroups,
} from '@scorelabs/core';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { bracesItsStaves } from '../../rendering/glyphs';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
  global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
  global.Element = dom.window.Element as unknown as typeof Element;
  global.Document = dom.window.Document as unknown as typeof Document;
  global.Node = dom.window.Node as unknown as typeof Node;
});

function part(name: string): Part {
  return new Part(name, [
    new Staff(Clef.Treble, [
      new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(60, 0, 0, 4))])]], {
        fifths: 0,
      }),
    ]),
  ]);
}

function orchestra(): Score {
  return new Score(
    'Orchestral',
    '',
    { fifths: 0 },
    [part('Flute'), part('Oboe'), part('Horn'), part('Trumpet')],
    120,
    Duration.Quarter,
  );
}

/** Counts fills and strokes, which is how every group symbol is drawn. */
function drawOps(score: Score): number {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 600;
  const ctx = canvas.getContext('2d')!;
  const fill = vi.spyOn(ctx, 'fill');
  const fillRect = vi.spyOn(ctx, 'fillRect');

  new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);
  return fill.mock.calls.length + fillRect.mock.calls.length;
}

describe('staff groups', () => {
  it.each([
    StaffGroupSymbol.Brace,
    StaffGroupSymbol.Bracket,
    StaffGroupSymbol.SquareBracket,
    StaffGroupSymbol.Line,
  ])('draws a %s', (symbol) => {
    const score = orchestra();
    const grouped = score.withStaffGroups([
      { id: newStaffGroupId(), symbol, partIds: [score.parts[0].id, score.parts[1].id] },
    ]);

    expect(drawOps(grouped)).toBeGreaterThan(drawOps(score));
  });

  it('ignores a group with fewer than two parts', () => {
    const score = orchestra();
    const grouped = score.withStaffGroups([
      { id: newStaffGroupId(), symbol: StaffGroupSymbol.Bracket, partIds: [score.parts[0].id] },
    ]);

    expect(drawOps(grouped)).toBe(drawOps(score));
  });

  it('references parts by id, so a group survives renaming', () => {
    const score = orchestra();
    const id = score.parts[0].id;
    const grouped = score.withStaffGroups([
      { id: newStaffGroupId(), symbol: StaffGroupSymbol.Bracket, partIds: [id, score.parts[1].id] },
    ]);

    const renamed = grouped.replacePart(0, grouped.parts[0].withName('Piccolo'));
    expect(renamed.staffGroups[0].partIds).toContain(id);
    expect(renamed.parts[0].id).toBe(id);
  });

  it('drops groups naming parts that no longer exist', () => {
    const score = orchestra();
    const cleaned = sanitizeStaffGroups(
      [
        { id: 'g1', symbol: 'bracket', partIds: [score.parts[0].id, 'ghost-part'] },
        { id: 'g2', symbol: 'bracket', partIds: [score.parts[0].id, score.parts[1].id] },
      ],
      score.parts.map((p) => p.id),
    );

    // g1 loses its phantom member and falls below two, so it goes entirely.
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].id).toBe('g2');
  });

  it('falls back to a bracket for an unknown symbol', () => {
    const score = orchestra();
    const cleaned = sanitizeStaffGroups(
      [{ id: 'g', symbol: 'not-a-symbol', partIds: score.parts.slice(0, 2).map((p) => p.id) }],
      score.parts.map((p) => p.id),
    );

    expect(cleaned[0].symbol).toBe(StaffGroupSymbol.Bracket);
  });

  it('round-trips through JSON', () => {
    const score = orchestra();
    const grouped = score.withStaffGroups([
      {
        id: newStaffGroupId(),
        symbol: StaffGroupSymbol.Brace,
        partIds: [score.parts[0].id, score.parts[1].id],
        name: 'Woodwinds',
      },
    ]);

    const restored = Score.fromJSON(JSON.parse(JSON.stringify(grouped.toJSON())));
    expect(restored.staffGroups).toHaveLength(1);
    expect(restored.staffGroups[0].symbol).toBe(StaffGroupSymbol.Brace);
    expect(restored.staffGroups[0].name).toBe('Woodwinds');
  });

  it('writes nothing to JSON when there are no groups', () => {
    // Untouched files keep the shape they had before groups existed.
    expect(orchestra().toJSON()).not.toHaveProperty('staffGroups');
  });

  it('round-trips through MusicXML as <part-group>', () => {
    const score = orchestra();
    const grouped = score.withStaffGroups([
      {
        id: newStaffGroupId(),
        symbol: StaffGroupSymbol.Bracket,
        partIds: [score.parts[0].id, score.parts[1].id],
      },
    ]);

    const xml = MusicXMLExporter.export(grouped);
    expect(xml).toContain('<part-group type="start"');
    expect(xml).toContain('<group-symbol>bracket</group-symbol>');
    expect(xml).toContain('<part-group type="stop"');

    const reimported = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(reimported.staffGroups).toHaveLength(1);
    expect(reimported.staffGroups[0].symbol).toBe(StaffGroupSymbol.Bracket);
    expect(reimported.staffGroups[0].partIds).toHaveLength(2);
  });

  it('round-trips a brace through MusicXML', () => {
    const score = orchestra();
    const grouped = score.withStaffGroups([
      {
        id: newStaffGroupId(),
        symbol: StaffGroupSymbol.Brace,
        partIds: [score.parts[2].id, score.parts[3].id],
      },
    ]);

    const reimported = Score.fromJSON(new MusicXMLParser().parse(MusicXMLExporter.export(grouped)));
    expect(reimported.staffGroups[0].symbol).toBe(StaffGroupSymbol.Brace);
  });

  // VER-G2: Verdi's file braces the first and second violins inside the strings' bracket.
  it('imports a brace between sections of a bracketed family as a sub-bracket', () => {
    const violin = PRESET_INSTRUMENTS[InstrumentPreset.Violin];
    const strings = (name: string) => new Part(name, part(name).staves, undefined, violin);
    const score = new Score(
      'Strings',
      '',
      { fifths: 0 },
      [strings('Violin I'), strings('Violin II'), strings('Viola')],
      120,
      Duration.Quarter,
    );
    const ids = score.parts.map((p) => p.id);
    const grouped = score.withStaffGroups([
      { id: newStaffGroupId(), symbol: StaffGroupSymbol.Bracket, partIds: ids },
      { id: newStaffGroupId(), symbol: StaffGroupSymbol.Brace, partIds: ids.slice(0, 2) },
    ]);

    const reimported = Score.fromJSON(new MusicXMLParser().parse(MusicXMLExporter.export(grouped)));
    const symbols = reimported.staffGroups.map((g) => g.symbol).sort();
    expect(symbols).toEqual([StaffGroupSymbol.Bracket, StaffGroupSymbol.SquareBracket].sort());
  });

  // VER-G1: a section divided over two staves is not one player.
  it('braces a keyboard or harp, but not divisi strings', () => {
    expect(bracesItsStaves(PRESET_INSTRUMENTS[InstrumentPreset.Piano])).toBe(true);
    expect(bracesItsStaves(PRESET_INSTRUMENTS[InstrumentPreset.Harp])).toBe(true);
    expect(bracesItsStaves(PRESET_INSTRUMENTS[InstrumentPreset.Violin])).toBe(false);
  });
});
