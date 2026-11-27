import {
  DEFAULT_LAYOUT_CONFIG,
  LayoutConfig,
  MeasureLayout,
  NoteLayout,
  PageLayout,
  ScoreAnnotation,
  ScoreLayout,
  StaffLayout,
  StaffSystemLayout,
  calculateMeasureLayout,
  courtesyCancelKey,
  resolveLayoutConfig,
  scaleLayoutConfig,
} from '../layouts';
import { DRUM_KEY_SPACES, DrumKeyLayout } from '../layouts/DrumKeyLayout';
import {
  MID_SYSTEM_CLEF_SCALE,
  getClefWidth,
  getFontString,
  measureNumberStyle,
  midSystemClefOffsets,
  midSystemClefReserve,
  namesOnLaterSystems,
  partNameStyle,
  partNamesVisible,
  timeSignatureDrawnWidth,
} from '../layouts/LayoutUtils';
import { MID_BAR_CLEF_GAP_SPACES } from '../layouts/MeasureLayout';
import { DYNAMIC_SPLIT_SPACES } from '../layouts/StaffSystemLayout';
import { StripStickyMetrics } from '../layouts/StripStickyLayout';
import {
  Arpeggio,
  Articulation,
  Clef,
  Duration,
  InstrumentFamily,
  Measure,
  NoteheadShape,
  Pitch,
  Score,
  StaffGroupSymbol,
  StemDirection,
  getInstrumentPlayableRange,
  hasStartRepeat,
  voltaSpans,
} from '../models';
import {
  MarkingAnchor,
  MarkingBox,
  MarkingKind,
  MarkingSelection,
  SELECTED_MARKING_COLOR,
  markingMatches,
} from './Markings';
import { DynamicPlacement, NoteRenderer, StaffTextBox } from './NoteRenderer';
import { StackCategory } from './StackPriority';
import { StaffRenderer } from './StaffRenderer';
import { VerticalStackEngine } from './VerticalStackEngine';
import {
  accidentalAdvanceSpaces,
  bracesItsStaves,
  codaWidth,
  drawArpeggio,
  drawBrace,
  drawCoda,
  drawMeasureRepeat,
  drawNotehead,
  drawPercussionClef,
  drawSegno,
  drawStaffGroupSymbol,
  keySignatureSpan,
  segnoWidth,
  staffGroupSymbolWidth,
} from './glyphs';
import { ensureMusicFont } from './musicFont';

/** Vertical padding (in logical px) around a tile's clipRect when culling staves. */
export function tileStaffClipPad(staffLineSpacing: number): number {
  return Math.max(120, staffLineSpacing * 25);
}

const crossStaffBeamGroupsCache = new WeakMap<StaffSystemLayout, Set<number>>();

/**
 * How much clear gap a cross-staff passage has to leave under itself for the dynamics to stay
 * between the staves, in staff spaces.
 *
 * Enough for a hairpin's opening and a little air either side. Below it the gap is full, and
 * the line belongs under the instrument instead.
 */
const CROSS_STAFF_DYNAMIC_ROOM_SPACES = 2.4;

/**
 * Bars whose notes are hidden because a sign earlier in the staff stands in for them.
 *
 * A multi-measure rest and a multi-bar measure-repeat sign are each drawn once and cover the
 * bars that follow; those bars keep their notes in the model, and only the drawing is
 * suppressed. The bar that carries the sign is not in the set — it draws the sign itself.
 */
function coveredMeasureIndices(measures: readonly Measure[]): Set<number> {
  const covered = new Set<number>();

  measures.forEach((measure, index) => {
    const span = measure?.multiMeasureRestCount ?? measure?.measureRepeatCount;
    if (span === undefined || span < 2) return;

    for (let i = index + 1; i < Math.min(index + span, measures.length); i++) {
      covered.add(i);
    }
  });

  return covered;
}

/**
 * Main renderer that orchestrates all drawing operations.
 */

/** How tall a segno or coda stands, in staff spaces (Bravura ink height is ~4.25 spaces). */
const ROADMAP_SIGN_SPACES = 4.3;

/**
 * The bars of a chord chart that hold no chord symbol of their own but follow one: the chord
 * before carries on through them. Bars before the first chord (a pickup, an intro) stay empty.
 */
export function chordCarriedBars(measures: readonly Measure[]): Set<number> {
  const carried = new Set<number>();
  let seenChord = false;
  measures.forEach((measure, index) => {
    const hasChord = measure.voices
      .flat()
      .some((noteSet) => noteSet.notes.some((note) => note.chord || note.fretboardDiagram));
    if (hasChord) seenChord = true;
    else if (seenChord) carried.add(index);
  });
  return carried;
}

export class ScoreRenderer {
  /** Where this page's bar numbers were drawn, so the page number can stand clear of them. */
  private measureNumberBoxes: { left: number; right: number; top: number; bottom: number }[] = [];

  private staffRenderer: StaffRenderer;
  private noteRenderer: NoteRenderer;
  private config: LayoutConfig;

  constructor(
    private ctx: CanvasRenderingContext2D,
    config: Partial<LayoutConfig> = {},
  ) {
    this.config = resolveLayoutConfig({ ...DEFAULT_LAYOUT_CONFIG, ...config });
    this.staffRenderer = new StaffRenderer(ctx, this.config);
    this.noteRenderer = new NoteRenderer(this.ctx, this.config);
    this.staffLs = this.config.staffLineSpacing;

    // Start the music font loading the first time anything renders, so that a surface which
    // never asked for it still gets the engraved glyphs on its next paint. Deliberately not
    // awaited: a renderer that has no font yet has a page to draw, and draws it with the
    // hand-drawn glyphs. Surfaces that can repaint listen for it — see `useMusicFont`.
    void ensureMusicFont();
  }

  /** Drawn instead of the foreground colour while set — how a selected bar mark is shown. */
  private inkOverride: string | null = null;

  private get fgColor(): string {
    return this.inkOverride ?? (this.config.theme === 'dark' ? '#f8fafc' : '#000');
  }

  private selectedMarking: MarkingSelection | null = null;
  private currentScore: Score | null = null;

  /** Draw this mark in the selection colour on the next render. */
  setSelectedMarking(selection: MarkingSelection | null): void {
    this.selectedMarking = selection;
    this.noteRenderer.setSelectedMarking(selection);
  }

  /** Everything selectable the last render drew, with where it went — see `Markings.ts`. */
  get markingBoxes(): MarkingBox[] {
    return this.noteRenderer.markingBoxes;
  }

  private getBarMarkingOffset(
    staffLayout: StaffLayout,
    measureIndex: number,
    kind: MarkingKind,
    detail?: string,
  ): { dx: number; dy: number; dxPx: number; dyPx: number } {
    if (!this.currentScore) return { dx: 0, dy: 0, dxPx: 0, dyPx: 0 };
    const specificKey = detail !== undefined ? `${kind}:${detail}` : kind;
    const measureOffsets =
      this.currentScore.parts[staffLayout.partIndex]?.staves[staffLayout.staffIndex]?.measures[
        measureIndex
      ]?.markingOffsets;
    const metaOffsets = this.currentScore.measureMetadata[measureIndex]?.markingOffsets;
    const entry =
      measureOffsets?.[specificKey] ??
      measureOffsets?.[kind] ??
      metaOffsets?.[specificKey] ??
      metaOffsets?.[kind];
    if (!entry) return { dx: 0, dy: 0, dxPx: 0, dyPx: 0 };
    return {
      dx: entry.dx,
      dy: entry.dy,
      dxPx: entry.dx * this.staffLs,
      dyPx: entry.dy * this.staffLs,
    };
  }

  /**
   * Draw a mark that belongs to a bar, in the selection colour if it is the selected one, and
   * note where it went.
   *
   * `draw` returns the box its ink took; the bar's marks are drawn by helpers of their own,
   * each of which knows its extent better than anything that could be worked out here.
   */
  private drawBarMark(
    kind: MarkingKind,
    staffLayout: StaffLayout,
    measureIndex: number,
    draw: () => { left: number; right: number; top: number; bottom: number },
    detail?: string,
  ): void {
    const anchor: MarkingAnchor = {
      partIndex: staffLayout.partIndex,
      staffIndex: staffLayout.staffIndex,
      measureIndex,
      voiceIndex: 0,
      noteIndex: -1,
    };
    const selected = markingMatches(this.selectedMarking, kind, anchor, detail);
    const off = this.getBarMarkingOffset(staffLayout, measureIndex, kind, detail);
    const hasOffset = off.dxPx !== 0 || off.dyPx !== 0;

    if (selected) {
      this.inkOverride = SELECTED_MARKING_COLOR;
      this.staffRenderer.inkOverride = SELECTED_MARKING_COLOR;
    }

    if (hasOffset) {
      this.ctx.save();
      this.ctx.translate(off.dxPx, off.dyPx);
    }

    try {
      const box = draw();
      this.noteRenderer.markingBoxes.push({
        ...anchor,
        kind,
        ...(detail !== undefined ? { detail } : {}),
        left: box.left + off.dxPx,
        right: box.right + off.dxPx,
        top: box.top + off.dyPx,
        bottom: box.bottom + off.dyPx,
        anchorX: (box.left + box.right) / 2,
        anchorY: (box.top + box.bottom) / 2,
        offsetStaffSpaces: { dx: off.dx, dy: off.dy },
      });
    } finally {
      if (hasOffset) {
        this.ctx.restore();
      }
      this.inkOverride = null;
      this.staffRenderer.inkOverride = null;
    }
  }

  /** The box of a tempo marking drawn at `left`, whose band top `drawTempoMarking` returned. */
  private tempoBox(left: number, top: number) {
    const ls = this.staffLs;
    // The top returned is the text's; the metronome note's stem reaches above it.
    const centre = top + this.config.tempoStyle.fontSize;
    return {
      left,
      right: Math.max(left + ls * 2, this.staffRenderer.lastTempoRight),
      top: Math.min(top, centre - ls * 3.8),
      bottom: centre + this.config.tempoStyle.fontSize * 0.6,
    };
  }

  private get bgColor(): string {
    return this.config.theme === 'dark' ? '#1e293b' : '#fff';
  }

  private getPartGroups(staffLayouts: StaffLayout[]): Map<number, StaffLayout[]> {
    const partGroups = new Map<number, StaffLayout[]>();

    for (const sl of staffLayouts) {
      if (!partGroups.has(sl.partIndex)) {
        partGroups.set(sl.partIndex, []);
      }
      partGroups.get(sl.partIndex)!.push(sl);
    }
    return partGroups;
  }

  /**
   * Point both renderers at a staff's own size before anything is drawn on it.
   *
   * One system can hold staves of different sizes — a cue staff above a full-size one — so the
   * size is set per staff rather than once per score. A staff at the score's own size gets the
   * score's own layout object back untouched, so the ordinary case is identical, not merely
   * equivalent.
   */
  private useStaffScale(staffLayout: StaffLayout): void {
    const scale = staffLayout.staff.sizeScale ?? 1;
    this.staffLs = staffLayout.staffLineSpacing;
    this.staffRenderer.setStaffScale(scale);
    this.noteRenderer.setStaffScale(scale);
  }

  /**
   * The staff unit of the staff currently being drawn.
   *
   * Set by {@link useStaffScale}. Everything that belongs *to a staff* — its bar numbers, the
   * words and marks above it, the level its dynamics sit on — is measured from this, so that a
   * cue staff's annotations shrink with it. What spans the system instead — the brace, the
   * staff-group brackets, a boxed system block — keeps the score's own unit, because it is
   * shared by staves that may not be the same size.
   */
  private staffLs: number;

  /**
   * Render a specific page of the score
   */
  /** Where the staff texts of the last rendered page were drawn — see `NoteRenderer`. */
  get staffTextBoxes(): StaffTextBox[] {
    return this.noteRenderer.staffTextBoxes;
  }

  /**
   * Render the sticky left header for Strip view: paper backdrop, staff lines,
   * initial barline / system brace & brackets, active clef / key / time signature,
   * and optional abbreviated part names.
   */
  renderStripStickyHeader(
    score: Score,
    systemLayout: StaffSystemLayout,
    metrics: StripStickyMetrics,
    pageHeight: number,
  ): void {
    this.currentScore = score;
    const { width, systemStartX, preMeasureLayouts, showPartNames, partLabels, nameRightX } =
      metrics;

    this.ctx.save();
    this.ctx.fillStyle = this.bgColor;
    this.ctx.fillRect(0, 0, width, pageHeight);
    this.ctx.fillStyle = this.fgColor;
    this.ctx.strokeStyle = this.fgColor;

    // Synthetic shifted staff layouts so StaffRenderer and drawSystemBrace reuse
    // 100% of the normal engraving logic at the sticky header's X coordinates.
    const shiftedStaffLayouts: StaffLayout[] = systemLayout.staffLayouts.map((sl, idx) => {
      const pml = preMeasureLayouts[idx];
      return {
        ...sl,
        x: systemStartX + pml.width,
        width: Math.max(0, width - (systemStartX + pml.width)),
        preMeasureLayout: pml,
        measureLayouts: [],
      };
    });

    const shiftedSystem: StaffSystemLayout = {
      ...systemLayout,
      staffLayouts: shiftedStaffLayouts,
    };

    for (const staffLayout of shiftedStaffLayouts) {
      this.useStaffScale(staffLayout);
      this.staffRenderer.drawStaffLines(staffLayout);
      this.staffRenderer.drawPreMeasure(staffLayout);
    }

    // Restore score-level scale before system-wide brace/barline and labels.
    this.staffLs = this.config.staffLineSpacing;
    this.staffRenderer.setStaffScale(1);
    this.noteRenderer.setStaffScale(1);

    if (shiftedStaffLayouts.length >= 2) {
      this.drawSystemBrace(score, shiftedSystem);
    } else if (shiftedStaffLayouts.length === 1 && this.config.scoreType !== 'chordChart') {
      const sl = shiftedStaffLayouts[0];
      const lineCount = sl.staff.lineCount;
      const halfHeight = sl.staffLineSpacing * (lineCount <= 1 ? 1 : (lineCount - 1) / 2);
      this.ctx.save();
      this.ctx.strokeStyle = this.fgColor;
      this.ctx.lineWidth = this.config.barlineWidth;
      this.ctx.beginPath();
      this.ctx.moveTo(systemStartX, sl.y - halfHeight);
      this.ctx.lineTo(systemStartX, sl.y + halfHeight);
      this.ctx.stroke();
      this.ctx.restore();
    }

    if (showPartNames && partLabels.size > 0) {
      this.ctx.save();
      this.ctx.font = getFontString(partNameStyle(this.config), this.config.musicFont);
      this.ctx.fillStyle = this.fgColor;
      this.ctx.textAlign = 'right';
      this.ctx.textBaseline = 'middle';

      const partGroups = this.getPartGroups(shiftedStaffLayouts);

      for (const [pIdx, label] of partLabels.entries()) {
        const partStaves = partGroups.get(pIdx);
        if (!partStaves || partStaves.length === 0) continue;
        const centerY = (partStaves[0].y + partStaves[partStaves.length - 1].y) / 2;
        this.ctx.fillText(label, nameRightX, centerY);
      }
      this.ctx.restore();
    }

    this.ctx.restore();
  }

