import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { MeasureLayout } from '../../layouts/MeasureLayout';
import { NoteLayout } from '../../layouts/NoteLayout';
import { ScoreLayout } from '../../layouts/ScoreLayout';
import { StaffLayout } from '../../layouts/StaffLayout';
import { StaffSystemLayout } from '../../layouts/StaffSystemLayout';
import { MarkingBox } from '../../rendering/Markings';
import { NoteSelection } from '../../src/hooks/types';
import {
  clampAnchorX,
  clampPanelOffset,
  computeMarkingAnchor,
  computeQuickActionAnchor,
  getQuickActionContext,
  getQuickActionIds,
  neighbouringDynamics,
} from '../../src/utils/quickActions';

// ─── Layout fixtures ─────────────────────────────────────────────────────────
// Only the fields the anchor maths reads are filled in; the rest of each layout
// is irrelevant here and would only obscure what the numbers mean.

const noteLayout = (noteIndex: number, x: number): NoteLayout =>
  ({ noteIndex, x, voiceIndex: 0 }) as NoteLayout;

const measureLayout = (measureIndex: number, x: number, width: number, notes: NoteLayout[]) =>
  ({ measureIndex, x, width, noteLayouts: notes }) as MeasureLayout;

/** `y` is the middle line and `height` spans top line to bottom line. */
const staffLayout = (
  partIndex: number,
  staffIndex: number,
  y: number,
  height: number,
  measures: MeasureLayout[],
): StaffLayout => ({ partIndex, staffIndex, y, height, measureLayouts: measures }) as StaffLayout;

const systemLayout = (y: number, height: number, staves: StaffLayout[]): StaffSystemLayout =>
  ({ y, height, staffLayouts: staves }) as StaffSystemLayout;

const layoutOf = (systems: StaffSystemLayout[], pageWidth = 800): ScoreLayout =>
  ({ pages: [{ width: pageWidth, height: 1000, systemLayouts: systems }] }) as ScoreLayout;

const sel = (over: Partial<NoteSelection> = {}): NoteSelection => ({
  partIndex: 0,
  staffIndex: 0,
  measureIndex: 0,
  noteIndex: 0,
  ...over,
});

/** One piano-shaped system: two staves, a 60-unit gutter between them. */
const pianoSystem = (): StaffSystemLayout => {
  const upper = staffLayout(0, 0, 100, 40, [
    measureLayout(0, 0, 200, [noteLayout(0, 50), noteLayout(1, 150)]),
  ]);
  const lower = staffLayout(0, 1, 240, 40, [
    measureLayout(0, 0, 200, [noteLayout(0, 50), noteLayout(1, 150)]),
  ]);
  // Upper spans 80–120, lower spans 220–260, system ends at 300.
  return systemLayout(80, 220, [upper, lower]);
};

const pageMap = new Map([[0, 0]]);

// ─── Score fixtures ──────────────────────────────────────────────────────────

const quarter = (name: string, octave = 4) =>
  new NoteSet([new Note(Duration.Quarter, Pitch.fromNoteName(name, octave))]);

const rest = () => new NoteSet([new Note(Duration.Quarter, undefined, true)]);

const scoreOf = (voice: NoteSet[]) =>
  new Score('Test', '', { fifths: 0 }, [
    new Part('P0', [new Staff(Clef.Treble, [new Measure([voice])])]),
  ]);

