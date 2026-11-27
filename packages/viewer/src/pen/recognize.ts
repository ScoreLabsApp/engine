/**
 * Reads handwritten notation from pen or finger strokes on one staff.
 *
 * Pitch never comes from the shape: a notehead's height on the staff says which note it is,
 * so all this has to decide is what each mark *is* — a head, a stem, a flag, a beam, a dot, a
 * rest, or a scratch-out. Everything is measured in staff spaces from the middle line (y grows
 * downwards), so the same rules hold at any zoom and any staff size.
 *
 * Handwriting is read the way people write it, not the way it is engraved:
 * - A stem is found anywhere inside a stroke, so a head, its stem and a flag — or two notes and
 *   the beam between them, ⊓ — can be drawn without lifting.
 * - Writing larger than the staff is fine: flags, dots and heads are looked for at the size the
 *   stem was drawn, while pitch still comes from the staff.
 * - A flagged or beamed stem needs no visible head: the note is where the stem ends. With a
 *   fingertip a small solid head is hard to draw, so people start the stem on the note instead.
 * - Notes are on or near the staff. A mark far above it at the top of a stem that ends on the
 *   staff is a flag, and the note is at the bottom.
 *
 * Nothing here guesses beyond that. A mark that fits no rule is reported as unknown, and the
 * caller keeps the ink rather than writing something the person did not mean.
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
  touchingGroups,
} from './geometry';
import { type ArticulationMark, findArticulations, findClearMarks } from './marks';

export type { PenBox, PenPoint } from './geometry';
export { reversals } from './geometry';

export type PenStroke = PenPoint[];

/** Where the staff is on the page: its middle line and the gap between two lines. */
export interface StaffFrame {
  middleY: number;
  space: number;
}

export type RestValue = 'whole' | 'half' | 'quarter' | 'eighth';

export type AccidentalSign = 'sharp' | 'flat' | 'natural';

export interface PenNote {
  kind: 'note';
  /** Left edge of the event, in page units — what orders events in the bar. */
  x: number;
  /** Centre of the first head, in page units — what picks the slot it is written into. */
  headX: number;
  /** Staff positions of the heads, in half spaces up from the middle line, low to high. */
  positions: number[];
  filled: boolean;
  stem: boolean;
  /** Flags, or beams joining this note to its neighbour. */
  flags: number;
  dots: number;
  /** Accidentals written before heads, by staff position. */
  accidentals?: { position: number; sign: AccidentalSign }[];
  /**
   * Heads that sat almost halfway between a line and a space, with the position they would
   * have been on the other side — what the alternatives row offers.
   */
  ambiguous?: { position: number; other: number }[];
}

/** A tie: an arc from one notehead to the next, in page units. */
export interface PenTie {
  x1: number;
  x2: number;
  /** Height of its ends. */
  y: number;
}

export interface PenRest {
  kind: 'rest';
  x: number;
  headX: number;
  value: RestValue;
  dots: number;
}

export type PenSymbol = PenNote | PenRest;

export interface Recognition {
  /** What was written, left to right. */
  symbols: PenSymbol[];
  /** Scratch-outs, as boxes in page units, and the strokes that drew them. */
  scratches: { box: PenBox; stroke: number }[];
  /** Ties, for the caller to join to the notes at their ends. */
  ties: PenTie[];
  /** Strokes that fit no rule. */
  unknown: number[];
  /** Other ways the same ink could be read, best first, for the person to pick from. */
  alternatives: PenSymbol[][];
  /** Hairpins, dynamics, tuplet numbers and articulations, for the caller to put on notes. */
  marks: PenMark[];
}

/** A mark written around the notes, in page units. */
export type PenMark =
  | { kind: 'hairpin'; type: 'crescendo' | 'decrescendo'; x1: number; x2: number; y: number }
  | { kind: 'dynamic'; value: string; others: string[]; x1: number; x2: number; y: number }
  | { kind: 'tuplet'; actual: number; x1: number; x2: number; y: number; bracket: boolean }
  | { kind: 'articulation'; articulation: ArticulationMark; x: number; y: number };

/** What is already on the page near the ink, in page units. */
export interface PenContext {
  /** Noteheads (and rests) of the staff, to put articulations on. */
  heads?: PenPoint[];
}

type PieceKind =
  | 'dot'
  | 'stem'
  | 'beam'
  | 'scratch'
  | 'block'
  | 'headFilled'
  | 'headHollow'
  | 'quarterRest'
  | 'eighthRest'
  | 'tie'
  | 'other';

type Side = 'top' | 'bottom';

interface Piece {
  id: number;
  stroke: number;
  pts: PenPoint[];
  kind: PieceKind;
  box: PenBox;
  cx: number;
  cy: number;
  used: boolean;
  /** Cut out of a longer stroke next to a stem, rather than drawn on its own. */
  attached: boolean;
  /** For a beam: the stems it joins (its two ends first, then any under it), and at which end. */
  joins?: number[];
  side?: Side;
}

/** Points closer than this (in spaces) are merged before measuring — pen sampling noise. */
const RESAMPLE = 0.12;
/** How long a stem is when drawn at the size of the staff, in spaces. */
const STEM = 3.3;
/** A note more than this far from the middle line (in spaces) is three spaces off the staff. */
const FAR_OFF_STAFF = 5;
/** A stem end within this of the middle line (in spaces) is on the staff or just beside it. */
const NEAR_STAFF = 3.5;
/** The narrowest head, in spaces: a pen head drawn at zoom 1 can be under half a space wide. */
const MIN_HEAD_W = 0.35;
/** Up to this size (spaces), a scribble this dense is a filled head even if it is not closed. */
const SMALL_HEAD = 1;
const SMALL_FILLED_DENSITY = 2;

