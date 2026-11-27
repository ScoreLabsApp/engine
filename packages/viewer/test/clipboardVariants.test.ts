import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import {
  itemsCovered,
  lengthOf,
  measureSequences,
  pasteSequence,
  scaleNoteSets,
} from '../src/utils/clipboardVariants';

const note = (name: string, duration: Duration, dotCount = 0) =>
  new NoteSet([new Note(duration, Pitch.fromNoteName(name, 5), false, dotCount)]);
const rest = (duration = Duration.Quarter) => new NoteSet([new Note(duration, undefined, true)]);

function scoreOf(bars: NoteSet[][]): Score {
  return new Score('t', 'c', { fifths: 0 }, [
    new Part('P', [
      new Staff(
        Clef.Treble,
        bars.map((b) => new Measure([b])),
      ),
    ]),
  ]);
}

const at = (measureIndex: number, noteIndex: number) => ({
  partIndex: 0,
  staffIndex: 0,
  measureIndex,
  noteIndex,
  voiceIndex: 0,
});

const shape = (score: Score, m: number) =>
  score.parts[0].staves[0].measures[m].voices[0].map(
    (ns) =>
      `${ns.isRest ? 'r' : ns.notes[0].pitch!.getNoteName()}:${ns.duration}${ns.dotCount ? '.' : ''}${ns.notes[0].tie ? '~' : ''}`,
  );

describe('scaleNoteSets', () => {
  it('halves and doubles every value, keeping dots', () => {
    const run = [note('C', Duration.Eighth), note('D', Duration.Quarter, 1), rest(Duration.Half)];

    expect(scaleNoteSets(run, 'half')!.map((n) => [n.duration, n.dotCount])).toEqual([
      [Duration.Sixteenth, 0],
      [Duration.Eighth, 1],
      [Duration.Quarter, 0],
    ]);
    expect(scaleNoteSets(run, 'double')!.map((n) => [n.duration, n.dotCount])).toEqual([
      [Duration.Quarter, 0],
      [Duration.Half, 1],
      [Duration.Whole, 0],
    ]);
  });

  it('writes a doubled whole note as a breve', () => {
    const doubled = scaleNoteSets([note('C', Duration.Whole)], 'double')!;

    expect(doubled.map((n) => [n.duration, !!n.notes[0].tie])).toEqual([[Duration.Breve, false]]);
  });

  it('writes a doubled breve note as two tied breves', () => {
    const doubled = scaleNoteSets([note('C', Duration.Breve)], 'double')!;

    expect(doubled.map((n) => [n.duration, !!n.notes[0].tie])).toEqual([
      [Duration.Breve, true],
      [Duration.Breve, false],
    ]);
  });

  it('refuses to halve the shortest value', () => {
    expect(scaleNoteSets([note('C', Duration.TwoHundredFiftySixth)], 'half')).toBeNull();
  });
});

describe('pasteSequence', () => {
  const bar = () => [rest(), rest(), rest(), rest()];

  it('writes a halved run into the bar', () => {
    const run = scaleNoteSets([note('C', Duration.Quarter), note('D', Duration.Quarter)], 'half')!;
    const { score } = pasteSequence(scoreOf([bar()]), at(0, 0), run);

    expect(shape(score, 0).slice(0, 2)).toEqual(['C:eighth', 'D:eighth']);
  });

  it('ties a doubled run over the barline', () => {
    const run = scaleNoteSets(
      [note('C', Duration.Quarter), note('D', Duration.Quarter)],
      'double',
    )!;
    const { score } = pasteSequence(scoreOf([bar(), bar()]), at(0, 3), run);

    expect(shape(score, 0)[3]).toBe('C:quarter~');
    expect(shape(score, 1).slice(0, 2)).toEqual(['C:quarter', 'D:half']);
  });
});

describe('swap helpers', () => {
  it('finds the items a paste will write over', () => {
    const score = scoreOf([
      [note('C', Duration.Quarter), note('D', Duration.Quarter), rest(Duration.Half)],
    ]);

    expect(itemsCovered(score, at(0, 0), 2).map((s) => s.noteIndex)).toEqual([0, 1]);
    expect(itemsCovered(score, at(0, 1), 1.5).map((s) => s.noteIndex)).toEqual([1, 2]);
  });

  it('measures the clipboard in quarter notes', () => {
    expect(lengthOf([note('C', Duration.Half), note('D', Duration.Eighth, 1)])).toBeCloseTo(2.75);
  });

  it('reads copied bars as one run per staff and voice', () => {
    const runs = measureSequences([
      {
        measureIndex: 0,
        staves: [
          {
            partIndex: 0,
            staffIndex: 0,
            staffOrder: 0,
            clefBefore: Clef.Treble,
            measure: new Measure([[note('C', Duration.Whole)]]),
          },
        ],
      },
      {
        measureIndex: 1,
        staves: [
          {
            partIndex: 0,
            staffIndex: 0,
            staffOrder: 0,
            clefBefore: Clef.Treble,
            measure: new Measure([[note('D', Duration.Whole)]]),
          },
        ],
      },
    ]);

    expect(runs).toHaveLength(1);
    expect(runs[0].notes.map((n) => n.notes[0].pitch!.getNoteName())).toEqual(['C', 'D']);
  });
});
