import {
  Mic as MicIcon,
  PlayArrow as PlayArrowIcon,
  Settings as SettingsIcon,
  Stop as StopIcon,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  Paper,
  Tooltip,
  Typography,
} from '@mui/material';
import React from 'react';

import { FollowerPositionState } from '../../audio/follower';
import { useTranslation } from '../contexts/LanguageContext';

export interface PageTurnerHudProps {
  followerState: FollowerPositionState;
  inputLevel: number;
  skipRepeats: boolean;
  onSkipRepeatsChange: (skip: boolean) => void;
  onStartFromCurrentBar?: () => void;
  onOpenSettings: () => void;
  onStop: () => void;
}

export const PageTurnerHud: React.FC<PageTurnerHudProps> = ({
  followerState,
  inputLevel,
  skipRepeats,
  onSkipRepeatsChange,
  onStartFromCurrentBar,
  onOpenSettings,
  onStop,
}) => {
  const { t } = useTranslation();

  let statusColor = '#10b981'; // emerald tracking
  let statusText = t.pageTurnerStatusTracking;

  if (followerState.status === 'waiting-for-start') {
    statusColor = '#f59e0b';
    statusText = t.pageTurnerStatusWaiting;
  } else if (followerState.status === 'tracking-accompaniment') {
    statusColor = '#0ea5e9';
    statusText = t.pageTurnerStatusAccompaniment;
  } else if (followerState.status === 'coasting') {
    statusColor = '#f59e0b';
    statusText = t.pageTurnerStatusCoasting;
  }

  const barNumber = String(followerState.measureIndex + 1);
  const barText = t.pageTurnerBarLabel.replace('{bar}', barNumber);
  const startFromBarLabel = t.pageTurnerStartFromBar.replace('{bar}', barNumber);

  return (
    <Paper
      elevation={6}
      sx={{
        position: 'fixed',
        bottom: 24,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 1200,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        px: 2,
        py: 0.75,
        borderRadius: '999px',
        bgcolor: 'rgba(15, 23, 42, 0.92)',
        color: '#f8fafc',
        backdropFilter: 'blur(10px)',
        border: '1px solid rgba(255,255,255,0.14)',
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.35)',
      }}
    >
      {/* Live Mic / Input Meter */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <MicIcon sx={{ fontSize: 18, color: statusColor }} />
        <Box
          sx={{
            width: 36,
            height: 6,
            borderRadius: 3,
            bgcolor: 'rgba(255,255,255,0.16)',
            overflow: 'hidden',
          }}
        >
          <Box
            sx={{
              width: `${Math.round(Math.min(1, Math.max(0.06, inputLevel)) * 100)}%`,
              height: '100%',
              bgcolor: statusColor,
              transition: 'width 60ms linear',
            }}
          />
        </Box>
      </Box>

      {/* Status Dot + Label */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <Box
          sx={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            bgcolor: statusColor,
            boxShadow: `0 0 8px ${statusColor}`,
          }}
        />
        <Typography variant="caption" sx={{ fontWeight: 600, color: '#f8fafc' }}>
          {statusText}
        </Typography>
      </Box>

      {/* "Start from Bar X" button while waiting (e.g. to count through opening rests at tempo) */}
      {followerState.status === 'waiting-for-start' && onStartFromCurrentBar && (
        <Button
          size="small"
          variant="contained"
          onClick={onStartFromCurrentBar}
          startIcon={<PlayArrowIcon fontSize="small" />}
          data-testid="page-turner-start-from-bar"
          sx={{
            borderRadius: '999px',
            textTransform: 'none',
            fontWeight: 700,
            px: 1.5,
            py: 0.25,
            minHeight: 28,
            bgcolor: '#10b981',
            color: '#fff',
            '&:hover': { bgcolor: '#059669' },
          }}
        >
          {startFromBarLabel}
        </Button>
      )}

      {/* Bar & Estimated BPM */}
      <Box
        sx={{
          px: 1.25,
          py: 0.25,
          borderRadius: '999px',
          bgcolor: 'rgba(255,255,255,0.1)',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
        }}
      >
        <Typography variant="caption" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
          {barText}
        </Typography>
        <Typography
          variant="caption"
          sx={{ color: 'rgba(248,250,252,0.72)', fontVariantNumeric: 'tabular-nums' }}
        >
          {Math.round(followerState.estimatedBpm)} BPM
        </Typography>
      </Box>

      {/* Quick Skip Repeats Toggle */}
      <FormControlLabel
        control={
          <Checkbox
            size="small"
            checked={skipRepeats}
            onChange={(e) => onSkipRepeatsChange(e.target.checked)}
            sx={{
              color: 'rgba(248,250,252,0.65)',
              p: 0.5,
              '&.Mui-checked': { color: '#10b981' },
            }}
          />
        }
        label={
          <Typography variant="caption" sx={{ color: '#e2e8f0', userSelect: 'none' }}>
            {t.pageTurnerSkipRepeats}
          </Typography>
        }
        sx={{ m: 0 }}
      />

      {/* Settings Button */}
      <Tooltip title={t.pageTurnerTitle}>
        <IconButton
          size="small"
          onClick={onOpenSettings}
          sx={{ color: 'rgba(248,250,252,0.8)', '&:hover': { color: '#fff' } }}
        >
          <SettingsIcon fontSize="small" />
        </IconButton>
      </Tooltip>

      {/* Stop Button */}
      <Button
        size="small"
        variant="contained"
        color="error"
        onClick={onStop}
        startIcon={<StopIcon fontSize="small" />}
        sx={{
          borderRadius: '999px',
          textTransform: 'none',
          fontWeight: 600,
          px: 1.5,
          py: 0.25,
          minWidth: 0,
        }}
      >
        {t.pageTurnerStop}
      </Button>
    </Paper>
  );
};
