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
import { describe, expect, it, vi } from 'vitest';

import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

/**
 * A score of two parts names its staves even where one of them is kept unnamed. *Ode to Joy*'s
 * violin is `print-object="no"`, and counting only the named parts made it a one-part score:
 * the wood blocks went unnamed beside the indent left for their name.
 */
describe('part names beside an unnamed part', () => {
  it('names the part that has a name', () => {
    const staff = () =>
      new Staff(Clef.Treble, [
        new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(72))])]]),
      ]);
    const violin = Part.fromJSON({ ...new Part('Violin', [staff()]).toJSON(), nameVisible: false });
    const blocks = new Part('Wood Blocks', [staff()]);
    const score = new Score('Ode', '', { fifths: 0 }, [violin, blocks]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const texts: string[] = [];
    vi.spyOn(ctx, 'fillText').mockImplementation((text: string) => {
      texts.push(text);
    });

    new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

    expect(texts).toContain('Wood Blocks');
    expect(texts).not.toContain('Violin');
  });
});
