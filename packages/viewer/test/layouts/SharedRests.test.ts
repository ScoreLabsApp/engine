import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { NoteLayout } from '../../layouts/NoteLayout';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

/**
 * `RUL-R1`: when every voice of a staff rests at the same moment for the same length,
 * *Behind Bars* prints one rest, in the ordinary single-voice position.
 */
const rest = (d: Duration) => new NoteSet([new Note(d, undefined, true)]);
const note = (d: Duration, midi: number) => new NoteSet([new Note(d, new Pitch(midi))]);

function layoutOf(measures: Measure[]) {
  const score = new Score('Rests', '', { fifths: 0 }, [
    new Part('Piano', [new Staff(Clef.Treble, measures)]),
  ]);
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const staff = layout.pages[0].systemLayouts[0].staffLayouts[0];
  return { score, layout, staff };
}

const restsIn = (layouts: NoteLayout[]) => layouts.filter((nl) => nl.noteSet.isRest);

describe('one rest for voices resting together', () => {
  it('prints one semibreve rest for a bar both voices leave silent', () => {
    const { staff } = layoutOf([
      new Measure([[note(Duration.Whole, 72)], [note(Duration.Whole, 60)]]),
      new Measure([[rest(Duration.Whole)], [rest(Duration.Whole)]]),
    ]);
    const bar = staff.measureLayouts[1];
    const rests = restsIn(bar.noteLayouts);

    expect(rests).toHaveLength(2);
    const printed = rests.filter((nl) => nl.restSharedWithVoice === undefined);
    expect(printed).toHaveLength(1);
    expect(printed[0].voiceIndex).toBe(0);
    expect(rests.find((nl) => nl !== printed[0])!.restSharedWithVoice).toBe(0);
  });

  it('puts the shared rest where a single voice would have it, not displaced', () => {
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    const shared = layoutOf([new Measure([[rest(Duration.Whole)], [rest(Duration.Whole)]])]);
    const alone = layoutOf([new Measure([[rest(Duration.Whole)]])]);

    const sharedRest = restsIn(shared.staff.measureLayouts[0].noteLayouts).find(
      (nl) => nl.restSharedWithVoice === undefined,
    )!;
    const aloneRest = restsIn(alone.staff.measureLayouts[0].noteLayouts)[0];

    expect(sharedRest.y).toBeCloseTo(aloneRest.y, 4);
    expect(Math.abs(sharedRest.y - aloneRest.y)).toBeLessThan(ls * 0.01);
  });

  it('shares a rest at one onset inside a bar, and keeps the voices apart elsewhere', () => {
    const { staff } = layoutOf([
      new Measure([
        [note(Duration.Half, 72), rest(Duration.Half)],
        [note(Duration.Half, 60), rest(Duration.Half)],
      ]),
    ]);
    const rests = restsIn(staff.measureLayouts[0].noteLayouts);
    expect(rests.filter((nl) => nl.restSharedWithVoice !== undefined)).toHaveLength(1);
  });

  it('does not share rests of different lengths', () => {
    const { staff } = layoutOf([
      new Measure([
        [rest(Duration.Half), note(Duration.Half, 72)],
        [rest(Duration.Quarter), note(Duration.Quarter, 60), note(Duration.Half, 60)],
      ]),
    ]);
    const rests = restsIn(staff.measureLayouts[0].noteLayouts);
    expect(rests.every((nl) => nl.restSharedWithVoice === undefined)).toBe(true);
  });

  it('does not share when one voice is playing', () => {
    const { staff } = layoutOf([new Measure([[note(Duration.Whole, 72)], [rest(Duration.Whole)]])]);
    const rests = restsIn(staff.measureLayouts[0].noteLayouts);
    expect(rests).toHaveLength(1);
    expect(rests[0].restSharedWithVoice).toBeUndefined();
  });

  it('draws only the rest that stands for both', () => {
    const { score, layout } = layoutOf([
      new Measure([[rest(Duration.Whole)], [rest(Duration.Whole)]]),
    ]);
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    const texts = vi.spyOn(ctx, 'fillText');
    const fills = vi.spyOn(ctx, 'fill');

    new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

    // Whichever idiom draws the rest — the font's character or the fallback's path — it is
    // drawn once for the two voices. Counting both keeps the test honest in either.
    const restGlyphs = texts.mock.calls.filter((c) => String(c[0]) === '').length;
    const aloneLayout = layoutOf([new Measure([[rest(Duration.Whole)]])]);
    const canvas2 = document.createElement('canvas');
    const ctx2 = canvas2.getContext('2d')!;
    const texts2 = vi.spyOn(ctx2, 'fillText');
    const fills2 = vi.spyOn(ctx2, 'fill');
    new ScoreRenderer(ctx2, DEFAULT_LAYOUT_CONFIG).render(aloneLayout.score, aloneLayout.layout, 0);

    expect(restGlyphs).toBe(texts2.mock.calls.filter((c) => String(c[0]) === '').length);
    expect(fills.mock.calls.length).toBe(fills2.mock.calls.length);
  });

  it('displaces rest horizontally to the right when colliding with chord stem spanning the staff', () => {
    const score = new Score('Rests', '', { fifths: 0 }, [
      new Part('Piano', [
        new Staff(Clef.Bass, [
          new Measure([
            [rest(Duration.Quarter), note(Duration.Quarter, 57), note(Duration.Half, 57)],
            [note(Duration.Half, 57), note(Duration.Half, 57)],
          ]),
        ]),
      ]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const staff = layout.pages[0].systemLayouts[0].staffLayouts[0];
    const bar = staff.measureLayouts[0];
    const r = restsIn(bar.noteLayouts).find((nl) => nl.voiceIndex === 0)!;
    expect(r).toBeDefined();
    expect(r.displacedFromX).toBeDefined();
    expect(r.x).toBeGreaterThan(r.displacedFromX!);
    expect(r.y).toBeCloseTo(staff.y, 1);
  });

  it('budgets spacing floor for polyphonic rest displaced past a stem in crowded eighth-note bars (REST-CROWD-FULL)', () => {
    const eighthInKey = () =>
      new NoteSet([
        Note.fromJSON({
          duration: Duration.Eighth,
          pitch: { midiNumber: 46, step: 6, octave: 2, alter: 1 },
          accidental: 'sharp',
        }),
      ]);
    const denseBar = new Measure([
      [
        eighthInKey(),
        eighthInKey(),
        eighthInKey(),
        eighthInKey(),
        eighthInKey(),
        eighthInKey(),
        eighthInKey(),
        eighthInKey(),
      ],
      [rest(Duration.Eighth), eighthInKey(), rest(Duration.Quarter), rest(Duration.Half)],
    ]);
    const score = new Score('Crowded Rests', '', { fifths: 1 }, [
      new Part('Drums', [new Staff(Clef.Bass, [denseBar, denseBar, denseBar, denseBar])]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const staff = layout.pages[0].systemLayouts[0].staffLayouts[0];
    const bar = staff.measureLayouts[0];
    const r = restsIn(bar.noteLayouts).find((nl) => nl.voiceIndex === 1)!;
    const sounding0 = bar.noteLayouts.find((nl) => nl.voiceIndex === 0 && !nl.noteSet.isRest)!;
    expect(r).toBeDefined();
    expect(r.displacedFromX).toBeDefined();
    expect(r.x).toBeGreaterThan(sounding0.stemX);
  });

  it('shares rests across voices when files export rest display positions', () => {
    const r1 = new NoteSet([
      Note.fromJSON({
        duration: Duration.Quarter,
        isRest: true,
        restDisplay: {
          displayStep: 1,
          displayOctave: 5,
        },
      }),
    ]);
    const r2 = new NoteSet([
      Note.fromJSON({
        duration: Duration.Quarter,
        isRest: true,
        restDisplay: {
          displayStep: 3,
          displayOctave: 3,
        },
      }),
    ]);
    const score = new Score('Rests', '', { fifths: 0 }, [
      new Part('Piano', [new Staff(Clef.Treble, [new Measure([[r1], [r2]])])]),
    ]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const staff = layout.pages[0].systemLayouts[0].staffLayouts[0];
    const bar = staff.measureLayouts[0];
    const rests = restsIn(bar.noteLayouts);
    expect(rests).toHaveLength(2);
    const printed = rests.filter((nl) => nl.restSharedWithVoice === undefined);
    expect(printed).toHaveLength(1);
    expect(rests.find((nl) => nl !== printed[0])!.restSharedWithVoice).toBe(0);
  });

  it('displaces a trapped polyphonic rest past an up-stem flag when their vertical spans overlap', () => {
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    // Voice 0: unbeamed 8th note on F4 (up-stem flag hangs across the middle of the staff) followed by half + dotted quarter
    // Voice 1: unbeamed 8th note on A4 (below B4 middle line)
    // Voice 2: 8th rest trapped between Voice 0's up-stem and Voice 1's down-stem
    const { staff } = layoutOf([
      new Measure([
        [
          note(Duration.Eighth, 65),
          rest(Duration.Eighth),
          note(Duration.Half, 72),
          note(Duration.Quarter, 72),
        ],
        [
          note(Duration.Eighth, 69),
          rest(Duration.Eighth),
          note(Duration.Half, 60),
          note(Duration.Quarter, 60),
        ],
        [
          rest(Duration.Eighth),
          note(Duration.Eighth, 67),
          note(Duration.Half, 67),
          note(Duration.Quarter, 67),
        ],
      ]),
    ]);
    const bar = staff.measureLayouts[0];
    const v0First = bar.voiceLayouts![0][0];
    const v2FirstRest = bar.voiceLayouts![2][0];

    expect(v2FirstRest.displacedFromX).toBeDefined();
    // Must clear not only v0First.stemX, but also the up-stem flag reach (1.0 * ls right of stemX)
    expect(v2FirstRest.x).toBeGreaterThan(v0First.stemX + ls * 1.0);
  });
});
