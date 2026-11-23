import { type ViewerTranslationKey, en } from './translations/en';

export type ViewerLanguage = 'en' | 'ca' | 'es' | 'de' | 'fr';

const VIEWER_LANGUAGES: readonly ViewerLanguage[] = ['en', 'ca', 'es', 'de', 'fr'];

const loaded: Partial<Record<ViewerLanguage, ViewerTranslationKey>> = { en };
const inflight: Partial<Record<ViewerLanguage, Promise<ViewerTranslationKey>>> = {};

export function isViewerLanguage(value: string | null | undefined): value is ViewerLanguage {
  return typeof value === 'string' && (VIEWER_LANGUAGES as readonly string[]).includes(value);
}

/** Returns the loaded translation table for `lang`, falling back to English while loading. */
export function getViewerTranslations(lang: ViewerLanguage): ViewerTranslationKey {
  return loaded[lang] ?? en;
}

export function isViewerLanguageLoaded(lang: ViewerLanguage): boolean {
  return lang in loaded;
}

/** Registers a preloaded translation table (used by test setup to keep sync tests fast). */
export function registerViewerLanguage(lang: ViewerLanguage, table: ViewerTranslationKey): void {
  loaded[lang] = table;
}

/** Dynamically loads the translation chunk for `lang` and caches it. */
export function loadViewerLanguage(lang: ViewerLanguage): Promise<ViewerTranslationKey> {
  const cached = loaded[lang];
  if (cached) return Promise.resolve(cached);

  const pending = inflight[lang];
  if (pending) return pending;

  const loader: Promise<ViewerTranslationKey> = (async () => {
    let table: ViewerTranslationKey;

    switch (lang) {
      case 'ca':
        table = (await import('./translations/ca')).ca;
        break;
      case 'es':
        table = (await import('./translations/es')).es;
        break;
      case 'de':
        table = (await import('./translations/de')).de;
        break;
      case 'fr':
        table = (await import('./translations/fr')).fr;
        break;
      default:
        table = en;
        break;
    }
    loaded[lang] = table;
    delete inflight[lang];
    return table;
  })();

  inflight[lang] = loader;
  return loader;
}

/** Detects the initial viewer language from URL `?lang=`, localStorage, or navigator.language. */
export function detectInitialViewerLanguage(): ViewerLanguage {
  if (typeof window === 'undefined') return 'en';

  try {
    const params = new URLSearchParams(window.location.search);
    const urlLang = params.get('language') ?? params.get('lang');
    if (isViewerLanguage(urlLang)) return urlLang;
  } catch {
    // Ignore URL parsing errors
  }

  try {
    const stored = localStorage.getItem('language');
    if (isViewerLanguage(stored)) return stored;
  } catch {
    // Ignore storage access errors
  }

  try {
    const browserLang = navigator.language.split('-')[0];
    if (isViewerLanguage(browserLang)) return browserLang;
  } catch {
    // Ignore navigator errors
  }

  return 'en';
}
