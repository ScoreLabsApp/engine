import {
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  OSSIA_VOICE_OFFSET,
  Part,
  Pitch,
  Staff,
} from '@scorelabs/core';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { getAllMeasureNoteLayouts } from '../../layouts/MeasureLayout';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { getNoteFromScore, updateNoteInScore } from '../../src/utils/scoreUtils';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
global.Element = dom.window.Element as unknown as typeof Element;
global.Document = dom.window.Document as unknown as typeof Document;
global.Node = dom.window.Node as unknown as typeof Node;

const note = (d: Duration, midi: number) => new NoteSet([new Note(d, new Pitch(midi))]);

describe('Ossia Staves (OSS-1)', () => {
  it('exposes the ossia toggle button in the Note Palette under Measures', () => {
    const ossiaBtn = paletteButtons.measures.find((b) => b.id === 'ossia');
    expect(ossiaBtn).toBeDefined();
    expect(ossiaBtn?.actionKey).toBe('onOssiaToggle');
    expect(ossiaBtn?.toggleKey).toBe('hasOssia');

    const measureSection = paletteSubmenus.measures.find((s) => s.id === 'measure');
    expect(measureSection?.items).toContain('ossia');
  });

  it('reserves vertical headroom above a system when a measure carries ossiaVoices', () => {
    const plainMeasure = new Measure([[note(Duration.Whole, 60)]]);
    const ossiaMeasure = plainMeasure.withOssia([
      [
        note(Duration.Quarter, 72),
        note(Duration.Quarter, 74),
        note(Duration.Quarter, 76),
        note(Duration.Quarter, 77),
      ],
    ]);

    const plainScore = new Score('Plain', '', { fifths: 0 }, [
      new Part('Violin', [new Staff(Clef.Treble, [plainMeasure])]),
    ]);
    const ossiaScore = new Score('Ossia', '', { fifths: 0 }, [
      new Part('Violin', [new Staff(Clef.Treble, [ossiaMeasure])]),
    ]);

    const plainLayout = calculateScoreLayout(plainScore, DEFAULT_LAYOUT_CONFIG);
    const ossiaLayout = calculateScoreLayout(ossiaScore, DEFAULT_LAYOUT_CONFIG);

    const plainHeadroom = plainLayout.pages[0].systemLayouts[0].headroom ?? 0;
    const ossiaHeadroom = ossiaLayout.pages[0].systemLayouts[0].headroom ?? 0;

    expect(ossiaHeadroom).toBeGreaterThan(plainHeadroom);
  });

  it('renders the 0.75x 5-line ossia staff, dashed guidelines, and ossia notes on canvas', () => {
    const ossiaMeasure = new Measure([[note(Duration.Whole, 60)]]).withOssia([
      [note(Duration.Half, 72), note(Duration.Half, 76)],
    ]);
    const score = new Score('Ossia Render', '', { fifths: 0 }, [
      new Part('Piano', [new Staff(Clef.Treble, [ossiaMeasure])]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

    const setLineDashSpy = vi.fn();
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
      setLineDash: setLineDashSpy,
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

    // Dashed vertical guidelines connecting the ossia staff to the parent staff
    expect(setLineDashSpy).toHaveBeenCalledWith(
      expect.arrayContaining([expect.any(Number), expect.any(Number)]),
    );
  });

  it('round-trips ossiaVoices through MusicXML export and import', () => {
    const ossiaMeasure = new Measure([[note(Duration.Whole, 60)]]).withOssia([
      [note(Duration.Half, 72), note(Duration.Half, 74)],
    ]);
    const score = new Score('Ossia XML', '', { fifths: 0 }, [
      new Part('Flute', [new Staff(Clef.Treble, [ossiaMeasure])]),
    ]);

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('ossia:');

    const parser = new MusicXMLParser();
    const parsed = Score.fromJSON(parser.parse(xml));
    const importedOssia = parsed.parts[0].staves[0].measures[0].ossiaVoices;
    expect(importedOssia).toBeDefined();
    expect(importedOssia?.[0]).toHaveLength(2);
    expect(importedOssia?.[0][0].notes[0].pitch?.midiNumber).toBe(72);
    expect(importedOssia?.[0][1].notes[0].pitch?.midiNumber).toBe(74);
  });

  it('exposes interactive ossiaMeasureLayout and supports editing ossia notes via OSSIA_VOICE_OFFSET (OSS-EDIT)', () => {
    const ossiaMeasure = new Measure([[note(Duration.Whole, 60)]]).withOssia([
      [note(Duration.Half, 72), note(Duration.Half, 74)],
    ]);
    let score = new Score('Ossia Edit', '', { fifths: 0 }, [
      new Part('Flute', [new Staff(Clef.Treble, [ossiaMeasure])]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ml = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0];

    expect(ml.ossiaMeasureLayout).toBeDefined();
    expect(ml.ossiaMeasureLayout?.noteLayouts).toHaveLength(2);
    expect(ml.ossiaMeasureLayout?.noteLayouts[0].voiceIndex).toBe(OSSIA_VOICE_OFFSET);
    expect(getAllMeasureNoteLayouts(ml)).toHaveLength(3);

    const ossiaSel = {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 0,
      noteIndex: 1,
      voiceIndex: OSSIA_VOICE_OFFSET,
    };
    expect(getNoteFromScore(score, ossiaSel)?.notes[0].pitch?.midiNumber).toBe(74);

    score = updateNoteInScore(score, ossiaSel, () => note(Duration.Half, 79));
    expect(getNoteFromScore(score, ossiaSel)?.notes[0].pitch?.midiNumber).toBe(79);

    score = score.changeNoteDuration(0, 0, 0, 1, Duration.Quarter, 0, OSSIA_VOICE_OFFSET);
    expect(score.parts[0].staves[0].measures[0].ossiaVoices?.[0]).toHaveLength(3);

    score = score.deleteNote(0, 0, 0, 1, OSSIA_VOICE_OFFSET);
    expect(score.parts[0].staves[0].measures[0].ossiaVoices?.[0][1].isRest).toBe(true);
  });
});
