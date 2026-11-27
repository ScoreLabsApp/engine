/**
 * Records what the renderer actually puts on the paper, so a page can be checked for collisions
 * without a pair of eyes on every bar.
 *
 * A 2D context is wrapped in a proxy that notes the extent of every paint call and tags it with
 * the drawing routine that made it — the innermost frame of the call stack that names something
 * musical, so a `fillText` becomes a dynamic, a lyric or a rehearsal mark rather than just text.
 * Vite serves the renderer unminified, which is what makes those names readable.
 *
 * Curves are kept as flattened polylines as well as boxes. A slur's bounding box is most of the
 * space it arches over, so testing boxes would report a collision for every note under every
 * slur; its outline is thin, and that is what the ink really is.
 */

export type InkKind = 'box' | 'line';

export interface InkRecord {
  /** Semantic category — see `CATEGORY`. */
  cat: string;
  kind: InkKind;
  /** Canvas call that painted it. */
  op: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Flattened polyline in page coordinates, for `line` ink. */
  pts?: number[];
  /** Half the stroke width, in page units — ink reaches this far either side of the path. */
  pad?: number;
  text?: string;
  /** Renderer frames, innermost first — kept for anything that could not be categorised. */
  frames?: string[];
}

/**
 * What each drawing routine is putting on the page.
 *
 * Read innermost-frame-first, so the glyph helper that knows it is drawing an accidental wins
 * over the note routine that called it, and the note routine wins over the system loop.
 */
const CATEGORY: Record<string, string> = {
  // Staff furniture
  drawStaffLines: 'staffline',
  drawBarline: 'barline',
  drawMeasureBarlines: 'barline',
  drawSystemBarlines: 'barline',
  drawRepeatBarline: 'barline',
  drawBrace: 'brace',
  drawSystemBrace: 'brace',
  drawStaffGroupSymbol: 'brace',
  drawStaffGroups: 'brace',
  drawTrebleClef: 'clef',
  drawBassClef: 'clef',
  drawCClef: 'clef',
  drawPercussionClef: 'clef',
  drawTabClef: 'clef',
  drawClefAt: 'clef',
  drawClef: 'clef',
  drawTreble8vaBassaClef: 'clef',
  drawBass8vaBassaClef: 'clef',
  drawKeySignature: 'keysig',
  drawKeySignatureAt: 'keysig',
  drawTimeSignature: 'timesig',
  drawTimeSignatureAt: 'timesig',
  drawPreMeasure: 'premeasure',

  // Notes
  drawNotehead: 'notehead',
  drawNoteheadEnclosure: 'enclosure',
  drawNoteName: 'notename',
  drawFretNumber: 'fretnumber',
  drawRest: 'rest',
  drawMultiMeasureRest: 'rest',
  drawMeasureRepeat: 'rest',
  drawBarCount: 'restcount',
  drawDot: 'dot',
  drawAccidental: 'accidental',
  drawOrnamentAccidentalMarks: 'accidental',
  drawLedgerLines: 'ledger',
  drawFlag: 'flag',
  drawStem: 'stem',
  drawStemAndFlags: 'stem',
  drawGraceSlash: 'graceslash',
  drawBeamGroup: 'beam',
  drawCrossStaffBeams: 'beam',
  drawSlashMeasure: 'slashmeasure',

  // Marks attached to notes
  drawArticulation: 'articulation',
  drawBowing: 'articulation',
  drawArticulationsAndOrnaments: 'articulation',
  drawOrnament: 'ornament',
  drawTrillWavyLine: 'ornament',
  drawWavyLineSegment: 'ornament',
  drawOrnamentWavyLines: 'ornament',
  drawStemTremolo: 'tremolo',
  drawTremoloBeams: 'tremolo',
  drawMeasuredTremoloBetween: 'tremolo',
  drawTupletGroup: 'tuplet',
  drawArpeggio: 'arpeggio',
  drawArpeggioBlock: 'arpeggio',
  drawGlissLine: 'gliss',
  drawFingering: 'fingering',
  drawHarmonicCircle: 'harmonic',
  drawBend: 'bend',
  drawVibratoSegment: 'vibrato',
  drawPalmMute: 'palmmute',
  drawCircledString: 'guitar',
  drawGuitarTechniqueMarks: 'guitar',

  // Slurs and ties
  drawStaffConnections: 'curve',
  drawCurve: 'curve',
  drawSlurText: 'slurtext',

  // Things set clear of the staff
  drawDynamic: 'dynamic',
  drawHairpin: 'hairpin',
  drawHairpinMark: 'hairpin',
  drawLyricAt: 'lyric',
  drawHyphen: 'lyric',
  drawLyricExtension: 'lyric',
  drawLyricBaselines: 'lyric',
  drawChordSymbolAt: 'chordsymbol',
  drawChordSymbolLevel: 'chordsymbol',
  drawFretboardDiagramAt: 'fretboard',
  drawPedalLine: 'pedal',
  drawPedalRelease: 'pedal',
  drawPedalLevel: 'pedal',
  drawOttavaLine: 'ottava',
  drawTempoMarking: 'tempo',
  drawRehearsalMark: 'rehearsal',
  drawStaffTextAt: 'stafftext',
  drawStaffText: 'stafftext',
  drawStaffTexts: 'stafftext',
  drawStaffAnalysis: 'analysis',
  drawSystemText: 'systemtext',
  drawSystemBlock: 'systemtext',
  drawAboveStaffSystemMarks: 'systemtext',
  drawRoadmapDirections: 'roadmap',
  drawSegno: 'roadmap',
  drawCoda: 'roadmap',
  drawJazzInflection: 'roadmap',
  drawVolta: 'volta',
  drawSystemVoltas: 'volta',
  drawSystemBarlineFermatas: 'fermata',
  drawSystemPlayCounts: 'playcount',
  renderMeasureNumbers: 'measurenumber',
  drawPartNames: 'partname',

  // Page furniture
  drawTitle: 'pagetitle',
  drawCoverPage: 'pagetitle',
  drawPageNumber: 'pagenumber',
  drawAnnotations: 'annotation',
  drawPickupIndicator: 'indicator',
  drawSystemBreakIndicator: 'indicator',
  drawPageBreakIndicator: 'indicator',
};

