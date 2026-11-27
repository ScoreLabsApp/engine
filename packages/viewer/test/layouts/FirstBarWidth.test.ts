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
 * The bar opening a system is spaced like any other: the clef, key and time drawn before it are
 * the system's, not its music.
 *
 * Counted into its share of the line, they were stretched along with the notes, and a piece's
 * first bar came out wider than those after it — *Els Segadors*'s one-beat pickup wider than
 * its full bars.
 */
describe('first bar of a system', () => {
  it('spaces two halves as the next bar spaces the same two halves', () => {
    const halves = () => [
      [
        new NoteSet([new Note(Duration.Half, new Pitch(69))]),
        new NoteSet([new Note(Duration.Half, new Pitch(72))]),
      ],
    ];
    // The file's clef and a four-sharp key, set on the first bar as an importer sets them.
    const first = new Measure(halves(), { fifths: 4 }, Clef.Treble);
    const staff = new Staff(Clef.Treble, [first, new Measure(halves())]);
    const score = new Score('Bars', '', { fifths: 4 }, [new Part('Flute', [staff])]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

    const [a, b] = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts;
    const gap = (m: typeof a) => m.noteLayouts[1].x - m.noteLayouts[0].x;

    expect(gap(a)).toBeCloseTo(gap(b), 0);
  });
});