  render(
    score: Score,
    layout: ScoreLayout,
    pageIndex: number = 0,
    clipRect?: { left: number; top: number; right: number; bottom: number },
  ): void {
    this.currentScore = score;
    this.measureNumberBoxes = [];
    this.noteRenderer.staffTextBoxes.length = 0;
    this.noteRenderer.markingBoxes.length = 0;
    const page = layout.pages[pageIndex];
    if (!page) return;

    // Clear canvas
    this.ctx.fillStyle = this.bgColor;
    if (clipRect) {
      this.ctx.fillRect(
        clipRect.left,
        clipRect.top,
        clipRect.right - clipRect.left,
        clipRect.bottom - clipRect.top,
      );
    } else {
      this.ctx.fillRect(0, 0, page.width, page.height);
    }
    this.ctx.fillStyle = this.fgColor;
    this.ctx.strokeStyle = this.fgColor;

    // If this is a cover page, render the cover page and return.
    // Strip mode lays out a single horizontal line of music with no cover page.
    if (
      page.isCoverPage ||
      (!this.config.stripMode &&
        score.hasCoverPage &&
        pageIndex === 0 &&
        page.systemLayouts.length === 0)
    ) {
      this.drawCoverPage(score, page);
      return;
    }

    // If this is a hidden movement placeholder page, render it and return
    if (page.isHiddenMovementPage) {
      this.drawHiddenMovementPage(page);
      return;
    }

    // Draw title and composer if on this page
    if (page.titleY !== undefined) {
      this.drawTitle(score, page);
    }

    if (page.drumKey) this.drawDrumKey(page.drumKey, page.width);

    // Draw movement header if on this page
    if (page.movementHeader && page.movementHeaderY !== undefined) {
      this.drawMovementHeader(page.movementHeader, page.width / 2, page.movementHeaderY);
    }

    const isAbsoluteFirstSystem = pageIndex === 0;

    // Repeat endings are spans across bars, not marks on them, and one can run past a system
    // break — so they are resolved once for the whole score and each system draws its share.
    let hasAnyVolta = false;

    for (let i = 0; i < score.measureMetadata.length; i++) {
      if (score.measureMetadata[i]?.volta) {
        hasAnyVolta = true;
        break;
      }
    }

    const spans = hasAnyVolta
      ? voltaSpans(
          score.measureMetadata.map((m) => m?.volta),
          score.measureMetadata.map((m) => hasStartRepeat(m?.repeats)),
        )
      : [];

    // Precompute barlinesThrough part-index sets once per page render using O(1) id lookup.
    const barlinesThroughGroups: Set<number>[] = (() => {
      const groups = score.staffGroups;
      if (!groups || groups.length === 0) return [];
      let partIndexById: Map<string, number> | undefined;
      const result: Set<number>[] = [];

      for (let g = 0; g < groups.length; g++) {
        const group = groups[g];
        if (!group.barlinesThrough) continue;
        if (!partIndexById) {
          partIndexById = new Map<string, number>();
          for (let p = 0; p < score.parts.length; p++) {
            partIndexById.set(score.parts[p].id, p);
          }
        }

        const indices = new Set<number>();

        for (let i = 0; i < group.partIds.length; i++) {
          const idx = partIndexById.get(group.partIds[i]);
          if (idx !== undefined) indices.add(idx);
        }
        result.push(indices);
      }
      return result;
    })();

    // Render each system on this page
    page.systemLayouts.forEach((systemLayout, sysIdx) => {
      if (clipRect && !this.config.stripMode) {
        const pad = Math.max(
          300,
          (systemLayout.headroom ?? 0) +
            (systemLayout.legroom ?? 0) +
            this.config.staffLineSpacing * 20,
        );

        if (
          systemLayout.y + systemLayout.height + pad < clipRect.top ||
          systemLayout.y - pad > clipRect.bottom
        ) {
          return;
        }
      }

      const isFirstSystemOfScore = isAbsoluteFirstSystem && sysIdx === 0;

      const staffEngines = new Map<number, VerticalStackEngine>();

      // Draw barlines for the entire system (across all staves)
      this.staffRenderer.drawSystemBarlines(
        systemLayout.staffLayouts,
        score.getMeasureCount(),
        barlinesThroughGroups,
      );

      // Draw system block (boxed text spanning the full system width) if present
      const firstStaffOfSystem = systemLayout.staffLayouts[0];
      const systemBlockMeasure = firstStaffOfSystem?.measureLayouts.find(
        (ml) => ml.metadata?.systemBlock,
      );

      if (firstStaffOfSystem && systemBlockMeasure?.metadata?.systemBlock) {
        const systemLeftX = firstStaffOfSystem.x - firstStaffOfSystem.preMeasureLayout.width;
        const lastML =
          firstStaffOfSystem.measureLayouts[firstStaffOfSystem.measureLayouts.length - 1];
        const systemRightX = lastML.x + lastML.width;

        // A tempo marking (default score tempo on the first system, or a per-measure
        // override) is drawn just above the staff too — clear extra space above it.
        const hasTempoInSystem =
          (isFirstSystemOfScore &&
            !score.measureMetadata[0]?.tempo &&
            !this.config.hideScoreTempo) ||
          firstStaffOfSystem.measureLayouts.some((ml) => ml.metadata?.tempo);
        const tempoClearance = hasTempoInSystem ? this.config.staffLineSpacing * 4.5 : 0;

        this.drawSystemBlock(
          systemLeftX,
          systemRightX - systemLeftX,
          firstStaffOfSystem.y,
          systemBlockMeasure.metadata.systemBlock,
          tempoClearance,
        );
      }

      // Draw movement header if a movement begins on this system and was not drawn at the page level
      const movementMeasure = firstStaffOfSystem?.measureLayouts[0];

      if (
        (movementMeasure?.metadata?.movementNumber || movementMeasure?.metadata?.movementTitle) &&
        (page.movementHeaderY === undefined || sysIdx > 0)
      ) {
        const header = {
          number: movementMeasure.metadata.movementNumber || '',
          title: movementMeasure.metadata.movementTitle,
        };
        const hasTitle =
          !!movementMeasure.metadata.movementTitle &&
          (!movementMeasure.metadata.movementNumber ||
            movementMeasure.metadata.movementTitle.trim().toUpperCase() !==
              movementMeasure.metadata.movementNumber.toUpperCase());
        const headerY =
          firstStaffOfSystem.y - this.config.staffLineSpacing * (hasTitle ? 6.0 : 4.0);
        const systemCenterX = page.width / 2;
        this.drawMovementHeader(header, systemCenterX, headerY);
      }

      // One instruction is printed once per system, however many voices the file wrote it on.
      this.noteRenderer.beginSystem();

      const staffIndexMap = new Map<StaffLayout, number>();
      const stavesByPart = new Map<number, StaffLayout[]>();
      systemLayout.staffLayouts.forEach((sl, idx) => {
        staffIndexMap.set(sl, idx);
        let list = stavesByPart.get(sl.partIndex);

        if (!list) {
          list = [];
          stavesByPart.set(sl.partIndex, list);
        }
        list.push(sl);
      });

      let visibleStaffLayouts = systemLayout.staffLayouts;
      let visiblePartSet: Set<number> | undefined;

      if (clipRect && !this.config.stripMode && systemLayout.staffLayouts.length > 1) {
        const staffPad = tileStaffClipPad(this.config.staffLineSpacing);
        const clipTop = clipRect.top - staffPad;
        const clipBottom = clipRect.bottom + staffPad;
        const visibleParts = new Set<number>();

        for (const sl of systemLayout.staffLayouts) {
          if (sl.y + sl.height >= clipTop && sl.y <= clipBottom) {
            visibleParts.add(sl.partIndex);
          }
        }
        visiblePartSet = visibleParts;
        visibleStaffLayouts = systemLayout.staffLayouts.filter((sl) =>
          visibleParts.has(sl.partIndex),
        );
      }

      const crossStaffGroups = this.crossStaffBeamGroups(systemLayout);

      // Marks are drawn from staff-wide lists of notes that have lost which bar and part they
      // came from, and a pedal row or a cross-staff beam reaches into the other staves.
      for (const staffLayout of visibleStaffLayouts) {
        this.noteRenderer.indexStaff(staffLayout);
      }

      this.settleCrossStaffStems(systemLayout);

      for (const staffLayout of visibleStaffLayouts) {
        this.useStaffScale(staffLayout);
        const staffIdx = staffIndexMap.get(staffLayout) ?? 0;
        const part = score.parts[staffLayout.partIndex];
        const playableRange =
          this.config.showRangeWarnings && part?.instrument
            ? getInstrumentPlayableRange(part.instrument.sound || part.instrument.key)
            : undefined;
        this.noteRenderer.setInstrumentRange(playableRange);
        const stackEngine = new VerticalStackEngine(staffLayout.staffLineSpacing);
        staffEngines.set(staffIdx, stackEngine);
        this.noteRenderer.setStackEngine(stackEngine);

        // Draw staff lines
        this.staffRenderer.drawStaffLines(staffLayout);

        // Draw PreMeasure content (clef, key, time signature at start of line)
        this.staffRenderer.drawPreMeasure(staffLayout);

        if (isFirstSystemOfScore && this.config.showAmbitus) {
          this.drawStaffAmbitus(score, staffLayout);
        }

        // Draw Tempo Marking (only on first staff of first system of score)
        if (isFirstSystemOfScore && staffIdx === 0) {
          const hasMeasureTempo = score.measureMetadata[0]?.tempo;

          // A score whose file wrote no metronome mark opens with none (`hideScoreTempo`).
          if (!hasMeasureTempo && !this.config.hideScoreTempo) {
            // The score's own tempo, as opposed to a change written on a bar: selectable, so it
            // can be edited, though never deleted — playback always needs one.
            this.drawBarMark(
              'tempo',
              staffLayout,
              0,
              () => {
                const left = openingTempoX(staffLayout);
                const top = this.staffRenderer.drawTempoMarking(
                  staffLayout,
                  score.bpm,
                  score.tempoDuration,
                  (score.tempoDotCount || 0) > 0,
                  left,
                  score.tempoText,
                  score.tempoDotCount,
                );
                return this.tempoBox(left, top);
              },
              'score',
            );
          }
        }

        // Draw the notes (including mid-measure signature changes)
        const crossBarlineInfo = this.crossBarlineBeamGroups(staffLayout);
        const dynPlacement = this.dynamicPlacementFor(systemLayout, staffLayout);
        this.renderStaffNotes(
          score,
          staffLayout,
          staffIdx === 0,
          0,
          dynPlacement,
          crossStaffGroups,
          crossBarlineInfo.skipNotes,
        );
        this.drawCrossBarlineBeams(staffLayout, crossBarlineInfo.groups, dynPlacement);

        // Draw auxiliary ossia staves (Behind Bars pp. 556–559) over measures that carry them
        this.renderOssiaStaves(score, staffLayout);

        // Draw companion divisi staves (Behind Bars pp. 502–508) below measures that carry them
        this.renderDivisiStaves(score, staffLayout);
      }

      // 2. Draw ties, slurs and hairpins across all staves
      // This must happen AFTER all notes are rendered and registered so collisions are correctly detected
      // Every staff's curves and dynamics before any staff's hairpins, which have to clear
      // the dynamics of the other hand on a shared line — see `drawStaffConnections`.
      // A staff whose dynamics have come out of the gap and gone under the whole instrument
      // (Gould p. 105) has them placed among the *lowest* staff's marks: with that staff's
      // stack engine, once its slurs exist. Placed with its own, Chopin's right-hand `f` was set
      // on the left hand's slur running under the system (CHO-C16).
      const engineOf = (sl: StaffLayout) => staffEngines.get(staffIndexMap.get(sl) ?? -1);

      const lowestOfPart = (sl: StaffLayout) => {
        const ofPart = stavesByPart.get(sl.partIndex)!;
        return ofPart[ofPart.length - 1];
      };

      const movedUnder = (sl: StaffLayout, placement: DynamicPlacement) =>
        placement.mode === 'below' && lowestOfPart(sl) !== sl;

      for (const phase of ['marks', 'spans'] as const) {
        for (const staffLayout of visibleStaffLayouts) {
          this.useStaffScale(staffLayout);
          const placement = this.dynamicPlacementFor(systemLayout, staffLayout);
          const moved = movedUnder(staffLayout, placement);
          const engine = engineOf(staffLayout);
          if (engine) this.noteRenderer.setStackEngine(engine);
          // Its hairpins go on the line under the lowest staff, clear of what is there.
          this.noteRenderer.setDynamicsEngine(
            moved ? engineOf(lowestOfPart(staffLayout)) : undefined,
          );
          // Hairpins are placed on this staff's own dynamic line, so restore it — the note pass
          // above left the renderer holding whichever staff it finished on.
          this.noteRenderer.setDynamicPlacement(placement);
          const partStaves = stavesByPart.get(staffLayout.partIndex) ?? [];
          const siblings = partStaves.length > 1 ? partStaves.filter((s) => s !== staffLayout) : [];
          this.noteRenderer.setSiblingEngines(
            siblings.flatMap((s) => {
              const e = engineOf(s);
              return e ? [{ y: s.y, engine: e }] : [];
            }),
          );
          // A dynamic on the line between the hands waits for both hands' slurs: drawn with its
          // own staff's marks, the right hand's `ppp` was placed before the left hand's slur rose
          // into the gap under it, and the slur was drawn through the letters (Behind Bars
          // p. 113: dynamics step outside slurs).
          const between = placement.mode === 'between';
          this.noteRenderer.drawStaffConnections(staffLayout, phase, siblings, moved || between);

          if (phase === 'marks' && lowestOfPart(staffLayout) === staffLayout) {
            for (const above of siblings) {
              const abovePlacement = this.dynamicPlacementFor(systemLayout, above);
              if (!movedUnder(above, abovePlacement)) continue;
              this.useStaffScale(above);
              this.noteRenderer.setDynamicPlacement(abovePlacement);
              this.noteRenderer.drawStaffDynamics(above);
            }

            for (const sl of [...siblings, staffLayout]) {
              const slPlacement = this.dynamicPlacementFor(systemLayout, sl);
              if (slPlacement.mode !== 'between') continue;
              this.useStaffScale(sl);
              const own = engineOf(sl);
              if (own) this.noteRenderer.setStackEngine(own);
              this.noteRenderer.setDynamicsEngine(undefined);
              this.noteRenderer.setSiblingEngines(
                partStaves
                  .filter((s) => s !== sl)
                  .flatMap((s) => {
                    const e = engineOf(s);
                    return e ? [{ y: s.y, engine: e }] : [];
                  }),
              );
              this.noteRenderer.setDynamicPlacement(slPlacement);
              this.noteRenderer.drawStaffDynamics(sl);
            }
          }
        }
      }
      this.noteRenderer.setDynamicsEngine(undefined);
      this.noteRenderer.setSiblingEngines([]);

      // The pedalling, one row per instrument under its lowest staff — never between the
      // hands of a keyboard part (Gould p. 187). Drawn after every staff's own marks so the
      // row can sit outside all of them.
      for (const staffLayout of visibleStaffLayouts) {
        const siblings = stavesByPart.get(staffLayout.partIndex) ?? [];
        if (siblings[siblings.length - 1] !== staffLayout) continue;

        this.useStaffScale(staffLayout);
        const engine = engineOf(staffLayout);
        if (engine) this.noteRenderer.setStackEngine(engine);
        const aboveStaves = siblings.slice(0, -1);
        const aboveEngines = aboveStaves
          .map((s) => engineOf(s))
          .filter((e): e is VerticalStackEngine => e !== undefined);
        this.noteRenderer.drawPedalRow(staffLayout, aboveStaves, aboveEngines);
      }

      // 3. The marks that belong to a bar rather than a note — words, tempo, rehearsal marks,
      // and harp pedal diagrams — once everything they have to clear is registered.
      for (const staffLayout of visibleStaffLayouts) {
        this.useStaffScale(staffLayout);
        const index = staffIndexMap.get(staffLayout) ?? 0;
        this.drawStaffHarpPedals(staffLayout, staffEngines.get(index));
        this.drawAboveStaffSystemMarks(staffLayout, index === 0, staffEngines.get(index), 0);
      }

      // Draw cross-staff beams and cross-staff arpeggios after notes/stems are laid out on both staves.
      this.drawCrossStaffBeams(systemLayout);
      this.drawCrossStaffArpeggios(systemLayout);

      // Draw system bracket/brace if multiple staves
      if (systemLayout.staffLayouts.length > 1) {
        this.drawSystemBrace(score, systemLayout);
      }

      const firstStaffVisible =
        systemLayout.staffLayouts.length > 0 &&
        (visibleStaffLayouts === systemLayout.staffLayouts ||
          visibleStaffLayouts.includes(systemLayout.staffLayouts[0]));

      // Draw measure numbers if configured
      if (this.config.showMeasureNumbers && firstStaffVisible) {
        this.renderMeasureNumbers(systemLayout.staffLayouts[0], staffEngines.get(0));
      }

      // The volta bracket is the outermost sign of all, so it goes after everything that
      // stacks inside it has claimed its space — the bar numbers included, which is why this
      // follows them rather than the note-level marks.
      if (firstStaffVisible) {
        this.staffRenderer.drawSystemBarlineFermatas(
          systemLayout.staffLayouts[0],
          staffEngines.get(0),
        );
        this.staffRenderer.drawSystemPlayCounts(systemLayout.staffLayouts[0], staffEngines.get(0));
        this.staffRenderer.drawSystemVoltas(
          systemLayout.staffLayouts[0],
          spans,
          staffEngines.get(0),
        );
      }

      // Draw part names if configured. Whether a score names its staves is decided by how many
      // parts it has, as the layout decides the indent it leaves for them; a part the file
      // keeps unnamed is skipped when they are drawn. Counting only the named parts, *Ode to
      // Joy*'s violin (unnamed) and wood blocks came to one, and the wood blocks went unnamed
      // beside the indent reserved for them.
      const namedParts = new Set(systemLayout.staffLayouts.map((s) => s.partIndex)).size;
      const showNames =
        this.config.scoreType !== 'chordChart' &&
        partNamesVisible(namedParts, this.config) &&
        (isFirstSystemOfScore || namesOnLaterSystems(namedParts, this.config));

      if (showNames) {
        this.drawPartNames(score, systemLayout, isFirstSystemOfScore, visiblePartSet);
      }

      if (this.config.systemDivider && sysIdx < page.systemLayouts.length - 1) {
        const nextSys = page.systemLayouts[sysIdx + 1];
        const lastStaff = systemLayout.staffLayouts[systemLayout.staffLayouts.length - 1];
        const nextTopStaff = nextSys.staffLayouts[0];
        const ls = this.config.staffLineSpacing;
        const bottomEdgeY = lastStaff ? lastStaff.y + ls * 2 : systemLayout.y + systemLayout.height;
        const topEdgeY = nextTopStaff ? nextTopStaff.y - ls * 2 : nextSys.y;
        const midY = (bottomEdgeY + topEdgeY) / 2;
        const centerX = page.width / 2;
        const slashHalfH = ls * 0.9;
        const slashHalfW = ls * 0.55;
        const slashGap = ls * 0.55;

        this.ctx.save();
        this.ctx.strokeStyle = this.config.theme === 'dark' ? '#f8fafc' : '#000';
        this.ctx.lineWidth = Math.max(1.8, ls * 0.22);
        this.ctx.lineCap = 'round';
        [-slashGap / 2, slashGap / 2].forEach((offsetX) => {
          this.ctx.beginPath();
          this.ctx.moveTo(centerX + offsetX - slashHalfW, midY + slashHalfH);
          this.ctx.lineTo(centerX + offsetX + slashHalfW, midY - slashHalfH);
          this.ctx.stroke();
        });
        this.ctx.restore();
      }
    });

    this.drawPageNumber(layout, pageIndex);
    this.drawVoltiSubito(page);

    // Draw annotations if provided
    if (this.config.annotations && this.config.annotations.length > 0) {
      this.drawAnnotations(layout, pageIndex);
    }
  }

  /**
   * The page number, in the top outer corner from the second page on.
   *
   * Gould (*Behind Bars* p. 486): every page of a score is numbered except the first, which
   * carries the title instead, and a cover, which carries nothing. The number alternates to
   * the outer edge so that it falls under the reader's thumb on either side of an opening —
   * odd pages right, even pages left. Without it a score of any length is unusable on a
   * stand: the player has nothing to turn back to.
   */
  private drawPageNumber(layout: ScoreLayout, pageIndex: number): void {
    if (this.config.stripMode || this.config.pageless) return;

    const page = layout.pages[pageIndex];
    if (!page || page.isCoverPage) return;

    // The page carrying the title is not numbered: the title is what identifies it, and a
    // numeral beside it only competes. Every page after it is.
    if (page.titleY !== undefined) return;

    const printedNumber = pageIndex + 1;
    if (printedNumber < 2) return;

    const ls = this.staffLs;
    const style = this.config.titleStyle;
    const family = this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : style.fontFamily;

    this.ctx.save();
    this.ctx.fillStyle = this.fgColor;
    this.ctx.font = `${ls * 1.5}px ${family}`;
    this.ctx.textBaseline = 'alphabetic';

    // Clear of the bar number under it, which reaches 3.25 spaces above the first staff line —
    // two for its own level and its height on top — so the two do not meet in the corner of an
    // even-numbered page, where both sit on the left.
    const onRight = printedNumber % 2 === 1;
    const text = page.partHeaderName
      ? onRight
        ? `${page.partHeaderName} — ${printedNumber}`
        : `${printedNumber} — ${page.partHeaderName}`
      : String(printedNumber);
    const x = onRight ? page.width - this.config.marginRight : this.config.marginLeft;
    const width = this.ctx.measureText(text).width;
    const left = onRight ? x - width : x;
    const height = ls * 1.5;
    let baseline = Math.max(ls * 2.6, this.config.marginTop - ls * 4.3);

    // That assumed the first staff starts at the top margin. A file that sets its own
    // top-system distance puts it higher, and page 2 of *Teče voda teče* printed its "2" on the
    // bar number "29". Whatever was drawn there, the page number goes above it — or, where the
    // page has no room above, beside it.
    for (const box of this.measureNumberBoxes) {
      const overlapsX = box.left < left + width + ls * 0.5 && box.right > left - ls * 0.5;
      const overlapsY = box.top < baseline + ls * 0.4 && box.bottom > baseline - height;
      if (overlapsX && overlapsY) baseline = Math.min(baseline, box.top - ls * 0.6);
    }

    let drawX = x;

    if (baseline - height < ls * 0.5) {
      baseline = Math.max(ls * 2.6, this.config.marginTop - ls * 4.3);
      const clash = this.measureNumberBoxes.find(
        (box) =>
          box.left < left + width &&
          box.right > left &&
          box.top < baseline &&
          box.bottom > baseline - height,
      );
      if (clash && !onRight) drawX = clash.right + ls;
    }

    this.ctx.textAlign = onRight ? 'right' : 'left';
    this.ctx.fillText(text, drawX, baseline);
    this.ctx.restore();
  }

