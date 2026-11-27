import { describe, expect, it } from 'vitest';

import { getPaletteItemConfig } from '../../src/components/Toolbar/PaletteConfig';
import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteButtons, paletteSubmenus } from '../../src/config/paletteButtons';
import { viewerTranslations } from '../../src/i18n/translations';

/**
 * A palette item only reaches the user if it is BOTH defined in `paletteButtons`
 * AND listed in a `paletteSubmenus` entry. Defining one without listing it is
 * silent — the item simply never renders — so these tests guard that seam.
 */
describe('palette configuration', () => {
  const submenuItemIds = Object.values(paletteSubmenus)
    .flat()
    .flatMap((submenu) => submenu.items);

  it('resolves every id referenced by a submenu', () => {
    const unresolved = submenuItemIds.filter((id) => !getPaletteItemConfig(id));
    expect(unresolved).toEqual([]);
  });

  it('has no duplicate ids across groups', () => {
    const allIds = Object.values(paletteButtons)
      .flat()
      .map((item) => item.id);
    const seen = new Set<string>();
    const duplicates = allIds.filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
    expect(duplicates).toEqual([]);
  });

  it('gives every submenu item an action or a value to apply', () => {
    // Colors carry a value and no actionKey; action items carry an actionKey.
    // An item with neither is a dead button.
    const inert = submenuItemIds.filter((id) => {
      const cfg = getPaletteItemConfig(id);
      return cfg && cfg.value === undefined && !cfg.actionKey;
    });
    expect(inert).toEqual([]);
  });

  /**
   * The Tier 0 additions. Listed explicitly because the failure mode being
   * guarded against is a config entry that exists but was never added to a
   * submenu — which no other test would notice.
   */
  it.each([
    ['barlineDotted', 'barlines'],
    ['barlineDashed', 'barlines'],
    ['barlineHeavy', 'barlines'],
    ['volta3', 'repeats'],
    ['dalCapo', 'repeats'],
    ['dalSegno', 'repeats'],
    ['toCoda', 'repeats'],
    ['fine', 'repeats'],
    ['triplet', 'tuplets'],
    ['quintuplet', 'tuplets'],
    ['septuplet', 'tuplets'],
    ['tupletCustom', 'tuplets'],
    ['deadNote', 'noteheads'],
    ['harmonicNatural', 'techniques'],
    ['vibrato', 'ornaments'],
    ['pedalStop', 'pedals'],
  ])('%s is defined and listed in the %s submenu', (id, submenuId) => {
    expect(getPaletteItemConfig(id), `${id} is not defined in paletteButtons`).toBeDefined();

    const submenu = Object.values(paletteSubmenus)
      .flat()
      .find((s) => s.id === submenuId);
    expect(submenu, `submenu ${submenuId} does not exist`).toBeDefined();
    expect(submenu!.items).toContain(id);
  });

  it('points every roadmap button at a string the MusicXML parser also produces', () => {
    // The parser normalises imported directions to exactly these words
    // (MusicXMLParser ~line 632). Authoring anything else would make an
    // imported roadmap and an authored one different data.
    const parserVocabulary = ['Segno', 'Coda', 'D.C.', 'D.S.', 'To Coda', 'Fine'];
    const roadmapValues = paletteButtons.repeats
      .filter((item) => item.actionKey === 'onAddRoadmapDirection')
      .map((item) => item.actionValue);

    expect(roadmapValues.length).toBeGreaterThan(0);
    for (const value of roadmapValues) {
      expect(parserVocabulary).toContain(value);
    }
  });
});

/**
 * Section descriptions and labels are looked up by key at render time, so a
 * missing translation shows the raw key to the user rather than failing a build.
 */
