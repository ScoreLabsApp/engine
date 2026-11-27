/**
 * Checks that need to know what the music *is*, not just what ink reached the page.
 *
 * `inkCollisions` asks whether two marks touched. `inkPlacement` asks whether a mark is where
 * it belongs, measured against the staff under it. Neither can ask whether the *right* mark was
 * drawn at all, because the ink no longer remembers the note's pitch, its voice, or the metre.
 * The score layout does, so these rules read that instead.
 *
 * This is the third axis, and it is the one the library audit's own list of
 * "what this audit cannot see" opens with: a wrong-way stem collides with nothing.
 *
 * **What does not belong here: anything about a beam.** `NoteLayout` computes each stem end
 * from its own note, and `drawBeamGroup` then recomputes the whole group — slant, cap, stem
 * ends and all — while drawing it. So `stemTopY` in the layout is the stem the note *would*
 * have had unbeamed, and measuring a beam from it reports the pitch contour rather than the
 * beam: on this corpus it claimed 193 beams broke the two-space cap, one of them by six
 * spaces, where the drawn beam rises 1.57. Beams are measured from the ink, in `inkPlacement`.
 */
import { alterForAccidental, keySignatureAlters, printedAccidental } from '@scorelabs/core';

import type { NoteLayout, NoteheadLayout } from '../layouts/NoteLayout';
import type { ScoreLayout } from '../layouts/ScoreLayout';
import type { Note } from '../models';
import { Clef, KeySignature, StemDirection } from '../models/types';

export interface LayoutFault {
  rule: string;
  detail: string;
  /** How wrong, for ranking. A rule with no natural magnitude reports 1. */
  off: number;
  x: number;
  y: number;
  severity: 'hard' | 'soft';
  /** Where to look, for a fault whose x/y is not enough to find it. */
  where: string;
}

/** Every note on the page, with enough context to say which staff and bar it came from. */
interface Placed {
  nl: NoteLayout;
  page: number;
  system: number;
  staff: number;
  measure: number;
}

function walk(layout: ScoreLayout, maxPages: number): Placed[] {
  const out: Placed[] = [];

  layout.pages.slice(0, maxPages).forEach((page, pageIndex) => {
    page.systemLayouts.forEach((system, systemIndex) => {
      system.staffLayouts.forEach((staff, staffIndex) => {
        staff.measureLayouts.forEach((ml) => {
          ml.noteLayouts.forEach((nl) => {
            out.push({
              nl,
              page: pageIndex,
              system: systemIndex,
              staff: staffIndex,
              measure: ml.measureNumber,
            });
          });
        });
      });
    });
  });

  return out;
}

const positions = (nl: NoteLayout) => nl.noteheadLayouts.map((nh) => nh.staffPosition);

/**
 * Gould p. 13: the stem goes the way of the note *furthest from the middle line*.
 *
 * Not the average — a chord reaching a sixth below the middle line and a third above averages
 * onto the line itself while plainly wanting its stem up. A tie goes down, which is the
 * convention for a single note sitting on the middle line too.
 */
function gouldDirection(staffPositions: number[]): StemDirection {
  const reachAbove = Math.max(...staffPositions);
  const reachBelow = -Math.min(...staffPositions);
  return reachAbove >= reachBelow ? StemDirection.Down : StemDirection.Up;
}

/**
 * A note whose stem direction is decided by the pitches alone.
 *
 * Everything else has a reason to point where it points, and none of those reasons is visible
 * from the pitches: polyphony numbers its voices off against each other, a grace note is always
 * up (Gould p. 126), a rest has no stem to speak of, a two-note tremolo is stemmed as a pair,
 * and a file that states a direction has asked for it. Judging any of them against the furthest-note rule reports the convention that
 * overrode it as a fault.
 */
function judgedByPitch(nl: NoteLayout): boolean {
  return (
    !nl.noteSet.isRest &&
    !nl.noteSet.isGrace &&
    nl.clef !== Clef.Tab &&
    nl.lineCount === 5 &&
    nl.activeVoices <= 1 &&
    nl.noteSet.stemDirection === undefined &&
    // A two-note tremolo is stemmed as one gesture from the pair's furthest note (NOT-O4), so
    // each half judged alone reported the Pathétique's tremolo bass as fourteen wrong stems.
    !nl.noteSet.notes.some((n) => n.tremoloSpan) &&
    nl.noteheadLayouts.length > 0
  );
}

