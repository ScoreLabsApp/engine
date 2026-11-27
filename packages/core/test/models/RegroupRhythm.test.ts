import { describe, expect, it } from 'vitest';

import { Measure, metricPulseBoundaries } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Pitch } from '../../src/models/Pitch.js';
import { Articulation } from '../../src/types/Articulation.js';
import { Duration } from '../../src/types/Duration.js';
import { TimeSignature } from '../../src/types/TimeSignature.js';

/**
 * `RUL-N1`: *Behind Bars* writes rhythm so the beat can be seen — a note that starts off the
 * beat and runs over the next one is two notes tied at it, and the middle of a bar of four is
 * never hidden. `RUL-B1` breaks secondary beams at the same beats, which is why the pulse
 * itself is tested here too.
 */

const G4 = () => new Pitch(67);
const note = (d: Duration, dots = 0) => new NoteSet([new Note(d, G4(), false, dots)]);
const rest = (d: Duration) => new NoteSet([new Note(d, undefined, true)]);
const FOUR: TimeSignature = { beats: 4, beatType: 4 };
const SIX_EIGHT: TimeSignature = { beats: 6, beatType: 8 };

/** The voice as [value, dots, tie] triples, the shape a reader sees. */
function spelled(measure: Measure, voice = 0) {
  return measure.voices[voice].map((ns) => {
    const spans = ns.notes[0].tieSpans.map((t) => t.placement).join('');
    return `${ns.isRest ? 'r' : ''}${ns.duration}${'.'.repeat(ns.dotCount)}${spans ? `~${spans}` : ''}`;
  });
}

describe('metricPulseBoundaries', () => {
  it('counts crotchets in 4/4 and minims in 2/2', () => {
    expect(metricPulseBoundaries(FOUR)).toEqual([1, 2, 3, 4]);
    expect(metricPulseBoundaries({ beats: 2, beatType: 2 })).toEqual([2, 4]);
  });

  it('counts dotted beats in compound time, and 3/8 as one', () => {
    expect(metricPulseBoundaries(SIX_EIGHT)).toEqual([1.5, 3]);
    expect(metricPulseBoundaries({ beats: 3, beatType: 8 })).toEqual([1.5]);
  });

  it('follows an irregular grouping', () => {
    expect(metricPulseBoundaries({ beats: 7, beatType: 8 })).toEqual([1, 2, 3.5]);
    expect(metricPulseBoundaries({ beats: 5, beatType: 8, beatGroups: [2, 3] })).toEqual([1, 2.5]);
  });
});

describe('Measure.regroupRhythm', () => {
  it('keeps a minim on the second beat of 4/4 — an accepted syncopation', () => {
    const bar = new Measure([
      [note(Duration.Quarter), note(Duration.Half), note(Duration.Quarter)],
    ]);
    expect(bar.regroupRhythm(FOUR)).toBe(bar);
  });

  it('keeps ♪ ♩ ♪ inside half a bar', () => {
    const bar = new Measure([
      [note(Duration.Eighth), note(Duration.Quarter), note(Duration.Eighth), note(Duration.Half)],
    ]);
    expect(bar.regroupRhythm(FOUR)).toBe(bar);
  });

  it('never hides the middle of a bar of four', () => {
    // A dotted minim from beat two runs through beat three.
    const bar = new Measure([[note(Duration.Quarter), note(Duration.Half, 1)]]);
    expect(spelled(bar.regroupRhythm(FOUR))).toEqual(['quarter', 'quarter~start', 'half~stop']);
  });

  it('ties a note that starts off the beat at the beat it crosses', () => {
    const bar = new Measure([
      [note(Duration.Eighth), note(Duration.Quarter, 1), note(Duration.Half)],
    ]);
    expect(spelled(bar.regroupRhythm(FOUR))).toEqual([
      'eighth',
      'eighth~start',
      'quarter~stop',
      'half',
    ]);
  });

  it('shows the dotted beat in compound time', () => {
    // 6/8: two quavers, then a crotchet from the third quaver across the middle of the bar.
    const bar = new Measure([
      [
        note(Duration.Eighth),
        note(Duration.Eighth),
        note(Duration.Quarter),
        note(Duration.Quarter),
      ],
    ]);
    expect(spelled(bar.regroupRhythm(SIX_EIGHT))).toEqual([
      'eighth',
      'eighth',
      'eighth~start',
      'eighth~stop',
      'quarter',
    ]);
  });

  it('keeps the attack’s marks on the first note and hands a closing slur to the last', () => {
    const attack = new NoteSet([
      new Note(Duration.Half, G4(), false, 1).copyWith({
        articulations: [Articulation.Accent],
        slurs: [{ placement: 'stop', number: 1 }],
      }),
    ]);
    const bar = new Measure([[note(Duration.Quarter), attack]]);
    const [, first, last] = bar.regroupRhythm(FOUR).voices[0];

    expect(first.notes[0].articulations).toEqual([Articulation.Accent]);
    expect(first.notes[0].slurs).toEqual([]);
    expect(last.notes[0].articulations).toEqual([]);
    expect(last.notes[0].slurs).toEqual([{ placement: 'stop', number: 1 }]);
  });

  it('carries a tie the note already had on into its last piece', () => {
    const tiedOn = new NoteSet([
      new Note(Duration.Half, G4(), false, 1).copyWith({
        tie: true,
        tieSpans: [{ placement: 'start', number: 1 }],
      }),
    ]);
    const bar = new Measure([[note(Duration.Quarter), tiedOn]]);
    expect(spelled(bar.regroupRhythm(FOUR))).toEqual(['quarter', 'quarter~start', 'half~continue']);
  });

  it('leaves an unmetered bar and a tuplet alone', () => {
    const unmetered = new Measure([[note(Duration.Quarter), note(Duration.Half, 1)]]).withUnmetered(
      true,
    );
    expect(unmetered.regroupRhythm(FOUR)).toBe(unmetered);

    const triplet = new Measure([
      [
        note(Duration.Quarter).withTuplet({ actual: 3, normal: 2, type: 'start' }),
        note(Duration.Quarter).withTuplet({ actual: 3, normal: 2, type: 'middle' }),
        note(Duration.Quarter).withTuplet({ actual: 3, normal: 2, type: 'stop' }),
        note(Duration.Half),
      ],
    ]);
    expect(triplet.regroupRhythm(FOUR)).toBe(triplet);
  });

  it('does not change what sounds: the bar is as long as before', () => {
    const bar = new Measure([
      [note(Duration.Eighth), note(Duration.Quarter, 1), rest(Duration.Half)],
    ]);
    const total = (m: Measure) => m.voices[0].reduce((s, ns) => s + ns.getDurationValue(), 0);
    expect(total(bar.regroupRhythm(FOUR))).toBeCloseTo(total(bar));
  });
});
