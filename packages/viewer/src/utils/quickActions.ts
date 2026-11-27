import { ScoreLayout } from '../../layouts/ScoreLayout';
import { StaffLayout } from '../../layouts/StaffLayout';
import { StaffSystemLayout } from '../../layouts/StaffSystemLayout';
import { Score } from '../../models/Score';
import { MarkingBox, MarkingSelection, boxesOfMarking } from '../../rendering/Markings';
import { NoteSelection } from '../hooks/types';
import { isMeasureLevelSelection } from './measureClipboard';
import { getNoteFromScore } from './scoreUtils';

/**
 * Where the quick-actions panel docks: the gap under the staff system that
 * holds the selection. Systems are laid out with vertical breathing room
 * between them, so parking the panel there keeps it beside the notes it acts on
 * without covering the staff above or below — which is what an anchored bubble
 * would do, and the reason this docks per system rather than per note.
 *
 * Coordinates are layout-space, matching the canvas before the zoom transform.
 */
export interface QuickActionAnchor {
  pageIndex: number;
  /** Horizontal centre of the panel. */
  x: number;
  /** Top edge of the panel — the system's bottom. */
  y: number;
}

/**
 * The kind of thing the selection is, which decides the action set. Ordered
 * from most to least specific: a measure-level selection wins over a plain
 * multi-note range, and a range wins over a lone note. `marking` is a selected
 * mark that is not a note — a dynamic, a hairpin, a lyric, a tempo.
 */
export type QuickActionContext =
  | 'note'
  | 'rest'
  | 'range'
  | 'measures'
  | 'marking'
  // Reviewing a submission: the student's notes selected, or a handwritten mark.
  | 'review-notes'
  | 'review-ink'
  | 'review-text';

export type QuickActionId =
  | 'undo'
  | 'pitch-down'
  | 'pitch-up'
  | 'duration-down'
  | 'duration-up'
  | 'dot'
  | 'accidental'
  | 'tie'
  | 'to-note'
  | 'slur'
  | 'chord-symbol'
  | 'lyrics'
  | 'tuplet'
  | 'transpose'
  | 'copy'
  | 'paste'
  | 'repeat'
  | 'measure-before'
  | 'measure-after'
  | 'remove-measure'
  | 'chordify'
  | 'harmonize'
  | 'edit'
  | 'flip'
  | 'review-comment'
  | 'review-add-text'
  | 'review-highlight'
  | 'review-cross-out'
  | 'review-clear'
  | 'delete';

export interface QuickActionOptions {
  /** Touchscreen or stylus active: expose pitch nudge, slur, and clipboard actions. */
  touch?: boolean;
  /** Clipboard holds notes or measures, so Paste can act straight away. */
  hasClipboard?: boolean;
  /** Prepend Undo to editing contexts so a tap or stroke can be undone on the spot. */
  includeUndo?: boolean;
}

/**
 * At most six buttons per context on desktop, so the bar stays a glance rather than a
 * second toolbar. Touch and stylus users have no keyboard shortcuts for pitch steps,
 * copy/paste, or slurs, so `touch: true` surfaces those directly.
 */
export const MAX_QUICK_ACTIONS = 6;

const ACTIONS_BY_CONTEXT: Record<QuickActionContext, QuickActionId[]> = {
  note: ['duration-down', 'duration-up', 'dot', 'accidental', 'tie', 'delete'],
  rest: ['duration-down', 'duration-up', 'dot', 'to-note', 'delete'],
  range: ['slur', 'tuplet', 'transpose', 'repeat', 'delete'],
  measures: ['measure-before', 'measure-after', 'chordify', 'harmonize', 'remove-measure'],
  marking: ['edit', 'flip', 'delete'],
  'review-notes': [
    'review-comment',
    'review-add-text',
    'review-highlight',
    'review-cross-out',
    'review-clear',
  ],
  'review-ink': ['delete'],
  'review-text': ['edit', 'delete'],
};

const TOUCH_ACTIONS_BY_CONTEXT: Record<QuickActionContext, QuickActionId[]> = {
  note: [
    'pitch-down',
    'pitch-up',
    'duration-down',
    'duration-up',
    'dot',
    'accidental',
    'slur',
    'tie',
    'chord-symbol',
    'lyrics',
    'copy',
    'repeat',
    'paste',
    'delete',
  ],
  rest: ['duration-down', 'duration-up', 'dot', 'to-note', 'paste', 'delete'],
  range: [
    'pitch-down',
    'pitch-up',
    'transpose',
    'slur',
    'tuplet',
    'copy',
    'repeat',
    'paste',
    'harmonize',
    'delete',
  ],
  measures: [
    'copy',
    'repeat',
    'paste',
    'measure-before',
    'measure-after',
    'chordify',
    'harmonize',
    'remove-measure',
  ],
  marking: ['edit', 'flip', 'delete'],
  'review-notes': ACTIONS_BY_CONTEXT['review-notes'],
  'review-ink': ACTIONS_BY_CONTEXT['review-ink'],
  'review-text': ACTIONS_BY_CONTEXT['review-text'],
};