/**
 * A stem the file itself asked to point a particular way must point that way.
 *
 * Independent of everything above: whatever rule the layout applies, a direction stated in the
 * source is the one thing it is not allowed to overrule, and an engraver who wrote it in did so
 * because the default was wrong for that passage.
 */
function checkForcedDirection(all: Placed[], out: LayoutFault[]): void {
  // A beam joining the two staves of a keyboard takes each stem towards it, whatever the file
  // says about the stem: Chopin's Ballade, bar 249, states "up" for notes whose beam runs
  // between the hands under them, and six correctly drawn stems were reported.
  const stavesOfBeam = new Map<string, Set<number>>();

  for (const p of all) {
    const group = p.nl.noteSet.beamGroup;
    if (group === undefined) continue;
    const key = `${p.page}:${p.system}:${group}`;
    if (!stavesOfBeam.has(key)) stavesOfBeam.set(key, new Set());
    stavesOfBeam.get(key)!.add(p.staff);
  }

  const conflictingBeams = new Set<string>();
  const beamDirs = new Map<string, Set<StemDirection>>();

  for (const p of all) {
    const group = p.nl.noteSet.beamGroup;
    const asked = p.nl.noteSet.stemDirection;

    if (group !== undefined && asked !== undefined && !p.nl.noteSet.isRest) {
      const key = `${p.page}:${p.system}:${group}`;
      if (!beamDirs.has(key)) beamDirs.set(key, new Set());
      beamDirs.get(key)!.add(asked);
      if (beamDirs.get(key)!.size > 1) {
        conflictingBeams.add(key);
      }
    }
  }

  const crossStaff = (p: Placed) => {
    const group = p.nl.noteSet.beamGroup;
    return (
      group !== undefined && (stavesOfBeam.get(`${p.page}:${p.system}:${group}`)?.size ?? 0) > 1
    );
  };

  for (const p of all) {
    const asked = p.nl.noteSet.stemDirection;
    if (asked === undefined || p.nl.noteSet.isRest) continue;
    if (crossStaff(p)) continue;
    const group = p.nl.noteSet.beamGroup;
    if (group !== undefined && conflictingBeams.has(`${p.page}:${p.system}:${group}`)) continue;
    if (p.nl.stemDirection === asked) continue;

    out.push({
      rule: 'stem-direction-forced',
      detail: `the file asks for ${asked}, the layout drew ${p.nl.stemDirection}`,
      off: 1,
      x: Math.round(p.nl.x),
      y: Math.round(p.nl.y),
      severity: 'hard',
      where: `p${p.page} staff ${p.staff} bar ${p.measure}`,
    });
  }
}

/** Gould's rule, on the notes where nothing else decides the direction. */
function checkPitchDirection(all: Placed[], out: LayoutFault[]): void {
  for (const p of all) {
    if (!judgedByPitch(p.nl)) continue;
    // A beamed note takes the direction of its whole group, which the next rule checks; the
    // group's extremes are not this note's, so the furthest-note rule does not apply here.
    if (p.nl.noteSet.beamGroup !== undefined) continue;

    const pos = positions(p.nl);
    const want = gouldDirection(pos);
    if (p.nl.stemDirection === want) continue;

    const reachAbove = Math.max(...pos);
    const reachBelow = -Math.min(...pos);

    out.push({
      rule: 'stem-direction',
      detail:
        `stem ${p.nl.stemDirection}, expected ${want} — reaches ${reachAbove} above the middle ` +
        `line and ${reachBelow} below`,
      off: Math.abs(reachAbove - reachBelow) / 2 || 1,
      x: Math.round(p.nl.x),
      y: Math.round(p.nl.y),
      severity: 'hard',
      where: `p${p.page} staff ${p.staff} bar ${p.measure}`,
    });
  }
}

/**
 * Every note under one beam points the same way.
 *
 * A beam is a single stroke across a run of stems; two of them pointing opposite ways is not a
 * beam at all. Grouped per staff, because a cross-staff beam legitimately has the upper staff's
 * notes stemmed one way and the lower staff's the other.
 */
