import { Box, Typography } from '@mui/material';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';

import { Score } from '../../models/Score.js';
import { midiNoteName } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';

// ─── Constants ─────────────────────────────────────────────────────────────

/** Total number of MIDI pitches to display (C0 = 12 ... C8 = 108). */
const MIDI_MIN = 21; // A0
const MIDI_MAX = 108; // C8
const NOTE_HEIGHT = 10; // px per semitone row
const BEAT_WIDTH = 40; // px per quarter-note beat

/** Track colour palette — one colour per part. */
const TRACK_COLORS = [
  '#4A90D9',
  '#E74C3C',
  '#27AE60',
  '#F39C12',
  '#8E44AD',
  '#16A085',
  '#D35400',
  '#2980B9',
];

/** Octave C note rows (for key labels). */
const KEY_LABEL_MIDI = [24, 36, 48, 60, 72, 84, 96]; // C1–C7
const BLACK_KEYS = new Set([1, 3, 6, 8, 10]); // semitone offsets within octave

// ─── Types ─────────────────────────────────────────────────────────────────

interface NoteBar {
  midiNumber: number;
  beatStart: number;
  beatDuration: number;
  partIndex: number;
  label?: string; // e.g. pitch name
}

export interface PianoRollCanvasProps {
  score: Score;
  /** Current playback beat position (0-based). */
  playbackBeat?: number;
  /** Called when the user clicks a note bar (future: select note). */
  onNoteClick?: (partIndex: number, midiNumber: number, beatStart: number) => void;
}

// ─── Duration value map (quarter = 1.0) ────────────────────────────────────

const DURATION_BEATS: Record<string, number> = {
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  sixteenth: 0.25,
  'thirty-second': 0.125,
  'sixty-fourth': 0.0625,
};

function durationToBeats(duration: string, dotCount = 0): number {
  const base = DURATION_BEATS[duration] ?? 1;
  let value = base;
  let dot = base / 2;

  for (let i = 0; i < dotCount; i++) {
    value += dot;
    dot /= 2;
  }
  return value;
}

// ─── Component ─────────────────────────────────────────────────────────────

