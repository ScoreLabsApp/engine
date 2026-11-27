import { NoteheadShape } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { viewerTranslations } from '../../src/i18n/translations';

describe('NotePalette Notation Elements Resolution', () => {
  const t = viewerTranslations.en as unknown as Record<string, string>;

  describe('vibrato', () => {
    it('resolves vibrato button with correct label and unselected state when no vibrato', () => {
      const onVibratoChange = vi.fn();
      const items = resolveSubmenuItems(
        ['vibrato'],
        { selectedVibrato: null, onVibratoChange } as never,
        { advancedPalette: true, t },
      );

      expect(items.length).toBe(1);
      const vib = items[0];
      expect(vib.id).toBe('vibrato');
      expect(vib.label).toBe('〰');
      expect(vib.title).toBe('Vibrato');
      expect(vib.selected).toBe(false);

      vib.action();
      expect(onVibratoChange).toHaveBeenCalledWith('single');
    });

    it('resolves vibrato button as selected and toggles off (null) when clicked while active', () => {
      const onVibratoChange = vi.fn();
      const items = resolveSubmenuItems(
        ['vibrato'],
        { selectedVibrato: 'single', onVibratoChange } as never,
        { advancedPalette: true, t },
      );

      expect(items[0].selected).toBe(true);
      items[0].action();
      expect(onVibratoChange).toHaveBeenCalledWith(null);
    });
  });

  describe('pedalStop and pedalChange', () => {
    it('resolves pedalStop with * label and disables when no pedal active', () => {
      const items = resolveSubmenuItems(
        ['pedalStop'],
        { selectedPedal: null, selectedPedalPlacement: null } as never,
        { advancedPalette: true, t },
      );

      expect(items.length).toBe(1);
      expect(items[0].label).toBe('*');
      expect(items[0].disabled).toBe(true);
    });

    it('enables pedalStop when pedal is active and calls onPedalEventChange("stop")', () => {
      const onPedalEventChange = vi.fn();
      const items = resolveSubmenuItems(
        ['pedalStop'],
        {
          selectedPedal: 'sustain',
          selectedPedalPlacement: 'start',
          onPedalEventChange,
        } as never,
        { advancedPalette: true, t },
      );

      expect(items[0].disabled).toBe(false);
      expect(items[0].selected).toBe(false);

      items[0].action();
      expect(onPedalEventChange).toHaveBeenCalledWith('stop');
    });

    it('marks pedalStop as selected when selectedPedalPlacement is "stop" and toggles off on click', () => {
      const onPedalChange = vi.fn();
      const items = resolveSubmenuItems(
        ['pedalStop'],
        {
          selectedPedal: 'sustain',
          selectedPedalPlacement: 'stop',
          onPedalChange,
        } as never,
        { advancedPalette: true, t },
      );

      expect(items[0].selected).toBe(true);
      items[0].action();
      expect(onPedalChange).toHaveBeenCalledWith(null);
    });

    it('marks pedalChange as selected when selectedPedalPlacement is "change" and toggles off on click', () => {
      const onPedalChange = vi.fn();
      const items = resolveSubmenuItems(
        ['pedalChange'],
        {
          selectedPedal: 'sustain',
          selectedPedalPlacement: 'change',
          onPedalChange,
        } as never,
        { advancedPalette: true, t },
      );

      expect(items[0].selected).toBe(true);
      items[0].action();
      expect(onPedalChange).toHaveBeenCalledWith(null);
    });
  });

  describe('notehead shapes', () => {
    it('sets selected notehead shape when different shape is clicked', () => {
      const onNoteheadChange = vi.fn();
      const items = resolveSubmenuItems(
        ['diamond'],
        { selectedNotehead: NoteheadShape.Normal, onNoteheadChange } as never,
        { advancedPalette: true, t },
      );

      expect(items[0].selected).toBe(false);
      items[0].action();
      expect(onNoteheadChange).toHaveBeenCalledWith(NoteheadShape.Diamond);
    });

    it('toggles back to NoteheadShape.Normal when already selected notehead is clicked', () => {
      const onNoteheadChange = vi.fn();
      const items = resolveSubmenuItems(
        ['diamond'],
        { selectedNotehead: NoteheadShape.Diamond, onNoteheadChange } as never,
        { advancedPalette: true, t },
      );

      expect(items[0].selected).toBe(true);
      items[0].action();
      expect(onNoteheadChange).toHaveBeenCalledWith(NoteheadShape.Normal);
    });
  });

  describe('cross-staff beaming', () => {
    it('resolves crossStaffDown button and triggers onCrossStaffMove("down") when clicked', () => {
      const onCrossStaffMove = vi.fn();
      const items = resolveSubmenuItems(
        ['crossStaffDown'],
        {
          canCrossStaff: true,
          canCrossStaffDown: true,
          isCrossStaffedDown: false,
          onCrossStaffMove,
        } as never,
        { advancedPalette: true, t },
      );

      expect(items.length).toBe(1);
      expect(items[0].id).toBe('crossStaffDown');
      expect(items[0].disabled).toBe(false);
      expect(items[0].selected).toBe(false);

      items[0].action();
      expect(onCrossStaffMove).toHaveBeenCalledWith('down');
    });

    it('toggles off (resets) when crossStaffDown is clicked while already active', () => {
      const onCrossStaffReset = vi.fn();
      const items = resolveSubmenuItems(
        ['crossStaffDown'],
        {
          canCrossStaff: true,
          canCrossStaffDown: true,
          isCrossStaffedDown: true,
          onCrossStaffReset,
        } as never,
        { advancedPalette: true, t },
      );

      expect(items[0].selected).toBe(true);
      items[0].action();
      expect(onCrossStaffReset).toHaveBeenCalled();
    });

    it('resolves crossStaffUp button and triggers onCrossStaffMove("up") when clicked', () => {
      const onCrossStaffMove = vi.fn();
      const items = resolveSubmenuItems(
        ['crossStaffUp'],
        {
          canCrossStaff: true,
          canCrossStaffUp: true,
          isCrossStaffedUp: false,
          onCrossStaffMove,
        } as never,
        { advancedPalette: true, t },
      );

      expect(items[0].disabled).toBe(false);
      expect(items[0].selected).toBe(false);

      items[0].action();
      expect(onCrossStaffMove).toHaveBeenCalledWith('up');
    });

    it('disables crossStaffReset when no cross-staff is active, and triggers onCrossStaffReset when enabled', () => {
      const onCrossStaffReset = vi.fn();
      const disabledItems = resolveSubmenuItems(
        ['crossStaffReset'],
        {
          canCrossStaff: true,
          hasCrossStaff: false,
          onCrossStaffReset,
        } as never,
        { advancedPalette: true, t },
      );

      expect(disabledItems[0].disabled).toBe(true);

      const enabledItems = resolveSubmenuItems(
        ['crossStaffReset'],
        {
          canCrossStaff: true,
          hasCrossStaff: true,
          onCrossStaffReset,
        } as never,
        { advancedPalette: true, t },
      );

      expect(enabledItems[0].disabled).toBe(false);
      enabledItems[0].action();
      expect(onCrossStaffReset).toHaveBeenCalled();
    });
  });
});

