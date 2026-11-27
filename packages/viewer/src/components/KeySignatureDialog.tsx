import { Add, ArrowDownward, ArrowUpward, Close, MusicNote } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Grid,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import { useEffect, useRef, useState } from 'react';

import {
  Accidental,
  Clef,
  KeySignature,
  KeySignatureAccidental,
  SHARP_ORDER,
  accidentalForAlter,
  isCustomKeySignature,
  keySignatureAccidentals,
  majorKeyTonicName,
  nearestTraditionalFifths,
  stepName,
} from '../../models/types';
import { drawKeySignature } from '../../rendering/glyphs/SignatureGlyphs';
import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface KeySignatureDialogProps {
  open: boolean;
  onClose: () => void;
  onSave: (keySignature: KeySignature) => void;
  currentKeySignature?: KeySignature;
}

/** The seven letters, as `Pitch` numbers them. What each is *called* is the reader's business. */
const STEPS = [0, 1, 2, 3, 4, 5, 6];

/**
 * The alterations a custom signature can carry, by semitones. A natural is left out: a
 * signature states what differs from the open key, and a natural there says nothing.
 */
const CUSTOM_ALTERS = [1, -1, 2, -2, 0.5, -0.5, 1.5, -1.5];

type KeyTab = 'standard' | 'advanced';

interface KeySignaturePreviewProps {
  signature: KeySignature;
  isSelected: boolean;
  onClick: () => void;
  label: string;
}

function KeySignaturePreview({ signature, isSelected, onClick, label }: KeySignaturePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const ls = 8; // Slightly smaller spacing for preview
    const midY = height / 2;

    ctx.clearRect(0, 0, width, height);

    // Draw staff lines
    ctx.strokeStyle = '#e2e8f0'; // slate-200
    ctx.lineWidth = 1;
    for (let i = -2; i <= 2; i++) {
      const y = midY + i * ls;
      ctx.beginPath();
      ctx.moveTo(10, y);
      ctx.lineTo(width - 10, y);
      ctx.stroke();
    }

    // Draw key signature (always Treble for preview clarity)
    // Offset X to leave room for some staff line at the beginning
    drawKeySignature(ctx, 15, midY, signature, Clef.Treble, ls);
  }, [signature]);

  return (
    <Paper
      elevation={0}
      onClick={onClick}
      sx={{
        p: 1.5,
        cursor: 'pointer',
        border: '2px solid',
        borderColor: isSelected ? 'primary.main' : 'divider',
        backgroundColor: isSelected ? 'primary.50' : 'background.paper',
        '&:hover': {
          borderColor: isSelected ? 'primary.main' : 'primary.light',
          backgroundColor: isSelected ? 'primary.50' : 'rgba(0,0,0,0.02)',
        },
        textAlign: 'center',
        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1,
        borderRadius: 2,
      }}
    >
      <canvas
        ref={canvasRef}
        width={80}
        height={50}
        style={{
          filter: isSelected ? 'none' : 'grayscale(0.5) opacity(0.8)',
          transition: 'filter 0.2s',
        }}
      />
      <Typography
        variant="caption"
        sx={{
          fontWeight: isSelected ? 700 : 500,
          color: isSelected ? 'primary.main' : 'text.secondary',
          fontSize: '0.7rem',
        }}
      >
        {label}
      </Typography>
    </Paper>
  );
}

export function KeySignatureDialog({
  open,
  onClose,
  onSave,
  currentKeySignature,
}: KeySignatureDialogProps) {
  const { t, noteNameStyle } = useTranslation();
  const [tab, setTab] = useState<KeyTab>('standard');
  const [fifths, setFifths] = useState<number>(0);
  const [custom, setCustom] = useState<KeySignatureAccidental[]>([]);

  useEffect(() => {
    if (!open) return;
    const isCustom = isCustomKeySignature(currentKeySignature);
    setFifths(currentKeySignature?.fifths || 0);
    // Opening on a custom signature shows it as it is; saving from the standard tab would
    // otherwise quietly throw it away.
    setCustom(isCustom ? [...(currentKeySignature?.accidentals ?? [])] : []);
    setTab(isCustom ? 'advanced' : 'standard');
  }, [open, currentKeySignature]);

  const handleTabChange = (next: KeyTab) => {
    // Arriving at an empty editor, start from the key that was picked: most custom
    // signatures are a standard one with a letter changed.
    if (next === 'advanced' && custom.length === 0) {
      setCustom(keySignatureAccidentals({ fifths }).map(({ step, alter }) => ({ step, alter })));
    }
    setTab(next);
  };

  const handleSave = () => {
    onSave(
      tab === 'advanced'
        ? { fifths: nearestTraditionalFifths(custom), accidentals: custom }
        : { fifths },
    );
    onClose();
  };

  // The tonic follows the reader's naming (B♭ / Si♭); only the word "Major" is translated.
  const keys = [0, 1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7]
    .map((keyFifths) => {
      const name = `${majorKeyTonicName(keyFifths, noteNameStyle)} ${t.keyMajor}`;
      const count = Math.abs(keyFifths);
      return {
        fifths: keyFifths,
        label: keyFifths === 0 ? name : `${name} (${count}${keyFifths > 0 ? '♯' : '♭'})`,
      };
    })
    .sort((a, b) => a.fifths - b.fifths);

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<MusicNote sx={{ fontSize: 20 }} />}
      title={t.keySignature}
      subtitle={t.keySignatureSubtitle}
      maxWidth="sm"
      PaperProps={{
        sx: { maxHeight: '640px' },
      }}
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
            {t.keySignatureApply}
          </Button>
        </>
      }
    >
      <Box>
        <Tabs
          value={tab}
          onChange={(_, next: KeyTab) => handleTabChange(next)}
          sx={{ mb: 2, minHeight: 36, '& .MuiTab-root': { minHeight: 36, textTransform: 'none' } }}
        >
          <Tab value="standard" label={t.keySignatureTabStandard} />
          <Tab value="advanced" label={t.keySignatureTabAdvanced} />
        </Tabs>

        {tab === 'standard' ? (
          <Grid container spacing={1.5}>
            {keys.map((k) => (
              <Grid size={{ xs: 4, sm: 3 }} key={k.fifths}>
                <KeySignaturePreview
                  signature={{ fifths: k.fifths }}
                  label={k.label}
                  isSelected={fifths === k.fifths}
                  onClick={() => setFifths(k.fifths)}
                />
              </Grid>
            ))}
          </Grid>
        ) : (
          <CustomKeySignatureEditor accidentals={custom} onChange={setCustom} />
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 3, textAlign: 'center' }}>
          {t.keySignatureNote}
        </Typography>
      </Box>
    </BaseDialog>
  );
}

