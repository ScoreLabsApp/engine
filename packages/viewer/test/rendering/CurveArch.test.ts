import { describe, expect, it } from 'vitest';

import {
  curveArchHeight,
  curvePath,
  exactArchCurvature,
  slurCurvatureFor,
} from '../../rendering/glyphs/DecorationGlyphs';

/**
 * A slur's arch is the span's own depth plus what `slurCurvatureFor` adds to it — which cannot
 * go below the span's depth. A long slur fitted flat under the words between a keyboard's
 * hands needs less, and asks for it exactly (`exactArchCurvature`).
 */
describe('curve arch', () => {
  const ls = 10;

  it('cannot draw a long slur shallower than its span', () => {
    const span = 300;
    const asked = ls * 1.2;
    expect(curveArchHeight(span, ls, slurCurvatureFor(span, asked, ls))).toBeGreaterThan(ls * 2.5);
  });

  it('draws exactly the arch asked for, whatever the span', () => {
    const curvature = exactArchCurvature(ls * 1.2, ls);
    expect(curveArchHeight(300, ls, curvature)).toBeCloseTo(ls * 1.2);
    expect(curveArchHeight(40, ls, curvature)).toBeCloseTo(ls * 1.2);
  });

  it('puts the drawn apex three quarters of the arch off the chord', () => {
    const points = curvePath(0, 100, 300, 100, 'down', ls, exactArchCurvature(ls * 1.2, ls), 16);
    const apex = Math.max(...points.map((p) => p.y));
    expect(apex - 100).toBeCloseTo(ls * 1.2 * 0.75, 1);
  });

  it('leaves ties and ordinary slurs as they were', () => {
    expect(curveArchHeight(100, ls, 0.5)).toBeCloseTo(ls * 0.25 + ls * 0.5);
    expect(curveArchHeight(100, ls, 0.8)).toBeCloseTo(ls * 0.4 + 15);
  });

  it('shapes asymmetric control points for steep rising or falling slurs', () => {
    // Upwards-curving slur that rises steeply (start lower y=150, end higher y=50)
    const points = curvePath(0, 150, 100, 50, 'up', ls, 0.8, 16);
    // Chord line at x: y_chord(x) = 150 - x.
    // Offset from chord: y_chord(x) - y(x).
    const offsets = points.map((p) => 150 - p.x - p.y);
    const maxOffsetIdx = offsets.indexOf(Math.max(...offsets));
    // The maximum offset from the chord occurs in the first half (index < 8 out of 16)
    expect(maxOffsetIdx).toBeLessThan(8);
  });
});
