import { describe, expect, it } from 'vitest';

import {
  STEP_SEMITONES,
  STEP_SEMITONE_BY_LETTER,
  frequencyToMidi,
  midiToFrequency,
  midiToOctave,
} from '../../src/utils/pitchMath.js';

describe('pitchMath utilities', () => {
  it('exposes canonical diatonic step semitones', () => {
    expect(STEP_SEMITONES).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(STEP_SEMITONE_BY_LETTER.C).toBe(0);
    expect(STEP_SEMITONE_BY_LETTER.A).toBe(9);
    expect(STEP_SEMITONE_BY_LETTER.B).toBe(11);
  });

  it('converts between MIDI and frequency accurately', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440, 6);
    expect(midiToFrequency(81)).toBeCloseTo(880, 6);
    expect(midiToFrequency(60)).toBeCloseTo(261.625565, 4);
    expect(frequencyToMidi(440)).toBeCloseTo(69, 6);
    expect(frequencyToMidi(880)).toBeCloseTo(81, 6);
    expect(frequencyToMidi(0)).toBe(0);
    expect(frequencyToMidi(-100)).toBe(0);
  });

  it('computes scientific pitch octave from MIDI number', () => {
    expect(midiToOctave(60)).toBe(4); // C4
    expect(midiToOctave(69)).toBe(4); // A4
    expect(midiToOctave(72)).toBe(5); // C5
    expect(midiToOctave(12)).toBe(0); // C0
  });
});