describe('submenu translation keys', () => {
  it('resolves every submenu label and description in all five languages', () => {
    const keys = Object.values(paletteSubmenus)
      .flat()
      .flatMap((submenu) => [submenu.labelKey, submenu.descKey])
      .filter((k): k is string => !!k);

    const missing: string[] = [];

    for (const [language, dictionary] of Object.entries(viewerTranslations)) {
      for (const key of keys) {
        if (!(key in (dictionary as Record<string, unknown>))) {
          missing.push(`${language}.${key}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

/**
 * Every palette item needs an icon or label of its own.
 *
 * Each tab resolves icons through a chain of `if (id === …)` branches with a
 * fallback — the first two letters of the id in the Text tab, the raw id
 * elsewhere. That fallback renders something, so a forgotten branch looks like
 * a working button rather than a broken one; the laissez vibrer button shipped
 * with no icon at all this way. This lists the ids each tab must handle, so a
 * new item that nobody wired up fails here instead of in someone's palette.
 */
describe('every palette item has its own icon', () => {
  /** File, palette group, and the function in it that resolves icons. */
  /**
   * There is one resolver now, so this runs it instead of scraping source. Every
   * id a submenu names must come back with something to draw — an icon or a
   * label — and with an action wired up. A button that renders blank, or that
   * does nothing when clicked, fails here.
   */
  const ALL_PROPS = new Proxy(
    // `isGrace` so the grace-note slash, which only applies to a grace note,
    // is present rather than correctly filtered out; `hasSourcePdf` so the
    // "Show original PDF" toggle is tested rather than filtered out.
    { isGrace: true, hasSourcePdf: true },
    {
      // The resolver reads state props and calls handlers; a permissive stub
      // lets it run without a real toolbar.
      get: (target: Record<string, unknown>, key) => {
        if (key in target) return target[key as string];
        if (typeof key === 'string' && key.startsWith('on')) return () => {};
        return undefined;
      },
    },
  ) as never;

  /** Colours are drawn as swatches of their own value, not as labelled buttons. */
  const SWATCH_IDS = new Set(paletteButtons.colors.map((c) => c.id));

  const EN = viewerTranslations.en as unknown as Record<string, string>;

  it.each(Object.keys(paletteSubmenus))('%s: every item renders something', (group) => {
    const ids = paletteSubmenus[group].flatMap((s) => s.items);
    const resolved = resolveSubmenuItems(ids, ALL_PROPS, { advancedPalette: true, t: EN });

    // Nothing silently dropped.
    expect(resolved.map((r) => r.id)).toEqual(ids);

    const blank = resolved.filter(
      (item) =>
        !SWATCH_IDS.has(item.id) &&
        item.icon === undefined &&
        (item.label === undefined || item.label === ''),
    );
    expect(blank.map((b) => b.id)).toEqual([]);
  });

  it.each(Object.keys(paletteSubmenus))('%s: every item has a real title', (group) => {
    const ids = paletteSubmenus[group].flatMap((s) => s.items);
    const resolved = resolveSubmenuItems(ids, ALL_PROPS, { advancedPalette: true, t: EN });

    // A title must come from somewhere deliberate: a translation key, an entry
    // under the id, or a fallback that actually reshapes the id. Some names are
    // legitimately the id — a dynamic really is called "ppp" — so the test is
    // that *something* named it, not that the string differs.
    const untitled = resolved.filter((item) => {
      if (item.title !== item.id) return false;
      const named = (item.labelKey && EN[item.labelKey]) || EN[item.id];
      return !named;
    });
    expect(untitled.map((u) => u.id)).toEqual([]);
  });

  it('every item is clickable without throwing', () => {
    for (const group of Object.keys(paletteSubmenus)) {
      const ids = paletteSubmenus[group].flatMap((s) => s.items);

      for (const item of resolveSubmenuItems(ids, ALL_PROPS, { advancedPalette: true, t: EN })) {
        expect(() => item.action()).not.toThrow();
      }
    }
  });

  it('hides advanced items when the palette tier is basic', () => {
    const ids = paletteSubmenus.note.flatMap((s) => s.items);
    const basic = resolveSubmenuItems(ids, ALL_PROPS, { advancedPalette: false, t: EN });
    const advanced = resolveSubmenuItems(ids, ALL_PROPS, { advancedPalette: true, t: EN });

    expect(basic.length).toBeLessThan(advanced.length);
    expect(basic.some((i) => getPaletteItemConfig(i.id)?.isAdvanced)).toBe(false);
  });

  it('marks breve as advanced and premium, hidden in basic palette and present in advanced', () => {
    const breveConfig = getPaletteItemConfig('breve');
    expect(breveConfig).toBeDefined();
    expect(breveConfig?.isAdvanced).toBe(true);
    expect(breveConfig?.isPremium).toBe(true);

    const ids = paletteSubmenus.note.flatMap((s) => s.items);
    const basic = resolveSubmenuItems(ids, ALL_PROPS, { advancedPalette: false, t: EN });
    const advanced = resolveSubmenuItems(ids, ALL_PROPS, { advancedPalette: true, t: EN });

    expect(basic.some((i) => i.id === 'breve')).toBe(false);
    const resolvedBreve = advanced.find((i) => i.id === 'breve');
    expect(resolvedBreve).toBeDefined();
    expect(resolvedBreve?.isPremium).toBe(true);
    expect(resolvedBreve?.isAdvanced).toBe(true);
    expect(resolvedBreve?.icon).toBeDefined();
  });

  it('marks newly audited specialist/editorial items as premium while keeping excepted items free', () => {
    const premiumIds = [
      'fermataShort',
      'fermataLong',
      'fermataVeryLong',
      'softAccent',
      'stress',
      'unstress',
      'laissezVibrer',
      'n',
      'buzzRoll',
      'tremolomeasured1',
      'tremolomeasured3',
      'tremoloSpan1',
      'tremoloSpan3',
      'lineBracket',
      'lineDashes',
      'unmetered',
      'ossia',
      'divisi',
      'polymeter',
      'cueNotesGen',
      'condenseParts',
      'harpPedals',
      'barlineFermata',
      'smartPageTurns',
      'tieDashed',
      'slurDashed',
      'slurSCurve',
      'cautionary',
      'bracketed',
      'courtesyNextBar',
      'courtesyOctaves',
    ];

    for (const id of premiumIds) {
      const cfg = getPaletteItemConfig(id);
      expect(cfg, `${id} should exist`).toBeDefined();
      expect(cfg?.isPremium, `${id} should be premium`).toBe(true);
    }

    const freeExceptionIds = [
      // Extreme & extended dynamics
      'pppp',
      'ffff',
      'sffz',
      'rfz',
      'sfp',
      'fz',
      // cresc. / dim. dashed spanners
      'textCrescendo',
      'textDecrescendo',
      // Part-sharing techniques
      'techA2',
      'techPrimo',
      'techSecondo',
      // Power-user / workflow actions
      'multiRestsAuto',
      'regroupRhythm',
      'increaseDuration',
      'decreaseDuration',
      'measureRepeat2',
      'measureRepeat4',
      'systemBlock',
      'pasteHalf',
      'pasteDouble',
      'swapClipboard',
      'filterVoice1',
      'filterVoice2',
      'filterNotes',
      'selectSimilar',
      'removeRange',
    ];

    for (const id of freeExceptionIds) {
      const cfg = getPaletteItemConfig(id);
      expect(cfg, `${id} should exist`).toBeDefined();
      expect(cfg?.isPremium, `${id} should remain free`).toBeFalsy();
    }
  });
});
