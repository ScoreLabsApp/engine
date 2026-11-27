import { describe, expect, it } from 'vitest';

import fixture from './__fixtures__/tabletPenStrokes.json';
import { PenNote, recognize } from './recognize';

// Real stylus writing from a tablet, at a zoom where one staff space is 9 CSS px: heads are
// small quick scribbles (often under half a space wide), written first with their stems drawn
// down onto them afterwards, sometimes on the head's left.
const read = (log: number) => {
  const g = fixture.groups.find((x) => x.log === log);
  if (!g) throw new Error(`no group ${log}`);
  return recognize(
    g.strokes.map((s) => s.map(([x, y]) => ({ x, y }))),
    g.frame,
  );
};

interface Meant {
  /** Staff position meant (half-spaces from the middle line, up is positive). */
  at: number;
  flags: number;
  filled?: boolean;
  /** The head was drawn half a space or more away from where it was meant. */
  loose?: boolean;
}

const q = (at: number, loose = false): Meant => ({ at, flags: 0, loose });
const e = (at: number): Meant => ({ at, flags: 1 });
const s16 = (at: number, loose = false): Meant => ({ at, flags: 2, loose });
const h = (at: number, loose = false): Meant => ({ at, flags: 0, filled: false, loose });

const cases: [number, string, Meant[]][] = [
  [0, 'E E F G A', [q(-4, true), q(-4), e(-3), e(-2), q(-1)]],
  [1, 'D G F E', [h(-5, true), e(-2), e(-3), q(-4)]],
  [2, 'A G F', [h(-1), e(-2), e(-3)]],
  [4, 'D E F G A B C', [s16(-5, true), s16(-4), s16(-3), s16(-2), e(-1), e(0), h(1, true)]],
];

describe('stylus writing from a tablet', () => {
  it.each(cases)('reads group %i (%s) note by note', (log, _name, meant) => {
    const r = read(log);
    expect(r.unknown).toEqual([]);
    const notes = r.symbols.filter((s): s is PenNote => s.kind === 'note');
    expect(notes).toHaveLength(meant.length);

    notes.forEach((n, i) => {
      const m = meant[i];
      expect(n, `note ${i}`).toMatchObject({
        filled: m.filled ?? true,
        stem: true,
        flags: m.flags,
      });
      expect(n.positions, `note ${i}`).toHaveLength(1);
      if (m.loose) {
        expect(Math.abs(n.positions[0] - m.at), `note ${i}`).toBeLessThanOrEqual(1);
      } else {
        expect(n.positions[0], `note ${i}`).toBe(m.at);
      }
    });
  });

  it('reads a small scribbled head on its own as a note head (group 3)', () => {
    const r = read(3);
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toMatchObject([{ kind: 'note', stem: false, filled: true }]);
    const [n] = r.symbols as PenNote[];
    // Meant as D (-5); drawn about half a space lower.
    expect(Math.abs(n.positions[0] + 5)).toBeLessThanOrEqual(1);
  });
});
