export type UserTier = 'free' | 'premium' | 'school';

export enum SubscriptionStatus {
  ACTIVE = 'active',
  TRIALING = 'trialing',
  CANCELED = 'canceled',
  PAST_DUE = 'past_due',
  UNPAID = 'unpaid',
  INCOMPLETE = 'incomplete',
  GRANDFATHERED = 'grandfathered',
}

export interface TierUserData {
  accessToken?: string;
  access_token?: string;
  uuid?: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  email?: string;
  is_admin?: number | boolean;
  tier?: UserTier | string;
  picture?: string;
  language?: string;
  subscription_status?: SubscriptionStatus | string | null;
  subscription_end_date?: string | null;
  available_schools_counter?: number;
}

export type TokenUser = TierUserData;

export const TOKEN_MODULUS = 17;
export const EXPECTED_REMAINDER = 2;
export const EXPIRATION_MS = 24 * 60 * 60 * 1000;

/**
 * Obfuscates the user's tier into a numeric token for the viewer.
 * The viewer expects `token % 17 === 2` for premium/school access.
 */
export function generateObfuscatedToken(tier: UserTier): number {
  const isPremium = tier === 'premium' || tier === 'school';
  const base = Math.floor(Math.random() * 8999) + 1000;

  if (isPremium) {
    return base - (base % TOKEN_MODULUS) + EXPECTED_REMAINDER;
  }

  return base % TOKEN_MODULUS === EXPECTED_REMAINDER ? base + 1 : base;
}

function computeSignature(token: number, timestamp: number, salt: string): string {
  const sigPayload = `${token}:${timestamp}:${salt}`;
  let sig = 0;

  for (let i = 0; i < sigPayload.length; i++) {
    sig = (sig << 5) - sig + sigPayload.charCodeAt(i);
    sig |= 0;
  }

  return Math.abs(sig).toString(16);
}

function computeSaltNum(salt: string): number {
  return salt.split('').reduce((acc, char, i) => acc + char.charCodeAt(0) * (i + 1), 0);
}

/**
 * Packs a numeric tier token and timestamp into an obfuscated string.
 */
export function packToken(token: number, timestamp: number, salt: string): string {
  const saltNum = computeSaltNum(salt);
  const tHex = token.toString(16);
  const timeKey = (saltNum ^ token) % 1000000;
  const oTime = (BigInt(timestamp) ^ BigInt(timeKey)).toString(16);
  const sHex = computeSignature(token, timestamp, salt);

  return `${tHex}-${oTime}-${sHex}`;
}

/**
 * Unpacks the token string and validates its checksum signature.
 */
export function unpackToken(
  packed: string,
  salt: string,
): { token: number; timestamp: number } | null {
  try {
    const [tHex, oTime, sHex] = packed.split('-');
    if (!tHex || !oTime || !sHex) return null;

    const token = parseInt(tHex, 16);
    const saltNum = computeSaltNum(salt);
    const timeKey = (saltNum ^ token) % 1000000;
    const timestamp = Number(BigInt(parseInt(oTime, 16)) ^ BigInt(timeKey));
    const expectedSig = computeSignature(token, timestamp, salt);

    if (sHex !== expectedSig) return null;
    return { token, timestamp };
  } catch {
    return null;
  }
}

/**
 * Returns the effective numeric token, checking expiration when `checkExpiration` is true.
 */
export function getEffectiveToken(
  user: TokenUser | null | undefined,
  options: { checkExpiration?: boolean } = {},
): number {
  if (!user) return 0;

  const accessToken = user.accessToken || user.access_token;
  if (!accessToken) return 0;

  const salt = (user.uuid || 'default-salt').toString();
  const unpacked = unpackToken(accessToken, salt);
  if (!unpacked) return 0;

  if (options.checkExpiration !== false) {
    const now = Date.now();

    if (now - unpacked.timestamp >= EXPIRATION_MS || now < unpacked.timestamp) {
      return 0;
    }
  }

  return unpacked.token;
}

export function getTierFromUser(user: TokenUser | null | undefined): UserTier {
  const token = getEffectiveToken(user);
  return token % TOKEN_MODULUS === EXPECTED_REMAINDER ? 'premium' : 'free';
}

export function isUserPremium(user: TokenUser | null | undefined): boolean {
  return getTierFromUser(user) === 'premium';
}

export function isUserFree(user: TokenUser | null | undefined): boolean {
  return getTierFromUser(user) === 'free';
}

export function hasPremiumFeatures(tier: string | undefined): boolean {
  return tier === 'premium' || tier === 'school';
}

export function usePremiumFeatures(tier: string | undefined): boolean {
  return hasPremiumFeatures(tier);
}
