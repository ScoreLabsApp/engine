import { Clef, Duration, Measure, Note, NoteSet, Pitch, StemDirection } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig } from '../../layouts/LayoutConfig';
import { calculateMeasureLayout } from '../../layouts/MeasureLayout';
import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteSubmenus } from '../../src/config/paletteButtons';
import { viewerTranslations } from '../../src/i18n/translations';

describe('T5B-1: 4 Independent Voices per Staff (Behind Bars Ch. 3, pp. 49-61)', () => {
  const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);
  const currentTimeSig = { beats: 4, beatType: 4 };

  it('assigns StemDirection.Up to Voices 1 & 3 and StemDirection.Down to Voices 2 & 4', () => {
    const voice0 = [new NoteSet([new Note(Duration.Quarter, new Pitch(76))])]; // E5
    const voice1 = [new NoteSet([new Note(Duration.Quarter, new Pitch(64))])]; // E4
    const voice2 = [new NoteSet([new Note(Duration.Quarter, new Pitch(72))])]; // C5
    const voice3 = [new NoteSet([new Note(Duration.Quarter, new Pitch(60))])]; // C4
    const measure = new Measure([voice0, voice1, voice2, voice3]);

    const layout = calculateMeasureLayout(
      measure,
      0,
      1,
      0,
      200,
      100,
      Clef.Treble,
      currentTimeSig,
      config,
    );

    const nl0 = layout.noteLayouts.find((nl) => nl.voiceIndex === 0)!;
    const nl1 = layout.noteLayouts.find((nl) => nl.voiceIndex === 1)!;
    const nl2 = layout.noteLayouts.find((nl) => nl.voiceIndex === 2)!;
    const nl3 = layout.noteLayouts.find((nl) => nl.voiceIndex === 3)!;

    expect(nl0.stemDirection).toBe(StemDirection.Up);
    expect(nl1.stemDirection).toBe(StemDirection.Down);
    expect(nl2.stemDirection).toBe(StemDirection.Up);
    expect(nl3.stemDirection).toBe(StemDirection.Down);

    // Same-stem-direction overlapping stems (Voice 0 at E5 and Voice 2 at C5 both stem up)
    // must be horizontally offset so their stems do not collide (Behind Bars p. 58).
    expect(Math.abs(nl2.x - nl0.x)).toBeCloseTo(config.staffLineSpacing * 1.25, 2);
  });

  it('displaces rests vertically across all 4 voices so inner and outer voices remain clear', () => {
    const voice0 = [new NoteSet([new Note(Duration.Half, undefined, true)])];
    const voice1 = [new NoteSet([new Note(Duration.Quarter, undefined, true)])];
    const voice2 = [new NoteSet([new Note(Duration.Eighth, undefined, true)])];
    const voice3 = [new NoteSet([new Note(Duration.Sixteenth, undefined, true)])];
    const measure = new Measure([voice0, voice1, voice2, voice3]);

    const layout = calculateMeasureLayout(
      measure,
      0,
      1,
      0,
      200,
      100,
      Clef.Treble,
      currentTimeSig,
      config,
    );

    const r0 = layout.noteLayouts.find((nl) => nl.voiceIndex === 0)!;
    const r1 = layout.noteLayouts.find((nl) => nl.voiceIndex === 1)!;
    const r2 = layout.noteLayouts.find((nl) => nl.voiceIndex === 2)!;
    const r3 = layout.noteLayouts.find((nl) => nl.voiceIndex === 3)!;

    // Voice 2 (index 2, upper) should sit above Voice 0 (index 0, upper)
    expect(r2.y).toBeLessThan(r0.y);
    // Voice 0 (upper) should sit above Voice 1 (lower)
    expect(r0.y).toBeLessThan(r1.y);
    // Voice 3 (index 3, lower) should sit below Voice 1 (index 1, lower)
    expect(r3.y).toBeGreaterThan(r1.y);
  });

  it('exposes voice3, voice4, filterVoice3, and filterVoice4 in the Note Palette', () => {
    const voicesSubmenu = paletteSubmenus.note.find((s) => s.id === 'voices');
    expect(voicesSubmenu?.items).toEqual(['voice1', 'voice2', 'voice3', 'voice4']);

    const filtersSubmenu = paletteSubmenus.edit.find((s) => s.id === 'filters');
    expect(filtersSubmenu?.items).toEqual([
      'filterVoice1',
      'filterVoice2',
      'filterVoice3',
      'filterVoice4',
      'filterNotes',
    ]);

    const onVoiceChange = vi.fn();
    const onFilterSelection = vi.fn();
    const mockProps = {
      activeVoice: 2,
      onVoiceChange,
      onFilterSelection,
    } as unknown as NoteInputToolbarProps & Record<string, unknown>;
    const ctx = {
      advancedPalette: true,
      t: viewerTranslations.en as unknown as Record<string, string>,
    };

    const resolvedVoices = resolveSubmenuItems(voicesSubmenu?.items ?? [], mockProps, ctx);
    const resolvedV3 = resolvedVoices.find((i) => i.id === 'voice3')!;
    const resolvedV4 = resolvedVoices.find((i) => i.id === 'voice4')!;

    expect(resolvedV3.selected).toBe(true);
    expect(resolvedV4.selected).toBe(false);
    resolvedV4.action();
    expect(onVoiceChange).toHaveBeenCalledWith(3);

    const resolvedFilters = resolveSubmenuItems(filtersSubmenu?.items ?? [], mockProps, ctx);
    const resolvedFv3 = resolvedFilters.find((i) => i.id === 'filterVoice3')!;
    const resolvedFv4 = resolvedFilters.find((i) => i.id === 'filterVoice4')!;
    resolvedFv3.action();
    expect(onFilterSelection).toHaveBeenCalledWith(2);
    resolvedFv4.action();
    expect(onFilterSelection).toHaveBeenCalledWith(3);
  });
});
