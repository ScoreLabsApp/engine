import { Measure, Note, NoteSet, Part, Score, Staff } from '../models';
import { BarlineStyle, MeasureMetadata } from '../models/types';

/**
 * Multi-bar rests as a way of *showing* empty bars, not a way of storing them (`RUL-M1`).
 *
 * *Behind Bars* treats a multi-bar rest as a presentation of consecutive silent bars: the
 * bars are still there, each one counted, and the rest is drawn once over the run with the
 * count above it. Where something happens in the run — a rehearsal mark, a change of key,
 * meter, clef or tempo, a double barline, a repeat — the rest is broken, because a player
 * counting bars needs to be told.
 *
 * Nothing in the model changes. The layout is handed a score whose first bar of each run
 * carries `multiMeasureRestCount`, which is what the existing multi-measure-rest drawing and
 * line breaking already understand; every bar keeps its own rests underneath.
 */

/** A run shorter than this is left as bars: a two-bar rest is no shorter to read than two. */
export const MIN_MULTI_REST_BARS = 2;

/** Whether a note set is silence and nothing else — a rest carrying no instruction. */
function isPlainRest(ns: NoteSet): boolean {
  return (
    ns.isRest &&
    ns.notes.every(
      (n: Note) =>
        !n.dynamic &&
        !n.staffText &&
        !n.chord &&
        !n.hairpin &&
        (n.articulations?.length ?? 0) === 0 &&
        !n.noteheadDisplay?.hidden,
    )
  );
}

/** A bar with nothing but plain rests in it, and no role that keeps it on the page. */
export function isSilentBar(measure: Measure | undefined): boolean {
  if (!measure) return false;
  if (measure.slashNotation || measure.unmetered) return false;
  if (measure.measureRepeatCount !== undefined || measure.multiMeasureRestCount !== undefined) {
    return false;
  }
  if (measure.staffText) return false;
  return measure.voices.every((voice) => voice.every(isPlainRest));
}

/** Something at the start of this bar the player must see: a run cannot carry into it. */
function startsSomething(meta: MeasureMetadata | undefined, measures: (Measure | undefined)[]) {
  if (meta) {
    if (meta.rehearsalMark || meta.tempo || meta.timeSignature || meta.systemText) return true;
    if (meta.systemBlock || meta.isPickup) return true;
    if ((meta.roadmapDirections?.length ?? 0) > 0) return true;
    if (meta.repeats.some((r) => r.type === 'start')) return true;
    if (meta.volta) return true;
  }
  return measures.some((m) => !!m && (!!m.clef || !!m.keySignature || !!m.timeSignature));
}

/** Something at the end of this bar that closes the run after it. */
function endsSomething(meta: MeasureMetadata | undefined, measures: (Measure | undefined)[]) {
  if (meta) {
    if (meta.systemBreak || meta.pageBreak || meta.barlineFermata) return true;
    if (meta.repeats.some((r) => r.type === 'end')) return true;
    if (meta.volta) return true;
  }
  return measures.some(
    (m) =>
      !!m &&
      (m.barlineStyle === BarlineStyle.Double ||
        m.barlineStyle === BarlineStyle.Final ||
        m.barlineStyle === BarlineStyle.Heavy),
  );
}

/**
 * The runs of bars a multi-bar rest stands for, over the staves shown, as `[start, count]`.
 *
 * A bar joins a run only when it is silent on every staff shown. Bars after the last written
 * note of the piece are not a rest — they are a score not yet finished — and are left alone,
 * which is also what keeps a new, empty score from collapsing to a single rest.
 */
export function multiRestRuns(
  staves: readonly Staff[],
  measureMetadata: readonly (MeasureMetadata | undefined)[],
  totalMeasures: number,
): Array<{ start: number; count: number }> {
  const runs: Array<{ start: number; count: number }> = [];
  if (staves.length === 0) return runs;

  const barsAt = (i: number) => staves.map((s) => s.measures[i]);
  const silent = (i: number) => barsAt(i).every(isSilentBar);

  let lastWritten = -1;

  for (let i = totalMeasures - 1; i >= 0; i--) {
    if (!silent(i)) {
      lastWritten = i;
      break;
    }
  }

  let start = -1;

  const close = (endExclusive: number) => {
    if (start !== -1 && endExclusive - start >= MIN_MULTI_REST_BARS) {
      runs.push({ start, count: endExclusive - start });
    }
    start = -1;
  };

  for (let i = 0; i <= lastWritten; i++) {
    const bars = barsAt(i);

    // A multi-bar rest or measure-repeat sign written into the score already stands for the
    // bars after it. A run starting under it was drawn under it too, so the bars it reached
    // past the written sign vanished from the page.
    const writtenSpan = Math.max(
      0,
      ...bars.map((m) => m?.multiMeasureRestCount ?? m?.measureRepeatCount ?? 0),
    );

    if (writtenSpan > 1) {
      close(i);
      i += writtenSpan - 1;
      continue;
    }

    if (!silent(i)) {
      close(i);
      continue;
    }

    if (start !== -1 && startsSomething(measureMetadata[i], bars)) close(i);
    if (start === -1) start = i;
    if (endsSomething(measureMetadata[i], bars)) close(i + 1);
  }
  close(lastWritten + 1);

  return runs;
}

/** Condensed first bars, by source bar and run length, so a relayout gets the same object. */
const condensedBars = new WeakMap<Measure, Map<number, Measure>>();

function condensedBar(measure: Measure, count: number): Measure {
  let byCount = condensedBars.get(measure);

  if (!byCount) {
    byCount = new Map();
    condensedBars.set(measure, byCount);
  }

  let bar = byCount.get(count);

  if (!bar) {
    bar = measure.withMultiMeasureRestCount(count);
    byCount.set(count, bar);
  }
  return bar;
}

const condensedScores = new WeakMap<Score, Map<string, Score>>();

/**
 * The score as laid out with empty bars condensed, for the parts shown. Returns the same
 * score where there is nothing to condense.
 */
export function condenseMultiMeasureRests(score: Score, visiblePartIndices?: number[]): Score {
  const key = visiblePartIndices ? visiblePartIndices.join(',') : '*';
  const cached = condensedScores.get(score)?.get(key);
  if (cached) return cached;

  const shown = score.parts
    .map((part, partIndex) => ({ part, partIndex }))
    .filter(({ partIndex }) => !visiblePartIndices || visiblePartIndices.includes(partIndex));
  const staves = shown.flatMap(({ part }) => part.staves);

  const runs = multiRestRuns(staves, score.measureMetadata, score.getMeasureCount());
  let result = score;

  if (runs.length > 0) {
    const parts = score.parts.map((part: Part, partIndex) => {
      if (visiblePartIndices && !visiblePartIndices.includes(partIndex)) return part;

      return part.withStaves(
        part.staves.map((staff: Staff) => {
          const measures = [...staff.measures];

          for (const { start, count } of runs) {
            if (measures[start]) measures[start] = condensedBar(measures[start], count);
          }
          return staff.withMeasures(measures);
        }),
      );
    });
    result = score.withParts(parts);
  }

  if (!condensedScores.has(score)) condensedScores.set(score, new Map());
  condensedScores.get(score)!.set(key, result);
  return result;
}
