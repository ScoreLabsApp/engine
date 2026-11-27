import {
  Accidental,
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  NoteheadShape,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { noteheadExtents } from '../../rendering/glyphs/NoteGlyphs';

/**
 * An accidental in one voice clears the heads of the others sounding with it.
 *
 * Fauré's *Libera me*: the alto's natural was placed from its own crotchet alone, and the
 * soprano's semibreves over it — wider than a crotchet — reached into the sign.
 */
describe('accidental beside another voice', () => {
  const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
  const alto = () => [
    new NoteSet([new Note(Duration.Quarter, new Pitch(68)).withAccidental(Accidental.Natural)]),
  ];

  /** How far the sign's centre stands left of the leftmost head sounding with it. */
  const clearance = (voices: NoteSet[][]) => {
    const staff = new Staff(Clef.Treble, [new Measure(voices)]);
    const score = new Score('Voices', '', { fifths: 0 }, [new Part('Choir', [staff])]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const heads =
      layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0].noteLayouts.flatMap(
        (nl) => nl.noteheadLayouts,
      );
    const sign = heads.find((nh) => nh.accidentalX !== undefined)!;
    const leftmost = Math.min(
      ...heads.map(
        (nh) =>
          nh.x +
          noteheadExtents(nh.note.duration, nh.note.notehead ?? NoteheadShape.Normal, ls).left,
      ),
    );
    return leftmost - sign.accidentalX!;
  };

  it('stands as far from a wider head in the other voice as from its own', () => {
    const soprano = [
      new NoteSet([
        new Note(Duration.Whole, new Pitch(71)),
        new Note(Duration.Whole, new Pitch(74)),
      ]),
    ];

    expect(clearance([soprano, alto()])).toBeCloseTo(clearance([alto()]), 5);
  });
});
