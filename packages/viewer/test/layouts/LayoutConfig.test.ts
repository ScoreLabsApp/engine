import { describe, expect, it } from 'vitest';

import {
  DEFAULT_LAYOUT_CONFIG,
  PAPER_DIMENSIONS,
  resolveLayoutConfig,
} from '../../layouts/LayoutConfig';

describe('LayoutConfig', () => {
  it('should have correct paper dimensions', () => {
    expect(PAPER_DIMENSIONS.A4).toEqual({ width: 794, height: 1123 });
  });

  describe('resolveLayoutConfig', () => {
    it('should scale relative values by staffLineSpacing', () => {
      const U = 20;
      const config = {
        ...DEFAULT_LAYOUT_CONFIG,
        staffLineSpacing: U,
        staffMargin: 2, // relative
      };

      const resolved = resolveLayoutConfig(config);

      // staffMargin should be 2 * U
      expect(resolved.staffMargin).toBe(2 * U);

      // Check titleStyle font size scaling (relative to 12)
      // (12 / 12) * U = U
      expect(resolved.titleStyle.fontSize).toBe(
        (DEFAULT_LAYOUT_CONFIG.titleStyle.fontSize / 12) * U,
      );
    });

    it('should preserve non-scaled properties', () => {
      const config = { ...DEFAULT_LAYOUT_CONFIG, musicFont: 'Jazz' as const };
      const resolved = resolveLayoutConfig(config);
      expect(resolved.musicFont).toBe('Jazz');
    });

    it('scales the stroke weights that were added after the first release', () => {
      const U = 20;
      const resolved = resolveLayoutConfig({ ...DEFAULT_LAYOUT_CONFIG, staffLineSpacing: U });

      expect(resolved.barlineWidth).toBe(DEFAULT_LAYOUT_CONFIG.barlineWidth * U);
      expect(resolved.ledgerLineWidth).toBe(DEFAULT_LAYOUT_CONFIG.ledgerLineWidth * U);
      expect(resolved.stemWidth).toBe(DEFAULT_LAYOUT_CONFIG.stemWidth * U);
      expect(resolved.beamSpacing).toBe(DEFAULT_LAYOUT_CONFIG.beamSpacing * U);
      expect(resolved.barlineSeparation).toBe(DEFAULT_LAYOUT_CONFIG.barlineSeparation * U);
      expect(resolved.repeatBarlineDotSeparation).toBe(
        DEFAULT_LAYOUT_CONFIG.repeatBarlineDotSeparation * U,
      );
      expect(resolved.dashedBarlineDashLength).toBe(
        DEFAULT_LAYOUT_CONFIG.dashedBarlineDashLength * U,
      );
      expect(resolved.dashedBarlineGapLength).toBe(
        DEFAULT_LAYOUT_CONFIG.dashedBarlineGapLength * U,
      );
      expect(resolved.bracketThickness).toBe(DEFAULT_LAYOUT_CONFIG.bracketThickness * U);
      expect(resolved.subBracketThickness).toBe(DEFAULT_LAYOUT_CONFIG.subBracketThickness * U);
    });

    it('falls back to the standard weight for a config saved before the split', () => {
      // A LayoutConfig persisted with a score predates these fields. It must still resolve
      // rather than producing NaN widths that draw nothing.
      const legacy = { ...DEFAULT_LAYOUT_CONFIG, staffLineSpacing: 10 } as Record<string, unknown>;
      delete legacy.barlineWidth;
      delete legacy.ledgerLineWidth;
      delete legacy.stemWidth;
      delete legacy.beamSpacing;
      delete legacy.staffLineWidth;

      const resolved = resolveLayoutConfig(legacy as unknown as typeof DEFAULT_LAYOUT_CONFIG);

      for (const w of [
        resolved.barlineWidth,
        resolved.ledgerLineWidth,
        resolved.stemWidth,
        resolved.beamSpacing,
        resolved.staffLineWidth,
      ]) {
        expect(Number.isFinite(w)).toBe(true);
        expect(w).toBeGreaterThan(0);
      }
    });
  });

  /**
   * Engraved music reads partly by stroke weight: a barline is heavier than a staff line, a
   * ledger line heavier still. These all shared one `thinLineWidth` until the weights were
   * split apart, which flattened that hierarchy. The point of this block is to fail if they
   * ever collapse back together.
   */
  describe('stroke weight hierarchy', () => {
    const c = DEFAULT_LAYOUT_CONFIG;

    it('draws barlines heavier than staff lines', () => {
      expect(c.barlineWidth).toBeGreaterThan(c.staffLineWidth);
    });

    it('draws ledger lines at least as heavy as barlines', () => {
      expect(c.ledgerLineWidth).toBeGreaterThanOrEqual(c.barlineWidth);
    });

    it('draws the heavy barline well above every thin stroke', () => {
      expect(c.thickLineWidth).toBeGreaterThan(3 * c.staffLineWidth);
    });

    it('makes a beam far heavier than a stem', () => {
      expect(c.beamThickness).toBeGreaterThan(3 * c.stemWidth);
    });

    it('separates beams by less than their own thickness', () => {
      expect(c.beamSpacing).toBeLessThan(c.beamThickness);
    });

    it('keeps every weight within the range engraving actually uses', () => {
      for (const w of [
        c.staffLineWidth,
        c.barlineWidth,
        c.ledgerLineWidth,
        c.stemWidth,
        c.beamThickness,
        c.beamSpacing,
        c.thickLineWidth,
      ]) {
        expect(w).toBeGreaterThanOrEqual(0.1);
        expect(w).toBeLessThanOrEqual(0.6);
      }
    });
  });
});
