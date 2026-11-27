import { ExpandMore, Keyboard } from '@mui/icons-material';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';
import {
  INTERVAL_NUMBERS,
  PRESETS,
  type ShortcutCategory,
  TUPLET_NUMBERS,
  buildKeyString,
  findConflicts,
  formatKeyString,
  useShortcuts,
} from '../contexts/ShortcutsContext';
import { pickPlural } from '../i18n/plural';
import type { ViewerTranslationKey } from '../i18n/translations';
import { BaseDialog } from './BaseDialog';

export interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

type TKey = keyof ViewerTranslationKey;

interface Row {
  /** The value stored in the profile, e.g. Duration.Whole's "whole". */
  actionValue: string;
  labelKey: TKey;
  /** Appended to the label, for families of actions such as "Tuplet 3", "Tuplet 5". */
  suffix?: string;
}

const CATEGORY_SECTIONS: { category: ShortcutCategory; titleKey: TKey; rows: Row[] }[] = [
  {
    category: 'durations',
    titleKey: 'sectionNoteDurations',
    rows: [
      { actionValue: 'longa', labelKey: 'longa' },
      { actionValue: 'breve', labelKey: 'breve' },
      { actionValue: 'whole', labelKey: 'scWholeNote' },
      { actionValue: 'half', labelKey: 'scHalfNote' },
      { actionValue: 'quarter', labelKey: 'scQuarterNote' },
      { actionValue: 'eighth', labelKey: 'scEighthNote' },
      { actionValue: 'sixteenth', labelKey: 'scSixteenthNote' },
      { actionValue: 'thirty-second', labelKey: 'scThirtySecondNote' },
      { actionValue: 'sixty-fourth', labelKey: 'scSixtyFourthNote' },
    ],
  },
  {
    category: 'accidentals',
    titleKey: 'sectionAccidentals',
    rows: [
      { actionValue: 'sharp', labelKey: 'scSharp' },
      { actionValue: 'flat', labelKey: 'scFlat' },
      { actionValue: 'natural', labelKey: 'scNatural' },
      { actionValue: 'double-sharp', labelKey: 'scDoubleSharp' },
      { actionValue: 'double-flat', labelKey: 'scDoubleFlat' },
    ],
  },
  {
    category: 'articulations',
    titleKey: 'sectionArticulations',
    rows: [
      { actionValue: 'accent', labelKey: 'scAccent' },
      { actionValue: 'staccato', labelKey: 'scStaccato' },
      { actionValue: 'tenuto', labelKey: 'scTenuto' },
      { actionValue: 'marcato', labelKey: 'scMarcato' },
      { actionValue: 'fermata', labelKey: 'scFermata' },
      { actionValue: 'staccatissimo', labelKey: 'scStaccatissimo' },
    ],
  },
  {
    category: 'ornaments',
    titleKey: 'sectionOrnaments',
    rows: [
      { actionValue: 'trill', labelKey: 'scTrill' },
      { actionValue: 'mordent', labelKey: 'scMordent' },
      { actionValue: 'inverted-mordent', labelKey: 'scInvertedMordent' },
      { actionValue: 'turn', labelKey: 'scTurn' },
      { actionValue: 'inverted-turn', labelKey: 'scInvertedTurn' },
    ],
  },
  {
    category: 'bowing',
    titleKey: 'sectionBowing',
    rows: [
      { actionValue: 'down-bow', labelKey: 'scDownBow' },
      { actionValue: 'up-bow', labelKey: 'scUpBow' },
    ],
  },
  {
    category: 'special',
    titleKey: 'sectionEditingNavigation',
    rows: [
      { actionValue: 'play-pause', labelKey: 'scPlayPause' },
      { actionValue: 'delete', labelKey: 'scDelete' },
      { actionValue: 'move-left', labelKey: 'scPreviousNote' },
      { actionValue: 'move-right', labelKey: 'scNextNote' },
      { actionValue: 'pitch-up', labelKey: 'scPitchUp' },
      { actionValue: 'pitch-down', labelKey: 'scPitchDown' },
      { actionValue: 'select-extend-left', labelKey: 'scExtendSelectionLeft' },
      { actionValue: 'select-extend-right', labelKey: 'scExtendSelectionRight' },
      { actionValue: 'navigate-up', labelKey: 'scStaffVoiceAbove' },
      { actionValue: 'navigate-down', labelKey: 'scStaffVoiceBelow' },
      { actionValue: 'toggle-dot', labelKey: 'scToggleDot' },
      { actionValue: 'rest-mode', labelKey: 'scToggleRest' },
      { actionValue: 'enharmonic', labelKey: 'scToggleEnharmonic' },
      { actionValue: 'repeat-selection', labelKey: 'scRepeatSelection' },
      { actionValue: 'slur', labelKey: 'scSlur' },
      { actionValue: 'tie', labelKey: 'scTie' },
      { actionValue: 'flip', labelKey: 'scFlipDirection' },
      { actionValue: 'toggle-repitch', labelKey: 'scRepitchMode' },
      { actionValue: 'duration-up', labelKey: 'scDoubleDuration' },
      { actionValue: 'duration-down', labelKey: 'scHalveDuration' },
      { actionValue: 'system-break', labelKey: 'scSystemBreak' },
      { actionValue: 'page-break', labelKey: 'scPageBreak' },
      { actionValue: 'clear-selection', labelKey: 'scClearSelection' },
      { actionValue: 'shortcuts-dialog', labelKey: 'scShowThisList' },
      { actionValue: 'previous-bar', labelKey: 'scPreviousBar' },
      { actionValue: 'next-bar', labelKey: 'scNextBar' },
      { actionValue: 'score-start', labelKey: 'scScoreStart' },
      { actionValue: 'score-end', labelKey: 'scScoreEnd' },
      { actionValue: 'extend-bar-left', labelKey: 'scExtendBarLeft' },
      { actionValue: 'extend-bar-right', labelKey: 'scExtendBarRight' },
      { actionValue: 'go-to-bar', labelKey: 'scGoToBar' },
      { actionValue: 'remove-range', labelKey: 'scRemoveRange' },
      { actionValue: 'filter-voice-1', labelKey: 'scFilterVoice1' },
      { actionValue: 'filter-voice-2', labelKey: 'scFilterVoice2' },
      { actionValue: 'filter-voice-3', labelKey: 'scFilterVoice3' },
      { actionValue: 'filter-voice-4', labelKey: 'scFilterVoice4' },
      { actionValue: 'paste-half', labelKey: 'scPasteHalf' },
      { actionValue: 'paste-double', labelKey: 'scPasteDouble' },
      ...TUPLET_NUMBERS.map((n) => ({
        actionValue: `tuplet-${n}`,
        labelKey: 'scTuplet' as const,
        suffix: String(n),
      })),
      ...INTERVAL_NUMBERS.map((n) => ({
        actionValue: `interval-${n}`,
        labelKey: 'scAddInterval' as const,
        suffix: String(n),
      })),
    ],
  },
];