function checkBeamConsistency(all: Placed[], out: LayoutFault[]): void {
  const groups = new Map<string, Placed[]>();

  for (const p of all) {
    const g = p.nl.noteSet.beamGroup;
    if (g === undefined || p.nl.noteSet.isRest) continue;
    const key = `${p.page}:${p.system}:${p.staff}:${p.nl.voiceIndex}:${g}`;
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  }

  for (const [, members] of groups) {
    if (members.length < 2) continue;
    const dirs = new Set(members.map((m) => m.nl.stemDirection));
    if (dirs.size === 1) continue;

    const first = members[0];
    out.push({
      rule: 'beam-stem-conflict',
      detail: `${members.length} notes under one beam, stemmed ${[...dirs].join(' and ')}`,
      off: 1,
      x: Math.round(first.nl.x),
      y: Math.round(first.nl.y),
      severity: 'hard',
      where: `p${first.page} staff ${first.staff} bar ${first.measure}`,
    });
  }
}

/**
 * The stem is drawn the way it says it points.
 *
 * `stemDirection` is a label; `stemTopY` and `stemBottomY` are where the ink goes. An up-stem
 * rises from the lowest notehead and a down-stem falls from the highest, so a stem whose far
 * end is on the wrong side of its own noteheads is drawn against its label whatever the
 * direction logic decided.
 */
function checkStemGeometry(all: Placed[], out: LayoutFault[]): void {
  for (const p of all) {
    const nl = p.nl;
    if (nl.noteSet.isRest || nl.noteheadLayouts.length === 0) continue;
    // A semibreve has no stem, and the layout leaves the two ends on the notehead.
    if (nl.stemTopY === nl.stemBottomY) continue;

    const ys = nl.noteheadLayouts.map((nh) => nh.y);
    const highest = Math.min(...ys);
    const lowest = Math.max(...ys);
    const up = nl.stemDirection === StemDirection.Up;
    // Canvas y grows downward, so an up-stem's far end is the *smaller* number.
    const farEnd = up ? nl.stemTopY : nl.stemBottomY;
    const wrongWay = up ? farEnd > highest : farEnd < lowest;
    if (!wrongWay) continue;

    out.push({
      rule: 'stem-geometry',
      detail:
        `stem says ${nl.stemDirection} but its far end (${farEnd.toFixed(1)}) is on the ` +
        `wrong side of the noteheads (${highest.toFixed(1)}–${lowest.toFixed(1)})`,
      off: 1,
      x: Math.round(nl.x),
      y: Math.round(nl.y),
      severity: 'hard',
      where: `p${p.page} staff ${p.staff} bar ${p.measure}`,
    });
  }
}

/**
 * How many notes each rule actually looked at.
 *
 * A rule reporting zero faults means nothing without this. Most of these rules exclude far more
 * than they judge — the pitch rule skips every beamed, graced, polyphonic and hand-stemmed note
 * — so a score can report a clean sheet because the rule never applied to any of it. Reported
 * alongside the counts so a zero can be told from a no-op.
 */
export interface LayoutCoverage {
  notes: number;
  /** Notes whose direction the file stated, and which `stem-direction-forced` therefore judged. */
  forced: number;
  /** Notes whose direction the pitches alone decide, which `stem-direction` judged. */
  byPitch: number;
  /** Beam groups of two or more notes, which `beam-stem-conflict` judged. */
  beamGroups: number;
  /** Notes carrying a stem, which `stem-geometry` judged. */
  stems: number;
  /** Notes whose printed accidental was read back as a reader would read it. */
  accidentals: number;
  /** Gaps between onsets with nothing but their duration to space them, `spacing-inversion` judged. */
  spacingGaps: number;
}

/** Narrower than this, two gaps are spaced the same: the column positions are rounded. */
const SPACING_TOLERANCE = 1.1;
/**
 * Closer than this in time, in quarters, two onsets are one moment written inexactly: it is
 * shorter than a 256th, the shortest value anyone writes.
 */
const SAME_MOMENT_QUARTERS = 1 / 64;
/** A 32nd: below it the room a gap gets is its notehead's, not its duration's. */
const SHORTEST_JUDGED_QUARTERS = 1 / 8;

/**
 * `spacing-inversion`: in one system, a shorter note given more room than a longer one.
 *
 * Gould pp. 39–42: the space after a note grows with its duration — not in proportion, but
 * never backwards — and a system is spaced by one scale, so a crotchet in one bar does not get
 * less than a quaver in the next. The crushed-bar check asks whether a bar got its minimum; this
 * asks whether the room inside the system was shared out musically.
 *
 * Only the gaps nothing else widens are compared: none where the next onset carries an
 * accidental, a grace note, a clef or a syllable, all of which rightly take room of their own.
 * The columns are the system's merged onsets, which every staff of a bar shares.
 */
