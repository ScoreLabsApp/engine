import {
  BarlineStyle,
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

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { condenseMultiMeasureRests, multiRestRuns } from '../../layouts/MultiRestLayout';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';

/**
 * `RUL-M1`: a multi-bar rest shows a run of empty bars and is broken wherever something
 * happens in it. The model keeps every bar.
 */
const empty = () => new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]);
const played = () => new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(67))])]]);

function scoreOf(measures: Measure[], second?: Measure[]) {
  const parts = [new Part('Horn', [new Staff(Clef.Treble, measures)])];
  if (second) parts.push(new Part('Tuba', [new Staff(Clef.Bass, second)]));
  return new Score('Tacet', '', { fifths: 0 }, parts);
}

const runsOf = (score: Score, partIndices?: number[]) =>
  multiRestRuns(
    score.parts.filter((_, i) => !partIndices || partIndices.includes(i)).flatMap((p) => p.staves),
    score.measureMetadata,
    score.getMeasureCount(),
  );

describe('multiRestRuns', () => {
  it('finds a run of empty bars between music', () => {
    const score = scoreOf([played(), empty(), empty(), empty(), empty(), played()]);
    expect(runsOf(score)).toEqual([{ start: 1, count: 4 }]);
  });

  it('leaves a single empty bar as a bar', () => {
    const score = scoreOf([played(), empty(), played()]);
    expect(runsOf(score)).toEqual([]);
  });

  it('breaks the run at a rehearsal mark', () => {
    const score = scoreOf([
      played(),
      empty(),
      empty(),
      empty(),
      empty(),
      played(),
    ]).withMeasureMetadata(3, { rehearsalMark: 'B' });
    expect(runsOf(score)).toEqual([
      { start: 1, count: 2 },
      { start: 3, count: 2 },
    ]);
  });

  it('breaks the run after a double barline', () => {
    const bars = [played(), empty(), empty(), empty(), empty(), played()];
    bars[2] = bars[2].withBarlineStyle(BarlineStyle.Double);
    expect(runsOf(scoreOf(bars))).toEqual([
      { start: 1, count: 2 },
      { start: 3, count: 2 },
    ]);
  });

  it('breaks the run at a key change', () => {
    const bars = [played(), empty(), empty(), empty(), empty(), played()];
    bars[3] = bars[3].withKeySignature({ fifths: 2 });
    expect(runsOf(scoreOf(bars))).toEqual([
      { start: 1, count: 2 },
      { start: 3, count: 2 },
    ]);
  });

  it('does not condense the unwritten bars at the end of an unfinished score', () => {
    const score = scoreOf([played(), empty(), empty(), empty()]);
    expect(runsOf(score)).toEqual([]);
  });

  it('only condenses bars that are empty on every staff shown', () => {
    const horn = [played(), empty(), empty(), empty(), played()];
    const tuba = [played(), played(), empty(), empty(), played()];
    const score = scoreOf(horn, tuba);

    expect(runsOf(score)).toEqual([{ start: 2, count: 2 }]);
    // The horn part on its own is silent for all three.
    expect(runsOf(score, [0])).toEqual([{ start: 1, count: 3 }]);
  });
});

