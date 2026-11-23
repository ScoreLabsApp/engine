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
import {
  DIVISI_VOICE_OFFSET,
  MovementInfo,
  OSSIA_VOICE_OFFSET,
  alterForAccidental,
  toRomanNumeral,
  transposeChordSymbol,
} from '@scorelabs/core';
import type { MusicBlock } from '@scorelabs/core/types/MusicBlock';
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
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import type { ScoreView } from '../../models/Score';
import {
  Accidental,
  Arpeggio,
  Articulation,
  BarlineStyle,
  BeamFan,
  Bowing,
  BracketLine,
  Clef,
  CourtesyAccidentalMode,
  DEFAULT_MAX_FRET,
  Duration,
  Dynamic,
  Genre,
  GlissandoType,
  HairpinType,
  HarmonicType,
  KitPiece,
  Language,
  NoteheadShape,
  Ornament,
  OttavaType,
  ReverbLevel,
  ViewMode,
  calculateDurationValue,
  chordSymbolFromInput,
  chordSymbolLabel,
  decomposeDuration,
  defaultFretboardDiagramForChord,
  kitPieceForKey,
  openStringMidi,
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
import { ScoreRenderer } from '../../rendering/ScoreRenderer';
import { useTranslation } from '../contexts/LanguageContext';
import {
  RESERVED_KEY_STRINGS,
  buildKeyString,
  resolveKeyEvent,
  useShortcuts,
} from '../contexts/ShortcutsContext';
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
import { useScoreSearch } from '../hooks/useScoreSearch';
import { useStableHandlers } from '../hooks/useStableHandlers';
import { useTouchCanvasGestures } from '../hooks/useTouchCanvasGestures';
import { useTouchNavigation } from '../hooks/useTouchNavigation';
import { useTranscribeMidi } from '../hooks/useTranscribeMidi';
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
import { trackDownload } from '../services/downloadTracking';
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
  addIntervalAbove,
  barStart,
  extendSelectionByBar,
  filterSelection,
  goToBar,
  halfDuration,
  nextBar,
  previousBar,
  removeRange,
  scoreEnd,
  scoreStart,
  selectSimilar,
  tupletNormal,
} from '../utils/editingCommands';
import { extendSelection } from '../utils/extendSelection';
import { cursorAfterHistoryStep } from '../utils/historyCursor';
import { pdfImportLayoutOf } from '../utils/importReview';
import {
  chordEntryTarget,
  letterEntryReference,
  pitchForLetter,
  topPitch,
} from '../utils/letterEntry';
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
  replaceDynamic,
  resolveMarking,
  retargetSpan,
} from '../utils/markings';
import {
  CopiedMeasureColumn,
  clearCopiedMeasures,
  copyMeasureColumns,
  copySelectedNotes,
  getEffectiveClefAt,
  isMeasureLevelSelection,
  pasteMeasureColumns,
  sortSelection,
} from '../utils/measureClipboard';
import { runNotationDoctor } from '../utils/notationDoctor';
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
  measureHasCueVoice,
  measureIsCondensed,
  playSelectedNote,
  removeSlursForNote,
  removeSpannerPartnersForNote,
  selectionAtOnsetAfterEdit,
  toggleMeasureCondensing,
  toggleMeasureCueNotes,
  toggleMeasureHarpPedals,
  updateNoteInScore,
} from '../utils/scoreUtils';
import { sameNotePosition } from '../utils/selectRange';
import {
  FretDigitBuffer,
  accumulateFretDigit,
  clampString,
  currentString,
  getStaff,
  getTabContext,
  isTabSelection,
} from '../utils/tabEntry';
import { usePremiumFeatures } from '../utils/tier';
import { BaseDialog } from './BaseDialog';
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
import { TabletGestureGuideDialog } from './TabletGestureGuideDialog';
import { DrumPadDock, TabInputDock } from './TabletInstrumentDock';
import { TempoDialog } from './TempoDialog';
import { TextDialog } from './TextDialog';
import { TimeSignatureDialog } from './TimeSignatureDialog';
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

interface AssignmentSettings {
  hideToolbars?: boolean;
  startInWaterfall?: boolean;
  [key: string]: unknown;
}

type ClipboardContent =
  | { type: 'notes'; notes: NoteSet[] }
  | { type: 'measures'; measures: CopiedMeasureColumn[] };

/**
 * Shared empties, so "this measure has no voltas" is the same array every render. A fresh
 * `[]` would make the toolbar's props look changed on every keystroke.
 */
const EMPTY_STRING_LIST: string[] = [];
const EMPTY_NUMBER_LIST: number[] = [];
// Frozen rather than merely shared: a caller that pushed into one would now be corrupting
// every later render's "empty", so make that fail loudly instead of silently.
Object.freeze(EMPTY_STRING_LIST);
Object.freeze(EMPTY_NUMBER_LIST);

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

interface ScoreCanvasProps {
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
  const {
    handleAccidentalChange,
    handleAccidentalDisplayChange,
    handleArticulationChange,
    handleFermataShapeChange,
    handleDynamicChange,
    handleTieChange,
    handleSlurChange,
    handleTieDashedChange,
    handleSlurDashedChange,
    handleSlurSCurveChange,
    handleDottedChange,
    handleOrnamentChange,
    handleHairpinChange,
    handleTextHairpinChange,
    handleGlissandoChange,
    handleArpeggioChange,
    handleOttavaChange,
    handlePedalChange,
    handlePedalStyleChange,
    handlePedalEventChange,
    handleColorChange,
    handleNoteheadChange,
    handleBowingChange,
    handleFingeringChange,
    handleFretChange,
    handleStringChange,
    handleHammerOnChange,
    handlePullOffChange,
    handlePalmMuteChange,
    handleIsStringCircledChange,
    handleStemDirectionChange,
    handleHarmonicChange,
    handleBendChange,
    handleVibratoChange,
    handleIncreaseDuration,
    handleDecreaseDuration,
    applyBulkUpdate,
    applyNoteChange,
    handleSlideChange,
    handleDeadNoteChange,
    handleCrossStaffMove,
    handleCrossStaffReset,
    handleAddTechniqueText,
    handleTremoloSpanChange,
    handleLaissezVibrerChange,
    handleStickingChange,
    handleNoteheadDisplayChange,
    handleOrnamentAccidentalChange,
    handleTrillLineToggle,
    handleLetRingChange,
    handleTappingChange,
    handleTremoloPickingChange,
    handleRakeChange,
  } = useScoreActions(
    score,
    effectiveActionSelection,
    onUpdateScore ? handleUpdateScore : undefined,
    setToolState,
    toolState,
    !!layoutConfig.isFreeStyle,
    setSelection,
    entryTargetOverrideRef,
  );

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
  const { advancedPalette } = useWorkspace();

  const previousLayoutRef = useRef<ScoreLayout | null>(null);
  /** Which glyph metrics `previousLayoutRef` was measured under. */
  const previousLayoutFontRef = useRef<boolean | null>(null);

