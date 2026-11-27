import { keyframes } from '@emotion/react';
import { FiberManualRecord } from '@mui/icons-material';
import { Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import React, { useMemo } from 'react';

import { midiNoteName } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { RecordingActivityEvent, TranscribeStatus } from '../hooks/useTranscribeMidi';
import type { ViewerTranslationKey } from '../i18n/translations';
import { QuarterNoteIcon } from './Toolbar/ToolbarIcons';

interface TranscribeRecordingStripProps {
  status: TranscribeStatus;
  events: RecordingActivityEvent[];
  onStop: () => void;
}

type NoteCluster = {
  id: number;
  startMs: number;
  notes: RecordingActivityEvent[];
  active: boolean;
};

const breathe = keyframes`
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.04); }
`;

const pulse = keyframes`
  0%, 100% { opacity: 0.7; transform: scale(0.98); }
  50% { opacity: 1; transform: scale(1.02); }
`;

function getStatusCopy(status: TranscribeStatus, t: ViewerTranslationKey): string {
  switch (status) {
    case 'count-in':
      return t.transcribeStatusCountIn;
    case 'recording':
      return t.transcribeStatusRecording;
    case 'looping':
      return t.transcribeStatusLooping;
    case 'analyzing':
      return t.transcribeStatusAnalyzing;
    case 'applying-results':
      return t.transcribeStatusApplying;
    case 'done':
      return t.transcribeStatusDone;
    default:
      return t.transcribeStatusReady;
  }
}

function groupByOnset(events: RecordingActivityEvent[], toleranceMs = 45): NoteCluster[] {
  const sorted = [...events].sort((a, b) => a.startMs - b.startMs || a.id - b.id);
  const clusters: NoteCluster[] = [];

  for (const event of sorted) {
    const last = clusters[clusters.length - 1];

    if (last && Math.abs(event.startMs - last.startMs) <= toleranceMs) {
      last.notes.push(event);
      last.active = last.active || event.active;
      continue;
    }

    clusters.push({
      id: event.id,
      startMs: event.startMs,
      notes: [event],
      active: event.active,
    });
  }

  return clusters;
}

function midiToY(midi: number, height: number): number {
  const center = height / 2;
  const step = 3.25;
  return Math.max(12, Math.min(height - 12, center - (midi - 60) * step));
}

export function TranscribeRecordingStrip({
  status,
  events,
  onStop,
}: TranscribeRecordingStripProps): React.JSX.Element {
  const { t, noteNameStyle } = useTranslation();
  const live = status === 'recording' || status === 'looping';
  const clusters = useMemo(() => groupByOnset(events), [events]);
  const visibleClusters = clusters.slice(-8);
  const heldCount = events.filter((event) => event.active).length;
  const capturedCount = events.length;
  const lastCluster = visibleClusters[visibleClusters.length - 1];
  const railHeight = 188;
  const staffLines = [40, 58, 76, 94, 112];
  const step = 80;
  const leftPad = 26;

  return (
    <Paper
      elevation={4}
      sx={{
        position: 'absolute',
        top: 16,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 1250,
        px: { xs: 1.5, sm: 2 },
        py: 1.5,
        borderRadius: 3,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
        minWidth: { xs: 'min(94vw, 360px)', sm: 760 },
        maxWidth: { xs: 'min(94vw, 360px)', sm: 940 },
        border: '1px solid',
        borderColor: live ? 'rgba(51, 168, 84, 0.22)' : 'rgba(0, 0, 0, 0.08)',
        bgcolor: 'rgba(255, 255, 252, 0.96)',
        boxShadow: live ? '0 18px 56px rgba(51, 168, 84, 0.08)' : '0 18px 56px rgba(0, 0, 0, 0.06)',
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        justifyContent="space-between"
        sx={{ width: '100%' }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
          <Box
            sx={{
              width: 12,
              height: 12,
              borderRadius: '50%',
              bgcolor: live ? '#33a854' : '#98a49b',
              flexShrink: 0,
              animation: live ? `${breathe} 1.2s cubic-bezier(0.22, 1, 0.36, 1) infinite` : 'none',
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
          <Box sx={{ minWidth: 0 }}>
            <Stack
              direction="row"
              spacing={0.75}
              alignItems="center"
              sx={{ mb: 0.25, flexWrap: 'wrap' }}
            >
              <Typography variant="body2" sx={{ fontWeight: 900, lineHeight: 1.1 }}>
                {t.transcribeMidiTitle}
              </Typography>
              <Chip
                size="small"
                label={live ? t.transcribeLive : status.replace('-', ' ')}
                sx={{
                  height: 24,
                  fontWeight: 850,
                  bgcolor: live ? 'rgba(51, 168, 84, 0.14)' : 'rgba(0, 0, 0, 0.05)',
                  color: live ? 'primary.main' : 'text.secondary',
                  border: '1px solid',
                  borderColor: live ? 'rgba(51, 168, 84, 0.2)' : 'divider',
                  '& .MuiChip-label': { px: 1 },
                }}
              />
            </Stack>
            <Typography
              variant="caption"
              sx={{ color: 'text.secondary', fontWeight: 600, display: 'block' }}
            >
              {getStatusCopy(status, t)}
            </Typography>
          </Box>
        </Box>

        <Button
          variant="contained"
          disableElevation
          color={status === 'looping' ? 'warning' : 'primary'}
          onClick={onStop}
          sx={{
            textTransform: 'none',
            fontWeight: 850,
            borderRadius: 2,
            px: 2.25,
            whiteSpace: 'nowrap',
            boxShadow: 'none',
          }}
        >
          {t.transcribeStopRecording}
        </Button>
      </Stack>

      <Box
        sx={{
          position: 'relative',
          height: railHeight,
          borderRadius: 3,
          overflow: 'hidden',
          border: '1px solid',
          borderColor: 'rgba(0, 0, 0, 0.08)',
          bgcolor: 'rgba(246, 247, 243, 0.98)',
          backgroundImage: `
            linear-gradient(to bottom,
              transparent 0,
              transparent ${staffLines[0]}px,
              rgba(49, 68, 53, 0.12) ${staffLines[0]}px,
              rgba(49, 68, 53, 0.12) ${staffLines[0] + 1}px,
              transparent ${staffLines[0] + 1}px,
              transparent ${staffLines[1]}px,
              rgba(49, 68, 53, 0.12) ${staffLines[1]}px,
              rgba(49, 68, 53, 0.12) ${staffLines[1] + 1}px,
              transparent ${staffLines[1] + 1}px,
              transparent ${staffLines[2]}px,
              rgba(49, 68, 53, 0.12) ${staffLines[2]}px,
              rgba(49, 68, 53, 0.12) ${staffLines[2] + 1}px,
              transparent ${staffLines[2] + 1}px,
              transparent ${staffLines[3]}px,
              rgba(49, 68, 53, 0.12) ${staffLines[3]}px,
              rgba(49, 68, 53, 0.12) ${staffLines[3] + 1}px,
              transparent ${staffLines[3] + 1}px,
              transparent ${staffLines[4]}px,
              rgba(49, 68, 53, 0.12) ${staffLines[4]}px,
              rgba(49, 68, 53, 0.12) ${staffLines[4] + 1}px,
              transparent ${staffLines[4] + 1}px
            )`,
        }}
      >
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            backgroundImage:
              'linear-gradient(to right, rgba(0,0,0,0.03) 0, rgba(0,0,0,0.03) 1px, transparent 1px, transparent 100%)',
            backgroundSize: '64px 100%',
            opacity: 0.45,
            pointerEvents: 'none',
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 24,
            width: 1,
            bgcolor: live ? 'rgba(51, 168, 84, 0.28)' : 'rgba(0, 0, 0, 0.1)',
            boxShadow: live ? '0 0 0 1px rgba(51, 168, 84, 0.08)' : 'none',
            pointerEvents: 'none',
          }}
        />

        {visibleClusters.length > 0 ? (
          visibleClusters.map((cluster, index) => {
            const x = leftPad + index * step;
            const isRecent = index === visibleClusters.length - 1;
            const accent = cluster.active ? '#1c7f3b' : 'rgba(51, 168, 84, 0.84)';

            return (
              <Box
                key={cluster.id}
                sx={{
                  position: 'absolute',
                  left: x,
                  top: 0,
                  width: 80,
                  height: '100%',
                  transition:
                    'left 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                  opacity: isRecent ? 1 : 0.95,
                  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                }}
              >
                {cluster.notes.map((note, noteIndex) => {
                  const y = midiToY(note.midi, railHeight);
                  const noteWidth = note.active ? 20 : 18;
                  const noteHeight = note.active ? 20 : 18;

                  return (
                    <Box
                      key={`${note.id}-${noteIndex}`}
                      sx={{
                        position: 'absolute',
                        left: 24 + noteIndex * 14,
                        top: y - noteHeight / 2,
                        width: noteWidth,
                        height: noteHeight,
                        color: accent,
                        animation: `${pulse} 1.4s ease-in-out infinite`,
                        animationDelay: `${noteIndex * 80}ms`,
                        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
                      }}
                    >
                      <Box
                        sx={{
                          width: noteWidth,
                          height: noteHeight,
                          display: 'block',
                          color: accent,
                          opacity: note.active ? 1 : 0.84,
                          filter: note.active
                            ? 'drop-shadow(0 6px 8px rgba(51, 168, 84, 0.16))'
                            : 'none',
                          transform: note.active ? 'rotate(-7deg) scale(1.03)' : 'rotate(-7deg)',
                          transformOrigin: 'center center',
                          '& svg': {
                            display: 'block',
                            width: '100%',
                            height: '100%',
                          },
                        }}
                      >
                        <QuarterNoteIcon />
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            );
          })
        ) : (
          <Box
            sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', px: 3 }}
          >
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 850 }}>
                {t.transcribeEmptyTitle}
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: 'text.secondary', fontWeight: 600, display: 'block', mt: 0.5 }}
              >
                {t.transcribeEmptyHelp}
              </Typography>
            </Box>
          </Box>
        )}

        <Box
          sx={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            right: 14,
            width: 1,
            bgcolor: 'rgba(0,0,0,0.08)',
            pointerEvents: 'none',
          }}
        />
      </Box>

      <Stack direction="row" spacing={1.25} flexWrap="wrap" sx={{ color: 'text.secondary' }}>
        <Chip
          size="small"
          icon={
            <FiberManualRecord
              sx={{ fontSize: 12, color: live ? '#33a854 !important' : 'text.secondary' }}
            />
          }
          label={`Held ${heldCount}`}
          sx={{ height: 24, fontWeight: 700, bgcolor: 'rgba(0,0,0,0.04)' }}
        />
        <Chip
          size="small"
          label={`Captured ${capturedCount}`}
          sx={{ height: 24, fontWeight: 700, bgcolor: 'rgba(0,0,0,0.04)' }}
        />
        {lastCluster ? (
          <Chip
            size="small"
            label={`Last ${lastCluster.notes.map((note) => midiNoteName(note.midi, noteNameStyle)).join(' · ')}`}
            sx={{ height: 24, fontWeight: 700, bgcolor: 'rgba(0,0,0,0.04)' }}
          />
        ) : null}
      </Stack>
    </Paper>
  );
}
