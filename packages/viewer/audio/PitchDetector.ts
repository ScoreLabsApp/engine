/**
 * Real-time pitch detection using the Web Audio API.
 *
 * Uses the McLeod Pitch Method (MPM, see ./mpm.ts): compared to a bare
 * autocorrelation this is far more robust for the sung/hummed voice — it
 * suppresses octave errors and reports a clarity value that callers can use to
 * reject unvoiced or noisy frames.
 */
import { setWebAudioSessionType } from './iosAudioSession';
import { detectPitchMpm } from './mpm';

const DEFAULT_MIN_FREQUENCY = 65; // ~C2
const DEFAULT_MAX_FREQUENCY = 1200; // ~D6
const DEFAULT_MIN_CLARITY = 0.9;

export interface PitchReading {
  /** Detected fundamental frequency in Hz. */
  frequency: number;
  /** Nearest MIDI note number (integer). */
  midi: number;
  /** Fractional MIDI note number (before rounding). */
  midiFloat: number;
  /** Cents deviation from the nearest semitone (-50..+50). */
  cents: number;
  /** Periodicity confidence in 0..1 (higher = cleaner pitch). */
  clarity: number;
}

export interface PitchDetectorOptions {
  minFrequency?: number;
  maxFrequency?: number;
  minClarity?: number;
  /** Also record the raw microphone audio (for collecting training data). */
  captureAudio?: boolean;
}

export interface CapturedAudio {
  blob: Blob;
  mimeType: string;
}

export interface CapturedPcm {
  samples: Float32Array;
  sampleRate: number;
}

const MAX_PCM_CAPTURE_SEC = 300;
const PCM_WORKLET_REL_PATH = '/worklets/pcm-capture-processor.js';

function resolveWorkletUrl(): string {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const baseUrl = metaEnv?.BASE_URL;

  if (baseUrl && baseUrl !== '/') {
    return `${baseUrl.replace(/\/$/, '')}${PCM_WORKLET_REL_PATH}`;
  }
  return PCM_WORKLET_REL_PATH;
}

export class PitchDetector {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private pcmNode: ScriptProcessorNode | null = null;
  private muteGain: GainNode | null = null;
  private stream: MediaStream | null = null;
  private dataArray: Float32Array | null = null;
  private nsdf: Float32Array | null = null;
  private isRunning = false;
  private lastLevel = 0;

  private isCapturingPcm = false;
  private pcmChunks: Float32Array[] = [];
  private pcmTotalSamples = 0;
  private pcmSampleRate = 44100;

