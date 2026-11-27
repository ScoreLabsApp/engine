import {
  Close,
  HeadphonesOutlined,
  HelpOutline,
  Pause,
  PlayArrow,
  Videocam,
  VideocamOff,
  VolumeUp,
} from '@mui/icons-material';
import {
  Box,
  Button,
  IconButton,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import React from 'react';

import { useTranslation } from '../../contexts/LanguageContext';
import type { StageMode } from './conductorPrefs';

export interface MaestroTopBarProps {
  mode: StageMode;
  onModeChange: (mode: StageMode) => void;
  isPlaying: boolean;
  onPlayPause: () => void;
  /** Conducting: the tempo you're beating (or the score's, before you start). */
  bpm: number;
  /** How far the last beat landed from the music's, in ms; negative is early. */
  lastOffsetMs: number | null;
  /** Conducting louder or softer than written, as a dynamic marking; null when as written. */
  dynamic: string | null;
  isCameraOn: boolean;
  onToggleCamera: () => void;
  /** The Stage menu: hall, seating, 2D or 3D. */
  stageMenu: React.ReactNode;
  /** The section picked to change its volume with W/S, if any. */
  selection?: { name: string; volume: number; onClear: () => void } | null;
  onHelp: () => void;
  onExit: () => void;
}

const BAR_BUTTON = {
  bgcolor: 'rgba(15, 23, 42, 0.85)',
  color: '#e2e8f0',
  border: '1px solid rgba(255,255,255,0.2)',
  '&:hover': { bgcolor: 'rgba(30, 41, 59, 0.95)' },
} as const;

/** A baton, for the Conduct switch: there's no stock icon for one. */
function BatonIcon(): React.JSX.Element {
  return (
    <Box component="svg" viewBox="0 0 24 24" aria-hidden sx={{ width: 18, height: 18 }}>
      <path d="M4 20 L19 5" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
      <ellipse
        cx="5.2"
        cy="18.8"
        rx="2.2"
        ry="1.5"
        transform="rotate(-45 5.2 18.8)"
        fill="currentColor"
      />
    </Box>
  );
}

/**
 * The stage's one bar: what you're doing (conducting or listening) on the left, with your tempo
 * while you conduct; play, the camera, the Stage menu, help and exit on the right.
 */
export function MaestroTopBar({
  mode,
  onModeChange,
  isPlaying,
  onPlayPause,
  bpm,
  lastOffsetMs,
  dynamic,
  isCameraOn,
  onToggleCamera,
  stageMenu,
  selection = null,
  onHelp,
  onExit,
}: MaestroTopBarProps): React.JSX.Element {
  const { t } = useTranslation();
  const conducting = mode === 'conduct';
  const timing =
    lastOffsetMs === null
      ? null
      : Math.abs(lastOffsetMs) < 65
        ? t.maestroOnBeat
        : (lastOffsetMs < 0 ? t.maestroEarly : t.maestroLate).replace(
            '{{ms}}',
            String(Math.abs(lastOffsetMs)),
          );

  return (
    <Box
      sx={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 20,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        flexWrap: 'wrap',
        px: { xs: 1, sm: 2 },
        py: 1,
        background: 'linear-gradient(rgba(5,8,15,0.85), rgba(5,8,15,0))',
      }}
    >
      <ToggleButtonGroup
        exclusive
        size="small"
        value={mode}
        onChange={(_, next: StageMode | null) => next && onModeChange(next)}
        aria-label={t.maestroModeAria}
        sx={{
          bgcolor: 'rgba(15, 23, 42, 0.85)',
          '& .MuiToggleButton-root': {
            color: '#cbd5e1',
            borderColor: 'rgba(255,255,255,0.2)',
            textTransform: 'none',
            fontWeight: 700,
            gap: 0.75,
            px: 1.5,
          },
          '& .Mui-selected': {
            color: '#0f172a !important',
            bgcolor: '#f59e0b !important',
          },
        }}
      >
        <ToggleButton value="conduct">
          <BatonIcon />
          {t.maestroModeConduct}
        </ToggleButton>
        <ToggleButton value="listen">
          <HeadphonesOutlined sx={{ fontSize: 18 }} />
          {t.maestroModeListen}
        </ToggleButton>
      </ToggleButtonGroup>

      {conducting && (
        <Box
          role="status"
          aria-live="polite"
          sx={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 1,
            px: 1.5,
            py: 0.5,
            borderRadius: 1,
            bgcolor: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid rgba(255,255,255,0.15)',
            color: '#e2e8f0',
          }}
        >
          <Typography component="span" sx={{ fontSize: 12, color: '#94a3b8' }}>
            {t.maestroYourTempo}
          </Typography>
          <Typography component="span" sx={{ fontSize: 18, fontWeight: 800 }}>
            ♩ = {Math.round(bpm)}
          </Typography>
          {dynamic && (
            <Typography
              component="span"
              sx={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 700 }}
            >
              {dynamic}
            </Typography>
          )}
          {timing && (
            <Typography component="span" sx={{ fontSize: 12, color: '#fbbf24' }}>
              {timing}
            </Typography>
          )}
        </Box>
      )}

      {selection && (
        <Box
          role="status"
          aria-live="polite"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            pl: 1.5,
            pr: 0.5,
            py: 0.25,
            borderRadius: 1,
            bgcolor: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid #f59e0b',
            color: '#e2e8f0',
          }}
        >
          <VolumeUp sx={{ fontSize: 18, color: '#f59e0b' }} />
          <Typography component="span" sx={{ fontSize: 14, fontWeight: 700 }}>
            {selection.name}
          </Typography>
          <Typography component="span" sx={{ fontSize: 16, fontWeight: 800, color: '#fbbf24' }}>
            {selection.volume}%
          </Typography>
          <Typography component="span" sx={{ fontSize: 12, color: '#94a3b8' }}>
            {t.maestroVolumeKeys}
          </Typography>
          <IconButton
            size="small"
            onClick={selection.onClear}
            aria-label={t.maestroDeselectSection.replace('{{section}}', selection.name)}
            sx={{ color: '#94a3b8', '&:hover': { color: '#fff' } }}
          >
            <Close sx={{ fontSize: 16 }} />
          </IconButton>
        </Box>
      )}

      <Box sx={{ flex: 1 }} />

      <Button
        onClick={onPlayPause}
        startIcon={isPlaying ? <Pause /> : <PlayArrow />}
        sx={{ ...BAR_BUTTON, textTransform: 'none', fontWeight: 700, px: 1.5 }}
      >
        {isPlaying ? t.maestroPause : t.maestroPlay}
      </Button>

      {conducting && (
        <Button
          onClick={onToggleCamera}
          aria-pressed={isCameraOn}
          startIcon={isCameraOn ? <VideocamOff /> : <Videocam />}
          sx={{ ...BAR_BUTTON, textTransform: 'none', fontWeight: 700, px: 1.5 }}
        >
          {isCameraOn ? t.maestroStopHands : t.maestroUseHands}
        </Button>
      )}

      {stageMenu}

      <Tooltip title={t.maestroHelp}>
        <IconButton onClick={onHelp} aria-label={t.maestroHelp} sx={BAR_BUTTON}>
          <HelpOutline fontSize="small" />
        </IconButton>
      </Tooltip>
      <Tooltip title={t.maestroExitStage}>
        <IconButton onClick={onExit} aria-label={t.maestroExitStage} sx={BAR_BUTTON}>
          <Close fontSize="small" />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
