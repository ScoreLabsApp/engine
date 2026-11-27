import { describe, expect, it } from 'vitest';

import {
  EXPECTED_REMAINDER,
  EXPIRATION_MS,
  TOKEN_MODULUS,
  hasPremiumFeatures,
  isUserFree,
  isUserPremium,
  unpackToken,
  usePremiumFeatures,
} from './tier';

// Helper to simulate packing for testing purposes
function packTokenForTest(token: number, timestamp: number, salt: string): string {
  const saltNum = salt.split('').reduce((acc, char, i) => acc + char.charCodeAt(0) * (i + 1), 0);

  const tHex = token.toString(16);
  const timeKey = (saltNum ^ token) % 1000000;
  const oTime = (BigInt(timestamp) ^ BigInt(timeKey)).toString(16);

  const sigPayload = `${token}:${timestamp}:${salt}`;
  let sig = 0;

  for (let i = 0; i < sigPayload.length; i++) {
    sig = (sig << 5) - sig + sigPayload.charCodeAt(i);
    sig |= 0;
  }

  const sHex = Math.abs(sig).toString(16);

  return `${tHex}-${oTime}-${sHex}`;
}

describe('Viewer Tier Utils', () => {
  const salt = 'viewer-salt';

  describe('unpackToken', () => {
    it('should correctly unpack a valid token', () => {
      const token = 2345;
      const timestamp = Date.now();
      const packed = packTokenForTest(token, timestamp, salt);
      const unpacked = unpackToken(packed, salt);

      expect(unpacked).not.toBeNull();
      expect(unpacked?.token).toBe(token);
      expect(unpacked?.timestamp).toBe(timestamp);
    });

    it('should return null for invalid signature', () => {
      const packed = packTokenForTest(1234, Date.now(), salt);
      const segments = packed.split('-');
      segments[2] = 'bad';
      expect(unpackToken(segments.join('-'), salt)).toBeNull();
    });
  });

  describe('isUserPremium and isUserFree', () => {
    it('should identify premium token', () => {
      const token = 100 * TOKEN_MODULUS + EXPECTED_REMAINDER; // Satisfies modulus
      const accessToken = packTokenForTest(token, Date.now(), salt);
      const user = { uuid: salt, accessToken };

      expect(isUserPremium(user)).toBe(true);
      expect(isUserFree(user)).toBe(false);
    });

    it('should identify free token', () => {
      const token = 100 * TOKEN_MODULUS + EXPECTED_REMAINDER + 1; // Fails modulus
      const accessToken = packTokenForTest(token, Date.now(), salt);
      const user = { uuid: salt, accessToken };

      expect(isUserPremium(user)).toBe(false);
      expect(isUserFree(user)).toBe(true);
    });

    it('should preserve signed tier state across token lifetimes', () => {
      const token = 100 * TOKEN_MODULUS + EXPECTED_REMAINDER;
      const longAgo = Date.now() - EXPIRATION_MS - 5000;
      const accessToken = packTokenForTest(token, longAgo, salt);
      const user = { uuid: salt, accessToken };

      expect(isUserPremium(user)).toBe(true);
      expect(isUserFree(user)).toBe(false);
    });
  });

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
      expect(hasPremiumFeatures(undefined)).toBe(false);
      expect(hasPremiumFeatures('')).toBe(false);
    });
  });
});
