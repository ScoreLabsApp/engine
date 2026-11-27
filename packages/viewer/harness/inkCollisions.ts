/**
 * Reads a page's recorded ink and reports the pairs that should never have touched.
 *
 * The rules are an allowlist rather than a denylist: only the pairs named here are checked, so a
 * combination nobody has thought about is silent instead of noisy. Everything a reader expects to
 * see touching — a stem on its notehead, a beam crossing a staff line, an accidental on the line
 * it belongs to — is simply not a rule.
 *
 * Distances are in staff spaces, which is how Gould states them, so a rule reads the same at any
 * rastral size.
 */
import type { InkRecord } from './inkProbe';

export interface Collision {
  a: string;
  b: string;
  /** How deep the two overlap, in staff spaces. */
  depth: number;
  x: number;
  y: number;
  rule: string;
  severity: 'hard' | 'soft';
  textA?: string;
  textB?: string;
}

/** Marks that belong outside the staff, and so must clear it and each other. */
const AWAY_FROM_STAFF = [
  'dynamic',
  'hairpin',
  'texthairpin',
  'lyric',
  'chordsymbol',
  'tempo',
  'rehearsal',
  'stafftext',
  'analysis',
  'systemtext',
  'measurenumber',
  'partname',
  'pedal',
  'ottava',
  'roadmap',
  'volta',
  'restcount',
];

/** The note itself and everything drawn as part of it. */
const NOTE_INK = [
  'notehead',
  'stem',
  'beam',
  'flag',
  'graceflag',
  'ledger',
  'accidental',
  'rest',
  'dot',
  'graceslash',
  'notename',
  'fretnumber',
  'enclosure',
];

/** Signatures and clefs — a mark set over the start of a bar has to clear them too. */
const HEADER_INK = ['clef', 'keysig', 'timesig'];

/**
 * Marks drawn as one object out of several strokes.
 *
 * A tempo mark is a note glyph and "= 56"; a rehearsal mark is a box and a letter; a volta is a
 * bracket and a number. Each is recorded as several pieces of the same category, and the pieces
 * sit against one another by design — so these are never checked against themselves.
 */
const COMPOUND = new Set([
  'tempo',
  'rehearsal',
  'roadmap',
  'volta',
  'pedal',
  'ottava',
  'restcount',
  'fretboard',
  'texthairpin',
]);

interface Rule {
  name: string;
  a: string[];
  b: string[];
  /** How much overlap is tolerated before it is called a collision, in staff spaces. */
  tol: number;
  severity?: 'hard' | 'soft';
  /** Check a category against itself — for marks that are separate items of the same kind. */
  self?: boolean;
  /**
   * Air the `a` ink must keep from the `b` ink, in staff spaces. When set, `a` is grown by this on
   * every side before the test, so a gap narrower than it reads as a collision, with `depth` the
   * shortfall. Without it a pair only counts once the two ink actually overlap.
   */
  clearance?: number;
}

