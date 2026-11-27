import { ContentCopy, Download, Image as ImageIcon } from '@mui/icons-material';
import {
  Box,
  Button,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import { LayoutConfig } from '../../layouts/LayoutConfig';
import { ScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { useTranslation } from '../contexts/LanguageContext';
import { ImageExportOptions, ScoreToImage } from '../exporters/ScoreToImage';
import { BaseDialog } from './BaseDialog';

interface ImageExportDialogProps {
  open: boolean;
  onClose: () => void;
  score: Score;
  layout: ScoreLayout | null;
  layoutConfig: LayoutConfig;
}

export function ImageExportDialog({
  open,
  onClose,
  score,
  layout,
  layoutConfig,
}: ImageExportDialogProps): React.JSX.Element {
  const { t } = useTranslation();
  const totalPages = Math.max(1, layout?.pages.length ?? 1);
  const totalMeasures = Math.max(1, ...score.parts.map((p) => p.staves[0]?.measures.length ?? 0));

  const [format, setFormat] = useState<'png' | 'svg'>('png');
  const [scope, setScope] = useState<'page' | 'excerpt'>('page');
  const [pageNumber, setPageNumber] = useState(1);
  const [fromBar, setFromBar] = useState(1);
  const [toBar, setToBar] = useState(Math.min(4, totalMeasures));
  const [scale, setScale] = useState<1 | 2 | 3>(2);
  const [transparent, setTransparent] = useState(false);
  const [autoCrop, setAutoCrop] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const buildOptions = (): ImageExportOptions => {
    // When exporting an excerpt, locate the first page containing `fromBar - 1`.
    let pageIdx = Math.max(0, Math.min(totalPages - 1, pageNumber - 1));

    if (scope === 'excerpt' && layout) {
      const targetBar = fromBar - 1;
      const found = layout.pages.findIndex((p) =>
        p.systemLayouts.some(
          (sys) =>
            targetBar >= sys.measureStartIndex &&
            targetBar < sys.measureStartIndex + sys.measuresInSystem,
        ),
      );
      if (found >= 0) pageIdx = found;
    }

    return {
      format,
      pageIndex: pageIdx,
      ...(scope === 'excerpt'
        ? { fromMeasure: fromBar - 1, toMeasure: Math.max(fromBar - 1, toBar - 1) }
        : {}),
      scale,
      transparent,
      autoCrop,
    };
  };

  const handleDownload = async () => {
    if (!layout) return;
    setBusy(true);
    try {
      const blob = await ScoreToImage.export(score, layout, layoutConfig, buildOptions());
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const baseName = (score.title || 'score').replace(/[^a-z0-9-_]+/gi, '_').toLowerCase();
      const suffix = scope === 'excerpt' ? `_bars_${fromBar}-${toBar}` : `_p${pageNumber}`;
      a.href = url;
      a.download = `${baseName}${suffix}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPng = async () => {
    if (!layout || typeof navigator === 'undefined' || !navigator.clipboard?.write) return;
    setBusy(true);
    try {
      const blob = await ScoreToImage.export(score, layout, layoutConfig, {
        ...buildOptions(),
        format: 'png',
      });
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard write may be blocked in non-HTTPS contexts.
    } finally {
      setBusy(false);
    }
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<ImageIcon />}
      title={t.exportImageTitle || 'Export Image / Excerpt'}
      subtitle={
        t.exportImageSubtitle ||
        'Download high-resolution PNG or vector SVG for slides, worksheets & web'
      }
      maxWidth="xs"
      actions={
        <>
          <Button
            onClick={handleCopyPng}
            disabled={busy || !layout}
            startIcon={<ContentCopy sx={{ fontSize: 15 }} />}
            size="small"
            sx={{ textTransform: 'none', fontWeight: 600, mr: 'auto' }}
          >
            {copied ? t.copied || 'Copied!' : t.copyPng || 'Copy PNG'}
          </Button>
          <Button onClick={onClose} size="small" sx={{ textTransform: 'none' }}>
            {t.cancel || 'Cancel'}
          </Button>
          <Button
            onClick={handleDownload}
            disabled={busy || !layout}
            variant="contained"
            startIcon={<Download sx={{ fontSize: 16 }} />}
            size="small"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 2.5 }}
          >
            {`Download ${format.toUpperCase()}`}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ pt: 0.5 }}>
        {/* Format */}
        <Box>
          <Typography
            variant="caption"
            fontWeight={700}
            color="text.secondary"
            display="block"
            mb={0.5}
          >
            {t.format || 'FORMAT'}
          </Typography>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={format}
            onChange={(_, v) => v && setFormat(v as 'png' | 'svg')}
          >
            <ToggleButton value="png" sx={{ textTransform: 'none', fontWeight: 700 }}>
              PNG (Raster)
            </ToggleButton>
            <ToggleButton value="svg" sx={{ textTransform: 'none', fontWeight: 700 }}>
              SVG (Vector)
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>

        {/* Scope: Full Page vs Measure Excerpt */}
        <Box>
          <Typography
            variant="caption"
            fontWeight={700}
            color="text.secondary"
            display="block"
            mb={0.5}
          >
            {t.exportScope || 'RANGE'}
          </Typography>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={scope}
            onChange={(_, v) => v && setScope(v as 'page' | 'excerpt')}
          >
            <ToggleButton value="page" sx={{ textTransform: 'none', fontWeight: 600 }}>
              {t.fullPage || 'Full page'}
            </ToggleButton>
            <ToggleButton value="excerpt" sx={{ textTransform: 'none', fontWeight: 600 }}>
              {t.measureExcerpt || 'Measure excerpt'}
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>

        {scope === 'page' ? (
          <TextField
            size="small"
            type="number"
            label={`${t.fullPage || 'Page'} (1–${totalPages})`}
            value={pageNumber}
            onChange={(e) =>
              setPageNumber(Math.max(1, Math.min(totalPages, Number(e.target.value) || 1)))
            }
            inputProps={{ min: 1, max: totalPages }}
          />
        ) : (
          <Stack direction="row" spacing={1.25} alignItems="center">
            <TextField
              size="small"
              type="number"
              label={t.loopFrom || 'Bar A'}
              value={fromBar}
              onChange={(e) => {
                const v = Math.max(1, Math.min(totalMeasures, Number(e.target.value) || 1));
                setFromBar(v);
                if (v > toBar) setToBar(v);
              }}
              inputProps={{ min: 1, max: totalMeasures }}
              fullWidth
            />
            <Typography color="text.secondary">–</Typography>
            <TextField
              size="small"
              type="number"
              label={t.loopTo || 'Bar B'}
              value={toBar}
              onChange={(e) =>
                setToBar(
                  Math.max(fromBar, Math.min(totalMeasures, Number(e.target.value) || fromBar)),
                )
              }
              inputProps={{ min: fromBar, max: totalMeasures }}
              fullWidth
            />
          </Stack>
        )}

        {format === 'png' && (
          <Box>
            <Typography
              variant="caption"
              fontWeight={700}
              color="text.secondary"
              display="block"
              mb={0.5}
            >
              {t.resolution || 'RESOLUTION'}
            </Typography>
            <ToggleButtonGroup
              exclusive
              fullWidth
              size="small"
              value={scale}
              onChange={(_, v) => v && setScale(v as 1 | 2 | 3)}
            >
              <ToggleButton value={1}>1× (96 dpi)</ToggleButton>
              <ToggleButton value={2}>2× (192 dpi)</ToggleButton>
              <ToggleButton value={3}>3× (288 dpi)</ToggleButton>
            </ToggleButtonGroup>
          </Box>
        )}

        <Stack spacing={0.25}>
          <FormControlLabel
            control={
              <Switch size="small" checked={transparent} onChange={(_, c) => setTransparent(c)} />
            }
            label={
              <Typography variant="body2">
                {t.transparentBackground || 'Transparent background'}
              </Typography>
            }
          />
          {format === 'png' && (
            <FormControlLabel
              control={
                <Switch size="small" checked={autoCrop} onChange={(_, c) => setAutoCrop(c)} />
              }
              label={
                <Typography variant="body2">
                  {t.autoCropWhitespace || 'Auto-crop whitespace'}
                </Typography>
              }
            />
          )}
        </Stack>
      </Stack>
    </BaseDialog>
  );
}
