import {
  Clef,
  Duration,
  KeySignature,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
  TimeSignature,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { NoteSelection } from '../../src/hooks/types';
import {
  copyMeasureColumns,
  getEffectiveClefAt,
  isMeasureLevelSelection,
  pasteMeasureColumns,
} from '../../src/utils/measureClipboard';

const quarter = (name: string, octave: number) =>
  new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName(name, octave))]);

/** A measure of four quarter notes, all on the same pitch, so measures stay distinguishable. */
const measureOf = (name: string, octave = 4, clef?: Clef, keySignature?: KeySignature) =>
  new Measure(
    [[quarter(name, octave), quarter(name, octave), quarter(name, octave), quarter(name, octave)]],
    keySignature,
    clef,
  );

const scoreOf = (staves: Staff[], measureCount: number) => {
  const parts = staves.map((staff, i) => new Part(`P${i}`, [staff]));
  return new Score(
    'Test',
    '',
    { fifths: 0 },
    parts,
    120,
    Duration.Quarter,
    '',
    '',
    false,
    '',
    undefined,
    '',
    0,
    {},
    [
      {
        repeats: [],
        isPickup: false,
        systemBreak: false,
        pageBreak: false,
        timeSignature: { beats: 4, beatType: 4 },
      },
      ...Array.from({ length: measureCount - 1 }, () => ({
        repeats: [],
        isPickup: false,
        systemBreak: false,
        pageBreak: false,
      })),
    ],
  );
};

/** Whole-measure selection: one entry per note, as the canvas builds it on a double click. */
const selectMeasures = (score: Score, measureIndices: number[]): NoteSelection[] =>
  score.getAllStaves().flatMap(({ partIndex, staffIndex, staff }) =>
    measureIndices.flatMap((measureIndex) =>
      staff.measures[measureIndex].voices.flatMap((voice, voiceIndex) =>
        voice.map((_, noteIndex) => ({
          partIndex,
          staffIndex,
          measureIndex,
          voiceIndex,
          noteIndex,
        })),
      ),
    ),
  );

const measureAt = (score: Score, partIndex: number, staffIndex: number, measureIndex: number) =>
  score.parts[partIndex].staves[staffIndex].measures[measureIndex];

const pitchNames = (measure: Measure) =>
  measure.voices[0].map((noteSet) => noteSet.notes[0].pitch?.getNoteName() ?? 'r');

describe('getEffectiveClefAt', () => {
  it('reads the staff clef until a measure changes it', () => {
    const staff = new Staff(Clef.Treble, [
      measureOf('C'),
      measureOf('D', 4, Clef.Bass),
      measureOf('E'),
    ]);
    const score = scoreOf([staff], 3);

    expect(getEffectiveClefAt(score, 0, 0, -1)).toBe(Clef.Treble);
    expect(getEffectiveClefAt(score, 0, 0, 0)).toBe(Clef.Treble);
    expect(getEffectiveClefAt(score, 0, 0, 1)).toBe(Clef.Bass);
    expect(getEffectiveClefAt(score, 0, 0, 2)).toBe(Clef.Bass);
  });
});

describe('isMeasureLevelSelection', () => {
  it('is true for a whole-measure selection', () => {
    const score = scoreOf([new Staff(Clef.Treble, [measureOf('C'), measureOf('D')])], 2);
    expect(isMeasureLevelSelection(score, selectMeasures(score, [0]), true)).toBe(true);
  });

  it('is false when only some notes of a measure are selected', () => {
    const score = scoreOf([new Staff(Clef.Treble, [measureOf('C'), measureOf('D')])], 2);
    const partial = selectMeasures(score, [0]).slice(0, 2);
    expect(isMeasureLevelSelection(score, partial, false)).toBe(false);
  });

  it('does not count the same note twice when it appears twice in the selection', () => {
    const score = scoreOf([new Staff(Clef.Treble, [measureOf('C'), measureOf('D')])], 2);
    const one = selectMeasures(score, [0]).slice(0, 1);
    expect(isMeasureLevelSelection(score, [...one, ...one, ...one, ...one], false)).toBe(false);
  });
});

