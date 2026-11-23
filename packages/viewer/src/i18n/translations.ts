import { ca } from './translations/ca';
import { de } from './translations/de';
import { en } from './translations/en';
import { es } from './translations/es';
import { fr } from './translations/fr';

export type { ViewerTranslationKey } from './translations/en';

export const viewerTranslations = {
  en,
  ca,
  es,
  de,
  fr,
} as const;