/** Drops points closer than `RESAMPLE` to the last one kept, so speed does not change the shape. */
function resample(pts: PenPoint[]): PenPoint[] {
  if (pts.length === 0) return pts;
  const out = [pts[0]];

  for (let i = 1; i < pts.length; i++) {
    if (dist(pts[i], out[out.length - 1]) >= RESAMPLE) out.push(pts[i]);
  }

  const last = pts[pts.length - 1];
  if (out[out.length - 1] !== last && dist(last, out[out.length - 1]) > 0) out.push(last);
  return out;
}

/**
 * Whether points i..j make a stem: tall, near vertical (a finger leans, so up to about 17°)
 * and straight enough — a long stem drawn with a finger bows a little, so the allowance grows
 * with its length.
 */
function isStemRun(pts: PenPoint[], i: number, j: number): boolean {
  const dy = Math.abs(pts[j].y - pts[i].y);
  if (dy < 1.8) return false;
  if (Math.abs(pts[j].x - pts[i].x) > dy * 0.3) return false;
  return deviation(pts, i, j) <= Math.max(0.25, dy * 0.1);
}

/** The longest stem run between `lo` and `hi`, or null. */
function longestRun(pts: PenPoint[], lo: number, hi: number): [number, number] | null {
  let best: [number, number] | null = null;
  let bestLen = 0;

  for (let i = lo; i < hi; i++) {
    for (let j = hi; j > i; j--) {
      const dy = Math.abs(pts[j].y - pts[i].y);
      if (dy <= bestLen) break;
      if (!isStemRun(pts, i, j)) continue;
      best = [i, j];
      bestLen = dy;
      break;
    }
  }
  return best;
}

/** Every stem run in a stroke, in drawing order, none overlapping. */
function stemRuns(pts: PenPoint[], lo = 0, hi = pts.length - 1): [number, number][] {
  if (hi - lo < 2) return [];
  const run = longestRun(pts, lo, hi);
  if (!run) return [];
  return [...stemRuns(pts, lo, run[0]), run, ...stemRuns(pts, run[1], hi)];
}

/**
 * A tie or a slur: one shallow arc, drawn in one sweep from one end to the other, bowing to one
 * side all the way. A rest bar is straight or scribbled back and forth; a beam is straight.
 */
function isArc(pts: PenPoint[], w: number, h: number, len: number): boolean {
  if (w < 1.2 || h > w * 0.5) return false;
  if (reversals(pts, 'x') > 0) return false;
  const a = pts[0];
  const b = pts[pts.length - 1];
  if (Math.abs(b.x - a.x) < w * 0.8) return false;
  if (len > (w + 2 * h) * 1.25) return false;
  // A tie bows a good part of its width; a long slur over many notes is flatter, but still
  // bows more than a straight line drawn by hand wobbles.
  if (deviation(pts, 0, pts.length - 1) < Math.max(0.2, Math.min(w * 0.08, 0.5))) return false;
  // Bows one way only: every point is on the same side of the line joining the ends.
  const side = (p: PenPoint) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  let pos = 0;
  let neg = 0;
  const chord = dist(a, b) || 1;

  for (const p of pts) {
    const d = side(p) / chord;
    if (d > 0.08) pos++;
    else if (d < -0.08) neg++;
  }
  return Math.min(pos, neg) <= pts.length * 0.05;
}

function classify(pts: PenPoint[]): PieceKind {
  const box = boxOf(pts);
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const len = pathLength(pts);
  const size = Math.max(w, h);

  if (size <= 0.5 && len <= 1.8) return 'dot';

  const chord = dist(pts[0], pts[pts.length - 1]);
  if (h >= 1.8 && w <= h * 0.3 && chord >= len * 0.8) return 'stem';

  const xTurns = reversals(pts, 'x');
  if (xTurns >= 4 && w >= 1.6) return 'scratch';

  if (isArc(pts, w, h, len)) return 'tie';

  // A short thick bar: a whole or half rest — or, between two stems, a beam (see `linkBeams`).
  // Wider than three spaces it is a line, not a rest — a beam on its own, or a slip.
  if (w >= 0.6 && w <= 3 && h <= 0.75 && h < w * 0.5) return 'block';

  if (w >= MIN_HEAD_W && w <= 2.2 && h >= 0.35 && h <= 1.7) {
    const density = len / (w + h);
    if (density >= 2.6) return 'headFilled';
    // A pen's quick scribble at the size of a real head goes round only once and a half or so,
    // and need not end where it started; a hollow head that small is one neat loop.
    if (density >= SMALL_FILLED_DENSITY && size <= SMALL_HEAD) return 'headFilled';
    // A hollow head is one loop: it ends about where it started.
    if (chord <= size * 0.6 && density >= 1.2) return 'headHollow';
  }

  // A fingertip draws a much bigger loop than a pen does; a closed one is still a hollow head.
  if (w >= MIN_HEAD_W && w <= 4 && h >= 0.35 && h <= 3.5 && chord <= size * 0.35) {
    const density = len / (w + h);
    if (density >= 1.2 && density < 2.6) return 'headHollow';
  }

  // A quarter rest zigzags all the way down; an eighth rest's hook may be scribbled, but below
  // it the "7" is one straight line. So the turns that count are the ones in the lower half.
  const lowerTurns = reversals(
    pts.filter((p) => p.y > box.minY + h * 0.45),
    'x',
  );

  // An eighth rest is a "7": a hook at the top right, then a line down to the left.
  if (h >= 1 && h <= 2.8 && w >= 0.4 && w <= 2 && lowerTurns === 0) {
    let lowest = pts[0];
    let rightmost = pts[0];

    for (const p of pts) {
      if (p.y > lowest.y) lowest = p;
      if (p.x > rightmost.x) rightmost = p;
    }
    if (rightmost.x - lowest.x >= 0.3 && rightmost.y < lowest.y - h * 0.5) return 'eighthRest';
  }

  if (h >= 1.8 && h <= 4.2 && w >= 0.4 && w <= 2 && xTurns >= 2 && lowerTurns >= 1)
    return 'quarterRest';

  return 'other';
}

let nextId = 0;

