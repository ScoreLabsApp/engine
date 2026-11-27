import {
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
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { viewerTranslations } from '../../src/i18n/translations';

function createRecordingContext() {
  const lineSegments: { x1: number; y1: number; x2: number; y2: number }[] = [];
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
    fillText: vi.fn(),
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

  return { ctx, lineSegments };
}

describe('Stemlets on Rests & French Beaming (T5B-5)', () => {
  it('auto-beams stemlet rests, draws stemlets on rests, and round-trips through MusicXML', () => {
    const n1 = new NoteSet([new Note(Duration.Sixteenth, new Pitch(60, 0, 0, 4))]);
    const rStemlet = new NoteSet([new Note(Duration.Sixteenth, undefined, true).withStemlet(true)]);
    const n3 = new NoteSet([new Note(Duration.Eighth, new Pitch(64, 2, 0, 4))]);
    const r4 = new NoteSet([new Note(Duration.Half, undefined, true)]);
    const r5 = new NoteSet([new Note(Duration.Quarter, undefined, true)]);

    const measure = new Measure([[n1, rStemlet, n3, r4, r5]], { fifths: 0 }, Clef.Treble).autoBeam({
      beats: 4,
      beatType: 4,
    });

    expect(measure.voices[0][1].stemlet).toBe(true);
    expect(measure.voices[0][0].beamGroup).toBeDefined();
    expect(measure.voices[0][1].beamGroup).toBe(measure.voices[0][0].beamGroup);
    expect(measure.voices[0][2].beamGroup).toBe(measure.voices[0][0].beamGroup);

    const score = new Score(
      'Stemlet Score',
      'Composer',
      { fifths: 0 },
      [new Part('Flute', [new Staff(Clef.Treble, [measure])])],
      120,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const restLayout =
      layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0].noteLayouts[1];
    const { ctx, lineSegments } = createRecordingContext();
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    // Verify a vertical stemlet line was drawn at the rest's x coordinate
    const stemletSeg = lineSegments.find(
      (s) =>
        Math.abs(s.x1 - restLayout.x) < 1 &&
        Math.abs(s.x2 - restLayout.x) < 1 &&
        Math.abs(s.y2 - s.y1) > 3,
    );
    expect(stemletSeg).toBeDefined();

    // MusicXML round-trip
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<other-technical>stemlet</other-technical>');
    const parsed = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(parsed.parts[0].staves[0].measures[0].voices[0][1].stemlet).toBe(true);
  });

  it('shortens inner note stems to the innermost beam when French beaming is active and round-trips through MusicXML', () => {
    const pitches = [60, 62, 64, 65];
    const regularNotes = pitches.map(
      (m, i) => new NoteSet([new Note(Duration.Sixteenth, new Pitch(m, i, 0, 4))]),
    );
    const frenchNotes = pitches.map(
      (m, i) =>
        new NoteSet([new Note(Duration.Sixteenth, new Pitch(m, i, 0, 4)).withFrenchBeam(true)]),
    );
    const restTail = [
      new NoteSet([new Note(Duration.Half, undefined, true)]),
      new NoteSet([new Note(Duration.Quarter, undefined, true)]),
    ];

    const makeScore = (beamNotes: NoteSet[]) => {
      const m = new Measure([[...beamNotes, ...restTail]], { fifths: 0 }, Clef.Treble).autoBeam({
        beats: 4,
        beatType: 4,
      });
      return new Score(
        'French Beam Test',
        'Composer',
        { fifths: 0 },
        [new Part('Violin', [new Staff(Clef.Treble, [m])])],
        120,
      );
    };

    const regularScore = makeScore(regularNotes);
    const frenchScore = makeScore(frenchNotes);

    const regularLayout = calculateScoreLayout(regularScore, DEFAULT_LAYOUT_CONFIG);
    const frenchLayout = calculateScoreLayout(frenchScore, DEFAULT_LAYOUT_CONFIG);

    const innerStemX =
      frenchLayout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0].noteLayouts[1].stemX;

    const recRegular = createRecordingContext();
    new ScoreRenderer(recRegular.ctx, DEFAULT_LAYOUT_CONFIG).render(regularScore, regularLayout, 0);
    const regStem = recRegular.lineSegments.find(
      (s) =>
        Math.abs(s.x1 - innerStemX) < 0.5 &&
        Math.abs(s.x2 - innerStemX) < 0.5 &&
        Math.abs(s.y2 - s.y1) > 10,
    );

    const recFrench = createRecordingContext();
    new ScoreRenderer(recFrench.ctx, DEFAULT_LAYOUT_CONFIG).render(frenchScore, frenchLayout, 0);
    const frStem = recFrench.lineSegments.find(
      (s) =>
        Math.abs(s.x1 - innerStemX) < 0.5 &&
        Math.abs(s.x2 - innerStemX) < 0.5 &&
        Math.abs(s.y2 - s.y1) > 10,
    );

    expect(regStem).toBeDefined();
    expect(frStem).toBeDefined();
    // French beamed inner stem stops at the secondary beam, so its length is shorter than regular stem
    expect(Math.abs(frStem!.y2 - frStem!.y1)).toBeLessThan(Math.abs(regStem!.y2 - regStem!.y1));

    // MusicXML round-trip
    const xml = MusicXMLExporter.export(frenchScore);
    expect(xml).toContain('<other-technical>french-beam</other-technical>');
    const parsed = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(parsed.parts[0].staves[0].measures[0].voices[0][1].frenchBeam).toBe(true);
  });

  it('exposes beamStemlet and beamFrench in the Note Palette', () => {
    const onStemletChange = vi.fn();
    const onFrenchBeamChange = vi.fn();
    const items = resolveSubmenuItems(
      ['beamStemlet', 'beamFrench'],
      {
        canBeamFan: true,
        isStemlet: false,
        onStemletChange,
        isFrenchBeam: false,
        onFrenchBeamChange,
      } as unknown as NoteInputToolbarProps & Record<string, unknown>,
      {
        advancedPalette: true,
        t: viewerTranslations.en as unknown as Record<string, string>,
      },
    );

    expect(items).toHaveLength(2);
    items[0].action();
    expect(onStemletChange).toHaveBeenCalledWith(true);

    items[1].action();
    expect(onFrenchBeamChange).toHaveBeenCalledWith(true);
  });
});
