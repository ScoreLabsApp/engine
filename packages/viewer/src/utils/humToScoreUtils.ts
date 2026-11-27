/**
 * Pure helpers for the Hum-to-Score feature: pitch smoothing, octave-error
 * correction and key-aware note spelling. Kept framework-free so they can be
 * unit tested without a DOM or an AudioContext.
 */

export interface PitchSpelling {
  step: number; // 0=C .. 6=B
  alter: number; // -1 flat, 0 natural, 1 sharp
  octave: number;
}

/** Convert a frequency in Hz to a fractional MIDI note number. */
export function frequencyToMidi(frequency: number): number {
  return 69 + 12 * Math.log2(frequency / 440);
}

/** Cents deviation (-50..+50) of a fractional MIDI value from its nearest semitone. */
export function centsFromNearestSemitone(midiFloat: number): number {
  return Math.round((midiFloat - Math.round(midiFloat)) * 100);
}

/** Median of a numeric list. Returns `null` for an empty list. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Rolling median filter over fractional MIDI readings. A short window (default 5)
 * removes single-frame octave jumps and detector glitches while staying
 * responsive enough for note-by-note entry.
 */
export class PitchSmoother {
  private readonly window: number[] = [];

  constructor(private readonly size = 5) {}

  /** Push a new reading and return the smoothed (median) value. */
  push(midiFloat: number): number {
    this.window.push(midiFloat);
    if (this.window.length > this.size) this.window.shift();
    return median(this.window) ?? midiFloat;
  }

  /** Whether the window is full enough for the median to be trustworthy. */
  get isPrimed(): boolean {
    return this.window.length >= Math.min(3, this.size);
  }

  reset(): void {
    this.window.length = 0;
  }
}

/**
 * Fold an octave-ambiguous reading toward a reference pitch. MPM already
 * suppresses most octave errors, but sustained singing near a register break can
 * still flip by 12 semitones; when the candidate sits within `tolerance`
 * semitones of an exact octave away from the reference, snap it back.
 */
export function correctOctaveJump(
  candidateMidi: number,
  referenceMidi: number | null,
  tolerance = 1.5,
): number {
  if (referenceMidi === null) return candidateMidi;

  let best = candidateMidi;
  let bestDistance = Math.abs(candidateMidi - referenceMidi);

  for (const shift of [-24, -12, 12, 24]) {
    const shifted = candidateMidi + shift;
    const distance = Math.abs(shifted - referenceMidi);

    // Only accept a shift that lands close to the reference AND the original
    // reading was itself roughly an octave multiple away (i.e. a real ambiguity).
    if (distance < bestDistance && distance <= tolerance) {
      best = shifted;
      bestDistance = distance;
    }
  }

  return best;
}

const SHARP_SPELLING: ReadonlyArray<readonly [number, number]> = [
  [0, 0], // C
  [0, 1], // C#
  [1, 0], // D
  [1, 1], // D#
  [2, 0], // E
  [3, 0], // F
  [3, 1], // F#
  [4, 0], // G
  [4, 1], // G#
  [5, 0], // A
  [5, 1], // A#
  [6, 0], // B
];

const FLAT_SPELLING: ReadonlyArray<readonly [number, number]> = [
  [0, 0], // C
  [1, -1], // Db
  [1, 0], // D
  [2, -1], // Eb
  [2, 0], // E
  [3, 0], // F
  [4, -1], // Gb
  [4, 0], // G
  [5, -1], // Ab
  [5, 0], // A
  [6, -1], // Bb
  [6, 0], // B
];

/**
 * Spell a MIDI note as step/alter/octave, choosing sharps or flats based on the
 * key signature's position on the circle of fifths (negative = flat keys).
 */
export function spellMidiInKey(midi: number, fifths: number): PitchSpelling {
  const octave = Math.floor(midi / 12) - 1;
  const pitchClass = ((Math.round(midi) % 12) + 12) % 12;
  const table = fifths < 0 ? FLAT_SPELLING : SHARP_SPELLING;
  const [step, alter] = table[pitchClass];
  return { step, alter, octave };
}
