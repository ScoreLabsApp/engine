import { Placement } from './Placement.js';

export enum HairpinType {
  Crescendo = 'crescendo',
  Decrescendo = 'decrescendo',
}

export interface Hairpin extends Placement {
  type: HairpinType;
  placement: 'start' | 'stop' | 'startStop';
  /** 'wedge' (the default < / > shape) or 'text' ("cresc."/"dim." followed by a dashed line). */
  style?: 'wedge' | 'text';
  /**
   * *Niente* — the quiet end is silence, drawn as a small circle at the hairpin's point
   * (*Behind Bars*, on hairpins): a crescendo out of nothing, or a diminuendo to nothing.
   *
   * MusicXML writes it on the wedge that meets the silence — the start of a crescendo, the
   * stop of a diminuendo — so either end may carry it, and the renderer reads both.
   */
  niente?: boolean;
  /**
   * On a stop: the wedge runs on to the end of the note it is attached to, not to the note
   * itself. MusicXML writes a stop at the moment the hairpin ends; one written once its note
   * has finished sounding — at the barline, after a held minim — ends there, and attached to
   * that note it was drawn a beat or more short.
   */
  endsAfter?: boolean;
}

export function isCrescendo(hairpin: Hairpin): boolean {
  return hairpin.type === HairpinType.Crescendo;
}

export function isDecrescendo(hairpin: Hairpin): boolean {
  return hairpin.type === HairpinType.Decrescendo;
}
