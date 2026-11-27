import { PlayArrow } from '@mui/icons-material';
import { Box, Button, IconButton, Typography } from '@mui/material';
import React, { useEffect, useRef } from 'react';

import { useTranslation } from '../../contexts/LanguageContext';
import type { StageMode } from './conductorPrefs';

/** A card in the middle of the stage, above everything on it. */
function StageCard({
  title,
  children,
  action,
  onClose,
  secondary,
}: {
  title: string;
  children: React.ReactNode;
  action: string;
  onClose: () => void;
  secondary?: { label: string; onClick: () => void };
}): React.JSX.Element {
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => buttonRef.current?.focus(), []);

  return (
    <Box
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
      sx={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 40,
        width: 'min(440px, calc(100% - 32px))',
        p: 3,
        borderRadius: 3,
        bgcolor: 'rgba(15, 23, 42, 0.96)',
        border: '1px solid rgba(245, 158, 11, 0.45)',
        boxShadow: '0 20px 60px rgba(0,0,0,0.7)',
        color: '#e2e8f0',
      }}
    >
      <Typography variant="h6" sx={{ fontWeight: 800, mb: 1.5, color: '#fff' }}>
        {title}
      </Typography>
      {children}
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 2.5 }}>
        {secondary && (
          <Button onClick={secondary.onClick} sx={{ color: '#cbd5e1', textTransform: 'none' }}>
            {secondary.label}
          </Button>
        )}
        <Button
          ref={buttonRef}
          variant="contained"
          onClick={onClose}
          sx={{
            textTransform: 'none',
            fontWeight: 700,
            bgcolor: '#f59e0b',
            color: '#111',
            '&:hover': { bgcolor: '#fbbf24' },
          }}
        >
          {action}
        </Button>
      </Box>
    </Box>
  );
}

const BODY = { color: '#cbd5e1', lineHeight: 1.55, mb: 1 } as const;

/** What a mode is about: shown the first time it's chosen, and again from Help. */
export function ModeCard({
  mode,
  onClose,
}: {
  mode: StageMode;
  onClose: () => void;
}): React.JSX.Element {
  const { t } = useTranslation();

  if (mode === 'listen') {
    return (
      <StageCard title={t.maestroListenTitle} action={t.maestroListenGo} onClose={onClose}>
        <Typography sx={BODY}>{t.maestroListenBody}</Typography>
      </StageCard>
    );
  }
  return (
    <StageCard title={t.maestroConductTitle} action={t.maestroConductGo} onClose={onClose}>
      <Typography sx={BODY}>{t.maestroConductBody}</Typography>
      <Typography sx={{ ...BODY, fontSize: 14, color: '#94a3b8' }}>
        {t.maestroConductExtras}
      </Typography>
    </StageCard>
  );
}

/** The piece is over. */
export function FinishCard({
  onPlayAgain,
  onClose,
}: {
  onPlayAgain: () => void;
  onClose: () => void;
}): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <StageCard
      title={t.maestroBravo}
      action={t.maestroPlayAgain}
      onClose={onPlayAgain}
      secondary={{ label: t.maestroCloseCard, onClick: onClose }}
    >
      <Typography sx={BODY}>{t.maestroBravoBody}</Typography>
    </StageCard>
  );
}

/** Listening and paused: one big button to start the performance. */
export function ListenPrompt({ onPlay }: { onPlay: () => void }): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <IconButton
      onClick={(e) => {
        // Not a beat: the stage behind doesn't need to hear about it.
        e.stopPropagation();
        onPlay();
      }}
      aria-label={t.maestroPlayPerformance}
      sx={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 30,
        width: 88,
        height: 88,
        bgcolor: 'rgba(245, 158, 11, 0.92)',
        color: '#111',
        boxShadow: '0 10px 40px rgba(0,0,0,0.6)',
        '&:hover': { bgcolor: '#fbbf24' },
      }}
    >
      <PlayArrow sx={{ fontSize: 52 }} />
    </IconButton>
  );
}
