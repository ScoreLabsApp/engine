import { VoltaSpan, formatVoltaNumbers, hasEndRepeat, hasStartRepeat } from '@scorelabs/core';

import { MeasureLayout, StaffLayout } from '../layouts';
import { LayoutConfig, scaleLayoutConfig } from '../layouts/LayoutConfig';
import {
  getClefWidth,
  getKeySignatureWidth,
  midSystemClefOffsets,
  timeSignatureDrawnWidth,
} from '../layouts/LayoutUtils';
import {
  Articulation,
  BarlineStyle,
  Clef,
  Duration,
  KeySignature,
  MetricModulation,
  TimeSignature,
  isSymbolicTimeSignature,
} from '../models/types';
import { VerticalStackEngine } from './VerticalStackEngine';
import {
  clefGlyph,
  drawArticulation,
  drawBass8vaBassaClef,
  drawBassClef,
  drawCClef,
  drawFlag,
  drawKeySignature,
  drawNotehead,
  drawPercussionClef,
  drawTreble8vaBassaClef,
  drawTrebleClef,
  drawTimeSignature as renderTimeSignature,
} from './glyphs';
import { drawSmuflGlyph } from './glyphs/smufl';
import { isMusicFontReady } from './musicFont';

/**
 * Renders staff lines, clefs, and signatures.
 */
/** The staff space a metronome mark's note is drawn in, per pixel of the tempo text. */
const METRONOME_NOTE_SPACE_PER_PX = 0.42;

/** How far a volta's number reaches under its line: drawn from 0.1 spaces down, 0.9 tall. */
const VOLTA_LABEL_DROP_SPACES = 1.0;

export class StaffRenderer {
  /** The score's own layout, kept so `setStaffScale` can always scale from the original. */
  private readonly baseConfig: LayoutConfig;

  constructor(
    private ctx: CanvasRenderingContext2D,
    private config: LayoutConfig,
  ) {
    this.baseConfig = config;
  }

  /**
   * Draw everything that follows at this staff's own size.
   *
   * A staff engraved smaller than the score — a cue staff, an ossia — is not a matter of one
   * smaller number: its noteheads, stems, beams, clef, signatures, note spacing and stroke
   * weights all shrink together. Swapping the whole layout for one scaled to the staff is what
   * makes that true without every measurement below having to know about it.
   *
   * A staff at the score's own size gets the score's own layout object back, unchanged, so the
   * ordinary case is not merely equivalent but identical.
   */
  setStaffScale(scale: number): void {
    this.config = scaleLayoutConfig(this.baseConfig, scale);
  }

  /** Drawn instead of the foreground colour while set — how a selected tempo is shown. */
  inkOverride: string | null = null;

  private get fgColor(): string {
    return this.inkOverride ?? (this.config.theme === 'dark' ? '#f8fafc' : '#000');
  }

  /** How far right the last tempo marking drawn reached, so a click on it can be found. */
  lastTempoRight = 0;

  /**
   * Draw the staff lines (5 horizontal lines)
   */
  drawStaffLines(layout: StaffLayout): void {
    if (this.config.scoreType === 'chordChart') return;
    const { x, y, width } = layout;
    const ls = this.config.staffLineSpacing;

    this.ctx.save();
    this.ctx.strokeStyle = this.fgColor;
    this.ctx.lineWidth = this.config.staffLineWidth;

    // layout.y is middle line
    const startX = x - layout.preMeasureLayout.width;

    const lineCount = layout.staff.lineCount;
    const offset = (lineCount - 1) / 2;

    for (let i = 0; i < lineCount; i++) {
      const lineY = y + (i - offset) * ls;
      this.ctx.beginPath();
      this.ctx.moveTo(startX, lineY);
      this.ctx.lineTo(x + width, lineY);
      this.ctx.stroke();
    }

    this.ctx.restore();
  }

  /**
   * Half the height of a staff, from its middle to its outermost line.
   *
   * Barlines run the height of the staff, and a staff is not always the five lines the
   * geometry used to assume: tablature has six, and percussion can have one. A single-line
   * staff has no height to speak of, so its barline takes a space either side of the line,
   * which is what makes it read as a barline at all (Gould p. 45).
   */
  private staffHalfHeight(layout: StaffLayout): number {
    const lineCount = layout.staff.lineCount;
    return this.config.staffLineSpacing * (lineCount <= 1 ? 1 : (lineCount - 1) / 2);
  }

  /**
   * How far from a staff's middle the two dots of a repeat sign sit.
   *
   * On the usual five lines they take the spaces either side of the middle line (Gould
   * p. 232). A staff with an even number of lines has a middle *space* rather than a middle
   * line, so the dots take the next space out on each side and the pair still reads as
   * centred; a one-line staff puts them immediately above and below its line.
   */
  private repeatDotOffset(layout: StaffLayout): number {
    const lineCount = layout.staff.lineCount;
    if (lineCount <= 1) return this.config.staffLineSpacing * 0.5;
    return this.config.staffLineSpacing * (lineCount % 2 === 1 ? 0.5 : 1);
  }

  /**
   * Draw the clef
   */
  drawClef(layout: StaffLayout, x: number): number {
    if (this.config.scoreType === 'chordChart') return 0;
    if (!layout.preMeasureLayout.preMeasure.clef) return 0;
    const clef = layout.preMeasureLayout.preMeasure.clef;
    this.drawClefAt(x, layout.y, clef);
    return getClefWidth(clef, this.config);
  }

