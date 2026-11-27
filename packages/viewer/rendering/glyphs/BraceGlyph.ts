import {
  Instrument,
  InstrumentFamily,
  InstrumentPreset,
  StaffGroupSymbol,
} from '../../models/types';
import { ENGRAVING_DEFAULTS } from './engravingDefaults';

/**
 * The signs drawn down the left edge of a group of staves.
 *
 * All four stretch vertically to whatever height the group needs, so each is
 * defined once at a natural height and scaled on the Y axis alone — scaling
 * both axes would make a tall group's brace fat and a short one's spindly.
 */

/** The staff space the brace's width was drawn for; it scaled by 0.8 there (1.1 spaces wide). */
const DEFAULT_BRACE_LS = 9;
const BRACE_X_SCALE_PER_SPACE = 0.8 / DEFAULT_BRACE_LS;

/** Natural height of the brace path, from -160 to 0. */
const BRACE_PATH_HEIGHT = 160;

const BRACE_PATH =
  'M-0.45,-160L-0.45,-159.4Q-3.55,-153.95 -5.45,-148.8L-5.65,-148.25Q-7.6,-142.85 -7.35,-136.45Q-7,-130.65 -5.45,-124.5L-5.35,-124.15L-2.15,-112.05Q-0.6,-106.2 -0.45,-101.6Q-0.4,-93.45 -3.2,-88.65Q-4.15,-87.1 -5.45,-85.55Q-8.05,-82.6 -12.1,-79.9Q-8.05,-77 -5.45,-74Q-4.15,-72.45 -3.2,-70.85Q-0.4,-66 -0.45,-57.8Q-0.6,-53.25 -2.15,-47.4L-5.35,-35.3Q-7,-29 -7.35,-22.95Q-7.6,-16.55 -5.65,-11.2Q-3.7,-5.85 -0.45,-0.4L-0.45,0.15Q-6.45,-8.3 -8.95,-16.25Q-11.45,-24.2 -11.4,-30.8Q-11.25,-37.45 -9.8,-44.1L-6.85,-56.45Q-5.35,-62.2 -5.3,-66.2Q-5.35,-67.85 -5.65,-69.35Q-6.15,-71.75 -7.35,-73.8Q-9.3,-77.1 -12.5,-79.6L-12.5,-80.2Q-9.3,-82.45 -7.35,-85.7Q-5.85,-88.15 -5.45,-91.2L-5.3,-93.2L-5.45,-95.65Q-5.8,-98.9 -6.85,-102.95L-9.8,-115.35Q-11.25,-121.95 -11.4,-128.65Q-11.45,-135.25 -8.95,-143.25Q-7.65,-147.35 -5.45,-151.65Q-3.35,-155.75 -0.45,-160';

/** The bracket's spine: a plain bar, 6.05 wide and 40.6 tall in its own units. */
const BRACKET_PATH = 'M6.05,0.1L0,0.1L0,-40.5L6.05,-40.5L6.05,0.1';
const BRACKET_PATH_HEIGHT = 40.6;
const BRACKET_PATH_WIDTH = 6.05;

let cachedBrace: Path2D | null = null;
let cachedBracket: Path2D | null = null;

function getBrace(): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  if (!cachedBrace) cachedBrace = new Path2D(BRACE_PATH);
  return cachedBrace;
}

function getBracket(): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  if (!cachedBracket) cachedBracket = new Path2D(BRACKET_PATH);
  return cachedBracket;
}

/**
 * Draw a curly brace spanning `topY`…`bottomY`, with its spine at `x`.
 *
 * Kept as its own export because multi-staff parts (a piano's two staves) have
 * always drawn one, independently of the group system.
 */
export function drawBrace(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  bottomY: number,
  staffLineSpacing: number = DEFAULT_BRACE_LS,
): void {
  const path = getBrace();
  if (!path) return;

  ctx.save();
  ctx.fillStyle = ctx.strokeStyle;
  ctx.translate(x, bottomY);
  // Horizontal weight follows the staff, not the group's height: a fixed ten pixels was a
  // space wide at the default staff and two and a half on a full score's small one, where the
  // violins' brace stood out like a piano's (VER-G2).
  ctx.scale(BRACE_X_SCALE_PER_SPACE * staffLineSpacing, (bottomY - topY) / BRACE_PATH_HEIGHT);
  ctx.fill(path);
  ctx.restore();
}

