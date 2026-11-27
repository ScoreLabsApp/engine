import { describe, expect, it } from 'vitest';

import { hasPremiumFeatures, usePremiumFeatures } from './tier';

describe('Viewer Tier Utils', () => {
  describe('hasPremiumFeatures and usePremiumFeatures', () => {
    it('should return true for premium tier', () => {
      expect(hasPremiumFeatures('premium')).toBe(true);
      expect(usePremiumFeatures('premium')).toBe(true);
    });

    it('should return true for school tier', () => {
      expect(hasPremiumFeatures('school')).toBe(true);
      expect(usePremiumFeatures('school')).toBe(true);
    });

    it('should return false for free tier', () => {
      expect(hasPremiumFeatures('free')).toBe(false);
      expect(usePremiumFeatures('free')).toBe(false);
      expect(hasPremiumFeatures(undefined)).toBe(false);
      expect(hasPremiumFeatures('')).toBe(false);
    });
  });
});
