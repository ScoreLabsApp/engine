import { Clef, PreMeasure } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig } from '../../layouts/LayoutConfig';
import { calculatePreMeasureLayout } from '../../layouts/PreMeasureLayout';

describe('PreMeasureLayout', () => {
  const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);

  it('should calculate layout for clef only', () => {
    const pm = new PreMeasure(Clef.Treble);
    const layout = calculatePreMeasureLayout(pm, 0, config);

    expect(layout.clefX).toBeDefined();
    expect(layout.keySigX).toBeUndefined();
    expect(layout.timeSigX).toBeUndefined();
    expect(layout.width).toBeGreaterThan(0);
  });

  it('should calculate layout for clef and key signature', () => {
    const pm = new PreMeasure(Clef.Treble, { fifths: 3 });
    const layout = calculatePreMeasureLayout(pm, 0, config);

    expect(layout.clefX).toBeDefined();
    expect(layout.keySigX).toBeDefined();
    expect(layout.keySigX).toBeGreaterThan(layout.clefX!);
    expect(layout.timeSigX).toBeUndefined();
  });

  it('should respect max widths (alignment across staves)', () => {
    const pm = new PreMeasure(Clef.Treble);
    const maxClefWidth = 100;
    const layout = calculatePreMeasureLayout(pm, 0, config, maxClefWidth);

    // width should include maxClefWidth
    expect(layout.width).toBeGreaterThan(maxClefWidth);
  });

  it('should handle empty pre-measure', () => {
    const pm = new PreMeasure();
    const layout = calculatePreMeasureLayout(pm, 0, config);

    expect(layout.clefX).toBeUndefined();
    expect(layout.keySigX).toBeUndefined();
    expect(layout.timeSigX).toBeUndefined();
    // Padding only
    expect(layout.width).toBe(1.0 * config.staffLineSpacing);
  });
});
