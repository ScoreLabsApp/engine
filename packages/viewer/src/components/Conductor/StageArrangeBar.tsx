import { OpenWith } from '@mui/icons-material';
import { Box, Button, Typography } from '@mui/material';
import React from 'react';

import { useTranslation } from '../../contexts/LanguageContext';

export interface StageArrangeBarProps {
  /** Some section has a hand-placed seat, so there is something to reset. */
  hasCustomSeats: boolean;
  onReset: () => void;
  onDone: () => void;
}

/** Shown while arranging the stage: what to do, and the way back. */
export function StageArrangeBar({
  hasCustomSeats,
  onReset,
  onDone,
}: StageArrangeBarProps): React.JSX.Element {
  const { t } = useTranslation();

  return (
    <Box
      role="toolbar"
      aria-label={t.maestroArrangeStage}
      sx={{
        position: 'absolute',
        top: { xs: 112, sm: 78 },
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 24,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        px: 2,
        py: 1,
        maxWidth: 'calc(100% - 32px)',
        borderRadius: 3,
        bgcolor: 'rgba(15, 23, 42, 0.92)',
        border: '1px solid rgba(245, 158, 11, 0.5)',
        boxShadow: '0 8px 30px rgba(0,0,0,0.6)',
        backdropFilter: 'blur(6px)',
      }}
    >
      <OpenWith sx={{ color: '#f59e0b', fontSize: 20, flexShrink: 0 }} />
      <Typography variant="body2" sx={{ color: '#e2e8f0', fontWeight: 600, lineHeight: 1.3 }}>
        {t.maestroArrangeHint}
      </Typography>
      <Button
        size="small"
        onClick={onReset}
        disabled={!hasCustomSeats}
        sx={{
          color: '#cbd5e1',
          textTransform: 'none',
          flexShrink: 0,
          '&.Mui-disabled': { color: 'rgba(203, 213, 225, 0.35)' },
        }}
      >
        {t.maestroArrangeReset}
      </Button>
      <Button
        size="small"
        variant="contained"
        onClick={onDone}
        sx={{
          textTransform: 'none',
          fontWeight: 700,
          flexShrink: 0,
          bgcolor: '#f59e0b',
          color: '#111',
          '&:hover': { bgcolor: '#fbbf24' },
        }}
      >
        {t.done}
      </Button>
    </Box>
  );
}
