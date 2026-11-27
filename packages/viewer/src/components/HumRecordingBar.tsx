import { keyframes } from '@emotion/react';
import { Box, Button, Paper, Typography } from '@mui/material';

import { useTranslation } from '../contexts/LanguageContext';
import { TranscribeStatus } from '../hooks/useTranscribeMidi';
import { pickPlural } from '../i18n/plural';
import { fillTemplate } from '../utils/kidsBlockText';

interface HumRecordingBarProps {
  status: TranscribeStatus;
  statusLabel: string;
  /** 0-based beat index from the metronome (count-in beats come first). */
  beat: number;
  beatsPerMeasure: number;
  capturedCount: number;
  onStop: () => void;
}

const pulse = keyframes`
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.35); opacity: 0.55; }
`;

export function HumRecordingBar({
  status,
  statusLabel,
  beat,
  beatsPerMeasure,
  capturedCount,
  onStop,
}: HumRecordingBarProps): React.JSX.Element {
  const { t, language } = useTranslation();
  const isCountIn = status === 'count-in';
  const countdown = Math.max(1, beatsPerMeasure - beat);
  const beatInBar = isCountIn
    ? Math.min(beat, beatsPerMeasure - 1)
    : (((beat - beatsPerMeasure) % beatsPerMeasure) + beatsPerMeasure) % beatsPerMeasure;
  const barNumber = isCountIn ? 0 : Math.floor((beat - beatsPerMeasure) / beatsPerMeasure) + 1;

  return (
    <Paper
      elevation={6}
      sx={{
        position: 'absolute',
        top: 16,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 1300,
        px: 2,
        py: 1,
        borderRadius: 999,
        display: 'flex',
        alignItems: 'center',
        gap: 1.75,
        bgcolor: 'background.paper',
        backgroundImage: 'none',
        border: '1px solid',
        borderColor: 'divider',
        maxWidth: 'calc(100vw - 32px)',
      }}
    >
      <Box
        sx={{
          width: 10,
          height: 10,
          borderRadius: '50%',
          bgcolor: isCountIn ? 'warning.main' : 'error.main',
          animation: `${pulse} ${isCountIn ? '0.6s' : '1s'} ease-in-out infinite`,
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          flexShrink: 0,
        }}
      />

      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 800, lineHeight: 1.2, whiteSpace: 'nowrap' }}>
          {statusLabel}
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
          {isCountIn
            ? t.humStartingIn
            : fillTemplate(
                pickPlural(language, capturedCount, t.humBarNotesOne, t.humBarNotesMany),
                {
                  bar: barNumber,
                  count: capturedCount,
                },
              )}
        </Typography>
      </Box>

      {isCountIn ? (
        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            bgcolor: 'warning.main',
            color: 'warning.contrastText',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 900,
            fontSize: '1.1rem',
            flexShrink: 0,
          }}
        >
          {countdown}
        </Box>
      ) : (
        <Box sx={{ display: 'flex', gap: 0.6, flexShrink: 0 }}>
          {Array.from({ length: beatsPerMeasure }).map((_, index) => (
            <Box
              key={index}
              sx={{
                width: index === beatInBar ? 12 : 8,
                height: index === beatInBar ? 12 : 8,
                borderRadius: '50%',
                alignSelf: 'center',
                bgcolor:
                  index === beatInBar
                    ? 'primary.main'
                    : index === 0
                      ? 'text.secondary'
                      : 'action.disabled',
                transition: 'width 80ms, height 80ms',
              }}
            />
          ))}
        </Box>
      )}

      <Button
        variant="contained"
        color="error"
        disableElevation
        onClick={onStop}
        sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 999, px: 2, flexShrink: 0 }}
      >
        {t.humStop}
      </Button>
    </Paper>
  );
}
