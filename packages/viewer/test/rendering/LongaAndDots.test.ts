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
import { Clef, DURATION_VALUES, Duration, calculateDurationValue } from '../../models/types';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteSubmenus } from '../../src/config/paletteButtons';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { viewerTranslations } from '../../src/i18n/translations';

describe('Longa Duration & Triple/Quadruple Augmentation Dots (Behind Bars pp. 14, 16, 152)', () => {
  it('computes 16 quarter-beats for Duration.Longa and renders Longa note, rest, and 3–4 dots', () => {
    expect(DURATION_VALUES[Duration.Longa]).toBe(16);

    const longaNote = new Note(Duration.Longa, new Pitch(60), false, 0);
    expect(calculateDurationValue(longaNote.duration, longaNote.dotCount)).toBe(16);

    const longaRest = new Note(Duration.Longa, undefined, true, 0);
    expect(calculateDurationValue(longaRest.duration, longaRest.dotCount)).toBe(16);

    const tripleDottedQuarter = new Note(Duration.Quarter, new Pitch(67), false, 3);
    // 1 + 0.5 + 0.25 + 0.125 = 1.875
    expect(
      calculateDurationValue(tripleDottedQuarter.duration, tripleDottedQuarter.dotCount),
    ).toBeCloseTo(1.875, 5);

    const quadrupleDottedHalf = new Note(Duration.Half, new Pitch(64), false, 4);
    // 2 * (2 - 1/16) = 3.875
    expect(
      calculateDurationValue(quadrupleDottedHalf.duration, quadrupleDottedHalf.dotCount),
    ).toBeCloseTo(3.875, 5);

    const m1 = new Measure([[new NoteSet([longaNote])]]).withTimeSignature({
      beats: 4,
      beatType: 1,
    });
    const m2 = new Measure([[new NoteSet([longaRest])]]);
    const m3 = new Measure([
      [new NoteSet([tripleDottedQuarter]), new NoteSet([quadrupleDottedHalf])],
    ]).withTimeSignature({ beats: 4, beatType: 4 });

    const score = new Score(
      'Longa & Dots Test',
      'Composer',
      { fifths: 0 },
      [new Part('Organ', [new Staff(Clef.Treble, [m1, m2, m3])])],
      120,
    );

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const arcSpy = vi.fn();
    const fillRectSpy = vi.fn();
    const strokeSpy = vi.fn();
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
      fillRect: fillRectSpy,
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

    // 3 + 4 = 7 augmentation dots drawn via ctx.arc
    expect(arcSpy.mock.calls.length).toBeGreaterThanOrEqual(7);
    expect(fillRectSpy).toHaveBeenCalled();
    expect(strokeSpy).toHaveBeenCalled();
  });

  it('round-trips Longa and 3–4 augmentation dots through MusicXMLExporter and MusicXMLParser', () => {
    const dottedLonga = new Note(Duration.Longa, new Pitch(62), false, 3);
    const m1 = new Measure([[new NoteSet([dottedLonga])]]).withTimeSignature({
      beats: 4,
      beatType: 1,
    });
    const score = new Score(
      'Longa XML',
      'Composer',
      { fifths: 0 },
      [new Part('Cantus', [new Staff(Clef.Treble, [m1])])],
      120,
    );

    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<type>long</type>');
    expect((xml.match(/<dot\/>/g) || []).length).toBe(3);

    const parser = new MusicXMLParser();
    const parsed = Score.fromJSON(parser.parse(xml));
    const parsedNote = parsed.parts[0].staves[0].measures[0].voices[0][0].notes[0];
    expect(parsedNote.duration).toBe(Duration.Longa);
    expect(parsedNote.dotCount).toBe(3);
  });

  it('resolves longa, dot3, and dot4 in the Note Palette and dispatches their handlers', () => {
    const onDurationChange = vi.fn();
    const onDottedChange = vi.fn();

    const durationSection = paletteSubmenus.note.find((s) => s.id === 'durations');
    const noteToolsSection = paletteSubmenus.note.find((s) => s.id === 'noteTools');
    expect(durationSection?.items).toContain('longa');
    expect(noteToolsSection?.items).toContain('dot3');
    expect(noteToolsSection?.items).toContain('dot4');

    const props: Partial<NoteInputToolbarProps> = {
      selectedDuration: Duration.Longa,
      dotCount: 3,
      onDurationChange,
      onDottedChange,
    };

    const resolvedDurations = resolveSubmenuItems(
      durationSection?.items ?? [],
      props as unknown as NoteInputToolbarProps & Record<string, unknown>,
      { advancedPalette: true, t: viewerTranslations.en as unknown as Record<string, string> },
    );
    const longaItem = resolvedDurations.find((i) => i.id === 'longa');
    expect(longaItem).toBeDefined();
    expect(longaItem?.selected).toBe(true);

    const resolvedTools = resolveSubmenuItems(
      noteToolsSection?.items ?? [],
      props as unknown as NoteInputToolbarProps & Record<string, unknown>,
      { advancedPalette: true, t: viewerTranslations.en as unknown as Record<string, string> },
    );
    const dot3Item = resolvedTools.find((i) => i.id === 'dot3');
    const dot4Item = resolvedTools.find((i) => i.id === 'dot4');
    expect(dot3Item?.selected).toBe(true);
    expect(dot4Item?.selected).toBe(false);

    dot4Item?.action();
    expect(onDottedChange).toHaveBeenCalledWith(4);
  });
});