  /**
   * Draw a clef at a specific position
   */
  drawClefAt(x: number, y: number, clef: Clef, scaleFactor: number = 1.0): void {
    if (this.config.scoreType === 'chordChart') return;
    const middleY = y;
    const ls = this.config.staffLineSpacing;

    // The engraved clef, hung from the staff line it names rather than positioned by a
    // per-clef vertical fudge. Scaling is the font's too: a SMuFL clef is already cut to its
    // conventional height, so `scaleFactor` only carries the caller's own reduction.
    const mapped = isMusicFontReady() ? clefGlyph(clef) : undefined;

    if (mapped) {
      drawSmuflGlyph(
        this.ctx,
        mapped.glyph,
        x,
        middleY + mapped.lineOffset * ls * scaleFactor,
        ls * scaleFactor,
        { color: this.fgColor },
      );
      return;
    }

    switch (clef) {
      case Clef.Treble:
      case Clef.Treble8vaAlta:
      case Clef.Treble15maAlta:
        drawTrebleClef(
          this.ctx,
          x,
          middleY,
          ls,
          this.config.trebleClefYOffset,
          this.config.trebleClefScale * scaleFactor,
          this.fgColor,
        );
        if (clef === Clef.Treble8vaAlta || clef === Clef.Treble15maAlta) {
          this.ctx.save();
          this.ctx.fillStyle = this.fgColor;
          this.ctx.font = `bold italic ${ls * 1.0 * scaleFactor}px serif`;
          this.ctx.textAlign = 'center';
          this.ctx.fillText(
            clef === Clef.Treble15maAlta ? '15' : '8',
            x + ls * 1.2 * scaleFactor,
            middleY - ls * 3.8 * scaleFactor,
          );
          this.ctx.restore();
        }
        break;
      case Clef.FrenchViolin:
        drawTrebleClef(
          this.ctx,
          x,
          middleY + ls * scaleFactor,
          ls,
          this.config.trebleClefYOffset,
          this.config.trebleClefScale * scaleFactor,
          this.fgColor,
        );
        break;
      case Clef.Treble8vaBassa:
        drawTreble8vaBassaClef(
          this.ctx,
          x,
          middleY,
          ls,
          this.config.trebleClefYOffset,
          this.config.trebleClefScale * scaleFactor,
          this.fgColor,
        );
        break;
      case Clef.Bass:
      case Clef.Bass8vaAlta:
      case Clef.Bass15maBassa:
        drawBassClef(
          this.ctx,
          x,
          middleY,
          ls,
          this.config.bassClefYOffset,
          this.config.bassClefScale * scaleFactor,
          this.fgColor,
        );
        if (clef === Clef.Bass8vaAlta || clef === Clef.Bass15maBassa) {
          this.ctx.save();
          this.ctx.fillStyle = this.fgColor;
          this.ctx.font = `bold italic ${ls * 1.0 * scaleFactor}px serif`;
          this.ctx.textAlign = 'center';
          this.ctx.fillText(
            clef === Clef.Bass15maBassa ? '15' : '8',
            x + ls * 1.0 * scaleFactor,
            middleY + (clef === Clef.Bass8vaAlta ? -ls * 2.5 : ls * 3.0) * scaleFactor,
          );
          this.ctx.restore();
        }
        break;
      case Clef.Bass8vaBassa:
        drawBass8vaBassaClef(
          this.ctx,
          x,
          middleY,
          ls,
          this.config.bassClefYOffset,
          this.config.bassClefScale * scaleFactor,
          this.fgColor,
        );
        break;
      case Clef.Soprano:
        drawCClef(this.ctx, x, middleY, ls, -4, scaleFactor, this.fgColor);
        break;
      case Clef.MezzoSoprano:
        drawCClef(this.ctx, x, middleY, ls, -2, scaleFactor, this.fgColor);
        break;
      case Clef.Alto:
        drawCClef(this.ctx, x, middleY, ls, 0, scaleFactor, this.fgColor);
        break;
      case Clef.Tenor:
        drawCClef(this.ctx, x, middleY, ls, 2, scaleFactor, this.fgColor);
        break;
      case Clef.Baritone:
        drawCClef(this.ctx, x, middleY, ls, 4, scaleFactor, this.fgColor);
        break;
      case Clef.Percussion:
        drawPercussionClef(this.ctx, x, middleY, ls, scaleFactor, this.fgColor);
        break;
      case Clef.Tab:
        this.drawTabClef(x, middleY, 5, scaleFactor);
        break;
    }
  }

  private drawTabClef(
    x: number,
    middleY: number,
    lineCount: number,
    scaleFactor: number = 1.0,
  ): void {
    const ls = this.config.staffLineSpacing;
    const offset = (lineCount - 1) / 2;

    this.ctx.save();
    this.ctx.font = `bold ${ls * 1.5 * scaleFactor}px sans-serif`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillStyle = this.fgColor;

    const topY = middleY - offset * ls * scaleFactor;
    const bottomY = middleY + offset * ls * scaleFactor;
    const height = bottomY - topY;

    // Draw T A B vertically
    this.ctx.fillText('T', x + 10 * scaleFactor, topY + height * 0.2);
    this.ctx.fillText('A', x + 10 * scaleFactor, topY + height * 0.5);
    this.ctx.fillText('B', x + 10 * scaleFactor, topY + height * 0.8);

    this.ctx.restore();
  }

  /**
   * Draw time signature
   */
  drawTimeSignature(layout: StaffLayout, x: number, timeSignature: TimeSignature): number {
    if (timeSignature.hidden) return 0;
    const middleY = layout.y;

    // `x` is the left edge of the slot the layout reserved — `PreMeasureLayout` sets it and
    // then advances by the width — but a time signature is drawn centred, so it has to be
    // moved in by half its own width. Without that it hugged the clef and left the gap on its
    // right: 1.8 staff spaces before it against 3.4 after, in a slot meant to hold it evenly.
    const halfWidth = timeSignatureDrawnWidth(timeSignature, this.config.staffLineSpacing) / 2;

    renderTimeSignature(
      this.ctx,
      x + halfWidth,
      middleY,
      timeSignature.beats,
      timeSignature.beatType,
      this.config.staffLineSpacing,
      this.config.musicFont,
      timeSignature.symbol,
      this.config.timeSignatureYOffset,
      1.0,
      timeSignature.beatGroups,
      this.fgColor,
      timeSignature.alternating,
    );

    const isSymbol = isSymbolicTimeSignature(timeSignature);
    const drawnWidth = timeSignatureDrawnWidth(timeSignature, this.config.staffLineSpacing);
    const tsWidth = Math.max((isSymbol ? 2.5 : 3.5) * this.config.staffLineSpacing, drawnWidth);
    return tsWidth;
  }

  /**
   * Draw key signature
   */
  drawKeySignature(layout: StaffLayout, x: number, keySignature: KeySignature): number {
    const middleY = layout.y;
    // Set only when this system opens on a key change, and then the naturals that cancel the
    // old key are drawn ahead of the new one.
    const cancelKey = layout.preMeasureLayout.preMeasure.cancelKeySignature ?? 0;

    drawKeySignature(
      this.ctx,
      x,
      middleY,
      keySignature,
      layout.preMeasureLayout.preMeasure.clef || Clef.Treble,
      this.config.staffLineSpacing,
      1.0,
      cancelKey,
      this.config.keySignatureStepWidth,
      this.fgColor,
    );

    return getKeySignatureWidth(keySignature, this.config, undefined, 1.0, cancelKey);
  }

