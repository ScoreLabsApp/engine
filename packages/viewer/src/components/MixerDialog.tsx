import {
  Close,
  Headphones,
  Loop,
  MusicNote,
  Pause,
  PlayArrow,
  RestartAlt,
  Stop,
  VolumeUp,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Slider,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  DEFAULT_MIXER_CHANNEL,
  DEFAULT_SOUND_BANK,
  MIXER_VOLUME_MAX,
  MixerChannel,
  MixerJSON,
  MixerMaster,
  ReverbLevel,
  SoundBankId,
  isSoloed,
  mixerChannel,
  mixerMaster,
} from '@scorelabs/core';
import { useEffect, useRef, useState } from 'react';

import { Score } from '../../models/Score';
import { useTranslation } from '../contexts/LanguageContext';
import { isBetaAudioEnabled } from '../utils/betaFlags';

export interface MixerLoopRange {
  startMeasure: number;
  endMeasure: number;
  rampStepPercent: number;
  maxSpeedPercent: number;
}

/** Minimal interface matching `Tone.Analyser` so MixerDialog stays decoupled from Tone. */
export interface MasterAnalyserLike {
  getValue: () => Float32Array | Float32Array[];
}

interface MixerDialogProps {
  open: boolean;
  onClose: () => void;
  score: Score;
  onChannelChange: (partId: string, patch: Partial<MixerChannel>) => void;
  /** Leaves this part alone and mutes the rest — or brings everything back if it already is. */
  onSolo: (partId: string) => void;
  onMasterChange: (patch: Partial<MixerMaster>) => void;
  onReset: () => void;
  /** Optional transport controls so users can Play/Pause/Stop directly from the docked mixer. */
  isPlaying?: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  /** Optional real-time master analyser for the live VU meter. */
  getMasterAnalyser?: () => MasterAnalyserLike | null;
  /** Optional A-B loop controls (shown when beta audio flag is enabled). */
  loopRange?: MixerLoopRange | null;
  onLoopRangeChange?: (range: MixerLoopRange | null) => void;
  /** Optional chord symbol accompaniment toggle (shown when beta audio flag is enabled). */
  chordPlayback?: boolean;
  onChordPlaybackChange?: (enabled: boolean) => void;
  /** Optional override for testing beta controls without touching window.location. */
  betaAudioOverride?: boolean;
}

function volumeLabel(percent: number): string {
  if (percent <= 0) return '-∞';
  const db = 20 * Math.log10(percent / 100);

  return `${db > 0 ? '+' : ''}${db.toFixed(1)}`;
}

function panLabel(pan: number): string {
  if (Math.round(pan) === 0) return 'C';

  return `${pan < 0 ? 'L' : 'R'}${Math.abs(Math.round(pan))}`;
}

const compactSliderSx = {
  py: 0.5,
  '& .MuiSlider-thumb': {
    width: 10,
    height: 10,
    border: '2px solid currentColor',
    bgcolor: 'background.paper',
    '&:hover, &.Mui-focusVisible': { boxShadow: '0 0 0 4px rgba(51, 168, 84, 0.16)' },
  },
  '& .MuiSlider-track': { height: 3 },
  '& .MuiSlider-rail': { height: 3, opacity: 0.2 },
};

const verticalFaderSx = {
  height: 92,
  px: 0,
  '& .MuiSlider-rail': {
    width: 5,
    borderRadius: 3,
    opacity: 0.22,
  },
  '& .MuiSlider-track': {
    width: 5,
    borderRadius: 3,
  },
  '& .MuiSlider-thumb': {
    width: 22,
    height: 11,
    borderRadius: '3px',
    bgcolor: 'background.paper',
    border: '2px solid currentColor',
    boxShadow: '0 1px 3px rgba(0,0,0,0.28)',
    '&:hover, &.Mui-focusVisible': {
      boxShadow: '0 0 0 5px rgba(51, 168, 84, 0.18)',
    },
  },
  '& .MuiSlider-mark': {
    width: 12,
    height: 1.5,
    bgcolor: 'text.disabled',
    left: '50%',
    transform: 'translateX(-50%)',
  },
};

const VU_SEGMENTS = 14;

/**
 * Live segmented LED VU meter driven by `audioPlayer.getMasterAnalyser()`.
 * Runs rAF only while `isPlaying` is true; smoothly decays to zero on pause/stop.
 */
