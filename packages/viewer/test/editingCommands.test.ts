import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import {
  addIntervalAbove,
  extendSelectionByBar,
  filterSelection,
  goToBar,
  nextBar,
  previousBar,
  removeRange,
  scoreEnd,
  selectSimilar,
  tupletNormal,
} from '../src/utils/editingCommands';
import {
  copyMeasureColumns,
  isMeasureLevelSelection,
  pasteMeasureColumns,
} from '../src/utils/measureClipboard';

const q = (name: string, octave: number) =>
  new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName(name, octave))]);
const rest = () => new NoteSet([new Note(Duration.Quarter, undefined, true)]);

/** Bars of "C D r E"-style strings: a letter is a quarter note in octave 5, "r" a quarter rest. */
function scoreOf(...bars: string[]): Score {
  return new Score('t', 'c', { fifths: 0 }, [
    new Part('P', [
      new Staff(
        Clef.Treble,
        bars.map((b) => new Measure([b.split(' ').map((t) => (t === 'r' ? rest() : q(t, 5)))])),
      ),
    ]),
  ]);
}

const at = (measureIndex: number, noteIndex: number, voiceIndex = 0) => ({
  partIndex: 0,
  staffIndex: 0,
  measureIndex,
  noteIndex,
  voiceIndex,
});

const pos = (sels: { measureIndex: number; noteIndex: number }[]) =>
  sels.map((s) => `${s.measureIndex}.${s.noteIndex}`);

const letters = (score: Score, m: number) =>
  score.parts[0].staves[0].measures[m].voices[0]
    .map((ns) => (ns.isRest ? 'r' : ns.notes[0].pitch!.getNoteName()))
    .join(' ');

describe('bar navigation', () => {
  const score = scoreOf('C D E F', 'G A B C', 'D E F G');

  it('jumps to the next bar and stops at the end', () => {
    expect(nextBar(score, at(0, 2))).toMatchObject({ measureIndex: 1, noteIndex: 0 });
    expect(nextBar(score, at(2, 1))).toMatchObject({ measureIndex: 2, noteIndex: 3 });
  });

  it('goes to the start of the bar first, then to the previous bar', () => {
    expect(previousBar(score, at(1, 2))).toMatchObject({ measureIndex: 1, noteIndex: 0 });
    expect(previousBar(score, at(1, 0))).toMatchObject({ measureIndex: 0, noteIndex: 0 });
  });

  it('finds the last item of the score', () => {
    expect(scoreEnd(score, at(0, 0))).toMatchObject({ measureIndex: 2, noteIndex: 3 });
  });

  it('goes to a printed bar number, clamped into the score', () => {
    expect(goToBar(score, at(0, 2), 2)).toMatchObject({ measureIndex: 1, noteIndex: 0 });
    expect(goToBar(score, at(0, 0), 99)).toMatchObject({ measureIndex: 2 });
    expect(goToBar(score, at(1, 0), 0)).toMatchObject({ measureIndex: 0 });
  });

  it('extends to the end of the bar, then the next bar, and back', () => {
    const one = extendSelectionByBar(score, [at(0, 1)], null, true)!;
    expect(pos(one.selection)).toEqual(['0.1', '0.2', '0.3']);

    const two = extendSelectionByBar(score, one.selection, one.anchor, true)!;
    expect(pos(two.selection)).toEqual(['0.1', '0.2', '0.3', '1.0', '1.1', '1.2', '1.3']);

    const back = extendSelectionByBar(score, two.selection, two.anchor, false)!;
    expect(pos(back.selection)).toEqual(['0.1', '0.2', '0.3', '1.0']);
  });
});

