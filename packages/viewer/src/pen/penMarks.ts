import { Articulation, Dynamic, HairpinType } from '@scorelabs/core';

import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';
import { calculateDurationValue, decomposeDuration } from '../../models/types';
import { NoteSelection } from '../hooks/types';
import { findNextNoteInStaff } from '../utils/scoreUtils';
import type { PenBar } from './penCommit';
import type { PenMark } from './recognize';

/** A note or rest a mark can go on: where it is across the page, and where it is in the score. */
export interface MarkTarget {
  x: number;
  loc: NoteSelection;
}

const ARTICULATION: Record<string, Articulation> = {
  staccato: Articulation.Staccato,
  accent: Articulation.Accent,
  tenuto: Articulation.Tenuto,
  marcato: Articulation.Marcato,
  fermata: Articulation.Fermata,
};

const DYNAMICS = new Set<string>(Object.values(Dynamic));

/** The usual "in the time of" for a tuplet written as a number: 3 in 2, 5, 6 and 7 in 4. */
export const tupletNormalOf = (actual: number): number =>
  ({ 2: 3, 3: 2, 4: 3, 5: 4, 6: 4, 7: 4 })[actual] ?? 2;

const voiceOf = (score: Score, loc: NoteSelection): NoteSet[] =>
  score.parts[loc.partIndex]?.staves[loc.staffIndex]?.measures[loc.measureIndex]?.getVoice(
    loc.voiceIndex || 0,
  ) ?? [];

const setAt = (score: Score, loc: NoteSelection) => voiceOf(score, loc)[loc.noteIndex];

const before = (a: NoteSelection, b: NoteSelection) =>
  a.measureIndex < b.measureIndex ||
  (a.measureIndex === b.measureIndex && a.noteIndex < b.noteIndex);

const sameLoc = (a: NoteSelection, b: NoteSelection | null) =>
  !!b && a.measureIndex === b.measureIndex && a.noteIndex === b.noteIndex;

function replace(score: Score, loc: NoteSelection, ns: NoteSet): Score {
  return score.replaceNote(
    loc.partIndex,
    loc.staffIndex,
    loc.measureIndex,
    loc.noteIndex,
    ns,
    loc.voiceIndex || 0,
  );
}

/** A slur number not used anywhere on the staff, so a new slur never closes an old one. */
function freeSlurNumber(score: Score, partIndex: number, staffIndex: number): number {
  const used = new Set<number>();

  for (const m of score.parts[partIndex]?.staves[staffIndex]?.measures ?? []) {
    for (const v of m.voices) {
      for (const ns of v) {
        for (const s of ns.slurs ?? []) if (s.number !== undefined) used.add(s.number);
      }
    }
  }

  let n = 1;
  while (used.has(n)) n++;
  return n;
}

/**
 * Joins an arc to the notes at its ends. Between neighbours of the same pitch it is a tie;
 * otherwise, between any two notes, a slur. Null when its ends are near no notes.
 */
export function joinArc(
  score: Score,
  bar: PenBar,
  arc: { x1: number; x2: number },
  targets: MarkTarget[],
): Score | null {
  const space = bar.frame.space;
  const pitched = targets.filter((t) => {
    const ns = setAt(score, t.loc);
    return ns && !ns.isRest;
  });
  const nearest = (x: number, lo: number, hi: number) =>
    pitched
      .filter((c) => c.x >= lo && c.x <= hi)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];

  const left = nearest(arc.x1, arc.x1 - 3 * space, arc.x1 + 0.8 * space);
  const right = nearest(arc.x2, arc.x2 - 0.8 * space, arc.x2 + 3 * space);
  if (!left || !right || !before(left.loc, right.loc)) return null;

  const a = setAt(score, left.loc)!;
  const b = setAt(score, right.loc)!;
  const onRight = new Set(b.notes.map((n) => n.pitch?.midiNumber));
  const neighbours = sameLoc(right.loc, findNextNoteInStaff(score, left.loc));

  if (neighbours && a.notes.some((n) => onRight.has(n.pitch?.midiNumber))) {
    return replace(
      score,
      left.loc,
      a.withNotes(a.notes.map((n) => (onRight.has(n.pitch?.midiNumber) ? n.withTie(true) : n))),
    );
  }

  const number = freeSlurNumber(score, bar.staff.partIndex, bar.staff.staffIndex);
  let next = replace(
    score,
    left.loc,
    a.withSlurs([...(a.slurs ?? []), { placement: 'start', number }]),
  );
  const b2 = setAt(next, right.loc)!;
  next = replace(
    next,
    right.loc,
    b2.withSlurs([...(b2.slurs ?? []), { placement: 'stop', number }]),
  );
  return next;
}

/**
 * Makes `count` items of a bar, from `start`, into a tuplet. They now take less time, so the
 * time they gave up is filled with rests after them and the bar keeps its length. Null when
 * that is not possible: too few items, some already in a tuplet, or a length no note can have.
 */
