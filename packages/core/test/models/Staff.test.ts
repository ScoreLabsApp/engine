import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure';
import { Note } from '../../src/models/Note';
import { NoteSet } from '../../src/models/NoteSet';
import { Pitch } from '../../src/models/Pitch';
import { Staff } from '../../src/models/Staff';
import { Clef, Duration, STANDARD_GUITAR_TUNING } from '../../src/models/types';

describe('Staff', () => {
  const createEmptyMeasure = () =>
    new Measure([[new NoteSet([new Note(Duration.Quarter, new Pitch(60))])]]);
  const createEmptyStaff = () => new Staff(Clef.Treble, [createEmptyMeasure()]);

  it('should initialize with correct values', () => {
    const staff = createEmptyStaff();
    expect(staff.clef).toBe(Clef.Treble);
    expect(staff.measures.length).toBe(1);
  });

  it('should handle fromJSON', () => {
    const json = {
      clef: 'treble',
      measures: [
        {
          voices: [[{ notes: [{ duration: 'quarter', isRest: true }] }]],
        },
      ],
    };
    const staff = Staff.fromJSON(json as unknown as Parameters<typeof Staff.fromJSON>[0]);
    expect(staff.clef).toBe(Clef.Treble);
    expect(staff.measures.length).toBe(1);
  });

  it('keeps the tuning when transposing — a transposed song is played elsewhere on the neck, not on a detuned instrument', () => {
    const staff = new Staff(Clef.Treble, [createEmptyMeasure()], 5, [new Pitch(60)]);
    const transposed = staff.transpose(2);
    expect(transposed.tuning![0].midiNumber).toBe(60);
  });

  it('moves fret numbers instead of the tuning when transposing tablature', () => {
    const openLowE = new NoteSet([new Note(Duration.Quarter, new Pitch(40))]);
    const measure = new Measure([[openLowE]]);
    const staff = new Staff(
      Clef.Tab,
      [measure],
      6,
      STANDARD_GUITAR_TUNING.strings.map((m) => new Pitch(m)),
    ).withSyncedTabPositions();

    expect(staff.measures[0].voices[0][0].notes[0].fret).toBe(0);
    expect(staff.measures[0].voices[0][0].notes[0].string).toBe(6);

    const up2 = staff.transpose(2);
    // Still the low E string, now stopped at the second fret — and the tuning is untouched.
    expect(up2.measures[0].voices[0][0].notes[0].fret).toBe(2);
    expect(up2.measures[0].voices[0][0].notes[0].string).toBe(6);
    expect(up2.tuning![5].midiNumber).toBe(40);
  });

  it('should replace a note', () => {
    const staff = createEmptyStaff();
    const newNote = new Note(Duration.Half, new Pitch(60));
    const updated = staff.replaceNote(0, 0, newNote);
    expect(updated.measures[0].voices[0][0].notes[0].pitch?.midiNumber).toBe(60);
  });

  it('should replace a measure', () => {
    const staff = createEmptyStaff();
    const newMeasure = new Measure([[new NoteSet([new Note(Duration.Whole)])]]);
    const updated = staff.replaceMeasure(0, newMeasure);
    expect(updated.measures[0].voices[0][0].notes[0].duration).toBe(Duration.Whole);
  });

  it('should delete a note (replace with rest)', () => {
    const staff = createEmptyStaff();
    const updated = staff.deleteNote(0, 0);
    expect(updated.measures[0].voices[0].length).toBe(1);
    expect(updated.measures[0].voices[0][0].isRest).toBe(true);
  });

  it('should change note duration', () => {
    const staff = createEmptyStaff();
    const updated = staff.changeNoteDuration(0, 0, Duration.Eighth);
    expect(updated.measures[0].voices[0][0].notes[0].duration).toBe(Duration.Eighth);
  });

  it('should clone with withClef', () => {
    const staff = createEmptyStaff();
    const updated = staff.withClef(Clef.Bass);
    expect(updated.clef).toBe(Clef.Bass);
    expect(updated.measures).toBe(staff.measures); // Should be same array or copy? In code it is same array.
  });

  it('should add a measure', () => {
    const staff = createEmptyStaff();
    const newMeasure = createEmptyMeasure();
    const updated = staff.addMeasure(1, newMeasure);
    expect(updated.measures.length).toBe(2);
  });

  it('should delete a measure', () => {
    const staff = new Staff(Clef.Treble, [createEmptyMeasure(), createEmptyMeasure()]);
    const updated = staff.deleteMeasure(0);
    expect(updated.measures.length).toBe(1);
  });

  /**
   * The constructor is positional with eight parameters, and every `withX` rebuilds the staff
   * through it. That shape loses fields silently — which it had already done — so these pin
   * the rule: a staff that changes one thing keeps everything else, identity included.
   */
  describe('rebuilding a staff keeps the fields it was not asked to change', () => {
    const full = () =>
      new Staff(
        Clef.Tab,
        [createEmptyMeasure()],
        6,
        [new Pitch(40), new Pitch(45)],
        3,
        'staff-under-test',
        'mirrored-staff-id',
        0.75,
      );

    it('keeps identity and the mirror link through withCapo', () => {
      // It used to list five of the eight parameters, so setting a capo gave the staff a new
      // id and dropped its mirror — breaking whatever was drawing from it.
      const updated = full().withCapo(5);

      expect(updated.capo).toBe(5);
      expect(updated.id).toBe('staff-under-test');
      expect(updated.mirror).toBe('mirrored-staff-id');
      expect(updated.sizeScale).toBe(0.75);
    });

    it.each([
      ['withClef', (s: Staff) => s.withClef(Clef.Bass)],
      ['withLineCount', (s: Staff) => s.withLineCount(5)],
      ['withTuning', (s: Staff) => s.withTuning([new Pitch(40)])],
      ['withMeasures', (s: Staff) => s.withMeasures([])],
      ['withSizeScale', (s: Staff) => s.withSizeScale(0.5)],
      ['addMeasure', (s: Staff) => s.addMeasure(0, createEmptyMeasure())],
      ['deleteMeasure', (s: Staff) => s.deleteMeasure(0)],
    ])('keeps identity and the mirror link through %s', (_name, change) => {
      const updated = change(full());

      expect(updated.id).toBe('staff-under-test');
      expect(updated.mirror).toBe('mirrored-staff-id');
    });
  });

  describe('size scale', () => {
    it('is absent by default, meaning the score\u2019s own staff size', () => {
      expect(new Staff(Clef.Treble, []).sizeScale).toBeUndefined();
    });

    it('stores a reduction', () => {
      expect(new Staff(Clef.Treble, []).withSizeScale(0.75).sizeScale).toBe(0.75);
    });

    it('treats full size as no scale at all, so nothing is persisted for it', () => {
      expect(
        new Staff(Clef.Treble, []).withSizeScale(0.6).withSizeScale(1).sizeScale,
      ).toBeUndefined();
    });

    it('survives a round trip through JSON', () => {
      const staff = new Staff(Clef.Treble, [createEmptyMeasure()]).withSizeScale(0.65);
      expect(Staff.fromJSON(staff.toJSON()).sizeScale).toBe(0.65);
    });

    it('is inherited by a mirror, which draws the same music at the same size', () => {
      const staff = new Staff(Clef.Treble, [createEmptyMeasure()]).withSizeScale(0.75);
      expect(staff.asMirror(Clef.Tab, 6).sizeScale).toBe(0.75);
    });
  });
});
