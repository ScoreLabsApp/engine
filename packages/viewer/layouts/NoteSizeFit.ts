import {
  AUTO_NOTE_SIZE_MAX,
  AUTO_NOTE_SIZE_MIN,
  AUTO_NOTE_SIZE_STEP,
  LayoutConfig,
  Score,
} from '@scorelabs/core';

import { type ScoreLayout, calculateScoreLayout } from './ScoreLayout';

export interface NoteSizeFitOptions {
  /** Parts on the page. Omitted means the whole score. */
  visiblePartIndices?: number[];
  min?: number;
  max?: number;
  step?: number;
  /** Already-computed layout at `max`, when the caller just checked overflow at that size. */
  ceilingLayout?: ScoreLayout;
}

/**
 * How far past the bottom margin a system may sit before it counts as overflowing.
 *
 * A full page is justified down to the margin exactly, so its last system's bottom is the
 * margin — computed as a sum of a dozen scaled floats, which lands a fraction of a pixel
 * either side of it. Read strictly, that made every full page overflow, and auto-fit walked
 * the whole ladder down to its floor and then escalated the paper: a piano sonata that asks
 * for a 1.6mm staff on A4 came out on A3 at 2.4mm. A quarter pixel is below what any device
 * can draw, so nothing visible is let through.
 */
const OVERFLOW_TOLERANCE = 0.25;

/** Does any system in an already-computed layout fall past the bottom margin of its page? */
export function layoutOverflowsPage(layout: ScoreLayout, config: LayoutConfig): boolean {
  const marginBottom = config.marginBottom ?? 30;

  return layout.pages.some((page) => {
    if (page.isCoverPage) return false;
    const copyrightLimit =
      page.copyrightY !== undefined ? page.copyrightY - config.staffLineSpacing : Infinity;
    const pageAvail = Math.min(page.height - marginBottom, copyrightLimit);
    return page.systemLayouts.some((sys) => sys.y + sys.height > pageAvail + OVERFLOW_TOLERANCE);
  });
}

/** Does any system fall past the bottom margin of its page at this size? */
export function overflowsPage(
  score: Score,
  config: LayoutConfig,
  visiblePartIndices?: number[],
): boolean {
  return layoutOverflowsPage(
    calculateScoreLayout(score, config, visiblePartIndices, undefined, { stopOnOverflow: true }),
    config,
  );
}

/**
 * The largest staff line spacing at which nothing overflows a page.
 *
 * This both shrinks and grows: a twenty-stave orchestral score has to come down to fit,
 * and the single flute part extracted from it has to come back up, or it is drawn at the
 * conductor's size on an otherwise empty page.
 *
 * Layout is not perfectly monotonic in the size (a smaller size can pull an extra system
 * onto a page and change where things break), so this walks the ladder from the top down
 * rather than bisecting, and starts from a proportional estimate so the walk is short.
 */
export function fitNoteSize(
  score: Score,
  baseConfig: LayoutConfig,
  options: NoteSizeFitOptions = {},
): number {
  const {
    visiblePartIndices,
    min = AUTO_NOTE_SIZE_MIN,
    max = AUTO_NOTE_SIZE_MAX,
    step = AUTO_NOTE_SIZE_STEP,
    ceilingLayout: providedCeilingLayout,
  } = options;

  const snap = (value: number): number =>
    Math.max(min, Math.min(max, Math.round(value / step) * step));
  const configAt = (staffLineSpacing: number): LayoutConfig => ({
    ...baseConfig,
    staffLineSpacing,
    // A pageless score has no bottom to overflow, so fitting is measured against a page.
    pageless: false,
  });

  // Estimate from how far the tallest system overshoots at the ceiling, then walk down.
  const ceilingConfig = configAt(max);
  const ceilingLayout =
    providedCeilingLayout ?? calculateScoreLayout(score, ceilingConfig, visiblePartIndices);
  const marginTop = ceilingConfig.marginTop ?? 35;
  const marginBottom = ceilingConfig.marginBottom ?? 30;

  let maxBottom = 0;
  let maxPageAvail = ceilingConfig.pageHeight - marginBottom;

  for (const page of ceilingLayout.pages) {
    if (page.isCoverPage) continue;
    const copyrightLimit =
      page.copyrightY !== undefined ? page.copyrightY - ceilingConfig.staffLineSpacing : Infinity;
    const pageAvail = Math.min(page.height - marginBottom, copyrightLimit);

    for (const sys of page.systemLayouts) {
      if (sys.y + sys.height > maxBottom) {
        maxBottom = sys.y + sys.height;
        maxPageAvail = pageAvail;
      }
    }
  }

  const availHeight = maxPageAvail - marginTop;
  const neededHeight = maxBottom - marginTop;
  const ratio = availHeight > 0 && neededHeight > 0 ? availHeight / neededHeight : 1;
  // Round the estimate up a step: the walk only goes down, so starting too low would
  // settle for a smaller size than the page can actually take.
  let candidate = ratio >= 1 ? max : snap(Math.ceil((max * ratio) / step) * step);

  while (candidate > min) {
    if (!overflowsPage(score, configAt(candidate), visiblePartIndices)) return candidate;
    candidate = Math.max(min, candidate - step);
  }

  return min;
}
