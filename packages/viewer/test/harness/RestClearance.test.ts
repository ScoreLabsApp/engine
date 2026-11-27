import { describe, expect, it } from 'vitest';

import { findCollisions } from '../../harness/inkCollisions';
import type { InkRecord } from '../../harness/inkProbe';

const LS = 9;

const box = (cat: string, x1: number, y1: number, x2: number, y2: number): InkRecord => ({
  cat,
  kind: 'box',
  op: 'fill',
  x1,
  y1,
  x2,
  y2,
});

describe('rest-crowds-note rule', () => {
  // A quarter rest, 1 space wide, with a notehead to its right `gap` page units away.
  const crowded = (gap: number) => [
    box('rest', 100, 100, 109, 120),
    box('notehead', 109 + gap, 104, 109 + gap + 10, 110),
  ];

  it('flags a rest with less than 0.6 spaces of air to a notehead', () => {
    const hits = findCollisions(crowded(2), LS).filter((c) => c.rule === 'rest-crowds-note');
    expect(hits).toHaveLength(1);
    expect(hits[0].depth).toBeGreaterThan(0.3);
  });

  it('is silent once the rest has its air', () => {
    expect(findCollisions(crowded(9), LS).filter((c) => c.rule === 'rest-crowds-note')).toEqual([]);
  });

  it('leaves a rest that overlaps a notehead to rest-on-note', () => {
    const rules = findCollisions(crowded(-3), LS).map((c) => c.rule);
    expect(rules).toContain('rest-on-note');
    expect(rules).not.toContain('rest-crowds-note');
  });
});
