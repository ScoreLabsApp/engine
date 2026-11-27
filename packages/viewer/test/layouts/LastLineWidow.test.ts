import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { calculateScoreLayout } from '../../layouts/ScoreLayout';

/**
 * The last line of a piece is left as long as its music — but not so short that it reads as a
 * leftover. The note-value test sheets ended on one bar alone on its line.
 */
describe('last line of a piece', () => {
  it('never leaves one short bar alone when the line above can spare one', () => {
    const lonely: number[] = [];

    for (let bars = 6; bars <= 40; bars += 1) {
      const measures = Array.from(
        { length: bars },
        (_, i) =>
          new Measure([[new NoteSet([new Note(Duration.Quarter, new Pitch(60 + (i % 8)))])]]),
      );
      const score = new Score('Bars', '', { fifths: 0 }, [
        new Part('Flute', [new Staff(Clef.Treble, measures)]),
      ]);
      const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
      const systems = layout.pages.flatMap((p) => p.systemLayouts);
      const last = systems[systems.length - 1];

      if (systems.length > 1 && last.staffLayouts[0].measureLayouts.length === 1) {
        lonely.push(bars);
      }
    }

    expect(lonely).toEqual([]);
  });
});
