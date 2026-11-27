import type {
  InkGlyph,
  InkMarkData,
  MarkedNoteRef,
  ReviewMarkData,
  ScoreAnnotation,
  TextMarkData,
} from '../../layouts/LayoutConfig';
import type { MeasureLayout } from '../../layouts/MeasureLayout';
import type { ScoreLayout } from '../../layouts/ScoreLayout';
import type { StaffLayout } from '../../layouts/StaffLayout';
import type { NoteSelection } from '../hooks/types';

/**
 * The teacher's review of a submission, drawn on a layer over the student's score.
 *
 * Nothing here touches the score: highlights, cross-outs and note comments point at the
 * student's notes, and handwriting sits at a place on a staff. All of it is stored as
 * submission annotations (see `ScoreAnnotation.data`) and drawn by `ReviewOverlay`.
 */

export type ReviewMarkType = 'NOTE_COMMENT' | 'HIGHLIGHT' | 'CROSS_OUT' | 'INK' | 'TEXT';

/** What the pointer does on the score while reviewing: select, write a glyph, or type text. */
export type ReviewTool = 'select' | 'text' | InkGlyph;

/** Where a glyph or a piece of text sits on a staff. */
export type StaffPlacement = Omit<InkMarkData, 'glyph'>;

/** A review in progress, as the canvas asks for it to be saved. */
export interface ReviewMarkDraft {
  type: ReviewMarkType;
  data: ReviewMarkData;
  color?: string;
  comment?: string;
}

/** What the canvas needs from its host to save a review; all requests go through the host. */
export interface ReviewCallbacks {
  onCreateMark: (draft: ReviewMarkDraft) => Promise<void>;
  onUpdateMark: (
    id: number,
    patch: { comment?: string; color?: string; data?: ReviewMarkData },
  ) => Promise<void>;
  onDeleteMark: (id: number) => Promise<void>;
}

/**
 * Ink colours a teacher picks from. Red and blue are the usual correcting pens; the yellow,
 * green and pink are highlighter colours, drawn translucent so the notes stay readable.
 */
export const REVIEW_COLORS = ['#e53935', '#1e63d6', '#2e7d32', '#f9a825', '#d81b60'] as const;
export const DEFAULT_PEN_COLOR = REVIEW_COLORS[0];
export const DEFAULT_HIGHLIGHT_COLOR = REVIEW_COLORS[3];

export const REVIEW_MARK_TYPES = new Set<string>([
  'NOTE_COMMENT',
  'HIGHLIGHT',
  'CROSS_OUT',
  'INK',
  'TEXT',
]);

/** Text is written in the hand the viewer already loads for jazz charts. */
export const HAND_FONT = '"Patrick Hand", "Comic Sans MS", cursive';
/** Text height in staff spaces. */
export const TEXT_SIZE_SPACES = 1.9;

export const INK_NOTE_GLYPHS: InkGlyph[] = ['whole', 'half', 'quarter', 'eighth', 'sixteenth'];
export const INK_REST_GLYPHS: InkGlyph[] = [
  'rest-whole',
  'rest-half',
  'rest-quarter',
  'rest-eighth',
  'rest-sixteenth',
];
export const INK_ACCIDENTAL_GLYPHS: InkGlyph[] = ['sharp', 'flat', 'natural'];

export const isReviewMark = (a: ScoreAnnotation): boolean => REVIEW_MARK_TYPES.has(a.type);

export const isInkData = (data: ReviewMarkData | null | undefined): data is InkMarkData =>
  !!data && 'glyph' in data;

export const isTextData = (data: ReviewMarkData | null | undefined): data is TextMarkData =>
  !!data && 'text' in data && typeof (data as TextMarkData).text === 'string';

/** A mark placed freely on a staff — handwriting or text — rather than on the student's notes. */
export const isPlacedData = (
  data: ReviewMarkData | null | undefined,
): data is InkMarkData | TextMarkData => isInkData(data) || isTextData(data);

export const markedNotes = (data: ReviewMarkData | null | undefined): MarkedNoteRef[] =>
  data && 'notes' in data && Array.isArray(data.notes) ? data.notes : [];

/** A rectangle in page (layout) coordinates. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The staff and bar a mark belongs to, on the page being drawn. */
export function findStaffMeasure(
  layout: ScoreLayout,
  pageIndex: number,
  measureIndex: number,
  partIndex: number,
  staffIndex: number,
): { staff: StaffLayout; measure: MeasureLayout } | null {
  const page = layout.pages[pageIndex];
  if (!page) return null;

  for (const system of page.systemLayouts) {
    for (const staff of system.staffLayouts) {
      if (staff.partIndex !== partIndex || staff.staffIndex !== staffIndex) continue;
      const measure = staff.measureLayouts.find((m) => m.measureIndex === measureIndex);
      if (measure) return { staff, measure };
    }
  }

  return null;
}