const RULES: Rule[] = [
  // Gould p. 5: nothing set outside the staff may sit in it.
  {
    name: 'mark-in-staff',
    a: AWAY_FROM_STAFF,
    b: ['staffline'],
    tol: 0.12,
  },
  // Gould p. 9: a mark outside the staff still has to clear the notes it belongs to.
  {
    name: 'mark-on-note',
    a: AWAY_FROM_STAFF,
    b: NOTE_INK,
    tol: 0.12,
  },
  // Two marks set on the same side of the staff are stacked, never overlaid.
  {
    name: 'mark-on-mark',
    a: AWAY_FROM_STAFF,
    b: AWAY_FROM_STAFF,
    tol: 0.12,
    self: true,
  },
  // Gould p. 88: an accidental stands clear of every notehead, its own voice's or another's.
  {
    name: 'accidental-on-note',
    a: ['accidental'],
    b: ['notehead', 'stem', 'dot', 'flag', 'graceflag'],
    tol: 0.05,
  },
  {
    name: 'accidental-on-accidental',
    a: ['accidental'],
    b: ['accidental'],
    tol: 0.05,
    self: true,
  },
  // Gould p. 39: a rest in one voice is moved clear of the other voice's notes.
  {
    name: 'rest-on-note',
    a: ['rest'],
    b: ['notehead', 'stem', 'beam', 'flag', 'graceflag', 'dot', 'accidental'],
    tol: 0.1,
  },
  // A rest in one voice crowded between another voice's stems and noteheads, with no overlap but
  // no room either: a quarter rest squeezed between two beamed 16ths on a drum staff (m. 3 of
  // drum-examples.xml) read as a collision with two pixels to spare. Gould p. 50 asks for air.
  {
    name: 'rest-crowds-note',
    a: ['rest'],
    b: ['notehead', 'stem', 'beam', 'flag'],
    tol: 0,
    clearance: 0.6,
  },
  {
    name: 'rest-on-rest',
    a: ['rest'],
    b: ['rest'],
    tol: 0.1,
    self: true,
  },
  // Gould p. 12: the clef and signatures are never written over.
  {
    name: 'note-on-header',
    a: NOTE_INK,
    b: HEADER_INK,
    tol: 0.1,
  },
  {
    name: 'mark-on-header',
    a: AWAY_FROM_STAFF,
    b: HEADER_INK,
    tol: 0.12,
  },
  {
    name: 'header-on-header',
    a: HEADER_INK,
    b: HEADER_INK,
    tol: 0.05,
  },
  // Gould p. 106: a slur arches clear of the noteheads it spans. Not of a grace note's flag,
  // which the grace note's own slur is drawn across (p. 125).
  {
    name: 'slur-on-note',
    a: ['curve'],
    b: ['notehead', 'accidental', 'dot', 'flag'],
    tol: 0.1,
    severity: 'soft',
  },
  {
    name: 'slur-on-mark',
    a: ['curve'],
    b: AWAY_FROM_STAFF,
    tol: 0.12,
  },
  // Gould p. 201: the tuplet number sits in a gap in its bracket and clear of the notes.
  {
    name: 'tuplet-on-note',
    a: ['tuplet'],
    b: ['notehead', 'accidental', 'rest', 'dot'],
    tol: 0.1,
    severity: 'soft',
  },
  {
    name: 'tuplet-on-mark',
    a: ['tuplet'],
    b: AWAY_FROM_STAFF,
    tol: 0.12,
  },
  // Gould p. 117: articulations are stacked outwards, not written over one another.
  {
    name: 'articulation-on-mark',
    a: ['articulation', 'ornament', 'fermata', 'fingering'],
    b: AWAY_FROM_STAFF,
    tol: 0.12,
  },
  {
    name: 'articulation-on-note',
    a: ['articulation', 'ornament', 'fermata', 'fingering'],
    b: ['notehead', 'beam', 'flag', 'graceflag', 'ledger', 'accidental', 'dot'],
    tol: 0.12,
  },
  {
    name: 'articulation-on-articulation',
    a: ['articulation', 'ornament', 'fermata', 'fingering'],
    b: ['articulation', 'ornament', 'fermata', 'fingering'],
    tol: 0.1,
    self: true,
  },
  // A beam or a note in one voice written through another voice's notehead.
  {
    name: 'beam-on-note',
    a: ['beam'],
    b: ['notehead', 'accidental', 'dot', 'rest'],
    tol: 0.15,
    severity: 'soft',
  },
  // Gould p. 24: part names are set in the margin, clear of the music.
  {
    name: 'partname-on-music',
    a: ['partname'],
    b: ['staffline', 'brace', 'barline', ...HEADER_INK, ...NOTE_INK],
    tol: 0.1,
  },
  // Page furniture never lands on a system.
  {
    name: 'page-text-on-music',
    a: ['pagetitle', 'pagenumber'],
    b: ['staffline', ...NOTE_INK, ...AWAY_FROM_STAFF],
    tol: 0.1,
  },
];

