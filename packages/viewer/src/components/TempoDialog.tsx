import { Speed } from '@mui/icons-material';
import {
  Box,
  Button,
  Checkbox,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Slider,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useEffect, useState } from 'react';

import { Duration, MetricModulation } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

// Custom SVG icons for note durations (from NoteInputToolbar)
const WholeNoteIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor">
    <ellipse cx="12" cy="12" rx="6" ry="4" strokeWidth="1.5" />
  </svg>
);

const HalfNoteIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor">
    <ellipse cx="8" cy="16" rx="5" ry="3.5" strokeWidth="1.5" />
    <line x1="13" y1="16" x2="13" y2="4" strokeWidth="1.5" />
  </svg>
);

const QuarterNoteIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
    <ellipse cx="8" cy="16" rx="5" ry="3.5" />
    <line x1="13" y1="16" x2="13" y2="4" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

const EighthNoteIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
    <ellipse cx="8" cy="16" rx="5" ry="3.5" />
    <line x1="13" y1="16" x2="13" y2="4" stroke="currentColor" strokeWidth="1.5" />
    <line x1="13" y1="4" x2="17" y2="6" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

const SixteenthNoteIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
    <ellipse cx="8" cy="16" rx="5" ry="3.5" />
    <line x1="13" y1="16" x2="13" y2="4" stroke="currentColor" strokeWidth="1.5" />
    <line x1="13" y1="4" x2="17" y2="6" stroke="currentColor" strokeWidth="1.8" />
    <line x1="13" y1="6" x2="17" y2="8" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

interface TempoDialogProps {
  open: boolean;
  onClose: () => void;
  onSave: (
    bpm: number,
    duration: Duration,
    isDotted: boolean,
    gradual?: 'ritardando' | 'accelerando',
    /** The words printed before the metronome mark — *Adagio sostenuto*. Empty for none. */
    text?: string,
    /** Metric modulation equivalence across a tempo change (`♩ = ♩.`). */
    metricModulation?: MetricModulation,
  ) => void;
  currentBpm: number;
  currentText?: string;
  currentDuration: Duration;
  currentIsDotted: boolean;
  currentGradual?: 'ritardando' | 'accelerando';
  currentMetricModulation?: MetricModulation;
  /**
   * A gradual change is a marking at a point in the music, so it belongs to a
   * measure rather than to the score's opening tempo - the control is hidden
   * when this dialog is editing the score-level tempo.
   */
  showGradual?: boolean;
}

