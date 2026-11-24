/**
 * Canonical pitch, MIDI, and frequency math helpers shared across `@scorelabs/core`,
 * `@scorelabs/viewer`, and client apps.
 */

/** Semitone offsets from C for diatonic steps 0..6 (C, D, E, F, G, A, B). */
export const STEP_SEMITONES: readonly number[] = [0, 2, 4, 5, 7, 9, 11] as const;

/** Semitone offsets from C keyed by uppercase diatonic step letter. */
export const STEP_SEMITONE_BY_LETTER: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** Converts a MIDI note number (e.g. 69 = A4) to frequency in Hz. */
export function midiToFrequency(midi: number, a4Hz = 440): number {
  return a4Hz * Math.pow(2, (midi - 69) / 12);
}

/** Converts a positive frequency in Hz to a (possibly fractional) MIDI note number. */
export function frequencyToMidi(freq: number, a4Hz = 440): number {
  if (freq <= 0) return 0;
  return 69 + 12 * Math.log2(freq / a4Hz);
}

/** Returns the scientific pitch octave for a MIDI note number (e.g. 60 -> 4, 69 -> 4). */
export function midiToOctave(midi: number): number {
  return Math.floor(midi / 12) - 1;
}
