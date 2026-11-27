import { describe, expect, it, vi } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Accidental, Clef, Duration, StemDirection } from '../../models/types';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { deriveHarpPedalsForMeasure, toggleMeasureHarpPedals } from '../../src/utils/scoreUtils';

describe('Harp Pedal Diagrams (HRP-1, Behind Bars pp. 366–369)', () => {
  it('exposes harpPedals toggle button in the Note Palette under measures', () => {
    const hasHarpInMeasures = paletteSubmenus.measures.some((s) => s.items.includes('harpPedals'));
    expect(hasHarpInMeasures).toBe(true);

    const harpBtn = paletteButtons.measures.find((b) => b.id === 'harpPedals');
    expect(harpBtn).toBeDefined();
    expect(harpBtn?.actionKey).toBe('onHarpPedalsToggle');
    expect(harpBtn?.isToggle).toBe(true);
    expect(harpBtn?.toggleKey).toBe('hasHarpPedals');
  });

  it('derives [D, C, B, E, F, G, A] pedal positions from key signature and accidentals and toggles them on and off', () => {
    // Key of G major (1 sharp = F#) + a C# accidental in the bar -> D=0, C=1, B=0, E=0, F=1, G=0, A=0
    const measure = new Measure([
      [new NoteSet([new Note(Duration.Whole, new Pitch(61), false, 0, Accidental.Sharp)])],
    ]);
    let score = new Score(
      'Harp Pedal Test',
      'Composer',
      { fifths: 1 },
      [new Part('Harp', [new Staff(Clef.Treble, [measure])])],
      120,
    );

    const derived = deriveHarpPedalsForMeasure(score, 0, 0, 0);
    // [D, C, B, E, F, G, A]
    expect(derived).toEqual([0, 1, 0, 0, 1, 0, 0]);

    score = toggleMeasureHarpPedals(score, 0, 0, 0, true);
    expect(score.parts[0].staves[0].measures[0].harpPedals).toEqual([0, 1, 0, 0, 1, 0, 0]);

    // Toggling off clears harpPedals
    score = toggleMeasureHarpPedals(score, 0, 0, 0, false);
    expect(score.parts[0].staves[0].measures[0].harpPedals).toBeUndefined();
  });

  it('round-trips <harp-pedals> through MusicXMLExporter and MusicXMLParser', () => {
    const pedals = [-1, 0, -1, -1, 0, 1, 0]; // D-flat, C-natural, B-flat | E-flat, F-natural, G-sharp, A-natural
    const measure = new Measure([
      [new NoteSet([new Note(Duration.Whole, new Pitch(60))])],
    ]).withHarpPedals(pedals);

    const score = new Score(
      'Harp XML Round-Trip',
      'Composer',
      { fifths: 0 },
      [new Part('Harp', [new Staff(Clef.Treble, [measure])])],
      120,
    );

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<harp-pedals>');
    expect(xml).toContain('<pedal-step>D</pedal-step>');
    expect(xml).toContain('<pedal-alter>-1</pedal-alter>');

    const parser = new MusicXMLParser();
    const parsed = Score.fromJSON(parser.parse(xml));
    expect(parsed.parts[0].staves[0].measures[0].harpPedals).toEqual(pedals);
  });

  it('draws the 7-pedal harp diagram (baseline + center divider + 7 pedal ticks) in ScoreRenderer', () => {
    const pedals = [-1, 0, -1, 0, 1, 0, 1];
    const measure = new Measure([
      [new NoteSet([new Note(Duration.Whole, new Pitch(60))])],
    ]).withHarpPedals(pedals);

    const score = new Score(
      'Harp Render Test',
      'Composer',
      { fifths: 0 },
      [new Part('Harp', [new Staff(Clef.Treble, [measure])])],
      120,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const strokeSpy = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: strokeSpy,
      fill: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      measureText: () => ({ width: 20 }),
      setLineDash: vi.fn(),
      bezierCurveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      clearRect: vi.fn(),
      canvas: { width: 1000, height: 1000 },
    } as unknown as CanvasRenderingContext2D;

    const renderer = new ScoreRenderer(mockCtx, DEFAULT_LAYOUT_CONFIG);
    const drawHarpSpy = vi.spyOn(
      renderer as unknown as {
        drawHarpPedalDiagram: (x: number, y: number, p: number[]) => void;
      },
      'drawHarpPedalDiagram',
    );
    renderer.render(score, layout, 0);

    expect(drawHarpSpy).toHaveBeenCalledTimes(1);
    expect(drawHarpSpy.mock.calls[0][2]).toEqual(pedals);
  });

  it('pushes harp pedal diagrams below low ledger-line notes and downward stems to prevent collisions', () => {
    const pedals = [-1, 0, -1, 0, 1, 0, 1];
    // Bar 1: High note (B4, inside staff, up-stem/normal)
    const highMeasure = new Measure([
      [new NoteSet([new Note(Duration.Whole, new Pitch(71))])],
    ]).withHarpPedals(pedals);
    // Bar 2: Very low note (F3, 3 ledger lines below treble staff)
    const lowLedgerMeasure = new Measure([
      [new NoteSet([new Note(Duration.Quarter, new Pitch(53))])],
    ]).withHarpPedals(pedals);
    // Bar 3: Low note with explicit downward stem
    const downStemMeasure = new Measure([
      [
        new NoteSet([new Note(Duration.Quarter, new Pitch(60))]).withStemDirection(
          StemDirection.Down,
        ),
      ],
    ]).withHarpPedals(pedals);

    const score = new Score(
      'Harp Collision Avoidance Test',
      'Composer',
      { fifths: 0 },
      [
        new Part('Harp', [
          new Staff(Clef.Treble, [highMeasure, lowLedgerMeasure, downStemMeasure]),
        ]),
      ],
      120,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      measureText: () => ({ width: 20 }),
      setLineDash: vi.fn(),
      bezierCurveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      clearRect: vi.fn(),
      canvas: { width: 1000, height: 1000 },
    } as unknown as CanvasRenderingContext2D;

    const renderer = new ScoreRenderer(mockCtx, DEFAULT_LAYOUT_CONFIG);
    const drawHarpSpy = vi.spyOn(
      renderer as unknown as {
        drawHarpPedalDiagram: (x: number, y: number, p: number[]) => void;
      },
      'drawHarpPedalDiagram',
    );
    renderer.render(score, layout, 0);

    expect(drawHarpSpy).toHaveBeenCalledTimes(3);
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    const halfDiagramH = ls * 0.75;

    const yBar1 = drawHarpSpy.mock.calls[0][1];
    const yBar2 = drawHarpSpy.mock.calls[1][1];
    const yBar3 = drawHarpSpy.mock.calls[2][1];

    // Bar 2 (F3, 3 ledger lines below staff) and Bar 3 (C4 with downward stem) must place
    // the harp diagram significantly lower than Bar 1 (B4 inside staff)
    expect(yBar2).toBeGreaterThan(yBar1 + ls * 2);
    expect(yBar3).toBeGreaterThan(yBar1 + ls * 2);

    // Verify top of diagram (centerY - ls * 0.75) strictly clears the F3 notehead in Bar 2
    const bar2MeasureLayout = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[1];
    const f3NoteheadY = bar2MeasureLayout.noteLayouts[0].noteheadLayouts[0].y;
    expect(yBar2 - halfDiagramH).toBeGreaterThan(f3NoteheadY + ls * 0.55);

    // Verify top of diagram strictly clears the downward stem bottom in Bar 3
    const bar3MeasureLayout = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[2];
    const stemBottomY = bar3MeasureLayout.noteLayouts[0].stemBottomY!;
    expect(yBar3 - halfDiagramH).toBeGreaterThan(stemBottomY);
  });
});
