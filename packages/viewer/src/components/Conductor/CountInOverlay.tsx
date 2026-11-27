import { Box, Typography } from '@mui/material';
import React from 'react';

import { useTranslation } from '../../contexts/LanguageContext';

export interface CountInOverlayProps {
  /** Beats tapped so far (0 before the first), and how many the bar needs. */
  count: number;
  of: number;
}

/** A short window leaves a short stage: the card shrinks so the orchestra stays in view. */
const SHORT = '@media (max-height: 820px)';

const KEYFRAMES = {
  '@keyframes countInPop': {
    from: { transform: 'scale(1.35)', opacity: 0.4 },
    to: { transform: 'scale(1)', opacity: 1 },
  },
  '@keyframes countInPress': {
    '0%, 70%, 100%': {
      transform: 'translateY(0)',
      boxShadow: '0 5px 0 #b45309, 0 0 24px rgba(245, 158, 11, 0.5)',
    },
    '80%': {
      transform: 'translateY(4px)',
      boxShadow: '0 1px 0 #b45309, 0 0 32px rgba(245, 158, 11, 0.8)',
    },
  },
};

/**
 * What to do before the music starts, then the count-in as it is tapped: a pressed Space key
 * while waiting, the beat number once tapping, a dot per beat of the bar, and what happens next.
 */
export function CountInOverlay({ count, of }: CountInOverlayProps): React.JSX.Element {
  const { t } = useTranslation();
  const waiting = count === 0;

  const message = waiting
    ? t.maestroCountInPrompt.replace('{{beats}}', String(of))
    : t.maestroCountInHint.replace('{{count}}', String(count)).replace('{{beats}}', String(of));

  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{
        // Low on the stage, so the orchestra stays in view above it.
        position: 'absolute',
        left: '50%',
        bottom: { xs: 72, sm: 56 },
        transform: 'translateX(-50%)',
        zIndex: 20,
        width: 'max-content',
        maxWidth: 'calc(100% - 32px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1.25,
        px: 3,
        py: 2,
        borderRadius: 3,
        bgcolor: 'rgba(15, 23, 42, 0.92)',
        border: '1px solid rgba(245, 158, 11, 0.45)',
        boxShadow: '0 12px 40px rgba(0,0,0,0.7)',
        backdropFilter: 'blur(6px)',
        pointerEvents: 'none',
        ...KEYFRAMES,
        [SHORT]: { bottom: 12, px: 2, py: 1, gap: 0.75 },
      }}
    >
      {waiting ? (
        // The key to press, pressing itself in time, so the gesture reads at a glance.
        <Box
          aria-hidden
          sx={{
            px: 3,
            py: 1.25,
            minWidth: 200,
            textAlign: 'center',
            borderRadius: 2,
            border: '2px solid #f59e0b',
            bgcolor: 'rgba(15, 23, 42, 0.9)',
            color: '#fbbf24',
            fontWeight: 900,
            fontSize: { xs: 18, sm: 22 },
            letterSpacing: 1,
            [SHORT]: { fontSize: 15, py: 0.5, minWidth: 140 },
            animation: 'countInPress 1s ease-in-out infinite',
            boxShadow: '0 5px 0 #b45309, 0 0 24px rgba(245, 158, 11, 0.5)',
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        >
          {t.maestroKeySpace}
        </Box>
      ) : (
        <Typography
          key={count}
          aria-hidden
          sx={{
            fontSize: { xs: 56, sm: 72 },
            [SHORT]: { fontSize: 40 },
            fontWeight: 900,
            lineHeight: 1,
            color: '#fbbf24',
            textShadow: '0 0 24px rgba(245, 158, 11, 0.8), 0 4px 16px rgba(0,0,0,0.8)',
            animation: 'countInPop 0.25s ease-out',
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        >
          {count}
        </Typography>
      )}
      <Box aria-hidden sx={{ display: 'flex', gap: 1 }}>
        {Array.from({ length: of }, (_, i) => (
          <Box
            key={i}
            sx={{
              width: 12,
              height: 12,
              borderRadius: '50%',
              bgcolor: i < count ? '#f59e0b' : 'rgba(255,255,255,0.18)',
              boxShadow: i < count ? '0 0 10px #f59e0b' : 'none',
            }}
          />
        ))}
      </Box>
      <Typography
        variant="body2"
        sx={{
          color: '#e2e8f0',
          fontWeight: 600,
          textAlign: 'center',
          maxWidth: 380,
          [SHORT]: { fontSize: 12, maxWidth: 340 },
        }}
      >
        {message}
      </Typography>
    </Box>
  );
}
