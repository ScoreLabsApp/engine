import {
  Add,
  Delete,
  DragIndicator,
  GraphicEq,
  Mic,
  MusicNote,
  Piano,
  Settings,
  Tune,
  Visibility,
  VisibilityOff,
  VolumeUp,
  Waves,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Card,
  Chip,
  Collapse,
  Fade,
  FormControl,
  FormControlLabel,
  IconButton,
  InputAdornment,
  ListSubheader,
  MenuItem,
  Select,
  Slider,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { Piano as PianoIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Instrument, InstrumentFamily, PRESET_INSTRUMENTS } from '../../models/Instrument';
import { Score } from '../../models/Score';
import { StaffJSON } from '../../models/Staff';
import { Clef, MIXER_VOLUME_MAX, StaffGroup, isUnpitchedInstrument } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';
import { StaffGroupsEditor } from './StaffGroupsEditor';

/** How a fretted part is written: pitched staff, tablature, or both linked together. */
export type NotationMode = 'notation' | 'tab' | 'both';

/** Instrument sounds that can be written as tablature. */
const TAB_CAPABLE_SOUNDS = ['guitar', 'bass', 'ukulele', 'banjo', 'mandolin'];

interface InstrumentSettings {
  partIndex: number;
  visible: boolean;
  volume: number;
}

interface InstrumentsDialogProps {
  open: boolean;
  onClose: () => void;
  score: Score;
  instrumentSettings: InstrumentSettings[];
  onToggleVisibility: (partIndex: number) => void;
  onVolumeChange: (partIndex: number, volume: number) => void;
  onStaffChange: (partIndex: number, staffIndex: number, updates: Partial<StaffJSON>) => void;
  /** Size every staff of a part, as a fraction of normal (0.75 = 75%). */
  onStaffSizeChange?: (partIndex: number, sizeScale: number) => void;
  onOpenTuning?: (partIndex: number, staffIndex: number) => void;
  onNotationModeChange?: (partIndex: number, mode: NotationMode) => void;
  onInstrumentChange: (partIndex: number, instrument: Instrument) => void;
  onAddInstrument: () => void;
  onDeleteInstrument: (partIndex: number) => void;
  onReorderInstruments: (sourceIndex: number, targetIndex: number) => void;
  onRenamePart: (partIndex: number, name: string) => void;
  onRenameAbbreviation: (partIndex: number, abbreviation: string) => void;
  layoutConfig: import('../../layouts/LayoutConfig').LayoutConfig;
  setLayoutConfig: (config: import('../../layouts/LayoutConfig').LayoutConfig) => void;
  isEditMode?: boolean;
  onSave?: () => void;
  canSave?: boolean;
  /** Bracket groupings down the left of every system. */
  onStaffGroupsChange?: (groups: StaffGroup[]) => void;
  userTier?: 'free' | 'premium';
  onUpgrade?: (options?: { feature: string; tier?: 'premium' }) => void;
}

export function InstrumentsDialog({
  open,
  onClose,
  score,
  instrumentSettings,
  onToggleVisibility,
  onVolumeChange,
  onStaffChange,
  onStaffSizeChange,
  onOpenTuning,
  onNotationModeChange,
  onInstrumentChange,
  onAddInstrument,
  onDeleteInstrument,
  onReorderInstruments,
  onRenamePart,
  onRenameAbbreviation,
  layoutConfig,
  setLayoutConfig,
  isEditMode = false,
  onSave,
  canSave = true,
  onStaffGroupsChange,
  userTier = 'free',
  onUpgrade,
}: InstrumentsDialogProps) {
  const { t, language } = useTranslation();
  const [localNames, setLocalNames] = useState<Record<number, string>>({});
  const [localAbbreviations, setLocalAbbreviations] = useState<Record<number, string>>({});
  const [localInstrumentKeys, setLocalInstrumentKeys] = useState<Record<number, string>>({});
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [expandedPartIds, setExpandedPartIds] = useState<Set<string>>(new Set());

  const isPremium = userTier === 'premium';
  const allowedMax = Math.max(6, score.parts.length, score.layoutConfig?.maxInstruments ?? 6);
  const isAtInstrumentLimit = !isPremium && score.parts.length >= allowedMax;

  const handleAddClick = () => {
    if (isAtInstrumentLimit) {
      onUpgrade?.({ feature: `Instrument limit (${allowedMax} instruments)`, tier: 'premium' });
      return;
    }
    onAddInstrument();
  };

  const toggleExpanded = (partId: string) => {
    setExpandedPartIds((prev) => {
      const next = new Set(prev);

      if (next.has(partId)) {
        next.delete(partId);
      } else {
        next.add(partId);
      }
      return next;
    });
  };

  // Sync local state when score parts change
  useEffect(() => {
    const names: Record<number, string> = {};
    const abbreviations: Record<number, string> = {};
    const instrumentKeys: Record<number, string> = {};
    score.parts.forEach((p, i) => {
      names[i] = p.name;
      abbreviations[i] = p.abbreviation;
      instrumentKeys[i] = p.instrument?.sound ?? 'piano';
    });
    setLocalNames(names);
    setLocalAbbreviations(abbreviations);
    setLocalInstrumentKeys(instrumentKeys);
  }, [score.parts]);

  const handleDisplayModeChange = (
    mode: import('../../layouts/LayoutConfig').LayoutConfig['partNameDisplay'],
  ) => {
    setLayoutConfig({
      ...layoutConfig,
      partNameDisplay: mode,
    });
  };

  const groupedInstruments = useMemo(() => {
    const groups: Record<string, Instrument[]> = {
      [InstrumentFamily.Keyboard]: [],
      [InstrumentFamily.String]: [],
      [InstrumentFamily.Woodwind]: [],
      [InstrumentFamily.Brass]: [],
      [InstrumentFamily.Percussion]: [],
      [InstrumentFamily.Voice]: [],
      [InstrumentFamily.Synth]: [],
    };

    Object.values(PRESET_INSTRUMENTS).forEach((inst) => {
      const family = inst.family || InstrumentFamily.Synth;

      if (groups[family]) {
        groups[family].push(inst.withLanguage(language));
      }
    });

    return groups;
  }, [language]);

  const getFamilyIcon = (family: InstrumentFamily) => {
    switch (family) {
      case InstrumentFamily.Keyboard:
        return <Piano sx={{ fontSize: 18 }} />;
      case InstrumentFamily.String:
        return <MusicNote sx={{ fontSize: 18 }} />;
      case InstrumentFamily.Brass:
        return <GraphicEq sx={{ fontSize: 18 }} />;
      case InstrumentFamily.Woodwind:
        return <Tune sx={{ fontSize: 18 }} />;
      case InstrumentFamily.Percussion:
        return <VolumeUp sx={{ fontSize: 18 }} />;
      case InstrumentFamily.Voice:
        return <Mic sx={{ fontSize: 18 }} />;
      case InstrumentFamily.Synth:
        return <Waves sx={{ fontSize: 18 }} />;
      default:
        return <MusicNote sx={{ fontSize: 18 }} />;
    }
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      title={t.instrumentsTitle}
      subtitle={t.instrumentsDescription}
      icon={<PianoIcon size={24} />}
      maxWidth="md"
      PaperProps={{
        sx: { maxHeight: '80vh' },
      }}
      actions={
        <>
          <Button
            onClick={onClose}
            sx={{
              px: 3,
              borderRadius: '10px',
              fontWeight: 600,
              textTransform: 'none',
              color: 'text.secondary',
            }}
          >
            {t.cancel}
          </Button>
          {onSave && (
            <Button
              onClick={() => {
                onSave();
                onClose();
              }}
              variant="contained"
              color="primary"
              disabled={!canSave}
              sx={{
                px: 4,
                borderRadius: '10px',
                fontWeight: 700,
                textTransform: 'none',
              }}
            >
              {t.save}
            </Button>
          )}
        </>
      }
    >
      <Stack spacing={4}>
        <Stack spacing={1.5}>
          {score.parts.map((part, index) => {
            const settings = instrumentSettings[index] || {
              partIndex: index,
              visible: true,
              volume: 100,
            };
            const displayInstrument = part.instrument;
            const isGuitar =
              displayInstrument.family === InstrumentFamily.String &&
              TAB_CAPABLE_SOUNDS.some((sound) => displayInstrument.sound?.includes(sound));
            const isTabStaff = part.staves.some((st) => st.clef === Clef.Tab);
            // Only unpitched percussion chooses between one line and five; a timpani or
            // xylophone part is written at pitch and needs all five.
            const isPercussion =
              isUnpitchedInstrument(displayInstrument) || part.staves[0]?.clef === Clef.Percussion;
            const hasMirror = part.staves.some((st) => st.mirror);
            const notationMode: NotationMode = hasMirror
              ? 'both'
              : part.staves[0]?.clef === Clef.Tab
                ? 'tab'
                : 'notation';
            const visibleCount = instrumentSettings.filter((s) => s.visible).length;
            const isExpanded = expandedPartIds.has(part.id);

            return (
              <Fade key={`part-${index}`} in={true} timeout={300}>
                <Card
                  draggable
                  onDragStart={() => setDraggedIndex(index)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedIndex !== null && draggedIndex !== index) {
                      onReorderInstruments(draggedIndex, index);
                    }
                    setDraggedIndex(null);
                  }}
                  onDragEnd={() => setDraggedIndex(null)}
                  sx={{
                    p: 1.5,
                    borderRadius: 3,
                    bgcolor: settings.visible ? 'background.paper' : 'action.hover',
                    border: '1px solid',
                    borderColor:
                      draggedIndex === index
                        ? 'primary.main'
                        : settings.visible
                          ? 'divider'
                          : 'action.disabledBackground',
                    boxShadow: settings.visible ? '0 4px 12px -6px rgb(0 0 0 / 0.1)' : 'none',
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                    position: 'relative',
                    overflow: 'hidden',
                    opacity: draggedIndex === index ? 0.5 : 1,
                    '&:hover': {
                      borderColor: settings.visible ? 'primary.light' : 'divider',
                      boxShadow: settings.visible ? '0 6px 18px -6px rgb(0 0 0 / 0.15)' : 'none',
                    },
                    ...(settings.visible && {
                      '&::before': {
                        content: '""',
                        position: 'absolute',
                        left: 0,
                        top: 0,
                        bottom: 0,
                        width: 4,
                        bgcolor: 'primary.main',
                      },
                    }),
                  }}
                >
                  {/* Main Compact Row */}
                  <Stack
                    direction={{ xs: 'column', md: 'row' }}
                    alignItems={{ xs: 'stretch', md: 'center' }}
                    spacing={1.5}
                    sx={{ width: '100%' }}
                  >
                    {/* Left: Drag Handle, Icon, and Preset Selection */}
                    <Stack
                      direction="row"
                      alignItems="center"
                      spacing={1}
                      sx={{ minWidth: { xs: '100%', md: 200 }, flexShrink: 0 }}
                    >
                      {score.parts.length > 1 && (
                        <DragIndicator
                          sx={{
                            color: 'text.disabled',
                            cursor: 'grab',
                            fontSize: 20,
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <FormControl
                        size="small"
                        disabled={!settings.visible}
                        sx={{ flexGrow: 1, minWidth: 150 }}
                      >
                        <Select
                          value={localInstrumentKeys[index] ?? displayInstrument.sound}
                          renderValue={(selectedKey) => {
                            const sound = selectedKey as string;
                            const inst = PRESET_INSTRUMENTS[sound]?.withLanguage(language);

                            if (inst) {
                              return (
                                <Box
                                  sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 1.5,
                                    fontSize: '0.85rem',
                                  }}
                                >
                                  {getFamilyIcon(inst.family)}
                                  {inst.name}
                                </Box>
                              );
                            }
                            return (
                              <Box
                                sx={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 1.5,
                                  fontSize: '0.85rem',
                                }}
                              >
                                {getFamilyIcon(displayInstrument.family)}
                                {displayInstrument.withLanguage
                                  ? displayInstrument.withLanguage(language).name
                                  : displayInstrument.name}
                              </Box>
                            );
                          }}
                          onChange={(e) => {
                            const key = e.target.value as string;
                            const inst = PRESET_INSTRUMENTS[key].withLanguage(language);
                            onInstrumentChange(index, inst);

                            // Update local state immediately
                            setLocalInstrumentKeys((prev) => ({ ...prev, [index]: key }));
                            setLocalNames((prev) => ({ ...prev, [index]: inst.name }));
                            setLocalAbbreviations((prev) => ({
                              ...prev,
                              [index]: inst.shortName,
                            }));
                          }}
                          sx={{
                            borderRadius: 2,
                            bgcolor: 'action.hover',
                            '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
                            fontWeight: 700,
                            fontSize: '0.85rem',
                            height: 36,
                          }}
                        >
                          {Object.entries(groupedInstruments).map(([family, instruments]) => [
                            instruments.length > 0 && (
                              <ListSubheader
                                key={`header-${family}`}
                                sx={{
                                  fontWeight: 800,
                                  color: 'primary.main',
                                  lineHeight: '32px',
                                  textTransform: 'capitalize',
                                }}
                              >
                                {t[
                                  `family${family.charAt(0).toUpperCase() + family.slice(1)}` as keyof typeof t
                                ] || family}
                              </ListSubheader>
                            ),
                            instruments.map((inst) => (
                              <MenuItem key={inst.sound} value={inst.sound} sx={{ py: 0.5, px: 2 }}>
                                <Box
                                  sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 1.5,
                                    fontSize: '0.85rem',
                                  }}
                                >
                                  {getFamilyIcon(inst.family)}
                                  {inst.name}
                                </Box>
                              </MenuItem>
                            )),
                          ])}
                        </Select>
                      </FormControl>
                    </Stack>

                    {/* Middle: Name Input with unified height, shape, and start label */}
                    <TextField
                      size="small"
                      value={localNames[index] ?? part.name}
                      onChange={(e) => {
                        const newName = e.target.value;
                        setLocalNames((prev) => ({ ...prev, [index]: newName }));
                      }}
                      onBlur={(e) => {
                        onRenamePart(index, e.target.value);
                      }}
                      disabled={!settings.visible}
                      placeholder={t.instrumentNamePlaceholder || t.name}
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start" sx={{ mr: 0.75 }}>
                            <Typography
                              variant="caption"
                              sx={{
                                fontWeight: 700,
                                color: 'text.secondary',
                                fontSize: '0.75rem',
                                userSelect: 'none',
                              }}
                            >
                              {t.name}:
                            </Typography>
                          </InputAdornment>
                        ),
                        sx: {
                          borderRadius: 2,
                          fontWeight: 600,
                          bgcolor: 'action.hover',
                          height: 36,
                          fontSize: '0.85rem',
                          '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
                          '&:hover .MuiOutlinedInput-notchedOutline': { border: 'none' },
                          '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                            border: '1px solid',
                            borderColor: 'primary.main',
                          },
                        },
                      }}
                      sx={{ flexGrow: 1, minWidth: { xs: '100%', md: 160 } }}
                    />

                    {/* Middle-Right: Volume Slider Pill */}
                    <Stack
                      direction="row"
                      alignItems="center"
                      spacing={1}
                      sx={{
                        width: { xs: '100%', md: 170 },
                        height: 36,
                        borderRadius: 2,
                        bgcolor: 'action.hover',
                        px: 1.5,
                        flexShrink: 0,
                      }}
                    >
                      <VolumeUp sx={{ fontSize: 18, color: 'text.secondary', flexShrink: 0 }} />
                      <Slider
                        value={settings.volume}
                        onChange={(_, value) => onVolumeChange(index, value as number)}
                        min={0}
                        max={MIXER_VOLUME_MAX}
                        disabled={!settings.visible}
                        size="small"
                        sx={{
                          color: 'primary.main',
                          flexGrow: 1,
                          '& .MuiSlider-thumb': {
                            width: 14,
                            height: 14,
                            border: '2px solid currentColor',
                            bgcolor: 'background.paper',
                          },
                          '& .MuiSlider-track': { height: 4 },
                          '& .MuiSlider-rail': { height: 4, opacity: 0.2 },
                        }}
                      />
                      <Typography
                        variant="caption"
                        fontWeight={800}
                        color="text.secondary"
                        sx={{
                          minWidth: 36,
                          textAlign: 'right',
                          fontSize: '0.75rem',
                          flexShrink: 0,
                        }}
                      >
                        {settings.volume}%
                      </Typography>
                    </Stack>

                    {/* Right: Visibility Eye, Settings Expand Button & Delete Button */}
                    <Stack
                      direction="row"
                      alignItems="center"
                      spacing={0.75}
                      sx={{
                        ml: { xs: 0, md: 'auto' },
                        alignSelf: { xs: 'flex-end', md: 'center' },
                        flexShrink: 0,
                      }}
                    >
                      {!settings.visible && (
                        <Chip
                          label={t.hidden}
                          size="small"
                          sx={{
                            height: 20,
                            fontSize: '0.62rem',
                            fontWeight: 800,
                            textTransform: 'uppercase',
                            bgcolor: 'action.disabledBackground',
                            color: 'text.secondary',
                            mr: 0.25,
                          }}
                        />
                      )}
                      <Tooltip title={settings.visible ? t.hideFromScore : t.showInScore}>
                        <span>
                          <IconButton
                            size="small"
                            disabled={settings.visible && visibleCount <= 1}
                            onClick={() => {
                              if (settings.visible && visibleCount <= 1) return;
                              onToggleVisibility(index);
                            }}
                            aria-label={settings.visible ? t.hideFromScore : t.showInScore}
                            sx={{
                              width: 34,
                              height: 34,
                              borderRadius: 2,
                              color: settings.visible ? 'primary.main' : 'text.disabled',
                              bgcolor: settings.visible
                                ? 'action.hover'
                                : 'action.disabledBackground',
                              '&:hover': {
                                bgcolor: 'action.selected',
                              },
                            }}
                          >
                            {settings.visible ? (
                              <Visibility sx={{ fontSize: 18 }} />
                            ) : (
                              <VisibilityOff sx={{ fontSize: 18 }} />
                            )}
                          </IconButton>
                        </span>
                      </Tooltip>

                      <Tooltip title={t.staffAndNotationSettings}>
                        <IconButton
                          size="small"
                          onClick={() => toggleExpanded(part.id)}
                          aria-expanded={isExpanded}
                          aria-label={t.staffAndNotationSettings}
                          sx={{
                            width: 34,
                            height: 34,
                            borderRadius: 2,
                            color: isExpanded ? 'primary.main' : 'text.secondary',
                            bgcolor: isExpanded ? 'action.selected' : 'action.hover',
                            transition: 'all 0.2s',
                            '&:hover': {
                              bgcolor: isExpanded ? 'action.selected' : 'action.hover',
                              color: 'text.primary',
                            },
                          }}
                        >
                          <Settings sx={{ fontSize: 18 }} />
                        </IconButton>
                      </Tooltip>

                      {isEditMode && (
                        <Tooltip
                          title={
                            score.parts.length <= 1
                              ? t.cannotDeleteLastInstrument
                              : t.deleteInstrument
                          }
                        >
                          <span>
                            <IconButton
                              aria-label={t.deleteInstrument}
                              onClick={() => {
                                if (score.parts.length <= 1) return;
                                onDeleteInstrument(index);
                              }}
                              disabled={score.parts.length <= 1}
                              size="small"
                              sx={{
                                bgcolor: score.parts.length <= 1 ? 'action.hover' : 'error.lighter',
                                color: score.parts.length <= 1 ? 'text.disabled' : 'error.main',
                                '&:hover': {
                                  bgcolor: score.parts.length <= 1 ? 'action.hover' : 'error.light',
                                  color: score.parts.length <= 1 ? 'text.disabled' : 'white',
                                },
                                width: 34,
                                height: 34,
                                borderRadius: 2,
                              }}
                            >
                              <Delete sx={{ fontSize: 18 }} />
                            </IconButton>
                          </span>
                        </Tooltip>
                      )}
                    </Stack>
                  </Stack>

                  {/* Expandable Tray: Staff & Notation Options */}
                  <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                    <Box
                      sx={{
                        mt: 1.5,
                        pt: 1.5,
                        borderTop: '1px dashed',
                        borderColor: 'divider',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 2.5,
                        pl: { xs: 0, md: 3.5 },
                      }}
                    >
                      {/* Short Name / Abbreviation */}
                      <TextField
                        variant="filled"
                        size="small"
                        label={t.shortName}
                        value={localAbbreviations[index] ?? part.abbreviation}
                        onChange={(e) => {
                          const newAbbr = e.target.value;
                          setLocalAbbreviations((prev) => ({ ...prev, [index]: newAbbr }));
                        }}
                        onBlur={(e) => {
                          onRenameAbbreviation(index, e.target.value);
                        }}
                        disabled={!settings.visible}
                        placeholder={t.abbrPlaceholder}
                        InputLabelProps={{
                          shrink: true,
                          sx: { fontWeight: 700, fontSize: '0.75rem' },
                        }}
                        InputProps={{
                          sx: {
                            borderRadius: 1.5,
                            fontWeight: 600,
                            bgcolor: 'action.hover',
                            height: 36,
                            width: 100,
                            fontSize: '0.85rem',
                            '&:before, &:after': { display: 'none' },
                          },
                        }}
                      />

                      {/* Staff Size */}
                      {onStaffSizeChange && (
                        <StaffSizeField
                          label={t.staffSize}
                          sizeScale={part.staves[0]?.sizeScale ?? 1}
                          disabled={!settings.visible || !isEditMode}
                          onChange={(next) => onStaffSizeChange(index, next)}
                        />
                      )}

                      {/* Notation / Tab / Both (Guitar / Bass / Strings) */}
                      {isGuitar && (
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography
                            variant="caption"
                            fontWeight={800}
                            color="text.secondary"
                            sx={{ textTransform: 'uppercase', fontSize: '0.62rem' }}
                          >
                            {t.tablature || 'Notation'}
                          </Typography>
                          <ToggleButtonGroup
                            size="small"
                            exclusive
                            value={notationMode}
                            onChange={(_, next) => {
                              if (next) onNotationModeChange?.(index, next);
                            }}
                            disabled={!settings.visible || !isEditMode}
                            sx={{
                              height: 30,
                              '& .MuiToggleButton-root': {
                                px: 1.2,
                                py: 0,
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                textTransform: 'none',
                                borderColor: 'divider',
                              },
                              '& .Mui-selected': { color: 'primary.dark' },
                            }}
                          >
                            <ToggleButton value="notation">{t.modeNotation}</ToggleButton>
                            <ToggleButton value="tab">TAB</ToggleButton>
                            <ToggleButton value="both">{t.modeBoth}</ToggleButton>
                          </ToggleButtonGroup>
                        </Stack>
                      )}

                      {/* Tuning pegs & Capo button — only meaningful once the staff is tablature */}
                      {isGuitar && isTabStaff && (
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<Tune sx={{ fontSize: 16 }} />}
                          onClick={() => onOpenTuning?.(index, 0)}
                          disabled={!settings.visible || !isEditMode}
                          sx={{
                            borderRadius: 2,
                            height: 30,
                            textTransform: 'none',
                            fontWeight: 700,
                            fontSize: '0.75rem',
                            borderColor: 'divider',
                            color: 'text.primary',
                            '&:hover': {
                              borderColor: 'primary.main',
                              bgcolor: 'action.hover',
                            },
                          }}
                        >
                          {t.tuningAndCapo || 'Tuning & capo'}
                        </Button>
                      )}

                      {/* Staff Lines (Percussion) */}
                      {isPercussion && !isTabStaff && (
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography
                            variant="caption"
                            fontWeight={800}
                            color="text.secondary"
                            sx={{ textTransform: 'uppercase', fontSize: '0.62rem' }}
                          >
                            {t.staffLines}
                          </Typography>
                          <ToggleButtonGroup
                            size="small"
                            exclusive
                            value={part.staves[0]?.lineCount ?? 5}
                            onChange={(_, next) => {
                              if (next) onStaffChange(index, 0, { lineCount: next });
                            }}
                            disabled={!settings.visible || !isEditMode}
                            sx={{
                              height: 30,
                              '& .MuiToggleButton-root': {
                                px: 1.2,
                                py: 0,
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                borderColor: 'divider',
                              },
                              '& .Mui-selected': { color: 'primary.dark' },
                            }}
                          >
                            <ToggleButton value={1}>1</ToggleButton>
                            <ToggleButton value={2}>2</ToggleButton>
                            <ToggleButton value={3}>3</ToggleButton>
                            <ToggleButton value={5}>5</ToggleButton>
                          </ToggleButtonGroup>
                        </Stack>
                      )}
                    </Box>
                  </Collapse>
                </Card>
              </Fade>
            );
          })}

          {isEditMode && score.parts.length > 0 && (
            <Button
              onClick={handleAddClick}
              startIcon={<Add />}
              variant="outlined"
              fullWidth
              sx={{
                py: 1.25,
                borderRadius: 3,
                borderStyle: 'dashed',
                borderWidth: 1.5,
                fontWeight: 700,
                textTransform: 'none',
                borderColor: 'divider',
                color: 'text.secondary',
                fontSize: '0.85rem',
                transition: 'all 0.2s',
                '&:hover': {
                  borderStyle: 'dashed',
                  borderWidth: 1.5,
                  borderColor: 'primary.main',
                  color: 'primary.main',
                  bgcolor: 'action.hover',
                },
              }}
            >
              {isAtInstrumentLimit ? `${t.addInstrument} (${t.premium})` : t.addInstrument}
            </Button>
          )}
        </Stack>

        {/* Global Visibility & Score Layout Card */}
        <Card
          variant="outlined"
          sx={{
            p: 2,
            borderRadius: 3,
            bgcolor: 'action.hover',
            borderColor: 'divider',
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 2,
              flexWrap: { xs: 'wrap', sm: 'nowrap' },
            }}
          >
            <Box>
              <Typography variant="subtitle2" fontWeight={700} color="text.primary">
                {t.instrumentNameDisplay}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t.instrumentNameDisplayDescription}
              </Typography>
            </Box>
            <FormControl size="small" sx={{ minWidth: 190, flexShrink: 0 }}>
              <Select
                value={layoutConfig.partNameDisplay}
                onChange={(e) =>
                  handleDisplayModeChange(
                    e.target
                      .value as import('../../layouts/LayoutConfig').LayoutConfig['partNameDisplay'],
                  )
                }
                sx={{
                  borderRadius: 2,
                  bgcolor: 'background.paper',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  height: 36,
                }}
              >
                <MenuItem value="auto" sx={{ fontSize: '0.85rem' }}>
                  {t.partNamesAuto}
                </MenuItem>
                <MenuItem value="everywhere" sx={{ fontSize: '0.85rem' }}>
                  {t.everywhere}
                </MenuItem>
                <MenuItem value="firstSystem" sx={{ fontSize: '0.85rem' }}>
                  {t.onlyFirstSystem}
                </MenuItem>
                <MenuItem value="never" sx={{ fontSize: '0.85rem' }}>
                  {t.never}
                </MenuItem>
              </Select>
            </FormControl>
          </Box>
          <FormControlLabel
            sx={{ ml: 0, justifyContent: 'space-between', width: '100%' }}
            labelPlacement="start"
            control={
              <Switch
                size="small"
                disabled={layoutConfig.partNameDisplay === 'never'}
                checked={Boolean(layoutConfig.hideStripStickyPartNames)}
                onChange={(e) =>
                  setLayoutConfig({
                    ...layoutConfig,
                    hideStripStickyPartNames: e.target.checked,
                  })
                }
              />
            }
            label={
              <Typography variant="caption" color="text.secondary" fontWeight={500}>
                {t.hideStripStickyPartNames}
              </Typography>
            }
          />
        </Card>
        {/* Bracket groupings. Only meaningful once there are parts to group. */}
        {isEditMode && score.parts.length >= 2 && onStaffGroupsChange && (
          <Box>
            <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
              {t.staffGroups}
            </Typography>
            <StaffGroupsEditor
              score={score}
              onChange={onStaffGroupsChange}
              disabled={!isEditMode}
            />
          </Box>
        )}
      </Stack>

      {score.parts.length === 0 && (
        <Box
          sx={{
            textAlign: 'center',
            py: 12,
            px: 4,
            borderRadius: 4,
            bgcolor: 'background.paper',
            border: '2px dashed',
            borderColor: 'divider',
          }}
        >
          <Box
            sx={{
              width: 80,
              height: 80,
              borderRadius: '50%',
              bgcolor: 'action.hover',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              mx: 'auto',
              mb: 3,
            }}
          >
            <MusicNote sx={{ fontSize: 40, opacity: 0.3 }} />
          </Box>
          <Typography variant="h6" fontWeight={700} gutterBottom>
            {t.noInstruments}
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mb: 4, maxWidth: 300, mx: 'auto' }}
          >
            {t.noInstrumentsDescription}
          </Typography>
          {isEditMode && (
            <Button
              variant="outlined"
              startIcon={<Add />}
              onClick={handleAddClick}
              sx={{
                borderRadius: 3,
                px: 4,
                py: 1,
                borderWidth: 2,
                fontWeight: 700,
                '&:hover': { borderWidth: 2 },
              }}
            >
              {t.addFirstInstrument}
            </Button>
          )}
        </Box>
      )}
    </BaseDialog>
  );
}