  // Calculate layout at native resolution
  // Read before the layout, which depends on it: the engraved glyphs are not the same widths
  // as the hand-drawn ones, so the font arriving has to recalculate the page, not just repaint.
  const musicFontReady = useMusicFont();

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
            const anchorOffset = container.clientWidth * 0.28;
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
  const paintPagesRef = useRef<() => void>(() => undefined);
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
  paintPagesRef.current = () => {
    const paintStart = perfStart();
    const paintZoom = paintZoomRef.current;
    const scroller = scrollContainerRef.current;
    const viewRect = scroller?.getBoundingClientRect() ?? null;
    // Render all canvases that have a data-page-index attribute
    const canvases = document.querySelectorAll<HTMLCanvasElement>('canvas[data-page-index]');
    let didRepaintAny = false;
    let paintedTiles = 0;
    const repaintedPages = new Set<number>();

    canvases.forEach((canvas) => {
      const pageIndex = parseInt(canvas.getAttribute('data-page-index') || '0', 10);
      if (pageIndex >= layout.pages.length) return;
      const tileIndex = parseInt(canvas.getAttribute('data-tile-index') || '0', 10);
      const tileX = parseFloat(canvas.getAttribute('data-tile-x') || '0') || 0;
      const tileY = parseFloat(canvas.getAttribute('data-tile-y') || '0') || 0;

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

      const activeTheme = theme || 'light';
      const activeMarking = isEditMode ? selectedMarking : null;
      const isCoverPage = page.isCoverPage || (viewScore.hasCoverPage && pageIndex === 0);
      const rendersScoreMeta =
        isCoverPage || page.titleY !== undefined || page.copyrightY !== undefined;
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
      const movementHeaderKey = page.movementHeader
        ? `${page.movementHeader.number}\0${page.movementHeader.title || ''}\0${page.movementHeaderY ?? 0}`
        : '';

      const staffGroupsKey = JSON.stringify(viewScore.staffGroups ?? []);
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
        prevPaint.selectedMarking === activeMarking &&
        prevPaint.musicFontReady === musicFontReady &&
        prevPaint.isCoverPage === isCoverPage &&
        prevPaint.rendersScoreMeta === rendersScoreMeta &&
        (!rendersScoreMeta || prevPaint.scoreMetaKey === scoreMetaKey) &&
        prevPaint.movementHeaderKey === movementHeaderKey &&
        prevPaint.drumKey === page.drumKey &&
        prevPaint.annotations === annotations &&
        prevPaint.systemLayouts.length === page.systemLayouts.length &&
        prevPaint.systemLayouts.every((sys, idx) => sys === page.systemLayouts[idx]);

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
        theme: activeTheme,
        showLayoutBreaks: isEditMode,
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
    const boxesKey = (boxes: readonly MarkingBox[] | undefined) =>
      (boxes ?? [])
        .map(
          (b) =>
            `${b.kind}:${b.partIndex}:${b.staffIndex}:${b.measureIndex}:${b.voiceIndex}:${b.noteIndex}:${b.detail ?? ''}:${Math.round(b.left)}:${Math.round(b.top)}:${Math.round(b.right)}:${Math.round(b.bottom)}`,
        )
        .join('|');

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

  const handleGoToBar = (barNumber: number) => {
    const from = selection[0] ?? { partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 };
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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in input (except special cases handled by input itself)
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.target instanceof HTMLElement && e.target.isContentEditable) return;

      // A dialog or menu owns the keyboard while it is open. Its focus trap can leave
      // focus on the dialog's own container rather than a field, and letters typed
      // there used to fall through and re-pitch the selected note behind it.
      if (e.target instanceof Element && e.target.closest('.MuiModal-root')) return;
      if (document.querySelector('.MuiModal-root:not(.MuiModal-hidden)')) return;

      // In Conductor Stage / Maestro view mode, keyboard input belongs exclusively to conductor downbeats/gestures
      if (isConductorStage) return;

      const isCmd = e.metaKey || e.ctrlKey;

      if (isCmd && !e.shiftKey && !e.altKey && (e.key === 'e' || e.key === 'E')) {
        e.preventDefault();
        trackEditorAction('engrave_mode_toggle', 'keyboard_shortcut');
        toggleEngraveMode();
        return;
      }

      if (
        isEngraveMode &&
        !isCmd &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight') &&
        selectedMarking &&
        onUpdateScore
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 1.0 : 0.25;
        const dxSp = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dySp = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const anchor = selectedMarking.start;

        if (selectedMarking.kind === 'beam') {
          const ns = getNoteFromScore(score, anchor);
          const prev = ns?.beamOverride ?? {};
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) =>
              n.withBeamOverride({
                ...prev,
                leftDy: Number(((prev.leftDy ?? 0) + dySp).toFixed(3)),
                rightDy: Number(((prev.rightDy ?? 0) + dySp).toFixed(3)),
                flat: false,
              }),
            ),
          );
        } else if (selectedMarking.kind === 'stem') {
          const ns = getNoteFromScore(score, anchor);
          const prev = ns?.stemLengthDelta ?? 0;
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) =>
              n.withStemLengthDelta(Number((prev - dySp).toFixed(3))),
            ),
          );
        } else if (selectedMarking.kind === 'slur') {
          const slurNum = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 1;
          const ns = getNoteFromScore(score, anchor);
          const activeSlur =
            ns?.slurs?.find((s) => (s.number ?? 1) === slurNum && s.placement === 'start') ??
            ns?.slur;
          const prev = activeSlur?.bezierOffsets ?? {};
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) =>
              n.withSlurBezierOffsets(slurNum, {
                ...prev,
                cp1Dx: Number(((prev.cp1Dx ?? 0) + dxSp).toFixed(3)),
                cp1Dy: Number(((prev.cp1Dy ?? 0) + dySp).toFixed(3)),
                cp2Dx: Number(((prev.cp2Dx ?? 0) + dxSp).toFixed(3)),
                cp2Dy: Number(((prev.cp2Dy ?? 0) + dySp).toFixed(3)),
              }),
            ),
          );
        } else if (selectedMarking.kind === 'tie') {
          const tieIdx = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 0;
          const ns = getNoteFromScore(score, anchor);
          const targetNote = ns?.notes[tieIdx] ?? ns?.notes[0];
          const activeTie = targetNote?.tieSpans?.find((t) => t.placement === 'start');
          const prev = activeTie?.bezierOffsets ?? {};
          onUpdateScore(
            updateNoteInScore(score, { ...anchor, pitchIndex: tieIdx }, (n) =>
              n.withTieBezierOffsets(
                {
                  ...prev,
                  cp1Dx: Number(((prev.cp1Dx ?? 0) + dxSp).toFixed(3)),
                  cp1Dy: Number(((prev.cp1Dy ?? 0) + dySp).toFixed(3)),
                  cp2Dx: Number(((prev.cp2Dx ?? 0) + dxSp).toFixed(3)),
                  cp2Dy: Number(((prev.cp2Dy ?? 0) + dySp).toFixed(3)),
                },
                tieIdx,
              ),
            ),
          );
        } else if (BAR_KINDS.has(selectedMarking.kind) || anchor.noteIndex < 0) {
          const prev = score.measureMetadata[anchor.measureIndex]?.markingOffsets?.[
            selectedMarking.kind
          ] ?? {
            dx: 0,
            dy: 0,
          };
          onUpdateScore(
            score.withMeasureMarkingOffset(anchor.measureIndex, selectedMarking.kind, {
              dx: Number((prev.dx + dxSp).toFixed(3)),
              dy: Number((prev.dy + dySp).toFixed(3)),
            }),
          );
        } else {
          const ns = getNoteFromScore(score, anchor);
          const key =
            selectedMarking.detail !== undefined
              ? `${selectedMarking.kind}:${selectedMarking.detail}`
              : selectedMarking.kind;
          const prev = ns?.markingOffsets?.[key] ??
            ns?.markingOffsets?.[selectedMarking.kind] ?? { dx: 0, dy: 0 };
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) =>
              n.withMarkingOffset(key, {
                dx: Number((prev.dx + dxSp).toFixed(3)),
                dy: Number((prev.dy + dySp).toFixed(3)),
              }),
            ),
          );
        }
        return;
      }

      if (
        isEngraveMode &&
        e.altKey &&
        !isCmd &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        !selectedMarking &&
        selection.length > 0 &&
        onUpdateScore
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 1.0 : 0.25;
        const dxSp = e.key === 'ArrowLeft' ? -step : step;
        let nextScore = score;
        const seenCols = new Set<string>();

        for (const sel of selection) {
          const onsetKey = String(sel.noteIndex);
          const colId = `${sel.measureIndex}:${onsetKey}`;
          if (seenCols.has(colId)) continue;
          seenCols.add(colId);
          nextScore.parts.forEach((part, pIdx) => {
            part.staves.forEach((staff, sIdx) => {
              const m = staff.measures[sel.measureIndex];
              if (!m) return;
              const prevVal = m.columnSpacingOverrides?.[onsetKey] ?? 0;
              nextScore = nextScore.replaceMeasure(
                pIdx,
                sIdx,
                sel.measureIndex,
                m.withColumnSpacingOverride(onsetKey, Number((prevVal + dxSp).toFixed(3))),
              );
            });
          });
        }
        onUpdateScore(nextScore);
        return;
      }

      if (
        isEngraveMode &&
        e.altKey &&
        !isCmd &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !selectedMarking &&
        selection.length > 0 &&
        onUpdateScore
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 1.0 : 0.25;
        const dyScreenSp = e.key === 'ArrowUp' ? -step : step;
        let nextScore = score;

        for (const sel of selection) {
          const ns = getNoteFromScore(nextScore, sel);
          if (!ns || ns.isRest) continue;
          const page = layout?.pages[currentPage];
          const staffLayout = page?.systemLayouts
            .flatMap((s) => s.staffLayouts)
            .find(
              (st) =>
                st.partIndex === sel.partIndex &&
                st.staffIndex === sel.staffIndex &&
                st.measureLayouts.some((m) => m.measureIndex === sel.measureIndex),
            );
          const measureLayout = staffLayout?.measureLayouts.find(
            (m) => m.measureIndex === sel.measureIndex,
          );
          const noteLayout = measureLayout
            ? getAllMeasureNoteLayouts(measureLayout).find(
                (nl) =>
                  nl.noteIndex === sel.noteIndex && (nl.voiceIndex || 0) === (sel.voiceIndex || 0),
              )
            : undefined;
          const stemUp = noteLayout ? noteLayout.stemDirection === 'up' : true;
          const deltaLen = stemUp ? -dyScreenSp : dyScreenSp;
          const prevDelta = ns.stemLengthDelta ?? 0;
          nextScore = updateNoteInScore(nextScore, sel, (n) =>
            n.withStemLengthDelta(Number((prevDelta + deltaLen).toFixed(3))),
          );
        }
        onUpdateScore(nextScore);
        return;
      }

      if (
        isEngraveMode &&
        !isCmd &&
        !e.altKey &&
        (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'r' || e.key === 'R') &&
        !selectedMarking &&
        selection.length > 0 &&
        onUpdateScore
      ) {
        e.preventDefault();
        let nextScore = score;

        for (const sel of selection) {
          const onsetKey = String(sel.noteIndex);
          nextScore = updateNoteInScore(nextScore, sel, (n) => n.resetEngraveOverrides());
          nextScore.parts.forEach((part, pIdx) => {
            part.staves.forEach((staff, sIdx) => {
              const m = staff.measures[sel.measureIndex];
              if (!m) return;
              nextScore = nextScore.replaceMeasure(
                pIdx,
                sIdx,
                sel.measureIndex,
                isFullMeasureSelection
                  ? m.withColumnSpacingOverrides(undefined)
                  : m.withColumnSpacingOverride(onsetKey, undefined),
              );
            });
          });
        }
        onUpdateScore(nextScore);
        return;
      }

      if (
        isEngraveMode &&
        !isCmd &&
        !e.altKey &&
        (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'r' || e.key === 'R') &&
        selectedMarking &&
        onUpdateScore
      ) {
        e.preventDefault();
        const anchor = selectedMarking.start;

        if (selectedMarking.kind === 'beam') {
          onUpdateScore(updateNoteInScore(score, anchor, (n) => n.withBeamOverride(undefined)));
          return;
        }
        if (selectedMarking.kind === 'stem') {
          onUpdateScore(updateNoteInScore(score, anchor, (n) => n.withStemLengthDelta(undefined)));
          return;
        }
        if (selectedMarking.kind === 'slur') {
          const slurNum = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 1;
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) => n.withSlurBezierOffsets(slurNum, undefined)),
          );
          return;
        }
        if (selectedMarking.kind === 'tie') {
          const tieIdx = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 0;
          onUpdateScore(
            updateNoteInScore(score, { ...anchor, pitchIndex: tieIdx }, (n) =>
              n.withTieBezierOffsets(undefined, tieIdx),
            ),
          );
          return;
        }
        if (BAR_KINDS.has(selectedMarking.kind) || anchor.noteIndex < 0) {
          onUpdateScore(
            score.withMeasureMarkingOffset(anchor.measureIndex, selectedMarking.kind, undefined),
          );
          return;
        }

        const key =
          selectedMarking.detail !== undefined
            ? `${selectedMarking.kind}:${selectedMarking.detail}`
            : selectedMarking.kind;
        onUpdateScore(
          updateNoteInScore(score, anchor, (n) =>
            n.withMarkingOffset(key, undefined).withMarkingOffset(selectedMarking.kind, undefined),
          ),
        );
        return;
      }

      // Undo, redo and save belong to the application shell so that they keep
      // working in the piano-roll and kids views. Handling them here as well is
      // what used to make one Cmd+Z pop two entries off the history.
      if ((RESERVED_KEY_STRINGS as readonly string[]).includes(buildKeyString(e))) return;

      // When a notation element is selected, pressing up or down arrow should never scroll the page
      if (hasNotationSelection && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
      }

      const action = resolveKeyEvent(e, activeProfile, { advancedPalette });
      const special = action?.type === 'special' ? action.value : null;

      // Straight after a note is typed the cursor has moved past it, but these keys still
      // mean that note: point the edit at it for the length of this key press.
      const editsTypedNote =
        special === 'pitch-up' ||
        special === 'pitch-down' ||
        special === 'enharmonic' ||
        !!special?.startsWith('interval-') ||
        action?.type === 'accidental' ||
        action?.type === 'articulation' ||
        action?.type === 'ornament' ||
        action?.type === 'bowing';
      const typedNote = isEditMode && editsTypedNote ? lastEnteredRef.current : null;

      if (
        typedNote &&
        selection.length === 1 &&
        sameNotePosition(selection[0], typedNote.cursor) &&
        getNoteFromScore(score, typedNote.entered)?.isRest === false
      ) {
        entryTargetOverrideRef.current = [typedNote.entered];
        queueMicrotask(() => {
          entryTargetOverrideRef.current = null;
        });
      }

      // "?" opens the shortcut list — the usual key for it, and the only way in
      // for the standalone viewer and embeds, where the host has no settings
      // dialog to offer the button from.
      if (special === 'shortcuts-dialog') {
        e.preventDefault();
        trackEditorAction('shortcuts_dialog', 'keyboard_shortcut');
        setIsShortcutsDialogOpen(true);
      } else if (
        special === 'previous-bar' ||
        special === 'next-bar' ||
        special === 'score-start' ||
        special === 'score-end'
      ) {
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        // With nothing selected, start from the bar in view on the top staff.
        const sorted =
          selection.length > 0
            ? sortSelection(selection)
            : [
                {
                  partIndex: 0,
                  staffIndex: 0,
                  measureIndex: currentVisibleMeasure,
                  noteIndex: 0,
                  voiceIndex: 0,
                },
              ];
        const backwards = special === 'previous-bar' || special === 'score-start';
        const from = backwards ? sorted[0] : sorted[sorted.length - 1];
        const target =
          special === 'previous-bar'
            ? previousBar(score, from)
            : special === 'next-bar'
              ? nextBar(score, from)
              : special === 'score-start'
                ? scoreStart(score, from)
                : scoreEnd(score, from);
        moveCursorTo(target, from.measureIndex);
      } else if (special === 'extend-bar-left' || special === 'extend-bar-right') {
        if (selection.length === 0) return;
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        const extended = extendSelectionByBar(
          score,
          sortSelection(selection),
          selectionAnchorRef.current,
          special === 'extend-bar-right',
        );
        if (!extended) return;
        selectionAnchorRef.current = extended.anchor;
        setIsFullMeasureSelection(false);
        setSelection(extended.selection);
      } else if (special === 'go-to-bar') {
        e.preventDefault();
        trackEditorAction('go_to_bar', 'keyboard_shortcut');
        setIsGoToBarOpen(true);
      } else if (special === 'paste-half' || special === 'paste-double') {
        if (!isEditMode || !clipboardRef.current) return;
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        handlePasteAtSpeed(special === 'paste-half' ? 'half' : 'double');
      } else if (
        special === 'filter-voice-1' ||
        special === 'filter-voice-2' ||
        special === 'filter-voice-3' ||
        special === 'filter-voice-4'
      ) {
        if (selection.length === 0) return;
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        const filterIdx =
          special === 'filter-voice-1'
            ? 0
            : special === 'filter-voice-2'
              ? 1
              : special === 'filter-voice-3'
                ? 2
                : 3;
        handleFilterSelection(filterIdx);
      } else if (special === 'remove-range' && !isFullMeasureSelection) {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('remove_range', 'keyboard_shortcut');
        handleRemoveRange();
      } else if (special?.startsWith('tuplet-')) {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        handleTupletShortcut(Number(special.slice('tuplet-'.length)));
      } else if (special?.startsWith('interval-')) {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        trackNoteEntry('keyboard_shortcut', 'chord');
        const interval = Number(special.slice('interval-'.length));
        const targets = entryTargetOverrideRef.current ?? selection;
        const updated = applyBulkUpdate((currScore, sel) =>
          updateNoteInScore(currScore, sel, (n) =>
            addIntervalAbove(n, interval, currScore.getKeySignatureAt(sel.measureIndex)),
          ),
        );
        const added = updated && getNoteFromScore(updated, targets[0]);
        const top = added && topPitch(added);
        if (top) audioPlayer?.playPitch(top, 500, updated.parts[targets[0].partIndex]?.instrument);
      } else if (
        isEditMode &&
        !isCmd &&
        e.shiftKey &&
        (e.key === 'T' ||
          e.key === 'K' ||
          e.key === 'M' ||
          ((e.key === 'D' || e.key === 'C') &&
            (e.altKey || isFullMeasureSelection || selection.length !== 1)))
      ) {
        e.preventDefault();
        const k = e.key.toUpperCase();
        const mode: QuickEntryMode =
          k === 'T'
            ? 'time'
            : k === 'K'
              ? 'key'
              : k === 'M'
                ? 'tempo'
                : k === 'D'
                  ? 'dynamic'
                  : 'clef';
        handleOpenQuickEntry(mode);
        return;
      } else if (isCmd && e.shiftKey && (e.key === 'k' || e.key === 'K')) {
        if (!isEditMode) return;
        e.preventDefault();
        trackEditorAction('chordSymbol', 'keyboard_shortcut');
        handleStartChordEntry();
      } else if (isCmd && e.shiftKey && !e.altKey && (e.key === 'x' || e.key === 'X')) {
        // MuseScore's Swap with clipboard.
        if (!isEditMode || !clipboardRef.current || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('swap_clipboard', 'keyboard_shortcut');
        handleSwapClipboard();
      } else if (isCmd && e.shiftKey && (e.key === 'a' || e.key === 'A')) {
        if (selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('select_similar', 'keyboard_shortcut');
        handleSelectSimilar();
      } else if (isCmd && e.key === 'k') {
        e.preventDefault();
        trackEditorAction('keySignature', 'keyboard_shortcut');
        setIsKeyDialogOpen(true);
      } else if (isCmd && e.key === 'm') {
        e.preventDefault();
        trackEditorAction('timeSignature', 'keyboard_shortcut');
        setIsTimeDialogOpen(true);
      } else if (isCmd && e.key === 'l') {
        e.preventDefault();
        trackEditorAction('lyrics', 'keyboard_shortcut');
        handleAddLyrics();
      } else if (isCmd && e.key === 'o') {
        e.preventDefault();
        trackEditorAction('open_file', 'keyboard_shortcut');
        // Opens the file picker the toolbar keeps hidden in the DOM.
        document.querySelector<HTMLInputElement>('input[type="file"]')?.click();
      } else if (isCmd && e.key === 'p') {
        e.preventDefault();
        trackEditorAction('export_pdf', 'keyboard_shortcut');
        trackDownload('pdf');
        onDownloadPDF?.();
      } else if (isCmd && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        trackEditorAction('zoomIn', 'keyboard_shortcut');
        onZoomIn();
      } else if (isCmd && e.key === '-') {
        e.preventDefault();
        trackEditorAction('zoomOut', 'keyboard_shortcut');
        onZoomOut();
      } else if (isCmd && e.key === '0') {
        e.preventDefault();
        trackEditorAction('zoomReset', 'keyboard_shortcut');
        onResetZoom();
      } else if (isCmd && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        trackEditorAction('select_all', 'keyboard_shortcut');
        handleSelectAll();
        return;
      } else if (isCmd && e.key === 'c') {
        if (selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('copy', 'keyboard_shortcut');
        handleCopy();
      } else if (isCmd && e.key === 'x') {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('cut', 'keyboard_shortcut');
        handleCut();
      } else if (isCmd && e.key === 'v') {
        if (!isEditMode || !clipboardRef.current) return;
        e.preventDefault();
        trackEditorAction('paste', 'keyboard_shortcut');
        handlePaste();
      } else if (special === 'repeat-selection' && isEditMode && selection.length > 0) {
        e.preventDefault();
        trackEditorAction('repeat', 'keyboard_shortcut');
        handleRepeatSelection();
        return;
      } else if (
        layoutConfig.scoreType === 'chordChart' &&
        isFullMeasureSelection &&
        selection.length === 1 &&
        !isCmd &&
        !e.altKey
      ) {
        // Chord Chart mode: typing builds up the chord symbol on the selected measure
        // directly (instead of triggering note-entry shortcuts like durations/articulations),
        // and Enter advances to the next measure so users can type a whole chart in one pass.
        const sel = selection[0];

        if (e.key === 'Enter') {
          e.preventDefault();
          const staff = score.parts[sel.partIndex]?.staves[sel.staffIndex];
          const nextMeasureIndex = sel.measureIndex + 1;

          if (staff && nextMeasureIndex < staff.measures.length) {
            setSelection([{ ...sel, measureIndex: nextMeasureIndex, noteIndex: 0, voiceIndex: 0 }]);
            setIsFullMeasureSelection(true);
          }
          return;
        }

        if (e.key === 'Escape') {
          e.preventDefault();
          setSelection([]);
          setIsFullMeasureSelection(false);
          return;
        }

        if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault();
          const current = getNoteAt(score, sel)?.chord || '';
          const updated = current.slice(0, -1);
          applyBulkUpdate((currScore, s) =>
            updateNoteInScore(currScore, s, (n) => n.withChord(updated || undefined)),
          );
          return;
        }

        if (e.key.length === 1 && e.key !== ' ') {
          e.preventDefault();
          const current = getNoteAt(score, sel)?.chord || '';
          applyBulkUpdate((currScore, s) =>
            updateNoteInScore(currScore, s, (n) => n.withChord(current + e.key)),
          );
          return;
        }
      } else if (special === 'clear-selection') {
        e.preventDefault();
        setSelection([]);
        setIsFullMeasureSelection(false);
        setSelectedMarking(null);
        setSelectedRoadmap(null);
        setGhostNote(null);
        return;
      } else if (special === 'system-break' || special === 'page-break') {
        if (!isEditMode || !onUpdateScore || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction(
          special === 'page-break' ? 'pageBreak' : 'systemBreak',
          'keyboard_shortcut',
        );

        const measureIndices = Array.from(new Set(selection.map((s) => s.measureIndex)));
        let newScore = score;

        for (const mIdx of measureIndices) {
          const firstSel = selection.find((s) => s.measureIndex === mIdx);
          if (!firstSel) continue;

          if (singlePartIndex !== undefined) {
            const existingOverride = newScore.parts[singlePartIndex]?.layoutOverrides?.[mIdx];
            const currentSys =
              existingOverride?.systemBreak ?? Boolean(newScore.measureMetadata[mIdx]?.systemBreak);
            const currentPage =
              existingOverride?.pageBreak ?? Boolean(newScore.measureMetadata[mIdx]?.pageBreak);
            newScore = newScore.withPartLayoutOverride(
              singlePartIndex,
              mIdx,
              special === 'page-break' ? { pageBreak: !currentPage } : { systemBreak: !currentSys },
            );
          } else {
            const toggleSys = !newScore.measureMetadata[mIdx]?.systemBreak;
            const togglePage = !newScore.measureMetadata[mIdx]?.pageBreak;

            newScore = newScore.withMeasureMetadata(
              mIdx,
              special === 'page-break' ? { pageBreak: togglePage } : { systemBreak: toggleSys },
            );
          }
        }
        onUpdateScore(newScore);
      } else if (special === 'delete' || special === 'remove-range') {
        // On whole bars, removing the range and deleting are the same: the bars go.
        // In Engrave Mode, Delete/Backspace resets engraving overrides (handled above), never deletes notes/bars.
        if (!isEditMode || isEngraveMode || !onUpdateScore) return;

        if (deleteSelectedMarking()) {
          e.preventDefault();
          trackEditorAction('delete_marking', 'keyboard_shortcut');
          return;
        }

        if (isFullMeasureSelection && selection.length > 0) {
          e.preventDefault();
          trackEditorAction('removeMeasure', 'keyboard_shortcut');
          // Double-click / Vertical measure selection: remove whole measure from score across staves
          const measureIndices = Array.from(new Set(selection.map((s) => s.measureIndex))).sort(
            (a, b) => b - a,
          );

          let newScore = score;

          for (const mIdx of measureIndices) {
            newScore = newScore.deleteMeasure(mIdx);
          }

          onUpdateScore(newScore);
          // Land on the bar that moved up into the gap, or the new last bar.
          const base = sortSelection(selection)[0];
          const measureCount =
            newScore.parts[base.partIndex]?.staves[base.staffIndex]?.measures.length ?? 0;
          setSelection(
            measureCount > 0
              ? [
                  {
                    ...base,
                    measureIndex: Math.min(
                      measureIndices[measureIndices.length - 1],
                      measureCount - 1,
                    ),
                    noteIndex: 0,
                    voiceIndex: 0,
                    pitchIndex: undefined,
                  },
                ]
              : [],
          );
          setIsFullMeasureSelection(false);
          return;
        }

        if (selection.length > 0) {
          e.preventDefault();
          trackEditorAction('delete', 'keyboard_shortcut');
          handleDeleteSelection();
        }
      } else if (
        isEditMode &&
        e.shiftKey &&
        /^Digit[1-9]$/.test(e.code) &&
        isTabSelection(score, selection)
      ) {
        // Durations keep working on tablature, one modifier away — Shift is read from the
        // physical key because Shift+1 arrives as "!" on most layouts.
        e.preventDefault();
        const durationsMap: Record<string, Duration> = {
          Digit1: Duration.Whole,
          Digit2: Duration.Half,
          Digit3: Duration.Quarter,
          Digit4: Duration.Eighth,
          Digit5: Duration.Sixteenth,
          Digit6: Duration.ThirtySecond,
          Digit7: Duration.SixtyFourth,
          Digit8: Duration.OneHundredTwentyEighth,
          Digit9: Duration.TwoHundredFiftySixth,
        };
        const dur = durationsMap[e.code];
        trackEditorAction(`duration:${dur}`, 'keyboard_shortcut');
        setToolState((prev) => ({ ...prev, duration: dur as unknown as NoteDuration }));

        if (selection.length > 0) {
          const updated = applyBulkUpdate((currScore, sel) => {
            const note = getNoteFromScore(currScore, sel);
            if (!note) return currScore;
            return currScore.changeNoteDuration(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              dur,
              note.dotCount,
              sel.voiceIndex || 0,
              !!layoutConfig.isFreeStyle,
            );
          });
          reportIfDurationRefused(updated, { duration: dur });
        }
      } else if (isEditMode && e.key === ';' && isTabSelection(score, selection)) {
        // Tablature gives 0 to the open string, so rests move to ";" as in MuseScore.
        e.preventDefault();
        trackEditorAction('rest', 'keyboard_shortcut');
        trackNoteEntry('keyboard_shortcut', 'rest');
        applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const cleanScore = removeSlursForNote(currScore, sel);
          return cleanScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            note.withRest(!note.notes[0]?.isRest).withoutTab(),
            sel.voiceIndex || 0,
          );
        });
      } else if (
        isEditMode &&
        /^[0-9]$/.test(e.key) &&
        !e.shiftKey &&
        isTabSelection(score, selection)
      ) {
        // On tablature a bare digit is a fret number, the way every tab editor works.
        // Durations move to Shift+digit, and 0 stops meaning "toggle rest" here because an
        // open string is far and away the more common thing to type.
        e.preventDefault();
        trackNoteEntry('keyboard_shortcut', 'note');
        const digit = parseInt(e.key, 10);

        applyBulkUpdate((currScore, sel) => {
          const context = getTabContext(currScore, sel);
          if (!context) return currScore;
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;

          const { fret, buffer } = accumulateFretDigit(digit, sel, fretDigitRef.current);
          fretDigitRef.current = buffer;

          const string = clampString(currentString(note, sel), context.stringCount);
          const voiced = note.notes[0]?.isRest ? note.withRest(false) : note;

          return currScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            voiced.withTab(fret, string, sel.pitchIndex, context.tuning, context.capo),
            sel.voiceIndex || 0,
          );
        });
      } else if (isEditMode && action?.type === 'duration') {
        e.preventDefault();
        const dur = action.value;
        trackEditorAction(`duration:${dur}`, 'keyboard_shortcut');
        setToolState((prev) => ({ ...prev, duration: dur as unknown as NoteDuration }));

        if (selection.length > 0) {
          const updated = applyBulkUpdate((currScore, sel) => {
            const part = currScore.parts[sel.partIndex];
            if (!part) return currScore;
            const note = getNoteFromScore(currScore, sel);
            if (!note) return currScore;
            return currScore.changeNoteDuration(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              dur,
              note.dotCount,
              sel.voiceIndex || 0,
              !!layoutConfig.isFreeStyle,
            );
          });
          reportIfDurationRefused(updated, { duration: dur });
        }
      } else if (isEditMode && special === 'rest-mode') {
        e.preventDefault();
        trackEditorAction('rest', 'keyboard_shortcut');
        const newVal = !toolState.isRest;
        if (newVal) trackNoteEntry('keyboard_shortcut', 'rest');
        setToolState((prev) => ({ ...prev, isRest: newVal }));
        if (selection.length > 0) {
          applyBulkUpdate((currScore, sel) => {
            const part = currScore.parts[sel.partIndex];
            if (!part) return currScore;
            const note = getNoteFromScore(currScore, sel);
            if (!note) return currScore;

            const cleanScore = newVal ? removeSlursForNote(currScore, sel) : currScore;
            const newNote = note.withRest(newVal);
            return cleanScore.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              newNote,
              sel.voiceIndex || 0,
            );
          });
        }
      } else if (isEditMode && special === 'toggle-dot') {
        e.preventDefault();
        trackEditorAction('dot', 'keyboard_shortcut');
        handleDottedChangeWithFeedback(toolState.dotCount ? 0 : 1);
      } else if (isEditMode && special === 'enharmonic') {
        e.preventDefault();
        trackEditorAction('enharmonic', 'keyboard_shortcut');
        if (selection.length > 0) {
          applyBulkUpdate((currScore, sel) => {
            return updateNoteInScore(currScore, sel, (n, pitchIndex) =>
              n.toggleEnharmonic(pitchIndex),
            );
          });
        }
      } else if (special === 'pitch-up') {
        if (!isEditMode || isEngraveMode) return;
        e.preventDefault();
        trackNoteEntry('keyboard_shortcut', 'pitch_change');

        // On a drum staff a semitone means nothing: the arrow steps the hit to the next drum
        // up the kit instead — snare to cross-stick, ride to its bell, hi-hat to open hi-hat.
        const drumTargets = entryTargetOverrideRef.current ?? selection;
        const drumPart =
          drumTargets.length > 0 ? kitPiecesForPart(score, drumTargets[0].partIndex) : undefined;

        if (drumPart) {
          let stepped = score;
          let heard: number | undefined;

          for (const sel of drumTargets) {
            const pieces = kitPiecesForPart(stepped, sel.partIndex);
            const note = getNoteFromScore(stepped, sel);
            const moved = pieces && note && stepDrum(note, pieces, 'up', sel.pitchIndex);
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

        // Transpose Up
        const isShift = e.shiftKey;
        const isCtrlOrCmd = e.ctrlKey || e.metaKey;

        applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const staff = currScore.parts[sel.partIndex]?.staves[sel.staffIndex];
          if (!staff) return currScore;

          if (staff.clef === Clef.Tab) {
            const context = getTabContext(currScore, sel);
            if (!context) return currScore;
            const targetIndex =
              sel.pitchIndex !== undefined &&
              sel.pitchIndex >= 0 &&
              sel.pitchIndex < note.notes.length
                ? sel.pitchIndex
                : 0;
            const targetNote = note.notes[targetIndex];

            if (e.altKey && isShift) {
              // Alt+Shift nudges the fret itself, and the pitch follows it.
              const newFret = Math.max(0, (targetNote.fret ?? 0) + 1);
              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                note.withTab(
                  newFret,
                  targetNote.string ?? 1,
                  targetIndex,
                  context.tuning,
                  context.capo,
                ),
                sel.voiceIndex || 0,
              );
            }

            if (isCtrlOrCmd) {
              // Move the note to the neighbouring string without changing what it sounds.
              // Strings are numbered from the top down, so going up the staff means a
              // lower string number.
              const nextString = clampString((targetNote.string ?? 1) + -1, context.stringCount);
              if (nextString === targetNote.string) return currScore;
              const midi = targetNote.pitch?.midiNumber;
              if (midi === undefined) return currScore;
              const open = openStringMidi(context.tuning, nextString, context.capo);
              const newFret = open === null ? -1 : midi - open;
              // Refuse rather than invent: the pitch simply is not on that string.
              if (newFret < 0 || newFret > DEFAULT_MAX_FRET) return currScore;

              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                note.withTab(newFret, nextString, targetIndex, context.tuning, context.capo),
                sel.voiceIndex || 0,
              );
            }

            // Plain arrows change the pitch, exactly as on a pitched staff, and the fret
            // is re-derived so the number under the player's eye matches the sound.
            const moved = isShift
              ? note.transpose(1, sel.pitchIndex)
              : note.transposeDiatonic(1, sel.pitchIndex);

            return currScore.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              moved.withTabFromPitch(context.tuning, context.capo, targetNote.fret),
              sel.voiceIndex || 0,
            );
          }

          let transposed: NoteSet;

          if (isCtrlOrCmd) {
            transposed = note.transposeOctave(1, sel.pitchIndex);
          } else if (isShift) {
            transposed = note.transpose(1, sel.pitchIndex);
          } else {
            transposed = note.transposeDiatonic(1, sel.pitchIndex);
          }

          return currScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            transposed,
            sel.voiceIndex || 0,
          );
        });

        // Play feedback (only for one)
        const heard = entryTargetOverrideRef.current ?? selection;

        if (audioPlayer && heard.length > 0) {
          const last = heard[heard.length - 1];
          const note = getNoteFromScore(score, last);

          if (note) {
            const targetNote =
              last.pitchIndex !== undefined &&
              last.pitchIndex >= 0 &&
              last.pitchIndex < note.notes.length
                ? note.notes[last.pitchIndex]
                : note.notes[0];
            let playPitch: Pitch | undefined;
            if (isCtrlOrCmd) playPitch = targetNote.transposeOctave(1).pitch;
            else if (isShift) playPitch = targetNote.transpose(1).pitch;
            else playPitch = targetNote.transposeDiatonic(1).pitch;

            if (playPitch)
              audioPlayer.playPitch(playPitch, undefined, score.parts[last.partIndex]?.instrument);
          }
        }
      } else if (special === 'pitch-down') {
        if (!isEditMode || isEngraveMode) return;
        e.preventDefault();
        trackNoteEntry('keyboard_shortcut', 'pitch_change');

        // On a drum staff a semitone means nothing: the arrow steps the hit to the next drum
        // down the kit instead — snare to cross-stick, ride to its bell, hi-hat to open hi-hat.
        const drumTargets = entryTargetOverrideRef.current ?? selection;
        const drumPart =
          drumTargets.length > 0 ? kitPiecesForPart(score, drumTargets[0].partIndex) : undefined;

        if (drumPart) {
          let stepped = score;
          let heard: number | undefined;

          for (const sel of drumTargets) {
            const pieces = kitPiecesForPart(stepped, sel.partIndex);
            const note = getNoteFromScore(stepped, sel);
            const moved = pieces && note && stepDrum(note, pieces, 'down', sel.pitchIndex);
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

        // Transpose Down
        const isShift = e.shiftKey;
        const isCtrlOrCmd = e.ctrlKey || e.metaKey;

        applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const staff = currScore.parts[sel.partIndex]?.staves[sel.staffIndex];
          if (!staff) return currScore;

          if (staff.clef === Clef.Tab) {
            const context = getTabContext(currScore, sel);
            if (!context) return currScore;
            const targetIndex =
              sel.pitchIndex !== undefined &&
              sel.pitchIndex >= 0 &&
              sel.pitchIndex < note.notes.length
                ? sel.pitchIndex
                : 0;
            const targetNote = note.notes[targetIndex];

            if (e.altKey && isShift) {
              // Alt+Shift nudges the fret itself, and the pitch follows it.
              const newFret = Math.max(0, (targetNote.fret ?? 0) - 1);
              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                note.withTab(
                  newFret,
                  targetNote.string ?? 1,
                  targetIndex,
                  context.tuning,
                  context.capo,
                ),
                sel.voiceIndex || 0,
              );
            }

            if (isCtrlOrCmd) {
              // Move the note to the neighbouring string without changing what it sounds.
              // Strings are numbered from the top down, so going down the staff means a
              // higher string number.
              const nextString = clampString((targetNote.string ?? 1) + 1, context.stringCount);
              if (nextString === targetNote.string) return currScore;
              const midi = targetNote.pitch?.midiNumber;
              if (midi === undefined) return currScore;
              const open = openStringMidi(context.tuning, nextString, context.capo);
              const newFret = open === null ? -1 : midi - open;
              // Refuse rather than invent: the pitch simply is not on that string.
              if (newFret < 0 || newFret > DEFAULT_MAX_FRET) return currScore;

              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                note.withTab(newFret, nextString, targetIndex, context.tuning, context.capo),
                sel.voiceIndex || 0,
              );
            }

            // Plain arrows change the pitch, exactly as on a pitched staff, and the fret
            // is re-derived so the number under the player's eye matches the sound.
            const moved = isShift
              ? note.transpose(-1, sel.pitchIndex)
              : note.transposeDiatonic(-1, sel.pitchIndex);

            return currScore.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              moved.withTabFromPitch(context.tuning, context.capo, targetNote.fret),
              sel.voiceIndex || 0,
            );
          }

          let transposed: NoteSet;

          if (isCtrlOrCmd) {
            transposed = note.transposeOctave(-1, sel.pitchIndex);
          } else if (isShift) {
            transposed = note.transpose(-1, sel.pitchIndex);
          } else {
            transposed = note.transposeDiatonic(-1, sel.pitchIndex);
          }

          return currScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            transposed,
            sel.voiceIndex || 0,
          );
        });

        const heard = entryTargetOverrideRef.current ?? selection;

        if (audioPlayer && heard.length > 0) {
          const last = heard[heard.length - 1];
          const note = getNoteFromScore(score, last);

          if (note) {
            const targetNote =
              last.pitchIndex !== undefined &&
              last.pitchIndex >= 0 &&
              last.pitchIndex < note.notes.length
                ? note.notes[last.pitchIndex]
                : note.notes[0];
            let playPitch: Pitch | undefined;
            if (isCtrlOrCmd) playPitch = targetNote.transposeOctave(-1).pitch;
            else if (isShift) playPitch = targetNote.transpose(-1).pitch;
            else playPitch = targetNote.transposeDiatonic(-1).pitch;

            if (playPitch)
              audioPlayer.playPitch(playPitch, undefined, score.parts[last.partIndex]?.instrument);
          }
        }
      } else if (special === 'move-right') {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();

        // From a range, step on from its far end rather than from inside it.
        const baseSel = isFullMeasureSelection
          ? selection[0]
          : sortSelection(selection)[selection.length - 1];

        if (isFullMeasureSelection) {
          setIsFullMeasureSelection(false);
        }

        const part = score.parts[baseSel.partIndex];
        const staff = part?.staves[baseSel.staffIndex];
        if (!staff) return;

        const measure = staff.measures[baseSel.measureIndex];
        const vIdx = baseSel.voiceIndex || 0;
        const voice = measure?.getVoice(vIdx) || [];

        let nextSel: NoteSelection;

        if (baseSel.noteIndex < voice.length - 1) {
          nextSel = { ...baseSel, noteIndex: baseSel.noteIndex + 1 };
        } else if (baseSel.measureIndex < staff.measures.length - 1) {
          const nextMeasure = staff.measures[baseSel.measureIndex + 1];
          const nextVIdx = nextMeasure?.getVoice(vIdx)?.length ? vIdx : 0;
          nextSel = {
            ...baseSel,
            measureIndex: baseSel.measureIndex + 1,
            noteIndex: 0,
            voiceIndex: nextVIdx,
          };
        } else {
          nextSel = { ...baseSel };
        }
        setSelection([nextSel]);
        playSelectedNote(score, nextSel, audioPlayer);
      } else if (special === 'move-left') {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();

        const baseSel = isFullMeasureSelection ? selection[0] : sortSelection(selection)[0];

        if (isFullMeasureSelection) {
          setIsFullMeasureSelection(false);
        }

        const part = score.parts[baseSel.partIndex];
        const staff = part?.staves[baseSel.staffIndex];
        if (!staff) return;

        let prevSel: NoteSelection;

        if (baseSel.noteIndex > 0) {
          prevSel = { ...baseSel, noteIndex: baseSel.noteIndex - 1 };
        } else if (baseSel.measureIndex > 0) {
          const prevMeasure = staff.measures[baseSel.measureIndex - 1];
          const vIdx = baseSel.voiceIndex || 0;
          const prevVIdx = prevMeasure?.getVoice(vIdx)?.length ? vIdx : 0;
          const prevVoice = prevMeasure?.getVoice(prevVIdx) || [];
          prevSel = {
            ...baseSel,
            measureIndex: baseSel.measureIndex - 1,
            noteIndex: Math.max(0, prevVoice.length - 1),
            voiceIndex: prevVIdx,
          };
        } else {
          prevSel = { ...baseSel };
        }
        setSelection([prevSel]);
        playSelectedNote(score, prevSel, audioPlayer);
      } else if (!isCmd && !e.altKey && /^[a-gA-G]$/.test(e.key)) {
        if (!isEditMode || !onUpdateScore) return;
        e.preventDefault();

        // On a drum staff the letters name drums, not pitches: A hi-hat, B bass drum, C crash,
        // D snare, E ride, F floor tom, G high tom — and on a single-instrument line, any letter
        // is that instrument.
        const drumPieces =
          selection.length === 1 ? kitPiecesForPart(score, selection[0].partIndex) : undefined;

        if (drumPieces) {
          const piece = kitPieceForKey(drumPieces, e.key);

          if (piece && enterDrumPiece(piece, e.shiftKey)) {
            trackNoteEntry('keyboard_shortcut', e.shiftKey ? 'chord' : 'note');
          }
          return;
        }

        const noteName = e.key.toUpperCase();
        // Shift+letter stacks a pitch onto the note under the cursor instead of
        // replacing it, which is how chords are typed in MuseScore and Dorico.
        const addToChord = e.shiftKey;

        if (addToChord && selection.length === 1) {
          const target = chordEntryTarget(score, selection[0]);
          const chord = target && getNoteFromScore(score, target);
          const top = chord && topPitch(chord);

          // With nothing to stack onto — a rest at the start of the voice — the letter is
          // entered as a plain note below.
          if (target && top) {
            const newPitch = pitchForLetter(
              noteName,
              top,
              'above',
              score.getKeySignatureAt(target.measureIndex),
            );
            audioPlayer?.playPitch(newPitch, 500, score.parts[target.partIndex]?.instrument);
            const stacked = updateNoteInScore(score, target, (n) =>
              n.withNotes([...n.notes, new Note(n.duration, newPitch, false, n.dotCount)]),
            );
            const pitchIndex = getNoteFromScore(stacked, target)?.notes.findIndex(
              (n) => n.pitch?.midiNumber === newPitch.midiNumber,
            );
            onUpdateScore(stacked);
            trackNoteEntry('keyboard_shortcut', 'chord');
            lastEnteredRef.current = {
              entered: { ...target, pitchIndex: pitchIndex !== -1 ? pitchIndex : undefined },
              cursor: selection[0],
            };
            return;
          }
        }

        // The common case — typing onto the cursor rest — goes in at the chosen duration and,
        // when it outlasts the bar, is tied over the barline instead of being cut short.
        const cursorSel = selection.length === 1 ? selection[0] : null;
        const cursorNote = cursorSel && getNoteFromScore(score, cursorSel);

        if (cursorSel && cursorNote?.isRest && !toolState.isInsertMode) {
          const rawPitch = pitchForLetter(
            noteName,
            letterEntryReference(score, cursorSel),
            'nearest',
            score.getKeySignatureAt(cursorSel.measureIndex),
          );
          // Only a chosen accidental replaces the key's: applying "none" would turn the F♯ that
          // D major gives an F into F♮.
          const pitchedNote = toolState.accidental
            ? cursorNote.withPitch(rawPitch).applyAccidental(toolState.accidental)
            : cursorNote.withPitch(rawPitch);
          const soundPitch = pitchedNote.notes[0]?.pitch ?? rawPitch;
          audioPlayer?.playPitch(soundPitch, 500, score.parts[cursorSel.partIndex]?.instrument);

          const result = enterNote(
            score,
            cursorSel,
            pitchedNote,
            toolState.duration as Duration,
            toolState.dotCount,
            { tieOverBarline: !layoutConfig.isFreeStyle },
          );
          onUpdateScore(result.score);
          trackNoteEntry('keyboard_shortcut', 'note');
          setSelection([result.cursor]);
          lastEnteredRef.current = { entered: result.entered, cursor: result.cursor };
          return;
        }

        const updatedScore = applyBulkUpdate(
          (currScore, sel) => {
            const note = getNoteFromScore(currScore, sel);
            if (!note) return currScore;
            const vIdx = sel.voiceIndex || 0;

            // A stacked letter goes above the chord's top note; otherwise the octave is
            // the one nearest the previous note, so typing up a scale keeps going up.
            const chordTop = addToChord && !note.isRest ? topPitch(note) : undefined;
            const keySignature = currScore.getKeySignatureAt(sel.measureIndex);
            const rawPitch = chordTop
              ? pitchForLetter(noteName, chordTop, 'above', keySignature)
              : pitchForLetter(
                  noteName,
                  letterEntryReference(currScore, sel),
                  'nearest',
                  keySignature,
                );

            const accidental = toolState.accidental || undefined;
            const soundPitch = accidental
              ? rawPitch.withAlter(alterForAccidental(accidental))
              : rawPitch;

            // Play the new pitch
            audioPlayer?.playPitch(soundPitch, 500, currScore.parts[sel.partIndex]?.instrument);

            if (addToChord && !note.isRest) {
              const plainChordNote = new Note(note.duration, rawPitch, false, note.dotCount);
              const chordNote = accidental
                ? plainChordNote.applyAccidental(accidental)
                : plainChordNote;
              const soundMidi = chordNote.pitch?.midiNumber ?? soundPitch.midiNumber;
              const alreadyPresent = note.notes.some(
                (n) => n.pitch && n.pitch.midiNumber === soundMidi,
              );
              if (alreadyPresent) return currScore;

              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                note.withNotes([...note.notes, chordNote]),
                vIdx,
              );
            }

            // withPitch handles setting isRest=false
            let newNote = accidental
              ? note.withPitch(rawPitch).applyAccidental(accidental)
              : note.withPitch(rawPitch);

            // A rest takes the chosen duration, cut to what is left of the bar.
            if (note.isRest) {
              const measure =
                currScore.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
              const ts = currScore.getTimeSignatureAt(sel.measureIndex);
              const toolDuration = toolState.duration as Duration;

              if (measure) {
                const remaining =
                  (ts.beats * 4) / ts.beatType - measure.getNoteOffset(vIdx, sel.noteIndex);
                const requestedVal = calculateDurationValue(toolDuration, toolState.dotCount);

                if (requestedVal > remaining + 0.001) {
                  const parts = decomposeDuration(remaining);

                  if (parts.length > 0) {
                    newNote = newNote.withDuration(parts[0].duration, parts[0].dotCount);
                  }
                } else {
                  newNote = newNote.withDuration(toolDuration, toolState.dotCount);
                }
              }
            }

            if (toolState.isInsertMode) {
              return currScore.insertNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                newNote,
                vIdx,
                !layoutConfig.isFreeStyle,
              );
            } else {
              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                newNote,
                vIdx,
              );
            }
          },
          false,
          false,
        );

        if (!updatedScore) return;
        let finalScore = updatedScore;

        // Move the cursor on, keeping the note just typed as the target of arrows.
        if (!addToChord && selection.length === 1) {
          const next = nextEntrySlot(updatedScore, selection[0]);
          finalScore = next.score;
          setSelection([next.sel]);
          lastEnteredRef.current = { entered: selection[0], cursor: next.sel };
        }
        onUpdateScore(finalScore);
        trackNoteEntry('keyboard_shortcut', addToChord ? 'chord' : 'note');
      } else if (special === 'duration-up') {
        if (!isEditMode) return;
        e.preventDefault();
        trackEditorAction('duration-up', 'keyboard_shortcut');
        // Duration up
        let requestedDuration: Duration | undefined;
        const updated = applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const vIdx = sel.voiceIndex || 0;

          const order = [
            ...(advancedPalette
              ? [
                  Duration.TwoHundredFiftySixth,
                  Duration.OneHundredTwentyEighth,
                  Duration.SixtyFourth,
                  Duration.ThirtySecond,
                ]
              : []),
            Duration.Sixteenth,
            Duration.Eighth,
            Duration.Quarter,
            Duration.Half,
            Duration.Whole,
            Duration.Breve,
            ...(advancedPalette ? [Duration.Longa] : []),
          ];
          const idx = order.indexOf(note.duration);

          if (idx < order.length - 1) {
            const newDur = order[idx + 1];

            if (sel === selection[0]) {
              requestedDuration = newDur;
              setToolState((prev) => ({ ...prev, duration: newDur as NoteDuration }));
            }
            return currScore.changeNoteDuration(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              newDur,
              note.dotCount,
              vIdx,
              !!layoutConfig.isFreeStyle,
            );
          }
          return currScore;
        });
        if (requestedDuration) reportIfDurationRefused(updated, { duration: requestedDuration });
      } else if (special === 'duration-down') {
        if (!isEditMode) return;
        e.preventDefault();
        trackEditorAction('duration-down', 'keyboard_shortcut');
        // Duration down
        let requestedDuration: Duration | undefined;
        const updated = applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const vIdx = sel.voiceIndex || 0;

          const order = [
            ...(advancedPalette
              ? [
                  Duration.TwoHundredFiftySixth,
                  Duration.OneHundredTwentyEighth,
                  Duration.SixtyFourth,
                  Duration.ThirtySecond,
                ]
              : []),
            Duration.Sixteenth,
            Duration.Eighth,
            Duration.Quarter,
            Duration.Half,
            Duration.Whole,
            Duration.Breve,
            ...(advancedPalette ? [Duration.Longa] : []),
          ];
          const idx = order.indexOf(note.duration);

          if (idx > 0) {
            const newDur = order[idx - 1];

            if (sel === selection[0]) {
              requestedDuration = newDur;
              setToolState((prev) => ({ ...prev, duration: newDur as NoteDuration }));
            }
            return currScore.changeNoteDuration(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              newDur,
              note.dotCount,
              vIdx,
              !!layoutConfig.isFreeStyle,
            );
          }
          return currScore;
        });
        if (requestedDuration) reportIfDurationRefused(updated, { duration: requestedDuration });
      } else if (isEditMode && action?.type === 'accidental') {
        e.preventDefault();
        trackEditorAction(`accidental:${action.value ?? 'none'}`, 'keyboard_shortcut');
        handleAccidentalChange(action.value);
      } else if (isEditMode && action?.type === 'articulation') {
        e.preventDefault();
        trackEditorAction(`articulation:${action.value}`, 'keyboard_shortcut');
        handleArticulationChange(toolState.articulation === action.value ? null : action.value);
      } else if (isEditMode && action?.type === 'ornament') {
        e.preventDefault();
        trackEditorAction(`ornament:${action.value}`, 'keyboard_shortcut');
        handleOrnamentChange(toolState.ornament === action.value ? null : action.value);
      } else if (isEditMode && action?.type === 'bowing') {
        e.preventDefault();
        trackEditorAction(`bowing:${action.value}`, 'keyboard_shortcut');
        handleBowingChange(toolState.bowing === action.value ? null : action.value);
      } else if (isEditMode && special === 'slur') {
        e.preventDefault();
        trackEditorAction('slur', 'keyboard_shortcut');
        handleSlurChange(!toolState.isSlurred);
      } else if (isEditMode && special === 'tie') {
        e.preventDefault();
        trackEditorAction('tie', 'keyboard_shortcut');
        handleTieChange(!toolState.tie);
      } else if (isEditMode && special === 'cross-staff-up') {
        e.preventDefault();
        trackEditorAction('cross_staff_up', 'keyboard_shortcut');
        requirePremium('Cross-staff notation', () => handleCrossStaffMove('up'));
      } else if (isEditMode && special === 'cross-staff-down') {
        e.preventDefault();
        trackEditorAction('cross_staff_down', 'keyboard_shortcut');
        requirePremium('Cross-staff notation', () => handleCrossStaffMove('down'));
      } else if (isEditMode && special === 'cross-staff-reset') {
        e.preventDefault();
        trackEditorAction('cross_staff_reset', 'keyboard_shortcut');
        handleCrossStaffReset();
      } else if (special === 'select-extend-left' || special === 'select-extend-right') {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();

        const extended = extendSelection(
          score,
          selection,
          selectionAnchorRef.current,
          special === 'select-extend-right',
        );
        if (!extended) return;
        selectionAnchorRef.current = extended.anchor;
        setIsFullMeasureSelection(false);
        setSelection(extended.selection);
        const edge =
          extended.selection.length > 0 && sameNotePosition(extended.anchor, extended.selection[0])
            ? extended.selection[extended.selection.length - 1]
            : extended.selection[0];
        if (edge) playSelectedNote(score, edge, audioPlayer);
      } else if (special === 'navigate-up' || special === 'navigate-down') {
        // Step between the voices of a measure and then between staves, so a
        // grand staff or a divisi part is reachable without the mouse.
        if (!isEditMode || selection.length !== 1) return;
        e.preventDefault();

        const sel = selection[0];
        const delta = special === 'navigate-up' ? -1 : 1;
        const measure =
          score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
        if (!measure) return;

        const vIdx = sel.voiceIndex || 0;
        const orderedVoices: { voiceIndex: number; voice: NoteSet[] }[] = [
          ...(measure.ossiaVoices ?? []).map((voice, idx) => ({
            voiceIndex: OSSIA_VOICE_OFFSET + idx,
            voice,
          })),
          ...measure.voices.map((voice, idx) => ({
            voiceIndex: idx,
            voice,
          })),
          ...(measure.divisiVoices ?? []).map((voice, idx) => ({
            voiceIndex: DIVISI_VOICE_OFFSET + idx,
            voice,
          })),
        ].filter((entry) => entry.voice && entry.voice.length > 0);

        const currentOrderIdx = orderedVoices.findIndex((entry) => entry.voiceIndex === vIdx);
        const siblingEntry =
          currentOrderIdx !== -1 ? orderedVoices[currentOrderIdx + delta] : undefined;

        if (siblingEntry) {
          const nextSel: NoteSelection = {
            ...sel,
            voiceIndex: siblingEntry.voiceIndex,
            noteIndex: Math.min(sel.noteIndex, siblingEntry.voice.length - 1),
            pitchIndex: undefined,
          };
          setSelection([nextSel]);
          playSelectedNote(score, nextSel, audioPlayer);
          if (siblingEntry.voiceIndex < OSSIA_VOICE_OFFSET) {
            setActiveVoice(siblingEntry.voiceIndex);
          }
          return;
        }

        // No neighbouring voice, so cross to the next staff of this part and, past
        // its edge, to the adjacent part.
        let partIndex = sel.partIndex;
        let staffIndex = sel.staffIndex + delta;

        while (partIndex >= 0 && partIndex < score.parts.length) {
          const staves = score.parts[partIndex].staves;

          if (staffIndex >= 0 && staffIndex < staves.length) {
            const target = staves[staffIndex].measures[sel.measureIndex];
            const targetVoiceIndex =
              delta < 0 && target?.divisiVoices && target.divisiVoices.length > 0
                ? DIVISI_VOICE_OFFSET + target.divisiVoices.length - 1
                : 0;
            const targetVoice = target?.getVoice(targetVoiceIndex) || [];

            if (targetVoice.length > 0) {
              const nextSel: NoteSelection = {
                ...sel,
                partIndex,
                staffIndex,
                voiceIndex: targetVoiceIndex,
                noteIndex: Math.min(sel.noteIndex, targetVoice.length - 1),
                pitchIndex: undefined,
              };
              setSelection([nextSel]);
              playSelectedNote(score, nextSel, audioPlayer);
              setActiveVoice(0);
            }
            return;
          }

          partIndex += delta;
          if (partIndex < 0 || partIndex >= score.parts.length) return;
          const nextStaves = score.parts[partIndex].staves;
          staffIndex = delta > 0 ? 0 : nextStaves.length - 1;
        }
      } else if (e.shiftKey && e.code === 'Digit3') {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('tuplet-3', 'keyboard_shortcut');

        // Sort selection to determine order
        const sortedSel = [...selection].sort((a, b) => {
          if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
          if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
          if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
          return a.noteIndex - b.noteIndex;
        });

        // Determine add/remove based on first note
        const firstSel = sortedSel[0];
        const firstNote = getNoteFromScore(score, firstSel);
        const shouldRemove = !!firstNote?.tuplet;

        applyBulkUpdate((currScore, sel) => {
          // Find position in sorted selection
          const idx = sortedSel.findIndex(
            (s) =>
              s.partIndex === sel.partIndex &&
              s.staffIndex === sel.staffIndex &&
              s.measureIndex === sel.measureIndex &&
              s.noteIndex === sel.noteIndex &&
              s.voiceIndex === sel.voiceIndex,
          );

          let type: 'start' | 'middle' | 'stop' = 'middle';
          if (idx === 0) type = 'start';
          if (idx === sortedSel.length - 1) type = 'stop';
          if (sortedSel.length === 1) type = 'start';

          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const vIdx = sel.voiceIndex || 0;

          const newNote = shouldRemove
            ? note.withTuplet(undefined)
            : note.withTuplet({ actual: 3, normal: 2, type });

          return currScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            newNote,
            vIdx,
            !layoutConfig.isFreeStyle,
          );
        });
      } else if (special === 'play-pause') {
        e.preventDefault();
        trackEditorAction('play_pause', 'keyboard_shortcut');
        if (isPlaying) {
          onStop?.();
        } else {
          handlePlayInternal();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selection,
    score,
    onUpdateScore,
    isEditMode,
    isPlaying,
    onPlay,
    onStop,
    audioPlayer,
    isFullMeasureSelection,
    hasNotationSelection,
    advancedPalette,
    activeProfile,
    toolState,
    deleteSelectedMarking,
    isConductorStage,
    viewMode,
    scrollToMeasure,
    currentVisibleMeasure,
    enterDrumPiece,
  ]);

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

  const orientation = useMemo(
    () =>
      isPhone || new URLSearchParams(window.location.search).get('palettePosition') === 'horizontal'
        ? 'horizontal'
        : 'vertical',
    [isPhone],
  );

  // The note the guitar palette reflects: technique toggles show the state of what is
  // selected, so they read as "this note is muted" rather than a mode you switch on.
  const selectedTabNote =
    effectiveActionSelection.length > 0
      ? (() => {
          const sel = effectiveActionSelection[0];
          const noteSet = getNoteFromScore(score, sel);
          if (!noteSet) return null;
          const index = sel.pitchIndex ?? 0;
          return noteSet.notes[index] ?? noteSet.notes[0] ?? null;
        })()
      : null;

  // These four feed the toolbar and were rebuilt on every render — a fresh object or array
  // each time, which is enough on its own to re-render the whole palette. They change only
  // with the tool state or the selected measure's metadata.
  const selectedMeasureMetadata =
    selection.length > 0 ? score.measureMetadata[selection[0].measureIndex] : undefined;

  const accidentalDisplay = useMemo(
    () => ({
      cautionary: toolState.isCautionaryAccidental,
      parenthesized: toolState.isCautionaryAccidental,
      bracketed: toolState.isBracketedAccidental,
    }),
    [toolState.isCautionaryAccidental, toolState.isBracketedAccidental],
  );

  const roadmapDirections = useMemo(
    () => selectedMeasureMetadata?.roadmapDirections ?? EMPTY_STRING_LIST,
    [selectedMeasureMetadata],
  );

  const currentVoltaNumbers = useMemo(
    () => selectedMeasureMetadata?.volta?.numbers ?? EMPTY_NUMBER_LIST,
    [selectedMeasureMetadata],
  );

  const currentRepeatTypes = useMemo(
    () => (selectedMeasureMetadata?.repeats ?? []).map((r) => r.type),
    [selectedMeasureMetadata],
  );

  const toolbarProps = {
    onInsertBlock: (block: MusicBlock) => {
      if (!onUpdateScore) return;
      const insertionIndex = selection[0]?.measureIndex ?? score.getMeasureCount();
      const measures = block.measures.map((data) => Measure.fromJSON(data));
      onUpdateScore(score.insertBlocks(measures, insertionIndex));
      trackNoteEntry('kids_block', 'note', Math.max(1, block.measures.length));
      setSelection([]);
    },
    onShortcuts: () => setIsShortcutsDialogOpen(true),
    isInsertMode: toolState.isInsertMode,
    onToggleInsertMode: (isInsert: boolean) => {
      setToolState((prev) => ({ ...prev, isInsertMode: isInsert }));
      if (onToggleInsertMode) {
        onToggleInsertMode(isInsert);
      }
    },
    selectedDuration: toolState.duration,
    onDurationChange: (d: Duration) => {
      setToolState((prev) => ({ ...prev, duration: d as unknown as NoteDuration }));
      if (selection.length > 0 && onUpdateScore) {
        const updated = applyBulkUpdate((currScore, sel) => {
          return currScore.changeNoteDuration(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            d,
            0,
            sel.voiceIndex || 0,
            !!layoutConfig.isFreeStyle,
          );
        });
        reportIfDurationRefused(updated, { duration: d });
      }
    },
    isRestMode: toolState.isRest,
    onRestModeChange: (r: boolean) => {
      setToolState((prev) => ({ ...prev, isRest: r }));
      if (selection.length > 0 && onUpdateScore) {
        applyBulkUpdate((currScore, sel) => {
          const cleanScore = r ? removeSlursForNote(currScore, sel) : currScore;
          return updateNoteInScore(cleanScore, sel, (n) => n.withRest(r));
        });
      }
    },
    selectedAccidental: toolState.accidental,
    onAccidentalChange: handleAccidentalChange,
    accidentalDisplay: accidentalDisplay,
    onAccidentalDisplayChange: handleAccidentalDisplayChange,
    selectedArticulation: toolState.articulation,
    onArticulationChange: handleArticulationChange,
    selectedFermataShape: toolState.fermataShape ?? null,
    onFermataShapeChange: handleFermataShapeChange,
    selectedDynamic:
      selectedMarking?.kind === 'dynamic' && selection.length === 0
        ? (getNoteFromScore(score, selectedMarking.start)?.notes[0]?.dynamic ?? null)
        : toolState.dynamic,
    onDynamicChange: (val: string | null) => {
      // With a dynamic mark selected, the button rewrites that mark (or takes it away).
      if (selectedMarking?.kind === 'dynamic' && selection.length === 0 && onUpdateScore) {
        const next = val
          ? replaceDynamic(score, selectedMarking, val as Dynamic)
          : deleteMarking(score, selectedMarking);
        if (next) onUpdateScore(next);
        return;
      }
      handleDynamicChange(val);
    },
    isTied: toolState.tie,
    onTieChange: handleTieChange,
    isSlurred: toolState.isSlurred,
    onSlurChange: handleSlurChange,
    isTieDashed:
      effectiveActionSelection.length > 0 &&
      (getNoteFromScore(score, effectiveActionSelection[0])?.notes.some((n) =>
        (n.tieSpans ?? []).some((ts) => ts.lineType === 'dashed'),
      ) ??
        false),
    onTieDashedChange: handleTieDashedChange,
    isSlurDashed:
      effectiveActionSelection.length > 0 &&
      ((getNoteFromScore(score, effectiveActionSelection[0])?.slurs ?? []).some(
        (s) => s.placement === 'start' && s.lineType === 'dashed',
      ) ??
        false),
    onSlurDashedChange: handleSlurDashedChange,
    isSlurSCurve:
      effectiveActionSelection.length > 0 &&
      ((getNoteFromScore(score, effectiveActionSelection[0])?.slurs ?? []).some(
        (s) => s.placement === 'start' && s.sCurve,
      ) ??
        false),
    onSlurSCurveChange: handleSlurSCurveChange,
    dotCount: toolState.dotCount || 0,
    onDottedChange: handleDottedChangeWithFeedback,
    selectedOrnament: toolState.ornament,
    onOrnamentChange: handleOrnamentChange,
    selectedHairpin: toolState.hairpin,
    onHairpinChange: handleHairpinChange,
    selectedTextHairpin: toolState.textHairpin,
    onTextHairpinChange: handleTextHairpinChange,
    selectedGlissando: toolState.glissando,
    onGlissandoChange: handleGlissandoChange,
    selectedArpeggio: toolState.arpeggio,
    onArpeggioChange: handleArpeggioChange,
    selectedOttava: toolState.ottava,
    onOttavaChange: handleOttavaChange,
    selectedPedal: toolState.pedal,
    selectedPedalPlacement: toolState.pedalPlacement,
    onPedalChange: handlePedalChange,
    selectedPedalStyle: toolState.pedalStyle,
    onPedalStyleChange: handlePedalStyleChange,
    onPedalEventChange: handlePedalEventChange,
    activeVoice,
    onVoiceChange: handleVoiceChange,
    isGrace:
      effectiveActionSelection.length > 0
        ? Boolean(getNoteFromScore(score, effectiveActionSelection[0])?.isGrace)
        : toolState.isGrace,
    onGraceChange: (val: boolean) => {
      setToolState((prev) => ({ ...prev, isGrace: val, isCue: val ? false : prev.isCue }));
      if (effectiveActionSelection.length > 0) {
        applyBulkUpdate((currScore, sel) => {
          return updateNoteInScore(currScore, sel, (n) => {
            const next = n.withGrace(val);
            return val ? next.withCue(false) : next;
          });
        });
      }
    },
    isGraceAfter:
      effectiveActionSelection.length > 0
        ? Boolean(
            getNoteFromScore(score, effectiveActionSelection[0])?.notes[0]?.grace?.isAfterNote,
          )
        : false,
    onGraceAfterChange: (val: boolean) => {
      setToolState((prev) => ({ ...prev, isGrace: val ? true : prev.isGrace }));
      if (effectiveActionSelection.length > 0) {
        applyBulkUpdate((currScore, sel) => {
          return updateNoteInScore(currScore, sel, (n) => {
            const curGrace = n.notes[0]?.grace;
            const nextGrace = val
              ? { ...(curGrace ?? {}), isAfterNote: true, stealTimePrevious: 25 }
              : curGrace
                ? { ...curGrace, isAfterNote: undefined, stealTimePrevious: undefined }
                : undefined;
            return n.withGrace(val ? true : n.isGrace).withGraceDetails(nextGrace);
          });
        });
      }
    },
    isCue:
      effectiveActionSelection.length > 0
        ? Boolean(getNoteFromScore(score, effectiveActionSelection[0])?.isCue)
        : toolState.isCue,
    onCueChange: (val: boolean) => {
      setToolState((prev) => ({ ...prev, isCue: val, isGrace: val ? false : prev.isGrace }));
      if (effectiveActionSelection.length > 0) {
        applyBulkUpdate((currScore, sel) => {
          return updateNoteInScore(currScore, sel, (n) => {
            const next = n.withCue(val);
            return val ? next.withGrace(false) : next;
          });
        });
      }
    },
    isHammerOn: toolState.isHammerOn,
    onHammerOnChange: handleHammerOnChange,
    onLanguageChange: onLanguageChange,
    isPullOff: toolState.isPullOff,
    onPullOffChange: handlePullOffChange,
    isPalmMute: toolState.isPalmMute,
    onPalmMuteChange: handlePalmMuteChange,
    isStringCircled: toolState.isStringCircled,
    onIsStringCircledChange: handleIsStringCircledChange,
    selectedNotehead: toolState.notehead,
    onNoteheadChange: handleNoteheadChange,
    selectedColor: toolState.color,
    onColorChange: handleColorChange,
    selectedBowing: toolState.bowing,
    onBowingChange: handleBowingChange,
    selectedFingering: toolState.fingering,
    onFingeringChange: handleFingeringChange,
    selectedFret: toolState.fret,
    onFretChange: handleFretChange,
    selectedString: toolState.string,
    onStringChange: handleStringChange,
    stringCount:
      selection.length > 0 ? (getStaff(score, selection[0])?.getTuning().strings.length ?? 6) : 6,
    selectedSlide: selectedTabNote?.slide ?? null,
    onSlideChange: handleSlideChange,
    isDeadNote: !!selectedTabNote?.deadNote,
    onDeadNoteChange: handleDeadNoteChange,
    noteheadDisplay: selectedTabNote?.noteheadDisplay,
    onNoteheadDisplayChange: handleNoteheadDisplayChange,
    onCrossStaffMove: handleCrossStaffMove,
    onCrossStaffReset: handleCrossStaffReset,
    ...(() => {
      const firstSel = effectiveActionSelection[0];
      const selPart = firstSel ? score.parts[firstSel.partIndex] : undefined;
      const numStaves = selPart?.staves.length ?? 0;
      const canCross = effectiveActionSelection.length > 0 && numStaves > 1;

      let canCrossStaffUp = false;
      let canCrossStaffDown = false;
      let isCrossStaffedUp = false;
      let isCrossStaffedDown = false;
      let hasCrossStaff = false;

      if (canCross) {
        let upCount = 0;
        let downCount = 0;
        let crossedUpCount = 0;
        let crossedDownCount = 0;
        let crossCount = 0;
        let validNoteCount = 0;

        for (const sel of effectiveActionSelection) {
          const note = getNoteFromScore(score, sel);
          if (!note || note.isRest) continue;
          validNoteCount++;

          if (sel.staffIndex > 0) upCount++;
          if (sel.staffIndex < numStaves - 1) downCount++;

          if (note.crossStaff !== undefined) {
            if (note.crossStaff === 'up') {
              crossedUpCount++;
              crossCount++;
            } else if (note.crossStaff === 'down') {
              crossedDownCount++;
              crossCount++;
            }
          } else if (note.homeStaffIndex !== undefined) {
            if (sel.staffIndex < note.homeStaffIndex) {
              crossedUpCount++;
              crossCount++;
            } else if (sel.staffIndex > note.homeStaffIndex) {
              crossedDownCount++;
              crossCount++;
            }
          }
        }

        canCrossStaffUp = upCount > 0;
        canCrossStaffDown = downCount > 0;
        isCrossStaffedUp = validNoteCount > 0 && crossedUpCount === validNoteCount;
        isCrossStaffedDown = validNoteCount > 0 && crossedDownCount === validNoteCount;
        hasCrossStaff = crossCount > 0;
      }

      return {
        canCrossStaff: canCross,
        canCrossStaffUp,
        canCrossStaffDown,
        isCrossStaffedUp,
        isCrossStaffedDown,
        hasCrossStaff,
      };
    })(),
    onAddTechniqueText: handleAddTechniqueText,
    onTremoloSpanChange: handleTremoloSpanChange,
    onLaissezVibrerChange: handleLaissezVibrerChange,
    isLaissezVibrer: !!selectedTabNote?.laissezVibrer,
    onStickingChange: handleStickingChange,
    selectedSticking: selectedTabNote?.sticking ?? null,
    /**
     * Roman-numeral analysis, entered as free text so figures like `V7/V` and
     * `ii\u00B06` are expressible — the vocabulary is too open to enumerate.
     */
    onAddRomanNumeral: () => {
      if (selection.length === 0) return;
      setTextDialogState({
        open: true,
        title: t.romanNumeralTitle,
        label: t.romanNumeralLabel,
        defaultValue: selectedTabNote?.romanNumeral ?? '',
        onSave: (text) => applyNoteChange((n) => n.withRomanNumeral(text.trim() || undefined)),
      });
    },
    /** Play count for the end repeat on the selected measure. */
    onRepeatCountChange: () => {
      if (selection.length === 0 || !onUpdateScore) return;
      const sel = selection[0];
      const repeats = score.measureMetadata[sel.measureIndex]?.repeats ?? [];
      const end = repeats.find((r) => r.type === 'end');

      if (!end) {
        setHarmonizeFeedback({ message: t.repeatCountNeedsEnd, severity: 'warning' });
        return;
      }

      // Cycles 2 → 3 → 4 → 2. Two is the default a bare ":||" already means, so
      // the count only starts being drawn from three.
      const next = (end.times ?? 2) >= 4 ? 2 : (end.times ?? 2) + 1;
      onUpdateScore(
        score.withMeasureMetadata(sel.measureIndex, {
          repeats: repeats.map((r) => (r.type === 'end' ? { ...r, times: next } : r)),
        }),
      );
    },
    tremoloSpanBeams: selectedTabNote?.tremoloSpan?.beams ?? null,
    canApplyTremoloSpan: selection.length === 2,
    // The wavy line runs from one note to another, and handleTrillLineToggle
    // bails below two — without this the button looked live and did nothing.
    canApplyTrillLine: selection.length >= 2,
    isLetRing: !!selectedTabNote?.letRing,
    onLetRingChange: handleLetRingChange,
    isTapping: !!selectedTabNote?.tapping,
    onTappingChange: handleTappingChange,
    selectedTremoloPicking: selectedTabNote?.tremoloPicking ?? null,
    onTremoloPickingChange: handleTremoloPickingChange,
    isRake: !!selectedTabNote?.rake,
    onRakeChange: handleRakeChange,
    selectedWhammyBar: selectedTabNote?.whammyBar ?? null,
    onWhammyBarChange: (whammy: 'dive' | 'scoop' | 'dip' | null) => {
      if (selection.length === 0 || !onUpdateScore) return;
      applyBulkUpdate((currScore, sel) => {
        const ns = getNoteFromScore(currScore, sel);
        if (!ns || ns.isRest) return currScore;
        return currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          ns.withNotes(ns.notes.map((n) => n.withWhammyBar(whammy || undefined))),
          sel.voiceIndex || 0,
        );
      });
    },
    selectedStemDirection: toolState.stemDirection,
    onStemDirectionChange: handleStemDirectionChange,
    selectedHarmonic: toolState.harmonic,
    onHarmonicChange: handleHarmonicChange,
    ornamentAccidental: selectedTabNote?.ornamentDetails?.accidentalMarks?.[0]?.accidental ?? null,
    onOrnamentAccidentalChange: handleOrnamentAccidentalChange,
    hasTrillLine: selectedTabNote?.ornamentDetails?.wavyLine !== undefined,
    onTrillLineToggle: handleTrillLineToggle,
    // The Articulations palette offers the natural harmonic as a plain toggle,
    // so the click-to-clear logic lives here rather than in the button.
    onNaturalHarmonicToggle: () =>
      handleHarmonicChange(
        toolState.harmonic?.type === HarmonicType.Natural ? null : { type: HarmonicType.Natural },
      ),
    onAddArtificialHarmonic: (interval: '4th' | '5th') => {
      if (selection.length === 0 || !onUpdateScore) return;
      applyBulkUpdate((currScore, sel) => {
        const ns = getNoteFromScore(currScore, sel);
        if (!ns || ns.isRest) return currScore;
        return currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          ns.withArtificialHarmonic(interval),
          sel.voiceIndex || 0,
        );
      });
    },
    selectedBend: toolState.bend,
    onBendChange: handleBendChange,
    selectedVibrato: toolState.vibrato,
    onVibratoChange: handleVibratoChange,
    onPageSetup: onPageSetup,
    onScoreLayout: onScoreLayout,
    onToggleCoverPage: () => {
      const nextHasCover = !score.hasCoverPage;
      const newScore = score.withHasCoverPage(nextHasCover);
      onUpdateScore?.(newScore);
      if (nextHasCover) {
        setCurrentPage(0);
      }
    },
    hasCoverPage: score.hasCoverPage,
    onDownloadMusicXML: onDownloadMusicXML,
    onDownloadPDF: onDownloadPDF,
    onDownloadMIDI: onDownloadMIDI,
    onDownloadMP3: onDownloadMP3,
    instrumentSettings: instrumentSettings,
    onTogglePartVisibility: onTogglePartVisibility,
    onSelectOnlyPart: onSelectOnlyPart,
    layoutConfig: layoutConfig,
    views: views,
    activeViewId: activeViewId,
    onSelectView: onSelectView,
    onEditViews: onEditViews,
    onSave: onSave,
    onDuplicateScore: onDuplicateScore,
    onTurnIn: onTurnIn,
    isLocked: isLocked,
    assignment: assignment,
    canSave: canSave,
    onScoreInfo: () => setIsScoreInfoDialogOpen(true),
    // With music selected, transposing offers the selection first; otherwise it is the
    // whole-score transposition the host has always owned.
    onTranspose: () => {
      if (isEditMode && selection.length > 0) setIsSelectionTransposeOpen(true);
      else onTranspose();
    },
    onInstruments: onInstruments,
    onOpenMixer: onOpenMixer,
    onWaterfallInstruments: () => setIsWaterfallInstrumentsOpen(true),
    onPlay: onPlay,
    onPause: onPause,
    onStop: onStop,
    isPlaying: isPlaying,
    isPaused: isPaused,
    isMetronome: isMetronome,
    onToggleMetronome: onToggleMetronome,
    isSwing: !!score.swing,
    isMidiActive: isMidiActive,
    onMidiToggle: () => setIsMidiActive(!isMidiActive),
    onToggleSwing: () => onUpdateScore?.(score.withSwing(!score.swing)),
    showKeyboard: showKeyboard,
    onToggleKeyboard: handleToggleKeyboard,
    isFingerDraw: fingerDraws,
    // On a tablet the switch floats over the score instead (DrawFab); phones keep it here.
    onToggleFingerDraw: offerFingerDraw && isPhone ? handleToggleFingerDraw : undefined,
    hasSourcePdf: !!activeSourcePdfUrl,
    showSourcePdf: showSourcePdf,
    onToggleShowSourcePdf: () => onSetShowSourcePdf?.(!showSourcePdf),
    playbackSpeed: playbackSpeed,
    onPlaybackSpeedChange: onPlaybackSpeedChange,
    conductorEnabled: conductorEnabled,
    onToggleConductor: () => setConductorEnabled((prev) => !prev),
    isConductorStage: isConductorStage,
    onToggleConductorStage: toggleConductorStage,
    reverbLevel: reverbLevel,
    onReverbLevelChange: onReverbLevelChange,
    playbackEngine: playbackEngine,
    onPlaybackEngineChange: onPlaybackEngineChange,
    onOpenPedalSettings: () => setIsPedalSettingsOpen(true),
    onOpenPageTurner: () => pageTurner.setIsOpen(true),
    isPageTurnerActive: pageTurner.isActive,
    isExpressive: expressive,
    onToggleExpressive: () => onExpressiveChange?.(!expressive),
    onUndo: onUndo,
    onRedo: onRedo,
    isEditMode: isEditMode,
    onToggleEditMode: toggleEditMode,
    isEngraveMode: isEngraveMode,
    onToggleEngraveMode: toggleEngraveMode,
    isConcertPitch: isConcertPitch,
    onToggleConcertPitch: () => {
      const next = !isConcertPitch;
      setIsConcertPitch(next);
      onUpdateScore?.(score.withIsConcertPitch(next));
    },
    isChordChart: layoutConfig.scoreType === 'chordChart',
    onToggleChordChart: () =>
      onUpdateScore?.(
        score.withLayoutConfig({
          ...score.layoutConfig,
          scoreType: layoutConfig.scoreType === 'chordChart' ? 'classic' : 'chordChart',
        }),
      ),
    isHumming: isHumming,
    onToggleHumming: () =>
      humTranscribe.status === 'idle'
        ? humTranscribe.openDialog(selectedTranscribeStartMeasure)
        : humTranscribe.closeDialog(),
    onGenerateVocalGuide: handleGenerateVocalGuide,
    onTranscribe: handleTranscribe,
    isTranscribing: transcribe.status !== 'idle',
    playbackTime: playbackTime,
    subscribePlaybackTime: subscribePlaybackTime,
    totalDuration: totalDuration || audioPlayer?.getTotalDuration() || 0,
    onSeek: (t: number) => audioPlayer?.seek(t),
    trackedNotes: audioPlayer?.getTrackedNotes(),
    onLearningModeToggle: async (enabled: boolean) => {
      if (enabled) {
        setShowKeyboard(true);
        setIsPreparingLearningMode(true);
        await new Promise((resolve) => setTimeout(resolve, 50));
        if (audioPlayer) await audioPlayer.prepare(score, playbackSpeed);
        setIsLearningMode(true);
        setIsPreparingLearningMode(false);
        setIsMidiActive(true);
      } else {
        setIsLearningMode(false);
        setShowKeyboard(false);
        setIsMidiActive(false);
      }
    },
    waitMode: waitMode,
    onWaitModeToggle: setWaitMode,
    ignoreOctaves: ignoreOctaves,
    onIgnoreOctavesToggle: setIgnoreOctaves,
    onAddLyrics: handleAddLyrics,
    onChordify: handleChordify,
    onApplyInfill: handleApplyInfill,
    onAddKeySignature: () => setIsKeyDialogOpen(true),
    onAddTimeSignature: () => setIsTimeDialogOpen(true),
    onAddClef: () => setIsClefDialogOpen(true),
    isPickup:
      selection.length > 0
        ? score.measureMetadata[selection[0].measureIndex]?.isPickup || false
        : score.measureMetadata[0]?.isPickup || false,
    onPickupChange: (val: boolean) => {
      if (!onUpdateScore) return;
      const measureIndex = selection.length > 0 ? selection[0].measureIndex : 0;
      onUpdateScore(score.withMeasureMetadata(measureIndex, { isPickup: val }));
    },
    onAddTempo: () => {
      setTempoDialogTarget(
        selection.length > 0 && selection[0].measureIndex > 0
          ? selection[0].measureIndex
          : 'global',
      );
      setIsTempoDialogOpen(true);
    },
    activeMetricModulation: ((): 'q=qd' | 'qd=q' | 'e=e' | 'h=q' | null => {
      const mIdx = selection.length > 0 ? selection[0].measureIndex : 0;
      const mod = score.measureMetadata[mIdx]?.tempo?.metricModulation;
      if (!mod) return null;
      if (
        mod.fromDuration === Duration.Quarter &&
        !mod.fromDots &&
        mod.toDuration === Duration.Quarter &&
        (mod.toDots ?? 0) === 1
      ) {
        return 'q=qd';
      }
      if (
        mod.fromDuration === Duration.Quarter &&
        (mod.fromDots ?? 0) === 1 &&
        mod.toDuration === Duration.Quarter &&
        !mod.toDots
      ) {
        return 'qd=q';
      }
      if (
        mod.fromDuration === Duration.Eighth &&
        !mod.fromDots &&
        mod.toDuration === Duration.Eighth &&
        !mod.toDots
      ) {
        return 'e=e';
      }
      if (
        mod.fromDuration === Duration.Half &&
        !mod.fromDots &&
        mod.toDuration === Duration.Quarter &&
        !mod.toDots
      ) {
        return 'h=q';
      }
      return null;
    })(),
    onMetricModulationChange: (preset: 'q=qd' | 'qd=q' | 'e=e' | 'h=q') => {
      if (!onUpdateScore) return;
      const mIdx = selection.length > 0 ? selection[0].measureIndex : 0;
      const existingTempo = score.measureMetadata[mIdx]?.tempo;
      const targetMod =
        preset === 'q=qd'
          ? {
              fromDuration: Duration.Quarter,
              toDuration: Duration.Quarter,
              toDots: 1,
            }
          : preset === 'qd=q'
            ? {
                fromDuration: Duration.Quarter,
                fromDots: 1,
                toDuration: Duration.Quarter,
              }
            : preset === 'e=e'
              ? {
                  fromDuration: Duration.Eighth,
                  toDuration: Duration.Eighth,
                }
              : {
                  fromDuration: Duration.Half,
                  toDuration: Duration.Quarter,
                };
      const curMod = existingTempo?.metricModulation;
      const isSame =
        curMod &&
        curMod.fromDuration === targetMod.fromDuration &&
        (curMod.fromDots ?? 0) === (targetMod.fromDots ?? 0) &&
        curMod.toDuration === targetMod.toDuration &&
        (curMod.toDots ?? 0) === (targetMod.toDots ?? 0);
      const nextTempo = {
        bpm: existingTempo?.bpm ?? score.bpm,
        duration: existingTempo?.duration ?? score.tempoDuration ?? Duration.Quarter,
        dotCount: existingTempo?.dotCount ?? score.tempoDotCount ?? 0,
        text: existingTempo?.text ?? (mIdx === 0 ? score.tempoText || undefined : undefined),
        gradual: existingTempo?.gradual,
        metricModulation: isSame ? undefined : targetMod,
      };
      onUpdateScore(score.withMeasureMetadata(mIdx, { tempo: nextTempo }));
    },
    isSystemBreak: currentSystemBreak,
    onSystemBreakChange: (val: boolean) => {
      if (!onUpdateScore) return;
      const measureIndex =
        effectiveActionSelection.length > 0
          ? effectiveActionSelection[0].measureIndex
          : isEngraveMode
            ? currentVisibleMeasure
            : undefined;
      if (measureIndex === undefined) return;

      if (singlePartIndex !== undefined) {
        onUpdateScore(
          score.withPartLayoutOverride(singlePartIndex, measureIndex, { systemBreak: val }),
        );
      } else {
        onUpdateScore(score.withMeasureMetadata(measureIndex, { systemBreak: val }));
      }
    },
    isPageBreak: currentPageBreak,
    onPageBreakChange: (val: boolean) => {
      if (!onUpdateScore) return;
      const measureIndex =
        effectiveActionSelection.length > 0
          ? effectiveActionSelection[0].measureIndex
          : isEngraveMode
            ? currentVisibleMeasure
            : undefined;
      if (measureIndex === undefined) return;

      if (singlePartIndex !== undefined) {
        onUpdateScore(
          score.withPartLayoutOverride(singlePartIndex, measureIndex, { pageBreak: val }),
        );
      } else {
        onUpdateScore(score.withMeasureMetadata(measureIndex, { pageBreak: val }));
      }
    },
    hasMovement: currentHasMovement,
    onAddMovement: () => handleOpenMovementDialog(),
    onAddRehearsalMark: () => {
      setTextDialogState({
        open: true,
        title: t.rehearsalMarkTitle,
        label: t.rehearsalMarkLabel,
        onSave: (text) => {
          if (selection.length > 0 && onUpdateScore) {
            const processedMeasures = new Set<number>();
            applyBulkUpdate((currScore, sel) => {
              if (processedMeasures.has(sel.measureIndex)) return currScore;
              processedMeasures.add(sel.measureIndex);
              return currScore.withMeasureMetadata(sel.measureIndex, { rehearsalMark: text });
            }, true);
          }
        },
      });
    },
    onAddSystemText: () => {
      setTextDialogState({
        open: true,
        title: t.systemTextTitle,
        label: t.systemTextLabel,
        onSave: (text) => {
          if (selection.length > 0 && onUpdateScore) {
            const processedMeasures = new Set<number>();
            applyBulkUpdate((currScore, sel) => {
              if (processedMeasures.has(sel.measureIndex)) return currScore;
              processedMeasures.add(sel.measureIndex);
              return currScore.withMeasureMetadata(sel.measureIndex, { systemText: text });
            }, true);
          }
        },
      });
    },
    onAddSystemBlock: () => {
      const currentMeasureIndex = selection.length > 0 ? selection[0].measureIndex : undefined;
      const existingValue =
        currentMeasureIndex !== undefined
          ? score.measureMetadata[currentMeasureIndex]?.systemBlock
          : undefined;

      setTextDialogState({
        open: true,
        title: t.systemBlockTitle || 'System Block',
        label: t.systemBlockLabel || 'Block text',
        defaultValue: existingValue || '',
        multiline: true,
        subtitle:
          t.systemBlockSubtitle || 'Shown as a boxed block spanning the whole system, above it.',
        onSave: (text) => {
          if (selection.length > 0 && onUpdateScore) {
            const processedMeasures = new Set<number>();
            applyBulkUpdate((currScore, sel) => {
              if (processedMeasures.has(sel.measureIndex)) return currScore;
              processedMeasures.add(sel.measureIndex);
              return currScore.withMeasureMetadata(sel.measureIndex, {
                systemBlock: text || undefined,
              });
            }, true);
          }
        },
      });
    },
    /**
     * Figured bass, entered as the stacked lines separated by spaces or commas:
     * "6 4" or "#6". Splitting on entry keeps the model a list of figures rather
     * than one string the renderer would have to re-parse every frame.
     */
    onAddFiguredBass: () => {
      if (selection.length === 0) return;
      const existing = selectedTabNote?.figuredBass?.join(' ') ?? '';

      setTextDialogState({
        open: true,
        title: t.figuredBassTitle,
        label: t.figuredBassLabel,
        defaultValue: existing,
        onSave: (text) => {
          const figures = text
            .split(/[\s,]+/)
            .map((f) => f.trim())
            .filter(Boolean);
          applyNoteChange((n) => n.withFiguredBass(figures.length ? figures : undefined));
        },
      });
    },
    canAddBracketLine: selection.length >= 2,
    /*
     * A line runs between two notes, so it is written onto the first and last of the
     * selection: the start carries everything about how it looks, the stop only closes it.
     * The words are asked for first, through the same dialog every other text uses.
     */
    onAddBracketLine: (kind: 'bracket' | 'dashes') => {
      if (selection.length < 2 || !onUpdateScore) return;

      setTextDialogState({
        open: true,
        title: kind === 'bracket' ? t.lineBracket : t.lineDashes,
        label: t.lineTextLabel,
        onSave: (text) => {
          const ordered = [...selection].sort((a, b) =>
            a.measureIndex !== b.measureIndex
              ? a.measureIndex - b.measureIndex
              : a.noteIndex - b.noteIndex,
          );
          const first = ordered[0];
          const last = ordered[ordered.length - 1];
          const hooked = kind === 'bracket';

          const start: BracketLine = {
            placement: 'start',
            text: text.trim() || undefined,
            lineType: hooked ? 'solid' : 'dashed',
            lineEnd: hooked ? 'down' : 'none',
            placementSide: 'above',
          };
          const stop: BracketLine = {
            placement: 'stop',
            lineType: start.lineType,
            lineEnd: start.lineEnd,
            placementSide: 'above',
          };

          applyBulkUpdate((currScore, sel) => {
            const isFirst = sel === first;
            const isLast = sel === last;
            if (!isFirst && !isLast) return currScore;

            const note = getNoteFromScore(currScore, sel);
            if (!note) return currScore;

            return currScore.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              note.withBracketLine(isFirst ? start : stop),
              sel.voiceIndex || 0,
            );
          }, true);
        },
      });
    },
    onAddHandBracket: (hand: 'LH' | 'RH') => {
      if (selection.length === 0 || !onUpdateScore) return;
      const ordered = [...selection].sort((a, b) =>
        a.measureIndex !== b.measureIndex
          ? a.measureIndex - b.measureIndex
          : a.noteIndex - b.noteIndex,
      );
      const first = ordered[0];
      const last = ordered[ordered.length - 1];
      const isSingle = ordered.length === 1;
      const start: BracketLine = {
        placement: 'start',
        text: hand === 'LH' ? 'L.H.' : 'R.H.',
        lineType: 'solid',
        lineEnd: 'down',
        placementSide: hand === 'LH' ? 'below' : 'above',
        ...(isSingle ? { closesOnItsNote: true } : {}),
      };
      const stop: BracketLine = {
        placement: 'stop',
        lineType: 'solid',
        lineEnd: 'down',
        placementSide: hand === 'LH' ? 'below' : 'above',
      };
      applyBulkUpdate((currScore, sel) => {
        const isFirst = sel === first;
        const isLast = sel === last;
        if (!isFirst && !isLast) return currScore;
        const note = getNoteFromScore(currScore, sel);
        if (!note) return currScore;
        return currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          note.withBracketLine(isFirst ? start : stop),
          sel.voiceIndex || 0,
        );
      }, true);
    },
    onAddSulString: (stringRoman: 'I' | 'II' | 'III' | 'IV') => {
      if (selection.length === 0 || !onUpdateScore) return;
      const ordered = [...selection].sort((a, b) =>
        a.measureIndex !== b.measureIndex
          ? a.measureIndex - b.measureIndex
          : a.noteIndex - b.noteIndex,
      );
      const first = ordered[0];
      const last = ordered[ordered.length - 1];
      const isSingle = ordered.length === 1;
      const start: BracketLine = {
        placement: 'start',
        text: `sul ${stringRoman}`,
        lineType: 'dashed',
        lineEnd: 'down',
        placementSide: 'above',
        ...(isSingle ? { closesOnItsNote: true } : {}),
      };
      const stop: BracketLine = {
        placement: 'stop',
        lineType: 'dashed',
        lineEnd: 'down',
        placementSide: 'above',
      };
      applyBulkUpdate((currScore, sel) => {
        const isFirst = sel === first;
        const isLast = sel === last;
        if (!isFirst && !isLast) return currScore;
        const note = getNoteFromScore(currScore, sel);
        if (!note) return currScore;
        return currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          note.withBracketLine(isFirst ? start : stop),
          sel.voiceIndex || 0,
        );
      }, true);
    },
    onAddStaffText: () => {
      if (selection.length === 0) return;
      openStaffTextDialog(sortSelection(selection)[0]);
    },
    /**
     * Apply a measure-repeat sign to the selection.
     *
     * The sign says "play the previous N bars again", so it needs N bars before
     * it to point at. When there aren't enough the sign is still applied — the
     * user may be sketching, and may well add the bars afterwards — but a
     * warning says what is wrong rather than letting it fail silently.
     *
     * The repeated notes are copied for real, which is what keeps playback and
     * MusicXML export working with no special cases.
     */
    /** Toggle rhythm-slash display across every selected measure. */
    onSlashNotationChange: () => {
      if (selection.length === 0 || !onUpdateScore) return;

      const sel = selection[0];
      const current =
        score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex]
          ?.slashNotation ?? false;

      const processed = new Set<string>();
      applyBulkUpdate((currScore, s2) => {
        const key = `${s2.partIndex}-${s2.staffIndex}-${s2.measureIndex}`;
        if (processed.has(key)) return currScore;
        processed.add(key);

        const measure =
          currScore.parts[s2.partIndex]?.staves[s2.staffIndex]?.measures[s2.measureIndex];
        if (!measure) return currScore;

        return currScore.replaceMeasure(
          s2.partIndex,
          s2.staffIndex,
          s2.measureIndex,
          measure.withSlashNotation(!current),
        );
      }, true);
    },
    isSlashNotation:
      selection.length > 0
        ? (score.parts[selection[0].partIndex]?.staves[selection[0].staffIndex]?.measures[
            selection[0].measureIndex
          ]?.slashNotation ?? false)
        : false,
    /*
     * Frees the bar from the meter. Applied to the bar rather than the note, so a selection
     * anywhere in it is enough, and a bar is only touched once however many notes are picked.
     */
    onUnmeteredChange: () => {
      if (selection.length === 0 || !onUpdateScore) return;

      const sel = selection[0];
      const current =
        score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex]?.unmetered ??
        false;

      const processed = new Set<string>();
      applyBulkUpdate((currScore, s2) => {
        const key = `${s2.partIndex}-${s2.staffIndex}-${s2.measureIndex}`;
        if (processed.has(key)) return currScore;
        processed.add(key);

        const measure =
          currScore.parts[s2.partIndex]?.staves[s2.staffIndex]?.measures[s2.measureIndex];
        if (!measure) return currScore;

        return currScore.replaceMeasure(
          s2.partIndex,
          s2.staffIndex,
          s2.measureIndex,
          measure.withUnmetered(!current || undefined),
        );
      }, true);
    },
    isUnmetered:
      selection.length > 0
        ? (score.parts[selection[0].partIndex]?.staves[selection[0].staffIndex]?.measures[
            selection[0].measureIndex
          ]?.unmetered ?? false)
        : false,
    /*
     * `RUL-A1`: courtesy accidentals are a house style, so they are a score setting — two
     * toggles, the second (octaves) implying the first (next bar).
     */
    courtesyAccidentalMode: layoutConfig.courtesyAccidentals ?? 'none',
    onCourtesyAccidentalModeChange: (mode: CourtesyAccidentalMode) => {
      if (!onUpdateScore) return;
      onUpdateScore(score.withLayoutConfig({ ...layoutConfig, courtesyAccidentals: mode }));
    },
    /* `RUL-M1`: empty bars shown as multi-bar rests. A view of the bars, never an edit. */
    isGroupingMultiRests: !!layoutConfig.groupMultiMeasureRests,
    onGroupMultiRestsChange: (on: boolean) => {
      if (!onUpdateScore) return;
      onUpdateScore(score.withLayoutConfig({ ...layoutConfig, groupMultiMeasureRests: on }));
    },
    /*
     * `RUL-B1`: only the first beam carries into the selected note. Any beamable note may
     * carry it: most groups are beamed at layout time and so have no group id in the model to
     * test for.
     */
    canBreakSecondaryBeam: (() => {
      const ns =
        effectiveActionSelection.length > 0
          ? getNoteFromScore(score, effectiveActionSelection[0])
          : undefined;
      return !!ns && !ns.isRest && ns.isBeamable();
    })(),
    isSecondaryBeamBreak: (() => {
      const ns =
        effectiveActionSelection.length > 0
          ? getNoteFromScore(score, effectiveActionSelection[0])
          : undefined;
      return !!ns?.secondaryBeamBreak;
    })(),
    onSecondaryBeamBreakChange: (on: boolean) => {
      if (effectiveActionSelection.length === 0 || !onUpdateScore) return;
      applyBulkUpdate((currScore, sel) => {
        const ns = getNoteFromScore(currScore, sel);
        if (!ns || ns.isRest) return currScore;
        return currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          ns.withSecondaryBeamBreak(on || undefined),
          sel.voiceIndex || 0,
        );
      });
    },
    /*
     * `RUL-N1`: rewrite the selected bars so every note shows the beat. Applied per bar, so a
     * selection anywhere in a bar is enough and each bar is only rewritten once.
     */
    onRegroupRhythm: () => {
      if (selection.length === 0 || !onUpdateScore) return;
      let changed = false;
      const processed = new Set<string>();

      applyBulkUpdate((currScore, s2) => {
        const key = `${s2.partIndex}-${s2.staffIndex}-${s2.measureIndex}`;
        if (processed.has(key)) return currScore;
        processed.add(key);

        const staff = currScore.parts[s2.partIndex]?.staves[s2.staffIndex];
        const measure = staff?.measures[s2.measureIndex];
        if (!staff || !measure) return currScore;

        const regrouped = measure.regroupRhythm(
          currScore.getTimeSignatureAt(s2.measureIndex, staff),
        );
        if (regrouped === measure) return currScore;
        changed = true;
        return currScore.replaceMeasure(s2.partIndex, s2.staffIndex, s2.measureIndex, regrouped);
      }, true);

      if (!changed) {
        setHarmonizeFeedback({ message: t.regroupRhythmNothing, severity: 'info' });
      }
    },
    /* `RUL-H1`: a hairpin to or from silence. Needs one of its ends in the selection. */
    canHairpinNiente: selection.some((sel) => !!getNoteFromScore(score, sel)?.hairpin),
    isHairpinNiente: selection.some((sel) => !!getNoteFromScore(score, sel)?.hairpin?.niente),
    onHairpinNienteChange: (on: boolean) => {
      if (selection.length === 0 || !onUpdateScore) return;
      applyBulkUpdate((currScore, sel) => {
        const ns = getNoteFromScore(currScore, sel);
        if (!ns?.hairpin) return currScore;
        const { niente: _was, ...rest } = ns.hairpin;
        return currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          ns.withHairpin(on ? { ...rest, niente: true } : rest),
          sel.voiceIndex || 0,
        );
      });
    },
    onMeasureRepeatChange: (bars: number) => {
      if (selection.length === 0 || !onUpdateScore) return;

      const sel = selection[0];
      const startIndex = sel.measureIndex;

      if (startIndex < bars) {
        setHarmonizeFeedback({
          // `{bars}` appears more than once in most of the translations, so a
          // plain string replace would only substitute the first.
          message: t.measureRepeatNeedsPrevious
            .replace(/\{bars\}/g, String(bars))
            .replace(/\{available\}/g, String(startIndex)),
          severity: 'warning',
        });
      }

      let newScore = score;
      const part = score.parts[sel.partIndex];

      part?.staves.forEach((staff, staffIndex) => {
        const existing = staff.measures[startIndex];
        if (!existing) return;

        // Clicking the same count again clears the sign and leaves the copied
        // notes in place, so nothing is silently destroyed.
        if (existing.measureRepeatCount === bars) {
          newScore = newScore.replaceMeasure(
            sel.partIndex,
            staffIndex,
            startIndex,
            existing.withMeasureRepeatCount(undefined),
          );
          return;
        }

        for (let offset = 0; offset < bars; offset++) {
          const targetIndex = startIndex + offset;
          const sourceIndex = targetIndex - bars;
          const target = staff.measures[targetIndex];
          if (!target) break;

          const source = staff.measures[sourceIndex];
          const withNotes = source ? target.withVoices(source.voices) : target;

          newScore = newScore.replaceMeasure(
            sel.partIndex,
            staffIndex,
            targetIndex,
            // The sign itself belongs to the first bar of the group.
            offset === 0 ? withNotes.withMeasureRepeatCount(bars) : withNotes,
          );
        }
      });

      onUpdateScore(newScore);
    },
    onAddRoadmapDirection: (text: string) => {
      if (!onUpdateScore) return;
      if (selection.length > 0) {
        const processedMeasures = new Set<number>();
        applyBulkUpdate((currScore, sel) => {
          if (processedMeasures.has(sel.measureIndex)) return currScore;
          processedMeasures.add(sel.measureIndex);

          const existing = currScore.measureMetadata[sel.measureIndex]?.roadmapDirections || [];
          const exists = existing.includes(text);
          const next = exists ? existing.filter((d) => d !== text) : [...existing, text];
          return currScore.withMeasureMetadata(sel.measureIndex, {
            roadmapDirections: next,
          });
        }, true);
      } else {
        const existing = score.measureMetadata[0]?.roadmapDirections || [];
        const exists = existing.includes(text);
        const next = exists ? existing.filter((d) => d !== text) : [...existing, text];
        onUpdateScore(
          score.withMeasureMetadata(0, {
            roadmapDirections: next,
          }),
        );
      }
    },
    onCopy: handleCopy,
    onCut: handleCut,
    onPaste: handlePaste,
    onDelete: handleDeleteSelection,
    onRepeatSelection: handleRepeatSelection,
    onSelectAll: handleSelectAll,
    onSelectSimilar: handleSelectSimilar,
    onFilterSelection: handleFilterSelection,
    onRemoveRange: handleRemoveRange,
    onGoToBar: () => setIsGoToBarOpen(true),
    onPasteHalfDuration: () => handlePasteAtSpeed('half'),
    onPasteDoubleDuration: () => handlePasteAtSpeed('double'),
    onSwapWithClipboard: handleSwapClipboard,
    onOpenUserGuide: () => setIsUserGuideOpen(true),
    isEditingPanelVisible,
    onToggleEditingPanel: handleToggleEditingPanel,
    isMovementsPanelVisible,
    onToggleMovementsPanel: handleToggleMovementsPanel,
    onAddChordSymbol: () => {
      if (selection.length > 0) handleStartChordEntry();
    },
    onAddLyricElision: () => {
      if (selection.length === 0 || !onUpdateScore) return;
      applyBulkUpdate((currScore, sel) => {
        return updateNoteInScore(currScore, sel, (ns) => {
          const existing = ns.lyric ?? ns.allLyrics[0];

          if (!existing || !existing.text) {
            return ns.withLyric({ text: 'a‿e' });
          }

          const nextText = existing.text.includes('‿')
            ? existing.text.replace(/‿/g, '')
            : `${existing.text}‿`;
          return ns.withLyric({ ...existing, text: nextText });
        });
      });
    },
    hasFretboardDiagram:
      selection.length > 0
        ? Boolean(getNoteFromScore(score, selection[0])?.fretboardDiagram)
        : false,
    onFretboardDiagramToggle: (enabled: boolean) => {
      if (selection.length === 0 || !onUpdateScore) return;
      applyBulkUpdate((currScore, sel) => {
        return updateNoteInScore(currScore, sel, (ns) =>
          ns.withFretboardDiagram(enabled ? defaultFretboardDiagramForChord(ns.chord) : undefined),
        );
      });
    },
    onAddMeasureBefore: () => {
      if (selection.length === 0 || !onUpdateScore) return;
      const sel = selection[0];
      const ts = score.getTimeSignatureAt(sel.measureIndex);
      const emptyMeasure = new Measure([[]]).ensureIsValid(0, ts);
      onUpdateScore(score.addMeasure(sel.measureIndex, emptyMeasure));
    },
    onAddMeasureAfter: () => {
      if (selection.length === 0 || !onUpdateScore) return;
      const sel = selection[0];
      const ts = score.getTimeSignatureAt(sel.measureIndex);
      const emptyMeasure = new Measure([[]]).ensureIsValid(0, ts);
      onUpdateScore(score.addMeasure(sel.measureIndex + 1, emptyMeasure));
    },
    onRemoveMeasure: () => {
      if (selection.length === 0 || !onUpdateScore) return;

      const measureIndices = Array.from(new Set(selection.map((s) => s.measureIndex))).sort(
        (a, b) => b - a,
      );

      let newScore = score;

      for (const mIdx of measureIndices) {
        newScore = newScore.deleteMeasure(mIdx);
      }

      onUpdateScore(newScore);
      setSelection([]);
    },
    onIncreaseDuration: handleIncreaseDuration,
    onDecreaseDuration: handleDecreaseDuration,
    onAddRepeat: (type: 'start' | 'end') => {
      if (selection.length > 0 && onUpdateScore) {
        const processedMeasures = new Set<number>();
        applyBulkUpdate((currScore, sel) => {
          if (processedMeasures.has(sel.measureIndex)) return currScore;
          processedMeasures.add(sel.measureIndex);

          const currentRepeats = currScore.measureMetadata[sel.measureIndex]?.repeats || [];
          const exists = currentRepeats.some((r) => r.type === type);
          const newRepeats = exists
            ? currentRepeats.filter((r) => r.type !== type)
            : [...currentRepeats, { type }];
          return currScore.withMeasureMetadata(sel.measureIndex, {
            repeats: newRepeats,
          });
        }, true);
      }
    },
    onSetBarlineStyle: (style: BarlineStyle) => {
      if (selection.length === 0 || !onUpdateScore) return;

      const measureIndices = Array.from(new Set(selection.map((s) => s.measureIndex)));

      let newScore = score;

      // A barline is drawn once across the whole system, so the style has to be
      // set on every staff of every part at that measure index, not just the
      // selected one, or the score and its exports disagree.
      for (const measureIndex of measureIndices) {
        score.parts.forEach((part, partIndex) => {
          part.staves.forEach((staff, staffIndex) => {
            const measure = staff.measures[measureIndex];
            if (!measure) return;
            newScore = newScore.replaceMeasure(
              partIndex,
              staffIndex,
              measureIndex,
              measure.withBarlineStyle(style),
            );
          });
        });
      }

      onUpdateScore(newScore);
    },
    onAddVolta: (ending: number) => {
      if (selection.length > 0 && onUpdateScore) {
        const processedMeasures = new Set<number>();
        applyBulkUpdate((currScore, sel) => {
          if (processedMeasures.has(sel.measureIndex)) return currScore;
          processedMeasures.add(sel.measureIndex);

          const currentVolta = currScore.measureMetadata[sel.measureIndex]?.volta;
          const hasEnding = currentVolta?.numbers.includes(ending);
          let newNumbers = currentVolta?.numbers || [];

          if (hasEnding) {
            newNumbers = newNumbers.filter((n) => n !== ending);
          } else {
            newNumbers = [...newNumbers, ending].sort((a, b) => a - b);
          }
          return currScore.withMeasureMetadata(sel.measureIndex, {
            volta: newNumbers.length > 0 ? { type: 'start', numbers: newNumbers } : undefined,
          });
        }, true);
      }
    },
    onBeamingChange: (action: 'join' | 'break') => {
      if (effectiveActionSelection.length > 0 && onUpdateScore) {
        const newBeamGroup = action === 'join' ? Math.floor(Math.random() * 1000000) : -1;
        applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const vIdx = sel.voiceIndex || 0;

          if (note.isBeamable() || action === 'break') {
            return currScore.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              note.withBeamGroup(newBeamGroup),
              vIdx,
            );
          }
          return currScore;
        });
      }
    },
    /*
     * The fan belongs to the beam group, not to one note of it, so it is written on every
     * note that shares the group — the renderer reads it from whichever note opens the group,
     * and the selection is rarely that one.
     */
    canBeamFan: (() => {
      const note =
        effectiveActionSelection.length > 0
          ? getNoteFromScore(score, effectiveActionSelection[0])
          : undefined;
      return note?.beamGroup !== undefined;
    })(),
    selectedBeamFan: (() => {
      const note =
        effectiveActionSelection.length > 0
          ? getNoteFromScore(score, effectiveActionSelection[0])
          : undefined;
      return note?.beamFan ?? null;
    })(),
    onBeamFanChange: (fan: BeamFan | null) => {
      if (effectiveActionSelection.length === 0 || !onUpdateScore) return;

      applyBulkUpdate((currScore, sel) => {
        const note = getNoteFromScore(currScore, sel);
        if (!note || note.beamGroup === undefined) return currScore;

        const vIdx = sel.voiceIndex || 0;
        const voice =
          currScore.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[
            sel.measureIndex
          ]?.getVoice(vIdx);
        if (!voice) return currScore;

        let next = currScore;

        voice.forEach((ns, noteIndex) => {
          if (ns.beamGroup !== note.beamGroup) return;
          next = next.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            noteIndex,
            ns.withBeamFan(fan ?? undefined),
            vIdx,
          );
        });

        return next;
      }, true);
    },
    isStemlet: (() => {
      const note =
        effectiveActionSelection.length > 0
          ? getNoteFromScore(score, effectiveActionSelection[0])
          : undefined;
      return !!note?.stemlet;
    })(),
    onStemletChange: (stemlet: boolean) => {
      if (effectiveActionSelection.length === 0 || !onUpdateScore) return;
      applyBulkUpdate((currScore, sel) => {
        const note = getNoteFromScore(currScore, sel);
        if (!note) return currScore;
        const vIdx = sel.voiceIndex || 0;
        const replaced = currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          note.withStemlet(stemlet),
          vIdx,
        );
        const measure =
          replaced.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
        if (!measure) return replaced;
        const ts = measure.timeSignature ?? replaced.getTimeSignatureAt(sel.measureIndex);
        return replaced.replaceMeasure(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          measure.autoBeam(ts),
        );
      }, true);
    },
    isFrenchBeam: (() => {
      const note =
        effectiveActionSelection.length > 0
          ? getNoteFromScore(score, effectiveActionSelection[0])
          : undefined;
      return !!note?.frenchBeam;
    })(),
    onFrenchBeamChange: (frenchBeam: boolean) => {
      if (effectiveActionSelection.length === 0 || !onUpdateScore) return;
      applyBulkUpdate((currScore, sel) => {
        const note = getNoteFromScore(currScore, sel);
        if (!note || note.beamGroup === undefined) return currScore;
        const vIdx = sel.voiceIndex || 0;
        const voice =
          currScore.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[
            sel.measureIndex
          ]?.getVoice(vIdx);
        if (!voice) return currScore;
        let next = currScore;
        voice.forEach((ns, noteIndex) => {
          if (ns.beamGroup !== note.beamGroup) return;
          next = next.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            noteIndex,
            ns.withFrenchBeam(frenchBeam),
            vIdx,
          );
        });
        return next;
      }, true);
    },
    isNestedTuplet: (() => {
      const note =
        effectiveActionSelection.length > 0
          ? getNoteFromScore(score, effectiveActionSelection[0])
          : undefined;
      return Boolean(note?.nestedTuplets && note.nestedTuplets.length > 0);
    })(),
    onNestedTupletChange: (enabled: boolean) => {
      if (effectiveActionSelection.length === 0 || !onUpdateScore) return;
      const sortedSel = [...effectiveActionSelection].sort((a, b) => {
        if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
        if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
        return a.measureIndex - b.measureIndex || a.noteIndex - b.noteIndex;
      });
      applyBulkUpdate((currScore, sel) => {
        const note = getNoteFromScore(currScore, sel);
        if (!note) return currScore;
        const vIdx = sel.voiceIndex || 0;

        if (!enabled) {
          return currScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            note.withNestedTuplets(undefined),
            vIdx,
          );
        }

        const idxInSel = sortedSel.findIndex(
          (s) =>
            s.partIndex === sel.partIndex &&
            s.staffIndex === sel.staffIndex &&
            s.measureIndex === sel.measureIndex &&
            s.noteIndex === sel.noteIndex &&
            (s.voiceIndex || 0) === vIdx,
        );
        const type: 'start' | 'stop' | 'middle' =
          sortedSel.length <= 1
            ? 'start'
            : idxInSel === 0
              ? 'start'
              : idxInSel === sortedSel.length - 1
                ? 'stop'
                : 'middle';
        return currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          note.withNestedTuplets([
            { actual: 3, normal: 2, type, number: 2, bracket: 'yes', showNumber: 'actual' },
          ]),
          vIdx,
        );
      }, true);
    },
    isCrossBarlineBeam: (() => {
      const note =
        effectiveActionSelection.length > 0
          ? getNoteFromScore(score, effectiveActionSelection[0])
          : undefined;
      return Boolean(note?.crossBarlineBeam);
    })(),
    onCrossBarlineBeamChange: (enabled: boolean) => {
      if (effectiveActionSelection.length === 0 || !onUpdateScore) return;
      applyBulkUpdate((currScore, sel) => {
        const note = getNoteFromScore(currScore, sel);
        if (!note) return currScore;
        const vIdx = sel.voiceIndex || 0;
        return currScore.replaceNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          note.withCrossBarlineBeam(enabled ? 'start' : undefined),
          vIdx,
        );
      }, true);
    },
    currentTuplet:
      selection.length > 0
        ? (() => {
            const note = getNoteFromScore(score, selection[0]);
            return note?.tuplet
              ? {
                  actual: note.tuplet.actual,
                  normal: note.tuplet.normal,
                  bracket: note.tuplet.bracket,
                  showNumber: note.tuplet.showNumber,
                }
              : undefined;
          })()
        : undefined,
    onOpenTupletDialog: () => setIsTupletDialogOpen(true),
    onTupletStyleChange: (style: 'bracket' | 'number' | 'none') => {
      // MusicXML states the bracket and the figure separately, so the three combinations worth
      // one click are spelled out here rather than inferred at the call site.
      const bracket: 'yes' | 'no' = style === 'bracket' ? 'yes' : 'no';
      const showNumber: 'none' | 'actual' = style === 'none' ? 'none' : 'actual';

      applyBulkUpdate((currScore, sel) => {
        const voice = currScore.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[
          sel.measureIndex
        ]?.getVoice(sel.voiceIndex || 0);
        if (!voice?.[sel.noteIndex]?.tuplet) return currScore;

        // How a tuplet is shown belongs to the group, not to the note that happens to be
        // selected — the renderer reads it from the note that opens the run. So the whole
        // contiguous run is restyled, walked outward from the selection to its own start and
        // stop.
        let from = sel.noteIndex;

        while (from > 0 && voice[from].tuplet?.type !== 'start' && voice[from - 1]?.tuplet) {
          from--;
        }

        let to = sel.noteIndex;

        while (
          to < voice.length - 1 &&
          voice[to].tuplet?.type !== 'stop' &&
          voice[to + 1]?.tuplet
        ) {
          to++;
        }

        let next = currScore;

        for (let i = from; i <= to; i++) {
          next = updateNoteInScore(next, { ...sel, noteIndex: i }, (n) =>
            n.tuplet ? n.withTuplet({ ...n.tuplet, bracket, showNumber }) : n,
          );
        }
        return next;
      }, true);
    },
    onTupletChange: (actual: number, normal: number) => {
      if (selection.length > 0 && onUpdateScore) {
        const sortedSel = [...selection].sort((a, b) => {
          if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
          if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
          return a.measureIndex - b.measureIndex || a.noteIndex - b.noteIndex;
        });
        const someHaveTuplet = selection.some((sel) => {
          const note = getNoteFromScore(score, sel);
          return note?.tuplet !== undefined;
        });

        const getNextSmallerDuration = (dur: Duration): Duration => {
          switch (dur) {
            case Duration.Longa:
              return Duration.Breve;
            case Duration.Breve:
              return Duration.Whole;
            case Duration.Whole:
              return Duration.Half;
            case Duration.Half:
              return Duration.Quarter;
            case Duration.Quarter:
              return Duration.Eighth;
            case Duration.Eighth:
              return Duration.Sixteenth;
            case Duration.Sixteenth:
              return Duration.ThirtySecond;
            case Duration.ThirtySecond:
              return Duration.SixtyFourth;
            case Duration.SixtyFourth:
              return Duration.OneHundredTwentyEighth;
            case Duration.OneHundredTwentyEighth:
              return Duration.TwoHundredFiftySixth;
            default:
              return dur;
          }
        };

        const getNextLargerDuration = (dur: Duration): Duration => {
          switch (dur) {
            case Duration.TwoHundredFiftySixth:
              return Duration.OneHundredTwentyEighth;
            case Duration.OneHundredTwentyEighth:
              return Duration.SixtyFourth;
            case Duration.SixtyFourth:
              return Duration.ThirtySecond;
            case Duration.ThirtySecond:
              return Duration.Sixteenth;
            case Duration.Sixteenth:
              return Duration.Eighth;
            case Duration.Eighth:
              return Duration.Quarter;
            case Duration.Quarter:
              return Duration.Half;
            case Duration.Half:
              return Duration.Whole;
            case Duration.Whole:
              return Duration.Breve;
            case Duration.Breve:
              return Duration.Longa;
            default:
              return dur;
          }
        };

        if (someHaveTuplet) {
          // Untoggle tuplet: remove tuplet from all notes in the selected tuplet groups
          let newScore = score;
          const processedMeasures = new Set<string>();

          for (const sel of sortedSel) {
            const measureKey = `${sel.partIndex}-${sel.staffIndex}-${sel.measureIndex}-${sel.voiceIndex || 0}`;
            if (processedMeasures.has(measureKey)) continue;
            processedMeasures.add(measureKey);

            const part = newScore.parts[sel.partIndex];
            const measure = part?.staves[sel.staffIndex]?.measures[sel.measureIndex];
            if (!measure) continue;

            const voiceIndex = sel.voiceIndex || 0;
            const voice = measure.getVoice(voiceIndex) || [];
            const newVoice = [...voice];

            const selNoteIndices = new Set(
              sortedSel
                .filter(
                  (s) =>
                    s.partIndex === sel.partIndex &&
                    s.staffIndex === sel.staffIndex &&
                    s.measureIndex === sel.measureIndex &&
                    (s.voiceIndex || 0) === voiceIndex,
                )
                .map((s) => s.noteIndex),
            );

            let i = 0;

            while (i < newVoice.length) {
              if (newVoice[i]?.tuplet && selNoteIndices.has(i)) {
                let start = i;

                while (
                  start > 0 &&
                  newVoice[start - 1]?.tuplet &&
                  newVoice[start]?.tuplet?.type !== 'start'
                ) {
                  start--;
                }

                let stop = i;

                while (
                  stop < newVoice.length - 1 &&
                  newVoice[stop]?.tuplet?.type !== 'stop' &&
                  newVoice[stop + 1]?.tuplet &&
                  newVoice[stop + 1]?.tuplet?.type !== 'start'
                ) {
                  stop++;
                }

                const trailingNotes = newVoice.slice(start + 1, stop + 1);
                const allTrailingAreRests =
                  trailingNotes.length > 0 && trailingNotes.every((n) => n.isRest);

                if (allTrailingAreRests) {
                  const origDur = getNextLargerDuration(newVoice[start].duration as Duration);
                  newVoice[start] = newVoice[start].withDuration(origDur, 0).withTuplet(undefined);
                  newVoice.splice(start + 1, stop - start);
                  i = start + 1;
                } else {
                  for (let j = start; j <= stop; j++) {
                    newVoice[j] = newVoice[j].withTuplet(undefined);
                  }
                  i = stop + 1;
                }
              } else {
                i++;
              }
            }

            const newMeasure = measure.withVoice(voiceIndex, newVoice);
            newScore = newScore.replaceMeasure(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              newMeasure,
              !layoutConfig.isFreeStyle,
            );
          }

          onUpdateScore(newScore);
        } else if (selection.length === 1) {
          const sel = selection[0];
          const noteSet = getNoteFromScore(score, sel);
          if (!noteSet) return;

          const smallerDur = getNextSmallerDuration(noteSet.duration as Duration);

          const partIndex = sel.partIndex;
          const staffIndex = sel.staffIndex;
          const measureIndex = sel.measureIndex;
          const voiceIndex = sel.voiceIndex || 0;
          const noteIndex = sel.noteIndex;

          const part = score.parts[partIndex];
          const measure = part?.staves[staffIndex]?.measures[measureIndex];
          if (!measure) return;

          const voice = measure.getVoice(voiceIndex) || [];
          const newVoice = [...voice];

          const newNotes: NoteSet[] = [];

          const n1 = noteSet
            .withDuration(smallerDur, 0)
            .withTuplet({ actual, normal, type: 'start' });
          newNotes.push(n1);

          for (let i = 1; i < actual; i++) {
            const isStop = i === actual - 1;
            const restNoteSet = new NoteSet([new Note(smallerDur, undefined, true, 0)]).withTuplet({
              actual,
              normal,
              type: isStop ? 'stop' : 'middle',
            });
            newNotes.push(restNoteSet);
          }

          newVoice.splice(noteIndex, 1, ...newNotes);

          const newMeasure = measure.withVoice(voiceIndex, newVoice);
          const updatedScore = score.replaceMeasure(
            partIndex,
            staffIndex,
            measureIndex,
            newMeasure,
            !layoutConfig.isFreeStyle,
          );
          onUpdateScore(updatedScore);
        } else {
          applyBulkUpdate((currScore, sel) => {
            const idx = sortedSel.findIndex(
              (s) =>
                s.partIndex === sel.partIndex &&
                s.staffIndex === sel.staffIndex &&
                s.measureIndex === sel.measureIndex &&
                s.noteIndex === sel.noteIndex &&
                s.voiceIndex === sel.voiceIndex,
            );
            let type: 'start' | 'middle' | 'stop' = 'middle';
            if (idx === 0) type = 'start';
            if (idx === sortedSel.length - 1) type = 'stop';
            if (sortedSel.length === 1) type = 'start';
            const note = getNoteFromScore(currScore, sel);
            if (!note) return currScore;
            const vIdx = sel.voiceIndex || 0;
            const newNote = note.withTuplet({ actual, normal, type });
            return currScore.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              newNote,
              vIdx,
            );
          }, true);
        }
      }
    },
    userTier: userTier,
    isAdmin: isAdmin,
    hideToolbars: assignmentSettings?.hideToolbars,
    assignmentWork: (isAnnotationMode ? 'review' : assignment ? 'student' : undefined) as
      | 'student'
      | 'review'
      | undefined,
    onZoomIn,
    onZoomOut,
    zoomLevel,
    onZoomChange,
    onResetZoom,
    collapsePalette: collapsePalette,
    viewMode: viewMode,
    onViewModeChange: onViewModeChange,
    isMultiMeasureRest:
      selection.length > 0
        ? (() => {
            const sel = selection[0];
            return (
              score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex]
                ?.multiMeasureRestCount !== undefined
            );
          })()
        : false,
    // Measure-level state for the Measures palette. All of these drive toggle
    // buttons, so without them the buttons act on the score but never show
    // whether they are on — the roadmap words in particular toggle on click.
    roadmapDirections: roadmapDirections,
    currentMeasureRepeat:
      selection.length > 0
        ? score.parts[selection[0].partIndex]?.staves[selection[0].staffIndex]?.measures[
            selection[0].measureIndex
          ]?.measureRepeatCount
        : undefined,
    currentBarlineStyle:
      selection.length > 0
        ? (() => {
            const sel = selection[0];
            return score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex]
              ?.barlineStyle;
          })()
        : undefined,
    hasBarlineFermata:
      selection.length > 0
        ? Boolean(score.measureMetadata[selection[0].measureIndex]?.barlineFermata)
        : false,
    onBarlineFermataChange: (enabled: boolean) => {
      if (selection.length === 0 || !onUpdateScore) return;
      const processed = new Set<number>();
      applyBulkUpdate((currScore, sel) => {
        if (processed.has(sel.measureIndex)) return currScore;
        processed.add(sel.measureIndex);
        return currScore.withMeasureMetadata(sel.measureIndex, {
          barlineFermata: enabled ? { placement: 'above' } : undefined,
        });
      }, true);
    },
    hasOssia:
      selection.length > 0
        ? (() => {
            const sel = selection[0];
            const m =
              score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
            return Boolean(m?.ossiaVoices && m.ossiaVoices.length > 0);
          })()
        : false,
    onOssiaToggle: (enabled: boolean) => {
      if (selection.length === 0 || !onUpdateScore) return;
      const processed = new Set<string>();
      applyBulkUpdate((currScore, sel) => {
        const key = `${sel.partIndex}:${sel.staffIndex}:${sel.measureIndex}`;
        if (processed.has(key)) return currScore;
        processed.add(key);
        const m =
          currScore.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
        if (!m) return currScore;
        const nextOssia = enabled
          ? [m.voices[0].map((ns) => NoteSet.fromJSON(ns.toJSON()))]
          : undefined;
        return currScore.replaceMeasure(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          m.withOssia(nextOssia),
        );
      }, true);
    },
    hasDivisi:
      selection.length > 0
        ? (() => {
            const sel = selection[0];
            const m =
              score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
            return Boolean(m?.divisiVoices && m.divisiVoices.length > 0);
          })()
        : false,
    onDivisiToggle: (enabled: boolean) => {
      if (selection.length === 0 || !onUpdateScore) return;
      const processed = new Set<string>();
      applyBulkUpdate((currScore, sel) => {
        const key = `${sel.partIndex}:${sel.staffIndex}:${sel.measureIndex}`;
        if (processed.has(key)) return currScore;
        processed.add(key);
        const m =
          currScore.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
        if (!m) return currScore;
        const sourceVoices = m.voices.length > 1 ? m.voices.slice(1) : [m.voices[0]];
        const nextDivisi = enabled
          ? sourceVoices.map((v) => v.map((ns) => NoteSet.fromJSON(ns.toJSON())))
          : undefined;
        return currScore.replaceMeasure(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          m.withDivisi(nextDivisi),
        );
      }, true);
    },
    hasPolymeter:
      selection.length > 0
        ? (() => {
            const sel = selection[0];
            const m =
              score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
            if (!m) return false;
            if (m.polymeterBarlines && m.polymeterBarlines.length > 0) return true;
            return m.timeSignature !== undefined;
          })()
        : false,
    onPolymeterToggle: () => {
      if (selection.length === 0 || !onUpdateScore) return;
      const sel = selection[0];
      const staff = score.parts[sel.partIndex]?.staves[sel.staffIndex];
      const m = staff?.measures[sel.measureIndex];
      if (!m) return;
      const onset = m.getNoteOffset(sel.voiceIndex || 0, sel.noteIndex);
      const sysTS = score.getTimeSignatureAt(sel.measureIndex, staff);
      const barDur = m.getExpectedDuration(sysTS);
      const targetOffset = onset > 1e-4 && onset < barDur - 1e-4 ? onset : barDur / 2;
      const existing = m.polymeterBarlines ?? [];
      const hasAtOffset = existing.some((b) => Math.abs(b - targetOffset) < 1e-3);
      const nextBars = hasAtOffset
        ? existing.filter((b) => Math.abs(b - targetOffset) >= 1e-3)
        : [...existing, targetOffset].sort((a, b) => a - b);
      onUpdateScore(
        score.replaceMeasure(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          m.withPolymeterBarlines(nextBars),
        ),
      );
    },
    hasCueNotes:
      selection.length > 0
        ? (() => {
            const sel = selection[0];
            const m =
              score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
            return measureHasCueVoice(m);
          })()
        : false,
    onCueNotesToggle: (enabled: boolean) => {
      if (selection.length === 0 || !onUpdateScore) return;
      const processed = new Set<string>();
      applyBulkUpdate((currScore, sel) => {
        const key = `${sel.partIndex}:${sel.staffIndex}:${sel.measureIndex}`;
        if (processed.has(key)) return currScore;
        processed.add(key);
        return toggleMeasureCueNotes(
          currScore,
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          enabled,
        );
      }, true);
    },
    isCondensed:
      selection.length > 0
        ? (() => {
            const sel = selection[0];
            const m =
              score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
            return measureIsCondensed(m);
          })()
        : false,
    onCondenseToggle: (enabled: boolean) => {
      if (selection.length === 0 || !onUpdateScore) return;
      const processed = new Set<string>();
      applyBulkUpdate((currScore, sel) => {
        const key = `${sel.partIndex}:${sel.staffIndex}:${sel.measureIndex}`;
        if (processed.has(key)) return currScore;
        processed.add(key);
        return toggleMeasureCondensing(
          currScore,
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          enabled,
        );
      }, true);
    },
    hasHarpPedals:
      selection.length > 0
        ? (() => {
            const sel = selection[0];
            const m =
              score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
            return Boolean(m?.harpPedals && m.harpPedals.length === 7);
          })()
        : false,
    onHarpPedalsToggle: (enabled: boolean) => {
      if (selection.length === 0 || !onUpdateScore) return;
      const processed = new Set<string>();
      applyBulkUpdate((currScore, sel) => {
        const key = `${sel.partIndex}:${sel.staffIndex}:${sel.measureIndex}`;
        if (processed.has(key)) return currScore;
        processed.add(key);
        return toggleMeasureHarpPedals(
          currScore,
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          enabled,
        );
      }, true);
    },
    hasSmartPageTurns: !!layoutConfig.optimizePageTurns,
    onSmartPageTurnsToggle: (enabled: boolean) => {
      if (!onUpdateScore) return;
      onUpdateScore(score.withLayoutConfig({ ...layoutConfig, optimizePageTurns: enabled }));
    },
    hasWingedRepeats: !!layoutConfig.wingedRepeats,
    onWingedRepeatsChange: (enabled: boolean) => {
      if (!onUpdateScore) return;
      onUpdateScore(score.withLayoutConfig({ ...layoutConfig, wingedRepeats: enabled }));
    },
    hasMensurstrich: !!layoutConfig.mensurstrich,
    onMensurstrichChange: (enabled: boolean) => {
      if (!onUpdateScore) return;
      onUpdateScore(score.withLayoutConfig({ ...layoutConfig, mensurstrich: enabled }));
    },
    hasAmbitus: !!layoutConfig.showAmbitus,
    onAmbitusToggle: (enabled: boolean) => {
      if (!onUpdateScore) return;
      onUpdateScore(score.withLayoutConfig({ ...layoutConfig, showAmbitus: enabled }));
    },
    hasRangeWarnings: !!layoutConfig.showRangeWarnings,
    onRangeWarningsToggle: (enabled: boolean) => {
      if (!onUpdateScore) return;
      onUpdateScore(score.withLayoutConfig({ ...layoutConfig, showRangeWarnings: enabled }));
    },
    onRunNotationDoctor: () => {
      if (!onUpdateScore) return;
      const result = runNotationDoctor(score);
      onUpdateScore(result.score);
    },
    onOpenQuickEntry: () => {
      handleOpenQuickEntry('auto');
    },
    hasAlternatingTimeSignature: (() => {
      const mIdx = selection.length > 0 ? selection[0].measureIndex : 0;
      return Boolean(score.getTimeSignatureAt(mIdx)?.alternating);
    })(),
    onAlternatingTimeSignatureToggle: (enabled: boolean) => {
      if (!onUpdateScore) return;
      const mIdx = selection.length > 0 ? selection[0].measureIndex : 0;
      const currentTs = score.getTimeSignatureAt(mIdx);
      const altBeats = currentTs.beats === 3 ? 2 : 3;
      const nextTs = enabled
        ? { ...currentTs, alternating: { beats: altBeats, beatType: currentTs.beatType } }
        : (() => {
            const { alternating: _alt, ...rest } = currentTs;
            return rest;
          })();
      onUpdateScore(score.withMeasureMetadata(mIdx, { timeSignature: nextTs }));
    },
    // ── Engrave Mode Callbacks ──────────────────────────────────────────────────────────
    isSystemLocked: (() => {
      const mIdx = selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;
      return Boolean(score.measureMetadata[mIdx]?.keepWithNext);
    })(),
    onLockSystem: () => {
      if (!onUpdateScore || !layout) return;
      const targetMeasure =
        selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;

      for (const page of layout.pages) {
        for (const sys of page.systemLayouts) {
          const measures = sys.staffLayouts[0]?.measureLayouts ?? [];

          if (measures.some((m) => m.measureIndex === targetMeasure)) {
            const firstM = measures[0]?.measureIndex;
            const lastM = measures[measures.length - 1]?.measureIndex;

            if (firstM !== undefined && lastM !== undefined) {
              onUpdateScore(score.makeIntoSystem(firstM, lastM));
            }
            return;
          }
        }
      }
    },
    onLockPage: () => {
      if (!onUpdateScore || !layout) return;
      const page = layout.pages[currentPage];
      if (!page) return;
      let nextScore = score;

      for (const sys of page.systemLayouts) {
        const measures = sys.staffLayouts[0]?.measureLayouts ?? [];
        const firstM = measures[0]?.measureIndex;
        const lastM = measures[measures.length - 1]?.measureIndex;

        if (firstM !== undefined && lastM !== undefined) {
          nextScore = nextScore.makeIntoSystem(firstM, lastM);
        }
      }

      const lastSys = page.systemLayouts[page.systemLayouts.length - 1];
      const lastMeasures = lastSys?.staffLayouts[0]?.measureLayouts ?? [];
      const pageEndM = lastMeasures[lastMeasures.length - 1]?.measureIndex;

      if (pageEndM !== undefined) {
        nextScore = nextScore.withMeasureMetadata(pageEndM, { pageBreak: true });
      }
      onUpdateScore(nextScore);
    },
    onUnlockFormat: () => {
      if (!onUpdateScore) return;
      if (selection.length > 0) {
        const indices = selection.map((s) => s.measureIndex);
        const minM = Math.min(...indices);
        const maxM = Math.max(...indices);

        if (minM !== maxM) {
          onUpdateScore(score.unlockSystemRange(minM, maxM));
          return;
        }
      }

      const targetMeasure =
        selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;

      for (const page of layout?.pages ?? []) {
        for (const sys of page.systemLayouts) {
          const measures = sys.staffLayouts[0]?.measureLayouts ?? [];

          if (measures.some((m) => m.measureIndex === targetMeasure)) {
            const firstM = measures[0]?.measureIndex ?? targetMeasure;
            const lastM = measures[measures.length - 1]?.measureIndex ?? targetMeasure;
            onUpdateScore(score.unlockSystemRange(firstM, lastM));
            return;
          }
        }
      }
      onUpdateScore(score.unlockSystemRange(0, Math.max(0, score.getMeasureCount() - 1)));
    },
    onMakeIntoSystem: () => {
      if (!onUpdateScore) return;
      if (selection.length > 0) {
        const indices = Array.from(new Set(selection.map((s) => s.measureIndex))).sort(
          (a, b) => a - b,
        );

        if (indices.length >= 2) {
          onUpdateScore(score.makeIntoSystem(indices[0], indices[indices.length - 1]));
          return;
        }
      }

      // Single bar or no selection: lock the current system
      const targetMeasure =
        selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;

      for (const page of layout?.pages ?? []) {
        for (const sys of page.systemLayouts) {
          const measures = sys.staffLayouts[0]?.measureLayouts ?? [];

          if (measures.some((m) => m.measureIndex === targetMeasure)) {
            const firstM = measures[0]?.measureIndex;
            const lastM = measures[measures.length - 1]?.measureIndex;

            if (firstM !== undefined && lastM !== undefined) {
              onUpdateScore(score.makeIntoSystem(firstM, lastM));
            }
            return;
          }
        }
      }
    },
    onMoveBarToPrevSystem: () => {
      if (!onUpdateScore || !layout) return;
      const targetMeasure =
        selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;
      const allSystems = layout.pages.flatMap((p) => p.systemLayouts);
      const sysIdx = allSystems.findIndex((sys) =>
        (sys.staffLayouts[0]?.measureLayouts ?? []).some((m) => m.measureIndex === targetMeasure),
      );
      if (sysIdx <= 0) return;
      const prevMeasures = allSystems[sysIdx - 1].staffLayouts[0]?.measureLayouts ?? [];
      const curMeasures = allSystems[sysIdx].staffLayouts[0]?.measureLayouts ?? [];
      const prevStart = prevMeasures[0]?.measureIndex;
      const curStart = curMeasures[0]?.measureIndex;
      if (prevStart === undefined || curStart === undefined) return;
      onUpdateScore(score.makeIntoSystem(prevStart, curStart));
    },
    onMoveBarToNextSystem: () => {
      if (!onUpdateScore || !layout) return;
      const targetMeasure =
        selection.length > 0 ? selection[0].measureIndex : currentVisibleMeasure;
      const allSystems = layout.pages.flatMap((p) => p.systemLayouts);
      const sysIdx = allSystems.findIndex((sys) =>
        (sys.staffLayouts[0]?.measureLayouts ?? []).some((m) => m.measureIndex === targetMeasure),
      );
      if (sysIdx < 0) return;
      const curMeasures = allSystems[sysIdx].staffLayouts[0]?.measureLayouts ?? [];
      if (curMeasures.length <= 1) return;
      const curStart = curMeasures[0].measureIndex;
      const newEnd = curMeasures[curMeasures.length - 2].measureIndex;
      const pushedMeasure = curMeasures[curMeasures.length - 1].measureIndex;
      let nextScore = score.makeIntoSystem(curStart, newEnd);
      nextScore = nextScore.withMeasureMetadata(pushedMeasure, {
        keepWithNext: undefined,
        systemBreak: false,
      });
      onUpdateScore(nextScore);
    },
    onTightenSpacing: () => {
      if (!onUpdateScore) return;
      const targetMeasures =
        selection.length > 0
          ? Array.from(new Set(selection.map((s) => s.measureIndex)))
          : (() => {
              for (const page of layout?.pages ?? []) {
                for (const sys of page.systemLayouts) {
                  const mList = sys.staffLayouts[0]?.measureLayouts ?? [];

                  if (mList.some((m) => m.measureIndex === currentVisibleMeasure)) {
                    return mList.map((m) => m.measureIndex);
                  }
                }
              }
              return [currentVisibleMeasure];
            })();
      let nextScore = score;

      for (const mIdx of targetMeasures) {
        score.parts.forEach((part, pIdx) => {
          part.staves.forEach((staff, sIdx) => {
            const m = staff.measures[mIdx];
            if (!m) return;
            const prevScale = m.columnSpacingOverrides?.['scale'] ?? 0;
            nextScore = nextScore.replaceMeasure(
              pIdx,
              sIdx,
              mIdx,
              m.withColumnSpacingOverride('scale', Number((prevScale - 0.35).toFixed(3))),
            );
          });
        });
      }
      onUpdateScore(nextScore);
    },
    onLoosenSpacing: () => {
      if (!onUpdateScore) return;
      const targetMeasures =
        selection.length > 0
          ? Array.from(new Set(selection.map((s) => s.measureIndex)))
          : (() => {
              for (const page of layout?.pages ?? []) {
                for (const sys of page.systemLayouts) {
                  const mList = sys.staffLayouts[0]?.measureLayouts ?? [];

                  if (mList.some((m) => m.measureIndex === currentVisibleMeasure)) {
                    return mList.map((m) => m.measureIndex);
                  }
                }
              }
              return [currentVisibleMeasure];
            })();
      let nextScore = score;

      for (const mIdx of targetMeasures) {
        score.parts.forEach((part, pIdx) => {
          part.staves.forEach((staff, sIdx) => {
            const m = staff.measures[mIdx];
            if (!m) return;
            const prevScale = m.columnSpacingOverrides?.['scale'] ?? 0;
            nextScore = nextScore.replaceMeasure(
              pIdx,
              sIdx,
              mIdx,
              m.withColumnSpacingOverride('scale', Number((prevScale + 0.35).toFixed(3))),
            );
          });
        });
      }
      onUpdateScore(nextScore);
    },
    onResetNoteSpacing: () => {
      if (!onUpdateScore) return;
      const targetMeasures =
        selection.length > 0
          ? Array.from(new Set(selection.map((s) => s.measureIndex)))
          : Array.from({ length: score.getMeasureCount() }, (_, i) => i);
      let nextScore = score;

      for (const mIdx of targetMeasures) {
        score.parts.forEach((part, pIdx) => {
          part.staves.forEach((staff, sIdx) => {
            const m = staff.measures[mIdx];
            if (!m) return;
            nextScore = nextScore.replaceMeasure(
              pIdx,
              sIdx,
              mIdx,
              m.withColumnSpacingOverrides(undefined),
            );
          });
        });
      }
      onUpdateScore(nextScore);
    },
    onResetStaffSpacing: () => {
      if (!onUpdateScore) return;
      const targetMeasures =
        selection.length > 0
          ? Array.from(new Set(selection.map((s) => s.measureIndex)))
          : Array.from({ length: score.getMeasureCount() }, (_, i) => i);
      let nextScore = score;

      for (const mIdx of targetMeasures) {
        nextScore = nextScore.withMeasureMetadata(mIdx, { topSystemDistance: undefined });
        nextScore.parts.forEach((part, pIdx) => {
          part.staves.forEach((staff, sIdx) => {
            const m = staff.measures[mIdx];
            if (!m || m.staffDistance === undefined) return;
            nextScore = nextScore.replaceMeasure(pIdx, sIdx, mIdx, m.withStaffDistance(undefined));
          });
        });
      }
      onUpdateScore(nextScore);
    },
    onStaffSizeDelta: (delta: number) => {
      if (!onUpdateScore) return;
      const currentSpacing = layoutConfig.staffLineSpacing || 10;
      const nextSpacing = Math.max(6, Math.min(16, currentSpacing + delta));
      onUpdateScore(score.withLayoutConfig({ ...layoutConfig, staffLineSpacing: nextSpacing }));
    },
    onAutoFitStaffSize: () => {
      if (!onUpdateScore) return;
      const totalStaves = score.getAllStaves().length;
      const optimalSpacing =
        totalStaves >= 8 ? 7 : totalStaves >= 5 ? 8.5 : totalStaves >= 3 ? 9.5 : 10;
      onUpdateScore(score.withLayoutConfig({ ...layoutConfig, staffLineSpacing: optimalSpacing }));
    },
    isCueStaff: (() => {
      const sel = effectiveActionSelection[0];
      if (!sel) return false;
      const staff = score.parts[sel.partIndex]?.staves[sel.staffIndex];
      return staff?.sizeScale !== undefined && staff.sizeScale < 1;
    })(),
    onCueStaffToggle: (enabled?: boolean) => {
      if (!onUpdateScore) return;
      const targets =
        effectiveActionSelection.length > 0
          ? effectiveActionSelection
          : [{ partIndex: 0, staffIndex: 0, measureIndex: 0, noteIndex: 0 }];
      const firstSel = targets[0];
      const firstStaff = score.parts[firstSel.partIndex]?.staves[firstSel.staffIndex];
      if (!firstStaff) return;
      const isCurrentlyCue = firstStaff.sizeScale !== undefined && firstStaff.sizeScale < 1;
      const nextCue = enabled !== undefined ? enabled : !isCurrentlyCue;
      const nextScale = nextCue ? 0.75 : undefined;
      const processed = new Set<string>();
      let nextScore = score;

      for (const sel of targets) {
        const key = `${sel.partIndex}:${sel.staffIndex}`;
        if (processed.has(key)) continue;
        processed.add(key);
        const staff = nextScore.parts[sel.partIndex]?.staves[sel.staffIndex];
        if (!staff) continue;
        nextScore = nextScore.replaceStaff(
          sel.partIndex,
          sel.staffIndex,
          staff.withSizeScale(nextScale),
        );
      }
      onUpdateScore(nextScore);
    },
    hideEmptyStaves: !!layoutConfig.hideEmptyStaves,
    onToggleHideEmptyStaves: () => {
      if (!onUpdateScore) return;
      onUpdateScore(
        score.withLayoutConfig({
          ...layoutConfig,
          hideEmptyStaves: !layoutConfig.hideEmptyStaves,
        }),
      );
    },
    showSystemDividers: !!layoutConfig.systemDivider,
    onToggleSystemDividers: () => {
      if (!onUpdateScore) return;
      onUpdateScore(
        score.withLayoutConfig({
          ...layoutConfig,
          systemDivider: !layoutConfig.systemDivider,
        }),
      );
    },
    onFlattenBeam: () => {
      if (!onUpdateScore) return;
      if (selectedMarking?.kind === 'beam') {
        onUpdateScore(
          updateNoteInScore(score, selectedMarking.start, (n) =>
            n.withBeamOverride({ flat: true, leftDy: 0, rightDy: 0 }),
          ),
        );
        return;
      }
      if (selection.length > 0) {
        applyBulkUpdate((currScore, sel) =>
          updateNoteInScore(currScore, sel, (n) =>
            n.withBeamOverride({ flat: true, leftDy: 0, rightDy: 0 }),
          ),
        );
      }
    },
    onResetBeamSlope: () => {
      if (!onUpdateScore) return;
      if (selectedMarking?.kind === 'beam') {
        onUpdateScore(
          updateNoteInScore(score, selectedMarking.start, (n) => n.withBeamOverride(undefined)),
        );
        return;
      }
      if (selection.length > 0) {
        applyBulkUpdate((currScore, sel) =>
          updateNoteInScore(currScore, sel, (n) => n.withBeamOverride(undefined)),
        );
      }
    },
    onResetStemLength: () => {
      if (!onUpdateScore) return;
      if (selectedMarking?.kind === 'stem') {
        onUpdateScore(
          updateNoteInScore(score, selectedMarking.start, (n) => n.withStemLengthDelta(undefined)),
        );
        return;
      }
      if (selection.length > 0) {
        applyBulkUpdate((currScore, sel) =>
          updateNoteInScore(currScore, sel, (n) => n.withStemLengthDelta(undefined)),
        );
      }
    },
    onFlipCurve: () => {
      if (!onUpdateScore) return;
      if (selectedMarking?.kind === 'slur') {
        const slurNum = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 1;
        onUpdateScore(
          updateNoteInScore(score, selectedMarking.start, (n) => {
            const slurs = n.slurs?.length ? n.slurs : n.slur ? [n.slur] : [];
            return n.withSlurs(
              slurs.map((s) =>
                (s.number ?? 1) === slurNum && s.placement === 'start'
                  ? { ...s, direction: s.direction === 'down' ? 'up' : 'down' }
                  : s,
              ),
            );
          }),
        );
        return;
      }
      if (selectedMarking?.kind === 'tie') {
        const tieIdx = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 0;
        onUpdateScore(
          updateNoteInScore(score, { ...selectedMarking.start, pitchIndex: tieIdx }, (n) => {
            const target = n.notes[tieIdx] ?? n.notes[0];
            if (!target) return n;
            const currentDir = target.tieSpans?.find((t) => t.placement === 'start')?.direction;
            const nextDir: 'up' | 'down' = currentDir === 'down' ? 'up' : 'down';
            const updatedNotes = n.notes.map((note, idx) =>
              idx === tieIdx ? note.withTieDirection(nextDir) : note,
            );
            return new NoteSet(updatedNotes);
          }),
        );
        return;
      }
      if (selection.length > 0) {
        applyBulkUpdate((currScore, sel) =>
          updateNoteInScore(currScore, sel, (n) => {
            const slurs = n.slurs?.length ? n.slurs : n.slur ? [n.slur] : [];
            if (slurs.length === 0) return n;
            return n.withSlurs(
              slurs.map((s) =>
                s.placement === 'start'
                  ? { ...s, direction: s.direction === 'down' ? 'up' : 'down' }
                  : s,
              ),
            );
          }),
        );
      }
    },
    onResetCurveShape: () => {
      if (!onUpdateScore) return;
      if (selectedMarking?.kind === 'slur') {
        const slurNum = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 1;
        onUpdateScore(
          updateNoteInScore(score, selectedMarking.start, (n) =>
            n.withSlurBezierOffsets(slurNum, undefined),
          ),
        );
        return;
      }
      if (selectedMarking?.kind === 'tie') {
        const tieIdx = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 0;
        onUpdateScore(
          updateNoteInScore(score, { ...selectedMarking.start, pitchIndex: tieIdx }, (n) =>
            n.withTieBezierOffsets(undefined, tieIdx),
          ),
        );
        return;
      }
      if (selection.length > 0) {
        applyBulkUpdate((currScore, sel) =>
          updateNoteInScore(currScore, sel, (n) =>
            n.withSlurBezierOffsets(1, undefined).withTieBezierOffsets(undefined),
          ),
        );
      }
    },
    onAlignMarkingsInRow: () => {
      if (!onUpdateScore) return;
      // Aligns the vertical dy offset of markings of the selected kind (or dynamics/hairpins) across the selected range or current system
      const targetKind = selectedMarking?.kind ?? 'dynamic';
      const targetMeasures =
        selection.length > 0
          ? Array.from(new Set(selection.map((s) => s.measureIndex)))
          : (() => {
              const anchorM = selectedMarking?.start.measureIndex ?? currentVisibleMeasure;

              for (const page of layout?.pages ?? []) {
                for (const sys of page.systemLayouts) {
                  const mList = sys.staffLayouts[0]?.measureLayouts ?? [];

                  if (mList.some((m) => m.measureIndex === anchorM)) {
                    return mList.map((m) => m.measureIndex);
                  }
                }
              }
              return [anchorM];
            })();
      const pIdx = selectedMarking?.start.partIndex ?? selection[0]?.partIndex ?? 0;
      const sIdx = selectedMarking?.start.staffIndex ?? selection[0]?.staffIndex ?? 0;
      const refDy = selectedMarking
        ? (getNoteFromScore(score, selectedMarking.start)?.markingOffsets?.[targetKind]?.dy ?? 0)
        : 0;
      let nextScore = score;

      for (const mIdx of targetMeasures) {
        const measure = nextScore.parts[pIdx]?.staves[sIdx]?.measures[mIdx];
        if (!measure) continue;
        measure.voices.forEach((voice, vIdx) => {
          voice.forEach((ns, nIdx) => {
            const existing = ns.markingOffsets?.[targetKind];

            if (
              existing ||
              (targetKind === 'dynamic' && ns.notes[0]?.dynamic) ||
              (targetKind === 'hairpin' && ns.hairpin)
            ) {
              nextScore = nextScore.replaceNote(
                pIdx,
                sIdx,
                mIdx,
                nIdx,
                ns.withMarkingOffset(targetKind, { dx: existing?.dx ?? 0, dy: refDy }),
                vIdx,
              );
            }
          });
        });
      }
      onUpdateScore(nextScore);
    },
    onResetMarkingPosition: () => {
      if (!onUpdateScore) return;
      if (selectedMarking) {
        const anchor = selectedMarking.start;

        if (selectedMarking.kind === 'beam') {
          onUpdateScore(updateNoteInScore(score, anchor, (n) => n.withBeamOverride(undefined)));
          return;
        }
        if (selectedMarking.kind === 'stem') {
          onUpdateScore(updateNoteInScore(score, anchor, (n) => n.withStemLengthDelta(undefined)));
          return;
        }
        if (selectedMarking.kind === 'slur') {
          const slurNum = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 1;
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) => n.withSlurBezierOffsets(slurNum, undefined)),
          );
          return;
        }
        if (selectedMarking.kind === 'tie') {
          const tieIdx = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 0;
          onUpdateScore(
            updateNoteInScore(score, { ...anchor, pitchIndex: tieIdx }, (n) =>
              n.withTieBezierOffsets(undefined, tieIdx),
            ),
          );
          return;
        }
        if (BAR_KINDS.has(selectedMarking.kind) || anchor.noteIndex < 0) {
          onUpdateScore(
            score.withMeasureMarkingOffset(anchor.measureIndex, selectedMarking.kind, undefined),
          );
          return;
        }

        const key =
          selectedMarking.detail !== undefined
            ? `${selectedMarking.kind}:${selectedMarking.detail}`
            : selectedMarking.kind;
        onUpdateScore(
          updateNoteInScore(score, anchor, (n) =>
            n.withMarkingOffset(key, undefined).withMarkingOffset(selectedMarking.kind, undefined),
          ),
        );
        return;
      }
      if (effectiveActionSelection.length > 0) {
        let nextScore = score;

        for (const sel of effectiveActionSelection) {
          const onsetKey = String(sel.noteIndex);
          nextScore = updateNoteInScore(nextScore, sel, (n) => n.resetEngraveOverrides());
          nextScore.parts.forEach((part, pIdx) => {
            part.staves.forEach((staff, sIdx) => {
              const m = staff.measures[sel.measureIndex];
              if (!m) return;
              nextScore = nextScore.replaceMeasure(
                pIdx,
                sIdx,
                sel.measureIndex,
                isFullMeasureSelection
                  ? m.withColumnSpacingOverrides(undefined)
                  : m.withColumnSpacingOverride(onsetKey, undefined),
              );
            });
          });
        }
        onUpdateScore(nextScore);
      }
    },
    onResetAllEngraveOverrides: () => {
      if (!onUpdateScore) return;
      let nextScore = score;
      const targetMeasures =
        selection.length > 0
          ? Array.from(new Set(selection.map((s) => s.measureIndex)))
          : Array.from({ length: score.getMeasureCount() }, (_, i) => i);

      for (const mIdx of targetMeasures) {
        nextScore = nextScore.withMeasureMetadata(mIdx, {
          markingOffsets: undefined,
        });
        nextScore.parts.forEach((part, pIdx) => {
          part.staves.forEach((staff, sIdx) => {
            const m = staff.measures[mIdx];
            if (!m) return;
            const cleanedVoices = m.voices.map((voice) =>
              voice.map((ns) => ns.resetEngraveOverrides()),
            );
            nextScore = nextScore.replaceMeasure(
              pIdx,
              sIdx,
              mIdx,
              m
                .withVoices(cleanedVoices)
                .withColumnSpacingOverrides(undefined)
                .withMarkingOffset('', undefined),
            );
          });
        });
      }
      onUpdateScore(nextScore);
    },
    selectedStaffText:
      selection.length > 0 ? (getNoteFromScore(score, selection[0])?.staffText ?? null) : null,
    currentVoltaNumbers: currentVoltaNumbers,
    currentRepeatTypes: currentRepeatTypes,
    onMultiMeasureRestChange: () => {
      if (selection.length > 0 && onUpdateScore) {
        const selectionByPart = new Map<number, number[]>();

        for (const sel of selection) {
          if (!selectionByPart.has(sel.partIndex)) {
            selectionByPart.set(sel.partIndex, []);
          }
          selectionByPart.get(sel.partIndex)!.push(sel.measureIndex);
        }

        let newScore = score;
        let didChange = false;

        for (const [partIndex, measureIndices] of selectionByPart.entries()) {
          const uniqueMeasures = Array.from(new Set(measureIndices)).sort((a, b) => a - b);

          if (uniqueMeasures.length >= 2) {
            const minMeasureIndex = uniqueMeasures[0];
            const maxMeasureIndex = uniqueMeasures[uniqueMeasures.length - 1];
            const length = maxMeasureIndex - minMeasureIndex + 1;

            const part = newScore.parts[partIndex];
            const newStaves = [...part.staves];

            // A multi-bar rest stands for bars of silence. Writing one over bars with music in
            // them used to replace that music with rests; it now refuses, and points at the
            // setting that condenses empty bars without touching anything (`RUL-M1`).
            const isRemovingAny = part.staves.some(
              (st) => st.measures[minMeasureIndex]?.multiMeasureRestCount !== undefined,
            );
            const hasMusic = part.staves.some((st) =>
              st.measures
                .slice(minMeasureIndex, maxMeasureIndex + 1)
                .some((m) => m.voices.some((v) => v.some((ns) => !ns.isRest))),
            );

            if (!isRemovingAny && hasMusic) {
              setHarmonizeFeedback({
                message: t.multiMeasureRestNeedsEmptyBars,
                severity: 'warning',
              });
              continue;
            }

            for (let staffIndex = 0; staffIndex < part.staves.length; staffIndex++) {
              const staff = part.staves[staffIndex];
              const newMeasures = [...staff.measures];

              const firstMeasure = newMeasures[minMeasureIndex];
              const isRemoving = firstMeasure.multiMeasureRestCount !== undefined;

              if (isRemoving) {
                newMeasures[minMeasureIndex] = firstMeasure.withMultiMeasureRestCount(undefined);
              } else {
                const wholeRest = new NoteSet([new Note(Duration.Whole, undefined, true)]);
                newMeasures[minMeasureIndex] = firstMeasure
                  .withVoices([[wholeRest]])
                  .withMultiMeasureRestCount(length);

                for (let i = minMeasureIndex + 1; i <= maxMeasureIndex; i++) {
                  const m = newMeasures[i];
                  newMeasures[i] = m
                    .withVoices([[new NoteSet([new Note(Duration.Whole, undefined, true)])]])
                    .withMultiMeasureRestCount(undefined);
                }
              }

              newStaves[staffIndex] = staff.withMeasures(newMeasures);
            }

            const newPart = part.withStaves(newStaves);
            const newParts = [...newScore.parts];
            newParts[partIndex] = newPart;
            newScore = newScore.withParts(newParts);
            didChange = true;
          }
        }

        if (didChange) {
          onUpdateScore(newScore);
        }
      }
    },
    ...props,
  };
  tupletChangeRef.current = toolbarProps.onTupletChange;

  // ─── Quick actions panel ───────────────────────────────────────────────────
  // A small bar that docks in the gap under the staff system holding the
  // selection, offering the handful of edits that selection actually supports.
  // Everything it invokes is a handler the main toolbar already uses, so the
  // two can never drift apart.
  // The toolbar is the most expensive thing on the page to re-render, and it re-rendered on
  // every keystroke purely because its props were rebuilt inline. Stabilising the callbacks
  // lets `memo(NoteInputToolbar)` do its job without the handlers going stale.
  const stableToolbarProps = useStableHandlers(toolbarProps);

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

  const showQuickActions =
    isEditingPanelVisible &&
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
    if (!showQuickActions || !quickActionContext || !quickActionAnchor) return null;
    if (quickActionAnchor.pageIndex !== pageIndex) return null;

    return (
      <QuickActionsPanel
        context={quickActionContext}
        anchor={quickActionAnchor}
        pageWidth={layout?.pages[pageIndex]?.width ?? 0}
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
      />
    );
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
  const handlePenWrite = useCallback(
    (write: PenWrite) => {
      onUpdateScore?.(write.score);
      if (write.cursor) setSelection([write.cursor]);
      lastEnteredRef.current = null;
      trackNoteEntry('pen', 'note', write.notes);
      trackNoteEntry('pen', 'rest', write.rests);
      trackNoteEntry('pen', 'chord', write.chords);
      if (write.erased) trackEditorAction('penScratchOut', 'pen');
      if (write.ties) trackEditorAction('penTie', 'pen');
      if (write.marks) trackEditorAction('penMark', 'pen', { count: write.marks });
      if (write.alternative) trackEditorAction('penAlternative', 'pen');
    },
    [onUpdateScore],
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
              scale={scale}
              drawWithAnyPointer={fingerDraws}
              canBypassInkAt={(x, y) => canStylusBypassInkAt(x, y, pIdx)}
              hasDraggableNoteAt={(x, y) => hasStylusDraggableNoteAt(x, y, pIdx)}
              hasGhostNote={ghostNote !== null}
              onPenSeen={handlePenSeen}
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
      {/* ── Top bar playback control (only in vertical palette mode) ──────────────── */}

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
              sx={orientation === 'horizontal' && roomForFullScreen ? { pr: 6.5 } : undefined}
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
                    onUndo={onUndo}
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
                            overflow: 'hidden',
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
                        if (title !== score.title) onUpdateTitle?.(title);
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
                      onSave={(bpm, dur, dotted, gradual, text, metricModulation) => {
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

                              if (opening || metricModulation) {
                                newScore = newScore.withMeasureMetadata(0, {
                                  tempo: {
                                    ...opening,
                                    bpm,
                                    duration: dur,
                                    dotCount: dotted ? 1 : 0,
                                    text: text || undefined,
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
                    onSave={(timeSig, isPickup, partOnly) => {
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
                          newScore = newScore.withMeasureMetadata(measureIndex, { isPickup });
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
                  {t.practiceResultHits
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
