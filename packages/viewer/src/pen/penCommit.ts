import { Accidental, keySignatureAlters } from '@scorelabs/core';

import type { MeasureLayout } from '../../layouts/MeasureLayout';
import type { ScoreLayout } from '../../layouts/ScoreLayout';
import type { StaffLayout } from '../../layouts/StaffLayout';
import { NoteSet } from '../../models/NoteSet';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Duration, calculateDurationValue, decomposeDuration } from '../../models/types';
import { NoteSelection } from '../hooks/types';
import { getEffectiveClefAt } from '../utils/measureClipboard';
import { enterNote } from '../utils/noteEntry';
import { type MarkTarget, joinArc, placeMarks, tupletNormalOf } from './penMarks';
import type {
  AccidentalSign,
  PenBox,
  PenContext,
  PenMark,
  PenNote,
  PenSymbol,
  PenTie,
  StaffFrame,
} from './recognize';

const EPSILON = 0.001;

/** The bar a pen stroke landed in. */
export interface PenBar {
  staff: StaffLayout;
  measure: MeasureLayout;
  frame: StaffFrame;
}

/**
 * The bar under a point on a page: the staff whose middle line is nearest, within six spaces
 * — far enough for ledger-line notes, near enough not to reach the next staff's.
 */
export function locateBar(
  layout: ScoreLayout,
  pageIndex: number,
  x: number,
  y: number,
): PenBar | null {
  const page = layout.pages[pageIndex];
  if (!page) return null;

  let best: PenBar | null = null;
  let bestDist = Infinity;

  for (const system of page.systemLayouts) {
    for (const staff of system.staffLayouts) {
      const space = staff.staffLineSpacing;
      const d = Math.abs(y - staff.y);
      if (d > space * 6 || d >= bestDist) continue;
      const measure = staff.measureLayouts.find((m) => x >= m.x && x <= m.x + m.width);
      if (!measure) continue;
      best = { staff, measure, frame: { middleY: staff.y, space } };
      bestDist = d;
    }
  }
  return best;
}

/**
 * The bar a whole group of strokes was written in. Finger writing is large and a stem is
 * often started far above the staff, so the staff is the one nearest any part of the ink, and
 * the bar is the one under its middle.
 */
