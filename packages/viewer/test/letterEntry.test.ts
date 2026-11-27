import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import {
  chordEntryTarget,
  letterEntryReference,
  pitchForLetter,
  topPitch,
} from '../src/utils/letterEntry';

const name = (p: Pitch) => `${p.getNoteName()}${p.getOctave()}`;
const note = (n: string, octave: number) =>
  new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName(n, octave))]);
const rest = () => new NoteSet([new Note(Duration.Quarter, undefined, true)]);

function staffOf(clef: Clef, bars: NoteSet[][]): Score {
  return new Score('t', 'c', { fifths: 0 }, [
    new Part('P', [
      new Staff(
        clef,
        bars.map((b) => new Measure([b])),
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

describe('pitchForLetter', () => {
  it('keeps going up a scale past the octave', () => {
    expect(name(pitchForLetter('c', Pitch.fromNoteName('B', 4)))).toBe('C5');
  });

  it('goes down when that is nearer', () => {
    expect(name(pitchForLetter('a', Pitch.fromNoteName('C', 5)))).toBe('A4');
  });

  it('stays within a fourth either way', () => {
    // From C4: F is a fourth up, G a fourth down.
    expect(name(pitchForLetter('f', Pitch.fromNoteName('C', 4)))).toBe('F4');
    expect(name(pitchForLetter('g', Pitch.fromNoteName('C', 4)))).toBe('G3');
  });

  it('repeats the same letter at the same octave', () => {
    expect(name(pitchForLetter('e', Pitch.fromNoteName('E', 4)))).toBe('E4');
  });

  it('follows the key signature', () => {
    const gMajor = { fifths: 1 };
    const fSharp = pitchForLetter('f', Pitch.fromNoteName('E', 5), 'nearest', gMajor);

    expect(fSharp.alter).toBe(1);
    expect(fSharp.midiNumber).toBe(78);
    expect(pitchForLetter('b', Pitch.fromNoteName('C', 5), 'nearest', { fifths: -1 }).alter).toBe(
      -1,
    );
  });

  it('chooses the octave by letter, not by the altered pitch', () => {
    // From C5 the B below is one step down on the staff, flat or not.
    const bFlat = pitchForLetter('b', Pitch.fromNoteName('C', 5), 'nearest', { fifths: -1 });

    expect([bFlat.step, bFlat.octave, bFlat.alter]).toEqual([6, 4, -1]);
  });

  it('stacks above the reference', () => {
    expect(name(pitchForLetter('e', Pitch.fromNoteName('C', 4), 'above'))).toBe('E4');
    expect(name(pitchForLetter('c', Pitch.fromNoteName('C', 4), 'above'))).toBe('C5');
    expect(name(pitchForLetter('a', Pitch.fromNoteName('G', 4), 'above'))).toBe('A4');
  });
});

describe('letterEntryReference', () => {
  it('uses the last pitched note before the cursor, across rests and barlines', () => {
    const score = staffOf(Clef.Treble, [
      [note('C', 4), note('D', 4), note('G', 5), rest()],
      [rest(), rest(), rest(), rest()],
    ]);

    expect(name(letterEntryReference(score, at(1, 1)))).toBe('G5');
  });

  it("falls back to the clef's middle line on an empty staff", () => {
    const empty = [rest(), rest(), rest(), rest()];

    expect(name(letterEntryReference(staffOf(Clef.Treble, [empty]), at(0, 0)))).toBe('B4');
    expect(name(letterEntryReference(staffOf(Clef.Bass, [empty]), at(0, 0)))).toBe('D3');
  });

  it('uses the note being replaced when nothing comes before it', () => {
    const score = staffOf(Clef.Treble, [[note('A', 5), rest(), rest(), rest()]]);

    expect(name(letterEntryReference(score, at(0, 0)))).toBe('A5');
  });
});

describe('chordEntryTarget', () => {
  it('stacks onto the note just entered when the cursor has moved on to a rest', () => {
    const score = staffOf(Clef.Treble, [
      [note('C', 5), note('E', 5), note('G', 5), note('C', 6)],
      [rest(), rest(), rest(), rest()],
    ]);

    expect(chordEntryTarget(score, at(1, 0))).toMatchObject({ measureIndex: 0, noteIndex: 3 });
  });

  it('stacks onto the selected note itself', () => {
    const score = staffOf(Clef.Treble, [[note('C', 5), rest(), rest(), rest()]]);

    expect(chordEntryTarget(score, at(0, 0))).toMatchObject({ measureIndex: 0, noteIndex: 0 });
  });

  it('has nothing to stack onto after a rest or at the start', () => {
    const score = staffOf(Clef.Treble, [[rest(), rest(), rest(), rest()]]);

    expect(chordEntryTarget(score, at(0, 0))).toBeNull();
    expect(chordEntryTarget(score, at(0, 2))).toBeNull();
  });
});

describe('topPitch', () => {
  it('finds the highest note of a chord whatever order it was entered in', () => {
    const chord = new NoteSet([
      new Note(Duration.Quarter, Pitch.fromNoteName('E', 5)),
      new Note(Duration.Quarter, Pitch.fromNoteName('G', 5)),
      new Note(Duration.Quarter, Pitch.fromNoteName('C', 5)),
    ]);

    expect(name(topPitch(chord)!)).toBe('G5');
  });
});