describe('condensed multi-bar rests in the layout', () => {
  const bars = () => [played(), empty(), empty(), empty(), empty(), played()];

  it('lays the run out as one bar carrying the count, when the score asks for it', () => {
    const score = scoreOf(bars());
    const layout = calculateScoreLayout(score, {
      ...DEFAULT_LAYOUT_CONFIG,
      groupMultiMeasureRests: true,
    });
    const staff = layout.pages[0].systemLayouts[0].staffLayouts[0];
    const counts = staff.measureLayouts.map((ml) => ml.measure.multiMeasureRestCount);

    expect(counts).toContain(4);
  });

  it('leaves every bar as it was when it does not', () => {
    const layout = calculateScoreLayout(scoreOf(bars()), DEFAULT_LAYOUT_CONFIG);
    const staff = layout.pages[0].systemLayouts[0].staffLayouts[0];
    expect(staff.measureLayouts.some((ml) => ml.measure.multiMeasureRestCount)).toBe(false);
  });

  it('changes nothing in the model', () => {
    const score = scoreOf(bars());
    const condensed = condenseMultiMeasureRests(score);
    expect(condensed).not.toBe(score);
    expect(score.parts[0].staves[0].measures[1].multiMeasureRestCount).toBeUndefined();
    expect(condensed.parts[0].staves[0].measures[1].multiMeasureRestCount).toBe(4);
  });

  it('gives the bars under a rest no width when a system holds nothing but rests', () => {
    // Two runs broken by a tempo change, then a system break: the first system is all rest.
    // With no elastic weight to share, its surplus used to go to every bar evenly, so the
    // covered bars were drawn as a stack of thin bars beside each rest.
    const score = scoreOf([...Array.from({ length: 22 }, empty), played(), played()])
      .withMeasureMetadata(4, { tempo: { bpm: 120, duration: Duration.Quarter } })
      .withMeasureMetadata(21, { systemBreak: true });
    const layout = calculateScoreLayout(score, {
      ...DEFAULT_LAYOUT_CONFIG,
      groupMultiMeasureRests: true,
    });
    const staff = layout.pages[0].systemLayouts[0].staffLayouts[0];
    const drawn = staff.measureLayouts.filter((ml) => ml.width > 0);

    expect(drawn.map((ml) => [ml.measureIndex, ml.measure.multiMeasureRestCount])).toEqual([
      [0, 4],
      [4, 18],
    ]);
    const last = drawn[drawn.length - 1];
    expect(last.x + last.width).toBeGreaterThan(DEFAULT_LAYOUT_CONFIG.pageWidth / 2);
  });

  it('does not start a run under a multi-bar rest written into the score', () => {
    // A written three-bar rest over bars 1–3 with bar 4 empty too: the condensed run used to
    // start at bar 2, under the written rest, and bar 4 vanished from the page.
    const measures = [played(), empty(), empty(), empty(), empty(), played(), played()];
    measures[1] = empty().withMultiMeasureRestCount(3);
    const score = scoreOf(measures);

    expect(runsOf(score)).toEqual([]);
    const layout = calculateScoreLayout(score, {
      ...DEFAULT_LAYOUT_CONFIG,
      groupMultiMeasureRests: true,
    });
    const shown = layout.pages
      .flatMap((p) => p.systemLayouts)
      .flatMap((sys) => sys.staffLayouts[0].measureLayouts)
      .filter((ml) => ml.width > 0)
      .map((ml) => ml.measureIndex);
    expect(shown).toEqual([0, 1, 4, 5, 6]);
  });

  it('sets a rest wider than a narrow line on one system, not one per bar', () => {
    const score = scoreOf([...Array.from({ length: 40 }, empty), played(), played()]);
    const layout = calculateScoreLayout(score, {
      ...DEFAULT_LAYOUT_CONFIG,
      groupMultiMeasureRests: true,
      staffLineSpacing: 10,
      pageWidth: 400,
    });
    const systems = layout.pages.flatMap((p) => p.systemLayouts);

    for (const sys of systems) {
      expect(sys.staffLayouts[0].measureLayouts.some((ml) => ml.width > 0)).toBe(true);
    }
    expect(systems.length).toBeLessThanOrEqual(3);
  });

  it('keeps a measure-repeat group too wide for the line together instead of giving up', () => {
    const measures = [played(), ...Array.from({ length: 6 }, empty), played(), played()];
    measures[7] = played().withMeasureRepeatCount(2);
    measures.push(...Array.from({ length: 40 }, empty), played());
    const layout = calculateScoreLayout(scoreOf(measures), {
      ...DEFAULT_LAYOUT_CONFIG,
      groupMultiMeasureRests: true,
      staffLineSpacing: 5,
      pageWidth: 300,
    });
    const systems = layout.pages.flatMap((p) => p.systemLayouts);
    const lines = systems.map((sys) =>
      sys.staffLayouts[0].measureLayouts.filter((ml) => ml.width > 0).map((ml) => ml.measureIndex),
    );

    expect(lines.every((l) => l.length > 0)).toBe(true);
    expect(lines).toContainEqual([7, 8]);
  });

  it('hands a relayout the same bars, so the cache still recognises them', () => {
    const score = scoreOf(bars());
    const a = condenseMultiMeasureRests(score).parts[0].staves[0].measures[1];
    const b = condenseMultiMeasureRests(score).parts[0].staves[0].measures[1];
    expect(a).toBe(b);
  });
});
