export interface PartLike {
  id?: string;
  name?: string;
  instrument?: { name?: string } | null;
}

const GENERIC_PART_RE = /^part(\s*\d+)?$/i;
const PIANO_SYNONYM_RE = /^(piano|klavier|pianoforte|grand piano|acoustic grand piano)$/i;

function baseLabelForPart(part: PartLike, index: number, fallbackWord: string): string {
  const rawName = (part.name || '').trim();
  const instName = (part.instrument?.name || '').trim();

  if (rawName && !GENERIC_PART_RE.test(rawName)) {
    return rawName;
  }
  if (instName && !GENERIC_PART_RE.test(instName)) {
    return instName;
  }
  return `${fallbackWord} ${index + 1}`;
}

/**
 * Produces distinct, human-readable labels for part chips and menus:
 * - Generic names ("Part", "Part 1") fall back to the instrument name or numbered part.
 * - Cross-language piano synonyms in the same score ("Piano" + "Klavier") normalize to "Piano 1" / "Piano 2".
 * - Duplicate names ("Piano" + "Piano") are disambiguated with 1-based numbers.
 */
export function formatPartLabels(parts: readonly PartLike[], fallbackWord = 'Part'): string[] {
  if (parts.length === 0) return [];

  const rawLabels = parts.map((p, i) => baseLabelForPart(p, i, fallbackWord));

  // Normalize mixed-language piano synonyms when multiple parts are all pianos (e.g. "Piano" & "Klavier")
  const pianoCount = rawLabels.filter((l) => PIANO_SYNONYM_RE.test(l)).length;
  const normalized =
    pianoCount >= 2 ? rawLabels.map((l) => (PIANO_SYNONYM_RE.test(l) ? 'Piano' : l)) : rawLabels;

  // Count duplicates (case-insensitive)
  const totals = new Map<string, number>();

  for (const label of normalized) {
    const key = label.toLowerCase();
    totals.set(key, (totals.get(key) ?? 0) + 1);
  }

  const seen = new Map<string, number>();
  return normalized.map((label) => {
    const key = label.toLowerCase();
    if ((totals.get(key) ?? 0) <= 1) return label;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return `${label} ${count}`;
  });
}
