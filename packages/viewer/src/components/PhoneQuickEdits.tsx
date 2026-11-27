import { Add, Remove, Tune } from '@mui/icons-material';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  Fab,
  IconButton,
  Slider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';

import { Score } from '../../models/Score';
import { useTranslation } from '../contexts/LanguageContext';
import { trackViewerEvent } from '../services/analytics';

const MIN_BPM = 30;
const MAX_BPM = 240;
const MAX_SEMITONES = 12;

interface PhoneQuickEditsProps {
  score: Score;
  /** Applies and saves the edited score. */
  onApply: (next: Score) => void;
}

/**
 * Phones open scores read-only, since notation editing does not fit the screen. These are the
 * edits that do: rename, change the tempo and transpose, each saved straight away.
 */
export function PhoneQuickEdits({ score, onApply }: PhoneQuickEditsProps): React.JSX.Element {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(score.title);
  const [bpm, setBpm] = useState(score.bpm);
  const [semitones, setSemitones] = useState(0);

  useEffect(() => {
    if (!open) return;
    setTitle(score.title);
    setBpm(score.bpm);
    setSemitones(0);
  }, [open, score]);

  const trimmedTitle = title.trim();
  const changed =
    (trimmedTitle !== '' && trimmedTitle !== score.title) || bpm !== score.bpm || semitones !== 0;

  const handleSave = (): void => {
    let next: Score = score;
    if (trimmedTitle && trimmedTitle !== score.title) next = next.withTitle(trimmedTitle);
    if (bpm !== score.bpm) next = next.withBpm(bpm);
    if (semitones !== 0) next = next.transpose(semitones);
    trackViewerEvent('phone_quick_edit', {
      title: trimmedTitle !== score.title,
      tempo: bpm !== score.bpm,
      semitones,
    });
    onApply(next);
    setOpen(false);
  };

  const semitoneLabel = semitones > 0 ? `+${semitones}` : String(semitones);

  return (
    <>
      <Fab
        variant="extended"
        size="medium"
        color="primary"
        onClick={() => setOpen(true)}
        sx={{
          position: 'absolute',
          right: 16,
          bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
          zIndex: 1200,
          textTransform: 'none',
          fontWeight: 600,
        }}
      >
        <Tune sx={{ mr: 1, fontSize: 20 }} />
        {t.quickEdits}
      </Fab>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        aria-labelledby="phone-quick-edits-title"
        PaperProps={{ sx: { borderRadius: 3, mx: 2 } }}
      >
        <DialogContent sx={{ pt: 3, px: 3 }}>
          <Typography
            id="phone-quick-edits-title"
            component="h2"
            sx={{ fontSize: '1.2rem', fontWeight: 700, mb: 0.5 }}
          >
            {t.quickEdits}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
            {t.quickEditsHint}
          </Typography>

          <Stack spacing={3}>
            <TextField
              label={t.quickEditsScoreTitle}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              fullWidth
              size="small"
            />

            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {t.quickEditsTempo}: {bpm}
              </Typography>
              <Slider
                value={bpm}
                min={MIN_BPM}
                max={MAX_BPM}
                step={1}
                onChange={(_e, value) => setBpm(value as number)}
                aria-label={t.quickEditsTempo}
              />
            </Box>

            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
                {t.quickEditsTranspose}
              </Typography>
              <Stack direction="row" alignItems="center" spacing={2}>
                <IconButton
                  aria-label={t.quickEditsTransposeDown}
                  onClick={() => setSemitones((n) => Math.max(-MAX_SEMITONES, n - 1))}
                  disabled={semitones <= -MAX_SEMITONES}
                  sx={{ border: '1px solid', borderColor: 'divider' }}
                >
                  <Remove />
                </IconButton>
                <Box sx={{ minWidth: 72, textAlign: 'center' }} aria-live="polite">
                  <Typography sx={{ fontSize: '1.4rem', fontWeight: 700, lineHeight: 1.1 }}>
                    {semitoneLabel}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t.quickEditsSemitones}
                  </Typography>
                </Box>
                <IconButton
                  aria-label={t.quickEditsTransposeUp}
                  onClick={() => setSemitones((n) => Math.min(MAX_SEMITONES, n + 1))}
                  disabled={semitones >= MAX_SEMITONES}
                  sx={{ border: '1px solid', borderColor: 'divider' }}
                >
                  <Add />
                </IconButton>
              </Stack>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3, flexDirection: 'column', gap: 1 }}>
          <Button variant="contained" fullWidth disabled={!changed} onClick={handleSave}>
            {t.save}
          </Button>
          <Button fullWidth onClick={() => setOpen(false)} sx={{ ml: '0 !important' }}>
            {t.cancel}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
