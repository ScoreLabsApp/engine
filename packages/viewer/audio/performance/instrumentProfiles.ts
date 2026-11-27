import { Instrument, InstrumentFamily, InstrumentPreset } from '../../models/Instrument';
import { Excitation } from './types';

/**
 * Everything the playback engine needs to know about *how an instrument behaves*,
 * as opposed to what it sounds like.
 *
 * The old engine had one expressive model — a velocity and a duration multiplier —
 * applied to every instrument alike. That is a piano model, and it is wrong for
 * anything that keeps receiving energy while it sounds: a violin can swell in the
 * middle of a held note and a piano cannot. These profiles are where that
 * difference, and every other per-instrument difference, is written down.
 */
export interface InstrumentProfile {
  excitation: Excitation;

  /**
   * Whether loudness can change *during* a note. Bowed, blown and sung notes can;
   * struck and plucked ones only decay. Gates mid-note hairpins and swells.
   */
  canSwellMidNote: boolean;

  /**
   * One sound source at a time. A written chord in a flute part is a notation
   * artifact (divisi, or a cue), so it is not rolled and not detuned apart.
   */
  monophonic: boolean;

  /** Seconds between the lowest and highest note of a chord. Harp rolls, organ does not. */
  chordRollSec: number;

  /** Extra seconds a slurred note overlaps the next: legato bowing and tonguing. */
  legatoOverlapSec: number;

  /** Silence taken before a note that follows a breath mark or caesura. */
  breathGapSec: number;

  /** Continuous pitch wobble on held notes. Absent for instruments that cannot vibrate. */
  vibrato?: { depthCents: number; rateHz: number; onsetSec: number; amDepth?: number };

  /** Per-note envelope for the sample engine, in seconds (sustain is a level). */
  envelope: { attack: number; decay: number; sustain: number; release: number };

  /**
   * How much dynamics change *timbre* rather than just level, 0..1.
   *
   * This is the single biggest realism lever: a loud trumpet is bright and buzzy,
   * a soft one is round and dark, and a soundfont has only one recording of each.
   * Tracking a lowpass filter with velocity fakes the difference convincingly.
   */
  velocityToTimbre: number;

  /**
   * How much dynamics change *level*, 0..1. A harpsichord is famously almost
   * insensitive — plucking harder barely changes anything — and an organ is
   * completely insensitive. Both should ignore most of a written crescendo.
   */
  velocitySensitivity: number;

  /** Timing and loudness looseness for the humanizer. */
  humanize: { timingSec: number; velocity: number };

  /** Whether a sustain pedal holds this instrument's notes past their written end. */
  pedalable: boolean;

  /**
   * How long one sample can hold before it audibly dies away. Sustained
   * instruments re-trigger with a crossfade past this; 0 means never re-trigger.
   */
  sampleSustainSec: number;

  /** Stereo position, -1..1, so an ensemble is not a mono blob. */
  pan: number;

  /** Default reverb send percentage 0-100 for spatial staging. */
  defaultReverb?: number;

  /** Body/formant EQ stage for acoustic warmth and anti-boxiness. */
  eq?: { type: BiquadFilterType; freq: number; gainDb: number; Q?: number }[];

  /**
   * Stereo dispersion across the instrument's register, 0..1.
   * Low notes spread left, high notes right.
   */
  stereoWidth?: number;

  /**
   * Acoustic release model by register.
   * 'piano' gives heavy bass damping (~0.5s), standard mid (~0.3s), and undamped ringing treble (>G6, ~1.4s).
   */
  acousticRelease?: 'piano' | 'percussive' | 'standard';

  /**
   * Velocity-dependent attack slew, 0..1. Soft notes attack more gently; loud strikes attack faster.
   */
  velocityAttackSlew?: number;

  /**
   * Whether this instrument belongs to the bowed string family (corda fregada: violin, viola, cello, double bass).
   * Enables physical bow hair dynamics: rosin bite on short notes, natural bow swell and vibrato bloom on long notes,
   * down-bow/up-bow stroke alternation, and free spiccato resonance.
   */
  bowedString?: boolean;

