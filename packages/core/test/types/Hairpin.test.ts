import { describe, expect, it } from 'vitest';

import { HairpinType, isCrescendo, isDecrescendo } from '../../src/types/Hairpin';

describe('Hairpin', () => {
  describe('isCrescendo', () => {
    it('should return true for crescendo type', () => {
      expect(isCrescendo({ type: HairpinType.Crescendo, placement: 'start' })).toBe(true);
    });

    it('should return false for decrescendo type', () => {
      expect(isCrescendo({ type: HairpinType.Decrescendo, placement: 'start' })).toBe(false);
    });
  });

  describe('isDecrescendo', () => {
    it('should return true for decrescendo type', () => {
      expect(isDecrescendo({ type: HairpinType.Decrescendo, placement: 'start' })).toBe(true);
    });

    it('should return false for crescendo type', () => {
      expect(isDecrescendo({ type: HairpinType.Crescendo, placement: 'start' })).toBe(false);
    });
  });
});
