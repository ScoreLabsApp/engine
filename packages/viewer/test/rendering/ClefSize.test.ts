import { DEFAULT_LAYOUT_CONFIG } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { getClefWidth } from '../../layouts/LayoutUtils';
import { Clef } from '../../models/types';
import {
  BASS_CLEF_HEIGHT,
  TREBLE_CLEF_HEIGHT,
  drawBassClef,
  drawTrebleClef,
} from '../../rendering/glyphs/ClefGlyphs';

/**
 * Clefs have conventional sizes measured in staff spaces: a G clef spans about seven of them,
 * an F clef about three and a half. Ours were drawn at 79% and 86% of those, which reads as
 * timid beside a published score and is most obvious on a grand staff, where the treble was
 * undersized more than the bass.
 *
 * These measure the drawn path rather than the constants, so a change to the path data or to
 * the scale arithmetic is caught either way.
 */
describe('clef size', () => {
  const LS = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
  const MIDDLE_Y = 200;

  /** The drawn bounding box of a clef, in staff spaces relative to the middle line. */
  function drawnBox(which: 'treble' | 'bass') {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const xs: number[] = [];
    const ys: number[] = [];
    let tx = 0;
    let ty = 0;
    let sx = 1;
    let sy = 1;

    vi.spyOn(ctx, 'translate').mockImplementation((x: number, y: number) => {
      tx = x;
      ty = y;
    });
    vi.spyOn(ctx, 'scale').mockImplementation((x: number, y: number) => {
      sx = x;
      sy = y;
    });

    const record = (...nums: number[]) => {
      for (let i = 0; i + 1 < nums.length; i += 2) {
        xs.push(tx + nums[i] * sx);
        ys.push(ty + nums[i + 1] * sy);
      }
    };

    vi.spyOn(ctx, 'moveTo').mockImplementation((...a: number[]) => record(...a));
    vi.spyOn(ctx, 'lineTo').mockImplementation((...a: number[]) => record(...a));
    vi.spyOn(ctx, 'quadraticCurveTo').mockImplementation((...a: number[]) => record(...a));

    if (which === 'treble') {
      drawTrebleClef(ctx, 0, MIDDLE_Y, LS, DEFAULT_LAYOUT_CONFIG.trebleClefYOffset, 1);
    } else {
      drawBassClef(ctx, 0, MIDDLE_Y, LS, DEFAULT_LAYOUT_CONFIG.bassClefYOffset, 1);
    }

    return {
      height: (Math.max(...ys) - Math.min(...ys)) / LS,
      width: (Math.max(...xs) - Math.min(...xs)) / LS,
      // Staff positions, in half spaces from the middle line, positive upward.
      top: ((MIDDLE_Y - Math.min(...ys)) / LS) * 2,
      bottom: ((MIDDLE_Y - Math.max(...ys)) / LS) * 2,
    };
  }

  it('draws the treble clef about seven staff spaces tall', () => {
    expect(drawnBox('treble').height).toBeCloseTo(TREBLE_CLEF_HEIGHT, 1);
    expect(TREBLE_CLEF_HEIGHT).toBeCloseTo(7.0, 5);
  });

  it('draws the bass clef about three and a half staff spaces tall', () => {
    expect(drawnBox('bass').height).toBeCloseTo(BASS_CLEF_HEIGHT, 1);
    expect(BASS_CLEF_HEIGHT).toBeCloseTo(3.5, 5);
  });

  it('makes the treble twice the bass, as engraved clefs are', () => {
    const ratio = drawnBox('treble').height / drawnBox('bass').height;
    expect(ratio).toBeGreaterThan(1.8);
    expect(ratio).toBeLessThan(2.2);
  });

  it('reaches above the staff and below it with the treble', () => {
    // The G clef overshoots the staff at both ends: its top clears the fifth line and its
    // tail hangs below the first.
    const box = drawnBox('treble');
    expect(box.top).toBeGreaterThan(4);
    expect(box.bottom).toBeLessThan(-4);
  });

  it('keeps the bass clef inside the staff', () => {
    // The F clef starts around the fourth line and hooks down toward the second; it should
    // not spill past either outer line.
    const box = drawnBox('bass');
    expect(box.top).toBeLessThanOrEqual(5);
    expect(box.bottom).toBeGreaterThanOrEqual(-5);
  });

  it('reserves at least as much width as it draws', () => {
    for (const [clef, which] of [
      [Clef.Treble, 'treble'],
      [Clef.Bass, 'bass'],
    ] as const) {
      const reserved = getClefWidth(clef, DEFAULT_LAYOUT_CONFIG) / LS;
      expect(reserved).toBeGreaterThan(drawnBox(which).width);
    }
  });

  it('reserves the same for a clef and its octave-transposing variant', () => {
    // They share a scale, so the layout must not budget differently for them.
    expect(getClefWidth(Clef.Treble8vaBassa, DEFAULT_LAYOUT_CONFIG)).toBeCloseTo(
      getClefWidth(Clef.Treble, DEFAULT_LAYOUT_CONFIG),
      6,
    );
    expect(getClefWidth(Clef.Bass8vaBassa, DEFAULT_LAYOUT_CONFIG)).toBeCloseTo(
      getClefWidth(Clef.Bass, DEFAULT_LAYOUT_CONFIG),
      6,
    );
  });
});