export function locateGroupBar(
  layout: ScoreLayout,
  pageIndex: number,
  strokes: { x: number; y: number }[][],
): PenBar | null {
  const page = layout.pages[pageIndex];
  const pts = strokes.flat();
  if (!page || pts.length === 0) return null;

  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const midX = (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2;

  let best: PenBar | null = null;
  let bestDist = Infinity;

  for (const system of page.systemLayouts) {
    for (const staff of system.staffLayouts) {
      const space = staff.staffLineSpacing;
      // Distance from the staff's lines to the nearest ink: zero when the ink crosses them.
      const d = Math.max(0, minY - (staff.y + 2 * space), staff.y - 2 * space - maxY);
      if (d > space * 6 || d >= bestDist) continue;
      let measure = staff.measureLayouts.find((m) => midX >= m.x && midX <= m.x + m.width);

      // Cross-bar arcs/hairpins or marks starting slightly before the opening bar's first note
      // may put `midX` in a small barline/clef gap — snap to the nearest measure on this staff.
      if (!measure && staff.measureLayouts.length > 0) {
        const firstM = staff.measureLayouts[0];
        const lastM = staff.measureLayouts[staff.measureLayouts.length - 1];
        const minX = Math.min(...pts.map((p) => p.x));
        const maxX = Math.max(...pts.map((p) => p.x));

        if (maxX >= firstM.x - space * 3 && minX <= lastM.x + lastM.width + space * 3) {
          measure = staff.measureLayouts.reduce((a, b) =>
            Math.abs(a.x + a.width / 2 - midX) <= Math.abs(b.x + b.width / 2 - midX) ? a : b,
          );
        }
      }
      if (!measure) continue;
      best = { staff, measure, frame: { middleY: staff.y, space } };
      bestDist = d;
    }
  }
  return best;
}

/**
 * What the recogniser needs to know of the page: where the heads (and rests) of this staff
 * are, so a dot or a dash written over one of them is read as its articulation.
 */
export function penContext(bar: PenBar, voiceIndex: number): PenContext {
  const heads = bar.staff.measureLayouts.flatMap((m) =>
    m.noteLayouts
      .filter(
        (nl) =>
          (nl.voiceIndex || 0) === voiceIndex &&
          (nl.staffIndex === undefined || nl.staffIndex === bar.staff.staffIndex),
      )
      .map((nl) => ({ x: nl.x, y: nl.y })),
  );
  return { heads };
}

/**
 * Whether a point is where a staccato dot goes: straight above or below a head on the page,
 * clear of it — not on it, where a tap selects the note.
 */
export function onStaccatoSpot(bar: PenBar, voiceIndex: number, x: number, y: number): boolean {
  const space = bar.frame.space;
  return penContext(bar, voiceIndex).heads!.some((h) => {
    const dy = Math.abs(h.y - y);
    return Math.abs(h.x - x) <= space * 0.5 && dy >= space * 1 && dy <= space * 2.5;
  });
}

const FLAGGED: Duration[] = [
  Duration.Quarter,
  Duration.Eighth,
  Duration.Sixteenth,
  Duration.ThirtySecond,
  Duration.SixtyFourth,
];

const REST_DURATION: Record<string, Duration> = {
  whole: Duration.Whole,
  half: Duration.Half,
  quarter: Duration.Quarter,
  eighth: Duration.Eighth,
};

/**
 * How long a written symbol lasts. A hollow head is a whole note, or a half with a stem; a
 * filled head is a quarter, shortened by each flag. A filled head with its stem left out is
 * still a quarter — the stem is the part people skip when writing fast.
 */
export function symbolDuration(s: PenSymbol): { duration: Duration; dots: number } {
  const dots = Math.min(s.dots, 2);
  if (s.kind === 'rest') return { duration: REST_DURATION[s.value], dots };
  if (!s.filled) return { duration: s.stem ? Duration.Half : Duration.Whole, dots };
  return { duration: FLAGGED[Math.min(s.flags, FLAGGED.length - 1)], dots };
}

export type PenCommitResult =
  | {
      ok: true;
      score: Score;
      /** Null when only ties were drawn: the cursor stays where it was. */
      cursor: NoteSelection | null;
      notes: number;
      rests: number;
      chords: number;
      ties: number;
      /** Hairpins, dynamics, tuplets and articulations put on notes. */
      marks: number;
      /** Symbols left out because they ran past the barline. */
      dropped: number;
      /** Pitches of the last newly written note/chord, for immediate audio preview. */
      previewPitches: Pitch[];
      /** Part and measure index that were written to. */
      partIndex: number;
      measureIndex: number;
    }
  | { ok: false; reason: 'overflow' | 'no-target' | 'tie-no-notes' };

const SIGN_ALTER: Record<AccidentalSign, number> = { sharp: 1, flat: -1, natural: 0 };
const SIGN_ACCIDENTAL: Record<AccidentalSign, Accidental> = {
  sharp: Accidental.Sharp,
  flat: Accidental.Flat,
  natural: Accidental.Natural,
};

const pitchKey = (p: Pitch) => `${p.step}:${p.octave}`;

/**
 * The pitches a written note stands for: the key's, unless an accidental was written before
 * the head — or earlier in the bar on the same line or space, which holds to the barline.
 */
export function penNotePitches(
  note: PenNote,
  clef: ReturnType<typeof getEffectiveClefAt>,
  keyAlters: Map<number, number>,
  carried: Map<string, number> = new Map(),
): { pitch: Pitch; accidental?: Accidental }[] {
  return note.positions.map((pos) => {
    const natural = Pitch.fromStaffPosition(clef, pos);
    const sign = note.accidentals?.find((a) => a.position === pos)?.sign;

    if (sign) {
      carried.set(pitchKey(natural), SIGN_ALTER[sign]);
      return { pitch: natural.withAlter(SIGN_ALTER[sign]), accidental: SIGN_ACCIDENTAL[sign] };
    }

    const alter = carried.get(pitchKey(natural)) ?? keyAlters.get(natural.step) ?? 0;
    return { pitch: natural.withAlter(alter) };
  });
}

/** Accidentals written earlier in the bar, before `noteIndex`, that still hold. */
function carriedBefore(score: Score, sel: NoteSelection): Map<string, number> {
  const carried = new Map<string, number>();
  const voice = voiceAt(score, sel);

  for (let i = 0; i < sel.noteIndex && i < voice.length; i++) {
    for (const n of voice[i].notes) {
      if (n.accidental && n.pitch) carried.set(pitchKey(n.pitch), n.pitch.alter);
    }
  }
  return carried;
}

function voiceAt(score: Score, sel: NoteSelection): NoteSet[] {
  return (
    score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex]?.getVoice(
      sel.voiceIndex || 0,
    ) || []
  );
}

