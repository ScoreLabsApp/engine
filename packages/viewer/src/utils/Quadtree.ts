export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export class Quadtree<T extends Point> {
  private static readonly MAX_OBJECTS = 10;
  private static readonly MAX_LEVELS = 5;

  private level: number;
  private objects: T[];
  private bounds: Rect;
  private nodes: Quadtree<T>[];

  constructor(level: number, bounds: Rect) {
    this.level = level;
    this.objects = [];
    this.bounds = bounds;
    this.nodes = [];
  }

  clear() {
    this.objects = [];
    for (const node of this.nodes) {
      node.clear();
    }
    this.nodes = [];
  }

  private split() {
    const subWidth = this.bounds.w / 2;
    const subHeight = this.bounds.h / 2;
    const x = this.bounds.x;
    const y = this.bounds.y;

    this.nodes[0] = new Quadtree(this.level + 1, {
      x: x + subWidth,
      y: y,
      w: subWidth,
      h: subHeight,
    });
    this.nodes[1] = new Quadtree(this.level + 1, { x: x, y: y, w: subWidth, h: subHeight });
    this.nodes[2] = new Quadtree(this.level + 1, {
      x: x,
      y: y + subHeight,
      w: subWidth,
      h: subHeight,
    });
    this.nodes[3] = new Quadtree(this.level + 1, {
      x: x + subWidth,
      y: y + subHeight,
      w: subWidth,
      h: subHeight,
    });
  }

  private getIndex(p: Point): number {
    let index = -1;
    const verticalMidpoint = this.bounds.x + this.bounds.w / 2;
    const horizontalMidpoint = this.bounds.y + this.bounds.h / 2;

    const topQuadrant = p.y < horizontalMidpoint;
    const bottomQuadrant = p.y > horizontalMidpoint;

    if (p.x < verticalMidpoint) {
      if (topQuadrant) {
        index = 1;
      } else if (bottomQuadrant) {
        index = 2;
      }
    } else if (p.x > verticalMidpoint) {
      if (topQuadrant) {
        index = 0;
      } else if (bottomQuadrant) {
        index = 3;
      }
    }

    return index;
  }

  insert(p: T) {
    if (this.nodes.length > 0) {
      const index = this.getIndex(p);

      if (index !== -1) {
        this.nodes[index].insert(p);
        return;
      }
    }

    this.objects.push(p);

    if (this.objects.length > Quadtree.MAX_OBJECTS && this.level < Quadtree.MAX_LEVELS) {
      if (this.nodes.length === 0) {
        this.split();
      }

      let i = 0;

      while (i < this.objects.length) {
        const index = this.getIndex(this.objects[i]);

        if (index !== -1) {
          this.nodes[index].insert(this.objects.splice(i, 1)[0]);
        } else {
          i++;
        }
      }
    }
  }

  retrieve(p: Point): T[] {
    const index = this.getIndex(p);
    let results = this.objects;

    if (this.nodes.length > 0) {
      if (index !== -1) {
        results = results.concat(this.nodes[index].retrieve(p));
      } else {
        // If it doesn't fit in a single quadrant, we probably need deeper search or just return these.
        // For simplicity in point retrieval, we can just return all node children too if we really want,
        // but point retrieval usually targets a specific quadrant.
        for (const node of this.nodes) {
          results = results.concat(node.retrieve(p));
        }
      }
    }

    return results;
  }

  retrieveRect(rect: Rect): T[] {
    let results: T[] = [];

    // Check points in this node
    for (const obj of this.objects) {
      if (
        obj.x >= rect.x &&
        obj.x <= rect.x + rect.w &&
        obj.y >= rect.y &&
        obj.y <= rect.y + rect.h
      ) {
        results.push(obj);
      }
    }

    if (this.nodes.length > 0) {
      const verticalMidpoint = this.bounds.x + this.bounds.w / 2;
      const horizontalMidpoint = this.bounds.y + this.bounds.h / 2;

      const top = rect.y < horizontalMidpoint;
      const bottom = rect.y + rect.h > horizontalMidpoint;
      const left = rect.x < verticalMidpoint;
      const right = rect.x + rect.w > verticalMidpoint;

      if (top) {
        if (right) results = results.concat(this.nodes[0].retrieveRect(rect));
        if (left) results = results.concat(this.nodes[1].retrieveRect(rect));
      }
      if (bottom) {
        if (left) results = results.concat(this.nodes[2].retrieveRect(rect));
        if (right) results = results.concat(this.nodes[3].retrieveRect(rect));
      }
    }

    return results;
  }
}
