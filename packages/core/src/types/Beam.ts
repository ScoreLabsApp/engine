export type BeamValue = 'begin' | 'continue' | 'end' | 'forward hook' | 'backward hook';

export interface BeamLevels {
  [level: number]: BeamValue;
}

/**
 * A beam drawn as a fan: the notes speed up or slow down through the group.
 *
 * The beams converge to one at the slow end and open to the full stack at the fast end, so the
 * shape itself says which way the tempo moves — `accel` opens left to right, `rit` closes.
 * It is a graphic instruction rather than a rhythmic one: the notes keep their written values,
 * and the player reads the fan for the change. MusicXML writes it as `fan` on the group's
 * first `<beam>`.
 */
export type BeamFan = 'accel' | 'rit';

/**
 * How many beams the open end of a fan shows.
 *
 * Three is what a printed score uses whatever the written value, because the fan is a picture
 * of the change and not a count of anything. A group already carrying more keeps its own.
 */
export const FEATHERED_BEAM_MIN_BEAMS = 3;

/**
 * Graphical beam-slope and height overrides in staff spaces (`ENG-BEAM`),
 * stored on the first note (or any note) of a beam group.
 */
export interface BeamOverride {
  /** Vertical offset (in staff spaces, +down / -up) applied to the left end of the primary beam. */
  leftDy?: number;
  /** Vertical offset (in staff spaces, +down / -up) applied to the right end of the primary beam. */
  rightDy?: number;
  /** Forces a horizontal (0° slope) beam across the group. */
  flat?: boolean;
}
