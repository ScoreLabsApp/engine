import { ChevronLeft, ChevronRight, Layers, Undo } from '@mui/icons-material';
import { Box, Divider, IconButton, Tooltip, Typography } from '@mui/material';
import { DRUM_NAMES_EN, Duration, KitPiece, Pitch, Tuning } from '@scorelabs/core';
import React, { useRef } from 'react';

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

interface StepStripProps {
  selectedDuration?: Duration;
  onDurationChange?: (duration: Duration) => void;
  dotCount?: number;
  onDottedChange?: (count: number) => void;
  onEnterRest?: () => void;
  chordMode?: boolean;
  onChordModeChange?: (enabled: boolean) => void;
  onStepSelection?: (direction: -1 | 1) => void;
  onUndo?: () => void;
  canUndo?: boolean;
  ariaLabel: string;
}

const STEP_DURATIONS: {
  duration: Duration;
  labelKey: 'whole' | 'half' | 'quarter' | 'eighth' | 'sixteenth';
  renderIcon: () => React.ReactNode;
}[] = [
  { duration: Duration.Whole, labelKey: 'whole', renderIcon: () => <WholeNoteIcon /> },
  { duration: Duration.Half, labelKey: 'half', renderIcon: () => <HalfNoteIcon /> },
  { duration: Duration.Quarter, labelKey: 'quarter', renderIcon: () => <QuarterNoteIcon /> },
  { duration: Duration.Eighth, labelKey: 'eighth', renderIcon: () => <EighthNoteIcon /> },
  {
    duration: Duration.Sixteenth,
    labelKey: 'sixteenth',
    renderIcon: () => <SixteenthNoteIcon />,
  },
];

const stripBtnSx = (active = false) => ({
  minBlockSize: 36,
  minInlineSize: 36,
  px: 0.75,
  borderRadius: '8px',
  flexShrink: 0,
  border: '1px solid',
  borderColor: active ? 'primary.main' : 'divider',
  bgcolor: active ? 'rgba(51, 168, 84, 0.14)' : 'background.paper',
  color: active ? 'primary.main' : 'text.primary',
  fontSize: '0.78rem',
  fontWeight: 700,
  '@media (pointer: coarse)': {
    minBlockSize: 40,
    minInlineSize: 40,
  },
  '&.Mui-disabled': { opacity: 0.35 },
});

function StepEntryStrip({
  selectedDuration = Duration.Quarter,
  onDurationChange,
  dotCount = 0,
  onDottedChange,
  onEnterRest,
  chordMode = false,
  onChordModeChange,
  onStepSelection,
  onUndo,
  canUndo = true,
  ariaLabel,
}: StepStripProps): React.JSX.Element {
  const { t } = useTranslation();

  return (
    <Box
      role="toolbar"
      aria-label={ariaLabel}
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
        touchAction: 'pan-x',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
      }}
    >
      {onDurationChange && (
        <Box role="group" aria-label={t.ctxDuration} sx={{ display: 'flex', gap: 0.4 }}>
          {STEP_DURATIONS.map((item) => {
            const active = selectedDuration === item.duration;
            return (
              <Tooltip key={item.duration} title={t[item.labelKey]} arrow>
                <IconButton
                  size="small"
                  aria-label={t[item.labelKey]}
                  aria-pressed={active}
                  onClick={() => onDurationChange(item.duration)}
                  sx={stripBtnSx(active)}
                >
                  {item.renderIcon()}
                </IconButton>
              </Tooltip>
            );
          })}
          {onDottedChange && (
            <Tooltip title={t.dot} arrow>
              <IconButton
                size="small"
                aria-label={t.dot}
                aria-pressed={dotCount > 0}
                onClick={() => onDottedChange(dotCount > 0 ? 0 : 1)}
                sx={stripBtnSx(dotCount > 0)}
              >
                <QuarterNoteDotIcon />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      )}

      {(onEnterRest || onChordModeChange) && (
        <Divider orientation="vertical" flexItem sx={{ mx: 0.25, my: 0.4, opacity: 0.45 }} />
      )}

      {onEnterRest && (
        <Tooltip title={t.keyboardStepRest} arrow>
          <IconButton
            size="small"
            aria-label={t.keyboardStepRest}
            onClick={onEnterRest}
            sx={stripBtnSx(false)}
          >
            <RestIcon />
          </IconButton>
        </Tooltip>
      )}

      {onChordModeChange && (
        <Tooltip title={t.keyboardChordMode} arrow>
          <IconButton
            size="small"
            aria-label={t.keyboardChordMode}
            aria-pressed={chordMode}
            onClick={() => onChordModeChange(!chordMode)}
            sx={stripBtnSx(chordMode)}
          >
            <Layers sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      )}

      <Box sx={{ flex: 1 }} />

      {onStepSelection && (
        <Box sx={{ display: 'flex', gap: 0.4 }}>
          <IconButton
            size="small"
            aria-label={t.previousBeat}
            onClick={() => onStepSelection(-1)}
            sx={stripBtnSx(false)}
          >
            <ChevronLeft sx={{ fontSize: 20 }} />
          </IconButton>
          <IconButton
            size="small"
            aria-label={t.nextBeat}
            onClick={() => onStepSelection(1)}
            sx={stripBtnSx(false)}
          >
            <ChevronRight sx={{ fontSize: 20 }} />
          </IconButton>
        </Box>
      )}

      {onUndo && (
        <IconButton
          size="small"
          aria-label={t.undo}
          disabled={!canUndo}
          onClick={onUndo}
          sx={{ ...stripBtnSx(false), mr: 'max(8px, env(safe-area-inset-right, 0px))' }}
        >
          <Undo sx={{ fontSize: 18 }} />
        </IconButton>
      )}
    </Box>
  );
}

