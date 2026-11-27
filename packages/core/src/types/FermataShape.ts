/**
 * How long a fermata asks the note to be held, written into the sign itself.
 *
 * The round fermata says only "pause". The others say how long: the angled one is shorter than
 * a normal hold, the square one longer, the double square longer still (Gould p. 118). They are
 * the same mark with a different shape, not different marks — which is also how MusicXML has
 * it, as a `shape` attribute on `<fermata>` — so a fermata keeps one `Articulation` value and
 * carries this beside it. Everything that treats a fermata specially, from its rank in the
 * stack to where playback stretches the beat, goes on doing so without knowing about shapes.
 */
export type FermataShape = 'normal' | 'short' | 'long' | 'veryLong';

/** MusicXML writes the shape as the element's text content. */
export const FERMATA_SHAPE_TO_MUSICXML: Record<FermataShape, string> = {
  normal: 'normal',
  short: 'angled',
  long: 'square',
  veryLong: 'double-square',
};

export function fermataShapeFromMusicXML(value: string | undefined | null): FermataShape {
  switch ((value ?? '').trim()) {
    case 'angled':
    case 'double-angled':
      return 'short';
    case 'square':
      return 'long';
    case 'double-square':
      return 'veryLong';
    default:
      return 'normal';
  }
}
