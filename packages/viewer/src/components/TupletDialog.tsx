import { Box, Button, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useEffect, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';
import { TripletIcon } from './Toolbar/ToolbarIcons';

interface TupletDialogProps {
  open: boolean;
  onClose: () => void;
  /** `actual` notes played in the time of `normal`. */
  onApply: (actual: number, normal: number) => void;
}

/** The ratios worth one click. `normal` is the power of two the group replaces. */
const PRESETS: { actual: number; normal: number; labelKey: string }[] = [
  { actual: 3, normal: 2, labelKey: 'tupletPresetTriplet' },
  { actual: 5, normal: 4, labelKey: 'tupletPresetQuintuplet' },
  { actual: 6, normal: 4, labelKey: 'tupletPresetSextuplet' },
  { actual: 7, normal: 4, labelKey: 'tupletPresetSeptuplet' },
  { actual: 9, normal: 8, labelKey: 'tupletPresetNonuplet' },
];

const MIN = 2;
const MAX = 32;

export function TupletDialog({ open, onClose, onApply }: TupletDialogProps) {
  const { t } = useTranslation();
  const [actual, setActual] = useState<string>('3');
  const [normal, setNormal] = useState<string>('2');

  useEffect(() => {
    if (open) {
      setActual('3');
      setNormal('2');
    }
  }, [open]);

  const actualNum = Number(actual);
  const normalNum = Number(normal);

  const inRange = (n: number) => Number.isInteger(n) && n >= MIN && n <= MAX;
  const isValid = inRange(actualNum) && inRange(normalNum) && actualNum !== normalNum;

  const handleApply = () => {
    if (!isValid) return;
    onApply(actualNum, normalNum);
    onClose();
  };

  const activePreset = PRESETS.find((p) => p.actual === actualNum && p.normal === normalNum);

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<TripletIcon sx={{ fontSize: 20 }} />}
      title={t.tupletDialogTitle}
      subtitle={t.tupletDialogSubtitle}
      maxWidth="xs"
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none', fontWeight: 600 }}>
            {t.cancel}
          </Button>
          <Button
            onClick={handleApply}
            variant="contained"
            disabled={!isValid}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
          >
            {t.apply}
          </Button>
        </>
      }
    >
      <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
            {t.tupletPresets}
          </Typography>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={activePreset ? `${activePreset.actual}:${activePreset.normal}` : null}
            onChange={(_, v) => {
              if (!v) return;
              const [a, n] = String(v).split(':');
              setActual(a);
              setNormal(n);
            }}
            sx={{ flexWrap: 'wrap' }}
          >
            {PRESETS.map((p) => (
              <ToggleButton
                key={`${p.actual}:${p.normal}`}
                value={`${p.actual}:${p.normal}`}
                sx={{ px: 2, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
              >
                {p.actual}:{p.normal}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>

        <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
          <TextField
            label={t.tupletActual}
            value={actual}
            onChange={(e) => setActual(e.target.value.replace(/[^0-9]/g, ''))}
            error={actual !== '' && !inRange(actualNum)}
            inputProps={{ inputMode: 'numeric', style: { fontWeight: 700 } }}
            sx={{ flex: 1 }}
          />
          <Typography
            sx={{ color: 'text.secondary', fontWeight: 300, fontSize: '1.5rem', mt: 1.2 }}
          >
            :
          </Typography>
          <TextField
            label={t.tupletNormal}
            value={normal}
            onChange={(e) => setNormal(e.target.value.replace(/[^0-9]/g, ''))}
            error={normal !== '' && !inRange(normalNum)}
            inputProps={{ inputMode: 'numeric', style: { fontWeight: 700 } }}
            sx={{ flex: 1 }}
          />
        </Box>

        <Typography variant="body2" color="text.secondary">
          {isValid
            ? t.tupletExplain
                .replace('{actual}', String(actualNum))
                .replace('{normal}', String(normalNum))
            : t.tupletInvalid.replace('{min}', String(MIN)).replace('{max}', String(MAX))}
        </Typography>
      </Box>
    </BaseDialog>
  );
}
