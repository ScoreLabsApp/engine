import { CloudDone, CloudOff } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  CssBaseline,
  Snackbar,
  ThemeProvider,
  Typography,
  createTheme,
} from '@mui/material';
import { Analytics } from '@vercel/analytics/react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { AudioPlayer } from '../audio/AudioPlayer';
import { MusicXMLParser } from '../importers/MusicXMLParser';
import { DEFAULT_LAYOUT_CONFIG, LayoutConfig } from '../layouts/LayoutConfig';
import type { ScoreAnnotation } from '../layouts/LayoutConfig';
import { VIEW_LAYOUT_OVERRIDE_KEYS } from '../layouts/LayoutConfig';
import {
  SCORE_VIEW_ID,
  resolveViewLayoutConfig,
  viewHasOverrides,
  viewLayoutStructureKey,
} from '../layouts/ViewLayout';
import { Instrument, InstrumentPreset, PRESET_INSTRUMENTS } from '../models/Instrument';
import { Measure } from '../models/Measure';
import { Note } from '../models/Note';
import { NoteSet } from '../models/NoteSet';
import { Part } from '../models/Part';
import { Pitch } from '../models/Pitch';
import type { ScoreJSON } from '../models/Score';
import { Score } from '../models/Score';
import type { ScoreView, ViewLayoutOverride } from '../models/Score';
import type { StaffJSON } from '../models/Staff';
import { Staff } from '../models/Staff';
import type { MixerChannel, MixerMaster, StaffGroup } from '../models/types';
import {
  Clef,
  Duration,
  EMPTY_MIXER,
  ReverbLevel,
  ViewMode,
  defaultTuningForInstrument,
  mixerChannel,
  parseNoteNameStyle,
  percussionMapFor,
  withMixerChannel,
  withMixerMaster,
  withSoloedChannel,
} from '../models/types';
// Import sample score (fallback)
import satbScoreData from '../score_examples/satb_chorale.json';
import type { NotationMode } from './components/InstrumentsDialog';
import { LoadingScreen } from './components/LoadingScreen';
import { PhoneQuickEdits } from './components/PhoneQuickEdits';
import { PremiumUpgradeDialog } from './components/PremiumUpgradeDialog';
import { ScoreCanvas } from './components/ScoreCanvas';
import { SmallScreenNotice } from './components/SmallScreenNotice';
import { TransposeDialog } from './components/TransposeDialog';
import { TurnInConfirmDialog } from './components/TurnInConfirmDialog';
import { Language, LanguageProvider } from './contexts/LanguageContext';
import { ShortcutsProvider } from './contexts/ShortcutsContext';
import { WorkspaceProvider } from './contexts/WorkspaceContext';
import { MusicXMLExporter } from './exporters/MusicXMLExporter';
import { useHistory } from './hooks/useHistory';
import {
  getViewerTranslations,
  isViewerLanguage,
  isViewerLanguageLoaded,
  loadViewerLanguage,
} from './i18n/languageLoader';
import type { ReviewCallbacks } from './review/reviewModel';
import { changedMeasureIndices } from './review/scoreDiff';
import { HarmonyService } from './services/HarmonyService';
import { MusicXMLService } from './services/MusicXMLService';
import type { PdfExportOptions } from './services/PdfService';
import { flushNoteEntryBatch, trackEditorAction, trackViewerEvent } from './services/analytics';
import { configureDownloadTracking } from './services/downloadTracking';
import { assignmentModes } from './utils/assignmentModes';
import {
  cleanupLegacyAutosaves,
  clearScoreDraft,
  getScoreDraft,
  saveScoreDraft,
  saveScoreDraftSyncFallback,
} from './utils/draftStorage';
import type { EmbedAuth } from './utils/embedAuth';
import { apiAuthInit, apiSessionOf } from './utils/embedAuth';
import {
  AUTH_HANDSHAKE_TIMEOUT_MS,
  VIEWER_AUTH_REQUEST,
  getEmbedderOrigin,
  isEmbedded,
  isScoreLabsOrigin,
  isTrustedAuthMessage,
  readLegacyUrlAuth,
} from './utils/embedAuth';
import { sameScoreContent } from './utils/historyCursor';
import {
  cacheScoreSnapshot,
  clearPendingOfflineSave,
  enqueueOfflineSave,
  listPendingOfflineSaves,
  loadCachedScoreSnapshot,
} from './utils/offlineCache';
import { keepIfShallowEqual } from './utils/sameState';
import { resolveSourcePdfUrl } from './utils/sourcePdfUrl';
import { isUserPremium } from './utils/tier';
import { viewDisplayName } from './utils/viewNames';

const AboutDialog = lazy(() =>
  import('./components/AboutDialog').then((m) => ({ default: m.AboutDialog })),
);
const ChordSheetDialog = lazy(() =>
  import('./components/ChordSheetDialog').then((m) => ({ default: m.ChordSheetDialog })),
);
const InstrumentsDialog = lazy(() =>
  import('./components/InstrumentsDialog').then((m) => ({ default: m.InstrumentsDialog })),
);
const KidsComposerCanvas = lazy(() =>
  import('./components/KidsComposerCanvas').then((m) => ({ default: m.KidsComposerCanvas })),
);
const MixerDialog = lazy(() =>
  import('./components/MixerDialog').then((m) => ({ default: m.MixerDialog })),
);
const PdfExportDialog = lazy(() =>
  import('./components/PdfExportDialog').then((m) => ({ default: m.PdfExportDialog })),
);
const PianoRollCanvas = lazy(() =>
  import('./components/PianoRollCanvas').then((m) => ({ default: m.PianoRollCanvas })),
);
const ScoreLayoutDialog = lazy(() =>
  import('./components/ScoreLayoutDialog').then((m) => ({ default: m.ScoreLayoutDialog })),
);
const ScoreViewsDialog = lazy(() =>
  import('./components/ScoreViewsDialog').then((m) => ({ default: m.ScoreViewsDialog })),
);
const TuningDialog = lazy(() =>
  import('./components/TuningDialog').then((m) => ({ default: m.TuningDialog })),
);

export interface AssignmentMetadata {
  submission_uuid: string;
  submission_status: string;
  assignment_uuid: string;
  assignment_title: string;
  instructions?: string | null;
  settings?: string | null;
  /** The score the student started from, so a reviewer can see what they changed. */
  master_score_uuid?: string | null;
  /** Whether the student's copy has ever been saved with changes. */
  has_edits?: number | boolean | null;
  /** The teacher's note: the reason it came back, while it is in progress again. */
  feedback?: string | null;
}

const isLocalOrCapacitorOrigin =
  typeof window !== 'undefined' &&
  (window.location.protocol === 'capacitor:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1');

const API_URL =
  (import.meta as unknown as { env: { VITE_API_URL?: string } }).env?.VITE_API_URL ||
  'https://scorelabs-lambda.vercel.app/api';
const lightTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#237a3b', // Forest Green (WCAG AA ≥ 5.2:1 on light & with white text)
      light: '#47C76B', // Lighter green
      dark: '#1d6530', // Darker green
      contrastText: '#ffffff',
    },
    secondary: {
      main: '#47C76B', // Light Green
      light: '#76e08f', // Use lighter shade
    },
    background: {
      default: '#ffffff', // Pure white
      paper: '#ffffff', // Pure white
    },
    text: {
      primary: '#1e293b', // Slate 800 - dark for contrast
      secondary: '#475569', // Slate 600 - WCAG AA ≥ 7:1 on light surfaces
    },
    divider: '#e2e8f0', // Slate 200 - very light dividers
  },
  typography: {
    fontFamily: "'Roboto', 'Helvetica', 'Arial', sans-serif",
    fontWeightLight: 300,
    fontWeightRegular: 300,
    fontWeightMedium: 500,
    fontWeightBold: 700,
    h1: { fontWeight: 700, color: '#0f172a' },
    h2: { fontWeight: 600, color: '#1e293b' },
    h3: { fontWeight: 600, color: '#334155' },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          boxShadow: 'none',
          '&:hover': {
            boxShadow: '0 1px 3px 0 rgb(0 0 0 / 0.1)',
          },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          boxShadow: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: '#ffffff',
          color: '#1e293b',
          boxShadow: '0 1px 3px 0 rgb(0 0 0 / 0.1)',
        },
      },
    },
  },
});

const darkTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: {
      main: '#4ade80', // High-contrast green on dark surfaces (≥ 9.6:1)
      light: '#86efac',
      dark: '#237a3b',
      contrastText: '#0f172a',
    },
    secondary: {
      main: '#47C76B',
    },
    background: {
      default: '#0f172a', // Slate 900
      paper: '#1e293b', // Slate 800
    },
    text: {
      primary: '#f8fafc',
      secondary: '#94a3b8',
    },
    divider: 'rgba(255, 255, 255, 0.12)',
  },
  typography: lightTheme.typography,
  components: {
    ...lightTheme.components,
    MuiButton: {
      ...lightTheme.components?.MuiButton,
      styleOverrides: {
        ...lightTheme.components?.MuiButton?.styleOverrides,
        containedPrimary: {
          backgroundColor: '#237a3b',
          color: '#ffffff',
          '&:hover': {
            backgroundColor: '#1d6530',
          },
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: '#1e293b',
          color: '#f8fafc',
          boxShadow: '0 1px 3px 0 rgb(0 0 0 / 0.5)',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.4)',
        },
      },
    },
  },
});

