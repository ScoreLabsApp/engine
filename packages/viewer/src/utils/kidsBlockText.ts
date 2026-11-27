import type { ViewerTranslationKey } from '../i18n/translations';

/**
 * Localized title and description of a Kids music block.
 *
 * The blocks in `data/kidsMusicBlocks.ts` keep their English text; each
 * language provides `kidsBlock<PascalCaseId>Title` / `…Desc` keys. Blocks
 * whose title is a chord progression (`C · G · Am · F`) have no title key and
 * keep the original, as does any block a language hasn't translated yet.
 */
function blockKey(id: string): string {
  return (
    'kidsBlock' +
    id
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join('')
  );
}

export function kidsBlockTitle(t: ViewerTranslationKey, id: string, fallback: string): string {
  const table = t as unknown as Record<string, string | undefined>;
  return table[`${blockKey(id)}Title`] ?? fallback;
}

export function kidsBlockDescription(
  t: ViewerTranslationKey,
  id: string,
  fallback: string | undefined,
): string | undefined {
  const table = t as unknown as Record<string, string | undefined>;
  return table[`${blockKey(id)}Desc`] ?? fallback;
}

/** Replaces `{{name}}` placeholders in a translated string. */
export function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}
