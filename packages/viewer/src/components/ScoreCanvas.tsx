import {
  Comment,
  EmojiEvents,
  Keyboard,
  Mic,
  NavigateBefore,
  NavigateNext,
} from '@mui/icons-material';
import { TextFields } from '@mui/icons-material';
import {
  Alert,
  Backdrop,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Paper,
  Snackbar,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { MovementInfo, toRomanNumeral, transposeChordSymbol } from '@scorelabs/core';
import { PenTool } from 'lucide-react';
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { AudioPlayer } from '../../audio/AudioPlayer';
import {
  DEFAULT_LAYOUT_CONFIG,
  LayoutConfig,
  ScoreLayout,
  calculateScoreLayout,
} from '../../layouts';
import type { ScoreAnnotation } from '../../layouts/LayoutConfig';
import { MeasureLayout, getAllMeasureNoteLayouts } from '../../layouts/MeasureLayout';
import { NoteLayout } from '../../layouts/NoteLayout';
import { lastLayoutStats } from '../../layouts/ScoreLayout';
import { StaffLayout } from '../../layouts/StaffLayout';
import { StaffSystemLayout } from '../../layouts/StaffSystemLayout';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import type { ScoreView } from '../../models/Score';
import {
  Accidental,
  Arpeggio,
  Articulation,
  Bowing,
  Clef,
  Duration,
  Genre,
  GlissandoType,
  HairpinType,
  KitPiece,
  Language,
  NoteheadShape,
  Ornament,
  OttavaType,
  ReverbLevel,
  ViewMode,
  chordSymbolFromInput,
  chordSymbolLabel,
} from '../../models/types';
import {
  BAR_KINDS,
  MarkingAnchor,
  MarkingBox,
  MarkingSelection,
  boxesOfMarking,
  findMarkingBoxAt,
  sameAnchor,
} from '../../rendering/Markings';
import { ScoreRenderer, tileStaffClipPad } from '../../rendering/ScoreRenderer';
import { useTranslation } from '../contexts/LanguageContext';
import { useShortcuts } from '../contexts/ShortcutsContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import {
  EngraveDrag,
  MarkingDrag,
  MusicalLocation,
  NoteSelection,
  SelectedRoadmap,
  ToolState,
} from '../hooks/types';
import { useCanvasInteraction } from '../hooks/useCanvasInteraction';
import { useHasTouchscreen } from '../hooks/useHasTouchscreen';
import { HumTrainingUploader, useHumTranscribe } from '../hooks/useHumTranscribe';
import { useMidiInput } from '../hooks/useMidiInput';
import { useMusicFont } from '../hooks/useMusicFont';
import { usePageTurner } from '../hooks/usePageTurner';
import { usePedalController } from '../hooks/usePedalController';
import { useScoreActions } from '../hooks/useScoreActions';
import {
  type ClipboardContent,
  useScoreKeyboardShortcuts,
} from '../hooks/useScoreKeyboardShortcuts';
import { useScoreSearch } from '../hooks/useScoreSearch';
import { useScoreToolbarProps } from '../hooks/useScoreToolbarProps';
import { useTouchCanvasGestures } from '../hooks/useTouchCanvasGestures';
import { useTouchNavigation } from '../hooks/useTouchNavigation';
import { useTranscribeMidi } from '../hooks/useTranscribeMidi';
import { pickPlural } from '../i18n/plural';
import { DrawFab, type PenInputMode } from '../pen/DrawFab';
import type { PenWrite } from '../pen/PenOverlay';
import { ReviewOverlay } from '../review/ReviewOverlay';
import { type ReviewCallbacks, isReviewMark } from '../review/reviewModel';
import { useReview } from '../review/useReview';
import { ChordInfo, ChordifyResponse } from '../services/AnalysisService';
import { HarmonizeError, HarmonizeFailureCode } from '../services/HarmonyService';
import { PedalTriggerEvent } from '../services/PedalControllerService';
import { VocalSynthesisService } from '../services/VocalSynthesisService';
import { trackEditorAction, trackNoteEntry, trackViewerEvent } from '../services/analytics';
import { userGuidePageUrl } from '../userGuide/links';
import { Point, Quadtree } from '../utils/Quadtree';
import { CanvasTile, canvasBackingScale, isNearView, pageTiles } from '../utils/canvasBackingScale';
import {
  type PasteSpeed,
  itemsCovered,
  lengthOf,
  measureSequences,
  pasteSequence,
  scaleNoteSets,
} from '../utils/clipboardVariants';
import { isPhoneScreen } from '../utils/device';
import { drumForPad, kitPiecesForPart, stepDrum, strikeDrum } from '../utils/drumEntry';
import {
  barStart,
  filterSelection,
  goToBar,
  halfDuration,
  nextBar,
  previousBar,
  removeRange,
  selectSimilar,
  tupletNormal,
} from '../utils/editingCommands';
import { cursorAfterHistoryStep } from '../utils/historyCursor';
import { pdfImportLayoutOf } from '../utils/importReview';
import { chordEntryTarget } from '../utils/letterEntry';
import {
  MarkingEdit,
  canDeleteMarking,
  canExtendMarking,
  canMoveMarking,
  deleteMarking,
  describeMarking,
  dynamicFlip,
  flipDynamic,
  markingExists,
  markingNeedsPitch,
  moveMarking,
  resolveMarking,
  retargetSpan,
} from '../utils/markings';
import {
  clearCopiedMeasures,
  copyMeasureColumns,
  copySelectedNotes,
  getEffectiveClefAt,
  isMeasureLevelSelection,
  pasteMeasureColumns,
  sortSelection,
} from '../utils/measureClipboard';
import { enterNote, nextEntrySlot } from '../utils/noteEntry';
import { formatPartLabels } from '../utils/partLabels';
import { perfEnd, perfStart } from '../utils/perfMarks';
import {
  computeMarkingAnchor,
  computeQuickActionAnchor,
  getQuickActionContext,
  neighbouringDynamics,
} from '../utils/quickActions';
import { QuickEntryMode, applyQuickEntryCommand } from '../utils/quickEntryParser';
import { keepIfSameSet, keepIfShallowEqual } from '../utils/sameState';
import {
  findNextNoteInStaff,
  findPrevNoteInStaff,
  getNoteAt,
  getNoteFromScore,
  playSelectedNote,
  removeSlursForNote,
  removeSpannerPartnersForNote,
  selectionAtOnsetAfterEdit,
  updateNoteInScore,
} from '../utils/scoreUtils';
import { sameNotePosition } from '../utils/selectRange';
import {
  FretDigitBuffer,
  accumulateFretDigit,
  clampString,
  currentString,
  getTabContext,
} from '../utils/tabEntry';
import { usePremiumFeatures } from '../utils/tier';
import { BaseDialog } from './BaseDialog';
import { ImageExportDialog } from './ImageExportDialog';
import { ChordDialog } from './ChordDialog';
import { ClefDialog } from './ClefDialog';
import type { ConductorPattern, ConductorStatus } from './ConductorModePanel';
import { ScoreContextMenu, ScoreContextMenuActions, useScoreContextMenu } from './ContextMenu';
import { FloatingInfoPanel } from './FloatingInfoPanel';
import { GoToBarDialog } from './GoToBarDialog';
import { HumRecordingBar } from './HumRecordingBar';
import { HumTrainingCapturePanel } from './HumTrainingCapturePanel';
import { HummingVisualizer } from './HummingVisualizer';
import { ImportReviewBar } from './ImportReviewBar';
import { KeySignatureDialog } from './KeySignatureDialog';
import { Logo } from './Logo';
import { MountWhileOpen } from './MountWhileOpen';
import { MovementDialog } from './MovementDialog';
import { MovementNavigator } from './MovementNavigator';
import { NoteDuration, NoteInputToolbar, PlaybackTimeline } from './NoteInputToolbar';
import { PageTurnerDialog } from './PageTurnerDialog';
import { PageTurnerHud } from './PageTurnerHud';
import { PedalSettingsDialog } from './PedalSettingsDialog';
import { cursorMeasureOf, playbackCursorX, timingIndexAt } from './PlaybackUtils';
import { QuickActionsPanel } from './QuickActionsPanel';
import { ScoreInfoDialog } from './ScoreInfoDialog';
import { ScoreOverlay } from './ScoreOverlay';
import { SelectionHandlesOverlay } from './SelectionHandlesOverlay';
import { ShortcutsDialog } from './ShortcutsDialog';
import {
  SourcePdfPanel,
  type SourcePdfRegion,
  SourcePdfRevealTab,
  useStackedSourcePdfLayout,
} from './SourcePdfPanel';
import { StripStickyHeader } from './StripStickyHeader';
import { TabletGestureGuideDialog } from './TabletGestureGuideDialog';
import { DrumPadDock, TabInputDock } from './TabletInstrumentDock';
import { TempoDialog } from './TempoDialog';
import { TextDialog } from './TextDialog';
import { TimeSignatureDialog } from './TimeSignatureDialog';
import { NoteInputStrip } from './Toolbar/NoteInputStrip';
import { LucideIcon } from './Toolbar/ToolbarIcons';
import { TouchTextEntryBar } from './TouchTextEntryBar';
import { TranscribeDialog } from './TranscribeDialog';
import { TranscribeRecordingStrip } from './TranscribeRecordingStrip';
import { TransposeDialog, type TransposeScope } from './TransposeDialog';
import { TupletDialog } from './TupletDialog';
import { VirtualKeyboard } from './VirtualKeyboard';
import type { WaterfallNote } from './WaterfallCanvas';
import { WaterfallInstruments } from './WaterfallInstruments';

const PenOverlay = lazy(() => import('../pen/PenOverlay').then((m) => ({ default: m.PenOverlay })));

const UserGuideView = lazy(() =>
  import('../userGuide/UserGuideView').then((m) => ({ default: m.UserGuideView })),
);

const WaterfallCanvas = lazy(() =>
  import('./WaterfallCanvas').then((m) => ({ default: m.WaterfallCanvas })),
);

const ConductorStageView = lazy(() =>
  import('./Conductor/ConductorStageView').then((m) => ({ default: m.ConductorStageView })),
);
const ConductorModePanel = lazy(() =>
  import('./ConductorModePanel').then((m) => ({ default: m.ConductorModePanel })),
);

/** Typed settings for an assignment viewed in the score editor. */
/** How long the zoom must rest before the page is repainted sharp at the new resolution. */
const ZOOM_REPAINT_DELAY_MS = 250;
/** A painted page is kept while it has at most this many times the pixels the zoom needs. */
const MAX_BACKING_OVERSHOOT = 2;
/** The tallest strip a page is cut into in the scrolling views, in page units. */
const SCROLLING_VIEW_TILE_SPAN = 360;
/** How long scrolling must rest before strips that came near the view are sharpened. */
const SCROLL_SHARPEN_DELAY_MS = 120;

/** A point on a page, in page units, and where it was on screen when a zoom began. */
interface ZoomAnchor {
  page: number;
  px: number;
  py: number;
  x: number;
  y: number;
  /** The view was at the very top: it stays there instead of holding a point. */
  keepTop?: boolean;
}

export interface AssignmentSettings {
  hideToolbars?: boolean;
  startInWaterfall?: boolean;
  [key: string]: unknown;
}

/**
 * Preserves hidden movements so that when the score is being edited,
 * measures inside hidden movements are never modified.
 */
function preserveHiddenMovements(
  newScore: Score,
  originalScore: Score,
  hiddenMvtIndices: Set<number>,
): Score {
  if (hiddenMvtIndices.size === 0) return newScore;
  const movements = originalScore.getMovements();
  const hiddenRanges = movements
    .filter((m) => hiddenMvtIndices.has(m.index))
    .map((m) => ({ start: m.startMeasureIndex, end: m.endMeasureIndex }));

  if (hiddenRanges.length === 0) return newScore;

  let protectedScore = newScore;

  for (const range of hiddenRanges) {
    for (let pIdx = 0; pIdx < originalScore.parts.length; pIdx++) {
      const origPart = originalScore.parts[pIdx];
      const newPart = protectedScore.parts[pIdx];

      if (!origPart || !newPart) continue;

      for (let sIdx = 0; sIdx < origPart.staves.length; sIdx++) {
        const origStaff = origPart.staves[sIdx];
        const newStaff = newPart.staves[sIdx];

        if (!origStaff || !newStaff) continue;

        for (let m = range.start; m <= range.end; m++) {
          if (origStaff.measures[m] && newStaff.measures[m] !== origStaff.measures[m]) {
            protectedScore = protectedScore.replaceMeasure(pIdx, sIdx, m, origStaff.measures[m]);
          }
        }
      }
    }
  }

  return protectedScore;
}

export interface ScoreCanvasProps {
  score: Score;
  zoomLevel: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomChange?: (level: number) => void;
  onResetZoom: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  /** Changes on every undo and redo, so the cursor can be put back where the step landed. */
  historyStep?: number;
  onTranspose: () => void;
  onAbout: () => void;
  onPageSetup?: () => void;
  onScoreLayout?: () => void;
  onInstruments?: () => void;
  /** Opens the mixing desk — see `MixerDialog`. */
  onOpenMixer?: () => void;
  onLoadSATBTemplate?: () => void;
  onUpdateScore?: (newScore: Score) => void;
  audioPlayer?: AudioPlayer;
  isPlaying?: boolean;
  layoutConfig?: LayoutConfig;
  onPlay?: (startMeasure?: number) => void;
  onPause?: () => void;
  onStop?: () => void;
  visiblePartIndices?: number[];
  isMetronome?: boolean;
  isPaused?: boolean;
  onToggleMetronome?: () => void;
  onDownloadMusicXML?: () => void;
  onDownloadPDF?: () => void;
  onDownloadMIDI?: () => void;
  onDownloadMP3?: () => void;
  instrumentSettings?: { partIndex: number; visible: boolean; volume: number; muted?: boolean }[];
  onTogglePartVisibility?: (partIndex: number) => void;
  /** Silences a part's playback while leaving its staff on the page. */
  onTogglePartMuted?: (partIndex: number) => void;
  onSelectOnlyPart?: (partIndex: number) => void;
  /** Saved ways of looking at the score: full score, instrument groups, single parts. */
  views?: ScoreView[];
  activeViewId?: string;
  onSelectView?: (viewId: string) => void;
  onEditViews?: () => void;
  initialEditMode?: boolean;
  onSave?: () => void;
  onDuplicateScore?: () => void;
  onTurnIn?: () => Promise<void>;
  canSave?: boolean;
  onUpdateTitle?: (title: string) => void;
  onUpdateComposer?: (composer: string) => void;
  userTier?: string;
  isLoading?: boolean;
  onUpgrade?: (options?: { feature: string; tier?: 'premium' }) => void;
  onInfill?: (score: Score, selection: NoteSelection[]) => Promise<Score>;
  onChordify?: (score: Score) => Promise<ChordifyResponse>;
  brandingLabel?: string;
  brandingLink?: string;
  onToggleConductor?: () => void;
  isImportedPDF?: boolean;
  isEditMode?: boolean;
  onToggleEditMode?: () => void;
  isEngraveMode?: boolean;
  onToggleEngraveMode?: (engrave?: boolean) => void;
  isInsertMode?: boolean;
  onToggleInsertMode?: (isInsert: boolean) => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  theme?: 'light' | 'dark';
  playbackSpeed?: number;
  onPlaybackSpeedChange?: (speed: number) => void;
  reverbLevel?: ReverbLevel;
  onReverbLevelChange?: (level: ReverbLevel) => void;
  playbackEngine?: 'synth' | 'samples';
  onPlaybackEngineChange?: (engine: 'synth' | 'samples') => void;
  expressive?: boolean;
  onExpressiveChange?: (expressive: boolean) => void;
  loopRange?: {
    startMeasure: number;
    endMeasure: number;
    rampStepPercent: number;
    maxSpeedPercent: number;
  } | null;
  onLoopRangeChange?: (
    range: {
      startMeasure: number;
      endMeasure: number;
      rampStepPercent: number;
      maxSpeedPercent: number;
    } | null,
  ) => void;
  chordPlayback?: boolean;
  onChordPlaybackChange?: (enabled: boolean) => void;
  initialLearningMode?: boolean;
  initialConductorMode?: boolean;
  isPlaybackFinished?: boolean;
  scoreId?: string;
  assignment?: {
    submission_uuid: string;
    submission_status: string;
    assignment_uuid: string;
    assignment_title: string;
    instructions?: string | null;
    settings?: string | null;
    /** The teacher's note; on work still in progress, the reason it was sent back. */
    feedback?: string | null;
  } | null;
  assignmentSettings?: AssignmentSettings;
  isAnnotationMode?: boolean;
  /** Reviewing: bars the student changed from the original. */
  changedMeasures?: number[] | null;
  /** A student's mark-up assignment: the review pens are theirs while the work is open. */
  isMarkupTask?: boolean;
  onAddAnnotation?: (
    measureUuid: string,
    comment: string,
    type: string,
    staffId?: number,
  ) => Promise<void>;
  annotations?: ScoreAnnotation[];
  /** Saving a teacher's review marks; given only when the viewer may review this submission. */
  reviewCallbacks?: ReviewCallbacks;
  onLanguageChange?: (lang: Language) => void;
  isAdmin?: boolean;
  showPlayButton?: boolean;
  showMidiButton?: boolean;
  /** When true, suppresses the note-input toolbar entirely (read-only staff preview embeds). */
  hideToolbar?: boolean;
  collapsePalette?: boolean;
  /** When true, auto-zoom so the page width always fits the container (no horizontal scroll). */
  fitWidth?: boolean;
  /** When true, fill parent height instead of 100vh (split layout with PDF panel). */
  fillContainer?: boolean;
  sourcePdfUrl?: string | null;
  sourceAudioUrl?: string | null;
  showSourcePdf?: boolean;
  onSetShowSourcePdf?: (show: boolean) => void;
  /** When present, Hum-to-Score takes are captured and uploaded as training data. */
  humTrainingUploader?: HumTrainingUploader;
}

interface NoteLayoutPoint extends Point {
  partIndex: number;
  staffIndex: number;
  measureIndex: number;
  noteIndex: number;
  voiceIndex?: number;
}

/** Shared empty values, so a page with nothing to show keeps the same props between renders. */
const NO_MARKING_BOXES: MarkingBox[] = [];
/** A dashed line showing that a selected mark runs from one point to another. */
interface SpanGuide {
  x1: number;
  x2: number;
  y: number;
}
const NO_SPAN_GUIDES: SpanGuide[] = [];
const EDITING_PANEL_KEY = 'scorelabs_show_editing_panel';
const MOVEMENTS_PANEL_KEY = 'scorelabs_show_movements_panel';

/** Panels are shown unless the user has hidden them; storage can be blocked, so it may throw. */
function readPanelPreference(key: string): boolean {
  try {
    return localStorage.getItem(key) !== 'false';
  } catch {
    return true;
  }
}

function writePanelPreference(key: string, visible: boolean): void {
  try {
    localStorage.setItem(key, String(visible));
  } catch {
    // Private browsing and blocked storage simply do not remember the choice.
  }
}

/** MIDI keys pressed within this long of each other are entered as one chord. */
const MIDI_CHORD_WINDOW_MS = 70;
/** The zoom a phone reads the score at; its screen page is laid out to be this narrow. */
const PHONE_READING_ZOOM = 0.75;
/** Matches the horizontal padding the phone auto-zoom leaves around the page. */
const PHONE_PAGE_PADDING = 16;

const NO_MARKING_OVERLAY = {
  hoveredMarkingBoxes: NO_MARKING_BOXES,
  selectedMarkingBoxes: NO_MARKING_BOXES,
  spanHandles: null,
  spanGuides: NO_SPAN_GUIDES,
};

const HORIZONTAL_TOOLBAR_FULLSCREEN_SX = { pr: 6.5 } as const;

export function ScoreCanvas({
  score,
  zoomLevel,
  onZoomIn,
  onZoomOut,
  onZoomChange,
  onResetZoom,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  historyStep,
  onTranspose,
  onInstruments,
  onOpenMixer,
  onUpdateScore,
  onPlay,
  onPause,
  onStop,
  onPageSetup,
  onScoreLayout,
  onLoadSATBTemplate,
  audioPlayer,
  isPlaying,
  isPaused,
  assignment,
  assignmentSettings,
  layoutConfig: scoreLayoutConfig = DEFAULT_LAYOUT_CONFIG,
  visiblePartIndices,
  isMetronome,
  onToggleMetronome,
  onDownloadMusicXML,
  onDownloadPDF,
  onDownloadMIDI,
  onDownloadMP3,
  instrumentSettings,
  onTogglePartVisibility,
  onTogglePartMuted,
  onSelectOnlyPart,
  views,
  activeViewId,
  onSelectView,
  onEditViews,
  initialEditMode = false,
  onSave,
  onDuplicateScore,
  canSave,
  onUpdateTitle,
  onUpdateComposer,
  userTier = 'free',
  isLoading = false,
  onUpgrade,
  onInfill,
  onChordify,
  brandingLabel = 'Powered by ScoreLabs',
  brandingLink = 'https://scorelabs.app',
  isEditMode: propIsEditMode,
  onToggleEditMode,
  isEngraveMode: propIsEngraveMode,
  onToggleEngraveMode,
  isInsertMode,
  onToggleInsertMode,
  viewMode = ViewMode.Flow,
  onViewModeChange,
  theme = 'light',
  playbackSpeed = 100,
  onPlaybackSpeedChange,
  reverbLevel = ReverbLevel.Medium,
  onReverbLevelChange,
  playbackEngine = 'samples',
  onPlaybackEngineChange,
  expressive = true,
  onExpressiveChange,
  loopRange = null,
  onLoopRangeChange,
  chordPlayback = false,
  onChordPlaybackChange,
  initialLearningMode = false,
  initialConductorMode = false,
  isPlaybackFinished = false,
  scoreId,
  onTurnIn,
  isAnnotationMode,
  changedMeasures,
  isMarkupTask = false,
  onAddAnnotation,
  annotations: allAnnotations,
  reviewCallbacks,
  onLanguageChange,
  isAdmin,
  showPlayButton = true,
  showMidiButton = true,
  hideToolbar: hideToolbarProp = false,
  collapsePalette = false,
  fitWidth = false,
  fillContainer = false,
  sourcePdfUrl,
  sourceAudioUrl,
  showSourcePdf,
  onSetShowSourcePdf,
  humTrainingUploader,
  ...props
}: ScoreCanvasProps): React.JSX.Element {
  // Render → commit of this component (its layout memo included), for `scripts/bench-edit.ts`.
  const renderStart = perfStart();
  useLayoutEffect(() => perfEnd('render', renderStart));
  const { t, noteNameStyle, language } = useTranslation();
  // Bar comments are drawn by the score renderer; review marks live on their own layer
  // (src/review), so the engraving never changes for them.
  const annotations = useMemo(
    () => allAnnotations?.filter((a) => !isReviewMark(a)),
    [allAnnotations],
  );
  // How note names read is the reader's preference, not the score's, so it joins the config
  // here rather than travelling with the score.
  const layoutConfig = useMemo(
    () => ({ ...scoreLayoutConfig, noteNameStyle }),
    [scoreLayoutConfig, noteNameStyle],
  );
  const isPhone = useMediaQuery('(max-width:599px)');

  const [isConcertPitch, setIsConcertPitch] = useState(() => score.isConcertPitch ?? false);

  useEffect(() => {
    if (score.isConcertPitch !== undefined) {
      setIsConcertPitch(score.isConcertPitch);
    }
  }, [score]);
  const [isLearningMode, setIsLearningMode] = useState(initialLearningMode);
  const [waitMode, setWaitMode] = useState(false);
  const [ignoreOctaves, setIgnoreOctaves] = useState(false);
  const [conductorEnabled, setConductorEnabled] = useState(() => {
    if (initialConductorMode) return true;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('mode') === 'conductor' || params.get('conductor') === 'true';
    }
    return false;
  });
  const [conductorPattern, setConductorPattern] = useState<ConductorPattern>('free');
  // The Maestro stage is a view mode, so viewMode is the only source of truth for it.
  const isConductorStage = viewMode === ViewMode.Maestro;
  // Leaving the stage returns to the layout it was entered from, not always Flow.
  const viewModeBeforeStageRef = useRef<ViewMode>(ViewMode.Flow);
  useEffect(() => {
    if (!isConductorStage) viewModeBeforeStageRef.current = viewMode;
  }, [viewMode, isConductorStage]);
  const leaveConductorStage = useCallback(() => {
    onViewModeChange?.(viewModeBeforeStageRef.current);
  }, [onViewModeChange]);
  const toggleConductorStage = useCallback(() => {
    if (isConductorStage) leaveConductorStage();
    else onViewModeChange?.(ViewMode.Maestro);
  }, [isConductorStage, leaveConductorStage, onViewModeChange]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Digits typed so far for a two-digit fret number; see accumulateFretDigit.
  const fretDigitRef = useRef<FretDigitBuffer | null>(null);
  // Where the current Shift+Arrow run began, so the opposite arrow shrinks back to it.
  const selectionAnchorRef = useRef<NoteSelection | null>(null);

  const [pdfPanelWidth, setPdfPanelWidth] = useState(40);
  const [isResizingPdf, setIsResizingPdf] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const prefersStackedPdf = useStackedSourcePdfLayout();
  // A source PDF that fails to open (corrupt file, dead URL) is dropped entirely: no panel,
  // no reveal tab, no error message next to the score.
  const [sourcePdfFailed, setSourcePdfFailed] = useState(false);
  const activeSourcePdfUrl = sourcePdfFailed ? null : (sourcePdfUrl ?? null);

  useEffect(() => {
    setSourcePdfFailed(false);
  }, [sourcePdfUrl]);

  const handleSourcePdfLoadError = useCallback(() => {
    setSourcePdfFailed(true);
    onSetShowSourcePdf?.(false);
  }, [onSetShowSourcePdf]);

  useEffect(() => {
    if (!isResizingPdf) return;

    const handleMouseMove = (e: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setPdfPanelWidth(Math.min(55, Math.max(28, pct)));
    };

    const handleMouseUp = () => setIsResizingPdf(false);

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizingPdf]);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const stripContentWrapperRef = useRef<HTMLDivElement | null>(null);
  const stripStickyWidthRef = useRef<number>(0);
  const handleStripStickyWidthChange = useCallback((widthPx: number) => {
    stripStickyWidthRef.current = widthPx;
  }, []);
  const skipNextScroll = useRef(false);
  const waterfallScrollRef = useRef<HTMLDivElement>(null);
  const keyboardScrollRef = useRef<HTMLDivElement>(null);
  const isSyncingScroll = useRef(false);

  const handleWaterfallScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (isSyncingScroll.current) return;
    isSyncingScroll.current = true;
    if (keyboardScrollRef.current) {
      keyboardScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
    }
    requestAnimationFrame(() => {
      isSyncingScroll.current = false;
    });
  };

  const handleKeyboardScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (isSyncingScroll.current) return;
    isSyncingScroll.current = true;
    if (waterfallScrollRef.current) {
      waterfallScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
    }
    requestAnimationFrame(() => {
      isSyncingScroll.current = false;
    });
  };

  const [isVocalGuidePlaying, setIsVocalGuidePlaying] = useState(false);

  const handleGenerateVocalGuide = async () => {
    if (isVocalGuidePlaying) {
      VocalSynthesisService.stop();
      setIsVocalGuidePlaying(false);
      return;
    }

    requirePremium('AI Vocal Guide', async () => {
      trackViewerEvent('vocal_guide_generate', {
        part_count: score.parts.length,
        has_selection: selection.length > 0,
      });
      setIsVocalGuidePlaying(true);
      await VocalSynthesisService.play(score, selection, playbackSpeed, () => {
        setIsVocalGuidePlaying(false);
      });
    });
  };

  const handlePlayToggle = () => {
    if (isPlaying) {
      onPause?.();
    } else {
      setSelection([]);
      onPlay?.();
    }
  };

  const handlePause = () => {
    if (isPlaying) onPause?.();
    else if (isPaused) onPlay?.();
  };

  const handleStop = () => {
    onStop?.();
  };

  const hasPremiumAccess = usePremiumFeatures(userTier);

  /**
   * Runs a Premium-only action, or asks the host to show its upgrade prompt.
   * The toolbar has its own gate, but the host's menus, keyboard shortcuts and
   * the `scoreViewerAPI` reach these handlers directly, so they check too.
   */
  const requirePremium = (feature: string, action?: () => void) => {
    if (hasPremiumAccess) action?.();
    else onUpgrade?.({ feature, tier: 'premium' });
  };

  const handleMidiToggle = () => {
    if (isMidiActive) setIsMidiActive(false);
    else requirePremium('MIDI Input', () => setIsMidiActive(true));
  };

  const handleTranscribe = () => {
    requirePremium('MIDI Transcription', () =>
      transcribe.openDialog(selectedTranscribeStartMeasure),
    );
  };

  useEffect(() => {
    const handleExportJSON = () => {
      if (!score) return;
      const json = JSON.stringify(score.toJSON(), null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${score.title || 'score'}.scorelabs.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    };

    const handleExportWaterfall = () => {
      requirePremium('Waterfall Video Export', () => {
        window.dispatchEvent(new CustomEvent('request-export-waterfall'));
      });
    };

    const api = {
      play: onPlay,
      pause: onPause,
      stop: onStop,
      togglePlay: handlePlayToggle,
      setPlaybackSpeed: onPlaybackSpeedChange,
      toggleMetronome: onToggleMetronome,
      setReverbLevel: onReverbLevelChange,
      setPlaybackEngine: onPlaybackEngineChange,
      toggleConcertPitch: () => {
        const next = !isConcertPitch;
        setIsConcertPitch(next);
        onUpdateScore?.(score.withIsConcertPitch(next));
      },
      toggleSwing: () => onUpdateScore?.(score.withSwing(!score.swing)),
      toggleExpressive: () => onExpressiveChange?.(!expressive),
      setLoopRange: (
        range: {
          startMeasure: number;
          endMeasure: number;
          rampStepPercent: number;
          maxSpeedPercent: number;
        } | null,
      ) => onLoopRangeChange?.(range),
      toggleChordPlayback: (val?: boolean) =>
        onChordPlaybackChange?.(typeof val === 'boolean' ? val : !chordPlayback),
      generateVocalGuide: handleGenerateVocalGuide,
      toggleLearningMode: (val: boolean) => setIsLearningMode(val),
      toggleConductor: () => setConductorEnabled((prev) => !prev),
      toggleWaitMode: (val: boolean) => setWaitMode(val),
      toggleIgnoreOctaves: (val: boolean) => setIgnoreOctaves(val),
      toggleMidi: handleMidiToggle,
      transcribe: handleTranscribe,
      togglePartVisibility: (partIndex: number) => onTogglePartVisibility?.(partIndex),
      togglePartMuted: (partIndex: number) => onTogglePartMuted?.(partIndex),
      selectOnlyPart: (partIndex: number) => onSelectOnlyPart?.(partIndex),
      // Shows a saved view — the full score, an instrument group, or a single part — at
      // that view's own size. The embedding site drives its instrument menu through this.
      selectView: (viewId: string) => onSelectView?.(viewId),
      showAllParts: () => {
        if (instrumentSettings && onTogglePartVisibility) {
          instrumentSettings.forEach((s) => {
            if (!s.visible) onTogglePartVisibility(s.partIndex);
          });
        }
      },
      openInstruments: onInstruments,
      openMixer: () => requirePremium('Mixer', onOpenMixer),
      exportPDF: onDownloadPDF,
      exportMusicXML: onDownloadMusicXML,
      exportMIDI: onDownloadMIDI,
      exportMP3: () => requirePremium('MP3 Export', onDownloadMP3),
      exportImage: () => setImageExportOpen(true),
      exportJSON: handleExportJSON,
      exportWaterfall: handleExportWaterfall,
      toggleConductorStage,
    };

    (window as unknown as Record<string, unknown>).scoreViewerAPI = api;

    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'SCORE_API') {
        const { method, args } = event.data;
        const fn = (api as Record<string, unknown>)[method];

        if (typeof fn === 'function') {
          (fn as (...args: unknown[]) => void)(...(args || []));
        }
      } else if (event.data?.type === 'REQUEST_TOGGLE_MIDI') {
        handleMidiToggle();
      } else if (event.data?.type === 'REQUEST_TRANSCRIBE') {
        handleTranscribe();
      } else if (
        event.data?.type === 'TOGGLE_CONDUCTOR_STAGE' ||
        event.data?.type === 'REQUEST_CONDUCTOR_STAGE'
      ) {
        toggleConductorStage();
      }
    };

    const handleOpenTimeSignature = () => setIsTimeDialogOpen(true);
    const handleOpenKeySignature = () => setIsKeyDialogOpen(true);

    const handleToggleConductorStageEvent = () => toggleConductorStage();

    window.addEventListener('message', handleMessage);
    window.addEventListener('request-score-play-toggle', handlePlayToggle);
    window.addEventListener('request-score-pause', handlePause);
    window.addEventListener('request-score-stop', handleStop);
    window.addEventListener('request-score-midi-toggle', handleMidiToggle);
    window.addEventListener('request-score-transcribe', handleTranscribe);
    window.addEventListener('request-toggle-conductor-stage', handleToggleConductorStageEvent);
    window.addEventListener('request-open-time-signature', handleOpenTimeSignature);
    window.addEventListener('request-open-key-signature', handleOpenKeySignature);

    return () => {
      window.removeEventListener('request-score-play-toggle', handlePlayToggle);
      window.removeEventListener('request-score-pause', handlePause);
      window.removeEventListener('request-score-stop', handleStop);
      window.removeEventListener('request-score-midi-toggle', handleMidiToggle);
      window.removeEventListener('request-score-transcribe', handleTranscribe);
      window.removeEventListener('request-toggle-conductor-stage', handleToggleConductorStageEvent);
      window.removeEventListener('request-open-time-signature', handleOpenTimeSignature);
      window.removeEventListener('request-open-key-signature', handleOpenKeySignature);
      delete (window as unknown as Record<string, unknown>).scoreViewerAPI;
      window.removeEventListener('message', handleMessage);
    };
  }, [
    onPlay,
    onStop,
    isPlaying,
    onPlaybackSpeedChange,
    onToggleMetronome,
    onReverbLevelChange,
    onPlaybackEngineChange,
    score,
    onUpdateScore,
    handleGenerateVocalGuide,
    handlePlayToggle,
    handleMidiToggle,
    handleTranscribe,
    onSelectView,
    onTogglePartMuted,
    onOpenMixer,
    toggleConductorStage,
  ]);

  const [testMode] = useState(
    () => new URLSearchParams(window.location.search).get('testMode') === 'true',
  );
  const [hideToolbarFromUrl] = useState(
    () => new URLSearchParams(window.location.search).get('hideToolbar') === 'true',
  );
  const hideToolbar = hideToolbarProp || hideToolbarFromUrl;
  const [roomForFullScreen] = useState(
    () => new URLSearchParams(window.location.search).get('roomForFullScreen') === 'true',
  );
  const [isRendered, setIsRendered] = useState(false);
  /** Bumped by every paint, since the boxes marks were drawn in live in a ref. */
  const [markingBoxesVersion, setMarkingBoxesVersion] = useState(0);

  // Dialog state for text inputs
  const [textDialogState, setTextDialogState] = useState<{
    open: boolean;
    title: string;
    label: string;
    defaultValue?: string;
    multiline?: boolean;
    subtitle?: string;
    onSave: (text: string) => void;
  }>({
    open: false,
    title: '',
    label: '',
    onSave: () => {},
  });

  const [selection, setSelection] = useState<NoteSelection[]>([]);
  const selectedTranscribeStartMeasure = selection.length > 0 ? selection[0].measureIndex : null;

  const isLocked = useMemo(() => {
    return (
      assignment?.submission_status === 'SUBMITTED' || assignment?.submission_status === 'GRADED'
    );
  }, [assignment]);

  const [internalEditMode, setInternalEditMode] = useState(
    initialEditMode || propIsEditMode || false,
  );
  const [internalEngraveMode, setInternalEngraveMode] = useState(propIsEngraveMode || false);
  const isEngraveMode =
    (propIsEngraveMode !== undefined ? propIsEngraveMode : internalEngraveMode) && !isLocked;
  const isEditMode =
    ((propIsEditMode !== undefined ? propIsEditMode : internalEditMode) || isEngraveMode) &&
    !isLocked;
  const [engraveDrag, setEngraveDrag] = useState<EngraveDrag | null>(null);

  // The bars the teacher asked the student to work on, shown with the instructions.
  const assignmentBars = (() => {
    const bars = assignmentSettings?.bars as { from?: unknown; to?: unknown } | undefined;
    const from = Number(bars?.from);
    const to = Number(bars?.to);
    return Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to >= from
      ? { from, to }
      : null;
  })();

  const initializedEditModeRef = useRef(false);

  // Default selection on initial edit mode enable: select first note on first staff of measure 0
  useEffect(() => {
    if (!isEditMode) {
      initializedEditModeRef.current = false;
      return;
    }
    if (
      isEditMode &&
      !initializedEditModeRef.current &&
      selection.length === 0 &&
      score.parts.length > 0
    ) {
      initializedEditModeRef.current = true;
      // An assignment is someone else's music handed out to work on: with the first note
      // already selected, the first key a student pressed changed it before they had read
      // the score. Note entry starts from a click instead.
      if (assignment) return;
      const firstPart = score.parts[0];

      if (firstPart && firstPart.staves.length > 0) {
        const firstStaff = firstPart.staves[0];

        if (firstStaff.measures.length > 0) {
          setSelection([
            {
              partIndex: 0,
              staffIndex: 0,
              measureIndex: 0,
              noteIndex: 0,
              voiceIndex: 0,
            },
          ]);

          // The selected rest is only useful if the keyboard reaches it. Embedded in the
          // website, focus stays on the host page until the user clicks the canvas, so a
          // letter typed straight away went nowhere. A cross-origin frame cannot take focus
          // on its own, so the host is asked to hand it over.
          if (!document.hasFocus()) {
            window.focus();
            if (window.parent !== window) {
              window.parent.postMessage({ type: 'SCORE_REQUEST_FOCUS' }, '*');
            }
          }
        }
      }
    }
  }, [isEditMode, score, assignment]);

  const toggleEditMode = () => {
    if (isEngraveMode) {
      toggleEngraveMode(false);
    }
    if (onToggleEditMode) {
      onToggleEditMode();
    } else {
      setInternalEditMode((prev) => !prev);
    }
  };

  const toggleEngraveMode = useCallback(
    (next?: boolean) => {
      const target = next !== undefined ? next : !isEngraveMode;

      if (onToggleEngraveMode) {
        onToggleEngraveMode(target);
      } else {
        setInternalEngraveMode(target);
        if (target) setInternalEditMode(true);
      }
      if (target) {
        setGhostNote(null);
      }
    },
    [isEngraveMode, onToggleEngraveMode],
  );

  const [isScoreInfoDialogOpen, setIsScoreInfoDialogOpen] = useState(false);

  useEffect(() => {
    const openScoreInfo = () => {
      if (isEditMode) setIsScoreInfoDialogOpen(true);
    };

    const handleOpenScoreInfoMessage = (event: MessageEvent) => {
      if (event.data?.type === 'REQUEST_OPEN_SCORE_INFO') {
        openScoreInfo();
      }
    };
    window.addEventListener('message', handleOpenScoreInfoMessage);
    window.addEventListener('request-score-info', openScoreInfo);
    return () => {
      window.removeEventListener('message', handleOpenScoreInfoMessage);
      window.removeEventListener('request-score-info', openScoreInfo);
    };
  }, [isEditMode]);
  const [currentPage, setCurrentPage] = useState(0);
  const lastSelectionRef = useRef<NoteSelection[]>([]);
  const [hoveredMeasure, setHoveredMeasure] = useState<{
    index: number;
    x: number;
    y: number;
    height: number;
  } | null>(null);

  const [ghostNote, setGhostNote] = useState<{
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    noteIndex: number;
    voiceIndex: number;
    pitch: Pitch;
  } | null>(null);
  const [draggedNote, setDraggedNote] = useState<NoteSelection | null>(null);
  const [draggedNotePitch, setDraggedNotePitch] = useState<Pitch | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const [isTempoDialogOpen, setIsTempoDialogOpen] = useState(false);
  const [tempoDialogTarget, setTempoDialogTarget] = useState<'global' | number>('global');
  const [isKeyDialogOpen, setIsKeyDialogOpen] = useState(false);
  const [isTimeDialogOpen, setIsTimeDialogOpen] = useState(false);
  const [isTupletDialogOpen, setIsTupletDialogOpen] = useState(false);
  const [isClefDialogOpen, setIsClefDialogOpen] = useState(false);
  const [showChordDialog, setShowChordDialog] = useState(false);
  const [isMovementDialogOpen, setIsMovementDialogOpen] = useState(false);
  const [movementDialogTargetMeasure, setMovementDialogTargetMeasure] = useState(0);
  const [isAddingNewMovement, setIsAddingNewMovement] = useState(false);
  const [isFullMeasureSelection, setIsFullMeasureSelection] = useState(false);
  const [dropTarget, setDropTarget] = useState<{
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    noteIndex: number;
    x: number;
    y: number;
    height: number;
  } | null>(null);
  const [isDraggingNote, setIsDraggingNote] = useState(false);

  // Clear selection when playback starts
  useEffect(() => {
    if (isPlaying) {
      setSelection([]);
      setIsFullMeasureSelection(false);
    }
  }, [isPlaying]);

  const viewScore = useMemo(() => {
    let baseScore = score;

    if (isConcertPitch) {
      const newParts = score.parts.map((p) => {
        const trans = p.instrument?.transposition || 0;
        if (trans === 0) return p;
        return p.transpose(trans);
      });
      baseScore = score.withParts(newParts);
    }
    return baseScore;
  }, [score, isConcertPitch]);

  /** Whether the selected part writes its own meter at the selected bar — polymeter. */
  const selectedPartHasOwnMeter = useMemo(() => {
    const sel = selection[0];
    const staff = sel && score.parts[sel.partIndex]?.staves[sel.staffIndex];
    return !!staff && !!Score.staffTimeSignatureAt(staff, sel.measureIndex);
  }, [score, selection]);

  const currentClef = useMemo(() => {
    // The clef in force where the cursor is, which after a clef change earlier in the staff
    // is not the clef the staff started in.
    if (selection.length > 0) {
      const sel = selection[0];

      if (score.parts[sel.partIndex]?.staves[sel.staffIndex]) {
        return getEffectiveClefAt(score, sel.partIndex, sel.staffIndex, sel.measureIndex);
      }
    }
    if (score.parts.length > 0 && score.parts[0].staves.length > 0) {
      return getEffectiveClefAt(score, 0, 0, 0);
    }
    return Clef.Treble;
  }, [score, selection]);

  const singlePartIndex =
    visiblePartIndices && visiblePartIndices.length === 1 && score.parts.length > 1
      ? visiblePartIndices[0]
      : undefined;

  const currentSystemBreak = useMemo(() => {
    if (selection.length > 0) {
      const sel = selection[0];
      const measure =
        score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];

      if (measure) {
        if (singlePartIndex !== undefined) {
          const override = score.parts[singlePartIndex]?.layoutOverrides?.[sel.measureIndex];
          if (override?.systemBreak !== undefined) return override.systemBreak;
        }
        return score.measureMetadata[sel.measureIndex]?.systemBreak || false;
      }
    }
    return false;
  }, [score, selection, singlePartIndex]);

  const currentPageBreak = useMemo(() => {
    if (selection.length > 0) {
      const sel = selection[0];
      const measure =
        score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];

      if (measure) {
        if (singlePartIndex !== undefined) {
          const override = score.parts[singlePartIndex]?.layoutOverrides?.[sel.measureIndex];
          if (override?.pageBreak !== undefined) return override.pageBreak;
        }
        return score.measureMetadata[sel.measureIndex]?.pageBreak || false;
      }
    }
    return false;
  }, [score, selection, singlePartIndex]);

  /**
   * The mark (not a note) the user has clicked — a dynamic, a hairpin, a slur, a lyric, a
   * tempo… Drawn in the selection colour, removed by Delete. See `rendering/Markings.ts`.
   */
  const [selectedMarking, setSelectedMarking] = useState<MarkingSelection | null>(null);
  /** The mark under the pointer, outlined so the user can see a click would select it. */
  const [hoveredMarking, setHoveredMarking] = useState<MarkingBox | null>(null);

  /** The selected mark while it is dragged by its body or one of its ends. */
  const [markingDrag, setMarkingDrag] = useState<MarkingDrag | null>(null);
  /** What the pointer shows over the page: a mark can be moved, or a span's end stretched. */
  const [canvasCursor, setCanvasCursor] = useState('pointer');
  const [selectedRoadmap, setSelectedRoadmap] = useState<SelectedRoadmap | null>(null);

  // One thing is selected at a time: picking notes or a navigation direction lets go of the
  // mark, and so does leaving edit mode — there is nothing a viewer can do with it.
  useEffect(() => {
    if (selection.length > 0 || selectedRoadmap || !isEditMode) setSelectedMarking(null);
  }, [selection, selectedRoadmap, isEditMode]);

  // A mark that is no longer in the score — undone, or deleted with its note — is let go.
  useEffect(() => {
    if (!selectedMarking) return;
    if (!markingExists(score, selectedMarking)) setSelectedMarking(null);
  }, [score, selectedMarking]);
  const [hoveredRoadmap, setHoveredRoadmap] = useState<SelectedRoadmap | null>(null);
  const [isLyricEditMode, setIsLyricEditMode] = useState(false);
  const [lyricInputPosition, setLyricInputPosition] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [activeLyric, setActiveLyric] = useState('');
  const [activeVoice, setActiveVoice] = useState(0); // 0 = Voice 1, 1 = Voice 2
  const [loadingMagenta, setLoadingMagenta] = useState(false);
  const [harmonizeFeedback, setHarmonizeFeedback] = useState<{
    message: string;
    severity: 'success' | 'info' | 'warning' | 'error';
  } | null>(null);
  const [isMidiActive, setIsMidiActive] = useState(false);
  const [showNoMidiDeviceDialog, setShowNoMidiDeviceDialog] = useState(false);

  // Annotation state
  const [isAnnotationDialogOpen, setIsAnnotationDialogOpen] = useState(false);
  const [imageExportOpen, setImageExportOpen] = useState(false);
  const [isShortcutsDialogOpen, setIsShortcutsDialogOpen] = useState(false);
  const [isPedalSettingsOpen, setIsPedalSettingsOpen] = useState(false);
  const [annotationText, setAnnotationText] = useState('');
  /** UUID of the measure currently being annotated */
  const [selectedAnnotationMeasure, setSelectedAnnotationMeasure] = useState<string | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<number | null>(null);
  const [viewingAnnotations, setViewingAnnotations] = useState<ScoreAnnotation[]>([]);

  const hasNotationSelection =
    selection.length > 0 ||
    isFullMeasureSelection ||
    Boolean(selectedMarking) ||
    Boolean(selectedRoadmap) ||
    Boolean(selectedAnnotationMeasure) ||
    selectedAnnotationId !== null;

  const [isPreparingLearningMode, setIsPreparingLearningMode] = useState(false);
  const [pressedMidiNotes, setPressedMidiNotes] = useState<Set<number>>(new Set());
  const [playbackTime, setPlaybackTime] = useState(0);
  const playbackTimeRef = useRef(0);
  const playbackTimeListenersRef = useRef<Set<(time: number) => void>>(new Set());
  const subscribePlaybackTime = useCallback((listener: (time: number) => void) => {
    playbackTimeListenersRef.current.add(listener);
    listener(playbackTimeRef.current);
    return () => {
      playbackTimeListenersRef.current.delete(listener);
    };
  }, []);
  const [totalDuration, setTotalDuration] = useState(0);
  const [waterfallNotes, setWaterfallNotes] = useState<WaterfallNote[]>([]);
  const [isWaterfallInstrumentsOpen, setIsWaterfallInstrumentsOpen] = useState(false);
  const [waterfallTargetPartIndex, setWaterfallTargetPartIndex] = useState(0);

  // Tool state
  const [toolState, setToolState] = useState<ToolState>({
    duration: Duration.Quarter,
    isRest: false,
    accidental: 'natural' as Accidental | null,
    articulation: null as Articulation | null,
    ornament: null as Ornament | null,
    dynamic: null as string | null,
    tie: false,
    isSlurred: false,
    dotCount: 0,
    hairpin: null as HairpinType | null,
    textHairpin: null as HairpinType | null,
    glissando: null as GlissandoType | null,
    arpeggio: null as Arpeggio | null,
    ottava: null as OttavaType | null,
    pedal: null as 'sustain' | 'una-corda' | 'sostenuto' | null,
    pedalPlacement: null as 'start' | 'stop' | 'change' | 'continue' | null,
    pedalStyle: 'text' as 'text' | 'bracket' | 'mixed',
    isPickup: false,
    fret: 0,
    string: 1,
    isGrace: false,
    isCue: false,
    isCautionaryAccidental: false,
    isBracketedAccidental: false,
    color: '#000000',
    notehead: NoteheadShape.Normal,
    bowing: null as Bowing | null,
    fingering: null as number | null,
    isHammerOn: false,
    isPullOff: false,
    isPalmMute: false,
    isStringCircled: false,
    stemDirection: null as string | null,
    harmonic: null,
    bend: null,
    vibrato: null,
    isInsertMode: false,
    isRepitchMode: false,
  });

  // handleFretChange and handleStringChange are now in useScoreActions

  const [learningStats, setLearningStats] = useState({
    score: 0,
    accuracy: 100,
    total: 0,
    hits: 0,
  });
  const [showLearningResults, setShowLearningResults] = useState(false);
  const wasPlayingLearningRef = useRef(false);

  // Use a ref so the early useEffect below can read the current value without a forward reference
  const midiDevicesConnectedRef = useRef(false);
  const pageTurnerMidiRef = useRef<{
    isActive: boolean;
    inputSource: 'microphone' | 'midi';
    feedMidiNoteOn: (midi: number, velocity?: number) => void;
    feedMidiNoteOff: (midi: number) => void;
  }>({
    isActive: false,
    inputSource: 'microphone',
    feedMidiNoteOn: () => {},
    feedMidiNoteOff: () => {},
  });

  useEffect(() => {
    // Detect end of playback in learning mode to show results — only if a MIDI keyboard is connected
    if (isLearningMode && isPlaybackFinished && midiDevicesConnectedRef.current) {
      setShowLearningResults(true);
    }
  }, [isPlaybackFinished, isLearningMode]);

  const handleRestartPractice = () => {
    setShowLearningResults(false);
    onPlay?.(0);
  };

  const handleSavePracticeResult = async () => {
    // Send message to parent (website) to store the result
    if (window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PRACTICE_RESULT_RECORD',
          score_id: scoreId || 'unknown',
          score_value: learningStats.score,
          accuracy: learningStats.accuracy,
        },
        '*',
      );
    }
    setShowLearningResults(false);
  };

  const handlePlayInternal = useCallback(
    (startMeasure?: number) => {
      let measureToStart = typeof startMeasure === 'number' ? startMeasure : undefined;

      // Start from selection if no measure is provided
      if (measureToStart === undefined && selection.length > 0) {
        measureToStart = selection[0].measureIndex;
      }

      setSelection([]);
      onPlay?.(measureToStart);
    },
    [onPlay, selection],
  );

  useEffect(() => {
    if (isInsertMode !== undefined) {
      setToolState((prev) => ({ ...prev, isInsertMode }));
    }
  }, [isInsertMode]);

  const handleSaveAnnotation = async (): Promise<void> => {
    if (selectedAnnotationMeasure !== null && onAddAnnotation) {
      await onAddAnnotation(selectedAnnotationMeasure, annotationText, 'GENERAL');
      setIsAnnotationDialogOpen(false);
      setAnnotationText('');
    }
  };

  const handleDeleteAnnotation = async (): Promise<void> => {
    if (selectedAnnotationMeasure !== null && onAddAnnotation) {
      await onAddAnnotation(selectedAnnotationMeasure, '', 'DELETE');
      setIsAnnotationDialogOpen(false);
    }
  };

  /**
   * The note just typed, and the slot the cursor moved on to after it. While the cursor stays
   * there, arrows, accidentals and articulations act on the typed note — as in MuseScore and
   * Dorico — so fixing an octave or adding a sharp does not mean stepping back first.
   */
  const lastEnteredRef = useRef<{ entered: NoteSelection; cursor: NoteSelection } | null>(null);

  // Draw mode: a finger (or a mouse) writes notes the way a pen always does, for tablets with
  // no stylus. Remembered on this device only.
  const [isFingerDraw, setIsFingerDraw] = useState(() => {
    try {
      return localStorage.getItem('scorelabs.fingerDraw') === '1';
    } catch {
      return false;
    }
  });
  // Only offered with a touchscreen; a setting remembered on a touch device is ignored without one.
  // Once a stylus has written, fingers go back to scrolling for the rest of the visit, the way
  // pen apps work, and the switch is put away.
  const hasTouch = useHasTouchscreen();
  const [penSeen, setPenSeen] = useState(false);
  const [penInputMode, setPenInputMode] = useState<PenInputMode>('write');
  const [activePointerType, setActivePointerType] = useState<'touch' | 'pen' | 'mouse'>(() =>
    hasTouch ? 'touch' : 'mouse',
  );
  const activePointerTypeRef = useRef<'touch' | 'pen' | 'mouse'>(hasTouch ? 'touch' : 'mouse');
  const handlePointerTypeChange = useCallback((kind: 'touch' | 'pen' | 'mouse') => {
    activePointerTypeRef.current = kind;
    setActivePointerType((prev) => (prev === kind ? prev : kind));
  }, []);
  const handlePenSeen = useCallback(() => {
    activePointerTypeRef.current = 'pen';
    setActivePointerType('pen');
    setPenSeen(true);
  }, []);
  const [keyboardChordMode, setKeyboardChordMode] = useState(false);
  const [isGestureGuideOpen, setIsGestureGuideOpen] = useState(false);
  const [selectedTabString, setSelectedTabString] = useState(1);
  const [clipboardVersion, setClipboardVersion] = useState(0);
  const offerFingerDraw = hasTouch && !penSeen;
  const fingerDraws = offerFingerDraw && isFingerDraw;
  const handleToggleFingerDraw = useCallback(() => {
    setIsFingerDraw((prev) => {
      const next = !prev;

      try {
        localStorage.setItem('scorelabs.fingerDraw', next ? '1' : '0');
      } catch {
        // Private mode or blocked storage: the toggle still works for this visit.
      }
      return next;
    });
  }, []);
  /** When the last MIDI note was entered, to tell a chord's keys from a melody's. */
  const lastMidiEntryAtRef = useRef(0);
  /** The score the MIDI handler last produced, until the next render catches up with it. */
  const midiWorkingScoreRef = useRef<Score | null>(null);

  useEffect(() => {
    if (score !== midiWorkingScoreRef.current) midiWorkingScoreRef.current = null;
  }, [score]);

  /** Set for the length of one key press to point `applyBulkUpdate` at the typed note. */
  const entryTargetOverrideRef = useRef<NoteSelection[] | null>(null);

  useEffect(() => {
    const last = lastEnteredRef.current;

    if (last && !(selection.length === 1 && sameNotePosition(selection[0], last.cursor))) {
      lastEnteredRef.current = null;
    }
  }, [selection]);

  const entryDuration = useMemo(
    () => ({ duration: toolState.duration as Duration, dotCount: toolState.dotCount }),
    [toolState.duration, toolState.dotCount],
  );

  // After undo or redo, put the cursor on the first note the step changed. Left alone it
  // pointed at whatever the undone edit had moved it to — often a bar that no longer exists —
  // so nothing was selected and the next key press went nowhere.
  const previousScoreRef = useRef(score);
  const seenHistoryStepRef = useRef(historyStep);

  useEffect(() => {
    const prev = previousScoreRef.current;
    previousScoreRef.current = score;
    if (historyStep === seenHistoryStepRef.current) return;
    seenHistoryStepRef.current = historyStep;
    if (!isEditMode || prev === score) return;

    lastEnteredRef.current = null;
    setIsFullMeasureSelection(false);
    setSelection((current) => cursorAfterHistoryStep(prev, score, current));
  }, [score, historyStep, isEditMode]);

  const effectiveActionSelection = useMemo<NoteSelection[]>(() => {
    if (selection.length > 0) return selection;
    if (selectedMarking && selectedMarking.start.noteIndex >= 0) {
      const start = selectedMarking.start;

      if (selectedMarking.kind === 'beam') {
        const msr =
          score.parts[start.partIndex]?.staves[start.staffIndex]?.measures[start.measureIndex];
        const voice = msr?.getVoice(start.voiceIndex);
        const startNs = voice?.[start.noteIndex];
        const groupId = startNs?.notes.find((n) => n.beamGroup !== undefined)?.beamGroup;

        if (voice && groupId !== undefined) {
          const groupSels: NoteSelection[] = [];
          voice.forEach((ns, nIdx) => {
            if (ns.notes.some((n) => n.beamGroup === groupId)) {
              groupSels.push({
                partIndex: start.partIndex,
                staffIndex: start.staffIndex,
                measureIndex: start.measureIndex,
                voiceIndex: start.voiceIndex,
                noteIndex: nIdx,
              });
            }
          });
          if (groupSels.length > 0) return groupSels;
        }
      }
      return [
        {
          partIndex: start.partIndex,
          staffIndex: start.staffIndex,
          measureIndex: start.measureIndex,
          voiceIndex: start.voiceIndex,
          noteIndex: start.noteIndex,
        },
      ];
    }
    return selection;
  }, [selection, selectedMarking, score]);

  // Sync tool state with selection
  useEffect(() => {
    if (effectiveActionSelection.length > 0) {
      const lastSel = effectiveActionSelection[effectiveActionSelection.length - 1];
      const part = score.parts[lastSel.partIndex];
      const vIdx = lastSel.voiceIndex || 0;
      const noteSet =
        part?.staves[lastSel.staffIndex]?.measures[lastSel.measureIndex]?.getVoice(vIdx)?.[
          lastSel.noteIndex
        ];

      if (noteSet) {
        // Use the selected pitch index when inside a chord, falling back to the first note
        const firstNote = noteSet.notes[lastSel.pitchIndex ?? 0] ?? noteSet.notes[0];
        setToolState((prev) =>
          keepIfShallowEqual(prev, {
            ...prev,
            // A rest is the entry cursor, not a choice of length: the duration last picked has
            // to survive the cursor moving onto one, or typed notes take the rest's length.
            // Inside a tuplet however, slots have rigid constraints. If selecting a tuplet rest,
            // sync duration to the rest's duration so typed notes fit the tuplet slot.
            duration:
              noteSet.isRest && !noteSet.tuplet
                ? prev.duration
                : (noteSet.duration as NoteDuration),
            isRest: noteSet.isRest,
            accidental: firstNote.accidental || null,
            dotCount: noteSet.isRest && !noteSet.tuplet ? prev.dotCount : noteSet.dotCount,
            articulation: firstNote.articulation || null,
            ornament: firstNote.ornament || null,
            dynamic: firstNote.dynamic || null,
            tie: firstNote.tie || false,
            isSlurred: !!firstNote.slur,
            hairpin: firstNote.hairpin?.type || null,
            glissando: firstNote.glissando?.type || null,
            arpeggio: firstNote.arpeggio || null,
            ottava: firstNote.ottava?.type || null,
            pedal: firstNote.pedal?.type || null,
            pedalPlacement: firstNote.pedal?.placement || null,
            fret: firstNote.fret ?? 0,
            string: firstNote.string ?? 1,
            isGrace: firstNote.isGrace || false,
            isCue: firstNote.isCue || false,
            isCautionaryAccidental:
              !!firstNote.accidentalDisplay?.cautionary ||
              !!firstNote.accidentalDisplay?.parenthesized,
            isBracketedAccidental: !!firstNote.accidentalDisplay?.bracketed,
            color: firstNote.color || '#000000',
            notehead: firstNote.notehead ?? NoteheadShape.Normal,
            bowing: firstNote.bowing || null,
            fingering: firstNote.fingering || null,
            isHammerOn: firstNote.hammerOn === 'start',
            isPullOff: firstNote.pullOff === 'start',
            isPalmMute: firstNote.palmMute === 'start',
            isStringCircled: firstNote.isStringCircled || false,
            stemDirection: firstNote.stemDirection || null,
            harmonic: firstNote.harmonic || null,
            bend: firstNote.bend || null,
            vibrato: firstNote.vibrato || null,
          }),
        );
        setActiveVoice(vIdx);
      }
    }
  }, [effectiveActionSelection, score]);

  const hiddenMovementIndices = useMemo(() => {
    return score.layoutConfig?.hiddenMovementIndices ?? [];
  }, [score.layoutConfig?.hiddenMovementIndices]);

  const hiddenMovementSet = useMemo(() => {
    return new Set(hiddenMovementIndices);
  }, [hiddenMovementIndices]);

  const handleUpdateScore = useCallback(
    (newScore: Score) => {
      if (!onUpdateScore) return;

      if (hiddenMovementSet.size === 0) {
        onUpdateScore(newScore);
        return;
      }

      const protectedScore = preserveHiddenMovements(newScore, score, hiddenMovementSet);
      onUpdateScore(protectedScore);
    },
    [onUpdateScore, score, hiddenMovementSet],
  );

  // useScoreActions hook
  const scoreActions = useScoreActions(
    score,
    effectiveActionSelection,
    onUpdateScore ? handleUpdateScore : undefined,
    setToolState,
    toolState,
    !!layoutConfig.isFreeStyle,
    setSelection,
    entryTargetOverrideRef,
  );
  const {
    handleAccidentalChange,
    handleArticulationChange,
    handleFermataShapeChange,
    handleTieChange,
    handleSlurChange,
    handleDottedChange,
    handleOrnamentChange,
    handleBowingChange,
    applyBulkUpdate,
    applyNoteChange,
    handleCrossStaffMove,
    handleCrossStaffReset,
  } = scoreActions;

  /**
   * A duration change that does not fit in what is left of the bar is refused. That used to
   * happen silently, which reads as the key not working; say so instead. Only a single
   * selection is checked, since later notes of a multi-selection shift as earlier ones change.
   */
  const reportIfDurationRefused = (
    updated: Score | undefined,
    expected: { duration?: Duration; dotCount?: number },
  ) => {
    if (!updated || selection.length !== 1) return;
    const note = getNoteFromScore(updated, selection[0]);
    if (!note) return;
    // On the cursor rest the duration is still kept for the next typed note, which ties over
    // the barline when it does not fit, so nothing was refused.
    if (note.isRest && !note.tuplet && !layoutConfig.isFreeStyle) return;

    const refused =
      (expected.duration !== undefined && note.duration !== expected.duration) ||
      (expected.dotCount !== undefined && (note.dotCount || 0) !== expected.dotCount);

    if (refused) {
      setHarmonizeFeedback({ message: t.durationDoesNotFit, severity: 'info' });
      setToolState((prev) => ({
        ...prev,
        duration: note.duration as unknown as NoteDuration,
        dotCount: note.dotCount || 0,
      }));
    }
  };

  const handleDottedChangeWithFeedback = (val: number) => {
    reportIfDurationRefused(handleDottedChange(val), { dotCount: val });
  };

  const harmonizeFailureMessage = (code: HarmonizeFailureCode): string => {
    switch (code) {
      case 'model-unavailable':
        return t.aiHarmonizerErrorModel;
      case 'no-melody':
        return t.aiHarmonizerErrorNoMelody;
      case 'range-too-wide':
        return t.aiHarmonizerErrorRange;
      case 'nothing-to-fill':
        return t.aiHarmonizerErrorNothingToFill;
      case 'timed-out':
        return t.aiHarmonizerErrorTimeout;
      default:
        return t.aiHarmonizerErrorFailed;
    }
  };

  const handleApplyInfill = async () => {
    if (!onUpdateScore || !onInfill) return;

    requirePremium('AI Harmonizer', async () => {
      setLoadingMagenta(true);
      try {
        const newScore = await onInfill(score, selection);
        onUpdateScore(newScore);
        trackViewerEvent('ai_harmonize', {
          status: 'success',
          part_count: newScore.parts.length,
          selection_count: selection.length,
        });
        setHarmonizeFeedback({ message: t.aiHarmonizerSuccess, severity: 'success' });
      } catch (err) {
        console.error('AI Infill failed:', err);
        trackViewerEvent('ai_harmonize', {
          status: 'error',
          error_code: err instanceof HarmonizeError ? err.code : 'unknown',
        });
        setHarmonizeFeedback({
          message:
            err instanceof HarmonizeError
              ? harmonizeFailureMessage(err.code)
              : t.aiHarmonizerErrorFailed,
          severity: 'error',
        });
      } finally {
        setLoadingMagenta(false);
      }
    });
  };

  const handleChordify = async () => {
    if (!onUpdateScore || !onChordify) return;

    requirePremium('Chordify', async () => {
      setLoadingMagenta(true);
      try {
        const result = await onChordify(score);
        let newScore = score;

        // Chords from music21 carry their offset in quarter notes from the start of the score;
        // find each bar's start the same way, from its own time signature.
        const barStarts: number[] = [];
        let barStart = 0;

        for (let m = 0; m < score.getMeasureCount(); m++) {
          barStarts.push(barStart);
          const ts = score.getTimeSignatureAt(m);
          barStart += (ts.beats * 4) / ts.beatType;
        }

        // Apply chords to the score
        result.chords.forEach((chordInfo: ChordInfo) => {
          const offset = chordInfo.offset;
          let measureIndex = 0;

          while (
            measureIndex + 1 < barStarts.length &&
            barStarts[measureIndex + 1] <= offset + 0.01
          ) {
            measureIndex++;
          }

          const offsetInMeasure = offset - barStarts[measureIndex];

          // Apply chords to ALL parts and staves as requested
          newScore.parts.forEach((_part, partIdx) => {
            _part.staves.forEach((_staff, staffIdx) => {
              const part = newScore.parts[partIdx];
              const staff = part.staves[staffIdx];
              const measure = staff.measures[measureIndex];

              if (measure) {
                // Find note at offset
                let currentOffset = 0;

                const voice = measure.voices[0]; // For now, only voice 0

                for (let noteIdx = 0; noteIdx < voice.length; noteIdx++) {
                  const note = voice[noteIdx];

                  if (Math.abs(currentOffset - offsetInMeasure) < 0.01) {
                    // Found it - add the chord symbol
                    newScore = newScore.replaceNote(
                      partIdx,
                      staffIdx,
                      measureIndex,
                      noteIdx,
                      note.withChord(chordInfo.name),
                      0,
                    );
                    break;
                  }
                  currentOffset += note.getDurationValue(); // already in quarter notes
                  if (currentOffset > offsetInMeasure + 0.01) break; // Optimization: we've passed the offset
                }
              }
            });
          });
        });

        onUpdateScore(newScore);
        trackViewerEvent('ai_chordify', {
          status: 'success',
          chord_count: result.chords.length,
          part_count: newScore.parts.length,
        });
      } catch (err) {
        trackViewerEvent('ai_chordify', {
          status: 'error',
        });
        console.error('Chordify failed:', err);
      } finally {
        setLoadingMagenta(false);
      }
    });
  };

  const handleVoiceChange = (voice: number) => {
    setActiveVoice(voice);

    if (selection.length > 0 && onUpdateScore) {
      // If we have a selection, move the selected notes to the new voice
      let newScore = score;
      const newSelection: NoteSelection[] = [];

      // Sort selection to process from end to beginning to avoid index shifting if multiple notes per measure
      // But actually moveNoteToVoice replaces with rest, so index shouldn't shift in the source voice.
      // However, simplifiedRests might shift indices in the target voice.
      // For now, let's assume single note selection or simple cases.
      for (const sel of selection) {
        if (sel.voiceIndex === voice) {
          newSelection.push(sel);
          continue;
        }

        const fromVIdx = sel.voiceIndex || 0;
        newScore = newScore.moveNoteToVoice(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          fromVIdx,
          voice,
        );

        // Update selection to point to the note in the new voice
        // We need to find the new index of the note in the target voice
        let updatedMeasure =
          newScore.parts[sel.partIndex].staves[sel.staffIndex].measures[sel.measureIndex];
        const onset = score.parts[sel.partIndex].staves[sel.staffIndex].measures[
          sel.measureIndex
        ].getNoteOffset(fromVIdx, sel.noteIndex);

        let targetVoice = updatedMeasure.voices[voice];

        if (!targetVoice || targetVoice.length === 0) {
          const ts = updatedMeasure.timeSignature ?? newScore.getTimeSignatureAt(sel.measureIndex);
          updatedMeasure = updatedMeasure.fillVoiceWithRests(
            voice,
            updatedMeasure.getExpectedDuration(ts),
            ts,
          );
          newScore = newScore.replaceMeasure(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            updatedMeasure,
          );
          targetVoice = updatedMeasure.voices[voice] ?? [];
        }

        let currentOffset = 0;
        let newIdx = -1;

        for (let i = 0; i < targetVoice.length; i++) {
          const dur = targetVoice[i].getDurationValue();

          if (
            Math.abs(currentOffset - onset) < 0.001 ||
            (onset > currentOffset + 0.001 && onset < currentOffset + dur - 0.001)
          ) {
            newIdx = i;
            break;
          }
          currentOffset += dur;
        }

        if (newIdx !== -1) {
          newSelection.push({ ...sel, voiceIndex: voice, noteIndex: newIdx });
        }
      }

      onUpdateScore(newScore);
      setSelection(newSelection);
    } else if (voice > 0 && onUpdateScore) {
      // Ensure this voice exists in all measures of this part if no selection (just activeVoice change)
      // Actually, standard behavior might be to just set activeVoice.
      // But current code tries to ensure existence. Let's keep a simplified version.
    }
  };

  // Keyboard navigation and editing helpers for keyboard shortcuts
  /**
   * Removes whichever mark is currently selected — a dynamic, hairpin, slur, lyric, tempo, a
   * navigation direction — returning true when it consumed the Delete press. Notes and
   * measures are handled by handleDeleteSelection, which resets a measure rather than
   * removing it.
   */
  const deleteSelectedMarking = useCallback((): boolean => {
    if (!onUpdateScore) return false;

    if (selectedMarking) {
      const next = deleteMarking(score, selectedMarking);

      if (next) {
        onUpdateScore(next);
        setSelectedMarking(null);
        setHoveredMarking(null);
      }
      // Consumed either way: a Delete aimed at the score's own tempo must not go on to delete
      // whatever notes happen to be selected underneath it.
      return true;
    }

    if (selectedRoadmap) {
      const existing = score.measureMetadata[selectedRoadmap.measureIndex]?.roadmapDirections || [];
      onUpdateScore(
        score.withMeasureMetadata(selectedRoadmap.measureIndex, {
          roadmapDirections: existing.filter((d) => d !== selectedRoadmap.text),
        }),
      );
      setSelectedRoadmap(null);
      return true;
    }

    return false;
  }, [score, onUpdateScore, selectedMarking, selectedRoadmap]);

  const transcribe = useTranscribeMidi({
    score,
    audioPlayer,
    onUpdateScore,
    playbackSpeed,
  });
  const isTranscribePlaybackActive =
    transcribe.status === 'count-in' ||
    transcribe.status === 'recording' ||
    transcribe.status === 'looping';
  const isAnyPlaybackActive = !!isPlaying || isPaused || isTranscribePlaybackActive;

  useEffect(() => {
    if (window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'SCORE_PLAYBACK_SETTINGS',
          settings: {
            playbackSpeed,
            isMetronome,
            reverbLevel,
            playbackEngine,
            isConcertPitch,
            isSwing: !!score.swing,
            isExpressive: expressive,
            loopRange,
            chordPlayback,
            totalMeasures: Math.max(
              1,
              ...score.parts.map((p) => p.staves[0]?.measures.length ?? 0),
            ),
            isLearningMode,
            waitMode,
            ignoreOctaves,
            conductorEnabled,
            isMidiActive,
            isTranscribing: transcribe.status !== 'idle',
          },
        },
        '*',
      );
    }
  }, [
    playbackSpeed,
    isMetronome,
    reverbLevel,
    playbackEngine,
    isConcertPitch,
    score.swing,
    expressive,
    loopRange,
    chordPlayback,
    score.parts,
    isLearningMode,
    waitMode,
    ignoreOctaves,
    conductorEnabled,
    isMidiActive,
    transcribe.status,
  ]);

  const handleMidiNoteOn = useCallback(
    (midi: number, velocity = 96, timeStamp?: number) => {
      setPressedMidiNotes((prev) => {
        const next = new Set(prev);
        next.add(midi);
        return next;
      });

      if (pageTurnerMidiRef.current.isActive && pageTurnerMidiRef.current.inputSource === 'midi') {
        pageTurnerMidiRef.current.feedMidiNoteOn(midi, velocity);
      }

      if (transcribe.status !== 'idle') {
        transcribe.handleNoteOn(midi, velocity, timeStamp);
        return;
      }

      // Simple accidental logic based on key signature
      const fifths = score.keySignature.fifths;
      let pitch = new Pitch(midi);

      // Respell to flats if key has flats and it's a black key
      const chromaticIdx = midi % 12;
      const isBlackKey = [1, 3, 6, 8, 10].includes(chromaticIdx);

      if (fifths < 0 && isBlackKey) {
        // Find if flat spelling is better
        const flatSpellings: Record<number, { step: number; alter: number }> = {
          1: { step: 1, alter: -1 }, // Db
          3: { step: 2, alter: -1 }, // Eb
          6: { step: 4, alter: -1 }, // Gb
          8: { step: 5, alter: -1 }, // Ab
          10: { step: 6, alter: -1 }, // Bb
        };
        const s = flatSpellings[chromaticIdx];

        if (s) {
          pitch = new Pitch(midi, s.step, s.alter, Math.floor(midi / 12) - 1);
        }
      }

      // A drum pad's note number is the drum: General MIDI percussion is what electronic kits
      // and pad controllers send. On a drum staff it is heard, and entered, as that drum.
      const padPieces =
        selection.length > 0 ? kitPiecesForPart(score, selection[0].partIndex) : undefined;

      // Play sound
      if (audioPlayer) {
        const inst =
          selection.length > 0 ? score.parts[selection[0].partIndex].instrument : undefined;
        if (padPieces) audioPlayer.playDrum(midi);
        else audioPlayer.playPitch(pitch, undefined, inst);
      }

      if (!isEditMode || !onUpdateScore) return;

      // Keys pressed together arrive a few milliseconds apart and make one chord; a melody is
      // never played that fast. Several may also land before React re-renders, so the score
      // this handler last produced is built on rather than the (possibly stale) prop.
      const now = performance.now();
      const isChordTone = now - lastMidiEntryAtRef.current < MIDI_CHORD_WINDOW_MS;
      lastMidiEntryAtRef.current = now;
      const current = midiWorkingScoreRef.current ?? score;

      const commit = (next: Score) => {
        midiWorkingScoreRef.current = next;
        onUpdateScore(next);
        trackNoteEntry('midi_step', isChordTone ? 'chord' : 'note');
      };

      if (padPieces) {
        const piece = drumForPad(padPieces, midi);
        if (!piece) return;
        const last = lastEnteredRef.current;

        // Pads struck together are one beat: hi-hat and bass drum.
        const cursor = isChordTone && last ? last.cursor : selection[0];
        if (!cursor) return;
        const result = strikeDrum(current, cursor, piece, padPieces, {
          chordTarget: isChordTone && last ? last.entered : null,
          duration: toolState.duration as Duration,
          dotCount: toolState.dotCount,
          insertMode: !!toolState.isInsertMode,
          tieOverBarline: !layoutConfig.isFreeStyle,
        });
        if (!result) return;

        commit(result.score);
        setIsFullMeasureSelection(false);
        setSelection([result.cursor]);
        lastEnteredRef.current = { entered: result.entered, cursor: result.cursor };
        return;
      }

      // Calculate if accidental is needed based on key signature
      const getAlterInKey = (step: number, f: number): number => {
        const sharpOrder = [3, 0, 4, 1, 5, 2, 6]; // F, C, G, D, A, E, B
        const flatOrder = [6, 2, 5, 1, 4, 0, 3]; // B, E, A, D, G, C, F

        if (f > 0) {
          for (let i = 0; i < f; i++) if (sharpOrder[i] === step) return 1;
        } else if (f < 0) {
          for (let i = 0; i < Math.abs(f); i++) if (flatOrder[i] === step) return -1;
        }
        return 0;
      };

      const alterInKey = getAlterInKey(pitch.step, fifths);
      let accidental: Accidental | undefined = undefined;

      if (pitch.alter !== alterInKey) {
        if (pitch.alter === 1) accidental = Accidental.Sharp;
        else if (pitch.alter === -1) accidental = Accidental.Flat;
        else if (pitch.alter === 0) accidental = Accidental.Natural;
        else if (pitch.alter === 2) accidental = Accidental.DoubleSharp;
        else if (pitch.alter === -2) accidental = Accidental.DoubleFlat;
        else if (pitch.alter === 3) accidental = Accidental.TripleSharp;
        else if (pitch.alter === -3) accidental = Accidental.TripleFlat;
      }

      const typed = new Note(
        toolState.duration as Duration,
        pitch,
        false,
        toolState.dotCount,
        accidental,
      )
        .withGrace(toolState.isGrace)
        .withCue(toolState.isCue)
        .withAccidentalDisplay(
          accidental && toolState.isCautionaryAccidental
            ? { cautionary: true, parenthesized: true }
            : undefined,
        )
        .withColor(toolState.color);

      const typedTarget = lastEnteredRef.current?.entered;
      const chordNote = typedTarget && getNoteFromScore(current, typedTarget);

      if (isChordTone && typedTarget && chordNote && !chordNote.isRest) {
        if (chordNote.notes.some((n) => n.pitch?.midiNumber === pitch.midiNumber)) return;
        commit(
          updateNoteInScore(current, typedTarget, (n) =>
            n.withNotes([...n.notes, typed.withDuration(n.duration, n.dotCount)]),
          ),
        );
        return;
      }

      const cursor =
        lastEnteredRef.current && isChordTone ? lastEnteredRef.current.cursor : selection[0];
      if (!cursor) return;
      const target = getNoteFromScore(current, cursor);
      if (!target) return;

      // Step entry, like typing: a rest takes the chosen duration (tied over the barline if
      // it has to be); a note keeps its rhythm and only changes pitch. Either way the cursor
      // moves on and the new note stays the target of arrows and accidentals.
      let result: { score: Score; entered: NoteSelection; cursor: NoteSelection };

      if (target.isRest && !toolState.isInsertMode) {
        result = enterNote(
          current,
          cursor,
          new NoteSet([typed]),
          toolState.duration as Duration,
          toolState.dotCount,
          { tieOverBarline: !layoutConfig.isFreeStyle },
        );
      } else {
        const placed = toolState.isInsertMode
          ? current.insertNote(
              cursor.partIndex,
              cursor.staffIndex,
              cursor.measureIndex,
              cursor.noteIndex,
              new NoteSet([typed]),
              cursor.voiceIndex || 0,
              !layoutConfig.isFreeStyle,
            )
          : current.replaceNote(
              cursor.partIndex,
              cursor.staffIndex,
              cursor.measureIndex,
              cursor.noteIndex,
              new NoteSet([typed.withDuration(target.duration, target.dotCount)]),
              cursor.voiceIndex || 0,
            );
        const next = nextEntrySlot(placed, cursor);
        result = { score: next.score, entered: cursor, cursor: next.sel };
      }

      commit(result.score);
      setIsFullMeasureSelection(false);
      setSelection([result.cursor]);
      lastEnteredRef.current = { entered: result.entered, cursor: result.cursor };
    },
    [
      isEditMode,
      selection,
      score,
      audioPlayer,
      transcribe.status,
      transcribe.handleNoteOn,
      onUpdateScore,
      toolState.duration,
      toolState.dotCount,
      toolState.isGrace,
      toolState.isCue,
      toolState.isCautionaryAccidental,
      toolState.color,
      toolState.isInsertMode,
      layoutConfig.isFreeStyle,
    ],
  );

  const handleMidiNoteOff = useCallback(
    (midi: number, timeStamp?: number) => {
      setPressedMidiNotes((prev) => {
        const next = new Set(prev);
        next.delete(midi);
        return next;
      });

      if (pageTurnerMidiRef.current.isActive && pageTurnerMidiRef.current.inputSource === 'midi') {
        pageTurnerMidiRef.current.feedMidiNoteOff(midi);
      }

      if (transcribe.status !== 'idle') {
        transcribe.handleNoteOff(midi, timeStamp);
      }
    },
    [transcribe.handleNoteOff, transcribe.status],
  );

  const { midiDevicesConnected, deviceNames } = useMidiInput(
    handleMidiNoteOn,
    handleMidiNoteOff,
    isMidiActive || transcribe.isDialogOpen || transcribe.status !== 'idle',
    () => setShowNoMidiDeviceDialog(true),
  );
  // Keep ref in sync so the early useEffect (above useMidiInput) can read it safely
  midiDevicesConnectedRef.current = midiDevicesConnected;

  const humTranscribe = useHumTranscribe({
    score,
    onUpdateScore,
    playbackSpeed,
    trainingUploader: humTrainingUploader,
  });
  const isHumming = humTranscribe.status !== 'idle';
  const isHumRecording =
    humTranscribe.status === 'count-in' || humTranscribe.status === 'recording';

  const handlePlayPause = useCallback(() => {
    if (isPlaying) {
      onStop?.();
    } else {
      handlePlayInternal();
    }
  }, [isPlaying, onStop, handlePlayInternal]);

  const { activeProfile } = useShortcuts();

  // Every canvas keyboard shortcut is dispatched by the single listener further
  // down this file, driven by the active shortcut profile. Registering a second
  // window listener here is what used to make Cmd+Z undo twice and let note
  // entry silently overwrite an accidental applied by the same key press.
  const { advancedPalette, showNoteInputStrip } = useWorkspace();

  const previousLayoutRef = useRef<ScoreLayout | null>(null);
  /** Which glyph metrics `previousLayoutRef` was measured under. */
  const previousLayoutFontRef = useRef<boolean | null>(null);

  // Calculate layout at native resolution
  // Read before the layout, which depends on it: the engraved glyphs are not the same widths
  // as the hand-drawn ones, so the font arriving has to recalculate the page, not just repaint.
  const musicFontReady = useMusicFont(layoutConfig.musicFont);

  // Flow and Scroll both stack their pages in one scrolling column; Scroll just has one page.
  const isContinuousView = viewMode === ViewMode.Flow || viewMode === ViewMode.Scroll;

  const [containerHeight, setContainerHeight] = useState(0);
  const [containerWidth, setContainerWidth] = useState(0);

  // A phone shows a page as wide as the screen instead of an A4 page shrunk to fit it: the
  // systems reflow to fewer bars, so the staff is drawn at a readable size (it was 47%). Only
  // the scrolling views do this; Page view keeps the paper, and export lays out pages again.
  const phonePageWidth =
    isPhone && isContinuousView && containerWidth > 0
      ? Math.round((containerWidth - PHONE_PAGE_PADDING) / PHONE_READING_ZOOM / 8) * 8
      : undefined;

  const layout = useMemo(() => {
    const isStrip = viewMode === ViewMode.Strip;
    const layoutStart = perfStart();
    const newLayout = calculateScoreLayout(
      viewScore,
      {
        ...DEFAULT_LAYOUT_CONFIG,
        ...viewScore.layoutConfig,
        ...layoutConfig,
        ...(phonePageWidth ? { pageWidth: phonePageWidth } : {}),
        stripMode: isStrip,
        // Scroll view is one page as wide as the paper and as tall as the music. Only the
        // screen layout is pageless: PDF export lays the score out again, on pages.
        pageless: isStrip || viewMode === ViewMode.Scroll,
        theme: theme || 'light',
        // Zoom is now strictly visual, handled via CSS transform
        showMeasureNumbers: layoutConfig.showMeasureNumbers,
        annotations: annotations || [],
      },
      visiblePartIndices,
      // Relayout is incremental: the previous page is a starting point, not just a cache. That
      // is only sound while the glyphs have not changed size — and the music font arriving
      // changes every one of them. Seeding the new layout with the fallback's page left the
      // result depending on whether the font beat the first layout, which is two different
      // pages from the same score. Dropping the seed makes the answer the same either way.
      previousLayoutFontRef.current === musicFontReady
        ? previousLayoutRef.current || undefined
        : undefined,
    );
    perfEnd('layout', layoutStart, { ...lastLayoutStats });
    previousLayoutRef.current = newLayout;
    previousLayoutFontRef.current = musicFontReady;
    return newLayout;
    // `musicFontReady` belongs here, not only on the paint: the font's glyphs are not the same
    // widths as the hand-drawn ones, and the layout measures them. Repainting without
    // recalculating would draw engraved clefs and accidentals into slots reserved for the
    // fallback's — which is a race, since whether the font beat the first layout decided what
    // the page looked like.
    //
    // `viewMode` belongs here for the same reason: strip mode changes `stripMode` and
    // `pageless` above, which change the page the layout produces. The two arrived on separate
    // branches and both are needed — dropping either leaves the memo reading something it does
    // not recalculate for.
  }, [
    viewScore,
    layoutConfig,
    visiblePartIndices,
    theme,
    annotations,
    viewMode,
    musicFontReady,
    phonePageWidth,
  ]);

  useEffect(() => {
    if (layout && currentPage >= layout.pages.length && layout.pages.length > 0) {
      setCurrentPage(layout.pages.length - 1);
    }
  }, [layout, currentPage]);

  const handlePedalNextPage = useCallback(
    (event?: PedalTriggerEvent) => {
      if (
        hasNotationSelection &&
        event?.source === 'key' &&
        (event.detail.includes('ArrowDown') ||
          event.detail.includes('ArrowUp') ||
          event.detail.includes('ArrowRight') ||
          event.detail.includes('ArrowLeft'))
      ) {
        return;
      }
      if (viewMode === ViewMode.Paginated || !scrollContainerRef.current) {
        setCurrentPage((p) => (layout ? Math.min(layout.pages.length - 1, p + 1) : p + 1));
      } else {
        scrollContainerRef.current.scrollBy({
          top: scrollContainerRef.current.clientHeight * 0.8,
          behavior: 'smooth',
        });
      }
    },
    [layout, viewMode, hasNotationSelection],
  );

  const handlePedalPrevPage = useCallback(
    (event?: PedalTriggerEvent) => {
      if (
        hasNotationSelection &&
        event?.source === 'key' &&
        (event.detail.includes('ArrowDown') ||
          event.detail.includes('ArrowUp') ||
          event.detail.includes('ArrowRight') ||
          event.detail.includes('ArrowLeft'))
      ) {
        return;
      }
      if (viewMode === ViewMode.Paginated || !scrollContainerRef.current) {
        setCurrentPage((p) => Math.max(0, p - 1));
      } else {
        scrollContainerRef.current.scrollBy({
          top: -scrollContainerRef.current.clientHeight * 0.8,
          behavior: 'smooth',
        });
      }
    },
    [viewMode, hasNotationSelection],
  );

  const handlePedalRewind = useCallback(() => {
    onStop?.();
    audioPlayer?.seek(0);
    setCurrentPage(0);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [onStop, audioPlayer]);

  const handlePedalNextMeasure = useCallback(() => {
    if (selection.length > 0) {
      const sel = selection[0];
      const part = score.parts[sel.partIndex];
      const staff = part?.staves[sel.staffIndex];

      if (staff && sel.measureIndex < staff.measures.length - 1) {
        setSelection([{ ...sel, measureIndex: sel.measureIndex + 1, noteIndex: 0 }]);
      }
    }
  }, [selection, score]);

  const handlePedalPrevMeasure = useCallback(() => {
    if (selection.length > 0) {
      const sel = selection[0];

      if (sel.measureIndex > 0) {
        setSelection([{ ...sel, measureIndex: sel.measureIndex - 1, noteIndex: 0 }]);
      }
    }
  }, [selection]);

  usePedalController({
    onNextPage: handlePedalNextPage,
    onPrevPage: handlePedalPrevPage,
    onPlayPause: handlePlayPause,
    onRewind: handlePedalRewind,
    onNextMeasure: handlePedalNextMeasure,
    onPrevMeasure: handlePedalPrevMeasure,
    onToggleMetronome,
    enabled: true,
  });

  // The scroll container mounts after the score loads, so its size is observed through a
  // callback ref rather than once on mount, when it may not exist yet.
  const [scrollContainerEl, setScrollContainerEl] = useState<HTMLDivElement | null>(null);
  const attachScrollContainer = useCallback((el: HTMLDivElement | null) => {
    scrollContainerRef.current = el;
    setScrollContainerEl(el);
    // Measure straight away: the observer below only reports after the next frame.
    if (el) {
      setContainerWidth(el.clientWidth);
      setContainerHeight(el.clientHeight);
    }
  }, []);
  const [visiblePages, setVisiblePages] = useState<Set<number>>(new Set([0, 1]));
  const pageContainerRefs = useRef<Map<number, HTMLElement>>(new Map());

  // IntersectionObserver to track visible pages in Flow mode (with 1-page overscan)
  useEffect(() => {
    if (!isContinuousView || !scrollContainerRef.current || !layout) return;

    const container = scrollContainerRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        setVisiblePages((prev) => {
          const next = new Set(prev);
          entries.forEach((entry) => {
            const pageIndexStr = entry.target.getAttribute('data-virtual-page-index');

            if (pageIndexStr !== null) {
              const pIdx = parseInt(pageIndexStr, 10);

              if (entry.isIntersecting) {
                next.add(pIdx);
                // Overscan: add adjacent pages
                if (pIdx > 0) next.add(pIdx - 1);
                if (pIdx < layout.pages.length - 1) next.add(pIdx + 1);
              } else {
                // If not currentPage, unmount offscreen page
                if (pIdx !== currentPage && pIdx !== 0) {
                  next.delete(pIdx);
                }
              }
            }
          });
          // The observer is rebuilt with every layout (every edit) and reports at once.
          return keepIfSameSet(prev, next);
        });
      },
      {
        root: container,
        rootMargin: '400px 0px 400px 0px', // Pre-load 400px before scrolling into view
        threshold: 0.01,
      },
    );

    pageContainerRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [isContinuousView, layout, layout?.pages.length]);

  // ResizeObserver to track the container size (performance mode, phone and fit-width zoom)
  useEffect(() => {
    if (!scrollContainerEl) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerHeight(entry.contentRect.height);
        setContainerWidth(entry.contentRect.width);
      }
    });

    observer.observe(scrollContainerEl);
    return () => observer.disconnect();
  }, [scrollContainerEl]);

  useEffect(() => {
    if (
      viewMode === ViewMode.Performance &&
      containerHeight > 0 &&
      containerWidth > 0 &&
      layout?.pages[0] &&
      onZoomChange
    ) {
      const pageHeight = layout.pages[0].height;
      const pageWidth = layout.pages[0].width;

      // Gap size (matches gap: 6 which is 48px)
      const gapSize = 48;

      // Vertical padding (matches py: 2 which is 16px top + 16px bottom = 32px)
      const verticalPadding = 32;

      // Page margin (matches the + 100 added to Paper width/height)
      const pageMargin = 100;

      // Calculate zoom to fit height (leaving air top/bottom + page padding)
      const zoomToFitHeight = (containerHeight - verticalPadding - pageMargin) / pageHeight;

      // Calculate zoom to fit width (2 pages + gap + page padding for each)
      const zoomToFitWidth = ((containerWidth - gapSize) / 2 - pageMargin) / pageWidth;

      // Use the smaller of the two to ensure both fit
      const targetZoom = Math.min(zoomToFitHeight, zoomToFitWidth);

      // Only update if difference is significant to avoid flutter
      if (Math.abs(zoomLevel - targetZoom) > 0.001) {
        onZoomChange(targetZoom);
      }
    }
  }, [viewMode, layout, containerHeight, containerWidth, zoomLevel, onZoomChange]);

  // Zooming keeps its place: the point on the page under the fingers (a pinch) or in the middle
  // of the view (the zoom buttons and slider, the automatic fits) stays where it was on screen.
  // Points are kept in page units against each page's `[data-pen-overlay]` box, which every view
  // draws at the page's on-screen size, so margins and centring around the page don't matter.
  const pendingZoomAnchorRef = useRef<ZoomAnchor | null>(null);
  const zoomAnchorAt = useCallback(
    (x: number, y: number): ZoomAnchor | null => {
      const scroller = scrollContainerRef.current;
      if (!scroller || !layout) return null;
      let best: ZoomAnchor | null = null;
      let bestDistance = Infinity;

      scroller.querySelectorAll<HTMLElement>('[data-pen-overlay]').forEach((el) => {
        const page = Number(el.dataset.penOverlay);
        const width = layout.pages[page]?.width;
        const r = el.getBoundingClientRect();
        if (!width || r.width === 0) return;
        const dx = Math.max(r.left - x, 0, x - r.right);
        const dy = Math.max(r.top - y, 0, y - r.bottom);
        const d = Math.hypot(dx, dy);

        if (d < bestDistance) {
          const k = r.width / width;
          bestDistance = d;
          best = { page, px: (x - r.left) / k, py: (y - r.top) / k, x, y };
        }
      });
      return best;
    },
    [layout],
  );
  const viewCentreAnchor = useCallback(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return null;
    const r = scroller.getBoundingClientRect();
    const anchor = zoomAnchorAt(r.left + r.width / 2, r.top + r.height / 2);
    // A score opened at its top stays at its top when the editor fits it to the screen.
    return anchor && { ...anchor, keepTop: scroller.scrollTop <= 1 };
  }, [zoomAnchorAt]);

  // Two fingers zoom the score, not the page (whose toolbars would grow with it).
  const pinchedForRef = useRef('');
  const [editorRootEl, setEditorRootEl] = useState<HTMLDivElement | null>(null);
  const handlePinchZoom = useCallback(
    (z: number, at: { x: number; y: number }) => {
      pinchedForRef.current = `${containerWidth}|${containerHeight}|${viewMode}`;
      // Measured now, while the pinch preview still shows what the fingers were on.
      pendingZoomAnchorRef.current = zoomAnchorAt(at.x, at.y);
      onZoomChange?.(z);
    },
    [containerWidth, containerHeight, viewMode, onZoomChange, zoomAnchorAt],
  );
  const isPageView = viewMode === ViewMode.Paginated || viewMode === ViewMode.Performance;
  const handleSwipePage = useCallback(
    (direction: 1 | -1) => {
      const step = viewMode === ViewMode.Performance ? 2 : 1;
      const last = Math.max(0, (layout?.pages.length ?? 1) - step);
      setCurrentPage((p) => Math.min(last, Math.max(0, p + direction * step)));
      requestAnimationFrame(() => scrollContainerRef.current?.scrollTo({ top: 0, left: 0 }));
    },
    [viewMode, layout],
  );
  const handleTwoFingerTapUndo = useCallback(() => {
    if (!isEditMode || isAnyPlaybackActive || canUndo === false || !onUndo) return;
    trackEditorAction('undo', 'touch_gesture');
    onUndo();
  }, [isEditMode, isAnyPlaybackActive, canUndo, onUndo]);

  const handleThreeFingerTapRedo = useCallback(() => {
    if (!isEditMode || isAnyPlaybackActive || canRedo === false || !onRedo) return;
    trackEditorAction('redo', 'touch_gesture');
    onRedo();
  }, [isEditMode, isAnyPlaybackActive, canRedo, onRedo]);

  useTouchNavigation({
    root: editorRootEl,
    scroller: scrollContainerEl,
    zoom: zoomLevel,
    onZoom: onZoomChange ? handlePinchZoom : undefined,
    zoomEnabled: !fitWidth && viewMode !== ViewMode.Performance,
    onSwipePage: isPageView ? handleSwipePage : undefined,
    // With Draw on, one finger writes and only two fingers navigate.
    oneFingerSwipe: !fingerDraws,
    onTwoFingerTap: handleTwoFingerTapUndo,
    onThreeFingerTap: handleThreeFingerTapRedo,
    max: 3,
  });

  // A new zoom has arrived but is not on screen yet: the page still shows the old one, so this
  // is the moment to note what is in the middle of the view (a pinch has noted its own point).
  const anchoredZoomRef = useRef(zoomLevel);
  const anchorTakenForRef = useRef(zoomLevel);

  if (zoomLevel !== anchoredZoomRef.current && anchorTakenForRef.current !== zoomLevel) {
    anchorTakenForRef.current = zoomLevel;
    pendingZoomAnchorRef.current ??= viewCentreAnchor();
  }

  // Once the score is drawn at the new zoom (and the pinch preview is gone — the hook above
  // clears it first), scroll so the anchor point is back where it was, before the frame shows.
  useLayoutEffect(() => {
    const scroller = scrollContainerRef.current;
    const anchor = pendingZoomAnchorRef.current;
    pendingZoomAnchorRef.current = null;

    if (anchoredZoomRef.current !== zoomLevel && scroller && anchor && layout) {
      const el = scroller.querySelector<HTMLElement>(`[data-pen-overlay="${anchor.page}"]`);
      const width = layout.pages[anchor.page]?.width;

      if (el && width) {
        const r = el.getBoundingClientRect();
        const k = r.width / width;
        scroller.scrollLeft += r.left + anchor.px * k - anchor.x;
        if (anchor.keepTop) scroller.scrollTop = 0;
        else scroller.scrollTop += r.top + anchor.py * k - anchor.y;
      }
    }
    anchoredZoomRef.current = zoomLevel;
    anchorTakenForRef.current = zoomLevel;
  }, [zoomLevel, layout]);

  // When on a phone view, auto-zoom so the score fits the width/height of the phone view on page load
  useEffect(() => {
    if (isPhone && containerWidth > 0 && layout?.pages[0] && onZoomChange) {
      if (viewMode === ViewMode.Strip) return;
      // A zoom pinched on this screen stays until the screen or the view changes.
      if (pinchedForRef.current === `${containerWidth}|${containerHeight}|${viewMode}`) return;
      const pageWidth = layout.pages[0].width;
      const pageHeight = layout.pages[0].height;
      const horizontalPadding = PHONE_PAGE_PADDING;
      const verticalPadding = 24;

      let targetZoom: number;

      if (viewMode === ViewMode.Paginated || viewMode === ViewMode.Performance) {
        const zoomW = (containerWidth - horizontalPadding) / pageWidth;
        const zoomH =
          containerHeight > 0 ? (containerHeight - verticalPadding) / pageHeight : zoomW;
        targetZoom = Math.min(zoomW, zoomH);
      } else {
        targetZoom = (containerWidth - horizontalPadding) / pageWidth;
      }

      targetZoom = Math.max(0.1, Math.min(2.0, targetZoom));

      if (targetZoom > 0 && Math.abs(zoomLevel - targetZoom) > 0.005) {
        onZoomChange(targetZoom);
      }
    }
  }, [isPhone, viewMode, layout, containerWidth, containerHeight, zoomLevel, onZoomChange]);

  // When embedded in a narrow container (e.g. a preview panel), auto-zoom so the page
  // width always fits without horizontal scrolling.
  useEffect(() => {
    if (
      fitWidth &&
      !isPhone &&
      viewMode !== ViewMode.Performance &&
      viewMode !== ViewMode.Strip &&
      containerWidth > 0 &&
      layout?.pages[0] &&
      onZoomChange
    ) {
      const pageWidth = layout.pages[0].width;
      const pageMargin = 100; // matches the + 100 added to the page Paper width
      const targetZoom = (containerWidth - pageMargin) / pageWidth;

      if (targetZoom > 0 && Math.abs(zoomLevel - targetZoom) > 0.001) {
        onZoomChange(targetZoom);
      }
    }
  }, [fitWidth, isPhone, viewMode, layout, containerWidth, zoomLevel, onZoomChange]);

  // Tablets and narrow windows: a page wider than the score area hid its start under the
  // palette and ran off the right edge. Shrink it to fit whenever the area changes width, and
  // grow it back towards 100% when room returns (rotating to landscape), but leave any zoom the
  // reader chose in between alone — this only acts on a change of width or view.
  const fittedForRef = useRef('');
  const autoFitZoomRef = useRef<number | null>(null);
  useEffect(() => {
    if (
      isPhone ||
      fitWidth ||
      viewMode === ViewMode.Performance ||
      viewMode === ViewMode.Strip ||
      containerWidth <= 0 ||
      !layout?.pages[0] ||
      !onZoomChange
    ) {
      return;
    }

    // Keyed on the view too: a page view switched to has its own width to fit.
    const fitKey = `${Math.round(containerWidth)}|${viewMode}`;
    if (fittedForRef.current === fitKey) return;
    fittedForRef.current = fitKey;

    const pageMargin = 100; // matches the + 100 added to the page Paper width
    const fitZoom = Math.max(0.1, (containerWidth - pageMargin) / layout.pages[0].width);

    if (zoomLevel > fitZoom + 0.001) {
      autoFitZoomRef.current = fitZoom;
      onZoomChange(fitZoom);
    } else if (
      autoFitZoomRef.current !== null &&
      Math.abs(zoomLevel - autoFitZoomRef.current) < 0.001
    ) {
      const grown = Math.min(1, fitZoom);
      autoFitZoomRef.current = grown < 1 ? grown : null;
      if (Math.abs(grown - zoomLevel) > 0.001) onZoomChange(grown);
    }
  }, [isPhone, fitWidth, viewMode, layout, containerWidth, zoomLevel, onZoomChange]);

  const measureToPageMap = useMemo(() => {
    const map = new Map<number, number>();
    if (!layout) return map;
    layout.pages.forEach((page, pIdx) => {
      page.systemLayouts.forEach((system) => {
        system.staffLayouts.forEach((staff) => {
          staff.measureLayouts.forEach((measure) => {
            map.set(measure.measureIndex, pIdx);
          });
        });
      });
    });
    return map;
  }, [layout]);

  const measureToSystemYMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!layout) return map;

    if (isContinuousView) {
      let accumulatedHeight = 32; // py: 4
      layout.pages.forEach((page) => {
        const ls = layoutConfig.staffLineSpacing;
        page.systemLayouts.forEach((system) => {
          system.staffLayouts.forEach((staff) => {
            staff.measureLayouts.forEach((measure) => {
              // staff.y is the middle staff line. Subtract 2.5 * ls to get top of staff.
              const staffTopY = staff.y - 2.5 * ls;
              const yPos = accumulatedHeight + 48 + staffTopY * zoomLevel;
              map.set(`${measure.measureIndex}-${staff.staffIndex}`, yPos);
              if (!map.has(`${measure.measureIndex}`)) {
                // Measure fallback maps to system top
                map.set(`${measure.measureIndex}`, accumulatedHeight + 48 + system.y * zoomLevel);
              }
            });
          });
        });
        accumulatedHeight += page.height * zoomLevel + 100 + 32; // Paper height + gap
      });
    } else {
      layout.pages.forEach((page) => {
        const ls = layoutConfig.staffLineSpacing;
        page.systemLayouts.forEach((system) => {
          system.staffLayouts.forEach((staff) => {
            staff.measureLayouts.forEach((measure) => {
              // staff.y is the middle staff line. Subtract 2.5 * ls to get top of staff.
              const staffTopY = staff.y - 2.5 * ls;
              const yPos = 32 + 48 + staffTopY * zoomLevel;
              map.set(`${measure.measureIndex}-${staff.staffIndex}`, yPos);
              if (!map.has(`${measure.measureIndex}`)) {
                // Measure fallback maps to system top
                map.set(`${measure.measureIndex}`, 32 + 48 + system.y * zoomLevel);
              }
            });
          });
        });
      });
    }
    return map;
  }, [layout, zoomLevel, isContinuousView, layoutConfig.staffLineSpacing]);

  const measureToSystemHeightMap = useMemo(() => {
    const map = new Map<number, number>();
    if (!layout) return map;

    layout.pages.forEach((page) => {
      page.systemLayouts.forEach((system) => {
        system.staffLayouts.forEach((staff) => {
          staff.measureLayouts.forEach((measure) => {
            map.set(measure.measureIndex, system.height * zoomLevel);
          });
        });
      });
    });
    return map;
  }, [layout, zoomLevel]);

  const handleMeasureChange = useCallback(
    (measureIndex: number) => {
      if (
        (!isAnyPlaybackActive && !pageTurnerMidiRef.current.isActive) ||
        !scrollContainerRef.current ||
        !layout
      ) {
        return;
      }

      const localSystemY = measureToSystemYMap.get(`${measureIndex}`);
      const systemHeight = measureToSystemHeightMap.get(measureIndex);

      if (localSystemY === undefined || systemHeight === undefined) return;

      const container = scrollContainerRef.current;
      const containerRect = container.getBoundingClientRect();
      if (containerRect.height <= 0) return;

      const currentScroll = container.scrollTop;
      const topPadding = Math.min(60, containerRect.height * 0.15);
      const bottomPadding = Math.min(60, containerRect.height * 0.15);

      const systemTop = localSystemY;
      const systemBottom = systemTop + systemHeight;

      const visibleTop = currentScroll + topPadding;
      const visibleBottom = currentScroll + containerRect.height - bottomPadding;

      // Check if system is comfortably within visible boundaries
      const isSystemVisible = systemTop >= visibleTop && systemBottom <= visibleBottom;
      if (isSystemVisible) return;

      // Position system near top of container
      const targetScroll = systemTop <= 250 * zoomLevel ? 0 : Math.max(0, systemTop - topPadding);

      if (Math.abs(container.scrollTop - targetScroll) > 2) {
        container.scrollTo({
          top: targetScroll,
          behavior: 'smooth',
        });
      }
    },
    [isAnyPlaybackActive, layout, measureToSystemYMap, measureToSystemHeightMap, zoomLevel],
  );

  const pageTurner = usePageTurner({
    score,
    layout,
    viewMode,
    currentPage,
    measureToPageMap,
    selectedMeasureIndex: selection[0]?.measureIndex,
    onPageChange: setCurrentPage,
    onMeasureChange: handleMeasureChange,
  });

  pageTurnerMidiRef.current = {
    isActive: pageTurner.isActive,
    inputSource: pageTurner.inputSource,
    feedMidiNoteOn: pageTurner.feedMidiNoteOn,
    feedMidiNoteOff: pageTurner.feedMidiNoteOff,
  };

  // Re-anchor the Page Turner when the user clicks a different measure while active
  useEffect(() => {
    if (pageTurner.isActive && selection.length > 0) {
      pageTurner.seekToMeasure(selection[0].measureIndex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageTurner.isActive, selection[0]?.measureIndex]);

  // Auto-follow selection to proper page and scroll position
  useEffect(() => {
    if (selection.length === 1) {
      const sel = selection[0];

      // Check if selection changed
      const selectionChanged =
        lastSelectionRef.current.length === 0 ||
        sel.measureIndex !== lastSelectionRef.current[0]?.measureIndex ||
        sel.staffIndex !== lastSelectionRef.current[0]?.staffIndex ||
        sel.noteIndex !== lastSelectionRef.current[0]?.noteIndex;
      // Noted straight away: the returns below (the note already in view) used to skip it, so the
      // selection stayed "new" for good and every zoom or relayout scrolled back to it.
      lastSelectionRef.current = selection;

      // Only handle page switching in Paginated and Performance modes
      if (!isContinuousView && viewMode !== ViewMode.Strip) {
        const targetPage = measureToPageMap.get(sel.measureIndex);

        if (targetPage !== undefined) {
          const isPageVisible =
            viewMode === ViewMode.Performance
              ? targetPage === currentPage || targetPage === currentPage + 1
              : targetPage === currentPage;

          if (!isPageVisible && selectionChanged) {
            const nextTarget =
              viewMode === ViewMode.Performance ? targetPage - (targetPage % 2) : targetPage;
            setCurrentPage(nextTarget);
            if (scrollContainerRef.current) {
              scrollContainerRef.current.scrollTop = 0;
            }
          }
        }
      }

      if (selectionChanged && scrollContainerRef.current) {
        const container = scrollContainerRef.current;
        const containerRect = container.getBoundingClientRect();

        if (viewMode === ViewMode.Strip && layout) {
          const primaryStaff = layout.pages[0]?.systemLayouts[0]?.staffLayouts[0];
          const ml = primaryStaff?.measureLayouts.find((m) => m.measureIndex === sel.measureIndex);

          if (ml && containerRect.width > 0) {
            const noteLayout = getAllMeasureNoteLayouts(ml).find(
              (nl) =>
                nl.noteIndex === sel.noteIndex && (nl.voiceIndex || 0) === (sel.voiceIndex || 0),
            );
            const noteX = (noteLayout ? noteLayout.x : ml.x) * zoomLevel;
            const scrollLeft = container.scrollLeft;
            const margin = 80;

            if (noteX < scrollLeft + margin || noteX > scrollLeft + containerRect.width - margin) {
              container.scrollTo({
                left: Math.max(0, noteX - containerRect.width * 0.3),
                behavior: 'smooth',
              });
            }
          }
        } else if (containerRect.height > 0) {
          const staffKey = `${sel.measureIndex}-${sel.staffIndex}`;
          const staffTop = measureToSystemYMap.get(staffKey);
          const systemTop = measureToSystemYMap.get(`${sel.measureIndex}`) ?? staffTop;
          const systemHeight =
            measureToSystemHeightMap.get(sel.measureIndex) ??
            6 * layoutConfig.staffLineSpacing * zoomLevel;

          if (staffTop !== undefined && systemTop !== undefined) {
            const currentScroll = container.scrollTop;
            const staffHeight = 6 * layoutConfig.staffLineSpacing * zoomLevel;
            const staffBottom = staffTop + staffHeight;
            const systemBottom = systemTop + systemHeight;

            const topPadding = Math.min(60, containerRect.height * 0.15);
            const dockClearance = isEditMode && (hasTouch || penSeen) ? 92 : 0;
            const bottomPadding = Math.min(
              150,
              Math.min(60, containerRect.height * 0.15) + dockClearance,
            );

            const visibleTop = currentScroll + topPadding;
            const visibleBottom = currentScroll + containerRect.height - bottomPadding;

            const isStaffVisible = staffTop >= visibleTop && staffBottom <= visibleBottom;
            const isSystemVisible = systemTop >= visibleTop && systemBottom <= visibleBottom;

            const isSystemTooTall =
              systemHeight > containerRect.height - topPadding - bottomPadding;

            if (isStaffVisible && (isSystemVisible || isSystemTooTall)) {
              return;
            }

            let targetScroll: number;
            const refTop = sel.staffIndex === 0 || !isSystemTooTall ? systemTop : staffTop;

            if (refTop - topPadding <= 80 || refTop <= 250 * zoomLevel) {
              targetScroll = 0;
            } else {
              targetScroll = Math.max(0, refTop - topPadding);
            }

            if (Math.abs(container.scrollTop - targetScroll) > 2) {
              container.scrollTo({
                top: targetScroll,
                behavior: isHumming ? 'auto' : 'smooth',
              });
            }
          }
        }
      }
    }
    lastSelectionRef.current = selection;
  }, [
    selection,
    measureToPageMap,
    currentPage,
    measureToSystemYMap,
    measureToSystemHeightMap,
    isHumming,
    viewMode,
    isContinuousView,
    zoomLevel,
    layoutConfig.staffLineSpacing,
  ]);

  // Ref to track last system scrolled to during playback lookahead
  const lastLookaheadSystemRef = useRef<string | null>(null);

  // Sync playback time & 1-second lookahead scrolling for play mode
  useEffect(() => {
    if (!isAnyPlaybackActive || !audioPlayer) return;

    setTotalDuration(audioPlayer.getTotalDuration());

    let raf: number;

    const syncTime = () => {
      const VISUAL_LATENCY_OFFSET = 0.1;
      const curTime = Math.max(0, audioPlayer.getCurrentTime() - VISUAL_LATENCY_OFFSET);
      playbackTimeRef.current = curTime;
      playbackTimeListenersRef.current.forEach((listener) => listener(curTime));

      // Only drive React state at 60 FPS for views that render from the playbackTime prop;
      // PlaybackTimeline subscribes via DOM refs so normal playback causes zero ScoreCanvas renders.
      if (isConductorStage || isLearningMode) {
        setPlaybackTime(curTime);
      }

      // If Conductor Stage is active, skip background score scrolling to save CPU/GPU cycles
      if (isConductorStage) {
        raf = requestAnimationFrame(syncTime);
        return;
      }

      // Sync active page based on playback time
      if (layout && viewMode !== ViewMode.Strip) {
        const timings = audioPlayer.getMeasureTimings();

        if (timings.length > 0) {
          let currentTiming = timings[0];

          for (let i = 0; i < timings.length; i++) {
            if (curTime >= timings[i].startTime) {
              currentTiming = timings[i];
            } else {
              break;
            }
          }

          const targetPage = measureToPageMap.get(currentTiming.measureIndex);

          if (targetPage !== undefined) {
            if (viewMode === ViewMode.Performance) {
              const perfPage = targetPage - (targetPage % 2);
              setCurrentPage((p) => (p !== perfPage ? perfPage : p));
            } else {
              setCurrentPage((p) => (p !== targetPage ? targetPage : p));
            }

            if (isContinuousView) {
              setVisiblePages((prev) => {
                if (prev.has(targetPage)) return prev;
                const next = new Set(prev);
                next.add(targetPage);
                if (targetPage > 0) next.add(targetPage - 1);
                if (targetPage < layout.pages.length - 1) next.add(targetPage + 1);
                return next;
              });
            }
          }
        }
      }

      // Horizontal playback scrolling in Strip mode
      if (viewMode === ViewMode.Strip && scrollContainerRef.current && layout) {
        const timings = audioPlayer.getMeasureTimings();

        if (timings.length > 0) {
          const idx = timingIndexAt(timings, curTime);
          const timing = timings[idx];
          const next = timings[idx + 1];
          const primaryStaff = layout.pages[0]?.systemLayouts[0]?.staffLayouts[0];

          const cursorMeasure = (measureIndex: number) => {
            const found = primaryStaff?.measureLayouts.find((m) => m.measureIndex === measureIndex);

            return found ? cursorMeasureOf(found, 0, 0, layoutConfig.staffLineSpacing) : undefined;
          };

          const ml = cursorMeasure(timing.measureIndex);

          if (ml) {
            const playheadX =
              playbackCursorX(ml, timing, curTime, next && cursorMeasure(next.measureIndex)) *
              zoomLevel;

            const container = scrollContainerRef.current;
            const anchorOffset = Math.max(
              container.clientWidth * 0.28,
              stripStickyWidthRef.current + 48,
            );
            const paddingLeft = isPhone ? 16 : 60;
            const targetScroll = Math.max(0, playheadX + paddingLeft - anchorOffset);

            container.scrollLeft = targetScroll;
          }
        }
      } else if (scrollContainerRef.current && layout) {
        const timings = audioPlayer.getMeasureTimings();

        if (timings.length > 0) {
          const futureTime = curTime + 1.0;
          const futureTiming = timings.find(
            (t) => futureTime >= t.startTime && futureTime < t.startTime + t.duration,
          );

          if (futureTiming) {
            const nextSystemY = measureToSystemYMap.get(`${futureTiming.measureIndex}`);

            if (nextSystemY !== undefined) {
              const systemKey = `${futureTiming.measureIndex}-${nextSystemY}`;

              if (lastLookaheadSystemRef.current !== systemKey) {
                const container = scrollContainerRef.current;
                const containerRect = container.getBoundingClientRect();

                if (containerRect.height > 0) {
                  const currentScroll = container.scrollTop;
                  const topPadding = Math.min(60, containerRect.height * 0.15);
                  const relativeTop = nextSystemY - currentScroll;
                  const isNextSystemVisible =
                    relativeTop >= topPadding && relativeTop <= containerRect.height - topPadding;

                  if (!isNextSystemVisible) {
                    lastLookaheadSystemRef.current = systemKey;
                    const targetScroll =
                      nextSystemY <= 250 * zoomLevel ? 0 : Math.max(0, nextSystemY - topPadding);

                    if (Math.abs(container.scrollTop - targetScroll) > 2) {
                      container.scrollTo({
                        top: targetScroll,
                        behavior: 'smooth',
                      });
                    }
                  }
                }
              }
            }
          }
        }
      }

      raf = requestAnimationFrame(syncTime);
    };
    raf = requestAnimationFrame(syncTime);

    return () => {
      cancelAnimationFrame(raf);
      setPlaybackTime(playbackTimeRef.current);
    };
  }, [
    isAnyPlaybackActive,
    audioPlayer,
    layout,
    measureToPageMap,
    measureToSystemYMap,
    zoomLevel,
    isConductorStage,
    isLearningMode,
    viewMode,
    isContinuousView,
  ]);

  // Wait Mode Logic
  useEffect(() => {
    if (!isPlaying || !waitMode || !audioPlayer) return;

    const checkWait = () => {
      const currentTime = audioPlayer.getCurrentTime();
      const lookAhead = 0.05; // 50ms window
      const trackedNotes = audioPlayer.getTrackedNotes();

      // Find notes that should be playing right now
      const requiredNotes = trackedNotes.filter(
        (n) => n.startTimeSec >= currentTime && n.startTimeSec <= currentTime + lookAhead,
      );

      if (requiredNotes.length > 0) {
        // Check if all required notes (midis) are pressed
        const requiredMidis = new Set(
          requiredNotes
            .map((n) => {
              const pitch = n.note.pitch;
              return pitch ? pitch.midiNumber : -1;
            })
            .filter((m) => m !== -1),
        );

        let allPressed = true;

        for (const midi of requiredMidis) {
          const isPressed = ignoreOctaves
            ? Array.from(pressedMidiNotes).some((pm) => pm % 12 === midi % 12)
            : pressedMidiNotes.has(midi);

          if (!isPressed) {
            allPressed = false;
            break;
          }
        }

        if (!allPressed) {
          audioPlayer.pause();
        } else {
          audioPlayer.resume();
        }
      } else {
        audioPlayer.resume();
      }
    };

    const interval = setInterval(checkWait, 20);
    return () => clearInterval(interval);
  }, [isPlaying, waitMode, ignoreOctaves, audioPlayer, pressedMidiNotes]);

  // Render score when layout changes
  // In the scrolling views a page is cut into strips at the gaps between systems, so that a
  // zoom only repaints sharp the strips near the view (see the painter) rather than whole pages.
  const tilesByPage = useMemo<readonly (readonly CanvasTile[])[]>(
    () =>
      layout.pages.map((page) =>
        pageTiles(
          page.width,
          page.height,
          page.systemLayouts,
          undefined,
          isContinuousView ? SCROLLING_VIEW_TILE_SPAN : undefined,
        ),
      ),
    [layout, isContinuousView],
  );

  // The zoom the page is painted for. Zoom itself is a CSS scale, so it shows at once; the sharp
  // repaint at the new resolution — every measure on the page, which can take a good fraction
  // of a second on a tablet — waits until the pinch or the slider has stopped moving.
  // Kept in a ref, not state: the delayed repaint calls the painter itself rather than costing
  // a whole render of the editor.
  const paintZoomRef = useRef(zoomLevel);
  const paintPagesRef = useRef<(includeOffscreen?: boolean) => void>(() => undefined);
  const deferredPaintRafRef = useRef<number | null>(null);
  useEffect(() => {
    if (paintZoomRef.current === zoomLevel) return;

    const timer = window.setTimeout(() => {
      paintZoomRef.current = zoomLevel;
      paintPagesRef.current();
    }, ZOOM_REPAINT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [zoomLevel]);

  const pagePaintCacheRef = useRef<
    Map<
      string,
      {
        systemLayouts: readonly StaffSystemLayout[];
        dpr: number;
        tileX: number;
        tileY: number;
        width: number;
        height: number;
        selectedMarking: MarkingSelection | null;
        theme: string;
        isEditMode: boolean;
        hideEmptyMeasureRests: boolean;
        musicFontReady: boolean;
        isCoverPage: boolean;
        rendersScoreMeta: boolean;
        scoreMetaKey: string;
        movementHeaderKey: string;
        drumKey: (typeof layout.pages)[number]['drumKey'];
        annotations: readonly ScoreAnnotation[] | undefined;
        staffGroupsKey: string;
      }
    >
  >(new Map());
  const tileMarkingBoxesRef = useRef<Map<string, MarkingBox[]>>(new Map());

  // The painter, rebuilt each render so it reads the current score and settings. Run before the
  // browser shows the frame, so a page that has just come into view is never seen blank.
  paintPagesRef.current = (includeOffscreen = false) => {
    if (deferredPaintRafRef.current !== null && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(deferredPaintRafRef.current);
      deferredPaintRafRef.current = null;
    }

    const paintStart = perfStart();
    const paintZoom = paintZoomRef.current;
    const scroller = scrollContainerRef.current;
    const viewRect = scroller?.getBoundingClientRect() ?? null;
    const canCullOffscreen =
      !includeOffscreen && viewRect !== null && viewRect.width > 0 && viewRect.height > 0;
    // Render all canvases that have a data-page-index attribute
    const canvases = document.querySelectorAll<HTMLCanvasElement>('canvas[data-page-index]');
    let didRepaintAny = false;
    let paintedTiles = 0;
    let skippedOffscreen = false;
    const repaintedPages = new Set<number>();

    const activeTheme = theme || 'light';
    const activeMarking = isEditMode ? selectedMarking : null;
    const hideEmptyMeasureRests =
      isEditMode &&
      !isEngraveMode &&
      !isAnyPlaybackActive &&
      ((penSeen && penInputMode === 'write') || fingerDraws);
    const scoreMetaKey = [
      viewScore.title || '',
      viewScore.subtitle || '',
      viewScore.composer || '',
      viewScore.arranger || '',
      viewScore.lyricist || '',
      viewScore.dedication || '',
      viewScore.date || '',
      viewScore.copyright || '',
      viewScore.hasCoverPage ? '1' : '0',
    ].join('\0');
    const staffGroupsKey = JSON.stringify(viewScore.staffGroups ?? []);

    canvases.forEach((canvas) => {
      const pageIndex = parseInt(canvas.getAttribute('data-page-index') || '0', 10);
      if (pageIndex >= layout.pages.length) return;
      const tileIndex = parseInt(canvas.getAttribute('data-tile-index') || '0', 10);
      const tileX = parseFloat(canvas.getAttribute('data-tile-x') || '0') || 0;
      const tileY = parseFloat(canvas.getAttribute('data-tile-y') || '0') || 0;

      if (canCullOffscreen && viewRect) {
        const rect = canvas.getBoundingClientRect();

        if (
          rect.width > 0 &&
          rect.height > 0 &&
          (rect.bottom < viewRect.top - 100 ||
            rect.top > viewRect.bottom + 100 ||
            rect.right < viewRect.left - 100 ||
            rect.left > viewRect.right + 100)
        ) {
          skippedOffscreen = true;
          return;
        }
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const page = layout.pages[pageIndex];
      const tileW = parseFloat(canvas.getAttribute('data-logical-width') || '0') || page.width;
      const tileH = parseFloat(canvas.getAttribute('data-logical-height') || '0') || page.height;
      const directZoom = canvas.getAttribute('data-direct-zoom') === '1';
      const effectiveZoom = directZoom ? Math.max(0.1, paintZoom) : Math.max(1, paintZoom);
      // Back each tile canvas with enough pixels for the display's actual pixel density
      // (devicePixelRatio) and zoom level — because tall Scroll pages and wide Strip pages
      // are split into compact tiles (pageTiles), every tile stays well under the browser's
      // 32,767 px limit and renders at full Retina sharpness.
      const deviceDpr = window.devicePixelRatio || 1;
      const sharpDpr = canvasBackingScale(tileW, tileH, deviceDpr * effectiveZoom);
      // Only what is on screen, or about to be, is worth painting at the full zoomed sharpness:
      // at a high zoom that is a small part of the score, and every extra pixel is paint and
      // upload time on a tablet. The rest is painted as at 100% and sharpened when it scrolls
      // near (see the scroll handler below).
      const nearView = !directZoom || !viewRect || isNearView(canvas, viewRect);
      const neededDpr = nearView
        ? sharpDpr
        : canvasBackingScale(tileW, tileH, deviceDpr * Math.min(1, effectiveZoom));
      const cacheKey = `${pageIndex}:${tileIndex}`;
      const prevPaint = pagePaintCacheRef.current.get(cacheKey);
      // Resizing a canvas erases it, so a zoom change used to repaint the whole page. A picture
      // with at least the pixels needed, and not wastefully more than the sharp ones, is kept:
      // zooming out never repaints, and neither does zooming back in to where it was painted.
      const dpr =
        prevPaint &&
        prevPaint.dpr >= neededDpr - 1e-6 &&
        prevPaint.dpr <= sharpDpr * MAX_BACKING_OVERSHOOT
          ? prevPaint.dpr
          : neededDpr;
      const targetWidth = Math.round(tileW * dpr);
      const targetHeight = Math.round(tileH * dpr);

      const isCoverPage = Boolean(
        page.isCoverPage ||
        (viewMode !== ViewMode.Strip && viewScore.hasCoverPage && pageIndex === 0),
      );
      const rendersScoreMeta =
        isCoverPage || page.titleY !== undefined || page.copyrightY !== undefined;
      const movementHeaderKey = page.movementHeader
        ? `${page.movementHeader.number}\0${page.movementHeader.title || ''}\0${page.movementHeaderY ?? 0}`
        : '';

      const isMultiTile = (tilesByPage[pageIndex]?.length ?? 1) > 1;
      const systemsMatchTile = (() => {
        if (!prevPaint || prevPaint.systemLayouts.length !== page.systemLayouts.length) {
          return false;
        }

        const pad = tileStaffClipPad(layoutConfig.staffLineSpacing);
        const clipTop = tileY - pad;
        const clipBottom = tileY + tileH + pad;

        for (let idx = 0; idx < page.systemLayouts.length; idx++) {
          const prevSys = prevPaint.systemLayouts[idx];
          const nextSys = page.systemLayouts[idx];
          if (prevSys === nextSys) continue;
          if (!isMultiTile) return false;
          if (
            prevSys.y !== nextSys.y ||
            prevSys.height !== nextSys.height ||
            prevSys.staffLayouts.length !== nextSys.staffLayouts.length
          ) {
            return false;
          }

          // Check barline columns on staff 0: a measure-width shift moves system-wide barlines
          // across every tile.
          const prevFirst = prevSys.staffLayouts[0];
          const nextFirst = nextSys.staffLayouts[0];

          if (prevFirst && nextFirst) {
            if (prevFirst.measureLayouts.length !== nextFirst.measureLayouts.length) return false;
            for (let m = 0; m < nextFirst.measureLayouts.length; m++) {
              if (
                prevFirst.measureLayouts[m].x !== nextFirst.measureLayouts[m].x ||
                prevFirst.measureLayouts[m].width !== nextFirst.measureLayouts[m].width
              ) {
                return false;
              }
            }
          }

          // Identify parts overlapping this tile's vertical band (matching ScoreRenderer culling).
          const overlappingParts = new Set<number>();

          for (let s = 0; s < nextSys.staffLayouts.length; s++) {
            const sl = nextSys.staffLayouts[s];
            const prevSl = prevSys.staffLayouts[s];

            if (
              (sl.y + sl.height >= clipTop && sl.y <= clipBottom) ||
              (prevSl.y + prevSl.height >= clipTop && prevSl.y <= clipBottom)
            ) {
              overlappingParts.add(sl.partIndex);
            }
          }
          for (let s = 0; s < nextSys.staffLayouts.length; s++) {
            const nextSl = nextSys.staffLayouts[s];
            const prevSl = prevSys.staffLayouts[s];
            if (!overlappingParts.has(nextSl.partIndex) && !(tileY === 0 && s === 0)) continue;
            if (
              prevSl.partIndex !== nextSl.partIndex ||
              prevSl.y !== nextSl.y ||
              prevSl.x !== nextSl.x ||
              prevSl.height !== nextSl.height ||
              prevSl.staffLineSpacing !== nextSl.staffLineSpacing ||
              prevSl.preMeasureLayout.width !== nextSl.preMeasureLayout.width ||
              prevSl.measureLayouts.length !== nextSl.measureLayouts.length
            ) {
              return false;
            }
            for (let m = 0; m < nextSl.measureLayouts.length; m++) {
              const prevMl = prevSl.measureLayouts[m];
              const nextMl = nextSl.measureLayouts[m];

              if (
                prevMl.measure !== nextMl.measure ||
                prevMl.x !== nextMl.x ||
                prevMl.width !== nextMl.width ||
                prevMl.metadata !== nextMl.metadata
              ) {
                return false;
              }
            }
          }
        }
        return true;
      })();

      const isCanvasUpToDate =
        prevPaint &&
        prevPaint.staffGroupsKey === staffGroupsKey &&
        canvas.width === targetWidth &&
        canvas.height === targetHeight &&
        prevPaint.dpr === dpr &&
        prevPaint.tileX === tileX &&
        prevPaint.tileY === tileY &&
        prevPaint.width === targetWidth &&
        prevPaint.height === targetHeight &&
        prevPaint.theme === activeTheme &&
        prevPaint.isEditMode === isEditMode &&
        prevPaint.hideEmptyMeasureRests === hideEmptyMeasureRests &&
        prevPaint.selectedMarking === activeMarking &&
        prevPaint.musicFontReady === musicFontReady &&
        prevPaint.isCoverPage === isCoverPage &&
        prevPaint.rendersScoreMeta === rendersScoreMeta &&
        (!rendersScoreMeta || prevPaint.scoreMetaKey === scoreMetaKey) &&
        prevPaint.movementHeaderKey === movementHeaderKey &&
        prevPaint.drumKey === page.drumKey &&
        prevPaint.annotations === annotations &&
        systemsMatchTile;

      if (isCanvasUpToDate) {
        return;
      }

      didRepaintAny = true;
      paintedTiles++;
      repaintedPages.add(pageIndex);

      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }

      // Create renderer at native resolution
      const renderer = new ScoreRenderer(ctx, {
        ...layoutConfig,
        stripMode: viewMode === ViewMode.Strip,
        pageless: viewMode === ViewMode.Strip || viewMode === ViewMode.Scroll,
        theme: activeTheme,
        showLayoutBreaks: isEditMode,
        hideEmptyMeasureRests,
        showMeasureNumbers: layoutConfig.showMeasureNumbers,
        annotations: annotations || [],
        coverPageArrangedBy: t.coverPageArrangedBy,
        coverPageWordsBy: t.coverPageWordsBy,
      });

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.translate(-tileX, -tileY);
      // Only while editing: a viewer has nothing to select, and a mark selected before
      // leaving edit mode should not stay green.
      renderer.setSelectedMarking(activeMarking);
      renderer.render(viewScore, layout, pageIndex, {
        left: tileX,
        top: tileY,
        right: tileX + tileW,
        bottom: tileY + tileH,
      });
      tileMarkingBoxesRef.current.set(cacheKey, [...renderer.markingBoxes]);
      ctx.restore();

      pagePaintCacheRef.current.set(cacheKey, {
        systemLayouts: page.systemLayouts,
        dpr,
        tileX,
        tileY,
        width: targetWidth,
        height: targetHeight,
        selectedMarking: activeMarking,
        theme: activeTheme,
        isEditMode,
        hideEmptyMeasureRests,
        musicFontReady,
        isCoverPage,
        rendersScoreMeta,
        scoreMetaKey,
        movementHeaderKey,
        drumKey: page.drumKey,
        annotations,
        staffGroupsKey,
      });
    });

    // Whether any page's clickable mark boxes came out different from before.
    let markingBoxesChanged = false;

    const boxesKey = (boxes: readonly MarkingBox[] | undefined) => {
      if (!boxes || boxes.length === 0) return '';
      return boxes
        .map(
          (b) =>
            `${b.kind}:${b.partIndex}:${b.staffIndex}:${b.measureIndex}:${b.voiceIndex}:${b.noteIndex}:${b.detail ?? ''}:${Math.round(b.left)}:${Math.round(b.top)}:${Math.round(b.right)}:${Math.round(b.bottom)}`,
        )
        .join('|');
    };

    if (repaintedPages.size > 0) {
      repaintedPages.forEach((pIdx) => {
        const before = boxesKey(markingBoxesRef.current.get(pIdx));
        const tiles = tilesByPage[pIdx] ?? [];

        if (tiles.length <= 1) {
          markingBoxesRef.current.set(pIdx, tileMarkingBoxesRef.current.get(`${pIdx}:0`) ?? []);
        } else {
          const seen = new Set<string>();
          const merged: MarkingBox[] = [];

          for (const tile of tiles) {
            const boxes = tileMarkingBoxesRef.current.get(`${pIdx}:${tile.index}`) ?? [];

            for (const box of boxes) {
              const key = `${box.kind}:${box.partIndex}:${box.staffIndex}:${box.measureIndex}:${box.voiceIndex}:${box.noteIndex}:${box.detail ?? ''}:${Math.round(box.left)}:${Math.round(box.top)}`;

              if (!seen.has(key)) {
                seen.add(key);
                merged.push(box);
              }
            }
          }
          markingBoxesRef.current.set(pIdx, merged);
        }
        if (boxesKey(markingBoxesRef.current.get(pIdx)) !== before) markingBoxesChanged = true;
      });
    }

    if (didRepaintAny) perfEnd('paint', paintStart, { tiles: paintedTiles });
    if (!isRendered) {
      setIsRendered(true);
    }
    // Only when the boxes really moved: a repaint at a new resolution (a zoom) leaves them where
    // they were, and bumping anyway cost a whole render of the editor after every repaint.
    if (didRepaintAny && markingBoxesChanged) {
      setMarkingBoxesVersion((v) => v + 1);
    }
    if (
      skippedOffscreen &&
      !includeOffscreen &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      deferredPaintRafRef.current = window.requestAnimationFrame(() => {
        deferredPaintRafRef.current = null;
        paintPagesRef.current(true);
      });
    }
  };
  // Strips that scroll near the view are sharpened once the scrolling stops.
  useEffect(() => {
    if (!scrollContainerEl) return;
    let timer: number | undefined;

    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => paintPagesRef.current(), SCROLL_SHARPEN_DELAY_MS);
    };
    scrollContainerEl.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      scrollContainerEl.removeEventListener('scroll', onScroll);
      if (
        deferredPaintRafRef.current !== null &&
        typeof window.cancelAnimationFrame === 'function'
      ) {
        window.cancelAnimationFrame(deferredPaintRafRef.current);
        deferredPaintRafRef.current = null;
      }
    };
  }, [scrollContainerEl]);

  useLayoutEffect(
    () => paintPagesRef.current(),
    [
      selectedMarking,
      layout,
      tilesByPage,
      score,
      layoutConfig,
      currentPage,
      viewMode,
      isLearningMode,
      annotations,
      isEditMode,
      isEngraveMode,
      isAnyPlaybackActive,
      penSeen,
      penInputMode,
      fingerDraws,
      viewScore,
      visiblePages,
      theme,
      isRendered,
      // Repaint with the engraved glyphs once the music font has arrived.
      musicFontReady,
      pageTurner.halfPageSplitActive,
    ],
  );

  const pageSpatialIndexes = useMemo(() => {
    const map = new Map<number, Quadtree<NoteLayoutPoint>>();
    if (!layout) return map;

    layout.pages.forEach((page, pIdx) => {
      const qt = new Quadtree<NoteLayoutPoint>(0, { x: 0, y: 0, w: page.width, h: page.height });
      page.systemLayouts.forEach((system: StaffSystemLayout) => {
        system.staffLayouts.forEach((staff: StaffLayout) => {
          staff.measureLayouts.forEach((measure: MeasureLayout) => {
            getAllMeasureNoteLayouts(measure).forEach((nl: NoteLayout) => {
              qt.insert({
                x: nl.x,
                y: nl.y,
                partIndex: staff.partIndex,
                staffIndex: nl.staffIndex ?? staff.staffIndex,
                measureIndex: measure.measureIndex,
                noteIndex: nl.noteIndex,
                voiceIndex: nl.voiceIndex,
              });
            });
          });
        });
      });
      map.set(pIdx, qt);
    });

    return map;
  }, [layout]);

  const noteSpatialIndex = useMemo(() => {
    return pageSpatialIndexes.get(currentPage) || null;
  }, [pageSpatialIndexes, currentPage]);

  // Interactive overlay (cursor and hover buttons)

  const {
    findNoteAt,
    findNotesInRect,
    findRoadmapDirectionAt,
    findStaffHit,
    findChordAt,
    findClefAt,
    findKeySignatureAt,
    findTimeSignatureAt,
    findInstrumentNameAt,
    findMeasureHeaderAt,
    findInsertionPointAt,
  } = useScoreSearch({
    score,
    layout,
    currentPage,
    layoutConfig,
    noteSpatialIndex,
    getPageSpatialIndex: (pIdx: number) => pageSpatialIndexes.get(pIdx) || null,
  });

  // Dialogs save after the user has had time to do other things, so their callbacks build
  // on the score as it is when they save, not as it was when they opened.
  const latestScoreRef = useRef(score);
  useLayoutEffect(() => {
    latestScoreRef.current = score;
  }, [score]);

  /**
   * Staff text belongs to the note it is written over, so it sits on that beat and a bar
   * can carry more than one. It used to be stored on the bar, which put every text at the
   * barline and let a second one silently replace the first. Opening the dialog on a note
   * that already has text edits it, and saving it empty removes it.
   */
  const openStaffTextDialog = (target: NoteSelection) => {
    if (!onUpdateScore) return;

    const barText =
      target.noteIndex === 0
        ? score.parts[target.partIndex]?.staves[target.staffIndex]?.measures[target.measureIndex]
            ?.staffText
        : undefined;

    setTextDialogState({
      open: true,
      title: t.staffTextTitle,
      label: t.staffTextLabel,
      defaultValue: getNoteFromScore(score, target)?.staffText ?? barText ?? '',
      onSave: (text) => {
        const value = text.trim() || undefined;
        let next = updateNoteInScore(latestScoreRef.current, target, (n) => n.withStaffText(value));

        // A bar-level text from an older score is the one being edited here, so it moves
        // onto the note rather than being drawn twice.
        const measure =
          next.parts[target.partIndex]?.staves[target.staffIndex]?.measures[target.measureIndex];

        if (barText && measure?.staffText) {
          next = next.replaceMeasure(
            target.partIndex,
            target.staffIndex,
            target.measureIndex,
            measure.withStaffText(undefined),
          );
        }
        onUpdateScore(next);
      },
    });
  };

  const currentVisibleMeasure = useMemo(() => {
    if (selection.length > 0) return selection[0].measureIndex;
    if (layout && layout.pages[currentPage]?.systemLayouts[0]) {
      return layout.pages[currentPage].systemLayouts[0].measureStartIndex;
    }
    return 0;
  }, [selection, layout, currentPage]);

  const movements = useMemo(() => {
    return score.getMovements();
  }, [score]);

  const activeMovementIndex = useMemo(() => {
    if (layout?.pages[currentPage]?.isHiddenMovementPage) {
      return layout.pages[currentPage].hiddenMovement?.index ?? 0;
    }

    const m = score.getMovementAt(currentVisibleMeasure);
    return m ? m.index : 0;
  }, [score, currentVisibleMeasure, layout, currentPage]);

  /**
   * Brings a bar into view in whichever view mode is showing. `hiddenMovementIndex` finds the
   * placeholder page of a collapsed movement, which has no systems of its own.
   */
  const scrollToMeasure = useCallback(
    (measureIndex: number, hiddenMovementIndex?: number) => {
      if (!layout) return;

      let pageIndex = measureToPageMap.get(measureIndex);

      if (pageIndex === undefined) {
        pageIndex = layout.pages.findIndex(
          (page) =>
            (hiddenMovementIndex !== undefined &&
              page.isHiddenMovementPage &&
              page.hiddenMovement?.index === hiddenMovementIndex) ||
            page.systemLayouts.some(
              (sys) =>
                measureIndex >= sys.measureStartIndex &&
                measureIndex < sys.measureStartIndex + sys.measuresInSystem,
            ),
        );
      }

      const targetPage = pageIndex !== -1 ? pageIndex : 0;
      setCurrentPage(targetPage);

      // Pre-load visible pages in virtualized flow mode so that canvas mounts immediately
      if (isContinuousView && targetPage !== -1) {
        setVisiblePages((prev) => {
          const next = new Set(prev);
          next.add(targetPage);
          if (targetPage > 0) next.add(targetPage - 1);
          if (targetPage < layout.pages.length - 1) next.add(targetPage + 1);
          return keepIfSameSet(prev, next);
        });
      }

      const container = scrollContainerRef.current;

      if (container) {
        if (viewMode === ViewMode.Strip) {
          const primaryStaff = layout.pages[0]?.systemLayouts[0]?.staffLayouts[0];
          const ml = primaryStaff?.measureLayouts.find((m) => m.measureIndex === measureIndex);

          if (ml) {
            const containerRect = container.getBoundingClientRect();
            const noteX = ml.x * zoomLevel;
            container.scrollTo({
              left: Math.max(0, noteX - (containerRect.width > 0 ? containerRect.width * 0.2 : 80)),
              behavior: 'smooth',
            });
          }
        } else if (isContinuousView) {
          const systemTop = measureToSystemYMap.get(`${measureIndex}`);

          if (systemTop !== undefined) {
            const targetScroll = systemTop <= 250 * zoomLevel ? 0 : Math.max(0, systemTop - 60);
            container.scrollTo({
              top: targetScroll,
              behavior: 'smooth',
            });
          } else {
            const pageEl =
              pageContainerRefs.current.get(targetPage) ||
              container.querySelector(`[data-virtual-page-index="${targetPage}"]`);

            if (pageEl instanceof HTMLElement) {
              const containerRect = container.getBoundingClientRect();
              const elRect = pageEl.getBoundingClientRect();
              const offsetTop = elRect.top - containerRect.top + container.scrollTop;
              container.scrollTo({
                top: Math.max(0, offsetTop - 20),
                behavior: 'smooth',
              });
            }
          }
        } else {
          // Paginated or Performance mode
          const nextTarget =
            viewMode === ViewMode.Performance ? targetPage - (targetPage % 2) : targetPage;
          setCurrentPage(nextTarget);
          container.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    },
    [layout, measureToPageMap, measureToSystemYMap, viewMode, isContinuousView, zoomLevel],
  );

  const handleJumpToMovement = useCallback(
    (mvt: MovementInfo) => {
      scrollToMeasure(mvt.startMeasureIndex, mvt.index);
      // Update selection to the start of the movement
      setSelection([
        {
          partIndex: 0,
          staffIndex: 0,
          measureIndex: mvt.startMeasureIndex,
          noteIndex: 0,
          voiceIndex: 0,
        },
      ]);
    },
    [scrollToMeasure],
  );

  const currentKeySignature = useMemo(() => {
    const activeMeasure = selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;
    return score.getKeySignatureAt(activeMeasure);
  }, [score, selection, currentVisibleMeasure]);

  const currentTimeSignature = useMemo(() => {
    const activeMeasure = selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;

    if (selection.length > 0) {
      const sel = selection[0];
      const staff = score.parts[sel.partIndex]?.staves[sel.staffIndex];
      return score.getTimeSignatureAt(activeMeasure, staff);
    }
    return score.getTimeSignatureAt(activeMeasure);
  }, [score, selection, currentVisibleMeasure]);

  const currentHasMovement = useMemo(() => {
    const target = selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;
    return !!(
      score.measureMetadata[target]?.movementNumber ||
      score.measureMetadata[target]?.movementTitle ||
      score.measureMetadata[target + 1]?.movementNumber ||
      score.measureMetadata[target + 1]?.movementTitle
    );
  }, [score.measureMetadata, selection, currentVisibleMeasure]);

  const handleOpenMovementDialog = useCallback(
    (measureIndex?: number) => {
      if (measureIndex !== undefined) {
        setIsAddingNewMovement(false);
        setMovementDialogTargetMeasure(measureIndex);
        setIsMovementDialogOpen(true);
        return;
      }

      const selectedMeasure =
        selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;

      const isCurrentMeasureMovementStart = Boolean(
        score.measureMetadata[selectedMeasure]?.movementNumber ||
        score.measureMetadata[selectedMeasure]?.movementTitle,
      );

      const hasMovementAfter = Boolean(
        score.measureMetadata[selectedMeasure + 1]?.movementNumber ||
        score.measureMetadata[selectedMeasure + 1]?.movementTitle,
      );

      if (isCurrentMeasureMovementStart) {
        setIsAddingNewMovement(false);
        setMovementDialogTargetMeasure(selectedMeasure);
        setIsMovementDialogOpen(true);
      } else if (hasMovementAfter) {
        setIsAddingNewMovement(false);
        setMovementDialogTargetMeasure(selectedMeasure + 1);
        setIsMovementDialogOpen(true);
      } else {
        const isLastMeasure = selectedMeasure >= score.getMeasureCount() - 1;
        setIsAddingNewMovement(isLastMeasure);
        setMovementDialogTargetMeasure(selectedMeasure + 1);
        setIsMovementDialogOpen(true);
      }
    },
    [selection, currentVisibleMeasure, score],
  );

  const handleOpenAddMovement = useCallback(() => {
    setIsAddingNewMovement(true);
    setMovementDialogTargetMeasure(score.getMeasureCount());
    setIsMovementDialogOpen(true);
  }, [score]);

  const defaultNextMovementNumber = useMemo(() => {
    if (isAddingNewMovement) {
      return toRomanNumeral(movements.length + 1);
    }

    let count = 0;

    if (movementDialogTargetMeasure > 0) {
      count = 1;
    }

    for (let m = 1; m < movementDialogTargetMeasure; m++) {
      if (score.measureMetadata[m]?.movementNumber || score.measureMetadata[m]?.movementTitle) {
        count++;
      }
    }
    return toRomanNumeral(count + 1);
  }, [isAddingNewMovement, movements.length, score.measureMetadata, movementDialogTargetMeasure]);

  const handleSaveMovement = useCallback(
    (data: { movementNumber: string; movementTitle?: string; startOnNewPage: boolean }) => {
      if (!onUpdateScore) return;
      let currentScore = latestScoreRef.current;

      // Ensure the first movement at measure 0 has an explicit movementNumber if adding a subsequent movement
      if (!currentScore.measureMetadata[0]?.movementNumber && movementDialogTargetMeasure > 0) {
        currentScore = currentScore.withMeasureMetadata(0, {
          movementNumber: 'I',
        });
      }

      if (isAddingNewMovement) {
        // Add a new empty measure at the end for this new movement
        currentScore = currentScore.addMeasureAtTheEnd();
        const newMeasureIndex = currentScore.getMeasureCount() - 1;

        // Set movement metadata on the new measure
        currentScore = currentScore.withMeasureMetadata(newMeasureIndex, {
          movementNumber: data.movementNumber,
          movementTitle: data.movementTitle,
        });

        // Add pageBreak / systemBreak on the previous measure so new movement starts on fresh page
        if (data.startOnNewPage && newMeasureIndex > 0) {
          currentScore = currentScore.withMeasureMetadata(newMeasureIndex - 1, {
            pageBreak: true,
            systemBreak: true,
          });
        }

        onUpdateScore(currentScore);
        setIsMovementDialogOpen(false);
        setIsAddingNewMovement(false);

        // Select the newly added measure
        setSelection([
          {
            partIndex: 0,
            staffIndex: 0,
            measureIndex: newMeasureIndex,
            noteIndex: 0,
            voiceIndex: 0,
          },
        ]);

        // Auto-scroll to the new movement after layout updates
        setTimeout(() => {
          const updatedMovements = currentScore.getMovements();
          const lastMvt = updatedMovements[updatedMovements.length - 1];

          if (lastMvt) {
            handleJumpToMovement(lastMvt);
          }
        }, 100);
        return;
      }

      const target = movementDialogTargetMeasure;
      currentScore = currentScore.withMeasureMetadata(target, {
        movementNumber: data.movementNumber,
        movementTitle: data.movementTitle,
      });

      if (data.startOnNewPage && target > 0) {
        currentScore = currentScore.withMeasureMetadata(target - 1, {
          pageBreak: true,
          systemBreak: true,
        });
      } else if (!data.startOnNewPage && target > 0) {
        currentScore = currentScore.withMeasureMetadata(target - 1, {
          pageBreak: false,
          systemBreak: true,
        });
      }

      onUpdateScore(currentScore);
      setIsMovementDialogOpen(false);
      setIsAddingNewMovement(false);

      // Select the target measure
      setSelection([
        {
          partIndex: 0,
          staffIndex: 0,
          measureIndex: target,
          noteIndex: 0,
          voiceIndex: 0,
        },
      ]);

      // Auto-scroll to the movement
      setTimeout(() => {
        const updatedMovements = currentScore.getMovements();
        const targetMvt = updatedMovements.find((m) => m.startMeasureIndex === target);

        if (targetMvt) {
          handleJumpToMovement(targetMvt);
        }
      }, 100);
    },
    [onUpdateScore, isAddingNewMovement, movementDialogTargetMeasure, handleJumpToMovement],
  );

  const handleRemoveMovement = useCallback(() => {
    if (!onUpdateScore) return;
    const target = movementDialogTargetMeasure;
    let currentScore = latestScoreRef.current;
    currentScore = currentScore.withMeasureMetadata(target, {
      movementNumber: undefined,
      movementTitle: undefined,
    });
    if (target > 0) {
      currentScore = currentScore.withMeasureMetadata(target - 1, {
        pageBreak: false,
        systemBreak: false,
      });
    }
    onUpdateScore(currentScore);
    setIsMovementDialogOpen(false);
    setIsAddingNewMovement(false);
  }, [onUpdateScore, movementDialogTargetMeasure]);

  const handleReorderMovements = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (!onUpdateScore) return;
      const currentScore = latestScoreRef.current;
      const newScore = currentScore.reorderMovements(fromIndex, toIndex);
      if (newScore === currentScore) return;

      onUpdateScore(newScore);

      // Auto-jump to the moved movement in its new position after layout updates
      setTimeout(() => {
        const updatedMovements = newScore.getMovements();
        const targetMvt = updatedMovements[toIndex];

        if (targetMvt) {
          handleJumpToMovement(targetMvt);
        }
      }, 100);
    },
    [onUpdateScore, handleJumpToMovement],
  );

  const handleToggleMovementVisibility = useCallback(
    (movementIndex: number) => {
      if (!onUpdateScore) return;
      const currentScore = latestScoreRef.current;
      const current = new Set(currentScore.layoutConfig?.hiddenMovementIndices ?? []);

      if (current.has(movementIndex)) {
        current.delete(movementIndex);
      } else {
        current.add(movementIndex);
      }

      const updatedScore = currentScore.withLayoutConfig({
        ...currentScore.layoutConfig,
        hiddenMovementIndices: Array.from(current),
      });

      onUpdateScore(updatedScore);
    },
    [onUpdateScore],
  );

  // Where every selectable mark on each page was drawn, filled in by the render pass.
  const markingBoxesRef = useRef(new Map<number, MarkingBox[]>());

  /** The mark drawn under a point, if any — see `rendering/Markings.ts`. */
  const findMarkingAt = useCallback(
    (x: number, y: number, pageIndex: number): MarkingBox | null => {
      // A chord chart's bars are selected whole; their chords are typed, not picked.
      if (layoutConfig.scoreType === 'chordChart') return null;
      const boxes = markingBoxesRef.current.get(pageIndex);
      if (!boxes) return null;
      return findMarkingBoxAt(boxes, x, y, layoutConfig.staffLineSpacing * 0.4, isEngraveMode);
    },
    [layoutConfig.scoreType, layoutConfig.staffLineSpacing, isEngraveMode],
  );

  /** Select the mark a click landed on — the whole of it — or clear the mark selection. */
  const selectMarking = useCallback(
    (box: MarkingBox | null) => {
      if (!box) {
        setSelectedMarking(null);
        return;
      }
      setSelectedMarking(resolveMarking(score, box));
      setSelectedRoadmap(null);
      setSelection([]);
      setIsFullMeasureSelection(false);
      setGhostNote(null);
    },
    [score, setSelection],
  );

  /**
   * The signs of a selected lettered pedal on a page: the `Ped.` it goes down at, and where it
   * comes up — its release sign, or, when it ends in a change, the next pedal's `Ped.`, which
   * is where this one is let up too.
   */
  const pedalEnds = useCallback((pageIndex: number, sel: MarkingSelection) => {
    const boxes = markingBoxesRef.current.get(pageIndex) ?? [];
    const sign = (role: 'press' | 'release', anchor?: MarkingAnchor) =>
      anchor
        ? boxes.find((b) => b.kind === 'pedal' && b.role === role && sameAnchor(b, anchor))
        : undefined;

    return {
      press: sign('press', sel.start),
      release: sign('release', sel.end) ?? sign('press', sel.end),
    };
  }, []);

  /**
   * Where the ends of the selected span — hairpin, slur, pedal, ottava, glissando, line — are
   * drawn on a page, for the handles that drag them onto other notes. Taken from the ink, so
   * the handles sit on the line.
   */
  const getSpanHandles = useCallback(
    (
      pageIndex: number,
    ): { start?: { x: number; y: number }; end?: { x: number; y: number } } | null => {
      const sel = selectedMarking;
      if (!sel || !sel.end || !canExtendMarking(sel)) return null;

      // A lettered pedal is grabbed by its signs, not by the ends of one drawn line.
      if (
        sel.kind === 'pedal' &&
        (getNoteFromScore(score, sel.start)?.pedal?.style ?? 'text') === 'text'
      ) {
        const { press, release } = pedalEnds(pageIndex, sel);
        const mid = (b: MarkingBox) => (b.top + b.bottom) / 2;
        const endsInChange = !!release && release.role === 'press';
        if (!press && !release) return null;
        return {
          ...(press ? { start: { x: press.left, y: mid(press) } } : {}),
          // Where it ends in a change, the handle sits just before the next pedal's `Ped.`.
          ...(release
            ? { end: { x: endsInChange ? release.left : release.right, y: mid(release) } }
            : {}),
        };
      }

      const pieces = boxesOfMarking(markingBoxesRef.current.get(pageIndex) ?? [], sel);
      if (pieces.length === 0) return null;

      const leftEnd = (b: MarkingBox) =>
        b.path?.length ? b.path[0] : { x: b.left, y: (b.top + b.bottom) / 2 };
      const rightEnd = (b: MarkingBox) =>
        b.path?.length ? b.path[b.path.length - 1] : { x: b.right, y: (b.top + b.bottom) / 2 };

      // The pieces leaving the first note start the span; the one arriving on the last note
      // ends it. A span on one system does both — unless its far end is on another system, in
      // which case it stops at the edge and has no end handle there. A lettered pedal is two
      // pieces on one system, `Ped.` and its release, so the ends are the outermost of them.
      const byLeft = (a: MarkingBox, b: MarkingBox) => a.left - b.left;
      const opening = pieces.filter((b) => !b.arriving).sort(byLeft);
      const arriving = pieces.filter((b) => b.arriving).sort(byLeft);
      const first = opening[0];
      const last = opening[opening.length - 1];
      const endsOnOpeningSystem =
        !!first &&
        arriving.length === 0 &&
        !!layout &&
        layout.pages[pageIndex]?.systemLayouts.some((system) =>
          system.staffLayouts.some(
            (st) =>
              st.partIndex === sel.start.partIndex &&
              st.staffIndex === sel.start.staffIndex &&
              st.measureLayouts.some((m) => m.measureIndex === sel.start.measureIndex) &&
              st.measureLayouts.some((m) => m.measureIndex === sel.end!.measureIndex),
          ),
        );

      return {
        ...(first ? { start: leftEnd(first) } : {}),
        ...(arriving.length > 0
          ? { end: rightEnd(arriving[arriving.length - 1]) }
          : endsOnOpeningSystem && last
            ? { end: rightEnd(last) }
            : {}),
      };
    },
    [selectedMarking, layout, score, pedalEnds],
  );

  /**
   * Open the editor a mark has — the staff text box, the chord dialog, the tempo dialog.
   * Returns false for a mark that has none, which is simply left selected.
   */
  const openMarkingEditor = useCallback(
    (sel: MarkingSelection): boolean => {
      const note: NoteSelection = sel.start;

      switch (sel.kind) {
        case 'staffText':
          openStaffTextDialog(note);
          return true;
        case 'chordSymbol':
          // The chord dialog edits the selected note's symbol.
          setSelection([note]);
          setShowChordDialog(true);
          return true;
        case 'tempo':
          setTempoDialogTarget(sel.detail === 'score' ? 'global' : sel.start.measureIndex);
          setIsTempoDialogOpen(true);
          return true;
        default:
          return false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [score, setSelection],
  );

  const editMarking = (box: MarkingBox): boolean => {
    selectMarking(box);
    return openMarkingEditor(resolveMarking(score, box));
  };

  /**
   * Where a dragged mark would land if let go with its anchor at `x`: the nearest note of its
   * own staff on the system the pointer is over (skipping rests when the mark needs a pitch),
   * or — for a mark that belongs to a bar — the bar under `x`. `rect` outlines it for the
   * drag preview.
   */
  const findMarkingDropTarget = useCallback(
    (
      sel: MarkingSelection,
      x: number,
      y: number,
      pageIndex: number,
    ): { anchor: MarkingAnchor; rect: { x: number; y: number; w: number; h: number } } | null => {
      const page = layout?.pages[pageIndex];
      if (!page) return null;

      const ls = layoutConfig.staffLineSpacing;
      const isBarMark = BAR_KINDS.has(sel.kind);
      const candidates = page.systemLayouts.flatMap((system) => {
        const staff =
          system.staffLayouts.find(
            (st) => st.partIndex === sel.start.partIndex && st.staffIndex === sel.start.staffIndex,
          ) ?? (isBarMark ? system.staffLayouts[0] : undefined);
        return staff ? [{ system, staff }] : [];
      });
      const gap = ({ system }: { system: StaffSystemLayout }) =>
        y < system.y ? system.y - y : Math.max(0, y - (system.y + system.height));
      const nearest = candidates.sort((a, b) => gap(a) - gap(b))[0];
      if (!nearest) return null;

      const { staff } = nearest;
      const staffTop = staff.y - staff.height / 2;

      if (isBarMark) {
        const bars = staff.measureLayouts;
        const bar =
          bars.find((m) => x >= m.x && x <= m.x + m.width) ??
          (bars.length > 0 && x < bars[0].x ? bars[0] : bars[bars.length - 1]);
        if (!bar) return null;
        return {
          anchor: { ...sel.start, measureIndex: bar.measureIndex },
          rect: { x: bar.x, y: staffTop - ls, w: bar.width, h: staff.height + ls * 2 },
        };
      }

      const needsPitch = markingNeedsPitch(sel.kind);
      let best: { bar: MeasureLayout; note: NoteLayout } | null = null;
      let bestDx = Infinity;

      for (const bar of staff.measureLayouts) {
        for (const note of getAllMeasureNoteLayouts(bar)) {
          // A note drawn here from the other staff of a grand staff is not this staff's.
          if ((note.staffIndex ?? staff.staffIndex) !== sel.start.staffIndex) continue;
          if (needsPitch && note.noteSet.isRest) continue;
          const dx = Math.abs(note.x - x);

          if (dx < bestDx) {
            bestDx = dx;
            best = { bar, note };
          }
        }
      }
      if (!best) return null;

      const ys = best.note.noteheadLayouts.map((nh) => nh.y);
      const top = ys.length > 0 ? Math.min(...ys) : best.note.stemTopY;
      const bottom = ys.length > 0 ? Math.max(...ys) : best.note.stemBottomY;

      return {
        anchor: {
          partIndex: sel.start.partIndex,
          staffIndex: sel.start.staffIndex,
          measureIndex: best.bar.measureIndex,
          voiceIndex: best.note.voiceIndex,
          noteIndex: best.note.noteIndex,
        },
        rect: { x: best.note.x - ls, y: top - ls, w: ls * 2, h: bottom - top + ls * 2 },
      };
    },
    [layout, layoutConfig.staffLineSpacing],
  );

  /**
   * Where one end of the selected mark is drawn on a page: the x of its note (or its bar's left
   * edge), and the middle line of the staff it is on. A drag moves that point by exactly as far
   * as the pointer moved, wherever on the mark it was picked up — and it is that point, not the
   * pointer, that decides which system the mark lands on. A pedal row sits nearly as close to
   * the next system as to its own, so going by the pointer let a little drift downward drop it
   * on the wrong one.
   */
  const markingAnchorPoint = useCallback(
    (anchor: MarkingAnchor, pageIndex: number): { x: number; y: number } | null => {
      const page = layout?.pages[pageIndex];
      const staff = page?.systemLayouts
        .flatMap((system) => system.staffLayouts)
        .find(
          (st) =>
            st.partIndex === anchor.partIndex &&
            st.staffIndex === anchor.staffIndex &&
            st.measureLayouts.some((m) => m.measureIndex === anchor.measureIndex),
        );
      const bar = staff?.measureLayouts.find((m) => m.measureIndex === anchor.measureIndex);
      if (!staff || !bar) return null;
      if (anchor.noteIndex < 0) return { x: bar.x, y: staff.y };

      const note = getAllMeasureNoteLayouts(bar).find(
        (n) => n.noteIndex === anchor.noteIndex && n.voiceIndex === (anchor.voiceIndex ?? 0),
      );
      return note ? { x: note.x, y: staff.y } : null;
    },
    [layout],
  );

  /** Where a drag of the selected mark, from `from` to `to`, would drop it. */
  const resolveMarkingDrop = useCallback(
    (drag: MarkingDrag, from: { x: number; y: number }, to: { x: number; y: number }) => {
      if (!selectedMarking) return null;

      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const grabbed =
        drag.handle === 'end' && selectedMarking.end ? selectedMarking.end : selectedMarking.start;
      const point = markingAnchorPoint(grabbed, drag.pageIndex);

      // An end handle goes where the pointer is; the whole mark moves by as much as the
      // pointer did. Either way the system is the grabbed end's, moved by the same amount. An
      // end drawn on another page than the drag has no point here, and goes by the pointer.
      const x = drag.handle === 'body' ? (point?.x ?? from.x) + dx : to.x;
      const y = point ? point.y + dy : to.y;
      return findMarkingDropTarget(selectedMarking, x, y, drag.pageIndex);
    },
    [selectedMarking, findMarkingDropTarget, markingAnchorPoint],
  );

  /**
   * What the overlay draws while a mark is dragged: an outline of the mark following the
   * pointer (or a line from the end that stays put), and the note or bar it would land on.
   */
  const markingDropPreview = useMemo(() => {
    if (!markingDrag || !dragStart || !dragCurrent || !selectedMarking) return null;
    // A tie or the score's own tempo stays where it is; there is nothing to preview.
    if (markingDrag.handle === 'body' && !canMoveMarking(selectedMarking)) return null;

    const target = resolveMarkingDrop(markingDrag, dragStart, dragCurrent);
    const handles = markingDrag.handle === 'body' ? null : getSpanHandles(markingDrag.pageIndex);

    return {
      pageIndex: markingDrag.pageIndex,
      target: target?.rect ?? null,
      offset:
        markingDrag.handle === 'body'
          ? { dx: dragCurrent.x - dragStart.x, dy: dragCurrent.y - dragStart.y }
          : null,
      fixedEnd:
        markingDrag.handle === 'start'
          ? (handles?.end ?? null)
          : markingDrag.handle === 'end'
            ? (handles?.start ?? null)
            : null,
    };
  }, [markingDrag, dragStart, dragCurrent, selectedMarking, resolveMarkingDrop, getSpanHandles]);

  /** Let go of a dragged mark: move it, stretch it, or — for a slur held in place — turn it over. */
  const dropMarking = (
    drag: MarkingDrag,
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => {
    const sel = selectedMarking;
    if (!sel || !onUpdateScore) return;

    const target = resolveMarkingDrop(drag, from, to);
    let edit: MarkingEdit | null = null;

    if (drag.handle === 'body') {
      if (target) edit = moveMarking(score, sel, target.anchor);

      // A slur dragged up or down without leaving its notes is turned over.
      const heldInPlace = !target || sameAnchor(target.anchor, sel.start);

      if (!edit && sel.kind === 'slur' && heldInPlace && Math.abs(to.y - from.y) > 20) {
        const direction = to.y < from.y ? 'up' : 'down';
        const number = typeof sel.detail === 'number' ? sel.detail : 1;
        onUpdateScore(
          updateNoteInScore(score, sel.start, (n) => {
            const slurs = n.slurs?.length ? n.slurs : n.slur ? [n.slur] : [];
            return n.withSlurs(
              slurs.map((s) =>
                (s.number ?? 1) === number && s.placement === 'start' ? { ...s, direction } : s,
              ),
            );
          }),
        );
        return;
      }
    } else if (target) {
      // A pedal still held at the end of the score has no release yet; dragging its end
      // gives it one.
      edit = retargetSpan(
        score,
        sel,
        drag.handle === 'start' ? target.anchor : sel.start,
        drag.handle === 'end' ? target.anchor : sel.end,
      );
    }

    if (edit) {
      onUpdateScore(edit.score);
      setSelectedMarking(edit.selection);
      return;
    }

    // Let go somewhere it cannot go: say so, rather than leave it looking like the drag failed.
    const landedElsewhere =
      !!target &&
      !(drag.handle === 'body'
        ? sameAnchor(target.anchor, sel.start)
        : sameAnchor(target.anchor, drag.handle === 'end' && sel.end ? sel.end : sel.start));

    if (landedElsewhere) {
      setHarmonizeFeedback({ message: t.markingDropRefused, severity: 'info' });
    }
  };

  /**
   * The dashed line that shows a selected lettered pedal is a span.
   *
   * `Ped.` and its release are two separate signs with nothing drawn between them, so once
   * selected nothing says the pair can be stretched from either end. The line joins them — and
   * runs on to the edge of the system when the pedal is still held there, or in from the edge
   * to a release whose `Ped.` is on an earlier system. The handles sit at its two ends.
   */
  const pedalGuides = useCallback(
    (pageIndex: number, sel: MarkingSelection): SpanGuide[] => {
      if (sel.kind !== 'pedal') return NO_SPAN_GUIDES;
      // The bracket style is already a line from end to end.
      const style = getNoteFromScore(score, sel.start)?.pedal?.style ?? 'text';
      if (style !== 'text') return NO_SPAN_GUIDES;

      const page = layout?.pages[pageIndex];
      if (!page) return NO_SPAN_GUIDES;

      const { press, release } = pedalEnds(pageIndex, sel);
      const mid = (b: MarkingBox) => (b.top + b.bottom) / 2;

      /** The left and right edges of the system a sign hangs under. */
      const edgesOf = (b: MarkingBox) => {
        const system = [...page.systemLayouts].reverse().find((sys) => sys.y <= mid(b));
        const staff = system?.staffLayouts[0];
        return {
          system,
          left: staff ? staff.x - staff.preMeasureLayout.width : b.left,
          right: staff ? staff.x + staff.width : b.right,
        };
      };

      if (press && release && edgesOf(press).system === edgesOf(release).system) {
        return release.left > press.right
          ? [{ x1: press.right, x2: release.left, y: mid(press) }]
          : NO_SPAN_GUIDES;
      }

      // Held over a system break: on to the edge of one system, in from the edge of the next.
      const guides: SpanGuide[] = [];
      if (press) guides.push({ x1: press.right, x2: edgesOf(press).right, y: mid(press) });
      if (release) guides.push({ x1: edgesOf(release).left, x2: release.left, y: mid(release) });
      return guides;
    },
    [score, layout, pedalEnds],
  );

  /**
   * What each page's overlay needs to show the hovered and selected marks.
   *
   * Built once per change rather than per render: the overlay restarts its drawing loop when
   * these change identity, and the canvas re-renders far more often than a mark is picked.
   */
  const markingOverlayByPage = useMemo(() => {
    const byPage = new Map<
      number,
      {
        hoveredMarkingBoxes: MarkingBox[];
        selectedMarkingBoxes: MarkingBox[];
        spanHandles: ReturnType<typeof getSpanHandles>;
        spanGuides: SpanGuide[];
      }
    >();

    for (const [pageIndex, boxes] of markingBoxesRef.current) {
      byPage.set(pageIndex, {
        hoveredMarkingBoxes:
          hoveredMarking && boxes.includes(hoveredMarking)
            ? boxesOfMarking(boxes, {
                kind: hoveredMarking.kind,
                detail: hoveredMarking.detail,
                start: hoveredMarking,
              })
            : NO_MARKING_BOXES,
        selectedMarkingBoxes: selectedMarking
          ? boxesOfMarking(boxes, selectedMarking)
          : NO_MARKING_BOXES,
        spanHandles: getSpanHandles(pageIndex),
        spanGuides: selectedMarking ? pedalGuides(pageIndex, selectedMarking) : NO_SPAN_GUIDES,
      });
    }

    return byPage;
    // `markingBoxesVersion` stands in for the boxes, which live in a ref the paint fills.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoveredMarking, selectedMarking, getSpanHandles, pedalGuides, markingBoxesVersion]);

  const markingOverlayProps = (pageIndex: number) => ({
    ...(markingOverlayByPage.get(pageIndex) ?? NO_MARKING_OVERLAY),
    markingDropPreview: markingDropPreview?.pageIndex === pageIndex ? markingDropPreview : null,
  });

  const getSelectedMarkingBoxes = useCallback(
    (pageIndex: number): MarkingBox[] =>
      markingOverlayByPage.get(pageIndex)?.selectedMarkingBoxes ?? NO_MARKING_BOXES,
    [markingOverlayByPage],
  );

  const handleCommitEngraveDrag = useCallback(
    (drag: EngraveDrag, to: { x: number; y: number }) => {
      if (!onUpdateScore) return;
      const ls = layoutConfig.staffLineSpacing || 10;

      if (drag.kind === 'bezier') {
        const dxSp = Number(((to.x - drag.startX) / ls).toFixed(3));
        const dySp = Number(((to.y - drag.startY) / ls).toFixed(3));
        if (Math.abs(dxSp) < 1e-3 && Math.abs(dySp) < 1e-3) return;
        const noteSet = getNoteFromScore(score, drag.box);
        if (!noteSet) return;

        if (drag.box.kind === 'slur') {
          const slurNum = typeof drag.box.detail === 'number' ? drag.box.detail : 1;
          const activeSlur =
            noteSet.slurs?.find((s) => (s.number ?? 1) === slurNum && s.placement === 'start') ??
            noteSet.slur;
          const prev = activeSlur?.bezierOffsets ?? {};
          const nextOffsets = {
            ...prev,
            ...(drag.point === 'start'
              ? {
                  startDx: Number(((prev.startDx ?? 0) + dxSp).toFixed(3)),
                  startDy: Number(((prev.startDy ?? 0) + dySp).toFixed(3)),
                }
              : drag.point === 'cp1'
                ? {
                    cp1Dx: Number(((prev.cp1Dx ?? 0) + dxSp).toFixed(3)),
                    cp1Dy: Number(((prev.cp1Dy ?? 0) + dySp).toFixed(3)),
                  }
                : drag.point === 'cp2'
                  ? {
                      cp2Dx: Number(((prev.cp2Dx ?? 0) + dxSp).toFixed(3)),
                      cp2Dy: Number(((prev.cp2Dy ?? 0) + dySp).toFixed(3)),
                    }
                  : {
                      endDx: Number(((prev.endDx ?? 0) + dxSp).toFixed(3)),
                      endDy: Number(((prev.endDy ?? 0) + dySp).toFixed(3)),
                    }),
          };
          onUpdateScore(
            updateNoteInScore(score, drag.box, (ns) =>
              ns.withSlurBezierOffsets(slurNum, nextOffsets),
            ),
          );
        } else if (drag.box.kind === 'tie') {
          const tiePitchIdx = typeof drag.box.detail === 'number' ? drag.box.detail : 0;
          const targetNote = noteSet.notes[tiePitchIdx] ?? noteSet.notes[0];
          const activeTie = targetNote?.tieSpans?.find((t) => t.placement === 'start');
          const prev = activeTie?.bezierOffsets ?? {};
          const nextOffsets = {
            ...prev,
            ...(drag.point === 'start'
              ? {
                  startDx: Number(((prev.startDx ?? 0) + dxSp).toFixed(3)),
                  startDy: Number(((prev.startDy ?? 0) + dySp).toFixed(3)),
                }
              : drag.point === 'cp1'
                ? {
                    cp1Dx: Number(((prev.cp1Dx ?? 0) + dxSp).toFixed(3)),
                    cp1Dy: Number(((prev.cp1Dy ?? 0) + dySp).toFixed(3)),
                  }
                : drag.point === 'cp2'
                  ? {
                      cp2Dx: Number(((prev.cp2Dx ?? 0) + dxSp).toFixed(3)),
                      cp2Dy: Number(((prev.cp2Dy ?? 0) + dySp).toFixed(3)),
                    }
                  : {
                      endDx: Number(((prev.endDx ?? 0) + dxSp).toFixed(3)),
                      endDy: Number(((prev.endDy ?? 0) + dySp).toFixed(3)),
                    }),
          };
          onUpdateScore(
            updateNoteInScore(score, { ...drag.box, pitchIndex: tiePitchIdx }, (ns) =>
              ns.withTieBezierOffsets(nextOffsets, tiePitchIdx),
            ),
          );
        }
        return;
      }

      if (drag.kind === 'marking-offset') {
        const dxSp = (to.x - drag.startX) / ls;
        const dySp = (to.y - drag.startY) / ls;
        if (Math.abs(dxSp) < 1e-3 && Math.abs(dySp) < 1e-3) return;
        const prev = drag.box.offsetStaffSpaces ?? { dx: 0, dy: 0 };
        const nextOffset = {
          dx: Number((prev.dx + dxSp).toFixed(3)),
          dy: Number((prev.dy + dySp).toFixed(3)),
        };

        if (BAR_KINDS.has(drag.box.kind) || drag.box.noteIndex < 0) {
          onUpdateScore(
            score.withMeasureMarkingOffset(drag.box.measureIndex, drag.box.kind, nextOffset),
          );
        } else {
          const key =
            drag.box.detail !== undefined ? `${drag.box.kind}:${drag.box.detail}` : drag.box.kind;
          onUpdateScore(
            updateNoteInScore(score, drag.box, (ns) => ns.withMarkingOffset(key, nextOffset)),
          );
        }
        return;
      }

      if (drag.kind === 'beam') {
        const dySp = Number(((to.y - drag.startY) / ls).toFixed(3));
        if (Math.abs(dySp) < 1e-3) return;
        const noteSet = getNoteFromScore(score, drag.box);
        const existing = noteSet?.beamOverride ?? {};
        const nextOverride =
          drag.side === 'left'
            ? {
                ...existing,
                leftDy: Number(((existing.leftDy ?? 0) + dySp).toFixed(3)),
                flat: false,
              }
            : drag.side === 'right'
              ? {
                  ...existing,
                  rightDy: Number(((existing.rightDy ?? 0) + dySp).toFixed(3)),
                  flat: false,
                }
              : {
                  ...existing,
                  leftDy: Number(((existing.leftDy ?? 0) + dySp).toFixed(3)),
                  rightDy: Number(((existing.rightDy ?? 0) + dySp).toFixed(3)),
                  flat: false,
                };
        onUpdateScore(
          updateNoteInScore(score, drag.box, (ns) => ns.withBeamOverride(nextOverride)),
        );
        return;
      }

      if (drag.kind === 'stem') {
        const rawDySp = (to.y - drag.startY) / ls;
        if (Math.abs(rawDySp) < 1e-3) return;
        const page = layout?.pages[drag.pageIndex];
        const staffLayout = page?.systemLayouts
          .flatMap((s) => s.staffLayouts)
          .find(
            (st) =>
              st.partIndex === drag.box.partIndex &&
              st.staffIndex === drag.box.staffIndex &&
              st.measureLayouts.some((m) => m.measureIndex === drag.box.measureIndex),
          );
        const measureLayout = staffLayout?.measureLayouts.find(
          (m) => m.measureIndex === drag.box.measureIndex,
        );
        const noteLayout = measureLayout
          ? getAllMeasureNoteLayouts(measureLayout).find(
              (nl) =>
                nl.noteIndex === drag.box.noteIndex &&
                (nl.voiceIndex || 0) === (drag.box.voiceIndex || 0),
            )
          : undefined;
        const stemUp = noteLayout ? noteLayout.stemDirection === 'up' : true;
        const signedDelta = stemUp ? -rawDySp : rawDySp;
        const noteSet = getNoteFromScore(score, drag.box);
        const existingDelta = noteSet?.stemLengthDelta ?? 0;
        const nextDelta = Number((existingDelta + signedDelta).toFixed(3));
        onUpdateScore(
          updateNoteInScore(score, drag.box, (ns) => ns.withStemLengthDelta(nextDelta)),
        );
        return;
      }

      if (drag.kind === 'column-spacing') {
        const dxSp = (to.x - drag.startX) / ls;
        if (Math.abs(dxSp) < 1e-3) return;
        const nextVal = Number((drag.initialOverride + dxSp).toFixed(3));
        let nextScore = score;
        score.parts.forEach((part, pIdx) => {
          part.staves.forEach((staff, sIdx) => {
            const m = staff.measures[drag.measureIndex];
            if (!m) return;
            nextScore = nextScore.replaceMeasure(
              pIdx,
              sIdx,
              drag.measureIndex,
              m.withColumnSpacingOverride(drag.onsetKey, nextVal),
            );
          });
        });
        onUpdateScore(nextScore);
        return;
      }

      if (drag.kind === 'staff-distance') {
        const dyPx = to.y - drag.startY;
        if (Math.abs(dyPx) < 1) return;
        const dyTenths = (dyPx / ls) * 10;
        const nextDist = Math.max(10, Math.round(drag.initialDistance + dyTenths));

        if (drag.target === 'system') {
          onUpdateScore(
            score.withMeasureMetadata(drag.measureIndex, { topSystemDistance: nextDist }),
          );
        } else {
          const m =
            score.parts[drag.partIndex]?.staves[drag.staffIndex]?.measures[drag.measureIndex];

          if (m) {
            onUpdateScore(
              score.replaceMeasure(
                drag.partIndex,
                drag.staffIndex,
                drag.measureIndex,
                m.withStaffDistance(nextDist),
              ),
            );
          }
        }
      }
    },
    [onUpdateScore, layoutConfig.staffLineSpacing, score, layout],
  );

  /**
   * What pressing on a piece of a mark takes hold of.
   *
   * A lettered pedal is two signs with nothing between them, so the signs themselves are its
   * grips: `Ped.` moves where the pedal goes down, the release where it comes up, and the
   * dashed line drawn between them while selected moves the whole of it. Everything else is
   * picked up whole — except a tie or a laissez-vibrer, which belong to their pitch and
   * cannot be dragged at all (null).
   */
  const markingGrip = useCallback(
    (box: MarkingBox, _pageIndex: number): MarkingDrag['handle'] | null => {
      const sel = resolveMarking(score, box);

      // A lettered pedal's `Ped.` begins the pedal it belongs to and its release ends it.
      if (box.kind === 'pedal' && box.role) return box.role === 'press' ? 'start' : 'end';

      return canMoveMarking(sel) ? 'body' : null;
    },
    [score],
  );

  /** Whether a point is on the dashed line of the selected lettered pedal. */
  const isOnSpanGuide = useCallback(
    (x: number, y: number, pageIndex: number): boolean => {
      if (!selectedMarking) return false;
      const reach = layoutConfig.staffLineSpacing * 0.8;
      return pedalGuides(pageIndex, selectedMarking).some(
        (g) => x >= g.x1 && x <= g.x2 && Math.abs(y - g.y) <= reach,
      );
    },
    [selectedMarking, pedalGuides, layoutConfig.staffLineSpacing],
  );

  // useCanvasInteraction hook
  const { handleMouseDown, handleMouseMove, handleMouseUp, handleDoubleClick, findMeasureAt } =
    useCanvasInteraction({
      score,
      onUpdateScore,
      layout,
      currentPage,
      layoutConfig,
      selection,
      setSelection,
      toolState,
      activeVoice,
      isPlaying: isAnyPlaybackActive,
      isPaused,
      audioPlayer,
      dragStart,
      setDragStart,
      dragCurrent,
      setDragCurrent,
      draggedNote,
      setDraggedNote,
      draggedNotePitch,
      setDraggedNotePitch,
      markingDrag,
      setMarkingDrag,
      onDropMarking: dropMarking,
      markingGrip,
      isOnSpanGuide,
      setCanvasCursor,
      selectedRoadmap,
      setSelectedRoadmap,
      setHoveredRoadmap,
      hoveredMeasure,
      setHoveredMeasure,
      selectedMarking,
      onSelectMarking: selectMarking,
      setHoveredMarking,
      findMarkingAt,
      getSpanHandles,
      onEditMarking: editMarking,
      onOpenMovementDialog: handleOpenMovementDialog,
      setIsScoreInfoDialogOpen,
      setIsTempoDialogOpen: (val: boolean, target?: 'global' | number) => {
        if (target !== undefined) setTempoDialogTarget(target);
        setIsTempoDialogOpen(val);
      },
      setShowChordDialog,
      onPlay: handlePlayInternal,
      findNoteAt: (x: number, y: number, pageIndex?: number) => {
        const touchRadius = Math.max(15, Math.round(24 / Math.max(0.5, zoomLevel)));
        return findNoteAt(
          x,
          y,
          pageIndex,
          activePointerTypeRef.current === 'touch' ? touchRadius : 15,
        );
      },
      findNotesInRect,
      findRoadmapDirectionAt,
      findStaffHit,
      findTimeSignatureAt,
      findInsertionPointAt,
      dropTarget,
      setDropTarget,
      isDraggingNote,
      setIsDraggingNote,
      findChordAt,
      findClefAt,
      findKeySignatureAt,
      findInstrumentNameAt,
      findMeasureHeaderAt,
      extendMeasureRangeOnHeaderTap: hasTouch || penSeen,
      onInstruments,
      setIsKeyDialogOpen,
      setIsTimeDialogOpen,
      setIsClefDialogOpen,
      isAnnotationMode,
      onAddAnnotation: (measureUuid: string) => {
        setSelectedAnnotationMeasure(measureUuid);
        const existing = annotations?.find((a: ScoreAnnotation) => a.measure_uuid === measureUuid);

        if (existing) {
          setAnnotationText(existing.comment);
          setSelectedAnnotationId(existing.id);
        } else {
          setAnnotationText('');
          setSelectedAnnotationId(null);
        }
        setIsAnnotationDialogOpen(true);
      },
      setIsFullMeasureSelection,
      isFullMeasureSelection,
      isEditMode,
      isEngraveMode,
      engraveDrag,
      setEngraveDrag,
      getSelectedMarkingBoxes,
      onCommitEngraveDrag: handleCommitEngraveDrag,
      onGhostNoteChange: setGhostNote,
      ghostNote,
      typedNote:
        lastEnteredRef.current &&
        selection.length === 1 &&
        sameNotePosition(selection[0], lastEnteredRef.current.cursor)
          ? lastEnteredRef.current.entered
          : null,
      onNoteEntered: (entered, cursor) => {
        lastEnteredRef.current = { entered, cursor };
      },
    });

  const { contextMenu, handleContextMenu, closeContextMenu } = useScoreContextMenu({
    score,
    currentPage,
    selection,
    setSelection,
    isFullMeasureSelection,
    setIsFullMeasureSelection,
    findMarkingAt,
    onSelectMarking: selectMarking,
    findNoteAt: (x: number, y: number, pageIndex?: number) => {
      const touchRadius = Math.max(15, Math.round(24 / Math.max(0.5, zoomLevel)));
      return findNoteAt(
        x,
        y,
        pageIndex,
        activePointerTypeRef.current === 'touch' ? touchRadius : 15,
      );
    },
    findMeasureAt,
  });

  // Enables 1-finger pitch dragging on selected notes/handles, touch long-press context menu,
  // and drift-tolerant double-tap measure selection without interfering with 1-finger scrolling.
  const canImmediateTouchDragAt = useCallback(
    (x: number, y: number, pIdx: number): boolean => {
      if (!isEditMode || isPlaying) return false;
      const touchRadius = Math.max(16, Math.round(24 / Math.max(0.5, zoomLevel)));

      if (isEngraveMode) {
        if (findMarkingAt(x, y, pIdx)) return true;
        if (findNoteAt(x, y, pIdx, touchRadius)) return true;
        return false;
      }

      if (selectedMarking) {
        const handles = getSpanHandles(pIdx);
        const reach = Math.max(14, layoutConfig.staffLineSpacing * 1.6);

        if (
          handles &&
          ((handles.start &&
            Math.abs(x - handles.start.x) < reach &&
            Math.abs(y - handles.start.y) < reach) ||
            (handles.end &&
              Math.abs(x - handles.end.x) < reach &&
              Math.abs(y - handles.end.y) < reach))
        ) {
          return true;
        }
        if (isOnSpanGuide(x, y, pIdx)) return true;
      }

      const marking = findMarkingAt(x, y, pIdx);

      if (marking && !(marking.path && findNoteAt(x, y, pIdx, touchRadius))) {
        if (markingGrip(marking, pIdx)) return true;
      }

      const hitNote = findNoteAt(x, y, pIdx, touchRadius);

      if (hitNote) {
        const ns = getNoteFromScore(score, hitNote);

        if (
          ns &&
          !ns.isRest &&
          selection.some(
            (s) =>
              s.partIndex === hitNote.partIndex &&
              s.staffIndex === hitNote.staffIndex &&
              s.measureIndex === hitNote.measureIndex &&
              s.noteIndex === hitNote.noteIndex &&
              (s.voiceIndex || 0) === (hitNote.voiceIndex || 0),
          )
        ) {
          return true;
        }
      }
      return false;
    },
    [
      isEditMode,
      isPlaying,
      zoomLevel,
      isEngraveMode,
      selectedMarking,
      getSpanHandles,
      layoutConfig.staffLineSpacing,
      isOnSpanGuide,
      findMarkingAt,
      findNoteAt,
      markingGrip,
      score,
      selection,
    ],
  );

  const [touchScrubState, setTouchScrubState] = useState<{
    target: NoteSelection;
    pitch: Pitch;
    x: number;
    y: number;
    pageIndex: number;
  } | null>(null);
  const touchScrubStateRef = useRef<{
    target: NoteSelection;
    pitch: Pitch;
    x: number;
    y: number;
    pageIndex: number;
  } | null>(null);

  const findTouchScrubRestSlot = useCallback(
    (x: number, y: number, pIdx: number): { target: NoteSelection; pitch: Pitch } | null => {
      if (!isEditMode || isPlaying || isEngraveMode || !onUpdateScore || !layout) return null;
      const hit = findStaffHit(x, y, pIdx);
      if (!hit) return null;
      const touchRadius = Math.max(16, Math.round(24 / Math.max(0.5, zoomLevel)));
      const directNote = findNoteAt(x, y, pIdx, touchRadius);

      if (directNote) {
        const directSet = getNoteFromScore(score, directNote);

        if (directSet?.isRest) {
          return { target: directNote, pitch: hit.pitch };
        }
        return null;
      }

      const page = layout.pages[pIdx];
      const staff = page?.systemLayouts
        .flatMap((sys) => sys.staffLayouts)
        .find(
          (st) =>
            st.partIndex === hit.partIndex &&
            st.staffIndex === hit.staffIndex &&
            st.measureLayouts.some((m) => m.measureIndex === hit.measureIndex),
        );
      const measure = staff?.measureLayouts.find((m) => m.measureIndex === hit.measureIndex);
      if (!measure) return null;

      const searchRadiusX = Math.max(24, layoutConfig.staffLineSpacing * 3.5);
      let minDistX = searchRadiusX;
      let bestTarget: NoteSelection | null = null;

      for (const nl of measure.noteLayouts) {
        const dx = Math.abs(nl.x - x);
        const sel: NoteSelection = {
          partIndex: hit.partIndex,
          staffIndex: hit.staffIndex,
          measureIndex: hit.measureIndex,
          noteIndex: nl.noteIndex,
          voiceIndex: nl.voiceIndex,
        };
        const ns = getNoteFromScore(score, sel);

        if (ns?.isRest && dx < minDistX) {
          minDistX = dx;
          bestTarget = sel;
        }
      }
      return bestTarget ? { target: bestTarget, pitch: hit.pitch } : null;
    },
    [
      isEditMode,
      isPlaying,
      isEngraveMode,
      onUpdateScore,
      layout,
      findStaffHit,
      zoomLevel,
      findNoteAt,
      score,
      layoutConfig.staffLineSpacing,
    ],
  );

  const canTouchScrubNoteAt = useCallback(
    (x: number, y: number, pIdx: number): boolean => Boolean(findTouchScrubRestSlot(x, y, pIdx)),
    [findTouchScrubRestSlot],
  );

  const handleTouchScrubPreview = useCallback(
    (x: number, y: number, pIdx: number) => {
      const prev = touchScrubStateRef.current;
      let target = prev?.target ?? null;
      let pitch: Pitch | null = null;

      if (target) {
        const hit = findStaffHit(x, y, pIdx);
        pitch = hit?.pitch ?? prev?.pitch ?? null;
      } else {
        const resolved = findTouchScrubRestSlot(x, y, pIdx);
        if (!resolved) return;
        target = resolved.target;
        pitch = resolved.pitch;
      }
      if (!target || !pitch) return;

      const accidental = toolState.accidental || undefined;
      const previewNote = new Note(
        toolState.duration as Duration,
        pitch,
        false,
        toolState.dotCount,
      ).applyAccidental(accidental);
      const effectivePitch = previewNote.pitch ?? pitch;

      if (!prev || prev.pitch.midiNumber !== effectivePitch.midiNumber) {
        audioPlayer?.playPitch(
          effectivePitch,
          undefined,
          score.parts[target.partIndex]?.instrument,
        );
      }

      const nextState = { target, pitch: effectivePitch, x, y, pageIndex: pIdx };
      touchScrubStateRef.current = nextState;
      setTouchScrubState(nextState);
      setGhostNote({
        partIndex: target.partIndex,
        staffIndex: target.staffIndex,
        measureIndex: target.measureIndex,
        noteIndex: target.noteIndex,
        voiceIndex: target.voiceIndex || 0,
        pitch: effectivePitch,
      });
    },
    [
      findStaffHit,
      findTouchScrubRestSlot,
      toolState.accidental,
      toolState.duration,
      toolState.dotCount,
      audioPlayer,
      score,
    ],
  );

  const handleTouchScrubCancel = useCallback(() => {
    touchScrubStateRef.current = null;
    setTouchScrubState(null);
    setGhostNote(null);
  }, []);

  const handleTouchScrubCommit = useCallback(
    (x: number, y: number, pIdx: number) => {
      const current = touchScrubStateRef.current;
      touchScrubStateRef.current = null;
      setTouchScrubState(null);
      setGhostNote(null);

      if (!current || !onUpdateScore) return;
      const hit = findStaffHit(x, y, pIdx);
      const rawPitch = hit?.pitch ?? current.pitch;
      const noteSet = getNoteFromScore(score, current.target);
      if (!noteSet || !noteSet.isRest) return;

      const accidental = toolState.accidental || undefined;
      const pitched = noteSet.withRest(false).withPitch(rawPitch).applyAccidental(accidental);
      const toolDuration = toolState.duration as Duration;

      let entered: NoteSelection = current.target;
      let cursor: NoteSelection;
      let newScore: Score;

      if (toolState.isInsertMode) {
        const next = nextEntrySlot(
          score.insertNote(
            current.target.partIndex,
            current.target.staffIndex,
            current.target.measureIndex,
            current.target.noteIndex,
            pitched.withDuration(toolDuration, toolState.dotCount),
            current.target.voiceIndex || 0,
            !layoutConfig.isFreeStyle,
          ),
          current.target,
        );
        newScore = next.score;
        cursor = next.sel;
      } else {
        const result = enterNote(score, current.target, pitched, toolDuration, toolState.dotCount, {
          tieOverBarline: !layoutConfig.isFreeStyle,
        });
        newScore = result.score;
        entered = result.entered;
        cursor = result.cursor;
      }

      onUpdateScore(newScore);
      trackNoteEntry('canvas_drag', 'note');
      const soundPitch = pitched.notes[0]?.pitch ?? rawPitch;
      audioPlayer?.playPitch(
        soundPitch,
        undefined,
        score.parts[current.target.partIndex]?.instrument,
      );
      setSelection([cursor]);
      lastEnteredRef.current = { entered, cursor };
    },
    [
      onUpdateScore,
      findStaffHit,
      score,
      toolState.accidental,
      toolState.duration,
      toolState.dotCount,
      toolState.isInsertMode,
      layoutConfig.isFreeStyle,
      audioPlayer,
      setSelection,
    ],
  );

  useTouchCanvasGestures({
    scroller: scrollContainerEl,
    enabled: hasTouch && !fingerDraws && !isConductorStage,
    canImmediateDragAt: canImmediateTouchDragAt,
    canScrubNoteAt: canTouchScrubNoteAt,
    onScrubPreview: handleTouchScrubPreview,
    onScrubCommit: handleTouchScrubCommit,
    onScrubCancel: handleTouchScrubCancel,
    onPointerTypeChange: handlePointerTypeChange,
    currentPage,
  });

  const [isPlayingScore, setIsPlayingScore] = useState(false);
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [playbackMidiNotes, setPlaybackMidiNotes] = useState<
    (number | { midi: number; staffIndex: number })[]
  >([]);

  const lastRetuneRef = useRef<number>(0);
  const pendingConductorSpeedRef = useRef<number | null>(null);
  const pendingConductorTimeoutRef = useRef<number | null>(null);

  // sync isPlaying prop to internal state
  useEffect(() => {
    setIsPlayingScore(isAnyPlaybackActive);
    if (!isAnyPlaybackActive) {
      playbackTimeRef.current = 0;
      playbackTimeListenersRef.current.forEach((listener) => listener(0));
      setPlaybackTime(0);
    }
  }, [isAnyPlaybackActive]);

  // enforce keyboard when in learning mode
  useEffect(() => {
    if (isLearningMode && !showKeyboard) {
      setShowKeyboard(true);
    }
  }, [isLearningMode, showKeyboard]);

  // On a tablet, opening a score for editing brings up the keyboard so notes can be tapped in
  // straight away. Only on entering edit mode: if the user hides it, it stays hidden until the
  // next time they start editing. Phones, in either orientation, and desktops keep the screen for the score.
  const wasEditModeRef = useRef(false);
  useEffect(() => {
    const entered = isEditMode && !wasEditModeRef.current;
    wasEditModeRef.current = isEditMode;
    if (!entered || !hasTouch) return;
    // Screen, not window width: a phone turned sideways is wider than 600 px but is still a phone.
    if (!isPhoneScreen()) setShowKeyboard(true);
  }, [isEditMode, hasTouch]);

  // Center waterfall scroll on mount/mode change
  useEffect(() => {
    if (isLearningMode) {
      // Small timeout to allow the canvas and keyboard to render and get their widths
      const timer = setTimeout(() => {
        if (waterfallScrollRef.current) {
          const container = waterfallScrollRef.current;
          const scrollWidth = container.scrollWidth;
          const clientWidth = container.clientWidth;
          const targetScroll = (scrollWidth - clientWidth) / 2;
          container.scrollLeft = targetScroll;
          if (keyboardScrollRef.current) {
            keyboardScrollRef.current.scrollLeft = targetScroll;
          }
        }
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [isLearningMode]);

  /** Whether the waterfall/duration sync has run once; see the effect below. */
  const hasSyncedPerformanceRef = useRef(false);
  /** The instruments the player last prepared (preloaded samples) for. */
  const preparedInstrumentsRef = useRef<readonly unknown[]>([]);

  // Sync Waterfall notes when needed
  useEffect(() => {
    if (!audioPlayer) return;
    let cancelled = false;

    const syncStateFromPlayer = () => {
      if (cancelled) return;
      // Only the waterfall reads these. Outside it, a fresh array after every edit was a
      // whole-editor re-render, 250 ms after each keystroke, for nothing on screen.
      if (isLearningMode) {
        const notes = audioPlayer
          .getTrackedNotes()
          .filter((tn) => tn.partIndex === waterfallTargetPartIndex)
          .map((tn) => ({
            midi: tn.soundingMidiNumber,
            startTime: tn.startTimeSec,
            duration: tn.durationMs / 1000,
            partIndex: tn.partIndex,
            staffIndex: tn.staffIndex,
          }));
        setWaterfallNotes(notes);
      }
      setTotalDuration(audioPlayer.getTotalDuration());
    };

    const updateNotes = () => {
      // Re-calculate timings based on current playbackSpeed if not playing.
      // `prepare` populates performance & totalDuration synchronously on entry before
      // awaiting sample preloads, so timeline spikes and waterfall notes appear immediately.
      if (!isAnyPlaybackActive) {
        preparedInstrumentsRef.current = score.parts.map((part) => part.instrument);
        const prep = audioPlayer.prepare(score, playbackSpeed);
        syncStateFromPlayer();
        void prep?.then(syncStateFromPlayer).catch(() => {});
        return;
      }
      syncStateFromPlayer();
    };

    // The first sync is immediate, so the waterfall and the transport's total duration are
    // right as soon as the score opens. After that it settles instead: re-deriving the
    // performance walks every note in the score, and doing that between two keystrokes buys
    // nothing — it also handed the toolbar a new `trackedNotes` array each time, which was
    // enough on its own to re-render the whole palette. Playback is unaffected, because
    // `play` prepares from whatever the score is at that moment.
    if (!hasSyncedPerformanceRef.current) {
      hasSyncedPerformanceRef.current = true;
      updateNotes();
      return () => {
        cancelled = true;
      };
    }

    // While nothing shows the performance — the waterfall, or the timeline during playback —
    // an edit does not re-derive it at all: `play` prepares from the score it is given, and
    // this was the largest single cost of a keystroke on a long score (humanising every note,
    // 250 ms later, right when the next key tends to arrive). A change of instruments still
    // prepares, so their samples are loading before the first play.
    const instruments = score.parts.map((part) => part.instrument);
    const instrumentsChanged =
      instruments.length !== preparedInstrumentsRef.current.length ||
      instruments.some((instrument, i) => instrument !== preparedInstrumentsRef.current[i]);

    if (!isLearningMode && !isAnyPlaybackActive && !instrumentsChanged) {
      return () => {
        cancelled = true;
      };
    }

    const timer = setTimeout(updateNotes, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // Re-sync if score changes, player is reset, or playback starts/stops/speed changes
  }, [
    audioPlayer,
    score,
    isLearningMode,
    isAnyPlaybackActive,
    playbackSpeed,
    waterfallTargetPartIndex,
  ]);

  // Handle playedNotes tracking (only needed when the on-screen virtual keyboard is visible)
  useEffect(() => {
    if (!isPlayingScore || !audioPlayer || !showKeyboard) {
      setPlaybackMidiNotes((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    let animationFrame: number;

    const update = () => {
      const currentTime = audioPlayer.getCurrentTime();
      const trackedNotes = audioPlayer.getTrackedNotes();

      const activeMidis: { midi: number; staffIndex: number }[] = [];
      trackedNotes.forEach((tn) => {
        if (isLearningMode && tn.partIndex !== waterfallTargetPartIndex) return;

        const startTime = tn.startTimeSec;
        const endTime = startTime + tn.durationMs / 1000;

        if (currentTime >= startTime && currentTime < endTime) {
          if (tn.note.pitch) {
            activeMidis.push({
              midi: tn.soundingMidiNumber,
              staffIndex: tn.staffIndex,
            });
          }
        }
      });

      const prevMidis =
        (window as unknown as { _lastMidis?: { midi: number; staffIndex: number }[] })._lastMidis ||
        [];
      const changed =
        activeMidis.length !== prevMidis.length ||
        activeMidis.some(
          (m, i) => m.midi !== prevMidis[i]?.midi || m.staffIndex !== prevMidis[i]?.staffIndex,
        );

      if (changed) {
        setPlaybackMidiNotes(activeMidis);
        (window as unknown as { _lastMidis: { midi: number; staffIndex: number }[] })._lastMidis =
          activeMidis;
      }
      animationFrame = requestAnimationFrame(update);
    };

    animationFrame = requestAnimationFrame(update);
    return () => {
      cancelAnimationFrame(animationFrame);
    };
  }, [isPlayingScore, audioPlayer, showKeyboard, isLearningMode, waterfallTargetPartIndex]);

  const clipboardRef = useRef<ClipboardContent | null>(null);

  const commitLyric = (text: string, hasHyphen: boolean = false) => {
    if (selection.length > 0) {
      const lines = text.split('\n');

      if (lines.length > 1) {
        applyNoteChange((n) => n.withLyrics(lines.map((l) => ({ text: l, hasHyphen }))));
      } else {
        applyNoteChange((n) => n.withLyric({ text, hasHyphen }).withLyrics([])); // Ensure clear lyrics if single line
      }
    }
  };

  // Handle Lyric Editing State and Positioning
  useEffect(() => {
    if (!isLyricEditMode) {
      setLyricInputPosition(null);
      return;
    }

    if (selection.length !== 1 || !layout) {
      setLyricInputPosition(null);
      if (selection.length === 0) setIsLyricEditMode(false);
      return;
    }

    const sel = selection[0];
    const targetPageIdx = measureToPageMap.get(sel.measureIndex);
    if (targetPageIdx === undefined) return;
    const page = layout.pages[targetPageIdx];

    // Find system containing selection
    const system = page.systemLayouts.find((s) =>
      s.staffLayouts.some(
        (st) =>
          st.partIndex === sel.partIndex &&
          st.staffIndex === sel.staffIndex &&
          st.measureLayouts.some((m) => m.measureIndex === sel.measureIndex),
      ),
    );

    if (system) {
      const staff = system.staffLayouts.find(
        (st) => st.partIndex === sel.partIndex && st.staffIndex === sel.staffIndex,
      );

      if (staff) {
        // Correctly use measureIndex instead of measureNumber - 1
        const measure = staff.measureLayouts.find((m) => m.measureIndex === sel.measureIndex);

        if (measure) {
          const vIdx = sel.voiceIndex || 0;
          const note = getAllMeasureNoteLayouts(measure).find(
            (n) => n.noteIndex === sel.noteIndex && n.voiceIndex === vIdx,
          );

          if (note) {
            const ls = layoutConfig.staffLineSpacing; // Native resolution
            // Position below staff matching NoteRenderer (staff.y + 8 * ls)
            const yPos = staff.y + ls * 8;
            setLyricInputPosition({ x: note.x, y: yPos });

            const partObj = score.parts[sel.partIndex];
            const measureObj = partObj.staves[sel.staffIndex].measures[sel.measureIndex];
            const vIdx = sel.voiceIndex || 0;
            const noteObj = measureObj.getVoice(vIdx)?.[sel.noteIndex];

            if (noteObj) {
              if (noteObj.lyrics && noteObj.lyrics.length > 0) {
                setActiveLyric(noteObj.lyrics.map((l) => l.text).join('\n'));
              } else {
                setActiveLyric(noteObj.lyric?.text || '');
              }
            }
          }
        }
      }
    }
  }, [isLyricEditMode, selection, layout, currentPage, score, layoutConfig]); // Removed zoomLevel from dependencies
  const handleAddLyrics = useCallback(() => {
    if (selection.length > 0) {
      setIsLyricEditMode(true);
    } else {
      let found = false;

      for (let pIdx = 0; pIdx < score.parts.length && !found; pIdx++) {
        const part = score.parts[pIdx];

        for (let sIdx = 0; sIdx < part.staves.length && !found; sIdx++) {
          const staff = part.staves[sIdx];

          for (let mIdx = 0; mIdx < staff.measures.length && !found; mIdx++) {
            const measure = staff.measures[mIdx];

            for (let vIdx = 0; vIdx < measure.voices.length && !found; vIdx++) {
              const voice = measure.voices[vIdx];

              for (let nIdx = 0; nIdx < voice.length; nIdx++) {
                if (!voice[nIdx].isRest) {
                  setSelection([
                    {
                      partIndex: pIdx,
                      staffIndex: sIdx,
                      measureIndex: mIdx,
                      noteIndex: nIdx,
                      voiceIndex: vIdx,
                    },
                  ]);
                  setIsLyricEditMode(true);
                  found = true;
                  break;
                }
              }
            }
          }
        }
      }
    }
  }, [selection, score, setSelection]);

  const handleCopy = useCallback(() => {
    if (selection.length === 0) return;
    clipboardRef.current = isMeasureLevelSelection(score, selection, isFullMeasureSelection)
      ? {
          type: 'measures',
          measures: copyMeasureColumns(score, selection, isFullMeasureSelection),
        }
      : { type: 'notes', notes: copySelectedNotes(score, selection) };
    setClipboardVersion((v) => v + 1);
  }, [score, selection, isFullMeasureSelection]);

  const handleCut = useCallback(() => {
    if (!isEditMode || selection.length === 0) return;
    if (isMeasureLevelSelection(score, selection, isFullMeasureSelection)) {
      const copiedColumns = copyMeasureColumns(score, selection, isFullMeasureSelection);
      clipboardRef.current = { type: 'measures', measures: copiedColumns };
      setClipboardVersion((v) => v + 1);
      onUpdateScore?.(clearCopiedMeasures(score, copiedColumns));
      setSelection([]);
      setIsFullMeasureSelection(false);
    } else {
      clipboardRef.current = { type: 'notes', notes: copySelectedNotes(score, selection) };
      setClipboardVersion((v) => v + 1);
      const updated = applyBulkUpdate((currScore, sel) => {
        return removeSpannerPartnersForNote(currScore, sel).deleteNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          sel.voiceIndex || 0,
        );
      });
      const cursor =
        updated && selectionAtOnsetAfterEdit(score, updated, sortSelection(selection)[0]);
      setSelection(cursor ? [cursor] : []);
    }
  }, [
    isEditMode,
    selection,
    score,
    isFullMeasureSelection,
    onUpdateScore,
    applyBulkUpdate,
    setSelection,
    setIsFullMeasureSelection,
  ]);

  const handlePaste = useCallback(() => {
    if (!isEditMode || !clipboardRef.current || selection.length === 0) return;
    const target = sortSelection(selection)[0];

    if (clipboardRef.current.type === 'notes') {
      if (clipboardRef.current.notes.length === 0) return;

      onUpdateScore?.(
        score.pasteNotes(
          target.partIndex,
          target.staffIndex,
          target.measureIndex,
          target.noteIndex,
          clipboardRef.current.notes,
        ),
      );
    } else {
      const pasted = pasteMeasureColumns(score, clipboardRef.current.measures, target);
      if (pasted.selection.length === 0) return;

      onUpdateScore?.(pasted.score);
      setSelection(pasted.selection);
      setIsFullMeasureSelection(true);
    }
  }, [isEditMode, selection, score, onUpdateScore, setSelection, setIsFullMeasureSelection]);

  /** Paste at half or double speed: the clipboard with every note and rest halved or doubled. */
  const handlePasteAtSpeed = (speed: PasteSpeed) => {
    const clip = clipboardRef.current;
    if (!isEditMode || !clip || selection.length === 0 || !onUpdateScore) return;

    const target = { ...sortSelection(selection)[0], pitchIndex: undefined };
    const tooShort = () =>
      setHarmonizeFeedback({ message: t.pasteTooShortToHalve, severity: 'info' });

    if (clip.type === 'notes') {
      const scaled = scaleNoteSets(clip.notes, speed);
      if (!scaled) return tooShort();
      onUpdateScore(pasteSequence(score, target, scaled).score);
      setIsFullMeasureSelection(false);
      setSelection([target]);
      return;
    }

    // Whole bars: each staff and voice is pasted as one run from the start of the target bar,
    // so a passage copied as bars keeps its voices when it is stretched or squeezed.
    const allStaves = score.getAllStaves();
    const targetOrder = allStaves.findIndex(
      (s) => s.partIndex === target.partIndex && s.staffIndex === target.staffIndex,
    );
    const runs = measureSequences(clip.measures);
    if (targetOrder === -1 || runs.length === 0) return;

    const minOrder = Math.min(...runs.map((r) => r.staffOrder));
    let next = score;

    for (const run of runs) {
      const dest = allStaves[targetOrder + run.staffOrder - minOrder];
      if (!dest) continue;
      const scaled = scaleNoteSets(run.notes, speed);
      if (!scaled) return tooShort();

      const at = {
        partIndex: dest.partIndex,
        staffIndex: dest.staffIndex,
        measureIndex: target.measureIndex,
        noteIndex: 0,
        voiceIndex: run.voiceIndex,
      };
      next = pasteSequence(next, at, scaled).score;
    }

    onUpdateScore(next);
    setIsFullMeasureSelection(false);
    setSelection([{ ...target, noteIndex: 0, voiceIndex: 0 }]);
  };

  /**
   * Swap with clipboard: pastes over the selection and puts what it overwrote on the clipboard,
   * so two passages trade places with a cut, a swap and a paste.
   */
  const handleSwapClipboard = () => {
    const clip = clipboardRef.current;
    if (!isEditMode || !clip || selection.length === 0 || !onUpdateScore) return;
    const target = sortSelection(selection)[0];

    if (clip.type === 'notes') {
      const outgoing = copySelectedNotes(score, itemsCovered(score, target, lengthOf(clip.notes)));
      onUpdateScore(
        score.pasteNotes(
          target.partIndex,
          target.staffIndex,
          target.measureIndex,
          target.noteIndex,
          clip.notes,
        ),
      );
      clipboardRef.current = { type: 'notes', notes: outgoing };
      return;
    }

    // The bars about to be written over, on the staves the paste will reach.
    const allStaves = score.getAllStaves();
    const targetOrder = allStaves.findIndex(
      (s) => s.partIndex === target.partIndex && s.staffIndex === target.staffIndex,
    );
    const orders = [...new Set(clip.measures.flatMap((c) => c.staves.map((s) => s.staffOrder)))];
    const minOrder = Math.min(...orders);
    const barCount = score.getMeasureCount();
    const overwritten: NoteSelection[] = [];

    for (const order of orders) {
      const dest = allStaves[targetOrder + order - minOrder];
      if (!dest) continue;

      for (let i = 0; i < clip.measures.length; i++) {
        const measureIndex = target.measureIndex + i;
        if (measureIndex >= barCount) break;
        overwritten.push({
          partIndex: dest.partIndex,
          staffIndex: dest.staffIndex,
          measureIndex,
          noteIndex: 0,
          voiceIndex: 0,
        });
      }
    }

    const outgoing = overwritten.length > 0 ? copyMeasureColumns(score, overwritten, true) : [];
    const pasted = pasteMeasureColumns(score, clip.measures, target);
    if (pasted.selection.length === 0) return;

    onUpdateScore(pasted.score);
    setSelection(pasted.selection);
    setIsFullMeasureSelection(true);
    clipboardRef.current = { type: 'measures', measures: outgoing };
  };

  const handleDeleteSelection = useCallback(() => {
    if (!isEditMode || !onUpdateScore) return;
    if (deleteSelectedMarking()) return;

    if (isFullMeasureSelection && selection.length > 0) {
      const measureIndices = Array.from(new Set(selection.map((s) => s.measureIndex)));
      let newScore = score;

      for (const mIdx of measureIndices) {
        for (let pIdx = 0; pIdx < newScore.parts.length; pIdx++) {
          const part = newScore.parts[pIdx];

          for (let sIdx = 0; sIdx < part.staves.length; sIdx++) {
            newScore = newScore.resetMeasure(pIdx, sIdx, mIdx);
          }
        }
      }

      onUpdateScore(newScore);
      setSelection([]);
      setIsFullMeasureSelection(false);
      return;
    }

    if (selection.length > 0) {
      const isSingleMeasureSelection = selection.every(
        (s) =>
          s.partIndex === selection[0].partIndex &&
          s.staffIndex === selection[0].staffIndex &&
          s.measureIndex === selection[0].measureIndex,
      );

      const targetMsr =
        isSingleMeasureSelection &&
        score.parts[selection[0].partIndex]?.staves[selection[0].staffIndex]?.measures[
          selection[0].measureIndex
        ];

      const isFullMeasureContent =
        targetMsr &&
        targetMsr.voices.every((v, vIdx) =>
          v.every((_, nIdx) =>
            selection.some((s) => s.voiceIndex === vIdx && s.noteIndex === nIdx),
          ),
        );

      if (isSingleMeasureSelection && isFullMeasureContent) {
        const { partIndex, staffIndex, measureIndex } = selection[0];
        onUpdateScore(score.resetMeasure(partIndex, staffIndex, measureIndex));
        // The bar is now a whole-bar rest; keep the cursor on it.
        setSelection([{ ...selection[0], noteIndex: 0, voiceIndex: 0, pitchIndex: undefined }]);
        return;
      }

      const updated = applyBulkUpdate((currScore, sel) => {
        const cleanScore = removeSpannerPartnersForNote(removeSlursForNote(currScore, sel), sel);
        return cleanScore.deleteNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          sel.voiceIndex || 0,
        );
      });
      const cursor =
        updated && selectionAtOnsetAfterEdit(score, updated, sortSelection(selection)[0]);
      setSelection(cursor ? [cursor] : []);
    }
  }, [
    isEditMode,
    onUpdateScore,
    score,
    isFullMeasureSelection,
    selection,
    applyBulkUpdate,
    setSelection,
    setIsFullMeasureSelection,
    deleteSelectedMarking,
  ]);

  // Panels a user can put away from the Edit tab. They are a matter of taste rather than of the
  // score, so the choice is remembered in this browser, not saved with the score.
  const [isEditingPanelVisible, setIsEditingPanelVisible] = useState(() =>
    readPanelPreference(EDITING_PANEL_KEY),
  );
  const [isMovementsPanelVisible, setIsMovementsPanelVisible] = useState(() =>
    readPanelPreference(MOVEMENTS_PANEL_KEY),
  );

  const handleToggleEditingPanel = (visible: boolean) => {
    setIsEditingPanelVisible(visible);
    writePanelPreference(EDITING_PANEL_KEY, visible);
  };

  const handleToggleMovementsPanel = (visible: boolean) => {
    setIsMovementsPanelVisible(visible);
    writePanelPreference(MOVEMENTS_PANEL_KEY, visible);
  };

  const [isGoToBarOpen, setIsGoToBarOpen] = useState(false);
  const [isUserGuideOpen, setIsUserGuideOpen] = useState(false);
  const [isSelectionTransposeOpen, setIsSelectionTransposeOpen] = useState(false);

  const handleTransposeFromCanvas = (semitones: number, scope: TransposeScope) => {
    setIsSelectionTransposeOpen(false);
    if (scope === 'score') {
      onUpdateScore?.(score.transpose(semitones));
      return;
    }

    // Chord symbols ride along with the music they sit on, rests included.
    const useFlats = score.keySignature.fifths < 0;
    applyBulkUpdate((currScore, sel) =>
      updateNoteInScore(currScore, sel, (n) => {
        const moved = n.isRest ? n : n.transpose(semitones);
        const chord = n.chord;
        return chord ? moved.withChord(transposeChordSymbol(chord, semitones, useFlats)) : moved;
      }),
    );
  };

  /** The palette's tuplet action, reachable from the key handler registered before it. */
  const tupletChangeRef = useRef<((actual: number, normal: number) => void) | null>(null);

  // A PDF import stores where each bar is in the source PDF, to highlight the selected one.
  const pdfImport = pdfImportLayoutOf(score.layoutConfig);
  const selectedBar = selection.length > 0 ? selection[0].measureIndex : null;
  const importSources = (pdfImport?.measureSources ?? []) as (SourcePdfRegion | null)[];
  const sourcePdfHighlight = selectedBar !== null ? (importSources[selectedBar] ?? null) : null;

  /** Selects a whole bar across all staves and brings it into view. */
  const selectBar = useCallback(
    (measureIndex: number) => {
      const bar: NoteSelection[] = score.getAllStaves().map((s) => ({
        partIndex: s.partIndex,
        staffIndex: s.staffIndex,
        measureIndex,
        noteIndex: 0,
        voiceIndex: 0,
      }));
      setSelection(bar);
      setIsFullMeasureSelection(true);
      scrollToMeasure(measureIndex);
    },
    [score, scrollToMeasure],
  );

  /** Puts the cursor on `target`, scrolling only when it lands on another system or page. */
  const moveCursorTo = (target: NoteSelection, fromMeasureIndex?: number) => {
    setIsFullMeasureSelection(false);
    setSelection([target]);
    selectionAnchorRef.current = target;
    playSelectedNote(score, target, audioPlayer);

    const elsewhere =
      fromMeasureIndex === undefined ||
      measureToPageMap.get(fromMeasureIndex) !== measureToPageMap.get(target.measureIndex) ||
      measureToSystemYMap.get(`${fromMeasureIndex}`) !==
        measureToSystemYMap.get(`${target.measureIndex}`);
    if (elsewhere) scrollToMeasure(target.measureIndex);
  };

  /** Printed bar number → bar index, read off the layout so pickups count as they are shown. */
  const printedBarIndex = useMemo(() => {
    const byNumber = new Map<number, number>();
    const byIndex = new Map<number, number>();

    for (const page of layout?.pages ?? []) {
      for (const system of page.systemLayouts) {
        for (const ml of system.staffLayouts[0]?.measureLayouts ?? []) {
          if (!byNumber.has(ml.measureNumber)) byNumber.set(ml.measureNumber, ml.measureIndex);
          byIndex.set(ml.measureIndex, ml.measureNumber);
        }
      }
    }
    return { byNumber, byIndex };
  }, [layout]);

  const navigableStaves = useMemo(() => {
    const list: { partIndex: number; staffIndex: number; label: string; shortLabel: string }[] = [];
    score.parts.forEach((part, partIndex) => {
      const visibleStaves = part.staves
        .map((staff, staffIndex) => ({ staff, staffIndex }))
        .filter(({ staff }) => !staff.isMirror);
      visibleStaves.forEach(({ staff, staffIndex }, idx) => {
        const clefLabel =
          staff.clef === Clef.Bass
            ? t.clefBass
            : staff.clef === Clef.Treble
              ? t.clefTreble
              : `${t.goToBarStaffLabel} ${idx + 1}`;
        const label =
          visibleStaves.length > 1
            ? `${part.name} — ${clefLabel}`
            : part.name || `${t.goToBarStaffLabel} ${partIndex + 1}`;
        const shortLabel = visibleStaves.length > 1 ? clefLabel : part.name || `${partIndex + 1}`;
        list.push({ partIndex, staffIndex, label, shortLabel });
      });
    });
    return list;
  }, [score.parts, t.clefBass, t.clefTreble, t.goToBarStaffLabel]);

  const activeStaffOption = useMemo(() => {
    const cur = selection[0];
    if (!cur) return navigableStaves[0];
    return (
      navigableStaves.find(
        (st) => st.partIndex === cur.partIndex && st.staffIndex === cur.staffIndex,
      ) ?? navigableStaves[0]
    );
  }, [navigableStaves, selection]);

  const handleSwitchStaff = useCallback(
    (direction: -1 | 1 = 1, wrap = true) => {
      if (navigableStaves.length < 2) return;
      const from = selection[0] ?? {
        partIndex: navigableStaves[0].partIndex,
        staffIndex: navigableStaves[0].staffIndex,
        measureIndex: currentVisibleMeasure,
        noteIndex: 0,
        voiceIndex: 0,
      };
      const curIdx = navigableStaves.findIndex(
        (st) => st.partIndex === from.partIndex && st.staffIndex === from.staffIndex,
      );
      const safeCur = curIdx >= 0 ? curIdx : 0;
      const nextIdx = wrap
        ? (safeCur + direction + navigableStaves.length) % navigableStaves.length
        : Math.max(0, Math.min(navigableStaves.length - 1, safeCur + direction));
      if (nextIdx === safeCur) return;

      const target = navigableStaves[nextIdx];
      const fromMeasure =
        score.parts[from.partIndex]?.staves[from.staffIndex]?.measures[from.measureIndex];
      const onset = fromMeasure
        ? fromMeasure.getNoteOffset(from.voiceIndex ?? 0, from.noteIndex)
        : 0;
      const targetMeasure =
        score.parts[target.partIndex]?.staves[target.staffIndex]?.measures[from.measureIndex];
      const targetVoice = targetMeasure?.getVoice(0) ?? [];
      let bestNoteIdx = 0;
      let bestDiff = Infinity;
      let acc = 0;

      for (let i = 0; i < targetVoice.length; i++) {
        const diff = Math.abs(acc - onset);

        if (diff < bestDiff) {
          bestDiff = diff;
          bestNoteIdx = i;
        }
        acc += targetVoice[i].getDurationValue();
      }
      moveCursorTo(
        {
          partIndex: target.partIndex,
          staffIndex: target.staffIndex,
          measureIndex: from.measureIndex,
          noteIndex: bestNoteIdx,
          voiceIndex: 0,
        },
        from.measureIndex,
      );
    },
    [navigableStaves, selection, currentVisibleMeasure, score.parts, moveCursorTo],
  );

  const handleGoToBar = (
    barNumber: number,
    targetStaff?: { partIndex: number; staffIndex: number },
  ) => {
    const base = selection[0] ?? { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 };
    const from = targetStaff
      ? { ...base, partIndex: targetStaff.partIndex, staffIndex: targetStaff.staffIndex }
      : base;
    const index = printedBarIndex.byNumber.get(barNumber);
    moveCursorTo(
      index !== undefined ? barStart(score, from, index) : goToBar(score, from, barNumber),
      selection[0]?.measureIndex,
    );
  };

  /** Narrows the selection to one voice (0-based) or to its notes, as Sibelius's filters do. */
  const handleFilterSelection = (filter: number | 'notes') => {
    const kept = filterSelection(
      score,
      selection,
      typeof filter === 'number' ? { voiceIndex: filter } : { kind: 'note' },
    );
    if (kept.length === 0) return;
    setIsFullMeasureSelection(false);
    setSelection(kept);
  };

  const handleSelectSimilar = () => {
    if (selection.length === 0) return;
    setIsFullMeasureSelection(false);
    setSelection(selectSimilar(score, selection));
  };

  const handleRemoveRange = () => {
    if (!onUpdateScore || selection.length === 0) return;
    const { score: next, cursor } = removeRange(score, selection);
    if (next === score) return;
    onUpdateScore(next);
    setIsFullMeasureSelection(false);
    setSelection(cursor ? [cursor] : []);
  };

  const handleTupletShortcut = (actual: number) => {
    const single = selection.length === 1 ? getNoteFromScore(score, selection[0]) : null;
    tupletChangeRef.current?.(actual, tupletNormal(actual));

    // The tuplet's notes are shorter than the slot they share; typing carries on at their
    // length, as it does after Ctrl+3 in MuseScore.
    if (single && !single.tuplet) {
      setToolState((prev) => ({
        ...prev,
        duration: halfDuration(single.duration as Duration) as NoteDuration,
        dotCount: 0,
      }));
    }
  };

  // ── Chord symbols typed in place ────────────────────────────────────────────────────────
  // Like lyrics: an input above the note, Space to the next note or rest, Tab to the next bar.
  const [isChordEditMode, setIsChordEditMode] = useState(false);
  const [activeChord, setActiveChord] = useState('');
  const [chordInputPosition, setChordInputPosition] = useState<{ x: number; y: number } | null>(
    null,
  );
  /** Set when Escape leaves the input, so the blur that follows does not commit it. */
  const chordCancelledRef = useRef(false);

  // ── Quick-Entry Command Popover (Shift+T/K/D/M/C) ──────────────────────────────────────
  const [quickEntryMode, setQuickEntryMode] = useState<QuickEntryMode | null>(null);
  const [quickEntryText, setQuickEntryText] = useState('');

  const handleOpenQuickEntry = useCallback((mode: QuickEntryMode = 'auto') => {
    setQuickEntryText('');
    setQuickEntryMode(mode);
  }, []);

  const handleCommitQuickEntry = useCallback(() => {
    if (!quickEntryMode || !onUpdateScore) {
      setQuickEntryMode(null);
      return;
    }

    const next = applyQuickEntryCommand(score, selection, quickEntryText, quickEntryMode);

    if (next) {
      onUpdateScore(next);
    }
    setQuickEntryMode(null);
    setQuickEntryText('');
    canvasRef.current?.focus();
  }, [quickEntryMode, onUpdateScore, score, selection, quickEntryText]);

  const handleStartChordEntry = () => {
    const first = selection.length > 0 ? sortSelection(selection)[0] : null;
    if (!first) return;
    chordCancelledRef.current = false;
    setIsFullMeasureSelection(false);
    setSelection([{ ...first, pitchIndex: undefined }]);
    setIsChordEditMode(true);
  };

  useEffect(() => {
    if (!isChordEditMode) {
      setChordInputPosition(null);
      return;
    }

    const sel = selection[0];

    if (selection.length !== 1 || !sel || !layout) {
      setIsChordEditMode(false);
      return;
    }

    const pageIndex = measureToPageMap.get(sel.measureIndex);
    const page = pageIndex !== undefined ? layout.pages[pageIndex] : undefined;
    const staff = page?.systemLayouts
      .flatMap((system) => system.staffLayouts)
      .find(
        (st) =>
          st.partIndex === sel.partIndex &&
          st.staffIndex === sel.staffIndex &&
          st.measureLayouts.some((m) => m.measureIndex === sel.measureIndex),
      );
    const targetMeasure = staff?.measureLayouts.find((m) => m.measureIndex === sel.measureIndex);
    const note = targetMeasure
      ? getAllMeasureNoteLayouts(targetMeasure).find(
          (n) => n.noteIndex === sel.noteIndex && (n.voiceIndex || 0) === (sel.voiceIndex || 0),
        )
      : undefined;
    if (!staff || !note) return;

    // Over the place the symbol is drawn, clear of the staff lines.
    setChordInputPosition({ x: note.x, y: staff.y - layoutConfig.staffLineSpacing * 3.6 });
    setActiveChord(chordSymbolLabel(getNoteFromScore(score, sel)?.chord || '', noteNameStyle));
    // Only a move re-reads the chord: re-reading on every score change would wipe the text
    // being typed whenever anything else in the score changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isChordEditMode, selection, layout, measureToPageMap]);

  const commitChord = (text: string) => {
    const sel = selection[0];
    const note = sel && getNoteFromScore(score, sel);
    if (!sel || !note || !onUpdateScore) return;

    const chord = chordSymbolFromInput(text.trim(), noteNameStyle) || undefined;
    if ((note.chord || undefined) === chord) return;
    onUpdateScore(updateNoteInScore(score, sel, (n) => n.withChord(chord)));
  };

  /** The next place a chord goes: note by note with Space, bar by bar with Tab. */
  const chordStep = (
    sel: NoteSelection,
    step: 'next' | 'previous' | 'next-bar' | 'previous-bar',
  ): NoteSelection | null => {
    const bars = score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures ?? [];
    const voiceLength = (m: number) => bars[m]?.getVoice(sel.voiceIndex || 0)?.length ?? 0;

    switch (step) {
      case 'next':
        if (sel.noteIndex < voiceLength(sel.measureIndex) - 1) {
          return { ...sel, noteIndex: sel.noteIndex + 1 };
        }
        return sel.measureIndex < bars.length - 1 ? nextBar(score, sel) : null;
      case 'previous':
        if (sel.noteIndex > 0) return { ...sel, noteIndex: sel.noteIndex - 1 };
        if (sel.measureIndex === 0) return null;
        return {
          ...previousBar(score, sel),
          noteIndex: Math.max(0, voiceLength(sel.measureIndex - 1) - 1),
        };
      case 'next-bar':
        return sel.measureIndex < bars.length - 1 ? nextBar(score, sel) : null;
      case 'previous-bar':
        return sel.noteIndex === 0 && sel.measureIndex === 0 ? null : previousBar(score, sel);
    }
  };

  const renderChordInput = (pageIndex: number): React.JSX.Element | null => {
    const sel = selection[0];
    if (!isChordEditMode || !chordInputPosition || !sel) return null;
    if (measureToPageMap.get(sel.measureIndex) !== pageIndex) return null;

    const ls = layoutConfig.staffLineSpacing;
    // Keep effective font-size >= 16px on screen so iPadOS/iOS Safari never auto-zooms the viewport.
    const safeFontSize = Math.max(16, Math.ceil(16 / Math.max(0.25, zoomLevel)), ls * 1.3);

    const leave = () => {
      setIsChordEditMode(false);
      canvasRef.current?.focus();
    };

    const moveTo = (to: NoteSelection | null) => {
      commitChord(activeChord);
      if (to) {
        setSelection([to]);
      } else {
        chordCancelledRef.current = true;
        leave();
      }
    };

    return (
      <>
        <input
          type="text"
          name="chordSymbol"
          autoFocus
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          value={activeChord}
          placeholder={t.chordPlaceholder}
          aria-label={t.chordLabel}
          onChange={(e) => setActiveChord(e.target.value)}
          onBlur={() => {
            if (!chordCancelledRef.current) commitChord(activeChord);
            chordCancelledRef.current = false;
            setIsChordEditMode(false);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();

            if (e.key === 'Escape') {
              e.preventDefault();
              chordCancelledRef.current = true;
              leave();
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              commitChord(activeChord);
              chordCancelledRef.current = true;
              leave();
            } else if (e.key === ' ') {
              e.preventDefault();
              moveTo(chordStep(sel, e.shiftKey ? 'previous' : 'next'));
            } else if (e.key === 'Tab') {
              e.preventDefault();
              moveTo(chordStep(sel, e.shiftKey ? 'previous-bar' : 'next-bar'));
            }
          }}
          style={{
            position: 'absolute',
            top: chordInputPosition.y,
            left: chordInputPosition.x,
            transform: 'translate(-50%, -100%)',
            width: `${Math.max(76, activeChord.length * safeFontSize * 0.65 + 24)}px`,
            fontSize: `${safeFontSize}px`,
            fontFamily: layoutConfig.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif',
            fontWeight: 'bold',
            textAlign: 'center',
            backgroundColor: theme === 'dark' ? '#1e293b' : 'rgba(255, 255, 255, 0.95)',
            border: '1px solid #33a854',
            borderRadius: '4px',
            outline: 'none',
            zIndex: 1000,
          }}
        />
        {(hasTouch || penSeen) && (
          <TouchTextEntryBar
            mode="chord"
            onAppendToken={(token) => setActiveChord((prev) => `${prev}${token}`)}
            onPrevBeat={() => moveTo(chordStep(sel, 'previous'))}
            onNextBeat={() => moveTo(chordStep(sel, 'next'))}
            onNextBar={() => moveTo(chordStep(sel, 'next-bar'))}
            onDone={() => {
              commitChord(activeChord);
              chordCancelledRef.current = true;
              leave();
            }}
          />
        )}
      </>
    );
  };

  const renderLyricInput = (pageIndex: number): React.JSX.Element | null => {
    const sel = selection[0];
    if (!isLyricEditMode || !lyricInputPosition || !sel) return null;
    if (measureToPageMap.get(sel.measureIndex) !== pageIndex) return null;

    const ls = layoutConfig.staffLineSpacing;
    // Keep effective font-size >= 16px on screen so iPadOS/iOS Safari never auto-zooms the viewport.
    const safeFontSize = Math.max(16, Math.ceil(16 / Math.max(0.25, zoomLevel)), ls * 1.05);

    const stepLyricNote = (direction: -1 | 1, withHyphen = false) => {
      if (withHyphen) {
        commitLyric(activeLyric, true);
      }

      const nextSel =
        direction > 0 ? findNextNoteInStaff(score, sel) : findPrevNoteInStaff(score, sel);

      if (nextSel) {
        setSelection([nextSel]);
      } else {
        setIsLyricEditMode(false);
        canvasRef.current?.focus();
      }
    };

    const maxLineLen = activeLyric.split('\n').reduce((max, line) => Math.max(max, line.length), 0);
    const lineCount = activeLyric.split('\n').length;

    return (
      <>
        <textarea
          name="lyricSyllable"
          aria-label={t.lyrics}
          autoFocus
          enterKeyHint="next"
          value={activeLyric}
          onChange={(e) => {
            setActiveLyric(e.target.value);
            commitLyric(e.target.value);
          }}
          onBlur={() => setIsLyricEditMode(false)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              e.preventDefault();
              setIsLyricEditMode(false);
              canvasRef.current?.focus();
            } else if (e.key === 'Enter' && !e.shiftKey) {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.preventDefault();
              setIsLyricEditMode(false);
              canvasRef.current?.focus();
            } else if (
              (e.key === 'Enter' && e.shiftKey) ||
              e.key === 'Tab' ||
              e.key === ' ' ||
              e.key === '-'
            ) {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.preventDefault();
              stepLyricNote(e.key === 'Tab' && e.shiftKey ? -1 : 1, e.key === '-');
            }
          }}
          style={{
            position: 'absolute',
            top: lyricInputPosition.y,
            left: lyricInputPosition.x,
            transform: 'translate(-50%, 0)',
            width: `${Math.max(68, maxLineLen * (safeFontSize * 0.62) + 22)}px`,
            height: `${Math.max(safeFontSize * 1.6, (lineCount * 1.45 + 0.8) * safeFontSize)}px`,
            fontSize: `${safeFontSize}px`,
            fontFamily: layoutConfig.musicFont === 'Jazz' ? '"Patrick Hand", cursive' : 'serif',
            fontWeight: 'bold',
            textAlign: 'center',
            backgroundColor: theme === 'dark' ? '#1e293b' : 'rgba(255, 255, 255, 0.94)',
            border: '1px solid #33a854',
            borderRadius: '4px',
            outline: 'none',
            resize: 'none',
            overflow: 'hidden',
            zIndex: 1000,
          }}
        />
        {(hasTouch || penSeen) && (
          <TouchTextEntryBar
            mode="lyric"
            onHyphenNext={() => stepLyricNote(1, true)}
            onMelismaNext={() => stepLyricNote(1, false)}
            onPrevNote={() => stepLyricNote(-1, false)}
            onNextNote={() => stepLyricNote(1, false)}
            onDone={() => {
              setIsLyricEditMode(false);
              canvasRef.current?.focus();
            }}
          />
        )}
      </>
    );
  };

  const handleSelectAll = useCallback(() => {
    const hiddenSet = new Set(score.layoutConfig?.hiddenMovementIndices ?? []);
    const hiddenMeasureIndices = new Set<number>();

    if (hiddenSet.size > 0) {
      const allMvts = score.getMovements();

      allMvts.forEach((mvt) => {
        if (hiddenSet.has(mvt.index)) {
          for (let m = mvt.startMeasureIndex; m <= mvt.endMeasureIndex; m++) {
            hiddenMeasureIndices.add(m);
          }
        }
      });
    }

    const allStaves = score.getAllStaves();
    const newSel: NoteSelection[] = [];

    allStaves.forEach((s) => {
      s.staff.measures.forEach((msr, mIdx) => {
        if (hiddenMeasureIndices.has(mIdx)) return;

        if (msr && msr.voices) {
          msr.voices.forEach((v, vIdx) => {
            if (v && v.length > 0) {
              v.forEach((_, nIdx) => {
                newSel.push({
                  partIndex: s.partIndex,
                  staffIndex: s.staffIndex,
                  measureIndex: mIdx,
                  noteIndex: nIdx,
                  voiceIndex: vIdx,
                });
              });
            } else {
              newSel.push({
                partIndex: s.partIndex,
                staffIndex: s.staffIndex,
                measureIndex: mIdx,
                noteIndex: 0,
                voiceIndex: 0,
              });
            }
          });
        } else {
          newSel.push({
            partIndex: s.partIndex,
            staffIndex: s.staffIndex,
            measureIndex: mIdx,
            noteIndex: 0,
            voiceIndex: 0,
          });
        }
      });
    });
    setSelection(newSel);
    setIsFullMeasureSelection(true);
  }, [score, setSelection, setIsFullMeasureSelection]);

  const handleRepeatSelection = useCallback(() => {
    if (!isEditMode || !onUpdateScore || selection.length === 0) return;

    if (isMeasureLevelSelection(score, selection, isFullMeasureSelection)) {
      const copiedColumns = copyMeasureColumns(score, selection, isFullMeasureSelection);
      if (copiedColumns.length === 0) return;
      const sorted = sortSelection(selection);
      const maxMeasureIndex = Math.max(...selection.map((s) => s.measureIndex));
      const target: MusicalLocation = {
        ...sorted[0],
        measureIndex: maxMeasureIndex + 1,
      };
      const pasted = pasteMeasureColumns(score, copiedColumns, target);
      if (pasted.selection.length === 0) return;
      onUpdateScore(pasted.score);
      setSelection(pasted.selection);
      setIsFullMeasureSelection(true);
    } else {
      const copiedNotes = copySelectedNotes(score, selection);
      if (copiedNotes.length === 0) return;
      const sorted = sortSelection(selection);
      const lastSel = sorted[sorted.length - 1];

      const targetMeasureIndex = lastSel.measureIndex;
      const targetNoteIndex = lastSel.noteIndex + 1;

      const newScore = score.pasteNotes(
        lastSel.partIndex,
        lastSel.staffIndex,
        targetMeasureIndex,
        targetNoteIndex,
        copiedNotes,
      );

      const newSelection: NoteSelection[] = [];

      for (let i = 0; i < copiedNotes.length; i++) {
        newSelection.push({
          partIndex: lastSel.partIndex,
          staffIndex: lastSel.staffIndex,
          measureIndex: targetMeasureIndex,
          noteIndex: targetNoteIndex + i,
          voiceIndex: lastSel.voiceIndex || 0,
        });
      }

      onUpdateScore(newScore);
      setSelection(newSelection);
      setIsFullMeasureSelection(false);
    }
  }, [
    isEditMode,
    onUpdateScore,
    selection,
    score,
    isFullMeasureSelection,
    setSelection,
    setIsFullMeasureSelection,
  ]);

  // Keyboard handling
  /**
   * Enters a drum at the cursor — a letter on a drum staff, or a button of the drum palette.
   * With `addToChord` (⇧) it joins the note just entered instead, on the same beat. Returns
   * whether it did anything, so a caller can fall back when the cursor is not on a drum staff.
   */
  const enterDrumPiece = useCallback(
    (piece: KitPiece, addToChord: boolean): boolean => {
      if (!isEditMode || !onUpdateScore || selection.length !== 1) return false;
      const sel = selection[0];
      const pieces = kitPiecesForPart(score, sel.partIndex);
      if (!pieces) return false;

      const last = lastEnteredRef.current;
      const chordTarget = addToChord
        ? last && sameNotePosition(sel, last.cursor)
          ? last.entered
          : chordEntryTarget(score, sel)
        : null;
      const result = strikeDrum(score, sel, piece, pieces, {
        chordTarget,
        duration: toolState.duration as Duration,
        dotCount: toolState.dotCount,
        insertMode: !!toolState.isInsertMode,
        tieOverBarline: !layoutConfig.isFreeStyle,
      });
      if (!result) return false;
      audioPlayer?.playDrum(piece.unpitched);

      onUpdateScore(result.score);
      setIsFullMeasureSelection(false);
      setSelection([result.cursor]);
      lastEnteredRef.current = { entered: result.entered, cursor: result.cursor };
      return true;
    },
    [isEditMode, onUpdateScore, selection, score, audioPlayer, toolState, layoutConfig.isFreeStyle],
  );

  /** The drums of the part under the cursor, for the drum palette; undefined off a drum staff. */
  const drumPiecesAtCursor = useMemo(
    () =>
      isEditMode && selection.length > 0
        ? kitPiecesForPart(score, selection[0].partIndex)
        : undefined,
    [isEditMode, selection, score],
  );

  /**
   * Turns the printed drum key on or off. Turning it on takes the drum names in the editor's
   * language now, so the key prints in it wherever the score is opened — as a part name does.
   */
  const handleToggleDrumKey = useCallback(() => {
    if (!onUpdateScore) return;
    const on = !score.layoutConfig?.drumKey;
    const labels: Record<string, string> = {};

    if (on && drumPiecesAtCursor) {
      for (const piece of drumPiecesAtCursor) {
        const name = (t as unknown as Record<string, string>)[`drum${piece.unpitched}`];
        if (name) labels[String(piece.unpitched)] = name;
      }
    }

    onUpdateScore(
      score.withLayoutConfig({
        ...score.layoutConfig,
        drumKey: on || undefined,
        drumKeyLabels: on ? labels : score.layoutConfig?.drumKeyLabels,
      }),
    );
  }, [onUpdateScore, score, drumPiecesAtCursor, t]);

  const handleEnterDrumFromPalette = useCallback(
    (piece: KitPiece, addToChord: boolean) => {
      if (enterDrumPiece(piece, addToChord)) {
        trackNoteEntry('drum_pad', addToChord ? 'chord' : 'note');
      }
    },
    [enterDrumPiece],
  );

  useScoreKeyboardShortcuts({
    activeProfile,
    advancedPalette,
    applyBulkUpdate,
    audioPlayer,
    clipboardRef,
    currentPage,
    currentVisibleMeasure,
    deleteSelectedMarking,
    enterDrumPiece,
    entryTargetOverrideRef,
    fretDigitRef,
    handleAccidentalChange,
    handleAddLyrics,
    handleArticulationChange,
    handleBowingChange,
    handleCopy,
    handleCrossStaffMove,
    handleCrossStaffReset,
    handleCut,
    handleDeleteSelection,
    handleDottedChangeWithFeedback,
    handleFilterSelection,
    handleOpenQuickEntry,
    handleOrnamentChange,
    handlePaste,
    handlePasteAtSpeed,
    handlePlayInternal,
    handleRemoveRange,
    handleRepeatSelection,
    handleSelectAll,
    handleSelectSimilar,
    handleSlurChange,
    handleStartChordEntry,
    handleSwapClipboard,
    handleTieChange,
    handleTupletShortcut,
    hasNotationSelection,
    isConductorStage,
    isEditMode,
    isEngraveMode,
    isFullMeasureSelection,
    isPlaying,
    lastEnteredRef,
    layout,
    layoutConfig,
    moveCursorTo,
    onDownloadPDF,
    onPlay,
    onResetZoom,
    onStop,
    onUpdateScore,
    onZoomIn,
    onZoomOut,
    reportIfDurationRefused,
    requirePremium,
    score,
    scrollToMeasure,
    selectedMarking,
    selection,
    selectionAnchorRef,
    setActiveVoice,
    setGhostNote,
    setIsFullMeasureSelection,
    setIsGoToBarOpen,
    setIsKeyDialogOpen,
    setIsShortcutsDialogOpen,
    setIsTimeDialogOpen,
    setSelectedMarking,
    setSelectedRoadmap,
    setSelection,
    setToolState,
    singlePartIndex,
    toggleEngraveMode,
    toolState,
    viewMode,
  });

  const handleKeyboardNoteClick = (midi: number) => {
    const current = midiWorkingScoreRef.current ?? score;
    const defaultSel: NoteSelection = {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: currentVisibleMeasure,
      noteIndex: 0,
      voiceIndex: activeVoice,
    };
    const activeSel = selection[0] ?? defaultSel;
    const fifths = current.getKeySignatureAt(activeSel.measureIndex).fifths;

    let pitch = new Pitch(midi);
    const chromaticIdx = midi % 12;
    const isBlackKey = [1, 3, 6, 8, 10].includes(chromaticIdx);

    if (fifths < 0 && isBlackKey) {
      const flatSpellings: Record<number, { step: number; alter: number }> = {
        1: { step: 1, alter: -1 },
        3: { step: 2, alter: -1 },
        6: { step: 4, alter: -1 },
        8: { step: 5, alter: -1 },
        10: { step: 6, alter: -1 },
      };
      const s = flatSpellings[chromaticIdx];

      if (s) {
        pitch = new Pitch(midi, s.step, s.alter, Math.floor(midi / 12) - 1);
      }
    }

    const padPieces = kitPiecesForPart(current, activeSel.partIndex);
    const instrument = current.parts[activeSel.partIndex]?.instrument;

    if (padPieces) {
      audioPlayer?.playDrum(midi);
    } else {
      audioPlayer?.playPitch(pitch, undefined, instrument);
    }

    if (!isEditMode || !onUpdateScore) return;

    const now = performance.now();
    const simultaneous = now - lastMidiEntryAtRef.current < MIDI_CHORD_WINDOW_MS;
    lastMidiEntryAtRef.current = now;
    const stackInChord = keyboardChordMode || simultaneous;

    const commit = (next: Score, kind: 'note' | 'chord') => {
      midiWorkingScoreRef.current = next;
      onUpdateScore(next);
      trackNoteEntry('virtual_keyboard', kind);
    };

    if (padPieces) {
      const piece = drumForPad(padPieces, midi);
      if (!piece) return;
      const last = lastEnteredRef.current;
      const cursor = simultaneous && last ? last.cursor : activeSel;
      const chordTarget = keyboardChordMode
        ? activeSel
        : simultaneous && last
          ? last.entered
          : null;
      const result = strikeDrum(current, cursor, piece, padPieces, {
        chordTarget,
        duration: toolState.duration as Duration,
        dotCount: toolState.dotCount,
        insertMode: !!toolState.isInsertMode,
        tieOverBarline: !layoutConfig.isFreeStyle,
      });
      if (!result) return;
      commit(result.score, chordTarget ? 'chord' : 'note');
      setIsFullMeasureSelection(false);
      const nextCursor = keyboardChordMode ? result.entered : result.cursor;
      setSelection([nextCursor]);
      lastEnteredRef.current = { entered: result.entered, cursor: nextCursor };
      return;
    }

    const sharpOrder = [3, 0, 4, 1, 5, 2, 6];
    const flatOrder = [6, 2, 5, 1, 4, 0, 3];
    let alterInKey = 0;
    if (fifths > 0 && sharpOrder.slice(0, fifths).includes(pitch.step)) alterInKey = 1;
    else if (fifths < 0 && flatOrder.slice(0, -fifths).includes(pitch.step)) alterInKey = -1;

    let accidental: Accidental | undefined = undefined;

    if (pitch.alter !== alterInKey) {
      if (pitch.alter === 1) accidental = Accidental.Sharp;
      else if (pitch.alter === -1) accidental = Accidental.Flat;
      else if (pitch.alter === 0) accidental = Accidental.Natural;
      else if (pitch.alter === 2) accidental = Accidental.DoubleSharp;
      else if (pitch.alter === -2) accidental = Accidental.DoubleFlat;
      else if (pitch.alter === 3) accidental = Accidental.TripleSharp;
      else if (pitch.alter === -3) accidental = Accidental.TripleFlat;
    }

    const typed = new Note(
      toolState.duration as Duration,
      pitch,
      false,
      toolState.dotCount,
      accidental,
    )
      .withGrace(toolState.isGrace)
      .withCue(toolState.isCue)
      .withAccidentalDisplay(
        accidental && toolState.isCautionaryAccidental
          ? { cautionary: true, parenthesized: true }
          : undefined,
      )
      .withColor(toolState.color);

    // Multi-note selection without step entry: update pitch across selected notes
    if (selection.length > 1 && !simultaneous && !keyboardChordMode) {
      trackNoteEntry('virtual_keyboard', 'note');
      applyBulkUpdate((currScore, sel) => {
        const note = getNoteFromScore(currScore, sel);
        if (!note) return currScore;
        return currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          note.withRest(false).withPitch(pitch).withAccidental(accidental),
          sel.voiceIndex || 0,
        );
      });
      return;
    }

    const chordTarget = keyboardChordMode
      ? activeSel
      : simultaneous
        ? lastEnteredRef.current?.entered
        : undefined;
    const chordExisting = chordTarget ? getNoteFromScore(current, chordTarget) : null;

    if (stackInChord && chordTarget && chordExisting && !chordExisting.isRest) {
      if (chordExisting.notes.some((n) => n.pitch?.midiNumber === pitch.midiNumber)) return;
      const updated = updateNoteInScore(current, chordTarget, (n) =>
        n.withNotes([...n.notes, typed.withDuration(n.duration, n.dotCount)]),
      );
      commit(updated, 'chord');
      if (keyboardChordMode) {
        setIsFullMeasureSelection(false);
        setSelection([chordTarget]);
      }
      return;
    }

    const cursor =
      simultaneous && lastEnteredRef.current ? lastEnteredRef.current.cursor : activeSel;
    const target = getNoteFromScore(current, cursor);
    if (!target) return;

    let result: { score: Score; entered: NoteSelection; cursor: NoteSelection };

    if (target.isRest && !toolState.isInsertMode) {
      result = enterNote(
        current,
        cursor,
        new NoteSet([typed]),
        toolState.duration as Duration,
        toolState.dotCount,
        { tieOverBarline: !layoutConfig.isFreeStyle },
      );
    } else {
      const placed = toolState.isInsertMode
        ? current.insertNote(
            cursor.partIndex,
            cursor.staffIndex,
            cursor.measureIndex,
            cursor.noteIndex,
            new NoteSet([typed]),
            cursor.voiceIndex || 0,
            !layoutConfig.isFreeStyle,
          )
        : current.replaceNote(
            cursor.partIndex,
            cursor.staffIndex,
            cursor.measureIndex,
            cursor.noteIndex,
            new NoteSet([typed.withDuration(target.duration, target.dotCount)]),
            cursor.voiceIndex || 0,
          );
      const next = nextEntrySlot(placed, cursor);
      result = { score: next.score, entered: cursor, cursor: next.sel };
    }

    commit(result.score, 'note');
    setIsFullMeasureSelection(false);
    const nextCursor = keyboardChordMode ? result.entered : result.cursor;
    setSelection([nextCursor]);
    lastEnteredRef.current = { entered: result.entered, cursor: nextCursor };
  };

  const handleKeyboardEnterRest = () => {
    if (!isEditMode || !onUpdateScore) return;
    const cursor: NoteSelection = selection[0] ?? {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: currentVisibleMeasure,
      noteIndex: 0,
      voiceIndex: activeVoice,
    };
    const restNote = new NoteSet([
      new Note(toolState.duration as Duration, undefined, true, toolState.dotCount),
    ]);
    const result = enterNote(
      score,
      cursor,
      restNote,
      toolState.duration as Duration,
      toolState.dotCount,
      { tieOverBarline: !layoutConfig.isFreeStyle },
    );
    onUpdateScore(result.score);
    trackNoteEntry('virtual_keyboard', 'rest');
    setIsFullMeasureSelection(false);
    setSelection([result.cursor]);
    lastEnteredRef.current = null;
  };

  const handleKeyboardStepSelection = (direction: -1 | 1) => {
    const base: NoteSelection = selection[0] ?? {
      partIndex: 0,
      staffIndex: 0,
      measureIndex: currentVisibleMeasure,
      noteIndex: 0,
      voiceIndex: activeVoice,
    };
    const moved =
      direction > 0 ? findNextNoteInStaff(score, base) : findPrevNoteInStaff(score, base);

    if (moved) {
      setIsFullMeasureSelection(false);
      setSelection([moved]);
      playSelectedNote(score, moved, audioPlayer);
    }
  };

  const activeDockTarget: NoteSelection = useMemo(
    () =>
      selection[0] ?? {
        partIndex: 0,
        staffIndex: 0,
        measureIndex: currentVisibleMeasure,
        noteIndex: 0,
        voiceIndex: activeVoice,
      },
    [selection, currentVisibleMeasure, activeVoice],
  );

  const activeTabDockContext = useMemo(
    () => (isEditMode ? getTabContext(score, activeDockTarget) : null),
    [isEditMode, score, activeDockTarget],
  );

  const activeDrumDockPieces = useMemo(
    () => (isEditMode ? kitPiecesForPart(score, activeDockTarget.partIndex) : undefined),
    [isEditMode, score, activeDockTarget.partIndex],
  );

  useEffect(() => {
    if (!activeTabDockContext || selection.length === 0) return;
    const note = getNoteFromScore(score, selection[0]);
    if (!note || note.isRest) return;
    setSelectedTabString(
      clampString(currentString(note, selection[0]), activeTabDockContext.stringCount),
    );
  }, [activeTabDockContext, score, selection]);

  const activeTabFret = useMemo(() => {
    if (!activeTabDockContext || selection.length === 0) return undefined;
    const note = getNoteFromScore(score, selection[0]);
    if (!note || note.isRest) return undefined;
    const onString = note.notes.find((n) => n.string === selectedTabString);
    return onString?.fret;
  }, [activeTabDockContext, score, selection, selectedTabString]);

  const handleTabEnterFretOnString = (stringNumber: number, fret: number, addToChord: boolean) => {
    if (!isEditMode || !onUpdateScore || !activeTabDockContext) return;
    const clampedStr = clampString(stringNumber, activeTabDockContext.stringCount);
    setSelectedTabString(clampedStr);
    const openMidi = activeTabDockContext.tuning.strings[clampedStr - 1] ?? 64;
    const soundingPitch = new Pitch(openMidi + activeTabDockContext.capo + fret);
    audioPlayer?.playPitch(
      soundingPitch,
      undefined,
      score.parts[activeDockTarget.partIndex]?.instrument,
    );

    const targetSel = selection[0] ?? activeDockTarget;
    const existing = getNoteFromScore(score, targetSel);

    if (addToChord && existing && !existing.isRest) {
      const otherNotes = existing.notes.filter((n) => n.string !== clampedStr);
      const tabNote = new Note(existing.duration, soundingPitch, false, existing.dotCount).withTab(
        fret,
        clampedStr,
        activeTabDockContext.tuning,
        activeTabDockContext.capo,
      );
      const updatedSet = existing.withNotes([...otherNotes, tabNote]);
      const nextScore = score.replaceNote(
        targetSel.partIndex,
        targetSel.staffIndex,
        targetSel.measureIndex,
        targetSel.noteIndex,
        updatedSet,
        targetSel.voiceIndex || 0,
      );
      onUpdateScore(nextScore);
      trackNoteEntry('virtual_keyboard', 'chord');
      setSelection([targetSel]);
      return;
    }

    const tabNote = new Note(
      toolState.duration as Duration,
      soundingPitch,
      false,
      toolState.dotCount,
    ).withTab(fret, clampedStr, activeTabDockContext.tuning, activeTabDockContext.capo);
    const result = enterNote(
      score,
      targetSel,
      new NoteSet([tabNote]),
      toolState.duration as Duration,
      toolState.dotCount,
      { tieOverBarline: !layoutConfig.isFreeStyle },
    );
    onUpdateScore(result.score);
    trackNoteEntry('virtual_keyboard', 'note');
    setIsFullMeasureSelection(false);
    const nextCursor = addToChord ? result.entered : result.cursor;
    setSelection([nextCursor]);
    lastEnteredRef.current = { entered: result.entered, cursor: nextCursor };
  };

  const handleTabTypeFretDigit = (digit: number) => {
    if (!isEditMode || !onUpdateScore || !activeTabDockContext) return;
    const targetSel = selection[0] ?? activeDockTarget;
    const note = getNoteFromScore(score, targetSel);
    if (!note) return;

    const { fret, buffer } = accumulateFretDigit(digit, targetSel, fretDigitRef.current);
    fretDigitRef.current = buffer;
    const clampedStr = clampString(selectedTabString, activeTabDockContext.stringCount);
    const openMidi = activeTabDockContext.tuning.strings[clampedStr - 1] ?? 64;
    const soundingPitch = new Pitch(openMidi + activeTabDockContext.capo + fret);
    audioPlayer?.playPitch(soundingPitch, undefined, score.parts[targetSel.partIndex]?.instrument);

    const voiced = note.isRest ? note.withRest(false) : note;
    const nextScore = score.replaceNote(
      targetSel.partIndex,
      targetSel.staffIndex,
      targetSel.measureIndex,
      targetSel.noteIndex,
      voiced.withTab(
        fret,
        clampedStr,
        targetSel.pitchIndex,
        activeTabDockContext.tuning,
        activeTabDockContext.capo,
      ),
      targetSel.voiceIndex || 0,
    );
    onUpdateScore(nextScore);
    trackNoteEntry('virtual_keyboard', 'note');
    setIsFullMeasureSelection(false);
    setSelection([targetSel]);
  };

  const handleTabClearFret = () => {
    if (!isEditMode || !onUpdateScore || selection.length === 0) return;
    const targetSel = selection[0];
    const note = getNoteFromScore(score, targetSel);
    if (!note || note.isRest) return;
    fretDigitRef.current = null;
    onUpdateScore(
      score.replaceNote(
        targetSel.partIndex,
        targetSel.staffIndex,
        targetSel.measureIndex,
        targetSel.noteIndex,
        note.withRest(true),
        targetSel.voiceIndex || 0,
      ),
    );
  };

  const handleDrumPadDockHit = (piece: KitPiece, addToChord: boolean) => {
    if (!isEditMode || !onUpdateScore) return;
    if (selection.length === 1) {
      handleEnterDrumFromPalette(piece, addToChord);
      return;
    }

    const pieces = kitPiecesForPart(score, activeDockTarget.partIndex);
    if (!pieces) return;
    const result = strikeDrum(score, activeDockTarget, piece, pieces, {
      chordTarget: null,
      duration: toolState.duration as Duration,
      dotCount: toolState.dotCount,
      insertMode: !!toolState.isInsertMode,
      tieOverBarline: !layoutConfig.isFreeStyle,
    });
    if (!result) return;
    audioPlayer?.playDrum(piece.unpitched);
    onUpdateScore(result.score);
    trackNoteEntry('drum_pad', 'note');
    setIsFullMeasureSelection(false);
    setSelection([result.cursor]);
    lastEnteredRef.current = { entered: result.entered, cursor: result.cursor };
  };

  const selectedMidis = useMemo(() => {
    const midis: number[] = [];
    selection.forEach((sel) => {
      const note = getNoteFromScore(score, sel);

      if (note && !note.isRest && note.pitch) {
        midis.push(note.pitch.midiNumber);
      }
    });
    return midis;
  }, [selection, score]);

  const handleToggleKeyboard = () => {
    if (isLearningMode) return; // Enforce keyboard in learning mode
    setShowKeyboard((prev) => !prev);
  };

  const { orientation, toolbarProps, stableToolbarProps } = useScoreToolbarProps({
    scoreActions,
    activeSourcePdfUrl,
    activeViewId,
    activeVoice,
    assignment,
    assignmentSettings,
    audioPlayer,
    canSave,
    collapsePalette,
    conductorEnabled,
    currentHasMovement,
    currentPage,
    currentPageBreak,
    currentSystemBreak,
    currentVisibleMeasure,
    effectiveActionSelection,
    expressive,
    fingerDraws,
    handleAddLyrics,
    handleApplyInfill,
    handleChordify,
    handleCopy,
    handleCut,
    handleDeleteSelection,
    handleDottedChangeWithFeedback,
    handleFilterSelection,
    handleGenerateVocalGuide,
    handleOpenMovementDialog,
    handleOpenQuickEntry,
    handlePaste,
    handlePasteAtSpeed,
    handleRemoveRange,
    handleRepeatSelection,
    handleSelectAll,
    handleSelectSimilar,
    handleStartChordEntry,
    handleSwapClipboard,
    handleToggleEditingPanel,
    handleToggleFingerDraw,
    handleToggleKeyboard,
    handleToggleMovementsPanel,
    handleTranscribe,
    handleVoiceChange,
    humTranscribe,
    ignoreOctaves,
    instrumentSettings,
    isAdmin,
    isAnnotationMode,
    isConcertPitch,
    isConductorStage,
    isEditMode,
    isEditingPanelVisible,
    isEngraveMode,
    isFullMeasureSelection,
    isHumming,
    isLocked,
    isMetronome,
    isMidiActive,
    isMovementsPanelVisible,
    isPaused,
    isPhone,
    isPlaying,
    layout,
    layoutConfig,
    offerFingerDraw,
    onDownloadMIDI,
    onDownloadMP3,
    onDownloadMusicXML,
    onDownloadPDF,
    onDuplicateScore,
    onEditViews,
    onExpressiveChange,
    onInstruments,
    onLanguageChange,
    onOpenMixer,
    onPageSetup,
    onPause,
    onPlay,
    onPlaybackEngineChange,
    onPlaybackSpeedChange,
    onRedo,
    onResetZoom,
    onReverbLevelChange,
    onSave,
    onScoreLayout,
    onSelectOnlyPart,
    onSelectView,
    onSetShowSourcePdf,
    onStop,
    onToggleInsertMode,
    onToggleMetronome,
    onTogglePartVisibility,
    onTranspose,
    onTurnIn,
    onUndo,
    onUpdateScore,
    onViewModeChange,
    onZoomChange,
    onZoomIn,
    onZoomOut,
    openStaffTextDialog,
    pageTurner,
    playbackEngine,
    playbackSpeed,
    playbackTime,
    props,
    reportIfDurationRefused,
    reverbLevel,
    score,
    selectedMarking,
    selectedTranscribeStartMeasure,
    selection,
    setConductorEnabled,
    setCurrentPage,
    setHarmonizeFeedback,
    setIgnoreOctaves,
    setIsClefDialogOpen,
    setIsConcertPitch,
    setIsGoToBarOpen,
    setIsKeyDialogOpen,
    setIsLearningMode,
    setIsMidiActive,
    setIsPedalSettingsOpen,
    setIsPreparingLearningMode,
    setIsScoreInfoDialogOpen,
    setIsSelectionTransposeOpen,
    setIsShortcutsDialogOpen,
    setIsTempoDialogOpen,
    setIsTimeDialogOpen,
    setIsTupletDialogOpen,
    setIsUserGuideOpen,
    setIsWaterfallInstrumentsOpen,
    setSelection,
    setShowKeyboard,
    setTempoDialogTarget,
    setTextDialogState,
    setToolState,
    setWaitMode,
    showKeyboard,
    showSourcePdf,
    singlePartIndex,
    subscribePlaybackTime,
    toggleConductorStage,
    toggleEditMode,
    toggleEngraveMode,
    toolState,
    totalDuration,
    transcribe,
    tupletChangeRef,
    userTier,
    viewMode,
    views,
    waitMode,
    zoomLevel,
  });

  const quickActionContext = useMemo(
    () =>
      !isEditMode
        ? null
        : selectedMarking
          ? 'marking'
          : getQuickActionContext(score, selection, isFullMeasureSelection),
    [isEditMode, score, selection, isFullMeasureSelection, selectedMarking],
  );

  const quickActionAnchor = useMemo(
    () =>
      !quickActionContext
        ? null
        : selectedMarking
          ? computeMarkingAnchor(layout, selectedMarking, markingBoxesRef.current, measureToPageMap)
          : computeQuickActionAnchor(layout, selection, measureToPageMap),
    // `markingBoxesVersion` stands in for the boxes, which live in a ref the paint fills.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [quickActionContext, layout, selection, measureToPageMap, selectedMarking, markingBoxesVersion],
  );

  /** The value of a selected dynamic mark, which the panel offers to change. */
  const selectedDynamicValue =
    selectedMarking?.kind === 'dynamic'
      ? getNoteFromScore(score, selectedMarking.start)?.notes[0]?.dynamic
      : undefined;
  /** Where a selected keyboard dynamic would go if flipped. */
  const selectedDynamicFlip = selectedMarking ? dynamicFlip(score, selectedMarking) : null;

  /** The name the panel shows for a selected mark — "Crescendo", "Dynamic". */
  const markingTitle = useMemo(() => {
    if (!selectedMarking) return undefined;
    const { key, value } = describeMarking(score, selectedMarking);
    const labels = t as unknown as Record<string, string | undefined>;
    const name = labels[key] ?? key;
    // A dynamic's value is shown by the choices beside the name.
    if (!value || selectedMarking.kind === 'dynamic') return name;

    // An articulation, ornament or bowing is named by what it is — "Staccato", "Trill",
    // "Up Bow" — which the palette already translates, under its camel-cased name.
    if (['articulation', 'ornament', 'bowing'].includes(selectedMarking.kind)) {
      const camel = value.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
      return labels[value] ?? labels[camel] ?? name;
    }
    return `${name} · ${value}`;
  }, [selectedMarking, score, t]);

  // Hidden while the score is moving under the panel — during playback, while a
  // note is being dragged, and while a lyric is being typed — since in all three
  // the panel would either chase the selection or sit on top of the input.
  // Reviewing, a hovered bar shows no play button: it sat on the notes a teacher marks up.
  const reviewHoveredMeasure = isAnnotationMode ? null : hoveredMeasure;

  const review = useReview({
    canReview: (!!isAnnotationMode || isMarkupTask) && !isEditMode,
    annotations: allAnnotations,
    layout,
    selection,
    setSelection,
    measureToPageMap,
    callbacks: reviewCallbacks,
    changedMeasures: isAnnotationMode ? changedMeasures : null,
  });

  const [quickActionsPinned, setQuickActionsPinned] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('scorelabs_quick_actions_pinned') === '1';
    } catch {
      return false;
    }
  });
  const [quickActionsHidden, setQuickActionsHidden] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('scorelabs_quick_actions_hidden') === '1';
    } catch {
      return false;
    }
  });

  const handleToggleQuickActionsPinned = useCallback(() => {
    setQuickActionsPinned((prev) => {
      const next = !prev;

      try {
        window.localStorage.setItem('scorelabs_quick_actions_pinned', next ? '1' : '0');
      } catch {
        // Ignore storage errors in private mode.
      }
      return next;
    });
  }, []);

  const handleToggleQuickActionsHidden = useCallback(() => {
    setQuickActionsHidden((prev) => {
      const next = !prev;

      try {
        window.localStorage.setItem('scorelabs_quick_actions_hidden', next ? '1' : '0');
      } catch {
        // Ignore storage errors in private mode.
      }
      return next;
    });
  }, []);

  const showQuickActions =
    isEditingPanelVisible &&
    !quickActionsHidden &&
    !!quickActionContext &&
    !!quickActionAnchor &&
    !isAnyPlaybackActive &&
    !isDraggingNote &&
    // A mark being dragged has somewhere else to be; a mark only clicked keeps its panel.
    !markingDropPreview &&
    !isLyricEditMode;

  const handleEnharmonicAction = () => {
    if (selection.length > 0) {
      applyBulkUpdate((currScore, sel) => {
        return updateNoteInScore(currScore, sel, (n, pitchIndex) => n.toggleEnharmonic(pitchIndex));
      });
    }
  };

  const handleOctaveShiftAction = (semitones: number) => {
    if (selection.length > 0) {
      applyBulkUpdate((currScore, sel) => {
        const note = getNoteFromScore(currScore, sel);
        if (!note || note.isRest) return currScore;
        const staff = currScore.parts[sel.partIndex]?.staves[sel.staffIndex];
        if (!staff) return currScore;

        if (staff.clef === Clef.Tab) {
          const context = getTabContext(currScore, sel);
          if (!context) return currScore;
          const targetIndex = sel.pitchIndex ?? 0;
          const targetNote = note.notes[targetIndex];
          const moved = note.transpose(semitones, sel.pitchIndex);
          return currScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            moved.withTabFromPitch(context.tuning, context.capo, targetNote?.fret),
            sel.voiceIndex || 0,
          );
        }

        const moved = note.transpose(semitones, sel.pitchIndex);
        return currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          moved,
          sel.voiceIndex || 0,
        );
      });
    }
  };

  const handleStepPitch = (direction: 1 | -1) => {
    if (!isEditMode || isEngraveMode) return;
    const typedEntry = lastEnteredRef.current;
    const targets =
      typedEntry &&
      selection.length === 1 &&
      sameNotePosition(selection[0], typedEntry.cursor) &&
      getNoteFromScore(score, typedEntry.entered)?.isRest === false
        ? [typedEntry.entered]
        : selection;
    if (targets.length === 0) return;

    const drumPart = kitPiecesForPart(score, targets[0].partIndex);

    if (drumPart) {
      let stepped = score;
      let heard: number | undefined;

      for (const sel of targets) {
        const pieces = kitPiecesForPart(stepped, sel.partIndex);
        const note = getNoteFromScore(stepped, sel);
        const moved =
          pieces && note && stepDrum(note, pieces, direction > 0 ? 'up' : 'down', sel.pitchIndex);
        if (!moved) continue;
        stepped = stepped.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          moved,
          sel.voiceIndex || 0,
        );
        heard = moved.notes[sel.pitchIndex ?? 0]?.unpitched;
      }
      if (stepped !== score) {
        onUpdateScore?.(stepped);
        if (heard !== undefined) audioPlayer?.playDrum(heard);
      }
      return;
    }

    let next = score;
    let lastSoundPitch: { pitch: Pitch; partIndex: number } | null = null;

    for (const sel of targets) {
      const note = getNoteFromScore(next, sel);
      if (!note || note.isRest) continue;
      const staff = next.parts[sel.partIndex]?.staves[sel.staffIndex];
      if (!staff) continue;

      let moved: NoteSet;

      if (staff.clef === Clef.Tab) {
        const context = getTabContext(next, sel);
        if (!context) continue;
        const targetIndex = sel.pitchIndex ?? 0;
        const targetNote = note.notes[targetIndex];
        moved = note
          .transposeDiatonic(direction, sel.pitchIndex)
          .withTabFromPitch(context.tuning, context.capo, targetNote?.fret);
      } else {
        moved = note.transposeDiatonic(direction, sel.pitchIndex);
      }
      next = next.replaceNote(
        sel.partIndex,
        sel.staffIndex,
        sel.measureIndex,
        sel.noteIndex,
        moved,
        sel.voiceIndex || 0,
      );
      const heardPitch = moved.notes[sel.pitchIndex ?? 0]?.pitch;
      if (heardPitch) lastSoundPitch = { pitch: heardPitch, partIndex: sel.partIndex };
    }

    if (next !== score) {
      onUpdateScore?.(next);
      if (audioPlayer && lastSoundPitch) {
        audioPlayer.playPitch(
          lastSoundPitch.pitch,
          undefined,
          next.parts[lastSoundPitch.partIndex]?.instrument,
        );
      }
    }
  };

  // Recompute whenever `clipboardVersion` bumps so Paste activates immediately after Copy/Cut.
  const hasClipboardContent = useMemo(
    () =>
      clipboardRef.current !== null &&
      (clipboardRef.current.type === 'notes'
        ? clipboardRef.current.notes.length > 0
        : clipboardRef.current.measures.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clipboardVersion],
  );

  // Rebuilt each render on purpose: toolbarProps itself is, so memoising here
  // would only add a dependency that never holds.
  const quickActionCallbacks = {
    onUndo,
    canUndo: canUndo ?? Boolean(onUndo),
    onPitchUp: () => handleStepPitch(1),
    onPitchDown: () => handleStepPitch(-1),
    onOctaveShift: handleOctaveShiftAction,
    onEnharmonic: handleEnharmonicAction,
    onIncreaseDuration: toolbarProps.onIncreaseDuration,
    onDecreaseDuration: toolbarProps.onDecreaseDuration,
    onDottedChange: toolbarProps.onDottedChange,
    onAccidentalChange: toolbarProps.onAccidentalChange,
    onTieChange: toolbarProps.onTieChange,
    onRestModeChange: toolbarProps.onRestModeChange,
    onSlurChange: toolbarProps.onSlurChange,
    onAddChordSymbol: toolbarProps.onAddChordSymbol,
    onAddLyrics: toolbarProps.onAddLyrics,
    onOpenTupletDialog: toolbarProps.onOpenTupletDialog,
    onTranspose: toolbarProps.onTranspose,
    onCopy: toolbarProps.onCopy,
    onPaste: toolbarProps.onPaste,
    onRepeatSelection: toolbarProps.onRepeatSelection,
    onAddMeasureBefore: toolbarProps.onAddMeasureBefore,
    onAddMeasureAfter: toolbarProps.onAddMeasureAfter,
    onRemoveMeasure: toolbarProps.onRemoveMeasure,
    onChordify: toolbarProps.onChordify,
    onHarmonize: toolbarProps.onApplyInfill,
    onEdit:
      selectedMarking && ['staffText', 'chordSymbol', 'tempo'].includes(selectedMarking.kind)
        ? () => openMarkingEditor(selectedMarking)
        : undefined,
    onFlip:
      selectedMarking && selectedDynamicFlip && onUpdateScore
        ? () => {
            const next = flipDynamic(score, selectedMarking);
            if (next) onUpdateScore(next);
          }
        : undefined,
    onDelete:
      selectedMarking && !canDeleteMarking(selectedMarking) ? undefined : toolbarProps.onDelete,
    onMore: () => {
      const tabId =
        quickActionContext === 'measures'
          ? 'measures'
          : quickActionContext === 'note' || quickActionContext === 'range'
            ? 'articulations'
            : 'note';
      window.dispatchEvent(new CustomEvent('scorelabs:open-palette-tab', { detail: { tabId } }));
    },
  };

  const handleToggleFermataAction = () => {
    const current = toolState.fermataShape;
    handleFermataShapeChange(current ? null : 'normal');
  };

  const handleSelectMeasureAction = (measureIndex: number) => {
    const found: NoteSelection = {
      partIndex: 0,
      staffIndex: 0,
      measureIndex,
      noteIndex: 0,
      voiceIndex: 0,
    };
    setSelection([found]);
    setIsFullMeasureSelection(true);
    selectMarking(null);
  };

  const contextMenuActions: ScoreContextMenuActions = {
    onPlay: handlePlayInternal,
    onPause,
    isPlaying: isAnyPlaybackActive,
    isEditMode,
    onToggleEditMode: toggleEditMode,
    onDurationChange: toolbarProps.onDurationChange,
    onDottedChange: toolbarProps.onDottedChange,
    dotCount: toolState.dotCount || 0,
    onRestModeChange: toolbarProps.onRestModeChange,
    onOpenTupletDialog: toolbarProps.onOpenTupletDialog,
    onAccidentalChange: toolbarProps.onAccidentalChange,
    onEnharmonic: handleEnharmonicAction,
    onOctaveShift: handleOctaveShiftAction,
    onTranspose: toolbarProps.onTranspose,
    onArticulationChange: toolbarProps.onArticulationChange,
    onFermataChange: handleToggleFermataAction,
    onDynamicChange: toolbarProps.onDynamicChange,
    onVoiceChange: toolbarProps.onVoiceChange,
    activeVoice,
    onStemDirectionChange: toolbarProps.onStemDirectionChange as (
      dir: 'up' | 'down' | null,
    ) => void,
    selectedStemDirection: toolState.stemDirection,
    onTieChange: toolbarProps.onTieChange,
    isTied: toolState.tie,
    onSlurChange: toolbarProps.onSlurChange,
    isSlurred: toolState.isSlurred,
    onAddChordSymbol: toolbarProps.onAddChordSymbol,
    onAddLyrics: toolbarProps.onAddLyrics,
    onCut: toolbarProps.onCut,
    onCopy: toolbarProps.onCopy,
    onPaste: toolbarProps.onPaste,
    onPasteHalf: toolbarProps.onPasteHalfDuration,
    onPasteDouble: toolbarProps.onPasteDoubleDuration,
    onSwapClipboard: toolbarProps.onSwapWithClipboard,
    hasClipboardContent,
    onDelete: toolbarProps.onDelete,
    onRepeatSelection: toolbarProps.onRepeatSelection,
    onSelectAll: toolbarProps.onSelectAll,
    onAddMeasureBefore: toolbarProps.onAddMeasureBefore,
    onAddMeasureAfter: toolbarProps.onAddMeasureAfter,
    onRemoveMeasure: toolbarProps.onRemoveMeasure,
    onAddTimeSignature: toolbarProps.onAddTimeSignature,
    onAddKeySignature: toolbarProps.onAddKeySignature,
    onAddClef: toolbarProps.onAddClef,
    onAddTempo: toolbarProps.onAddTempo,
    onSetBarlineStyle: toolbarProps.onSetBarlineStyle,
    onSelectMeasure: handleSelectMeasureAction,
    onHarmonize: toolbarProps.onApplyInfill,
    onChordify: toolbarProps.onChordify,
    onEditMarking:
      selectedMarking && ['staffText', 'chordSymbol', 'tempo'].includes(selectedMarking.kind)
        ? () => openMarkingEditor(selectedMarking)
        : undefined,
    canEditMarking: Boolean(
      selectedMarking && ['staffText', 'chordSymbol', 'tempo'].includes(selectedMarking.kind),
    ),
    onDeleteMarking:
      selectedMarking && !canDeleteMarking(selectedMarking) ? undefined : toolbarProps.onDelete,
    onScoreInfo: toolbarProps.onScoreInfo,
    onInstruments: toolbarProps.onInstruments,
    onPageSetup: toolbarProps.onPageSetup,
    onScoreLayout: toolbarProps.onScoreLayout,
    onZoomIn,
    onZoomOut,
    onResetZoom,
  };

  const renderEditingQuickActionsPanel = (pageWidth: number, pinned: boolean) => {
    if (!showQuickActions || !quickActionContext || !quickActionAnchor) return null;
    return (
      <QuickActionsPanel
        context={quickActionContext}
        anchor={quickActionAnchor}
        pageWidth={pageWidth}
        zoomLevel={zoomLevel}
        isTouchMode={hasTouch || penSeen}
        hasClipboard={hasClipboardContent}
        dotCount={toolState.dotCount || 0}
        isTied={toolState.tie}
        isSlurred={toolState.isSlurred}
        isPremiumUser={hasPremiumAccess}
        onUpgrade={onUpgrade}
        actions={quickActionCallbacks}
        title={markingTitle}
        deleteLabel={
          selectedMarking && !canDeleteMarking(selectedMarking)
            ? t.markingScoreTempoLocked
            : undefined
        }
        flipLabel={
          selectedDynamicFlip?.label === 'above'
            ? t.markingDynamicAbove
            : selectedDynamicFlip?.label === 'below'
              ? t.markingDynamicBelow
              : t.markingDynamicBetween
        }
        dynamicChoices={
          selectedDynamicValue
            ? {
                current: selectedDynamicValue,
                options: neighbouringDynamics(selectedDynamicValue),
                onPick: (value) => toolbarProps.onDynamicChange?.(value),
              }
            : undefined
        }
        isPinned={pinned}
        onTogglePin={handleToggleQuickActionsPinned}
        onHide={handleToggleQuickActionsHidden}
      />
    );
  };

  /** Renders the panel on the page that owns the anchor, or nothing elsewhere. */
  const renderQuickActions = (pageIndex: number): React.JSX.Element | null => {
    // Reviewing a submission, the panel offers the review's actions instead of editing ones.
    if (review.panelProps && !isAnyPlaybackActive) {
      if (review.panelProps.anchor.pageIndex !== pageIndex) return null;
      return (
        <QuickActionsPanel
          context={review.panelProps.context}
          anchor={review.panelProps.anchor}
          pageWidth={layout?.pages[pageIndex]?.width ?? 0}
          zoomLevel={zoomLevel}
          actions={review.panelProps.actions}
          colorChoices={review.panelProps.colorChoices}
          reviewState={review.panelProps.reviewState}
          title={review.panelProps.title}
        />
      );
    }
    if (quickActionsPinned) return null;
    if (!showQuickActions || !quickActionContext || !quickActionAnchor) return null;
    if (quickActionAnchor.pageIndex !== pageIndex) return null;

    return renderEditingQuickActionsPanel(layout?.pages[pageIndex]?.width ?? 0, false);
  };

  /** Renders the docked Quick Actions bar above the score when pinned. */
  const renderPinnedQuickActions = (): React.JSX.Element | null => {
    if (!quickActionsPinned || review.panelProps) return null;
    return renderEditingQuickActionsPanel(layout?.pages[0]?.width ?? 0, true);
  };

  const handleConductorUpdate = useCallback(
    (update: { bpm: number | null; confidence: number; status: ConductorStatus }) => {
      if (!update.bpm || !onPlaybackSpeedChange) return;
      const baseBpm = score.bpm || 120;
      const targetSpeed = Math.round((update.bpm / baseBpm) * 100);
      const clampedSpeed = Math.max(10, Math.min(200, targetSpeed));

      const shouldApplyNow = !isPlaying;

      if (shouldApplyNow) {
        if (Math.abs(clampedSpeed - playbackSpeed) >= 1) {
          onPlaybackSpeedChange(clampedSpeed);
        }
        return;
      }

      if (!audioPlayer || update.confidence < 0.2) return;
      if (Math.abs(clampedSpeed - playbackSpeed) < 1) return;

      pendingConductorSpeedRef.current = clampedSpeed;

      if (pendingConductorTimeoutRef.current) {
        window.clearTimeout(pendingConductorTimeoutRef.current);
        pendingConductorTimeoutRef.current = null;
      }

      const timings = audioPlayer.getMeasureTimings();
      const currentTime = audioPlayer.getCurrentTime();
      const nextTiming = timings.find((t) => t.startTime > currentTime);

      if (!nextTiming) {
        // No upcoming measure boundary; apply immediately.
        if (Math.abs(clampedSpeed - playbackSpeed) >= 1) {
          onPlaybackSpeedChange(clampedSpeed);
        }

        const now = performance.now();

        if (now - lastRetuneRef.current > 200) {
          lastRetuneRef.current = now;
          audioPlayer.retimePlayback(score, clampedSpeed, isMetronome || false);
        }
        return;
      }

      const delayMs = Math.max(0, (nextTiming.startTime - currentTime) * 1000);
      pendingConductorTimeoutRef.current = window.setTimeout(() => {
        const pendingSpeed = pendingConductorSpeedRef.current;
        pendingConductorTimeoutRef.current = null;
        if (!pendingSpeed) return;
        if (Math.abs(pendingSpeed - playbackSpeed) >= 1) {
          onPlaybackSpeedChange(pendingSpeed);
        }
        audioPlayer.retimePlayback(score, pendingSpeed, isMetronome || false);
      }, delayMs);
    },
    [audioPlayer, isPlaying, isMetronome, onPlaybackSpeedChange, playbackSpeed, score],
  );

  useEffect(() => {
    return () => {
      if (pendingConductorTimeoutRef.current) {
        window.clearTimeout(pendingConductorTimeoutRef.current);
      }
    };
  }, []);

  // Pen note entry: a stylus writes on the page in edit mode. Everything else it does — a tap
  // to select, a finger to scroll — goes on working as before.
  const penEnabled = isEditMode && !isEngraveMode && !review.active && !isAnyPlaybackActive;
  const inkUndoHandlersRef = useRef<Map<number, () => boolean>>(new Map());

  const handleStylusUndo = useCallback(() => {
    for (const undoInk of inkUndoHandlersRef.current.values()) {
      if (undoInk()) return;
    }
    onUndo?.();
  }, [onUndo]);

  useEffect(() => {
    const toggleEraser = () => {
      setPenSeen(true);
      setPenInputMode((prev) => (prev === 'erase' ? 'write' : 'erase'));
    };

    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'SCORELABS_PENCIL_TOGGLE_ERASER') toggleEraser();
    };
    window.addEventListener('scorelabs:pencil-toggle-eraser', toggleEraser);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('scorelabs:pencil-toggle-eraser', toggleEraser);
      window.removeEventListener('message', onMessage);
    };
  }, []);

  const handlePenWrite = useCallback(
    (write: PenWrite) => {
      let nextScore = write.score;

      // Auto-append empty measures when writing near the end of the score so the composer never
      // hits a dead end mid-phrase (like StaffPad).
      if (
        (write.notes > 0 || write.chords > 0 || write.rests > 0) &&
        write.measureIndex !== undefined
      ) {
        const totalMeasures = nextScore.parts[0]?.staves[0]?.measures.length ?? 0;

        if (totalMeasures > 0 && write.measureIndex >= totalMeasures - 2) {
          for (let i = 0; i < 4; i++) {
            nextScore = nextScore.addMeasureAtTheEnd();
          }
        }
      }

      onUpdateScore?.(nextScore);
      if (write.cursor) setSelection([write.cursor]);
      lastEnteredRef.current = null;

      // Immediate audio feedback for newly committed pen notes/chords.
      if (
        write.previewPitches &&
        write.previewPitches.length > 0 &&
        write.partIndex !== undefined
      ) {
        const instrument = nextScore.parts[write.partIndex]?.instrument;

        for (const pitch of write.previewPitches) {
          audioPlayer?.playPitch(pitch, undefined, instrument);
        }
      }

      trackNoteEntry('pen', 'note', write.notes);
      trackNoteEntry('pen', 'rest', write.rests);
      trackNoteEntry('pen', 'chord', write.chords);
      if (write.erased) trackEditorAction('penScratchOut', 'pen');
      if (write.ties) trackEditorAction('penTie', 'pen');
      if (write.marks) trackEditorAction('penMark', 'pen', { count: write.marks });
      if (write.alternative) trackEditorAction('penAlternative', 'pen');
    },
    [onUpdateScore, audioPlayer],
  );

  const canStylusBypassInkAt = useCallback(
    (x: number, y: number, pIdx: number): boolean => {
      if (!selectedMarking) return false;
      const handles = getSpanHandles(pIdx);
      const reach = Math.max(12, layoutConfig.staffLineSpacing * 1.4);

      if (
        handles &&
        ((handles.start &&
          Math.abs(x - handles.start.x) < reach &&
          Math.abs(y - handles.start.y) < reach) ||
          (handles.end &&
            Math.abs(x - handles.end.x) < reach &&
            Math.abs(y - handles.end.y) < reach))
      ) {
        return true;
      }
      return isOnSpanGuide(x, y, pIdx);
    },
    [selectedMarking, getSpanHandles, layoutConfig.staffLineSpacing, isOnSpanGuide],
  );

  const hasStylusDraggableNoteAt = useCallback(
    (x: number, y: number, pIdx: number): boolean => {
      const hit = findNoteAt(x, y, pIdx, 16);
      if (!hit) return false;
      const ns = getNoteFromScore(score, hit);
      return Boolean(ns && !ns.isRest);
    },
    [findNoteAt, score],
  );

  const renderPageTouchAndPenOverlays = (pIdx: number, scale: number): React.JSX.Element | null => {
    if (!layout) return null;
    const draggedPageIdx = draggedNote ? measureToPageMap.get(draggedNote.measureIndex) : undefined;
    const showPitchFeedback =
      isDraggingNote &&
      draggedNotePitch &&
      dragCurrent &&
      !dropTarget &&
      (draggedPageIdx === pIdx || (draggedPageIdx === undefined && pIdx === currentPage));

    return (
      <>
        {penEnabled && (
          <Suspense fallback={null}>
            <PenOverlay
              layout={layout}
              pageIndex={pIdx}
              score={score}
              voiceIndex={activeVoice}
              enabled={penEnabled}
              selectOnly={penSeen && penInputMode === 'select'}
              eraseOnly={penSeen && penInputMode === 'erase'}
              scale={scale}
              drawWithAnyPointer={fingerDraws}
              canBypassInkAt={(x, y) => canStylusBypassInkAt(x, y, pIdx)}
              hasDraggableNoteAt={(x, y) => hasStylusDraggableNoteAt(x, y, pIdx)}
              hasGhostNote={ghostNote !== null}
              onPenSeen={handlePenSeen}
              onRegisterInkUndo={(fn) => {
                if (fn) inkUndoHandlersRef.current.set(pIdx, fn);
                else inkUndoHandlersRef.current.delete(pIdx);
              }}
              onWrite={handlePenWrite}
            />
          </Suspense>
        )}
        <SelectionHandlesOverlay
          score={score}
          layout={layout}
          pageIndex={pIdx}
          scale={scale}
          zoomLevel={zoomLevel}
          staffLineSpacing={layoutConfig.staffLineSpacing}
          enabled={
            isEditMode &&
            !isEngraveMode &&
            !isAnyPlaybackActive &&
            !isDraggingNote &&
            (hasTouch || penSeen) &&
            // A stylus writing sits right where the handles would: above and below the cursor.
            !(penSeen && penInputMode === 'write' && activePointerType === 'pen') &&
            selection.length > 0
          }
          selection={selection}
          isFullMeasureSelection={isFullMeasureSelection}
          setSelection={setSelection}
          setIsFullMeasureSelection={setIsFullMeasureSelection}
          pitchFeedback={
            touchScrubState && touchScrubState.pageIndex === pIdx
              ? {
                  pitch: touchScrubState.pitch,
                  x: touchScrubState.x,
                  y: touchScrubState.y,
                  pointerType: 'touch',
                }
              : showPitchFeedback && draggedNotePitch && dragCurrent
                ? {
                    pitch: draggedNotePitch,
                    x: dragCurrent.x,
                    y: dragCurrent.y,
                    pointerType: activePointerType,
                  }
                : null
          }
        />
      </>
    );
  };

  return (
    <Box
      ref={setEditorRootEl}
      sx={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        height: fillContainer ? '100%' : '100vh',
        // The visible screen, not the one behind the browser bar (see App).
        ...(fillContainer ? {} : { '@supports (height: 100dvh)': { height: '100dvh' } }),
        minHeight: 0,
        overflow: 'hidden',
        bgcolor: 'background.default',
        // One finger scrolls; a pinch is the score's own zoom (useTouchNavigation), never the page's.
        touchAction: 'pan-x pan-y',
        // A tap on the score flashed the whole clickable area blue on touch browsers.
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      {/* ── Pinned MuseScore-style Note Input Strip (desktop edit mode) ───────────── */}
      {!testMode &&
        !hideToolbar &&
        orientation === 'vertical' &&
        isEditMode &&
        score?.layoutConfig?.scoreType !== 'kids' &&
        showNoteInputStrip && (
          <NoteInputStrip
            toolbarProps={stableToolbarProps as never}
            isPremium={hasPremiumAccess}
            onPremiumAction={(action, feature) => requirePremium(feature, action)}
          />
        )}

      <Box
        sx={{
          display: 'flex',
          flex: 1,
          flexDirection: orientation === 'vertical' ? 'row' : 'column',
          overflow: 'hidden',
        }}
      >
        {/* ── Palette Holder (Horizontal strip or Vertical sidebar) ──────────────── */}
        {!testMode && !hideToolbar && (
          <Box
            sx={{
              ...(orientation === 'vertical'
                ? {
                    height: '100%',
                    flexShrink: 0,
                    zIndex: 1100,
                    bgcolor: 'background.paper',
                    display: 'flex',
                    alignItems: 'stretch',
                    borderRight: '1px solid',
                    borderColor: 'divider',
                  }
                : {
                    width: '100%',
                    position: 'sticky',
                    top: 0,
                    zIndex: 1100,
                    bgcolor: 'background.paper',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    boxShadow:
                      '0 10px 15px -3px rgb(0 0 0 / 0.07), 0 4px 6px -4px rgb(0 0 0 / 0.05)',
                  }),
            }}
          >
            <NoteInputToolbar
              showPlayButton={showPlayButton}
              showMidiButton={showMidiButton}
              {...stableToolbarProps}
              orientation={orientation}
              audioPlayer={audioPlayer}
              score={score}
              drumPieces={drumPiecesAtCursor}
              onEnterDrum={handleEnterDrumFromPalette}
              drumKeyOn={!!score.layoutConfig?.drumKey}
              onToggleDrumKey={handleToggleDrumKey}
              quickActionsHidden={quickActionsHidden}
              onToggleQuickActionsHidden={handleToggleQuickActionsHidden}
              sx={
                orientation === 'horizontal' && roomForFullScreen
                  ? HORIZONTAL_TOOLBAR_FULLSCREEN_SX
                  : undefined
              }
            />
          </Box>
        )}

        {/* Main Area: Split layout for PDF Panel and Main Content Area */}
        <Box
          ref={splitContainerRef}
          sx={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection:
              prefersStackedPdf && activeSourcePdfUrl && showSourcePdf ? 'column' : 'row',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {activeSourcePdfUrl && showSourcePdf && (
            <Box
              sx={{
                flexShrink: 0,
                width: prefersStackedPdf ? '100%' : `${pdfPanelWidth}%`,
                height: prefersStackedPdf ? 'min(42vh, 420px)' : '100%',
                minHeight: prefersStackedPdf ? 200 : 0,
                minWidth: prefersStackedPdf ? 0 : 260,
                maxWidth: prefersStackedPdf ? '100%' : '55%',
              }}
            >
              <SourcePdfPanel
                pdfUrl={activeSourcePdfUrl}
                onHide={() => onSetShowSourcePdf?.(false)}
                onLoadError={handleSourcePdfLoadError}
                highlight={sourcePdfHighlight}
                measureSources={importSources}
                onSelectMeasure={selectBar}
              />
            </Box>
          )}

          {activeSourcePdfUrl && showSourcePdf && !prefersStackedPdf && (
            <Box
              role="separator"
              aria-label={t.resizePdfPanel}
              onMouseDown={() => setIsResizingPdf(true)}
              sx={{
                width: 6,
                flexShrink: 0,
                cursor: 'col-resize',
                position: 'relative',
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  top: '12%',
                  bottom: '12%',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: 3,
                  borderRadius: 4,
                  bgcolor: 'primary.main',
                  opacity: isResizingPdf ? 1 : 0.35,
                },
              }}
            />
          )}

          {activeSourcePdfUrl && showSourcePdf && prefersStackedPdf && (
            <Box
              sx={{
                height: 4,
                flexShrink: 0,
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(148,163,184,0.15)'
                    : 'rgba(148,163,184,0.25)',
              }}
            />
          )}

          {/* Main Content Area */}
          <Box
            sx={{
              flex: 1,
              position: 'relative',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {isEditMode && onUpdateScore && !isConductorStage && pdfImport && (
              <ImportReviewBar
                score={score}
                selectedBar={selectedBar}
                selectedPartIndex={selection[0]?.partIndex ?? 0}
                selectedStaffIndex={selection[0]?.staffIndex ?? 0}
                sourceAudioUrl={sourceAudioUrl}
                onSelectBar={selectBar}
                onUpdateScore={onUpdateScore}
              />
            )}
            {score.parts.length > 1 && onSelectView && !isConductorStage && (
              <Box
                role="tablist"
                aria-label={t.allParts || 'Parts'}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                  px: 1.5,
                  py: 0.5,
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                  overflowX: 'auto',
                  flexShrink: 0,
                  zIndex: 990,
                  '&::-webkit-scrollbar': { height: 4 },
                }}
              >
                {(() => {
                  const partLabels = formatPartLabels(score.parts, t.part || 'Part');
                  const labelByPartId = new Map<string, string>(
                    score.parts.map((p, i) => [p.id, partLabels[i]]),
                  );
                  return score.getViews().map((view) => {
                    const currentViewId = activeViewId ?? 'score';
                    const isSelected = view.id === currentViewId;
                    const label =
                      view.kind === 'score'
                        ? t.fullScore || 'Full Score'
                        : labelByPartId.get(view.id) || view.name;
                    return (
                      <Box
                        key={view.id}
                        component="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => onSelectView(view.id)}
                        sx={{
                          border: '1px solid',
                          borderColor: isSelected ? 'primary.main' : 'divider',
                          bgcolor: isSelected ? 'primary.main' : 'transparent',
                          color: isSelected ? 'primary.contrastText' : 'text.secondary',
                          borderRadius: '999px',
                          px: 1.25,
                          py: 0.25,
                          fontSize: '0.75rem',
                          fontWeight: isSelected ? 600 : 500,
                          lineHeight: 1.4,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          transition: 'all 0.15s ease',
                          '&:hover': {
                            borderColor: 'primary.main',
                            color: isSelected ? 'primary.contrastText' : 'text.primary',
                          },
                        }}
                      >
                        {label}
                      </Box>
                    );
                  });
                })()}
              </Box>
            )}
            {orientation === 'vertical' && isAnyPlaybackActive && (
              <Box
                sx={{
                  height: 44,
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                  zIndex: 1000,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <PlaybackTimeline
                  currentTime={playbackTime}
                  subscribePlaybackTime={subscribePlaybackTime}
                  duration={totalDuration || audioPlayer?.getTotalDuration() || 0}
                  onSeek={(t) => audioPlayer?.seek(t)}
                  trackedNotes={audioPlayer?.getTrackedNotes() ?? []}
                />
              </Box>
            )}
            {conductorEnabled && (
              <Box
                sx={{
                  position: 'absolute',
                  top: 16,
                  right: 16,
                  zIndex: 1200,
                }}
              >
                <Suspense fallback={null}>
                  <ConductorModePanel
                    enabled={conductorEnabled}
                    pattern={conductorPattern}
                    onPatternChange={setConductorPattern}
                    onUpdate={handleConductorUpdate}
                    onClose={() => setConductorEnabled(false)}
                    scoreBpm={score.bpm}
                    playbackSpeed={playbackSpeed}
                    isPlaying={isPlaying ?? false}
                    onPlay={handlePlayPause}
                  />
                </Suspense>
              </Box>
            )}
            {isConductorStage && (
              <Suspense fallback={null}>
                <ConductorStageView
                  score={viewScore}
                  audioPlayer={audioPlayer}
                  currentTime={playbackTime}
                  isPlaying={isPlaying ?? false}
                  onPlayPause={handlePlayPause}
                  onClose={leaveConductorStage}
                  layoutConfig={layoutConfig}
                  visiblePartIndices={visiblePartIndices}
                  theme={theme}
                  onPlaybackSpeedChange={onPlaybackSpeedChange}
                  playbackSpeed={playbackSpeed}
                  stageLayout={score.stageLayout}
                  hasPremium={hasPremiumAccess}
                  onRequestPremium={(feature) => onUpgrade?.({ feature, tier: 'premium' })}
                  onStageLayoutChange={
                    onUpdateScore
                      ? (layout) => onUpdateScore(score.withStageLayout(layout) as Score)
                      : undefined
                  }
                />
              </Suspense>
            )}
            {transcribe.status !== 'idle' && (
              <TranscribeRecordingStrip
                status={transcribe.status}
                events={transcribe.recordingEvents}
                onStop={transcribe.stopTranscription}
              />
            )}
            {isHumRecording && (
              <HumRecordingBar
                status={humTranscribe.status}
                statusLabel={humTranscribe.statusLabel}
                beat={humTranscribe.beat}
                beatsPerMeasure={humTranscribe.beatsPerMeasure}
                capturedCount={humTranscribe.capturedCount}
                onStop={humTranscribe.stopRecording}
              />
            )}
            {assignment?.submission_status === 'IN_PROGRESS' && assignment.feedback && (
              <Alert
                severity="warning"
                sx={{
                  mx: 2,
                  mt: 1,
                  borderRadius: '12px',
                  fontWeight: 700,
                  zIndex: 100,
                  flexShrink: 0,
                }}
              >
                <strong>{t.assignmentSentBack}</strong> {assignment.feedback}
              </Alert>
            )}
            {(assignment?.instructions || assignmentBars) && (
              <Alert
                severity="info"
                sx={{
                  mx: 2,
                  mt: 1,
                  borderRadius: '12px',
                  fontWeight: 700,
                  boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
                  zIndex: 100,
                  flexShrink: 0,
                }}
              >
                {assignmentBars && (
                  <strong style={{ marginRight: 8 }}>
                    {t.assignmentBars
                      .replace('{from}', String(assignmentBars.from))
                      .replace('{to}', String(assignmentBars.to))}
                  </strong>
                )}
                {assignment?.instructions && (
                  <>
                    <strong>{t.assignmentInstructions}</strong> {assignment.instructions}
                  </>
                )}
              </Alert>
            )}
            {isLearningMode ? (
              /* Waterfall Learning View - Takes full available space */
              <Box
                sx={{
                  flex: 1,
                  position: 'relative',
                  display: 'flex',
                  flexDirection: 'column',
                  bgcolor: 'background.default',
                  overflow: 'hidden',
                }}
              >
                <Suspense fallback={null}>
                  <WaterfallCanvas
                    ref={waterfallScrollRef}
                    onScroll={handleWaterfallScroll}
                    notes={waterfallNotes}
                    currentTime={playbackTime}
                    isPlaying={isAnyPlaybackActive}
                    audioPlayer={audioPlayer}
                    showKeyboard={showKeyboard}
                    pressedMidiNotes={pressedMidiNotes}
                    ignoreOctaves={ignoreOctaves}
                    onStatsUpdate={setLearningStats}
                    hasMidi={midiDevicesConnected}
                    height="100%"
                  />
                </Suspense>
                {showKeyboard && (
                  <Box
                    sx={{
                      width: '100%',
                      flexShrink: 0,
                      borderTop: '1px solid',
                      borderColor: 'divider',
                      bgcolor: 'background.paper',
                      boxShadow: '0 -4px 20px rgba(0,0,0,0.15)',
                      zIndex: 2000,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <VirtualKeyboard
                      ref={keyboardScrollRef}
                      onScroll={handleKeyboardScroll}
                      activeNotes={selectedMidis}
                      playedNotes={playbackMidiNotes}
                      onNoteClick={handleKeyboardNoteClick}
                      minMidi={21}
                      maxMidi={108}
                      isEditMode={isEditMode}
                      selectedDuration={toolState.duration as Duration}
                      onDurationChange={toolbarProps.onDurationChange}
                      dotCount={toolState.dotCount || 0}
                      onDottedChange={toolbarProps.onDottedChange}
                      onEnterRest={handleKeyboardEnterRest}
                      chordMode={keyboardChordMode}
                      onChordModeChange={setKeyboardChordMode}
                      onStepSelection={handleKeyboardStepSelection}
                      activeStaffLabel={
                        navigableStaves.length > 1 ? activeStaffOption?.shortLabel : undefined
                      }
                      onSwitchStaff={
                        navigableStaves.length > 1 ? () => handleSwitchStaff(1, true) : undefined
                      }
                      onUndo={onUndo}
                      canUndo={canUndo ?? Boolean(onUndo)}
                    />
                  </Box>
                )}
              </Box>
            ) : isConductorStage ? null : (
              /* Traditional Score View */
              <Box
                sx={{
                  flex: 1,
                  position: 'relative',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {(offerFingerDraw || penSeen) && !isPhone && penEnabled && (
                  <DrawFab
                    active={fingerDraws}
                    onToggle={handleToggleFingerDraw}
                    stylusMode={penSeen}
                    penInputMode={penInputMode}
                    onPenInputModeChange={(mode) => {
                      setPenInputMode(mode);
                      trackEditorAction(`stylus_mode_${mode}`, 'pen');
                    }}
                    activeVoice={activeVoice}
                    onVoiceChange={toolbarProps.onVoiceChange}
                    onUndo={onUndo ? handleStylusUndo : undefined}
                    onRedo={onRedo}
                    canUndo={canUndo ?? Boolean(onUndo)}
                    canRedo={canRedo ?? Boolean(onRedo)}
                    onOpenGestureGuide={() => setIsGestureGuideOpen(true)}
                    bottomOffset={
                      showKeyboard && !isChordEditMode && !isLyricEditMode
                        ? activeTabDockContext
                          ? 238
                          : activeDrumDockPieces
                            ? 198
                            : isEditMode
                              ? 174
                              : 132
                        : 0
                    }
                  />
                )}
                {isEngraveMode && (
                  <Box
                    sx={{
                      position: 'absolute',
                      top: 12,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      zIndex: 1050,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.25,
                      px: 1.75,
                      py: 0.6,
                      borderRadius: '999px',
                      bgcolor: (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'rgba(12, 74, 110, 0.92)'
                          : 'rgba(240, 249, 255, 0.96)',
                      border: '1px solid #0284c7',
                      boxShadow: '0 6px 20px rgba(2, 132, 199, 0.18)',
                      backdropFilter: 'blur(8px)',
                    }}
                  >
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        bgcolor: '#0284c7',
                        flexShrink: 0,
                      }}
                    />
                    <LucideIcon
                      icon={PenTool}
                      sx={{
                        fontSize: 15,
                        color: (theme) => (theme.palette.mode === 'dark' ? '#e0f2fe' : '#0369a1'),
                        flexShrink: 0,
                      }}
                    />
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 700,
                        color: (theme) => (theme.palette.mode === 'dark' ? '#e0f2fe' : '#0369a1'),
                        fontSize: '0.74rem',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {t.engraveModeBanner || 'Engrave Mode'} ·{' '}
                      {t.engraveModeHint || 'Drag slurs, beams, markings & spacing handles'}
                    </Typography>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => toolbarProps.onResetMarkingPosition()}
                      sx={{
                        minWidth: 'auto',
                        px: 1,
                        py: 0.15,
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        textTransform: 'none',
                        borderRadius: '999px',
                        borderColor: 'rgba(2, 132, 199, 0.45)',
                        color: (theme) => (theme.palette.mode === 'dark' ? '#bae6fd' : '#0284c7'),
                        '&:hover': {
                          borderColor: '#0284c7',
                          bgcolor: 'rgba(2, 132, 199, 0.1)',
                        },
                      }}
                    >
                      {t.resetSelection || 'Reset Selection'}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => toolbarProps.onResetAllEngraveOverrides()}
                      sx={{
                        minWidth: 'auto',
                        px: 1,
                        py: 0.15,
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        textTransform: 'none',
                        borderRadius: '999px',
                        borderColor: 'rgba(2, 132, 199, 0.35)',
                        color: (theme) => (theme.palette.mode === 'dark' ? '#93c5fd' : '#0369a1'),
                        '&:hover': {
                          borderColor: '#0284c7',
                          bgcolor: 'rgba(2, 132, 199, 0.1)',
                        },
                      }}
                    >
                      {t.resetAllEngraveOverrides || 'Reset All Overrides'}
                    </Button>
                    <Button
                      size="small"
                      variant="contained"
                      onClick={() => toggleEngraveMode(false)}
                      sx={{
                        minWidth: 'auto',
                        px: 1.1,
                        py: 0.15,
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        textTransform: 'none',
                        borderRadius: '999px',
                        bgcolor: '#0284c7',
                        color: '#ffffff',
                        boxShadow: 'none',
                        '&:hover': {
                          bgcolor: '#0369a1',
                          boxShadow: 'none',
                        },
                      }}
                    >
                      {t.done || 'Done'}
                    </Button>
                  </Box>
                )}
                {renderPinnedQuickActions()}
                <Box
                  ref={attachScrollContainer}
                  sx={{
                    flex: 1,
                    overflow: 'auto',
                    // Reaching the end of the score never scrolls the page under the toolbars.
                    overscrollBehavior: 'contain',
                    display: 'flex',
                    flexDirection: viewMode === ViewMode.Strip ? 'row' : 'column',
                    // `safe` keeps a page wider than the screen reachable from its left edge
                    // instead of centring it past the start of the scroll area.
                    alignItems: viewMode === ViewMode.Strip ? 'stretch' : 'safe center',
                    position: 'relative',
                  }}
                >
                  {viewMode === ViewMode.Paginated || viewMode === ViewMode.Performance ? (
                    /* Paginated/Performance View */
                    <Box
                      sx={{
                        display: 'flex',
                        flexDirection: viewMode === ViewMode.Performance ? 'row' : 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: viewMode === ViewMode.Performance ? 6 : 4,
                        pt: viewMode === ViewMode.Performance ? 2 : 4,
                        pb:
                          viewMode === ViewMode.Performance
                            ? 2
                            : (offerFingerDraw || penSeen) && !isPhone && penEnabled
                              ? 12
                              : 4,
                        width: '100%',
                        height: viewMode === ViewMode.Performance ? '100%' : 'auto',
                        minHeight: viewMode === ViewMode.Performance ? '100%' : 'auto',
                      }}
                    >
                      {[currentPage, viewMode === ViewMode.Performance ? currentPage + 1 : -1]
                        .filter((pIdx) => pIdx !== -1 && layout.pages[pIdx])
                        .map((pIdx) => (
                          <Paper
                            key={pIdx}
                            elevation={0}
                            sx={{
                              flexShrink: 0,
                              borderRadius: '2px',
                              bgcolor: 'background.paper',
                              width: isPhone
                                ? layout.pages[pIdx].width * zoomLevel + 16
                                : layout.pages[pIdx].width * zoomLevel + 100,
                              height: isPhone
                                ? layout.pages[pIdx].height * zoomLevel + 16
                                : layout.pages[pIdx].height * zoomLevel + 100,
                              p: isPhone ? 1 : 6,
                              border: '1px solid',
                              borderColor: isHumming
                                ? '#f97316'
                                : isEngraveMode
                                  ? 'rgba(2, 132, 199, 0.4)'
                                  : isEditMode
                                    ? 'rgba(51, 168, 84, 0.2)'
                                    : 'divider',
                              boxShadow: (theme) =>
                                theme.palette.mode === 'dark'
                                  ? '0 8px 32px rgba(0, 0, 0, 0.5)'
                                  : viewMode === ViewMode.Performance
                                    ? '0 0 40px rgba(0,0,0,0.08)'
                                    : isEngraveMode
                                      ? '0 0 0 1px rgba(2, 132, 199, 0.12), 0 12px 24px -10px rgba(2, 132, 199, 0.15)'
                                      : isEditMode
                                        ? '0 0 0 1px rgba(51, 168, 84, 0.05), 0 12px 24px -10px rgba(0, 0, 0, 0.1)'
                                        : '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
                              position: 'relative',
                              overflow: 'hidden',
                            }}
                          >
                            {/* Branding on first page only */}
                            {pIdx === 0 && (
                              <Box
                                component="a"
                                href={brandingLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                sx={{
                                  position: 'absolute',
                                  top: 10,
                                  right: 20,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 0.5,
                                  textDecoration: 'none',
                                  color: 'text.secondary',
                                  cursor: 'pointer',
                                  opacity: 0.6,
                                  zIndex: 10,
                                  transition: 'all 0.2s ease',
                                  '&:hover': {
                                    opacity: 1,
                                    color: 'primary.main',
                                  },
                                }}
                              >
                                <Logo size={26} sx={{ border: '0px' }} />
                                <Typography
                                  variant="caption"
                                  sx={{ fontWeight: 600, fontSize: '0.65rem' }}
                                >
                                  {brandingLabel}
                                </Typography>
                              </Box>
                            )}

                            {isEditMode && (
                              <Box
                                sx={{
                                  position: 'absolute',
                                  top: 12,
                                  left: 20,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 1,
                                  opacity: 0.75,
                                  pointerEvents: 'none',
                                  zIndex: 20,
                                }}
                              >
                                <Box
                                  sx={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: '50%',
                                    bgcolor: isEngraveMode ? '#0284c7' : '#33a854',
                                    animation: 'indicator-pulse 2s infinite ease-in-out',
                                  }}
                                />
                                <Typography
                                  variant="caption"
                                  sx={{
                                    fontWeight: 800,
                                    letterSpacing: '0.08em',
                                    color: isEngraveMode ? '#0284c7' : '#33a854',
                                    fontSize: '0.6rem',
                                    fontFamily: 'monospace',
                                  }}
                                >
                                  {isEngraveMode
                                    ? t?.tabEngraving || 'ENGRAVING'
                                    : isEditMode
                                      ? t?.editing || 'Editing'
                                      : t?.viewing || 'Viewing'}
                                </Typography>
                              </Box>
                            )}

                            <div
                              style={{
                                position: 'relative',
                                transform: `scale(${zoomLevel})`,
                                transformOrigin: '0 0',
                              }}
                            >
                              <canvas
                                ref={pIdx === currentPage ? canvasRef : undefined}
                                data-page-index={pIdx}
                                data-tile-index={0}
                                data-tile-x={0}
                                data-tile-y={0}
                                data-logical-width={layout.pages[pIdx].width}
                                data-logical-height={layout.pages[pIdx].height}
                                data-rendered={isRendered}
                                data-music-font={musicFontReady ? 'ready' : 'pending'}
                                onMouseDown={handleMouseDown}
                                onDoubleClick={handleDoubleClick}
                                onMouseMove={handleMouseMove}
                                onMouseUp={handleMouseUp}
                                onContextMenu={handleContextMenu}
                                onMouseLeave={() => {
                                  setHoveredMeasure(null);
                                  setDragStart(null);
                                  setDragCurrent(null);
                                  setMarkingDrag(null);
                                  setEngraveDrag(null);
                                  setHoveredMarking(null);
                                }}
                                style={{
                                  display: 'block',
                                  borderRadius: 8,
                                  cursor: canvasCursor,
                                  width: layout.pages[pIdx].width,
                                  height: layout.pages[pIdx].height,
                                }}
                              />

                              <ScoreOverlay
                                layout={layout}
                                currentPage={pIdx}
                                audioPlayer={audioPlayer}
                                isPlaying={isAnyPlaybackActive}
                                layoutConfig={layoutConfig}
                                measureToPageMap={measureToPageMap}
                                onPageChange={setCurrentPage}
                                onMeasureChange={handleMeasureChange}
                                selection={selection}
                                isEditMode={isEditMode}
                                isEngraveMode={isEngraveMode}
                                engraveDrag={engraveDrag}
                                hoveredMeasure={reviewHoveredMeasure}
                                dragStart={dragStart}
                                dragCurrent={dragCurrent}
                                {...markingOverlayProps(pIdx)}
                                markingDrag={markingDrag}
                                selectedRoadmap={selectedRoadmap}
                                hoveredRoadmap={hoveredRoadmap}
                                isFullMeasureSelection={isFullMeasureSelection}
                                isDraggingNote={isDraggingNote}
                                dropTarget={dropTarget}
                                ghostNote={ghostNote}
                                entryDuration={entryDuration}
                                isInsertMode={toolState.isInsertMode}
                                followerState={pageTurner.followerState}
                                tiles={tilesByPage[pIdx]}
                                zoomLevel={zoomLevel}
                              />

                              {renderPageTouchAndPenOverlays(pIdx, 1)}

                              {review.active && (
                                <ReviewOverlay layout={layout} {...review.overlayProps(pIdx)} />
                              )}

                              {/* Half-Page "Curtain" Split Turn preview of Page pIdx + 1 */}
                              {viewMode === ViewMode.Paginated &&
                                pageTurner.halfPageSplitActive &&
                                pIdx === currentPage &&
                                layout.pages[pIdx + 1] && (
                                  <Box
                                    sx={{
                                      position: 'absolute',
                                      top: 0,
                                      left: 0,
                                      width: layout.pages[pIdx].width,
                                      height: Math.round(layout.pages[pIdx].height * 0.46),
                                      overflow: 'hidden',
                                      bgcolor: 'background.paper',
                                      zIndex: 15,
                                      borderBottom: '2px solid #10b981',
                                      boxShadow: '0 8px 20px rgba(0, 0, 0, 0.18)',
                                      pointerEvents: 'none',
                                    }}
                                  >
                                    <canvas
                                      data-page-index={pIdx + 1}
                                      style={{
                                        display: 'block',
                                        width: layout.pages[pIdx + 1].width,
                                        height: layout.pages[pIdx + 1].height,
                                      }}
                                    />
                                    <Box
                                      sx={{
                                        position: 'absolute',
                                        bottom: 0,
                                        right: 12,
                                        px: 1.25,
                                        py: 0.2,
                                        bgcolor: '#10b981',
                                        color: '#fff',
                                        borderTopLeftRadius: '6px',
                                        borderTopRightRadius: '6px',
                                        fontSize: '0.68rem',
                                        fontWeight: 700,
                                      }}
                                    >
                                      {t.pageTurnerNextPagePreview.replace(
                                        '{page}',
                                        String(pIdx + 2),
                                      )}
                                    </Box>
                                  </Box>
                                )}

                              {renderQuickActions(pIdx)}

                              {renderChordInput(pIdx)}

                              {renderLyricInput(pIdx)}
                            </div>
                          </Paper>
                        ))}
                    </Box>
                  ) : viewMode === ViewMode.Strip ? (
                    /* Strip View - Single Horizontal Continuous System */
                    <Box
                      sx={{
                        display: 'inline-flex',
                        minWidth: '100%',
                        minHeight: '100%',
                        alignItems: 'center',
                        justifyContent: 'flex-start',
                        boxSizing: 'border-box',
                        px: { xs: 2, sm: 5, md: 6 },
                        py: { xs: 2, sm: 4, md: 5 },
                      }}
                    >
                      {layout.pages[0] && (
                        <Paper
                          elevation={0}
                          sx={{
                            flexShrink: 0,
                            my: 'auto',
                            borderRadius: '2px',
                            bgcolor: 'background.paper',
                            width: isPhone
                              ? layout.pages[0].width * zoomLevel + 16
                              : layout.pages[0].width * zoomLevel + 48,
                            height: isPhone
                              ? layout.pages[0].height * zoomLevel + 16
                              : layout.pages[0].height * zoomLevel + 48,
                            p: isPhone ? 1 : 3,
                            border: '1px solid',
                            borderColor: isHumming
                              ? '#f97316'
                              : isEditMode
                                ? 'rgba(51, 168, 84, 0.2)'
                                : 'divider',
                            boxShadow: (theme) =>
                              theme.palette.mode === 'dark'
                                ? '0 8px 32px rgba(0, 0, 0, 0.5)'
                                : isEditMode
                                  ? '0 0 0 1px rgba(51, 168, 84, 0.05), 0 12px 24px -10px rgba(0, 0, 0, 0.1)'
                                  : '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
                            position: 'relative',
                            overflow: 'clip',
                          }}
                        >
                          {isEditMode && (
                            <Box
                              sx={{
                                position: 'absolute',
                                top: 12,
                                left: 20,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1,
                                opacity: 0.6,
                                pointerEvents: 'none',
                                zIndex: 20,
                              }}
                            >
                              <Box
                                sx={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: '50%',
                                  bgcolor: '#33a854',
                                  animation: 'indicator-pulse 2s infinite ease-in-out',
                                }}
                              />
                              <Typography
                                variant="caption"
                                sx={{
                                  fontWeight: 800,
                                  letterSpacing: '0.08em',
                                  color: '#33a854',
                                  fontSize: '0.6rem',
                                  fontFamily: 'monospace',
                                }}
                              >
                                {isEditMode ? t?.editing || 'Editing' : t?.viewing || 'Viewing'}
                              </Typography>
                            </Box>
                          )}

                          <div
                            ref={stripContentWrapperRef}
                            onMouseLeave={() => {
                              setHoveredMeasure(null);
                              setDragStart(null);
                              setDragCurrent(null);
                              setMarkingDrag(null);
                              setHoveredMarking(null);
                            }}
                            style={{
                              position: 'relative',
                              width: layout.pages[0].width * zoomLevel,
                              height: layout.pages[0].height * zoomLevel,
                            }}
                          >
                            {(tilesByPage[0] ?? []).map((tile) => (
                              <canvas
                                key={tile.index}
                                ref={tile.index === 0 ? canvasRef : undefined}
                                data-page-index={0}
                                data-tile-index={tile.index}
                                data-tile-x={tile.x}
                                data-tile-y={tile.y}
                                data-logical-width={tile.width}
                                data-logical-height={tile.height}
                                data-direct-zoom="1"
                                data-rendered={isRendered}
                                data-music-font={musicFontReady ? 'ready' : 'pending'}
                                onMouseDown={handleMouseDown}
                                onDoubleClick={handleDoubleClick}
                                onMouseMove={handleMouseMove}
                                onMouseUp={handleMouseUp}
                                onContextMenu={handleContextMenu}
                                style={{
                                  position: 'absolute',
                                  left: tile.x * zoomLevel,
                                  top: tile.y * zoomLevel,
                                  display: 'block',
                                  cursor: canvasCursor,
                                  width: tile.width * zoomLevel,
                                  height: tile.height * zoomLevel,
                                }}
                              />
                            ))}

                            <ScoreOverlay
                              layout={layout}
                              currentPage={0}
                              audioPlayer={audioPlayer}
                              isPlaying={isAnyPlaybackActive}
                              layoutConfig={layoutConfig}
                              measureToPageMap={measureToPageMap}
                              onPageChange={setCurrentPage}
                              onMeasureChange={handleMeasureChange}
                              selection={selection}
                              isEditMode={isEditMode}
                              isEngraveMode={isEngraveMode}
                              engraveDrag={engraveDrag}
                              hoveredMeasure={reviewHoveredMeasure}
                              dragStart={dragStart}
                              dragCurrent={dragCurrent}
                              {...markingOverlayProps(0)}
                              selectedRoadmap={selectedRoadmap}
                              hoveredRoadmap={hoveredRoadmap}
                              markingDrag={markingDrag}
                              isFullMeasureSelection={isFullMeasureSelection}
                              isDraggingNote={isDraggingNote}
                              dropTarget={dropTarget}
                              ghostNote={ghostNote}
                              entryDuration={entryDuration}
                              isInsertMode={toolState.isInsertMode}
                              followerState={pageTurner.followerState}
                              tiles={tilesByPage[0]}
                              zoomLevel={zoomLevel}
                              scaleWithCssTransform={false}
                            />

                            <StripStickyHeader
                              score={viewScore}
                              layout={layout}
                              layoutConfig={layoutConfig}
                              theme={theme || 'light'}
                              zoomLevel={zoomLevel}
                              scrollContainerRef={scrollContainerRef}
                              contentWrapperRef={stripContentWrapperRef}
                              musicFontReady={musicFontReady}
                              onStickyWidthChange={handleStripStickyWidthChange}
                            />

                            {renderPageTouchAndPenOverlays(0, zoomLevel)}

                            <div
                              style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: 0,
                                height: 0,
                                overflow: 'visible',
                                transform: zoomLevel === 1 ? undefined : `scale(${zoomLevel})`,
                                transformOrigin: '0 0',
                              }}
                            >
                              {review.active && (
                                <ReviewOverlay layout={layout} {...review.overlayProps(0)} />
                              )}

                              {renderQuickActions(0)}

                              {renderChordInput(0)}

                              {renderLyricInput(0)}
                            </div>
                          </div>
                        </Paper>
                      )}
                    </Box>
                  ) : (
                    /* Flow View - All Pages Stacked */
                    <Box
                      sx={{
                        width: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: isPhone ? 1.5 : 4,
                        pt: isPhone ? 1.5 : 4,
                        pb: isPhone ? 1.5 : (offerFingerDraw || penSeen) && penEnabled ? 12 : 4,
                        px: isPhone ? 0.5 : 0,
                      }}
                    >
                      {layout.pages.map((page, pageIndex) => {
                        const isPageVisible = visiblePages.has(pageIndex);
                        return (
                          <Box
                            key={pageIndex}
                            ref={(el: HTMLDivElement | null) => {
                              if (el) pageContainerRefs.current.set(pageIndex, el);
                              else pageContainerRefs.current.delete(pageIndex);
                            }}
                            data-virtual-page-index={pageIndex}
                            sx={{
                              position: 'relative',
                              width: 'fit-content',
                            }}
                          >
                            <Paper
                              elevation={0}
                              sx={{
                                p: isPhone ? 1 : 6,
                                borderRadius: '2px',
                                bgcolor: 'background.paper',
                                width: isPhone
                                  ? page.width * zoomLevel + 16
                                  : page.width * zoomLevel + 100,
                                height: isPhone
                                  ? page.height * zoomLevel + 16
                                  : page.height * zoomLevel + 100,
                                border: '1px solid',
                                borderColor: isHumming
                                  ? '#f97316'
                                  : isEngraveMode
                                    ? 'rgba(2, 132, 199, 0.4)'
                                    : isEditMode
                                      ? 'rgba(51, 168, 84, 0.2)'
                                      : 'divider',
                                boxShadow: (theme) =>
                                  theme.palette.mode === 'dark'
                                    ? '0 8px 32px rgba(0, 0, 0, 0.5)'
                                    : isEngraveMode
                                      ? '0 0 0 1px rgba(2, 132, 199, 0.12), 0 12px 24px -10px rgba(2, 132, 199, 0.15)'
                                      : isEditMode
                                        ? '0 0 0 1px rgba(51, 168, 84, 0.05), 0 12px 24px -10px rgba(0, 0, 0, 0.1)'
                                        : '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
                                transition: 'all 0.2s ease-in-out',
                                position: 'relative',
                                overflow: 'hidden',
                              }}
                            >
                              {isPageVisible ? (
                                <div
                                  onMouseLeave={() => {
                                    setHoveredMeasure(null);
                                    setDragStart(null);
                                    setDragCurrent(null);
                                    setMarkingDrag(null);
                                    setEngraveDrag(null);
                                    setHoveredMarking(null);
                                  }}
                                  style={{
                                    position: 'relative',
                                    width: page.width * zoomLevel,
                                    height: page.height * zoomLevel,
                                  }}
                                >
                                  {(tilesByPage[pageIndex] ?? []).map((tile) => (
                                    <canvas
                                      key={tile.index}
                                      ref={
                                        pageIndex === currentPage && tile.index === 0
                                          ? canvasRef
                                          : undefined
                                      }
                                      data-page-index={pageIndex}
                                      data-tile-index={tile.index}
                                      data-tile-x={tile.x}
                                      data-tile-y={tile.y}
                                      data-logical-width={tile.width}
                                      data-logical-height={tile.height}
                                      data-direct-zoom="1"
                                      data-rendered={isRendered}
                                      data-music-font={musicFontReady ? 'ready' : 'pending'}
                                      onMouseDown={handleMouseDown}
                                      onDoubleClick={handleDoubleClick}
                                      onMouseMove={handleMouseMove}
                                      onMouseUp={handleMouseUp}
                                      onContextMenu={handleContextMenu}
                                      style={{
                                        position: 'absolute',
                                        left: tile.x * zoomLevel,
                                        top: tile.y * zoomLevel,
                                        display: 'block',
                                        cursor: canvasCursor,
                                        width: tile.width * zoomLevel,
                                        height: tile.height * zoomLevel,
                                      }}
                                    />
                                  ))}
                                  <ScoreOverlay
                                    layout={layout}
                                    currentPage={pageIndex}
                                    audioPlayer={audioPlayer}
                                    isPlaying={isAnyPlaybackActive}
                                    layoutConfig={layoutConfig}
                                    measureToPageMap={measureToPageMap}
                                    onPageChange={setCurrentPage}
                                    onMeasureChange={handleMeasureChange}
                                    selection={selection}
                                    isEditMode={isEditMode}
                                    isEngraveMode={isEngraveMode}
                                    engraveDrag={engraveDrag}
                                    hoveredMeasure={reviewHoveredMeasure}
                                    dragStart={dragStart}
                                    dragCurrent={dragCurrent}
                                    {...markingOverlayProps(pageIndex)}
                                    selectedRoadmap={selectedRoadmap}
                                    hoveredRoadmap={hoveredRoadmap}
                                    markingDrag={markingDrag}
                                    isFullMeasureSelection={isFullMeasureSelection}
                                    isDraggingNote={isDraggingNote}
                                    dropTarget={dropTarget}
                                    ghostNote={ghostNote}
                                    entryDuration={entryDuration}
                                    isInsertMode={toolState.isInsertMode}
                                    followerState={pageTurner.followerState}
                                    tiles={tilesByPage[pageIndex]}
                                    zoomLevel={zoomLevel}
                                    scaleWithCssTransform={false}
                                  />

                                  {renderPageTouchAndPenOverlays(pageIndex, zoomLevel)}

                                  <div
                                    style={{
                                      position: 'absolute',
                                      top: 0,
                                      left: 0,
                                      width: 0,
                                      height: 0,
                                      overflow: 'visible',
                                      transform:
                                        zoomLevel === 1 ? undefined : `scale(${zoomLevel})`,
                                      transformOrigin: '0 0',
                                    }}
                                  >
                                    {review.active && (
                                      <ReviewOverlay
                                        layout={layout}
                                        {...review.overlayProps(pageIndex)}
                                      />
                                    )}

                                    {renderQuickActions(pageIndex)}

                                    {renderChordInput(pageIndex)}

                                    {renderLyricInput(pageIndex)}
                                  </div>
                                </div>
                              ) : (
                                <Box
                                  sx={{
                                    width: page.width * zoomLevel,
                                    height: page.height * zoomLevel,
                                    bgcolor: 'transparent',
                                  }}
                                />
                              )}
                            </Paper>
                          </Box>
                        );
                      })}
                    </Box>
                  )}

                  {/* Dialogs and overlaying elements within the scroll container if necessary */}
                  {isScoreInfoDialogOpen && (
                    <ScoreInfoDialog
                      open={isScoreInfoDialogOpen}
                      onClose={() => setIsScoreInfoDialogOpen(false)}
                      title={score.title}
                      subtitle={score.subtitle}
                      composer={score.composer}
                      arranger={score.arranger}
                      dedication={score.dedication}
                      lyricist={score.lyricist}
                      date={score.date}
                      copyright={score.copyright}
                      genre={score.genre as string}
                      onSave={({
                        title,
                        subtitle,
                        composer,
                        arranger,
                        dedication,
                        lyricist,
                        date,
                        copyright,
                        genre,
                      }) => {
                        const newScore = score
                          .withTitle(title)
                          .withSubtitle(subtitle)
                          .withComposer(composer)
                          .withArranger(arranger)
                          .withDedication(dedication)
                          .withLyricist(lyricist)
                          .withDate(date)
                          .withCopyright(copyright)
                          .withGenre(genre as Genre);

                        if (title !== score.title) {
                          onUpdateTitle?.(title);
                          if (window.parent !== window) {
                            window.parent.postMessage({ type: 'SCORE_TITLE_CHANGED', title }, '*');
                          }
                        }
                        if (composer !== score.composer) onUpdateComposer?.(composer);
                        onUpdateScore?.(newScore);
                        setIsScoreInfoDialogOpen(false);
                      }}
                    />
                  )}

                  <MovementDialog
                    open={isMovementDialogOpen}
                    onClose={() => {
                      setIsMovementDialogOpen(false);
                      setIsAddingNewMovement(false);
                    }}
                    targetMeasureIndex={
                      isAddingNewMovement ? score.getMeasureCount() : movementDialogTargetMeasure
                    }
                    initialNumber={
                      isAddingNewMovement
                        ? defaultNextMovementNumber
                        : (score.measureMetadata[movementDialogTargetMeasure]?.movementNumber ??
                          defaultNextMovementNumber)
                    }
                    initialTitle={
                      isAddingNewMovement
                        ? ''
                        : (score.measureMetadata[movementDialogTargetMeasure]?.movementTitle ?? '')
                    }
                    initialStartOnNewPage={
                      !isAddingNewMovement &&
                      Boolean(
                        score.measureMetadata[movementDialogTargetMeasure]?.movementNumber ||
                        score.measureMetadata[movementDialogTargetMeasure]?.movementTitle,
                      )
                        ? movementDialogTargetMeasure === 0
                          ? true
                          : (score.measureMetadata[movementDialogTargetMeasure - 1]?.pageBreak ??
                            true)
                        : true
                    }
                    isExistingMovement={
                      !isAddingNewMovement &&
                      Boolean(
                        score.measureMetadata[movementDialogTargetMeasure]?.movementNumber ||
                        score.measureMetadata[movementDialogTargetMeasure]?.movementTitle,
                      )
                    }
                    onSave={handleSaveMovement}
                    onRemove={handleRemoveMovement}
                  />

                  <MountWhileOpen open={!!isTempoDialogOpen}>
                    <TempoDialog
                      open={isTempoDialogOpen}
                      onClose={() => setIsTempoDialogOpen(false)}
                      currentBpm={
                        tempoDialogTarget === 'global'
                          ? score.bpm
                          : score.measureMetadata[tempoDialogTarget as number]?.tempo?.bpm ||
                            score.bpm
                      }
                      currentDuration={
                        tempoDialogTarget === 'global'
                          ? score.tempoDuration || Duration.Quarter
                          : score.measureMetadata[tempoDialogTarget as number]?.tempo?.duration ||
                            score.tempoDuration ||
                            Duration.Quarter
                      }
                      currentIsDotted={
                        tempoDialogTarget === 'global'
                          ? (score.tempoDotCount || 0) > 0
                          : (score.measureMetadata[tempoDialogTarget as number]?.tempo?.dotCount ||
                              0) > 0
                      }
                      currentText={
                        tempoDialogTarget === 'global'
                          ? (score.measureMetadata[
                              score.getMovementAt(
                                selection.length > 0
                                  ? selection[0].measureIndex
                                  : currentVisibleMeasure,
                              )?.startMeasureIndex ?? 0
                            ]?.tempo?.text ?? score.tempoText)
                          : (score.measureMetadata[tempoDialogTarget as number]?.tempo?.text ?? '')
                      }
                      currentHideMetronome={
                        tempoDialogTarget === 'global'
                          ? Boolean(
                              score.measureMetadata[
                                score.getMovementAt(
                                  selection.length > 0
                                    ? selection[0].measureIndex
                                    : currentVisibleMeasure,
                                )?.startMeasureIndex ?? 0
                              ]?.tempo?.hideMetronome,
                            )
                          : Boolean(
                              score.measureMetadata[tempoDialogTarget as number]?.tempo
                                ?.hideMetronome,
                            )
                      }
                      showGradual={tempoDialogTarget !== 'global'}
                      currentGradual={
                        tempoDialogTarget === 'global'
                          ? undefined
                          : score.measureMetadata[tempoDialogTarget as number]?.tempo?.gradual
                      }
                      currentMetricModulation={
                        tempoDialogTarget === 'global'
                          ? score.measureMetadata[
                              score.getMovementAt(
                                selection.length > 0
                                  ? selection[0].measureIndex
                                  : currentVisibleMeasure,
                              )?.startMeasureIndex ?? 0
                            ]?.tempo?.metricModulation
                          : score.measureMetadata[tempoDialogTarget as number]?.tempo
                              ?.metricModulation
                      }
                      onSave={(
                        bpm,
                        dur,
                        dotted,
                        gradual,
                        text,
                        metricModulation,
                        hideMetronome,
                      ) => {
                        if (onUpdateScore) {
                          if (tempoDialogTarget === 'global') {
                            const activeMeasure =
                              selection.length > 0
                                ? selection[0].measureIndex
                                : currentVisibleMeasure;
                            const movement = score.getMovementAt(activeMeasure);

                            if (movement && movement.startMeasureIndex > 0) {
                              const newTempo = {
                                ...score.measureMetadata[movement.startMeasureIndex]?.tempo,
                                bpm,
                                duration: dur,
                                dotCount: dotted ? 1 : 0,
                                gradual,
                                text: text || undefined,
                                hideMetronome: hideMetronome || undefined,
                                metricModulation,
                              };
                              const newScore = score.withMeasureMetadata(
                                movement.startMeasureIndex,
                                {
                                  tempo: newTempo,
                                },
                              );
                              onUpdateScore(newScore);
                            } else {
                              let newScore = score.withTempo(bpm, dur, dotted ? 1 : 0, text ?? '');
                              const opening = score.measureMetadata[0]?.tempo;

                              if (opening || metricModulation || hideMetronome) {
                                newScore = newScore.withMeasureMetadata(0, {
                                  tempo: {
                                    ...opening,
                                    bpm,
                                    duration: dur,
                                    dotCount: dotted ? 1 : 0,
                                    text: text || undefined,
                                    hideMetronome: hideMetronome || undefined,
                                    metricModulation,
                                  },
                                });
                              }
                              onUpdateScore(newScore);
                            }
                          } else {
                            const newTempo = {
                              ...score.measureMetadata[tempoDialogTarget as number]?.tempo,
                              bpm,
                              duration: dur,
                              dotCount: dotted ? 1 : 0,
                              gradual,
                              text: text || undefined,
                              hideMetronome: hideMetronome || undefined,
                              metricModulation,
                            };
                            const newScore = score.withMeasureMetadata(
                              tempoDialogTarget as number,
                              {
                                tempo: newTempo,
                              },
                            );
                            onUpdateScore(newScore);
                          }
                        }
                      }}
                    />
                  </MountWhileOpen>

                  <KeySignatureDialog
                    open={isKeyDialogOpen}
                    onClose={() => setIsKeyDialogOpen(false)}
                    currentKeySignature={currentKeySignature}
                    onSave={(keySig) => {
                      if (onUpdateScore) {
                        const activeMeasure =
                          selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;
                        const movement = score.getMovementAt(activeMeasure);
                        const measureIndex =
                          selection.length > 0
                            ? selection[0].measureIndex
                            : (movement?.startMeasureIndex ?? 0);
                        const newScore = score.updateMeasureSignatures(measureIndex, {
                          keySignature: keySig,
                        });
                        onUpdateScore(newScore);
                      }
                    }}
                  />

                  <TimeSignatureDialog
                    open={isTimeDialogOpen}
                    onClose={() => setIsTimeDialogOpen(false)}
                    currentTimeSignature={currentTimeSignature}
                    showPickupToggle={selection.length === 0 || selection[0].measureIndex === 0}
                    currentIsPickup={score.measureMetadata[0]?.isPickup || false}
                    currentPickupDurationQuarters={
                      score.measureMetadata[0]?.isPickup
                        ? score.parts[0]?.staves[0]?.measures[0]?.getTotalDuration(
                            0,
                            score.getTimeSignatureAt(0),
                          )
                        : undefined
                    }
                    // Polymeter needs a part to give the meter to, and a second part for it
                    // to differ from.
                    partName={
                      selection.length > 0 && score.parts.length > 1
                        ? score.parts[selection[0].partIndex]?.name
                        : undefined
                    }
                    currentPartOnly={selectedPartHasOwnMeter}
                    scoreTimeSignature={score.getTimeSignatureAt(
                      selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure,
                    )}
                    onSave={(timeSig, isPickup, partOnly, pickupDurationQuarters) => {
                      if (onUpdateScore) {
                        const activeMeasure =
                          selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;
                        const movement = score.getMovementAt(activeMeasure);
                        const measureIndex =
                          selection.length > 0
                            ? selection[0].measureIndex
                            : (movement?.startMeasureIndex ?? 0);

                        if (partOnly && selection.length > 0) {
                          onUpdateScore(
                            score.withPartTimeSignature(
                              selection[0].partIndex,
                              measureIndex,
                              timeSig,
                            ),
                          );
                          return;
                        }

                        let newScore =
                          measureIndex === 0 &&
                          selection.length === 0 &&
                          (!movement || movement.index === 0)
                            ? score.withTimeSignature(timeSig)
                            : score.updateMeasureSignatures(measureIndex, {
                                timeSignature: timeSig,
                              });

                        if (
                          (selection.length === 0 || measureIndex === 0) &&
                          typeof isPickup === 'boolean'
                        ) {
                          newScore = newScore.withPickupMeasure(
                            measureIndex,
                            isPickup,
                            pickupDurationQuarters,
                          );
                        }

                        onUpdateScore(newScore);
                      }
                    }}
                  />

                  <TupletDialog
                    open={isTupletDialogOpen}
                    onClose={() => setIsTupletDialogOpen(false)}
                    onApply={(actual, normal) => toolbarProps.onTupletChange(actual, normal)}
                  />

                  <MountWhileOpen open={!!isClefDialogOpen}>
                    <ClefDialog
                      open={isClefDialogOpen}
                      onClose={() => setIsClefDialogOpen(false)}
                      currentClef={currentClef}
                      onSave={(clef) => {
                        if (onUpdateScore) {
                          if (selection.length > 0) {
                            applyBulkUpdate((currScore, sel) => {
                              const measure =
                                currScore.parts[sel.partIndex].staves[sel.staffIndex].measures[
                                  sel.measureIndex
                                ];
                              const updatedMeasure = measure.withClef(clef);
                              return currScore.replaceMeasure(
                                sel.partIndex,
                                sel.staffIndex,
                                sel.measureIndex,
                                updatedMeasure,
                              );
                            }, true);
                          } else {
                            const activeMeasure = currentVisibleMeasure;
                            const movement = score.getMovementAt(activeMeasure);
                            const targetMeasure = movement?.startMeasureIndex ?? 0;

                            if (
                              score.parts.length > 0 &&
                              score.parts[0].staves.length > 0 &&
                              score.parts[0].staves[0].measures.length > targetMeasure
                            ) {
                              const measure = score.parts[0].staves[0].measures[targetMeasure];
                              const updatedMeasure = measure.withClef(clef);
                              const newScore = score.replaceMeasure(
                                0,
                                0,
                                targetMeasure,
                                updatedMeasure,
                              );
                              onUpdateScore(newScore);
                            }
                          }
                        }
                      }}
                    />
                  </MountWhileOpen>
                </Box>

                {showKeyboard && !isChordEditMode && !isLyricEditMode && (
                  <Box
                    sx={{
                      width: '100%',
                      flexShrink: 0,
                      borderTop: '1px solid',
                      borderColor: 'divider',
                      bgcolor: 'background.paper',
                      boxShadow: '0 -4px 20px rgba(0,0,0,0.15)',
                      zIndex: 2000,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    {activeTabDockContext ? (
                      <TabInputDock
                        tuning={activeTabDockContext.tuning}
                        capo={activeTabDockContext.capo}
                        activeString={selectedTabString}
                        activeFret={activeTabFret}
                        onSelectString={setSelectedTabString}
                        onEnterFretOnString={handleTabEnterFretOnString}
                        onTypeFretDigit={handleTabTypeFretDigit}
                        onClearFret={handleTabClearFret}
                        selectedDuration={toolState.duration as Duration}
                        onDurationChange={toolbarProps.onDurationChange}
                        dotCount={toolState.dotCount || 0}
                        onDottedChange={toolbarProps.onDottedChange}
                        onEnterRest={handleKeyboardEnterRest}
                        chordMode={keyboardChordMode}
                        onChordModeChange={setKeyboardChordMode}
                        onStepSelection={handleKeyboardStepSelection}
                        onUndo={onUndo}
                        canUndo={canUndo ?? Boolean(onUndo)}
                      />
                    ) : activeDrumDockPieces ? (
                      <DrumPadDock
                        pieces={activeDrumDockPieces}
                        onHitPiece={handleDrumPadDockHit}
                        selectedDuration={toolState.duration as Duration}
                        onDurationChange={toolbarProps.onDurationChange}
                        dotCount={toolState.dotCount || 0}
                        onDottedChange={toolbarProps.onDottedChange}
                        onEnterRest={handleKeyboardEnterRest}
                        chordMode={keyboardChordMode}
                        onChordModeChange={setKeyboardChordMode}
                        onStepSelection={handleKeyboardStepSelection}
                        onUndo={onUndo}
                        canUndo={canUndo ?? Boolean(onUndo)}
                      />
                    ) : (
                      <VirtualKeyboard
                        ref={keyboardScrollRef}
                        onScroll={handleKeyboardScroll}
                        activeNotes={selectedMidis}
                        playedNotes={playbackMidiNotes}
                        onNoteClick={handleKeyboardNoteClick}
                        minMidi={21}
                        maxMidi={108}
                        isEditMode={isEditMode}
                        selectedDuration={toolState.duration as Duration}
                        onDurationChange={toolbarProps.onDurationChange}
                        dotCount={toolState.dotCount || 0}
                        onDottedChange={toolbarProps.onDottedChange}
                        onEnterRest={handleKeyboardEnterRest}
                        chordMode={keyboardChordMode}
                        onChordModeChange={setKeyboardChordMode}
                        onStepSelection={handleKeyboardStepSelection}
                        activeStaffLabel={
                          navigableStaves.length > 1 ? activeStaffOption?.shortLabel : undefined
                        }
                        onSwitchStaff={
                          navigableStaves.length > 1 ? () => handleSwitchStaff(1, true) : undefined
                        }
                        onUndo={onUndo}
                        canUndo={canUndo ?? Boolean(onUndo)}
                      />
                    )}
                  </Box>
                )}

                {/* Floating Page Navigation Arrows (Overlay on scroll area) */}
                {viewMode === ViewMode.Performance && currentPage > 0 && (
                  <IconButton
                    onClick={() =>
                      setCurrentPage((p) =>
                        Math.max(0, viewMode === ViewMode.Performance ? p - 2 : p - 1),
                      )
                    }
                    sx={{
                      position: 'absolute',
                      left: 20,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      zIndex: 1000,
                      bgcolor: 'background.paper',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
                      border: '1px solid',
                      borderColor: 'divider',
                      '&:hover': {
                        bgcolor: 'background.paper',
                        opacity: 0.9,
                        transform: 'translateY(-50%) scale(1.05)',
                      },
                      transition: 'all 0.2s ease',
                      width: 56,
                      height: 56,
                    }}
                  >
                    <NavigateBefore sx={{ fontSize: 32 }} />
                  </IconButton>
                )}

                {viewMode === ViewMode.Performance && currentPage < layout.pages.length - 2 && (
                  <IconButton
                    onClick={() =>
                      setCurrentPage((p) =>
                        Math.min(
                          layout.pages.length - 1,
                          viewMode === ViewMode.Performance ? p + 2 : p + 1,
                        ),
                      )
                    }
                    sx={{
                      position: 'absolute',
                      right: 20,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      zIndex: 1000,
                      bgcolor: 'background.paper',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
                      border: '1px solid',
                      borderColor: 'divider',
                      '&:hover': {
                        bgcolor: 'background.paper',
                        opacity: 0.9,
                        transform: 'translateY(-50%) scale(1.05)',
                      },
                      transition: 'all 0.2s ease',
                      width: 56,
                      height: 56,
                    }}
                  >
                    <NavigateNext sx={{ fontSize: 32 }} />
                  </IconButton>
                )}

                {/* Page Number Indicator with Navigation Arrows - Only in Page view */}
                {viewMode === ViewMode.Paginated && layout && (
                  <Box
                    sx={{
                      position: 'absolute',
                      bottom: 30,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      bgcolor: 'rgba(0, 0, 0, 0.5)',
                      color: 'white',
                      px: 1,
                      py: 0.5,
                      borderRadius: '100px',
                      zIndex: 1000,
                      backdropFilter: 'blur(12px)',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.5,
                    }}
                  >
                    <IconButton
                      size="small"
                      onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                      disabled={currentPage === 0}
                      sx={{ color: 'white', '&.Mui-disabled': { color: 'rgba(255,255,255,0.3)' } }}
                    >
                      <NavigateBefore fontSize="small" />
                    </IconButton>

                    <Box
                      sx={{
                        px: 1,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        minWidth: '80px',
                        justifyContent: 'center',
                      }}
                    >
                      <span>{currentPage + 1}</span>
                      <span style={{ opacity: 0.3, margin: '0 4px' }}>/</span>
                      <span style={{ opacity: 0.7 }}>{layout.pages.length}</span>
                    </Box>

                    <IconButton
                      size="small"
                      onClick={() =>
                        setCurrentPage((p) => Math.min(layout.pages.length - 1, p + 1))
                      }
                      disabled={currentPage >= layout.pages.length - 1}
                      sx={{ color: 'white', '&.Mui-disabled': { color: 'rgba(255,255,255,0.3)' } }}
                    >
                      <NavigateNext fontSize="small" />
                    </IconButton>
                  </Box>
                )}

                {/* Vertical Movement Navigator Palette */}
                {layout && isMovementsPanelVisible && (
                  <MovementNavigator
                    movements={movements}
                    currentMovementIndex={activeMovementIndex}
                    hiddenMovementIndices={hiddenMovementIndices}
                    onSelectMovement={handleJumpToMovement}
                    onEditMovement={(mvt) => handleOpenMovementDialog(mvt.startMeasureIndex)}
                    onAddMovement={handleOpenAddMovement}
                    onReorderMovements={onUpdateScore ? handleReorderMovements : undefined}
                    onToggleMovementVisibility={
                      onUpdateScore ? handleToggleMovementVisibility : undefined
                    }
                    isEditMode={isEditMode}
                  />
                )}
              </Box>
            )}
            <MountWhileOpen open={!!showChordDialog}>
              <ChordDialog
                open={showChordDialog}
                onClose={() => setShowChordDialog(false)}
                currentChord={
                  selection.length > 0 ? getNoteAt(score, selection[0])?.chord : undefined
                }
                currentDiagram={
                  selection.length > 0
                    ? getNoteAt(score, selection[0])?.fretboardDiagram
                    : undefined
                }
                onSave={(chord, diagram) => {
                  if (selection.length > 0) {
                    applyBulkUpdate((currScore, sel) => {
                      return updateNoteInScore(currScore, sel, (n) =>
                        n.withChord(chord || undefined).withFretboardDiagram(diagram),
                      );
                    });
                  }
                }}
              />
            </MountWhileOpen>

            <TextDialog
              open={textDialogState.open}
              onClose={() => setTextDialogState((prev) => ({ ...prev, open: false }))}
              onSave={textDialogState.onSave}
              title={textDialogState.title}
              label={textDialogState.label}
              defaultValue={textDialogState.defaultValue}
              multiline={textDialogState.multiline}
              subtitle={textDialogState.subtitle}
            />

            <MountWhileOpen open={!!transcribe.isDialogOpen}>
              <TranscribeDialog
                open={transcribe.isDialogOpen}
                options={transcribe.staffOptions}
                selectedKey={transcribe.selectedTargetKey}
                startMeasureIndex={transcribe.selectedStartMeasure}
                onSelectKey={transcribe.setSelectedTargetKey}
                onClose={transcribe.closeDialog}
                onStart={transcribe.beginRecording}
                isStarting={transcribe.status === 'count-in' || transcribe.status === 'recording'}
                error={transcribe.lastError}
              />
            </MountWhileOpen>
            <MountWhileOpen open={!!isShortcutsDialogOpen}>
              <ShortcutsDialog
                open={isShortcutsDialogOpen}
                onClose={() => setIsShortcutsDialogOpen(false)}
              />
            </MountWhileOpen>
            <TabletGestureGuideDialog
              open={isGestureGuideOpen}
              onClose={() => setIsGestureGuideOpen(false)}
            />
            <TransposeDialog
              open={isSelectionTransposeOpen}
              onClose={() => setIsSelectionTransposeOpen(false)}
              onTranspose={handleTransposeFromCanvas}
              currentKeyFifths={score.keySignature.fifths}
              canTransposeSelection
            />
            {/* The user guide opens beside the score, so it can be read while working. */}
            {isUserGuideOpen && (
              <Paper
                elevation={12}
                role="complementary"
                sx={{
                  position: 'fixed',
                  top: 0,
                  right: 0,
                  bottom: 0,
                  width: { xs: '100vw', sm: 440 },
                  zIndex: 1250,
                  display: 'flex',
                  flexDirection: 'column',
                  borderRadius: 0,
                  borderLeft: 1,
                  borderColor: 'divider',
                }}
              >
                <Suspense fallback={null}>
                  <UserGuideView
                    language={language}
                    variant="panel"
                    onClose={() => setIsUserGuideOpen(false)}
                    fullPageHref={userGuidePageUrl(language)}
                  />
                </Suspense>
              </Paper>
            )}

            <GoToBarDialog
              open={isGoToBarOpen}
              onClose={() => {
                setIsGoToBarOpen(false);
                canvasRef.current?.focus();
              }}
              onGo={handleGoToBar}
              barCount={Math.max(0, ...printedBarIndex.byNumber.keys())}
              currentBar={
                printedBarIndex.byIndex.get(selection[0]?.measureIndex ?? currentVisibleMeasure) ??
                1
              }
              staves={navigableStaves}
              currentStaffKey={
                activeStaffOption
                  ? `${activeStaffOption.partIndex}:${activeStaffOption.staffIndex}`
                  : undefined
              }
            />
            {quickEntryMode !== null && (
              <Paper
                elevation={8}
                sx={{
                  position: 'fixed',
                  top: 88,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 3500,
                  p: 1.5,
                  borderRadius: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1,
                  minWidth: 320,
                  border: '1px solid',
                  borderColor: 'primary.main',
                }}
              >
                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'time', label: 'Time (⇧T)' },
                      { id: 'key', label: 'Key (⇧K)' },
                      { id: 'dynamic', label: 'Dyn (⇧D)' },
                      { id: 'tempo', label: 'Tempo (⇧M)' },
                      { id: 'clef', label: 'Clef (⇧C)' },
                    ] as { id: QuickEntryMode; label: string }[]
                  ).map((tab) => (
                    <Button
                      key={tab.id}
                      size="small"
                      variant={quickEntryMode === tab.id ? 'contained' : 'text'}
                      onClick={() => setQuickEntryMode(tab.id)}
                      sx={{
                        minWidth: 'auto',
                        px: 1,
                        py: 0.25,
                        fontSize: '0.72rem',
                        textTransform: 'none',
                        borderRadius: '6px',
                      }}
                    >
                      {tab.label}
                    </Button>
                  ))}
                </Box>
                <input
                  autoFocus
                  value={quickEntryText}
                  placeholder="e.g. 3/4+2/4, F#m, p < ff, Allegro q=132 q=q., alto"
                  onChange={(e) => setQuickEntryText(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCommitQuickEntry();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setQuickEntryMode(null);
                      canvasRef.current?.focus();
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '6px 10px',
                    fontSize: '0.92rem',
                    borderRadius: '6px',
                    border: '1px solid rgba(148, 163, 184, 0.5)',
                    outline: 'none',
                    background: theme === 'dark' ? '#0f172a' : '#ffffff',
                    color: theme === 'dark' ? '#f8fafc' : '#0f172a',
                  }}
                />
              </Paper>
            )}
            <MountWhileOpen open={!!isPedalSettingsOpen}>
              <PedalSettingsDialog
                open={isPedalSettingsOpen}
                onClose={() => setIsPedalSettingsOpen(false)}
              />
            </MountWhileOpen>
            <PageTurnerDialog
              open={pageTurner.isOpen}
              onClose={() => pageTurner.setIsOpen(false)}
              score={score}
              viewMode={viewMode}
              selectedPartIndex={pageTurner.selectedPartIndex}
              onPartIndexChange={pageTurner.setSelectedPartIndex}
              skipRepeats={pageTurner.skipRepeats}
              onSkipRepeatsChange={pageTurner.setSkipRepeats}
              hearAccompaniment={pageTurner.hearAccompaniment}
              onHearAccompanimentChange={pageTurner.setHearAccompaniment}
              turnStyle={pageTurner.turnStyle}
              onTurnStyleChange={pageTurner.setTurnStyle}
              lookaheadSensitivity={pageTurner.lookaheadSensitivity}
              onLookaheadSensitivityChange={pageTurner.setLookaheadSensitivity}
              inputSource={pageTurner.inputSource}
              onInputSourceChange={pageTurner.setInputSource}
              micError={pageTurner.micError}
              onStart={() => void pageTurner.startPageTurner()}
            />
            {pageTurner.isActive && pageTurner.followerState && (
              <PageTurnerHud
                followerState={pageTurner.followerState}
                inputLevel={pageTurner.inputLevel}
                skipRepeats={pageTurner.skipRepeats}
                onSkipRepeatsChange={pageTurner.setSkipRepeats}
                onStartFromCurrentBar={pageTurner.startFromCurrentBar}
                onOpenSettings={() => pageTurner.setIsOpen(true)}
                onStop={pageTurner.stopPageTurner}
              />
            )}

            <Backdrop
              sx={{
                color: 'primary.main',
                zIndex: 3000,
                flexDirection: 'column',
                gap: 2,
                backgroundColor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(15, 23, 42, 0.8)'
                    : 'rgba(255, 255, 255, 0.8)',
                backdropFilter: 'blur(4px)',
              }}
              open={loadingMagenta}
            >
              <CircularProgress color="inherit" size={60} thickness={4} />
              <Typography
                variant="h6"
                sx={{
                  color: (theme) =>
                    theme.palette.mode === 'dark' ? 'primary.light' : 'primary.dark',
                  fontWeight: 800,
                }}
              >
                {t.aiHarmonizationInProgress}
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                {t.aiHarmonizationSubtext}
              </Typography>
            </Backdrop>

            <Snackbar
              open={harmonizeFeedback !== null}
              autoHideDuration={6000}
              onClose={() => setHarmonizeFeedback(null)}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
              sx={{ zIndex: 4100 }}
            >
              <Alert
                severity={harmonizeFeedback?.severity ?? 'info'}
                variant="filled"
                onClose={() => setHarmonizeFeedback(null)}
                sx={{ borderRadius: '12px', fontWeight: 600 }}
              >
                {harmonizeFeedback?.message}
              </Alert>
            </Snackbar>

            <Backdrop
              sx={{
                color: 'primary.main',
                zIndex: 4000,
                flexDirection: 'column',
                justifyContent: 'flex-start',
                pt: { xs: '120px', md: '180px' },
                gap: 2,
                backgroundColor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(15, 23, 42, 0.95)'
                    : 'rgba(255, 255, 255, 0.95)',
                backdropFilter: 'blur(8px)',
              }}
              open={isLoading}
            >
              <CircularProgress color="inherit" size={60} thickness={4} />
              <Typography
                variant="h5"
                sx={{
                  color: (theme) =>
                    theme.palette.mode === 'dark' ? 'primary.light' : 'primary.dark',
                  fontWeight: 800,
                }}
              >
                {t.loadingScore}
              </Typography>
              <Typography variant="body1" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                {t.loadingScoreSubtext}
              </Typography>
            </Backdrop>

            <Backdrop
              sx={{
                color: 'primary.main',
                zIndex: 4500,
                flexDirection: 'column',
                gap: 2,
                backgroundColor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(15, 23, 42, 0.95)'
                    : 'rgba(255, 255, 255, 0.95)',
                backdropFilter: 'blur(8px)',
              }}
              open={isPreparingLearningMode}
            >
              <CircularProgress color="inherit" size={60} thickness={4} />
              <Typography
                variant="h5"
                sx={{
                  color: (theme) =>
                    theme.palette.mode === 'dark' ? 'primary.light' : 'primary.dark',
                  fontWeight: 800,
                }}
              >
                {t.preparingPianoHero}
              </Typography>
              <Typography variant="body1" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                {t.preparingPianoHeroSubtext}
              </Typography>
            </Backdrop>
            {isHumRecording && (
              <HummingVisualizer
                detector={humTranscribe.detector}
                midiNumber={humTranscribe.currentPitchMidi}
                cents={humTranscribe.currentCents}
                clarity={humTranscribe.currentClarity}
                onStop={humTranscribe.stopRecording}
              />
            )}

            {humTranscribe.trainingCapture && (
              <HumTrainingCapturePanel
                capture={humTranscribe.trainingCapture}
                onSaveCorrection={humTranscribe.saveCorrection}
                onDismiss={humTranscribe.clearTrainingCapture}
              />
            )}

            <MountWhileOpen open={!!humTranscribe.isDialogOpen}>
              <TranscribeDialog
                mode="hum"
                open={humTranscribe.isDialogOpen}
                options={humTranscribe.staffOptions}
                selectedKey={humTranscribe.selectedTargetKey}
                startMeasureIndex={humTranscribe.selectedStartMeasure}
                onSelectKey={humTranscribe.setSelectedTargetKey}
                onClose={humTranscribe.closeDialog}
                onStart={humTranscribe.beginRecording}
                isStarting={isHumRecording}
                error={humTranscribe.lastError}
                showSlowOption={humTranscribe.canSlowDown}
                slowRecording={humTranscribe.slowRecording}
                onToggleSlowRecording={humTranscribe.setSlowRecording}
                slowRecordingBpm={humTranscribe.slowRecordingBpm}
              />
            </MountWhileOpen>

            <BaseDialog
              open={humTranscribe.micError !== null}
              onClose={() => humTranscribe.setMicError(null)}
              icon={<Mic sx={{ fontSize: 20 }} />}
              title={t.humMicErrorTitle}
              subtitle={t.humMicErrorSubtitle}
              maxWidth="xs"
              actions={
                <Button
                  onClick={() => humTranscribe.setMicError(null)}
                  variant="contained"
                  sx={{ borderRadius: '10px', fontWeight: 700, textTransform: 'none', px: 3 }}
                >
                  {t.gotIt}
                </Button>
              }
            >
              <Typography variant="body1" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                {humTranscribe.micError === 'denied'
                  ? t.humMicErrorDenied
                  : humTranscribe.micError === 'notFound'
                    ? t.humMicErrorNotFound
                    : humTranscribe.micError === 'insecure'
                      ? t.humMicErrorInsecure
                      : t.humMicErrorUnknown}
              </Typography>
            </BaseDialog>

            <BaseDialog
              open={showNoMidiDeviceDialog}
              onClose={() => setShowNoMidiDeviceDialog(false)}
              icon={<Keyboard sx={{ fontSize: 20 }} />}
              title={
                typeof navigator !== 'undefined' && !('requestMIDIAccess' in navigator)
                  ? t.midiUnsupportedTitle
                  : t.noMidiDevicesTitle
              }
              subtitle={
                typeof navigator !== 'undefined' && !('requestMIDIAccess' in navigator)
                  ? undefined
                  : t.noMidiDevicesSubtitle
              }
              maxWidth="sm"
              actions={
                <>
                  <Button
                    onClick={() => {
                      setShowNoMidiDeviceDialog(false);
                      setIsMidiActive(false);
                    }}
                    variant="outlined"
                    sx={{ borderRadius: '10px', fontWeight: 600, textTransform: 'none' }}
                  >
                    {t.close || 'Close'}
                  </Button>
                  {isLearningMode && (
                    <Button
                      onClick={() => {
                        setShowNoMidiDeviceDialog(false);
                      }}
                      variant="contained"
                      sx={{
                        borderRadius: '10px',
                        fontWeight: 700,
                        px: 3,
                        textTransform: 'none',
                        boxShadow: 'none',
                      }}
                    >
                      {t.continueWithoutMidi}
                    </Button>
                  )}
                </>
              }
            >
              {typeof navigator !== 'undefined' && !('requestMIDIAccess' in navigator) ? (
                <Typography variant="body1" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                  {t.midiUnsupportedBody}
                </Typography>
              ) : (
                <>
                  <Typography
                    variant="body1"
                    sx={{ color: 'text.secondary', fontWeight: 500, mb: 2 }}
                  >
                    {t.noMidiDevicesBody}
                  </Typography>
                  <Box
                    sx={{
                      bgcolor: 'action.hover',
                      p: 2,
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    {(() => {
                      const isMac =
                        typeof window !== 'undefined' &&
                        /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent || navigator.platform);
                      return (
                        <>
                          <Typography
                            variant="subtitle2"
                            sx={{
                              fontWeight: 700,
                              mb: 1,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 1,
                            }}
                          >
                            <Box component="span" sx={{ fontSize: '1.2rem' }}>
                              🔌
                            </Box>
                            {t.bluetoothKeyboardTitle}
                          </Typography>
                          <Typography
                            variant="body2"
                            sx={{ color: 'text.secondary', lineHeight: 1.6 }}
                          >
                            {isMac ? (
                              <>
                                <span
                                  dangerouslySetInnerHTML={{
                                    __html: t.bluetoothKeyboardDescription,
                                  }}
                                />
                                <br />
                                <br />
                                1. <span dangerouslySetInnerHTML={{ __html: t.bluetoothStep1 }} />
                                <br />
                                2. <span dangerouslySetInnerHTML={{ __html: t.bluetoothStep2 }} />
                                <br />
                                3. <span dangerouslySetInnerHTML={{ __html: t.bluetoothStep3 }} />
                                <br />
                                4. <span dangerouslySetInnerHTML={{ __html: t.bluetoothStep4 }} />
                              </>
                            ) : (
                              <>
                                <span
                                  dangerouslySetInnerHTML={{
                                    __html: t.bluetoothKeyboardDescriptionWindows,
                                  }}
                                />
                                <br />
                                <br />
                                1.{' '}
                                <span
                                  dangerouslySetInnerHTML={{ __html: t.bluetoothStep1Windows }}
                                />
                                <br />
                                2.{' '}
                                <span
                                  dangerouslySetInnerHTML={{ __html: t.bluetoothStep2Windows }}
                                />
                                <br />
                                3.{' '}
                                <span
                                  dangerouslySetInnerHTML={{ __html: t.bluetoothStep3Windows }}
                                />
                                <br />
                                4.{' '}
                                <span
                                  dangerouslySetInnerHTML={{ __html: t.bluetoothStep4Windows }}
                                />
                              </>
                            )}
                            <br />
                            <br />
                            {t.refreshPageMessage}
                          </Typography>
                        </>
                      );
                    })()}
                  </Box>
                </>
              )}
            </BaseDialog>

            <FloatingInfoPanel
              show={midiDevicesConnected || isLearningMode}
              featureKey="midi_keyboard"
              statusColor={midiDevicesConnected ? '#4ade80' : '#fbbf24'}
              bgColor={midiDevicesConnected ? undefined : 'rgba(237, 108, 2, 0.85)'}
              color={midiDevicesConnected ? undefined : '#fff'}
              shadowColor={
                midiDevicesConnected ? 'rgba(51, 168, 84, 0.25)' : 'rgba(237, 108, 2, 0.25)'
              }
              text={
                midiDevicesConnected
                  ? deviceNames.length > 0
                    ? t.midiDeviceDetectedWithName.replace('{{name}}', deviceNames[0])
                    : t.midiKeyboardConnected
                  : t.noMidiDeviceDetected
              }
            />

            <FloatingInfoPanel
              show={isLyricEditMode}
              featureKey="lyrics_edit_v2"
              icon={<TextFields fontSize="small" />}
              text={t.lyricsInstructions}
              sx={{ position: 'fixed', zIndex: 9999 }}
            />

            {/* Learning Mode Results Dialog */}
            <BaseDialog
              open={showLearningResults}
              onClose={() => setShowLearningResults(false)}
              icon={<EmojiEvents sx={{ fontSize: 20 }} />}
              title={t.sessionComplete}
              subtitle={score.title}
              maxWidth="xs"
              actions={
                <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  <Button
                    fullWidth
                    variant="contained"
                    size="large"
                    onClick={handleSavePracticeResult}
                    sx={{
                      borderRadius: '12px',
                      py: 1.5,
                      fontWeight: 800,
                      fontSize: '1rem',
                      textTransform: 'none',
                      bgcolor: '#33a854',
                      '&:hover': { bgcolor: '#2d8c46' },
                    }}
                  >
                    {t.saveResultToProfile}
                  </Button>
                  <Box sx={{ display: 'flex', gap: 2, width: '100%' }}>
                    <Button
                      fullWidth
                      variant="outlined"
                      onClick={handleRestartPractice}
                      sx={{
                        borderRadius: '10px',
                        py: 1,
                        fontWeight: 700,
                        textTransform: 'none',
                        borderColor: 'divider',
                        color: 'text.primary',
                      }}
                    >
                      {t.restartPractice}
                    </Button>
                    <Button
                      fullWidth
                      variant="text"
                      onClick={() => setShowLearningResults(false)}
                      sx={{
                        borderRadius: '10px',
                        py: 1,
                        fontWeight: 700,
                        textTransform: 'none',
                        color: 'text.secondary',
                      }}
                    >
                      {t.close}
                    </Button>
                  </Box>
                </Box>
              }
            >
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 3,
                  mb: 3,
                  textAlign: 'center',
                }}
              >
                <Box>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontWeight: 700, letterSpacing: 1 }}
                  >
                    {t.finalScore}
                  </Typography>
                  <Typography variant="h3" sx={{ fontWeight: 900, color: 'primary.main' }}>
                    {learningStats.score}
                  </Typography>
                </Box>
                <Box>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontWeight: 700, letterSpacing: 1 }}
                  >
                    {t.accuracyLabel}
                  </Typography>
                  <Typography
                    variant="h3"
                    sx={{
                      fontWeight: 900,
                      color: learningStats.accuracy > 80 ? '#34d399' : '#f59e0b',
                    }}
                  >
                    {learningStats.accuracy}%
                  </Typography>
                </Box>
              </Box>

              <Box sx={{ bgcolor: 'rgba(0,0,0,0.03)', p: 2, borderRadius: 3, textAlign: 'center' }}>
                <Typography variant="body2" color="text.secondary">
                  {pickPlural(
                    language,
                    learningStats.total,
                    t.practiceResultHitsOne,
                    t.practiceResultHits,
                  )
                    .replace('{hits}', String(learningStats.hits))
                    .replace('{total}', String(learningStats.total))}{' '}
                  {learningStats.accuracy > 90
                    ? t.practiceResultExceptional
                    : learningStats.accuracy > 70
                      ? t.practiceResultGreat
                      : t.practiceResultKeepUp}
                </Typography>
              </Box>
            </BaseDialog>

            <WaterfallInstruments
              open={isWaterfallInstrumentsOpen}
              score={score}
              initialPartIndex={waterfallTargetPartIndex}
              onClose={() => setIsWaterfallInstrumentsOpen(false)}
              onApply={(idx) => setWaterfallTargetPartIndex(idx)}
            />

            <BaseDialog
              open={isAnnotationDialogOpen}
              onClose={() => setIsAnnotationDialogOpen(false)}
              icon={<Comment sx={{ fontSize: 20 }} />}
              title={t.measureFeedbackTitle}
              subtitle={t.measureFeedbackSubtitle}
              maxWidth="xs"
              actions={
                <>
                  {selectedAnnotationId && (
                    <Button
                      onClick={handleDeleteAnnotation}
                      color="error"
                      sx={{ textTransform: 'none', fontWeight: 600 }}
                    >
                      {t.delete}
                    </Button>
                  )}
                  <Box sx={{ flex: 1 }} />
                  <Button
                    onClick={() => setIsAnnotationDialogOpen(false)}
                    sx={{ textTransform: 'none', fontWeight: 600, color: 'text.secondary' }}
                  >
                    {t.cancel}
                  </Button>
                  <Button
                    onClick={handleSaveAnnotation}
                    variant="contained"
                    disabled={!annotationText.trim()}
                    sx={{
                      textTransform: 'none',
                      fontWeight: 700,
                      borderRadius: '10px',
                      bgcolor: 'primary.main',
                      px: 3,
                    }}
                  >
                    {t.saveFeedback}
                  </Button>
                </>
              }
            >
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {t.addFeedbackForMeasure}
                {selectedAnnotationMeasure !== null
                  ? (score.parts[0]?.staves[0]?.measures.findIndex(
                      (m) => m.uuid === selectedAnnotationMeasure,
                    ) ?? -1) + 1
                  : ''}
              </Typography>
              <textarea
                autoFocus
                value={annotationText}
                onChange={(e) => setAnnotationText(e.target.value)}
                style={{
                  width: '100%',
                  minHeight: '120px',
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontFamily: 'inherit',
                  fontSize: '1rem',
                  outline: 'none',
                  resize: 'vertical',
                }}
                placeholder={t.feedbackPlaceholder}
              />
            </BaseDialog>

            <ScoreContextMenu
              contextMenu={contextMenu}
              onClose={closeContextMenu}
              actions={contextMenuActions}
            />

            {imageExportOpen && (
              <ImageExportDialog
                open={imageExportOpen}
                onClose={() => setImageExportOpen(false)}
                score={score}
                layout={layout}
                layoutConfig={layoutConfig}
              />
            )}
          </Box>
        </Box>

        {activeSourcePdfUrl && !showSourcePdf && (
          <SourcePdfRevealTab onShow={() => onSetShowSourcePdf?.(true)} />
        )}
      </Box>

      {review.elements}
    </Box>
  );
}
