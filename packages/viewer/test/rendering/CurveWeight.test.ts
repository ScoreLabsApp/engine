import { DEFAULT_LAYOUT_CONFIG } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { drawCurve } from '../../rendering/glyphs/DecorationGlyphs';
import { ENGRAVING_DEFAULTS } from '../../rendering/glyphs/engravingDefaults';

/**
 * How heavy a slur or tie is drawn.
 *
 * Bravura declares both: `slurMidpointThickness` 0.22 staff spaces and
 * `slurEndpointThickness` 0.1, with the identical pair for ties. The curve is built as two
 * cubics that share their x control points, so its thickness at any point is the vertical gap
 * between them — which is *not* the offset applied to the control points. Offsetting the two
 * control points by `m` gives an apex of only 0.75·m, so a curve nominally 0.15 spaces thick
 * measured 0.1125 and every slur on the page read thin.
 *
 * These measure the shape that is actually emitted, so that arithmetic cannot drift back.
 */
describe('slur and tie weight', () => {
  const LS = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;

  interface Path {
    start: [number, number];
    outer: number[];
    tip: [number, number];
    inner: number[];
  }

  /** Capture the two cubics `drawCurve` emits. */
  function capture(direction: 'up' | 'down', curvature: number, x2 = 200): Path {
    const ctx = document.createElement('canvas').getContext('2d')!;
    let start: [number, number] = [0, 0];
    let tip: [number, number] | null = null;
    const curves: number[][] = [];

    vi.spyOn(ctx, 'moveTo').mockImplementation((x: number, y: number) => {
      start = [x, y];
    });
    vi.spyOn(ctx, 'lineTo').mockImplementation((x: number, y: number) => {
      tip = [x, y];
    });
    vi.spyOn(ctx, 'bezierCurveTo').mockImplementation((...args: number[]) => {
      curves.push(args);
    });

    drawCurve(ctx, 20, 100, x2, 100, direction, LS, curvature);

    expect(curves).toHaveLength(2);

    // A curve that comes to a point emits no `lineTo` across the tip: the inner edge simply
    // starts where the outer one ended. Defaulting to that keeps the measurement meaningful
    // for such a shape rather than reading a stale origin, which is what these tests exist
    // to distinguish.
    const outer = curves[0]!;
    if (tip === null) tip = [outer[4]!, outer[5]!];

    return { start, outer, tip, inner: curves[1]! };
  }

  /** A cubic's y at parameter t. */
  function cubicY(y0: number, c1y: number, c2y: number, y3: number, t: number): number {
    const u = 1 - t;
    return u * u * u * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y3;
  }

  /** The gap between the two edges, in staff spaces, at parameter t along the curve. */
  function thicknessAt(p: Path, t: number): number {
    const outerY = cubicY(p.start[1], p.outer[1]!, p.outer[3]!, p.outer[5]!, t);
    // The inner curve is emitted travelling the other way, so its parameter runs backwards.
    const innerY = cubicY(p.tip[1], p.inner[1]!, p.inner[3]!, p.inner[5]!, 1 - t);

    return Math.abs(outerY - innerY) / LS;
  }

  for (const direction of ['up', 'down'] as const) {
    it(`is ${ENGRAVING_DEFAULTS.slurMidpointThickness} spaces at the apex, ${direction}`, () => {
      const p = capture(direction, 0.8);

      expect(thicknessAt(p, 0.5)).toBeCloseTo(ENGRAVING_DEFAULTS.slurMidpointThickness, 6);
    });

    it(`does not come to a point at either end, ${direction}`, () => {
      const p = capture(direction, 0.8);

      expect(thicknessAt(p, 0)).toBeCloseTo(ENGRAVING_DEFAULTS.slurEndpointThickness, 6);
      expect(thicknessAt(p, 1)).toBeCloseTo(ENGRAVING_DEFAULTS.slurEndpointThickness, 6);
    });
  }

  it('gives a tie the same weight as a slur', () => {
    // Bravura's tie thicknesses equal its slur thicknesses, so the one curvature argument that
    // distinguishes the two shapes must not also change their weight.
    const tie = capture('up', 0.5);
    const slur = capture('up', 0.8);

    expect(thicknessAt(tie, 0.5)).toBeCloseTo(thicknessAt(slur, 0.5), 6);
  });

  it('keeps the outer edge anchored on the attachment points', () => {
    // The stacking engine placed the curve by its outer edge. Thickening it must grow the
    // shape inward, or every slur moves off what it was cleared of.
    const p = capture('up', 0.8);

    expect(p.start).toEqual([20, 100]);
    expect(p.outer[4]).toBe(200);
    expect(p.outer[5]).toBe(100);
  });

  it('is thicker in the middle than at the ends', () => {
    const p = capture('up', 0.8);

    expect(thicknessAt(p, 0.5)).toBeGreaterThan(thicknessAt(p, 0.15));
    expect(thicknessAt(p, 0.15)).toBeGreaterThan(thicknessAt(p, 0));
  });
});