describe('getQuickActionContext', () => {
  const score = scoreOf([quarter('C'), quarter('D'), rest()]);

  it('has nothing to offer for an empty selection', () => {
    expect(getQuickActionContext(score, [], false)).toBeNull();
  });

  it('reads a single pitched note as a note', () => {
    expect(getQuickActionContext(score, [sel()], false)).toBe('note');
  });

  it('reads a single rest as a rest, so it can offer "convert to note"', () => {
    expect(getQuickActionContext(score, [sel({ noteIndex: 2 })], false)).toBe('rest');
  });

  it('reads two notes as a range', () => {
    expect(getQuickActionContext(score, [sel(), sel({ noteIndex: 1 })], false)).toBe('range');
  });

  it('lets a whole-measure selection win over the range it also is', () => {
    const whole = [sel(), sel({ noteIndex: 1 }), sel({ noteIndex: 2 })];
    expect(getQuickActionContext(score, whole, false)).toBe('measures');
  });

  it('trusts the canvas flag for a measure selected without every note', () => {
    expect(getQuickActionContext(score, [sel()], true)).toBe('measures');
  });

  it('has nothing to offer when the selection points past the score', () => {
    expect(getQuickActionContext(score, [sel({ noteIndex: 99 })], false)).toBeNull();
  });
});

describe('getQuickActionIds', () => {
  it('keeps every context inside the six-button budget', () => {
    for (const context of ['note', 'rest', 'range', 'measures'] as const) {
      expect(getQuickActionIds(context).length).toBeLessThanOrEqual(6);
    }
  });

  it('offers delete on every selection of notes, but not on measures', () => {
    expect(getQuickActionIds('note')).toContain('delete');
    expect(getQuickActionIds('rest')).toContain('delete');
    expect(getQuickActionIds('range')).toContain('delete');
    // Measures get the measure-shaped removal instead.
    expect(getQuickActionIds('measures')).toContain('remove-measure');
  });

  it('prepends undo on editing contexts when includeUndo is enabled, never on review contexts', () => {
    expect(getQuickActionIds('note', { includeUndo: true })[0]).toBe('undo');
    expect(getQuickActionIds('measures', { includeUndo: true })[0]).toBe('undo');
    expect(getQuickActionIds('marking', { includeUndo: true })[0]).toBe('undo');
    expect(getQuickActionIds('review-notes', { includeUndo: true })).not.toContain('undo');
  });

  it('exposes touch/stylus pitch nudge, slur, copy, duplicate, and conditional paste', () => {
    const touchNoteNoClip = getQuickActionIds('note', {
      touch: true,
      hasClipboard: false,
      includeUndo: true,
    });
    expect(touchNoteNoClip[0]).toBe('undo');
    expect(touchNoteNoClip).toContain('pitch-down');
    expect(touchNoteNoClip).toContain('pitch-up');
    expect(touchNoteNoClip).toContain('slur');
    expect(touchNoteNoClip).toContain('copy');
    expect(touchNoteNoClip).toContain('repeat');
    expect(touchNoteNoClip).not.toContain('paste');

    const touchMeasuresWithClip = getQuickActionIds('measures', {
      touch: true,
      hasClipboard: true,
      includeUndo: true,
    });
    expect(touchMeasuresWithClip).toEqual([
      'undo',
      'copy',
      'repeat',
      'paste',
      'measure-before',
      'measure-after',
      'chordify',
      'harmonize',
      'remove-measure',
    ]);
  });
});

