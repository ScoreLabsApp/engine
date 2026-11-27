import { LibraryMusic } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useMemo, useState } from 'react';

import { Score } from '../../models/Score';
import {
  ChordSheetLayout,
  StrumPattern,
  chordSheetToScore,
  collectChords,
  parseChordSheet,
} from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { pickPlural } from '../i18n/plural';
import { BaseDialog } from './BaseDialog';

interface ChordSheetDialogProps {
  open: boolean;
  onClose: () => void;
  onImport: (score: Score) => void;
}

const PLACEHOLDER = `[Verse 1]
Am           C            D            F
There is a house in New Orleans

— or ChordPro —

{title: House of the Rising Sun}
[Am]There is a [C]house in [D]New Or-[F]leans`;

/**
 * Paste a song's chords and lyrics and get a chord chart.
 *
 * Both shapes people actually have are accepted: ChordPro files, and the chords-over-lyrics
 * text that lyrics sites publish. The preview updates as you type so it is obvious whether
 * the paste was understood before anything is imported.
 */
export function ChordSheetDialog({ open, onClose, onImport }: ChordSheetDialogProps) {
  const { t, language } = useTranslation();
  const [text, setText] = useState('');
  const [includeDiagrams, setIncludeDiagrams] = useState(true);
  const [layout, setLayout] = useState<ChordSheetLayout>('tab');
  const [strum, setStrum] = useState<StrumPattern>('quarters');

  const preview = useMemo(() => {
    if (!text.trim()) return null;
    try {
      const sheet = parseChordSheet(text);
      return {
        sheet,
        chords: collectChords(sheet),
        lineCount: sheet.sections.reduce((sum, s) => sum + s.lines.length, 0),
      };
    } catch {
      return null;
    }
  }, [text]);

  const handleImport = () => {
    if (!text.trim()) return;
    onImport(chordSheetToScore(text, { includeDiagrams, layout, strum }));
    setText('');
    onClose();
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<LibraryMusic sx={{ fontSize: 20 }} />}
      title={t.chordSheetTitle}
      subtitle={t.chordSheetSubtitle}
      maxWidth="sm"
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none', fontWeight: 600 }}>
            {t.cancel}
          </Button>
          <Button
            onClick={handleImport}
            variant="contained"
            disabled={!preview || preview.chords.length === 0}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
          >
            {t.chordSheetImport}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <TextField
          multiline
          minRows={10}
          maxRows={16}
          fullWidth
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={PLACEHOLDER}
          slotProps={{
            input: {
              sx: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13 },
            },
          }}
          sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
        />

        <Stack direction="row" spacing={1.5}>
          <TextField
            select
            fullWidth
            size="small"
            label={t.chordSheetLayout}
            value={layout}
            onChange={(e) => setLayout(e.target.value as ChordSheetLayout)}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
          >
            <MenuItem value="tab">{t.chordSheetLayoutTab}</MenuItem>
            <MenuItem value="both">{t.chordSheetLayoutBoth}</MenuItem>
            <MenuItem value="chart">{t.chordSheetLayoutChart}</MenuItem>
          </TextField>

          <TextField
            select
            fullWidth
            size="small"
            label={t.chordSheetStrum}
            value={strum}
            // A chord chart has no rhythm to play, so the strum has nothing to act on.
            disabled={layout === 'chart'}
            onChange={(e) => setStrum(e.target.value as StrumPattern)}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
          >
            <MenuItem value="quarters">{t.chordSheetStrumQuarters}</MenuItem>
            <MenuItem value="downUp8">{t.chordSheetStrumEighths}</MenuItem>
            <MenuItem value="arpeggio">{t.chordSheetStrumArpeggio}</MenuItem>
            <MenuItem value="whole">{t.chordSheetStrumWhole}</MenuItem>
          </TextField>
        </Stack>

        <FormControlLabel
          control={
            <Switch
              checked={includeDiagrams}
              onChange={(e) => setIncludeDiagrams(e.target.checked)}
              size="small"
            />
          }
          label={
            <Typography variant="body2" fontWeight={600}>
              {t.chordSheetDiagrams}
            </Typography>
          }
        />

        {text.trim() && preview && preview.chords.length > 0 && (
          <Box>
            <Typography
              variant="caption"
              color="text.secondary"
              fontWeight={700}
              sx={{ mb: 0.75, display: 'block' }}
            >
              {pickPlural(language, preview.chords.length, t.chordSheetFoundOne, t.chordSheetFound)
                .replace('{chords}', String(preview.chords.length))
                .replace(
                  '{lines}',
                  pickPlural(
                    language,
                    preview.lineCount,
                    t.chordSheetLinesOne,
                    t.chordSheetLines,
                  ).replace('{count}', String(preview.lineCount)),
                )}
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
              {preview.chords.map((chord) => (
                <Chip
                  key={chord}
                  label={chord}
                  size="small"
                  sx={{ fontWeight: 700, fontSize: '0.72rem' }}
                />
              ))}
            </Box>
          </Box>
        )}

        {text.trim() && (!preview || preview.chords.length === 0) && (
          <Alert severity="warning" sx={{ borderRadius: '10px' }}>
            {t.chordSheetNoChords}
          </Alert>
        )}
      </Stack>
    </BaseDialog>
  );
}