describe('pasteMeasureColumns', () => {
  it('does not re-state the clef when the destination already reads in that clef', () => {
    // Measure 0 carries the clef, as MusicXML imports do; measures 1-2 do not.
    const staff = new Staff(Clef.Treble, [
      measureOf('C', 4, Clef.Treble),
      measureOf('D'),
      measureOf('E'),
    ]);
    const score = scoreOf([staff], 3);
    const columns = copyMeasureColumns(score, selectMeasures(score, [0]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 2,
    });

    expect(measureAt(pasted, 0, 0, 2).clef).toBeUndefined();
    expect(pitchNames(measureAt(pasted, 0, 0, 2))).toEqual(['C', 'C', 'C', 'C']);
  });

  it('carries a real clef change over to a destination reading in another clef', () => {
    const staff = new Staff(Clef.Treble, [
      measureOf('C'),
      measureOf('D', 3, Clef.Bass),
      measureOf('E', 3),
      measureOf('F', 3),
    ]);
    const score = scoreOf([staff], 4);
    // Measure 1 is a genuine treble -> bass change; measure 3 still reads in bass.
    const columns = copyMeasureColumns(score, selectMeasures(score, [1]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 3,
    });

    expect(measureAt(pasted, 0, 0, 3).clef).toBeUndefined();
  });

  it('writes the clef when the copied change lands where another clef is in force', () => {
    const staff = new Staff(Clef.Treble, [
      measureOf('C'),
      measureOf('D', 3, Clef.Bass),
      measureOf('E', 3),
      measureOf('F', 4, Clef.Treble),
      measureOf('G'),
    ]);
    const score = scoreOf([staff], 5);
    const columns = copyMeasureColumns(score, selectMeasures(score, [1]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 4,
    });

    expect(measureAt(pasted, 0, 0, 4).clef).toBe(Clef.Bass);
  });

  it('leaves a clef change that already exists at the destination in place', () => {
    const staff = new Staff(Clef.Treble, [
      measureOf('C'),
      measureOf('D'),
      measureOf('E', 3, Clef.Bass),
      measureOf('F', 3),
    ]);
    const score = scoreOf([staff], 4);
    const columns = copyMeasureColumns(score, selectMeasures(score, [0]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 2,
    });

    // The bass section still starts at measure 2; only its notes were replaced.
    expect(measureAt(pasted, 0, 0, 2).clef).toBe(Clef.Bass);
    expect(pitchNames(measureAt(pasted, 0, 0, 2))).toEqual(['C', 'C', 'C', 'C']);
  });

  it('keeps the destination key signature instead of dropping it', () => {
    const staff = new Staff(Clef.Treble, [
      measureOf('C'),
      measureOf('D'),
      measureOf('E', 4, undefined, { fifths: 3 }),
      measureOf('F'),
    ]);
    const score = scoreOf([staff], 4);
    const columns = copyMeasureColumns(score, selectMeasures(score, [0]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 2,
    });

    expect(measureAt(pasted, 0, 0, 2).keySignature).toEqual({ fifths: 3 });
    expect(pasted.getKeySignatureAt(3)).toEqual({ fifths: 3 });
  });

  it('leaves a time signature change at the destination alone and fits the notes to it', () => {
    const staff = new Staff(Clef.Treble, [measureOf('C'), measureOf('D'), measureOf('E')]);
    const score = scoreOf([staff], 3).updateMeasureSignatures(2, {
      timeSignature: { beats: 3, beatType: 4 } as TimeSignature,
    });
    const columns = copyMeasureColumns(score, selectMeasures(score, [0]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 2,
    });

    expect(pasted.getTimeSignatureAt(2)).toEqual({ beats: 3, beatType: 4 });
    expect(measureAt(pasted, 0, 0, 2).getTotalDuration(0, { beats: 3, beatType: 4 })).toBeCloseTo(
      3,
    );
  });

  it('carries the copied meter over when the paste appends measures past the end', () => {
    const staff = new Staff(Clef.Treble, [measureOf('C'), measureOf('D')]);
    const score = scoreOf([staff], 2).updateMeasureSignatures(1, {
      timeSignature: { beats: 3, beatType: 4 } as TimeSignature,
    });
    const columns = copyMeasureColumns(score, selectMeasures(score, [1]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 2,
    });

    expect(pasted.getMeasureCount()).toBe(3);
    expect(pasted.getTimeSignatureAt(2)).toEqual({ beats: 3, beatType: 4 });
  });

  it('aligns staves across parts by their position in the score', () => {
    const score = scoreOf(
      [
        new Staff(Clef.Treble, [measureOf('C'), measureOf('D'), measureOf('E')]),
        new Staff(Clef.Bass, [measureOf('F', 3), measureOf('G', 3), measureOf('A', 3)]),
      ],
      3,
    );
    const columns = copyMeasureColumns(score, selectMeasures(score, [0]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 2,
    });

    // The second copied staff belongs to another part; it must land on that part, not on a
    // second staff of the first one.
    expect(pitchNames(measureAt(pasted, 0, 0, 2))).toEqual(['C', 'C', 'C', 'C']);
    expect(pitchNames(measureAt(pasted, 1, 0, 2))).toEqual(['F', 'F', 'F', 'F']);
  });

  it('copies only the staves that were selected', () => {
    const score = scoreOf(
      [
        new Staff(Clef.Treble, [measureOf('C'), measureOf('D')]),
        new Staff(Clef.Bass, [measureOf('F', 3), measureOf('G', 3)]),
      ],
      2,
    );
    const secondStaffOnly = selectMeasures(score, [0]).filter((s) => s.partIndex === 1);
    const columns = copyMeasureColumns(score, secondStaffOnly, true);

    expect(columns).toHaveLength(1);
    expect(columns[0].staves.map((s) => s.partIndex)).toEqual([1]);
  });

  it('pastes a run of measures in order', () => {
    const staff = new Staff(Clef.Treble, [
      measureOf('C'),
      measureOf('D'),
      measureOf('E'),
      measureOf('F'),
    ]);
    const score = scoreOf([staff], 4);
    const columns = copyMeasureColumns(score, selectMeasures(score, [0, 1]), true);

    const { score: pasted, selection } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 2,
    });

    expect(pitchNames(measureAt(pasted, 0, 0, 2))).toEqual(['C', 'C', 'C', 'C']);
    expect(pitchNames(measureAt(pasted, 0, 0, 3))).toEqual(['D', 'D', 'D', 'D']);
    expect(new Set(selection.map((s) => s.measureIndex))).toEqual(new Set([2, 3]));
  });

  it('grows the score when the paste runs past the last measure', () => {
    const score = scoreOf([new Staff(Clef.Treble, [measureOf('C'), measureOf('D')])], 2);
    const columns = copyMeasureColumns(score, selectMeasures(score, [0, 1]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 1,
    });

    expect(pasted.getMeasureCount()).toBe(3);
    expect(pitchNames(measureAt(pasted, 0, 0, 1))).toEqual(['C', 'C', 'C', 'C']);
    expect(pitchNames(measureAt(pasted, 0, 0, 2))).toEqual(['D', 'D', 'D', 'D']);
  });

  it('gives each pasted measure its own identity', () => {
    const score = scoreOf([new Staff(Clef.Treble, [measureOf('C'), measureOf('D')])], 2);
    const columns = copyMeasureColumns(score, selectMeasures(score, [0]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 1,
    });

    expect(measureAt(pasted, 0, 0, 1).uuid).not.toBe(measureAt(pasted, 0, 0, 0).uuid);
  });
});

