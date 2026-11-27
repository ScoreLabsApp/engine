import React from 'react';

import type { InkGlyph } from '../../layouts/LayoutConfig';
import type { Box } from './reviewModel';

/**
 * Pen strokes for the teacher's handwriting, as SVG.
 *
 * Every glyph is built from a few points in staff spaces, nudged by a small wobble so it reads
 * as written rather than engraved. The wobble comes from a seed — the mark's id — so a glyph
 * looks the same every time the page is drawn instead of trembling on each repaint.
 */

/** A small deterministic random source (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;

  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Pt = [number, number];

interface Pen {
  /** A point `[dx, dy]` (in staff spaces from the glyph's centre), wobbled, in page units. */
  p: (dx: number, dy: number) => Pt;
  ls: number;
}

/** A pen writes a little larger than the engraving it corrects. */
const HAND_SCALE = 1.15;

function makePen(x: number, y: number, staffSpace: number, seed: number): Pen {
  const ls = staffSpace * HAND_SCALE;
  const rand = rng(seed);
  const wobble = 0.07;
  return {
    ls,
    p: (dx, dy) => [
      x + (dx + (rand() - 0.5) * wobble * 2) * ls,
      y + (dy + (rand() - 0.5) * wobble * 2) * ls,
    ],
  };
}

const fmt = ([px, py]: Pt) => `${px.toFixed(2)} ${py.toFixed(2)}`;
const line = (a: Pt, b: Pt) => `M ${fmt(a)} L ${fmt(b)}`;
const curve = (a: Pt, c: Pt, b: Pt) => `M ${fmt(a)} Q ${fmt(c)} ${fmt(b)}`;

