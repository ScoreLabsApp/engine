import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  type Hairpin,
  HairpinType,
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
 * A crescendo followed at once by a diminuendo: the two wedges stop short of each other. Meeting
 * at their open ends, the Schubert theme's pair read as one closed diamond.
 */
describe('hairpin into hairpin', () => {
  it('leaves a gap where the diminuendo opens on the note the crescendo ends on', () => {
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    const note = (hairpin?: Hairpin) =>
      new NoteSet([new Note(Duration.Quarter, new Pitch(67)).withHairpin(hairpin)]);
    const voice = [
      note({ type: HairpinType.Crescendo, placement: 'start' }),
      note(),
      note({ type: HairpinType.Decrescendo, placement: 'start' }),
      note({ type: HairpinType.Decrescendo, placement: 'stop' }),
    ];
    const staff = new Staff(Clef.Treble, [new Measure([voice])]);
    const score = new Score('Wedges', '', { fifths: 0 }, [new Part('Flute', [staff])]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    const [first, second] = renderer.markingBoxes
      .filter((b) => b.kind === 'hairpin')
      .sort((a, b) => a.left - b.left);
    expect(second).toBeDefined();
    expect(second.left - first.right).toBeGreaterThanOrEqual(ls * 0.5 - 1e-6);
  });
});
