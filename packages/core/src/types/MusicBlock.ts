import type { MeasureJSON } from '../models/Measure.js';
import type { TimeSignature } from './TimeSignature.js';

/**
 * A category of music block, used to colour-code and filter blocks in the Kids palette.
 */
export type MusicBlockCategory = 'basic' | 'melody' | 'rhythm' | 'chord' | 'fx' | 'special';

/**
 * A mood tag that can be applied to a block for filtering purposes.
 */
export type MusicBlockMood = 'happy' | 'sad' | 'mysterious';

/**
 * A curated musical building block used in Kids mode.
 * Each block represents 1–2 measures of music and is stored as a serialised
 * ScoreLabs JSON payload so it can be inserted directly into any score.
 */
export interface MusicBlock {
  /** Unique identifier for this block (UUID). */
  id: string;

  /** Human-readable title shown on the block card, e.g. "Happy Scale ↑". */
  title: string;

  /** Category determines the colour swatch and palette section. */
  category: MusicBlockCategory;

  /**
   * The key this block is written in (e.g. "C", "G", "Am").
   * Used for compatibility validation when dropping onto a score.
   */
  key: string;

  /**
   * Time signature string, e.g. "4/4", "3/4".
   * Blocks whose time signature mismatches the score will show a warning.
   */
  timeSignature: string;

  /**
   * CSS hex or hsl colour representing this block's category.
   * Shown as the block card background tint.
   */
  color: string;

  /**
   * The actual musical content: an array of serialised MeasureJSON objects.
   * Typically 1–2 measures.  These are deserialised and spliced into the score
   * when the block is dropped/inserted.
   */
  measures: MeasureJSON[];

  /** Optional mood tag for filtering. */
  mood?: MusicBlockMood;

  /**
   * Difficulty level from 1 (simplest) to 5 (most complex).
   * Used to filter the block palette for different age groups.
   */
  difficulty?: number;

  /** Optional descriptive subtitle shown beneath the title on the block card. */
  description?: string;

  /**
   * Marks this block as a structural repeat-barline marker rather than a
   * musical phrase. A repeat-marker block carries no measures of its own —
   * inserting it toggles a start/end repeat barline on the adjacent measure.
   */
  isRepeatMarker?: 'start' | 'end';

  /**
   * When this block's own measure(s) don't add up to a full bar in the
   * song's ambient time signature (e.g. a single half rest is only a
   * complete measure in 2/4), this gives the time signature those measures
   * should actually carry. Applied only to the measure(s) this block
   * occupies — the ambient signature resumes immediately afterward.
   */
  measureTimeSignature?: TimeSignature;
}

/**
 * Lightweight version returned by the API list endpoint.
 * Measures are excluded to keep the payload small; they are fetched on demand.
 */
export type MusicBlockSummary = Omit<MusicBlock, 'measures'>;

/** Response shape from GET /blocks */
export interface MusicBlocksResponse {
  blocks: MusicBlockSummary[];
}

/** Response shape from GET /blocks/:id */
export interface MusicBlockDetailResponse {
  block: MusicBlock;
}
