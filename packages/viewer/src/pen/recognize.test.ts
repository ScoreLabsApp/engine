import { describe, expect, it } from 'vitest';

import { PenStroke, StaffFrame, recognize, reversals } from './recognize';

// Strokes are drawn in staff spaces (y down, 0 = middle line) and scaled onto a page staff, so
// the tests read like the music they write.
const frame: StaffFrame = { middleY: 200, space: 10 };
const toPage = (pts: [number, number][]): PenStroke =>
  pts.map(([x, y]) => ({ x: x * frame.space, y: frame.middleY + y * frame.space }));

/** A hollow head: one tilted loop. */
function loop(cx: number, cy: number): PenStroke {
  const pts: [number, number][] = [];

  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2.1;
    pts.push([cx + 0.65 * Math.cos(a), cy + 0.45 * Math.sin(a) - 0.1 * Math.cos(a)]);
  }
  return toPage(pts);
}

/** A filled head: a scribble going round and round. */
function blob(cx: number, cy: number): [number, number][] {
  const pts: [number, number][] = [];

  for (let i = 0; i <= 80; i++) {
    const a = (i / 80) * Math.PI * 8;
    const r = 1 - (i / 80) * 0.6;
    pts.push([cx + 0.6 * r * Math.cos(a), cy + 0.45 * r * Math.sin(a)]);
  }
  return pts;
}

function line(x1: number, y1: number, x2: number, y2: number, n = 20): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => [
    x1 + ((x2 - x1) * i) / n,
    y1 + ((y2 - y1) * i) / n,
  ]);
}

/** Up-stem on the right of a head at (cx, cy). */
const upStem = (cx: number, cy: number) => toPage(line(cx + 0.6, cy, cx + 0.6, cy - 3.3));

/** A flag drawn from the top of an up-stem, down and to the right. */
function flag(stemX: number, topY: number): PenStroke {
  const pts: [number, number][] = [];

  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push([stemX + 1.0 * Math.sin(t * 1.4), topY + 2 * t]);
  }
  return toPage(pts);
}

/** A quarter rest: a zigzag down the middle of the staff. */
const quarterRest = (x: number) =>
  toPage([
    ...line(x, -1.6, x + 0.7, -0.7, 6),
    ...line(x + 0.7, -0.7, x, 0.2, 6),
    ...line(x, 0.2, x + 0.7, 0.9, 6),
    ...line(x + 0.7, 0.9, x + 0.1, 1.4, 4),
    ...line(x + 0.1, 1.4, x + 0.6, 1.8, 4),
  ]);