/** A curve that is part of a longer stroke is a flag or a tail, never a tie. */
const attachedKind = (kind: PieceKind, attached: boolean): PieceKind =>
  attached && kind === 'tie' ? 'other' : kind;

function makePiece(stroke: number, pts: PenPoint[], kind?: PieceKind, attached = false): Piece {
  const box = boxOf(pts);
  return {
    id: nextId++,
    stroke,
    pts,
    kind: kind ?? attachedKind(classify(pts), attached),
    box,
    cx: (box.minX + box.maxX) / 2,
    cy: (box.minY + box.maxY) / 2,
    used: false,
    attached,
  };
}

/** Which end of the stem from i to j the point at `k` (i or j) is. */
const endAt = (pts: PenPoint[], i: number, j: number, k: number): Side =>
  pts[k].y <= Math.min(pts[i].y, pts[j].y) + 1e-9 ? 'top' : 'bottom';

/**
 * Splits a stroke at its stems. What lies between two stems and joins the same end of both is
 * a beam; what hangs off a stem's end is a head or a flag, decided once the stems are known.
 */
function piecesOf(stroke: number, pts: PenPoint[]): Piece[] {
  const whole = makePiece(stroke, pts);
  if (['dot', 'stem', 'block', 'headFilled', 'headHollow', 'tie'].includes(whole.kind))
    return [whole];

  let runs = stemRuns(pts);
  // Going down a stem and part of the way back up retraces it; only the longer run is a stem.
  runs = runs.filter((r, n) => {
    const other = runs[n + 1] ?? runs[n - 1];
    if (!other) return true;
    const touching = Math.abs(other[0] - r[1]) <= 2 || Math.abs(r[0] - other[1]) <= 2;
    const sameX = Math.abs(pts[other[0]].x - pts[r[0]].x) < 0.6;
    const shorter =
      Math.abs(pts[r[1]].y - pts[r[0]].y) < Math.abs(pts[other[1]].y - pts[other[0]].y);
    return !(touching && sameX && shorter);
  });
  if (runs.length === 0) return [whole];

  const stems = runs.map(([i, j]) => makePiece(stroke, pts.slice(i, j + 1), 'stem', true));
  const pieces: Piece[] = [...stems];
  let beams = 0;

  const addPart = (from: number, to: number): Piece | null => {
    if (to - from < 1) return null;
    const part = pts.slice(from, to + 1);
    const b = boxOf(part);
    if (Math.max(b.maxX - b.minX, b.maxY - b.minY) < 0.3) return null;
    const piece = makePiece(stroke, part, undefined, true);
    pieces.push(piece);
    return piece;
  };

  addPart(0, runs[0][0]);
  for (let n = 0; n + 1 < runs.length; n++) {
    const [ai, aj] = runs[n];
    const [bi, bj] = runs[n + 1];
    const part = addPart(aj, bi);
    if (!part) continue;
    const sideA = endAt(pts, ai, aj, aj);
    const sideB = endAt(pts, bi, bj, bi);
    const w = part.box.maxX - part.box.minX;
    const h = part.box.maxY - part.box.minY;

    if (sideA === sideB && w >= 0.8 && h <= Math.max(1.5, w * 0.8)) {
      part.kind = 'beam';
      part.joins = [stems[n].id, stems[n + 1].id];
      part.side = sideA;
      beams++;
    }
  }
  addPart(runs[runs.length - 1][1], pts.length - 1);

  // A rest-shaped or zigzag stroke is only taken apart when that finds music in it — a head
  // or a beam. An eighth rest's small hook, or a scratch-out, stays what it was.
  const hasHead = pieces.some((p) => p.kind === 'headFilled' || p.kind === 'headHollow');

  // An eighth rest's slanted line and scribbled hook look like a stem and a head; only a stem
  // as upright as an engraved one (about 11°) is taken out of it.
  if (whole.kind === 'eighthRest') {
    const upright = stems.every(
      (st) => st.box.maxX - st.box.minX <= (st.box.maxY - st.box.minY) * 0.2,
    );
    if (!upright) return [whole];
  }
  if (whole.kind !== 'other' && !hasHead && beams === 0) {
    if (whole.kind !== 'scratch') return [whole];
    // A scratch with a stem in it might still be a note with a scribbled head; only a stroke
    // that turns back and forth across most of its width is a scratch.
    const tall = stems.some((s) => s.box.maxY - s.box.minY >= 2.5);
    if (!tall) return [whole];
  }
  return pieces;
}

const toStaff = (frame: StaffFrame) => (p: PenPoint) => ({
  x: p.x / frame.space,
  y: (p.y - frame.middleY) / frame.space,
});

interface Draft {
  x: number;
  headX: number;
  /** Head heights (staff spaces from the middle line), one per head. */
  heads: number[];
  filled: boolean;
  rest?: RestValue;
  stem: boolean;
  flags: number;
  dots: number;
  /** Accidentals attached to heads, by head height. */
  accidentals: { y: number; sign: AccidentalSign }[];
  right: number;
  top: number;
  bottom: number;
  /** The size it was written at, as a multiple of the staff's own. */
  scale: number;
}

const MARK_KINDS: PieceKind[] = [
  'headFilled',
  'headHollow',
  'other',
  'block',
  'dot',
  'eighthRest',
  'quarterRest',
];

const isHeadKind = (p: Piece) => p.kind === 'headFilled' || p.kind === 'headHollow';

/** Highest and lowest note heights accepted, in spaces from the middle line: 4 ledger lines. */
const STAFF_REACH = 8;

function shapeOf(m: Piece) {
  const w = m.box.maxX - m.box.minX;
  const h = m.box.maxY - m.box.minY;
  const size = Math.max(w, h);
  return {
    size,
    dense: pathLength(m.pts) / (w + h || 1) >= (size <= SMALL_HEAD ? SMALL_FILLED_DENSITY : 2.6),
    closed: dist(m.pts[0], m.pts[m.pts.length - 1]) <= size * 0.6,
  };
}

