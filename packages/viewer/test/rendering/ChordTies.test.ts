import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, calculateScoreLayout } from '../../layouts';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering';

/**
 * Behind Bars: the ties of a chord fan outward — upper notes curve up, lower notes curve
 * down — so each clears its own notehead. Reading the direction off the stem sent every tie
 * in the chord the same way.
 *
 * A tie is drawn as a filled bezier, so the direction is recovered from the control points:
 * `bezierCurveTo` bulges away from the noteheads, downward (larger y) for a "down" tie.
 */
describe('chord ties fan outward', () => {
  /** The y each tie curve starts at, paired with the sign of its bulge. */
  function tieCurves(midis: number[]) {
    const tied = midis.map(
      (m) =>
        new Note(Duration.Half, new Pitch(m), false, 0, undefined, undefined, [], undefined, true),
    );
    const plain = midis.map((m) => new Note(Duration.Half, new Pitch(m)));

    const score = new Score('Ties', '', { fifths: 0 }, [
      new Part('Piano', [
        new Staff(Clef.Treble, [new Measure([[new NoteSet(tied), new NoteSet(plain)]])]),
      ]),
    ]);

    const ctx = document.createElement('canvas').getContext('2d')!;

    // moveTo fires for staff lines, stems and barlines too, so the two are recorded in one
    // ordered stream and each curve is paired with whatever moveTo immediately preceded it.
    const events: ({ kind: 'move'; y: number } | { kind: 'curve'; cy: number })[] = [];

    vi.spyOn(ctx, 'moveTo').mockImplementation((_x: number, y: number) => {
      events.push({ kind: 'move', y });
    });
    vi.spyOn(ctx, 'bezierCurveTo').mockImplementation((_c1x: number, c1y: number) => {
      events.push({ kind: 'curve', cy: c1y });
    });

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

    // A curve is drawn as moveTo(start) then two bezierCurveTo — the outer arc, then the
    // inner one back. Only the first after each moveTo describes the direction.
    const ties: { startY: number; bulge: number }[] = [];
    let lastMoveY: number | undefined;
    let takeNext = false;

    for (const e of events) {
      if (e.kind === 'move') {
        lastMoveY = e.y;
        takeNext = true;
      } else if (takeNext && lastMoveY !== undefined) {
        ties.push({ startY: lastMoveY, bulge: e.cy - lastMoveY });
        takeNext = false;
      }
    }

    return ties;
  }

  it('curves the top note of a chord up and the bottom note down', () => {
    // C4 E4 G4 C5, all tied. The outer two must bulge in opposite directions.
    const ties = tieCurves([60, 64, 67, 72]).filter((t) => Math.abs(t.bulge) > 0.01);
    expect(ties.length).toBeGreaterThanOrEqual(2);

    const highest = ties.reduce((a, b) => (b.startY < a.startY ? b : a));
    const lowest = ties.reduce((a, b) => (b.startY > a.startY ? b : a));

    // Canvas y grows downward: a negative bulge curves up.
    expect(highest.bulge).toBeLessThan(0);
    expect(lowest.bulge).toBeGreaterThan(0);
  });

  it('does not send every tie in a chord the same way', () => {
    const ties = tieCurves([60, 64, 67, 72]).filter((t) => Math.abs(t.bulge) > 0.01);
    const ups = ties.filter((t) => t.bulge < 0).length;
    const downs = ties.filter((t) => t.bulge > 0).length;

    expect(ups).toBeGreaterThan(0);
    expect(downs).toBeGreaterThan(0);
  });

  it('keeps a single note on the side opposite its stem', () => {
    // G5 sits high, so its stem points down and the tie goes above it.
    const ties = tieCurves([79]).filter((t) => Math.abs(t.bulge) > 0.01);
    expect(ties.length).toBeGreaterThan(0);
    expect(ties[0].bulge).toBeLessThan(0);
  });
});
