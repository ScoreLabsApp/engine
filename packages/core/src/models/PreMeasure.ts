import { Clef, KeySignature, TimeSignature } from './types.js';

export interface PreMeasureJSON {
  clef?: string;
  keySignature?: KeySignature;
  timeSignature?: TimeSignature;
}

/**
 * Represents the musical context before the first measure of a system.
 * This includes the clef, key signature, and time signature.
 */
export class PreMeasure {
  constructor(
    public readonly clef?: Clef,
    public readonly keySignature?: KeySignature,
    public readonly timeSignature?: TimeSignature,
    /**
     * The key in force before this one, when the system opens on a key change. Only set then:
     * it is what the cancelling naturals are drawn from, and a system that merely restates
     * the running key has nothing to cancel.
     */
    public readonly cancelKeySignature?: KeySignature,
  ) {}

  /**
   * Creates a PreMeasure from JSON data.
   */
  static fromJSON(data: Partial<PreMeasureJSON>): PreMeasure {
    return new PreMeasure(
      data.clef as Clef,
      data.keySignature as KeySignature,
      data.timeSignature as TimeSignature,
    );
  }

  /**
   * Converts the PreMeasure to a JSON-serializable object.
   */
  toJSON(): PreMeasureJSON {
    return {
      clef: this.clef,
      keySignature: this.keySignature,
      timeSignature: this.timeSignature,
    };
  }
}