/**
 * Where each marked note is drawn on this page: one box per note, round its noteheads (or the
 * rest). Notes on other pages, or that no longer exist, are skipped.
 */
export function noteBoxes(layout: ScoreLayout, pageIndex: number, refs: MarkedNoteRef[]): Box[] {
  const boxes: Box[] = [];

  for (const ref of refs) {
    const found = findStaffMeasure(
      layout,
      pageIndex,
      ref.measureIndex,
      ref.partIndex,
      ref.staffIndex,
    );
    if (!found) continue;

    const ls = found.staff.staffLineSpacing;
    const note = found.measure.noteLayouts.find(
      (n) => n.noteIndex === ref.noteIndex && n.voiceIndex === (ref.voiceIndex ?? 0),
    );
    if (!note) continue;

    // Noteheads are positioned by their centre and are about 1.18 spaces wide.
    const heads = note.noteheadLayouts;

    if (heads.length === 0 || note.noteSet.isRest) {
      boxes.push({
        x0: note.x - ls * 0.7,
        y0: note.y - ls * 1.3,
        x1: note.x + ls * 0.9,
        y1: note.y + ls * 1.3,
      });
      continue;
    }

    const xs = heads.map((h) => h.x);
    const ys = heads.map((h) => h.y);
    boxes.push({
      x0: Math.min(...xs) - ls * 0.75,
      x1: Math.max(...xs) + ls * 0.75,
      y0: Math.min(...ys) - ls * 0.7,
      y1: Math.max(...ys) + ls * 0.7,
    });
  }

  return boxes;
}

/** The point a handwritten glyph is drawn at, with the staff unit it is drawn in. */
export function inkPoint(
  layout: ScoreLayout,
  pageIndex: number,
  data: StaffPlacement,
): { x: number; y: number; ls: number; staff: StaffLayout } | null {
  const found = findStaffMeasure(
    layout,
    pageIndex,
    data.measureIndex,
    data.partIndex,
    data.staffIndex,
  );
  if (!found) return null;

  const ls = found.staff.staffLineSpacing;
  return {
    x: found.measure.x + data.xFrac * found.measure.width,
    y: found.staff.y - (data.staffPos * ls) / 2,
    ls,
    staff: found.staff,
  };
}

/** How far above or below a staff (in steps) a click still counts as writing on it. */
const INK_REACH_STEPS = 9;

/**
 * Where a click on the page writes a glyph: the nearest staff within reach, the bar under the
 * pointer, and the staff step it snaps to. Null when the click is off every staff.
 */
export function inkPlacementAt(
  layout: ScoreLayout,
  pageIndex: number,
  x: number,
  y: number,
): StaffPlacement | null {
  const page = layout.pages[pageIndex];
  if (!page) return null;

  let best: { staff: StaffLayout; steps: number } | null = null;

  for (const system of page.systemLayouts) {
    for (const staff of system.staffLayouts) {
      const halfLs = staff.staffLineSpacing / 2;
      const steps = (staff.y - y) / halfLs;
      if (Math.abs(steps) > INK_REACH_STEPS + 4) continue;
      if (!best || Math.abs(steps) < Math.abs(best.steps)) best = { staff, steps };
    }
  }

  if (!best) return null;

  const measure = best.staff.measureLayouts.find((m) => x >= m.x && x <= m.x + m.width);
  if (!measure) return null;

  return {
    measureIndex: measure.measureIndex,
    partIndex: best.staff.partIndex,
    staffIndex: best.staff.staffIndex,
    xFrac: Math.round(((x - measure.x) / measure.width) * 10000) / 10000,
    staffPos: Math.round(best.steps),
  };
}

