import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure';
import { Note } from '../../src/models/Note';
import { NoteSet } from '../../src/models/NoteSet';
import { Part } from '../../src/models/Part';
import { Pitch } from '../../src/models/Pitch';
import { Score } from '../../src/models/Score';
import { Staff } from '../../src/models/Staff';
import { Duration, calculateDurationValue } from '../../src/models/types';
import { Clef } from '../../src/types/Clef';

describe('Measure', () => {
  it('should create an empty measure', () => {
    const m = new Measure([]);
    expect(m.notes).toEqual([]);
    expect(m.timeSignature).toBeUndefined();
  });

  it('should handle multi-voice measures', () => {
    const voice1 = [new NoteSet([new Note(Duration.Quarter)])];
    const voice2 = [new NoteSet([new Note(Duration.Half)])];
    const m = new Measure([voice1, voice2]);

    expect(m.voices.length).toBe(2);
    expect(m.notes[0].duration).toBe(Duration.Quarter);
    expect(m.voices[1][0].duration).toBe(Duration.Half);
  });

  describe('changeNoteDuration', () => {
    it('should split a note when reducing duration', () => {
      // Whole Note -> Half Note
      // Should become Half Note + Half Rest
      const wholeNote = new NoteSet([new Note(Duration.Whole)]);
      const m = new Measure([[wholeNote]]);

      const newM = m.changeNoteDuration(0, Duration.Half);

      expect(newM.notes.length).toBe(2);
      expect(newM.notes[0].duration).toBe(Duration.Half);
      expect(newM.notes[0].isRest).toBe(false);

      expect(newM.notes[1].duration).toBe(Duration.Half);
      expect(newM.notes[1].isRest).toBe(true);
    });

    it('should merge subsequent rests when increasing duration', () => {
      // Half Note + Half Rest -> Whole Note
      const halfNote = new NoteSet([new Note(Duration.Half)]);
      const halfRest = new NoteSet([new Note(Duration.Half, undefined, true)]);
      const m = new Measure([[halfNote, halfRest]]);

      const newM = m.changeNoteDuration(0, Duration.Whole);

      expect(newM.notes.length).toBe(1);
      expect(newM.notes[0].duration).toBe(Duration.Whole);
      expect(newM.notes[0].isRest).toBe(false);
    });

    it('should not add rests when reducing duration with measure gaps preserved', () => {
      const wholeNote = new NoteSet([new Note(Duration.Whole)]);
      const m = new Measure([[wholeNote]]);

      const newM = m.changeNoteDuration(0, Duration.Half, 0, 0, true);

      expect(newM.notes.length).toBe(1);
      expect(newM.notes[0].duration).toBe(Duration.Half);
      expect(newM.notes[0].isRest).toBe(false);
    });

    it('should not consume following notes when increasing duration with measure gaps preserved', () => {
      const quarterNote = new NoteSet([new Note(Duration.Quarter)]);
      const followingNote = new NoteSet([new Note(Duration.Quarter)]);
      const m = new Measure([[quarterNote, followingNote]]);

      const newM = m.changeNoteDuration(0, Duration.Whole, 0, 0, true);

      expect(newM.notes.length).toBe(2);
      expect(newM.notes[0].duration).toBe(Duration.Whole);
      expect(newM.notes[1].duration).toBe(Duration.Quarter);
    });
  });

  describe('replaceNoteSet', () => {
    it('should update a note set at a specific index', () => {
      const note = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
      let m = new Measure([[note]]);

      const newNote = note.withPitch(Pitch.fromNoteName('D', 4));
      m = m.replaceNoteSet(0, newNote);

      expect(m.notes[0].pitch?.getNoteName()).toBe('D');
    });

    it('should handle invalid indices gracefully', () => {
      const note = new NoteSet([new Note(Duration.Quarter)]);
      const m = new Measure([[note]]);

      // Should return same measure if index out of bounds
      const newM = m.replaceNoteSet(1, note.withDuration(Duration.Half));
      expect(newM).toBe(m); // Referential equality check might allow same object return, depending on implementation
      expect(newM.notes.length).toBe(1);
    });

    it('should not add rests when replacing with a shorter note set with measure gaps preserved', () => {
      const wholeRest = new NoteSet([new Note(Duration.Whole, undefined, true)]);
      const halfNote = new NoteSet([new Note(Duration.Half, Pitch.fromNoteName('C', 4))]);
      const m = new Measure([[wholeRest]]);

      const newM = m.replaceNoteSet(0, halfNote, 0, true);

      expect(newM.notes.length).toBe(1);
      expect(newM.notes[0].duration).toBe(Duration.Half);
      expect(newM.notes[0].isRest).toBe(false);
    });
  });

  describe('autoBeam', () => {
    it('should group sixteenth notes by beat in 4/4', () => {
      // Five sixteenth notes
      const sixteenth = new NoteSet([new Note(Duration.Sixteenth, Pitch.fromNoteName('C', 4))]);
      const m = new Measure([[sixteenth, sixteenth, sixteenth, sixteenth, sixteenth]]);

      const beamedM = m.autoBeam({ beats: 4, beatType: 4 });

      const n0 = beamedM.notes[0];
      const n3 = beamedM.notes[3];
      const n4 = beamedM.notes[4];

      // n0..n3 take up 1.0 beat (4 * 0.25). Should be beamed together.
      expect(n0.beamGroup).toBeDefined();
      expect(n0.beamGroup).toBe(n3.beamGroup);

      // n4 starts at 1.0, which is the start of the second beat.
      // Should be in a new group.
      expect(n4.beamGroup).toBeUndefined();
    });
  });

  describe('simplifyRests & decomposeToRests', () => {
    it('fills a bar of 13/8 with rests that add up to it', () => {
      // No single rest is 13 eighths long: it must not be drawn as a dotted whole.
      const ts = { beats: 13, beatType: 8 };
      const rests = new Measure([[]]).decomposeToRests(6.5, 0, ts);

      expect(new Measure([rests]).getTotalDuration(0, ts)).toBe(6.5);
    });

    it('should create valid rests for full measure silence in 12/8 with duration 6.0', () => {
      const ts = { beats: 12, beatType: 8 };
      const eighthRests = Array.from(
        { length: 12 },
        () => new NoteSet([new Note(Duration.Eighth, undefined, true)]),
      );
      const m = new Measure([eighthRests]);

      const simplified = m.simplifyRests(0, ts);
      expect(simplified.getTotalDuration(0, ts)).toBe(6.0);
      expect(simplified.voices[0].every((ns) => ns.isRest)).toBe(true);
    });

    it('should create valid rests for full measure silence in 3/4 with duration 3.0', () => {
      const ts = { beats: 3, beatType: 4 };
      const quarterRests = [
        new NoteSet([new Note(Duration.Quarter, undefined, true)]),
        new NoteSet([new Note(Duration.Quarter, undefined, true)]),
        new NoteSet([new Note(Duration.Quarter, undefined, true)]),
      ];
      const m = new Measure([quarterRests]);

      const simplified = m.simplifyRests(0, ts);
      expect(simplified.getTotalDuration(0, ts)).toBe(3.0);
      expect(simplified.voices[0].every((ns) => ns.isRest)).toBe(true);
    });

    it('should decompose rests in 12/8 following compound meter beat grid', () => {
      const ts = { beats: 12, beatType: 8 }; // 6.0 quarter beats
      // Beat 1 (1.5 quarter notes = dotted quarter note)
      const beat1Note = new NoteSet([
        new Note(Duration.Quarter, Pitch.fromNoteName('C', 4), false, 1),
      ]);
      const m = new Measure([[beat1Note]]);

      // Fill remaining 4.5 quarter beats with rests
      const filled = m.fillVoiceWithRests(0, 6.0, ts);
      const voice = filled.voices[0];

      // Expect: Beat 1 Note (1.5), Beat 2 Dotted Quarter Rest (1.5), Beats 3-4 Dotted Half Rest (3.0)
      expect(voice.length).toBe(3);
      expect(voice[0].getDurationValue()).toBe(1.5);
      expect(voice[0].isRest).toBe(false);

      // Beat 2 rest: Dotted Quarter Rest (1.5)
      expect(voice[1].getDurationValue()).toBe(1.5);
      expect(voice[1].isRest).toBe(true);
      expect(voice[1].notes[0].duration).toBe(Duration.Quarter);
      expect(voice[1].notes[0].dotCount).toBe(1);

      // Beats 3-4 rest: Dotted Half Rest (3.0)
      expect(voice[2].getDurationValue()).toBe(3.0);
      expect(voice[2].isRest).toBe(true);
      expect(voice[2].notes[0].duration).toBe(Duration.Half);
      expect(voice[2].notes[0].dotCount).toBe(1);
    });

    it('should decompose rests in 12/8 when adding a quarter note at beat 1', () => {
      const ts = { beats: 12, beatType: 8 }; // 6.0 quarter beats
      // Quarter note (1.0 quarter beat = 2 eighth notes)
      const quarterNote = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
      const m = new Measure([[quarterNote]]);

      // Fill remaining 5.0 quarter beats with rests
      const filled = m.fillVoiceWithRests(0, 6.0, ts);
      const voice = filled.voices[0];

      // Expect:
      // 1. Quarter Note (1.0)
      // 2. Eighth Rest (0.5) to complete Beat 1
      // 3. Dotted Quarter Rest (1.5) for Beat 2
      // 4. Dotted Half Rest (3.0) for Beats 3-4
      expect(voice.length).toBe(4);

      expect(voice[0].getDurationValue()).toBe(1.0);
      expect(voice[0].isRest).toBe(false);

      // Completing Beat 1: Eighth Rest (0.5)
      expect(voice[1].getDurationValue()).toBe(0.5);
      expect(voice[1].isRest).toBe(true);
      expect(voice[1].notes[0].duration).toBe(Duration.Eighth);

      // Beat 2: Dotted Quarter Rest (1.5)
      expect(voice[2].getDurationValue()).toBe(1.5);
      expect(voice[2].isRest).toBe(true);
      expect(voice[2].notes[0].duration).toBe(Duration.Quarter);
      expect(voice[2].notes[0].dotCount).toBe(1);

      // Beats 3-4: Dotted Half Rest (3.0)
      expect(voice[3].getDurationValue()).toBe(3.0);
      expect(voice[3].isRest).toBe(true);
      expect(voice[3].notes[0].duration).toBe(Duration.Half);
      expect(voice[3].notes[0].dotCount).toBe(1);
    });

    it('should decompose rests in 4/4 when adding a quarter note at beat 1', () => {
      const ts = { beats: 4, beatType: 4 }; // 4.0 quarter beats
      const quarterNote = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
      const m = new Measure([[quarterNote]]);

      // Fill remaining 3.0 quarter beats with rests
      const filled = m.fillVoiceWithRests(0, 4.0, ts);
      const voice = filled.voices[0];

      // Expect:
      // 1. Quarter Note (1.0) at beat 1
      // 2. Quarter Rest (1.0) at beat 2
      // 3. Half Rest (2.0) at beats 3-4
      expect(voice.length).toBe(3);

      expect(voice[0].getDurationValue()).toBe(1.0);
      expect(voice[0].isRest).toBe(false);

      // Beat 2 rest: Quarter Rest (1.0)
      expect(voice[1].getDurationValue()).toBe(1.0);
      expect(voice[1].isRest).toBe(true);
      expect(voice[1].notes[0].duration).toBe(Duration.Quarter);
      expect(voice[1].notes[0].dotCount).toBe(0);

      // Beats 3-4 rest: Half Rest (2.0)
      expect(voice[2].getDurationValue()).toBe(2.0);
      expect(voice[2].isRest).toBe(true);
      expect(voice[2].notes[0].duration).toBe(Duration.Half);
      expect(voice[2].notes[0].dotCount).toBe(0);

      // Verify NO dotted rests exist in simple 4/4 measure
      const hasDottedRests = voice.some((ns) => ns.isRest && ns.notes[0].dotCount > 0);
      expect(hasDottedRests).toBe(false);
    });

    it('should treat 3/4 as a simple meter (not compound)', () => {
      const ts = { beats: 3, beatType: 4 }; // 3.0 quarter beats
      const quarterNote = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
      const m = new Measure([[quarterNote]]);

      // Fill remaining 2.0 quarter beats with rests
      const filled = m.fillVoiceWithRests(0, 3.0, ts);
      const voice = filled.voices[0];

      // Expect:
      // 1. Quarter Note (1.0) at beat 1
      // 2. Quarter Rest (1.0) at beat 2
      // 3. Quarter Rest (1.0) at beat 3
      expect(voice.length).toBe(3);
      expect(voice[1].getDurationValue()).toBe(1.0);
      expect(voice[1].notes[0].duration).toBe(Duration.Quarter);
      expect(voice[1].notes[0].dotCount).toBe(0);

      expect(voice[2].getDurationValue()).toBe(1.0);
      expect(voice[2].notes[0].duration).toBe(Duration.Quarter);
      expect(voice[2].notes[0].dotCount).toBe(0);
    });

    it('should correctly decompose rests when a 256th rest is present in 4/4 without breaking the measure', () => {
      const ts = { beats: 4, beatType: 4 }; // 4.0 quarter beats
      // Single 256th rest (duration = 0.015625)
      const rest256 = new NoteSet([new Note(Duration.TwoHundredFiftySixth, undefined, true)]);
      const m = new Measure([[rest256]]);

      // Fill remaining space in measure up to 4.0
      const filled = m.fillVoiceWithRests(0, 4.0, ts);
      const voice = filled.voices[0];

      // Measure total duration must equal expected target duration exactly (4.0)
      const totalDur = voice.reduce((sum, ns) => sum + ns.getDurationValue(), 0);
      expect(Math.abs(totalDur - 4.0)).toBeLessThan(0.001);
    });

    it('should decompose rests in 12/4 with correct Duration enums and total duration', () => {
      const ts = { beats: 12, beatType: 4 }; // 12.0 quarter beats
      const quarterNote = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
      const m = new Measure([[quarterNote]]);

      // Fill remaining 11.0 quarter beats with rests
      const filled = m.fillVoiceWithRests(0, 12.0, ts);
      const voice = filled.voices[0];

      // Measure total duration must equal expected target duration exactly (12.0)
      const totalDur = voice.reduce((sum, ns) => sum + ns.getDurationValue(), 0);
      expect(Math.abs(totalDur - 12.0)).toBeLessThan(0.001);

      // Verify each rest has matching duration value and duration enum
      voice.forEach((ns) => {
        const expectedVal = ns.getDurationValue();
        const actualVal = calculateDurationValue(ns.notes[0].duration, ns.notes[0].dotCount);
        expect(actualVal).toBeCloseTo(expectedVal, 4);
      });
    });

    it('should properly fill and simplify a 12/4 measure to a single whole rest when four 128th notes are deleted', () => {
      const ts = { beats: 12, beatType: 4 }; // 12.0 quarter beats
      const note128 = () =>
        new NoteSet([new Note(Duration.OneHundredTwentyEighth, Pitch.fromNoteName('C', 4))]);
      let m = new Measure([[note128(), note128(), note128(), note128()]]);

      // Delete all 4 notes back-to-front
      m = m.deleteNote(3, 0, undefined, ts);
      m = m.deleteNote(2, 0, undefined, ts);
      m = m.deleteNote(1, 0, undefined, ts);
      m = m.deleteNote(0, 0, undefined, ts);

      // Verify the measure is filled with rests matching 12.0 total duration
      expect(m.getTotalDuration(0, ts)).toBe(12.0);
      expect(m.voices[0].every((ns) => ns.isRest)).toBe(true);
    });

    it('should correctly decompose rests in a compound 15/8 meter (7.5 total duration)', () => {
      const ts = { beats: 15, beatType: 8 }; // 7.5 quarter beats
      const m = new Measure([[]]).fillVoiceWithRests(0, 7.5, ts).simplifyRests(0, ts);
      const voice = m.voices[0];

      // Expect 3 rests: Dotted Half (3.0), Dotted Half (3.0), Dotted Quarter (1.5)
      expect(m.getTotalDuration(0, ts)).toBe(7.5);
      expect(voice.length).toBe(3);

      expect(voice[0].getDurationValue()).toBe(3.0);
      expect(voice[0].notes[0].duration).toBe(Duration.Half);
      expect(voice[0].notes[0].dotCount).toBe(1);

      expect(voice[1].getDurationValue()).toBe(3.0);
      expect(voice[1].notes[0].duration).toBe(Duration.Half);
      expect(voice[1].notes[0].dotCount).toBe(1);

      expect(voice[2].getDurationValue()).toBe(1.5);
      expect(voice[2].notes[0].duration).toBe(Duration.Quarter);
      expect(voice[2].notes[0].dotCount).toBe(1);
    });
  });
});

