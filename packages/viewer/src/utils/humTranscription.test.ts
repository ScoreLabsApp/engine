import { describe, expect, it } from 'vitest';

import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration } from '../../models/types';
import {
  applyHumTranscriptionToScore,
  computeSingableGrid,
  mergePitchWobbles,
  polishHumIdeaScore,
  snapHumNotesToGrid,
} from './humTranscription';
import { RecordedMidiNote } from './transcribe';

function emptyScore(bpm = 120, measures = 1, fifths = 0) {
  const staff = new Staff(
    Clef.Treble,
    Array.from(
      { length: measures },
      () => new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], { fifths }),
    ),
  );
  return new Score('Test', 'Composer', { fifths }, [new Part('Voice', [staff])], bpm);
}

function note(midi: number, startMs: number, endMs: number): RecordedMidiNote {
  return { midi, velocity: 90, startMs, endMs };
}

function voiceOf(score: Score, measureIndex = 0) {
  return score.parts[0].staves[0].measures[measureIndex].voices[0];
}

describe('computeSingableGrid', () => {
  it('is a 16th note when a quarter lasts 500ms (120 bpm)', () => {
    const grid = computeSingableGrid(500);
    expect(grid.gridQuarters).toBe(0.25);
    expect(grid.gridMs).toBe(125);
  });

  it('allows a 32nd when a quarter lasts 1000ms (60 bpm)', () => {
    expect(computeSingableGrid(1000).gridQuarters).toBe(0.125);
  });

  it('backs off to an 8th when a quarter lasts 300ms (200 bpm)', () => {
    expect(computeSingableGrid(300).gridQuarters).toBe(0.5);
  });
});

describe('mergePitchWobbles', () => {
  it('absorbs a short slip that returns to the same pitch', () => {
    const result = mergePitchWobbles([note(60, 0, 400), note(62, 400, 490), note(60, 490, 900)]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ midi: 60, startMs: 0, endMs: 900 });
  });

  it('absorbs a one-semitone slip', () => {
    const result = mergePitchWobbles([note(60, 0, 400), note(61, 400, 470), note(60, 470, 900)]);
    expect(result.map((n) => n.midi)).toEqual([60]);
  });

  it('collapses a nervous run of slips', () => {
    const result = mergePitchWobbles([
      note(60, 0, 250),
      note(62, 250, 330),
      note(60, 330, 560),
      note(62, 560, 640),
      note(60, 640, 900),
    ]);
    expect(result.map((n) => n.midi)).toEqual([60]);
  });

  it('keeps a real passing tone (neighbours differ)', () => {
    const result = mergePitchWobbles([note(60, 0, 300), note(62, 300, 380), note(64, 380, 700)]);
    expect(result).toHaveLength(3);
  });

  it('keeps a sustained neighbour tone', () => {
    const result = mergePitchWobbles([note(60, 0, 500), note(62, 500, 900), note(60, 900, 1400)]);
    expect(result).toHaveLength(3);
  });

  it('keeps a genuine octave leap and return', () => {
    const result = mergePitchWobbles([note(60, 0, 400), note(72, 440, 520), note(60, 520, 900)]);
    expect(result).toHaveLength(3);
  });
});

