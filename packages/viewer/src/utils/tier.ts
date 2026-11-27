import {
  EXPECTED_REMAINDER,
  EXPIRATION_MS,
  TOKEN_MODULUS,
  getEffectiveToken as coreGetEffectiveToken,
  hasPremiumFeatures,
  unpackToken,
  usePremiumFeatures,
} from '@scorelabs/core';

import type { UserData } from '../hooks/types';

export {
  EXPECTED_REMAINDER,
  EXPIRATION_MS,
  TOKEN_MODULUS,
  hasPremiumFeatures,
  unpackToken,
  usePremiumFeatures,
};

/**
 * Returns the effective numeric token from the validated signature.
 * Viewer preserves non-expiring check for embedded sessions hydrated once on load.
 */
export function getEffectiveToken(user: UserData | null | undefined): number {
  return coreGetEffectiveToken(user, { checkExpiration: false });
}

export function isUserPremium(user: UserData | null | undefined): boolean {
  const token = getEffectiveToken(user);
  return token % TOKEN_MODULUS === EXPECTED_REMAINDER;
}

export function isUserFree(user: UserData | null | undefined): boolean {
  const token = getEffectiveToken(user);
  return token % TOKEN_MODULUS !== EXPECTED_REMAINDER;
}
