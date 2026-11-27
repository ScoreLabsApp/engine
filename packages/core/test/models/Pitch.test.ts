import { describe, expect, it } from 'vitest';

import { Pitch } from '../../src/models/Pitch';
import { Clef } from '../../src/models/types';

describe('Pitch', () => {
  describe('constructor', () => {
    it('should correctly determine spelling from MIDI number (favors sharps)', () => {
      const c4 = new Pitch(60);
      expect(c4.step).toBe(0); // C
      expect(c4.alter).toBe(0);
      expect(c4.octave).toBe(4);

      const cs4 = new Pitch(61);
      expect(cs4.step).toBe(0); // C
      expect(cs4.alter).toBe(1); // #
      expect(cs4.octave).toBe(4);

      const d4 = new Pitch(62);
      expect(d4.step).toBe(1); // D
      expect(d4.alter).toBe(0);
    });

    it('should use explicit spelling when provided', () => {
      const db4 = new Pitch(61, 1, -1, 4); // MIDI 61, Step D, Alter -1, Octave 4
      expect(db4.step).toBe(1);
      expect(db4.alter).toBe(-1);
      expect(db4.octave).toBe(4);
    });
  });

  describe('getNoteName', () => {
    it('should return correct note name', () => {
      expect(new Pitch(60).getNoteName()).toBe('C');
      expect(new Pitch(61).getNoteName()).toBe('C#');
      expect(new Pitch(62).getNoteName()).toBe('D');
    });
  });

  describe('getStaffPosition', () => {
    it('should return 0 for B4 in Treble clef', () => {
      const b4 = new Pitch(71, 6, 0, 4);
      expect(b4.getStaffPosition(Clef.Treble)).toBe(0);
    });

    it('should return -1 for A4 in Treble clef', () => {
      const a4 = new Pitch(69, 5, 0, 4);
      expect(a4.getStaffPosition(Clef.Treble)).toBe(-1);
    });

    it('should return 1 for C5 in Treble clef', () => {
      const c5 = new Pitch(72, 0, 0, 5);
      expect(c5.getStaffPosition(Clef.Treble)).toBe(1);
    });

    it('should work for Bass clef (ref D3)', () => {
      const d3 = new Pitch(50, 1, 0, 3);
      expect(d3.getStaffPosition(Clef.Bass)).toBe(0);
    });
  });

  describe('transposeDiatonic', () => {
    it('should transpose C4 up by 1 step to D4', () => {
      const c4 = new Pitch(60);
      const d4 = c4.transposeDiatonic(1);
      expect(d4.midiNumber).toBe(62);
      expect(d4.step).toBe(1);
      expect(d4.octave).toBe(4);
    });

    it('should transpose B4 up by 1 step to C5', () => {
      const b4 = new Pitch(71);
      const c5 = b4.transposeDiatonic(1);
      expect(c5.midiNumber).toBe(72);
      expect(c5.step).toBe(0);
      expect(c5.octave).toBe(5);
    });

    it('should handle negative transposition', () => {
      const c4 = new Pitch(60);
      const b3 = c4.transposeDiatonic(-1);
      expect(b3.step).toBe(6);
      expect(b3.octave).toBe(3);
    });
  });

  describe('withEnharmonicNext', () => {
    it('should cycle C# to Db', () => {
      const cs4 = new Pitch(61, 0, 1, 4); // C#
      const next = cs4.withEnharmonicNext();
      expect(next.step).toBe(1); // D
      expect(next.alter).toBe(-1); // b
      expect(next.octave).toBe(4);
    });

    it('should cycle E to Fb', () => {
      const e4 = new Pitch(64, 2, 0, 4);
      const next = e4.withEnharmonicNext();
      expect(next.step).toBe(3); // F
      expect(next.alter).toBe(-1); // b
    });
  });

  describe('fromNoteName', () => {
    it('should create C4 from "C" and 4', () => {
      const p = Pitch.fromNoteName('C', 4);
      expect(p.midiNumber).toBe(60);
      expect(p.step).toBe(0);
    });

    it('should handle sharps and flats', () => {
      expect(Pitch.fromNoteName('C#', 4).midiNumber).toBe(61);
      expect(Pitch.fromNoteName('Db', 4).midiNumber).toBe(61);
      expect(Pitch.fromNoteName('C##', 4).midiNumber).toBe(62);
    });
  });

  describe('fromStaffPosition', () => {
    it('should create B4 from position 0 in Treble clef', () => {
      const p = Pitch.fromStaffPosition(Clef.Treble, 0);
      expect(p.step).toBe(6);
      expect(p.octave).toBe(4);
    });
  });
});
