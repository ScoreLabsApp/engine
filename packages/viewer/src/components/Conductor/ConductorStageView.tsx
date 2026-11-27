import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { Close } from '@mui/icons-material';
import { Box, CircularProgress, IconButton, Typography, useMediaQuery } from '@mui/material';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { AudioPlayer } from '../../../audio/AudioPlayer';
import { LayoutConfig } from '../../../layouts';
import {
  EMPTY_STAGE_LAYOUT,
  Score,
  StageLayoutJSON,
  withStagePosition,
  withStageVenue,
} from '../../../models';
import { InstrumentFamily } from '../../../models/types';
import { useTranslation } from '../../contexts/LanguageContext';
import { trackViewerEvent } from '../../services/analytics';
import { StripScoreCue, StripScoreView } from '../StripScoreView';
import { BatonOverlay } from './BatonOverlay';
import { ConductorCameraIntro } from './ConductorCameraIntro';
import { CountInOverlay } from './CountInOverlay';
import { MaestroTopBar } from './MaestroTopBar';
import { OrchestraStage, SeatChange } from './OrchestraStage';
import { StageArrangeBar } from './StageArrangeBar';
import { FinishCard, ListenPrompt, ModeCard } from './StageCards';
import { StageMenu } from './StageMenu';
import { StripZoomControls } from './StripZoomControls';
import {
  StageMode,
  StageView,
  StripZoom,
  hasSeenCameraIntro,
  hasSeenModeCard,
  rememberModeCard,
  rememberStageMode,
  rememberStageView,
  rememberStripZoom,
  savedStageMode,
  savedStageView,
  savedStripZoom,
} from './conductorPrefs';
import {
  addBeatInterval,
  beatsSpanned,
  countInBeats,
  judgeStrike,
  nearestBeat,
  speedForBeat,
  startingBar,
  steadyBeatMs,
} from './conductorTiming';
import { mapScoreToSections } from './orchestraMapping';
import { DEFAULT_VENUE, VenueId, playableVenue, venueFromStage } from './venues';
import { supportsWebGL } from './webgl';

type CameraErrorKind = 'permission' | 'notFound' | 'inUse' | 'model' | 'unknown';

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.33/wasm';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-assets/hand_landmarker.task';

/** Count-in taps further apart than this are a fresh start, not a slow tempo. */
const COUNT_IN_GIVE_UP_MS = 2000;
/** Roughly how long the audio takes to start after being asked. */
const START_LATENCY_MS = 40;

/**
 * When a beat really happened: a real key press or tap carries its own time, which can be a few
 * hundred ms before the page gets round to it while the music is starting. Anything else (the
 * camera, a scripted event) is timed now.
 */
function strikeTime(event?: Event): number {
  const now = performance.now();
  const at = event?.isTrusted ? event.timeStamp : undefined;
  return at !== undefined && at <= now && now - at < 1000 ? at : now;
}

/**
 * How long after the count-in asks the music to start a beat still belongs to the music, while
 * the page catches up with it having started.
 */
const START_GRACE_MS = 3000;

/** The loudest a section can be turned up on the stage, as a share of its written level. */
const MAX_SECTION_VOLUME = 200;

/** The smallest tempo change (percent) worth retiming the performance for. */
const MIN_SPEED_CHANGE = 3;

/** Louder or softer than written, as the marking a player would read; null when as written. */
function dynamicMarking(volumePercent: number): string | null {
  if (volumePercent === 100) return null;
  if (volumePercent >= 125) return 'ff';
  if (volumePercent > 100) return 'f';
  if (volumePercent <= 60) return 'pp';
  return volumePercent <= 80 ? 'p' : 'mp';
}

interface HandLandmark {
  x: number;
  y: number;
  z?: number;
}

interface HandCategory {
  categoryName?: string;
  displayName?: string;
}

interface HandDetectionResult {
  landmarks?: HandLandmark[][];
  handedness?: HandCategory[][];
}

export interface ConductorStageViewProps {
  score: Score;
  audioPlayer?: AudioPlayer | null;
  currentTime: number;
  isPlaying: boolean;
  onPlayPause: () => void;
  onClose: () => void;
  layoutConfig?: Partial<LayoutConfig>;
  visiblePartIndices?: number[];
  /** Ignored: the stage is a dark hall whatever the editor's theme. Kept for callers. */
  theme?: 'light' | 'dark';
  onPlaybackSpeedChange?: (speed: number) => void;
  playbackSpeed?: number;
  /** Seating arranged by hand, saved with the score. */
  stageLayout?: StageLayoutJSON;
  /** Saves a new seating or hall; without it the stage can't be rearranged (a read-only score). */
  onStageLayoutChange?: (layout: StageLayoutJSON) => void;
  /** The user has Premium (or School): every hall is open to them. */
  hasPremium?: boolean;
  /** A Premium-only hall was picked without Premium; the host shows its upgrade prompt. */
  onRequestPremium?: (feature: string) => void;
}