/**
 * Whether a mark at a stem's end is a head rather than a flag: a filled scribble or a closed
 * loop. A flag is an open curve.
 */
function headLike(m: Piece): boolean {
  if (isHeadKind(m)) return true;
  const { size, dense, closed } = shapeOf(m);
  return size >= 0.4 && size <= 4.5 && (dense || closed);
}

/** Overlapping pieces of one scribbled head, cut apart by the stems found inside it, as one. */
function mergeOverlapping(marks: Piece[]): Piece[] {
  const out: Piece[] = [];

  for (const m of marks) {
    // Real overlap, not just touching: stacked chord heads sit next to each other.
    const hit = out.find((o) => {
      const ox = Math.min(m.box.maxX, o.box.maxX) - Math.max(m.box.minX, o.box.minX);
      const oy = Math.min(m.box.maxY, o.box.maxY) - Math.max(m.box.minY, o.box.minY);
      const smaller = Math.min(m.box.maxY - m.box.minY, o.box.maxY - o.box.minY);
      return ox > 0 && oy > smaller * 0.3;
    });

    if (!hit) {
      out.push({ ...m, box: { ...m.box } });
      continue;
    }
    hit.pts = [...hit.pts, ...m.pts];
    hit.box = boxOf(hit.pts);
    hit.cx = (hit.box.minX + hit.box.maxX) / 2;
    hit.cy = (hit.box.minY + hit.box.maxY) / 2;
    hit.attached = hit.attached || m.attached;
    if (m.kind === 'headFilled' || shapeOf(hit).dense) hit.kind = 'headFilled';
  }
  return out;
}

/** A head's height: the middle of a solid scribble, or the tip of a line that ends in one. */
function headY(mark: Piece, stemEnd: PenPoint): number {
  const h = mark.box.maxY - mark.box.minY;
  const { dense, closed } = shapeOf(mark);
  if (!mark.attached || dense || closed) return mark.cy;
  // A mark drawn on from the stem is mostly the line leading to it: the head is at the far end
  // — if that end is past the stem's. A tail that turns back up along the stem leaves the
  // note where the stem ends.
  let far = mark.pts[0];
  for (const p of mark.pts) if (dist(p, stemEnd) > dist(far, stemEnd)) far = p;
  const below = stemEnd.y >= mark.cy - h; // the head end is the stem's bottom
  const past = below ? far.y > stemEnd.y - 0.3 : far.y < stemEnd.y + 0.3;
  if (!past) return stemEnd.y;
  const near = mark.pts.filter((p) => dist(p, far) <= 0.8);
  return near.reduce((s, p) => s + p.y, 0) / near.length;
}

/**
 * Beams drawn as strokes of their own: a bar running from one stem's tip to another's. Beams
 * found inside a stroke already know their stems.
 */
function linkBeams(pieces: Piece[], stems: Piece[]): void {
  for (const p of pieces) {
    if (p.used || p.kind === 'beam' || (p.kind !== 'block' && p.kind !== 'other')) continue;
    const w = p.box.maxX - p.box.minX;
    const h = p.box.maxY - p.box.minY;
    if (w < 1 || h > Math.max(1.2, w * 0.6)) continue;
    const left = p.pts.reduce((a, b) => (b.x < a.x ? b : a));
    const right = p.pts.reduce((a, b) => (b.x > a.x ? b : a));

    for (const side of ['top', 'bottom'] as Side[]) {
      const tip = (s: Piece) => (side === 'top' ? s.box.minY : s.box.maxY);

      const near = (s: Piece, q: PenPoint) => {
        const reach = Math.max(1, (s.box.maxY - s.box.minY) / STEM);
        return Math.abs(s.cx - q.x) <= 0.8 * reach && Math.abs(tip(s) - q.y) <= 1.2 * reach;
      };

      const a = stems.find((s) => near(s, left));
      const b = stems.find((s) => s !== a && near(s, right));

      if (a && b) {
        p.kind = 'beam';
        p.joins = [a.id, b.id];
        p.side = side;
        break;
      }
    }
  }
}

/**
 * A beam over three or more notes is drawn from the first stem to the last: the stems in
 * between whose tips touch it are under it too.
 */
function joinMiddleStems(beam: Piece, stems: Piece[]): void {
  if (!beam.joins || !beam.side) return;
  const [a, b] = beam.joins.map((id) => stems.find((s) => s.id === id));
  if (!a || !b) return;
  const lo = Math.min(a.cx, b.cx);
  const hi = Math.max(a.cx, b.cx);
  const joins: number[] = [...beam.joins];

  for (const s of stems) {
    if (joins.includes(s.id) || s.cx <= lo + 0.3 || s.cx >= hi - 0.3) continue;
    const tip = beam.side === 'top' ? s.box.minY : s.box.maxY;
    const under = beam.pts.reduce((p, q) => (Math.abs(q.x - s.cx) < Math.abs(p.x - s.cx) ? q : p));
    const reach = Math.max(1, (s.box.maxY - s.box.minY) / STEM);
    if (Math.abs(under.y - tip) <= 1.2 * reach) joins.push(s.id);
  }
  beam.joins = joins;
}

/** An accidental found in the ink, before the notes are read. Staff spaces. */
interface AccidentalMark {
  strokes: number[];
  sign: AccidentalSign;
  /** The height it marks: where its note's head should be. */
  y: number;
  box: PenBox;
  /** The size it was written at, as a multiple of an engraved one. */
  scale: number;
}

interface Upright {
  x: number;
  top: number;
  bottom: number;
}

/**
 * What one group of strokes is as a sign, from its upright lines and the short straight bars
 * between them. A notehead anywhere in it — a scribble, a loop — makes it no sign at all.
 */
