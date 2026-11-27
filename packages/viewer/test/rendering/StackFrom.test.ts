import { describe, expect, it } from 'vitest';

import { VerticalStackEngine } from '../../rendering/VerticalStackEngine';

/**
 * `stackFrom` walks a column outward from the notes and stops at the first mark that leaves
 * room under it. A slur on a beam goes under a `cresc.` three spaces above, not over it; a
 * staccato dot and an accent on the note are part of what it goes over.
 */
describe('VerticalStackEngine.stackFrom', () => {
  const ls = 10;

  it('joins marks stacked on the notes and stops at one with room under it', () => {
    const engine = new VerticalStackEngine(ls);
    engine.registerOccupancy(0, 10, 85, 90, 'articulation'); // a dot just over the beam at 100
    engine.registerOccupancy(0, 10, 72, 82, 'articulation'); // an accent on the dot
    engine.registerOccupancy(0, 10, 30, 45, 'dynamic'); // words well clear above

    const stack = engine.stackFrom(0, 10, 'above', 100, 17, 'dynamic');

    expect(stack.reach).toBe(72);
    expect(stack.ceiling).toBe(45);
    expect(stack.outermost).toBe(30);
  });

  it('climbs a mark that does not leave the room asked for', () => {
    const engine = new VerticalStackEngine(ls);
    engine.registerOccupancy(0, 10, 70, 88, 'dynamic'); // twelve below the beam's 100: too close

    const stack = engine.stackFrom(0, 10, 'above', 100, 17, 'dynamic');

    expect(stack.reach).toBe(70);
    expect(stack.ceiling).toBeUndefined();
  });

  it('walks downward the same way, and ignores what is on the other side', () => {
    const engine = new VerticalStackEngine(ls);
    engine.registerOccupancy(0, 10, 10, 20, 'dynamic'); // above the notes: not in the way below
    engine.registerOccupancy(0, 10, 105, 112, 'articulation');
    engine.registerOccupancy(0, 10, 140, 150, 'dynamic');

    const stack = engine.stackFrom(0, 10, 'below', 100, 17, 'dynamic');

    expect(stack.reach).toBe(112);
    expect(stack.ceiling).toBe(140);
    expect(stack.outermost).toBe(150);
  });

  it('only reads the boxes the category gives way to', () => {
    const engine = new VerticalStackEngine(ls);
    engine.registerOccupancy(0, 10, 85, 95, 'tempo'); // ranked outside a slur: its own problem

    const stack = engine.stackFrom(0, 10, 'above', 100, 17, 'slur');

    expect(stack.reach).toBe(100);
    expect(stack.ceiling).toBeUndefined();
  });
});
