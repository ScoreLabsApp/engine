import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Pitch } from '../../src/models/Pitch.js';
import {
  courtesyAccidentalNotes,
  resolveMeasureAccidentals,
} from '../../src/models/accidentals.js';
import { Accidental } from '../../src/types/Accidental.js';
import { CourtesyAccidentalMode } from '../../src/types/AccidentalDisplay.js';
import { Duration } from '../../src/types/Duration.js';

/**
 * `RUL-A1`. *Behind Bars* recommends a reminder where a barline has quietly cancelled an
 * accidental, and where an accidental in one octave might be read into another. Both are a
 * house style, so they are asked for by mode and never printed unasked.
 */

/** step, alter, octave → a quarter note. */
const n = (step: number, alter: number, octave = 4) => {
  const semitone = [0, 2, 4, 5, 7, 9, 11][step] + alter;
  return new Note(Duration.Quarter, new Pitch((octave + 1) * 12 + semitone, step, alter, octave));
};

const barOf = (notes: Note[]) => new Measure([notes.map((note) => new NoteSet([note]))]);

const C = { fifths: 0 };

function decide(prev: Note[], bar: Note[], mode: CourtesyAccidentalMode) {
  const measure = barOf(bar);
  const context = { mode, previous: { measure: barOf(prev), keySignature: C } };
  const resolved = resolveMeasureAccidentals(measure, C, undefined, context);
  const courtesy = courtesyAccidentalNotes(measure, C, context);
  return {
    signs: bar.map((note) => resolved.get(note)),
    courtesy: bar.map((note) => courtesy.has(note)),
  };
}

describe('courtesy accidentals in the next bar', () => {
  it('prints nothing extra when the score asks for none', () => {
    const f = n(3, 0);
    const { signs, courtesy } = decide([n(3, 1)], [f], 'none');
    expect(signs).toEqual([null]);
    expect(courtesy).toEqual([false]);
  });

  it('reminds the reader that the barline cancelled the sharp', () => {
    const { signs, courtesy } = decide([n(3, 1)], [n(3, 0)], 'nextBar');
    expect(signs).toEqual([Accidental.Natural]);
    expect(courtesy).toEqual([true]);
  });

  it('reminds only once, on the first note of that letter and octave', () => {
    const { courtesy } = decide([n(3, 1)], [n(3, 0), n(3, 0)], 'nextBar');
    expect(courtesy).toEqual([true, false]);
  });

  it('leaves another octave alone: the accidental never governed it', () => {
    const { courtesy } = decide([n(3, 1, 4)], [n(3, 0, 5)], 'nextBar');
    expect(courtesy).toEqual([false]);
  });

  it('owes nothing when the note repeats the alteration, which prints anyway', () => {
    const { signs, courtesy } = decide([n(3, 1)], [n(3, 1)], 'nextBar');
    expect(signs).toEqual([Accidental.Sharp]);
    expect(courtesy).toEqual([false]);
  });

  it('respects a sign the source asked for outright', () => {
    const asked = n(3, 0).withAccidentalDisplay({ cautionary: false });
    const { courtesy } = decide([n(3, 1)], [asked], 'nextBar');
    expect(courtesy).toEqual([false]);
  });

  it('reminds after a tie carries the sharp over the barline', () => {
    const tiedIn = n(3, 1).copyWith({ tieSpans: [{ placement: 'stop', number: 1 }] });
    const { signs, courtesy } = decide([n(3, 1)], [tiedIn, n(3, 0)], 'nextBar');
    expect(signs).toEqual([null, Accidental.Natural]);
    expect(courtesy).toEqual([false, true]);
  });

  it('has nothing to say on the first bar of a piece', () => {
    const measure = barOf([n(3, 0)]);
    const courtesy = courtesyAccidentalNotes(measure, C, { mode: 'nextBar' });
    expect(courtesy.size).toBe(0);
  });
});

describe('courtesy accidentals across octaves', () => {
  it('reminds a note whose letter was altered in another octave earlier in the bar', () => {
    const { signs, courtesy } = decide([], [n(3, 1, 4), n(3, 0, 5)], 'nextBarAndOctaves');
    expect(signs).toEqual([Accidental.Sharp, Accidental.Natural]);
    expect(courtesy).toEqual([false, true]);
  });

  it('once said, holds for the rest of the bar', () => {
    const { courtesy } = decide([], [n(3, 1, 4), n(3, 0, 5), n(3, 0, 5)], 'nextBarAndOctaves');
    expect(courtesy).toEqual([false, true, false]);
  });

  it('is not given in the plain next-bar mode', () => {
    const { courtesy } = decide([], [n(3, 1, 4), n(3, 0, 5)], 'nextBar');
    expect(courtesy).toEqual([false, false]);
  });
});
