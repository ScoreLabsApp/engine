import type { ScoreJSON } from '../../models/Score';

/**
 * Which bars a student changed in their copy of an assignment, so the teacher reviewing it
 * can see where to look.
 *
 * Bars are matched by index, never by uuid: a score loaded from MusicXML gets fresh uuids on
 * every load, so two copies of the same music would never match by id (the same reason review
 * marks are anchored by bar index).
 */

/** Keys that identify an object rather than describe the music. */
const IDENTITY_KEYS = new Set(['id', 'uuid']);

/** A stable string for a JSON value, without identity keys and with object keys sorted. */
function fingerprint(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(fingerprint).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([key, v]) => !IDENTITY_KEYS.has(key) && v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, v]) => `${JSON.stringify(key)}:${fingerprint(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/** One fingerprint per bar index, joining every staff of every part at that bar. */
function barFingerprints(score: ScoreJSON): string[] {
  const bars: string[][] = [];
  score.parts.forEach((part, partIndex) => {
    part.staves.forEach((staff, staffIndex) => {
      staff.measures.forEach((measure, measureIndex) => {
        (bars[measureIndex] ??= []).push(`${partIndex}.${staffIndex}:${fingerprint(measure)}`);
      });
    });
  });
  return Array.from(bars, (staves) => (staves ?? []).join('|'));
}

/**
 * Indices of the bars that differ between the original and the edited score, including bars
 * added at the end. Bars deleted from the end have nowhere to be shown, so they are left out.
 */
export function changedMeasureIndices(original: ScoreJSON, edited: ScoreJSON): number[] {
  const before = barFingerprints(original);
  const after = barFingerprints(edited);
  const changed: number[] = [];

  for (let i = 0; i < after.length; i++) {
    if (before[i] !== after[i]) changed.push(i);
  }

  return changed;
}
