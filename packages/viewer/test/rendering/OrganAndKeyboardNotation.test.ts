import {
  Articulation,
  Clef,
  Duration,
  InstrumentPreset,
  Measure,
  MusicXMLParser,
  Note,
  NoteSet,
  PRESET_INSTRUMENTS,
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

describe('T5C-1: Keyboard & 3-Staff Pipe Organ Notation (Behind Bars Ch. 11, pp. 316–346)', () => {
  it('configures Organ preset as 3 staves (2 manuals braced + separate unbraced pedal staff) and draws manual brace + separate pedal barlines', () => {
    const organPreset = PRESET_INSTRUMENTS[InstrumentPreset.Organ];
    expect(organPreset.staffCount).toBe(3);
    expect(organPreset.preferredClefs).toEqual([Clef.Treble, Clef.Bass, Clef.Bass]);

    const staves = organPreset.preferredClefs.map((clef, idx) => {
      const m = new Measure(
        [
          [
            new NoteSet([
              new Note(
                Duration.Whole,
                new Pitch(
                  idx === 0 ? 72 : idx === 1 ? 48 : 36,
                  0,
                  0,
                  idx === 0 ? 5 : idx === 1 ? 3 : 2,
                ),
              ),
            ]),
          ],
        ],
        { fifths: 0 },
        clef,
      );
      return new Staff(clef, [m]);
    });
    const organPart = new Part('Organ', staves, 'Org.', organPreset);
    expect(organPart.staves.length).toBe(3);

    const score = new Score('Organ Trio Sonata', 'J.S. Bach', { fifths: 0 }, [organPart], 100);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const system = layout.pages[0].systemLayouts[0];
    expect(system.staffLayouts.length).toBe(3);

    const { ctx, lineSegments } = createRecordingContext();
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    // System barline segments: manuals (staves 0 and 1) connected, pedal (staff 2) separate
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    const s0Top = system.staffLayouts[0].y - 2 * ls;
    const s1Bottom = system.staffLayouts[1].y + 2 * ls;
    const s2Top = system.staffLayouts[2].y - 2 * ls;
    const s2Bottom = system.staffLayouts[2].y + 2 * ls;

    const manualConnectedBarline = lineSegments.find(
      (l) => Math.abs(l.y1 - s0Top) < 2 && Math.abs(l.y2 - s1Bottom) < 2,
    );
    const pedalSeparateBarline = lineSegments.find(
      (l) => Math.abs(l.y1 - s2Top) < 2 && Math.abs(l.y2 - s2Bottom) < 2,
    );
    expect(manualConnectedBarline).toBeDefined();
    expect(pedalSeparateBarline).toBeDefined();

    // Brace is translated to the bottom of the 2nd manual staff (s1Bottom), not the 3rd pedal staff (s2Bottom)
    expect(ctx.translate).toHaveBeenCalledWith(expect.any(Number), s1Bottom);
    expect(ctx.translate).not.toHaveBeenCalledWith(expect.any(Number), s2Bottom);
  });

  it('renders OrganToe/OrganHeel articulations, half-pedal (½ Ped. and half-depth notch), and round-trips via MusicXML', () => {
    const n1 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(36, 0, 0, 2))
        .withArticulation(Articulation.OrganToe)
        .withPedal({ type: 'sustain', placement: 'start', style: 'mixed' }),
    ]);
    const n2 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(38, 1, 0, 2))
        .withArticulation(Articulation.OrganHeel)
        .withPedal({ type: 'sustain', placement: 'half', style: 'mixed' }),
    ]);
    const n3 = new NoteSet([
      new Note(Duration.Half, new Pitch(40, 2, 0, 2)).withPedal({
        type: 'sustain',
        placement: 'stop',
        style: 'mixed',
      }),
    ]);

    const m1 = new Measure([[n1, n2, n3]], { fifths: 0 }, Clef.Bass);
    const score = new Score(
      'Organ and Half-Pedal Test',
      'Composer',
      { fifths: 0 },
      [new Part('Organ', [new Staff(Clef.Bass, [m1])])],
      100,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const { ctx, filledTexts } = createRecordingContext();
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    // Check SMuFL glyph mapping and hand-drawn fallback + half-pedal text rendering
    expect(articulationGlyph(Articulation.OrganToe, true)).toBe(SMUFL.keyboardPedalToe1);
    expect(articulationGlyph(Articulation.OrganToe, false)).toBe(SMUFL.keyboardPedalToe2);
    expect(articulationGlyph(Articulation.OrganHeel, true)).toBe(SMUFL.keyboardPedalHeel1);
    expect(ctx.arc).toHaveBeenCalled();
    expect(filledTexts.some((t) => t.text.includes('Ped.'))).toBe(true);

    // MusicXML export & import round-trip
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<toe/>');
    expect(xml).toContain('<heel/>');
    expect(xml).toContain('abbreviated="half"');

    const imported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const impSets = imported.parts[0].staves[0].measures[0].voices[0];
    expect(impSets[0].notes[0].articulations).toContain(Articulation.OrganToe);
    expect(impSets[1].notes[0].articulations).toContain(Articulation.OrganHeel);
    expect(impSets[1].pedal?.placement).toBe('half');
  });

  it('wires organToe, organHeel, pedalHalf, handBracketLH, and handBracketRH in the Note Palette', () => {
    const onArticulationChange = vi.fn();
    const onPedalEventChange = vi.fn();
    const onAddHandBracket = vi.fn();

    const props = {
      selectedArticulation: Articulation.OrganToe,
      selectedPedalPlacement: null,
      onArticulationChange,
      onPedalEventChange,
      onAddHandBracket,
    } as unknown as NoteInputToolbarProps & Record<string, unknown>;

    const resolved = resolveSubmenuItems(
      ['organToe', 'organHeel', 'pedalHalf', 'handBracketLH', 'handBracketRH'],
      props,
      {
        advancedPalette: true,
        t: viewerTranslations.en as unknown as Record<string, string>,
      },
    );

    expect(resolved).toHaveLength(5);
    expect(resolved[0].id).toBe('organToe');
    expect(resolved[0].selected).toBe(true);

    expect(resolved[1].id).toBe('organHeel');
    resolved[1].action();
    expect(onArticulationChange).toHaveBeenCalledWith(Articulation.OrganHeel);

    expect(resolved[2].id).toBe('pedalHalf');
    expect(resolved[2].selected).toBe(false);
    resolved[2].action();
    expect(onPedalEventChange).toHaveBeenCalledWith('half');

    expect(resolved[3].id).toBe('handBracketLH');
    resolved[3].action();
    expect(onAddHandBracket).toHaveBeenCalledWith('LH');

    expect(resolved[4].id).toBe('handBracketRH');
    resolved[4].action();
    expect(onAddHandBracket).toHaveBeenCalledWith('RH');
  });
});
