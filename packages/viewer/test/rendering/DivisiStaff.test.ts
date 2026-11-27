import {
  Clef,
  DIVISI_VOICE_OFFSET,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Staff,
} from '@scorelabs/core';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { buildPerformance } from '../../audio/performance/buildPerformance';
import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { getAllMeasureNoteLayouts } from '../../layouts/MeasureLayout';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { useScoreSearch } from '../../src/hooks/useScoreSearch';
import { removeRange } from '../../src/utils/editingCommands';
import { extendSelection } from '../../src/utils/extendSelection';
import { cursorAfterHistoryStep } from '../../src/utils/historyCursor';
import { chordEntryTarget, letterEntryReference } from '../../src/utils/letterEntry';
import { enterNote, nextEntrySlot } from '../../src/utils/noteEntry';
import {
  getNoteFromScore,
  selectionAtOnsetAfterEdit,
  updateNoteInScore,
} from '../../src/utils/scoreUtils';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
global.DOMParser = dom.window.DOMParser as unknown as typeof DOMParser;
global.Element = dom.window.Element as unknown as typeof Element;
global.Document = dom.window.Document as unknown as typeof Document;
global.Node = dom.window.Node as unknown as typeof Node;

const note = (d: Duration, midi: number) => new NoteSet([new Note(d, new Pitch(midi))]);

