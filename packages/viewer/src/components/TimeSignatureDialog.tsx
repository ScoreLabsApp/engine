import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useMemo, useState } from 'react';

import { TimeSignature, timeSignatureNumerator, withBeatGroups } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';
import { CommonTimeGlyph, CutTimeGlyph, FourFourGlyph } from './icons/MeterGlyphs';

type Translations = ReturnType<typeof useTranslation>['t'];

interface TimeSignatureDialogProps {
  open: boolean;
  onClose: () => void;
  /** `partOnly` asks for the meter on the selected instrument alone — polymeter. */
  onSave: (
    timeSignature: TimeSignature,
    isPickup?: boolean,
    partOnly?: boolean,
    pickupDurationQuarters?: number,
  ) => void;
  currentTimeSignature?: TimeSignature;
  showPickupToggle?: boolean;
  currentIsPickup?: boolean;
  /** Written duration (in quarter notes) of the pickup measure, when already a pickup. */
  currentPickupDurationQuarters?: number;
  /**
   * The selected instrument, when there is one. Offering polymeter needs a part to give the
   * meter to, so without this the option is not shown.
   */
  partName?: string;
  /** Whether the selected instrument already writes its own meter at this bar. */
  currentPartOnly?: boolean;
  /** The meter the rest of the score is in here, which a part's own has to last as long as. */
  scoreTimeSignature?: TimeSignature;
}

/** A bar's length in quarter notes. */
const barLength = (beats: number, beatType: number) => (beats * 4) / beatType;

/** Candidate pickup durations in quarter notes with readable fractional labels. */
const PICKUP_DURATION_OPTIONS: { quarters: number; label: string }[] = [
  { quarters: 0.25, label: '1/16' },
  { quarters: 0.5, label: '1/8' },
  { quarters: 0.75, label: '3/16' },
  { quarters: 1, label: '1/4' },
  { quarters: 1.5, label: '3/8' },
  { quarters: 2, label: '1/2' },
  { quarters: 3, label: '3/4' },
];

/**
 * The meters worth one click.
 *
 * Common and cut time are presets rather than a separate "display" choice: to a
 * musician they are meters you pick, not a styling applied to 4/4 afterwards.
 * Making them presets is also what removes the old dialog's conflict, where the
 * symbol toggle and the beat controls each tried to decide the same thing.
 */
const PRESETS: { beats: number; beatType: number; symbol?: 'common' | 'cut' }[] = [
  { beats: 4, beatType: 4 },
  { beats: 3, beatType: 4 },
  { beats: 2, beatType: 4 },
  { beats: 3, beatType: 8 },
  { beats: 6, beatType: 8 },
  { beats: 9, beatType: 8 },
  { beats: 12, beatType: 8 },
  { beats: 5, beatType: 4 },
  { beats: 7, beatType: 8 },
  { beats: 2, beatType: 2 },
  { beats: 4, beatType: 4, symbol: 'common' },
  { beats: 2, beatType: 2, symbol: 'cut' },
];

/**
 * Beat units and the translation key naming each. Explicit accessors rather
 * than an index signature: the translation object holds a `string[]` under one
 * key, so casting it to `Record<string, string>` would be a lie.
 */
const BEAT_TYPES: { value: number; label: (t: Translations) => string }[] = [
  { value: 1, label: (t) => t.beatUnit1 },
  { value: 2, label: (t) => t.beatUnit2 },
  { value: 4, label: (t) => t.beatUnit4 },
  { value: 8, label: (t) => t.beatUnit8 },
  { value: 16, label: (t) => t.beatUnit16 },
  { value: 32, label: (t) => t.beatUnit32 },
];

/** "7" → [7]; "3+2" → [3, 2]; anything unusable → []. */
function parseNumerator(text: string): number[] {
  return text
    .split('+')
    .map((part) => Number(part.trim()))
    .filter((n) => Number.isInteger(n) && n > 0 && n <= 64);
}