/**
 * The marks added for the Baroque and analytical vocabularies, checked the way a user meets
 * them: a button that carries its own label and icon, and that writes the mark when clicked.
 */
describe('the Baroque and analytical marks', () => {
  const t = viewerTranslations.en as unknown as Record<string, string>;
  const opts = { advancedPalette: true, t };

  it('offers each fermata length as its own button, writing a fermata of that shape', () => {
    const onFermataShapeChange = vi.fn();
    const items = resolveSubmenuItems(
      ['fermataShort', 'fermataLong', 'fermataVeryLong'],
      { selectedFermataShape: null, onFermataShapeChange } as never,
      opts,
    );

    expect(items.map((i) => i.title)).toEqual([
      'Short fermata',
      'Long fermata',
      'Very long fermata',
    ]);
    expect(items.every((i) => i.icon)).toBe(true);
    expect(items.every((i) => !i.selected)).toBe(true);

    items[1].action();
    expect(onFermataShapeChange).toHaveBeenCalledWith('long');
  });

  it('shows the length already on the note, and clicking it again takes the fermata away', () => {
    const onFermataShapeChange = vi.fn();
    const items = resolveSubmenuItems(
      ['fermataLong'],
      { selectedFermataShape: 'long', onFermataShapeChange } as never,
      opts,
    );

    expect(items[0].selected).toBe(true);
    items[0].action();
    expect(onFermataShapeChange).toHaveBeenCalledWith(null);
  });

  it('writes the analytical articulations', () => {
    const onArticulationChange = vi.fn();
    const items = resolveSubmenuItems(
      ['softAccent', 'stress', 'unstress'],
      { selectedArticulation: null, onArticulationChange } as never,
      opts,
    );

    expect(items.map((i) => i.title)).toEqual(['Soft accent', 'Stress', 'Unstress']);
    expect(items.every((i) => i.icon)).toBe(true);

    items[0].action();
    expect(onArticulationChange).toHaveBeenCalledWith('soft-accent');
  });

  it('writes the Baroque ornaments', () => {
    const onOrnamentChange = vi.fn();
    const items = resolveSubmenuItems(
      ['schleifer', 'haydn', 'tremblement'],
      { selectedOrnament: null, onOrnamentChange } as never,
      opts,
    );

    expect(items.map((i) => i.title)).toEqual([
      'Schleifer (slide)',
      'Haydn ornament',
      'Tremblement',
    ]);
    expect(items.every((i) => i.icon)).toBe(true);

    items[2].action();
    expect(onOrnamentChange).toHaveBeenCalledWith('tremblement');
  });

  /** The Pralltriller is the sign `InvertedMordent` already draws, so it is findable, not new. */
  it('finds the Pralltriller under the inverted mordent rather than adding a second button', () => {
    const items = resolveSubmenuItems(['invertedmordent'], {} as never, opts);
    expect(items[0].keywords).toContain('pralltriller');
  });
});

