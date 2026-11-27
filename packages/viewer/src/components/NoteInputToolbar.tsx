import {
  AdjustmentsHorizontalIcon,
  ChevronDownIcon as ArrowDropDown,
  DocumentTextIcon as Article,
  SparklesIcon as AutoAwesomeIcon,
  CheckIcon as Check,
  XMarkIcon as Close,
  CloudArrowDownIcon as CloudDownload,
  CloudArrowUpIcon as CloudUpload,
  CodeBracketIcon as Code,
  PencilIcon as Edit,
  PuzzlePieceIcon as Extension,
  MagnifyingGlassIcon,
  BookOpenIcon as MenuBook,
  MicrophoneIcon as MicIcon,
  MusicalNoteIcon as MusicNote,
  PauseIcon as Pause,
  DocumentIcon as PictureAsPdf,
  PlayIcon as PlayArrow,
  StarIcon as Star,
  StopIcon as Stop,
  SwatchIcon,
  MagnifyingGlassPlusIcon as ZoomInIcon,
  MagnifyingGlassMinusIcon as ZoomOutIcon,
} from '@heroicons/react/24/outline';
import { VideoCameraIcon as VideoIcon } from '@heroicons/react/24/outline';
import {
  Badge,
  Box,
  Button,
  Chip,
  Dialog,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
  Slider,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  PenLine as DrawIcon,
  KeyboardMusic as KeyboardIcon,
  Metronome as MetronomeIconLucide,
  Cable as MidiIcon,
  SlidersHorizontal as MixerIcon,
  PenTool,
  Zap as QuickActionsIcon,
  Spline,
} from 'lucide-react';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';

import { AudioPlayer, TrackedNote } from '../../audio/AudioPlayer';
import { SCORE_VIEW_ID } from '../../layouts/ViewLayout';
import { Duration as NoteDuration, NoteheadShape, ReverbLevel, ViewMode } from '../../models/types';
import premiumFeatures from '../config/premium_features.json';
import { useTranslation } from '../contexts/LanguageContext';
import { useShortcuts } from '../contexts/ShortcutsContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { trackViewerEvent } from '../services/analytics';
import { trackDownload } from '../services/downloadTracking';
import { fillTemplate } from '../utils/kidsBlockText';
import { formatPartLabels } from '../utils/partLabels';
import { usePremiumFeatures } from '../utils/tier';
import { viewDisplayName } from '../utils/viewNames';
import { MountWhileOpen } from './MountWhileOpen';
import { PedalSettingsDialog } from './PedalSettingsDialog';
import { DrumKitSection } from './Toolbar/DrumKitSection';
import { NoteInputToolbarProps } from './Toolbar/NoteInputToolbarProps';
import {
  ACCIDENTALS_CONFIG,
  ARTICULATIONS_CONFIG,
  COLORS_CONFIG,
  DURATIONS_CONFIG,
  DYNAMICS_CONFIG,
  NOTEHEADS_CONFIG,
  ORNAMENTS_CONFIG,
} from './Toolbar/PaletteConfig';
import { PalettePanel } from './Toolbar/PalettePanel';
import { PaletteSearchResults, usePaletteSearchItems } from './Toolbar/PaletteSearch';
import {
  AccentIcon,
  EighthNoteIcon,
  FermataIcon,
  HalfNoteIcon,
  HeroIcon,
  InvertedMordentIcon,
  InvertedTurnIcon,
  LucideIcon,
  MarcatoIcon,
  MordentIcon,
  OneHundredTwentyEighthNoteIcon,
  PedalIcon,
  PortatoIcon,
  QuarterNoteIcon,
  RailDrumIcon,
  RailExpressionIcon,
  RailLinesIcon,
  RailMeasuresIcon,
  RailOrnamentsIcon,
  RailRepeatsIcon,
  RailTabIcon,
  RailTextIcon,
  SixteenthNoteIcon,
  SixtyFourthNoteIcon,
  StaccatissimoIcon,
  StaccatoIcon,
  TenutoIcon,
  ThirtySecondNoteIcon,
  TrillIcon,
  TurnIcon,
  TwoHundredFiftySixthNoteIcon,
  WholeNoteIcon,
} from './Toolbar/ToolbarIcons';
import {
  BUTTON_HEIGHT,
  DROPDOWN_MENU_ITEM_SX,
  PALETTE_SUBTLE_BG,
  engravedButtonStyle,
  toggleButtonStyle,
  topIconButtonProps,
} from './Toolbar/ToolbarStyles';
import { BlocksTab } from './Toolbar/tabs/BlocksTab';
import { GuitarTab } from './Toolbar/tabs/GuitarTab';
import { PlaybackTab } from './Toolbar/tabs/PlaybackTab';
import { WaterfallExport } from './WaterfallExport';

/** For the search field's shortcut hint: the shortcut itself accepts either modifier. */
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export const PremiumBadge = ({
  children,
  invisible = false,
}: {
  children: React.ReactNode;
  invisible?: boolean;
}) => (
  <Badge
    overlap="rectangular"
    anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
    invisible={invisible}
    sx={{
      '& .MuiBadge-badge': {
        bottom: 2,
        right: 2,
        padding: 0,
      },
    }}
    badgeContent={
      <Box
        sx={{
          bgcolor: '#f59e0b',
          borderRadius: '50%',
          width: 12,
          height: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '1.5px solid #fff',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
        }}
      >
        <HeroIcon icon={Star} sx={{ fontSize: 7, color: '#fff' }} />
      </Box>
    }
  >
    {children}
  </Badge>
);

export type { NoteDuration };

const formatTimelineSeconds = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export const PlaybackTimeline = React.memo(
  ({
    currentTime = 0,
    subscribePlaybackTime,
    duration = 0,
    onSeek,
    trackedNotes,
  }: {
    currentTime?: number;
    subscribePlaybackTime?: (listener: (time: number) => void) => () => void;
    duration?: number;
    onSeek?: (time: number) => void;
    trackedNotes?: TrackedNote[];
  }) => {
    const containerRef = React.useRef<HTMLDivElement>(null);
    const timeLabelRef = React.useRef<HTMLSpanElement>(null);
    const progressFillRef = React.useRef<HTMLDivElement>(null);
    const playheadRef = React.useRef<HTMLDivElement>(null);
    const lastDisplayedSecRef = React.useRef<number>(Math.floor(currentTime));
    const [trackWidth, setTrackWidth] = React.useState<number>(() =>
      typeof window !== 'undefined' ? Math.max(120, window.innerWidth - 152) : 600,
    );

    React.useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const updateWidth = () => {
        if (el.clientWidth > 0) setTrackWidth(el.clientWidth);
      };
      updateWidth();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    // Update the playhead, progress fill, and time label directly on DOM refs during playback
    // so 60 FPS updates never re-render ScoreCanvas, NoteInputToolbar, or the 240 waveform bars.
    React.useEffect(() => {
      if (!subscribePlaybackTime) return;
      const safeDuration = duration || 1;
      return subscribePlaybackTime((time) => {
        const ratio = Math.max(0, Math.min(1, time / safeDuration));

        if (progressFillRef.current) {
          progressFillRef.current.style.transform = `scaleX(${ratio})`;
        }
        if (playheadRef.current) {
          playheadRef.current.style.left = `${ratio * 100}%`;
        }

        const wholeSec = Math.floor(time);

        if (wholeSec !== lastDisplayedSecRef.current) {
          lastDisplayedSecRef.current = wholeSec;
          if (timeLabelRef.current) {
            timeLabelRef.current.textContent = formatTimelineSeconds(time);
          }
        }
      });
    }, [subscribePlaybackTime, duration]);

    const handleClick = (e: React.MouseEvent) => {
      if (!containerRef.current || !duration || duration <= 0) return;
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const percentage = Math.max(0, Math.min(1, x / rect.width));
      onSeek?.(percentage * duration);
    };

    const waveform = React.useMemo(() => {
      if (!trackedNotes || trackedNotes.length === 0 || !duration || duration <= 0) return null;
      // Scale bar count with available track width (~2px bar + 1px gap = 3px per bin) so
      // narrow phone viewports (~210-250px) don't collapse 250 bars to 0px width under gap: 1px.
      const resolution = Math.max(
        44,
        Math.min(240, Math.floor(Math.max(120, trackWidth - 16) / 3)),
      );
      const bins = new Array<number>(resolution).fill(0);
      trackedNotes.forEach((n) => {
        const startBin = Math.max(0, Math.floor((n.startTimeSec / duration) * resolution));
        const endBin = Math.min(
          resolution - 1,
          Math.floor(((n.startTimeSec + n.durationMs / 1000) / duration) * resolution),
        );

        for (let i = startBin; i <= endBin; i++) {
          // Use velocity and duration to weight the "power" of the note in this bin
          bins[i] += n.velocity || 0.7;
        }
      });
      const max = Math.max(...bins, 1);
      return bins.map((v) => v / max);
    }, [trackedNotes, duration, trackWidth]);

    const initialRatio = Math.max(0, Math.min(1, currentTime / (duration || 1)));

    return (
      <Box
        sx={{
          flex: { xs: '1 1 100%', sm: 1 },
          order: { xs: 10, sm: 0 },
          display: 'flex',
          alignItems: 'center',
          gap: { xs: 1, sm: 2 },
          px: { xs: 0.5, sm: 2 },
          py: { xs: 0.5, sm: 0 },
          height: { xs: 'auto', sm: '100%' },
          minWidth: 0,
        }}
      >
        <Typography
          ref={timeLabelRef}
          variant="caption"
          sx={{ minWidth: 40, fontWeight: 700, color: 'text.secondary', fontFamily: 'monospace' }}
        >
          {formatTimelineSeconds(currentTime)}
        </Typography>

        <Box
          ref={containerRef}
          onClick={handleClick}
          sx={{
            flex: 1,
            height: BUTTON_HEIGHT,
            bgcolor: 'rgba(0,0,0,0.03)',
            borderRadius: '4px',
            position: 'relative',
            cursor: 'pointer',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            border: '1px solid',
            borderColor: 'divider',
            '&:hover': {
              bgcolor: 'rgba(51, 168, 84, 0.04)',
              borderColor: 'rgba(51, 168, 84, 0.2)',
            },
          }}
        >
          {/* Waveform */}
          {waveform && (
            <Box
              sx={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                gap: '1px',
                px: 1,
                opacity: 0.32,
                color: 'primary.main',
              }}
            >
              {waveform.map((v, i) => (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    minWidth: '1px',
                    height: `${Math.max(12, v * 100)}%`,
                    backgroundColor: 'currentColor',
                    borderRadius: '1px',
                  }}
                />
              ))}
            </Box>
          )}

          {/* Progress Fill */}
          <Box
            ref={progressFillRef}
            sx={{
              position: 'absolute',
              left: 0,
              top: 0,
              bottom: 0,
              width: '100%',
              transformOrigin: 'left center',
              bgcolor: 'primary.main',
              opacity: 0.08,
            }}
            style={{ transform: `scaleX(${initialRatio})` }}
          />

          {/* Playhead */}
          <Box
            ref={playheadRef}
            sx={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              width: 2,
              bgcolor: 'primary.main',
              boxShadow: '0 0 8px rgba(51, 168, 84, 0.5)',
              zIndex: 1,
              '&::after': {
                content: '""',
                position: 'absolute',
                top: -4,
                left: -4,
                width: 10,
                height: 10,
                bgcolor: 'primary.main',
                borderRadius: '50%',
              },
            }}
            style={{ left: `${initialRatio * 100}%` }}
          />
        </Box>

        <Typography
          variant="caption"
          sx={{ minWidth: 40, fontWeight: 700, color: 'text.secondary', fontFamily: 'monospace' }}
        >
          {formatTimelineSeconds(duration)}
        </Typography>
      </Box>
    );
  },
);

// NoteInputToolbarProps moved to ./Toolbar/NoteInputToolbarProps.ts

