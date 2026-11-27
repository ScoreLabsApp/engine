import {
  Accidental,
  Arpeggio,
  Articulation,
  Bend,
  Bowing,
  FermataShape,
  GlissandoType,
  HairpinType,
  Harmonic,
  Duration as NoteDuration,
  NoteheadShape,
  Ornament,
  OttavaType,
} from '../../models/types';
import { MarkingBox } from '../../rendering/Markings';

export interface MusicalLocation {
  partIndex: number;
  staffIndex: number;
  measureIndex: number;
}

export interface NoteSelection extends MusicalLocation {
  noteIndex: number;
  voiceIndex?: number;
  pitchIndex?: number;
}

export interface SelectedRoadmap {
  measureIndex: number;
  text: string;
}

export interface ToolState {
  duration: NoteDuration;
  isRest: boolean;
  accidental: Accidental | null;
  articulation: Articulation | null;
  /** The shape of the fermata the articulation tool writes; only read for a fermata. */
  fermataShape?: FermataShape | null;
  ornament: Ornament | null;
  dynamic: string | null;
  tie: boolean;
  isSlurred: boolean;
  dotCount: number;
  hairpin: HairpinType | null;
  textHairpin: HairpinType | null;
  glissando: GlissandoType | null;
  arpeggio: Arpeggio | null;
  ottava: OttavaType | null;
  pedal: 'sustain' | 'una-corda' | 'sostenuto' | null;
  pedalPlacement: 'start' | 'stop' | 'change' | 'half' | 'continue' | null;
  pedalStyle: 'text' | 'bracket' | 'mixed';
  isPickup: boolean;
  fret: number;
  string: number;
  isGrace: boolean;
  isCue: boolean;
  isCautionaryAccidental: boolean;
  isBracketedAccidental: boolean;
  color: string | undefined;
  notehead: NoteheadShape;
  bowing: Bowing | null;
  fingering: number | null;
  isHammerOn: boolean;
  isPullOff: boolean;
  isPalmMute: boolean;
  isStringCircled: boolean;
  stemDirection: string | null;
  harmonic: Harmonic | null;
  bend: Bend | null;
  vibrato: 'start' | 'stop' | 'single' | null;
  isInsertMode: boolean;
  isRepitchMode: boolean;
}
export type UserTier = 'free' | 'premium' | 'school';

export interface UserData {
  accessToken?: string;
  uuid?: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  email?: string;
  is_admin?: number | boolean;
  picture?: string;
}

/**
 * A selected mark being dragged — by one end of a span, to stretch or shorten it, or by its
 * body, to hang it from another note or bar. `pageIndex` is the page the drag began on, whose
 * coordinates the pointer is read in.
 */
export interface MarkingDrag {
  handle: 'start' | 'end' | 'body';
  pageIndex: number;
}

/**
 * Active direct-manipulation drag in Engrave Mode (`isEngraveMode`).
 */
export type EngraveDrag =
  | {
      kind: 'bezier';
      point: 'start' | 'cp1' | 'cp2' | 'end';
      box: MarkingBox;
      pageIndex: number;
      startX: number;
      startY: number;
    }
  | {
      kind: 'marking-offset';
      box: MarkingBox;
      pageIndex: number;
      startX: number;
      startY: number;
    }
  | {
      kind: 'beam';
      side: 'left' | 'right' | 'both';
      box: MarkingBox;
      pageIndex: number;
      startX: number;
      startY: number;
    }
  | {
      kind: 'stem';
      box: MarkingBox;
      pageIndex: number;
      startX: number;
      startY: number;
    }
  | {
      kind: 'column-spacing';
      partIndex: number;
      staffIndex: number;
      measureIndex: number;
      onsetKey: string;
      pageIndex: number;
      startX: number;
      initialOverride: number;
    }
  | {
      kind: 'staff-distance';
      target: 'system' | 'staff';
      partIndex: number;
      staffIndex: number;
      measureIndex: number;
      pageIndex: number;
      startY: number;
      initialDistance: number;
    };
