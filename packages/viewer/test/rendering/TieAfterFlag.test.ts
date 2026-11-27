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
 * On its stem's side, a tie leaving a flagged note starts after the flag. From the head it ran
 * under the flag's tip, in the upper voice of the Alabama Jigger.
 */
describe('tie from a flagged note', () => {
  it('starts clear of the flag when it leaves on the stem side', () => {
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    const at = (duration: Duration, midi: number) =>
      new NoteSet([new Note(duration, new Pitch(midi))]);
    // The upper voice's quaver F tied over; the lower voice sends its tie up, on the stem side.
    const upper = [
      new NoteSet([new Note(Duration.Eighth, new Pitch(77)).withTie(true)]),
      at(Duration.Quarter, 77),
      at(Duration.Quarter, 76),
      at(Duration.Quarter, 74),
      at(Duration.Eighth, 72),
    ];
    const lower = [at(Duration.Whole, 60)];
    const staff = new Staff(Clef.Treble, [new Measure([upper, lower])]);
    const score = new Score('Tie', '', { fifths: 0 }, [new Part('Piano', [staff])]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    const flagged =
      layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0].noteLayouts.find(
        (nl) => nl.noteSet.duration === Duration.Eighth && nl.noteSet.notes[0].tie,
      )!;
    expect(flagged.stemDirection).toBe('up');

    const tie = renderer.markingBoxes.find((b) => b.kind === 'tie');
    expect(tie).toBeDefined();
    // Over the notes, on the stem side.
    expect(tie!.bottom).toBeLessThanOrEqual(flagged.noteheadLayouts[0].y + ls * 0.5);
    // A quaver flag reaches about a space right of its stem.
    expect(tie!.left).toBeGreaterThan(flagged.stemX + ls);
  });
});