describe('Divisi Staves (DIV-1)', () => {
  it('exposes the divisi toggle button in the Note Palette under Measures', () => {
    const divisiBtn = paletteButtons.measures.find((b) => b.id === 'divisi');
    expect(divisiBtn).toBeDefined();
    expect(divisiBtn?.actionKey).toBe('onDivisiToggle');
    expect(divisiBtn?.toggleKey).toBe('hasDivisi');

    const measureSection = paletteSubmenus.measures.find((s) => s.id === 'measure');
    expect(measureSection?.items).toContain('divisi');
  });

  it('reserves vertical legroom below a staff when a measure carries divisiVoices', () => {
    const plainMeasure = new Measure([[note(Duration.Whole, 67)]]);
    const divisiMeasure = plainMeasure.withDivisi([[note(Duration.Whole, 60)]]);

    const plainScore = new Score('Plain', '', { fifths: 0 }, [
      new Part('Violins I', [new Staff(Clef.Treble, [plainMeasure])]),
    ]);
    const divisiScore = new Score('Divisi', '', { fifths: 0 }, [
      new Part('Violins I', [new Staff(Clef.Treble, [divisiMeasure])]),
    ]);

    const plainLayout = calculateScoreLayout(plainScore, DEFAULT_LAYOUT_CONFIG);
    const divisiLayout = calculateScoreLayout(divisiScore, DEFAULT_LAYOUT_CONFIG);

    const plainLegroom = plainLayout.pages[0].systemLayouts[0].legroom ?? 0;
    const divisiLegroom = divisiLayout.pages[0].systemLayouts[0].legroom ?? 0;

    expect(divisiLegroom).toBeGreaterThan(plainLegroom);
  });

  it('renders the companion divisi staff, sub-bracket, and "div." / "unis." markings on canvas', () => {
    const divisiBar = new Measure([[note(Duration.Whole, 67)]]).withDivisi([
      [note(Duration.Half, 60), note(Duration.Half, 62)],
    ]);
    const unisonoBar = new Measure([[note(Duration.Whole, 67)]]);

    const score = new Score('Divisi Render', '', { fifths: 0 }, [
      new Part('Violins I', [new Staff(Clef.Treble, [divisiBar, unisonoBar])]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

    const fillTextSpy = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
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
      fillText: fillTextSpy,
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

    expect(fillTextSpy).toHaveBeenCalledWith('div.', expect.any(Number), expect.any(Number));
    expect(fillTextSpy).toHaveBeenCalledWith('unis.', expect.any(Number), expect.any(Number));
  });

  it('round-trips divisiVoices and "div." / "unis." directions through MusicXML export and import', () => {
    const divisiBar = new Measure([[note(Duration.Whole, 67)]]).withDivisi([
      [note(Duration.Half, 60), note(Duration.Half, 64)],
    ]);
    const unisonoBar = new Measure([[note(Duration.Whole, 67)]]);
    const score = new Score('Divisi XML', '', { fifths: 0 }, [
      new Part('Cellos', [new Staff(Clef.Bass, [divisiBar, unisonoBar])]),
    ]);

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('div.');
    expect(xml).toContain('unis.');
    expect(xml).toContain('divisi:');

    const parser = new MusicXMLParser();
    const parsed = Score.fromJSON(parser.parse(xml));
    const importedDivisi = parsed.parts[0].staves[0].measures[0].divisiVoices;
    expect(importedDivisi).toBeDefined();
    expect(importedDivisi?.[0]).toHaveLength(2);
    expect(importedDivisi?.[0][0].notes[0].pitch?.midiNumber).toBe(60);
    expect(importedDivisi?.[0][1].notes[0].pitch?.midiNumber).toBe(64);
    expect(parsed.parts[0].staves[0].measures[1].divisiVoices).toBeUndefined();
  });

  it('exposes interactive divisiMeasureLayout and supports editing divisi notes via DIVISI_VOICE_OFFSET (DIV-EDIT)', () => {
    const divisiBar = new Measure([[note(Duration.Whole, 67)]]).withDivisi([
      [note(Duration.Half, 60), note(Duration.Half, 64)],
    ]);
    let score = new Score('Divisi Edit', '', { fifths: 0 }, [
      new Part('Cellos', [new Staff(Clef.Bass, [divisiBar])]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ml = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0];

    expect(ml.divisiMeasureLayout).toBeDefined();
    expect(ml.divisiMeasureLayout?.noteLayouts).toHaveLength(2);
    expect(ml.divisiMeasureLayout?.noteLayouts[0].voiceIndex).toBe(DIVISI_VOICE_OFFSET);
    expect(getAllMeasureNoteLayouts(ml)).toHaveLength(3);

    const divisiSel = {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 0,
      noteIndex: 0,
      voiceIndex: DIVISI_VOICE_OFFSET,
    };
    expect(getNoteFromScore(score, divisiSel)?.notes[0].pitch?.midiNumber).toBe(60);

    score = updateNoteInScore(score, divisiSel, () => note(Duration.Half, 55));
    expect(getNoteFromScore(score, divisiSel)?.notes[0].pitch?.midiNumber).toBe(55);

    score = score.changeNoteDuration(0, 0, 0, 0, Duration.Quarter, 0, DIVISI_VOICE_OFFSET);
    expect(score.parts[0].staves[0].measures[0].divisiVoices?.[0]).toHaveLength(3);

    score = score.deleteNote(0, 0, 0, 0, DIVISI_VOICE_OFFSET);
    expect(score.parts[0].staves[0].measures[0].divisiVoices?.[0][0].isRest).toBe(true);
  });

  it('schedules both main voices and companion divisiVoices simultaneously in buildPerformance (DIV-PLAY)', () => {
    const divisiBar = new Measure([[note(Duration.Whole, 67)]]).withDivisi([
      [note(Duration.Half, 60), note(Duration.Half, 64)],
    ]);
    const score = new Score('Divisi Play', '', { fifths: 0 }, [
      new Part('Violins I', [new Staff(Clef.Treble, [divisiBar])]),
    ]);

    const perf = buildPerformance(score);
    const midis = perf.notes.map((n) => n.soundingMidi).sort((a, b) => a - b);
    expect(midis).toEqual([60, 64, 67]);
  });

  it('supports note entry, rest splitting, hit-testing, and editing utilities on divisi staves', () => {
    const wholeRest = new NoteSet([new Note(Duration.Whole, undefined, true)]);
    const divisiBar0 = new Measure([[wholeRest]]).withDivisi([[wholeRest]]);
    const divisiBar1 = new Measure([
      [
        note(Duration.Quarter, 64),
        note(Duration.Quarter, 60),
        note(Duration.Quarter, 57),
        note(Duration.Quarter, 60),
      ],
    ]).withDivisi([
      [
        note(Duration.Quarter, 64),
        note(Duration.Quarter, 60),
        note(Duration.Quarter, 57),
        note(Duration.Quarter, 60),
      ],
    ]);

    const score = new Score('Divisi Entry', '', { fifths: 0 }, [
      new Part('Viola', [new Staff(Clef.Alto, [divisiBar0, divisiBar1])]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const staffLayout = layout.pages[0].systemLayouts[0].staffLayouts[0];
    const m0Layout = staffLayout.measureLayouts[0];
    const m1Layout = staffLayout.measureLayouts[1];

    const search = useScoreSearch({
      score,
      layout,
      currentPage: 0,
      layoutConfig: DEFAULT_LAYOUT_CONFIG,
    });

    // 1. Hit-testing distinguishes main staff (voiceOffset 0) vs divisi staff (voiceOffset 200)
    const ls = staffLayout.staffLineSpacing;
    const midX = m0Layout.x + m0Layout.width / 2;
    const mainHit = search.findStaffHit(midX, staffLayout.y);
    const divisiHit = search.findStaffHit(midX, staffLayout.y + ls * 7.5);
    expect(mainHit?.voiceOffset).toBe(0);
    expect(divisiHit?.voiceOffset).toBe(DIVISI_VOICE_OFFSET);

    // 2. Direct note hit on divisi staff returns DIVISI_VOICE_OFFSET
    const divisiNote0Layout = m1Layout.divisiMeasureLayout!.noteLayouts[0];
    const foundDivisiNote = search.findNoteAt(divisiNote0Layout.x, divisiNote0Layout.y);
    expect(foundDivisiNote).toMatchObject({
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 1,
      noteIndex: 0,
      voiceIndex: DIVISI_VOICE_OFFSET,
    });

    // 3. Entering a quarter note onto a whole rest in divisiVoices splits the rest and advances cursor
    const restSel = {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 0,
      noteIndex: 0,
      voiceIndex: DIVISI_VOICE_OFFSET,
    };
    const pitched = wholeRest.withPitch(new Pitch(60));
    const entered = enterNote(score, restSel, pitched, Duration.Quarter, 0);

    const updatedM0 = entered.score.parts[0].staves[0].measures[0];
    // Main voice remains untouched (single whole rest)
    expect(updatedM0.voices[0]).toHaveLength(1);
    expect(updatedM0.voices[0][0].isRest).toBe(true);
    // Divisi voice now has the quarter note followed by rests filling the bar
    expect(updatedM0.divisiVoices?.[0][0].isRest).toBe(false);
    expect(updatedM0.divisiVoices?.[0][0].notes[0].pitch?.midiNumber).toBe(60);
    expect(updatedM0.divisiVoices?.[0].length).toBeGreaterThan(1);
    expect(entered.cursor).toEqual({
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 0,
      noteIndex: 1,
      voiceIndex: DIVISI_VOICE_OFFSET,
      pitchIndex: undefined,
    });

    // 4. Letter entry reference and chord entry target work on divisi voices
    expect(letterEntryReference(entered.score, entered.cursor).midiNumber).toBe(60);
    expect(chordEntryTarget(entered.score, entered.cursor)).toEqual({
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 0,
      noteIndex: 0,
      voiceIndex: DIVISI_VOICE_OFFSET,
      pitchIndex: undefined,
    });

    // 5. Duration halving/doubling, range extension, deletion, and undo cursor work on divisi voices
    const halved = entered.score.decreaseSelectionNoteDurations([entered.entered]);
    expect(halved.parts[0].staves[0].measures[0].divisiVoices?.[0][0].duration).toBe(
      Duration.Eighth,
    );

    const doubled = halved.increaseSelectionNoteDurations([entered.entered]);
    expect(doubled.parts[0].staves[0].measures[0].divisiVoices?.[0][0].duration).toBe(
      Duration.Quarter,
    );

    const ext = extendSelection(
      score,
      [
        {
          partIndex: 0,
          staffIndex: 0,
          measureIndex: 1,
          noteIndex: 0,
          voiceIndex: DIVISI_VOICE_OFFSET,
        },
      ],
      null,
      true,
    );
    expect(ext?.selection).toHaveLength(2);
    expect(ext?.selection[1].voiceIndex).toBe(DIVISI_VOICE_OFFSET);

    const nextSlot = nextEntrySlot(score, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 0,
      noteIndex: 0,
      voiceIndex: DIVISI_VOICE_OFFSET,
    });
    expect(nextSlot.sel).toEqual({
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 1,
      noteIndex: 0,
      voiceIndex: DIVISI_VOICE_OFFSET,
      pitchIndex: undefined,
    });

    const deleted = entered.score.deleteNote(0, 0, 0, 0, DIVISI_VOICE_OFFSET);
    const afterDelCursor = selectionAtOnsetAfterEdit(entered.score, deleted, entered.entered);
    expect(afterDelCursor?.voiceIndex).toBe(DIVISI_VOICE_OFFSET);

    const histCursor = cursorAfterHistoryStep(score, entered.score, [restSel]);
    expect(histCursor[0]?.voiceIndex).toBe(DIVISI_VOICE_OFFSET);

    const removed = removeRange(entered.score, [entered.entered]);
    expect(removed.cursor?.voiceIndex).toBe(DIVISI_VOICE_OFFSET);
  });
});
