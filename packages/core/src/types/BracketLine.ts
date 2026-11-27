/**
 * A line drawn over or under a passage, with words of the writer's own choosing.
 *
 * The vocabulary of named spanners — ottava, pedal, hairpin, trill extension — covers the
 * signs every score uses. This is for the ones no vocabulary can name: `sul pont.` held across
 * a phrase, a bracket marking a motif for analysis, an instruction that runs until it stops.
 * The text is arbitrary because that is the point of it.
 *
 * MusicXML calls this `<bracket>` when it has hooks and `<dashes>` when it does not, and puts
 * the words in a `<words>` beside it; both are read back into this.
 */
export interface BracketLine {
  placement: 'start' | 'stop';
  /** Pairs a start with its stop where more than one line overlaps. */
  number?: number;
  /** Printed at the line's left end, before the line itself begins. */
  text?: string;
  lineType?: 'solid' | 'dashed' | 'dotted';
  /**
   * The hook turned down at each end, as an analysis bracket has, or none — a line that only
   * continues an instruction is written plain (Gould p. 137).
   */
  lineEnd?: 'down' | 'up' | 'none';
  /** Above the staff unless the writer says otherwise. */
  placementSide?: 'above' | 'below';
  /**
   * A start whose stop came before any later note of its staff: the line covers its own note
   * only, and ends before the next.
   */
  closesOnItsNote?: boolean;
}
