import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Pitch } from '../../src/models/Pitch.js';
import { printedAccidental, resolveMeasureAccidentals } from '../../src/models/accidentals.js';
import { Accidental } from '../../src/types/Accidental.js';
import { Duration } from '../../src/types/Duration.js';

/**
 * `Note.accidental` is derived from the pitch when a score is imported, so it says "this note
 * is altered", not "print a sign". Drawing it unconditionally printed a sharp on every C♯ of
 * a bar and never restated one after a barline.
 */
describe('resolveMeasureAccidentals', () => {
  /** step, alter, octave → a quarter note. */
  const n = (step: number, alter: number, octave = 4) => {
    const semitone = [0, 2, 4, 5, 7, 9, 11][step] + alter;
    return new Note(Duration.Quarter, new Pitch((octave + 1) * 12 + semitone, step, alter, octave));
  };

  const barOf = (notes: Note[]) => new Measure([notes.map((note) => new NoteSet([note]))]);

  const decisionsFor = (notes: Note[], fifths = 0) => {
    const resolved = resolveMeasureAccidentals(barOf(notes), { fifths });
    return notes.map((note) => resolved.get(note));
  };

  it('prints an accidental the first time a note is altered', () => {
    const notes = [n(0, 1)]; // C#
    expect(decisionsFor(notes)).toEqual([Accidental.Sharp]);
  });

  it('does not reprint it later in the same bar', () => {
    const notes = [n(0, 1), n(0, 1), n(0, 1)]; // C# C# C#
    expect(decisionsFor(notes)).toEqual([Accidental.Sharp, null, null]);
  });

  it('holds only for its own octave', () => {
    const notes = [n(0, 1, 4), n(0, 1, 5)]; // C#4 then C#5
    expect(decisionsFor(notes)).toEqual([Accidental.Sharp, Accidental.Sharp]);
  });

  it('prints a natural to cancel an accidental within the bar', () => {
    const notes = [n(0, 1), n(0, 0)]; // C# then C natural
    expect(decisionsFor(notes)).toEqual([Accidental.Sharp, Accidental.Natural]);
  });

  it('starts each bar from the key signature again', () => {
    // Two separate bars: the second does not inherit the first's accidental.
    const first = [n(0, 1)];
    const second = [n(0, 1)];
    expect(decisionsFor(first)).toEqual([Accidental.Sharp]);
    expect(decisionsFor(second)).toEqual([Accidental.Sharp]);
  });

  it('prints nothing for a note the key signature already covers', () => {
    // In D major (two sharps) an F♯ needs no sign.
    expect(decisionsFor([n(3, 1)], 2)).toEqual([null]);
  });

  it('prints a natural against the key signature', () => {
    // F natural in D major has to say so.
    expect(decisionsFor([n(3, 0)], 2)).toEqual([Accidental.Natural]);
  });

  it('handles flat keys', () => {
    // In B♭ major, B♭ is free and B natural must be marked.
    expect(decisionsFor([n(6, -1)], -2)).toEqual([null]);
    expect(decisionsFor([n(6, 0)], -2)).toEqual([Accidental.Natural]);
  });

  it('applies an accidental across the voices of a staff', () => {
    // The C♯ in voice 1 governs the C in voice 2 at the same pitch.
    const a = n(0, 1);
    const b = n(0, 1);
    const measure = new Measure([[new NoteSet([a])], [new NoteSet([b])]]);
    const resolved = resolveMeasureAccidentals(measure, { fifths: 0 });

    expect(resolved.get(a)).toBe(Accidental.Sharp);
    expect(resolved.get(b)).toBeNull();
  });

  it('does not restate a note tied from an earlier one', () => {
    const held = new Note(
      Duration.Quarter,
      new Pitch(61, 0, 1, 4),
      false,
      0,
      Accidental.Sharp,
      undefined,
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ).setFields({ tieSpans: [{ placement: 'stop', number: 1 }] });

    const resolved = resolveMeasureAccidentals(barOf([held]), { fifths: 0 });
    expect(resolved.get(held)).toBeNull();
  });

  it('handles double sharps and double flats', () => {
    expect(decisionsFor([n(0, 2)])).toEqual([Accidental.DoubleSharp]);
    expect(decisionsFor([n(6, -2)])).toEqual([Accidental.DoubleFlat]);
  });

  it('ignores rests', () => {
    const rest = new Note(Duration.Quarter, undefined, true);
    const resolved = resolveMeasureAccidentals(barOf([rest]), { fifths: 0 });
    expect(resolved.has(rest)).toBe(false);
  });
});

/**
 * What ends up in front of the notehead, once the bar's decision and whatever the file asked
 * for have both been taken into account. Room is reserved for a sign by one pass and the sign
 * is drawn by another, so both ask this and neither may answer it for itself.
 */
describe('printedAccidental', () => {
  const g4 = (alter: number) =>
    new Note(Duration.Quarter, new Pitch(67 + alter, 4, alter, 4), false, 0);

  it('prints what the bar resolved when the file said nothing', () => {
    expect(printedAccidental(g4(1), Accidental.Sharp)).toBe(Accidental.Sharp);
  });

  it('prints nothing when the bar resolved to nothing', () => {
    expect(printedAccidental(g4(1), null)).toBeUndefined();
  });

  it('prefers the sign the file asked for over the bar', () => {
    const asked = g4(0).withAccidentalDisplay({ cautionary: true }).setFields({
      accidental: Accidental.Natural,
    });
    expect(printedAccidental(asked, null)).toBe(Accidental.Natural);
  });

  it('spells a cautionary from the pitch when no sign came with it', () => {
    const asked = g4(1).withAccidentalDisplay({ cautionary: true });
    expect(printedAccidental(asked, null)).toBe(Accidental.Sharp);
  });

  /**
   * An `<accidental>` element with no attributes imports as an empty display, and
   * `cleanAccidentals` may already have dropped the sign it named. Reading the empty object as
   * a request for a sign nobody named printed nothing at all: 86 notes across the audit corpus
   * sounded a key-signature sharp where the file had written a natural.
   */
  it('falls back to the bar when the display carries neither a flag nor a sign', () => {
    const stripped = g4(0).withAccidentalDisplay({});
    expect(stripped.accidental).toBeUndefined();
    expect(printedAccidental(stripped, Accidental.Natural)).toBe(Accidental.Natural);
  });
});
