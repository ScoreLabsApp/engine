import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { enterNote, nextEntrySlot } from '../src/utils/noteEntry';

const rest = () => new NoteSet([new Note(Duration.Quarter, undefined, true)]);
const bar = () => [rest(), rest(), rest(), rest()];
const c5 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 5))]);

function emptyScore(bars: number): Score {
  return new Score('t', 'c', { fifths: 0 }, [
    new Part('P', [
      new Staff(
        Clef.Treble,
        Array.from({ length: bars }, () => new Measure([bar()])),
      ),
    ]),
  ]);
}

const at = (measureIndex: number, noteIndex: number) => ({
  partIndex: 0,
  staffIndex: 0,
  measureIndex,
  noteIndex,
  voiceIndex: 0,
});

/** Each bar's first voice as "duration[.][~]" for notes and "r:duration" for rests. */
function rhythm(score: Score): string[][] {
  return score.parts[0].staves[0].measures.map((m) =>
    m.voices[0].map((ns) =>
      ns.isRest
        ? `r:${ns.duration}`
        : `${ns.duration}${ns.dotCount ? '.' : ''}${ns.notes[0].tie ? '~' : ''}`,
    ),
  );
}

describe('enterNote', () => {
  it('uses the duration asked for, not the rest it lands on', () => {
    const { score, cursor } = enterNote(emptyScore(2), at(0, 0), c5, Duration.Eighth, 0);

    expect(rhythm(score)[0][0]).toBe(Duration.Eighth);
    expect(cursor).toMatchObject({ measureIndex: 0, noteIndex: 1 });
  });

  it('fills the rest of a whole-bar silence in place, without pushing later bars', () => {
    const wholeRest = () => [new NoteSet([new Note(Duration.Whole, undefined, true)])];
    const score = new Score('t', 'c', { fifths: 0 }, [
      new Part('P', [
        new Staff(Clef.Treble, [new Measure([wholeRest()]), new Measure([wholeRest()])]),
      ]),
    ]);

    const { score: entered } = enterNote(score, at(0, 0), c5, Duration.Quarter, 0);

    expect(entered.parts[0].staves[0].measures).toHaveLength(2);
    expect(rhythm(entered)).toEqual([
      [Duration.Quarter, `r:${Duration.Quarter}`, `r:${Duration.Half}`],
      [`r:${Duration.Whole}`],
    ]);
  });

  it('ties a note that outlasts the bar over the barline', () => {
    const { score, entered, cursor } = enterNote(emptyScore(2), at(0, 3), c5, Duration.Half, 0);

    expect(rhythm(score)[0][3]).toBe(`${Duration.Quarter}~`);
    expect(rhythm(score)[1][0]).toBe(Duration.Quarter);
    expect(entered).toMatchObject({ measureIndex: 0, noteIndex: 3 });
    expect(cursor).toMatchObject({ measureIndex: 1, noteIndex: 1 });
  });

  it('splits the overflow into notes that can be written', () => {
    // A whole note on beat 4: a quarter, then a dotted half in the next bar.
    const { score } = enterNote(emptyScore(2), at(0, 3), c5, Duration.Whole, 0);

    expect(rhythm(score)[0][3]).toBe(`${Duration.Quarter}~`);
    expect(rhythm(score)[1][0]).toBe(`${Duration.Half}.`);
  });

  it('adds a bar when the tie runs off the end of the score', () => {
    const { score, cursor } = enterNote(emptyScore(1), at(0, 3), c5, Duration.Half, 0);

    expect(score.parts[0].staves[0].measures).toHaveLength(2);
    expect(rhythm(score)[1][0]).toBe(Duration.Quarter);
    expect(cursor).toMatchObject({ measureIndex: 1, noteIndex: 1 });
  });

  it('cuts the note to the bar when ties over the barline are off', () => {
    const { score } = enterNote(emptyScore(2), at(0, 3), c5, Duration.Half, 0, {
      tieOverBarline: false,
    });

    expect(rhythm(score)[0][3]).toBe(Duration.Quarter);
    expect(rhythm(score)[1][0]).toBe(`r:${Duration.Quarter}`);
  });

  it('falls back to the rest duration when replacing a tuplet rest that cannot expand', () => {
    // Triplet: quarter note + eighth rest
    const quarterTupletNote = new NoteSet([
      new Note(
        Duration.Quarter,
        Pitch.fromNoteName('C', 4),
        false,
        0,
        undefined,
        undefined,
        [],
        undefined,
        undefined,
        undefined,
        {
          actual: 3,
          normal: 2,
          type: 'start',
        },
      ),
    ]);
    const eighthTupletRest = new NoteSet([
      new Note(
        Duration.Eighth,
        undefined,
        true,
        0,
        undefined,
        undefined,
        [],
        undefined,
        undefined,
        undefined,
        {
          actual: 3,
          normal: 2,
          type: 'stop',
        },
      ),
    ]);
    const remainingRests = [rest(), rest(), rest()];
    const customScore = new Score('t', 'c', { fifths: 0 }, [
      new Part('P', [
        new Staff(Clef.Treble, [
          new Measure([[quarterTupletNote, eighthTupletRest, ...remainingRests]]),
        ]),
      ]),
    ]);

    // When requested duration is Quarter, it exceeds the eighth tuplet slot.
    // enterNote should fall back to Eighth so the rest is replaced by an eighth note.
    const pitchedEighth = eighthTupletRest.withPitch(Pitch.fromNoteName('A', 4));
    const { score, cursor } = enterNote(customScore, at(0, 1), pitchedEighth, Duration.Quarter, 0);

    const replaced = score.parts[0].staves[0].measures[0].voices[0][1];
    expect(replaced.isRest).toBe(false);
    expect(replaced.duration).toBe(Duration.Eighth);
    expect(replaced.tuplet).toEqual({ actual: 3, normal: 2, type: 'stop' });
    expect(cursor).toMatchObject({ measureIndex: 0, noteIndex: 2 });
  });
});

describe('nextEntrySlot', () => {
  it('steps to the next item, then the next bar', () => {
    const score = emptyScore(2);

    expect(nextEntrySlot(score, at(0, 1)).sel).toMatchObject({ measureIndex: 0, noteIndex: 2 });
    expect(nextEntrySlot(score, at(0, 3)).sel).toMatchObject({ measureIndex: 1, noteIndex: 0 });
  });

  it('adds a bar past the end of the score', () => {
    const next = nextEntrySlot(emptyScore(1), at(0, 3));

    expect(next.score.parts[0].staves[0].measures).toHaveLength(2);
    expect(next.sel).toMatchObject({ measureIndex: 1, noteIndex: 0 });
  });
});
