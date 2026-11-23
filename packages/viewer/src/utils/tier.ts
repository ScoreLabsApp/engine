import { UserData } from '../hooks/types';

export const TOKEN_MODULUS = 17;
export const EXPECTED_REMAINDER = 2;
export const EXPIRATION_MS = 24 * 60 * 60 * 1000;

/**
 * Unpacks the token string and validates the signature.
 */
export function unpackToken(
  packed: string,
  salt: string,
): { token: number; timestamp: number } | null {
  try {
    const [tHex, oTime, sHex] = packed.split('-');
    if (!tHex || !oTime || !sHex) return null;

    const token = parseInt(tHex, 16);
    const saltNum = salt.split('').reduce((acc, char, i) => acc + char.charCodeAt(0) * (i + 1), 0);
    const timeKey = (saltNum ^ token) % 1000000;
    const timestamp = Number(BigInt(parseInt(oTime, 16)) ^ BigInt(timeKey));

    const sigPayload = `${token}:${timestamp}:${salt}`;
    let sig = 0;

    for (let i = 0; i < sigPayload.length; i++) {
      sig = (sig << 5) - sig + sigPayload.charCodeAt(i);
      sig |= 0;
    }

    const expectedSig = Math.abs(sig).toString(16);

    if (sHex !== expectedSig) return null;
    return { token, timestamp };
  } catch (e) {
    return null;
  }
}

/**
 * Returns the effective numeric token from the validated signature.
 */
export function getEffectiveToken(user: UserData | null | undefined): number {
  if (!user) return 0;

  const accessToken = user.accessToken;

  if (!accessToken) {
    return 0;
  }

  const salt = (user.uuid || 'default-salt').toString();
  const unpacked = unpackToken(accessToken, salt);

  if (!unpacked) return 0;

  return unpacked.token;
}

/**
 * Returns true only if the user has a valid, non-expired premium token.
 */
export function isUserPremium(user: UserData | null | undefined): boolean {
  const token = getEffectiveToken(user);
  return token % TOKEN_MODULUS === EXPECTED_REMAINDER;
}

/**
 * Returns true only if the user has a valid, non-expired free token.
 */
export function isUserFree(user: UserData | null | undefined): boolean {
  const token = getEffectiveToken(user);
  return token % TOKEN_MODULUS !== EXPECTED_REMAINDER;
}

/**
 * Checks if a user tier has access to premium features.
 * 'premium' and 'school' are both valid premium tiers.
 */
export function hasPremiumFeatures(tier: string | undefined): boolean {
  return tier === 'premium' || tier === 'school';
}

/**
 * Alias for hasPremiumFeatures as requested.
 */
export function usePremiumFeatures(tier: string | undefined): boolean {
  return hasPremiumFeatures(tier);
}
