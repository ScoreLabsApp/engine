import { describe, expect, it } from 'vitest';

import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '../../src/index';

describe('Score Duration Modification (Increase / Decrease)', () => {
  it('should decrease (halve) note duration for a single note and pad with rest', () => {
    // 1 measure with a Quarter note C4 (1.0 beat) and rests up to 4 beats
    const c4 = new Note(Duration.Quarter, Pitch.fromNoteName('C', 4));
    const noteSet = new NoteSet([c4]);
    const m0 = new Measure([[noteSet]]).fillVoiceWithRests(0, 4.0, { beats: 4, beatType: 4 });

    const staff = new Staff(Clef.Treble, [m0]);
    const part = new Part('Piano', [staff]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    const selection = [
      {
        partIndex: 0,
        staffIndex: 0,
        measureIndex: 0,
        noteIndex: 0,
        voiceIndex: 0,
      },
    ];

    const decreasedScore = score.decreaseSelectionNoteDurations(selection);
    const msr = decreasedScore.parts[0].staves[0].measures[0];
    const voice0 = msr.voices[0];

    // First note should now be an Eighth note (0.5 beats)
    expect(voice0[0].isRest).toBe(false);
    expect(voice0[0].getDurationValue()).toBe(0.5);
    expect(voice0[0].notes[0].duration).toBe(Duration.Eighth);

    // Second element should be an Eighth rest (0.5 beats) inserted right after it
    expect(voice0[1].isRest).toBe(true);
    expect(voice0[1].getDurationValue()).toBe(0.5);

    // Measure total duration must remain 4.0 beats
    const totalDur = voice0.reduce((acc, n) => acc + n.getDurationValue(), 0);
    expect(totalDur).toBeCloseTo(4.0, 3);
  });

  it('should halve contiguous selection of 2 quarter notes into 2 eighth notes followed by a quarter rest', () => {
    // Selection: Quarter note C4, Quarter note D4, Half rest (in 4/4)
    const c4 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
    const d4 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('D', 4))]);
    const m0 = new Measure([[c4, d4]]).fillVoiceWithRests(0, 4.0, { beats: 4, beatType: 4 });

    const staff = new Staff(Clef.Treble, [m0]);
    const part = new Part('Piano', [staff]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    // Select noteIndex 0 and 1 (Quarter C4, Quarter D4)
    const selection = [
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 1, voiceIndex: 0 },
    ];

    const decreasedScore = score.decreaseSelectionNoteDurations(selection);
    const voice0 = decreasedScore.parts[0].staves[0].measures[0].voices[0];

    // Expect: Eighth C4 (0.5), Eighth D4 (0.5), Quarter rest (1.0), Half rest (2.0)
    expect(voice0[0].isRest).toBe(false);
    expect(voice0[0].getDurationValue()).toBe(0.5);
    expect(voice0[0].notes[0].duration).toBe(Duration.Eighth);

    expect(voice0[1].isRest).toBe(false);
    expect(voice0[1].getDurationValue()).toBe(0.5);
    expect(voice0[1].notes[0].duration).toBe(Duration.Eighth);

    // Freed rest after selection block is a Quarter rest (1.0)
    expect(voice0[2].isRest).toBe(true);
    expect(voice0[2].getDurationValue()).toBe(1.0);

    const totalDur = voice0.reduce((acc, n) => acc + n.getDurationValue(), 0);
    expect(totalDur).toBeCloseTo(4.0, 3);
  });

  it('should halve selection of quarter note + quarter rest into eighth note, eighth rest, quarter rest', () => {
    // Selection: Quarter note C4, Quarter rest, Half rest
    const c4 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
    const m0 = new Measure([[c4]]).fillVoiceWithRests(0, 4.0, { beats: 4, beatType: 4 });

    const staff = new Staff(Clef.Treble, [m0]);
    const part = new Part('Piano', [staff]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    // Select noteIndex 0 (Quarter C4) and noteIndex 1 (Quarter rest)
    const selection = [
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 1, voiceIndex: 0 },
    ];

    const decreasedScore = score.decreaseSelectionNoteDurations(selection);
    const voice0 = decreasedScore.parts[0].staves[0].measures[0].voices[0];

    // Expect: Eighth C4 (0.5), Eighth rest (0.5), Quarter rest (1.0), Half rest (2.0)
    expect(voice0[0].isRest).toBe(false);
    expect(voice0[0].getDurationValue()).toBe(0.5);

    expect(voice0[1].isRest).toBe(true);
    expect(voice0[1].getDurationValue()).toBe(0.5);

    expect(voice0[2].isRest).toBe(true);
    expect(voice0[2].getDurationValue()).toBe(1.0);

    const totalDur = voice0.reduce((acc, n) => acc + n.getDurationValue(), 0);
    expect(totalDur).toBeCloseTo(4.0, 3);
  });

  it('should increase (double) note duration and reflow notes across measures adding measures if needed', () => {
    // 1 measure in 4/4 with 4 Quarter notes C4, D4, E4, F4 (4.0 beats total)
    const c4 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]);
    const d4 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('D', 4))]);
    const e4 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('E', 4))]);
    const f4 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('F', 4))]);
    const m0 = new Measure([[c4, d4, e4, f4]]);

    const staff = new Staff(Clef.Treble, [m0]);
    const part = new Part('Piano', [staff]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [part]);

    // Select all 4 quarter notes
    const selection = [
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 1, voiceIndex: 0 },
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 2, voiceIndex: 0 },
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 3, voiceIndex: 0 },
    ];

    const increasedScore = score.increaseSelectionNoteDurations(selection);

    // Total duration became 4 * 2.0 = 8.0 beats (2 full 4/4 measures)
    // Reflow should automatically create Measure 1!
    expect(increasedScore.getMeasureCount()).toBe(2);

    const m0Voice = increasedScore.parts[0].staves[0].measures[0].voices[0];
    const m1Voice = increasedScore.parts[0].staves[0].measures[1].voices[0];

    // Measure 0 has 2 Half notes (C4, D4)
    expect(m0Voice[0].notes[0].duration).toBe(Duration.Half);
    expect(m0Voice[1].notes[0].duration).toBe(Duration.Half);

    // Measure 1 has 2 Half notes (E4, F4)
    expect(m1Voice[0].notes[0].duration).toBe(Duration.Half);
    expect(m1Voice[1].notes[0].duration).toBe(Duration.Half);
  });
  /**
   * Halving a note inside a tuplet used to be done on what it *sounds* rather than on what is
   * written. A triplet quaver sounds a third of a beat; half of that is a sixth, which no note
   * value spells, so the nearest one was written and the tuplet then took two thirds off it
   * again — the note came out a quarter of its old length, the bar no longer added up, and the
   * leftover went to a rest filler that cannot place anything a third of a beat in. Measure 7
   * of Op. 27 produced ten demisemihemidemisemiquaver rests and a bar of 3.906 beats.
   */
  it('halves a triplet quaver into a triplet semiquaver and one triplet rest', () => {
    const triplet = (step: string, type: 'start' | 'middle' | 'stop') =>
      new NoteSet([new Note(Duration.Eighth, Pitch.fromNoteName(step, 4))]).withTuplet({
        actual: 3,
        normal: 2,
        type,
      });
    // One beat of triplet quavers, then a minim to fill the 4/4 bar.
    const m0 = new Measure([
      [
        triplet('C', 'start'),
        triplet('D', 'middle'),
        triplet('E', 'stop'),
        new NoteSet([new Note(Duration.Half, Pitch.fromNoteName('F', 4))]),
        new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('G', 4))]),
      ],
    ]);
    const score = new Score('Tuplet halve', '', { fifths: 0 }, [
      new Part('Piano', [new Staff(Clef.Treble, [m0])]),
    ]);

    const halved = score.decreaseSelectionNoteDurations([
      { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0, voiceIndex: 0 },
    ]);
    const voice0 = halved.parts[0].staves[0].measures[0].voices[0];

    // The note is written a semiquaver and stays in its group, so it sounds a sixth of a beat.
    expect(voice0[0].notes[0].duration).toBe(Duration.Sixteenth);
    expect(voice0[0].tuplet?.actual).toBe(3);
    expect(voice0[0].getDurationValue()).toBeCloseTo(1 / 6, 6);

    // The time it gave up is spelled once, in the same group — not as a run of tiny rests.
    expect(voice0[1].isRest).toBe(true);
    expect(voice0[1].notes[0].duration).toBe(Duration.Sixteenth);
    expect(voice0[1].tuplet?.actual).toBe(3);
    expect(voice0[1].getDurationValue()).toBeCloseTo(1 / 6, 6);

    // One rest was added and nothing else moved, so the bar still totals four beats.
    expect(voice0.filter((ns) => ns.isRest).length).toBe(1);
    expect(voice0.length).toBe(6);
    expect(voice0.reduce((acc, ns) => acc + ns.getDurationValue(), 0)).toBeCloseTo(4, 6);
  });
  /**
   * The same fault reached the note through a second door. Setting a duration outright — the
   * palette's Duration row, rather than the halve button — goes through
   * `Measure.changeNoteDuration`, which compared what the note *sounds* against what the new
   * value is *written*. On a tuplet note those are different numbers, so the gap came out
   * wrong by the group's ratio and was then handed to the measure's binary rest grid, which
   * cannot place anything a third of a beat in: a triplet quaver set to a semiquaver produced
   * five demisemihemidemisemiquaver rests and a bar of 3.91 beats.
   */
  it('sets an absolute duration on a tuplet note without breaking the bar', () => {
    const triplet = (step: string, type: 'start' | 'middle' | 'stop') =>
      new NoteSet([new Note(Duration.Eighth, Pitch.fromNoteName(step, 4))]).withTuplet({
        actual: 3,
        normal: 2,
        type,
      });
    const m0 = new Measure([
      [
        triplet('C', 'start'),
        triplet('D', 'middle'),
        triplet('E', 'stop'),
        new NoteSet([new Note(Duration.Half, Pitch.fromNoteName('F', 4))]),
        new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('G', 4))]),
      ],
    ]);
    const score = new Score('Tuplet set duration', '', { fifths: 0 }, [
      new Part('Piano', [new Staff(Clef.Treble, [m0])]),
    ]);

    const changed = score.changeNoteDuration(0, 0, 0, 0, Duration.Sixteenth, 0, 0);
    const voice0 = changed.parts[0].staves[0].measures[0].voices[0];

    expect(voice0[0].notes[0].duration).toBe(Duration.Sixteenth);
    expect(voice0[0].getDurationValue()).toBeCloseTo(1 / 6, 6);
    expect(voice0[1].isRest).toBe(true);
    expect(voice0[1].tuplet?.actual).toBe(3);
    expect(voice0[1].getDurationValue()).toBeCloseTo(1 / 6, 6);

    // One rest, not a run of the smallest the grid can offer, and the bar still adds up.
    expect(voice0.filter((ns) => ns.isRest).length).toBe(1);
    expect(voice0.reduce((acc, ns) => acc + ns.getDurationValue(), 0)).toBeCloseTo(4, 6);
  });

  it('allows growing a note inside a triplet when it fits, but stops growing when it would overflow the tuplet or break the measure', () => {
    const triplet = (step: string, type: 'start' | 'middle' | 'stop', isRest = false) =>
      new NoteSet([
        new Note(Duration.Eighth, isRest ? undefined : Pitch.fromNoteName(step, 4), isRest),
      ]).withTuplet({
        actual: 3,
        normal: 2,
        type,
      });

    // 4/4 bar with an eighth-note triplet followed by three quarter notes
    const m0 = new Measure([
      [
        triplet('C', 'start'),
        triplet('D', 'middle', true),
        triplet('E', 'stop', true),
        new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('F', 4))]),
        new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('G', 4))]),
        new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('A', 4))]),
      ],
    ]);
    const score = new Score('Tuplet boundary test', '', { fifths: 0 }, [
      new Part('Piano', [new Staff(Clef.Treble, [m0])]),
    ]);

    expect(score.isMeasureValid(score.parts[0].staves[0].measures[0], 0)).toBe(true);

    // 1. Changing note 0 from Eighth to Quarter inside the triplet: fits (consumes middle rest)
    const scoreQuarter = score.changeNoteDuration(0, 0, 0, 0, Duration.Quarter, 0, 0);
    const voiceQuarter = scoreQuarter.parts[0].staves[0].measures[0].voices[0];

    expect(voiceQuarter[0].notes[0].duration).toBe(Duration.Quarter);
    expect(voiceQuarter[0].tuplet?.type).toBe('start');
    expect(voiceQuarter[1].notes[0].duration).toBe(Duration.Eighth);
    expect(voiceQuarter[1].tuplet?.type).toBe('stop');
    expect(voiceQuarter.length).toBe(5);
    expect(scoreQuarter.parts[0].staves[0].measures[0].getTotalDuration(0)).toBeCloseTo(4, 6);
    expect(scoreQuarter.isMeasureValid(scoreQuarter.parts[0].staves[0].measures[0], 0)).toBe(true);

    // 2. Changing note 0 from Quarter to Half: should be REFUSED / stopped (cannot exceed tuplet group)
    const scoreHalf = scoreQuarter.changeNoteDuration(0, 0, 0, 0, Duration.Half, 0, 0);
    expect(scoreHalf).toBe(scoreQuarter); // Returned unchanged!
    expect(scoreQuarter.parts[0].staves[0].measures[0].voices[0].length).toBe(5);
    expect(scoreQuarter.isMeasureValid(scoreQuarter.parts[0].staves[0].measures[0], 0)).toBe(true);

    // 3. Changing note 0 from Quarter to Dotted Quarter: should be REFUSED (would reduce tuplet to 1 note)
    const scoreDotted = scoreQuarter.changeNoteDuration(0, 0, 0, 0, Duration.Quarter, 1, 0);
    expect(scoreDotted).toBe(scoreQuarter); // Returned unchanged!

    // 4. Changing the stop note (note 1) from Eighth to Quarter: should be REFUSED (stops at tuplet end)
    const scoreStopGrown = scoreQuarter.changeNoteDuration(0, 0, 0, 1, Duration.Quarter, 0, 0);
    expect(scoreStopGrown).toBe(scoreQuarter); // Returned unchanged!
  });

  it('prevents non-tuplet notes from partially consuming tuplet groups into invalid measures', () => {
    const triplet = (step: string, type: 'start' | 'middle' | 'stop') =>
      new NoteSet([new Note(Duration.Eighth, Pitch.fromNoteName(step, 4))]).withTuplet({
        actual: 3,
        normal: 2,
        type,
      });

    // Bar with quarter note, eighth triplet, and half note
    const m0 = new Measure([
      [
        new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 4))]),
        triplet('D', 'start'),
        triplet('E', 'middle'),
        triplet('F', 'stop'),
        new NoteSet([new Note(Duration.Half, Pitch.fromNoteName('G', 4))]),
      ],
    ]);
    const score = new Score('Non-tuplet into tuplet', '', { fifths: 0 }, [
      new Part('Piano', [new Staff(Clef.Treble, [m0])]),
    ]);

    // Growing quarter note to dotted quarter would partially eat the triplet (0.5 beats into 1.0 beat triplet)
    const refused = score.changeNoteDuration(0, 0, 0, 0, Duration.Quarter, 1, 0);
    expect(refused).toBe(score); // Refused!

    // Growing quarter note to half note consumes the entire 1.0 beat triplet cleanly
    const fullConsumed = score.changeNoteDuration(0, 0, 0, 0, Duration.Half, 0, 0);
    expect(fullConsumed).not.toBe(score);
    const voice = fullConsumed.parts[0].staves[0].measures[0].voices[0];
    expect(voice.length).toBe(2);
    expect(voice[0].notes[0].duration).toBe(Duration.Half);
    expect(voice[0].tuplet).toBeUndefined();
    expect(voice[1].notes[0].duration).toBe(Duration.Half);
    expect(fullConsumed.isMeasureValid(fullConsumed.parts[0].staves[0].measures[0], 0)).toBe(true);
  });
});