function signOf(group: number[], prepared: PenPoint[][]): AccidentalMark | null {
  const uprights: Upright[] = [];
  const bars: PenBox[] = [];
  const others: PenPoint[][] = [];

  for (const n of group) {
    const pts = prepared[n];
    const runs = stemRuns(pts);
    const cuts = [0, ...runs.flatMap(([i, j]) => [i, j]), pts.length - 1];

    for (const [i, j] of runs) {
      const seg = pts.slice(i, j + 1);
      const b = boxOf(seg);
      uprights.push({ x: (b.minX + b.maxX) / 2, top: b.minY, bottom: b.maxY });
    }
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      const part = pts.slice(cuts[k], cuts[k + 1] + 1);
      if (part.length < 2) continue;
      const b = boxOf(part);
      const w = b.maxX - b.minX;
      const h = b.maxY - b.minY;
      if (Math.max(w, h) < 0.3) continue;
      const len = pathLength(part);
      const straight = deviation(part, 0, part.length - 1) <= Math.max(0.2, len * 0.15);
      if (straight && w >= 0.4 && h <= w && reversals(part, 'x') === 0) bars.push(b);
      else others.push(part);
    }
  }

  const box = boxUnion(group.map((n) => boxOf(prepared[n])));

  // A flat: one upright with a small bowl at its foot, on its right.
  if (uprights.length === 1 && others.length + bars.length > 0) {
    const [u] = uprights;
    const len = u.bottom - u.top;
    const bowl = boxUnion([...others.map(boxOf), ...bars]);
    const bowlY = (bowl.minY + bowl.maxY) / 2;

    if (
      bowl.minX >= u.x - 0.15 * len &&
      bowl.maxX >= u.x + 0.15 * len &&
      bowl.maxX - u.x <= 0.8 * len &&
      bowl.minY >= u.top + 0.3 * len &&
      bowlY >= u.top + 0.55 * len &&
      bowl.maxY <= u.bottom + 0.2 * len
    ) {
      return { strokes: group, sign: 'flat', y: bowlY, box, scale: Math.max(1, len / 2.5) };
    }
    return null;
  }

  // A sharp or a natural: two uprights and two bars, nothing else.
  if (uprights.length !== 2 || bars.length !== 2 || others.length > 0) return null;
  const [l, r] = [...uprights].sort((a, b) => a.x - b.x);
  const len = Math.max(l.bottom - l.top, r.bottom - r.top);
  const dx = r.x - l.x;
  if (dx < 0.15 * len || dx > 0.6 * len) return null;
  const [upper, lower] = [...bars].sort((a, b) => a.minY + a.maxY - b.minY - b.maxY);
  const upperY = (upper.minY + upper.maxY) / 2;
  const lowerY = (lower.minY + lower.maxY) / 2;
  if (lowerY - upperY < 0.2 * len) return null;
  // Both bars reach across from one upright to the other.
  const across = (b: PenBox) => b.minX <= l.x + 0.25 * dx && b.maxX >= r.x - 0.25 * dx;
  if (!across(upper) || !across(lower)) return null;
  const y = (upperY + lowerY) / 2;
  const scale = Math.max(1, len / 3);

  // A natural's left upright starts higher and its right one ends lower; a sharp's are level.
  const raised = r.top - l.top >= 0.2 * len && r.bottom - l.bottom >= 0.2 * len;

  if (raised && l.top < upperY && r.bottom > lowerY) {
    return { strokes: group, sign: 'natural', y, box, scale };
  }

  const overlap = Math.min(l.bottom, r.bottom) - Math.max(l.top, r.top);
  // Its bars cross the uprights inside their length; beams sit at a pair of stems' tips.
  const top = Math.max(l.top, r.top);
  const bottom = Math.min(l.bottom, r.bottom);
  const inside = upperY >= top + 0.15 * len && lowerY <= bottom - 0.15 * len;

  if (overlap >= 0.6 * Math.min(l.bottom - l.top, r.bottom - r.top) && inside) {
    return { strokes: group, sign: 'sharp', y, box, scale };
  }
  return null;
}

function findAccidentals(prepared: PenPoint[][]): AccidentalMark[] {
  return touchingGroups(prepared)
    .map((g) => signOf(g, prepared))
    .filter((m): m is AccidentalMark => m !== null);
}