describe('computeQuickActionAnchor', () => {
  it('has no anchor without a layout or a selection', () => {
    expect(computeQuickActionAnchor(null, [sel()], pageMap)).toBeNull();
    expect(computeQuickActionAnchor(layoutOf([pianoSystem()]), [], pageMap)).toBeNull();
  });

  it('has no anchor when the measure is on no known page', () => {
    const layout = layoutOf([pianoSystem()]);
    expect(computeQuickActionAnchor(layout, [sel()], new Map())).toBeNull();
  });

  it('sits in the gutter under the selected staff, not under the whole system', () => {
    const layout = layoutOf([pianoSystem()]);

    const upper = computeQuickActionAnchor(layout, [sel({ staffIndex: 0 })], pageMap);
    // Upper staff's bottom line is 120, lower staff's top line is 220.
    expect(upper?.y).toBe(170);

    const lower = computeQuickActionAnchor(layout, [sel({ staffIndex: 1 })], pageMap);
    // Nothing below the lower staff, so it falls back to the system's bottom.
    expect(lower?.y).toBe(300);
  });

  it('falls back to the system bottom for a single-staff system', () => {
    const staff = staffLayout(0, 0, 100, 40, [measureLayout(0, 0, 200, [noteLayout(0, 50)])]);
    const layout = layoutOf([systemLayout(80, 60, [staff])]);

    expect(computeQuickActionAnchor(layout, [sel()], pageMap)?.y).toBe(140);
  });

  it('centres on a single note', () => {
    const layout = layoutOf([pianoSystem()]);
    expect(computeQuickActionAnchor(layout, [sel()], pageMap)?.x).toBe(50);
  });

  it('centres a range between its outermost notes', () => {
    const layout = layoutOf([pianoSystem()]);
    const range = [sel(), sel({ noteIndex: 1 })];

    expect(computeQuickActionAnchor(layout, range, pageMap)?.x).toBe(100);
  });

  it('centres on the measure when it lays out no notes', () => {
    const staff = staffLayout(0, 0, 100, 40, [measureLayout(0, 40, 200, [])]);
    const layout = layoutOf([systemLayout(80, 60, [staff])]);

    expect(computeQuickActionAnchor(layout, [sel()], pageMap)?.x).toBe(140);
  });

  it('anchors to the system holding the first selected note, not a later one', () => {
    const first = staffLayout(0, 0, 100, 40, [measureLayout(0, 0, 200, [noteLayout(0, 50)])]);
    const second = staffLayout(0, 0, 400, 40, [measureLayout(1, 0, 200, [noteLayout(0, 50)])]);
    const layout = layoutOf([systemLayout(80, 60, [first]), systemLayout(380, 60, [second])]);

    const across = [sel(), sel({ measureIndex: 1 })];
    const anchor = computeQuickActionAnchor(
      layout,
      across,
      new Map([
        [0, 0],
        [1, 0],
      ]),
    );

    expect(anchor?.y).toBe(140);
  });

  it('reports the page the anchor is on', () => {
    const layout = layoutOf([pianoSystem()]);
    expect(computeQuickActionAnchor(layout, [sel()], pageMap)?.pageIndex).toBe(0);
  });
});

describe('clampAnchorX', () => {
  // 100px wide at zoom 1 means 50 layout units either side, plus an 8px margin.
  it('leaves a centred anchor alone', () => {
    expect(clampAnchorX(400, 800, 100, 1)).toBe(400);
  });

  it('pushes a left-edge anchor in so the page cannot clip it', () => {
    expect(clampAnchorX(10, 800, 100, 1)).toBe(58);
  });

  it('pushes a right-edge anchor in', () => {
    expect(clampAnchorX(790, 800, 100, 1)).toBe(742);
  });

  it('needs less room when zoomed in, because the panel covers less music', () => {
    // At 2x, the same 100 screen px span only 50 layout units.
    expect(clampAnchorX(10, 800, 100, 2)).toBe(29);
  });

  it('centres a panel too wide for the page rather than picking one edge', () => {
    expect(clampAnchorX(10, 80, 400, 1)).toBe(40);
  });

  it('leaves the anchor alone at a nonsense zoom rather than dividing by zero', () => {
    expect(clampAnchorX(400, 800, 100, 0)).toBe(400);
  });
});

