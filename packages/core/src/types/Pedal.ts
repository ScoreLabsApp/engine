export interface Pedal {
  type: 'sustain' | 'una-corda' | 'sostenuto';
  placement: 'start' | 'stop' | 'change' | 'continue' | 'half';
  style?: 'text' | 'bracket' | 'mixed';
  /**
   * The release falls at the end of the bar rather than on the note carrying it.
   *
   * A pedal held for a whole measure has its release written after the last note, before the
   * barline — there is no note there to hang it on. MusicXML says so by putting the
   * `<pedal type="stop">` last in the measure, and without this flag the only way to keep it
   * was to attach it to whichever note happened to be last in document order, which for a
   * left-hand whole note is the *first* beat: the release would be printed on top of the
   * depression it answers.
   */
  atMeasureEnd?: boolean;
}
