/* eslint-disable react-refresh/only-export-components */
import { DEFAULT_NOTE_NAME_STYLE, type NoteNameStyle } from '@scorelabs/core';
import { type ReactNode, createContext, useContext, useMemo } from 'react';

import { viewerTranslations } from '../i18n/translations';

export type Language = 'en' | 'ca' | 'es' | 'de' | 'fr';

interface LanguageContextType {
  language: Language;
  t: typeof viewerTranslations.en;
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
  const value = useMemo(
    () => ({ language, t: viewerTranslations[language], noteNameStyle }),
    [language, noteNameStyle],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation() {
  const context = useContext(LanguageContext);

  if (!context) {
    // Rendered outside a LanguageProvider: fall back to the stored preference.
    // localStorage can exist but still throw (private mode, blocked site data,
    // a test stub), so nothing here may assume the read succeeds.
    let stored: Language | undefined;

    try {
      stored = (localStorage?.getItem('language') as Language | null) ?? undefined;
    } catch {
      stored = undefined;
    }

    const lang: Language = stored && viewerTranslations[stored] ? stored : 'en';
    return {
      language: lang,
      t: viewerTranslations[lang],
      noteNameStyle: DEFAULT_NOTE_NAME_STYLE,
    };
  }
  return context;
}