describe('clampPanelOffset', () => {
  // A 100x40 panel sitting in the middle of a 1000x600 page sheet.
  const panel = { left: 450, top: 280, right: 550, bottom: 320 };
  const bounds = { left: 0, top: 0, right: 1000, bottom: 600 };

  it('leaves a drag that stays inside the page alone', () => {
    expect(clampPanelOffset({ x: 120, y: -80 }, panel, bounds)).toEqual({ x: 120, y: -80 });
  });

  it('stops the panel at the edge the page would clip it against', () => {
    // 4px default margin: the panel's left edge can reach x=4, no further.
    expect(clampPanelOffset({ x: -900, y: 0 }, panel, bounds).x).toBe(-446);
    expect(clampPanelOffset({ x: 900, y: 0 }, panel, bounds).x).toBe(446);
  });

  it('clamps vertically against the same bounds', () => {
    expect(clampPanelOffset({ x: 0, y: -900 }, panel, bounds).y).toBe(-276);
    expect(clampPanelOffset({ x: 0, y: 900 }, panel, bounds).y).toBe(276);
  });

  it('measures against the offsets of the bounds, not the origin', () => {
    // A page scrolled so its sheet starts 200px down the viewport.
    const shifted = { left: 200, top: 200, right: 1200, bottom: 800 };
    expect(clampPanelOffset({ x: 0, y: -900 }, panel, shifted).y).toBe(-76);
  });

  it('drops back to the anchored position when the panel cannot fit', () => {
    const tiny = { left: 480, top: 290, right: 520, bottom: 310 };
    expect(clampPanelOffset({ x: 50, y: 50 }, panel, tiny)).toEqual({ x: 0, y: 0 });
  });
});

describe('marking selections', () => {
  const markBox = (over: Partial<MarkingBox>): MarkingBox => ({
    kind: 'dynamic',
    partIndex: 0,
    staffIndex: 0,
    measureIndex: 0,
    voiceIndex: 0,
    noteIndex: 0,
    left: 40,
    right: 60,
    top: 0,
    bottom: 0,
    ...over,
  });

  it('offers editing and deleting a mark, nothing that acts on notes', () => {
    expect(getQuickActionIds('marking')).toEqual(['edit', 'flip', 'delete']);
  });

  it('docks under the staff for a mark above it, as for a note', () => {
    const accent = markBox({ kind: 'articulation', detail: 'accent', top: 60, bottom: 70 });
    const anchor = computeMarkingAnchor(
      layoutOf([pianoSystem()]),
      { kind: 'articulation', detail: 'accent', start: { ...accent } },
      new Map([[0, [accent]]]),
      pageMap,
    );

    // The gutter between the two staves of the piano system.
    expect(anchor).toEqual({ pageIndex: 0, x: 50, y: 170 });
  });

  it('moves below a mark that sits in the gutter, so the panel never covers what is selected', () => {
    const hairpin = markBox({ kind: 'hairpin', left: 40, right: 160, top: 160, bottom: 190 });
    const anchor = computeMarkingAnchor(
      layoutOf([pianoSystem()]),
      { kind: 'hairpin', start: { ...hairpin } },
      new Map([[0, [hairpin]]]),
      pageMap,
    );

    expect(anchor).toEqual({ pageIndex: 0, x: 100, y: 190 });
  });

  it('has no anchor for a mark that is not drawn', () => {
    expect(
      computeMarkingAnchor(
        layoutOf([pianoSystem()]),
        { kind: 'dynamic', start: markBox({}) },
        new Map(),
        pageMap,
      ),
    ).toBeNull();
  });
});

describe('neighbouringDynamics', () => {
  it('offers the levels either side of a dynamic', () => {
    expect(neighbouringDynamics('p')).toEqual(['ppp', 'pp', 'p', 'mp', 'mf']);
    expect(neighbouringDynamics('mf')).toEqual(['p', 'mp', 'mf', 'f', 'ff']);
  });

  it('stays within ppp to fff at the ends', () => {
    expect(neighbouringDynamics('pp')).toEqual(['ppp', 'pp', 'p', 'mp', 'mf']);
    expect(neighbouringDynamics('fff')).toEqual(['mp', 'mf', 'f', 'ff', 'fff']);
  });

  it('reaches past fff only for a mark already there', () => {
    expect(neighbouringDynamics('ffff')).toEqual(['mf', 'f', 'ff', 'fff', 'ffff']);
  });

  it('offers an accent its own family', () => {
    expect(neighbouringDynamics('sfz')).toContain('fz');
    expect(neighbouringDynamics('fp')).toEqual(['fp', 'sfp', 'sfpp']);
  });
});
