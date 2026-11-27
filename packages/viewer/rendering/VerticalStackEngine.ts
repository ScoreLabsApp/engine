import { StackCategory, stackRank } from './StackPriority';

/** How far two boxes must overlap, in pixels, to count as colliding rather than touching. */
const OVERLAP_EPSILON = 1e-6;

export interface OccupiedRange {
  x1: number;
  x2: number;
  y1: number; // For 'above', y1 is the lower bound (closer to staff), y2 is upper (further from staff).
  y2: number; // For 'below', y1 is upper (closer to staff), y2 is lower (further from staff).
  /** How far from the staff this element belongs — see `STACK_PRIORITY`. */
  rank: number;
  /**
   * A mark that gets out of a slur's way itself, so a slur's end need not: a wedge on the line
   * between a keyboard's hands steps off the slur drawn before it.
   */
  yields?: boolean;
  /** The note whose own ink this is, for marks anchored on that note that may ignore it. */
  owner?: object;
}

/**
 * Manages vertical stacking of musical elements to avoid collisions.
 * Tracks occupancy in absolute Y-space for a given horizontal range.
 *
 * Every box carries the rank of the category that registered it, and every query takes the rank
 * of the element asking. An element is pushed clear of what belongs *closer to the staff* than
 * itself and ignores what belongs further out — so a slur clears the staccato dots under it and
 * is not shoved outward by the chord symbol that will be printed above it later. Without that,
 * the order was decided by whichever routine happened to run first.
 */
export class VerticalStackEngine {
  private occupied: OccupiedRange[] = [];

  constructor(private staffLineSpacing: number) {}

  /**
   * Register a rectangular area as occupied.
   * Y coordinates are absolute in the page context.
   */
  registerOccupancy(
    x1: number,
    x2: number,
    y1: number,
    y2: number,
    category: StackCategory,
    yields = false,
    owner?: object,
  ): void {
    // Ensure y1 < y2 for simplicity
    const top = Math.min(y1, y2);
    const bottom = Math.max(y1, y2);
    this.occupied.push({
      x1,
      x2,
      y1: top,
      y2: bottom,
      rank: stackRank(category),
      ...(yields ? { yields } : {}),
      ...(owner ? { owner } : {}),
    });
  }

  /**
   * The boxes an element of this category has to give way to: everything that belongs at least
   * as close to the staff as it does. Anything ranked further out is the *other* element's
   * problem, and will clear this one when its turn comes.
   */
  private blocking(category: StackCategory): OccupiedRange[] {
    const rank = stackRank(category);
    return this.occupied.filter((box) => box.rank <= rank);
  }

  /**
   * Find the next available Y coordinate for an element.
   * @param x1 Start X
   * @param x2 End X
   * @param idealY The Y coordinate where we'd like the element to be (baseline/anchor)
   * @param height Needed height for the element
   * @param side 'above' or 'below' the staff
   * @param category What is being placed — decides which boxes it must clear
   * @param padding Minimum space between elements
   * @returns Adjusted Y coordinate
   */
  getAvailableY(
    x1: number,
    x2: number,
    idealY: number,
    height: number,
    side: 'above' | 'below',
    category: StackCategory,
    padding: number = this.staffLineSpacing * 0.5,
  ): number {
    const boxes = this.blocking(category);
    let currentY = idealY;
    let foundCollision = true;

    // Limit iterations to prevent infinite loops in edge cases
    let iterations = 0;

    while (foundCollision && iterations < 15) {
      foundCollision = false;
      iterations++;

      const elementTop = side === 'above' ? currentY - height : currentY;
      const elementBottom = side === 'above' ? currentY : currentY + height;

      for (const box of boxes) {
        // Horizontal overlap?
        if (x1 < box.x2 && x2 > box.x1) {
          // Vertical overlap? Touching is not overlapping. Set exactly `padding` off a box, an
          // element measured as overlapping it by a rounding error, was moved to where it
          // already stood, and found the same box first on every pass until the iterations ran
          // out — never reaching the box beyond it. The articulations test's accent was drawn
          // on its tenuto that way.
          if (
            elementTop - padding < box.y2 - OVERLAP_EPSILON &&
            elementBottom + padding > box.y1 + OVERLAP_EPSILON
          ) {
            foundCollision = true;
            if (side === 'above') {
              // Move further above (lower Y)
              currentY = box.y1 - padding;
            } else {
              // Move further below (higher Y)
              currentY = box.y2 + padding;
            }
            break; // Re-check from the new Y
          }
        }
      }
    }

    return currentY;
  }

