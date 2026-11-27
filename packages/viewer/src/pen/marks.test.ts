import { describe, expect, it } from 'vitest';

import { templateStrokes } from './glyphs';
import { PenStroke, StaffFrame, recognize } from './recognize';

// Strokes are drawn in staff spaces (y down, 0 = middle line) and scaled onto a page staff.
const frame: StaffFrame = { middleY: 200, space: 10 };
const toPage = (pts: [number, number][]): PenStroke =>
  pts.map(([x, y]) => ({ x: x * frame.space, y: frame.middleY + y * frame.space }));

function line(x1: number, y1: number, x2: number, y2: number, n = 16): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => [
    x1 + ((x2 - x1) * i) / n,
    y1 + ((y2 - y1) * i) / n,
  ]);
}

/** A filled head: a scribble going round and round. */
function blob(cx: number, cy: number): [number, number][] {
  return Array.from({ length: 81 }, (_, i) => {
    const a = (i / 80) * Math.PI * 8;
    const r = 1 - (i / 80) * 0.6;
    return [cx + 0.6 * r * Math.cos(a), cy + 0.45 * r * Math.sin(a)] as [number, number];
  });
}

/** A quarter note: head and up-stem in one stroke. */
const quarter = (x: number, y: number) =>
  toPage([...blob(x, y), ...line(x + 0.6, y, x + 0.6, y - 3.3)]);

// A little wobble, the same every run, so the shapes are not perfect.
let seed = 11;
const wobble = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.06;

/** A word or digit from the templates, written `size` spaces per letter height at (x, y). */
function written(name: string, x: number, baseline: number, size: number): PenStroke[] {
  return templateStrokes(name).map((s) =>
    toPage(s.map((p) => [x + p.x * size + wobble(), baseline + p.y * size + wobble()])),
  );
}

describe('marks', () => {
  it('reads a dynamic under the staff and keeps it out of the notes', () => {
    for (const word of ['p', 'mf', 'ff', 'sfz']) {
      const read = recognize(written(word, 2, 5, 1.4), frame);
      expect(read.unknown).toEqual([]);
      expect(read.symbols).toEqual([]);
      expect(read.marks).toMatchObject([{ kind: 'dynamic', value: word }]);
    }
  });

  it('reads a hairpin drawn in one stroke or two, and which way it opens', () => {
    const cresc = recognize([toPage([...line(8, 3.6, 2, 4.3), ...line(2, 4.3, 8, 5)])], frame);
    expect(cresc.marks).toMatchObject([{ kind: 'hairpin', type: 'crescendo' }]);
    expect(cresc.unknown).toEqual([]);

    const dim = recognize([toPage(line(2, 3.6, 8, 4.3)), toPage(line(2, 5, 8, 4.3))], frame);
    expect(dim.marks).toMatchObject([{ kind: 'hairpin', type: 'decrescendo' }]);
    const pin = dim.marks[0];
    if (pin.kind !== 'hairpin') return;
    expect(pin.x1).toBeCloseTo(20, 0);
    expect(pin.x2).toBeCloseTo(80, 0);
  });

  it('reads an accent over a note written with it, without making it a chord', () => {
    const read = recognize(
      [quarter(2, 1), toPage([...line(1.6, 2.4, 2.6, 2.75, 6), ...line(2.6, 2.75, 1.6, 3.1, 6)])],
      frame,
    );
    expect(read.symbols).toHaveLength(1);
    expect(read.symbols[0]).toMatchObject({ kind: 'note', positions: [-2] });
    expect(read.marks).toMatchObject([{ kind: 'articulation', articulation: 'accent' }]);
  });

  it('puts a staccato dot, a tenuto and a marcato on notes already on the page', () => {
    const heads = [{ x: 20, y: frame.middleY }];
    const dot = recognize([toPage(line(2, -1.2, 2.1, -1.15, 3))], frame, { heads });
    expect(dot.marks).toMatchObject([{ kind: 'articulation', articulation: 'staccato' }]);

    const tenuto = recognize([toPage(line(1.5, 1.3, 2.6, 1.32))], frame, { heads });
    expect(tenuto.marks).toMatchObject([{ kind: 'articulation', articulation: 'tenuto' }]);
    expect(tenuto.symbols).toEqual([]);

    const marcato = recognize(
      [toPage([...line(1.5, -1, 2, -1.8, 6), ...line(2, -1.8, 2.5, -1, 6)])],
      frame,
      { heads },
    );
    expect(marcato.marks).toMatchObject([{ kind: 'articulation', articulation: 'marcato' }]);
  });

  it('keeps a dot level with a head as the dot that lengthens it', () => {
    const read = recognize([quarter(2, 0.5), toPage(line(3.4, 0.5, 3.45, 0.55, 3))], frame);
    expect(read.marks).toEqual([]);
    expect(read.symbols[0]).toMatchObject({ dots: 1 });
  });

  it('reads a fermata: a dome with a dot under it', () => {
    const dome = Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      return [1 + 2 * t, -3.2 - Math.sin(t * Math.PI) * 0.9] as [number, number];
    });
    const read = recognize([toPage(dome), toPage(line(2, -3.4, 2.05, -3.35, 3))], frame, {
      heads: [{ x: 20, y: frame.middleY }],
    });
    expect(read.marks).toMatchObject([{ kind: 'articulation', articulation: 'fermata' }]);
  });

  it('reads a tuplet number above the notes, with or without a bracket', () => {
    const bare = recognize(written('3', 3.6, -4, 1.2), frame);
    expect(bare.marks).toMatchObject([{ kind: 'tuplet', actual: 3, bracket: false }]);

    const bracketed = recognize(
      [
        toPage([...line(0, -3.2, 0, -3.8, 4), ...line(0, -3.8, 3, -3.8)]),
        ...written('3', 3.4, -3.2, 1.2),
        toPage([...line(4.6, -3.8, 8, -3.8), ...line(8, -3.8, 8, -3.2, 4)]),
      ],
      frame,
    );
    expect(bracketed.marks).toMatchObject([{ kind: 'tuplet', actual: 3, bracket: true }]);
    const t = bracketed.marks[0];
    if (t.kind !== 'tuplet') return;
    expect(t.x1).toBeCloseTo(0, 0);
    expect(t.x2).toBeCloseTo(80, 0);
  });

  it('reads a long, flat arc over a whole bar as a slur', () => {
    const arc = Array.from({ length: 41 }, (_, i) => {
      const t = i / 40;
      return [1 + 28 * t, -3.5 - Math.sin(t * Math.PI) * 1.2] as [number, number];
    });
    const read = recognize([toPage(arc)], frame);
    expect(read.unknown).toEqual([]);
    expect(read.ties).toHaveLength(1);
  });

  it('does not take a note on ledger lines below the staff for a letter', () => {
    const read = recognize([quarter(2, 3.5)], frame);
    expect(read.marks).toEqual([]);
    expect(read.symbols).toHaveLength(1);
  });
});
