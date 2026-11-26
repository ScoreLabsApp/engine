/**
 * Browser Audio File Decoder & Web-Worker Client (`transcribeAudioFileToScore`).
 *
 * Decodes `.mp3`, `.wav`, `.m4a`, `.flac`, `.ogg`, `.webm`, and `.aac` files in the
 * browser via Web Audio (`AudioContext.decodeAudioData`), enforces the 5-minute v1
 * duration cap (`MAX_AUDIO_DURATION_SEC = 300`), and transfers the mono PCM `ArrayBuffer`
 * zero-copy into `audioTranscribeWorker.ts` for off-main-thread ONNX inference.
 */
import { Score } from '../../models/Score';
import {
  AudioTranscriptionResult,
  TranscribeAudioOptions,
  transcribeAudioPcmToScore,
  transcribeHumBufferIntoScore,
} from '../../src/utils/audioTranscribe/audioScoreBuilder';
import type { BeatMapResult } from '../../src/utils/audioTranscribe/beatAndMeterTracker';
import type { RecordedMidiNote, TranscribeStaffTarget } from '../../src/utils/transcribe';
import { AudioDurationLimitError, MAX_AUDIO_DURATION_SEC } from './audioDsp';
import type {
  AudioTranscribeHumWorkerRequest,
  AudioTranscribeWorkerMessage,
  AudioTranscribeWorkerRequest,
  SerializedBeatMap,
} from './audioTranscribeWorker';

export const SUPPORTED_AUDIO_EXTENSIONS = [
  '.mp3',
  '.wav',
  '.m4a',
  '.flac',
  '.ogg',
  '.webm',
  '.aac',
] as const;

export const AUDIO_FILE_ACCEPT =
  '.mp3,.wav,.m4a,.flac,.ogg,.webm,.aac,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/flac,audio/ogg,audio/webm,audio/aac';

export function isSupportedAudioFile(file: { name: string; type?: string }): boolean {
  const lower = file.name.toLowerCase();

  if (SUPPORTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return true;
  }

  const mime = (file.type || '').toLowerCase();
  return mime.startsWith('audio/');
}

export interface BrowserAudioTranscribeOptions extends TranscribeAudioOptions {
  signal?: AbortSignal;
}

function hydrateBeatMap(serialized: SerializedBeatMap): BeatMapResult {
  const beats = serialized.beatTimesSec;
  const fallbackBeatSec = 60 / Math.max(20, serialized.bpm || 100);

  const secToQuarter = (sec: number): number => {
    if (beats.length < 2) return sec / fallbackBeatSec;
    if (sec <= beats[0]) {
      const span = Math.max(0.05, beats[1] - beats[0]);
      return (sec - beats[0]) / span;
    }

    const lastIdx = beats.length - 1;

    if (sec >= beats[lastIdx]) {
      const span = Math.max(0.05, beats[lastIdx] - beats[lastIdx - 1]);
      return lastIdx + (sec - beats[lastIdx]) / span;
    }

    let lo = 0;
    let hi = lastIdx;

    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (beats[mid] <= sec) lo = mid;
      else hi = mid;
    }

    const span = Math.max(1e-4, beats[lo + 1] - beats[lo]);
    return lo + (sec - beats[lo]) / span;
  };

  const quarterToSec = (quarter: number): number => {
    if (beats.length < 2) return quarter * fallbackBeatSec;
    if (quarter <= 0) {
      const span = Math.max(0.05, beats[1] - beats[0]);
      return beats[0] + quarter * span;
    }

    const lastIdx = beats.length - 1;

    if (quarter >= lastIdx) {
      const span = Math.max(0.05, beats[lastIdx] - beats[lastIdx - 1]);
      return beats[lastIdx] + (quarter - lastIdx) * span;
    }

    const idx = Math.floor(quarter);
    const frac = quarter - idx;
    return beats[idx] + frac * (beats[idx + 1] - beats[idx]);
  };

  return {
    ...serialized,
    secToQuarter,
    quarterToSec,
  };
}

