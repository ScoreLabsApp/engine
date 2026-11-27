import {
  Headphones as HeadphonesIcon,
  Mic as MicIcon,
  AutoStories as PageTurnerIcon,
  Piano as PianoIcon,
  Speaker as SpeakerIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import React from 'react';

import { FollowerInputSource } from '../../audio/follower';
import { Score } from '../../models/Score';
import { ViewMode } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { LookaheadSensitivity, PageTurnStyle } from '../hooks/usePageTurner';
import { BaseDialog } from './BaseDialog';

export interface PageTurnerDialogProps {
  open: boolean;
  onClose: () => void;
  score: Score;
  viewMode: ViewMode;
  selectedPartIndex: number;
  onPartIndexChange: (index: number) => void;
  skipRepeats: boolean;
  onSkipRepeatsChange: (skip: boolean) => void;
  hearAccompaniment: boolean;
  onHearAccompanimentChange: (hear: boolean) => void;
  turnStyle: PageTurnStyle;
  onTurnStyleChange: (style: PageTurnStyle) => void;
  lookaheadSensitivity: LookaheadSensitivity;
  onLookaheadSensitivityChange: (sensitivity: LookaheadSensitivity) => void;
  inputSource: FollowerInputSource;
  onInputSourceChange: (source: FollowerInputSource) => void;
  micError: string | null;
  onStart: () => void;
}

export const PageTurnerDialog: React.FC<PageTurnerDialogProps> = ({
  open,
  onClose,
  score,
  viewMode,
  selectedPartIndex,
  onPartIndexChange,
  skipRepeats,
  onSkipRepeatsChange,
  hearAccompaniment,
  onHearAccompanimentChange,
  turnStyle,
  onTurnStyleChange,
  lookaheadSensitivity,
  onLookaheadSensitivityChange,
  inputSource,
  onInputSourceChange,
  micError,
  onStart,
}) => {
  const { t } = useTranslation();
  const hasMultipleParts = score.parts.length > 1;

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      title={t.pageTurnerTitle}
      subtitle={t.pageTurnerDesc}
      icon={<PageTurnerIcon sx={{ color: '#10b981' }} />}
      maxWidth="sm"
      onEnter={onStart}
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none' }}>
            {t.cancel}
          </Button>
          <Button
            variant="contained"
            onClick={onStart}
            startIcon={inputSource === 'midi' ? <PianoIcon /> : <MicIcon />}
            sx={{
              textTransform: 'none',
              fontWeight: 600,
              bgcolor: '#10b981',
              '&:hover': { bgcolor: '#059669' },
            }}
          >
            {t.pageTurnerStart}
          </Button>
        </>
      }
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, py: 0.5 }}>
        {micError && (
          <Alert severity="error" sx={{ borderRadius: '10px' }}>
            {t.pageTurnerMicError}
          </Alert>
        )}

        {/* 1. Part / Instrument Selection */}
        {score.parts.length > 0 && (
          <FormControl fullWidth size="small">
            <InputLabel id="page-turner-part-label">{t.pageTurnerSelectPart}</InputLabel>
            <Select
              labelId="page-turner-part-label"
              label={t.pageTurnerSelectPart}
              value={selectedPartIndex}
              onChange={(e) => onPartIndexChange(Number(e.target.value))}
            >
              {score.parts.map((part, idx) => (
                <MenuItem key={part.id || idx} value={idx}>
                  {part.name || `${t.instruments} ${idx + 1}`}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}

        {/* 2. Accompaniment Option (only when score has > 1 part) */}
        {hasMultipleParts && (
          <Box
            sx={{
              p: 1.75,
              borderRadius: '12px',
              bgcolor: 'action.hover',
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
              {t.pageTurnerAccompanimentLabel}
            </Typography>
            <RadioGroup
              value={hearAccompaniment ? 'live' : 'solo'}
              onChange={(e) => onHearAccompanimentChange(e.target.value === 'live')}
            >
              <FormControlLabel
                value="solo"
                control={<Radio size="small" color="success" />}
                label={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <HeadphonesIcon fontSize="small" color="action" />
                    <Typography variant="body2">{t.pageTurnerAccompanimentSolo}</Typography>
                  </Box>
                }
              />
              <FormControlLabel
                value="live"
                control={<Radio size="small" color="success" />}
                label={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <SpeakerIcon fontSize="small" color="action" />
                    <Typography variant="body2">{t.pageTurnerAccompanimentLive}</Typography>
                  </Box>
                }
              />
            </RadioGroup>
          </Box>
        )}

        {/* 3. Skip Repeats Checkbox (off by default) */}
        <Box
          sx={{
            px: 1.75,
            py: 1,
            borderRadius: '12px',
            border: '1px solid',
            borderColor: 'divider',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <FormControlLabel
            control={
              <Checkbox
                checked={skipRepeats}
                onChange={(e) => onSkipRepeatsChange(e.target.checked)}
                color="success"
              />
            }
            label={
              <Typography variant="body2" sx={{ fontWeight: 500 }}>
                {t.pageTurnerSkipRepeats}
              </Typography>
            }
            sx={{ m: 0, width: '100%' }}
          />
        </Box>

        {/* 4. Page Turn Style (Paginated mode) */}
        {viewMode === ViewMode.Paginated && (
          <Box>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: 'block', mb: 0.75 }}
            >
              {t.pageTurnerTurnStyleLabel}
            </Typography>
            <ToggleButtonGroup
              exclusive
              fullWidth
              size="small"
              value={turnStyle}
              onChange={(_, val: PageTurnStyle | null) => {
                if (val) onTurnStyleChange(val);
              }}
            >
              <ToggleButton value="early-flip" sx={{ textTransform: 'none' }}>
                {t.pageTurnerTurnStyleFlip}
              </ToggleButton>
              <ToggleButton value="half-page" sx={{ textTransform: 'none' }}>
                {t.pageTurnerTurnStyleCurtain}
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
        )}

        {/* 5. Turn Timing Sensitivity */}
        <Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
            {t.pageTurnerTimingLabel}
          </Typography>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={lookaheadSensitivity}
            onChange={(_, val: LookaheadSensitivity | null) => {
              if (val) onLookaheadSensitivityChange(val);
            }}
          >
            <ToggleButton value="early" sx={{ textTransform: 'none' }}>
              {t.pageTurnerTimingEarly}
            </ToggleButton>
            <ToggleButton value="normal" sx={{ textTransform: 'none' }}>
              {t.pageTurnerTimingNormal}
            </ToggleButton>
            <ToggleButton value="late" sx={{ textTransform: 'none' }}>
              {t.pageTurnerTimingLate}
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>

        {/* 6. Input Source (Microphone vs MIDI) */}
        <Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
            {t.pageTurnerInputSource}
          </Typography>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={inputSource}
            onChange={(_, val: FollowerInputSource | null) => {
              if (val) onInputSourceChange(val);
            }}
          >
            <ToggleButton value="microphone" sx={{ textTransform: 'none', gap: 0.75 }}>
              <MicIcon fontSize="small" />
              {t.pageTurnerInputMic}
            </ToggleButton>
            <ToggleButton value="midi" sx={{ textTransform: 'none', gap: 0.75 }}>
              <PianoIcon fontSize="small" />
              {t.pageTurnerInputMidi}
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>
      </Box>
    </BaseDialog>
  );
};
