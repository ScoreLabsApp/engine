/* eslint-disable react-refresh/only-export-components */
import React from 'react';

import { MUSIC_FONT_FAMILY } from '../../../rendering/glyphs/smufl';
import { useMusicFont } from '../../hooks/useMusicFont';

/**
 * Palette icons drawn with the score's own music font.
 *
 * The palette used to ask for "Bravura Text", which nothing registers, so its accidentals,
 * tuplet numerals and tremolo strokes fell through to Times or Noto — thinner, differently
 * proportioned, and visibly not what lands on the page. These draw with the same Bravura the
 * renderer loads, in the same staff-space geometry: one em is four spaces and a glyph's
 * baseline is its staff position (see `rendering/glyphs/smufl.ts`).
 *
 * Every icon takes the hand-drawn or text version it replaces as `fallback`, shown until the
 * font has loaded — and for good if it never does.
 */

/** The SMuFL codepoints the palette draws. Palette-only, so they live here, not in the renderer's table. */
export const G = {
  noteDoubleWhole: '\uE1D0',
  noteWhole: '\uE1D2',
  noteHalfUp: '\uE1D3',
  noteQuarterUp: '\uE1D5',
  note8thUp: '\uE1D7',
  note16thUp: '\uE1D9',
  note32ndUp: '\uE1DB',
  note64thUp: '\uE1DD',
  note128thUp: '\uE1DF',
  note256thUp: '\uE1E1',
  augmentationDot: '\uE1E7',
  noteheadDoubleWhole: '\uE0A0',
  noteheadBlack: '\uE0A4',
  noteheadHalf: '\uE0A3',
  stem: '\uE210',
  tremolo: (strokes: number) => String.fromCharCode(0xe220 + strokes - 1),
  buzzRoll: '\uE22A',
  graceNoteAcciaccaturaStemUp: '\uE560',
  graceNoteAppoggiaturaStemUp: '\uE562',
  accidentalFlat: '\uE260',
  accidentalNatural: '\uE261',
  accidentalSharp: '\uE262',
  accidentalDoubleSharp: '\uE263',
  accidentalDoubleFlat: '\uE264',
  accidentalTripleSharp: '\uE265',
  accidentalTripleFlat: '\uE266',
  accidentalQuarterToneFlat: '\uE280',
  accidentalThreeQuarterTonesFlat: '\uE281',
  accidentalQuarterToneSharp: '\uE282',
  accidentalThreeQuarterTonesSharp: '\uE283',
  accidentalParensLeft: '\uE26A',
  accidentalParensRight: '\uE26B',
  accidentalBracketLeft: '\uE26C',
  accidentalBracketRight: '\uE26D',
  restQuarter: '\uE4E5',
  wiggleArpeggiatoUp: '\uEAA9',
  wiggleArpeggiatoUpArrow: '\uEAAD',
  tupletDigit: (digit: number) => String.fromCharCode(0xe880 + digit),
  tupletColon: '\uE88A',
} as const;

/** Stem thickness from Bravura's engraving defaults, for the stems drawn as lines. */
const STEM_THICKNESS = 0.12;

export interface GlyphPart {
  glyph: string;
  /** Staff spaces, SMuFL's y-up. */
  x?: number;
  y?: number;
  /** Relative size — 0.7 for a cue-sized note, say. */
  scale?: number;
  opacity?: number;
}

export interface MusicGlyphIconProps {
  parts: GlyphPart[];
  /** `[left, bottom, right, top]` in staff spaces, y-up — what the icon frames. */
  box: [number, number, number, number];
  /**
   * The side of the framed square in staff spaces. Icons in one family share it so their
   * glyphs come out the same size; left out, the box's larger side is used.
   */
  span?: number;
  /** Rendered size in px. */
  size?: number;
  fallback?: React.ReactNode;
  /** Extra SVG in the same coordinates — staff spaces, but y-down as SVG draws. */
  children?: React.ReactNode;
}

