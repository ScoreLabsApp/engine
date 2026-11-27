import {
  AUTO_NOTE_SIZE_MIN,
  AUTO_NOTE_SIZE_STEP,
  LayoutConfig,
  PAPER_DIMENSIONS,
  PaperSize,
  SCORE_VIEW_ID,
  Score,
  ScoreView,
} from '@scorelabs/core';

import { fitNoteSize, layoutOverflowsPage, overflowsPage } from './NoteSizeFit';
import { calculateScoreLayout } from './ScoreLayout';

/**
 * The largest staff an auto-fitted part grows to, in px per staff space (a 7.9 mm staff).
 *
 * *Behind Bars* prints parts at rastral 2–3 (a 7–7.5 mm staff), rastral 1 at the most. Fitting
 * only asks whether a page overflows, so a sparse part — a cello that rests for twenty bars —
 * grew until one nearly did, to the 12 px ceiling: a 12.7 mm staff, nearly twice the size of
 * the score it came from. A part still comes down when it has to fit, and a score already
 * engraved larger than this keeps its own size in its parts.
 */
export const PART_NOTE_SIZE_MAX = 7.5;

/**
 * Applies a view's page settings on top of the score's own layout.
 *
 * Note size is deliberately left alone here — resolving `'auto'` costs a full layout pass,
 * so callers that only need the page geometry (or that already know the size) do not pay
 * for it. `resolveViewLayoutConfig` is the one that finishes the job.
 */
export function mergeViewLayout(baseConfig: LayoutConfig, view?: ScoreView): LayoutConfig {
  if (!view || view.kind === 'score') {
    return view?.layout && Object.keys(view.layout).length > 0
      ? { ...baseConfig, ...view.layout, isResolved: false }
      : baseConfig;
  }

  const merged: LayoutConfig = {
    ...baseConfig,
    ...(view.kind === 'part'
      ? {
          groupMultiMeasureRests: true,
          optimizePageTurns: true,
        }
      : {}),
    ...(view.layout ?? {}),
    isResolved: false,
  };

  // The full score may have been pushed onto bigger paper just to fit its staves. A view
  // showing a handful of them goes back to the paper the score started on, unless the user
  // has since chosen a size for this view themselves.
  if (baseConfig.autoPaperEscalatedFrom && !view.layout?.paperSize) {
    const original = baseConfig.autoPaperEscalatedFrom;

    if (original !== 'Custom') {
      const dims = PAPER_DIMENSIONS[original as PaperSize];
      const isLandscape = merged.orientation === 'landscape';
      merged.paperSize = original;
      merged.pageWidth = isLandscape ? dims.height : dims.width;
      merged.pageHeight = isLandscape ? dims.width : dims.height;
    }
  }

  return merged;
}

/**
 * The layout config to actually render `viewId` with: the score's layout, the view's
 * overrides on top, and its note size resolved.
 *
 * `'auto'` is fitted against the parts this view shows, which is the whole point — the
 * conductor's score and a single extracted part want very different sizes from the same
 * `Score`.
 */
export function resolveViewLayoutConfig(
  score: Score,
  baseConfig: LayoutConfig,
  viewId: string | undefined,
): LayoutConfig {
  const view = score.getView(viewId);

  if (!view || (view.kind === 'score' && !view.noteSize)) {
    return fitTallSystem(score, mergeViewLayout(baseConfig, view));
  }

  const merged = mergeViewLayout(baseConfig, view);

  if (typeof view.noteSize === 'number') {
    return { ...merged, staffLineSpacing: view.noteSize };
  }

  if (view.noteSize === 'auto') {
    const visiblePartIndices =
      view.kind === 'score' ? undefined : score.partIndicesForView(view.id);

    // A file that states its own `<scaling>` has named its rastral, and the whole score is
    // engraved at it. Auto-fit may still come down from there — twenty staves on A4 have to
    // — but it must not go up: it only ever asks whether a page overflows, so on a short
    // piece it grew the staff until one did. A part extracted from a score is the case the
    // growing is for, and keeps it — up to the size a part is printed at, not past it. A
    // file with no `<scaling>` has the size it is shown at instead: with no ceiling at all, a
    // short piece set to auto grew to 12 px exactly as the parts did.
    const ownSize = score.layoutConfig?.staffLineSpacing ?? baseConfig.staffLineSpacing;
    const max = view.kind === 'score' ? ownSize : Math.max(PART_NOTE_SIZE_MAX, ownSize);

    return {
      ...merged,
      staffLineSpacing: fitNoteSize(score, merged, { visiblePartIndices, max }),
    };
  }

  return merged;
}