const REVIEW_CONTEXTS: ReadonlySet<QuickActionContext> = new Set([
  'review-notes',
  'review-ink',
  'review-text',
]);

/** The loud-to-soft ladder a dynamic steps along, quietest first. */
const DYNAMIC_LADDER = [
  'pppppp',
  'ppppp',
  'pppp',
  'ppp',
  'pp',
  'p',
  'mp',
  'mf',
  'f',
  'ff',
  'fff',
  'ffff',
  'fffff',
  'ffffff',
];

/** Accents and attack-drops are swapped for one of their own kind, not for a level. */
const DYNAMIC_FAMILIES = [
  ['sf', 'sfz', 'sffz', 'fz', 'rf', 'rfz'],
  ['fp', 'sfp', 'sfpp'],
];

/** How many marks the panel offers either side of a selected dynamic. */
const DYNAMIC_REACH = 2;

/**
 * The dynamics a selected one is most likely to be changed to: its neighbours on the ladder —
 * `pp`, `mp` and `mf` around a `p` — or the rest of its family for an accent. Kept within
 * `ppp`…`fff` unless the mark itself is further out.
 */
export function neighbouringDynamics(value: string): string[] {
  const family = DYNAMIC_FAMILIES.find((f) => f.includes(value));
  if (family) return family;

  const index = DYNAMIC_LADDER.indexOf(value);
  if (index < 0) return [value];

  const low = Math.min(index, DYNAMIC_LADDER.indexOf('ppp'));
  const high = Math.max(index, DYNAMIC_LADDER.indexOf('fff'));
  const span = 2 * DYNAMIC_REACH + 1;
  const start = Math.max(low, Math.min(index - DYNAMIC_REACH, high - span + 1));

  return DYNAMIC_LADDER.slice(start, Math.min(high + 1, start + span));
}

/**
 * Classifies a selection so the panel can offer actions that apply to it.
 * Returns null when there is nothing to act on.
 */
export function getQuickActionContext(
  score: Score,
  selection: NoteSelection[],
  isFullMeasureSelection: boolean,
): QuickActionContext | null {
  if (selection.length === 0) return null;
  if (isMeasureLevelSelection(score, selection, isFullMeasureSelection)) return 'measures';
  if (selection.length > 1) return 'range';

  const noteSet = getNoteFromScore(score, selection[0]);
  if (!noteSet) return null;

  return noteSet.isRest ? 'rest' : 'note';
}

/** The ordered action ids a context offers. */
export function getQuickActionIds(
  context: QuickActionContext,
  options?: QuickActionOptions,
): QuickActionId[] {
  if (!options) {
    return ACTIONS_BY_CONTEXT[context].slice(0, MAX_QUICK_ACTIONS);
  }

  const base = options.touch
    ? TOUCH_ACTIONS_BY_CONTEXT[context].filter((id) => id !== 'paste' || !!options.hasClipboard)
    : ACTIONS_BY_CONTEXT[context].slice(0, MAX_QUICK_ACTIONS);

  if (options.includeUndo && !REVIEW_CONTEXTS.has(context)) {
    return ['undo', ...base];
  }

  return base;
}

/**
 * The gutter under one staff of a system: halfway between its bottom line and
 * the top line of the staff below it, or the system's bottom edge when it is the
 * last staff.
 *
 * A `StaffLayout`'s `y` is its middle line and its `height` spans top line to
 * bottom line, so the outer lines sit half a height either side.
 *
 * This is per staff rather than per system because a piano or a full score
 * stacks several staves into one system — anchoring to the system would drop the
 * panel below every other part instead of below the one being edited.
 */
function staffGutterY(system: StaffSystemLayout, staff: StaffLayout): number {
  const staffBottom = staff.y + staff.height / 2;
  const systemBottom = system.y + system.height;

  let nextStaffTop = Infinity;

  for (const other of system.staffLayouts) {
    const top = other.y - other.height / 2;
    if (top > staffBottom && top < nextStaffTop) nextStaffTop = top;
  }

  if (!Number.isFinite(nextStaffTop)) return systemBottom;

  return (staffBottom + nextStaffTop) / 2;
}

/**
 * Finds the layout slot for the panel. Selections spanning several systems or
 * pages anchor to the one holding the first selected note, so the panel stays
 * put instead of straddling a page break.
 */
