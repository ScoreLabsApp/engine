import { Clef, Measure, PreMeasure, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig } from '../../layouts/LayoutConfig';
import { calculatePreMeasureLayout } from '../../layouts/PreMeasureLayout';
import { calculateStaffLayout } from '../../layouts/StaffLayout';

const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);

describe('StaffLayout', () => {
  const timeSig = { beats: 4, beatType: 4 };
  const keySig = { fifths: 0 };
  const clef = Clef.Treble;

  it('should layout a staff with multiple measures', () => {
    const measures = [new Measure([[]]), new Measure([[]])];
    const staff = new Staff(clef, measures);
    const pm = new PreMeasure(clef);
    const pmLayout = calculatePreMeasureLayout(pm, 0, config);

    const layout = calculateStaffLayout(
      staff,
      0,
      0,
      0,
      pmLayout.width,
      100,
      500,
      0,
      2,
      keySig,
      timeSig,
      clef,
      config,
      1,
      pmLayout,
    );

    expect(layout.measureLayouts.length).toBe(2);
    expect(layout.height).toBe(config.staffLineSpacing * 4);
    expect(layout.measureLayouts[0].x).toBe(pmLayout.width);
  });

  it('should apply lyrics Y offset', () => {
    const staff = new Staff(clef, [new Measure([[]])]);
    const pmLayout = calculatePreMeasureLayout(new PreMeasure(clef), 0, config);
    const lyricsYOffset = 10;

    const layout = calculateStaffLayout(
      staff,
      0,
      0,
      0,
      pmLayout.width,
      100,
      500,
      0,
      1,
      keySig,
      timeSig,
      clef,
      config,
      1,
      pmLayout,
      undefined,
      lyricsYOffset,
    );

    expect(layout.lyricsYOffset).toBe(lyricsYOffset);
  });
});
