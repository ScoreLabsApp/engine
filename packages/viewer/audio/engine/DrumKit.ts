import * as Tone from 'tone';

import { DrumSampleBank } from './DrumSampleBank';
import { CHOKE_GROUPS, DrumVoice, chokeGroupOf } from './drumMap';

export { DrumVoice, resolveDrumVoice, GM_PERCUSSION, VOICE_TO_GM } from './drumMap';

type VoiceKind = 'membrane' | 'noise' | 'tonal' | 'metal' | 'snare' | 'cowbell';

interface VoiceSpec {
  kind: VoiceKind;
  /** Base length of the hit, before velocity and variance. */
  decay: number;
  /** Membrane and tonal voices: the note struck. */
  pitch?: string;
  pitchDecay?: number;
  /** Noise voices. */
  noiseType?: 'white' | 'pink' | 'brown';
  filterType?: BiquadFilterType;
  frequency?: number;
  q?: number;
  /** Tonal voices. */
  oscillator?: 'square' | 'triangle' | 'sine';
  /**
   * How much harder playing brightens and lengthens the hit, 0-1.
   *
   * This is the difference between a ghost note and a rimshot. Without it a
   * drum struck softly is only a quieter copy of one struck hard, which is the
   * clearest giveaway that a kit is not being played.
   */
  brightness: number;
}

