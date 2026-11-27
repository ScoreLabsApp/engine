import { BarlineFermata, Repeat, Volta } from './Repeat.js';
import { Tempo } from './Tempo.js';
import { TimeSignature } from './TimeSignature.js';

export interface MeasureMetadata {
  timeSignature?: TimeSignature;
  tempo?: Tempo;
  repeats: Repeat[];
  volta?: Volta;
  /** A fermata on this measure's closing barline — see {@link BarlineFermata}. */
  barlineFermata?: BarlineFermata;
  isPickup: boolean;
  systemBreak: boolean;
  pageBreak: boolean;
  rehearsalMark?: string;
  systemText?: string;
  /** A boxed block of free-form text spanning the full width of the system, drawn above it. */
  systemBlock?: string;
  roadmapDirections?: string[];
  systemDistance?: number;
  topSystemDistance?: number;
  /** Roman numeral for a movement starting at this measure (e.g. 'I', 'II', 'III'). */
  movementNumber?: string;
  /** Title or character marking of the movement (e.g. 'Spiritoso', 'Andante', 'Vivace'). */
  movementTitle?: string;
  /**
   * When true, prevents a system break after this measure so it stays on the same system
   * as the next measure (`Lock System` / `Make Into System` in Engrave Mode, `ENG-LOCK`).
   */
  keepWithNext?: boolean;
  /**
   * Graphical `(dx, dy)` offsets in staff spaces for system/measure-level markings
   * (`tempo`, `rehearsalMark`, `systemText`, `volta`, etc.) (`ENG-OFFSET`).
   */
  markingOffsets?: Record<string, { dx: number; dy: number }>;
}

export interface MeasureMetadataJSON {
  timeSignature?: TimeSignature;
  tempo?: Tempo;
  repeats?: Repeat[];
  repeat?: Repeat; // For backward compatibility
  volta?: Volta;
  barlineFermata?: BarlineFermata;
  isPickup?: boolean;
  systemBreak?: boolean;
  pageBreak?: boolean;
  rehearsalMark?: string;
  systemText?: string;
  systemBlock?: string;
  roadmapDirections?: string[];
  systemDistance?: number;
  topSystemDistance?: number;
  movementNumber?: string;
  movementTitle?: string;
  keepWithNext?: boolean;
  markingOffsets?: Record<string, { dx: number; dy: number }>;
}
