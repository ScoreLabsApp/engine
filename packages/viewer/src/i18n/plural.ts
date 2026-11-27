/**
 * Picks the singular or plural template for a count, using the language's own plural rule
 * (`Intl.PluralRules`): English and Catalan treat only 1 as singular, French treats 0 and 1 as
 * singular. Translation tables keep the singular as a `…One` key next to the plural one.
 */
export function pickPlural(language: string, count: number, one: string, other: string): string {
  return new Intl.PluralRules(language).select(count) === 'one' ? one : other;
}
