import { describe, expect, it } from 'vitest';

import {
  EXPECTED_REMAINDER,
  EXPIRATION_MS,
  TOKEN_MODULUS,
  generateObfuscatedToken,
  getEffectiveToken,
  getTierFromUser,
  hasPremiumFeatures,
  isUserFree,
  isUserPremium,
  packToken,
  unpackToken,
} from '../../src/utils/tier.js';

describe('tier utilities', () => {
  it('generates premium/school tokens congruent to EXPECTED_REMAINDER mod TOKEN_MODULUS', () => {
    for (let i = 0; i < 20; i++) {
      expect(generateObfuscatedToken('premium') % TOKEN_MODULUS).toBe(EXPECTED_REMAINDER);
      expect(generateObfuscatedToken('school') % TOKEN_MODULUS).toBe(EXPECTED_REMAINDER);
      expect(generateObfuscatedToken('free') % TOKEN_MODULUS).not.toBe(EXPECTED_REMAINDER);
    }
  });

  it('packs and unpacks a token cleanly and rejects tampered signatures or wrong salt', () => {
    const token = generateObfuscatedToken('premium');
    const now = Date.now();
    const packed = packToken(token, now, 'user-uuid-123');

    expect(unpackToken(packed, 'user-uuid-123')).toEqual({ token, timestamp: now });
    expect(unpackToken(packed, 'wrong-salt')).toBeNull();
    expect(unpackToken(`${packed}0`, 'user-uuid-123')).toBeNull();
    expect(unpackToken('malformed', 'user-uuid-123')).toBeNull();
  });

  it('evaluates active, expired, and missing tokens correctly', () => {
    const salt = 'user-uuid-456';
    const premToken = generateObfuscatedToken('premium');
    const freshPacked = packToken(premToken, Date.now() - 1000, salt);
    const expiredPacked = packToken(premToken, Date.now() - EXPIRATION_MS - 1000, salt);

    expect(isUserPremium({ uuid: salt, accessToken: freshPacked })).toBe(true);
    expect(isUserFree({ uuid: salt, accessToken: freshPacked })).toBe(false);
    expect(getTierFromUser({ uuid: salt, accessToken: freshPacked })).toBe('premium');

    expect(isUserPremium({ uuid: salt, accessToken: expiredPacked })).toBe(false);
    expect(getEffectiveToken({ uuid: salt, accessToken: expiredPacked })).toBe(0);
    expect(
      getEffectiveToken({ uuid: salt, accessToken: expiredPacked }, { checkExpiration: false }),
    ).toBe(premToken);

    expect(isUserPremium(null)).toBe(false);
    expect(hasPremiumFeatures('premium')).toBe(true);
    expect(hasPremiumFeatures('school')).toBe(true);
    expect(hasPremiumFeatures('free')).toBe(false);
  });
});
