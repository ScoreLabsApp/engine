import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { cursorAfterHistoryStep, sameScoreContent } from '../src/utils/historyCursor';
import { enterNote } from '../src/utils/noteEntry';

const rest = () => new NoteSet([new Note(Duration.Quarter, undefined, true)]);
const c5 = new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName('C', 5))]);

function emptyScore(bars: number): Score {
  return new Score('t', 'c', { fifths: 0 }, [
    new Part('P', [
      new Staff(
        Clef.Treble,
        Array.from({ length: bars }, () => new Measure([[rest(), rest(), rest(), rest()]])),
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

describe('cursorAfterHistoryStep', () => {
  it('puts the cursor back on the note an undo removed', () => {
    let score = emptyScore(1);
    score = enterNote(score, at(0, 0), c5, Duration.Quarter, 0).score;
    const before = score;
    const typed = enterNote(score, at(0, 1), c5, Duration.Quarter, 0);

    // Undo goes from the score with the second note back to the one without it.
    expect(cursorAfterHistoryStep(typed.score, before, [typed.cursor])).toEqual([
      expect.objectContaining({ measureIndex: 0, noteIndex: 1 }),
    ]);
  });

  it('pulls the cursor out of a bar the undo took away', () => {
    const oneBar = emptyScore(1);
    const typed = enterNote(oneBar, at(0, 3), c5, Duration.Quarter, 0);
    expect(typed.cursor.measureIndex).toBe(1);

    const [sel] = cursorAfterHistoryStep(typed.score, oneBar, [typed.cursor]);
    expect(sel).toMatchObject({ measureIndex: 0, noteIndex: 3 });
  });

  it('keeps the selection when the music did not change', () => {
    const score = emptyScore(2);
    const retitled = score.withTitle('New');

    expect(cursorAfterHistoryStep(score, retitled, [at(1, 2)])).toEqual([at(1, 2)]);
  });
});

describe('sameScoreContent', () => {
  it('sees an edit that changed nothing as the same score', () => {
    const score = emptyScore(1);
    const rebuilt = score.replaceNote(0, 0, 0, 0, rest());

    expect(rebuilt).not.toBe(score);
    expect(sameScoreContent(score, rebuilt)).toBe(true);
  });

  it('tells a real edit apart', () => {
    const score = emptyScore(1);

    expect(sameScoreContent(score, enterNote(score, at(0, 0), c5, Duration.Quarter, 0).score)).toBe(
      false,
    );
  });

  it('detects a staff sizeScale change', () => {
    const score = emptyScore(1);
    const scaled = score.withParts([
      score.parts[0].withStaves([score.parts[0].staves[0].withSizeScale(0.75)]),
    ]);
    expect(sameScoreContent(score, scaled)).toBe(false);
  });

  it('detects a staff capo change', () => {
    const score = emptyScore(1);
    const withCapo = score.withParts([
      score.parts[0].withStaves([score.parts[0].staves[0].withCapo(2)]),
    ]);
    expect(sameScoreContent(score, withCapo)).toBe(false);
  });
});
