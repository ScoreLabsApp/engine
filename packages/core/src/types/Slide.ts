/**
 * Fretted-instrument slides.
 *
 * A `legato` slide is picked once and slurred into the destination; a `shift` slide re-picks
 * the arrival note. Both connect two notes, so they carry a `placement` naming which end
 * this note is. The `in-*` / `out-*` variants are one-note gestures with no destination:
 * a scoop into the note or a fall away from it.
 */
export type SlideType = 'legato' | 'shift' | 'in-below' | 'in-above' | 'out-down' | 'out-up';

export interface Slide {
  type: SlideType;
  /** Only meaningful for `legato` and `shift`, which span two notes. */
  placement?: 'start' | 'stop';
  /** Links the two ends of a spanning slide. */
  number?: number;
}

/** True for slide types that connect two notes rather than decorating one. */
export function isSpanningSlide(type: SlideType): boolean {
  return type === 'legato' || type === 'shift';
}
