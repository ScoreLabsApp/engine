import { InstrumentFamily } from './InstrumentFamily.js';
import type { LayoutConfig } from './LayoutConfig.js';
import type { ViewMode } from './ViewMode.js';

/**
 * The layout settings a view is allowed to override.
 *
 * Deliberately a whitelist rather than `Partial<LayoutConfig>`: a view exists to answer
 * "how big should this look on the page", so letting it override fonts, note names or the
 * score type would turn every view into a second score with its own drifting identity.
 */
export type ViewLayoutOverride = Partial<
  Pick<
    LayoutConfig,
    | 'staffLineSpacing'
    | 'paperSize'
    | 'orientation'
    | 'pageWidth'
    | 'pageHeight'
    | 'marginTop'
    | 'marginBottom'
    | 'marginLeft'
    | 'marginRight'
    | 'measuresPerLine'
    | 'staffMargin'
    | 'partMargin'
    | 'systemMargin'
    | 'partNameDisplay'
    | 'hideStripStickyPartNames'
    | 'showMeasureNumbers'
    | 'measureNumberMode'
    | 'groupMultiMeasureRests'
    | 'optimizePageTurns'
  >
>;

/** The keys a view may carry, for runtime filtering of untrusted/legacy JSON. */
export const VIEW_LAYOUT_OVERRIDE_KEYS: (keyof ViewLayoutOverride)[] = [
  'staffLineSpacing',
  'paperSize',
  'orientation',
  'pageWidth',
  'pageHeight',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'measuresPerLine',
  'staffMargin',
  'partMargin',
  'systemMargin',
  'partNameDisplay',
  'hideStripStickyPartNames',
  'showMeasureNumbers',
  'measureNumberMode',
  'groupMultiMeasureRests',
  'optimizePageTurns',
];

/** Note size: fitted to the page for whatever this view shows, or a fixed unit. */
export type ViewNoteSize = 'auto' | number;

export type ScoreViewKind = 'score' | 'group' | 'part';

/**
 * A saved way of looking at the score: which parts are on the page, and how big.
 *
 * A full orchestral score has to shrink to ~3px per staff space to fit 20 staves on a
 * page; the same flute line on its own wants ~9px. Both are correct, so the size belongs
 * to the view rather than to the score.
 */
export interface ScoreView {
  /**
   * `'score'` for the full-score view. For a part view this is the part's own id, so the
   * view survives reordering and renaming. Groups get their own generated id.
   */
  id: string;
  kind: ScoreViewKind;
  /** Shown in the picker. Part views fall back to the part's name when empty. */
  name?: string;
  /** Part ids, in score order. Ignored for the score view, which always shows everything. */
  partIds?: string[];
  noteSize?: ViewNoteSize;
  layout?: ViewLayoutOverride;
  /**
   * Runtime-only: this view's `name` is the derived default, not one the user chose, so
   * the interface is free to show it translated. Never persisted — see `Score.withView`.
   */
  isDefaultName?: boolean;
}

/** The `views` block of a score file. */
export interface ScoreViewsJSON {
  /** The view that was open when the score was last saved. */
  activeId?: string;
  /**
   * How the score was laid out on screen when last saved (flow, page, scroll…). A reading
   * preference only: printing and PDF export always produce pages whatever this says.
   */
  viewMode?: ViewMode;
  items: ScoreView[];
}

export const SCORE_VIEW_ID = 'score';

/** Bounds for `noteSize: 'auto'`. Below ~2 nothing is legible; above ~12 is oversized print. */
export const AUTO_NOTE_SIZE_MIN = 2;
export const AUTO_NOTE_SIZE_MAX = 12;
export const AUTO_NOTE_SIZE_STEP = 0.5;

/** Display order for the default family groups — score order, top of the page down. */
const FAMILY_ORDER: InstrumentFamily[] = [
  InstrumentFamily.Woodwind,
  InstrumentFamily.Brass,
  InstrumentFamily.Percussion,
  InstrumentFamily.Keyboard,
  InstrumentFamily.Synth,
  InstrumentFamily.Voice,
  InstrumentFamily.String,
];

const FAMILY_LABELS: Record<InstrumentFamily, string> = {
  [InstrumentFamily.Woodwind]: 'Woodwinds',
  [InstrumentFamily.Brass]: 'Brass',
  [InstrumentFamily.Percussion]: 'Percussion',
  [InstrumentFamily.Keyboard]: 'Keyboards',
  [InstrumentFamily.Synth]: 'Synths',
  [InstrumentFamily.Voice]: 'Voices',
  [InstrumentFamily.String]: 'Strings',
};

export function instrumentFamilyLabel(family: InstrumentFamily): string {
  return FAMILY_LABELS[family] ?? family;
}

export function orderedInstrumentFamilies(): InstrumentFamily[] {
  return [...FAMILY_ORDER];
}

/** Stable id for a generated group view. */
export function newGroupViewId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ?? `group-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/**
 * Strips anything a view is not allowed to carry. Score files are user-editable and can
 * come from older versions, so an unknown key is dropped rather than trusted.
 */
export function sanitizeViewLayout(layout: unknown): ViewLayoutOverride {
  if (!layout || typeof layout !== 'object') return {};
  const source = layout as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const key of VIEW_LAYOUT_OVERRIDE_KEYS) {
    if (source[key] !== undefined) out[key] = source[key];
  }

  return out as ViewLayoutOverride;
}
