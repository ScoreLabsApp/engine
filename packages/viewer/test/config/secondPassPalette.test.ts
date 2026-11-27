import { describe, expect, it, vi } from 'vitest';

import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteSubmenus } from '../../src/config/paletteButtons';
import { viewerTranslations } from '../../src/i18n/translations';

/**
 * Every rule of the second *Behind Bars* pass is reachable from the note palette — the ones
 * that are a choice have a button, and the button reflects and changes the score.
 */
const t = viewerTranslations.en as unknown as Record<string, string>;
const resolve = (id: string, props: Record<string, unknown>) =>
  resolveSubmenuItems([id], props as never, { advancedPalette: true, t })[0];

describe('second-pass palette buttons', () => {
  it('lives in the submenus a user would look in', () => {
    const items = (tab: string, id: string) =>
      paletteSubmenus[tab].find((s) => s.id === id)?.items ?? [];

    expect(items('note', 'accidentalDisplay')).toEqual(
      expect.arrayContaining(['courtesyNextBar', 'courtesyOctaves']),
    );
    expect(items('measures', 'measure')).toEqual(
      expect.arrayContaining(['multiRestsAuto', 'regroupRhythm']),
    );
    expect(items('engraving', 'beaming')).toContain('beamBreakSecondary');
    expect(items('expression', 'hairpins')).toContain('hairpinNiente');
  });

  it('courtesy accidentals: next bar toggles on and off, octaves builds on it', () => {
    const change = vi.fn();

    const off = resolve('courtesyNextBar', {
      courtesyAccidentalMode: 'none',
      onCourtesyAccidentalModeChange: change,
    });
    expect(off.selected).toBe(false);
    off.action();
    expect(change).toHaveBeenLastCalledWith('nextBar');

    const on = resolve('courtesyNextBar', {
      courtesyAccidentalMode: 'nextBarAndOctaves',
      onCourtesyAccidentalModeChange: change,
    });
    expect(on.selected).toBe(true);
    on.action();
    expect(change).toHaveBeenLastCalledWith('none');

    const octaves = resolve('courtesyOctaves', {
      courtesyAccidentalMode: 'nextBar',
      onCourtesyAccidentalModeChange: change,
    });
    expect(octaves.selected).toBe(false);
    octaves.action();
    expect(change).toHaveBeenLastCalledWith('nextBarAndOctaves');
  });

  it('multi-bar rests: shows and flips the score setting', () => {
    const change = vi.fn();
    const item = resolve('multiRestsAuto', {
      isGroupingMultiRests: true,
      onGroupMultiRestsChange: change,
    });
    expect(item.selected).toBe(true);
    item.action();
    expect(change).toHaveBeenCalledWith(false);
  });

  it('regroup rhythm: a one-shot command', () => {
    const regroup = vi.fn();
    const item = resolve('regroupRhythm', { onRegroupRhythm: regroup });
    item.action();
    expect(regroup).toHaveBeenCalled();
  });

  it('secondary beam break: disabled until a beamable note is selected', () => {
    const change = vi.fn();
    const disabled = resolve('beamBreakSecondary', {
      canBreakSecondaryBeam: false,
      onSecondaryBeamBreakChange: change,
    });
    expect(disabled.disabled).toBe(true);

    const enabled = resolve('beamBreakSecondary', {
      canBreakSecondaryBeam: true,
      isSecondaryBeamBreak: false,
      onSecondaryBeamBreakChange: change,
    });
    expect(enabled.disabled).toBeFalsy();
    enabled.action();
    expect(change).toHaveBeenCalledWith(true);
  });

  it('niente: disabled without a hairpin, and toggles the one selected', () => {
    const change = vi.fn();
    expect(resolve('hairpinNiente', { canHairpinNiente: false }).disabled).toBe(true);

    const item = resolve('hairpinNiente', {
      canHairpinNiente: true,
      isHairpinNiente: true,
      onHairpinNienteChange: change,
    });
    expect(item.selected).toBe(true);
    item.action();
    expect(change).toHaveBeenCalledWith(false);
  });
});
