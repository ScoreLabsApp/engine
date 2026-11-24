import { Duration, Measure, Note, NoteSet, Pitch } from '@scorelabs/core';
import type { MusicBlock } from '@scorelabs/core/types/MusicBlock';
import { describe, expect, it } from 'vitest';

import {
  blockSignaturesAtOffset,
  getBlockPitchRange,
  getTransposeBounds,
  measureSignature,
} from '../../src/utils/kidsGridCompiler';

function makeBlock(midis: number[]): MusicBlock {
  const m = new Measure([
    midis.map((midi) => new NoteSet([new Note(Duration.Quarter, new Pitch(midi))])),
  ]);
  return {
    id: 'test-block',
    title: 'Test Block',
    category: 'melody',
    mood: 'happy',
    color: '#4A90D9',
    key: 'C',
    timeSignature: '4/4',
    measures: [m.toJSON()],
  };
}

describe('kidsGridCompiler pure helpers', () => {
  it('computes deterministic measure signatures and reflects transposition offsets', () => {
    const block = makeBlock([60, 64, 67]);
    const sig0 = blockSignaturesAtOffset(block, 0);
    const sigUp2 = blockSignaturesAtOffset(block, 2);

    expect(sig0).toHaveLength(1);
    expect(sig0[0]).toContain('60');
    expect(sigUp2[0]).toContain('62');
    expect(sig0[0]).not.toBe(sigUp2[0]);

    const m = Measure.fromJSON(block.measures[0]);
    expect(measureSignature(m)).toBe(sig0[0]);
  });

  it('computes pitch range and clamps transpose bounds to MIDI 0..127', () => {
    const lowBlock = makeBlock([12, 24]);
    expect(getBlockPitchRange(lowBlock)).toEqual({ min: 12, max: 24 });
    expect(getTransposeBounds(lowBlock, 60)).toEqual({ min: -12, max: 60 });

    const highBlock = makeBlock([110, 120]);
    expect(getTransposeBounds(highBlock, 60)).toEqual({ min: -60, max: 7 });
  });
});
