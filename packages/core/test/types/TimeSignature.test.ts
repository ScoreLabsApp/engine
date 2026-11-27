import { describe, expect, it } from 'vitest';

import { isSymbolicTimeSignature } from '../../src/types/TimeSignature';

describe('TimeSignature', () => {
  describe('isSymbolicTimeSignature', () => {
    it('should return true for common time', () => {
      expect(isSymbolicTimeSignature({ beats: 4, beatType: 4, symbol: 'common' })).toBe(true);
    });

    it('should return true for cut time', () => {
      expect(isSymbolicTimeSignature({ beats: 2, beatType: 2, symbol: 'cut' })).toBe(true);
    });

    it('should return false for normal time signature', () => {
      expect(isSymbolicTimeSignature({ beats: 4, beatType: 4, symbol: 'normal' })).toBe(false);
      expect(isSymbolicTimeSignature({ beats: 4, beatType: 4 })).toBe(false);
    });

    it('should return false for other time signatures like 3/4', () => {
      expect(isSymbolicTimeSignature({ beats: 3, beatType: 4 })).toBe(false);
    });
  });
});