describe('feathered beams', () => {
  const t = viewerTranslations.en as unknown as Record<string, string>;
  const opts = { advancedPalette: true, t };

  it('offers a fan each way, and writes it on the group', () => {
    const onBeamFanChange = vi.fn();
    const items = resolveSubmenuItems(
      ['beamFanAccel', 'beamFanRit'],
      { canBeamFan: true, selectedBeamFan: null, onBeamFanChange } as never,
      opts,
    );

    expect(items.map((i) => i.title)).toEqual(['Feathered beam (accel.)', 'Feathered beam (rit.)']);
    expect(items.every((i) => i.icon)).toBe(true);
    expect(items.every((i) => !i.disabled)).toBe(true);

    items[0].action();
    expect(onBeamFanChange).toHaveBeenCalledWith('accel');
  });

  /** A fan describes a beam group, so it has nothing to say about an unbeamed note. */
  it('is unavailable when the selection shares no beam', () => {
    const items = resolveSubmenuItems(
      ['beamFanAccel'],
      { canBeamFan: false, selectedBeamFan: null } as never,
      opts,
    );

    expect(items[0].disabled).toBe(true);
  });

  it('shows the fan already on the group, and clicking it again takes it off', () => {
    const onBeamFanChange = vi.fn();
    const items = resolveSubmenuItems(
      ['beamFanRit'],
      { canBeamFan: true, selectedBeamFan: 'rit', onBeamFanChange } as never,
      opts,
    );

    expect(items[0].selected).toBe(true);
    items[0].action();
    expect(onBeamFanChange).toHaveBeenCalledWith(null);
  });
});

describe('lines with the writer’s own words', () => {
  const t = viewerTranslations.en as unknown as Record<string, string>;
  const opts = { advancedPalette: true, t };

  it('offers a hooked bracket and a plain dashed line', () => {
    const onAddBracketLine = vi.fn();
    const items = resolveSubmenuItems(
      ['lineBracket', 'lineDashes'],
      { canAddBracketLine: true, onAddBracketLine } as never,
      opts,
    );

    expect(items.map((i) => i.title)).toEqual(['Bracket line', 'Dashed line']);
    expect(items.every((i) => i.icon)).toBe(true);
    expect(items.every((i) => !i.disabled)).toBe(true);

    items[0].action();
    expect(onAddBracketLine).toHaveBeenCalledWith('bracket');
    items[1].action();
    expect(onAddBracketLine).toHaveBeenCalledWith('dashes');
  });

  /** It runs between two notes, so one is not enough to hang it on. */
  it('is unavailable until two notes are selected', () => {
    const items = resolveSubmenuItems(
      ['lineBracket'],
      { canAddBracketLine: false, onAddBracketLine: vi.fn() } as never,
      opts,
    );

    expect(items[0].disabled).toBe(true);
  });
});

describe('unmetered bars', () => {
  const t = viewerTranslations.en as unknown as Record<string, string>;
  const opts = { advancedPalette: true, t };

  it('toggles the bar free of the meter and back', () => {
    const onUnmeteredChange = vi.fn();
    const off = resolveSubmenuItems(
      ['unmetered'],
      { isUnmetered: false, onUnmeteredChange } as never,
      opts,
    );

    expect(off[0].title).toBe('Unmetered bar');
    expect(off[0].icon).toBeTruthy();
    expect(off[0].selected).toBe(false);
    off[0].action();
    expect(onUnmeteredChange).toHaveBeenCalledWith(true);

    const on = resolveSubmenuItems(
      ['unmetered'],
      { isUnmetered: true, onUnmeteredChange } as never,
      opts,
    );
    expect(on[0].selected).toBe(true);
    on[0].action();
    expect(onUnmeteredChange).toHaveBeenCalledWith(false);
  });
});