export interface TabInputDockProps extends Omit<StepStripProps, 'ariaLabel'> {
  tuning: Tuning;
  capo?: number;
  activeString: number;
  activeFret?: number;
  onSelectString: (stringNumber: number) => void;
  onEnterFretOnString: (stringNumber: number, fret: number, addToChord: boolean) => void;
  onTypeFretDigit: (digit: number) => void;
  onClearFret: () => void;
}

const FRET_COLUMNS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const INLAY_FRETS = new Set([3, 5, 7, 9, 12]);

export function TabInputDock({
  tuning,
  capo = 0,
  activeString,
  activeFret,
  onSelectString,
  onEnterFretOnString,
  onTypeFretDigit,
  onClearFret,
  chordMode = false,
  ...stripProps
}: TabInputDockProps): React.JSX.Element {
  const { t } = useTranslation();
  const pointerDownRef = useRef<{ id: number; x: number; y: number } | null>(null);

  const formatStringPitch = (midi: number): string => {
    const p = new Pitch(midi + capo);
    const alter = p.alter === 1 ? '♯' : p.alter === -1 ? '♭' : '';
    return `${p.step}${alter}${p.octave}`;
  };

  return (
    <Box
      data-testid="tab-input-dock"
      sx={{
        width: '100%',
        bgcolor: 'background.paper',
        pb: 'env(safe-area-inset-bottom, 0px)',
        userSelect: 'none',
      }}
    >
      <StepEntryStrip {...stripProps} chordMode={chordMode} ariaLabel={t.tabInputLabel} />

      <Box
        sx={{
          display: 'flex',
          alignItems: 'stretch',
          gap: 1,
          px: 'max(10px, env(safe-area-inset-left, 0px))',
          py: 0.75,
          overflowX: 'auto',
        }}
      >
        {/* Interactive Fretboard Grid (Strings 1..N × Frets 0..12) */}
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            overflowX: 'auto',
            touchAction: 'pan-x',
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: '10px',
            p: 0.5,
            bgcolor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(15, 23, 42, 0.6)' : 'rgba(248, 250, 252, 0.9)',
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.35, width: 'max-content' }}>
            {tuning.strings.map((openMidi, idx) => {
              const stringNum = idx + 1;
              const isSelectedString = activeString === stringNum;
              return (
                <Box key={stringNum} sx={{ display: 'flex', alignItems: 'center', gap: 0.35 }}>
                  <Box
                    component="button"
                    type="button"
                    aria-label={t.tabStringLabel.replace('{n}', String(stringNum))}
                    aria-pressed={isSelectedString}
                    onClick={() => onSelectString(stringNum)}
                    sx={{
                      minInlineSize: 54,
                      minBlockSize: 30,
                      px: 0.75,
                      borderRadius: '6px',
                      border: '1px solid',
                      borderColor: isSelectedString ? 'primary.main' : 'divider',
                      bgcolor: isSelectedString ? 'primary.main' : 'background.paper',
                      color: isSelectedString ? '#ffffff' : 'text.secondary',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    {stringNum}·{formatStringPitch(openMidi)}
                  </Box>

                  {FRET_COLUMNS.map((fret) => {
                    const isActiveCell = isSelectedString && activeFret === fret;
                    const isInlay = INLAY_FRETS.has(fret);
                    return (
                      <Box
                        key={fret}
                        component="button"
                        type="button"
                        aria-label={`${t.tabStringLabel.replace('{n}', String(stringNum))} fret ${fret}`}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          pointerDownRef.current = {
                            id: e.pointerId,
                            x: e.clientX,
                            y: e.clientY,
                          };
                        }}
                        onPointerUp={(e) => {
                          const start = pointerDownRef.current;
                          pointerDownRef.current = null;
                          if (!start || start.id !== e.pointerId) return;
                          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) return;
                          onEnterFretOnString(stringNum, fret, chordMode);
                        }}
                        sx={{
                          minInlineSize: 38,
                          minBlockSize: 30,
                          px: 0.5,
                          borderRadius: '6px',
                          border: '1px solid',
                          borderColor: isActiveCell
                            ? 'primary.main'
                            : fret === 0
                              ? 'text.disabled'
                              : 'divider',
                          bgcolor: isActiveCell
                            ? 'rgba(51, 168, 84, 0.2)'
                            : isInlay
                              ? 'action.hover'
                              : 'background.paper',
                          color: isActiveCell ? 'primary.main' : 'text.primary',
                          fontSize: '0.78rem',
                          fontWeight: fret === 0 || isInlay ? 700 : 600,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        {fret}
                      </Box>
                    );
                  })}
                </Box>
              );
            })}
          </Box>
        </Box>

        {/* Compact Two-Digit Fret Numpad (0–9 + Clear) for 0–24 Fret Entry */}
        <Box
          role="group"
          aria-label={t.tabInputLabel}
          onMouseDown={(e) => e.preventDefault()}
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(40px, 1fr))',
            gap: 0.4,
            flexShrink: 0,
            pr: 'max(4px, env(safe-area-inset-right, 0px))',
          }}
        >
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((digit) => (
            <Box
              key={digit}
              component="button"
              type="button"
              data-testid={`tab-digit-${digit}`}
              onClick={() => onTypeFretDigit(digit)}
              sx={{
                minInlineSize: 42,
                minBlockSize: 34,
                borderRadius: '8px',
                border: '1px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
                color: 'text.primary',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                '&:active': { bgcolor: 'action.selected' },
              }}
            >
              {digit}
            </Box>
          ))}
          <Box
            component="button"
            type="button"
            onClick={onClearFret}
            sx={{
              gridColumn: 'span 2',
              minBlockSize: 34,
              px: 1,
              borderRadius: '8px',
              border: '1px solid',
              borderColor: 'divider',
              bgcolor: 'background.paper',
              color: 'text.secondary',
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {t.tabClearFret}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

export interface DrumPadDockProps extends Omit<StepStripProps, 'ariaLabel'> {
  pieces: KitPiece[];
  onHitPiece: (piece: KitPiece, addToChord: boolean) => void;
}

export function DrumPadDock({
  pieces,
  onHitPiece,
  chordMode = false,
  ...stripProps
}: DrumPadDockProps): React.JSX.Element {
  const { t } = useTranslation();
  const labels = t as unknown as Record<string, string | undefined>;

  const pieceName = (piece: KitPiece): string =>
    labels[`drum${piece.unpitched}`] ?? DRUM_NAMES_EN[piece.unpitched] ?? `#${piece.unpitched}`;

  return (
    <Box
      data-testid="drum-pad-dock"
      sx={{
        width: '100%',
        bgcolor: 'background.paper',
        pb: 'env(safe-area-inset-bottom, 0px)',
        userSelect: 'none',
      }}
    >
      <StepEntryStrip {...stripProps} chordMode={chordMode} ariaLabel={t.drumPadLabel} />

      <Box
        role="group"
        aria-label={t.drumPadLabel}
        onMouseDown={(e) => e.preventDefault()}
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))',
          gap: 0.75,
          px: 'max(12px, env(safe-area-inset-left, 0px))',
          pr: 'max(12px, env(safe-area-inset-right, 0px))',
          py: 1,
          maxHeight: 170,
          overflowY: 'auto',
        }}
      >
        {pieces.map((piece) => {
          const isFoot = piece.limb === 'foot';
          return (
            <Box
              key={`${piece.unpitched}-${piece.staffPosition}-${piece.notehead ?? 'n'}`}
              component="button"
              type="button"
              onClick={() => onHitPiece(piece, chordMode)}
              sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                minBlockSize: 52,
                p: 1,
                borderRadius: '10px',
                border: '1px solid',
                borderColor: isFoot ? 'rgba(37, 99, 235, 0.4)' : 'rgba(51, 168, 84, 0.4)',
                bgcolor: isFoot ? 'rgba(37, 99, 235, 0.08)' : 'rgba(51, 168, 84, 0.08)',
                color: 'text.primary',
                cursor: 'pointer',
                textAlign: 'left',
                touchAction: 'manipulation',
                '&:active': {
                  transform: 'scale(0.98)',
                  bgcolor: isFoot ? 'rgba(37, 99, 235, 0.18)' : 'rgba(51, 168, 84, 0.18)',
                },
              }}
            >
              <Typography
                component="span"
                sx={{
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  lineHeight: 1.2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  width: '100%',
                }}
              >
                {pieceName(piece)}
              </Typography>
              {piece.key && (
                <Typography
                  component="span"
                  sx={{
                    fontSize: '0.65rem',
                    fontFamily: 'monospace',
                    fontWeight: 700,
                    opacity: 0.65,
                    textTransform: 'uppercase',
                  }}
                >
                  {piece.key}
                </Typography>
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
