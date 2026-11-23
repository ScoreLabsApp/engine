import { keySignatureAlters } from '@scorelabs/core';
import React, { useEffect, useRef, useState } from 'react';

import type { ScoreLayout } from '../../layouts/ScoreLayout';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { spelledNoteName } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { NoteSelection } from '../hooks/types';
import { getEffectiveClefAt } from '../utils/measureClipboard';
import { boxOf } from './geometry';
import { classifyTouches, isPalm, notePenActivity, onlyPalms } from './palmGuard';
import { PenAlternative, penAlternatives } from './penAlternatives';
import {
  PenBar,
  commitPenSymbols,
  locateBar,
  locateGroupBar,
  nearStaff,
  onStaccatoSpot,
  penContext,
  penNotePitches,
  scratchOut,
  symbolDuration,
} from './penCommit';
import { markPenGhostTap, markPenPitchDrag } from './penEvents';
import { AccidentalSign, PenPoint, PenStroke, Recognition, recognize } from './recognize';

/** What the pen wrote, for the editor to apply. `cursor` is null when nothing new was written. */
export interface PenWrite {
  score: Score;
  cursor: NoteSelection | null;
  notes: number;
  rests: number;
  chords: number;
  ties: number;
  /** Hairpins, dynamics, tuplets and articulations put on notes. */
  marks?: number;
  erased: number;
  /** Picked from the alternatives row: it replaces what the last write put there. */
  alternative?: boolean;
  /** Pitches of the last newly written note/chord, for immediate audio feedback. */
  previewPitches?: Pitch[];
  /** Part and measure index that were written to. */
  partIndex?: number;
  measureIndex?: number;
}

interface PenOverlayProps {
  layout: ScoreLayout;
  pageIndex: number;
  score: Score;
  voiceIndex: number;
  /** Off outside edit mode, during playback and in review: the pen then acts like a mouse. */
  enabled: boolean;
  /** Stylus is in Pointer/Select mode: keep pen detection & scroll lock, skip handwriting ink. */
  selectOnly?: boolean;
  /** Stylus is in Erase mode: dragging across notes silences them directly without drawing ink. */
  eraseOnly?: boolean;
  /** Page units per CSS pixel: 1 inside a CSS-scaled page, the zoom level otherwise. */
  scale: number;
  /**
   * Draw mode: a finger or a mouse writes too, for a tablet with no stylus. Two fingers still
   * scroll and zoom (the editor's own `useTouchNavigation`); a tap still selects.
   */
  drawWithAnyPointer?: boolean;
  /** True when `(x, y)` in page units hits a span handle that should drag immediately without ink. */
  canBypassInkAt?: (x: number, y: number) => boolean;
  /** True when `(x, y)` in page units lands on a pitched notehead that a pen hold can grab. */
  hasDraggableNoteAt?: (x: number, y: number) => boolean;
  /** The hover ghost is showing the note a press would enter: a stylus tap enters it. */
  hasGhostNote?: boolean;
  /** A stylus touched the score: the editor gives fingers back to scrolling. */
  onPenSeen?: () => void;
  /** Registers an imperative undo handler for popping uncommitted ink strokes before score undo. */
  onRegisterInkUndo?: (undoFn: (() => boolean) | null) => void;
  onWrite: (write: PenWrite) => void;
}

/**
 * How long a pen must rest on a notehead before it picks the note up to change its pitch.
 * Long enough that a small notehead scribbled on top of a note — to correct it — is still ink.
 */
const PEN_GRAB_NOTE_MS = 450;
/**
 * Resting means the nib barely moved: within this many staff spaces of where it landed, and
 * no more than `PEN_GRAB_TRAVEL` of travel in all. A scribbled head stays small but travels.
 */
const PEN_GRAB_SLOP = 0.3;
const PEN_GRAB_TRAVEL = 0.6;
/** A stylus press on the hover ghost enters it if it is this quick (ms)... */
const GHOST_PRESS_MS = 400;
/** ...and the nib slides no further than this many CSS pixels, or half a space. */
const GHOST_PRESS_PX = 6;
/**
 * How far from a staff's outer lines, in staff spaces, a stroke may start and still be drawn.
 * Further away it is ignored: no ink, no reading. A fingertip writes much larger than a pen.
 */
const INK_REACH: Record<string, number> = { pen: 7, touch: 14, mouse: 7 };

/**
 * How long the writing has to rest before it is read: enough to look at the staff and reach
 * for the next mark. A fingertip is slower to place than a nib.
 */
const SETTLE_MS: Record<string, number> = { pen: 650, touch: 1200, mouse: 750 };
/** Further wait when what is there so far reads as unfinished — a sign with no note yet. */
const UNFINISHED_MS = 1200;
/** A pen actively moving in hover holds the reading this long at most (stationary hover does not). */
const HOVER_HOLD_MS = 1200;
/** Duration of the smooth blue-ink fade into engraved notation after a commit (ms). */
const COMMIT_FADE_MS = 180;
/** How long the alternatives row stays after a write. */
const CHOICES_MS = 6000;

const SIGN_GLYPH: Record<AccidentalSign, string> = { sharp: '♯', flat: '♭', natural: '♮' };
/** How long ink that could not be read stays on the page, red, with the reason, before it fades. */
const REJECT_MS = 1800;

/** Why ink was refused, as the key of the message shown next to it. */
type RefusalKey =
  | 'penUnreadable'
  | 'penDoesNotFit'
  | 'penOffStaff'
  | 'penNothingToErase'
  | 'penTieNoNotes';

const REFUSAL: Record<string, RefusalKey> = {
  'no-bar': 'penOffStaff',
  'unknown-marks': 'penUnreadable',
  'scratch-and-notes': 'penUnreadable',
  'no-target': 'penUnreadable',
  overflow: 'penDoesNotFit',
  'scratch-over-nothing': 'penNothingToErase',
  'tie-no-notes': 'penTieNoNotes',
};

const INK = '#1d4ed8';
const INK_REJECTED = '#dc2626';
const SVG_NS = 'http://www.w3.org/2000/svg';

function pathData(stroke: PenStroke): string {
  if (stroke.length === 0) return '';
  if (stroke.length === 1) {
    return `M ${stroke[0].x.toFixed(1)} ${stroke[0].y.toFixed(1)} l 0.01 0`;
  }
  if (stroke.length === 2) {
    return `M ${stroke[0].x.toFixed(1)} ${stroke[0].y.toFixed(1)} L ${stroke[1].x.toFixed(1)} ${stroke[1].y.toFixed(1)}`;
  }

  // Smooth quadratic midpoint curve for fluid handwriting feel.
  const d = [`M ${stroke[0].x.toFixed(1)} ${stroke[0].y.toFixed(1)}`];

  for (let i = 1; i < stroke.length - 1; i++) {
    const mx = (stroke[i].x + stroke[i + 1].x) / 2;
    const my = (stroke[i].y + stroke[i + 1].y) / 2;
    d.push(
      `Q ${stroke[i].x.toFixed(1)} ${stroke[i].y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`,
    );
  }

  const last = stroke[stroke.length - 1];
  d.push(`L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`);
  return d.join(' ');
}

