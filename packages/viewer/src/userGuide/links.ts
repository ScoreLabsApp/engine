import type { UserGuideLanguage } from './types';

const PUBLIC_SITE = 'https://scorelabs.app';

/** Kept here rather than importing `./content` so links don't pull all 5 guides (~240 KB) into the entry chunk. */
const USER_GUIDE_SLUGS: Record<UserGuideLanguage, string> = {
  en: 'user-guide',
  ca: 'guia-d-usuari',
  es: 'guia-de-usuario',
  de: 'benutzerhandbuch',
  fr: 'guide-utilisateur',
};

/**
 * The website the editor belongs to. Inside the website's editor that is the page embedding
 * this frame; opened on its own, it is the public site.
 */
function siteOrigin(): string {
  try {
    const ancestor = window.location.ancestorOrigins?.[0];
    if (ancestor) return ancestor;
  } catch {
    // Some browsers do not expose ancestorOrigins; fall through to the referrer.
  }

  try {
    if (window.parent !== window && document.referrer) {
      return new URL(document.referrer).origin;
    }
  } catch {
    // A malformed referrer is no better than none.
  }

  return PUBLIC_SITE;
}

/** Absolute address of the full-page user guide in `language`. */
export function userGuidePageUrl(language: string): string {
  const lang = (
    ['en', 'ca', 'es', 'de', 'fr'].includes(language) ? language : 'en'
  ) as UserGuideLanguage;
  const slug = USER_GUIDE_SLUGS[lang];
  const path = lang === 'en' ? `/${slug}` : `/${lang}/${slug}`;
  return `${siteOrigin()}${path}`;
}
