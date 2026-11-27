/**
 * The fourth axis of the library audit: marks drawn in the wrong *shape*, or joined to the wrong
 * note — faults nothing collides with, so the ink collision check cannot see them.
 *
 * Every serious slur fault of the `PAG-*` pass was found by eye: a steep slur drawn as a hairline
 * (Für Elise), a slur between the hands drawn as two stray halves off the system and a
 * tie run flat across a bar to the next note of its pitch (the Moonlight Sonata, the trio
 * sonata), a `cresc.` line lying on a staff line, trumpets imported as a double bass. Each shape
 * is a rule here, read off what the renderer says it drew (`markingBoxes`: the kind of mark, the
 * note it belongs to, the path it ran through), off the layout, and — for the lines — off the ink.
 *
 * Findings are candidates, like the rest of the audit: crop the page before believing one.
 */
import type { NoteLayout } from '../layouts/NoteLayout';
import type { PageLayout } from '../layouts/ScoreLayout';
import type { StaffLayout } from '../layouts/StaffLayout';
import { InstrumentFamily, InstrumentPreset, Score, guessInstrumentByName } from '../models';
import type { MarkingBox } from '../rendering/Markings';
import type { InkRecord } from './inkProbe';

export interface ShapeFault {
  rule: string;
  detail: string;
  /** How far out, in staff spaces — or, for a rule with no distance, 1. */
  off: number;
  x: number;
  y: number;
  page: number;
}

/** An engraved slur is about 0.22 spaces thick at its apex; under this it reads as a line. */
const MIN_CURVE_THICKNESS = 0.17;
/** Shorter than this, a curve is too small to judge its shape. */
const MIN_JUDGED_CHORD = 2;

interface Placed {
  note: NoteLayout;
  staff: StaffLayout;
  systemIndex: number;
}

type Slur = { placement?: string; number?: number; direction?: 'up' | 'down' };

function slursOf(note: NoteLayout): Slur[] {
  const ns = note.noteSet as unknown as { slurs?: Slur[]; slur?: Slur };
  if (Array.isArray(ns.slurs) && ns.slurs.length > 0) return ns.slurs;
  return ns.slur ? [ns.slur] : [];
}

/** Where every note on the page stands, found by the anchor a marking box carries. */
function indexPage(page: PageLayout): { byAnchor: Map<string, Placed>; all: Placed[] } {
  const byAnchor = new Map<string, Placed>();
  const all: Placed[] = [];

  page.systemLayouts.forEach((system, systemIndex) => {
    for (const staff of system.staffLayouts) {
      for (const ml of staff.measureLayouts) {
        for (const note of ml.noteLayouts) {
          const placed = { note, staff, systemIndex };
          all.push(placed);
          const staffIndex = note.staffIndex ?? staff.staffIndex;
          byAnchor.set(
            anchorKey(
              staff.partIndex,
              staffIndex,
              ml.measureIndex,
              note.voiceIndex,
              note.noteIndex,
            ),
            placed,
          );
        }
      }
    }
  });

  return { byAnchor, all };
}

function anchorKey(p: number, s: number, m: number, v: number, n: number): string {
  return `${p}:${s}:${m}:${v}:${n}`;
}

/**
 * `curve-hairline`: a slur or tie thinner across its own line than an engraved curve is.
 *
 * The Für Elise's octave slurs looked straight, but their bend barely differed from a correct
 * one: what changed was the weight. The curve was thickened vertically, so on a steep chord the
 * stroke thinned to a hairline across its own direction and read as a ruled line. Measured on
 * the ink, where both edges are: from the middle of the outer edge to the inner one.
 */