/**
 * The item in the voice the first symbol is written over.
 *
 * Ink on a note's head corrects that note: it is overwritten, the same overwrite typing does —
 * two eighths written on a quarter replace it. Ink anywhere else goes into the silence it was
 * written in, so new notes land in the rests of a bar instead of replacing the note just
 * written next to them: the rest the ink is over, or the one straight after the note the ink
 * follows. Otherwise the nearest item is taken.
 */
export function startSlot(
  score: Score,
  bar: PenBar,
  voiceIndex: number,
  headX: number,
): { noteIndex: number } | null {
  const space = bar.frame.space;
  const voice = voiceAt(score, {
    partIndex: bar.staff.partIndex,
    staffIndex: bar.staff.staffIndex,
    measureIndex: bar.measure.measureIndex,
    noteIndex: 0,
    voiceIndex,
  });
  const byIndex = new Map<number, { noteIndex: number; x: number; rest: boolean }>();

  for (const nl of bar.measure.noteLayouts) {
    if ((nl.voiceIndex || 0) !== voiceIndex) continue;
    if (nl.staffIndex !== undefined && nl.staffIndex !== bar.staff.staffIndex) continue;
    if (byIndex.has(nl.noteIndex) || !voice[nl.noteIndex]) continue;
    byIndex.set(nl.noteIndex, {
      noteIndex: nl.noteIndex,
      x: nl.x,
      rest: voice[nl.noteIndex].isRest,
    });
  }

  const items = [...byIndex.values()].sort((a, b) => a.x - b.x || a.noteIndex - b.noteIndex);
  if (items.length === 0) return null;

  const nearest = items.reduce((best, it) =>
    Math.abs(it.x - headX) < Math.abs(best.x - headX) ? it : best,
  );

  if (!nearest.rest && Math.abs(nearest.x - headX) <= space * 1.5) {
    return { noteIndex: nearest.noteIndex };
  }

  // The last item that starts at or before the ink (a head is about a space wide).
  let left = -1;
  items.forEach((it, i) => {
    if (it.x <= headX + space) left = i;
  });
  if (left >= 0 && items[left].rest) return { noteIndex: items[left].noteIndex };
  if (left >= 0 && items[left + 1]?.rest) return { noteIndex: items[left + 1].noteIndex };
  return { noteIndex: nearest.noteIndex };
}

/**
 * Whether a point is close enough to a staff for ink started there to be writing. Strokes
 * begun far from every staff — in the margins, the title, the empty page under the last
 * system — are not drawn at all. `reach` is in staff spaces beyond the outer lines; a stem is
 * often started well above its staff, and finger writing is far larger than a pen's.
 */