export function makeTuplet(
  score: Score,
  loc: NoteSelection,
  start: number,
  count: number,
  actual: number,
): Score | null {
  const voice = voiceOf(score, loc);
  const group = voice.slice(start, start + count);
  if (group.length < 2 || group.length !== count || group.some((ns) => ns.tuplet)) return null;
  const normal = tupletNormalOf(actual);
  const total = group.reduce(
    (sum, ns) => sum + calculateDurationValue(ns.duration, ns.dotCount),
    0,
  );
  const leftover = total - (total * normal) / actual;
  const fill = leftover > 0.001 ? decomposeDuration(leftover) : [];
  if (fill.reduce((s, p) => s + p.val, 0) < leftover - 0.001) return null;

  const marked = group.map((ns, k) =>
    ns.withTuplet({
      actual,
      normal,
      type: k === 0 ? 'start' : k === group.length - 1 ? 'stop' : 'middle',
    }),
  );
  const rests = fill.map((p) => new NoteSet([new Note(p.duration, undefined, true, p.dotCount)]));
  const next = [...voice];
  next.splice(start, count, ...marked, ...rests);
  const measure = score.parts[loc.partIndex].staves[loc.staffIndex].measures[loc.measureIndex];
  return score.replaceMeasure(
    loc.partIndex,
    loc.staffIndex,
    loc.measureIndex,
    measure.withVoice(loc.voiceIndex || 0, next),
  );
}

/**
 * Puts each mark on the note it was written by: dynamics and articulations on the nearest
 * note, a hairpin from the note at its start to the one at its end, a tuplet number over the
 * notes under it. Null when any mark is near no note: nothing is written, as with any ink that
 * cannot be read.
 */
export function placeMarks(
  score: Score,
  bar: PenBar,
  marks: PenMark[],
  targets: MarkTarget[],
): { score: Score; count: number } | null {
  const space = bar.frame.space;
  let current = score;
  let count = 0;

  const isRest = (t: MarkTarget) => setAt(current, t.loc)?.isRest ?? true;

  const nearestTo = (x: number, reach: number, allowRests = false) =>
    targets
      .filter((t) => Math.abs(t.x - x) <= reach && (allowRests || !isRest(t)))
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];

  // Tuplets change how many items a bar holds, so they go last.
  const ordered = [...marks].sort(
    (a, b) => (a.kind === 'tuplet' ? 1 : 0) - (b.kind === 'tuplet' ? 1 : 0),
  );

  for (const mark of ordered) {
    if (mark.kind === 'articulation') {
      const t = nearestTo(mark.x, 1.6 * space, mark.articulation === 'fermata');
      if (!t) return null;
      const art = ARTICULATION[mark.articulation];
      const ns = setAt(current, t.loc)!;
      current = replace(
        current,
        t.loc,
        ns.withNotes(
          ns.notes.map((n) =>
            n.withArticulations([...n.articulations.filter((a) => a !== art), art]),
          ),
        ),
      );
    } else if (mark.kind === 'dynamic') {
      if (!DYNAMICS.has(mark.value)) return null;
      // A dynamic is written under the note it starts on, about centred.
      const t = nearestTo((mark.x1 + mark.x2) / 2, Math.max(4 * space, mark.x2 - mark.x1));
      if (!t) return null;
      current = replace(current, t.loc, setAt(current, t.loc)!.withDynamic(mark.value as Dynamic));
    } else if (mark.kind === 'hairpin') {
      const type = mark.type === 'crescendo' ? HairpinType.Crescendo : HairpinType.Decrescendo;
      const first = nearestTo(mark.x1, 3 * space);
      if (!first) return null;
      let last = targets
        .filter(
          (t) => !isRest(t) && before(first.loc, t.loc) && Math.abs(t.x - mark.x2) <= 3 * space,
        )
        .sort((a, b) => Math.abs(a.x - mark.x2) - Math.abs(b.x - mark.x2))[0]?.loc;
      last = last ?? findNextNoteInStaff(current, first.loc) ?? undefined;
      if (!last) return null;
      current = replace(
        current,
        first.loc,
        setAt(current, first.loc)!.withHairpin({ type, placement: 'start' }),
      );
      current = replace(
        current,
        last,
        setAt(current, last)!.withHairpin({ type, placement: 'stop' }),
      );
    } else {
      // The items of this bar under the number, left to right.
      const inBar = targets
        .filter((t) => t.loc.measureIndex === bar.measure.measureIndex)
        .sort((a, b) => a.x - b.x);
      if (inBar.length === 0) return null;
      let start: number;
      let n: number;

      if (mark.bracket) {
        const under = inBar.filter((t) => t.x >= mark.x1 - space && t.x <= mark.x2 + space);
        if (under.length < 2) return null;
        start = Math.min(...under.map((t) => t.loc.noteIndex));
        n = under.length;
      } else {
        // A bare number sits over the middle of its group.
        const centre = (mark.x1 + mark.x2) / 2;
        const mid = inBar.reduce((a, b) =>
          Math.abs(b.x - centre) < Math.abs(a.x - centre) ? b : a,
        );
        const i = inBar.indexOf(mid);
        const from = Math.max(
          0,
          Math.min(i - Math.floor((mark.actual - 1) / 2), inBar.length - mark.actual),
        );
        const group = inBar.slice(from, from + mark.actual);
        if (group.length < mark.actual) return null;
        start = group[0].loc.noteIndex;
        n = group.length;
      }

      const made = makeTuplet(current, inBar[0].loc, start, n, mark.actual);
      if (!made) return null;
      current = made;
    }
    count++;
  }
  return { score: current, count };
}