function checkSpacingInversion(layout: ScoreLayout, maxPages: number, out: LayoutFault[]): number {
  let judged = 0;

  layout.pages.slice(0, maxPages).forEach((page, pageIndex) => {
    page.systemLayouts.forEach((system, systemIndex) => {
      const gaps: { d: number; w: number; x: number; y: number; measure: number }[] = [];
      const first = system.staffLayouts[0];
      if (!first) return;

      first.measureLayouts.forEach((ml, barIndex) => {
        const columns = ml.onsetColumns ?? [];
        // Every staff's notes in this bar, to see what stands at a column.
        const notes = system.staffLayouts.flatMap(
          (st) => st.measureLayouts[barIndex]?.noteLayouts ?? [],
        );
        const ls = first.staffLineSpacing;
        const tol = Math.max(1.0, ls * 0.4);
        const at = (x: number) =>
          notes.filter((nl) => Math.abs((nl.displacedFromX ?? nl.x) - x) < tol);
        const hasCluster = (nl: (typeof notes)[number]) =>
          nl.noteheadLayouts.some((nh) => Math.abs(nh.x - nl.x) > 0.5);

        const widened = (x0: number, x1: number): boolean =>
          notes.some((nl) => {
            const x = nl.displacedFromX ?? nl.x;
            if (nl.noteSet.notes[0]?.isGrace) return x > x0 - tol && x < x1 + tol;
            if (
              Math.abs(x - x0) < tol &&
              (nl.noteSet.notes.some(
                (n) => n.dotCount > 0 || n.tie || n.tieSpans?.some((t) => t.placement === 'start'),
              ) ||
                nl.noteSet.tuplet !== undefined ||
                hasCluster(nl) ||
                nl.noteSet.isRest)
            )
              return true;
            if (Math.abs(x - x1) >= tol) return false;
            return (
              nl.noteheadLayouts.some((nh) => nh.accidentalX !== undefined) ||
              nl.noteSet.allLyrics.some((l) => l?.text?.trim()) ||
              nl.noteSet.tuplet !== undefined ||
              hasCluster(nl) ||
              nl.noteSet.notes.some((n) => n.clefBefore !== undefined) ||
              !!(nl as unknown as { clefChangeBefore?: unknown }).clefChangeBefore ||
              nl.noteSet.isRest
            );
          });

        for (let k = 0; k + 1 < columns.length; k += 1) {
          const a = columns[k];
          const b = columns[k + 1];
          const d = b.onset - a.onset;
          const w = b.x - a.x;
          if (d <= 0 || d >= SAME_MOMENT_QUARTERS || w < ls * 0.5) continue;

          // `onset-split`: one moment printed as two columns. A file whose triplets are written
          // as a semiquaver, a 64th and a 256th puts the beat a hair either side of itself in
          // each voice, and each hair got a note's worth of room (the library's Moonlight
          // Sonata, bar 7: one beat across three columns).
          out.push({
            rule: 'onset-split',
            detail: `onsets ${+(d * 64).toFixed(2)}/64 of a quarter apart drawn ${(w / ls).toFixed(1)} spaces apart`,
            off: w / ls,
            x: Math.round(a.x),
            y: Math.round(first.y),
            severity: 'hard',
            where: `page ${pageIndex + 1}, system ${systemIndex + 1}, bar ${ml.measureNumber}`,
          });
        }

        // Not the last column: that gap runs to the barline and carries the bar's closing room.
        for (let k = 0; k + 2 < columns.length; k += 1) {
          const a = columns[k];
          const b = columns[k + 1];
          const d = b.onset - a.onset;
          const w = b.x - a.x;
          // 32nd notes and shorter have gaps set at the floor a notehead needs, whatever its value.
          if (d <= SHORTEST_JUDGED_QUARTERS + 1e-6 || w <= 0) continue;
          // A column where only a rest starts, or a syllable, is spaced by its own floors.
          const starting = at(a.x);
          if (
            starting.length === 0 ||
            starting.every((nl) => nl.noteSet.isRest) ||
            starting.some((nl) => nl.noteSet.allLyrics.some((l) => l?.text?.trim()))
          )
            continue;
          if (widened(a.x, b.x)) continue;
          gaps.push({ d, w, x: a.x, y: first.y, measure: ml.measureNumber });
        }
      });

      judged += gaps.length;

      // The worst inversion in the system: the shorter gap furthest wider than a longer one.
      let worst:
        | { short: (typeof gaps)[number]; long: (typeof gaps)[number]; ratio: number }
        | undefined;

      for (const short of gaps) {
        for (const long of gaps) {
          if (short.d >= long.d * 0.99) continue;
          const ratio = short.w / long.w;
          if (ratio > SPACING_TOLERANCE && (!worst || ratio > worst.ratio))
            worst = { short, long, ratio };
        }
      }
      if (!worst) return;

      const fmt = (d: number) => `${+d.toFixed(3)} quarter${d === 1 ? '' : 's'}`;
      out.push({
        rule: 'spacing-inversion',
        detail:
          `${fmt(worst.short.d)} given ${worst.ratio.toFixed(2)}× the room of ${fmt(worst.long.d)} ` +
          `(bar ${worst.long.measure})`,
        off: worst.ratio - 1,
        x: Math.round(worst.short.x),
        y: Math.round(worst.short.y),
        severity: 'soft',
        where: `page ${pageIndex + 1}, system ${systemIndex + 1}, bar ${worst.short.measure}`,
      });
    });
  });

  return judged;
}

