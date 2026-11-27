/**
 * The marks on a page that are not notes — dynamics, hairpins, articulations, slurs, lyrics,
 * pedalling, tempo and the rest — as the editor sees them: something that can be clicked,
 * drawn selected, and deleted.
 *
 * Where a mark ends up is only settled while it is drawn: the stack engine moves it clear of
 * whatever is already there, so any second estimate of its position drifts from the ink. The
 * renderer therefore records a box for every mark as it draws it, and the editor hit-tests
 * against those boxes rather than re-deriving the layout.
 */

/** The note a mark hangs from. A bar-level mark (tempo, rehearsal mark) has `noteIndex` -1. */
export interface MarkingAnchor {
  partIndex: number;
  staffIndex: number;
  measureIndex: number;
  voiceIndex: number;
  noteIndex: number;
}

export type MarkingKind =
  // Marks at a single note.
  | 'dynamic'
  | 'articulation'
  | 'ornament'
  | 'bowing'
  | 'harmonic'
  | 'bend'
  | 'fingering'
  | 'lyric'
  | 'chordSymbol'
  | 'staffText'
  | 'sticking'
  | 'figuredBass'
  | 'romanNumeral'
  | 'fretboard'
  | 'arpeggio'
  | 'laissezVibrer'
  // Lines running from one note to another.
  | 'hairpin'
  | 'slur'
  | 'tie'
  | 'glissando'
  | 'ottava'
  | 'pedal'
  | 'bracketLine'
  | 'vibrato'
  | 'palmMute'
  // Marks belonging to a bar rather than to a note.
  | 'tempo'
  | 'rehearsalMark'
  | 'systemText'
  | 'barText'
  // Engrave-mode graphical handles on beams and stems.
  | 'beam'
  | 'stem';

export const ENGRAVE_ONLY_MARKING_KINDS: ReadonlySet<MarkingKind> = new Set<MarkingKind>([
  'beam',
  'stem',
]);

export interface BezierControlPoints {
  x1: number;
  y1: number;
  cp1x: number;
  cp1y: number;
  cp2x: number;
  cp2y: number;
  x2: number;
  y2: number;
}

export interface BeamHandleGeometry {
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  stemDirection: 'up' | 'down';
  endNoteIndex: number;
}

/** The kinds that run between two notes, whose two ends are found and removed together. */
export const SPANNER_KINDS: ReadonlySet<MarkingKind> = new Set<MarkingKind>([
  'hairpin',
  'slur',
  'tie',
  'glissando',
  'ottava',
  'pedal',
  'bracketLine',
  'vibrato',
  'palmMute',
]);

/** The kinds that belong to a bar and are anchored at `noteIndex` -1. */
export const BAR_KINDS: ReadonlySet<MarkingKind> = new Set<MarkingKind>([
  'tempo',
  'rehearsalMark',
  'systemText',
  'barText',
]);

/**
 * One mark as drawn: which mark it is, and the rectangle its ink occupies in page coordinates.
 *
 * `detail` tells apart marks of one kind on one note — which articulation, which lyric verse,
 * which numbered slur, which pitch of a chord a tie leaves from.
 *
 * A curve records `path` as well: its bounding box also covers the notes it arches over, so a
 * click inside that box is only a click on the curve when it lands near the line itself.
 */
export interface MarkingBox extends MarkingAnchor {
  kind: MarkingKind;
  detail?: string | number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  path?: { x: number; y: number }[];
  /**
   * This is the closing half of a span broken across a system break, drawn on the note the
   * span ends at — so the rest of it is to be found before that note, not after.
   */
  arriving?: boolean;
  /**
   * For a lettered pedal: whether this sign puts the pedal down (`Ped.`) or lets it up. A
   * pedal *change* is one `Ped.` that ends one pedal and begins the next, so the note alone
   * cannot say which pedal a sign belongs to — its role can: a `Ped.` belongs to the pedal it
   * begins, a release to the pedal it ends.
   */
  role?: 'press' | 'release';
  /** 4 cubic Bezier control points in page coordinates for slur/tie curve shaping (`ENG-SLUR`). */
  bezierPoints?: BezierControlPoints;
  /** Semantic anchor point on the owning note/barline before graphical `(dx, dy)` offset (`ENG-OFFSET`). */
  anchorX?: number;
  anchorY?: number;
  /** Current graphical `(dx, dy)` offset in staff spaces (`ENG-OFFSET`). */
  offsetStaffSpaces?: { dx: number; dy: number };
  /** Left/right primary beam handle coordinates (`ENG-BEAM`). */
  beamGeometry?: BeamHandleGeometry;
}

