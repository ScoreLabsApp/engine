import { userGuidePath } from './content';
import type { UserGuideLanguage } from './types';

const PUBLIC_SITE = 'https://scorelabs.app';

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
  return `${siteOrigin()}${userGuidePath(lang)}`;
}
