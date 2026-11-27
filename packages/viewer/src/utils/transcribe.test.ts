import { describe, expect, it } from 'vitest';

import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration } from '../../models/types';
import { applyTranscriptionToScore, getBeatTiming, getTranscribeStaffOptions } from './transcribe';

describe('transcribe utils', () => {
  it('should apply a transcription into the selected staff', () => {
    const staff = new Staff(Clef.Treble, [
      new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]),
      new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]),
    ]);
    const part = new Part('Piano', [staff]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    const updated = applyTranscriptionToScore(
      score,
      { partIndex: 0, staffIndex: 0 },
      [
        { midi: 60, velocity: 100, startMs: 0, endMs: 500 },
        { midi: 64, velocity: 100, startMs: 0, endMs: 500 },
        { midi: 67, velocity: 100, startMs: 500, endMs: 1000 },
      ],
      100,
    );

    const notes = updated.parts[0].staves[0].measures[0].voices[0];
    expect(notes.length).toBeGreaterThan(0);
    expect(
      notes[0].notes.map((note) => note.pitch?.midiNumber).sort((a, b) => (a ?? 0) - (b ?? 0)),
    ).toEqual([60, 64]);
    expect(getTranscribeStaffOptions(score)).toHaveLength(1);
  });

  it('should ignore very short accidental notes when transcribing', () => {
    const staff = new Staff(Clef.Treble, [
      new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]),
    ]);
    const part = new Part('Piano', [staff]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    const updated = applyTranscriptionToScore(
      score,
      { partIndex: 0, staffIndex: 0 },
      [
        { midi: 60, velocity: 100, startMs: 0, endMs: 500 },
        { midi: 62, velocity: 80, startMs: 520, endMs: 540 },
      ],
      100,
    );

    const notes = updated.parts[0].staves[0].measures[0].voices[0];
    expect(
      notes.some((noteSet) => noteSet.notes.some((note) => note.pitch?.midiNumber === 62)),
    ).toBe(false);
  });

  it('should keep each measure time signature as it already exists', () => {
    const firstMeasure = new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], {
      fifths: 0,
    });
    const secondMeasure = new Measure(
      [[new NoteSet([new Note(Duration.Whole, undefined, true)])]],
      { fifths: 0 },
    );
    const staff = new Staff(Clef.Treble, [firstMeasure, secondMeasure]);
    const part = new Part('Piano', [staff]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    const updated = applyTranscriptionToScore(
      score,
      { partIndex: 0, staffIndex: 0 },
      [
        { midi: 60, velocity: 100, startMs: 0, endMs: 500 },
        { midi: 64, velocity: 100, startMs: 0, endMs: 500 },
      ],
      100,
    );

    expect(updated.parts[0].staves[0].measures[0].keySignature).toMatchObject({
      fifths: 0,
    });
    expect(updated.parts[0].staves[0].measures[1].keySignature).toMatchObject({
      fifths: 0,
    });
  });

  it('should preserve measures before the selected transcription start measure', () => {
    const firstMeasure = new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], {
      fifths: 0,
    });
    const secondMeasure = new Measure(
      [[new NoteSet([new Note(Duration.Whole, undefined, true)])]],
      { fifths: 0 },
    );
    const thirdMeasure = new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], {
      fifths: 0,
    });
    const staff = new Staff(Clef.Treble, [firstMeasure, secondMeasure, thirdMeasure]);
    const part = new Part('Piano', [staff]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    const updated = applyTranscriptionToScore(
      score,
      { partIndex: 0, staffIndex: 0 },
      [
        { midi: 60, velocity: 100, startMs: 0, endMs: 500 },
        { midi: 64, velocity: 100, startMs: 0, endMs: 500 },
      ],
      100,
      1,
    );

    expect(updated.parts[0].staves[0].measures[0].keySignature).toMatchObject({
      fifths: 0,
    });
    expect(updated.parts[0].staves[0].measures[0].voices[0][0].isRest).toBe(true);
    expect(updated.parts[0].staves[0].measures[1].voices[0][0].notes[0].pitch?.midiNumber).toBe(60);
    expect(updated.parts[0].staves[0].measures[2].keySignature).toMatchObject({
      fifths: 0,
    });
  });

  it('derives metronome beat timing from the time signature and tempo', () => {
    const staff = new Staff(Clef.Treble, [
      new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], { fifths: 0 }),
    ]);
    // Default 120 bpm → a quarter note is 500ms.
    const score = new Score('Test', 'Composer', { fifths: 0 }, [new Part('Voice', [staff])]);

    const common = getBeatTiming(score, 0, 100);
    expect(common.beatMs).toBeCloseTo(500);
    expect(common.beatsPerMeasure).toBe(4);
    expect(common.countInMs).toBeCloseTo(2000);

    // Playback speed scales the clock.
    expect(getBeatTiming(score, 0, 50).beatMs).toBeCloseTo(1000);
  });

  describe('writing a performance into measures', () => {
    const blank = (measures: number, fifths = 0) =>
      new Score('Test', 'Composer', { fifths }, [
        new Part('Piano', [
          new Staff(
            Clef.Treble,
            Array.from(
              { length: measures },
              () =>
                new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], {
                  fifths,
                }),
            ),
          ),
        ]),
      ]);
    // 120 bpm: a quarter note is 500ms.
    const note = (midi: number, startBeats: number, endBeats: number) => ({
      midi,
      velocity: 90,
      startMs: startBeats * 500,
      endMs: endBeats * 500,
    });
    const transcribe = (score: Score, notes: ReturnType<typeof note>[]) =>
      applyTranscriptionToScore(score, { partIndex: 0, staffIndex: 0 }, notes, 100);

    it('ties a note held over the barline, and only the first half', () => {
      const updated = transcribe(blank(2), [note(60, 0, 2.95), note(62, 3, 5.9), note(64, 6, 7.9)]);
      const [first, second] = updated.parts[0].staves[0].measures;
      const lastOfFirst = first.voices[0][first.voices[0].length - 1].notes[0];
      const firstOfSecond = second.voices[0][0].notes[0];

      expect(lastOfFirst.pitch?.midiNumber).toBe(62);
      expect(lastOfFirst.tie).toBe(true);
      expect(firstOfSecond.pitch?.midiNumber).toBe(62);
      expect(firstOfSecond.tie).toBeFalsy();
    });

    it('brackets a triplet beat from its first to its last note', () => {
      const updated = transcribe(blank(1), [
        note(60, 0, 0.9),
        note(62, 1, 1.3),
        note(64, 1 + 1 / 3, 1.63),
        note(65, 1 + 2 / 3, 1.97),
        note(67, 2, 3.9),
      ]);
      const voice = updated.parts[0].staves[0].measures[0].voices[0];

      expect(voice.map((set) => set.notes[0].tuplet?.type)).toEqual([
        undefined,
        'start',
        'middle',
        'stop',
        undefined,
      ]);
      expect(voice.reduce((sum, set) => sum + set.getDurationValue(), 0)).toBeCloseTo(4, 6);
    });

    it('writes quarter-note triplets as one bracket over two beats', () => {
      const updated = transcribe(blank(1), [
        note(60, 0, 0.6),
        note(62, 2 / 3, 1.27),
        note(64, 4 / 3, 1.93),
        note(65, 2, 3.9),
      ]);
      const voice = updated.parts[0].staves[0].measures[0].voices[0];

      expect(
        voice.map((set) => [
          set.notes[0].pitch?.midiNumber,
          set.notes[0].duration,
          set.notes[0].tuplet?.type,
          !!set.notes[0].tie,
        ]),
      ).toEqual([
        [60, Duration.Quarter, 'start', false],
        [62, Duration.Quarter, 'middle', false],
        [64, Duration.Quarter, 'stop', false],
        [65, Duration.Half, undefined, false],
      ]);
    });

    it('writes a note held under the melody as a second voice', () => {
      const updated = transcribe(blank(1), [
        note(48, 0, 3.9),
        note(64, 0, 0.9),
        note(65, 1, 1.9),
        note(67, 2, 2.9),
        note(64, 3, 3.9),
      ]);
      const voices = updated.parts[0].staves[0].measures[0].voices;

      expect(voices).toHaveLength(2);
      expect(voices[0].map((set) => set.notes[0].pitch?.midiNumber)).toEqual([64, 65, 67, 64]);
      expect(
        voices[1].map((set) => [set.notes[0].pitch?.midiNumber, set.notes[0].duration]),
      ).toEqual([[48, Duration.Whole]]);
    });

    it('spells black keys from the key signature', () => {
      const updated = transcribe(blank(1, -1), [note(70, 0, 3.9)]);
      const pitch = updated.parts[0].staves[0].measures[0].voices[0][0].notes[0].pitch;

      expect(pitch?.step).toBe(6); // B
      expect(pitch?.alter).toBe(-1);
    });
  });

  describe('never writes a measure that does not add up', () => {
    const blank = (bpm: number, timeSignature = { beats: 4, beatType: 4 }) =>
      new Score(
        'T',
        '',
        { fifths: 0 },
        [
          new Part('P', [
            new Staff(Clef.Treble, [
              new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], {
                fifths: 0,
              }),
            ]),
          ]),
        ],
        bpm,
      ).setInitialTimeSignature(timeSignature) as Score;
    const n = (midi: number, startMs: number, endMs: number) => ({
      midi,
      velocity: 80,
      startMs,
      endMs,
    });
    // A deterministic jumble: pitches, onsets and lengths all over the place.
    const jumble = Array.from({ length: 200 }, (_, i) => {
      const start = ((((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1) * 30000;
      const pitch = 40 + Math.floor(((((Math.sin(i * 78.233) * 1e4) % 1) + 1) % 1) * 40);
      return n(pitch, start, start + 20 + ((i * 37) % 900));
    });

    it.each([
      ['a single very long note', [n(60, 0, 20000)], 120, undefined],
      [
        'only notes before the downbeat',
        [n(60, -2000, -1500), n(62, -1400, -1300)],
        120,
        undefined,
      ],
      [
        'sixteenths at 200 bpm',
        Array.from({ length: 64 }, (_, i) => n(60 + (i % 7), i * 75, i * 75 + 60)),
        200,
        undefined,
      ],
      [
        'dense chords',
        Array.from({ length: 40 }, (_, i) =>
          n(48 + (i % 20), Math.floor(i / 4) * 500, Math.floor(i / 4) * 500 + 450),
        ),
        120,
        undefined,
      ],
      ['zero-length notes', [n(60, 0, 0), n(62, 500, 500), n(64, 1000, 1400)], 120, undefined],
      ['the same key overlapping itself', [n(60, 0, 1000), n(60, 200, 600)], 120, undefined],
      [
        'eighths in 5/8',
        Array.from({ length: 10 }, (_, i) => n(60 + (i % 5), i * 250, i * 250 + 220)),
        120,
        { beats: 5, beatType: 8 },
      ],
      ['a random jumble', jumble, 120, undefined],
    ])('%s', (_, notes, bpm, timeSignature) => {
      const score = blank(bpm, timeSignature);
      const updated = applyTranscriptionToScore(score, { partIndex: 0, staffIndex: 0 }, notes, 100);
      const length = (timeSignature?.beats ?? 4) * (4 / (timeSignature?.beatType ?? 4));

      for (const measure of updated.parts[0].staves[0].measures) {
        for (const voice of measure.voices) {
          const total = voice.reduce((sum, set) => sum + set.getDurationValue(), 0);
          expect(total).toBeCloseTo(length, 6);
        }
      }
    });
  });
});
