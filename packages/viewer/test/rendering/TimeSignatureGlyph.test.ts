import { DEFAULT_LAYOUT_CONFIG } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { drawTimeSignature } from '../../rendering/glyphs/SignatureGlyphs';

/**
 * The common-time C spans the second staff line to the fourth, centred on the
 * middle line. It used to sit low, because `timeSignatureYOffset` — which
 * positions the two stacked numerals — was applied to the symbol as well.
 */
function placementOf(symbol: 'common' | 'cut') {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const translate = vi.spyOn(ctx, 'translate');
  const scale = vi.spyOn(ctx, 'scale');

  const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
  const middleY = 100;
  drawTimeSignature(ctx, 50, middleY, 4, 4, ls, 'Standard', symbol);

  const [, ty] = translate.mock.calls[0].map(Number);
  const [sx] = scale.mock.calls[0].map(Number);

  // The C occupies 20.45 glyph units in both signs.
  const cHeight = 20.45 * sx;
  const cCentre = ty + (symbol === 'cut' ? 0.025 : 0.225) * sx;

  return { ls, middleY, cHeight, cCentre };
}

describe('common and cut time placement', () => {
  it.each(['common', 'cut'] as const)('%s spans exactly two staff spaces', (symbol) => {
    const { ls, cHeight } = placementOf(symbol);
    expect(cHeight).toBeCloseTo(2 * ls, 5);
  });

  it.each(['common', 'cut'] as const)('%s is centred on the middle line', (symbol) => {
    const { middleY, cCentre } = placementOf(symbol);
    expect(cCentre).toBeCloseTo(middleY, 5);
  });

  it.each(['common', 'cut'] as const)('%s reaches the second and fourth lines', (symbol) => {
    const { ls, middleY, cHeight, cCentre } = placementOf(symbol);
    expect(cCentre - cHeight / 2).toBeCloseTo(middleY - ls, 5);
    expect(cCentre + cHeight / 2).toBeCloseTo(middleY + ls, 5);
  });

  it('draws no separate bar for cut time — the stroke is in the path', () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const stroke = vi.spyOn(ctx, 'stroke');

    drawTimeSignature(
      ctx,
      50,
      100,
      2,
      2,
      DEFAULT_LAYOUT_CONFIG.staffLineSpacing,
      'Standard',
      'cut',
    );

    expect(stroke).not.toHaveBeenCalled();
  });
});
