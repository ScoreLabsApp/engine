import {
  Clef,
  Duration,
  Dynamic,
  Lyric,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, calculateScoreLayout } from '../../layouts';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering';

/**
 * Dynamics have three conventional homes, not one. A grand staff shares them between its two
 * staves; a vocal part puts them above, because the space below belongs to the lyrics;
 * everything else keeps them below. All three used to render below the staff.
 */
describe('dynamic placement', () => {
  const LS = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;

  /** Where the dynamic text was drawn, and the staff middle lines it sits among. */
  function render(score: Score) {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const texts: { text: string; y: number }[] = [];

    vi.spyOn(ctx, 'fillText').mockImplementation((text: string, _x: number, y: number) => {
      texts.push({ text, y });
    });

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

    const staffYs = layout.pages[0].systemLayouts[0].staffLayouts.map((s) => s.y);
    const dynamic = texts.find((t) => t.text === 'mf');

    return { dynamic, staffYs };
  }

  const noteWithDynamic = () =>
    new NoteSet([
      new Note(Duration.Whole, new Pitch(67), false, 0, undefined, undefined, [], Dynamic.MF),
    ]);

  it('puts a single staff’s dynamics below it', () => {
    const score = new Score('Solo', '', { fifths: 0 }, [
      new Part('Flute', [new Staff(Clef.Treble, [new Measure([[noteWithDynamic()]])])]),
    ]);

    const { dynamic, staffYs } = render(score);
    expect(dynamic).toBeDefined();
    // Canvas y grows downward.
    expect(dynamic!.y).toBeGreaterThan(staffYs[0] + 2 * LS);
  });

  it('puts a grand staff’s dynamics between the two staves', () => {
    const score = new Score('Piano', '', { fifths: 0 }, [
      new Part('Piano', [
        new Staff(Clef.Treble, [new Measure([[noteWithDynamic()]])]),
        new Staff(Clef.Bass, [
          new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(48))])]]),
        ]),
      ]),
    ]);

    const { dynamic, staffYs } = render(score);
    expect(dynamic).toBeDefined();
    expect(staffYs).toHaveLength(2);

    // Below the upper staff's bottom line and above the lower staff's top line.
    expect(dynamic!.y).toBeGreaterThan(staffYs[0] + 2 * LS);
    expect(dynamic!.y).toBeLessThan(staffYs[1] - 2 * LS);
  });

  it('puts a vocal staff’s dynamics above it, clear of the lyrics', () => {
    const sung = new NoteSet([
      new Note(
        Duration.Whole,
        new Pitch(67),
        false,
        0,
        undefined,
        undefined,
        [],
        Dynamic.MF,
        undefined,
        undefined,
        undefined,
        undefined,
        false,
        false,
        { text: 'Ah', syllabic: 'single' } as Lyric,
      ),
    ]);

    const score = new Score('Song', '', { fifths: 0 }, [
      new Part('Voice', [new Staff(Clef.Treble, [new Measure([[sung]])])]),
    ]);

    const { dynamic, staffYs } = render(score);
    expect(dynamic).toBeDefined();
    expect(dynamic!.y).toBeLessThan(staffYs[0] - 2 * LS);
  });
  /**
   * Dynamics hold one level along a passage. Deriving the level from each bar's own content
   * made it step up and down across a system wherever one bar reached lower than its
   * neighbours.
   */
  describe('one level across a system', () => {
    it('keeps every dynamic in a system on the same line', () => {
      // Bar 2 has a very low note, which on its own would push its dynamic further down.
      const bar = (midi: number, withDynamic: boolean) =>
        new Measure([
          [
            withDynamic
              ? new NoteSet([
                  new Note(
                    Duration.Whole,
                    new Pitch(midi),
                    false,
                    0,
                    undefined,
                    undefined,
                    [],
                    Dynamic.MF,
                  ),
                ])
              : new NoteSet([new Note(Duration.Whole, new Pitch(midi))]),
          ],
        ]);

      const score = new Score('Levels', '', { fifths: 0 }, [
        new Part('Flute', [new Staff(Clef.Treble, [bar(72, true), bar(40, false), bar(72, true)])]),
      ]);

      const ctx = document.createElement('canvas').getContext('2d')!;
      const ys: number[] = [];

      vi.spyOn(ctx, 'fillText').mockImplementation((text: string, _x: number, y: number) => {
        if (text === 'mf') ys.push(y);
      });

      const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
      new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

      expect(ys.length).toBeGreaterThanOrEqual(2);
      for (const y of ys) expect(y).toBeCloseTo(ys[0], 4);
    });

    it('drops the level far enough to clear the lowest bar of the system', () => {
      const low = new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(40))])]]);
      const marked = new Measure([
        [
          new NoteSet([
            new Note(Duration.Whole, new Pitch(72), false, 0, undefined, undefined, [], Dynamic.MF),
          ]),
        ],
      ]);

      const score = new Score('Clearance', '', { fifths: 0 }, [
        new Part('Flute', [new Staff(Clef.Treble, [marked, low])]),
      ]);

      const ctx = document.createElement('canvas').getContext('2d')!;
      let dynamicY = 0;

      vi.spyOn(ctx, 'fillText').mockImplementation((text: string, _x: number, y: number) => {
        if (text === 'mf') dynamicY = y;
      });

      const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
      new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

      const staffLayout = layout.pages[0].systemLayouts[0].staffLayouts[0];
      const lowest = Math.max(
        ...staffLayout.measureLayouts.flatMap((ml) =>
          ml.noteLayouts.flatMap((nl) => nl.noteheadLayouts.map((nh) => nh.y)),
        ),
      );

      expect(dynamicY).toBeGreaterThan(lowest);
    });

    it('places dynamic outside a slur arch that spans across it', () => {
      const slurStart = { placement: 'start' as const, number: 1, direction: 'down' as const };
      const slurStop = { placement: 'stop' as const, number: 1, direction: 'down' as const };

      const n1 = new NoteSet([new Note(Duration.Half, new Pitch(60))]).withSlur(slurStart);
      const n2 = new NoteSet([
        new Note(Duration.Half, new Pitch(64), false, 0, undefined, undefined, [], Dynamic.P),
      ]).withSlur(slurStop);

      const score = new Score('Slur Dynamic', '', { fifths: 0 }, [
        new Part('Solo', [new Staff(Clef.Treble, [new Measure([[n1, n2]])])]),
      ]);

      const ctx = document.createElement('canvas').getContext('2d')!;
      let dynamicY = 0;
      vi.spyOn(ctx, 'fillText').mockImplementation((text: string, _x: number, y: number) => {
        if (text === 'p') dynamicY = y;
      });

      const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
      new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

      expect(dynamicY).toBeGreaterThan(0);
      const staffY = layout.pages[0].systemLayouts[0].staffLayouts[0].y;
      expect(dynamicY).toBeGreaterThan(staffY + 4 * LS);
    });
  });
});
