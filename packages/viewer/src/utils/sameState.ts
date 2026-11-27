/**
 * Keep-if-unchanged helpers for state updaters. Returning the previous state from an updater
 * lets React skip the render; returning an equal copy re-renders the whole editor for nothing,
 * and effects that re-sync state after every edit did that several times per keystroke.
 */

/** `next`, or `prev` when every own key holds the same value (`Object.is`). */
export function keepIfShallowEqual<T extends object>(prev: T, next: T): T {
  const keys = Object.keys(next) as (keyof T)[];
  if (keys.length !== Object.keys(prev).length) return next;
  return keys.every((k) => Object.is(prev[k], next[k])) ? prev : next;
}

/** `next`, or `prev` when both sets hold the same members. */
export function keepIfSameSet<T>(prev: Set<T>, next: Set<T>): Set<T> {
  if (prev.size !== next.size) return next;
  for (const item of next) if (!prev.has(item)) return next;
  return prev;
}
