import type { UserGuide, UserGuideLanguage } from '../types';
import { ca } from './ca';
import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';

export type { UserGuide, UserGuideChapter, UserGuideLanguage, UserGuideSection } from '../types';

/** The guide in every language, keyed by language code. */
export const USER_GUIDES: Record<UserGuideLanguage, UserGuide> = { en, ca, es, de, fr };

export const USER_GUIDE_LANGUAGES = Object.keys(USER_GUIDES) as UserGuideLanguage[];

/** The guide in `language`, or the English one for a language it has not been written in. */
export function userGuideFor(language: string | undefined): UserGuide {
  return USER_GUIDES[(language ?? 'en') as UserGuideLanguage] ?? USER_GUIDES.en;
}

/** The path of the full-page guide, with the language prefix the website uses (none for en). */
export function userGuidePath(language: UserGuideLanguage): string {
  const slug = USER_GUIDES[language].slug;
  return language === 'en' ? `/${slug}` : `/${language}/${slug}`;
}

/** Visible text of a piece of the guide's HTML, for searching it. */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The whole guide as one static HTML document body: title, introduction, an index linking to
 * every chapter and section, then the content. This is what search engines read, since they
 * are served a static page rather than the app.
 */
export function userGuideToHtml(guide: UserGuide): string {
  const index = guide.chapters
    .map(
      (chapter) =>
        `<li><a href="#${chapter.id}">${chapter.title}</a><ul>${chapter.sections
          .map((section) => `<li><a href="#${section.id}">${section.title}</a></li>`)
          .join('')}</ul></li>`,
    )
    .join('');

  const body = guide.chapters
    .map(
      (chapter) =>
        `<section id="${chapter.id}"><h2>${chapter.title}</h2>${chapter.sections
          .map(
            (section) =>
              `<section id="${section.id}"><h3>${section.title}</h3>${section.html}</section>`,
          )
          .join('')}</section>`,
    )
    .join('');

  return `<h1>${guide.title}</h1>${guide.intro}<nav><h2>${guide.labels.contents}</h2><ol>${index}</ol></nav>${body}`;
}
