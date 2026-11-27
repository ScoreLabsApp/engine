/**
 * Browsers refuse to draw into a canvas past a size limit — and fail silently, leaving it
 * blank. Chrome and Firefox stop at 32,767 px on a side and 268 megapixels in all.
 *
 * A page of paper never comes near that, but Scroll view's single page is as tall as the
 * whole score, and backing it at the display's pixel density doubles that again on a Retina
 * screen. Past the limit the canvas is better slightly soft than empty.
 */
const MAX_CANVAS_SIDE = 32767;
const MAX_CANVAS_AREA = 268_435_456;

/**
 * Maximum logical (CSS px) width or height of a single canvas tile.
 *
 * Keeping each tile under 2,048 CSS px (~4,096–6,144 physical px on 2x–3x HiDPI screens)
 * stays well inside both the browser's 32,767 px canvas limit and the GPU compositor's
 * 8,192–16,384 px texture limit, while every standard paper page (A4, Letter, Legal, A3,
 * Tabloid) still fits on a single tile.
 */
export const MAX_CANVAS_TILE_SPAN = 2048;

export interface CanvasTile {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TileableSystemLayout {
  y: number;
  height: number;
  staffLayouts: readonly {
    measureLayouts: readonly {
      x: number;
      width: number;
    }[];
  }[];
}

/** The pixel density to back a `width` × `height` canvas at: the display's, or less. */
export function canvasBackingScale(width: number, height: number, devicePixelRatio = 1): number {
  if (width <= 0 || height <= 0) return devicePixelRatio;
  return Math.min(
    devicePixelRatio,
    MAX_CANVAS_SIDE / width,
    MAX_CANVAS_SIDE / height,
    Math.sqrt(MAX_CANVAS_AREA / (width * height)),
  );
}

function splitSpan(
  total: number,
  cutPoints: readonly number[],
  maxSpan: number,
): { start: number; size: number }[] {
  if (total <= maxSpan || total <= 0) {
    return [{ start: 0, size: Math.max(0, total) }];
  }

  const segments: { start: number; size: number }[] = [];
  let cursor = 0;

  while (total - cursor > maxSpan) {
    let bestCut = -1;

    for (let i = 0; i < cutPoints.length; i++) {
      const cut = cutPoints[i];

      if (cut > cursor && cut - cursor <= maxSpan) {
        bestCut = cut;
      } else if (cut - cursor > maxSpan) {
        break;
      }
    }

    const nextCut = bestCut !== -1 ? bestCut : Math.min(total, cursor + maxSpan);
    segments.push({ start: cursor, size: nextCut - cursor });
    cursor = nextCut;
  }

  if (cursor < total) {
    segments.push({ start: cursor, size: total - cursor });
  }

  return segments;
}

/**
 * Splits a page into tiles of at most `maxSpan` CSS px on each side so tall Scroll pages
 * and wide Strip pages render at full Retina `devicePixelRatio` instead of downscaling a
 * single oversized canvas.
 *
 * Cuts are snapped to the gaps between systems (Scroll view) or barlines (Strip view)
 * whenever possible so notation glyphs do not straddle tile edges unnecessarily.
 */
export function pageTiles(
  width: number,
  height: number,
  systemLayouts?: readonly TileableSystemLayout[],
  maxSpan: number = MAX_CANVAS_TILE_SPAN,
  /**
   * A tighter limit on height only: strips across the page, cut between systems. The score
   * renderer skips systems outside a tile vertically, so a strip costs only its own music,
   * whereas cutting across would draw each line of music once per piece.
   */
  maxHeight: number = maxSpan,
): CanvasTile[] {
  if (width <= maxSpan && height <= maxHeight) {
    return [{ index: 0, x: 0, y: 0, width, height }];
  }

  const yCuts: number[] = [];

  if (height > maxHeight && systemLayouts && systemLayouts.length > 1) {
    for (let i = 0; i < systemLayouts.length - 1; i++) {
      const currBottom = systemLayouts[i].y + systemLayouts[i].height;
      const nextTop = systemLayouts[i + 1].y;
      const mid = Math.round((currBottom + nextTop) / 2);

      if (mid > 0 && mid < height && (yCuts.length === 0 || mid > yCuts[yCuts.length - 1])) {
        yCuts.push(mid);
      }
    }
  }

  const xCuts: number[] = [];

  if (width > maxSpan && systemLayouts && systemLayouts.length === 1) {
    const measures = systemLayouts[0].staffLayouts[0]?.measureLayouts ?? [];

    for (let i = 1; i < measures.length; i++) {
      const cut = Math.round(measures[i].x);

      if (cut > 0 && cut < width && (xCuts.length === 0 || cut > xCuts[xCuts.length - 1])) {
        xCuts.push(cut);
      }
    }
  }

  const xSegments = splitSpan(width, xCuts, maxSpan);
  const ySegments = splitSpan(height, yCuts, maxHeight);

  const tiles: CanvasTile[] = [];
  let index = 0;

  for (const ySeg of ySegments) {
    for (const xSeg of xSegments) {
      tiles.push({
        index: index++,
        x: xSeg.start,
        y: ySeg.start,
        width: xSeg.size,
        height: ySeg.size,
      });
    }
  }

  return tiles;
}

/**
 * Converts a mouse event's viewport coordinates `(clientX, clientY)` on a score canvas (or tile)
 * into logical page coordinates `(x, y)`, accounting for tile offsets, zoom, and backing scale.
 */
export function canvasEventPageCoords(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const dpr = (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1;
  const tileX = parseFloat(canvas.getAttribute('data-tile-x') || '0') || 0;
  const tileY = parseFloat(canvas.getAttribute('data-tile-y') || '0') || 0;
  const logicalW =
    parseFloat(canvas.getAttribute('data-logical-width') || '0') || canvas.width / dpr;
  const logicalH =
    parseFloat(canvas.getAttribute('data-logical-height') || '0') || canvas.height / dpr;
  const scaleX = rect.width > 0 ? logicalW / rect.width : 1;
  const scaleY = rect.height > 0 ? logicalH / rect.height : 1;
  return {
    x: tileX + (clientX - rect.left) * scaleX,
    y: tileY + (clientY - rect.top) * scaleY,
  };
}

/**
 * Whether a canvas is on screen, or within half a screen of it. Only those are worth backing
 * at the full zoomed pixel density: at a high zoom the rest of the score is most of it, and
 * every extra pixel is paint, memory and upload time on a tablet.
 */
export function isNearView(canvas: HTMLCanvasElement, view: DOMRect): boolean {
  const r = canvas.getBoundingClientRect();
  const marginY = view.height / 2;
  const marginX = view.width / 2;
  return (
    r.bottom >= view.top - marginY &&
    r.top <= view.bottom + marginY &&
    r.right >= view.left - marginX &&
    r.left <= view.right + marginX
  );
}

/** The nearest ancestor that scrolls, whose box is the view. */
export function scrollingAncestor(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const { overflowY, overflowX } = getComputedStyle(p);
    if (/(auto|scroll)/.test(overflowY) || /(auto|scroll)/.test(overflowX)) return p;
  }
  return null;
}
