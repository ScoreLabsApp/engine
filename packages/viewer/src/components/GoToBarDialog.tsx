import { ArrowForward } from '@mui/icons-material';
import { Button, FormControl, InputLabel, MenuItem, Select, Stack, TextField } from '@mui/material';
import { useEffect, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

export interface GoToBarStaffOption {
  partIndex: number;
  staffIndex: number;
  label: string;
}

interface GoToBarDialogProps {
  open: boolean;
  onClose: () => void;
  /** Called with the bar number as printed, counting from 1, and optional target staff. */
  onGo: (barNumber: number, staff?: { partIndex: number; staffIndex: number }) => void;
  barCount: number;
  currentBar: number;
  staves?: GoToBarStaffOption[];
  currentStaffKey?: string;
}

/** Sibelius's Go to Bar (Ctrl/Cmd+Alt+G): type a bar number, press Enter, land there. */
export function GoToBarDialog({
  open,
  onClose,
  onGo,
  barCount,
  currentBar,
  staves = [],
  currentStaffKey,
}: GoToBarDialogProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [selectedStaffKey, setSelectedStaffKey] = useState(currentStaffKey ?? '0:0');

  useEffect(() => {
    if (open) {
      setValue(String(currentBar));
      setSelectedStaffKey(currentStaffKey ?? '0:0');
    }
  }, [open, currentBar, currentStaffKey]);

  const bar = Number.parseInt(value, 10);
  const valid = Number.isFinite(bar) && bar >= 1 && bar <= barCount;

  const handleGo = () => {
    if (!valid) return;
    if (staves.length > 1) {
      const [pStr, sStr] = selectedStaffKey.split(':');
      const partIndex = Number.parseInt(pStr, 10);
      const staffIndex = Number.parseInt(sStr, 10);

      if (Number.isFinite(partIndex) && Number.isFinite(staffIndex)) {
        onGo(bar, { partIndex, staffIndex });
        onClose();
        return;
      }
    }
    onGo(bar);
    onClose();
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      onEnter={handleGo}
      icon={<ArrowForward sx={{ fontSize: 20 }} />}
      title={t.goToBar}
      subtitle={t.goToBarSubtitle.replace('{count}', String(barCount))}
      maxWidth="xs"
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none', fontWeight: 600 }}>
            {t.cancel}
          </Button>
          <Button
            onClick={handleGo}
            disabled={!valid}
            variant="contained"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
          >
            {t.goToBarGo}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <TextField
          autoFocus
          fullWidth
          type="number"
          label={t.goToBarLabel}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={(e) => e.target.select()}
          error={value !== '' && !valid}
          slotProps={{ htmlInput: { min: 1, max: barCount } }}
        />
        {staves.length > 1 && (
          <FormControl fullWidth size="small">
            <InputLabel id="go-to-bar-staff-label">{t.goToBarStaffLabel}</InputLabel>
            <Select
              labelId="go-to-bar-staff-label"
              value={selectedStaffKey}
              label={t.goToBarStaffLabel}
              onChange={(e) => setSelectedStaffKey(e.target.value)}
            >
              {staves.map((st) => {
                const key = `${st.partIndex}:${st.staffIndex}`;
                return (
                  <MenuItem key={key} value={key}>
                    {st.label}
                  </MenuItem>
                );
              })}
            </Select>
          </FormControl>
        )}
      </Stack>
    </BaseDialog>
  );
}
