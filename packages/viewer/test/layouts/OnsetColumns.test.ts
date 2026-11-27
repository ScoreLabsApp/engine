import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';

/**
 * The playback cursor steps from one onset column to the next, so the columns a bar records
 * have to be where its notes were set — on every staff of the system, not just the first.
 */
describe('onset columns, end to end', () => {
  const note = (duration: Duration, midi: number) =>
    new NoteSet([new Note(duration, new Pitch(midi))]);

  it('records a column under every notehead, shared by both staves, ending at the bar end', () => {
    const treble = new Measure([
      [note(Duration.Half, 72), note(Duration.Quarter, 74), note(Duration.Quarter, 76)],
    ]);
    const bass = new Measure([
      [
        note(Duration.Quarter, 48),
        note(Duration.Eighth, 50),
        note(Duration.Eighth, 52),
        note(Duration.Half, 53),
      ],
    ]);
    const score = new Score('Columns', '', { fifths: 0 }, [
      new Part('Piano', [new Staff(Clef.Treble, [treble]), new Staff(Clef.Bass, [bass])]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const staves = layout.pages[0].systemLayouts[0].staffLayouts;
    const columns = staves[0].measureLayouts[0].onsetColumns ?? [];

    expect(columns.map((c) => c.onset)).toEqual([0, 1, 1.5, 2, 3, 4]);
    for (let i = 1; i < columns.length; i++) {
      expect(columns[i].x).toBeGreaterThan(columns[i - 1].x);
    }
    expect(staves[1].measureLayouts[0].onsetColumns).toEqual(columns);

    const at = (onset: number) => columns.find((c) => c.onset === onset)?.x;

    for (const staff of staves) {
      let onset = 0;

      for (const nl of staff.measureLayouts[0].noteLayouts) {
        expect(nl.x).toBeCloseTo(at(onset) ?? NaN, 6);
        onset += nl.noteSet.getDurationValue();
      }
    }
  });
});