function checkHairlineCurves(ink: InkRecord[], ls: number, page: number): ShapeFault[] {
  const faults: ShapeFault[] = [];

  for (const r of ink) {
    // `drawCurve`'s outline: a start, eight samples of the outer edge, the tip, eight of the
    // inner edge back — nineteen points.
    if (r.cat !== 'curve' || r.op !== 'fill' || !r.pts || r.pts.length !== 38) continue;

    const pt = (k: number) => ({ x: r.pts![2 * k], y: r.pts![2 * k + 1] });
    const a = pt(0);
    const z = pt(8);
    if (Math.hypot(z.x - a.x, z.y - a.y) < MIN_JUDGED_CHORD * ls) continue;

    const apex = pt(4);
    let thickness = Infinity;

    for (let k = 9; k < 18; k++) {
      thickness = Math.min(thickness, distanceToSegment(apex, pt(k), pt(k + 1)));
    }
    if (thickness >= MIN_CURVE_THICKNESS * ls) continue;

    faults.push({
      rule: 'curve-hairline',
      detail: `${(thickness / ls).toFixed(2)} spaces thick at its apex, against about 0.22`,
      off: MIN_CURVE_THICKNESS - thickness / ls,
      x: Math.round(apex.x),
      y: Math.round(apex.y),
      page,
    });
  }
  return faults;
}