describe('snapHumNotesToGrid', () => {
  const quarterMs = 500; // 120 bpm
  const grid = 0.25;

  it('snaps onsets and durations to the grid', () => {
    const result = snapHumNotesToGrid([note(60, 12, 480), note(62, 517, 990)], quarterMs, grid);
    expect(result).toEqual([
      { midi: 60, onset: 0, duration: 1 },
      { midi: 62, onset: 1, duration: 1 },
    ]);
  });

  it('closes a short breath gap by pulling the later note earlier', () => {
    // 150ms gap < 2 * 125ms grid → a breath, so both stay clean quarters.
    const result = snapHumNotesToGrid([note(60, 0, 500), note(62, 650, 1150)], quarterMs, grid);
    expect(result).toEqual([
      { midi: 60, onset: 0, duration: 1 },
      { midi: 62, onset: 1, duration: 1 },
    ]);
  });

  it('keeps notes on the beat when each one is released early', () => {
    // Singing quarters to the click at 60 bpm, letting go ~120ms before each next beat.
    const slowQuarterMs = 1000;
    const slowGrid = computeSingableGrid(slowQuarterMs).gridQuarters;
    const sung = [0, 1, 2, 3, 4, 5].map((beat) => note(60 + beat, beat * 1000, beat * 1000 + 880));
    const result = snapHumNotesToGrid(sung, slowQuarterMs, slowGrid);
    expect(result.map((n) => n.onset)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(result.slice(0, -1).every((n) => n.duration === 1)).toBe(true);
  });

  it('takes a steady lag behind the click off the whole take', () => {
    // Every onset ~90ms late (mic latency plus reaction) at 60 bpm, where the grid is a 32nd.
    const slowQuarterMs = 1000;
    const slowGrid = computeSingableGrid(slowQuarterMs).gridQuarters;
    const sung = [0, 1, 2, 3].map((beat) => note(60 + beat, beat * 1000 + 90, beat * 1000 + 950));
    const result = snapHumNotesToGrid(sung, slowQuarterMs, slowGrid);
    expect(result.map((n) => n.onset)).toEqual([0, 1, 2, 3]);
  });

  it('keeps a genuine rest between notes', () => {
    // 700ms gap > 2 * grid → a real rest.
    const result = snapHumNotesToGrid([note(60, 0, 500), note(62, 1200, 1700)], quarterMs, grid);
    expect(result[0]).toEqual({ midi: 60, onset: 0, duration: 1 });
    expect(result[1].onset).toBeGreaterThan(2); // a rest sits before it
  });

  it('pulls a slightly late entry back to the downbeat', () => {
    const result = snapHumNotesToGrid([note(60, 150, 650)], quarterMs, grid);
    expect(result[0].onset).toBe(0);
  });

  it('keeps a real pickup rest before the first note', () => {
    const result = snapHumNotesToGrid([note(60, 480, 980)], quarterMs, grid);
    expect(result[0].onset).toBeGreaterThan(0);
  });

  it('merges two notes that collapse onto the same grid slot', () => {
    const result = snapHumNotesToGrid([note(60, 0, 120), note(64, 60, 200)], quarterMs, grid);
    expect(result).toHaveLength(1);
  });

  it('rounds an imprecise final release to a clean duration', () => {
    const result = snapHumNotesToGrid(
      [note(60, 0, 500), note(62, 500, 1000), note(64, 1000, 2090)],
      quarterMs,
      grid,
    );
    expect(result[2]).toEqual({ midi: 64, onset: 2, duration: 2 });
  });

  it('recovers onto the click beat after a single late breath without shifting the rest of the take', () => {
    // 100 bpm (600ms quarter): note 3 arrives 150ms late, then notes 4 & 5 land right back on beats 3 and 4.
    const qMs = 600;
    const g = computeSingableGrid(qMs).gridQuarters;
    const result = snapHumNotesToGrid(
      [
        note(60, 0, 540),
        note(62, 600, 1140),
        note(64, 1350, 1750), // late entry after breath
        note(65, 1800, 2340), // recovered onto beat 3
        note(67, 2400, 2940), // beat 4
      ],
      qMs,
      g,
    );
    expect(result.map((n) => n.onset)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('applyHumTranscriptionToScore', () => {
  const target = { partIndex: 0, staffIndex: 0 };

  it('transcribes quarter / quarter / half with no spurious rests', () => {
    const score = emptyScore(120);
    const updated = applyHumTranscriptionToScore(
      score,
      target,
      [note(60, 0, 500), note(62, 500, 1000), note(64, 1000, 2000)],
      100,
    );

    const voice = voiceOf(updated);
    expect(voice.every((ns) => !ns.isRest)).toBe(true);
    expect(voice.map((ns) => ns.notes[0].pitch?.midiNumber)).toEqual([60, 62, 64]);
    expect(voice.map((ns) => ns.notes[0].duration)).toEqual([
      Duration.Quarter,
      Duration.Quarter,
      Duration.Half,
    ]);
  });

  it('does not transcribe a mid-note pitch slip as its own note', () => {
    const score = emptyScore(120);
    // Hold C for a beat, slip up to D for 80ms, back to C for a beat.
    const updated = applyHumTranscriptionToScore(
      score,
      target,
      [note(60, 0, 500), note(62, 500, 580), note(60, 580, 2000)],
      100,
    );

    const voice = voiceOf(updated);
    expect(voice.map((ns) => ns.notes[0].pitch?.midiNumber)).toEqual([60]);
    expect(voice[0].notes[0].duration).toBe(Duration.Whole);
  });

  it('does not notate a breath between two phrases', () => {
    const score = emptyScore(120);
    // Two quarters, a ~180ms breath, then two more quarters.
    const updated = applyHumTranscriptionToScore(
      score,
      target,
      [note(60, 0, 500), note(62, 500, 1000), note(64, 1180, 1680), note(65, 1680, 2180)],
      100,
    );

    const voice = voiceOf(updated);
    expect(voice.some((ns) => ns.isRest)).toBe(false);
    expect(voice.map((ns) => ns.notes[0].pitch?.midiNumber)).toEqual([60, 62, 64, 65]);
  });

  it('keeps a real rest in the middle of a phrase', () => {
    const score = emptyScore(120);
    const updated = applyHumTranscriptionToScore(
      score,
      target,
      [note(60, 0, 500), note(64, 1500, 2000)],
      100,
    );

    const voice = voiceOf(updated);
    const kinds = voice.map((ns) => (ns.isRest ? 'rest' : ns.notes[0].pitch?.midiNumber));
    expect(kinds).toEqual([60, 'rest', 64]);
  });

  it('spells accidentals from the key signature', () => {
    const score = emptyScore(120, 1, -2); // B-flat major
    const updated = applyHumTranscriptionToScore(score, target, [note(70, 0, 1000)], 100);
    const first = voiceOf(updated)[0].notes[0];
    expect(first.pitch?.midiNumber).toBe(70);
    expect(first.pitch?.alter).toBe(-1); // B-flat, not A-sharp
  });

  it('quantises a slow (60bpm) take to the score tempo via recordingQuarterMs', () => {
    const score = emptyScore(120); // score is fast
    // Sung slowly: a quarter note held for 1000ms, at the 60bpm record tempo.
    const updated = applyHumTranscriptionToScore(
      score,
      target,
      [note(60, 0, 1000), note(62, 1000, 2000), note(64, 2000, 4000)],
      100,
      0, // startMeasure
      1000, // recordingQuarterMs = 60bpm
    );

    const voice = voiceOf(updated);
    expect(voice.map((ns) => ns.notes[0].pitch?.midiNumber)).toEqual([60, 62, 64]);
    expect(voice.map((ns) => ns.notes[0].duration)).toEqual([
      Duration.Quarter,
      Duration.Quarter,
      Duration.Half,
    ]);
  });

  it('leaves the score unchanged when nothing was captured', () => {
    const score = emptyScore(120);
    expect(applyHumTranscriptionToScore(score, target, [], 100)).toBe(score);
  });
});

describe('polishHumIdeaScore', () => {
  const target = { partIndex: 0, staffIndex: 0 };

  it('trims trailing empty measures and detects key signature with enharmonic respelling', () => {
    const score = emptyScore(120, 4, 0);
    // F major melody in bar 1: F4(65), G4(67), A4(69), Bb4(70), C5(72), A4(69), F4(65)
    const recorded = applyHumTranscriptionToScore(
      score,
      target,
      [
        note(65, 0, 250),
        note(67, 250, 500),
        note(69, 500, 750),
        note(70, 750, 1000),
        note(72, 1000, 1250),
        note(69, 1250, 1500),
        note(65, 1500, 2000),
      ],
      100,
    );

    const polished = polishHumIdeaScore(recorded);
    expect(polished.measureCount).toBe(1);
    expect(polished.score.parts[0].staves[0].measures).toHaveLength(1);
    expect(polished.noteCount).toBe(7);
    expect(polished.keyFifths).toBe(-1); // F major (1 flat)
    expect(polished.score.keySignature.fifths).toBe(-1);

    // Check that MIDI 70 is respelled as B-flat (step 6, alter -1)
    const bbNote = polished.score.parts[0].staves[0].measures[0].voices[0]
      .flatMap((ns) => ns.notes)
      .find((n) => n.pitch?.midiNumber === 70);
    expect(bbNote?.pitch?.step).toBe(6);
    expect(bbNote?.pitch?.alter).toBe(-1);
  });

  it('keeps at least one measure when a score has only rests', () => {
    const score = emptyScore(100, 4, 0);
    const polished = polishHumIdeaScore(score);
    expect(polished.measureCount).toBe(1);
    expect(polished.score.parts[0].staves[0].measures).toHaveLength(1);
    expect(polished.noteCount).toBe(0);
    expect(polished.medianMidi).toBeNull();
  });
});
