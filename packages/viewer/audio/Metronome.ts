import * as Tone from 'tone';

/**
 * An audible click track for the recording flows (MIDI transcription and
 * Hum-to-Score).
 *
 * Clicks are scheduled ahead of time on the Web Audio clock, not fired straight
 * from a `setInterval` callback — the recording loop re-renders React on every
 * pitch frame and runs the pitch detector on the main thread, which makes a
 * naive interval audibly stutter. A ~120ms look-ahead keeps the pulse dead
 * steady regardless of main-thread jank.
 */
export interface MetronomeOptions {
  /** Note played on the first beat of each measure. */
  accentNote?: string;
  /** Note played on the other beats. */
  beatNote?: string;
  /**
   * `'membrane'` (default): low pitched drum pulse (good for MIDI keyboard).
   * `'click'`: ultra-short (~14 ms) high-frequency woodblock tick (2.4–3.2 kHz),
   * well above vocal fundamentals so phone speaker bleed never corrupts pitch detection.
   */
  sound?: 'membrane' | 'click';
}

export interface MetronomeStartOptions {
  /** Milliseconds between beats. */
  beatMs: number;
  /** Beats per measure; beat 0 of each is accented. */
  beatsPerMeasure: number;
  /**
   * Fire this many count-in beats before `onCountInComplete`. Beat 0 sounds
   * immediately on `start()`. Omit for a plain click track with no count-in.
   */
  countInBeats?: number;
  /**
   * Called once, aligned to the audio clock, on the downbeat *after* the
   * count-in beats — i.e. when recording should begin.
   */
  onCountInComplete?: () => void;
  /** Called on every audible beat with its 0-based index. */
  onBeat?: (beatIndex: number) => void;
  /**
   * Audio-clock time of the first beat, to continue an existing pulse in phase
   * (e.g. right where a playback's last bar ends). Defaults to now.
   */
  startAt?: number;
}

const LOOKAHEAD_SECONDS = 0.12;
const PUMP_INTERVAL_MS = 25;

export class Metronome {
  private synth: Tone.MembraneSynth | Tone.Synth | null = null;
  private pump: number | null = null;
  private readonly accentNote: string;
  private readonly beatNote: string;
  private readonly sound: 'membrane' | 'click';

  private beatIndex = 0;
  private beatsPerMeasure = 4;
  private beatSeconds = 0.5;
  private nextBeatTime = 0;
  private countInBeats: number | null = null;
  private countInFired = false;
  private onCountInComplete?: () => void;
  private onBeat?: (beatIndex: number) => void;
  private scheduledCallbacks: number[] = [];

  constructor(options: MetronomeOptions = {}) {
    this.sound = options.sound ?? 'membrane';
    this.accentNote = options.accentNote ?? (this.sound === 'click' ? 'G7' : 'C2');
    this.beatNote = options.beatNote ?? (this.sound === 'click' ? 'D7' : 'G1');
  }

  start(options: MetronomeStartOptions): void {
    this.stop();

    this.beatsPerMeasure = Math.max(1, options.beatsPerMeasure);
    this.beatSeconds = Math.max(0.05, options.beatMs / 1000);
    this.countInBeats = options.countInBeats ?? null;
    this.onCountInComplete = options.onCountInComplete;
    this.onBeat = options.onBeat;
    this.beatIndex = 0;
    this.countInFired = false;

    this.synth =
      this.sound === 'click'
        ? new Tone.Synth({
            oscillator: { type: 'triangle' },
            envelope: { attack: 0.001, decay: 0.014, sustain: 0, release: 0.005 },
          }).toDestination()
        : new Tone.MembraneSynth({
            pitchDecay: 0.006,
            octaves: 2,
            envelope: { attack: 0.001, decay: 0.12, sustain: 0 },
          }).toDestination();

    this.nextBeatTime = options.startAt ?? Tone.now() + 0.06;
    // A start time already past keeps its phase: skip whole beats, not part of one.
    while (this.nextBeatTime < Tone.now()) {
      this.nextBeatTime += this.beatSeconds;
      this.beatIndex += 1;
    }
    this.tick();
    this.pump = window.setInterval(() => this.tick(), PUMP_INTERVAL_MS);
  }

  stop(): void {
    if (this.pump !== null) {
      window.clearInterval(this.pump);
      this.pump = null;
    }
    for (const id of this.scheduledCallbacks) window.clearTimeout(id);
    this.scheduledCallbacks = [];
    if (this.synth) {
      try {
        this.synth.dispose();
      } catch {
        // ignore disposal errors
      }
      this.synth = null;
    }
  }

  /** Schedule every beat whose time falls inside the look-ahead window. */
  private tick(): void {
    if (!this.synth) return;
    const horizon = Tone.now() + LOOKAHEAD_SECONDS;

    while (this.nextBeatTime < horizon) {
      const beatIndex = this.beatIndex;
      const time = this.nextBeatTime;
      const accent = beatIndex % this.beatsPerMeasure === 0;

      this.synth.triggerAttackRelease(accent ? this.accentNote : this.beatNote, '32n', time);
      this.fireAtAudioTime(time, () => this.onBeat?.(beatIndex));

      // The first beat past the count-in is the recording downbeat.
      if (!this.countInFired && beatIndex === this.countInBeats) {
        this.countInFired = true;
        const callback = this.onCountInComplete;
        this.fireAtAudioTime(time, () => callback?.());
      }

      this.beatIndex += 1;
      this.nextBeatTime += this.beatSeconds;
    }
  }

  /** Run `callback` on the main thread as close as possible to audio time `t`. */
  private fireAtAudioTime(t: number, callback: () => void): void {
    const delayMs = Math.max(0, (t - Tone.now()) * 1000);
    const id = window.setTimeout(() => {
      this.scheduledCallbacks = this.scheduledCallbacks.filter((x) => x !== id);
      callback();
    }, delayMs);
    this.scheduledCallbacks.push(id);
  }
}