export const MusicGlyphIcon: React.FC<MusicGlyphIconProps> = ({
  parts,
  box,
  span,
  size = 22,
  fallback = null,
  children,
}) => {
  const fontReady = useMusicFont();
  if (!fontReady) return <>{fallback}</>;

  const [left, bottom, right, top] = box;
  const side = span ?? Math.max(right - left, top - bottom);
  const cx = (left + right) / 2;
  const cy = -(bottom + top) / 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`${cx - side / 2} ${cy - side / 2} ${side} ${side}`}
      fill="currentColor"
      overflow="visible"
      aria-hidden
      style={{ display: 'block', flexShrink: 0 }}
    >
      {parts.map((part, i) => (
        <text
          key={i}
          x={part.x ?? 0}
          y={-(part.y ?? 0)}
          fontFamily={MUSIC_FONT_FAMILY}
          fontSize={4 * (part.scale ?? 1)}
          opacity={part.opacity}
        >
          {part.glyph}
        </text>
      ))}
      {children}
    </svg>
  );
};

// ─── Durations ──────────────────────────────────────────────────────────────
// Two frames, one per palette row: whole to 16th all stop at a 3.5-space stem, and 32nd to
// 256th grow their stems to fit the flags. Within a row every notehead is the same size and
// sits on the same baseline, which is what the hand-drawn set could not manage.

const SHORT_NOTE_BOX: [number, number, number, number] = [-0.1, -0.6, 2.4, 3.6];
const LONG_NOTE_BOX: [number, number, number, number] = [-0.1, -0.6, 2.4, 6.4];

const DURATION_GLYPHS: Record<string, { glyph: string; long?: boolean }> = {
  breve: { glyph: G.noteDoubleWhole },
  whole: { glyph: G.noteWhole },
  half: { glyph: G.noteHalfUp },
  quarter: { glyph: G.noteQuarterUp },
  eighth: { glyph: G.note8thUp },
  sixteenth: { glyph: G.note16thUp },
  thirtysecond: { glyph: G.note32ndUp, long: true },
  sixtyfourth: { glyph: G.note64thUp, long: true },
  '128th': { glyph: G.note128thUp, long: true },
  '256th': { glyph: G.note256thUp, long: true },
};

/** Where the longa's breve head sits, so its downward stem ends on the row's frame bottom. */
const LONGA_HEAD_Y = 1.8;
const LONGA_HEAD_X = -0.15;

/**
 * SMuFL has no single-codepoint longa note (only the mensural ones), so it is drawn the way
 * the renderer draws it: a breve head with a stem hanging from its right side.
 */
const LongaGlyphIcon: React.FC<{ fallback: React.ReactNode }> = ({ fallback }) => {
  const headRight = LONGA_HEAD_X + 2.396; // noteheadDoubleWhole's advance
  const stemX = headRight - 0.1;
  return (
    <MusicGlyphIcon
      parts={[{ glyph: G.noteheadDoubleWhole, x: LONGA_HEAD_X, y: LONGA_HEAD_Y }]}
      box={SHORT_NOTE_BOX}
      span={4.6}
      size={24}
      fallback={fallback}
    >
      <line
        x1={stemX}
        x2={stemX}
        y1={-(LONGA_HEAD_Y + 0.55)}
        y2={0.55}
        stroke="currentColor"
        strokeWidth={STEM_THICKNESS + 0.02}
      />
    </MusicGlyphIcon>
  );
};

export function durationGlyphIcon(id: string, fallback: React.ReactNode): React.ReactNode {
  if (id === 'longa') return <LongaGlyphIcon fallback={fallback} />;
  const entry = DURATION_GLYPHS[id];
  if (!entry) return fallback;
  // A glyph narrower than the frame is centred on its notehead column rather than its ink,
  // so a whole note and a flagged eighth line up under each other.
  return entry.long ? (
    <MusicGlyphIcon
      parts={[{ glyph: entry.glyph, x: 0.35 }]}
      box={LONG_NOTE_BOX}
      span={7.2}
      size={28}
      fallback={fallback}
    />
  ) : (
    <MusicGlyphIcon
      parts={[
        {
          glyph: entry.glyph,
          x: entry.glyph === G.noteDoubleWhole ? -0.15 : entry.glyph === G.noteWhole ? 0.2 : 0.35,
        },
      ]}
      box={SHORT_NOTE_BOX}
      span={4.6}
      size={24}
      fallback={fallback}
    />
  );
}

