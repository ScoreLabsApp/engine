import type { MeasureTiming } from '../../../audio/performance/types';

/** Beats in a bar, looked up per measure so a change of metre judges against the right grid. */
export type BeatsInMeasure = (measureIndex: number) => number;

export type StrikeAccuracy = 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS';

export interface NearestBeat {
  /** Seconds from the beat to the strike: negative when the strike came early. */
  offset: number;
  isDownbeat: boolean;
  beatsInMeasure: number;
}

/** Bars further than this from the strike are not searched for its beat. */
const SEARCH_WINDOW_SEC = 3;

/** Each beat falls at an even division of its bar, as the stage has always judged it. */
export function nearestBeat(
  timings: readonly MeasureTiming[],
  time: number,
  beatsAt: BeatsInMeasure,
): NearestBeat | null {
  let best: NearestBeat | null = null;

  for (const bar of timings) {
    if (
      bar.startTime + bar.duration < time - SEARCH_WINDOW_SEC ||
      bar.startTime > time + SEARCH_WINDOW_SEC
    ) {
      continue;
    }

    const beats = Math.max(1, beatsAt(bar.measureIndex));

    for (let b = 0; b < beats; b++) {
      const offset = time - (bar.startTime + (b / beats) * bar.duration);

      if (!best || Math.abs(offset) < Math.abs(best.offset)) {
        best = { offset, isDownbeat: b === 0, beatsInMeasure: beats };
      }
    }
  }
  if (best) return best;

  // Nothing near: judge against the closest barline, so a strike far from the music still scores.
  for (const bar of timings) {
    const offset = time - bar.startTime;

    if (!best || Math.abs(offset) < Math.abs(best.offset)) {
      best = { offset, isDownbeat: true, beatsInMeasure: 4 };
    }
  }
  return best;
}

export function judgeStrike(offsetSec: number): StrikeAccuracy {
  const distance = Math.abs(offsetSec);
  if (distance < 0.065) return 'PERFECT';
  if (distance < 0.125) return 'GREAT';
  if (distance < 0.2) return 'GOOD';
  return 'MISS';
}

/** How many recent beats the conducted tempo is taken from. */
export const TEMPO_MEMORY = 4;
/** A change this big, held for two beats in a row, is a new tempo rather than a stray tap. */
const TEMPO_CHANGE = 0.25;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Adds the gap between two beats (ms per beat) to the recent ones. One stray tap is outvoted
 * by the others; two taps in a row that agree on a clearly different tempo replace the history,
 * so a deliberate accelerando or slowing down is followed straight away.
 */
export function addBeatInterval(history: readonly number[], ms: number): number[] {
  if (history.length >= 2) {
    const usual = median(history);
    const last = history[history.length - 1];
    const change = (ms - usual) / usual;
    const lastChange = (last - usual) / usual;

    if (
      Math.abs(change) > TEMPO_CHANGE &&
      Math.abs(lastChange) > TEMPO_CHANGE &&
      Math.sign(change) === Math.sign(lastChange)
    ) {
      return [last, ms];
    }
  }
  return [...history, ms].slice(-TEMPO_MEMORY);
}

/** How close a gap must be to a whole number of the music's beats to count as beats left out. */
const SKIP_TOLERANCE = 0.1;
const MAX_SKIPPED_BEATS = 8;

/**
 * How many of the music's beats a gap between two strikes covers: 1 for the next beat, or more
 * when it is close to two, three... of them (waiting a beat for the orchestra to come in,
 * beating once a bar). Those are beats left out, not a tempo that suddenly halved.
 */
export function beatsSpanned(gapMs: number, musicBeatMs: number | null): number {
  if (!musicBeatMs || musicBeatMs <= 0) return 1;
  const beats = Math.round(gapMs / musicBeatMs);
  if (beats < 2 || beats > MAX_SKIPPED_BEATS) return 1;
  return Math.abs(gapMs / beats - musicBeatMs) / musicBeatMs <= SKIP_TOLERANCE ? beats : 1;
}

/** The beat length the recent taps agree on: the median once there are three to compare. */
export function steadyBeatMs(history: readonly number[]): number | null {
  if (history.length === 0) return null;
  if (history.length < 3) return history.reduce((a, b) => a + b, 0) / history.length;
  return median(history);
}

/** Taps asked for before the music comes in: one bar's beats, but never fewer than 2 (one tap has no tempo). */
export function countInBeats(beatsInBar: number): number {
  return Math.max(2, Math.round(beatsInBar));
}

/**
 * The bar playback will start in, for reading its beat length: the one at `time`, or the next
 * one if that is a pickup (shorter than the bar after it), whose beats are not the metre's.
 */
export function startingBar(timings: readonly MeasureTiming[], time: number): MeasureTiming | null {
  const i = timings.findIndex((t) => time < t.startTime + t.duration - 1e-6);
  if (i < 0) return timings[timings.length - 1] ?? null;
  const bar = timings[i];
  const next = timings[i + 1];
  return next && bar.duration < next.duration * 0.99 ? next : bar;
}

/**
 * The playback speed (percent) that makes the music's beat last `beatMs`, given how long a beat
 * of `bar` lasts now at `currentSpeed`. Bar timings are built at the current speed, so this
 * works the same in any metre or tempo marking.
 */
export function speedForBeat(
  bar: MeasureTiming,
  beatsInBar: number,
  currentSpeed: number,
  beatMs: number,
): number {
  const beatNowMs = (bar.duration * 1000) / Math.max(1, beatsInBar);
  return Math.max(10, Math.min(200, Math.round((currentSpeed * beatNowMs) / beatMs)));
}