/** What of a drawn piece, beyond its note, decides which mark it is part of. */
export type MarkingPieceSide = Pick<MarkingBox, 'role' | 'arriving'>;

/**
 * A selected mark. A spanner is known by both of its ends, since a line broken across a
 * system is drawn in two pieces and each piece only knows the note on its own side.
 */
export interface MarkingSelection {
  kind: MarkingKind;
  detail?: string | number;
  start: MarkingAnchor;
  end?: MarkingAnchor;
}

/** The colour a selected mark is drawn in — the editor's selection green. */
export const SELECTED_MARKING_COLOR = '#2aaa59';

export function sameAnchor(a: MarkingAnchor, b: MarkingAnchor): boolean {
  return (
    a.partIndex === b.partIndex &&
    a.staffIndex === b.staffIndex &&
    a.measureIndex === b.measureIndex &&
    (a.voiceIndex ?? 0) === (b.voiceIndex ?? 0) &&
    a.noteIndex === b.noteIndex
  );
}

/** Whether a drawn mark is (a piece of) the selected one. */
export function markingMatches(
  selection: MarkingSelection | null | undefined,
  kind: MarkingKind,
  anchor: MarkingAnchor,
  detail?: string | number,
  side: MarkingPieceSide = {},
): boolean {
  if (!selection || selection.kind !== kind) return false;
  if ((selection.detail ?? null) !== (detail ?? null)) return false;

  // Pedal marks are chained: the note one pedal comes up on is often the note the next goes
  // down on. A piece belongs to this pedal only in the role it plays for it — the `Ped.` (or
  // bracket) that begins it, the release (or arriving bracket) that ends it.
  if (kind === 'pedal') {
    const ending = side.role === 'release' || (!side.role && side.arriving);
    return ending
      ? !!selection.end && sameAnchor(selection.end, anchor)
      : sameAnchor(selection.start, anchor);
  }

  // Tempo, rehearsal marks and system text are the whole score's, not one staff's: a tempo is
  // one marking whichever staff it happens to be drawn over. A bar's own words are its staff's.
  if (BAR_KINDS.has(kind) && kind !== 'barText') {
    return selection.start.measureIndex === anchor.measureIndex;
  }

  return (
    sameAnchor(selection.start, anchor) || (!!selection.end && sameAnchor(selection.end, anchor))
  );
}

function distanceToSegment(
  px: number,
  py: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / lengthSq));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

/**
 * The mark under a point, or null.
 *
 * `tolerance` is how far outside its ink a click still counts, so a staccato dot is not a
 * pixel-hunt. When marks overlap, the smallest one wins: a fingering drawn inside a slur's
 * arch is what the user is pointing at, not the slur.
 */
export function findMarkingBoxAt(
  boxes: readonly MarkingBox[],
  x: number,
  y: number,
  tolerance: number,
  includeEngraveOnly: boolean = false,
): MarkingBox | null {
  let best: MarkingBox | null = null;
  let bestScore = Infinity;

  for (const box of boxes) {
    if (!includeEngraveOnly && ENGRAVE_ONLY_MARKING_KINDS.has(box.kind)) {
      continue;
    }
    if (
      x < box.left - tolerance ||
      x > box.right + tolerance ||
      y < box.top - tolerance ||
      y > box.bottom + tolerance
    ) {
      continue;
    }

    let score: number;

    if (box.path && box.path.length > 1) {
      let distance = Infinity;

      for (let i = 1; i < box.path.length; i++) {
        distance = Math.min(distance, distanceToSegment(x, y, box.path[i - 1], box.path[i]));
      }
      if (distance > tolerance) continue;
      // A curve is thin however long it is, so it is ranked as a band a tolerance wide.
      score = (box.right - box.left) * tolerance * 2;
    } else {
      score = Math.max(1, box.right - box.left) * Math.max(1, box.bottom - box.top);
    }

    if (score < bestScore) {
      best = box;
      bestScore = score;
    }
  }

  return best;
}

/** Every drawn piece of one mark. */
export function boxesOfMarking(
  boxes: readonly MarkingBox[],
  selection: MarkingSelection | null | undefined,
): MarkingBox[] {
  if (!selection) return [];
  return boxes.filter((b) => markingMatches(selection, b.kind, b, b.detail, b));
}