export function nearStaff(
  layout: ScoreLayout,
  pageIndex: number,
  x: number,
  y: number,
  reach: number,
): boolean {
  const page = layout.pages[pageIndex];
  if (!page) return false;

  for (const system of page.systemLayouts) {
    for (const staff of system.staffLayouts) {
      const space = staff.staffLineSpacing;
      const dy = Math.max(0, staff.y - 2 * space - y, y - (staff.y + 2 * space));
      if (dy > reach * space) continue;
      const bars = staff.measureLayouts;
      if (bars.length === 0) continue;
      const first = bars[0];
      const last = bars[bars.length - 1];
      if (x >= first.x - 2 * space && x <= last.x + last.width + 2 * space) return true;
    }
  }
  return false;
}

/** Symbols written as one: a single note or rest, or the notes under a tuplet number. */
interface Unit {
  symbols: PenSymbol[];
  tuplet?: { actual: number; normal: number };
}

/**
 * Groups the notes just written under a tuplet number into one unit. A bracket sets which
 * notes; a bare number takes as many notes as it says, around the one under it. Tuplet numbers
 * that group none of the new notes are returned to go on notes already on the page.
 */
function tupletUnits(
  symbols: PenSymbol[],
  marks: PenMark[],
  space: number,
): { units: Unit[]; rest: PenMark[] } {
  const owner = new Array<number>(symbols.length).fill(-1);
  const rest: PenMark[] = [];

  marks.forEach((m, mi) => {
    if (m.kind !== 'tuplet') {
      rest.push(m);
      return;
    }

    let members: number[] = [];

    if (m.bracket) {
      members = symbols
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => s.headX >= m.x1 - space && s.headX <= m.x2 + space)
        .map(({ i }) => i);
    } else if (symbols.length >= m.actual) {
      const centre = (m.x1 + m.x2) / 2;
      let mid = 0;
      symbols.forEach((s, i) => {
        if (Math.abs(s.headX - centre) < Math.abs(symbols[mid].headX - centre)) mid = i;
      });
      // Only when the number is over the new notes, not off beside them.
      if (Math.abs(symbols[mid].headX - centre) <= 3 * space) {
        const from = Math.max(
          0,
          Math.min(mid - Math.floor((m.actual - 1) / 2), symbols.length - m.actual),
        );
        members = Array.from({ length: m.actual }, (_, k) => from + k);
      }
    }
    if (members.length < 2 || members.some((i) => owner[i] !== -1)) {
      rest.push(m);
      return;
    }
    members.forEach((i) => (owner[i] = mi));
  });

  const units: Unit[] = [];

  symbols.forEach((s, i) => {
    const prev = units[units.length - 1];
    const mark = owner[i] >= 0 ? marks[owner[i]] : null;

    if (mark && mark.kind === 'tuplet' && i > 0 && owner[i - 1] === owner[i] && prev) {
      prev.symbols.push(s);
      return;
    }
    units.push(
      mark && mark.kind === 'tuplet'
        ? { symbols: [s], tuplet: { actual: mark.actual, normal: tupletNormalOf(mark.actual) } }
        : { symbols: [s] },
    );
  });
  return { units, rest };
}

const unitValue = (u: Unit) => {
  const sum = u.symbols.reduce((total, s) => {
    const { duration, dots } = symbolDuration(s);
    return total + calculateDurationValue(duration, dots);
  }, 0);
  return u.tuplet ? (sum * u.tuplet.normal) / u.tuplet.actual : sum;
};

/**
 * Writes what the pen wrote into one bar, left to right, through `enterNote` — so it lands
 * exactly as typed notes do: shorter notes leave the rest of a silence behind, and the cursor
 * moves on after the last one. Arcs are joined afterwards, as ties or slurs, and marks put on
 * their notes — notes just written or notes already on the staff.
 *
 * Unlike typing, nothing is tied over the barline: ink written in a bar is meant to be in that
 * bar. What fits is written and the rest left out; only when not even the first symbol fits is
 * nothing written, and the caller says so.
 */
