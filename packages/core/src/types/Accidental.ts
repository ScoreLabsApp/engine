export enum Accidental {
  Sharp = 'sharp',
  Flat = 'flat',
  Natural = 'natural',
  DoubleSharp = 'double-sharp',
  DoubleFlat = 'double-flat',
  TripleSharp = 'triple-sharp',
  TripleFlat = 'triple-flat',

  /**
   * The quarter-tone signs, in the Stein–Zimmermann spelling every modern score uses: a sharp
   * missing one of its uprights, a sharp with three, and the flat reversed. They exist here so
   * that a microtonal key signature can be *written* — the alterations they name are fractional,
   * which no MIDI pitch can carry, so nothing sounds them.
   */
  QuarterSharp = 'quarter-sharp',
  QuarterFlat = 'quarter-flat',
  ThreeQuartersSharp = 'three-quarters-sharp',
  ThreeQuartersFlat = 'three-quarters-flat',
}
