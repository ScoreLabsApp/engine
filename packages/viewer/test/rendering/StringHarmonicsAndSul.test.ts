import {
  Articulation,
  Clef,
  Duration,
  HarmonicType,
  Measure,
  MusicXMLParser,
  Note,
  NoteSet,
  NoteheadShape,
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

describe('T5C-2: String Artificial Harmonics, Thumb Position & Sul Spanners (Behind Bars Ch. 14, pp. 406–422)', () => {
  it('builds compound 4th and 5th artificial harmonics with stopped base, diamond node, and parenthesized cue sounding pitch', () => {
    const baseSet = new NoteSet([new Note(Duration.Half, new Pitch(60, 0, 0, 4))]);
    const harm4th = baseSet.withArtificialHarmonic('4th');
    expect(harm4th.notes).toHaveLength(3);
    // Base stopped C4
    expect(harm4th.notes[0].pitch?.midiNumber).toBe(60);
    expect(harm4th.notes[0].notehead).toBe(NoteheadShape.Normal);
    expect(harm4th.notes[0].harmonic?.type).toBe(HarmonicType.Artificial);
    // Node touched F4 (+5 semitones, diamond notehead)
    expect(harm4th.notes[1].pitch?.midiNumber).toBe(65);
    expect(harm4th.notes[1].notehead).toBe(NoteheadShape.Diamond);
    // Sounding cue C6 (+24 semitones, cue + parenthesized)
    expect(harm4th.notes[2].pitch?.midiNumber).toBe(84);
    expect(harm4th.notes[2].isCue).toBe(true);
    expect(harm4th.notes[2].noteheadDisplay?.parenthesized).toBe(true);

    const harm5th = baseSet.withArtificialHarmonic('5th');
    expect(harm5th.notes).toHaveLength(3);
    expect(harm5th.notes[1].pitch?.midiNumber).toBe(67); // G4 (+7 semitones)
    expect(harm5th.notes[1].notehead).toBe(NoteheadShape.Diamond);
    expect(harm5th.notes[2].pitch?.midiNumber).toBe(79); // G5 (+19 semitones)
  });

  it('renders ThumbPosition, SulPonticello, SulTasto glyphs and Sul I–IV spanners, and round-trips through MusicXML', () => {
    const n1 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(48, 0, 0, 3))
        .withArticulation(Articulation.ThumbPosition)
        .withBracketLine({
          placement: 'start',
          text: 'sul I',
          lineType: 'dashed',
          lineEnd: 'down',
          placementSide: 'above',
        }),
    ]);
    const n2 = new NoteSet([
      new Note(Duration.Quarter, new Pitch(50, 1, 0, 3))
        .withArticulation(Articulation.SulPonticello)
        .withBracketLine({
          placement: 'stop',
          lineType: 'dashed',
          lineEnd: 'down',
          placementSide: 'above',
        }),
    ]);
    const n3 = new NoteSet([
      new Note(Duration.Half, new Pitch(52, 2, 0, 3)).withArticulation(Articulation.SulTasto),
    ]);

    const m1 = new Measure([[n1, n2, n3]], { fifths: 0 }, Clef.Bass);
    const score = new Score(
      'Cello Techniques Score',
      'Composer',
      { fifths: 0 },
      [new Part('Violoncello', [new Staff(Clef.Bass, [m1])])],
      100,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const { ctx, filledTexts } = createRecordingContext();
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    expect(articulationGlyph(Articulation.ThumbPosition, true)).toBe(SMUFL.stringsThumbPosition);
    expect(articulationGlyph(Articulation.SulPonticello, true)).toBe(SMUFL.stringsBowOnBridge);
    expect(articulationGlyph(Articulation.SulTasto, true)).toBe(SMUFL.stringsBowOnTailpiece);
    expect(ctx.ellipse).toHaveBeenCalled();
    expect(filledTexts.some((t) => t.text === 'sul I')).toBe(true);

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<thumb-position/>');
    expect(xml).toContain('<other-technical>sul-pont-glyph</other-technical>');
    expect(xml).toContain('<other-technical>sul-tasto-glyph</other-technical>');

    const imported = Score.fromJSON(new MusicXMLParser().parse(xml));
    const impSets = imported.parts[0].staves[0].measures[0].voices[0];
    expect(impSets[0].notes[0].articulations).toContain(Articulation.ThumbPosition);
    expect(impSets[1].notes[0].articulations).toContain(Articulation.SulPonticello);
    expect(impSets[2].notes[0].articulations).toContain(Articulation.SulTasto);
  });

  it('wires harmonicArtificial4th, harmonicArtificial5th, thumbPosition, sulPontGlyph, sulTastoGlyph, and sulStringI–IV in the Note Palette', () => {
    const onAddArtificialHarmonic = vi.fn();
    const onArticulationChange = vi.fn();
    const onAddSulString = vi.fn();

    const props = {
      selectedArticulation: Articulation.ThumbPosition,
      onAddArtificialHarmonic,
      onArticulationChange,
      onAddSulString,
    } as unknown as NoteInputToolbarProps & Record<string, unknown>;

    const resolved = resolveSubmenuItems(
      [
        'harmonicArtificial4th',
        'harmonicArtificial5th',
        'thumbPosition',
        'sulPontGlyph',
        'sulTastoGlyph',
        'sulStringI',
        'sulStringII',
        'sulStringIII',
        'sulStringIV',
      ],
      props,
      {
        advancedPalette: true,
        t: viewerTranslations.en as unknown as Record<string, string>,
      },
    );

    expect(resolved).toHaveLength(9);
    resolved[0].action();
    expect(onAddArtificialHarmonic).toHaveBeenCalledWith('4th');
    resolved[1].action();
    expect(onAddArtificialHarmonic).toHaveBeenCalledWith('5th');
    expect(resolved[2].selected).toBe(true);
    resolved[3].action();
    expect(onArticulationChange).toHaveBeenCalledWith(Articulation.SulPonticello);
    resolved[4].action();
    expect(onArticulationChange).toHaveBeenCalledWith(Articulation.SulTasto);
    resolved[5].action();
    expect(onAddSulString).toHaveBeenCalledWith('I');
    resolved[8].action();
    expect(onAddSulString).toHaveBeenCalledWith('IV');
  });
});
