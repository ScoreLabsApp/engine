import { describe, expect, it } from 'vitest';

import {
  RecordedMidiNote,
  clusterOnsets,
  fitTimeMap,
  quantizePerformance,
  removeAccidentalNotes,
  timingSigma,
} from './midiQuantizer';

const Q = 500; // 120 bpm

/** Notes from `[midi, startBeats, endBeats]`, at 120 bpm. */
const played = (notes: Array<[number, number, number]>, velocity = 90): RecordedMidiNote[] =>
  notes.map(([midi, start, end]) => ({ midi, velocity, startMs: start * Q, endMs: end * Q }));

const summary = (notes: RecordedMidiNote[]) =>
  quantizePerformance(notes, { quarterMs: Q }).notes.map((n) => [
    n.midi,
    n.onset,
    Number(n.duration.toFixed(4)),
    n.voice,
  ]);

describe('removeAccidentalNotes', () => {
  it('drops a short, soft neighbour key brushed with a real note', () => {
    const kept = removeAccidentalNotes([
      { midi: 60, velocity: 90, startMs: 0, endMs: 450 },
      { midi: 62, velocity: 40, startMs: 15, endMs: 75 },
    ]);
    expect(kept.map((n) => n.midi)).toEqual([60]);
  });

  it('keeps a second played as part of a chord', () => {
    const kept = removeAccidentalNotes([
      { midi: 60, velocity: 90, startMs: 0, endMs: 450 },
      { midi: 62, velocity: 85, startMs: 10, endMs: 440 },
    ]);
    expect(kept).toHaveLength(2);
  });

  it('keeps fast staccato sixteenths', () => {
    const kept = removeAccidentalNotes([
      { midi: 60, velocity: 90, startMs: 0, endMs: 60 },
      { midi: 62, velocity: 70, startMs: 125, endMs: 185 },
      { midi: 64, velocity: 80, startMs: 250, endMs: 700 },
    ]);
    expect(kept).toHaveLength(3);
  });

  it('keeps a passing note played over a held key when struck firmly', () => {
    const kept = removeAccidentalNotes([
      { midi: 60, velocity: 90, startMs: 0, endMs: 450 },
      { midi: 64, velocity: 85, startMs: 250, endMs: 360 },
    ]);
    expect(kept).toHaveLength(2);
  });

  it('drops a soft stray key a few semitones away inside a held note', () => {
    const kept = removeAccidentalNotes([
      { midi: 60, velocity: 90, startMs: 0, endMs: 900 },
      { midi: 63, velocity: 50, startMs: 200, endMs: 290 },
    ]);
    expect(kept.map((n) => n.midi)).toEqual([60]);
  });

  it('drops a short note inside another one in a single melodic line, even if firm', () => {
    const line = played([
      [60, 0, 0.45],
      [62, 0.5, 0.95],
      [64, 1, 1.9],
      [65, 2, 2.45],
      [67, 2.5, 2.95],
      [69, 3, 3.9],
    ]);
    const kept = removeAccidentalNotes([
      ...line,
      { midi: 66, velocity: 90, startMs: 1.3 * Q, endMs: 1.5 * Q },
    ]);
    expect(kept.map((n) => n.midi)).toEqual([60, 62, 64, 65, 67, 69]);
  });

  it('keeps short accompaniment notes under a held melody note', () => {
    const kept = removeAccidentalNotes([
      { midi: 67, velocity: 90, startMs: 0, endMs: 1900 },
      ...[48, 55, 60, 55, 48, 55, 60, 55].map((midi, i) => ({
        midi,
        velocity: 70,
        startMs: i * 250,
        endMs: i * 250 + 110,
      })),
    ]);
    expect(kept).toHaveLength(9);
  });

  it('merges a key bounce into one note', () => {
    const kept = removeAccidentalNotes([
      { midi: 60, velocity: 90, startMs: 0, endMs: 25 },
      { midi: 60, velocity: 80, startMs: 45, endMs: 480 },
    ]);
    expect(kept).toEqual([{ midi: 60, velocity: 90, startMs: 0, endMs: 480 }]);
  });

  it('drops key bounces', () => {
    expect(removeAccidentalNotes([{ midi: 60, velocity: 90, startMs: 0, endMs: 10 }])).toEqual([]);
  });
});

