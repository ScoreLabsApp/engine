import {
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
  TimeSignature,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import {
  autocorrectScore,
  autocorrectWithReport,
  isScoreValid,
  playSelectedNote,
} from '../src/utils/scoreUtils';

describe('autocorrectScore Inherited Time Signatures', () => {
  it('should correctly autocorrect a 3/4 measure index 1 that is invalid by padding to 3 beats instead of 4', () => {
    // 1. Create a 3/4 time signature score
    const ts34: TimeSignature = { beats: 3, beatType: 4, symbol: 'normal' };

    // Measure 0
    const measure0 = new Measure([[new NoteSet([new Note(Duration.Quarter)])]]);

    // Measure 1 inherits 3/4. Let's make it invalid by only putting 1 quarter note (1 beat)
    const measure1 = new Measure([[new NoteSet([new Note(Duration.Quarter)])]]);

    const staff = new Staff(Clef.Treble, [measure0, measure1]);
    const part = new Part('Part 1', [staff]);
    const score = new Score('Test Score', 'Test Composer', { fifths: 0 }, [
      part,
    ]).setInitialTimeSignature(ts34);

    // 2. Perform autocorrect
    const correctedScore = autocorrectScore(score);

    // 3. Verify
    const correctedMeasure1 = correctedScore.parts[0].staves[0].measures[1];
    const voice1 = correctedMeasure1.voices[0];

    // Total duration should be exactly 3.0 beats
    const totalDuration = voice1.reduce((sum, ns) => sum + ns.getDurationValue(), 0);
    expect(totalDuration).toBeCloseTo(3.0, 3);

    // Should not be 4.0 beats
    expect(totalDuration).not.toBeCloseTo(4.0, 3);

    // First note should still be the quarter note
    expect(voice1[0].isRest).toBe(false);
    expect(voice1[0].duration).toBe(Duration.Quarter);

    // Rest of the measure should be padded with 2 quarter rests (or equivalent)
    const rests = voice1.slice(1);
    expect(rests.every((ns) => ns.isRest)).toBe(true);
    const restDuration = rests.reduce((sum, ns) => sum + ns.getDurationValue(), 0);
    expect(restDuration).toBeCloseTo(2.0, 3);
  });

  it('should not alter a valid 3/4 measure index 1 that inherits 3/4 and already has 3 beats', () => {
    const ts34: TimeSignature = { beats: 3, beatType: 4, symbol: 'normal' };

    // Measure 0
    const measure0 = new Measure([[new NoteSet([new Note(Duration.Quarter)])]]);

    // Measure 1 inherits 3/4 and has exactly 3 beats
    const note1 = new NoteSet([new Note(Duration.Quarter)]);
    const note2 = new NoteSet([new Note(Duration.Quarter)]);
    const note3 = new NoteSet([new Note(Duration.Quarter)]);
    const measure1 = new Measure([[note1, note2, note3]]);

    const staff = new Staff(Clef.Treble, [measure0, measure1]);
    const part = new Part('Part 1', [staff]);
    const score = new Score('Test Score', 'Test Composer', { fifths: 0 }, [
      part,
    ]).setInitialTimeSignature(ts34);

    // Verify initial duration is 3.0
    const initialDuration = measure1.voices[0].reduce((sum, ns) => sum + ns.getDurationValue(), 0);
    expect(initialDuration).toBeCloseTo(3.0, 3);

    // Autocorrect
    const correctedScore = autocorrectScore(score);
    const correctedMeasure1 = correctedScore.parts[0].staves[0].measures[1];

    // Verify that the measure was not altered because it is mathematically valid under 3/4
    const finalDuration = correctedMeasure1.voices[0].reduce(
      (sum, ns) => sum + ns.getDurationValue(),
      0,
    );
    expect(finalDuration).toBeCloseTo(3.0, 3);
    expect(correctedMeasure1.voices[0]).toHaveLength(3);
  });

  it('should report isScoreValid = false when score has invalid measures and true after autocorrect', () => {
    const ts44: TimeSignature = { beats: 4, beatType: 4, symbol: 'normal' };
    const invalidMeasure = new Measure([[new NoteSet([new Note(Duration.Quarter)])]]);
    const staff = new Staff(Clef.Treble, [invalidMeasure]);
    const part = new Part('Part 1', [staff]);
    const score = new Score('Invalid Score', '', { fifths: 0 }, [part]).setInitialTimeSignature(
      ts44,
    );

    expect(isScoreValid(score)).toBe(false);

    const corrected = autocorrectScore(score);
    expect(isScoreValid(corrected)).toBe(true);
  });
});

describe('autocorrectWithReport', () => {
  const quarters = (n: number): NoteSet[] =>
    Array.from({ length: n }, () => new NoteSet([new Note(Duration.Quarter)]));
  const scoreOf = (...bars: NoteSet[][]): Score =>
    new Score('T', '', { fifths: 0 }, [
      new Part('P', [
        new Staff(
          Clef.Treble,
          bars.map((v) => new Measure([v])),
        ),
      ]),
    ]).setInitialTimeSignature({ beats: 4, beatType: 4 });

  it('corrects both short and overfull bars so the score is 100% valid', () => {
    const original = scoreOf(quarters(2), quarters(6), quarters(4));
    expect(isScoreValid(original)).toBe(false);

    const { score, filledBars, tooLongBars } = autocorrectWithReport(original);

    expect(filledBars).toBe(2);
    expect(tooLongBars).toBe(0);
    expect(isScoreValid(score)).toBe(true);

    const [short, long, full] = score.parts[0].staves[0].measures;
    expect(short.getTotalDuration(0)).toBeCloseTo(4, 3);
    expect(short.voices[0].filter((n) => !n.isRest)).toHaveLength(2);
    expect(long.getTotalDuration(0)).toBeCloseTo(4, 3);
    expect(full.getTotalDuration(0)).toBeCloseTo(4, 3);
    expect(full.voices[0]).toHaveLength(4);
  });

  it('changes nothing when all bars are already valid', () => {
    const valid = scoreOf(quarters(4), quarters(4));
    const { score, filledBars, tooLongBars } = autocorrectWithReport(valid);
    expect(score).toBe(valid);
    expect(filledBars).toBe(0);
    expect(tooLongBars).toBe(0);
    expect(isScoreValid(score)).toBe(true);
  });

  it('removes an extraneous rest when a bar has an extra rest', () => {
    const barWithExtraRest = [
      new NoteSet([new Note(Duration.Quarter)]),
      new NoteSet([new Note(Duration.Quarter)]),
      new NoteSet([new Note(Duration.Quarter)]),
      new NoteSet([new Note(Duration.Quarter)]),
      new NoteSet([new Note(Duration.Quarter, undefined, true)]),
    ];
    const score = scoreOf(barWithExtraRest);
    expect(isScoreValid(score)).toBe(false);

    const { score: corrected, filledBars, tooLongBars } = autocorrectWithReport(score);
    expect(filledBars).toBe(1);
    expect(tooLongBars).toBe(0);
    expect(isScoreValid(corrected)).toBe(true);

    const measure = corrected.parts[0].staves[0].measures[0];
    expect(measure.getTotalDuration(0)).toBeCloseTo(4, 3);
    // The extraneous rest should be removed, leaving the 4 quarter notes
    expect(measure.voices[0]).toHaveLength(4);
    expect(measure.voices[0].every((ns) => !ns.isRest)).toBe(true);
  });

  it('corrects a misread duration (half note instead of quarter note) using most plausible value', () => {
    const barWithMisreadHalf = [
      new NoteSet([new Note(Duration.Quarter)]),
      new NoteSet([new Note(Duration.Half)]),
      new NoteSet([new Note(Duration.Quarter)]),
      new NoteSet([new Note(Duration.Quarter)]),
    ];
    const score = scoreOf(barWithMisreadHalf);
    expect(isScoreValid(score)).toBe(false);

    const { score: corrected, filledBars, tooLongBars } = autocorrectWithReport(score);
    expect(filledBars).toBe(1);
    expect(tooLongBars).toBe(0);
    expect(isScoreValid(corrected)).toBe(true);

    const measure = corrected.parts[0].staves[0].measures[0];
    expect(measure.getTotalDuration(0)).toBeCloseTo(4, 3);
    expect(measure.voices[0]).toHaveLength(4);
    expect(measure.voices[0].every((ns) => ns.duration === Duration.Quarter)).toBe(true);
  });

  it('detects an unrecognized triplet of 3 notes to make measure valid', () => {
    // 3 quarters (3.0) + 3 eighths (1.5) = 4.5. Triplet 3:2 saves 0.5 -> 4.0!
    const barWithCleanTriplet = [
      new NoteSet([new Note(Duration.Quarter)]),
      new NoteSet([new Note(Duration.Quarter)]),
      new NoteSet([new Note(Duration.Quarter)]),
      new NoteSet([new Note(Duration.Eighth)]),
      new NoteSet([new Note(Duration.Eighth)]),
      new NoteSet([new Note(Duration.Eighth)]),
    ];
    const score = scoreOf(barWithCleanTriplet);
    expect(isScoreValid(score)).toBe(false);

    const { score: corrected, filledBars, tooLongBars } = autocorrectWithReport(score);
    expect(filledBars).toBe(1);
    expect(tooLongBars).toBe(0);
    expect(isScoreValid(corrected)).toBe(true);

    const measure = corrected.parts[0].staves[0].measures[0];
    expect(measure.getTotalDuration(0)).toBeCloseTo(4, 3);
    expect(measure.voices[0][3].tuplet?.actual).toBe(3);
  });
});

describe('autocorrectWithReport: a second voice the PDF import missed', () => {
  // A note as a PDF import leaves it: its glyph's page x in the colour (`coords:x,y`).
  const placed = (duration: Duration, midi: number | null, x: number): NoteSet =>
    new NoteSet([
      (midi === null
        ? new Note(duration, undefined, true)
        : new Note(duration, new Pitch(midi))
      ).withColor(`coords:${x},100`),
    ]);
  // Good 3/4 bars either side, three quarters each at 80 px a beat.
  const good = (x0: number): NoteSet[] =>
    [0, 1, 2].map((beat) => placed(Duration.Quarter, 55, x0 + beat * 80));
  const scoreOf = (...bars: NoteSet[][]): Score =>
    new Score('T', '', { fifths: 0 }, [
      new Part('P', [
        new Staff(
          Clef.Bass,
          bars.map((v) => new Measure([v])),
        ),
      ]),
    ]).setInitialTimeSignature({ beats: 3, beatType: 4 });
  const read = (voice: NoteSet[]) =>
    voice.map(
      (ns) => `${ns.isRest ? 'r' : ns.notes[0].pitch?.midiNumber}:${ns.getDurationValue()}`,
    );

  it('splits Minuet bar 25 back into its two voices, keeping every duration', () => {
    // On the page: a rest and D over B, then B. The import read B𝅗𝅥 𝄽 D𝅗𝅥 B♩ as one voice.
    const bar = [
      placed(Duration.Half, 59, 315),
      placed(Duration.Quarter, null, 337),
      placed(Duration.Half, 62, 393),
      placed(Duration.Quarter, 59, 475),
    ];
    const { score } = autocorrectWithReport(scoreOf(good(60), bar, good(560)));

    const fixed = score.parts[0].staves[0].measures[1];
    expect(fixed.voices.map(read)).toEqual([
      ['r:1', '62:2'],
      ['59:2', '59:1'],
    ]);
    expect(isScoreValid(score)).toBe(true);
  });

  it('leaves a bar with a missed barline as one voice', () => {
    // Six quarters spread over two bars' room: one line, not two voices.
    const bar = [0, 1, 2, 3, 4, 5].map((beat) =>
      placed(Duration.Quarter, 55 + beat, 315 + beat * 80),
    );
    const { score } = autocorrectWithReport(scoreOf(good(60), bar, good(800)));

    expect(score.parts[0].staves[0].measures[1].voices).toHaveLength(1);
  });

  it('does not split a bar it has no page positions for', () => {
    const bar = [Duration.Half, Duration.Quarter, Duration.Half, Duration.Quarter].map(
      (d, i) => new NoteSet([new Note(d, new Pitch(i % 2 ? 62 : 59))]),
    );
    const { score } = autocorrectWithReport(scoreOf(good(60), bar, good(560)));

    expect(score.parts[0].staves[0].measures[1].voices).toHaveLength(1);
  });
});

describe('playSelectedNote', () => {
  it('plays the pitch of a selected single note and specific chord notehead', () => {
    const c4 = new Pitch(60);
    const e4 = new Pitch(64);
    const rest = new NoteSet([new Note(Duration.Quarter, undefined, true)]);
    const single = new NoteSet([new Note(Duration.Quarter, c4)]);
    const chord = new NoteSet([new Note(Duration.Quarter, c4), new Note(Duration.Quarter, e4)]);
    const score = new Score('Test', '', { fifths: 0 }, [
      new Part('Piano', [new Staff(Clef.Treble, [new Measure([[rest, single, chord]])])]),
    ]);
    const audioPlayer = {
      playPitch: vi.fn(),
      playDrum: vi.fn(),
    };

    // Rest does not play
    playSelectedNote(
      score,
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 },
      audioPlayer,
    );
    expect(audioPlayer.playPitch).not.toHaveBeenCalled();

    // Single note plays its pitch
    playSelectedNote(
      score,
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 1 },
      audioPlayer,
    );
    expect(audioPlayer.playPitch).toHaveBeenCalledTimes(1);
    expect(audioPlayer.playPitch).toHaveBeenLastCalledWith(
      c4,
      undefined,
      score.parts[0].instrument,
    );

    // Selecting a specific chord notehead (pitchIndex = 1) plays only that notehead
    audioPlayer.playPitch.mockClear();
    playSelectedNote(
      score,
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 2, pitchIndex: 1 },
      audioPlayer,
    );
    expect(audioPlayer.playPitch).toHaveBeenCalledTimes(1);
    expect(audioPlayer.playPitch).toHaveBeenLastCalledWith(
      e4,
      undefined,
      score.parts[0].instrument,
    );
  });

  it('plays unpitched percussion notes via playDrum', () => {
    const drumNote = new NoteSet([
      new Note(Duration.Quarter, new Pitch(72)).copyWith({ unpitched: 38 }),
    ]);
    const score = new Score('Drums', '', { fifths: 0 }, [
      new Part('Kit', [new Staff(Clef.Percussion, [new Measure([[drumNote]])])]),
    ]);
    const audioPlayer = {
      playPitch: vi.fn(),
      playDrum: vi.fn(),
    };

    playSelectedNote(
      score,
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 },
      audioPlayer,
    );
    expect(audioPlayer.playDrum).toHaveBeenCalledWith(38);
    expect(audioPlayer.playPitch).not.toHaveBeenCalled();
  });
});
