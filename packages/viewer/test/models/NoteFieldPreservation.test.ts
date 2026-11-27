import { Accidental, Articulation, Duration, Note, NoteheadShape, Pitch } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

/**
 * The `withX` methods used to rebuild the note with a positional `new Note(...)`
 * that stopped at argument 45, silently dropping the last eight constructor
 * fields. Changing any property on a drum note therefore lost `unpitched` —
 * which drum it is — and on a tab note lost slides, let-ring, tapping and more.
 *
 * These tests pin both halves of the contract: the trailing fields survive an
 * edit, and passing `undefined` still clears a field rather than being ignored.
 */
describe('Note.withX field preservation', () => {
  const drumNote = new Note(Duration.Quarter, new Pitch(60, 0, 0, 4)).copyWith({
    unpitched: 38, // Acoustic Snare
  });

  const tabNote = new Note(Duration.Quarter, new Pitch(64, 2, 0, 4)).copyWith({
    slide: { type: 'legato', placement: 'start' },
    letRing: 'single',
    tapping: true,
    deadNote: true,
    tremoloPicking: 2,
    rake: true,
    placement: { relativeY: 12 },
  });

  it('keeps which drum an unpitched note is when its duration changes', () => {
    expect(drumNote.withDuration(Duration.Eighth).unpitched).toBe(38);
  });

  it('keeps which drum an unpitched note is when its accidental changes', () => {
    expect(drumNote.withAccidental(Accidental.Sharp).unpitched).toBe(38);
  });

  it('keeps which drum an unpitched note is when its notehead changes', () => {
    expect(drumNote.withNotehead(NoteheadShape.Cross).unpitched).toBe(38);
  });

  it('keeps guitar technique fields when an unrelated property changes', () => {
    const edited = tabNote.withArticulation(Articulation.Staccato);

    expect(edited.slide).toEqual({ type: 'legato', placement: 'start' });
    expect(edited.letRing).toBe('single');
    expect(edited.tapping).toBe(true);
    expect(edited.deadNote).toBe(true);
    expect(edited.tremoloPicking).toBe(2);
    expect(edited.rake).toBe(true);
    expect(edited.placement).toEqual({ relativeY: 12 });
  });

  it('still clears a field when passed undefined', () => {
    const sharp = new Note(Duration.Quarter, new Pitch(61, 0, 1, 4)).withAccidental(
      Accidental.Sharp,
    );
    expect(sharp.accidental).toBe(Accidental.Sharp);

    // The clearing contract the editor relies on: `withAccidental(val || undefined)`.
    expect(sharp.withAccidental(undefined).accidental).toBeUndefined();
  });

  it('still clears the pitch when a note becomes a rest', () => {
    const note = new Note(Duration.Quarter, new Pitch(60, 0, 0, 4));
    const rest = note.withRest(true);

    expect(rest.isRest).toBe(true);
    expect(rest.pitch).toBeUndefined();
  });
});
