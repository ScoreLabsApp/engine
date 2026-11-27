import { Add, Remove, SwapVert } from '@mui/icons-material';
import {
  Button,
  IconButton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { majorKeyTonicName, transposedKeyFifths } from '@scorelabs/core';
import { useMemo, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface TransposeDialogProps {
  open: boolean;
  onClose: () => void;
  onTranspose: (semitones: number, scope: TransposeScope) => void;
  currentKeyFifths: number;
  /** Offer transposing just the selected music, and start there. */
  canTransposeSelection?: boolean;
}

export type TransposeScope = 'selection' | 'score';

export function TransposeDialog({
  open,
  onClose,
  onTranspose,
  currentKeyFifths,
  canTransposeSelection = false,
}: TransposeDialogProps) {
  const { t, noteNameStyle } = useTranslation();
  const [semitones, setSemitones] = useState(0);
  const [scope, setScope] = useState<TransposeScope>('selection');
  const effectiveScope: TransposeScope = canTransposeSelection ? scope : 'score';

  const keyPreview = useMemo(() => {
    const newFifths = transposedKeyFifths(currentKeyFifths, semitones);
    const from = majorKeyTonicName(currentKeyFifths, noteNameStyle);
    return `${from} → ${majorKeyTonicName(newFifths, noteNameStyle)}`;
  }, [currentKeyFifths, semitones, noteNameStyle]);

  const handleClose = () => {
    setSemitones(0);
    onClose();
  };

  const handleApply = () => {
    if (semitones !== 0) {
      onTranspose(semitones, effectiveScope);
    }
    setSemitones(0);
  };

  return (
    <BaseDialog
      open={open}
      onClose={handleClose}
      icon={<SwapVert sx={{ fontSize: 20 }} />}
      title={t.transposeTitle}
      subtitle={t.transposeSubtitle}
      maxWidth="xs"
      actions={
        <>
          <Button
            onClick={handleClose}
            color="inherit"
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {t.cancel}
          </Button>
          <Button
            onClick={handleApply}
            variant="contained"
            disabled={semitones === 0}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
          >
            {t.apply}
          </Button>
        </>
      }
    >
      <Typography align="center" color="text.secondary" sx={{ mb: 3 }}>
        {t.transposeDescription}
      </Typography>

      {canTransposeSelection && (
        <Stack alignItems="center" sx={{ mb: 3 }}>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={scope}
            onChange={(_, value: TransposeScope | null) => value && setScope(value)}
          >
            <ToggleButton value="selection" sx={{ textTransform: 'none', px: 2 }}>
              {t.transposeScopeSelection}
            </ToggleButton>
            <ToggleButton value="score" sx={{ textTransform: 'none', px: 2 }}>
              {t.transposeScopeScore}
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      )}

      <Stack direction="row" alignItems="center" justifyContent="center" spacing={2}>
        <IconButton
          aria-label={t.transposeSemitoneDown}
          onClick={() => setSemitones((prev) => Math.max(-12, prev - 1))}
          sx={{
            bgcolor: 'primary.main',
            color: 'white',
            '&:hover': { bgcolor: 'primary.dark' },
          }}
        >
          <Remove />
        </IconButton>

        <Typography variant="h3" sx={{ minWidth: 80, textAlign: 'center', fontWeight: 700 }}>
          {semitones >= 0 ? `+${semitones}` : semitones}
        </Typography>

        <IconButton
          aria-label={t.transposeSemitoneUp}
          onClick={() => setSemitones((prev) => Math.min(12, prev + 1))}
          sx={{
            bgcolor: 'primary.main',
            color: 'white',
            '&:hover': { bgcolor: 'primary.dark' },
          }}
        >
          <Add />
        </IconButton>
      </Stack>

      <Typography
        align="center"
        variant="subtitle1"
        color="text.secondary"
        sx={{ mt: 2, fontWeight: 600 }}
      >
        {effectiveScope === 'score' ? `${t.transposeKeyLabel}: ${keyPreview}` : '\u00a0'}
      </Typography>
    </BaseDialog>
  );
}