/**
 * Routines that draw a whole compound mark, and so name every stroke inside it.
 *
 * A tempo mark is "note = number", and the note in it is drawn by the notehead routine; read
 * innermost-first it would be a notehead, and a notehead inside a tempo mark reads as a
 * collision between the mark and a note. These are checked before anything else, so the mark
 * is one object rather than its parts.
 */
const CONTAINER: Record<string, string> = {
  drawTempoMarking: 'tempo',
  drawKeySignature: 'keysig',
  drawKeySignatureAt: 'keysig',
  drawRehearsalMark: 'rehearsal',
  drawFretboardDiagramAt: 'fretboard',
  drawCoverPage: 'pagetitle',
  drawTitle: 'pagetitle',
  drawMultiMeasureRest: 'rest',
  drawVolta: 'volta',
  // The "Ped." sign is painted by the dynamic routine — both are one SMuFL glyph set in the
  // same face — so without this the pedal mark reads as a dynamic colliding with its own
  // release star.
  drawPedalLine: 'pedal',
  drawPedalLevel: 'pedal',
  // A grace note's flag, which its own slur is drawn across (Gould p. 125).
  drawGraceFlag: 'graceflag',
  // `cresc. - - -`: the words and the dashes after them are one mark.
  drawTextHairpin: 'texthairpin',
};

/** Frames that only pass the paint along and say nothing about what is being drawn. */
const SKIP = new Set([
  'drawSmuflGlyph',
  'drawSmuflGlyphCentred',
  'smuflText',
  'withFont',
  'drawGlyph',
]);

