/* eslint-disable react-refresh/only-export-components */
import { DEFAULT_NOTE_NAME_STYLE, type NoteNameStyle } from '@scorelabs/core';
import { type ReactNode, createContext, useContext, useEffect, useMemo, useState } from 'react';

import {
  type ViewerLanguage,
  getViewerTranslations,
  isViewerLanguage,
  isViewerLanguageLoaded,
  loadViewerLanguage,
} from '../i18n/languageLoader';
import type { ViewerTranslationKey } from '../i18n/translations/en';

export type Language = ViewerLanguage;

interface LanguageContextType {
  language: Language;
  t: ViewerTranslationKey;
  /** `C D E` or `Do Re Mi` — the reader's profile preference, for every label naming a note. */
  noteNameStyle: NoteNameStyle;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({
  children,
  language,
  noteNameStyle = DEFAULT_NOTE_NAME_STYLE,
}: {
  children: ReactNode;
  language: Language;
  noteNameStyle?: NoteNameStyle;
}) {
  const [table, setTable] = useState<ViewerTranslationKey>(() => getViewerTranslations(language));

  useEffect(() => {
    if (isViewerLanguageLoaded(language)) {
      setTable(getViewerTranslations(language));
      return;
    }

    let cancelled = false;
    void loadViewerLanguage(language).then((loaded) => {
      if (!cancelled) setTable(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  const value = useMemo(
    () => ({ language, t: table, noteNameStyle }),
    [language, table, noteNameStyle],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation() {
  const context = useContext(LanguageContext);

  if (!context) {
    // Rendered outside a LanguageProvider: fall back to the stored preference.
    // localStorage can exist but still throw (private mode, blocked site data,
    // a test stub), so nothing here may assume the read succeeds.
    let stored: string | undefined;

    try {
      stored = localStorage?.getItem('language') ?? undefined;
    } catch {
      stored = undefined;
    }

    const lang: Language = isViewerLanguage(stored) ? stored : 'en';
    return {
      language: lang,
      t: getViewerTranslations(lang),
      noteNameStyle: DEFAULT_NOTE_NAME_STYLE,
    };
  }
  return context;
}
