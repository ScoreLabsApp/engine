import { Tune } from '@mui/icons-material';
import {
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  MenuItem,
  Select,
  Slider,
  Stack,
  Typography,
} from '@mui/material';
import { useEffect, useMemo, useState } from 'react';

import { TUNING_PRESETS, Tuning, matchTuningPreset, midiNoteName } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface TuningDialogProps {
  open: boolean;
  onClose: () => void;
  onSave: (strings: number[], capo: number) => void;
  /** Current open-string pitches, highest string first. */
  currentStrings: number[];
  currentCapo?: number;
}

/** Lowest and highest MIDI a peg may be dragged to — roughly B0 up to C5. */
const MIN_STRING_MIDI = 23;
const MAX_STRING_MIDI = 72;

export function TuningDialog({
  open,
  onClose,
  onSave,
  currentStrings,
  currentCapo = 0,
}: TuningDialogProps) {
  const { t, noteNameStyle } = useTranslation();
  const [strings, setStrings] = useState<number[]>(currentStrings);
  const [capo, setCapo] = useState<number>(currentCapo);

  useEffect(() => {
    if (open) {
      setStrings(currentStrings);
      setCapo(currentCapo);
    }
  }, [open, currentStrings, currentCapo]);

  // Only offer presets with the same number of strings — swapping a 6-string guitar for a
  // 4-string bass tuning would silently orphan two strings of music.
  const presets = useMemo(
    () => TUNING_PRESETS.filter((p) => p.strings.length === strings.length),
    [strings.length],
  );

  const matched = useMemo(() => matchTuningPreset(strings), [strings]);

  const applyPreset = (preset: Tuning) => setStrings([...preset.strings]);

  const setString = (index: number, midi: number) => {
    const next = [...strings];
    next[index] = Math.min(MAX_STRING_MIDI, Math.max(MIN_STRING_MIDI, midi));
    setStrings(next);
  };

  const handleSave = () => {
    onSave(strings, capo);
    onClose();
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<Tune sx={{ fontSize: 20 }} />}
      title={t.tuningAndCapo}
      subtitle={t.tuningSubtitle}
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
            {t.apply}
          </Button>
        </>
      }
    >
      <Stack spacing={2.5} sx={{ mt: 1 }}>
        <Box>
          <Typography
            variant="caption"
            color="text.secondary"
            fontWeight={700}
            sx={{ mb: 0.75, display: 'block' }}
          >
            {t.tuningPreset}
          </Typography>
          <Select
            fullWidth
            size="small"
            value={matched?.id ?? 'custom'}
            onChange={(e) => {
              const preset = presets.find((p) => p.id === e.target.value);
              if (preset) applyPreset(preset);
            }}
            sx={{ borderRadius: '10px', fontWeight: 600 }}
          >
            {!matched && (
              <MenuItem value="custom" disabled>
                {t.tuningCustom}
              </MenuItem>
            )}
            {presets.map((preset) => (
              <MenuItem key={preset.id} value={preset.id} sx={{ fontWeight: 600 }}>
                {preset.name}
              </MenuItem>
            ))}
          </Select>
        </Box>

        <Divider />

        <Box>
          <Typography
            variant="caption"
            color="text.secondary"
            fontWeight={700}
            sx={{ mb: 1, display: 'block' }}
          >
            {t.tuningStrings}
          </Typography>
          <Stack spacing={0.75}>
            {strings.map((midi, index) => (
              <Stack
                key={index}
                direction="row"
                alignItems="center"
                spacing={1.5}
                sx={{
                  px: 1.25,
                  py: 0.5,
                  borderRadius: '10px',
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                }}
              >
                <Chip
                  label={index + 1}
                  size="small"
                  sx={{
                    height: 22,
                    minWidth: 22,
                    fontWeight: 800,
                    fontSize: '0.7rem',
                    '& .MuiChip-label': { px: 0.75 },
                  }}
                />
                <IconButton
                  size="small"
                  aria-label={`Lower string ${index + 1}`}
                  onClick={() => setString(index, midi - 1)}
                  disabled={midi <= MIN_STRING_MIDI}
                  sx={{ fontWeight: 800 }}
                >
                  −
                </IconButton>
                <Typography
                  sx={{
                    minWidth: 46,
                    textAlign: 'center',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {midiNoteName(midi, noteNameStyle)}
                </Typography>
                <IconButton
                  size="small"
                  aria-label={`Raise string ${index + 1}`}
                  onClick={() => setString(index, midi + 1)}
                  disabled={midi >= MAX_STRING_MIDI}
                  sx={{ fontWeight: 800 }}
                >
                  +
                </IconButton>
                {capo > 0 && (
                  <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>
                    {t.soundingPitch}: {midiNoteName(midi + capo, noteNameStyle)}
                  </Typography>
                )}
              </Stack>
            ))}
          </Stack>
        </Box>

        <Divider />

        <Box>
          <Stack direction="row" alignItems="baseline" justifyContent="space-between">
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              {t.capo}
            </Typography>
            <Typography variant="caption" fontWeight={800}>
              {capo === 0 ? t.noCapo : `${t.capo} ${capo}`}
            </Typography>
          </Stack>
          <Slider
            value={capo}
            onChange={(_, value) => setCapo(value as number)}
            min={0}
            max={12}
            step={1}
            marks
            valueLabelDisplay="auto"
            sx={{ mt: 0.5 }}
          />
        </Box>
      </Stack>
    </BaseDialog>
  );
}
