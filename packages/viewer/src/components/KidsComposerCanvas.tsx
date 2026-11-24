import {
  Add,
  Close,
  ContentCopy,
  DeleteSweep,
  KeyboardArrowDown,
  KeyboardArrowUp,
  MenuBook,
  PlayArrow,
  Search,
  Stop,
  Undo,
  VisibilityOff,
  ZoomIn,
  ZoomOut,
} from '@mui/icons-material';
import { Box, Button, IconButton, InputAdornment, TextField, Typography } from '@mui/material';
import type {
  MusicBlock,
  MusicBlockCategory,
  MusicBlockMood,
} from '@scorelabs/core/types/MusicBlock';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { AudioPlayer } from '../../audio/AudioPlayer';
import {
  DEFAULT_LAYOUT_CONFIG,
  LayoutConfig,
  resolveLayoutConfig,
} from '../../layouts/LayoutConfig';
import { calculatePreMeasureLayout } from '../../layouts/PreMeasureLayout';
import { StaffLayout, calculateStaffLayout } from '../../layouts/StaffLayout';
import { InstrumentPreset, PRESET_INSTRUMENTS } from '../../models/Instrument';
import type { MeasureJSON } from '../../models/Measure';
import { Measure } from '../../models/Measure';
import { Part } from '../../models/Part';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import {
  Clef,
  NoteJSON,
  NoteSetJSON,
  PreMeasure,
  TimeSignature,
  decomposeDuration,
} from '../../models/types';
import { NoteRenderer } from '../../rendering/NoteRenderer';
import { StaffRenderer } from '../../rendering/StaffRenderer';
import { LanguageProvider, useTranslation } from '../contexts/LanguageContext';
import { KIDS_MUSIC_BLOCKS } from '../data/kidsMusicBlocks';
import { pickPlural } from '../i18n/plural';
import { trackNoteEntry } from '../services/analytics';
import { fillTemplate, kidsBlockDescription, kidsBlockTitle } from '../utils/kidsBlockText';
import {
  blockSignaturesAtOffset,
  getTransposeBounds,
  measureSignature,
} from '../utils/kidsGridCompiler';
import { insertBlockMeasures, soundingMeasures } from '../utils/kidsStaves';
import { ScoreCanvas } from './ScoreCanvas';

// ─── Layout constants ───────────────────────────────────────────────────────

/** Width of one "stud" unit — bricks are always a whole multiple of this, like real Lego. */
const STUD_UNIT = 55;
const MIN_STUDS = 3;
const DEFAULT_BRICK_WIDTH = MIN_STUDS * STUD_UNIT;

const PLACED_BRICK_H = 130;
const LIBRARY_CARD_H = 115;
const PLACED_PREVIEW_H = 50;
const LIBRARY_PREVIEW_H = 42;
const TRANSPOSE_COL_W = 23;
const PREVIEW_BTN_W = 30;
/** Outer transpose cap in either direction — 5 octaves. Individual blocks may be
 * clamped tighter downward (see getTransposeBounds) to keep pitches non-negative. */
const MAX_TRANSPOSE = 60;
/** Repeat-marker bricks carry no notation, so they're always this narrow width. */
const MARKER_BRICK_WIDTH = 2 * STUD_UNIT;

const ZOOM_MIN = 0.7;
const ZOOM_MAX = 1.5;

/** Smallest height the "Real Score" drawer can be dragged down to. */
const REAL_SCORE_MIN_HEIGHT = 160;
/** Space reserved above the drawer for the song header + a sliver of the song
 * track, so dragging the handle all the way up never fully covers them. */
const REAL_SCORE_RESERVED_TOP = 160;
const ZOOM_STEP = 0.1;

/** Pixels per quarter-note beat in grid mode — block width is otherwise time-proportional. */
const PX_PER_BEAT = 96;
const GRID_ROW_H = 92;
const ROW_HEADER_W = 128;
/**
 * A block's rendered width is never less than this, even a sixteenth note
 * (0.25 beat = 24px at PX_PER_BEAT) — otherwise the shortest blocks have no
 * room to show anything at all. Purely a rendering floor: drop snapping and
 * overlap checks still use the block's true beat width, so a padded-out
 * short block's card can visually lap over the next one without that being
 * a real (musical) overlap.
 */
const MIN_GRID_BLOCK_WIDTH = 64;

function gridBlockWidth(beats: number): number {
  return Math.max(MIN_GRID_BLOCK_WIDTH, beats * PX_PER_BEAT);
}

interface PlacedBlock {
  id: string;
  title: string;
  color: string;
  measures: number;
  /** Cumulative semitone offset from the block's original catalog pitch. */
  transpose: number;
}

/** A block placed on a specific instrument's row of the multi-instrument grid. */
interface GridBlock extends PlacedBlock {
  /** Position on the shared timeline, in quarter-note beats. */
  startBeat: number;
}

export interface KidsComposerCanvasProps {
  score: Score;
  onUpdateScore?: (score: Score) => void;
  onPlay?: () => void;
  onUndo?: () => void;
  /** Used to highlight whichever block is currently sounding during playback. */
  audioPlayer?: AudioPlayer;
  isPlaying?: boolean;
}

// ─── Category metadata (mirrors the data file's per-block accent colours) ──

type CategoryLabelKey =
  | 'kidsBlockCategoryBasics'
  | 'blockCategoryMelody'
  | 'blockCategoryRhythm'
  | 'blockCategoryChords'
  | 'blockCategoryFx'
  | 'blockCategorySpecial';

const CATEGORY_META: Record<
  MusicBlockCategory,
  { labelKey: CategoryLabelKey; emoji: string; color: string }
> = {
  basic: { labelKey: 'kidsBlockCategoryBasics', emoji: '🎼', color: '#D9A521' },
  melody: { labelKey: 'blockCategoryMelody', emoji: '🎵', color: '#4A90D9' },
  rhythm: { labelKey: 'blockCategoryRhythm', emoji: '🥁', color: '#E08A24' },
  chord: { labelKey: 'blockCategoryChords', emoji: '🎹', color: '#4E9F5B' },
  fx: { labelKey: 'blockCategoryFx', emoji: '✨', color: '#9B59B6' },
  special: { labelKey: 'blockCategorySpecial', emoji: '⭐', color: '#D0021B' },
};

/** Matches the 3 mood options offered at score-creation time. */
const MOOD_META: Record<
  MusicBlockMood,
  { hintKey: 'kidsMoodHintHappy' | 'kidsMoodHintSad' | 'kidsMoodHintMysterious'; emoji: string }
> = {
  happy: { hintKey: 'kidsMoodHintHappy', emoji: '😄' },
  sad: { hintKey: 'kidsMoodHintSad', emoji: '😢' },
  mysterious: { hintKey: 'kidsMoodHintMysterious', emoji: '🔮' },
};

// ─── Instrument picker (shown when adding another instrument) ─────────────

const INSTRUMENT_PICKER_OPTIONS: { preset: InstrumentPreset; emoji: string }[] = [
  { preset: InstrumentPreset.Piano, emoji: '🎹' },
  { preset: InstrumentPreset.Guitar, emoji: '🎸' },
  { preset: InstrumentPreset.Bass, emoji: '🪕' },
  { preset: InstrumentPreset.Violin, emoji: '🎻' },
  { preset: InstrumentPreset.Flute, emoji: '🪈' },
  { preset: InstrumentPreset.Trumpet, emoji: '🎺' },
  { preset: InstrumentPreset.Drums, emoji: '🥁' },
  { preset: InstrumentPreset.Xylophone, emoji: '🔔' },
  { preset: InstrumentPreset.Ukulele, emoji: '🪕' },
  { preset: InstrumentPreset.Voice, emoji: '🎤' },
];

/** Cycled through as instruments are added, so each row reads distinctly. */
const ROW_ACCENT_COLORS = ['#4A90D9', '#E08A24', '#4E9F5B', '#9B59B6', '#D0021B', '#2CA6A4'];

// ─── Score bookkeeping helpers (pure block/signature logic lives in utils/kidsGridCompiler.ts) ──

/**
 * Recomputes every repeat-marker barline from scratch, based on where the
 * marker blocks currently sit in `placed`.
 *
 * This can't be done incrementally: inserting a real block's measures via
 * `score.insertBlocks()` shifts every `measureMetadata` entry at/after the
 * insertion point, which silently invalidates any repeat metadata written
 * onto a measure index *before* that measure actually existed. Recomputing
 * fresh after every mutation, once the final measure layout is settled,
 * sidesteps that entirely.
 */
function syncRepeatMarkers(score: Score, placed: PlacedBlock[]): Score {
  const totalMeasures = placed.reduce((sum, item) => sum + item.measures, 0);
  let updated = score;

  for (let i = 0; i < totalMeasures; i += 1) {
    if ((updated.measureMetadata[i]?.repeats ?? []).length > 0) {
      updated = updated.withMeasureMetadata(i, { repeats: [] });
    }
  }

  let cursor = 0;

  for (const item of placed) {
    const block = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === item.id);

    if (block?.isRepeatMarker === 'start' && cursor < totalMeasures) {
      const existing = updated.measureMetadata[cursor]?.repeats ?? [];
      updated = updated.withMeasureMetadata(cursor, { repeats: [...existing, { type: 'start' }] });
    } else if (block?.isRepeatMarker === 'end' && cursor - 1 >= 0) {
      const target = cursor - 1;
      const existing = updated.measureMetadata[target]?.repeats ?? [];
      updated = updated.withMeasureMetadata(target, {
        repeats: [...existing, { type: 'end', times: 2 }],
      });
    }
    cursor += item.measures;
  }

  return updated;
}

const SONG_TIME_SIGNATURE: TimeSignature = { beats: 4, beatType: 4 };

function timeSignaturesEqual(a: TimeSignature, b: TimeSignature): boolean {
  return a.beats === b.beats && a.beatType === b.beatType;
}

/**
 * Recomputes every measure's time-signature *change point* from scratch,
 * based on which blocks currently sit in `placed`. Most blocks are a full
 * bar of the song's ambient 4/4, but a few (e.g. a single half rest) only
 * make sense under a different signature — this gives that block's own
 * measure(s) their own signature and restores 4/4 immediately after.
 *
 * Recomputed fresh every time (same reasoning as `syncRepeatMarkers`): once
 * a block moves, its old change point and the ambient-restore point right
 * after it are both stale, and there's no cheap way to patch just those.
 */
function syncTimeSignatures(score: Score, placed: PlacedBlock[]): Score {
  const required: TimeSignature[] = [];

  for (const item of placed) {
    const block = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === item.id);
    const ts = block?.measureTimeSignature ?? SONG_TIME_SIGNATURE;
    for (let i = 0; i < item.measures; i += 1) required.push(ts);
  }

  let updated = score;

  for (let i = 0; i < required.length; i += 1) {
    const previous = i === 0 ? SONG_TIME_SIGNATURE : required[i - 1];
    // Measure 0 always carries an explicit signature (the Score constructor
    // enforces it), so it's always written here rather than only on change.
    const isChangePoint = i === 0 || !timeSignaturesEqual(required[i], previous);
    const desired = isChangePoint ? required[i] : undefined;
    const current = updated.measureMetadata[i]?.timeSignature;
    const alreadyCorrect = desired ? current && timeSignaturesEqual(current, desired) : !current;

    if (!alreadyCorrect) {
      updated = updated.withMeasureMetadata(i, { timeSignature: desired });
    }
  }

  return updated;
}

// ─── Multi-instrument grid: flatten/rebuild between blocks and real notes ──
//
// Grid mode always uses fixed 4-beat (4/4) bars for the whole score, shared
// across every instrument — unlike single-instrument mode's "one bar per
// block" measures (which can use a short, custom time signature). A block
// dropped on the grid is decomposed into individual notes with their own
// global beat offsets, so a block that straddles a bar line (or a moment
// where another instrument has a note) gets split into tied fragments
// rather than corrupting the bar structure.

const GRID_BEATS_PER_BAR = 4;
/** Drops snap to the nearest sixteenth note — the finest duration in the catalog. */
const GRID_SNAP_BEATS = 0.25;
const GRID_EPSILON = 1e-6;

interface FlatEvent {
  startBeat: number;
  endBeat: number;
  notes: NoteJSON[];
}

function flattenBlock(
  block: MusicBlock,
  startBeat: number,
  transposeSemitones: number,
): FlatEvent[] {
  const events: FlatEvent[] = [];
  let cursor = startBeat;

  for (const measureData of block.measures) {
    let measure = Measure.fromJSON(measureData);
    if (transposeSemitones) measure = measure.transpose(transposeSemitones);

    for (const noteSet of measure.voices[0] ?? []) {
      const duration = noteSet.getDurationValue();
      events.push({
        startBeat: cursor,
        endBeat: cursor + duration,
        notes: noteSet.notes.map((note) => note.toJSON()),
      });
      cursor += duration;
    }
  }
  return events;
}

function pushRestFragments(target: NoteSetJSON[], duration: number): void {
  for (const fragment of decomposeDuration(duration)) {
    target.push({
      notes: [
        {
          duration: fragment.duration,
          isRest: true,
          dotCount: fragment.dotCount || undefined,
          isDotted: fragment.dotCount > 0 || undefined,
        },
      ],
    });
  }
}

function pushEventFragments(
  target: NoteSetJSON[],
  sourceNotes: NoteJSON[],
  duration: number,
  continuesIntoNextBar: boolean,
): void {
  const fragments = decomposeDuration(duration);
  fragments.forEach((fragment, index) => {
    const isLastFragment = index === fragments.length - 1;
    target.push({
      notes: sourceNotes.map((note) => ({
        ...note,
        duration: fragment.duration,
        dotCount: fragment.dotCount || undefined,
        isDotted: fragment.dotCount > 0 || undefined,
        // A source block's beam grouping is meaningless once split/re-timed —
        // let auto-beam recompute it fresh for whatever lands in this bar.
        beamGroup: undefined,
        tie: !note.isRest && (!isLastFragment || continuesIntoNextBar) ? true : undefined,
      })),
    });
  });
}

/** Builds one instrument's measure for the bar spanning [barStart, barEnd). */
function buildBarMeasure(events: FlatEvent[], barStart: number, barEnd: number): MeasureJSON {
  const voice: NoteSetJSON[] = [];
  let cursor = barStart;

  const overlapping = events
    .filter(
      (event) => event.startBeat < barEnd - GRID_EPSILON && event.endBeat > barStart + GRID_EPSILON,
    )
    .sort((a, b) => a.startBeat - b.startBeat);

  for (const event of overlapping) {
    const clippedStart = Math.max(cursor, event.startBeat);

    if (clippedStart - cursor > GRID_EPSILON) {
      pushRestFragments(voice, clippedStart - cursor);
    }

    const clippedEnd = Math.min(barEnd, event.endBeat);
    const clippedDuration = clippedEnd - clippedStart;

    if (clippedDuration > GRID_EPSILON) {
      pushEventFragments(
        voice,
        event.notes,
        clippedDuration,
        event.endBeat > clippedEnd + GRID_EPSILON,
      );
    }
    cursor = clippedEnd;
  }

  if (barEnd - cursor > GRID_EPSILON) {
    pushRestFragments(voice, barEnd - cursor);
  }

  return { voices: [voice] };
}

