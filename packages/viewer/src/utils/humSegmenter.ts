/**
 * Turns a stream of per-frame pitch readings (from `PitchDetector`) into a list
 * of discrete note events — the same shape as a recorded MIDI performance —
 * for the voice quantiser (`applyHumTranscriptionToScore` in `./humTranscription`).
 *
 * Monophonic: at most one note is "open" at a time. A note ends when the pitch
 * moves to a different semitone and holds there, when the input goes unvoiced
 * for longer than `silenceMs`, or — when the caller passes frame levels — when
 * the same pitch is sung again: the level dips well below the note's peak and
 * comes back, which is how "E E" or "hm-hm" sounds.
 *
 * Pure and DOM-free for unit testing — callers pump it with `push()` on their
 * own clock and read `getNotes()` after `flush()`.
 */
import { PitchSmoother, median } from './humToScoreUtils';
import { RecordedMidiNote } from './transcribe';

export interface HumSegmenterOptions {
  /** A new pitch must persist this long (ms) before it splits the current note. */
  changeHoldMs?: number;
  /** Unvoiced gap (ms) that ends the current note. */
  silenceMs?: number;
  /** Notes shorter than this (ms) are discarded as noise. */
  minNoteMs?: number;
  /** How far (ms) past the last voiced frame a note is allowed to ring out. */
  releaseTailMs?: number;
  /** Fixed velocity written for every note. */
  velocity?: number;
  /**
   * Detection latency (ms) subtracted from a note boundary that is triggered by
   * a pitch *change*. Smoothing plus the analysis buffer make a new pitch land
   * roughly this late, so without compensation every note-to-note boundary drifts
   * forward and the rhythm quantises a subdivision sharp.
   */
  latencyCompensationMs?: number;
  /**
   * Analysis-window latency (ms) subtracted when a note opens from silence.
   * The live clock reads the end of the 2048-sample (~46 ms) window, so without
   * this every post-silence onset lands ~40 ms late.
   */
  onsetLatencyMs?: number;
  /** A frame below this fraction of the note's peak level starts a dip. */
  dipRatio?: number;
  /** Coming back above this fraction of the peak after a dip re-articulates the note. */
  riseRatio?: number;
  /**
   * Minimum deviation (in semitones) from the open note's pitch before a frame
   * is treated as a candidate pitch change. Prevents vibrato and ±40-cent tuning
   * drift around a half-semitone boundary from splitting a sustained note.
   */
  hysteresisSemitones?: number;
}

interface PendingChange {
  midi: number;
  sinceMs: number;
  samples: number[];
}

const DEFAULTS: Required<HumSegmenterOptions> = {
  changeHoldMs: 70,
  silenceMs: 70,
  minNoteMs: 80,
  releaseTailMs: 0,
  velocity: 90,
  latencyCompensationMs: 80,
  onsetLatencyMs: 55,
  dipRatio: 0.55,
  riseRatio: 0.7,
  hysteresisSemitones: 0.65,
};

export class HumNoteSegmenter {
  private readonly opts: Required<HumSegmenterOptions>;
  private readonly smoother = new PitchSmoother(3);
  private readonly notes: RecordedMidiNote[] = [];

  private currentMidi: number | null = null;
  private currentStartMs = 0;
  private lastVoicedMs = 0;
  private pending: PendingChange | null = null;
  /** Loudest level heard in the open note, and when/how low the current dip went. */
  private notePeak = 0;
  private dipStartMs: number | null = null;
  private dipMin = Infinity;
  /** Raw `midiFloat` readings collected during the open note for median pitch estimation. */
  private pitchSamples: number[] = [];

  constructor(options: HumSegmenterOptions = {}) {
    this.opts = { ...DEFAULTS, ...options };
  }

