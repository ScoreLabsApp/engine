import { BookmarkAddRounded } from '@mui/icons-material';
import {
  Box,
  Button,
  Chip,
  DialogActions,
  DialogContent,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

export interface MovementDialogProps {
  open: boolean;
  onClose: () => void;
  targetMeasureIndex: number;
  initialNumber?: string;
  initialTitle?: string;
  initialStartOnNewPage?: boolean;
  isExistingMovement?: boolean;
  onSave: (data: {
    movementNumber: string;
    movementTitle?: string;
    startOnNewPage: boolean;
  }) => void;
  onRemove?: () => void;
}

const ROMAN_NUMERAL_SUGGESTIONS = ['I', 'II', 'III', 'IV', 'V', 'VI'];

const TEMPO_SUGGESTIONS = [
  'Allegro',
  'Andante',
  'Vivace',
  'Adagio',
  'Presto',
  'Moderato',
  'Largo',
  'Menuetto',
];

export function MovementDialog({
  open,
  onClose,
  targetMeasureIndex,
  initialNumber = '',
  initialTitle = '',
  initialStartOnNewPage = true,
  isExistingMovement = false,
  onSave,
  onRemove,
}: MovementDialogProps): React.ReactElement {
  const { t } = useTranslation();
  const [movementNumber, setMovementNumber] = useState(initialNumber);
  const [movementTitle, setMovementTitle] = useState(initialTitle);
  const [startOnNewPage, setStartOnNewPage] = useState(initialStartOnNewPage);

  useEffect(() => {
    if (open) {
      setMovementNumber(initialNumber);
      setMovementTitle(initialTitle);
      setStartOnNewPage(initialStartOnNewPage);
    }
  }, [open, initialNumber, initialTitle, initialStartOnNewPage]);

  const handleSave = (): void => {
    const num = movementNumber.trim();
    const title = movementTitle.trim();
    if (!num && !title) return;
    onSave({
      movementNumber: num,
      movementTitle: title || undefined,
      startOnNewPage,
    });
    onClose();
  };

  const handleRemove = (): void => {
    onRemove?.();
    onClose();
  };

  const dialogTitle = isExistingMovement
    ? t.editMovement || 'Edit Movement'
    : t.addMovement || 'Add Movement';

  const measureLabel = `${t.measure || 'Measure'} ${targetMeasureIndex + 1}`;

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      title={dialogTitle}
      subtitle={measureLabel}
      icon={<BookmarkAddRounded sx={{ color: 'primary.main', fontSize: 24 }} />}
      maxWidth="xs"
      onEnter={handleSave}
    >
      <DialogContent sx={{ p: 2.5 }}>
        <Stack spacing={2.5}>
          {/* Movement Number */}
          <Box>
            <TextField
              label={t.movementNumber || 'Movement Number'}
              value={movementNumber}
              onChange={(e) => setMovementNumber(e.target.value)}
              placeholder="e.g. I, II, III"
              fullWidth
              size="small"
              autoFocus
              variant="outlined"
            />
            <Stack direction="row" spacing={0.75} sx={{ mt: 1, flexWrap: 'wrap', gap: 0.75 }}>
              {ROMAN_NUMERAL_SUGGESTIONS.map((roman) => (
                <Chip
                  key={roman}
                  label={roman}
                  size="small"
                  clickable
                  variant={movementNumber.trim() === roman ? 'filled' : 'outlined'}
                  color={movementNumber.trim() === roman ? 'primary' : 'default'}
                  onClick={() => setMovementNumber(roman)}
                  sx={{ fontFamily: 'serif', fontWeight: 700 }}
                />
              ))}
            </Stack>
          </Box>

          {/* Movement Title / Character */}
          <Box>
            <TextField
              label={t.movementTitle || 'Movement Title / Tempo'}
              value={movementTitle}
              onChange={(e) => setMovementTitle(e.target.value)}
              placeholder="e.g. Vivace, Andante, Allegro"
              fullWidth
              size="small"
              variant="outlined"
            />
            <Stack direction="row" spacing={0.75} sx={{ mt: 1, flexWrap: 'wrap', gap: 0.75 }}>
              {TEMPO_SUGGESTIONS.map((tempo) => (
                <Chip
                  key={tempo}
                  label={tempo}
                  size="small"
                  clickable
                  variant={movementTitle.trim() === tempo ? 'filled' : 'outlined'}
                  color={movementTitle.trim() === tempo ? 'primary' : 'default'}
                  onClick={() => setMovementTitle(tempo)}
                  sx={{ fontStyle: 'italic' }}
                />
              ))}
            </Stack>
          </Box>

          {/* Start on new page */}
          <Box sx={{ pt: 0.5 }}>
            <FormControlLabel
              control={
                <Switch
                  checked={startOnNewPage}
                  onChange={(e) => setStartOnNewPage(e.target.checked)}
                  color="primary"
                />
              }
              label={
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {t.startOnNewPage || 'Start on new page'}
                </Typography>
              }
            />
          </Box>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 2.5, pb: 2, pt: 1, justifyContent: 'space-between' }}>
        <Box>
          {isExistingMovement && onRemove && (
            <Button color="error" variant="text" size="small" onClick={handleRemove}>
              {t.removeMovement || 'Remove Movement'}
            </Button>
          )}
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" size="small" onClick={onClose}>
            {t.cancel || 'Cancel'}
          </Button>
          <Button
            variant="contained"
            size="small"
            onClick={handleSave}
            disabled={!movementNumber.trim() && !movementTitle.trim()}
          >
            {t.save || 'Save'}
          </Button>
        </Stack>
      </DialogActions>
    </BaseDialog>
  );
}