/** A note tied *from* an earlier one sounds the pitch it was tied from and prints nothing. */
function isTieContinuation(note: Note): boolean {
  const spans = note.tieSpans ?? [];
  return spans.some((s) => s.placement === 'stop' || s.placement === 'continue');
}

/**
 * Would a reader play the note that was written?
 *
 * This is the one question about accidentals worth asking from outside the code that decides
 * them. `resolveMeasureAccidentals` works out which signs to print; re-deriving that rule here
 * would only restate it. So instead this reconstructs the pitch a *reader* would sound — key
 * signature, then every accidental actually printed earlier in the bar, letter by letter and
 * octave by octave — and compares it with the pitch the note really is.
 *
 * A mismatch means the page says something other than the music: a missing accidental, one
 * printed for the wrong alteration, or a resolution that never reached the notehead. It catches
 * all three without knowing how any of them happened, and it catches them wherever in the
 * pipeline they were introduced.
 *
 * The redundant case — a sign that is correct but did not need printing — is reported softly
 * and separately, because it costs the reader nothing but width.
 */
/** The key signature in force on a staff at a bar, from the staff's own bars up to it. */
function keyInForce(
  layout: ScoreLayout,
  partIndex: number,
  staffIndex: number,
  measureIndex: number,
): KeySignature | undefined {
  const measures = layout.score?.parts[partIndex]?.staves[staffIndex]?.measures ?? [];

  for (let i = Math.min(measureIndex, measures.length - 1); i >= 0; i -= 1) {
    const key = measures[i]?.keySignature;
    if (key !== undefined) return key;
  }
  return undefined;
}

