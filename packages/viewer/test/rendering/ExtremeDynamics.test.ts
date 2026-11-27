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
import { Clef, Duration, Dynamic } from '../../models/types';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { dynamicToSmufl } from '../../rendering/glyphs/smufl';
import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteSubmenus } from '../../src/config/paletteButtons';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { viewerTranslations } from '../../src/i18n/translations';

describe('Extreme & Combined Dynamics in Palette (T5A-4, Behind Bars pp. 101–103)', () => {
  const newDynamicIds = ['pppppp', 'ppppp', 'fffff', 'ffffff', 'rf', 'pf', 'mfp', 'fzp', 'sfpp'];

  it('exposes all extreme and combined sudden-change dynamics in the Note Palette and resolves them', () => {
    const dynSection = paletteSubmenus.expression.find((s) => s.id === 'dynamics');
    expect(dynSection).toBeDefined();

    for (const id of newDynamicIds) {
      expect(dynSection?.items).toContain(id);
    }

    const onDynamicChange = vi.fn();
    const resolved = resolveSubmenuItems(
      dynSection?.items ?? [],
      {
        selectedDynamic: Dynamic.MFP,
        onDynamicChange,
      } as unknown as NoteInputToolbarProps & Record<string, unknown>,
      { advancedPalette: true, t: viewerTranslations.en as unknown as Record<string, string> },
    );

    const mfpItem = resolved.find((i) => i.id === 'mfp');
    expect(mfpItem?.selected).toBe(true);

    const ppppppItem = resolved.find((i) => i.id === 'pppppp');
    expect(ppppppItem?.selected).toBe(false);
    ppppppItem?.action();
    expect(onDynamicChange).toHaveBeenCalledWith('pppppp');
  });

  it('converts all extreme and combined dynamics to SMuFL dynamic letter ligatures, renders, and round-trips MusicXML', () => {
    for (const id of newDynamicIds) {
      const smufl = dynamicToSmufl(id);
      expect(smufl).toBeDefined();
      expect(smufl?.length).toBe(id.length);
    }

    const notes = [
      new Note(Duration.Quarter, new Pitch(60)).withDynamic(Dynamic.PPPPPP),
      new Note(Duration.Quarter, new Pitch(62)).withDynamic(Dynamic.FFFFFF),
      new Note(Duration.Quarter, new Pitch(64)).withDynamic(Dynamic.MFP),
      new Note(Duration.Quarter, new Pitch(65)).withDynamic(Dynamic.PF),
    ];
    const m1 = new Measure([notes.map((n) => new NoteSet([n]))]);
    const score = new Score(
      'Extreme Dynamics Score',
      'Composer',
      { fifths: 0 },
      [new Part('Violin', [new Staff(Clef.Treble, [m1])])],
      120,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const fillTextSpy = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      rect: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      clearRect: vi.fn(),
      fillText: fillTextSpy,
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
    expect(fillTextSpy).toHaveBeenCalled();

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<pppppp/>');
    expect(xml).toContain('<ffffff/>');
    expect(xml).toContain('<mfp/>');
    expect(xml).toContain('<pf/>');

    const parser = new MusicXMLParser();
    const parsed = Score.fromJSON(parser.parse(xml));
    const parsedVoice = parsed.parts[0].staves[0].measures[0].voices[0];
    expect(parsedVoice[0].notes[0].dynamic).toBe(Dynamic.PPPPPP);
    expect(parsedVoice[1].notes[0].dynamic).toBe(Dynamic.FFFFFF);
    expect(parsedVoice[2].notes[0].dynamic).toBe(Dynamic.MFP);
    expect(parsedVoice[3].notes[0].dynamic).toBe(Dynamic.PF);
  });
});
