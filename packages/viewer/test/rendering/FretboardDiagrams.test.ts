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
import { Clef, Duration, defaultFretboardDiagramForChord } from '../../models/types';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { viewerTranslations } from '../../src/i18n/translations';

describe('Interactive Fretboard Chord Diagrams (T5A-2, Behind Bars p. 360)', () => {
  it('exposes fretboardGrid toggle button in the Note Palette under text -> textCore', () => {
    const textCore = paletteSubmenus.text.find((s) => s.id === 'textCore');
    expect(textCore?.items).toContain('fretboardGrid');

    const btn = paletteButtons.text.find((b) => b.id === 'fretboardGrid');
    expect(btn).toBeDefined();
    expect(btn?.actionKey).toBe('onFretboardDiagramToggle');
    expect(btn?.isToggle).toBe(true);
    expect(btn?.toggleKey).toBe('hasFretboardDiagram');
  });

  it('resolves palette state and dispatches onFretboardDiagramToggle via paletteResolver', () => {
    const onFretboardDiagramToggle = vi.fn();
    const textCore = paletteSubmenus.text.find((s) => s.id === 'textCore');
    const items = resolveSubmenuItems(
      textCore?.items ?? [],
      {
        hasFretboardDiagram: false,
        onFretboardDiagramToggle,
      } as unknown as NoteInputToolbarProps & Record<string, unknown>,
      { advancedPalette: true, t: viewerTranslations.en as unknown as Record<string, string> },
    );

    const gridItem = items.find((i) => i.id === 'fretboardGrid');
    expect(gridItem?.selected).toBe(false);
    gridItem?.action();
    expect(onFretboardDiagramToggle).toHaveBeenCalledWith(true);
  });

  it('provides accurate 6-string guitar chord voicings and renders + round-trips through MusicXML', () => {
    const cDiag = defaultFretboardDiagramForChord('C');
    expect(cDiag.strings).toBe(6);
    expect(cDiag.mutedStrings).toEqual([6]);
    expect(cDiag.openStrings).toEqual([3, 1]);
    expect(cDiag.dots).toEqual([
      { string: 5, fret: 3 },
      { string: 4, fret: 2 },
      { string: 2, fret: 1 },
    ]);

    const fDiag = defaultFretboardDiagramForChord('F');
    expect(fDiag.barres).toEqual([{ fret: 1, startString: 6, endString: 1 }]);

    const note = new Note(Duration.Whole, new Pitch(60)).withChord('C').withFretboardDiagram(cDiag);
    const measure = new Measure([[new NoteSet([note])]]);
    const score = new Score(
      'Fretboard Diagram Test',
      'Composer',
      { fifths: 0 },
      [new Part('Guitar', [new Staff(Clef.Treble, [measure])])],
      120,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const strokeSpy = vi.fn();
    const arcSpy = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arc: arcSpy,
      ellipse: vi.fn(),
      rect: vi.fn(),
      closePath: vi.fn(),
      stroke: strokeSpy,
      fill: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      clearRect: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
      measureText: vi.fn(() => ({
        width: 12,
        actualBoundingBoxAscent: 8,
        actualBoundingBoxDescent: 2,
      })),
      setLineDash: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      rotate: vi.fn(),
      clip: vi.fn(),
      canvas: { width: 1200, height: 1600 },
    } as unknown as CanvasRenderingContext2D;

    const renderer = new ScoreRenderer(mockCtx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);
    expect(strokeSpy).toHaveBeenCalled();
    expect(arcSpy).toHaveBeenCalled();

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<frame>');
    expect(xml).toContain('<frame-strings>6</frame-strings>');
    expect(xml).toContain('<frame-note><string>5</string><fret>3</fret></frame-note>');

    const parser = new MusicXMLParser();
    const parsed = Score.fromJSON(parser.parse(xml));
    const parsedDiag = parsed.parts[0].staves[0].measures[0].voices[0][0].fretboardDiagram;
    expect(parsedDiag?.strings).toBe(6);
    expect(parsedDiag?.mutedStrings).toEqual([6]);
    expect(parsedDiag?.openStrings).toEqual([3, 1]);
    expect(parsedDiag?.dots).toEqual([
      { string: 5, fret: 3 },
      { string: 4, fret: 2 },
      { string: 2, fret: 1 },
    ]);
  });
});
