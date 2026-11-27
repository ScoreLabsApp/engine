import { describe, expect, it } from 'vitest';

import type { MeasureTiming } from '../../audio/performance/types';
import {
  beatsSpanned,
  judgeStrike,
  nearestBeat,
} from '../../src/components/Conductor/conductorTiming';

/** Four bars of 4/4 at 120 BPM: two seconds a bar, half a second a beat. */
const timings: MeasureTiming[] = [0, 1, 2, 3].map((i) => ({
  measureIndex: i,
  startTime: i * 2,
  duration: 2,
  msPerQuarter: 500,
}));
const fourFour = () => 4;

describe('nearestBeat', () => {
  it('signs the offset: negative before the beat, positive after', () => {
    expect(nearestBeat(timings, 2.45, fourFour)?.offset).toBeCloseTo(-0.05);
    expect(nearestBeat(timings, 2.58, fourFour)?.offset).toBeCloseTo(0.08);
  });

  it('marks the first beat of a bar as the downbeat', () => {
    expect(nearestBeat(timings, 4.01, fourFour)).toMatchObject({
      isDownbeat: true,
      beatsInMeasure: 4,
    });
    expect(nearestBeat(timings, 4.51, fourFour)?.isDownbeat).toBe(false);
  });

  it('divides each bar by its own metre', () => {
    const threeFour = (m: number) => (m === 1 ? 3 : 4);
    // Bar 1 lasts 2 s in three beats, so its second beat falls at 2 + 2/3.
    expect(nearestBeat(timings, 2.67, threeFour)?.offset).toBeCloseTo(0.0033, 3);
  });

  it('falls back to the closest barline when no bar is near', () => {
    expect(nearestBeat(timings, 20, fourFour)).toMatchObject({ isDownbeat: true });
    expect(nearestBeat([], 1, fourFour)).toBeNull();
  });
});

describe('judgeStrike', () => {
  it('grades by distance from the beat, early or late alike', () => {
    expect(judgeStrike(-0.03)).toBe('PERFECT');
    expect(judgeStrike(0.1)).toBe('GREAT');
    expect(judgeStrike(-0.15)).toBe('GOOD');
    expect(judgeStrike(0.3)).toBe('MISS');
  });
});

describe('beatsSpanned', () => {
  it('reads a gap of about two beats as a beat left out, not a tempo halved', () => {
    // Waiting a beat for the orchestra to come in, at 500 ms a beat.
    expect(beatsSpanned(1000, 500)).toBe(2);
    expect(beatsSpanned(1060, 500)).toBe(2);
    expect(beatsSpanned(2000, 500)).toBe(4);
  });

  it('keeps a real change of tempo as one beat', () => {
    // Faster, a little slower, and much slower but not near two beats.
    expect(beatsSpanned(380, 500)).toBe(1);
    expect(beatsSpanned(650, 500)).toBe(1);
    expect(beatsSpanned(875, 500)).toBe(1);
  });

  it("is one beat when the music's beat is not known", () => {
    expect(beatsSpanned(1000, null)).toBe(1);
  });
});
