import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  Ornament,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

/**
 * Which side of the staff an ornament is drawn on.
 *
 * Over the note, as a rule — but in two voices the lower voice's marks go on its stem side, under
 * the staff, as its articulations already did. Over the note, Bach's D major Sinfonia had the
 * alto's mordent drawn through the soprano's notehead.
 */
function ornamentBelowStaff(voices: NoteSet[][]): boolean {
  const staff = new Staff(Clef.Treble, [new Measure(voices)]);
  const score = new Score('Ornaments', '', { fifths: 0 }, [new Part('Flute', [staff])]);
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const ctx = document.createElement('canvas').getContext('2d')!;
  const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
  renderer.render(score, layout, 0);

  const middleLine = layout.pages[0].systemLayouts[0].staffLayouts[0].y;
  const ornament = renderer.markingBoxes.find((b) => b.kind === 'ornament');
  expect(ornament).toBeDefined();
  return ornament!.top > middleLine;
}

const note = (midi: number) => new Note(Duration.Whole, new Pitch(midi));

describe('ornament side', () => {
  it('sets a single voice’s ornament over the note', () => {
    expect(ornamentBelowStaff([[new NoteSet([note(69).withOrnament(Ornament.Mordent)])]])).toBe(
      false,
    );
  });

  it('sets the lower voice’s ornament under the staff, on its stem side', () => {
    const soprano = [new NoteSet([note(79)])];
    const alto = [new NoteSet([note(74).withOrnament(Ornament.InvertedMordent)])];

    expect(ornamentBelowStaff([soprano, alto])).toBe(true);
  });

  it('keeps the upper voice’s ornament over the staff', () => {
    const soprano = [new NoteSet([note(79).withOrnament(Ornament.Mordent)])];
    const alto = [new NoteSet([note(74)])];

    expect(ornamentBelowStaff([soprano, alto])).toBe(false);
  });
});
