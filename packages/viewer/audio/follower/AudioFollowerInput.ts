import { setWebAudioSessionType } from '../iosAudioSession';
import { FollowerInstrumentProfile, FollowerObservationFrame } from './ScoreFollowerEngine';
import { buildHarmonicChroma } from './scoreCompiler';
import { SpectralFeatureExtractor } from './spectralFeatures';

export type FollowerInputSource = 'microphone' | 'midi';

export interface AudioFollowerInputOptions {
  instrumentProfile?: FollowerInstrumentProfile;
  source?: FollowerInputSource;
  fftSize?: number;
}

/**
 * Manages live audio capture (Web Audio API microphone stream) and/or Web MIDI
 * note tracking for the Page Turner, producing `FollowerObservationFrame` snapshots
 * on demand.
 */
export class AudioFollowerInput {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private stream: MediaStream | null = null;
  private timeDomainBuf: Float32Array | null = null;
  private extractor: SpectralFeatureExtractor | null = null;

  private isRunning = false;
  private instrumentProfile: FollowerInstrumentProfile;
  private source: FollowerInputSource;
  private readonly fftSize: number;

  /** Currently held MIDI note numbers when using the Web MIDI fast-path. */
  private readonly activeMidiNotes = new Set<number>();
  private newlyAttackedMidiFlag = false;

  constructor(options: AudioFollowerInputOptions = {}) {
    this.instrumentProfile = options.instrumentProfile ?? 'piano';
    this.source = options.source ?? 'microphone';
    this.fftSize = options.fftSize ?? 2048;
  }

  setInstrumentProfile(profile: FollowerInstrumentProfile): void {
    this.instrumentProfile = profile;
    this.extractor?.setInstrumentProfile(profile);
    if (this.highpass && this.audioCtx) {
      this.highpass.frequency.value = profile === 'violin' ? 160 : 25;
    }
  }

  setSource(source: FollowerInputSource): void {
    this.source = source;
  }

  /** Record a Web MIDI Note-On event (used when `source === 'midi'` or hybrid). */
  onMidiNoteOn(midi: number): void {
    this.activeMidiNotes.add(midi);
    this.newlyAttackedMidiFlag = true;
  }

  /** Record a Web MIDI Note-Off event. */
  onMidiNoteOff(midi: number): void {
    this.activeMidiNotes.delete(midi);
  }

  async start(): Promise<{ success: boolean; error?: string }> {
    this.activeMidiNotes.clear();
    this.newlyAttackedMidiFlag = false;

    if (this.source === 'midi') {
      this.isRunning = true;
      return { success: true };
    }

    try {
      setWebAudioSessionType('play-and-record', false);
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioContextCtor();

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

      const mediaSource = this.audioCtx.createMediaStreamSource(this.stream);

      this.highpass = this.audioCtx.createBiquadFilter();
      this.highpass.type = 'highpass';
      this.highpass.frequency.value = this.instrumentProfile === 'violin' ? 160 : 25;
      this.highpass.Q.value = 0.7;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = this.fftSize;
      this.analyser.smoothingTimeConstant = 0.0;

      mediaSource.connect(this.highpass);
      this.highpass.connect(this.analyser);

      this.timeDomainBuf = new Float32Array(this.fftSize);
      this.extractor = new SpectralFeatureExtractor({
        sampleRate: this.audioCtx.sampleRate,
        fftSize: this.fftSize,
        instrumentProfile: this.instrumentProfile,
      });

      this.isRunning = true;
      return { success: true };
    } catch (err: unknown) {
      console.error('Failed to start Page Turner audio input:', err);
      return {
        success: false,
        error: err instanceof Error ? err.name : 'UnknownError',
      };
    }
  }

  stop(): void {
    this.isRunning = false;
    this.activeMidiNotes.clear();
    this.newlyAttackedMidiFlag = false;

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
    this.extractor = null;
    setWebAudioSessionType('playback', false);
  }

  /**
   * Reads the latest audio/MIDI state and returns a `FollowerObservationFrame`.
   */
  readObservationFrame(timeSec: number): FollowerObservationFrame | null {
    if (!this.isRunning) return null;

    // 1. If Web MIDI notes are active (or MIDI-only mode), build a high-confidence MIDI observation
    if (this.source === 'midi' || this.activeMidiNotes.size > 0) {
      const activeMidis = Array.from(this.activeMidiNotes).sort((a, b) => a - b);
      const isSilence = activeMidis.length === 0;
      const chroma = buildHarmonicChroma(activeMidis);
      const onsetStrength = this.newlyAttackedMidiFlag ? 1.0 : 0.1;
      this.newlyAttackedMidiFlag = false;

      return {
        timeSec,
        rms: isSilence ? 0 : 0.5,
        pitchMidiFloat: activeMidis.length === 1 ? activeMidis[0] : null,
        pitchClarity: activeMidis.length === 1 ? 1.0 : 0.5,
        chroma,
        onsetChroma: chroma,
        onsetStrength,
        activeMidis,
      };
    }

    // 2. Acoustic Microphone Extraction
    if (!this.analyser || !this.timeDomainBuf || !this.extractor) return null;

    this.analyser.getFloatTimeDomainData(
      this.timeDomainBuf as unknown as Parameters<AnalyserNode['getFloatTimeDomainData']>[0],
    );

    return this.extractor.extractFrame(this.timeDomainBuf, timeSec);
  }
}