function checkAccidentals(layout: ScoreLayout, maxPages: number, out: LayoutFault[]): number {
  let judged = 0;
  /**
   * The key signature in force on each staff, carried across measures and systems — keyed by
   * the staff itself, not its place in the system: a full score hides silent staves (FIV-E1),
   * so the fifth staff of one system is not the fifth of the next, and keying by position read
   * the Requiem's naturals against another instrument's key.
   */
  const runningKey = new Map<string, KeySignature | undefined>();

  layout.pages.slice(0, maxPages).forEach((page, pageIndex) => {
    page.systemLayouts.forEach((system) => {
      system.staffLayouts.forEach((staff, staffIndex) => {
        const staffKey = `${staff.partIndex}:${staff.staffIndex}`;

        staff.measureLayouts.forEach((ml) => {
          const measure = ml.measure;
          if (!measure) return;
          if (measure.keySignature !== undefined) runningKey.set(staffKey, measure.keySignature);
          // A full score hides a silent staff, and a key change in a bar where the staff is hidden
          // never passes through here: the Nutcracker's trombones came back after the change and
          // were read in the old key — 170 false misreads. The staff's own bars say which is in force.
          const keyAlters = keySignatureAlters(
            keyInForce(layout, staff.partIndex, staff.staffIndex, ml.measureIndex) ??
              runningKey.get(staffKey),
          );

          // The notehead each note was drawn as, so the sign in front of it can be read off.
          const headOf = new Map<Note, NoteheadLayout>();

          for (const nl of ml.noteLayouts) {
            for (const nh of nl.noteheadLayouts) headOf.set(nh.note, nh);
          }

          // Every note of the bar in time order across voices — an accidental in one voice
          // governs the others on the same staff, so they cannot be walked separately.
          const events: { onset: number; note: Note }[] = [];

          for (const voice of measure.voices) {
            let onset = 0;

            for (const noteSet of voice) {
              for (const note of noteSet.notes) {
                if (!note.isRest && note.pitch) events.push({ onset, note });
              }
              if (!noteSet.isGrace) onset += noteSet.getDurationValue();
            }
          }
          events.sort((a, b) => a.onset - b.onset);

          /** What each letter in each octave sounds like so far, to a reader of this bar. */
          const heard = new Map<string, number>();

          for (const { note } of events) {
            const pitch = note.pitch!;
            const nh = headOf.get(note);
            if (!nh) continue;
            const key = `${pitch.step}:${pitch.octave}`;
            const before = heard.get(key) ?? keyAlters.get(pitch.step) ?? 0;
            const sign = printedAccidental(nh.note, nh.resolvedAccidental);

            if (sign) heard.set(key, alterForAccidental(sign));
            const after = heard.get(key) ?? keyAlters.get(pitch.step) ?? 0;
            // A tied-to note sounds what it was tied from, whatever the bar has said since.
            if (isTieContinuation(note)) continue;
            judged++;

            if (after !== pitch.alter) {
              out.push({
                rule: 'accidental-misread',
                detail:
                  `${pitch.step}${pitch.octave} is written alter ${pitch.alter} but a reader ` +
                  `would sound ${after}${sign ? ` after the ${sign} printed here` : ' (nothing printed)'}`,
                off: Math.abs(after - pitch.alter),
                x: Math.round(nh.x),
                y: Math.round(nh.y),
                severity: 'hard',
                where: `p${pageIndex} staff ${staffIndex} bar ${ml.measureNumber}`,
              });
            } else if (sign && before === pitch.alter && !note.accidentalDisplay) {
              out.push({
                rule: 'accidental-redundant',
                detail: `${sign} on ${pitch.step}${pitch.octave} restates what is already sounding`,
                off: 0.5,
                x: Math.round(nh.x),
                y: Math.round(nh.y),
                severity: 'soft',
                where: `p${pageIndex} staff ${staffIndex} bar ${ml.measureNumber}`,
              });
            }
          }
        });
      });
    });
  });

  return judged;
}

/** Every layout rule broken in the pages checked, worst first. */
export function findLayoutFaults(
  layout: ScoreLayout,
  maxPages: number,
): { faults: LayoutFault[]; coverage: LayoutCoverage } {
  const all = walk(layout, maxPages);
  const out: LayoutFault[] = [];

  checkForcedDirection(all, out);
  checkPitchDirection(all, out);
  checkBeamConsistency(all, out);
  checkStemGeometry(all, out);
  const notesRead = checkAccidentals(layout, maxPages, out);
  const spacingGaps = checkSpacingInversion(layout, maxPages, out);

  const beamKeys = new Set<string>();
  const beamSeen = new Map<string, number>();

  for (const p of all) {
    const g = p.nl.noteSet.beamGroup;
    if (g === undefined || p.nl.noteSet.isRest) continue;
    const key = `${p.page}:${p.system}:${p.staff}:${p.nl.voiceIndex}:${g}`;
    const n = (beamSeen.get(key) ?? 0) + 1;
    beamSeen.set(key, n);
    if (n >= 2) beamKeys.add(key);
  }

  const coverage: LayoutCoverage = {
    notes: all.filter((p) => !p.nl.noteSet.isRest).length,
    forced: all.filter((p) => !p.nl.noteSet.isRest && p.nl.noteSet.stemDirection !== undefined)
      .length,
    byPitch: all.filter((p) => judgedByPitch(p.nl) && p.nl.noteSet.beamGroup === undefined).length,
    beamGroups: beamKeys.size,
    accidentals: notesRead,
    spacingGaps,
    stems: all.filter(
      (p) =>
        !p.nl.noteSet.isRest &&
        p.nl.noteheadLayouts.length > 0 &&
        p.nl.stemTopY !== p.nl.stemBottomY,
    ).length,
  };

  return { faults: out.sort((a, b) => b.off - a.off), coverage };
}

/** A count per rule, which is what a run over fifty scores is read from. */
export function summariseLayout(faults: LayoutFault[]): Record<string, number> {
  const tally: Record<string, number> = {};
  for (const f of faults) tally[f.rule] = (tally[f.rule] ?? 0) + 1;
  return tally;
}
