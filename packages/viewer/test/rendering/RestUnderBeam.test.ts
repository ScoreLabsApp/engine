import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { NoteLayout } from '../../layouts/NoteLayout';
import { ScoreLayout, calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { REST_UNDER_BEAM_CLEARANCE } from '../../rendering/NoteRenderer';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { restExtents } from '../../rendering/glyphs/RestGlyphs';

/**
 * A rest inside a beamed group sits under the beam and never touches it. The case is the
 * opening of the *Moonlight* Sonata with one note of the second triplet deleted: G♯3 · rest ·
 * E4, beamed from a ledger-line note, so the beam runs down through the middle of the staff.
 */
const LS = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
const KEY = { fifths: 4 };
type Place = 'start' | 'middle' | 'stop';
const trip = (type: Place) => ({ actual: 3, normal: 2, type });
const note = (midi: number, step: number, alter: number, octave: number, t: Place) =>
  new NoteSet([new Note(Duration.Eighth, new Pitch(midi, step, alter, octave))]).withTuplet(
    trip(t),
  );
const rest = (t: Place) =>
  new NoteSet([new Note(Duration.Eighth, undefined, true)]).withTuplet(trip(t));

const G = (t: Place) => note(56, 4, 1, 3, t);
const C = (t: Place) => note(61, 0, 1, 4, t);
const E = (t: Place) => note(64, 2, 0, 4, t);
const triplet = () => [G('start'), C('middle'), E('stop')];

function scoreOf(second: NoteSet[]) {
  const bar = new Measure(
    [[...triplet(), ...second, ...triplet(), ...triplet()]],
    KEY,
    Clef.Treble,
  );
  return new Score('Moonlight', '', KEY, [new Part('Piano', [new Staff(Clef.Treble, [bar])])]);
}

/** Every filled four-point path the renderer draws — which is what a beam segment is. */
function render(score: Score, layout: ScoreLayout) {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const quads: number[][][] = [];
  let pts: number[][] = [];
  const begin = ctx.beginPath.bind(ctx);
  const move = ctx.moveTo.bind(ctx);
  const line = ctx.lineTo.bind(ctx);
  const fill = ctx.fill.bind(ctx) as (...a: unknown[]) => void;

  ctx.beginPath = () => {
    pts = [];
    begin();
  };
  ctx.moveTo = (x: number, y: number) => {
    pts.push([x, y]);
    move(x, y);
  };
  ctx.lineTo = (x: number, y: number) => {
    pts.push([x, y]);
    line(x, y);
  };
  ctx.fill = ((...a: unknown[]) => {
    if (pts.length === 4) quads.push(pts);
    fill(...a);
  }) as typeof ctx.fill;

  new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);
  return quads;
}

function restOf(layout: ScoreLayout): NoteLayout {
  const bar = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0];
  return bar.noteLayouts.find((nl) => nl.noteSet.isRest)!;
}

/** The gap between the rest's ink and the beam passing over it, in staff spaces. */
function gapUnderBeam(layout: ScoreLayout, quads: number[][][]) {
  const r = restOf(layout);
  const beam = quads.find((q) => q[0][0] < r.x && q[1][0] > r.x)!;
  const [a, b, , d] = beam;
  const t = (r.x - a[0]) / (b[0] - a[0]);
  const edge = a[1] + t * (b[1] - a[1]);
  const bottom = edge + (d[1] - a[1]);
  const e = restExtents(Duration.Eighth, LS);
  return (r.y + e.top - Math.max(edge, bottom)) / LS;
}

describe('a rest under a beam', () => {
  it('is carried under the triplet’s beam, not left outside it', () => {
    const layout = calculateScoreLayout(
      scoreOf([G('start'), rest('middle'), E('stop')]),
      DEFAULT_LAYOUT_CONFIG,
    );
    expect(restOf(layout).noteSet.beamGroup).toBeDefined();
  });

  it('keeps clear of the beam', () => {
    const score = scoreOf([G('start'), rest('middle'), E('stop')]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const gap = gapUnderBeam(layout, render(score, layout));
    expect(gap).toBeGreaterThanOrEqual(REST_UNDER_BEAM_CLEARANCE - 1e-6);
  });

  it('moves by whole staff spaces, so it still sits on a line or in a space', () => {
    const score = scoreOf([G('start'), rest('middle'), E('stop')]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    render(score, layout);
    const r = restOf(layout);
    const moved = (r.y - r.restUnderBeamBaseY!) / LS;
    expect(Math.abs(moved - Math.round(moved))).toBeLessThan(1e-6);
  });

  it('does not drift when the same page is drawn again', () => {
    const score = scoreOf([G('start'), rest('middle'), E('stop')]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    render(score, layout);
    const first = restOf(layout).y;
    render(score, layout);
    render(score, layout);
    expect(restOf(layout).y).toBe(first);
  });

  it('follows the score when it changes', () => {
    // As typed, then with the low G♯ raised to G♯4: the beam no longer dives through the staff,
    // and the rest goes back to its ordinary height. Laid out incrementally from the first
    // layout, the way the editor relays out after an edit.
    const steep = scoreOf([G('start'), rest('middle'), E('stop')]);
    const steepLayout = calculateScoreLayout(steep, DEFAULT_LAYOUT_CONFIG);
    render(steep, steepLayout);
    const base = restOf(steepLayout).restUnderBeamBaseY!;
    expect(restOf(steepLayout).y).not.toBe(base);

    const flat = scoreOf([note(68, 4, 1, 4, 'start'), rest('middle'), note(71, 6, 0, 4, 'stop')]);
    const flatLayout = calculateScoreLayout(flat, DEFAULT_LAYOUT_CONFIG, undefined, steepLayout);
    const quads = render(flat, flatLayout);

    expect(gapUnderBeam(flatLayout, quads)).toBeGreaterThanOrEqual(
      REST_UNDER_BEAM_CLEARANCE - 1e-6,
    );
    const r = restOf(flatLayout);
    expect(r.y).toBe(r.restUnderBeamBaseY);
  });

  it('leaves a rest that is already clear exactly where it was', () => {
    const score = scoreOf([note(68, 4, 1, 4, 'start'), rest('middle'), note(71, 6, 0, 4, 'stop')]);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    render(score, layout);
    const r = restOf(layout);
    expect(r.y).toBe(r.restUnderBeamBaseY);
  });
});