  /**
   * Draw pre-measure content
   */
  drawPreMeasure(layout: StaffLayout): void {
    const pml = layout.preMeasureLayout;

    if (pml.clefX !== undefined && pml.preMeasure.clef) {
      this.drawClef(layout, pml.clefX);
    }

    if (pml.keySigX !== undefined && pml.preMeasure.keySignature) {
      this.drawKeySignature(layout, pml.keySigX, pml.preMeasure.keySignature);
    }

    if (pml.timeSigX !== undefined && pml.preMeasure.timeSignature) {
      this.drawTimeSignature(layout, pml.timeSigX, pml.preMeasure.timeSignature);
    }
  }

  /**
   * Draw key signature at a specific X position
   */
  drawKeySignatureAt(
    x: number,
    y: number,
    key: number | KeySignature,
    clef: Clef,
    scaleFactor: number = 1.0,
    cancelKey: number | KeySignature = 0,
  ): void {
    // A courtesy or mid-score key change, which a chord chart leaves out like the opening one.
    if (this.config.scoreType === 'chordChart') return;
    drawKeySignature(
      this.ctx,
      x,
      y,
      key,
      clef,
      this.config.staffLineSpacing,
      scaleFactor,
      cancelKey,
      this.config.keySignatureStepWidth,
      this.fgColor,
    );
  }

  /**
   * Draw time signature at a specific X position
   */
  drawTimeSignatureAt(
    x: number,
    y: number,
    beats: number,
    beatType: number,
    symbol?: 'common' | 'cut' | 'normal',
    scaleFactor: number = 1.0,
    beatGroups?: number[],
    alternating?: { beats: number; beatType: number },
  ): void {
    renderTimeSignature(
      this.ctx,
      x,
      y,
      beats,
      beatType,
      this.config.staffLineSpacing,
      this.config.musicFont,
      symbol,
      this.config.timeSignatureYOffset,
      scaleFactor,
      beatGroups,
      this.fgColor,
      alternating,
    );
  }

  /**
   * Draw barlines for the entire staff system, spanning across all staves.
   */
  drawSystemBarlines(
    staffLayouts: StaffLayout[],
    totalMeasures?: number,
    /**
     * Part indices whose barlines run through the gaps between them — each a staff group with
     * `barlinesThrough`, as an orchestral score joins a family's. The flag was stored, offered
     * in the editor and imported, and never drawn.
     */
    joinedParts: Set<number>[] = [],
  ): void {
    if (staffLayouts.length === 0) return;

    this.ctx.save();
    this.ctx.strokeStyle = this.fgColor;

    if (this.config.mensurstrich && staffLayouts.length > 1) {
      // Mensurstrich (Behind Bars p. 221): barlines are drawn in the spaces *between* staves
      // rather than crossing through the five staff lines.
      const firstStaff = staffLayouts[0];

      for (let sIdx = 0; sIdx < staffLayouts.length - 1; sIdx++) {
        const upper = staffLayouts[sIdx];
        const lower = staffLayouts[sIdx + 1];
        const gapTopY = upper.y + this.staffHalfHeight(upper);
        const gapBottomY = lower.y - this.staffHalfHeight(lower);
        if (gapBottomY <= gapTopY) continue;
        const firstML = firstStaff.measureLayouts[0];

        if (firstML && hasStartRepeat(firstML.metadata?.repeats)) {
          this.drawRepeatBarline([upper, lower], 'start', firstStaff.x);
        }
        for (let i = 0; i < firstStaff.measureLayouts.length; i++) {
          this.drawMeasureBarlines([upper, lower], i, gapTopY, gapBottomY, totalMeasures);
        }
      }
      this.ctx.restore();
      return;
    }

    if (this.config.connectBarlines) {
      // Connect across ALL staves
      const firstStaff = staffLayouts[0];
      const lastStaff = staffLayouts[staffLayouts.length - 1];
      const topY = firstStaff.y - this.staffHalfHeight(firstStaff);
      const bottomY = lastStaff.y + this.staffHalfHeight(lastStaff);

      // Draw start barline if needed
      const firstML = firstStaff.measureLayouts[0];

      if (firstML && hasStartRepeat(firstML.metadata?.repeats)) {
        this.drawRepeatBarline(staffLayouts, 'start', firstStaff.x);
      }

      // Draw barlines for each measure across all staves
      for (let i = 0; i < firstStaff.measureLayouts.length; i++) {
        this.drawMeasureBarlines(staffLayouts, i, topY, bottomY, totalMeasures);
      }
    } else {
      // Connect only within parts (default behavior, e.g., for piano)
      const partGroups = new Map<number, StaffLayout[]>();

      // A part runs on from the one above it when a joined group holds both.
      let runKey = -1;
      let previousPart: number | undefined;

      for (const sl of staffLayouts) {
        if (sl.partIndex !== previousPart) {
          const joined =
            previousPart !== undefined &&
            joinedParts.some((set) => set.has(sl.partIndex) && set.has(previousPart!));
          if (!joined) runKey = sl.partIndex;
          previousPart = sl.partIndex;
        }
        if (!partGroups.has(runKey)) partGroups.set(runKey, []);
        partGroups.get(runKey)!.push(sl);
      }

      for (const group of partGroups.values()) {
        // For a 3-staff keyboard/organ part (Behind Bars pp. 316, 344–346), barlines connect
        // the two manual staves together and are drawn separately on the pedal staff.
        const subGroups: StaffLayout[][] =
          group.length === 3 && group.every((g) => g.partIndex === group[0].partIndex)
            ? [[group[0], group[1]], [group[2]]]
            : [group];

        for (const subGroup of subGroups) {
          const firstStaff = subGroup[0];
          const lastStaff = subGroup[subGroup.length - 1];
          const topY = firstStaff.y - this.staffHalfHeight(firstStaff);
          const bottomY = lastStaff.y + this.staffHalfHeight(lastStaff);

          // Draw start barline if needed
          const firstML = firstStaff.measureLayouts[0];

          if (firstML && hasStartRepeat(firstML.metadata?.repeats)) {
            this.drawRepeatBarline(subGroup, 'start', firstStaff.x);
          }

          // Draw barlines for each measure in this group
          for (let i = 0; i < firstStaff.measureLayouts.length; i++) {
            this.drawMeasureBarlines(subGroup, i, topY, bottomY, totalMeasures);
          }
        }
      }
    }

    this.ctx.restore();
  }

