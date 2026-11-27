import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';

describe('ScoreLayout', () => {
  const keySig = { fifths: 0 };

  it('should layout a simple score into pages', () => {
    const staff = new Staff(Clef.Treble, [new Measure([[]]), new Measure([[]])]);
    const score = new Score('Simple Score', 'Composer', keySig, [new Part('Piano', [staff])]);

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

    expect(layout.pages.length).toBeGreaterThan(0);
    expect(layout.pages[0].systemLayouts.length).toBeGreaterThan(0);
    expect(layout.pages[0].titleY).toBeDefined();
  });

  it('reserves a line for the date under the subtitle and pushes the music down', () => {
    const staff = new Staff(Clef.Treble, [new Measure([[]])]);
    const undated = new Score('Dated Score', 'Composer', keySig, [
      new Part('Piano', [staff]),
    ]).withSubtitle('Subtitle');
    const dated = undated.withDate('2028');

    const before = calculateScoreLayout(undated, DEFAULT_LAYOUT_CONFIG).pages[0];
    const after = calculateScoreLayout(dated, DEFAULT_LAYOUT_CONFIG).pages[0];

    expect(before.dateY).toBeUndefined();
    expect(after.dateY).toBeGreaterThan(after.subtitleY!);
    expect(after.composerY!).toBeGreaterThan(after.dateY!);
    expect(after.composerY! - before.composerY!).toBeCloseTo(after.dateY! - after.subtitleY!);
    expect(after.systemLayouts[0].y).toBeGreaterThan(before.systemLayouts[0].y);
  });

  it('should handle pagination when there are many measures', () => {
    const measures = Array.from({ length: 50 }, () => new Measure([[]]));
    const staff = new Staff(Clef.Treble, measures);
    const score = new Score('Big Score', 'Composer', keySig, [new Part('Piano', [staff])]);

    const config = {
      ...DEFAULT_LAYOUT_CONFIG,
      pageHeight: 500,
      measuresPerLine: 2,
    };

    const layout = calculateScoreLayout(score, config);
    expect(layout.pages.length).toBeGreaterThan(1);
  });

  it('should handle manual page breaks', () => {
    const m1 = new Measure([[]]);
    const m2 = new Measure([[]]);

    const staff = new Staff(Clef.Treble, [m1, m2]);
    let score = new Score('Break Score', 'Composer', keySig, [new Part('Piano', [staff])]);

    score = score.withMeasureMetadata(0, { pageBreak: true });

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

    expect(layout.pages.length).toBe(2);
    expect(layout.pages[0].systemLayouts[0].measuresInSystem).toBe(1);
    expect(layout.pages[1].systemLayouts[0].measuresInSystem).toBe(1);
  });

  it('should filter parts based on visiblePartIndices', () => {
    const part1 = new Part('P1', [new Staff(Clef.Treble, [new Measure([[]])])]);
    const part2 = new Part('P2', [new Staff(Clef.Treble, [new Measure([[]])])]);
    const score = new Score('Filter Score', 'Composer', keySig, [part1, part2]);

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG, [1]); // Only P2

    expect(layout.pages[0].systemLayouts[0].staffLayouts.length).toBe(1);
    expect(layout.pages[0].systemLayouts[0].staffLayouts[0].staff).toBe(part2.staves[0]);
  });

  it('should generate cover page when hasCoverPage is true', () => {
    const staff = new Staff(Clef.Treble, [new Measure([[]]), new Measure([[]])]);
    let score = new Score('Cover Score', 'Composer', keySig, [new Part('Piano', [staff])]);
    score = score.withArranger('Arranger Person').withHasCoverPage(true);

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

    expect(layout.pages.length).toBe(2);
    expect(layout.pages[0].isCoverPage).toBe(true);
    expect(layout.pages[0].systemLayouts.length).toBe(0);
    expect(layout.pages[0].titleY).toBeDefined();
    expect(layout.pages[0].arrangerY).toBeDefined();
    expect(layout.pages[1].systemLayouts.length).toBeGreaterThan(0);
  });

  it('should automatically enable cover page if imported score layout exceeds 8 pages', () => {
    const staff = new Staff(
      Clef.Treble,
      Array.from({ length: 50 }, () => new Measure([[]])),
    );
    let rawScore = new Score('Large Score', 'Composer', keySig, [new Part('Piano', [staff])]);

    for (let i = 4; i < 50; i += 5) {
      rawScore = rawScore.withMeasureMetadata(i, { pageBreak: true });
    }

    const checkedScore = Score.checkAutoCoverPage(rawScore);

    expect(checkedScore.hasCoverPage).toBe(true);
  });
  describe('incremental relayout', () => {
    /**
     * A score tall enough that most systems start a new page, which is the case the
     * previous cache keyed on the flattened system index could never handle.
     */
    const pagedConfig = { ...DEFAULT_LAYOUT_CONFIG, pageHeight: 300, measuresPerLine: 2 };

    const buildScore = (measureCount = 12) =>
      new Score('Incremental', 'Composer', keySig, [
        new Part('P1', [
          new Staff(
            Clef.Treble,
            Array.from({ length: measureCount }, () => new Measure([[]])),
          ),
        ]),
        new Part('P2', [
          new Staff(
            Clef.Treble,
            Array.from({ length: measureCount }, () => new Measure([[]])),
          ),
        ]),
      ]);

    /** Every position a layout describes, so a relayout can be compared to a fresh one. */
    const geometry = (layout: ReturnType<typeof calculateScoreLayout>) =>
      layout.pages.map((page) => ({
        height: page.height,
        systems: page.systemLayouts.map((system) => ({
          y: system.y,
          height: system.height,
          start: system.measureStartIndex,
          count: system.measuresInSystem,
          staves: system.staffLayouts.map((staff) => ({
            x: staff.x,
            y: staff.y,
            width: staff.width,
            measures: staff.measureLayouts.map((m) => ({ x: m.x, width: m.width })),
            preMeasureWidth: staff.preMeasureLayout.width,
          })),
        })),
      }));

    it('reuses systems that stay put instead of laying them out again', () => {
      const score = buildScore();
      const first = calculateScoreLayout(score, pagedConfig);
      const second = calculateScoreLayout(score, pagedConfig, undefined, first);

      const firstSystems = new Set(first.pages.flatMap((p) => p.systemLayouts));
      const secondSystems = second.pages.flatMap((p) => p.systemLayouts);

      expect(secondSystems.length).toBeGreaterThan(1);
      expect(secondSystems.every((system) => firstSystems.has(system))).toBe(true);
    });

    it('produces the same layout incrementally as from scratch after an edit', () => {
      const score = buildScore();
      const previous = calculateScoreLayout(score, pagedConfig);

      const staff = score.parts[0].staves[0];
      const edited = score.replaceStaff(
        0,
        0,
        staff.replaceMeasure(5, staff.measures[5].withBarlineStyle('light-heavy' as never)),
      ) as Score;

      expect(geometry(calculateScoreLayout(edited, pagedConfig, undefined, previous))).toEqual(
        geometry(calculateScoreLayout(edited, pagedConfig)),
      );
    });

    it('starts a system in the key that was in force when the system began', () => {
      // A key change on a system's *later* measure must not back-date itself to the start
      // of that system: measures before the change still belong to the old key. Systems at
      // the top of a page used to get this wrong, because they were laid out a second time
      // for their new y with the signature cursor already advanced past themselves — so
      // the whole system was drawn a key too late.
      const measures = Array.from({ length: 16 }, (_, i) =>
        i === 3 ? new Measure([[]]).withKeySignature({ fifths: 4 }) : new Measure([[]]),
      );
      const score = new Score('Key change', 'Composer', keySig, [
        new Part('P', [new Staff(Clef.Treble, measures)]),
      ]);

      const layout = calculateScoreLayout(score, pagedConfig);
      const systems = layout.pages.flatMap((page) => page.systemLayouts);
      const keyAtStartOf = (measureIndex: number) =>
        systems.find((system) => system.measureStartIndex === measureIndex)?.staffLayouts[0]
          .preMeasureLayout.preMeasure.keySignature;

      // Measures 2-3 are one system, and it is the first system of its page. The change is
      // in measure 3, so the system still opens in the original key.
      expect(keyAtStartOf(2)).toEqual({ fifths: 0 });
      // Every later system opens in the new key.
      expect(keyAtStartOf(4)).toEqual({ fifths: 4 });
      expect(keyAtStartOf(8)).toEqual({ fifths: 4 });
    });

    it('applies a key signature change identically whether relaid out or built fresh', () => {
      const score = buildScore();
      const previous = calculateScoreLayout(score, pagedConfig);

      const staff = score.parts[0].staves[0];
      const edited = score.replaceStaff(
        0,
        0,
        staff.replaceMeasure(4, staff.measures[4].withKeySignature({ fifths: 4 })),
      ) as Score;

      // A system reached through the cache must not keep drawing the key signature the
      // score had before the change.
      expect(geometry(calculateScoreLayout(edited, pagedConfig, undefined, previous))).toEqual(
        geometry(calculateScoreLayout(edited, pagedConfig)),
      );
    });

    it('does not reuse a system when the staff itself changed shape', () => {
      const score = buildScore();
      const previous = calculateScoreLayout(score, pagedConfig);

      const staff = score.parts[0].staves[0];
      const edited = score.replaceStaff(
        0,
        0,
        new Staff(Clef.Bass, staff.measures, staff.lineCount, staff.tuning, staff.capo, staff.id),
      ) as Score;

      expect(geometry(calculateScoreLayout(edited, pagedConfig, undefined, previous))).toEqual(
        geometry(calculateScoreLayout(edited, pagedConfig)),
      );
    });

    it('points reused systems at the current staff, not the one they were built from', () => {
      const score = buildScore();
      const previous = calculateScoreLayout(score, pagedConfig);

      const staff = score.parts[0].staves[0];
      const edited = score.replaceStaff(
        0,
        0,
        staff.replaceMeasure(9, staff.measures[9].withStaffText('cue')),
      ) as Score;

      const relayout = calculateScoreLayout(edited, pagedConfig, undefined, previous);
      const currentStaves = edited.getAllStaves();

      for (const page of relayout.pages) {
        for (const system of page.systemLayouts) {
          for (const staffLayout of system.staffLayouts) {
            const current = currentStaves.find(
              (entry) =>
                entry.partIndex === staffLayout.partIndex &&
                entry.staffIndex === staffLayout.staffIndex,
            );
            expect(staffLayout.staff).toBe(current?.staff);
          }
        }
      }
    });

    it('stays correct across a run of consecutive edits', () => {
      let score = buildScore();
      let layout = calculateScoreLayout(score, pagedConfig);

      for (let i = 0; i < 6; i += 1) {
        const staff = score.parts[0].staves[0];
        const at = i % score.getMeasureCount();
        score = score.replaceStaff(
          0,
          0,
          staff.replaceMeasure(at, staff.measures[at].withStaffText(`edit ${i}`)),
        ) as Score;
        layout = calculateScoreLayout(score, pagedConfig, undefined, layout);
      }

      expect(geometry(layout)).toEqual(geometry(calculateScoreLayout(score, pagedConfig)));
    });
  });
  /**
   * A printed page spreads its systems so the last one meets the bottom margin, and leaves a
   * short final system short rather than stretching two bars across the width.
   */
  describe('page and final-system justification', () => {
    const manyMeasures = (n: number) =>
      new Score('Justify', 'Composer', keySig, [
        new Part('Piano', [
          new Staff(
            Clef.Treble,
            Array.from({ length: n }, () => new Measure([[]])),
          ),
        ]),
      ]);

    const systemTops = (page: { systemLayouts: { y: number }[] }) =>
      page.systemLayouts.map((s) => s.y);

    it('spreads the systems of a full page toward the bottom margin', () => {
      const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 2 };
      const layout = calculateScoreLayout(manyMeasures(60), config);

      expect(layout.pages.length).toBeGreaterThan(1);

      const first = layout.pages[0];
      const tops = systemTops(first);
      const last = first.systemLayouts[first.systemLayouts.length - 1];
      const bottom = last.y + last.height;

      // Justified: the final system on a full page reaches the bottom margin.
      expect(bottom).toBeLessThanOrEqual(config.pageHeight - config.marginBottom + 1);
      expect(bottom).toBeGreaterThan(config.pageHeight - config.marginBottom - config.systemMargin);

      // And the gaps it spread are still equal to one another.
      const gaps = tops.slice(1).map((y, i) => y - tops[i]);
      for (const g of gaps) expect(g).toBeCloseTo(gaps[0], 4);
    });

    it('never justifies the last page — the music ends where it ends', () => {
      const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 2 };
      const layout = calculateScoreLayout(manyMeasures(60), config);

      const lastPage = layout.pages[layout.pages.length - 1];
      const last = lastPage.systemLayouts[lastPage.systemLayouts.length - 1];

      expect(last.y + last.height).toBeLessThan(config.pageHeight - config.marginBottom);
    });

    it('leaves a page with only a couple of systems stacked at the top', () => {
      // Two systems on a tall page is not a full page. Floating them half a page apart to
      // meet the bottom margin would read as a mistake, so the slack is left alone.
      const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 1, pageHeight: 2000 };
      const layout = calculateScoreLayout(manyMeasures(4), config);

      const page = layout.pages[0];
      const tops = systemTops(page);

      if (tops.length > 1) {
        const gap = tops[1] - tops[0];
        expect(gap).toBeLessThan(config.pageHeight / 4);
      }
    });

    it('does not stretch a short final system across the page', () => {
      const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 4 };
      // 13 measures over 4 per system leaves a final system of one.
      const layout = calculateScoreLayout(manyMeasures(13), config);

      const systems = layout.pages.flatMap((p) => p.systemLayouts);
      const finalSystem = systems[systems.length - 1];
      const fullSystem = systems[systems.length - 2];

      const widthOf = (s: (typeof systems)[number]) => {
        const staff = s.staffLayouts[0];
        const measures = staff.measureLayouts;
        const lastMeasure = measures[measures.length - 1];
        return lastMeasure.x + lastMeasure.width - staff.x;
      };

      expect(finalSystem.staffLayouts[0].measureLayouts.length).toBeLessThan(
        fullSystem.staffLayouts[0].measureLayouts.length,
      );
      expect(widthOf(finalSystem)).toBeLessThan(widthOf(fullSystem));
    });

    it('stretches the last system when justifyLastSystem is on', () => {
      // The opt-in: every system fills the measure, including a short final one.
      const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 4, justifyLastSystem: true };
      const layout = calculateScoreLayout(manyMeasures(13), config);

      const systems = layout.pages.flatMap((p) => p.systemLayouts);
      const final = systems[systems.length - 1];
      const staff = final.staffLayouts[0];
      const measures = staff.measureLayouts;
      const right = measures[measures.length - 1].x + measures[measures.length - 1].width;

      expect(right).toBeCloseTo(config.pageWidth - config.marginRight, 0);
    });

    it('leaves it short when the flag is off, which is the default', () => {
      expect(DEFAULT_LAYOUT_CONFIG.justifyLastSystem).toBe(false);

      const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 4 };
      const layout = calculateScoreLayout(manyMeasures(13), config);

      const systems = layout.pages.flatMap((p) => p.systemLayouts);
      const final = systems[systems.length - 1];
      const measures = final.staffLayouts[0].measureLayouts;
      const right = measures[measures.length - 1].x + measures[measures.length - 1].width;

      expect(right).toBeLessThan(config.pageWidth - config.marginRight);
    });

    it('changes nothing about the earlier systems either way', () => {
      const base = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 4 };

      const widthsWith = (justifyLastSystem: boolean) => {
        const layout = calculateScoreLayout(manyMeasures(13), { ...base, justifyLastSystem });
        const systems = layout.pages.flatMap((p) => p.systemLayouts);

        // Every system but the last.
        return systems.slice(0, -1).map((sys) => {
          const measures = sys.staffLayouts[0].measureLayouts;
          return measures[measures.length - 1].x + measures[measures.length - 1].width;
        });
      };

      expect(widthsWith(true)).toEqual(widthsWith(false));
    });

    it('still fills the width when the last system is full', () => {
      const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 4 };
      // 12 measures over 4 per system divides evenly, so the last system is as full as any.
      const layout = calculateScoreLayout(manyMeasures(12), config);

      const systems = layout.pages.flatMap((p) => p.systemLayouts);

      const widthOf = (s: (typeof systems)[number]) => {
        const staff = s.staffLayouts[0];
        const measures = staff.measureLayouts;
        const lastMeasure = measures[measures.length - 1];
        return lastMeasure.x + lastMeasure.width - staff.x;
      };

      const final = widthOf(systems[systems.length - 1]);
      const previous = widthOf(systems[systems.length - 2]);
      expect(final).toBeCloseTo(previous, 4);
    });
    it('fully justifies a score that is a single system', () => {
      // reqWidths is a minimum, not a comfortable width. With no earlier system to take a
      // density from there is nothing to scale it by, so a one-line piece fills the measure
      // rather than being squeezed into the left of the page.
      const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 4 };
      const layout = calculateScoreLayout(manyMeasures(3), config);

      const systems = layout.pages.flatMap((p) => p.systemLayouts);
      expect(systems).toHaveLength(1);

      const staff = systems[0].staffLayouts[0];
      const measures = staff.measureLayouts;
      const right = measures[measures.length - 1].x + measures[measures.length - 1].width;

      expect(right).toBeCloseTo(config.pageWidth - config.marginRight, 0);
    });
  });
  /**
   * Bar widths follow the bar's rhythm, using the same spacing law the notes inside it are
   * laid out with — so a quarter note takes the same room in every bar of a system. Weighting
   * by note count gave two bars of the same duration different space per unit of time
   * depending on how they were divided.
   */
  describe('bar widths follow rhythm, not note count', () => {
    const barOf = (durations: Duration[]) =>
      new Measure([durations.map((d) => new NoteSet([new Note(d, new Pitch(67))]))]);

    /** Rendered width of each bar of the first system. */
    const barWidths = (measures: Measure[]) => {
      const score = new Score('Widths', '', keySig, [
        new Part('Flute', [new Staff(Clef.Treble, measures)]),
      ]);
      const layout = calculateScoreLayout(score, { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 8 });

      return layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts.map((ml) => ml.width);
    };

    it('gives a busier bar more room than a sparser one of the same duration', () => {
      const [, sparse, busy] = barWidths([
        barOf([Duration.Quarter, Duration.Quarter, Duration.Half]),
        barOf([Duration.Whole]),
        barOf([
          Duration.Eighth,
          Duration.Eighth,
          Duration.Eighth,
          Duration.Eighth,
          Duration.Eighth,
          Duration.Eighth,
          Duration.Eighth,
          Duration.Eighth,
        ]),
      ]);

      expect(busy).toBeGreaterThan(sparse);
    });

    it('gives two bars of identical rhythm the same width', () => {
      // Compared mid-system: the opening bar legitimately carries the clef, key and time
      // signature, so it is wider than its neighbours whatever their rhythm.
      const rhythm = [Duration.Quarter, Duration.Quarter, Duration.Half];
      const [, b, c] = barWidths([barOf(rhythm), barOf(rhythm), barOf(rhythm)]);

      expect(b).toBeCloseTo(c, 4);
    });

    it('does not give a bar of four quarters four times a whole note’s width', () => {
      // The curve applies here too: more events earn more room, but not proportionally.
      const [, whole, quarters] = barWidths([
        barOf([Duration.Quarter, Duration.Quarter, Duration.Half]),
        barOf([Duration.Whole]),
        barOf([Duration.Quarter, Duration.Quarter, Duration.Quarter, Duration.Quarter]),
      ]);

      expect(quarters).toBeLessThan(4 * whole);
    });
  });

  describe('stripMode layout', () => {
    const barOf = (durations: Duration[]) =>
      new Measure([durations.map((d) => new NoteSet([new Note(d, new Pitch(67))]))]);

    it('places all measures into a single continuous system on a single page', () => {
      const bars = Array.from({ length: 16 }, () =>
        barOf([Duration.Quarter, Duration.Quarter, Duration.Quarter, Duration.Quarter]),
      );
      const score = new Score('Strip Test', 'Composer', keySig, [
        new Part('Piano', [new Staff(Clef.Treble, bars)]),
      ]);

      const standardLayout = calculateScoreLayout(score, {
        ...DEFAULT_LAYOUT_CONFIG,
        stripMode: false,
      });
      // Standard layout breaks 16 measures across multiple systems
      expect(
        standardLayout.pages.reduce((acc, p) => acc + p.systemLayouts.length, 0),
      ).toBeGreaterThan(1);

      const stripLayout = calculateScoreLayout(score, {
        ...DEFAULT_LAYOUT_CONFIG,
        stripMode: true,
      });

      // Strip mode produces exactly 1 page with exactly 1 system containing all 16 measures
      expect(stripLayout.pages).toHaveLength(1);
      expect(stripLayout.pages[0].systemLayouts).toHaveLength(1);
      expect(stripLayout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts).toHaveLength(16);
      expect(stripLayout.pages[0].width).toBeGreaterThan(DEFAULT_LAYOUT_CONFIG.pageWidth);
    });
  });
});