export function TempoDialog({
  open,
  onClose,
  onSave,
  currentBpm,
  currentDuration,
  currentIsDotted,
  currentGradual,
  currentMetricModulation,
  currentText = '',
  showGradual = false,
}: TempoDialogProps) {
  const { t } = useTranslation();
  const [bpm, setBpm] = useState(currentBpm);
  const [duration, setDuration] = useState<Duration>(currentDuration);
  const [isDotted, setIsDotted] = useState(currentIsDotted);
  const [gradual, setGradual] = useState<'ritardando' | 'accelerando' | 'none'>('none');
  const [text, setText] = useState(currentText);
  const [hasMetricModulation, setHasMetricModulation] = useState(Boolean(currentMetricModulation));
  const [modFromDuration, setModFromDuration] = useState<Duration>(
    currentMetricModulation?.fromDuration ?? Duration.Quarter,
  );
  const [modFromDotted, setModFromDotted] = useState((currentMetricModulation?.fromDots ?? 0) > 0);
  const [modToDuration, setModToDuration] = useState<Duration>(
    currentMetricModulation?.toDuration ?? Duration.Quarter,
  );
  const [modToDotted, setModToDotted] = useState(
    currentMetricModulation ? (currentMetricModulation.toDots ?? 0) > 0 : true,
  );

  useEffect(() => {
    if (open) {
      setBpm(currentBpm);
      setDuration(currentDuration);
      setIsDotted(currentIsDotted);
      setGradual(currentGradual ?? 'none');
      setText(currentText);
      setHasMetricModulation(Boolean(currentMetricModulation));
      setModFromDuration(currentMetricModulation?.fromDuration ?? Duration.Quarter);
      setModFromDotted((currentMetricModulation?.fromDots ?? 0) > 0);
      setModToDuration(currentMetricModulation?.toDuration ?? Duration.Quarter);
      setModToDotted(currentMetricModulation ? (currentMetricModulation.toDots ?? 0) > 0 : true);
    }
  }, [
    open,
    currentBpm,
    currentDuration,
    currentIsDotted,
    currentGradual,
    currentMetricModulation,
    currentText,
  ]);

  const handleSave = () => {
    const metricModulation: MetricModulation | undefined = hasMetricModulation
      ? {
          fromDuration: modFromDuration,
          fromDots: modFromDotted ? 1 : undefined,
          toDuration: modToDuration,
          toDots: modToDotted ? 1 : undefined,
        }
      : undefined;
    onSave(
      bpm,
      duration,
      isDotted,
      !showGradual || gradual === 'none' ? undefined : gradual,
      text.trim(),
      metricModulation,
    );
    onClose();
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<Speed sx={{ fontSize: 20 }} />}
      title={t.tempo}
      subtitle={t.tempoSubtitle}
      maxWidth="xs"
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none', fontWeight: 600 }}>
            {t.cancel}
          </Button>
          <Button
            onClick={handleSave}
            variant="contained"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
          >
            {t.save}
          </Button>
        </>
      }
    >
      <Stack spacing={3} sx={{ mt: 1 }}>
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
          <FormControl fullWidth>
            <InputLabel>{t.beatNote}</InputLabel>
            <Select
              value={duration}
              label={t.beatNote}
              onChange={(e) => setDuration(e.target.value as Duration)}
              renderValue={(value) => (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {value === Duration.Whole && <WholeNoteIcon />}
                  {value === Duration.Half && <HalfNoteIcon />}
                  {value === Duration.Quarter && <QuarterNoteIcon />}
                  {value === Duration.Eighth && <EighthNoteIcon />}
                  {value === Duration.Sixteenth && <SixteenthNoteIcon />}
                </Box>
              )}
            >
              <MenuItem value={Duration.Whole}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <WholeNoteIcon /> <span>{t.whole}</span>
                </Box>
              </MenuItem>
              <MenuItem value={Duration.Half}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <HalfNoteIcon /> <span>{t.half}</span>
                </Box>
              </MenuItem>
              <MenuItem value={Duration.Quarter}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <QuarterNoteIcon /> <span>{t.quarter}</span>
                </Box>
              </MenuItem>
              <MenuItem value={Duration.Eighth}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <EighthNoteIcon /> <span>{t.eighth}</span>
                </Box>
              </MenuItem>
              <MenuItem value={Duration.Sixteenth}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <SixteenthNoteIcon /> <span>{t.sixteenth}</span>
                </Box>
              </MenuItem>
            </Select>
          </FormControl>

          <FormControlLabel
            control={
              <Checkbox checked={isDotted} onChange={(e) => setIsDotted(e.target.checked)} />
            }
            label={t.dottedTooltip.split(' ')[0]}
          />
        </Box>

        <Box sx={{ px: 1 }}>
          <Typography
            variant="body2"
            gutterBottom
            sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}
          >
            BPM <span>{bpm}</span>
          </Typography>
          <Slider
            value={bpm}
            onChange={(_, v) => setBpm(v as number)}
            min={20}
            max={300}
            step={1}
            valueLabelDisplay="auto"
            marks={[
              { value: 40, label: '40' },
              { value: 120, label: '120' },
              { value: 200, label: '200' },
              { value: 280, label: '280' },
            ]}
          />
        </Box>

        <TextField
          label={t.tempoTextLabel}
          placeholder={t.tempoTextPlaceholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
          fullWidth
        />

        <Box sx={{ px: 0.5 }}>
          <FormControlLabel
            control={
              <Checkbox
                checked={hasMetricModulation}
                onChange={(e) => setHasMetricModulation(e.target.checked)}
              />
            }
            label={
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {t.metricModulation}
              </Typography>
            }
          />
          {hasMetricModulation && (
            <Stack spacing={1.5} sx={{ mt: 1 }}>
              <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
                <FormControl size="small" fullWidth>
                  <InputLabel>{t.metricModulationFrom}</InputLabel>
                  <Select
                    value={modFromDuration}
                    label={t.metricModulationFrom}
                    onChange={(e) => setModFromDuration(e.target.value as Duration)}
                  >
                    <MenuItem value={Duration.Whole}>{t.whole}</MenuItem>
                    <MenuItem value={Duration.Half}>{t.half}</MenuItem>
                    <MenuItem value={Duration.Quarter}>{t.quarter}</MenuItem>
                    <MenuItem value={Duration.Eighth}>{t.eighth}</MenuItem>
                    <MenuItem value={Duration.Sixteenth}>{t.sixteenth}</MenuItem>
                  </Select>
                </FormControl>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={modFromDotted}
                      onChange={(e) => setModFromDotted(e.target.checked)}
                    />
                  }
                  label="."
                />
              </Box>
              <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
                <FormControl size="small" fullWidth>
                  <InputLabel>{t.metricModulationTo}</InputLabel>
                  <Select
                    value={modToDuration}
                    label={t.metricModulationTo}
                    onChange={(e) => setModToDuration(e.target.value as Duration)}
                  >
                    <MenuItem value={Duration.Whole}>{t.whole}</MenuItem>
                    <MenuItem value={Duration.Half}>{t.half}</MenuItem>
                    <MenuItem value={Duration.Quarter}>{t.quarter}</MenuItem>
                    <MenuItem value={Duration.Eighth}>{t.eighth}</MenuItem>
                    <MenuItem value={Duration.Sixteenth}>{t.sixteenth}</MenuItem>
                  </Select>
                </FormControl>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={modToDotted}
                      onChange={(e) => setModToDotted(e.target.checked)}
                    />
                  }
                  label="."
                />
              </Box>
            </Stack>
          )}
        </Box>

        {showGradual && (
          <Box sx={{ px: 1 }}>
            <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
              {t.tempoGradual}
            </Typography>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={gradual}
              onChange={(_, v) => v && setGradual(v)}
            >
              <ToggleButton value="none" sx={{ textTransform: 'none', px: 2, fontWeight: 600 }}>
                {t.tempoGradualNone}
              </ToggleButton>
              <ToggleButton
                value="ritardando"
                sx={{ px: 2.5, fontStyle: 'italic', fontWeight: 700 }}
              >
                rit.
              </ToggleButton>
              <ToggleButton
                value="accelerando"
                sx={{ px: 2.5, fontStyle: 'italic', fontWeight: 700 }}
              >
                accel.
              </ToggleButton>
            </ToggleButtonGroup>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: 'block', mt: 0.75 }}
            >
              {t.tempoGradualHelp}
            </Typography>
          </Box>
        )}
      </Stack>
    </BaseDialog>
  );
}
