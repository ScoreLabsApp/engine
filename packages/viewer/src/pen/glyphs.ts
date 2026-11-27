/**
 * Handwritten letters and digits: dynamics (p, mf, sfz…) and tuplet numbers (3, 5, 6, 7).
 *
 * Read with the $P point-cloud recognizer (Vatavu, Anthony & Wobbrock, 2012): the ink and each
 * template are resampled to the same number of points, scaled and centred, and compared as
 * clouds. Stroke order, stroke direction and how many strokes a letter took do not matter —
 * "ff" written in one cursive sweep or letter by letter reads the same.
 *
 * The scaling keeps proportions, so a word's width says how many letters it has: "p", "pp" and
 * "ppp" are told apart by shape alone. Templates are drawn here by hand in letter units:
 * baseline at y = 0, x-height at y = -1, y growing downwards.
 */

export interface GlyphPoint {
  x: number;
  y: number;
}

type Polyline = [number, number][];

/** One letter: its strokes, and how far the next letter starts to its right. */
interface Letter {
  strokes: Polyline[];
  advance: number;
}

const LETTERS: Record<string, Letter> = {
  p: {
    strokes: [
      [
        [0.12, -1],
        [0.08, -0.4],
        [0.04, 0.2],
        [0, 0.7],
      ],
      [
        [0.1, -0.75],
        [0.3, -0.98],
        [0.55, -0.98],
        [0.7, -0.75],
        [0.65, -0.35],
        [0.45, -0.05],
        [0.22, -0.05],
        [0.06, -0.2],
      ],
    ],
    advance: 0.8,
  },
  m: {
    strokes: [
      [
        [0, 0],
        [0.02, -0.95],
        [0.06, -0.8],
        [0.18, -1],
        [0.32, -0.95],
        [0.36, -0.5],
        [0.38, 0],
        [0.4, -0.6],
        [0.5, -0.95],
        [0.65, -1],
        [0.75, -0.8],
        [0.76, -0.4],
        [0.78, 0],
      ],
    ],
    advance: 0.95,
  },
  f: {
    strokes: [
      [
        [0.75, -1.65],
        [0.6, -1.8],
        [0.45, -1.75],
        [0.35, -1.4],
        [0.3, -0.9],
        [0.25, -0.3],
        [0.18, 0.3],
        [0.08, 0.65],
        [-0.08, 0.7],
        [-0.15, 0.55],
      ],
      [
        [0.05, -1],
        [0.6, -1],
      ],
    ],
    advance: 0.5,
  },
  s: {
    strokes: [
      [
        [0.6, -0.85],
        [0.45, -1],
        [0.2, -1],
        [0.08, -0.85],
        [0.15, -0.62],
        [0.4, -0.48],
        [0.58, -0.3],
        [0.52, -0.08],
        [0.3, 0],
        [0.08, -0.05],
        [-0.02, -0.15],
      ],
    ],
    advance: 0.7,
  },
  z: {
    strokes: [
      [
        [0.02, -1],
        [0.6, -1],
        [0.05, 0],
        [0.65, 0],
      ],
    ],
    advance: 0.75,
  },
  r: {
    strokes: [
      [
        [0.02, 0],
        [0.04, -1],
        [0.04, -0.6],
        [0.18, -0.9],
        [0.35, -1],
        [0.52, -0.95],
      ],
    ],
    advance: 0.6,
  },
};

const DIGITS: Record<string, Polyline[]> = {
  '3': [
    [
      [0.05, -1.45],
      [0.25, -1.6],
      [0.5, -1.55],
      [0.58, -1.3],
      [0.42, -0.95],
      [0.25, -0.85],
      [0.45, -0.8],
      [0.62, -0.55],
      [0.6, -0.2],
      [0.4, 0],
      [0.15, 0],
      [0, -0.15],
    ],
  ],
  '5': [
    [
      [0.62, -1.6],
      [0.12, -1.6],
      [0.06, -0.9],
      [0.3, -1],
      [0.55, -0.85],
      [0.65, -0.5],
      [0.55, -0.15],
      [0.32, 0],
      [0.08, -0.05],
      [0, -0.2],
    ],
  ],
  '6': [
    [
      [0.55, -1.6],
      [0.3, -1.35],
      [0.12, -0.95],
      [0.05, -0.45],
      [0.15, -0.08],
      [0.38, 0],
      [0.58, -0.18],
      [0.6, -0.5],
      [0.4, -0.72],
      [0.15, -0.62],
      [0.06, -0.45],
    ],
  ],
  '7': [
    [
      [0, -1.6],
      [0.62, -1.6],
      [0.4, -0.9],
      [0.22, 0],
    ],
  ],
};

/** The dynamics read from handwriting, as written. */
export const DYNAMIC_WORDS = [
  'p',
  'pp',
  'ppp',
  'mp',
  'mf',
  'f',
  'ff',
  'fff',
  'sf',
  'sfz',
  'fz',
  'fp',
  'sfp',
  'rf',
  'rfz',
] as const;

/** The tuplet numbers read from handwriting. */
export const TUPLET_DIGITS = ['3', '5', '6', '7'] as const;

/** Points of a polyline, every `step` letter units, so templates are evenly sampled. */
function densify(line: Polyline, step = 0.05): GlyphPoint[] {
  const out: GlyphPoint[] = [];

  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++)
      out.push({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n });
  }

  const [lx, ly] = line[line.length - 1];
  out.push({ x: lx, y: ly });
  return out;
}