export async function decodeAudioBlobToMonoPcm(
  blob: Blob,
  maxDurationSec = MAX_AUDIO_DURATION_SEC,
): Promise<{ monoSamples: Float32Array; sampleRate: number; durationSec: number }> {
  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;

  if (!AudioCtx) {
    throw new Error('Web Audio API is not available in this browser');
  }

  const arrayBuffer = await blob.arrayBuffer();
  const ctx = new AudioCtx();
  let audioBuffer: AudioBuffer;

  try {
    audioBuffer = await ctx.decodeAudioData(arrayBuffer);
  } catch (err) {
    throw new Error('Unsupported or corrupted audio file', { cause: err });
  } finally {
    void ctx.close().catch(() => undefined);
  }

  if (audioBuffer.duration > maxDurationSec + 0.5) {
    throw new AudioDurationLimitError(audioBuffer.duration, maxDurationSec);
  }

  const length = audioBuffer.length;
  const channels = audioBuffer.numberOfChannels;
  const mono = new Float32Array(length);

  if (channels <= 1) {
    mono.set(audioBuffer.getChannelData(0));
  } else {
    const scale = 1 / channels;

    for (let ch = 0; ch < channels; ch++) {
      const data = audioBuffer.getChannelData(ch);

      for (let i = 0; i < length; i++) {
        mono[i] += data[i] * scale;
      }
    }
  }

  return {
    monoSamples: mono,
    sampleRate: audioBuffer.sampleRate,
    durationSec: audioBuffer.duration,
  };
}

let nextWorkerReqId = 1;

export async function runPcmTranscriptionInWorker(
  monoSamples: Float32Array,
  sampleRate: number,
  options: BrowserAudioTranscribeOptions = {},
): Promise<AudioTranscriptionResult> {
  const { signal, onProgress, ...serializableOptions } = options;

  if (signal?.aborted) {
    throw new DOMException('Transcription cancelled', 'AbortError');
  }

  if (typeof Worker === 'undefined') {
    return transcribeAudioPcmToScore(monoSamples, sampleRate, options);
  }

  let worker: Worker;

  try {
    worker = new Worker(new URL('./audioTranscribeWorker.ts', import.meta.url), {
      type: 'module',
    });
  } catch {
    return transcribeAudioPcmToScore(monoSamples, sampleRate, options);
  }

  let resolve!: (value: AudioTranscriptionResult) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<AudioTranscriptionResult>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const reqId = nextWorkerReqId++;

  const cleanup = () => {
    worker.onmessage = null;
    worker.onerror = null;
    worker.terminate();
  };

  const onAbort = () => {
    cleanup();
    reject(new DOMException('Transcription cancelled', 'AbortError'));
  };

  if (signal) {
    signal.addEventListener('abort', onAbort, { once: true });
  }

  worker.onmessage = (event: MessageEvent<AudioTranscribeWorkerMessage>) => {
    const msg = event.data;
    if (!msg || msg.id !== reqId) return;

    if (msg.type === 'progress') {
      onProgress?.(msg.stage, msg.progress);
      return;
    }

    if (signal) signal.removeEventListener('abort', onAbort);
    cleanup();

    if (msg.type === 'error') {
      if (
        msg.errorName === 'AudioDurationLimitError' &&
        typeof msg.durationSec === 'number' &&
        typeof msg.maxDurationSec === 'number'
      ) {
        reject(new AudioDurationLimitError(msg.durationSec, msg.maxDurationSec));
      } else {
        reject(new Error(msg.message));
      }
      return;
    }

    if (msg.type === 'result') {
      try {
        const score = Score.fromJSON(msg.payload.scoreJson).withAutoBeam() as Score;
        resolve({
          score,
          acousticNotes: msg.payload.acousticNotes,
          pedalSpans: msg.payload.pedalSpans,
          profile: msg.payload.profile,
          beatMap: hydrateBeatMap(msg.payload.beatMap),
          measureConfidence: msg.payload.measureConfidence,
          measureAudioSpans: msg.payload.measureAudioSpans,
        });
      } catch (err) {
        reject(new Error('Failed to reconstruct transcribed score', { cause: err }));
      }
    }
  };

  worker.onerror = (event: ErrorEvent) => {
    if (signal) signal.removeEventListener('abort', onAbort);
    cleanup();
    reject(
      new Error(event.message || 'Audio transcription worker crashed', { cause: event.error }),
    );
  };

  // Ensure we transfer an unshared ArrayBuffer zero-copy into the Worker
  const transferablePcm =
    monoSamples.byteOffset === 0 && monoSamples.byteLength === monoSamples.buffer.byteLength
      ? monoSamples
      : new Float32Array(monoSamples);

  const req: AudioTranscribeWorkerRequest = {
    id: reqId,
    pcmBuffer: transferablePcm.buffer as ArrayBuffer,
    sampleRate,
    options: serializableOptions,
  };

  try {
    worker.postMessage(req, [req.pcmBuffer]);
  } catch (err) {
    if (signal) signal.removeEventListener('abort', onAbort);
    cleanup();
    reject(new Error('Failed to send audio buffer to worker', { cause: err }));
  }

  return promise;
}