export function ConductorStageView({
  score,
  audioPlayer,
  currentTime,
  isPlaying,
  onPlayPause,
  onClose,
  layoutConfig,
  visiblePartIndices,
  onPlaybackSpeedChange,
  playbackSpeed,
  stageLayout = EMPTY_STAGE_LAYOUT,
  onStageLayoutChange,
  hasPremium = false,
  onRequestPremium,
}: ConductorStageViewProps): React.JSX.Element {
  // Conducting retempos the performance; put the speed back as it was when the stage closes.
  const [entrySpeed] = useState(playbackSpeed);
  const speedChangeRef = useRef(onPlaybackSpeedChange);
  speedChangeRef.current = onPlaybackSpeedChange;
  useEffect(() => {
    return () => {
      if (entrySpeed !== undefined) speedChangeRef.current?.(entrySpeed);
    };
  }, [entrySpeed]);

  // Conduct (you beat time, the orchestra follows) or Listen (it plays the score as written).
  const [mode, setMode] = useState<StageMode>(savedStageMode);
  const conducting = mode === 'conduct';
  // Each mode explains itself the first time; Help shows the card again.
  const [card, setCard] = useState<StageMode | null>(() => (hasSeenModeCard(mode) ? null : mode));
  const [finished, setFinished] = useState(false);
  // Every beat you give swings the baton; whether it landed with the music colours its tip.
  const [strikes, setStrikes] = useState(0);
  const [lastOnBeat, setLastOnBeat] = useState<boolean | null>(null);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [activeCueSectionId, setActiveCueSectionId] = useState<string | null>(null);
  const [conductedBpm, setConductedBpm] = useState<number | null>(null);
  const lastBeatTimeRef = useRef<number>(0);
  // Recent beat lengths (ms); the conducted tempo is taken from these, not from one gap.
  const beatHistoryRef = useRef<number[]>([]);
  // Taps while paused: one bar counted in sets the opening tempo before the music starts.
  const countInRef = useRef<{ taps: number[]; timer: ReturnType<typeof setTimeout> | null }>({
    taps: [],
    timer: null,
  });
  const [countIn, setCountIn] = useState<{ count: number; of: number } | null>(null);
  /** How far the last strike landed from its beat, in ms; negative is early. */
  const [lastOffsetMs, setLastOffsetMs] = useState<number | null>(null);

  // Stage container reference
  const stageContainerRef = useRef<HTMLDivElement>(null);

  // Arranging the seating: the stage stops conducting while musicians are being moved.
  const [arranging, setArranging] = useState(false);
  const arrangingRef = useRef(arranging);
  arrangingRef.current = arranging;

  // Dynamic expression volume
  const [volumePercent, setVolumePercent] = useState<number>(100);

  // Webcam vision gesture controls
  const [isWebcamActive, setIsWebcamActive] = useState<boolean>(false);
  const [webcamStatus, setWebcamStatus] = useState<
    'idle' | 'loading' | 'tracking' | 'no-hands' | 'error'
  >('idle');
  const [loadingStep, setLoadingStep] = useState<'camera' | 'model'>('camera');
  const [cameraError, setCameraError] = useState<CameraErrorKind | null>(null);
  const { t } = useTranslation();
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const webcamRafRef = useRef<number | null>(null);
  const lastIctusPosRef = useRef<number | null>(null);
  const lastIctusVelRef = useRef<number>(0);
  const lastIctusTimeRef = useRef<number>(0);
  const lastVideoTimestampRef = useRef<number>(-1);

  // Each section's own volume, set on the stage: pick a section, then W/S. It holds for the
  // whole performance and is put back as it was when the stage closes.
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [sectionVolumes, setSectionVolumes] = useState<Record<string, number>>({});
  const sections = useMemo(() => mapScoreToSections(score), [score]);
  const selectedSection = sections.find((sec) => sec.id === selectedSectionId) ?? null;

  useEffect(() => {
    if (!audioPlayer) return;
    // As the host's mixer left them, to put back on the way out.
    const saved = new Map(
      [...audioPlayer.getPartSettings()].map(([idx, mix]) => [idx, mix.volume] as const),
    );
    return () => saved.forEach((volume, idx) => audioPlayer.setPartVolume(idx, volume));
  }, [audioPlayer]);

  useEffect(() => {
    if (!audioPlayer) return;
    for (const sec of sections) {
      const volume = sectionVolumes[sec.id];
      if (volume !== undefined)
        sec.partIndices.forEach((idx) => audioPlayer.setPartVolume(idx, volume));
    }
  }, [audioPlayer, sections, sectionVolumes]);

  // Sections turned up or down this visit, so the event goes once per section, not per key.
  const adjustedSectionsRef = useRef(new Set<string>());
  const adjustSectionVolume = useCallback((sectionId: string, delta: number) => {
    if (!adjustedSectionsRef.current.has(sectionId)) {
      adjustedSectionsRef.current.add(sectionId);
      trackViewerEvent('maestro_section_volume', { direction: delta > 0 ? 'up' : 'down' });
    }
    setSectionVolumes((prev) => {
      const next = Math.max(0, Math.min(MAX_SECTION_VOLUME, (prev[sectionId] ?? 100) + delta));
      return { ...prev, [sectionId]: next };
    });
  }, []);

  // 1. Spatial Audio Stereo Panning per orchestra section
  useEffect(() => {
    if (!audioPlayer) return;

    // Snapshot existing part settings so they can be restored upon exit
    const savedSettings = new Map(audioPlayer.getPartSettings());
    const sections = mapScoreToSections(score);

    // Pan each part stereo channel according to its physical x position on stage
    sections.forEach((sec) => {
      // sec.xPercent: 0 (stage left) to 100 (stage right); 50 is center podium
      // Convert to stereo pan range: -85 (hard left) to +85 (hard right)
      const pan = Math.round(Math.max(-85, Math.min(85, (sec.xPercent - 50) * 1.6)));
      sec.partIndices.forEach((pIdx) => {
        audioPlayer.setPartPan(pIdx, pan);
      });
    });

    return () => {
      // Restore previous panning settings upon exit
      savedSettings.forEach((settings, pIdx) => {
        audioPlayer.setPartPan(pIdx, settings.pan);
      });
    };
  }, [audioPlayer, score]);

  // Adjust master dynamic expression volume
  const adjustVolume = useCallback(
    (delta: number) => {
      setVolumePercent((prev) => {
        const next = Math.max(30, Math.min(140, prev + delta));
        audioPlayer?.setMasterVolume(next);
        return next;
      });
    },
    [audioPlayer],
  );

  // Compute Cues from TrackedNotes (detect entrances after >= 2 measures of silence)
  const cues: StripScoreCue[] = useMemo(() => {
    if (!audioPlayer) return [];
    const timings = audioPlayer.getMeasureTimings();
    if (timings.length === 0) return [];

    const tracked = audioPlayer.getTrackedNotes();
    const result: StripScoreCue[] = [];
    const partsCount = score.parts.length;

    // Track active sound per part per measure
    const partActiveInMeasure: boolean[][] = Array.from({ length: partsCount }, () =>
      Array(timings.length).fill(false),
    );

    tracked.forEach((n) => {
      if (n.partIndex < partsCount) {
        timings.forEach((t, mIdx) => {
          if (
            n.startTimeSec < t.startTime + t.duration &&
            n.startTimeSec + n.durationMs / 1000 > t.startTime
          ) {
            partActiveInMeasure[n.partIndex][mIdx] = true;
          }
        });
      }
    });

    // An entrance cue happens if a part was silent for >= 2 measures and then plays
    score.parts.forEach((p, pIdx) => {
      let silentStreak = 0;

      for (let m = 0; m < timings.length; m++) {
        if (!partActiveInMeasure[pIdx][m]) {
          silentStreak++;
        } else {
          if (silentStreak >= 2) {
            result.push({
              measureIndex: m,
              sectionName: p.name || `Part ${pIdx + 1}`,
              partIndex: pIdx,
              color:
                p.instrument?.family === InstrumentFamily.Brass
                  ? '#f97316'
                  : p.instrument?.family === InstrumentFamily.Woodwind
                    ? '#10b981'
                    : p.instrument?.family === InstrumentFamily.Percussion
                      ? '#ef4444'
                      : '#f59e0b',
            });
          }
          silentStreak = 0;
        }
      }
    });

    return result;
  }, [audioPlayer, score]);

  const lastCueMeasureRef = useRef<number>(-1);

  // Monitor upcoming cues (only recalculates when measure index changes)
  useEffect(() => {
    if (!audioPlayer) return;
    const timings = audioPlayer.getMeasureTimings();
    if (timings.length === 0) return;

    // Current active measure
    const currentTiming = timings.find(
      (t) => currentTime >= t.startTime && currentTime < t.startTime + t.duration,
    );
    if (!currentTiming) return;

    const currentMIdx = currentTiming.measureIndex;
    if (currentMIdx === lastCueMeasureRef.current) return;
    lastCueMeasureRef.current = currentMIdx;

    // Look 1-2 measures ahead for an upcoming cue
    const nextCue = cues.find(
      (c) => c.measureIndex === currentMIdx + 1 || c.measureIndex === currentMIdx,
    );
    const pIdx = nextCue
      ? nextCue.partIndex !== undefined
        ? nextCue.partIndex
        : score.parts.findIndex((p) => p.name === nextCue.sectionName)
      : -1;
    const nextSectionId = pIdx >= 0 ? `section-${pIdx}-${score.parts[pIdx]?.id}` : null;

    // Cues are for conducting; listening, the sections just come in.
    setActiveCueSectionId(conducting ? nextSectionId : null);
  }, [currentTime, audioPlayer, cues, score, conducting]);

  // The end of the piece.
  useEffect(() => {
    if (!audioPlayer || !isPlaying) return;
    const total = audioPlayer.getTotalDuration();

    if (total > 0 && currentTime >= total - 0.5) {
      setFinished(true);
      onPlayPause();
      trackViewerEvent('maestro_finish', { mode });
    }
  }, [currentTime, isPlaying, audioPlayer, onPlayPause, mode]);

  useEffect(() => {
    trackViewerEvent('maestro_open', { part_count: score.parts.length });
    // Once per visit to the stage, not per score edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const beatsAt = useCallback(
    (measureIndex: number) => {
      const ts =
        typeof score.getTimeSignatureAt === 'function'
          ? score.getTimeSignatureAt(measureIndex)
          : score.timeSignature;
      return ts?.beats || 4;
    },
    [score],
  );

  const onPlayPauseRef = useRef(onPlayPause);
  onPlayPauseRef.current = onPlayPause;

  // A pause forgets the conducted tempo and the last verdict; the next start counts in afresh.
  useEffect(() => {
    if (isPlaying) return;
    beatHistoryRef.current = [];
    lastBeatTimeRef.current = 0;
    setConductedBpm(null);
    setLastOnBeat(null);
    setLastOffsetMs(null);
  }, [isPlaying]);

  // Playing, however it started: drop any count-in under way, timers and all, so none can
  // toggle the music off again. Paused: the next beats count in afresh.
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  // When the count-in last asked the music to start.
  const startRequestedRef = useRef(-Infinity);
  useEffect(() => {
    const countInState = countInRef.current;

    if (isPlaying) {
      if (countInState.timer) clearTimeout(countInState.timer);
      countInState.timer = null;
      countInState.taps = [];
      setCountIn(null);
    } else {
      startRequestedRef.current = -Infinity;
    }
  }, [isPlaying]);
  useEffect(() => {
    const countInState = countInRef.current;

    return () => {
      if (countInState.timer) clearTimeout(countInState.timer);
    };
  }, []);

  /** Starts the music `at` (a performance.now() time), at the tempo the count-in tapped. */
  const startAfterCountIn = useCallback(
    (history: number[], at: number) => {
      const c = countInRef.current;
      if (c.timer) clearTimeout(c.timer);
      const beatMs = steadyBeatMs(history);
      const bar = audioPlayer ? startingBar(audioPlayer.getMeasureTimings(), currentTime) : null;

      if (beatMs && bar) {
        const speed = speedForBeat(bar, beatsAt(bar.measureIndex), playbackSpeed ?? 100, beatMs);
        onPlaybackSpeedChange?.(speed);
        setConductedBpm(60000 / beatMs);
        beatHistoryRef.current = history;
        trackViewerEvent('maestro_count_in', { beats: c.taps.length, speed });
      }

      // Starting the audio takes a moment; set it going a little early so the first note lands
      // where the next tap would have.
      const delay = Math.max(0, at - performance.now() - START_LATENCY_MS);
      c.timer = setTimeout(() => {
        c.timer = null;
        c.taps = [];
        setCountIn(null);
        // Already playing (started some other way): starting it again would stop it.
        if (isPlayingRef.current) return;
        lastBeatTimeRef.current = beatMs ? at : 0;
        startRequestedRef.current = performance.now();
        onPlayPauseRef.current();
      }, delay);
    },
    [audioPlayer, currentTime, beatsAt, playbackSpeed, onPlaybackSpeedChange],
  );

  // How many taps the next count-in will ask for, to show before the first one.
  const promptBar = audioPlayer ? startingBar(audioPlayer.getMeasureTimings(), currentTime) : null;
  // The tempo shown before you conduct: the beat of the bar that plays (or will play first),
  // at the current speed. score.bpm is the score's default and often not the opening tempo.
  const playingBar =
    audioPlayer && isPlaying
      ? audioPlayer
          .getMeasureTimings()
          .find((b) => currentTime >= b.startTime && currentTime < b.startTime + b.duration)
      : undefined;
  const tempoBar = playingBar ?? promptBar;
  const writtenBpm = tempoBar
    ? Math.round(60 / (tempoBar.duration / Math.max(1, beatsAt(tempoBar.measureIndex))))
    : score.bpm || 120;
  const promptBeats = countInBeats(beatsAt(promptBar?.measureIndex ?? 0));

  /** A tap while paused: one beat of the count-in. */
  const tapCountIn = useCallback(
    (at: number) => {
      if (!audioPlayer) return;
      setStrikes((n) => n + 1);
      const c = countInRef.current;
      const now = at;
      if (c.taps.length && now - c.taps[c.taps.length - 1] > COUNT_IN_GIVE_UP_MS) c.taps = [];
      if (c.timer) clearTimeout(c.timer);
      c.timer = null;
      c.taps.push(now);

      const bar = startingBar(audioPlayer.getMeasureTimings(), currentTime);
      const of = countInBeats(beatsAt(bar?.measureIndex ?? 0));
      const history = c.taps
        .slice(1)
        .map((t, k) => t - c.taps[k])
        .filter((ms) => ms > 200 && ms < COUNT_IN_GIVE_UP_MS)
        .reduce<number[]>((h, ms) => addBeatInterval(h, ms), []);
      const beatMs = steadyBeatMs(history);
      setCountIn({ count: Math.min(c.taps.length, of), of });

      if (c.taps.length >= of && beatMs) {
        // The bar is counted: the music comes in on the next beat.
        startAfterCountIn(history, now + beatMs);
        return;
      }

      // If the taps stop, start anyway: after a single tap at the current tempo (as a plain
      // press always did), after more at the tempo tapped so far.
      const wait = beatMs ? Math.max(1200, beatMs * 2.5) : 1500;
      c.timer = setTimeout(() => startAfterCountIn(history, performance.now()), wait);
    },
    [audioPlayer, currentTime, beatsAt, startAfterCountIn],
  );

  // The speed the performance was last built at. The host's setting comes back a render later;
  // read against timings that are already retimed, it would undershoot the next change.
  const speedRef = useRef(playbackSpeed ?? 100);
  useEffect(() => {
    speedRef.current = playbackSpeed ?? 100;
  }, [playbackSpeed]);

  /**
   * Sets the tempo. The host's speed setting is only read when playback starts, so while the
   * music plays the performance is also retimed, from where it is, for the orchestra to follow.
   */
  const applySpeed = useCallback(
    (speed: number) => {
      speedRef.current = speed;
      onPlaybackSpeedChange?.(speed);
      if (isPlaying && audioPlayer) audioPlayer.retimePlayback(score, speed);
    },
    [onPlaybackSpeedChange, isPlaying, audioPlayer, score],
  );

  /** A beat from the baton: Space, a tap on the stage, or the camera. */
  const registerDownbeat = useCallback(
    (event?: Event) => {
      const now = strikeTime(event);
      if (!audioPlayer || !conducting) return;

      // Paused: the beats count in a bar, and the music comes in at their tempo.
      if (!isPlaying) {
        // The count-in has just started the music and the page hasn't caught up: this beat is
        // with the music, not the first of another count-in.
        if (now - startRequestedRef.current < START_GRACE_MS) {
          setStrikes((n) => n + 1);
          lastBeatTimeRef.current = now;
          return;
        }
        tapCountIn(now);
        return;
      }

      const beat = nearestBeat(audioPlayer.getMeasureTimings(), currentTime, beatsAt);
      if (!beat) return;
      const verdict = judgeStrike(beat.offset);
      setStrikes((n) => n + 1);
      setLastOnBeat(verdict === 'PERFECT' || verdict === 'GREAT');
      setLastOffsetMs(Math.round(beat.offset * 1000));

      if (lastBeatTimeRef.current > 0) {
        const deltaMs = now - lastBeatTimeRef.current;

        if (deltaMs > 200 && deltaMs < 4000) {
          const bar = audioPlayer
            .getMeasureTimings()
            .find((t) => currentTime >= t.startTime && currentTime < t.startTime + t.duration);
          const musicBeatMs = bar
            ? (bar.duration * 1000) / Math.max(1, beatsAt(bar.measureIndex))
            : null;
          // A gap of two or more of the music's beats is beats left out, not a tempo that halved;
          // a long one landing on a downbeat is conducting once a bar.
          let spanned = beatsSpanned(deltaMs, musicBeatMs);
          if (spanned === 1 && deltaMs > 1300 && beat.isDownbeat) spanned = beat.beatsInMeasure;
          const beatMs = deltaMs / spanned;
          // The tempo follows the last few beats, so one early or late strike doesn't jolt it.
          // Until there are a few, the music's own beat fills in for them: a short count-in
          // leaves just one, and a single odd gap would otherwise swing the tempo on its own.
          const history = beatHistoryRef.current;
          const seeded =
            musicBeatMs && history.length < 3
              ? [...Array<number>(3 - history.length).fill(musicBeatMs), ...history]
              : history;
          beatHistoryRef.current = addBeatInterval(seeded, beatMs);
          const steady = steadyBeatMs(beatHistoryRef.current) ?? beatMs;
          setConductedBpm(60000 / steady);

          if (bar) {
            const current = speedRef.current;
            const target = speedForBeat(bar, beatsAt(bar.measureIndex), current, steady);
            // Small wobbles are left alone: every change rebuilds the performance.
            if (Math.abs(target - current) >= MIN_SPEED_CHANGE) applySpeed(target);
          }
        }
      }
      lastBeatTimeRef.current = now;
    },
    [conducting, isPlaying, audioPlayer, currentTime, beatsAt, tapCountIn, applySpeed],
  );

  // A section lit up for its entrance is brought in with a click; any other is picked (or let
  // go), so W/S change its volume.
  const handleSectionClick = useCallback(
    (sectionId: string) => {
      if (conducting && sectionId === activeCueSectionId) {
        setActiveCueSectionId(null);
        return;
      }
      setSelectedSectionId((prev) => (prev === sectionId ? null : sectionId));
    },
    [conducting, activeCueSectionId],
  );

  /** Switches between conducting and listening; listening plays the score as written. */
  const changeMode = useCallback(
    (next: StageMode) => {
      if (next === mode) return;
      setMode(next);
      rememberStageMode(next);
      trackViewerEvent('maestro_mode_change', { mode: next });
      if (!hasSeenModeCard(next)) setCard(next);

      if (next === 'listen') {
        const c = countInRef.current;
        if (c.timer) clearTimeout(c.timer);
        c.timer = null;
        c.taps = [];
        setCountIn(null);
        setConductedBpm(null);
        setLastOffsetMs(null);
        setActiveCueSectionId(null);
        beatHistoryRef.current = [];
        lastBeatTimeRef.current = 0;
        if (entrySpeed !== undefined) applySpeed(entrySpeed);
        setIsWebcamActive(false);
      }
    },
    [mode, entrySpeed, applySpeed],
  );

  const closeCard = () => {
    if (card) rememberModeCard(card);
    setCard(null);
  };

  // Keyboard: Space or Down beats time (or plays and pauses, listening), W/S louder or softer.
  useEffect(() => {
    const selectedId = selectedSectionId;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      // A dialog or menu owns the keyboard while it is open, so Esc closes it rather than the stage
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;

      // While arranging, the arrows move the focused section instead; Esc finishes arranging.
      if (arrangingRef.current) {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          setArranging(false);
        }
        return;
      }

      if (e.code === 'Space' || e.code === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (conducting) registerDownbeat(e);
        else if (e.code === 'Space') onPlayPause();
      } else if ((e.code === 'KeyW' || e.code === 'KeyS') && (selectedId || conducting)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        const delta = e.code === 'KeyW' ? 10 : -10;
        // A picked section changes its own volume; otherwise the whole orchestra's dynamic.
        if (selectedId) adjustSectionVolume(selectedId, delta);
        else adjustVolume(delta);
      } else if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        // Esc lets go of a picked section first; with none, it leaves the stage.
        if (selectedId) setSelectedSectionId(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    conducting,
    selectedSectionId,
    registerDownbeat,
    onPlayPause,
    adjustVolume,
    adjustSectionVolume,
    onClose,
  ]);

  // Webcam MediaPipe HandLandmarker Gesture Tracking
  useEffect(() => {
    if (!isWebcamActive) {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
      }
      if (webcamRafRef.current) {
        cancelAnimationFrame(webcamRafRef.current);
        webcamRafRef.current = null;
      }
      setWebcamStatus('idle');
      return;
    }

    let isMounted = true;
    setWebcamStatus('loading');
    setLoadingStep('camera');
    setCameraError(null);

    const initWebcam = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 320 },
            height: { ideal: 240 },
            facingMode: 'user',
          },
          audio: false,
        });

        if (!isMounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        cameraStreamRef.current = stream;
        const video = webcamVideoRef.current;

        if (video) {
          video.srcObject = stream;
          // Trigger non-blocking play so awaiting does not block AI setup
          video.play().catch((playErr: unknown) => {
            console.warn('Conductor webcam play auto-start:', playErr);
          });
        }

        if (!isMounted) return;

        // Initialize Landmarker (only once, cached across toggles)
        if (!landmarkerRef.current) {
          setLoadingStep('model');
          const fileset = await FilesetResolver.forVisionTasks(WASM_URL);

          // Attempt GPU delegate first, fallback to CPU delegate on failure
          try {
            landmarkerRef.current = await HandLandmarker.createFromOptions(fileset, {
              baseOptions: {
                modelAssetPath: MODEL_URL,
                delegate: 'GPU',
              },
              runningMode: 'VIDEO',
              numHands: 2,
            });
          } catch (gpuErr) {
            console.warn('GPU delegate failed or unsupported, falling back to CPU:', gpuErr);
            landmarkerRef.current = await HandLandmarker.createFromOptions(fileset, {
              baseOptions: {
                modelAssetPath: MODEL_URL,
                delegate: 'CPU',
              },
              runningMode: 'VIDEO',
              numHands: 2,
            });
          }
        }

        if (!isMounted) return;
        setWebcamStatus('tracking');
        trackViewerEvent('maestro_camera', { result: 'tracking' });

        // Main video tracking animation loop
        const detectLoop = () => {
          if (!isMounted || !isWebcamActive) return;

          const videoEl = webcamVideoRef.current;
          const canvas = webcamCanvasRef.current;
          const landmarker = landmarkerRef.current;

          if (videoEl && landmarker && videoEl.readyState >= 2) {
            const now = performance.now();

            if (now <= lastVideoTimestampRef.current) {
              webcamRafRef.current = requestAnimationFrame(detectLoop);
              return;
            }
            lastVideoTimestampRef.current = now;
            let result: HandDetectionResult | null = null;

            try {
              result = landmarker.detectForVideo(videoEl, now) as HandDetectionResult;
            } catch (detErr) {
              console.warn('detectForVideo frame warning:', detErr);
            }

            if (canvas && result) {
              const ctx = canvas.getContext('2d');

              if (ctx) {
                if (canvas.width !== videoEl.videoWidth || canvas.height !== videoEl.videoHeight) {
                  canvas.width = videoEl.videoWidth || 320;
                  canvas.height = videoEl.videoHeight || 240;
                }
                ctx.clearRect(0, 0, canvas.width, canvas.height);

                if (result.landmarks && result.landmarks.length > 0) {
                  setWebcamStatus('tracking');

                  result.landmarks.forEach((handLandmarks, handIdx) => {
                    const handedness = result?.handedness?.[handIdx]?.[0]?.categoryName || 'Right';
                    const isRightHand = handedness === 'Right';
                    const handColor = isRightHand ? '#f59e0b' : '#38bdf8';

                    // Draw skeleton points (canvas has CSS transform: scaleX(-1) matching video)
                    ctx.fillStyle = handColor;
                    handLandmarks.forEach((lm) => {
                      ctx.beginPath();
                      ctx.arc(lm.x * canvas.width, lm.y * canvas.height, 3.5, 0, Math.PI * 2);
                      ctx.fill();
                    });

                    // Draw skeleton connections
                    ctx.strokeStyle = `${handColor}99`;
                    ctx.lineWidth = 1.8;
                    const connections = [
                      [0, 1],
                      [1, 2],
                      [2, 3],
                      [3, 4],
                      [0, 5],
                      [5, 6],
                      [6, 7],
                      [7, 8],
                      [5, 9],
                      [9, 10],
                      [10, 11],
                      [11, 12],
                      [9, 13],
                      [13, 14],
                      [14, 15],
                      [15, 16],
                      [13, 17],
                      [17, 18],
                      [18, 19],
                      [19, 20],
                      [0, 17],
                    ];
                    connections.forEach(([i, j]) => {
                      const p1 = handLandmarks[i];
                      const p2 = handLandmarks[j];

                      if (p1 && p2) {
                        ctx.beginPath();
                        ctx.moveTo(p1.x * canvas.width, p1.y * canvas.height);
                        ctx.lineTo(p2.x * canvas.width, p2.y * canvas.height);
                        ctx.stroke();
                      }
                    });

                    // Right hand: the baton. A drop that bounces back is a beat.
                    if (isRightHand) {
                      const indexTip = handLandmarks[8] || handLandmarks[0];

                      // Downbeat ictus inflection detection
                      const currentY = indexTip.y;
                      const prevY = lastIctusPosRef.current ?? currentY;
                      const vel = currentY - prevY;
                      const prevVel = lastIctusVelRef.current;

                      // When moving downward (vel > 0) and suddenly rebounding upward (vel < 0)
                      if (prevVel > 0.008 && vel < -0.004 && now - lastIctusTimeRef.current > 250) {
                        registerDownbeat();
                        lastIctusTimeRef.current = now;
                      }

                      lastIctusPosRef.current = currentY;
                      lastIctusVelRef.current = vel;
                    } else {
                      // Left hand: raised for louder, lowered for softer.
                      const wrist = handLandmarks[0];
                      const targetVol = Math.round(
                        Math.max(40, Math.min(130, (1 - wrist.y) * 160)),
                      );
                      audioPlayer?.setMasterVolume(targetVol);
                      setVolumePercent(targetVol);
                    }
                  });
                } else {
                  setWebcamStatus('no-hands');
                }
              }
            }
          }

          webcamRafRef.current = requestAnimationFrame(detectLoop);
        };

        webcamRafRef.current = requestAnimationFrame(detectLoop);
      } catch (err: unknown) {
        console.warn('Conductor camera initialization error:', err);
        if (isMounted) {
          let kind: CameraErrorKind = 'unknown';

          if (err instanceof DOMException) {
            if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
              kind = 'permission';
            } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
              kind = 'notFound';
            } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
              kind = 'inUse';
            }
          } else if (err instanceof Error) {
            kind = 'model';
          }
          setCameraError(kind);
          setWebcamStatus('error');
          trackViewerEvent('maestro_camera', { result: kind });
        }
      }
    };

    void initWebcam();

    return () => {
      isMounted = false;
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
      }
      if (webcamRafRef.current) {
        cancelAnimationFrame(webcamRafRef.current);
        webcamRafRef.current = null;
      }
    };
  }, [isWebcamActive, registerDownbeat, audioPlayer]);

  const handleStageClick = (e: React.MouseEvent) => {
    if (arranging || card || finished) return;
    registerDownbeat(e.nativeEvent);
  };

  // HUD controls and dialogs render inside the stage, so their clicks would bubble up and strike
  // a downbeat. display: contents keeps the wrapper out of the layout.
  const keepClicksOffStage = (e: React.MouseEvent) => e.stopPropagation();

  // The first time, say what the camera is for before the browser asks for it.
  const [showCameraIntro, setShowCameraIntro] = useState(false);

  // 3D unless this browser chose the flat stage; no switch at all where 3D can't run.
  const [stageView, setStageView] = useState<StageView>(savedStageView);
  const [can3D, setCan3D] = useState(supportsWebGL);

  const toggleStageView = () => {
    const next = stageView === '3d' ? '2d' : '3d';
    // Seats are arranged on the 3D stage only.
    if (next === '2d') setArranging(false);
    setStageView(next);
    rememberStageView(next);
    trackViewerEvent('maestro_stage_view', { view: next });
  };

  // The size of the music on the stand; 'fit' shows every part at once.
  const [stripZoom, setStripZoom] = useState<StripZoom>(savedStripZoom);
  const [stripZoomShown, setStripZoomShown] = useState(1);

  const changeStripZoom = (zoom: StripZoom) => {
    setStripZoom(zoom);
    rememberStripZoom(zoom);
    trackViewerEvent('maestro_strip_zoom', {
      zoom: zoom === 'fit' ? 'fit' : Math.round(zoom * 100),
    });
  };

  const canArrange = !!onStageLayoutChange && can3D && stageView === '3d';

  const toggleArranging = () => {
    if (!arranging) trackViewerEvent('maestro_arrange', { action: 'open' });
    setArranging(!arranging);
  };

  const saveSeat = (change: SeatChange) => {
    onStageLayoutChange?.(withStagePosition(stageLayout, change.partId, change.position));
    trackViewerEvent('maestro_arrange', { action: 'move' });
  };

  const resetSeats = () => {
    onStageLayoutChange?.(withStageVenue(EMPTY_STAGE_LAYOUT, stageLayout.venue ?? null));
    trackViewerEvent('maestro_arrange', { action: 'reset' });
  };

  // The hall is saved with the score. A read-only score can still be tried in another hall;
  // it just isn't saved.
  const [localVenue, setLocalVenue] = useState<VenueId | null>(null);
  const venue = playableVenue(localVenue ?? venueFromStage(stageLayout.venue), hasPremium);

  const changeVenue = (next: VenueId) => {
    setLocalVenue(next);
    onStageLayoutChange?.(withStageVenue(stageLayout, next === DEFAULT_VENUE ? null : next));
    trackViewerEvent('maestro_venue', { venue: next });
  };

  const toggleWebcam = () => {
    if (isWebcamActive) setIsWebcamActive(false);
    else if (hasSeenCameraIntro()) setIsWebcamActive(true);
    else setShowCameraIntro(true);
  };

  const cameraErrorText = cameraError
    ? {
        permission: t.conductorErrorPermission,
        notFound: t.conductorErrorNotFound,
        inUse: t.conductorErrorInUse,
        model: t.conductorErrorModel,
        unknown: t.conductorErrorUnknown,
      }[cameraError]
    : null;

  return (
    <Box
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: 1400,
        bgcolor: '#090d16',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Top 65%: Interactive Orchestra Stage */}
      <Box
        ref={stageContainerRef}
        onClick={handleStageClick}
        sx={{
          flex: '0 0 65%',
          position: 'relative',
        }}
      >
        <OrchestraStage
          score={score}
          audioPlayer={audioPlayer}
          currentTime={currentTime}
          isPlaying={isPlaying}
          activeCueSectionId={activeCueSectionId}
          onSectionClick={handleSectionClick}
          height="100%"
          view={stageView}
          on3DUnavailable={() => {
            setCan3D(false);
            setArranging(false);
          }}
          stagePositions={stageLayout.positions}
          arranging={arranging && canArrange}
          onSeatChange={saveSeat}
          venue={venue}
          selectedSectionId={selectedSectionId}
          sectionVolumes={sectionVolumes}
        />

        {/* Conducting: your hand and baton, swinging on every beat you give. */}
        {conducting && !arranging && (
          <BatonOverlay strikes={strikes} onBeat={lastOnBeat} reduceMotion={reduceMotion} />
        )}

        {/* Paused: conducting counts in a bar of beats; listening has one big play button. */}
        {!isPlaying && !arranging && !card && !finished && conducting && (
          <CountInOverlay count={countIn?.count ?? 0} of={countIn?.of ?? promptBeats} />
        )}

        <Box onClick={keepClicksOffStage} sx={{ display: 'contents' }}>
          {!isPlaying && !arranging && !card && !finished && !conducting && (
            <ListenPrompt onPlay={onPlayPause} />
          )}
          <MaestroTopBar
            mode={mode}
            onModeChange={changeMode}
            isPlaying={isPlaying}
            onPlayPause={onPlayPause}
            bpm={conductedBpm ?? writtenBpm}
            lastOffsetMs={lastOffsetMs}
            dynamic={dynamicMarking(volumePercent)}
            isCameraOn={isWebcamActive}
            onToggleCamera={toggleWebcam}
            stageMenu={
              <StageMenu
                venue={can3D && stageView === '3d' ? venue : null}
                hasPremium={hasPremium}
                onVenueChange={changeVenue}
                onRequestPremium={(id) => onRequestPremium?.(`maestro_venue_${id}`)}
                onArrange={canArrange && !arranging ? toggleArranging : undefined}
                stageView={stageView}
                onToggleStageView={can3D ? toggleStageView : undefined}
              />
            }
            selection={
              selectedSection
                ? {
                    name: selectedSection.name,
                    volume: sectionVolumes[selectedSection.id] ?? 100,
                    onClear: () => setSelectedSectionId(null),
                  }
                : null
            }
            onHelp={() => setCard(mode)}
            onExit={onClose}
          />
          {card && <ModeCard mode={card} onClose={closeCard} />}
          {finished && (
            <FinishCard
              onPlayAgain={() => {
                setFinished(false);
                audioPlayer?.seek(0);
                // Listening starts straight away; conducting waits for your count-in.
                if (!conducting) onPlayPause();
              }}
              onClose={() => setFinished(false)}
            />
          )}
          <ConductorCameraIntro
            open={showCameraIntro}
            onCancel={() => setShowCameraIntro(false)}
            onEnable={() => {
              setShowCameraIntro(false);
              setIsWebcamActive(true);
            }}
          />
          {arranging && canArrange && (
            <StageArrangeBar
              hasCustomSeats={Object.keys(stageLayout.positions).length > 0}
              onReset={resetSeats}
              onDone={() => setArranging(false)}
            />
          )}
        </Box>

        {/* Floating Webcam Picture-in-Picture Card */}
        {isWebcamActive && (
          <Box
            sx={{
              position: 'absolute',
              bottom: 16,
              right: 16,
              width: 220,
              height: 160,
              borderRadius: 3,
              overflow: 'hidden',
              bgcolor: 'rgba(15, 23, 42, 0.95)',
              border: '2px solid',
              borderColor:
                webcamStatus === 'tracking'
                  ? '#10b981'
                  : webcamStatus === 'error'
                    ? '#ef4444'
                    : 'rgba(59, 130, 246, 0.5)',
              boxShadow: '0 8px 30px rgba(0,0,0,0.8)',
              zIndex: 25,
              display: 'flex',
            }}
          >
            {/* Live Camera Video Element */}
            <video
              ref={webcamVideoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: 'scaleX(-1)', // Mirror image for natural conductor interaction
                display: 'block',
              }}
            />

            {/* Overlay Canvas for Hand Skeletons & Gestures */}
            <canvas
              ref={webcamCanvasRef}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
                transform: 'scaleX(-1)', // Mirror to match video feed
              }}
            />

            {/* Loading AI State Overlay */}
            {webcamStatus === 'loading' && (
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  bgcolor: 'rgba(15, 23, 42, 0.85)',
                  backdropFilter: 'blur(4px)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 1.2,
                  p: 2,
                  textAlign: 'center',
                  zIndex: 2,
                }}
              >
                <CircularProgress size={24} sx={{ color: '#38bdf8' }} />
                <Typography
                  variant="caption"
                  sx={{ color: '#cbd5e1', fontSize: 11, fontWeight: 700 }}
                >
                  {loadingStep === 'camera' ? t.conductorStartingCamera : t.conductorLoadingModel}
                </Typography>
              </Box>
            )}

            {/* Webcam Status Header Overlay */}
            <Box
              sx={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                px: 1,
                py: 0.4,
                bgcolor: 'rgba(15, 23, 42, 0.8)',
                backdropFilter: 'blur(4px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                zIndex: 3,
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  fontSize: 9,
                  fontWeight: 800,
                  color:
                    webcamStatus === 'tracking'
                      ? '#10b981'
                      : webcamStatus === 'no-hands'
                        ? '#f59e0b'
                        : '#94a3b8',
                  letterSpacing: 1,
                }}
              >
                {webcamStatus === 'loading'
                  ? t.maestroStatusStarting
                  : webcamStatus === 'tracking'
                    ? t.maestroStatusTracking
                    : webcamStatus === 'no-hands'
                      ? t.maestroStatusShowHands
                      : t.maestroStatusActive}
              </Typography>
              <IconButton
                size="small"
                onClick={() => setIsWebcamActive(false)}
                aria-label={t.maestroCloseCamera}
                sx={{ p: 0.2, color: '#94a3b8', '&:hover': { color: '#fff' } }}
              >
                <Close sx={{ fontSize: 12 }} />
              </IconButton>
            </Box>

            {/* Camera Error Overlay */}
            {cameraError && (
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  bgcolor: 'rgba(15, 23, 42, 0.95)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  p: 1.5,
                  textAlign: 'center',
                  zIndex: 4,
                  gap: 1,
                }}
              >
                <Typography
                  variant="caption"
                  sx={{ color: '#f87171', fontSize: 10, fontWeight: 600 }}
                >
                  {cameraErrorText}
                </Typography>
                <IconButton
                  size="small"
                  onClick={() => setIsWebcamActive(false)}
                  sx={{
                    color: '#94a3b8',
                    fontSize: 10,
                    border: '1px solid rgba(255,255,255,0.2)',
                    px: 1,
                    py: 0.2,
                    borderRadius: 1,
                  }}
                >
                  {t.maestroDismiss}
                </IconButton>
              </Box>
            )}
          </Box>
        )}
      </Box>

      {/* Bottom 35%: The Conductor's Music Stand (Strip Mode) */}
      <Box
        sx={{
          flex: '0 0 35%',
          // Without this the panel grows to the full height of the music and the stage clips
          // it, so a score with many parts could never be scrolled down.
          minHeight: 0,
          overflow: 'hidden',
          position: 'relative',
          bgcolor: '#0f172a',
          boxShadow: '0 -8px 30px rgba(0,0,0,0.8)',
          zIndex: 10,
        }}
      >
        {/* Music stand rim: holds the zoom controls. */}
        <Box
          sx={{
            height: 28,
            position: 'relative',
            bgcolor: '#1e293b',
            borderTop: '2px solid rgba(245, 158, 11, 0.3)',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
          }}
        >
          <StripZoomControls
            zoom={stripZoom}
            shownZoom={stripZoomShown}
            onChange={changeStripZoom}
          />
        </Box>

        <StripScoreView
          score={score}
          currentTime={currentTime}
          isPlaying={isPlaying}
          audioPlayer={audioPlayer}
          layoutConfig={layoutConfig}
          visiblePartIndices={visiblePartIndices}
          // The stand sits in a dark hall: a dark page, not a white sheet in a spotlight.
          theme="dark"
          height="calc(100% - 28px)"
          cues={cues}
          onSeek={(t) => audioPlayer?.seek(t)}
          zoom={stripZoom}
          onZoomResolved={setStripZoomShown}
          // The stand is short: keep the margins small and leave the room to the music.
          paddingX={24}
          paddingY={12}
        />
      </Box>
    </Box>
  );
}