  /** Whether this instrument belongs to the woodwind family (vent fusta). */
  woodwind?: boolean;

  /** Whether this instrument belongs to the brass family (vent metall). */
  brass?: boolean;

  /** Whether this instrument is a plucked or fretted string (corda polsada / pinçada). */
  plucked?: boolean;

  /** Whether this is a timpani with tension membrane strike pitch bending. */
  timpani?: boolean;

  /** Whether this is a mandolin with tremolo picking sustain on long notes. */
  mandolinTremolo?: boolean;
}

const STRUCK: InstrumentProfile = {
  excitation: Excitation.Struck,
  canSwellMidNote: false,
  monophonic: false,
  chordRollSec: 0.006,
  legatoOverlapSec: 0,
  breathGapSec: 0,
  envelope: { attack: 0.002, decay: 0.1, sustain: 0.95, release: 0.3 },
  velocityToTimbre: 0.35,
  velocitySensitivity: 1,
  humanize: { timingSec: 0.008, velocity: 0.04 },
  pedalable: true,
  sampleSustainSec: 0,
  pan: 0,
};

const SUSTAINED: InstrumentProfile = {
  excitation: Excitation.Sustained,
  canSwellMidNote: true,
  monophonic: false,
  chordRollSec: 0,
  legatoOverlapSec: 0.04,
  breathGapSec: 0,
  vibrato: { depthCents: 18, rateHz: 5.2, onsetSec: 0.35 },
  envelope: { attack: 0.06, decay: 0.1, sustain: 1, release: 0.3 },
  velocityToTimbre: 0.6,
  velocitySensitivity: 1,
  velocityAttackSlew: 0.7,
  humanize: { timingSec: 0.013, velocity: 0.05 },
  pedalable: false,
  sampleSustainSec: 1.8,
  pan: 0,
};

const PERCUSSIVE: InstrumentProfile = {
  excitation: Excitation.Percussive,
  canSwellMidNote: false,
  monophonic: false,
  chordRollSec: 0,
  legatoOverlapSec: 0,
  breathGapSec: 0,
  envelope: { attack: 0.001, decay: 0.05, sustain: 0.9, release: 0.15 },
  velocityToTimbre: 0.5,
  velocitySensitivity: 1,
  humanize: { timingSec: 0.006, velocity: 0.07 },
  pedalable: false,
  sampleSustainSec: 0,
  pan: 0,
};

const p = (base: InstrumentProfile, over: Partial<InstrumentProfile>): InstrumentProfile => ({
  ...base,
  ...over,
});

/**
 * Per-preset overrides. Anything not listed falls back to its family default,
 * so adding an instrument preset never breaks playback — it just plays generically.
 */
