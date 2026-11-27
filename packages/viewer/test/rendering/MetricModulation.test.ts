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
import { Clef, Duration } from '../../models/types';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';
import { MusicXMLExporter } from '../../src/exporters/MusicXMLExporter';
import { viewerTranslations } from '../../src/i18n/translations';

describe('Metric Modulation (T5A-1, Behind Bars pp. 184–188)', () => {
  it('exposes metric modulation buttons in the Note Palette under measures -> generic', () => {
    const genericSection = paletteSubmenus.measures.find((s) => s.id === 'generic');
    expect(genericSection).toBeDefined();
    expect(genericSection?.items).toContain('metricModQuarterToDottedQuarter');
    expect(genericSection?.items).toContain('metricModDottedQuarterToQuarter');
    expect(genericSection?.items).toContain('metricModEighthToEighth');
    expect(genericSection?.items).toContain('metricModHalfToQuarter');

    const qToQd = paletteButtons.measures.find((b) => b.id === 'metricModQuarterToDottedQuarter');
    expect(qToQd).toBeDefined();
    expect(qToQd?.actionKey).toBe('onMetricModulationChange');
    expect(qToQd?.actionValue).toBe('q=qd');
    expect(qToQd?.label).toBe('♩ = ♩.');
  });

  it('resolves palette state and dispatches onMetricModulationChange via paletteResolver', () => {
    const onMetricModulationChange = vi.fn();
    const genericSection = paletteSubmenus.measures.find((s) => s.id === 'generic');
    const items = resolveSubmenuItems(
      genericSection?.items ?? [],
      {
        activeMetricModulation: 'q=qd',
        onMetricModulationChange,
      } as unknown as NoteInputToolbarProps & Record<string, unknown>,
      { advancedPalette: true, t: viewerTranslations.en as unknown as Record<string, string> },
    );

    const qToQdItem = items.find((i) => i.id === 'metricModQuarterToDottedQuarter');
    const qdToQItem = items.find((i) => i.id === 'metricModDottedQuarterToQuarter');
    expect(qToQdItem?.selected).toBe(true);
    expect(qdToQItem?.selected).toBe(false);

    qdToQItem?.action();
    expect(onMetricModulationChange).toHaveBeenCalledWith('qd=q');
  });

  it('renders metric modulation (♩ = ♩.) on a score measure and round-trips through MusicXML', () => {
    const m1 = new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(60))])]]);
    const m2 = new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(62))])]]);

    let score = new Score(
      'Metric Modulation Test',
      'Composer',
      { fifths: 0 },
      [new Part('Piano', [new Staff(Clef.Treble, [m1, m2])])],
      120,
    );

    score = score.withMeasureMetadata(1, {
      tempo: {
        bpm: 80,
        duration: Duration.Quarter,
        dotCount: 1,
        text: 'L’istesso tempo',
        metricModulation: {
          fromDuration: Duration.Quarter,
          toDuration: Duration.Quarter,
          toDots: 1,
        },
      },
    });

    expect(score.measureMetadata[1]?.tempo?.metricModulation).toEqual({
      fromDuration: Duration.Quarter,
      toDuration: Duration.Quarter,
      toDots: 1,
    });

    // Render score with metric modulation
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

    const renderedStrings = fillTextSpy.mock.calls.map((c) => String(c[0]));
    expect(renderedStrings.some((s) => s.includes('='))).toBe(true);

    // MusicXML round-trip
    const xml = MusicXMLExporter.export(score);
    expect(xml).toContain('<beat-unit>quarter</beat-unit>');
    expect(xml).toContain('<beat-unit-dot/>');

    const parser = new MusicXMLParser();
    const parsed = Score.fromJSON(parser.parse(xml));
    expect(parsed.measureMetadata[1]?.tempo?.metricModulation).toEqual({
      fromDuration: Duration.Quarter,
      toDuration: Duration.Quarter,
      toDots: 1,
    });
  });
});
