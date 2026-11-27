import { describe, expect, it } from 'vitest';

import {
  USER_GUIDES,
  USER_GUIDE_LANGUAGES,
  userGuideFor,
  userGuidePath,
  userGuideToHtml,
} from '../src/userGuide/content';

const idsOf = (lang: keyof typeof USER_GUIDES) =>
  USER_GUIDES[lang].chapters.flatMap((c) => [c.id, ...c.sections.map((s) => s.id)]);

describe('user guide content', () => {
  it('has the same chapters and sections, in the same order, in every language', () => {
    for (const lang of USER_GUIDE_LANGUAGES) {
      expect(idsOf(lang)).toEqual(idsOf('en'));
    }
  });

  it('only links to sections that exist', () => {
    for (const lang of USER_GUIDE_LANGUAGES) {
      const ids = new Set(idsOf(lang));
      const html =
        USER_GUIDES[lang].intro +
        USER_GUIDES[lang].chapters.flatMap((c) => c.sections.map((s) => s.html)).join('');

      for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
        expect(ids.has(target), `${lang}: #${target}`).toBe(true);
      }
    }
  });

  it('renders every section into the static page', () => {
    const html = userGuideToHtml(USER_GUIDES.fr);

    for (const id of idsOf('fr')) expect(html).toContain(`id="${id}"`);
    expect(html).toContain(`<h1>${USER_GUIDES.fr.title}</h1>`);
  });

  it('falls back to English and builds localized paths', () => {
    expect(userGuideFor('ja').language).toBe('en');
    expect(userGuidePath('en')).toBe('/user-guide');
    expect(userGuidePath('ca')).toBe('/ca/guia-d-usuari');
  });
});
