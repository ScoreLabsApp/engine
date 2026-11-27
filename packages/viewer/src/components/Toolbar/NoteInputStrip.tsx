import {
  ArrowPathIcon,
  CheckIcon,
  ChevronUpIcon,
  CommandLineIcon,
} from '@heroicons/react/24/outline';
import {
  Box,
  ButtonBase,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Theme,
  Tooltip,
  Typography,
} from '@mui/material';
import React, { useMemo, useState } from 'react';

import { useTranslation } from '../../contexts/LanguageContext';
import { PRESETS, getShortcutForPaletteItem, useShortcuts } from '../../contexts/ShortcutsContext';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { trackEditorAction, trackViewerEvent } from '../../services/analytics';
import { NoteInputToolbarProps } from './NoteInputToolbarProps';
import { PaletteToggleButton } from './PaletteButtons';
import { HeroIcon } from './ToolbarIcons';
import { PALETTE_SUBTLE_BG, engravedButtonStyle, paletteCellStateSx } from './ToolbarStyles';
import { ResolvedPaletteItem, resolveSubmenuItems } from './paletteResolver';

export interface NoteInputStripProps {
  toolbarProps: NoteInputToolbarProps & Record<string, unknown>;
  isPremium?: boolean;
  isFeaturePremium?: (id: string) => boolean;
  onPremiumAction?: (action: () => void, feature: string) => void;
}

const DURATION_IDS = [
  'longa',
  'breve',
  'whole',
  'half',
  'quarter',
  'eighth',
  'sixteenth',
  'thirtysecond',
  'sixtyfourth',
  '128th',
  '256th',
];

const CORE_TOOL_IDS = ['rest', 'dot1', 'tie', 'slur', 'flipDirection'];
const CORE_ACCIDENTAL_IDS = ['sharp', 'natural', 'flat'];

const VOICE_COLORS: Record<number, string> = {
  0: '#2563eb',
  1: '#16a34a',
  2: '#ea580c',
  3: '#9333ea',
};

const stripButtonSx = {
  ...engravedButtonStyle,
  ...(paletteCellStateSx as object),
  width: 30,
  minWidth: 30,
  height: 28,
  p: 0,
  borderRadius: '6px',
  border: '1px solid transparent',
  bgcolor: 'transparent',
  '&:hover': {
    bgcolor: 'action.hover',
    borderColor: 'divider',
  },
};

/**
 * MuseScore-style docked horizontal Note Input Strip.
 *
 * Keeps core note-entry controls (durations, rest, dot, tie, slur, flip,
 * accidentals, voices 1–4, Re-pitch mode, and shortcut preset switcher)
 * visible at the top of the score even while browsing other sidebar tabs.
 */
