import { describe, expect, it } from 'vitest';

import type { MeasureTiming } from '../../audio/performance/types';
import {
  addBeatInterval,
  countInBeats,
  speedForBeat,
  startingBar,
  steadyBeatMs,
} from '../../src/components/Conductor/conductorTiming';

function bar(measureIndex: number, startTime: number, duration: number): MeasureTiming {
  return { measureIndex, startTime, duration, msPerQuarter: 500 };
}

function taps(intervals: number[]): number[] {
  return intervals.reduce<number[]>((history, ms) => addBeatInterval(history, ms), []);
}

describe('conducted tempo', () => {
  it('outvotes a single stray tap', () => {
    const history = taps([500, 505, 495, 380]);
    expect(steadyBeatMs(history)).toBeCloseTo(500, -1);
  });

  it('follows a deliberate change once two beats agree on it', () => {
    const history = taps([500, 500, 500, 360, 365]);
    expect(history).toEqual([360, 365]);
    expect(steadyBeatMs(history)).toBeCloseTo(362.5);
  });

  it('remembers only the last few beats', () => {
    expect(taps([500, 510, 490, 500, 505, 495])).toHaveLength(4);
  });

  it('has no tempo before any beat', () => {
    expect(steadyBeatMs([])).toBeNull();
  });
});

describe('count-in', () => {
  it('asks for one bar of beats, and never fewer than two', () => {
    expect(countInBeats(4)).toBe(4);
    expect(countInBeats(3)).toBe(3);
    expect(countInBeats(2)).toBe(2);
    expect(countInBeats(1)).toBe(2);
    expect(countInBeats(5)).toBe(5);
    expect(countInBeats(6)).toBe(6);
    expect(countInBeats(12)).toBe(12);
  });

  it('reads the beat from the first full bar, not a pickup', () => {
    const timings = [bar(0, 0, 0.5), bar(1, 0.5, 2), bar(2, 2.5, 2)];
    expect(startingBar(timings, 0)?.measureIndex).toBe(1);
    expect(startingBar(timings, 2.6)?.measureIndex).toBe(2);
  });
});

describe('speedForBeat', () => {
  // A 4/4 bar lasting 2 s at 100%: a beat is 500 ms (120 to the minute).
  const fourFour = bar(0, 0, 2);

  it('speeds up when the beat is tapped faster', () => {
    expect(speedForBeat(fourFour, 4, 100, 400)).toBe(125);
  });

  it('accounts for the speed the timings were built at', () => {
    // At 50% the bar lasts 4 s; tapping 500 ms beats asks for the written tempo.
    expect(speedForBeat(bar(0, 0, 4), 4, 50, 500)).toBe(100);
  });

  it("stays within the player's range", () => {
    expect(speedForBeat(fourFour, 4, 100, 100)).toBe(200);
    expect(speedForBeat(fourFour, 4, 100, 10_000)).toBe(10);
  });
});
