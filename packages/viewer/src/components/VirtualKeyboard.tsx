import { ChevronLeft, ChevronRight, SwapVert, Undo } from '@mui/icons-material';
import { Box, Divider, IconButton, Paper, Typography } from '@mui/material';
import React, { forwardRef, useEffect, useMemo, useRef } from 'react';

import { Duration } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import {
  EighthNoteIcon,
  HalfNoteIcon,
  QuarterNoteDotIcon,
  QuarterNoteIcon,
  RestIcon,
  SixteenthNoteIcon,
  WholeNoteIcon,
} from './Toolbar/ToolbarIcons';

interface VirtualKeyboardProps {
  activeNotes?: number[]; // MIDI numbers (selection)
  playedNotes?: (number | { midi: number; staffIndex: number })[]; // Currently playing notes
  onNoteClick?: (midi: number) => void;
  minMidi?: number;
  maxMidi?: number;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
  /** Edit-mode two-handed step-entry controls along the top of the piano dock. */
  isEditMode?: boolean;
  selectedDuration?: Duration;
  onDurationChange?: (duration: Duration) => void;
  dotCount?: number;
  onDottedChange?: (count: number) => void;
  onEnterRest?: () => void;
  chordMode?: boolean;
  onChordModeChange?: (chordMode: boolean) => void;
  onStepSelection?: (direction: -1 | 1) => void;
  /** Label of the currently active staff (e.g. "Treble" / "Bass") for multi-staff scores. */
  activeStaffLabel?: string;
  /** Switches focus to the next staff (e.g. Treble ↔ Bass) at the same beat. */
  onSwitchStaff?: () => void;
  onUndo?: () => void;
  canUndo?: boolean;
}

const WHITE_KEY_WIDTH = 44;
const BLACK_KEY_WIDTH = 26;
const PAN_SLOP_PX = 10;

const STEP_DURATIONS: {
  duration: Duration;
  icon: React.ReactNode;
  labelKey: 'whole' | 'half' | 'quarter' | 'eighth' | 'sixteenth';
}[] = [
  { duration: Duration.Whole, icon: <WholeNoteIcon />, labelKey: 'whole' },
  { duration: Duration.Half, icon: <HalfNoteIcon />, labelKey: 'half' },
  {
    duration: Duration.Quarter,
    icon: <QuarterNoteIcon />,
    labelKey: 'quarter',
  },
  { duration: Duration.Eighth, icon: <EighthNoteIcon />, labelKey: 'eighth' },
  {
    duration: Duration.Sixteenth,
    icon: <SixteenthNoteIcon />,
    labelKey: 'sixteenth',
  },
];