export const RestGlyphIcon: React.FC<{ fallback: React.ReactNode }> = ({ fallback }) => (
  <MusicGlyphIcon
    parts={[{ glyph: G.restQuarter }]}
    box={[0, -1.5, 1.08, 1.5]}
    span={4.2}
    fallback={fallback}
  />
);

/** A quarter note with 1–4 augmentation dots, the dots in the space above the head. */
export const DottedNoteGlyphIcon: React.FC<{ dots: 1 | 2 | 3 | 4; fallback: React.ReactNode }> = ({
  dots,
  fallback,
}) => {
  const dotX = 1.328 + 0.45;
  const parts: GlyphPart[] = [{ glyph: G.noteQuarterUp }];

  for (let i = 0; i < dots; i++) {
    parts.push({ glyph: G.augmentationDot, x: dotX + i * 0.65, y: 0.5 });
  }

  const rightEdge = 1.9 + (dots - 1) * 0.65;
  return (
    <MusicGlyphIcon
      parts={parts}
      box={[0, -0.6, rightEdge, 3.6]}
      span={Math.max(4.6, rightEdge + 0.8)}
      size={24}
      fallback={fallback}
    />
  );
};

/** Grace notes: the small flagged note, with or without the acciaccatura slash. */
export const GraceNoteGlyphIcon: React.FC<{ slashed?: boolean; fallback: React.ReactNode }> = ({
  slashed = false,
  fallback,
}) => (
  <MusicGlyphIcon
    parts={[
      {
        glyph: slashed ? G.graceNoteAcciaccaturaStemUp : G.graceNoteAppoggiaturaStemUp,
        x: slashed ? 0 : 0.07,
      },
    ]}
    box={[0, -0.4, 1.45, 2.15]}
    span={3.4}
    fallback={fallback}
  />
);

/** Cue size: a small quarter note, a full-size one faded beside it for scale. */
export const CueNoteGlyphIcon: React.FC<{ fallback: React.ReactNode }> = ({ fallback }) => (
  <MusicGlyphIcon
    parts={[
      { glyph: G.noteQuarterUp, x: 0, opacity: 0.3 },
      { glyph: G.noteQuarterUp, x: 1.7, scale: 0.65 },
    ]}
    box={[0, -0.6, 2.6, 3.6]}
    span={4.6}
    size={24}
    fallback={fallback}
  />
);

// ─── Accidentals ────────────────────────────────────────────────────────────

const ACCIDENTAL_GLYPHS: Record<string, { glyph: string; box: [number, number, number, number] }> =
  {
    sharp: { glyph: G.accidentalSharp, box: [0, -1.4, 1, 1.4] },
    natural: { glyph: G.accidentalNatural, box: [0, -1.35, 0.67, 1.36] },
    flat: { glyph: G.accidentalFlat, box: [0, -0.7, 0.9, 1.76] },
    'double-sharp': { glyph: G.accidentalDoubleSharp, box: [0, -0.5, 0.99, 0.51] },
    'double-flat': { glyph: G.accidentalDoubleFlat, box: [0, -0.7, 1.64, 1.75] },
    'triple-sharp': { glyph: G.accidentalTripleSharp, box: [0, -1.4, 1.9, 1.4] },
    'triple-flat': { glyph: G.accidentalTripleFlat, box: [0, -0.7, 2.38, 1.75] },
    'quarter-sharp': { glyph: G.accidentalQuarterToneSharp, box: [0, -1.4, 0.72, 1.4] },
    'quarter-flat': { glyph: G.accidentalQuarterToneFlat, box: [0, -0.7, 0.9, 1.76] },
    'three-quarters-sharp': {
      glyph: G.accidentalThreeQuarterTonesSharp,
      box: [0, -1.4, 1.45, 1.4],
    },
    'three-quarters-flat': { glyph: G.accidentalThreeQuarterTonesFlat, box: [0, -0.7, 1.64, 1.76] },
  };

/**
 * One accidental, centred. All five share a frame so a double sharp reads at its true, small
 * size next to a sharp rather than being blown up to match it.
 */
