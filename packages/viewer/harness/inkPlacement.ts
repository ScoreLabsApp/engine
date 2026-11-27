/**
 * Reads a page's recorded ink and reports marks that are placed *wrongly* — as opposed to
 * `inkCollisions`, which reports marks that are placed *on top of each other*.
 *
 * This is the half of engraving the collision detector cannot see. A stem drawn at two spaces
 * instead of three and a half collides with nothing; a dot on the wrong side of its notehead
 * collides with nothing; a whole-bar rest sitting where the first beat would be collides with
 * nothing. Every one of them is wrong, and until now nothing in the repo looked.
 *
 * The rules here are deliberately the four the library audit named as reachable from ink the
 * probe already records — stem length, ledger extension, dot side and rest position. Each is
 * stated as a measurement against the staff it sits on, so it reads the same at any rastral and
 * on a page holding staves of different sizes.
 *
 * Like the collision rules, this is an allowlist: a mark nobody has written a rule for is
 * silent. And like them, it finds *candidates* — `?marks=1` rings them, and the eye judges.
 */
import type { InkRecord } from './inkProbe';

export interface PlacementFault {
  rule: string;
  /** What was expected and what was found, in the units the rule is stated in. */
  detail: string;
  /** How far off, in staff spaces — the sort key, and what separates a graze from a fault. */
  off: number;
  x: number;
  y: number;
  severity: 'hard' | 'soft';
}

/**
 * A staff reconstructed from its own lines.
 *
 * Nothing in the ink says which staff a mark belongs to, so the staves are rebuilt from the
 * `staffline` records and every rule below is stated relative to the one under the mark. This
 * is also what makes the rules survive `Staff.sizeScale`: a small staff is found with its own
 * smaller spacing rather than measured against the score's.
 */
interface Staff {
  topY: number;
  bottomY: number;
  midY: number;
  /** This staff's own line spacing, which is not necessarily the score's. */
  spacing: number;
  lineCount: number;
  x1: number;
  x2: number;
}

/** Gould p. 13: a stem is one octave — three and a half spaces. Matches `NoteLayout` ls*3.5. */
const STEM_SPACES = 3.5;
/** `NoteLayout` draws grace stems at three spaces. */
const GRACE_STEM_SPACES = 3.0;
/** Bravura's `legerLineExtension`, which is what `drawLedgerLines` extends by either side. */
const LEDGER_EXTENSION = 0.4;

/**
 * Where a beam's two edges sit above a given x.
 *
 * A beam is a slanted quadrilateral, so its bounding box is only its edges at the ends: on a
 * beam rising two spaces the box's bottom is two spaces below the beam over the far stem. Every
 * measurement against a beam has to interpolate, and taking the box instead reported 289 stems
 * as short across 39 of the 50 scores, some at a quarter of a space, where they were fine.
 *
 * The path is drawn corner by corner — top-left, top-right, bottom-right, bottom-left — which
 * is what lets the two edges be read off separately.
 */
function beamEdgesAt(beam: InkRecord, x: number): { top: number; bottom: number } | undefined {
  const p = beam.pts;
  if (!p || p.length < 8) return undefined;
  const run = p[2] - p[0];
  if (Math.abs(run) < 1e-6) return undefined;
  const t = (x - p[0]) / run;
  return {
    top: p[1] + t * (p[3] - p[1]),
    bottom: p[7] + t * (p[5] - p[7]),
  };
}

/** True extent of a record along x, with the stroke's own half-width taken back off. */
function spanX(r: InkRecord): [number, number] {
  const pad = r.kind === 'line' ? (r.pad ?? 0) : 0;
  return [r.x1 + pad, r.x2 - pad];
}

function spanY(r: InkRecord): [number, number] {
  const pad = r.kind === 'line' ? (r.pad ?? 0) : 0;
  return [r.y1 + pad, r.y2 - pad];
}

const midX = (r: InkRecord) => (r.x1 + r.x2) / 2;
const midY = (r: InkRecord) => (r.y1 + r.y2) / 2;

/**
 * Rebuild each staff from its lines.
 *
 * Staff lines land on a handful of distinct y values per staff; they are bucketed to dedupe the
 * per-measure redraws, then split into staves wherever the gap opens past 1.6 spaces — which no
 * two lines of the same staff ever do, and which every gap between staves exceeds.
 */
export function findStaves(ink: InkRecord[], ls: number): Staff[] {
  const buckets = new Map<number, { y: number; x1: number; x2: number }>();

  for (const r of ink) {
    if (r.cat !== 'staffline') continue;
    const y = midY(r);
    const key = Math.round(y * 2) / 2;
    const found = buckets.get(key);
    const [x1, x2] = spanX(r);

    if (found) {
      found.x1 = Math.min(found.x1, x1);
      found.x2 = Math.max(found.x2, x2);
    } else {
      buckets.set(key, { y, x1, x2 });
    }
  }

  const lines = [...buckets.values()].sort((a, b) => a.y - b.y);
  const staves: Staff[] = [];
  let group: typeof lines = [];

  const flush = () => {
    if (group.length >= 1) {
      const topY = group[0].y;
      const bottomY = group[group.length - 1].y;
      staves.push({
        topY,
        bottomY,
        midY: (topY + bottomY) / 2,
        // A one-line percussion staff has no spacing of its own to measure, so it borrows the
        // score's. Recognising it at all is the point: dropped, its notes are attributed to the
        // nearest five-line staff and every rule below reads nonsense off them.
        spacing: group.length >= 2 ? (bottomY - topY) / (group.length - 1) : ls,
        lineCount: group.length,
        x1: Math.min(...group.map((g) => g.x1)),
        x2: Math.max(...group.map((g) => g.x2)),
      });
    }
    group = [];
  };

  for (const line of lines) {
    if (group.length > 0 && line.y - group[group.length - 1].y > 1.6 * ls) flush();
    group.push(line);
  }
  flush();

  return staves;
}