function distanceToSegment(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * `curve-doubles-back`: a slur or tie whose path reaches past its own ends horizontally — a
 * parenthesis rather than an arc. A near-vertical slur in Liszt's tenth study bulged sideways past
 * its start once steep slurs were turned toward their chord.
 */
function checkCurvesDoublingBack(boxes: MarkingBox[], ls: number, page: number): ShapeFault[] {
  const faults: ShapeFault[] = [];

  for (const box of boxes) {
    if ((box.kind !== 'slur' && box.kind !== 'tie') || !box.path || box.path.length < 3) continue;
    const first = box.path[0];
    const last = box.path[box.path.length - 1];
    const lo = Math.min(first.x, last.x);
    const hi = Math.max(first.x, last.x);
    const beyond = Math.max(...box.path.map((p) => Math.max(lo - p.x, p.x - hi)));
    if (beyond <= ls) continue;

    faults.push({
      rule: 'curve-doubles-back',
      detail: `reaches ${(beyond / ls).toFixed(1)} spaces past its own end`,
      off: beyond / ls,
      x: Math.round(first.x),
      y: Math.round(first.y),
      page,
    });
  }
  return faults;
}

/**
 * `slur-half-with-partner`: half of a slur drawn to the system's edge, or in from it, when its
 * other end is on this very system — on the other staff of the part, as the Moonlight Sonata's
 * arpeggio slurs were. A half is only right when the other end is on another system.
 */
function checkOrphanHalves(
  boxes: MarkingBox[],
  index: ReturnType<typeof indexPage>,
  ls: number,
  page: number,
): ShapeFault[] {
  const faults: ShapeFault[] = [];

  for (const box of boxes) {
    if (box.kind !== 'slur') continue;
    const at = index.byAnchor.get(
      anchorKey(box.partIndex, box.staffIndex, box.measureIndex, box.voiceIndex, box.noteIndex),
    );
    if (!at) continue;

    const left = at.staff.x;
    const right = at.staff.x + at.staff.width;
    const outgoing = !box.arriving && box.right >= right - ls * 0.6;
    const incoming = !!box.arriving && box.left <= left + ls * 0.5;
    if (!outgoing && !incoming) continue;

    const number = typeof box.detail === 'number' ? box.detail : 1;
    const has = (note: NoteLayout, placement: string) =>
      slursOf(note).some((s) => s.placement === placement && (s.number || 1) === number);
    const onSystem = index.all.filter(
      ({ staff, systemIndex }) =>
        systemIndex === at.systemIndex && staff.partIndex === at.staff.partIndex,
    );
    // Exporters reuse a slur number in both hands at once, so a stop on the other staff is
    // this slur's only if no slur of that number opened on that staff before it — and a start
    // there only if none closed on that staff after it. Otherwise it is the other hand's own.
    const claimed = (partner: Placed) =>
      partner.staff !== at.staff &&
      onSystem.some(
        ({ note, staff }) =>
          staff === partner.staff &&
          (outgoing
            ? note.x < partner.note.x && has(note, 'start')
            : note.x > partner.note.x && has(note, 'stop')),
      );
    const partner = onSystem.find(
      (p) =>
        (outgoing ? p.note.x > at.note.x + ls : p.note.x < at.note.x - ls) &&
        has(p.note, outgoing ? 'stop' : 'start') &&
        !claimed(p),
    );
    if (!partner) continue;

    faults.push({
      rule: 'slur-half-with-partner',
      detail: `drawn ${outgoing ? 'off the end' : 'in from the start'} of the system, but its ${
        outgoing ? 'stop' : 'start'
      } is on it (${partner.staff === at.staff ? 'same staff' : 'other staff'})`,
      off: 1,
      x: Math.round(outgoing ? box.left : box.right),
      y: Math.round((box.top + box.bottom) / 2),
      page,
    });
  }
  return faults;
}

/**
 * `tie-not-adjacent`: a tie runs past the next note of its own voice. A tie joins neighbours;
 * the trio sonata's unclosed tie ran flat across a bar to the next note of its pitch.
 */
function checkTieReach(
  boxes: MarkingBox[],
  index: ReturnType<typeof indexPage>,
  ls: number,
  page: number,
): ShapeFault[] {
  const faults: ShapeFault[] = [];

  for (const box of boxes) {
    if (box.kind !== 'tie' || box.arriving) continue;
    const at = index.byAnchor.get(
      anchorKey(box.partIndex, box.staffIndex, box.measureIndex, box.voiceIndex, box.noteIndex),
    );
    if (!at) continue;

    const next = index.all
      .filter(
        ({ note, staff }) =>
          staff === at.staff &&
          note.voiceIndex === at.note.voiceIndex &&
          note.x > at.note.x + ls * 0.25 &&
          !note.noteSet.notes[0]?.isGrace,
      )
      .reduce<NoteLayout | undefined>((a, { note }) => (!a || note.x < a.x ? note : a), undefined);
    if (!next || box.right <= next.x + ls) continue;

    // A held note — the tied arpeggio — is tied past the notes between to the one that ends it,
    // where the file closes the tie. That is the tie Gould draws, not one left open.
    const held = index.all.some(
      ({ note, staff }) =>
        staff === at.staff &&
        note.voiceIndex === at.note.voiceIndex &&
        Math.abs(note.x - box.right) < ls * 2 &&
        note.noteheadLayouts.some(
          (h) =>
            h.note.pitch?.midiNumber === box.detail &&
            (h.note.tieSpans ?? []).some(
              (t) => t.placement === 'stop' || t.placement === 'continue',
            ),
        ),
    );
    if (held) continue;

    faults.push({
      rule: 'tie-not-adjacent',
      detail: `runs ${((box.right - next.x) / ls).toFixed(1)} spaces past the next note of its voice`,
      off: (box.right - next.x) / ls,
      x: Math.round(box.left),
      y: Math.round((box.top + box.bottom) / 2),
      page,
    });
  }
  return faults;
}

/** Which way a drawn curve arches: its middle against the line between its ends. */
function archOf(path: { x: number; y: number }[]): 'up' | 'down' | undefined {
  if (path.length < 3) return undefined;
  const a = path[0];
  const z = path[path.length - 1];
  const mid = path[Math.floor(path.length / 2)];
  const chordY = a.y + ((z.y - a.y) * (mid.x - a.x)) / (z.x - a.x || 1);
  if (Math.abs(mid.y - chordY) < 0.5) return undefined;
  return mid.y < chordY ? 'up' : 'down';
}

/**
 * `slur-direction-forced`: a slur the file sets above or below, drawn on the other side.
 *
 * The one thing about a slur's side the renderer may not decide for itself, like a stem the
 * file directs. Read off the curve as drawn, not off the direction the renderer chose.
 */
function checkForcedSlurDirection(
  boxes: MarkingBox[],
  index: ReturnType<typeof indexPage>,
  page: number,
): ShapeFault[] {
  const faults: ShapeFault[] = [];

  for (const box of boxes) {
    if (box.kind !== 'slur' || box.arriving || !box.path) continue;
    const at = index.byAnchor.get(
      anchorKey(box.partIndex, box.staffIndex, box.measureIndex, box.voiceIndex, box.noteIndex),
    );
    if (!at) continue;

    const number = typeof box.detail === 'number' ? box.detail : 1;
    const stated = slursOf(at.note).find(
      (sl) => sl.placement === 'start' && (sl.number || 1) === number,
    )?.direction;
    const drawn = archOf(box.path);
    if (!stated || !drawn || stated === drawn) continue;

    faults.push({
      rule: 'slur-direction-forced',
      detail: `the file sets it ${stated === 'up' ? 'above' : 'below'}, drawn ${drawn === 'up' ? 'above' : 'below'}`,
      off: 1,
      x: Math.round(box.left),
      y: Math.round((box.top + box.bottom) / 2),
      page,
    });
  }
  return faults;
}

/** How far an end may stand off the ink it clears, in spaces: a space of lift and the gap. */
const SLUR_END_REACH = 2.5;

/** What a slur's end is set against: its note and whatever is stacked in the note's column. */
const END_INK = new Set([
  'notehead',
  'fretnumber',
  'notename',
  'stem',
  'beam',
  'flag',
  'graceflag',
  'ledger',
  'dot',
  'accidental',
  'articulation',
  'ornament',
  'fermata',
  'fingering',
  'tuplet',
  'rest',
  'curve',
]);

/**
 * `slur-end-off-note`: a slur's end standing so far off what it ends at that it reads as
 * belonging to nothing.
 *
 * An end is set half a space or so off the ink at its note — the head, or the beam, the dots
 * and the figures stacked over it — and lifted at most a space more (`MAX_END_LIFT`). The
 * Ballade's slurs flung two and three spaces off their notes (CHO-C12) were found by eye.
 * Measured from the ink near the end, since the layout does not know where a beam or a mark
 * was drawn; an end at the system's edge, half of a broken slur, has nothing to stand near.
 */
function checkSlurEnds(
  boxes: MarkingBox[],
  index: ReturnType<typeof indexPage>,
  ink: InkRecord[],
  ls: number,
  page: number,
): ShapeFault[] {
  const faults: ShapeFault[] = [];
  const near = ink.filter((r) => END_INK.has(r.cat));

  for (const box of boxes) {
    if (box.kind !== 'slur' || box.arriving || !box.path || box.path.length < 2) continue;
    const at = index.byAnchor.get(
      anchorKey(box.partIndex, box.staffIndex, box.measureIndex, box.voiceIndex, box.noteIndex),
    );
    if (!at) continue;

    const start = box.path[0];
    const end = box.path[box.path.length - 1];
    const outgoing = box.right >= at.staff.x + at.staff.width - ls * 0.6;
    const ends: [string, { x: number; y: number }][] = [['start', start]];
    if (!outgoing) ends.push(['end', end]);

    for (const [which, p] of ends) {
      let closest = Infinity;

      for (const r of near) {
        if (r.x2 < p.x - ls * 1.5 || r.x1 > p.x + ls * 1.5) continue;
        // Not the slur itself.
        if (
          r.cat === 'curve' &&
          Math.abs(r.x1 - box.left) < 1 &&
          Math.abs(r.x2 - box.right) < 1 &&
          Math.abs(r.y1 - box.top) < 1 &&
          Math.abs(r.y2 - box.bottom) < 1
        ) {
          continue;
        }

        const dy = p.y < r.y1 ? r.y1 - p.y : p.y > r.y2 ? p.y - r.y2 : 0;
        closest = Math.min(closest, dy);
      }

      const off = closest / ls;
      if (!Number.isFinite(off) || off <= SLUR_END_REACH) continue;

      faults.push({
        rule: 'slur-end-off-note',
        detail: `its ${which} stands ${off.toFixed(1)} spaces off the nearest ink at its note`,
        off: off - SLUR_END_REACH,
        x: Math.round(p.x),
        y: Math.round(p.y),
        page,
      });
    }
  }
  return faults;
}

/** Lines that belong outside the staff, or at least never along one of its lines. */
const LINE_MARKS = new Set(['curve', 'hairpin', 'texthairpin', 'ottava', 'pedal', 'other']);

/**
 * `line-on-staffline`: a long horizontal mark lying along a staff line, where it cannot be
 * seen at all. The trio sonata's `cresc.` line was set on the next staff's top line.
 */
function checkLinesOnStaffLines(ink: InkRecord[], ls: number, page: number): ShapeFault[] {
  const faults: ShapeFault[] = [];
  const lines = ink.filter((r) => r.cat === 'staffline');

  for (const r of ink) {
    if (!LINE_MARKS.has(r.cat)) continue;
    if (r.y2 - r.y1 > ls * 0.25 || r.x2 - r.x1 < ls * 4) continue;

    const mid = (r.y1 + r.y2) / 2;
    const on = lines.find(
      (l) =>
        Math.abs((l.y1 + l.y2) / 2 - mid) < ls * 0.2 &&
        Math.min(l.x2, r.x2) - Math.max(l.x1, r.x1) > ls * 3,
    );
    if (!on) continue;

    faults.push({
      rule: 'line-on-staffline',
      detail: `${r.cat} ${((r.x2 - r.x1) / ls).toFixed(0)} spaces long, on a staff line`,
      off: 1,
      x: Math.round(r.x1),
      y: Math.round(mid),
      page,
    });
  }
  return faults;
}

/**
 * `instrument-name`: a part whose instrument is another family than its name says, where the
 * name is not one that could mean several things. The Nutcracker's `Trombe I in A` was
 * imported as a double bass from a stray MIDI program.
 */
export function findInstrumentFaults(score: Score): ShapeFault[] {
  const faults: ShapeFault[] = [];

  for (const part of score.parts) {
    const guess = guessInstrumentByName(part.name ?? '');
    if (guess.sound === InstrumentPreset.Piano) continue;
    if (guess.family === InstrumentFamily.Voice) continue;
    if (guess.sound === InstrumentPreset.Viola && !/viol|bratsche/i.test(part.name ?? '')) continue;
    if (!part.instrument || part.instrument.family === guess.family) continue;

    faults.push({
      rule: 'instrument-name',
      detail: `"${part.name}" is a ${guess.family} name, imported as ${part.instrument.sound} (${part.instrument.family})`,
      off: 1,
      x: 0,
      y: 0,
      page: 0,
    });
  }
  return faults;
}

/**
 * `system-off-page`: a system reaching past the page's footer line or its bottom edge. The
 * Hungarian Dance's 17 staves ran 103 px off the paper, the footer printed across the last
 * staff; nothing collided in the ink, because the ink past the edge is never painted.
 */
function checkSystemsOnPage(page: PageLayout, ls: number, pageIndex: number): ShapeFault[] {
  const limit = Math.min(page.height, (page.copyrightY ?? Infinity) - ls);

  return page.systemLayouts
    .filter((sys) => sys.y + sys.height > limit + 0.05)
    .map((sys) => ({
      rule: 'system-off-page',
      detail: `ends ${((sys.y + sys.height - limit) / ls).toFixed(1)} spaces past the page's foot`,
      off: (sys.y + sys.height - limit) / ls,
      x: Math.round(page.width / 2),
      y: Math.round(Math.min(sys.y + sys.height, page.height) - ls),
      page: pageIndex,
    }));
}

/**
 * `hairpins-overlap`: two hairpins on one staff laid over each other. A crescendo the file never
 * closed ran on through the diminuendo written after it in the Schubert theme; the collision
 * check saw only where their tips met, not the wedges lying across each other.
 */
function checkHairpinOverlap(boxes: MarkingBox[], ls: number, page: number): ShapeFault[] {
  const faults: ShapeFault[] = [];
  const hairpins = boxes.filter((b) => b.kind === 'hairpin');

  for (let i = 0; i < hairpins.length; i++) {
    for (let j = i + 1; j < hairpins.length; j++) {
      const a = hairpins[i];
      const b = hairpins[j];
      if (a.partIndex !== b.partIndex || a.staffIndex !== b.staffIndex) continue;
      if (Math.min(a.bottom, b.bottom) <= Math.max(a.top, b.top)) continue;

      const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      if (overlap <= ls) continue;

      faults.push({
        rule: 'hairpins-overlap',
        detail: `two hairpins laid over each other for ${(overlap / ls).toFixed(1)} spaces`,
        off: overlap / ls,
        x: Math.round(Math.max(a.left, b.left)),
        y: Math.round((a.top + a.bottom) / 2),
        page,
      });
    }
  }
  return faults;
}

/**
 * Two pedal marks of one instrument drawn over each other.
 *
 * The Polonaise's release, hung on the other hand's first note, was drawn as a second `Ped.` on
 * top of the depression. Neither mark collides with the music, so only the pair says anything.
 */
function checkPedalsStacked(boxes: MarkingBox[], ls: number, page: number): ShapeFault[] {
  const faults: ShapeFault[] = [];
  const pedals = boxes.filter((b) => b.kind === 'pedal');

  for (let i = 0; i < pedals.length; i++) {
    for (let j = i + 1; j < pedals.length; j++) {
      const a = pedals[i];
      const b = pedals[j];
      if (a.partIndex !== b.partIndex) continue;
      if (Math.min(a.bottom, b.bottom) <= Math.max(a.top, b.top)) continue;
      // The same mark recorded twice is one mark.
      if (
        a.staffIndex === b.staffIndex &&
        a.measureIndex === b.measureIndex &&
        a.noteIndex === b.noteIndex
      ) {
        continue;
      }

      const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      if (overlap <= ls * 0.5) continue;

      faults.push({
        rule: 'pedals-stacked',
        detail: `two pedal marks drawn over each other for ${(overlap / ls).toFixed(1)} spaces`,
        off: overlap / ls,
        x: Math.round(Math.max(a.left, b.left)),
        y: Math.round((a.top + a.bottom) / 2),
        page,
      });
    }
  }
  return faults;
}

/**
 * A dynamic or a hairpin drawn inside another instrument's staff.
 *
 * Debussy's oboe `p`, stacked under its triplet, was set on the cor anglais's top line. Lying on
 * a staff line, it touched no ink the collision probe counts, so only the staff's own band says
 * it is in the wrong place.
 */
function checkMarksInOtherStaves(
  boxes: MarkingBox[],
  page: PageLayout,
  ls: number,
  pageIndex: number,
): ShapeFault[] {
  const faults: ShapeFault[] = [];
  const staves = page.systemLayouts.flatMap((system) => system.staffLayouts);

  for (const box of boxes) {
    if (box.kind !== 'dynamic' && box.kind !== 'hairpin') continue;

    for (const staff of staves) {
      if (staff.partIndex === box.partIndex) continue;
      const half = (((staff.staff?.lineCount ?? 5) - 1) / 2) * ls;
      if (half <= 0) continue;

      const top = staff.y - half;
      const bottom = staff.y + half;
      const inside = Math.min(box.bottom, bottom) - Math.max(box.top, top);
      const across = Math.min(box.right, staff.x + staff.width) - Math.max(box.left, staff.x);
      if (inside <= ls * 0.2 || across <= 0) continue;

      faults.push({
        rule: 'mark-in-other-staff',
        detail: `a ${box.kind} ${(inside / ls).toFixed(1)} spaces inside another part's staff`,
        off: inside / ls,
        x: Math.round((box.left + box.right) / 2),
        y: Math.round((box.top + box.bottom) / 2),
        page: pageIndex,
      });
    }
  }
  return faults;
}

/** Every shape rule for one drawn page. */
export function findShapeFaults(
  boxes: MarkingBox[],
  page: PageLayout,
  ink: InkRecord[],
  ls: number,
  pageIndex: number,
): ShapeFault[] {
  const index = indexPage(page);
  return [
    ...checkHairlineCurves(ink, ls, pageIndex),
    ...checkCurvesDoublingBack(boxes, ls, pageIndex),
    ...checkOrphanHalves(boxes, index, ls, pageIndex),
    ...checkTieReach(boxes, index, ls, pageIndex),
    ...checkForcedSlurDirection(boxes, index, pageIndex),
    ...checkSlurEnds(boxes, index, ink, ls, pageIndex),
    ...checkLinesOnStaffLines(ink, ls, pageIndex),
    ...checkSystemsOnPage(page, ls, pageIndex),
    ...checkHairpinOverlap(boxes, ls, pageIndex),
    ...checkPedalsStacked(boxes, ls, pageIndex),
    ...checkMarksInOtherStaves(boxes, page, ls, pageIndex),
  ];
}

export function summariseShape(faults: ShapeFault[]): Record<string, number> {
  const tally: Record<string, number> = {};
  for (const f of faults) tally[f.rule] = (tally[f.rule] ?? 0) + 1;
  return tally;
}