const PROFILES: Partial<Record<InstrumentPreset, InstrumentProfile>> = {
  // ---- Keyboards: struck, but they differ enormously in how they respond to touch.
  [InstrumentPreset.Piano]: p(STRUCK, {
    velocityToTimbre: 0.4,
    defaultReverb: 22,
    stereoWidth: 0.35,
    acousticRelease: 'piano',
    velocityAttackSlew: 0.75,
    eq: [
      { type: 'peaking', freq: 280, gainDb: 1.5, Q: 1.0 },
      { type: 'highshelf', freq: 8000, gainDb: -1.0 },
    ],
  }),
  [InstrumentPreset.ElectricPiano]: p(STRUCK, {
    velocityToTimbre: 0.5,
    chordRollSec: 0,
    defaultReverb: 25,
    stereoWidth: 0.25,
    velocityAttackSlew: 0.6,
  }),
  // A harpsichord plucks: touch barely changes level and not at all the timbre.
  [InstrumentPreset.Harpsichord]: p(STRUCK, {
    plucked: true,
    velocitySensitivity: 0.05,
    velocityToTimbre: 0,
    chordRollSec: 0.014,
    pedalable: false,
    humanize: { timingSec: 0.006, velocity: 0.02 },
  }),
  // An organ has no dynamics at all and no human timing: the key is either down or up.
  [InstrumentPreset.Organ]: p(SUSTAINED, {
    canSwellMidNote: false,
    chordRollSec: 0,
    velocitySensitivity: 0.04,
    velocityToTimbre: 0.02,
    envelope: { attack: 0.015, decay: 0.02, sustain: 1, release: 0.12 },
    vibrato: undefined,
    humanize: { timingSec: 0.003, velocity: 0.01 },
    sampleSustainSec: 1.4,
    defaultReverb: 45,
  }),
  [InstrumentPreset.Celesta]: p(STRUCK, { velocityToTimbre: 0.2 }),

  // ---- Strings: bowed instruments swell and vibrate; the harp is plucked.
  // Backed by `string_ensemble_1` (differentiated per instrument via formant EQ) so
  // solo, chamber, and orchestral strings all have authentic bowed warmth instead of
  // the reedy accordion-like tone of GM solo string patches.
  [InstrumentPreset.Violin]: p(SUSTAINED, {
    bowedString: true,
    vibrato: { depthCents: 16, rateHz: 5.5, onsetSec: 0.34, amDepth: 0.02 },
    envelope: { attack: 0.045, decay: 0.1, sustain: 1, release: 0.38 },
    sampleSustainSec: 2.8,
    pan: -0.35,
    defaultReverb: 34,
    eq: [
      { type: 'peaking', freq: 310, gainDb: 1.8, Q: 1.0 },
      { type: 'peaking', freq: 2450, gainDb: -2.0, Q: 1.1 },
      { type: 'highshelf', freq: 6800, gainDb: -0.6 },
    ],
  }),
  [InstrumentPreset.Viola]: p(SUSTAINED, {
    bowedString: true,
    vibrato: { depthCents: 14, rateHz: 5.2, onsetSec: 0.36, amDepth: 0.02 },
    envelope: { attack: 0.052, decay: 0.1, sustain: 1, release: 0.38 },
    sampleSustainSec: 2.8,
    pan: -0.1,
    defaultReverb: 34,
    eq: [
      { type: 'peaking', freq: 320, gainDb: 2.6, Q: 1.0 },
      { type: 'peaking', freq: 2200, gainDb: -2.4, Q: 1.1 },
      { type: 'highshelf', freq: 5200, gainDb: -2.4 },
    ],
  }),
  [InstrumentPreset.Cello]: p(SUSTAINED, {
    bowedString: true,
    vibrato: { depthCents: 13, rateHz: 4.9, onsetSec: 0.38, amDepth: 0.018 },
    envelope: { attack: 0.06, decay: 0.1, sustain: 1, release: 0.44 },
    sampleSustainSec: 3.0,
    pan: 0.2,
    defaultReverb: 32,
    eq: [
      { type: 'peaking', freq: 195, gainDb: 3.0, Q: 0.9 },
      { type: 'peaking', freq: 1800, gainDb: -2.6, Q: 1.1 },
      { type: 'highshelf', freq: 4400, gainDb: -2.8 },
    ],
  }),
  [InstrumentPreset.DoubleBass]: p(SUSTAINED, {
    bowedString: true,
    vibrato: { depthCents: 10, rateHz: 4.5, onsetSec: 0.42, amDepth: 0.015 },
    envelope: { attack: 0.08, decay: 0.12, sustain: 1, release: 0.48 },
    sampleSustainSec: 2.8,
    velocityToTimbre: 0.45,
    pan: 0.35,
    defaultReverb: 28,
    eq: [
      { type: 'lowshelf', freq: 110, gainDb: 2.4 },
      { type: 'peaking', freq: 1100, gainDb: -2.5, Q: 1.1 },
      { type: 'highshelf', freq: 3800, gainDb: -3.5 },
    ],
  }),
  [InstrumentPreset.Harp]: p(STRUCK, {
    plucked: true,
    chordRollSec: 0.045,
    envelope: { attack: 0.002, decay: 0.12, sustain: 0.95, release: 0.6 },
    velocityToTimbre: 0.25,
    defaultReverb: 32,
    stereoWidth: 0.45,
    velocityAttackSlew: 0.5,
  }),

  // ---- Fretted: plucked, with a pick or fingers.
  [InstrumentPreset.Guitar]: p(STRUCK, {
    plucked: true,
    chordRollSec: 0.022,
    velocityToTimbre: 0.3,
    stereoWidth: 0.15,
    velocityAttackSlew: 0.6,
  }),
  [InstrumentPreset.ElectricGuitar]: p(STRUCK, {
    plucked: true,
    chordRollSec: 0.018,
    velocityToTimbre: 0.45,
    sampleSustainSec: 2.4,
  }),
  [InstrumentPreset.Bass]: p(STRUCK, { plucked: true, chordRollSec: 0.01, velocityToTimbre: 0.4 }),
  [InstrumentPreset.Ukulele]: p(STRUCK, { plucked: true, chordRollSec: 0.02 }),
  [InstrumentPreset.Banjo]: p(STRUCK, {
    plucked: true,
    chordRollSec: 0.018,
    velocityToTimbre: 0.3,
  }),
  [InstrumentPreset.Mandolin]: p(STRUCK, {
    plucked: true,
    mandolinTremolo: true,
    chordRollSec: 0.016,
  }),

  // ---- Woodwinds: blown, monophonic, and they have to breathe.
  [InstrumentPreset.Flute]: p(SUSTAINED, {
    woodwind: true,
    monophonic: true,
    breathGapSec: 0.08,
    vibrato: { depthCents: 16, rateHz: 5, onsetSec: 0.4, amDepth: 0.07 },
    envelope: { attack: 0.05, decay: 0.08, sustain: 1, release: 0.22 },
    velocityToTimbre: 0.5,
    pan: -0.2,
    defaultReverb: 35,
    eq: [
      { type: 'peaking', freq: 1500, gainDb: 1.5, Q: 1.0 },
      { type: 'highshelf', freq: 8500, gainDb: -1.5 },
    ],
  }),
  [InstrumentPreset.Piccolo]: p(SUSTAINED, {
    woodwind: true,
    monophonic: true,
    breathGapSec: 0.07,
    vibrato: { depthCents: 14, rateHz: 5.4, onsetSec: 0.4, amDepth: 0.06 },
    envelope: { attack: 0.04, decay: 0.08, sustain: 1, release: 0.18 },
    pan: -0.25,
    defaultReverb: 35,
  }),
  [InstrumentPreset.Recorder]: p(SUSTAINED, {
    woodwind: true,
    monophonic: true,
    breathGapSec: 0.08,
    vibrato: undefined,
    envelope: { attack: 0.03, decay: 0.06, sustain: 1, release: 0.15 },
    velocityToTimbre: 0.25,
  }),
  [InstrumentPreset.Oboe]: p(SUSTAINED, {
    woodwind: true,
    monophonic: true,
    breathGapSec: 0.09,
    vibrato: { depthCents: 18, rateHz: 5.6, onsetSec: 0.3, amDepth: 0.08 },
    envelope: { attack: 0.04, decay: 0.08, sustain: 1, release: 0.2 },
    pan: -0.05,
    defaultReverb: 33,
    eq: [
      { type: 'peaking', freq: 1200, gainDb: -1.5, Q: 1.5 },
      { type: 'highshelf', freq: 7500, gainDb: -2.0 },
    ],
  }),
  [InstrumentPreset.Clarinet]: p(SUSTAINED, {
    woodwind: true,
    monophonic: true,
    breathGapSec: 0.09,
    vibrato: undefined,
    envelope: { attack: 0.045, decay: 0.08, sustain: 1, release: 0.22 },
    velocityToTimbre: 0.65,
    pan: 0.05,
    defaultReverb: 32,
    eq: [
      { type: 'peaking', freq: 450, gainDb: 1.8, Q: 1.2 },
      { type: 'highshelf', freq: 7000, gainDb: -2.0 },
    ],
  }),
  [InstrumentPreset.BassClarinet]: p(SUSTAINED, {
    woodwind: true,
    monophonic: true,
    breathGapSec: 0.1,
    vibrato: undefined,
    envelope: { attack: 0.055, decay: 0.09, sustain: 1, release: 0.25 },
    pan: 0.1,
    defaultReverb: 30,
  }),
  [InstrumentPreset.Bassoon]: p(SUSTAINED, {
    woodwind: true,
    monophonic: true,
    breathGapSec: 0.1,
    vibrato: { depthCents: 14, rateHz: 4.8, onsetSec: 0.35, amDepth: 0.06 },
    envelope: { attack: 0.05, decay: 0.09, sustain: 1, release: 0.25 },
    pan: 0.15,
    defaultReverb: 30,
    eq: [
      { type: 'peaking', freq: 280, gainDb: 2.0, Q: 1.2 },
      { type: 'highshelf', freq: 6500, gainDb: -2.0 },
    ],
  }),
  [InstrumentPreset.AltoSax]: p(SUSTAINED, {
    woodwind: true,
    monophonic: true,
    breathGapSec: 0.08,
    vibrato: { depthCents: 20, rateHz: 5.2, onsetSec: 0.3, amDepth: 0.08 },
    envelope: { attack: 0.035, decay: 0.08, sustain: 1, release: 0.2 },
    velocityToTimbre: 0.75,
  }),
  [InstrumentPreset.TenorSax]: p(SUSTAINED, {
    woodwind: true,
    monophonic: true,
    breathGapSec: 0.085,
    vibrato: { depthCents: 20, rateHz: 5, onsetSec: 0.3, amDepth: 0.08 },
    envelope: { attack: 0.04, decay: 0.08, sustain: 1, release: 0.22 },
    velocityToTimbre: 0.75,
  }),
  [InstrumentPreset.BaritoneSax]: p(SUSTAINED, {
    woodwind: true,
    monophonic: true,
    breathGapSec: 0.095,
    vibrato: { depthCents: 18, rateHz: 4.8, onsetSec: 0.32, amDepth: 0.07 },
    envelope: { attack: 0.045, decay: 0.09, sustain: 1, release: 0.24 },
    velocityToTimbre: 0.72,
  }),

  // ---- Brass: the family where dynamics change tone the most.
  [InstrumentPreset.Trumpet]: p(SUSTAINED, {
    brass: true,
    monophonic: true,
    breathGapSec: 0.08,
    vibrato: { depthCents: 12, rateHz: 5.6, onsetSec: 0.45, amDepth: 0.06 },
    envelope: { attack: 0.03, decay: 0.07, sustain: 1, release: 0.18 },
    velocityToTimbre: 0.9,
    pan: 0.1,
    defaultReverb: 32,
    eq: [
      { type: 'peaking', freq: 1100, gainDb: 1.5, Q: 1.2 },
      { type: 'highshelf', freq: 8000, gainDb: -1.5 },
    ],
  }),
  [InstrumentPreset.FrenchHorn]: p(SUSTAINED, {
    brass: true,
    monophonic: true,
    breathGapSec: 0.09,
    vibrato: undefined,
    envelope: { attack: 0.06, decay: 0.09, sustain: 1, release: 0.28 },
    velocityToTimbre: 0.8,
    pan: -0.3,
    defaultReverb: 38,
    eq: [
      { type: 'peaking', freq: 380, gainDb: 2.2, Q: 1.0 },
      { type: 'highshelf', freq: 6000, gainDb: -2.5 },
    ],
  }),
  [InstrumentPreset.Trombone]: p(SUSTAINED, {
    brass: true,
    monophonic: true,
    breathGapSec: 0.09,
    vibrato: { depthCents: 12, rateHz: 5, onsetSec: 0.45, amDepth: 0.05 },
    envelope: { attack: 0.04, decay: 0.08, sustain: 1, release: 0.22 },
    velocityToTimbre: 0.85,
    pan: 0.25,
    defaultReverb: 34,
    eq: [
      { type: 'peaking', freq: 300, gainDb: 2.0, Q: 1.1 },
      { type: 'highshelf', freq: 6500, gainDb: -2.0 },
    ],
  }),
  [InstrumentPreset.Tuba]: p(SUSTAINED, {
    brass: true,
    monophonic: true,
    breathGapSec: 0.11,
    vibrato: undefined,
    envelope: { attack: 0.07, decay: 0.1, sustain: 1, release: 0.3 },
    velocityToTimbre: 0.7,
    pan: 0.3,
    defaultReverb: 32,
  }),

  // ---- Pitched percussion: struck, with very different ring times.
  [InstrumentPreset.Timpani]: p(STRUCK, {
    timpani: true,
    envelope: { attack: 0.002, decay: 0.15, sustain: 0.9, release: 0.8 },
    velocityToTimbre: 0.6,
    humanize: { timingSec: 0.007, velocity: 0.06 },
    defaultReverb: 35,
  }),
  [InstrumentPreset.Xylophone]: p(STRUCK, {
    envelope: { attack: 0.001, decay: 0.05, sustain: 0.8, release: 0.1 },
    velocityToTimbre: 0.3,
  }),
  [InstrumentPreset.Marimba]: p(STRUCK, {
    envelope: { attack: 0.001, decay: 0.08, sustain: 0.9, release: 0.25 },
    stereoWidth: 0.35,
    velocityAttackSlew: 0.5,
  }),
  [InstrumentPreset.Vibraphone]: p(STRUCK, {
    envelope: { attack: 0.002, decay: 0.1, sustain: 0.95, release: 0.9 },
    vibrato: { depthCents: 0, rateHz: 4.8, onsetSec: 0.02, amDepth: 0.2 },
    pedalable: true,
    defaultReverb: 30,
    stereoWidth: 0.35,
    velocityAttackSlew: 0.5,
  }),
  [InstrumentPreset.Glockenspiel]: p(STRUCK, {
    envelope: { attack: 0.001, decay: 0.06, sustain: 0.9, release: 0.5 },
    velocityToTimbre: 0.2,
    defaultReverb: 35,
  }),

  // ---- Voices: sung, so they breathe, have formants and carry the widest vibrato.
  // The singer's formant sits around 2.8k-3.2k, with nasal boxiness dipped around 900Hz.
  [InstrumentPreset.Soprano]: p(SUSTAINED, {
    breathGapSec: 0.1,
    vibrato: { depthCents: 30, rateHz: 5.6, onsetSec: 0.28, amDepth: 0.12 },
    envelope: { attack: 0.07, decay: 0.1, sustain: 1, release: 0.3 },
    humanize: { timingSec: 0.018, velocity: 0.06 },
    pan: -0.2,
    defaultReverb: 36,
    eq: [
      { type: 'peaking', freq: 3000, gainDb: 2.5, Q: 1.5 },
      { type: 'peaking', freq: 950, gainDb: -2.0, Q: 1.2 },
      { type: 'highshelf', freq: 8500, gainDb: -1.5 },
    ],
  }),
  [InstrumentPreset.MezzoSoprano]: p(SUSTAINED, {
    breathGapSec: 0.1,
    vibrato: { depthCents: 28, rateHz: 5.4, onsetSec: 0.3, amDepth: 0.11 },
    envelope: { attack: 0.07, decay: 0.1, sustain: 1, release: 0.3 },
    humanize: { timingSec: 0.018, velocity: 0.06 },
    pan: -0.1,
    defaultReverb: 36,
    eq: [
      { type: 'peaking', freq: 2850, gainDb: 2.3, Q: 1.4 },
      { type: 'peaking', freq: 900, gainDb: -2.0, Q: 1.2 },
    ],
  }),
  [InstrumentPreset.Alto]: p(SUSTAINED, {
    breathGapSec: 0.1,
    vibrato: { depthCents: 27, rateHz: 5.2, onsetSec: 0.3, amDepth: 0.1 },
    envelope: { attack: 0.075, decay: 0.1, sustain: 1, release: 0.32 },
    humanize: { timingSec: 0.018, velocity: 0.06 },
    pan: 0.1,
    defaultReverb: 36,
    eq: [
      { type: 'peaking', freq: 2750, gainDb: 2.2, Q: 1.4 },
      { type: 'peaking', freq: 850, gainDb: -1.8, Q: 1.2 },
    ],
  }),
  [InstrumentPreset.Tenor]: p(SUSTAINED, {
    breathGapSec: 0.1,
    vibrato: { depthCents: 26, rateHz: 5.2, onsetSec: 0.3, amDepth: 0.1 },
    envelope: { attack: 0.075, decay: 0.1, sustain: 1, release: 0.32 },
    humanize: { timingSec: 0.018, velocity: 0.06 },
    pan: 0.2,
    defaultReverb: 36,
    eq: [
      { type: 'peaking', freq: 2600, gainDb: 2.4, Q: 1.3 },
      { type: 'peaking', freq: 800, gainDb: -1.8, Q: 1.2 },
    ],
  }),
  [InstrumentPreset.BaritoneVoice]: p(SUSTAINED, {
    breathGapSec: 0.105,
    vibrato: { depthCents: 25, rateHz: 5, onsetSec: 0.32, amDepth: 0.09 },
    envelope: { attack: 0.08, decay: 0.1, sustain: 1, release: 0.34 },
    humanize: { timingSec: 0.018, velocity: 0.06 },
    pan: 0.25,
    defaultReverb: 36,
    eq: [
      { type: 'peaking', freq: 2500, gainDb: 2.5, Q: 1.3 },
      { type: 'peaking', freq: 750, gainDb: -1.8, Q: 1.2 },
    ],
  }),
  [InstrumentPreset.BassVoice]: p(SUSTAINED, {
    breathGapSec: 0.11,
    vibrato: { depthCents: 24, rateHz: 4.8, onsetSec: 0.35, amDepth: 0.09 },
    envelope: { attack: 0.085, decay: 0.11, sustain: 1, release: 0.35 },
    humanize: { timingSec: 0.018, velocity: 0.06 },
    pan: 0.3,
    defaultReverb: 36,
    eq: [
      { type: 'peaking', freq: 2400, gainDb: 2.5, Q: 1.3 },
      { type: 'lowshelf', freq: 150, gainDb: 1.8 },
      { type: 'peaking', freq: 700, gainDb: -1.8, Q: 1.2 },
    ],
  }),
  [InstrumentPreset.Voice]: p(SUSTAINED, {
    breathGapSec: 0.1,
    vibrato: { depthCents: 27, rateHz: 5.3, onsetSec: 0.3, amDepth: 0.1 },
    envelope: { attack: 0.075, decay: 0.1, sustain: 1, release: 0.32 },
    humanize: { timingSec: 0.018, velocity: 0.06 },
    defaultReverb: 36,
    eq: [
      { type: 'peaking', freq: 2800, gainDb: 2.3, Q: 1.4 },
      { type: 'peaking', freq: 850, gainDb: -1.8, Q: 1.2 },
    ],
  }),

  // ---- Free reed and synth.
  [InstrumentPreset.Accordion]: p(SUSTAINED, {
    vibrato: undefined,
    envelope: { attack: 0.03, decay: 0.06, sustain: 1, release: 0.18 },
    velocityToTimbre: 0.3,
    velocitySensitivity: 0.6,
  }),
  [InstrumentPreset.Harmonica]: p(SUSTAINED, {
    monophonic: false,
    breathGapSec: 0.07,
    vibrato: { depthCents: 22, rateHz: 5.5, onsetSec: 0.25 },
    envelope: { attack: 0.03, decay: 0.06, sustain: 1, release: 0.18 },
  }),
  [InstrumentPreset.SynthLead]: p(SUSTAINED, {
    vibrato: { depthCents: 14, rateHz: 5.5, onsetSec: 0.4 },
    envelope: { attack: 0.01, decay: 0.05, sustain: 1, release: 0.2 },
    humanize: { timingSec: 0.002, velocity: 0.01 },
  }),
  [InstrumentPreset.SynthPad]: p(SUSTAINED, {
    vibrato: undefined,
    envelope: { attack: 0.3, decay: 0.2, sustain: 1, release: 0.8 },
    velocityToTimbre: 0.5,
    humanize: { timingSec: 0.002, velocity: 0.01 },
  }),

  [InstrumentPreset.Drums]: PERCUSSIVE,
};

