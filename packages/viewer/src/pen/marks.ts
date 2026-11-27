/**
 * Marks written by hand around the notes: hairpins, dynamics, tuplet numbers and
 * articulations (staccato, accent, tenuto, marcato, fermata).
 *
 * Everything here works in staff spaces from the middle line, y growing downwards, like the
 * note recogniser. Marks are taken out of the ink before the notes are read, so a "p" under the
 * staff is never read as a note on a ledger line and an accent over a head never joins a chord.
 *
 * Two kinds of evidence keep notes from being taken for marks:
 * - Where the ink is. Dynamics, hairpins and tuplet numbers sit clear of the staff — every
 *   point of them beyond the outer lines. Articulations sit right above or below a head.
 * - What it looks like. Letters and digits are matched against templates (`glyphs.ts`) and
 *   must match closely; articulations are simple shapes with straight strokes.
 */
import {
  type PenBox,
  type PenPoint,
  boxOf,
  boxUnion,
  deviation,
  dist,
  pathLength,
  reversals,
} from './geometry';
import { matchGlyphs } from './glyphs';

export type ArticulationMark = 'staccato' | 'accent' | 'tenuto' | 'marcato' | 'fermata';

/** A mark, in staff spaces. */
export type RawMark =
  | { kind: 'hairpin'; type: 'crescendo' | 'decrescendo'; box: PenBox; strokes: number[] }
  | { kind: 'dynamic'; value: string; others: string[]; box: PenBox; strokes: number[] }
  | { kind: 'tuplet'; actual: number; box: PenBox; bracket: boolean; strokes: number[] }
  | {
      kind: 'articulation';
      articulation: ArticulationMark;
      x: number;
      y: number;
      strokes: number[];
    };

/** How far from the middle line (spaces) every point must be: off the outer lines (2), just. */
const CLEAR_OF_STAFF = 2.1;
/** The smallest a letter or a number is written, in spaces — a pen's notehead is under 1. */
const MIN_GLYPH = 1.1;
/** The farthest a letter or digit may be from its template ($P distance) and still be read. */
const GLYPH_MATCH = 1.35;

const sizeOf = (b: PenBox) => ({ w: b.maxX - b.minX, h: b.maxY - b.minY });

/** Points `i..j` of a stroke are nearly straight. */
const straight = (pts: PenPoint[], i: number, j: number) =>
  deviation(pts, i, j) <= Math.max(0.12, dist(pts[i], pts[j]) * 0.15);

/**
 * A wedge: two straight legs from a point. One stroke turning back on itself at the point, or
 * two strokes meeting there. Which way it opens says crescendo or decrescendo; how big it is
 * says hairpin or accent.
 */
function wedge(strokes: PenPoint[][]): { opens: 'right' | 'left'; box: PenBox } | null {
  let legs: [PenPoint, PenPoint][] = [];

  if (strokes.length === 1) {
    const pts = strokes[0];
    if (pts.length < 3 || reversals(pts, 'x') !== 1) return null;
    // The point is the stroke's sideways extreme, somewhere in the middle of it.
    let k = 0;
    const first = pts[0];
    const last = pts[pts.length - 1];
    const leftward = (first.x + last.x) / 2 > pts[Math.floor(pts.length / 2)].x;

    for (let i = 1; i < pts.length - 1; i++) {
      if (leftward ? pts[i].x < pts[k].x : pts[i].x > pts[k].x) k = i;
    }
    if (k === 0 || k === pts.length - 1) return null;
    if (!straight(pts, 0, k) || !straight(pts, k, pts.length - 1)) return null;
    legs = [
      [pts[k], first],
      [pts[k], last],
    ];
  } else if (strokes.length === 2) {
    const [a, b] = strokes;
    if (a.length < 2 || b.length < 2) return null;
    if (!straight(a, 0, a.length - 1) || !straight(b, 0, b.length - 1)) return null;
    // The two ends nearest each other are the point.
    const ends = (s: PenPoint[]) => [s[0], s[s.length - 1]];
    let best: { d: number; pa: PenPoint; pb: PenPoint; oa: PenPoint; ob: PenPoint } | null = null;

    for (const [pa, oa] of [ends(a), [...ends(a)].reverse()]) {
      for (const [pb, ob] of [ends(b), [...ends(b)].reverse()]) {
        const d = dist(pa, pb);
        if (!best || d < best.d) best = { d, pa, pb, oa, ob };
      }
    }
    if (!best) return null;
    const span = Math.max(dist(best.pa, best.oa), dist(best.pb, best.ob));
    if (best.d > Math.max(0.5, span * 0.25)) return null;
    const tip = { x: (best.pa.x + best.pb.x) / 2, y: (best.pa.y + best.pb.y) / 2 };
    legs = [
      [tip, best.oa],
      [tip, best.ob],
    ];
  } else {
    return null;
  }

  const [[tip, e1], [, e2]] = legs;
  // Both legs run the same way from the point, and spread apart up and down.
  const d1 = e1.x - tip.x;
  const d2 = e2.x - tip.x;
  if (Math.sign(d1) !== Math.sign(d2) || Math.min(Math.abs(d1), Math.abs(d2)) < 0.3) return null;
  const spread = Math.abs(e1.y - e2.y);
  const reach = Math.max(Math.abs(d1), Math.abs(d2));
  if (spread < 0.25 || spread > reach * 1.6) return null;
  // One leg above the point, one below — not a "V" with both on one side.
  if (
    (e1.y - tip.y) * (e2.y - tip.y) > 0 &&
    Math.min(Math.abs(e1.y - tip.y), Math.abs(e2.y - tip.y)) > spread * 0.25
  ) {
    return null;
  }
  return { opens: d1 > 0 ? 'right' : 'left', box: boxOf(strokes.flat()) };
}

