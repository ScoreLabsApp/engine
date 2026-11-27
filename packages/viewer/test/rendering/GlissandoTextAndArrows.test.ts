import {
  Clef,
  Duration,
  GlissandoType,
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
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { viewerTranslations } from '../../src/i18n/translations';

describe('Glissando Text (gliss. / port.) & Pitchless Arrow Glissandi (T5B-4)', () => {
  it('round-trips gliss., port., and arrow glissandi through MusicXML and renders labels & arrowheads', () => {
    const n1 = new Note(Duration.Quarter, new Pitch(60, 0, 0, 4)).withGlissando({
      type: GlissandoType.StraightGliss,
      placement: 'start',
      text: 'gliss.',
    });
    const n2 = new Note(Duration.Quarter, new Pitch(67, 4, 0, 4)).withGlissando({
      type: GlissandoType.StraightGliss,
      placement: 'stop',
    });
    const n3 = new Note(Duration.Quarter, new Pitch(64, 2, 0, 4)).withGlissando({
      type: GlissandoType.StraightPort,
      placement: 'start',
      text: 'port.',
    });
    const n4 = new Note(Duration.Quarter, new Pitch(72, 0, 0, 5)).withGlissando({
      type: GlissandoType.Arrow,
      placement: 'start',
      arrow: true,
    });

    const m = new Measure([
      [new NoteSet([n1]), new NoteSet([n2]), new NoteSet([n3]), new NoteSet([n4])],
    ]);
    const score = new Score(
      'Glissando Variants',
      'Test',
      { fifths: 0 },
      [new Part('Violin', [new Staff(Clef.Treble, [m])])],
      120,
    );

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('>gliss.</glissando>');
    expect(xml).toContain('>port.</glissando>');
    expect(xml).toContain('arrow="yes"');

    const parsed = Score.fromJSON(new MusicXMLParser().parse(xml));
    const voice = parsed.parts[0].staves[0].measures[0].voices[0];
    expect(voice[0].notes[0].glissando?.type).toBe(GlissandoType.StraightGliss);
    expect(voice[0].notes[0].glissando?.text).toBe('gliss.');
    expect(voice[2].notes[0].glissando?.type).toBe(GlissandoType.StraightPort);
    expect(voice[2].notes[0].glissando?.text).toBe('port.');
    expect(voice[3].notes[0].glissando?.type).toBe(GlissandoType.Arrow);
    expect(voice[3].notes[0].glissando?.arrow).toBe(true);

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
    expect(fillTexts).toContain('gliss.');
  });

  it('exposes glissandoGliss, glissandoPort, and glissandoArrow in the Note Palette', () => {
    let selected: GlissandoType | null = null;
    const items = resolveSubmenuItems(
      ['glissandoGliss', 'glissandoPort', 'glissandoArrow'],
      {
        selectedGlissando: GlissandoType.StraightPort,
        onGlissandoChange: (val: GlissandoType | null) => {
          selected = val;
        },
      } as unknown as NoteInputToolbarProps & Record<string, unknown>,
      {
        advancedPalette: true,
        t: viewerTranslations.en as unknown as Record<string, string>,
      },
    );

    expect(items).toHaveLength(3);
    expect(items[0].selected).toBe(false);
    expect(items[1].selected).toBe(true);
    expect(items[2].selected).toBe(false);

    items[2].action();
    expect(selected).toBe(GlissandoType.Arrow);
  });
});
