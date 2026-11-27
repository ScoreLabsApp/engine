import {
  Clef,
  Duration,
  Dynamic,
  HairpinType,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { NoteInputToolbarProps } from '../../src/components/Toolbar/NoteInputToolbarProps';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteSubmenus } from '../../src/config/paletteButtons';
import { viewerTranslations } from '../../src/i18n/translations';
import { applyQuickEntryCommand } from '../../src/utils/quickEntryParser';

function createBaseScore(): Score {
  const n1 = new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))]);
  const n2 = new NoteSet([new Note(Duration.Quarter, new Pitch(62, 1, 0, 4))]);
  const n3 = new NoteSet([new Note(Duration.Quarter, new Pitch(64, 2, 0, 4))]);
  const n4 = new NoteSet([new Note(Duration.Quarter, new Pitch(65, 3, 0, 4))]);
  const m0 = new Measure([[n1, n2, n3, n4]], { fifths: 0 }, Clef.Treble);
  const staff = new Staff(Clef.Treble, [m0]);
  const part = new Part('Piano', [staff]);
  return new Score('Quick Entry Test', 'Composer', { fifths: 0 }, [part], 120);
}

describe('T6-2: Quick-Entry Command Popovers (Shift+T/K/D/M/C)', () => {
  it('applies time signatures, additive meters, and alternating meters via quick entry', () => {
    const score = createBaseScore();
    const sel = [{ partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 }];

    const sAlt = applyQuickEntryCommand(score, sel, '3/4+2/4', 'time')!;
    expect(sAlt).not.toBeNull();
    expect(sAlt.getTimeSignatureAt(0)).toEqual({
      beats: 3,
      beatType: 4,
      alternating: { beats: 2, beatType: 4 },
    });

    const sAdd = applyQuickEntryCommand(score, sel, '2+2+3/8', 'auto')!;
    expect(sAdd.getTimeSignatureAt(0)).toEqual({
      beats: 7,
      beatType: 8,
      beatGroups: [2, 2, 3],
    });

    const sCut = applyQuickEntryCommand(score, sel, 'cut', 'time')!;
    expect(sCut.getTimeSignatureAt(0).symbol).toBe('cut');
  });

  it('applies key signatures, dynamics + hairpins, tempos + metric modulations, and clefs', () => {
    let score = createBaseScore();
    const sel = [
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 2, voiceIndex: 0 },
    ];

    // 1. Key signature: F# minor (3 sharps)
    score = applyQuickEntryCommand(score, sel, 'F#m', 'key')!;
    expect(score.getKeySignatureAt(0)).toEqual({ fifths: 3 });

    // 2. Dynamic + Hairpin span: "p < ff"
    score = applyQuickEntryCommand(score, sel, 'p < ff', 'dynamic')!;
    const voice = score.parts[0].staves[0].measures[0].voices[0];
    expect(voice[0].dynamic).toBe(Dynamic.P);
    expect(voice[0].hairpin).toEqual({ type: HairpinType.Crescendo, placement: 'start' });
    expect(voice[2].dynamic).toBe(Dynamic.FF);
    expect(voice[2].hairpin).toEqual({ type: HairpinType.Crescendo, placement: 'stop' });

    // 3. Tempo + Metric Modulation: "Allegro q=132 q=q."
    score = applyQuickEntryCommand(score, sel, 'Allegro q=132 q=q.', 'tempo')!;
    const tempo = score.measureMetadata[0]?.tempo;
    expect(tempo?.bpm).toBe(132);
    expect(tempo?.text).toBe('Allegro');
    expect(tempo?.metricModulation).toEqual({
      fromDuration: Duration.Quarter,
      fromDots: undefined,
      toDuration: Duration.Quarter,
      toDots: 1,
    });

    // 4. Clef: "alto"
    score = applyQuickEntryCommand(score, sel, 'alto', 'clef')!;
    expect(score.parts[0].staves[0].clef).toBe(Clef.Alto);
    expect(score.parts[0].staves[0].measures[0].clef).toBe(Clef.Alto);
  });

  it('exposes quickEntryPopover in the Note Palette', () => {
    const onOpenQuickEntry = vi.fn();
    const props = {
      onOpenQuickEntry,
    } as unknown as NoteInputToolbarProps & Record<string, unknown>;

    const genericSubmenu = paletteSubmenus.measures.find((s) => s.id === 'generic')!;
    expect(genericSubmenu.items).toContain('quickEntryPopover');

    const resolvedGeneric = resolveSubmenuItems(genericSubmenu.items, props, {
      advancedPalette: true,
      t: viewerTranslations.en as unknown as Record<string, string>,
    });

    const quickBtn = resolvedGeneric.find((item) => item.id === 'quickEntryPopover');
    expect(quickBtn).toBeDefined();
    quickBtn?.action();
    expect(onOpenQuickEntry).toHaveBeenCalledTimes(1);
  });
});
