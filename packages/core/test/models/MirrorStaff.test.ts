import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Part } from '../../src/models/Part.js';
import { Pitch } from '../../src/models/Pitch.js';
import { Score } from '../../src/models/Score.js';
import { Staff } from '../../src/models/Staff.js';
import { Clef, Duration, STANDARD_GUITAR_TUNING } from '../../src/models/types.js';

const tuning = STANDARD_GUITAR_TUNING.strings.map((m) => new Pitch(m));

function guitarPart() {
  const measure = new Measure([[new NoteSet([new Note(Duration.Quarter, new Pitch(40))])]]);
  const notation = new Staff(Clef.Treble, [measure], 5, tuning);
  const tab = notation.asMirror(Clef.Tab, 6, tuning);
  return new Part('Guitar', [notation, tab]);
}

const scoreWith = (part: Part) => new Score('t', '', { fifths: 0 }, [part]);

describe('mirror staves', () => {
  it('points at its source', () => {
    const part = guitarPart();
    expect(part.staves[1].mirror).toBe(part.staves[0].id);
    expect(part.staves[1].isMirror).toBe(true);
    expect(part.staves[0].isMirror).toBe(false);
  });

  it('persists no music of its own, so the notes are stored once', () => {
    const json = scoreWith(guitarPart()).toJSON();
    expect(json.parts[0].staves[1].measures).toHaveLength(0);
    expect(json.parts[0].staves[0].measures).toHaveLength(1);
  });

  it('gives every staff a distinct id', () => {
    const part = guitarPart();
    expect(part.staves[0].id).not.toBe(part.staves[1].id);
  });

  it('resolves reads on the mirror to the source', () => {
    const part = guitarPart();
    expect(part.resolveStaffIndex(1)).toBe(0);
    expect(part.resolveStaffIndex(0)).toBe(0);
    expect(part.resolveStaff(1)?.id).toBe(part.staves[0].id);
  });

  it('gives a tab mirror a fret for notes that only carry a pitch', () => {
    const score = scoreWith(guitarPart());
    const mirrored = score.parts[0].staves[1].measures[0].voices[0][0].notes[0];
    // E2 on a standard-tuned guitar is the open sixth string.
    expect(mirrored.string).toBe(6);
    expect(mirrored.fret).toBe(0);
  });

  it('fills the mirror with the source measures for layout, keeping its own clef', () => {
    const resolved = guitarPart().withResolvedMirrors();
    expect(resolved.staves[1].measures).toHaveLength(1);
    expect(resolved.staves[1].clef).toBe(Clef.Tab);
    expect(resolved.staves[1].lineCount).toBe(6);
    // The source is untouched.
    expect(resolved.staves[0].clef).toBe(Clef.Treble);
  });

  it('lists the mirror in getAllStaves with real notes', () => {
    const staves = scoreWith(guitarPart()).getAllStaves();
    expect(staves).toHaveLength(2);
    expect(staves[1].staff.measures[0].voices[0][0].notes[0].pitch?.midiNumber).toBe(40);
  });

  it('writes an edit made on the mirror through to the source', () => {
    const score = scoreWith(guitarPart());
    const edited = score.replaceNote(
      0,
      1, // the mirror
      0,
      0,
      new NoteSet([new Note(Duration.Quarter, new Pitch(45))]),
    );
    expect(edited.parts[0].staves[0].measures[0].voices[0][0].notes[0].pitch?.midiNumber).toBe(45);
    // The mirror shows the change too, and still persists nothing of its own.
    expect(edited.parts[0].staves[1].measures[0].voices[0][0].notes[0].pitch?.midiNumber).toBe(45);
    expect(edited.toJSON().parts[0].staves[1].measures).toHaveLength(0);
  });

  it('deletes the mirror along with the staff it was showing', () => {
    const pair = guitarPart();
    const spare = new Staff(Clef.Bass, [new Measure([[]])], 5);
    const part = new Part('Guitar', [...pair.staves, spare]);

    const afterDelete = scoreWith(part).deleteStaff(0, 0);
    expect(afterDelete.parts[0].staves).toHaveLength(1);
    expect(afterDelete.parts[0].staves[0].id).toBe(spare.id);
  });

  it('deletes a mirror on its own without touching its source', () => {
    const afterDelete = scoreWith(guitarPart()).deleteStaff(0, 1);
    expect(afterDelete.parts[0].staves).toHaveLength(1);
    expect(afterDelete.parts[0].staves[0].isMirror).toBe(false);
  });

  it('refuses a deletion that would leave the part with no staves', () => {
    // Removing the source of a pair would take the mirror with it and empty the part;
    // dropping a whole part is a different operation from removing a staff.
    expect(scoreWith(guitarPart()).deleteStaff(0, 0).parts[0].staves).toHaveLength(2);

    const single = scoreWith(new Part('Guitar', [new Staff(Clef.Treble, [new Measure([[]])])]));
    expect(single.deleteStaff(0, 0).parts[0].staves).toHaveLength(1);
  });

  it('survives a mirror whose source is gone rather than throwing', () => {
    const orphan = new Staff(Clef.Tab, [], 6, tuning, undefined, undefined, 'missing-id');
    const part = new Part('Guitar', [orphan]);
    expect(part.resolveStaffIndex(0)).toBe(0);
    expect(() => part.withResolvedMirrors()).not.toThrow();
  });

  it('keeps ids and the mirror link across a JSON round trip', () => {
    const part = guitarPart();
    const restored = Part.fromJSON(JSON.parse(JSON.stringify(part.toJSON())));
    expect(restored.staves[0].id).toBe(part.staves[0].id);
    expect(restored.staves[1].mirror).toBe(part.staves[0].id);
    expect(restored.resolveStaffIndex(1)).toBe(0);
  });

  it('keeps the link when the source staff is rebuilt by an edit', () => {
    const score = scoreWith(guitarPart());
    const edited = score.replaceNote(
      0,
      0,
      0,
      0,
      new NoteSet([new Note(Duration.Half, new Pitch(47))]),
    );
    expect(edited.parts[0].staves[1].mirror).toBe(edited.parts[0].staves[0].id);
    expect(edited.parts[0].resolveStaffIndex(1)).toBe(0);
  });
});