const SPECS: Record<DrumVoice, VoiceSpec> = {
  // ---- Membranes: drums with a tuned skin.
  [DrumVoice.Kick]: {
    kind: 'membrane',
    pitch: 'C1',
    pitchDecay: 0.05,
    decay: 0.34,
    brightness: 0.5,
  },
  [DrumVoice.KickTight]: {
    kind: 'membrane',
    pitch: 'C1',
    pitchDecay: 0.035,
    decay: 0.22,
    brightness: 0.5,
  },
  [DrumVoice.FloorTomLow]: {
    kind: 'membrane',
    pitch: 'F1',
    pitchDecay: 0.02,
    decay: 0.48,
    brightness: 0.45,
  },
  [DrumVoice.FloorTomHigh]: {
    kind: 'membrane',
    pitch: 'A1',
    pitchDecay: 0.02,
    decay: 0.45,
    brightness: 0.45,
  },
  [DrumVoice.TomLow]: {
    kind: 'membrane',
    pitch: 'C2',
    pitchDecay: 0.02,
    decay: 0.42,
    brightness: 0.45,
  },
  [DrumVoice.TomMid]: {
    kind: 'membrane',
    pitch: 'E2',
    pitchDecay: 0.02,
    decay: 0.38,
    brightness: 0.45,
  },
  [DrumVoice.TomHigh]: {
    kind: 'membrane',
    pitch: 'G2',
    pitchDecay: 0.02,
    decay: 0.34,
    brightness: 0.45,
  },
  [DrumVoice.TomHighest]: {
    kind: 'membrane',
    pitch: 'B2',
    pitchDecay: 0.02,
    decay: 0.3,
    brightness: 0.45,
  },
  [DrumVoice.BongoHigh]: {
    kind: 'membrane',
    pitch: 'C4',
    pitchDecay: 0.012,
    decay: 0.16,
    brightness: 0.6,
  },
  [DrumVoice.BongoLow]: {
    kind: 'membrane',
    pitch: 'G3',
    pitchDecay: 0.014,
    decay: 0.2,
    brightness: 0.6,
  },
  [DrumVoice.CongaMuted]: {
    kind: 'membrane',
    pitch: 'E3',
    pitchDecay: 0.01,
    decay: 0.11,
    brightness: 0.5,
  },
  [DrumVoice.CongaOpen]: {
    kind: 'membrane',
    pitch: 'A3',
    pitchDecay: 0.016,
    decay: 0.3,
    brightness: 0.55,
  },
  [DrumVoice.CongaLow]: {
    kind: 'membrane',
    pitch: 'E3',
    pitchDecay: 0.018,
    decay: 0.34,
    brightness: 0.5,
  },
  [DrumVoice.TimbaleHigh]: {
    kind: 'membrane',
    pitch: 'D4',
    pitchDecay: 0.01,
    decay: 0.2,
    brightness: 0.65,
  },
  [DrumVoice.TimbaleLow]: {
    kind: 'membrane',
    pitch: 'A3',
    pitchDecay: 0.012,
    decay: 0.24,
    brightness: 0.65,
  },
  [DrumVoice.CuicaMuted]: {
    kind: 'membrane',
    pitch: 'E3',
    pitchDecay: 0.09,
    decay: 0.12,
    brightness: 0.4,
  },
  [DrumVoice.CuicaOpen]: {
    kind: 'membrane',
    pitch: 'A3',
    pitchDecay: 0.12,
    decay: 0.3,
    brightness: 0.4,
  },

  // ---- Noise: snares, cymbals, shakers, anything with a rattle or a wash.
  [DrumVoice.Snare]: {
    kind: 'snare',
    pitch: 'G2',
    pitchDecay: 0.02,
    noiseType: 'white',
    filterType: 'bandpass',
    frequency: 1900,
    q: 0.8,
    decay: 0.18,
    brightness: 0.7,
  },
  [DrumVoice.SnareElectric]: {
    kind: 'snare',
    pitch: 'A2',
    pitchDecay: 0.015,
    noiseType: 'white',
    filterType: 'bandpass',
    frequency: 2400,
    q: 1.1,
    decay: 0.14,
    brightness: 0.7,
  },
  [DrumVoice.SideStick]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'bandpass',
    frequency: 2600,
    q: 2.2,
    decay: 0.05,
    brightness: 0.5,
  },
  [DrumVoice.HandClap]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'bandpass',
    frequency: 1250,
    q: 1.2,
    decay: 0.13,
    brightness: 0.5,
  },
  [DrumVoice.HihatClosed]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 8200,
    q: 1,
    decay: 0.045,
    brightness: 0.6,
  },
  [DrumVoice.HihatPedal]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 7800,
    q: 1,
    decay: 0.07,
    brightness: 0.5,
  },
  [DrumVoice.HihatOpen]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 7600,
    q: 1,
    decay: 0.34,
    brightness: 0.6,
  },
  [DrumVoice.Crash]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 4200,
    q: 0.5,
    decay: 1.6,
    brightness: 0.7,
  },
  [DrumVoice.Crash2]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 3800,
    q: 0.5,
    decay: 1.45,
    brightness: 0.7,
  },
  [DrumVoice.Ride]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 6200,
    q: 0.6,
    decay: 0.9,
    brightness: 0.65,
  },
  [DrumVoice.Ride2]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 5800,
    q: 0.6,
    decay: 0.85,
    brightness: 0.65,
  },
  [DrumVoice.Splash]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 5400,
    q: 0.5,
    decay: 0.5,
    brightness: 0.7,
  },
  [DrumVoice.ChineseCymbal]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 3200,
    q: 0.4,
    decay: 1.1,
    brightness: 0.7,
  },
  [DrumVoice.Tambourine]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 6000,
    q: 1.4,
    decay: 0.18,
    brightness: 0.6,
  },
  [DrumVoice.Vibraslap]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'bandpass',
    frequency: 2200,
    q: 1.6,
    decay: 0.5,
    brightness: 0.5,
  },
  [DrumVoice.Cabasa]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 7000,
    q: 1.2,
    decay: 0.09,
    brightness: 0.5,
  },
  [DrumVoice.Maracas]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'highpass',
    frequency: 7500,
    q: 1.2,
    decay: 0.07,
    brightness: 0.5,
  },
  [DrumVoice.GuiroShort]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'bandpass',
    frequency: 2000,
    q: 2,
    decay: 0.12,
    brightness: 0.4,
  },
  [DrumVoice.GuiroLong]: {
    kind: 'noise',
    noiseType: 'white',
    filterType: 'bandpass',
    frequency: 2000,
    q: 2,
    decay: 0.42,
    brightness: 0.4,
  },

  // ---- Tonal: struck wood and metal with a clear pitch.
  [DrumVoice.Cowbell]: {
    kind: 'cowbell',
    pitch: 'G#5',
    decay: 0.28,
    brightness: 0.45,
  },
  [DrumVoice.AgogoHigh]: {
    kind: 'tonal',
    oscillator: 'square',
    pitch: 'B5',
    decay: 0.25,
    brightness: 0.4,
  },
  [DrumVoice.AgogoLow]: {
    kind: 'tonal',
    oscillator: 'square',
    pitch: 'G5',
    decay: 0.28,
    brightness: 0.4,
  },
  [DrumVoice.Claves]: {
    kind: 'tonal',
    oscillator: 'triangle',
    pitch: 'D#7',
    decay: 0.05,
    brightness: 0.3,
  },
  [DrumVoice.WoodBlockHigh]: {
    kind: 'tonal',
    oscillator: 'triangle',
    pitch: 'D6',
    decay: 0.07,
    brightness: 0.35,
  },
  [DrumVoice.WoodBlockLow]: {
    kind: 'tonal',
    oscillator: 'triangle',
    pitch: 'A5',
    decay: 0.09,
    brightness: 0.35,
  },
  [DrumVoice.WhistleShort]: {
    kind: 'tonal',
    oscillator: 'sine',
    pitch: 'C7',
    decay: 0.12,
    brightness: 0.3,
  },
  [DrumVoice.WhistleLong]: {
    kind: 'tonal',
    oscillator: 'sine',
    pitch: 'C7',
    decay: 0.45,
    brightness: 0.3,
  },

  // ---- Metal: the genuinely inharmonic ones.
  [DrumVoice.RideBell]: { kind: 'metal', pitch: 'C6', decay: 0.7, brightness: 0.7 },
  [DrumVoice.TriangleOpen]: { kind: 'metal', pitch: 'E7', decay: 1.15, brightness: 0.45 },
  [DrumVoice.TriangleMuted]: { kind: 'metal', pitch: 'E7', decay: 0.12, brightness: 0.45 },
};

