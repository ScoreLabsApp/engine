import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Pitch } from '../../src/models/Pitch.js';
import { keySignatureAlters, resolveMeasureAccidentals } from '../../src/models/accidentals.js';
import { Accidental } from '../../src/types/Accidental.js';
import { Clef } from '../../src/types/Clef.js';
import { Duration } from '../../src/types/Duration.js';
import {
  KeySignature,
  isCustomKeySignature,
  keySignatureAccidentalCount,
  keySignatureAccidentals,
  keySignatureCancellations,
  nearestTraditionalFifths,
  sameKeySignature,
  transposeKeySignature,
} from '../../src/types/KeySignature.js';

/**
 * Key signatures that no number of fifths describes.
 *
 * `fifths` names a traditional key and everything about it follows — which accidentals, in
 * what order, in which octaves. A signature mixing sharps and flats, one that omits a member
 * of the chain, and a microtonal one have none of that to follow, so they are written out
 * instead (Gould pp. 90–91).
 *
 * The rule every test here is really about: a traditional signature has to come out of the new
 * machinery exactly as it did out of the old, because that is every score anyone has.
 */
describe('key signatures', () => {
  /** F♯ C♯ against B♭ E♭ — Bartók's kind, and impossible on the circle of fifths. */
  const MIXED: KeySignature = {
    fifths: 2,
    accidentals: [
      { step: 3, alter: 1 },
      { step: 0, alter: 1 },
      { step: 6, alter: -1 },
      { step: 2, alter: -1 },
    ],
  };

  /** Maqam Rast on C: the third and the seventh each a quarter-tone flat. */
  const RAST: KeySignature = {
    fifths: 0,
    accidentals: [
      { step: 2, alter: -0.5 },
      { step: 6, alter: -0.5 },
    ],
  };

  describe('the accidentals a signature prints', () => {
    it('reads a traditional key off the circle of fifths', () => {
      // Three sharps are F C G, in that order and no other.
      expect(keySignatureAccidentals({ fifths: 3 })).toEqual([
        { step: 3, alter: 1 },
        { step: 0, alter: 1 },
        { step: 4, alter: 1 },
      ]);
    });

    it('reads the flats in the reverse order, as they are written', () => {
      expect(keySignatureAccidentals({ fifths: -2 })).toEqual([
        { step: 6, alter: -1 },
        { step: 2, alter: -1 },
      ]);
    });

    it('prints nothing for the open key', () => {
      expect(keySignatureAccidentals({ fifths: 0 })).toEqual([]);
      expect(keySignatureAccidentals(undefined)).toEqual([]);
    });

    it('stops at seven, however many fifths it is given', () => {
      expect(keySignatureAccidentalCount({ fifths: 11 })).toBe(7);
      expect(keySignatureAccidentalCount({ fifths: -9 })).toBe(7);
    });

    it('takes a custom signature exactly as written', () => {
      expect(keySignatureAccidentals(MIXED)).toBe(MIXED.accidentals);
      expect(keySignatureAccidentalCount(MIXED)).toBe(4);
    });

    it('accepts a bare number of fifths wherever a signature is wanted', () => {
      expect(keySignatureAccidentalCount(3)).toBe(3);
      expect(keySignatureAccidentalCount(0)).toBe(0);
    });

    it('tells a stated signature from an inferred one', () => {
      expect(isCustomKeySignature({ fifths: 3 })).toBe(false);
      expect(isCustomKeySignature(MIXED)).toBe(true);
      // Stated as printing nothing, which is not the same as being the open key.
      expect(isCustomKeySignature({ fifths: 0, accidentals: [] })).toBe(true);
    });
  });

  describe('cancelling the outgoing key', () => {
    const cancelledSteps = (from: KeySignature, to: KeySignature) =>
      keySignatureCancellations(from, to).map((acc) => acc.step);

    it('cancels the accidentals the new key drops, along one side of the circle', () => {
      // D major to G major drops C♯ and keeps F♯.
      expect(cancelledSteps({ fifths: 2 }, { fifths: 1 })).toEqual([0]);
    });

    it('cancels the whole signature when the key crosses to the other side', () => {
      expect(cancelledSteps({ fifths: 2 }, { fifths: -1 })).toEqual([3, 0]);
    });

    it('cancels everything on the way to the open key', () => {
      // The extreme case, and the one a change to C used to render as nothing at all.
      expect(cancelledSteps({ fifths: -3 }, { fifths: 0 })).toEqual([6, 2, 5]);
    });

    it('cancels nothing when the new key only adds accidentals', () => {
      expect(keySignatureCancellations({ fifths: 1 }, { fifths: 4 })).toEqual([]);
      expect(keySignatureCancellations({ fifths: 0 }, { fifths: -2 })).toEqual([]);
    });

    it('cancels only what a custom signature does not restate', () => {
      // A major is F♯ C♯ G♯; the mixed signature keeps the first two, so only G♯ goes.
      expect(cancelledSteps({ fifths: 3 }, MIXED)).toEqual([4]);
    });

    it('cancels a letter the new signature spells differently', () => {
      // B is flat in the outgoing key and sharp in the incoming one: restating it is not
      // enough, because the natural is what clears the old reading.
      expect(
        cancelledSteps({ fifths: -1 }, { fifths: 0, accidentals: [{ step: 6, alter: 1 }] }),
      ).toEqual([6]);
    });

    it('hands back the outgoing accidentals, so each natural knows where to stand', () => {
      // A natural is written where the sign it cancels stood, and only the outgoing
      // accidental says which side of the staff that was.
      expect(keySignatureCancellations({ fifths: -2 }, { fifths: 0 })).toEqual([
        { step: 6, alter: -1 },
        { step: 2, alter: -1 },
      ]);
    });
  });

  describe('telling two signatures apart', () => {
    it('compares traditional keys by their fifths', () => {
      expect(sameKeySignature({ fifths: 3 }, { fifths: 3 })).toBe(true);
      expect(sameKeySignature({ fifths: 3 }, { fifths: -3 })).toBe(false);
    });

    it('never calls a custom signature the same as the traditional key it is nearest', () => {
      // Both say `fifths: 2`, and they print entirely different things.
      expect(sameKeySignature(MIXED, { fifths: 2 })).toBe(false);
    });

    it('compares two custom signatures accidental by accidental', () => {
      expect(sameKeySignature(MIXED, { ...MIXED, accidentals: [...MIXED.accidentals!] })).toBe(
        true,
      );
      expect(sameKeySignature(MIXED, { fifths: 2, accidentals: MIXED.accidentals!.slice(1) })).toBe(
        false,
      );
    });
  });

  describe('what the signature makes each letter sound like', () => {
    it('answers the same for a traditional key as the circle of fifths does', () => {
      expect([...keySignatureAlters({ fifths: 2 }).entries()].sort()).toEqual([
        [0, 1],
        [3, 1],
      ]);
    });

    it('reads a custom signature letter by letter', () => {
      const alters = keySignatureAlters(MIXED);
      expect(alters.get(3)).toBe(1); // F sharp
      expect(alters.get(6)).toBe(-1); // B flat
      expect(alters.get(4)).toBeUndefined(); // G untouched
    });

    it('carries a fractional alteration through', () => {
      expect(keySignatureAlters(RAST).get(2)).toBe(-0.5);
    });

    it('lets a natural written into the signature clear a letter', () => {
      const alters = keySignatureAlters({
        fifths: 0,
        accidentals: [
          { step: 6, alter: -1 },
          { step: 6, alter: 0 },
        ],
      });
      expect(alters.get(6)).toBeUndefined();
    });
  });

  describe('the bar read under a custom signature', () => {
    const n = (step: number, alter: number, octave = 4) => {
      const semitone = [0, 2, 4, 5, 7, 9, 11][step] + alter;
      return new Note(
        Duration.Quarter,
        new Pitch((octave + 1) * 12 + semitone, step, alter, octave),
      );
    };

    const decisions = (notes: Note[], key: KeySignature) => {
      const bar = new Measure([notes.map((note) => new NoteSet([note]))]);
      const resolved = resolveMeasureAccidentals(bar, key, Clef.Treble);
      return notes.map((note) => resolved.get(note));
    };

    it('leaves a note the signature already alters unmarked', () => {
      // B♭ under a signature carrying B♭ prints nothing, exactly as under two flats.
      expect(decisions([n(6, -1)], MIXED)).toEqual([null]);
    });

    it('marks a note the signature alters when it is played plain', () => {
      expect(decisions([n(6, 0)], MIXED)).toEqual([Accidental.Natural]);
    });

    it('leaves a letter the signature does not mention alone', () => {
      expect(decisions([n(4, 0)], MIXED)).toEqual([null]);
    });
  });

  describe('transposing', () => {
    it('leaves a traditional signature to the fifths the caller worked out', () => {
      expect(transposeKeySignature({ fifths: 3 }, 2, 5)).toEqual({ fifths: 5 });
    });

    it('moves every accidental of a custom signature by the same interval', () => {
      // Up a whole tone: F♯ C♯ B♭ E♭ becomes G♯ D♯ C♮ F♮. Each keeps the interval it stood at
      // above the key, which is the only thing that makes the signature mean the same — and
      // the letter, not the sign, is what carries it: a whole tone above B♭ is C, with nothing
      // left for an accidental to supply.
      expect(transposeKeySignature(MIXED, 2, 4).accidentals).toEqual([
        { step: 4, alter: 1, accidental: undefined },
        { step: 1, alter: 1, accidental: undefined },
        { step: 0, alter: 0, accidental: undefined },
        { step: 3, alter: 0, accidental: undefined },
      ]);
    });

    it('carries a quarter-tone alteration through unchanged', () => {
      // Rast on C up a fifth is Rast on G: still a half-flat third and seventh, on B and F♯.
      const moved = transposeKeySignature(RAST, 7, 1).accidentals!;
      expect(moved.map((acc) => acc.step)).toEqual([6, 3]);
      expect(moved.map((acc) => acc.alter)).toEqual([-0.5, 0.5]);
    });

    it('keeps the sign a signature asked for', () => {
      const key: KeySignature = {
        fifths: 0,
        accidentals: [{ step: 2, alter: -0.5, accidental: Accidental.QuarterFlat }],
      };
      expect(transposeKeySignature(key, 2, 2).accidentals![0].accidental).toBe(
        Accidental.QuarterFlat,
      );
    });

    it('moves a pinned octave with the sound', () => {
      const key: KeySignature = { fifths: 0, accidentals: [{ step: 6, alter: -1, octave: 3 }] };
      // B♭3 up a minor third is D♭4 — a new letter, and a new octave with it.
      const moved = transposeKeySignature(key, 3, -3).accidentals![0];
      expect(moved).toEqual({ step: 1, alter: -1, accidental: undefined, octave: 4 });
    });

    it('moves the letters when a bar carrying a custom signature is transposed', () => {
      // The bar is where a key change lives, and it arrives at the transposition by a different
      // route than the score does — one that says nothing about the letter on its own.
      const bar = new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(60))])]], MIXED);

      expect(bar.transpose(2).keySignature!.accidentals!.map((acc) => acc.step)).toEqual([
        4, 1, 0, 3,
      ]);
    });

    it('follows the letter the caller asked for, as the notes do', () => {
      // Three semitones up spelled downward — B♭ to D♭ rather than C♯ — has to reach the
      // signature too, or it disagrees with the notes it governs.
      const key: KeySignature = { fifths: 0, accidentals: [{ step: 6, alter: -1 }] };

      expect(transposeKeySignature(key, 3, -3, 2).accidentals![0]).toEqual({
        step: 1,
        alter: -1,
        accidental: undefined,
      });
    });

    it('leaves a pinned octave alone where the letter does not wrap', () => {
      const key: KeySignature = { fifths: 0, accidentals: [{ step: 0, alter: 1, octave: 5 }] };
      // C♯5 up a whole tone is D♯5.
      expect(transposeKeySignature(key, 2, 2).accidentals![0].octave).toBe(5);
    });
  });

  describe('nearestTraditionalFifths', () => {
    it('counts the sharps or the flats, whichever there are more of', () => {
      expect(
        nearestTraditionalFifths([
          { step: 3, alter: 1 },
          { step: 0, alter: 1 },
        ]),
      ).toBe(2);
      expect(
        nearestTraditionalFifths([
          { step: 6, alter: -1 },
          { step: 3, alter: 1 },
          { step: 2, alter: -1 },
        ]),
      ).toBe(-2);
      expect(nearestTraditionalFifths([])).toBe(0);
    });

    it('counts a quarter-tone by its direction', () => {
      expect(nearestTraditionalFifths([{ step: 2, alter: -0.5 }])).toBe(-1);
    });
  });
});