export function accidentalGlyphIcon(
  accidental: string,
  fallback: React.ReactNode,
): React.ReactNode {
  const entry = ACCIDENTAL_GLYPHS[accidental];
  if (!entry) return fallback;
  return (
    <MusicGlyphIcon
      parts={[{ glyph: entry.glyph }]}
      box={entry.box}
      span={4.2}
      fallback={fallback}
    />
  );
}

/** The accidental-display options: an enharmonic pair, a cautionary (♮), an editorial [♮]. */
export const AccidentalDisplayGlyphIcon: React.FC<{
  kind: 'enharmonic' | 'cautionary' | 'bracketed';
  fallback: React.ReactNode;
}> = ({ kind, fallback }) => {
  if (kind === 'enharmonic') {
    return (
      <MusicGlyphIcon
        parts={[
          { glyph: G.accidentalSharp, x: 0 },
          { glyph: G.accidentalFlat, x: 2.1 },
        ]}
        box={[0, -1.4, 3, 1.76]}
        span={3.8}
        fallback={fallback}
      >
        {/* The slash between them — the spelling swaps one for the other. */}
        <line
          x1={1.25}
          y1={1.1}
          x2={1.85}
          y2={-1.1}
          stroke="currentColor"
          strokeWidth={0.14}
          strokeLinecap="round"
        />
      </MusicGlyphIcon>
    );
  }

  const [open, close, gap] =
    kind === 'cautionary'
      ? [G.accidentalParensLeft, G.accidentalParensRight, 0.564]
      : [G.accidentalBracketLeft, G.accidentalBracketRight, 0.308];
  const naturalX = gap + 0.15;
  return (
    <MusicGlyphIcon
      parts={[
        { glyph: open, x: 0 },
        { glyph: G.accidentalNatural, x: naturalX },
        { glyph: close, x: naturalX + 0.67 + 0.15 },
      ]}
      box={[0, -1.35, naturalX + 0.82 + gap, 1.36]}
      span={3.6}
      fallback={fallback}
    />
  );
};

// ─── Tremolos ───────────────────────────────────────────────────────────────

/**
 * A single-note tremolo: a quarter note with the strokes across its stem.
 *
 * A measured tremolo carries the subdivision it stands for — eighths for one stroke on a
 * quarter, sixteenths for two — since that exactness is the only thing separating it from
 * the unmeasured kind on the page.
 */
export const TremoloGlyphIcon: React.FC<{
  strokes: number;
  measured?: boolean;
  fallback: React.ReactNode;
}> = ({ strokes, measured = false, fallback }) => {
  const stemX = 1.18 - STEM_THICKNESS / 2;
  const parts: GlyphPart[] = [
    { glyph: G.noteQuarterUp },
    { glyph: G.tremolo(strokes), x: stemX, y: 2.2 },
  ];

  if (measured) {
    const subdivision = String(4 * 2 ** strokes);
    [...subdivision].forEach((digit, i) =>
      parts.push({ glyph: G.tupletDigit(Number(digit)), x: 1.9 + i * 0.95, y: 2.2, scale: 0.8 }),
    );
  }
  return (
    <MusicGlyphIcon
      parts={parts}
      box={[-0.4, -0.6, measured ? 3.6 : 1.8, 3.6]}
      span={4.6}
      size={24}
      fallback={fallback}
    />
  );
};

/** A buzz roll: a quarter note with the Z across its stem. */
export const BuzzRollGlyphIcon: React.FC<{ fallback: React.ReactNode }> = ({ fallback }) => {
  const stemX = 1.18 - STEM_THICKNESS / 2;
  return (
    <MusicGlyphIcon
      parts={[{ glyph: G.noteQuarterUp }, { glyph: G.buzzRoll, x: stemX, y: 2.2 }]}
      box={[-0.4, -0.6, 1.8, 3.6]}
      span={4.6}
      size={24}
      fallback={fallback}
    />
  );
};

/**
 * A two-note tremolo: two half notes with the strokes struck between their stems.
 *
 * The strokes are drawn as beams rather than the single-note tremolo glyph: between two stems
 * they run most of the gap, parallel to the line joining the heads, and stop short of each stem
 * — the stem-sized glyph floated in the middle of that gap and read as a stray mark.
 */