describe('clusterOnsets', () => {
  it('groups a rolled chord into one event', () => {
    const events = clusterOnsets(
      played([
        [60, 0, 1],
        [64, 0.05, 1],
        [67, 0.1, 1],
      ]),
      60,
    );
    expect(events).toHaveLength(1);
    expect(events[0].timeMs).toBe(0);
  });

  it('starts a new event when the same key is struck again', () => {
    const events = clusterOnsets(
      [
        { midi: 60, velocity: 90, startMs: 0, endMs: 20 },
        { midi: 60, velocity: 90, startMs: 30, endMs: 200 },
      ],
      60,
    );
    expect(events).toHaveLength(2);
  });
});

describe('fitTimeMap', () => {
  const beats = [0, 1, 1.5, 2, 3, 3.5, 4, 5, 6, 7];

  it('recovers a constant lag', () => {
    const map = fitTimeMap(
      beats.map((b) => b * Q + 100),
      Q,
      0.25,
      timingSigma(Q),
      true,
    );
    // The prior towards a small lag pulls it a little; well within a 16th (125ms).
    expect(Math.abs(map.offsetMs - 100)).toBeLessThanOrEqual(15);
    expect(Math.abs(map.beatMs - Q)).toBeLessThanOrEqual(5);
  });
});

describe('quantizePerformance', () => {
  it('follows a take played 3% slower than the click', () => {
    const beats = Array.from({ length: 24 }, (_, i) => i * 0.5);
    const slow = beats.map((b, i) => ({
      midi: 60 + (i % 5),
      velocity: 90,
      startMs: b * Q * 1.03,
      endMs: (b + 0.45) * Q * 1.03,
    }));
    const result = quantizePerformance(slow, { quarterMs: Q });
    expect(result.notes.map((n) => n.onset)).toEqual(beats);
    expect(result.notes.every((n) => n.duration === 0.5)).toBe(true);
  });

  it('writes staccato quarters as quarters, not shorter notes and rests', () => {
    expect(
      summary(
        played([
          [60, 0, 0.5],
          [62, 1, 1.5],
          [64, 2, 2.5],
          [65, 3, 3.5],
        ]),
      ),
    ).toEqual([
      [60, 0, 1, 0],
      [62, 1, 1, 0],
      [64, 2, 1, 0],
      [65, 3, 1, 0],
    ]);
  });

  it('writes a clear silence from a legato player as a rest', () => {
    // A legato player (keys held 95%) leaves half a beat out: an eighth and an eighth rest.
    expect(
      summary(
        played([
          [60, 0, 0.95],
          [62, 1, 1.475],
          [64, 2, 2.95],
          [65, 3, 3.95],
        ]),
      ),
    ).toEqual([
      [60, 0, 1, 0],
      [62, 1, 0.5, 0],
      [64, 2, 1, 0],
      [65, 3, 1, 0],
    ]);
  });

  it('places a whole take played late against the click on the beat', () => {
    const late = played([
      [60, 0, 0.9],
      [62, 1, 1.9],
      [64, 2, 2.4],
      [65, 2.5, 2.9],
      [67, 3, 3.9],
    ]).map((n) => ({ ...n, startMs: n.startMs + 110, endMs: n.endMs + 110 }));

    expect(summary(late).map(([midi, onset]) => [midi, onset])).toEqual([
      [60, 0],
      [62, 1],
      [64, 2],
      [65, 2.5],
      [67, 3],
    ]);
  });

  it('recognises eighth-note triplets', () => {
    const result = quantizePerformance(
      played([
        [60, 0, 0.9],
        [62, 1, 1.3],
        [64, 1 + 1 / 3, 1.63],
        [65, 1 + 2 / 3, 1.97],
        [67, 2, 3.9],
      ]),
      { quarterMs: Q },
    );
    expect(result.notes.map((n) => Number(n.onset.toFixed(3)))).toEqual([0, 1, 1.333, 1.667, 2]);
    expect([...result.tripletBeats]).toEqual([1]);
  });

  it('does not read a single late eighth as a triplet', () => {
    const result = quantizePerformance(
      played([
        [60, 0, 0.45],
        [62, 0.58, 0.95],
        [64, 1, 1.9],
      ]),
      { quarterMs: Q },
    );
    expect(result.notes.map((n) => n.onset)).toEqual([0, 0.5, 1]);
    expect(result.tripletBeats.size).toBe(0);
  });

  it('can be told not to use triplets', () => {
    const result = quantizePerformance(
      played([
        [62, 1, 1.3],
        [64, 1 + 1 / 3, 1.63],
        [65, 1 + 2 / 3, 1.97],
      ]),
      { quarterMs: Q, allowTriplets: false },
    );
    expect(result.tripletBeats.size).toBe(0);
  });

  it('puts a note held under a moving melody in a second voice', () => {
    expect(
      summary(
        played([
          [48, 0, 3.9],
          [64, 0, 0.9],
          [65, 1, 1.9],
          [67, 2, 2.9],
          [64, 3, 3.9],
        ]),
      ),
    ).toEqual([
      [48, 0, 4, 1],
      [64, 0, 1, 0],
      [65, 1, 1, 0],
      [67, 2, 1, 0],
      [64, 3, 1, 0],
    ]);
  });

  it('keeps a lone late note in a quarter-note melody on the beat', () => {
    const notes = played([
      [60, 0, 0.9],
      [62, 1, 1.9],
      [64, 2, 2.9],
      [65, 3, 3.9],
      [67, 4.2, 4.9],
      [65, 5, 5.9],
      [64, 6, 6.9],
      [62, 7, 7.9],
    ]);
    expect(summary(notes).map(([, onset]) => onset)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('recognises quarter-note triplets across two beats', () => {
    const result = quantizePerformance(
      played([
        [60, 0, 0.6],
        [62, 2 / 3, 1.27],
        [64, 4 / 3, 1.93],
        [65, 2, 3.9],
      ]),
      { quarterMs: Q },
    );
    expect(result.notes.map((n) => Number(n.onset.toFixed(3)))).toEqual([0, 0.667, 1.333, 2]);
  });

  it('ends the last note at its barline when the final key is held on', () => {
    const notes = played([
      [60, 0, 0.9],
      [62, 1, 1.9],
      [64, 2, 2.9],
      [65, 3, 4.4],
    ]);
    const result = quantizePerformance(notes, { quarterMs: Q, measureStarts: [0, 4, 8] });
    expect(result.notes[3]).toMatchObject({ onset: 3, duration: 1 });
  });

  it('treats a quarter on the second eighth-group of 6/8 as on the beat', () => {
    // 6/8: beats every dotted quarter. Staccato touch throughout.
    const notes = played([
      [60, 0, 0.5],
      [64, 1, 1.25],
      [67, 1.5, 2],
      [64, 2.5, 2.75],
      [65, 3, 3.75],
      [64, 4.5, 5.2],
    ]);
    const result = quantizePerformance(notes, {
      quarterMs: Q,
      measureStarts: [0, 3, 6],
      beats: [0, 1.5, 3, 4.5, 6],
    });
    expect(result.notes.map((n) => [n.onset, n.duration])).toEqual([
      [0, 1],
      [1, 0.5],
      [1.5, 1],
      [2.5, 0.5],
      [3, 1.5],
      [4.5, 1.5],
    ]);
  });

  it('keeps a note played just before the downbeat, and drops count-in noodling', () => {
    expect(
      summary(
        played([
          [55, -2, -1.5],
          [60, -0.06, 0.9],
          [62, 1, 1.9],
        ]),
      ).map(([midi, onset]) => [midi, onset]),
    ).toEqual([
      [60, 0],
      [62, 1],
    ]);
  });
});
