/** Shorter screen side below which a device counts as a phone, in CSS px. */
export const PHONE_SCREEN_MAX_SHORT_SIDE_PX = 600;

/**
 * A phone in either orientation. Uses the physical screen rather than the window, so a phone
 * turned sideways still counts and a narrow desktop window does not. Tablets (iPad mini is
 * 744 px on its short side) are left out. Falls back to the window when the screen size is
 * unknown.
 */
export function isPhoneScreen(): boolean {
  if (typeof window === 'undefined') return false;
  const screenW = window.screen?.width ?? 0;
  const screenH = window.screen?.height ?? 0;
  const shortSide =
    screenW > 0 && screenH > 0
      ? Math.min(screenW, screenH)
      : Math.min(window.innerWidth, window.innerHeight);
  return shortSide > 0 && shortSide < PHONE_SCREEN_MAX_SHORT_SIDE_PX;
}