interface VoiceHandle {
  trigger: (time: number, velocity: number, decaySec: number, cutoff: number | null) => void;
  release: (time: number) => void;
  dispose: () => void;
}

/**
 * A synthesised drum kit covering the General MIDI percussion set.
 *
 * The soundfont this project loads has no GM percussion bank — its `synth_drum`
 * entry is one pitched tone that transposes — so every drum came out as the same
 * sound. Synthesising the kit costs nothing to download and, unlike a single
 * sampled tone, can respond to how hard each drum is struck.
 */
export class DrumKit {
  private voices: Map<DrumVoice, VoiceHandle> = new Map();
  private ringingUntil: Map<DrumVoice, number> = new Map();
  private hitCount: number = 0;
  private output: Tone.ToneAudioNode;
  private samples: DrumSampleBank | null;
  private ctx: AudioContext | null;

  constructor(
    output: Tone.ToneAudioNode,
    samples: DrumSampleBank | null = null,
    ctx: AudioContext | null = null,
  ) {
    this.output = output;
    this.samples = samples;
    this.ctx = ctx;
  }

  /**
   * Plays a recorded hit.
   *
   * Recordings already carry the change in tone that comes with playing harder —
   * that is what velocity layers are — so unlike the synthesised voices these are
   * only shaped by level, plus a slight detune so repeated hits are not
   * bit-identical copies of each other.
   */
  private playSample(buffer: AudioBuffer, time: number, velocity: number, choke: boolean): boolean {
    if (!this.ctx) return false;

    try {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      // Some audio contexts (Tone's wrapped rawContext in the browser) expose no detune on
      // buffer sources. Without this guard the missing property threw, and every recorded hit
      // silently fell back to the synthesised drum.
      if (source.detune) source.detune.value = this.variance(3) * 12;

      const gain = this.ctx.createGain();
      gain.gain.value = velocity;
      source.connect(gain);
      Tone.connect(gain, this.output);

      source.start(time);
      if (choke) {
        gain.gain.setValueAtTime(velocity, time + 0.06);
        gain.gain.linearRampToValueAtTime(0.0001, time + 0.11);
        source.stop(time + 0.12);
      }
      source.addEventListener(
        'ended',
        () => {
          try {
            source.disconnect();
            gain.disconnect();
          } catch {
            // Ignore teardown races.
          }
        },
        { once: true },
      );
      return true;
    } catch {
      return false;
    }
  }