describe('clefs around a pasted range', () => {
  const quarterMeasure = (name: string, octave = 4, clef?: Clef) => measureOf(name, octave, clef);

  it('restores the clef the destination was reading after a pasted clef change', () => {
    const staff = new Staff(Clef.Treble, [
      quarterMeasure('C'),
      quarterMeasure('D', 3, Clef.Bass),
      quarterMeasure('E', 3),
      quarterMeasure('F', 4, Clef.Treble),
      quarterMeasure('G'),
      quarterMeasure('A'),
    ]);
    const score = scoreOf([staff], 6);
    // Measure 1 is a treble -> bass change; measure 4 reads in treble.
    const columns = copyMeasureColumns(score, selectMeasures(score, [1]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 4,
    });

    expect(measureAt(pasted, 0, 0, 4).clef).toBe(Clef.Bass);
    // Measure 5 was reading in treble before the paste and still does.
    expect(measureAt(pasted, 0, 0, 5).clef).toBe(Clef.Treble);
    expect(getEffectiveClefAt(pasted, 0, 0, 5)).toBe(Clef.Treble);
  });

  it('drops a clef mark the paste has made redundant', () => {
    const staff = new Staff(Clef.Treble, [
      quarterMeasure('C'),
      quarterMeasure('D', 3, Clef.Bass),
      quarterMeasure('E', 3),
    ]);
    const score = scoreOf([staff], 3);
    const columns = copyMeasureColumns(score, selectMeasures(score, [1]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 0,
    });

    // Measure 0 now carries the bass change, so measure 1 no longer changes anything.
    expect(measureAt(pasted, 0, 0, 0).clef).toBe(Clef.Bass);
    expect(measureAt(pasted, 0, 0, 1).clef).toBeUndefined();
    expect(getEffectiveClefAt(pasted, 0, 0, 2)).toBe(Clef.Bass);
  });

  it('leaves the measure after an ordinary paste untouched', () => {
    const staff = new Staff(Clef.Treble, [
      quarterMeasure('C'),
      quarterMeasure('D'),
      quarterMeasure('E', 3, Clef.Bass),
      quarterMeasure('F', 3),
    ]);
    const score = scoreOf([staff], 4);
    const columns = copyMeasureColumns(score, selectMeasures(score, [0]), true);

    const { score: pasted } = pasteMeasureColumns(score, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 1,
    });

    expect(measureAt(pasted, 0, 0, 1).clef).toBeUndefined();
    expect(measureAt(pasted, 0, 0, 2).clef).toBe(Clef.Bass);
  });

  it('repeats selection right after where selection ends and adds measures if needed', () => {
    const staff = new Staff(Clef.Treble, [quarterMeasure('C'), quarterMeasure('D')]);
    const score = scoreOf([staff], 2);
    // Select measure 1 (the last measure)
    const selection = selectMeasures(score, [1]);
    const columns = copyMeasureColumns(score, selection, true);

    const maxMeasureIndex = Math.max(...selection.map((s) => s.measureIndex));
    const target = { ...selection[0], measureIndex: maxMeasureIndex + 1 };

    const { score: repeated, selection: newSel } = pasteMeasureColumns(score, columns, target);

    // Should have created measure 2 automatically
    expect(repeated.getMeasureCount()).toBe(3);
    expect(pitchNames(measureAt(repeated, 0, 0, 2))).toEqual(['D', 'D', 'D', 'D']);
    expect(newSel.length).toBeGreaterThan(0);
    expect(newSel[0].measureIndex).toBe(2);
  });
});
