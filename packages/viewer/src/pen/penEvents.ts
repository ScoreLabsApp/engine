/**
 * The pen overlay hands some gestures to the canvas as synthetic mouse events. The events that
 * mean something other than a mouse would are marked here, so the canvas can tell:
 *
 * - a stylus held still on a note picks it up, and the drag changes its pitch only — never
 *   moving the note to another beat;
 * - a stylus tap while the hover ghost is showing enters that ghost note, rather than
 *   selecting whatever note is nearby.
 */
const pitchOnly = new WeakSet<Event>();
const ghostTap = new WeakSet<Event>();

export function markPenPitchDrag(e: Event): Event {
  pitchOnly.add(e);
  return e;
}

export function isPenPitchDrag(e: Event): boolean {
  return pitchOnly.has(e);
}

export function markPenGhostTap(e: Event): Event {
  ghostTap.add(e);
  return e;
}

export function isPenGhostTap(e: Event): boolean {
  return ghostTap.has(e);
}
