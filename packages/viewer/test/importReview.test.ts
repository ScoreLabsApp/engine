import {
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Score,
  Staff,
  TimeSignature,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import {
  barCheckId,
  findBarIssues,
  formatBeatsOff,
  trimBarToMeter,
} from '../src/utils/importReview';

const quarters = (n: number): NoteSet[] =>
  Array.from({ length: n }, () => new NoteSet([new Note(Duration.Quarter)]));

const scoreOf = (bars: NoteSet[][], ts: TimeSignature = { beats: 4, beatType: 4 }): Score => {
  const staff = new Staff(
    Clef.Treble,
    bars.map((v) => new Measure([v])),
  );
  return new Score('T', 'C', { fifths: 0 }, [new Part('P', [staff])]).setInitialTimeSignature(ts);
};

describe('findBarIssues', () => {
  it('flags bars that do not add up to the meter, with how far off they are', () => {
    const score = scoreOf([quarters(4), quarters(5), quarters(3)]);
    expect(findBarIssues(score)).toEqual([
      { measureIndex: 1, beatsOff: 1, lowConfidence: false },
      { measureIndex: 2, beatsOff: -1, lowConfidence: false },
    ]);
  });

  it("counts in the meter's own beats", () => {
    const eighths = (n: number) =>
      Array.from({ length: n }, () => new NoteSet([new Note(Duration.Eighth)]));
    const score = scoreOf([eighths(7)], { beats: 6, beatType: 8 });
    expect(findBarIssues(score)[0].beatsOff).toBe(1);
  });

  it('flags low-confidence bars until they are marked as checked', () => {
    const score = scoreOf([quarters(4), quarters(4), quarters(4)]);
    const confidence = [0.9, 0.2, null];
    expect(findBarIssues(score, { confidence })).toEqual([
      { measureIndex: 1, beatsOff: null, lowConfidence: true },
    ]);

    const checked = new Set([barCheckId(score, 1)!]);
    expect(findBarIssues(score, { confidence, checked })).toEqual([]);
  });

  it('keeps a wrong-length bar flagged even once checked', () => {
    const score = scoreOf([quarters(3)]);
    const checked = new Set([barCheckId(score, 0)!]);
    expect(findBarIssues(score, { confidence: [0.1], checked })).toEqual([
      { measureIndex: 0, beatsOff: -1, lowConfidence: false },
    ]);
  });
});

describe('formatBeatsOff', () => {
  it('writes beats with a sign and vulgar fractions', () => {
    expect(formatBeatsOff(1.5)).toBe('+1½');
    expect(formatBeatsOff(-0.25)).toBe('−¼');
    expect(formatBeatsOff(2)).toBe('+2');
    expect(formatBeatsOff(0.3)).toBe('+0.3');
  });
});

describe('trimBarToMeter', () => {
  it('trims an overfull bar down to the active time signature while preserving pitched notes over excess rests', () => {
    const restQuarter = new NoteSet([new Note(Duration.Quarter, undefined, true)]);
    const pitchedQuarters = quarters(4);
    const overfullBar = [
      pitchedQuarters[0],
      pitchedQuarters[1],
      restQuarter,
      pitchedQuarters[2],
      pitchedQuarters[3],
    ];
    const score = scoreOf([overfullBar]);

    expect(findBarIssues(score)).toEqual([{ measureIndex: 0, beatsOff: 1, lowConfidence: false }]);

    const trimmed = trimBarToMeter(score, 0);
    expect(findBarIssues(trimmed)).toEqual([]);
    const remaining = trimmed.parts[0].staves[0].measures[0].voices[0];
    expect(remaining).toHaveLength(4);
    expect(remaining.every((ns) => !ns.isRest)).toBe(true);
  });
});
