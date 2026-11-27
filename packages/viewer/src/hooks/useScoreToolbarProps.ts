import type { MusicBlock } from '@scorelabs/core/types/MusicBlock';
import { type Dispatch, type RefObject, type SetStateAction, useMemo } from 'react';

import { AudioPlayer } from '../../audio/AudioPlayer';
import { LayoutConfig, ScoreLayout } from '../../layouts';
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Score, type ScoreView } from '../../models/Score';
import {
  BarlineStyle,
  BeamFan,
  BracketLine,
  CourtesyAccidentalMode,
  Duration,
  Dynamic,
  HarmonicType,
  Language,
  ReverbLevel,
  StemDirection,
  ViewMode,
  defaultFretboardDiagramForChord,
} from '../../models/types';
import { BAR_KINDS, MarkingSelection } from '../../rendering/Markings';
import { NoteDuration } from '../components/NoteInputToolbar';
import { type AssignmentSettings, type ScoreCanvasProps } from '../components/ScoreCanvas';
import { useTranslation } from '../contexts/LanguageContext';
import { pickPlural } from '../i18n/plural';
import { trackNoteEntry } from '../services/analytics';
import { type PasteSpeed } from '../utils/clipboardVariants';
import { deleteMarking, replaceDynamic } from '../utils/markings';
import { sortSelection } from '../utils/measureClipboard';
import { runNotationDoctor } from '../utils/notationDoctor';
import { QuickEntryMode } from '../utils/quickEntryParser';
import {
  getNoteFromScore,
  measureHasCueVoice,
  measureIsCondensed,
  removeSlursForNote,
  toggleMeasureCondensing,
  toggleMeasureCueNotes,
  toggleMeasureHarpPedals,
  updateNoteInScore,
} from '../utils/scoreUtils';
import { getStaff } from '../utils/tabEntry';
import { NoteSelection, ToolState } from './types';
import { type useHumTranscribe } from './useHumTranscribe';
import { type UsePageTurnerReturn } from './usePageTurner';
import { type useScoreActions } from './useScoreActions';
import { useStableHandlers } from './useStableHandlers';
import { type useTranscribeMidi } from './useTranscribeMidi';

const EMPTY_STRING_LIST: string[] = [];
const EMPTY_NUMBER_LIST: number[] = [];
Object.freeze(EMPTY_STRING_LIST);
Object.freeze(EMPTY_NUMBER_LIST);

export interface TextDialogState {
  open: boolean;
  title: string;
  label: string;
  defaultValue?: string;
  multiline?: boolean;
  subtitle?: string;
  onSave: (text: string) => void;
}

export interface HarmonizeFeedbackState {
  message: string;
  severity: 'success' | 'info' | 'warning' | 'error';
}

