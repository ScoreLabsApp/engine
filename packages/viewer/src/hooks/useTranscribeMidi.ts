import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Tone from 'tone';

import { AudioPlayer } from '../../audio/AudioPlayer';
import { Metronome } from '../../audio/Metronome';
import { Score } from '../../models/Score';
import { trackNoteEntry, trackViewerEvent } from '../services/analytics';
import {
  RecordedMidiNote,
  TranscribeStaffOption,
  TranscribeStaffTarget,
  applyTranscriptionToScore,
  getBeatTiming,
  getTranscribeStaffOptions,
} from '../utils/transcribe';

export type TranscribeStatus =
  | 'idle'
  | 'dialog-open'
  | 'count-in'
  | 'recording'
  | 'looping'
  | 'analyzing'
  | 'applying-results'
  | 'done';

export interface RecordingActivityEvent {
  id: number;
  midi: number;
  velocity: number;
  startMs: number;
  active: boolean;
  durationMs?: number;
}

interface ActiveNote {
  eventId: number;
  midi: number;
  velocity: number;
  /** `performance.now()` time the key went down. */
  startAt: number;
}

/** A finished note on the `performance.now()` clock; made relative to the downbeat on stop. */
interface CapturedNote {
  midi: number;
  velocity: number;
  startAt: number;
  endAt: number;
}

/**
 * When a MIDI event happened: its own timestamp (stamped on arrival, on the
 * `performance.now()` clock) when it is plausible, otherwise now.
 */
function eventTime(timeStamp?: number): number {
  const now = performance.now();
  return timeStamp && timeStamp > 0 && timeStamp <= now + 5 && now - timeStamp < 1000
    ? timeStamp
    : now;
}

function stripRepeats(score: Score): Score {
  let newScore = score;

  for (let i = 0; i < score.measureMetadata.length; i++) {
    newScore = newScore.withMeasureMetadata(i, { repeats: [], volta: undefined });
  }
  return newScore;
}

export interface UseTranscribeMidiOptions {
  score: Score;
  audioPlayer?: AudioPlayer;
  onUpdateScore?: (newScore: Score) => void;
  playbackSpeed: number;
}