function MasterVuMeter({
  isPlaying,
  getMasterAnalyser,
  orientation,
}: {
  isPlaying: boolean;
  getMasterAnalyser?: () => MasterAnalyserLike | null;
  orientation: 'horizontal' | 'vertical';
}): React.JSX.Element {
  const [level, setLevel] = useState(0);
  const smoothedRef = useRef(0);

  useEffect(() => {
    if (!isPlaying || !getMasterAnalyser) {
      smoothedRef.current = 0;
      setLevel(0);
      return;
    }

    let rafId = 0;

    const tick = () => {
      try {
        const analyser = getMasterAnalyser();
        const raw = analyser?.getValue();
        const samples = Array.isArray(raw) ? raw[0] : raw;

        if (samples && samples.length > 0) {
          let sumSq = 0;

          for (let i = 0; i < samples.length; i++) {
            const v = samples[i];
            sumSq += v * v;
          }

          const rms = Math.sqrt(sumSq / samples.length);
          // Map perceptual loudness (~-48 dB .. 0 dB) into 0..1
          const db = rms > 1e-5 ? 20 * Math.log10(rms) : -60;
          const norm = Math.max(0, Math.min(1, (db + 48) / 45));
          // Fast attack, smooth studio-style decay
          smoothedRef.current =
            norm > smoothedRef.current ? norm : smoothedRef.current * 0.84 + norm * 0.16;
          setLevel(smoothedRef.current);
        }
      } catch {
        // Ignore analyser read failures.
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, getMasterAnalyser]);

  const activeCount = Math.round(level * VU_SEGMENTS);
  const isVertical = orientation === 'vertical';

  return (
    <Box
      aria-hidden="true"
      sx={{
        display: 'flex',
        flexDirection: isVertical ? 'column-reverse' : 'row',
        gap: '2px',
        p: '3px',
        borderRadius: '4px',
        bgcolor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.08)',
        height: isVertical ? 92 : 12,
        width: isVertical ? 12 : 86,
        alignItems: 'stretch',
        justifyContent: 'space-between',
      }}
    >
      {Array.from({ length: VU_SEGMENTS }, (_, i) => {
        const lit = i < activeCount;
        const ratio = (i + 1) / VU_SEGMENTS;
        const litColor = ratio > 0.86 ? '#ef4444' : ratio > 0.68 ? '#f59e0b' : '#22c55e';

        return (
          <Box
            key={i}
            sx={{
              flex: 1,
              borderRadius: '1.5px',
              bgcolor: lit ? litColor : 'action.disabledBackground',
              opacity: lit ? 1 : 0.4,
              transition: 'background-color 60ms linear',
            }}
          />
        );
      })}
    </Box>
  );
}

/**
 * Adaptive non-blocking bottom-docked mixing console:
 * - 1–2 instruments: sleek centered floating horizontal bar (keeps ~85% of score visible).
 * - 3–6 instruments: centered floating vertical console (zero empty void, Master right beside parts).
 * - 7+ instruments: full-width scrollable orchestral console with Master pinned right.
 */
export function MixerDialog({
  open,
  onClose,
  score,
  onChannelChange,
  onSolo,
  onMasterChange,
  onReset,
  isPlaying = false,
  onPlay,
  onPause,
  onStop,
  getMasterAnalyser,
  loopRange,
  onLoopRangeChange,
  chordPlayback = false,
  onChordPlaybackChange,
  betaAudioOverride,
}: MixerDialogProps): React.JSX.Element | null {
  const { t } = useTranslation();

  if (!open) return null;

  const mixer: MixerJSON = score.mixer;
  const master = mixerMaster(mixer);
  const partIds = score.parts.map((p) => p.id);
  const partCount = score.parts.length;
  const isCompactMode = partCount > 0 && partCount <= 2;
  const isFloating = partCount <= 6;
  const showSolo = partCount >= 2;
  const showBetaAudio = betaAudioOverride ?? isBetaAudioEnabled();
  const totalMeasures = Math.max(1, ...score.parts.map((p) => p.staves[0]?.measures.length ?? 0));

  const soundBankOptions: { id: SoundBankId; label: string; shortLabel: string }[] = [
    {
      id: 'spessasynth',
      label: t.soundBankSpessa || 'SpessaSynth (MuseScore SF3)',
      shortLabel: 'Spessa SF3',
    },
    { id: 'fluid-r3', label: t.soundBankClassic || 'Classic (FluidR3)', shortLabel: 'FluidR3' },
  ];

  const rooms: { level: ReverbLevel; label: string }[] = [
    { level: ReverbLevel.Low, label: t.reverbRoomSmall || 'Small' },
    { level: ReverbLevel.Medium, label: t.reverbRoomMedium || 'Medium' },
    { level: ReverbLevel.High, label: t.reverbRoomLarge || 'Large' },
  ];

  const renderSoundBankSelect = (partId: string, partName: string, activeBank: SoundBankId) => (
    <Select
      size="small"
      value={activeBank}
      onChange={(e) => onChannelChange(partId, { soundBank: e.target.value as SoundBankId })}
      renderValue={(val) => soundBankOptions.find((o) => o.id === val)?.shortLabel ?? String(val)}
      inputProps={{
        'aria-label': `${partName} ${t.soundSource || 'Sound source'}`,
      }}
      sx={{
        minWidth: isCompactMode ? 106 : undefined,
        width: isCompactMode ? 'auto' : '100%',
        fontSize: '0.72rem',
        fontWeight: 700,
        borderRadius: '7px',
        bgcolor: activeBank === 'spessasynth' ? 'rgba(2, 136, 209, 0.14)' : 'action.hover',
        '& .MuiSelect-select': { py: 0.35, px: 0.85 },
        '& fieldset': { borderColor: 'transparent' },
      }}
    >
      {soundBankOptions.map((opt) => (
        <MenuItem key={opt.id} value={opt.id} sx={{ fontSize: '0.78rem' }}>
          {opt.label}
        </MenuItem>
      ))}
    </Select>
  );

  return (
    <Paper
      elevation={12}
      role="region"
      aria-label={t.mixer || 'Mixer'}
      sx={{
        position: 'fixed',
        zIndex: 1250,
        ...(isFloating
          ? {
              left: '50%',
              transform: 'translateX(-50%)',
              bottom: 14,
              width: 'fit-content',
              maxWidth: 'calc(100vw - 28px)',
              borderRadius: '14px',
              border: '1px solid',
              borderColor: 'divider',
              boxShadow: '0 12px 36px rgba(0, 0, 0, 0.22)',
            }
          : {
              left: 0,
              right: 0,
              bottom: 0,
              borderRadius: '12px 12px 0 0',
              borderTop: '1px solid',
              borderColor: 'divider',
              boxShadow: '0 -8px 28px rgba(0, 0, 0, 0.18)',
            }),
        bgcolor: 'background.paper',
        display: 'flex',
        flexDirection: 'column',
        maxHeight: '46vh',
        overflow: 'hidden',
      }}
    >
      {/* Top dock header bar */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 1.25,
          px: 1.75,
          py: 0.7,
          borderBottom: '1px solid',
          borderColor: 'divider',
          bgcolor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
        }}
      >
        <Stack direction="row" spacing={0.85} alignItems="center">
          <Headphones sx={{ fontSize: 17, color: 'primary.main' }} />
          <Typography variant="subtitle2" fontWeight={700} sx={{ fontSize: '0.84rem' }}>
            {t.mixer || 'Mixer'}
          </Typography>

          {(onPlay || onPause) && (
            <Stack direction="row" spacing={0.25} alignItems="center" sx={{ ml: 0.25 }}>
              <Tooltip title={isPlaying ? t.pause || 'Pause' : t.play || 'Play'}>
                <IconButton
                  size="small"
                  color="primary"
                  onClick={isPlaying ? onPause : onPlay}
                  aria-label={isPlaying ? t.pause || 'Pause' : t.play || 'Play'}
                  sx={{
                    border: '1px solid',
                    borderColor: 'primary.main',
                    width: 26,
                    height: 26,
                  }}
                >
                  {isPlaying ? (
                    <Pause sx={{ fontSize: 15 }} />
                  ) : (
                    <PlayArrow sx={{ fontSize: 15 }} />
                  )}
                </IconButton>
              </Tooltip>
              {onStop && (
                <Tooltip title={t.stop || 'Stop'}>
                  <IconButton
                    size="small"
                    onClick={onStop}
                    aria-label={t.stop || 'Stop'}
                    sx={{ width: 26, height: 26 }}
                  >
                    <Stop sx={{ fontSize: 15 }} />
                  </IconButton>
                </Tooltip>
              )}
            </Stack>
          )}
        </Stack>

        {/* Reverb Room selector */}
        <Stack direction="row" spacing={0.6} alignItems="center">
          <Typography
            variant="caption"
            sx={{
              color: 'text.secondary',
              fontWeight: 700,
              letterSpacing: '0.04em',
              fontSize: '0.66rem',
            }}
          >
            {t.reverbRoom || 'REVERB ROOM'}
          </Typography>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={master.reverb}
            onChange={(_, level) => level && onMasterChange({ reverb: level as ReverbLevel })}
            sx={{
              '& .MuiToggleButton-root': {
                py: 0.15,
                px: 0.9,
                fontSize: '0.7rem',
                textTransform: 'none',
              },
            }}
          >
            {rooms.map((room) => (
              <ToggleButton key={room.level} value={room.level}>
                {room.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>

        {/* Beta Audio Labs controls inline */}
        {showBetaAudio && (onLoopRangeChange || onChordPlaybackChange) && (
          <Stack
            direction="row"
            spacing={0.85}
            alignItems="center"
            flexWrap="wrap"
            sx={{
              px: 0.85,
              py: 0.2,
              borderRadius: '8px',
              border: '1px dashed',
              borderColor: 'info.main',
              bgcolor: 'rgba(2, 136, 209, 0.05)',
            }}
          >
            <Chip
              label="BETA"
              size="small"
              color="info"
              sx={{ height: 17, fontSize: '0.58rem', fontWeight: 800 }}
            />
            {onLoopRangeChange && (
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Tooltip title={t.abLoop || 'A–B Loop'}>
                  <Loop sx={{ fontSize: 15, color: 'info.main' }} />
                </Tooltip>
                <Tooltip title={t.loopFrom || 'Bar A'}>
                  <TextField
                    size="small"
                    type="number"
                    placeholder="A"
                    value={loopRange ? loopRange.startMeasure + 1 : ''}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(totalMeasures, Number(e.target.value) || 1));
                      const end = loopRange
                        ? Math.max(val - 1, loopRange.endMeasure)
                        : Math.min(totalMeasures - 1, val + 3);
                      onLoopRangeChange({
                        startMeasure: val - 1,
                        endMeasure: end,
                        rampStepPercent: loopRange?.rampStepPercent ?? 0,
                        maxSpeedPercent: loopRange?.maxSpeedPercent ?? 100,
                      });
                    }}
                    inputProps={{
                      min: 1,
                      max: totalMeasures,
                      'aria-label': t.loopFrom || 'Bar A',
                      style: { padding: '2px 5px', fontSize: '0.73rem', textAlign: 'center' },
                    }}
                    sx={{ width: 46 }}
                  />
                </Tooltip>
                <Typography variant="caption" color="text.secondary">
                  –
                </Typography>
                <Tooltip title={t.loopTo || 'Bar B'}>
                  <TextField
                    size="small"
                    type="number"
                    placeholder="B"
                    value={loopRange ? loopRange.endMeasure + 1 : ''}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(totalMeasures, Number(e.target.value) || 1));
                      const start = loopRange ? Math.min(loopRange.startMeasure, val - 1) : 0;
                      onLoopRangeChange({
                        startMeasure: start,
                        endMeasure: val - 1,
                        rampStepPercent: loopRange?.rampStepPercent ?? 0,
                        maxSpeedPercent: loopRange?.maxSpeedPercent ?? 100,
                      });
                    }}
                    inputProps={{
                      min: 1,
                      max: totalMeasures,
                      'aria-label': t.loopTo || 'Bar B',
                      style: { padding: '2px 5px', fontSize: '0.73rem', textAlign: 'center' },
                    }}
                    sx={{ width: 46 }}
                  />
                </Tooltip>
                <Tooltip title={t.loopRamp || 'Ramp +%'}>
                  <TextField
                    size="small"
                    type="number"
                    placeholder="+%"
                    value={loopRange ? loopRange.rampStepPercent : ''}
                    onChange={(e) => {
                      const ramp = Math.max(0, Math.min(25, Number(e.target.value) || 0));
                      if (!loopRange) return;
                      onLoopRangeChange({ ...loopRange, rampStepPercent: ramp });
                    }}
                    disabled={!loopRange}
                    inputProps={{
                      min: 0,
                      max: 25,
                      step: 5,
                      'aria-label': t.loopRamp || 'Ramp +%',
                      style: { padding: '2px 5px', fontSize: '0.73rem', textAlign: 'center' },
                    }}
                    sx={{ width: 48 }}
                  />
                </Tooltip>
                {loopRange && (
                  <Button
                    size="small"
                    onClick={() => onLoopRangeChange(null)}
                    sx={{ textTransform: 'none', minWidth: 'auto', px: 0.6, fontSize: '0.7rem' }}
                  >
                    {t.reset || 'Reset'}
                  </Button>
                )}
              </Stack>
            )}

            {onChordPlaybackChange && (
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={chordPlayback}
                    onChange={(_, checked) => onChordPlaybackChange(checked)}
                  />
                }
                label={
                  <Stack direction="row" spacing={0.35} alignItems="center">
                    <MusicNote sx={{ fontSize: 14, color: 'info.main' }} />
                    <Typography variant="caption" fontWeight={700} sx={{ fontSize: '0.7rem' }}>
                      {t.playChordSymbols || 'Play chord symbols'}
                    </Typography>
                  </Stack>
                }
                sx={{ m: 0 }}
              />
            )}
          </Stack>
        )}

        {/* Right actions */}
        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ ml: 'auto' }}>
          <Button
            onClick={onReset}
            startIcon={<RestartAlt sx={{ fontSize: 14 }} />}
            size="small"
            sx={{
              textTransform: 'none',
              fontWeight: 600,
              fontSize: '0.73rem',
              color: 'text.secondary',
              px: 0.75,
            }}
          >
            {t.resetMix || 'Reset mix'}
          </Button>
          <Tooltip title={t.close || 'Close'}>
            <IconButton size="small" onClick={onClose} aria-label={t.close || 'Close'}>
              <Close sx={{ fontSize: 17 }} />
            </IconButton>
          </Tooltip>
        </Stack>
      </Box>

      {/* BODY: Compact Horizontal Layout for 1-2 instruments */}
      {isCompactMode ? (
        <Stack spacing={0.85} sx={{ px: 1.75, py: 1.15, overflowY: 'auto' }}>
          {score.parts.map((part, index) => {
            const channel = mixerChannel(mixer, part.id);
            const soloed = isSoloed(mixer, part.id, partIds);
            const activeBank = channel.soundBank ?? DEFAULT_SOUND_BANK;
            const partLabel = part.name || `${t.part || 'Part'} ${index + 1}`;

            return (
              <Box
                key={part.id}
                sx={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 1.5,
                  px: 1.25,
                  py: 0.8,
                  borderRadius: '10px',
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.015)',
                  opacity: channel.muted ? 0.55 : 1,
                  transition: 'opacity 0.15s',
                }}
              >
                <Box sx={{ minWidth: 110, maxWidth: 150 }}>
                  <Typography
                    variant="body2"
                    fontWeight={700}
                    noWrap
                    title={partLabel}
                    sx={{ fontSize: '0.82rem', lineHeight: 1.2 }}
                  >
                    {partLabel}
                  </Typography>
                  {part.instrument?.name && part.instrument.name !== part.name && (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      noWrap
                      display="block"
                      sx={{ fontSize: '0.66rem' }}
                    >
                      {part.instrument.name}
                    </Typography>
                  )}
                </Box>

                {showBetaAudio && renderSoundBankSelect(part.id, partLabel, activeBank)}

                <Stack direction="row" spacing={0.5}>
                  <Tooltip title={channel.muted ? t.unmute || 'Unmute' : t.mute || 'Mute'}>
                    <ToggleButton
                      value="mute"
                      size="small"
                      selected={channel.muted}
                      onChange={() => onChannelChange(part.id, { muted: !channel.muted })}
                      aria-label={channel.muted ? t.unmute || 'Unmute' : t.mute || 'Mute'}
                      sx={{
                        width: 28,
                        height: 26,
                        p: 0,
                        fontWeight: 800,
                        fontSize: '0.72rem',
                        borderRadius: '6px',
                        '&.Mui-selected': {
                          bgcolor: 'error.main',
                          color: '#fff',
                          '&:hover': { bgcolor: 'error.dark' },
                        },
                      }}
                    >
                      M
                    </ToggleButton>
                  </Tooltip>
                  {showSolo && (
                    <Tooltip title={t.soloHint || 'Play this instrument on its own'}>
                      <ToggleButton
                        value="solo"
                        size="small"
                        selected={soloed}
                        onChange={() => onSolo(part.id)}
                        aria-label={t.solo || 'Solo'}
                        sx={{
                          width: 28,
                          height: 26,
                          p: 0,
                          fontWeight: 800,
                          fontSize: '0.72rem',
                          borderRadius: '6px',
                          '&.Mui-selected': {
                            bgcolor: 'warning.main',
                            color: '#fff',
                            '&:hover': { bgcolor: 'warning.dark' },
                          },
                        }}
                      >
                        S
                      </ToggleButton>
                    </Tooltip>
                  )}
                </Stack>

                {/* Gain slider */}
                <Box
                  sx={{ width: 135 }}
                  onDoubleClick={() =>
                    onChannelChange(part.id, { volume: DEFAULT_MIXER_CHANNEL.volume })
                  }
                >
                  <Stack direction="row" justifyContent="space-between">
                    <Typography
                      variant="caption"
                      sx={{ fontSize: '0.64rem', fontWeight: 700, color: 'text.secondary' }}
                    >
                      {t.gain || 'GAIN'}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.65rem',
                        color: 'text.secondary',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {volumeLabel(channel.volume)} dB
                    </Typography>
                  </Stack>
                  <Slider
                    size="small"
                    value={channel.volume}
                    min={0}
                    max={MIXER_VOLUME_MAX}
                    marks={[{ value: DEFAULT_MIXER_CHANNEL.volume }]}
                    aria-label={`${partLabel} ${t.gain || 'GAIN'}`}
                    onChange={(_, next) => onChannelChange(part.id, { volume: next as number })}
                    sx={compactSliderSx}
                  />
                </Box>

                {/* Pan slider */}
                <Box sx={{ width: 100 }} onDoubleClick={() => onChannelChange(part.id, { pan: 0 })}>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography
                      variant="caption"
                      sx={{ fontSize: '0.64rem', fontWeight: 700, color: 'text.secondary' }}
                    >
                      {t.pan || 'PAN'}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.65rem',
                        color: 'text.secondary',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {panLabel(channel.pan)}
                    </Typography>
                  </Stack>
                  <Slider
                    size="small"
                    value={channel.pan}
                    min={-100}
                    max={100}
                    marks={[{ value: 0 }]}
                    color="secondary"
                    aria-label={`${partLabel} ${t.pan || 'PAN'}`}
                    onChange={(_, next) => onChannelChange(part.id, { pan: next as number })}
                    sx={compactSliderSx}
                  />
                </Box>

                {/* Reverb slider */}
                <Box sx={{ width: 100 }}>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography
                      variant="caption"
                      sx={{ fontSize: '0.64rem', fontWeight: 700, color: 'text.secondary' }}
                    >
                      {t.reverb || 'Rev'}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.65rem',
                        color: 'text.secondary',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {Math.round(channel.reverb)}%
                    </Typography>
                  </Stack>
                  <Slider
                    size="small"
                    value={channel.reverb}
                    min={0}
                    max={100}
                    aria-label={`${partLabel} ${t.reverb || 'Reverb'}`}
                    onChange={(_, next) => onChannelChange(part.id, { reverb: next as number })}
                    sx={compactSliderSx}
                  />
                </Box>

                {/* Master compact inline section for single-instrument scores */}
                {partCount === 1 && (
                  <>
                    <Divider orientation="vertical" flexItem sx={{ mx: 0.25 }} />
                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <VolumeUp sx={{ fontSize: 16, color: 'primary.main' }} />
                        <Typography variant="caption" fontWeight={800} color="primary.main">
                          {t.master || 'Master'}
                        </Typography>
                      </Stack>
                      <Box
                        sx={{ width: 115 }}
                        onDoubleClick={() => onMasterChange({ volume: 100 })}
                      >
                        <Stack direction="row" justifyContent="space-between">
                          <Typography
                            variant="caption"
                            sx={{ fontSize: '0.64rem', fontWeight: 700, color: 'text.secondary' }}
                          >
                            {t.gain || 'GAIN'}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{
                              fontSize: '0.65rem',
                              color: 'text.secondary',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {volumeLabel(master.volume)} dB
                          </Typography>
                        </Stack>
                        <Slider
                          size="small"
                          value={master.volume}
                          min={0}
                          max={MIXER_VOLUME_MAX}
                          marks={[{ value: 100 }]}
                          aria-label={`${t.master || 'Master'} ${t.gain || 'GAIN'}`}
                          onChange={(_, next) => onMasterChange({ volume: next as number })}
                          sx={compactSliderSx}
                        />
                      </Box>
                      <MasterVuMeter
                        isPlaying={isPlaying}
                        getMasterAnalyser={getMasterAnalyser}
                        orientation="horizontal"
                      />
                    </Stack>
                  </>
                )}
              </Box>
            );
          })}

          {/* Compact Master row for 2-instrument scores */}
          {partCount === 2 && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
                px: 1.25,
                py: 0.65,
                borderRadius: '10px',
                border: '1px solid',
                borderColor: 'primary.main',
                bgcolor: 'rgba(51, 168, 84, 0.05)',
              }}
            >
              <Stack direction="row" spacing={0.6} alignItems="center" sx={{ minWidth: 110 }}>
                <VolumeUp sx={{ fontSize: 16, color: 'primary.main' }} />
                <Typography variant="caption" fontWeight={800} color="primary.main">
                  {t.master || 'Master'}
                </Typography>
              </Stack>
              <Box sx={{ width: 160 }} onDoubleClick={() => onMasterChange({ volume: 100 })}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography
                    variant="caption"
                    sx={{ fontSize: '0.64rem', fontWeight: 700, color: 'text.secondary' }}
                  >
                    {t.gain || 'GAIN'}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      fontSize: '0.65rem',
                      color: 'text.secondary',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {volumeLabel(master.volume)} dB
                  </Typography>
                </Stack>
                <Slider
                  size="small"
                  value={master.volume}
                  min={0}
                  max={MIXER_VOLUME_MAX}
                  marks={[{ value: 100 }]}
                  aria-label={`${t.master || 'Master'} ${t.gain || 'GAIN'}`}
                  onChange={(_, next) => onMasterChange({ volume: next as number })}
                  sx={compactSliderSx}
                />
              </Box>
              <Box sx={{ ml: 'auto' }}>
                <MasterVuMeter
                  isPlaying={isPlaying}
                  getMasterAnalyser={getMasterAnalyser}
                  orientation="horizontal"
                />
              </Box>
            </Box>
          )}
        </Stack>
      ) : (
        /* BODY: Vertical Console Strips for 3+ instruments (floating centered for 3-6, full-width for 7+) */
        <Box
          sx={{
            display: 'flex',
            alignItems: 'stretch',
            overflowX: 'auto',
            overflowY: 'hidden',
            px: 1.5,
            py: 1.15,
            gap: 1,
          }}
        >
          {partCount === 0 && (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ py: 4, px: 3, textAlign: 'center', flex: 1 }}
            >
              {t.noInstruments || 'No instruments'}
            </Typography>
          )}

          {score.parts.map((part, index) => {
            const channel = mixerChannel(mixer, part.id);
            const soloed = isSoloed(mixer, part.id, partIds);
            const activeBank = channel.soundBank ?? DEFAULT_SOUND_BANK;
            const partLabel = part.name || `${t.part || 'Part'} ${index + 1}`;

            return (
              <Box
                key={part.id}
                sx={{
                  width: 122,
                  flexShrink: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 0.7,
                  p: 1,
                  borderRadius: '10px',
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.015)',
                  opacity: channel.muted ? 0.55 : 1,
                  transition: 'opacity 0.15s',
                }}
              >
                {showBetaAudio && renderSoundBankSelect(part.id, partLabel, activeBank)}

                <Box>
                  <Box onDoubleClick={() => onChannelChange(part.id, { pan: 0 })}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography
                        variant="caption"
                        sx={{ fontSize: '0.64rem', fontWeight: 700, color: 'text.secondary' }}
                      >
                        {t.pan || 'PAN'}
                      </Typography>
                      <Typography
                        variant="caption"
                        sx={{
                          fontSize: '0.64rem',
                          color: 'text.secondary',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {panLabel(channel.pan)}
                      </Typography>
                    </Stack>
                    <Slider
                      size="small"
                      value={channel.pan}
                      min={-100}
                      max={100}
                      marks={[{ value: 0 }]}
                      color="secondary"
                      aria-label={`${partLabel} ${t.pan || 'PAN'}`}
                      onChange={(_, next) => onChannelChange(part.id, { pan: next as number })}
                      sx={compactSliderSx}
                    />
                  </Box>

                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography
                      variant="caption"
                      sx={{ fontSize: '0.64rem', fontWeight: 700, color: 'text.secondary' }}
                    >
                      {t.reverb || 'Rev'}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.64rem',
                        color: 'text.secondary',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {Math.round(channel.reverb)}%
                    </Typography>
                  </Stack>
                  <Slider
                    size="small"
                    value={channel.reverb}
                    min={0}
                    max={100}
                    aria-label={`${partLabel} ${t.reverb || 'Reverb'}`}
                    onChange={(_, next) => onChannelChange(part.id, { reverb: next as number })}
                    sx={compactSliderSx}
                  />
                </Box>

                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  justifyContent="center"
                  sx={{ py: 0.2 }}
                >
                  <Stack
                    alignItems="center"
                    spacing={0.4}
                    onDoubleClick={() =>
                      onChannelChange(part.id, { volume: DEFAULT_MIXER_CHANNEL.volume })
                    }
                  >
                    <Slider
                      orientation="vertical"
                      value={channel.volume}
                      min={0}
                      max={MIXER_VOLUME_MAX}
                      marks={[{ value: DEFAULT_MIXER_CHANNEL.volume }]}
                      aria-label={`${partLabel} ${t.gain || 'GAIN'}`}
                      onChange={(_, next) => onChannelChange(part.id, { volume: next as number })}
                      sx={verticalFaderSx}
                    />
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.65rem',
                        fontWeight: 600,
                        color: 'text.secondary',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {volumeLabel(channel.volume)} dB
                    </Typography>
                  </Stack>

                  <Stack spacing={0.7}>
                    <Tooltip title={channel.muted ? t.unmute || 'Unmute' : t.mute || 'Mute'}>
                      <ToggleButton
                        value="mute"
                        size="small"
                        selected={channel.muted}
                        onChange={() => onChannelChange(part.id, { muted: !channel.muted })}
                        aria-label={channel.muted ? t.unmute || 'Unmute' : t.mute || 'Mute'}
                        sx={{
                          width: 28,
                          height: 28,
                          p: 0,
                          fontWeight: 800,
                          fontSize: '0.72rem',
                          borderRadius: '6px',
                          '&.Mui-selected': {
                            bgcolor: 'error.main',
                            color: '#fff',
                            '&:hover': { bgcolor: 'error.dark' },
                          },
                        }}
                      >
                        M
                      </ToggleButton>
                    </Tooltip>
                    {showSolo && (
                      <Tooltip title={t.soloHint || 'Play this instrument on its own'}>
                        <ToggleButton
                          value="solo"
                          size="small"
                          selected={soloed}
                          onChange={() => onSolo(part.id)}
                          aria-label={t.solo || 'Solo'}
                          sx={{
                            width: 28,
                            height: 28,
                            p: 0,
                            fontWeight: 800,
                            fontSize: '0.72rem',
                            borderRadius: '6px',
                            '&.Mui-selected': {
                              bgcolor: 'warning.main',
                              color: '#fff',
                              '&:hover': { bgcolor: 'warning.dark' },
                            },
                          }}
                        >
                          S
                        </ToggleButton>
                      </Tooltip>
                    )}
                  </Stack>
                </Stack>

                <Box
                  sx={{
                    px: 0.75,
                    py: 0.4,
                    borderRadius: '6px',
                    bgcolor: (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(51, 168, 84, 0.16)'
                        : 'rgba(51, 168, 84, 0.1)',
                    textAlign: 'center',
                  }}
                >
                  <Typography
                    variant="caption"
                    fontWeight={700}
                    noWrap
                    display="block"
                    title={partLabel}
                    sx={{ fontSize: '0.73rem', lineHeight: 1.2 }}
                  >
                    {partLabel}
                  </Typography>
                  {part.instrument?.name && part.instrument.name !== part.name && (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      noWrap
                      display="block"
                      sx={{ fontSize: '0.61rem', lineHeight: 1.15 }}
                    >
                      {part.instrument.name}
                    </Typography>
                  )}
                </Box>
              </Box>
            );
          })}

          {isFloating && partCount > 0 && (
            <Divider orientation="vertical" flexItem sx={{ mx: 0.25 }} />
          )}

          {/* Master strip with live vertical VU meter */}
          <Box
            sx={{
              width: 118,
              flexShrink: 0,
              ...(isFloating
                ? {}
                : {
                    ml: 'auto',
                    position: 'sticky',
                    right: 0,
                    boxShadow: '-6px 0 12px rgba(0,0,0,0.06)',
                  }),
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 0.7,
              p: 1,
              borderRadius: '10px',
              border: '1px solid',
              borderColor: 'primary.main',
              bgcolor: 'background.paper',
            }}
          >
            <Stack direction="row" spacing={0.5} alignItems="center">
              <VolumeUp sx={{ fontSize: 16, color: 'primary.main' }} />
              <Typography variant="caption" fontWeight={800} color="primary.main">
                {t.master || 'Master'}
              </Typography>
            </Stack>

            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              justifyContent="center"
              sx={{ my: 'auto' }}
            >
              <Stack
                alignItems="center"
                spacing={0.4}
                onDoubleClick={() => onMasterChange({ volume: 100 })}
              >
                <Slider
                  orientation="vertical"
                  value={master.volume}
                  min={0}
                  max={MIXER_VOLUME_MAX}
                  marks={[{ value: 100 }]}
                  aria-label={`${t.master || 'Master'} ${t.gain || 'GAIN'}`}
                  onChange={(_, next) => onMasterChange({ volume: next as number })}
                  sx={verticalFaderSx}
                />
                <Typography
                  variant="caption"
                  sx={{
                    fontSize: '0.66rem',
                    fontWeight: 700,
                    color: 'text.secondary',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {volumeLabel(master.volume)} dB
                </Typography>
              </Stack>

              <MasterVuMeter
                isPlaying={isPlaying}
                getMasterAnalyser={getMasterAnalyser}
                orientation="vertical"
              />
            </Stack>

            <Box
              sx={{
                width: '100%',
                px: 0.75,
                py: 0.4,
                borderRadius: '6px',
                bgcolor: 'primary.main',
                color: '#fff',
                textAlign: 'center',
              }}
            >
              <Typography variant="caption" fontWeight={800} sx={{ fontSize: '0.73rem' }}>
                {t.master || 'Master'}
              </Typography>
            </Box>
          </Box>
        </Box>
      )}
    </Paper>
  );
}