  private build(voice: DrumVoice): VoiceHandle {
    const spec = SPECS[voice];

    if (spec.kind === 'membrane') {
      const synth = new Tone.MembraneSynth({
        pitchDecay: spec.pitchDecay ?? 0.02,
        octaves: 5,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.001, decay: spec.decay, sustain: 0.01, release: 0.35 },
      }).connect(this.output);

      return {
        trigger: (time, velocity, decaySec) => {
          synth.envelope.decay = decaySec;
          synth.triggerAttackRelease(spec.pitch ?? 'C2', decaySec * 0.8, time, velocity);
        },
        release: (time) => synth.triggerRelease(time),
        dispose: () => synth.dispose(),
      };
    }

    if (spec.kind === 'tonal') {
      const synth = new Tone.Synth({
        oscillator: { type: spec.oscillator ?? 'square' },
        envelope: { attack: 0.001, decay: spec.decay, sustain: 0, release: 0.06 },
      }).connect(this.output);

      return {
        trigger: (time, velocity, decaySec) => {
          synth.envelope.decay = decaySec;
          synth.triggerAttackRelease(spec.pitch ?? 'C5', decaySec, time, velocity);
        },
        release: (time) => synth.triggerRelease(time),
        dispose: () => synth.dispose(),
      };
    }

    if (spec.kind === 'snare') {
      const membrane = new Tone.MembraneSynth({
        pitchDecay: spec.pitchDecay ?? 0.02,
        octaves: 3.5,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.001, decay: spec.decay * 0.7, sustain: 0.01, release: 0.15 },
      }).connect(this.output);

      const filter = new Tone.Filter({
        type: spec.filterType ?? 'bandpass',
        frequency: spec.frequency ?? 1900,
        Q: spec.q ?? 0.8,
      }).connect(this.output);

      const noise = new Tone.NoiseSynth({
        noise: { type: spec.noiseType ?? 'white' },
        envelope: { attack: 0.001, decay: spec.decay, sustain: 0, release: 0.05 },
      }).connect(filter);