/** A signature stated accidental by accidental, printed in the order it is listed. */
function CustomKeySignatureEditor({
  accidentals,
  onChange,
}: {
  accidentals: KeySignatureAccidental[];
  onChange: (next: KeySignatureAccidental[]) => void;
}) {
  const { t, noteNameStyle } = useTranslation();
  const accidentalLabels: Partial<Record<Accidental, string>> = {
    [Accidental.Sharp]: t.sharp,
    [Accidental.Flat]: t.flat,
    [Accidental.DoubleSharp]: t['double-sharp'],
    [Accidental.DoubleFlat]: t['double-flat'],
    [Accidental.TripleSharp]: t['triple-sharp'],
    [Accidental.TripleFlat]: t['triple-flat'],
    [Accidental.QuarterSharp]: t['quarter-sharp'],
    [Accidental.QuarterFlat]: t['quarter-flat'],
    [Accidental.ThreeQuartersSharp]: t['three-quarters-sharp'],
    [Accidental.ThreeQuartersFlat]: t['three-quarters-flat'],
  };

  const alterLabel = (alter: number) => {
    const sign = accidentalForAlter(alter);
    return (sign && accidentalLabels[sign]) ?? String(alter);
  };

  // Without a pinned octave a letter can only be stated once — a second would print over the first.
  const used = new Set(accidentals.map((acc) => acc.step));
  const nextFree = SHARP_ORDER.find((step) => !used.has(step));
  const hasMicrotone = accidentals.some((acc) => !Number.isInteger(acc.alter));

  const update = (index: number, change: Partial<KeySignatureAccidental>) =>
    onChange(
      accidentals.map((acc, i) =>
        // A changed alteration takes its sign from the new value, not the one it replaced.
        i === index ? { ...acc, ...change, accidental: undefined } : acc,
      ),
    );

  const move = (index: number, by: number) => {
    const next = [...accidentals];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };

  return (
    <Stack spacing={1.5}>
      <Typography variant="body2" color="text.secondary">
        {t.keySignatureAdvancedHelp}
      </Typography>

      <Box sx={{ display: 'flex', justifyContent: 'center' }}>
        <KeySignaturePreview
          signature={{ fifths: nearestTraditionalFifths(accidentals), accidentals }}
          label={accidentals.length === 0 ? t.keySignatureEmpty : ''}
          isSelected
          onClick={() => {}}
        />
      </Box>

      {accidentals.map((acc, index) => (
        <Stack key={`${acc.step}-${index}`} direction="row" spacing={1} alignItems="center">
          <Select
            size="small"
            value={acc.step}
            onChange={(e) => update(index, { step: Number(e.target.value) })}
            inputProps={{ 'aria-label': t.keySignatureLetter }}
            sx={{ width: 80 }}
          >
            {STEPS.map((step) => (
              <MenuItem key={step} value={step} disabled={step !== acc.step && used.has(step)}>
                {stepName(step, noteNameStyle)}
              </MenuItem>
            ))}
          </Select>
          <Select
            size="small"
            value={acc.alter}
            onChange={(e) => update(index, { alter: Number(e.target.value) })}
            sx={{ flexGrow: 1 }}
          >
            {/* An imported signature may carry an alteration the list does not offer. */}
            {[...CUSTOM_ALTERS, ...(CUSTOM_ALTERS.includes(acc.alter) ? [] : [acc.alter])].map(
              (alter) => (
                <MenuItem key={alter} value={alter}>
                  {alterLabel(alter)}
                </MenuItem>
              ),
            )}
          </Select>
          <Tooltip title={t.keySignatureMoveEarlier}>
            <span>
              <IconButton size="small" disabled={index === 0} onClick={() => move(index, -1)}>
                <ArrowUpward fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title={t.keySignatureMoveLater}>
            <span>
              <IconButton
                size="small"
                disabled={index === accidentals.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDownward fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title={t.keySignatureRemoveAccidental}>
            <IconButton
              size="small"
              onClick={() => onChange(accidentals.filter((_, i) => i !== index))}
            >
              <Close fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      ))}

      <Box>
        <Button
          startIcon={<Add />}
          size="small"
          disabled={nextFree === undefined}
          onClick={() =>
            nextFree !== undefined && onChange([...accidentals, { step: nextFree, alter: 1 }])
          }
          sx={{ textTransform: 'none', fontWeight: 600 }}
        >
          {t.keySignatureAddAccidental}
        </Button>
      </Box>

      {hasMicrotone && <Alert severity="info">{t.keySignatureMicrotonalNote}</Alert>}
    </Stack>
  );
}