/**
 * A bar barred by phrase rather than by beat. Chant, a cadenza and most music written after
 * 1950 are written this way: the barline is a breath, and what sits between two of them is not
 * measured against anything.
 */
describe('an unmetered bar', () => {
  const ts = { beats: 4, beatType: 4 };
  const eighths = (n: number) =>
    new Measure([
      Array.from({ length: n }, () => new NoteSet([new Note(Duration.Eighth, new Pitch(60))])),
    ]);

  it('is never over- or under-full, whatever it holds', () => {
    const score = new Score('t', '', { fifths: 0 }, [
      new Part('P', [new Staff(Clef.Treble, [eighths(7).withUnmetered(true)])]),
    ]).withMeasureMetadata(0, { timeSignature: ts });

    expect(score.isMeasureValid(score.parts[0].staves[0].measures[0], 0)).toBe(true);
  });

  /** The same bar under the meter is short by an eighth, which is what makes the case real. */
  it('would be invalid under the meter', () => {
    const score = new Score('t', '', { fifths: 0 }, [
      new Part('P', [new Staff(Clef.Treble, [eighths(7)])]),
    ]).withMeasureMetadata(0, { timeSignature: ts });

    expect(score.isMeasureValid(score.parts[0].staves[0].measures[0], 0)).toBe(false);
  });

  it('is not padded out to a length it never had', () => {
    const bar = eighths(7).withUnmetered(true);
    expect(bar.simplifyRests(0, ts).voices[0]).toHaveLength(7);
  });

  it('survives the JSON round trip', () => {
    const bar = eighths(3).withUnmetered(true);
    expect(Measure.fromJSON(bar.toJSON()).unmetered).toBe(true);
    expect(Measure.fromJSON(eighths(3).toJSON()).unmetered).toBeUndefined();
  });
});