  /**
   * Place an element clear of *everything* already registered in its horizontal
   * range, rather than in the first gap that happens to fit.
   *
   * Staff and system text read as a label for the passage under them, so they
   * belong at the outer edge of the stack. Slotting them into the first free gap
   * is what let a wide instruction like "senza sord." sit at note height and
   * collide with the noteheads it spans.
   */
  getTopmostY(
    x1: number,
    x2: number,
    idealY: number,
    height: number,
    side: 'above' | 'below',
    category: StackCategory,
    padding: number = this.staffLineSpacing * 0.5,
  ): number {
    let y = idealY;

    for (const box of this.blocking(category)) {
      if (x1 >= box.x2 || x2 <= box.x1) continue;

      if (side === 'above') {
        y = Math.min(y, box.y1 - padding);
      } else {
        y = Math.max(y, box.y2 + padding);
      }
    }
    void height;
    return y;
  }

  /**
   * Find the most extreme Y coordinate occupied in a given horizontal range.
   *
   * What a slur or a tie has to arch over: the marks already standing between it and the notes,
   * and not the words that will go above it.
   */
  getExtremeY(
    x1: number,
    x2: number,
    side: 'above' | 'below',
    category: StackCategory,
  ): number | null {
    let found = false;
    let extreme = side === 'above' ? Infinity : -Infinity;

    for (const box of this.blocking(category)) {
      if (x1 < box.x2 && x2 > box.x1) {
        found = true;
        if (side === 'above') {
          extreme = Math.min(extreme, box.y1);
        } else {
          extreme = Math.max(extreme, box.y2);
        }
      }
    }

    return found ? extreme : null;
  }

  /** Every box this category has to give way to that overlaps the given horizontal range. */
  boxesIn(x1: number, x2: number, category: StackCategory): OccupiedRange[] {
    return this.blocking(category).filter((box) => x1 < box.x2 && x2 > box.x1);
  }

  /**
   * What stands on a column, walked outward from `from` (the notes' own ink) a box at a time.
   *
   * `reach` is the outer edge of the marks stacked on the notes — each box within `gap` of
   * the stack so far joins it. The first box that leaves at least `gap` of room under it is
   * the `ceiling`: something an element can pass beneath instead of climbing over. `outermost`
   * is everything, as `getExtremeY` reads it, for an element that has to go outside it all.
   *
   * `getExtremeY` alone made a slur on a beam climb over a `cresc.` three spaces above it, and
   * a tuplet's number go with it.
   */
  stackFrom(
    x1: number,
    x2: number,
    side: 'above' | 'below',
    from: number,
    gap: number,
    category: StackCategory,
    /** Leave out the marks that get out of the way themselves (`yields`). */
    firmOnly = false,
  ): { reach: number; ceiling?: number; outermost: number } {
    const up = side === 'above';
    const out = (a: number, b: number) => (up ? Math.min(a, b) : Math.max(a, b));
    const inner = (box: OccupiedRange) => (up ? box.y2 : box.y1);
    const outer = (box: OccupiedRange) => (up ? box.y1 : box.y2);
    /** How far `y` stands outward of `base`. */
    const beyond = (base: number, y: number) => (up ? base - y : y - base);

    const boxes = this.boxesIn(x1, x2, category)
      .filter((box) => !(firmOnly && box.yields))
      .sort((p, q) => beyond(0, inner(p)) - beyond(0, inner(q)));
    let reach = from;
    let ceiling: number | undefined;

    for (const box of boxes) {
      if (beyond(reach, inner(box)) >= gap) {
        ceiling = inner(box);
        break;
      }
      reach = out(reach, outer(box));
    }

    return { reach, ceiling, outermost: boxes.map(outer).reduce(out, reach) };
  }

  clear(): void {
    this.occupied = [];
  }
}