/**
 * A score whose single system is taller than the page, brought down until it fits.
 *
 * Page breaking cannot help a system that does not fit on an empty page: it was simply drawn
 * past the bottom margin and off the paper. *The Nutcracker*'s 44 staves did that at every
 * size above 2 px, and on each page the strings — the staves with the tune — were never drawn
 * at all. Behind Bars brings the rastral down for a full score before anything else; the
 * size the file or the user asked for is kept wherever it fits.
 *
 * Only a system with enough staves to be at risk pays for the layout the check costs.
 */
function fitTallSystem(score: Score, config: LayoutConfig): LayoutConfig {
  if (config.pageless || config.stripMode) return config;

  const staves = score.parts.reduce((n, part) => n + part.staves.length, 0);
  const contentHeight = config.pageHeight - (config.marginTop ?? 0) - (config.marginBottom ?? 0);
  // The title block, the headroom over the first staff and the legroom under the last are not
  // in the estimate — nor the marks between staves, which in a band score with a dynamic under
  // every part take a staff to nearly twelve spaces. Half the page is worth measuring: the
  // Hungarian Dance's 17 staves estimated at 668 px of 945 were not checked, and ran 103 px
  // off the bottom of the paper with the footer printed across the bass drums.
  const atRisk = staves * TALL_SYSTEM_STAFF_PITCH * config.staffLineSpacing > contentHeight * 0.5;

  if (!atRisk) return config;

  const initialLayout = calculateScoreLayout(score, config, undefined, undefined, {
    stopOnOverflow: true,
  });
  if (!layoutOverflowsPage(initialLayout, config)) return config;

  // The half-pixel ladder `fitNoteSize` walks is coarse down here: the Nutcracker's 44 staves
  // missed the page at 2.5 px by 7 px of 1344, and took 2 — a fifth smaller than the 2.45 that
  // fits. The gap up to the next rung is bisected, keeping the largest size that fits.
  // When a massive full-orchestral score (e.g. 50+ staves) overflows even at 2px, allow scaling
  // down to 1.0px so all staves fit inside the page boundaries and do not collide with footers.
  const minNoteSize = Math.min(AUTO_NOTE_SIZE_MIN, 1.0);
  let fits = fitNoteSize(score, config, {
    max: config.staffLineSpacing,
    min: minNoteSize,
    ceilingLayout: initialLayout,
  });
  let overflows = Math.min(fits + AUTO_NOTE_SIZE_STEP, config.staffLineSpacing);

  for (let i = 0; i < TALL_SYSTEM_REFINE_STEPS && overflows - fits > 0.01; i++) {
    const mid = (fits + overflows) / 2;
    if (overflowsPage(score, { ...config, staffLineSpacing: mid })) overflows = mid;
    else fits = mid;
  }

  return { ...config, staffLineSpacing: Math.floor(fits * 100) / 100 };
}

/** Bisections past the half-pixel ladder: five pin the size to a thirty-second of a pixel. */
const TALL_SYSTEM_REFINE_STEPS = 5;

/**
 * A staff's share of a system's height, in spaces, low enough that a system this estimate
 * clears never needs checking: five lines, and a gap no normal staff distance goes under.
 */
const TALL_SYSTEM_STAFF_PITCH = 8;

/**
 * Structural fingerprint of the score fields that affect `resolveViewLayoutConfig` (part/staff
 * roster, staff sizes/line counts, cover page). Ordinary note/measure edits leave this string
 * unchanged, so the editor does not re-run full-score rastral fitting on every keystroke.
 */
export function viewLayoutStructureKey(score: Score, viewId: string | undefined): string {
  const partsKey = score.parts
    .map((p) => `${p.id}:${p.staves.map((s) => `${s.lineCount}:${s.sizeScale ?? 1}`).join(',')}`)
    .join('|');
  return `${viewId ?? ''}|${score.hasCoverPage ? 1 : 0}|${partsKey}`;
}

/** Does this view differ from the plain score layout in any way the user chose? */
export function viewHasOverrides(view: ScoreView | undefined): boolean {
  if (!view) return false;
  if (view.layout && Object.keys(view.layout).length > 0) return true;
  return typeof view.noteSize === 'number';
}

export { SCORE_VIEW_ID };
