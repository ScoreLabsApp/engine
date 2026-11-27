/**
 * Palm rejection for writing with a stylus.
 *
 * A hand writing with a pen rests on the glass, and to the browser that palm is a finger: it
 * scrolls the page mid-phrase, starts a pinch with a real finger, or taps a note. So while the
 * pen is in use — touching, or hovering just above the page — touches are taken to be the hand
 * holding it and are ignored. A contact far broader than a fingertip is a palm whenever a
 * stylus has been used on the page.
 *
 * The pen overlay records pen activity here; it and the editor's touch handling ask before
 * acting on a touch.
 */

/** After the pen was last down or hovering, touches are the writing hand for this long (ms). */
export const PALM_WINDOW_MS = 900;
/** A contact this wide or tall (CSS px) is a palm or the side of the hand, never a fingertip. */
export const PALM_CONTACT_PX = 44;

let penDown = false;
let lastPenAt = -Infinity;
let penEverUsed = false;

/** A pen event: touching (`pointerdown`/`move` with buttons), hovering, or lifting. */
export function notePenActivity(kind: 'down' | 'move' | 'up', now = performance.now()): void {
  penEverUsed = true;
  lastPenAt = now;
  if (kind === 'down') penDown = true;
  if (kind === 'up') penDown = false;
}

/** Whether the pen is on the glass or was a moment ago. */
export function penInUse(now = performance.now()): boolean {
  return penDown || now - lastPenAt < PALM_WINDOW_MS;
}

/** The size of a contact, from a pointer event (`width`/`height`) or a touch (`radiusX`/`Y`). */
export interface Contact {
  width?: number;
  height?: number;
  radiusX?: number;
  radiusY?: number;
}

function contactSize(c: Contact): number {
  const w = c.width ?? (c.radiusX !== undefined ? c.radiusX * 2 : 0);
  const h = c.height ?? (c.radiusY !== undefined ? c.radiusY * 2 : 0);
  return Math.max(w || 0, h || 0);
}

/** Whether a touch is the hand holding the pen rather than a finger meant to do something. */
export function isPalm(contact: Contact, now = performance.now()): boolean {
  if (!penEverUsed) return false;
  return penInUse(now) || contactSize(contact) >= PALM_CONTACT_PX;
}

type StylusAware = Touch & { touchType?: string };

/** An Apple Pencil touch: iPad Safari marks it, and the pen overlay handles it. */
export const isStylusTouch = (t: Touch): boolean => (t as StylusAware).touchType === 'stylus';

// Touches taken for the writing hand, by identifier, from when they land until they lift.
const palmTouches = new Set<number>();

/**
 * Records which of an event's touches are palms. A touch is judged once, when it lands, and
 * stays a palm until it lifts. Every listener that cares calls this first; calling it twice for
 * the same event changes nothing.
 */
export function classifyTouches(e: TouchEvent, now = performance.now()): void {
  const changed = Array.from(e.changedTouches);

  if (e.type === 'touchstart') {
    for (const t of changed) {
      if (!isStylusTouch(t) && isPalm(t, now)) palmTouches.add(t.identifier);
    }
  } else if (e.type === 'touchend' || e.type === 'touchcancel') {
    // Whatever is no longer on the glass is forgotten — including a lift the page never saw.
    const down = new Set(Array.from(e.touches).map((t) => t.identifier));
    for (const id of [...palmTouches]) if (!down.has(id)) palmTouches.delete(id);
  }
}

export const isPalmTouch = (t: Touch): boolean => palmTouches.has(t.identifier);

/** The fingers among a list of touches: not the pen, not the hand holding it. */
export function fingersOf(list: TouchList): Touch[] {
  return Array.from(list).filter((t) => !isStylusTouch(t) && !palmTouches.has(t.identifier));
}

/** Whether every touch an event is about is the writing hand. */
export function onlyPalms(e: TouchEvent): boolean {
  const changed = Array.from(e.changedTouches).filter((t) => !isStylusTouch(t));
  return changed.length > 0 && changed.every((t) => palmTouches.has(t.identifier));
}

/** For tests: forget all pen activity. */
export function resetPalmGuard(): void {
  penDown = false;
  lastPenAt = -Infinity;
  penEverUsed = false;
  palmTouches.clear();
}
