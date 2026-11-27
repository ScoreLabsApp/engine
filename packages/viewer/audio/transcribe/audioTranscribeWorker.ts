/**
 * Dedicated Module Web Worker for Browser-Native Audio-to-Score Transcription.
 *
 * Keeps all DSP resampling, STFT/Mel extraction, ONNX WebGPU/WASM inference,
 * Viterbi decoding, rubato beat tracking, and 2-hand engraving completely off
 * the browser main thread (0 ms UI blocking / INP impact).
 */
import { Score, type ScoreJSON } from '../../models/Score';
import type { TimeSignature } from '../../models/types';
import {
  MeasureAudioSpan,
  TranscribeAudioOptions,
  TranscriptionProgressStage,
  transcribeAudioPcmToScore,
  transcribeHumBufferIntoScore,
} from '../../src/utils/audioTranscribe/audioScoreBuilder';
import type { RecordedMidiNote, TranscribeStaffTarget } from '../../src/utils/transcribe';
import { AudioDurationLimitError } from './audioDsp';
import type { InstrumentProfileResult } from './instrumentProfiler';
import type { DecodedNoteEvent, DecodedPedalSpan } from './noteDecoder';

export interface AudioTranscribeFileWorkerRequest {
  kind?: 'file';
  id: number;
  pcmBuffer: ArrayBuffer;
  sampleRate: number;
  options: Omit<TranscribeAudioOptions, 'onProgress'>;
}

export interface AudioTranscribeHumWorkerRequest {
  kind: 'hum';
  id: number;
  pcmBuffer: ArrayBuffer;
  sampleRate: number;
  scoreJson: ScoreJSON;
  target: TranscribeStaffTarget;
  playbackSpeed: number;
  startMeasure: number;
  recordingQuarterMs?: number;
  clickAligned: boolean;
}

export type AudioTranscribeWorkerRequest =
  | AudioTranscribeFileWorkerRequest
  | AudioTranscribeHumWorkerRequest;

export interface SerializedBeatMap {
  bpm: number;
  timeSignature: TimeSignature;
  pickupQuarters: number;
  beatTimesSec: number[];
  gridResidual: number;
}

export interface AudioTranscribeWorkerSuccessPayload {
  scoreJson: ScoreJSON;
  acousticNotes: DecodedNoteEvent[];
  pedalSpans: DecodedPedalSpan[];
  profile: InstrumentProfileResult;
  beatMap: SerializedBeatMap;
  measureConfidence: number[];
  measureAudioSpans: MeasureAudioSpan[];
}

export interface AudioTranscribeHumSuccessPayload {
  scoreJson: ScoreJSON;
  detectedNotes: RecordedMidiNote[];
}

export type AudioTranscribeWorkerMessage =
  | {
      id: number;
      type: 'progress';
      stage: TranscriptionProgressStage;
      progress: number;
    }
  | {
      id: number;
      type: 'result';
      payload: AudioTranscribeWorkerSuccessPayload;
    }
  | {
      id: number;
      type: 'hum-result';
      payload: AudioTranscribeHumSuccessPayload;
    }
  | {
      id: number;
      type: 'error';
      message: string;
      errorName: string;
      durationSec?: number;
      maxDurationSec?: number;
    };

interface WorkerGlobalLike {
  onmessage: ((event: MessageEvent<AudioTranscribeWorkerRequest>) => void) | null;
  postMessage: (message: AudioTranscribeWorkerMessage) => void;
}

const workerScope = globalThis as unknown as WorkerGlobalLike;

workerScope.onmessage = async (event: MessageEvent<AudioTranscribeWorkerRequest>) => {
  const req = event.data;
  const { id, pcmBuffer, sampleRate } = req;

  try {
    const monoSamples = new Float32Array(pcmBuffer);

    if (req.kind === 'hum') {
      const score = Score.fromJSON(req.scoreJson);
      const { nextScore, detectedNotes } = await transcribeHumBufferIntoScore(
        score,
        req.target,
        monoSamples,
        sampleRate,
        req.playbackSpeed,
        req.startMeasure,
        req.recordingQuarterMs,
        req.clickAligned,
      );
      workerScope.postMessage({
        id,
        type: 'hum-result',
        payload: {
          scoreJson: nextScore.toJSON(),
          detectedNotes,
        },
      });
      return;
    }

    const result = await transcribeAudioPcmToScore(monoSamples, sampleRate, {
      ...req.options,
      onProgress: (stage, progress) => {
        workerScope.postMessage({ id, type: 'progress', stage, progress });
      },
    });

    const payload: AudioTranscribeWorkerSuccessPayload = {
      scoreJson: result.score.toJSON(),
      acousticNotes: result.acousticNotes,
      pedalSpans: result.pedalSpans,
      profile: result.profile,
      beatMap: {
        bpm: result.beatMap.bpm,
        timeSignature: result.beatMap.timeSignature,
        pickupQuarters: result.beatMap.pickupQuarters,
        beatTimesSec: result.beatMap.beatTimesSec,
        gridResidual: result.beatMap.gridResidual,
      },
      measureConfidence: result.measureConfidence,
      measureAudioSpans: result.measureAudioSpans,
    };

    workerScope.postMessage({ id, type: 'result', payload });
  } catch (err) {
    if (err instanceof AudioDurationLimitError) {
      workerScope.postMessage({
        id,
        type: 'error',
        errorName: 'AudioDurationLimitError',
        message: err.message,
        durationSec: err.durationSec,
        maxDurationSec: err.maxDurationSec,
      });
      return;
    }

    const message = err instanceof Error ? err.message : 'Audio transcription failed in worker';
    const errorName = err instanceof Error ? err.name : 'Error';
    workerScope.postMessage({ id, type: 'error', errorName, message });
  }
};
