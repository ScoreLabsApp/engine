import {
  ArrowDownward,
  ArrowUpward,
  AutoAwesome,
  Check,
  ChevronRight,
  ContentCopy,
  ContentCut,
  ContentPaste,
  DeleteOutline,
  DescriptionOutlined,
  EditOutlined,
  FastForward,
  FastRewind,
  HighlightAlt,
  InfoOutlined,
  LibraryMusic,
  MusicNote,
  Pause,
  Piano,
  PlayArrow,
  Repeat,
  RestartAlt,
  SelectAll,
  SettingsOutlined,
  Speed,
  Straighten,
  SwapHoriz,
  SwapVert,
  TextFields,
  Tune,
  ZoomIn,
  ZoomOut,
} from '@mui/icons-material';
import {
  Box,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  MenuList,
  Paper,
  Popper,
  SxProps,
  Theme,
  Typography,
  useTheme,
} from '@mui/material';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Accidental, Articulation, BarlineStyle, Duration, Dynamic } from '../../../models/types';
import { useTranslation } from '../../contexts/LanguageContext';
import { viewerTranslations } from '../../i18n/translations';
import { trackEditorAction } from '../../services/analytics';
import { AccidentalDisplayGlyphIcon, accidentalGlyphIcon } from '../Toolbar/MusicGlyphIcons';
import {
  AccentIcon,
  DoubleBarlineIcon,
  FermataIcon,
  FinalBarlineIcon,
  KeySignatureIcon,
  MarcatoIcon,
  MeasureAfterIcon,
  MeasureBeforeIcon,
  QuarterNoteDotIcon,
  RestDurationIcon,
  RestIcon,
  SingleBarlineIcon,
  SlurIcon,
  StaccatoIcon,
  TenutoIcon,
  TieIcon,
  TimeSignatureIcon,
  TrebleClefIcon,
  TripletIcon,
  getNoteIcon,
} from '../Toolbar/ToolbarIcons';
import { ContextMenuItemSpec, ScoreContextMenuProps } from './types';

const AccidentalIcon: React.FC<{ symbol: string; accidental: string; size?: number }> = ({
  symbol,
  accidental,
  size = 16,
}) => (
  <Box
    component="span"
    sx={{
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: 20,
      height: 20,
    }}
  >
    {accidentalGlyphIcon(
      accidental,
      <Box
        component="span"
        sx={{
          fontSize: size,
          fontWeight: 700,
          fontFamily: 'serif',
          lineHeight: 1,
          textAlign: 'center',
        }}
      >
        {symbol}
      </Box>,
    )}
  </Box>
);

const DynamicIcon: React.FC<{ text: string }> = ({ text }) => (
  <Box
    component="span"
    sx={{
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: 20,
      height: 20,
      fontFamily: 'serif',
      fontStyle: 'italic',
      fontWeight: 'bold',
      fontSize: text.length > 1 ? '0.8125rem' : '0.875rem',
      lineHeight: 1,
      letterSpacing: text.length > 1 ? '-0.05em' : 'normal',
    }}
  >
    {text}
  </Box>
);

const VoiceIcon: React.FC<{ voice: 1 | 2 }> = ({ voice }) => (
  <Box
    component="span"
    sx={{
      width: 18,
      height: 18,
      borderRadius: '50%',
      bgcolor: voice === 1 ? '#2563eb' : '#16a34a',
      color: '#ffffff',
      fontSize: '0.6875rem',
      fontWeight: 700,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      lineHeight: 1,
    }}
  >
    {voice}
  </Box>
);

export const ESTIMATED_MAIN_MENU_WIDTH = 250;
export const ESTIMATED_SUBMENU_WIDTH = 240;
export const VIEWPORT_PADDING = 16;
export const TOTAL_REQUIRED_MENU_WIDTH =
  ESTIMATED_MAIN_MENU_WIDTH + ESTIMATED_SUBMENU_WIDTH + VIEWPORT_PADDING;