/** Fixed bindings, listed so the sheet is a complete reference rather than a partial one. */
const FIXED_BINDINGS: [string, TKey][] = [
  ['A – G', 'scEnterNote'],
  ['Shift + A – G', 'scAddNoteToChord'],
  ['z_Cmd', 'scUndo'],
  ['z_ShiftCmd', 'scRedo'],
  ['s_Cmd', 'scSave'],
  ['a_Cmd', 'scSelectAll'],
  ['a_ShiftCmd', 'scSelectSimilar'],
  ['x_ShiftCmd', 'scSwapClipboard'],
  ['k_ShiftCmd', 'scChordSymbols'],
  ['c_Cmd', 'scCopy'],
  ['x_Cmd', 'scCut'],
  ['v_Cmd', 'scPaste'],
  ['f_Cmd', 'scSearchPalette'],
  ['k_Cmd', 'scKeySignature'],
  ['m_Cmd', 'scTimeSignature'],
  // No Cmd/Ctrl+T for transpose: browsers keep it for "new tab" and never hand it to the
  // page, so it could not work. Transpose is in the menu.
];

const ALL_SECTION_KEYS = ['fixed', ...CATEGORY_SECTIONS.map((s) => s.category)];

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  const { t, language } = useTranslation();
  const { activeProfile, setPreset, updateKeybinding, getShortcutFor } = useShortcuts();
  const [editing, setEditing] = useState<{
    category: ShortcutCategory;
    actionValue: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  const toggleSection = (sectionKey: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  };

  const handleExpandAll = () => {
    const all: Record<string, boolean> = {};
    ALL_SECTION_KEYS.forEach((key) => {
      all[key] = true;
    });
    setExpandedSections(all);
  };

  const handleCollapseAll = () => {
    setExpandedSections({});
  };

  const handleKeyDown = (
    e: React.KeyboardEvent,
    category: ShortcutCategory,
    actionValue: string,
  ) => {
    e.preventDefault();
    e.stopPropagation();

    if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;

    if (e.key === 'Escape') {
      setEditing(null);
      setError(null);
      return;
    }

    const keyStr = buildKeyString(e.nativeEvent);
    const conflicts = findConflicts(activeProfile, keyStr, { category, actionValue });

    if (conflicts.length > 0) {
      setError(
        t.shortcutsConflict
          .replace('{key}', formatKeyString(keyStr))
          .replace('{actions}', conflicts.map((c) => c.actionValue).join(', ')),
      );
      return;
    }

    updateKeybinding(category, actionValue, keyStr);
    setEditing(null);
    setError(null);
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<Keyboard sx={{ fontSize: 20 }} />}
      title={t.keyboardShortcuts}
      subtitle={t.shortcutsSubtitle}
      maxWidth="md"
      actions={
        <Button
          onClick={onClose}
          variant="contained"
          sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
        >
          {t.done}
        </Button>
      }
    >
      <Box
        sx={{
          mb: 2.5,
          mt: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        <Box sx={{ flex: 1, minWidth: 200 }}>
          <FormControl fullWidth size="small">
            <InputLabel>{t.shortcutPreset}</InputLabel>
            <Select
              value={PRESETS.find((p) => p.id === activeProfile.id) ? activeProfile.id : 'custom'}
              label={t.shortcutPreset}
              onChange={(e) => {
                setError(null);
                setPreset(e.target.value);
              }}
            >
              {PRESETS.map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {/* Profile names are stored data; only the built-in default
                      carries a translatable word beside the product name. */}
                  {p.id === 'scorelabs' ? t.shortcutPresetDefault : p.name}
                </MenuItem>
              ))}
              {activeProfile.id === 'custom' && (
                <MenuItem value="custom">{t.shortcutPresetCustom}</MenuItem>
              )}
            </Select>
          </FormControl>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            size="small"
            variant="text"
            onClick={handleExpandAll}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {t.expandAll}
          </Button>
          <Button
            size="small"
            variant="text"
            onClick={handleCollapseAll}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {t.collapseAll}
          </Button>
        </Stack>
      </Box>

      {/* Signature keys summary strip for the active preset so switchers verify muscle memory at a glance */}
      <Stack
        direction="row"
        spacing={0.75}
        flexWrap="wrap"
        useFlexGap
        sx={{
          mb: 2,
          px: 1.5,
          py: 1,
          borderRadius: '10px',
          bgcolor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.025)',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        {(
          [
            ['durations', 'quarter', t.scQuarterNote],
            ['durations', 'eighth', t.scEighthNote],
            ['special', 'rest-mode', t.scToggleRest],
            ['special', 'tie', t.scTie],
            ['special', 'slur', t.scSlur],
            ['special', 'flip', t.scFlipDirection],
            ['special', 'toggle-repitch', t.scRepitchMode],
          ] as Array<[ShortcutCategory, string, string]>
        ).map(([cat, actionVal, label]) => {
          const map = activeProfile[cat] as Partial<Record<string, string>>;
          const entry = Object.entries(map).find(([, v]) => v === actionVal);
          if (!entry) return null;

          return (
            <Chip
              key={`${cat}-${actionVal}`}
              size="small"
              variant="outlined"
              label={`${label}: ${formatKeyString(entry[0])}`}
              sx={{
                fontSize: '0.72rem',
                fontWeight: 600,
                height: 24,
                borderRadius: '7px',
              }}
            />
          );
        })}
      </Stack>

      {error && (
        <Alert
          severity="warning"
          sx={{ mb: 2, borderRadius: '10px' }}
          onClose={() => setError(null)}
        >
          {error}
        </Alert>
      )}

      {/* Fixed shortcuts accordion */}
      <Accordion
        expanded={Boolean(expandedSections['fixed'])}
        onChange={() => toggleSection('fixed')}
        variant="outlined"
        disableGutters
        sx={{
          borderRadius: '12px !important',
          mb: 1.5,
          overflow: 'hidden',
          borderColor: 'divider',
          '&:before': { display: 'none' },
        }}
      >
        <AccordionSummary
          expandIcon={<ExpandMore />}
          sx={{
            px: 2,
            py: 0.5,
            minHeight: 48,
            '&.Mui-expanded': { minHeight: 48 },
            bgcolor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.02)',
            '&:hover': {
              bgcolor: (theme) =>
                theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
            },
            '& .MuiAccordionSummary-content': {
              my: 0.5,
              alignItems: 'center',
              justifyContent: 'space-between',
            },
          }}
        >
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {t.shortcutsFixed}
          </Typography>
          <Chip
            size="small"
            label={t.shortcutsCount.replace('{count}', String(FIXED_BINDINGS.length))}
            sx={{ ml: 'auto', mr: 1, fontWeight: 500, fontSize: '0.75rem', height: 22 }}
          />
        </AccordionSummary>
        <AccordionDetails sx={{ p: 0 }}>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow
                  sx={{
                    bgcolor: (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(255, 255, 255, 0.02)'
                        : 'rgba(0, 0, 0, 0.01)',
                  }}
                >
                  <TableCell sx={{ fontWeight: 700 }}>{t.shortcutsActionColumn}</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 180 }} align="right">
                    {t.shortcutsKeyColumn}
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {FIXED_BINDINGS.map(([keyStr, labelKey]) => (
                  <TableRow key={keyStr}>
                    <TableCell>{t[labelKey]}</TableCell>
                    <TableCell align="right" sx={{ width: 180 }}>
                      <Chip
                        size="small"
                        label={keyStr.includes('_') ? formatKeyString(keyStr) : keyStr}
                        sx={{ fontWeight: 600 }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </AccordionDetails>
      </Accordion>

      {/* Category sections accordions */}
      {CATEGORY_SECTIONS.map(({ category, titleKey, rows }) => (
        <Accordion
          key={category}
          expanded={Boolean(expandedSections[category])}
          onChange={() => toggleSection(category)}
          variant="outlined"
          disableGutters
          sx={{
            borderRadius: '12px !important',
            mb: 1.5,
            overflow: 'hidden',
            borderColor: 'divider',
            '&:before': { display: 'none' },
          }}
        >
          <AccordionSummary
            expandIcon={<ExpandMore />}
            sx={{
              px: 2,
              py: 0.5,
              minHeight: 48,
              '&.Mui-expanded': { minHeight: 48 },
              bgcolor: (theme) =>
                theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.02)',
              '&:hover': {
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(255, 255, 255, 0.06)'
                    : 'rgba(0, 0, 0, 0.04)',
              },
              '& .MuiAccordionSummary-content': {
                my: 0.5,
                alignItems: 'center',
                justifyContent: 'space-between',
              },
            }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {t[titleKey]}
            </Typography>
            <Chip
              size="small"
              label={pickPlural(
                language,
                rows.length,
                t.shortcutsCountOne,
                t.shortcutsCount,
              ).replace('{count}', String(rows.length))}
              sx={{ ml: 'auto', mr: 1, fontWeight: 500, fontSize: '0.75rem', height: 22 }}
            />
          </AccordionSummary>
          <AccordionDetails sx={{ p: 0 }}>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow
                    sx={{
                      bgcolor: (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'rgba(255, 255, 255, 0.02)'
                          : 'rgba(0, 0, 0, 0.01)',
                    }}
                  >
                    <TableCell sx={{ fontWeight: 700 }}>{t.shortcutsActionColumn}</TableCell>
                    <TableCell sx={{ fontWeight: 700, width: 180 }} align="right">
                      {t.shortcutsKeyColumn}
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map(({ actionValue, labelKey, suffix }) => {
                    const isEditing =
                      editing?.category === category && editing?.actionValue === actionValue;
                    const currentKey = getShortcutFor(category, actionValue);

                    return (
                      <TableRow key={actionValue}>
                        <TableCell>{suffix ? `${t[labelKey]} ${suffix}` : t[labelKey]}</TableCell>
                        <TableCell align="right" sx={{ width: 180 }}>
                          {isEditing ? (
                            <TextField
                              autoFocus
                              size="small"
                              placeholder={t.shortcutsPressKey}
                              onKeyDown={(e) => handleKeyDown(e, category, actionValue)}
                              onBlur={() => setEditing(null)}
                              sx={{ width: 150 }}
                            />
                          ) : (
                            <Button
                              variant="outlined"
                              size="small"
                              onClick={() => {
                                setError(null);
                                setEditing({ category, actionValue });
                              }}
                              sx={{
                                textTransform: 'none',
                                borderRadius: '8px',
                                minWidth: 90,
                                opacity: currentKey ? 1 : 0.6,
                              }}
                            >
                              {currentKey ? formatKeyString(currentKey) : t.shortcutUnassigned}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </AccordionDetails>
        </Accordion>
      ))}
    </BaseDialog>
  );
}
