import { describe, expect, it } from 'vitest';

import { Duration, decomposeDuration } from '../../src/types/Duration';

describe('Duration', () => {
  describe('decomposeDuration', () => {
    it('should decompose 8.0 into a breve note', () => {
      const result = decomposeDuration(8.0);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ duration: Duration.Breve, dotCount: 0, val: 8 });
    });

    it('should decompose 12.0 into a dotted breve note', () => {
      const result = decomposeDuration(12.0);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ duration: Duration.Breve, dotCount: 1, val: 12 });
    });

    it('should decompose 4.0 into a whole note', () => {
      const result = decomposeDuration(4.0);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ duration: Duration.Whole, dotCount: 0, val: 4 });
    });

    it('should decompose 3.0 into a dotted half note', () => {
      const result = decomposeDuration(3.0);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ duration: Duration.Half, dotCount: 1, val: 3 });
    });

    it('should decompose 1.5 into a dotted quarter note', () => {
      const result = decomposeDuration(1.5);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ duration: Duration.Quarter, dotCount: 1, val: 1.5 });
    });

    it('should decompose 1.0 into a quarter note', () => {
      const result = decomposeDuration(1.0);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ duration: Duration.Quarter, dotCount: 0, val: 1 });
    });

    it('should decompose complex durations like 5.0 (whole + quarter)', () => {
      const result = decomposeDuration(5.0);
      expect(result).toHaveLength(2);
      expect(result[0].duration).toBe(Duration.Whole);
      expect(result[1].duration).toBe(Duration.Quarter);
    });

    it('should decompose 0.75 into a dotted eighth note', () => {
      const result = decomposeDuration(0.75);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ duration: Duration.Eighth, dotCount: 1, val: 0.75 });
    });

    it('should handle small remaining values within tolerance', () => {
      const result = decomposeDuration(1.0001);
      expect(result).toHaveLength(1);
      expect(result[0].duration).toBe(Duration.Quarter);
    });

    it('should stop for values smaller than 0.001', () => {
      const result = decomposeDuration(0.0005);
      expect(result).toHaveLength(0);
    });
  });
});
