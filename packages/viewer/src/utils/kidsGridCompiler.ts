import type { MusicBlock } from '@scorelabs/core/types/MusicBlock';

import { Measure } from '../../models/Measure';

export const KIDS_MIDI_MIN = 0;
export const KIDS_MIDI_MAX = 127;
export const KIDS_MAX_TRANSPOSE = 60;

/**
 * Deterministic structural fingerprint of a measure's voices/pitches/durations, used to
 * recognize previously placed Kids Composer blocks when restoring a saved score.
 */
export function measureSignature(measure: Measure): string {
  return measure.voices
    .map((voice) =>
      voice
        .map((noteSet) =>
          noteSet.notes
            .map(
              (note) =>
                `${note.duration}:${note.isRest ? 'rest' : (note.pitch?.midiNumber ?? 'none')}`,
            )
            .join('+'),
        )
        .join('|'),
    )
    .join('/');
}

/** Per-measure signatures for a block as if it had been transposed by `offset` semitones. */
export function blockSignaturesAtOffset(block: MusicBlock, offset: number): string[] {
  return block.measures.map((data) => {
    const measure = Measure.fromJSON(data);
    return measureSignature(offset ? measure.transpose(offset) : measure);
  });
}

/** Lowest/highest MIDI pitch actually used in a block, ignoring rests and markers. */
export function getBlockPitchRange(block: MusicBlock): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;

  for (const data of block.measures) {
    for (const voice of data.voices ?? []) {
      for (const noteSet of voice) {
        for (const note of noteSet.notes) {
          if (note.isRest || !note.pitch) continue;
          if (note.pitch.midiNumber < min) min = note.pitch.midiNumber;
          if (note.pitch.midiNumber > max) max = note.pitch.midiNumber;
        }
      }
    }
  }
  return min === Infinity ? null : { min, max };
}

/**
 * How far a block can be transposed in each direction (up to `maxTranspose` semitones),
 * tightened whenever shifting would push any pitch outside MIDI 0..127.
 */
export function getTransposeBounds(
  block: MusicBlock,
  maxTranspose = KIDS_MAX_TRANSPOSE,
): { min: number; max: number } {
  const range = getBlockPitchRange(block);
  if (!range) return { min: -maxTranspose, max: maxTranspose };
  return {
    min: Math.max(-maxTranspose, KIDS_MIDI_MIN - range.min),
    max: Math.min(maxTranspose, KIDS_MIDI_MAX - range.max),
  };
}