export function computeQuickActionAnchor(
  layout: ScoreLayout | null | undefined,
  selection: NoteSelection[],
  measureToPageMap: Map<number, number>,
): QuickActionAnchor | null {
  if (!layout || selection.length === 0) return null;

  const first = selection[0];
  const pageIndex = measureToPageMap.get(first.measureIndex);
  if (pageIndex === undefined) return null;

  const page = layout.pages[pageIndex];
  if (!page) return null;

  const system = page.systemLayouts.find((s) =>
    s.staffLayouts.some(
      (st) =>
        st.partIndex === first.partIndex &&
        st.staffIndex === first.staffIndex &&
        st.measureLayouts.some((m) => m.measureIndex === first.measureIndex),
    ),
  );

  if (!system) return null;

  const selectedStaff = system.staffLayouts.find(
    (st) => st.partIndex === first.partIndex && st.staffIndex === first.staffIndex,
  );

  if (!selectedStaff) return null;

  // Centre the panel under the part of the selection that shares this system, so
  // a range of notes gets a panel over its middle rather than over its head.
  let minX = Infinity;
  let maxX = -Infinity;

  for (const sel of selection) {
    const staff = system.staffLayouts.find(
      (st) => st.partIndex === sel.partIndex && st.staffIndex === sel.staffIndex,
    );
    const measure = staff?.measureLayouts.find((m) => m.measureIndex === sel.measureIndex);
    if (!measure) continue;

    const note = measure.noteLayouts.find(
      (n) => n.noteIndex === sel.noteIndex && n.voiceIndex === (sel.voiceIndex ?? 0),
    );
    // An empty measure lays out no notes, so fall back to the measure's middle.
    const x = note ? note.x : measure.x + measure.width / 2;

    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
  }

  if (!Number.isFinite(minX)) return null;

  return {
    pageIndex,
    x: (minX + maxX) / 2,
    y: staffGutterY(system, selectedStaff),
  };
}

/**
 * Where the panel docks for a selected mark: under the staff that carries it, as for a note,
 * but never on top of the mark itself. A dynamic, a hairpin, a lyric sits in exactly the gap
 * the panel would otherwise take, so the panel moves down clear of it.
 *
 * Centred on the first piece of the mark drawn in `boxesByPage`, so a hairpin broken over a
 * system break anchors to its opening half.
 */
export function computeMarkingAnchor(
  layout: ScoreLayout | null | undefined,
  selection: MarkingSelection,
  boxesByPage: ReadonlyMap<number, readonly MarkingBox[]>,
  measureToPageMap: Map<number, number>,
): QuickActionAnchor | null {
  const pages = [...boxesByPage.keys()].sort((a, b) => a - b);

  for (const pageIndex of pages) {
    const pieces = boxesOfMarking(boxesByPage.get(pageIndex) ?? [], selection);
    if (pieces.length === 0) continue;

    const piece = pieces.find((b) => !b.arriving) ?? pieces[0];
    const underStaff = computeQuickActionAnchor(
      layout,
      [
        {
          ...piece,
          // A bar's mark is anchored before its first note; the staff's gutter is the same.
          noteIndex: Math.max(0, piece.noteIndex),
        },
      ],
      new Map([...measureToPageMap, [piece.measureIndex, pageIndex]]),
    );

    return {
      pageIndex,
      x: (piece.left + piece.right) / 2,
      y: Math.max(underStaff?.y ?? piece.bottom, piece.bottom),
    };
  }

  return null;
}

/**
 * Keeps the panel inside the page. Pages clip their overflow, so a selection in
 * the first or last measure of a system would otherwise lose half the bar.
 *
 * `panelWidth` and `margin` are screen pixels; `zoomLevel` converts them into
 * the layout space `anchor.x` is expressed in.
 */
export function clampAnchorX(
  anchorX: number,
  pageWidth: number,
  panelWidth: number,
  zoomLevel: number,
  margin = 8,
): number {
  if (zoomLevel <= 0) return anchorX;

  const halfWidth = panelWidth / 2 / zoomLevel;
  const inset = margin / zoomLevel;
  const min = halfWidth + inset;
  const max = pageWidth - halfWidth - inset;

  // A panel wider than the page cannot satisfy both edges; centre it instead.
  if (min > max) return pageWidth / 2;

  return Math.min(Math.max(anchorX, min), max);
}

/** A rectangle in screen pixels — the shape `getBoundingClientRect()` returns. */
export interface PanelRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far the user has dragged the panel from its anchor, in screen pixels. */
export interface PanelOffset {
  x: number;
  y: number;
}

/**
 * Keeps a dragged panel whole and on screen.
 *
 * `panel` is where the panel sits with no offset applied, so the result does not
 * depend on how far it has already been moved. `bounds` is the nearest ancestor
 * that clips — the page sheet hides its overflow, so a panel dragged past its
 * edge is cut in half rather than merely overhanging.
 */
export function clampPanelOffset(
  offset: PanelOffset,
  panel: PanelRect,
  bounds: PanelRect,
  margin = 4,
): PanelOffset {
  const axis = (value: number, min: number, max: number): number =>
    // A panel too big for its bounds cannot satisfy both edges; leave it where
    // the layout put it rather than pinning it to an arbitrary side.
    min > max ? 0 : Math.min(Math.max(value, min), max);

  return {
    x: axis(offset.x, bounds.left + margin - panel.left, bounds.right - margin - panel.right),
    y: axis(offset.y, bounds.top + margin - panel.top, bounds.bottom - margin - panel.bottom),
  };
}