/**
 * Rebuilds the entire score from the grid, from scratch, on every mutation —
 * the same "recompute, don't patch" approach as `syncRepeatMarkers`, just
 * applied to the full measure structure instead of just metadata. The grid
 * state itself rides along in `layoutConfig.kidsGrid` so undo/reload restore
 * it exactly, with no need to reverse-engineer placement from the notes.
 */
function buildScoreFromGrid(base: Score, placedByPart: GridBlock[][]): Score {
  const totalBeats = Math.max(
    GRID_BEATS_PER_BAR,
    ...placedByPart.flatMap((row) =>
      row.map((item) => item.startBeat + (BLOCK_BEATS.get(item.id) ?? 0)),
    ),
  );
  const totalBars = Math.max(1, Math.ceil(totalBeats / GRID_BEATS_PER_BAR - GRID_EPSILON));

  const newParts = base.parts.map((part, partIndex) => {
    const row = placedByPart[partIndex] ?? [];
    const events = row.flatMap((item) => {
      const block = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === item.id);
      if (!block || block.isRepeatMarker) return [];
      return flattenBlock(block, item.startBeat, item.transpose);
    });

    const measures: Measure[] = [];

    for (let bar = 0; bar < totalBars; bar += 1) {
      const barStart = bar * GRID_BEATS_PER_BAR;
      measures.push(
        Measure.fromJSON(buildBarMeasure(events, barStart, barStart + GRID_BEATS_PER_BAR)),
      );
    }

    const clef = part.instrument.preferredClefs[0] ?? Clef.Treble;
    return new Part(part.name, [new Staff(clef, measures)], part.abbreviation, part.instrument);
  });

  return new Score(
    base.title,
    base.composer,
    base.keySignature,
    newParts,
    base.bpm,
    base.tempoDuration,
    base.copyright,
    base.lyricist,
    base.swing,
    base.subtitle,
    base.genre,
    base.tempoText,
    base.tempoDotCount,
    { ...base.layoutConfig, kidsGrid: JSON.stringify(placedByPart) },
    [],
    base.arranger,
    base.hasCoverPage,
    base.date,
    base.dedication,
  );
}

// ─── Note preview: builds a tiny real ScoreLabs staff + feeds the real renderer ─
//
// This does NOT hand-draw noteheads/clefs. It builds an actual `Staff` (the
// same model class the full score editor uses) out of the block's measures,
// runs it through the same layout engine (`calculateStaffLayout`), and paints
// it with the same `StaffRenderer`/`NoteRenderer` glyph-drawing code the main
// score canvas uses — so a preview always looks exactly like the real notation.

/** Fixed "U" (staff line spacing) shared by every mini preview, so blocks stay visually comparable. */
const PREVIEW_STAFF_SPACING = 5.2;
const PREVIEW_KEY_SIGNATURE = { fifths: 0 };
const PREVIEW_TIME_SIGNATURE = { beats: 4, beatType: 4 };

interface PreviewLayout {
  config: LayoutConfig;
  staffLayout: StaffLayout;
  measureCount: number;
  width: number;
  height: number;
}

function buildPreviewLayout(block: MusicBlock, transposeSemitones = 0): PreviewLayout {
  const measures = block.measures.map((data) => {
    const measure = Measure.fromJSON(data);
    return transposeSemitones ? measure.transpose(transposeSemitones) : measure;
  });
  const staff = new Staff(Clef.Treble, measures);
  const config = resolveLayoutConfig({
    ...DEFAULT_LAYOUT_CONFIG,
    staffLineSpacing: PREVIEW_STAFF_SPACING,
    theme: 'light',
  });
  const ls = config.staffLineSpacing;

  // No time signature glyph — just the clef, to keep the preview compact.
  const preMeasure = new PreMeasure(Clef.Treble, PREVIEW_KEY_SIGNATURE);
  const preMeasureLayout = calculatePreMeasureLayout(preMeasure, 0, config);

  // Give each measure width proportional to how many notes/rests it holds.
  const measureWidths = measures.map((measure) => {
    const events = measure.voices[0]?.length ?? 1;
    return Math.max(3, events) * ls * 3.2;
  });
  const totalMeasureWidth = measureWidths.reduce((sum, w) => sum + w, 0);

  const topMargin = ls * 3.4; // headroom for ledger lines / stems above the staff
  const middleY = topMargin + ls * 2;

  const staffLayout = calculateStaffLayout(
    staff,
    0,
    0,
    0,
    preMeasureLayout.width,
    middleY,
    totalMeasureWidth,
    0,
    measures.length,
    PREVIEW_KEY_SIGNATURE,
    PREVIEW_TIME_SIGNATURE,
    Clef.Treble,
    config,
    1,
    preMeasureLayout,
    measureWidths,
  );

  return {
    config,
    staffLayout,
    measureCount: measures.length,
    width: preMeasureLayout.width + totalMeasureWidth + ls * 1.5,
    height: topMargin * 2 + ls * 4,
  };
}

function drawPreviewToCanvas(ctx: CanvasRenderingContext2D, layout: PreviewLayout): void {
  const { config, staffLayout, measureCount } = layout;
  const staffRenderer = new StaffRenderer(ctx, config);
  const noteRenderer = new NoteRenderer(ctx, config);

  staffRenderer.drawSystemBarlines([staffLayout], measureCount);
  staffRenderer.drawStaffLines(staffLayout);
  staffRenderer.drawPreMeasure(staffLayout);
  // Kids mode has one staff and no dynamics, so the default below-staff baseline is fine.
  const dynamicBaseline = noteRenderer.staffDynamicBaseline(staffLayout, 'below', 6.5);

  staffLayout.measureLayouts.forEach((measureLayout) =>
    noteRenderer.drawMeasureNotes(measureLayout, 6.5, { mode: 'below', y: dynamicBaseline }),
  );
}

/** How wide (in whole studs) a brick needs to be so its notation never gets clipped. */
function computeBrickStudWidth(
  block: MusicBlock,
  previewHeight: number,
  extraWidth: number,
): number {
  const layout = buildPreviewLayout(block);
  const naturalWidth = layout.width * (previewHeight / layout.height);
  const studs = Math.max(MIN_STUDS, Math.ceil((naturalWidth + extraWidth) / STUD_UNIT));
  return studs * STUD_UNIT;
}

// Content around the preview: inner padding + play button + transpose column + gaps.
const PREVIEW_EXTRA_WIDTH = 28 + PREVIEW_BTN_W + TRANSPOSE_COL_W + 12;

function brickWidthFor(block: MusicBlock, previewHeight: number): number {
  if (block.isRepeatMarker) return MARKER_BRICK_WIDTH;
  return computeBrickStudWidth(block, previewHeight, PREVIEW_EXTRA_WIDTH);
}

const PLACED_BRICK_WIDTHS = new Map<string, number>(
  KIDS_MUSIC_BLOCKS.map((b) => [b.id, brickWidthFor(b, PLACED_PREVIEW_H)]),
);
const LIBRARY_CARD_WIDTHS = new Map<string, number>(
  KIDS_MUSIC_BLOCKS.map((b) => [b.id, brickWidthFor(b, LIBRARY_PREVIEW_H)]),
);

// A block's own bar count is meaningless once bars can be shorter than 4/4
// (a single eighth note is "1 bar" too, but that reads as misleadingly long).
// Beats — quarter note = 1 — describe every block on the same, honest scale.
function blockBeats(block: MusicBlock): number {
  if (block.isRepeatMarker) return 0;
  return block.measures.reduce((sum, data) => sum + Measure.fromJSON(data).getTotalDuration(0), 0);
}

const BLOCK_BEATS = new Map<string, number>(KIDS_MUSIC_BLOCKS.map((b) => [b.id, blockBeats(b)]));

/** Formats a beat count (quarter note = 1) for the block badge, e.g. 0.5 → "½". */
function formatBeats(value: number): string {
  const whole = Math.floor(value);
  const frac = Math.round((value - whole) * 100) / 100;
  const fracGlyph = frac === 0.25 ? '¼' : frac === 0.5 ? '½' : frac === 0.75 ? '¾' : '';
  if (fracGlyph) return whole > 0 ? `${whole}${fracGlyph}` : fracGlyph;
  return String(Math.round(value * 100) / 100);
}

// ─── NotePreview: the little staff panel embedded in every brick ──────────
// Renders onto a <canvas> using the real StaffRenderer/NoteRenderer glyph code.

function NotePreview({
  block,
  height = 50,
  transposeSemitones = 0,
}: {
  block: MusicBlock;
  height?: number;
  transposeSemitones?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layout = useMemo(
    () => buildPreviewLayout(block, transposeSemitones),
    [block, transposeSemitones],
  );
  const fitScale = height / layout.height;
  const displayWidth = layout.width * fitScale;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;

    canvas.width = Math.ceil(layout.width * fitScale * dpr);
    canvas.height = Math.ceil(layout.height * fitScale * dpr);
    canvas.style.width = `${displayWidth}px`;
    canvas.style.height = `${height}px`;

    ctx.setTransform(fitScale * dpr, 0, 0, fitScale * dpr, 0, 0);
    ctx.clearRect(0, 0, layout.width, layout.height);
    drawPreviewToCanvas(ctx, layout);
  }, [layout, fitScale, displayWidth, height]);

  return (
    <Box
      sx={{
        position: 'relative',
        flex: '1 1 auto',
        minWidth: 0,
        height: `${height}px`,
        borderRadius: '10px',
        overflow: 'hidden',
        bgcolor: 'rgba(255,255,255,0.9)',
        boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.1)',
        display: 'flex',
        alignItems: 'center',
      }}
    >
      <canvas ref={canvasRef} style={{ display: 'block', marginLeft: 4 }} />
    </Box>
  );
}

// ─── TransposeArrows: nudge a block's pitch up/down by a semitone ─────────

function TransposeArrows({
  onUp,
  onDown,
  disabledUp,
  disabledDown,
  label,
}: {
  onUp: () => void;
  onDown: () => void;
  disabledUp: boolean;
  disabledDown: boolean;
  label: string;
}) {
  const { t } = useTranslation();
  const btnSx = {
    flex: 1,
    minHeight: 0,
    minWidth: 0,
    p: 0,
    borderRadius: '7px',
    color: '#fff',
    bgcolor: 'rgba(255,255,255,.22)',
    '&:hover': { bgcolor: 'rgba(255,255,255,.38)' },
    '&.Mui-disabled': { color: 'rgba(255,255,255,.35)', bgcolor: 'rgba(255,255,255,.08)' },
  };

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        width: `${TRANSPOSE_COL_W}px`,
        flexShrink: 0,
      }}
    >
      <IconButton
        aria-label={fillTemplate(t.kidsTransposeUp, { name: label })}
        size="small"
        disabled={disabledUp}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onUp();
        }}
        sx={btnSx}
      >
        <KeyboardArrowUp sx={{ fontSize: 16 }} />
      </IconButton>
      <IconButton
        aria-label={fillTemplate(t.kidsTransposeDown, { name: label })}
        size="small"
        disabled={disabledDown}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onDown();
        }}
        sx={btnSx}
      >
        <KeyboardArrowDown sx={{ fontSize: 16 }} />
      </IconButton>
    </Box>
  );
}

// ─── PreviewPlayButton: hear just this block, on its own ──────────────────

function PreviewPlayButton({
  label,
  playing,
  disabled,
  onClick,
}: {
  label: string;
  playing: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <IconButton
      aria-label={fillTemplate(playing ? t.kidsStopPreview : t.kidsPlayAlone, { name: label })}
      size="small"
      disabled={disabled}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      sx={{
        width: `${PREVIEW_BTN_W}px`,
        height: `${PREVIEW_BTN_W}px`,
        flexShrink: 0,
        alignSelf: 'center',
        p: 0,
        color: '#fff',
        bgcolor: playing ? 'rgba(255,255,255,.45)' : 'rgba(255,255,255,.22)',
        '&:hover': { bgcolor: 'rgba(255,255,255,.4)' },
        '&.Mui-disabled': { color: 'rgba(255,255,255,.35)', bgcolor: 'rgba(255,255,255,.08)' },
      }}
    >
      {playing ? <Stop sx={{ fontSize: 16 }} /> : <PlayArrow sx={{ fontSize: 16 }} />}
    </IconButton>
  );
}

// ─── RepeatGlyph: a compact repeat-barline symbol for repeat-marker bricks ─

function RepeatGlyph({ type, height }: { type: 'start' | 'end'; height: number }) {
  const dotSize = Math.round(height * 0.11);
  const dots = (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: `${Math.round(height * 0.1)}px` }}>
      {[0, 1].map((i) => (
        <Box
          key={i}
          sx={{ width: dotSize, height: dotSize, borderRadius: '50%', bgcolor: '#fff' }}
        />
      ))}
    </Box>
  );
  const thinBar = <Box sx={{ width: '3px', height: `${height}px`, bgcolor: '#fff' }} />;
  const thickBar = <Box sx={{ width: '8px', height: `${height}px`, bgcolor: '#fff' }} />;

  return (
    <Box
      aria-hidden
      sx={{
        flex: '1 1 auto',
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '7px',
        height: `${height}px`,
        borderRadius: '10px',
        bgcolor: 'rgba(255,255,255,.14)',
      }}
    >
      {type === 'start' ? (
        <>
          {thickBar}
          {thinBar}
          {dots}
        </>
      ) : (
        <>
          {dots}
          {thinBar}
          {thickBar}
        </>
      )}
    </Box>
  );
}

// ─── BrickShell: the shared "physical lego brick" chrome ──────────────────
//
// Pins live on the left edge, holes on the right — this brick's pins plug
// into the previous brick's holes, matching how blocks actually connect
// (left-to-right in the song rail), rather than the traditional top studs.

interface BrickShellProps {
  color: string;
  selected?: boolean;
  dimmed?: boolean;
  popping?: boolean;
  playing?: boolean;
  role?: string;
  tabIndex?: number;
  ariaLabel?: string;
  onPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  sx?: object;
  children: React.ReactNode;
}