const FRAME_RE = /at\s+(?:new\s+)?([A-Za-z0-9_$.<>]+)\s*\(/g;

function categorise(stack: string): { cat: string; frames: string[] } {
  const frames: string[] = [];
  FRAME_RE.lastIndex = 0;

  let m: RegExpExecArray | null;

  while ((m = FRAME_RE.exec(stack))) {
    const name = m[1].split('.').pop()!;
    if (!name || SKIP.has(name)) continue;
    frames.push(name);
  }

  for (const f of frames) {
    const cat = CONTAINER[f];
    if (cat) return { cat, frames };
  }

  for (const f of frames) {
    const cat = CATEGORY[f];
    if (cat) return { cat, frames };
  }

  return { cat: 'other', frames: frames.slice(0, 8) };
}

/**
 * Corrections the call stack alone cannot make.
 *
 * A beamed group draws its own stems rather than calling the stem routine, so every one of them
 * would be reported as a beam — and a beam that touches the notehead it belongs to is a collision
 * where a stem is the point. A beam is always filled and a stem always a vertical stroke, so the
 * two are told apart by how they were painted.
 */
function refine(cat: string, rec: Omit<InkRecord, 'cat' | 'frames'>): string {
  if (cat !== 'beam' || rec.op !== 'stroke') return cat;
  const vertical = rec.y2 - rec.y1 > 2 * Math.max(rec.x2 - rec.x1, 0.001);
  return vertical ? 'stem' : cat;
}

interface Pt {
  x: number;
  y: number;
}

/** Sample a cubic at eight points, so its arch is a polyline rather than its control hull. */
function flattenCubic(p0: Pt, c1: Pt, c2: Pt, p1: Pt): Pt[] {
  const out: Pt[] = [];

  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    const u = 1 - t;
    out.push({
      x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p1.x,
      y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p1.y,
    });
  }
  return out;
}

function flattenQuad(p0: Pt, c: Pt, p1: Pt): Pt[] {
  const out: Pt[] = [];

  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    const u = 1 - t;
    out.push({
      x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x,
      y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y,
    });
  }
  return out;
}

export interface Probe {
  ctx: CanvasRenderingContext2D;
  ink: InkRecord[];
}

/**
 * A colour per category, for the `?colour=1` view of a page.
 *
 * Reading a report is one thing; seeing which routine drew a shape is what identifies a mark
 * that has gone wrong, and a page painted in these colours answers that without guessing.
 */
const CATEGORY_COLOUR: Record<string, string> = {
  staffline: '#c7c7c7',
  barline: '#9ca3af',
  brace: '#9ca3af',
  clef: '#0ea5e9',
  keysig: '#0ea5e9',
  timesig: '#0ea5e9',
  notehead: '#111111',
  stem: '#4b5563',
  beam: '#dc2626',
  flag: '#ea580c',
  ledger: '#6b7280',
  accidental: '#7c3aed',
  rest: '#0d9488',
  dot: '#111111',
  curve: '#16a34a',
  tuplet: '#65a30d',
  dynamic: '#db2777',
  hairpin: '#f43f5e',
  lyric: '#2563eb',
  chordsymbol: '#1d4ed8',
  tempo: '#b45309',
  rehearsal: '#b45309',
  stafftext: '#a16207',
  analysis: '#7c3aed',
  systemtext: '#a16207',
  articulation: '#9333ea',
  ornament: '#c026d3',
  fingering: '#0891b2',
  pedal: '#78716c',
  ottava: '#78716c',
  measurenumber: '#94a3b8',
  partname: '#94a3b8',
  pagetitle: '#94a3b8',
  other: '#ff00ff',
};

/**
 * Wrap a context so every paint call is recorded.
 *
 * `scale` divides the recorded geometry back to page units: the harness renders oversampled,
 * and a collision report is only readable in the coordinates the layout was computed in.
 */
