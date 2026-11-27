/**
 * Generate `rendering/glyphs/engravingDefaults.ts` from the vendored Bravura metadata.
 *
 *   npx tsx scripts/generate-engraving-defaults.ts
 *
 * The metadata is a megabyte and the renderer needs 27 numbers from it, so the numbers are
 * lifted into a module rather than the file being imported — see `vendor/README.md`. This is
 * what keeps the two from being independently hand-maintained; `EngravingDefaults.test.ts`
 * fails if they stop agreeing.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const metadataPath = join(here, '../vendor/bravura_metadata.json');
const outPath = join(here, '../rendering/glyphs/engravingDefaults.ts');

interface Metadata {
  fontName: string;
  fontVersion: number;
  engravingDefaults: Record<string, number | number[]>;
}

const metadata = JSON.parse(readFileSync(metadataPath, 'utf8')) as Metadata;
const entries = Object.entries(metadata.engravingDefaults)
  .filter(([, value]) => typeof value === 'number')
  .sort(([a], [b]) => a.localeCompare(b));

const body = entries.map(([key, value]) => `  ${key}: ${value},`).join('\n');

const file = `/**
 * Bravura's own engraving defaults, in staff spaces.
 *
 * GENERATED — do not edit. Run \`npx tsx scripts/generate-engraving-defaults.ts\` after
 * changing the vendored metadata, and see \`vendor/README.md\` for why this file exists
 * separately from it.
 *
 * These are the weights of the things that are *not* glyphs: a beam, a stem, a staff line, a
 * barline are rectangles the renderer draws, so no amount of measuring the font reaches them.
 * The font declares what they should be, which is the alternative to tuning them by eye.
 *
 * Every value is a multiple of one staff space, so a renderer multiplies by \`staffLineSpacing\`
 * — the same unit \`LayoutConfig\`'s own multipliers use.
 */
export const BRAVURA_FONT_VERSION = ${metadata.fontVersion};

export interface EngravingDefaults {
${entries.map(([key]) => `  ${key}: number;`).join('\n')}
}

export const ENGRAVING_DEFAULTS: EngravingDefaults = {
${body}
};
`;

writeFileSync(outPath, file);
console.log(
  `wrote ${entries.length} engraving defaults from ${metadata.fontName} ${metadata.fontVersion}`,
);
