import { describe, expect, it } from 'vitest';

import { bowAt, planBowing } from '../../src/components/Conductor/stage3d/bowing';

const note = (startSec: number, durationSec: number) => ({ startSec, durationSec });

describe('bowing', () => {
  it('bows each note once, alternating down and up', () => {
    const strokes = planBowing([note(0, 0.5), note(0.5, 0.5), note(1, 0.5)]);

    expect(strokes).toHaveLength(3);
    expect(strokes[0].to).toBeGreaterThan(strokes[0].from);
    expect(strokes[1].to).toBeLessThan(strokes[1].from);
    expect(strokes[2].to).toBeGreaterThan(strokes[2].from);
    // One continuous bow: each stroke starts where the last one stopped.
    expect(strokes[1].from).toBe(strokes[0].to);
  });

  it('moves the bow at a steady speed through the note', () => {
    const [s] = planBowing([note(2, 1)]);

    expect(bowAt([s], 2)).toBeCloseTo(s.from);
    expect(bowAt([s], 2.5)).toBeCloseTo((s.from + s.to) / 2);
    expect(bowAt([s], 3)).toBeCloseTo(s.to);
  });

  it('uses more bow on a long note than on a short one', () => {
    const [long] = planBowing([note(0, 2)]);
    const [short] = planBowing([note(0, 0.25)]);

    expect(long.to - long.from).toBeGreaterThan(short.to - short.from);
  });

  it('bows a chord as one stroke', () => {
    expect(planBowing([note(0, 1), note(0.005, 1), note(0, 0.5)])).toHaveLength(1);
  });

  it('gives a tied note, merged by the performance, a single stroke', () => {
    // A half note tied to a whole note sounds as one 6-beat note.
    const strokes = planBowing([note(0, 3), note(3, 0.5)]);

    expect(strokes[0]).toMatchObject({ start: 0, end: 3 });
    expect(strokes[1].to).toBeLessThan(strokes[1].from);
  });

  it('keeps the bow on the string however many notes there are', () => {
    const notes = Array.from({ length: 40 }, (_, i) => note(i * 0.9, i % 3 === 0 ? 4 : 0.9));

    for (const s of planBowing(notes)) {
      expect(Math.abs(s.from)).toBeLessThanOrEqual(1);
      expect(Math.abs(s.to)).toBeLessThanOrEqual(1);
    }
  });

  it('retakes the bow after a rest and starts down-bow again', () => {
    const strokes = planBowing([note(0, 1), note(3, 1)]);

    expect(strokes[1].to).toBeGreaterThan(strokes[1].from);
    // During the rest the bow comes back, and holds still where it is not needed.
    const mid = bowAt(strokes, 2);
    expect(mid).toBeLessThan(strokes[0].to);
    expect(mid).toBeGreaterThan(strokes[1].from);
  });
});
