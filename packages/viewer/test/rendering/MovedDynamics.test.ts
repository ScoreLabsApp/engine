import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Dynamic,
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
 * A keyboard's dynamics sit on the line between the hands unless the writer moved one
 * (`Note.dynamicPlacement`); a hairpin it opens goes with it, as one instruction on one level.
 */
describe('a dynamic moved off the line between the hands', () => {
  const quarter = (pitch: number) => new NoteSet([new Note(Duration.Quarter, new Pitch(pitch))]);

  /** A left hand marked `p < f` over a bar, its `p` written where `placement` says. */
  const render = (placement?: 'above' | 'below') => {
    const upper = new Staff(Clef.Treble, [new Measure([[0, 1, 2, 3].map(() => quarter(72))])]);
    const left = [0, 1, 2, 3].map((i) => {
      const ns = quarter(48);

      if (i === 0) {
        return ns
          .withDynamic(Dynamic.P)
          .withDynamicPlacement(placement)
          .withHairpin({ type: HairpinType.Crescendo, placement: 'start' });
      }
      if (i === 3) {
        return ns
          .withDynamic(Dynamic.F)
          .withHairpin({ type: HairpinType.Crescendo, placement: 'stop' });
      }
      return ns;
    });
    const lower = new Staff(Clef.Bass, [new Measure([left])]);
    const score = new Score('T', '', { fifths: 0 }, [new Part('Piano', [upper, lower])]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);

    const lowerStaff = layout.pages[0].systemLayouts[0].staffLayouts[1];

    const centre = (kind: string, noteIndex?: number) => {
      const box = renderer.markingBoxes.find(
        (b) => b.kind === kind && (noteIndex === undefined || b.noteIndex === noteIndex),
      )!;
      return (box.top + box.bottom) / 2;
    };

    // The bass staff's bottom line: four spaces under its top line.
    const bottomLine = lowerStaff.y + 4 * DEFAULT_LAYOUT_CONFIG.staffLineSpacing;

    return { p: centre('dynamic', 0), hairpin: centre('hairpin'), top: lowerStaff.y, bottomLine };
  };

  it('keeps the left hand on the shared line unless moved', () => {
    const { p, hairpin, top } = render();
    expect(p).toBeLessThan(top);
    expect(hairpin).toBeLessThan(top);
  });

  it('writes the moved dynamic and its hairpin under the bass staff', () => {
    const { p, hairpin, bottomLine } = render('below');
    expect(p).toBeGreaterThan(bottomLine);
    expect(hairpin).toBeGreaterThan(bottomLine);
    expect(Math.abs(hairpin - p)).toBeLessThan(DEFAULT_LAYOUT_CONFIG.staffLineSpacing * 1.5);
  });
});
