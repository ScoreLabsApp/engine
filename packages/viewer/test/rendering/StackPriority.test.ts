import { describe, expect, it } from 'vitest';

import { STACK_PRIORITY, StackCategory } from '../../rendering/StackPriority';
import { VerticalStackEngine } from '../../rendering/VerticalStackEngine';

/**
 * `STACK_PRIORITY` is the one statement of what goes outside what. These lock the two things
 * that statement is for: that the order is the one Behind Bars gives, and that the engine
 * actually consults it instead of falling back on whichever routine ran first.
 */
describe('stack priority', () => {
  /** Outward from the staff. Anything missing from this list is missing from the contract. */
  const OUTWARD: StackCategory[] = [
    'note',
    'fingering',
    'articulation',
    'ornament',
    'bowing',
    'technical',
    'fermata',
    'noteName',
    'glissando',
    'tie',
    'slur',
    'tuplet',
    'figuredBass',
    'ottava',
    'dynamic',
    'chordSymbol',
    'words',
    'lyric',
    'analysis',
    'tempo',
    'roadmap',
    'rehearsal',
    'measureNumber',
    'pedal',
    'volta',
  ];

  it('ranks every category, strictly outward, with none left out', () => {
    expect(Object.keys(STACK_PRIORITY).sort()).toEqual([...OUTWARD].sort());

    const ranks = OUTWARD.map((c) => STACK_PRIORITY[c]);

    for (let i = 1; i < ranks.length; i++) {
      expect(ranks[i]).toBeGreaterThan(ranks[i - 1]);
    }
  });

  it('puts the fermata outside the ornaments and bowing it shares a note with', () => {
    // The rule the two older tables disagreed about: `ARTICULATION_PRIORITY` put the fermata
    // furthest out among articulations, and `ELEMENT_PRIORITY` then placed articulations as a
    // group innermost — so a fermata over a trilled note came out under the trill.
    expect(STACK_PRIORITY.fermata).toBeGreaterThan(STACK_PRIORITY.ornament);
    expect(STACK_PRIORITY.fermata).toBeGreaterThan(STACK_PRIORITY.bowing);
    expect(STACK_PRIORITY.fermata).toBeLessThan(STACK_PRIORITY.slur);
  });

  it('keeps a slur outside articulations and inside the words above it', () => {
    expect(STACK_PRIORITY.slur).toBeGreaterThan(STACK_PRIORITY.articulation);
    expect(STACK_PRIORITY.slur).toBeLessThan(STACK_PRIORITY.tuplet);
    expect(STACK_PRIORITY.words).toBeGreaterThan(STACK_PRIORITY.chordSymbol);
    expect(STACK_PRIORITY.pedal).toBeGreaterThan(STACK_PRIORITY.lyric);
  });

  describe('the engine consults it', () => {
    const ls = 10;
    /**
     * A box sitting exactly where the next element wants to go — one staff space above the
     * staff line at y = 0 — so a query either gives way to it or does not.
     */
    const inTheWay = (engine: VerticalStackEngine, category: StackCategory) =>
      engine.registerOccupancy(0, 100, -15, -5, category);

    /** An element one space tall, asking for that same place. */
    const ask = (engine: VerticalStackEngine, category: StackCategory) =>
      engine.getAvailableY(0, 100, -5, ls, 'above', category, 0);

    it('pushes an element clear of what belongs closer to the staff', () => {
      const engine = new VerticalStackEngine(ls);
      inTheWay(engine, 'articulation');

      // A slur belongs outside an articulation, so it has to give way to one.
      expect(ask(engine, 'slur')).toBeLessThanOrEqual(-15);
    });

    it('ignores what belongs further out, so draw order cannot invert the stack', () => {
      const engine = new VerticalStackEngine(ls);
      inTheWay(engine, 'chordSymbol');

      // The chord symbol will be printed above the slur. A slur drawn afterwards must not be
      // shoved outward by it — that is exactly the inversion the ranks exist to prevent.
      expect(ask(engine, 'slur')).toBe(-5);
    });

    it('lets a category stack against its own kind', () => {
      const engine = new VerticalStackEngine(ls);
      inTheWay(engine, 'articulation');

      // Two articulations on one note still pile up: equal rank counts as blocking.
      expect(ask(engine, 'articulation')).toBeLessThanOrEqual(-15);
    });

    it('reports only the blocking extreme to a slur looking for its arch height', () => {
      const engine = new VerticalStackEngine(ls);
      engine.registerOccupancy(0, 100, -30, -20, 'articulation');
      engine.registerOccupancy(0, 100, -60, -50, 'words');

      // The words are the slur's ceiling, not its obstacle.
      expect(engine.getExtremeY(0, 100, 'above', 'slur')).toBe(-30);
      // ...and a word does have to clear both.
      expect(engine.getExtremeY(0, 100, 'above', 'words')).toBe(-60);
    });

    it('applies the same rule to outermost-fit placement', () => {
      const engine = new VerticalStackEngine(ls);
      engine.registerOccupancy(0, 100, -30, -20, 'ornament');
      engine.registerOccupancy(0, 100, -80, -70, 'volta');

      // An ottava goes outside the ornament under it, but not outside the volta over it.
      expect(engine.getTopmostY(0, 100, -5, ls, 'above', 'ottava', 0)).toBe(-30);
    });
  });

  it('steps past a box it only touches to the one it overlaps', () => {
    // An element already `padding` off the note, give or take a rounding error, used to be
    // "moved" to where it stood, find the note again on every pass until the iterations ran
    // out, and never reach the tenuto under it: the accent was drawn on the tenuto.
    const engine = new VerticalStackEngine(9);
    engine.registerOccupancy(102.97, 129.52, 459.5, 510.8, 'note');
    engine.registerOccupancy(105.89, 116.69, 514.4, 521.6, 'articulation');

    const y = engine.getAvailableY(105.89, 116.69, 514.4, 7.2, 'below', 'articulation', 9 * 0.4);

    expect(y).toBeGreaterThanOrEqual(521.6);
  });
});
