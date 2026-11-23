/** Geometry shared by the pen recognisers. Everything is in whatever units the caller uses. */

export interface PenPoint {
  x: number;
  y: number;
  /** Stylus pressure (0..1) when available, used for tapered calligraphy ink. */
  p?: number;
}

export interface PenBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** A movement back the other way shorter than this (in spaces) is a wobble, not a turn. */
const TURN = 0.3;

export function boxOf(pts: PenPoint[]): PenBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function dist(a: PenPoint, b: PenPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function pathLength(pts: PenPoint[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  return len;
}

/** How many times the stroke turns back along one axis, ignoring wobbles. */
export function reversals(pts: PenPoint[], axis: 'x' | 'y'): number {
  if (pts.length < 2) return 0;
  let count = 0;
  let dir = 0;
  let extreme = pts[0][axis];

  for (const p of pts) {
    const v = p[axis];

    if (dir >= 0 && v > extreme) {
      extreme = v;
      dir = dir || 1;
    } else if (dir <= 0 && v < extreme) {
      extreme = v;
      dir = dir || -1;
    }
    if (dir > 0 && extreme - v > TURN) {
      count++;
      dir = -1;
      extreme = v;
    } else if (dir < 0 && v - extreme > TURN) {
      count++;
      dir = 1;
      extreme = v;
    }
  }
  return count;
}

/** Furthest any point strays from the straight line between the first and last. */
export function deviation(pts: PenPoint[], i: number, j: number): number {
  const a = pts[i];
  const b = pts[j];
  const len = dist(a, b) || 1;
  let worst = 0;

  for (let k = i + 1; k < j; k++) {
    const p = pts[k];
    const d = Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / len;
    if (d > worst) worst = d;
  }
  return worst;
}

export const boxUnion = (boxes: PenBox[]): PenBox => ({
  minX: Math.min(...boxes.map((b) => b.minX)),
  minY: Math.min(...boxes.map((b) => b.minY)),
  maxX: Math.max(...boxes.map((b) => b.maxX)),
  maxY: Math.max(...boxes.map((b) => b.maxY)),
});

/** Strokes whose boxes touch, as groups: the strokes of one sign cross each other. */
export function touchingGroups(prepared: PenPoint[][]): number[][] {
  const boxes = prepared.map((pts) => (pts.length ? boxOf(pts) : null));
  const parent = prepared.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const pad = 0.15;

  for (let a = 0; a < boxes.length; a++) {
    for (let b = a + 1; b < boxes.length; b++) {
      const A = boxes[a];
      const B = boxes[b];
      if (!A || !B) continue;
      if (A.minX - pad > B.maxX || B.minX - pad > A.maxX) continue;
      if (A.minY - pad > B.maxY || B.minY - pad > A.maxY) continue;
      parent[find(a)] = find(b);
    }
  }

  const groups = new Map<number, number[]>();
  prepared.forEach((pts, i) => {
    if (!pts.length) return;
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), i]);
  });
  return [...groups.values()];
}