export const NoteInputStrip: React.FC<NoteInputStripProps> = ({
  toolbarProps,
  isPremium = false,
  isFeaturePremium,
  onPremiumAction,
}) => {
  const { t: rawT } = useTranslation();
  const t = rawT as unknown as Record<string, string>;
  const { activeProfile, setPreset } = useShortcuts();
  const { advancedPalette, hiddenPaletteButtons, toggleNoteInputStrip } = useWorkspace();
  const [presetAnchor, setPresetAnchor] = useState<HTMLElement | null>(null);

  const isMuseScorePreset = activeProfile.id === 'musescore';

  const resolveFiltered = (ids: string[]): ResolvedPaletteItem[] => {
    const resolved = resolveSubmenuItems(ids, toolbarProps, {
      advancedPalette,
      t,
      activeProfile,
    }).filter((item) => !hiddenPaletteButtons.has(item.id));

    return resolved.map((item) =>
      !isPremium && onPremiumAction && (item.isPremium || isFeaturePremium?.(item.id))
        ? {
            ...item,
            action: (e?: React.MouseEvent<HTMLElement>) =>
              onPremiumAction(() => item.action(e), item.title),
          }
        : item,
    );
  };

  // In MuseScore preset, order durations shortest → longest (left to right) to match 1–9 keys.
  const durationIds = useMemo(
    () => (isMuseScorePreset ? [...DURATION_IDS].reverse() : DURATION_IDS),
    [isMuseScorePreset],
  );

  const durationItems = resolveFiltered(durationIds);
  const toolItems = resolveFiltered(CORE_TOOL_IDS);
  const accidentalItems = resolveFiltered(CORE_ACCIDENTAL_IDS);

  const activeVoice = toolbarProps.activeVoice ?? 0;
  const isRepitchMode = !!toolbarProps.isRepitchMode;
  const repitchShortcut = getShortcutForPaletteItem(activeProfile, { id: 'repitchMode' });

  const renderItem = (item: ResolvedPaletteItem) => (
    <Box key={item.id} sx={{ width: 30, height: 28, flex: '0 0 auto' }}>
      <PaletteToggleButton
        value={(item.value as string) ?? item.id}
        analyticsLabel={`strip_${item.id}`}
        selected={item.isStateful && item.selected}
        disabled={item.disabled}
        onClick={(e) => {
          trackEditorAction(item.id, 'top_bar');
          item.action(e);
        }}
        title={item.disabled && item.disabledReason ? item.disabledReason : item.title}
        shortcut={item.disabled ? undefined : item.shortcut}
        label={item.icon ? undefined : item.label}
        icon={item.icon}
        isPremium={!isPremium && (!!item.isPremium || !!isFeaturePremium?.(item.id))}
        badgeInset
        sx={stripButtonSx}
      />
    </Box>
  );

  return (
    <Box
      role="toolbar"
      aria-label={t.quickNoteBar || 'Note input bar'}
      data-testid="note-input-strip"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        px: 1.5,
        height: 40,
        minHeight: 40,
        flexShrink: 0,
        borderBottom: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        overflowX: 'auto',
        overflowY: 'hidden',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
      }}
    >
      {/* Durations */}
      {durationItems.length > 0 && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}>
          {durationItems.map(renderItem)}
        </Box>
      )}

      {durationItems.length > 0 && toolItems.length > 0 && (
        <Divider orientation="vertical" flexItem sx={{ my: 1 }} />
      )}

      {/* Rest, Dot, Tie, Slur, Flip */}
      {toolItems.length > 0 && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}>
          {toolItems.map(renderItem)}
        </Box>
      )}

      {accidentalItems.length > 0 && (
        <>
          <Divider orientation="vertical" flexItem sx={{ my: 1 }} />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}>
            {accidentalItems.map(renderItem)}
          </Box>
        </>
      )}

      {/* Voices 1–4 */}
      {toolbarProps.onVoiceChange && (
        <>
          <Divider orientation="vertical" flexItem sx={{ my: 1 }} />
          <Box
            role="group"
            aria-label={t.voice || 'Voice'}
            sx={{ display: 'flex', alignItems: 'center', gap: 0.35, flexShrink: 0 }}
          >
            {[0, 1, 2, 3].map((v) => {
              const selected = activeVoice === v;
              const color = VOICE_COLORS[v];
              return (
                <Tooltip key={v} title={`${t.voice || 'Voice'} ${v + 1}`}>
                  <ButtonBase
                    aria-label={`${t.voice || 'Voice'} ${v + 1}`}
                    aria-pressed={selected}
                    data-analytics-label={`strip_voice_${v + 1}`}
                    onClick={() => {
                      trackEditorAction(`voice${v + 1}`, 'top_bar');
                      toolbarProps.onVoiceChange?.(v);
                    }}
                    sx={{
                      width: 24,
                      height: 24,
                      borderRadius: '6px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      color: selected ? '#fff' : color,
                      bgcolor: selected ? color : 'transparent',
                      border: '1px solid',
                      borderColor: selected ? color : 'divider',
                      transition: 'all 0.15s ease',
                      '&:hover': {
                        borderColor: color,
                        bgcolor: selected ? color : `${color}18`,
                      },
                    }}
                  >
                    {v + 1}
                  </ButtonBase>
                </Tooltip>
              );
            })}
          </Box>
        </>
      )}

      {/* Re-pitch mode toggle */}
      {toolbarProps.onToggleRepitchMode && (
        <>
          <Divider orientation="vertical" flexItem sx={{ my: 1 }} />
          <Tooltip
            title={
              repitchShortcut
                ? `${t.repitchModeTooltip || 'Re-pitch mode: overwrite pitches while keeping rhythm'} (${repitchShortcut})`
                : t.repitchModeTooltip || 'Re-pitch mode: overwrite pitches while keeping rhythm'
            }
          >
            <ButtonBase
              aria-pressed={isRepitchMode}
              data-analytics-label="strip_repitch_mode"
              onClick={() => {
                const next = !isRepitchMode;
                trackEditorAction('repitchMode', 'top_bar');
                toolbarProps.onToggleRepitchMode?.(next);
              }}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                height: 26,
                px: 0.9,
                borderRadius: '6px',
                border: '1px solid',
                borderColor: isRepitchMode ? 'primary.main' : 'divider',
                bgcolor: isRepitchMode
                  ? 'rgba(51, 168, 84, 0.14)'
                  : (theme: Theme) =>
                      theme.palette.mode === 'dark' ? 'action.hover' : PALETTE_SUBTLE_BG,
                color: isRepitchMode ? 'primary.main' : 'text.secondary',
                flexShrink: 0,
                transition: 'all 0.15s ease',
                '&:hover': {
                  borderColor: 'primary.main',
                  color: 'primary.main',
                },
              }}
            >
              <HeroIcon icon={ArrowPathIcon} sx={{ fontSize: 13 }} />
              <Typography
                variant="caption"
                sx={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  color: 'inherit',
                  lineHeight: 1,
                  whiteSpace: 'nowrap',
                }}
              >
                {t.repitchModeLabel || 'Re-pitch'}
              </Typography>
            </ButtonBase>
          </Tooltip>
        </>
      )}

      {/* Right-aligned shortcut preset pill + hide bar button */}
      <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
        <Tooltip title={t.shortcutPresetTooltip || 'Switch keyboard shortcut preset'}>
          <ButtonBase
            onClick={(e) => setPresetAnchor(e.currentTarget)}
            data-analytics-label="strip_shortcut_preset"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.45,
              height: 24,
              px: 0.85,
              borderRadius: '6px',
              border: '1px solid',
              borderColor: isMuseScorePreset ? 'primary.main' : 'divider',
              bgcolor: isMuseScorePreset ? 'rgba(51, 168, 84, 0.08)' : 'transparent',
              color: isMuseScorePreset ? 'primary.main' : 'text.secondary',
              '&:hover': {
                borderColor: 'primary.main',
                color: 'primary.main',
              },
            }}
          >
            <HeroIcon icon={CommandLineIcon} sx={{ fontSize: 13 }} />
            <Typography
              variant="caption"
              sx={{
                fontSize: '0.66rem',
                fontWeight: 700,
                color: 'inherit',
                lineHeight: 1,
                whiteSpace: 'nowrap',
              }}
            >
              {activeProfile.id === 'scorelabs' ? 'ScoreLabs' : activeProfile.name}
            </Typography>
          </ButtonBase>
        </Tooltip>

        <Menu
          anchorEl={presetAnchor}
          open={Boolean(presetAnchor)}
          onClose={() => setPresetAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          {PRESETS.map((preset) => {
            const selected = activeProfile.id === preset.id;
            return (
              <MenuItem
                key={preset.id}
                selected={selected}
                onClick={() => {
                  setPreset(preset.id);
                  trackViewerEvent('shortcut_preset_switch', { preset: preset.id });
                  setPresetAnchor(null);
                }}
                sx={{ fontSize: '0.78rem', gap: 1, minWidth: 170 }}
              >
                <Box sx={{ width: 14, display: 'flex', alignItems: 'center' }}>
                  {selected && (
                    <HeroIcon icon={CheckIcon} sx={{ fontSize: 14, color: 'primary.main' }} />
                  )}
                </Box>
                <span>{preset.name}</span>
              </MenuItem>
            );
          })}
          {toolbarProps.onShortcuts && (
            <>
              <Divider sx={{ my: 0.5 }} />
              <MenuItem
                onClick={() => {
                  setPresetAnchor(null);
                  toolbarProps.onShortcuts?.();
                }}
                sx={{ fontSize: '0.76rem', color: 'text.secondary' }}
              >
                {t.customizeShortcuts || 'Customize shortcuts…'}
              </MenuItem>
            </>
          )}
        </Menu>

        <Tooltip title={t.hideQuickNoteBar || 'Hide quick note bar'}>
          <IconButton
            size="small"
            aria-label={t.hideQuickNoteBar || 'Hide quick note bar'}
            data-analytics-label="hide_note_input_strip"
            onClick={() => {
              toggleNoteInputStrip();
              trackViewerEvent('note_input_strip_toggle', { visible: false });
            }}
            sx={{
              width: 24,
              height: 24,
              color: 'text.secondary',
              '&:hover': { color: 'text.primary', bgcolor: 'action.hover' },
            }}
          >
            <HeroIcon icon={ChevronUpIcon} sx={{ fontSize: 14 }} />
          </IconButton>
        </Tooltip>
      </Box>
    </Box>
  );
};
