import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
global.Element = dom.window.Element as unknown as typeof Element;
global.Document = dom.window.Document as unknown as typeof Document;
global.Node = dom.window.Node as unknown as typeof Node;

const note = (d: Duration, midi: number) => new NoteSet([new Note(d, new Pitch(midi))]);

describe('Polymeter with Independent Bar Lengths (POLY-1)', () => {
  it('exposes the polymeter toggle button in the Note Palette under Measures', () => {
    const polyBtn = paletteButtons.measures.find((b) => b.id === 'polymeter');
    expect(polyBtn).toBeDefined();
    expect(polyBtn?.actionKey).toBe('onPolymeterToggle');
    expect(polyBtn?.toggleKey).toBe('hasPolymeter');

    const measureSection = paletteSubmenus.measures.find((s) => s.id === 'measure');
    expect(measureSection?.items).toContain('polymeter');
  });

  it('computes internalBarlineXs both from explicit polymeterBarlines and from shorter staff timeSignature', () => {
    const fourQuarters = [
      note(Duration.Quarter, 60),
      note(Duration.Quarter, 62),
      note(Duration.Quarter, 64),
      note(Duration.Quarter, 65),
    ];

    // Part 0: 3/4 local meter inside a 4/4 system measure -> automatic local barline at beat 3.0
    const autoPolyBar = new Measure([fourQuarters]).withTimeSignature({ beats: 3, beatType: 4 });
    // Part 1: Explicit polymeterBarlines at beat 2.0
    const explicitPolyBar = new Measure([fourQuarters]).withPolymeterBarlines([2.0]);

    expect(autoPolyBar.getInternalBarlineOffsets(4)).toEqual([3]);
    expect(explicitPolyBar.getInternalBarlineOffsets(4)).toEqual([2]);

    const score = new Score('Polymeter', '', { fifths: 0 }, [
      new Part('Flute', [new Staff(Clef.Treble, [autoPolyBar])]),
      new Part('Oboe', [new Staff(Clef.Treble, [explicitPolyBar])]),
    ]);

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const sys = layout.pages[0].systemLayouts[0];
    const fluteBar = sys.staffLayouts[0].measureLayouts[0];
    const oboeBar = sys.staffLayouts[1].measureLayouts[0];

    expect(fluteBar.internalBarlineXs).toBeDefined();
    expect(fluteBar.internalBarlineXs).toHaveLength(1);
    expect(oboeBar.internalBarlineXs).toBeDefined();
    expect(oboeBar.internalBarlineXs).toHaveLength(1);
    expect(oboeBar.internalBarlineXs![0]).toBeLessThan(fluteBar.internalBarlineXs![0]);
  });

  it('draws staff-local internal barlines on canvas and round-trips polymeterBarlines through MusicXML', () => {
    const polyBar = new Measure([
      [
        note(Duration.Quarter, 60),
        note(Duration.Quarter, 62),
        note(Duration.Quarter, 64),
        note(Duration.Quarter, 65),
      ],
    ]).withPolymeterBarlines([2, 3]);

    const score = new Score('Polymeter XML', '', { fifths: 0 }, [
      new Part('Clarinet', [new Staff(Clef.Treble, [polyBar])]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const internalXs =
      layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0].internalBarlineXs!;
    expect(internalXs).toHaveLength(2);

    const moveToSpy = vi.fn();
    const lineToSpy = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: moveToSpy,
      lineTo: lineToSpy,
      stroke: vi.fn(),
      fill: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      rect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      clearRect: vi.fn(),
      bezierCurveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      setLineDash: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      rotate: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
      measureText: vi.fn(() => ({
        width: 10,
        actualBoundingBoxAscent: 8,
        actualBoundingBoxDescent: 2,
      })),
      canvas: { width: 1200, height: 1600 },
    } as unknown as CanvasRenderingContext2D;

    const renderer = new ScoreRenderer(mockCtx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    expect(moveToSpy).toHaveBeenCalledWith(internalXs[0], expect.any(Number));
    expect(moveToSpy).toHaveBeenCalledWith(internalXs[1], expect.any(Number));

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('polymeter-bars:[2,3]');

    const parser = new MusicXMLParser();
    const parsed = Score.fromJSON(parser.parse(xml));
    expect(parsed.parts[0].staves[0].measures[0].polymeterBarlines).toEqual([2, 3]);
  });

  it('breaks beams and regroups rhythm across staff-local polymeter barlines (POLY-REFLOW)', () => {
    // 4 eighth notes in 4/4 normally share a single beamGroup (2 beats = 4 eighths).
    // With an internal polymeter barline at offset 1.0 (after 2 eighths), autoBeam breaks the beam!
    const fourEighths = [
      note(Duration.Eighth, 60),
      note(Duration.Eighth, 62),
      note(Duration.Eighth, 64),
      note(Duration.Eighth, 65),
    ];

    const plainBeamed = new Measure([fourEighths]).autoBeam({ beats: 4, beatType: 4 });
    expect(plainBeamed.voices[0][0].beamGroup).toBeDefined();
    expect(plainBeamed.voices[0][1].beamGroup).toBe(plainBeamed.voices[0][0].beamGroup);
    expect(plainBeamed.voices[0][2].beamGroup).toBe(plainBeamed.voices[0][0].beamGroup);

    const polyBeamed = new Measure([fourEighths])
      .withPolymeterBarlines([1.0])
      .autoBeam({ beats: 4, beatType: 4 });
    expect(polyBeamed.voices[0][0].beamGroup).toBeDefined();
    expect(polyBeamed.voices[0][1].beamGroup).toBe(polyBeamed.voices[0][0].beamGroup);
    // The 3rd eighth starts a new beam group after the local barline at 1.0!
    expect(polyBeamed.voices[0][2].beamGroup).toBeDefined();
    expect(polyBeamed.voices[0][2].beamGroup).not.toBe(polyBeamed.voices[0][1].beamGroup);
    expect(polyBeamed.voices[0][3].beamGroup).toBe(polyBeamed.voices[0][2].beamGroup);

    // regroupRhythm splits a whole note across an internal polymeter barline at beat 3.0 (3/4 in 4/4)
    const tiedAcrossLocalBar = new Measure([[note(Duration.Whole, 60)]])
      .withTimeSignature({ beats: 3, beatType: 4 })
      .regroupRhythm({ beats: 4, beatType: 4 });
    expect(tiedAcrossLocalBar.voices[0].length).toBeGreaterThan(1);
    expect(tiedAcrossLocalBar.voices[0][0].notes[0].tie).toBe(true);
  });

  it('does not treat a whole-bar rest in 3/4 or a pickup bar as a 4/4 polymeter bar', () => {
    const wholeRestMeasure = () =>
      new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]);
    const pickupMelody = new Measure([
      [
        new NoteSet([new Note(Duration.Quarter, new Pitch(67), false, 1)]),
        note(Duration.Quarter, 69),
      ],
    ]).withPickup(true);
    const waltzMelody = new Measure([
      [
        note(Duration.Quarter, 69),
        note(Duration.Quarter, 69),
        note(Duration.Eighth, 71),
        note(Duration.Eighth, 69),
      ],
    ]);

    const score = new Score(
      '3/4 With Resting Piano',
      '',
      { fifths: -1 },
      [
        new Part('Melody', [new Staff(Clef.Treble, [pickupMelody, waltzMelody])]),
        new Part('Piano', [
          new Staff(Clef.Treble, [wholeRestMeasure(), wholeRestMeasure()]),
          new Staff(Clef.Bass, [wholeRestMeasure(), wholeRestMeasure()]),
        ]),
      ],
      120,
      Duration.Quarter,
      '',
      '',
      false,
      '',
      undefined,
      '',
      0,
      {},
      [
        {
          timeSignature: { beats: 3, beatType: 4 },
          repeats: [],
          isPickup: true,
          systemBreak: false,
          pageBreak: false,
        },
        { repeats: [], isPickup: false, systemBreak: false, pageBreak: false },
      ],
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const sys = layout.pages[0].systemLayouts[0];

    for (const staffLayout of sys.staffLayouts) {
      for (const ml of staffLayout.measureLayouts) {
        expect(ml.internalBarlineXs).toBeUndefined();
      }
    }

    // Whole-bar rests in both the pickup bar (measure 0) and 3/4 bar (measure 1) are centred
    // in the body of the measure rather than left-aligned or creating a 4-beat trailing gap.
    const pianoRhPickup = sys.staffLayouts[1].measureLayouts[0];
    const pianoRhBar1 = sys.staffLayouts[1].measureLayouts[1];
    expect(pianoRhPickup.noteLayouts[0].x).toBeGreaterThan(
      pianoRhPickup.x + pianoRhPickup.width * 0.35,
    );
    expect(pianoRhBar1.noteLayouts[0].x).toBeCloseTo(pianoRhBar1.x + pianoRhBar1.width / 2, 0);
  });
});