const BrickShell: React.FC<BrickShellProps> = ({
  color,
  selected,
  dimmed,
  popping,
  playing,
  role,
  tabIndex,
  ariaLabel,
  onPointerDown,
  onKeyDown,
  sx,
  children,
}) => (
  <Box
    role={role}
    tabIndex={tabIndex}
    aria-label={ariaLabel}
    onPointerDown={onPointerDown}
    onKeyDown={onKeyDown}
    onContextMenu={onPointerDown ? (e) => e.preventDefault() : undefined}
    sx={{
      position: 'relative',
      borderRadius: '20px',
      background: `linear-gradient(180deg, color-mix(in srgb, ${color} 92%, white) 0%, ${color} 100%)`,
      boxShadow: [
        playing
          ? '0 0 0 3px #fffdf5, 0 0 0 6px oklch(0.8 0.19 95)'
          : selected
            ? `0 0 0 3px #fffdf5, 0 0 0 6px ${color}`
            : null,
        `0 3px 0 color-mix(in srgb, ${color} 58%, black)`,
        '0 5px 12px -5px rgba(20,20,20,.25)',
      ]
        .filter(Boolean)
        .join(', '),
      cursor: onPointerDown ? 'grab' : 'default',
      touchAction: onPointerDown ? 'none' : undefined,
      userSelect: 'none',
      WebkitTouchCallout: onPointerDown ? 'none' : undefined,
      WebkitUserDrag: onPointerDown ? 'none' : undefined,
      outline: 'none',
      display: 'flex',
      flexDirection: 'column',
      opacity: dimmed ? 0.32 : 1,
      transform: dimmed ? 'scale(0.94)' : popping ? 'scale(1.05)' : 'scale(1)',
      transition:
        'transform .22s cubic-bezier(.34,1.56,.64,1), box-shadow .18s ease, opacity .18s ease',
      animation: playing ? 'kids-playing-bounce 0.7s ease-in-out infinite' : undefined,
      '@keyframes kids-playing-bounce': {
        '0%, 100%': { transform: 'translateY(0) scale(1)' },
        '50%': { transform: 'translateY(-2px) scale(1.02)' },
      },
      '&:hover': onPointerDown
        ? { transform: dimmed ? undefined : 'translateY(-2px) scale(1.015)' }
        : undefined,
      '&:active': onPointerDown ? { cursor: 'grabbing' } : undefined,
      '&:focus-visible': {
        boxShadow: `0 0 0 3px #fffdf5, 0 0 0 6px color-mix(in srgb, ${color} 70%, black)`,
      },
      ...sx,
    }}
  >
    {/* Pins — left edge, plug into the previous brick's holes */}
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        left: '-5px',
        top: 0,
        bottom: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-evenly',
        py: '20px',
        zIndex: 2,
      }}
    >
      {[0, 1].map((i) => (
        <Box
          key={i}
          sx={{
            width: '10px',
            height: '10px',
            borderRadius: '50%',
            bgcolor: `color-mix(in srgb, ${color} 45%, white)`,
            boxShadow: `0 1px 2px rgba(0,0,0,.2), inset 0 0 0 1.5px color-mix(in srgb, ${color} 55%, black)`,
          }}
        />
      ))}
    </Box>

    {/* Holes — right edge, receive the next brick's pins */}
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        right: '1px',
        top: 0,
        bottom: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-evenly',
        py: '20px',
        zIndex: 1,
      }}
    >
      {[0, 1].map((i) => (
        <Box
          key={i}
          sx={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            bgcolor: 'rgba(0,0,0,.2)',
          }}
        />
      ))}
    </Box>

    {children}
  </Box>
);

// ─── DragGhost: floats under the pointer while a brick is being dragged ───

function DragGhost({
  block,
  x,
  y,
  zoomLevel,
}: {
  block: MusicBlock;
  x: number;
  y: number;
  zoomLevel: number;
}) {
  const { t } = useTranslation();
  const width = PLACED_BRICK_WIDTHS.get(block.id) ?? DEFAULT_BRICK_WIDTH;

  return (
    <Box
      aria-hidden
      sx={{
        position: 'fixed',
        left: x,
        top: y,
        transform: `translate(-50%, -62%) rotate(-3deg) scale(${0.9 * zoomLevel})`,
        pointerEvents: 'none',
        zIndex: 2000,
        width: `${width}px`,
        filter: 'drop-shadow(0 14px 22px rgba(0,0,0,0.35))',
      }}
    >
      <BrickShell color={block.color} sx={{ width: '100%', height: `${PLACED_BRICK_H}px` }}>
        <Box sx={{ p: '12px 15px 10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <Typography
            sx={{
              fontWeight: 800,
              fontSize: 15.5,
              color: '#fff',
              textShadow: '0 1px 1px rgba(0,0,0,.18)',
              lineHeight: 1.15,
            }}
          >
            {kidsBlockTitle(t, block.id, block.title)}
          </Typography>
          {block.isRepeatMarker ? (
            <RepeatGlyph type={block.isRepeatMarker} height={PLACED_PREVIEW_H} />
          ) : (
            <NotePreview block={block} height={PLACED_PREVIEW_H} />
          )}
        </Box>
      </BrickShell>
    </Box>
  );
}

// ─── Placed brick (lives in the song rail) ─────────────────────────────────

function PlacedBrickCard({
  item,
  block,
  index,
  width,
  selected,
  showDeleteButton,
  dimmed,
  popping,
  playing,
  previewing,
  previewDisabled,
  onPointerDown,
  onSelect,
  onDelete,
  onTranspose,
  onPreview,
}: {
  item: PlacedBlock;
  block?: MusicBlock;
  index: number;
  width: number;
  selected: boolean;
  showDeleteButton: boolean;
  dimmed: boolean;
  popping: boolean;
  playing: boolean;
  previewing: boolean;
  previewDisabled: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onSelect: () => void;
  onDelete: () => void;
  onTranspose: (delta: number) => void;
  onPreview: () => void;
}) {
  const { t, language } = useTranslation();
  const title = kidsBlockTitle(t, item.id, item.title);
  const isMarker = !!block?.isRepeatMarker;
  const beats = BLOCK_BEATS.get(item.id) ?? 0;
  const badge = isMarker
    ? block!.isRepeatMarker === 'start'
      ? t.kidsRepeatStartBadge
      : t.kidsRepeatEndBadge
    : fillTemplate(pickPlural(language, beats, t.kidsBeatCountOne, t.kidsBeatCountMany), {
        count: formatBeats(beats),
      });
  const a11ySubtitle = isMarker
    ? block!.isRepeatMarker === 'start'
      ? t.kidsLoopStartsHere
      : t.kidsLoopEndsHere
    : `${badge} · #${index + 1}`;

  return (
    <BrickShell
      color={item.color}
      selected={selected}
      dimmed={dimmed}
      popping={popping}
      playing={playing}
      role="button"
      tabIndex={0}
      ariaLabel={fillTemplate(t.kidsPlacedBlockA11y, { title, detail: a11ySubtitle })}
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
        if (event.key === 'Delete' || event.key === 'Backspace') onDelete();
      }}
      sx={{ width: `${width}px`, height: `${PLACED_BRICK_H}px`, flexShrink: 0 }}
    >
      <Box
        sx={{
          p: '12px 15px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          height: '100%',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          {block && !isMarker && (
            <PreviewPlayButton
              label={title}
              playing={previewing}
              disabled={previewDisabled}
              onClick={onPreview}
            />
          )}
          <Typography
            sx={{
              flex: 1,
              minWidth: 0,
              fontWeight: 800,
              fontSize: 15.5,
              color: '#fff',
              textShadow: '0 1px 1px rgba(0,0,0,.18)',
              lineHeight: 1.15,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {title}
          </Typography>
          <Box
            sx={{
              flexShrink: 0,
              fontSize: 11,
              fontWeight: 800,
              color: '#fff',
              bgcolor: 'rgba(255,255,255,.24)',
              borderRadius: '999px',
              px: '7px',
              py: '1px',
              lineHeight: 1.6,
            }}
          >
            {badge}
          </Box>
        </Box>

        {block && isMarker && (
          <Box sx={{ flex: 1, display: 'flex', alignItems: 'stretch' }}>
            <RepeatGlyph type={block.isRepeatMarker!} height={PLACED_PREVIEW_H} />
          </Box>
        )}

        {block && !isMarker && (
          <Box sx={{ display: 'flex', gap: '7px', alignItems: 'stretch' }}>
            <NotePreview
              block={block}
              height={PLACED_PREVIEW_H}
              transposeSemitones={item.transpose}
            />
            <TransposeArrows
              label={title}
              onUp={() => onTranspose(1)}
              onDown={() => onTranspose(-1)}
              disabledUp={item.transpose >= getTransposeBounds(block).max}
              disabledDown={item.transpose <= getTransposeBounds(block).min}
            />
          </Box>
        )}
      </Box>

      {showDeleteButton && (
        <IconButton
          aria-label={fillTemplate(t.kidsDeleteBlock, { name: title })}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onDelete();
          }}
          sx={{
            position: 'absolute',
            top: 5,
            right: 5,
            width: 30,
            height: 30,
            zIndex: 10,
            bgcolor: 'rgba(255,255,255,.95)',
            color: 'oklch(0.45 0.16 25)',
            boxShadow: '0 2px 6px rgba(0,0,0,.25)',
            '&:hover': { bgcolor: '#fff', transform: 'scale(1.08)' },
          }}
        >
          <Close sx={{ fontSize: 19 }} />
        </IconButton>
      )}
    </BrickShell>
  );
}

// ─── Library brick (lives in the sidebar palette) ──────────────────────────

function LibraryBrickCard({
  block,
  width,
  dimmed,
  transposeSemitones,
  previewing,
  previewDisabled,
  onPointerDown,
  onQuickAdd,
  onTranspose,
  onPreview,
}: {
  block: MusicBlock;
  width: number;
  dimmed: boolean;
  transposeSemitones: number;
  previewing: boolean;
  previewDisabled: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onQuickAdd: () => void;
  onTranspose: (delta: number) => void;
  onPreview: () => void;
}) {
  const { t, language } = useTranslation();
  const title = kidsBlockTitle(t, block.id, block.title);
  const description = kidsBlockDescription(t, block.id, block.description);
  const isMarker = !!block.isRepeatMarker;
  const beats = BLOCK_BEATS.get(block.id) ?? 0;
  const badge = isMarker
    ? block.isRepeatMarker === 'start'
      ? t.kidsRepeatStartBadge
      : t.kidsRepeatEndBadge
    : fillTemplate(pickPlural(language, beats, t.kidsBeatCountOne, t.kidsBeatCountMany), {
        count: formatBeats(beats),
      });

  return (
    <BrickShell
      color={block.color}
      dimmed={dimmed}
      role="button"
      tabIndex={0}
      ariaLabel={fillTemplate(t.kidsLibraryBlockA11y, { title, description: description ?? '' })}
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onQuickAdd();
        }
      }}
      sx={{ width: `${width}px`, height: `${LIBRARY_CARD_H}px`, flexShrink: 0 }}
    >
      <Box
        sx={{
          p: '11px 14px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: '7px',
          height: '100%',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          {!isMarker && (
            <PreviewPlayButton
              label={title}
              playing={previewing}
              disabled={previewDisabled}
              onClick={onPreview}
            />
          )}
          <Typography
            sx={{
              flex: 1,
              minWidth: 0,
              fontWeight: 800,
              fontSize: 14.5,
              color: '#fff',
              textShadow: '0 1px 1px rgba(0,0,0,.18)',
              lineHeight: 1.15,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {title}
          </Typography>
          <Box
            sx={{
              flexShrink: 0,
              fontSize: 10.5,
              fontWeight: 800,
              color: '#fff',
              bgcolor: 'rgba(255,255,255,.24)',
              borderRadius: '999px',
              px: '6px',
              py: '1px',
              lineHeight: 1.6,
            }}
          >
            {badge}
          </Box>
        </Box>

        {isMarker ? (
          <Box sx={{ flex: 1, display: 'flex', alignItems: 'stretch' }}>
            <RepeatGlyph type={block.isRepeatMarker!} height={LIBRARY_PREVIEW_H} />
          </Box>
        ) : (
          <Box sx={{ display: 'flex', gap: '7px', alignItems: 'stretch' }}>
            <NotePreview
              block={block}
              height={LIBRARY_PREVIEW_H}
              transposeSemitones={transposeSemitones}
            />
            <TransposeArrows
              label={title}
              onUp={() => onTranspose(1)}
              onDown={() => onTranspose(-1)}
              disabledUp={transposeSemitones >= getTransposeBounds(block).max}
              disabledDown={transposeSemitones <= getTransposeBounds(block).min}
            />
          </Box>
        )}
      </Box>
    </BrickShell>
  );
}

// ─── Grid brick: a block placed on one instrument's row of the multi-
// instrument grid. Width is purely beat-proportional (no minimum floor) so
// that the same beat position lines up vertically across every row —
// narrow blocks (an eighth or sixteenth note) shed the title/play button
// first, then shrink to a bare colour swatch, rather than padding out and
// throwing off alignment. Transpose/delete controls live in a floating
// toolbar above the block when selected, instead of competing for space
// inside a card that might only be a few pixels wide.

function GridBrickCard({
  item,
  block,
  width,
  height,
  selected,
  dimmed,
  playing,
  previewing,
  previewDisabled,
  onPointerDown,
  onSelect,
  onDelete,
  onTranspose,
  onPreview,
}: {
  item: GridBlock;
  block?: MusicBlock;
  width: number;
  height: number;
  selected: boolean;
  dimmed: boolean;
  playing: boolean;
  previewing: boolean;
  previewDisabled: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onSelect: () => void;
  onDelete: () => void;
  onTranspose: (delta: number) => void;
  onPreview: () => void;
}) {
  const { t } = useTranslation();
  const title = kidsBlockTitle(t, item.id, item.title);
  const showPlay = width >= 40;
  const showTitle = width >= 66;
  const transposeBounds = block
    ? getTransposeBounds(block)
    : { min: -MAX_TRANSPOSE, max: MAX_TRANSPOSE };
  const showHeaderRow = showPlay || showTitle;

  return (
    <BrickShell
      color={item.color}
      selected={selected}
      dimmed={dimmed}
      playing={playing}
      role="button"
      tabIndex={0}
      ariaLabel={fillTemplate(t.kidsGridBlockA11y, { title })}
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
        if (event.key === 'Delete' || event.key === 'Backspace') onDelete();
      }}
      sx={{ width: `${width}px`, height: `${height}px`, flexShrink: 0 }}
    >
      <Box
        sx={{
          p: '6px 7px',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
          height: '100%',
          overflow: 'hidden',
        }}
      >
        {showHeaderRow && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '4px', minHeight: 0 }}>
            {showPlay && block && !block.isRepeatMarker && (
              <PreviewPlayButton
                label={title}
                playing={previewing}
                disabled={previewDisabled}
                onClick={onPreview}
              />
            )}
            {showTitle && (
              <Typography
                sx={{
                  flex: 1,
                  minWidth: 0,
                  fontWeight: 800,
                  fontSize: 11,
                  color: '#fff',
                  textShadow: '0 1px 1px rgba(0,0,0,.18)',
                  lineHeight: 1.2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {title}
              </Typography>
            )}
          </Box>
        )}

        {block && (
          <Box sx={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex' }}>
            <NotePreview
              block={block}
              height={height - (showHeaderRow ? 42 : 12)}
              transposeSemitones={item.transpose}
            />
          </Box>
        )}
      </Box>

      {selected && (
        <Box
          onPointerDown={(event) => event.stopPropagation()}
          sx={{
            position: 'absolute',
            top: '-40px',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: '2px',
            bgcolor: '#fff',
            borderRadius: '999px',
            boxShadow: '0 4px 14px rgba(0,0,0,.28)',
            p: '3px',
            zIndex: 20,
            whiteSpace: 'nowrap',
          }}
        >
          <IconButton
            size="small"
            aria-label={fillTemplate(t.kidsTransposeDown, { name: title })}
            disabled={item.transpose <= transposeBounds.min}
            onClick={() => onTranspose(-1)}
            sx={{ width: 26, height: 26 }}
          >
            <KeyboardArrowDown sx={{ fontSize: 16 }} />
          </IconButton>
          <Typography
            sx={{
              fontSize: 11,
              fontWeight: 800,
              color: 'text.secondary',
              minWidth: 16,
              textAlign: 'center',
            }}
          >
            {item.transpose > 0 ? `+${item.transpose}` : item.transpose}
          </Typography>
          <IconButton
            size="small"
            aria-label={fillTemplate(t.kidsTransposeUp, { name: title })}
            disabled={item.transpose >= transposeBounds.max}
            onClick={() => onTranspose(1)}
            sx={{ width: 26, height: 26 }}
          >
            <KeyboardArrowUp sx={{ fontSize: 16 }} />
          </IconButton>
          <Box sx={{ width: '1px', height: '18px', bgcolor: 'oklch(0.88 0.02 145)', mx: '2px' }} />
          <IconButton
            size="small"
            aria-label={fillTemplate(t.kidsDeleteBlock, { name: title })}
            onClick={onDelete}
            sx={{ width: 26, height: 26, color: 'oklch(0.45 0.16 25)' }}
          >
            <Close sx={{ fontSize: 16 }} />
          </IconButton>
        </Box>
      )}
    </BrickShell>
  );
}