export const VirtualKeyboard = forwardRef<HTMLDivElement, VirtualKeyboardProps>(
  (
    {
      activeNotes = [],
      playedNotes = [],
      onNoteClick,
      minMidi = 21, // A0
      maxMidi = 108, // C8
      onScroll,
      isEditMode = false,
      selectedDuration = Duration.Quarter,
      onDurationChange,
      dotCount = 0,
      onDottedChange,
      onEnterRest,
      chordMode = false,
      onChordModeChange,
      onStepSelection,
      activeStaffLabel,
      onSwitchStaff,
      onUndo,
      canUndo = true,
    },
    ref,
  ) => {
    const { t } = useTranslation();
    const internalScrollerRef = useRef<HTMLDivElement | null>(null);
    const centeredOnceRef = useRef(false);
    // Track per-pointer press origins so tapping multi-finger chords is instant while horizontal
    // swipes across the keys scroll the keyboard without entering stray notes.
    const pressedPointersRef = useRef<Map<number, { midi: number; x: number; y: number }>>(
      new Map(),
    );
    const suppressClickUntilRef = useRef(0);

    const setRefs = (el: HTMLDivElement | null) => {
      internalScrollerRef.current = el;
      if (typeof ref === 'function') {
        ref(el);
      } else if (ref) {
        ref.current = el;
      }
    };

    const keys = useMemo(() => {
      const result: { midi: number; octave: number; noteInOctave: number; isBlack: boolean }[] = [];

      for (let midi = minMidi; midi <= maxMidi; midi++) {
        const octave = Math.floor(midi / 12) - 1;
        const noteInOctave = midi % 12;
        const isBlack = [1, 3, 6, 8, 10].includes(noteInOctave);
        result.push({ midi, octave, noteInOctave, isBlack });
      }
      return result;
    }, [minMidi, maxMidi]);

    const whiteKeys = useMemo(() => keys.filter((k) => !k.isBlack), [keys]);

    // Center the keyboard around middle C (C4 = MIDI 60) on initial open so tablet users don't
    // land down at A0.
    useEffect(() => {
      const el = internalScrollerRef.current;
      if (!el || centeredOnceRef.current) return;
      const c4Index = whiteKeys.findIndex((k) => k.midi >= 60);

      if (c4Index >= 0 && el.clientWidth > 0) {
        const targetX = c4Index * WHITE_KEY_WIDTH + 16;
        el.scrollLeft = Math.max(0, targetX - el.clientWidth / 2);
        centeredOnceRef.current = true;
      }
    }, [whiteKeys]);

    const handleKeyPointerDown = (midi: number) => (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      pressedPointersRef.current.set(e.pointerId, { midi, x: e.clientX, y: e.clientY });
    };

    const handleKeyPointerUp = (midi: number) => (e: React.PointerEvent<HTMLElement>) => {
      const entry = pressedPointersRef.current.get(e.pointerId);
      pressedPointersRef.current.delete(e.pointerId);
      if (!entry || entry.midi !== midi) return;
      if (Math.hypot(e.clientX - entry.x, e.clientY - entry.y) <= PAN_SLOP_PX) {
        e.stopPropagation();
        suppressClickUntilRef.current = performance.now() + 400;
        onNoteClick?.(midi);
      }
    };

    const handleKeyPointerCancel = (e: React.PointerEvent<HTMLElement>) => {
      pressedPointersRef.current.delete(e.pointerId);
    };

    const handleKeyClickFallback = (midi: number) => (e: React.MouseEvent<HTMLElement>) => {
      e.stopPropagation();
      if (performance.now() < suppressClickUntilRef.current) return;
      onNoteClick?.(midi);
    };

    const pillBtnSx = (active: boolean) => ({
      minInlineSize: 38,
      minBlockSize: 36,
      px: 1,
      borderRadius: '8px',
      border: '1px solid',
      borderColor: active ? 'primary.main' : 'divider',
      bgcolor: active ? 'rgba(51, 168, 84, 0.14)' : 'transparent',
      color: active ? 'primary.main' : 'text.primary',
      fontWeight: 600,
      fontSize: '0.78rem',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 0.5,
      cursor: 'pointer',
      flexShrink: 0,
      '@media (pointer: coarse)': {
        minInlineSize: 42,
        minBlockSize: 40,
      },
      '&:focus-visible': {
        outline: '2px solid',
        outlineColor: 'primary.main',
      },
      '&.Mui-disabled': { opacity: 0.35 },
    });

    return (
      <Box
        sx={{
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          bgcolor: 'background.paper',
          pb: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        {isEditMode &&
          (onDurationChange || onEnterRest || onChordModeChange || onStepSelection) && (
            <Box
              role="toolbar"
              aria-label={t.familyKeyboard}
              data-analytics-context="virtual_keyboard_toolbar"
              onMouseDown={(e) => e.preventDefault()}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.6,
                px: 'max(12px, env(safe-area-inset-left, 0px))',
                py: 0.6,
                borderBottom: '1px solid',
                borderColor: 'divider',
                overflowX: 'auto',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
              }}
            >
              {onDurationChange && (
                <Box role="group" aria-label={t.ctxDuration} sx={{ display: 'flex', gap: 0.4 }}>
                  {STEP_DURATIONS.map((item) => {
                    const isSelected = selectedDuration === item.duration;
                    return (
                      <Box
                        key={item.duration}
                        component="button"
                        type="button"
                        aria-label={t[item.labelKey]}
                        aria-pressed={isSelected}
                        data-analytics-label={`vk_duration_${item.duration}`}
                        onClick={() => onDurationChange(item.duration)}
                        sx={pillBtnSx(isSelected)}
                      >
                        {item.icon}
                      </Box>
                    );
                  })}
                  {onDottedChange && (
                    <Box
                      component="button"
                      type="button"
                      aria-label={t.dot}
                      aria-pressed={dotCount > 0}
                      data-analytics-label="vk_dot"
                      onClick={() => onDottedChange(dotCount > 0 ? 0 : 1)}
                      sx={pillBtnSx(dotCount > 0)}
                    >
                      <QuarterNoteDotIcon />
                    </Box>
                  )}
                </Box>
              )}

              {onEnterRest && (
                <>
                  <Divider
                    role="separator"
                    orientation="vertical"
                    aria-orientation="vertical"
                    flexItem
                    sx={{ mx: 0.25, my: 0.5 }}
                  />
                  <Box
                    component="button"
                    type="button"
                    aria-label={t.keyboardStepRest}
                    data-analytics-label="vk_enter_rest"
                    onClick={onEnterRest}
                    sx={pillBtnSx(false)}
                  >
                    <RestIcon sx={{ fontSize: 17 }} />
                    <span>{t.rest || 'Rest'}</span>
                  </Box>
                </>
              )}

              {onChordModeChange && (
                <Box
                  component="button"
                  type="button"
                  aria-label={t.keyboardChordMode}
                  aria-pressed={chordMode}
                  data-analytics-label="vk_chord_mode"
                  onClick={() => onChordModeChange(!chordMode)}
                  sx={pillBtnSx(chordMode)}
                >
                  <span>{t.keyboardChordMode}</span>
                </Box>
              )}

              {onSwitchStaff && (
                <Box
                  component="button"
                  type="button"
                  aria-label={t.switchStaff}
                  title={`${t.switchStaff} (Alt+↑/↓)`}
                  data-analytics-label="vk_switch_staff"
                  onClick={onSwitchStaff}
                  sx={pillBtnSx(false)}
                >
                  <SwapVert sx={{ fontSize: 17 }} />
                  {activeStaffLabel && <span>{activeStaffLabel}</span>}
                </Box>
              )}

              <Box sx={{ flex: 1 }} />

              {onStepSelection && (
                <Box sx={{ display: 'flex', gap: 0.4, flexShrink: 0 }}>
                  <IconButton
                    size="small"
                    aria-label={t.previousBeat}
                    data-analytics-label="vk_prev_beat"
                    onClick={() => onStepSelection(-1)}
                    sx={pillBtnSx(false)}
                  >
                    <ChevronLeft sx={{ fontSize: 20 }} />
                  </IconButton>
                  <IconButton
                    size="small"
                    aria-label={t.nextBeat}
                    data-analytics-label="vk_next_beat"
                    onClick={() => onStepSelection(1)}
                    sx={pillBtnSx(false)}
                  >
                    <ChevronRight sx={{ fontSize: 20 }} />
                  </IconButton>
                </Box>
              )}

              {onUndo && (
                <IconButton
                  size="small"
                  aria-label={t.undo}
                  data-analytics-label="vk_undo"
                  disabled={!canUndo}
                  onClick={onUndo}
                  sx={pillBtnSx(false)}
                >
                  <Undo sx={{ fontSize: 18 }} />
                </IconButton>
              )}
            </Box>
          )}

        <Paper
          ref={setRefs}
          onScroll={onScroll}
          elevation={4}
          sx={{
            width: '100%',
            height: 124,
            display: 'flex',
            position: 'relative',
            bgcolor: '#0f172a',
            borderRadius: 0,
            overflowX: 'auto',
            touchAction: 'pan-x',
            WebkitUserSelect: 'none',
            userSelect: 'none',
          }}
        >
          <Box sx={{ display: 'flex', position: 'relative', minWidth: '100%', px: 2 }}>
            {whiteKeys.map((key) => {
              const isActive = activeNotes.includes(key.midi);
              const playingNote = playedNotes.find((n) =>
                typeof n === 'number' ? n === key.midi : n.midi === key.midi,
              );
              const isPlayed = !!playingNote;

              let playedColor = '#34d399'; // default green (RH)

              if (playingNote && typeof playingNote === 'object' && playingNote.staffIndex === 1) {
                playedColor = '#a78bfa'; // purple (LH)
              }

              return (
                <Box
                  key={key.midi}
                  onPointerDown={handleKeyPointerDown(key.midi)}
                  onPointerUp={handleKeyPointerUp(key.midi)}
                  onPointerCancel={handleKeyPointerCancel}
                  onClick={handleKeyClickFallback(key.midi)}
                  sx={{
                    width: WHITE_KEY_WIDTH,
                    height: 114,
                    bgcolor: isPlayed ? playedColor : isActive ? 'warning.light' : '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderBottomLeftRadius: 5,
                    borderBottomRightRadius: 5,
                    flexShrink: 0,
                    cursor: 'pointer',
                    '@media (prefers-reduced-motion: no-preference)': {
                      transition: 'background-color 0.08s ease',
                    },
                    '@media (hover: hover)': {
                      '&:hover': {
                        bgcolor: isPlayed ? playedColor : isActive ? 'warning.main' : '#f1f5f9',
                      },
                    },
                    '&:active': {
                      bgcolor: isPlayed ? playedColor : '#e2e8f0',
                    },
                    display: 'flex',
                    alignItems: 'flex-end',
                    justifyContent: 'center',
                    pb: 1,
                  }}
                >
                  {key.noteInOctave === 0 && (
                    <Typography
                      variant="caption"
                      sx={{
                        color: '#64748b',
                        fontWeight: 700,
                        pointerEvents: 'none',
                      }}
                    >
                      C{key.octave}
                    </Typography>
                  )}
                </Box>
              );
            })}

            {/* Black keys positioned absolutely */}
            {keys.map((key, index) => {
              if (!key.isBlack) return null;

              const whiteKeyIndex = keys.slice(0, index).filter((k) => !k.isBlack).length;
              const leftOffset =
                whiteKeyIndex * WHITE_KEY_WIDTH - Math.round(BLACK_KEY_WIDTH / 2) + 16;

              const isActive = activeNotes.includes(key.midi);
              const playingNote = playedNotes.find((n) =>
                typeof n === 'number' ? n === key.midi : n.midi === key.midi,
              );
              const isPlayed = !!playingNote;

              let playedColor = '#10b981';

              if (playingNote && typeof playingNote === 'object' && playingNote.staffIndex === 1) {
                playedColor = '#8b5cf6';
              }

              return (
                <Box
                  key={key.midi}
                  onPointerDown={handleKeyPointerDown(key.midi)}
                  onPointerUp={handleKeyPointerUp(key.midi)}
                  onPointerCancel={handleKeyPointerCancel}
                  onClick={handleKeyClickFallback(key.midi)}
                  sx={{
                    position: 'absolute',
                    left: leftOffset,
                    top: 0,
                    width: BLACK_KEY_WIDTH,
                    height: 74,
                    bgcolor: isPlayed ? playedColor : isActive ? 'warning.main' : '#1e293b',
                    borderBottomLeftRadius: 4,
                    borderBottomRightRadius: 4,
                    zIndex: 2,
                    cursor: 'pointer',
                    boxShadow: '0 2px 4px rgba(0, 0, 0, 0.35)',
                    '@media (prefers-reduced-motion: no-preference)': {
                      transition: 'background-color 0.08s ease',
                    },
                    '@media (hover: hover)': {
                      '&:hover': {
                        bgcolor: isPlayed ? playedColor : isActive ? 'warning.dark' : '#0f172a',
                      },
                    },
                    '&:active': {
                      bgcolor: isPlayed ? playedColor : '#334155',
                    },
                  }}
                />
              );
            })}
          </Box>
        </Paper>
      </Box>
    );
  },
);
