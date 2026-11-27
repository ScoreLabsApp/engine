import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout, skylineOverlapReserve } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';

const note = (d: Duration, midi: number) => new NoteSet([new Note(d, new Pitch(midi))]);
const middleBar = () => new Measure([[note(Duration.Whole, 71)]]);

describe('Column-by-column skyline inter-system spacing (SKY-1)', () => {
  it('computes smaller overlap reserve when bottom and top peaks are in disjoint bins', () => {
    const bins = 32;
    const bottomSkyline = new Array<number>(bins).fill(0);
    const topSkyline = new Array<number>(bins).fill(0);
    bottomSkyline[2] = 40;
    topSkyline[28] = 35;

    const disjoint = skylineOverlapReserve(
      { bottomReserve: 40, bottomSkyline },
      { topReserve: 35, overhang: 0, topSkyline },
    );
    expect(disjoint).toBe(40);
    expect(disjoint).toBeLessThan(40 + 35);

    topSkyline[2] = 35;
    const colliding = skylineOverlapReserve(
      { bottomReserve: 40, bottomSkyline },
      { topReserve: 35, overhang: 0, topSkyline },
    );
    expect(colliding).toBe(75);
  });

  it('places consecutive systems closer when vertical extremes are in disjoint horizontal columns', () => {
    const deepLowBar = new Measure([[note(Duration.Whole, 48)]]);
    const highBar = new Measure([[note(Duration.Whole, 93)]]);

    const makeMeta = (breakAfter3: boolean) =>
      Array.from({ length: 8 }, (_, i) => ({
        repeats: [],
        isPickup: false,
        systemBreak: breakAfter3 && i === 3,
        pageBreak: false,
      }));

    // Score A: System 0 has deep low notes in bar 0 (left); System 1 has high notes in bar 7 (right)
    const disjointScore = new Score(
      'Disjoint Skyline',
      '',
      { fifths: 0 },
      [
        new Part('Flute', [
          new Staff(Clef.Treble, [
            deepLowBar,
            middleBar(),
            middleBar(),
            middleBar(),
            middleBar(),
            middleBar(),
            middleBar(),
            highBar,
          ]),
        ]),
      ],
      120,
      undefined,
      '',
      '',
      false,
      '',
      undefined,
      '',
      0,
      {},
      makeMeta(true),
    );

    // Score B: System 0 has deep low notes in bar 0 (left); System 1 ALSO has high notes in bar 4 (left)
    const collidingScore = new Score(
      'Colliding Skyline',
      '',
      { fifths: 0 },
      [
        new Part('Flute', [
          new Staff(Clef.Treble, [
            deepLowBar,
            middleBar(),
            middleBar(),
            middleBar(),
            highBar,
            middleBar(),
            middleBar(),
            middleBar(),
          ]),
        ]),
      ],
      120,
      undefined,
      '',
      '',
      false,
      '',
      undefined,
      '',
      0,
      {},
      makeMeta(true),
    );

    const cfg = { ...DEFAULT_LAYOUT_CONFIG, systemMargin: 4 };
    const layoutDisjoint = calculateScoreLayout(disjointScore, cfg);
    const layoutColliding = calculateScoreLayout(collidingScore, cfg);

    const sys0Disjoint = layoutDisjoint.pages[0].systemLayouts[0];
    const sys1Disjoint = layoutDisjoint.pages[0].systemLayouts[1];
    const sys0Colliding = layoutColliding.pages[0].systemLayouts[0];
    const sys1Colliding = layoutColliding.pages[0].systemLayouts[1];

    expect(sys0Disjoint.bottomSkyline).toBeDefined();
    expect(sys1Disjoint.topSkyline).toBeDefined();

    const gapDisjoint = sys1Disjoint.staffLayouts[0].y - sys0Disjoint.staffLayouts[0].y;
    const gapColliding = sys1Colliding.staffLayouts[0].y - sys0Colliding.staffLayouts[0].y;

    expect(gapDisjoint).toBeLessThan(gapColliding);
  });

  it('tracks pedal row in bottomSkyline only in measures where pedalling is active', () => {
    const pedalledBar = () => {
      const n = new Note(Duration.Whole, new Pitch(60)).withPedal({
        type: 'sustain',
        placement: 'stop',
        style: 'text',
      });

      return new Measure([[new NoteSet([n])]]);
    };

    const highBar = new Measure([[note(Duration.Whole, 93)]]);

    const makeMeta = () =>
      Array.from({ length: 8 }, (_, i) => ({
        repeats: [],
        isPickup: false,
        systemBreak: i === 3,
        pageBreak: false,
      }));

    // System 0 has pedal only in bar 0 (left); System 1 has high note in bar 7 (right)
    const disjointPedalScore = new Score(
      'Disjoint Pedal Skyline',
      '',
      { fifths: 0 },
      [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            pedalledBar(),
            middleBar(),
            middleBar(),
            middleBar(),
            middleBar(),
            middleBar(),
            middleBar(),
            highBar,
          ]),
        ]),
      ],
      120,
      undefined,
      '',
      '',
      false,
      '',
      undefined,
      '',
      0,
      {},
      makeMeta(),
    );

    const cfg = { ...DEFAULT_LAYOUT_CONFIG, systemMargin: 4 };
    const layout = calculateScoreLayout(disjointPedalScore, cfg);
    const sys0 = layout.pages[0].systemLayouts[0];

    expect(sys0.bottomSkyline).toBeDefined();
    // Left bins (bar 0 with pedal) have deep reserve; right bins (bar 3 without pedal) have 0 reserve
    expect(Math.max(...sys0.bottomSkyline!.slice(0, 8))).toBeGreaterThan(0);
    expect(sys0.bottomSkyline![30]).toBe(0);
  });
});
