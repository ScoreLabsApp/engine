import { describe, expect, it } from 'vitest';

import fixture from './__fixtures__/tabletFingerStrokes.json';
import { PenNote, recognize } from './recognize';

// Real finger writing from a tablet in Draw mode, at a zoom where one staff space is 9 CSS px:
// far larger than the staff, stems drawn up from the note, heads tiny or left out, beamed
// pairs drawn as one ⊓ stroke. Phase 1 refused nearly all of it.
type Group = (typeof fixture.groups)[number];

const group = (log: number): Group => {
  const g = fixture.groups.find((x) => x.log === log);
  if (!g) throw new Error(`no group ${log}`);
  return g;
};

const read = (log: number) => {
  const g = group(log);
  return recognize(
    g.strokes.map((s) => s.map(([x, y]) => ({ x, y }))),
    g.frame,
  );
};

const notes = (log: number) => read(log).symbols.filter((s): s is PenNote => s.kind === 'note');

describe('finger writing from a tablet', () => {
  it.each([16, 21, 22, 28, 43])('reads ⊓ in one stroke as two beamed eighths (#%i)', (log) => {
    const r = read(log);
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toHaveLength(2);
    for (const n of notes(log)) {
      expect(n).toMatchObject({ filled: true, stem: true, flags: 1 });
      expect(Math.abs(n.positions[0])).toBeLessThanOrEqual(8);
    }
  });

  it.each([0, 1, 11, 13, 35, 36, 41])(
    'reads a stem drawn up from the note with a flag at the top as an eighth (#%i)',
    (log) => {
      const r = read(log);
      expect(r.unknown).toEqual([]);
      expect(r.symbols).toHaveLength(1);
      const [n] = notes(log);
      expect(n).toMatchObject({ stem: true, flags: 1 });
      // The note is where the stem starts, on the staff — not up where the flag is.
      expect(Math.abs(n.positions[0])).toBeLessThanOrEqual(6);
    },
  );

  it('reads a looped head with a long curved stem as a quarter note (#29)', () => {
    const r = read(29);
    expect(r.unknown).toEqual([]);
    expect(notes(29)).toMatchObject([{ filled: true, stem: true, flags: 0 }]);
  });

  it('reads a large open loop with a stem as a half note (#46)', () => {
    expect(notes(46)[0]).toMatchObject({ filled: false, stem: true, flags: 0 });
  });

  it.each([7, 23, 33, 34, 39, 44])('still refuses a stray line (#%i)', (log) => {
    const r = read(log);
    expect(r.symbols).toEqual([]);
    expect(r.unknown.length).toBeGreaterThan(0);
  });
});