export const PianoRollCanvas: React.FC<PianoRollCanvasProps> = ({
  score,
  playbackBeat = -1,
  onNoteClick,
}) => {
  const { noteNameStyle } = useTranslation();
  const gridRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // ── Build flat note bars from score ──
  const { bars, totalBeats } = useMemo<{ bars: NoteBar[]; totalBeats: number }>(() => {
    const result: NoteBar[] = [];
    let maxBeat = 0;

    score.parts.forEach((part, partIdx) => {
      part.staves.forEach((staff) => {
        let beatCursor = 0;
        staff.measures.forEach((measure) => {
          const noteSets = measure.voices[0] ?? [];
          noteSets.forEach((ns) => {
            ns.notes.forEach((note) => {
              if (!note.isRest && note.pitch) {
                const dur = durationToBeats(String(note.duration), note.dotCount ?? 0);
                result.push({
                  midiNumber: note.pitch.midiNumber,
                  beatStart: beatCursor,
                  beatDuration: Math.max(dur, 0.0625),
                  partIndex: partIdx,
                });
              }
            });
            // Advance cursor by the first note's duration in the noteSet
            const firstNote = ns.notes[0];

            if (firstNote) {
              beatCursor += durationToBeats(String(firstNote.duration), firstNote.dotCount ?? 0);
            }
          });
          maxBeat = Math.max(maxBeat, beatCursor);
        });
      });
    });

    return { bars: result, totalBeats: Math.max(maxBeat, 4) };
  }, [score]);

  // Selected note state
  const [selectedNote, setSelectedNote] = React.useState<{
    partIndex: number;
    midiNumber: number;
    beatStart: number;
  } | null>(null);

  // ── Draw note bars on canvas ──
  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rows = MIDI_MAX - MIDI_MIN + 1;
    const width = Math.max(totalBeats * BEAT_WIDTH + 60, canvas.clientWidth);
    const height = rows * NOTE_HEIGHT;

    canvas.width = width;
    canvas.height = height;

    ctx.clearRect(0, 0, width, height);

    // Background rows — alternating & black keys
    for (let midi = MIDI_MAX; midi >= MIDI_MIN; midi--) {
      const semitone = midi % 12;
      const y = (MIDI_MAX - midi) * NOTE_HEIGHT;
      ctx.fillStyle = BLACK_KEYS.has(semitone) ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.03)';
      ctx.fillRect(60, y, width - 60, NOTE_HEIGHT);
    }

    // Grid lines (every 4 beats = 1 bar)
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    for (let beat = 0; beat <= totalBeats; beat++) {
      const x = 60 + beat * BEAT_WIDTH;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.globalAlpha = beat % 4 === 0 ? 0.35 : 0.12;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Bar numbers
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '9px system-ui';
    for (let beat = 0; beat <= totalBeats; beat += 4) {
      const x = 60 + beat * BEAT_WIDTH + 3;
      ctx.fillText(String(beat / 4 + 1), x, 10);
    }

    // Piano key column
    for (let midi = MIDI_MAX; midi >= MIDI_MIN; midi--) {
      const semitone = midi % 12;
      const y = (MIDI_MAX - midi) * NOTE_HEIGHT;
      ctx.fillStyle = BLACK_KEYS.has(semitone) ? '#1a1a1a' : '#f0f0f0';
      ctx.fillRect(0, y, 58, NOTE_HEIGHT - 1);

      // C label
      if (semitone === 0) {
        ctx.fillStyle = '#666';
        ctx.font = '8px system-ui';
        ctx.textAlign = 'right';
        ctx.fillText(midiNoteName(midi, noteNameStyle), 56, y + NOTE_HEIGHT - 2);
        ctx.textAlign = 'left';
      }
    }

    // Note bars
    bars.forEach((bar) => {
      if (bar.midiNumber < MIDI_MIN || bar.midiNumber > MIDI_MAX) return;
      const x = 60 + bar.beatStart * BEAT_WIDTH;
      const y = (MIDI_MAX - bar.midiNumber) * NOTE_HEIGHT;
      const w = Math.max(bar.beatDuration * BEAT_WIDTH - 2, 4);
      const h = NOTE_HEIGHT - 1;

      const isSelected =
        selectedNote &&
        selectedNote.partIndex === bar.partIndex &&
        selectedNote.midiNumber === bar.midiNumber &&
        Math.abs(selectedNote.beatStart - bar.beatStart) < 0.01;

      const color = TRACK_COLORS[bar.partIndex % TRACK_COLORS.length];
      ctx.fillStyle = isSelected ? '#FFD700' : color;
      ctx.globalAlpha = isSelected ? 1.0 : 0.85;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(x, y, w, h, 2);
      } else {
        ctx.rect(x, y, w, h);
      }
      ctx.fill();

      if (isSelected) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
    });

    // Playback cursor
    if (playbackBeat >= 0) {
      const cx = 60 + playbackBeat * BEAT_WIDTH;
      ctx.strokeStyle = '#ef5350';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, height);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }, [bars, totalBeats, playbackBeat, selectedNote, noteNameStyle]);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas]);

  // ── Click handler to select notes ──
  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      if (px < 60) return; // piano key column
      const beatClicked = (px - 60) / BEAT_WIDTH;
      const midiClicked = MIDI_MAX - Math.floor(py / NOTE_HEIGHT);
      const hit = bars.find(
        (b) =>
          b.midiNumber === midiClicked &&
          beatClicked >= b.beatStart &&
          beatClicked <= b.beatStart + b.beatDuration,
      );

      if (hit) {
        setSelectedNote({
          partIndex: hit.partIndex,
          midiNumber: hit.midiNumber,
          beatStart: hit.beatStart,
        });
        onNoteClick?.(hit.partIndex, hit.midiNumber, hit.beatStart);
      } else {
        setSelectedNote(null);
      }
    },
    [bars, onNoteClick],
  );

  const rows = MIDI_MAX - MIDI_MIN + 1;
  const canvasHeight = rows * NOTE_HEIGHT;

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflow: 'hidden',
        bgcolor: '#111',
      }}
    >
      {/* Header */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          px: 2,
          py: 0.5,
          bgcolor: 'rgba(255,255,255,0.04)',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          flexShrink: 0,
        }}
      >
        <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>
          🎹 Piano Roll · {score.parts.length} track{score.parts.length !== 1 ? 's' : ''} ·{' '}
          {bars.length} notes
        </Typography>
        {/* Track legend */}
        <Box sx={{ display: 'flex', gap: 1, ml: 2 }}>
          {score.parts.map((part, i) => (
            <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <Box
                sx={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  bgcolor: TRACK_COLORS[i % TRACK_COLORS.length],
                }}
              />
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', fontSize: 10 }}>
                {part.name}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>

      {/* Scrollable canvas area */}
      <Box
        ref={gridRef}
        sx={{
          flex: 1,
          overflow: 'auto',
          cursor: 'crosshair',
        }}
      >
        <canvas
          ref={canvasRef}
          height={canvasHeight}
          style={{ display: 'block', imageRendering: 'pixelated' }}
          onClick={handleCanvasClick}
        />
      </Box>

      {/* Footer key labels */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          px: 2,
          py: 0.5,
          bgcolor: 'rgba(255,255,255,0.03)',
          borderTop: '1px solid rgba(255,255,255,0.06)',
          gap: 1,
          flexShrink: 0,
        }}
      >
        {KEY_LABEL_MIDI.map((midi) => (
          <Typography
            key={midi}
            variant="caption"
            sx={{ color: 'rgba(255,255,255,0.35)', fontSize: 10 }}
          >
            {midiNoteName(midi, noteNameStyle)}
          </Typography>
        ))}
      </Box>
    </Box>
  );
};