/** Staff sizes are clamped to what still reads: a quarter of normal up to double. */
const STAFF_SIZE_MIN = 25;
const STAFF_SIZE_MAX = 200;

/**
 * A staff's size as a free percentage. Held as text while typing, so clearing the field to
 * type a new number does not snap it back, and committed on blur or Enter.
 */
function StaffSizeField({
  label,
  sizeScale,
  disabled,
  onChange,
}: {
  label: string;
  sizeScale: number;
  disabled: boolean;
  onChange: (sizeScale: number) => void;
}) {
  const current = Math.round(sizeScale * 100);
  const [text, setText] = useState(String(current));

  useEffect(() => setText(String(current)), [current]);

  const commit = () => {
    const value = Number(text);

    if (!Number.isFinite(value) || text.trim() === '') {
      setText(String(current));
      return;
    }

    const clamped = Math.min(STAFF_SIZE_MAX, Math.max(STAFF_SIZE_MIN, Math.round(value)));
    setText(String(clamped));
    if (clamped !== current) onChange(clamped / 100);
  };

  const handleTextChange = (newText: string) => {
    setText(newText);
    const value = Number(newText);

    if (
      newText !== '' &&
      Number.isFinite(value) &&
      value >= STAFF_SIZE_MIN &&
      value <= STAFF_SIZE_MAX
    ) {
      if (value !== current) onChange(value / 100);
    }
  };

  return (
    <Stack direction="row" spacing={1} alignItems="center">
      <Typography
        variant="caption"
        fontWeight={800}
        color="text.secondary"
        sx={{ textTransform: 'uppercase', fontSize: '0.62rem' }}
      >
        {label}
      </Typography>
      <TextField
        size="small"
        value={text}
        disabled={disabled}
        onChange={(e) => handleTextChange(e.target.value.replace(/[^0-9]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const val = Number(text) || current;
            const next = Math.min(
              STAFF_SIZE_MAX,
              Math.max(STAFF_SIZE_MIN, Math.round((val + 5) / 5) * 5),
            );
            setText(String(next));
            if (next !== current) onChange(next / 100);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const val = Number(text) || current;
            const next = Math.min(
              STAFF_SIZE_MAX,
              Math.max(STAFF_SIZE_MIN, Math.round((val - 5) / 5) * 5),
            );
            setText(String(next));
            if (next !== current) onChange(next / 100);
          }
        }}
        slotProps={{
          input: {
            endAdornment: <InputAdornment position="end">%</InputAdornment>,
          },
          htmlInput: {
            inputMode: 'numeric',
            'aria-label': label,
            style: { textAlign: 'right', fontWeight: 700, fontSize: '0.75rem' },
          },
        }}
        sx={{ width: 82, '& .MuiInputBase-root': { height: 30 } }}
      />
    </Stack>
  );
}
