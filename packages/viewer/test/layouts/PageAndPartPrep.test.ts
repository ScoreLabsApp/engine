import { PRESET_INSTRUMENTS } from '@scorelabs/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { resolveViewLayoutConfig } from '../../layouts/ViewLayout';
import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '../../models';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { getPaletteItemConfig } from '../../src/components/Toolbar/PaletteConfig';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteSubmenus } from '../../src/config/paletteButtons';
import { ScoreToPDF } from '../../src/exporters/ScoreToPDF';
import { PdfService } from '../../src/services/PdfService';

function createTwoPartScore(measureCount: number, fluteRestingRange?: [number, number]): Score {
  const fluteMeasures: Measure[] = [];
  const violinMeasures: Measure[] = [];

  for (let i = 0; i < measureCount; i++) {
    const isFluteRest =
      fluteRestingRange !== undefined && i >= fluteRestingRange[0] && i <= fluteRestingRange[1];

    if (isFluteRest) {
      fluteMeasures.push(new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]));
    } else {
      fluteMeasures.push(
        new Measure([
          [
            new NoteSet([new Note(Duration.Quarter, new Pitch(72, 0, 0, 5))]),
            new NoteSet([new Note(Duration.Quarter, new Pitch(74, 1, 0, 5))]),
            new NoteSet([new Note(Duration.Quarter, new Pitch(76, 2, 0, 5))]),
            new NoteSet([new Note(Duration.Quarter, new Pitch(77, 3, 0, 5))]),
          ],
        ]),
      );
    }

    violinMeasures.push(
      new Measure([
        [
          new NoteSet([new Note(Duration.Quarter, new Pitch(67, 4, 0, 4))]),
          new NoteSet([new Note(Duration.Quarter, new Pitch(69, 5, 0, 4))]),
          new NoteSet([new Note(Duration.Quarter, new Pitch(71, 6, 0, 4))]),
          new NoteSet([new Note(Duration.Quarter, new Pitch(72, 0, 0, 5))]),
        ],
      ]),
    );
  }

  const flute = new Part(
    'Flute',
    [new Staff(Clef.Treble, fluteMeasures)],
    'Fl.',
    PRESET_INSTRUMENTS.flute,
    'flute-part',
  );
  const violin = new Part(
    'Violin I',
    [new Staff(Clef.Treble, violinMeasures)],
    'Vln. I',
    PRESET_INSTRUMENTS.violin,
    'vln-1',
  );

  return new Score('Symphony in C', 'L. van Beethoven', { fifths: 0 }, [flute, violin]);
}