/** Reads strokes already in staff spaces, leaving out `skip`, with accidentals found beforehand. */
function readStrokes(
  prepared: PenPoint[][],
  skip: Set<number>,
  frame: StaffFrame,
  accidentals: AccidentalMark[],
): { read: Recognition; attached: number; unattached: AccidentalMark[] } {
  const pieces = prepared.flatMap((pts, i) => (pts.length && !skip.has(i) ? piecesOf(i, pts) : []));
  const unknown = new Set<number>();
  const scratches: Recognition['scratches'] = [];
  const ties: PenTie[] = [];
  const drafts: Draft[] = [];

  for (const p of pieces) {
    if (p.kind !== 'scratch' || p.attached) continue;
    p.used = true;
    scratches.push({
      stroke: p.stroke,
      box: {
        minX: p.box.minX * frame.space,
        maxX: p.box.maxX * frame.space,
        minY: p.box.minY * frame.space + frame.middleY,
        maxY: p.box.maxY * frame.space + frame.middleY,
      },
    });
  }

  for (const p of pieces) {
    if (p.kind !== 'tie' || p.attached) continue;
    p.used = true;
    const ends = (p.pts[0].y + p.pts[p.pts.length - 1].y) / 2;
    ties.push({
      x1: p.box.minX * frame.space,
      x2: p.box.maxX * frame.space,
      y: ends * frame.space + frame.middleY,
    });
  }

  const stems = pieces.filter((p) => p.kind === 'stem');
  linkBeams(pieces, stems);
  const beams = pieces.filter((p) => p.kind === 'beam');
  beams.forEach((b) => joinMiddleStems(b, stems));

  // How far a mark is from a stem's nearer end, or from the stem itself when beside it. Going
  // sideways counts double: a chord's heads are stacked along one stem, a neighbour's are beside.
  // A slanted stem's ends are where its tips are, not above and below its middle.
  const tips = (s: Piece) => {
    const top = s.pts.reduce((p, q) => (q.y < p.y ? q : p));
    const bottom = s.pts.reduce((p, q) => (q.y > p.y ? q : p));
    return { top, bottom };
  };

  const gapTo = (m: Piece, q: PenPoint) => Math.hypot((m.cx - q.x) * 2, m.cy - q.y);

  const endGap = (m: Piece, s: Piece) => {
    const { top, bottom } = tips(s);
    return Math.min(gapTo(m, top), gapTo(m, bottom));
  };

  const sideGap = (m: Piece, s: Piece) => {
    const { top, bottom } = tips(s);
    if (m.cy < top.y) return gapTo(m, top);
    if (m.cy > bottom.y) return gapTo(m, bottom);
    return Math.abs(m.cx - s.cx) * 2;
  };

  // A head written with a stem of its own belongs to that stem, not to a neighbour's that
  // happens to reach it — heads written close together are otherwise read as chords.
  const ownedElsewhere = (m: Piece, stem: Piece, gap: number) =>
    headLike(m) &&
    stems.some(
      (t) =>
        t !== stem &&
        !t.used &&
        // A stem drawn twice over is one stem, not a neighbour.
        Math.abs(t.cx - stem.cx) >= 0.6 &&
        endGap(m, t) < Math.min(gap * 0.8, gap - 0.2),
    );

  for (const stem of stems) {
    const sx = stem.cx;
    const top = stem.box.minY;
    const bottom = stem.box.maxY;
    const scale = Math.max(1, Math.min(3, (bottom - top) / STEM));
    const tipPoint = (side: Side): PenPoint => ({ x: sx, y: side === 'top' ? top : bottom });

    // Marks at each end: anything not yet used whose middle is near that end and beside it.
    const marksAt = (side: Side) =>
      pieces.filter((m) => {
        if (m.used || m === stem) return false;
        if (!MARK_KINDS.includes(m.kind) && !(m.kind === 'scratch' && m.attached)) return false;
        const end = side === 'top' ? top : bottom;
        const reachX = 1.2 * scale + (m.box.maxX - m.box.minX) / 2;
        if (Math.abs(m.cx - sx) > reachX) return false;
        if (m.box.maxY < end - 1.6 * scale || m.box.minY > end + 1.6 * scale) return false;
        // Its middle must be past or about at this end — not halfway up the stem.
        if (side === 'top' ? m.cy > top + scale : m.cy < bottom - scale) return false;
        return !ownedElsewhere(m, stem, endGap(m, stem));
      });

    const myBeams = beams.filter((b) => b.joins?.includes(stem.id));
    const beamSide = myBeams[0]?.side;
    let headSide: Side;
    let flagMarks: Piece[] = [];
    let headMarks: Piece[];

    if (beamSide) {
      headSide = beamSide === 'top' ? 'bottom' : 'top';
      headMarks = marksAt(headSide);
    } else {
      const topMarks = marksAt('top');
      const bottomMarks = marksAt('bottom');
      if (topMarks.length === 0 && bottomMarks.length === 0) continue;

      const offStaff = (side: Side) => Math.abs(side === 'top' ? top : bottom) > FAR_OFF_STAFF;
      const onStaff = (side: Side) => Math.abs(side === 'top' ? top : bottom) <= NEAR_STAFF;
      const looksLikeHead = (ms: Piece[]) => ms.some(headLike);

      if (topMarks.length && bottomMarks.length) {
        // A head at one end, a flag at the other: the head is the rounder mark, or the one on
        // the staff when both could be.
        const topScore = (looksLikeHead(topMarks) ? 0 : 1) + (offStaff('top') ? 2 : 0);
        const bottomScore = (looksLikeHead(bottomMarks) ? 0 : 1) + (offStaff('bottom') ? 2 : 0);
        headSide = topScore < bottomScore ? 'top' : 'bottom';
      } else {
        const marked: Side = topMarks.length ? 'top' : 'bottom';
        const other: Side = marked === 'top' ? 'bottom' : 'top';
        // Notes are on the staff: when one end of the stem is far off it and the other on it,
        // the note is at the end on the staff, whatever the mark looks like. Otherwise an open
        // curve is a flag, and the note is at the stem's other end.
        if (offStaff(other) && onStaff(marked)) headSide = marked;
        else if (offStaff(marked) && onStaff(other)) headSide = other;
        else headSide = looksLikeHead(marked === 'top' ? topMarks : bottomMarks) ? marked : other;
      }
      headMarks = headSide === 'top' ? topMarks : bottomMarks;
      flagMarks = headSide === 'top' ? bottomMarks : topMarks;
      // A flag-side mark that is a stray dot belongs to the dot pass, not the flags.
      flagMarks = flagMarks.filter((m) => m.kind !== 'dot');
    }
    headMarks = headMarks.filter((m) => m.kind !== 'dot');

    // The other heads of a chord sit along the stem, between its head end and its far end.
    const len = bottom - top;

    for (const m of pieces) {
      if (m.used || m === stem || !isHeadKind(m) || headMarks.includes(m)) continue;
      if (flagMarks.includes(m)) continue;
      if (Math.abs(m.cx - sx) > 1.2 * scale + (m.box.maxX - m.box.minX) / 2) continue;
      const fromHeadEnd = headSide === 'top' ? m.cy - top : bottom - m.cy;
      if (fromHeadEnd < 0 || fromHeadEnd > len - 1) continue;
      if (ownedElsewhere(m, stem, sideGap(m, stem))) continue;
      headMarks.push(m);
    }

    // Further flags drawn as strokes of their own, hanging from the flag end.
    const flagSide: Side = headSide === 'top' ? 'bottom' : 'top';
    const tip = flagSide === 'top' ? top : bottom;

    for (const f of pieces) {
      if (f.used || flagMarks.includes(f) || headMarks.includes(f)) continue;
      if (f.kind !== 'other' && f.kind !== 'eighthRest') continue;
      if (f.box.minX < sx - 0.5 * scale || f.box.minX > sx + 0.7 * scale) continue;
      const reach = flagSide === 'top' ? f.box.minY - tip : tip - f.box.maxY;
      const span = flagSide === 'top' ? f.box.maxY - tip : tip - f.box.minY;
      if (reach < -0.5 * scale || reach > 2.4 * scale || span > 3.6 * scale) continue;
      flagMarks.push(f);
    }

    const flags = myBeams.length > 0 ? myBeams.length : flagMarks.length;
    if (headMarks.length === 0 && flags === 0) continue;

    const end = tipPoint(headSide);
    const merged = mergeOverlapping(headMarks);
    const heads = merged.length ? merged.map((m) => headY(m, end)) : [end.y];
    // Far above or below the staff is not a note anyone meant to write — and a note with no
    // head drawn at all is only taken when it ends on or right by the staff.
    if (heads.some((y) => Math.abs(y) > STAFF_REACH)) continue;
    if (merged.length === 0 && Math.abs(end.y) > FAR_OFF_STAFF) continue;

    stem.used = true;
    headMarks.forEach((m) => (m.used = true));
    flagMarks.forEach((m) => (m.used = true));
    myBeams.forEach((b) => (b.used = true));
    headMarks = merged;
    // Hollow: an open loop with nothing shortening it. A big finger-drawn loop counts too.
    const hollow =
      flags === 0 &&
      headMarks.length > 0 &&
      headMarks.every((m) => {
        const shape = shapeOf(m);
        return m.kind === 'headHollow' || (shape.closed && !shape.dense);
      });
    const left = headMarks.length ? Math.min(...headMarks.map((m) => m.box.minX), sx) : sx;
    const headX = headMarks.length ? headMarks[0].cx : sx;

    drafts.push({
      x: left,
      headX,
      heads,
      filled: !hollow,
      stem: true,
      flags,
      dots: 0,
      accidentals: [],
      right: Math.max(sx, ...headMarks.map((m) => m.box.maxX)),
      top: Math.min(...heads) - 0.5,
      bottom: Math.max(...heads) + 0.5,
      scale,
    });
  }

  // Heads without a stem: whole notes, or a quarter note whose stem was left out. Heads one
  // above another are a chord.
  for (const h of pieces) {
    if (h.used || !isHeadKind(h) || Math.abs(h.cy) > STAFF_REACH) continue;
    h.used = true;
    const filled = h.kind === 'headFilled';
    // A second (two heads a step apart) is written side by side, so it may sit further over.
    const chord = drafts.find(
      (d) =>
        !d.stem &&
        !d.rest &&
        d.filled === filled &&
        (Math.abs(d.headX - h.cx) <= 0.7 ||
          (Math.abs(d.headX - h.cx) <= 1.6 && d.heads.some((y) => Math.abs(y - h.cy) <= 0.75))),
    );

    if (chord) {
      chord.heads.push(h.cy);
      chord.top = Math.min(chord.top, h.box.minY);
      chord.bottom = Math.max(chord.bottom, h.box.maxY);
      chord.right = Math.max(chord.right, h.box.maxX);
      continue;
    }
    drafts.push({
      x: h.box.minX,
      headX: h.cx,
      heads: [h.cy],
      filled,
      stem: false,
      flags: 0,
      dots: 0,
      accidentals: [],
      right: h.box.maxX,
      top: h.box.minY,
      bottom: h.box.maxY,
      scale: 1,
    });
  }

  for (const p of pieces) {
    if (p.used || p.attached) continue;
    let rest: RestValue | undefined;
    // A whole rest hangs from the fourth line (one space above the middle), a half rest sits
    // on the middle line.
    if (p.kind === 'block') rest = p.cy < -0.5 ? 'whole' : 'half';
    else if (p.kind === 'quarterRest') rest = 'quarter';
    else if (p.kind === 'eighthRest') rest = 'eighth';
    if (!rest) continue;
    p.used = true;
    drafts.push({
      x: p.box.minX,
      headX: p.cx,
      heads: [],
      filled: true,
      rest,
      stem: false,
      flags: 0,
      dots: 0,
      accidentals: [],
      right: p.box.maxX,
      top: p.box.minY,
      bottom: p.box.maxY,
      scale: 1,
    });
  }

  // An accidental belongs to the note just to its right with a head at its height.
  let attached = 0;
  const unattached: AccidentalMark[] = [];

  for (const acc of accidentals) {
    let best: Draft | undefined;
    let bestGap = Infinity;
    let bestY = 0;

    for (const d of drafts) {
      if (d.rest || d.heads.length === 0) continue;
      const gap = d.x - acc.box.maxX;
      if (gap < -0.5 * acc.scale || gap > 2.5 * acc.scale) continue;
      const y = d.heads.reduce((a, b) => (Math.abs(b - acc.y) < Math.abs(a - acc.y) ? b : a));
      if (Math.abs(y - acc.y) > 0.9 * acc.scale) continue;

      if (gap < bestGap) {
        best = d;
        bestGap = gap;
        bestY = y;
      }
    }
    if (best) {
      best.accidentals.push({ y: bestY, sign: acc.sign });
      attached++;
    } else {
      acc.strokes.forEach((n) => unknown.add(n));
      unattached.push(acc);
    }
  }

  // A dot belongs to the nearest event on its left, at about its height.
  for (const dot of pieces) {
    if (dot.used || dot.kind !== 'dot') continue;
    let best: Draft | undefined;
    let bestGap = Infinity;

    for (const d of drafts) {
      const gap = dot.cx - d.right;
      if (gap < -0.25 || gap > 1.6 * d.scale) continue;
      if (dot.cy < d.top - 0.8 * d.scale || dot.cy > d.bottom + 0.8 * d.scale) continue;
      if (gap < bestGap) {
        best = d;
        bestGap = gap;
      }
    }
    if (best) {
      best.dots++;
      dot.used = true;
    }
  }

  // Bits of a stroke that is otherwise read — the wobble where a stem turns, a tail after a
  // head — are not marks in their own right.
  // So are bits lying inside what was read, like a stem found in the middle of a scribbled head.
  const readArea = new Map<number, PenBox>();

  for (const p of pieces) {
    if (!p.used) continue;
    const a = readArea.get(p.stroke);
    readArea.set(
      p.stroke,
      a
        ? {
            minX: Math.min(a.minX, p.box.minX),
            minY: Math.min(a.minY, p.box.minY),
            maxX: Math.max(a.maxX, p.box.maxX),
            maxY: Math.max(a.maxY, p.box.maxY),
          }
        : { ...p.box },
    );
  }
  for (const p of pieces) {
    if (p.used) continue;
    const area = p.attached ? readArea.get(p.stroke) : undefined;
    const small = Math.max(p.box.maxX - p.box.minX, p.box.maxY - p.box.minY) < 1.2;
    const inside =
      !!area &&
      p.box.minX >= area.minX - 0.5 &&
      p.box.maxX <= area.maxX + 0.5 &&
      p.box.minY >= area.minY - 0.5 &&
      p.box.maxY <= area.maxY + 0.5;
    if (!(area && (small || inside))) unknown.add(p.stroke);
  }

  const symbols: PenSymbol[] = drafts
    .sort((a, b) => a.x - b.x)
    .map((d): PenSymbol => {
      const x = d.x * frame.space;
      const headX = d.headX * frame.space;
      if (d.rest) return { kind: 'rest', x, headX, value: d.rest, dots: d.dots };
      const raw = d.heads.map((y) => -y * 2 || 0);
      const positions = [...new Set(raw.map((r) => Math.round(r) || 0))].sort((a, b) => a - b);
      const note: PenNote = {
        kind: 'note',
        x,
        headX,
        positions,
        filled: d.filled,
        stem: d.stem,
        flags: d.flags,
        dots: d.dots,
      };

      if (d.accidentals.length) {
        note.accidentals = d.accidentals.map((a) => ({
          position: Math.round(-a.y * 2) || 0,
          sign: a.sign,
        }));
      }

      // Within 0.2 of halfway between a line and a space, either could be meant.
      const ambiguous = raw.flatMap((r) => {
        const position = Math.round(r);
        const off = r - position;
        return Math.abs(off) >= 0.3
          ? [{ position: position || 0, other: position + Math.sign(off) }]
          : [];
      });
      if (ambiguous.length) note.ambiguous = ambiguous;
      return note;
    });

  return {
    read: {
      symbols,
      scratches,
      ties,
      unknown: [...unknown].sort((a, b) => a - b),
      alternatives: [],
      marks: [],
    },
    attached,
    unattached,
  };
}