const FAMILY_DEFAULTS: Record<InstrumentFamily, InstrumentProfile> = {
  [InstrumentFamily.Keyboard]: p(STRUCK, { defaultReverb: 22 }),
  [InstrumentFamily.String]: p(STRUCK, { pan: -0.25, defaultReverb: 32 }),
  [InstrumentFamily.Woodwind]: p(SUSTAINED, {
    monophonic: true,
    breathGapSec: 0.09,
    pan: -0.1,
    defaultReverb: 28,
  }),
  [InstrumentFamily.Brass]: p(SUSTAINED, {
    monophonic: true,
    breathGapSec: 0.09,
    velocityToTimbre: 0.85,
    pan: 0.25,
    defaultReverb: 35,
  }),
  [InstrumentFamily.Percussion]: p(PERCUSSIVE, { defaultReverb: 18 }),
  [InstrumentFamily.Voice]: p(SUSTAINED, { breathGapSec: 0.1, defaultReverb: 36 }),
  [InstrumentFamily.Synth]: p(SUSTAINED, {
    humanize: { timingSec: 0.002, velocity: 0.01 },
    defaultReverb: 25,
  }),
};

/**
 * The behavioural profile for an instrument, by preset first and family second,
 * so an unrecognised instrument still plays with sensible physics.
 */