// ─── Instrument row header: label + accent colour for one grid row ────────

function InstrumentRowHeader({
  name,
  color,
  onRemove,
  canRemove,
}: {
  name: string;
  color: string;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Box
      sx={{
        width: `${ROW_HEADER_W}px`,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        p: '8px 6px 8px 12px',
        borderRadius: '14px',
        background: `linear-gradient(180deg, color-mix(in srgb, ${color} 92%, white) 0%, ${color} 100%)`,
        color: '#fff',
        boxShadow: `0 2px 0 color-mix(in srgb, ${color} 58%, black)`,
      }}
    >
      <Typography
        sx={{
          flex: 1,
          minWidth: 0,
          fontWeight: 800,
          fontSize: 12.5,
          textShadow: '0 1px 1px rgba(0,0,0,.18)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {name}
      </Typography>
      {canRemove && (
        <IconButton
          aria-label={fillTemplate(t.kidsRemoveInstrument, { name })}
          size="small"
          onClick={onRemove}
          sx={{ color: '#fff', width: 22, height: 22, bgcolor: 'rgba(255,255,255,.2)' }}
        >
          <Close sx={{ fontSize: 13 }} />
        </IconButton>
      )}
    </Box>
  );
}

// ─── InsertionCaret: the glowing "drop it here" indicator ─────────────────

function InsertionCaret({ height }: { height: number }) {
  return (
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        top: 0,
        left: '-3px',
        width: '6px',
        height: `${height}px`,
        borderRadius: '3px',
        bgcolor: 'oklch(0.78 0.19 95)',
        boxShadow: '0 0 0 4px oklch(0.78 0.19 95 / .3), 0 0 14px oklch(0.78 0.19 95 / .8)',
        animation: 'kids-caret-pulse 0.9s ease-in-out infinite',
        zIndex: 6,
        pointerEvents: 'none',
        '@keyframes kids-caret-pulse': {
          '0%, 100%': { opacity: 1, transform: 'scaleY(1)' },
          '50%': { opacity: 0.65, transform: 'scaleY(0.94)' },
        },
      }}
    />
  );
}

// ─── Main component ─────────────────────────────────────────────────────────

type DragOrigin = 'library' | 'placed' | null;

