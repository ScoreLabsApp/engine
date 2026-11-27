import { describe, expect, it } from 'vitest';

import { penAlternatives } from './penAlternatives';
import type { PenNote, Recognition } from './recognize';

const note = (extra: Partial<PenNote> = {}): PenNote => ({
  kind: 'note',
  x: 0,
  headX: 5,
  positions: [0],
  filled: true,
  stem: true,
  flags: 0,
  dots: 0,
  ...extra,
});

const reading = (
  symbols: PenNote[],
  alternatives: Recognition['alternatives'] = [],
): Recognition => ({
  symbols,
  scratches: [],
  ties: [],
  unknown: [],
  alternatives,
  marks: [],
});

describe('penAlternatives', () => {
  it('offers the other length a single note is most often mistaken for', () => {
    const alts = penAlternatives(reading([note()]));
    expect(alts.map((a) => a.kind)).toEqual(['duration', 'duration']);
    expect(alts[0].symbols[0]).toMatchObject({ filled: false, stem: true });
    expect(alts[1].symbols[0]).toMatchObject({ flags: 1 });
  });

  it('offers the step above or below for a head between a line and a space', () => {
    const alts = penAlternatives(
      reading([note({ positions: [2], ambiguous: [{ position: 2, other: 3 }] }), note()]),
    );
    expect(alts).toHaveLength(1);
    expect(alts[0]).toMatchObject({ kind: 'pitch', index: 0 });
    expect(alts[0].symbols[0]).toMatchObject({ positions: [3] });
  });

  it('puts the reading without the sign first', () => {
    const plain = [note({ x: -20 }), note()];
    const alts = penAlternatives(
      reading([note({ accidentals: [{ position: 0, sign: 'sharp' }] })], [plain]),
    );
    expect(alts[0]).toMatchObject({ kind: 'without-sign', sign: 'sharp', symbols: plain });
    expect(alts.length).toBeLessThanOrEqual(3);
  });
});