/**
 * Reads notes from strokes already in staff spaces (skipped strokes left empty). Accidentals
 * are looked for first, as whole marks made of strokes that cross each other; the ink is then
 * read both with and without them, and the reading that explains more of it wins — the other
 * is kept as an alternative.
 */
function readNotes(prepared: PenPoint[][], frame: StaffFrame): Recognition {
  const plain = readStrokes(prepared, new Set(), frame, []).read;
  const marks = findAccidentals(prepared);
  if (marks.length === 0) return plain;

  const withMarks = readStrokes(prepared, new Set(marks.flatMap((m) => m.strokes)), frame, marks);
  const better =
    withMarks.attached > 0 &&
    withMarks.read.unknown.length <= plain.unknown.length &&
    withMarks.read.symbols.length > 0;

  // A sharp or a natural is unlike any note; on its own it is a sign whose note is missing,
  // not something to write as notes. A flat could be a note, so then the plain reading stands.
  if (!better) {
    const lonelySign = withMarks.unattached.some((m) => m.sign !== 'flat');
    return lonelySign && withMarks.attached === 0 ? withMarks.read : plain;
  }
  if (plain.unknown.length === 0 && plain.symbols.length > 0) {
    withMarks.read.alternatives.push(plain.symbols);
  }
  return withMarks.read;
}