export interface UseScoreToolbarPropsOptions {
  scoreActions: ReturnType<typeof useScoreActions>;
  activeSourcePdfUrl: string | null;
  activeViewId: string | undefined;
  activeVoice: number;
  assignment: ScoreCanvasProps['assignment'];
  assignmentSettings: AssignmentSettings | undefined;
  audioPlayer: AudioPlayer | undefined;
  canSave: boolean | undefined;
  collapsePalette: boolean;
  conductorEnabled: boolean;
  currentHasMovement: boolean;
  currentPage: number;
  currentPageBreak: boolean;
  currentSystemBreak: boolean;
  currentVisibleMeasure: number;
  effectiveActionSelection: NoteSelection[];
  expressive: boolean;
  fingerDraws: boolean;
  handleAddLyrics: () => void;
  handleApplyInfill: () => Promise<void>;
  handleChordify: () => Promise<void>;
  handleCopy: () => void;
  handleCut: () => void;
  handleDeleteSelection: () => void;
  handleDottedChangeWithFeedback: (val: number) => void;
  handleFilterSelection: (filter: number | 'notes') => void;
  handleGenerateVocalGuide: () => Promise<void>;
  handleOpenMovementDialog: (measureIndex?: number) => void;
  handleOpenQuickEntry: (mode?: QuickEntryMode) => void;
  handlePaste: () => void;
  handlePasteAtSpeed: (speed: PasteSpeed) => void;
  handleRemoveRange: () => void;
  handleRepeatSelection: () => void;
  handleSelectAll: () => void;
  handleSelectSimilar: () => void;
  handleStartChordEntry: () => void;
  handleSwapClipboard: () => void;
  handleToggleEditingPanel: (visible: boolean) => void;
  handleToggleFingerDraw: () => void;
  handleToggleKeyboard: () => void;
  handleToggleMovementsPanel: (visible: boolean) => void;
  handleTranscribe: () => void;
  handleVoiceChange: (voice: number) => void;
  humTranscribe: ReturnType<typeof useHumTranscribe>;
  ignoreOctaves: boolean;
  instrumentSettings: ScoreCanvasProps['instrumentSettings'];
  isAdmin: boolean | undefined;
  isAnnotationMode: boolean | undefined;
  isConcertPitch: boolean;
  isConductorStage: boolean;
  isEditMode: boolean;
  isEditingPanelVisible: boolean;
  isEngraveMode: boolean;
  isFullMeasureSelection: boolean;
  isHumming: boolean;
  isLocked: boolean;
  isMetronome: boolean | undefined;
  isMidiActive: boolean;
  isMovementsPanelVisible: boolean;
  isPaused: boolean | undefined;
  isPhone: boolean;
  isPlaying: boolean | undefined;
  layout: ScoreLayout;
  layoutConfig: LayoutConfig;
  offerFingerDraw: boolean;
  onDownloadMIDI: (() => void) | undefined;
  onDownloadMP3: (() => void) | undefined;
  onDownloadMusicXML: (() => void) | undefined;
  onDownloadPDF: (() => void) | undefined;
  onDuplicateScore: (() => void) | undefined;
  onEditViews: (() => void) | undefined;
  onExpressiveChange: ((expressive: boolean) => void) | undefined;
  onInstruments: (() => void) | undefined;
  onLanguageChange: ((lang: Language) => void) | undefined;
  onOpenMixer: (() => void) | undefined;
  onPageSetup: (() => void) | undefined;
  onPause: (() => void) | undefined;
  onPlay: ((startMeasure?: number) => void) | undefined;
  onPlaybackEngineChange: ((engine: 'synth' | 'samples') => void) | undefined;
  onPlaybackSpeedChange: ((speed: number) => void) | undefined;
  onRedo: (() => void) | undefined;
  onResetZoom: () => void;
  onReverbLevelChange: ((level: ReverbLevel) => void) | undefined;
  onSave: (() => void) | undefined;
  onScoreLayout: (() => void) | undefined;
  onSelectOnlyPart: ((partIndex: number) => void) | undefined;
  onSelectView: ((viewId: string) => void) | undefined;
  onSetShowSourcePdf: ((show: boolean) => void) | undefined;
  onStop: (() => void) | undefined;
  onToggleInsertMode: ((isInsert: boolean) => void) | undefined;
  onToggleMetronome: (() => void) | undefined;
  onTogglePartVisibility: ((partIndex: number) => void) | undefined;
  onTranspose: () => void;
  onTurnIn: (() => Promise<void>) | undefined;
  onUndo: (() => void) | undefined;
  onUpdateScore: ((newScore: Score) => void) | undefined;
  onViewModeChange: ((mode: ViewMode) => void) | undefined;
  onZoomChange: ((zoom: number) => void) | undefined;
  onZoomIn: () => void;
  onZoomOut: () => void;
  openStaffTextDialog: (target: NoteSelection) => void;
  pageTurner: UsePageTurnerReturn;
  playbackEngine: 'synth' | 'samples';
  playbackSpeed: number;
  playbackTime: number;
  props: {
    onAbout: () => void;
    onToggleConductor?: () => void;
    isImportedPDF?: boolean;
  };
  reportIfDurationRefused: (
    updated: Score | undefined,
    expected: { duration?: Duration; dotCount?: number },
  ) => void;
  reverbLevel: ReverbLevel;
  score: Score;
  selectedMarking: MarkingSelection | null;
  selectedTranscribeStartMeasure: number | null;
  selection: NoteSelection[];
  setConductorEnabled: Dispatch<SetStateAction<boolean>>;
  setCurrentPage: Dispatch<SetStateAction<number>>;
  setHarmonizeFeedback: Dispatch<SetStateAction<HarmonizeFeedbackState | null>>;
  setIgnoreOctaves: Dispatch<SetStateAction<boolean>>;
  setIsClefDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsConcertPitch: Dispatch<SetStateAction<boolean>>;
  setIsGoToBarOpen: Dispatch<SetStateAction<boolean>>;
  setIsKeyDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsLearningMode: Dispatch<SetStateAction<boolean>>;
  setIsMidiActive: Dispatch<SetStateAction<boolean>>;
  setIsPedalSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setIsPreparingLearningMode: Dispatch<SetStateAction<boolean>>;
  setIsScoreInfoDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsSelectionTransposeOpen: Dispatch<SetStateAction<boolean>>;
  setIsShortcutsDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsTempoDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsTimeDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsTupletDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsUserGuideOpen: Dispatch<SetStateAction<boolean>>;
  setIsWaterfallInstrumentsOpen: Dispatch<SetStateAction<boolean>>;
  setSelection: Dispatch<SetStateAction<NoteSelection[]>>;
  setShowKeyboard: Dispatch<SetStateAction<boolean>>;
  setTempoDialogTarget: Dispatch<SetStateAction<'global' | number>>;
  setTextDialogState: Dispatch<SetStateAction<TextDialogState>>;
  setToolState: Dispatch<SetStateAction<ToolState>>;
  setWaitMode: Dispatch<SetStateAction<boolean>>;
  showKeyboard: boolean;
  showSourcePdf: boolean | undefined;
  singlePartIndex: number | undefined;
  subscribePlaybackTime: (listener: (time: number) => void) => () => void;
  toggleConductorStage: () => void;
  toggleEditMode: () => void;
  toggleEngraveMode: (next?: boolean) => void;
  toolState: ToolState;
  totalDuration: number;
  transcribe: ReturnType<typeof useTranscribeMidi>;
  tupletChangeRef: RefObject<((actual: number, normal: number) => void) | null>;
  userTier: string;
  viewMode: ViewMode;
  views: ScoreView[] | undefined;
  waitMode: boolean;
  zoomLevel: number;
}