export function getInstrumentProfile(instrument?: Instrument): InstrumentProfile {
  if (!instrument) return STRUCK;
  // `sound` is a plain string on the model, so it is narrowed here rather than
  // assumed to be a known preset: an unrecognised value falls through to family.
  const byPreset = instrument.sound ? PROFILES[instrument.sound as InstrumentPreset] : undefined;
  if (byPreset) return byPreset;
  return FAMILY_DEFAULTS[instrument.family] ?? STRUCK;
}

/**
 * Tailors a bowed string profile when backed by the orchestral `string_ensemble_1`
 * patch: each section keeps its own acoustic formant signature (silky violins,
 * warm alto violas, resonant cellos) and restrained vibrato, since the ensemble
 * sample already contains natural multi-player chorus.
 */
export function withSectionStringProfile(
  profile: InstrumentProfile,
  sound?: string,
): InstrumentProfile {
  if (!profile.bowedString) return profile;

  switch (sound) {
    case InstrumentPreset.Violin:
      return p(profile, {
        vibrato: { depthCents: 8, rateHz: 5.4, onsetSec: 0.36, amDepth: 0.015 },
        envelope: { attack: 0.048, decay: 0.1, sustain: 1, release: 0.42 },
        sampleSustainSec: 2.8,
        defaultReverb: 38,
        eq: [
          { type: 'peaking', freq: 310, gainDb: 1.6, Q: 1.0 },
          { type: 'peaking', freq: 2450, gainDb: -2.2, Q: 1.1 },
          { type: 'highshelf', freq: 6500, gainDb: -0.8 },
        ],
      });
    case InstrumentPreset.Viola:
      return p(profile, {
        vibrato: { depthCents: 7, rateHz: 5.1, onsetSec: 0.38, amDepth: 0.015 },
        envelope: { attack: 0.055, decay: 0.1, sustain: 1, release: 0.42 },
        sampleSustainSec: 2.8,
        defaultReverb: 38,
        eq: [
          { type: 'peaking', freq: 320, gainDb: 2.6, Q: 1.0 },
          { type: 'peaking', freq: 2200, gainDb: -2.6, Q: 1.1 },
          { type: 'highshelf', freq: 5000, gainDb: -2.5 },
        ],
      });
    case InstrumentPreset.Cello:
      return p(profile, {
        vibrato: { depthCents: 6, rateHz: 4.8, onsetSec: 0.4, amDepth: 0.012 },
        envelope: { attack: 0.062, decay: 0.1, sustain: 1, release: 0.46 },
        sampleSustainSec: 3.0,
        defaultReverb: 36,
        eq: [
          { type: 'peaking', freq: 190, gainDb: 3.0, Q: 0.9 },
          { type: 'peaking', freq: 1800, gainDb: -2.8, Q: 1.1 },
          { type: 'highshelf', freq: 4200, gainDb: -3.0 },
        ],
      });
    default:
      return profile;
  }
}

export { STRUCK, SUSTAINED, PERCUSSIVE };
