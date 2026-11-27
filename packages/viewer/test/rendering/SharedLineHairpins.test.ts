import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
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
 * One instruction on the line between a keyboard's hands is printed once. Granados's *Valses
 * poéticos* marks the right hand "cresc. - - -" and the left hand a crescendo wedge over the same
 * bars, and the two were drawn through each other.
 */
describe('hairpins on the line between the hands', () => {
  // Four crotchets; the hairpin opens on `from` and closes on the last. The words start a beat
  // before the wedge, as in the Granados, so the two are not one span written twice.
  const hand = (pitch: number, clef: Clef, style: 'text' | 'wedge', from: number) => {
    const notes = [0, 1, 2, 3].map((i) => {
      const ns = new NoteSet([new Note(Duration.Quarter, new Pitch(pitch))]);
      if (i === from)
        return ns.withHairpin({ type: HairpinType.Crescendo, placement: 'start', style });
      if (i === 3) return ns.withHairpin({ type: HairpinType.Crescendo, placement: 'stop', style });
      return ns;
    });
    return new Staff(clef, [new Measure([notes])]);
  };

  const hairpinsDrawn = (leftStyle: 'text' | 'wedge') => {
    const score = new Score('Valses', '', { fifths: 0 }, [
      new Part('Piano', [hand(72, Clef.Treble, 'text', 0), hand(48, Clef.Bass, leftStyle, 1)]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer.render(score, layout, 0);
    return renderer.markingBoxes.filter((b) => b.kind.toLowerCase().includes('hairpin')).length;
  };

  it('prints a crescendo written in both hands once', () => {
    expect(hairpinsDrawn('wedge')).toBe(1);
  });
});