  /**
   * Draw "V.S." (Volti Subito) below the bottom-right of the last system when a page ends
   * without a safe rest for turning the page (*Behind Bars* p. 485).
   */
  private drawVoltiSubito(page: PageLayout): void {
    if (!page.voltiSubito || page.systemLayouts.length === 0) return;
    const lastSystem = page.systemLayouts[page.systemLayouts.length - 1];
    const lastStaff = lastSystem.staffLayouts[lastSystem.staffLayouts.length - 1];
    if (!lastStaff) return;
    const lastML = lastStaff.measureLayouts[lastStaff.measureLayouts.length - 1];
    const rightX = lastML ? lastML.x + lastML.width : lastStaff.x + lastStaff.width;
    const ls = this.config.staffLineSpacing;
    const bottomY = Math.min(
      page.height - ls * 1.2,
      Math.max(lastSystem.y + lastSystem.height + ls * 1.6, lastStaff.y + 4.2 * ls),
    );
    const family =
      this.config.musicFont === 'Jazz'
        ? '"Patrick Hand", cursive'
        : this.config.titleStyle.fontFamily;
    this.ctx.save();
    this.ctx.fillStyle = this.fgColor;
    this.ctx.font = `bold italic ${Math.max(11, Math.round(ls * 1.35))}px ${family}`;
    this.ctx.textAlign = 'right';
    this.ctx.textBaseline = 'alphabetic';
    this.ctx.fillText('V.S.', rightX, bottomY);
    this.ctx.restore();
  }

  /**
  /**
   * Draw annotation markers — speech-bubble style, above each annotated measure.
   */
  private drawAnnotations(layout: ScoreLayout, pageIndex: number): void {
    const page = layout.pages[pageIndex];
    if (!page) return;

    const allAnnotations: ScoreAnnotation[] = this.config.annotations || [];
    const ls = this.config.staffLineSpacing;

    // Only show the first annotation per measure to avoid overlapping
    const firstAnnotationsMap = new Map<string, ScoreAnnotation>();

    for (const ann of allAnnotations) {
      // General comments carry no measure, so there is no bar to draw a marker on.
      if (!ann.measure_uuid) continue;

      // Prefer root comments (no parent_id), or just the first one seen
      if (
        !firstAnnotationsMap.has(ann.measure_uuid) ||
        (!ann.parent_id && firstAnnotationsMap.get(ann.measure_uuid)?.parent_id)
      ) {
        firstAnnotationsMap.set(ann.measure_uuid, ann);
      }
    }

    const annotationsToRender = Array.from(firstAnnotationsMap.values());

    this.ctx.save();

    for (const ann of annotationsToRender) {
      // Find measure layout for this annotation by stable UUID
      let measureX = 0;
      let measureWidth = 0;
      let systemY = 0;
      let found = false;

      for (const system of page.systemLayouts) {
        const firstStaff = system.staffLayouts[0];
        if (!firstStaff) continue;

        const ml = firstStaff.measureLayouts.find((m) => m.measureUuid === ann.measure_uuid);

        if (ml) {
          measureX = ml.x;
          measureWidth = ml.width;
          systemY = system.y;
          found = true;
          break;
        }
      }

      if (!found) continue;

      const fontSize = ls * 1.2;
      this.ctx.font = `${fontSize}px sans-serif`;

      const paddingX = ls * 0.8;
      const paddingY = ls * 0.4;
      const textWidth = this.ctx.measureText(ann.comment).width;

      const rectW = textWidth + paddingX * 2;
      const rectH = fontSize + paddingY * 2;

      const cx = measureX + measureWidth / 2;
      // Position it closer to the top of the system, but ensure it doesn't clip off the top of the canvas
      const rectY = Math.max(rectH / 2 + 5, systemY - 5 * ls);

      const bx = cx - rectW / 2;
      const by = rectY - rectH / 2;

      // -- Draw highlight background --
      this.ctx.fillStyle = '#fde047'; // yellow-300 (highlight color)
      this.ctx.fillRect(bx, by, rectW, rectH);

      // -- Draw comment text --
      this.ctx.fillStyle = '#000'; // black text
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(ann.comment, cx, by + rectH / 2);
    }
    this.ctx.restore();
  }

  /**
   * Draw part names for a system
   */
  private drawPartNames(
    score: Score,
    systemLayout: StaffSystemLayout,
    isFirstSystem: boolean,
    visibleParts?: Set<number>,
  ): void {
    this.ctx.save();
    // Scales with the staff. A fixed pixel size made instrument names shrink into the
    // notation at large staff sizes and swamp it at small ones — and `ScoreLayout` measures
    // these same names to size the first-system indent, so the indent was only right at one
    // zoom level.
    this.ctx.font = getFontString(partNameStyle(this.config), this.config.musicFont);
    this.ctx.fillStyle = this.fgColor;
    this.ctx.textAlign = 'right';
    this.ctx.textBaseline = 'middle';

    const ls = this.config.staffLineSpacing;
    const firstAny = systemLayout.staffLayouts[0];
    const x = firstAny.x - firstAny.preMeasureLayout.width - 5.5 * ls;

    const partGroups = this.getPartGroups(systemLayout.staffLayouts);

    for (let pIdx = 0; pIdx < score.parts.length; pIdx++) {
      if (visibleParts && !visibleParts.has(pIdx)) continue;
      const partStaffLayouts = partGroups.get(pIdx);
      if (!partStaffLayouts || partStaffLayouts.length === 0) continue;

      const part = score.parts[pIdx];
      // `print-object="no"` on `<part-name>`: this one stays off the page even where its
      // neighbours are labelled.
      if (part?.nameVisible === false) continue;

      const firstStaff = partStaffLayouts[0];
      const lastStaff = partStaffLayouts[partStaffLayouts.length - 1];
      // Center vertically between the first and last staff's middle lines
      const centerY = (firstStaff.y + lastStaff.y) / 2;

      const name = isFirstSystem ? part.name : part.abbreviation || part.name.substring(0, 3);

      if (name && name.trim()) {
        this.ctx.fillText(name, x, centerY);
      }
    }
    this.ctx.restore();
  }

  /**
   * Render measure numbers for a system
   */
  private renderMeasureNumbers(staffLayout: StaffLayout, engine?: VerticalStackEngine): void {
    this.ctx.save();
    const isDark = this.config.theme === 'dark';
    this.ctx.fillStyle = isDark ? '#94a3b8' : '#666';
    this.ctx.font = getFontString(measureNumberStyle(this.config), this.config.musicFont);
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'bottom';

    const ls = this.staffLs;

    for (let i = 0; i < staffLayout.measureLayouts.length; i++) {
      const measure = staffLayout.measureLayouts[i];
      const num = measure.measureNumber;
      let shouldDraw = false;

      if (this.config.measureNumberMode === 'system') {
        if (i === 0 && num !== 1) shouldDraw = true;
      } else if (this.config.measureNumberMode === 'interval') {
        if (num !== 1 && num % (this.config.measureNumberInterval || 5) === 0) shouldDraw = true;
      } else if (this.config.measureNumberMode === 'measure') {
        if (num !== 1) shouldDraw = true;
      }

      if (shouldDraw) {
        const text = num.toString();
        // A bar number marks where the bar *begins*. For the first bar of a system that is the
        // left edge of the system, not the first note: measuring from `measure.x`, which
        // starts after the clef and key, printed the number tucked against the key signature
        // in the middle of the staff's opening, where it reads as part of the music.
        const isSystemOpening = i === 0;
        const x = isSystemOpening
          ? staffLayout.x - staffLayout.preMeasureLayout.width
          : measure.x - 0.16 * ls;

        this.ctx.textAlign = isSystemOpening ? 'left' : 'center';
        const y = this.measureNumberY(staffLayout, measure, engine, x);
        this.ctx.fillText(text, x, y);

        // A bar number stands between the staff and the repeat-ending bracket, so the bracket
        // has to know it is there. Without this the two were drawn one on top of the other at
        // the head of any system a volta carried over.
        const width = this.ctx.measureText(text).width;
        const left = isSystemOpening ? x : x - width / 2;
        const height = measureNumberStyle(this.config).fontSize;
        engine?.registerOccupancy(left, left + width, y - height, y, 'measureNumber');
        this.measureNumberBoxes.push({ left, right: left + width, top: y - height, bottom: y });
      }
    }
    this.ctx.restore();
  }

  /**
   * Where a bar number sits: outside everything already standing over the start of its bar.
   *
   * Read from the staff's own stack engine rather than re-estimated from the model, so a bar
   * that begins under a rehearsal letter or an instruction gets a number above them rather
   * than through them.
   */
  private measureNumberY(
    staffLayout: StaffLayout,
    measure: StaffLayout['measureLayouts'][0],
    engine?: VerticalStackEngine,
    atX?: number,
  ): number {
    const ls = this.staffLs;
    const ideal = staffLayout.y - ls * 4;
    if (!engine) return ideal;

    // Bar numbers sit at the left edge of the bar, so only that column matters.
    const column = atX ?? measure.x;

    return engine.getTopmostY(
      column - ls,
      column + ls * 2,
      ideal,
      ls * 1.2,
      'above',
      'measureNumber',
      ls * 0.4,
    );
  }

  /**
   * Render Cover Page with full layout
  /**
   * Helper to word-wrap a string into lines that fit within maxWidth
   */
  private wrapText(text: string, maxWidth: number): string[] {
    const paragraphs = text.split('\n');
    const lines: string[] = [];

    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      const words = trimmed.split(/\s+/);
      if (words.length === 0) continue;

      let currentLine = words[0];

      for (let i = 1; i < words.length; i++) {
        const word = words[i];
        const testLine = `${currentLine} ${word}`;

        if (this.ctx.measureText(testLine).width <= maxWidth) {
          currentLine = testLine;
        } else {
          lines.push(currentLine);
          currentLine = word;
        }
      }
      lines.push(currentLine);
    }

