import { describe, expect, it } from 'vitest';

import {
  MAX_CANVAS_TILE_SPAN,
  canvasBackingScale,
  canvasEventPageCoords,
  pageTiles,
} from '../src/utils/canvasBackingScale';

describe('canvasBackingScale', () => {
  it("keeps the display's density for a page of paper", () => {
    expect(canvasBackingScale(794, 1123, 2)).toBe(2);
  });

  it('lowers it rather than let a long scroll page pass the browser limit', () => {
    const scale = canvasBackingScale(794, 40000, 2);
    expect(40000 * scale).toBeLessThanOrEqual(32767);
    expect(794 * 40000 * scale * scale).toBeLessThanOrEqual(268_435_456);
  });

  it('pageTiles keeps standard pages as a single tile', () => {
    const tiles = pageTiles(794, 1123);
    expect(tiles).toEqual([{ index: 0, x: 0, y: 0, width: 794, height: 1123 }]);
  });

  it('pageTiles splits tall Scroll pages between systems so every tile stays at full Retina dpr', () => {
    const systems = Array.from({ length: 40 }, (_, i) => ({
      y: 100 + i * 500,
      height: 360,
      staffLayouts: [{ measureLayouts: [{ x: 50, width: 700 }] }],
    }));
    const totalHeight = 100 + 40 * 500;
    const tiles = pageTiles(794, totalHeight, systems);

    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles[0].y).toBe(0);
    expect(tiles[tiles.length - 1].y + tiles[tiles.length - 1].height).toBe(totalHeight);

    for (const tile of tiles) {
      expect(tile.width).toBe(794);
      expect(tile.height).toBeLessThanOrEqual(MAX_CANVAS_TILE_SPAN);
      expect(canvasBackingScale(tile.width, tile.height, 2)).toBe(2);
    }
  });

  it('pageTiles splits wide Strip pages at barlines so every tile stays at full Retina dpr', () => {
    const measures = Array.from({ length: 60 }, (_, i) => ({
      x: 80 + i * 350,
      width: 350,
    }));
    const totalWidth = 80 + 60 * 350;
    const systems = [
      {
        y: 50,
        height: 400,
        staffLayouts: [{ measureLayouts: measures }],
      },
    ];
    const tiles = pageTiles(totalWidth, 500, systems);

    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles[0].x).toBe(0);
    expect(tiles[tiles.length - 1].x + tiles[tiles.length - 1].width).toBe(totalWidth);

    for (const tile of tiles) {
      expect(tile.height).toBe(500);
      expect(tile.width).toBeLessThanOrEqual(MAX_CANVAS_TILE_SPAN);
      expect(canvasBackingScale(tile.width, tile.height, 2)).toBe(2);
    }
  });

  it('cuts a paper page into full-width strips between systems when only the height is limited', () => {
    const system = (y: number) => ({
      y,
      height: 120,
      staffLayouts: [
        {
          measureLayouts: [
            { x: 0, width: 400 },
            { x: 400, width: 416 },
          ],
        },
      ],
    });
    const systems = [system(80), system(300), system(520), system(740)];
    const tiles = pageTiles(816, 1056, systems, 2048, 360);

    expect(tiles.every((t) => t.x === 0 && t.width === 816)).toBe(true);
    expect(tiles.every((t) => t.height <= 360)).toBe(true);
    expect(tiles.reduce((sum, t) => sum + t.height, 0)).toBe(1056);
    // No cut goes through a system.
    for (const t of tiles.slice(1)) {
      expect(systems.some((sys) => t.y > sys.y && t.y < sys.y + sys.height)).toBe(false);
    }
    expect(tiles.map((t) => t.y).slice(1, 4)).toEqual([250, 470, 690]);
  });

  it('canvasEventPageCoords maps clicks on offset zoomed tiles to logical page coordinates', () => {
    const fakeCanvas = {
      width: 3000,
      height: 1500,
      getBoundingClientRect: () => ({ left: 100, top: 50, width: 1200, height: 600 }),
      getAttribute: (name: string) => {
        switch (name) {
          case 'data-tile-x':
            return '2000';
          case 'data-tile-y':
            return '1800';
          case 'data-logical-width':
            return '1500';
          case 'data-logical-height':
            return '750';
          default:
            return null;
        }
      },
    } as unknown as HTMLCanvasElement;

    const coords = canvasEventPageCoords(fakeCanvas, 700, 350);
    expect(coords.x).toBeCloseTo(2000 + 600 * (1500 / 1200));
    expect(coords.y).toBeCloseTo(1800 + 300 * (750 / 600));
  });
});
