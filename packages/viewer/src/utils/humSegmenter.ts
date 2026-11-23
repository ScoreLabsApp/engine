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
import { PitchSmoother } from './humToScoreUtils';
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
  /** A frame below this fraction of the note's peak level starts a dip. */
  dipRatio?: number;
  /** Coming back above this fraction of the peak after a dip re-articulates the note. */
  riseRatio?: number;
}

interface PendingChange {
  midi: number;
  sinceMs: number;
}

const DEFAULTS: Required<HumSegmenterOptions> = {
  changeHoldMs: 70,
  silenceMs: 110,
  minNoteMs: 80,
  releaseTailMs: 40,
  velocity: 90,
  latencyCompensationMs: 80,
  dipRatio: 0.45,
  riseRatio: 0.75,
};

export class HumNoteSegmenter {
  private readonly opts: Required<HumSegmenterOptions>;
  private readonly smoother = new PitchSmoother(3);
  private readonly notes: RecordedMidiNote[] = [];

  private currentMidi: number | null = null;
  private currentStartMs = 0;
  private lastVoicedMs = 0;
  private pending: PendingChange | null = null;
  /** Loudest level heard in the open note, and when the current dip below it began. */
  private notePeak = 0;
  private dipStartMs: number | null = null;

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
      } else if (this.dipStartMs === null) {
        this.notePeak = Math.max(this.notePeak, level);
      }
    }

    if (reading === null) {
      if (this.currentMidi !== null && nowMs - this.lastVoicedMs >= this.opts.silenceMs) {
        this.close(this.lastVoicedMs + this.opts.releaseTailMs);
      }
      this.pending = null;
      return;
    }

    this.lastVoicedMs = nowMs;
    const midi = Math.round(this.smoother.push(reading.midiFloat));

    if (this.currentMidi === null) {
      this.open(midi, nowMs, level);
      return;
    }

    if (midi === this.currentMidi) {
      this.pending = null;

      // Back up to full voice after a dip: the same note, sung again.
      if (
        this.dipStartMs !== null &&
        level !== undefined &&
        level >= this.opts.riseRatio * this.notePeak
      ) {
        const dipStart = this.dipStartMs;

        if (dipStart - this.currentStartMs >= this.opts.minNoteMs) {
          this.close(dipStart);
          this.open(midi, Math.max(dipStart, nowMs - this.opts.releaseTailMs), level);
        } else {
          this.dipStartMs = null;
        }
      }
      return;
    }

    // A different pitch — only split once it has held for `changeHoldMs`, so
    // scoops and vibrato between notes don't spawn spurious notes.
    if (this.pending && this.pending.midi === midi) {
      if (nowMs - this.pending.sinceMs >= this.opts.changeHoldMs) {
        // Roll the boundary back by the detection latency so the note that just
        // ended isn't credited with time that belonged to the new note.
        const boundaryMs = Math.max(
          this.currentStartMs,
          this.pending.sinceMs - this.opts.latencyCompensationMs,
        );
        this.close(boundaryMs);
        this.open(midi, boundaryMs, level);
      }
    } else {
      this.pending = { midi, sinceMs: nowMs };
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
    this.smoother.reset();
  }

  private open(midi: number, startMs: number, level = 0): void {
    this.currentMidi = midi;
    this.currentStartMs = startMs;
    this.notePeak = level;
    this.dipStartMs = null;
  }

  private close(endMs: number): void {
    if (this.currentMidi !== null && endMs - this.currentStartMs >= this.opts.minNoteMs) {
      this.notes.push({
        midi: this.currentMidi,
        velocity: this.opts.velocity,
        startMs: this.currentStartMs,
        endMs,
      });
    }
    this.currentMidi = null;
    this.pending = null;
  }
}