    return lines.length > 0 ? lines : [text];
  }

  /**
   * Render Cover Page with full layout and dynamic vertical flow
   */
  private drawCoverPage(score: Score, page: PageLayout): void {
    this.ctx.save();

    // Background
    this.ctx.fillStyle = this.bgColor;
    this.ctx.fillRect(0, 0, page.width, page.height);

    const fg = this.fgColor;
    this.ctx.fillStyle = fg;
    this.ctx.strokeStyle = fg;

    // Outer decorative border
    const inset = Math.max(30, this.config.marginLeft * 0.6);
    this.ctx.lineWidth = 1.5;
    this.ctx.strokeRect(inset, inset, page.width - inset * 2, page.height - inset * 2);

    // Inner thin border
    const innerInset = inset + 6;
    this.ctx.lineWidth = 0.5;
    this.ctx.strokeRect(
      innerInset,
      innerInset,
      page.width - innerInset * 2,
      page.height - innerInset * 2,
    );

    // Available width inside borders with comfortable padding
    const maxContentWidth = Math.max(200, page.width - (innerInset + 24) * 2);

    this.ctx.textAlign = 'center';

    // Title measurement and progressive sizing
    let titleSize = Math.max(28, Math.round(page.width * 0.045));
    const titleFont =
      this.config.musicFont === 'Jazz'
        ? '"Patrick Hand", cursive'
        : this.config.titleStyle.fontFamily;
    this.ctx.font = `bold ${titleSize}px ${titleFont}`;

    let titleLines = this.wrapText(score.title || 'Untitled Score', maxContentWidth);

    // If title wraps to more than 3 lines, scale down slightly for elegance
    if (titleLines.length > 3) {
      titleSize = Math.max(22, Math.round(titleSize * 0.85));
      this.ctx.font = `bold ${titleSize}px ${titleFont}`;
      titleLines = this.wrapText(score.title || 'Untitled Score', maxContentWidth);
    }

    // Subtitle measurement
    const subtitleSize = Math.max(16, Math.round(page.width * 0.024));
    const subtitleFont =
      this.config.musicFont === 'Jazz'
        ? '"Patrick Hand", cursive'
        : this.config.subtitleStyle.fontFamily;
    this.ctx.font = `italic ${subtitleSize}px ${subtitleFont}`;

    const subtitleLines =
      score.subtitle && score.subtitle.trim() ? this.wrapText(score.subtitle, maxContentWidth) : [];

    // Dynamic vertical flow
    const baseStartRatio = titleLines.length > 2 ? 0.24 : 0.28;
    let currentY = page.height * baseStartRatio;

    // Dedication (above title)
    if (score.dedication && score.dedication.trim()) {
      const dedicationStyle = this.config.dedicationStyle || this.config.subtitleStyle;
      const dedicationFont =
        this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : dedicationStyle.fontFamily;
      const dedicationSize = Math.max(15, Math.round(page.width * 0.02));
      this.ctx.font = `italic ${dedicationSize}px ${dedicationFont}`;
      // Clear the title's ascenders and the dedication's own descenders so the two never touch.
      const dedicationY = currentY - titleSize * 0.75 - dedicationSize * 0.5;
      this.ctx.fillText(score.dedication, page.width / 2, dedicationY);
    }

    // Title lines
    this.ctx.font = `bold ${titleSize}px ${titleFont}`;
    const titleLineHeight = titleSize * 1.25;

    for (const line of titleLines) {
      this.ctx.fillText(line, page.width / 2, currentY);
      currentY += titleLineHeight;
    }

    // Subtitle lines
    if (subtitleLines.length > 0) {
      currentY += subtitleSize * 0.6;
      this.ctx.font = `italic ${subtitleSize}px ${subtitleFont}`;
      const subLineHeight = subtitleSize * 1.3;

      for (const line of subtitleLines) {
        this.ctx.fillText(line, page.width / 2, currentY);
        currentY += subLineHeight;
      }
    }

    // Horizontal divider accent
    currentY += Math.max(24, page.height * 0.035);
    const dividerY = currentY;
    const dividerHalfWidth = Math.min(100, page.width * 0.12);
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.moveTo(page.width / 2 - dividerHalfWidth, dividerY);
    this.ctx.lineTo(page.width / 2 + dividerHalfWidth, dividerY);
    this.ctx.stroke();

    currentY += Math.max(28, page.height * 0.04);

    // Composer
    if (score.composer && score.composer.trim()) {
      const composerSize = Math.max(18, Math.round(page.width * 0.024));
      const composerFont =
        this.config.musicFont === 'Jazz'
          ? '"Patrick Hand", cursive'
          : this.config.composerStyle.fontFamily;
      this.ctx.font = `normal ${composerSize}px ${composerFont}`;
      this.ctx.fillText(score.composer, page.width / 2, currentY);
      currentY += composerSize * 1.8;
    }

    // Arranger
    if (score.arranger && score.arranger.trim()) {
      const arrangerStyle = this.config.arrangerStyle || this.config.composerStyle;
      const arrangerFont =
        this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : arrangerStyle.fontFamily;
      const arrangerSize = Math.max(16, Math.round(page.width * 0.02));
      this.ctx.font = `italic ${arrangerSize}px ${arrangerFont}`;
      const arrangedByLabel = this.config.coverPageArrangedBy ?? 'Arr.';
      const arrangerText = score.arranger.toLowerCase().startsWith('arr')
        ? score.arranger
        : `${arrangedByLabel} ${score.arranger}`;
      this.ctx.fillText(arrangerText, page.width / 2, currentY);
      currentY += arrangerSize * 1.8;
    }

    // Lyricist
    if (score.lyricist && score.lyricist.trim()) {
      const lyricistSize = Math.max(15, Math.round(page.width * 0.018));
      const lyricsFont =
        this.config.musicFont === 'Jazz'
          ? '"Patrick Hand", cursive'
          : this.config.lyricsStyle.fontFamily;
      this.ctx.font = `italic ${lyricistSize}px ${lyricsFont}`;
      const wordsByLabel = this.config.coverPageWordsBy ?? 'Words by';
      const lyricistText =
        score.lyricist.toLowerCase().startsWith('word') ||
        score.lyricist.toLowerCase().startsWith('text') ||
        score.lyricist.toLowerCase().startsWith('lletra') ||
        score.lyricist.toLowerCase().startsWith('letra') ||
        score.lyricist.toLowerCase().startsWith('paroles') ||
        score.lyricist.toLowerCase().startsWith('arr')
          ? score.lyricist
          : `${wordsByLabel} ${score.lyricist}`;
      this.ctx.fillText(lyricistText, page.width / 2, currentY);
      currentY += lyricistSize * 1.8;
    }

    // Date
    if (score.date && score.date.trim()) {
      const dateSize = Math.max(14, Math.round(page.width * 0.017));
      const dateFont =
        this.config.musicFont === 'Jazz'
          ? '"Patrick Hand", cursive'
          : this.config.composerStyle.fontFamily;
      this.ctx.font = `normal ${dateSize}px ${dateFont}`;
      this.ctx.fillText(score.date, page.width / 2, currentY);
    }

    // Copyright (anchored near bottom)
    const copyrightY = page.copyrightY || page.height - inset - 20;

    if (score.copyright && score.copyright.trim()) {
      const copyFont =
        this.config.musicFont === 'Jazz'
          ? '"Patrick Hand", cursive'
          : this.config.titleStyle.fontFamily;
      this.ctx.font = `italic 12px ${copyFont}`;
      this.ctx.fillText(score.copyright, page.width / 2, copyrightY);
    }

    this.ctx.restore();
  }

  /**
   * Render a clean white placeholder page for a hidden movement, showing only the movement's name.
   */
  private drawHiddenMovementPage(page: PageLayout): void {
    this.ctx.save();

    // Pure white / background page
    this.ctx.fillStyle = this.bgColor;
    this.ctx.fillRect(0, 0, page.width, page.height);

    const mvt = page.hiddenMovement;
    const fg = this.fgColor;
    this.ctx.fillStyle = fg;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';

    const fontSerif =
      this.config.musicFont === 'Jazz'
        ? '"Patrick Hand", cursive'
        : '"Crimson Text", "Cinzel", "Times New Roman", Georgia, serif';

    const centerX = page.width / 2;
    const centerY = page.height * 0.46;

    if (mvt?.number && mvt?.title) {
      // Roman numeral
      const numSize = Math.max(22, Math.round(page.width * 0.036));
      this.ctx.font = `600 ${numSize}px ${fontSerif}`;
      this.ctx.fillText(mvt.number, centerX, centerY - page.height * 0.025);

      // Movement title / tempo
      const titleSize = Math.max(18, Math.round(page.width * 0.026));
      this.ctx.font = `italic 400 ${titleSize}px ${fontSerif}`;
      this.ctx.fillText(mvt.title, centerX, centerY + page.height * 0.025);
    } else {
      const name = mvt?.displayName || (mvt?.number ? `Movement ${mvt.number}` : 'Movement');
      const nameSize = Math.max(20, Math.round(page.width * 0.032));
      this.ctx.font = `600 ${nameSize}px ${fontSerif}`;
      this.ctx.fillText(name, centerX, centerY);
    }

    this.ctx.restore();
  }

  /**
   * Draw title and composer
   */
  /**
   * The drum key: a short percussion staff under the title, each drum the chart uses written on
   * its line with its head — and the open hi-hat with its `o` — and its name beneath, centred on
   * the page the way a published drum chart opens.
   */
  private drawDrumKey(key: DrumKeyLayout, pageWidth: number): void {
    const ctx = this.ctx;
    const ls = this.config.staffLineSpacing;
    const color = this.fgColor;
    const style = partNameStyle(this.config);
    const fontSize = style.fontSize * 0.85;

    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.font = `italic ${fontSize}px ${style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    // Each drum gets its name's width, and never less than a few spaces, so neighbouring heads
    // and names stand clear of each other.
    const pad = ls * 1.4;
    const widths = key.entries.map((e) => Math.max(ctx.measureText(e.name).width, ls * 2.5) + pad);
    const clefWidth = ls * 3;
    const total = clefWidth + widths.reduce((a, b) => a + b, 0);
    const left = Math.max(this.config.marginLeft ?? 0, (pageWidth - total) / 2);
    const middleY = key.y + (DRUM_KEY_SPACES.above + DRUM_KEY_SPACES.staff / 2) * ls;

    ctx.lineWidth = this.config.staffLineWidth;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(left, middleY + i * ls);
      ctx.lineTo(left + total, middleY + i * ls);
      ctx.stroke();
    }
    // Close the little staff at both ends, so it reads as a key rather than a bar of music.
    for (const edge of [left, left + total]) {
      ctx.beginPath();
      ctx.moveTo(edge, middleY - 2 * ls);
      ctx.lineTo(edge, middleY + 2 * ls);
      ctx.stroke();
    }

    drawPercussionClef(ctx, left + ls * 0.6, middleY, ls, 1, color);

    const nameY = middleY + (DRUM_KEY_SPACES.staff / 2 + DRUM_KEY_SPACES.below * 0.55) * ls;
    let x = left + clefWidth;

    key.entries.forEach((entry, i) => {
      const cx = x + (widths[i] - pad) / 2 + pad / 2;
      const position = new Pitch(entry.piece.staffPosition).getStaffPosition(Clef.Percussion);
      const y = middleY - (position * ls) / 2;

      // Ledger lines for the crash above and the hi-hat pedal below.
      const ledger = ls * 0.8;

      for (let p = 6; p <= position; p += 2) {
        ctx.beginPath();
        ctx.moveTo(cx - ledger, middleY - (p * ls) / 2);
        ctx.lineTo(cx + ledger, middleY - (p * ls) / 2);
        ctx.stroke();
      }
      for (let p = -6; p >= position; p -= 2) {
        ctx.beginPath();
        ctx.moveTo(cx - ledger, middleY - (p * ls) / 2);
        ctx.lineTo(cx + ledger, middleY - (p * ls) / 2);
        ctx.stroke();
      }

      drawNotehead(
        ctx,
        cx,
        y,
        Duration.Quarter,
        ls,
        color,
        entry.piece.notehead ?? NoteheadShape.Normal,
      );

      if (entry.piece.articulation === Articulation.Open) {
        ctx.beginPath();
        ctx.lineWidth = Math.max(1, ls * 0.12);
        ctx.arc(cx, Math.min(y, middleY - 2 * ls) - ls * 1.2, ls * 0.35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = this.config.staffLineWidth;
      }

      ctx.fillText(entry.name, cx, nameY);
      x += widths[i];
    });

    ctx.restore();
  }

  private drawTitle(score: Score, page: PageLayout): void {
    if (page.titleY === undefined || page.composerY === undefined) return;
    this.ctx.save();

    this.ctx.fillStyle = this.fgColor;

    const titleStyle = this.config.titleStyle;
    const titleFontFamily =
      this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : titleStyle.fontFamily;

    const hasDedication = Boolean(score.dedication && score.dedication.trim());
    const dedicationStyle = this.config.dedicationStyle || this.config.subtitleStyle;
    const dedicationY =
      page.dedicationY ?? page.titleY - titleStyle.fontSize * 0.75 - dedicationStyle.fontSize * 0.4;
    const headingTopY = hasDedication
      ? dedicationY - dedicationStyle.fontSize * 0.85
      : page.titleY - titleStyle.fontSize * 0.85;

    if (page.partHeaderName) {
      const ls = this.config.staffLineSpacing;
      const partHeaderSize = Math.max(12, Math.round(ls * 1.45));
      this.ctx.font = `bold ${partHeaderSize}px ${titleFontFamily}`;
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'middle';
      const padX = ls * 0.7;
      const padY = ls * 0.35;
      const textWidth = this.ctx.measureText(page.partHeaderName).width;
      const boxW = textWidth + padX * 2;
      const boxH = partHeaderSize + padY * 2;
      const boxX = this.config.marginLeft;
      const boxY = Math.max(ls * 1.2, headingTopY - ls * 1.0 - boxH);
      this.ctx.strokeStyle = this.fgColor;
      this.ctx.lineWidth = Math.max(1, ls * 0.12);
      this.ctx.strokeRect(boxX, boxY, boxW, boxH);
      this.ctx.fillText(page.partHeaderName, boxX + padX, boxY + boxH / 2 + 0.5);
      this.ctx.textBaseline = 'alphabetic';
    }

    this.ctx.font = `${titleStyle.fontWeight} ${titleStyle.fontStyle} ${titleStyle.fontSize}px ${titleFontFamily}`;
    this.ctx.textAlign = 'center';
    // Guarded like every other line of the title block. Canvas turns a missing string into
    // the word "undefined" and prints it, which is what an untitled score used to carry
    // across the head of its first page.
    if (score.title) this.ctx.fillText(score.title, page.width / 2, page.titleY);

    if (hasDedication) {
      const dedicationFontFamily =
        this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : dedicationStyle.fontFamily;
      this.ctx.font = `${dedicationStyle.fontWeight} ${dedicationStyle.fontStyle} ${dedicationStyle.fontSize}px ${dedicationFontFamily}`;
      this.ctx.textAlign = 'center';
      // Clear the title's ascenders and the dedication's own descenders so the two never touch.
      this.ctx.fillText(score.dedication!, page.width / 2, dedicationY);
    }

    if (page.subtitleY !== undefined && score.subtitle) {
      const subtitleStyle = this.config.subtitleStyle;
      const subtitleFontFamily =
        this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : subtitleStyle.fontFamily;
      this.ctx.font = `${subtitleStyle.fontWeight} ${subtitleStyle.fontStyle} ${subtitleStyle.fontSize}px ${subtitleFontFamily}`;
      this.ctx.textAlign = 'center';
      this.ctx.fillText(score.subtitle, page.width / 2, page.subtitleY);
    }

    const composerStyle = this.config.composerStyle;
    const composerFontFamily =
      this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : composerStyle.fontFamily;

    if (page.dateY !== undefined && score.date && score.date.trim()) {
      this.ctx.font = `normal normal ${composerStyle.fontSize}px ${composerFontFamily}`;
      this.ctx.textAlign = 'center';
      this.ctx.fillText(score.date, page.width / 2, page.dateY);
    }

    this.ctx.font = `${composerStyle.fontWeight} ${composerStyle.fontStyle} ${composerStyle.fontSize}px ${composerFontFamily}`;
    this.ctx.textAlign = 'right';
    const rightX = page.width - this.config.marginRight;
    if (score.composer) this.ctx.fillText(score.composer, rightX, page.composerY);

    if (score.arranger && score.arranger.trim()) {
      const arrangerStyle = this.config.arrangerStyle || composerStyle;
      const arrangerFontFamily =
        this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : arrangerStyle.fontFamily;
      this.ctx.font = `${arrangerStyle.fontWeight} ${arrangerStyle.fontStyle} ${arrangerStyle.fontSize}px ${arrangerFontFamily}`;
      const arrangerText = score.arranger.toLowerCase().startsWith('arr')
        ? score.arranger
        : `Arr. ${score.arranger}`;
      this.ctx.fillText(arrangerText, rightX, page.composerY + composerStyle.fontSize * 1.1);
    }

    if (page.lyricistY !== undefined && score.lyricist) {
      const lyricsFontFamily =
        this.config.musicFont === 'Jazz'
          ? '"Patrick Hand", cursive'
          : this.config.lyricsStyle.fontFamily;
      this.ctx.font = `italic ${composerStyle.fontSize}px ${lyricsFontFamily}`;
      this.ctx.textAlign = 'left';
      this.ctx.fillText(score.lyricist, this.config.marginLeft, page.lyricistY);
    }

    if (page.copyrightY !== undefined && score.copyright) {
      this.ctx.textAlign = 'center';
      this.ctx.font = `italic 12px ${this.config.titleStyle.fontFamily}`;
      this.ctx.fillText(score.copyright, page.width / 2, page.copyrightY);
    }
    this.ctx.restore();
  }

  /**
   * Draw movement header (Roman numeral and optional title/character)
   */
  private drawMovementHeader(
    header: { number: string; title?: string },
    centerX: number,
    y: number,
  ): void {
    this.ctx.save();
    this.ctx.fillStyle = this.fgColor;

    const titleStyle = this.config.titleStyle;
    const titleFontFamily =
      this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : titleStyle.fontFamily;
    const ls = this.config.staffLineSpacing;
    const titleFontSize = titleStyle.fontSize || Math.round(ls * 2.0);

    // Font sizes proportional to the score title size:
    // Movement number (e.g. "I"): ~62% of score title size
    // Movement name (e.g. "Larghetto"): ~52% of score title size
    const romanSize = Math.max(12, Math.round(titleFontSize * 0.62));

    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'alphabetic';
    if (header.number) {
      this.ctx.font = `bold ${romanSize}px ${titleFontFamily}`;
      this.ctx.fillText(header.number, centerX, y);
    }

    if (
      header.title &&
      header.title.trim() &&
      (!header.number || header.title.trim().toUpperCase() !== header.number.toUpperCase())
    ) {
      const subtitleStyle = this.config.subtitleStyle;
      const subtitleFontFamily =
        this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : subtitleStyle.fontFamily;
      const subSize = Math.max(11, Math.round(titleFontSize * 0.52));
      this.ctx.font = `italic ${subSize}px ${subtitleFontFamily}`;

      // Ample padding between the movement numeral baseline and movement name baseline:
      // Accounts for the movement name font size plus generous breathing space
      const titleOffset = header.number
        ? Math.max(Math.round(ls * 2.8), Math.round(romanSize * 1.0 + subSize * 1.2))
        : 0;
      this.ctx.fillText(header.title.trim(), centerX, y + titleOffset);
    }

    this.ctx.restore();
  }

  /**
   * Render notes for a staff (including mid-measure signature changes)
   */
  /**
   * Where a staff's dynamics belong.
   *
   * Three conventions, not one. A grand staff shares its dynamics *between* the two staves,
   * so both hands read the same mark and neither has it buried under the other's notes. A
   * vocal staff puts them *above*, because the space below belongs to the lyrics. Everything
   * else keeps them below the staff.
   *
   * The between-staves case returns one shared Y for both staves of the pair, so a dynamic
   * attached to either hand lands on the same line rather than being drawn twice at different
   * heights.
   */
  /**
   * Whether the two staves of one instrument are marked with different dynamics at the same
   * moment. Two marks a staff space apart in x are the same moment; the hands share the
   * system's onset-to-x map, so a difference beyond that is a different beat.
   */
  private handsDisagreeOnDynamics(upper: StaffLayout, lower: StaffLayout): boolean {
    const ls = this.staffLs;

    const marks = (sl: StaffLayout) =>
      sl.measureLayouts.flatMap((ml) =>
        ml.noteLayouts.flatMap((nl) => {
          const dynamic = nl.noteSet.notes[0]?.dynamic;
          return dynamic ? [{ x: nl.x, dynamic }] : [];
        }),
      );

    const above = marks(upper);
    const below = marks(lower);

    if (
      above.some((a) => below.some((b) => Math.abs(a.x - b.x) <= ls && a.dynamic !== b.dynamic))
    ) {
      return true;
    }

    // A crescendo in one hand while the other has a diminuendo: on one line the two wedges are
    // drawn through each other, an X across the gap (Chopin's Ballade, bar 6 — CHO-C10).
    const wedges = (sl: StaffLayout) => {
      const sorted = sl.measureLayouts.flatMap((ml) => ml.noteLayouts).sort((a, b) => a.x - b.x);

      return sorted.flatMap((nl, i) => {
        const hp = nl.noteSet.hairpin;
        if (!hp || (hp.placement !== 'start' && hp.placement !== 'startStop')) return [];
        const end = sorted.slice(i + 1).find((o) => o.x > nl.x + 0.5 && o.noteSet.hairpin);

        return [{ x1: nl.x, x2: end?.x ?? sl.x + sl.width, type: hp.type }];
      });
    };

    const upperWedges = wedges(upper);
    const lowerWedges = wedges(lower);

    return upperWedges.some((a) =>
      lowerWedges.some(
        (b) => a.type !== b.type && Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > ls,
      ),
    );
  }

  private dynamicPlacementFor(
    systemLayout: StaffSystemLayout,
    staffLayout: StaffLayout,
  ): DynamicPlacement {
    const ls = this.staffLs;
    const siblings = systemLayout.staffLayouts.filter((s) => s.partIndex === staffLayout.partIndex);

    // A keyboard whose right hand carries words keeps its dynamics out of the gap the words
    // take (EYE-L6): it falls through to the single staff's rule, over a staff with words and
    // under one without — the layout reserves the same (`keyboardsWithWords`).
    const wordsInUpper =
      siblings.length === 2 &&
      siblings[0].measureLayouts.some((ml) =>
        ml.noteLayouts.some((nl) => nl.noteSet.allLyrics.some((l) => l?.text?.trim())),
      );

    if (siblings.length === 2 && !wordsInUpper) {
      const [upper, lower] = siblings;
      // Midway between the upper staff's bottom line and the lower staff's top line.
      const gapTop = upper.y + 2 * ls;
      const gapBottom = lower.y - 2 * ls;
      const centre = (gapTop + gapBottom) / 2;

      // The midpoint only while the gap is empty. It rarely is: stem-down beams hang into it
      // from the staff above and stems rise into it from the one below, and geometry alone
      // knows nothing of either — which is how Op. 27's hairpins came to be drawn straight
      // through the accompaniment's beams. Each staff's own dynamic level says how far its
      // ink reaches into the gap, so the line is centred within what is left.
      const clearOfUpper = this.noteRenderer.staffDynamicBaseline(
        upper,
        'below',
        upper.lyricsYOffset,
        true,
      );
      const clearOfLower = this.noteRenderer.staffDynamicBaseline(
        lower,
        'above',
        lower.lyricsYOffset,
        true,
      );

      // Where the two hands reach past each other there is no clear band at all; splitting
      // the difference keeps the line equally far from both rather than favouring one.
      let y =
        clearOfUpper <= clearOfLower
          ? Math.min(Math.max(centre, clearOfUpper), clearOfLower)
          : (clearOfUpper + clearOfLower) / 2;

      // A beam spanning the two staves is set in this same gap, and it is drawn from the note
      // layouts of both staves, so neither baseline above has seen it. Where one runs through
      // this system the line drops under it — on Op. 27 that is the hairpins, which were being
      // written straight across the beam of the cross-staff arpeggio.
      const occupied = this.crossStaffOccupiedBand(systemLayout, staffLayout.partIndex);

      if (occupied && y > occupied.top && y < occupied.bottom) {
        const room = gapBottom - occupied.bottom;

        /*
         * A gap with nothing left in it.
         *
         * Where the cross-staff writing reaches all the way down to the lower staff there is
         * no band between the hands to put a line in, and sliding it under the beam only put
         * it through the stems hanging off that beam. A printed score does not squeeze it in:
         * the dynamics come out of the gap and go under the whole instrument (Gould p. 105).
         */
        if (room < ls * CROSS_STAFF_DYNAMIC_ROOM_SPACES) {
          return {
            mode: 'below',
            y: this.noteRenderer.staffDynamicBaseline(lower, 'below', lower.lyricsYOffset),
          };
        }

        y = Math.min(occupied.bottom + ls * 0.9, gapBottom - ls * 0.6);
      }

      /*
       * One line says one thing. Where the hands are given *different* dynamics at the same
       * moment — `mf` in the right against `mp` in the left, as Haydn's minuet is marked —
       * they cannot share it, and printing both on it put one on top of the other.
       *
       * Each hand takes its own level inside the band the layout already reserves between the
       * staves, the upper staff's above the lower staff's, so the pairing is still readable as
       * one instruction per hand.
       */
      //
      // Both levels stay inside the band that is clear of the two hands' ink, which the layout
      // widens for the second level (`DYNAMIC_SPLIT_POSITIONS`). Splitting either side of the
      // shared line without that check set L'Inverno's left-hand `p` on the whole note it
      // marks, where the line had already been pushed down to the lower hand's edge.
      if (this.handsDisagreeOnDynamics(upper, lower)) {
        const split = ls * DYNAMIC_SPLIT_SPACES;
        const room = clearOfLower - clearOfUpper;
        const upperLevel =
          room >= 2 * split
            ? Math.min(Math.max(y - split, clearOfUpper), clearOfLower - 2 * split)
            : (clearOfUpper + clearOfLower) / 2 - split;

        return {
          mode: 'between',
          y: staffLayout === upper ? upperLevel : upperLevel + 2 * split,
          towards: staffLayout === upper ? 'up' : 'down',
          gap: staffLayout === upper ? 'below' : 'above',
        };
      }

      return { mode: 'between', y, gap: staffLayout === upper ? 'below' : 'above' };
    }

    const hasLyrics = staffLayout.measureLayouts.some((ml) =>
      ml.noteLayouts.some((nl) => nl.noteSet.allLyrics.length > 0),
    );
    const mode = hasLyrics ? 'above' : 'below';

    // One baseline for the whole staff in this system, not one per bar.
    return {
      mode,
      y: this.noteRenderer.staffDynamicBaseline(staffLayout, mode, staffLayout.lyricsYOffset),
    };
  }

  /**
   * The marks that belong to a bar rather than to a note: words, system text, tempo, roadmap
   * directions, the rehearsal mark, and the volta bracket above them all.
   *
   * Run per staff *after* the notes and their attached notation, so their levels can be read
   * from the staff's own `VerticalStackEngine`. They used to be placed from
   * `getMeasureTopContentY`, a second estimator that re-derived the height of the above-staff
   * stack from the model with its own constants. It knew about articulations, ornaments and
   * bowing and nothing else — not staff text, not chord symbols, not fingering, not slurs or
   * tuplet brackets or ottava lines — so it under-reported by exactly the material that makes
   * a bar crowded, and a rehearsal letter would print into an instruction the engine had
   * already placed.
   *
   * Each mark registers what it takes, so the next one out stacks on it.
   */
  private drawAboveStaffSystemMarks(
    staffLayout: StaffLayout,
    isTopStaff: boolean,
    engine: VerticalStackEngine | undefined,
    initialXOffset: number,
  ): void {
    const ls = this.staffLs;

    for (let layoutIndex = 0; layoutIndex < staffLayout.measureLayouts.length; layoutIndex++) {
      const measureLayout = staffLayout.measureLayouts[layoutIndex];
      const isFirstMeasureInSystem = layoutIndex === 0;
      const x = measureLayout.x + (isFirstMeasureInSystem ? initialXOffset : 0);

      // Each mark asks to go outside everything already standing over its own bar, then claims
      // the band it used — so words, tempo and rehearsal mark stack rather than share a level.
      // Innermost first; the volta goes outside all of them.
      const placeAt = (
        left: number,
        width: number,
        height: number,
        category: StackCategory,
      ): number => {
        const notationBase = this.aboveNotationY(staffLayout.y, measureLayout);
        const ideal = Math.min(staffLayout.y - ls * 5, notationBase);
        const edge = engine
          ? engine.getTopmostY(left, left + width, ideal, height, 'above', category, ls * 0.5)
          : ideal;
        engine?.registerOccupancy(left, left + width, edge - height, edge, category);
        return edge;
      };

      const place = (width: number, height: number, category: StackCategory): number =>
        placeAt(x, width, height, category);

      const measureIndex = measureLayout.measureIndex;

      if (measureLayout.measure.staffText) {
        const text = measureLayout.measure.staffText;
        const width = this.measureAboveStaffText(text, ls * 1.2, 'italic');
        this.drawBarMark('barText', staffLayout, measureIndex, () => {
          const top = this.drawStaffText(
            x,
            staffLayout.y,
            text,
            measureLayout,
            place(width, ls * 1.5, 'words'),
          );
          return { left: x, right: x + width, top, bottom: top + ls * 1.5 };
        });
      }

      if (isTopStaff && measureLayout.metadata?.systemText) {
        const text = measureLayout.metadata.systemText;
        const width = this.measureAboveStaffText(text, ls * 1.3, 'italic');
        // An instruction in the same bar as the tempo marking is read with it, so it takes
        // the tempo's left edge and the two line up as one block. Starting it at the notes
        // instead left it hanging off the end of `= 45`, mid-air and mid-word.
        const textX =
          measureLayout.metadata.tempo && isFirstMeasureInSystem
            ? x - staffLayout.preMeasureLayout.width
            : x;
        const notationBase = this.aboveNotationY(staffLayout.y, measureLayout);
        const ceiling = engine
          ? engine.getTopmostY(
              textX,
              textX + width,
              notationBase,
              ls * 2.2,
              'above',
              'words',
              ls * 0.5,
            )
          : notationBase;

        this.drawBarMark('systemText', staffLayout, measureIndex, () => {
          const { top, bottom } = this.drawSystemText(
            textX,
            staffLayout.y,
            text,
            measureLayout,
            ceiling,
          );
          engine?.registerOccupancy(textX, textX + width, top, bottom, 'words');
          return { left: textX, right: textX + width, top, bottom };
        });
      }

      if (isTopStaff && measureLayout.metadata?.tempo) {
        const tempo = measureLayout.metadata.tempo;
        // A tempo marking is wide and starts at the system's left edge on the first bar.
        const tempoX = isFirstMeasureInSystem ? openingTempoX(staffLayout) : x;

        // If tempo text duplicates systemText in the same measure, don't repeat the word
        const tempoText =
          tempo.text &&
          measureLayout.metadata?.systemText &&
          tempo.text.trim() === measureLayout.metadata.systemText.trim()
            ? undefined
            : tempo.text;

        const measured = this.staffRenderer.tempoMarkingWidth(
          tempo.bpm,
          tempoText,
          tempo.dotCount || 0,
          tempo.gradual,
          tempo.metricModulation,
          tempo.hideMetronome,
        );
        const width =
          measured !== undefined ? measured + ls : Math.max(measureLayout.width, ls * 12);
        const notationBase = this.aboveNotationY(staffLayout.y, measureLayout);
        const ideal = Math.min(staffLayout.y - ls * 5, notationBase);
        const edge = engine
          ? engine.getTopmostY(tempoX, tempoX + width, ideal, ls * 2, 'above', 'tempo', ls * 0.5)
          : ideal;

        // In drawTempoMarking, the text and notehead are drawn centred at Y, with ink extending
        // ~0.6 * fontSize below Y. To guarantee the entire tempo marking clears the occupied band below it:
        const tempoFontSize = this.config.tempoStyle.fontSize;
        const targetY = edge - tempoFontSize * 0.6;

        this.drawBarMark('tempo', staffLayout, measureIndex, () => {
          const top = this.staffRenderer.drawTempoMarking(
            staffLayout,
            tempo.bpm,
            tempo.duration,
            (tempo.dotCount || 0) > 0,
            tempoX,
            tempoText,
            tempo.dotCount,
            tempo.gradual,
            // The dashed line runs to the end of the measure the marking sits in.
            measureLayout.x + measureLayout.width,
            tempo.metricModulation,
            targetY,
            tempo.hideMetronome,
          );
          const box = this.tempoBox(tempoX, top);
          engine?.registerOccupancy(box.left, box.right, box.top, box.bottom, 'tempo');
          return box;
        });
      }

      if (isTopStaff && measureLayout.metadata?.roadmapDirections?.length) {
        const directions = measureLayout.metadata.roadmapDirections;
        const width = this.measureRoadmapWidth(directions);
        // An instruction to jump belongs above the barline it is read at, not above the first
        // beat of the bar — see `roadmapAlignment`.
        const roadmapX =
          this.roadmapAlignment(directions) === 'right'
            ? measureLayout.x +
              measureLayout.width -
              (measureLayout.courtesyConfig?.totalWidth ?? 0) -
              width
            : x;

        // A segno or coda is drawn centred on its line and stands three spaces tall, so it is
        // reserved at that height and set with its foot on the edge it was given: reserved as a
        // line of text and centred on its foot, its lower half was drawn on the up-bow under it
        // (Behind Bars: the sign stands above the staff, clear of the marks on the notes).
        const hasSign = directions.some((d) => /segno|coda|𝄋|𝄌/i.test(d));
        const height = hasSign ? ls * ROADMAP_SIGN_SPACES : ls * 1.8;
        const edge = placeAt(roadmapX, Math.max(width, ls * 2), height, 'roadmap');

        this.drawRoadmapDirections(
          roadmapX,
          staffLayout.y,
          directions,
          measureLayout,
          hasSign ? edge - height / 2 : edge,
        );
      }

      if (isTopStaff && measureLayout.metadata?.rehearsalMark) {
        const mark = measureLayout.metadata.rehearsalMark;
        const boxHeight = ls * 1.9;
        const width = Math.max(
          this.measureAboveStaffText(mark, ls * 1.5, 'bold') + ls * 0.8,
          ls * 2,
        );
        this.drawBarMark('rehearsalMark', staffLayout, measureIndex, () => {
          const drawn = this.drawRehearsalMark(
            x,
            staffLayout.y,
            mark,
            measureLayout,
            place(width, boxHeight, 'rehearsal'),
          );
          return {
            left: x,
            right: x + drawn.width,
            top: drawn.topY,
            bottom: drawn.topY + drawn.height,
          };
        });
      }
    }
  }

  /**
   * Draws an Ambitus pitch-range indicator before the first system (*Behind Bars* p. 574):
   * the lowest and highest sounding pitches on the staff rendered as stemless noteheads on a
   * short staff segment just ahead of the opening clef.
   */
  private drawStaffAmbitus(score: Score, staffLayout: StaffLayout): void {
    const staff = score.parts[staffLayout.partIndex]?.staves[staffLayout.staffIndex];
    if (!staff || staff.clef === Clef.Percussion || staff.clef === Clef.Tab) return;

    let minPitch: Pitch | undefined;
    let maxPitch: Pitch | undefined;

    for (const m of staff.measures) {
      for (const voice of m.voices) {
        for (const ns of voice) {
          if (ns.isRest) continue;
          for (const n of ns.notes) {
            if (n.isRest || n.isCue || !n.pitch) continue;
            if (!minPitch || n.pitch.midiNumber < minPitch.midiNumber) minPitch = n.pitch;
            if (!maxPitch || n.pitch.midiNumber > maxPitch.midiNumber) maxPitch = n.pitch;
          }
        }
      }
    }
    if (!minPitch || !maxPitch) return;

    const ls = staffLayout.staffLineSpacing;
    const clef = staff.clef || Clef.Treble;
    const systemLeftX = staffLayout.x - staffLayout.preMeasureLayout.width;
    const ambLeftX = Math.max(ls * 0.5, systemLeftX - ls * 3.8);
    const ambRightX = systemLeftX - ls * 0.6;
    const lowX = ambLeftX + ls * 0.9;
    const highX = ambLeftX + ls * 2.1;

    this.ctx.save();
    this.ctx.strokeStyle = this.fgColor;
    this.ctx.fillStyle = this.fgColor;
    this.ctx.lineWidth = this.config.staffLineWidth;

    for (let i = -2; i <= 2; i++) {
      const lineY = staffLayout.y + i * ls;
      this.ctx.beginPath();
      this.ctx.moveTo(ambLeftX, lineY);
      this.ctx.lineTo(ambRightX, lineY);
      this.ctx.stroke();
    }

    this.ctx.lineWidth = this.config.barlineWidth;
    this.ctx.beginPath();
    this.ctx.moveTo(ambLeftX, staffLayout.y - 2 * ls);
    this.ctx.lineTo(ambLeftX, staffLayout.y + 2 * ls);
    this.ctx.moveTo(ambRightX, staffLayout.y - 2 * ls);
    this.ctx.lineTo(ambRightX, staffLayout.y + 2 * ls);
    this.ctx.stroke();

    const lowPos = minPitch.getStaffPosition(clef);
    const highPos = maxPitch.getStaffPosition(clef);
    const lowY = staffLayout.y - (lowPos * ls) / 2;
    const highY = staffLayout.y - (highPos * ls) / 2;

    this.staffRenderer.drawLedgerLines(lowX, lowPos, staffLayout.y);
    this.staffRenderer.drawLedgerLines(highX, highPos, staffLayout.y);
    drawNotehead(this.ctx, lowX, lowY, Duration.Quarter, ls, this.fgColor);
    drawNotehead(this.ctx, highX, highY, Duration.Quarter, ls, this.fgColor);
    this.ctx.restore();
  }

  /** Width of an above-staff label in the font it will be drawn in. */
  private measureAboveStaffText(text: string, fontSize: number, weight: string): number {
    const family = this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif';
    this.ctx.save();
    this.ctx.font = `${weight} ${fontSize}px ${family}`;
    const { width } = this.ctx.measureText(text);
    this.ctx.restore();
    return width;
  }

  /**
   * Clefs changed between a bar's notes, each set just before the note it takes effect at —
   * clear of that note's accidentals, at the size of a clef changed within a system.
   *
   * Once per onset: the change belongs to the staff, and a chord or a second voice at the same
   * moment is not a second clef.
   */
  private drawMidBarClefs(noteLayouts: NoteLayout[], middleY: number): void {
    const ls = this.config.staffLineSpacing;
    const drawn = new Set<number>();

    for (const nl of noteLayouts) {
      const clef = nl.noteSet.notes[0]?.clefBefore;
      if (!clef) continue;
      const key = Math.round(nl.x);
      if (drawn.has(key)) continue;
      drawn.add(key);

      // Find all note layouts at this same onset across all voices so that an accidental
      // on another voice at the same beat is cleared by the mid-bar clef.
      // A rest moved off a chord in the other voice is still at the chord's moment: the clef
      // goes before the chord, not before the rest drawn after it (11.xml bar 13 — EYE-C4).
      const column = nl.displacedFromX ?? nl.x;
      // Within a head's width and a little more: voices a second apart stand side by side, and
      // the Nocturne's clef hung on the right-hand one was drawn on the left-hand chord (EYE-C5).
      const onsetLayouts = noteLayouts.filter(
        (other) => Math.abs((other.displacedFromX ?? other.x) - column) < ls * 1.5,
      );
      const allLefts: number[] = [column - ls * 0.65];

      for (const onl of onsetLayouts) {
        allLefts.push((onl.displacedFromX ?? onl.x) - ls * 0.65);
        for (const nh of onl.noteheadLayouts) {
          allLefts.push(
            nh.accidentalX !== undefined ? nh.accidentalX - ls * 0.8 : nh.x - ls * 0.65,
          );
        }
      }

      const inkLeft = Math.min(...allLefts);
      const glyph = (getClefWidth(clef, this.config) - ls * 1.1) * MID_SYSTEM_CLEF_SCALE;

      this.staffRenderer.drawClefAt(
        inkLeft - ls * MID_BAR_CLEF_GAP_SPACES - glyph,
        middleY,
        clef,
        MID_SYSTEM_CLEF_SCALE,
      );
    }
  }

  private renderStaffNotes(
    score: Score,
    staffLayout: StaffLayout,
    isTopStaff: boolean,
    _initialXOffset: number = 0,
    dynamicPlacement: DynamicPlacement = { mode: 'below', y: 0 },
    crossStaffBeamGroups: Set<number> = new Set(),
    crossBarlineBeamNotes: Set<NoteLayout> = new Set(),
  ): void {
    const middleY = staffLayout.y;
    let runningClef = staffLayout.preMeasureLayout.preMeasure.clef || Clef.Treble;
    let runningKeyFifths =
      staffLayout.preMeasureLayout.preMeasure.keySignature?.fifths ?? score.keySignature.fifths;

    // Which drum each written note stands for decides how its head is drawn, and two parts in
    // one system can map the kit differently — so this is set per staff, next to the staff
    // scale, rather than once for the score.
    this.noteRenderer.setPercussionMap(score.parts[staffLayout.partIndex]?.percussionMap);
    this.noteRenderer.setStringInstrument(
      score.parts[staffLayout.partIndex]?.instrument?.family === InstrumentFamily.String,
    );

    // Bars a sign earlier in the staff stands in for. Their notes are still in the model —
    // that is what makes playback and export work — so they are suppressed here. Computed
    // from the staff rather than tracked while walking this system: a running index is lost
    // at every system break, which printed the second half of a two-bar repeat in full.
    const covered = coveredMeasureIndices(staffLayout.staff.measures);
    // A chord chart's bars where the chord before carries on: a chart prints the one-bar repeat
    // sign there, where an empty bar reads as missing (`chordCarriedBars`).
    const carried =
      this.config.scoreType === 'chordChart'
        ? chordCarriedBars(staffLayout.staff.measures)
        : new Set<number>();

    let previousMeasure: Measure | undefined;

    for (let layoutIndex = 0; layoutIndex < staffLayout.measureLayouts.length; layoutIndex++) {
      const measureLayout = staffLayout.measureLayouts[layoutIndex];
      const isFirstMeasureInSystem = layoutIndex === 0;
      // The clef the bar before ended in, which a change between its notes may have moved.
      if (previousMeasure) runningClef = previousMeasure.closingClef ?? runningClef;
      previousMeasure = measureLayout.measure;

      // Draw mid-measure signature changes
      // Skip if it is the first measure of the system, as it's already drawn in the staff header

      if (measureLayout.measure.clef && !isFirstMeasureInSystem) {
        // Before the barline (Gould); after a start repeat, which the clef cannot precede.
        const repeatOffset = measureLayout.metadata?.repeats?.some((r) => r.type === 'start')
          ? this.config.repeatBarlinePadding
          : midSystemClefOffsets(measureLayout.measure.clef, this.config).clefX;

        this.staffRenderer.drawClefAt(
          measureLayout.x + repeatOffset,
          middleY,
          measureLayout.measure.clef,
          MID_SYSTEM_CLEF_SCALE,
        );
        runningClef = measureLayout.measure.clef;
      }

      this.drawMidBarClefs(measureLayout.noteLayouts, middleY);

      if (measureLayout.measure.keySignature) {
        runningKeyFifths = measureLayout.measure.keySignature.fifths;
      }
      this.noteRenderer.setKeyFifths(runningKeyFifths);

      if (
        measureLayout.measure.keySignature &&
        !isFirstMeasureInSystem &&
        runningClef !== Clef.Percussion
      ) {
        // Check for start repeat to adjust spacing
        const repeatOffset = measureLayout.metadata?.repeats?.some((r) => r.type === 'start')
          ? this.config.repeatBarlinePadding
          : this.staffLs * 1.1;

        const clefOffset = measureLayout.measure.clef ? midSystemClefReserve(this.config) : 0;
        const keySigX =
          measureLayout.headerConfig?.keySigX ?? measureLayout.x + repeatOffset + clefOffset;

        this.staffRenderer.drawKeySignatureAt(
          keySigX,
          middleY,
          measureLayout.measure.keySignature,
          runningClef,
          1.0,
          measureLayout.cancelKeySignature ?? 0,
        );
      }

      // A staff writing its own meter states its own changes — see `Measure.timeSignature`.
      const drawnTimeSignature =
        measureLayout.measure.timeSignature ?? measureLayout.metadata?.timeSignature;

      if (drawnTimeSignature && !isFirstMeasureInSystem) {
        // A time signature is drawn *centred* on the x it is given, where a key signature runs
        // rightward from its. Handing it the gap alone therefore put its left half back across
        // the barline — the wider the meter, the worse, so `12/8` sat on the barline and `7/8`
        // as `2+2+3` sat well past it. The gap is a gap; the half-width is what keeps the ink
        // clear of it.
        const timeSigHalfWidth = timeSignatureDrawnWidth(drawnTimeSignature, this.staffLs) / 2;
        let timeSigX: number;

        if (measureLayout.headerConfig?.timeSigX !== undefined) {
          timeSigX = measureLayout.headerConfig.timeSigX + timeSigHalfWidth;
        } else {
          // Check for start repeat
          const repeatOffset = measureLayout.metadata?.repeats?.some((r) => r.type === 'start')
            ? this.config.repeatBarlinePadding
            : this.staffLs * 0.8;

          const clefOffset = measureLayout.measure.clef ? midSystemClefReserve(this.config) : 0;

          // Position TimeSignature relative to KeySignature or start
          const ksOffset = measureLayout.measure.keySignature
            ? keySignatureSpan(
                measureLayout.measure.keySignature,
                measureLayout.cancelKeySignature ?? 0,
                this.staffLs,
                this.config.keySignatureStepWidth,
              ) + this.config.keySignatureRightPadding
            : 0;

          timeSigX = measureLayout.x + clefOffset + ksOffset + repeatOffset + timeSigHalfWidth;
        }

        this.staffRenderer.drawTimeSignatureAt(
          timeSigX,
          middleY,
          drawnTimeSignature.beats,
          drawnTimeSignature.beatType,
          drawnTimeSignature.symbol,
          1.0,
          // 7/8 as 2+2+3 is different music from 7/8 as 3+2+2, and the grouping is what the
          // player reads to phrase it. Only the system header used to pass it on, so a meter
          // that changed mid-system announced itself as a plain 7.
          drawnTimeSignature.beatGroups,
          drawnTimeSignature.alternating,
        );
      }

      // Notes
      if (
        measureLayout.measure.multiMeasureRestCount !== undefined &&
        measureLayout.measure.multiMeasureRestCount > 1
      ) {
        const count = measureLayout.measure.multiMeasureRestCount;
        let totalWidth = measureLayout.width;
        let elementsSpanned = 1;

        for (let k = layoutIndex + 1; k < staffLayout.measureLayouts.length; k++) {
          const ml = staffLayout.measureLayouts[k];
          if (ml.measureIndex >= measureLayout.measureIndex + count) break;
          totalWidth = ml.x + ml.width - measureLayout.x;
          elementsSpanned++;
        }

        const isGrey = elementsSpanned > 1; // It wasn't completely collapsed by StaffSystemLayout
        this.staffRenderer.drawMultiMeasureRest(
          staffLayout,
          measureLayout,
          count,
          totalWidth,
          isGrey,
        );
      } else if (measureLayout.measure.measureRepeatCount !== undefined) {
        // A measure-repeat sign stands in for the bars it covers. The notes are
        // really there — that is what makes playback and export work — so they
        // are suppressed here rather than absent from the model.
        const bars = measureLayout.measure.measureRepeatCount;
        let totalWidth = measureLayout.width;

        for (let k = layoutIndex + 1; k < staffLayout.measureLayouts.length; k++) {
          const ml = staffLayout.measureLayouts[k];
          if (ml.measureIndex >= measureLayout.measureIndex + bars) break;
          totalWidth = ml.x + ml.width - measureLayout.x;
        }

        drawMeasureRepeat(
          this.ctx,
          measureLayout.x,
          staffLayout.y,
          totalWidth,
          bars,
          this.staffLs,
          this.fgColor,
        );
      } else if (!covered.has(measureLayout.measureIndex)) {
        this.noteRenderer.drawMeasureNotes(
          measureLayout,
          staffLayout.lyricsYOffset,
          dynamicPlacement,
          crossStaffBeamGroups,
          crossBarlineBeamNotes,
        );
        if (measureLayout.internalBarlineXs && measureLayout.internalBarlineXs.length > 0) {
          // Staff-local polymeter barlines for independent bar lengths (Behind Bars pp. 180–181)
          const halfH =
            this.staffLs *
            (staffLayout.staff.lineCount <= 1 ? 1 : (staffLayout.staff.lineCount - 1) / 2);
          this.ctx.save();
          this.ctx.strokeStyle = this.fgColor;
          this.ctx.lineWidth = this.config.barlineWidth;
          for (const barX of measureLayout.internalBarlineXs) {
            this.ctx.beginPath();
            this.ctx.moveTo(barX, middleY - halfH);
            this.ctx.lineTo(barX, middleY + halfH);
            this.ctx.stroke();
          }
          this.ctx.restore();
        }
        if (carried.has(measureLayout.measureIndex)) {
          drawMeasureRepeat(
            this.ctx,
            measureLayout.x,
            staffLayout.y,
            measureLayout.width,
            1,
            this.staffLs,
            this.fgColor,
          );
        }
      }

      // Draw courtesy signatures at end of system
      if (measureLayout.courtesyConfig) {
        const cc = measureLayout.courtesyConfig;

        if (cc.clefX !== undefined && cc.clef) {
          this.staffRenderer.drawClefAt(cc.clefX, staffLayout.y, cc.clef, 0.8);
        }
        if (cc.keySigX !== undefined && cc.keySignature) {
          this.staffRenderer.drawKeySignatureAt(
            cc.keySigX,
            staffLayout.y,
            cc.keySignature,
            runningClef,
            0.8,
            courtesyCancelKey(staffLayout.staff, measureLayout.measureIndex, score.keySignature),
          );
        }
        if (cc.timeSigX !== undefined && cc.timeSignature) {
          // Centred on its x like every other time signature, so the courtesy one announcing
          // the next system's meter clears the barline it follows rather than sitting on it.
          // It is drawn at 0.8 scale, and the width has to be scaled with it.
          const courtesyHalfWidth =
            (timeSignatureDrawnWidth(cc.timeSignature, this.staffLs) * 0.8) / 2;

          this.staffRenderer.drawTimeSignatureAt(
            cc.timeSigX + courtesyHalfWidth,
            staffLayout.y,
            cc.timeSignature.beats,
            cc.timeSignature.beatType,
            cc.timeSignature.symbol,
            0.8,
            cc.timeSignature.beatGroups,
          );
        }
      }
    }
  }

  /**
   * Places and draws harp pedal diagrams below the staff for any measure carrying
   * `measure.harpPedals`, clearing all low noteheads, ledger lines, downward stems,
   * beams, articulations, slurs, and dynamics registered in the horizontal span
   * (Behind Bars pp. 366–369, HRP-1).
   */
  private drawStaffHarpPedals(staffLayout: StaffLayout, engine?: VerticalStackEngine): void {
    const ls = this.staffLs;
    const width = ls * 4.3;
    const halfHeight = ls * 0.75;
    const clearance = ls * 0.65;

    for (const measureLayout of staffLayout.measureLayouts) {
      const pedals = measureLayout.measure.harpPedals;
      if (!pedals || pedals.length !== 7) continue;

      const x = measureLayout.x + ls * 0.8;
      const left = x - ls * 0.4;
      const right = x + width + ls * 0.4;

      // Default top of the diagram box (1.2 spaces below the bottom staff line)
      let topY = staffLayout.y + ls * 3.2;

      // 1. Clear all noteheads, ledger lines, and downward stems in the diagram's horizontal span
      for (const nl of measureLayout.noteLayouts) {
        let noteLeft = nl.x - ls * 1.1;
        let noteRight = nl.x + ls * 1.1;

        for (const nh of nl.noteheadLayouts) {
          if (nh.accidentalX !== undefined) {
            noteLeft = Math.min(noteLeft, nh.accidentalX - ls * 0.6);
          }
          noteLeft = Math.min(noteLeft, nh.x - ls * 0.9);
          noteRight = Math.max(noteRight, nh.x + ls * 0.9);
        }
        if (noteRight < left || noteLeft > right) continue;

        for (const nh of nl.noteheadLayouts) {
          topY = Math.max(topY, nh.y + ls * 0.55 + clearance);
          if (nh.staffPosition <= -6) {
            const lowestLedgerY = staffLayout.y + Math.ceil(Math.abs(nh.staffPosition) / 2) * ls;
            topY = Math.max(topY, lowestLedgerY + ls * 0.25 + clearance);
          }
        }
        if (nl.stemBottomY !== undefined) {
          topY = Math.max(topY, nl.stemBottomY + clearance);
        }
      }

      // 2. Clear everything registered in the staff's VerticalStackEngine (articulations, slurs, ties, dynamics, etc.)
      if (engine) {
        topY = engine.getTopmostY(left, right, topY, halfHeight * 2, 'below', 'pedal', clearance);
      }

      const centerY = topY + halfHeight;
      this.drawHarpPedalDiagram(x, centerY, pedals);
      engine?.registerOccupancy(x, x + width, centerY - halfHeight, centerY + halfHeight, 'pedal');
    }
  }

  /**
   * Draws a standard 7-pedal harp diagram (`| | | ┃ | | | |`, Behind Bars pp. 366–368, HRP-1)
   * for `[D, C, B, E, F, G, A]`, where `-1` = flat (above baseline), `0` = natural (crossing
   * baseline), and `1` = sharp (below baseline).
   */
  private drawHarpPedalDiagram(x: number, y: number, pedals: number[]): void {
    const ls = this.staffLs;
    const width = ls * 4.3;
    const divX = x + ls * 1.85;
    const tickXOffsets = [0.35, 0.85, 1.35, 2.35, 2.85, 3.35, 3.85];

    this.ctx.save();
    this.ctx.strokeStyle = this.fgColor;
    this.ctx.lineWidth = Math.max(1.2, ls * 0.14);

    // Horizontal baseline
    this.ctx.beginPath();
    this.ctx.moveTo(x, y);
    this.ctx.lineTo(x + width, y);
    this.ctx.stroke();

    // Central vertical divider between left-foot (D C B) and right-foot (E F G A) pedals
    this.ctx.beginPath();
    this.ctx.moveTo(divX, y - ls * 0.75);
    this.ctx.lineTo(divX, y + ls * 0.75);
    this.ctx.stroke();

    // 7 vertical pedal ticks
    for (let i = 0; i < 7; i++) {
      const tx = x + ls * tickXOffsets[i];
      const val = pedals[i] ?? 0;
      const topY = val < 0 ? y - ls * 0.55 : val > 0 ? y : y - ls * 0.28;
      const botY = val < 0 ? y : val > 0 ? y + ls * 0.55 : y + ls * 0.28;
      this.ctx.beginPath();
      this.ctx.moveTo(tx, topY);
      this.ctx.lineTo(tx, botY);
      this.ctx.stroke();
    }

    this.ctx.restore();
  }

  /**
   * Render auxiliary ossia staves above a parent staff over the measure range(s) that carry
   * `measure.ossiaVoices` (Behind Bars pp. 556–559): a 0.75x 5-line staff with its own clef,
   * solid barlines on the ossia staff, and dashed vertical guidelines connecting its barlines
   * to the parent staff.
   */
  private renderOssiaStaves(score: Score, staffLayout: StaffLayout): void {
    const hasAnyOssia = staffLayout.measureLayouts.some(
      (ml) => ml.measure.ossiaVoices && ml.measure.ossiaVoices.length > 0,
    );
    if (!hasAnyOssia) return;

    const baseScale = staffLayout.staff.sizeScale ?? 1;
    const ossiaScale = baseScale * 0.75;
    const ls = staffLayout.staffLineSpacing;
    const ossiaConfig = scaleLayoutConfig(this.config, ossiaScale);
    const ossiaLs = ossiaConfig.staffLineSpacing;
    const ossiaY = staffLayout.y - ls * 6.5;

    let runningClef = staffLayout.preMeasureLayout.preMeasure.clef || Clef.Treble;

    for (let i = 0; i < staffLayout.measureLayouts.length; i++) {
      const ml = staffLayout.measureLayouts[i];
      if (ml.measure.clef) runningClef = ml.measure.clef;
      const ossiaVoices = ml.measure.ossiaVoices;

      if (!ossiaVoices || ossiaVoices.length === 0) {
        runningClef = ml.measure.closingClef ?? runningClef;
        continue;
      }

      const prevHasOssia = Boolean(staffLayout.measureLayouts[i - 1]?.measure.ossiaVoices?.length);
      const nextHasOssia = Boolean(staffLayout.measureLayouts[i + 1]?.measure.ossiaVoices?.length);

      this.ctx.save();
      this.ctx.strokeStyle = this.fgColor;
      this.ctx.fillStyle = this.fgColor;
      this.ctx.lineWidth = ossiaConfig.staffLineWidth;

      // 1. Draw the 5 horizontal lines of the 0.75x ossia staff over this measure
      for (let lineIdx = -2; lineIdx <= 2; lineIdx++) {
        const lineY = ossiaY + lineIdx * ossiaLs;
        this.ctx.beginPath();
        this.ctx.moveTo(ml.x, lineY);
        this.ctx.lineTo(ml.x + ml.width, lineY);
        this.ctx.stroke();
      }

      // 2. Draw solid barlines on the ossia staff itself, plus dashed vertical guidelines
      // connecting the ossia barlines to the parent staff at the ends of a contiguous run.
      const ossiaTopY = ossiaY - 2 * ossiaLs;
      const ossiaBottomY = ossiaY + 2 * ossiaLs;
      const parentTopY = staffLayout.y - 2 * ls;
      this.ctx.lineWidth = ossiaConfig.barlineWidth;

      // Left barline of ossia measure
      this.ctx.beginPath();
      this.ctx.moveTo(ml.x, ossiaTopY);
      this.ctx.lineTo(ml.x, ossiaBottomY);
      this.ctx.stroke();

      // Right barline of ossia measure
      this.ctx.beginPath();
      this.ctx.moveTo(ml.x + ml.width, ossiaTopY);
      this.ctx.lineTo(ml.x + ml.width, ossiaBottomY);
      this.ctx.stroke();

      // Dashed vertical guidelines to the parent staff (Behind Bars p. 556)
      this.ctx.setLineDash([ossiaLs * 0.35, ossiaLs * 0.35]);
      if (!prevHasOssia) {
        this.ctx.beginPath();
        this.ctx.moveTo(ml.x, ossiaBottomY);
        this.ctx.lineTo(ml.x, parentTopY);
        this.ctx.stroke();
      }
      if (!nextHasOssia) {
        this.ctx.beginPath();
        this.ctx.moveTo(ml.x + ml.width, ossiaBottomY);
        this.ctx.lineTo(ml.x + ml.width, parentTopY);
        this.ctx.stroke();
      }
      this.ctx.setLineDash([]);
      this.ctx.restore();

      // 3. Switch staff/note renderers to the 0.75x ossia scale
      this.staffRenderer.setStaffScale(ossiaScale);
      this.noteRenderer.setStaffScale(ossiaScale);

      // Draw clef at the opening of each contiguous ossia run
      let clefReserve = 0;

      if (!prevHasOssia) {
        this.staffRenderer.drawClefAt(ml.x + ossiaLs * 0.6, ossiaY, runningClef, 1.0);
        clefReserve = getClefWidth(runningClef, ossiaConfig) + ossiaLs * 0.8;
      }

      // 4. Lay out and draw the ossia notes
      const ossiaML =
        ml.ossiaMeasureLayout ??
        calculateMeasureLayout(
          new Measure(ossiaVoices, ml.measure.keySignature, ml.measure.clef),
          ml.measureIndex,
          ml.measureNumber,
          ml.x + clefReserve,
          Math.max(ossiaLs * 4, ml.width - clefReserve),
          ossiaY,
          runningClef,
          score.getTimeSignatureAt(ml.measureIndex, staffLayout.staff),
          ossiaConfig,
          5,
          false,
          score.getKeySignatureAt(ml.measureIndex),
          undefined,
          true,
        );
      this.noteRenderer.drawMeasureNotes(ossiaML, 0, {
        mode: 'below',
        y: ossiaY + ossiaLs * 3,
      });

      this.useStaffScale(staffLayout);
      runningClef = ml.measure.closingClef ?? runningClef;
    }
  }

  /**
   * Render companion divisi staves below a parent staff over the measure range(s) that carry
   * `measure.divisiVoices` (Behind Bars pp. 502–508): a full-scale 5-line companion staff at
   * `y + 7.5 * ls`, connected to the parent staff by a left sub-bracket, with italic *"div."*
   * at the start of the split and *"unis."* when returning to a single staff.
   */
  private renderDivisiStaves(score: Score, staffLayout: StaffLayout): void {
    const hasAnyDivisi = staffLayout.measureLayouts.some(
      (ml) => ml.measure.divisiVoices && ml.measure.divisiVoices.length > 0,
    );
    if (!hasAnyDivisi) return;

    const baseScale = staffLayout.staff.sizeScale ?? 1;
    const ls = staffLayout.staffLineSpacing;
    const divisiConfig = scaleLayoutConfig(this.config, baseScale);
    const divisiY = staffLayout.y + ls * 7.5;

    let runningClef = staffLayout.preMeasureLayout.preMeasure.clef || Clef.Treble;

    for (let i = 0; i < staffLayout.measureLayouts.length; i++) {
      const ml = staffLayout.measureLayouts[i];
      if (ml.measure.clef) runningClef = ml.measure.clef;
      const divisiVoices = ml.measure.divisiVoices;
      const prevHasDivisi = Boolean(
        staffLayout.measureLayouts[i - 1]?.measure.divisiVoices?.length,
      );
      const nextHasDivisi = Boolean(
        staffLayout.measureLayouts[i + 1]?.measure.divisiVoices?.length,
      );

      if (!divisiVoices || divisiVoices.length === 0) {
        // Print italic "unis." when returning from a divisi split to a single staff
        if (prevHasDivisi) {
          this.ctx.save();
          this.ctx.fillStyle = this.fgColor;
          this.ctx.font = `italic ${Math.round(ls * 1.25)}px ${this.config.titleStyle.fontFamily}`;
          this.ctx.textAlign = 'left';
          this.ctx.textBaseline = 'bottom';
          this.ctx.fillText('unis.', ml.x + ls * 0.4, staffLayout.y - ls * 2.5);
          this.ctx.restore();
        }
        runningClef = ml.measure.closingClef ?? runningClef;
        continue;
      }

      this.ctx.save();
      this.ctx.strokeStyle = this.fgColor;
      this.ctx.fillStyle = this.fgColor;
      this.ctx.lineWidth = divisiConfig.staffLineWidth;

      // 1. Draw the 5 horizontal lines of the companion divisi staff
      for (let lineIdx = -2; lineIdx <= 2; lineIdx++) {
        const lineY = divisiY + lineIdx * ls;
        this.ctx.beginPath();
        this.ctx.moveTo(ml.x, lineY);
        this.ctx.lineTo(ml.x + ml.width, lineY);
        this.ctx.stroke();
      }

      // 2. Draw solid barlines on the companion divisi staff and connect at the start with a
      // square sub-bracket (Behind Bars pp. 502–508)
      const parentTopY = staffLayout.y - 2 * ls;
      const divisiTopY = divisiY - 2 * ls;
      const divisiBottomY = divisiY + 2 * ls;
      this.ctx.lineWidth = divisiConfig.barlineWidth;

      this.ctx.beginPath();
      this.ctx.moveTo(ml.x, divisiTopY);
      this.ctx.lineTo(ml.x, divisiBottomY);
      this.ctx.stroke();

      this.ctx.beginPath();
      this.ctx.moveTo(ml.x + ml.width, divisiTopY);
      this.ctx.lineTo(ml.x + ml.width, divisiBottomY);
      this.ctx.stroke();

      if (!prevHasDivisi) {
        // Sub-bracket joining the divided staves on the left
        drawStaffGroupSymbol(
          this.ctx,
          StaffGroupSymbol.SquareBracket,
          ml.x - ls * 0.6,
          parentTopY,
          divisiBottomY,
          ls,
          this.fgColor,
        );
        // Italic "div." label above the split
        this.ctx.font = `italic ${Math.round(ls * 1.25)}px ${this.config.titleStyle.fontFamily}`;
        this.ctx.textAlign = 'left';
        this.ctx.textBaseline = 'bottom';
        this.ctx.fillText('div.', ml.x + ls * 0.4, parentTopY - ls * 0.5);
      }

      if (!nextHasDivisi && i === staffLayout.measureLayouts.length - 1) {
        // System-end barline through both divided staves
        this.ctx.beginPath();
        this.ctx.moveTo(ml.x + ml.width, staffLayout.y + 2 * ls);
        this.ctx.lineTo(ml.x + ml.width, divisiTopY);
        this.ctx.stroke();
      }
      this.ctx.restore();

      // 3. Draw clef at the opening of each contiguous divisi run
      let clefReserve = 0;

      if (!prevHasDivisi) {
        this.staffRenderer.drawClefAt(ml.x + ls * 0.6, divisiY, runningClef, 0.8);
        clefReserve = getClefWidth(runningClef, divisiConfig) * 0.8 + ls * 0.8;
      }

      // 4. Lay out and draw the companion divisi notes
      const divisiML =
        ml.divisiMeasureLayout ??
        calculateMeasureLayout(
          new Measure(divisiVoices, ml.measure.keySignature, ml.measure.clef),
          ml.measureIndex,
          ml.measureNumber,
          ml.x + clefReserve,
          Math.max(ls * 4, ml.width - clefReserve),
          divisiY,
          runningClef,
          score.getTimeSignatureAt(ml.measureIndex, staffLayout.staff),
          divisiConfig,
          5,
          false,
          score.getKeySignatureAt(ml.measureIndex),
          undefined,
          true,
        );
      this.noteRenderer.drawMeasureNotes(divisiML, 0, {
        mode: 'below',
        y: divisiY + ls * 3,
      });

      this.useStaffScale(staffLayout);
      runningClef = ml.measure.closingClef ?? runningClef;
    }
  }

  /**
   * Draw system bracket/brace to group staves
   */
  private drawSystemBrace(score: Score, systemLayout: StaffSystemLayout): void {
    const staffLayouts = systemLayout.staffLayouts;
    if (staffLayouts.length < 2) return;

    const ls = this.config.staffLineSpacing;
    this.ctx.save();
    this.ctx.strokeStyle = this.fgColor;
    this.ctx.fillStyle = this.fgColor;

    // 1. Draw the thin outer system line that connects ALL staves in the system
    const firstAny = staffLayouts[0];
    const lastAny = staffLayouts[staffLayouts.length - 1];
    const systemTopY = firstAny.y - ls * 2;
    const systemBottomY = lastAny.y + ls * 2;
    const systemStartX = firstAny.x - firstAny.preMeasureLayout.width;
    const thinX = systemStartX;

    this.ctx.lineWidth = this.config.barlineWidth;
    this.ctx.beginPath();
    this.ctx.moveTo(thinX, systemTopY);
    this.ctx.lineTo(thinX, systemBottomY);
    this.ctx.stroke();

    // 2. The groups first: a part's own sign goes outside the brackets that gather it.
    const groupEdge = this.drawStaffGroups(score, systemLayout);

    // 3. Each multi-staff part's own sign.
    const partGroups = this.getPartGroups(staffLayouts);

    for (let pIdx = 0; pIdx < score.parts.length; pIdx++) {
      const partStaffLayouts = partGroups.get(pIdx);
      if (!partStaffLayouts || partStaffLayouts.length < 2) continue;

      const first = partStaffLayouts[0];
      const last = partStaffLayouts[partStaffLayouts.length - 1];
      const topY = first.y - ls * 2;
      const bottomY = last.y + ls * 2;
      // Beside the system line, or — inside a bracketed family — outside that family's
      // bracket, where a sub-bracket stands (Gould p. 519). It was drawn beside the line
      // whatever gathered the part, and the divisi violins' sign printed over the strings'.
      const enclosing = groupEdge.get(pIdx);
      const x =
        enclosing === undefined
          ? first.x - first.preMeasureLayout.width - 0.16 * ls
          : enclosing - ls * 0.2;

      if (partStaffLayouts.length === 2 && bracesItsStaves(score.parts[pIdx].instrument)) {
        // One player's two staves: a piano, a harp, a marimba.
        drawBrace(this.ctx, x, topY, bottomY, ls);
      } else if (partStaffLayouts.length === 3 && bracesItsStaves(score.parts[pIdx].instrument)) {
        // Pipe organ (Behind Bars pp. 316, 344–346): brace only the upper two manual staves,
        // leaving the third (pedal) staff unbraced below.
        const manualBottomY = partStaffLayouts[1].y + ls * 2;
        drawBrace(this.ctx, x, topY, manualBottomY, ls);
      } else if (partStaffLayouts.length === 2) {
        // A section divided over two staves — divisi strings, a choir's sopranos — is not one
        // player, and takes a sub-bracket rather than a keyboard's brace (VER-G1).
        const width = staffGroupSymbolWidth(StaffGroupSymbol.SquareBracket, ls);

        drawStaffGroupSymbol(
          this.ctx,
          StaffGroupSymbol.SquareBracket,
          x - width,
          topY,
          bottomY,
          ls,
          this.fgColor,
        );
      } else {
        // Standard bracket for 3+ staves
        this.ctx.lineWidth = ls * 0.15;
        const bracketX = x - 0.25 * ls;
        this.ctx.beginPath();
        this.ctx.moveTo(bracketX + 0.41 * ls, topY);
        this.ctx.lineTo(bracketX, topY);
        this.ctx.lineTo(bracketX, bottomY);
        this.ctx.lineTo(bracketX + 0.41 * ls, bottomY);
        this.ctx.stroke();
      }
    }

    this.ctx.restore();
  }

  /**
   * Draw the bracket signs for the score's staff groups.
   *
   * Groups nest outward: the innermost sign sits closest to the staves and each
   * enclosing group steps further left, so a thin line joining two flutes stays
   * inside the bracket gathering the whole woodwind family. Depth is measured by
   * containment — a group wholly inside another is drawn one step further in.
   */
  private drawStaffGroups(score: Score, systemLayout: StaffSystemLayout): Map<number, number> {
    /** For each part a group sign gathers, the left edge of the outermost such sign. */
    const edges = new Map<number, number>();
    const groups = score.staffGroups;
    if (!groups || groups.length === 0) return edges;

    const staffLayouts = systemLayout.staffLayouts;
    if (staffLayouts.length === 0) return edges;

    const ls = this.config.staffLineSpacing;
    const partIdToIndex = new Map(score.parts.map((part, index) => [part.id, index]));

    // Only staves actually on this system count — with empty staves hidden, a
    // group may be partly or wholly absent here.
    const visible = new Map<number, StaffLayout[]>();

    for (const sl of staffLayouts) {
      if (!visible.has(sl.partIndex)) visible.set(sl.partIndex, []);
      visible.get(sl.partIndex)!.push(sl);
    }

    const resolved = groups
      .map((group) => {
        const indices = group.partIds
          .map((id) => partIdToIndex.get(id))
          .filter((i): i is number => i !== undefined && visible.has(i));

        if (indices.length < 2) return null;

        const present = indices.flatMap((i) => visible.get(i)!);
        const tops = present.map((sl) => sl.y - ls * 2);
        const bottoms = present.map((sl) => sl.y + ls * 2);

        return {
          group,
          parts: new Set(indices),
          topY: Math.min(...tops),
          bottomY: Math.max(...bottoms),
        };
      })
      .filter((g): g is NonNullable<typeof g> => g !== null);

    if (resolved.length === 0) return edges;

    const baseX = staffLayouts[0].x - staffLayouts[0].preMeasureLayout.width;

    this.ctx.save();
    for (const entry of resolved) {
      // How many other groups strictly contain this one.
      const depth = resolved.filter(
        (other) =>
          other !== entry &&
          other.parts.size > entry.parts.size &&
          [...entry.parts].every((i) => other.parts.has(i)),
      ).length;

      let x = baseX - ls * 0.35;

      for (let step = 0; step < depth; step++) {
        x -= staffGroupSymbolWidth(entry.group.symbol, ls) + ls * 0.2;
      }

      const left = x - staffGroupSymbolWidth(entry.group.symbol, ls);

      drawStaffGroupSymbol(
        this.ctx,
        entry.group.symbol,
        left,
        entry.topY,
        entry.bottomY,
        ls,
        this.fgColor,
      );

      for (const part of entry.parts) edges.set(part, Math.min(edges.get(part) ?? left, left));
    }
    this.ctx.restore();

    return edges;
  }

  /**
   * The Y at which an above-staff label clears everything in a measure.
   *
   * System and staff text used to draw at a fixed offset from the staff, which
   * meant a high note, a ledger line or a chord symbol simply appeared through
   * them. Labels belong at the outside of the stack, so this reports the topmost
   * of the notation under them.
   */
  private aboveNotationY(staffTopY: number, measureLayout?: MeasureLayout): number {
    const ls = this.staffLs;
    const defaultYOffset = this.config.aboveStaffMarkYOffset ?? ls * 6.0;
    let highest = staffTopY - defaultYOffset;

    if (!measureLayout) return highest;

    for (const nl of measureLayout.noteLayouts) {
      if (nl.stemTopY !== undefined && nl.stemTopY - ls * 1.5 < highest) {
        highest = nl.stemTopY - ls * 1.5;
      }
      for (const nh of nl.noteheadLayouts) {
        if (nh.y - ls * 1.8 < highest) highest = nh.y - ls * 1.8;
      }

      const firstNote = nl.noteSet.notes[0];

      if (firstNote?.chord) {
        const chordTop = staffTopY - ls * 6.0;

        if (chordTop < highest) highest = chordTop;
      }
      if (firstNote?.fretboardDiagram) {
        const diagTop = staffTopY - ls * 10.0;

        if (diagTop < highest) highest = diagTop;
      }
    }
    return highest;
  }

  /** Draws the text and returns the top of the space it took. */
  private drawSystemText(
    x: number,
    staffTopY: number,
    text: string,
    measureLayout?: MeasureLayout,
    ceilingY?: number,
  ): { top: number; bottom: number } {
    const ls = this.staffLs;
    this.ctx.save();

    const isJazz = this.config.musicFont === 'Jazz';
    const fontFamily = isJazz ? '"Patrick Hand", cursive' : 'serif';
    const fontSize = ls * 1.3;
    // Italic, like the staff text drawn beside it. A `<words>` direction is an instruction to
    // the player — `sempre pp e senza sordino`, `sul ponticello`, `let ring` — and Gould sets
    // those in italic (*Behind Bars* p. 111); bold roman belongs to tempo and to headings.
    this.ctx.font = `italic ${fontSize}px ${fontFamily}`;
    this.ctx.fillStyle = this.fgColor;
    // Wrapping logic
    const maxWidth = this.config.pageWidth * 0.7; // Max 70% of page width
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? currentLine + ' ' + word : word;
      const metrics = this.ctx.measureText(testLine);

      if (metrics.width > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) lines.push(currentLine);

    // `ceilingY` is the top of whatever already occupies the band below —
    // a rehearsal mark, when the measure has one.
    let yPos = this.aboveNotationY(staffTopY, measureLayout);

    if (ceilingY !== undefined) yPos = Math.min(yPos, ceilingY);
    const bottom = yPos + fontSize * 0.3;

    // Draw lines from bottom to top
    for (let i = lines.length - 1; i >= 0; i--) {
      this.ctx.fillText(lines[i], x, yPos);
      yPos -= fontSize * 1.2;
    }

    this.ctx.restore();
    // `yPos` has already been stepped past the topmost line by the loop above; the top of the
    // ink is a cap height above the last baseline drawn.
    return { top: yPos + fontSize * 0.2, bottom };
  }

  /**
   * Draws a boxed block of free-form text spanning the full width of a system,
   * placed just above it. Used for introductory notes/instructions commonly
   * placed at the start of a score, or above any system.
   */
  private drawSystemBlock(
    x: number,
    width: number,
    staffTopY: number,
    text: string,
    extraTopClearance: number = 0,
  ): void {
    const ls = this.config.staffLineSpacing;
    this.ctx.save();

    const isJazz = this.config.musicFont === 'Jazz';
    const fontFamily = isJazz ? '"Patrick Hand", cursive' : 'serif';
    const fontSize = ls * 1.05;
    const lineHeight = fontSize * 1.35;
    const padding = ls * 0.8;

    this.ctx.font = `italic ${fontSize}px ${fontFamily}`;
    const maxTextWidth = width - padding * 2;

    // Word-wrap each paragraph (respecting explicit newlines) to the box width.
    const lines: string[] = [];

    for (const paragraph of text.split('\n')) {
      if (paragraph === '') {
        lines.push('');
        continue;
      }

      const words = paragraph.split(/\s+/);
      let currentLine = '';

      for (const word of words) {
        const testLine = currentLine ? currentLine + ' ' + word : word;

        if (this.ctx.measureText(testLine).width > maxTextWidth && currentLine) {
          lines.push(currentLine);
          currentLine = word;
        } else {
          currentLine = testLine;
        }
      }
      if (currentLine) lines.push(currentLine);
    }

    const boxHeight = padding * 2 + lines.length * lineHeight;
    const boxBottom = staffTopY - 2 * ls - ls * 1.0 - extraTopClearance;
    const boxTop = boxBottom - boxHeight;

    this.ctx.fillStyle = this.fgColor;
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'alphabetic';

    let ty = boxTop + padding + fontSize * 0.85;

    for (const line of lines) {
      this.ctx.fillText(line, x + padding, ty);
      ty += lineHeight;
    }

    this.ctx.restore();
  }

  /** Draws the instruction and returns the top of the space it took. */
  private drawStaffText(
    x: number,
    staffTopY: number,
    text: string,
    measureLayout?: MeasureLayout,
    ceilingY?: number,
  ): number {
    const ls = this.staffLs;
    this.ctx.save();

    const isJazz = this.config.musicFont === 'Jazz';
    const fontFamily = isJazz ? '"Patrick Hand", cursive' : 'serif';
    const fontSize = ls * 1.2;
    this.ctx.font = `italic ${fontSize}px ${fontFamily}`;
    this.ctx.fillStyle = this.fgColor;

    let yPos = this.aboveNotationY(staffTopY, measureLayout);
    if (ceilingY !== undefined) yPos = Math.min(yPos, ceilingY);
    this.ctx.fillText(text, x, yPos);

    this.ctx.restore();
    return yPos - fontSize;
  }

  /** Draws the directions and returns the top of the space they took. */
  /**
   * Which end of its bar a navigation instruction belongs to.
   *
   * A sign the player jumps *to* — segno, coda — marks the start of its bar; an instruction to
   * jump *from* — D.C., D.S., To Coda, Fine — is read at the end of the bar it interrupts, and
   * is written above the closing barline (Gould p. 240). Drawing both at the bar's left edge
   * put "To Coda" four beats before the point it actually applies.
   */
  private roadmapAlignment(directions: string[]): 'left' | 'right' {
    return directions.some((dir) =>
      /d\.?\s*[cs]\.?|dal segno|da capo|to coda|al coda|fine/i.test(dir),
    )
      ? 'right'
      : 'left';
  }

  /** How wide a run of navigation instructions will be drawn, without drawing them. */
  private measureRoadmapWidth(directions: string[]): number {
    const ls = this.staffLs;
    const itemGap = ls * 0.8;
    let total = 0;

    for (const dir of directions) {
      const norm = dir.trim();
      const lower = norm.toLowerCase();

      if (lower === 'segno' || lower === '\u{1D10B}' || lower === '\u{1D10B} segno') {
        total += segnoWidth(ls) + itemGap;
        continue;
      }
      if (lower === 'coda' || lower === '\u{1D10C}' || lower === '\u{1D10C} coda') {
        total += codaWidth(ls) + itemGap;
        continue;
      }
      if (lower.includes('\u{1D10B}') || lower.includes('segno'))
        total += segnoWidth(ls) + ls * 0.4;
      if (lower.includes('\u{1D10C}') && !lower.includes('segno'))
        total += codaWidth(ls) + ls * 0.4;

      const cleanText = norm.replace(/[\u{1D10B}\u{1D10C}]/gu, '').trim();

      if (
        cleanText.length > 0 &&
        cleanText.toLowerCase() !== 'segno' &&
        cleanText.toLowerCase() !== 'coda'
      ) {
        total += this.measureAboveStaffText(cleanText, ls * 1.35, 'bold italic') + itemGap;
      }
    }

    return total;
  }

  private drawRoadmapDirections(
    x: number,
    staffTopY: number,
    directions: string[],
    measureLayout?: MeasureLayout,
    ceilingY?: number,
  ): number {
    const ls = this.staffLs;
    const isJazz = this.config.musicFont === 'Jazz';
    const fontFamily = isJazz ? '"Patrick Hand", cursive' : 'serif';
    const fontSize = ls * 1.35;
    const defaultYOffset = this.config.aboveStaffMarkYOffset ?? ls * 6.0;

    let highestNotationY = staffTopY - defaultYOffset;

    if (measureLayout) {
      for (const nl of measureLayout.noteLayouts) {
        if (nl.stemTopY !== undefined && nl.stemTopY - ls * 1.5 < highestNotationY) {
          highestNotationY = nl.stemTopY - ls * 1.5;
        }
        for (const nh of nl.noteheadLayouts) {
          if (nh.y - ls * 1.8 < highestNotationY) {
            highestNotationY = nh.y - ls * 1.8;
          }
        }

        const firstNote = nl.noteSet.notes[0];

        if (firstNote?.chord) {
          const chordTop = staffTopY - ls * 6.0;

          if (chordTop < highestNotationY) highestNotationY = chordTop;
        }
        if (firstNote?.fretboardDiagram) {
          const diagTop = staffTopY - ls * 10.0;

          if (diagTop < highestNotationY) highestNotationY = diagTop;
        }
      }
    }

    const hasSign = directions.some((d) => /segno|coda|𝄋|𝄌/i.test(d));
    const yPos = ceilingY !== undefined ? ceilingY : highestNotationY;
    const textY = hasSign ? yPos + ls * 0.3 : yPos - ls * 0.2;

    let currentX = x;
    const itemGap = ls * 0.8;

    for (const dir of directions) {
      const norm = dir.trim();
      const lower = norm.toLowerCase();

      // Standalone Segno
      if (lower === 'segno' || lower === '𝄋' || lower === '𝄋 segno') {
        const glyphWidth = drawSegno(this.ctx, currentX, yPos, ls, this.fgColor);
        currentX += glyphWidth + itemGap;
        continue;
      }

      // Standalone Coda
      if (lower === 'coda' || lower === '𝄌' || lower === '𝄌 coda') {
        const glyphWidth = drawCoda(this.ctx, currentX, yPos, ls, this.fgColor);
        currentX += glyphWidth + itemGap;
        continue;
      }

      // Composite text / with symbol
      this.ctx.save();
      this.ctx.font = `bold italic ${fontSize}px ${fontFamily}`;
      this.ctx.fillStyle = this.fgColor;
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'alphabetic';

      if (lower.includes('𝄋') || lower.includes('segno')) {
        const gw = drawSegno(this.ctx, currentX, yPos, ls, this.fgColor);
        currentX += gw + ls * 0.4;
      }
      if (lower.includes('𝄌') && !lower.includes('segno')) {
        const gw = drawCoda(this.ctx, currentX, yPos, ls, this.fgColor);
        currentX += gw + ls * 0.4;
      }

      const cleanText = norm.replace(/[𝄋𝄌]/gu, '').trim();

      if (
        cleanText.length > 0 &&
        cleanText.toLowerCase() !== 'segno' &&
        cleanText.toLowerCase() !== 'coda'
      ) {
        this.ctx.fillText(cleanText, currentX, textY);
        const textWidth = this.ctx.measureText(cleanText).width;
        currentX += textWidth + itemGap;
      }
      this.ctx.restore();
    }

    return hasSign ? yPos - (ls * ROADMAP_SIGN_SPACES) / 2 : yPos - ls * 1.35;
  }

  /**
   * Beam groups whose notes are spread over more than one staff of a system.
   *
   * The per-staff pass has to leave these alone — it only sees its own share of the group, and
   * drawing that would put a partial beam under three of the four notes. They are drawn once,
   * whole, by {@link drawCrossStaffBeams}.
   */
  /**
   * How much of the gap between two staves a cross-staff passage actually takes.
   *
   * `crossStaffBeamBand` answers this for the beam alone, which is only the middle of it: the
   * stems run from that beam out to noteheads on both staves, and on a written-out arpeggio
   * those noteheads sit right against the staff they belong to. So the beam clears the
   * dynamics while the stems hanging off it do not — two hairpins in the corpus were each
   * drawn through five of them.
   *
   * Measured from the notes themselves, so it is the real extent rather than an allowance.
   * `null` when no beam group on this part spans both staves.
   */
  private crossStaffOccupiedBand(
    systemLayout: StaffSystemLayout,
    partIndex: number,
  ): { top: number; bottom: number } | null {
    const groups = this.crossStaffBeamGroups(systemLayout);
    if (groups.size === 0) return null;

    let top = Infinity;
    let bottom = -Infinity;

    for (const staffLayout of systemLayout.staffLayouts) {
      if (staffLayout.partIndex !== partIndex) continue;

      for (const measureLayout of staffLayout.measureLayouts) {
        for (const nl of measureLayout.noteLayouts) {
          const group = nl.noteSet.beamGroup;
          if (group === undefined || !groups.has(group)) continue;

          for (const nh of nl.noteheadLayouts) {
            top = Math.min(top, nh.y);
            bottom = Math.max(bottom, nh.y);
          }
        }
      }
    }

    if (!Number.isFinite(top)) return null;

    const siblings = systemLayout.staffLayouts.filter((s) => s.partIndex === partIndex);
    const beam =
      siblings.length === 2
        ? this.noteRenderer.crossStaffBeamBand(siblings[0].y, siblings[1].y)
        : { top, bottom };

    return { top: Math.min(top, beam.top), bottom: Math.max(bottom, beam.bottom) };
  }

  /**
   * Give each note of a beam spanning two staves the stem it will be drawn with, before the
   * notes are drawn.
   *
   * The beam is set between the staves, so the upper staff's notes stem down to it and the lower
   * staff's up (`drawBeamGroup`'s `stemDirOf`) — but that is decided when the beam is drawn, after
   * the notes and the marks on them. Each note was laid out with the group's single direction,
   * so for one staff its staccato went on the stem side: Albéniz's *Asturias* had every
   * left-hand dot halfway up the stem, under the beam.
   */
  private settleCrossStaffStems(systemLayout: StaffSystemLayout): void {
    const groups = this.crossStaffBeamGroups(systemLayout);
    if (groups.size === 0) return;

    const ls = this.staffLs;
    const members = new Map<string, NoteLayout[]>();

    systemLayout.staffLayouts.forEach((staffLayout) => {
      for (const ml of staffLayout.measureLayouts) {
        for (const nl of ml.noteLayouts) {
          const group = nl.noteSet.beamGroup;
          if (group === undefined || !groups.has(group) || nl.noteSet.isRest) continue;
          const key = `${ml.measureIndex}:${group}`;
          if (!members.has(key)) members.set(key, []);
          members.get(key)!.push(nl);
        }
      }
    });

    const middleOf = (nl: NoteLayout): number => {
      const nh = nl.noteheadLayouts[0];
      return nh ? nh.y + (nh.staffPosition * ls) / 2 : nl.y;
    };

    for (const notes of members.values()) {
      const middles = notes.map(middleOf);
      const upper = Math.min(...middles);
      const lower = Math.max(...middles);
      if (lower - upper <= ls * 4) continue;

      notes.forEach((nl, i) => {
        const direction =
          middles[i] - upper < lower - middles[i] ? StemDirection.Down : StemDirection.Up;
        if (nl.stemDirection === direction || nl.noteheadLayouts.length === 0) return;

        const ys = nl.noteheadLayouts.map((nh) => nh.y);
        const top = Math.min(...ys);
        const bottom = Math.max(...ys);
        const side = direction === StemDirection.Up ? 1 : -1;

        nl.stemDirection = direction;
        nl.stemX = nl.x + side * ls * this.config.stemXOffset;
        // The head end of the stem at the head; the beam end is set when the beam is drawn.
        if (direction === StemDirection.Up) {
          nl.stemBottomY = bottom;
          nl.stemTopY = top - ls * 3.5;
        } else {
          nl.stemTopY = top;
          nl.stemBottomY = bottom + ls * 3.5;

          const stemLeft = nl.stemX - (this.config.stemWidth * ls) / 2;
          let maxOverflow = 0;

          for (const nh of nl.noteheadLayouts) {
            if (nh.accidentalX !== undefined) {
              const sign = nh.resolvedAccidental ?? nh.note.accidental;
              const adv = sign ? accidentalAdvanceSpaces(sign) : undefined;
              const halfWidth = ((adv ?? 0.8) / 2) * ls;
              const rightEdge = nh.accidentalX + halfWidth;
              const targetRight = stemLeft - ls * 0.15;

              if (rightEdge > targetRight) {
                maxOverflow = Math.max(maxOverflow, rightEdge - targetRight);
              }
            }
          }
          if (maxOverflow > 0) {
            for (const nh of nl.noteheadLayouts) {
              if (nh.accidentalX !== undefined) {
                nh.accidentalX -= maxOverflow;
              }
            }
          }
        }
      });
    }
  }

  private crossStaffBeamGroups(systemLayout: StaffSystemLayout): Set<number> {
    const cached = crossStaffBeamGroupsCache.get(systemLayout);
    if (cached) return cached;

    const crossStaff = new Set<number>();
    const maxMeasures = Math.max(
      ...systemLayout.staffLayouts.map((sl) => sl.measureLayouts.length),
      0,
    );

    for (let mIdx = 0; mIdx < maxMeasures; mIdx++) {
      const staffPerGroup = new Map<number, Set<number>>();

      systemLayout.staffLayouts.forEach((staffLayout, staffIndex) => {
        const measureLayout = staffLayout.measureLayouts[mIdx];
        if (!measureLayout) return;

        for (const nl of measureLayout.noteLayouts) {
          const group = nl.noteSet.beamGroup;
          if (group === undefined) continue;
          if (!staffPerGroup.has(group)) staffPerGroup.set(group, new Set());
          staffPerGroup.get(group)!.add(staffIndex);
        }
      });

      for (const [group, staves] of staffPerGroup) {
        if (staves.size > 1) crossStaff.add(group);
      }
    }

    crossStaffBeamGroupsCache.set(systemLayout, crossStaff);
    return crossStaff;
  }

  private drawCrossStaffBeams(systemLayout: StaffSystemLayout): void {
    const crossStaff = this.crossStaffBeamGroups(systemLayout);
    if (crossStaff.size === 0) return;

    const maxMeasures = Math.max(
      ...systemLayout.staffLayouts.map((sl) => sl.measureLayouts.length),
      0,
    );

    for (let mIdx = 0; mIdx < maxMeasures; mIdx++) {
      const groups = new Map<number, NoteLayout[]>();

      for (const staffLayout of systemLayout.staffLayouts) {
        const measureLayout = staffLayout.measureLayouts[mIdx];
        if (!measureLayout) continue;

        for (const nl of measureLayout.noteLayouts) {
          const group = nl.noteSet.beamGroup;
          if (group === undefined || !crossStaff.has(group)) continue;
          if (!groups.has(group)) groups.set(group, []);
          groups.get(group)!.push(nl);
        }
      }

      groups.forEach((layouts) => {
        if (layouts.length < 2) return;

        const ordered = [...layouts].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
        this.noteRenderer.drawBeamGroup(ordered, 6.5, undefined, undefined, true);
      });
    }
  }

  /**
   * Collects cross-barline beam groups (*Behind Bars* pp. 161–163) on `staffLayout` where
   * a note in measure `mIdx` carries `crossBarlineBeam: 'start' | true` and continues into
   * measure `mIdx + 1` on the same system.
   */
  private crossBarlineBeamGroups(staffLayout: StaffLayout): {
    skipNotes: Set<NoteLayout>;
    groups: NoteLayout[][];
  } {
    const skipNotes = new Set<NoteLayout>();
    const groups: NoteLayout[][] = [];

    for (let mIdx = 0; mIdx < staffLayout.measureLayouts.length - 1; mIdx++) {
      const currMeasure = staffLayout.measureLayouts[mIdx];
      const nextMeasure = staffLayout.measureLayouts[mIdx + 1];
      if (!currMeasure || !nextMeasure) continue;

      const starters = currMeasure.noteLayouts.filter(
        (nl) => nl.noteSet.crossBarlineBeam === 'start' || nl.noteSet.crossBarlineBeam === true,
      );

      for (const starter of starters) {
        if (skipNotes.has(starter)) continue;
        const vIdx = starter.voiceIndex;
        const currVoiceNotes = currMeasure.noteLayouts.filter((nl) => nl.voiceIndex === vIdx);
        const starterGroup = starter.noteSet.beamGroup;

        const leftNotes =
          starterGroup !== undefined
            ? currVoiceNotes.filter((nl) => nl.noteSet.beamGroup === starterGroup)
            : currVoiceNotes.slice(currVoiceNotes.indexOf(starter));

        const nextVoiceNotes = nextMeasure.noteLayouts.filter((nl) => nl.voiceIndex === vIdx);
        if (nextVoiceNotes.length === 0) continue;

        const stopIdx = nextVoiceNotes.findIndex((nl) => nl.noteSet.crossBarlineBeam === 'stop');
        const firstNext = nextVoiceNotes[0];
        const nextGroup = firstNext.noteSet.beamGroup;

        const rightNotes =
          stopIdx !== -1
            ? nextVoiceNotes.slice(0, stopIdx + 1)
            : nextGroup !== undefined
              ? nextVoiceNotes.filter((nl) => nl.noteSet.beamGroup === nextGroup)
              : [firstNext];

        const combined = [...leftNotes, ...rightNotes];

        if (combined.length >= 2) {
          combined.forEach((nl) => skipNotes.add(nl));
          groups.push(combined);
        }
      }
    }

    return { skipNotes, groups };
  }

  private drawCrossBarlineBeams(
    staffLayout: StaffLayout,
    groups: NoteLayout[][],
    dynamicPlacement: DynamicPlacement,
  ): void {
    for (const group of groups) {
      if (group.length < 2) continue;
      this.noteRenderer.drawBeamGroup(
        group,
        staffLayout.lyricsYOffset,
        dynamicPlacement.y,
        undefined,
        false,
      );
    }
  }

  /**
   * Draw grand-staff / cross-staff arpeggio wavy lines (Behind Bars pp. 75–76) spanning
   * across sibling staves of the same part when `Arpeggio.CrossStaff` is set on a chord.
   */
  private drawCrossStaffArpeggios(systemLayout: StaffSystemLayout): void {
    const ls = this.config.staffLineSpacing;
    const maxMeasures = Math.max(
      ...systemLayout.staffLayouts.map((sl) => sl.measureLayouts.length),
      0,
    );

    for (let mIdx = 0; mIdx < maxMeasures; mIdx++) {
      for (let sIdx = 0; sIdx < systemLayout.staffLayouts.length; sIdx++) {
        const staffLayout = systemLayout.staffLayouts[sIdx];
        const siblings = systemLayout.staffLayouts.filter(
          (sl) => sl.partIndex === staffLayout.partIndex && sl !== staffLayout,
        );
        if (siblings.length === 0) continue;

        const measureLayout = staffLayout.measureLayouts[mIdx];
        if (!measureLayout) continue;

        for (const nl of measureLayout.noteLayouts) {
          if (nl.noteSet.notes[0]?.arpeggio !== Arpeggio.CrossStaff) continue;

          let minY =
            nl.noteheadLayouts.length > 0
              ? Math.min(...nl.noteheadLayouts.map((nh) => nh.y))
              : nl.y - ls;
          let maxY =
            nl.noteheadLayouts.length > 0
              ? Math.max(...nl.noteheadLayouts.map((nh) => nh.y))
              : nl.y + ls;

          for (const sib of siblings) {
            const sibMeasure = sib.measureLayouts[mIdx];
            const matching = sibMeasure?.noteLayouts.find(
              (other) => !other.noteSet.isRest && Math.abs(other.x - nl.x) < ls * 1.5,
            );

            if (matching && matching.noteheadLayouts.length > 0) {
              minY = Math.min(minY, ...matching.noteheadLayouts.map((nh) => nh.y));
              maxY = Math.max(maxY, ...matching.noteheadLayouts.map((nh) => nh.y));
            } else {
              minY = Math.min(minY, sib.y - ls * 2);
              maxY = Math.max(maxY, sib.y + ls * 2);
            }
          }

          drawArpeggio(
            this.ctx,
            nl.x - ls * 1.5,
            minY - ls * 0.5,
            maxY + ls * 0.5,
            ls,
            this.fgColor,
            Arpeggio.Normal,
          );
        }
      }
    }
  }

  private drawRehearsalMark(
    x: number,
    staffTopY: number,
    mark: string,
    measureLayout?: MeasureLayout,
    ceilingY?: number,
  ): { width: number; topY: number; height: number } {
    const ls = this.staffLs;
    this.ctx.save();

    const isJazz = this.config.musicFont === 'Jazz';
    const fontFamily = isJazz ? '"Patrick Hand", cursive' : 'serif';
    const fontSize = ls * 1.5;
    this.ctx.font = `bold ${fontSize}px ${fontFamily}`;

    const textMetrics = this.ctx.measureText(mark);
    const textWidth = textMetrics.width;
    const textHeight = fontSize; // Approximate

    const padding = ls * 0.4;
    const boxWidth = Math.max(textWidth + padding * 2, ls * 2);
    const boxHeight = textHeight + padding;

    const boxX = x; // Start of measure — a landmark belongs on its own barline.
    // A rehearsal mark is a navigation landmark — it is meant to be found at a
    // glance — so it sits at the outside of the stack, above the tempo and any
    // words. The box grows downward from boxY, so its *bottom* is what has to
    // clear whatever is already stacked there.
    let boxBottom = this.aboveNotationY(staffTopY, measureLayout);

    if (ceilingY !== undefined) boxBottom = Math.min(boxBottom, ceilingY);
    let boxY = boxBottom - boxHeight;
    boxY = Math.max(boxY, this.config.marginTop);

    // Draw box
    this.ctx.strokeStyle = this.fgColor;
    this.ctx.lineWidth = this.config.markWidth;
    this.ctx.strokeRect(boxX, boxY, boxWidth, boxHeight);

    // Draw text
    this.ctx.fillStyle = this.fgColor;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(mark, boxX + boxWidth / 2, boxY + boxHeight / 2 + 1);

    this.ctx.restore();
    return { width: boxWidth, topY: boxY, height: boxHeight };
  }
}

/**
 * Where a tempo mark at the head of a system starts: over the time signature where the system
 * opens with one (Gould, tempo), and otherwise at the start of the staff. It used to start over
 * the clef whatever followed it.
 */
function openingTempoX(staffLayout: StaffLayout): number {
  const pml = staffLayout.preMeasureLayout;
  const staffStart = staffLayout.x - pml.width;

  return pml.timeSigX !== undefined &&
    pml.preMeasure.timeSignature &&
    !pml.preMeasure.timeSignature.hidden
    ? pml.timeSigX
    : staffStart;
}
