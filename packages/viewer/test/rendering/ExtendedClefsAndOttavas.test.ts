import {
  Clef,
  Duration,
  Measure,
  MusicXMLParser,
  Note,
  NoteSet,
  OttavaPlacement,
  OttavaType,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { getOttavaSpans } from '../../audio/performance/spans';
import { buildTimeline } from '../../audio/performance/timeline';
import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { clefGlyph } from '../../rendering/glyphs/ClefGlyphs';
import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { viewerTranslations } from '../../src/i18n/translations';

describe('Extended Octave & Historical C-Clefs + 22ma/22mb Ottavas (T5B-2)', () => {
  it('places middle C (C4) and round-trips Pitch.fromStaffPosition across all extended clefs', () => {
    const c4 = new Pitch(60, 0, 0, 4); // C4

    // Soprano C-clef: C4 on 1st (bottom) line -> staffPosition -4
    expect(c4.getStaffPosition(Clef.Soprano)).toBe(-4);
    expect(Pitch.fromStaffPosition(Clef.Soprano, -4).midiNumber).toBe(60);

    // Mezzo-soprano C-clef: C4 on 2nd line -> staffPosition -2
    expect(c4.getStaffPosition(Clef.MezzoSoprano)).toBe(-2);
    expect(Pitch.fromStaffPosition(Clef.MezzoSoprano, -2).midiNumber).toBe(60);

    // Baritone C-clef: C4 on 5th (top) line -> staffPosition +4
    expect(c4.getStaffPosition(Clef.Baritone)).toBe(4);
    expect(Pitch.fromStaffPosition(Clef.Baritone, 4).midiNumber).toBe(60);

    // French violin clef: G4 on 1st (bottom) line -> G4 is at -4
    const g4 = new Pitch(67, 4, 0, 4);
    expect(g4.getStaffPosition(Clef.FrenchViolin)).toBe(-4);
    expect(Pitch.fromStaffPosition(Clef.FrenchViolin, -4).midiNumber).toBe(67);

    // Treble 8va alta: B5 on middle line (0)
    expect(Pitch.fromStaffPosition(Clef.Treble8vaAlta, 0).midiNumber).toBe(83);
    // Treble 15ma alta: B6 on middle line (0)
    expect(Pitch.fromStaffPosition(Clef.Treble15maAlta, 0).midiNumber).toBe(95);
    // Bass 8va alta: D4 on middle line (0)
    expect(Pitch.fromStaffPosition(Clef.Bass8vaAlta, 0).midiNumber).toBe(62);
    // Bass 15ma bassa: D1 on middle line (0)
    expect(Pitch.fromStaffPosition(Clef.Bass15maBassa, 0).midiNumber).toBe(26);

    // Verify SMuFL clef glyphs and lineOffsets
    expect(clefGlyph(Clef.Soprano)?.lineOffset).toBe(2);
    expect(clefGlyph(Clef.MezzoSoprano)?.lineOffset).toBe(1);
    expect(clefGlyph(Clef.Baritone)?.lineOffset).toBe(-2);
    expect(clefGlyph(Clef.FrenchViolin)?.lineOffset).toBe(2);
    expect(clefGlyph(Clef.Treble8vaAlta)?.glyph).toBe('\uE053');
    expect(clefGlyph(Clef.Treble15maAlta)?.glyph).toBe('\uE054');
    expect(clefGlyph(Clef.Bass8vaAlta)?.glyph).toBe('\uE065');
    expect(clefGlyph(Clef.Bass15maBassa)?.glyph).toBe('\uE063');
  });

  it('round-trips extended clefs and 22ma/22mb ottavas through MusicXML and renders cleanly', () => {
    const n1 = new Note(Duration.Half, new Pitch(60, 0, 0, 4)).withOttava({
      type: OttavaType.VigesimaSecondaAlta,
      placement: OttavaPlacement.StartStop,
    });
    const n2 = new Note(Duration.Half, new Pitch(60, 0, 0, 4)).withOttava({
      type: OttavaType.VigesimaSecondaBassa,
      placement: OttavaPlacement.StartStop,
    });

    const m1 = new Measure([[new NoteSet([n1]), new NoteSet([n2])]], { fifths: 2 }, Clef.Soprano);
    const m2 = new Measure(
      [[new NoteSet([new Note(Duration.Whole, new Pitch(72, 0, 0, 5))])]],
      { fifths: 2 },
      Clef.Treble15maAlta,
    );
    const staff = new Staff(Clef.Soprano, [m1, m2]);
    const score = new Score(
      'Extended Clefs and Ottavas',
      'Test',
      { fifths: 2 },
      [new Part('Test', [staff])],
      120,
    );

    // Check playback ottava spans (+36 and -36 semitones)
    const timeline = buildTimeline(score, 0, false, 100);
    const spans = getOttavaSpans(staff, score, timeline);
    expect(spans.map((s) => s.value)).toEqual([36, -36]);

    // Round-trip through MusicXML
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('size="22"');
    expect(xml).toContain('<clef-octave-change>2</clef-octave-change>');

    const parsed = Score.fromJSON(new MusicXMLParser().parse(xml));
    const parsedStaff = parsed.parts[0].staves[0];
    expect(parsedStaff.clef).toBe(Clef.Soprano);
    expect(parsedStaff.measures[1].clef).toBe(Clef.Treble15maAlta);
    expect(parsedStaff.measures[0].voices[0][0].notes[0].ottava?.type).toBe(
      OttavaType.VigesimaSecondaAlta,
    );
    expect(parsedStaff.measures[0].voices[0][1].notes[0].ottava?.type).toBe(
      OttavaType.VigesimaSecondaBassa,
    );

    // Render without error
    const layout = calculateScoreLayout(parsed, DEFAULT_LAYOUT_CONFIG);
    const fillTexts: string[] = [];
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      rect: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      clearRect: vi.fn(),
      fillText: vi.fn((text: string) => fillTexts.push(text)),
      strokeText: vi.fn(),
      measureText: vi.fn(() => ({
        width: 12,
        actualBoundingBoxAscent: 8,
        actualBoundingBoxDescent: 2,
      })),
      setLineDash: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      rotate: vi.fn(),
      clip: vi.fn(),
      canvas: { width: 1200, height: 1600 },
    } as unknown as CanvasRenderingContext2D;

    const renderer = new ScoreRenderer(mockCtx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(parsed, layout, 0);
    expect(fillTexts).toContain('22ma');
    expect(fillTexts).toContain('22mb');
  });

  it('exposes ottava22ma and ottava22mb in the Note Palette', () => {
    let selected: OttavaType | null = null;
    const items = resolveSubmenuItems(
      ['ottava22ma', 'ottava22mb'],
      {
        selectedOttava: OttavaType.VigesimaSecondaAlta,
        onOttavaChange: (val: OttavaType | null) => {
          selected = val;
        },
      } as unknown as NoteInputToolbarProps & Record<string, unknown>,
      {
        advancedPalette: true,
        t: viewerTranslations.en as unknown as Record<string, string>,
      },
    );

    expect(items).toHaveLength(2);
    expect(items[0].selected).toBe(true);
    expect(items[1].selected).toBe(false);
    items[1].action();
    expect(selected).toBe(OttavaType.VigesimaSecondaBassa);
  });
});
