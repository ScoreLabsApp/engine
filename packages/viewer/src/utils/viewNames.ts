import { InstrumentFamily, ScoreView } from '@scorelabs/core';

import { viewerTranslations } from '../i18n/translations';

type Translations = (typeof viewerTranslations)['en'];

/** The id `Score.defaultGroupViews` gives a family group. */
const FAMILY_VIEW_PREFIX = 'family-';

const FAMILY_LABEL_KEYS: Record<InstrumentFamily, keyof Translations> = {
  [InstrumentFamily.String]: 'familyString',
  [InstrumentFamily.Brass]: 'familyBrass',
  [InstrumentFamily.Woodwind]: 'familyWoodwind',
  [InstrumentFamily.Percussion]: 'familyPercussion',
  [InstrumentFamily.Keyboard]: 'familyKeyboard',
  [InstrumentFamily.Synth]: 'familySynth',
  [InstrumentFamily.Voice]: 'familyVoice',
};

/**
 * What to call a view on screen.
 *
 * The family groups the score derives carry English names, because core has no notion of
 * the interface language. They are translated here at render time — but only while they
 * are still derived: once the user renames a group, that name is their data and is shown
 * verbatim in every language.
 */
export function viewDisplayName(view: ScoreView, t: Translations): string {
  if (view.isDefaultName && view.id.startsWith(FAMILY_VIEW_PREFIX)) {
    const family = view.id.slice(FAMILY_VIEW_PREFIX.length) as InstrumentFamily;
    const key = FAMILY_LABEL_KEYS[family];
    const translated = key ? t[key] : undefined;
    if (typeof translated === 'string') return translated;
  }

  return view.name ?? '';
}