export function ScoreContextMenu({
  contextMenu,
  onClose,
  actions,
}: ScoreContextMenuProps): React.JSX.Element | null {
  const theme = useTheme();
  const { t: contextT } = useTranslation();
  const t = contextT || viewerTranslations.en;
  const [activeSubmenuId, setActiveSubmenuId] = useState<string | null>(null);
  const [submenuAnchorEl, setSubmenuAnchorEl] = useState<HTMLElement | null>(null);
  const submenuTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const switchSubmenuTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isCoarseInteractionRef = useRef(false);

  const isTouchLikeInteraction = useCallback(() => {
    if (isCoarseInteractionRef.current) return true;
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: none)').matches
    );
  }, []);

  const clearSubmenuTimer = useCallback(() => {
    if (submenuTimerRef.current) {
      clearTimeout(submenuTimerRef.current);
      submenuTimerRef.current = null;
    }
    if (switchSubmenuTimerRef.current) {
      clearTimeout(switchSubmenuTimerRef.current);
      switchSubmenuTimerRef.current = null;
    }
  }, []);

  const handleSubmenuEnter = useCallback(
    (id: string, anchorEl: HTMLElement) => {
      if (isTouchLikeInteraction()) return;
      clearSubmenuTimer();
      if (activeSubmenuId === id) {
        return;
      }
      // If a submenu is already open, delay 120ms before switching so diagonal mouse
      // motion over adjacent menu items doesn't prematurely switch or close the submenu.
      if (activeSubmenuId) {
        switchSubmenuTimerRef.current = setTimeout(() => {
          setActiveSubmenuId(id);
          setSubmenuAnchorEl(anchorEl);
        }, 120);
      } else {
        setActiveSubmenuId(id);
        setSubmenuAnchorEl(anchorEl);
      }
    },
    [clearSubmenuTimer, activeSubmenuId, isTouchLikeInteraction],
  );

  const handleSubmenuLeave = useCallback(() => {
    if (isTouchLikeInteraction()) return;
    clearSubmenuTimer();
    submenuTimerRef.current = setTimeout(() => {
      setActiveSubmenuId(null);
      setSubmenuAnchorEl(null);
    }, 280);
  }, [clearSubmenuTimer, isTouchLikeInteraction]);

  const handleNonSubmenuItemEnter = useCallback(() => {
    if (isTouchLikeInteraction()) return;
    if (activeSubmenuId) {
      handleSubmenuLeave();
    }
  }, [activeSubmenuId, handleSubmenuLeave, isTouchLikeInteraction]);

  const handleParentClose = useCallback(() => {
    clearSubmenuTimer();
    setActiveSubmenuId(null);
    setSubmenuAnchorEl(null);
    onClose();
  }, [clearSubmenuTimer, onClose]);

  useEffect(() => {
    return () => {
      clearSubmenuTimer();
    };
  }, [clearSubmenuTimer]);

  const executeAction = useCallback(
    (actionId: string, actionFn?: () => void) => {
      trackEditorAction(actionId, 'context_menu', {
        target_type: contextMenu?.target.type,
      });
      handleParentClose();
      if (actionFn) {
        actionFn();
      }
    },
    [handleParentClose, contextMenu?.target.type],
  );

  const isDark = theme.palette.mode === 'dark';

  const menuPaperSx: SxProps<Theme> = useMemo(
    () => ({
      minWidth: 210,
      maxWidth: 320,
      p: 0.5,
      borderRadius: '10px',
      bgcolor: isDark ? '#1e293b' : '#ffffff',
      color: isDark ? '#f8fafc' : '#0f172a',
      border: isDark ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.08)',
      boxShadow: isDark
        ? '0 12px 32px -4px rgba(0, 0, 0, 0.6), 0 4px 8px -2px rgba(0, 0, 0, 0.4)'
        : '0 12px 32px -4px rgba(0, 0, 0, 0.12), 0 4px 8px -2px rgba(0, 0, 0, 0.05)',
      '& .MuiList-root': {
        py: 0,
      },
    }),
    [isDark],
  );

  const menuItemSx: SxProps<Theme> = useMemo(
    () => ({
      py: 0.6,
      px: 1.2,
      minBlockSize: 30,
      borderRadius: '6px',
      fontSize: '0.8125rem',
      fontWeight: 500,
      color: 'inherit',
      gap: 1,
      '@media (pointer: coarse)': {
        py: 0.9,
        px: 1.4,
        minBlockSize: 40,
        fontSize: '0.875rem',
      },
      '@media (prefers-reduced-motion: no-preference)': {
        transition: 'background-color 0.12s ease',
      },
      '@media (hover: hover)': {
        '&:hover': {
          bgcolor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
        },
      },
      '&.Mui-disabled': {
        opacity: 0.45,
      },
    }),
    [isDark],
  );

  const subMenuItems = useMemo(() => {
    if (!contextMenu) return [];

    const isEdit = actions.isEditMode ?? true;
    const target = contextMenu.target;

    // Build items depending on target
    const items: ContextMenuItemSpec[] = [];

    if (target.type === 'note') {
      if (isEdit) {
        // Duration Submenu
        items.push({
          id: 'duration',
          label: t.ctxDuration || 'Duration',
          icon: <MusicNote sx={{ fontSize: 18 }} />,
          subItems: [
            {
              id: 'dur-breve',
              label: t.breve || 'Double Whole Note',
              icon: getNoteIcon('breve'),
              onClick: () => actions.onDurationChange?.(Duration.Breve),
            },
            {
              id: 'dur-whole',
              label: t.whole || 'Whole Note',
              icon: getNoteIcon('whole'),
              shortcut: '1',
              onClick: () => actions.onDurationChange?.(Duration.Whole),
            },
            {
              id: 'dur-half',
              label: t.half || 'Half Note',
              icon: getNoteIcon('half'),
              shortcut: '2',
              onClick: () => actions.onDurationChange?.(Duration.Half),
            },
            {
              id: 'dur-quarter',
              label: t.quarter || 'Quarter Note',
              icon: getNoteIcon('quarter'),
              shortcut: '4',
              onClick: () => actions.onDurationChange?.(Duration.Quarter),
            },
            {
              id: 'dur-eighth',
              label: t.eighth || 'Eighth Note',
              icon: getNoteIcon('eighth'),
              shortcut: '8',
              onClick: () => actions.onDurationChange?.(Duration.Eighth),
            },
            {
              id: 'dur-16th',
              label: t.sixteenth || '16th Note',
              icon: getNoteIcon('sixteenth'),
              shortcut: '16',
              onClick: () => actions.onDurationChange?.(Duration.Sixteenth),
            },
            {
              id: 'dur-32nd',
              label: t['thirty-second'] || '32nd Note',
              icon: getNoteIcon('thirtysecond'),
              shortcut: '32',
              dividerAfter: true,
              onClick: () => actions.onDurationChange?.(Duration.ThirtySecond),
            },
            {
              id: 'dot-toggle',
              label: t.ctxToggleDot || 'Dotted',
              icon: <QuarterNoteDotIcon />,
              shortcut: '.',
              selected: Boolean(actions.dotCount && actions.dotCount > 0),
              onClick: () => actions.onDottedChange?.(actions.dotCount ? 0 : 1),
            },
            {
              id: 'convert-rest',
              label: t.ctxConvertToRest || 'Convert to rest',
              icon: <RestIcon sx={{ fontSize: 18 }} />,
              onClick: () => actions.onRestModeChange?.(true),
            },
            {
              id: 'tuplet-dialog',
              label: `${t.tuplet || 'Tuplet'}…`,
              icon: <TripletIcon sx={{ fontSize: 18 }} />,
              onClick: actions.onOpenTupletDialog,
            },
          ],
        });

        // Pitch & Accidentals Submenu
        items.push({
          id: 'pitch-accidentals',
          label: t.ctxPitchAndAccidentals || 'Pitch & Accidentals',
          icon: <Tune sx={{ fontSize: 18 }} />,
          subItems: [
            {
              id: 'acc-sharp',
              label: t.sharp || 'Sharp (♯)',
              icon: <AccidentalIcon symbol="♯" accidental="sharp" />,
              shortcut: '+',
              onClick: () => actions.onAccidentalChange?.(Accidental.Sharp),
            },
            {
              id: 'acc-flat',
              label: t.flat || 'Flat (♭)',
              icon: <AccidentalIcon symbol="♭" accidental="flat" />,
              shortcut: '-',
              onClick: () => actions.onAccidentalChange?.(Accidental.Flat),
            },
            {
              id: 'acc-natural',
              label: t.natural || 'Natural (♮)',
              icon: <AccidentalIcon symbol="♮" accidental="natural" />,
              shortcut: '=',
              onClick: () => actions.onAccidentalChange?.(Accidental.Natural),
            },
            {
              id: 'acc-double-sharp',
              label: t['double-sharp'] || 'Double Sharp (𝄪)',
              icon: <AccidentalIcon symbol="𝄪" accidental="double-sharp" />,
              onClick: () => actions.onAccidentalChange?.(Accidental.DoubleSharp),
            },
            {
              id: 'acc-double-flat',
              label: t['double-flat'] || 'Double Flat (𝄫)',
              icon: <AccidentalIcon symbol="𝄫" accidental="double-flat" />,
              onClick: () => actions.onAccidentalChange?.(Accidental.DoubleFlat),
            },
            {
              id: 'acc-triple-sharp',
              label: t['triple-sharp'] || 'Triple Sharp (♯𝄪)',
              icon: <AccidentalIcon symbol="♯𝄪" accidental="triple-sharp" size={13} />,
              onClick: () => actions.onAccidentalChange?.(Accidental.TripleSharp),
            },
            {
              id: 'acc-triple-flat',
              label: t['triple-flat'] || 'Triple Flat (♭𝄫)',
              icon: <AccidentalIcon symbol="♭𝄫" accidental="triple-flat" size={13} />,
              dividerAfter: true,
              onClick: () => actions.onAccidentalChange?.(Accidental.TripleFlat),
            },
            {
              id: 'enharmonic',
              label: t.ctxEnharmonic || 'Enharmonic spelling',
              icon: (
                <AccidentalDisplayGlyphIcon
                  kind="enharmonic"
                  fallback={<Box sx={{ fontSize: 13, fontWeight: 700, lineHeight: 1 }}>♯/♭</Box>}
                />
              ),
              shortcut: 'J',
              onClick: actions.onEnharmonic,
            },
            {
              id: 'octave-up',
              label: t.ctxOctaveUp || 'Octave up',
              icon: <ArrowUpward sx={{ fontSize: 18 }} />,
              shortcut: 'Alt+↑',
              onClick: () => actions.onOctaveShift?.(12),
            },
            {
              id: 'octave-down',
              label: t.ctxOctaveDown || 'Octave down',
              icon: <ArrowDownward sx={{ fontSize: 18 }} />,
              shortcut: 'Alt+↓',
              onClick: () => actions.onOctaveShift?.(-12),
            },
            {
              id: 'transpose',
              label: `${t.transpose || 'Transpose'}…`,
              icon: <SwapVert sx={{ fontSize: 18 }} />,
              shortcut: 'T',
              onClick: actions.onTranspose,
            },
          ],
        });

        // Articulations & Dynamics Submenu
        items.push({
          id: 'articulations-dynamics',
          label: t.ctxArticulationsAndDynamics || 'Articulations & Dynamics',
          icon: <Speed sx={{ fontSize: 18 }} />,
          subItems: [
            {
              id: 'art-staccato',
              label: t.staccato || 'Staccato',
              icon: <StaccatoIcon sx={{ fontSize: 18 }} />,
              onClick: () => actions.onArticulationChange?.(Articulation.Staccato),
            },
            {
              id: 'art-accent',
              label: t.accent || 'Accent',
              icon: <AccentIcon sx={{ fontSize: 18 }} />,
              onClick: () => actions.onArticulationChange?.(Articulation.Accent),
            },
            {
              id: 'art-tenuto',
              label: t.tenuto || 'Tenuto',
              icon: <TenutoIcon sx={{ fontSize: 18 }} />,
              onClick: () => actions.onArticulationChange?.(Articulation.Tenuto),
            },
            {
              id: 'art-marcato',
              label: t.marcato || 'Marcato',
              icon: <MarcatoIcon sx={{ fontSize: 18 }} />,
              onClick: () => actions.onArticulationChange?.(Articulation.Marcato),
            },
            {
              id: 'art-fermata',
              label: t.fermata || 'Fermata',
              icon: <FermataIcon sx={{ fontSize: 18 }} />,
              dividerAfter: true,
              onClick: actions.onFermataChange,
            },
            {
              id: 'dyn-pp',
              label: 'pp',
              icon: <DynamicIcon text="pp" />,
              onClick: () => actions.onDynamicChange?.(Dynamic.PP),
            },
            {
              id: 'dyn-p',
              label: 'p',
              icon: <DynamicIcon text="p" />,
              onClick: () => actions.onDynamicChange?.(Dynamic.P),
            },
            {
              id: 'dyn-mp',
              label: 'mp',
              icon: <DynamicIcon text="mp" />,
              onClick: () => actions.onDynamicChange?.(Dynamic.MP),
            },
            {
              id: 'dyn-mf',
              label: 'mf',
              icon: <DynamicIcon text="mf" />,
              onClick: () => actions.onDynamicChange?.(Dynamic.MF),
            },
            {
              id: 'dyn-f',
              label: 'f',
              icon: <DynamicIcon text="f" />,
              onClick: () => actions.onDynamicChange?.(Dynamic.F),
            },
            {
              id: 'dyn-ff',
              label: 'ff',
              icon: <DynamicIcon text="ff" />,
              onClick: () => actions.onDynamicChange?.(Dynamic.FF),
            },
          ],
        });

        // Voice & Layout Submenu
        items.push({
          id: 'voice-layout',
          label: t.ctxVoiceAndLayout || 'Voice & Layout',
          icon: <Straighten sx={{ fontSize: 18 }} />,
          dividerAfter: true,
          subItems: [
            {
              id: 'voice-1',
              label: t.ctxVoice1 || 'Voice 1',
              icon: <VoiceIcon voice={1} />,
              selected: actions.activeVoice === 0,
              onClick: () => actions.onVoiceChange?.(0),
            },
            {
              id: 'voice-2',
              label: t.ctxVoice2 || 'Voice 2',
              icon: <VoiceIcon voice={2} />,
              selected: actions.activeVoice === 1,
              dividerAfter: true,
              onClick: () => actions.onVoiceChange?.(1),
            },
            {
              id: 'stem-auto',
              label: t.ctxStemAuto || 'Stem: Auto',
              icon: <SwapVert sx={{ fontSize: 18 }} />,
              selected: !actions.selectedStemDirection,
              onClick: () => actions.onStemDirectionChange?.(null),
            },
            {
              id: 'stem-up',
              label: t.ctxStemUp || 'Stem: Up',
              icon: <ArrowUpward sx={{ fontSize: 18 }} />,
              selected: actions.selectedStemDirection === 'up',
              onClick: () => actions.onStemDirectionChange?.('up'),
            },
            {
              id: 'stem-down',
              label: t.ctxStemDown || 'Stem: Down',
              icon: <ArrowDownward sx={{ fontSize: 18 }} />,
              selected: actions.selectedStemDirection === 'down',
              dividerAfter: true,
              onClick: () => actions.onStemDirectionChange?.('down'),
            },
            {
              id: 'tie',
              label: t.markingTie || 'Tie Note',
              icon: <TieIcon sx={{ fontSize: 18 }} />,
              shortcut: 'Shift+T',
              selected: Boolean(actions.isTied),
              onClick: () => actions.onTieChange?.(!actions.isTied),
            },
            {
              id: 'slur',
              label: t.markingSlur || 'Slur Note',
              icon: <SlurIcon sx={{ fontSize: 18 }} />,
              shortcut: 'S',
              selected: Boolean(actions.isSlurred),
              onClick: () => actions.onSlurChange?.(!actions.isSlurred),
            },
            {
              id: 'chord-symbol',
              label: t.markingChordSymbol || 'Chord Symbol',
              icon: <Piano sx={{ fontSize: 18 }} />,
              shortcut: 'Cmd+K',
              onClick: actions.onAddChordSymbol,
            },
            {
              id: 'lyrics',
              label: t.markingLyric || 'Lyrics',
              icon: <TextFields sx={{ fontSize: 18 }} />,
              shortcut: 'Cmd+L',
              onClick: actions.onAddLyrics,
            },
          ],
        });
      }

      // Clipboard & Deletion
      items.push({
        id: 'cut',
        label: t.cut || 'Cut',
        icon: <ContentCut sx={{ fontSize: 18 }} />,
        shortcut: 'Cmd+X',
        disabled: !isEdit,
        onClick: actions.onCut,
      });
      items.push({
        id: 'copy',
        label: t.copy || 'Copy',
        icon: <ContentCopy sx={{ fontSize: 18 }} />,
        shortcut: 'Cmd+C',
        onClick: actions.onCopy,
      });
      items.push({
        id: 'paste',
        label: t.paste || 'Paste',
        icon: <ContentPaste sx={{ fontSize: 18 }} />,
        shortcut: 'Cmd+V',
        disabled: !isEdit || !actions.hasClipboardContent,
        onClick: actions.onPaste,
      });
      items.push({
        id: 'repeat',
        label: t.ctxDuplicate || 'Duplicate',
        icon: <Repeat sx={{ fontSize: 18 }} />,
        shortcut: 'R',
        disabled: !isEdit,
        dividerAfter: true,
        onClick: actions.onRepeatSelection,
      });
      items.push({
        id: 'delete',
        label: t.delete || 'Delete',
        icon: <DeleteOutline sx={{ fontSize: 18 }} />,
        shortcut: 'Del',
        disabled: !isEdit,
        onClick: actions.onDelete,
      });
    } else if (target.type === 'rest') {
      if (isEdit) {
        items.push({
          id: 'duration',
          label: t.ctxDuration || 'Duration',
          icon: <MusicNote sx={{ fontSize: 18 }} />,
          subItems: [
            {
              id: 'dur-breve',
              label: t.breve || 'Double Whole Rest',
              icon: <RestDurationIcon duration={Duration.Breve} sx={{ fontSize: 18 }} />,
              onClick: () => actions.onDurationChange?.(Duration.Breve),
            },
            {
              id: 'dur-whole',
              label: t.whole || 'Whole Rest',
              icon: <RestDurationIcon duration={Duration.Whole} sx={{ fontSize: 18 }} />,
              shortcut: '1',
              onClick: () => actions.onDurationChange?.(Duration.Whole),
            },
            {
              id: 'dur-half',
              label: t.half || 'Half Rest',
              icon: <RestDurationIcon duration={Duration.Half} sx={{ fontSize: 18 }} />,
              shortcut: '2',
              onClick: () => actions.onDurationChange?.(Duration.Half),
            },
            {
              id: 'dur-quarter',
              label: t.quarter || 'Quarter Rest',
              icon: <RestDurationIcon duration={Duration.Quarter} sx={{ fontSize: 18 }} />,
              shortcut: '4',
              onClick: () => actions.onDurationChange?.(Duration.Quarter),
            },
            {
              id: 'dur-eighth',
              label: t.eighth || 'Eighth Rest',
              icon: <RestDurationIcon duration={Duration.Eighth} sx={{ fontSize: 18 }} />,
              shortcut: '8',
              onClick: () => actions.onDurationChange?.(Duration.Eighth),
            },
            {
              id: 'dur-16th',
              label: t.sixteenth || '16th Rest',
              icon: <RestDurationIcon duration={Duration.Sixteenth} sx={{ fontSize: 18 }} />,
              shortcut: '16',
              onClick: () => actions.onDurationChange?.(Duration.Sixteenth),
            },
            {
              id: 'dur-32nd',
              label: t['thirty-second'] || '32nd Rest',
              icon: <RestDurationIcon duration={Duration.ThirtySecond} sx={{ fontSize: 18 }} />,
              shortcut: '32',
              dividerAfter: true,
              onClick: () => actions.onDurationChange?.(Duration.ThirtySecond),
            },
            {
              id: 'dot-toggle',
              label: t.ctxToggleDot || 'Dotted',
              icon: <QuarterNoteDotIcon />,
              shortcut: '.',
              selected: Boolean(actions.dotCount && actions.dotCount > 0),
              onClick: () => actions.onDottedChange?.(actions.dotCount ? 0 : 1),
            },
          ],
        });

        items.push({
          id: 'convert-note',
          label: t.ctxConvertToNote || 'Convert to note',
          icon: <MusicNote sx={{ fontSize: 18 }} />,
          onClick: () => actions.onRestModeChange?.(false),
        });

        items.push({
          id: 'voice',
          label: t.ctxVoiceAndLayout || 'Voice',
          icon: <Straighten sx={{ fontSize: 18 }} />,
          dividerAfter: true,
          subItems: [
            {
              id: 'voice-1',
              label: t.ctxVoice1 || 'Voice 1',
              icon: <VoiceIcon voice={1} />,
              selected: actions.activeVoice === 0,
              onClick: () => actions.onVoiceChange?.(0),
            },
            {
              id: 'voice-2',
              label: t.ctxVoice2 || 'Voice 2',
              icon: <VoiceIcon voice={2} />,
              selected: actions.activeVoice === 1,
              onClick: () => actions.onVoiceChange?.(1),
            },
          ],
        });
      }

      items.push({
        id: 'paste',
        label: t.paste || 'Paste',
        icon: <ContentPaste sx={{ fontSize: 18 }} />,
        shortcut: 'Cmd+V',
        disabled: !isEdit || !actions.hasClipboardContent,
        onClick: actions.onPaste,
      });
      items.push({
        id: 'delete',
        label: t.delete || 'Delete',
        icon: <DeleteOutline sx={{ fontSize: 18 }} />,
        shortcut: 'Del',
        disabled: !isEdit,
        onClick: actions.onDelete,
      });
    } else if (target.type === 'range') {
      if (isEdit) {
        items.push({
          id: 'slur',
          label: t.markingSlur || 'Slur Selection',
          icon: <SlurIcon sx={{ fontSize: 18 }} />,
          shortcut: 'S',
          onClick: () => actions.onSlurChange?.(true),
        });
        items.push({
          id: 'tuplet-dialog',
          label: `${t.tuplet || 'Create Tuplet'}…`,
          icon: <TripletIcon sx={{ fontSize: 18 }} />,
          onClick: actions.onOpenTupletDialog,
        });
        items.push({
          id: 'transpose',
          label: `${t.transpose || 'Transpose Selection'}…`,
          icon: <SwapVert sx={{ fontSize: 18 }} />,
          shortcut: 'T',
          onClick: actions.onTranspose,
        });
        items.push({
          id: 'harmonize',
          label: t.ctxHarmonizeAI || 'Harmonize (AI)',
          icon: <AutoAwesome sx={{ fontSize: 18, color: '#3b82f6' }} />,
          dividerAfter: true,
          onClick: actions.onHarmonize,
        });
      }

      items.push({
        id: 'cut',
        label: t.cut || 'Cut',
        icon: <ContentCut sx={{ fontSize: 18 }} />,
        shortcut: 'Cmd+X',
        disabled: !isEdit,
        onClick: actions.onCut,
      });
      items.push({
        id: 'copy',
        label: t.copy || 'Copy',
        icon: <ContentCopy sx={{ fontSize: 18 }} />,
        shortcut: 'Cmd+C',
        onClick: actions.onCopy,
      });

      if (isEdit) {
        items.push({
          id: 'paste-variants',
          label: t.ctxPasteVariants || 'Paste variants',
          icon: <ContentPaste sx={{ fontSize: 18 }} />,
          subItems: [
            {
              id: 'paste-normal',
              label: t.paste || 'Paste',
              icon: <ContentPaste sx={{ fontSize: 18 }} />,
              shortcut: 'Cmd+V',
              disabled: !actions.hasClipboardContent,
              onClick: actions.onPaste,
            },
            {
              id: 'paste-double',
              label: t.pasteDouble || 'Paste Double Duration',
              icon: <FastForward sx={{ fontSize: 18 }} />,
              disabled: !actions.hasClipboardContent,
              onClick: actions.onPasteDouble,
            },
            {
              id: 'paste-half',
              label: t.pasteHalf || 'Paste Half Duration',
              icon: <FastRewind sx={{ fontSize: 18 }} />,
              disabled: !actions.hasClipboardContent,
              onClick: actions.onPasteHalf,
            },
            {
              id: 'swap-clipboard',
              label: t.swapClipboard || 'Swap with Clipboard',
              icon: <SwapHoriz sx={{ fontSize: 18 }} />,
              disabled: !actions.hasClipboardContent,
              onClick: actions.onSwapClipboard,
            },
          ],
        });
        items.push({
          id: 'repeat',
          label: t.ctxDuplicate || 'Duplicate Selection',
          icon: <Repeat sx={{ fontSize: 18 }} />,
          shortcut: 'R',
          dividerAfter: true,
          onClick: actions.onRepeatSelection,
        });
      }

      items.push({
        id: 'delete',
        label: t.delete || 'Delete Selection',
        icon: <DeleteOutline sx={{ fontSize: 18 }} />,
        shortcut: 'Del',
        disabled: !isEdit,
        onClick: actions.onDelete,
      });
    } else if (target.type === 'measures') {
      items.push({
        id: 'play-from-here',
        label: t.ctxPlayFromHere || 'Play from this measure',
        icon: <PlayArrow sx={{ fontSize: 18, color: '#2e934a' }} />,
        dividerAfter: Boolean(isEdit),
        onClick: () => actions.onPlay?.(target.measureIndex),
      });

      if (isEdit) {
        items.push({
          id: 'add-measure-before',
          label: t.addMeasureBefore || 'Add Measure Before',
          icon: <MeasureBeforeIcon sx={{ fontSize: 18 }} />,
          onClick: actions.onAddMeasureBefore,
        });
        items.push({
          id: 'add-measure-after',
          label: t.addMeasureAfter || 'Add Measure After',
          icon: <MeasureAfterIcon sx={{ fontSize: 18 }} />,
          dividerAfter: true,
          onClick: actions.onAddMeasureAfter,
        });

        items.push({
          id: 'time-sig',
          label: `${t.timeSigTooltip?.split('(')[0]?.trim() || 'Time Signature'}…`,
          icon: <TimeSignatureIcon sx={{ fontSize: 18 }} />,
          onClick: actions.onAddTimeSignature,
        });
        items.push({
          id: 'key-sig',
          label: `${t.keySigTooltip?.split('(')[0]?.trim() || 'Key Signature'}…`,
          icon: <KeySignatureIcon sx={{ fontSize: 18 }} />,
          onClick: actions.onAddKeySignature,
        });
        items.push({
          id: 'clef',
          label: `${t.clefTooltip?.split('(')[0]?.trim() || 'Clef'}…`,
          icon: <TrebleClefIcon sx={{ fontSize: 18 }} />,
          onClick: actions.onAddClef,
        });

        items.push({
          id: 'barline',
          label: t.ctxBarline || 'Barline style',
          icon: <SingleBarlineIcon sx={{ fontSize: 18 }} />,
          subItems: [
            {
              id: 'bar-regular',
              label: t.ctxBarlineSingle || 'Normal',
              icon: <SingleBarlineIcon sx={{ fontSize: 18 }} />,
              onClick: () => actions.onSetBarlineStyle?.(BarlineStyle.Regular),
            },
            {
              id: 'bar-double',
              label: t.ctxBarlineDouble || 'Double',
              icon: <DoubleBarlineIcon sx={{ fontSize: 18 }} />,
              onClick: () => actions.onSetBarlineStyle?.(BarlineStyle.Double),
            },
            {
              id: 'bar-final',
              label: t.ctxBarlineFinal || 'Final',
              icon: <FinalBarlineIcon sx={{ fontSize: 18 }} />,
              onClick: () => actions.onSetBarlineStyle?.(BarlineStyle.Final),
            },
          ],
        });

        items.push({
          id: 'tempo',
          label: `${t.tempoTooltip || 'Tempo'}…`,
          icon: <Speed sx={{ fontSize: 18 }} />,
          dividerAfter: true,
          onClick: actions.onAddTempo,
        });

        items.push({
          id: 'harmonize-measure',
          label: t.ctxHarmonizeAI || 'Harmonize Measure (AI)',
          icon: <AutoAwesome sx={{ fontSize: 18, color: '#3b82f6' }} />,
          onClick: actions.onHarmonize,
        });
        items.push({
          id: 'chordify',
          label: t.ctxChordify || 'Chordify',
          icon: <Piano sx={{ fontSize: 18 }} />,
          dividerAfter: true,
          onClick: actions.onChordify,
        });

        items.push({
          id: 'cut-measure',
          label: t.cut || 'Cut',
          icon: <ContentCut sx={{ fontSize: 18 }} />,
          shortcut: 'Cmd+X',
          onClick: actions.onCut,
        });
        items.push({
          id: 'copy-measure',
          label: t.copy || 'Copy',
          icon: <ContentCopy sx={{ fontSize: 18 }} />,
          shortcut: 'Cmd+C',
          onClick: actions.onCopy,
        });
        items.push({
          id: 'paste-measure',
          label: t.paste || 'Paste',
          icon: <ContentPaste sx={{ fontSize: 18 }} />,
          shortcut: 'Cmd+V',
          disabled: !actions.hasClipboardContent,
          onClick: actions.onPaste,
        });
        items.push({
          id: 'repeat-measure',
          label: t.ctxDuplicate || 'Duplicate',
          icon: <Repeat sx={{ fontSize: 18 }} />,
          shortcut: 'R',
          dividerAfter: true,
          onClick: actions.onRepeatSelection,
        });

        items.push({
          id: 'select-measure',
          label: t.ctxSelectMeasure || 'Select Measure',
          icon: <HighlightAlt sx={{ fontSize: 18 }} />,
          onClick: () => actions.onSelectMeasure?.(target.measureIndex),
        });
        items.push({
          id: 'delete-measure',
          label: t.removeMeasure || 'Delete Measure',
          icon: <DeleteOutline sx={{ fontSize: 18 }} />,
          onClick: actions.onRemoveMeasure,
        });
      }
    } else if (target.type === 'marking') {
      if (actions.canEditMarking) {
        items.push({
          id: 'edit-marking',
          label: t.ctxEditMarking || 'Edit marking…',
          icon: <EditOutlined sx={{ fontSize: 18 }} />,
          onClick: actions.onEditMarking,
        });
      }
      items.push({
        id: 'delete-marking',
        label: t.ctxDeleteMarking || 'Delete marking',
        icon: <DeleteOutline sx={{ fontSize: 18 }} />,
        shortcut: 'Del',
        disabled: !isEdit,
        onClick: actions.onDeleteMarking,
      });
    } else {
      // Blank score canvas
      items.push({
        id: 'play-pause',
        label: actions.isPlaying ? t.pause || 'Pause' : t.play || 'Play',
        icon: actions.isPlaying ? (
          <Pause sx={{ fontSize: 18 }} />
        ) : (
          <PlayArrow sx={{ fontSize: 18, color: '#2e934a' }} />
        ),
        shortcut: 'Space',
        onClick: actions.isPlaying ? actions.onPause : () => actions.onPlay?.(),
      });
      items.push({
        id: 'paste',
        label: t.paste || 'Paste',
        icon: <ContentPaste sx={{ fontSize: 18 }} />,
        shortcut: 'Cmd+V',
        disabled: !isEdit || !actions.hasClipboardContent,
        onClick: actions.onPaste,
      });
      items.push({
        id: 'select-all',
        label: t.selectAll || 'Select All',
        icon: <SelectAll sx={{ fontSize: 18 }} />,
        shortcut: 'Cmd+A',
        dividerAfter: true,
        onClick: actions.onSelectAll,
      });

      items.push({
        id: 'score-info',
        label: `${t.editScoreInfo || 'Score Info'}…`,
        icon: <InfoOutlined sx={{ fontSize: 18 }} />,
        onClick: actions.onScoreInfo,
      });
      items.push({
        id: 'instruments',
        label: `${t.instruments || 'Instruments & Parts'}…`,
        icon: <LibraryMusic sx={{ fontSize: 18 }} />,
        onClick: actions.onInstruments,
      });
      items.push({
        id: 'page-setup',
        label: `${t.pageSetup || 'Page Setup'}…`,
        icon: <DescriptionOutlined sx={{ fontSize: 18 }} />,
        onClick: actions.onPageSetup,
      });
      items.push({
        id: 'score-layout',
        label: `${t.scoreLayout || 'Score Layout'}…`,
        icon: <SettingsOutlined sx={{ fontSize: 18 }} />,
        dividerAfter: true,
        onClick: actions.onScoreLayout,
      });

      items.push({
        id: 'zoom',
        label: t.zoomLevel || 'Zoom',
        icon: <ZoomIn sx={{ fontSize: 18 }} />,
        subItems: [
          {
            id: 'zoom-in',
            label: t.zoomIn || 'Zoom In',
            icon: <ZoomIn sx={{ fontSize: 18 }} />,
            onClick: actions.onZoomIn,
          },
          {
            id: 'zoom-out',
            label: t.zoomOut || 'Zoom Out',
            icon: <ZoomOut sx={{ fontSize: 18 }} />,
            onClick: actions.onZoomOut,
          },
          {
            id: 'zoom-reset',
            label: t.resetView || 'Reset Zoom',
            icon: <RestartAlt sx={{ fontSize: 18 }} />,
            onClick: actions.onResetZoom,
          },
        ],
      });

      if (!isEdit && actions.onToggleEditMode) {
        items.push({
          id: 'enter-edit-mode',
          label: t.ctxEnterEditMode || 'Edit Score',
          icon: <EditOutlined sx={{ fontSize: 18, color: 'primary.main' }} />,
          onClick: actions.onToggleEditMode,
        });
      }
    }

    return items;
  }, [contextMenu, actions, t]);

  const activeSubmenuSpec = useMemo(
    () => subMenuItems.find((i) => i.id === activeSubmenuId),
    [subMenuItems, activeSubmenuId],
  );

  const anchorPosition = useMemo(() => {
    if (!contextMenu) return undefined;
    const { x, y } = contextMenu.position;
    const windowWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;

    let left = x;

    // If the click is too close to the right edge, submenus won't fit to the right of the main menu.
    // Shift the main menu to the left so that both the main menu and its submenus fit comfortably.
    if (x + TOTAL_REQUIRED_MENU_WIDTH > windowWidth) {
      left = Math.max(VIEWPORT_PADDING, windowWidth - TOTAL_REQUIRED_MENU_WIDTH);
      left = Math.min(left, x);
    }

    return {
      top: y,
      left,
    };
  }, [contextMenu]);

  if (!contextMenu) return null;

  return (
    <>
      <Menu
        open={Boolean(contextMenu)}
        onClose={handleParentClose}
        anchorReference="anchorPosition"
        anchorPosition={anchorPosition}
        slotProps={{
          paper: {
            sx: menuPaperSx,
            onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
              isCoarseInteractionRef.current = e.pointerType === 'touch' || e.pointerType === 'pen';
            },
            onMouseEnter: clearSubmenuTimer,
            onMouseLeave: handleSubmenuLeave,
          },
          list: {
            'data-analytics-context': 'context_menu',
          } as Record<string, string>,
        }}
      >
        {subMenuItems.flatMap((item, index, arr) => {
          const hasChildren = Boolean(item.subItems && item.subItems.length > 0);
          const isSubmenuOpen = activeSubmenuId === item.id;
          const isLastItem = index === arr.length - 1;

          const node = (
            <MenuItem
              key={item.id}
              data-analytics-label={item.id}
              sx={menuItemSx}
              disabled={item.disabled}
              selected={item.selected || isSubmenuOpen}
              onPointerDown={(e) => {
                isCoarseInteractionRef.current =
                  e.pointerType === 'touch' || e.pointerType === 'pen';
              }}
              onMouseEnter={(e) => {
                if (hasChildren) {
                  handleSubmenuEnter(item.id, e.currentTarget);
                } else {
                  handleNonSubmenuItemEnter();
                }
              }}
              onClick={(e) => {
                if (hasChildren) {
                  clearSubmenuTimer();
                  if (isTouchLikeInteraction() && activeSubmenuId === item.id) {
                    setActiveSubmenuId(null);
                    setSubmenuAnchorEl(null);
                  } else {
                    setActiveSubmenuId(item.id);
                    setSubmenuAnchorEl(e.currentTarget);
                  }
                } else if (item.onClick) {
                  executeAction(item.id, item.onClick);
                }
              }}
            >
              {item.icon && (
                <ListItemIcon sx={{ minWidth: 26, color: 'inherit' }}>{item.icon}</ListItemIcon>
              )}
              {item.selected && !item.icon && (
                <ListItemIcon sx={{ minWidth: 26, color: 'primary.main' }}>
                  <Check sx={{ fontSize: 16 }} />
                </ListItemIcon>
              )}
              <ListItemText
                primary={item.label}
                primaryTypographyProps={{
                  fontSize: 'inherit',
                  fontWeight: item.selected ? 600 : 'inherit',
                }}
              />
              {item.selected && item.icon && !hasChildren && (
                <Check
                  sx={{
                    fontSize: 16,
                    ml: 'auto',
                    mr: item.shortcut ? 1 : 0,
                    color: 'primary.main',
                    flexShrink: 0,
                  }}
                />
              )}
              {item.shortcut && (
                <Typography
                  variant="caption"
                  sx={{
                    ml: 'auto',
                    pl: 2,
                    fontFamily: 'monospace',
                    fontSize: '0.6875rem',
                    fontWeight: 600,
                    opacity: 0.6,
                    letterSpacing: '0.04em',
                  }}
                >
                  {item.shortcut}
                </Typography>
              )}
              {hasChildren && (
                <ChevronRight
                  sx={{
                    fontSize: 16,
                    ml: 'auto',
                    color: 'text.secondary',
                    opacity: 0.7,
                  }}
                />
              )}
            </MenuItem>
          );

          if (item.dividerAfter && !isLastItem) {
            return [
              node,
              <Divider key={`div-${item.id}`} sx={{ my: 0.5, opacity: isDark ? 0.2 : 0.6 }} />,
            ];
          }
          return [node];
        })}
      </Menu>

      {/* Child Submenu */}
      {activeSubmenuSpec && activeSubmenuSpec.subItems && (
        <Popper
          open={Boolean(activeSubmenuId && submenuAnchorEl)}
          anchorEl={submenuAnchorEl}
          placement="right-start"
          style={{ zIndex: 1350 }}
          modifiers={[
            {
              name: 'offset',
              options: {
                offset: [-4, -4],
              },
            },
            {
              name: 'flip',
              options: {
                fallbackPlacements: ['left-start', 'right-end', 'left-end'],
              },
            },
            {
              name: 'preventOverflow',
              options: {
                boundary: 'viewport',
                padding: 8,
              },
            },
          ]}
        >
          <Paper
            sx={menuPaperSx}
            data-analytics-context="context_menu"
            onMouseEnter={clearSubmenuTimer}
            onMouseLeave={handleSubmenuLeave}
          >
            <MenuList sx={{ py: 0 }}>
              {activeSubmenuSpec.subItems.flatMap((subItem, index, arr) => {
                const isLastSubItem = index === arr.length - 1;
                const subNode = (
                  <MenuItem
                    key={subItem.id}
                    data-analytics-label={subItem.id}
                    sx={menuItemSx}
                    disabled={subItem.disabled}
                    selected={subItem.selected}
                    onClick={() => executeAction(subItem.id, subItem.onClick)}
                  >
                    {subItem.icon && (
                      <ListItemIcon sx={{ minWidth: 26, color: 'inherit' }}>
                        {subItem.icon}
                      </ListItemIcon>
                    )}
                    {subItem.selected && !subItem.icon && (
                      <ListItemIcon sx={{ minWidth: 26, color: 'primary.main' }}>
                        <Check sx={{ fontSize: 16 }} />
                      </ListItemIcon>
                    )}
                    <ListItemText
                      primary={subItem.label}
                      primaryTypographyProps={{
                        fontSize: 'inherit',
                        fontWeight: subItem.selected ? 600 : 'inherit',
                      }}
                    />
                    {subItem.selected && subItem.icon && (
                      <Check
                        sx={{
                          fontSize: 16,
                          ml: 'auto',
                          mr: subItem.shortcut ? 1 : 0,
                          color: 'primary.main',
                          flexShrink: 0,
                        }}
                      />
                    )}
                    {subItem.shortcut && (
                      <Typography
                        variant="caption"
                        sx={{
                          ml: 'auto',
                          pl: 2,
                          fontFamily: 'monospace',
                          fontSize: '0.6875rem',
                          fontWeight: 600,
                          opacity: 0.6,
                          letterSpacing: '0.04em',
                        }}
                      >
                        {subItem.shortcut}
                      </Typography>
                    )}
                  </MenuItem>
                );

                if (subItem.dividerAfter && !isLastSubItem) {
                  return [
                    subNode,
                    <Divider
                      key={`div-${subItem.id}`}
                      sx={{ my: 0.5, opacity: isDark ? 0.2 : 0.6 }}
                    />,
                  ];
                }
                return [subNode];
              })}
            </MenuList>
          </Paper>
        </Popper>
      )}
    </>
  );
}
