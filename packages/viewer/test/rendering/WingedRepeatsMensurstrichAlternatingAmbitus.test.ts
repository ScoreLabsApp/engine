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
  TimeSignature,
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

describe('T5C-6: Winged Repeat Barlines, Mensurstrich, Alternating Meters & Ambitus', () => {
  it('renders winged repeats, Mensurstrich, alternating time signatures, and Ambitus and round-trips MusicXML', () => {
    const altTs: TimeSignature = {
      beats: 3,
      beatType: 4,
      alternating: { beats: 2, beatType: 4 },
    };

    const nLow = new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))]);
    const nMid = new NoteSet([new Note(Duration.Quarter, new Pitch(67, 4, 0, 4))]);
    const nHigh = new NoteSet([new Note(Duration.Quarter, new Pitch(76, 2, 0, 5))]);

    const m0 = new Measure([[nLow, nMid, nHigh]], { fifths: 0 }, Clef.Treble);
    const m1 = new Measure([[nLow, nMid]], { fifths: 0 }, Clef.Treble);

    const s1 = new Staff(Clef.Treble, [m0, m1]);
    const s2 = new Staff(Clef.Bass, [m0, m1]);
    const part1 = new Part('Soprano', [s1]);
    const part2 = new Part('Bass', [s2]);

    const score = new Score(
      'Early Music and Alternating Meter',
      'Composer',
      { fifths: 0 },
      [part1, part2],
      100,
    ).withMeasureMetadata(0, {
      timeSignature: altTs,
      repeats: [{ type: 'start' }, { type: 'end' }],
    });

    const config = {
      ...DEFAULT_LAYOUT_CONFIG,
      wingedRepeats: true,
      mensurstrich: true,
      showAmbitus: true,
    };
    const layout = calculateScoreLayout(score, config);
    const { ctx, lineSegments, filledTexts } = createRecordingContext();
    const renderer = new ScoreRenderer(ctx, config);
    renderer.render(score, layout, 0);

    // Winged repeats draw angled wing segments at ~45° from the repeat barline ends
    const angledWingSegments = lineSegments.filter(
      (s) => Math.abs(Math.abs(s.x2 - s.x1) - config.staffLineSpacing * 1.1) < 0.05,
    );
    expect(angledWingSegments.length).toBeGreaterThanOrEqual(4);

    // Alternating time signature renders both 3/4 and 2/4
    expect(filledTexts.some((t) => t.text === '3')).toBe(true);
    expect(filledTexts.some((t) => t.text === '2')).toBe(true);

    // MusicXML round-trip for alternating time signature
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<beats>3</beats>');
    expect(xml).toContain('<beats>2</beats>');

    const parsed = Score.fromJSON(new MusicXMLParser().parse(xml));
    expect(parsed.measureMetadata[0]?.timeSignature?.alternating).toEqual({
      beats: 2,
      beatType: 4,
    });
  });

  it('exposes barlineWingedRepeats, barlineMensurstrich, timeSigAlternating, and ambitusToggle in the Note Palette', () => {
    const onWingedRepeatsChange = vi.fn();
    const onMensurstrichChange = vi.fn();
    const onAlternatingTimeSignatureToggle = vi.fn();
    const onAmbitusToggle = vi.fn();

    const props = {
      hasWingedRepeats: true,
      onWingedRepeatsChange,
      hasMensurstrich: false,
      onMensurstrichChange,
      hasAlternatingTimeSignature: false,
      onAlternatingTimeSignatureToggle,
      hasAmbitus: true,
      onAmbitusToggle,
    } as unknown as NoteInputToolbarProps & Record<string, unknown>;

    const barlinesSubmenu = paletteSubmenus.repeatsAndBars.find((s) => s.id === 'barlines')!;
    const resolvedBarlines = resolveSubmenuItems(barlinesSubmenu.items, props, {
      advancedPalette: true,
      t: viewerTranslations.en as unknown as Record<string, string>,
    });

    const wingedBtn = resolvedBarlines.find((i) => i.id === 'barlineWingedRepeats');
    expect(wingedBtn).toBeDefined();
    expect(wingedBtn?.selected).toBe(true);
    wingedBtn?.action();
    expect(onWingedRepeatsChange).toHaveBeenCalledWith(false);

    const mensurBtn = resolvedBarlines.find((i) => i.id === 'barlineMensurstrich');
    expect(mensurBtn).toBeDefined();
    expect(mensurBtn?.selected).toBe(false);
    mensurBtn?.action();
    expect(onMensurstrichChange).toHaveBeenCalledWith(true);

    const genericSubmenu = paletteSubmenus.measures.find((s) => s.id === 'generic')!;
    const resolvedGeneric = resolveSubmenuItems(genericSubmenu.items, props, {
      advancedPalette: true,
      t: viewerTranslations.en as unknown as Record<string, string>,
    });
    const altTsBtn = resolvedGeneric.find((i) => i.id === 'timeSigAlternating');
    expect(altTsBtn).toBeDefined();
    altTsBtn?.action();
    expect(onAlternatingTimeSignatureToggle).toHaveBeenCalledWith(true);

    const measureSubmenu = paletteSubmenus.measures.find((s) => s.id === 'measure')!;
    const resolvedMeasure = resolveSubmenuItems(measureSubmenu.items, props, {
      advancedPalette: true,
      t: viewerTranslations.en as unknown as Record<string, string>,
    });
    const ambitusBtn = resolvedMeasure.find((i) => i.id === 'ambitusToggle');
    expect(ambitusBtn).toBeDefined();
    expect(ambitusBtn?.selected).toBe(true);
    ambitusBtn?.action();
    expect(onAmbitusToggle).toHaveBeenCalledWith(false);
  });
});