/** A caret: two straight legs meeting at a point above (^) or below (v) them. */
function caret(pts: PenPoint[]): boolean {
  if (pts.length < 3 || reversals(pts, 'y') !== 1) return false;
  const { w, h } = sizeOf(boxOf(pts));
  if (w < 0.35 || w > 1.8 || h < 0.3 || h > 1.8) return false;
  let k = 0;
  const top = (pts[0].y + pts[pts.length - 1].y) / 2 > pts[Math.floor(pts.length / 2)].y;

  for (let i = 1; i < pts.length - 1; i++) {
    if (top ? pts[i].y < pts[k].y : pts[i].y > pts[k].y) k = i;
  }
  if (k === 0 || k === pts.length - 1) return false;
  // The point is between the ends sideways.
  const lo = Math.min(pts[0].x, pts[pts.length - 1].x);
  const hi = Math.max(pts[0].x, pts[pts.length - 1].x);
  if (pts[k].x < lo - 0.1 || pts[k].x > hi + 0.1) return false;
  return straight(pts, 0, k) && straight(pts, k, pts.length - 1);
}

/** A short level line drawn in one sweep: a tenuto. */
function dash(pts: PenPoint[]): boolean {
  const { w, h } = sizeOf(boxOf(pts));
  if (w < 0.45 || w > 1.8 || h > Math.max(0.3, w * 0.25)) return false;
  return reversals(pts, 'x') === 0 && straight(pts, 0, pts.length - 1);
}

/** A dot: small and short. */
function dotLike(pts: PenPoint[]): boolean {
  const { w, h } = sizeOf(boxOf(pts));
  return Math.max(w, h) <= 0.5 && pathLength(pts) <= 1.8;
}

/** An arc bowing upwards over its ends, as a fermata's is. */
function domeArc(pts: PenPoint[]): boolean {
  const { w, h } = sizeOf(boxOf(pts));
  if (w < 0.8 || w > 4 || h < 0.25 || h > w * 0.9) return false;
  if (reversals(pts, 'x') > 0) return false;
  const ends = Math.min(pts[0].y, pts[pts.length - 1].y);
  return boxOf(pts).minY < ends - Math.max(0.2, w * 0.15);
}

/** Strokes clear of the staff that sit close together, as clusters: the letters of one word. */
function clearClusters(prepared: PenPoint[][], skip: Set<number>): number[][] {
  const items = prepared
    .map((pts, i) => ({ i, box: pts.length ? boxOf(pts) : null }))
    .filter(
      (it): it is { i: number; box: PenBox } =>
        !!it.box &&
        !skip.has(it.i) &&
        (it.box.maxY < -CLEAR_OF_STAFF || it.box.minY > CLEAR_OF_STAFF),
    );
  const clusters: { members: number[]; box: PenBox }[] = [];

  for (const it of [...items].sort((a, b) => a.box.minX - b.box.minX)) {
    const side = it.box.maxY < 0 ? -1 : 1;
    const near = clusters.find((c) => {
      const cSide = c.box.maxY < 0 ? -1 : 1;
      if (cSide !== side) return false;
      const height = Math.max(c.box.maxY - c.box.minY, it.box.maxY - it.box.minY, 1);
      const gapX = Math.max(0, it.box.minX - c.box.maxX, c.box.minX - it.box.maxX);
      const overlapY = Math.min(c.box.maxY, it.box.maxY) - Math.max(c.box.minY, it.box.minY);
      return gapX <= Math.max(0.8, height * 0.6) && overlapY > -0.4 * height;
    });

    if (near) {
      near.members.push(it.i);
      near.box = boxUnion([near.box, it.box]);
    } else {
      clusters.push({ members: [it.i], box: it.box });
    }
  }
  return clusters.map((c) => c.members);
}

/** A tuplet bracket's piece: a long flat line, maybe with a hook at an end. */
function bracketPiece(pts: PenPoint[]): boolean {
  const { w, h } = sizeOf(boxOf(pts));
  return w >= 1.2 && h <= Math.min(1, w * 0.5);
}

/**
 * Hairpins, dynamics and tuplet numbers: ink clear of the staff, above or below it. Returns the
 * marks and leaves everything else for the notes.
 */
