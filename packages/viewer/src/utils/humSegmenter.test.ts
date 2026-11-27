import { describe, expect, it } from 'vitest';

import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration } from '../../models/types';
import { HumNoteSegmenter } from './humSegmenter';
import { applyHumTranscriptionToScore } from './humTranscription';

/**
 * Feed a segmenter a piecewise-constant pitch contour sampled every `stepMs`.
 * `contour` is a list of `[midi | null, durationMs]` segments.
 */
function run(
  contour: Array<[number | null, number]>,
  options?: ConstructorParameters<typeof HumNoteSegmenter>[0],
  stepMs = 35,
) {
  const segmenter = new HumNoteSegmenter(options);
  let t = 0;

  for (const [midi, duration] of contour) {
    for (let elapsed = 0; elapsed < duration; elapsed += stepMs) {
      segmenter.push(midi === null ? null : { midiFloat: midi }, t);
      t += stepMs;
    }
  }
  segmenter.flush(t);
  return segmenter.getNotes();
}

describe('HumNoteSegmenter', () => {
  it('captures a single sustained note', () => {
    const notes = run([[60, 500]]);
    expect(notes).toHaveLength(1);
    expect(notes[0].midi).toBe(60);
    expect(notes[0].endMs - notes[0].startMs).toBeGreaterThan(400);
  });

  it('splits a two-note phrase on the pitch change', () => {
    const notes = run([
      [60, 400],
      [64, 400],
    ]);
    expect(notes.map((n) => n.midi)).toEqual([60, 64]);
    // The boundary is near 400ms for both the end of note 1 and start of note 2.
    expect(notes[0].endMs).toBeGreaterThan(340);
    expect(notes[0].endMs).toBeLessThan(460);
    expect(Math.abs(notes[1].startMs - notes[0].endMs)).toBeLessThan(20);
  });

  it('ends a note after a silence gap', () => {
    const notes = run([
      [67, 300],
      [null, 300],
      [67, 300],
    ]);
    expect(notes).toHaveLength(2);
    expect(notes[0].midi).toBe(67);
    expect(notes[1].midi).toBe(67);
    expect(notes[0].endMs).toBeLessThan(notes[1].startMs);
  });

  it('ignores a brief pitch blip between two stable notes', () => {
    const notes = run([
      [62, 400],
      [74, 35], // one-frame spike, shorter than changeHoldMs
      [62, 400],
    ]);
    expect(notes.map((n) => n.midi)).toEqual([62]);
  });

  it('drops notes shorter than minNoteMs', () => {
    const notes = run([[60, 40]], { minNoteMs: 120 });
    expect(notes).toHaveLength(0);
  });

  it('transcribes a simple ascending scale', () => {
    const notes = run([
      [60, 300],
      [62, 300],
      [64, 300],
      [65, 300],
    ]);
    expect(notes.map((n) => n.midi)).toEqual([60, 62, 64, 65]);
  });

  it('feeds a hummed rhythm through the singable-grid quantiser', () => {
    // At 120 bpm a quarter note is 500ms. Hum: quarter C4, quarter D4, half E4.
    const notes = run([
      [60, 500],
      [62, 500],
      [64, 1000],
    ]);
    expect(notes.map((n) => n.midi)).toEqual([60, 62, 64]);

    const staff = new Staff(Clef.Treble, [
      new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], { fifths: 0 }),
    ]);
    const score = new Score('Test', 'Composer', { fifths: 0 }, [new Part('Voice', [staff])]);

    const updated = applyHumTranscriptionToScore(
      score,
      { partIndex: 0, staffIndex: 0 },
      notes,
      100,
      0,
    );
    const voice = updated.parts[0].staves[0].measures[0].voices[0];

    // No rests: the melody starts on beat 1 and holds through the measure.
    expect(voice.every((noteSet) => !noteSet.isRest)).toBe(true);
    expect(voice.map((ns) => ns.notes[0].pitch?.midiNumber)).toEqual([60, 62, 64]);
    expect(voice.map((ns) => ns.notes[0].duration)).toEqual([
      Duration.Quarter,
      Duration.Quarter,
      Duration.Half,
    ]);
    // Everything lands in one measure — no tied 16th spilling over.
    expect(updated.parts[0].staves[0].measures).toHaveLength(1);
  });

  it('splits a repeated note when the level dips and comes back', () => {
    // E sung twice: full voice, a dip to 20% for ~100ms, full voice again — no pitch change.
    const segmenter = new HumNoteSegmenter();
    let t = 0;
    const frames: Array<[number, number]> = [
      ...Array.from({ length: 23 }, (): [number, number] => [64, 0.2]),
      ...Array.from({ length: 3 }, (): [number, number] => [64, 0.04]),
      ...Array.from({ length: 23 }, (): [number, number] => [64, 0.2]),
    ];

    for (const [midi, level] of frames) {
      segmenter.push({ midiFloat: midi }, t, level);
      t += 35;
    }
    segmenter.flush(t);

    const notes = segmenter.getNotes();
    expect(notes.map((n) => n.midi)).toEqual([64, 64]);
    expect(notes[1].startMs).toBeGreaterThan(800);
    expect(notes[1].startMs).toBeLessThan(950);
  });

  it('keeps one note through a dip when no levels are given', () => {
    const notes = run([
      [64, 800],
      [64, 100],
      [64, 800],
    ]);
    expect(notes).toHaveLength(1);
  });

  it('reset clears captured notes', () => {
    const segmenter = new HumNoteSegmenter();
    segmenter.push({ midiFloat: 60 }, 0);
    segmenter.push({ midiFloat: 60 }, 200);
    segmenter.flush(400);
    expect(segmenter.getNotes()).toHaveLength(1);
    segmenter.reset();
    expect(segmenter.getNotes()).toHaveLength(0);
  });
});