/** A slightly lopsided oval: a handwritten notehead. */
function headPath(pen: Pen, cx: number, cy: number, rx: number, ry: number): string {
  // Tilted the way a quick pen stroke leans, closed a little past its start.
  const steps = 9;
  const tilt = -0.42;
  const pts: Pt[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2 + 0.3;
    const ex = Math.cos(t) * rx;
    const ey = Math.sin(t) * ry;
    pts.push(
      pen.p(
        cx + ex * Math.cos(tilt) - ey * Math.sin(tilt),
        cy + ex * Math.sin(tilt) + ey * Math.cos(tilt),
      ),
    );
  }

  let d = `M ${fmt(pts[0])}`;

  for (let i = 1; i < pts.length; i++) {
    const mid: Pt = [(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2];
    d += ` Q ${fmt(pts[i - 1])} ${fmt(mid)}`;
  }
  return `${d} Z`;
}

interface StrokeSet {
  strokes: string[];
  fills: string[];
}

/** Ledger lines out to a note written above or below the staff. */
function ledgerStrokes(pen: Pen, staffPos: number): string[] {
  const out: string[] = [];
  const dir = Math.sign(staffPos);

  for (let pos = 6; pos <= Math.abs(staffPos); pos += 2) {
    // Positions are relative to the note, which sits at staffPos.
    const dy = (Math.abs(staffPos) - pos) * dir * 0.5;
    out.push(line(pen.p(-1.05, dy), pen.p(1.05, dy)));
  }
  return out;
}

function noteStrokes(pen: Pen, glyph: InkGlyph, staffPos: number): StrokeSet {
  const strokes: string[] = [...ledgerStrokes(pen, staffPos)];
  const fills: string[] = [];
  const open = glyph === 'whole' || glyph === 'half';
  const head = headPath(pen, 0, 0, glyph === 'whole' ? 0.8 : 0.7, glyph === 'whole' ? 0.54 : 0.5);

  if (open) strokes.push(head);
  else fills.push(head);
  if (glyph === 'whole') return { strokes, fills };

  // Below the middle line the stem goes up on the right, otherwise down on the left.
  const up = staffPos < 0;
  const sx = up ? 0.66 : -0.66;
  const tipY = up ? -3.3 : 3.3;
  const base = pen.p(sx, up ? -0.15 : 0.15);
  const tip = pen.p(sx + (up ? 0.05 : -0.05), tipY);
  strokes.push(curve(base, pen.p(sx + (up ? -0.08 : 0.08), tipY / 2), tip));

  const flags = glyph === 'eighth' ? 1 : glyph === 'sixteenth' ? 2 : 0;

  for (let i = 0; i < flags; i++) {
    const startY = tipY + (up ? i * 0.85 : -i * 0.85);
    const s = pen.p(sx, startY);
    const c = pen.p(sx + 1.05, startY + (up ? 0.9 : -0.9));
    const e = pen.p(sx + 0.55, startY + (up ? 2.0 : -2.0));
    strokes.push(curve(s, c, e));
  }

  return { strokes, fills };
}

function restStrokes(pen: Pen, glyph: InkGlyph): StrokeSet {
  const strokes: string[] = [];
  const fills: string[] = [];

  const block = (top: number, bottom: number) => {
    const a = pen.p(-0.6, top);
    const b = pen.p(0.6, top);
    const c = pen.p(0.58, bottom);
    const d = pen.p(-0.62, bottom);
    fills.push(`M ${fmt(a)} L ${fmt(b)} L ${fmt(c)} L ${fmt(d)} Z`);
    strokes.push(line(pen.p(-0.95, top), pen.p(0.95, top)));
  };

  switch (glyph) {
    case 'rest-whole':
      // Hangs from the line it is written on.
      block(0, 0.5);
      break;
    case 'rest-half':
      // Sits on its line: drawn as a block resting on top of it.
      fills.push(
        `M ${fmt(pen.p(-0.6, 0))} L ${fmt(pen.p(0.6, 0))} L ${fmt(pen.p(0.58, -0.5))} L ${fmt(pen.p(-0.62, -0.5))} Z`,
      );
      strokes.push(line(pen.p(-0.95, 0), pen.p(0.95, 0)));
      break;
    case 'rest-quarter': {
      const pts = [pen.p(-0.1, -1.6), pen.p(0.45, -0.85), pen.p(-0.2, -0.2), pen.p(0.4, 0.5)];
      strokes.push(`M ${fmt(pts[0])} L ${fmt(pts[1])} L ${fmt(pts[2])} L ${fmt(pts[3])}`);
      strokes.push(curve(pts[3], pen.p(-0.55, 0.25), pen.p(-0.05, 1.3)));
      break;
    }
    case 'rest-eighth':
    case 'rest-sixteenth': {
      const hooks = glyph === 'rest-eighth' ? 1 : 2;
      const stemTop = pen.p(0.45, -0.95);
      strokes.push(line(stemTop, pen.p(-0.1, hooks === 1 ? 0.9 : 1.7)));
      for (let i = 0; i < hooks; i++) {
        const dy = i * 0.85;
        const dot = pen.p(-0.3, -0.65 + dy);
        fills.push(circlePath(dot, pen.ls * 0.2));
        strokes.push(curve(dot, pen.p(0.05, -0.3 + dy), pen.p(0.45 - i * 0.22, -0.95 + dy)));
      }
      break;
    }
    default:
      break;
  }

  return { strokes, fills };
}

function accidentalStrokes(pen: Pen, glyph: InkGlyph): StrokeSet {
  const strokes: string[] = [];

  switch (glyph) {
    case 'sharp':
      strokes.push(line(pen.p(-0.22, -1.3), pen.p(-0.26, 1.4)));
      strokes.push(line(pen.p(0.26, -1.45), pen.p(0.22, 1.25)));
      strokes.push(line(pen.p(-0.6, -0.2), pen.p(0.6, -0.55)));
      strokes.push(line(pen.p(-0.6, 0.55), pen.p(0.6, 0.2)));
      break;
    case 'flat':
      strokes.push(line(pen.p(-0.3, -1.8), pen.p(-0.3, 0.55)));
      strokes.push(
        `M ${fmt(pen.p(-0.3, -0.1))} Q ${fmt(pen.p(0.55, -0.7))} ${fmt(pen.p(0.35, 0.05))} Q ${fmt(pen.p(0.15, 0.45))} ${fmt(pen.p(-0.3, 0.55))}`,
      );
      break;
    case 'natural':
      strokes.push(
        `M ${fmt(pen.p(-0.3, -1.4))} L ${fmt(pen.p(-0.28, 0.5))} L ${fmt(pen.p(0.3, 0.3))}`,
      );
      strokes.push(
        `M ${fmt(pen.p(-0.3, -0.35))} L ${fmt(pen.p(0.3, -0.55))} L ${fmt(pen.p(0.28, 1.4))}`,
      );
      break;
    default:
      break;
  }
  return { strokes, fills: [] };
}

function circlePath([cx, cy]: Pt, r: number): string {
  return `M ${(cx - r).toFixed(2)} ${cy.toFixed(2)} a ${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0 a ${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`;
}

function glyphStrokes(
  glyph: InkGlyph,
  x: number,
  y: number,
  ls: number,
  staffPos: number,
  seed: number,
): StrokeSet {
  const pen = makePen(x, y, ls, seed);
  if (glyph.startsWith('rest-')) return restStrokes(pen, glyph);
  if (glyph === 'sharp' || glyph === 'flat' || glyph === 'natural') {
    return accidentalStrokes(pen, glyph);
  }
  return noteStrokes(pen, glyph, staffPos);
}

/** One handwritten glyph. */
export function InkGlyphSvg({
  glyph,
  x,
  y,
  ls,
  staffPos,
  color,
  seed,
  opacity = 1,
}: {
  glyph: InkGlyph;
  x: number;
  y: number;
  ls: number;
  staffPos: number;
  color: string;
  seed: number;
  opacity?: number;
}): React.JSX.Element {
  const { strokes, fills } = glyphStrokes(glyph, x, y, ls, staffPos, seed);
  return (
    <g opacity={opacity}>
      {fills.map((d, i) => (
        <path key={`f${i}`} d={d} fill={color} stroke={color} strokeWidth={ls * 0.12} />
      ))}
      {strokes.map((d, i) => (
        <path
          key={`s${i}`}
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={ls * 0.26}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </g>
  );
}

/** Two quick strokes through a note: crossed out. */
export function CrossOutSvg({
  box,
  ls,
  color,
  seed,
}: {
  box: Box;
  ls: number;
  color: string;
  seed: number;
}): React.JSX.Element {
  const rand = rng(seed);
  const j = () => (rand() - 0.5) * ls * 0.3;
  const over = ls * 0.25;
  const a = `M ${box.x0 - over + j()} ${box.y0 - over + j()} Q ${(box.x0 + box.x1) / 2 + j()} ${(box.y0 + box.y1) / 2 + j() - ls * 0.2} ${box.x1 + over + j()} ${box.y1 + over + j()}`;
  const b = `M ${box.x1 + over + j()} ${box.y0 - over + j()} Q ${(box.x0 + box.x1) / 2 + j()} ${(box.y0 + box.y1) / 2 + j() + ls * 0.2} ${box.x0 - over + j()} ${box.y1 + over + j()}`;
  return (
    <g>
      {[a, b].map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={ls * 0.22}
          strokeLinecap="round"
        />
      ))}
    </g>
  );
}