  /**
   * Draw a fermata over every barline in this system that carries one.
   *
   * A fermata on a barline holds the *silence* at the end of a section, not the last note
   * before it (Gould p. 240), so it belongs over the barline rather than over any note. It
   * takes its turn in the stack like every other above-staff mark: drawn at a fixed height it
   * would land on a repeat ending's bracket or the words above the bar.
   */
  drawSystemBarlineFermatas(topStaff: StaffLayout, engine?: VerticalStackEngine): void {
    const ls = this.config.staffLineSpacing;

    for (const ml of topStaff.measureLayouts) {
      const fermata = ml.metadata?.barlineFermata;
      if (!fermata) continue;

      const below = fermata.placement === 'below';
      const x = ml.x + ml.width - (ml.courtesyConfig?.totalWidth ?? 0);
      const height = ls * 1.6;
      const ideal = below ? topStaff.y + ls * 3.5 : topStaff.y - ls * 3.5;
      const y = engine
        ? engine.getTopmostY(
            x - ls * 1.2,
            x + ls * 1.2,
            ideal,
            height,
            below ? 'below' : 'above',
            'fermata',
            ls * 0.4,
          )
        : ideal;

      drawArticulation(
        this.ctx,
        x,
        y,
        Articulation.Fermata,
        below ? 'up' : 'down',
        ls,
        this.fgColor,
        this.config.musicFont,
      );

      engine?.registerOccupancy(
        x - ls * 1.2,
        x + ls * 1.2,
        below ? y : y - height,
        below ? y + height : y,
        'fermata',
      );
    }
  }

  /**
   * Draw the play count above every repeat this system closes.
   *
   * Only a count above two says anything: `:||` already means "play it twice". It belongs
   * just left of the sign it annotates, and outside whatever else stands over that bar — a
   * repeat ending's bracket in particular, which is exactly where it used to be drawn.
   */
  drawSystemPlayCounts(topStaff: StaffLayout, engine?: VerticalStackEngine): void {
    const ls = this.config.staffLineSpacing;

    for (const ml of topStaff.measureLayouts) {
      const playCount = ml.metadata?.repeats?.find((r) => r.type === 'end')?.times;
      if (playCount === undefined || playCount <= 2) continue;

      const text = `\u00D7${playCount}`;

      this.ctx.save();
      this.ctx.fillStyle = this.fgColor;
      this.ctx.font = `italic ${ls * 1.4}px serif`;
      this.ctx.textAlign = 'right';
      this.ctx.textBaseline = 'alphabetic';

      const right = ml.x + ml.width - (ml.courtesyConfig?.totalWidth ?? 0) - ls * 0.4;
      const width = this.ctx.measureText(text).width;
      const y = engine
        ? engine.getTopmostY(
            right - width,
            right,
            topStaff.y - ls * 3.2,
            ls * 1.4,
            'above',
            'roadmap',
            ls * 0.4,
          )
        : topStaff.y - ls * 3.2;

      this.ctx.fillText(text, right, y);
      this.ctx.restore();

      engine?.registerOccupancy(right - width, right, y - ls * 1.4, y, 'roadmap');
    }
  }

