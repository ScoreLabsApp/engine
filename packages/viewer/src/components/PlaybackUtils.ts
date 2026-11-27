import { MeasureTiming } from '../../audio/AudioPlayer';
import { measureTimeAt } from '../../audio/performance/timeline';
import { MeasureLayout } from '../../layouts';

/** What the playback cursor needs to know about one bar on the page. */
export interface CursorMeasure {
  x: number;
  width: number;
  top: number;
  bottom: number;
  /**
   * Where the cursor stands at each onset, sorted, ending with the bar's end. See
   * `MeasureLayout.onsetColumns` and `cursorMeasureOf`.
   */
  columns: { onset: number; x: number }[];
}

/** A black notehead is about 1.18 staff spaces wide (SMuFL, Bravura). */
const NOTEHEAD_WIDTH_SPACES = 1.18;
/**
 * Extra clearance (in staff spaces) before the notehead's left ink edge so the 2px
 * playback cursor line stands visibly at the left of the notehead at note onset
 * rather than overlapping the notehead's outline.
 */
const CURSOR_LEFT_CLEARANCE_SPACES = 0.22;

/**
 * The bar as the cursor walks it: each note column moved to where its noteheads begin, so the
 * cursor touches a note's left edge as it sounds. The bar's own end is not a note and stays.
 */
export function cursorMeasureOf(
  ml: MeasureLayout,
  top: number,
  bottom: number,
  staffSpace: number,
): CursorMeasure {
  const columns = ml.onsetColumns ?? [];
  const toLeftEdge = (NOTEHEAD_WIDTH_SPACES / 2 + CURSOR_LEFT_CLEARANCE_SPACES) * staffSpace;

  return {
    x: ml.x,
    width: ml.width,
    top,
    bottom,
    columns: columns.map((c, i) =>
      i === columns.length - 1 ? c : { onset: c.onset, x: c.x - toLeftEdge },
    ),
  };
}

/**
 * The timing playing at `time`: the last one that has started.
 *
 * `hint` is where the previous frame found it. Playback only moves forward a little between
 * frames, so starting there makes this a step or two rather than a scan of the score.
 */
export function timingIndexAt(timings: MeasureTiming[], time: number, hint = 0): number {
  if (timings.length === 0) return -1;
  let i = Math.min(Math.max(hint, 0), timings.length - 1);

  while (i < timings.length - 1 && time >= timings[i + 1].startTime) i++;
  while (i > 0 && time < timings[i].startTime) i--;
  return i;
}

/**
 * Where the playback cursor stands at `time` within the bar `timing` is playing.
 *
 * It is on a note's column at the moment that note sounds, and moves at an even speed from
 * one column to the next — so a bar of a minim and two crotchets is crossed slowly and then
 * quickly, however its spacing came out. The columns' moments come from the clock the notes
 * are played on (`measureTimeAt`), so swing and fermatas move the cursor as they move the
 * sound: a held note is crossed for as long as it is held.
 *
 * The clef and signatures at the start of a bar take no time, so the bar's first moment is
 * its first column, not its barline. From its last note the cursor heads for `next`'s first
 * column when `next` is the bar that follows on the same line, and for its own end otherwise.
 */
export function playbackCursorX(
  measure: CursorMeasure,
  timing: MeasureTiming,
  time: number,
  next?: CursorMeasure,
): number {
  const endTime = timing.startTime + Math.max(timing.duration, 0.001);
  const { columns } = measure;

  if (columns.length < 2) {
    const progress = (time - timing.startTime) / (endTime - timing.startTime);
    return measure.x + measure.width * Math.max(0, Math.min(1, progress));
  }

  const last = columns.length - 1;
  const continuesInto =
    next &&
    next.columns.length > 0 &&
    next.top === measure.top &&
    Math.abs(next.x - (measure.x + measure.width)) < 1;
  const endX = continuesInto ? next.columns[0].x : columns[last].x;

  const anchorTime = (i: number) =>
    i === last ? endTime : Math.min(measureTimeAt(timing, columns[i].onset), endTime);
  const anchorX = (i: number) => (i === last ? endX : columns[i].x);

  if (time <= timing.startTime) return anchorX(0);

  for (let i = 0; i < last; i++) {
    const t1 = anchorTime(i + 1);
    if (time >= t1 && i + 1 < last) continue;

    const t0 = anchorTime(i);
    const x0 = anchorX(i);
    const x1 = anchorX(i + 1);
    if (t1 - t0 <= 1e-6) return x1;
    return x0 + (x1 - x0) * Math.max(0, Math.min(1, (time - t0) / (t1 - t0)));
  }

  return anchorX(last);
}

/**
 * Where the Smart Page Turner follower cursor stands at `onsetQuarters` within `measure`.
 * Interpolates directly between `measure.columns` onset positions.
 */
export function followerCursorX(
  measure: CursorMeasure,
  onsetQuarters: number,
  next?: CursorMeasure,
): number {
  const { columns } = measure;

  if (columns.length === 0) {
    return measure.x + measure.width * Math.max(0, Math.min(1, onsetQuarters / 4));
  }
  if (columns.length < 2) {
    return (
      columns[0].x +
      Math.max(0, measure.x + measure.width - columns[0].x) *
        Math.max(0, Math.min(1, onsetQuarters / 4))
    );
  }

  const last = columns.length - 1;
  const continuesInto =
    next &&
    next.columns.length > 0 &&
    next.top === measure.top &&
    Math.abs(next.x - (measure.x + measure.width)) < 1;
  const endX = continuesInto ? next.columns[0].x : columns[last].x;
  const anchorX = (i: number) => (i === last ? endX : columns[i].x);

  if (onsetQuarters <= columns[0].onset) return anchorX(0);

  for (let i = 0; i < last; i++) {
    const q0 = columns[i].onset;
    const q1 = columns[i + 1].onset;
    if (onsetQuarters >= q1 && i + 1 < last) continue;

    const x0 = anchorX(i);
    const x1 = anchorX(i + 1);
    if (q1 - q0 <= 1e-6) return x1;
    return x0 + (x1 - x0) * Math.max(0, Math.min(1, (onsetQuarters - q0) / (q1 - q0)));
  }

  return anchorX(last);
}
