import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Pitch } from '../../src/models/Pitch.js';
import { resolveMeasureAccidentals } from '../../src/models/accidentals.js';
import { Accidental } from '../../src/types/Accidental.js';
import { Duration } from '../../src/types/Duration.js';

/**
 * The accidental buttons used to call `withAccidental`, which sets the field and nothing else.
 * Since `resolveMeasureAccidentals` decides what prints from `pitch.alter`, a sharp added that
 * way was resolved to "print nothing" — the note looked and sounded exactly as before.
 */
describe('Note.applyAccidental', () => {
  const d4 = () => new Note(Duration.Quarter, new Pitch(62, 1, 0, 4));
  const barOf = (note: Note) => new Measure([[new NoteSet([note])]]);

  it('respells the pitch, so the sign actually prints', () => {
    const sharpened = d4().applyAccidental(Accidental.Sharp);

    expect(sharpened.pitch!.alter).toBe(1);
    expect(resolveMeasureAccidentals(barOf(sharpened)).get(sharpened)).toBe(Accidental.Sharp);
  });

  it('moves the sounding pitch with it', () => {
    expect(d4().applyAccidental(Accidental.Sharp).pitch!.midiNumber).toBe(63);
    expect(d4().applyAccidental(Accidental.Flat).pitch!.midiNumber).toBe(61);
    expect(d4().applyAccidental(Accidental.DoubleSharp).pitch!.midiNumber).toBe(64);
  });

  it('keeps the letter and octave', () => {
    const flattened = d4().applyAccidental(Accidental.Flat);

    expect(flattened.pitch!.step).toBe(1);
    expect(flattened.pitch!.octave).toBe(4);
  });

  it('is absolute rather than relative, as accidental buttons are elsewhere', () => {
    const dFlat = new Note(Duration.Quarter, new Pitch(61, 1, -1, 4));

    expect(dFlat.applyAccidental(Accidental.Sharp).pitch!.midiNumber).toBe(63);
    expect(dFlat.applyAccidental(undefined).pitch!.midiNumber).toBe(62);
  });

  it('clears back to the natural letter when the button is toggled off', () => {
    const cleared = d4().applyAccidental(Accidental.Sharp).applyAccidental(undefined);

    expect(cleared.accidental).toBeUndefined();
    expect(cleared.pitch!.alter).toBe(0);
    expect(resolveMeasureAccidentals(barOf(cleared)).get(cleared)).toBe(null);
  });

  it('prints a natural when the key signature alters the letter', () => {
    // D major sharpens F and C; a natural D is unaffected, so an explicit natural on F is what
    // the bar needs.
    const f4 = new Note(Duration.Quarter, new Pitch(66, 3, 1, 4));
    const naturalised = f4.applyAccidental(Accidental.Natural);

    expect(naturalised.pitch!.alter).toBe(0);
    expect(resolveMeasureAccidentals(barOf(naturalised), { fifths: 2 }).get(naturalised)).toBe(
      Accidental.Natural,
    );
  });

  it('leaves rests alone', () => {
    const rest = new Note(Duration.Quarter, undefined, true);
    expect(rest.applyAccidental(Accidental.Sharp)).toBe(rest);
  });

  it('applies to the addressed pitch of a chord', () => {
    const chord = new NoteSet([
      new Note(Duration.Quarter, new Pitch(60, 0, 0, 4)),
      new Note(Duration.Quarter, new Pitch(64, 2, 0, 4)),
    ]);

    const sharpened = chord.applyAccidental(Accidental.Sharp, 1);

    expect(sharpened.notes[0].pitch!.midiNumber).toBe(60);
    expect(sharpened.notes[1].pitch!.midiNumber).toBe(65);
  });

  it('supports triple sharp and triple flat via applyAccidental', () => {
    const tripleSharpened = d4().applyAccidental(Accidental.TripleSharp);
    expect(tripleSharpened.pitch!.alter).toBe(3);
    expect(tripleSharpened.pitch!.midiNumber).toBe(65);
    expect(resolveMeasureAccidentals(barOf(tripleSharpened)).get(tripleSharpened)).toBe(
      Accidental.TripleSharp,
    );

    const tripleFlattened = d4().applyAccidental(Accidental.TripleFlat);
    expect(tripleFlattened.pitch!.alter).toBe(-3);
    expect(tripleFlattened.pitch!.midiNumber).toBe(59);
    expect(resolveMeasureAccidentals(barOf(tripleFlattened)).get(tripleFlattened)).toBe(
      Accidental.TripleFlat,
    );
  });

  it('yields triple sharp when transposing an already double-sharp pitch up a half step (preserving step)', () => {
    // F## (step 3, alter 2, octave 4, midi 67) transposed 1 semitone with 0 diatonic steps
    const fDoubleSharp = new Note(
      Duration.Quarter,
      new Pitch(67, 3, 2, 4),
      false,
      0,
      Accidental.DoubleSharp,
    );
    const transposed = fDoubleSharp.transpose(1, 0);
    expect(transposed.pitch!.step).toBe(3);
    expect(transposed.pitch!.alter).toBe(3);
    expect(transposed.accidental).toBe(Accidental.TripleSharp);

    // Bbb (step 6, alter -2, octave 4, midi 69) transposed -1 semitone with 0 diatonic steps
    const bDoubleFlat = new Note(
      Duration.Quarter,
      new Pitch(69, 6, -2, 4),
      false,
      0,
      Accidental.DoubleFlat,
    );
    const transposedDown = bDoubleFlat.transpose(-1, 0);
    expect(transposedDown.pitch!.step).toBe(6);
    expect(transposedDown.pitch!.alter).toBe(-3);
    expect(transposedDown.accidental).toBe(Accidental.TripleFlat);
  });
});
