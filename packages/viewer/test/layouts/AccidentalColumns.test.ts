import { Accidental, Duration, Note, Pitch } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { packAccidentalColumns } from '../../layouts/NoteLayout';

/**
 * The columns a chord's accidentals are set in, and how far apart.
 *
 * The signs are centred on the column offsets, so two neighbouring columns have to stand half of
 * each sign's width apart. Stepping only the second sign's width left Liszt's sharp and natural,
 * a sixth apart in two voices, a tenth of a space inside one another.
 */
describe('accidental columns', () => {
  const item = (midi: number, staffPosition: number, sign: Accidental) => ({
    staffPosition,
    note: new Note(Duration.Quarter, new Pitch(midi)),
    resolvedAccidental: sign,
  });

  it('sets a sharp and a natural a sixth apart in two columns, clear of each other', () => {
    const sharp = item(73, 1, Accidental.Sharp);
    const natural = item(64, -4, Accidental.Natural);
    const { columnOf, columnOffsets } = packAccidentalColumns([sharp, natural]);

    const [first, second] = [columnOf.get(sharp)!, columnOf.get(natural)!];
    expect(first).not.toBe(second);

    // The inner column's sign, the outer one's, and the step between their centres.
    const inner = columnOffsets[Math.min(first, second)];
    const step = columnOffsets[Math.max(first, second)] - inner;
    const onlyNatural = packAccidentalColumns([natural]).columnOffsets[0];
    const onlySharp = packAccidentalColumns([sharp]).columnOffsets[0];

    expect(step).toBeGreaterThanOrEqual((onlyNatural + onlySharp) / 2 - 1e-9);
  });
});
