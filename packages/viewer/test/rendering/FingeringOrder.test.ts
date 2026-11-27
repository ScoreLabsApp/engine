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
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

/**
 * A chord's fingering reads like the chord: the top note's number on top, whichever side of the
 * staff it is written on. Lemoine's left hand, 1-3-5 under a chord, was printed 5-3-1.
 */
describe('fingering order', () => {
  /** The fingers from the top of the page down. */
  const readDown = (side: 'above' | 'below') => {
    const finger = (midi: number, n: number) =>
      Note.fromJSON({
        ...new Note(Duration.Whole, new Pitch(midi)).toJSON(),
        fingering: n,
        fingeringPlacement: side,
      });
    // G3, B3, D4 fingered 5, 3, 1.
    const chord = new NoteSet([finger(55, 5), finger(59, 3), finger(62, 1)]);
    const staff = new Staff(Clef.Bass, [new Measure([[chord]])]);
    const score = new Score('Fingers', '', { fifths: 0 }, [new Part('Piano', [staff])]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    const middle = layout.pages[0].systemLayouts[0].staffLayouts[0].y;
    const boxes = renderer.markingBoxes.filter((b) => b.kind === 'fingering');
    // On the side the note asks for.
    expect(boxes.every((b) => (side === 'below' ? b.top > middle : b.bottom < middle))).toBe(true);

    return boxes
      .sort((a, b) => a.top - b.top)
      .map((b) => chord.notes[b.detail as number].fingering);
  };

  it('stacks the numbers under the staff in the chord’s order', () => {
    expect(readDown('below')).toEqual([1, 3, 5]);
  });

  it('stacks the numbers over the staff in the chord’s order', () => {
    expect(readDown('above')).toEqual([1, 3, 5]);
  });
});
