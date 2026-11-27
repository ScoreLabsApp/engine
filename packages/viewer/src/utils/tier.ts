export function hasPremiumFeatures(tier: string | undefined): boolean {
  return tier === 'premium' || tier === 'school';
}

export function usePremiumFeatures(tier: string | undefined): boolean {
  return hasPremiumFeatures(tier);
}
