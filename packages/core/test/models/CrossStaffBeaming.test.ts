import { describe, expect, it } from 'vitest';

import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '../../src';

const eighth = (midi: number, beamGroup?: number) => {
  const note = new Note(Duration.Eighth, new Pitch(midi));
  if (beamGroup !== undefined) (note as { beamGroup?: number }).beamGroup = beamGroup;
  const ns = new NoteSet([note]);
  return ns;
};

const rest = () => new NoteSet([new Note(Duration.Whole, undefined, true)]);

function createPianoScore(): Score {
  const trebleNotes = [eighth(64, 1), eighth(67, 1), eighth(71, 1), eighth(74, 1)];
  const trebleStaff = new Staff(Clef.Treble, [
    new Measure([trebleNotes], { fifths: 0 }, Clef.Treble),
  ]);
  const bassStaff = new Staff(Clef.Bass, [new Measure([[rest()]], { fifths: 0 }, Clef.Bass)]);

  return new Score(
    'Piano',
    '',
    { fifths: 0 },
    [new Part('Piano', [trebleStaff, bassStaff])],
    120,
    Duration.Quarter,
  );
}

describe('Cross-staff beaming model', () => {
  it('sets crossStaff to down without leaving rests or altering beam groups', () => {
    const score = createPianoScore();
    const updated = score.setCrossStaff(0, 0, 0, 2, 'down');

    const trebleVoice = updated.parts[0].staves[0].measures[0].voices[0];
    const bassVoice = updated.parts[0].staves[1].measures[0].voices[0];

    // Staff 0 still has 4 notes, none are rests
    expect(trebleVoice).toHaveLength(4);
    expect(trebleVoice.every((ns) => !ns.isRest)).toBe(true);

    // Note 2 is marked crossStaff: 'down'
    expect(trebleVoice[2].crossStaff).toBe('down');
    expect(trebleVoice[2].notes[0].crossStaff).toBe('down');

    // Note 0, 1, 3 remain normal
    expect(trebleVoice[0].crossStaff).toBeUndefined();
    expect(trebleVoice[1].crossStaff).toBeUndefined();
    expect(trebleVoice[3].crossStaff).toBeUndefined();

    // Beam group 1 is strictly preserved across all notes
    expect(trebleVoice[0].beamGroup).toBe(1);
    expect(trebleVoice[1].beamGroup).toBe(1);
    expect(trebleVoice[2].beamGroup).toBe(1);
    expect(trebleVoice[3].beamGroup).toBe(1);

    // Staff 1 is untouched (still has its whole rest)
    expect(bassVoice).toHaveLength(1);
    expect(bassVoice[0].isRest).toBe(true);
  });

  it('toggles crossStaff off when clicked in the same direction again', () => {
    const score = createPianoScore();
    const crossed = score.setCrossStaff(0, 0, 0, 2, 'down');
    expect(crossed.parts[0].staves[0].measures[0].voices[0][2].crossStaff).toBe('down');

    const toggledOff = crossed.setCrossStaff(0, 0, 0, 2, 'down');
    expect(toggledOff.parts[0].staves[0].measures[0].voices[0][2].crossStaff).toBeUndefined();
  });

  it('resets crossStaff when direction is undefined', () => {
    const score = createPianoScore();
    const crossed = score.setCrossStaff(0, 0, 0, 2, 'down');
    const reset = crossed.setCrossStaff(0, 0, 0, 2, undefined);
    expect(reset.parts[0].staves[0].measures[0].voices[0][2].crossStaff).toBeUndefined();
  });

  it('serializes and deserializes crossStaff through JSON round trip', () => {
    const note = new Note(Duration.Eighth, new Pitch(60)).withCrossStaff('down');
    expect(note.crossStaff).toBe('down');

    const json = note.toJSON();
    expect(json.crossStaff).toBe('down');

    const restored = Note.fromJSON(json);
    expect(restored.crossStaff).toBe('down');
  });
});