  private readonly minFrequency: number;
  private readonly maxFrequency: number;
  private readonly minClarity: number;
  private readonly captureAudio: boolean;

  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];

  constructor(options: PitchDetectorOptions = {}) {
    this.minFrequency = options.minFrequency ?? DEFAULT_MIN_FREQUENCY;
    this.maxFrequency = options.maxFrequency ?? DEFAULT_MAX_FREQUENCY;
    this.minClarity = options.minClarity ?? DEFAULT_MIN_CLARITY;
    this.captureAudio = options.captureAudio ?? false;
  }

  async start(): Promise<{ success: boolean; error?: string }> {
    try {
      setWebAudioSessionType('play-and-record', false);
      this.audioCtx = new (
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      )();
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const source = this.audioCtx.createMediaStreamSource(this.stream);

      // Roll off sub-bass rumble / handling noise below the vocal range.
      this.highpass = this.audioCtx.createBiquadFilter();
      this.highpass.type = 'highpass';
      this.highpass.frequency.value = Math.max(40, this.minFrequency * 0.75);
      this.highpass.Q.value = 0.7;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 2048;

      source.connect(this.highpass);
      this.highpass.connect(this.analyser);

      this.pcmSampleRate = this.audioCtx.sampleRate || 44100;
      this.pcmChunks = [];
      this.pcmTotalSamples = 0;
      this.isCapturingPcm = false;

      const maxSamples = Math.ceil(this.pcmSampleRate * MAX_PCM_CAPTURE_SEC);

      const appendPcmChunk = (chunk: Float32Array) => {
        if (!this.isCapturingPcm || this.pcmTotalSamples >= maxSamples) return;
        const remaining = maxSamples - this.pcmTotalSamples;
        const take = Math.min(chunk.length, remaining);

        if (take > 0) {
          this.pcmChunks.push(take === chunk.length ? chunk : chunk.slice(0, take));
          this.pcmTotalSamples += take;
        }
      };

      let workletAttached = false;

      if (
        this.audioCtx.audioWorklet &&
        typeof this.audioCtx.audioWorklet.addModule === 'function' &&
        typeof AudioWorkletNode !== 'undefined' &&
        typeof this.audioCtx.createGain === 'function' &&
        this.audioCtx.destination
      ) {
        try {
          await this.audioCtx.audioWorklet.addModule(resolveWorkletUrl());
          const worklet = new AudioWorkletNode(this.audioCtx, 'pcm-capture-processor', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [1],
          });
          this.muteGain = this.audioCtx.createGain();
          this.muteGain.gain.value = 0;
          worklet.port.onmessage = (ev: MessageEvent<Float32Array>) => {
            if (ev.data instanceof Float32Array) {
              appendPcmChunk(ev.data);
            }
          };
          this.highpass.connect(worklet);
          worklet.connect(this.muteGain);
          this.muteGain.connect(this.audioCtx.destination);
          this.workletNode = worklet;
          workletAttached = true;
        } catch {
          this.workletNode = null;
          this.muteGain = null;
        }
      }

      if (
        !workletAttached &&
        typeof this.audioCtx.createScriptProcessor === 'function' &&
        typeof this.audioCtx.createGain === 'function' &&
        this.audioCtx.destination
      ) {
        try {
          this.pcmNode = this.audioCtx.createScriptProcessor(2048, 1, 1);
          this.muteGain = this.audioCtx.createGain();
          this.muteGain.gain.value = 0;

          this.pcmNode.onaudioprocess = (ev: AudioProcessingEvent) => {
            if (!this.isCapturingPcm || this.pcmTotalSamples >= maxSamples) return;
            const input = ev.inputBuffer.getChannelData(0);
            const remaining = maxSamples - this.pcmTotalSamples;
            const take = Math.min(input.length, remaining);

            if (take > 0) {
              const copy = new Float32Array(take);
              copy.set(input.subarray(0, take));
              this.pcmChunks.push(copy);
              this.pcmTotalSamples += take;
            }
          };
          this.highpass.connect(this.pcmNode);
          this.pcmNode.connect(this.muteGain);
          this.muteGain.connect(this.audioCtx.destination);
        } catch {
          this.pcmNode = null;
          this.muteGain = null;
        }
      }

      this.dataArray = new Float32Array(this.analyser.fftSize);
      this.nsdf = new Float32Array(this.analyser.fftSize);

      if (this.captureAudio && typeof MediaRecorder !== 'undefined') {
        try {
          this.recordedChunks = [];
          this.mediaRecorder = new MediaRecorder(this.stream);
          this.mediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) this.recordedChunks.push(event.data);
          };
          this.mediaRecorder.start(1000);
        } catch (recorderErr) {
          console.warn('Audio capture unavailable:', recorderErr);
          this.mediaRecorder = null;
        }
      }

      this.isRunning = true;
      return { success: true };
    } catch (err: unknown) {
      console.error('Failed to start pitch detection:', err);
      return { success: false, error: err instanceof Error ? err.name : 'UnknownError' };
    }
  }

  stop(): void {
    this.isRunning = false;
    this.isCapturingPcm = false;
    if (this.workletNode) {
      try {
        this.workletNode.port.postMessage({ type: 'stop' });
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {
        // ignore
      }
      this.workletNode = null;
    }
    if (this.pcmNode) {
      this.pcmNode.onaudioprocess = null;
      try {
        this.pcmNode.disconnect();
      } catch {
        // ignore
      }
      this.pcmNode = null;
    }
    if (this.muteGain) {
      try {
        this.muteGain.disconnect();
      } catch {
        // ignore
      }
      this.muteGain = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.mediaRecorder = null;
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
    this.analyser = null;
    this.highpass = null;
    setWebAudioSessionType('playback', false);
  }

  /**
   * Starts recording sample-accurate mono PCM (called right after metronome count-in
   * completes so sample 0 aligns with beat 0 of the take).
   */
  beginPcmCapture(): void {
    this.pcmChunks = [];
    this.pcmTotalSamples = 0;
    this.isCapturingPcm = true;
    try {
      this.workletNode?.port.postMessage({ type: 'start' });
    } catch {
      // ignore
    }
  }

  /**
   * Stops PCM capture and returns the contiguous mono `Float32Array` take buffer.
   */
  consumeCapturedPcm(): CapturedPcm | null {
    this.isCapturingPcm = false;
    try {
      this.workletNode?.port.postMessage({ type: 'stop' });
    } catch {
      // ignore
    }
    if (this.pcmTotalSamples === 0 || this.pcmChunks.length === 0) {
      this.pcmChunks = [];
      return null;
    }

    const merged = new Float32Array(this.pcmTotalSamples);
    let offset = 0;

    for (const chunk of this.pcmChunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    this.pcmChunks = [];
    this.pcmTotalSamples = 0;
    return {
      samples: merged,
      sampleRate: this.pcmSampleRate,
    };
  }

  /**
   * Stop the audio capture (if any) and return the recording. Call this *before*
   * `stop()`, while the stream is still live. Returns `null` when capture was
   * not requested or nothing was recorded.
   */
  async stopAudioCapture(): Promise<CapturedAudio | null> {
    const recorder = this.mediaRecorder;
    if (!recorder) return null;
    this.mediaRecorder = null;

    if (recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.addEventListener('stop', () => resolve(), { once: true });
        try {
          recorder.stop();
        } catch {
          resolve();
        }
      });
    }

    if (this.recordedChunks.length === 0) return null;
    const mimeType = recorder.mimeType || this.recordedChunks[0].type || 'audio/webm';
    const blob = new Blob(this.recordedChunks, { type: mimeType });
    this.recordedChunks = [];
    return { blob, mimeType };
  }

  /** Current waveform data for visualisation. */
  getTimeDomainData(): Float32Array | null {
    if (!this.isRunning || !this.analyser || !this.dataArray) return null;
    this.analyser.getFloatTimeDomainData(
      this.dataArray as unknown as Parameters<AnalyserNode['getFloatTimeDomainData']>[0],
    );
    return this.dataArray;
  }

  /**
   * Raw RMS of the frame the last `getReading()` analysed, voiced or not. The hum segmenter
   * uses its dips to hear a repeated note being sung again.
   */
  getLastLevel(): number {
    return this.lastLevel;
  }

  /** RMS input level in a rough 0..1 range, for a mic level meter. */
  getInputLevel(): number {
    const data = this.getTimeDomainData();
    if (!data) return 0;
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    return Math.min(1, rms * 6);
  }

  /**
   * Full pitch reading, or `null` when the frame is too quiet, too noisy or
   * below the configured clarity threshold.
   */
  getReading(): PitchReading | null {
    if (!this.isRunning || !this.audioCtx || !this.nsdf) return null;

    const data = this.getTimeDomainData();
    if (!data) return null;

    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    this.lastLevel = rms;
    if (rms < 0.01) return null; // silence / unvoiced

    const result = detectPitchMpm(
      data,
      this.audioCtx.sampleRate,
      { minFrequency: this.minFrequency, maxFrequency: this.maxFrequency },
      this.nsdf,
    );
    if (!result) return null;

    const { frequency, clarity } = result;

    if (
      frequency < this.minFrequency ||
      frequency > this.maxFrequency ||
      clarity < this.minClarity ||
      !Number.isFinite(frequency)
    ) {
      return null;
    }

    const midiFloat = 69 + 12 * Math.log2(frequency / 440);
    const midi = Math.round(midiFloat);
    const cents = Math.round((midiFloat - midi) * 100);
    return { frequency, midi, midiFloat, cents, clarity };
  }

  /** Backwards-compatible helper: nearest MIDI note number, or `null`. */
  getPitch(): number | null {
    return this.getReading()?.midi ?? null;
  }
}
