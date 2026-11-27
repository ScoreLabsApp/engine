import { Clef, Duration, Measure, Note, NoteSet, Part, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { NoteSelection } from '../src/hooks/types';
import { extendSelection } from '../src/utils/extendSelection';

const bar = () => new Measure([[0, 1, 2, 3].map(() => new NoteSet([new Note(Duration.Quarter)]))]);
const score = new Score('t', 'c', { fifths: 0 }, [
  new Part('P', [new Staff(Clef.Treble, [bar(), bar()])]),
]);

const at = (measureIndex: number, noteIndex: number): NoteSelection => ({
  partIndex: 0,
  staffIndex: 0,
  measureIndex,
  noteIndex,
  voiceIndex: 0,
});
const positions = (sel: NoteSelection[]) => sel.map((s) => `${s.measureIndex}:${s.noteIndex}`);

/** Press Shift+Arrow a few times from a single selected note. */
function press(start: NoteSelection, keys: ('left' | 'right')[]) {
  let selection = [start];
  let anchor: NoteSelection | null = null;

  for (const key of keys) {
    const result = extendSelection(score, selection, anchor, key === 'right');
    if (!result) continue;
    selection = result.selection;
    anchor = result.anchor;
  }
  return positions(selection);
}

describe('extendSelection', () => {
  it('grows to the right across a barline', () => {
    expect(press(at(0, 2), ['right', 'right'])).toEqual(['0:2', '0:3', '1:0']);
  });

  it('shrinks back when the opposite arrow is pressed', () => {
    expect(press(at(0, 1), ['right', 'right', 'left'])).toEqual(['0:1', '0:2']);
  });

  it('shrinks a leftward selection with the right arrow', () => {
    expect(press(at(1, 1), ['left', 'left', 'right'])).toEqual(['1:0', '1:1']);
  });

  it('crosses the anchor after shrinking back to it', () => {
    expect(press(at(0, 2), ['right', 'left', 'left'])).toEqual(['0:1', '0:2']);
  });

  it('grows the far end of a selection it did not start', () => {
    const drag = [at(0, 1), at(0, 2)];

    expect(positions(extendSelection(score, drag, null, false)!.selection)).toEqual([
      '0:0',
      '0:1',
      '0:2',
    ]);
    expect(positions(extendSelection(score, drag, null, true)!.selection)).toEqual([
      '0:1',
      '0:2',
      '0:3',
    ]);
  });

  it('stops at the edges of the staff', () => {
    expect(extendSelection(score, [at(0, 0)], null, false)).toBeNull();
    expect(extendSelection(score, [at(1, 3)], null, true)).toBeNull();
  });
});
