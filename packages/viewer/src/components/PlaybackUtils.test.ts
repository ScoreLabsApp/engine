import { describe, expect, it } from 'vitest';

import { MeasureTiming } from '../../audio/AudioPlayer';
import { measureTimeAt } from '../../audio/performance/timeline';
import { MeasureLayout } from '../../layouts';
import { CursorMeasure, cursorMeasureOf, playbackCursorX, timingIndexAt } from './PlaybackUtils';

// A bar of a minim and two crotchets at 120 bpm: the notes sound at 0s, 1s and 1.5s.
const bar: CursorMeasure = {
  x: 50,
  width: 250,
  top: 0,
  bottom: 100,
  columns: [
    { onset: 0, x: 100 },
    { onset: 2, x: 200 },
    { onset: 3, x: 250 },
    { onset: 4, x: 290 },
  ],
};
const timing: MeasureTiming = { measureIndex: 0, startTime: 0, duration: 2, msPerQuarter: 500 };

describe('playbackCursorX', () => {
  it('stands on each note column at the moment that note sounds', () => {
    expect(playbackCursorX(bar, timing, 0)).toBe(100);
    expect(playbackCursorX(bar, timing, 1)).toBe(200);
    expect(playbackCursorX(bar, timing, 1.5)).toBe(250);
  });

  it('crosses a long note slowly and a short one quickly', () => {
    // Half way through the minim, then half way through the first crotchet.
    expect(playbackCursorX(bar, timing, 0.5)).toBe(150);
    expect(playbackCursorX(bar, timing, 1.25)).toBe(225);
  });

  it('heads for the next bar’s first note when it follows on the same line', () => {
    const next: CursorMeasure = { ...bar, x: 300, columns: [{ onset: 0, x: 330 }] };
    expect(playbackCursorX(bar, timing, 1.75, next)).toBe(290);
    expect(playbackCursorX(bar, timing, 2, next)).toBe(330);
  });

  it('heads for its own end when the next bar is on another line', () => {
    const next: CursorMeasure = { ...bar, x: 50, top: 200, columns: [{ onset: 0, x: 100 }] };
    expect(playbackCursorX(bar, timing, 1.75, next)).toBe(270);
    expect(playbackCursorX(bar, timing, 2, next)).toBe(290);
  });

  it('crosses a held note for as long as it is held', () => {
    // A fermata on the minim holds the music one second more before the crotchets.
    const held: MeasureTiming = { ...timing, duration: 3, holds: [{ quarter: 2, sec: 1 }] };
    expect(playbackCursorX(bar, held, 1)).toBe(150);
    expect(playbackCursorX(bar, held, 2)).toBe(200);
    expect(playbackCursorX(bar, held, 2.5)).toBe(250);
  });

  it('reaches a swung offbeat when it sounds, not where it is written', () => {
    const eighths: CursorMeasure = {
      ...bar,
      columns: [
        { onset: 0, x: 100 },
        { onset: 0.5, x: 150 },
        { onset: 1, x: 200 },
      ],
    };
    const swung: MeasureTiming = { ...timing, duration: 0.5, swing: true };
    // The offbeat lands two thirds of the way through the beat.
    expect(playbackCursorX(eighths, swung, 1 / 3)).toBeCloseTo(150);
    expect(playbackCursorX(eighths, swung, 0.25)).toBeCloseTo(137.5);
  });

  it('only ever moves forward', () => {
    let previous = -Infinity;

    for (let t = -0.1; t <= 2.1; t += 0.01) {
      const x = playbackCursorX(bar, timing, t);
      expect(x).toBeGreaterThanOrEqual(previous);
      previous = x;
    }
  });

  it('falls back to crossing the whole bar evenly when it has no columns', () => {
    const plain: CursorMeasure = { ...bar, columns: [] };
    expect(playbackCursorX(plain, timing, 1)).toBe(175);
  });
});

describe('measureTimeAt', () => {
  it('counts a hold from the moment the music moves on', () => {
    const held: MeasureTiming = { ...timing, duration: 3, holds: [{ quarter: 2, sec: 1 }] };
    expect(measureTimeAt(held, 1.99)).toBeCloseTo(0.995);
    expect(measureTimeAt(held, 2)).toBe(2);
    expect(measureTimeAt(held, 4)).toBe(3);
  });

  it('includes expressive rubato shifts on note columns so cursor aligns with rubato note onsets', () => {
    const withRubato: MeasureTiming = {
      ...timing,
      rubatoShifts: [{ atSec: 1.0, shiftSec: 0.035 }],
    };
    expect(measureTimeAt(withRubato, 2)).toBeCloseTo(1.035);
    expect(playbackCursorX(bar, withRubato, 1.035)).toBeCloseTo(200);
  });
});

describe('cursorMeasureOf', () => {
  it('places note columns to the left of the notehead and keeps bar-end column intact', () => {
    const ml = {
      x: 50,
      width: 250,
      onsetColumns: [
        { onset: 0, x: 100 },
        { onset: 2, x: 200 },
        { onset: 4, x: 300 },
      ],
    } as unknown as MeasureLayout;
    const cm = cursorMeasureOf(ml, 10, 90, 10);
    // 0.59 (half notehead) + 0.22 (clearance) = 0.81 staff spaces = 8.1px at staffSpace=10
    expect(cm.columns[0].x).toBeCloseTo(100 - 8.1);
    expect(cm.columns[1].x).toBeCloseTo(200 - 8.1);
    expect(cm.columns[2].x).toBe(300);
  });
});

describe('timingIndexAt', () => {
  const timings: MeasureTiming[] = [0, 2, 4].map((startTime, measureIndex) => ({
    measureIndex,
    startTime,
    duration: 2,
    msPerQuarter: 500,
  }));

  it('finds the bar that has most recently started, from any hint', () => {
    expect(timingIndexAt(timings, 0)).toBe(0);
    expect(timingIndexAt(timings, 3, 0)).toBe(1);
    expect(timingIndexAt(timings, 5, 0)).toBe(2);
    expect(timingIndexAt(timings, 1, 2)).toBe(0);
    expect(timingIndexAt([], 1)).toBe(-1);
  });
});
