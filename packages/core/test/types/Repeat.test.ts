import { describe, expect, it } from 'vitest';

import { Volta, formatVoltaNumbers, voltaSpans } from '../../src/types/Repeat.js';

/**
 * A repeat ending is a span, but it is written as a pair of markers on barlines — which is
 * how MusicXML carries it and how the model stores it. Everything that draws one has to put
 * the span back together, and these are the shapes that come up.
 */
describe('voltaSpans', () => {
  const at = (index: number, volta: Volta): (Volta | undefined)[] => {
    const out: (Volta | undefined)[] = new Array(8).fill(undefined);
    out[index] = volta;
    return out;
  };

  const merge = (...entries: [number, Volta][]): (Volta | undefined)[] => {
    const out: (Volta | undefined)[] = new Array(8).fill(undefined);
    for (const [index, volta] of entries) out[index] = volta;
    return out;
  };

  it('covers the bars between a start and its stop', () => {
    const spans = voltaSpans(
      merge([1, { type: 'start', numbers: [1] }], [3, { type: 'stop', numbers: [1] }]),
    );

    expect(spans).toEqual([{ start: 1, end: 3, numbers: [1], placement: undefined, closed: true }]);
  });

  it('reads a one-bar ending marked `both` as a closed span of one bar', () => {
    const spans = voltaSpans(at(2, { type: 'both', numbers: [1] }));

    expect(spans).toEqual([{ start: 2, end: 2, numbers: [1], placement: undefined, closed: true }]);
  });

  it('treats `both` on top of an open span as MusicXML’s discontinue: no hook', () => {
    const spans = voltaSpans(
      merge([1, { type: 'start', numbers: [2] }], [3, { type: 'both', numbers: [2] }]),
    );

    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ start: 1, end: 3, closed: false });
  });

  it('ends an open span where the next ending begins, without a hook', () => {
    const spans = voltaSpans(
      merge([1, { type: 'start', numbers: [1] }], [3, { type: 'start', numbers: [2] }]),
    );

    expect(spans).toHaveLength(2);
    expect(spans[0]).toMatchObject({ start: 1, end: 2, closed: false });
    expect(spans[1]).toMatchObject({ start: 3, closed: false });
  });

  it('runs an unterminated ending to the last bar', () => {
    const spans = voltaSpans(at(6, { type: 'start', numbers: [2] }));

    expect(spans[0]).toMatchObject({ start: 6, end: 7, closed: false });
  });

  it('closes an unterminated ending before the next forward repeat, without a hook', () => {
    const repeatStarts = [false, false, false, true, false, false, false, false];
    const spans = voltaSpans(at(2, { type: 'start', numbers: [2] }), repeatStarts);

    expect(spans).toEqual([
      { start: 2, end: 2, numbers: [2], placement: undefined, closed: false },
    ]);
  });

  it('lets an ending that opens on a forward-repeat bar run on', () => {
    const repeatStarts = [false, false, true, false, false, false, false, false];
    const spans = voltaSpans(
      merge([2, { type: 'start', numbers: [1] }], [4, { type: 'stop', numbers: [1] }]),
      repeatStarts,
    );

    expect(spans[0]).toMatchObject({ start: 2, end: 4, closed: true });
  });

  it('keeps the placement the marker asked for', () => {
    const spans = voltaSpans(at(0, { type: 'both', numbers: [1], placement: 'below' }));

    expect(spans[0].placement).toBe('below');
  });

  it('returns nothing for a score with no endings', () => {
    expect(voltaSpans(new Array(4).fill(undefined))).toEqual([]);
  });
});

describe('formatVoltaNumbers', () => {
  it('writes a single ending with a full stop', () => {
    expect(formatVoltaNumbers([1])).toBe('1.');
  });

  it('abbreviates a consecutive run with an en dash', () => {
    expect(formatVoltaNumbers([1, 2])).toBe('1.–2.');
    expect(formatVoltaNumbers([1, 2, 3])).toBe('1.–3.');
  });

  it('lists numbers that are not consecutive', () => {
    expect(formatVoltaNumbers([1, 3])).toBe('1. 3.');
  });

  it('sorts before deciding', () => {
    expect(formatVoltaNumbers([2, 1])).toBe('1.–2.');
  });

  it('writes nothing for an unnumbered ending', () => {
    expect(formatVoltaNumbers([])).toBe('');
  });
});