export function findClearMarks(prepared: PenPoint[][], skip: Set<number> = new Set()): RawMark[] {
  const marks: RawMark[] = [];

  for (const members of clearClusters(prepared, skip)) {
    const strokes = members.map((i) => prepared[i]);
    const box = boxOf(strokes.flat());
    const { w, h } = sizeOf(box);

    // A hairpin is long; a short wedge out here is an accent, read with the articulations.
    const pin = w >= 2 ? wedge(strokes) : null;

    if (pin) {
      marks.push({
        kind: 'hairpin',
        type: pin.opens === 'right' ? 'crescendo' : 'decrescendo',
        box: pin.box,
        strokes: members,
      });
      continue;
    }
    // Letters and numbers are written bigger than a notehead: a small scribble out here is a
    // head on a ledger line.
    if (Math.max(w, h) < MIN_GLYPH) continue;

    // A number with a bracket either side: the bracket lines set its span.
    const flat = members.filter((i) => bracketPiece(prepared[i]));
    const rest = members.filter((i) => !flat.includes(i));

    if (flat.length > 0 && rest.length > 0) {
      const [digit] = matchGlyphs(
        rest.map((i) => prepared[i]),
        ['digit'],
      );

      if (digit && digit.distance <= GLYPH_MATCH) {
        marks.push({
          kind: 'tuplet',
          actual: Number(digit.name),
          box,
          bracket: true,
          strokes: members,
        });
        continue;
      }
    }

    const matches = matchGlyphs(strokes);
    const best = matches[0];
    if (!best || best.distance > GLYPH_MATCH) continue;

    if (best.kind === 'digit') {
      marks.push({
        kind: 'tuplet',
        actual: Number(best.name),
        box,
        bracket: false,
        strokes: members,
      });
    } else {
      const others = matches
        .filter((m) => m.kind === 'dynamic' && m.name !== best.name)
        .slice(0, 3)
        .map((m) => m.name);
      marks.push({ kind: 'dynamic', value: best.name, others, box, strokes: members });
    }
  }
  return marks;
}

/**
 * Articulations on the notes: a shape right above or below a head. `heads` are the heads on
 * the page and the ones just written, in staff spaces. A mark must be a stroke on its own —
 * touching nothing — so a flag, a beam or a stem is never taken for one.
 */
export function findArticulations(
  prepared: PenPoint[][],
  skip: Set<number>,
  heads: PenPoint[],
): RawMark[] {
  const marks: RawMark[] = [];
  const boxes = prepared.map((pts) => (pts.length ? boxOf(pts) : null));
  const used = new Set<number>();

  const alone = (i: number) => {
    const a = boxes[i];
    if (!a) return false;
    return boxes.every((b, j) => {
      if (j === i || !b || skip.has(j)) return true;
      const pad = 0.15;
      return (
        a.minX - pad > b.maxX ||
        b.minX - pad > a.maxX ||
        a.minY - pad > b.maxY ||
        b.minY - pad > a.maxY
      );
    });
  };

  /** The head this mark is over or under: straight above or below, a little clear of it. */
  const headFor = (x: number, y: number, reachY = 4) =>
    heads
      .filter(
        (hd) =>
          Math.abs(hd.x - x) <= 1.1 && Math.abs(hd.y - y) >= 0.55 && Math.abs(hd.y - y) <= reachY,
      )
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];

  // A fermata: a dome with a dot under it. The two never touch.
  prepared.forEach((pts, i) => {
    if (skip.has(i) || !pts.length || !domeArc(pts)) return;
    const arc = boxes[i]!;
    const dot = prepared.findIndex(
      (q, j) =>
        j !== i &&
        !skip.has(j) &&
        q.length > 0 &&
        dotLike(q) &&
        boxes[j]!.minX >= arc.minX &&
        boxes[j]!.maxX <= arc.maxX &&
        boxes[j]!.minY > arc.minY &&
        boxes[j]!.maxY < arc.maxY + 0.6,
    );
    if (dot < 0) return;
    const x = (arc.minX + arc.maxX) / 2;
    const near = heads.some((hd) => Math.abs(hd.x - x) <= 2);
    if (!near) return;
    used.add(i);
    used.add(dot);
    marks.push({
      kind: 'articulation',
      articulation: 'fermata',
      x,
      y: arc.minY,
      strokes: [i, dot],
    });
  });

  prepared.forEach((pts, i) => {
    if (skip.has(i) || used.has(i) || !pts.length || !alone(i)) return;
    const b = boxes[i]!;
    const x = (b.minX + b.maxX) / 2;
    const y = (b.minY + b.maxY) / 2;
    let articulation: ArticulationMark | null = null;

    if (dotLike(pts)) articulation = 'staccato';
    else if (dash(pts)) articulation = 'tenuto';
    else if (caret(pts)) articulation = 'marcato';
    else {
      const { w } = sizeOf(b);
      const pin = w < 2 ? wedge([pts]) : null;
      if (pin && pin.opens === 'left') articulation = 'accent';
    }
    if (!articulation) return;
    // A dot level with a head is the dot that lengthens it, not a staccato.
    if (!headFor(x, y)) return;
    used.add(i);
    marks.push({ kind: 'articulation', articulation, x, y, strokes: [i] });
  });
  return marks;
}
