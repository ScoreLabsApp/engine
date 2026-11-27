import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';

/**
 * Whole-bar rests, through the *whole* layout rather than one measure in isolation.
 *
 * `calculateMeasureLayout` has two paths: a local one, and the system-wide `spacingData` one
 * that the application actually uses. Testing the function directly exercises only the first,
 * which is how a centring bug in the second went unnoticed — the rest sat about a staff space
 * right of centre because the measurement started beyond the generic spacing padding rather
 * than beyond the bar's signature.
 */
describe('whole-bar rest centring, end to end', () => {
  const restBar = () => new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]);
  const noteBar = () =>
    new Measure([
      [
        new NoteSet([new Note(Duration.Quarter, new Pitch(67))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(69))]),
        new NoteSet([new Note(Duration.Half, new Pitch(71))]),
      ],
    ]);

  /** Each bar's rest position against the bar's own span, as laid out for real. */
  function barsOf(measures: Measure[]) {
    const score = new Score('Rests', '', { fifths: 0 }, [
      new Part('Violin', [new Staff(Clef.Treble, measures)]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

    return layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts.map((ml) => ({
      left: ml.x,
      right: ml.x + ml.width - (ml.courtesyConfig?.totalWidth ?? 0),
      restX: ml.noteLayouts.find((nl) => nl.noteSet.isRest)?.x,
    }));
  }

  it('centres the rest between the barlines of an ordinary bar', () => {
    const bars = barsOf([noteBar(), restBar(), noteBar(), restBar()]);

    for (const bar of bars) {
      if (bar.restX === undefined) continue;
      expect(bar.restX).toBeCloseTo((bar.left + bar.right) / 2, 4);
    }
  });

  it('finds a rest to check in this fixture', () => {
    // Guards the loop above from passing vacuously.
    expect(barsOf([noteBar(), restBar()]).filter((b) => b.restX !== undefined)).toHaveLength(1);
  });

  it('does not sit right of centre', () => {
    // The specific symptom: measuring from beyond the header pushed it toward the next bar.
    const [, rest] = barsOf([noteBar(), restBar()]);
    const centre = (rest.left + rest.right) / 2;

    expect(rest.restX!).toBeLessThanOrEqual(centre + 0.001);
  });

  it('centres the opening bar of a system too, past its clef and key signature', () => {
    // Bar 1 carries the clef and time signature in the pre-measure, ahead of its own x, so it
    // is centred like any other bar.
    const [first] = barsOf([restBar(), noteBar()]);
    expect(first.restX).toBeCloseTo((first.left + first.right) / 2, 4);
  });
});
