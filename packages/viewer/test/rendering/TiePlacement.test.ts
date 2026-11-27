import { describe, expect, it } from 'vitest';

import { TIE_LINE_CLEARANCE, curveArchHeight, tieLineNudge } from '../../rendering/TiePlacement';
import { ENGRAVING_DEFAULTS } from '../../rendering/glyphs/engravingDefaults';

/**
 * `RUL-T1`: a tie's arch belongs in a space and its tips off the lines. Distances are in
 * staff spaces of 10px, on a five-line staff whose middle line is at y = 100.
 */
const LS = 10;
const MIDDLE = 100;
const LINES = [80, 90, 100, 110, 120];
const LINE_WIDTH = 0.13 * LS;
/** A tie across an ordinary crotchet, long enough to reach its full arch. */
const WIDTH = 4 * LS;

const nudge = (y: number, direction: 'up' | 'down', width = WIDTH) =>
  tieLineNudge({
    y,
    direction,
    width,
    staffMiddleY: MIDDLE,
    lineCount: 5,
    ls: LS,
    staffLineWidth: LINE_WIDTH,
  });

/** Where the middle of the apex ink ends up, for a tie started at `y`. */
function apexCentre(y: number, direction: 'up' | 'down', width = WIDTH) {
  const dir = direction === 'up' ? -1 : 1;
  const arch = curveArchHeight(width, LS, 0.5);
  const mid = LS * ENGRAVING_DEFAULTS.slurMidpointThickness;
  return y + dir * (0.75 * arch - mid / 2);
}

function clearance(y: number, direction: 'up' | 'down', width = WIDTH) {
  const moved = y + nudge(y, direction, width);
  const apex = apexCentre(moved, direction, width);
  return {
    tip: Math.min(...LINES.map((l) => Math.abs(l - moved))),
    apex: Math.min(...LINES.map((l) => Math.abs(l - apex))),
  };
}

const APEX_REACH =
  (LS * ENGRAVING_DEFAULTS.slurMidpointThickness) / 2 + LINE_WIDTH / 2 + TIE_LINE_CLEARANCE * LS;

describe('tieLineNudge', () => {
  it('lifts a tie on a note in a space off the next line', () => {
    // G4 in the treble clef sits in the second space from the bottom (y = 115); a tie arching
    // down from it used to run along the bottom line.
    expect(Math.abs(apexCentre(115, 'down') - 120)).toBeLessThan(APEX_REACH);

    const moved = nudge(115, 'down');
    expect(moved).not.toBe(0);

    const { apex } = clearance(115, 'down');
    expect(apex).toBeGreaterThanOrEqual(APEX_REACH - 1e-6);
  });

  it('moves a tip off the line a note sits on', () => {
    // A note on the middle line: the tie started exactly on the line.
    const { tip, apex } = clearance(100, 'up');
    expect(tip).toBeGreaterThan(0.1 * LS);
    expect(apex).toBeGreaterThanOrEqual(APEX_REACH - 1e-6);
  });

  it('never moves a tie further than half a space', () => {
    for (let y = 75; y <= 125; y += 1) {
      for (const dir of ['up', 'down'] as const) {
        expect(Math.abs(nudge(y, dir))).toBeLessThanOrEqual(0.5 * LS + 1e-6);
      }
    }
  });

  it('leaves a tie outside the staff alone', () => {
    // A ledger-line note well above the staff, arching up away from it.
    expect(nudge(55, 'up')).toBe(0);
    expect(nudge(145, 'down')).toBe(0);
  });

  it('leaves a tie that is already clear alone', () => {
    // A short tie in a space whose arch stays inside it.
    const short = LS * 0.8;
    const { apex } = clearance(95, 'up', short);
    expect(nudge(95, 'up', short)).toBe(0);
    expect(apex).toBeGreaterThanOrEqual(APEX_REACH);
  });

  it('does nothing on a one-line staff', () => {
    expect(
      tieLineNudge({
        y: 100,
        direction: 'up',
        width: WIDTH,
        staffMiddleY: 100,
        lineCount: 1,
        ls: LS,
        staffLineWidth: LINE_WIDTH,
      }),
    ).toBe(0);
  });
});