/**
 * Reads what was written.
 *
 * Marks come out of the ink first: hairpins, dynamics and tuplet numbers clear of the staff,
 * then articulations right above or below a head — a head on the page (`context`) or one in
 * this ink, found by a first reading of the notes. The notes are then read from what is left.
 */
export function recognize(
  strokes: PenStroke[],
  frame: StaffFrame,
  context: PenContext = {},
): Recognition {
  const norm = toStaff(frame);
  const prepared = strokes.map((s) => (s.length ? resample(s.map(norm)) : []));
  const without = (skip: Set<number>) => prepared.map((pts, i) => (skip.has(i) ? [] : pts));

  const clear = findClearMarks(prepared);
  const skipClear = new Set(clear.flatMap((m) => m.strokes));
  const first = readNotes(without(skipClear), frame);

  const heads: PenPoint[] = [
    ...(context.heads ?? []).map(norm),
    ...first.symbols.flatMap((s) =>
      s.kind === 'note' ? s.positions.map((p) => ({ x: s.headX / frame.space, y: -p / 2 })) : [],
    ),
  ];
  const articulations = findArticulations(prepared, skipClear, heads);
  const read =
    articulations.length > 0
      ? readNotes(
          without(new Set([...skipClear, ...articulations.flatMap((m) => m.strokes)])),
          frame,
        )
      : first;

  const px = (v: number) => v * frame.space;
  const py = (v: number) => v * frame.space + frame.middleY;
  read.marks = [...clear, ...articulations].map((m): PenMark => {
    if (m.kind === 'articulation') {
      return { kind: 'articulation', articulation: m.articulation, x: px(m.x), y: py(m.y) };
    }

    const span = { x1: px(m.box.minX), x2: px(m.box.maxX), y: py((m.box.minY + m.box.maxY) / 2) };
    if (m.kind === 'hairpin') return { kind: 'hairpin', type: m.type, ...span };
    if (m.kind === 'dynamic') return { kind: 'dynamic', value: m.value, others: m.others, ...span };
    return { kind: 'tuplet', actual: m.actual, bracket: m.bracket, ...span };
  });
  return read;
}