export const TremoloSpanGlyphIcon: React.FC<{ strokes: number; fallback: React.ReactNode }> = ({
  strokes,
  fallback,
}) => {
  const headW = 1.18;
  const secondX = 2.6;
  const secondY = 0.5;
  const stemTop = 3.4;
  const stem1 = headW - STEM_THICKNESS / 2;
  const stem2 = secondX + headW - STEM_THICKNESS / 2;
  const beamStart = stem1 + 0.3;
  const beamEnd = stem2 - 0.3;
  const slope = secondY / (stem2 - stem1);
  const beamThickness = 0.4;
  const beamStep = 0.7;
  const topBeamY = 2.8;

  const beams = Array.from({ length: strokes }, (_, i) => {
    // Staff-space y-up at the left end of this beam, then flipped for SVG.
    const y0 = topBeamY - i * beamStep + (beamStart - stem1) * slope;
    const y1 = y0 + (beamEnd - beamStart) * slope;
    return (
      <path
        key={i}
        d={`M ${beamStart} ${-y0} L ${beamEnd} ${-y1} L ${beamEnd} ${-(y1 - beamThickness)} L ${beamStart} ${-(y0 - beamThickness)} Z`}
      />
    );
  });

  return (
    <MusicGlyphIcon
      parts={[
        { glyph: G.noteheadHalf, x: 0, y: 0 },
        { glyph: G.noteheadHalf, x: secondX, y: secondY },
      ]}
      box={[0, -0.6, secondX + headW, stemTop + 0.5]}
      span={4.6}
      size={24}
      fallback={fallback}
    >
      <line
        x1={stem1}
        y1={-0.2}
        x2={stem1}
        y2={-stemTop}
        stroke="currentColor"
        strokeWidth={STEM_THICKNESS}
      />
      <line
        x1={stem2}
        y1={-(secondY + 0.2)}
        x2={stem2}
        y2={-(stemTop + secondY)}
        stroke="currentColor"
        strokeWidth={STEM_THICKNESS}
      />
      {beams}
    </MusicGlyphIcon>
  );
};

// ─── Arpeggios ──────────────────────────────────────────────────────────────

/**
 * An arpeggio, built the way the engraver builds one: a run of horizontal wiggle segments,
 * turned on end, with the arrowhead segment at the end the roll travels to. The precomposed
 * `arpeggiatoUp` is a hairline at palette size and matched nothing else in the group.
 */
export const ArpeggioGlyphIcon: React.FC<{
  direction?: 'up' | 'down';
  fallback: React.ReactNode;
}> = ({ direction, fallback }) => {
  const length = 5.1;
  const run = direction
    ? G.wiggleArpeggiatoUp.repeat(3) + G.wiggleArpeggiatoUpArrow
    : G.wiggleArpeggiatoUp.repeat(5);
  // Rotated -90° a run along +x climbs from the origin, arrowhead last. A roll
  // down is the same shape mirrored top to bottom, arrowhead at the foot.
  const transform =
    direction === 'down' ? `translate(0 ${-length}) scale(1 -1) rotate(-90)` : 'rotate(-90)';
  return (
    <MusicGlyphIcon parts={[]} box={[-0.6, 0, 0.6, length]} span={5.5} fallback={fallback}>
      <text transform={transform} fontFamily={MUSIC_FONT_FAMILY} fontSize={4}>
        {run}
      </text>
    </MusicGlyphIcon>
  );
};

/** The non-arpeggio bracket: a square bracket spanning the chord, with a chord beside it. */
export const NonArpeggiateGlyphIcon: React.FC<{ fallback: React.ReactNode }> = ({ fallback }) => (
  <MusicGlyphIcon
    parts={[
      { glyph: G.noteheadBlack, x: 0.9, y: 0 },
      { glyph: G.noteheadBlack, x: 0.9, y: 1 },
      { glyph: G.noteheadBlack, x: 0.9, y: 2 },
    ]}
    box={[0, -0.7, 2.1, 2.7]}
    span={4.2}
    fallback={fallback}
  >
    <path
      d="M 0.55 0.6 H 0.15 V -2.6 H 0.55"
      fill="none"
      stroke="currentColor"
      strokeWidth={0.16}
      strokeLinejoin="miter"
    />
  </MusicGlyphIcon>
);
