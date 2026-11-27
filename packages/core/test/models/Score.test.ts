import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure';
import { Note } from '../../src/models/Note';
import { NoteSet } from '../../src/models/NoteSet';
import { Part } from '../../src/models/Part';
import { Pitch } from '../../src/models/Pitch';
import { Score } from '../../src/models/Score';
import { Staff } from '../../src/models/Staff';
import { Clef, Duration, Genre, StaffGroupSymbol } from '../../src/models/types';

describe('Score', () => {
  it('should create an empty score', () => {
    const score = Score.empty();
    expect(score.title).toBe('');
    expect(score.parts).toEqual([]);
    expect(score.timeSignature).toEqual({ beats: 4, beatType: 4 });
  });

  it('should add and remove parts', () => {
    let score = Score.empty();
    const part = new Part('Piano', [new Staff(Clef.Treble, [new Measure([])])]);

    score = score.addPart(part);
    expect(score.parts.length).toBe(1);
    expect(score.parts[0].name).toBe('Piano');

    score = score.removePart(0);
    expect(score.parts.length).toBe(0);
  });

  it('cleans up staffGroups when parts are removed', () => {
    const part1 = new Part('Violin 1', [new Staff(Clef.Treble, [new Measure([])])]);
    const part2 = new Part('Violin 2', [new Staff(Clef.Treble, [new Measure([])])]);
    const part3 = new Part('Viola', [new Staff(Clef.Alto, [new Measure([])])]);

    let score = new Score('Trio', 'Composer', { fifths: 0 }, [part1, part2, part3]);
    score = score.withStaffGroups([
      {
        id: 'g-all',
        symbol: StaffGroupSymbol.Bracket,
        partIds: [part1.id, part2.id, part3.id],
      },
      {
        id: 'g-violins',
        symbol: StaffGroupSymbol.Brace,
        partIds: [part1.id, part2.id],
      },
    ]);

    // Remove Violin 2 (index 1)
    const afterRemovingV2 = score.removePart(1);
    expect(afterRemovingV2.parts.map((p) => p.name)).toEqual(['Violin 1', 'Viola']);

    // g-all should have part2 removed, leaving part1 and part3
    const gAll = afterRemovingV2.staffGroups.find((g) => g.id === 'g-all');
    expect(gAll).toBeDefined();
    expect(gAll?.partIds).toEqual([part1.id, part3.id]);

    // g-violins had only [part1, part2], so after removing part2 it falls below 2 parts and is dropped
    const gViolins = afterRemovingV2.staffGroups.find((g) => g.id === 'g-violins');
    expect(gViolins).toBeUndefined();
  });

  it('should transpose the score correctly', () => {
    // Setup a score with a C4 note
    const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
    const measure = new Measure([[new NoteSet([c4])]]);
    const staff = new Staff(Clef.Treble, [measure]);
    const part = new Part('Test', [staff]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    // Transpose up a major second (2 semitones) -> D4
    const transposed = score.transpose(2);

    // Check key signature change (C major -> D major, 0 sharps -> 2 sharps)
    expect(transposed.keySignature.fifths).toBe(2);

    // Check note pitch using note name (D) and octave (4)
    const newNote = transposed.parts[0].staves[0].measures[0].notes[0].notes[0];
    expect(newNote.pitch?.getNoteName()).toBe('D');
    expect(newNote.pitch?.octave).toBe(4);
  });

  it('transposes chord symbols with the notes, spelled for the new key', () => {
    // Silent Night's opening in B-flat (two flats), moved down three semitones to G.
    const chordNote = (chord: string) =>
      new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('B', 4))]).withChord(chord);
    const rest = new NoteSet([new Note(Duration.Quarter, undefined, true)]).withChord('Eb');
    const measure = new Measure([[chordNote('Bb'), chordNote('F7'), rest]]);
    const score = new Score('Test', 'Composer', { fifths: -2 }, [
      new Part('Voice', [new Staff(Clef.Treble, [measure])]),
    ]);

    const transposed = score.transpose(-3);

    expect(transposed.keySignature.fifths).toBe(1);
    const voice = transposed.parts[0].staves[0].measures[0].voices[0];
    expect(voice.map((ns) => ns.chord)).toEqual(['G', 'D7', 'C']);
  });

  it('should handle playback sequence with repeats', () => {
    // Measure structure: 0 (start repeat), 1 (end repeat), 2
    // Expected sequence: 0, 1, 0, 1, 2

    const m0 = new Measure([]);
    const m1 = new Measure([]);
    const m2 = new Measure([]);

    const staff = new Staff(Clef.Treble, [m0, m1, m2]);
    const part = new Part('Test', [staff]);
    let score = new Score('Test', '', { fifths: 0 }, [part]);

    score = score.withMeasureMetadata(0, { repeats: [{ type: 'start' }] });
    score = score.withMeasureMetadata(1, { repeats: [{ type: 'end', times: 2 }] });

    const sequence = score.getPlaybackSequence();
    // 0 -> 1 (repeat back to 0) -> 0 -> 1 (finish) -> 2
    // If logic is correct: [0, 1, 0, 1, 2]
    expect(sequence).toEqual([0, 1, 0, 1, 2]);
  });

  it('should preserve manual beaming when editing notes in free style mode', () => {
    const first = new NoteSet([new Note(Duration.Eighth, Pitch.fromNoteName('C', 4))]);
    const second = new NoteSet([new Note(Duration.Eighth, Pitch.fromNoteName('D', 4))]);
    const measure = new Measure([[first.withBeamGroup(101), second.withBeamGroup(202)]]);
    const staff = new Staff(Clef.Treble, [measure]);
    const part = new Part('Test', [staff]);
    const score = new Score(
      'Free Style',
      '',
      { fifths: 0 },
      [part],
      120,
      Duration.Quarter,
      '',
      '',
      false,
      '',
      Genre.Unknown,
      '',
      0,
      { isFreeStyle: true },
    );

    const updated = score.replaceNote(
      0,
      0,
      0,
      0,
      first.withBeamGroup(101).withPitch(Pitch.fromNoteName('E', 4)),
    );
    const updatedVoice = updated.parts[0].staves[0].measures[0].voices[0];

    expect(updatedVoice[0].beamGroup).toBe(101);
    expect(updatedVoice[1].beamGroup).toBe(202);
  });

  it('should handle playback sequence with repeats and voltas', () => {
    // Layout: | M0 |: M1 | (1) M2 :| (2) M3 |
    const m0 = new Measure([]);
    const m1 = new Measure([]);
    const m2 = new Measure([]);
    const m3 = new Measure([]);

    const staff = new Staff(Clef.Treble, [m0, m1, m2, m3]);
    const part = new Part('Test', [staff]);
    let score = new Score('Volta Test', '', { fifths: 0 }, [part]);

    score = score.withMeasureMetadata(1, { repeats: [{ type: 'start' }] });
    score = score.withMeasureMetadata(2, {
      repeats: [{ type: 'end', times: 2 }],
      volta: { type: 'start', numbers: [1] },
    });
    score = score.withMeasureMetadata(3, {
      volta: { type: 'start', numbers: [2] },
    });

    const sequence = score.getPlaybackSequence();
    // Pass 1: M0, M1, M2. Jump to 1.
    // Pass 2: M1, M3.
    expect(sequence).toEqual([0, 1, 2, 1, 3]);
  });
  it('plays a multi-bar repeat ending through the bars that carry no marker', () => {
    // |: M0 M1 |(1) M2 M3 :|(2) M4 M5 |
    //
    // Only the first and last bar of each ending carries a `volta`, which is how MusicXML
    // writes them: the bars between must still be read as part of the ending they fall in.
    const measures = Array.from({ length: 6 }, () => new Measure([]));
    const staff = new Staff(Clef.Treble, measures);
    let score = new Score('Long endings', '', { fifths: 0 }, [new Part('Test', [staff])]);

    score = score
      .withMeasureMetadata(0, { repeats: [{ type: 'start' }] })
      .withMeasureMetadata(2, { volta: { type: 'start', numbers: [1] } })
      .withMeasureMetadata(3, {
        volta: { type: 'stop', numbers: [1] },
        repeats: [{ type: 'end', times: 2 }],
      })
      .withMeasureMetadata(4, { volta: { type: 'start', numbers: [2] } });

    // Pass 1 takes the first ending whole; pass 2 skips both its bars and takes the second.
    expect(score.getPlaybackSequence()).toEqual([0, 1, 2, 3, 0, 1, 4, 5]);
  });

  it('plays a one-bar ending written as a single `both` marker', () => {
    // What the MusicXML importer now produces when `<ending>` start and stop share a measure.
    const measures = Array.from({ length: 4 }, () => new Measure([]));
    const staff = new Staff(Clef.Treble, measures);
    let score = new Score('One-bar endings', '', { fifths: 0 }, [new Part('Test', [staff])]);

    score = score
      .withMeasureMetadata(0, { repeats: [{ type: 'start' }] })
      .withMeasureMetadata(1, {
        volta: { type: 'both', numbers: [1] },
        repeats: [{ type: 'end', times: 2 }],
      })
      .withMeasureMetadata(2, { volta: { type: 'both', numbers: [2] } });

    expect(score.getPlaybackSequence()).toEqual([0, 1, 0, 2, 3]);
  });

  it('should preserve measureMetadata during JSON serialization', () => {
    const m0 = new Measure([]);
    const m1 = new Measure([]);
    const staff = new Staff(Clef.Treble, [m0, m1]);
    const part = new Part('Test', [staff]);
    let score = new Score('Serialization Test', '', { fifths: 0 }, [part]);

    // Add repeats and voltas to measure metadata
    score = score.withMeasureMetadata(0, { repeats: [{ type: 'start' }] });
    score = score.withMeasureMetadata(1, {
      repeats: [{ type: 'end', times: 2 }],
      volta: { type: 'start', numbers: [1] },
    });

    // Serialize to JSON and parse back
    const serialized = JSON.stringify(score.toJSON());
    const deserialized = Score.fromJSON(JSON.parse(serialized));

    expect(deserialized.measureMetadata[0]).toBeDefined();
    expect(deserialized.measureMetadata[0].repeats).toEqual([{ type: 'start' }]);
    expect(deserialized.measureMetadata[1]).toBeDefined();
    expect(deserialized.measureMetadata[1].volta).toEqual({ type: 'start', numbers: [1] });
  });

  it('should format rests correctly when replacing a note with a quarter note in 12/8', () => {
    const ts = { beats: 12, beatType: 8 };
    const empty128Measure = new Measure([[]]).fillVoiceWithRests(0, 6.0, ts);
    const staff = new Staff(Clef.Treble, [empty128Measure]);
    const part = new Part('Test', [staff]);
    let score = new Score('12/8 Test', '', { fifths: 0 }, [part]).setInitialTimeSignature({
      beats: 12,
      beatType: 8,
    });

    const quarterNote = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
    score = score.replaceNote(0, 0, 0, 0, quarterNote);

    const voice = score.parts[0].staves[0].measures[0].voices[0];
    expect(voice.length).toBe(4);

    // 1. Quarter Note (1.0)
    expect(voice[0].getDurationValue()).toBe(1.0);
    expect(voice[0].isRest).toBe(false);

    // 2. Eighth Rest (0.5) to complete Beat 1
    expect(voice[1].getDurationValue()).toBe(0.5);
    expect(voice[1].isRest).toBe(true);
    expect(voice[1].notes[0].duration).toBe(Duration.Eighth);

    // 3. Dotted Quarter Rest (1.5) for Beat 2
    expect(voice[2].getDurationValue()).toBe(1.5);
    expect(voice[2].isRest).toBe(true);
    expect(voice[2].notes[0].duration).toBe(Duration.Quarter);
    expect(voice[2].notes[0].dotCount).toBe(1);

    // 4. Dotted Half Rest (3.0) for Beats 3 & 4
    expect(voice[3].getDurationValue()).toBe(3.0);
    expect(voice[3].isRest).toBe(true);
    expect(voice[3].notes[0].duration).toBe(Duration.Half);
    expect(voice[3].notes[0].dotCount).toBe(1);
  });

  it('should propagate 12/8 time signature to newly added measures at the end of the score', () => {
    let score = Score.empty().addPart(
      new Part('Piano', [new Staff(Clef.Treble, [new Measure([])])]),
    );
    // Set time signature at measure 0 to 12/8
    score = score.updateMeasureSignatures(0, { timeSignature: { beats: 12, beatType: 8 } });

    expect(score.getTimeSignatureAt(0)).toEqual({ beats: 12, beatType: 8 });

    // Add new measures at the end
    score = score.addMeasureAtTheEnd();
    expect(score.getTimeSignatureAt(1)).toEqual({ beats: 12, beatType: 8 });

    score = score.addMeasureAtTheEnd();
    expect(score.getTimeSignatureAt(2)).toEqual({ beats: 12, beatType: 8 });

    // Verify measures[1] and measures[2] have 6.0 duration (12 eighths)
    const m1 = score.parts[0].staves[0].measures[1];
    const m2 = score.parts[0].staves[0].measures[2];
    expect(m1.getTotalDuration(0, score.getTimeSignatureAt(1))).toBe(6.0);
    expect(m2.getTotalDuration(0, score.getTimeSignatureAt(2))).toBe(6.0);
  });

  it('should change time signature across all staves in a multi-staff score', () => {
    const staff1 = new Staff(Clef.Treble, [new Measure([])]);
    const staff2 = new Staff(Clef.Bass, [new Measure([])]);
    const part = new Part('Piano Grand Staff', [staff1, staff2]);
    let score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    // Update time signature to 12/8
    score = score.withTimeSignature({ beats: 12, beatType: 8 });

    expect(score.timeSignature).toEqual({ beats: 12, beatType: 8 });
    expect(score.getTimeSignatureAt(0)).toEqual({ beats: 12, beatType: 8 });

    const mStaff1 = score.parts[0].staves[0].measures[0];
    const mStaff2 = score.parts[0].staves[1].measures[0];

    // Both staves in measure 0 should have 6.0 duration
    expect(mStaff1.getTotalDuration(0, score.getTimeSignatureAt(0))).toBe(6.0);
    expect(mStaff2.getTotalDuration(0, score.getTimeSignatureAt(0))).toBe(6.0);
  });

  it('should clear all notes/rests and reset measure to default rests when resetMeasure is called', () => {
    const note1 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
    const note2 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('E', 4))]);
    const m = new Measure([[note1, note2]]);
    const staff = new Staff(Clef.Treble, [m]);
    const part = new Part('Melody', [staff]);
    let score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    score = score.resetMeasure(0, 0, 0);

    const resetMsr = score.parts[0].staves[0].measures[0];
    expect(resetMsr.voices.length).toBe(1);
    expect(resetMsr.voices[0].length).toBe(1);
    expect(resetMsr.voices[0][0].notes[0].isRest).toBe(true);
    expect(resetMsr.voices[0][0].notes[0].duration).toBe(Duration.Whole);
  });

  it('should create a new measure with 6.0 duration when adding a measure at the end of a 12/8 score', () => {
    const part = new Part('Melody', [new Staff(Clef.Treble, [new Measure([])])]);
    let score = new Score('12/8 Test', 'Composer', { fifths: 0 }, [part]).setInitialTimeSignature({
      beats: 12,
      beatType: 8,
    });

    score = score.addMeasureAtTheEnd();

    expect(score.getMeasureCount()).toBe(2);
    const m1 = score.parts[0].staves[0].measures[1];
    const ts = score.getTimeSignatureAt(1);
    expect(ts).toEqual({ beats: 12, beatType: 8 });
    expect(m1.getTotalDuration(0, ts)).toBe(6.0);
    expect(m1.voices[0].every((ns) => ns.isRest)).toBe(true);
  });

  it('should retain 1 cleared measure when deleting all measures in a score', () => {
    const part = new Part('Melody', [
      new Staff(Clef.Treble, [new Measure([]), new Measure([]), new Measure([])]),
    ]);
    let score = new Score('Delete All Test', 'Composer', { fifths: 0 }, [part]);
    expect(score.getMeasureCount()).toBe(3);

    score = score.deleteMeasures(0, 2);

    expect(score.getMeasureCount()).toBe(1);
    const m0 = score.parts[0].staves[0].measures[0];
    expect(m0.voices[0].every((ns) => ns.isRest)).toBe(true);
  });

  it('should support arranger, date and cover page metadata and serialization', () => {
    const part = new Part('Melody', [new Staff(Clef.Treble, [new Measure([])])]);
    let score = new Score('Cover Test', 'Composer', { fifths: 0 }, [part]);

    expect(score.arranger).toBe('');
    expect(score.date).toBe('');
    expect(score.hasCoverPage).toBe(false);

    score = score.withArranger('Test Arranger').withDate('2026').withHasCoverPage(true);

    expect(score.arranger).toBe('Test Arranger');
    expect(score.date).toBe('2026');
    expect(score.hasCoverPage).toBe(true);

    const json = score.toJSON();
    expect(json.arranger).toBe('Test Arranger');
    expect(json.date).toBe('2026');
    expect(json.hasCoverPage).toBe(true);

    const deserialized = Score.fromJSON(json);
    expect(deserialized.arranger).toBe('Test Arranger');
    expect(deserialized.date).toBe('2026');
    expect(deserialized.hasCoverPage).toBe(true);
  });

  it('should handle playback sequence with Segno and D.S. al Coda', () => {
    // Measures 0: Intro, 1: Segno, 2: To Coda, 3: D.S. al Coda, 4: Coda section, 5: End
    const measures = [
      new Measure([]),
      new Measure([]),
      new Measure([]),
      new Measure([]),
      new Measure([]),
      new Measure([]),
    ];
    const staff = new Staff(Clef.Treble, measures);
    const part = new Part('Test', [staff]);
    let score = new Score('DS al Coda Test', '', { fifths: 0 }, [part]);

    score = score.withMeasureMetadata(1, { roadmapDirections: ['𝄋 Segno'] });
    score = score.withMeasureMetadata(2, { roadmapDirections: ['To Coda'] });
    score = score.withMeasureMetadata(3, { roadmapDirections: ['D.S. al Coda'] });
    score = score.withMeasureMetadata(4, { roadmapDirections: ['𝄌 Coda'] });

    const sequence = score.getPlaybackSequence();
    // Pass 1: 0, 1, 2, 3 -> D.S. jumps to Segno (1)
    // Pass 2: 1, 2 -> To Coda jumps to Coda (4)
    // Pass 3: 4, 5
    expect(sequence).toEqual([0, 1, 2, 3, 1, 2, 4, 5]);
  });

  it('should handle playback sequence with Segno and D.S. al Fine', () => {
    // Measures 0: Intro, 1: Segno, 2: Fine, 3: D.S. al Fine, 4: Extra
    const measures = [
      new Measure([]),
      new Measure([]),
      new Measure([]),
      new Measure([]),
      new Measure([]),
    ];
    const staff = new Staff(Clef.Treble, measures);
    const part = new Part('Test', [staff]);
    let score = new Score('DS al Fine Test', '', { fifths: 0 }, [part]);

    score = score.withMeasureMetadata(1, { roadmapDirections: ['𝄋 Segno'] });
    score = score.withMeasureMetadata(2, { roadmapDirections: ['Fine'] });
    score = score.withMeasureMetadata(3, { roadmapDirections: ['D.S. al Fine'] });

    const sequence = score.getPlaybackSequence();
    // Pass 1: 0, 1, 2, 3 -> D.S. jumps to Segno (1)
    // Pass 2: 1, 2 (Fine stops playback)
    expect(sequence).toEqual([0, 1, 2, 3, 1, 2]);
  });

  it('should handle playback sequence with double Coda symbols and Segno', () => {
    // Measures 0: Intro, 1: Segno, 2: 1st Coda (jump point), 3: D.S., 4: 2nd Coda (coda section)
    const measures = [
      new Measure([]),
      new Measure([]),
      new Measure([]),
      new Measure([]),
      new Measure([]),
    ];
    const staff = new Staff(Clef.Treble, measures);
    const part = new Part('Test', [staff]);
    let score = new Score('Double Coda Test', '', { fifths: 0 }, [part]);

    score = score.withMeasureMetadata(1, { roadmapDirections: ['𝄋 Segno'] });
    score = score.withMeasureMetadata(2, { roadmapDirections: ['𝄌 Coda'] });
    score = score.withMeasureMetadata(3, { roadmapDirections: ['D.S.'] });
    score = score.withMeasureMetadata(4, { roadmapDirections: ['𝄌 Coda'] });

    const sequence = score.getPlaybackSequence();
    // Pass 1: 0, 1, 2, 3 -> D.S. jumps to Segno (1)
    // Pass 2: 1, 2 -> 1st Coda jumps to 2nd Coda (4)
    // Pass 3: 4
    expect(sequence).toEqual([0, 1, 2, 3, 1, 2, 4]);
  });

  describe('isMeasureValid and isValid', () => {
    it('should correctly identify valid and invalid measures based on time signature and pickup', () => {
      const ts44: TimeSignature = { beats: 4, beatType: 4 };
      // 4 quarter notes = 4.0 beats (valid)
      const validMeasure = new Measure([
        [
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
        ],
      ]);
      // 3 quarter notes in 4/4 = 3.0 beats (invalid unless pickup)
      const incompleteMeasure = new Measure([
        [
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
        ],
      ]);
      // 5 quarter notes in 4/4 = 5.0 beats (invalid even if pickup)
      const overflowMeasure = new Measure([
        [
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
        ],
      ]);

      const staff = new Staff(Clef.Treble, [validMeasure, incompleteMeasure, overflowMeasure]);
      const part = new Part('Flute', [staff]);
      const score = new Score('Validation Test', '', { fifths: 0 }, [part]).setInitialTimeSignature(
        ts44,
      );

      // Measure 0 is valid
      expect(score.isMeasureValid(validMeasure, 0)).toBe(true);

      // Measure 1 is incomplete (not valid)
      expect(score.isMeasureValid(incompleteMeasure, 1)).toBe(false);

      // Score is not valid because measure 1 and 2 are invalid
      expect(score.isValid()).toBe(false);

      // If measure 1 is marked as pickup, its 3.0 <= 4.0 beats makes it valid
      const scoreWithPickup = score.withMeasureMetadata(1, { isPickup: true });
      expect(scoreWithPickup.isMeasureValid(incompleteMeasure, 1)).toBe(true);

      // Measure 2 (overflow 5.0 > 4.0 beats) is still invalid even if pickup
      expect(scoreWithPickup.isMeasureValid(overflowMeasure, 2)).toBe(false);
    });

    it('should report isValid = true when all measures across non-mirror staves are valid', () => {
      const ts34: TimeSignature = { beats: 3, beatType: 4 };
      const measure3Beats = new Measure([
        [
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
          new NoteSet([new Note(Duration.Quarter)]),
        ],
      ]);

      const staff = new Staff(Clef.Treble, [measure3Beats, measure3Beats]);
      const part = new Part('Violin', [staff]);
      const score = new Score('Valid 3/4 Score', '', { fifths: 0 }, [part]).setInitialTimeSignature(
        ts34,
      );

      expect(score.isValid()).toBe(true);
    });
  });

  describe('showOriginalPdf', () => {
    it('should support withShowOriginalPdf and serialize/deserialize correctly', () => {
      const score = Score.empty();
      expect(score.showOriginalPdf).toBeUndefined();
      expect(score.toJSON().showOriginalPdf).toBeUndefined();

      const hiddenScore = score.withShowOriginalPdf(false);
      expect(hiddenScore.showOriginalPdf).toBe(false);
      const json = hiddenScore.toJSON();
      expect(json.showOriginalPdf).toBe(false);

      const restored = Score.fromJSON(json);
      expect(restored.showOriginalPdf).toBe(false);

      const visibleScore = hiddenScore.withShowOriginalPdf(true);
      expect(visibleScore.showOriginalPdf).toBe(true);
      expect(visibleScore.toJSON().showOriginalPdf).toBe(true);
      expect(Score.fromJSON(visibleScore.toJSON()).showOriginalPdf).toBe(true);
    });
  });

  describe('reorderMovements', () => {
    it('should reorder movements, staves, measures and metadata cleanly', () => {
      // 4 measures: m0, m1 in Movement I; m2, m3 in Movement II
      const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
      const g4 = new Note(Duration.Quarter, Pitch.fromNoteName('G', 4));

      const m0 = new Measure([[new NoteSet([c4])]]);
      const m1 = new Measure([[new NoteSet([c4])]]);
      const m2 = new Measure([[new NoteSet([g4])]]);
      const m3 = new Measure([[new NoteSet([g4])]]);

      const staff = new Staff(Clef.Treble, [m0, m1, m2, m3]);
      const part = new Part('Flute', [staff]);

      let score = new Score('Multi-mvt', 'Composer', { fifths: 0 }, [part]);
      score = score.withMeasureMetadata(0, {
        movementNumber: 'I',
        movementTitle: 'Allegro',
      });
      score = score.withMeasureMetadata(1, {
        pageBreak: true,
        systemBreak: true,
      });
      score = score.withMeasureMetadata(2, {
        movementNumber: 'II',
        movementTitle: 'Adagio',
      });

      const initialMovements = score.getMovements();
      expect(initialMovements.length).toBe(2);
      expect(initialMovements[0].movementTitle).toBe('Allegro');
      expect(initialMovements[1].movementTitle).toBe('Adagio');

      // Reorder: Move Movement II (index 1) to index 0
      const reordered = score.reorderMovements(1, 0);
      const newMovements = reordered.getMovements();

      expect(newMovements.length).toBe(2);
      // New first movement is now Adagio with number I
      expect(newMovements[0].movementTitle).toBe('Adagio');
      expect(newMovements[0].movementNumber).toBe('I');
      expect(newMovements[0].startMeasureIndex).toBe(0);
      expect(newMovements[0].endMeasureIndex).toBe(1);

      // New second movement is now Allegro with number II
      expect(newMovements[1].movementTitle).toBe('Allegro');
      expect(newMovements[1].movementNumber).toBe('II');
      expect(newMovements[1].startMeasureIndex).toBe(2);
      expect(newMovements[1].endMeasureIndex).toBe(3);

      // Verify the notes were moved: measures 0 & 1 have G4 notes, measures 2 & 3 have C4 notes
      const fluteStaff = reordered.parts[0].staves[0];
      expect(fluteStaff.measures[0].notes[0].notes[0].pitch?.getNoteName()).toBe('G');
      expect(fluteStaff.measures[1].notes[0].notes[0].pitch?.getNoteName()).toBe('G');
      expect(fluteStaff.measures[2].notes[0].notes[0].pitch?.getNoteName()).toBe('C');
      expect(fluteStaff.measures[3].notes[0].notes[0].pitch?.getNoteName()).toBe('C');

      // Verify page break on measure 1 (between movements) and not on measure 3
      expect(reordered.measureMetadata[1]?.pageBreak).toBe(true);
      expect(reordered.measureMetadata[3]?.pageBreak).toBe(false);

      // Verify hiddenMovementIndices remap when reordering
      const scoreWithHidden = score.withLayoutConfig({
        ...score.layoutConfig,
        hiddenMovementIndices: [1], // Movement II is hidden
      });
      const reorderedHidden = scoreWithHidden.reorderMovements(1, 0);
      expect(reorderedHidden.layoutConfig?.hiddenMovementIndices).toEqual([0]);
    });

    it('adds a measure to the end of a movement and transfers the page break', () => {
      const bar = () => new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(60))])]]);
      const flute = new Part('Flute', [new Staff(Clef.Treble, [bar(), bar(), bar(), bar()])]);
      let score = new Score('Sonata', 'Composer', { fifths: 0 }, [flute]);
      score = score
        .withMeasureMetadata(0, { movementNumber: 'I', movementTitle: 'Allegro' })
        .withMeasureMetadata(1, { pageBreak: true, systemBreak: true })
        .withMeasureMetadata(2, { movementNumber: 'II', movementTitle: 'Adagio' });

      // Add measure to Movement I (index 0)
      const res = score.addMeasureToEndOfMovement(0);
      expect(res.newMeasureIndex).toBe(2);

      const movements = res.score.getMovements();
      expect(movements[0].startMeasureIndex).toBe(0);
      expect(movements[0].endMeasureIndex).toBe(2); // Expanded from 1 to 2
      expect(movements[1].startMeasureIndex).toBe(3); // Shifted from 2 to 3
      expect(movements[1].endMeasureIndex).toBe(4);

      // Verify page break moved to measure 2 and cleared from measure 1
      expect(res.score.measureMetadata[1]?.pageBreak).toBe(false);
      expect(res.score.measureMetadata[2]?.pageBreak).toBe(true);
      expect(res.score.measureMetadata[2]?.systemBreak).toBe(true);
    });
  });
});

describe('withTempo and a hidden opening tempo', () => {
  it('shows the tempo mark once a tempo is set', () => {
    const hidden = new Score('T', '', { fifths: 0 }, []).withLayoutConfig({ hideScoreTempo: true });
    const set = hidden.withTempo(72, Duration.Quarter);

    expect(hidden.layoutConfig.hideScoreTempo).toBe(true);
    expect(set.layoutConfig.hideScoreTempo).toBeUndefined();
    expect(set.bpm).toBe(72);
  });
});

describe('isConcertPitch in Score model', () => {
  it('preserves isConcertPitch through toJSON and fromJSON', () => {
    const score = new Score('T', '', { fifths: 0 }, []).withIsConcertPitch(true);
    expect(score.isConcertPitch).toBe(true);

    const json = score.toJSON();
    expect(json.isConcertPitch).toBe(true);

    const restored = Score.fromJSON(json);
    expect(restored.isConcertPitch).toBe(true);

    const toggled = restored.withIsConcertPitch(false);
    expect(toggled.isConcertPitch).toBe(false);
    expect(toggled.toJSON().isConcertPitch).toBe(false);
  });
});