      return {
        trigger: (time, velocity, decaySec, cutoff) => {
          if (cutoff !== null) filter.frequency.setValueAtTime(cutoff, time);
          membrane.envelope.decay = decaySec * 0.7;
          noise.envelope.decay = decaySec;
          membrane.triggerAttackRelease(spec.pitch ?? 'G2', decaySec * 0.6, time, velocity * 0.7);
          noise.triggerAttackRelease(decaySec, time, velocity * 0.85);
        },
        release: (time) => {
          membrane.triggerRelease(time);
          noise.triggerRelease(time);
        },
        dispose: () => {
          membrane.dispose();
          noise.dispose();
          filter.dispose();
        },
      };
    }

    if (spec.kind === 'cowbell') {
      const osc1 = new Tone.Synth({
        oscillator: { type: 'square' },
        envelope: { attack: 0.001, decay: spec.decay, sustain: 0, release: 0.06 },
      });
      const osc2 = new Tone.Synth({
        oscillator: { type: 'square' },
        envelope: { attack: 0.001, decay: spec.decay, sustain: 0, release: 0.06 },
      });
      const filter = new Tone.Filter({
        type: 'bandpass',
        frequency: 850,
        Q: 2.2,
      }).connect(this.output);
      osc1.connect(filter);
      osc2.connect(filter);

      return {
        trigger: (time, velocity, decaySec) => {
          osc1.envelope.decay = decaySec;
          osc2.envelope.decay = decaySec;
          osc1.triggerAttackRelease('G#5', decaySec, time, velocity * 0.6);
          osc2.triggerAttackRelease('C#5', decaySec, time, velocity * 0.4);
        },
        release: (time) => {
          osc1.triggerRelease(time);
          osc2.triggerRelease(time);
        },
        dispose: () => {
          osc1.dispose();
          osc2.dispose();
          filter.dispose();
        },
      };
    }

    if (spec.kind === 'metal') {
      const synth = new Tone.MetalSynth({
        envelope: { attack: 0.001, decay: spec.decay, release: 0.2 },
        harmonicity: 5.1,
        modulationIndex: 32,
        resonance: 4000,
        octaves: 1.5,
      }).connect(this.output);

      return {
        trigger: (time, velocity, decaySec) => {
          synth.envelope.decay = decaySec;
          synth.triggerAttackRelease(decaySec, time, velocity);
        },
        release: (time) => synth.triggerRelease(time),
        dispose: () => synth.dispose(),
      };
    }

    const filter = new Tone.Filter({
      type: spec.filterType ?? 'highpass',
      frequency: spec.frequency ?? 6000,
      Q: spec.q ?? 1,
    }).connect(this.output);
    const synth = new Tone.NoiseSynth({
      noise: { type: spec.noiseType ?? 'white' },
      envelope: { attack: 0.001, decay: spec.decay, sustain: 0, release: 0.05 },
    }).connect(filter);

    return {
      trigger: (time, velocity, decaySec, cutoff) => {
        if (cutoff !== null) filter.frequency.setValueAtTime(cutoff, time);
        synth.envelope.decay = decaySec;
        synth.triggerAttackRelease(decaySec, time, velocity);
      },
      release: (time) => synth.triggerRelease(time),
      dispose: () => {
        synth.dispose();
        filter.dispose();
      },
    };
  }

  private get(voice: DrumVoice): VoiceHandle {
    const existing = this.voices.get(voice);
    if (existing) return existing;
    const built = this.build(voice);
    this.voices.set(voice, built);
    return built;
  }

  /**
   * Two identical hits are the giveaway that nobody is playing.
   *
   * A real drum is never struck in exactly the same place twice, so each hit is
   * nudged in length and colour. The variation is derived from a counter rather
   * than a random number so that a re-render — the MP3 export, most importantly —
   * reproduces the take the user actually heard.
   */
  private variance(salt: number): number {
    const x = Math.sin(this.hitCount * 12.9898 + salt * 78.233) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  }

  play(
    voice: DrumVoice,
    time: number,
    velocity: number,
    _durationSec: number,
    choke: boolean = false,
  ): void {
    const spec = SPECS[voice];
    if (!spec) return;

    const vel = Math.max(0.04, Math.min(1, velocity));
    this.hitCount++;

    // A hi-hat closing cuts the open one; a hand on a cymbal stops it ringing.
    const group = chokeGroupOf(voice);

    if (group !== undefined) {
      for (const other of CHOKE_GROUPS[group]) {
        if (other === voice) continue;
        if ((this.ringingUntil.get(other) ?? 0) > time) {
          try {
            this.voices.get(other)?.release(time);
          } catch {
            // A choke that fails is not worth losing the hit over.
          }
          this.ringingUntil.set(other, time);
        }
      }
    }

    // Harder playing is longer and brighter, not merely louder.
    const b = spec.brightness;
    // A choked note is a hand on the cymbal: it stops, rather than being played
    // more quietly. On a drum that barely rings there is nothing to cut.
    const decaySec = choke
      ? Math.min(spec.decay, 0.11)
      : Math.max(0.02, spec.decay * (0.72 + 0.45 * vel) * (1 + this.variance(1) * 0.06));
    const cutoff =
      spec.kind === 'noise' && spec.frequency
        ? spec.frequency * Math.pow(0.55 + vel * 0.75, b) * (1 + this.variance(2) * 0.05)
        : null;

    // A recorded hit is always better than a synthesised one, but a kit may only
    // cover part of the set, so this falls through voice by voice.
    const sample = this.samples?.get(voice, vel);

    if (sample && this.playSample(sample, time, vel, choke)) {
      this.ringingUntil.set(voice, time + (choke ? 0.12 : sample.duration));
      return;
    }

    try {
      this.get(voice).trigger(time, vel, decaySec, cutoff);
      this.ringingUntil.set(voice, time + decaySec);
    } catch {
      // A drum that fails to fire must never take the rest of playback with it.
    }
  }

  dispose(): void {
    this.voices.forEach((v) => {
      try {
        v.dispose();
      } catch {
        // Ignore disposal errors.
      }
    });
    this.voices.clear();
    this.ringingUntil.clear();
  }
}
