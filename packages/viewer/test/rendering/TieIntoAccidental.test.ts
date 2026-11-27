import {
  Accidental,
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
 * A tie into a chord ends short of the chord's accidentals, whichever note carries them.
 *
 * Measured from its own head alone, a tie across the barline ran into the natural of the note a
 * third below the one it was tied to (Corelli's trio sonata, Fauré's *Requiem*, the
 * *Pathétique*).
 */
describe('tie into a chord with an accidental', () => {
  it('ends before the sign of the note a third above', () => {
    // A4 tied to A4, with C♯5 sounding on top of it: the sharp reaches down past the A.
    const tied = new NoteSet([new Note(Duration.Half, new Pitch(69)).withTie(true)]);
    const rest = new NoteSet([new Note(Duration.Half, new Pitch(64))]);
    const chord = new NoteSet([
      new Note(Duration.Whole, new Pitch(69)),
      new Note(Duration.Whole, new Pitch(73)).withAccidental(Accidental.Sharp),
    ]);
    const staff = new Staff(Clef.Treble, [new Measure([[rest, tied]]), new Measure([[chord]])]);
    const score = new Score('Tie', '', { fifths: 0 }, [new Part('Flute', [staff])]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    const sign = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[1].noteLayouts
      .flatMap((nl) => nl.noteheadLayouts)
      .find((nh) => nh.accidentalX !== undefined)!;
    const tie = renderer.markingBoxes.find((b) => b.kind === 'tie');
    expect(tie).toBeDefined();

    // The sign's left edge: it is drawn centred on its column, and is under a space wide.
    const signLeft = sign.accidentalX! - DEFAULT_LAYOUT_CONFIG.staffLineSpacing * 0.4;
    expect(tie!.right).toBeLessThan(signLeft);
  });
});
