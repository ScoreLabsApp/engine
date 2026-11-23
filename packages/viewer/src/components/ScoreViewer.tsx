import {
  Box,
  CircularProgress,
  CssBaseline,
  ThemeProvider,
  Typography,
  createTheme,
} from '@mui/material';
import { MusicXMLImportOptions } from '@scorelabs/core';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AudioPlayer } from '../../audio/AudioPlayer';
import { GuitarProParser } from '../../importers/GuitarProParser';
import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { Score, ScoreJSON } from '../../models/Score';
import { Language, LanguageProvider } from '../contexts/LanguageContext';
import { ShortcutsProvider } from '../contexts/ShortcutsContext';
import { COOKIE_SESSION, apiAuthInit } from '../utils/embedAuth';
import { MenuBar } from './MenuBar';
import { MountWhileOpen } from './MountWhileOpen';
import { MusicXMLImportDialog } from './MusicXMLImportDialog';
import { ScoreCanvas } from './ScoreCanvas';
import { ShortcutsDialog } from './ShortcutsDialog';
import { TurnInConfirmDialog } from './TurnInConfirmDialog';

export interface ScoreViewerProps {
  scoreUrl: string;
  theme?: 'light' | 'dark';
  language?: Language;
  onLoad?: () => void;
  onError?: (error: Error) => void;
  isImportedPDF?: boolean;
  collapsePalette?: boolean;
}

const lightTheme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#2e934a' },
    background: { default: '#ffffff', paper: '#ffffff' },
  },
  typography: { fontFamily: '"Outfit", "Plus Jakarta Sans", "Roboto", sans-serif' },
});

const darkTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: '#2e934a' },
    background: { default: '#0f172a', paper: '#1e293b' },
  },
  typography: { fontFamily: '"Outfit", "Plus Jakarta Sans", "Roboto", sans-serif' },
});

export interface AssignmentMetadata {
  submission_uuid: string;
  submission_status: string;
  assignment_uuid: string;
  assignment_title: string;
  instructions?: string | null;
  settings?: string | null;
}

