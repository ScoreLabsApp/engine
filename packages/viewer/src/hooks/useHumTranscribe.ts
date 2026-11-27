import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Tone from 'tone';

import { Metronome } from '../../audio/Metronome';
import { CapturedAudio, PitchDetector } from '../../audio/PitchDetector';
import { runHumTranscriptionInWorker } from '../../audio/transcribe/transcribeAudioFileInBrowser';
import { Score } from '../../models/Score';
import { trackNoteEntry, trackViewerEvent } from '../services/analytics';
import { HumNoteSegmenter } from '../utils/humSegmenter';
import {
  applyHumTranscriptionToScore,
  computeSingableGrid,
  mergePitchWobbles,
  snapHumNotesToGrid,
} from '../utils/humTranscription';
import {
  TranscribeStaffOption,
  TranscribeStaffTarget,
  getQuarterMs,
  getTranscribeStaffOptions,
} from '../utils/transcribe';
import { TranscribeStatus } from './useTranscribeMidi';

/** Tempo we ask the singer to record at when the score is faster than this. */
const SLOW_RECORDING_BPM = 60;

/** Pipeline version stamped into every training capture, for regression tracking. */
const PIPELINE_VERSION = '2026-11-unified-v1';

/** `?debugHumCapture=true` records the raw audio even without an upload target. */
const DEBUG_CAPTURE_FLAG =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('debugHumCapture') === 'true';

/**
 * Uploads training captures to the ScoreLabs API (Cloudflare R2). Supplied by
 * the host app, which owns auth; absent when the user is not signed in.
 */
export interface HumTrainingUploader {
  /** Create a session from the recording metadata; returns its id. */
  submitSession: (meta: Record<string, unknown>) => Promise<string>;
  submitAudio: (sessionId: string, blob: Blob) => Promise<void>;
  submitLabel: (sessionId: string, label: Record<string, unknown>) => Promise<void>;
}

export type HumUploadState = 'idle' | 'uploading' | 'uploaded' | 'error';

export interface HumTrainingCapture {
  audio: CapturedAudio;
  /** JSON-serialisable metadata: inputs, intermediate note lists, and result. */
  meta: Record<string, unknown>;
  /** Region the transcription wrote — used to grab the corrected ground truth later. */
  target: TranscribeStaffTarget;
  startMeasure: number;
  measureSpan: number;
  /** Set once the session is created server-side. */
  sessionId: string | null;
  uploadState: HumUploadState;
  uploadError?: string;
  labelState: HumUploadState;
}

export type HumMicError = 'denied' | 'notFound' | 'insecure' | 'unknown';

function classifyMicError(name: string): HumMicError {
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'notFound';
    case 'TypeError':
      return 'insecure';
    default:
      return 'unknown';
  }
}

const TICK_MS = 35;

export interface UseHumTranscribeOptions {
  score: Score;
  onUpdateScore?: (newScore: Score) => void;
  playbackSpeed: number;
  /** When present, every take is captured and uploaded as training data. */
  trainingUploader?: HumTrainingUploader;
  /**
   * Whether to automatically slow the recording click to 60 BPM when the score is faster.
   * Defaults to `true` (editor behavior); pass `false` when the caller provides an explicit
   * recording tempo slider (e.g. phone `HumIdeaDialog`).
   */
  defaultSlowRecording?: boolean;
}

