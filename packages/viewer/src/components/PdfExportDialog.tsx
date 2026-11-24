import { Add, PictureAsPdf, Remove } from '@mui/icons-material';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';

import { Score } from '../../models/Score';
import { useTranslation } from '../contexts/LanguageContext';
import type { PdfExportOptions } from '../services/PdfService';
import { viewDisplayName } from '../utils/viewNames';
import { BaseDialog } from './BaseDialog';

export type PdfExportPreset = 'current' | 'scoreAndParts' | 'allParts';

export interface PdfExportDialogProps {
  open: boolean;
  onClose: () => void;
  score: Score;
  activeViewId?: string;
  initialPreset?: PdfExportPreset;
  onExport: (options: PdfExportOptions) => void;
}

export function PdfExportDialog({
  open,
  onClose,
  score,
  activeViewId = 'score',
  initialPreset = 'scoreAndParts',
  onExport,
}: PdfExportDialogProps): React.JSX.Element {
  const { t } = useTranslation();
  const views = useMemo(() => score.getViews(), [score]);
  const scoreView = useMemo(() => views.find((v) => v.kind === 'score'), [views]);
  const groupViews = useMemo(() => views.filter((v) => v.kind === 'group'), [views]);
  const partViews = useMemo(() => views.filter((v) => v.kind === 'part'), [views]);

  const [selectedCopies, setSelectedCopies] = useState<Record<string, number>>({});
  const [outputMode, setOutputMode] = useState<'combined' | 'separate'>('combined');
  const [groupMultiMeasureRests, setGroupMultiMeasureRests] = useState<boolean>(true);
  const [optimizePageTurns, setOptimizePageTurns] = useState<boolean>(true);

  const applyPreset = (preset: PdfExportPreset) => {
    const next: Record<string, number> = {};

    if (preset === 'current') {
      next[activeViewId] = 1;
    } else if (preset === 'scoreAndParts') {
      if (scoreView) next[scoreView.id] = 1;
      for (const pv of partViews) {
        next[pv.id] = 1;
      }
    } else if (preset === 'allParts') {
      for (const pv of partViews) {
        next[pv.id] = 1;
      }
    }
    setSelectedCopies(next);
  };

  useEffect(() => {
    if (!open) return;
    applyPreset(initialPreset);
    setOutputMode('combined');
    setGroupMultiMeasureRests(true);
    setOptimizePageTurns(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPreset, activeViewId, score]);

  const toggleItem = (viewId: string) => {
    setSelectedCopies((prev) => {
      const curr = prev[viewId] ?? 0;
      return {
        ...prev,
        [viewId]: curr > 0 ? 0 : 1,
      };
    });
  };

  const changeCopies = (viewId: string, delta: number) => {
    setSelectedCopies((prev) => {
      const curr = prev[viewId] ?? 0;
      const nextVal = Math.max(0, Math.min(50, curr + delta));
      return {
        ...prev,
        [viewId]: nextVal,
      };
    });
  };

  const allPartsSelected =
    partViews.length > 0 && partViews.every((pv) => (selectedCopies[pv.id] ?? 0) > 0);

  const toggleAllParts = () => {
    setSelectedCopies((prev) => {
      const next = { ...prev };
      const target = allPartsSelected ? 0 : 1;

      for (const pv of partViews) {
        next[pv.id] = target;
      }
      return next;
    });
  };

  const activeItems = useMemo(
    () =>
      views
        .filter((v) => (selectedCopies[v.id] ?? 0) > 0)
        .map((v) => ({
          viewId: v.id,
          copies: selectedCopies[v.id] ?? 1,
        })),
    [views, selectedCopies],
  );

  const totalCopiesCount = useMemo(
    () => activeItems.reduce((sum, item) => sum + item.copies, 0),
    [activeItems],
  );

  const hasSelectedPart = useMemo(
    () => partViews.some((pv) => (selectedCopies[pv.id] ?? 0) > 0),
    [partViews, selectedCopies],
  );

  const handleConfirmExport = () => {
    if (activeItems.length === 0) return;
    onExport({
      items: activeItems,
      outputMode,
      groupMultiMeasureRests,
      optimizePageTurns,
    });
    onClose();
  };

  const renderViewRow = (viewId: string, label: string, subtitleTag?: string) => {
    const copies = selectedCopies[viewId] ?? 0;
    const isChecked = copies > 0;

    return (
      <Box
        key={viewId}
        onClick={() => toggleItem(viewId)}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 1.25,
          py: 0.5,
          borderRadius: '10px',
          border: '1px solid',
          borderColor: isChecked ? 'primary.main' : 'divider',
          bgcolor: isChecked ? 'action.selected' : 'transparent',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          '&:hover': {
            borderColor: 'primary.main',
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
          <Checkbox
            size="small"
            checked={isChecked}
            onChange={() => toggleItem(viewId)}
            onClick={(e) => e.stopPropagation()}
            sx={{ p: 0.5 }}
          />
          <Typography variant="body2" fontWeight={isChecked ? 600 : 500} noWrap>
            {label}
          </Typography>
          {subtitleTag && (
            <Chip
              size="small"
              label={subtitleTag}
              sx={{ height: 20, fontSize: '0.68rem', fontWeight: 600 }}
            />
          )}
        </Box>

        <Box
          onClick={(e) => e.stopPropagation()}
          sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
        >
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ mr: 0.5, fontSize: '0.72rem' }}
          >
            {t.pdfCopies || 'Copies'}
          </Typography>
          <IconButton
            size="small"
            disabled={copies <= 0}
            onClick={() => changeCopies(viewId, -1)}
            aria-label={t.decreaseCopies}
            sx={{ width: 24, height: 24, border: '1px solid', borderColor: 'divider' }}
          >
            <Remove sx={{ fontSize: 14 }} />
          </IconButton>
          <Typography
            variant="body2"
            fontWeight={700}
            sx={{ minWidth: 22, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
          >
            {copies}
          </Typography>
          <IconButton
            size="small"
            onClick={() => changeCopies(viewId, 1)}
            aria-label={t.increaseCopies}
            sx={{ width: 24, height: 24, border: '1px solid', borderColor: 'divider' }}
          >
            <Add sx={{ fontSize: 14 }} />
          </IconButton>
        </Box>
      </Box>
    );
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      onEnter={handleConfirmExport}
      icon={<PictureAsPdf sx={{ fontSize: 20 }} />}
      title={t.pdfExportTitle || 'Export PDF'}
      subtitle={t.pdfExportSubtitle || 'Choose which score views and instrument parts to include'}
      maxWidth="sm"
      actions={
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: '100%',
          }}
        >
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none' }}>
            {t.cancel || 'Cancel'}
          </Button>
          <Button
            variant="contained"
            disabled={activeItems.length === 0}
            onClick={handleConfirmExport}
            startIcon={<PictureAsPdf />}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {`${t.downloadPDF || 'Download PDF'}${totalCopiesCount > 0 ? ` (${totalCopiesCount})` : ''}`}
          </Button>
        </Box>
      }
    >
      <Stack spacing={2}>
        {/* Quick Presets */}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Chip
            label={t.pdfPresetScoreAndParts || 'Full score + all parts'}
            onClick={() => applyPreset('scoreAndParts')}
            color={
              scoreView && (selectedCopies[scoreView.id] ?? 0) > 0 && allPartsSelected
                ? 'primary'
                : 'default'
            }
            variant={
              scoreView && (selectedCopies[scoreView.id] ?? 0) > 0 && allPartsSelected
                ? 'filled'
                : 'outlined'
            }
            sx={{ fontWeight: 600 }}
          />
          <Chip
            label={t.pdfPresetAllParts || 'All individual parts'}
            onClick={() => applyPreset('allParts')}
            color={
              scoreView && (selectedCopies[scoreView.id] ?? 0) === 0 && allPartsSelected
                ? 'primary'
                : 'default'
            }
            variant={
              scoreView && (selectedCopies[scoreView.id] ?? 0) === 0 && allPartsSelected
                ? 'filled'
                : 'outlined'
            }
            sx={{ fontWeight: 600 }}
          />
          <Chip
            label={t.pdfPresetCurrentView || 'Current view only'}
            onClick={() => applyPreset('current')}
            color={
              activeItems.length === 1 && activeItems[0].viewId === activeViewId
                ? 'primary'
                : 'default'
            }
            variant={
              activeItems.length === 1 && activeItems[0].viewId === activeViewId
                ? 'filled'
                : 'outlined'
            }
            sx={{ fontWeight: 600 }}
          />
        </Box>

        {/* Full Score */}
        {scoreView && (
          <Stack spacing={0.75}>{renderViewRow(scoreView.id, t.fullScore || 'Full Score')}</Stack>
        )}

        {/* Group Views */}
        {groupViews.length > 0 && (
          <Stack spacing={0.75}>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              {t.viewsTitle || 'Instrument groups'}
            </Typography>
            {groupViews.map((gv) => renderViewRow(gv.id, viewDisplayName(gv, t)))}
          </Stack>
        )}

        {/* Individual Instrument Parts */}
        {partViews.length > 0 && (
          <Stack spacing={0.75}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                {t.allParts || 'All parts'} ({partViews.length})
              </Typography>
              <Button
                size="small"
                onClick={toggleAllParts}
                sx={{ textTransform: 'none', py: 0, minHeight: 24, fontSize: '0.75rem' }}
              >
                {allPartsSelected ? t.none || 'None' : t.selectAll || 'Select All'}
              </Button>
            </Box>
            <Stack spacing={0.75} sx={{ maxHeight: 240, overflowY: 'auto', pr: 0.5 }}>
              {partViews.map((pv) => renderViewRow(pv.id, viewDisplayName(pv, t)))}
            </Stack>
          </Stack>
        )}

        {/* Part Engraving Options */}
        {hasSelectedPart && (
          <>
            <Divider />
            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                fontWeight={700}
                sx={{ display: 'block', mb: 0.5 }}
              >
                {t.pdfPartOptions || 'Part engraving options'}
              </Typography>
              <Stack spacing={0.25}>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={groupMultiMeasureRests}
                      onChange={(e) => setGroupMultiMeasureRests(e.target.checked)}
                    />
                  }
                  label={
                    <Typography variant="body2">
                      {t.groupMultiMeasureRests || 'Consolidate multi-measure rests'}
                    </Typography>
                  }
                />
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={optimizePageTurns}
                      onChange={(e) => setOptimizePageTurns(e.target.checked)}
                    />
                  }
                  label={
                    <Typography variant="body2">
                      {t.smartPageTurnsTooltip || 'Smart page turns & Volti Subito (V.S.)'}
                    </Typography>
                  }
                />
              </Stack>
            </Box>
          </>
        )}

        {/* Output Format (Combined Booklet vs Separate PDFs) */}
        {activeItems.length > 1 && (
          <>
            <Divider />
            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                fontWeight={700}
                sx={{ display: 'block', mb: 0.5 }}
              >
                {t.pdfOutputMode || 'Output format'}
              </Typography>
              <RadioGroup
                value={outputMode}
                onChange={(e) => setOutputMode(e.target.value as 'combined' | 'separate')}
              >
                <FormControlLabel
                  value="combined"
                  control={<Radio size="small" />}
                  label={
                    <Typography variant="body2">
                      {t.pdfOutputCombined || 'Single combined PDF booklet'}
                    </Typography>
                  }
                />
                <FormControlLabel
                  value="separate"
                  control={<Radio size="small" />}
                  label={
                    <Typography variant="body2">
                      {t.pdfOutputSeparate || 'Separate PDF file per part'}
                    </Typography>
                  }
                />
              </RadioGroup>
            </Box>
          </>
        )}
      </Stack>
    </BaseDialog>
  );
}
