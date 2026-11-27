import { Clef, Duration, Measure, Note, NoteSet, Part, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { NoteSelection } from '../src/hooks/types';
import { selectMeasureRange, selectNoteRange, selectStaff } from '../src/utils/selectRange';

const quarters = () => [0, 1, 2, 3].map(() => new NoteSet([new Note(Duration.Quarter)]));
const halves = () => [0, 1].map(() => new NoteSet([new Note(Duration.Half)]));
const bar = () => new Measure([quarters()]);
// Treble: one voice of quarters. Bass: quarters on top, halves in a second voice.
const score = new Score('t', 'c', { fifths: 0 }, [
  new Part('P', [
    new Staff(Clef.Treble, [bar(), bar(), bar()]),
    new Staff(
      Clef.Bass,
      [0, 1, 2].map(() => new Measure([quarters(), halves()])),
    ),
  ]),
]);

const at = (
  measureIndex: number,
  noteIndex: number,
  staffIndex = 0,
  voiceIndex = 0,
): NoteSelection => ({ partIndex: 0, staffIndex, measureIndex, noteIndex, voiceIndex });
const positions = (sel: NoteSelection[]) =>
  sel.map((s) => `${s.staffIndex}/${s.voiceIndex}:${s.measureIndex}:${s.noteIndex}`);

describe('selectNoteRange', () => {
  it('selects every note between two notes of a staff, across a barline', () => {
    expect(positions(selectNoteRange(score, at(0, 2), at(1, 1)))).toEqual([
      '0/0:0:2',
      '0/0:0:3',
      '0/0:1:0',
      '0/0:1:1',
    ]);
  });

  it('is the same range whichever end is clicked first', () => {
    expect(selectNoteRange(score, at(1, 1), at(0, 2))).toEqual(
      selectNoteRange(score, at(0, 2), at(1, 1)),
    );
  });

  it('selects just the note when both ends are the same', () => {
    expect(positions(selectNoteRange(score, at(2, 3), at(2, 3)))).toEqual(['0/0:2:3']);
  });

  it('takes every voice in the range, including a note still sounding when it starts', () => {
    expect(positions(selectNoteRange(score, at(0, 1, 1), at(0, 2, 1)))).toEqual([
      '1/0:0:1',
      '1/0:0:2',
      '1/1:0:0',
      '1/1:0:1',
    ]);
  });

  it('spans the staves between the two notes', () => {
    expect(positions(selectNoteRange(score, at(0, 3, 0), at(1, 0, 1)))).toEqual([
      '0/0:0:3',
      '1/0:0:3',
      '1/1:0:1',
      '0/0:1:0',
      '1/0:1:0',
      '1/1:1:0',
    ]);
  });
});

describe('selectMeasureRange', () => {
  it('selects every note of every staff in the measures between', () => {
    const range = selectMeasureRange(score, 2, 1);
    expect(new Set(range.map((s) => s.measureIndex))).toEqual(new Set([1, 2]));
    expect(range).toHaveLength(2 * (4 + 4 + 2));
  });

  it('stands in for an empty measure with its first slot', () => {
    const empty = new Score('t', 'c', { fifths: 0 }, [
      new Part('P', [new Staff(Clef.Treble, [new Measure([[]]), new Measure([[]])])]),
    ]);
    expect(positions(selectMeasureRange(empty, 0, 1))).toEqual(['0/0:0:0', '0/0:1:0']);
  });
});

describe('selectStaff', () => {
  it('selects every note of every measure in a single staff when staffIndex is provided', () => {
    const range = selectStaff(score, 0, 0);
    expect(range).toHaveLength(3 * 4); // 3 measures * 4 quarters
    expect(range.every((s) => s.partIndex === 0 && s.staffIndex === 0)).toBe(true);
  });

  it('selects all staves of the part when staffIndex is omitted', () => {
    const range = selectStaff(score, 0);
    // Treble has 3 * 4 = 12 notes.
    // Bass has 3 * (4 quarters + 2 halves) = 18 notes.
    // Total = 30 notes.
    expect(range).toHaveLength(12 + 18);
    expect(range.some((s) => s.staffIndex === 0)).toBe(true);
    expect(range.some((s) => s.staffIndex === 1)).toBe(true);
  });

  it('handles empty measures gracefully', () => {
    const empty = new Score('t', 'c', { fifths: 0 }, [
      new Part('P', [new Staff(Clef.Treble, [new Measure([[]]), new Measure([[]])])]),
    ]);
    const range = selectStaff(empty, 0, 0);
    expect(range).toHaveLength(2);
    expect(range[0]).toEqual({
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 0,
      noteIndex: 0,
      voiceIndex: 0,
    });
    expect(range[1]).toEqual({
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 1,
      noteIndex: 0,
      voiceIndex: 0,
    });
  });
});
