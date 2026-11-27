/**
 * The score editor's user guide, as plain data.
 *
 * It is deliberately free of React and MUI: the same content is rendered by the editor's side
 * panel, by the website's full-page guide, and — as static HTML — by the website's crawler
 * route, which runs on the edge and cannot load UI code.
 */

export type UserGuideLanguage = 'en' | 'ca' | 'es' | 'de' | 'fr';

export interface UserGuideSection {
  /** Anchor id, stable across languages so links survive a language switch. */
  id: string;
  title: string;
  /** Trusted, hand-written HTML: paragraphs, lists, tables, `<kbd>` and `.ug-usecase` blocks. */
  html: string;
}

export interface UserGuideChapter {
  id: string;
  title: string;
  sections: UserGuideSection[];
}

export interface UserGuide {
  language: UserGuideLanguage;
  /** URL slug of the full-page guide, without the language prefix. */
  slug: string;
  title: string;
  /** One or two sentences, also used as the page's meta description. */
  description: string;
  /** Opening HTML shown above the index. */
  intro: string;
  labels: {
    contents: string;
    search: string;
    noResults: string;
    close: string;
    openFullPage: string;
    backToTop: string;
  };
  chapters: UserGuideChapter[];
}
