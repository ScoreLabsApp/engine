import { Check, ChevronLeft, ChevronRight, PlayArrow, Stop } from '@mui/icons-material';
import {
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  Select,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Score } from '../../models/Score';
import { Clef } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { pickPlural } from '../i18n/plural';
import {
  activeClefOnStaff,
  activeFifthsOnStaff,
  barCheckId,
  barConfidenceListOf,
  fillBarWithRests,
  findBarIssues,
  formatBeatsOff,
  importLayoutKeyOf,
  pdfImportLayoutOf,
  suggestedMeter,
  trimBarToMeter,
  withBarClef,
  withBarKey,
  withBarMeter,
  withBarOctaveShift,
  withBarPickup,
} from '../utils/importReview';

export interface ImportReviewBarProps {
  score: Score;
  selectedBar: number | null;
  selectedPartIndex?: number;
  selectedStaffIndex?: number;
  sourceAudioUrl?: string | null;
  onSelectBar: (measureIndex: number) => void;
  onUpdateScore: (next: Score) => void;
}

const CLEF_CHOICES: Array<{ value: Clef; label: string }> = [
  { value: Clef.Treble, label: '𝄞' },
  { value: Clef.Bass, label: '𝄢' },
  { value: Clef.Alto, label: '𝄡 C3' },
  { value: Clef.Tenor, label: '𝄡 C4' },
  { value: Clef.Treble8vaBassa, label: '𝄞₈' },
];

const formatFifths = (fifths: number): string => {
  if (fifths === 0) return '0';
  return fifths > 0 ? `${fifths}♯` : `${-fifths}♭`;
};