describe('vertical spacing of a justified page', () => {
  const keySig = { fifths: 0 };
  const p = (midi: number) => new Pitch(midi, 0, 0, 4);

  /**
   * A grand staff whose systems reach different distances below their last staff line: the
   * pedalling comes and goes in runs longer than a system, so a page carries both the systems
   * that print a bracket under the staff and the ones that do not.
   */
  const pedalScore = (bars: number): Score => {
    const treble: Measure[] = [];
    const bass: Measure[] = [];

    for (let i = 0; i < bars; i += 1) {
      treble.push(
        new Measure([
          [0, 2, 4, 2].map((o) => new NoteSet([new Note(Duration.Quarter, p(67 + o))])),
        ]),
      );
      const pedals = Math.floor(i / 6) % 2 === 0;
      bass.push(
        new Measure([
          [0, 3].map((o, j) => {
            const note = new Note(Duration.Half, p(43 + o));
            if (!pedals) return new NoteSet([note]);

            return new NoteSet([
              note.copyWith({
                pedal: { type: 'sustain', placement: j === 0 ? 'start' : 'stop', style: 'bracket' },
              }),
            ]);
          }),
        ]),
      );
    }

    return new Score('Pedalled', 'Composer', keySig, [
      new Part('Piano', [new Staff(Clef.Treble, treble), new Staff(Clef.Bass, bass)]),
    ]);
  };

  /** The distance from each system's last staff line to the next system's first. */
  const systemGaps = (page: {
    systemLayouts: { y: number; height: number; legroom?: number; headroom?: number }[];
  }) => {
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    const gaps: number[] = [];

    for (let i = 0; i < page.systemLayouts.length - 1; i += 1) {
      const a = page.systemLayouts[i];
      const b = page.systemLayouts[i + 1];
      const aBottomLine = a.y + a.height - Math.max(0, (a.legroom ?? 0) - 2 * ls);
      const bTopLine = b.y + Math.max(0, (b.headroom ?? 0) - 2 * ls);
      gaps.push(bTopLine - aBottomLine);
    }

    return gaps;
  };

  it('spaces the systems of a full page equally, whatever hangs below each one', () => {
    const layout = calculateScoreLayout(pedalScore(48), DEFAULT_LAYOUT_CONFIG);
    const full = layout.pages.find((pg) => !pg.isCoverPage && pg.systemLayouts.length > 2);

    expect(full).toBeDefined();

    const gaps = systemGaps(full!);
    expect(gaps.length).toBeGreaterThan(1);

    // Equal to within a pixel. Growing every gap by the same amount instead left the page
    // as uneven as its systems: the ones carrying a pedal bracket sat further from their
    // neighbour than the ones that did not.
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1);
  });

  it('never floats the systems of a page further apart than a page of music reads', () => {
    // A page that holds one system fewer than it might has that system's worth of paper to
    // put somewhere. Spread across the gaps with nothing to stop it, it set the Polonaise
    // 18.5 staff spaces apart where its reference engraving holds 10.1.
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;

    for (const bars of [30, 36, 42, 48, 54]) {
      const layout = calculateScoreLayout(pedalScore(bars), DEFAULT_LAYOUT_CONFIG);

      for (const page of layout.pages) {
        if (page.isCoverPage) continue;

        for (const gap of systemGaps(page)) {
          expect(gap / ls).toBeLessThanOrEqual(15.01);
        }
      }
    }
  });

  it('never closes a gap below what the music hanging into it needs', () => {
    const layout = calculateScoreLayout(pedalScore(48), DEFAULT_LAYOUT_CONFIG);

    for (const page of layout.pages) {
      if (page.isCoverPage) continue;

      for (const gap of systemGaps(page)) {
        expect(gap).toBeGreaterThan(0);
      }
    }
  });

  describe('hidden movements', () => {
    const barOf = (durations: Duration[]) =>
      new Measure([durations.map((d) => new NoteSet([new Note(d, new Pitch(67))]))]);

    it('replaces a hidden movement with a single white placeholder page showing only its name', () => {
      const barsMvt1 = Array.from({ length: 8 }, () =>
        barOf([Duration.Quarter, Duration.Quarter, Duration.Quarter, Duration.Quarter]),
      );
      const barsMvt2 = Array.from({ length: 8 }, () =>
        barOf([Duration.Quarter, Duration.Quarter, Duration.Quarter, Duration.Quarter]),
      );
      let score = new Score('Sonata', 'Composer', keySig, [
        new Part('Piano', [new Staff(Clef.Treble, [...barsMvt1, ...barsMvt2])]),
      ]);

      score = score
        .withMeasureMetadata(0, { movementNumber: 'I', movementTitle: 'Allegro' })
        .withMeasureMetadata(7, { pageBreak: true, systemBreak: true })
        .withMeasureMetadata(8, { movementNumber: 'II', movementTitle: 'Adagio' });

      // Layout with Movement II hidden
      const layoutWithHidden = calculateScoreLayout(score, {
        ...DEFAULT_LAYOUT_CONFIG,
        hiddenMovementIndices: [1],
      });

      // Find the hidden movement page
      const hiddenPages = layoutWithHidden.pages.filter((p) => p.isHiddenMovementPage);
      expect(hiddenPages).toHaveLength(1);

      const hiddenPage = hiddenPages[0];
      expect(hiddenPage.systemLayouts).toHaveLength(0);
      expect(hiddenPage.hiddenMovement?.index).toBe(1);
      expect(hiddenPage.hiddenMovement?.number).toBe('II');
      expect(hiddenPage.hiddenMovement?.title).toBe('Adagio');
      expect(hiddenPage.hiddenMovement?.displayName).toBe('II. Adagio');

      // The visible movement (Movement I) has normal systems
      const visiblePages = layoutWithHidden.pages.filter((p) => !p.isHiddenMovementPage);
      expect(visiblePages.length).toBeGreaterThanOrEqual(1);
      expect(visiblePages[0].systemLayouts.length).toBeGreaterThan(0);
    });

    it('renders movement header on the following page when movement break starts a new page', () => {
      const bars = Array.from({ length: 4 }, () =>
        barOf([Duration.Quarter, Duration.Quarter, Duration.Quarter, Duration.Quarter]),
      );
      let score = new Score('Sonata', 'Composer', keySig, [
        new Part('Piano', [new Staff(Clef.Treble, bars)]),
      ]);

      score = score
        .withMeasureMetadata(0, { movementNumber: 'I', movementTitle: 'Allegro' })
        .withMeasureMetadata(1, { pageBreak: true, systemBreak: true })
        .withMeasureMetadata(2, { movementNumber: 'II', movementTitle: 'Andante' });

      const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

      expect(layout.pages.length).toBe(2);
      expect(layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0].measureIndex).toBe(
        0,
      );
      expect(layout.pages[1].systemLayouts[0].staffLayouts[0].measureLayouts[0].measureIndex).toBe(
        2,
      );

      // Page 2 should have movement header
      expect(layout.pages[1].movementHeader).toEqual({
        number: 'II',
        title: 'Andante',
      });
      expect(layout.pages[1].movementHeaderY).toBeDefined();
    });

    it('renders movement header even if movement only specifies a title without a number', () => {
      const bars = Array.from({ length: 4 }, () =>
        barOf([Duration.Quarter, Duration.Quarter, Duration.Quarter, Duration.Quarter]),
      );
      let score = new Score('Sonata', 'Composer', keySig, [
        new Part('Piano', [new Staff(Clef.Treble, bars)]),
      ]);

      score = score
        .withMeasureMetadata(0, { movementTitle: 'Prelude' })
        .withMeasureMetadata(1, { pageBreak: true, systemBreak: true })
        .withMeasureMetadata(2, { movementTitle: 'Menuetto' });

      const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

      expect(layout.pages.length).toBe(2);
      expect(layout.pages[1].movementHeader).toEqual({
        number: '',
        title: 'Menuetto',
      });
      expect(layout.pages[1].movementHeaderY).toBeDefined();
    });
  });
});