export function createProbe(
  real: CanvasRenderingContext2D,
  scale = 1,
  colourise: boolean | 'index' = false,
  /** When set, only marks of this category are actually painted — the rest are still recorded. */
  onlyCat?: string,
): Probe {
  const ink: InkRecord[] = [];

  /** Sub-path points in device space, reset by `beginPath`. */
  let pts: Pt[] = [];
  let cur: Pt = { x: 0, y: 0 };
  let start: Pt = { x: 0, y: 0 };

  const toPage = (p: Pt): Pt => {
    const t = real.getTransform();
    return {
      x: (t.a * p.x + t.c * p.y + t.e) / scale,
      y: (t.b * p.x + t.d * p.y + t.f) / scale,
    };
  };

  const push = (rec: Omit<InkRecord, 'cat' | 'frames'>): string => {
    const { cat, frames } = categorise(new Error().stack ?? '');
    const resolved = refine(cat, rec);
    const out: InkRecord = { ...rec, cat: resolved };
    if (resolved === 'other') out.frames = frames;
    ink.push(out);
    return resolved;
  };

  /** Repaint the next call in its category's colour, for the debugging view. */
  const tint = (cat: string) => {
    if (colourise === 'index') {
      // Each mark in its own hue, which is how one shape is told from the one beside it.
      const colour = `hsl(${(ink.length * 47) % 360} 85% 45%)`;
      real.fillStyle = colour;
      real.strokeStyle = colour;
      return;
    }
    if (!colourise) return;
    const colour = CATEGORY_COLOUR[cat] ?? '#ff00ff';
    real.fillStyle = colour;
    real.strokeStyle = colour;
  };

  /** Whether this mark is painted at all — `onlyCat` isolates one kind on an otherwise bare page. */
  const paints = (cat: string | undefined) => !onlyCat || cat === onlyCat;

  const emitPath = (op: 'fill' | 'stroke'): string | undefined => {
    if (pts.length === 0) return undefined;

    const page = pts.map(toPage);
    const xs = page.map((p) => p.x);
    const ys = page.map((p) => p.y);
    const t = real.getTransform();
    const unit = Math.sqrt(Math.abs(t.a * t.d - t.b * t.c)) / scale || 1;
    const pad = op === 'stroke' ? (real.lineWidth * unit) / 2 : 0;

    return push({
      kind: 'line',
      op,
      x1: Math.min(...xs) - pad,
      y1: Math.min(...ys) - pad,
      x2: Math.max(...xs) + pad,
      y2: Math.max(...ys) + pad,
      pts: page.flatMap((p) => [p.x, p.y]),
      pad,
    });
  };

  const emitBox = (x: number, y: number, w: number, h: number, op: string, text?: string) => {
    const corners = [
      toPage({ x, y }),
      toPage({ x: x + w, y }),
      toPage({ x, y: y + h }),
      toPage({ x: x + w, y: y + h }),
    ];
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    return push({
      kind: 'box',
      op,
      x1: Math.min(...xs),
      y1: Math.min(...ys),
      x2: Math.max(...xs),
      y2: Math.max(...ys),
      text,
    });
  };

  const textBox = (text: string, x: number, y: number, maxWidth?: number) => {
    const m = real.measureText(text);
    const left = x - (m.actualBoundingBoxLeft ?? 0);
    const right = x + (m.actualBoundingBoxRight ?? m.width);
    const top = y - (m.actualBoundingBoxAscent ?? 0);
    const bottom = y + (m.actualBoundingBoxDescent ?? 0);
    // A glyph the font has no ink for still reports a width; an empty box would be noise.
    if (right - left <= 0 || bottom - top <= 0) return undefined;
    const w = maxWidth !== undefined ? Math.min(right - left, maxWidth) : right - left;
    return { x: left, y: top, w, h: bottom - top };
  };

  const overrides: Record<string, (...args: never[]) => unknown> = {
    beginPath() {
      pts = [];
      real.beginPath();
    },
    moveTo(x: number, y: number) {
      cur = { x, y };
      start = cur;
      pts.push(cur);
      real.moveTo(x, y);
    },
    lineTo(x: number, y: number) {
      cur = { x, y };
      pts.push(cur);
      real.lineTo(x, y);
    },
    bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
      pts.push(...flattenCubic(cur, { x: c1x, y: c1y }, { x: c2x, y: c2y }, { x, y }));
      cur = { x, y };
      real.bezierCurveTo(c1x, c1y, c2x, c2y, x, y);
    },
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
      pts.push(...flattenQuad(cur, { x: cx, y: cy }, { x, y }));
      cur = { x, y };
      real.quadraticCurveTo(cx, cy, x, y);
    },
    arc(x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean) {
      for (let i = 0; i <= 12; i++) {
        const a = a0 + ((a1 - a0) * i) / 12;
        pts.push({ x: x + r * Math.cos(a), y: y + r * Math.sin(a) });
      }
      cur = { x: x + r * Math.cos(a1), y: y + r * Math.sin(a1) };
      real.arc(x, y, r, a0, a1, ccw);
    },
    ellipse(
      x: number,
      y: number,
      rx: number,
      ry: number,
      rot: number,
      a0: number,
      a1: number,
      ccw?: boolean,
    ) {
      for (let i = 0; i <= 12; i++) {
        const a = a0 + ((a1 - a0) * i) / 12;
        const px = rx * Math.cos(a);
        const py = ry * Math.sin(a);
        pts.push({
          x: x + px * Math.cos(rot) - py * Math.sin(rot),
          y: y + px * Math.sin(rot) + py * Math.cos(rot),
        });
      }
      real.ellipse(x, y, rx, ry, rot, a0, a1, ccw);
    },
    rect(x: number, y: number, w: number, h: number) {
      pts.push({ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y });
      real.rect(x, y, w, h);
    },
    closePath() {
      pts.push(start);
      real.closePath();
    },
    fill(...args: unknown[]) {
      const cat = emitPath('fill');
      if (cat) tint(cat);
      if (paints(cat)) (real.fill as (...a: unknown[]) => void)(...args);
    },
    stroke(...args: unknown[]) {
      const cat = emitPath('stroke');
      if (cat) tint(cat);
      if (paints(cat)) (real.stroke as (...a: unknown[]) => void)(...args);
    },
    fillRect(x: number, y: number, w: number, h: number) {
      // The white page wash is not ink.
      if (!(w > 400 && h > 400)) tint(emitBox(x, y, w, h, 'fillRect') ?? 'other');
      real.fillRect(x, y, w, h);
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      emitBox(x, y, w, h, 'strokeRect');
      real.strokeRect(x, y, w, h);
    },
    fillText(text: string, x: number, y: number, maxWidth?: number) {
      const b = textBox(text, x, y, maxWidth);
      const cat = b ? emitBox(b.x, b.y, b.w, b.h, 'fillText', text) : undefined;
      if (cat) tint(cat);
      if (paints(cat)) real.fillText(text, x, y, maxWidth as number);
    },
    strokeText(text: string, x: number, y: number, maxWidth?: number) {
      const b = textBox(text, x, y, maxWidth);
      if (b) emitBox(b.x, b.y, b.w, b.h, 'strokeText', text);
      real.strokeText(text, x, y, maxWidth as number);
    },
  };

  const proxy = new Proxy(real, {
    get(target, prop) {
      const override = overrides[prop as string];
      if (override) return override;

      const value = Reflect.get(target, prop, target);
      if (typeof value === 'function') return value.bind(target);
      return value;
    },
    set(target, prop, value) {
      Reflect.set(target, prop, value, target);
      return true;
    },
  }) as CanvasRenderingContext2D;

  return { ctx: proxy, ink };
}
