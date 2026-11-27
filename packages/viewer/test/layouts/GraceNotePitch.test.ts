import { Clef, Duration, Note, NoteSet, Pitch } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { calculateNoteLayout } from '../../layouts/NoteLayout';

/**
 * A small note is small; it is not in a different place.
 *
 * Grace notes are drawn at 70% and cue notes at 80%, and that scale used to be applied to the
 * staff spacing itself — so the *pitch* shrank along with the notehead. Every small note was
 * pulled toward the middle line by its share of the difference: a grace on the middle line was
 * right, one an octave above it was a space and a half low, and a grace E6 came out below a
 * full-size D6. Ledger lines followed the head, so the group looked internally consistent and
 * sat at the wrong height on the staff, which is why it survived a visual pass.
 */
describe('small notes keep their pitch', () => {
  const ls = 10;
  const staffY = 500;

  function headY(midi: number, kind: 'grace' | 'cue' | 'normal'): number {
    const n = new Note(Duration.Eighth, new Pitch(midi)).copyWith(
      kind === 'grace'
        ? { isGrace: true, grace: { slash: true } }
        : kind === 'cue'
          ? { isCue: true }
          : {},
    );

    return calculateNoteLayout({
      noteSet: new NoteSet([n]),
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
    }).noteheadLayouts[0].y;
  }

  // C4 below the staff, B4 on the middle line, then three rising above it. The middle line is
  // the one pitch the old arithmetic got right, so a test that only looked there saw nothing.
  const PITCHES = [60, 65, 71, 79, 86, 88];

  for (const kind of ['grace', 'cue'] as const) {
    it(`puts a ${kind} note where a full-size note of that pitch goes`, () => {
      for (const midi of PITCHES) {
        expect(headY(midi, kind), `midi ${midi}`).toBeCloseTo(headY(midi, 'normal'), 6);
      }
    });
  }

  it('keeps a grace note above a lower principal', () => {
    // The visible form of the bug: E6 drawn below D6.
    expect(headY(88, 'grace')).toBeLessThan(headY(86, 'normal'));
  });

  it('still scales the note itself', () => {
    // The head and stem must go on shrinking — only the staff position is exempt.
    const grace = calculateNoteLayout({
      noteSet: new NoteSet([
        new Note(Duration.Eighth, new Pitch(71)).copyWith({
          isGrace: true,
          grace: { slash: true },
        }),
      ]),
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
    });
    const normal = calculateNoteLayout({
      noteSet: new NoteSet([new Note(Duration.Eighth, new Pitch(71))]),
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
    });

    const graceStem = Math.abs(grace.stemTopY - grace.stemBottomY);
    const normalStem = Math.abs(normal.stemTopY - normal.stemBottomY);

    expect(graceStem).toBeLessThan(normalStem);
  });
});