export async function transcribeAudioFileToScore(
  file: File | Blob,
  options: BrowserAudioTranscribeOptions = {},
): Promise<AudioTranscriptionResult> {
  const maxDur = options.maxDurationSec ?? MAX_AUDIO_DURATION_SEC;
  options.onProgress?.('decoding', 0.04);

  const defaultTitle =
    'name' in file && typeof file.name === 'string' && file.name.trim()
      ? file.name.replace(/\.[^/.]+$/, '')
      : 'Transcribed Score';

  const { monoSamples, sampleRate } = await decodeAudioBlobToMonoPcm(file, maxDur);

  return runPcmTranscriptionInWorker(monoSamples, sampleRate, {
    ...options,
    title: options.title || defaultTitle,
    maxDurationSec: maxDur,
  });
}

/**
 * Offloads `transcribeHumBufferIntoScore` (SwiftF0 + solo_hcqt + vocal_calib + Viterbi)
 * into `audioTranscribeWorker.ts` so mobile/desktop UI never blocks during transcription.
 * Falls back cleanly to main-thread execution when Web Workers are unavailable (e.g. unit tests).
 */
export async function runHumTranscriptionInWorker(
  score: Score,
  target: TranscribeStaffTarget,
  monoSamples: Float32Array,
  sampleRate: number,
  playbackSpeed: number,
  startMeasure = 0,
  recordingQuarterMs?: number,
  clickAligned = true,
): Promise<{ nextScore: Score; detectedNotes: RecordedMidiNote[] }> {
  if (monoSamples.length === 0 || sampleRate <= 0) {
    return { nextScore: score, detectedNotes: [] };
  }

  if (typeof Worker === 'undefined') {
    return transcribeHumBufferIntoScore(
      score,
      target,
      monoSamples,
      sampleRate,
      playbackSpeed,
      startMeasure,
      recordingQuarterMs,
      clickAligned,
    );
  }

  let worker: Worker;

  try {
    worker = new Worker(new URL('./audioTranscribeWorker.ts', import.meta.url), {
      type: 'module',
    });
  } catch {
    return transcribeHumBufferIntoScore(
      score,
      target,
      monoSamples,
      sampleRate,
      playbackSpeed,
      startMeasure,
      recordingQuarterMs,
      clickAligned,
    );
  }

  const reqId = nextWorkerReqId++;

  return new Promise<{ nextScore: Score; detectedNotes: RecordedMidiNote[] }>((resolve, reject) => {
    const cleanup = () => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    };

    worker.onmessage = (event: MessageEvent<AudioTranscribeWorkerMessage>) => {
      const msg = event.data;
      if (!msg || msg.id !== reqId) return;
      if (msg.type === 'progress') return;

      cleanup();

      if (msg.type === 'error') {
        reject(new Error(msg.message));
        return;
      }

      if (msg.type === 'hum-result') {
        try {
          const nextScore = Score.fromJSON(msg.payload.scoreJson);
          resolve({ nextScore, detectedNotes: msg.payload.detectedNotes });
        } catch (err) {
          reject(new Error('Failed to reconstruct hum-transcribed score', { cause: err }));
        }
      }
    };

    worker.onerror = (event: ErrorEvent) => {
      cleanup();
      reject(
        new Error(event.message || 'Hum transcription worker crashed', { cause: event.error }),
      );
    };

    const transferablePcm =
      monoSamples.byteOffset === 0 && monoSamples.byteLength === monoSamples.buffer.byteLength
        ? monoSamples
        : new Float32Array(monoSamples);

    const req: AudioTranscribeHumWorkerRequest = {
      kind: 'hum',
      id: reqId,
      pcmBuffer: transferablePcm.buffer as ArrayBuffer,
      sampleRate,
      scoreJson: score.toJSON(),
      target,
      playbackSpeed,
      startMeasure,
      recordingQuarterMs,
      clickAligned,
    };

    try {
      worker.postMessage(req, [req.pcmBuffer]);
    } catch (err) {
      cleanup();
      reject(new Error('Failed to send hum audio buffer to worker', { cause: err }));
    }
  });
}
