import { ArrowForward } from '@mui/icons-material';
import { Button, TextField } from '@mui/material';
import { useEffect, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface GoToBarDialogProps {
  open: boolean;
  onClose: () => void;
  /** Called with the bar number as printed, counting from 1. */
  onGo: (barNumber: number) => void;
  barCount: number;
  currentBar: number;
}

/** Sibelius's Go to Bar (Ctrl/Cmd+Alt+G): type a bar number, press Enter, land there. */
export function GoToBarDialog({ open, onClose, onGo, barCount, currentBar }: GoToBarDialogProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');

  useEffect(() => {
    if (open) setValue(String(currentBar));
  }, [open, currentBar]);

  const bar = Number.parseInt(value, 10);
  const valid = Number.isFinite(bar) && bar >= 1 && bar <= barCount;

  const handleGo = () => {
    if (!valid) return;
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
        sx={{ mt: 1 }}
      />
    </BaseDialog>
  );
}