/** The selected notes as stable references, for a highlight, a cross-out or a note comment. */
export function selectionToRefs(selection: NoteSelection[]): MarkedNoteRef[] {
  const refs: MarkedNoteRef[] = [];
  const seen = new Set<string>();

  for (const sel of selection) {
    const ref: MarkedNoteRef = {
      measureIndex: sel.measureIndex,
      partIndex: sel.partIndex,
      staffIndex: sel.staffIndex,
      voiceIndex: sel.voiceIndex ?? 0,
      noteIndex: sel.noteIndex,
    };
    const key = `${ref.measureIndex}:${ref.partIndex}:${ref.staffIndex}:${ref.voiceIndex}:${ref.noteIndex}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push(ref);
  }

  return refs;
}

/** Whether a mark covers exactly the same notes as the selection. */
export function sameNotes(a: MarkedNoteRef[], b: MarkedNoteRef[]): boolean {
  if (a.length !== b.length) return false;
  const key = (r: MarkedNoteRef) =>
    `${r.measureIndex}:${r.partIndex}:${r.staffIndex}:${r.voiceIndex}:${r.noteIndex}`;
  const keys = new Set(a.map(key));
  return b.every((r) => keys.has(key(r)));
}

/** Whether a mark touches any of the selected notes. */
export function touchesNotes(mark: MarkedNoteRef[], selected: MarkedNoteRef[]): boolean {
  const key = (r: MarkedNoteRef) =>
    `${r.measureIndex}:${r.partIndex}:${r.staffIndex}:${r.voiceIndex}:${r.noteIndex}`;
  const keys = new Set(selected.map(key));
  return mark.some((r) => keys.has(key(r)));
}

/**
 * Comments numbered in the order they were written, so a marker on the score and its entry
 * in the comments panel share a number.
 */
export function commentNumbers(annotations: ScoreAnnotation[]): Map<number, number> {
  const numbers = new Map<number, number>();
  let next = 1;

  for (const a of annotations) {
    if (
      a.type === 'NOTE_COMMENT' ||
      ((a.type === 'HIGHLIGHT' || a.type === 'CROSS_OUT') && a.comment)
    ) {
      numbers.set(a.id, next++);
    }
  }
  return numbers;
}

/** Roughly where a glyph's ink lies, for clicking it and outlining it when selected. */
export function inkBounds(
  glyph: InkGlyph,
  x: number,
  y: number,
  staffSpace: number,
  staffPos: number,
): Box {
  // The pen writes 15% larger than print (handwriting.tsx).
  const ls = staffSpace * 1.15;

  if (glyph.startsWith('rest-') || glyph === 'sharp' || glyph === 'flat' || glyph === 'natural') {
    return { x0: x - ls, y0: y - ls * 1.9, x1: x + ls, y1: y + ls * 1.8 };
  }
  if (glyph === 'whole') return { x0: x - ls, y0: y - ls * 0.8, x1: x + ls, y1: y + ls * 0.8 };
  const up = staffPos < 0;
  return up
    ? { x0: x - ls, y0: y - ls * 3.6, x1: x + ls * 1.7, y1: y + ls * 0.8 }
    : { x0: x - ls * 1.1, y0: y - ls * 0.8, x1: x + ls * 1.2, y1: y + ls * 3.6 };
}

/** Union of boxes, for a mark that covers several notes. */
export function unionBox(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  return boxes.reduce((u, b) => ({
    x0: Math.min(u.x0, b.x0),
    y0: Math.min(u.y0, b.y0),
    x1: Math.max(u.x1, b.x1),
    y1: Math.max(u.y1, b.y1),
  }));
}

/** Where a mark is drawn on this page, if it is on it: its box, for outlining and the panel. */
/**
 * Roughly where a piece of text lies, without measuring it: Patrick Hand averages about half
 * an em per character.
 */
export function textBounds(text: string, x: number, y: number, ls: number): Box {
  const size = ls * TEXT_SIZE_SPACES;
  return {
    x0: x - ls * 0.2,
    y0: y - size * 0.85,
    x1: x + text.length * size * 0.48 + ls * 0.2,
    y1: y + size * 0.3,
  };
}

/**
 * Where text written over the selected notes goes: above the highest of them, clear of the
 * staff, at the first note's place in its bar.
 */
export function placementAboveNotes(
  layout: ScoreLayout,
  refs: MarkedNoteRef[],
): StaffPlacement | null {
  const first = refs[0];
  if (!first) return null;

  for (let p = 0; p < layout.pages.length; p++) {
    const found = findStaffMeasure(
      layout,
      p,
      first.measureIndex,
      first.partIndex,
      first.staffIndex,
    );
    if (!found) continue;

    const boxes = noteBoxes(
      layout,
      p,
      refs.filter((r) => r.measureIndex === first.measureIndex),
    );
    const top = Math.min(...boxes.map((b) => b.y0), found.staff.y);
    const x = boxes.length > 0 ? Math.min(...boxes.map((b) => b.x0)) : found.measure.x;
    const halfLs = found.staff.staffLineSpacing / 2;
    // Steps above the middle line for the text's baseline: past the notes and the top line.
    const steps = Math.max(Math.ceil((found.staff.y - top) / halfLs) + 2, 7);

    return {
      measureIndex: first.measureIndex,
      partIndex: first.partIndex,
      staffIndex: first.staffIndex,
      xFrac: Math.round(((x - found.measure.x) / found.measure.width) * 10000) / 10000,
      staffPos: Math.min(steps, 30),
    };
  }

  return null;
}

export function markBox(layout: ScoreLayout, pageIndex: number, mark: ScoreAnnotation): Box | null {
  if (isTextData(mark.data)) {
    const at = inkPoint(layout, pageIndex, mark.data);
    return at ? textBounds(mark.data.text, at.x, at.y, at.ls) : null;
  }
  if (isInkData(mark.data)) {
    const at = inkPoint(layout, pageIndex, mark.data);
    return at ? inkBounds(mark.data.glyph, at.x, at.y, at.ls, mark.data.staffPos) : null;
  }
  return unionBox(noteBoxes(layout, pageIndex, markedNotes(mark.data)));
}
