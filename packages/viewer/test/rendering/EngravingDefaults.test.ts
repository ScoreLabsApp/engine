import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { BRAVURA_FONT_VERSION, ENGRAVING_DEFAULTS } from '../../rendering/glyphs/engravingDefaults';
import { MUSIC_FONT_FAMILY } from '../../rendering/glyphs/smufl';

/**
 * The generated engraving defaults against the metadata they came from.
 *
 * `engravingDefaults.ts` exists because the metadata is a megabyte and the renderer wants 27
 * numbers out of it — see `vendor/README.md`. A generated copy is a second source of truth
 * unless something checks it, and this is that something: edit one without the other and this
 * says so, rather than the page quietly drawing beams at the wrong weight.
 */
describe('engraving defaults', () => {
  const metadata = JSON.parse(
    readFileSync(join(import.meta.dirname, '../../vendor/bravura_metadata.json'), 'utf8'),
  ) as { fontName: string; fontVersion: number; engravingDefaults: Record<string, unknown> };

  it('was generated from the vendored metadata', () => {
    expect(BRAVURA_FONT_VERSION).toBe(metadata.fontVersion);
    expect(metadata.fontName).toBe(MUSIC_FONT_FAMILY);
  });

  it('carries every numeric default the metadata declares, and no others', () => {
    const fromMetadata = Object.entries(metadata.engravingDefaults)
      .filter(([, value]) => typeof value === 'number')
      .map(([key]) => key)
      .sort();

    expect(Object.keys(ENGRAVING_DEFAULTS).sort()).toEqual(fromMetadata);
  });

  it('agrees with the metadata on every value', () => {
    for (const [key, value] of Object.entries(ENGRAVING_DEFAULTS)) {
      expect(value, key).toBe(metadata.engravingDefaults[key]);
    }
  });

  it('is expressed in staff spaces, so every value is a small positive multiple', () => {
    // A thickness of 0.13 means 0.13 of a staff space. Anything at page-pixel scale here would
    // mean the generator had picked up the wrong units, which is silent until a beam is drawn
    // fifty times too thick.
    for (const [key, value] of Object.entries(ENGRAVING_DEFAULTS)) {
      expect(value, key).toBeGreaterThan(0);
      expect(value, key).toBeLessThan(2);
    }
  });
});