export default function App() {
  const [urlApiUrl] = useState(() => new URLSearchParams(window.location.search).get('apiUrl'));

  const {
    state: score,
    set: setScore,
    undo,
    redo,
    canUndo,
    canRedo,
    reset: rawResetScore,
    historyStep,
  } = useHistory<Score>(() => Score.empty(), sameScoreContent);

  const [scoreLoadEpoch, setScoreLoadEpoch] = useState(0);
  const resetScore = useCallback(
    (next: Score) => {
      rawResetScore(next);
      setScoreLoadEpoch((e) => e + 1);
      // Sync layoutConfig in the same render batch as the loaded score so `effectiveLayoutConfig`
      // does not run `fitTallSystem` once at DEFAULT_LAYOUT_CONFIG (7px) before the effect syncs
      // `next.layoutConfig` (e.g. 3px on a 44-staff orchestral score) and lays out twice.
      if (next.layoutConfig && Object.keys(next.layoutConfig).length > 0) {
        const params = new URLSearchParams(window.location.search);
        const pageless = params.get('pageless') === 'true';

        setLayoutConfigState((prev) =>
          keepIfShallowEqual(prev, {
            ...prev,
            ...next.layoutConfig,
            ...(pageless ? { pageless: true } : {}),
          }),
        );
      }
    },
    [rawResetScore],
  );

  const [zoomLevel, setZoomLevel] = useState(() => {
    if (typeof window === 'undefined') return 1;
    const params = new URLSearchParams(window.location.search);
    if (params.get('fitWidth') !== 'true') return 1;
    const vw = window.innerWidth;
    if (vw <= 0) return 1;
    const defaultPageWidth = DEFAULT_LAYOUT_CONFIG.pageWidth || 816;
    const margin = vw < 600 ? 24 : 100;
    const estimated = (vw - margin) / defaultPageWidth;
    return Math.max(0.35, Math.min(1.5, estimated));
  });
  const [transposeOpen, setTransposeOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'info' | 'warning';
  }>({
    open: false,
    message: '',
    severity: 'info',
  });

  const [scoreLayoutOpen, setScoreLayoutOpen] = useState(false);
  const [viewsDialogOpen, setViewsDialogOpen] = useState(false);
  /** Whether the layout dialog is editing the score's layout or the active view's. */
  const [layoutEditScope, setLayoutEditScope] = useState<'score' | 'view'>('view');
  const [scoreLayoutInitialTab, setScoreLayoutInitialTab] = useState<number>(0);
  const [instrumentsOpen, setInstrumentsOpen] = useState(false);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [chordSheetOpen, setChordSheetOpen] = useState(false);
  const [tuningTarget, setTuningTarget] = useState<{
    partIndex: number;
    staffIndex: number;
  } | null>(null);

  // The menu lives in a sibling component, so it asks for the dialog by event — the same
  // way the key- and time-signature dialogs are opened.
  useEffect(() => {
    const handler = () => setChordSheetOpen(true);
    window.addEventListener('request-open-chord-sheet', handler);
    return () => window.removeEventListener('request-open-chord-sheet', handler);
  }, []);

  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeFeature, setUpgradeFeature] = useState('Premium Feature');

  const triggerUpgrade = useCallback((options?: { feature: string; tier?: 'premium' }) => {
    const feature = options?.feature || 'Premium Feature';
    setUpgradeFeature(feature);

    if (window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'UPGRADE_PROMPT',
          feature: feature,
          tier: options?.tier || 'premium',
        },
        '*',
      );
    } else {
      setUpgradeOpen(true);
    }
  }, []);
  // Which parts are on the page. Level and mute are *not* here: those belong to the
  // score's mixer, which is saved with the file, and are merged back in below so that
  // everything downstream still sees one settings array.
  const [instrumentSettings, setInstrumentSettings] = useState<
    { partIndex: number; visible: boolean }[]
  >([]);
  // Which saved view is on screen. Held here rather than on the Score so that flipping
  // between the full score and a single part does not fill the undo stack — the view
  // *definitions* live on the Score and are undoable, looking at one is not.
  const [activeViewId, setActiveViewId] = useState<string>(SCORE_VIEW_ID);
  const [layoutConfig, setLayoutConfigState] = useState<LayoutConfig>(() => {
    const params = new URLSearchParams(window.location.search);
    const noteSize = params.get('noteSize');
    const pageless = params.get('pageless') === 'true';

    const config = { ...DEFAULT_LAYOUT_CONFIG };

    if (noteSize) {
      const size = parseFloat(noteSize);

      if (!isNaN(size)) {
        config.staffLineSpacing = size;
      }
    }
    if (pageless) {
      config.pageless = true;
    }

    return config;
  });

  const visiblePartIndices = useMemo(
    () => instrumentSettings.filter((s) => s.visible).map((s) => s.partIndex),
    [instrumentSettings],
  );

  /** What the rest of the app consumes: page visibility plus this part's mixer strip. */
  const mixedInstrumentSettings = useMemo(
    () =>
      instrumentSettings.map((s) => {
        const partId = score.parts[s.partIndex]?.id ?? '';
        const channel = mixerChannel(score.mixer, partId);
        // This part's own mute, not whether it can currently be heard: a part that
        // someone else's solo has silenced has not been muted, and its speaker button
        // must not claim otherwise. The player resolves solo itself, in `applyMixer`.
        return { ...s, volume: channel.volume, muted: channel.muted };
      }),
    [instrumentSettings, score],
  );

  const mutedPartIndices = useMemo(
    () => mixedInstrumentSettings.filter((s) => s.muted).map((s) => s.partIndex),
    [mixedInstrumentSettings],
  );

  /**
   * What we actually draw with: the score's own layout, plus the active view's overrides,
   * with `auto` note sizes fitted to the parts that view puts on the page.
   *
   * Keyed on structural/layout inputs rather than the whole `Score` reference so ordinary
   * note/measure edits do not re-run full-score rastral fitting (`fitTallSystem` / `fitNoteSize`)
   * on every keystroke.
   *
   * Every consumer reads this rather than `layoutConfig` — including hit-testing, which
   * would otherwise land clicks on the wrong note whenever a view changed the size.
   */
  const scoreForLayoutRef = useRef(score);
  scoreForLayoutRef.current = score;
  const layoutStructureKey = viewLayoutStructureKey(score, activeViewId);
  const effectiveLayoutConfig = useMemo(
    () => resolveViewLayoutConfig(scoreForLayoutRef.current, layoutConfig, activeViewId),
    [
      layoutStructureKey,
      scoreLoadEpoch,
      layoutConfig,
      activeViewId,
      score.layoutConfig,
      score.scoreViews,
      score.staffGroups,
    ],
  );

  /**
   * The layout dialog's unsaved edits, shown on the canvas while it is open.
   *
   * Sitting in front of the resolved config rather than in the score means the preview
   * costs nothing to throw away, and moving a slider does not push twenty undo entries.
   */
  const [previewLayoutConfig, setPreviewLayoutConfig] = useState<LayoutConfig | null>(null);
  const renderLayoutConfig = previewLayoutConfig ?? effectiveLayoutConfig;

  // A view can vanish under us: its part is deleted, or a group is removed elsewhere.
  useEffect(() => {
    if (activeViewId !== SCORE_VIEW_ID && !score.getView(activeViewId)) {
      setActiveViewId(SCORE_VIEW_ID);
    }
  }, [score, activeViewId]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMetronome, setIsMetronome] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(100);
  const [reverbLevel, setReverbLevel] = useState<ReverbLevel>(ReverbLevel.Medium);
  const [playbackEngine, setPlaybackEngine] = useState<'synth' | 'samples'>('samples');
  const [expressive, setExpressive] = useState(true);
  const [scoreId, setScoreId] = useState<string | null>(null);
  const [isPlaybackFinished, setIsPlaybackFinished] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const playTimeoutRef = useRef<number | null>(null);
  const [initialEditMode] = useState(
    () => new URLSearchParams(window.location.search).get('edit') === 'true',
  );
  const [editableOnLargerScreen] = useState(
    () => new URLSearchParams(window.location.search).get('editOnLargerScreen') === 'true',
  );
  // The host lets this phone rename, retime and transpose a score it may not otherwise edit.
  const [quickEditsAllowed] = useState(
    () => new URLSearchParams(window.location.search).get('quickEdits') === 'true',
  );
  const [sourcePdfUrl, setSourcePdfUrl] = useState<string | null>(() => resolveSourcePdfUrl());
  const [showSourcePdf, setShowSourcePdf] = useState(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get('showPdf') === 'false' || params.get('hidePdf') === 'true') {
      return false;
    }
    return !!resolveSourcePdfUrl();
  });
  const [isImportedPDF, setIsImportedPDF] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('isImportedPDF') === 'true' ||
      params.get('import') === 'pdf' ||
      !!resolveSourcePdfUrl()
    );
  });
  const [sourceAudioUrl, setSourceAudioUrl] = useState<string | null>(null);

  // Guest / anonymous PDF imports cannot pass a cross-origin blob: URL on the iframe
  // query string, so the host page sends the raw PDF bytes over postMessage (`SET_SOURCE_PDF`)
  // or original uploaded audio bytes (`SET_SOURCE_AUDIO`) for bar-by-bar review playback.
  useEffect(() => {
    let createdObjectUrl: string | null = null;
    let createdAudioUrl: string | null = null;

    const handleSourceMediaMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'SET_SOURCE_PDF' && event.data?.type !== 'SET_SOURCE_AUDIO') return;
      if (event.origin !== window.location.origin && !isScoreLabsOrigin(event.origin)) {
        return;
      }

      const raw = event.data.bytes as unknown;
      if (!(raw instanceof ArrayBuffer || ArrayBuffer.isView(raw))) return;

      const bytes =
        raw instanceof ArrayBuffer
          ? new Uint8Array(raw)
          : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      if (bytes.byteLength === 0) return;

      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);

      if (event.data?.type === 'SET_SOURCE_AUDIO') {
        if (createdAudioUrl) URL.revokeObjectURL(createdAudioUrl);
        const mimeType =
          typeof event.data.mimeType === 'string' && event.data.mimeType
            ? event.data.mimeType
            : 'audio/mpeg';
        const blob = new Blob([copy.buffer], { type: mimeType });
        createdAudioUrl = URL.createObjectURL(blob);
        setSourceAudioUrl(createdAudioUrl);
        return;
      }

      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }

      const blob = new Blob([copy.buffer], { type: 'application/pdf' });
      createdObjectUrl = URL.createObjectURL(blob);

      setSourcePdfUrl(createdObjectUrl);
      setIsImportedPDF(true);
      const params = new URLSearchParams(window.location.search);

      if (params.get('showPdf') !== 'false' && params.get('hidePdf') !== 'true') {
        setShowSourcePdf(true);
      }
    };

    window.addEventListener('message', handleSourceMediaMessage);
    return () => {
      window.removeEventListener('message', handleSourceMediaMessage);
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
      if (createdAudioUrl) {
        URL.revokeObjectURL(createdAudioUrl);
      }
    };
  }, []);

  // Credentials arrive from the embedder over postMessage (see utils/embedAuth). They used to
  // be read straight off our own query string, which forced the host page to put a JWT in the
  // iframe src. The URL form is still honoured as a deprecated fallback for third-party
  // embedders, so this starts populated when those params are present.
  const [embedAuth, setEmbedAuth] = useState<EmbedAuth | null>(() => readLegacyUrlAuth());
  /** Resolved once credentials arrive, or once we conclude none are coming. */
  const [authSettled, setAuthSettled] = useState(
    () => !isEmbedded() || readLegacyUrlAuth() !== null,
  );

  const saveToken = embedAuth?.tierToken ?? null;
  /** The API session: that token, or the API's own cookie on ScoreLabs' sites. */
  const session = apiSessionOf(embedAuth);
  /**
   * Which API to call, most specific first: the embedder's own, then the query string, then
   * our build-time default. A JWT only verifies against the deployment that minted it, so
   * following the embedder is what keeps an embedded viewer talking to the right lambda.
   */
  const activeApiUrl = embedAuth?.apiUrl || urlApiUrl || API_URL;
  useEffect(() => {
    configureDownloadTracking({ apiUrl: activeApiUrl, session });
  }, [activeApiUrl, session]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [justSyncedOffline, setJustSyncedOffline] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const [assignment, setAssignment] = useState<AssignmentMetadata | null>(null);

  // Derived rather than frozen at init: credentials can land after first paint, and a premium
  // user must not be left on the free-tier PDF watermark and palette because of that race.
  const userTier = useMemo<'free' | 'premium'>(() => {
    if (!embedAuth?.tierToken) return 'free';

    return isUserPremium({
      accessToken: embedAuth.tierToken,
      uuid: embedAuth.userId ?? undefined,
    })
      ? 'premium'
      : 'free';
  }, [embedAuth]);
  const isScoreLabs = useMemo(() => {
    const host = window.location.hostname;
    return (
      host === 'scorelabs.app' ||
      host.endsWith('.scorelabs.app') ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.vercel.app')
    );
  }, []);

  const isAdmin = useMemo(() => embedAuth?.isAdmin === true, [embedAuth]);

  // Hum-to-Score training-data capture: on for admins, or with ?debugHumCapture=true.
  const humCaptureEnabled = useMemo(
    () => isAdmin || new URLSearchParams(window.location.search).get('debugHumCapture') === 'true',
    [isAdmin],
  );
  const humTrainingUploader = useMemo(() => {
    if (!humCaptureEnabled || !session) return undefined;

    const base = `${activeApiUrl}/hum-training`;

    const post = async (url: string, contentType: string, body: BodyInit) => {
      const res = await fetch(url, {
        method: 'POST',
        ...apiAuthInit(session, { 'Content-Type': contentType }),
        body,
      });

      if (!res.ok) throw new Error(`${res.status} ${await res.text().catch(() => '')}`.trim());
      return res.json().catch(() => ({}));
    };

    return {
      submitSession: async (meta: Record<string, unknown>) => {
        const json = await post(
          `${base}/sessions`,
          'application/json',
          JSON.stringify({ ...meta, scoreUuid: scoreId ?? null }),
        );
        return String((json as { sessionId?: string }).sessionId ?? '');
      },
      submitAudio: async (sessionId: string, blob: Blob) => {
        await post(`${base}/sessions/${sessionId}/audio`, blob.type || 'audio/webm', blob);
      },
      submitLabel: async (sessionId: string, label: Record<string, unknown>) => {
        await post(
          `${base}/sessions/${sessionId}/label`,
          'application/json',
          JSON.stringify(label),
        );
      },
    };
  }, [humCaptureEnabled, session, activeApiUrl, scoreId]);

  // Embedders that don't listen for SCORE_SAVE (library pages, /embed) pass `hideSave=true`
  // so the palette doesn't offer a save that goes nowhere.
  const hideSave = useMemo(
    () => new URLSearchParams(window.location.search).get('hideSave') === 'true',
    [],
  );

  const showPlayButton = useMemo(
    () => new URLSearchParams(window.location.search).get('showPlayButton') !== 'false',
    [],
  );

  const [isEditMode, setIsEditMode] = useState(
    () =>
      new URLSearchParams(window.location.search).get('edit') === 'true' ||
      new URLSearchParams(window.location.search).get('mode') === 'engrave',
  );
  const [isInsertMode, setIsInsertMode] = useState(false);
  const [isEngraveMode, setIsEngraveMode] = useState(
    () => new URLSearchParams(window.location.search).get('mode') === 'engrave',
  );
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlMode = params.get('mode') || params.get('viewMode') || params.get('stage');

      if (
        urlMode === 'maestro' ||
        urlMode === 'conductor' ||
        params.get('conductorStage') === 'true'
      ) {
        return ViewMode.Maestro;
      }
      if (urlMode === 'strip') {
        return ViewMode.Strip;
      }
      if (urlMode === 'performance') {
        return ViewMode.Performance;
      }
      if (urlMode === 'paginated') {
        return ViewMode.Paginated;
      }
      if (urlMode === 'scroll') {
        return ViewMode.Scroll;
      }
    }
    return ViewMode.Flow;
  });
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(
    () => (new URLSearchParams(window.location.search).get('theme') as 'light' | 'dark') || 'light',
  );
  const [language] = useState<Language>(() => {
    const urlLang = new URLSearchParams(window.location.search).get('language');

    if (isViewerLanguage(urlLang)) {
      return urlLang;
    }

    // Fallback to browser language detection
    const browserLang = navigator.language.split('-')[0];
    return isViewerLanguage(browserLang) ? browserLang : 'en';
  });
  // `C D E` or `Do Re Mi`, from the reader's profile. `noteNameMode` is what the website sent
  // before this was split from the per-score "show names in noteheads" switch.
  const [noteNameStyle] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return parseNoteNameStyle(params.get('noteNameStyle') ?? params.get('noteNameMode'));
  });

  const [t, setT] = useState(() => getViewerTranslations(language));

  useEffect(() => {
    if (isViewerLanguageLoaded(language)) {
      setT(getViewerTranslations(language));
      return;
    }

    let cancelled = false;
    void loadViewerLanguage(language).then((loaded) => {
      if (!cancelled) setT(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  const [isDirty, setIsDirty] = useState(false);
  const [changeCount, setChangeCount] = useState(0);
  const [lsSaveCount, setLsSaveCount] = useState(0);

  const setLayoutConfig = useCallback(
    (newConfig: LayoutConfig) => {
      setLayoutConfigState(newConfig);
      setScore((prev) => prev.withLayoutConfig(newConfig));
      setIsDirty(true);
    },
    [setScore],
  );

  useEffect(() => {
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'SCORE_DIRTY', isDirty }, '*');
    }
  }, [isDirty]);

  useEffect(() => {
    if (assignment && window.parent !== window) {
      window.parent.postMessage({ type: 'ASSIGNMENT_STATUS', assignment }, '*');
    }
  }, [assignment]);

  useEffect(() => {
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'SCORE_PLAYING_STATE', isPlaying, isPaused }, '*');
    }
  }, [isPlaying, isPaused]);

  useEffect(() => {
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: 'SCORE_MODE', isEditMode, isInsertMode, isEngraveMode },
        '*',
      );
    }
  }, [isEditMode, isInsertMode, isEngraveMode]);

  useEffect(() => {
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'SCORE_VIEW_MODE_SYNC', viewMode }, '*');
    }
  }, [viewMode]);

  const [initialLearningMode] = useState(
    () => new URLSearchParams(window.location.search).get('waterfall') === 'true',
  );
  const [collapsePalette] = useState(
    () => new URLSearchParams(window.location.search).get('collapsePalette') === 'true',
  );
  const [fitWidth] = useState(
    () => new URLSearchParams(window.location.search).get('fitWidth') === 'true',
  );

  const [isAnnotationMode] = useState(
    () => new URLSearchParams(window.location.search).get('mode') === 'annotation',
  );
  const [submissionUuid] = useState(() => {
    return new URLSearchParams(window.location.search).get('submissionUuid');
  });

  // The teacher's choices for this assignment (focus mode, practice-only…), parsed once.
  const assignmentSettings = useMemo<Record<string, unknown> | undefined>(() => {
    if (!assignment?.settings) return undefined;
    try {
      const parsed = JSON.parse(assignment.settings) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined;
    } catch {
      return undefined;
    }
  }, [assignment?.settings]);
  const { isMarkupTask, isPracticeOnly } = assignmentModes(
    assignmentSettings,
    assignment?.submission_status,
    isAnnotationMode,
  );
  useEffect(() => {
    if (isPracticeOnly && isEditMode) {
      setIsEditMode(false);
      setIsInsertMode(false);
      setIsEngraveMode(false);
    }
  }, [isPracticeOnly, isEditMode]);

  // The original the student started from, loaded once when a teacher reviews their copy.
  const [originalScoreJson, setOriginalScoreJson] = useState<ScoreJSON | null>(null);
  const masterScoreUuid = isAnnotationMode ? assignment?.master_score_uuid : null;
  useEffect(() => {
    if (!masterScoreUuid || !session) {
      setOriginalScoreJson(null);
      return;
    }

    let cancelled = false;
    fetch(`${activeApiUrl}/scores/${masterScoreUuid}`, {
      ...apiAuthInit(session),
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(async (data: { score?: ScoreJSON | null; mxl?: string | null }) => {
        let parsed: ScoreJSON;

        if (data.score) {
          parsed = data.score;
        } else if (data.mxl) {
          // An imported original is stored as its MusicXML file; read it the way it is
          // read when opened, so its bars line up with the student's copy.
          const file = await fetch(data.mxl);
          if (!file.ok) throw new Error(`HTTP ${file.status}`);
          parsed = await new MusicXMLParser().parseBinary(await file.arrayBuffer());
        } else {
          return;
        }

        // Through the model and back, so both sides are serialised the same way.
        const original = (Score.fromJSON(parsed).withAutoBeam() as Score).toJSON();

        if (!cancelled) setOriginalScoreJson(original);
      })
      .catch((err) => console.warn('Could not load the original score to compare:', err));
    return () => {
      cancelled = true;
    };
  }, [masterScoreUuid, session, activeApiUrl]);
  const changedMeasures = useMemo(
    () => (originalScoreJson ? changedMeasureIndices(originalScoreJson, score.toJSON()) : null),
    [originalScoreJson, score],
  );
  const [annotations, setAnnotations] = useState<ScoreAnnotation[]>([]);
  const syncAnnotations = useCallback(
    (updater: ScoreAnnotation[] | ((prev: ScoreAnnotation[]) => ScoreAnnotation[])) => {
      setAnnotations((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;

        if (window.parent !== window) {
          window.parent.postMessage({ type: 'SCORE_ANNOTATIONS_SYNC', annotations: next }, '*');
        }
        return next;
      });
    },
    [],
  );

  // Audio Player instance
  const audioPlayer = useMemo(() => new AudioPlayer(), []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).audioPlayer = audioPlayer;
    }
  }, [audioPlayer]);

  useEffect(() => {
    audioPlayer.setReverbLevel(reverbLevel);
  }, [audioPlayer, reverbLevel]);

  useEffect(() => {
    audioPlayer.setPlaybackEngine(playbackEngine);
  }, [audioPlayer, playbackEngine]);

  useEffect(() => {
    audioPlayer.setHumanization(expressive ? 1 : 0);
  }, [audioPlayer, expressive]);

  // Handle initial import triggers from URL
  const pdfAutoTriggerRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get('import') === 'pdf') {
      // Give it a tiny bit of time to settle
      setTimeout(() => {
        pdfAutoTriggerRef.current?.click();
        // Clean up URL so it doesn't re-trigger on refresh if we want (optional)
      }, 500);
    }
  }, []);

  // Ask the embedder for credentials, and don't load a score until we have an answer.
  //
  // This has to run before the score fetch: a private score needs the bearer token on the
  // very first request. `SCORE_VIEWER_READY` can't be reused for this — it fires after
  // loading finishes, which is far too late.
  useEffect(() => {
    if (authSettled) return undefined;

    let done = false;

    const settle = (auth: EmbedAuth | null) => {
      if (done) return;
      done = true;
      if (auth) setEmbedAuth(auth);
      setAuthSettled(true);
    };

    const onMessage = (event: MessageEvent) => {
      if (!isTrustedAuthMessage(event)) return;
      const {
        tierToken,
        jwtToken: jwt,
        cookieSession,
        userId,
        isAdmin: admin,
        apiUrl,
      } = event.data;
      settle({
        tierToken: typeof tierToken === 'string' ? tierToken : null,
        jwtToken: typeof jwt === 'string' ? jwt : null,
        cookieSession: cookieSession === true,
        userId: typeof userId === 'string' ? userId : null,
        isAdmin: admin === true,
        apiUrl: typeof apiUrl === 'string' && apiUrl ? apiUrl : null,
      });
    };

    window.addEventListener('message', onMessage);

    // The request carries no secret, so addressing it broadly is safe; the reply is what gets
    // pinned. Repeated because the parent may not have attached its listener yet.
    const ping = () =>
      window.parent.postMessage({ type: VIEWER_AUTH_REQUEST }, getEmbedderOrigin());
    ping();
    const retry = window.setInterval(ping, 250);

    // Fail open: an embedder that never answers still gets public scores rendered.
    const timeout = window.setTimeout(() => settle(null), AUTH_HANDSHAKE_TIMEOUT_MS);

    return () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(retry);
      window.clearTimeout(timeout);
    };
  }, [authSettled]);

  // Load default score or from URL
  useEffect(() => {
    if (!authSettled) return;

    const params = new URLSearchParams(window.location.search);
    const musicXmlUrl = params.get('musicXml');
    const defaultNewScoreUrl = `${(import.meta.env?.BASE_URL || '/').replace(/\/$/, '')}/new_score.json`;
    const scoreUrlRaw = params.get('score') || musicXmlUrl || defaultNewScoreUrl;
    const scoreUrl = scoreUrlRaw.trim();

    // We use activeApiUrl from component state

    // Extract scoreId (UUID) from the URL
    // Examples: api.scorelabs.app/scores/UUID or /scores/UUID.json
    let resolvedScoreId = scoreUrlRaw;

    if (scoreUrlRaw.includes('/scores/')) {
      const parts = scoreUrlRaw.split('/');
      const lastPart = parts[parts.length - 1].split('?')[0].split('.')[0];

      if (lastPart && lastPart.length > 20) {
        // Simple UUID heuristic
        resolvedScoreId = lastPart;
      }
    }
    setScoreId(resolvedScoreId);
    const isGuestOrTempScore =
      scoreUrlRaw.includes('/scores/temp/') ||
      scoreUrlRaw.endsWith('/new_score.json') ||
      !isScoreLabs;

    const loadScore = async (url: string, isForcedMusicXml: boolean = false) => {
      let finalUrl = url;

      // If it's a simple ID (no dots or slashes), resolve it via the API
      if (!url.includes('/') && !url.includes('.') && url !== 'new_score') {
        finalUrl = `${activeApiUrl}/scores/${url}${submissionUuid ? `?submissionUuid=${encodeURIComponent(submissionUuid)}` : ''}`;
      } else if (submissionUuid && url.includes('/scores/') && !url.includes('submissionUuid=')) {
        finalUrl = `${url}${url.includes('?') ? '&' : '?'}submissionUuid=${encodeURIComponent(submissionUuid)}`;
      }

      setIsLoading(true);
      try {
        // Only send credentials to internal API domains to avoid CORS preflight failures on external domains
        const isInternalApi =
          finalUrl.startsWith(activeApiUrl) ||
          finalUrl.startsWith(API_URL) ||
          finalUrl.startsWith('/') ||
          finalUrl.includes('localhost:3001') ||
          (finalUrl.includes('scorelabs-lambda.vercel.app') && finalUrl.includes('/api/')) ||
          (finalUrl.includes('lambda.scorelabs.app') && finalUrl.includes('/api/'));

        const res = await fetch(finalUrl, isInternalApi ? apiAuthInit(session) : {});
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);

        const contentType = res.headers.get('content-type');

        if (contentType?.includes('text/html')) {
          throw new Error(
            `Received HTML instead of score data. This usually means the file was not found and the server returned index.html. URL: ${finalUrl}`,
          );
        }

        let newScore: Score;

        if (
          !isForcedMusicXml &&
          (contentType?.includes('application/json') || finalUrl.split('?')[0].endsWith('.json'))
        ) {
          interface ScoreResponse {
            score?: ScoreJSON | string | null;
            mxl?: string | null;
            mxl_url?: string | null;
            pdf?: string | null;
            has_source_pdf?: boolean;
            assignment?: AssignmentMetadata;
          }
          const data = (await res.json()) as ScoreResponse;

          if (data && data.assignment) {
            setAssignment(data.assignment);
          }

          const rawScore =
            typeof data.score === 'string' ? (JSON.parse(data.score) as ScoreJSON) : data.score;
          const scoreData = rawScore ?? (data as unknown as ScoreJSON);

          if (!scoreData || !Array.isArray(scoreData.parts)) {
            const fallbackMxl = data.mxl || data.mxl_url;

            if (fallbackMxl && fallbackMxl !== url) {
              if (data && data.pdf) {
                setSourcePdfUrl(data.pdf);
              }
              await loadScore(fallbackMxl, true);
              return;
            }
            throw new Error(`Invalid score response: missing parts array (URL: ${finalUrl})`);
          }

          newScore = Score.fromJSON(scoreData);

          if (data && data.pdf) {
            setSourcePdfUrl(data.pdf);
            const params = new URLSearchParams(window.location.search);
            const queryShowPdf =
              params.get('showPdf') === 'false' || params.get('hidePdf') === 'true' ? false : true;
            const shouldShow =
              newScore.showOriginalPdf !== undefined ? newScore.showOriginalPdf : queryShowPdf;
            setShowSourcePdf(shouldShow);
          }
        } else {
          const buffer = await res.arrayBuffer();
          const cleanUrlPath = scoreUrl.split('?')[0];
          const isGuitarPro = /\.(gp|gp3|gp4|gp5|gpx)$/i.test(cleanUrlPath);
          const data = isGuitarPro
            ? await new (
                await import('../importers/GuitarProParser')
              ).GuitarProParser().parseBinary(buffer)
            : await new MusicXMLParser().parseBinary(buffer);
          let parsedScore = (Score.fromJSON(data) as Score).withAutoBeam() as Score;
          parsedScore = Score.autoFitNoteSize(parsedScore) as Score;

          newScore = Score.checkAutoCoverPage(parsedScore) as Score;

          if (submissionUuid && session) {
            try {
              const subRes = await fetch(
                `${activeApiUrl}/schools/submissions/${encodeURIComponent(submissionUuid)}`,
                apiAuthInit(session),
              );

              if (subRes.ok) {
                const subData = (await subRes.json()) as {
                  uuid?: string;
                  status?: 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED';
                  assignment_uuid?: string;
                  assignment_title?: string;
                  instructions?: string;
                  master_score_uuid?: string | null;
                  has_edits?: number | null;
                  feedback?: string | null;
                  assignment_settings?: string | null;
                };

                if (subData?.uuid && subData?.status) {
                  setAssignment({
                    submission_uuid: subData.uuid,
                    submission_status: subData.status,
                    assignment_uuid: subData.assignment_uuid || '',
                    assignment_title: subData.assignment_title || '',
                    instructions: subData.instructions,
                    master_score_uuid: subData.master_score_uuid,
                    has_edits: subData.has_edits,
                    feedback: subData.feedback,
                    // Without these a MusicXML-based assignment ignored its task and focus mode.
                    settings: subData.assignment_settings,
                  });
                }
              }
            } catch (subErr) {
              console.warn('Could not load submission metadata for MXL score:', subErr);
            }
          }
        }

        const showCoverParam = params.get('showCover');

        if (showCoverParam === 'false' || showCoverParam === '0') {
          newScore = newScore.withHasCoverPage(false);
        } else if (showCoverParam === 'true' || showCoverParam === '1') {
          newScore = newScore.withHasCoverPage(true);
        }

        const forcedScoreType = params.get('scoreType');

        if (
          forcedScoreType === 'classic' ||
          forcedScoreType === 'chordChart' ||
          forcedScoreType === 'kids'
        ) {
          newScore = newScore.withLayoutConfig({ scoreType: forcedScoreType });
        }

        const recordedMax =
          typeof newScore.layoutConfig?.maxInstruments === 'number'
            ? newScore.layoutConfig.maxInstruments
            : 0;
        const effectiveMax = Math.max(6, newScore.parts.length, recordedMax);

        if (newScore.layoutConfig?.maxInstruments !== effectiveMax) {
          newScore = newScore.withLayoutConfig({ maxInstruments: effectiveMax });
        }

        // Rehearsal focus mode (`?focusPart=<indexOrName>`): keeps the target voice at 100%
        // and ducks all accompaniment voices to 25% so singers hear harmonic context underneath.
        const focusPartParam = params.get('focusPart');

        if (focusPartParam !== null && focusPartParam.trim() !== '' && newScore.parts.length >= 2) {
          const rawFocus = focusPartParam.trim();
          let focusPartIndex = -1;

          if (/^\d+$/.test(rawFocus)) {
            const parsedIdx = parseInt(rawFocus, 10);

            if (parsedIdx >= 0 && parsedIdx < newScore.parts.length) {
              focusPartIndex = parsedIdx;
            }
          } else {
            const lowerFocus = rawFocus.toLowerCase();
            const cleanFocus = lowerFocus.replace(/[^a-z0-9]/g, '');
            focusPartIndex = newScore.parts.findIndex((part) => {
              const partName = (part.name || '').toLowerCase();
              const instName = (part.instrument?.name || '').toLowerCase();
              const partAbbr = (part.abbreviation || '').toLowerCase().replace(/[^a-z0-9]/g, '');
              return (
                partName.includes(lowerFocus) ||
                lowerFocus.includes(partName) ||
                instName.includes(lowerFocus) ||
                (cleanFocus.length > 0 && partAbbr === cleanFocus)
              );
            });
          }

          if (focusPartIndex >= 0 && focusPartIndex < newScore.parts.length) {
            let focusedMixer = newScore.mixer;

            newScore.parts.forEach((part, idx) => {
              focusedMixer = withMixerChannel(focusedMixer, part.id, {
                volume: idx === focusPartIndex ? 100 : 25,
                muted: false,
              });
            });
            newScore = newScore.withMixer(focusedMixer) as Score;
            trackViewerEvent('rehearsal_focus_part_loaded', {
              part_index: focusPartIndex,
              part_count: newScore.parts.length,
            });
          }
        }

        if (newScore.parts.length > 0 && newScore.getMeasureCount() === 0) {
          newScore = newScore.addMeasureAtTheEnd();
        }

        // Restore locally auto-saved draft for guest / temporary scores so page reloads
        // or HMR never wipe unsaved work.
        if (isGuestOrTempScore && resolvedScoreId) {
          try {
            const savedDraft = await getScoreDraft(resolvedScoreId);

            if (savedDraft && typeof savedDraft === 'object') {
              newScore = Score.fromJSON(savedDraft as ScoreJSON);
            }
          } catch (draftErr) {
            console.warn('[AutoSave] Could not restore guest draft:', draftErr);
          }
        }

        resetScore(newScore);

        // Reopen in the layout it was saved in, unless the link asked for a particular one.
        const savedViewMode = newScore.scoreViews.viewMode;
        const urlViewMode = params.get('mode') || params.get('viewMode') || params.get('stage');

        if (savedViewMode && !urlViewMode && params.get('conductorStage') !== 'true') {
          setViewMode(savedViewMode);
        }

        // Initialize instrument settings
        const savedViewId = newScore.scoreViews.activeId ?? SCORE_VIEW_ID;
        const savedViewParts = new Set(newScore.partIndicesForView(savedViewId));
        let initialViewId = newScore.getView(savedViewId) ? savedViewId : SCORE_VIEW_ID;
        let initialSettings = newScore.parts.map((_, index) => ({
          partIndex: index,
          visible: savedViewParts.has(index),
        }));

        // If specific parts/instruments are requested via URL query params (e.g. from a group page)
        const partsQuery = params.get('parts') || params.get('part');

        if (partsQuery) {
          const targetParts = partsQuery
            .split(',')
            .map((p) => p.trim().toLowerCase())
            .filter(Boolean);

          if (targetParts.length > 0) {
            const matchingIndices: number[] = [];

            newScore.parts.forEach((part, index) => {
              const partName = (part.name || '').toLowerCase();
              const instName = (part.instrument?.name || '').toLowerCase();
              const instKey = (part.instrument?.key || '').toLowerCase();
              const instSound = (part.instrument?.sound || '').toLowerCase();
              const partAbbr = (part.abbreviation || '').toLowerCase().replace(/[^a-z0-9]/g, '');

              const matches = targetParts.some((target) => {
                const cleanTarget = target.replace(/[^a-z0-9]/g, '');
                const spaceTarget = target.replace(/-/g, ' ');
                const baseVoiceTarget = target.replace(/-voice$/, '');

                return (
                  partName.includes(target) ||
                  partName.includes(spaceTarget) ||
                  partName.includes(baseVoiceTarget) ||
                  target.includes(partName) ||
                  spaceTarget.includes(partName) ||
                  instName.includes(target) ||
                  instName.includes(spaceTarget) ||
                  instName.includes(baseVoiceTarget) ||
                  target.includes(instName) ||
                  instKey.includes(target) ||
                  instKey.includes(baseVoiceTarget) ||
                  target.includes(instKey) ||
                  instSound.includes(target) ||
                  instSound.includes(baseVoiceTarget) ||
                  target.includes(instSound) ||
                  (cleanTarget.length > 0 && partAbbr === cleanTarget)
                );
              });

              if (matches) {
                matchingIndices.push(index);
              }
            });

            // If matching part(s) exist, show only those parts.
            // If only 1 part matches, switch active view to that part's view for auto-fit note sizing!
            // If no matching part exists, fallback to default (whole score with all instruments).
            if (matchingIndices.length > 0) {
              const matchSet = new Set(matchingIndices);
              initialSettings = newScore.parts.map((_, index) => ({
                partIndex: index,
                visible: matchSet.has(index),
              }));

              if (matchingIndices.length === 1) {
                const singlePart = newScore.parts[matchingIndices[0]];

                if (singlePart) {
                  initialViewId = singlePart.id;
                }
              }
            }
          }
        }

        setActiveViewId(initialViewId);
        setInstrumentSettings(initialSettings);
        setLoadError(false);

        if (resolvedScoreId) {
          void cacheScoreSnapshot(resolvedScoreId, newScore.toJSON(), newScore.title);
        }
      } catch (err) {
        console.error('Failed to load score:', err);

        // Offline-first fallback: if the network failed, restore the last cached snapshot from IndexedDB.
        if (resolvedScoreId) {
          const cached = await loadCachedScoreSnapshot(resolvedScoreId);

          if (cached && cached.data && typeof cached.data === 'object') {
            const cachedJson = cached.data as ScoreJSON;

            if (Array.isArray(cachedJson.parts)) {
              const restored = Score.fromJSON(cachedJson);
              resetScore(restored);
              setActiveViewId(restored.scoreViews?.activeId || SCORE_VIEW_ID);
              setInstrumentSettings(
                restored.parts.map((_, index) => ({ partIndex: index, visible: true })),
              );
              setLoadError(false);
              return;
            }
          }
        }

        const hasExplicitScore = Boolean(params.get('score') || params.get('musicXml'));

        if (hasExplicitScore) {
          // Never silently substitute an empty "New Score" when a specific score failed to load.
          setLoadError(true);
          if (window.parent !== window) {
            window.parent.postMessage({ type: 'SCORE_LOAD_ERROR' }, '*');
          }
        } else if (finalUrl !== defaultNewScoreUrl) {
          // Fallback to empty score only when opened without a requested score
          console.log('Falling back to default new score...');
          loadScore(defaultNewScoreUrl);
        }
      } finally {
        setIsLoading(false);
      }
    };

    setLoadError(false);
    loadScore(scoreUrl, !!musicXmlUrl && !params.get('score'));
    // `jwtToken` and `activeApiUrl` are intentionally dependencies: the fetch must not run
    // before the handshake resolves, and must re-run with the bearer token — and against the
    // embedder's API — once it does.
  }, [resetScore, authSettled, session, activeApiUrl, reloadToken]);

  // Sync layoutConfig from score when it loads
  useEffect(() => {
    console.log('[App] Synchronizing layoutConfig from score:', score.layoutConfig);
    if (score && score.layoutConfig && Object.keys(score.layoutConfig).length > 0) {
      setLayoutConfigState((prev) => {
        const params = new URLSearchParams(window.location.search);
        const pageless = params.get('pageless') === 'true';

        const newConfig = {
          ...prev,
          ...score.layoutConfig,
          ...(pageless ? { pageless: true } : {}),
        };

        console.log('[App] New layoutConfigState:', newConfig);
        return keepIfShallowEqual(prev, newConfig);
      });
    }
  }, [score.title, score.composer, score.parts.length, score.layoutConfig]); // Heuristic for "new score loaded"

  // Notify parent website that the viewer is ready to clear the loading screen
  useEffect(() => {
    if (!isLoading) {
      trackViewerEvent('viewer_loaded', {
        viewer_context: window.parent !== window ? 'iframe' : 'standalone',
        // Library scores load by URL; the file name is the part that identifies them.
        score_id: scoreId ? scoreId.split(/[?#]/)[0].split('/').pop() || scoreId : 'new',
        is_edit: isEditMode,
      });
    }
    // Once per load: toggling edit mode later is not a new load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, scoreId]);

  // The first change a visitor makes is the moment they become an editor rather than a reader.
  const firstEditTrackedRef = useRef(false);
  useEffect(() => {
    if (!isDirty || firstEditTrackedRef.current) return;
    firstEditTrackedRef.current = true;
    trackViewerEvent('score_first_edit', {
      score_id: scoreId ? scoreId.split(/[?#]/)[0].split('/').pop() || scoreId : 'new',
      part_count: score.parts.length,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDirty]);

  useEffect(() => {
    if (!isLoading) {
      window.parent.postMessage({ type: 'SCORE_VIEWER_READY' }, '*');
    }
  }, [isLoading]);

  useEffect(() => {
    if (window.parent) {
      window.parent.postMessage(
        { type: 'SCORE_TYPE_SYNC', scoreType: layoutConfig.scoreType || 'classic' },
        '*',
      );
    }
  }, [layoutConfig.scoreType]);

  // Parts can appear without going through handleAddInstrument — the AI Harmonizer adds the
  // missing SATB staves itself. Without a matching entry here they'd render as hidden.
  useEffect(() => {
    setInstrumentSettings((prev) => {
      if (prev.length >= score.parts.length) return prev;

      const added: typeof prev = [];

      for (let i = prev.length; i < score.parts.length; i++) {
        added.push({ partIndex: i, visible: true });
      }

      return [...prev, ...added];
    });
  }, [score.parts.length]);

  const partsInfoKey = useMemo(
    () =>
      score.parts.map((p) => `${p.id}\0${p.name}`).join('\x01') +
      '\x02' +
      score
        .getViews()
        .map((v) => `${v.id}\0${v.kind}\0${v.name}`)
        .join('\x01'),
    [score.parts, score.scoreViews],
  );
  const scoreForPartsInfoRef = useRef(score);
  scoreForPartsInfoRef.current = score;

  useEffect(() => {
    const currentScore = scoreForPartsInfoRef.current;

    if (window.parent && currentScore) {
      const partsInfo = currentScore.parts.map((p) => ({ name: p.name, id: p.id }));

      window.parent.postMessage(
        {
          type: 'SCORE_PARTS_INFO',
          parts: partsInfo,
          visiblePartIndices,
          mutedPartIndices,
          activeViewId,
          views: currentScore.getViews().map((v) => ({ id: v.id, kind: v.kind, name: v.name })),
        },
        '*',
      );
    }
  }, [partsInfoKey, visiblePartIndices, mutedPartIndices, activeViewId]);

  useEffect(() => {
    const fetchAnnotations = async () => {
      // Annotations are behind `authenticate`, so asking before the handshake delivers the
      // JWT only produces a 401 in the student's console.
      if (!submissionUuid || !session) return;
      try {
        const res = await fetch(
          `${activeApiUrl}/schools/submissions/${submissionUuid}/annotations`,
          apiAuthInit(session),
        );

        if (res.ok) {
          const data = await res.json();
          syncAnnotations(data);
        }
      } catch (err) {
        console.error('Failed to fetch annotations:', err);
      }
    };
    fetchAnnotations();
  }, [isAnnotationMode, submissionUuid, session, activeApiUrl, syncAnnotations]);

  const handleAddAnnotation = async (
    measureUuid: string,
    comment: string,
    type: string,
  ): Promise<void> => {
    if (!submissionUuid) return;
    try {
      if (type === 'DELETE') {
        const existing = annotations.find((a) => a.measure_uuid === measureUuid);

        if (existing) {
          await fetch(`${activeApiUrl}/schools/annotations/${existing.id}`, {
            method: 'DELETE',
            ...apiAuthInit(session),
          });
        }
      } else {
        await fetch(`${activeApiUrl}/schools/submissions/${submissionUuid}/annotations`, {
          method: 'POST',
          ...apiAuthInit(session, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ measureUuid, comment, type }),
        });
      }

      // Refresh annotations
      const res = await fetch(`${activeApiUrl}/schools/submissions/${submissionUuid}/annotations`, {
        ...apiAuthInit(session),
      });

      if (res.ok) {
        syncAnnotations(await res.json());
      }
    } catch (err) {
      console.error('Failed to save annotation:', err);
    }
  };

  // A teacher's review marks, saved one request each and drawn as soon as the server answers.
  const reviewCallbacks = useMemo((): ReviewCallbacks | undefined => {
    if ((!isAnnotationMode && !isMarkupTask) || !submissionUuid || !session) return undefined;

    const request = async (url: string, init: RequestInit): Promise<ScoreAnnotation | null> => {
      const res = await fetch(url, {
        ...init,
        ...apiAuthInit(session, { 'Content-Type': 'application/json' }),
      });
      if (!res.ok) throw new Error(`Review request failed: ${res.status}`);
      return init.method === 'DELETE' ? null : ((await res.json()) as ScoreAnnotation);
    };

    return {
      onCreateMark: async (draft) => {
        const created = await request(
          `${activeApiUrl}/schools/submissions/${encodeURIComponent(submissionUuid)}/annotations`,
          {
            method: 'POST',
            body: JSON.stringify({
              type: draft.type,
              data: draft.data,
              color: draft.color,
              comment: draft.comment ?? '',
            }),
          },
        );
        if (created) syncAnnotations((prev) => [...prev, created]);
      },
      onUpdateMark: async (id, patch) => {
        const updated = await request(`${activeApiUrl}/schools/annotations/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });

        if (updated) {
          syncAnnotations((prev) => prev.map((a) => (a.id === id ? { ...a, ...updated } : a)));
        }
      },
      onDeleteMark: async (id) => {
        await request(`${activeApiUrl}/schools/annotations/${id}`, { method: 'DELETE' });
        syncAnnotations((prev) => prev.filter((a) => a.id !== id));
      },
    };
  }, [isAnnotationMode, isMarkupTask, submissionUuid, session, activeApiUrl, syncAnnotations]);

  const handleZoomIn = (): void => setZoomLevel((z) => Math.min(3, z + 0.1));
  const handleZoomOut = (): void => setZoomLevel((z) => Math.max(0.1, z - 0.1));
  const handleZoomChange = (level: number): void => setZoomLevel(Math.max(0.1, Math.min(3, level)));
  const handleResetZoom = (): void => setZoomLevel(1);

  const submitTurnIn = useCallback(async () => {
    const targetSubmissionUuid = assignment?.submission_uuid || submissionUuid;

    if (!targetSubmissionUuid) return;

    // Every `/schools/*` route is JWT-only, so there is nothing to fall back to: without the
    // handshake token the request is a guaranteed 401. It used to be sent anyway, with the
    // tier token in the bearer slot, and the failure only reached the console — the student
    // clicked Turn In, nothing happened, and their work stayed unsubmitted.
    if (!session) {
      setSnackbar({ open: true, message: t.turnInNotSignedIn, severity: 'error' });
      return;
    }

    try {
      // Save any pending score edits before locking the submission as SUBMITTED
      if (
        score &&
        scoreId &&
        !scoreId.includes('/') &&
        !scoreId.includes('.') &&
        scoreId !== 'new_score'
      ) {
        try {
          await fetch(`${activeApiUrl}/scores/${scoreId}`, {
            method: 'PUT',
            ...apiAuthInit(session, { 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              title: score.title,
              composer: score.composer,
              score: score.toJSON(),
            }),
          });
        } catch (saveErr) {
          console.warn('Auto-save before turn-in failed:', saveErr);
        }
      }

      const res = await fetch(
        `${activeApiUrl}/schools/submissions/${targetSubmissionUuid}/submit`,
        {
          method: 'POST',
          ...apiAuthInit(session),
        },
      );

      if (res.ok) {
        // Embedded in the website: it takes the student back to their assignments with a
        // confirmation. Reloading stays the fallback, for a host that does not answer.
        if (window.parent !== window) {
          window.parent.postMessage(
            { type: 'ASSIGNMENT_TURNED_IN', submissionUuid: targetSubmissionUuid },
            '*',
          );
          window.setTimeout(() => window.location.reload(), 1500);
          return;
        }
        window.location.reload();
        return;
      }

      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      console.error('Submission failed:', res.status, body?.error || res.statusText);
      setSnackbar({
        open: true,
        message: res.status === 401 ? t.turnInNotSignedIn : t.turnInFailed,
        severity: 'error',
      });
    } catch (err) {
      console.error('Failed to turn in assignment', err);
      setSnackbar({ open: true, message: t.turnInFailed, severity: 'error' });
    }
  }, [
    assignment?.submission_uuid,
    submissionUuid,
    activeApiUrl,
    session,
    score,
    scoreId,
    t.turnInFailed,
    t.turnInNotSignedIn,
  ]);

  // Every Turn In button (the toolbar's, and the website header's via REQUEST_TURN_IN) asks
  // first, since the score can't be edited again once it is turned in.
  const [isTurnInConfirmOpen, setIsTurnInConfirmOpen] = useState(false);
  const handleTurnIn = useCallback(async () => setIsTurnInConfirmOpen(true), []);

  useEffect(() => {
    const handleMessage = (e: MessageEvent) => {
      if (e.data?.type === 'REQUEST_TURN_IN') {
        handleTurnIn();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [handleTurnIn]);

  const handleTranspose = useCallback(
    (semitones: number) => {
      setScore(score.transpose(semitones));
      setIsDirty(true);
      setTransposeOpen(false);
      trackViewerEvent('score_transpose', { semitones });
    },
    [score, setScore],
  );

  const handleUpdateScore = useCallback(
    (newScore: Score) => {
      setScore(newScore);
      setIsDirty(true);
      setChangeCount((prev) => prev + 1);
      if (newScore.layoutConfig && Object.keys(newScore.layoutConfig).length > 0) {
        // Every edit passes through here; an unchanged config keeps its identity, or the
        // whole editor renders again for it.
        setLayoutConfigState((prev) =>
          keepIfShallowEqual(prev, { ...prev, ...newScore.layoutConfig }),
        );
      }
      // If we update the score while paused, we should probably stop or reset
      if (isPaused) {
        audioPlayer.stop();
        setIsPaused(false);
      }
    },
    [setScore, isPaused, audioPlayer],
  );

  const handleLoadSATBTemplate = useCallback(() => {
    resetScore(Score.fromJSON(satbScoreData as unknown as ScoreJSON));
    setIsDirty(true);
  }, [resetScore]);

  const handlePlay = useCallback(
    async (startMeasure: number | unknown = 0) => {
      // Ensure startMeasure is a number (it might be an event object if called directly from onClick)
      const measureIndex =
        typeof startMeasure === 'number'
          ? startMeasure
          : isPaused
            ? audioPlayer.getLastStartMeasure()
            : 0;

      // Unlock AudioContext synchronously within user gesture before any async work
      audioPlayer.resumeSync();

      // If we were paused and startMeasure is the same as where we paused, resume
      // Otherwise, start fresh from the new measure
      const playbackParams = {
        start_measure: measureIndex + 1,
        speed: playbackSpeed,
        metronome: isMetronome,
        part_count: score.parts.length,
      };

      if (isPaused && measureIndex === audioPlayer.getLastStartMeasure()) {
        trackViewerEvent('playback_start', { ...playbackParams, resumed: true });
        audioPlayer.resume();
        setIsPaused(false);
        setIsPlaying(true);

        const remaining = audioPlayer.getTotalDuration() - audioPlayer.getCurrentTime();

        if (remaining > 0) {
          if (playTimeoutRef.current) clearTimeout(playTimeoutRef.current);
          playTimeoutRef.current = window.setTimeout(() => {
            setIsPlaying(false);
            setIsPlaybackFinished(true);
            playTimeoutRef.current = null;
            trackViewerEvent('playback_complete', {
              position_seconds: Math.round(audioPlayer.getTotalDuration()),
            });
          }, remaining * 1000);
        }
        return;
      }

      trackViewerEvent('playback_start', { ...playbackParams, resumed: false });

      // Set state immediately to show "Stop" button
      setIsPlaying(true);
      setIsPaused(false);
      setIsPlaybackFinished(false);

      try {
        const duration = await audioPlayer.play(score, measureIndex, isMetronome, playbackSpeed);

        if (duration > 0) {
          if (playTimeoutRef.current) clearTimeout(playTimeoutRef.current);
          playTimeoutRef.current = window.setTimeout(() => {
            setIsPlaying(false);
            setIsPlaybackFinished(true);
            playTimeoutRef.current = null;
            trackViewerEvent('playback_complete', { position_seconds: Math.round(duration) });
          }, duration * 1000);
        } else {
          // No notes to play
          setIsPlaying(false);
        }
      } catch (err) {
        console.error('Playback failed:', err);
        setIsPlaying(false);
        trackViewerEvent('playback_error', {
          error_message: err instanceof Error ? err.message.slice(0, 100) : 'unknown',
        });
      }
    },
    [score, audioPlayer, isMetronome, playbackSpeed, isPaused],
  );

  const handlePause = useCallback(() => {
    trackViewerEvent('playback_pause', {
      position_seconds: Math.round(audioPlayer.getCurrentTime()),
    });
    audioPlayer.pause();
    setIsPaused(true);
    setIsPlaying(false);
    if (playTimeoutRef.current) {
      clearTimeout(playTimeoutRef.current);
      playTimeoutRef.current = null;
    }
  }, [audioPlayer]);

  const handleStop = useCallback(() => {
    // The transport sits at 0 when nothing is playing, so a stray stop records nothing.
    const position = audioPlayer.getCurrentTime();

    if (position > 0) {
      trackViewerEvent('playback_stop', { position_seconds: Math.round(position) });
    }
    audioPlayer.stop();
    setIsPlaying(false);
    setIsPaused(false);
    if (playTimeoutRef.current) {
      clearTimeout(playTimeoutRef.current);
      playTimeoutRef.current = null;
    }
  }, [audioPlayer]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).handlePlay = handlePlay;
      (window as unknown as Record<string, unknown>).handleStop = handleStop;
    }
  }, [handlePlay, handleStop]);

  // Unlock iOS/iPadOS WebKit audio on the earliest touch/pointer/key gesture inside the viewer
  // and recover automatically after lock-screen, Control Center, or app-switch interruptions.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const unlockOnGesture = () => {
      audioPlayer.unlockAudioContextSync();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isPlaying) {
        audioPlayer.unlockAudioContextSync();
      }
    };
    window.addEventListener('touchstart', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('touchend', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('pointerdown', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('keydown', unlockOnGesture, { capture: true, passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('touchstart', unlockOnGesture, { capture: true });
      window.removeEventListener('touchend', unlockOnGesture, { capture: true });
      window.removeEventListener('pointerdown', unlockOnGesture, { capture: true });
      window.removeEventListener('keydown', unlockOnGesture, { capture: true });
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [audioPlayer, isPlaying]);

  const handleToggleVisibility = useCallback(
    (partIndex: number) => {
      setInstrumentSettings((prev) => {
        const target = prev.find((s) => s.partIndex === partIndex);

        if (!target) return prev;

        // If user is trying to hide the currently visible part, check if it's the last visible one
        if (target.visible) {
          const visibleCount = prev.filter((s) => s.visible).length;

          if (visibleCount <= 1) {
            // Do not allow hiding the last visible part
            return prev;
          }
        }

        const next = prev.map((s) =>
          s.partIndex === partIndex ? { ...s, visible: !s.visible } : s,
        );

        // Ticking parts off by hand can land exactly on a saved view — adopt it, so the
        // sizing follows. Anything else is an ad-hoc selection, drawn at score size.
        const visible = next.filter((s) => s.visible).map((s) => s.partIndex);
        setActiveViewId(score.findViewByPartIndices(visible) ?? SCORE_VIEW_ID);

        return next;
      });
      setIsDirty(true);
    },
    [score],
  );

  /** Show exactly this view: its parts, at its size. */
  const handleSelectView = useCallback(
    (viewId: string) => {
      const indices = new Set(score.partIndicesForView(viewId));
      setActiveViewId(viewId);
      setInstrumentSettings((prev) =>
        prev.map((s) => ({ ...s, visible: indices.has(s.partIndex) })),
      );
      setIsDirty(true);
    },
    [score],
  );

  /**
   * Change one instrument's strip on the desk.
   *
   * The mix lives on the score rather than in component state because it is saved with
   * the file: reopening a score has to sound the way the user left it.
   */
  const [loopRange, setLoopRange] = useState<{
    startMeasure: number;
    endMeasure: number;
    rampStepPercent: number;
    maxSpeedPercent: number;
  } | null>(null);
  const [chordPlayback, setChordPlayback] = useState(false);

  const handleLoopRangeChange = useCallback(
    (
      next: {
        startMeasure: number;
        endMeasure: number;
        rampStepPercent: number;
        maxSpeedPercent: number;
      } | null,
    ) => {
      setLoopRange(next);
      if (next) {
        audioPlayer.setLoopRange(
          next.startMeasure,
          next.endMeasure,
          next.rampStepPercent,
          next.maxSpeedPercent,
        );
      } else {
        audioPlayer.setLoopRange(null, null);
      }
    },
    [audioPlayer],
  );

  const handleChordPlaybackChange = useCallback(
    (enabled: boolean) => {
      setChordPlayback(enabled);
      audioPlayer.setChordPlaybackEnabled(enabled);
    },
    [audioPlayer],
  );

  const handleMixerChannelChange = useCallback(
    (partId: string, patch: Partial<MixerChannel>) => {
      setScore((prev) => {
        const nextScore = prev.withMixer(withMixerChannel(prev.mixer, partId, patch)) as Score;

        if (patch.soundBank !== undefined) {
          audioPlayer.applyMixer(
            nextScore.mixer,
            nextScore.parts.map((p) => p.id),
          );
          void audioPlayer.prepare(nextScore, playbackSpeed);
        }
        return nextScore;
      });
      setIsDirty(true);
    },
    [setScore, audioPlayer, playbackSpeed],
  );

  const handleMixerMasterChange = useCallback(
    (patch: Partial<MixerMaster>) => {
      setScore((prev) => prev.withMixer(withMixerMaster(prev.mixer, patch)) as Score);
      setIsDirty(true);
    },
    [setScore],
  );

  /**
   * Solo: leave this part sounding and mute the rest, or bring the score back if it is
   * already alone. Soloing is not stored as its own flag — it writes the mutes it means.
   */
  const handleSoloPart = useCallback(
    (partId: string) => {
      setScore(
        (prev) =>
          prev.withMixer(
            withSoloedChannel(
              prev.mixer,
              partId,
              prev.parts.map((p) => p.id),
            ),
          ) as Score,
      );
      setIsDirty(true);
    },
    [setScore],
  );

  /** Back to a flat mix: every fader at unity, nothing muted, nothing soloed. */
  const handleResetMix = useCallback(() => {
    setScore((prev) => prev.withMixer(EMPTY_MIXER) as Score);
    setIsDirty(true);
  }, [setScore]);

  /**
   * Silence a part without hiding it: the staff stays on the page, playback skips it.
   * The tick in the instrument menu hides a part; this is the speaker next to it.
   */
  const handleTogglePartMuted = useCallback(
    (partIndex: number) => {
      const part = score.parts[partIndex];
      if (!part) return;
      handleMixerChannelChange(part.id, { muted: !mixerChannel(score.mixer, part.id).muted });
    },
    [score, handleMixerChannelChange],
  );

  const handleSelectOnlyPart = useCallback(
    (partIndex: number) => {
      const part = score.parts[partIndex];
      if (part) return handleSelectView(part.id);
      setInstrumentSettings((prev) =>
        prev.map((s) => ({ ...s, visible: s.partIndex === partIndex })),
      );
      setIsDirty(true);
    },
    [score, handleSelectView],
  );

  // ── Layout dialog ──────────────────────────────────────────────────────────
  //
  // Edits preview live: `previewLayoutConfig` sits in front of the resolved view config
  // while the dialog is open, so the score behind it redraws on every slider move without
  // a single undo entry being written. Apply commits, Cancel drops it.

  const activeView = score.getView(activeViewId);
  const activeViewName = activeView
    ? viewDisplayName(activeView, t)
    : activeViewId === SCORE_VIEW_ID
      ? t.fullScore || 'Full score'
      : t.thisView || 'This view';
  const activeNoteSizeMode: 'auto' | 'manual' =
    activeView && activeView.noteSize === 'auto' ? 'auto' : 'manual';

  // Auto-fit is meant to be invisible, but not unexplained: when picking a view actually
  // changes the engraved size, say so once, so the notes growing is not a mystery.
  const announcedViewRef = useRef<string | null>(null);

  useEffect(() => {
    if (announcedViewRef.current === activeViewId) return;
    announcedViewRef.current = activeViewId;
    if (activeViewId === SCORE_VIEW_ID) return;

    const base = layoutConfig.staffLineSpacing;
    const shown = effectiveLayoutConfig.staffLineSpacing;
    if (Math.abs(shown - base) < 0.5) return;

    setSnackbar({
      open: true,
      message: (t.resizedForView || 'Resized to fit {{view}}').replace('{{view}}', activeViewName),
      severity: 'info',
    });
  }, [
    activeViewId,
    activeViewName,
    effectiveLayoutConfig.staffLineSpacing,
    layoutConfig.staffLineSpacing,
    t.resizedForView,
  ]);

  /** Splits an edited config into the view's page settings and everything else. */
  const commitLayoutToView = useCallback(
    (viewId: string, next: LayoutConfig, noteSizeMode: 'auto' | 'manual') => {
      const view = score.getView(viewId);
      if (!view) return;

      const layout: ViewLayoutOverride = {};

      for (const key of VIEW_LAYOUT_OVERRIDE_KEYS) {
        // Note size rides in `noteSize`, not in the layout patch, so that "fit to page"
        // stays a mode rather than a stale number.
        if (key === 'staffLineSpacing') continue;
        if (next[key] !== layoutConfig[key]) {
          (layout as Record<string, unknown>)[key] = next[key];
        }
      }

      setScore(
        (prev) =>
          (prev as Score).withView({
            ...view,
            layout,
            noteSize: noteSizeMode === 'auto' ? 'auto' : next.staffLineSpacing,
          }) as Score,
      );
      setIsDirty(true);
    },
    [score, layoutConfig, setScore],
  );

  const handleLayoutSave = useCallback(
    (next: LayoutConfig) => {
      setPreviewLayoutConfig(null);

      if (layoutEditScope === 'score' || activeViewId === SCORE_VIEW_ID) {
        setLayoutConfig(next);
        return;
      }

      commitLayoutToView(activeViewId, next, activeNoteSizeMode);

      // Anything a view cannot hold — fonts, note names, the score type — is a property of
      // the score itself, so it is applied there even while the dialog is scoped to a view.
      const scoreWide: Partial<LayoutConfig> = {};
      const viewOwned = new Set<string>([...VIEW_LAYOUT_OVERRIDE_KEYS, 'isResolved']);

      for (const key of Object.keys(next) as (keyof LayoutConfig)[]) {
        if (viewOwned.has(key)) continue;
        if (next[key] !== layoutConfig[key]) {
          (scoreWide as Record<string, unknown>)[key] = next[key];
        }
      }

      if (Object.keys(scoreWide).length > 0) {
        setLayoutConfig({ ...layoutConfig, ...scoreWide });
      }
    },
    [
      layoutEditScope,
      activeViewId,
      activeNoteSizeMode,
      commitLayoutToView,
      layoutConfig,
      setLayoutConfig,
    ],
  );

  /** Switching between fitted and hand-set size, with the current size kept as the seed. */
  const handleNoteSizeModeChange = useCallback(
    (mode: 'auto' | 'manual') => {
      const view = score.getView(activeViewId);
      if (!view) return;
      setScore(
        (prev) =>
          (prev as Score).withView({
            ...view,
            noteSize: mode === 'auto' ? 'auto' : effectiveLayoutConfig.staffLineSpacing,
          }) as Score,
      );
      setPreviewLayoutConfig(null);
      setIsDirty(true);
    },
    [score, activeViewId, effectiveLayoutConfig.staffLineSpacing, setScore],
  );

  /** Persists the groups the user built, and forgets the ones they removed. */
  const handleSaveGroups = useCallback(
    (groups: ScoreView[], removedIds: string[]) => {
      setScore((prev) => {
        let next = prev as Score;
        for (const id of removedIds) next = next.withoutView(id) as Score;
        for (const group of groups) next = next.withView(group) as Score;
        return next;
      });

      if (removedIds.includes(activeViewId)) {
        setActiveViewId(SCORE_VIEW_ID);
        setInstrumentSettings((prev) => prev.map((s) => ({ ...s, visible: true })));
      }
      setIsDirty(true);
    },
    [setScore, activeViewId],
  );

  /** Forgets a view's customisations. Derived views (families, parts) return to auto. */
  const handleResetView = useCallback(
    (viewId: string) => {
      setScore((prev) => prev.withoutView(viewId) as Score);
      setIsDirty(true);
    },
    [setScore],
  );

  const handleVolumeChange = useCallback(
    (partIndex: number, volume: number) => {
      const part = score.parts[partIndex];
      if (part) handleMixerChannelChange(part.id, { volume });
    },
    [score, handleMixerChannelChange],
  );

  // Keyed on the part ids rather than the parts themselves. Every note edit rebuilds
  // `score.parts`, and re-pushing an unchanged desk is not free — it walks every channel
  // and makes Tone rebuild the reverb. What the desk actually depends on is which parts
  // exist and in what order, which is exactly what the ids say.
  const mixerPartIdsKey = score.parts.map((p) => p.id).join('\u0000');
  const mixerPartIds = useMemo(
    () => (mixerPartIdsKey === '' ? [] : mixerPartIdsKey.split('\u0000')),
    [mixerPartIdsKey],
  );

  // One push of the whole desk rather than per-control calls: the player keys its channels
  // by index, so reordering or deleting a part changes what every later index means, and
  // solo can silence a channel nobody touched.
  useEffect(() => {
    audioPlayer.applyMixer(score.mixer, mixerPartIds);
  }, [score.mixer, mixerPartIds, audioPlayer]);

  const tuningStaff = tuningTarget
    ? score.parts[tuningTarget.partIndex]?.staves[tuningTarget.staffIndex]
    : undefined;

  /**
   * Switch a fretted part between a pitched staff, tablature, and both linked together.
   *
   * "Both" adds a mirror staff: it stores no music of its own, just a clef, string count and
   * tuning, plus the id of the staff whose notes it draws. Editing either half writes to the
   * one that owns the notes, so the two can never drift apart.
   */
  const handleNotationModeChange = useCallback(
    (partIndex: number, mode: NotationMode) => {
      setScore((prev) => {
        const part = prev.parts[partIndex];
        if (!part) return prev;

        const preset = part.instrument?.sound;
        const pitchedClef = part.instrument?.preferredClefs?.[0] || Clef.Treble;
        const tuningPitches = (
          part.staves.find((st) => st.tuning)?.tuning ??
          defaultTuningForInstrument(preset).strings.map((m) => new Pitch(m))
        ).slice();

        // Start from the staff that owns the music, dropping any existing mirror.
        const owner = part.staves.find((st) => !st.mirror) ?? part.staves[0];
        if (!owner) return prev;

        const asPitched = () =>
          owner.clef === Clef.Tab
            ? owner
                .withClef(pitchedClef)
                .withLineCount(5)
                .withMeasures(
                  owner.measures.map((m) =>
                    m.withVoices(m.voices.map((v) => v.map((ns) => ns.withoutTab()))),
                  ),
                )
            : owner;

        const asTab = () =>
          owner.clef === Clef.Tab
            ? owner
            : owner
                .withClef(Clef.Tab)
                .withLineCount(tuningPitches.length)
                .withTuning(tuningPitches)
                .withSyncedTabPositions();

        let staves;

        if (mode === 'notation') {
          staves = [asPitched()];
        } else if (mode === 'tab') {
          staves = [asTab()];
        } else {
          // Notation on top, tablature below — the order players read them in.
          const pitched = asPitched().withTuning(tuningPitches).withSyncedTabPositions();
          staves = [
            pitched,
            pitched.asMirror(Clef.Tab, tuningPitches.length, tuningPitches, owner.capo),
          ];
        }

        const newParts = [...prev.parts];
        newParts[partIndex] = new Part(part.name, staves, part.abbreviation, part.instrument);
        setIsDirty(true);
        return prev.withParts(newParts);
      });
    },
    [setScore],
  );

  const handleStaffChange = useCallback(
    (partIndex: number, staffIndex: number, updates: Partial<StaffJSON>) => {
      const part = score.parts[partIndex];
      if (!part) return;
      const staff = part.staves[staffIndex];
      if (!staff) return;

      let newStaff = staff;
      const wasTab = staff.clef === Clef.Tab;

      if (updates.clef !== undefined) {
        newStaff = newStaff.withClef(updates.clef as Clef);
      }
      if (updates.lineCount !== undefined) {
        newStaff = newStaff.withLineCount(updates.lineCount);
      }
      if (updates.tuning !== undefined) {
        newStaff = newStaff.withTuning(updates.tuning.map((t) => new Pitch(t.midiNumber)));
      }
      if (updates.capo !== undefined) {
        newStaff = newStaff.withCapo(updates.capo);
      }

      const isTab = newStaff.clef === Clef.Tab;

      // Switching a staff into tablature has to bring the rest of the tab world with it:
      // one line per string, a tuning to read fret numbers against, and fret positions
      // derived from the pitches that are already there. Without this the staff turns into
      // six lines of floating noteheads.
      if (isTab && !wasTab) {
        // String count comes from the instrument, not the staff: a notation staff has five
        // lines regardless of whether the part is a bass or a ukulele.
        const preset = part.instrument?.sound;
        const tuning =
          newStaff.tuning ?? defaultTuningForInstrument(preset).strings.map((m) => new Pitch(m));

        newStaff = newStaff
          .withLineCount(updates.lineCount ?? tuning.length)
          .withTuning(tuning)
          .withSyncedTabPositions();
      } else if (!isTab && wasTab) {
        // Leaving tablature: go back to five lines and drop the fret positions, which mean
        // nothing on a pitched staff.
        newStaff = newStaff.withLineCount(5);
        newStaff = newStaff.withMeasures(
          newStaff.measures.map((m) =>
            m.withVoices(m.voices.map((v) => v.map((ns) => ns.withoutTab()))),
          ),
        );
      } else if (isTab && (updates.tuning !== undefined || updates.capo !== undefined)) {
        // Retuning or capoing re-reads every fret against the new open strings.
        newStaff = newStaff.withSyncedTabPositions();
      }

      const newScore = score.replaceStaff(partIndex, staffIndex, newStaff);
      setScore(newScore);
      setIsDirty(true);
    },
    [score, setScore],
  );

  /** Size every staff of a part, as a fraction of normal — cue parts, small ensemble staves. */
  const handleStaffSizeChange = useCallback(
    (partIndex: number, sizeScale: number) => {
      const part = score.parts[partIndex];
      if (!part) return;

      const newPart = part.withStaves(part.staves.map((staff) => staff.withSizeScale(sizeScale)));
      const parts = [...score.parts];
      parts[partIndex] = newPart;
      setScore(score.withParts(parts));
      setIsDirty(true);
    },
    [score, setScore],
  );

  const handleInstrumentChange = useCallback(
    (partIndex: number, instrument: Instrument) => {
      const part = score.parts[partIndex];
      if (!part) return;

      // A single-line instrument brings its own map; anything else drops the old part's, so a
      // snare drum turned back into a kit reads the kit's default again.
      let newPart = part
        .withInstrument(instrument)
        .withName(instrument.name)
        .withAbbreviation(instrument.shortName)
        .withPercussionMap(percussionMapFor(instrument));

      // Auto-update staves based on instrument settings
      const targetStaffCount = instrument.staffCount ?? 1;
      const targetClefs = instrument.preferredClefs ?? [Clef.Treble];
      const targetLineCount = instrument.lineCount ?? 5;

      // Only update staves if they differ from what we have
      const currentStaffCount = part.staves.length;
      const currentLineCount = part.staves[0]?.lineCount ?? 5;

      if (currentStaffCount !== targetStaffCount || currentLineCount !== targetLineCount) {
        const measureCount = part.getMeasureCount();
        const newStaves: Staff[] = [];

        for (let i = 0; i < targetStaffCount; i++) {
          const clef = targetClefs[i] || Clef.Treble;
          const lineCount = i === 0 ? targetLineCount : 5;

          if (part.staves[i] && part.staves[i].lineCount === lineCount) {
            newStaves.push(part.staves[i].withClef(clef));
          } else {
            // Create new staff with empty measures
            const emptyMeasures = Array.from({ length: measureCount }, (_, mIdx) => {
              const refMeasure = part.staves[0].measures[mIdx];
              return new Measure(
                [[new NoteSet([new Note(Duration.Whole, undefined, true)])]],
                refMeasure.keySignature,
              );
            });
            newStaves.push(new Staff(clef, emptyMeasures, lineCount));
          }
        }
        newPart = newPart.withStaves(newStaves);
      } else {
        // Just update clefs if they are different
        const updatedStaves = newPart.staves.map((s, i) => {
          const targetClef = targetClefs[i] || Clef.Treble;
          return s.clef !== targetClef ? s.withClef(targetClef) : s;
        });
        newPart = newPart.withStaves(updatedStaves);
      }

      setScore((prev) => prev.replacePart(partIndex, newPart));
      setIsDirty(true);
      trackViewerEvent('instrument_change', {
        instrument: instrument.key,
        instrument_family: instrument.family,
        previous_instrument: part.instrument?.key,
        part_count: score.parts.length,
      });
    },
    [score, setScore],
  );

  const handleAddInstrument = useCallback(() => {
    const isPremium = userTier === 'premium';
    const currentPartsCount = score.parts.length;
    const allowedMax = Math.max(6, score.parts.length, score.layoutConfig?.maxInstruments ?? 6);

    if (!isPremium && currentPartsCount >= allowedMax) {
      const upgradeMsg = (
        t.instrumentLimitReached ||
        'Free accounts can have up to {{limit}} instruments per score. Upgrade to Premium for unlimited instruments.'
      ).replace('{{limit}}', String(allowedMax));
      setSnackbar({
        open: true,
        message: upgradeMsg,
        severity: 'warning',
      });
      triggerUpgrade({
        feature: `Instrument limit (${allowedMax} instruments)`,
        tier: 'premium',
      });
      return;
    }

    // Create a new part with the same number of measures as existing staves
    const refPart = score.parts[0];
    const measureCount = refPart?.getMeasureCount() ?? 1;

    // Use Piano as default instrument
    const defaultInstrument = PRESET_INSTRUMENTS[InstrumentPreset.Piano].withLanguage(language);
    const targetStaffCount = defaultInstrument.staffCount ?? 1;
    const targetClefs = defaultInstrument.preferredClefs ?? [Clef.Treble];
    const targetLineCount = defaultInstrument.lineCount ?? 5;

    const newStaves: Staff[] = [];

    for (let i = 0; i < targetStaffCount; i++) {
      const emptyMeasures = Array.from({ length: measureCount }, (_, mIdx) => {
        const refMeasure = refPart?.staves[0]?.measures[mIdx];
        return new Measure(
          [[new NoteSet([new Note(Duration.Whole, undefined, true)])]],
          refMeasure?.keySignature,
        );
      });
      newStaves.push(new Staff(targetClefs[i] || Clef.Treble, emptyMeasures, targetLineCount));
    }

    const newPart = new Part(
      `${defaultInstrument.name} ${score.parts.length + 1}`,
      newStaves,
      undefined,
      defaultInstrument,
    );

    const newScore = score.addPart(newPart);
    const updatedMax = Math.max(newScore.layoutConfig?.maxInstruments ?? 6, newScore.parts.length);
    const finalScore = newScore.withLayoutConfig({ maxInstruments: updatedMax });
    setScore(finalScore);
    setIsDirty(true);

    // Update instrument settings
    setInstrumentSettings((prev) => [...prev, { partIndex: prev.length, visible: true }]);
    trackViewerEvent('instrument_add', {
      instrument: defaultInstrument.key,
      instrument_family: defaultInstrument.family,
      part_count: finalScore.parts.length,
    });
  }, [language, score, setScore, userTier, triggerUpgrade, t]);

  const handleDeleteInstrument = useCallback(
    (partIndex: number) => {
      if (score.parts.length <= 1) return;
      const newScore = score.removePart(partIndex);
      setScore(newScore);
      setIsDirty(true);
      trackViewerEvent('instrument_remove', {
        instrument: score.parts[partIndex]?.instrument?.key,
        part_count: newScore.parts.length,
      });

      setInstrumentSettings((prev) => {
        const filtered = prev.filter((_, i) => i !== partIndex);
        // Re-index partIndex to stay in sync
        return filtered.map((s, i) => ({ ...s, partIndex: i }));
      });
    },
    [score, setScore],
  );

  const handleRenamePart = useCallback(
    (partIndex: number, name: string) => {
      const part = score.parts[partIndex];
      if (!part) return;
      const newPart = part.withName(name);
      const newScore = score.replacePart(partIndex, newPart);
      setScore(newScore);
      setIsDirty(true);
    },
    [score, setScore],
  );

  const handleRenameAbbreviation = useCallback(
    (partIndex: number, abbreviation: string) => {
      const part = score.parts[partIndex];
      if (!part) return;
      const newPart = part.withAbbreviation(abbreviation);
      const newScore = score.replacePart(partIndex, newPart);
      setScore(newScore);
      setIsDirty(true);
    },
    [score, setScore],
  );

  const handleStaffGroupsChange = useCallback(
    (groups: StaffGroup[]) => {
      setScore((prev) => prev.withStaffGroups(groups));
      setIsDirty(true);
    },
    [setScore],
  );

  const handleReorderInstruments = useCallback(
    (sourceIndex: number, targetIndex: number) => {
      if (sourceIndex === targetIndex) return;
      trackViewerEvent('instrument_reorder', {
        from_position: sourceIndex + 1,
        to_position: targetIndex + 1,
      });

      setScore((prev) => {
        const newParts = [...prev.parts];
        const [movedPart] = newParts.splice(sourceIndex, 1);
        newParts.splice(targetIndex, 0, movedPart);
        return prev.withParts(newParts);
      });

      setInstrumentSettings((prev) => {
        const newSettings = [...prev];
        const [movedSetting] = newSettings.splice(sourceIndex, 1);
        newSettings.splice(targetIndex, 0, movedSetting);
        // Re-index partIndex to stay in sync with the new array order
        return newSettings.map((s, i) => ({ ...s, partIndex: i }));
      });

      setIsDirty(true);
    },
    [setScore],
  );

  const handleDownloadMusicXML = useCallback(async () => {
    setIsExporting(true);
    setExportMessage(t.generatingMusicXML);

    // Wait for the UI to render the backdrop
    await new Promise((resolve) => setTimeout(resolve, 200));

    try {
      MusicXMLService.download(score);
    } catch (err) {
      console.error('Failed to export MusicXML:', err);
      setSnackbar({
        open: true,
        message: t.exportErrorMusicXML,
        severity: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  }, [score, t.generatingMusicXML, t.exportErrorMusicXML]);

  const [pdfExportOpen, setPdfExportOpen] = useState(false);

  const handleExecutePdfExport = useCallback(
    async (options: PdfExportOptions) => {
      setIsExporting(true);
      setExportMessage(t.generatingPDF);

      await new Promise((resolve) => setTimeout(resolve, 200));

      try {
        const { PdfService } = await import('./services/PdfService');
        await PdfService.exportSelection(
          score,
          {
            ...layoutConfig,
            noteNameStyle,
            coverPageArrangedBy: t.coverPageArrangedBy,
            coverPageWordsBy: t.coverPageWordsBy,
          },
          userTier,
          options,
        );
      } catch (err) {
        console.error('Failed to export PDF selection:', err);
        setSnackbar({
          open: true,
          message: t.exportErrorPDF,
          severity: 'error',
        });
      } finally {
        setIsExporting(false);
      }
    },
    [
      score,
      layoutConfig,
      noteNameStyle,
      userTier,
      t.generatingPDF,
      t.exportErrorPDF,
      t.coverPageArrangedBy,
      t.coverPageWordsBy,
    ],
  );

  const handleDownloadPDF = useCallback(async () => {
    if (score.parts.length > 1) {
      setPdfExportOpen(true);
      return;
    }

    setIsExporting(true);
    setExportMessage(t.generatingPDF);

    // Wait for the UI to render the backdrop before the main thread is blocked by PDF generation
    await new Promise((resolve) => setTimeout(resolve, 200));

    try {
      const { PdfService } = await import('./services/PdfService');
      await PdfService.download(
        score,
        {
          ...effectiveLayoutConfig,
          noteNameStyle,
          coverPageArrangedBy: t.coverPageArrangedBy,
          coverPageWordsBy: t.coverPageWordsBy,
        },
        mixedInstrumentSettings,
        userTier,
      );
    } catch (err) {
      console.error('Failed to export PDF:', err);
      setSnackbar({
        open: true,
        message: t.exportErrorPDF,
        severity: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  }, [
    score,
    effectiveLayoutConfig,
    noteNameStyle,
    userTier,
    mixedInstrumentSettings,
    t.generatingPDF,
    t.exportErrorPDF,
    t.coverPageArrangedBy,
    t.coverPageWordsBy,
  ]);

  const handlePrint = useCallback(async () => {
    setIsExporting(true);
    setExportMessage(t.generatingPDF);

    await new Promise((resolve) => setTimeout(resolve, 200));

    try {
      const { PdfService } = await import('./services/PdfService');
      await PdfService.print(
        score,
        {
          ...effectiveLayoutConfig,
          noteNameStyle,
          coverPageArrangedBy: t.coverPageArrangedBy,
          coverPageWordsBy: t.coverPageWordsBy,
        },
        mixedInstrumentSettings,
        userTier,
      );
    } catch (err) {
      console.error('Failed to print PDF:', err);
      setSnackbar({
        open: true,
        message: t.exportErrorPDF,
        severity: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  }, [
    score,
    effectiveLayoutConfig,
    noteNameStyle,
    userTier,
    mixedInstrumentSettings,
    t.generatingPDF,
    t.exportErrorPDF,
    t.coverPageArrangedBy,
    t.coverPageWordsBy,
  ]);

  const handleDownloadMIDI = useCallback(async () => {
    setIsExporting(true);
    setExportMessage(t.generatingMIDI);

    // Wait for the UI to render the backdrop
    await new Promise((resolve) => setTimeout(resolve, 200));

    try {
      const { MidiService } = await import('./services/MidiService');
      await MidiService.download(score);
    } catch (err) {
      console.error('Failed to export MIDI:', err);
      setSnackbar({
        open: true,
        message: t.exportErrorMIDI,
        severity: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  }, [score, t.generatingMIDI, t.exportErrorMIDI]);

  // Debug-only audio export for headless tooling (e.g. the marketing waterfall-video pipeline),
  // which needs the rendered audio but has no premium/logged-in user to satisfy the UI's
  // handleDownloadMP3 gate below. AudioExporter itself has no such gate — this just exposes it
  // directly, opt-in via an explicit URL param so it never affects a normal session.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('debugExportAudio') !== 'true') return;

    (window as unknown as Record<string, unknown>).__scorelabsDebugExportAudio = async () => {
      // Same duration computation AudioExporter uses internally — surfaced here too so callers
      // have one authoritative length for trimming both the audio and the separately-captured
      // video to match, instead of inferring it from wall-clock playback timing (which drifts).
      const durationProbe = new AudioPlayer();
      durationProbe.setPlaybackEngine(playbackEngine);
      durationProbe.setHumanization(expressive ? 1 : 0);
      await durationProbe.prepare(score, playbackSpeed);
      const durationSeconds = durationProbe.getTotalDuration();

      const { AudioExporter } = await import('./exporters/AudioExporter');
      const blob = await AudioExporter.exportMP3(score, playbackSpeed, {
        reverbLevel,
        playbackEngine,
        humanization: expressive ? 1 : 0,
      });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);

      return { base64: btoa(binary), mimeType: blob.type, durationSeconds };
    };
  }, [score, playbackSpeed, reverbLevel, playbackEngine, expressive]);

  const handleDownloadMP3 = useCallback(async () => {
    setIsExporting(true);
    setExportMessage(t.generatingMP3);

    // Wait for the UI to render the backdrop
    await new Promise((resolve) => setTimeout(resolve, 200));

    try {
      const { Mp3Service } = await import('./services/Mp3Service');
      await Mp3Service.download(score, playbackSpeed, {
        reverbLevel,
        playbackEngine,
        humanization: expressive ? 1 : 0,
      });
    } catch (err) {
      console.error('Failed to export MP3:', err);
      setSnackbar({
        open: true,
        message: t.exportErrorAudio,
        severity: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  }, [
    score,
    playbackSpeed,
    reverbLevel,
    playbackEngine,
    expressive,
    t.generatingMP3,
    t.exportErrorAudio,
  ]);

  const handleSave = useCallback(
    (overrideScore?: Score, options?: { quickEdit?: boolean }) => {
      flushNoteEntryBatch();
      const scoreToSave = overrideScore ?? score;
      const xml = MusicXMLExporter.export(scoreToSave);
      const savedJson = scoreToSave.withActiveViewId(activeViewId).withViewMode(viewMode).toJSON();

      if (scoreId) {
        void cacheScoreSnapshot(scoreId, savedJson, scoreToSave.title);
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine && scoreId) {
        void enqueueOfflineSave({
          scoreId,
          xml,
          json: savedJson,
          instrumentSettings: mixedInstrumentSettings,
          layoutConfig,
          quickEdit: options?.quickEdit,
        }).then(async () => {
          const pending = await listPendingOfflineSaves();
          setPendingOfflineCount(pending.length);
        });
        return;
      }

      if (window.parent !== window) {
        window.parent.postMessage(
          {
            type: 'SCORE_SAVE',
            // The token is not echoed back: the parent supplied it in the first place, and
            // this message goes to whoever is embedding us.
            xml: xml,
            json: savedJson,
            instrumentSettings: mixedInstrumentSettings,
            layoutConfig: layoutConfig,
            // A phone's quick edit: the host saves it even though the score opened read-only.
            ...(options?.quickEdit ? { quickEdit: true } : {}),
          },
          '*',
        );
      }
    },
    [score, scoreId, saveToken, mixedInstrumentSettings, layoutConfig, activeViewId, viewMode],
  );

  // Track online/offline connectivity and automatically flush queued offline saves on reconnect.
  useEffect(() => {
    void listPendingOfflineSaves().then((list) => setPendingOfflineCount(list.length));

    const handleOffline = () => setIsOnline(false);

    const handleOnline = () => {
      setIsOnline(true);
      void listPendingOfflineSaves().then(async (pending) => {
        if (pending.length === 0) return;
        let syncedAny = false;

        for (const item of pending) {
          if (item.scoreId === scoreId && window.parent !== window) {
            window.parent.postMessage(
              {
                type: 'SCORE_SAVE',
                xml: item.xml,
                json: item.json,
                instrumentSettings: item.instrumentSettings,
                layoutConfig: item.layoutConfig,
                ...(item.quickEdit ? { quickEdit: true } : {}),
              },
              '*',
            );
            await clearPendingOfflineSave(item.scoreId);
            syncedAny = true;
          }
        }

        const remaining = await listPendingOfflineSaves();
        setPendingOfflineCount(remaining.length);

        if (syncedAny) {
          setJustSyncedOffline(true);
          window.setTimeout(() => setJustSyncedOffline(false), 3500);
        }
      });
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [scoreId]);
  const saveHandler = isScoreLabs && !hideSave ? handleSave : undefined;

  // The host page owns the library, so it does the duplicating; this only hands over the
  // current content so the copy includes edits that are not saved yet.
  const handleDuplicateScore = useCallback(() => {
    if (!score || window.parent === window) return;

    window.parent.postMessage(
      {
        type: 'SCORE_DUPLICATE',
        json: score.withActiveViewId(activeViewId).withViewMode(viewMode).toJSON(),
      },
      '*',
    );
  }, [score, activeViewId, viewMode]);
  const duplicateHandler = isScoreLabs && !hideSave ? handleDuplicateScore : undefined;

  const handleSetShowSourcePdf = useCallback(
    (show: boolean) => {
      setShowSourcePdf(show);
      if (score && score.showOriginalPdf !== show) {
        const newScore = score.withShowOriginalPdf(show);
        handleUpdateScore(newScore);
        if (isScoreLabs) {
          handleSave(newScore);
        }
      }
    },
    [score, handleUpdateScore, isScoreLabs, handleSave],
  );

  // Clean up legacy orphaned autosaves in localStorage while preserving the active score's draft
  useEffect(() => {
    if (scoreId) {
      cleanupLegacyAutosaves(scoreId);
    }
  }, [scoreId]);

  // Debounced local draft auto-save after any edit (protects guest/temp sessions on reload/HMR)
  useEffect(() => {
    if (!isDirty || !scoreId || !score) return;
    const timer = window.setTimeout(() => {
      const draft = score.withActiveViewId(activeViewId).withViewMode(viewMode);
      saveScoreDraft(scoreId, draft.toJSON()).catch((err: unknown) => {
        console.warn('[AutoSave] Failed to save debounced draft:', err);
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isDirty, scoreId, score, activeViewId, viewMode]);

  // Periodic count-based backend/draft flush
  useEffect(() => {
    if (changeCount >= 10 && scoreId && score) {
      setChangeCount(0);
      setLsSaveCount((prev) => prev + 1);

      // Serialising the whole score is not part of showing the tenth edit: it waits for the
      // browser to be idle (a draft a moment later loses nothing; the unload path saves too).
      const draft = score.withActiveViewId(activeViewId).withViewMode(viewMode);

      const save = () => {
        saveScoreDraft(scoreId, draft.toJSON()).catch((err: unknown) => {
          console.warn('[AutoSave] Failed to save draft:', err);
        });
      };

      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(save, { timeout: 2000 });
      } else {
        window.setTimeout(save, 0);
      }
      console.log(`[AutoSave] Saved draft. LS save count: ${lsSaveCount + 1}`);
    }
  }, [changeCount, scoreId, score, lsSaveCount, activeViewId, viewMode]);

  useEffect(() => {
    if (lsSaveCount >= 10) {
      if (isScoreLabs && handleSave) {
        handleSave();
        setLsSaveCount(0);
        console.log('[AutoSave] LS save limit reached. Saved to backend.');
      } else {
        setLsSaveCount(0);
      }
    }
  }, [lsSaveCount, isScoreLabs, handleSave]);

  // History and save are owned here rather than by any one canvas, so that they
  // behave the same in the score, piano-roll and kids views. The score canvas
  // deliberately ignores these combinations (see RESERVED_KEY_STRINGS) — when
  // both layers handled them, a single Cmd+Z popped two entries off the history.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;

      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable
      ) {
        return;
      }

      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();

      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
          trackEditorAction('redo', 'keyboard_shortcut');
        } else {
          undo();
          trackEditorAction('undo', 'keyboard_shortcut');
        }
        setIsDirty(true);
      } else if (key === 'y') {
        e.preventDefault();
        redo();
        trackEditorAction('redo', 'keyboard_shortcut');
        setIsDirty(true);
      } else if (key === 's') {
        e.preventDefault();
        if (isScoreLabs) {
          handleSave();
          trackEditorAction('saveScore', 'keyboard_shortcut');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo, isScoreLabs, handleSave]);

  // Idle save logic: save to backend after 5 minutes of inactivity if dirty
  useEffect(() => {
    if (!isDirty) return;

    const IDLE_TIMEOUT = 5 * 60 * 1000; // 5 minutes
    const timer = setTimeout(() => {
      if (isScoreLabs && handleSave) {
        handleSave();
        console.log('[AutoSave] Idle timeout reached. Saved to backend.');
      }
    }, IDLE_TIMEOUT);

    return () => clearTimeout(timer);
  }, [isDirty, changeCount, isScoreLabs, handleSave]);

  // Save on tab close
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (isDirty && scoreId && score) {
        const json = score.withActiveViewId(activeViewId).withViewMode(viewMode).toJSON();
        saveScoreDraftSyncFallback(scoreId, json);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty, scoreId, score, activeViewId, viewMode]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'SCORE_SAVE_SUCCESS') {
        setIsDirty(false);
        if (scoreId) {
          clearScoreDraft(scoreId).catch(() => {});
        }
      } else if (event.data?.type === 'TOGGLE_EDIT_MODE') {
        setIsEditMode((prev) => !prev);
      } else if (event.data?.type === 'SET_EDIT_MODE') {
        if (event.data.mode === 'view') {
          setIsEditMode(false);
          setIsInsertMode(false);
          setIsEngraveMode(false);
        } else if (event.data.mode === 'create') {
          setIsEditMode(true);
          setIsInsertMode(false);
          setIsEngraveMode(false);
        } else if (event.data.mode === 'engrave') {
          setIsEditMode(true);
          setIsInsertMode(false);
          setIsEngraveMode(true);
        } else if (event.data.mode === 'insert') {
          setIsEditMode(true);
          setIsInsertMode(true);
          setIsEngraveMode(false);
        } else {
          setIsEditMode(!!event.data.isEditMode);
          if (event.data.isInsertMode !== undefined) {
            setIsInsertMode(!!event.data.isInsertMode);
          }
          if (event.data.isEngraveMode !== undefined) {
            setIsEngraveMode(!!event.data.isEngraveMode);
          }
        }
      } else if (event.data?.type === 'REQUEST_SAVE') {
        handleSave();
      } else if (event.data?.type === 'TOGGLE_VIEW_MODE') {
        setViewMode((prev) => (prev === ViewMode.Paginated ? ViewMode.Flow : ViewMode.Paginated));
      } else if (event.data?.type === 'TOGGLE_CONDUCTOR_STAGE') {
        setViewMode((prev) => (prev === ViewMode.Maestro ? ViewMode.Flow : ViewMode.Maestro));
        window.dispatchEvent(new CustomEvent('request-toggle-conductor-stage'));
      } else if (event.data?.type === 'SET_VIEW_MODE') {
        if (event.data.viewMode) {
          setViewMode(event.data.viewMode);
        }
      } else if (event.data?.type === 'REQUEST_TOGGLE_PLAY') {
        if (isPlaying) {
          handleStop();
        } else {
          handlePlay();
        }
      } else if (event.data?.type === 'REQUEST_PAUSE') {
        if (isPlaying) {
          handlePause();
        } else if (isPaused) {
          handlePlay();
        }
      } else if (event.data?.type === 'START_AUDIO_RECORDING') {
        audioPlayer.startRecordingAudio();
      } else if (event.data?.type === 'STOP_AUDIO_RECORDING') {
        audioPlayer.stopRecordingAudio().then((base64) => {
          window.parent.postMessage({ type: 'AUDIO_RECORDING_DATA', base64 }, '*');
        });
      } else if (event.data?.type === 'REQUEST_STOP') {
        handleStop();
      } else if (event.data?.type === 'SCORELABS_AUDIO_SESSION_RESUMED') {
        audioPlayer.unlockAudioContextSync();
      } else if (event.data?.type === 'REQUEST_EXPORT_PDF') {
        handleDownloadPDF();
      } else if (event.data?.type === 'REQUEST_EXPORT_MIDI') {
        handleDownloadMIDI();
      } else if (event.data?.type === 'REQUEST_EXPORT_MUSICXML') {
        handleDownloadMusicXML();
      } else if (event.data?.type === 'REQUEST_PRINT') {
        handlePrint();
      } else if (event.data?.type === 'REQUEST_OPEN_TRANSPOSE') {
        setTransposeOpen(true);
      } else if (event.data?.type === 'REQUEST_OPEN_INSTRUMENTS') {
        setInstrumentsOpen(true);
      } else if (event.data?.type === 'SET_SCORE_TYPE') {
        const scoreType = event.data.scoreType;

        if (scoreType === 'classic' || scoreType === 'chordChart') {
          setLayoutConfigState((prev) => {
            const next = { ...prev, scoreType };
            setScore((prevScore) => {
              return prevScore.withLayoutConfig(next);
            });
            return next;
          });
          setIsDirty(true);
        }
      } else if (event.data?.type === 'SET_THEME') {
        const theme = event.data.theme;

        if (theme === 'light' || theme === 'dark') {
          setThemeMode(theme);
        }
      } else if (event.data?.type === 'LOAD_MUSICXML') {
        const xml = event.data.xml;

        if (typeof xml === 'string' && xml.trim().length > 0) {
          handleStop();
          const encoded = new TextEncoder().encode(xml);
          new MusicXMLParser()
            .parseBinary(encoded.buffer)
            .then((parsed) => {
              setScore(Score.fromJSON(parsed));
              setIsDirty(false);
              if (window.parent !== window) {
                window.parent.postMessage({ type: 'SCORE_MUSICXML_LOADED' }, '*');
              }
            })
            .catch((err: unknown) => {
              console.error('Failed to parse MusicXML from parent message:', err);
              if (window.parent !== window) {
                window.parent.postMessage({ type: 'SCORE_LOAD_ERROR' }, '*');
              }
            });
        }
      } else if (event.data?.type === 'SCORELABS_PENCIL_UNDO') {
        undo();
      }
    };

    const handlePencilUndoEvent = () => undo();
    window.addEventListener('message', handleMessage);
    window.addEventListener('scorelabs:pencil-undo', handlePencilUndoEvent);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('scorelabs:pencil-undo', handlePencilUndoEvent);
    };
  }, [handleSave, isPlaying, isPaused, handlePlay, handlePause, handleStop, undo, setScore]);

  return (
    <LanguageProvider language={language} noteNameStyle={noteNameStyle}>
      <WorkspaceProvider>
        <ShortcutsProvider>
          <ThemeProvider theme={themeMode === 'light' ? lightTheme : darkTheme}>
            <CssBaseline />
            <Box
              sx={{
                // The visible screen: on a tablet `100vh` counts the browser bar's space too,
                // which pushed the palette's bottom off screen so it had nothing to scroll.
                height: '100vh',
                '@supports (height: 100dvh)': { height: '100dvh' },
                bgcolor: 'background.default',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
              }}
            >
              <SmallScreenNotice
                editableElsewhere={editableOnLargerScreen}
                isEditMode={isEditMode}
              />
              <Box
                sx={{
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  position: 'relative',
                }}
              >
                {quickEditsAllowed && !isEditMode && score.layoutConfig?.scoreType !== 'kids' && (
                  <PhoneQuickEdits
                    score={score}
                    onApply={(next) => {
                      setScore(next);
                      handleSave(next, { quickEdit: true });
                    }}
                  />
                )}
                {loadError && !isLoading ? (
                  <Box
                    sx={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'flex-start',
                      pt: { xs: 10, md: 16 },
                      px: 3,
                      textAlign: 'center',
                      gap: 1.5,
                      bgcolor: 'background.default',
                    }}
                  >
                    <Typography variant="h6" sx={{ fontWeight: 700, color: 'text.primary' }}>
                      {t.errorLoadingScore || "We couldn't load this score"}
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'text.secondary', maxWidth: 380 }}>
                      {t.errorLoadingScoreHint || 'Check your connection and try again.'}
                    </Typography>
                    <Button
                      variant="contained"
                      onClick={() => {
                        setIsLoading(true);
                        setLoadError(false);
                        setReloadToken((n) => n + 1);
                      }}
                      sx={{
                        mt: 1,
                        minHeight: 44,
                        px: 3,
                        textTransform: 'none',
                        fontWeight: 700,
                      }}
                    >
                      {t.tryAgain || 'Try again'}
                    </Button>
                  </Box>
                ) : score.layoutConfig?.scoreType === 'kids' ? (
                  <Suspense fallback={null}>
                    <KidsComposerCanvas
                      score={score}
                      onUpdateScore={handleUpdateScore}
                      onPlay={handlePlay}
                      onUndo={undo}
                      audioPlayer={audioPlayer}
                      isPlaying={isPlaying}
                    />
                  </Suspense>
                ) : viewMode === ViewMode.PianoRoll ? (
                  <Suspense fallback={null}>
                    <PianoRollCanvas score={score} playbackBeat={-1} />
                  </Suspense>
                ) : (
                  <ScoreCanvas
                    sourcePdfUrl={sourcePdfUrl}
                    sourceAudioUrl={sourceAudioUrl}
                    showSourcePdf={showSourcePdf}
                    onSetShowSourcePdf={handleSetShowSourcePdf}
                    humTrainingUploader={humTrainingUploader}
                    fillContainer={!!sourcePdfUrl && showSourcePdf}
                    isImportedPDF={isImportedPDF}
                    score={score}
                    assignment={assignment || undefined}
                    onTurnIn={handleTurnIn}
                    zoomLevel={zoomLevel}
                    initialConductorMode={
                      new URLSearchParams(window.location.search).get('mode') === 'conductor' ||
                      new URLSearchParams(window.location.search).get('conductor') === 'true'
                    }
                    onZoomIn={handleZoomIn}
                    onZoomOut={handleZoomOut}
                    onZoomChange={handleZoomChange}
                    onResetZoom={handleResetZoom}
                    onUndo={undo}
                    onRedo={redo}
                    canUndo={canUndo}
                    canRedo={canRedo}
                    historyStep={historyStep}
                    onTranspose={() => setTransposeOpen(true)}
                    onAbout={() => setAboutOpen(true)}
                    onInstruments={() => setInstrumentsOpen(true)}
                    onOpenMixer={() => setMixerOpen((prev) => !prev)}
                    onUpdateScore={handleUpdateScore}
                    onPlay={handlePlay}
                    onPause={handlePause}
                    onStop={handleStop}
                    onPageSetup={() => {
                      setScoreLayoutInitialTab(2);
                      setScoreLayoutOpen(true);
                    }}
                    onScoreLayout={() => {
                      setScoreLayoutInitialTab(0);
                      setScoreLayoutOpen(true);
                    }}
                    onDownloadMusicXML={handleDownloadMusicXML}
                    onDownloadPDF={handleDownloadPDF}
                    onDownloadMIDI={handleDownloadMIDI}
                    onDownloadMP3={handleDownloadMP3}
                    audioPlayer={audioPlayer}
                    isPlaying={isPlaying}
                    isPaused={isPaused}
                    layoutConfig={renderLayoutConfig}
                    visiblePartIndices={visiblePartIndices}
                    instrumentSettings={mixedInstrumentSettings}
                    onTogglePartVisibility={handleToggleVisibility}
                    onTogglePartMuted={handleTogglePartMuted}
                    onSelectOnlyPart={handleSelectOnlyPart}
                    views={score.getViews()}
                    activeViewId={activeViewId}
                    onSelectView={handleSelectView}
                    onEditViews={() => setViewsDialogOpen(true)}
                    showPlayButton={showPlayButton}
                    isMetronome={isMetronome}
                    onToggleMetronome={() => setIsMetronome((prev) => !prev)}
                    playbackSpeed={playbackSpeed}
                    onPlaybackSpeedChange={setPlaybackSpeed}
                    reverbLevel={reverbLevel}
                    onReverbLevelChange={setReverbLevel}
                    playbackEngine={playbackEngine}
                    onPlaybackEngineChange={setPlaybackEngine}
                    expressive={expressive}
                    onExpressiveChange={setExpressive}
                    loopRange={loopRange}
                    onLoopRangeChange={handleLoopRangeChange}
                    chordPlayback={chordPlayback}
                    onChordPlaybackChange={handleChordPlaybackChange}
                    onLoadSATBTemplate={handleLoadSATBTemplate}
                    initialEditMode={initialEditMode}
                    isEditMode={isEditMode}
                    onToggleEditMode={() => setIsEditMode((prev) => !prev)}
                    isInsertMode={isInsertMode}
                    onToggleInsertMode={setIsInsertMode}
                    isEngraveMode={isEngraveMode}
                    onToggleEngraveMode={(val) => {
                      const next = val ?? !isEngraveMode;
                      setIsEngraveMode(next);
                      if (next) setIsEditMode(true);
                    }}
                    initialLearningMode={initialLearningMode}
                    viewMode={viewMode}
                    onViewModeChange={setViewMode}
                    onSave={saveHandler}
                    onDuplicateScore={duplicateHandler}
                    canSave={isDirty}
                    userTier={userTier}
                    isLoading={isLoading}
                    scoreId={scoreId || undefined}
                    isPlaybackFinished={isPlaybackFinished}
                    onUpgrade={triggerUpgrade}
                    onInfill={(score, selection) => {
                      const [minM, maxM] = HarmonyService.resolveMeasureRange(
                        score,
                        selection.map((s) => s.measureIndex),
                      );
                      return HarmonyService.infill(score, minM, maxM);
                    }}
                    onChordify={async (score) => {
                      const { AnalysisService } = await import('./services/AnalysisService');
                      return AnalysisService.chordify(score, embedAuth?.jwtToken ?? null);
                    }}
                    theme={themeMode}
                    isAnnotationMode={isAnnotationMode}
                    isMarkupTask={isMarkupTask}
                    assignmentSettings={assignmentSettings}
                    changedMeasures={changedMeasures}
                    annotations={annotations}
                    onAddAnnotation={handleAddAnnotation}
                    reviewCallbacks={reviewCallbacks}
                    isAdmin={isAdmin}
                    collapsePalette={collapsePalette}
                    fitWidth={fitWidth}
                  />
                )}
              </Box>

              <TransposeDialog
                open={transposeOpen}
                onClose={() => setTransposeOpen(false)}
                onTranspose={handleTranspose}
                currentKeyFifths={score.keySignature.fifths}
              />

              <Suspense fallback={null}>
                {scoreLayoutOpen && (
                  <ScoreLayoutDialog
                    open={scoreLayoutOpen}
                    onClose={() => {
                      setPreviewLayoutConfig(null);
                      setScoreLayoutOpen(false);
                    }}
                    config={
                      layoutEditScope === 'score' && activeViewId !== SCORE_VIEW_ID
                        ? layoutConfig
                        : effectiveLayoutConfig
                    }
                    onSave={handleLayoutSave}
                    onPreview={setPreviewLayoutConfig}
                    initialTab={scoreLayoutInitialTab}
                    editScope={{
                      viewId: activeViewId,
                      viewName: activeViewName,
                      scope: activeViewId === SCORE_VIEW_ID ? 'score' : layoutEditScope,
                      onScopeChange: (scope) => {
                        setLayoutEditScope(scope);
                        setPreviewLayoutConfig(null);
                      },
                      noteSizeMode: activeNoteSizeMode,
                      onNoteSizeModeChange: handleNoteSizeModeChange,
                      onResetView: () => {
                        handleResetView(activeViewId);
                        setPreviewLayoutConfig(null);
                      },
                      hasOverrides: viewHasOverrides(activeView),
                    }}
                  />
                )}

                {viewsDialogOpen && (
                  <ScoreViewsDialog
                    open={viewsDialogOpen}
                    onClose={() => setViewsDialogOpen(false)}
                    score={score}
                    activeViewId={activeViewId}
                    onSaveGroups={handleSaveGroups}
                    onSelectView={handleSelectView}
                  />
                )}

                {mixerOpen && (
                  <MixerDialog
                    open={mixerOpen}
                    onClose={() => setMixerOpen(false)}
                    score={score}
                    onChannelChange={handleMixerChannelChange}
                    onSolo={handleSoloPart}
                    onMasterChange={handleMixerMasterChange}
                    onReset={handleResetMix}
                    isPlaying={isPlaying}
                    onPlay={() => handlePlay(audioPlayer.getLastStartMeasure())}
                    onPause={handlePause}
                    onStop={handleStop}
                    getMasterAnalyser={() => audioPlayer.getMasterAnalyser()}
                    loopRange={loopRange}
                    onLoopRangeChange={handleLoopRangeChange}
                    chordPlayback={chordPlayback}
                    onChordPlaybackChange={handleChordPlaybackChange}
                  />
                )}

                {instrumentsOpen && (
                  <InstrumentsDialog
                    open={instrumentsOpen}
                    onClose={() => setInstrumentsOpen(false)}
                    score={score}
                    instrumentSettings={mixedInstrumentSettings}
                    onToggleVisibility={handleToggleVisibility}
                    onVolumeChange={handleVolumeChange}
                    onStaffChange={handleStaffChange}
                    onStaffSizeChange={handleStaffSizeChange}
                    onStaffGroupsChange={handleStaffGroupsChange}
                    onOpenTuning={(partIndex, staffIndex) =>
                      setTuningTarget({ partIndex, staffIndex })
                    }
                    onNotationModeChange={handleNotationModeChange}
                    onInstrumentChange={handleInstrumentChange}
                    onAddInstrument={handleAddInstrument}
                    onDeleteInstrument={handleDeleteInstrument}
                    onReorderInstruments={handleReorderInstruments}
                    onRenamePart={handleRenamePart}
                    onRenameAbbreviation={handleRenameAbbreviation}
                    layoutConfig={layoutConfig}
                    setLayoutConfig={setLayoutConfig}
                    isEditMode={isEditMode}
                    onSave={saveHandler}
                    canSave={isDirty}
                    userTier={userTier}
                    onUpgrade={triggerUpgrade}
                  />
                )}

                {tuningTarget && tuningStaff && (
                  <TuningDialog
                    open
                    onClose={() => setTuningTarget(null)}
                    currentStrings={tuningStaff.getTuning().strings}
                    currentCapo={tuningStaff.capo ?? 0}
                    onSave={(strings, capo) => {
                      handleStaffChange(tuningTarget.partIndex, tuningTarget.staffIndex, {
                        tuning: strings.map((midiNumber) => ({ midiNumber })),
                        capo,
                      });
                    }}
                  />
                )}

                {chordSheetOpen && (
                  <ChordSheetDialog
                    open={chordSheetOpen}
                    onClose={() => setChordSheetOpen(false)}
                    onImport={(imported) => {
                      setScore(imported);
                      setIsDirty(true);
                    }}
                  />
                )}

                {aboutOpen && <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />}

                {pdfExportOpen && (
                  <PdfExportDialog
                    open={pdfExportOpen}
                    onClose={() => setPdfExportOpen(false)}
                    score={score}
                    activeViewId={activeViewId}
                    onExport={handleExecutePdfExport}
                  />
                )}
              </Suspense>

              <PremiumUpgradeDialog
                open={upgradeOpen}
                onClose={() => setUpgradeOpen(false)}
                feature={upgradeFeature}
              />
              <LoadingScreen
                open={isExporting}
                message={exportMessage}
                showLogo
                waitingMessages={t.waitingMessages}
              />
              <TurnInConfirmDialog
                open={isTurnInConfirmOpen}
                onClose={() => setIsTurnInConfirmOpen(false)}
                onConfirm={submitTurnIn}
                unchanged={
                  !isPracticeOnly &&
                  assignment?.has_edits !== undefined &&
                  !assignment?.has_edits &&
                  !isDirty &&
                  changeCount === 0
                }
              />
              {(!isOnline || pendingOfflineCount > 0 || justSyncedOffline) && (
                <Chip
                  icon={
                    !isOnline || pendingOfflineCount > 0 ? (
                      <CloudOff fontSize="small" />
                    ) : (
                      <CloudDone fontSize="small" />
                    )
                  }
                  label={
                    !isOnline
                      ? pendingOfflineCount > 0
                        ? t.offlinePendingSync.replace('{{count}}', String(pendingOfflineCount))
                        : t.offlineModeBanner
                      : pendingOfflineCount > 0
                        ? t.offlinePendingSync.replace('{{count}}', String(pendingOfflineCount))
                        : t.offlineSynced
                  }
                  size="small"
                  color={!isOnline || pendingOfflineCount > 0 ? 'warning' : 'success'}
                  sx={{
                    position: 'fixed',
                    bottom: 16,
                    left: 16,
                    zIndex: 1300,
                    fontWeight: 600,
                    boxShadow: 3,
                    pointerEvents: 'none',
                  }}
                />
              )}
              <Snackbar
                open={snackbar.open}
                autoHideDuration={6000}
                onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
              >
                <Alert
                  onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
                  severity={snackbar.severity}
                  variant="filled"
                  sx={{ width: '100%', borderRadius: '8px', fontWeight: 600 }}
                >
                  {snackbar.message}
                </Alert>
              </Snackbar>
              {!isLocalOrCapacitorOrigin && <Analytics />}
            </Box>
          </ThemeProvider>
        </ShortcutsProvider>
      </WorkspaceProvider>
    </LanguageProvider>
  );
}
