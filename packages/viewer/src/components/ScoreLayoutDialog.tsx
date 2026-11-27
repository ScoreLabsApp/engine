import {
  FormatAlignCenter,
  FormatAlignJustify,
  Landscape,
  MusicNote,
  Portrait,
  RestartAlt,
  SpaceBar,
  TextFields,
  Tune,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  FormLabel,
  MenuItem,
  Select,
  Slider,
  Stack,
  Switch,
  SxProps,
  TextField,
  Theme,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  alpha,
} from '@mui/material';
import { useEffect, useRef, useState } from 'react';

import { DEFAULT_LAYOUT_CONFIG, LayoutConfig, PAPER_DIMENSIONS, PaperSize } from '../../layouts';
import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

/**
 * What the dialog is editing: the score's own layout, or the view currently on screen.
 *
 * An orchestral score and a single extracted part want different note sizes, so the
 * dialog has to say which of the two a change lands on before the user moves a slider.
 */
export interface LayoutEditScope {
  viewId: string;
  viewName: string;
  scope: 'score' | 'view';
  onScopeChange: (scope: 'score' | 'view') => void;
  /** Whether this view's note size is fitted to the page or set by hand. */
  noteSizeMode: 'auto' | 'manual';
  onNoteSizeModeChange: (mode: 'auto' | 'manual') => void;
  /** Forgets this view's overrides, returning it to the score's own settings. */
  onResetView: () => void;
  hasOverrides: boolean;
}

interface ScoreLayoutDialogProps {
  open: boolean;
  onClose: () => void;
  config: LayoutConfig;
  onSave: (newConfig: LayoutConfig) => void;
  /**
   * Called on every edit so the score behind the dialog redraws immediately — a note size
   * you cannot see until you press Apply is a note size you cannot choose.
   */
  onPreview?: (config: LayoutConfig) => void;
  initialTab?: number;
  editScope?: LayoutEditScope;
}

// ─── Reusable subcomponents ──────────────────────────────────────────────────

interface SectionCardProps {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  sx?: SxProps<Theme>;
}

function SectionCard({ title, icon, children, sx }: SectionCardProps) {
  return (
    <Box
      sx={{
        borderRadius: '12px',
        border: '1px solid',
        borderColor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
        bgcolor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.015)',
        overflow: 'hidden',
        ...sx,
      }}
    >
      <Box
        sx={{
          px: 2,
          py: 1.25,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          borderBottom: '1px solid',
          borderColor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
          bgcolor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.025)',
        }}
      >
        {icon && (
          <Box sx={{ color: 'primary.main', display: 'flex', alignItems: 'center' }}>{icon}</Box>
        )}
        <Typography
          variant="caption"
          sx={{
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: 'text.secondary',
          }}
        >
          {title}
        </Typography>
      </Box>
      <Box sx={{ p: 2 }}>{children}</Box>
    </Box>
  );
}

interface SliderRowProps {
  label: string;
  value: number;
  displayValue?: string;
  min: number;
  max: number;
  step?: number;
  marks?: Array<{ value: number; label: string }>;
  onChange: (value: number) => void;
  formatValue?: (v: number) => string;
  disabled?: boolean;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  marks,
  onChange,
  formatValue,
  disabled = false,
}: SliderRowProps) {
  const display = formatValue ? formatValue(value) : `${Math.round(value)}`;
  return (
    <Box sx={{ opacity: disabled ? 0.5 : 1 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
        <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 500 }}>
          {label}
        </Typography>
        <Chip
          label={display}
          size="small"
          sx={{
            height: 22,
            fontSize: '0.72rem',
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            bgcolor: (theme) =>
              theme.palette.mode === 'dark'
                ? alpha(theme.palette.primary.main, 0.18)
                : alpha(theme.palette.primary.main, 0.1),
            color: 'primary.main',
            borderRadius: '6px',
            '& .MuiChip-label': { px: 1 },
          }}
        />
      </Box>
      <Slider
        value={value}
        disabled={disabled}
        onChange={(_, v) => onChange(v as number)}
        min={min}
        max={max}
        step={step}
        marks={marks}
        valueLabelDisplay="auto"
        valueLabelFormat={formatValue}
        size="small"
        sx={{
          mt: 0.25,
          '& .MuiSlider-thumb': {
            width: 16,
            height: 16,
            boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
            '&:hover': { boxShadow: '0 0 0 8px rgba(var(--primary-rgb),0.12)' },
          },
          '& .MuiSlider-track': { borderRadius: 4 },
          '& .MuiSlider-markLabel': { fontSize: '0.65rem' },
        }}
      />
    </Box>
  );
}

interface PillGroupProps<T extends string> {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}

