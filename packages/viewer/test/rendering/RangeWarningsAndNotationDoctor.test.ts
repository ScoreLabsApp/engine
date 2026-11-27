import {
  Accidental,
  Clef,
  Duration,
  InstrumentPreset,
  Measure,
  Note,
  NoteSet,
  PRESET_INSTRUMENTS,
  Part,
  Pitch,
  Score,
  Staff,
  getInstrumentPlayableRange,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, calculateScoreLayout } from '../../layouts';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteSubmenus } from '../../src/config/paletteButtons';
import { viewerTranslations } from '../../src/i18n/translations';
import { runNotationDoctor } from '../../src/utils/notationDoctor';

function createColorRecordingContext() {
  const fillColors: string[] = [];
  let currentFillStyle = '#000';

  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    rect: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(() => {
      fillColors.push(currentFillStyle);
    }),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    fillText: vi.fn(() => {
      fillColors.push(currentFillStyle);
    }),
    strokeText: vi.fn(),
    measureText: vi.fn((text: string) => ({
      width: text.length * 7,
      actualBoundingBoxAscent: 8,
      actualBoundingBoxDescent: 2,
    })),
    setLineDash: vi.fn(),
    getLineDash: vi.fn(() => []),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    clip: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    canvas: { width: 1200, height: 1600 },
    font: '12px sans-serif',
    get fillStyle() {
      return currentFillStyle;
    },
    set fillStyle(val: string) {
      currentFillStyle = val;
    },
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;

  return { ctx, fillColors };
}

describe('T6-1: Instrument Playable Range Warnings & Behind Bars Notation Doctor', () => {
  it('colors noteheads amber in extreme register and red when out of playable range for Violin', () => {
    const range = getInstrumentPlayableRange(InstrumentPreset.Violin);
    expect(range).toEqual({
      absoluteMin: 55,
      comfortableMin: 55,
      comfortableMax: 93,
      absoluteMax: 105,
    });

    // Violin notes:
    // 1. Comfortable: A4 (MIDI 69)
    // 2. Extreme high register: C7 (MIDI 96, between 93 and 105 -> amber #d97706)
    // 3. Physically unplayable low: C3 (MIDI 48, below G3=55 -> red #dc2626)
    const nComfort = new NoteSet([new Note(Duration.Quarter, new Pitch(69, 5, 0, 4))]);
    const nExtreme = new NoteSet([new Note(Duration.Quarter, new Pitch(96, 0, 0, 7))]);
    const nOut = new NoteSet([new Note(Duration.Half, new Pitch(48, 0, 0, 3))]);

    const measure = new Measure([[nComfort, nExtreme, nOut]], { fifths: 0 }, Clef.Treble);
    const staff = new Staff(Clef.Treble, [measure]);
    const part = new Part('Violin', [staff], 'Vln.', PRESET_INSTRUMENTS[InstrumentPreset.Violin]);
    const score = new Score('Range Check', 'Composer', { fifths: 0 }, [part], 120);

    const config = { ...DEFAULT_LAYOUT_CONFIG, showRangeWarnings: true };
    const layout = calculateScoreLayout(score, config);
    const { ctx, fillColors } = createColorRecordingContext();
    const renderer = new ScoreRenderer(ctx, config);
    renderer.render(score, layout, 0);

    expect(fillColors).toContain('#d97706'); // Amber for extreme register
    expect(fillColors).toContain('#dc2626'); // Red for out-of-range
  });

  it('Notation Doctor regroups rhythms across beats, strips redundant accidentals, and removes orphaned ties', () => {
    // In 4/4:
    // - Eighth note C4 (with redundant Natural accidental in C major)
    // - Half note D4 starting on the off-beat (crosses the middle of the bar at beat 3 -> should split!)
    // - Eighth note E4 with an orphaned outbound tie followed by a quarter rest
    const n1 = new NoteSet([
      new Note(Duration.Eighth, new Pitch(60, 0, 0, 4), false, 0, Accidental.Natural),
    ]);
    const n2 = new NoteSet([new Note(Duration.Half, new Pitch(62, 1, 0, 4))]);
    const n3 = new NoteSet([new Note(Duration.Eighth, new Pitch(64, 2, 0, 4)).withTie(true)]);
    const r4 = new NoteSet([new Note(Duration.Quarter, undefined, true)]);

    const measure = new Measure([[n1, n2, n3, r4]], { fifths: 0 }, Clef.Treble);
    const staff = new Staff(Clef.Treble, [measure]);
    const part = new Part('Piano', [staff]);
    const score = new Score('Doctor Test', 'Composer', { fifths: 0 }, [part], 120);

    const { score: cleaned, fixes } = runNotationDoctor(score);
    expect(fixes).toBeGreaterThanOrEqual(3);

    const voice = cleaned.parts[0].staves[0].measures[0].voices[0];
    // 1. Redundant natural accidental on C4 was stripped
    expect(voice[0].notes[0].accidental).toBeUndefined();
    // 2. Half note crossing the middle of the 4/4 bar was split into tied notes
    expect(voice.length).toBeGreaterThan(4);
    // 3. Orphaned tie before the rest was removed
    const e4NoteSet = voice.find((ns) => !ns.isRest && ns.notes[0].pitch?.midiNumber === 64);
    expect(e4NoteSet?.notes[0].tie).toBeFalsy();
  });

  it('exposes rangeWarningsToggle and notationDoctor in the Note Palette', () => {
    const onRangeWarningsToggle = vi.fn();
    const onRunNotationDoctor = vi.fn();

    const props = {
      hasRangeWarnings: true,
      onRangeWarningsToggle,
      onRunNotationDoctor,
    } as unknown as NoteInputToolbarProps & Record<string, unknown>;

    const measureSubmenu = paletteSubmenus.measures.find((s) => s.id === 'measure')!;
    expect(measureSubmenu.items).toContain('rangeWarningsToggle');
    expect(measureSubmenu.items).toContain('notationDoctor');

    const resolvedMeasure = resolveSubmenuItems(measureSubmenu.items, props, {
      advancedPalette: true,
      t: viewerTranslations.en as unknown as Record<string, string>,
    });

    const rangeBtn = resolvedMeasure.find((item) => item.id === 'rangeWarningsToggle');
    expect(rangeBtn).toBeDefined();
    expect(rangeBtn?.selected).toBe(true);
    rangeBtn?.action();
    expect(onRangeWarningsToggle).toHaveBeenCalledWith(false);

    const doctorBtn = resolvedMeasure.find((item) => item.id === 'notationDoctor');
    expect(doctorBtn).toBeDefined();
    doctorBtn?.action();
    expect(onRunNotationDoctor).toHaveBeenCalledTimes(1);
  });
});
