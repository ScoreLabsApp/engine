import {
  Articulation,
  Clef,
  Duration,
  Measure,
  MusicXMLParser,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { articulationGlyph } from '../../rendering/glyphs/ArticulationGlyphs';
import { SMUFL } from '../../rendering/glyphs/smufl';
import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { viewerTranslations } from '../../src/i18n/translations';

function createRecordingContext() {
  const lineSegments: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const filledTexts: { text: string; x: number; y: number }[] = [];
  let currentStart = { x: 0, y: 0 };

  const ctx = {
    canvas: { width: 1200, height: 800 },
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn((x: number, y: number) => {
      currentStart = { x, y };
    }),
    lineTo: vi.fn((x: number, y: number) => {
      lineSegments.push({ x1: currentStart.x, y1: currentStart.y, x2: x, y2: y });
      currentStart = { x, y };
    }),
    bezierCurveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    fillText: vi.fn((text: string, x: number, y: number) => {
      filledTexts.push({ text, x, y });
    }),
    strokeText: vi.fn(),
    measureText: vi.fn((text: string) => ({
      width: text.length * 6,
      actualBoundingBoxAscent: 8,
      actualBoundingBoxDescent: 2,
    })),
    setLineDash: vi.fn(),
    getLineDash: vi.fn(() => []),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    font: '',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;

  return { ctx, lineSegments, filledTexts };
}

describe('T5C-3: Percussion Mallet/Beater & Instrument Pictograms + Cymbal Choke (Behind Bars Ch. 13, pp. 266–295)', () => {
  it('maps Cymbal Choke, Beater Pictograms, and Instrument Pictograms to SMuFL glyphs, renders vector fallbacks, and round-trips through MusicXML', () => {
    const n1 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(71, 6, 0, 4)).withArticulations([
        Articulation.Choke,
        Articulation.PictSuspendedCymbal,
      ]),
    ]);
    const n2 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(71, 6, 0, 4)).withArticulations([
        Articulation.BeaterSoftYarn,
        Articulation.PictTamTam,
      ]),
    ]);
    const n3 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(71, 6, 0, 4)).withArticulations([
        Articulation.BeaterWireBrush,
        Articulation.PictTriangle,
      ]),
    ]);
    const n4 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(71, 6, 0, 4)).withArticulations([
        Articulation.BeaterWood,
        Articulation.PictWoodBlock,
      ]),
    ]);

    const m1 = new Measure([[n1, n2, n3, n4]], { fifths: 0 }, Clef.Percussion);
    const score = new Score(
      'Percussion Pictograms Score',
      'Composer',
      { fifths: 0 },
      [new Part('Percussion', [new Staff(Clef.Percussion, [m1])])],
      120,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const { ctx } = createRecordingContext();
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    expect(articulationGlyph(Articulation.Choke, true)).toBe(SMUFL.pluckedDamp);
    expect(articulationGlyph(Articulation.BeaterSoftYarn, true)).toBe(SMUFL.pictBeaterSoftYarnUp);
    expect(articulationGlyph(Articulation.BeaterHardYarn, true)).toBe(SMUFL.pictBeaterHardYarnUp);
    expect(articulationGlyph(Articulation.BeaterWood, true)).toBe(SMUFL.pictBeaterWoodXylophoneUp);
    expect(articulationGlyph(Articulation.BeaterMetal, true)).toBe(SMUFL.pictBeaterMetalHammerUp);
    expect(articulationGlyph(Articulation.BeaterWireBrush, true)).toBe(
      SMUFL.pictBeaterWireBrushesUp,
    );
    expect(articulationGlyph(Articulation.BeaterSoftTimpani, true)).toBe(
      SMUFL.pictBeaterSoftTimpaniUp,
    );
    expect(articulationGlyph(Articulation.BeaterHand, true)).toBe(SMUFL.pictBeaterHand);
    expect(articulationGlyph(Articulation.PictSuspendedCymbal, true)).toBe(
      SMUFL.pictSuspendedCymbal,
    );
    expect(articulationGlyph(Articulation.PictTamTam, true)).toBe(SMUFL.pictTamTam);
    expect(articulationGlyph(Articulation.PictTriangle, true)).toBe(SMUFL.pictTriangle);
    expect(articulationGlyph(Articulation.PictWoodBlock, true)).toBe(SMUFL.pictWoodBlock);
    expect(ctx.strokeRect).toHaveBeenCalled();

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<other-technical>choke</other-technical>');
    expect(xml).toContain('<other-technical>beater-soft-yarn</other-technical>');
    expect(xml).toContain('<other-technical>pict-suspended-cymbal</other-technical>');

    const imported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const impSets = imported.parts[0].staves[0].measures[0].voices[0];
    expect(impSets[0].notes[0].articulations).toContain(Articulation.Choke);
    expect(impSets[0].notes[0].articulations).toContain(Articulation.PictSuspendedCymbal);
    expect(impSets[1].notes[0].articulations).toContain(Articulation.BeaterSoftYarn);
    expect(impSets[2].notes[0].articulations).toContain(Articulation.BeaterWireBrush);
    expect(impSets[3].notes[0].articulations).toContain(Articulation.PictWoodBlock);
  });

  it('wires cymbalChoke, beater pictograms, and instrument pictograms in the Note Palette', () => {
    const onArticulationChange = vi.fn();

    const props = {
      selectedArticulation: Articulation.Choke,
      onArticulationChange,
    } as unknown as NoteInputToolbarProps & Record<string, unknown>;

    const resolved = resolveSubmenuItems(
      [
        'cymbalChoke',
        'beaterSoftYarn',
        'beaterHardYarn',
        'beaterWood',
        'beaterMetal',
        'beaterWireBrush',
        'beaterSoftTimpani',
        'beaterHand',
        'pictSuspendedCymbal',
        'pictTamTam',
        'pictTriangle',
        'pictWoodBlock',
      ],
      props,
      {
        advancedPalette: true,
        t: viewerTranslations.en as unknown as Record<string, string>,
      },
    );

    expect(resolved).toHaveLength(12);
    expect(resolved[0].id).toBe('cymbalChoke');
    expect(resolved[0].selected).toBe(true);

    resolved[1].action();
    expect(onArticulationChange).toHaveBeenCalledWith(Articulation.BeaterSoftYarn);
    resolved[8].action();
    expect(onArticulationChange).toHaveBeenCalledWith(Articulation.PictSuspendedCymbal);
    resolved[11].action();
    expect(onArticulationChange).toHaveBeenCalledWith(Articulation.PictWoodBlock);
  });
});
