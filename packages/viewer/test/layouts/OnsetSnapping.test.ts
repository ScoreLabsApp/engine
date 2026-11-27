import { describe, expect, it } from 'vitest';

import { onsetSnapper, registerColumnOnsets } from '../../layouts/LayoutUtils';
import type { Measure } from '../../models/types';

/** A bar of voices given as their notes' durations in quarters. */
const bar = (...voices: number[][]): Measure =>
  ({
    voices: voices.map((v) => v.map((d) => ({ getDurationValue: () => d }))),
  }) as unknown as Measure;

/**
 * One moment written inexactly is one column. The library's Moonlight Sonata writes its triplets
 * as a semiquaver, a 64th and a 256th, so voices that should meet on the beat land a hair apart.
 */
describe('onsetSnapper', () => {
  it("moves one voice's onset onto another voice's simpler one when they are a 256th apart", () => {
    const snap = onsetSnapper(bar([0.25, 0.0625, 0.015625, 1], [1 / 3, 1]));
    expect(snap(0.328125)).toBeCloseTo(1 / 3, 6);
    expect(snap(1 / 3)).toBeCloseTo(1 / 3, 6);
  });

  it('never merges two onsets of one voice: its fast notes are notes', () => {
    const snap = onsetSnapper(bar([0.25, 0.0625, 0.015625, 0.015625, 1]));
    expect(snap(0.3125)).toBeCloseTo(0.3125, 6);
    expect(snap(0.328125)).toBeCloseTo(0.328125, 6);
  });

  it('joins only the nearest onset of a voice that has a 256th of its own in the cluster', () => {
    // Voice 1 plays at 0.9792 and 0.9948 (a 256th apart); voice 2 is on the beat.
    const snap = onsetSnapper(bar([0.9792, 0.0156, 1], [1, 1]));
    expect(snap(0.9948)).toBeCloseTo(1, 6);
    expect(snap(0.9792)).toBeCloseTo(0.9792, 4);
  });

  it('snaps across the staves of a column', () => {
    const upper = bar([0.9948, 1]);
    const lower = bar([1, 1]);
    registerColumnOnsets([upper, lower]);
    expect(onsetSnapper(upper)(0.9948)).toBeCloseTo(1, 6);
  });
});
