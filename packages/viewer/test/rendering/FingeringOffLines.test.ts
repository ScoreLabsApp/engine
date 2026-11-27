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
 * A fingering inside the staff stands in a space, not on a line. Stacked straight under a chord
 * at the top of the bass staff, a children's study's left-hand 1-2-5 had its 2 struck through.
 */
describe('fingering inside the staff', () => {
  it('sets each number of a chord’s fingering clear of the staff lines', () => {
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    const finger = (midi: number, n: number) =>
      Note.fromJSON({
        ...new Note(Duration.Whole, new Pitch(midi)).toJSON(),
        fingering: n,
        fingeringPlacement: 'below',
      });
    // A3, C4, E4 at the top of the bass staff, fingered 5, 2, 1 from the bottom.
    const chord = new NoteSet([finger(57, 5), finger(60, 2), finger(64, 1)]);
    const staff = new Staff(Clef.Bass, [new Measure([[chord]])]);
    const score = new Score('Fingers', '', { fifths: 0 }, [new Part('Piano', [staff])]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    const middle = layout.pages[0].systemLayouts[0].staffLayouts[0].y;
    const lines = [-2, -1, 0, 1, 2].map((n) => middle + n * ls);
    const centres = renderer.markingBoxes
      .filter((b) => b.kind === 'fingering')
      .map((b) => (b.top + b.bottom) / 2);
    expect(centres).toHaveLength(3);

    for (const y of centres) {
      // A number is about two thirds of a space tall: centred on a line, or near one, it is
      // drawn through it.
      expect(Math.min(...lines.map((line) => Math.abs(line - y)))).toBeGreaterThanOrEqual(ls * 0.4);
    }
  });
});