export function ImportReviewBar({
  score,
  selectedBar,
  selectedPartIndex = 0,
  selectedStaffIndex = 0,
  sourceAudioUrl = null,
  onSelectBar,
  onUpdateScore,
}: ImportReviewBarProps): React.JSX.Element | null {
  const { t, language } = useTranslation();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const pdfImport = pdfImportLayoutOf(score.layoutConfig);
  const importKey = importLayoutKeyOf(score.layoutConfig);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const [isPlayingSlice, setIsPlayingSlice] = useState(false);

  const stopOriginalSlice = useCallback(() => {
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlayingSlice(false);
  }, []);

  const playOriginalSlice = useCallback(
    (url: string, rawStartSec: number, rawEndSec: number) => {
      stopOriginalSlice();
      const startSec = Math.max(0, rawStartSec);
      const durMs = Math.max(250, (rawEndSec - startSec) * 1000);
      const el = new Audio(url);
      el.currentTime = startSec;
      el.addEventListener('ended', () => setIsPlayingSlice(false), { once: true });
      audioRef.current = el;
      setIsPlayingSlice(true);
      void el.play().catch(() => {
        setIsPlayingSlice(false);
      });
      stopTimerRef.current = window.setTimeout(() => {
        stopOriginalSlice();
      }, durMs + 60);
    },
    [stopOriginalSlice],
  );

  useEffect(() => {
    return () => {
      stopOriginalSlice();
    };
  }, [stopOriginalSlice]);

  const confidence = useMemo(
    () => barConfidenceListOf(pdfImport?.measureConfidence),
    [pdfImport?.measureConfidence],
  );
  const checkedSet = useMemo(() => new Set(pdfImport?.checkedBars ?? []), [pdfImport?.checkedBars]);
  const issues = useMemo(
    () => (pdfImport ? findBarIssues(score, { confidence, checked: checkedSet }) : []),
    [pdfImport, score, confidence, checkedSet],
  );

  const hasAudioSpans = Boolean(sourceAudioUrl && pdfImport?.measureAudioSpans?.length);

  if (!pdfImport) return null;
  if (issues.length === 0 && selectedBar === null && !hasAudioSpans) return null;

  const activeBar = selectedBar ?? issues[0]?.measureIndex ?? 0;
  const activeAudioSpan =
    sourceAudioUrl && pdfImport.measureAudioSpans
      ? (pdfImport.measureAudioSpans.find((s) => s.measureIndex === activeBar) ??
        pdfImport.measureAudioSpans[activeBar] ??
        null)
      : null;

  const handleToggleOriginalAudio = () => {
    if (!sourceAudioUrl || !activeAudioSpan) return;
    if (isPlayingSlice) {
      stopOriginalSlice();
      return;
    }
    playOriginalSlice(sourceAudioUrl, activeAudioSpan.startSec, activeAudioSpan.endSec);
  };

  const currentIssue = issues.find((i) => i.measureIndex === activeBar);
  const meterSuggestion = currentIssue?.beatsOff ? suggestedMeter(score, activeBar) : null;

  const partIdx = Math.min(Math.max(0, selectedPartIndex), Math.max(0, score.parts.length - 1));
  const part = score.parts[partIdx];
  const staffIdx = Math.min(
    Math.max(0, selectedStaffIndex),
    Math.max(0, (part?.staves.length ?? 1) - 1),
  );
  const staff = part?.staves[staffIdx];
  const isPitchedStaff =
    !!staff && !staff.isMirror && staff.clef !== Clef.Percussion && staff.clef !== Clef.Tab;

  const currentClef = staff
    ? activeClefOnStaff(staff.measures, staff.clef, activeBar)
    : Clef.Treble;
  const currentFifths = staff
    ? activeFifthsOnStaff(staff.measures, score.keySignature.fifths, activeBar)
    : score.keySignature.fifths;

  const jumpPrev = () => {
    if (issues.length === 0) return;
    const prev = [...issues].reverse().find((i) => i.measureIndex < activeBar);
    onSelectBar((prev ?? issues[issues.length - 1]).measureIndex);
  };

  const jumpNext = () => {
    if (issues.length === 0) return;
    const next = issues.find((i) => i.measureIndex > activeBar);
    onSelectBar((next ?? issues[0]).measureIndex);
  };

  const handleMarkChecked = () => {
    const id = barCheckId(score, activeBar);
    if (!id) return;
    const prevChecked = pdfImport.checkedBars ?? [];
    if (prevChecked.includes(id)) return;
    const prevLayout = (score.layoutConfig ?? {}) as Record<string, unknown>;
    const prevOcr = (prevLayout[importKey] ?? {}) as Record<string, unknown>;
    const nextScore = score.withLayoutConfig({
      ...prevLayout,
      [importKey]: {
        ...prevOcr,
        checkedBars: [...prevChecked, id],
      },
    });
    onUpdateScore(nextScore);
  };

  return (
    <Box
      data-testid="import-review-bar"
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 0.75,
        px: 1.5,
        py: 0.5,
        borderBottom: '1px solid',
        borderColor: isDark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(148, 163, 184, 0.3)',
        bgcolor: isDark ? 'rgba(15, 23, 42, 0.72)' : 'rgba(254, 252, 232, 0.85)',
        flexShrink: 0,
      }}
    >
      {issues.length > 0 && (
        <>
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'warning.main', mr: 0.25 }}>
            {pickPlural(
              language,
              issues.length,
              t.reviewIssuesRemainingOne,
              t.reviewIssuesRemaining,
            ).replace('{{count}}', String(issues.length))}
          </Typography>
          <Tooltip title={t.reviewPrevIssue}>
            <IconButton
              size="small"
              aria-label={t.reviewPrevIssue}
              data-testid="review-prev-issue"
              onClick={jumpPrev}
            >
              <ChevronLeft fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title={t.reviewNextIssue}>
            <IconButton
              size="small"
              aria-label={t.reviewNextIssue}
              data-testid="review-next-issue"
              onClick={jumpNext}
            >
              <ChevronRight fontSize="small" />
            </IconButton>
          </Tooltip>
        </>
      )}

      <Chip
        size="small"
        label={t.reviewBarLabel.replace('{{bar}}', String(activeBar + 1))}
        variant="outlined"
        sx={{ fontWeight: 700, height: 24 }}
      />

      {activeAudioSpan && sourceAudioUrl && (
        <Button
          size="small"
          color={isPlayingSlice ? 'error' : 'primary'}
          variant={isPlayingSlice ? 'contained' : 'outlined'}
          startIcon={
            isPlayingSlice ? <Stop sx={{ fontSize: 14 }} /> : <PlayArrow sx={{ fontSize: 14 }} />
          }
          data-testid="review-play-original-audio"
          onClick={handleToggleOriginalAudio}
          sx={{ textTransform: 'none', py: 0.15, minHeight: 24, fontSize: '0.75rem' }}
        >
          {isPlayingSlice ? t.reviewStopOriginalAudio : t.reviewPlayOriginalAudio}
        </Button>
      )}

      {currentIssue?.beatsOff !== null && currentIssue?.beatsOff !== undefined && (
        <Chip
          size="small"
          color="warning"
          data-testid="review-beats-off"
          label={formatBeatsOff(currentIssue.beatsOff)}
          sx={{ fontWeight: 700, height: 24 }}
        />
      )}

      {currentIssue?.beatsOff !== null &&
        currentIssue?.beatsOff !== undefined &&
        currentIssue.beatsOff < 0 && (
          <>
            <Button
              size="small"
              variant="outlined"
              data-testid="review-fill-rests"
              onClick={() => onUpdateScore(fillBarWithRests(score, activeBar))}
              sx={{ textTransform: 'none', py: 0.15, minHeight: 24, fontSize: '0.75rem' }}
            >
              {t.reviewFillRests}
            </Button>
            {activeBar === 0 && (
              <Button
                size="small"
                variant="outlined"
                data-testid="review-mark-pickup"
                onClick={() => onUpdateScore(withBarPickup(score, 0, true))}
                sx={{ textTransform: 'none', py: 0.15, minHeight: 24, fontSize: '0.75rem' }}
              >
                {t.reviewMarkPickup}
              </Button>
            )}
          </>
        )}

      {currentIssue?.beatsOff !== null &&
        currentIssue?.beatsOff !== undefined &&
        currentIssue.beatsOff > 0 && (
          <Button
            size="small"
            variant="outlined"
            data-testid="review-trim-bar"
            onClick={() => onUpdateScore(trimBarToMeter(score, activeBar))}
            sx={{ textTransform: 'none', py: 0.15, minHeight: 24, fontSize: '0.75rem' }}
          >
            {t.reviewTrimBar}
          </Button>
        )}

      {meterSuggestion && (
        <Button
          size="small"
          variant="outlined"
          data-testid="review-set-meter"
          onClick={() => onUpdateScore(withBarMeter(score, activeBar, meterSuggestion))}
          sx={{ textTransform: 'none', py: 0.15, minHeight: 24, fontSize: '0.75rem' }}
        >
          {t.reviewSetMeter.replace(
            '{{meter}}',
            `${meterSuggestion.beats}/${meterSuggestion.beatType}`,
          )}
        </Button>
      )}

      {isPitchedStaff && (
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, ml: 0.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
            {t.reviewClefLabel}
          </Typography>
          <Select
            size="small"
            value={CLEF_CHOICES.some((c) => c.value === currentClef) ? currentClef : Clef.Treble}
            inputProps={{
              'aria-label': t.reviewClefLabel,
              'data-testid': 'review-clef-select',
            }}
            onChange={(e) =>
              onUpdateScore(
                withBarClef(score, partIdx, staffIdx, activeBar, e.target.value as Clef),
              )
            }
            sx={{ height: 24, fontSize: '0.78rem', '.MuiSelect-select': { py: 0, px: 1 } }}
          >
            {CLEF_CHOICES.map((choice) => (
              <MenuItem key={choice.value} value={choice.value}>
                {choice.label}
              </MenuItem>
            ))}
          </Select>

          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, ml: 0.5 }}>
            {t.reviewKeyLabel}
          </Typography>
          <Select
            size="small"
            value={String(Math.max(-7, Math.min(7, currentFifths)))}
            inputProps={{
              'aria-label': t.reviewKeyLabel,
              'data-testid': 'review-key-select',
            }}
            onChange={(e) => onUpdateScore(withBarKey(score, activeBar, Number(e.target.value)))}
            sx={{ height: 24, fontSize: '0.78rem', '.MuiSelect-select': { py: 0, px: 1 } }}
          >
            {[-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7].map((f) => (
              <MenuItem key={f} value={String(f)}>
                {formatFifths(f)}
              </MenuItem>
            ))}
          </Select>

          <Tooltip title={t.reviewOctaveDown}>
            <Button
              size="small"
              variant="outlined"
              aria-label={t.reviewOctaveDown}
              data-testid="review-octave-down"
              onClick={() =>
                onUpdateScore(withBarOctaveShift(score, partIdx, staffIdx, activeBar, -1))
              }
              sx={{
                textTransform: 'none',
                py: 0,
                px: 0.75,
                minWidth: 0,
                minHeight: 24,
                fontSize: '0.72rem',
                ml: 0.25,
              }}
            >
              −8vb
            </Button>
          </Tooltip>
          <Tooltip title={t.reviewOctaveUp}>
            <Button
              size="small"
              variant="outlined"
              aria-label={t.reviewOctaveUp}
              data-testid="review-octave-up"
              onClick={() =>
                onUpdateScore(withBarOctaveShift(score, partIdx, staffIdx, activeBar, 1))
              }
              sx={{
                textTransform: 'none',
                py: 0,
                px: 0.75,
                minWidth: 0,
                minHeight: 24,
                fontSize: '0.72rem',
              }}
            >
              +8va
            </Button>
          </Tooltip>
        </Box>
      )}

      {currentIssue?.lowConfidence && (
        <Button
          size="small"
          color="success"
          variant="outlined"
          startIcon={<Check sx={{ fontSize: 14 }} />}
          data-testid="review-mark-checked"
          onClick={handleMarkChecked}
          sx={{ textTransform: 'none', py: 0.15, minHeight: 24, fontSize: '0.75rem', ml: 'auto' }}
        >
          {t.reviewMarkChecked}
        </Button>
      )}
    </Box>
  );
}