function wordStrokes(word: string): GlyphPoint[][] {
  const strokes: GlyphPoint[][] = [];
  let x = 0;

  for (const ch of word) {
    const letter = LETTERS[ch];

    for (const line of letter.strokes) {
      strokes.push(densify(line.map(([px, py]) => [px + x, py] as [number, number])));
    }
    x += letter.advance;
  }
  return strokes;
}

// ── $P ──────────────────────────────────────────────────────────────────────────────────────

const N = 32;

interface CloudPoint extends GlyphPoint {
  stroke: number;
}

/** `n` points evenly spaced along all the strokes, never bridging the gap between two. */
function resampleCloud(strokes: GlyphPoint[][], n: number): CloudPoint[] {
  const pts: CloudPoint[] = strokes.flatMap((s, i) =>
    s.map((p) => ({ x: p.x, y: p.y, stroke: i })),
  );
  if (pts.length === 0) return [];
  let total = 0;

  for (let i = 1; i < pts.length; i++) {
    if (pts[i].stroke === pts[i - 1].stroke) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
  }
  if (total === 0) return Array.from({ length: n }, (_, k) => pts[k % pts.length]);

  const interval = total / (n - 1);
  const out: CloudPoint[] = [pts[0]];
  let acc = 0;

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a.stroke !== b.stroke) continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y);

    if (acc + d >= interval && d > 0) {
      const t = (interval - acc) / d;
      const q = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), stroke: a.stroke };
      out.push(q);
      pts.splice(i, 0, q);
      acc = 0;
    } else {
      acc += d;
    }
  }
  while (out.length < n) out.push(pts[pts.length - 1]);
  return out.slice(0, n);
}

/** Scaled to a unit box (keeping its proportions) and centred on its centroid. */
function normalize(cloud: CloudPoint[]): CloudPoint[] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of cloud) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }

  const size = Math.max(maxX - minX, maxY - minY) || 1;
  const scaled = cloud.map((p) => ({ ...p, x: (p.x - minX) / size, y: (p.y - minY) / size }));
  const cx = scaled.reduce((s, p) => s + p.x, 0) / scaled.length;
  const cy = scaled.reduce((s, p) => s + p.y, 0) / scaled.length;
  return scaled.map((p) => ({ ...p, x: p.x - cx, y: p.y - cy }));
}

function cloudDistance(a: CloudPoint[], b: CloudPoint[], start: number): number {
  const matched = new Array<boolean>(b.length).fill(false);
  let sum = 0;
  let i = start;

  do {
    let best = Infinity;
    let index = -1;

    for (let j = 0; j < b.length; j++) {
      if (matched[j]) continue;
      const d = Math.hypot(a[i].x - b[j].x, a[i].y - b[j].y);

      if (d < best) {
        best = d;
        index = j;
      }
    }
    matched[index] = true;
    const weight = 1 - ((i - start + a.length) % a.length) / a.length;
    sum += weight * best;
    i = (i + 1) % a.length;
  } while (i !== start);
  return sum;
}

function greedyMatch(a: CloudPoint[], b: CloudPoint[]): number {
  const step = Math.floor(Math.pow(a.length, 0.5));
  let min = Infinity;

  for (let i = 0; i < a.length; i += step) {
    min = Math.min(min, cloudDistance(a, b, i), cloudDistance(b, a, i));
  }
  return min;
}

interface Template {
  name: string;
  kind: 'dynamic' | 'digit';
  cloud: CloudPoint[];
  /** Width over height of the template, for a cheap first check. */
  aspect: number;
}

let templates: Template[] | null = null;

function aspectOf(strokes: GlyphPoint[][]): number {
  const pts = strokes.flat();
  const w = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
  const h = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
  return w / (h || 1);
}

function allTemplates(): Template[] {
  if (templates) return templates;
  const make = (name: string, kind: Template['kind'], strokes: GlyphPoint[][]): Template => ({
    name,
    kind,
    cloud: normalize(resampleCloud(strokes, N)),
    aspect: aspectOf(strokes),
  });
  templates = [
    ...DYNAMIC_WORDS.map((w) => make(w, 'dynamic', wordStrokes(w))),
    ...TUPLET_DIGITS.map((d) =>
      make(
        d,
        'digit',
        DIGITS[d].map((line) => densify(line)),
      ),
    ),
  ];
  return templates;
}

export interface GlyphMatch {
  name: string;
  kind: 'dynamic' | 'digit';
  /** $P distance: lower is closer. */
  distance: number;
}

/**
 * The templates closest to the ink, best first. The ink's proportions must be within a factor
 * of two of a template's for it to be compared at all — "ppp" is never read as "p".
 */
export function matchGlyphs(strokes: GlyphPoint[][], kinds?: Template['kind'][]): GlyphMatch[] {
  const usable = strokes.filter((s) => s.length > 0);
  if (usable.length === 0) return [];
  const cloud = normalize(resampleCloud(usable, N));
  const aspect = aspectOf(usable);

  return allTemplates()
    .filter((t) => !kinds || kinds.includes(t.kind))
    .filter((t) => aspect <= t.aspect * 2 && aspect >= t.aspect / 2)
    .map((t) => ({ name: t.name, kind: t.kind, distance: greedyMatch(cloud, t.cloud) }))
    .sort((a, b) => a.distance - b.distance);
}

/** For tests: the strokes a template was built from, in letter units. */
export function templateStrokes(name: string): GlyphPoint[][] {
  if (name in DIGITS) return DIGITS[name].map((line) => densify(line));
  return wordStrokes(name);
}
