import { Check, ChevronLeft, ChevronRight, SkipNext } from '@mui/icons-material';
import { Box, Divider, IconButton, Paper, Tooltip } from '@mui/material';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { useTranslation } from '../contexts/LanguageContext';

export interface TouchChordBarProps {
  mode: 'chord';
  onAppendToken: (token: string) => void;
  onPrevBeat: () => void;
  onNextBeat: () => void;
  onNextBar: () => void;
  onDone: () => void;
}

export interface TouchLyricBarProps {
  mode: 'lyric';
  onHyphenNext: () => void;
  onMelismaNext: () => void;
  onPrevNote: () => void;
  onNextNote: () => void;
  onDone: () => void;
}

export type TouchTextEntryBarProps = TouchChordBarProps | TouchLyricBarProps;

const CHORD_CHIPS: { label: string; token: string }[] = [
  { label: '♯', token: '#' },
  { label: '♭', token: 'b' },
  { label: 'm', token: 'm' },
  { label: '7', token: '7' },
  { label: 'maj7', token: 'maj7' },
  { label: 'm7', token: 'm7' },
  { label: 'sus4', token: 'sus4' },
  { label: 'dim', token: 'dim' },
  { label: 'aug', token: 'aug' },
  { label: 'add9', token: 'add9' },
  { label: '/', token: '/' },
];

const chipSx = {
  minBlockSize: 38,
  minInlineSize: 38,
  px: 1.1,
  borderRadius: '8px',
  border: '1px solid',
  borderColor: 'divider',
  bgcolor: 'background.paper',
  color: 'text.primary',
  fontFamily: 'inherit',
  fontSize: '0.84rem',
  fontWeight: 700,
  cursor: 'pointer',
  flexShrink: 0,
  whiteSpace: 'nowrap',
  touchAction: 'manipulation',
  '&:active': {
    bgcolor: 'action.selected',
  },
};

/**
 * Floating touch accessory bar for Chord Symbol and Lyric entry on tablets/iPadOS.
 *
 * Uses `visualViewport` to stay cleanly above the iPadOS software keyboard and prevents
 * pointer/mouse focus-steal so tapping tokens, hyphens, or beat-step buttons never
 * dismisses the active inline `<input>` / `<textarea>`.
 */
export function TouchTextEntryBar(props: TouchTextEntryBarProps): React.JSX.Element | null {
  const { t } = useTranslation();
  const [viewportBottomInset, setViewportBottomInset] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;

    const update = () => {
      const keyboardHeight = Math.max(0, window.innerHeight - (vv.offsetTop + vv.height));
      setViewportBottomInset(Math.round(keyboardHeight));
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  if (typeof document === 'undefined') return null;

  const keepInputFocus = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return createPortal(
    <Paper
      elevation={6}
      role="toolbar"
      aria-label={props.mode === 'chord' ? t.touchChordBarLabel : t.touchLyricBarLabel}
      data-testid={`touch-${props.mode}-bar`}
      onMouseDown={keepInputFocus}
      onPointerDown={keepInputFocus}
      sx={{
        position: 'fixed',
        left: '50%',
        bottom: `calc(${viewportBottomInset + 10}px + env(safe-area-inset-bottom, 0px))`,
        transform: 'translateX(-50%)',
        zIndex: 3600,
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        px: 1,
        py: 0.6,
        width: 'max-content',
        maxWidth: 'calc(100vw - 20px)',
        overflowX: 'auto',
        touchAction: 'pan-x',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
        borderRadius: '12px',
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        backdropFilter: 'blur(12px)',
        boxShadow: '0 8px 28px -4px rgba(0, 0, 0, 0.28)',
      }}
    >
      {props.mode === 'chord' ? (
        <>
          {CHORD_CHIPS.map((chip) => (
            <Box
              key={chip.token}
              component="button"
              type="button"
              onClick={() => props.onAppendToken(chip.token)}
              sx={chipSx}
            >
              {chip.label}
            </Box>
          ))}
          <Divider orientation="vertical" flexItem sx={{ mx: 0.25, my: 0.35, opacity: 0.45 }} />
          <Tooltip title={t.previousBeat} arrow>
            <IconButton
              size="small"
              aria-label={t.previousBeat}
              onClick={props.onPrevBeat}
              sx={chipSx}
            >
              <ChevronLeft sx={{ fontSize: 20 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title={t.nextBeat} arrow>
            <IconButton size="small" aria-label={t.nextBeat} onClick={props.onNextBeat} sx={chipSx}>
              <ChevronRight sx={{ fontSize: 20 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title={t.nextMeasure} arrow>
            <IconButton
              size="small"
              aria-label={t.nextMeasure}
              onClick={props.onNextBar}
              sx={chipSx}
            >
              <SkipNext sx={{ fontSize: 19 }} />
            </IconButton>
          </Tooltip>
        </>
      ) : (
        <>
          <Box component="button" type="button" onClick={props.onHyphenNext} sx={chipSx}>
            {t.lyricHyphen}
          </Box>
          <Box component="button" type="button" onClick={props.onMelismaNext} sx={chipSx}>
            {t.lyricMelisma}
          </Box>
          <Divider orientation="vertical" flexItem sx={{ mx: 0.25, my: 0.35, opacity: 0.45 }} />
          <Tooltip title={t.previousBeat} arrow>
            <IconButton
              size="small"
              aria-label={t.previousBeat}
              onClick={props.onPrevNote}
              sx={chipSx}
            >
              <ChevronLeft sx={{ fontSize: 20 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title={t.nextBeat} arrow>
            <IconButton size="small" aria-label={t.nextBeat} onClick={props.onNextNote} sx={chipSx}>
              <ChevronRight sx={{ fontSize: 20 }} />
            </IconButton>
          </Tooltip>
        </>
      )}

      <Divider orientation="vertical" flexItem sx={{ mx: 0.25, my: 0.35, opacity: 0.45 }} />
      <IconButton
        size="small"
        aria-label={t.done}
        onClick={props.onDone}
        sx={{
          ...chipSx,
          bgcolor: 'primary.main',
          borderColor: 'primary.main',
          color: '#ffffff',
          '&:hover': { bgcolor: 'primary.dark' },
        }}
      >
        <Check sx={{ fontSize: 19 }} />
      </IconButton>
    </Paper>,
    document.body,
  );
}