function strokeWidthFor(stroke: PenStroke, baseSpace: number): number {
  let sum = 0;
  let count = 0;

  for (const pt of stroke) {
    if (pt.p !== undefined && pt.p > 0) {
      sum += pt.p;
      count++;
    }
  }

  const pressure = count > 0 ? Math.max(0.15, Math.min(1, sum / count)) : 0.5;
  return baseSpace * (0.11 + 0.12 * pressure);
}

/**
 * Dev builds only: what a stroke group was read as, posted to the dev server (see
 * `penLogPlugin` in vite.config.ts) so handwriting from a tablet can be replayed and tuned.
 */
function devLog(entry: Record<string, unknown>) {
  if (!import.meta.env.DEV) return;
  try {
    void fetch('/__pen-log', {
      method: 'POST',
      body: JSON.stringify({ at: new Date().toISOString(), ...entry }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Logging must never get in the way of writing.
  }
}

const pathLength = (stroke: PenStroke) => {
  let len = 0;

  for (let i = 1; i < stroke.length; i++) {
    len += Math.hypot(stroke[i].x - stroke[i - 1].x, stroke[i].y - stroke[i - 1].y);
  }
  return len;
};

const roundStroke = (stroke: PenStroke) =>
  stroke.map((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]);

const sameBar = (a: PenBar | null, b: PenBar | null) =>
  !!a &&
  !!b &&
  a.staff.partIndex === b.staff.partIndex &&
  a.staff.staffIndex === b.staff.staffIndex &&
  a.measure.measureIndex === b.measure.measureIndex;

/**
 * Pen note entry for one page.
 *
 * A pen writes; a finger and a mouse do what they always did. The browser says which is which:
 * every pointer event carries a `pointerType` of `pen`, `touch` or `mouse`, so pen events are
 * taken here before the score canvas sees them, and everything else passes through untouched.
 * In draw mode a finger and a mouse are taken too.
 *
 * Strokes collect while the pen keeps writing in one bar. When it rests for `SETTLE_MS`, or
 * starts writing in another bar, the strokes are read and written into the score. Anything that
 * cannot be read turns red and fades, and nothing is written — a guess would be worse.
 */
export function PenOverlay({
  layout,
  pageIndex,
  score,
  voiceIndex,
  enabled,
  selectOnly = false,
  eraseOnly = false,
  scale,
  drawWithAnyPointer = false,
  canBypassInkAt,
  hasDraggableNoteAt,
  hasGhostNote = false,
  onPenSeen,
  onRegisterInkUndo,
  onWrite,
}: PenOverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const { t, noteNameStyle } = useTranslation();
  // Active bar beat guides and live pitch/ledger-line preview under the stylus nib.
  const [guide, setGuide] = useState<{
    barX: number;
    barWidth: number;
    staffY: number;
    space: number;
    beats: number;
    nib?: { x: number; snappedY: number; staffPos: number; label: string };
  } | null>(null);
  // Why the last ink was refused, shown beside it while it fades. In page units.
  const [notice, setNotice] = useState<{
    x: number;
    y: number;
    key: RefusalKey;
    /** CSS pixels per page unit on screen when it was shown, to keep the text a readable size. */
    onScreen: number;
  } | null>(null);
  // Other readings of what was just written, as a row of buttons beside it. In page units.
  const [choices, setChoices] = useState<{
    x: number;
    y: number;
    onScreen: number;
    items: { label: string; apply: () => void }[];
  } | null>(null);
  // The score the last write produced: once the score is anything else, its choices are stale.
  const writtenRef = useRef<Score | null>(null);

  useEffect(() => {
    if (choices && score !== writtenRef.current) setChoices(null);
  }, [score, choices]);

  useEffect(() => {
    if (!choices) return;
    const timer = window.setTimeout(() => setChoices(null), CHOICES_MS);
    return () => window.clearTimeout(timer);
  }, [choices]);

  // The handlers live for the life of the page; these keep them reading the latest props.
  const latest = useRef({
    layout,
    pageIndex,
    score,
    voiceIndex,
    enabled,
    selectOnly,
    eraseOnly,
    drawWithAnyPointer,
    canBypassInkAt,
    hasDraggableNoteAt,
    hasGhostNote,
    onPenSeen,
    onRegisterInkUndo,
    onWrite,
    t,
    noteNameStyle,
  });
  latest.current = {
    layout,
    pageIndex,
    score,
    voiceIndex,
    enabled,
    selectOnly,
    eraseOnly,
    drawWithAnyPointer,
    canBypassInkAt,
    hasDraggableNoteAt,
    hasGhostNote,
    onPenSeen,
    onRegisterInkUndo,
    onWrite,
    t,
    noteNameStyle,
  };

  // In draw mode one finger writes, so the browser must not scroll on it. Two fingers pan and
  // zoom through the editor's own pinch handling, which works from touch events.
  const baseTouchAction = enabled && drawWithAnyPointer ? 'none' : '';
  useEffect(() => {
    const host = rootRef.current?.parentElement;
    if (!host) return;
    host.style.touchAction = baseTouchAction;
    if (enabled) {
      host.style.userSelect = 'none';
      host.style.setProperty('-webkit-user-select', 'none');
      host.style.setProperty('-webkit-touch-callout', 'none');
    }
    return () => {
      host.style.touchAction = '';
      host.style.userSelect = '';
      host.style.removeProperty('-webkit-user-select');
      host.style.removeProperty('-webkit-touch-callout');
    };
  }, [baseTouchAction, enabled]);

  const page = layout.pages[pageIndex];
  const width = page?.width ?? 0;
  const height = page?.height ?? 0;

  useEffect(() => {
    const root = rootRef.current;
    const host = root?.parentElement;
    const svg = svgRef.current;
    if (!root || !host || !svg) return;

    const group: {
      strokes: PenStroke[];
      paths: SVGPathElement[];
      pointerTypes: string[];
      bar: PenBar | null;
      /** Already given the extra wait for unfinished-looking ink. */
      waited: boolean;
      /** When the last stroke ended, for the hover hold. */
      lastEnd: number;
    } = {
      strokes: [],
      paths: [],
      pointerTypes: [],
      bar: null,
      waited: false,
      lastEnd: 0,
    };
    let active: {
      id: number;
      type: string;
      stroke: PenStroke;
      path: SVGPathElement;
      /** When it touched down, to tell a tap from a short mark. */
      at: number;
    } | null = null;
    let settleTimer: number | undefined;
    const fading = new Set<SVGPathElement>();
    // Fingers on the glass. A second one makes it a pinch or a pan, never ink, until all lift.
    const touches = new Set<number>();
    let multiTouch = false;
    // The kind of pointer that last pressed on the page, so a pen's long press or barrel button
    // is not taken for a right click.
    let lastDownType = '';

    // Ink no stroke, group or fade owns any more is removed, whatever left it behind.
    const sweep = () => {
      const owned = new Set<Element>([...group.paths, ...fading]);
      if (active) owned.add(active.path);
      Array.from(svg.children).forEach((c) => {
        if (!owned.has(c)) c.remove();
      });
    };

    const dropActive = () => {
      active?.path.remove();
      active = null;
    };

    const toPage = (e: PointerEvent): PenPoint => {
      const rect = root.getBoundingClientRect();
      const k = rect.width / (width || 1);
      const p = typeof e.pressure === 'number' && e.pressure > 0 ? e.pressure : 0.5;
      return { x: (e.clientX - rect.left) / k, y: (e.clientY - rect.top) / k, p };
    };

    const updateGuideAt = (bar: PenBar | null, pt?: PenPoint) => {
      if (!bar || latest.current.selectOnly || latest.current.eraseOnly) {
        setGuide(null);
        return;
      }

      const { score: curScore, noteNameStyle: style } = latest.current;
      const mIdx = bar.measure.measureIndex;
      const ts = curScore.getTimeSignatureAt(mIdx);
      const space = bar.frame.space;
      let nib: { x: number; snappedY: number; staffPos: number; label: string } | undefined;

      if (pt) {
        const staffPos = Math.round((bar.staff.y - pt.y) / (space / 2));

        if (Math.abs(staffPos) <= 12) {
          const clef = getEffectiveClefAt(
            curScore,
            bar.staff.partIndex,
            bar.staff.staffIndex,
            mIdx,
          );
          const keyAlters = keySignatureAlters(curScore.getKeySignatureAt(mIdx));
          const natural = Pitch.fromStaffPosition(clef, staffPos);
          const alter = keyAlters.get(natural.step) ?? 0;
          const pitched = natural.withAlter(alter);
          nib = {
            x: pt.x,
            snappedY: bar.staff.y - staffPos * (space / 2),
            staffPos,
            label: `${spelledNoteName(pitched.step, pitched.alter, style)}${pitched.octave}`,
          };
        }
      }

      setGuide({
        barX: bar.measure.x,
        barWidth: bar.measure.width,
        staffY: bar.staff.y,
        space,
        beats: ts.beats,
        nib,
      });
    };

    const fadeCommitted = (paths: SVGPathElement[]) => {
      paths.forEach((p) => {
        p.style.transition = `opacity ${COMMIT_FADE_MS}ms ease-out`;
        p.style.opacity = '0';
        fading.add(p);
      });
      window.setTimeout(() => {
        paths.forEach((p) => {
          p.remove();
          fading.delete(p);
        });
      }, COMMIT_FADE_MS + 20);
    };

    const clearGroup = (fade = false) => {
      const paths = group.paths;
      group.strokes = [];
      group.pointerTypes = [];
      group.paths = [];
      group.bar = null;
      group.waited = false;
      if (fade && paths.length > 0) fadeCommitted(paths);
      else paths.forEach((p) => p.remove());
    };

    let noticeTimer: number | undefined;

    const reject = (outcome: string) => {
      const pts = group.strokes.flat();

      if (pts.length) {
        window.clearTimeout(noticeTimer);
        setNotice({
          x: Math.min(...pts.map((p) => p.x)),
          y: Math.min(...pts.map((p) => p.y)),
          key: REFUSAL[outcome] ?? 'penUnreadable',
          onScreen: root.getBoundingClientRect().width / (width || 1),
        });
        noticeTimer = window.setTimeout(() => setNotice(null), REJECT_MS);
      }

      const paths = group.paths;
      group.strokes = [];
      group.pointerTypes = [];
      group.paths = [];
      group.bar = null;
      group.waited = false;
      paths.forEach((p) => {
        p.setAttribute('stroke', INK_REJECTED);
        fading.add(p);
      });
      window.setTimeout(() => {
        paths.forEach((p) => {
          p.remove();
          fading.delete(p);
        });
      }, REJECT_MS);
    };

    // Reading must never leave ink behind: a failure is shown like any other refusal.
    const flush = () => {
      window.clearTimeout(settleTimer);
      settleTimer = undefined;

      try {
        readGroup();
      } catch (err) {
        console.error('Pen ink could not be read', err);
        if (group.strokes.length > 0) reject('error');
      }
      sweep();
    };

    const groupBar = () =>
      locateGroupBar(latest.current.layout, latest.current.pageIndex, group.strokes) ?? group.bar;

    // A sign or a mark that reads as nothing yet is most likely waiting for the rest of it. So is
    // a filled head with no stem from a pen: pen writers often put the heads down first and add
    // the stems after.
    const looksUnfinished = () => {
      const bar = groupBar();
      if (!bar) return false;
      try {
        const read = recognize(
          group.strokes,
          bar.frame,
          penContext(bar, latest.current.voiceIndex),
        );
        if (read.unknown.length > 0) return true;
        const byPen = group.pointerTypes[group.pointerTypes.length - 1] === 'pen';
        return byPen && read.symbols.some((s) => s.kind === 'note' && s.filled && !s.stem);
      } catch {
        return false;
      }
    };

    const onSettle = () => {
      settleTimer = undefined;
      if (!group.waited && looksUnfinished()) {
        group.waited = true;
        settleTimer = window.setTimeout(flush, UNFINISHED_MS);
        return;
      }
      flush();
    };

    const armSettle = (type: string) => {
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(onSettle, SETTLE_MS[type] ?? SETTLE_MS.pen);
    };

    /** Labels and actions for the other readings of what was just written. */
    const offerChoices = (
      read: Recognition,
      before: Score,
      bar: PenBar,
      voice: number,
      at: { x: number; y: number },
    ) => {
      const { t: tr, noteNameStyle: style } = latest.current;
      const m = bar.measure.measureIndex;
      const clef = getEffectiveClefAt(before, bar.staff.partIndex, bar.staff.staffIndex, m);
      const keyAlters = keySignatureAlters(before.getKeySignatureAt(m));

      const label = (alt: PenAlternative): string => {
        if (alt.kind === 'without-sign') {
          return tr.penWithoutSign.replace('{sign}', SIGN_GLYPH[alt.sign]);
        }

        const s = alt.symbols[alt.index];

        if (alt.kind === 'duration') {
          const { duration } = symbolDuration(s);
          const name = tr[duration as keyof typeof tr];
          return typeof name === 'string' ? name : duration;
        }
        if (s.kind !== 'note') return '';
        return penNotePitches(s, clef, keyAlters)
          .map(({ pitch }) => `${spelledNoteName(pitch.step, pitch.alter, style)}${pitch.octave}`)
          .join(' ');
      };

      /** Writes another reading in place of this one, from the score as it was before. */
      const recommit = (symbols: Recognition['symbols'], marks: Recognition['marks']) => {
        const result = commitPenSymbols(before, bar, voice, symbols, read.ties, marks);
        setChoices(null);
        if (!result.ok) return;
        writtenRef.current = result.score;
        latest.current.onWrite({
          score: result.score,
          cursor: result.cursor,
          notes: result.notes,
          rests: result.rests,
          chords: result.chords,
          ties: result.ties,
          marks: result.marks,
          erased: 0,
          alternative: true,
        });
      };

      const items = penAlternatives(read).map((alt) => ({
        label: label(alt),
        apply: () => recommit(alt.symbols, read.marks),
      }));

      // Handwritten letters are easy to misread: the dynamics closest to the one read come next.
      const dynamicAt = read.marks.findIndex((mk) => mk.kind === 'dynamic');
      const dynamic = read.marks[dynamicAt];

      if (dynamic?.kind === 'dynamic') {
        for (const value of dynamic.others) {
          items.push({
            label: value,
            apply: () =>
              recommit(
                read.symbols,
                read.marks.map((mk, i) => (i === dynamicAt ? { ...dynamic, value } : mk)),
              ),
          });
        }
      }
      if (items.length === 0) return;
      setChoices({
        ...at,
        onScreen: root.getBoundingClientRect().width / (width || 1),
        items,
      });
    };

    const readGroup = () => {
      if (group.strokes.length === 0) return;

      const { score: current, voiceIndex: voice, onWrite: write } = latest.current;
      // The bar is settled from all the ink, not the first touch: a stem is often started far
      // above the staff it belongs to.
      const bar = groupBar();
      let read: ReturnType<typeof recognize> | null = null;
      const log = (outcome: string) =>
        devLog({
          outcome,
          pointerTypes: group.pointerTypes,
          bar: bar && {
            part: bar.staff.partIndex,
            staff: bar.staff.staffIndex,
            measure: bar.measure.measureIndex,
            x: Math.round(bar.measure.x),
            width: Math.round(bar.measure.width),
          },
          frame: bar?.frame,
          scale: root.getBoundingClientRect().width / (width || 1),
          strokes: group.strokes.map(roundStroke),
          read,
        });

      const refuse = (outcome: string) => {
        log(outcome);
        reject(outcome);
      };

      if (!bar) return refuse('no-bar');

      read = recognize(group.strokes, bar.frame, penContext(bar, voice));

      const hasRecognized =
        read.symbols.length > 0 || read.ties.length > 0 || read.marks.length > 0;

      if (read.unknown.length > 0 && !hasRecognized) return refuse('unknown-marks');

      if (read.scratches.length > 0) {
        // Scratching and writing are kept apart: a scratch on its own erases.
        if (hasRecognized) {
          return refuse('scratch-and-notes');
        }

        let next = current;
        let erased = 0;

        for (const s of read.scratches) {
          const done = scratchOut(next, bar, voice, s.box);

          if (done) {
            next = done.score;
            erased += done.count;
          }
        }
        if (erased === 0) return refuse('scratch-over-nothing');
        log('erased');
        clearGroup(true);
        setGuide(null);
        write({ score: next, cursor: null, notes: 0, rests: 0, chords: 0, ties: 0, erased });
        return;
      }

      const result = commitPenSymbols(current, bar, voice, read.symbols, read.ties, read.marks);
      if (!result.ok) return refuse(result.reason);
      log(read.unknown.length > 0 ? 'written-partial' : 'written');
      const pts = group.strokes.flat();
      const at = {
        x: Math.min(...pts.map((p) => p.x)),
        y: Math.min(...pts.map((p) => p.y)),
      };

      // Partial commit: if a few strokes were unrecognized alongside valid notes, commit the
      // valid notes and only turn the unrecognized stroke(s) red instead of discarding the bar.
      if (read.unknown.length > 0) {
        const unknownSet = new Set(read.unknown);
        const committedPaths: SVGPathElement[] = [];
        const rejectedPaths: SVGPathElement[] = [];
        const rejectedPts: PenPoint[] = [];

        group.paths.forEach((p, idx) => {
          if (unknownSet.has(idx)) {
            rejectedPaths.push(p);
            rejectedPts.push(...(group.strokes[idx] ?? []));
          } else {
            committedPaths.push(p);
          }
        });

        group.strokes = [];
        group.pointerTypes = [];
        group.paths = [];
        group.bar = null;
        group.waited = false;
        if (committedPaths.length > 0) fadeCommitted(committedPaths);

        if (rejectedPts.length > 0) {
          window.clearTimeout(noticeTimer);
          setNotice({
            x: Math.min(...rejectedPts.map((p) => p.x)),
            y: Math.min(...rejectedPts.map((p) => p.y)),
            key: 'penUnreadable',
            onScreen: root.getBoundingClientRect().width / (width || 1),
          });
          noticeTimer = window.setTimeout(() => setNotice(null), REJECT_MS);
        }
        rejectedPaths.forEach((p) => {
          p.setAttribute('stroke', INK_REJECTED);
          fading.add(p);
        });
        window.setTimeout(() => {
          rejectedPaths.forEach((p) => {
            p.remove();
            fading.delete(p);
          });
        }, REJECT_MS);
      } else {
        clearGroup(true);
      }

      setGuide(null);
      writtenRef.current = result.score;
      write({
        score: result.score,
        cursor: result.cursor,
        notes: result.notes,
        rests: result.rests,
        chords: result.chords,
        ties: result.ties,
        marks: result.marks,
        erased: 0,
        previewPitches: result.previewPitches,
        partIndex: result.partIndex,
        measureIndex: result.measureIndex,
      });
      offerChoices(read, current, bar, voice, at);
    };

    // Only strokes that start on the score itself: buttons floating over the page (the quick
    // actions bar, the cursor's handles) keep working with every pointer.
    const onScore = (e: Event) => (e.target as Element | null)?.tagName === 'CANVAS';
    const writes = (e: PointerEvent) =>
      latest.current.enabled &&
      !latest.current.selectOnly &&
      !latest.current.eraseOnly &&
      onScore(e) &&
      (e.pointerType === 'pen' || latest.current.drawWithAnyPointer);
    const restingTouchAction = () =>
      latest.current.enabled &&
      !latest.current.selectOnly &&
      !latest.current.eraseOnly &&
      latest.current.drawWithAnyPointer
        ? 'none'
        : '';

    let grabTimer: number | undefined;
    // Active canvas pointer session handed off after a stationary pen hold or in Select mode.
    let delegatedDrag: {
      id: number;
      canvas: Element;
      startClientX: number;
      startClientY: number;
      moved: boolean;
    } | null = null;
    // Hardware stylus eraser tail (`button === 5` or `buttons & 32` on Surface/Wacom/Android pens).
    let eraserSession: {
      id: number;
      stroke: PenStroke;
      path: SVGPathElement;
    } | null = null;
    // A stroke started too far from any staff: followed, never drawn. A tap still clicks.
    let ignored: { id: number; type: string; startX: number; startY: number } | null = null;

    const clearHoldTimers = () => {
      window.clearTimeout(grabTimer);
      grabTimer = undefined;
    };

    const dispatchCanvasMouse = (
      target: Element | null,
      type: 'mousedown' | 'mousemove' | 'mouseup',
      clientX: number,
      clientY: number,
      buttons = 0,
      pitchDrag = false,
      ghostTap = false,
    ) => {
      if (!target) return;
      const ev = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX,
        clientY,
        button: 0,
        buttons,
      });
      if (pitchDrag) markPenPitchDrag(ev);
      if (ghostTap) markPenGhostTap(ev);
      target.dispatchEvent(ev);
    };

    // Touch pointers taken for the hand holding the pen: followed only to swallow them.
    const palmPointers = new Set<number>();

    /** Swallows a pointer event from the writing hand. True when it was one. */
    const swallowPalm = (e: PointerEvent, phase: 'down' | 'move' | 'end'): boolean => {
      if (e.pointerType !== 'touch') return false;

      if (phase === 'down') {
        if (!latest.current.enabled || !isPalm(e)) return false;
        palmPointers.add(e.pointerId);
      } else if (!palmPointers.has(e.pointerId)) {
        return false;
      }
      if (phase === 'end') palmPointers.delete(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
      return true;
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'pen') notePenActivity('down');
      if (swallowPalm(e, 'down')) return;
      lastDownType = e.pointerType;
      clearHoldTimers();

      if (e.pointerType === 'pen' && latest.current.enabled && onScore(e)) {
        latest.current.onPenSeen?.();
      }
      if (e.pointerType === 'touch') {
        touches.add(e.pointerId);

        if (touches.size > 1) {
          // The finger that landed first was the start of a pinch, not a stroke.
          multiTouch = true;
          if (active?.type === 'touch') dropActive();
          return;
        }
      }

      // A stylus never opens the right-click menu: not from its barrel button, not from a hold.
      // The menu covers the page the pen is writing on, and every action in it is in the palette.
      if (e.pointerType === 'pen' && latest.current.enabled && onScore(e) && e.button === 2) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Hardware stylus eraser tail (`button === 5` or `buttons & 32` on Surface/Wacom/Android pens),
      // or dedicated Erase mode in the stylus dock: drag across notes to silence them cleanly.
      const isEraserMode =
        latest.current.eraseOnly &&
        e.button === 0 &&
        (e.pointerType === 'pen' || latest.current.drawWithAnyPointer);
      const isHardwareEraser =
        e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0);

      if (latest.current.enabled && onScore(e) && (isHardwareEraser || isEraserMode)) {
        e.preventDefault();
        e.stopPropagation();
        try {
          host.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }

        const pt = toPage(e);
        const eraserPath = document.createElementNS(SVG_NS, 'path');
        eraserPath.setAttribute('fill', 'none');
        eraserPath.setAttribute('stroke', INK_REJECTED);
        eraserPath.setAttribute('stroke-dasharray', '4 3');
        eraserPath.setAttribute('stroke-linecap', 'round');
        eraserPath.setAttribute('stroke-width', '2.5');
        svg.appendChild(eraserPath);
        eraserSession = { id: e.pointerId, stroke: [pt], path: eraserPath };
        eraserPath.setAttribute('d', pathData(eraserSession.stroke));
        return;
      }

      // Stylus in Select mode, or pressing directly on an active span handle: drive canvas drag/lasso.
      const pointAtDown = onScore(e) ? toPage(e) : null;
      const bypassForHandle =
        pointAtDown &&
        group.strokes.length === 0 &&
        Boolean(latest.current.canBypassInkAt?.(pointAtDown.x, pointAtDown.y));

      if (
        latest.current.enabled &&
        onScore(e) &&
        e.button === 0 &&
        ((e.pointerType === 'pen' && latest.current.selectOnly) ||
          (e.pointerType === 'pen' && bypassForHandle))
      ) {
        e.preventDefault();
        e.stopPropagation();
        try {
          host.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }

        const canvasEl = e.target as Element;
        delegatedDrag = {
          id: e.pointerId,
          canvas: canvasEl,
          startClientX: e.clientX,
          startClientY: e.clientY,
          moved: false,
        };
        dispatchCanvasMouse(canvasEl, 'mousedown', e.clientX, e.clientY, 1);
        return;
      }

      if (e.pointerType === 'pen' && latest.current.enabled && (!onScore(e) || e.button !== 0)) {
        // A pen stroke that will never become ink: logged so silent misses show up in testing.
        const target = e.target as Element | null;
        devLog({
          outcome: 'pen-start-ignored',
          pointerTypes: ['pen'],
          button: e.button,
          target: target
            ? `${target.tagName.toLowerCase()}${target.className && typeof target.className === 'string' ? `.${target.className.split(' ').slice(0, 2).join('.')}` : ''}`
            : null,
        });
      }
      if (multiTouch || !writes(e) || e.button !== 0) return;
      // Keeps the canvas from seeing it — and, because the default is prevented, from getting
      // the mouse events browsers fire after a pointer event.
      e.preventDefault();
      e.stopPropagation();
      // Keeps the stroke coming here if the pen strays off the page. A pointer the browser no
      // longer tracks makes this throw; the stroke still works without it.
      try {
        host.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const point = pointAtDown ?? toPage(e);
      const { layout: lay, pageIndex: pIdx } = latest.current;

      // Far from every staff it is not writing — a hand resting, a stray touch in the margin.
      // Nothing is drawn; ink already waiting is left to be read as it is.
      if (!nearStaff(lay, pIdx, point.x, point.y, INK_REACH[e.pointerType] ?? INK_REACH.pen)) {
        ignored = {
          id: e.pointerId,
          type: e.pointerType,
          startX: e.clientX,
          startY: e.clientY,
        };
        return;
      }

      window.clearTimeout(settleTimer);
      settleTimer = undefined;
      setChoices(null);
      // A stroke whose end never arrived is dropped rather than left on the page.
      dropActive();
      const bar = locateBar(lay, pIdx, point.x, point.y);
      // A stroke that starts on the lines of another bar ends the group. One that starts off
      // the lines — a stem drawn down from above, a 2-stroke hairpin crossing a barline, or
      // the next letter of a dynamic between two staves — joins the group; the bar is settled
      // from all of it when it is read.
      const onLines = !!bar && Math.abs(point.y - bar.staff.y) <= bar.frame.space * 2.05;
      if (group.strokes.length > 0 && onLines && group.bar && !sameBar(group.bar, bar)) flush();
      if (!group.bar) group.bar = bar;

      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', INK);
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      const barSpace = bar?.frame.space ?? 10;
      path.setAttribute('stroke-width', String(strokeWidthFor([point], barSpace)));
      svg.appendChild(path);
      active = {
        id: e.pointerId,
        type: e.pointerType,
        stroke: [point],
        path,
        at: performance.now(),
      };
      path.setAttribute('d', pathData(active.stroke));
      updateGuideAt(group.bar ?? bar, point);
      sweep();

      // A pen resting on a notehead, with nothing else written yet, picks the note up: sliding
      // up or down then changes its pitch, with sound, and lifting the pen sets it. Any real
      // movement before then — a head scribbled over the note to correct it — stays ink.
      if (
        e.pointerType === 'pen' &&
        group.strokes.length === 0 &&
        latest.current.hasDraggableNoteAt?.(point.x, point.y)
      ) {
        const canvasEl = e.target as Element;
        const startClientX = e.clientX;
        const startClientY = e.clientY;
        const pointerId = e.pointerId;

        grabTimer = window.setTimeout(() => {
          grabTimer = undefined;
          if (!active || active.id !== pointerId || !restedStill(active.stroke)) return;
          dropActive();
          group.bar = null;
          delegatedDrag = {
            id: pointerId,
            canvas: canvasEl,
            startClientX,
            startClientY,
            moved: false,
          };
          try {
            navigator.vibrate?.(10);
          } catch {
            // Not every browser lets a page vibrate.
          }
          dispatchCanvasMouse(canvasEl, 'mousedown', startClientX, startClientY, 1, true);
        }, PEN_GRAB_NOTE_MS);
      }
    };

    /**
     * A press, not a mark: quick, and the nib stayed within half a space (or a few pixels,
     * when the page is zoomed far out) of where it landed, without scribbling.
     */
    const isGhostPress = (stroke: PenStroke, at: number, space: number): boolean => {
      if (performance.now() - at > GHOST_PRESS_MS) return false;
      const k = root.getBoundingClientRect().width / (width || 1);
      const reach = Math.max(space * 0.5, GHOST_PRESS_PX / (k || 1));
      const first = stroke[0];
      if (stroke.some((p) => Math.hypot(p.x - first.x, p.y - first.y) > reach)) return false;
      return pathLength(stroke) <= reach * 2.5;
    };

    /** The nib stayed where it landed: barely off its start, and hardly any travel. */
    const restedStill = (stroke: PenStroke): boolean => {
      const space = group.bar?.frame.space ?? 10;
      const first = stroke[0];
      let travel = 0;

      for (let i = 1; i < stroke.length; i++) {
        const p = stroke[i];
        if (Math.hypot(p.x - first.x, p.y - first.y) > space * PEN_GRAB_SLOP) return false;
        travel += Math.hypot(p.x - stroke[i - 1].x, p.y - stroke[i - 1].y);
      }
      return travel <= space * PEN_GRAB_TRAVEL;
    };

    let lastHoverPt: PenPoint | null = null;

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'pen') notePenActivity('move');
      if (swallowPalm(e, 'move')) return;

      if (eraserSession && eraserSession.id === e.pointerId) {
        e.preventDefault();
        e.stopPropagation();
        eraserSession.stroke.push(toPage(e));
        eraserSession.path.setAttribute('d', pathData(eraserSession.stroke));
        return;
      }

      if (delegatedDrag && delegatedDrag.id === e.pointerId) {
        e.preventDefault();
        e.stopPropagation();
        if (
          Math.hypot(
            e.clientX - delegatedDrag.startClientX,
            e.clientY - delegatedDrag.startClientY,
          ) > 4
        ) {
          delegatedDrag.moved = true;
          clearHoldTimers();
        }
        dispatchCanvasMouse(delegatedDrag.canvas, 'mousemove', e.clientX, e.clientY, 1);
        return;
      }

      if (ignored && ignored.id === e.pointerId) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (!active || active.id !== e.pointerId) {
        // A pen hovering over the page is about to write: stop the browser from treating its
        // touch-down as a scroll, and preview the hovered staff pitch + beat guides on the overlay.
        if (e.pointerType === 'pen' && latest.current.enabled) {
          host.style.touchAction = 'none';
          if (onScore(e)) latest.current.onPenSeen?.();
          const pt = toPage(e);
          const bar = locateBar(latest.current.layout, latest.current.pageIndex, pt.x, pt.y);
          const space = bar?.frame.space ?? group.bar?.frame.space ?? 10;
          const movedEnough =
            !lastHoverPt || Math.hypot(pt.x - lastHoverPt.x, pt.y - lastHoverPt.y) > space * 0.4;
          const pending = settleTimer !== undefined && group.strokes.length > 0;

          if (pending && movedEnough && performance.now() - group.lastEnd < HOVER_HOLD_MS) {
            lastHoverPt = pt;
            armSettle('pen');
          }
          if (e.buttons === 0 && onScore(e)) {
            updateGuideAt(group.bar ?? bar, pt);
            dispatchCanvasMouse(e.target as Element, 'mousemove', e.clientX, e.clientY, 0);
          }
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const events = e.getCoalescedEvents?.() ?? [];
      for (const ev of events.length ? events : [e]) active.stroke.push(toPage(ev));
      active.path.setAttribute('d', pathData(active.stroke));
      active.path.setAttribute(
        'stroke-width',
        String(strokeWidthFor(active.stroke, group.bar?.frame.space ?? 10)),
      );

      // Moving at all commits this gesture to handwriting ink.
      if (grabTimer !== undefined && !restedStill(active.stroke)) clearHoldTimers();
    };

    const releaseTouch = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      touches.delete(e.pointerId);
      if (touches.size === 0) multiTouch = false;
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerType === 'pen') notePenActivity('up');
      if (swallowPalm(e, 'end')) return;
      releaseTouch(e);
      clearHoldTimers();

      if (eraserSession && eraserSession.id === e.pointerId) {
        const finished = eraserSession;
        eraserSession = null;
        finished.path.remove();
        e.preventDefault();
        e.stopPropagation();
        const {
          layout: lay,
          pageIndex: pIdx,
          score: current,
          voiceIndex: voice,
          onWrite,
        } = latest.current;
        const bar = locateGroupBar(lay, pIdx, [finished.stroke]);

        if (bar) {
          const done = scratchOut(current, bar, voice, boxOf(finished.stroke));

          if (done) {
            onWrite({
              score: done.score,
              cursor: null,
              notes: 0,
              rests: 0,
              chords: 0,
              ties: 0,
              erased: done.count,
            });
          }
        }
        return;
      }

      if (delegatedDrag && delegatedDrag.id === e.pointerId) {
        const { canvas: targetCanvas } = delegatedDrag;
        delegatedDrag = null;
        e.preventDefault();
        e.stopPropagation();
        dispatchCanvasMouse(targetCanvas, 'mouseup', e.clientX, e.clientY, 0);
        return;
      }

      if (ignored && ignored.id === e.pointerId) {
        const far = ignored;
        ignored = null;
        e.preventDefault();
        e.stopPropagation();
        // A tap away from the staves still clicks — it clears the selection, as a mouse would —
        // unless ink is waiting to be read.
        const tap = Math.hypot(e.clientX - far.startX, e.clientY - far.startY) < 8;

        if (tap && group.strokes.length === 0 && !active) {
          const target =
            typeof document.elementFromPoint === 'function'
              ? document.elementFromPoint(e.clientX, e.clientY)
              : (e.target as Element | null);
          dispatchCanvasMouse(target, 'mousedown', e.clientX, e.clientY, 1);
          dispatchCanvasMouse(target, 'mouseup', e.clientX, e.clientY, 0);
        }
        return;
      }

      if (!active || active.id !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();

      // A tap with nothing else written is a click: it selects, the way a mouse click would.
      // A tap next to fresh ink stays ink — it is the dot of a dotted note.
      // A fingertip wobbles more than a pen nib, so it gets more room to count as a tap.
      const first = active.stroke[0];
      const space = group.bar?.frame.space ?? 10;
      const reach = space * (e.pointerType === 'pen' ? 0.3 : 0.8);
      const isTap = active.stroke.every((p) => Math.hypot(p.x - first.x, p.y - first.y) < reach);
      // While the hover ghost shows the note a press would enter, a short press is that press,
      // even when the nib slid a little as it landed — a real nib always does.
      const ghostTap =
        e.pointerType === 'pen' &&
        group.strokes.length === 0 &&
        Boolean(latest.current.hasGhostNote) &&
        isGhostPress(active.stroke, active.at, space);

      // A tap right over or under a note — not on it — is a staccato dot, and stays ink.
      const dotOnNote =
        isTap &&
        !ghostTap &&
        !!group.bar &&
        onStaccatoSpot(group.bar, latest.current.voiceIndex, first.x, first.y);

      if ((isTap || ghostTap) && group.strokes.length === 0 && !dotOnNote) {
        active.path.remove();
        active = null;
        group.bar = null;
        const target =
          typeof document.elementFromPoint === 'function'
            ? document.elementFromPoint(e.clientX, e.clientY)
            : (e.target as Element | null);
        const { clientX, clientY } = e;
        dispatchCanvasMouse(target, 'mousedown', clientX, clientY, 1, false, ghostTap);

        if (ghostTap) {
          // The canvas enters the note on release, from what it noted on the way down; that
          // has to be on the page first, so the release comes once React has rendered it.
          window.setTimeout(() => dispatchCanvasMouse(target, 'mouseup', clientX, clientY, 0), 0);
        } else {
          dispatchCanvasMouse(target, 'mouseup', clientX, clientY, 0);
        }
        return;
      }

      group.strokes.push(active.stroke);
      group.pointerTypes.push(active.type);
      group.paths.push(active.path);
      group.lastEnd = performance.now();
      group.waited = false;
      armSettle(active.type);
      active = null;
    };

    // The browser took the stroke back — usually because it decided the touch was a scroll.
    const onCancel = (e: PointerEvent) => {
      if (e.pointerType === 'pen') notePenActivity('up');
      if (swallowPalm(e, 'end')) return;
      releaseTouch(e);
      clearHoldTimers();
      if (ignored && ignored.id === e.pointerId) {
        ignored = null;
        return;
      }
      if (eraserSession && eraserSession.id === e.pointerId) {
        eraserSession.path.remove();
        eraserSession = null;
        return;
      }

      if (delegatedDrag && delegatedDrag.id === e.pointerId) {
        const { canvas: targetCanvas, startClientX, startClientY } = delegatedDrag;
        delegatedDrag = null;
        // The canvas still holds the note it picked up; let it go where it started.
        dispatchCanvasMouse(targetCanvas, 'mouseup', startClientX, startClientY, 0);
        return;
      }
      if (!active || active.id !== e.pointerId) return;
      devLog({
        outcome: 'cancelled-by-browser',
        pointerTypes: [active.type],
        touchAction: getComputedStyle(host).touchAction,
        strokes: [roundStroke(active.stroke)],
      });
      dropActive();
      // Strokes already finished still get read.
      if (group.strokes.length > 0) armSettle(group.pointerTypes[group.pointerTypes.length - 1]);
    };

    // An end the page never saw — the finger lifted off the page, or capture was lost — still
    // ends the stroke. The host's own handlers stop the events they take, so only strays get here.
    const onStrayUp = (e: PointerEvent) => onUp(e);
    const onStrayCancel = (e: PointerEvent) => onCancel(e);

    const onLostCapture = (e: PointerEvent) => {
      if (active && active.id === e.pointerId) onUp(e);
    };

    // Touch events say for certain when the last finger is off the glass, so a pointer end that
    // went missing cannot leave finger writing switched off.
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        touches.clear();
        multiTouch = false;
      }
    };

    const onLeave = (e: PointerEvent) => {
      if (e.pointerType === 'pen' && !active) {
        host.style.touchAction = restingTouchAction();
        lastHoverPt = null;
        if (group.strokes.length === 0) setGuide(null);
      }
    };

    const undoLastStroke = (): boolean => {
      if (group.strokes.length === 0) return false;
      window.clearTimeout(settleTimer);
      settleTimer = undefined;
      group.strokes.pop();
      group.pointerTypes.pop();
      group.paths.pop()?.remove();
      group.waited = false;
      if (group.strokes.length === 0) {
        group.bar = null;
        setGuide(null);
      } else {
        armSettle(group.pointerTypes[group.pointerTypes.length - 1] ?? 'pen');
      }
      sweep();
      return true;
    };
    latest.current.onRegisterInkUndo?.(undoLastStroke);

    // iPad Safari scrolls on an Apple Pencil drag unless the touch is cancelled. It marks
    // pencil touches as `stylus`, so only those are stopped and a finger still scrolls.
    // The hand resting on the page while the pen writes is stopped too: it neither scrolls the
    // page nor reaches the editor's finger gestures.
    const onTouch = (e: TouchEvent) => {
      if (!latest.current.enabled) return;
      classifyTouches(e);
      const touches = Array.from(e.changedTouches) as (Touch & { touchType?: string })[];
      if (touches.some((t) => t.touchType === 'stylus')) e.preventDefault();

      if (onlyPalms(e)) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      }
    };

    const onTouchLift = (e: TouchEvent) => {
      const palms = onlyPalms(e);
      classifyTouches(e);
      if (palms) e.stopPropagation();
    };

    // A click that follows a stroke would select whatever is under it.
    const onClick = (e: MouseEvent) => {
      if (writes(e as PointerEvent)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    // Holding a pen still fires the browser's own `contextmenu`; so can a finger mid-stroke.
    const onContextMenu = (e: MouseEvent) => {
      const type = (e as PointerEvent).pointerType || lastDownType;

      // A stylus never opens the right-click menu, whatever the mode.
      if (type === 'pen') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!latest.current.enabled) return;
      const writing = active !== null || group.strokes.length > 0;

      if (e.isTrusted && writing && latest.current.drawWithAnyPointer) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    host.addEventListener('pointerdown', onDown, true);
    host.addEventListener('contextmenu', onContextMenu, true);
    host.addEventListener('pointermove', onMove, true);
    host.addEventListener('pointerup', onUp, true);
    host.addEventListener('pointercancel', onCancel, true);
    host.addEventListener('pointerleave', onLeave);
    host.addEventListener('touchstart', onTouch, { passive: false });
    host.addEventListener('touchmove', onTouch, { passive: false });
    host.addEventListener('touchend', onTouchLift);
    host.addEventListener('touchcancel', onTouchLift);
    host.addEventListener('click', onClick, true);
    host.addEventListener('lostpointercapture', onLostCapture);
    window.addEventListener('pointerup', onStrayUp);
    window.addEventListener('pointercancel', onStrayCancel);
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);

    return () => {
      latest.current.onRegisterInkUndo?.(null);
      clearHoldTimers();
      window.clearTimeout(settleTimer);
      window.clearTimeout(noticeTimer);
      host.removeEventListener('pointerdown', onDown, true);
      host.removeEventListener('contextmenu', onContextMenu, true);
      host.removeEventListener('pointermove', onMove, true);
      host.removeEventListener('pointerup', onUp, true);
      host.removeEventListener('pointercancel', onCancel, true);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('touchstart', onTouch);
      host.removeEventListener('touchmove', onTouch);
      host.removeEventListener('touchend', onTouchLift);
      host.removeEventListener('touchcancel', onTouchLift);
      host.removeEventListener('click', onClick, true);
      host.removeEventListener('lostpointercapture', onLostCapture);
      window.removeEventListener('pointerup', onStrayUp);
      window.removeEventListener('pointercancel', onStrayCancel);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      host.style.touchAction = restingTouchAction();
      dropActive();
      clearGroup();
      fading.forEach((p) => p.remove());
      fading.clear();
      sweep();
    };
  }, [width]);

  if (!page) return null;

  return (
    <div
      ref={rootRef}
      data-pen-overlay={pageIndex}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: width * scale,
        height: height * scale,
        pointerEvents: 'none',
        zIndex: 20,
      }}
    >
      <svg
        width={width * scale}
        height={height * scale}
        viewBox={`0 0 ${width} ${height}`}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          display: 'block',
          overflow: 'visible',
          pointerEvents: 'none',
        }}
      >
        {guide && (
          <g data-pen-guide>
            <rect
              x={guide.barX + 1}
              y={guide.staffY - guide.space * 2.5}
              width={Math.max(0, guide.barWidth - 2)}
              height={guide.space * 5}
              rx={3}
              fill="rgba(29, 78, 216, 0.045)"
              stroke="rgba(29, 78, 216, 0.22)"
              strokeWidth={Math.max(0.75, guide.space * 0.08)}
            />
            {guide.beats > 1 &&
              Array.from({ length: guide.beats - 1 }, (_, i) => {
                const bodyLeft = guide.barX + guide.space;
                const bodyWidth = Math.max(1, guide.barWidth - guide.space);
                const bx = bodyLeft + (bodyWidth * (i + 1)) / guide.beats;
                return (
                  <line
                    key={i}
                    x1={bx}
                    y1={guide.staffY - guide.space * 2}
                    x2={bx}
                    y2={guide.staffY + guide.space * 2}
                    stroke="rgba(29, 78, 216, 0.16)"
                    strokeWidth={Math.max(0.6, guide.space * 0.06)}
                    strokeDasharray={`${guide.space * 0.25} ${guide.space * 0.25}`}
                  />
                );
              })}
            {guide.nib && (
              <g data-pen-nib-guide>
                {Math.abs(guide.nib.staffPos) >= 6 &&
                  Array.from(
                    { length: Math.floor((Math.abs(guide.nib.staffPos) - 4) / 2) },
                    (_, i) => {
                      const sign = guide.nib!.staffPos > 0 ? 1 : -1;
                      const pos = sign * (6 + i * 2);
                      const ly = guide.staffY - pos * (guide.space / 2);
                      return (
                        <line
                          key={pos}
                          x1={guide.nib!.x - guide.space * 0.95}
                          y1={ly}
                          x2={guide.nib!.x + guide.space * 0.95}
                          y2={ly}
                          stroke="rgba(29, 78, 216, 0.55)"
                          strokeWidth={Math.max(0.9, guide.space * 0.1)}
                        />
                      );
                    },
                  )}
                <ellipse
                  cx={guide.nib.x}
                  cy={guide.nib.snappedY}
                  rx={guide.space * 0.55}
                  ry={guide.space * 0.38}
                  fill="rgba(29, 78, 216, 0.22)"
                  stroke="rgba(29, 78, 216, 0.6)"
                  strokeWidth={Math.max(0.8, guide.space * 0.08)}
                />
                <text
                  x={guide.nib.x + guide.space * 0.9}
                  y={guide.nib.snappedY - guide.space * 0.45}
                  fontSize={Math.max(9, guide.space * 1.05)}
                  fontWeight={700}
                  fontFamily="system-ui, -apple-system, sans-serif"
                  fill={INK}
                  opacity={0.85}
                >
                  {guide.nib.label}
                </text>
              </g>
            )}
          </g>
        )}
      </svg>
      <svg
        ref={svgRef}
        width={width * scale}
        height={height * scale}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'relative', display: 'block', overflow: 'visible' }}
      />
      {notice && (
        <div
          role="status"
          data-pen-notice
          style={{
            position: 'absolute',
            left: notice.x * scale,
            top: notice.y * scale,
            transform: 'translateY(calc(-100% - 6px))',
            // The page may be scaled by CSS; this keeps the text at 13 px on screen.
            fontSize: (13 * scale) / (notice.onScreen || 1),
            lineHeight: 1.3,
            padding: '0.25em 0.6em',
            borderRadius: '0.5em',
            background: INK_REJECTED,
            color: '#fff',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
          }}
        >
          {t[notice.key]}
        </div>
      )}
      {choices && (
        <div
          role="group"
          aria-label={t.penAlternatives}
          data-pen-choices
          style={{
            position: 'absolute',
            left: Math.max(8, Math.min(choices.x * scale, Math.max(8, width * scale - 160))),
            top: choices.y * scale,
            transform: 'translateY(calc(-100% - 6px))',
            display: 'flex',
            flexWrap: 'wrap',
            maxWidth: Math.max(140, width * scale - 16),
            gap: '0.45em',
            fontSize: (14 * scale) / (choices.onScreen || 1),
            pointerEvents: 'auto',
          }}
        >
          {choices.items.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.apply}
              style={{
                font: 'inherit',
                fontWeight: 600,
                lineHeight: 1.2,
                padding: '0.5em 0.95em',
                minHeight: '2.75em',
                borderRadius: '999px',
                border: `1px solid ${INK}`,
                background: '#fff',
                color: INK,
                cursor: 'pointer',
                touchAction: 'manipulation',
                whiteSpace: 'nowrap',
                boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
