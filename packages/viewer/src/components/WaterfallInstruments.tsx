import { Close } from '@mui/icons-material';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Typography,
} from '@mui/material';
import { useEffect, useState } from 'react';

import { Score } from '../../models/Score';
import { useTranslation } from '../contexts/LanguageContext';

export interface WaterfallInstrumentsProps {
  open: boolean;
  score?: Score;
  initialPartIndex: number;
  onClose: () => void;
  onApply: (partIndex: number) => void;
}

export function WaterfallInstruments({
  open,
  score,
  initialPartIndex,
  onClose,
  onApply,
}: WaterfallInstrumentsProps) {
  const { t } = useTranslation();
  const [selectedPartIndex, setSelectedPartIndex] = useState(initialPartIndex);

  useEffect(() => {
    if (open) {
      setSelectedPartIndex(initialPartIndex);
    }
  }, [open, initialPartIndex]);

  const handleApply = () => {
    onApply(selectedPartIndex);
    onClose();
  };

  const parts = score?.parts || [];
  const hasOnlyOneInstrument = parts.length <= 1;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ m: 0, p: 2 }}>
        {t.waterfallInstrumentsTitle}
        <IconButton
          aria-label="close"
          onClick={onClose}
          sx={(theme) => ({
            position: 'absolute',
            right: 8,
            top: 8,
            color: theme.palette.grey[500],
          })}
        >
          <Close />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Typography color="text.secondary" sx={{ mb: 3, mt: 1 }}>
          {t.waterfallInstrumentsDesc}
        </Typography>

        <FormControl fullWidth disabled={hasOnlyOneInstrument}>
          <InputLabel id="waterfall-instrument-label">{t.instrumentLabel}</InputLabel>
          <Select
            labelId="waterfall-instrument-label"
            value={selectedPartIndex}
            label={t.instrumentLabel}
            onChange={(e) => setSelectedPartIndex(Number(e.target.value))}
          >
            {parts.map((p, i) => (
              <MenuItem key={i} value={i}>
                {p.name || `${t.instrumentLabel} ${i + 1}`}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose} color="inherit">
          {t.cancel}
        </Button>
        <Button onClick={handleApply} variant="contained" color="primary">
          {t.apply}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
