import { describe, expect, it } from 'vitest';

import { mapAcrossTimings } from './retime';
import type { MeasureTiming } from './types';

const bars = (seconds: number): MeasureTiming[] =>
  [0, 1, 2].map((i) => ({
    measureIndex: i,
    startTime: i * seconds,
    duration: seconds,
    msPerQuarter: (seconds * 1000) / 4,
  }));

describe('mapAcrossTimings', () => {
  it('keeps the same place in the same bar at another speed', () => {
    // Half way through bar 2 at 2 s a bar is half way through it at 1.6 s a bar.
    expect(mapAcrossTimings(bars(2), bars(1.6), 3)).toBeCloseTo(2.4);
  });

  it('carries the handed-over notes just ahead of the playhead along with it', () => {
    // Notes reach 0.1 s past the playhead; faster, that gap shrinks with the bar.
    const playhead = mapAcrossTimings(bars(2), bars(1.6), 3)!;
    const handed = mapAcrossTimings(bars(2), bars(1.6), 3.1)!;
    expect(handed - playhead).toBeCloseTo(0.08);
  });

  it('gives null outside every bar', () => {
    expect(mapAcrossTimings(bars(2), bars(1.6), 7)).toBeNull();
  });

  it('maps a position inside a count-in proportionally to the new speed count-in', () => {
    const fromWithCountIn = bars(2).map((b) => ({ ...b, startTime: b.startTime + 2 }));
    const toWithCountIn = bars(1.5).map((b) => ({ ...b, startTime: b.startTime + 1.5 }));
    expect(mapAcrossTimings(fromWithCountIn, toWithCountIn, 1.0)).toBeCloseTo(0.75, 4);
  });
});
