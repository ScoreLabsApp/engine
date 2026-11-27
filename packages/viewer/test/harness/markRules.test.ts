import { Clef, PRESET_INSTRUMENTS, Part, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import type { InkRecord } from '../../harness/inkProbe';
import { findInstrumentFaults, findShapeFaults } from '../../harness/markRules';
import type { PageLayout } from '../../layouts/ScoreLayout';

/**
 * The shape axis's ink rules, on hand-made ink. The corpus no longer holds an example of either
 * fault — both were fixed in the pass that wrote the rules — so these are what keeps the rules
 * honest, alongside the check that they fired on the faults before the fixes went in.
 */
const LS = 10;
const emptyPage = { width: 800, height: 1000, systemLayouts: [] } as unknown as PageLayout;
const shapeRules = (ink: InkRecord[]) =>
  findShapeFaults([], emptyPage, ink, LS, 0).map((f) => f.rule);

/** `drawCurve`'s outline: start, eight outer samples, the tip, eight inner samples, closed. */
function curveInk(thickness: number): InkRecord {
  const pts: number[] = [];
  const outer = (t: number) => ({ x: 100 + 60 * t, y: 200 - 30 * Math.sin(Math.PI * t) });

  for (let k = 0; k <= 8; k++) {
    const p = outer(k / 8);
    pts.push(p.x, p.y);
  }
  // The tip, then the inner edge back: seven more samples and its end at the start.
  for (let k = 8; k >= 0; k--) {
    const p = outer(k / 8);
    pts.push(p.x, p.y + thickness * Math.sin(Math.PI * (k / 8)));
  }
  pts.push(100, 200);

  return {
    kind: 'line',
    op: 'fill',
    x1: 100,
    y1: 170,
    x2: 160,
    y2: 200 + thickness,
    pts,
    pad: 0,
    cat: 'curve',
  } as unknown as InkRecord;
}

function line(cat: string, x1: number, x2: number, y: number): InkRecord {
  return { kind: 'line', op: 'stroke', x1, y1: y - 0.3, x2, y2: y + 0.3, pad: 0, cat } as InkRecord;
}

describe('shape rules on the ink', () => {
  it('flags a curve thinned to a hairline across its own line', () => {
    expect(shapeRules([curveInk(0.1 * LS)])).toContain('curve-hairline');
  });

  it('leaves a curve of engraved weight alone', () => {
    expect(shapeRules([curveInk(0.22 * LS)])).not.toContain('curve-hairline');
  });

  it('flags a long line lying along a staff line', () => {
    const ink = [line('staffline', 50, 750, 300), line('curve', 200, 500, 300.5)];
    expect(shapeRules(ink)).toContain('line-on-staffline');
  });

  it('leaves a line clear of the staff lines alone', () => {
    const ink = [line('staffline', 50, 750, 300), line('curve', 200, 500, 320)];
    expect(shapeRules(ink)).not.toContain('line-on-staffline');
  });
});

describe('instrument against name', () => {
  const scoreOf = (name: string, preset: string) =>
    new Score('S', '', { fifths: 0 }, [
      new Part(name, [new Staff(Clef.Treble, [])], undefined, PRESET_INSTRUMENTS[preset]),
    ]);

  it('flags trumpets imported as a double bass', () => {
    expect(findInstrumentFaults(scoreOf('Trombe I in A', 'double-bass'))).toHaveLength(1);
  });

  it('leaves a name that matches its instrument alone', () => {
    expect(findInstrumentFaults(scoreOf('Trumpet in B♭', 'trumpet'))).toHaveLength(0);
  });

  it('leaves an ambiguous name alone', () => {
    expect(findInstrumentFaults(scoreOf('Alto', 'alto-sax'))).toHaveLength(0);
  });
});
