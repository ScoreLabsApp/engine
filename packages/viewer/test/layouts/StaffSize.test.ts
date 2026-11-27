import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig, scaleLayoutConfig } from '../../layouts';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';

/**
 * Engraving one staff smaller than the score around it.
 *
 * The rule the whole mechanism rests on: everything *inside* a staff scales together, and
 * everything that positions staves relative to each other, or belongs to the page, does not.
 * The other rule, and the one that makes the change safe, is that a staff at the score's own
 * size must come out identical — not equivalent — to what it was before any of this existed.
 */
describe('per-staff size', () => {
  const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);

  const bar = (midi: number) =>
    new Measure([
      [
        new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(midi + 2))]),
        new NoteSet([new Note(Duration.Half, new Pitch(midi + 4))]),
      ],
    ]);

  const twoStaffScore = (scale?: number) =>
    new Score('Sizes', '', { fifths: 0 }, [
      new Part('Cue', [new Staff(Clef.Treble, [bar(72), bar(74)]).withSizeScale(scale)]),
      new Part('Flute', [new Staff(Clef.Treble, [bar(60), bar(62)])]),
    ]);

  const staffLayouts = (score: Score) =>
    calculateScoreLayout(score, config).pages[0].systemLayouts[0].staffLayouts;

  describe('scaleLayoutConfig', () => {
    it('returns the very same object at full size', () => {
      // Identity, not equality: it is what guarantees a score with no scaled staff renders
      // through exactly the code path and the numbers it always did.
      expect(scaleLayoutConfig(config, 1)).toBe(config);
    });

    it('scales the geometry inside a staff', () => {
      const small = scaleLayoutConfig(config, 0.5);

      for (const field of [
        'staffLineSpacing',
        'clefWidth',
        'minNoteSpacing',
        'beamThickness',
        'stemWidth',
        'staffLineWidth',
        'graceNotePadding',
      ] as const) {
        expect(small[field], field).toBeCloseTo(config[field] * 0.5, 6);
      }
    });

    it('leaves the page and the distances between staves alone', () => {
      const small = scaleLayoutConfig(config, 0.5);

      // A cue staff still sits on the same paper, with the same margins, and still needs a
      // normal gap above it — those belong to the score, not to any one staff.
      for (const field of [
        'pageWidth',
        'pageHeight',
        'marginTop',
        'marginLeft',
        'staffMargin',
        'systemMargin',
        'titleHeight',
      ] as const) {
        expect(small[field], field).toBe(config[field]);
      }
    });
  });

  it('gives a scaled staff its own unit and leaves its neighbour at the score size', () => {
    const [cue, flute] = staffLayouts(twoStaffScore(0.7));

    expect(cue.staffLineSpacing).toBeCloseTo(config.staffLineSpacing * 0.7, 6);
    expect(flute.staffLineSpacing).toBe(config.staffLineSpacing);
  });

  it('draws a scaled staff shorter', () => {
    const [cue, flute] = staffLayouts(twoStaffScore(0.7));

    expect(cue.height).toBeCloseTo(flute.height * 0.7, 6);
  });

  it('still aligns onsets across staves of different sizes', () => {
    // The point of a cue staff is to be read against the staff below it. Whatever their sizes,
    // notes that sound together are drawn in the same column.
    const [cue, flute] = staffLayouts(twoStaffScore(0.7));

    const cueOnsets = cue.measureLayouts[0].noteLayouts.map((nl) => nl.x);
    const fluteOnsets = flute.measureLayouts[0].noteLayouts.map((nl) => nl.x);

    expect(cueOnsets).toHaveLength(fluteOnsets.length);
    cueOnsets.forEach((x, i) => expect(x).toBeCloseTo(fluteOnsets[i], 6));
  });

  it('changes nothing at all for a score with no scaled staff', () => {
    const unscaled = staffLayouts(twoStaffScore(undefined));
    const explicitlyFullSize = staffLayouts(twoStaffScore(1));

    for (const i of [0, 1]) {
      expect(unscaled[i].staffLineSpacing).toBe(config.staffLineSpacing);
      expect(explicitlyFullSize[i].staffLineSpacing).toBe(config.staffLineSpacing);
      expect(unscaled[i].height).toBe(explicitlyFullSize[i].height);
      expect(unscaled[i].measureLayouts[0].noteLayouts.map((nl) => nl.x)).toEqual(
        explicitlyFullSize[i].measureLayouts[0].noteLayouts.map((nl) => nl.x),
      );
    }
  });
});
