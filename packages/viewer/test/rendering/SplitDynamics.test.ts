import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Dynamic,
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
 * Two hands marked differently at one moment take a level each between the staves, and the two
 * levels stand far enough apart for the letters not to touch.
 *
 * Bravura's `f` reaches 1.78 spaces over its baseline and 0.61 under it — measured in the
 * browser, as jsdom has no text metrics — so an `f` set over an `mf` needs 2.39 spaces between
 * the two baselines. Levels 2.2 apart put Haydn's `f` on the `mf` under it, and the
 * *Pathétique*'s `sfp` on its `f`.
 */
const F_INK_ABOVE = 1.776;
const F_INK_BELOW = 0.608;

describe('dynamics split between the hands', () => {
  it('sets an f over an mf with the letters clear of each other', () => {
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    const note = (midi: number, dynamic: Dynamic) =>
      new NoteSet([new Note(Duration.Whole, new Pitch(midi)).withDynamic(dynamic)]);
    const right = new Staff(Clef.Treble, [new Measure([[note(72, Dynamic.F)]])]);
    const left = new Staff(Clef.Bass, [new Measure([[note(48, Dynamic.MF)]])]);
    const score = new Score('Hands', '', { fifths: 0 }, [new Part('Piano', [right, left])]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    // Each is recorded a space either side of its line.
    const lines = renderer.markingBoxes
      .filter((b) => b.kind === 'dynamic')
      .map((b) => (b.top + b.bottom) / 2)
      .sort((a, b) => a - b);
    expect(lines).toHaveLength(2);

    const clearance = lines[1] - lines[0] - (F_INK_ABOVE + F_INK_BELOW) * ls;
    expect(clearance).toBeGreaterThanOrEqual(ls * 0.1);
  });
});