export function ScoreViewer({
  scoreUrl,
  theme = 'light',
  language = 'en',
  onLoad,
  onError,
  isImportedPDF = false,
  collapsePalette = true,
}: ScoreViewerProps): React.JSX.Element | null {
  const [assignment, setAssignment] = useState<AssignmentMetadata | null>(null);
  const [score, setScore] = useState<Score | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [internalLanguage, setInternalLanguage] = useState<Language>(language);

  useEffect(() => {
    setInternalLanguage(language);
  }, [language]);

  const [zoomLevel, setZoomLevel] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPlaybackFinished, setIsPlaybackFinished] = useState(false);
  const [isShortcutsDialogOpen, setIsShortcutsDialogOpen] = useState(false);

  const audioPlayer = useMemo(() => new AudioPlayer(), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);

    async function fetchScore(): Promise<void> {
      try {
        const res = await fetch(scoreUrl);
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);

        const contentType = res.headers.get('content-type') || '';

        if (contentType.includes('text/html')) {
          throw new Error('Received HTML instead of score data. File probably not found.');
        }

        let newScore: Score;

        if (contentType.includes('application/json') || scoreUrl.split('?')[0].endsWith('.json')) {
          const data = (await res.json()) as { score?: ScoreJSON; assignment?: AssignmentMetadata };
          const scoreData = data.score ? data.score : (data as unknown as ScoreJSON);
          newScore = Score.fromJSON(scoreData);
          if (data.assignment) {
            setAssignment(data.assignment);
          }
        } else {
          const buffer = await res.arrayBuffer();
          const isGuitarPro = GuitarProParser.isGuitarProFile(scoreUrl.split('?')[0]);
          const parsedData = isGuitarPro
            ? await new GuitarProParser().parseBinary(buffer)
            : await new MusicXMLParser().parseBinary(buffer);
          let parsedScore = (Score.fromJSON(parsedData) as Score).withAutoBeam() as Score;
          parsedScore = Score.autoFitNoteSize(parsedScore) as Score;

          newScore = Score.checkAutoCoverPage(parsedScore) as Score;
        }

        if (active) {
          setScore(newScore);
          setLoading(false);
          if (onLoad) onLoad();
          // Notify parent that the score is loaded and ready
          window.parent.postMessage({ type: 'SCORE_VIEWER_READY' }, '*');
        }
      } catch (err: unknown) {
        if (active) {
          const errorMsg = err instanceof Error ? err.message : String(err);
          setErrorMsg(errorMsg || 'Failed to load score');
          setLoading(false);
          if (onError) onError(err instanceof Error ? err : new Error(errorMsg));
        }
      }
    }

    if (scoreUrl) {
      fetchScore();
    } else {
      setLoading(false);
    }

    return () => {
      active = false;
    };
  }, [scoreUrl, onLoad, onError]);

  const handleZoomIn = (): void => setZoomLevel((z) => Math.min(3, z + 0.1));
  const handleZoomOut = (): void => setZoomLevel((z) => Math.max(0.1, z - 0.1));
  const handleZoomChange = (level: number): void => setZoomLevel(Math.max(0.1, Math.min(3, level)));
  const handleResetZoom = (): void => setZoomLevel(1);

  const handlePlay = async (startMeasure?: number) => {
    if (!score) return;
    audioPlayer.init();
    audioPlayer.resumeSync();
    setIsPlaying(true);
    setIsPlaybackFinished(false);
    try {
      const measureToPlay = typeof startMeasure === 'number' ? startMeasure : 0;
      await audioPlayer.play(score, measureToPlay, false, 100);
      setIsPlaying(false);
      setIsPlaybackFinished(true);
    } catch (err) {
      console.error('Playback fail', err);
      setIsPlaying(false);
    }
  };

  const handleStop = () => {
    audioPlayer.stop();
    setIsPlaying(false);
  };

  const assignmentSettings = useMemo(() => {
    if (!assignment?.settings) return {};
    try {
      return JSON.parse(assignment.settings) as Record<string, unknown>;
    } catch {
      return {};
    }
  }, [assignment?.settings]);

  const submitTurnIn = useCallback(async () => {
    if (assignment?.submission_uuid) {
      try {
        const apiBase = scoreUrl.includes('/api/') ? scoreUrl.split('/api/')[0] + '/api' : '/api';
        const res = await fetch(
          `${apiBase}/schools/submissions/${assignment.submission_uuid}/submit`,
          {
            method: 'POST',
            // The host page's session: its token where it holds one, else the API's cookie.
            ...apiAuthInit(localStorage.getItem('accessToken') || COOKIE_SESSION),
          },
        );

        if (res.ok) {
          window.location.reload(); // Refresh to lock score
        } else {
          const err = await res.json().catch(() => ({}));
          console.error('Submission failed:', err.error || res.statusText);
        }
      } catch (err) {
        console.error('Failed to turn in assignment', err);
      }
    }
  }, [assignment?.submission_uuid, scoreUrl]);

  // Turning in locks the score, so every Turn In asks first.
  const [isTurnInConfirmOpen, setIsTurnInConfirmOpen] = useState(false);
  const handleTurnIn = useCallback(async () => setIsTurnInConfirmOpen(true), []);

  useEffect(() => {
    if (assignment) {
      window.parent.postMessage({ type: 'ASSIGNMENT_STATUS', assignment }, '*');
    }
  }, [assignment]);

  useEffect(() => {
    const handleMessage = (e: MessageEvent) => {
      if (e.data?.type === 'REQUEST_TURN_IN') {
        handleTurnIn();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [assignment?.submission_uuid, scoreUrl, handleTurnIn]);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [isImportOptionsOpen, setIsImportOptionsOpen] = useState(false);

  const handleOpenFile = (file: File) => {
    const lowerName = file.name.toLowerCase();

    if (
      lowerName.endsWith('.xml') ||
      lowerName.endsWith('.musicxml') ||
      lowerName.endsWith('.mxl')
    ) {
      setPendingFile(file);
      setIsImportOptionsOpen(true);
      return;
    }

    // For GuitarPro or JSON or other formats, parse directly
    file.arrayBuffer().then(async (buffer) => {
      try {
        const isGuitarPro = GuitarProParser.isGuitarProFile(file.name);
        const parsedData = isGuitarPro
          ? await new GuitarProParser().parseBinary(buffer)
          : JSON.parse(new TextDecoder().decode(buffer));
        let parsedScore = (Score.fromJSON(parsedData) as Score).withAutoBeam() as Score;
        parsedScore = Score.autoFitNoteSize(parsedScore) as Score;
        setScore(Score.checkAutoCoverPage(parsedScore) as Score);
      } catch (err) {
        console.error('Failed to parse file:', err);
      }
    });
  };

  const handleConfirmImport = async (options: MusicXMLImportOptions) => {
    if (!pendingFile) return;
    try {
      const buffer = await pendingFile.arrayBuffer();
      const parsedScore = await Score.fromMusicXMLBinary(buffer, options);
      setScore(parsedScore);
    } catch (err) {
      console.error('Failed to import MusicXML:', err);
    } finally {
      setIsImportOptionsOpen(false);
      setPendingFile(null);
    }
  };

  const handleCancelImport = () => {
    setIsImportOptionsOpen(false);
    setPendingFile(null);
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4, height: '100%' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (errorMsg) {
    return (
      <Box sx={{ p: 4, textAlign: 'center', height: '100%', color: 'error.main' }}>
        <Typography>Error: {errorMsg}</Typography>
      </Box>
    );
  }

  if (!score) return null;

  return (
    <LanguageProvider language={internalLanguage}>
      <ThemeProvider theme={theme === 'dark' ? darkTheme : lightTheme}>
        <ShortcutsProvider>
          <CssBaseline />
          <Box
            sx={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
          >
            <MenuBar
              onOpenFile={handleOpenFile}
              onOpenChordSheet={() =>
                window.dispatchEvent(new CustomEvent('request-open-chord-sheet'))
              }
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onResetZoom={handleResetZoom}
              onTranspose={() => {}}
              onAbout={() => {}}
              onShortcuts={() => setIsShortcutsDialogOpen(true)}
              onKeySignature={() =>
                window.dispatchEvent(new CustomEvent('request-open-key-signature'))
              }
              onTimeSignature={() =>
                window.dispatchEvent(new CustomEvent('request-open-time-signature'))
              }
              scoreType={score.layoutConfig?.scoreType}
            />
            <MusicXMLImportDialog
              open={isImportOptionsOpen}
              fileName={pendingFile?.name}
              onConfirm={handleConfirmImport}
              onCancel={handleCancelImport}
            />
            <ScoreCanvas
              score={score}
              isImportedPDF={isImportedPDF}
              zoomLevel={zoomLevel}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onZoomChange={handleZoomChange}
              onResetZoom={handleResetZoom}
              onPlay={!isPlaying ? handlePlay : undefined}
              onStop={isPlaying ? handleStop : undefined}
              isPlaying={isPlaying}
              isPlaybackFinished={isPlaybackFinished}
              audioPlayer={audioPlayer}
              layoutConfig={{ ...DEFAULT_LAYOUT_CONFIG, ...(score.layoutConfig || {}) }}
              theme={theme}
              onTranspose={() => {}}
              onAbout={() => {}}
              assignment={assignment}
              assignmentSettings={assignmentSettings}
              onSave={() => {
                // Redirect or handle save
                window.parent.postMessage({ type: 'SCORE_SAVE' }, '*');
              }}
              onLanguageChange={(lang) => {
                setInternalLanguage(lang);
                // Notify parent if embedded
                window.parent.postMessage({ type: 'LANGUAGE_CHANGE', language: lang }, '*');
              }}
              onTurnIn={handleTurnIn}
              collapsePalette={collapsePalette}
            />
            <MountWhileOpen open={!!isShortcutsDialogOpen}>
              <ShortcutsDialog
                open={isShortcutsDialogOpen}
                onClose={() => setIsShortcutsDialogOpen(false)}
              />
            </MountWhileOpen>
            <TurnInConfirmDialog
              open={isTurnInConfirmOpen}
              onClose={() => setIsTurnInConfirmOpen(false)}
              onConfirm={submitTurnIn}
            />
          </Box>
        </ShortcutsProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}
