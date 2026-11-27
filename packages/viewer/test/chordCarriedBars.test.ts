import { Duration, Measure, Note, NoteSet } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { chordCarriedBars } from '../rendering/ScoreRenderer';

const bar = (chord?: string): Measure =>
  new Measure([[new NoteSet([new Note(Duration.Whole).withChord(chord)])]]);

describe('chordCarriedBars', () => {
  it('marks the bars a chord carries on through, not the ones before the first chord', () => {
    const measures = [bar(), bar('Bb'), bar(), bar('F7'), bar(), bar()];
    expect([...chordCarriedBars(measures)]).toEqual([2, 4, 5]);
  });

  it('marks nothing in a chart with no chords', () => {
    expect(chordCarriedBars([bar(), bar()]).size).toBe(0);
  });
});
