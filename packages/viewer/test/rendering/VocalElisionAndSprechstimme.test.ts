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
import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteSubmenus } from '../../src/config/paletteButtons';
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

describe('T5C-5: Vocal Elision Undertie (‿) & Sprechstimme (×-Stem)', () => {
  it('renders vocal elision undertie (‿) and Sprechstimme (×-stem) and round-trips MusicXML', () => {
    const nElision = new NoteSet([new Note(Duration.Quarter, new Pitch(69, 5, 0, 4))]).withLyric({
      text: 'che‿il',
    });
    const nUnderscoreElision = new NoteSet([
      new Note(Duration.Quarter, new Pitch(71, 6, 0, 4)),
    ]).withLyric({
      text: 'mi_a',
    });
    const nSprechQuarter = new NoteSet([
      new Note(Duration.Quarter, new Pitch(72, 0, 0, 5)).withArticulations([
        Articulation.Sprechstimme,
      ]),
    ]);
    const nSprechBeamed1 = new NoteSet([
      new Note(Duration.Eighth, new Pitch(74, 1, 0, 5)).withArticulations([
        Articulation.Sprechstimme,
      ]),
    ]).withBeamGroup(1);
    const nSprechBeamed2 = new NoteSet([
      new Note(Duration.Eighth, new Pitch(76, 2, 0, 5)).withArticulations([
        Articulation.Sprechstimme,
      ]),
    ]).withBeamGroup(1);

    const m0 = new Measure(
      [[nElision, nUnderscoreElision, nSprechQuarter, nSprechBeamed1, nSprechBeamed2]],
      { fifths: 0 },
      Clef.Treble,
    );
    const score = new Score(
      'Vocal Elision and Sprechstimme',
      'Composer',
      { fifths: 0 },
      [new Part('Voice', [new Staff(Clef.Treble, [m0])])],
      100,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const { ctx, filledTexts, lineSegments } = createRecordingContext();
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    // Lyric elision normalizes '_' to '‿' and draws the undertie quadraticCurveTo arc
    expect(filledTexts.some((t) => t.text === 'che‿il')).toBe(true);
    expect(filledTexts.some((t) => t.text === 'mi‿a')).toBe(true);
    expect(ctx.quadraticCurveTo).toHaveBeenCalled();

    // Diagonal cross segments on stems for Sprechstimme
    const diagonalSegments = lineSegments.filter(
      (s) =>
        Math.abs(Math.abs(s.x2 - s.x1) - Math.abs(s.y2 - s.y1)) < 0.01 && Math.abs(s.x2 - s.x1) > 1,
    );
    expect(diagonalSegments.length).toBeGreaterThanOrEqual(6);

    // Round-trip MusicXML export & import
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<elision>‿</elision>');
    expect(xml).toContain('<other-technical>sprechstimme</other-technical>');

    const parsed = Score.fromJSON(new MusicXMLParser().parse(xml));
    const voice = parsed.parts[0].staves[0].measures[0].voices[0];
    expect(voice[0].allLyrics[0]?.text).toBe('che‿il');
    expect(voice[1].allLyrics[0]?.text).toBe('mi‿a');
    expect(voice[2].notes[0].articulations).toContain(Articulation.Sprechstimme);
    expect(voice[3].notes[0].articulations).toContain(Articulation.Sprechstimme);
  });

  it('exposes sprechstimme and lyricElision in the Note Palette', () => {
    const onArticulationChange = vi.fn();
    const onAddLyricElision = vi.fn();
    const props = {
      selectedArticulation: Articulation.Sprechstimme,
      onArticulationChange,
      onAddLyricElision,
    } as unknown as NoteInputToolbarProps & Record<string, unknown>;

    const techSubmenu = paletteSubmenus.expression.find((s) => s.id === 'techniques')!;
    const resolvedTech = resolveSubmenuItems(techSubmenu.items, props, {
      advancedPalette: true,
      t: viewerTranslations.en as unknown as Record<string, string>,
    });
    const sprechBtn = resolvedTech.find((i) => i.id === 'sprechstimme');
    expect(sprechBtn).toBeDefined();
    expect(sprechBtn?.selected).toBe(true);
    sprechBtn?.action();
    expect(onArticulationChange).toHaveBeenCalledWith(null);

    const textSubmenu = paletteSubmenus.text.find((s) => s.id === 'textCore')!;
    const resolvedText = resolveSubmenuItems(textSubmenu.items, props, {
      advancedPalette: true,
      t: viewerTranslations.en as unknown as Record<string, string>,
    });
    const elisionBtn = resolvedText.find((i) => i.id === 'lyricElision');
    expect(elisionBtn).toBeDefined();
    elisionBtn?.action();
    expect(onAddLyricElision).toHaveBeenCalled();
  });
});
