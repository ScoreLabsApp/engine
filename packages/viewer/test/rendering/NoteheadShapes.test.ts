import { Duration } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { drawNotehead } from '../../rendering/glyphs/NoteGlyphs';

/**
 * A minim is not the outline of a crotchet, and a semibreve is different again. Stroking one
 * shape for all three gave a minim that read as a smudge and a semibreve indistinguishable
 * from it.
 *
 * These assert the *relationships* between the three glyphs rather than exact path data, so
 * the shapes can be tuned without the tests becoming a copy of the implementation.
 */
describe('notehead shapes', () => {
  const LS = 10.4; // One unit per glyph unit, which keeps the numbers readable.

  /** The ellipses a notehead draws, as {rx, ry, rotation}. */
  function ellipsesFor(duration: Duration) {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const ellipses: { rx: number; ry: number; rotation: number }[] = [];

    vi.spyOn(ctx, 'ellipse').mockImplementation(
      (_x: number, _y: number, rx: number, ry: number, rotation: number) => {
        ellipses.push({ rx, ry, rotation });
      },
    );

    drawNotehead(ctx, 0, 0, duration, LS);
    return ellipses;
  }

  /** Bounding half-width and half-height of a rotated ellipse. */
  const box = (e: { rx: number; ry: number; rotation: number }) => ({
    w: Math.hypot(e.rx * Math.cos(e.rotation), e.ry * Math.sin(e.rotation)),
    h: Math.hypot(e.rx * Math.sin(e.rotation), e.ry * Math.cos(e.rotation)),
  });

  it('draws a ring for the minim — an outer shape and a counter', () => {
    expect(ellipsesFor(Duration.Half)).toHaveLength(2);
  });

  it('draws a ring for the semibreve too', () => {
    expect(ellipsesFor(Duration.Whole)).toHaveLength(2);
  });

  it('draws the crotchet as a solid path, not a ring', () => {
    expect(ellipsesFor(Duration.Quarter)).toHaveLength(0);
  });

  it('makes the semibreve wider than the minim', () => {
    const semibreve = box(ellipsesFor(Duration.Whole)[0]);
    const minim = box(ellipsesFor(Duration.Half)[0]);

    expect(semibreve.w).toBeGreaterThan(minim.w * 1.2);
  });

  it('keeps both heads one staff space tall', () => {
    for (const duration of [Duration.Whole, Duration.Half]) {
      expect(box(ellipsesFor(duration)[0]).h * 2).toBeCloseTo(LS, 0);
    }
  });

  it('runs the minim’s counter along its own tilt — wider than it is tall', () => {
    const counter = box(ellipsesFor(Duration.Half)[1]);
    expect(counter.w).toBeGreaterThan(counter.h);
  });

  it('runs the semibreve’s counter across the tilt — taller than it is wide', () => {
    // This is what puts the weight at the left and right, which is how a semibreve reads.
    const counter = box(ellipsesFor(Duration.Whole)[1]);
    expect(counter.h).toBeGreaterThan(counter.w);
  });

  it('keeps every counter inside its own head', () => {
    for (const duration of [Duration.Whole, Duration.Half]) {
      const [outer, counter] = ellipsesFor(duration).map(box);
      expect(counter.w).toBeLessThan(outer.w);
      expect(counter.h).toBeLessThan(outer.h);
    }
  });
});
