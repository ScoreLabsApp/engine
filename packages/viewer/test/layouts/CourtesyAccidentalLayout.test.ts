import {
  Accidental,
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, LayoutConfig } from '../../layouts/LayoutConfig';
import { accidentalDisplayOf } from '../../layouts/NoteLayout';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';

/**
 * `RUL-A1`, through the layout: a courtesy sign is printed, set in parentheses, and paid for
 * in the bar's width — and only when the score asks for it.
 */
const q = (midi: number, step: number, alter: number) =>
  new NoteSet([new Note(Duration.Quarter, new Pitch(midi, step, alter, 4))]);

const F_SHARP = () => q(66, 3, 1);
const F = () => q(65, 3, 0);
const G = () => q(67, 4, 0);

function secondBarF(config: LayoutConfig) {
  const score = new Score('Courtesy', '', { fifths: 0 }, [
    new Part('Violin', [
      new Staff(Clef.Treble, [
        new Measure([[F_SHARP(), G(), G(), G()]]),
        new Measure([[F(), G(), G(), G()]]),
      ]),
    ]),
  ]);
  const layout = calculateScoreLayout(score, config);
  const bar = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[1];
  return bar.voiceLayouts[0][0].noteheadLayouts[0];
}

describe('courtesy accidentals in the layout', () => {
  it('prints none by default', () => {
    const head = secondBarF(DEFAULT_LAYOUT_CONFIG);
    expect(head.resolvedAccidental).toBeNull();
    expect(head.courtesyAccidental).toBeFalsy();
  });

  it('prints a natural in parentheses in the bar after the sharp', () => {
    const head = secondBarF({ ...DEFAULT_LAYOUT_CONFIG, courtesyAccidentals: 'nextBar' });
    expect(head.resolvedAccidental).toBe(Accidental.Natural);
    expect(head.courtesyAccidental).toBe(true);
    expect(head.accidentalX).toBeDefined();
    expect(accidentalDisplayOf(head)).toMatchObject({ parenthesized: true });
  });
});
