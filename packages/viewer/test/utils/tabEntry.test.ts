import { describe, expect, it } from 'vitest';

import { NoteSelection } from '../../src/hooks/types';
import {
  MULTI_DIGIT_WINDOW_MS,
  accumulateFretDigit,
  clampString,
  selectionKey,
} from '../../src/utils/tabEntry';

const at = (noteIndex: number, pitchIndex?: number): NoteSelection =>
  ({
    partIndex: 0,
    staffIndex: 0,
    measureIndex: 0,
    voiceIndex: 0,
    noteIndex,
    pitchIndex,
  }) as NoteSelection;

describe('accumulateFretDigit', () => {
  it('takes a single digit as the fret', () => {
    const { fret } = accumulateFretDigit(7, at(0), null, 24, 1000);
    expect(fret).toBe(7);
  });

  it('joins two digits typed quickly on the same note', () => {
    const first = accumulateFretDigit(1, at(0), null, 24, 1000);
    expect(first.fret).toBe(1);

    const second = accumulateFretDigit(2, at(0), first.buffer, 24, 1200);
    expect(second.fret).toBe(12);
  });

  it('starts over once the window has passed', () => {
    const first = accumulateFretDigit(1, at(0), null, 24, 1000);
    const second = accumulateFretDigit(
      2,
      at(0),
      first.buffer,
      24,
      1000 + MULTI_DIGIT_WINDOW_MS + 1,
    );
    expect(second.fret).toBe(2);
  });

  it('starts over when the second digit lands on a different note', () => {
    const first = accumulateFretDigit(1, at(0), null, 24, 1000);
    const second = accumulateFretDigit(2, at(1), first.buffer, 24, 1100);
    expect(second.fret).toBe(2);
  });

  it('starts over when the two digits would exceed the neck', () => {
    // 9 then 9 would be fret 99; the second press means fret 9 again.
    const first = accumulateFretDigit(9, at(0), null, 24, 1000);
    const second = accumulateFretDigit(9, at(0), first.buffer, 24, 1100);
    expect(second.fret).toBe(9);
  });

  it('allows two digits up to the instrument maximum', () => {
    const first = accumulateFretDigit(2, at(0), null, 24, 1000);
    expect(accumulateFretDigit(4, at(0), first.buffer, 24, 1100).fret).toBe(24);
    // 25 is past the top fret, so the second press starts a new number instead.
    expect(accumulateFretDigit(5, at(0), first.buffer, 24, 1100).fret).toBe(5);
  });

  it('handles a leading zero as plain fret 0', () => {
    const first = accumulateFretDigit(0, at(0), null, 24, 1000);
    expect(first.fret).toBe(0);
    // 0 then 5 is fret 5, not fret 05 → 5 either way, but the buffer must not stick at 0.
    const second = accumulateFretDigit(5, at(0), first.buffer, 24, 1100);
    expect(second.fret).toBe(5);
  });

  it('distinguishes notes of a chord by pitch index', () => {
    expect(selectionKey(at(0, 0))).not.toBe(selectionKey(at(0, 1)));
  });
});

describe('clampString', () => {
  it('keeps a string inside the instrument', () => {
    expect(clampString(0, 6)).toBe(1);
    expect(clampString(7, 6)).toBe(6);
    expect(clampString(3, 6)).toBe(3);
  });
});