export function commitPenSymbols(
  score: Score,
  bar: PenBar,
  voiceIndex: number,
  symbols: PenSymbol[],
  ties: PenTie[] = [],
  marks: PenMark[] = [],
): PenCommitResult {
  const partIndex = bar.staff.partIndex;
  const staffIndex = bar.staff.staffIndex;
  const measureIndex = bar.measure.measureIndex;
  const measure = score.parts[partIndex]?.staves[staffIndex]?.measures[measureIndex];

  if (!measure || (symbols.length === 0 && ties.length === 0 && marks.length === 0)) {
    return { ok: false, reason: 'no-target' };
  }

  let current = score;
  let cursor: NoteSelection | null = null;
  let notes = 0;
  let rests = 0;
  let chords = 0;
  let dropped = 0;
  let previewPitches: Pitch[] = [];
  const written: MarkTarget[] = [];
  let firstWritten: number | null = null;
  const { units: allUnits, rest: otherMarks } = tupletUnits(symbols, marks, bar.frame.space);

  if (symbols.length > 0) {
    const slot = startSlot(score, bar, voiceIndex, symbols[0].headX);
    if (!slot) return { ok: false, reason: 'no-target' };
    firstWritten = slot.noteIndex;

    const ts = score.getTimeSignatureAt(measureIndex);
    const barLength = (ts.beats * 4) / ts.beatType;
    let onset = measure.getNoteOffset(voiceIndex, slot.noteIndex);

    // Spatial beat placement in an empty bar: if the user writes past beat 1 of a silent bar
    // and the written symbols still fit after leading rests, automatically pad with rests up
    // to that beat (like StaffPad). Writing a whole note anywhere in the bar still lands on beat 1.
    const existingVoice = measure.getVoice(voiceIndex) || [];
    const isEmptyBar =
      slot.noteIndex === 0 &&
      existingVoice.length === 1 &&
      existingVoice[0].isRest &&
      Math.abs(existingVoice[0].getDurationValue() - barLength) < EPSILON;

    let leadingRestDuration = 0;

    if (isEmptyBar && ts.beats > 1 && bar.measure.width > 0) {
      const bodyLeft = bar.measure.x + bar.frame.space;
      const bodyWidth = Math.max(1, bar.measure.x + bar.measure.width - bodyLeft);
      const frac = (symbols[0].headX - bodyLeft) / bodyWidth;
      const beatIndex = Math.max(0, Math.min(ts.beats - 1, Math.floor(frac * ts.beats)));
      const beatUnit = 4 / ts.beatType;
      const candidateLead = beatIndex * beatUnit;
      const totalNewDuration = allUnits.reduce((sum, u) => sum + unitValue(u), 0);

      if (beatIndex >= 1 && candidateLead + totalNewDuration <= barLength + EPSILON) {
        leadingRestDuration = candidateLead;
        onset += leadingRestDuration;
      }
    }

    // What fits before the barline is written; whatever would run past it is left out.
    let used = onset;
    let fitting = 0;

    for (const u of allUnits) {
      used += unitValue(u);
      if (used > barLength + EPSILON) break;
      fitting++;
    }
    if (fitting === 0) return { ok: false, reason: 'overflow' };
    const units = allUnits.slice(0, fitting);
    dropped = symbols.length - units.reduce((n, u) => n + u.symbols.length, 0);

    const clef = getEffectiveClefAt(score, partIndex, staffIndex, measureIndex);
    const keyAlters = keySignatureAlters(score.getKeySignatureAt(measureIndex));

    let sel: NoteSelection = {
      partIndex,
      staffIndex,
      measureIndex,
      noteIndex: slot.noteIndex,
      voiceIndex,
    };

    if (leadingRestDuration > EPSILON) {
      const baseRest = existingVoice[0].withRest(true);
      const leading = decomposeDuration(leadingRestDuration).map((p) =>
        baseRest.withDuration(p.duration, p.dotCount),
      );
      const trailing = decomposeDuration(barLength - leadingRestDuration).map((p) =>
        baseRest.withDuration(p.duration, p.dotCount),
      );
      current = current.replaceMeasure(
        partIndex,
        staffIndex,
        measureIndex,
        measure.withVoice(voiceIndex, [...leading, ...trailing]),
      );
      sel = { ...sel, noteIndex: leading.length };
      firstWritten = sel.noteIndex;
    }

    const carried = carriedBefore(score, sel);

    /** The note or rest a symbol makes, built on the item it is written over. */
    const make = (s: PenSymbol, target: NoteSet): NoteSet => {
      if (s.kind === 'rest') {
        rests++;
        return target.withRest(true);
      }

      // A head on the F line in G major is F sharp: the pen writes notes as the key has them,
      // like a typed letter does — unless a sign says otherwise.
      const pitches = penNotePitches(s, clef, keyAlters, carried);
      previewPitches = pitches.map((p) => p.pitch);
      const base = target.withRest(false).withPitch(pitches[0].pitch);
      const first = base.notes[0];
      const made = pitches.map(({ pitch, accidental }) => {
        const n = first.withPitch(pitch);
        return accidental ? n.applyAccidental(accidental) : n;
      });
      if (pitches.length > 1) chords++;
      else notes++;
      return pitches.length > 1 || pitches[0].accidental ? base.withNotes(made) : base;
    };

    for (const u of units) {
      const target = voiceAt(current, sel)[sel.noteIndex];
      if (!target) return { ok: false, reason: 'no-target' };
      const sets = u.symbols.map((s) => make(s, target));
      const length = u.tuplet ? decomposeDuration(unitValue(u)) : [];

      if (!u.tuplet || length.length !== 1) {
        // One at a time — and a tuplet whose total no single note can stand for is written
        // as plain notes rather than not at all.
        u.symbols.forEach((s, k) => {
          const { duration, dots } = symbolDuration(s);
          written.push({ x: s.headX, loc: sel });
          const result = enterNote(current, sel, sets[k], duration, dots, {
            tieOverBarline: false,
          });
          current = result.score;
          sel = result.cursor;
        });
        continue;
      }

      // A tuplet goes in as one note of its whole length, so it overwrites and leaves silence
      // exactly as a typed note would; that note is then split into the tuplet's own.
      const [whole] = length;
      const result = enterNote(current, sel, sets[0], whole.duration, whole.dotCount, {
        tieOverBarline: false,
      });
      const at = result.entered;
      const voice = [...voiceAt(result.score, at)];
      const n = u.symbols.length;
      voice.splice(
        at.noteIndex,
        1,
        ...u.symbols.map((s, k) => {
          const { duration, dots } = symbolDuration(s);
          return sets[k].withDuration(duration, dots).withTuplet({
            ...u.tuplet!,
            type: k === 0 ? 'start' : k === n - 1 ? 'stop' : 'middle',
          });
        }),
      );
      const m = result.score.parts[partIndex].staves[staffIndex].measures[at.measureIndex];
      current = result.score.replaceMeasure(
        partIndex,
        staffIndex,
        at.measureIndex,
        m.withVoice(voiceIndex, voice),
      );
      u.symbols.forEach((s, k) =>
        written.push({ x: s.headX, loc: { ...at, noteIndex: at.noteIndex + k } }),
      );
      sel =
        result.cursor.measureIndex === at.measureIndex
          ? { ...result.cursor, noteIndex: result.cursor.noteIndex + n - 1 }
          : result.cursor;
    }
    cursor = sel;
  }

  const targets = markTargets(bar, voiceIndex, written, firstWritten);
  let tiedCount = 0;

  for (const tie of ties) {
    const joined = joinArc(current, bar, tie, targets);
    if (!joined) return { ok: false, reason: 'tie-no-notes' };
    current = joined;
    tiedCount++;
  }

  const placed = placeMarks(current, bar, otherMarks, targets);
  if (!placed) return { ok: false, reason: 'no-target' };

  return {
    ok: true,
    score: placed.score,
    cursor,
    notes,
    rests,
    chords,
    ties: tiedCount,
    marks: placed.count + (marks.length - otherMarks.length),
    dropped,
    previewPitches,
    partIndex,
    measureIndex,
  };
}