/** Straight-line distance from a point to a segment. */
function ptSegDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function segsCross(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function segSegDist(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): number {
  if (segsCross(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
  return Math.min(
    ptSegDist(ax, ay, cx, cy, dx, dy),
    ptSegDist(bx, by, cx, cy, dx, dy),
    ptSegDist(cx, cy, ax, ay, bx, by),
    ptSegDist(dx, dy, ax, ay, bx, by),
  );
}

interface Hit {
  depth: number;
  x: number;
  y: number;
}

/** How deep two axis-aligned boxes overlap — the shallower axis is the depth. */
function boxBox(a: InkRecord, b: InkRecord): Hit | undefined {
  const ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (ox <= 0 || oy <= 0) return undefined;
  return {
    depth: Math.min(ox, oy),
    x: (Math.max(a.x1, b.x1) + Math.min(a.x2, b.x2)) / 2,
    y: (Math.max(a.y1, b.y1) + Math.min(a.y2, b.y2)) / 2,
  };
}

/** Segments of a polyline, against a box grown by the stroke's own half-width. */
function lineBox(line: InkRecord, bx: InkRecord): Hit | undefined {
  const pts = line.pts;
  if (!pts) return boxBox(line, bx);

  const pad = line.pad ?? 0;
  const edges: [number, number, number, number][] = [
    [bx.x1, bx.y1, bx.x2, bx.y1],
    [bx.x2, bx.y1, bx.x2, bx.y2],
    [bx.x2, bx.y2, bx.x1, bx.y2],
    [bx.x1, bx.y2, bx.x1, bx.y1],
  ];

  let best: Hit | undefined;

  for (let i = 0; i + 3 < pts.length; i += 2) {
    const [ax, ay, bxx, byy] = [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]];
    // A point inside the box has gone in as far as its distance to the nearest way out.
    // Scoring every such point the same — half the box, as this did — made a tip grazing a
    // notehead's corner indistinguishable from a slur ruled through its middle, and the whole
    // class came back as one flat number.
    const inside = ax >= bx.x1 && ax <= bx.x2 && ay >= bx.y1 && ay <= bx.y2;

    let dist = inside ? 0 : Infinity;
    let penetration = 0;

    if (inside) {
      penetration = Math.min(ax - bx.x1, bx.x2 - ax, ay - bx.y1, bx.y2 - ay);
    } else {
      for (const [cx, cy, dx, dy] of edges) {
        dist = Math.min(dist, segSegDist(ax, ay, bxx, byy, cx, cy, dx, dy));
      }
    }

    const depth = pad - dist + penetration;

    if (depth > 0 && (!best || depth > best.depth)) {
      best = { depth, x: (ax + bxx) / 2, y: (ay + byy) / 2 };
    }
  }

  return best;
}

function lineLine(a: InkRecord, b: InkRecord): Hit | undefined {
  if (!a.pts || !b.pts) return boxBox(a, b);
  const pad = (a.pad ?? 0) + (b.pad ?? 0);
  let best: Hit | undefined;

  for (let i = 0; i + 3 < a.pts.length; i += 2) {
    for (let j = 0; j + 3 < b.pts.length; j += 2) {
      const d = segSegDist(
        a.pts[i],
        a.pts[i + 1],
        a.pts[i + 2],
        a.pts[i + 3],
        b.pts[j],
        b.pts[j + 1],
        b.pts[j + 2],
        b.pts[j + 3],
      );
      const depth = pad - d;

      if (depth > 0 && (!best || depth > best.depth)) {
        best = { depth, x: a.pts[i], y: a.pts[i + 1] };
      }
    }
  }

  return best;
}

function hit(a: InkRecord, b: InkRecord): Hit | undefined {
  if (a.kind === 'box' && b.kind === 'box') return boxBox(a, b);
  if (a.kind === 'line' && b.kind === 'box') return lineBox(a, b);
  if (a.kind === 'box' && b.kind === 'line') return lineBox(b, a);
  return lineLine(a, b);
}

/** A box record grown by `air` page units on every side: the ink plus the room it must keep. */
function withClearance(r: InkRecord, air: number): InkRecord {
  // A polyline is grown by its stroke width, which is exactly what the air needs to be.
  if (r.pts) return { ...r, pad: (r.pad ?? 0) + air };
  return { ...r, kind: 'box', x1: r.x1 - air, y1: r.y1 - air, x2: r.x2 + air, y2: r.y2 + air };
}

/**
 * Every rule violation on a page, deepest first.
 *
 * `ls` is the staff spacing the page was laid out at, which is what turns page units into the
 * staff spaces the rules are written in.
 */
export function findCollisions(ink: InkRecord[], ls: number): Collision[] {
  const byCat = new Map<string, InkRecord[]>();

  for (const r of ink) {
    const list = byCat.get(r.cat);
    if (list) list.push(r);
    else byCat.set(r.cat, [r]);
  }

  const out: Collision[] = [];
  /** One report per pair of ink records, whichever rule found it first. */
  const seen = new Set<string>();
  const indexOf = new Map<InkRecord, number>();
  ink.forEach((r, i) => indexOf.set(r, i));

  for (const rule of RULES) {
    const tolPx = rule.tol * ls;

    for (const catA of rule.a) {
      const listA = byCat.get(catA);
      if (!listA) continue;

      for (const catB of rule.b) {
        if (catA === catB && (!rule.self || COMPOUND.has(catA))) continue;
        const listB = byCat.get(catB);
        if (!listB) continue;

        for (const original of listA) {
          // A clearance rule tests the grown box, so the air it wants is part of the overlap.
          const a =
            rule.clearance === undefined ? original : withClearance(original, rule.clearance * ls);

          for (const b of listB) {
            if (a === b || original === b) continue;
            // Cheap reject on boxes grown by the strokes' own widths before the real test.
            const grow = (a.pad ?? 0) + (b.pad ?? 0);

            if (
              a.x2 + grow < b.x1 - grow ||
              b.x2 + grow < a.x1 - grow ||
              a.y2 + grow < b.y1 - grow ||
              b.y2 + grow < a.y1 - grow
            ) {
              continue;
            }

            const h = hit(a, b);
            if (!h || h.depth <= tolPx) continue;

            const ia = indexOf.get(original)!;
            const ib = indexOf.get(b)!;
            const key = ia < ib ? `${ia}:${ib}` : `${ib}:${ia}`;
            if (seen.has(key)) continue;
            seen.add(key);

            out.push({
              a: catA,
              b: catB,
              depth: Number(((h.depth - tolPx) / ls).toFixed(3)),
              x: Math.round(h.x),
              y: Math.round(h.y),
              rule: rule.name,
              severity: rule.severity ?? 'hard',
              textA: a.text,
              textB: b.text,
            });
          }
        }
      }
    }
  }

  return out.sort((p, q) => q.depth - p.depth);
}

/** A one-line-per-kind tally, which is what a run of fifty scores is actually read from. */
export function summarise(collisions: Collision[]): Record<string, number> {
  const tally: Record<string, number> = {};

  for (const c of collisions) {
    const key = `${c.rule}: ${c.a}×${c.b}`;
    tally[key] = (tally[key] ?? 0) + 1;
  }
  return tally;
}
