/**
 * Bowing for the string players on the 3D stage: one stroke per note, in time with the music.
 *
 * A bow position runs from -1 (the frog on the string) to +1 (the tip). A down-bow moves it
 * towards the tip, an up-bow back towards the frog; strokes alternate, and a note's stroke lasts
 * exactly as long as the note sounds, so the bow moves at the speed the music asks for. Tied
 * notes arrive here already merged into one sounding note (see `buildPerformance`), so they get
 * one stroke.
 */

export interface BowNote {
  startSec: number;
  durationSec: number;
}

export interface BowStroke {
  start: number;
  end: number;
  /** Bow position at the start and end of the stroke, -1 (frog) to +1 (tip). */
  from: number;
  to: number;
}

/** Notes starting this close together are one chord: one stroke across the strings. */
const CHORD_SEC = 0.02;
/** A rest this long lets the player retake the bow and start the next note down-bow. */
const RETAKE_SEC = 0.5;
/** Where a retaken bow starts: in the lower half, with room for a full down-bow. */
const RETAKE_FROM = -0.7;
/** Bow travel per second: the whole bow (2 units) in 2.5 s. */
const BOW_SPEED = 0.8;
/** Even a short note moves the bow visibly. */
const MIN_TRAVEL = 0.22;

/** Plans the strokes for one section's notes (any order; chords and overlaps are fine). */
export function planBowing(notes: readonly BowNote[]): BowStroke[] {
  const sorted = notes
    .filter((n) => n.durationSec > 0)
    .slice()
    .sort((a, b) => a.startSec - b.startSec);

  // Group chords: notes struck together are bowed together, for as long as the longest lasts.
  const groups: { start: number; end: number }[] = [];

  for (const n of sorted) {
    const last = groups[groups.length - 1];
    const end = n.startSec + n.durationSec;
    if (last && n.startSec - last.start < CHORD_SEC) last.end = Math.max(last.end, end);
    else groups.push({ start: n.startSec, end });
  }

  const strokes: BowStroke[] = [];
  let pos = RETAKE_FROM;
  let down = true;
  let prevEnd = -Infinity;

  groups.forEach((g, i) => {
    // A note still sounding when the next starts gives way to it: the bow changes then.
    const next = groups[i + 1];
    const end = Math.max(g.start + 0.01, next ? Math.min(g.end, next.start) : g.end);

    if (g.start - prevEnd >= RETAKE_SEC) {
      pos = RETAKE_FROM;
      down = true;
    }

    const travel = Math.max(MIN_TRAVEL, (end - g.start) * BOW_SPEED);
    const to = Math.max(-1, Math.min(1, pos + (down ? travel : -travel)));
    strokes.push({ start: g.start, end, from: pos, to });

    pos = to;
    down = !down;
    prevEnd = end;
  });

  return strokes;
}

/** The bow position at `time`, holding still between notes and gliding back after a retake. */
export function bowAt(strokes: readonly BowStroke[], time: number): number {
  if (strokes.length === 0) return 0;

  // The last stroke that has started.
  let lo = 0;
  let hi = strokes.length - 1;
  if (time < strokes[0].start) return strokes[0].from;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (strokes[mid].start <= time) lo = mid;
    else hi = mid - 1;
  }

  const s = strokes[lo];
  if (time <= s.end) return s.from + (s.to - s.from) * ((time - s.start) / (s.end - s.start));

  const next = strokes[lo + 1];
  if (!next || next.from === s.to) return s.to;
  // A retake: the bow comes back through the rest, eased, ready for the next down-bow.
  const p = (time - s.end) / (next.start - s.end);
  const eased = p * p * (3 - 2 * p);
  return s.to + (next.from - s.to) * eased;
}
