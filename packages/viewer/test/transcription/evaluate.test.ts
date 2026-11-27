import { describe, expect, it } from 'vitest';

import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration } from '../../models/types';
import { evaluateTranscription, readTranscription } from './evaluate';
import { PERFORMANCE_PROFILES, renderPerformance } from './fakePerformance';
import { REFERENCE_MELODIES, ReferenceMelody } from './references';

const note = (midi: number, duration: Duration, tie = false, dotCount = 0) =>
  new NoteSet([new Note(duration, new Pitch(midi), false, dotCount).withTie(tie)]);
const rest = (duration: Duration) => new NoteSet([new Note(duration, undefined, true)]);

function scoreOf(measures: NoteSet[][]): Score {
  const staff = new Staff(
    Clef.Treble,
    measures.map((voice) => new Measure([voice], { fifths: 0 })),
  );
  return new Score('T', '', { fifths: 0 }, [new Part('Piano', [staff])]);
}

const melody: ReferenceMelody = {
  id: 'test',
  description: '',
  timeSignature: { beats: 4, beatType: 4 },
  measures: 2,
  notes: [
    { midi: 60, onset: 0, duration: 1 },
    { midi: 62, onset: 1, duration: 1 },
    { midi: 64, onset: 2, duration: 3 }, // tied over the barline
    { midi: 65, onset: 5, duration: 1.5 },
  ],
};

describe('transcription eval scorer', () => {
  it('scores the exact notation as perfect, merging ties', () => {
    const score = scoreOf([
      [note(60, Duration.Quarter), note(62, Duration.Quarter), note(64, Duration.Half, true)],
      [
        note(64, Duration.Quarter),
        note(65, Duration.Quarter, false, 1),
        rest(Duration.Eighth),
        rest(Duration.Quarter),
      ],
    ]);

    expect(readTranscription(score).map((n) => [n.midi, n.onset, n.duration])).toEqual([
      [60, 0, 1],
      [62, 1, 1],
      [64, 2, 3],
      [65, 5, 1.5],
    ]);
    expect(evaluateTranscription(score, melody)).toMatchObject({
      noteF1: 1,
      durationAccuracy: 1,
      measureAccuracy: 1,
      invalidMeasures: 0,
      fragments: 0,
    });
  });

  it('counts a misplaced onset as a miss and an overfull measure as invalid', () => {
    const score = scoreOf([
      // 62 lands an eighth late and the measure adds up to 4.5 beats.
      [
        note(60, Duration.Quarter),
        rest(Duration.Eighth),
        note(62, Duration.Quarter),
        note(64, Duration.Half, true),
      ],
      [
        note(64, Duration.Quarter),
        note(65, Duration.Quarter, false, 1),
        rest(Duration.Eighth),
        rest(Duration.Quarter),
      ],
    ]);
    const metrics = evaluateTranscription(score, melody);

    // 62 and the tied 64 behind it both start late; only 60 and 65 still match.
    expect(metrics.recall).toBe(0.5);
    expect(metrics.invalidMeasures).toBe(1);
    expect(metrics.measureAccuracy).toBe(0);
  });

  it('counts a broken tie as a wrong duration', () => {
    const score = scoreOf([
      [note(60, Duration.Quarter), note(62, Duration.Quarter), note(64, Duration.Half)],
      [
        note(64, Duration.Quarter),
        note(65, Duration.Quarter, false, 1),
        rest(Duration.Eighth),
        rest(Duration.Quarter),
      ],
    ]);
    const metrics = evaluateTranscription(score, melody);

    expect(metrics.recall).toBe(1);
    expect(metrics.precision).toBe(0.8);
    expect(metrics.durationAccuracy).toBe(0.75);
  });

  it('every reference melody fits its measures', () => {
    for (const ref of REFERENCE_MELODIES) {
      const length = ref.measures * ref.timeSignature.beats * (4 / ref.timeSignature.beatType);
      const end = Math.max(...ref.notes.map((n) => n.onset + n.duration));
      expect(end, ref.id).toBeLessThanOrEqual(length + 1e-6);
      expect(end, ref.id).toBeGreaterThan(length - ref.timeSignature.beats);
    }
  });

  it('renders a clean performance on the beat and is reproducible', () => {
    const clean = PERFORMANCE_PROFILES.find((p) => p.id === 'clean');
    if (!clean) throw new Error('missing clean profile');
    const [quarters] = REFERENCE_MELODIES;
    const recording = renderPerformance(quarters, 120, clean, 1);

    expect(recording.map((n) => n.startMs)).toEqual([0, 500, 1000, 1500, 2000, 2500, 3000, 3500]);
    expect(recording[0].endMs).toBeCloseTo(475);
    const sloppy = PERFORMANCE_PROFILES.find((p) => p.id === 'sloppy');
    if (!sloppy) throw new Error('missing sloppy profile');
    expect(renderPerformance(quarters, 80, sloppy, 7)).toEqual(
      renderPerformance(quarters, 80, sloppy, 7),
    );
  });
});