/**
 * The notes and rests marks can go on: the ones just written, where the pen put them, and the
 * others on the staff, where the page shows them.
 */
function markTargets(
  bar: PenBar,
  voiceIndex: number,
  written: MarkTarget[],
  firstWritten: number | null,
): MarkTarget[] {
  const { partIndex, staffIndex } = bar.staff;
  const targets: MarkTarget[] = [...written];

  for (const m of bar.staff.measureLayouts) {
    const seen = new Set<number>();

    for (const nl of m.noteLayouts) {
      if ((nl.voiceIndex || 0) !== voiceIndex) continue;
      if (nl.staffIndex !== undefined && nl.staffIndex !== staffIndex) continue;
      // What was just written replaced the notes from its slot on; the page still shows them.
      if (m.measureIndex === bar.measure.measureIndex && firstWritten !== null) {
        if (nl.noteIndex >= firstWritten) continue;
      }
      if (seen.has(nl.noteIndex)) continue;
      seen.add(nl.noteIndex);
      targets.push({
        x: nl.x,
        loc: {
          partIndex,
          staffIndex,
          measureIndex: m.measureIndex,
          noteIndex: nl.noteIndex,
          voiceIndex,
        },
      });
    }
  }
  return targets;
}

/**
 * Silences every note in `bar` whose head lies under a scratch-out. Returns null when the
 * scratch covered no note, so the caller can tell the person nothing was there.
 */
