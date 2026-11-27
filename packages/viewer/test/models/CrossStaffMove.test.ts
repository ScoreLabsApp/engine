import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

const quarter = (midi: number) => new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]);
const rest = () => new NoteSet([new Note(Duration.Quarter, undefined, true)]);

/** A piano part: treble on top, bass below, four quarters each. */
function pianoScore(): Score {
  const treble = new Staff(Clef.Treble, [
    new Measure([[rest(), rest(), rest(), rest()]], { fifths: 0 }, Clef.Treble),
  ]);
  const bass = new Staff(Clef.Bass, [
    new Measure([[quarter(48), quarter(50), quarter(52), quarter(53)]], { fifths: 0 }, Clef.Bass),
  ]);
  return new Score(
    'Piano',
    '',
    { fifths: 0 },
    [new Part('Piano', [treble, bass])],
    120,
    Duration.Quarter,
  );
}

const voiceOf = (score: Score, staffIndex: number) =>
  score.parts[0].staves[staffIndex].measures[0].voices[0];

describe('Score.moveNoteToStaff', () => {
  it('moves a note up to the staff above at the same rhythmic position', () => {
    // Third quarter of the bass staff — beat 3.
    const moved = pianoScore().moveNoteToStaff(0, 1, 0, 2, 0);

    const treble = voiceOf(moved, 0);
    const bass = voiceOf(moved, 1);

    expect(treble[2].isRest).toBe(false);
    expect(treble[2].notes[0].pitch?.midiNumber).toBe(52);
    // It leaves a rest behind, so both staves stay rhythmically complete.
    expect(bass[2].isRest).toBe(true);
  });

  it('keeps both staves the same total duration', () => {
    const before = pianoScore();
    const after = before.moveNoteToStaff(0, 1, 0, 2, 0);

    const total = (score: Score, staffIndex: number) =>
      voiceOf(score, staffIndex).reduce((sum, ns) => sum + ns.getDurationValue(), 0);

    expect(total(after, 0)).toBeCloseTo(total(before, 0));
    expect(total(after, 1)).toBeCloseTo(total(before, 1));
  });

  it('does nothing when the source and destination are the same staff', () => {
    const score = pianoScore();
    expect(score.moveNoteToStaff(0, 1, 0, 2, 1)).toBe(score);
  });

  it('does nothing for a rest — there is nothing to move', () => {
    const score = pianoScore();
    // Index 0 of the treble staff is a rest.
    expect(score.moveNoteToStaff(0, 0, 0, 0, 1)).toBe(score);
  });

  it('does nothing when the destination staff does not exist', () => {
    const score = pianoScore();
    expect(score.moveNoteToStaff(0, 1, 0, 2, 5)).toBe(score);
  });

  it('tracks homeStaffIndex and can reset back to original staff', () => {
    const initial = pianoScore();
    const moved = initial.moveNoteToStaff(0, 1, 0, 2, 0);

    const movedNote = voiceOf(moved, 0)[2];
    expect(movedNote.homeStaffIndex).toBe(1);

    // Resetting note to home staff
    const reset = moved.resetNoteToHomeStaff(0, 0, 0, 2, 0);
    const restoredNote = voiceOf(reset, 1)[2];
    expect(restoredNote.isRest).toBe(false);
    expect(restoredNote.notes[0].pitch?.midiNumber).toBe(52);
    expect(restoredNote.homeStaffIndex).toBeUndefined();
    // Treble has rests again
    expect(voiceOf(reset, 0).every((n) => n.isRest)).toBe(true);
  });

  it('clears homeStaffIndex when moved manually back to home staff', () => {
    const initial = pianoScore();
    const moved = initial.moveNoteToStaff(0, 1, 0, 2, 0);
    const movedBack = moved.moveNoteToStaff(0, 0, 0, 2, 1);

    const backNote = voiceOf(movedBack, 1)[2];
    expect(backNote.isRest).toBe(false);
    expect(backNote.homeStaffIndex).toBeUndefined();
  });
});
