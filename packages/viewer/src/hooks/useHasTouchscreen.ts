import { useSyncExternalStore } from 'react';

const QUERY = '(any-pointer: coarse)';

/**
 * Whether this device has a touchscreen, so finger-only controls (Draw) can stay out of the
 * way on a desktop with a mouse. Pen input needs no check: a stylus announces itself on every
 * stroke. Follows the screen when it changes, e.g. a tablet docked to a keyboard.
 */
export function hasTouchscreen(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) return true;
  return typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};

  const query = window.matchMedia(QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function useHasTouchscreen(): boolean {
  return useSyncExternalStore(subscribe, hasTouchscreen, () => false);
}
