import { Mic } from '@mui/icons-material';
import {
  Box,
  Button,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Switch,
  Typography,
} from '@mui/material';

import { useTranslation } from '../contexts/LanguageContext';
import { TranscribeStaffOption } from '../utils/transcribe';
import { BaseDialog } from './BaseDialog';

interface TranscribeDialogProps {
  open: boolean;
  options: TranscribeStaffOption[];
  selectedKey: string;
  startMeasureIndex?: number | null;
  onSelectKey: (key: string) => void;
  onClose: () => void;
  onStart: () => void;
  isStarting?: boolean;
  error?: string | null;
  mode?: 'midi' | 'hum';
  /** Hum mode: offer recording at a slower tempo than the score. */
  showSlowOption?: boolean;
  slowRecording?: boolean;
  onToggleSlowRecording?: (value: boolean) => void;
  slowRecordingBpm?: number;
}

type Copy = {
  title: string;
  subtitle: string;
  start: string;
  starting: string;
};

export function TranscribeDialog({
  open,
  options,
  selectedKey,
  startMeasureIndex,
  onSelectKey,
  onClose,
  onStart,
  isStarting = false,
  error,
  mode = 'midi',
  showSlowOption = false,
  slowRecording = false,
  onToggleSlowRecording,
  slowRecordingBpm = 60,
}: TranscribeDialogProps): React.JSX.Element {
  const { t } = useTranslation();
  const copy: Copy =
    mode === 'hum'
      ? {
          title: t.humToScoreTitle,
          subtitle: t.humToScoreSubtitle,
          start: t.humToScoreStart,
          starting: t.humToScoreStarting,
        }
      : {
          title: t.transcribeMidiTitle,
          subtitle: t.transcribeMidiSubtitle,
          start: t.transcribeMidiStart,
          starting: t.transcribeMidiStarting,
        };
  const selectedOption = options.find(
    (opt) => `${opt.partIndex}-${opt.staffIndex}` === selectedKey,
  );

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<Mic sx={{ fontSize: 20 }} />}
      title={copy.title}
      subtitle={copy.subtitle}
      maxWidth="md"
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ fontWeight: 600, textTransform: 'none' }}>
            {t.cancel}
          </Button>
          <Button
            onClick={onStart}
            variant="contained"
            disableElevation
            disabled={isStarting || options.length === 0}
            sx={{
              px: 3,
              py: 1,
              fontWeight: 700,
              textTransform: 'none',
              borderRadius: '10px',
            }}
          >
            {isStarting ? copy.starting : copy.start}
          </Button>
        </>
      }
    >
      <Stack spacing={2.25}>
        <Box
          sx={{
            p: 1.5,
            borderRadius: 2,
            bgcolor: 'rgba(51, 168, 84, 0.06)',
            color: 'text.secondary',
            border: '1px solid',
            borderColor: 'rgba(51, 168, 84, 0.14)',
          }}
        >
          <Typography variant="caption" sx={{ fontWeight: 800, display: 'block', mb: 0.35 }}>
            {t.transcribeStartPoint}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {typeof startMeasureIndex === 'number'
              ? t.transcribeStartMeasure.replace('{number}', String(startMeasureIndex + 1))
              : t.transcribeStartBeginning}
          </Typography>
        </Box>

        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
            {t.transcribeSelectStaff}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.25 }}>
            {t.transcribeSelectStaffHelp}
          </Typography>
          <RadioGroup
            value={selectedKey}
            onChange={(e) => onSelectKey(e.target.value)}
            sx={{ gap: 0.75 }}
          >
            {options.map((opt) => {
              const key = `${opt.partIndex}-${opt.staffIndex}`;
              return (
                <FormControlLabel
                  key={key}
                  value={key}
                  control={<Radio />}
                  label={
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {opt.label}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {t.transcribeTarget}
                      </Typography>
                    </Box>
                  }
                  sx={{
                    px: 1.25,
                    py: 0.9,
                    m: 0,
                    borderRadius: 2,
                    border: '1px solid',
                    borderColor: key === selectedKey ? 'primary.main' : 'divider',
                    bgcolor: key === selectedKey ? 'rgba(51, 168, 84, 0.05)' : 'transparent',
                    alignItems: 'flex-start',
                  }}
                />
              );
            })}
          </RadioGroup>
        </Box>

        {showSlowOption && (
          <Box
            sx={{
              px: 1.5,
              py: 1,
              borderRadius: 2,
              border: '1px solid',
              borderColor: slowRecording ? 'primary.main' : 'divider',
              bgcolor: slowRecording ? 'rgba(51, 168, 84, 0.05)' : 'transparent',
            }}
          >
            <FormControlLabel
              sx={{ m: 0, alignItems: 'flex-start', gap: 1 }}
              control={
                <Switch
                  size="small"
                  checked={slowRecording}
                  onChange={(e) => onToggleSlowRecording?.(e.target.checked)}
                />
              }
              label={
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    {t.transcribeSlowLabel.replace('{bpm}', String(slowRecordingBpm))}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t.transcribeSlowHelp}
                  </Typography>
                </Box>
              }
            />
          </Box>
        )}

        {selectedOption && (
          <Box
            sx={{
              p: 1.5,
              borderRadius: 2,
              bgcolor: 'rgba(51, 168, 84, 0.06)',
              color: 'text.secondary',
              border: '1px solid',
              borderColor: 'rgba(51, 168, 84, 0.14)',
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              Selected: {selectedOption.label}
            </Typography>
          </Box>
        )}

        {error && (
          <Box
            sx={{
              p: 1.5,
              borderRadius: 2,
              bgcolor: 'rgba(239, 68, 68, 0.08)',
              color: 'error.main',
              border: '1px solid',
              borderColor: 'rgba(239, 68, 68, 0.16)',
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {error}
            </Typography>
          </Box>
        )}
      </Stack>
    </BaseDialog>
  );
}
