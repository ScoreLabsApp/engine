import {
  Clef,
  Duration,
  HairpinType,
  Measure,
  Note,
  NoteSet,
  Part,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { removeSpannerPartnersForNote, selectionAtOnsetAfterEdit } from '../src/utils/scoreUtils';

const quarter = () => new NoteSet([new Note(Duration.Quarter)]);

function scoreWith(notes: NoteSet[][]): Score {
  const staff = new Staff(
    Clef.Treble,
    notes.map((voice) => new Measure([voice])),
  );
  return new Score('t', 'c', { fifths: 0 }, [new Part('P', [staff])]);
}

const at = (measureIndex: number, noteIndex: number) => ({
  partIndex: 0,
  staffIndex: 0,
  measureIndex,
  noteIndex,
  voiceIndex: 0,
});

const hairpinAt = (score: Score, m: number, n: number) =>
  score.parts[0].staves[0].measures[m].voices[0][n].hairpin;

describe('removeSpannerPartnersForNote', () => {
  const cresc = (placement: 'start' | 'stop') => ({ type: HairpinType.Crescendo, placement });

  it('clears the stop when the start is deleted, across a barline', () => {
    const score = scoreWith([
      [quarter(), quarter(), quarter(), quarter().withHairpin(cresc('start'))],
      [quarter(), quarter().withHairpin(cresc('stop')), quarter(), quarter()],
    ]);

    const cleaned = removeSpannerPartnersForNote(score, at(0, 3));

    expect(hairpinAt(cleaned, 1, 1)).toBeUndefined();
  });

  it('clears the start when the stop is deleted', () => {
    const score = scoreWith([
      [
        quarter().withHairpin(cresc('start')),
        quarter().withHairpin(cresc('stop')),
        quarter(),
        quarter(),
      ],
    ]);

    const cleaned = removeSpannerPartnersForNote(score, at(0, 1));

    expect(hairpinAt(cleaned, 0, 0)).toBeUndefined();
  });

  it('leaves a neighbouring hairpin alone', () => {
    // Two hairpins back to back: deleting the first one's stop must not reach past
    // it to the second one's start.
    const score = scoreWith([
      [
        quarter().withHairpin(cresc('start')),
        quarter().withHairpin(cresc('stop')),
        quarter().withHairpin(cresc('start')),
        quarter().withHairpin(cresc('stop')),
      ],
    ]);

    const cleaned = removeSpannerPartnersForNote(score, at(0, 1));

    expect(hairpinAt(cleaned, 0, 0)).toBeUndefined();
    expect(hairpinAt(cleaned, 0, 2)?.placement).toBe('start');
    expect(hairpinAt(cleaned, 0, 3)?.placement).toBe('stop');
  });

  it('walks past a pedal change to find the release', () => {
    const score = scoreWith([
      [
        quarter().withPedal({ type: 'sustain', placement: 'start' }),
        quarter().withPedal({ type: 'sustain', placement: 'change' }),
        quarter().withPedal({ type: 'sustain', placement: 'stop' }),
        quarter(),
      ],
    ]);

    const cleaned = removeSpannerPartnersForNote(score, at(0, 0));

    expect(cleaned.parts[0].staves[0].measures[0].voices[0][2].pedal).toBeUndefined();
  });

  it('returns the same score when the note anchors nothing', () => {
    const score = scoreWith([[quarter(), quarter(), quarter(), quarter()]]);

    expect(removeSpannerPartnersForNote(score, at(0, 1))).toBe(score);
  });
});

describe('selectionAtOnsetAfterEdit', () => {
  it('lands on the rest that now covers the deleted note, even after rests merge', () => {
    const before = scoreWith([[quarter(), quarter(), quarter(), quarter()]]);
    // Deleting beats 3 and 4 leaves a half rest starting on beat 3.
    const after = scoreWith([
      [quarter(), quarter(), new NoteSet([new Note(Duration.Half, undefined, true)])],
    ]);

    expect(selectionAtOnsetAfterEdit(before, after, at(0, 3))).toMatchObject({ noteIndex: 2 });
    expect(selectionAtOnsetAfterEdit(before, after, at(0, 1))).toMatchObject({ noteIndex: 1 });
  });
});
