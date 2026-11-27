import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Dynamic,
  Measure,
  Note,
  NoteSet,
  NoteheadShape,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { resolveLayoutConfig } from '../../layouts/LayoutConfig';
import { calculateMeasureLayout } from '../../layouts/MeasureLayout';
import { calculateNoteLayout } from '../../layouts/NoteLayout';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { curveControlPoints } from '../../rendering/glyphs/DecorationGlyphs';
import { paletteSubmenus } from '../../src/config/paletteButtons';

describe('Engrave Mode & Direct Manipulation (Dorico Workflow)', () => {
  describe('ENG-SLUR: Cubic Bezier slur & tie control point offsets', () => {
    it('stores, serializes, and restores bezierOffsets on Slur and TieSpan', () => {
      const n1 = new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))
        .withSlur({ placement: 'start', number: 1, direction: 'up' })
        .withTie(true);
      const ns = new NoteSet([n1])
        .withSlurBezierOffsets(1, { cp1Dx: 1.2, cp1Dy: -1.5, cp2Dx: -0.8, cp2Dy: -1.2 })
        .withTieBezierOffsets({ startDy: -0.4, endDy: -0.4 });

      const json = ns.toJSON();
      const restored = NoteSet.fromJSON(json);

      expect(restored.notes[0].slurs.find((s) => s.number === 1)?.bezierOffsets).toEqual({
        cp1Dx: 1.2,
        cp1Dy: -1.5,
        cp2Dx: -0.8,
        cp2Dy: -1.2,
      });
      expect(restored.notes[0].tieSpans[0]?.bezierOffsets).toEqual({
        startDy: -0.4,
        endDy: -0.4,
      });
    });

    it('shifts cubic Bezier control points by bezierOffsets in staff spaces', () => {
      const basePts = curveControlPoints(100, 200, 300, 180, 'up', 10, 0.8, false);
      const offsetPts = curveControlPoints(100, 200, 300, 180, 'up', 10, 0.8, false, {
        startDx: 0.5,
        startDy: -1.0,
        cp1Dx: 1.5,
        cp1Dy: -2.0,
        cp2Dx: -1.0,
        cp2Dy: -1.5,
        endDx: -0.5,
        endDy: 0.5,
      });

      expect(offsetPts.x1).toBeCloseTo(basePts.x1 + 5, 5);
      expect(offsetPts.y1).toBeCloseTo(basePts.y1 - 10, 5);
      expect(offsetPts.x2).toBeCloseTo(basePts.x2 - 5, 5);
      expect(offsetPts.y2).toBeCloseTo(basePts.y2 + 5, 5);
      expect(offsetPts.cp1x).not.toBeCloseTo(basePts.cp1x, 1);
      expect(offsetPts.cp1y).not.toBeCloseTo(basePts.cp1y, 1);
      expect(offsetPts.cp2x).not.toBeCloseTo(basePts.cp2x, 1);
      expect(offsetPts.cp2y).not.toBeCloseTo(basePts.cp2y, 1);
    });
  });

  describe('ENG-OFFSET: Graphical (dx, dy) micro-positioning for markings', () => {
    it('stores note-level and measure-level markingOffsets and resets via resetEngraveOverrides', () => {
      const n1 = new Note(Duration.Quarter, new Pitch(60, 0, 0, 4)).withSlur({
        placement: 'start',
        number: 1,
      });
      const ns = new NoteSet([n1])
        .withDynamic(Dynamic.FF)
        .withMarkingOffset('dynamic', { dx: 1.25, dy: -0.75 })
        .withBeamOverride({ leftDy: -0.5, rightDy: 0.5 })
        .withStemLengthDelta(1.0)
        .withSlurBezierOffsets(1, { cp1Dy: -1.2 });

      expect(ns.markingOffsets?.dynamic).toEqual({ dx: 1.25, dy: -0.75 });

      const reset = ns.resetEngraveOverrides();
      expect(reset.markingOffsets).toBeUndefined();
      expect(reset.beamOverride).toBeUndefined();
      expect(reset.stemLengthDelta).toBeUndefined();
      expect(reset.notes[0].slurs.find((s) => s.number === 1)?.bezierOffsets).toBeUndefined();
    });

    it('persists measure-level markingOffsets through Score.withMeasureMarkingOffset and Measure.withMarkingOffset', () => {
      const m = new Measure(
        [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
        { fifths: 0 },
        Clef.Treble,
      ).withMarkingOffset('barText', { dx: 1.0, dy: -0.5 });
      const part = new Part('Piano', [new Staff(Clef.Treble, [m])]);
      const score = new Score('Test', 'Composer', { fifths: 0 }, [part]).withMeasureMarkingOffset(
        0,
        'tempo',
        { dx: 2.0, dy: -1.5 },
      );

      expect(score.measureMetadata[0]?.markingOffsets?.tempo).toEqual({ dx: 2.0, dy: -1.5 });
      expect(score.parts[0].staves[0].measures[0].markingOffsets?.barText).toEqual({
        dx: 1.0,
        dy: -0.5,
      });
    });
  });

  describe('ENG-BEAM: Beam slope & stem length overrides', () => {
    it('applies stemLengthDelta to calculated stem length in NoteLayout', () => {
      const nsBase = new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))]);
      const nsExtended = nsBase.withStemLengthDelta(1.5);

      const layoutBase = calculateNoteLayout({
        noteSet: nsBase,
        x: 100,
        staffY: 100,
        staffLineSpacing: 10,
        clef: Clef.Treble,
      });
      const layoutExtended = calculateNoteLayout({
        noteSet: nsExtended,
        x: 100,
        staffY: 100,
        staffLineSpacing: 10,
        clef: Clef.Treble,
      });

      const baseStemLen = Math.abs(layoutBase.stemBottomY - layoutBase.stemTopY);
      const extendedStemLen = Math.abs(layoutExtended.stemBottomY - layoutExtended.stemTopY);
      expect(extendedStemLen).toBeCloseTo(baseStemLen + 15, 5);
    });
  });

  describe('ENG-SPACE: Horizontal note-column spacing overrides', () => {
    it('shifts individual note columns (first, middle, and last note) 1:1 by columnSpacingOverrides', () => {
      const notes = [
        new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(62, 0, 1, 4))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(64, 0, 2, 4))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(65, 0, 3, 4))]),
      ];
      const mBase = new Measure([notes], { fifths: 0 }, Clef.Treble);
      const mShifted = mBase
        .withColumnSpacingOverride('0', 1.5)
        .withColumnSpacingOverride('2', -1.2)
        .withColumnSpacingOverride('3', 2.0);
      const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);
      const ls = config.staffLineSpacing;

      const layoutBase = calculateMeasureLayout(
        mBase,
        0,
        1,
        0,
        300,
        100,
        Clef.Treble,
        { beats: 4, beatType: 4 },
        config,
      );
      const layoutShifted = calculateMeasureLayout(
        mShifted,
        0,
        1,
        0,
        300,
        100,
        Clef.Treble,
        { beats: 4, beatType: 4 },
        config,
      );

      expect(layoutShifted.noteLayouts[0].x).toBeCloseTo(layoutBase.noteLayouts[0].x + 1.5 * ls, 1);
      expect(layoutShifted.noteLayouts[2].x).toBeCloseTo(layoutBase.noteLayouts[2].x - 1.2 * ls, 1);
      expect(layoutShifted.noteLayouts[3].x).toBeCloseTo(layoutBase.noteLayouts[3].x + 2.0 * ls, 1);
    });

    it('tightens and loosens note spacing via scale override even inside a fixed-width measure', () => {
      const notes = [
        new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(62, 0, 1, 4))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(64, 0, 2, 4))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(65, 0, 3, 4))]),
      ];
      const mBase = new Measure([notes], { fifths: 0 }, Clef.Treble);
      const mTight = mBase.withColumnSpacingOverride('scale', -0.35);
      const mLoose = mBase.withColumnSpacingOverride('scale', 0.35);
      const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);

      const layoutBase = calculateMeasureLayout(
        mBase,
        0,
        1,
        0,
        300,
        100,
        Clef.Treble,
        { beats: 4, beatType: 4 },
        config,
      );
      const layoutTight = calculateMeasureLayout(
        mTight,
        0,
        1,
        0,
        300,
        100,
        Clef.Treble,
        { beats: 4, beatType: 4 },
        config,
      );
      const layoutLoose = calculateMeasureLayout(
        mLoose,
        0,
        1,
        0,
        300,
        100,
        Clef.Treble,
        { beats: 4, beatType: 4 },
        config,
      );

      const spanBase = layoutBase.noteLayouts[3].x - layoutBase.noteLayouts[0].x;
      const spanTight = layoutTight.noteLayouts[3].x - layoutTight.noteLayouts[0].x;
      const spanLoose = layoutLoose.noteLayouts[3].x - layoutLoose.noteLayouts[0].x;

      expect(spanTight).toBeLessThan(spanBase);
      expect(spanLoose).toBeGreaterThan(spanBase);
    });
  });

  describe('ENG-STAFF-DIST: Vertical staff & system spacing overrides', () => {
    it('adjusts inter-staff distance and topSystemDistance in calculateScoreLayout', () => {
      const mTreble = new Measure(
        [[new NoteSet([new Note(Duration.Whole, new Pitch(60, 0, 0, 4))])]],
        { fifths: 0 },
        Clef.Treble,
      );
      const mBassBase = new Measure(
        [[new NoteSet([new Note(Duration.Whole, new Pitch(48, 0, 0, 3))])]],
        { fifths: 0 },
        Clef.Bass,
      );
      const mBassWide = mBassBase.withStaffDistance(120);

      const scoreBase = new Score('Piano', 'Composer', { fifths: 0 }, [
        new Part('Piano', [new Staff(Clef.Treble, [mTreble]), new Staff(Clef.Bass, [mBassBase])]),
      ]);
      const scoreWide = new Score('Piano', 'Composer', { fifths: 0 }, [
        new Part('Piano', [new Staff(Clef.Treble, [mTreble]), new Staff(Clef.Bass, [mBassWide])]),
      ]).withMeasureMetadata(0, { topSystemDistance: 220 });

      const layoutBase = calculateScoreLayout(scoreBase, DEFAULT_LAYOUT_CONFIG);
      const layoutWide = calculateScoreLayout(scoreWide, DEFAULT_LAYOUT_CONFIG);

      const sysBase = layoutBase.pages[0].systemLayouts[0];
      const sysWide = layoutWide.pages[0].systemLayouts[0];

      expect(sysWide.y).toBeGreaterThan(sysBase.y);
      const staffGapBase = sysBase.staffLayouts[1].y - sysBase.staffLayouts[0].y;
      const staffGapWide = sysWide.staffLayouts[1].y - sysWide.staffLayouts[0].y;
      expect(staffGapWide).toBeGreaterThan(staffGapBase);
    });
  });

  describe('ENG-LOCK: System casting off & keepWithNext locks', () => {
    it('locks a range of measures into a single system via Score.makeIntoSystem', () => {
      const measures = Array.from(
        { length: 6 },
        () =>
          new Measure(
            [[new NoteSet([new Note(Duration.Whole, new Pitch(60, 0, 0, 4))])]],
            { fifths: 0 },
            Clef.Treble,
          ),
      );
      const part = new Part('Flute', [new Staff(Clef.Treble, measures)]);
      const score = new Score('Casting Off', 'Composer', { fifths: 0 }, [part]).makeIntoSystem(
        0,
        4,
      );

      for (let m = 0; m < 4; m++) {
        expect(score.measureMetadata[m]?.keepWithNext).toBe(true);
      }
      expect(score.measureMetadata[4]?.systemBreak).toBe(true);

      const layout = calculateScoreLayout(score, {
        ...DEFAULT_LAYOUT_CONFIG,
        measuresPerLine: 2,
      });
      // Measures 0..4 should be kept together on the first system despite measuresPerLine: 2
      expect(layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts.length).toBe(5);
    });
  });

  describe('Palette Mode Submenus', () => {
    it('defines Repeats & Bars and all 5 Engrave Mode submenus', () => {
      expect(paletteSubmenus.repeatsAndBars.length).toBeGreaterThan(0);
      expect(paletteSubmenus.engraveLayout.length).toBeGreaterThan(0);
      expect(paletteSubmenus.engravePage.length).toBeGreaterThan(0);
      expect(paletteSubmenus.engraveBeams.length).toBeGreaterThan(0);
      expect(paletteSubmenus.engraveCurves.length).toBeGreaterThan(0);
      expect(paletteSubmenus.engraveNoteheads.length).toBeGreaterThan(0);
    });

    it('applies notehead shapes and display modifiers to notes and updates layout', () => {
      const ns = new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))]);
      const measure = new Measure([[ns]], { fifths: 0 }, Clef.Treble);
      const score = new Score('Noteheads', 'Composer', { fifths: 0 }, [
        new Part('Piano', [new Staff(Clef.Treble, [measure])]),
      ]);

      const updatedDiamond = score.replaceNote(
        0,
        0,
        0,
        0,
        ns.withNotehead(NoteheadShape.Diamond).withNoteheadDisplay({ parenthesized: true }),
        0,
      );
      const layout = calculateScoreLayout(updatedDiamond, DEFAULT_LAYOUT_CONFIG);
      const nl = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0].noteLayouts[0];
      expect(nl.noteheadLayouts[0].note.notehead).toBe(NoteheadShape.Diamond);
      expect(nl.noteheadLayouts[0].note.noteheadDisplay?.parenthesized).toBe(true);
    });

    it('exposes cueStaffSize in engravePage and scales selected staves to 75% via Staff.withSizeScale', () => {
      const staffSizeSection = paletteSubmenus.engravePage.find((s) => s.id === 'staffSize');
      expect(staffSizeSection?.items).toContain('cueStaffSize');

      const m = new Measure(
        [[new NoteSet([new Note(Duration.Whole, new Pitch(60, 0, 0, 4))])]],
        { fifths: 0 },
        Clef.Treble,
      );
      const staffNormal = new Staff(Clef.Treble, [m]);
      const scoreNormal = new Score('Cue Staff Test', 'Composer', { fifths: 0 }, [
        new Part('Piano', [staffNormal, new Staff(Clef.Bass, [m])]),
      ]);

      const scoreCue = scoreNormal.replaceStaff(0, 0, staffNormal.withSizeScale(0.75));
      expect(scoreCue.parts[0].staves[0].sizeScale).toBe(0.75);
      expect(scoreCue.parts[0].staves[1].sizeScale).toBeUndefined();

      const layout = calculateScoreLayout(scoreCue, DEFAULT_LAYOUT_CONFIG);
      const sys = layout.pages[0].systemLayouts[0];
      expect(sys.staffLayouts[0].staff.sizeScale).toBe(0.75);
      expect(sys.staffLayouts[0].height).toBeCloseTo(sys.staffLayouts[1].height * 0.75, 2);

      // Toggling back to 1 clears sizeScale to undefined
      const scoreRestored = scoreCue.replaceStaff(
        0,
        0,
        scoreCue.parts[0].staves[0].withSizeScale(1),
      );
      expect(scoreRestored.parts[0].staves[0].sizeScale).toBeUndefined();
    });
  });
});
