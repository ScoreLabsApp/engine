import { Instrument } from '../../models/Instrument';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';

/**
 * How an instrument physically makes sound. This is the axis that decides which
 * expressive model applies to it — not the instrument family, which groups by
 * orchestral section and puts (say) plucked harp next to bowed violin.
 */
export enum Excitation {
  /** Energy is delivered once, at the attack, then decays: piano, harp, mallets, plucked. */
  Struck = 'struck',
  /** Energy is delivered continuously: bowed, blown, sung, organ. */
  Sustained = 'sustained',
  /** Unpitched or fixed-pitch hits: the drum kit. */
  Percussive = 'percussive',
}

/** A point on a continuous pitch curve, relative to the event start. */
export interface PitchPoint {
  offsetSec: number;
  /** Deviation from the event's base midi, in cents. */
  cents: number;
}

/** A point on a continuous loudness curve, relative to the event start. */
export interface GainPoint {
  offsetSec: number;
  /** Multiplier on the event's base velocity. */
  gain: number;
}

/**
 * One physical sound: a single pitch, on a single instrument, at a single time.
 *
 * A written note may expand into many of these — a trill is a run of them, a
 * tremolo is a repeated one — or into a single event carrying curves, which is
 * how bends, glissandi and vibrato are expressed now that the sample engine can
 * shape a note continuously.
 */
export interface PerformanceEvent {
  /** Sounding pitch, after instrument transposition and ottava. */
  midi: number;
  /** Absolute seconds on the playback timeline. */
  startSec: number;
  durationSec: number;
  /** 0..1.2, before any humanization. */
  velocity: number;
  /** Continuous pitch deviation. Absent means a fixed pitch. */
  pitchCurve?: PitchPoint[];
  /** Continuous loudness shaping. Absent means the profile envelope alone. */
  gainCurve?: GainPoint[];
  /**
   * Periodic pitch wobble. Kept separate from `pitchCurve` because a low-frequency
   * oscillator on the source's detune is far cheaper and smoother than a curve
   * with a few hundred scheduled points.
   */
  vibrato?: { depthCents: number; rateHz: number; onsetSec: number; amDepth?: number };
  /** Attack envelope softening multiplier (e.g. 1.8x for slurred legato notes). */
  attackSoftness?: number;
  /**
   * Absolute time this note may ring until, when a sustain pedal is holding it
   * down past its written end.
   */
  ringUntilSec?: number;
  /** Scales the brightness this note is filtered to, on top of its velocity. */
  brightness?: number;
  /** Set for percussion: which drum to hit, overriding pitch. */
  drum?: string;
  /** Damp the note hard at its end rather than letting it ring (palm mute, staccatissimo). */
  choke?: boolean;
  /** Optional physical articulation hint for multi-articulation sample banks (e.g. Studio HD). */
  articulation?: 'sustain' | 'staccato' | 'pizzicato' | 'tremolo' | 'muted';
}

/**
 * A written note, together with the events that actually sound it.
 *
 * This is the single record both the renderer and the scheduler read, so the
 * highlighted note and the heard note can no longer drift apart.
 */
export interface PerformanceNote {
  noteSet: NoteSet;
  note: Note;
  partIndex: number;
  staffIndex: number;
  measureIndex: number;
  voiceIndex: number;
  /** Index of the note set within its voice, kept for cursor mapping. */
  noteIndex: number;

  /** The written note's own timing, used for display and cursor tracking. */
  startSec: number;
  durationSec: number;
  velocity: number;
  soundingMidi: number;

  /** What is actually played. */
  events: PerformanceEvent[];
}

export interface MeasureTiming {
  measureIndex: number;
  startTime: number;
  duration: number;
  /** Tempo at the bar's start. */
  msPerQuarter: number;
  /** Tempo at the bar's end, when a rit. or accel. runs through it. Absent means steady. */
  msPerQuarterEnd?: number;
  /** Length of the bar in quarters, needed to place a point inside a ramp. */
  lengthQuarters?: number;
  /** Time signature numerator for metric accent weighting. */
  beats?: number;
  /** Time signature denominator for metric accent weighting. */
  beatType?: number;
  /**
   * The bar is played swung: the second half of each beat lands late. What a note's onset
   * becomes in time is `measureTimeAt`'s to say, from this and `holds`.
   */
  swing?: boolean;
  /**
   * Fermatas and caesuras inside the bar: where the ensemble waits, in quarters from the
   * barline, and for how long. A hold on the barline the bar starts from is already in
   * `startTime`; one on the barline it ends at is in `duration` and listed here too.
   */
  holds?: { quarter: number; sec: number }[];
  /**
   * Agogic rubato offsets (in seconds) applied by expressive phrasing at unshifted
   * timeline seconds within the bar, so `measureTimeAt` and the visual playback cursor
   * stay locked to the actual rubato-shifted note onsets.
   */
  rubatoShifts?: { atSec: number; shiftSec: number }[];
}

/** Per-part playback context resolved once, so the scheduler never re-derives it. */
export interface PerformancePart {
  partIndex: number;
  instrument: Instrument;
}

/** The complete, engine-agnostic plan for one playback pass. */
export interface Performance {
  notes: PerformanceNote[];
  parts: PerformancePart[];
  measureTimings: MeasureTiming[];
  /** Metronome clicks, already skip-adjusted. */
  clicks: { timeSec: number; accent: boolean }[];
  totalDurationSec: number;
  /** Seconds skipped by starting mid-score. */
  skipSec: number;
  /** Length of the metronome count-in prepended to the timeline. */
  countInSec: number;
}