describe('bar range on a two-voice staff', () => {
  // A drum bar: hands in voice 1 (four hits), feet in voice 2 (two kicks).
  const hands = () => [q('G', 5), q('C', 5), q('G', 5), q('C', 5)];
  const feet = () => [
    new NoteSet([new Note(Duration.Half, Pitch.fromNoteName('F', 4))]),
    new NoteSet([new Note(Duration.Half, Pitch.fromNoteName('F', 4))]),
  ];
  const score = new Score('t', 'c', { fifths: 0 }, [
    new Part('Drums', [
      new Staff(Clef.Treble, [new Measure([hands(), feet()]), new Measure([hands(), feet()])]),
    ]),
  ]);

  it('takes the other voices of every bar it covers whole', () => {
    const one = extendSelectionByBar(score, [at(0, 0)], null, true)!;
    const voices = one.selection.map((s) => `${s.measureIndex}.${s.noteIndex}v${s.voiceIndex}`);
    expect(voices).toEqual(['0.0v0', '0.1v0', '0.2v0', '0.3v0', '0.0v1', '0.1v1']);
    expect(isMeasureLevelSelection(score, one.selection, false)).toBe(true);
  });

  it('keeps walking the voice it started in', () => {
    const one = extendSelectionByBar(score, [at(0, 0)], null, true)!;
    const two = extendSelectionByBar(score, one.selection, one.anchor, true)!;
    expect(two.selection.filter((s) => s.voiceIndex === 0)).toHaveLength(8);
    expect(two.selection.filter((s) => s.voiceIndex === 1)).toHaveLength(4);
  });

  it('copies the kick along with the hands when a bar is pasted', () => {
    const groove = new Score('t', 'c', { fifths: 0 }, [
      new Part('Drums', [
        new Staff(Clef.Treble, [
          new Measure([hands(), feet()]),
          new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]),
        ]),
      ]),
    ]);
    const bar = extendSelectionByBar(groove, [at(0, 0)], null, true)!;
    // As the editor's copy does: whole bars are copied as bars, anything less as loose notes
    // (which would leave voice 2 behind).
    expect(isMeasureLevelSelection(groove, bar.selection, false)).toBe(true);
    const columns = copyMeasureColumns(groove, bar.selection, false);
    const pasted = pasteMeasureColumns(groove, columns, {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 1,
    });
    const voices = pasted.score.parts[0].staves[0].measures[1].voices;
    expect(voices[0].filter((ns) => !ns.isRest)).toHaveLength(4);
    expect(voices[1].filter((ns) => !ns.isRest)).toHaveLength(2);
  });

  it('leaves a part-bar selection in its own voice', () => {
    const back = extendSelectionByBar(score, [at(0, 2)], null, false)!;
    expect(back.selection.every((s) => s.voiceIndex === 0)).toBe(true);
  });
});

describe('selection', () => {
  const score = scoreOf('C r E r', 'r A B r');

  it('selects similar on the staff', () => {
    expect(pos(selectSimilar(score, [at(0, 0)]))).toEqual(['0.0', '0.2', '1.1', '1.2']);
    expect(pos(selectSimilar(score, [at(0, 1)]))).toEqual(['0.1', '0.3', '1.0', '1.3']);
  });

  it('filters to notes or to a voice', () => {
    const all = [at(0, 0), at(0, 1), at(0, 2), at(0, 3)];

    expect(pos(filterSelection(score, all, { kind: 'note' }))).toEqual(['0.0', '0.2']);
    expect(filterSelection(score, all, { voiceIndex: 1 })).toEqual([]);
  });
});

describe('editing', () => {
  it('removes a range and pulls the rest of the bar back', () => {
    const { score, cursor } = removeRange(scoreOf('C D E F', 'G A B C'), [at(0, 1), at(0, 2)]);

    expect(letters(score, 0).startsWith('C F')).toBe(true);
    expect(
      letters(score, 0)
        .split(' ')
        .slice(2)
        .every((t) => t === 'r'),
    ).toBe(true);
    expect(letters(score, 1)).toBe('G A B C');
    expect(cursor).toMatchObject({ measureIndex: 0, noteIndex: 1 });
  });

  it('adds an interval above the top note, spelt in the key', () => {
    const third = addIntervalAbove(q('D', 5), 3);
    expect(third.notes.map((n) => n.pitch!.getNoteName() + n.pitch!.getOctave())).toEqual([
      'D5',
      'F5',
    ]);

    const inD = addIntervalAbove(q('D', 5), 3, { fifths: 2 });
    expect(inD.notes[1].pitch!.midiNumber).toBe(78); // F sharp
  });

  it('knows the usual tuplet ratios', () => {
    expect(tupletNormal(3)).toBe(2);
    expect(tupletNormal(5)).toBe(4);
    expect(tupletNormal(2)).toBe(3);
  });
});