  /**
   * Feed one frame. `reading` is `null` when the frame is unvoiced/too quiet.
   * `nowMs` is elapsed time since the recording started. `level` is the frame's
   * RMS, voiced or not; without it, a repeated note is only split by a silence.
   */
  push(reading: { midiFloat: number } | null, nowMs: number, level?: number): void {
    if (this.currentMidi !== null && level !== undefined) {
      if (level < this.opts.dipRatio * this.notePeak) {
        this.dipStartMs ??= nowMs;
        this.dipMin = Math.min(this.dipMin, level);
      } else if (this.dipStartMs === null) {
        this.notePeak = Math.max(this.notePeak, level);
      }
    }

    if (reading === null) {
      if (this.currentMidi !== null && nowMs - this.lastVoicedMs >= this.opts.silenceMs) {
        this.close(this.lastVoicedMs + this.opts.releaseTailMs);
        this.smoother.reset();
      }
      this.pending = null;
      return;
    }

    this.lastVoicedMs = nowMs;
    if (this.currentMidi === null) {
      this.smoother.reset();
    }

    const smoothed = this.smoother.push(reading.midiFloat);
    const midi = Math.round(smoothed);

    if (this.currentMidi === null) {
      this.open(midi, Math.max(0, nowMs - this.opts.onsetLatencyMs), level, [reading.midiFloat]);
      return;
    }

    if (
      midi === this.currentMidi ||
      Math.abs(smoothed - this.currentMidi) < this.opts.hysteresisSemitones
    ) {
      this.pending = null;
      this.pitchSamples.push(reading.midiFloat);

      // Back up to full voice after a dip: the same note, sung again.
      if (
        this.dipStartMs !== null &&
        level !== undefined &&
        (level >= this.opts.riseRatio * this.notePeak ||
          (this.dipMin > 0 && level >= this.dipMin * 1.8 && level >= 0.35 * this.notePeak))
      ) {
        const dipStart = this.dipStartMs;

        if (dipStart - this.currentStartMs >= this.opts.minNoteMs) {
          const reOnsetMs = Math.max(dipStart, nowMs - this.opts.onsetLatencyMs);
          this.close(dipStart);
          this.open(midi, reOnsetMs, level, [reading.midiFloat]);
        } else {
          this.dipStartMs = null;
          this.dipMin = Infinity;
        }
      }
      return;
    }

    // A different pitch — only split once it has held for `changeHoldMs`, so
    // scoops and vibrato between notes don't spawn spurious notes.
    if (this.pending && this.pending.midi === midi) {
      this.pending.samples.push(reading.midiFloat);
      if (nowMs - this.pending.sinceMs >= this.opts.changeHoldMs) {
        // Roll the boundary back by the detection latency so the note that just
        // ended isn't credited with time that belonged to the new note.
        const boundaryMs = Math.max(
          this.currentStartMs,
          this.pending.sinceMs - this.opts.latencyCompensationMs,
        );
        const carriedSamples = this.pending.samples;
        this.close(boundaryMs);
        this.open(midi, boundaryMs, level, carriedSamples);
      }
    } else {
      this.pending = { midi, sinceMs: nowMs, samples: [reading.midiFloat] };
    }
  }

  /** Close any open note. Call once when recording stops. */
  flush(nowMs: number): void {
    if (this.currentMidi !== null) {
      this.close(Math.min(nowMs, this.lastVoicedMs + this.opts.releaseTailMs));
    }
    this.pending = null;
  }

  getNotes(): RecordedMidiNote[] {
    return [...this.notes];
  }

  reset(): void {
    this.notes.length = 0;
    this.currentMidi = null;
    this.currentStartMs = 0;
    this.lastVoicedMs = 0;
    this.pending = null;
    this.notePeak = 0;
    this.dipStartMs = null;
    this.dipMin = Infinity;
    this.pitchSamples = [];
    this.smoother.reset();
  }

  private open(midi: number, startMs: number, level = 0, initialSamples: number[] = []): void {
    this.currentMidi = midi;
    this.currentStartMs = startMs;
    this.notePeak = level;
    this.dipStartMs = null;
    this.dipMin = Infinity;
    this.pitchSamples = [...initialSamples];
  }

  private close(endMs: number): void {
    if (
      this.currentMidi !== null &&
      this.pitchSamples.length >= 2 &&
      endMs - this.currentStartMs >= this.opts.minNoteMs
    ) {
      // Use the median of the note body (skipping the first attack frame when we have enough
      // frames) so an initial vocal scoop does not lock the note to the wrong semitone.
      const body = this.pitchSamples.length >= 4 ? this.pitchSamples.slice(1) : this.pitchSamples;
      const med = median(body);
      const finalMidi = med !== null ? Math.round(med) : this.currentMidi;
      this.notes.push({
        midi: finalMidi,
        velocity: this.opts.velocity,
        startMs: this.currentStartMs,
        endMs,
      });
    }
    this.currentMidi = null;
    this.pending = null;
    this.pitchSamples = [];
  }
}