const WaveformVisualizer = ({
  audioPlayer,
  isPlaying,
}: {
  audioPlayer?: AudioPlayer;
  isPlaying: boolean;
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>(undefined);

  useEffect(() => {
    if (!isPlaying || !audioPlayer) {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      // Clear canvas when not playing
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
      return;
    }

    const analyser = audioPlayer.getMasterAnalyser();

    const draw = () => {
      if (!canvasRef.current) return;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const values = analyser.getValue() as Float32Array;

      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      ctx.beginPath();
      ctx.strokeStyle = '#33a854';
      ctx.lineWidth = 1.5;

      const sliceWidth = width / values.length;
      let x = 0;

      for (let i = 0; i < values.length; i++) {
        const v = values[i]; // Analyser 'waveform' gives values roughly -1 to 1
        const y = (v + 1) * (height / 2);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceWidth;
      }
      ctx.stroke();
      requestRef.current = requestAnimationFrame(draw);
    };

    requestRef.current = requestAnimationFrame(draw);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [isPlaying, audioPlayer]);

  return (
    <Box
      sx={{
        width: 48,
        height: 20,
        mt: 0.5,
        borderRadius: '6px',
        overflow: 'hidden',
        bgcolor: 'rgba(0,0,0,0.06)',
        border: '1px solid',
        borderColor: isPlaying ? 'rgba(51, 168, 84, 0.2)' : 'transparent',
      }}
    >
      <canvas
        ref={canvasRef}
        width={48}
        height={20}
        style={{ width: '100%', height: '100%', opacity: isPlaying ? 0.9 : 0.3 }}
      />
    </Box>
  );
};

/** A note size, as shown next to a view in the picker. */
function formatNoteSize(staffLineSpacing: number | undefined): string {
  if (staffLineSpacing === undefined) return '—';
  return Number.isInteger(staffLineSpacing)
    ? String(staffLineSpacing)
    : staffLineSpacing.toFixed(1);
}

function ViewCheck({ active }: { active: boolean }) {
  return (
    <Box
      sx={{
        width: 18,
        height: 18,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: active ? 'primary.main' : 'transparent',
      }}
    >
      <HeroIcon icon={Check} sx={{ fontSize: 16 }} />
    </Box>
  );
}

function ViewSizeChip({ label }: { label: string }) {
  return (
    <Typography
      variant="caption"
      color="text.secondary"
      sx={{ ml: 'auto', fontVariant: 'tabular-nums' }}
    >
      {label}
    </Typography>
  );
}

function MenuSectionLabel({ text }: { text: string }) {
  return (
    <Typography
      variant="caption"
      sx={{
        display: 'block',
        px: 1.5,
        py: 0.5,
        color: 'text.secondary',
        fontWeight: 700,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        fontSize: '0.62rem',
      }}
    >
      {text}
    </Typography>
  );
}

/**
 * Memoised, and worth being careful about why that is safe: `ScoreCanvas` builds this
 * component's props inline, so every callback is a new closure on every render. It runs
 * them through `useStableHandlers` first, which keeps each callback's identity fixed while
 * still dispatching to the newest closure — so a shallow prop comparison here is both
 * meaningful and correct. Without that, memoising would freeze the toolbar's handlers on
 * the score as it was when they were first created.
 */
export const NoteInputToolbar = memo(NoteInputToolbarImpl);

function NoteInputToolbarImpl(props: NoteInputToolbarProps) {
  const {
    selectedDuration,
    onDurationChange,
    isRestMode,
    onRestModeChange,
    selectedAccidental,
    onAccidentalChange,
    isCautionaryAccidental = false,
    onCautionaryAccidentalChange,
    selectedArticulation,
    onArticulationChange,
    selectedDynamic,
    onDynamicChange,
    isTied,
    onTieChange,
    isSlurred,
    onSlurChange,
    dotCount,
    onDottedChange,
    selectedOrnament,
    onOrnamentChange,
    selectedHairpin,
    onHairpinChange,
    selectedGlissando,
    onGlissandoChange,
    selectedArpeggio,
    onArpeggioChange,
    selectedOttava,
    onOttavaChange,
    selectedPedal,
    onPedalChange,
    selectedPedalStyle,
    onPedalStyleChange,
    onPedalEventChange,
    isPickup = false,
    onPickupChange,
    selectedFret = 0,
    onFretChange,
    selectedString = 1,
    onStringChange,
    activeVoice = 0,
    onVoiceChange,
    isGrace = false,
    onGraceChange,
    isCue = false,
    onCueChange,
    onAddKeySignature,
    onAddTimeSignature,
    onAddClef,
    onAddTempo,
    onAddVolta,
    onAddChordSymbol,
    isSystemBreak = false,
    onSystemBreakChange,
    isPageBreak = false,
    onPageBreakChange,
    onAddRehearsalMark,
    onAddSystemText,
    onAddStaffText,
    onAddLyrics,
    onAddMeasureBefore,
    onAddMeasureAfter,
    onRemoveMeasure,
    onAddRepeat,
    onTupletChange,
    onToggleEnharmonic,
    onBeamingChange,
    selectedColor = '#000000',
    onColorChange,
    selectedNotehead = NoteheadShape.Normal,
    onNoteheadChange,
    selectedBowing,
    onBowingChange,
    selectedFingering,
    onFingeringChange,
    onChordify,
    onApplyInfill,
    onPageSetup,
    onScoreLayout,
    onDownloadMusicXML,
    onDownloadPDF,
    onDownloadMIDI,
    onDownloadMP3,
    instrumentSettings,
    onTogglePartVisibility,
    onSelectOnlyPart,
    views,
    activeViewId,
    onSelectView,
    onEditViews,
    onSave,
    onTurnIn,
    isLocked,
    assignment,
    canSave,
    onScoreInfo,
    playbackSpeed = 100,
    onPlaybackSpeedChange,
    conductorEnabled = false,
    onToggleConductor,
    isConductorStage = false,
    onToggleConductorStage,
    reverbLevel = ReverbLevel.Medium,
    onReverbLevelChange,
    playbackEngine = 'samples',
    onPlaybackEngineChange,
    onPlay,
    onPause,
    onStop,
    isPlaying,
    isPaused,
    isMetronome,
    onToggleMetronome,
    isSwing,
    onToggleSwing,
    isExpressive,
    onToggleExpressive,
    showKeyboard,
    onToggleKeyboard,
    quickActionsHidden = false,
    onToggleQuickActionsHidden,
    isFingerDraw,
    onToggleFingerDraw,
    onTranspose,
    onInstruments,
    onOpenMixer,
    onWaterfallInstruments,
    onUndo,
    onRedo,
    onZoomIn,
    onZoomOut,
    zoomLevel = 1,
    onZoomChange,
    onResetZoom,
    isEditMode,
    isMidiActive = false,
    onMidiToggle,
    orientation = 'vertical',
    sx,
    userTier = 'free',
    onGenerateVocalGuide,
    onOpenPedalSettings,
    onOpenPageTurner,
    isPageTurnerActive = false,
    onUpgrade,
    onToggleEditMode,
    viewMode = ViewMode.Flow,
    onViewModeChange,
    isConcertPitch,
    onToggleConcertPitch,
    isHammerOn,
    onHammerOnChange,
    isPullOff,
    onPullOffChange,
    isPalmMute,
    onPalmMuteChange,
    isStringCircled,
    onIsStringCircledChange,
    selectedHarmonic,
    onHarmonicChange,
    selectedBend,
    onBendChange,
    selectedVibrato,
    onVibratoChange,
    selectedStemDirection,
    onStemDirectionChange,
    isLearningMode,
    onLearningModeToggle,
    waitMode,
    onWaitModeToggle,
    ignoreOctaves,
    onIgnoreOctavesToggle,
    playbackTime,
    subscribePlaybackTime,
    totalDuration,
    onSeek,
    trackedNotes,
    isHumming = false,
    onToggleHumming,
    hideToolbars = false,
    collapsePalette = false,
    onLanguageChange,
    hidePlayback = false,
    onlyPlayback = false,
    showPlayButton = true,
    showMidiButton = true,
    isMultiMeasureRest = false,
    onMultiMeasureRestChange,
    roadmapDirections = [],
    onAddRoadmapDirection,
    graceSlash = false,
    onGraceSlashChange,
    accidentalDisplay = {},
    onAccidentalDisplayChange,
    audioPlayer,
    score,
  } = props;
  const hasPremiumAccess = usePremiumFeatures(userTier);
  const isPremiumUser = props.isPremium || hasPremiumAccess;
  const theme = useTheme();
  const isMac =
    typeof window !== 'undefined' && navigator.platform.toUpperCase().indexOf('MAC') >= 0;
  const { t, language } = useTranslation();
  const { activeProfile } = useShortcuts();
  const {
    advancedPalette: contextAdvancedPalette,
    toggleAdvancedPalette,
    hiddenPaletteButtons,
    toggleHiddenPaletteButton,
    resetHiddenPaletteButtons,
    pinnedPaletteButtons,
    togglePinnedPaletteButton,
    showNoteInputStrip,
    toggleNoteInputStrip,
  } = useWorkspace();
  const advancedPalette = contextAdvancedPalette && !hideToolbars;
  const isKidsMode = props.isKidsMode ?? props.score?.layoutConfig?.scoreType === 'kids';

  const [searchQuery, setSearchQuery] = useState('');
  const [isCustomizingPalette, setIsCustomizingPalette] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchItems = usePaletteSearchItems(props, !!searchQuery);

  const toggleCustomizePalette = () => {
    setIsCustomizingPalette((prev) => {
      const next = !prev;
      if (next) setSearchQuery('');
      trackViewerEvent('palette_customize_toggle', { enabled: next, palette_tab: activeTab });
      return next;
    });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'f') {
        if (orientation === 'vertical') {
          e.preventDefault();
          searchInputRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [orientation]);

  const isChordChart = props.score?.layoutConfig?.scoreType === 'chordChart';

  /** Whether the selection is on a drum staff, which is when the Drum kit palette exists. */
  const hasDrums = !!props.drumPieces && !!props.onEnterDrum;

  /**
   * True when any staff in the score is drawn as tablature. The Guitar palette
   * is gated on this rather than on the palette tier — a guitarist writing tab
   * shouldn't have to find an "advanced" switch first, and a pianist should
   * never see fret numbers.
   */
  const hasTabStaff = useMemo(
    () =>
      (props.score?.parts ?? []).some((part) =>
        (part.staves ?? []).some((staff: { isTab?: boolean }) => !!staff.isTab),
      ),
    [props.score],
  );

  /**
   * One tab list, both orientations.
   *
   * The desktop sidebar and the phone strip used to build their own nav arrays,
   * in different orders and with different membership. Deriving both from this
   * is what keeps them the same palette.
   *
   * Nothing here is gated on `advancedPalette`: the tier hides *sections within
   * a panel*, never whole tabs, so the nav does not change shape underneath the
   * user when the setting flips.
   */
  const isEngraveMode = !!props.isEngraveMode;

  const paletteTabs = useMemo(() => {
    // Score comes first everywhere, and unlike the rest it is not edit-only —
    // exporting, switching view and reading the score's details all make sense
    // on a score you are only reading.
    const scoreTab = { id: 'score', labelKey: 'tabScore', fallback: 'Score', when: true };

    if (isKidsMode) {
      return [scoreTab, { id: 'blocks', labelKey: 'tabBlocks', fallback: 'Blocks', when: true }];
    }
    if (!isEditMode && !isEngraveMode) return [scoreTab];

    if (isEngraveMode) {
      return [
        scoreTab,
        { id: 'edit', labelKey: 'tabEdit', fallback: 'Edit', when: true },
        {
          id: 'engraveLayout',
          labelKey: 'tabEngraveLayout',
          fallback: 'Layout & Spacing',
          when: true,
        },
        { id: 'engravePage', labelKey: 'tabEngravePage', fallback: 'Page & Staves', when: true },
        { id: 'engraveBeams', labelKey: 'tabEngraveBeams', fallback: 'Beams & Stems', when: true },
        {
          id: 'engraveCurves',
          labelKey: 'tabEngraveCurves',
          fallback: 'Curves & Markings',
          when: true,
        },
        {
          id: 'engraveNoteheads',
          labelKey: 'tabEngraveNoteheads',
          fallback: 'Noteheads & Color',
          when: true,
        },
      ];
    }

    const notesAllowed = !isChordChart;
    return [
      scoreTab,
      { id: 'edit', labelKey: 'tabEdit', fallback: 'Edit', when: true },
      { id: 'measures', labelKey: 'tabMeasures', fallback: 'Measures', when: true },
      {
        id: 'repeatsAndBars',
        labelKey: 'tabRepeatsAndBars',
        fallback: 'Repeats & Bars',
        when: true,
      },
      { id: 'note', labelKey: 'tabNote', fallback: 'Note', when: notesAllowed },
      // Only while the selection is on a drum staff: the drums of that part, by name.
      { id: 'drums', labelKey: 'tabDrums', fallback: 'Drum kit', when: notesAllowed && hasDrums },
      { id: 'expression', labelKey: 'tabExpression', fallback: 'Expression', when: notesAllowed },
      { id: 'ornaments', labelKey: 'tabOrnaments', fallback: 'Ornaments', when: notesAllowed },
      { id: 'lines', labelKey: 'tabLines', fallback: 'Lines', when: notesAllowed },
      { id: 'text', labelKey: 'tabText', fallback: 'Text', when: true },
      { id: 'tab', labelKey: 'tabGuitar', fallback: 'Guitar', when: notesAllowed && hasTabStaff },
    ].filter((tab) => tab.when !== false);
  }, [isKidsMode, isEditMode, isEngraveMode, isChordChart, hasTabStaff, hasDrums]);

  /** Whether the Edit palette — clipboard, history, zoom — is on offer. */
  const hasEditPalette = paletteTabs.some((tab) => tab.id === 'edit');

  // Below 1000px (or up to 1024px on coarse-pointer tablets like iPad) the side panel floats
  // over the score instead of taking 280px from it: on a tablet the page otherwise started
  // under the palette and ran off the edge.
  const floatNarrowViewport = useMediaQuery('(max-width:999.95px)');
  const floatTabletCoarse = useMediaQuery('(max-width:1024.95px) and (pointer: coarse)');
  const floatSubmenu = floatNarrowViewport || floatTabletCoarse;

  const [activeTab, setActiveTab] = useState(() => {
    // A floating panel would open on top of the first bar, where the cursor is; it waits to
    // be opened from the rail instead.
    if (collapsePalette || floatSubmenu) return '';
    const preferred = isKidsMode ? 'blocks' : isChordChart ? 'text' : 'note';
    // Outside edit mode there is no Note tab, so open on one that exists.
    return paletteTabs.some((tab) => tab.id === preferred) ? preferred : (paletteTabs[0]?.id ?? '');
  });

  // Allow QuickActionsPanel's "More (⋯)" trigger to open the matching palette tab, and auto-dismiss
  // a floating tablet drawer when the musician taps back onto the score canvas.
  useEffect(() => {
    const onOpenPaletteTab = (e: Event): void => {
      const preferred = (e as CustomEvent<{ tabId?: string }>).detail?.tabId;

      if (preferred && paletteTabs.some((tab) => tab.id === preferred)) {
        setActiveTab(preferred);
        return;
      }
      if (paletteTabs[0]?.id) setActiveTab(paletteTabs[0].id);
    };
    window.addEventListener('scorelabs:open-palette-tab', onOpenPaletteTab);
    return () => window.removeEventListener('scorelabs:open-palette-tab', onOpenPaletteTab);
  }, [paletteTabs]);

  useEffect(() => {
    if (!floatSubmenu || !activeTab) return;
    const onPointerDown = (e: PointerEvent): void => {
      if ((e.target as Element | null)?.tagName === 'CANVAS') {
        setActiveTab('');
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [floatSubmenu, activeTab]);

  // Keep the selection on a tab that still exists — switching score type, or
  // leaving edit mode, can retire the current one.
  useEffect(() => {
    if (collapsePalette) return;
    if (paletteTabs.length === 0) {
      if (activeTab !== '') setActiveTab('');
      return;
    }
    if (activeTab !== '' && !paletteTabs.some((tab) => tab.id === activeTab)) {
      // Leaving a drum staff is ordinary editing, not a change of mode: back to Note, where
      // the durations are, rather than to the first tab.
      const fallback = isEngraveMode
        ? 'engraveLayout'
        : paletteTabs.some((tab) => tab.id === 'note')
          ? 'note'
          : '';
      setActiveTab(
        paletteTabs.some((tab) => tab.id === fallback) ? fallback : (paletteTabs[0]?.id ?? ''),
      );
    }
  }, [paletteTabs, activeTab, collapsePalette]);
  const [isPremiumDialogOpen, setIsPremiumDialogOpen] = useState(false);
  const [premiumDialogMessage, setPremiumDialogMessage] = useState('Premium Feature');
  const [premiumDialogTier, setPremiumDialogTier] = useState<'premium'>('premium');

  const [isAiHarmonizerDialogOpen, setIsAiHarmonizerDialogOpen] = useState(false);
  const [isPedalDialogOpen, setIsPedalDialogOpen] = useState(false);
  const handleOpenPedalSettings = onOpenPedalSettings ?? (() => setIsPedalDialogOpen(true));

  const [isLearningSettingsOpen, setIsLearningSettingsOpen] = useState(false);
  const [isWaterfallExportOpen, setIsWaterfallExportOpen] = useState(false);
  const [aiAnchorEl, setAiAnchorEl] = useState<null | HTMLElement>(null);
  const [exportAnchorEl, setExportAnchorEl] = useState<null | HTMLElement>(null);
  const [partsAnchorEl, setPartsAnchorEl] = useState<null | HTMLElement>(null);

  // ── View picker ────────────────────────────────────────────────────────────
  const groupViews = useMemo(() => (views ?? []).filter((v) => v.kind === 'group'), [views]);
  const allPartsVisible =
    !instrumentSettings || instrumentSettings.length === 0
      ? true
      : instrumentSettings.every((s) => s.visible);

  /**
   * Falls back to the old "solo this part" path when the host has not wired views up —
   * the toolbar ships in embeds that only ever pass instrument settings.
   */
  const selectView = (viewId: string) => {
    if (onSelectView) {
      onSelectView(viewId);
      return;
    }

    if (viewId === SCORE_VIEW_ID) {
      instrumentSettings?.forEach((s) => {
        if (!s.visible) onTogglePartVisibility?.(s.partIndex);
      });
      return;
    }

    const index = props.score?.parts?.findIndex((p) => p.id === viewId) ?? -1;
    if (index >= 0) onSelectOnlyPart?.(index);
  };

  const [playAnchorEl, setPlayAnchorEl] = useState<null | HTMLElement>(null);
  const [zoomAnchorEl, setZoomAnchorEl] = useState<null | HTMLElement>(null);
  const isAiMenuOpen = Boolean(aiAnchorEl);
  const isExportMenuOpen = Boolean(exportAnchorEl);
  const isPartsMenuOpen = Boolean(partsAnchorEl);
  const isPlayMenuOpen = Boolean(playAnchorEl);
  const isZoomMenuOpen = Boolean(zoomAnchorEl);

  const handleAiClick = (event: React.MouseEvent<HTMLElement>) => {
    setAiAnchorEl(event.currentTarget);
  };

  const handleAiClose = () => {
    setAiAnchorEl(null);
  };

  const handleExportClick = (event: React.MouseEvent<HTMLElement>) => {
    setExportAnchorEl(event.currentTarget);
  };

  const handleExportClose = () => {
    setExportAnchorEl(null);
  };

  const handleExportJSON = () => {
    if (!props.score) return;
    trackDownload('json');
    const json = JSON.stringify(props.score.toJSON(), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${props.score.title || 'score'}.scorelabs.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    handleExportClose();
  };

  const handlePlayMenuClick = (event: React.MouseEvent<HTMLElement>) => {
    setPlayAnchorEl(event.currentTarget);
  };

  const handlePlayMenuClose = () => {
    setPlayAnchorEl(null);
  };

  const handleZoomClick = (event: React.MouseEvent<HTMLElement>) => {
    setZoomAnchorEl(event.currentTarget);
  };

  const handleZoomClose = () => {
    setZoomAnchorEl(null);
  };

  const isFeaturePremium = (featureId?: string) => {
    if (!featureId) return false;
    return (premiumFeatures as Record<string, boolean>)[featureId] === true;
  };

  const handlePremiumAction = (action: () => void, feature: string = 'Premium Feature') => {
    if (isPremiumUser) {
      action();
    } else if (onUpgrade) {
      onUpgrade({ feature, tier: 'premium' });
    } else {
      setPremiumDialogMessage(feature);
      setPremiumDialogTier('premium');
      setIsPremiumDialogOpen(true);
    }
  };

  // Search runs the same actions as the palette, so a Premium item is gated here too.
  const gatedSearchItems = searchItems.map((item) =>
    item.isPremium || isFeaturePremium(item.id)
      ? { ...item, action: () => handlePremiumAction(item.action, item.label) }
      : item,
  );

  const handleTabChange = (_: React.SyntheticEvent, newValue: string) => {
    setActiveTab(newValue);
  };

  React.useEffect(() => {
    const editTabs = ['note', 'articulations', 'measure', 'tab', 'text', 'style', 'magic'];

    if (!isEditMode && editTabs.includes(activeTab)) {
      setActiveTab('score');
    } else if (
      isEditMode &&
      props.score?.layoutConfig?.scoreType === 'chordChart' &&
      (activeTab === 'note' || activeTab === 'articulations' || activeTab === 'tab')
    ) {
      setActiveTab('text');
    }
  }, [isEditMode, activeTab, props.score?.layoutConfig?.scoreType]);

  const learningTabs = ['learning'];

  const getNoteIcon = (id: string) => {
    switch (id) {
      case 'whole':
        return <WholeNoteIcon />;
      case 'half':
        return <HalfNoteIcon />;
      case 'quarter':
        return <QuarterNoteIcon />;
      case 'eighth':
        return <EighthNoteIcon />;
      case 'sixteenth':
        return <SixteenthNoteIcon />;
      case 'thirtysecond':
        return <ThirtySecondNoteIcon />;
      case 'sixtyfourth':
        return <SixtyFourthNoteIcon />;
      case '128th':
        return <OneHundredTwentyEighthNoteIcon />;
      case '256th':
        return <TwoHundredFiftySixthNoteIcon />;
      default:
        return null;
    }
  };

  const getArticulationIcon = (id: string, label?: string) => {
    switch (id) {
      case 'staccatissimo':
        return <StaccatissimoIcon />;
      case 'staccato':
        return <StaccatoIcon />;
      case 'accent':
        return <AccentIcon />;
      case 'tenuto':
        return <TenutoIcon />;
      case 'marcato':
        return <MarcatoIcon />;
      case 'portato':
        return <PortatoIcon />;
      case 'fermata':
        return <FermataIcon />;
      default:
        return label || null;
    }
  };

  const getOrnamentIcon = (id: string, label?: string) => {
    switch (id) {
      case 'trill':
        return <TrillIcon />;

      case 'mordent':
        return <MordentIcon />;

      case 'invertedmordent':
        return <InvertedMordentIcon />;

      case 'turn':
        return <TurnIcon />;

      case 'invertedturn':
        return <InvertedTurnIcon />;
      case 'delayedturn':
        return <TurnIcon />;
      case 'tremolo1':
        return <Box sx={{ fontSize: '1rem', fontWeight: 700 }}>/</Box>;
      case 'tremolo2':
        return <Box sx={{ fontSize: '1rem', fontWeight: 700 }}>//</Box>;
      case 'tremolo3':
        return <Box sx={{ fontSize: '1rem', fontWeight: 700 }}>///</Box>;
      case 'tremolo4':
        return <Box sx={{ fontSize: '0.95rem', fontWeight: 700 }}>////</Box>;
      case 'tremolomeasured1':
        return <Box sx={{ fontSize: '0.95rem', fontWeight: 700 }}>m/</Box>;
      case 'tremolomeasured2':
        return <Box sx={{ fontSize: '0.95rem', fontWeight: 700 }}>m//</Box>;
      case 'tremolomeasured3':
        return <Box sx={{ fontSize: '0.95rem', fontWeight: 700 }}>m///</Box>;
      case 'tremolomeasured4':
        return <Box sx={{ fontSize: '0.9rem', fontWeight: 700 }}>m////</Box>;
      default:
        return label || null;
    }
  };

  const getItemTooltip = (item: {
    id: string;
    value?: string;
    label?: string | React.ReactNode;
    shortcut?: string;
  }) => {
    // Priority 1: Translation by ID
    const translatedById = t[item.id as keyof typeof t];
    if (typeof translatedById === 'string') return translatedById;

    // Priority 2: Translation by value
    if (item.value) {
      const translatedByValue = t[item.value as keyof typeof t];
      if (typeof translatedByValue === 'string') return translatedByValue;
    }

    // Priority 3: Formatting the ID if no translation exists
    return item.id
      .replace(/([a-z])([A-Z])/g, '$1 $2') // camelCase to Space Case
      .replace(/([a-zA-Z])(\d+)/g, '$1 $2') // WordNumber to Word Number
      .split(/[-_]/) // snake_case or kebab-case
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  const durations = DURATIONS_CONFIG.filter((c) => advancedPalette || !c.isAdvanced).map((c) => ({
    ...c,
    icon: getNoteIcon(c.id),
  }));

  const ornaments = ORNAMENTS_CONFIG.filter((c) => advancedPalette || !c.isAdvanced).map((c) => ({
    ...c,
    icon: getOrnamentIcon(c.id, c.label),
  }));

  const dynamics = DYNAMICS_CONFIG.filter((c) => advancedPalette || !c.isAdvanced);
  const accidentals = ACCIDENTALS_CONFIG.filter((c) => advancedPalette || !c.isAdvanced);
  const articulations = ARTICULATIONS_CONFIG.filter((c) => advancedPalette || !c.isAdvanced).map(
    (c) => ({
      ...c,
      icon: getArticulationIcon(c.id, c.label),
    }),
  );
  const noteheads = NOTEHEADS_CONFIG.filter((c) => advancedPalette || !c.isAdvanced);
  const colors = COLORS_CONFIG.filter((c) => advancedPalette || !c.isAdvanced);

  const renderSharedMenus = () => (
    <>
      {/* Closed, it must not map every note of the score on each toolbar render. */}
      <MountWhileOpen open={isWaterfallExportOpen}>
        <WaterfallExport
          open={isWaterfallExportOpen}
          onClose={() => setIsWaterfallExportOpen(false)}
          score={score || null}
          notes={(trackedNotes || []).map((tn) => ({
            midi: tn.soundingMidiNumber,
            startTime: tn.startTimeSec,
            duration: tn.durationMs / 1000,
            partIndex: tn.partIndex,
            staffIndex: tn.staffIndex,
          }))}
          audioPlayer={audioPlayer || null}
        />
      </MountWhileOpen>
      <MountWhileOpen open={!!isPedalDialogOpen}>
        <PedalSettingsDialog open={isPedalDialogOpen} onClose={() => setIsPedalDialogOpen(false)} />
      </MountWhileOpen>
      <Dialog
        open={isPremiumDialogOpen}
        onClose={() => setIsPremiumDialogOpen(false)}
        PaperProps={{
          sx: {
            borderRadius: '24px',
            p: 2,
            maxWidth: '400px',
          },
        }}
      >
        <IconButton
          onClick={() => setIsPremiumDialogOpen(false)}
          sx={{
            position: 'absolute',
            right: 16,
            top: 16,
            color: 'text.secondary',
          }}
        >
          <HeroIcon icon={Close} />
        </IconButton>
        <Box sx={{ p: 2, textAlign: 'center' }}>
          <Box
            sx={{
              width: 64,
              height: 64,
              borderRadius: '20px',
              bgcolor: 'rgba(0,0,0,0.03)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto',
              mb: 3,
            }}
          >
            <HeroIcon icon={MusicNote} sx={{ fontSize: 40, color: '#33a854' }} />
          </Box>
          <Typography variant="h5" sx={{ fontWeight: 800, mb: 1 }}>
            {fillTemplate(t.premiumUpgradeTitle, {
              tier: premiumDialogTier.charAt(0).toUpperCase() + premiumDialogTier.slice(1),
            })}
          </Typography>
          <Typography variant="body1" sx={{ color: 'text.secondary', mb: 4 }}>
            {fillTemplate(t.premiumUpgradeBody, { feature: premiumDialogMessage })}
          </Typography>
          <Button
            fullWidth
            variant="contained"
            size="large"
            onClick={() => {
              const websiteUrl = import.meta.env.VITE_WEBSITE_URL || 'http://localhost:5173';
              window.open(`${websiteUrl}/pricing`, '_blank');
              setIsPremiumDialogOpen(false);
            }}
            sx={{
              borderRadius: '16px',
              py: 2,
              fontWeight: 800,
              fontSize: '1.1rem',
              background: 'linear-gradient(135deg, #33a854 0%, #1e7e34 100%)',
              boxShadow: '0 10px 25px rgba(30, 126, 52, 0.2)',
              textTransform: 'none',
              mb: 2,
            }}
          >
            {t.upgradeTitle}
          </Button>
          <Button
            fullWidth
            variant="text"
            onClick={() => setIsPremiumDialogOpen(false)}
            sx={{ fontWeight: 600, color: 'text.secondary' }}
          >
            {t.upgradeMaybeLater}
          </Button>
        </Box>
      </Dialog>

      <Dialog
        open={isAiHarmonizerDialogOpen}
        onClose={() => setIsAiHarmonizerDialogOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <Box sx={{ p: 4, textAlign: 'center' }}>
          <HeroIcon
            icon={AutoAwesomeIcon}
            sx={{ fontSize: '3rem', color: 'primary.main', mb: 2 }}
          />
          <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
            {t.aiHarmonizerTitle}
          </Typography>
          <Typography variant="body1" sx={{ color: 'text.secondary', mb: 4 }}>
            {t.aiHarmonizerDescription}
          </Typography>
          <Button
            fullWidth
            variant="contained"
            onClick={() => {
              setIsAiHarmonizerDialogOpen(false);
              onApplyInfill?.();
            }}
            sx={{ fontWeight: 600, py: 1.5, mb: 1.5, borderRadius: '8px' }}
          >
            {t.aiHarmonizerApply}
          </Button>
          <Button
            fullWidth
            variant="text"
            onClick={() => setIsAiHarmonizerDialogOpen(false)}
            sx={{ fontWeight: 600, color: 'text.secondary' }}
          >
            {t.cancel}
          </Button>
        </Box>
      </Dialog>

      <Menu
        anchorEl={aiAnchorEl}
        open={isAiMenuOpen}
        onClose={handleAiClose}
        PaperProps={{
          sx: {
            mt: 1,
            boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
            borderRadius: '8px',
            minWidth: '220px',
            padding: 1,
          },
        }}
      >
        <MenuItem
          onClick={() => {
            handlePremiumAction(() => setIsAiHarmonizerDialogOpen(true), t.aiHarmonizer);
            handleAiClose();
          }}
          disabled={!onApplyInfill}
          sx={{
            py: 1.2,
            px: 2,
            gap: 1.5,
            borderRadius: '6px',
            color: 'text.secondary',
            '&:hover': {
              bgcolor: 'rgba(0,0,0,0.04)',
              color: 'text.primary',
            },
          }}
        >
          <PremiumBadge invisible={isPremiumUser}>
            <HeroIcon
              icon={AutoAwesomeIcon}
              sx={{ fontSize: '1.2rem', opacity: isPremiumUser ? 1 : 0.6 }}
            />
          </PremiumBadge>
          <Typography variant="body2" fontWeight={500}>
            {t.aiHarmonizer || 'AI Harmonizer'}
          </Typography>
        </MenuItem>
        <MenuItem
          onClick={() => {
            handlePremiumAction(() => onChordify?.(), t.chordify);
            handleAiClose();
          }}
          disabled={!onChordify}
          sx={{
            py: 1.2,
            px: 2,
            gap: 1.5,
            borderRadius: '6px',
            color: 'text.secondary',
            '&:hover': {
              bgcolor: 'rgba(0,0,0,0.04)',
              color: 'text.primary',
            },
          }}
        >
          <PremiumBadge invisible={isPremiumUser}>
            <HeroIcon
              icon={AutoAwesomeIcon}
              sx={{ fontSize: '1.2rem', opacity: isPremiumUser ? 1 : 0.6 }}
            />
          </PremiumBadge>
          <Typography variant="body2" fontWeight={500}>
            {t.chordify || 'Chordify'}
          </Typography>
        </MenuItem>
      </Menu>

      <Menu
        anchorEl={exportAnchorEl}
        open={isExportMenuOpen}
        onClose={handleExportClose}
        PaperProps={{
          sx: {
            mt: 1,
            boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
            borderRadius: '8px',
            minWidth: '220px',
            padding: 1,
          },
        }}
      >
        <MenuItem
          onClick={() => {
            trackDownload('pdf');
            onDownloadPDF?.();
            handleExportClose();
          }}
          disabled={!onDownloadPDF}
          sx={DROPDOWN_MENU_ITEM_SX}
        >
          <HeroIcon icon={PictureAsPdf} sx={{ fontSize: '1.2rem' }} />
          <Typography variant="body2" fontWeight={500}>
            {t.downloadPDF}
          </Typography>
        </MenuItem>

        <MenuItem
          onClick={() => {
            trackDownload('musicxml');
            onDownloadMusicXML?.();
            handleExportClose();
          }}
          disabled={!onDownloadMusicXML}
          sx={DROPDOWN_MENU_ITEM_SX}
        >
          <HeroIcon icon={Code} sx={{ fontSize: '1.2rem' }} />
          <Typography variant="body2" fontWeight={500}>
            {t.downloadMusicXML}
          </Typography>
        </MenuItem>

        <MenuItem
          onClick={() => {
            trackDownload('midi');
            onDownloadMIDI?.();
            handleExportClose();
          }}
          disabled={!onDownloadMIDI}
          sx={DROPDOWN_MENU_ITEM_SX}
        >
          <HeroIcon icon={MidiIcon} sx={{ fontSize: '1.2rem' }} />
          <Typography variant="body2" fontWeight={500}>
            {t.downloadMIDI}
          </Typography>
        </MenuItem>

        <MenuItem
          onClick={() => {
            trackDownload('mp3');
            handlePremiumAction(() => onDownloadMP3?.(), t.downloadMP3);
            handleExportClose();
          }}
          disabled={!onDownloadMP3}
          sx={DROPDOWN_MENU_ITEM_SX}
        >
          <PremiumBadge invisible={isPremiumUser}>
            <HeroIcon
              icon={MusicNote}
              sx={{ fontSize: '1.2rem', opacity: isPremiumUser ? 1 : 0.6 }}
            />
          </PremiumBadge>
          <Typography variant="body2" fontWeight={500}>
            {t.downloadMP3 || 'Download MP3'}
          </Typography>
        </MenuItem>

        {onGenerateVocalGuide && (
          <MenuItem
            onClick={() => {
              handlePremiumAction(() => onGenerateVocalGuide(), t.vocalGuide);
              handleExportClose();
            }}
            sx={DROPDOWN_MENU_ITEM_SX}
          >
            <PremiumBadge invisible={isPremiumUser}>
              <HeroIcon
                icon={MicIcon}
                sx={{ fontSize: '1.2rem', opacity: isPremiumUser ? 1 : 0.6 }}
              />
            </PremiumBadge>
            <Typography variant="body2" fontWeight={500}>
              {t.vocalGuide || 'AI Vocal Guide'}
            </Typography>
          </MenuItem>
        )}

        <MenuItem onClick={handleExportJSON} disabled={!props.score} sx={DROPDOWN_MENU_ITEM_SX}>
          <HeroIcon icon={Article} sx={{ fontSize: '1.2rem', color: 'text.secondary' }} />
          <Typography variant="body2" fontWeight={500}>
            {t.downloadScoreLabsJson || 'Export as ScoreLabs JSON'}
          </Typography>
        </MenuItem>

        <MenuItem
          onClick={() => {
            trackDownload('waterfall');
            handlePremiumAction(() => setIsWaterfallExportOpen(true), t.waterfallVideoExport);
            handleExportClose();
          }}
          sx={DROPDOWN_MENU_ITEM_SX}
        >
          <PremiumBadge invisible={isPremiumUser}>
            <HeroIcon
              icon={VideoIcon}
              sx={{ fontSize: '1.2rem', opacity: isPremiumUser ? 1 : 0.6 }}
            />
          </PremiumBadge>
          <Typography variant="body2" fontWeight={500}>
            {t.waterfallVideoExport || 'Waterfall Video Export'}
          </Typography>
        </MenuItem>
      </Menu>

      {/* ── View picker (full score / instrument groups / single parts) ──────── */}
      <Menu
        anchorEl={partsAnchorEl}
        open={isPartsMenuOpen}
        onClose={() => setPartsAnchorEl(null)}
        PaperProps={{
          sx: {
            mt: 1,
            boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
            borderRadius: '8px',
            minWidth: '280px',
            maxHeight: '70vh',
            padding: 0.5,
          },
        }}
      >
        {/* "Full score" — every instrument, at the score's own size */}
        <MenuItem
          onClick={() => {
            selectView(SCORE_VIEW_ID);
            setPartsAnchorEl(null);
          }}
          sx={{
            py: 1,
            px: 1.5,
            gap: 1.5,
            borderRadius: '6px',
            color: 'text.primary',
            fontWeight: 600,
            '&:hover': { bgcolor: 'rgba(0,0,0,0.04)' },
          }}
        >
          <ViewCheck active={allPartsVisible} />
          <Typography variant="body2" fontWeight={600} sx={{ flex: 1 }}>
            {t.fullScore || 'Full score'}
          </Typography>
          <ViewSizeChip
            label={
              activeViewId === SCORE_VIEW_ID
                ? formatNoteSize(props.layoutConfig?.staffLineSpacing)
                : t.allParts || 'All parts'
            }
          />
        </MenuItem>

        {groupViews.length > 0 && <Divider sx={{ my: 0.5 }} />}
        {groupViews.length > 0 && <MenuSectionLabel text={t.instrumentGroups || 'Groups'} />}

        {groupViews.map((view) => {
          const isActive = activeViewId === view.id;

          return (
            <MenuItem
              key={view.id}
              onClick={() => {
                selectView(view.id);
                setPartsAnchorEl(null);
              }}
              sx={{
                py: 0.9,
                px: 1.5,
                gap: 1.5,
                borderRadius: '6px',
                color: 'text.primary',
                '&:hover': { bgcolor: 'rgba(0,0,0,0.04)' },
              }}
            >
              <ViewCheck active={isActive} />
              <Typography variant="body2" fontWeight={isActive ? 700 : 500} sx={{ flex: 1 }}>
                {viewDisplayName(view, t)}
              </Typography>
              <ViewSizeChip
                label={
                  isActive
                    ? formatNoteSize(props.layoutConfig?.staffLineSpacing)
                    : `${view.partIds?.length ?? 0}`
                }
              />
            </MenuItem>
          );
        })}

        {onEditViews && (
          <MenuItem
            onClick={() => {
              setPartsAnchorEl(null);
              onEditViews();
            }}
            sx={{
              py: 0.75,
              px: 1.5,
              gap: 1.5,
              borderRadius: '6px',
              color: 'text.secondary',
              '&:hover': { bgcolor: 'rgba(0,0,0,0.04)', color: 'text.primary' },
            }}
          >
            <Box sx={{ width: 18 }} />
            <Typography variant="caption" fontWeight={600}>
              {t.editGroups || 'Edit groups…'}
            </Typography>
          </MenuItem>
        )}

        <Divider sx={{ my: 0.5 }} />
        <MenuSectionLabel text={t.instruments || 'Instruments'} />

        {/* One row per part: the name selects that part alone, the tick toggles it */}
        {Boolean(partsAnchorEl) &&
          (() => {
            const parts = props.score?.parts ?? [];
            const partLabels = formatPartLabels(parts, t.part || 'Part');
            const totalVisible =
              instrumentSettings?.filter((s) => s.visible).length ?? parts.length ?? 1;

            return parts.map((part, idx) => {
              const setting = instrumentSettings?.find((s) => s.partIndex === idx);
              const isVisible = setting ? setting.visible : true;
              const isLastVisible = isVisible && totalVisible <= 1;
              const isActive = activeViewId === part.id;

              return (
                <MenuItem
                  key={part.id ?? idx}
                  onClick={() => {
                    selectView(part.id);
                    setPartsAnchorEl(null);
                  }}
                  sx={{
                    py: 0.9,
                    px: 1.5,
                    gap: 1.5,
                    borderRadius: '6px',
                    color: 'text.primary',
                    '&:hover': { bgcolor: 'rgba(0,0,0,0.04)' },
                  }}
                >
                  <Box
                    component="span"
                    onClick={(e) => {
                      // The tick is the old multi-select: it adds or removes this part from
                      // whatever is on screen, rather than jumping to its own view.
                      e.stopPropagation();
                      if (!isLastVisible) onTogglePartVisibility?.(idx);
                    }}
                    sx={{
                      width: 18,
                      height: 18,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: '4px',
                      color: isVisible ? 'primary.main' : 'transparent',
                      cursor: isLastVisible ? 'not-allowed' : 'pointer',
                      '&:hover': { bgcolor: isLastVisible ? 'transparent' : 'rgba(0,0,0,0.06)' },
                    }}
                  >
                    <HeroIcon icon={Check} sx={{ fontSize: 16 }} />
                  </Box>
                  <Typography variant="body2" fontWeight={isActive ? 700 : 400} sx={{ flex: 1 }}>
                    {partLabels[idx] || part.name || `${t.part || 'Part'} ${idx + 1}`}
                  </Typography>
                  {isActive && (
                    <ViewSizeChip label={formatNoteSize(props.layoutConfig?.staffLineSpacing)} />
                  )}
                </MenuItem>
              );
            });
          })()}

        {isEditMode && [
          <Divider key="add-instrument-divider" sx={{ my: 0.5 }} />,
          // Add Instrument
          <MenuItem
            key="add-instrument-item"
            onClick={() => {
              setPartsAnchorEl(null);
              onInstruments?.();
            }}
            sx={{
              py: 0.9,
              px: 1.5,
              gap: 1.5,
              borderRadius: '6px',
              color: 'primary.main',
              '&:hover': { bgcolor: 'rgba(51, 168, 84, 0.06)' },
            }}
          >
            <HeroIcon icon={MusicNote} sx={{ fontSize: 16, color: 'primary.main' }} />
            <Typography variant="body2" fontWeight={600} color="primary.main">
              {t.addInstrument || 'Add instrument'}
            </Typography>
          </MenuItem>,
        ]}

        {onToggleConcertPitch && [
          <Divider key="concert-pitch-divider" sx={{ my: 0.5 }} />,
          <MenuItem
            key="concert-pitch-item"
            onClick={() => {
              setPartsAnchorEl(null);
              onToggleConcertPitch();
            }}
            sx={{
              py: 0.9,
              px: 1.5,
              gap: 1.5,
              borderRadius: '6px',
              color: isConcertPitch ? 'primary.main' : 'text.primary',
              '&:hover': { bgcolor: 'rgba(0,0,0,0.04)' },
            }}
          >
            <Box
              sx={{
                width: 18,
                height: 18,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '4px',
                bgcolor: isConcertPitch ? 'primary.main' : 'transparent',
                color: isConcertPitch ? '#fff' : 'transparent',
                border: '1px solid',
                borderColor: isConcertPitch ? 'primary.main' : 'divider',
              }}
            >
              <HeroIcon icon={Check} sx={{ fontSize: 16 }} />
            </Box>
            <Typography variant="body2" fontWeight={isConcertPitch ? 600 : 500}>
              {t.concertPitch || 'Concert Pitch'}
            </Typography>
          </MenuItem>,
        ]}
      </Menu>

      <Menu
        anchorEl={playAnchorEl}
        open={isPlayMenuOpen}
        onClose={handlePlayMenuClose}
        PaperProps={{
          sx: {
            borderRadius: '12px',
            mt: 1,
            minWidth: 280,
            boxShadow: '0 4px 20px rgba(0,0,0,0.1)',
          },
        }}
      >
        {onOpenMixer && (
          <MenuItem
            onClick={() => {
              handlePlayMenuClose();
              handlePremiumAction(onOpenMixer, t.mixer || 'Mixer');
            }}
          >
            <Stack direction="row" spacing={1.5} alignItems="center">
              <PremiumBadge invisible={isPremiumUser}>
                <LucideIcon
                  icon={MixerIcon}
                  sx={{ fontSize: 18, color: 'text.secondary', opacity: isPremiumUser ? 1 : 0.6 }}
                />
              </PremiumBadge>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {t.mixer || 'Mixer'}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                  {t.mixerMenuHint || 'Levels, stereo and reverb per instrument'}
                </Typography>
              </Box>
            </Stack>
          </MenuItem>
        )}

        {isLearningMode && [
          <Divider key="practice-divider" sx={{ my: 1 }} />,
          <Box key="practice-settings" sx={{ px: 2, py: 0.5 }}>
            <Typography
              variant="caption"
              color="text.secondary"
              fontWeight={700}
              sx={{ mb: 1, display: 'block', letterSpacing: '0.05em' }}
            >
              {t.practiceSettings || 'PRACTICE SETTINGS'}
            </Typography>
            <Stack spacing={1}>
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={waitMode}
                    onChange={(e) => onWaitModeToggle?.(e.target.checked)}
                  />
                }
                label={
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {t.waitMode || 'Wait Mode'}
                  </Typography>
                }
                onClick={(e) => e.stopPropagation()}
                sx={{
                  ml: 0,
                  mr: 0,
                  justifyContent: 'space-between',
                  width: '100%',
                  flexDirection: 'row-reverse',
                }}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={ignoreOctaves}
                    onChange={(e) => onIgnoreOctavesToggle?.(e.target.checked)}
                  />
                }
                label={
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {t.ignoreOctaves || 'Ignore Octaves'}
                  </Typography>
                }
                onClick={(e) => e.stopPropagation()}
                sx={{
                  ml: 0,
                  mr: 0,
                  justifyContent: 'space-between',
                  width: '100%',
                  flexDirection: 'row-reverse',
                }}
              />
            </Stack>
          </Box>,
        ]}

        <Divider sx={{ my: 1 }} />
        <Box sx={{ px: 2, py: 0.5, pb: 1.5 }}>
          <Typography
            variant="caption"
            color="text.secondary"
            fontWeight={700}
            sx={{ mb: 1, display: 'block', letterSpacing: '0.05em' }}
          >
            {(t.tabPlayback || 'PLAYBACK').toUpperCase()}
          </Typography>
          <PlaybackTab
            playbackSpeed={playbackSpeed}
            onPlaybackSpeedChange={onPlaybackSpeedChange}
            playbackEngine={playbackEngine}
            onPlaybackEngineChange={onPlaybackEngineChange}
            reverbLevel={reverbLevel}
            onReverbLevelChange={onReverbLevelChange}
            isSwing={isSwing}
            onToggleSwing={onToggleSwing}
            isExpressive={isExpressive}
            onToggleExpressive={onToggleExpressive}
            orientation="vertical"
          />
        </Box>
      </Menu>

      <Menu
        anchorEl={zoomAnchorEl}
        open={isZoomMenuOpen}
        onClose={handleZoomClose}
        PaperProps={{
          sx: {
            p: 2,
            minWidth: 200,
            borderRadius: '12px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.1)',
          },
        }}
      >
        <Typography
          variant="caption"
          color="text.secondary"
          fontWeight={700}
          sx={{ mb: 1, display: 'block', letterSpacing: '0.05em' }}
        >
          {(t.zoomLevel || 'ZOOM LEVEL').toUpperCase()}
        </Typography>
        <Box sx={{ px: 1, py: 1 }} onClick={(e) => e.stopPropagation()}>
          <Stack direction="row" spacing={2} alignItems="center">
            <IconButton size="small" onClick={onZoomOut}>
              <HeroIcon icon={ZoomOutIcon} sx={{ fontSize: 18 }} />
            </IconButton>
            <Box sx={{ flex: 1, px: 1, display: 'flex', alignItems: 'center' }}>
              <Slider
                value={zoomLevel * 100}
                min={25}
                max={200}
                step={25}
                onChange={(_, value) => onZoomChange?.((value as number) / 100)}
                sx={{ color: 'primary.main' }}
              />
            </Box>
            <IconButton size="small" onClick={onZoomIn}>
              <HeroIcon icon={ZoomInIcon} sx={{ fontSize: 18 }} />
            </IconButton>
          </Stack>
        </Box>
      </Menu>
    </>
  );

  /**
   * One icon per palette tab, drawn as one outline set, and shared by the
   * desktop rail and the phone tab strip.
   */
  const navIcons: Record<string, React.ReactNode> = {
    score: <HeroIcon icon={Article} sx={{ fontSize: 22 }} />,
    blocks: <HeroIcon icon={Extension} sx={{ fontSize: 22 }} />,
    edit: <HeroIcon icon={Edit} sx={{ fontSize: 22 }} />,
    note: <HeroIcon icon={MusicNote} sx={{ fontSize: 22 }} />,
    expression: <RailExpressionIcon sx={{ fontSize: 22 }} />,
    ornaments: <RailOrnamentsIcon sx={{ fontSize: 22 }} />,
    lines: <RailLinesIcon sx={{ fontSize: 22 }} />,
    engraving: <LucideIcon icon={PenTool} sx={{ fontSize: 22 }} />,
    measures: <RailMeasuresIcon sx={{ fontSize: 22 }} />,
    repeatsAndBars: <RailRepeatsIcon sx={{ fontSize: 22 }} />,
    engraveLayout: <HeroIcon icon={AdjustmentsHorizontalIcon} sx={{ fontSize: 22 }} />,
    engravePage: <HeroIcon icon={Article} sx={{ fontSize: 22 }} />,
    engraveBeams: <HeroIcon icon={MusicNote} sx={{ fontSize: 22 }} />,
    engraveCurves: <LucideIcon icon={Spline} sx={{ fontSize: 22 }} />,
    engraveNoteheads: <HeroIcon icon={SwatchIcon} sx={{ fontSize: 22 }} />,
    text: <RailTextIcon sx={{ fontSize: 22 }} />,
    tab: <RailTabIcon sx={{ fontSize: 22 }} />,
    drums: <RailDrumIcon sx={{ fontSize: 22 }} />,
  };

  // ─── Vertical palette (sidebar mode) ─────────────────────────────────────
  if (orientation === 'vertical') {
    /**
     * Built from the shared `paletteTabs` list, so the rail and the phone tab
     * strip can never disagree about which palettes exist.
     */
    const navItems = paletteTabs.map((tab) => ({
      id: tab.id,
      label: (t as unknown as Record<string, string>)[tab.labelKey] || tab.fallback,
      icon: navIcons[tab.id],
    }));

    const sidebarW = 72;
    const submenuW = 280;

    if (onlyPlayback) {
      return showPlayButton ? (
        <Paper
          elevation={0}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 1.5,
            py: 0.5,
            borderBottom: '1px solid',
            borderColor: 'divider',
            bgcolor: 'background.paper',
            borderRadius: 0,
            minHeight: 44,
            width: '100%',
            ...sx,
          }}
        >
          {/* Play / Stop button */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              bgcolor: isPlaying || isPaused ? 'rgba(237, 137, 54, 0.1)' : 'rgba(51, 168, 84, 0.1)',
              border: '1px solid',
              borderColor:
                isPlaying || isPaused ? 'rgba(237, 137, 54, 0.3)' : 'rgba(51, 168, 84, 0.3)',
              borderRadius: '8px',
              overflow: 'hidden',
            }}
          >
            <Tooltip title={isPlaying ? t.pause : isPaused ? t.resume : t.playTooltip}>
              <IconButton
                size="small"
                onClick={() => (isPlaying ? onPause?.() : onPlay?.())}
                sx={{
                  width: 32,
                  height: 32,
                  color: isPlaying || isPaused ? '#d97706' : 'primary.main',
                  borderRadius: 0,
                  '&:hover': { bgcolor: 'rgba(0,0,0,0.05)' },
                }}
              >
                {isPlaying ? (
                  <HeroIcon icon={Pause} sx={{ fontSize: 18 }} />
                ) : (
                  <HeroIcon icon={PlayArrow} sx={{ fontSize: 18 }} />
                )}
              </IconButton>
            </Tooltip>
            {(isPlaying || isPaused) && (
              <>
                <Divider orientation="vertical" flexItem sx={{ my: 0.75, opacity: 0.3 }} />
                <Tooltip title={t.stopTooltip}>
                  <IconButton
                    size="small"
                    onClick={() => onStop?.()}
                    sx={{
                      width: 32,
                      height: 32,
                      color: '#d97706',
                      borderRadius: 0,
                      '&:hover': { bgcolor: 'rgba(0,0,0,0.05)' },
                    }}
                  >
                    <HeroIcon icon={Stop} sx={{ fontSize: 18 }} />
                  </IconButton>
                </Tooltip>
              </>
            )}
            <Divider orientation="vertical" flexItem sx={{ my: 0.75, opacity: 0.3 }} />
            <Tooltip
              title={
                isLearningMode
                  ? t.playbackAndLearningOptions || 'Playback & Learning Options'
                  : t.playbackOptions || 'Playback Options'
              }
            >
              <IconButton
                size="small"
                onClick={handlePlayMenuClick}
                sx={{
                  width: 20,
                  height: 32,
                  color: isPlaying || isPaused ? '#d97706' : 'primary.main',
                  borderRadius: 0,
                  '&:hover': { bgcolor: 'rgba(0,0,0,0.05)' },
                }}
              >
                <HeroIcon icon={ArrowDropDown} sx={{ fontSize: 14 }} />
              </IconButton>
            </Tooltip>
          </Box>
          {onToggleMetronome && (
            <Tooltip
              title={
                isMetronome ? t.metronomeOn || 'Metronome: On' : t.metronomeOff || 'Metronome: Off'
              }
            >
              <IconButton
                size="small"
                onClick={onToggleMetronome}
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: '8px',
                  bgcolor: isMetronome ? 'rgba(51, 168, 84, 0.12)' : 'transparent',
                  color: isMetronome ? 'primary.main' : 'text.secondary',
                  border: '1px solid',
                  borderColor: isMetronome ? 'rgba(51, 168, 84, 0.3)' : 'divider',
                  '&:hover': {
                    bgcolor: isMetronome ? 'rgba(51, 168, 84, 0.2)' : 'rgba(0,0,0,0.05)',
                  },
                }}
              >
                <LucideIcon icon={MetronomeIconLucide} sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          )}
          {onOpenPageTurner && (
            <Tooltip title={t.pageTurnerTitle || 'Smart Page Turner'}>
              <IconButton
                size="small"
                onClick={() => handlePremiumAction(() => onOpenPageTurner?.(), t.pageTurnerTitle)}
                data-testid="page-turner-button-playback-only"
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: '8px',
                  bgcolor: isPageTurnerActive ? 'rgba(16, 185, 129, 0.14)' : 'transparent',
                  color: isPageTurnerActive ? '#10b981' : 'text.secondary',
                  border: '1px solid',
                  borderColor: isPageTurnerActive ? 'rgba(16, 185, 129, 0.35)' : 'divider',
                  '&:hover': {
                    bgcolor: isPageTurnerActive ? 'rgba(16, 185, 129, 0.22)' : 'rgba(0,0,0,0.05)',
                  },
                }}
              >
                <HeroIcon icon={MenuBook} sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          )}
          {renderSharedMenus()}
        </Paper>
      ) : (
        <>{renderSharedMenus()}</>
      );
    }

    return (
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          height: '100vh',
          '@supports (height: 100dvh)': { height: '100dvh' },
          ...sx,
        }}
      >
        {/* ── Play bar (thin horizontal strip at top) ─────────────────────── */}
        {!hidePlayback &&
          (showPlayButton ? (
            <Paper
              elevation={0}
              data-analytics-context="top_bar"
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                px: 1.5,
                py: 0.5,
                borderBottom: '1px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
                borderRadius: 0,
                minHeight: 44,
                flexShrink: 0,
                width: activeTab && !floatSubmenu ? sidebarW + submenuW : sidebarW,
                transition: 'width 0.22s ease',
              }}
            >
              {/* Play / Stop button */}
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  bgcolor:
                    isPlaying || isPaused ? 'rgba(237, 137, 54, 0.1)' : 'rgba(51, 168, 84, 0.1)',
                  border: '1px solid',
                  borderColor:
                    isPlaying || isPaused ? 'rgba(237, 137, 54, 0.3)' : 'rgba(51, 168, 84, 0.3)',
                  borderRadius: '8px',
                  overflow: 'hidden',
                }}
              >
                <Tooltip title={isPlaying ? t.pause : isPaused ? t.resume : t.playTooltip}>
                  <IconButton
                    size="small"
                    data-analytics-label={isPlaying ? 'playback_pause' : 'playback_play'}
                    onClick={() => (isPlaying ? onPause?.() : onPlay?.())}
                    sx={{
                      width: 32,
                      height: 32,
                      color: isPlaying || isPaused ? '#d97706' : 'primary.main',
                      borderRadius: 0,
                      '&:hover': { bgcolor: 'rgba(0,0,0,0.05)' },
                    }}
                  >
                    {isPlaying ? (
                      <HeroIcon icon={Pause} sx={{ fontSize: 18 }} />
                    ) : (
                      <HeroIcon icon={PlayArrow} sx={{ fontSize: 18 }} />
                    )}
                  </IconButton>
                </Tooltip>
                {(isPlaying || isPaused) && (
                  <>
                    <Divider orientation="vertical" flexItem sx={{ my: 0.75, opacity: 0.3 }} />
                    <Tooltip title={t.stopTooltip}>
                      <IconButton
                        size="small"
                        data-analytics-label="playback_stop"
                        onClick={() => onStop?.()}
                        sx={{
                          width: 32,
                          height: 32,
                          color: '#d97706',
                          borderRadius: 0,
                          '&:hover': { bgcolor: 'rgba(0,0,0,0.05)' },
                        }}
                      >
                        <HeroIcon icon={Stop} sx={{ fontSize: 18 }} />
                      </IconButton>
                    </Tooltip>
                  </>
                )}
                <Divider orientation="vertical" flexItem sx={{ my: 0.75, opacity: 0.3 }} />
                <Tooltip
                  title={
                    isLearningMode
                      ? t.playbackAndLearningOptions || 'Playback & Learning Options'
                      : t.playbackOptions || 'Playback Options'
                  }
                >
                  <IconButton
                    size="small"
                    data-analytics-label="playback_options_menu"
                    onClick={handlePlayMenuClick}
                    sx={{
                      width: 20,
                      height: 32,
                      color: isPlaying || isPaused ? '#d97706' : 'primary.main',
                      borderRadius: 0,
                      '&:hover': { bgcolor: 'rgba(0,0,0,0.05)' },
                    }}
                  >
                    <HeroIcon icon={ArrowDropDown} sx={{ fontSize: 14 }} />
                  </IconButton>
                </Tooltip>
              </Box>
              {onToggleMetronome && (
                <Tooltip
                  title={
                    isMetronome
                      ? t.metronomeOn || 'Metronome: On'
                      : t.metronomeOff || 'Metronome: Off'
                  }
                >
                  <IconButton
                    size="small"
                    data-analytics-label="toggle_metronome"
                    onClick={onToggleMetronome}
                    sx={{
                      width: 32,
                      height: 32,
                      borderRadius: '8px',
                      bgcolor: isMetronome ? 'rgba(51, 168, 84, 0.12)' : 'transparent',
                      color: isMetronome ? 'primary.main' : 'text.secondary',
                      border: '1px solid',
                      borderColor: isMetronome ? 'rgba(51, 168, 84, 0.3)' : 'transparent',
                      '&:hover': {
                        bgcolor: isMetronome ? 'rgba(51, 168, 84, 0.2)' : 'rgba(0,0,0,0.05)',
                      },
                    }}
                  >
                    <LucideIcon icon={MetronomeIconLucide} sx={{ fontSize: 16 }} />
                  </IconButton>
                </Tooltip>
              )}
              {onOpenPageTurner && (
                <Tooltip title={t.pageTurnerTitle || 'Smart Page Turner'}>
                  <IconButton
                    size="small"
                    onClick={() =>
                      handlePremiumAction(() => onOpenPageTurner?.(), t.pageTurnerTitle)
                    }
                    data-testid="page-turner-button"
                    data-analytics-label="smart_page_turner"
                    sx={{
                      width: 32,
                      height: 32,
                      borderRadius: '8px',
                      bgcolor: isPageTurnerActive ? 'rgba(16, 185, 129, 0.14)' : 'transparent',
                      color: isPageTurnerActive ? '#10b981' : 'text.secondary',
                      border: '1px solid',
                      borderColor: isPageTurnerActive ? 'rgba(16, 185, 129, 0.38)' : 'transparent',
                      '&:hover': {
                        bgcolor: isPageTurnerActive
                          ? 'rgba(16, 185, 129, 0.22)'
                          : 'rgba(0,0,0,0.05)',
                      },
                    }}
                  >
                    <HeroIcon icon={MenuBook} sx={{ fontSize: 16 }} />
                  </IconButton>
                </Tooltip>
              )}
              {renderSharedMenus()}
            </Paper>
          ) : (
            renderSharedMenus()
          ))}

        {/* ── Sidebar + submenu panel ──────────────────────────────────────── */}
        <Box
          sx={{
            display: 'flex',
            flex: 1,
            minHeight: 0,
            // A floating panel hangs outside the rail, so it must not be clipped to it.
            overflow: floatSubmenu ? 'visible' : 'hidden',
            position: 'relative',
          }}
        >
          {/* Left icon sidebar */}
          <Paper
            elevation={0}
            data-analytics-context="palette_rail"
            sx={{
              width: sidebarW,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              py: 1,
              gap: 0,
              borderRight: '1px solid',
              borderColor: 'divider',
              borderRadius: 0,
              // A step off the panel's white, so rail → panel reads as a
              // hierarchy rather than two white columns split by a hairline.
              bgcolor: (theme) =>
                theme.palette.mode === 'dark' ? 'background.default' : PALETTE_SUBTLE_BG,
              height: '100%',
              // A phone on its side is about 320px tall: the rail scrolls rather than
              // cutting off the tabs and inputs at the bottom.
              overflowY: 'auto',
              overflowX: 'hidden',
              // A drag that reaches the end stops here instead of scrolling the page or score.
              overscrollBehavior: 'contain',
            }}
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              const isTruncated = item.label.length > 10;
              return (
                // The label is already on screen; the tooltip is only worth
                // showing where the rail had to cut it short.
                <Tooltip key={item.id} title={isTruncated ? item.label : ''} placement="right">
                  <Box
                    role="tab"
                    aria-selected={isActive}
                    aria-label={item.label}
                    data-analytics-label={`tab:${item.id}`}
                    onClick={() => setActiveTab(isActive ? '' : item.id)}
                    sx={{
                      width: '100%',
                      height: 48,
                      mb: 1.5,
                      position: 'relative',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease-in-out',
                      color: isActive
                        ? isEngraveMode
                          ? '#0284c7'
                          : 'primary.main'
                        : 'text.secondary',
                      '&::before': {
                        content: '""',
                        position: 'absolute',
                        left: 0,
                        top: '15%',
                        bottom: '15%',
                        width: 3,
                        bgcolor: isEngraveMode ? '#0284c7' : 'primary.main',
                        borderRadius: '0 4px 4px 0',
                        opacity: isActive ? 1 : 0,
                        transition: 'opacity 0.2s, transform 0.2s',
                        transform: isActive ? 'scaleY(1)' : 'scaleY(0.5)',
                      },
                      '&:hover': {
                        color: isEngraveMode ? '#0284c7' : 'primary.main',
                        '& .MuiTypography-root': { opacity: 1 },
                      },
                    }}
                  >
                    {item.icon}
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.6rem',
                        fontWeight: isActive ? 800 : 700,
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase',
                        mt: 0.6,
                        lineHeight: 1,
                        color: 'inherit',
                        opacity: isActive ? 1 : 0.75,
                        transition: 'all 0.2s',
                      }}
                    >
                      {isTruncated ? `${item.label.slice(0, 9)}.` : item.label}
                    </Typography>
                  </Box>
                </Tooltip>
              );
            })}

            {/*
              Workspace and input tools — the on-screen keyboard, MIDI, humming,
              AI and the shortcut list. Anything that acts on the score itself
              lives in the Score palette, the first tab above.
            */}
            <Box sx={{ mt: 'auto', pt: 1, width: '100%' }}>
              <Divider sx={{ mb: 0.75, mx: 1.5 }} />
              {isEditMode && (
                <Typography
                  variant="caption"
                  sx={{
                    display: 'block',
                    textAlign: 'center',
                    fontSize: '0.55rem',
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    color: 'text.disabled',
                    mb: 0.5,
                  }}
                >
                  {t.inputTools || 'Input'}
                </Typography>
              )}
              <Box
                sx={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  gap: 0.25,
                  px: 0.5,
                }}
              >
                {isEditMode && (
                  <Tooltip
                    title={showKeyboard ? t.hideKeyboard : t.showKeyboard}
                    placement="right"
                    disableInteractive
                  >
                    <IconButton
                      size="small"
                      onClick={onToggleKeyboard}
                      data-analytics-label="toggle_virtual_keyboard"
                      sx={{
                        width: 30,
                        height: 30,
                        color: showKeyboard ? 'primary.main' : 'text.secondary',
                      }}
                    >
                      <LucideIcon icon={KeyboardIcon} sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
                {isEditMode && onToggleQuickActionsHidden && (
                  <Tooltip
                    title={quickActionsHidden ? t.quickActionsShow : t.quickActionsHide}
                    placement="right"
                    disableInteractive
                  >
                    <IconButton
                      size="small"
                      onClick={onToggleQuickActionsHidden}
                      aria-label={quickActionsHidden ? t.quickActionsShow : t.quickActionsHide}
                      aria-pressed={!quickActionsHidden}
                      data-analytics-label="toggle_quick_actions"
                      sx={{
                        width: 30,
                        height: 30,
                        color: !quickActionsHidden ? 'primary.main' : 'text.secondary',
                      }}
                    >
                      <LucideIcon icon={QuickActionsIcon} sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
                {isEditMode && onToggleFingerDraw && (
                  <Tooltip
                    title={isFingerDraw ? t.stopDrawingNotes : t.drawNotes}
                    placement="right"
                  >
                    <IconButton
                      size="small"
                      onClick={onToggleFingerDraw}
                      aria-pressed={!!isFingerDraw}
                      data-analytics-label="toggle_finger_draw"
                      sx={{
                        width: 30,
                        height: 30,
                        color: isFingerDraw ? 'primary.main' : 'text.secondary',
                      }}
                    >
                      <LucideIcon icon={DrawIcon} sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
                {isEditMode && showMidiButton && (
                  <Tooltip
                    title={isMidiActive ? t.hideMidiInput : t.midiInputTooltip}
                    placement="right"
                  >
                    <IconButton
                      size="small"
                      onClick={() => handlePremiumAction(() => onMidiToggle?.(), t.midiInput)}
                      data-analytics-label="toggle_midi_input"
                      sx={{
                        width: 30,
                        height: 30,
                        color: isMidiActive ? 'primary.main' : 'text.secondary',
                      }}
                    >
                      <HeroIcon icon={MidiIcon} sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
                {isEditMode && (
                  <Tooltip
                    title={t.pedalSettings || 'Page-Turner Pedals (BLE / MIDI)'}
                    placement="right"
                  >
                    <IconButton
                      size="small"
                      onClick={handleOpenPedalSettings}
                      data-analytics-label="pedal_settings"
                      sx={{
                        width: 30,
                        height: 30,
                        color: 'text.secondary',
                        '&:hover': { color: 'primary.main' },
                      }}
                    >
                      <PedalIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
                {onOpenPageTurner && (
                  <Tooltip title={t.pageTurnerTitle || 'Smart Page Turner'} placement="right">
                    <IconButton
                      size="small"
                      onClick={() =>
                        handlePremiumAction(() => onOpenPageTurner?.(), t.pageTurnerTitle)
                      }
                      data-testid="page-turner-button-rail"
                      data-analytics-label="smart_page_turner"
                      sx={{
                        width: 30,
                        height: 30,
                        color: isPageTurnerActive ? '#10b981' : 'text.secondary',
                        bgcolor: isPageTurnerActive ? 'rgba(16, 185, 129, 0.14)' : 'transparent',
                        '&:hover': { color: '#10b981' },
                      }}
                    >
                      <HeroIcon icon={MenuBook} sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
                {isEditMode && (
                  <Tooltip
                    title={
                      isHumming ? t.stopHumming || 'Stop Humming' : t.humToScore || 'Hum-to-Score'
                    }
                    placement="right"
                  >
                    <IconButton
                      size="small"
                      onClick={() => onToggleHumming?.()}
                      data-analytics-label="hum_to_score"
                      sx={{
                        width: 30,
                        height: 30,
                        color: isHumming ? '#ef4444' : 'text.secondary',
                      }}
                    >
                      <HeroIcon icon={MicIcon} sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
                {isEditMode && (
                  <Tooltip title={t.aiFeatures} placement="right">
                    <IconButton
                      size="small"
                      onClick={handleAiClick}
                      data-analytics-label="ai_features_menu"
                      sx={{ width: 30, height: 30, color: 'primary.main' }}
                    >
                      <HeroIcon icon={AutoAwesomeIcon} sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
                {!hasEditPalette && (
                  <Tooltip title={t.zoomLevel || 'Zoom'} placement="right">
                    <IconButton
                      size="small"
                      onClick={handleZoomClick}
                      data-analytics-label="zoom_menu"
                      sx={{ width: 30, height: 30, color: 'text.secondary' }}
                    >
                      <HeroIcon icon={ZoomInIcon} sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
              </Box>

              {/*
                One control for the palette tier, for the whole palette. It used
                to be a "Show all notation" button repeated at the foot of every
                panel; a setting that governs all of them belongs in one place.
              */}
              <Divider sx={{ mt: 1, mx: 1.5 }} />
              <Tooltip
                title={
                  advancedPalette
                    ? t.hideAllNotation || 'Hide advanced notation'
                    : t.showAllNotation || 'Show all notation'
                }
                placement="right"
              >
                <Box
                  role="button"
                  tabIndex={0}
                  data-analytics-label="toggle_advanced_palette"
                  onClick={toggleAdvancedPalette}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleAdvancedPalette();
                    }
                  }}
                  sx={{
                    mt: 1,
                    py: 0.75,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 0.4,
                    cursor: 'pointer',
                    color: advancedPalette ? 'primary.main' : 'text.secondary',
                    '&:hover': { color: 'primary.main', bgcolor: 'action.hover' },
                    '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
                  }}
                >
                  <Box sx={{ position: 'relative', display: 'flex' }}>
                    <HeroIcon icon={MenuBook} sx={{ fontSize: 17 }} />
                    {/* Basic hides buttons; the pulse says the rest are one click away. */}
                    {!advancedPalette && (
                      <Box
                        aria-hidden
                        sx={{
                          position: 'absolute',
                          top: -2,
                          right: -4,
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          bgcolor: 'primary.main',
                          // The ring grows and fades with transform and opacity only, which the
                          // compositor animates by itself. A box-shadow pulse had the page
                          // repaint every frame, forever — and each of those frames carried the
                          // score's canvases, which at a high zoom on a tablet cost most of it.
                          '@keyframes showAllPulse': {
                            '0%': { transform: 'scale(1)', opacity: 0.55 },
                            '70%': { transform: 'scale(2.7)', opacity: 0 },
                            '100%': { transform: 'scale(2.7)', opacity: 0 },
                          },
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            inset: 0,
                            borderRadius: '50%',
                            bgcolor: 'primary.main',
                            animation: 'showAllPulse 2s ease-out infinite',
                            willChange: 'transform, opacity',
                          },
                          '@media (prefers-reduced-motion: reduce)': {
                            '&::after': { animation: 'none', opacity: 0 },
                          },
                        }}
                      />
                    )}
                  </Box>
                  <Typography
                    variant="caption"
                    sx={{
                      fontSize: '0.5rem',
                      fontWeight: 800,
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                      lineHeight: 1,
                      textAlign: 'center',
                      px: 0.25,
                    }}
                  >
                    {advancedPalette ? t.allNotation || 'All' : t.basicNotation || 'Basic'}
                  </Typography>
                </Box>
              </Tooltip>
            </Box>
          </Paper>

          {/* Submenu panel — slides in when a sidebar item is selected */}
          {activeTab && (
            <Paper
              elevation={0}
              sx={{
                width: submenuW,
                flexShrink: 0,
                borderRight: '1px solid',
                borderColor: 'divider',
                borderRadius: 0,
                overflow: 'auto',
                overscrollBehavior: 'contain',
                ...(floatSubmenu
                  ? {
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: sidebarW,
                      zIndex: 2,
                      maxWidth: `calc(100vw - ${sidebarW + 16}px)`,
                    }
                  : {}),
                bgcolor: 'background.paper',
                py: 1.5,
                px: 1.5,
                display: 'flex',
                flexDirection: 'column',
                gap: 1.5,
                boxShadow: floatSubmenu
                  ? '8px 0 24px rgba(15, 23, 42, 0.14)' // lifted over the score it covers
                  : 'inset 4px 0 10px rgba(0,0,0,0.02)', // Subtle inset from sidebar
              }}
            >
              {/* ── Search Bar ── */}
              <Box sx={{ pb: 0.5, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <TextField
                  inputRef={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (e.target.value) setIsCustomizingPalette(false);
                  }}
                  placeholder={t.searchMenusPlaceholder}
                  variant="outlined"
                  size="small"
                  fullWidth
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2,
                      bgcolor: 'background.paper',
                      transition: 'box-shadow 0.15s ease',
                      '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(51, 168, 84, 0.18)' },
                      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                        borderColor: 'primary.main',
                        borderWidth: '1px',
                      },
                    },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <HeroIcon icon={MagnifyingGlassIcon} sx={{ fontSize: 18 }} />
                      </InputAdornment>
                    ),
                    endAdornment: searchQuery ? (
                      <InputAdornment position="end">
                        <IconButton
                          size="small"
                          aria-label={t.close || 'Clear search'}
                          data-analytics-label="palette_search_clear"
                          onClick={() => setSearchQuery('')}
                        >
                          <HeroIcon icon={Close} sx={{ fontSize: 16 }} />
                        </IconButton>
                      </InputAdornment>
                    ) : (
                      // The shortcut as a key cap, not tucked into the
                      // placeholder where it vanished on the first keystroke.
                      <InputAdornment position="end">
                        <Box
                          component="kbd"
                          sx={{
                            px: 0.6,
                            py: 0.1,
                            fontFamily: 'inherit',
                            fontSize: '0.65rem',
                            fontWeight: 600,
                            lineHeight: 1.6,
                            color: 'text.secondary',
                            bgcolor: (theme) =>
                              theme.palette.mode === 'dark' ? 'action.hover' : PALETTE_SUBTLE_BG,
                            border: '1px solid',
                            borderColor: 'divider',
                            borderRadius: '4px',
                          }}
                        >
                          {IS_MAC ? '⌘F' : 'Ctrl F'}
                        </Box>
                      </InputAdornment>
                    ),
                  }}
                />
                {/* Restore quick note bar button when user hid it */}
                {isEditMode && !isKidsMode && !showNoteInputStrip && (
                  <Tooltip title={t.showQuickNoteBar || 'Show quick note bar'}>
                    <IconButton
                      size="small"
                      aria-label={t.showQuickNoteBar || 'Show quick note bar'}
                      data-analytics-label="show_note_input_strip"
                      onClick={() => {
                        toggleNoteInputStrip();
                        trackViewerEvent('note_input_strip_toggle', { visible: true });
                      }}
                      sx={{
                        flexShrink: 0,
                        borderRadius: '8px',
                        border: '1px solid',
                        borderColor: 'divider',
                        color: 'text.secondary',
                        '&:hover': {
                          borderColor: 'primary.main',
                          color: 'primary.main',
                          bgcolor: 'action.hover',
                        },
                      }}
                    >
                      <HeroIcon icon={MusicNote} sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
                {/* Customize palette buttons toggle */}
                {isEditMode && !isKidsMode && activeTab !== 'tab' && (
                  <Tooltip
                    title={
                      isCustomizingPalette
                        ? t.doneCustomizingPalette || 'Done customizing'
                        : t.customizePaletteButtons || 'Customize palette buttons'
                    }
                  >
                    <IconButton
                      size="small"
                      aria-label={
                        isCustomizingPalette
                          ? t.doneCustomizingPalette || 'Done customizing'
                          : t.customizePaletteButtons || 'Customize palette buttons'
                      }
                      aria-pressed={isCustomizingPalette}
                      data-analytics-label="toggle_customize_palette"
                      onClick={toggleCustomizePalette}
                      sx={{
                        flexShrink: 0,
                        position: 'relative',
                        borderRadius: '8px',
                        border: '1px solid',
                        borderColor: isCustomizingPalette ? 'primary.main' : 'divider',
                        bgcolor: isCustomizingPalette ? 'rgba(51, 168, 84, 0.12)' : 'transparent',
                        color: isCustomizingPalette ? 'primary.main' : 'text.secondary',
                        '&:hover': {
                          borderColor: 'primary.main',
                          color: 'primary.main',
                          bgcolor: 'action.hover',
                        },
                      }}
                    >
                      <HeroIcon icon={AdjustmentsHorizontalIcon} sx={{ fontSize: 17 }} />
                      {!isCustomizingPalette && hiddenPaletteButtons.size > 0 && (
                        <Box
                          aria-hidden
                          sx={{
                            position: 'absolute',
                            top: 3,
                            right: 3,
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            bgcolor: 'primary.main',
                          }}
                        />
                      )}
                    </IconButton>
                  </Tooltip>
                )}
                {/* Floating over the score, the panel needs its own way to get out of the way. */}
                {floatSubmenu && (
                  <IconButton
                    size="small"
                    aria-label={t.close}
                    onClick={() => setActiveTab('')}
                    sx={{ flexShrink: 0 }}
                  >
                    <HeroIcon icon={Close} sx={{ fontSize: 18 }} />
                  </IconButton>
                )}
              </Box>

              {searchQuery ? (
                <PaletteSearchResults
                  query={searchQuery}
                  items={gatedSearchItems}
                  isPremium={isPremiumUser}
                />
              ) : isKidsMode ? (
                /* ── Kids mode: show only the Blocks palette ── */
                <BlocksTab {...props} orientation="vertical" onInsertBlock={props.onInsertBlock} />
              ) : (
                <>
                  {/*
                    One panel component for every palette tab, in both
                    orientations. The Ornaments and Text panels used to be
                    hand-written here and again as components for the phone,
                    which is how the two palettes ended up holding different
                    buttons.
                  */}
                  {activeTab === 'drums' && props.drumPieces && props.onEnterDrum && (
                    <DrumKitSection
                      pieces={props.drumPieces}
                      onEnter={props.onEnterDrum}
                      drumKeyOn={props.drumKeyOn}
                      onToggleDrumKey={props.onToggleDrumKey}
                      t={t as unknown as Record<string, string>}
                      layout="column"
                    />
                  )}
                  {activeTab === 'drums' ? (
                    <PalettePanel
                      tab="drums"
                      layout="column"
                      props={
                        {
                          ...props,
                          onOpenPedalSettings: handleOpenPedalSettings,
                          handleExportClick,
                        } as never
                      }
                      t={t as unknown as Record<string, string>}
                      // The specialist's tab: its buttons are never hidden behind the Basic tier.
                      advancedPalette
                      isPremium={isPremiumUser}
                      isFeaturePremium={isFeaturePremium}
                      onPremiumAction={handlePremiumAction}
                      hiddenItemIds={hiddenPaletteButtons}
                      pinnedItemIds={pinnedPaletteButtons}
                      activeProfile={activeProfile}
                      isCustomizing={isEditMode && isCustomizingPalette}
                      onToggleCustomize={isEditMode ? toggleCustomizePalette : undefined}
                      onToggleHideItem={toggleHiddenPaletteButton}
                      onTogglePinItem={togglePinnedPaletteButton}
                      onResetHidden={resetHiddenPaletteButtons}
                    />
                  ) : activeTab === 'tab' ? (
                    <GuitarTab
                      t={t}
                      engravedButtonStyle={engravedButtonStyle}
                      {...props}
                      isPremium={isPremiumUser}
                      onPremiumAction={handlePremiumAction}
                      orientation="vertical"
                    />
                  ) : (
                    <PalettePanel
                      tab={activeTab}
                      layout="column"
                      props={
                        {
                          ...props,
                          onOpenPedalSettings: handleOpenPedalSettings,
                          handleExportClick,
                        } as never
                      }
                      t={t as unknown as Record<string, string>}
                      advancedPalette={advancedPalette}
                      onShowAll={toggleAdvancedPalette}
                      isPremium={isPremiumUser}
                      isFeaturePremium={isFeaturePremium}
                      onPremiumAction={handlePremiumAction}
                      hiddenItemIds={hiddenPaletteButtons}
                      pinnedItemIds={pinnedPaletteButtons}
                      activeProfile={activeProfile}
                      isCustomizing={isEditMode && isCustomizingPalette}
                      onToggleCustomize={isEditMode ? toggleCustomizePalette : undefined}
                      onToggleHideItem={toggleHiddenPaletteButton}
                      onTogglePinItem={togglePinnedPaletteButton}
                      onResetHidden={resetHiddenPaletteButtons}
                    />
                  )}
                </>
              )}
            </Paper>
          )}
        </Box>

        {/* All menus that need to exist in DOM regardless of orientation */}
        {renderSharedMenus()}
      </Box>
    );
  }
  // ─── End vertical palette ─────────────────────────────────────────────────

  return (
    <Paper
      elevation={0}
      sx={{
        pt: 0.75,
        pb: 0.5,
        pl: { xs: 1, sm: 2 },
        pr: { xs: 1, sm: 1.5 },
        display: 'flex',
        flexDirection: 'row',
        // On a phone the controls take one row and the tabs and palette get the
        // full width below it. Side by side, the play button claimed a column
        // of its own and left the palette two thirds of a 375px screen.
        flexWrap: { xs: 'wrap', sm: 'nowrap' },
        columnGap: 1.5,
        rowGap: 0.5,
        bgcolor: 'background.paper',
        width: '100%',
        height: 'auto',
        borderRadius: 0,
        border: 'none',
        borderBottom: '1px solid',
        borderRight: 'none',
        borderColor: 'divider',
        ...sx,
      }}
    >
      {/* Column 1: Static Actions */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 1.5,
          px: { xs: 0, sm: 1.5 },
        }}
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {/* Play/Learn Controls */}
          {!hidePlayback && showPlayButton && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  bgcolor:
                    isPlaying || isPaused
                      ? isLearningMode
                        ? 'rgba(139, 92, 246, 0.1)'
                        : 'rgba(237, 137, 54, 0.1)'
                      : 'rgba(51, 168, 84, 0.1)',
                  border: '1px solid',
                  borderColor:
                    isPlaying || isPaused
                      ? isLearningMode
                        ? 'rgba(139, 92, 246, 0.3)'
                        : 'rgba(237, 137, 54, 0.3)'
                      : 'rgba(51, 168, 84, 0.3)',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  transition: 'all 0.2s',
                }}
              >
                <Tooltip
                  disableTouchListener
                  title={
                    isPlaying
                      ? t.pause
                      : isPaused
                        ? t.resume
                        : isLearningMode
                          ? t.playPracticeSession
                          : t.playTooltip
                  }
                >
                  <IconButton
                    size="small"
                    onClick={() => (isPlaying ? onPause?.() : onPlay?.())}
                    sx={{
                      width: 36,
                      height: 36,
                      color:
                        isPlaying || isPaused
                          ? isLearningMode
                            ? '#7c3aed'
                            : '#d97706'
                          : 'primary.main',
                      borderRadius: 0,
                      '&:hover': {
                        bgcolor: 'rgba(0, 0, 0, 0.05)',
                      },
                    }}
                  >
                    {isPlaying ? (
                      <HeroIcon icon={Pause} sx={{ fontSize: 20 }} />
                    ) : isLearningMode ? (
                      <HeroIcon icon={AutoAwesomeIcon} sx={{ fontSize: 20 }} />
                    ) : (
                      <HeroIcon icon={PlayArrow} sx={{ fontSize: 20 }} />
                    )}
                  </IconButton>
                </Tooltip>
                {(isPlaying || isPaused) && (
                  <Tooltip title={t.stopTooltip} disableTouchListener>
                    <IconButton
                      size="small"
                      onClick={() => onStop?.()}
                      sx={{
                        width: 36,
                        height: 36,
                        color: isLearningMode ? '#7c3aed' : '#d97706',
                        borderRadius: 0,
                        '&:hover': {
                          bgcolor: 'rgba(0, 0, 0, 0.05)',
                        },
                      }}
                    >
                      <HeroIcon icon={Stop} sx={{ fontSize: 20 }} />
                    </IconButton>
                  </Tooltip>
                )}
                <Divider
                  orientation="vertical"
                  flexItem
                  sx={{ my: 0.75, borderColor: 'inherit', opacity: 0.3 }}
                />
                <Tooltip title={t.playbackAndLearningOptions}>
                  <IconButton
                    size="small"
                    onClick={handlePlayMenuClick}
                    sx={{
                      width: { xs: 32, sm: 26 },
                      height: 36,
                      color:
                        isPlaying || isPaused
                          ? isLearningMode
                            ? '#7c3aed'
                            : '#d97706'
                          : 'primary.main',
                      borderRadius: 0,
                      '&:hover': {
                        bgcolor: 'rgba(0, 0, 0, 0.05)',
                      },
                    }}
                  >
                    <HeroIcon icon={ArrowDropDown} sx={{ fontSize: 14 }} />
                  </IconButton>
                </Tooltip>
              </Box>
              {onToggleMetronome && (
                <Tooltip
                  title={
                    isMetronome
                      ? t.metronomeOn || 'Metronome: On'
                      : t.metronomeOff || 'Metronome: Off'
                  }
                >
                  <IconButton
                    size="small"
                    onClick={onToggleMetronome}
                    sx={{
                      ml: 0.75,
                      width: 36,
                      height: 36,
                      borderRadius: '8px',
                      bgcolor: isMetronome ? 'rgba(51, 168, 84, 0.12)' : 'transparent',
                      color: isMetronome ? 'primary.main' : 'text.secondary',
                      border: '1px solid',
                      borderColor: isMetronome ? 'rgba(51, 168, 84, 0.3)' : 'divider',
                      '&:hover': {
                        bgcolor: isMetronome ? 'rgba(51, 168, 84, 0.2)' : 'rgba(0,0,0,0.05)',
                      },
                    }}
                  >
                    <LucideIcon icon={MetronomeIconLucide} sx={{ fontSize: 18 }} />
                  </IconButton>
                </Tooltip>
              )}
              {onOpenPageTurner && (
                <Tooltip title={t.pageTurnerTitle || 'Smart Page Turner'}>
                  <IconButton
                    size="small"
                    onClick={() =>
                      handlePremiumAction(() => onOpenPageTurner?.(), t.pageTurnerTitle)
                    }
                    data-testid="page-turner-button"
                    sx={{
                      ml: 0.5,
                      width: 36,
                      height: 36,
                      borderRadius: '8px',
                      bgcolor: isPageTurnerActive ? 'rgba(16, 185, 129, 0.14)' : 'transparent',
                      color: isPageTurnerActive ? '#10b981' : 'text.secondary',
                      border: '1px solid',
                      borderColor: isPageTurnerActive ? 'rgba(16, 185, 129, 0.38)' : 'divider',
                      '&:hover': {
                        bgcolor: isPageTurnerActive
                          ? 'rgba(16, 185, 129, 0.22)'
                          : 'rgba(0,0,0,0.05)',
                      },
                    }}
                  >
                    <HeroIcon icon={MenuBook} sx={{ fontSize: 18 }} />
                  </IconButton>
                </Tooltip>
              )}
            </Box>
          )}
        </Box>
      </Box>

      {/* Column 2: Submenus — hidden in vertical icon-strip mode */}
      {orientation === 'horizontal' && (
        <Box
          sx={{
            flex: 1,
            // On a phone this column dissolves into the toolbar's own wrapping
            // row, so its first row sits beside the play button and the tabs
            // and palette below span the whole width.
            display: { xs: 'contents', sm: 'flex' },
            flexDirection: 'column',
            minWidth: 0,
          }}
        >
          {isPlaying || isPaused ? (
            <PlaybackTimeline
              currentTime={playbackTime}
              subscribePlaybackTime={subscribePlaybackTime}
              duration={totalDuration}
              onSeek={onSeek}
              trackedNotes={trackedNotes}
            />
          ) : isLearningMode ? (
            <Box sx={{ height: '100%', display: 'flex', alignItems: 'center', pl: 2 }}>
              <Button
                variant="outlined"
                size="small"
                onClick={onWaterfallInstruments}
                sx={{ fontWeight: 600, textTransform: 'none', borderRadius: '4px' }}
              >
                {t.waterfallInstruments || 'Waterfall Instruments'}
              </Button>
            </Box>
          ) : (
            <>
              {/* Tabs Top Row */}
              <Box
                sx={{
                  mb: 0,
                  // On a phone the parts button and the action cluster join
                  // the toolbar's wrapping row too: parts beside play, and the
                  // actions on one full-width row instead of a three-row stack
                  // squeezed into the corner.
                  display: { xs: 'contents', sm: 'flex' },
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  // As tall as the play row in column 1 (36px buttons, 2px of
                  // border), so both columns share one centre line instead of
                  // these 30px buttons hugging the top.
                  minHeight: 38,
                }}
              >
                {/* Parts Visibility Dropdown in Top-Left of Toolbar (hidden in read-only mode when there is only 1 part) */}
                {props.score &&
                  (isEditMode || (props.score.parts?.length ?? 0) > 1) &&
                  (props.score.parts?.length ?? 0) > 0 &&
                  onTogglePartVisibility && (
                    <Button
                      size="small"
                      onClick={(e) => setPartsAnchorEl(e.currentTarget)}
                      endIcon={
                        <HeroIcon icon={ArrowDropDown} sx={{ fontSize: 14, opacity: 0.6 }} />
                      }
                      startIcon={<HeroIcon icon={MusicNote} sx={{ fontSize: 15 }} />}
                      sx={{
                        height: BUTTON_HEIGHT,
                        px: 1.25,
                        mr: 1,
                        gap: 0.5,
                        color: 'text.primary',
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: '6px',
                        fontWeight: 600,
                        fontSize: '0.75rem',
                        textTransform: 'none',
                        whiteSpace: 'nowrap',
                        minWidth: 'unset',
                        boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                        '&:hover': {
                          bgcolor: 'rgba(0,0,0,0.04)',
                          borderColor: 'rgba(0,0,0,0.25)',
                        },
                      }}
                    >
                      {(() => {
                        const totalParts = props.score?.parts?.length ?? 0;
                        const visibleCount =
                          instrumentSettings?.filter((s) => s.visible).length ?? totalParts;
                        return visibleCount === totalParts
                          ? t.score || 'Score'
                          : (t.partsCount || '{{visible}}/{{total}} Parts')
                              .replace('{{visible}}', String(visibleCount))
                              .replace('{{total}}', String(totalParts));
                      })()}
                    </Button>
                  )}

                {/* Column 3: Global Actions (Right side) */}
                <Box
                  data-analytics-context="top_bar"
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    // Wraps rather than forcing the toolbar wider than the
                    // screen: on a 375px phone this cluster alone measured
                    // 464px, which is what collapsed the tab strip to nothing.
                    flexWrap: 'wrap',
                    justifyContent: 'flex-end',
                    flexBasis:
                      isEditMode || isEngraveMode || isKidsMode
                        ? { xs: '100%', sm: 'auto' }
                        : 'auto',
                    ml: 'auto',
                    rowGap: 0.25,
                    columnGap: 0.5,
                    minWidth: 0,
                    // Compact enough on a phone that it stays two rows rather
                    // than five.
                    '& .MuiIconButton-root': { width: 30, height: 30 },
                    '& .MuiToggleButton-root': { minWidth: 30 },
                  }}
                >
                  {/*
                    Undo, redo and zoom live in the Edit palette now. The bar
                    keeps a zoom control only where that palette does not exist
                    — view-only and kids mode have no Edit tab, and zoom still
                    has to be reachable there.
                  */}
                  {!hasEditPalette && (
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <Tooltip title={t.zoomLevel || 'Zoom'}>
                        <Button
                          onClick={handleZoomClick}
                          data-analytics-label="zoom_menu"
                          size="small"
                          startIcon={<HeroIcon icon={ZoomInIcon} sx={{ fontSize: 16 }} />}
                          sx={{
                            ...topIconButtonProps,
                            width: 'auto',
                            minWidth: '64px',
                            px: 1,
                            typography: 'caption',
                            fontWeight: 700,
                          }}
                        >
                          {Math.round(zoomLevel * 100)}%
                        </Button>
                      </Tooltip>
                    </Box>
                  )}

                  {isEditMode && (
                    <Tooltip
                      title={
                        advancedPalette
                          ? t.hideAllNotation || 'Hide advanced notation'
                          : t.showAllNotation || 'Show all notation'
                      }
                    >
                      <ToggleButton
                        value="allNotation"
                        data-analytics-label="toggle_advanced_palette"
                        selected={advancedPalette}
                        onChange={toggleAdvancedPalette}
                        sx={{ ...toggleButtonStyle, border: 'none' }}
                      >
                        <HeroIcon icon={MenuBook} sx={{ fontSize: 18 }} />
                      </ToggleButton>
                    </Tooltip>
                  )}

                  {/* Keyboard */}
                  {isEditMode && (
                    <Tooltip title={showKeyboard ? t.hideKeyboard : t.showKeyboard}>
                      <ToggleButton
                        value="keyboard"
                        data-analytics-label="toggle_virtual_keyboard"
                        selected={showKeyboard}
                        onChange={onToggleKeyboard}
                        sx={{ ...toggleButtonStyle, border: 'none' }}
                      >
                        <LucideIcon icon={KeyboardIcon} sx={{ fontSize: 18 }} />
                      </ToggleButton>
                    </Tooltip>
                  )}

                  {/* Draw notes with a finger or a mouse */}
                  {isEditMode && onToggleFingerDraw && (
                    <Tooltip title={isFingerDraw ? t.stopDrawingNotes : t.drawNotes}>
                      <ToggleButton
                        value="draw"
                        data-analytics-label="toggle_finger_draw"
                        selected={!!isFingerDraw}
                        onChange={onToggleFingerDraw}
                        sx={{ ...toggleButtonStyle, border: 'none' }}
                      >
                        <LucideIcon icon={DrawIcon} sx={{ fontSize: 18 }} />
                      </ToggleButton>
                    </Tooltip>
                  )}

                  {/* MIDI Input (Premium) */}
                  {isEditMode && advancedPalette && (
                    <Tooltip title={isMidiActive ? t.hideMidiInput : t.midiInputTooltip}>
                      <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <PremiumBadge invisible={isPremiumUser}>
                          <ToggleButton
                            value="midi"
                            data-analytics-label="toggle_midi_input"
                            selected={isMidiActive}
                            onChange={() =>
                              handlePremiumAction(() => onMidiToggle?.(), t.midiInput)
                            }
                            sx={{ ...toggleButtonStyle, border: 'none' }}
                          >
                            <HeroIcon icon={MidiIcon} sx={{ fontSize: 18 }} />
                          </ToggleButton>
                        </PremiumBadge>
                      </Box>
                    </Tooltip>
                  )}

                  {/* Hum-to-Score */}
                  {isEditMode && advancedPalette && (
                    <Tooltip
                      title={
                        isHumming ? t.stopHumming || 'Stop Humming' : t.humToScore || 'Hum-to-Score'
                      }
                    >
                      <ToggleButton
                        value="hum"
                        data-analytics-label="hum_to_score"
                        selected={isHumming}
                        onChange={() => onToggleHumming?.()}
                        sx={{
                          ...toggleButtonStyle,
                          border: 'none',
                          ...(isHumming
                            ? {
                                color: '#ef4444',
                                bgcolor: 'rgba(239, 68, 68, 0.1)',
                                '&.Mui-selected': {
                                  bgcolor: 'rgba(239, 68, 68, 0.15)',
                                  color: '#ef4444',
                                },
                              }
                            : {}),
                        }}
                      >
                        <HeroIcon icon={MicIcon} sx={{ fontSize: 18 }} />
                      </ToggleButton>
                    </Tooltip>
                  )}

                  {/* AI Menu */}
                  {isEditMode && (
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <Tooltip title={t.aiFeatures}>
                        <IconButton
                          size="small"
                          data-analytics-label="ai_features_menu"
                          onClick={handleAiClick}
                          sx={{
                            ...toggleButtonStyle,
                            px: 1,
                            minWidth: '32px',
                            height: `${BUTTON_HEIGHT}px`,
                            color: 'primary.main',
                            bgcolor: 'background.paper',
                            border: '1px solid rgba(51, 168, 84, 0.25)',
                            '&:hover': {
                              bgcolor: 'rgba(51, 168, 84, 0.08)',
                              borderColor: 'rgba(51, 168, 84, 0.4)',
                            },
                          }}
                        >
                          <HeroIcon icon={AutoAwesomeIcon} sx={{ fontSize: 18 }} />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  )}

                  {/* Save Button / Submitted Status */}
                  {assignment && isLocked ? (
                    <Chip
                      label={t.submitted || 'Submitted'}
                      color="success"
                      size="small"
                      icon={<HeroIcon icon={Check} sx={{ fontSize: 16 }} />}
                      sx={{ height: BUTTON_HEIGHT, fontWeight: 700, px: 1 }}
                    />
                  ) : assignment ? (
                    <Button
                      variant="contained"
                      color="primary"
                      size="small"
                      data-analytics-label="assignment_turn_in"
                      onClick={onTurnIn}
                      startIcon={<HeroIcon icon={CloudUpload} sx={{ fontSize: 18 }} />}
                      sx={{
                        height: BUTTON_HEIGHT,
                        textTransform: 'none',
                        fontWeight: 700,
                        borderRadius: '4px',
                        boxShadow: 'none',
                        '&:hover': { boxShadow: 'none' },
                      }}
                    >
                      {t.turnIn || 'Turn In'}
                    </Button>
                  ) : null}

                  {/* Export Control */}
                  {(onDownloadMusicXML || onDownloadPDF) && (
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <Tooltip title={t.exportScore}>
                        <IconButton
                          size="small"
                          data-analytics-label="export_menu"
                          onClick={handleExportClick}
                          sx={{
                            ...toggleButtonStyle,
                            width: 32,
                            height: BUTTON_HEIGHT,
                            color: 'primary.main',
                            bgcolor: 'background.paper',
                            border: '1px solid rgba(51, 168, 84, 0.25)',
                            '&:hover': {
                              bgcolor: 'rgba(51, 168, 84, 0.08)',
                              borderColor: 'rgba(51, 168, 84, 0.4)',
                            },
                          }}
                        >
                          <HeroIcon icon={CloudDownload} sx={{ fontSize: 18 }} />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  )}
                </Box>
              </Box>

              {/*
                The tab strip gets its own full-width row. It used to share one
                flex row with the parts dropdown and the action cluster — and on
                a phone that cluster is wider than the viewport, so the strip's
                `flex: 1` collapsed to zero and the tabs became unreachable.

                A score that is only being read (an embed, a shared link) has no
                palette to open: its one tab, Score, holds nothing the row above
                does not, and the strip and its empty panel took two rows of a
                520px embed for a lone "See all the buttons".
              */}
              {(isEditMode || isEngraveMode || isKidsMode) && (
                <>
                  <Box
                    data-analytics-context="palette_rail"
                    sx={{ display: 'flex', alignItems: 'center', width: '100%', minWidth: 0 }}
                  >
                    <Tabs
                      // A tab retired by a mode switch stays selected for one render, until the
                      // effect above moves off it; MUI warns about a value with no matching tab.
                      value={paletteTabs.some((tab) => tab.id === activeTab) ? activeTab : false}
                      onChange={handleTabChange}
                      variant="scrollable"
                      scrollButtons="auto"
                      // Without this MUI hides the scroll arrows on touch devices,
                      // which left the strip unreachable on a phone.
                      allowScrollButtonsMobile
                      sx={{
                        flex: 1,
                        minWidth: 0,
                        height: `${BUTTON_HEIGHT}px`,
                        minHeight: `${BUTTON_HEIGHT}px`,
                        // Fade the strip's ends instead of cutting a label in half,
                        // so it reads as "more this way".
                        '& .MuiTabs-scroller': {
                          maskImage:
                            'linear-gradient(to right, transparent, #000 14px, #000 calc(100% - 14px), transparent)',
                          WebkitMaskImage:
                            'linear-gradient(to right, transparent, #000 14px, #000 calc(100% - 14px), transparent)',
                        },
                        '& .MuiTabs-scrollButtons': { width: 24 },
                        '& .MuiTab-root .MuiSvgIcon-root': { fontSize: 16 },
                        '& .MuiTab-iconWrapper': { mr: 0.5 },
                        '& .MuiTab-root': {
                          minHeight: `${BUTTON_HEIGHT}px`,
                          minWidth: 'unset',
                          py: 0,
                          px: 1.25,
                          fontSize: '0.65rem',
                          fontWeight: 600,
                          letterSpacing: '0.06em',
                          transition: 'all 0.2s',
                          color: 'text.secondary',
                          borderRadius: '4px',
                          mx: 0.25,
                          '&:hover': {
                            color: isEngraveMode ? '#0284c7' : 'primary.main',
                            bgcolor: isEngraveMode
                              ? 'rgba(2, 132, 199, 0.08)'
                              : 'rgba(51, 168, 84, 0.06)',
                          },
                          '&.Mui-selected': {
                            color: isEngraveMode ? '#0284c7' : 'primary.main',
                            fontWeight: 700,
                          },
                        },
                        '& .MuiTabs-indicator': {
                          height: 2,
                          borderRadius: '2px 2px 0 0',
                          bgcolor: isEngraveMode ? '#0284c7' : 'primary.main',
                        },
                      }}
                    >
                      {paletteTabs.map((tab) => (
                        <Tab
                          key={tab.id}
                          // The rail's icon set, so the two orientations share one
                          // visual vocabulary for the same palettes.
                          icon={navIcons[tab.id] as React.ReactElement | undefined}
                          iconPosition="start"
                          label={
                            (t as unknown as Record<string, string>)[tab.labelKey] || tab.fallback
                          }
                          value={tab.id}
                          data-analytics-label={`tab:${tab.id}`}
                          onClick={() => {
                            if (activeTab === tab.id) {
                              setActiveTab('');
                            }
                          }}
                        />
                      ))}
                    </Tabs>
                  </Box>

                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      minHeight: '52px',
                      // Content wraps onto as many rows as it needs. A single
                      // `max-content` row was what made the Note palette scroll for
                      // nine screens on a 375px viewport. Capped so a tall palette
                      // scrolls in place rather than pushing the score off screen.
                      maxHeight: '34vh',
                      overflowY: 'auto',
                      width: '100%',
                      boxSizing: 'border-box',
                      pb: 0.2,
                      px: 1,
                      borderRadius: '8px',
                      bgcolor: 'background.paper',
                      boxShadow: 'inset 0 1px 4px rgba(0,0,0,0.04)',
                    }}
                  >
                    {isKidsMode ? (
                      <BlocksTab
                        {...props}
                        orientation="horizontal"
                        onInsertBlock={props.onInsertBlock}
                      />
                    ) : activeTab === 'drums' && props.drumPieces && props.onEnterDrum ? (
                      <Box sx={{ width: '100%' }}>
                        <DrumKitSection
                          pieces={props.drumPieces}
                          onEnter={props.onEnterDrum}
                          drumKeyOn={props.drumKeyOn}
                          onToggleDrumKey={props.onToggleDrumKey}
                          t={t as unknown as Record<string, string>}
                          layout="row"
                        />
                        <PalettePanel
                          tab="drums"
                          layout="row"
                          props={
                            {
                              ...props,
                              onOpenPedalSettings: handleOpenPedalSettings,
                              handleExportClick,
                            } as never
                          }
                          t={t as unknown as Record<string, string>}
                          // The specialist's tab: its buttons are never hidden behind the Basic tier.
                          advancedPalette
                          isPremium={isPremiumUser}
                          isFeaturePremium={isFeaturePremium}
                          onPremiumAction={handlePremiumAction}
                          hiddenItemIds={hiddenPaletteButtons}
                          pinnedItemIds={pinnedPaletteButtons}
                          activeProfile={activeProfile}
                          isCustomizing={isEditMode && isCustomizingPalette}
                          onToggleCustomize={isEditMode ? toggleCustomizePalette : undefined}
                          onToggleHideItem={toggleHiddenPaletteButton}
                          onTogglePinItem={togglePinnedPaletteButton}
                          onResetHidden={resetHiddenPaletteButtons}
                        />
                      </Box>
                    ) : activeTab === 'tab' ? (
                      <GuitarTab
                        t={t}
                        engravedButtonStyle={engravedButtonStyle}
                        {...props}
                        isPremium={isPremiumUser}
                        onPremiumAction={handlePremiumAction}
                        orientation="horizontal"
                      />
                    ) : (
                      <PalettePanel
                        tab={activeTab}
                        layout="row"
                        props={
                          {
                            ...props,
                            onOpenPedalSettings: handleOpenPedalSettings,
                            handleExportClick,
                          } as never
                        }
                        t={t as unknown as Record<string, string>}
                        advancedPalette={advancedPalette}
                        onShowAll={toggleAdvancedPalette}
                        isPremium={isPremiumUser}
                        isFeaturePremium={isFeaturePremium}
                        onPremiumAction={handlePremiumAction}
                        hiddenItemIds={hiddenPaletteButtons}
                        pinnedItemIds={pinnedPaletteButtons}
                        activeProfile={activeProfile}
                        isCustomizing={isEditMode && isCustomizingPalette}
                        onToggleCustomize={isEditMode ? toggleCustomizePalette : undefined}
                        onToggleHideItem={toggleHiddenPaletteButton}
                        onTogglePinItem={togglePinnedPaletteButton}
                        onResetHidden={resetHiddenPaletteButtons}
                      />
                    )}
                  </Box>
                </>
              )}
            </>
          )}
        </Box>
      )}
      {renderSharedMenus()}
    </Paper>
  );
}
