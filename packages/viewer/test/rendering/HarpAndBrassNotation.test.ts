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

describe('T5C-4: Harp Damping, Bisbigliando & Brass Half-Stopped / Mute Marks (Behind Bars Ch. 12, pp. 351–394)', () => {
  it('renders HarpDamped, HalfStopped, MuteStraight, MuteCup, MuteHarmon and round-trips through MusicXML', () => {
    const n1 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))
        .withArticulations([Articulation.HarpDamped])
        .withStaffText('bisbigl.'),
    ]);
    const n2 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(62, 1, 0, 4)).withArticulations([
        Articulation.HalfStopped,
      ]),
    ]);
    const n3 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(64, 2, 0, 4)).withArticulations([
        Articulation.MuteStraight,
        Articulation.MuteCup,
      ]),
    ]);
    const n4 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(65, 3, 0, 4)).withArticulations([
        Articulation.MuteHarmon,
      ]),
    ]);

    const m1 = new Measure([[n1, n2, n3, n4]], { fifths: 0 }, Clef.Treble);
    const score = new Score(
      'Harp and Brass Score',
      'Composer',
      { fifths: 0 },
      [new Part('Horn', [new Staff(Clef.Treble, [m1])])],
      100,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const { ctx, filledTexts } = createRecordingContext();
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    expect(articulationGlyph(Articulation.HarpDamped, true)).toBe(SMUFL.harpPedalDamp);
    expect(articulationGlyph(Articulation.HalfStopped, true)).toBe(SMUFL.brassMuteHalfClosed);
    expect(articulationGlyph(Articulation.MuteStraight, true)).toBe(SMUFL.brassMuteStraight);
    expect(articulationGlyph(Articulation.MuteCup, true)).toBe(SMUFL.brassMuteCup);
    expect(articulationGlyph(Articulation.MuteHarmon, true)).toBe(SMUFL.brassMuteHarmonStemIn);
    expect(filledTexts.some((t) => t.text === 'bisbigl.')).toBe(true);
    expect(ctx.arc).toHaveBeenCalled();

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<damp/>');
    expect(xml).toContain('<other-technical>half-stopped</other-technical>');
    expect(xml).toContain('<other-technical>mute-straight</other-technical>');
    expect(xml).toContain('<other-technical>mute-cup</other-technical>');
    expect(xml).toContain('<other-technical>mute-harmon</other-technical>');

    const imported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const impSets = imported.parts[0].staves[0].measures[0].voices[0];
    expect(impSets[0].notes[0].articulations).toContain(Articulation.HarpDamped);
    expect(impSets[1].notes[0].articulations).toContain(Articulation.HalfStopped);
    expect(impSets[2].notes[0].articulations).toContain(Articulation.MuteStraight);
    expect(impSets[2].notes[0].articulations).toContain(Articulation.MuteCup);
    expect(impSets[3].notes[0].articulations).toContain(Articulation.MuteHarmon);
  });

  it('wires harpDamped, halfStopped, muteStraight, muteCup, muteHarmon, and techBisbigliando in the Note Palette', () => {
    const onArticulationChange = vi.fn();
    const onAddTechniqueText = vi.fn();

    const props = {
      selectedArticulation: Articulation.HarpDamped,
      onArticulationChange,
      onAddTechniqueText,
    } as unknown as NoteInputToolbarProps & Record<string, unknown>;

    const resolved = resolveSubmenuItems(
      ['harpDamped', 'halfStopped', 'muteStraight', 'muteCup', 'muteHarmon', 'techBisbigliando'],
      props,
      {
        advancedPalette: true,
        t: viewerTranslations.en as unknown as Record<string, string>,
      },
    );

    expect(resolved).toHaveLength(6);
    expect(resolved[0].id).toBe('harpDamped');
    expect(resolved[0].selected).toBe(true);

    resolved[1].action();
    expect(onArticulationChange).toHaveBeenCalledWith(Articulation.HalfStopped);
    resolved[2].action();
    expect(onArticulationChange).toHaveBeenCalledWith(Articulation.MuteStraight);
    resolved[3].action();
    expect(onArticulationChange).toHaveBeenCalledWith(Articulation.MuteCup);
    resolved[4].action();
    expect(onArticulationChange).toHaveBeenCalledWith(Articulation.MuteHarmon);
    resolved[5].action();
    expect(onAddTechniqueText).toHaveBeenCalledWith('bisbigl.');
  });
});
