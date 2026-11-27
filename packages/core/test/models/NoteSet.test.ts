import { describe, expect, it } from 'vitest';

import { Note } from '../../src/models/Note';
import { NoteSet } from '../../src/models/NoteSet';
import { Pitch } from '../../src/models/Pitch';
import { Accidental, Duration } from '../../src/models/types';

describe('NoteSet', () => {
  it('should calculate durations correctly', () => {
    const q = new NoteSet([new Note(Duration.Quarter)]);
    expect(q.getDurationValue()).toBeCloseTo(1.0);

    const h = new NoteSet([new Note(Duration.Half)]);
    expect(h.getDurationValue()).toBeCloseTo(2.0);

    const dq = new NoteSet([new Note(Duration.Quarter, undefined, false, true)]); // Dotted
    expect(dq.getDurationValue()).toBeCloseTo(1.5);
  });

  it('should set accidentals', () => {
    // C4 -> C#4
    const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
    const noteSet = new NoteSet([c4]);

    const sharp = noteSet.withAccidental(Accidental.Sharp);
    expect(sharp.notes[0].accidental).toBe(Accidental.Sharp);
    // Note: Pitch.toString() is not implemented on Note/Pitch likely, checking note properties directly
    // Also note that changing accidental on Note doesn't automatically change Pitch object inside unless logic handles it,
    // but typically accidental is a separate property for display/playback override.
    expect(sharp.notes[0].pitch?.getNoteName()).toBe('C');
  });

  it('should identify as a rest', () => {
    const rest = new NoteSet([new Note(Duration.Quarter, undefined, true)]);
    expect(rest.isRest).toBe(true);

    const notRest = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
    expect(notRest.isRest).toBe(false);
  });

  it('should update pitch', () => {
    const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
    const noteSet = new NoteSet([c4]);

    const d4 = noteSet.withPitch(Pitch.fromNoteName('D', 4));
    expect(d4.notes[0].pitch?.getNoteName()).toBe('D');
  });

  it('should update duration', () => {
    const q = new NoteSet([new Note(Duration.Quarter)]);
    const h = q.withDuration(Duration.Half);

    expect(h.getDurationValue()).toBeCloseTo(2.0);
    expect(h.duration).toBe(Duration.Half);
  });
});
