import {
  Accidental,
  Articulation,
  Duration,
  Dynamic,
  NoteheadShape,
  Ornament,
} from '../../../models/types';
import {
  SubmenuConfig,
  paletteButtons as paletteData,
  paletteSubmenus,
} from '../../config/paletteButtons';

export interface PaletteItemConfig<T = unknown> {
  id: string;
  value?: T;
  shortcut?: string;
  isPremium?: boolean;
  isAdvanced?: boolean;
  label?: string;
  tier?: 'free' | 'premium';
  keywords?: string[];
  desc?: string;
  descKey?: string;
  actionKey?: string;
  actionValue?: unknown;
  isToggle?: boolean;
  toggleKey?: string;
  category?: string;
  labelKey?: string;
}

export interface TabConfig {
  id: string;
  labelKey: string;
  submenus: SubmenuConfig[];
}

/**
 * Groups that used to exist only as hand-written JSX inside the toolbar. They
 * are ordinary config now, so one renderer covers them and search indexes them.
 */
const asConfig = (key: string): PaletteItemConfig[] =>
  (paletteData as Record<string, PaletteItemConfig<unknown>[]>)[key] ?? [];

export const DURATIONS_CONFIG: PaletteItemConfig<Duration>[] = paletteData.durations.map((d) => ({
  ...d,
  value: d.value as Duration,
}));

export const ACCIDENTALS_CONFIG: PaletteItemConfig<Accidental>[] = paletteData.accidentals.map(
  (d) => ({
    ...d,
    value: d.value as Accidental,
  }),
);

export const ARTICULATIONS_CONFIG: PaletteItemConfig<Articulation>[] =
  paletteData.articulations.map((d) => ({
    ...d,
    value: d.value as Articulation,
  }));

export const DYNAMICS_CONFIG: PaletteItemConfig<Dynamic>[] = paletteData.dynamics.map((d) => ({
  ...d,
  value: d.value as Dynamic,
}));

export const NOTEHEADS_CONFIG: PaletteItemConfig<NoteheadShape>[] = paletteData.noteheads.map(
  (d) => ({
    ...d,
    value: d.value as NoteheadShape,
  }),
);

export const ORNAMENTS_CONFIG: PaletteItemConfig<Ornament>[] = paletteData.ornaments.map((d) => ({
  ...d,
  value: d.value as Ornament,
}));

export const COLORS_CONFIG: PaletteItemConfig<string>[] = paletteData.colors.map((d) => ({
  ...d,
  value: d.value as string,
}));

export const MEASURES_CONFIG: PaletteItemConfig[] = asConfig('measures');

export const LAYOUT_CONFIG: PaletteItemConfig[] = asConfig('layout');

export const REPEATS_CONFIG: PaletteItemConfig[] = asConfig('repeats');

export const BARLINES_CONFIG: PaletteItemConfig[] = asConfig('barlines');

export const NOTE_CONFIG: PaletteItemConfig[] = asConfig('note');

export const TEXT_CONFIG: PaletteItemConfig[] = asConfig('text');

export const SCORE_CONFIG: PaletteItemConfig[] = asConfig('score');

export const EDIT_ACTIONS_CONFIG: PaletteItemConfig[] = asConfig('editActions');

export const HAIRPINS_CONFIG: PaletteItemConfig[] = asConfig('hairpins');
export const ORNAMENT_DETAIL_CONFIG: PaletteItemConfig[] = asConfig('ornamentDetail');
export const ARPEGGIOS_CONFIG: PaletteItemConfig[] = asConfig('arpeggios');
export const PEDALS_CONFIG: PaletteItemConfig[] = asConfig('pedals');
export const PEDAL_STYLES_CONFIG: PaletteItemConfig[] = asConfig('pedalStyles');
export const OTTAVAS_CONFIG: PaletteItemConfig[] = asConfig('ottavas');
export const LINES_CONFIG: PaletteItemConfig[] = asConfig('lines');
export const ENGRAVE_TOOLS_CONFIG: PaletteItemConfig[] = asConfig('engraveTools');

export const PALETTE_SUBMENUS = paletteSubmenus;

export const getPaletteItemConfig = (
  id: string,
): PaletteItemConfig<string | number | boolean | null> | undefined => {
  const arrays = [
    DURATIONS_CONFIG,
    ACCIDENTALS_CONFIG,
    ARTICULATIONS_CONFIG,
    DYNAMICS_CONFIG,
    NOTEHEADS_CONFIG,
    ORNAMENTS_CONFIG,
    COLORS_CONFIG,
    MEASURES_CONFIG,
    LAYOUT_CONFIG,
    REPEATS_CONFIG,
    BARLINES_CONFIG,
    NOTE_CONFIG,
    TEXT_CONFIG,
    SCORE_CONFIG,
    EDIT_ACTIONS_CONFIG,
    HAIRPINS_CONFIG,
    ORNAMENT_DETAIL_CONFIG,
    ARPEGGIOS_CONFIG,
    PEDALS_CONFIG,
    PEDAL_STYLES_CONFIG,
    OTTAVAS_CONFIG,
    LINES_CONFIG,
    ENGRAVE_TOOLS_CONFIG,
  ];

  for (const arr of arrays) {
    const found = arr.find((item) => item.id === id);
    if (found) return found as PaletteItemConfig<string | number | boolean | null>;
  }
  return undefined;
};