export function TimeSignatureDialog({
  open,
  onClose,
  onSave,
  currentTimeSignature,
  showPickupToggle = false,
  currentIsPickup = false,
  currentPickupDurationQuarters,
  partName,
  currentPartOnly = false,
  scoreTimeSignature,
}: TimeSignatureDialogProps) {
  const { t } = useTranslation();

  /**
   * One field for the numerator, accepting either a number or an additive
   * grouping. Held as text so "3+" is a legal thing to be halfway through
   * typing — and so a single input owns the numerator outright, which is what
   * makes it impossible for two controls to disagree about it.
   */
  const [numerator, setNumerator] = useState('4');
  const [beatType, setBeatType] = useState(4);
  const [symbol, setSymbol] = useState<'common' | 'cut' | undefined>(undefined);
  const [hidden, setHidden] = useState(false);
  const [pickup, setPickup] = useState(false);
  const [pickupQuarters, setPickupQuarters] = useState(1);
  const [partOnly, setPartOnly] = useState(false);

  useEffect(() => {
    if (!open) return;
    const ts = currentTimeSignature;
    const initBeats = ts?.beats ?? 4;
    const initBeatType = ts?.beatType ?? 4;
    const initBarQuarters = barLength(initBeats, initBeatType);
    const defaultPickup = Math.min(4 / initBeatType, initBarQuarters / 2);
    setNumerator(ts ? timeSignatureNumerator(ts) : '4');
    setBeatType(initBeatType);
    setSymbol(ts?.symbol === 'common' || ts?.symbol === 'cut' ? ts.symbol : undefined);
    setHidden(ts?.hidden ?? false);
    setPickup(currentIsPickup);
    setPickupQuarters(
      currentIsPickup &&
        typeof currentPickupDurationQuarters === 'number' &&
        currentPickupDurationQuarters > 0 &&
        currentPickupDurationQuarters < initBarQuarters - 0.001
        ? currentPickupDurationQuarters
        : defaultPickup,
    );
    setPartOnly(currentPartOnly && partName !== undefined);
  }, [
    open,
    currentTimeSignature,
    currentIsPickup,
    currentPickupDurationQuarters,
    currentPartOnly,
    partName,
  ]);

  const groups = useMemo(() => parseNumerator(numerator), [numerator]);
  const beats = groups.reduce((sum, n) => sum + n, 0);
  const isAdditive = groups.length > 1;
  const currentBarQuarters = beats > 0 ? barLength(beats, beatType) : 4;
  const pickupOptions = (() => {
    const filtered = PICKUP_DURATION_OPTIONS.filter(
      (opt) => opt.quarters < currentBarQuarters - 0.001,
    );
    const unit = 4 / beatType;

    if (
      unit < currentBarQuarters - 0.001 &&
      !filtered.some((opt) => Math.abs(opt.quarters - unit) < 0.001)
    ) {
      filtered.push({ quarters: unit, label: `1/${beatType}` });
      filtered.sort((a, b) => a.quarters - b.quarters);
    }
    return filtered;
  })();

  // Keep pickup duration strictly shorter than the chosen bar length.
  const effectivePickupQuarters = (() => {
    if (pickupQuarters > 0 && pickupQuarters < currentBarQuarters - 0.001) {
      return pickupQuarters;
    }

    const unit = 4 / beatType;

    if (unit < currentBarQuarters - 0.001) return unit;
    return pickupOptions[0]?.quarters ?? 0.5;
  })();

  // Bars hold the same time in every part, so a part's own meter regroups the bar rather
  // than lengthening it: 6/8 against 3/4, never 4/4 against 3/4.
  const scoreMeterLabel = scoreTimeSignature
    ? `${scoreTimeSignature.beats}/${scoreTimeSignature.beatType}`
    : '4/4';
  const lengthMismatch =
    partOnly &&
    groups.length > 0 &&
    barLength(beats, beatType) !==
      barLength(scoreTimeSignature?.beats ?? 4, scoreTimeSignature?.beatType ?? 4);
  const isParsed = groups.length > 0;
  const isValid = isParsed && !lengthMismatch;

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setNumerator(String(preset.beats));
    setBeatType(preset.beatType);
    setSymbol(preset.symbol);
  };

  /**
   * Editing the numbers away from a symbol's meter clears the symbol — a C over
   * a 7/8 bar would be a lie. Kept as a derived check rather than an onChange
   * side effect so it holds however the fields were reached.
   */
  const effectiveSymbol =
    (symbol === 'common' && beats === 4 && beatType === 4) ||
    (symbol === 'cut' && beats === 2 && beatType === 2)
      ? symbol
      : undefined;

  const activePreset = PRESETS.findIndex(
    (p) => p.beats === beats && p.beatType === beatType && p.symbol === effectiveSymbol,
  );

  const handleSave = () => {
    if (!isValid) return;
    const ts = withBeatGroups(
      { beats, beatType, hidden, symbol: effectiveSymbol ?? 'normal' },
      isAdditive ? groups : undefined,
    );

    if (!partOnly && pickup) {
      onSave(ts, true, false, effectivePickupQuarters);
    } else {
      onSave(ts, partOnly ? undefined : pickup, partOnly);
    }
    onClose();
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<FourFourGlyph size={20} />}
      title={t.timeSignature}
      subtitle={t.timeSignatureSubtitle}
      maxWidth="xs"
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none', fontWeight: 600 }}>
            {t.cancel}
          </Button>
          <Button
            onClick={handleSave}
            variant="contained"
            disabled={!isValid}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
          >
            {t.timeSignatureApply}
          </Button>
        </>
      }
    >
      <Stack spacing={2.5} sx={{ mt: 1 }}>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
            {t.timeSignatureCommonMeters}
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 0.75,
            }}
          >
            {PRESETS.map((preset, index) => {
              const selected = index === activePreset;
              return (
                <Box
                  key={`${preset.beats}/${preset.beatType}/${preset.symbol ?? 'n'}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => applyPreset(preset)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      applyPreset(preset);
                    }
                  }}
                  sx={{
                    height: 42,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    borderRadius: '8px',
                    border: '1px solid',
                    borderColor: selected ? 'primary.main' : 'divider',
                    bgcolor: selected ? '#f2fbf4' : 'background.paper',
                    color: selected ? 'primary.dark' : 'text.primary',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    transition: 'all 0.1s ease',
                    '&:hover': { bgcolor: selected ? '#f2fbf4' : 'action.hover' },
                    '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
                  }}
                >
                  {preset.symbol === 'common' ? (
                    <CommonTimeGlyph size={17} title={t.timeSignatureCommonTime} />
                  ) : preset.symbol === 'cut' ? (
                    <CutTimeGlyph size={28} title={t.timeSignatureCutTime} />
                  ) : (
                    `${preset.beats}/${preset.beatType}`
                  )}
                </Box>
              );
            })}
          </Box>
        </Box>

        <Box>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
            {t.timeSignatureCustom}
          </Typography>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <TextField
              size="small"
              value={numerator}
              onChange={(e) => setNumerator(e.target.value.replace(/[^0-9+]/g, ''))}
              error={numerator !== '' && !isParsed}
              label={t.timeSignatureBeatsTop}
              inputProps={{
                inputMode: 'numeric',
                style: { fontWeight: 700, textAlign: 'center' },
                'aria-label': t.timeSignatureBeatsTop,
              }}
              sx={{ width: 110 }}
            />
            <Typography sx={{ color: 'text.secondary', fontWeight: 300, fontSize: '1.4rem' }}>
              /
            </Typography>
            <Select
              size="small"
              value={beatType}
              onChange={(e) => setBeatType(Number(e.target.value))}
              sx={{ flexGrow: 1 }}
              inputProps={{ 'aria-label': t.timeSignatureBeatTypeBottom }}
            >
              {BEAT_TYPES.map((bt) => (
                <MenuItem key={bt.value} value={bt.value}>
                  {bt.value} — {bt.label(t)}
                </MenuItem>
              ))}
            </Select>
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
            {t.timeSignatureNumeratorHelp}
          </Typography>
        </Box>

        {/* What will actually be printed. With three ways of arriving at a
            meter, showing the result removes the ambiguity that explanatory
            captions were carrying before. */}
        <Stack
          direction="row"
          alignItems="center"
          spacing={2}
          sx={{ bgcolor: 'action.hover', borderRadius: '10px', px: 2, py: 1.25 }}
        >
          <Typography variant="caption" color="text.secondary" sx={{ flexGrow: 1 }}>
            {t.timeSignaturePreview}
          </Typography>
          <MeterPreview
            numerator={isParsed ? (isAdditive ? groups.join('+') : String(beats)) : '?'}
            beatType={beatType}
            symbol={effectiveSymbol}
          />
        </Stack>

        <Stack sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 1.5 }}>
          <FormControlLabel
            control={
              <Switch
                checked={hidden}
                onChange={(e) => setHidden(e.target.checked)}
                color="primary"
              />
            }
            label={<Typography variant="body2">{t.timeSignatureHideInScore}</Typography>}
          />
          {partName !== undefined && (
            <FormControlLabel
              control={
                <Switch
                  checked={partOnly}
                  onChange={(e) => setPartOnly(e.target.checked)}
                  color="primary"
                />
              }
              label={
                <Typography variant="body2">
                  {t.timeSignaturePartOnly.replace('{part}', partName)}
                </Typography>
              }
            />
          )}
          {partOnly && !lengthMismatch && (
            <Typography variant="caption" color="text.secondary" sx={{ ml: 6, mt: -0.5 }}>
              {t.timeSignaturePartOnlyHelp.replace('{meter}', scoreMeterLabel)}
            </Typography>
          )}
          {lengthMismatch && (
            <Alert severity="warning" sx={{ mt: 1 }}>
              {t.timeSignaturePartLengthMismatch.replace('{meter}', scoreMeterLabel)}
            </Alert>
          )}
          {showPickupToggle && !partOnly && (
            <>
              <FormControlLabel
                control={
                  <Switch
                    checked={pickup}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setPickup(next);
                      if (next) {
                        const unit = 4 / beatType;
                        setPickupQuarters(
                          unit < currentBarQuarters - 0.001
                            ? unit
                            : (pickupOptions[0]?.quarters ?? 0.5),
                        );
                      }
                    }}
                    color="primary"
                  />
                }
                label={<Typography variant="body2">{t.timeSignaturePickupMeasure}</Typography>}
              />
              {pickup && pickupOptions.length > 0 && (
                <Box sx={{ mt: 1, pl: 0.5 }}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: 'block', mb: 0.75, fontWeight: 600 }}
                  >
                    {t.timeSignaturePickupDuration}
                  </Typography>
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    {pickupOptions.map((opt) => {
                      const selected = Math.abs(effectivePickupQuarters - opt.quarters) < 0.001;
                      return (
                        <Button
                          key={opt.label}
                          size="small"
                          variant={selected ? 'contained' : 'outlined'}
                          onClick={() => setPickupQuarters(opt.quarters)}
                          sx={{
                            minWidth: 46,
                            px: 1.25,
                            py: 0.35,
                            borderRadius: '8px',
                            fontWeight: 700,
                            fontSize: '0.78rem',
                            textTransform: 'none',
                          }}
                        >
                          {opt.label}
                        </Button>
                      );
                    })}
                  </Stack>
                </Box>
              )}
            </>
          )}
        </Stack>
      </Stack>
    </BaseDialog>
  );
}

/** Staff-line spacing in the preview, and the resulting height of the C. */
const PREVIEW_LINE_SPACING = 8;
const PREVIEW_C_HEIGHT = PREVIEW_LINE_SPACING * 2;

/** The signature as it will appear, drawn on a fragment of staff. */
function MeterPreview({
  numerator,
  beatType,
  symbol,
}: {
  numerator: string;
  beatType: number;
  symbol?: 'common' | 'cut';
}) {
  const width = Math.max(56, 30 + numerator.length * 11);

  return (
    <Box
      sx={{
        position: 'relative',
        width,
        height: 52,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Box
        component="svg"
        viewBox={`0 0 ${width} 52`}
        sx={{ position: 'absolute', inset: 0, color: 'text.disabled' }}
        aria-hidden
      >
        {[10, 18, 26, 34, 42].map((y) => (
          <line key={y} x1="0" y1={y} x2={width} y2={y} stroke="currentColor" strokeWidth="1" />
        ))}
      </Box>
      <Box
        sx={{ position: 'relative', display: 'flex', alignItems: 'center', color: 'text.primary' }}
      >
        {symbol === 'common' ? (
          <CommonTimeGlyph size={PREVIEW_C_HEIGHT * (20.9 / 20.45)} />
        ) : symbol === 'cut' ? (
          <CutTimeGlyph size={PREVIEW_C_HEIGHT * (34.05 / 20.45)} />
        ) : (
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              fontFamily: 'serif',
              fontWeight: 700,
              fontSize: '1.05rem',
              lineHeight: 1.05,
            }}
          >
            <span>{numerator}</span>
            <span>{beatType}</span>
          </Box>
        )}
      </Box>
    </Box>
  );
}