describe('recognize', () => {
  it('reads a filled head with a stem as a quarter note at its staff position', () => {
    // The head sits on the second line from the bottom: one space below the middle.
    const r = recognize([toPage(blob(2, 1)), upStem(2, 1)], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toHaveLength(1);
    expect(r.symbols[0]).toMatchObject({
      kind: 'note',
      positions: [-2],
      filled: true,
      stem: true,
      flags: 0,
    });
  });

  it('splits a head and stem drawn in one stroke', () => {
    const r = recognize([toPage([...blob(2, 0), ...line(2.6, 0, 2.6, -3.4)])], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols[0]).toMatchObject({ kind: 'note', positions: [0], filled: true, stem: true });
  });

  it('reads hollow heads as half notes with a stem and whole notes without', () => {
    const r = recognize([loop(2, 0.5), upStem(2, 0.5), loop(6, -1)], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toMatchObject([
      { kind: 'note', filled: false, stem: true, positions: [-1] },
      { kind: 'note', filled: false, stem: false, positions: [2] },
    ]);
  });

  it('counts flags at the far end of the stem', () => {
    const r = recognize(
      [toPage(blob(2, 1)), upStem(2, 1), flag(2.6, -2.3), flag(2.6, -1.4)],
      frame,
    );
    expect(r.unknown).toEqual([]);
    expect(r.symbols[0]).toMatchObject({ kind: 'note', flags: 2 });
  });

  it('gives a dot to the note on its left', () => {
    const dot = toPage([
      [3.6, 0.6],
      [3.7, 0.7],
      [3.65, 0.55],
    ]);
    const r = recognize([toPage(blob(2, 1)), upStem(2, 1), dot], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols[0]).toMatchObject({ kind: 'note', dots: 1 });
  });

  it('stacks heads on one stem into a chord', () => {
    const r = recognize([toPage(blob(2, 1)), toPage(blob(2, 0)), upStem(2, 1)], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toHaveLength(1);
    expect(r.symbols[0]).toMatchObject({ kind: 'note', positions: [-2, 0] });
  });

  it('orders events left to right whatever order they were drawn in', () => {
    const r = recognize(
      [toPage(blob(8, 0)), upStem(8, 0), toPage(blob(2, 1)), upStem(2, 1)],
      frame,
    );
    expect(r.symbols.map((s) => (s.kind === 'note' ? s.positions[0] : null))).toEqual([-2, 0]);
  });

  it('reads rests', () => {
    const half = toPage(line(4, -0.25, 5.2, -0.25, 8).concat(line(5.2, -0.1, 4, -0.1, 8)));
    const whole = toPage(line(7, -0.75, 8.2, -0.75, 8).concat(line(8.2, -0.6, 7, -0.6, 8)));
    const r = recognize([quarterRest(1), half, whole], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols.map((s) => (s.kind === 'rest' ? s.value : s.kind))).toEqual([
      'quarter',
      'half',
      'whole',
    ]);
  });

  it('reads an eighth rest drawn as a 7', () => {
    const seven = toPage([...blob(2.2, -0.6).slice(40), ...line(2.6, -0.8, 1.9, 1.2, 10)]);
    const r = recognize([seven], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols[0]).toMatchObject({ kind: 'rest', value: 'eighth' });
  });

  it('reports a scratch-out as a box, not a note', () => {
    const zig: [number, number][] = [];
    for (let i = 0; i < 7; i++) zig.push([i % 2 ? 4 : 1, -0.5 + i * 0.15]);
    const r = recognize([toPage(zig)], frame);
    expect(r.symbols).toEqual([]);
    expect(r.scratches).toHaveLength(1);
    expect(r.scratches[0].box.minX).toBeCloseTo(10);
    expect(r.scratches[0].box.maxX).toBeCloseTo(40);
  });

  it('refuses to guess at a mark that fits no rule', () => {
    const squiggle = toPage(line(1, -4, 9, -3.5, 30));
    const r = recognize([squiggle], frame);
    expect(r.symbols).toEqual([]);
    expect(r.unknown).toEqual([0]);
  });

  it('reads a sharp drawn in four strokes as an accidental on the note to its right', () => {
    // A sharp centred on the middle line, then a quarter note on it.
    const sharp = [
      toPage(line(0.6, -1.4, 0.6, 1.6, 12)),
      toPage(line(1.2, -1.6, 1.2, 1.4, 12)),
      toPage(line(0.3, -0.3, 1.5, -0.6, 8)),
      toPage(line(0.3, 0.6, 1.5, 0.3, 8)),
    ];
    const r = recognize([...sharp, toPage(blob(2.6, 0)), upStem(2.6, 0)], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toHaveLength(1);
    expect(r.symbols[0]).toMatchObject({
      kind: 'note',
      positions: [0],
      accidentals: [{ position: 0, sign: 'sharp' }],
    });
  });

  it('reads a flat drawn in one stroke', () => {
    // Down the upright, then a bowl out to the right and back at its foot: a flat on B (0).
    const flat = toPage([
      ...line(0.6, -2.2, 0.6, 0.5, 14),
      ...Array.from({ length: 13 }, (_, i): [number, number] => {
        const a = Math.PI + (i / 12) * Math.PI * 1.5;
        return [0.95 + 0.4 * Math.cos(a), 0.05 + 0.45 * Math.sin(a)];
      }),
    ]);
    const r = recognize([flat, toPage(blob(2.4, 0)), upStem(2.4, 0)], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toHaveLength(1);
    expect(r.symbols[0]).toMatchObject({ accidentals: [{ position: 0, sign: 'flat' }] });
  });

  it('reads a natural drawn as an L and a 7', () => {
    // Natural on the space below the middle line (-1).
    const l = toPage([...line(0.6, -1.3, 0.6, 1.0, 12), ...line(0.6, 1.0, 1.3, 0.75, 6)]);
    const seven = toPage([...line(0.6, 0.15, 1.3, -0.1, 6), ...line(1.3, -0.1, 1.3, 2.2, 12)]);
    const r = recognize([l, seven, toPage(blob(2.5, 0.5)), upStem(2.5, 0.5)], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols[0]).toMatchObject({
      positions: [-1],
      accidentals: [{ position: -1, sign: 'natural' }],
    });
  });

  it('keeps reading a sign with no note beside it as unreadable', () => {
    const sharp = [
      toPage(line(0.6, -1.4, 0.6, 1.6, 12)),
      toPage(line(1.2, -1.6, 1.2, 1.4, 12)),
      toPage(line(0.3, -0.3, 1.5, -0.6, 8)),
      toPage(line(0.3, 0.6, 1.5, 0.3, 8)),
    ];
    const r = recognize(sharp, frame);
    expect(r.symbols.some((s) => s.kind === 'note' && s.accidentals)).toBe(false);
    expect(r.unknown.length).toBeGreaterThan(0);
  });

  it('reads an arc under two heads as a tie', () => {
    const arc = toPage(
      Array.from({ length: 21 }, (_, i): [number, number] => {
        const t = i / 20;
        return [2.4 + 3.2 * t, 1.6 + 0.6 * Math.sin(Math.PI * t)];
      }),
    );
    const r = recognize(
      [toPage(blob(2, 1)), upStem(2, 1), toPage(blob(6, 1)), upStem(6, 1), arc],
      frame,
    );
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toHaveLength(2);
    expect(r.ties).toHaveLength(1);
    expect(r.ties[0].x1).toBeCloseTo(24);
    expect(r.ties[0].x2).toBeCloseTo(56);
  });

  it('reads a tie on its own, for notes already on the page', () => {
    const arc = toPage(
      Array.from({ length: 21 }, (_, i): [number, number] => {
        const t = i / 20;
        return [1 + 3 * t, -2 - 0.5 * Math.sin(Math.PI * t)];
      }),
    );
    const r = recognize([arc], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toEqual([]);
    expect(r.ties).toHaveLength(1);
  });

  it('still reads a straight bar as a rest, not a tie', () => {
    const half = toPage(line(4, -0.25, 5.2, -0.25, 8).concat(line(5.2, -0.1, 4, -0.1, 8)));
    const r = recognize([half], frame);
    expect(r.ties).toEqual([]);
    expect(r.symbols[0]).toMatchObject({ kind: 'rest', value: 'half' });
  });

  it('reads a half-note chord on one stem', () => {
    const r = recognize([loop(2, 1), loop(2, 0), loop(2, -1), upStem(2, 1)], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toHaveLength(1);
    expect(r.symbols[0]).toMatchObject({ filled: false, stem: true, positions: [-2, 0, 2] });
  });

  it('reads a second written side by side as one stemless chord', () => {
    const r = recognize([loop(2, 0.5), loop(3.2, 0)], frame);
    expect(r.unknown).toEqual([]);
    expect(r.symbols).toHaveLength(1);
    expect(r.symbols[0]).toMatchObject({ stem: false, positions: [-1, 0] });
  });

  it('marks a head halfway between a line and a space as ambiguous', () => {
    const r = recognize([toPage(blob(2, 0.7)), upStem(2, 0.7)], frame);
    const n = r.symbols[0];
    expect(n.kind === 'note' && n.ambiguous?.length).toBe(1);
  });
});

describe('reversals', () => {
  it('ignores small wobbles', () => {
    const wobbly = line(0, 0, 5, 0, 50).map(([x, y], i) => ({ x: x + (i % 2) * 0.1, y }));
    expect(reversals(wobbly, 'x')).toBe(0);
  });
});
