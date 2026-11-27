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
 * A mark over a beamed group clears the beam, not just the stem length the layout gave it.
 *
 * The beam is set after the layout, and a slant capped short of the notes' own rise carries it
 * well beyond the low note's stem. Clementi's fingering, over a stem-up group, was set right on
 * the beam.
 */
describe('fingering over a beam', () => {
  it('stands above where the low note’s stem meets the beam', () => {
    // G4, then C4 fingered 1 over the staff, then D4 and G4 again: the outer notes level the
    // beam at the G's stem, and the C's stem runs two spaces past its own length to meet it.
    const fingered = Note.fromJSON({
      ...new Note(Duration.Eighth, new Pitch(60)).toJSON(),
      fingering: 1,
      fingeringPlacement: 'above',
    });
    const at = (midi: number) => new Note(Duration.Eighth, new Pitch(midi));
    const notes = [at(67), fingered, at(62), at(67)].map(
      (note) => new NoteSet([note.withBeamGroup(1)]),
    );
    const staff = new Staff(Clef.Treble, [new Measure([notes])]);
    const score = new Score('Beam', '', { fifths: 0 }, [new Part('Piano', [staff])]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ctx = document.createElement('canvas').getContext('2d')!;

    // Where each line drawn at the C's stem ends: the stem, run to its beam.
    const low = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0].noteLayouts[1];
    const ends: number[] = [];
    const lineTo = ctx.lineTo.bind(ctx);

    ctx.lineTo = (x: number, y: number) => {
      if (Math.abs(x - low.stemX) < 0.5) ends.push(y);
      lineTo(x, y);
    };

    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    const beamEdge = Math.min(...ends);
    // The beam does end beyond the layout's stem, or this proves nothing.
    expect(beamEdge).toBeLessThan(low.stemTopY - 1);

    const fingering = renderer.markingBoxes.find((b) => b.kind === 'fingering');
    expect(fingering).toBeDefined();
    expect(fingering!.bottom).toBeLessThanOrEqual(beamEdge);
  });
});