/** A single-track, block-first composition surface for Kids mode. */
export function KidsComposerCanvas({
  score,
  onUpdateScore,
  onPlay,
  onUndo,
  audioPlayer,
  isPlaying,
}: KidsComposerCanvasProps): React.JSX.Element {
  const { t, language } = useTranslation();
  const [placed, setPlaced] = useState<PlacedBlock[]>([]);
  const [dragging, setDragging] = useState<MusicBlock | null>(null);
  const [dragOrigin, setDragOrigin] = useState<DragOrigin>(null);
  const [draggingPlacedIndex, setDraggingPlacedIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [justDroppedIndex, setJustDroppedIndex] = useState<number | null>(null);
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  /** Grid mode: per-row (partIndex) index of whichever block is currently sounding. */
  const [playingGridIndex, setPlayingGridIndex] = useState<Record<number, number>>({});
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<MusicBlockCategory | null>(null);
  const [libraryTranspose, setLibraryTranspose] = useState<Record<string, number>>({});
  const [previewingKey, setPreviewingKey] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<PlacedBlock[]>([]);
  const [zoomLevel, setZoomLevel] = useState(1);

  const [showRealScore, setShowRealScore] = useState(false);
  const [realScoreZoom, setRealScoreZoom] = useState(1);
  const [realScoreHeight, setRealScoreHeight] = useState(320);
  const isGridMode = score.layoutConfig?.kidsGrid !== undefined;
  const [placedByPart, setPlacedByPart] = useState<GridBlock[][]>([]);
  const [selectedGridBlock, setSelectedGridBlock] = useState<{
    partIndex: number;
    blockIndex: number;
  } | null>(null);
  const [gridDragging, setGridDragging] = useState<{
    block: MusicBlock;
    origin: 'library' | { partIndex: number; blockIndex: number };
  } | null>(null);
  const [gridDropTarget, setGridDropTarget] = useState<{
    partIndex: number;
    startBeat: number;
    valid: boolean;
  } | null>(null);
  const [gridPointerPos, setGridPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [instrumentPickerOpen, setInstrumentPickerOpen] = useState(false);

  const railRef = useRef<HTMLDivElement>(null);
  const chainRef = useRef<HTMLDivElement>(null);
  const songRailContainerRef = useRef<HTMLDivElement>(null);
  const placedRef = useRef(placed);
  const placedByPartRef = useRef(placedByPart);
  const gridRowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const gridTimelineRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const movedRef = useRef(false);
  const selectionAnchorRef = useRef<number | null>(null);
  // Tracks the last score object *this component* produced (via onUpdateScore),
  // so the restore effect below can tell "score changed because we edited it"
  // (placed is already correct, skip) apart from "score changed underneath us"
  // (undo/redo/reload — placed is stale, rebuild it from the score).
  const lastAppliedScoreRef = useRef<Score | null>(null);

  useEffect(() => {
    placedRef.current = placed;
  }, [placed]);

  useEffect(() => {
    placedByPartRef.current = placedByPart;
  }, [placedByPart]);

  // Grid mode's placement data rides along in the score's own JSON
  // (`layoutConfig.kidsGrid`), so restoring it on undo/reload/reopen is a
  // direct parse — no signature-matching against note content needed.
  useEffect(() => {
    if (!isGridMode) return;
    const raw = score.layoutConfig?.kidsGrid;
    let parsed: GridBlock[][] | null = null;

    if (raw) {
      try {
        const candidate = JSON.parse(raw);
        if (Array.isArray(candidate)) parsed = candidate;
      } catch {
        parsed = null;
      }
    }

    const next = parsed ?? [];
    while (next.length < score.parts.length) next.push([]);
    setPlacedByPart(next);
  }, [score, isGridMode]);

  // A score stores the actual measures, not a UI-only composition. Rebuild the
  // rail from those measures whenever the score changes from *outside* this
  // component — reopening a saved Kids score, or an undo/redo that swaps in a
  // different score object entirely. Skip it when the score changed because
  // this component itself just produced it (insert/move/delete/transpose
  // already update `placed` directly, in sync with the score they emit) —
  // otherwise every local edit would immediately be re-derived from scratch,
  // which is lossy (see the transpose handling below).
  useEffect(() => {
    if (score === lastAppliedScoreRef.current) return;
    lastAppliedScoreRef.current = score;

    const measures = soundingMeasures(score);
    const restored: PlacedBlock[] = [];
    let index = 0;

    while (index < measures.length) {
      let match: MusicBlock | undefined;
      let matchOffset = 0;

      for (const candidate of KIDS_MUSIC_BLOCKS) {
        // Repeat markers have no measures of their own — an empty signature
        // list would vacuously "match" every position, so exclude them here.
        if (candidate.isRepeatMarker) continue;

        for (let offset = -MAX_TRANSPOSE; offset <= MAX_TRANSPOSE; offset += 1) {
          const signatures = blockSignaturesAtOffset(candidate, offset);

          if (
            signatures.every(
              (signature, sigOffset) => measureSignature(measures[index + sigOffset]) === signature,
            )
          ) {
            match = candidate;
            matchOffset = offset;
            break;
          }
        }
        if (match) break;
      }

      if (!match) {
        index += 1;
        continue;
      }
      restored.push({
        id: match.id,
        title: match.title,
        color: match.color,
        measures: match.measures.length,
        transpose: matchOffset,
      });
      index += match.measures.length;
    }

    setPlaced(restored);
  }, [score]);

  const insertBlock = useCallback(
    (block: MusicBlock, at: number) => {
      const safeIndex = Math.max(0, Math.min(at, placedRef.current.length));
      let updatedScore = score;
      let newItem: PlacedBlock;

      if (block.isRepeatMarker) {
        newItem = {
          id: block.id,
          title: block.title,
          color: block.color,
          measures: 0,
          transpose: 0,
        };
      } else {
        const measureIndex = placedRef.current
          .slice(0, safeIndex)
          .reduce((total, item) => total + item.measures, 0);
        const offset = libraryTranspose[block.id] ?? 0;
        const measures = block.measures.map((data) => {
          const measure = Measure.fromJSON(data);
          return offset ? measure.transpose(offset) : measure;
        });
        updatedScore = insertBlockMeasures(updatedScore, measures, measureIndex);
        newItem = {
          id: block.id,
          title: block.title,
          color: block.color,
          measures: block.measures.length,
          transpose: offset,
        };
      }

      const newPlaced = [
        ...placedRef.current.slice(0, safeIndex),
        newItem,
        ...placedRef.current.slice(safeIndex),
      ];
      updatedScore = syncRepeatMarkers(updatedScore, newPlaced);
      updatedScore = syncTimeSignatures(updatedScore, newPlaced);
      lastAppliedScoreRef.current = updatedScore;
      onUpdateScore?.(updatedScore);
      trackNoteEntry('kids_block', 'note', Math.max(1, block.measures.length));
      setPlaced(newPlaced);
      selectionAnchorRef.current = safeIndex;
      setSelectedIndices(new Set([safeIndex]));
      setJustDroppedIndex(safeIndex);
      window.setTimeout(() => setJustDroppedIndex(null), 260);
    },
    [onUpdateScore, score, libraryTranspose],
  );

  const moveBlock = useCallback(
    (from: number, to: number) => {
      if (from === to || from + 1 === to) return;
      const item = placedRef.current[from];
      const block = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === item?.id);
      if (!item || !block) return;

      const destination = to > from ? to - 1 : to;
      const remaining = placedRef.current.filter((_, index) => index !== from);
      const newPlaced = [...remaining.slice(0, destination), item, ...remaining.slice(destination)];

      let updatedScore = score;

      if (!block.isRepeatMarker) {
        const startMeasure = placedRef.current
          .slice(0, from)
          .reduce((sum, placedBlock) => sum + placedBlock.measures, 0);
        for (let offset = item.measures - 1; offset >= 0; offset -= 1)
          updatedScore = updatedScore.deleteMeasure(startMeasure + offset);

        const destinationMeasure = remaining
          .slice(0, destination)
          .reduce((sum, placedBlock) => sum + placedBlock.measures, 0);
        updatedScore = insertBlockMeasures(
          updatedScore,
          block.measures.map((data) => {
            const measure = Measure.fromJSON(data);
            return item.transpose ? measure.transpose(item.transpose) : measure;
          }),
          destinationMeasure,
        );
      }

      updatedScore = syncRepeatMarkers(updatedScore, newPlaced);
      updatedScore = syncTimeSignatures(updatedScore, newPlaced);
      lastAppliedScoreRef.current = updatedScore;
      onUpdateScore?.(updatedScore);
      setPlaced(newPlaced);
      selectionAnchorRef.current = destination;
      setSelectedIndices(new Set([destination]));
    },
    [onUpdateScore, score],
  );

  const deleteBlocks = useCallback(
    (indices: number[]) => {
      const targets = new Set(indices);
      if (targets.size === 0) return;
      const current = placedRef.current;

      // Delete real measures from highest start-index to lowest so earlier
      // deletions don't shift the indices later ones depend on.
      const ranges = [...targets]
        .filter((index) => current[index])
        .map((index) => {
          const startMeasure = current
            .slice(0, index)
            .reduce((sum, placedBlock) => sum + placedBlock.measures, 0);
          const block = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === current[index].id);
          return { startMeasure, count: block?.isRepeatMarker ? 0 : current[index].measures };
        })
        .sort((a, b) => b.startMeasure - a.startMeasure);

      let updatedScore = score;

      for (const range of ranges) {
        for (let offset = range.count - 1; offset >= 0; offset -= 1)
          updatedScore = updatedScore.deleteMeasure(range.startMeasure + offset);
      }

      const newPlaced = current.filter((_, currentIndex) => !targets.has(currentIndex));
      updatedScore = syncRepeatMarkers(updatedScore, newPlaced);
      updatedScore = syncTimeSignatures(updatedScore, newPlaced);
      lastAppliedScoreRef.current = updatedScore;
      onUpdateScore?.(updatedScore);
      setPlaced(newPlaced);
      selectionAnchorRef.current = null;
      setSelectedIndices(new Set());
    },
    [onUpdateScore, score],
  );

  // Inserts a run of already-placed blocks as a contiguous group, right after
  // the current selection (or at the end of the rail if nothing's selected).
  // Shared by both the Cmd/Ctrl+V paste path and the duplicate button, which
  // copies then pastes in one step without waiting on `clipboard` state to
  // settle first.
  const pasteItems = useCallback(
    (items: PlacedBlock[]) => {
      if (items.length === 0) return;
      const current = placedRef.current;
      const insertAt = selectedIndices.size > 0 ? Math.max(...selectedIndices) + 1 : current.length;
      const measureIndex = current.slice(0, insertAt).reduce((sum, item) => sum + item.measures, 0);

      let updatedScore = score;
      let measureCursor = measureIndex;
      const newItems: PlacedBlock[] = [];

      for (const item of items) {
        const block = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === item.id);
        if (!block) continue;

        if (!block.isRepeatMarker) {
          const measures = block.measures.map((data) => {
            const measure = Measure.fromJSON(data);
            return item.transpose ? measure.transpose(item.transpose) : measure;
          });
          updatedScore = insertBlockMeasures(updatedScore, measures, measureCursor);
          measureCursor += measures.length;
        }
        newItems.push({ ...item });
      }

      if (newItems.length === 0) return;

      const newPlaced = [...current.slice(0, insertAt), ...newItems, ...current.slice(insertAt)];
      updatedScore = syncRepeatMarkers(updatedScore, newPlaced);
      updatedScore = syncTimeSignatures(updatedScore, newPlaced);
      lastAppliedScoreRef.current = updatedScore;
      onUpdateScore?.(updatedScore);
      trackNoteEntry('kids_block', 'note', newItems.length);
      setPlaced(newPlaced);
      selectionAnchorRef.current = insertAt;
      setSelectedIndices(new Set(newItems.map((_, i) => insertAt + i)));
    },
    [onUpdateScore, score, selectedIndices],
  );

  // Snapshots the current selection into the clipboard (in left-to-right
  // order, regardless of the order the blocks were clicked in) and returns
  // it directly — callers that need to paste right away can't wait for the
  // `clipboard` state update to land first.
  const copySelection = useCallback((): PlacedBlock[] => {
    if (selectedIndices.size === 0) return [];
    const items = [...selectedIndices]
      .sort((a, b) => a - b)
      .map((index) => placedRef.current[index])
      .filter((item): item is PlacedBlock => !!item);
    setClipboard(items);
    return items;
  }, [selectedIndices]);

  const pasteClipboard = useCallback(() => {
    pasteItems(clipboard);
  }, [pasteItems, clipboard]);

  const duplicateSelection = useCallback(() => {
    pasteItems(copySelection());
  }, [copySelection, pasteItems]);

  const zoomIn = useCallback(() => {
    setZoomLevel((z) => Math.min(ZOOM_MAX, Math.round((z + ZOOM_STEP) * 100) / 100));
  }, []);

  const zoomOut = useCallback(() => {
    setZoomLevel((z) => Math.max(ZOOM_MIN, Math.round((z - ZOOM_STEP) * 100) / 100));
  }, []);

  // ── Real-score drawer resize (drag the handle above it up/down) ──
  const handleRealScoreResizeStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const startY = event.clientY;
      const startHeight = realScoreHeight;
      const containerHeight = songRailContainerRef.current?.clientHeight ?? window.innerHeight;
      const maxHeight = Math.max(REAL_SCORE_MIN_HEIGHT, containerHeight - REAL_SCORE_RESERVED_TOP);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        // Dragging up (negative clientY delta) grows the panel, since it's
        // anchored to the bottom of the song rail.
        const delta = startY - moveEvent.clientY;
        const nextHeight = Math.min(
          maxHeight,
          Math.max(REAL_SCORE_MIN_HEIGHT, startHeight + delta),
        );
        setRealScoreHeight(nextHeight);
      };

      const handlePointerUp = () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
      };
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
    },
    [realScoreHeight],
  );

  // ── Multi-instrument grid mutations ──
  // Every mutation rebuilds the whole score from `placedByPart` in one shot
  // (see `buildScoreFromGrid`) rather than patching measures incrementally —
  // gaps, overlaps, and cross-row alignment all fall out of that recompute
  // for free instead of needing to be maintained by hand on every edit.

  const rebuildGridScore = useCallback(
    (nextPlacedByPart: GridBlock[][]) => {
      const updatedScore = buildScoreFromGrid(score, nextPlacedByPart);
      lastAppliedScoreRef.current = updatedScore;
      onUpdateScore?.(updatedScore);
      setPlacedByPart(nextPlacedByPart);
    },
    [score, onUpdateScore],
  );

  const gridBlockOverlaps = useCallback(
    (row: GridBlock[], startBeat: number, beats: number, excludeIndex: number | null) => {
      const end = startBeat + beats;
      return row.some((item, index) => {
        if (index === excludeIndex) return false;
        const itemBeats = BLOCK_BEATS.get(item.id) ?? 0;
        return (
          startBeat < item.startBeat + itemBeats - GRID_EPSILON &&
          end > item.startBeat + GRID_EPSILON
        );
      });
    },
    [],
  );

  const insertGridBlock = useCallback(
    (block: MusicBlock, partIndex: number, startBeat: number) => {
      if (block.isRepeatMarker) return; // repeat markers aren't supported on the grid
      const beats = BLOCK_BEATS.get(block.id) ?? 0;
      const current = placedByPartRef.current;
      const row = current[partIndex] ?? [];
      const snapped = Math.round(startBeat / GRID_SNAP_BEATS) * GRID_SNAP_BEATS;
      if (snapped < 0 || gridBlockOverlaps(row, snapped, beats, null)) return;

      const newItem: GridBlock = {
        id: block.id,
        title: block.title,
        color: block.color,
        measures: block.measures.length,
        transpose: 0,
        startBeat: snapped,
      };
      const newRow = [...row, newItem].sort((a, b) => a.startBeat - b.startBeat);
      const next = current.map((r, i) => (i === partIndex ? newRow : r));
      rebuildGridScore(next);
      trackNoteEntry('kids_block', 'note', Math.max(1, block.measures.length));
      setSelectedGridBlock({ partIndex, blockIndex: newRow.indexOf(newItem) });
    },
    [gridBlockOverlaps, rebuildGridScore],
  );

  const moveGridBlock = useCallback(
    (fromPart: number, blockIndex: number, toPart: number, startBeat: number) => {
      const current = placedByPartRef.current;
      const item = current[fromPart]?.[blockIndex];
      if (!item) return;
      const beats = BLOCK_BEATS.get(item.id) ?? 0;
      const snapped = Math.round(startBeat / GRID_SNAP_BEATS) * GRID_SNAP_BEATS;
      if (snapped < 0) return;

      const destRowWithoutItem =
        fromPart === toPart
          ? (current[toPart] ?? []).filter((_, i) => i !== blockIndex)
          : (current[toPart] ?? []);

      if (gridBlockOverlaps(destRowWithoutItem, snapped, beats, null)) return;

      const movedItem: GridBlock = { ...item, startBeat: snapped };
      const newTargetRow = [...destRowWithoutItem, movedItem].sort(
        (a, b) => a.startBeat - b.startBeat,
      );
      const next = current.map((row, i) => {
        if (i === toPart) return newTargetRow;
        if (i === fromPart) return row.filter((_, idx) => idx !== blockIndex);
        return row;
      });
      rebuildGridScore(next);
      setSelectedGridBlock({ partIndex: toPart, blockIndex: newTargetRow.indexOf(movedItem) });
    },
    [gridBlockOverlaps, rebuildGridScore],
  );

  const deleteGridBlock = useCallback(
    (partIndex: number, blockIndex: number) => {
      const current = placedByPartRef.current;
      const row = current[partIndex];
      if (!row?.[blockIndex]) return;
      const next = current.map((r, i) =>
        i === partIndex ? r.filter((_, idx) => idx !== blockIndex) : r,
      );
      rebuildGridScore(next);
      setSelectedGridBlock(null);
    },
    [rebuildGridScore],
  );

  const transposeGridBlock = useCallback(
    (partIndex: number, blockIndex: number, delta: number) => {
      const current = placedByPartRef.current;
      const item = current[partIndex]?.[blockIndex];
      if (!item) return;
      const catalogBlock = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === item.id);
      const bounds = catalogBlock
        ? getTransposeBounds(catalogBlock)
        : { min: -MAX_TRANSPOSE, max: MAX_TRANSPOSE };
      const nextTranspose = Math.max(bounds.min, Math.min(bounds.max, item.transpose + delta));
      if (nextTranspose === item.transpose) return;
      const next = current.map((row, i) =>
        i === partIndex
          ? row.map((b, idx) => (idx === blockIndex ? { ...b, transpose: nextTranspose } : b))
          : row,
      );
      rebuildGridScore(next);
    },
    [rebuildGridScore],
  );

  const addInstrument = useCallback(
    (preset: InstrumentPreset) => {
      const allowedMax = Math.max(6, score.parts.length, score.layoutConfig?.maxInstruments ?? 6);

      if (score.parts.length >= allowedMax) {
        setInstrumentPickerOpen(false);
        return;
      }

      const instrument = PRESET_INSTRUMENTS[preset].withLanguage(language);
      const clef = instrument.preferredClefs[0] ?? Clef.Treble;
      const newPart = new Part(instrument.name, [new Staff(clef, [])], undefined, instrument);

      // Migrate the single-row chain into grid coordinates the first time a
      // second instrument is added, preserving the existing song's timing.
      // Repeat markers don't carry over — they aren't supported on the grid.
      let nextByPart: GridBlock[][];

      if (!isGridMode) {
        let cursor = 0;
        const migratedRow: GridBlock[] = [];

        for (const item of placedRef.current) {
          const catalogBlock = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === item.id);
          if (catalogBlock?.isRepeatMarker) continue;
          const beats = BLOCK_BEATS.get(item.id) ?? 0;
          migratedRow.push({ ...item, startBeat: cursor });
          cursor += beats;
        }
        nextByPart = [migratedRow, []];
      } else {
        nextByPart = [...placedByPartRef.current, []];
      }

      const scoreWithNewPart = score.addPart(newPart);
      const updatedMax = Math.max(
        scoreWithNewPart.layoutConfig?.maxInstruments ?? 6,
        scoreWithNewPart.parts.length,
      );
      const finalScoreWithPart = scoreWithNewPart.withLayoutConfig({ maxInstruments: updatedMax });
      const updatedScore = buildScoreFromGrid(finalScoreWithPart, nextByPart);
      lastAppliedScoreRef.current = updatedScore;
      onUpdateScore?.(updatedScore);
      setPlacedByPart(nextByPart);
      setSelectedIndices(new Set());
      setSelectedGridBlock(null);
      setInstrumentPickerOpen(false);
    },
    [isGridMode, score, onUpdateScore],
  );

  const removeInstrument = useCallback(
    (partIndex: number) => {
      if (score.parts.length <= 1) return;
      const nextByPart = placedByPartRef.current.filter((_, i) => i !== partIndex);
      const scoreWithoutPart = score.withParts(score.parts.filter((_, i) => i !== partIndex));
      const updatedScore = buildScoreFromGrid(scoreWithoutPart, nextByPart);
      lastAppliedScoreRef.current = updatedScore;
      onUpdateScore?.(updatedScore);
      setPlacedByPart(nextByPart);
      setSelectedGridBlock(null);
    },
    [score, onUpdateScore],
  );

  const transposeBlock = useCallback(
    (index: number, delta: number) => {
      const item = placedRef.current[index];
      if (!item) return;
      const catalogBlock = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === item.id);
      const bounds = catalogBlock
        ? getTransposeBounds(catalogBlock)
        : { min: -MAX_TRANSPOSE, max: MAX_TRANSPOSE };
      const nextTranspose = Math.max(bounds.min, Math.min(bounds.max, item.transpose + delta));
      if (nextTranspose === item.transpose) return;

      const startMeasure = placedRef.current
        .slice(0, index)
        .reduce((sum, placedBlock) => sum + placedBlock.measures, 0);
      let updatedScore = score;

      for (let offset = 0; offset < item.measures; offset += 1) {
        const measureIndex = startMeasure + offset;

        for (let partIndex = 0; partIndex < updatedScore.parts.length; partIndex += 1) {
          for (
            let staffIndex = 0;
            staffIndex < updatedScore.parts[partIndex].staves.length;
            staffIndex += 1
          ) {
            const measure = updatedScore.parts[partIndex].staves[staffIndex].measures[measureIndex];
            if (!measure) continue;
            updatedScore = updatedScore.replaceMeasure(
              partIndex,
              staffIndex,
              measureIndex,
              measure.transpose(delta),
            );
          }
        }
      }
      lastAppliedScoreRef.current = updatedScore;
      onUpdateScore?.(updatedScore);
      setPlaced((current) =>
        current.map((p, i) => (i === index ? { ...p, transpose: nextTranspose } : p)),
      );
    },
    [onUpdateScore, score],
  );

  const transposeLibraryBlock = useCallback((blockId: string, delta: number) => {
    setLibraryTranspose((current) => {
      const catalogBlock = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === blockId);
      const bounds = catalogBlock
        ? getTransposeBounds(catalogBlock)
        : { min: -MAX_TRANSPOSE, max: MAX_TRANSPOSE };
      const next = Math.max(bounds.min, Math.min(bounds.max, (current[blockId] ?? 0) + delta));
      return { ...current, [blockId]: next };
    });
  }, []);

  // Preview a single block on its own, independent of the main song — reuses
  // the shared audioPlayer, so it's disabled while the song itself is playing
  // (both ultimately drive the same Tone.js transport).
  const previewTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    if (isPlaying) setPreviewingKey(null);
  }, [isPlaying]);

  useEffect(
    () => () => {
      if (previewTimeoutRef.current !== null) window.clearTimeout(previewTimeoutRef.current);
    },
    [],
  );

  const previewBlock = useCallback(
    (block: MusicBlock, transposeSemitones: number, key: string) => {
      if (!audioPlayer || isPlaying || block.isRepeatMarker) return;
      if (previewTimeoutRef.current !== null) {
        window.clearTimeout(previewTimeoutRef.current);
        previewTimeoutRef.current = null;
      }

      if (previewingKey === key) {
        audioPlayer.stop();
        setPreviewingKey(null);
        return;
      }

      const measures = block.measures.map((data) => {
        const measure = Measure.fromJSON(data);
        return transposeSemitones ? measure.transpose(transposeSemitones) : measure;
      });
      const previewScore = new Score(
        block.title,
        '',
        PREVIEW_KEY_SIGNATURE,
        [new Part(block.title, [new Staff(Clef.Treble, measures)])],
        score.bpm,
      );

      setPreviewingKey(key);
      void audioPlayer.play(previewScore, 0, false, 100).then((duration) => {
        previewTimeoutRef.current = window.setTimeout(() => {
          setPreviewingKey((current) => (current === key ? null : current));
        }, duration * 1000);
      });
    },
    [audioPlayer, isPlaying, previewingKey, score.bpm],
  );

  const getDropIndex = useCallback(
    (clientX: number) => {
      const chain = chainRef.current;
      if (!chain) return placedRef.current.length;
      const rect = chain.getBoundingClientRect();
      // `rect` reflects the zoomed (post-transform) on-screen box, but the
      // catalog widths below are natural, unscaled pixels — scale them to match.
      const offset = (clientX - rect.left) / zoomLevel;
      const items = placedRef.current;
      let cumulative = 0;

      for (let i = 0; i < items.length; i += 1) {
        const width = PLACED_BRICK_WIDTHS.get(items[i].id) ?? DEFAULT_BRICK_WIDTH;
        if (offset < cumulative + width / 2) return i;
        cumulative += width;
      }
      return items.length;
    },
    [zoomLevel],
  );

  const isOverRail = useCallback((clientX: number, clientY: number) => {
    const rail = railRef.current;
    if (!rail) return false;
    return (
      clientX >= rail.getBoundingClientRect().left &&
      clientX <= rail.getBoundingClientRect().right &&
      clientY >= rail.getBoundingClientRect().top &&
      clientY <= rail.getBoundingClientRect().bottom
    );
  }, []);

  const beginDrag = useCallback(
    (
      block: MusicBlock,
      origin: DragOrigin,
      placedIndex: number | null,
      event: React.PointerEvent,
    ) => {
      dragStartRef.current = { x: event.clientX, y: event.clientY };
      movedRef.current = false;
      setDragging(block);
      setDragOrigin(origin);
      setDraggingPlacedIndex(placedIndex);
      setPointerPos({ x: event.clientX, y: event.clientY });
    },
    [],
  );

  // Live pointer tracking: ghost position, drop-index highlighting, edge auto-scroll.
  useEffect(() => {
    if (!dragging) return;

    const handlePointerMove = (event: PointerEvent) => {
      setPointerPos({ x: event.clientX, y: event.clientY });

      const start = dragStartRef.current;

      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) {
        movedRef.current = true;
      }

      const rail = railRef.current;

      if (rail) {
        const rect = rail.getBoundingClientRect();
        const edge = 46;

        if (event.clientX < rect.left + edge && event.clientX > rect.left - 40) {
          rail.scrollLeft -= 14;
        } else if (event.clientX > rect.right - edge && event.clientX < rect.right + 40) {
          rail.scrollLeft += 14;
        }
      }

      if (isOverRail(event.clientX, event.clientY)) {
        setDropIndex(getDropIndex(event.clientX));
      } else {
        setDropIndex(null);
      }
    };

    const handlePointerUp = (event: PointerEvent) => {
      const moved = movedRef.current;
      const overRail = isOverRail(event.clientX, event.clientY);

      if (dragOrigin === 'library') {
        if (moved && overRail) {
          insertBlock(dragging, getDropIndex(event.clientX));
        } else if (!moved) {
          insertBlock(dragging, placedRef.current.length);
        }
      } else if (dragOrigin === 'placed' && draggingPlacedIndex !== null) {
        if (moved && overRail) {
          moveBlock(draggingPlacedIndex, getDropIndex(event.clientX));
        } else if (!moved) {
          const index = draggingPlacedIndex;

          if (event.shiftKey && selectionAnchorRef.current !== null) {
            const anchor = selectionAnchorRef.current;
            const [lo, hi] = anchor < index ? [anchor, index] : [index, anchor];
            const range = new Set<number>();
            for (let i = lo; i <= hi; i += 1) range.add(i);
            setSelectedIndices(range);
          } else if (event.ctrlKey || event.metaKey) {
            setSelectedIndices((current) => {
              const next = new Set(current);
              if (next.has(index)) next.delete(index);
              else next.add(index);
              return next;
            });
            selectionAnchorRef.current = index;
          } else {
            setSelectedIndices(new Set([index]));
            selectionAnchorRef.current = index;
          }
        }
      }

      dragStartRef.current = null;
      movedRef.current = false;
      setDragging(null);
      setDragOrigin(null);
      setDraggingPlacedIndex(null);
      setDropIndex(null);
      setPointerPos(null);
    };

    const cancelDrag = () => {
      dragStartRef.current = null;
      movedRef.current = false;
      setDragging(null);
      setDragOrigin(null);
      setDraggingPlacedIndex(null);
      setDropIndex(null);
      setPointerPos(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancelDrag();
    };

    // Mobile browsers fire pointercancel (not pointerup) when a system gesture
    // interrupts the touch — without this the ghost brick can be left stranded.
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', cancelDrag);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [dragging, dragOrigin, draggingPlacedIndex, getDropIndex, insertBlock, isOverRail, moveBlock]);

  // ── Grid-mode drag-and-drop ──
  // A parallel, simpler pointer-drag flow for the multi-instrument grid:
  // hit-testing is 2D (which row, which beat) rather than the single-row
  // rail's 1D cumulative-width walk, and drops can land anywhere as long as
  // they don't overlap another block already on that row.

  const beginGridDrag = useCallback(
    (
      block: MusicBlock,
      origin: 'library' | { partIndex: number; blockIndex: number },
      event: React.PointerEvent,
    ) => {
      dragStartRef.current = { x: event.clientX, y: event.clientY };
      movedRef.current = false;
      setGridDragging({ block, origin });
      setGridPointerPos({ x: event.clientX, y: event.clientY });
    },
    [],
  );

  const getGridDropTarget = useCallback(
    (clientX: number, clientY: number): { partIndex: number; startBeat: number } | null => {
      for (let partIndex = 0; partIndex < gridRowRefs.current.length; partIndex += 1) {
        const rowEl = gridRowRefs.current[partIndex];
        if (!rowEl) continue;
        const rect = rowEl.getBoundingClientRect();
        if (clientY < rect.top || clientY > rect.bottom) continue;
        const offsetBeats = (clientX - rect.left) / zoomLevel / PX_PER_BEAT;
        const snapped = Math.max(0, Math.round(offsetBeats / GRID_SNAP_BEATS) * GRID_SNAP_BEATS);
        return { partIndex, startBeat: snapped };
      }
      return null;
    },
    [zoomLevel],
  );

  useEffect(() => {
    if (!gridDragging) return;

    const resolveTarget = (clientX: number, clientY: number) => {
      const target = getGridDropTarget(clientX, clientY);
      if (!target) return null;
      const beats = BLOCK_BEATS.get(gridDragging.block.id) ?? 0;
      const excludeIndex =
        typeof gridDragging.origin === 'object' &&
        gridDragging.origin.partIndex === target.partIndex
          ? gridDragging.origin.blockIndex
          : null;
      const row = placedByPartRef.current[target.partIndex] ?? [];
      const valid = !gridBlockOverlaps(row, target.startBeat, beats, excludeIndex);
      return { ...target, valid };
    };

    const handlePointerMove = (event: PointerEvent) => {
      setGridPointerPos({ x: event.clientX, y: event.clientY });
      const start = dragStartRef.current;

      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) {
        movedRef.current = true;
      }
      setGridDropTarget(resolveTarget(event.clientX, event.clientY));
    };

    const handlePointerUp = (event: PointerEvent) => {
      const moved = movedRef.current;
      const resolved = resolveTarget(event.clientX, event.clientY);
      const origin = gridDragging.origin;

      if (resolved?.valid && moved) {
        if (origin === 'library') {
          insertGridBlock(gridDragging.block, resolved.partIndex, resolved.startBeat);
        } else {
          moveGridBlock(
            origin.partIndex,
            origin.blockIndex,
            resolved.partIndex,
            resolved.startBeat,
          );
        }
      } else if (!moved && origin !== 'library') {
        setSelectedGridBlock(origin);
      }

      dragStartRef.current = null;
      movedRef.current = false;
      setGridDragging(null);
      setGridDropTarget(null);
      setGridPointerPos(null);
    };

    const cancelGridDrag = () => {
      dragStartRef.current = null;
      movedRef.current = false;
      setGridDragging(null);
      setGridDropTarget(null);
      setGridPointerPos(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancelGridDrag();
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', cancelGridDrag);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', cancelGridDrag);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [gridDragging, getGridDropTarget, gridBlockOverlaps, insertGridBlock, moveGridBlock]);

  // Escape clears the current selection (separate from the drag-cancel
  // handler above, which only runs while a brick is actively being dragged).
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && selectedIndices.size > 0) {
        selectionAnchorRef.current = null;
        setSelectedIndices(new Set());
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIndices]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && selectedGridBlock) setSelectedGridBlock(null);
      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        selectedGridBlock &&
        !(document.activeElement instanceof HTMLInputElement)
      ) {
        deleteGridBlock(selectedGridBlock.partIndex, selectedGridBlock.blockIndex);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedGridBlock, deleteGridBlock]);

  // Cmd/Ctrl+C copies the current selection, Cmd/Ctrl+V pastes it. Skipped
  // while a text field (e.g. the block search box) is focused, so normal
  // browser copy/paste there keeps working.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const target = event.target as HTMLElement | null;
      const isEditable =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isEditable) return;

      const key = event.key.toLowerCase();

      if (key === 'c' && selectedIndices.size > 0) {
        event.preventDefault();
        copySelection();
      } else if (key === 'v' && clipboard.length > 0) {
        event.preventDefault();
        pasteClipboard();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIndices, clipboard, copySelection, pasteClipboard]);

  // While playback is running, poll the audio engine's transport position and
  // highlight whichever placed block currently contains the sounding measure.
  useEffect(() => {
    if (!isPlaying || !audioPlayer) {
      setPlayingIndex(null);
      setPlayingGridIndex({});
      return;
    }

    let raf = 0;

    const tick = () => {
      const time = audioPlayer.getCurrentTime();
      const timing = audioPlayer
        .getMeasureTimings()
        .find((t) => time >= t.startTime && time < t.startTime + t.duration);

      if (timing) {
        if (isGridMode) {
          // Grid mode's shared timeline is built one bar (`GRID_BEATS_PER_BAR`
          // beats) per measure, so the sounding measure maps directly to a bar
          // range — find whichever block on each row overlaps it.
          const barStart = timing.measureIndex * GRID_BEATS_PER_BAR;
          const barEnd = barStart + GRID_BEATS_PER_BAR;
          const next: Record<number, number> = {};

          placedByPartRef.current.forEach((row, partIndex) => {
            const blockIndex = row.findIndex((item) => {
              const beats = BLOCK_BEATS.get(item.id) ?? 0;
              return (
                item.startBeat < barEnd - GRID_EPSILON &&
                item.startBeat + beats > barStart + GRID_EPSILON
              );
            });
            if (blockIndex !== -1) next[partIndex] = blockIndex;
          });
          setPlayingGridIndex(next);
        } else {
          let cursor = 0;
          let found: number | null = null;

          for (let i = 0; i < placedRef.current.length; i += 1) {
            const item = placedRef.current[i];

            if (timing.measureIndex >= cursor && timing.measureIndex < cursor + item.measures) {
              found = i;
              break;
            }
            cursor += item.measures;
          }
          setPlayingIndex(found);
        }
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, audioPlayer, isGridMode]);

  // ── Sidebar filtering ──
  const kidsMood = score.layoutConfig?.kidsMood;

  // Whether a block can appear at all in the current mode/song, independent of
  // the search box or the active category tab — used both to decide which
  // category tabs are worth showing and to filter the block list itself.
  const isBlockAvailable = useCallback(
    (b: MusicBlock) => {
      // Repeat markers rely on a linear, single-track chain — not meaningful
      // once a score has multiple independently-timed instrument rows.
      if (isGridMode && b.isRepeatMarker) return false;
      // Curate the chord palette to the song's chosen mood — scores with no
      // mood set (created before this existed) fall back to showing every
      // chord, unfiltered.
      if (b.category === 'chord' && kidsMood && b.mood && b.mood !== kidsMood) return false;
      return true;
    },
    [isGridMode, kidsMood],
  );

  const categories = useMemo(
    () =>
      (Object.keys(CATEGORY_META) as MusicBlockCategory[]).filter((cat) =>
        KIDS_MUSIC_BLOCKS.some((b) => b.category === cat && isBlockAvailable(b)),
      ),
    [isBlockAvailable],
  );

  // If the active tab disappears from under the user (e.g. adding a second
  // instrument hides "Special"), fall back to "all" instead of showing a
  // permanently-empty result with no way to tell why.
  useEffect(() => {
    if (activeCategory && !categories.includes(activeCategory)) {
      setActiveCategory(null);
    }
  }, [activeCategory, categories]);

  const filteredBlocks = useMemo(
    () =>
      KIDS_MUSIC_BLOCKS.filter((b) => {
        if (!isBlockAvailable(b)) return false;
        if (activeCategory && b.category !== activeCategory) return false;
        if (!search) return true;
        const q = search.toLowerCase();
        return (
          b.title.toLowerCase().includes(q) ||
          kidsBlockTitle(t, b.id, b.title).toLowerCase().includes(q) ||
          b.category.toLowerCase().includes(q) ||
          t[CATEGORY_META[b.category].labelKey].toLowerCase().includes(q) ||
          (b.description ?? '').toLowerCase().includes(q) ||
          (kidsBlockDescription(t, b.id, b.description) ?? '').toLowerCase().includes(q)
        );
      }),
    [activeCategory, search, isBlockAvailable, t],
  );

  const grouped = useMemo(() => {
    const map: Partial<Record<MusicBlockCategory, MusicBlock[]>> = {};

    for (const b of filteredBlocks) {
      (map[b.category] ??= []).push(b);
    }
    return map;
  }, [filteredBlocks]);

  const totalBeats = placed.reduce((sum, item) => sum + (BLOCK_BEATS.get(item.id) ?? 0), 0);
  const chainWidth = useMemo(
    () =>
      placed.reduce(
        (sum, item) => sum + (PLACED_BRICK_WIDTHS.get(item.id) ?? DEFAULT_BRICK_WIDTH),
        0,
      ),
    [placed],
  );

  // Every row renders at this same width regardless of its own content, so a
  // shorter instrument's row still lines up with a longer one — plus one
  // trailing empty bar so there's always room to drop something past the end.
  const gridTotalBeats = useMemo(() => {
    const maxEndBeat = Math.max(
      0,
      ...placedByPart.flatMap((row) =>
        row.map((item) => item.startBeat + (BLOCK_BEATS.get(item.id) ?? 0)),
      ),
    );
    const bars = Math.max(1, Math.ceil(maxEndBeat / GRID_BEATS_PER_BAR)) + 1;
    return bars * GRID_BEATS_PER_BAR;
  }, [placedByPart]);

  const instrumentPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!instrumentPickerOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!instrumentPickerRef.current?.contains(event.target as Node)) {
        setInstrumentPickerOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [instrumentPickerOpen]);

  return (
    <Box
      sx={{
        minHeight: 0,
        flex: 1,
        display: 'grid',
        gridTemplateColumns: 'minmax(280px, 400px) minmax(0, 1fr)',
        bgcolor: 'oklch(0.975 0.012 145)',
        '@media (max-width: 767px)': {
          gridTemplateColumns: '1fr',
          gridTemplateRows: 'minmax(0, 1fr) auto',
        },
      }}
    >
      {/* ── Song rail ────────────────────────────────────────────────── */}
      <Box
        ref={songRailContainerRef}
        sx={{
          gridColumn: { xs: 1, md: 2 },
          gridRow: { xs: 1, md: 1 },
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <Box
          sx={{
            px: { xs: 2, sm: 3 },
            py: 1.5,
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'stretch', sm: 'center' },
            justifyContent: 'space-between',
            gap: { xs: 1.25, sm: 2 },
            bgcolor: 'oklch(0.99 0.006 145)',
            borderBottom: '1px solid oklch(0.88 0.025 145)',
          }}
        >
          <Box sx={{ width: { xs: '100%', sm: 'auto' } }}>
            <Typography
              sx={{ fontWeight: 900, fontSize: '1.05rem', color: 'oklch(0.28 0.06 145)' }}
            >
              {t.kidsBuildYourSong}
            </Typography>
            <Typography variant="caption" sx={{ color: 'oklch(0.48 0.035 145)' }}>
              {isGridMode
                ? fillTemplate(
                    pickPlural(
                      language,
                      score.parts.length,
                      t.kidsInstrumentsHintOne,
                      t.kidsInstrumentsHintMany,
                    ),
                    { count: score.parts.length },
                  )
                : selectedIndices.size > 1
                  ? fillTemplate(t.kidsBlocksSelected, { count: selectedIndices.size })
                  : placed.length === 0
                    ? t.kidsEmptyTrackHint
                    : `${fillTemplate(pickPlural(language, placed.length, t.kidsBlockCountOne, t.kidsBlockCountMany), { count: placed.length })} · ${fillTemplate(pickPlural(language, totalBeats, t.kidsBeatCountOne, t.kidsBeatCountMany), { count: formatBeats(totalBeats) })}`}
            </Typography>
          </Box>
          <Box
            sx={{
              display: 'flex',
              flexWrap: { xs: 'wrap', sm: 'nowrap' },
              gap: 1,
              alignItems: 'center',
            }}
          >
            <Box ref={instrumentPickerRef} sx={{ position: 'relative' }}>
              <Button
                aria-label={t.kidsAddAnotherInstrument}
                onClick={() => setInstrumentPickerOpen((open) => !open)}
                startIcon={<Add />}
                sx={{
                  height: 40,
                  px: 1.75,
                  borderRadius: '12px',
                  color: '#fff',
                  textTransform: 'none',
                  fontWeight: 800,
                  fontSize: '0.85rem',
                  bgcolor: 'oklch(0.55 0.14 260)',
                  boxShadow: '0 3px 0 oklch(0.44 0.13 260)',
                  '&:hover': { bgcolor: 'oklch(0.51 0.15 260)' },
                }}
              >
                {t.kidsAddInstrument}
              </Button>
              {instrumentPickerOpen && (
                <Box
                  sx={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    zIndex: 30,
                    width: '260px',
                    bgcolor: '#fff',
                    borderRadius: '16px',
                    boxShadow: '0 10px 30px rgba(0,0,0,.25)',
                    p: 1.25,
                  }}
                >
                  <Typography
                    sx={{
                      fontWeight: 800,
                      fontSize: 12.5,
                      color: 'text.secondary',
                      px: 0.5,
                      pb: 0.75,
                    }}
                  >
                    {t.kidsAddAnInstrument}
                  </Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                    {INSTRUMENT_PICKER_OPTIONS.map(({ preset, emoji }) => (
                      <Box
                        key={preset}
                        component="button"
                        onClick={() => addInstrument(preset)}
                        sx={{
                          border: 'none',
                          cursor: 'pointer',
                          borderRadius: '12px',
                          px: 1,
                          py: 0.75,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 0.5,
                          fontSize: 12,
                          fontWeight: 700,
                          fontFamily: 'inherit',
                          bgcolor: 'oklch(0.96 0.015 145)',
                          '&:hover': { bgcolor: 'oklch(0.92 0.02 145)' },
                        }}
                      >
                        <span>{emoji}</span>
                        <span>{PRESET_INSTRUMENTS[preset].withLanguage(language).name}</span>
                      </Box>
                    ))}
                  </Box>
                </Box>
              )}
            </Box>

            {/* See score toggle button */}
            <Button
              aria-label={showRealScore ? t.kidsHideRealScore : t.kidsSeeRealScore}
              onClick={() => setShowRealScore((prev) => !prev)}
              startIcon={showRealScore ? <VisibilityOff /> : <MenuBook />}
              sx={{
                height: 40,
                px: 1.75,
                borderRadius: '12px',
                color: showRealScore ? '#fff' : 'oklch(0.35 0.1 145)',
                bgcolor: showRealScore ? 'oklch(0.48 0.14 145)' : 'oklch(0.93 0.03 145)',
                boxShadow: showRealScore
                  ? '0 3px 0 oklch(0.38 0.14 145)'
                  : '0 3px 0 oklch(0.84 0.03 145)',
                textTransform: 'none',
                fontWeight: 800,
                fontSize: '0.85rem',
                transition: 'all 0.15s ease',
                '&:hover': {
                  bgcolor: showRealScore ? 'oklch(0.44 0.14 145)' : 'oklch(0.89 0.04 145)',
                },
              }}
            >
              {showRealScore ? t.kidsHideScore : t.kidsSeeScore}
            </Button>
            {!isGridMode && selectedIndices.size > 1 && (
              <IconButton
                aria-label={fillTemplate(t.kidsDeleteSelectedBlocks, {
                  count: selectedIndices.size,
                })}
                onClick={() => deleteBlocks([...selectedIndices])}
                sx={{
                  minWidth: 44,
                  minHeight: 44,
                  color: '#fff',
                  bgcolor: 'oklch(0.58 0.19 25)',
                  boxShadow: '0 3px 0 oklch(0.45 0.17 25)',
                  '&:hover': { bgcolor: 'oklch(0.54 0.2 25)' },
                }}
              >
                <DeleteSweep />
              </IconButton>
            )}
            {isGridMode && selectedGridBlock && (
              <IconButton
                aria-label={t.kidsDeleteSelectedBlock}
                onClick={() =>
                  deleteGridBlock(selectedGridBlock.partIndex, selectedGridBlock.blockIndex)
                }
                sx={{
                  minWidth: 44,
                  minHeight: 44,
                  color: '#fff',
                  bgcolor: 'oklch(0.58 0.19 25)',
                  boxShadow: '0 3px 0 oklch(0.45 0.17 25)',
                  '&:hover': { bgcolor: 'oklch(0.54 0.2 25)' },
                }}
              >
                <DeleteSweep />
              </IconButton>
            )}
            <IconButton
              aria-label={t.zoomOut}
              onClick={zoomOut}
              disabled={zoomLevel <= ZOOM_MIN}
              sx={{
                minWidth: 44,
                minHeight: 44,
                bgcolor: 'oklch(0.94 0.02 145)',
                '&:hover': { bgcolor: 'oklch(0.9 0.03 145)' },
              }}
            >
              <ZoomOut />
            </IconButton>
            <IconButton
              aria-label={t.zoomIn}
              onClick={zoomIn}
              disabled={zoomLevel >= ZOOM_MAX}
              sx={{
                minWidth: 44,
                minHeight: 44,
                bgcolor: 'oklch(0.94 0.02 145)',
                '&:hover': { bgcolor: 'oklch(0.9 0.03 145)' },
              }}
            >
              <ZoomIn />
            </IconButton>
            {!isGridMode && (
              <IconButton
                aria-label={
                  selectedIndices.size > 1
                    ? fillTemplate(t.kidsDuplicateSelectedBlocks, { count: selectedIndices.size })
                    : t.kidsDuplicateSelectedBlock
                }
                onClick={duplicateSelection}
                disabled={selectedIndices.size === 0}
                sx={{
                  minWidth: 44,
                  minHeight: 44,
                  bgcolor: 'oklch(0.94 0.02 145)',
                  '&:hover': { bgcolor: 'oklch(0.9 0.03 145)' },
                }}
              >
                <ContentCopy />
              </IconButton>
            )}
            <IconButton
              aria-label={t.undo}
              onClick={onUndo}
              disabled={!onUndo}
              sx={{
                minWidth: 44,
                minHeight: 44,
                bgcolor: 'oklch(0.94 0.02 145)',
                '&:hover': { bgcolor: 'oklch(0.9 0.03 145)' },
              }}
            >
              <Undo />
            </IconButton>
            <IconButton
              aria-label={t.kidsPlaySong}
              onClick={onPlay}
              disabled={!onPlay}
              sx={{
                minWidth: 44,
                minHeight: 44,
                color: '#fff',
                bgcolor: 'oklch(0.64 0.16 145)',
                boxShadow: '0 3px 0 oklch(0.5 0.14 145)',
                '&:hover': { bgcolor: 'oklch(0.6 0.17 145)' },
                '&.Mui-disabled': { bgcolor: 'oklch(0.9 0.02 145)', color: 'oklch(0.7 0.01 145)' },
              }}
            >
              <PlayArrow />
            </IconButton>
          </Box>
        </Box>

        {!isGridMode && (
          <Box sx={{ px: { xs: 3, sm: 5 }, pt: 2 }}>
            <InstrumentRowHeader
              name={score.parts[0]?.name ?? t.kidsInstrumentFallback}
              color={ROW_ACCENT_COLORS[0]}
              onRemove={() => {}}
              canRemove={false}
            />
          </Box>
        )}

        {!isGridMode && (
          <Box
            ref={railRef}
            data-kids-timeline
            sx={{
              flex: 1,
              overflow: 'auto',
              px: { xs: 3, sm: 5 },
              py: 5,
              touchAction: 'pan-x pan-y',
              backgroundImage:
                'radial-gradient(circle, oklch(0.88 0.03 145 / .55) 1.6px, transparent 1.6px)',
              backgroundSize: '24px 24px',
              backgroundPosition: '10px 10px',
            }}
          >
            {placed.length === 0 ? (
              <Box
                sx={{
                  position: 'relative',
                  width: `${DEFAULT_BRICK_WIDTH + 40}px`,
                  minHeight: `${PLACED_BRICK_H}px`,
                }}
              >
                {dropIndex !== null && dragOrigin && <InsertionCaret height={PLACED_BRICK_H} />}
                <Box
                  ref={chainRef}
                  sx={{
                    width: `${DEFAULT_BRICK_WIDTH + 40}px`,
                    height: `${PLACED_BRICK_H}px`,
                    borderRadius: '20px',
                    border: '3px dashed oklch(0.72 0.09 145)',
                    display: 'grid',
                    placeItems: 'center',
                    textAlign: 'center',
                    px: 2,
                    bgcolor:
                      dropIndex !== null && dragOrigin
                        ? 'oklch(0.93 0.06 145)'
                        : 'oklch(0.97 0.02 145)',
                    transition: 'background-color .15s ease',
                  }}
                >
                  <Box>
                    <Typography sx={{ fontSize: 32, lineHeight: 1 }}>🎵</Typography>
                    <Typography
                      sx={{
                        color: 'oklch(0.45 0.06 145)',
                        fontWeight: 800,
                        fontSize: 14,
                        mt: 1,
                      }}
                    >
                      {t.kidsDropHint}
                    </Typography>
                  </Box>
                </Box>
              </Box>
            ) : (
              <Box
                sx={{
                  position: 'relative',
                  width: `${chainWidth * zoomLevel}px`,
                  height: `${PLACED_BRICK_H * zoomLevel}px`,
                }}
              >
                <Box
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    width: `${chainWidth}px`,
                    height: `${PLACED_BRICK_H}px`,
                    transform: `scale(${zoomLevel})`,
                    transformOrigin: 'top left',
                  }}
                >
                  <Box ref={chainRef} sx={{ position: 'absolute', inset: 0, display: 'flex' }}>
                    {placed.map((item, index) => {
                      const block = KIDS_MUSIC_BLOCKS.find((candidate) => candidate.id === item.id);
                      const isBeingDragged =
                        dragOrigin === 'placed' && draggingPlacedIndex === index;
                      const width = PLACED_BRICK_WIDTHS.get(item.id) ?? DEFAULT_BRICK_WIDTH;

                      return (
                        <Box key={`${item.id}-${index}`} sx={{ position: 'relative' }}>
                          {dropIndex === index && dragging && (
                            <InsertionCaret height={PLACED_BRICK_H} />
                          )}
                          <PlacedBrickCard
                            item={item}
                            block={block}
                            index={index}
                            width={width}
                            selected={selectedIndices.has(index)}
                            showDeleteButton={
                              selectedIndices.size === 1 && selectedIndices.has(index)
                            }
                            dimmed={isBeingDragged}
                            popping={justDroppedIndex === index}
                            playing={playingIndex === index}
                            previewing={previewingKey === `placed-${index}`}
                            previewDisabled={!audioPlayer || !!isPlaying}
                            onPointerDown={(event) => {
                              if (!block) return;
                              beginDrag(block, 'placed', index, event);
                            }}
                            onSelect={() => {
                              selectionAnchorRef.current = index;
                              setSelectedIndices(new Set([index]));
                            }}
                            onDelete={() =>
                              deleteBlocks(
                                selectedIndices.has(index) && selectedIndices.size > 1
                                  ? [...selectedIndices]
                                  : [index],
                              )
                            }
                            onTranspose={(delta) => transposeBlock(index, delta)}
                            onPreview={() =>
                              block && previewBlock(block, item.transpose, `placed-${index}`)
                            }
                          />
                        </Box>
                      );
                    })}
                  </Box>
                  {dropIndex === placed.length && dragging && (
                    <Box sx={{ position: 'absolute', left: `${chainWidth}px`, top: 0 }}>
                      <InsertionCaret height={PLACED_BRICK_H} />
                    </Box>
                  )}
                </Box>
              </Box>
            )}
          </Box>
        )}

        {isGridMode && (
          <Box
            ref={gridTimelineRef}
            data-kids-grid
            sx={{
              flex: 1,
              overflow: 'auto',
              p: { xs: 2, sm: 3 },
              touchAction: 'pan-x pan-y',
              backgroundImage:
                'radial-gradient(circle, oklch(0.88 0.03 145 / .55) 1.6px, transparent 1.6px)',
              backgroundSize: '24px 24px',
              backgroundPosition: '10px 10px',
            }}
          >
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                width: 'max-content',
                pt: '44px',
              }}
            >
              {score.parts.map((part, partIndex) => {
                const row = placedByPart[partIndex] ?? [];
                const rowWidth = gridTotalBeats * PX_PER_BEAT;
                const barLineWidth = GRID_BEATS_PER_BAR * PX_PER_BEAT;

                return (
                  <Box key={partIndex} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                    <InstrumentRowHeader
                      name={part.name}
                      color={ROW_ACCENT_COLORS[partIndex % ROW_ACCENT_COLORS.length]}
                      onRemove={() => removeInstrument(partIndex)}
                      canRemove={score.parts.length > 1}
                    />
                    <Box
                      sx={{
                        position: 'relative',
                        width: `${rowWidth * zoomLevel}px`,
                        height: `${GRID_ROW_H * zoomLevel}px`,
                      }}
                    >
                      <Box
                        ref={(el: HTMLDivElement | null) => {
                          gridRowRefs.current[partIndex] = el;
                        }}
                        data-grid-row={partIndex}
                        sx={{
                          position: 'absolute',
                          inset: 0,
                          width: `${rowWidth}px`,
                          height: `${GRID_ROW_H}px`,
                          transform: `scale(${zoomLevel})`,
                          transformOrigin: 'top left',
                          borderRadius: '14px',
                          bgcolor: 'oklch(0.975 0.015 145)',
                          border: '2px dashed oklch(0.85 0.03 145)',
                          backgroundImage: `repeating-linear-gradient(90deg, oklch(0.85 0.03 145) 0, oklch(0.85 0.03 145) 2px, transparent 2px, transparent ${barLineWidth}px)`,
                        }}
                      >
                        {row.map((item, blockIndex) => {
                          const block = KIDS_MUSIC_BLOCKS.find(
                            (candidate) => candidate.id === item.id,
                          );
                          const beats = BLOCK_BEATS.get(item.id) ?? 0;
                          const isBeingDragged =
                            !!gridDragging &&
                            typeof gridDragging.origin === 'object' &&
                            gridDragging.origin.partIndex === partIndex &&
                            gridDragging.origin.blockIndex === blockIndex;
                          const isSelected =
                            selectedGridBlock?.partIndex === partIndex &&
                            selectedGridBlock?.blockIndex === blockIndex;

                          return (
                            <Box
                              key={`${item.id}-${blockIndex}`}
                              sx={{
                                position: 'absolute',
                                left: `${item.startBeat * PX_PER_BEAT}px`,
                                top: 0,
                                // `row` is sorted by startBeat, so later blocks
                                // stack above earlier ones — matters now that a
                                // short block's padded width (see
                                // MIN_GRID_BLOCK_WIDTH) can visually lap over
                                // whatever comes right after it.
                                zIndex: blockIndex + 1,
                              }}
                            >
                              <GridBrickCard
                                item={item}
                                block={block}
                                width={gridBlockWidth(beats)}
                                height={GRID_ROW_H}
                                selected={isSelected}
                                dimmed={isBeingDragged}
                                playing={playingGridIndex[partIndex] === blockIndex}
                                previewing={previewingKey === `grid-${partIndex}-${blockIndex}`}
                                previewDisabled={!audioPlayer || !!isPlaying}
                                onPointerDown={(event) => {
                                  if (!block) return;
                                  beginGridDrag(block, { partIndex, blockIndex }, event);
                                }}
                                onSelect={() => setSelectedGridBlock({ partIndex, blockIndex })}
                                onDelete={() => deleteGridBlock(partIndex, blockIndex)}
                                onTranspose={(delta) =>
                                  transposeGridBlock(partIndex, blockIndex, delta)
                                }
                                onPreview={() =>
                                  block &&
                                  previewBlock(
                                    block,
                                    item.transpose,
                                    `grid-${partIndex}-${blockIndex}`,
                                  )
                                }
                              />
                            </Box>
                          );
                        })}

                        {gridDragging &&
                          gridDropTarget &&
                          gridDropTarget.partIndex === partIndex && (
                            <Box
                              sx={{
                                position: 'absolute',
                                left: `${gridDropTarget.startBeat * PX_PER_BEAT}px`,
                                top: 0,
                                width: `${gridBlockWidth(BLOCK_BEATS.get(gridDragging.block.id) ?? 0)}px`,
                                height: `${GRID_ROW_H}px`,
                                borderRadius: '12px',
                                border: gridDropTarget.valid
                                  ? '3px solid oklch(0.78 0.19 95)'
                                  : '3px solid oklch(0.58 0.19 25)',
                                bgcolor: gridDropTarget.valid
                                  ? 'oklch(0.78 0.19 95 / .18)'
                                  : 'oklch(0.58 0.19 25 / .12)',
                                pointerEvents: 'none',
                                zIndex: 15,
                              }}
                            />
                          )}
                      </Box>
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}

        {/* Real Score View — height is user-draggable via the handle below */}
        {showRealScore && (
          <Box
            sx={{
              height: `${realScoreHeight}px`,
              minHeight: `${REAL_SCORE_MIN_HEIGHT}px`,
              flexShrink: 0,
              borderTop: '2px solid oklch(0.85 0.03 145)',
              bgcolor: 'background.paper',
              display: 'flex',
              flexDirection: 'column',
              position: 'relative',
              boxShadow: '0 -4px 16px rgba(0,0,0,0.06)',
              zIndex: 10,
            }}
          >
            <Box
              role="separator"
              aria-orientation="horizontal"
              aria-label={t.kidsResizeScorePanel}
              onPointerDown={handleRealScoreResizeStart}
              sx={{
                position: 'absolute',
                top: '-7px',
                left: 0,
                right: 0,
                height: '14px',
                cursor: 'ns-resize',
                touchAction: 'none',
                zIndex: 11,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                '&:hover > span, &:active > span': {
                  bgcolor: 'oklch(0.55 0.14 145)',
                },
              }}
            >
              <Box
                component="span"
                sx={{
                  width: '44px',
                  height: '5px',
                  borderRadius: '999px',
                  bgcolor: 'oklch(0.78 0.03 145)',
                  transition: 'background-color .15s ease',
                }}
              />
            </Box>
            <Box
              sx={{
                px: 2,
                py: 0.75,
                bgcolor: 'oklch(0.96 0.015 145)',
                borderBottom: '1px solid oklch(0.88 0.02 145)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Typography
                sx={{
                  fontWeight: 800,
                  fontSize: 13,
                  color: 'oklch(0.32 0.06 145)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                }}
              >
                🎼 Real Score Notation
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <IconButton
                  size="small"
                  aria-label={t.kidsZoomOutScore}
                  onClick={() => setRealScoreZoom((z) => Math.max(0.4, z - 0.1))}
                  sx={{ width: 28, height: 28 }}
                >
                  <ZoomOut sx={{ fontSize: 16 }} />
                </IconButton>
                <Typography
                  sx={{ fontSize: 12, fontWeight: 700, minWidth: 36, textAlign: 'center' }}
                >
                  {Math.round(realScoreZoom * 100)}%
                </Typography>
                <IconButton
                  size="small"
                  aria-label={t.kidsZoomInScore}
                  onClick={() => setRealScoreZoom((z) => Math.min(2.0, z + 0.1))}
                  sx={{ width: 28, height: 28 }}
                >
                  <ZoomIn sx={{ fontSize: 16 }} />
                </IconButton>
                <IconButton
                  size="small"
                  aria-label={t.kidsCloseScoreView}
                  onClick={() => setShowRealScore(false)}
                  sx={{ width: 28, height: 28, ml: 1 }}
                >
                  <Close sx={{ fontSize: 16 }} />
                </IconButton>
              </Box>
            </Box>
            <Box sx={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}>
              {/* A read-only peek at the real notation, in the same language as the kids UI. */}
              <LanguageProvider language={language}>
                <ScoreCanvas
                  score={score}
                  zoomLevel={realScoreZoom}
                  onZoomIn={() => setRealScoreZoom((z) => Math.min(2.0, z + 0.1))}
                  onZoomOut={() => setRealScoreZoom((z) => Math.max(0.4, z - 0.1))}
                  onResetZoom={() => setRealScoreZoom(1)}
                  onTranspose={() => {}}
                  onAbout={() => {}}
                  audioPlayer={audioPlayer}
                  isPlaying={isPlaying}
                  hideToolbar
                  layoutConfig={{
                    ...DEFAULT_LAYOUT_CONFIG,
                    ...(score.layoutConfig || {}),
                    scoreType: 'classic',
                  }}
                />
              </LanguageProvider>
            </Box>
          </Box>
        )}
      </Box>

      {/* ── Block palette (sidebar) ─────────────────────────────────── */}
      <Box
        sx={{
          gridColumn: { xs: 1, md: 1 },
          gridRow: { xs: 2, md: 1 },
          maxHeight: { xs: '46vh', md: 'none' },
          borderTop: { xs: '1px solid oklch(0.86 0.025 145)', md: 'none' },
          borderRight: { md: '1px solid oklch(0.86 0.025 145)' },
          bgcolor: 'oklch(0.985 0.01 145)',
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <Box
          sx={{
            p: 1.5,
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
            borderBottom: '1px solid oklch(0.9 0.02 145)',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography sx={{ fontWeight: 900, color: 'oklch(0.28 0.06 145)', fontSize: 15 }}>
              {t.kidsPickABlock}
            </Typography>
          </Box>
          <TextField
            size="small"
            placeholder={t.kidsSearchBlocks}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search sx={{ fontSize: 18, color: 'text.secondary' }} />
                </InputAdornment>
              ),
              sx: { borderRadius: '10px', fontSize: 13 },
            }}
          />
          {kidsMood && (
            <Typography sx={{ fontSize: 11.5, color: 'text.secondary', fontWeight: 600 }}>
              {MOOD_META[kidsMood].emoji} {t[MOOD_META[kidsMood].hintKey]}
            </Typography>
          )}
          <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
            {categories.map((cat) => {
              const meta = CATEGORY_META[cat];
              const active = activeCategory === cat;
              return (
                <Box
                  key={cat}
                  component="button"
                  onClick={() => setActiveCategory(active ? null : cat)}
                  sx={{
                    border: 'none',
                    cursor: 'pointer',
                    borderRadius: '999px',
                    px: 1.1,
                    py: 0.45,
                    fontSize: 11,
                    fontWeight: 800,
                    fontFamily: 'inherit',
                    color: active ? '#fff' : 'text.primary',
                    bgcolor: active ? meta.color : `${meta.color}1F`,
                    transition: 'all .15s ease',
                    minHeight: 26,
                  }}
                >
                  {meta.emoji} {t[meta.labelKey]}
                </Box>
              );
            })}
          </Box>
        </Box>

        <Box
          sx={{
            flex: 1,
            overflow: 'auto',
            p: 1.25,
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
          }}
        >
          {categories
            .filter((cat) => grouped[cat]?.length)
            .map((cat) => {
              const meta = CATEGORY_META[cat];
              return (
                <Box key={cat}>
                  <Typography
                    variant="overline"
                    sx={{
                      fontSize: 10,
                      fontWeight: 800,
                      color: 'text.secondary',
                      display: 'block',
                      mb: 0.5,
                    }}
                  >
                    {meta.emoji} {t[meta.labelKey]}
                  </Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {grouped[cat]!.map((block) => {
                      const cardWidth = LIBRARY_CARD_WIDTHS.get(block.id) ?? DEFAULT_BRICK_WIDTH;
                      return (
                        <Box
                          key={block.id}
                          sx={{
                            width: `${cardWidth * zoomLevel}px`,
                            height: `${LIBRARY_CARD_H * zoomLevel}px`,
                          }}
                        >
                          <Box
                            sx={{
                              width: `${cardWidth}px`,
                              height: `${LIBRARY_CARD_H}px`,
                              transform: `scale(${zoomLevel})`,
                              transformOrigin: 'top left',
                            }}
                          >
                            <LibraryBrickCard
                              block={block}
                              width={cardWidth}
                              dimmed={
                                isGridMode
                                  ? !!gridDragging &&
                                    gridDragging.origin === 'library' &&
                                    gridDragging.block.id === block.id
                                  : dragOrigin === 'library' && dragging?.id === block.id
                              }
                              transposeSemitones={libraryTranspose[block.id] ?? 0}
                              previewing={previewingKey === `lib-${block.id}`}
                              previewDisabled={!audioPlayer || !!isPlaying}
                              onPointerDown={(event) =>
                                isGridMode
                                  ? beginGridDrag(block, 'library', event)
                                  : beginDrag(block, 'library', null, event)
                              }
                              onQuickAdd={() => {
                                if (!isGridMode) insertBlock(block, placedRef.current.length);
                              }}
                              onTranspose={(delta) => transposeLibraryBlock(block.id, delta)}
                              onPreview={() =>
                                previewBlock(
                                  block,
                                  libraryTranspose[block.id] ?? 0,
                                  `lib-${block.id}`,
                                )
                              }
                            />
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                </Box>
              );
            })}

          {filteredBlocks.length === 0 && (
            <Typography
              variant="body2"
              sx={{ color: 'text.secondary', p: 2, textAlign: 'center', fontSize: 13 }}
            >
              {search ? fillTemplate(t.kidsNoBlocksMatch, { search }) : t.kidsNoBlocksYet}
            </Typography>
          )}
        </Box>
      </Box>

      {dragging && pointerPos && (
        <DragGhost block={dragging} x={pointerPos.x} y={pointerPos.y} zoomLevel={zoomLevel} />
      )}

      {gridDragging && gridPointerPos && (
        <Box
          aria-hidden
          sx={{
            position: 'fixed',
            left: gridPointerPos.x,
            top: gridPointerPos.y,
            transform: 'translate(-50%, -140%)',
            pointerEvents: 'none',
            zIndex: 2000,
            px: 1.5,
            py: 0.75,
            borderRadius: '999px',
            background: `linear-gradient(180deg, color-mix(in srgb, ${gridDragging.block.color} 92%, white) 0%, ${gridDragging.block.color} 100%)`,
            color: '#fff',
            fontSize: 12.5,
            fontWeight: 800,
            textShadow: '0 1px 1px rgba(0,0,0,.2)',
            boxShadow: '0 8px 18px rgba(0,0,0,.32)',
            whiteSpace: 'nowrap',
          }}
        >
          {kidsBlockTitle(t, gridDragging.block.id, gridDragging.block.title)}
        </Box>
      )}
    </Box>
  );
}
