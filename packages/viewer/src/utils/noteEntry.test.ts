import { describe, expect, it } from 'vitest';

import { Score } from '../../models/Score';
import { Duration } from '../../models/types';
import { NoteSelection } from '../hooks/types';
import shortBarJson from './__fixtures__/shortBarScore.json';
import { findBarIssues, suggestedMeter } from './importReview';
import { enterNote, nextEntrySlot } from './noteEntry';

// Bar 0 is full (4 quarters in 4/4); bar 1 is short by two beats (2 quarters).
const SHORT = 1;
const FULL = 0;

const at = (measureIndex: number, noteIndex: number): NoteSelection => ({
  partIndex: 0,
  staffIndex: 0,
  measureIndex,
  noteIndex,
  voiceIndex: 0,
});

const bar = (score: Score, measureIndex: number) => score.parts[0].staves[0].measures[measureIndex];

const barTotal = (score: Score, measureIndex: number) =>
  bar(score, measureIndex).getTotalDuration(0, score.getTimeSignatureAt(measureIndex));

describe('entering notes into a short bar', () => {
  it('moves from its last note onto a silence that fills the missing beats', () => {
    const score = Score.fromJSON(shortBarJson as never);
    const last = bar(score, SHORT).voices[0].length - 1;

    const next = nextEntrySlot(score, at(SHORT, last));

    expect(next.sel).toMatchObject({ measureIndex: SHORT, noteIndex: last + 1 });
    expect(bar(next.score, SHORT).voices[0][last + 1].isRest).toBe(true);
    expect(barTotal(next.score, SHORT)).toBe(4);
  });

  it('keeps the bar full when a note fills part of a silence', () => {
    const score = Score.fromJSON(shortBarJson as never);
    const note = bar(score, SHORT).voices[0][0];
    const first = enterNote(score, at(SHORT, 1), note, Duration.Quarter, 0);
    const second = enterNote(first.score, first.cursor, note, Duration.Quarter, 0);

    expect(barTotal(second.score, SHORT)).toBe(4);
    expect(second.cursor.noteIndex).toBe(3);
    expect(bar(second.score, SHORT).voices[0][3].isRest).toBe(true);
  });

  it('leaves a full bar alone and moves on to the next bar', () => {
    const score = Score.fromJSON(shortBarJson as never);
    const last = bar(score, FULL).voices[0].length - 1;

    const next = nextEntrySlot(score, at(FULL, last));

    expect(next.sel).toMatchObject({ measureIndex: FULL + 1, noteIndex: 0 });
    expect(barTotal(next.score, FULL)).toBe(4);
  });
});

describe('fixing a short bar', () => {
  it('flags the short bar with how many beats it is missing', () => {
    const score = Score.fromJSON(shortBarJson as never);
    const issues = findBarIssues(score);

    expect(issues.find((i) => i.measureIndex === SHORT)?.beatsOff).toBe(-2);
  });

  it('suggests the meter its notes add up to', () => {
    const score = Score.fromJSON(shortBarJson as never);

    expect(suggestedMeter(score, SHORT)).toEqual({ beats: 2, beatType: 4 });
    expect(suggestedMeter(score, FULL)).toBeNull();
  });
});
