import {
  Box,
  Divider,
  FormControlLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  ToggleButton,
  Tooltip,
  Typography,
} from '@mui/material';
import React from 'react';

import { ReverbLevel } from '../../../../models/types';
import { useTranslation } from '../../../contexts/LanguageContext';
import { SwingIcon } from '../ToolbarIcons';

interface PlaybackTabProps {
  playbackSpeed?: number;
  onPlaybackSpeedChange?: (speed: number) => void;
  playbackEngine?: 'synth' | 'samples';
  onPlaybackEngineChange?: (engine: 'synth' | 'samples') => void;
  reverbLevel?: ReverbLevel;
  onReverbLevelChange?: (level: ReverbLevel) => void;
  isSwing?: boolean;
  onToggleSwing?: () => void;
  isExpressive?: boolean;
  onToggleExpressive?: () => void;
  orientation?: 'horizontal' | 'vertical';
}

export function PlaybackTab({
  playbackSpeed,
  onPlaybackSpeedChange,
  playbackEngine,
  onPlaybackEngineChange,
  reverbLevel,
  onReverbLevelChange,
  isSwing,
  onToggleSwing,
  isExpressive,
  onToggleExpressive,
  orientation,
}: PlaybackTabProps) {
  const { t } = useTranslation();

  if (orientation === 'horizontal') {
    return (
      <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', height: '100%' }}>
        {/* Speed Slider */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 140 }}>
          <Typography variant="caption" color="text.secondary" fontWeight={700}>
            {t.speed || 'SPEED'}
          </Typography>
          <Box sx={{ flex: 1, position: 'relative', pt: 1 }}>
            <input
              type="range"
              min="10"
              max="200"
              step="5"
              value={playbackSpeed}
              onChange={(e) => onPlaybackSpeedChange?.(parseInt(e.target.value))}
              style={{ width: '100%', cursor: 'pointer', accentColor: '#3b82f6', height: '4px' }}
            />
            <Typography
              variant="caption"
              sx={{
                position: 'absolute',
                top: -8,
                right: 0,
                fontSize: '0.65rem',
                fontWeight: 700,
                color: '#3b82f6',
              }}
            >
              {playbackSpeed}%
            </Typography>
          </Box>
        </Box>

        <Divider orientation="vertical" flexItem sx={{ my: 1 }} />

        {/* Toggles: Swing & Expressive */}
        <Box sx={{ display: 'flex', gap: 0.5 }}>
          <Tooltip title={t.swing}>
            <ToggleButton
              size="small"
              value="swing"
              selected={isSwing}
              onChange={onToggleSwing}
              sx={{
                height: 32,
                px: 1,
                border: 'none',
                borderRadius: '6px',
                '&.Mui-selected': { bgcolor: 'rgba(51, 168, 84, 0.1)', color: 'primary.main' },
              }}
            >
              <SwingIcon sx={{ fontSize: 16, mr: 0.5 }} />
              <Typography variant="caption" fontWeight={700}>
                {(t.swing || 'SWING').toUpperCase()}
              </Typography>
            </ToggleButton>
          </Tooltip>

          {onToggleExpressive && (
            <Tooltip title={t.expression || 'Expression'}>
              <ToggleButton
                size="small"
                value="expressive"
                selected={isExpressive}
                onChange={onToggleExpressive}
                sx={{
                  height: 32,
                  px: 1,
                  border: 'none',
                  borderRadius: '6px',
                  '&.Mui-selected': { bgcolor: 'rgba(51, 168, 84, 0.1)', color: 'primary.main' },
                }}
              >
                <Typography variant="caption" fontWeight={700}>
                  {(t.expression || 'EXPR').toUpperCase()}
                </Typography>
              </ToggleButton>
            </Tooltip>
          )}
        </Box>

        <Divider orientation="vertical" flexItem sx={{ my: 1 }} />

        {/* Engine & Reverb Selects */}
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Select
            value={playbackEngine}
            size="small"
            onChange={(e) => onPlaybackEngineChange?.(e.target.value as 'synth' | 'samples')}
            sx={{
              height: 32,
              minWidth: 100,
              fontSize: '0.75rem',
              fontWeight: 600,
              bgcolor: 'rgba(0,0,0,0.03)',
              '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
            }}
          >
            <MenuItem value="synth" sx={{ fontSize: '0.75rem' }}>
              {t.synthTone || 'Synth (Tone)'}
            </MenuItem>
            <MenuItem value="samples" sx={{ fontSize: '0.75rem' }}>
              {t.samples || 'Samples'}
            </MenuItem>
          </Select>

          <Select
            value={reverbLevel}
            size="small"
            onChange={(e) => onReverbLevelChange?.(e.target.value as ReverbLevel)}
            sx={{
              height: 32,
              minWidth: 80,
              fontSize: '0.75rem',
              fontWeight: 600,
              bgcolor: 'rgba(0,0,0,0.03)',
              '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
            }}
          >
            <MenuItem value={ReverbLevel.Low} sx={{ fontSize: '0.75rem' }}>
              {t.reverbDry || 'Reverb Dry'}
            </MenuItem>
            <MenuItem value={ReverbLevel.Medium} sx={{ fontSize: '0.75rem' }}>
              {t.reverbMedium || 'Reverb Medium'}
            </MenuItem>
            <MenuItem value={ReverbLevel.High} sx={{ fontSize: '0.75rem' }}>
              {t.reverbHigh || 'Reverb High'}
            </MenuItem>
          </Select>
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box>
        <Typography
          variant="caption"
          color="text.secondary"
          fontWeight={700}
          sx={{ mb: 1, display: 'block' }}
        >
          {t.options || 'OPTIONS'}
        </Typography>
        <Stack spacing={1}>
          <FormControlLabel
            control={
              <Switch size="small" checked={isSwing} onChange={onToggleSwing} color="primary" />
            }
            label={
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <SwingIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
                <Typography variant="body2" fontWeight={600}>
                  {t.swing || 'Swing'}
                </Typography>
              </Box>
            }
            sx={{ ml: 0, mr: 0, justifyContent: 'space-between', flexDirection: 'row-reverse' }}
          />
          <Tooltip title={t.expressionHint || ''} placement="left">
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={isExpressive}
                  onChange={onToggleExpressive}
                  color="primary"
                />
              }
              label={
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography variant="body2" fontWeight={600}>
                    {t.expression || 'Expression'}
                  </Typography>
                </Box>
              }
              sx={{ ml: 0, mr: 0, justifyContent: 'space-between', flexDirection: 'row-reverse' }}
            />
          </Tooltip>
        </Stack>
      </Box>

      <Divider sx={{ mx: -1.5 }} />

      <Box>
        <Typography
          variant="body2"
          fontWeight={600}
          gutterBottom
          sx={{ display: 'flex', justifyContent: 'space-between' }}
        >
          {t.playbackSpeed || 'Playback Speed'}{' '}
          <span style={{ color: '#3b82f6' }}>{playbackSpeed}%</span>
        </Typography>
        <Box sx={{ px: 0.5, py: 0.5 }}>
          <input
            type="range"
            min="10"
            max="200"
            step="5"
            value={playbackSpeed}
            onChange={(e) => onPlaybackSpeedChange?.(parseInt(e.target.value))}
            style={{ width: '100%', cursor: 'pointer', accentColor: '#3b82f6' }}
          />
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 0.5 }}>
            <Typography variant="caption" color="text.secondary">
              10%
            </Typography>
            <Typography variant="caption" color="text.secondary">
              100%
            </Typography>
            <Typography variant="caption" color="text.secondary">
              200%
            </Typography>
          </Box>
        </Box>
      </Box>

      <Box>
        <Typography variant="body2" fontWeight={600} gutterBottom>
          {t.soundEngine || 'Sound Engine'}
        </Typography>
        <Select
          value={playbackEngine}
          size="small"
          onChange={(e) => onPlaybackEngineChange?.(e.target.value as 'synth' | 'samples')}
          sx={{
            width: '100%',
            fontSize: '0.85rem',
            '& .MuiSelect-select': { py: 0.6, display: 'flex', alignItems: 'center' },
          }}
        >
          <MenuItem value="synth" sx={{ fontSize: '0.85rem' }}>
            {t.synthToneJs || 'Synth (Tone.js)'}
          </MenuItem>
          <MenuItem value="samples" sx={{ fontSize: '0.85rem' }}>
            {t.samplesSoundFont || 'Samples (SoundFont)'}
          </MenuItem>
        </Select>
      </Box>

      <Box>
        <Typography variant="body2" fontWeight={600} gutterBottom>
          {t.reverb || 'Reverb'}
        </Typography>
        <Select
          value={reverbLevel}
          size="small"
          onChange={(e) => onReverbLevelChange?.(e.target.value as ReverbLevel)}
          sx={{
            width: '100%',
            fontSize: '0.85rem',
            '& .MuiSelect-select': { py: 0.6, display: 'flex', alignItems: 'center' },
          }}
        >
          <MenuItem value={ReverbLevel.Low} sx={{ fontSize: '0.85rem' }}>
            {t.reverbDry || 'Reverb Dry'}
          </MenuItem>
          <MenuItem value={ReverbLevel.Medium} sx={{ fontSize: '0.85rem' }}>
            {t.reverbMediumDefault || 'Reverb Medium (Default)'}
          </MenuItem>
          <MenuItem value={ReverbLevel.High} sx={{ fontSize: '0.85rem' }}>
            {t.reverbHigh || 'Reverb High'}
          </MenuItem>
        </Select>
      </Box>
    </Box>
  );
}