/**
 * Draw the sign for a staff group.
 *
 * `x` is the right edge of the sign — groups nest outward to the left, so the
 * caller positions by the edge nearest the staves and lets each symbol take the
 * width it needs.
 */
export function drawStaffGroupSymbol(
  ctx: CanvasRenderingContext2D,
  symbol: StaffGroupSymbol,
  x: number,
  topY: number,
  bottomY: number,
  staffLineSpacing: number,
  color: string,
): void {
  const ls = staffLineSpacing;
  const height = bottomY - topY;
  if (height <= 0) return;

  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  switch (symbol) {
    case StaffGroupSymbol.Brace:
      // The brace's path runs leftward from its origin, so its right edge is where it is put;
      // `x` is the sign's left edge.
      drawBrace(ctx, x + staffGroupSymbolWidth(symbol, ls), topY, bottomY, ls);
      break;

    case StaffGroupSymbol.Bracket: {
      // The heavy family bracket: a solid bar with a short arm at each end.
      const path = getBracket();

      if (path) {
        ctx.save();
        ctx.translate(x, bottomY);
        // Bravura's half a space. It was 0.18, under a staff line's weight on a full score's
        // small staff, and the sub-brackets inside it read heavier than it (VER-G2).
        ctx.scale(
          (ls * ENGRAVING_DEFAULTS.bracketThickness) / BRACKET_PATH_WIDTH,
          height / BRACKET_PATH_HEIGHT,
        );
        ctx.fill(path);
        ctx.restore();
      }

      // Past the spine and over the staff's edge, as Bravura's bracket ends reach.
      const arm = ls * (ENGRAVING_DEFAULTS.bracketThickness + 0.6);
      const armThickness = Math.max(1, ls * 0.16);
      ctx.fillRect(x, topY - armThickness, arm, armThickness);
      ctx.fillRect(x, bottomY, arm, armThickness);
      break;
    }

    case StaffGroupSymbol.SquareBracket: {
      // Lighter than the family bracket: hairline spine, hairline arms — Bravura's sub-bracket
      // weight. Not floored at a whole pixel, which on a small staff made it the heavier sign.
      const thickness = Math.max(0.5, ls * ENGRAVING_DEFAULTS.subBracketThickness);
      const arm = ls * 0.42;
      ctx.fillRect(x, topY, thickness, height);
      ctx.fillRect(x, topY, arm, thickness);
      ctx.fillRect(x, bottomY - thickness, arm, thickness);
      break;
    }

    case StaffGroupSymbol.Line: {
      // A sub-grouping inside a bracketed family — no arms, so it does not read
      // as a second family.
      const path = getBracket();

      if (path) {
        ctx.save();
        ctx.translate(x, bottomY);
        ctx.scale((ls * 0.065) / 3.025, height / BRACKET_PATH_HEIGHT);
        ctx.fill(path);
        ctx.restore();
      }
      break;
    }
  }

  ctx.restore();
}

/** How much horizontal room a symbol needs, for nesting groups leftward. */
export function staffGroupSymbolWidth(symbol: StaffGroupSymbol, staffLineSpacing: number): number {
  switch (symbol) {
    case StaffGroupSymbol.Brace:
      return staffLineSpacing * 1.1;
    case StaffGroupSymbol.Bracket:
      return staffLineSpacing * 0.6;
    case StaffGroupSymbol.SquareBracket:
      return staffLineSpacing * 0.5;
    case StaffGroupSymbol.Line:
      return staffLineSpacing * 0.35;
  }
}

/**
 * Whether an instrument's own staves are joined by a brace: one player's hands — a keyboard,
 * a harp, a marimba. Anything else written on two staves is a section divided (divisi strings,
 * a choir's sopranos), and Gould gives that a sub-bracket, not a brace (VER-G1).
 */
export function bracesItsStaves(instrument: Instrument | undefined): boolean {
  if (!instrument) return true;

  return (
    instrument.family === InstrumentFamily.Keyboard ||
    instrument.family === InstrumentFamily.Synth ||
    instrument.family === InstrumentFamily.Percussion ||
    instrument.sound === InstrumentPreset.Harp ||
    instrument.key === InstrumentPreset.Harp
  );
}
