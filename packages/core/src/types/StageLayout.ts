/**
 * Where one part's players sit on the concert stage, in metres, seen from above.
 *
 * The conductor's podium is the origin; `x` runs to the conductor's right and `z` runs
 * towards the audience, so the orchestra sits at negative `z`. The point is the middle of the
 * section's footprint (its players and their instruments), not any one chair.
 */
export interface StagePosition {
  x: number;
  z: number;
}

/**
 * The `stage` block of a score file: where conductor mode plays the score, and the seating
 * someone arranged by hand.
 *
 * Positions are keyed by part id, like the mixer, so reordering or renaming parts keeps everyone
 * in their seat. Only parts that were moved are stored; the rest are seated automatically around
 * them.
 */
export interface StageLayoutJSON {
  positions: Record<string, StagePosition>;
  /**
   * The hall it's played in (`"palau"`), chosen in conductor mode; absent means the default
   * hall. The viewer owns the list of halls, so an id it doesn't know falls back to the default.
   */
  venue?: string;
}

export const EMPTY_STAGE_LAYOUT: StageLayoutJSON = { positions: {} };

/** How far from the podium a seat may be: the stage is about 13 m deep and 26 m wide. */
export const STAGE_MAX_X = 12;
export const STAGE_MIN_Z = -12;
export const STAGE_MAX_Z = -1;

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Keeps a position on the stage, rounded to the centimetre. */
export function clampStagePosition(position: StagePosition): StagePosition {
  const round = (v: number) => Math.round(v * 100) / 100;
  return {
    x: round(Math.min(STAGE_MAX_X, Math.max(-STAGE_MAX_X, position.x))),
    z: round(Math.min(STAGE_MAX_Z, Math.max(STAGE_MIN_Z, position.z))),
  };
}

/** A venue id as stored: short, lowercase, letters, digits and dashes. */
const VENUE_ID = /^[a-z0-9-]{1,40}$/;

/** Builds a layout, leaving out what is empty so an untouched stage stays `EMPTY_STAGE_LAYOUT`. */
function makeLayout(positions: Record<string, StagePosition>, venue?: string): StageLayoutJSON {
  const hasPositions = Object.keys(positions).length > 0;
  if (!hasPositions && !venue) return EMPTY_STAGE_LAYOUT;
  return venue ? { positions, venue } : { positions };
}

/**
 * Reads a stored stage layout, keeping only well-formed positions for parts that still exist.
 * Anything else (a deleted part, a hand-edited file) is dropped rather than trusted.
 */
export function sanitizeStageLayout(value: unknown, partIds: string[]): StageLayoutJSON {
  if (!value || typeof value !== 'object') return EMPTY_STAGE_LAYOUT;
  const { positions: raw, venue: rawVenue } = value as { positions?: unknown; venue?: unknown };
  const venue = typeof rawVenue === 'string' && VENUE_ID.test(rawVenue) ? rawVenue : undefined;

  const known = new Set(partIds);
  const positions: Record<string, StagePosition> = {};

  if (raw && typeof raw === 'object') {
    for (const [id, pos] of Object.entries(raw as Record<string, unknown>)) {
      const p = pos as { x?: unknown; z?: unknown } | null;
      if (!known.has(id) || !p || !finite(p.x) || !finite(p.z)) continue;
      positions[id] = clampStagePosition({ x: p.x, z: p.z });
    }
  }
  return makeLayout(positions, venue);
}

export function isDefaultStageLayout(layout: StageLayoutJSON | undefined): boolean {
  return !layout || (Object.keys(layout.positions ?? {}).length === 0 && !layout.venue);
}

/** The layout played in another hall (or, with `null`, the default one); seating is kept. */
export function withStageVenue(layout: StageLayoutJSON, venue: string | null): StageLayoutJSON {
  return makeLayout(layout.positions, venue && VENUE_ID.test(venue) ? venue : undefined);
}

/** The layout with one part moved (or, with `null`, put back to its automatic seat). */
export function withStagePosition(
  layout: StageLayoutJSON,
  partId: string,
  position: StagePosition | null,
): StageLayoutJSON {
  const positions = { ...layout.positions };
  if (position) positions[partId] = clampStagePosition(position);
  else delete positions[partId];
  return makeLayout(positions, layout.venue);
}