describe('Page & Part Preparation (PRT-LINK, TRN-1, PRT-HDR, BRK-BADGE)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('automatically enables multi-measure rest consolidation and smart page turns for extracted part views without mutating full score', () => {
    const score = createTwoPartScore(8, [1, 4]);

    const fullScoreConfig = resolveViewLayoutConfig(score, DEFAULT_LAYOUT_CONFIG, 'score');
    expect(fullScoreConfig.groupMultiMeasureRests).toBeFalsy();
    expect(fullScoreConfig.optimizePageTurns).toBeFalsy();

    const fluteViewConfig = resolveViewLayoutConfig(score, DEFAULT_LAYOUT_CONFIG, 'flute-part');
    expect(fluteViewConfig.groupMultiMeasureRests).toBe(true);
    expect(fluteViewConfig.optimizePageTurns).toBe(true);

    // Full score layout keeps bars 1..4 expanded because Violin I is playing
    const fullLayout = calculateScoreLayout(score, fullScoreConfig);
    const fullSystemMeasures = fullLayout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts;
    expect(fullSystemMeasures.some((ml) => ml.measure.multiMeasureRestCount === 4)).toBe(false);

    // Flute part layout condenses bars 1..4 into a 4-bar multi-measure rest
    const fluteLayout = calculateScoreLayout(score, fluteViewConfig, [0]);
    const fluteMeasures = fluteLayout.pages.flatMap((p) =>
      p.systemLayouts.flatMap((s) => s.staffLayouts[0].measureLayouts),
    );
    expect(fluteMeasures.some((ml) => ml.measure.multiMeasureRestCount === 4)).toBe(true);
  });

  it('applies part-specific system and page break overrides only to that extracted part', () => {
    let score = createTwoPartScore(8);
    // Add a part-specific system break after bar 0 (index 0) on Flute only
    score = score.withPartLayoutOverride(0, 0, { systemBreak: true });

    // Full score should NOT break after bar 0 (fits 2 measures on first system)
    const fullLayout = calculateScoreLayout(score, {
      ...DEFAULT_LAYOUT_CONFIG,
      measuresPerLine: 4,
    });
    expect(fullLayout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts.length).toBe(2);

    // Flute part layout SHOULD break after bar 0 (1 measure in first system)
    const fluteLayout = calculateScoreLayout(
      score,
      {
        ...DEFAULT_LAYOUT_CONFIG,
        measuresPerLine: 4,
      },
      [0],
    );
    expect(fluteLayout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts.length).toBe(1);
    expect(
      fluteLayout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0].metadata?.systemBreak,
    ).toBe(true);

    // Violin part layout should remain unaffected (more than 1 measure in first system)
    const violinLayout = calculateScoreLayout(
      score,
      {
        ...DEFAULT_LAYOUT_CONFIG,
        measuresPerLine: 4,
      },
      [1],
    );
    expect(
      violinLayout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts.length,
    ).toBeGreaterThan(1);
  });

  it('optimizes page turns to break at a safe rest system and marks Volti Subito (V.S.) when no safe turn exists', () => {
    // 16 measures, 2 measures per system => 8 systems.
    // Constrain pageHeight so ~3 systems fit per page.
    // Put a rest at the end of bar 3 (end of system 2, index 3), while system 3 (bars 4-5) has continuous notes.
    const scoreWithRest = createTwoPartScore(16, [3, 3]);
    const tightPageConfig = {
      ...DEFAULT_LAYOUT_CONFIG,
      measuresPerLine: 2,
      pageHeight: 520,
      optimizePageTurns: true,
    };

    const optimizedLayout = calculateScoreLayout(scoreWithRest, tightPageConfig, [0]);
    expect(optimizedLayout.pages.length).toBeGreaterThanOrEqual(2);
    // Page 1 should break at system ending on bar 3 (safe turn), so voltiSubito is not needed on Page 1
    const page1Systems = optimizedLayout.pages[0].systemLayouts;
    const lastSysPage1 = page1Systems[page1Systems.length - 1];
    const lastBarPage1 =
      lastSysPage1.staffLayouts[0].measureLayouts[
        lastSysPage1.staffLayouts[0].measureLayouts.length - 1
      ].measureIndex;
    expect(lastBarPage1).toBe(3);
    expect(optimizedLayout.pages[0].voltiSubito).toBeUndefined();

    // Now test a score with NO rests anywhere across a page boundary => sets voltiSubito = true
    const nonStopScore = createTwoPartScore(16);
    const nonStopLayout = calculateScoreLayout(nonStopScore, tightPageConfig, [0]);
    expect(nonStopLayout.pages.length).toBeGreaterThanOrEqual(2);
    expect(nonStopLayout.pages[0].voltiSubito).toBe(true);
  });

  it('sets and renders engraved partHeaderName box on Page 1, running header on Page 2+, and V.S. indicator', () => {
    const nonStopScore = createTwoPartScore(16);
    const config = {
      ...DEFAULT_LAYOUT_CONFIG,
      measuresPerLine: 2,
      pageHeight: 520,
      optimizePageTurns: true,
    };
    const partLayout = calculateScoreLayout(nonStopScore, config, [0]);

    expect(partLayout.pages[0].partHeaderName).toBe('Flute');
    expect(partLayout.pages[1].partHeaderName).toBe('Flute');
    expect(partLayout.pages[0].voltiSubito).toBe(true);

    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d')!;
    const fillTextSpy = vi.spyOn(ctx, 'fillText');
    const strokeRectSpy = vi.spyOn(ctx, 'strokeRect');

    const renderer = new ScoreRenderer(ctx, config);
    renderer.render(nonStopScore, partLayout, 0);

    const page1Texts = fillTextSpy.mock.calls.map((c) => String(c[0]));
    expect(page1Texts).toContain('Flute');
    expect(page1Texts).toContain('V.S.');
    expect(strokeRectSpy).toHaveBeenCalled();

    const [, boxY, , boxH] = strokeRectSpy.mock.calls[0];
    const titleCall = fillTextSpy.mock.calls.find((c) => String(c[0]) === nonStopScore.title);
    expect(titleCall).toBeDefined();
    const titleBaselineY = Number(titleCall![2]);
    const resolvedTitleFontSize = (config.titleStyle.fontSize / 12) * config.staffLineSpacing;
    const titleTopY = titleBaselineY - resolvedTitleFontSize * 0.85;
    expect(boxY + boxH).toBeLessThan(titleTopY);

    fillTextSpy.mockClear();
    renderer.render(nonStopScore, partLayout, 1);
    const page2Texts = fillTextSpy.mock.calls.map((c) => String(c[0]));
    expect(page2Texts).toContain('2 — Flute');
  });

  it('exposes the smartPageTurns button in the Engrave palette under Layout > Breaks', () => {
    const cfg = getPaletteItemConfig('smartPageTurns');
    expect(cfg).toBeDefined();
    expect(cfg?.actionKey).toBe('onSmartPageTurnsToggle');
    expect(cfg?.toggleKey).toBe('hasSmartPageTurns');

    // Breaks moved from the Create tab's Measures palette to Engrave Mode's Layout palette.
    const breaksSubmenu = paletteSubmenus.engraveLayout.find((s) => s.id === 'breaks');
    expect(breaksSubmenu?.items).toContain('smartPageTurns');

    const onSmartPageTurnsToggle = vi.fn();
    const resolvedItems = resolveSubmenuItems(
      ['smartPageTurns'],
      {
        hasSmartPageTurns: true,
        onSmartPageTurnsToggle,
      } as unknown as Parameters<typeof resolveSubmenuItems>[1],
      {
        advancedPalette: true,
        t: { smartPageTurnsTooltip: 'Smart page turns & Volti Subito (V.S.)' },
      },
    );

    expect(resolvedItems).toHaveLength(1);
    const resolved = resolvedItems[0];
    expect(resolved.selected).toBe(true);
    expect(resolved.title).toBe('Smart page turns & Volti Subito (V.S.)');
    resolved.action();
    expect(onSmartPageTurnsToggle).toHaveBeenCalledWith(false);
  });

  it('exports selected score views and parts with copy counts in combined or separate PDF mode', async () => {
    const score = createTwoPartScore(8, [1, 4]);
    const exportPartsSpy = vi
      .spyOn(ScoreToPDF, 'exportParts')
      .mockResolvedValue(new Blob(['pdf'], { type: 'application/pdf' }));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    // 1. Combined mode: 1 copy of Full Score + 2 copies of Flute + 3 copies of Violin I = 6 sections
    await PdfService.exportSelection(score, DEFAULT_LAYOUT_CONFIG, 'premium', {
      items: [
        { viewId: 'score', copies: 1 },
        { viewId: 'flute-part', copies: 2 },
        { viewId: 'vln-1', copies: 3 },
      ],
      outputMode: 'combined',
      groupMultiMeasureRests: true,
      optimizePageTurns: true,
    });

    expect(exportPartsSpy).toHaveBeenCalledTimes(1);
    const passedSections = exportPartsSpy.mock.calls[0][1];
    expect(passedSections).toHaveLength(6);
    expect(passedSections[0].partIndex).toBeUndefined();
    expect(passedSections[1].partIndex).toBe(0);
    expect(passedSections[2].partIndex).toBe(0);
    expect(passedSections[3].partIndex).toBe(1);

    // 2. Separate mode: 2 items => 2 separate PDF exports
    exportPartsSpy.mockClear();
    await PdfService.exportSelection(score, DEFAULT_LAYOUT_CONFIG, 'premium', {
      items: [
        { viewId: 'flute-part', copies: 1 },
        { viewId: 'vln-1', copies: 2 },
      ],
      outputMode: 'separate',
    });

    expect(exportPartsSpy).toHaveBeenCalledTimes(2);
    expect(exportPartsSpy.mock.calls[0][1]).toHaveLength(1);
    expect(exportPartsSpy.mock.calls[1][1]).toHaveLength(2);
  });
});