  /**
   * Draw every volta bracket in this system, all at one height.
   *
   * A repeat ending is the outermost sign above a system and adjacent endings must line up, so
   * the height is the deepest clearance any of them needs and it is taken from the staff's own
   * stack engine — after the notes, their marks, the words and the rehearsal letters have all
   * claimed their space. It used to come from `getMeasureTopContentY`, which re-derived the
   * above-staff height from the model and knew about only some of what ends up there.
   *
   * The brackets come in as spans (see `voltaSpans`) rather than as per-bar markers, because
   * a bracket is a span: a three-bar ending marks only its first and last bar, and drawing a
   * bracket per marked bar left the bars between them bare. A span crossing a system break is
   * drawn here as the part of it this system holds, with hooks only where the ending itself
   * begins and ends.
   */
  drawSystemVoltas(
    topStaff: StaffLayout,
    spans: readonly VoltaSpan[],
    engine?: VerticalStackEngine,
  ): void {
    const ls = this.config.staffLineSpacing;

    const segments = spans
      .map((span) => {
        const covered = topStaff.measureLayouts.filter(
          (ml) => ml.measureIndex >= span.start && ml.measureIndex <= span.end,
        );

        if (covered.length === 0) return undefined;

        const first = covered[0];
        const last = covered[covered.length - 1];

        return {
          x: first.x,
          // The bracket stops at the barline. A courtesy signature is drawn past it, in the
          // width the bar reserves for the next system's clef and key.
          endX: last.x + last.width - (last.courtesyConfig?.totalWidth ?? 0),
          below: span.placement === 'below',
          hookLeft: first.measureIndex === span.start,
          hookRight: last.measureIndex === span.end && span.closed,
          // Restated at the head of every system the ending runs across (Gould p. 237); a
          // continuation has no left hook, so the two never read as separate endings.
          label: formatVoltaNumbers(span.numbers),
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== undefined);

    if (segments.length === 0) return;

    let y = topStaff.y - 4 * ls; // Fallback: standard 4-staff-space offset

    if (engine) {
      for (const segment of segments) {
        if (segment.below) continue;
        y = Math.min(
          y,
          engine.getTopmostY(segment.x, segment.endX, y, ls * 1.5, 'above', 'volta', ls * 0.5),
        );

        // The number hangs a space under the line, inside the hook, and has to clear what is
        // under it too: placed by its line alone, a first ending's "1." was set on the `f`
        // under it (Gould p. 237: the bracket stands clear above the music).
        if (segment.label) {
          this.ctx.save();
          this.ctx.font = this.voltaFont(ls);
          const labelRight = segment.x + ls * 0.45 + this.ctx.measureText(segment.label).width;
          this.ctx.restore();
          const labelBottom = engine.getTopmostY(
            segment.x,
            labelRight + ls * 0.2,
            y + ls * VOLTA_LABEL_DROP_SPACES,
            ls,
            'above',
            'volta',
            ls * 0.3,
          );
          y = Math.min(y, labelBottom - ls * VOLTA_LABEL_DROP_SPACES);
        }
      }
    }

    for (const segment of segments) {
      this.drawVolta(topStaff, segment, y);
      if (!segment.below) {
        engine?.registerOccupancy(segment.x, segment.endX, y - ls * 1.5, y, 'volta');
      }
    }
  }

  private drawMeasureBarlines(
    staffLayouts: StaffLayout[],
    measureIndex: number,
    topY: number,
    bottomY: number,
    totalMeasures?: number,
  ): void {
    const firstStaff = staffLayouts[0];
    const ml = firstStaff.measureLayouts[measureIndex];
    const courtesyWidth = ml.courtesyConfig?.totalWidth || 0;
    const nextML = firstStaff.measureLayouts[measureIndex + 1];

    // Check for repeats at the end of this measure or start of next
    const hasEnd = hasEndRepeat(ml.metadata?.repeats);
    const hasNextStart = nextML && hasStartRepeat(nextML.metadata?.repeats);

    // A clef change at this barline is drawn before it, so the line moves past the widest
    // clef any staff joined by it carries — see `midSystemClefOffsets`.
    const clefShift =
      nextML && !hasNextStart
        ? Math.max(
            0,
            ...staffLayouts.map((sl) => {
              const clef = sl.measureLayouts[measureIndex + 1]?.measure.clef;
              return clef ? midSystemClefOffsets(clef, this.config).barlineX : 0;
            }),
          )
        : 0;
    const x = ml.x + ml.width - courtesyWidth + clefShift;

    // The play count is not drawn here — it is an above-staff mark and has to take its turn
    // in the stack, or it lands on the repeat ending's bracket. See `drawSystemPlayCounts`.

    if (hasEnd && hasNextStart) {
      // Both end and start repeats at the same barline position
      this.drawRepeatBarline(staffLayouts, 'end', x);
      this.drawRepeatBarline(staffLayouts, 'start', x);
    } else if (hasEnd) {
      this.drawRepeatBarline(staffLayouts, 'end', x);
    } else if (hasNextStart) {
      this.drawRepeatBarline(staffLayouts, 'start', x);
    } else {
      // Handle explicit barline styles or finish
      const style = ml.measure.barlineStyle || BarlineStyle.Regular;
      const isLastMeasure = totalMeasures !== undefined && ml.measureNumber === totalMeasures;

      // The last measure closes with a final barline by default, but an
      // explicit style set on it (e.g. a hidden barline) always wins.
      const effectiveStyle =
        isLastMeasure && style === BarlineStyle.Regular ? BarlineStyle.Final : style;

      if (effectiveStyle !== BarlineStyle.None) {
        if (effectiveStyle !== BarlineStyle.Regular) {
          this.drawBarline(x, topY, bottomY, effectiveStyle);
        } else {
          // Regular barline
          this.ctx.beginPath();
          this.ctx.lineWidth = this.config.barlineWidth;
          this.ctx.moveTo(x, topY);
          this.ctx.lineTo(x, bottomY);
          this.ctx.stroke();
        }
      }
    }

    // The volta bracket is not drawn here. It is the outermost sign above a system, so it has
    // to be placed after everything it must clear — see `drawSystemVoltas`.

    // Draw layout break indicators if enabled (Edit Mode)
    if (this.config.showLayoutBreaks) {
      if (ml.metadata?.pageBreak) {
        this.drawPageBreakIndicator(x, topY);
      } else if (ml.metadata?.systemBreak) {
        this.drawSystemBreakIndicator(x, topY);
      }
      if (ml.metadata?.isPickup) {
        this.drawPickupIndicator(ml.x, topY);
      }
    }
  }

  private drawBarline(x: number, topY: number, bottomY: number, style: BarlineStyle): void {
    const ls = this.config.staffLineSpacing;
    this.ctx.save();
    this.ctx.strokeStyle = this.fgColor;

    switch (style) {
      case BarlineStyle.Double: // light-light
        this.ctx.lineWidth = this.config.barlineWidth;
        this.ctx.beginPath();
        this.ctx.moveTo(x - this.config.barlineSeparation, topY);
        this.ctx.lineTo(x - this.config.barlineSeparation, bottomY);
        this.ctx.stroke();

        this.ctx.beginPath();
        this.ctx.moveTo(x, topY);
        this.ctx.lineTo(x, bottomY);
        this.ctx.stroke();
        break;
      case BarlineStyle.Final: {
        // light-heavy: clear gap of barlineSeparation between thin and heavy strokes
        const thinX =
          x -
          this.config.barlineSeparation -
          (this.config.thickLineWidth + this.config.barlineWidth) / 2;
        this.ctx.lineWidth = this.config.barlineWidth;
        this.ctx.beginPath();
        this.ctx.moveTo(thinX, topY);
        this.ctx.lineTo(thinX, bottomY);
        this.ctx.stroke();

        this.ctx.beginPath();
        this.ctx.lineWidth = this.config.thickLineWidth;
        this.ctx.moveTo(x, topY);
        this.ctx.lineTo(x, bottomY);
        this.ctx.stroke();
        break;
      }
      case BarlineStyle.Dotted:
        this.ctx.lineWidth = this.config.barlineWidth;
        this.ctx.setLineDash([ls * 0.2, this.config.dashedBarlineGapLength]);
        this.ctx.beginPath();
        this.ctx.moveTo(x, topY);
        this.ctx.lineTo(x, bottomY);
        this.ctx.stroke();
        this.ctx.setLineDash([]);
        break;
      case BarlineStyle.Dashed:
        this.ctx.lineWidth = this.config.barlineWidth;
        this.ctx.setLineDash([
          this.config.dashedBarlineDashLength,
          this.config.dashedBarlineGapLength,
        ]);
        this.ctx.beginPath();
        this.ctx.moveTo(x, topY);
        this.ctx.lineTo(x, bottomY);
        this.ctx.stroke();
        this.ctx.setLineDash([]);
        break;
      case BarlineStyle.Tick:
        // A short stroke hanging from the top line, used in chant and
        // unmetered music where a full barline would imply a metre.
        this.ctx.lineWidth = this.config.barlineWidth;
        this.ctx.beginPath();
        this.ctx.moveTo(x, topY - ls * 0.5);
        this.ctx.lineTo(x, topY + ls * 0.5);
        this.ctx.stroke();
        break;
      case BarlineStyle.Short:
        // Spans the middle two spaces only — a lighter division than a full
        // barline, without the metric implication.
        this.ctx.lineWidth = this.config.barlineWidth;
        this.ctx.beginPath();
        this.ctx.moveTo(x, topY + ls);
        this.ctx.lineTo(x, bottomY - ls);
        this.ctx.stroke();
        break;
      case BarlineStyle.Heavy:
        this.ctx.lineWidth = this.config.thickLineWidth;
        this.ctx.beginPath();
        this.ctx.moveTo(x, topY);
        this.ctx.lineTo(x, bottomY);
        this.ctx.stroke();
        break;
      default:
        // Regular
        this.ctx.lineWidth = this.config.barlineWidth;
        this.ctx.beginPath();
        this.ctx.moveTo(x, topY);
        this.ctx.lineTo(x, bottomY);
        this.ctx.stroke();
        break;
    }
    this.ctx.restore();
  }

  /**
   * A repeat sign: heavy line, thin line, dots, reading away from the music it encloses
   * (Gould p. 232). The heavy line takes the same weight as a final barline's — it used to
   * be its own hard-coded value, a little lighter, so the two did not match on one page.
   */
  private drawRepeatBarline(staffLayouts: StaffLayout[], type: 'start' | 'end', x: number): void {
    const first = staffLayouts[0];
    const last = staffLayouts[staffLayouts.length - 1];
    const topY = first.y - this.staffHalfHeight(first);
    const bottomY = last.y + this.staffHalfHeight(last);
    const ls = this.config.staffLineSpacing;
    // Outward from the music: the start sign faces right, the end sign left.
    const dir = type === 'start' ? 1 : -1;

    this.ctx.save();
    this.ctx.strokeStyle = this.fgColor;
    this.ctx.fillStyle = this.fgColor;

    this.ctx.lineWidth = this.config.thickLineWidth;
    this.ctx.beginPath();
    this.ctx.moveTo(x, topY);
    this.ctx.lineTo(x, bottomY);
    this.ctx.stroke();

    if (this.config.wingedRepeats) {
      // Winged repeat barline angled wings (Behind Bars p. 232): ~45° strokes extending
      // outward from the top and bottom of the heavy repeat line.
      const wingDx = dir * ls * 1.1;
      const wingDy = ls * 0.9;
      this.ctx.save();
      this.ctx.lineWidth = Math.max(1.5, this.config.thickLineWidth * 0.65);
      this.ctx.lineCap = 'round';
      this.ctx.beginPath();
      this.ctx.moveTo(x, topY);
      this.ctx.lineTo(x + wingDx, topY - wingDy);
      this.ctx.moveTo(x, bottomY);
      this.ctx.lineTo(x + wingDx, bottomY + wingDy);
      this.ctx.stroke();
      this.ctx.restore();
    }

    const thinOffset =
      this.config.barlineSeparation + (this.config.thickLineWidth + this.config.barlineWidth) / 2;
    const dotOffsetX =
      thinOffset +
      this.config.barlineWidth / 2 +
      this.config.repeatBarlineDotSeparation +
      ls * 0.15;

    this.ctx.lineWidth = this.config.barlineWidth;
    this.ctx.beginPath();
    this.ctx.moveTo(x + dir * thinOffset, topY);
    this.ctx.lineTo(x + dir * thinOffset, bottomY);
    this.ctx.stroke();

    for (const staff of staffLayouts) {
      const dotOffset = this.repeatDotOffset(staff);
      this.ctx.beginPath();
      this.ctx.arc(x + dir * dotOffsetX, staff.y - dotOffset, ls * 0.15, 0, Math.PI * 2);
      this.ctx.arc(x + dir * dotOffsetX, staff.y + dotOffset, ls * 0.15, 0, Math.PI * 2);
      this.ctx.fill();
    }

    this.ctx.restore();
  }

  private voltaFont(ls: number): string {
    return `bold ${ls * 0.9}px ${this.config.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif'}`;
  }

  private drawVolta(
    topStaffLayout: StaffLayout,
    segment: {
      x: number;
      endX: number;
      below: boolean;
      hookLeft: boolean;
      hookRight: boolean;
      label: string;
    },
    sharedAboveY?: number,
  ): void {
    const { x, endX, below, hookLeft, hookRight, label } = segment;
    const ls = this.config.staffLineSpacing;

    this.ctx.save();
    this.ctx.strokeStyle = this.fgColor;
    this.ctx.fillStyle = this.fgColor;
    this.ctx.lineWidth = this.config.markWidth;
    this.ctx.font = this.voltaFont(ls);
    this.ctx.textBaseline = 'top';

    // Above endings clear the tallest content across the whole system (computed by the
    // caller); below endings keep the standard fixed offset since content-scanning only
    // covers above-staff material.
    const y = below ? topStaffLayout.y + ls * 4 : (sharedAboveY ?? topStaffLayout.y - ls * 4);
    const descenderLen = ls * 0.8;
    const descenderY = below ? y - descenderLen : y + descenderLen;

    this.ctx.beginPath();
    if (hookLeft) {
      this.ctx.moveTo(x, descenderY);
      this.ctx.lineTo(x, y);
    } else {
      this.ctx.moveTo(x, y);
    }
    this.ctx.lineTo(endX, y);
    if (hookRight) this.ctx.lineTo(endX, descenderY);
    this.ctx.stroke();

    if (label) {
      const textY = below ? y - ls * 1.0 : y + ls * 0.1;
      this.ctx.fillText(label, x + ls * 0.45, textY);
    }
    this.ctx.restore();
  }

  /**
   * Draw ledger lines for notes outside the staff
   */
  drawLedgerLines(
    x: number,
    staffPosition: number,
    middleY: number,
    shortenLeft: boolean = false,
  ): void {
    // Staff lines are at -4, -2, 0, 2, 4.
    // Ledger lines start at 6 or -6.
    if (Math.abs(staffPosition) < 5) return;

    const ls = this.config.staffLineSpacing;
    const ledgerWidth = ls * 1.6;
    const leftX = shortenLeft ? x - ls * 0.6 : x - ledgerWidth / 2;
    const rightX = x + ledgerWidth / 2;

    this.ctx.save();
    this.ctx.strokeStyle = this.fgColor;
    this.ctx.lineWidth = this.config.ledgerLineWidth;

    if (staffPosition >= 5) {
      // Above staff. Lines at 6, 8, 10...
      // A note at staffPosition 5 (space above) needs no ledger lines.
      // A note at 6 (on line) needs one ledger line at 6.
      // A note at 7 (space) needs one ledger line at 6.
      for (let pos = 6; pos <= staffPosition + 0.1; pos += 2) {
        const ledgerY = middleY - (pos * ls) / 2;
        this.ctx.beginPath();
        this.ctx.moveTo(leftX, ledgerY);
        this.ctx.lineTo(rightX, ledgerY);
        this.ctx.stroke();
      }
    } else if (staffPosition <= -5) {
      // Below staff. Lines at -6, -8, -10...
      // A note at -5 (space below) needs no ledger lines.
      // A note at -6 (on line) needs one line at -6.
      // A note at -7 (space) needs one line at -6.
      for (let pos = -6; pos >= staffPosition - 0.1; pos -= 2) {
        const ledgerY = middleY - (pos * ls) / 2;
        this.ctx.beginPath();
        this.ctx.moveTo(leftX, ledgerY);
        this.ctx.lineTo(rightX, ledgerY);
        this.ctx.stroke();
      }
    }

    this.ctx.restore();
  }

  /**
   * Draw tempo marking
   */
  /**
   * How wide `drawTempoMarking` will draw a plain metronome mark, before it is drawn — words,
   * note, dots, `= bpm` and a suffix — so the band it needs can be cleared over the mark itself
   * rather than over the whole bar. Undefined for a gradual change or a metric modulation,
   * whose line or equation runs on to the end of the bar anyway.
   */
  tempoMarkingWidth(
    bpm: number,
    text?: string,
    dotCount: number = 0,
    gradual?: 'ritardando' | 'accelerando',
    metricModulation?: MetricModulation,
    hideMetronome: boolean = false,
  ): number | undefined {
    if (gradual || metricModulation) return undefined;

    const ls = this.config.staffLineSpacing;
    const isJazz = this.config.musicFont === 'Jazz';
    const fontFamily = isJazz ? '"Patrick Hand", cursive' : this.config.tempoStyle.fontFamily;
    const fontSize = this.config.tempoStyle.fontSize;
    const noteLs = Math.min(ls, fontSize * METRONOME_NOTE_SPACE_PER_PX);
    const isSuffix = text && text.trim().startsWith('-');
    const textOnly = Boolean(hideMetronome && text && !isSuffix);

    this.ctx.save();
    this.ctx.font = `${this.config.tempoStyle.fontWeight} ${this.config.tempoStyle.fontStyle} ${fontSize}px ${fontFamily}`;
    if (textOnly && text) {
      const width = this.ctx.measureText(text).width;
      this.ctx.restore();
      return width;
    }

    let width = text && !isSuffix ? this.ctx.measureText(text).width + ls * 0.8 : 0;
    width += noteLs * (dotCount > 0 ? 2.5 + dotCount * 0.6 : 2.5);
    width += this.ctx.measureText(`= ${bpm}`).width;
    if (text && isSuffix) width += ls * 0.3 + this.ctx.measureText(text).width;
    this.ctx.restore();

    return width;
  }

  drawTempoMarking(
    layout: StaffLayout,
    bpm: number,
    duration: Duration,
    isDotted: boolean = false,
    overrideX?: number,
    text?: string,
    dotCount: number = 0,
    gradual?: 'ritardando' | 'accelerando',
    /**
     * Where the gradual's dashed line should stop - normally the right edge of
     * the measure. Omitted, the word is drawn on its own, which is still
     * correct notation and is what a bare "rit." looks like on the page.
     */
    gradualEndX?: number,
    metricModulation?: MetricModulation,
    /**
     * The top of whatever already occupies the band above the staff — words, system text.
     * The marking stacks above it rather than being drawn beside it at the same height.
     */
    ceilingY?: number,
    /** When true (and `text` is present), draw only the tempo text without `♩ = BPM`. */
    hideMetronome: boolean = false,
  ): number {
    const ls = this.config.staffLineSpacing;
    const middleY = layout.y;
    const initialX = overrideX !== undefined ? overrideX : layout.x - layout.preMeasureLayout.width;
    let x = initialX;
    const defaultY = middleY - ls * 5; // Above staff
    const y = ceilingY !== undefined ? Math.min(defaultY, ceilingY) : defaultY;

    this.ctx.save();
    this.ctx.fillStyle = this.fgColor;
    this.ctx.strokeStyle = this.fgColor;
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'middle';

    const isJazz = this.config.musicFont === 'Jazz';
    const fontFamily = isJazz ? '"Patrick Hand", cursive' : this.config.tempoStyle.fontFamily;
    const fontSize = this.config.tempoStyle.fontSize;
    this.ctx.font = `${this.config.tempoStyle.fontWeight} ${this.config.tempoStyle.fontStyle} ${fontSize}px ${fontFamily}`;

    const isSuffix = text && text.trim().startsWith('-');
    const textOnly = Boolean(hideMetronome && text && !isSuffix);

    if (text && !isSuffix) {
      this.ctx.fillText(text, x, y);
      x += this.ctx.measureText(text).width + (textOnly ? 0 : ls * 0.8);
    }

    let finalX = x;
    const noteLs = Math.min(ls, fontSize * METRONOME_NOTE_SPACE_PER_PX);
    const stemHeight = textOnly ? 0 : noteLs * 3;

    if (!textOnly) {
      // The note of a metronome mark is set at the size of the text beside it (Gould, tempo).
      // Drawn in the staff's own space, as it was, its head was the size of a real notehead and
      // its stem three and a half spaces tall beside numerals a third of that — it read as a
      // stray note above the staff. `noteLs` is the staff space that note is drawn in.
      drawNotehead(this.ctx, x + noteLs, y, duration, noteLs * 1.1, this.fgColor);

      // Draw stem strictly vertical
      const stemX = x + noteLs + noteLs * 0.61; // Right side of notehead

      if (
        duration !== Duration.Whole &&
        duration !== Duration.Breve &&
        duration !== Duration.Longa
      ) {
        this.ctx.beginPath();
        this.ctx.moveTo(stemX, y);
        this.ctx.lineTo(stemX, y - stemHeight);
        this.ctx.lineWidth = Math.max(1, noteLs * 0.14);
        this.ctx.stroke();

        // Draw flag if needed
        if (duration === Duration.Eighth || duration === Duration.Sixteenth) {
          drawFlag(this.ctx, stemX, y - stemHeight, 'up', duration, noteLs, this.fgColor);
        }
      }

      // Draw dot(s) if needed
      const actualDotCount = dotCount || (isDotted ? 1 : 0);

      for (let i = 0; i < actualDotCount; i++) {
        this.ctx.beginPath();
        this.ctx.arc(x + noteLs * (2.2 + i * 0.4), y, noteLs * 0.15, 0, Math.PI * 2);
        this.ctx.fill();
      }

      // Draw equals sign and bpm
      // Offset X by notehead width + arbitrary spacing
      const textX = x + noteLs * (actualDotCount > 0 ? 2.5 + actualDotCount * 0.6 : 2.5);
      const bpmText = `= ${bpm}`;
      this.ctx.fillText(bpmText, textX, y);

      finalX = textX + this.ctx.measureText(bpmText).width;

      if (text && isSuffix) {
        finalX += ls * 0.3; // Small gap
        this.ctx.fillText(text, finalX, y);
        finalX += this.ctx.measureText(text).width;
      }
    }

    // A metric modulation states an equivalence across the tempo change: the
    // old value on the left, the new on the right. Both are real note glyphs,
    // since that is what makes the equivalence readable at a glance.
    if (metricModulation) {
      finalX += ls * 1.2;
      const noteScale = ls * 0.85;

      const drawValue = (duration: Duration, dots: number, atX: number): number => {
        drawNotehead(this.ctx, atX + noteScale * 0.5, y, duration, noteScale, this.fgColor);
        let width = noteScale * 1.2;

        if (
          duration !== Duration.Whole &&
          duration !== Duration.Breve &&
          duration !== Duration.Longa
        ) {
          const stemX = atX + noteScale * 0.5 + noteScale * 0.61;
          this.ctx.beginPath();
          this.ctx.lineWidth = 1.4;
          this.ctx.moveTo(stemX, y);
          this.ctx.lineTo(stemX, y - noteScale * 3);
          this.ctx.stroke();
          if (duration === Duration.Eighth || duration === Duration.Sixteenth) {
            drawFlag(this.ctx, stemX, y - noteScale * 3, 'up', duration, noteScale, this.fgColor);
            width += noteScale * 0.5;
          }
        }

        for (let i = 0; i < dots; i++) {
          this.ctx.beginPath();
          this.ctx.arc(atX + noteScale * (1.5 + i * 0.4), y, noteScale * 0.15, 0, Math.PI * 2);
          this.ctx.fill();
        }
        return width + dots * noteScale * 0.4;
      };

      finalX += drawValue(metricModulation.fromDuration, metricModulation.fromDots ?? 0, finalX);

      this.ctx.font = `${fontSize}px ${fontFamily}`;
      this.ctx.fillText('=', finalX + ls * 0.3, y);
      finalX += ls * 1.1 + this.ctx.measureText('=').width;

      finalX += drawValue(metricModulation.toDuration, metricModulation.toDots ?? 0, finalX);
    }

    // A gradual tempo change is written as an italic abbreviation, optionally
    // continued by a dashed line to where the new tempo takes effect.
    if (gradual) {
      const word = gradual === 'ritardando' ? 'rit.' : 'accel.';
      finalX += ls * 0.9;

      this.ctx.font = `italic ${fontSize}px ${fontFamily}`;
      this.ctx.fillText(word, finalX, y);
      finalX += this.ctx.measureText(word).width;

      if (gradualEndX !== undefined && gradualEndX > finalX + ls) {
        this.ctx.save();
        this.ctx.strokeStyle = this.fgColor;
        this.ctx.lineWidth = Math.max(1, ls * 0.08);
        this.ctx.setLineDash([ls * 0.5, ls * 0.4]);
        this.ctx.beginPath();
        this.ctx.moveTo(finalX + ls * 0.4, y);
        this.ctx.lineTo(gradualEndX, y);
        this.ctx.stroke();
        this.ctx.restore();
        finalX = gradualEndX;
      }
    }

    this.ctx.restore();
    this.lastTempoRight = finalX;

    // The top of the band this marking took, so the next mark out can stack on it. It used to
    // return the width it used, which was what the caller advanced a shared X offset by —
    // laying the above-staff marks out in a row instead of a stack.
    // The stem of the metronome note stands above the words, so it is what the band reaches.
    return y - Math.max(this.config.tempoStyle.fontSize, stemHeight + noteLs * 0.5);
  }

  private drawPickupIndicator(x: number, topY: number): void {
    const ls = this.config.staffLineSpacing;
    this.ctx.save();
    this.ctx.fillStyle = '#94a3b8'; // Slate-400 (light mark)
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'bottom';
    this.ctx.font = `italic ${ls * 1.2}px sans-serif`;

    // Draw Pickup text
    this.ctx.fillText('Pickup', x + ls * 0.5, topY - ls * 0.5);

    this.ctx.restore();
  }

  private drawSystemBreakIndicator(x: number, topY: number): void {
    const ls = this.config.staffLineSpacing;
    this.ctx.save();
    this.ctx.fillStyle = '#2563eb'; // Blue-600
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'bottom';
    this.ctx.font = `bold ${ls * 1.5}px sans-serif`;

    // Draw return symbol slightly above the staff
    this.ctx.fillText('↵', x, topY - ls * 0.5);

    this.ctx.restore();
  }

  private drawPageBreakIndicator(x: number, topY: number): void {
    const ls = this.config.staffLineSpacing;
    this.ctx.save();
    this.ctx.fillStyle = '#2563eb'; // Blue-600
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'bottom';
    this.ctx.font = `bold ${ls * 1.2}px sans-serif`;

    // Draw Page Break symbol/text
    this.ctx.fillText('Page', x, topY - ls * 0.5);

    this.ctx.restore();
  }

  drawMultiMeasureRest(
    layout: StaffLayout,
    measureLayout: MeasureLayout,
    count: number,
    totalWidth: number = measureLayout.width,
    isGrey: boolean = false,
  ): void {
    const ls = this.config.staffLineSpacing;
    const centerX = measureLayout.x + totalWidth / 2;
    const y = layout.y;
    // Leave roughly 3 staff spaces of padding on each side, but ensure a minimum width
    const barWidth = Math.max(ls * 5, totalWidth - ls * 6);
    // The engraved H-bar: a heavy bar on the middle line with end strokes reaching the second
    // and fourth lines — a full two spaces — so the sign reads at a glance across a page of
    // tacet parts. The strokes have to overshoot the bar, or the H collapses into a slab.
    const barHeight = ls * 0.8;
    const endStrokeHalfHeight = ls;
    const left = centerX - barWidth / 2;
    const color = isGrey ? '#94a3b8' : this.fgColor; // slate-400 for light grey

    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = this.config.thinLineWidth;

    // End ticks
    this.ctx.lineWidth = this.config.barlineWidth;
    this.ctx.beginPath();
    this.ctx.moveTo(left, y - endStrokeHalfHeight);
    this.ctx.lineTo(left, y + endStrokeHalfHeight);
    this.ctx.moveTo(left + barWidth, y - endStrokeHalfHeight);
    this.ctx.lineTo(left + barWidth, y + endStrokeHalfHeight);
    this.ctx.stroke();

    // Thick center bar
    this.ctx.fillRect(left, y - barHeight / 2, barWidth, barHeight);

    // Measure count
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'bottom';
    this.ctx.font = `bold ${ls * 1.6}px serif`;
    this.ctx.fillText(String(count), centerX, y - ls * 1.2);
    this.ctx.restore();
  }
}