export function useHumTranscribe({
  score,
  onUpdateScore,
  playbackSpeed,
  trainingUploader,
  defaultSlowRecording = true,
}: UseHumTranscribeOptions) {
  const captureAudio = DEBUG_CAPTURE_FLAG || !!trainingUploader;
  const uploaderRef = useRef(trainingUploader);
  uploaderRef.current = trainingUploader;
  const latestScoreRef = useRef(score);
  latestScoreRef.current = score;
  const scoreQuarterMs = getQuarterMs(score, playbackSpeed);
  /** True when the score is fast enough that recording slowed to 60bpm helps. */
  const canSlowDown = scoreQuarterMs < 60000 / SLOW_RECORDING_BPM - 1;

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [status, setStatus] = useState<TranscribeStatus>('idle');
  const [selectedTargetKey, setSelectedTargetKey] = useState<string>('');
  const [selectedStartMeasure, setSelectedStartMeasure] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [micError, setMicError] = useState<HumMicError | null>(null);
  const [slowRecording, setSlowRecording] = useState(defaultSlowRecording && canSlowDown);
  const [freeTempo, setFreeTempo] = useState(false);
  const [currentPitchMidi, setCurrentPitchMidi] = useState<number | null>(null);
  const [currentCents, setCurrentCents] = useState<number | null>(null);
  const [currentClarity, setCurrentClarity] = useState(0);
  const [capturedCount, setCapturedCount] = useState(0);
  const [beat, setBeat] = useState(0);
  const [trainingCapture, setTrainingCapture] = useState<HumTrainingCapture | null>(null);

  const statusRef = useRef(status);
  const selectedTargetRef = useRef<TranscribeStaffTarget | null>(null);
  const detectorRef = useRef<PitchDetector | null>(null);
  const segmenterRef = useRef<HumNoteSegmenter | null>(null);
  const tickRef = useRef<number | null>(null);
  const metronomeRef = useRef<Metronome | null>(null);
  const recordStartMsRef = useRef<number | null>(null);
  const recordingQuarterMsRef = useRef<number>(scoreQuarterMs);
  const sessionIdRef = useRef(0);
  const lastDisplayUpdateRef = useRef(0);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const staffOptions = useMemo<TranscribeStaffOption[]>(
    () => getTranscribeStaffOptions(score),
    [score],
  );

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

  useEffect(() => {
    selectedTargetRef.current = null;
    if (!selectedTargetKey) return;
    const [partIdx, staffIdx] = selectedTargetKey.split('-').map((n) => Number(n));
    if (Number.isNaN(partIdx) || Number.isNaN(staffIdx)) return;
    selectedTargetRef.current = { partIndex: partIdx, staffIndex: staffIdx };
  }, [selectedTargetKey]);

  const teardown = useCallback(() => {
    if (tickRef.current) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
    metronomeRef.current?.stop();
    metronomeRef.current = null;
    detectorRef.current?.stop();
    setCurrentPitchMidi(null);
    setCurrentCents(null);
    setCurrentClarity(0);
  }, []);

  const finalize = useCallback(async () => {
    const target = selectedTargetRef.current;
    const segmenter = segmenterRef.current;
    const liveSegmenterNotes = segmenter?.getNotes() ?? [];
    const startMeasure = Math.max(0, selectedStartMeasure ?? 0);
    const recordingQuarterMs = recordingQuarterMsRef.current;

    // Grab both the raw PCM take (for unified neural + Viterbi decoding) and optional audio blob before teardown.
    const capturedPcm = detectorRef.current?.consumeCapturedPcm() ?? null;
    const audio = captureAudio ? await (detectorRef.current?.stopAudioCapture() ?? null) : null;
    teardown();

    setStatus('analyzing');

    let nextScore: Score | null = null;
    let effectiveNotes = liveSegmenterNotes;

    if (target && onUpdateScore) {
      if (capturedPcm && capturedPcm.samples.length >= Math.round(capturedPcm.sampleRate * 0.12)) {
        try {
          const unified = await runHumTranscriptionInWorker(
            score,
            target,
            capturedPcm.samples,
            capturedPcm.sampleRate,
            playbackSpeed,
            startMeasure,
            recordingQuarterMs,
            !freeTempo,
          );

          if (unified.detectedNotes.length > 0) {
            nextScore = unified.nextScore;
            effectiveNotes = unified.detectedNotes;
          }
        } catch {
          // Graceful fallback to live MPM segmenter notes if ONNX assets aren't reachable (e.g. unit tests)
        }
      }

      if (!nextScore && liveSegmenterNotes.length > 0) {
        nextScore = applyHumTranscriptionToScore(
          score,
          target,
          liveSegmenterNotes,
          playbackSpeed,
          startMeasure,
          recordingQuarterMs,
        );
        effectiveNotes = liveSegmenterNotes;
      }
    }

    const notes = effectiveNotes;

    if (audio && target) {
      const merged = mergePitchWobbles(notes);
      const { gridQuarters } = computeSingableGrid(recordingQuarterMs);
      const timeSignature = score.getTimeSignatureAt(startMeasure);
      const staff = nextScore?.parts[target.partIndex]?.staves[target.staffIndex];
      const measureSpan = staff ? Math.max(0, staff.measures.length - startMeasure) : 0;
      const regionBeforeCorrection = staff
        ? staff.measures.slice(startMeasure).map((measure) => measure.toJSON())
        : [];

      const meta: Record<string, unknown> = {
        version: 2,
        pipelineVersion: PIPELINE_VERSION,
        recordedAt: new Date().toISOString(),
        audioMimeType: audio.mimeType,
        target,
        startMeasure,
        measureSpan,
        scoreContext: {
          bpm: score.bpm,
          timeSignature: { beats: timeSignature.beats, beatType: timeSignature.beatType },
          keyFifths: score.getKeySignatureAt(startMeasure).fifths,
          clef: score.parts[target.partIndex]?.staves[target.staffIndex]?.clef ?? null,
        },
        recording: { slowRecording, recordingQuarterMs, gridQuarters },
        pipeline: {
          segmenterNotes: notes,
          mergedNotes: merged,
          quantizedNotes: snapHumNotesToGrid(merged, recordingQuarterMs, gridQuarters),
        },
        regionBeforeCorrection,
      };

      const uploader = uploaderRef.current;
      setTrainingCapture({
        audio,
        meta,
        target,
        startMeasure,
        measureSpan,
        sessionId: null,
        uploadState: uploader ? 'uploading' : 'idle',
        labelState: 'idle',
      });

      if (uploader) {
        void uploader
          .submitSession(meta)
          .then(async (sessionId) => {
            await uploader.submitAudio(sessionId, audio.blob);
            setTrainingCapture((prev) =>
              prev ? { ...prev, sessionId, uploadState: 'uploaded' } : prev,
            );
          })
          .catch((err: unknown) => {
            setTrainingCapture((prev) =>
              prev
                ? {
                    ...prev,
                    uploadState: 'error',
                    uploadError: err instanceof Error ? err.message : String(err),
                  }
                : prev,
            );
          });
      }
    }

    if (!nextScore) {
      trackViewerEvent('hum_transcribe_complete', {
        note_count: notes.length,
        applied: false,
      });
      setCapturedCount(0);
      setStatus('idle');
      setIsDialogOpen(false);
      return;
    }

    setStatus('analyzing');
    setStatus('applying-results');
    onUpdateScore?.(nextScore);
    trackViewerEvent('hum_transcribe_complete', {
      note_count: notes.length,
      applied: true,
    });
    trackNoteEntry('hum', 'note', notes.length);
    setCapturedCount(0);

    window.setTimeout(() => {
      setStatus('done');
      window.setTimeout(() => {
        setStatus('idle');
        setIsDialogOpen(false);
      }, 700);
    }, 0);
  }, [
    captureAudio,
    freeTempo,
    onUpdateScore,
    playbackSpeed,
    score,
    selectedStartMeasure,
    slowRecording,
    teardown,
  ]);

  /**
   * Snapshot the target region *as it currently stands* (after the user's
   * corrections) and upload it as the ground-truth label for the last capture.
   */
  const saveCorrection = useCallback(async () => {
    const uploader = uploaderRef.current;
    const capture = trainingCapture;
    if (!uploader || !capture?.sessionId) return;

    const { target, startMeasure, measureSpan } = capture;
    const staff = latestScoreRef.current.parts[target.partIndex]?.staves[target.staffIndex];
    if (!staff) return;

    const measures = staff.measures
      .slice(startMeasure, startMeasure + Math.max(1, measureSpan))
      .map((measure) => measure.toJSON());

    setTrainingCapture((prev) => (prev ? { ...prev, labelState: 'uploading' } : prev));
    try {
      await uploader.submitLabel(capture.sessionId, { measures });
      setTrainingCapture((prev) => (prev ? { ...prev, labelState: 'uploaded' } : prev));
    } catch (err) {
      setTrainingCapture((prev) =>
        prev
          ? {
              ...prev,
              labelState: 'error',
              uploadError: err instanceof Error ? err.message : String(err),
            }
          : prev,
      );
    }
  }, [trainingCapture]);

  const stopRecording = useCallback(() => {
    sessionIdRef.current += 1;
    const startedAt = recordStartMsRef.current;

    if (segmenterRef.current && startedAt !== null) {
      segmenterRef.current.flush(performance.now() - startedAt);
    }
    void finalize();
  }, [finalize]);

  const tick = useCallback(() => {
    const detector = detectorRef.current;
    if (!detector) return;

    const reading = detector.getReading();

    // Feed the segmenter on every frame for accurate note boundaries, but only
    // push the HUD/bar state a few times a second — re-rendering the editor at
    // the full frame rate is what makes the recording UI feel sluggish.
    if (statusRef.current === 'recording') {
      const startedAt = recordStartMsRef.current;
      const segmenter = segmenterRef.current;

      if (startedAt !== null && segmenter) {
        segmenter.push(
          reading ? { midiFloat: reading.midiFloat } : null,
          performance.now() - startedAt,
          detector.getLastLevel(),
        );
      }
    }

    const now = performance.now();
    if (now - lastDisplayUpdateRef.current < 90) return;
    lastDisplayUpdateRef.current = now;

    setCurrentPitchMidi(reading?.midi ?? null);
    setCurrentCents(reading?.cents ?? null);
    setCurrentClarity(reading?.clarity ?? 0);
    if (segmenterRef.current) setCapturedCount(segmenterRef.current.getNotes().length);
  }, []);

  const beginRecording = useCallback(async () => {
    const target = selectedTargetRef.current;

    if (!target) {
      setLastError('Choose a staff first');
      return;
    }

    setLastError(null);
    setMicError(null);

    if (!detectorRef.current) {
      detectorRef.current = new PitchDetector({ captureAudio });
    }

    const micResult = await detectorRef.current.start();

    if (!micResult.success) {
      setMicError(classifyMicError(micResult.error ?? 'UnknownError'));
      return;
    }

    try {
      await Tone.start();
    } catch {
      // Tone may already be running; ignore.
    }

    const sessionId = ++sessionIdRef.current;
    segmenterRef.current = new HumNoteSegmenter();
    recordStartMsRef.current = null;
    setCapturedCount(0);
    setBeat(0);

    const startMeasure = Math.max(0, selectedStartMeasure ?? 0);
    const timeSignature = score.getTimeSignatureAt(startMeasure);
    const beatsPerMeasure = Math.max(1, timeSignature.beats);

    // Record at 60bpm when asked, so the singer has more time to be precise;
    // note *values* are tempo-independent, so what we write plays back correctly
    // at the score's real tempo.
    const recordingQuarterMs = slowRecording ? 60000 / SLOW_RECORDING_BPM : scoreQuarterMs;
    recordingQuarterMsRef.current = recordingQuarterMs;
    const beatMs = recordingQuarterMs * (4 / timeSignature.beatType);

    setIsDialogOpen(false);
    trackViewerEvent('hum_transcribe_start', {
      slow_recording: slowRecording,
      free_tempo: freeTempo,
    });
    tickRef.current = window.setInterval(tick, TICK_MS);

    if (freeTempo) {
      recordStartMsRef.current = performance.now();
      segmenterRef.current?.reset();
      detectorRef.current?.beginPcmCapture();
      setStatus('recording');
      return;
    }

    setStatus('count-in');
    metronomeRef.current = new Metronome({ sound: 'click' });
    metronomeRef.current.start({
      beatMs,
      beatsPerMeasure,
      countInBeats: beatsPerMeasure,
      onBeat: (index) => {
        if (sessionIdRef.current === sessionId) setBeat(index);
      },
      onCountInComplete: () => {
        if (sessionIdRef.current !== sessionId) return;
        recordStartMsRef.current = performance.now();
        segmenterRef.current?.reset();
        detectorRef.current?.beginPcmCapture();
        setStatus('recording');
      },
    });
  }, [captureAudio, freeTempo, scoreQuarterMs, score, selectedStartMeasure, slowRecording, tick]);

  const openDialog = useCallback(
    (startMeasure: number | null = null) => {
      setSelectedStartMeasure(startMeasure);
      setSlowRecording(defaultSlowRecording && canSlowDown);
      setIsDialogOpen(true);
      setStatus('dialog-open');
      setLastError(null);
    },
    [canSlowDown, defaultSlowRecording],
  );

  const closeDialog = useCallback(() => {
    if (statusRef.current !== 'idle' && statusRef.current !== 'dialog-open') {
      stopRecording();
      return;
    }
    teardown();
    setIsDialogOpen(false);
    setStatus('idle');
  }, [stopRecording, teardown]);

  useEffect(() => {
    return () => {
      teardown();
    };
  }, [teardown]);

  const statusLabel = useMemo(() => {
    switch (status) {
      case 'dialog-open':
        return 'Ready to record';
      case 'count-in':
        return 'Get ready…';
      case 'recording':
        return 'Recording — sing or hum with the click';
      case 'analyzing':
        return 'Transcribing';
      case 'applying-results':
        return 'Writing notes';
      case 'done':
        return 'Done';
      default:
        return 'Idle';
    }
  }, [status]);

  const beatsPerMeasure = Math.max(
    1,
    score.getTimeSignatureAt(Math.max(0, selectedStartMeasure ?? 0)).beats,
  );

  return {
    isDialogOpen,
    status,
    statusLabel,
    openDialog,
    closeDialog,
    beginRecording,
    stopRecording,
    staffOptions,
    selectedTargetKey,
    setSelectedTargetKey,
    selectedStartMeasure,
    lastError,
    micError,
    setMicError,
    canSlowDown,
    slowRecording,
    setSlowRecording,
    slowRecordingBpm: SLOW_RECORDING_BPM,
    freeTempo,
    setFreeTempo,
    capturedCount,
    beat,
    beatsPerMeasure,
    detector: detectorRef.current,
    currentPitchMidi,
    currentCents,
    currentClarity,
    trainingCapture,
    saveCorrection,
    clearTrainingCapture: () => setTrainingCapture(null),
  };
}