export function scratchOut(
  score: Score,
  bar: PenBar,
  voiceIndex: number,
  box: PenBox,
): { score: Score; count: number } | null {
  const pad = bar.frame.space * 0.4;
  const partIndex = bar.staff.partIndex;
  const staffIndex = bar.staff.staffIndex;
  let current = score;
  let count = 0;

  // Scan every measure on this system's staff so a scratch-out or stylus eraser stroke crossing
  // a barline silences notes on both sides cleanly.
  for (const ml of bar.staff.measureLayouts) {
    const hit = new Set<number>();

    for (const nl of ml.noteLayouts) {
      if ((nl.voiceIndex || 0) !== voiceIndex) continue;
      if (nl.staffIndex !== undefined && nl.staffIndex !== staffIndex) continue;
      if (
        nl.x >= box.minX - pad &&
        nl.x <= box.maxX + pad &&
        nl.y >= box.minY - pad &&
        nl.y <= box.maxY + pad
      ) {
        hit.add(nl.noteIndex);
      }
    }

    for (const noteIndex of hit) {
      const ns = voiceAt(current, {
        partIndex,
        staffIndex,
        measureIndex: ml.measureIndex,
        noteIndex,
        voiceIndex,
      })[noteIndex];
      if (!ns || ns.isRest) continue;
      current = current.replaceNote(
        partIndex,
        staffIndex,
        ml.measureIndex,
        noteIndex,
        ns.withRest(true),
        voiceIndex,
      );
      count++;
    }

    // If every note in this measure's voice is now a rest, collapse it back to a clean whole-bar
    // rest so empty-measure rest hiding immediately clears the bar for fresh handwriting.
    if (hit.size > 0) {
      const m = current.parts[partIndex]?.staves[staffIndex]?.measures[ml.measureIndex];
      const updatedVoice = m?.getVoice(voiceIndex) ?? [];

      if (m && updatedVoice.length > 1 && updatedVoice.every((ns) => ns.isRest)) {
        const ts = current.getTimeSignatureAt(ml.measureIndex);
        const barLength = (ts.beats * 4) / ts.beatType;
        const baseRest = updatedVoice[0].withRest(true);
        const collapsed = decomposeDuration(barLength).map((piece) =>
          baseRest.withDuration(piece.duration, piece.dotCount),
        );

        if (collapsed.length > 0) {
          current = current.replaceMeasure(
            partIndex,
            staffIndex,
            ml.measureIndex,
            m.withVoice(voiceIndex, collapsed),
          );
        }
      }
    }
  }
  return count ? { score: current, count } : null;
}
