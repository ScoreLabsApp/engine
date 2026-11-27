// Main Component
export { ScoreCanvas } from './components/ScoreCanvas';
export { ScoreViewer } from './components/ScoreViewer';
export { StripScoreView } from './components/StripScoreView';
export type { StripScoreViewProps, StripScoreCue } from './components/StripScoreView';
export { ConductorStageView } from './components/Conductor/ConductorStageView';
export { OrchestraStage } from './components/Conductor/OrchestraStage';
export { BaseDialog } from './components/BaseDialog';
export type { BaseDialogProps } from './components/BaseDialog';
export { LoadingScreen } from './components/LoadingScreen';
export type { LoadingScreenProps } from './components/LoadingScreen';
export { MusicXMLImportDialog } from './components/MusicXMLImportDialog';
export type { MusicXMLImportDialogProps } from './components/MusicXMLImportDialog';
export type { ScoreViewerProps } from './components/ScoreViewer';
export { ScoreContextMenu, useScoreContextMenu } from './components/ContextMenu';
export type {
  ScoreContextMenuProps,
  ScoreContextMenuActions,
  ContextMenuState,
  ContextMenuTarget,
} from './components/ContextMenu';
export type { NoteSelection } from './hooks/types';
// Hum-to-Score & Unified Audio-to-Score, for hosts that record or upload audio outside the editor.
export { useHumTranscribe } from './hooks/useHumTranscribe';
export type { HumMicError, HumTrainingUploader } from './hooks/useHumTranscribe';
export { polishHumIdeaScore } from './utils/humTranscription';
export type { PolishedHumScoreResult } from './utils/humTranscription';
export {
  transcribeAudioFileToScore,
  decodeAudioBlobToMonoPcm,
  runPcmTranscriptionInWorker,
  isSupportedAudioFile,
  AUDIO_FILE_ACCEPT,
  SUPPORTED_AUDIO_EXTENSIONS,
} from '../audio/transcribe/transcribeAudioFileInBrowser';
export type { BrowserAudioTranscribeOptions } from '../audio/transcribe/transcribeAudioFileInBrowser';
export { AudioDurationLimitError, MAX_AUDIO_DURATION_SEC } from '../audio/transcribe/audioDsp';
export type {
  AudioInstrumentMode,
  DetectedInstrumentFamily,
  InstrumentProfileResult,
} from '../audio/transcribe/instrumentProfiler';
export {
  transcribeAudioPcmToScore,
  engraveDecodedNotesToScore,
  transcribeHumBufferIntoScore,
} from './utils/audioTranscribe/audioScoreBuilder';
export type {
  AudioTranscriptionResult,
  MeasureAudioSpan,
  TranscribeAudioOptions,
  TranscriptionProgressStage,
} from './utils/audioTranscribe/audioScoreBuilder';

// User guide — the same content the editor's side panel shows, for the website's full page.
export { UserGuideView } from './userGuide/UserGuideView';
export type { UserGuideViewProps } from './userGuide/UserGuideView';
export {
  USER_GUIDES,
  USER_GUIDE_LANGUAGES,
  userGuideFor,
  userGuidePath,
  userGuideToHtml,
} from './userGuide/content';
export type {
  UserGuide,
  UserGuideChapter,
  UserGuideLanguage,
  UserGuideSection,
} from './userGuide/content';

// Models
export { Score } from '../models/Score';
export type { ScoreJSON } from '../models/Score';
export { Part } from '../models/Part';
export type { PartJSON } from '../models/Part';
export { Staff } from '../models/Staff';
export type { StaffJSON } from '../models/Staff';
export { Measure } from '../models/Measure';
export type { MeasureJSON } from '../models/Measure';
export { Note } from '../models/Note';
export type { NoteJSON } from '../models/Note';
export { Pitch } from '../models/Pitch';
export type { Instrument, InstrumentFamily, InstrumentPreset } from '../models/Instrument';
export { PRESET_INSTRUMENTS, getInstrumentByProgram } from '../models/Instrument';

// Types & Enums
export * from '../models/types';

// Layout Engine
export { calculateScoreLayout, DEFAULT_LAYOUT_CONFIG } from '../layouts';
export type { LayoutConfig } from '../layouts/LayoutConfig';

// Rendering Engine
export { ScoreRenderer } from '../rendering/ScoreRenderer';
export { ensureMusicFont } from '../rendering/musicFont';

// Importers & Exporters
export { MusicXMLParser } from '../importers/MusicXMLParser';
export { MusicXMLExporter } from './exporters/MusicXMLExporter';

// Services (Optional but useful)
export { HarmonyService } from './services/HarmonyService';
export { AnalysisService } from './services/AnalysisService';
export { VocalSynthesisService } from './services/VocalSynthesisService';
export { runNotationDoctor } from './utils/notationDoctor';
export type { NotationDoctorResult } from './utils/notationDoctor';
export {
  applyQuickEntryCommand,
  parseQuickClef,
  parseQuickKeySignature,
  parseQuickTempo,
  parseQuickTimeSignature,
} from './utils/quickEntryParser';
export type { QuickEntryMode } from './utils/quickEntryParser';
export { PedalControllerService } from './services/PedalControllerService';
export type {
  PedalConfig,
  PedalAction,
  PedalPreset,
  MidiCCBinding,
} from './services/PedalControllerService';
export { usePedalController } from './hooks/usePedalController';
export { PedalSettingsDialog } from './components/PedalSettingsDialog';
export { usePageTurner, detectFollowerInstrumentProfile } from './hooks/usePageTurner';
export type {
  PageTurnStyle,
  LookaheadSensitivity,
  UsePageTurnerOptions,
  UsePageTurnerReturn,
} from './hooks/usePageTurner';
export { PageTurnerDialog } from './components/PageTurnerDialog';
export type { PageTurnerDialogProps } from './components/PageTurnerDialog';
export { PageTurnerHud } from './components/PageTurnerHud';
export type { PageTurnerHudProps } from './components/PageTurnerHud';

// Audio
export { AudioPlayer } from '../audio/AudioPlayer';
export * from '../audio/follower';
