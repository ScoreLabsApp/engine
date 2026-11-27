import { describe, expect, it } from 'vitest';

import {
  PitchSmoother,
  centsFromNearestSemitone,
  correctOctaveJump,
  frequencyToMidi,
  median,
  spellMidiInKey,
} from './humToScoreUtils';

describe('frequencyToMidi', () => {
  it('maps A440 to MIDI 69', () => {
    expect(frequencyToMidi(440)).toBeCloseTo(69, 5);
  });

  it('maps an octave down to -12 semitones', () => {
    expect(frequencyToMidi(220)).toBeCloseTo(57, 5);
  });
});

describe('centsFromNearestSemitone', () => {
  it('is zero for an exact semitone', () => {
    expect(centsFromNearestSemitone(60)).toBe(0);
  });

  it('is signed relative to the nearest semitone', () => {
    expect(centsFromNearestSemitone(60.25)).toBe(25);
    expect(centsFromNearestSemitone(59.8)).toBe(-20);
  });
});

describe('median', () => {
  it('returns null for an empty list', () => {
    expect(median([])).toBeNull();
  });

  it('handles odd and even counts', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('PitchSmoother', () => {
  it('rejects a single-frame octave spike', () => {
    const smoother = new PitchSmoother(5);
    let last = 0;
    for (const value of [60, 60, 72, 60, 60]) last = smoother.push(value);
    expect(Math.round(last)).toBe(60);
  });

  it('is not primed until it has a few readings', () => {
    const smoother = new PitchSmoother(5);
    expect(smoother.isPrimed).toBe(false);
    smoother.push(60);
    smoother.push(60);
    smoother.push(60);
    expect(smoother.isPrimed).toBe(true);
  });

  it('reset clears the window', () => {
    const smoother = new PitchSmoother(5);
    smoother.push(60);
    smoother.push(60);
    smoother.push(60);
    smoother.reset();
    expect(smoother.isPrimed).toBe(false);
  });
});

describe('correctOctaveJump', () => {
  it('is a no-op without a reference', () => {
    expect(correctOctaveJump(72, null)).toBe(72);
  });

  it('folds an octave-high reading back toward the reference', () => {
    expect(correctOctaveJump(72, 60)).toBe(60);
  });

  it('folds an octave-low reading back up', () => {
    expect(correctOctaveJump(48, 60)).toBe(60);
  });

  it('leaves a genuine large leap alone', () => {
    // A perfect fifth is not octave-ambiguous.
    expect(correctOctaveJump(67, 60)).toBe(67);
  });

  it('leaves a near-unison reading alone', () => {
    expect(correctOctaveJump(60.4, 60)).toBe(60.4);
  });
});

describe('spellMidiInKey', () => {
  it('uses sharps for C major and sharp keys', () => {
    expect(spellMidiInKey(61, 0)).toEqual({ step: 0, alter: 1, octave: 4 }); // C#4
    expect(spellMidiInKey(66, 2)).toEqual({ step: 3, alter: 1, octave: 4 }); // F#4
  });

  it('uses flats for flat keys', () => {
    expect(spellMidiInKey(61, -2)).toEqual({ step: 1, alter: -1, octave: 4 }); // Db4
    expect(spellMidiInKey(70, -3)).toEqual({ step: 6, alter: -1, octave: 4 }); // Bb4
  });

  it('spells naturals the same regardless of key', () => {
    expect(spellMidiInKey(60, 0)).toEqual({ step: 0, alter: 0, octave: 4 });
    expect(spellMidiInKey(60, -4)).toEqual({ step: 0, alter: 0, octave: 4 });
  });
});
