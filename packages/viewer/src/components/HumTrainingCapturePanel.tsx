import { Check, Close, CloudUpload, Download, ErrorOutline } from '@mui/icons-material';
import { Box, Button, CircularProgress, IconButton, Paper, Stack, Typography } from '@mui/material';

import { HumTrainingCapture } from '../hooks/useHumTranscribe';

interface HumTrainingCapturePanelProps {
  capture: HumTrainingCapture;
  onSaveCorrection: () => void;
  onDismiss: () => void;
}

const EXTENSIONS: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/mp4': 'mp4',
  'audio/mpeg': 'mp3',
};

function extensionFor(mimeType: string): string {
  return EXTENSIONS[mimeType.split(';')[0].trim()] ?? 'bin';
}

function timestampStem(iso: string): string {
  return `hum-capture-${iso.replace(/[:.]/g, '-').replace('T', '_').replace('Z', '')}`;
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function HumTrainingCapturePanel({
  capture,
  onSaveCorrection,
  onDismiss,
}: HumTrainingCapturePanelProps): React.JSX.Element {
  const stem = timestampStem(String(capture.meta.recordedAt ?? new Date().toISOString()));
  const audioName = `${stem}.${extensionFor(capture.audio.mimeType)}`;
  const sizeKb = Math.max(1, Math.round(capture.audio.blob.size / 1024));
  const noteCount = Array.isArray(
    (capture.meta.pipeline as { segmenterNotes?: unknown[] })?.segmenterNotes,
  )
    ? (capture.meta.pipeline as { segmenterNotes: unknown[] }).segmenterNotes.length
    : 0;

  const uploading = capture.uploadState === 'uploading';
  const uploaded = capture.uploadState === 'uploaded';
  const uploadFailed = capture.uploadState === 'error';
  const labelSaving = capture.labelState === 'uploading';
  const labelSaved = capture.labelState === 'uploaded';

  const uploadLine = uploading
    ? 'Uploading…'
    : uploaded
      ? `Uploaded · ${capture.sessionId}`
      : uploadFailed
        ? `Upload failed: ${capture.uploadError ?? 'unknown'}`
        : 'Not uploaded (download below)';

  return (
    <Paper
      elevation={8}
      sx={{
        position: 'fixed',
        bottom: 24,
        left: 24,
        zIndex: 5000,
        p: 1.5,
        width: 280,
        borderRadius: 3,
        bgcolor: 'background.paper',
        backgroundImage: 'none',
        border: '2px solid',
        borderColor: uploadFailed ? 'error.main' : 'primary.main',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 800 }}>
            Training capture
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
            {extensionFor(capture.audio.mimeType).toUpperCase()} · {sizeKb} KB · {noteCount} notes
          </Typography>
          <Typography
            variant="caption"
            sx={{
              color: uploadFailed ? 'error.main' : uploaded ? 'success.main' : 'text.secondary',
              display: 'block',
              wordBreak: 'break-all',
            }}
          >
            {uploadLine}
          </Typography>
        </Box>
        <IconButton size="small" onClick={onDismiss} sx={{ p: 0.25, mt: -0.5, mr: -0.5 }}>
          <Close sx={{ fontSize: 16 }} />
        </IconButton>
      </Box>

      <Stack spacing={1} sx={{ mt: 1.25 }}>
        <Button
          size="small"
          variant="contained"
          disableElevation
          disabled={!uploaded || labelSaving || labelSaved}
          startIcon={
            labelSaving ? (
              <CircularProgress size={14} color="inherit" />
            ) : labelSaved ? (
              <Check sx={{ fontSize: 16 }} />
            ) : (
              <CloudUpload sx={{ fontSize: 16 }} />
            )
          }
          onClick={onSaveCorrection}
          sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
        >
          {labelSaved ? 'Correction saved' : 'Save notes as correct'}
        </Button>
        <Typography variant="caption" sx={{ color: 'text.secondary', mt: -0.5 }}>
          Fix the transcription on the staff first, then click this.
        </Typography>

        <Stack direction="row" spacing={1}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<Download sx={{ fontSize: 16 }} />}
            onClick={() => download(capture.audio.blob, audioName)}
            sx={{ flex: 1, textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
          >
            Audio
          </Button>
          <Button
            size="small"
            variant="outlined"
            startIcon={
              uploadFailed ? (
                <ErrorOutline sx={{ fontSize: 16 }} />
              ) : (
                <Download sx={{ fontSize: 16 }} />
              )
            }
            onClick={() =>
              download(
                new Blob([JSON.stringify(capture.meta, null, 2)], { type: 'application/json' }),
                `${stem}.json`,
              )
            }
            sx={{ flex: 1, textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
          >
            Data
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}