export function useTranscribeMidi({
  score,
  audioPlayer,
  onUpdateScore,
  playbackSpeed,
}: UseTranscribeMidiOptions) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [status, setStatus] = useState<TranscribeStatus>('idle');
  const [selectedTargetKey, setSelectedTargetKey] = useState<string>('');
  const [selectedStartMeasure, setSelectedStartMeasure] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [recordingEvents, setRecordingEvents] = useState<RecordingActivityEvent[]>([]);

  const statusRef = useRef(status);
  const selectedTargetRef = useRef<TranscribeStaffTarget | null>(null);
  const countInTimerRef = useRef<number | null>(null);
  const metronomeRef = useRef<Metronome | null>(null);
  const previewSynthRef = useRef<Tone.PolySynth<Tone.Synth> | null>(null);
  const playbackEngineRef = useRef<'synth' | 'samples' | null>(null);
  const mutedPartSettingsRef = useRef<Map<number, { volume: number; muted: boolean }>>(new Map());
  /**
   * `performance.now()` time the recording's first downbeat is heard: estimated
   * when recording starts, then read off the audio clock once playback runs.
   * Notes are timed against it, so a note played just before it still counts.
   */
  const downbeatAtRef = useRef<number | null>(null);
  const startMeasureRef = useRef(0);
  const activeNotesRef = useRef<Map<number, ActiveNote[]>>(new Map());
  const capturedNotesRef = useRef<CapturedNote[]>([]);
  const eventIdRef = useRef(0);
  const sessionIdRef = useRef(0);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    const options = getTranscribeStaffOptions(score);

    if (options.length === 0) {
      setSelectedTargetKey('');
      return;
    }
    if (
      !selectedTargetKey ||
      !options.some((o) => `${o.partIndex}-${o.staffIndex}` === selectedTargetKey)
    ) {
      setSelectedTargetKey(`${options[0].partIndex}-${options[0].staffIndex}`);
    }
  }, [score, selectedTargetKey]);

  const staffOptions = useMemo<TranscribeStaffOption[]>(
    () => getTranscribeStaffOptions(score),
    [score],
  );

  useEffect(() => {
    selectedTargetRef.current = null;
    if (!selectedTargetKey) return;
    const [partIdx, staffIdx] = selectedTargetKey.split('-').map((n) => Number(n));
    if (Number.isNaN(partIdx) || Number.isNaN(staffIdx)) return;
    selectedTargetRef.current = { partIndex: partIdx, staffIndex: staffIdx };
  }, [selectedTargetKey]);

  const cleanupTimers = useCallback(() => {
    if (countInTimerRef.current) window.clearTimeout(countInTimerRef.current);
    countInTimerRef.current = null;
  }, []);

  const stopClickLoop = useCallback(() => {
    metronomeRef.current?.stop();
    metronomeRef.current = null;
  }, []);

  const stopPreviewSynth = useCallback(() => {
    if (!previewSynthRef.current) return;
    try {
      previewSynthRef.current.releaseAll();
      previewSynthRef.current.dispose();
    } catch {
      // ignore disposal errors
    }
    previewSynthRef.current = null;
  }, []);

  const muteScorePlayback = useCallback(() => {
    if (!audioPlayer) return;

    const snapshot = new Map<number, { volume: number; muted: boolean }>();

    score.parts.forEach((_, partIndex) => {
      const current = audioPlayer.getPartSettings().get(partIndex) || { volume: 100, muted: false };
      snapshot.set(partIndex, { ...current });
      audioPlayer.setPartMuted(partIndex, true);
    });

    mutedPartSettingsRef.current = snapshot;
  }, [audioPlayer, score]);

  const restoreScorePlayback = useCallback(() => {
    if (!audioPlayer) return;

    mutedPartSettingsRef.current.forEach((settings, partIndex) => {
      audioPlayer.setPartVolume(partIndex, settings.volume);
      audioPlayer.setPartMuted(partIndex, settings.muted);
    });

    mutedPartSettingsRef.current.clear();

    if (playbackEngineRef.current) {
      audioPlayer.setPlaybackEngine(playbackEngineRef.current);
      playbackEngineRef.current = null;
    }
  }, [audioPlayer]);

  const stopPlayback = useCallback(() => {
    audioPlayer?.stop();
    stopClickLoop();
    stopPreviewSynth();
    cleanupTimers();
  }, [audioPlayer, cleanupTimers, stopClickLoop, stopPreviewSynth]);

  const finalizeSession = useCallback(() => {
    const target = selectedTargetRef.current;
    const captured = capturedNotesRef.current;

    if (!target || captured.length === 0 || !onUpdateScore) {
      trackViewerEvent('midi_transcribe_complete', {
        note_count: captured.length,
        applied: false,
      });
      capturedNotesRef.current = [];
      activeNotesRef.current.clear();
      setRecordingEvents([]);
      eventIdRef.current = 0;
      restoreScorePlayback();
      setStatus('idle');
      setIsDialogOpen(false);
      setLastError(null);
      return;
    }

    setStatus('analyzing');
    const downbeatAt = downbeatAtRef.current ?? 0;
    const recorded: RecordedMidiNote[] = captured.map((note) => ({
      midi: note.midi,
      velocity: note.velocity,
      startMs: note.startAt - downbeatAt,
      endMs: note.endAt - downbeatAt,
    }));
    const nextScore = applyTranscriptionToScore(
      score,
      target,
      recorded,
      playbackSpeed,
      startMeasureRef.current,
    );
    setStatus('applying-results');
    onUpdateScore(nextScore);
    trackViewerEvent('midi_transcribe_complete', {
      note_count: captured.length,
      applied: true,
    });
    trackNoteEntry('midi_realtime', 'note', captured.length);
    capturedNotesRef.current = [];
    activeNotesRef.current.clear();
    setRecordingEvents([]);
    eventIdRef.current = 0;
    restoreScorePlayback();

    window.setTimeout(() => {
      setStatus('done');
      window.setTimeout(() => {
        setStatus('idle');
        setIsDialogOpen(false);
      }, 700);
    }, 0);
  }, [onUpdateScore, playbackSpeed, restoreScorePlayback, score]);

  const stopTranscription = useCallback(() => {
    sessionIdRef.current += 1;
    stopPlayback();
    const now = performance.now();

    activeNotesRef.current.forEach((stack) => {
      while (stack.length > 0) {
        const active = stack.pop();
        if (!active) continue;
        capturedNotesRef.current.push({
          midi: active.midi,
          velocity: active.velocity,
          startAt: active.startAt,
          endAt: now,
        });
      }
    });
    activeNotesRef.current.clear();
    setRecordingEvents([]);
    eventIdRef.current = 0;
    finalizeSession();
  }, [finalizeSession, stopPlayback]);

  /** Keeps clicking after the score runs out, from `startAt` (audio clock) so the bars stay in phase. */
  const startClickLoop = useCallback(
    (startAt?: number) => {
      const target = selectedTargetRef.current;
      if (!target) return;

      const staff = score.parts[target.partIndex]?.staves[target.staffIndex];
      const { beatMs, beatsPerMeasure } = getBeatTiming(
        score,
        staff?.measures.length ? staff.measures.length - 1 : 0,
        playbackSpeed,
      );

      stopClickLoop();
      metronomeRef.current = new Metronome();
      metronomeRef.current.start({ beatMs, beatsPerMeasure, startAt });
    },
    [playbackSpeed, score, stopClickLoop],
  );

  const beginRecording = useCallback(() => {
    const target =
      selectedTargetRef.current ||
      (() => {
        if (!selectedTargetKey) return null;
        const [partIdx, staffIdx] = selectedTargetKey.split('-').map((n) => Number(n));
        if (Number.isNaN(partIdx) || Number.isNaN(staffIdx)) return null;
        return { partIndex: partIdx, staffIndex: staffIdx };
      })();
    if (!audioPlayer || !target) return;
    selectedTargetRef.current = target;
    const startMeasure = Math.max(0, selectedStartMeasure ?? 0);

    const stripped = stripRepeats(score);
    const { countInMs } = getBeatTiming(score, startMeasure, playbackSpeed);
    const sessionId = ++sessionIdRef.current;

    capturedNotesRef.current = [];
    activeNotesRef.current.clear();
    startMeasureRef.current = startMeasure;
    // Provisional until playback starts and the audio clock says when the downbeat sounds.
    downbeatAtRef.current = performance.now() + countInMs;
    setLastError(null);
    setRecordingEvents([]);
    eventIdRef.current = 0;
    stopPlayback();
    playbackEngineRef.current = audioPlayer.getPlaybackEngine();
    audioPlayer.setPlaybackEngine('synth');
    muteScorePlayback();
    previewSynthRef.current = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.01, decay: 0.6, sustain: 0.18, release: 1.6 },
    }).toDestination();
    setStatus('count-in');
    setIsDialogOpen(false);
    trackViewerEvent('midi_transcribe_start', { start_measure: startMeasure });

    void audioPlayer
      .play(stripped, startMeasure, true, playbackSpeed)
      .then(() => {
        if (sessionIdRef.current !== sessionId) return;

        // Time zero is when the first downbeat after the count-in is *heard*.
        audioPlayer.atTransportTime(audioPlayer.getCountInSeconds(), (time) => {
          if (sessionIdRef.current !== sessionId) return;
          const downbeatAt = audioPlayer.audioTimeToPerformanceMs(time);
          downbeatAtRef.current = downbeatAt;
          countInTimerRef.current = window.setTimeout(
            () => {
              if (sessionIdRef.current !== sessionId) return;
              setStatus('recording');
            },
            Math.max(0, downbeatAt - performance.now()),
          );
        });

        // When the score runs out, keep the click going in the same bar phase.
        audioPlayer.atTransportTime(audioPlayer.getMusicEndSeconds(), (time) => {
          if (sessionIdRef.current !== sessionId) return;
          if (statusRef.current === 'recording' || statusRef.current === 'count-in') {
            setStatus('looping');
            startClickLoop(time);
          }
        });
      })
      .catch((error: unknown) => {
        console.error('Transcribe playback failed', error);
        setLastError('Playback failed');
        stopTranscription();
      });
  }, [
    audioPlayer,
    muteScorePlayback,
    playbackSpeed,
    score,
    selectedStartMeasure,
    selectedTargetKey,
    startClickLoop,
    stopPlayback,
    stopTranscription,
  ]);

  const openDialog = useCallback((startMeasure: number | null = null) => {
    setSelectedStartMeasure(startMeasure);
    setIsDialogOpen(true);
    setStatus('dialog-open');
    setLastError(null);
  }, []);

  const closeDialog = useCallback(() => {
    if (statusRef.current !== 'idle') {
      stopTranscription();
      return;
    }
    setIsDialogOpen(false);
    setStatus('idle');
  }, [stopTranscription]);

  const isCapturing = () =>
    statusRef.current === 'count-in' ||
    statusRef.current === 'recording' ||
    statusRef.current === 'looping';

  // Notes are captured from the count-in on: a note played a hair before the
  // first downbeat is still the first note. The quantizer drops anything more
  // than half a beat early.
  const handleNoteOn = useCallback((midi: number, velocity: number, timeStamp?: number) => {
    if (!isCapturing()) return;

    const startAt = eventTime(timeStamp);
    const eventId = ++eventIdRef.current;
    const stack = activeNotesRef.current.get(midi) || [];
    stack.push({ eventId, midi, velocity, startAt });
    activeNotesRef.current.set(midi, stack);

    setRecordingEvents((current) =>
      [
        ...current,
        {
          id: eventId,
          midi,
          velocity,
          startMs: startAt - (downbeatAtRef.current ?? startAt),
          active: true,
        },
      ].slice(-12),
    );

    const synth = previewSynthRef.current;

    if (synth) {
      const freq = Tone.Frequency(midi, 'midi').toFrequency();
      synth.triggerAttackRelease(
        freq,
        0.18,
        Tone.now(),
        Math.max(0.1, Math.min(1, velocity / 127)),
      );
    }
  }, []);

  const handleNoteOff = useCallback((midi: number, timeStamp?: number) => {
    if (!isCapturing()) return;

    const stack = activeNotesRef.current.get(midi);
    const active = stack?.pop();
    if (!active) return;

    const endAt = Math.max(active.startAt, eventTime(timeStamp));
    capturedNotesRef.current.push({
      midi,
      velocity: active.velocity,
      startAt: active.startAt,
      endAt,
    });

    setRecordingEvents((current) =>
      current.map((event) =>
        event.id === active.eventId
          ? { ...event, active: false, durationMs: endAt - active.startAt }
          : event,
      ),
    );

    if (stack && stack.length === 0) {
      activeNotesRef.current.delete(midi);
    }
  }, []);

  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, [stopPlayback]);

  const statusLabel = useMemo(() => {
    switch (status) {
      case 'dialog-open':
        return 'Ready to transcribe';
      case 'count-in':
        return 'Count-in measure';
      case 'recording':
        return 'Recording performance';
      case 'looping':
        return 'Looping click measure';
      case 'analyzing':
        return 'Analyzing performance';
      case 'applying-results':
        return 'Applying notes';
      case 'done':
        return 'Transcription complete';
      default:
        return 'Idle';
    }
  }, [status]);

  return {
    isDialogOpen,
    setIsDialogOpen,
    status,
    statusLabel,
    openDialog,
    closeDialog,
    beginRecording,
    stopTranscription,
    staffOptions,
    selectedTargetKey,
    setSelectedTargetKey,
    selectedStartMeasure,
    lastError,
    recordingEvents,
    handleNoteOn,
    handleNoteOff,
  };
}