function PillGroup<T extends string>({ options, value, onChange }: PillGroupProps<T>) {
  return (
    <ToggleButtonGroup
      exclusive
      value={value}
      onChange={(_, v: T | null) => v && onChange(v)}
      size="small"
      sx={{
        bgcolor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
        borderRadius: '10px',
        p: 0.4,
        gap: 0.4,
        '& .MuiToggleButtonGroup-grouped': {
          border: 'none !important',
          borderRadius: '8px !important',
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.8rem',
          px: 1.5,
          py: 0.5,
          lineHeight: 1.4,
          transition: 'all 0.15s ease',
          color: 'text.secondary',
          '&.Mui-selected': {
            bgcolor: 'background.paper',
            color: 'primary.main',
            boxShadow: '0 1px 4px rgba(0,0,0,0.12)',
          },
        },
      }}
    >
      {options.map((opt) => (
        <ToggleButton key={opt.value} value={opt.value}>
          {opt.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

/** A live SVG preview of the page showing orientation, margins, and content area */
function PagePreview({
  width,
  height,
  marginTop,
  marginBottom,
  marginLeft,
  marginRight,
  orientation,
}: {
  width: number;
  height: number;
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  orientation: 'portrait' | 'landscape';
}) {
  const svgW = 120;
  const svgH = 160;
  const isLandscape = orientation === 'landscape';
  const aspect = width / height;
  const boxW = isLandscape ? Math.min(svgW, svgH * aspect) : Math.min(svgH * aspect, svgW * 0.75);
  const boxH = isLandscape ? boxW / aspect : boxW / aspect;

  const scaleX = boxW / width;
  const scaleY = boxH / height;
  const mTop = marginTop * scaleY;
  const mBottom = marginBottom * scaleY;
  const mLeft = marginLeft * scaleX;
  const mRight = marginRight * scaleX;

  const ox = (svgW - boxW) / 2;
  const oy = (svgH - boxH) / 2;

  const contentW = Math.max(0, boxW - mLeft - mRight);
  const contentH = Math.max(0, boxH - mTop - mBottom);

  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: 1 }}>
      <svg width={svgW} height={svgH} style={{ overflow: 'visible' }}>
        {/* Drop shadow */}
        <rect x={ox + 2} y={oy + 3} width={boxW} height={boxH} rx={3} fill="rgba(0,0,0,0.15)" />
        {/* Page */}
        <rect x={ox} y={oy} width={boxW} height={boxH} rx={2} fill="white" />
        {/* Content area */}
        {contentW > 0 && contentH > 0 && (
          <rect
            x={ox + mLeft}
            y={oy + mTop}
            width={contentW}
            height={contentH}
            rx={1}
            fill="rgba(46,147,74,0.12)"
            stroke="rgba(46,147,74,0.4)"
            strokeWidth={0.75}
            strokeDasharray="3 2"
          />
        )}
        {/* Staff lines */}
        {contentW > 0 &&
          [0.25, 0.42, 0.59, 0.76].map((frac, i) => (
            <line
              key={i}
              x1={ox + mLeft + 4}
              y1={oy + mTop + contentH * frac}
              x2={ox + mLeft + contentW - 4}
              y2={oy + mTop + contentH * frac}
              stroke="rgba(46,147,74,0.5)"
              strokeWidth={0.75}
            />
          ))}
        {/* Page border */}
        <rect
          x={ox}
          y={oy}
          width={boxW}
          height={boxH}
          rx={2}
          fill="none"
          stroke="rgba(0,0,0,0.2)"
          strokeWidth={0.75}
        />
      </svg>
    </Box>
  );
}

// ─── Font family options and subcomponent ──────────────────────────────────────

const STANDARD_FONT_FAMILIES = [
  { label: 'Georgia (Serif)', value: 'Georgia, serif' },
  { label: 'Times New Roman (Serif)', value: '"Times New Roman", Times, serif' },
  { label: 'Garamond (Serif)', value: 'Garamond, serif' },
  { label: 'Palatino (Serif)', value: '"Palatino Linotype", Palatino, serif' },
  { label: 'Arial (Sans-Serif)', value: 'Arial, sans-serif' },
  { label: 'Helvetica (Sans-Serif)', value: 'Helvetica, sans-serif' },
  { label: 'Trebuchet MS (Sans-Serif)', value: '"Trebuchet MS", sans-serif' },
  { label: 'Verdana (Sans-Serif)', value: 'Verdana, sans-serif' },
  { label: 'Courier New (Monospace)', value: '"Courier New", monospace' },
  { label: 'Patrick Hand (Handwritten)', value: '"Patrick Hand", cursive' },
  { label: 'Caveat (Cursive)', value: '"Caveat", cursive' },
  { label: 'Generic Serif', value: 'serif' },
  { label: 'Generic Sans-Serif', value: 'sans-serif' },
];

interface FontFamilyRowProps {
  label: string;
  fontFamily: string;
  onChange: (fontFamily: string) => void;
  sampleText: string;
}

function FontFamilyRow({ label, fontFamily, onChange, sampleText }: FontFamilyRowProps) {
  const { t } = useTranslation();
  const isPreset = STANDARD_FONT_FAMILIES.some((f) => f.value === fontFamily);
  const selectValue = isPreset ? fontFamily : 'custom';
  const [customInput, setCustomInput] = useState(isPreset ? '' : fontFamily);

  useEffect(() => {
    if (!isPreset) {
      setCustomInput(fontFamily);
    }
  }, [fontFamily, isPreset]);

  return (
    <Box
      sx={{
        p: 1.5,
        borderRadius: '10px',
        bgcolor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
        border: '1px solid',
        borderColor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
      }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.82rem' }}>
          {label}
        </Typography>
        <Typography
          variant="caption"
          sx={{
            fontFamily: fontFamily || 'inherit',
            fontSize: '0.88rem',
            px: 1.25,
            py: 0.25,
            borderRadius: '6px',
            bgcolor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
            color: 'text.primary',
            maxWidth: 180,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {sampleText}
        </Typography>
      </Box>

      <Stack spacing={1}>
        <Select
          fullWidth
          size="small"
          value={selectValue}
          onChange={(e) => {
            const val = e.target.value;

            if (val === 'custom') {
              onChange(customInput || 'serif');
            } else {
              onChange(val);
            }
          }}
          sx={{ borderRadius: '8px', fontSize: '0.82rem' }}
        >
          {STANDARD_FONT_FAMILIES.map((font) => (
            <MenuItem key={font.value} value={font.value} sx={{ fontFamily: font.value }}>
              {font.label}
            </MenuItem>
          ))}
          {/* Typeface names stay as-is; only this entry is UI prose. */}
          <MenuItem value="custom">{`${t.paperSizeCustom}...`}</MenuItem>
        </Select>

        {selectValue === 'custom' && (
          <TextField
            fullWidth
            size="small"
            placeholder={t.customFontPlaceholder}
            value={fontFamily}
            onChange={(e) => {
              setCustomInput(e.target.value);
              onChange(e.target.value);
            }}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '0.82rem' } }}
          />
        )}
      </Stack>
    </Box>
  );
}

// ─── Pill tab navigation ──────────────────────────────────────────────────────

type TabLabelKey = 'generalTab' | 'fonts' | 'size' | 'pageSetup';

const TABS: { labelKey: TabLabelKey; icon: React.ReactNode }[] = [
  { labelKey: 'generalTab', icon: <Tune sx={{ fontSize: 15 }} /> },
  { labelKey: 'fonts', icon: <TextFields sx={{ fontSize: 15 }} /> },
  { labelKey: 'size', icon: <SpaceBar sx={{ fontSize: 15 }} /> },
  { labelKey: 'pageSetup', icon: <FormatAlignCenter sx={{ fontSize: 15 }} /> },
];

// ─── Main component ───────────────────────────────────────────────────────────

export function ScoreLayoutDialog({
  open,
  onClose,
  config,
  onSave,
  onPreview,
  initialTab = 0,
  editScope,
}: ScoreLayoutDialogProps) {
  const { t } = useTranslation();
  const [localConfig, setLocalConfig] = useState<LayoutConfig>(config);
  const [activeTab, setActiveTab] = useState<number>(initialTab);
  /** What the score looked like when the dialog opened, so Cancel can put it back. */
  const openingConfig = useRef<LayoutConfig>(config);
  const previewRef = useRef(onPreview);
  previewRef.current = onPreview;

  useEffect(() => {
    if (!open) return;
    setLocalConfig(config);
    openingConfig.current = config;
    setActiveTab(initialTab);
    // Deliberately not keyed on `config`: the live preview rewrites it on every edit, and
    // re-syncing from it here would immediately undo what the user just changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab]);

  // Live preview — the score behind the dialog follows every edit.
  useEffect(() => {
    if (!open) return;
    previewRef.current?.(localConfig);
  }, [localConfig, open]);

  const handleCancel = () => {
    previewRef.current?.(openingConfig.current);
    onClose();
  };

  const handleChange = <K extends keyof LayoutConfig>(key: K, value: LayoutConfig[K]) => {
    setLocalConfig((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handlePaperSizeChange = (size: PaperSize | 'Custom'): void => {
    if (size === 'Custom') {
      setLocalConfig((prev) => ({ ...prev, paperSize: size }));
      return;
    }

    const dims = PAPER_DIMENSIONS[size];
    const isLandscape = localConfig.orientation === 'landscape';
    setLocalConfig((prev) => ({
      ...prev,
      paperSize: size,
      pageWidth: isLandscape ? dims.height : dims.width,
      pageHeight: isLandscape ? dims.width : dims.height,
    }));
  };

  const handleOrientationChange = (orientation: 'portrait' | 'landscape'): void => {
    if (orientation === localConfig.orientation) return;
    setLocalConfig((prev) => ({
      ...prev,
      orientation,
      pageWidth: prev.pageHeight,
      pageHeight: prev.pageWidth,
    }));
  };

  const handleSave = () => {
    onSave(localConfig);
    onClose();
  };

  const handleReset = () => {
    setLocalConfig(DEFAULT_LAYOUT_CONFIG);
  };

  const sls = localConfig.staffLineSpacing;

  return (
    <BaseDialog
      open={open}
      onClose={handleCancel}
      icon={<Tune sx={{ fontSize: 20 }} />}
      title={t.scoreLayoutTitle}
      subtitle={t.scoreLayoutSubtitle}
      maxWidth="sm"
      actions={
        <>
          <Button
            onClick={handleReset}
            startIcon={<RestartAlt sx={{ fontSize: 16 }} />}
            size="small"
            sx={{
              textTransform: 'none',
              fontWeight: 600,
              color: 'text.secondary',
              mr: 'auto',
              '&:hover': { color: 'warning.main' },
            }}
          >
            {t.reset}
          </Button>
          <Button
            onClick={handleCancel}
            color="inherit"
            size="small"
            sx={{ textTransform: 'none', fontWeight: 600, color: 'text.secondary' }}
          >
            {t.cancel}
          </Button>
          <Button
            onClick={handleSave}
            variant="contained"
            size="small"
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              borderRadius: '10px',
              px: 3,
              boxShadow: 'none',
              '&:hover': { boxShadow: '0 4px 12px rgba(0,0,0,0.2)' },
            }}
          >
            {t.apply}
          </Button>
        </>
      }
    >
      <Box sx={{ width: '100%' }}>
        {/* ── What these settings apply to ── */}
        {editScope && editScope.viewId !== 'score' && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              flexWrap: 'wrap',
              mb: 2,
              px: 1.5,
              py: 1,
              borderRadius: '10px',
              border: '1px solid',
              borderColor: (theme) =>
                theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.09)',
            }}
          >
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              {t.appliesTo || 'Applies to'}
            </Typography>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={editScope.scope}
              onChange={(_, value) => value && editScope.onScopeChange(value)}
              sx={{ '& .MuiToggleButton-root': { textTransform: 'none', py: 0.25, px: 1.25 } }}
            >
              <ToggleButton value="score">{t.wholeScore || 'Whole score'}</ToggleButton>
              <ToggleButton value="view">{editScope.viewName}</ToggleButton>
            </ToggleButtonGroup>
            {editScope.scope === 'view' && editScope.hasOverrides && (
              <Button
                size="small"
                onClick={editScope.onResetView}
                sx={{
                  textTransform: 'none',
                  fontWeight: 600,
                  ml: 'auto',
                  color: 'text.secondary',
                }}
              >
                {t.resetToScoreDefault || 'Reset to score default'}
              </Button>
            )}
          </Box>
        )}

        {/* ── Pill Tab Bar ── */}
        <Box
          sx={{
            display: 'flex',
            gap: 0.5,
            mb: 3,
            bgcolor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
            borderRadius: '12px',
            p: 0.5,
          }}
        >
          {TABS.map((tab, idx) => (
            <Box
              key={tab.labelKey}
              onClick={() => setActiveTab(idx)}
              sx={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.75,
                py: 0.75,
                borderRadius: '9px',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
                bgcolor: activeTab === idx ? 'background.paper' : 'transparent',
                boxShadow: activeTab === idx ? '0 1px 6px rgba(0,0,0,0.12)' : 'none',
                color: activeTab === idx ? 'primary.main' : 'text.secondary',
                '&:hover': {
                  bgcolor:
                    activeTab === idx
                      ? 'background.paper'
                      : (theme) =>
                          theme.palette.mode === 'dark'
                            ? 'rgba(255,255,255,0.06)'
                            : 'rgba(0,0,0,0.04)',
                },
              }}
            >
              {tab.icon}
              <Typography
                variant="caption"
                sx={{ fontWeight: activeTab === idx ? 700 : 500, letterSpacing: '0.01em' }}
              >
                {t[tab.labelKey]}
              </Typography>
            </Box>
          ))}
        </Box>

        {/* ────────────────── TAB 1: GENERAL ────────────────── */}
        {activeTab === 0 && (
          <Stack spacing={2.5}>
            {/* Fonts */}
            <SectionCard title={t.fonts} icon={<MusicNote sx={{ fontSize: 15 }} />}>
              <Stack spacing={1.5}>
                <Box>
                  <FormLabel sx={{ fontSize: '0.78rem', fontWeight: 600, mb: 1, display: 'block' }}>
                    {t.musicFontStyle}
                  </FormLabel>
                  <PillGroup
                    options={[
                      { value: 'Standard', label: `Bravura (${t.standard})` },
                      { value: 'Leland', label: 'Leland' },
                      { value: 'Jazz', label: `Petaluma (${t.jazz})` },
                    ]}
                    value={localConfig.musicFont}
                    onChange={(v) => handleChange('musicFont', v as LayoutConfig['musicFont'])}
                  />
                </Box>
              </Stack>
            </SectionCard>

            {/* Labels */}
            <SectionCard title={t.labels} icon={<FormatAlignJustify sx={{ fontSize: 15 }} />}>
              <Stack spacing={2}>
                <Box>
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 600, color: 'text.secondary', display: 'block', mb: 0.75 }}
                  >
                    {t.noteNamePlacement}
                  </Typography>
                  <Select
                    fullWidth
                    size="small"
                    value={localConfig.noteNamePlacement ?? 'none'}
                    onChange={(e) =>
                      handleChange(
                        'noteNamePlacement',
                        e.target.value as LayoutConfig['noteNamePlacement'],
                      )
                    }
                    sx={{ borderRadius: '10px', fontSize: '0.85rem' }}
                  >
                    <MenuItem value="none">{t.noteNamesOff}</MenuItem>
                    <MenuItem value="notehead">{t.noteNamesInNotehead}</MenuItem>
                    <MenuItem value="above">{t.noteNamesAbove}</MenuItem>
                    <MenuItem value="below">{t.noteNamesBelow}</MenuItem>
                  </Select>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: 'block', mt: 0.5 }}
                  >
                    {t.noteNamePlacementHint}
                  </Typography>
                </Box>

                <Box>
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 600, color: 'text.secondary', display: 'block', mb: 0.75 }}
                  >
                    {t.shapeNotesLabel}
                  </Typography>
                  <Select
                    fullWidth
                    size="small"
                    value={localConfig.shapeNotes ?? 'none'}
                    onChange={(e) =>
                      handleChange('shapeNotes', e.target.value as LayoutConfig['shapeNotes'])
                    }
                    sx={{ borderRadius: '10px', fontSize: '0.85rem' }}
                  >
                    <MenuItem value="none">{t.shapeNotesNone}</MenuItem>
                    <MenuItem value="aikin-7">{t.shapeNotesAikin7}</MenuItem>
                    <MenuItem value="sacred-harp-4">{t.shapeNotesSacredHarp4}</MenuItem>
                  </Select>
                </Box>

                <Box>
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 600, color: 'text.secondary', display: 'block', mb: 0.75 }}
                  >
                    {t.instrumentNameDisplay}
                  </Typography>
                  <Select
                    fullWidth
                    size="small"
                    value={localConfig.partNameDisplay}
                    onChange={(e) =>
                      handleChange(
                        'partNameDisplay',
                        e.target.value as LayoutConfig['partNameDisplay'],
                      )
                    }
                    sx={{ borderRadius: '10px', fontSize: '0.85rem' }}
                  >
                    <MenuItem value="auto">{t.partNamesAuto}</MenuItem>
                    <MenuItem value="everywhere">{t.everywhere}</MenuItem>
                    <MenuItem value="firstSystem">{t.onlyFirstSystem}</MenuItem>
                    <MenuItem value="never">{t.never}</MenuItem>
                  </Select>
                  <FormControlLabel
                    sx={{ mt: 0.75, ml: 0 }}
                    control={
                      <Switch
                        size="small"
                        disabled={localConfig.partNameDisplay === 'never'}
                        checked={Boolean(localConfig.hideStripStickyPartNames)}
                        onChange={(e) => handleChange('hideStripStickyPartNames', e.target.checked)}
                      />
                    }
                    label={
                      <Typography
                        variant="caption"
                        sx={{ fontWeight: 500, color: 'text.secondary' }}
                      >
                        {t.hideStripStickyPartNames}
                      </Typography>
                    }
                  />
                </Box>

                <Box>
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 600, color: 'text.secondary', display: 'block', mb: 0.75 }}
                  >
                    {t.courtesyAccidentalsLabel}
                  </Typography>
                  <Select
                    fullWidth
                    size="small"
                    value={localConfig.courtesyAccidentals ?? 'none'}
                    onChange={(e) =>
                      handleChange(
                        'courtesyAccidentals',
                        e.target.value as LayoutConfig['courtesyAccidentals'],
                      )
                    }
                    sx={{ borderRadius: '10px', fontSize: '0.85rem' }}
                  >
                    <MenuItem value="none">{t.courtesyAccidentalsNone}</MenuItem>
                    <MenuItem value="nextBar">{t.courtesyAccidentalsNextBar}</MenuItem>
                    <MenuItem value="nextBarAndOctaves">
                      {t.courtesyAccidentalsNextBarAndOctaves}
                    </MenuItem>
                  </Select>
                </Box>

                <Stack spacing={0.5}>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={localConfig.groupMultiMeasureRests}
                        onChange={(e) => handleChange('groupMultiMeasureRests', e.target.checked)}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {t.groupMultiMeasureRests}
                      </Typography>
                    }
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={localConfig.connectBarlines || false}
                        onChange={(e) => handleChange('connectBarlines', e.target.checked)}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {t.connectBarlines}
                      </Typography>
                    }
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={localConfig.hideEmptyStaves ?? false}
                        // Unset means automatic — on for a full score (FIV-E1).
                        indeterminate={localConfig.hideEmptyStaves === undefined}
                        onChange={(e) => handleChange('hideEmptyStaves', e.target.checked)}
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 500 }}>
                          {t.hideEmptyStaves}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {t.hideEmptyStavesHelp}
                        </Typography>
                      </Box>
                    }
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={localConfig.justifyLastSystem || false}
                        onChange={(e) => handleChange('justifyLastSystem', e.target.checked)}
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 500 }}>
                          {t.justifyLastSystem}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {t.justifyLastSystemHelp}
                        </Typography>
                      </Box>
                    }
                  />
                </Stack>
              </Stack>
            </SectionCard>

            {/* Measure Numbers */}
            <SectionCard
              title={t.showMeasureNumbers}
              icon={<FormatAlignJustify sx={{ fontSize: 15 }} />}
            >
              <Stack spacing={1.5}>
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={localConfig.showMeasureNumbers}
                      onChange={(e) => handleChange('showMeasureNumbers', e.target.checked)}
                    />
                  }
                  label={
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                      {t.showMeasureNumbers}
                    </Typography>
                  }
                />

                <Box
                  sx={{
                    opacity: localConfig.showMeasureNumbers ? 1 : 0.4,
                    pointerEvents: localConfig.showMeasureNumbers ? 'auto' : 'none',
                    transition: 'opacity 0.2s',
                  }}
                >
                  <FormLabel sx={{ fontSize: '0.78rem', fontWeight: 600, mb: 1, display: 'block' }}>
                    {t.displayMode}
                  </FormLabel>
                  <PillGroup
                    options={[
                      { value: 'system', label: t.measureNumberPerSystem },
                      { value: 'measure', label: t.measureNumberEveryBar },
                      { value: 'interval', label: t.measureNumberEveryN },
                    ]}
                    value={localConfig.measureNumberMode}
                    onChange={(v) =>
                      handleChange('measureNumberMode', v as LayoutConfig['measureNumberMode'])
                    }
                  />

                  {localConfig.measureNumberMode === 'interval' && (
                    <Box sx={{ mt: 2 }}>
                      <SliderRow
                        label={`${t.everyNMeasures} (N)`}
                        value={localConfig.measureNumberInterval}
                        min={1}
                        max={20}
                        step={1}
                        onChange={(v) => handleChange('measureNumberInterval', v)}
                        formatValue={(v) => `${v}`}
                      />
                    </Box>
                  )}
                </Box>
              </Stack>
            </SectionCard>
          </Stack>
        )}

        {/* ────────────────── TAB 2: FONTS & TYPOGRAPHY ────────────────── */}
        {activeTab === 1 && (
          <Stack spacing={2.5}>
            <SectionCard
              title={t.elementFontFamilies || 'Element Font Families'}
              icon={<TextFields sx={{ fontSize: 15 }} />}
            >
              <Stack spacing={2}>
                <FontFamilyRow
                  label={t.titleFont || 'Title Font'}
                  fontFamily={localConfig.titleStyle?.fontFamily || 'Georgia, serif'}
                  onChange={(fontFamily) =>
                    setLocalConfig((prev) => ({
                      ...prev,
                      titleStyle: {
                        ...prev.titleStyle,
                        fontFamily,
                      },
                    }))
                  }
                  sampleText="Symphony No. 5"
                />

                <FontFamilyRow
                  label={t.subtitleFont || 'Subtitle Font'}
                  fontFamily={localConfig.subtitleStyle?.fontFamily || 'Georgia, serif'}
                  onChange={(fontFamily) =>
                    setLocalConfig((prev) => ({
                      ...prev,
                      subtitleStyle: {
                        ...prev.subtitleStyle,
                        fontFamily,
                      },
                    }))
                  }
                  sampleText="Opus 67 in C minor"
                />

                <FontFamilyRow
                  label={t.composerFont || 'Composer Font'}
                  fontFamily={localConfig.composerStyle?.fontFamily || 'Georgia, serif'}
                  onChange={(fontFamily) =>
                    setLocalConfig((prev) => ({
                      ...prev,
                      composerStyle: {
                        ...prev.composerStyle,
                        fontFamily,
                      },
                    }))
                  }
                  sampleText="L. v. Beethoven"
                />

                <FontFamilyRow
                  label={t.arrangerFont || 'Arranger Font'}
                  fontFamily={
                    localConfig.arrangerStyle?.fontFamily ||
                    localConfig.composerStyle?.fontFamily ||
                    'Georgia, serif'
                  }
                  onChange={(fontFamily) =>
                    setLocalConfig((prev) => ({
                      ...prev,
                      arrangerStyle: {
                        fontSize: prev.arrangerStyle?.fontSize ?? 14,
                        fontWeight: prev.arrangerStyle?.fontWeight ?? 'normal',
                        fontStyle: prev.arrangerStyle?.fontStyle ?? 'italic',
                        ...prev.arrangerStyle,
                        fontFamily,
                      },
                    }))
                  }
                  sampleText="Arr. Franz Liszt"
                />

                <FontFamilyRow
                  label={t.dedicationFont || 'Dedication Font'}
                  fontFamily={
                    localConfig.dedicationStyle?.fontFamily ||
                    localConfig.subtitleStyle?.fontFamily ||
                    'Georgia, serif'
                  }
                  onChange={(fontFamily) =>
                    setLocalConfig((prev) => ({
                      ...prev,
                      dedicationStyle: {
                        fontSize: prev.dedicationStyle?.fontSize ?? 14,
                        fontWeight: prev.dedicationStyle?.fontWeight ?? 'normal',
                        fontStyle: prev.dedicationStyle?.fontStyle ?? 'italic',
                        ...prev.dedicationStyle,
                        fontFamily,
                      },
                    }))
                  }
                  sampleText="Dedicated to Count Razumovsky"
                />

                <FontFamilyRow
                  label={t.lyricsFont || 'Lyrics Font'}
                  fontFamily={localConfig.lyricsStyle?.fontFamily || 'serif'}
                  onChange={(fontFamily) =>
                    setLocalConfig((prev) => ({
                      ...prev,
                      lyricsStyle: {
                        ...prev.lyricsStyle,
                        fontFamily,
                      },
                    }))
                  }
                  sampleText="Freude, schöner Götterfunken"
                />
              </Stack>
            </SectionCard>
          </Stack>
        )}

        {/* ────────────────── TAB 3: SIZE ────────────────── */}
        {activeTab === 2 && (
          <Stack spacing={2.5}>
            <SectionCard title={t.elementSizes} icon={<MusicNote sx={{ fontSize: 15 }} />}>
              <Stack spacing={2.5}>
                {editScope && editScope.scope === 'view' && (
                  <Box>
                    <Stack direction="row" alignItems="center" spacing={1.5}>
                      <FormLabel sx={{ fontSize: '0.78rem', fontWeight: 600 }}>
                        {t.noteSizeTitle || 'Note size'}
                      </FormLabel>
                      <ToggleButtonGroup
                        exclusive
                        size="small"
                        value={editScope.noteSizeMode}
                        onChange={(_, value) => value && editScope.onNoteSizeModeChange(value)}
                        sx={{
                          '& .MuiToggleButton-root': {
                            textTransform: 'none',
                            py: 0.25,
                            px: 1.25,
                          },
                        }}
                      >
                        <ToggleButton value="auto">{t.autoFitSize || 'Fit to page'}</ToggleButton>
                        <ToggleButton value="manual">{t.manualSize || 'Manual'}</ToggleButton>
                      </ToggleButtonGroup>
                    </Stack>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'block', mt: 0.75 }}
                    >
                      {editScope.noteSizeMode === 'auto'
                        ? t.autoFitSizeDesc || 'Pick the largest size that still fits the page'
                        : t.viewSizeHint ||
                          'Note size changes the engraving and the printed page. Zoom only changes the screen.'}
                    </Typography>
                  </Box>
                )}
                <SliderRow
                  disabled={editScope?.scope === 'view' && editScope.noteSizeMode === 'auto'}
                  label={t.staffLineSpacingLabel}
                  value={localConfig.staffLineSpacing}
                  min={2}
                  max={24}
                  step={0.5}
                  marks={[
                    { value: 2, label: '2' },
                    { value: 8, label: 'S' },
                    { value: 12, label: 'M' },
                    { value: 18, label: 'L' },
                    { value: 24, label: 'XL' },
                  ]}
                  onChange={(v) => handleChange('staffLineSpacing', v)}
                  formatValue={(v) => `${v}px`}
                />
                <SliderRow
                  label={t.tempoMarkingSize}
                  value={localConfig.tempoStyle.fontSize}
                  min={8}
                  max={48}
                  step={1}
                  marks={[
                    { value: 8, label: '8' },
                    { value: 16, label: '16' },
                    { value: 32, label: '32' },
                    { value: 48, label: '48' },
                  ]}
                  onChange={(v) =>
                    setLocalConfig((prev) => ({
                      ...prev,
                      tempoStyle: { ...prev.tempoStyle, fontSize: v },
                    }))
                  }
                  formatValue={(v) => `${v}px`}
                />
                <SliderRow
                  label={t.lyricsFontSize}
                  value={localConfig.lyricsStyle.fontSize}
                  min={8}
                  max={32}
                  step={1}
                  marks={[
                    { value: 8, label: '8' },
                    { value: 13, label: '13' },
                    { value: 24, label: '24' },
                  ]}
                  onChange={(v) =>
                    setLocalConfig((prev) => ({
                      ...prev,
                      lyricsStyle: { ...prev.lyricsStyle, fontSize: v },
                    }))
                  }
                  formatValue={(v) => `${v}px`}
                />
              </Stack>
            </SectionCard>

            <SectionCard title={t.spacingIndentation} icon={<SpaceBar sx={{ fontSize: 15 }} />}>
              <Stack spacing={2.5}>
                <SliderRow
                  label={t.minNoteSpacing}
                  value={Math.round(localConfig.minNoteSpacing * sls)}
                  min={10}
                  max={200}
                  step={1}
                  marks={[
                    { value: 10, label: '10' },
                    { value: 100, label: '100' },
                    { value: 200, label: '200' },
                  ]}
                  onChange={(v) => handleChange('minNoteSpacing', v / sls)}
                  formatValue={(v) => `${v}px`}
                />
                <SliderRow
                  label={t.firstSystemIndent}
                  value={Math.round(localConfig.firstSystemIndentation * sls)}
                  min={0}
                  max={300}
                  step={1}
                  marks={[
                    { value: 0, label: '0' },
                    { value: 150, label: '150' },
                    { value: 300, label: '300' },
                  ]}
                  onChange={(v) => handleChange('firstSystemIndentation', v / sls)}
                  formatValue={(v) => `${v}px`}
                />
                <SliderRow
                  label={t.partSpacing}
                  value={Math.round((localConfig.partMargin ?? 50 / 9) * sls)}
                  min={0}
                  max={200}
                  step={1}
                  marks={[
                    { value: 0, label: '0' },
                    { value: 50, label: '50' },
                    { value: 100, label: '100' },
                    { value: 200, label: '200' },
                  ]}
                  onChange={(v) => handleChange('partMargin', v / sls)}
                  formatValue={(v) => `${v}px`}
                />
                <SliderRow
                  label={t.systemMargin}
                  value={localConfig.systemMargin}
                  min={0}
                  max={100}
                  step={5}
                  onChange={(v) => handleChange('systemMargin', v)}
                  formatValue={(v) => `${v}px`}
                />
                <SliderRow
                  label={t.clefWidth}
                  value={localConfig.clefWidth}
                  min={20}
                  max={100}
                  step={5}
                  onChange={(v) => handleChange('clefWidth', v)}
                  formatValue={(v) => `${v}px`}
                />
                <SliderRow
                  label={t.measuresPerLine}
                  value={localConfig.measuresPerLine}
                  min={1}
                  max={10}
                  step={1}
                  marks={[
                    { value: 1, label: '1' },
                    { value: 5, label: '5' },
                    { value: 10, label: '10' },
                  ]}
                  onChange={(v) => handleChange('measuresPerLine', v)}
                  formatValue={(v) => `${v}`}
                />
              </Stack>
            </SectionCard>
          </Stack>
        )}

        {/* ────────────────── TAB 4: PAGE SETUP ────────────────── */}
        {activeTab === 3 && (
          <Stack spacing={2.5}>
            {/* Live Page Preview */}
            <Box
              sx={{
                borderRadius: '12px',
                border: '1px solid',
                borderColor: (theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.015)',
                p: 2,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 1,
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: 'text.secondary',
                }}
              >
                {t.layoutPreview}
              </Typography>
              <PagePreview
                width={localConfig.pageWidth}
                height={localConfig.pageHeight}
                marginTop={localConfig.marginTop}
                marginBottom={localConfig.marginBottom}
                marginLeft={localConfig.marginLeft}
                marginRight={localConfig.marginRight}
                orientation={localConfig.orientation}
              />
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                {Math.round(localConfig.pageWidth)} × {Math.round(localConfig.pageHeight)} px
                {localConfig.paperSize && localConfig.paperSize !== 'Custom'
                  ? ` · ${localConfig.paperSize}`
                  : ` · ${t.paperSizeCustom}`}
                {' · '}
                {localConfig.orientation === 'portrait' ? t.portrait : t.landscape}
              </Typography>
            </Box>

            {/* Page Size */}
            <SectionCard title={t.pageSize} icon={<Portrait sx={{ fontSize: 15 }} />}>
              <Stack spacing={2}>
                <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-end' }}>
                  <Box sx={{ flex: 1 }}>
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 600, color: 'text.secondary', display: 'block', mb: 0.75 }}
                    >
                      {t.size}
                    </Typography>
                    <Select
                      fullWidth
                      size="small"
                      value={localConfig.paperSize || 'Custom'}
                      onChange={(e) =>
                        handlePaperSizeChange(e.target.value as PaperSize | 'Custom')
                      }
                      sx={{ borderRadius: '10px', fontSize: '0.85rem' }}
                    >
                      {Object.keys(PAPER_DIMENSIONS).map((size) => (
                        <MenuItem key={size} value={size}>
                          {size}
                        </MenuItem>
                      ))}
                      <MenuItem value="Custom">{t.paperSizeCustom}</MenuItem>
                    </Select>
                  </Box>
                  <ToggleButtonGroup
                    value={localConfig.orientation}
                    exclusive
                    onChange={(_, v) => v && handleOrientationChange(v)}
                    size="small"
                    sx={{
                      borderRadius: '10px',
                      overflow: 'hidden',
                      '& .MuiToggleButton-root': {
                        borderRadius: 0,
                        px: 1.5,
                        py: 0.75,
                      },
                    }}
                  >
                    <ToggleButton value="portrait" title={t.portrait}>
                      <Portrait sx={{ fontSize: 18 }} />
                    </ToggleButton>
                    <ToggleButton value="landscape" title={t.landscape}>
                      <Landscape sx={{ fontSize: 18 }} />
                    </ToggleButton>
                  </ToggleButtonGroup>
                </Box>

                <Box sx={{ display: 'flex', gap: 1.5 }}>
                  <Box sx={{ flex: 1 }}>
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 600, color: 'text.secondary', display: 'block', mb: 0.5 }}
                    >
                      {t.width}
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      value={Math.round(localConfig.pageWidth)}
                      onChange={(e) => {
                        const val = parseInt(e.target.value) || 0;
                        setLocalConfig((prev) => ({
                          ...prev,
                          pageWidth: val,
                          paperSize: 'Custom',
                        }));
                      }}
                      InputProps={{
                        endAdornment: (
                          <Typography variant="caption" sx={{ color: 'text.disabled', pl: 0.5 }}>
                            px
                          </Typography>
                        ),
                      }}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
                    />
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 600, color: 'text.secondary', display: 'block', mb: 0.5 }}
                    >
                      {t.height}
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      value={Math.round(localConfig.pageHeight)}
                      onChange={(e) => {
                        const val = parseInt(e.target.value) || 0;
                        setLocalConfig((prev) => ({
                          ...prev,
                          pageHeight: val,
                          paperSize: 'Custom',
                        }));
                      }}
                      InputProps={{
                        endAdornment: (
                          <Typography variant="caption" sx={{ color: 'text.disabled', pl: 0.5 }}>
                            px
                          </Typography>
                        ),
                      }}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
                    />
                  </Box>
                </Box>
              </Stack>
            </SectionCard>

            {/* Margins */}
            <SectionCard title={t.pageMargins} icon={<FormatAlignCenter sx={{ fontSize: 15 }} />}>
              <Stack spacing={2.5}>
                <SliderRow
                  label={t.top}
                  value={localConfig.marginTop}
                  min={0}
                  max={200}
                  step={5}
                  onChange={(v) => handleChange('marginTop', v)}
                  formatValue={(v) => `${v}px`}
                />
                <SliderRow
                  label={t.bottom}
                  value={localConfig.marginBottom}
                  min={0}
                  max={200}
                  step={5}
                  onChange={(v) => handleChange('marginBottom', v)}
                  formatValue={(v) => `${v}px`}
                />
                <SliderRow
                  label={t.left}
                  value={localConfig.marginLeft}
                  min={0}
                  max={200}
                  step={5}
                  onChange={(v) => handleChange('marginLeft', v)}
                  formatValue={(v) => `${v}px`}
                />
                <SliderRow
                  label={t.right}
                  value={localConfig.marginRight}
                  min={0}
                  max={200}
                  step={5}
                  onChange={(v) => handleChange('marginRight', v)}
                  formatValue={(v) => `${v}px`}
                />
              </Stack>
            </SectionCard>
          </Stack>
        )}
      </Box>
    </BaseDialog>
  );
}