export function useScoreToolbarProps({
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
}: UseScoreToolbarPropsOptions) {
  const { t, language } = useTranslation();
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
  } = scoreActions;

  const orientation = useMemo<'horizontal' | 'vertical'>(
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
      setToolState((prev) => ({
        ...prev,
        isInsertMode: isInsert,
        isRepitchMode: isInsert ? false : prev.isRepitchMode,
      }));
      if (onToggleInsertMode) {
        onToggleInsertMode(isInsert);
      }
    },
    isRepitchMode: toolState.isRepitchMode,
    onToggleRepitchMode: (isRepitch: boolean) => {
      setToolState((prev) => ({
        ...prev,
        isRepitchMode: isRepitch,
        isInsertMode: isRepitch ? false : prev.isInsertMode,
      }));
    },
    onFlipDirection: () => {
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
            if (n.isRest) return n;
            const current = n.stemDirection;
            let next: StemDirection;

            if (current === StemDirection.Up) next = StemDirection.Down;
            else if (current === StemDirection.Down) next = StemDirection.Up;
            else {
              const midi = n.notes[0]?.pitch?.midiNumber ?? 71;
              next = midi >= 71 ? StemDirection.Up : StemDirection.Down;
            }
            return n.withStemDirection(next);
          }),
        );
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
      const ts = score.getTimeSignatureAt(measureIndex);
      const unitQuarters = 4 / ts.beatType;
      const barQuarters = (ts.beats * 4) / ts.beatType;
      const defaultPickup = unitQuarters < barQuarters - 0.001 ? unitQuarters : barQuarters / 2;
      onUpdateScore(score.withPickupMeasure(measureIndex, val, val ? defaultPickup : undefined));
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
          message: pickPlural(
            language,
            bars,
            t.measureRepeatNeedsPreviousOne,
            t.measureRepeatNeedsPrevious,
          )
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
  return {
    orientation,
    toolbarProps,
    stableToolbarProps,
  };
}
