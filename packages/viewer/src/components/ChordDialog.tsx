import { MusicNote } from '@mui/icons-material';
import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Grid,
  IconButton,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useState } from 'react';

import {
  FretboardDiagram,
  chordSymbolFromInput,
  chordSymbolLabel,
  defaultFretboardDiagramForChord,
} from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface ChordDialogProps {
  open: boolean;
  onClose: () => void;
  onSave: (chord: string, diagram?: FretboardDiagram) => void;
  currentChord?: string;
  currentDiagram?: FretboardDiagram;
}

const STRING_NUMBERS = [6, 5, 4, 3, 2, 1];
const FRET_NUMBERS = [1, 2, 3, 4, 5];

export function ChordDialog({
  open,
  onClose,
  onSave,
  currentChord,
  currentDiagram,
}: ChordDialogProps) {
  const { t, noteNameStyle } = useTranslation();
  const [chord, setChord] = useState('');
  const [showDiagram, setShowDiagram] = useState(Boolean(currentDiagram));
  const [diagram, setDiagram] = useState<FretboardDiagram>(
    currentDiagram ?? defaultFretboardDiagramForChord(currentChord),
  );

  useEffect(() => {
    if (open) {
      setChord(chordSymbolLabel(currentChord || '', noteNameStyle));
      setShowDiagram(Boolean(currentDiagram));
      setDiagram(currentDiagram ?? defaultFretboardDiagramForChord(currentChord));
    }
  }, [open, currentChord, currentDiagram, noteNameStyle]);

  const handleSave = () => {
    const normalizedChord = chordSymbolFromInput(chord.trim(), noteNameStyle);
    onSave(normalizedChord, showDiagram ? diagram : undefined);
    onClose();
  };

  // Written in letter names; shown and typed the way the user names notes (`Sol`, `Si♭`).
  // The score always stores letter names — chord symbols are parsed, played and exported
  // from those — so the text is converted back on save.
  const QUICK_ROOTS = ['C', 'G', 'D', 'A', 'E', 'B', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'];
  const QUICK_QUALITIES = ['maj', 'm', '7', 'maj7', 'm7', 'dim', 'aug', 'sus4', '7sus4'];

  const append = (str: string) => {
    setChord((prev) => prev + str);
  };

  const cycleStringHeader = (stringNum: number) => {
    setDiagram((prev) => {
      const open = new Set(prev.openStrings ?? []);
      const muted = new Set(prev.mutedStrings ?? []);
      const dots = prev.dots.filter((d) => d.string !== stringNum);

      if (open.has(stringNum)) {
        open.delete(stringNum);
        muted.add(stringNum);
      } else if (muted.has(stringNum)) {
        muted.delete(stringNum);
      } else {
        open.add(stringNum);
      }
      return {
        ...prev,
        dots,
        openStrings: Array.from(open),
        mutedStrings: Array.from(muted),
      };
    });
  };

  const toggleFretDot = (stringNum: number, fretNum: number) => {
    setDiagram((prev) => {
      const existing = prev.dots.find((d) => d.string === stringNum && d.fret === fretNum);
      const otherDots = prev.dots.filter((d) => d.string !== stringNum);
      const open = (prev.openStrings ?? []).filter((s) => s !== stringNum);
      const muted = (prev.mutedStrings ?? []).filter((s) => s !== stringNum);
      return {
        ...prev,
        dots: existing ? otherDots : [...otherDots, { string: stringNum, fret: fretNum }],
        openStrings: open,
        mutedStrings: muted,
      };
    });
  };

  return (
    <BaseDialog
      onEnter={handleSave}
      open={open}
      onClose={onClose}
      icon={<MusicNote sx={{ fontSize: 20 }} />}
      title={t.chordSymbolTitle}
      subtitle={t.chordSymbolSubtitle}
      maxWidth="xs"
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none', fontWeight: 600 }}>
            {t.cancel}
          </Button>
          <Button
            onClick={handleSave}
            variant="contained"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
          >
            {t.save}
          </Button>
        </>
      }
    >
      <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <TextField
          autoFocus
          fullWidth
          label={t.chordLabel}
          value={chord}
          onChange={(e) => setChord(e.target.value)}
          placeholder={t.chordPlaceholder}
          variant="outlined"
        />

        <Box>
          <Typography
            variant="caption"
            sx={{
              fontWeight: 700,
              color: 'text.secondary',
              mb: 1,
              display: 'block',
            }}
          >
            {t.chordRoots}
          </Typography>
          <Grid container spacing={1}>
            {QUICK_ROOTS.map((root) => (
              <Grid size={{ xs: 2 }} key={root}>
                <Button
                  size="small"
                  variant="outlined"
                  fullWidth
                  onClick={() => setChord(chordSymbolLabel(root, noteNameStyle))}
                  sx={{ minWidth: 0, px: 0, textTransform: 'none', borderRadius: '8px' }}
                >
                  {chordSymbolLabel(root, noteNameStyle)}
                </Button>
              </Grid>
            ))}
          </Grid>
        </Box>

        <Box>
          <Typography
            variant="caption"
            sx={{
              fontWeight: 700,
              color: 'text.secondary',
              mb: 1,
              display: 'block',
            }}
          >
            {t.chordQualities}
          </Typography>
          <Grid container spacing={1}>
            {QUICK_QUALITIES.map((q) => (
              <Grid size={{ xs: 4 }} key={q}>
                <Button
                  size="small"
                  variant="outlined"
                  fullWidth
                  onClick={() => append(q)}
                  sx={{ textTransform: 'none', borderRadius: '8px' }}
                >
                  {q}
                </Button>
              </Grid>
            ))}
          </Grid>
        </Box>

        <Box sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 1.5 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <FormControlLabel
              control={
                <Checkbox
                  checked={showDiagram}
                  onChange={(e) => setShowDiagram(e.target.checked)}
                />
              }
              label={
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {t.fretboardGrid}
                </Typography>
              }
            />
            {showDiagram && (
              <Button
                size="small"
                variant="text"
                onClick={() =>
                  setDiagram(
                    defaultFretboardDiagramForChord(
                      chordSymbolFromInput(chord.trim(), noteNameStyle),
                    ),
                  )
                }
                sx={{ textTransform: 'none', fontWeight: 600 }}
              >
                {t.fretboardAutoFill}
              </Button>
            )}
          </Box>

          {showDiagram && (
            <Box
              sx={{
                mt: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 1.5,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  {t.fretboardStartingFret}:
                </Typography>
                <IconButton
                  size="small"
                  disabled={(diagram.startingFret ?? 1) <= 1}
                  onClick={() =>
                    setDiagram((d) => ({
                      ...d,
                      startingFret: Math.max(1, (d.startingFret ?? 1) - 1),
                    }))
                  }
                >
                  −
                </IconButton>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: 700, minWidth: 20, textAlign: 'center' }}
                >
                  {diagram.startingFret ?? 1}
                </Typography>
                <IconButton
                  size="small"
                  disabled={(diagram.startingFret ?? 1) >= 20}
                  onClick={() =>
                    setDiagram((d) => ({
                      ...d,
                      startingFret: Math.min(20, (d.startingFret ?? 1) + 1),
                    }))
                  }
                >
                  +
                </IconButton>
              </Box>

              <Box sx={{ display: 'inline-flex', flexDirection: 'column', gap: 0.5 }}>
                {/* Open / Muted string header row */}
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(6, 28px)', gap: 0.5 }}>
                  {STRING_NUMBERS.map((strNum) => {
                    const isOpen = (diagram.openStrings ?? []).includes(strNum);
                    const isMuted = (diagram.mutedStrings ?? []).includes(strNum);
                    return (
                      <Button
                        key={`hdr-${strNum}`}
                        size="small"
                        variant="outlined"
                        onClick={() => cycleStringHeader(strNum)}
                        sx={{
                          minWidth: 28,
                          width: 28,
                          height: 24,
                          p: 0,
                          fontSize: '0.75rem',
                          fontWeight: 800,
                        }}
                      >
                        {isOpen ? '○' : isMuted ? '×' : '·'}
                      </Button>
                    );
                  })}
                </Box>

                {/* Fret rows */}
                {FRET_NUMBERS.map((fretNum) => (
                  <Box
                    key={`fret-${fretNum}`}
                    sx={{ display: 'grid', gridTemplateColumns: 'repeat(6, 28px)', gap: 0.5 }}
                  >
                    {STRING_NUMBERS.map((strNum) => {
                      const hasDot = diagram.dots.some(
                        (d) => d.string === strNum && d.fret === fretNum,
                      );
                      return (
                        <Button
                          key={`cell-${strNum}-${fretNum}`}
                          size="small"
                          variant={hasDot ? 'contained' : 'outlined'}
                          onClick={() => toggleFretDot(strNum, fretNum)}
                          sx={{
                            minWidth: 28,
                            width: 28,
                            height: 28,
                            p: 0,
                            fontSize: '0.75rem',
                            fontWeight: 800,
                          }}
                        >
                          {hasDot ? '●' : ''}
                        </Button>
                      );
                    })}
                  </Box>
                ))}
              </Box>
            </Box>
          )}
        </Box>
      </Box>
    </BaseDialog>
  );
}