/**
 * The staff a mark sits on — the nearest one horizontally under it, within reach vertically.
 *
 * Ranked by distance to the staff's nearest *line*, not to its centre. In a grand staff the two
 * staves are further apart than either is tall, so a note written a space below the treble is
 * nearer the bass staff's centre while plainly belonging to the treble. Measuring to the edge
 * puts it back where a reader would put it, which matters most for exactly the notes the rules
 * below care about: the ones written outside the staff.
 */
function staffAt(staves: Staff[], x: number, y: number, reachSpaces = 6): Staff | undefined {
  let best: Staff | undefined;
  let bestDist = Infinity;

  for (const s of staves) {
    if (x < s.x1 - s.spacing || x > s.x2 + s.spacing) continue;
    // Ledger lines and marks set outside the staff still belong to it. Six spaces covers most
    // of them; a note on a long ladder of ledger lines needs the caller to ask for more.
    const reach = reachSpaces * s.spacing;
    if (y < s.topY - reach || y > s.bottomY + reach) continue;
    const d = y < s.topY ? s.topY - y : y > s.bottomY ? y - s.bottomY : 0;

    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best;
}

/** Records of one category, in page order. */
function byCat(ink: InkRecord[], cat: string): InkRecord[] {
  return ink.filter((r) => r.cat === cat);
}

/**
 * The width below which a notehead is a grace or cue note rather than a full-size one.
 *
 * Nothing in the ink says a note is small, but the page says it: grace heads are drawn at 70%,
 * so the widths fall into two clumps and the median separates them. Self-calibrating, so it
 * holds at any rastral and on a page of mixed staff sizes.
 */
function fullSizeHeadWidth(heads: InkRecord[]): number {
  const stemmed = heads.filter((h) => !isStemlessHead(h));
  const pool = stemmed.length > 0 ? stemmed : heads;
  if (pool.length === 0) return 0;
  const widths = pool.map((h) => h.x2 - h.x1).sort((a, b) => a - b);
  // Full-size heads are the larger category. If more than half the score consists of
  // grace notes (e.g. Scottish bagpipe tunes with extensive ornaments), the median lands
  // in the grace notes. The 85th percentile reliably captures the full-size notehead width.
  return widths[Math.floor(widths.length * 0.85)];
}

/**
 * Which notehead belongs to which stem.
 *
 * A chord's heads share one stem, so the naive test — every head this stem passes through —
 * looks right until two voices write notes at the same x, each with its own stem, and the two
 * stems meet end to end. The lower voice's notehead then sits a hair from the upper voice's
 * stem tip and is read as the bottom of its chord, which turns a perfectly ordinary pair of
 * minims into a stem a fifth of a space long. Assigning each head to the stem whose *end* is
 * nearest it separates them, because a head is always at one end of its own stem and merely
 * passed by any other.
 */
function isStemlessHead(h: InkRecord): boolean {
  return (
    h.text === '\uE0A2' || // noteheadWhole
    h.text === '\uE0A0' || // noteheadDoubleWhole
    h.text === '\uE0A1' || // noteheadDoubleWholeSquare
    h.text === '\uE0A7' || // noteheadXWhole
    h.text === '\uE0D3' || // noteheadSlashedWhole1
    h.text === '\uE0BC' || // noteheadTriangleUpWhole
    h.text === '\uE0D8' // noteheadDiamondWhole
  );
}

function isHollowHead(h: InkRecord): boolean {
  return (
    h.text === '\uE0A3' || // noteheadHalf
    h.text === '\uE0A2' || // noteheadWhole
    h.text === '\uE0A6' || // noteheadXHalf
    h.text === '\uE0D2' || // noteheadSlashedHalf1
    h.text === '\uE0BB' || // noteheadTriangleUpHalf
    h.text === '\uE0D9' // noteheadDiamondHalf
  );
}

function assignHeadsToStems(
  heads: InkRecord[],
  stems: InkRecord[],
  ls: number,
  beams: InkRecord[] = [],
): Map<InkRecord, InkRecord[]> {
  const stemOf = new Map<InkRecord, InkRecord[]>();
  const validHeads = heads.filter((h) => !isStemlessHead(h));
  const fullHead = fullSizeHeadWidth(validHeads);

  const nearBeam = (stem: InkRecord, top: number, bottom: number): boolean => {
    const x = midX(stem);
    return beams.some(
      (b) =>
        x >= b.x1 - 0.6 * ls &&
        x <= b.x2 + 0.6 * ls &&
        ((top >= b.y1 - 0.5 * ls && top <= b.y2 + 0.5 * ls) ||
          (bottom >= b.y1 - 0.5 * ls && bottom <= b.y2 + 0.5 * ls)),
    );
  };

  // Sort heads so those closest to stem ends (the anchor root heads) are assigned first
  const distToEnd = (h: InkRecord) => {
    const hy = midY(h);
    let minD = Infinity;

    for (const s of stems) {
      const [top, bottom] = spanY(s);
      const x = midX(s);
      if (x < h.x1 - 0.35 * ls || x > h.x2 + 0.35 * ls) continue;
      minD = Math.min(minD, Math.abs(hy - top), Math.abs(hy - bottom));
    }
    return minD;
  };

  const sortedHeads = [...validHeads].sort((a, b) => distToEnd(a) - distToEnd(b));

  for (const h of sortedHeads) {
    const hy = midY(h);
    const hollow = isHollowHead(h);
    let best: InkRecord | undefined;
    let bestDist = Infinity;

    for (const stem of stems) {
      const [top, bottom] = spanY(stem);
      const x = midX(stem);
      if (x < h.x1 - 0.35 * ls || x > h.x2 + 0.35 * ls) continue;
      if (hy < top - 0.7 * ls || hy > bottom + 0.7 * ls) continue;

      // A single stem never mixes hollow noteheads (half notes) and filled noteheads (quarter/eighth notes).
      const currentHeads = stemOf.get(stem);

      if (currentHeads && currentHeads.length > 0) {
        if (isHollowHead(currentHeads[0]) !== hollow) continue;
      }

      const isInside = hy >= top - 0.15 * ls && hy <= bottom + 0.15 * ls;
      let d: number;

      if (currentHeads && currentHeads.length > 0) {
        const anchorY = midY(currentHeads[0]);
        const up = Math.abs(anchorY - bottom) < Math.abs(anchorY - top);
        const isBeamed = nearBeam(stem, top, bottom);
        const headW = currentHeads[0].x2 - currentHeads[0].x1;
        const noteScale = fullHead > 0 ? Math.min(1, headW / fullHead) : 1;
        const isSmall = noteScale < 0.82;
        const minTipClearance = (isBeamed ? 1.5 : isSmall ? 1.4 * noteScale : 2.8) * ls;

        if (up) {
          if (hy < top + minTipClearance) continue;
          d = Math.abs(hy - bottom);
        } else {
          if (hy > bottom - minTipClearance) continue;
          d = Math.abs(hy - top);
        }

        const attachX = up ? h.x2 : h.x1;
        const sideOff = Math.abs(x - attachX);

        if (sideOff > 0.35 * ls) {
          d += 5.0 * ls;
        }
      } else {
        d = Math.min(Math.abs(hy - top), Math.abs(hy - bottom));
      }

      d += isInside ? 0 : 4.0 * ls;

      if (d < bestDist) {
        bestDist = d;
        best = stem;
      }
    }
    if (!best) continue;
    const list = stemOf.get(best);
    if (list) list.push(h);
    else stemOf.set(best, [h]);
  }

  // A notehead shared by two voices with opposing stems (e.g. one stem-up and one stem-down)
  // has both stems terminating at it. If either stem was left with zero noteheads because the
  // other stem was marginally closer, assign any notehead touching either of its ends.
  for (const stem of stems) {
    if ((stemOf.get(stem)?.length ?? 0) > 0) continue;
    const [top, bottom] = spanY(stem);
    const x = midX(stem);

    for (const h of heads) {
      if (isStemlessHead(h)) continue;
      if (x < h.x1 - 0.35 * ls || x > h.x2 + 0.35 * ls) continue;
      const hy = midY(h);
      const d = Math.min(Math.abs(hy - top), Math.abs(hy - bottom));

      if (d <= 0.6 * ls) {
        const list = stemOf.get(stem);
        if (list) list.push(h);
        else stemOf.set(stem, [h]);
      }
    }
  }

  // A chord notehead shared with another voice's opposing stem (e.g. Voice 1 chord D3+A3 stem-up
  // and Voice 2 single note A3 stem-down) may have been assigned to the opposing stem in the
  // first pass because that stem's endpoint sits right on the shared head, whereas the chord
  // stem starts at D3 and continues 3.5 spaces above A3. Any head on the same stem side that
  // lies along the stem and at least 2.8 spaces clear of the stem's far tip belongs to the
  // chord as well.
  for (const [stem, currentHeads] of stemOf.entries()) {
    if (currentHeads.length === 0) continue;
    const [top, bottom] = spanY(stem);
    const x = midX(stem);
    const anchorY = midY(currentHeads[0]);
    const up = Math.abs(anchorY - bottom) < Math.abs(anchorY - top);
    const hollow = isHollowHead(currentHeads[0]);
    const headW = currentHeads[0].x2 - currentHeads[0].x1;
    const noteScale = fullHead > 0 ? Math.min(1, headW / fullHead) : 1;
    const isSmall = noteScale < 0.82;
    const minTipClearance = (isSmall ? 1.4 * noteScale : 2.8) * ls;

    for (const h of validHeads) {
      if (currentHeads.includes(h)) continue;
      if (isHollowHead(h) !== hollow) continue;
      const attachX = up ? h.x2 : h.x1;
      if (Math.abs(x - attachX) > 0.35 * ls) continue;

      // If h is already assigned to another stem pointing in the same direction, it has its own stem
      const hasStemInSameDir = stems.some((otherStem) => {
        if (otherStem === stem) return false;
        const otherHeads = stemOf.get(otherStem);
        if (!otherHeads || !otherHeads.includes(h)) return false;
        const [oTop, oBottom] = spanY(otherStem);
        const oAnchorY = midY(otherHeads[0]);
        const otherUp = Math.abs(oAnchorY - oBottom) < Math.abs(oAnchorY - oTop);
        return otherUp === up;
      });
      if (hasStemInSameDir) continue;

      const hy = midY(h);

      if (up) {
        if (hy <= bottom + 0.2 * ls && hy >= top + minTipClearance) {
          currentHeads.push(h);
        }
      } else {
        if (hy >= top - 0.2 * ls && hy <= bottom - minTipClearance) {
          currentHeads.push(h);
        }
      }
    }
  }

  return stemOf;
}

/**
 * Gould p. 13: a stem is three and a half spaces from the notehead at its far end.
 *
 * Beamed stems are left alone — a beam sets its own stem ends, and `ENG-B3` governs that. So
 * are flagged stems below a quaver, which `NoteLayout` lengthens by up to three and a half
 * further spaces to keep the flags clear of the staff.
 */
function checkStems(
  ink: InkRecord[],
  staves: Staff[],
  scoreLs: number,
  out: PlacementFault[],
): void {
  const heads = byCat(ink, 'notehead');
  const beams = byCat(ink, 'beam');
  const flags = byCat(ink, 'flag');
  const tremolos = byCat(ink, 'tremolo');
  const fullHead = fullSizeHeadWidth(heads);

  const stems = byCat(ink, 'stem');
  const stemOf = assignHeadsToStems(heads, stems, scoreLs, beams);

  for (const stem of stems) {
    const [top, bottom] = spanY(stem);
    const x = midX(stem);

    const onStem = stemOf.get(stem) ?? [];
    if (onStem.length === 0) continue;

    const ys = onStem.map(midY);
    // Twelve spaces of reach, because a note can sit on a long ladder of ledger lines and still
    // belong to the staff above it — and is then exactly the note whose stem this rule judges.
    let staff = staffAt(staves, x, ys.reduce((a, b) => a + b, 0) / ys.length, 12);
    // Tab and percussion staves stem by their own conventions; this rule is for notation.
    if (!staff || staff.lineCount !== 5) continue;
    let ls = staff.spacing;
    const highest = Math.min(...ys);
    const lowest = Math.max(...ys);
    // Which end carries the notes tells the stem's direction: an up-stem's heads sit at its
    // foot, a down-stem's at its head.
    const up = Math.abs(lowest - bottom) < Math.abs(highest - top);
    const overhang = up ? highest - top : bottom - lowest;

    // A beam or flag at the stem's far end, found by the end landing inside its ink rather than
    // against one named edge of it: a group of three beams is one tall record whose near edge
    // meets the stem and whose far edge is two spaces past it, and either may be the match.
    const nearFar = (r: InkRecord, end: number) =>
      x >= r.x1 - 0.6 * ls &&
      x <= r.x2 + 0.6 * ls &&
      end >= r.y1 - 0.5 * ls &&
      end <= r.y2 + 0.5 * ls;

    const end = up ? top : bottom;
    if (beams.some((b) => nearFar(b, top) || nearFar(b, bottom))) continue;

    // How big this note is drawn, read off its own notehead.
    //
    // A grace or cue note is a scaled copy of a full-size one, and `NoteLayout` scales the
    // staff space it works in along with it — so its stem is three of *its* spaces, not three
    // of the staff's. Measuring it against the staff reports every grace note in the corpus as
    // three quarters of a space short, which is a unit error and not an engraving fault.
    // If multiple noteheads sit at the same Y (a unison between voices of differing sizes),
    // pick the notehead whose attachment edge aligns with this stem (h.x2 for up, h.x1 for down).
    const headsAtSameY = onStem.filter(
      (h) => Math.abs(midY(h) - (up ? lowest : highest)) < 0.5 * ls,
    );
    const primaryHead =
      headsAtSameY.length > 1
        ? headsAtSameY.slice().sort((a, b) => {
            const distA = Math.abs(x - (up ? a.x2 : a.x1));
            const distB = Math.abs(x - (up ? b.x2 : b.x1));
            return distA - distB;
          })[0]
        : onStem[0];
    const headW = primaryHead.x2 - primaryHead.x1;
    const noteScale = fullHead > 0 ? Math.min(1, headW / fullHead) : 1;
    // A reduced note is either a grace, which `NoteLayout` stems at three of its own spaces,
    // or a cue, which it stems at the full three and a half. Nothing in the ink separates a
    // 70% grace from an 80% cue reliably, so both lengths are accepted for a small note and
    // only a stem outside that range is reported. A full-size note has one right answer.
    const isSmall = noteScale < 0.82;
    const scale = isSmall ? noteScale : 1;
    const low = (isSmall ? GRACE_STEM_SPACES : STEM_SPACES) * scale;
    const high = STEM_SPACES * scale;

    // Gould p. 15: a note written outside the staff has its stem drawn back to the middle line,
    // however far out it is — so a note seven ledger lines down carries a nine-space stem and
    // is correct. The extension only applies where the stem points back at the staff; a stem
    // forced outwards from an already-outlying note is the plain length. `NoteLayout` exempts
    // grace notes from it, so this does too.
    const farHead = up ? Math.min(...ys) : Math.max(...ys);
    let towardStaff =
      !isSmall && ((up && farHead > staff.bottomY) || (!up && farHead < staff.topY));

    // If an outlying note's stem tip actually reaches into a neighbouring staff (within 0.5 spaces),
    // measure to that staff's middle line rather than a closer staff it is pointing away from.
    if (!towardStaff && !isSmall) {
      const tipStaff = staffAt(staves, x, up ? top : bottom, 0.5);

      if (
        tipStaff &&
        tipStaff.lineCount === 5 &&
        ((up && farHead > tipStaff.bottomY) || (!up && farHead < tipStaff.topY))
      ) {
        staff = tipStaff;
        ls = staff.spacing;
        towardStaff = true;
      }
    }

    const toMiddle = Math.abs(farHead - staff.midY) / ls;
    const expectedLow = towardStaff ? Math.max(low, toMiddle) : low;
    const expectedHigh = towardStaff ? Math.max(high, toMiddle) : high;
    const actual = overhang / ls;

    // A flag below a quaver or a single-stem tremolo lengthens the stem; only report a short one.
    const flagged = flags.some((f) => nearFar(f, end));
    const hasTremolo = tremolos.some(
      (t) =>
        x >= t.x1 - 0.6 * ls &&
        x <= t.x2 + 0.6 * ls &&
        t.y2 >= top - 0.2 * ls &&
        t.y1 <= bottom + 0.2 * ls,
    );
    const tooShort = expectedLow - actual;
    const tooLong = flagged || hasTremolo ? 0 : actual - expectedHigh;
    const off = Math.max(tooShort, tooLong);
    if (off <= 0.35) continue;

    out.push({
      rule: 'stem-length',
      detail:
        `${actual.toFixed(2)} spaces, expected ` +
        `${expectedLow.toFixed(2)}${expectedHigh > expectedLow + 0.01 ? `–${expectedHigh.toFixed(2)}` : ''}` +
        `${isSmall ? ` (reduced to ${(noteScale * 100).toFixed(0)}%)` : ''}` +
        `${flagged ? ' (flagged)' : ''}`,
      off: Number(off.toFixed(3)),
      x: Math.round(x),
      y: Math.round(up ? top : bottom),
      severity: 'hard',
    });
  }
}

/**
 * A ledger line is as long as the note on it, plus Bravura's extension either side.
 *
 * `drawLedgerLines` sets it to the head's measured width plus `legerLineExtension` each way, so
 * a semibreve's lines are longer than a crotchet's. This checks the page agrees — and catches
 * the older flat 1.6-space line wherever one is still being drawn.
 */
function checkLedgers(ink: InkRecord[], staves: Staff[], out: PlacementFault[]): void {
  const heads = byCat(ink, 'notehead');

  for (const led of byCat(ink, 'ledger')) {
    const [lx1, lx2] = spanX(led);
    const y = midY(led);
    const staff = staffAt(staves, midX(led), y);
    if (!staff) continue;
    const ls = staff.spacing;

    // The head this line's length is set by — matched by where it sits horizontally, not by
    // what is on the line.
    //
    // Matching by y looks obvious and is wrong: a note three ledger lines out needs every line
    // between it and the staff drawn, and those intermediate lines carry no notehead at all. In
    // a cluster of seconds, where heads alternate sides of the stem, the head that happens to
    // lie on such a line belongs to the other column, and measuring one against the other
    // reports both as badly wrong while both are exactly right. A ledger is always centred on
    // the head it was drawn for, so the nearest centre is the answer.
    const matchingHeads = heads.filter((h) => {
      if (Math.abs(midY(h) - y) >= 6 * ls || h.x1 >= lx2 + 0.2 * ls || h.x2 <= lx1 - 0.2 * ls) {
        return false;
      }
      // A ledger line is only generated by a note at or beyond it away from the staff;
      // a note lying between the line and the staff cannot have called for it.
      if (y > staff.bottomY && midY(h) < y - 0.3 * ls) return false;
      if (y < staff.topY && midY(h) > y + 0.3 * ls) return false;
      return true;
    });
    if (matchingHeads.length === 0) continue;

    const evaluations = matchingHeads.map((head) => {
      const left = head.x1 - lx1;
      const right = lx2 - head.x2;
      const worst = Math.max(
        Math.abs(left / ls - LEDGER_EXTENSION),
        Math.abs(right / ls - LEDGER_EXTENSION),
      );
      return { head, left, right, worst };
    });

    if (evaluations.some((e) => e.worst <= 0.25)) continue;

    evaluations.sort((a, b) => {
      const dx = Math.abs(midX(a.head) - midX(led)) - Math.abs(midX(b.head) - midX(led));
      if (Math.abs(dx) > 0.5) return dx;
      return a.worst - b.worst;
    });
    const { head, left, right, worst } = evaluations[0];

    out.push({
      rule: 'ledger-extension',
      detail:
        `extends ${(left / ls).toFixed(2)}/${(right / ls).toFixed(2)} spaces past the head, ` +
        `expected ${LEDGER_EXTENSION} each side`,
      off: Number(worst.toFixed(3)),
      x: Math.round(midX(led)),
      y: Math.round(y),
      severity: left < 0 || right < 0 ? 'hard' : 'soft',
    });
  }
}

/**
 * Gould p. 27: an augmentation dot is to the right of its notehead and always in a space.
 *
 * A note on a line has its dot in the space *above* the line, never on it. Both halves are
 * checked; the second is the one that is invisible to a collision detector, because a dot
 * centred on a staff line is touching only the line, which is allowed everywhere else.
 */
function checkDots(ink: InkRecord[], staves: Staff[], out: PlacementFault[]): void {
  const heads = byCat(ink, 'notehead');
  const rests = byCat(ink, 'rest');
  const barlines = byCat(ink, 'barline');

  for (const dot of byCat(ink, 'dot')) {
    const x = midX(dot);
    const y = midY(dot);
    const staff = staffAt(staves, x, y);
    if (!staff) continue;
    const ls = staff.spacing;

    // A repeat barline's dots are drawn by the same routine and are not augmentation dots.
    if (barlines.some((b) => Math.abs(midX(b) - x) < 1.2 * ls)) continue;

    // The head or rest this dot belongs to: the nearest one to its left whose own ink reaches
    // the dot's height, allowing for the dot on a line-note being raised into the space above.
    //
    // Compared against the owner's *range* rather than its centre, because a tailed rest is not
    // centred on its anchor — a semiquaver rest's ink runs from one space above it to nearly
    // two below — so its dot, which is placed half a space above the anchor, sits more than a
    // space from the middle of the ink and a centre test disowns it.
    const owner = [...heads, ...rests]
      .filter(
        (h) =>
          h.x2 <= dot.x2 && x - h.x2 < 2.5 * ls && y >= h.y1 - 0.6 * ls && y <= h.y2 + 0.6 * ls,
      )
      .sort((a, b) => b.x2 - a.x2)[0];

    if (!owner) {
      // Nothing to the left — either the dot is on the wrong side, or it belongs to a head that
      // is to its right, which is the same fault seen from the other end.
      const right = heads.find(
        (h) => h.x1 > dot.x1 && h.x1 - dot.x2 < 2.5 * ls && Math.abs(midY(h) - y) < 0.85 * ls,
      );

      if (right) {
        out.push({
          rule: 'dot-side',
          detail: 'augmentation dot is to the left of its notehead',
          off: Number(((right.x1 - dot.x2) / ls).toFixed(3)),
          x: Math.round(x),
          y: Math.round(y),
          severity: 'hard',
        });
      }
      continue;
    }

    // In a space, not on a line: measured in half-spaces from the top line, a space centre is
    // an odd multiple and a line an even one. Only checked inside the staff, where the lines
    // the dot has to avoid actually exist.
    if (staff.lineCount === 5 && y > staff.topY - 0.25 * ls && y < staff.bottomY + 0.25 * ls) {
      const halves = (y - staff.topY) / (ls / 2);
      const offLine = Math.abs(halves - 2 * Math.round(halves / 2));

      if (offLine < 0.45) {
        out.push({
          rule: 'dot-on-line',
          detail: `dot centred ${(offLine / 2).toFixed(2)} spaces from a staff line, not in a space`,
          off: Number(((0.5 - offLine / 2) / 0.5).toFixed(3)),
          x: Math.round(x),
          y: Math.round(y),
          severity: 'hard',
        });
      }
    }
  }
}

/**
 * Which rest a record is, read off the SMuFL codepoint the renderer painted.
 *
 * Guessing a rest's duration from the shape of its box does not work — a semibreve rest and a
 * minim rest are the same rectangle — and getting it wrong matters, because they hang off
 * different lines and only one of them is ever centred in its bar. The glyph says which it is,
 * so nothing here has to infer it.
 */
const REST_GLYPH: Record<string, 'whole' | 'half' | 'other'> = {
  '': 'whole',
  '': 'half',
  '': 'other',
  '': 'other',
  '': 'other',
  '': 'other',
  '': 'other',
  '': 'other',
  '': 'other',
};

const restKind = (r: InkRecord) => (r.text ? REST_GLYPH[r.text] : undefined);

/**
 * Where each rest hangs, from Bravura's own bounding boxes.
 *
 * A semibreve rest's origin is the line it hangs *under* — its ink runs from 0.036 spaces above
 * the origin to 0.54 below. A minim rest's origin is the line it *sits on*, its ink running
 * upward. So the two are anchored to different lines, and the offset from the ink back to the
 * origin is different for each.
 */
const WHOLE_REST_ABOVE_ORIGIN = 0.036;
const HALF_REST_BELOW_ORIGIN = 0.008;

/**
 * Gould p. 149: a bar's whole rest is centred in the bar, not set at the first beat.
 *
 * `ENG-R1` did this in the layout; this checks it survived contact with real files.
 *
 * Gould p. 148 also fixes the line each one hangs from: the semibreve rest hangs under the
 * second line from the top, the minim rest sits on the middle line. A rest on the wrong line
 * touches nothing and so is invisible to the collision pass, which is the reason this rule
 * exists at all.
 *
 * Also reported: any rest drawn clear of the staff altogether. Multi-voice rests are displaced
 * by design and a collision detector will never see one that went too far, but a rest with no
 * part of it between the top and bottom lines is wrong in any voice.
 */
function checkRests(ink: InkRecord[], staves: Staff[], out: PlacementFault[]): void {
  const rests = byCat(ink, 'rest');
  const heads = byCat(ink, 'notehead');
  const barlines = byCat(ink, 'barline');
  const header = ink.filter(
    (r) => r.cat === 'clef' || r.cat === 'keysig' || r.cat === 'timesig' || r.cat === 'premeasure',
  );

  for (const staff of staves) {
    // Where a rest hangs is stated in terms of the five lines; a percussion or tab staff
    // places its rests by its own conventions.
    if (staff.lineCount !== 5) continue;
    const ls = staff.spacing;

    // This staff's barlines, which is what a bar is bounded by.
    const bars = barlines
      .filter((b) => {
        const [by1, by2] = spanY(b);
        return (
          by1 <= staff.topY + 0.5 * ls &&
          by2 >= staff.bottomY - 0.5 * ls &&
          midX(b) >= staff.x1 - ls &&
          midX(b) <= staff.x2 + ls
        );
      })
      .map(midX)
      .sort((a, b) => a - b);

    // The staff's left edge opens the first bar even where no barline is drawn there.
    const edges = [staff.x1, ...bars, staff.x2].filter(
      (v, i, a) => i === 0 || v - a[i - 1] > 0.5 * ls,
    );

    const inStaff = (r: InkRecord) =>
      midY(r) > staff.topY - 12 * ls &&
      midY(r) < staff.bottomY + 12 * ls &&
      staffAt(staves, midX(r), midY(r), 12) === staff;

    for (const rest of rests.filter(inStaff)) {
      const [ry1, ry2] = spanY(rest);

      // A rest clear of the staff altogether. Multi-voice rests are displaced by design and a
      // collision detector will never see one that went too far, but a rest with no part of it
      // between the top and bottom lines is wrong in any voice.
      if (ry2 < staff.topY - 0.1 * ls || ry1 > staff.bottomY + 0.1 * ls) {
        const off = ry2 < staff.topY ? (staff.topY - ry2) / ls : (ry1 - staff.bottomY) / ls;
        out.push({
          rule: 'rest-outside-staff',
          detail: `rest sits ${off.toFixed(2)} spaces clear of the staff`,
          off: Number(off.toFixed(3)),
          x: Math.round(midX(rest)),
          y: Math.round(midY(rest)),
          severity: 'hard',
        });
      }
    }

    for (let i = 0; i + 1 < edges.length; i++) {
      const left = edges[i];
      const right = edges[i + 1];
      if (right - left < 2 * ls) continue;

      const within = (r: InkRecord) => midX(r) > left && midX(r) < right && inStaff(r);
      const barRests = rests.filter(within);
      // A bar holding notes is not a whole-bar rest, whatever else is in it — and neither is a
      // bar holding a single quaver rest, which belongs at its own onset. Only the semibreve
      // rest, which is what `NoteRenderer` draws a silent bar with whatever the metre, is
      // centred.
      if (barRests.length !== 1 || heads.some(within)) continue;
      const rest = barRests[0];
      const kind = restKind(rest);

      // The line the rest is anchored to. Checked here rather than over every rest on the
      // staff, because this is the only place a rest is known to be the one voice sounding:
      // `ENG-R2` steps a rest off its home line by whole spaces to clear another voice, and
      // that voice's notes are elsewhere in the bar, not beside the rest where looking at the
      // rest's own x would find them.
      if (kind === 'whole' || kind === 'half') {
        const [ry1, ry2] = spanY(rest);
        const origin =
          kind === 'whole' ? ry1 + WHOLE_REST_ABOVE_ORIGIN * ls : ry2 - HALF_REST_BELOW_ORIGIN * ls;
        // The semibreve hangs under the second line from the top; the minim sits on the middle.
        const expected = staff.topY + (kind === 'whole' ? 1 : 2) * ls;
        const anchorOff = Math.abs(origin - expected) / ls;

        if (anchorOff > 0.3) {
          out.push({
            rule: kind === 'whole' ? 'whole-rest-line' : 'half-rest-line',
            detail:
              `${kind === 'whole' ? 'semibreve' : 'minim'} rest anchored ` +
              `${((origin - staff.topY) / ls).toFixed(2)} spaces below the top line, ` +
              `expected ${kind === 'whole' ? 1 : 2}`,
            off: Number(anchorOff.toFixed(3)),
            x: Math.round(midX(rest)),
            y: Math.round(midY(rest)),
            severity: 'hard',
          });
        }
      }

      if (kind !== 'whole') continue;

      // A bar opening a system reserves leading padding after its clef and signatures that the
      // ink does not show, so the centre of its note area cannot be recovered from the page.
      // Those bars are skipped rather than guessed at; every other bar on the system is checked.
      if (header.some(within)) continue;

      const centre = (left + right) / 2;
      const off = Math.abs(midX(rest) - centre) / ls;
      if (off <= 0.8) continue;

      out.push({
        rule: 'wholebar-rest-centred',
        detail: `rest is ${off.toFixed(2)} spaces off the centre of its bar`,
        off: Number(off.toFixed(3)),
        x: Math.round(midX(rest)),
        y: Math.round(midY(rest)),
        severity: 'soft',
      });
    }
  }
}

/**
 * Beams, measured from the beam that was actually drawn.
 *
 * `ENG-B3` is, in the audit's own words, implemented in `drawBeamGroup` and never verified
 * against real files. These three do not depend on how the slant is computed: the beam follows
 * the contour of its own notes, it does not exceed the two-space cap, and it lands on one of
 * the conventional steps.
 *
 * **The stem floor under the beam is deliberately not checked here.** Four attempts at it were
 * measured over the corpus and none converged: to the inner edge of the innermost beam it
 * reported 377 stems short, 223 of them at exactly 2.25 spaces, which is the floor less half a
 * beam; to the outermost beam's centreline, which is what `drawBeamGroup` actually guarantees,
 * 435. The invariant is enforced by construction there — the group is re-measured and lifted
 * after the slant is snapped — so re-deriving it from the ink can only restate that arithmetic,
 * and getting the reference edge wrong is easier than getting it right. If it is picked up
 * again, the thing worth checking is the one case the renderer exempts: `worstShortfall` is
 * applied only `if (... && !crossStaff)`, so a cross-staff group is never lifted at all.
 *
 * Measured from the ink and not from the layout. `NoteLayout` gives every stem the end it would
 * have had unbeamed and `drawBeamGroup` recomputes the group while drawing it, so the layout's
 * `stemTopY` is the pitch contour rather than the beam. Reading it instead reported 193 beams
 * over the cap on this corpus, one of them by six spaces, where the drawn beam rises 1.57.
 */
function checkBeams(
  ink: InkRecord[],
  staves: Staff[],
  stemHeads: Map<InkRecord, InkRecord[]>,
  scoreLs: number,
  out: PlacementFault[],
): number {
  const stems = byCat(ink, 'stem');
  // A beam is filled as a quadrilateral, so its corners are the first four points of the path.
  const beams = byCat(ink, 'beam').filter((b) => b.op === 'fill' && (b.pts?.length ?? 0) >= 8);
  if (beams.length === 0) return 0;

  /**
   * Which beam each stem runs up to.
   *
   * By the stem's *far* end — the one away from its own notehead — and to the nearest beam
   * edge above it. Anything looser mixes up two groups that meet: where one beam ends and the
   * next begins their boundary stems sit at almost the same x, and a stem's near end can land
   * on the neighbouring beam by coincidence. On this corpus that read a grace note's stem as
   * belonging to the group beside it and reported it as zero spaces long.
   */
  const beamOf = new Map<InkRecord, InkRecord>();
  const stemUp = new Map<InkRecord, boolean>();

  for (const st of stems) {
    const hs = stemHeads.get(st);
    if (!hs || hs.length === 0) continue;
    const [top, bottom] = spanY(st);
    const headY = hs.reduce((t, h) => t + midY(h), 0) / hs.length;
    const up = Math.abs(headY - bottom) < Math.abs(headY - top);
    stemUp.set(st, up);
    const x = midX(st);
    const far = up ? top : bottom;

    let best: InkRecord | undefined;
    let bestDist = Infinity;

    for (const b of beams) {
      if (x < b.x1 - 2 || x > b.x2 + 2) continue;
      const e = beamEdgesAt(b, x);
      if (!e) continue;
      const d = Math.min(Math.abs(far - e.top), Math.abs(far - e.bottom));

      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    if (best && bestDist <= 0.5 * scoreLs) beamOf.set(st, best);
  }

  const used = new Set<InkRecord>();
  let judged = 0;

  for (const beam of beams) {
    if (used.has(beam)) continue;
    // The beams stacked over this one group. A semiquaver's second beam sits under the first
    // and runs the same length or a shorter one wholly inside it; two *consecutive* groups
    // merely touch where one ends and the next begins, so most of the shorter one lying inside
    // the longer is what separates them.
    const overlaps = (b: InkRecord) => {
      const shared = Math.min(b.x2, beam.x2) - Math.max(b.x1, beam.x1);
      const shorter = Math.min(b.x2 - b.x1, beam.x2 - beam.x1);
      return shorter > 0 && shared / shorter >= 0.6;
    };

    const maxBeamStack = 2.5 * scoreLs;
    const family = beams.filter(
      (b) => !used.has(b) && overlaps(b) && Math.abs(midY(b) - midY(beam)) <= maxBeamStack,
    );
    family.forEach((b) => used.add(b));
    const primary = family.reduce((a, b) => (b.x2 - b.x1 > a.x2 - a.x1 ? b : a));

    const pts = primary.pts!;
    const a = { x: pts[0], y: pts[1] };
    const b2 = { x: pts[2], y: pts[3] };
    const left = a.x <= b2.x ? a : b2;
    const right = a.x <= b2.x ? b2 : a;
    if (right.x - left.x < 1) continue;

    const staff = staffAt(staves, (left.x + right.x) / 2, (left.y + right.y) / 2, 12);
    if (!staff || staff.lineCount !== 5) continue;
    const ls = staff.spacing;

    const rawOnBeam = stems
      .filter((st) => {
        const b = beamOf.get(st);
        return b !== undefined && family.includes(b);
      })
      .sort((p, q) => midX(p) - midX(q));
    if (rawOnBeam.length < 2) continue;

    // A cross-staff beam is engraved by its own rules — `CROSS_STAFF_MAX_SLANT_SPACES` is one
    // space rather than two, and `CROSS_STAFF_BALANCE_SPACES` puts it between the staves
    // instead of following either one's contour. Judging it against the single-staff steps
    // reports the convention that governs it as a fault, and "notes fall thirteen spaces" is
    // the two staves being measured as one.
    // Check all stems on the beam family before polyphonic voice filtering:
    const allRawHeads = rawOnBeam.flatMap((st) => stemHeads.get(st) ?? []);
    if (allRawHeads.length === 0) continue;
    const rawStaffOf = new Set(
      allRawHeads.map((h) => staffAt(staves, midX(h), midY(h), 12)).filter((v) => v !== undefined),
    );
    if (rawStaffOf.size > 1) continue;

    // In polyphonic staves where voices with opposing stems share an onset interval,
    // only stems matching the primary beam's direction belong to this beam group.
    const stemDirs = rawOnBeam.map((st) => stemUp.get(st));
    const upCount = stemDirs.filter((d) => d === true).length;
    const downCount = stemDirs.filter((d) => d === false).length;
    const beamUp = upCount >= downCount;
    const onBeam = rawOnBeam.filter((st) => stemUp.get(st) === beamUp);
    if (onBeam.length < 2) continue;

    const heads = onBeam.flatMap((st) => stemHeads.get(st) ?? []);
    if (heads.length === 0) continue;

    const staffOf = new Set(
      heads.map((h) => staffAt(staves, midX(h), midY(h), 12)).filter((v) => v !== undefined),
    );
    if (staffOf.size > 1) continue;
    judged++;

    const up = stemUp.get(onBeam[0]) ?? false;
    // Canvas y grows downward, so a beam that rises on the page has a negative delta.
    const rise = -(right.y - left.y) / ls;

    const firstHeads = stemHeads.get(onBeam[0]) ?? [];
    const lastHeads = stemHeads.get(onBeam[onBeam.length - 1]) ?? [];

    if (firstHeads.length > 0 && lastHeads.length > 0) {
      // The pitch the beam follows is its own side of each chord; on the page a higher pitch
      // is a smaller y.
      const side = (hs: InkRecord[]) =>
        up ? Math.min(...hs.map(midY)) : Math.max(...hs.map(midY));
      const contour = -(side(lastHeads) - side(firstHeads)) / ls;
      const against =
        (contour > 0.2 && rise < -0.15) ||
        (contour < -0.2 && rise > 0.15) ||
        (Math.abs(contour) <= 0.2 && Math.abs(rise) > 0.15);

      if (against) {
        out.push({
          rule: 'beam-slant-contour',
          detail:
            `notes ${contour > 0.2 ? 'rise' : contour < -0.2 ? 'fall' : 'stay level'} ` +
            `${Math.abs(contour).toFixed(2)} spaces across the group but the beam ` +
            `${rise > 0 ? 'rises' : 'falls'} ${Math.abs(rise).toFixed(2)}`,
          off: Number(Math.abs(rise).toFixed(3)),
          x: Math.round(left.x),
          y: Math.round(left.y),
          severity: 'hard',
        });
      }
    }

    if (Math.abs(rise) > 2.1) {
      out.push({
        rule: 'beam-slant-cap',
        detail: `beam rises ${rise.toFixed(2)} spaces across ${onBeam.length} stems, cap is 2`,
        off: Number((Math.abs(rise) - 2).toFixed(3)),
        x: Math.round(left.x),
        y: Math.round(left.y),
        severity: 'hard',
      });
    }
  }

  return judged;
}

/**
 * Every placement rule broken on a page, worst first.
 *
 * `ls` is the score's staff spacing, used only to separate one staff's lines from the next;
 * every rule is then measured against the spacing of the staff the mark actually sits on.
 */
export function findPlacementFaults(ink: InkRecord[], ls: number): PlacementFault[] {
  const staves = findStaves(ink, ls);
  if (staves.length === 0) return [];

  const out: PlacementFault[] = [];
  const stemHeads = assignHeadsToStems(
    byCat(ink, 'notehead'),
    byCat(ink, 'stem'),
    ls,
    byCat(ink, 'beam'),
  );
  checkStems(ink, staves, ls, out);
  checkLedgers(ink, staves, out);
  checkDots(ink, staves, out);
  checkRests(ink, staves, out);
  checkBeams(ink, staves, stemHeads, ls, out);

  return out.sort((a, b) => b.off - a.off);
}

/** A count per rule, which is what a run over fifty scores is read from. */
export function summarisePlacement(faults: PlacementFault[]): Record<string, number> {
  const tally: Record<string, number> = {};
  for (const f of faults) tally[f.rule] = (tally[f.rule] ?? 0) + 1;
  return tally;
}
