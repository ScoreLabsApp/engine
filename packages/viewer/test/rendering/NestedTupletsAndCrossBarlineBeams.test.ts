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

describe('Nested Tuplets & Cross-Barline Beams (T5B-6)', () => {
  it('scales duration for nested tuplets, renders outer tuplet bracket above inner tuplet, and round-trips through MusicXML', () => {
    const innerTriplet = (type: 'start' | 'middle' | 'stop') => ({
      actual: 3,
      normal: 2,
      type,
    });
    const outerQuintuplet = (type: 'start' | 'middle' | 'stop') => [
      {
        actual: 5,
        normal: 4,
        type,
        number: 2,
        bracket: 'yes' as const,
        showNumber: 'actual' as const,
      },
    ];

    const n1 = new NoteSet([
      new Note(Duration.Eighth, new Pitch(60, 0, 0, 4))
        .withTuplet(innerTriplet('start'))
        .withNestedTuplets(outerQuintuplet('start')),
    ]);
    const n2 = new NoteSet([
      new Note(Duration.Eighth, new Pitch(62, 1, 0, 4))
        .withTuplet(innerTriplet('middle'))
        .withNestedTuplets(outerQuintuplet('middle')),
    ]);
    const n3 = new NoteSet([
      new Note(Duration.Eighth, new Pitch(64, 2, 0, 4))
        .withTuplet(innerTriplet('stop'))
        .withNestedTuplets(outerQuintuplet('stop')),
    ]);
    const rFill = new NoteSet([new Note(Duration.Half, undefined, true)]);

    // Duration scaling: 0.5 * (2/3) * (4/5) = 4/15
    expect(n1.getDurationValue()).toBeCloseTo((0.5 * 2 * 4) / (3 * 5), 5);

    const measure = new Measure([[n1, n2, n3, rFill]], { fifths: 0 }, Clef.Treble);
    const score = new Score(
      'Nested Tuplets Score',
      'Composer',
      { fifths: 0 },
      [new Part('Piano', [new Staff(Clef.Treble, [measure])])],
      120,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const { ctx, filledTexts } = createRecordingContext();
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    // Both inner '3' and outer '5' tuplet numbers should be rendered
    const threeTexts = filledTexts.filter((t) => t.text === '3');
    const fiveTexts = filledTexts.filter((t) => t.text === '5');
    expect(threeTexts.length).toBeGreaterThanOrEqual(1);
    expect(fiveTexts.length).toBeGreaterThanOrEqual(1);

    // MusicXML round-trip
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('nested-tuplet 5:4:start:2');
    const parsed = Score.fromJSON(new MusicXMLParser().parse(xml));
    const parsedNotes = parsed.parts[0].staves[0].measures[0].voices[0];
    expect(parsedNotes[0].nestedTuplets?.[0]?.actual).toBe(5);
    expect(parsedNotes[0].nestedTuplets?.[0]?.normal).toBe(4);
    expect(parsedNotes[0].nestedTuplets?.[0]?.type).toBe('start');
    expect(parsedNotes[2].nestedTuplets?.[0]?.type).toBe('stop');
  });

  it('draws cross-barline beams connecting across consecutive measures on a system and round-trips through MusicXML', () => {
    const m1Notes = [
      new NoteSet([new Note(Duration.Half, undefined, true)]),
      new NoteSet([new Note(Duration.Quarter, undefined, true)]),
      new NoteSet([
        new Note(Duration.Eighth, new Pitch(67, 4, 0, 4))
          .withBeamGroup(42)
          .withCrossBarlineBeam('start'),
      ]),
      new NoteSet([
        new Note(Duration.Eighth, new Pitch(69, 5, 0, 4))
          .withBeamGroup(42)
          .withCrossBarlineBeam('start'),
      ]),
    ];
    const m2Notes = [
      new NoteSet([
        new Note(Duration.Eighth, new Pitch(71, 6, 0, 4))
          .withBeamGroup(43)
          .withCrossBarlineBeam('stop'),
      ]),
      new NoteSet([
        new Note(Duration.Eighth, new Pitch(72, 0, 0, 5))
          .withBeamGroup(43)
          .withCrossBarlineBeam('stop'),
      ]),
      new NoteSet([new Note(Duration.Quarter, undefined, true)]),
      new NoteSet([new Note(Duration.Half, undefined, true)]),
    ];

    const m1 = new Measure([m1Notes], { fifths: 0 }, Clef.Treble);
    const m2 = new Measure([m2Notes], { fifths: 0 }, Clef.Treble);

    const score = new Score(
      'Cross Barline Beam Score',
      'Composer',
      { fifths: 0 },
      [new Part('Flute', [new Staff(Clef.Treble, [m1, m2])])],
      120,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const m1Layout = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0];
    const m2Layout = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[1];
    const firstCrossNoteX = m1Layout.noteLayouts[2].x;
    const lastCrossNoteX = m2Layout.noteLayouts[1].x;

    const { ctx, lineSegments } = createRecordingContext();
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    // Verify a beam line spans from measure 1 into measure 2 across the barline
    const crossBarlineSeg = lineSegments.find(
      (s) =>
        Math.min(s.x1, s.x2) <= firstCrossNoteX + 10 && Math.max(s.x1, s.x2) >= lastCrossNoteX - 10,
    );
    expect(crossBarlineSeg).toBeDefined();

    // MusicXML round-trip
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<other-technical>cross-barline-beam start</other-technical>');
    expect(xml).toContain('<other-technical>cross-barline-beam stop</other-technical>');
    const parsed = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(parsed.parts[0].staves[0].measures[0].voices[0][2].crossBarlineBeam).toBe('start');
    expect(parsed.parts[0].staves[0].measures[1].voices[0][0].crossBarlineBeam).toBe('stop');
  });

  it('exposes tupletNested and beamCrossBarline in the Note Palette', () => {
    const onNestedTupletChange = vi.fn();
    const onCrossBarlineBeamChange = vi.fn();

    const props = {
      isNestedTuplet: false,
      onNestedTupletChange,
      isCrossBarlineBeam: false,
      onCrossBarlineBeamChange,
    } as unknown as NoteInputToolbarProps & Record<string, unknown>;

    const resolved = resolveSubmenuItems(['tupletNested', 'beamCrossBarline'], props, {
      advancedPalette: true,
      t: viewerTranslations.en as unknown as Record<string, string>,
    });

    expect(resolved).toHaveLength(2);
    expect(resolved[0].id).toBe('tupletNested');
    expect(resolved[1].id).toBe('beamCrossBarline');

    resolved[0].action();
    expect(onNestedTupletChange).toHaveBeenCalledWith(true);

    resolved[1].action();
    expect(onCrossBarlineBeamChange).toHaveBeenCalledWith(true);
  });
});
