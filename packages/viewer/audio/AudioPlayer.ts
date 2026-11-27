import {
  DEFAULT_SOUND_BANK,
  MixerJSON,
  SoundBankId,
  isUnpitchedInstrument,
  mixerChannel,
  mixerMaster,
  percussionMapFor,
} from '@scorelabs/core';
import Soundfont from 'soundfont-player';
import * as Tone from 'tone';

import {
  Instrument,
  InstrumentFamily,
  InstrumentPreset,
  PRESET_INSTRUMENTS,
} from '../models/Instrument';
import { NoteSet } from '../models/NoteSet';
import { Pitch } from '../models/Pitch';
import { Score } from '../models/Score';
import { Articulation, PercussionMapEntry } from '../models/types';
import {
  ChannelDspChain,
  buildChordAccompanimentEvents,
  createInstrumentDspChain,
} from './engine/ChannelDsp';
import { DrumKit, DrumVoice, GM_PERCUSSION, resolveDrumVoice } from './engine/DrumKit';
import { DrumSampleBank } from './engine/DrumSampleBank';
import { RawSoundfont, SampleInstrument } from './engine/SampleInstrument';
import {
  PlayableInstrument,
  SampleArticulation,
  SpessaInstrument,
  SpessaSynthHost,
  gmProgramForSound,
} from './engine/SpessaInstrument';
import { roomImpulseChannels } from './engine/roomImpulse';
import {
  isOrchestralStringSection,
  soundfontGainFor,
  soundfontNameFor,
} from './engine/soundfontNames';
import { unlockRawAudioContextSync } from './iosAudioSession';
import { buildPerformance } from './performance/buildPerformance';
import { humanize } from './performance/humanize';
import {
  InstrumentProfile,
  getInstrumentProfile,
  withSectionStringProfile,
} from './performance/instrumentProfiles';
import { mapAcrossTimings } from './performance/retime';
import { Excitation, Performance, PerformanceNote } from './performance/types';

export type { MeasureTiming } from './performance/types';

type PlaybackEngine = 'samples';

/**
 * Acoustic space archetype inferred from the score's instrumentation:
 * - 'studio': Pop/Rock/Jazz combo with drums, electric guitar/bass, or synths (tight room, crisp pre-delay)
 * - 'recital': Solo instrument or intimate duo (warm wooden salon)
 * - 'chamber': 3-7 acoustic players such as string quartet or wind/brass quintet (resonant chamber hall)
 * - 'orchestral': Symphony orchestra or large multi-family ensemble (spacious concert hall, 25ms stage pre-delay)
 * - 'choral': Choir / vocal ensemble / organ (warm cathedral/sacred acoustic)
 */
export type EnsembleSpace = 'studio' | 'recital' | 'chamber' | 'orchestral' | 'choral';

const STUDIO_RHYTHM_SOUNDS = new Set<string>([
  InstrumentPreset.ElectricGuitar,
  InstrumentPreset.ElectricPiano,
  InstrumentPreset.Bass,
  InstrumentPreset.SynthLead,
  InstrumentPreset.SynthPad,
  InstrumentPreset.Drums,
]);

const BASS_REGISTER_SOUNDS = new Set<string>([
  InstrumentPreset.DoubleBass,
  InstrumentPreset.Bass,
  InstrumentPreset.Tuba,
  InstrumentPreset.Bassoon,
  InstrumentPreset.BassClarinet,
  InstrumentPreset.BaritoneSax,
  InstrumentPreset.Timpani,
]);

export function inferEnsembleSpace(score: Score): EnsembleSpace {
  const parts = score.parts;
  const total = parts.length;
  if (total === 0) return 'recital';

  let voiceCount = 0;
  let organCount = 0;
  let studioCount = 0;
  const orchestralFamilies = new Set<InstrumentFamily>();

  for (const part of parts) {
    const inst = part.instrument || PRESET_INSTRUMENTS['piano'];
    if (inst.family === InstrumentFamily.Voice) voiceCount++;
    if (inst.sound === InstrumentPreset.Organ) organCount++;
    if (isUnpitchedInstrument(inst) || (inst.sound && STUDIO_RHYTHM_SOUNDS.has(inst.sound))) {
      studioCount++;
    }
    if (
      inst.family === InstrumentFamily.String ||
      inst.family === InstrumentFamily.Woodwind ||
      inst.family === InstrumentFamily.Brass ||
      inst.family === InstrumentFamily.Percussion
    ) {
      orchestralFamilies.add(inst.family);
    }
  }

  if (voiceCount >= 2 && voiceCount + organCount >= Math.ceil(total * 0.6)) {
    return 'choral';
  }
  if (studioCount >= 1 && total <= 7 && studioCount >= Math.ceil(total * 0.34)) {
    return 'studio';
  }
  if (total >= 8 || (total >= 5 && orchestralFamilies.size >= 3)) {
    return 'orchestral';
  }
  if (total >= 3) {
    return 'chamber';
  }
  return 'recital';
}

/**
 * Names for Tone's send/receive bus that a player's reverb sends land on. Tone keeps buses in
 * one static map keyed by name alone, so a shared name would hand a player built in another
 * audio context (the offline MP3 export) the live player's bus, and connecting to it throws.
 */
let reverbBusCount = 0;

/**
 * `?drumKit=<name>` in the page URL picks a drum kit under `/drums/`, for comparing kits
 * in the app. Only plain names are accepted, so the value cannot point anywhere else.
 */
function drumKitBaseFromUrl(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const kit = new URLSearchParams(window.location.search).get('drumKit');
    if (!kit || !/^[a-z0-9-]+$/i.test(kit)) return null;
    return `/drums/${kit}`;
  } catch {
    return null;
  }
}

/**
 * A sounding note, as the renderer needs it: where it starts, how long it lasts
 * and how loud it is. Derived from the same performance the audio is scheduled
 * from, so the highlighted note is always the note being heard.
 */
export interface TrackedNote {
  noteSet: NoteSet;
  note: PerformanceNote['note'];
  startTimeSec: number;
  durationMs: number;
  partIndex: number;
  staffIndex: number;
  measureIndex: number;
  noteIndex: number;
  velocity: number;
  soundingMidiNumber: number;
}

/** One part's playback settings, as the mixer sets them. See `MixerChannel`. */
export interface PartMix {
  /** Percentage of the instrument's natural level; 100 is unity. */
  volume: number;
  muted: boolean;
  /** -100 hard left … 100 hard right. */
  pan: number;
  /** How much of this part reaches the reverb bus, 0-100. */
  reverb: number;
}

const DEFAULT_PART_MIX: PartMix = { volume: 100, muted: false, pan: 0, reverb: 25 };

/** A 0-100 percentage as a gain in decibels; 0 % is silence rather than -0 dB. */
function percentToDb(percent: number): number {
  return percent <= 0 ? -Infinity : 20 * Math.log10(percent / 100);
}

export class AudioPlayer {
  private readonly reverbBus = `reverb-${++reverbBusCount}`;
  private static soundfontAssetLoads: Map<string, Promise<void>> = new Map();

  private partChannels: Map<number, Tone.Channel> = new Map();
  /**
   * Each part's tap into the reverb bus. Held rather than re-created because
   * `Channel.send` opens a *new* connection every call — asking twice would stack
   * two sends on one channel and double its reverb.
   */
  private partSends: Map<number, Tone.Gain<'decibels'>> = new Map();
  private partSettings: Map<number, PartMix> = new Map();
  private customPartSettings: Set<number> = new Set();
  private sampleInstruments: Map<string, SampleInstrument> = new Map();
  /** Decoded RawSoundfont banks shared across parts on this player's AudioContext. */
  private rawSoundfonts: Map<string, Promise<RawSoundfont>> = new Map();
  private drumKits: Map<number, DrumKit> = new Map();
  private drumSamples: DrumSampleBank | null = null;

  private performance: Performance | null = null;
  private performanceKey: string = '';
  private performanceScore: Score | null = null;

  private isPlaying: boolean = false;
  private totalDuration: number = 0;
  private activeTempSynths: Set<{ dispose: () => void }> = new Set();
  /**
   * The start (transport seconds) of the latest note handed to an instrument. Notes are handed
   * over a little before they sound, so a retime must not schedule these again.
   */
  private handedThroughSec = -Infinity;
  private masterAnalyser: Tone.Analyser | null = null;
  private masterLimiter: Tone.Limiter | null = null;
  private masterBus: Tone.Gain | null = null;
  private masterReverb: Tone.Convolver | null = null;
  private reverbPreDelay: Tone.Delay | null = null;
  private reverbHighpass: Tone.Filter | null = null;
  private reverbFilter: Tone.Filter | null = null;
  /** Room impulses built so far, per level and ensemble space, for the context they were built in. */
  private roomImpulses: Map<string, Tone.ToneAudioBuffer> = new Map();
  /** Memo for {@link getTrackedNotes}, keyed on the performance it was derived from. */
  private trackedNotesCache: { source: unknown; notes: TrackedNote[] } | null = null;
  private reverbReturn: Tone.Channel | null = null;
  private reverbLevel: 'low' | 'medium' | 'high' = 'medium';
  private ensembleSpace: EnsembleSpace = 'chamber';
  private ensembleHeadroomGain: number = 1;
  private playbackEngine: PlaybackEngine = 'samples';
  private humanization: number = 1;

  private lastStartMeasure: number = 0;
  private lastMetronomeEnabled: boolean = false;
  private lastPlaybackSpeed: number = 100;

  /** Per-part selected sound bank (default: `'spessasynth'`). */
  private partSoundBanks: Map<number, SoundBankId> = new Map();
  private spessaInstruments: Map<string, SpessaInstrument> = new Map();
  private spessaHost: SpessaSynthHost | null = null;
  private partDspChains: Map<number, ChannelDspChain> = new Map();

  /** Optional A-B measure loop range (0-based inclusive) with practice tempo ramp. */
  private loopRange: {
    startMeasure: number;
    endMeasure: number;
    rampStepPercent: number;
    maxSpeedPercent: number;
  } | null = null;

  /** Optional chord symbol auto-voicing accompaniment track (played via Spessa/FluidR3 piano). */
  private chordPlaybackEnabled: boolean = false;
  private chordAccompanimentInstrument: PlayableInstrument | null = null;

  public static readonly DEFAULT_SF3_URL = '/samples/sf3/MuseScore_General.sf3';
  public static readonly DEFAULT_SPESSA_WORKLET_URL = '/worklets/spessasynth_processor.min.js';

  constructor() {}

  // ---------------------------------------------------------------- lifecycle

  /**
   * Ensures the master chain: all part channels and the reverb return feed masterBus,
   * which passes through a transparent fast lookahead Limiter (-0.8 dBFS) before reaching
   * Tone.Destination, preventing inter-sample peaks and digital clipping during large orchestral tuttis.
   */
  private ensureMasterChain(): Tone.Gain {
    if (this.masterBus) return this.masterBus;
    this.masterLimiter = new Tone.Limiter(-0.8);
    this.masterLimiter.toDestination();
    this.masterBus = new Tone.Gain(1);
    this.masterBus.connect(this.masterLimiter);
    return this.masterBus;
  }

  public getMasterAnalyser(): Tone.Analyser {
    if (!this.masterAnalyser) {
      this.masterAnalyser = new Tone.Analyser('waveform', 128);
      Tone.getDestination().connect(this.masterAnalyser);
    }
    return this.masterAnalyser;
  }

  public getLastStartMeasure(): number {
    return this.lastStartMeasure;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public unlockAudioContextSync(): void {
    const ctx = Tone.getContext();
    unlockRawAudioContextSync(ctx.rawContext);
    if (ctx.state !== 'running') {
      try {
        const p = ctx.resume();

        if (p && typeof p.catch === 'function') {
          void p.catch(() => {});
        }
      } catch {
        // Ignore synchronous resume errors outside user gestures.
      }
    }
  }

  async init(): Promise<void> {
    this.unlockAudioContextSync();
    const ctx = Tone.getContext();

    // Tone defaults to 100 ms lookAhead, which adds ~150-200 ms of start delay on Play.
    // 30 ms keeps Web Audio scheduling glitch-free while making Play feel immediate, and
    // getVisualLatencyOffset() reads ctx.lookAhead directly so cursor sync stays exact.
    if (typeof ctx.lookAhead === 'number' && ctx.lookAhead > 0.03) {
      ctx.lookAhead = 0.03;
    }
    if (ctx.state !== 'running') {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Tone.start().catch(() => undefined),
        new Promise<void>((resolve) => {
          timeoutId = setTimeout(resolve, 500);
        }),
      ]);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
      this.unlockAudioContextSync();
    }
    this.ensureMasterChain();
    this.ensureMasterReverb();
    void this.ensureDrumSamples();
  }

  resumeSync(): void {
    this.unlockAudioContextSync();
    this.ensureMasterChain();
    this.ensureMasterReverb();
  }

  /**
   * The reverb is an aux *return*, not an insert on the whole mix.
   *
   * It used to sit between every part and the output with a fixed dry/wet, which meant
   * reverb was one global amount — a solo flute and a close-mic'd drum kit got exactly
   * the same tail. As a return it is fully wet and each part decides how much of itself
   * to send (see `MixerChannel.reverb`), which is how a desk does it.
   */
  private ensureMasterReverb(): void {
    if (this.masterReverb) return;
    try {
      const master = this.ensureMasterChain();
      const params = this.getReverbParams(this.reverbLevel, this.ensembleSpace);
      this.masterReverb = new Tone.Convolver(
        this.getRoomImpulse(this.reverbLevel, this.ensembleSpace),
      );
      this.masterReverb.connect(master);

      // Acoustic staging:
      // - Pre-delay separates dry attack transients from the diffuse room reflection tail.
      // - Highpass filter (Abbey Road technique, ~135-180 Hz) prevents bass instruments, timpani,
      //   and kick drums from filling the hall impulse with low-frequency mud.
      // - Lowpass filter (6500 Hz) rolls off excessive high-frequency splash into the comb filters.
      this.reverbPreDelay = new Tone.Delay(params.preDelaySec);
      this.reverbHighpass = new Tone.Filter(params.highpassHz, 'highpass');
      this.reverbFilter = new Tone.Filter(6500, 'lowpass');
      this.reverbPreDelay.connect(this.reverbHighpass);
      this.reverbHighpass.connect(this.reverbFilter);
      this.reverbFilter.connect(this.masterReverb);

      this.reverbReturn = new Tone.Channel({ volume: params.returnDb });
      this.reverbReturn.receive(this.reverbBus);
      this.reverbReturn.connect(this.reverbPreDelay);
    } catch (err) {
      console.warn('[AudioPlayer] Master reverb unavailable, continuing dry:', err);
      this.masterReverb = null;
    }
  }

  /**
   * The room, plus how loud its return sits and how its acoustic geometry scales for
   * the current ensemble space ('studio', 'recital', 'chamber', 'orchestral', 'choral').
   */
  private getReverbParams(
    level: 'low' | 'medium' | 'high',
    space: EnsembleSpace = this.ensembleSpace,
  ): {
    rt60: number;
    dampeningHz: number;
    returnDb: number;
    preDelaySec: number;
    highpassHz: number;
    earlyReflectionSpanSec: number;
    diffusionBloomSec: number;
    sendScale: number;
  } {
    let baseRt60 = 1.6;
    let baseDampHz = 2400;
    let returnDb = 0;

    switch (level) {
      case 'low':
        baseRt60 = 0.9;
        baseDampHz = 3600;
        returnDb = -6;
        break;
      case 'high':
        baseRt60 = 2.6;
        baseDampHz = 1800;
        returnDb = 4;
        break;
      case 'medium':
      default:
        baseRt60 = 1.6;
        baseDampHz = 2400;
        returnDb = 0;
        break;
    }

    const spaceProfiles: Record<
      EnsembleSpace,
      {
        rt60Scale: number;
        dampDeltaHz: number;
        preDelaySec: number;
        highpassHz: number;
        earlySpanSec: number;
        bloomSec: number;
        sendScale: number;
      }
    > = {
      studio: {
        rt60Scale: 0.62,
        dampDeltaHz: 600,
        preDelaySec: 0.01,
        highpassHz: 185,
        earlySpanSec: 0.04,
        bloomSec: 0.01,
        sendScale: 0.68,
      },
      recital: {
        rt60Scale: 0.82,
        dampDeltaHz: 350,
        preDelaySec: 0.014,
        highpassHz: 130,
        earlySpanSec: 0.055,
        bloomSec: 0.015,
        sendScale: 0.85,
      },
      chamber: {
        rt60Scale: 1.0,
        dampDeltaHz: 0,
        preDelaySec: 0.018,
        highpassHz: 145,
        earlySpanSec: 0.07,
        bloomSec: 0.018,
        sendScale: 1.0,
      },
      orchestral: {
        rt60Scale: 1.32,
        dampDeltaHz: -200,
        preDelaySec: 0.026,
        highpassHz: 165,
        earlySpanSec: 0.09,
        bloomSec: 0.03,
        sendScale: 1.22,
      },
      choral: {
        rt60Scale: 1.42,
        dampDeltaHz: -300,
        preDelaySec: 0.022,
        highpassHz: 135,
        earlySpanSec: 0.09,
        bloomSec: 0.032,
        sendScale: 1.18,
      },
    };

    const sp = spaceProfiles[space];
    return {
      rt60: Math.max(0.4, Math.min(3.8, baseRt60 * sp.rt60Scale)),
      dampeningHz: Math.max(1200, Math.min(5000, baseDampHz + sp.dampDeltaHz)),
      returnDb,
      preDelaySec: sp.preDelaySec,
      highpassHz: sp.highpassHz,
      earlyReflectionSpanSec: sp.earlySpanSec,
      diffusionBloomSec: sp.bloomSec,
      sendScale: sp.sendScale,
    };
  }

  /**
   * The room for a level and ensemble space, as a convolution impulse built on the current context.
   *
   * Built once per (level, space, sampleRate): an impulse is a few hundred KB of samples, and
   * the offline export builds its own context, which needs its own buffer.
   */
  private getRoomImpulse(
    level: 'low' | 'medium' | 'high',
    space: EnsembleSpace = this.ensembleSpace,
  ): Tone.ToneAudioBuffer {
    const ctx = Tone.getContext();
    const sampleRate =
      typeof ctx.sampleRate === 'number' && ctx.sampleRate > 0 ? ctx.sampleRate : 44100;
    const key = `${level}:${space}@${sampleRate}`;
    const cached = this.roomImpulses.get(key);
    if (cached) return cached;

    const params = this.getReverbParams(level, space);
    const [left, right] = roomImpulseChannels({
      sampleRate,
      rt60: params.rt60,
      dampeningHz: params.dampeningHz,
      earlyReflectionSpanSec: params.earlyReflectionSpanSec,
      diffusionBloomSec: params.diffusionBloomSec,
    });
    let buffer: AudioBuffer;

    try {
      buffer = ctx.createBuffer(2, left.length, sampleRate);
    } catch {
      buffer = new AudioBuffer({ numberOfChannels: 2, length: left.length, sampleRate });
    }
    buffer.copyToChannel(left, 0);
    buffer.copyToChannel(right, 1);

    const impulse = new Tone.ToneAudioBuffer(buffer);
    this.roomImpulses.set(key, impulse);
    return impulse;
  }

  private applyReverbSpaceParams(): void {
    this.ensureMasterReverb();
    const params = this.getReverbParams(this.reverbLevel, this.ensembleSpace);

    if (this.masterReverb) {
      try {
        this.masterReverb.buffer = this.getRoomImpulse(this.reverbLevel, this.ensembleSpace);
      } catch (err) {
        console.warn('[AudioPlayer] Failed to update room impulse:', err);
      }
    }
    if (this.reverbReturn) {
      this.reverbReturn.volume.value = params.returnDb;
    }

    const preDelayParam = (
      this.reverbPreDelay as unknown as { delayTime?: { value: number } } | null
    )?.delayTime;
    if (preDelayParam) preDelayParam.value = params.preDelaySec;
    const hpFreqParam = (this.reverbHighpass as unknown as { frequency?: { value: number } } | null)
      ?.frequency;
    if (hpFreqParam) hpFreqParam.value = params.highpassHz;
  }

  public setReverbLevel(level: 'low' | 'medium' | 'high'): void {
    this.reverbLevel = level;
    this.applyReverbSpaceParams();
    const reverbRoomScale = this.spessaReverbRoomScale();
    this.spessaInstruments.forEach((inst, key) => {
      const m = key.match(/^part-(\d+)-/);
      if (!m) return;
      const partIndex = Number(m[1]);
      const mix = this.partSettings.get(partIndex) ?? DEFAULT_PART_MIX;
      inst.updateMix({
        volumePercent: mix.volume,
        pan: mix.pan,
        reverb: mix.reverb,
        muted: mix.muted,
        reverbRoomScale,
      });
    });
  }

  public getEnsembleSpace(): EnsembleSpace {
    return this.ensembleSpace;
  }

  public getEnsembleHeadroomGain(): number {
    return this.ensembleHeadroomGain;
  }

  /** Output fader for the whole mix, as a percentage. See `MixerMaster.volume`. */
  public setMasterVolume(percent: number): void {
    Tone.getDestination().volume.value = percentToDb(percent);
  }

  /** Retained for backwards compatibility; playback always uses sampled engines (Spessa/FluidR3). */
  public setPlaybackEngine(_engine: string): void {
    this.playbackEngine = 'samples';
  }

  public getPlaybackEngine(): PlaybackEngine {
    return this.playbackEngine;
  }

  /**
   * How much unnotated human variation to add, 0..1. Turning it off gives a
   * strictly metronomic reading, which is what a user practising against the
   * playback usually wants.
   */
  public setHumanization(amount: number): void {
    this.humanization = Math.max(0, Math.min(2, amount));
  }

  public getHumanization(): number {
    return this.humanization;
  }

  /**
   * Sets the expressive playback mode:
   * - 'strict': metronomic, zero rubato, clean practice mode
   * - 'natural': subtle human timing, metric groove, and melodic phrasing
   * - 'concert': full dynamic phrase arcs, agogic rubato, and expressive vibrato bloom
   */
  public setExpressionMode(mode: 'strict' | 'natural' | 'concert'): void {
    if (mode === 'strict') this.setHumanization(0);
    else if (mode === 'concert') this.setHumanization(1.5);
    else this.setHumanization(1);
  }

  public getExpressionMode(): 'strict' | 'natural' | 'concert' {
    if (this.humanization <= 0.05) return 'strict';
    if (this.humanization >= 1.25) return 'concert';
    return 'natural';
  }

  // ------------------------------------------------------------------ routing

  /**
   * Every part gets a channel, whichever engine is playing it.
   *
   * The sampled engine used to bypass this and route straight to the reverb,
   * which is why the per-part volume and mute controls silently did nothing
   * unless the synth engine happened to be selected.
   */
  private getPartChannel(partIndex: number, profile?: InstrumentProfile): Tone.Channel {
    const existing = this.partChannels.get(partIndex);
    if (existing) return existing;

    const master = this.ensureMasterChain();
    this.ensureMasterReverb();
    const channel = new Tone.Channel({ volume: 0 });
    channel.connect(master);
    this.partSends.set(partIndex, channel.send(this.reverbBus, -Infinity));

    // An instrument profile's pan is where that instrument sits in the ensemble by
    // convention (first violins left, celli right). It is the starting point the mixer
    // then overrides, so it is folded in as the channel's default rather than forced.
    // Registered before the settings are applied: applying reads the channel back out of
    // the map, so a channel that is not in it yet would silently get nothing.
    this.partChannels.set(partIndex, channel);

    const stored = this.partSettings.get(partIndex);
    const settings = stored ?? {
      ...DEFAULT_PART_MIX,
      pan: (profile?.pan ?? 0) * 100,
      reverb: profile?.defaultReverb ?? DEFAULT_PART_MIX.reverb,
    };
    this.partSettings.set(partIndex, settings);
    this.applyChannelSettings(partIndex, settings);
    return channel;
  }

  private applyChannelSettings(partIndex: number, settings: PartMix): void {
    const channel = this.partChannels.get(partIndex);

    if (channel) {
      channel.mute = settings.muted;
      channel.volume.value = percentToDb(settings.volume);
      channel.pan.value = Math.max(-1, Math.min(1, settings.pan / 100));
    }

    const send = this.partSends.get(partIndex);
    // Tone taps the send off the channel's output, so it is already post-fader and
    // post-mute; zeroing it here as well means a mute silences the tail whatever Tone
    // does internally, and keeps a muted part's reverb out of the master reverb tail.
    if (send) send.gain.value = settings.muted ? -Infinity : percentToDb(settings.reverb);
  }

  private updatePartSettings(partIndex: number, patch: Partial<PartMix>): void {
    const settings = { ...(this.partSettings.get(partIndex) ?? DEFAULT_PART_MIX), ...patch };
    this.partSettings.set(partIndex, settings);
    this.applyChannelSettings(partIndex, settings);
  }

  setPartVolume(partIndex: number, volume: number): void {
    this.updatePartSettings(partIndex, { volume });
  }

  setPartMuted(partIndex: number, muted: boolean): void {
    this.updatePartSettings(partIndex, { muted });
  }

  /** -100 hard left … 100 hard right. */
  setPartPan(partIndex: number, pan: number): void {
    this.customPartSettings.add(partIndex);
    this.updatePartSettings(partIndex, { pan });
  }

  /** How much of this part reaches the reverb bus, 0-100. */
  setPartReverb(partIndex: number, reverb: number): void {
    this.customPartSettings.add(partIndex);
    this.updatePartSettings(partIndex, { reverb });
  }

  /**
   * Automatically spreads multi-part orchestral sections (e.g. Violin I & II, Flute 1 & 2,
   * Horns 1-4) across their stereo stage arc and sets depth-appropriate hall reverb sends
   * for any part without an explicit mixer override.
   */
  public stageScoreParts(score: Score): void {
    const inferredSpace = inferEnsembleSpace(score);

    if (inferredSpace !== this.ensembleSpace || !this.masterReverb) {
      this.ensembleSpace = inferredSpace;
      this.applyReverbSpaceParams();
    }

    // Scale master bus headroom by active (non-empty) part count so large orchestral tuttis
    // preserve dynamic contrast without crushing scores that carry silent/unused staves.
    const activeParts = score.parts.filter((part) =>
      part.staves.some((st) =>
        st.measures.some((m) =>
          m.voices.some((voice) => voice.some((ns) => !ns.isRest && ns.notes.length > 0)),
        ),
      ),
    ).length;
    const partCount = Math.max(1, activeParts || score.parts.length);
    this.ensembleHeadroomGain =
      partCount <= 2 ? 1 : Math.max(0.45, 1 / Math.pow(partCount / 2, 0.28));
    this.ensureMasterChain();
    const masterGainParam = (this.masterBus as unknown as { gain?: { value: number } } | null)
      ?.gain;
    if (masterGainParam) masterGainParam.value = this.ensembleHeadroomGain;

    const spaceParams = this.getReverbParams(this.reverbLevel, this.ensembleSpace);

    const groups = new Map<string, number[]>();

    score.parts.forEach((part, partIndex) => {
      const inst = part.instrument || PRESET_INSTRUMENTS['piano'];
      const key = inst.sound || inst.family || 'default';
      const list = groups.get(key);
      if (list) list.push(partIndex);
      else groups.set(key, [partIndex]);
    });

    groups.forEach((partIndices) => {
      const count = partIndices.length;

      partIndices.forEach((partIndex, chairIdx) => {
        const inst = score.parts[partIndex]?.instrument || PRESET_INSTRUMENTS['piano'];
        const profile = getInstrumentProfile(inst);
        this.getPartChannel(partIndex, profile);

        if (this.customPartSettings.has(partIndex)) return;

        const basePan = (profile.pan ?? 0) * 100;
        const baseReverb = profile.defaultReverb ?? DEFAULT_PART_MIX.reverb;
        const bassAttenuation = inst.sound && BASS_REGISTER_SOUNDS.has(inst.sound) ? 0.72 : 1.0;

        let seatedPan = basePan;

        if (count >= 2) {
          if (inst.sound === InstrumentPreset.Violin && count === 2) {
            // Standard orchestral string seating: Violin I outer-left, Violin II inner-left
            seatedPan = chairIdx === 0 ? -55 : -25;
          } else {
            const span = Math.min(50, (count - 1) * 20);
            const offset = -span / 2 + (chairIdx / (count - 1)) * span;
            seatedPan = Math.max(-85, Math.min(85, basePan + offset));
          }
        }

        const seatedReverb = Math.max(
          6,
          Math.min(65, (baseReverb + chairIdx * 2) * spaceParams.sendScale * bassAttenuation),
        );
        this.updatePartSettings(partIndex, {
          pan: Math.round(seatedPan),
          reverb: Math.round(seatedReverb),
        });
      });
    });
  }

  /**
   * Push a whole desk in one go.
   *
   * `partIds` is in score order, so index and id line up; the mixer is keyed by id
   * precisely so that reordering the parts moves the settings with them.
   */
  applyMixer(mixer: MixerJSON | undefined, partIds: string[]): void {
    this.setMasterVolume(mixerMaster(mixer).volume);
    this.setReverbLevel(mixerMaster(mixer).reverb);

    partIds.forEach((partId, partIndex) => {
      const hasExplicitChannel = Boolean(mixer?.channels && partId in mixer.channels);
      const channel = mixerChannel(mixer, partId);
      const bank: SoundBankId = channel.soundBank ?? DEFAULT_SOUND_BANK;
      this.partSoundBanks.set(partIndex, bank);

      if (hasExplicitChannel) {
        this.customPartSettings.add(partIndex);
        this.updatePartSettings(partIndex, {
          volume: channel.volume,
          muted: channel.muted,
          pan: channel.pan,
          reverb: channel.reverb,
        });
      } else {
        this.customPartSettings.delete(partIndex);
        const existing = this.partSettings.get(partIndex);
        this.updatePartSettings(partIndex, {
          volume: channel.volume,
          muted: channel.muted,
          pan: existing?.pan ?? channel.pan,
          reverb: existing?.reverb ?? channel.reverb,
        });
      }

      // Sync live mix settings to any active SpessaSynth channel for this part.
      const mix = this.partSettings.get(partIndex) ?? DEFAULT_PART_MIX;
      const reverbRoomScale = this.spessaReverbRoomScale();
      this.spessaInstruments.forEach((inst, key) => {
        if (key.startsWith(`part-${partIndex}-`)) {
          inst.updateMix({
            volumePercent: mix.volume,
            pan: mix.pan,
            reverb: mix.reverb,
            muted: mix.muted,
            reverbRoomScale,
          });
        }
      });
    });
  }

  private spessaReverbRoomScale(): number {
    if (this.reverbLevel === 'low') return 0.45;
    if (this.reverbLevel === 'high') return 1.2;

    return 0.85;
  }

  public getPartSoundBank(partIndex: number): SoundBankId {
    return this.partSoundBanks.get(partIndex) ?? DEFAULT_SOUND_BANK;
  }

  public setPartSoundBank(partIndex: number, bank: SoundBankId): void {
    this.partSoundBanks.set(partIndex, bank);
  }

  /** Configure in-viewer A-B measure loop (0-based inclusive). Pass nulls to clear. */
  public setLoopRange(
    startMeasure: number | null,
    endMeasure: number | null,
    rampStepPercent: number = 0,
    maxSpeedPercent: number = 100,
  ): void {
    if (
      startMeasure === null ||
      endMeasure === null ||
      startMeasure < 0 ||
      endMeasure < startMeasure
    ) {
      this.loopRange = null;
      return;
    }
    this.loopRange = {
      startMeasure,
      endMeasure,
      rampStepPercent: Math.max(0, rampStepPercent),
      maxSpeedPercent: Math.max(20, Math.min(200, maxSpeedPercent)),
    };
  }

  public getLoopRange(): {
    startMeasure: number;
    endMeasure: number;
    rampStepPercent: number;
    maxSpeedPercent: number;
  } | null {
    return this.loopRange ? { ...this.loopRange } : null;
  }

  public setChordPlaybackEnabled(enabled: boolean): void {
    this.chordPlaybackEnabled = enabled;
  }

  public getChordPlaybackEnabled(): boolean {
    return this.chordPlaybackEnabled;
  }

  /**
   * Scrub playback: auditions all sounding notes at a given measure & beat offset
   * for ~320ms without starting transport playback.
   */
  public scrubAtMeasure(score: Score, measureIndex: number, beatOffsetQuarters: number = 0): void {
    const perf = this.ensurePerformance(score, 0, false, this.lastPlaybackSpeed);
    const timing = perf.measureTimings.find((t) => t.measureIndex === measureIndex);
    if (!timing) return;
    const secPerQuarter = (timing.msPerQuarter || 500) / 1000;
    const targetSec = timing.startTime + beatOffsetQuarters * secPerQuarter;
    const now = Tone.getContext().rawContext.currentTime;

    for (const note of perf.notes) {
      if (note.startSec <= targetSec + 0.03 && note.startSec + note.durationSec > targetSec) {
        const part = score.parts[note.partIndex];
        const inst = part?.instrument || PRESET_INSTRUMENTS['piano'];
        if (this.isPercussionInstrument(inst)) continue;
        const section = isOrchestralStringSection(inst.sound, part?.name, this.ensembleSpace);
        const playable = this.resolvePartPlayable(note.partIndex, inst, section);
        const event = note.events[0];

        if (playable && event) {
          playable.play({ ...event, durationSec: 0.32, startSec: 0, ringUntilSec: undefined }, now);
        }
      }
    }
  }

  getPartSettings(): Map<number, PartMix> {
    return this.partSettings;
  }

  // ------------------------------------------------------------------ samples

  private getSoundfontInstrumentName(instrument: Instrument, section = false): string {
    return soundfontNameFor(instrument.sound, { section });
  }

  private getSampleKey(partIndex: number, instrument: Instrument, section = false): string {
    const name = this.getSoundfontInstrumentName(instrument, section);
    return partIndex >= 0 ? `part-${partIndex}-${name}` : `preview-${name}`;
  }

  /**
   * Percussion never uses the soundfont.
   *
   * The soundfont source has no GM drum kit — its `synth_drum` entry is a single
   * pitched tone that transposes per note — so a kick and a hi-hat came out as
   * the same sound. Percussion parts are played by the synthesised kit instead.
   *
   * Unpitched percussion only: timpani and the mallet instruments have real
   * soundfont samples and play their notes at pitch.
   */
  private isPercussionInstrument(instrument?: Instrument): boolean {
    return isUnpitchedInstrument(instrument);
  }

  /**
   * Where soundfont instruments are fetched from.
   *
   * The public CDN is the default because mirroring 87 MB into every deployment
   * costs more in build time and bandwidth than the reliability is worth here.
   * `scripts/mirror-soundfonts.ts` produces a self-hosted copy for anyone who
   * wants one — a stricter uptime requirement, or an offline install — and this
   * is the switch that points playback at it.
   *
   * Deliberately not auto-detected: probing for a mirror that will usually not
   * be there costs every cold start a failed request to learn nothing.
   */
  private static readonly CDN_SOUNDFONT_BASE =
    'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM';

  private static soundfontBase: string = AudioPlayer.CDN_SOUNDFONT_BASE;

  /**
   * Serves instruments from a mirror instead of the public CDN.
   *
   * Pass the directory holding the `<name>-mp3.js` files, or null to go back to
   * the CDN. Takes effect for instruments loaded after the call.
   */
  public static setSoundfontBase(baseUrl: string | null): void {
    AudioPlayer.soundfontBase = baseUrl
      ? baseUrl.replace(/\/$/, '')
      : AudioPlayer.CDN_SOUNDFONT_BASE;
  }

  public static getSoundfontBase(): string {
    return AudioPlayer.soundfontBase;
  }

  private soundfontUrl(name: string): string {
    return `${AudioPlayer.soundfontBase}/${name}-mp3.js`;
  }

  private async preloadSoundfontAsset(url: string): Promise<void> {
    const existing = AudioPlayer.soundfontAssetLoads.get(url);

    if (existing) {
      await existing;
      return;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = setTimeout(() => controller?.abort(), 8000);

    const loadPromise = fetch(url, {
      cache: 'force-cache',
      ...(controller ? { signal: controller.signal } : {}),
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Soundfont preload failed: ${res.status}`);
        return res.arrayBuffer();
      })
      .then(() => undefined)
      .catch((err) => {
        AudioPlayer.soundfontAssetLoads.delete(url);
        console.warn('Soundfont preload failed:', err);
      })
      .finally(() => {
        clearTimeout(timeoutId);
      });
    AudioPlayer.soundfontAssetLoads.set(url, loadPromise);
    await loadPromise;
  }

  /**
   * Acoustic section-size weighting in dB for orchestral ensembles.
   *
   * After per-soundfont loudness normalization puts every single instrument on an
   * equal `mf` footing, a real symphony orchestra still has ~12-16 violins per
   * section against 1 solo clarinet or flute chair. Applying this acoustic weight
   * on the instrument's pre-fader gain keeps mixer faders at 100% unity while
   * giving string sections natural symphonic presence over single wind chairs,
   * and gently taming multi-chair stacks (e.g. 4 horns or 3 flutes playing unison).
   */
  private orchestralWeightDb(
    instrument: Instrument,
    section: boolean,
    space: EnsembleSpace,
    chairCount: number,
  ): number {
    if (space !== 'orchestral') return 0;

    let db = 0;

    if (section) {
      if (instrument.sound === InstrumentPreset.Violin) db += 2.5;
      else if (
        instrument.sound === InstrumentPreset.Viola ||
        instrument.sound === InstrumentPreset.Cello
      ) {
        db += 1.8;
      }
    } else if (instrument.sound === InstrumentPreset.DoubleBass) {
      db += 1.0;
    } else if (instrument.family === InstrumentFamily.Woodwind) {
      db -= 1.5;
    }

    // Multiple identical solo wind/brass chairs (e.g. 3 flutes, 4 horns) stack
    // acoustically; attenuate per chair slightly so unison stacks don't swamp strings.
    if (!section && chairCount >= 3) {
      db -= Math.min(2.0, (chairCount - 2) * 0.75);
    }

    return db;
  }

  private connectThroughPartDsp(
    partIndex: number,
    instrument: Instrument,
    ac: AudioContext,
    destGain: GainNode,
    profile: InstrumentProfile,
  ): void {
    const channel = this.getPartChannel(partIndex, profile);

    try {
      let dsp = this.partDspChains.get(partIndex);

      if (!dsp) {
        dsp = createInstrumentDspChain(ac, instrument.sound) ?? undefined;
        if (dsp) {
          this.partDspChains.set(partIndex, dsp);
          Tone.connect(dsp.output, channel);
        }
      }
      if (dsp) {
        destGain.connect(dsp.input);
      } else {
        Tone.connect(destGain, channel);
      }
    } catch {
      destGain.connect(ac.destination);
    }
  }

  private async ensureSampleInstrument(
    partIndex: number,
    instrument: Instrument,
    section = false,
    space: EnsembleSpace = this.ensembleSpace,
    chairCount = 1,
  ): Promise<SampleInstrument> {
    const key = this.getSampleKey(partIndex, instrument, section);
    const existing = this.sampleInstruments.get(key);
    if (existing) return existing;

    this.ensureMasterReverb();
    const baseProfile = getInstrumentProfile(instrument);
    const profile = section ? withSectionStringProfile(baseProfile, instrument.sound) : baseProfile;
    const ac = Tone.getContext().rawContext as unknown as AudioContext;
    const destGain = ac.createGain();
    const instrumentName = this.getSoundfontInstrumentName(instrument, section);
    const weightDb = this.orchestralWeightDb(instrument, section, space, chairCount);
    destGain.gain.value = soundfontGainFor(instrumentName) * Math.pow(10, weightDb / 20);

    // Route through optional instrument DSP (guitar amp/cab, SATB formants) into the part channel.
    this.connectThroughPartDsp(partIndex, instrument, ac, destGain, profile);

    const raw = await this.loadRawSoundfont(ac, instrumentName);

    const wrapped = new SampleInstrument(raw, ac, destGain, profile);
    this.sampleInstruments.set(key, wrapped);
    return wrapped;
  }

  private async ensureSpessaInstrument(
    partIndex: number,
    instrument: Instrument,
    section = false,
  ): Promise<SpessaInstrument | null> {
    const program = gmProgramForSound(instrument.sound, section);
    const key = `part-${partIndex}-spessa-${program}`;
    const existing = this.spessaInstruments.get(key);
    if (existing) return existing;

    const masterBus = this.ensureMasterChain();
    const ac = Tone.getContext().rawContext as unknown as AudioContext;
    const basePrefix = (
      typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
        ? import.meta.env.BASE_URL
        : '/'
    ).replace(/\/$/, '');

    const host = await SpessaSynthHost.getOrCreate(
      ac,
      (node) => {
        try {
          Tone.connect(node, masterBus);
        } catch {
          node.connect(ac.destination);
        }
      },
      `${basePrefix}${AudioPlayer.DEFAULT_SPESSA_WORKLET_URL}`,
      `${basePrefix}${AudioPlayer.DEFAULT_SF3_URL}`,
    );
    if (!host) return null;
    this.spessaHost = host;

    const mix = this.partSettings.get(partIndex) ?? DEFAULT_PART_MIX;
    const wrapped = new SpessaInstrument(host, partIndex, instrument.sound, program, {
      volumePercent: mix.volume,
      pan: mix.pan,
      reverb: mix.reverb,
      muted: mix.muted,
      reverbRoomScale: this.spessaReverbRoomScale(),
    });
    this.spessaInstruments.set(key, wrapped);

    return wrapped;
  }

  private resolvePartPlayable(
    partIndex: number,
    instrument: Instrument,
    section: boolean,
  ): PlayableInstrument | null {
    const bank = this.getPartSoundBank(partIndex);

    if (bank === 'spessasynth') {
      const program = gmProgramForSound(instrument.sound, section);
      const spessaKey = `part-${partIndex}-spessa-${program}`;
      const sp = this.spessaInstruments.get(spessaKey);
      if (sp) return sp;
    }

    // Fallback: FluidR3_GM SampleInstrument
    if (this.playbackEngine === 'samples') {
      const sf = this.sampleInstruments.get(this.getSampleKey(partIndex, instrument, section));

      if (sf) {
        return {
          play: (ev, when) => sf.play(ev, when),
          stop: () => sf.stopAll(),
        };
      }
    }

    return null;
  }

  /**
   * Loads and decodes a soundfont bank once per AudioPlayer (AudioContext) and
   * shares it across all parts that use the same GM patch. Each part's
   * `SampleInstrument` rewires every note node to its own part channel gain, so
   * a 39-part orchestra decodes ~11 unique banks instead of 39 copies.
   */
  private loadRawSoundfont(ac: AudioContext, instrumentName: string): Promise<RawSoundfont> {
    const cacheKey = `${AudioPlayer.soundfontBase}::${instrumentName}`;
    const existing = this.rawSoundfonts.get(cacheKey);
    if (existing) return existing;

    const nameToUrl = (name: string) => this.soundfontUrl(name);
    const loadPromise = (async () => {
      await this.preloadSoundfontAsset(nameToUrl(instrumentName));

      let decodeTimeoutId: ReturnType<typeof setTimeout> | undefined;
      return (await Promise.race([
        Soundfont.instrument(ac, instrumentName as Parameters<typeof Soundfont.instrument>[1], {
          soundfont: 'FluidR3_GM',
          format: 'mp3',
          destination: ac.destination,
          nameToUrl,
        }),
        new Promise<never>((_, reject) => {
          decodeTimeoutId = setTimeout(
            () => reject(new Error(`Soundfont load timed out: ${instrumentName}`)),
            20000,
          );
        }),
      ]).finally(() => {
        if (decodeTimeoutId !== undefined) clearTimeout(decodeTimeoutId);
      })) as unknown as RawSoundfont;
    })().catch((err) => {
      this.rawSoundfonts.delete(cacheKey);
      throw err;
    });

    this.rawSoundfonts.set(cacheKey, loadPromise);
    return loadPromise;
  }

  private async preloadSampleInstruments(score: Score): Promise<void> {
    const space = inferEnsembleSpace(score);
    const chairCounts = new Map<string, number>();

    score.parts.forEach((part) => {
      const inst = part.instrument || PRESET_INSTRUMENTS['piano'];
      const key = inst.sound || inst.family || 'default';
      chairCounts.set(key, (chairCounts.get(key) ?? 0) + 1);
    });

    const jobs: Array<Promise<unknown>> = [];

    score.parts.forEach((part, partIndex) => {
      const instrument = part.instrument || PRESET_INSTRUMENTS['piano'];
      if (this.isPercussionInstrument(instrument)) return;
      const bank = this.getPartSoundBank(partIndex);

      const section = isOrchestralStringSection(instrument.sound, part.name, space);
      const key = instrument.sound || instrument.family || 'default';
      const chairCount = chairCounts.get(key) ?? 1;

      if (bank === 'spessasynth') {
        jobs.push(
          this.ensureSpessaInstrument(partIndex, instrument, section).then<unknown>(
            (sp) =>
              sp ?? this.ensureSampleInstrument(partIndex, instrument, section, space, chairCount),
          ),
        );
        return;
      }

      jobs.push(this.ensureSampleInstrument(partIndex, instrument, section, space, chairCount));
    });

    if (jobs.length === 0) return;

    const results = await Promise.allSettled(jobs);
    const succeeded = results.filter((r) => r.status === 'fulfilled').length;

    if (succeeded === 0) {
      const firstErr = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      throw firstErr?.reason ?? new Error('All soundfont loads failed');
    }
  }

  private getDrumKit(partIndex: number, profile: InstrumentProfile): DrumKit {
    const existing = this.drumKits.get(partIndex);
    if (existing) return existing;
    const kit = new DrumKit(
      this.getPartChannel(partIndex, profile),
      this.drumSamples,
      Tone.getContext().rawContext as unknown as AudioContext,
    );
    this.drumKits.set(partIndex, kit);
    return kit;
  }

  /**
   * The percussion kit used unless the page asks for another with `?drumKit=`. FluidR3 is
   * rendered from the MIT-licensed FluidR3_GM soundfont; its notice ships in the kit folder.
   */
  public static readonly DEFAULT_DRUM_KIT_BASE = '/drums/fluidr3';
  private static defaultDrumSamplesBase: string | null =
    drumKitBaseFromUrl() ??
    `${(typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/').replace(/\/$/, '')}${AudioPlayer.DEFAULT_DRUM_KIT_BASE}`;

  public static setDefaultDrumSamplesBase(baseUrl: string | null): void {
    AudioPlayer.defaultDrumSamplesBase = baseUrl;
  }

  public static getDefaultDrumSamplesBase(): string | null {
    return AudioPlayer.defaultDrumSamplesBase;
  }

  private drumSamplesAttempted: boolean = false;

  private async ensureDrumSamples(): Promise<void> {
    if (this.drumSamples || this.drumSamplesAttempted || !AudioPlayer.defaultDrumSamplesBase) {
      return;
    }
    this.drumSamplesAttempted = true;
    try {
      const ac = Tone.getContext().rawContext as unknown as AudioContext;
      const bank = await DrumSampleBank.load(AudioPlayer.defaultDrumSamplesBase, ac);

      if (bank) {
        this.drumSamples = bank;
        this.drumKits.forEach((kit) => kit.dispose());
        this.drumKits.clear();
      }
    } catch {
      // Fall back to physical modeling synthesis
    }
  }

  /**
   * Downloads the recorded hits this performance will actually need.
   *
   * A full kit is a few hundred files and a chart usually touches five or six
   * drums, so the set is derived from the music rather than fetched wholesale.
   */
  private async primeDrumSamples(score: Score, performance: Performance): Promise<void> {
    await this.ensureDrumSamples();
    const bank = this.drumSamples;
    if (!bank) return;

    const voices = new Set<DrumVoice>();
    performance.notes.forEach((note) => {
      const instrument = score.parts[note.partIndex]?.instrument;
      if (!this.isPercussionInstrument(instrument)) return;
      voices.add(resolveDrumVoice(note.note, score.parts[note.partIndex]?.percussionMap));
    });

    if (voices.size > 0) await bank.prime(voices);
  }

  /**
   * Points the drum kit at a directory of recorded hits.
   *
   * Nothing is bundled with the app, so the synthesised kit is what plays until
   * one is installed. A kit that covers only some of the set is fine: every voice
   * it does not supply keeps using the synthesised voice. Passing null goes back
   * to pure synthesis.
   */
  public async setDrumSamples(baseUrl: string | null): Promise<boolean> {
    this.drumKits.forEach((kit) => kit.dispose());
    this.drumKits.clear();

    if (!baseUrl) {
      this.drumSamples = null;
      return false;
    }

    await this.init();
    this.drumSamples = await DrumSampleBank.load(
      baseUrl,
      Tone.getContext().rawContext as unknown as AudioContext,
    );
    return this.drumSamples !== null;
  }

  // -------------------------------------------------------------- performance

  /**
   * Builds (or reuses) the performance for these settings.
   *
   * There is exactly one traversal of the score now. The renderer and the
   * scheduler both read its result, so a marking can no longer be drawn and
   * highlighted without also being played.
   */
  private ensurePerformance(
    score: Score,
    startMeasure: number,
    metronomeEnabled: boolean,
    playbackSpeed: number,
  ): Performance {
    const key = [
      startMeasure,
      metronomeEnabled,
      playbackSpeed,
      this.humanization,
      this.playbackEngine,
    ].join(':');

    // Score is immutable — every edit produces a new instance — so reference
    // identity is an exact and cheap test for "is this the same music?". Keying
    // on its properties instead would happily replay a stale performance of a
    // score that had been edited without changing its tempo or part count.
    if (this.performance && this.performanceKey === key && this.performanceScore === score) {
      return this.performance;
    }

    const built = humanize(buildPerformance(score, startMeasure, metronomeEnabled, playbackSpeed), {
      amount: this.humanization,
    });
    this.performance = built;
    this.performanceKey = key;
    this.performanceScore = score;
    this.totalDuration = built.totalDurationSec;
    return built;
  }

  async prepare(score: Score, playbackSpeed: number = 100): Promise<void> {
    // Compute the performance synchronously BEFORE any async audio work so totalDuration
    // and trackedNotes (timeline waveform spikes, waterfall notes) are available immediately
    // on mount — without calling Tone.start() outside a user gesture (which hangs on iOS WebKit).
    const performance = this.ensurePerformance(score, 0, false, playbackSpeed);
    this.ensureMasterChain();
    this.ensureMasterReverb();
    try {
      await this.preloadSampleInstruments(score);
    } catch (err) {
      console.warn('Sample instrument preload failed:', err);
    }
    await this.primeDrumSamples(score, performance);
  }

  async play(
    score: Score,
    startMeasure: number = 0,
    metronomeEnabled: boolean = false,
    playbackSpeed: number = 100,
  ): Promise<number> {
    this.unlockAudioContextSync();
    this.lastStartMeasure = startMeasure;
    this.lastMetronomeEnabled = metronomeEnabled;
    this.lastPlaybackSpeed = playbackSpeed;
    const performance = this.ensurePerformance(
      score,
      startMeasure,
      metronomeEnabled,
      playbackSpeed,
    );

    await this.init();
    this.stop(false);

    try {
      await this.preloadSampleInstruments(score);
    } catch (err) {
      console.warn('Sample instrument preload failed:', err);
    }

    Tone.getTransport().stop();
    Tone.getTransport().cancel();

    this.isPlaying = true;

    await this.primeDrumSamples(score, performance);
    this.handedThroughSec = -Infinity;
    this.scheduleTransportEvents(score, startMeasure, metronomeEnabled, playbackSpeed);

    Tone.getTransport().start();
    Tone.getTransport().schedule(() => this.stop(true), this.totalDuration + 0.5);
    return this.totalDuration;
  }

  /**
   * Reschedules at a new speed while holding the current musical position. Notes already
   * sounding ring on to their end, so a tempo change mid-note doesn't cut the music, and notes
   * already handed to an instrument aren't played twice.
   */
  public retimePlayback(
    score: Score,
    playbackSpeed: number,
    metronomeEnabled: boolean | null = null,
  ): void {
    const wasPlaying = this.isPlaying;
    const currentTime = Tone.getTransport().seconds;
    const oldTimings = this.performance?.measureTimings ?? [];
    // Notes handed over just ahead of the playhead; anything further is left over from a seek.
    const handed = this.handedThroughSec;
    const handedAhead = handed >= currentTime && handed <= currentTime + 0.5;

    // No silence(): every note was given its own end when it started, so nothing hangs.
    Tone.getTransport().stop();
    Tone.getTransport().cancel();
    // The metronome's click synth is rebuilt with the schedule; let the old one finish first.
    const oldTemps = [...this.activeTempSynths];
    this.activeTempSynths.clear();
    setTimeout(() => oldTemps.forEach((t) => t.dispose()), 1000);

    const metro = metronomeEnabled ?? this.lastMetronomeEnabled;
    this.lastPlaybackSpeed = playbackSpeed;
    const timings = this.ensurePerformance(
      score,
      this.lastStartMeasure,
      metro,
      playbackSpeed,
    ).measureTimings;
    const skipThrough = handedAhead
      ? (mapAcrossTimings(oldTimings, timings, handed) ?? -Infinity)
      : -Infinity;
    this.handedThroughSec = skipThrough;
    this.scheduleTransportEvents(
      score,
      this.lastStartMeasure,
      metro,
      playbackSpeed,
      Tone.getTransport(),
      skipThrough,
    );
    Tone.getTransport().schedule(() => this.stop(true), this.totalDuration + 0.5);

    const newTime = mapAcrossTimings(oldTimings, timings, currentTime) ?? currentTime;
    Tone.getTransport().seconds = Math.max(0, Math.min(newTime, this.totalDuration));

    this.isPlaying = wasPlaying;
    if (wasPlaying) Tone.getTransport().start();
  }

  /**
   * Schedules the performance onto a transport.
   *
   * Also used by the offline MP3 renderer, which passes its own transport, so
   * every expressive nuance heard live is present in the exported file.
   */
  public scheduleTransportEvents(
    score: Score,
    startMeasure: number = 0,
    metronomeEnabled: boolean = false,
    playbackSpeed: number = 100,
    transport: typeof Tone.Transport = Tone.getTransport(),
    /** Notes and clicks starting at or before this were already handed over: leave them out. */
    skipThroughSec: number = -Infinity,
  ): void {
    const performance = this.ensurePerformance(
      score,
      startMeasure,
      metronomeEnabled,
      playbackSpeed,
    );
    this.totalDuration = performance.totalDurationSec;

    if (metronomeEnabled && performance.clicks.length > 0) {
      const click = new Tone.MembraneSynth({
        pitchDecay: 0.008,
        octaves: 2,
        envelope: { attack: 0.0006, decay: 0.2, sustain: 0 },
      });
      click.connect(this.ensureMasterChain());
      this.activeTempSynths.add(click);

      performance.clicks.forEach(({ timeSec, accent }) => {
        if (timeSec <= skipThroughSec) return;
        transport.schedule(
          (time: number) => click.triggerAttackRelease(accent ? 'C2' : 'G1', '32n', time),
          timeSec,
        );
      });
    }

    // Resolve each part's engine once rather than per note.
    this.stageScoreParts(score);
    const engines = new Map<
      number,
      {
        profile: InstrumentProfile;
        playable: PlayableInstrument | null;
        kit: DrumKit | null;
        percussionMap?: PercussionMapEntry[];
      }
    >();

    performance.parts.forEach(({ partIndex, instrument }) => {
      const profile = getInstrumentProfile(instrument);

      if (profile.excitation === Excitation.Percussive) {
        engines.set(partIndex, {
          profile,
          playable: null,
          kit: this.getDrumKit(partIndex, profile),
          percussionMap: score.parts[partIndex]?.percussionMap ?? percussionMapFor(instrument),
        });
        return;
      }

      const isSection = isOrchestralStringSection(
        instrument.sound,
        score.parts[partIndex]?.name,
        this.ensembleSpace,
      );
      const playable = this.resolvePartPlayable(partIndex, instrument, isSection);

      engines.set(partIndex, { profile, playable, kit: null });
    });

    // Batch notes whose earliest event falls in the same 10ms onset window into a
    // single transport callback so orchestral tutti chords dispatch atomically with
    // sample-accurate AudioContext offsets instead of firing 100+ separate JS callbacks.
    const batches = new Map<
      number,
      { base: number; items: Array<{ note: PerformanceNote; base: number }> }
    >();

    performance.notes.forEach((note) => {
      const engine = engines.get(note.partIndex);
      if (!engine || note.events.length === 0) return;

      const base = Math.min(...note.events.map((e) => e.startSec));
      if (base < -0.001 || base <= skipThroughSec) return;

      const clampedBase = Math.max(0, base);
      const bucketKey = Math.floor(clampedBase * 100);
      const existing = batches.get(bucketKey);

      if (existing) {
        existing.base = Math.min(existing.base, clampedBase);
        existing.items.push({ note, base });
      } else {
        batches.set(bucketKey, { base: clampedBase, items: [{ note, base }] });
      }
    });

    const live = transport === Tone.getTransport();

    batches.forEach((batch) => {
      transport.schedule((time: number) => {
        for (const { note, base } of batch.items) {
          const engine = engines.get(note.partIndex);
          if (!engine) continue;
          if (live) this.handedThroughSec = Math.max(this.handedThroughSec, base);

          note.events.forEach((event) => {
            const at = time + Math.max(0, event.startSec - batch.base);

            if (engine.kit) {
              engine.kit.play(
                resolveDrumVoice(note.note, engine.percussionMap),
                at,
                event.velocity,
                event.durationSec,
                !!event.choke,
              );
              return;
            }

            if (engine.playable) {
              try {
                // Infer multi-articulation sample hint from the note's written articulations.
                let articulation: SampleArticulation | undefined = event.articulation;

                if (!articulation) {
                  const arts = note.note.articulations ?? [];

                  if (
                    arts.includes(Articulation.Staccato) ||
                    arts.includes(Articulation.Staccatissimo) ||
                    arts.includes(Articulation.Spiccato)
                  ) {
                    articulation = 'staccato';
                  } else if (arts.includes(Articulation.SnapPizzicato)) {
                    articulation = 'pizzicato';
                  } else if (arts.includes(Articulation.Stopped)) {
                    articulation = 'muted';
                  } else if (
                    note.note.ornament &&
                    String(note.note.ornament).toLowerCase().includes('tremolo')
                  ) {
                    articulation = 'tremolo';
                  }
                }
                engine.playable.play(articulation ? { ...event, articulation } : event, at);
                return;
              } catch {
                // Ignore per-note sample playback error.
              }
            }
          });
        }
      }, batch.base);
    });

    // Optional chord symbol auto-voicing accompaniment track (played via SpessaSynth/FluidR3 piano).
    if (this.chordPlaybackEnabled) {
      const chordEvents = buildChordAccompanimentEvents(score, performance.measureTimings);

      if (chordEvents.length > 0) {
        const piano = PRESET_INSTRUMENTS['piano'];
        const chordInst =
          this.chordAccompanimentInstrument ?? this.resolvePartPlayable(0, piano, false) ?? null;

        if (!chordInst) {
          void this.ensureSpessaInstrument(14, piano, false).then((inst) => {
            if (inst) this.chordAccompanimentInstrument = inst;
          });
        }

        for (const ev of chordEvents) {
          if (ev.startSec <= skipThroughSec) continue;
          transport.schedule((time: number) => {
            const target = this.chordAccompanimentInstrument ?? chordInst;
            target?.play(ev, time);
          }, ev.startSec);
        }
      }
    }

    // Optional in-viewer A-B measure loop (with practice tempo ramp).
    if (live && this.loopRange) {
      const {
        startMeasure: loopA,
        endMeasure: loopB,
        rampStepPercent,
        maxSpeedPercent,
      } = this.loopRange;
      const startTiming = performance.measureTimings.find((t) => t.measureIndex === loopA);
      const endTiming = performance.measureTimings.find((t) => t.measureIndex === loopB);

      if (startTiming && endTiming) {
        const loopEndSec = endTiming.startTime + endTiming.duration;
        transport.schedule(
          () => {
            if (!this.isPlaying || !this.loopRange) return;
            if (rampStepPercent > 0 && this.lastPlaybackSpeed < maxSpeedPercent) {
              const nextSpeed = Math.min(maxSpeedPercent, this.lastPlaybackSpeed + rampStepPercent);
              this.retimePlayback(score, nextSpeed, metronomeEnabled);
              const updatedStart = this.performance?.measureTimings.find(
                (t) => t.measureIndex === loopA,
              );
              Tone.getTransport().seconds = updatedStart?.startTime ?? 0;
            } else {
              Tone.getTransport().seconds = startTiming.startTime;
            }
          },
          Math.max(0.05, loopEndSec - 0.01),
        );
      }
    }
  }

  // ------------------------------------------------------------------ control

  public stop(fullStop: boolean = true): void {
    this.isPlaying = false;
    Tone.getTransport().stop();
    Tone.getTransport().cancel();

    this.partChannels.forEach((channel) => {
      channel.volume.cancelScheduledValues(Tone.now());
      channel.volume.setValueAtTime(channel.volume.value, Tone.now());
    });

    this.silence();
    if (!fullStop) Tone.getTransport().pause();
  }

  /** Releases every sounding note. The panic button for stuck audio. */
  public silence(): void {
    const now = Tone.now();

    this.sampleInstruments.forEach((instrument) => {
      try {
        instrument.stopAll();
      } catch {
        // Ignore errors during stop.
      }
    });

    if (this.spessaHost) {
      try {
        this.spessaHost.stopAll();
      } catch {
        // Ignore errors during stop.
      }
    }

    if (this.chordAccompanimentInstrument) {
      try {
        this.chordAccompanimentInstrument.stop();
      } catch {
        // Ignore.
      }
    }

    this.activeTempSynths.forEach((s) => {
      try {
        const synth = s as unknown as { releaseAll?: (time: number) => void };
        synth.releaseAll?.(now);
        s.dispose?.();
      } catch {
        // Ignore.
      }
    });
    this.activeTempSynths.clear();
  }

  public pause(): void {
    this.isPlaying = false;
    Tone.getTransport().pause();
    this.silence();
  }

  resume(): void {
    this.unlockAudioContextSync();
    this.isPlaying = true;
    if (Tone.getContext().state !== 'running') {
      void Tone.start().catch(() => {});
    }
    Tone.getTransport().start();
  }

  getCurrentTime(): number {
    return Tone.getTransport().seconds;
  }

  /**
   * Seconds by which `getCurrentTime()` (`Tone.getTransport().seconds`) leads the sound
   * reaching the listener's ears: Tone's scheduling lookahead plus the Web Audio context's
   * base/output hardware latency and the initial acoustic attack ramp.
   */
  getVisualLatencyOffset(): number {
    try {
      const ctx = Tone.getContext();
      const lookAhead = typeof ctx.lookAhead === 'number' ? ctx.lookAhead : 0.1;
      const raw = ctx.rawContext as AudioContext & {
        baseLatency?: number;
        outputLatency?: number;
      };
      const baseLatency = typeof raw?.baseLatency === 'number' ? raw.baseLatency : 0.01;
      const outputLatency =
        typeof raw?.outputLatency === 'number' && raw.outputLatency > 0 ? raw.outputLatency : 0.035;
      const acousticAttackOffset = 0.015;
      return lookAhead + baseLatency + outputLatency + acousticAttackOffset;
    } catch {
      return 0.16;
    }
  }

  seek(seconds: number): void {
    const wasPlaying = this.isPlaying;
    if (wasPlaying) Tone.getTransport().pause();
    this.silence();
    const clamped = Math.max(0, Math.min(seconds, this.totalDuration));
    this.handedThroughSec = clamped;
    Tone.getTransport().seconds = clamped;
    if (wasPlaying) Tone.getTransport().start();
  }

  // --------------------------------------------------------------- inspection

  getNoteStartTimes(): Map<NoteSet, number> {
    const map = new Map<NoteSet, number>();
    this.performance?.notes.forEach((n) => {
      if (!map.has(n.noteSet)) map.set(n.noteSet, n.startSec);
    });
    return map;
  }

  /**
   * Derived from the built performance, and cached against it. A large score has tens of
   * thousands of notes, and this is read straight into a React prop — rebuilding the list
   * on every render allocated the whole thing again for a value that had not changed. The
   * performance is only ever replaced wholesale, never mutated, so its identity is a sound
   * cache key.
   */
  getTrackedNotes(): TrackedNote[] {
    const source = this.performance;

    if (this.trackedNotesCache && this.trackedNotesCache.source === source) {
      return this.trackedNotesCache.notes;
    }

    const notes = (source?.notes ?? []).map((n) => ({
      noteSet: n.noteSet,
      note: n.note,
      startTimeSec: n.startSec,
      durationMs: n.durationSec * 1000,
      partIndex: n.partIndex,
      staffIndex: n.staffIndex,
      measureIndex: n.measureIndex,
      noteIndex: n.noteIndex,
      velocity: n.velocity,
      soundingMidiNumber: n.soundingMidi,
    }));

    this.trackedNotesCache = { source, notes };
    return notes;
  }

  getMeasureTimings() {
    return this.performance?.measureTimings ?? [];
  }

  /** Transport seconds where the current playback's count-in ends and the music starts. */
  getCountInSeconds(): number {
    return this.performance?.countInSec ?? 0;
  }

  /** Transport seconds where the last measure of the current playback ends. */
  getMusicEndSeconds(): number {
    const timings = this.performance?.measureTimings ?? [];
    const last = timings[timings.length - 1];
    return last ? last.startTime + last.duration : this.totalDuration;
  }

  /**
   * Calls `callback` with the audio-clock time at which transport position
   * `transportSeconds` sounds. Fires slightly ahead (Tone's look-ahead); the
   * event is cleared by `stop()`.
   */
  atTransportTime(transportSeconds: number, callback: (audioTime: number) => void): void {
    Tone.getTransport().schedule((time: number) => callback(time), transportSeconds);
  }

  /**
   * The `performance.now()` time at which audio-clock time `audioTime` reaches
   * the speakers — the clock MIDI events are stamped with. Uses the context's
   * output timestamp, which accounts for output latency, when the browser
   * provides one.
   */
  audioTimeToPerformanceMs(audioTime: number): number {
    const context = Tone.getContext().rawContext as unknown as AudioContext;
    const stamp =
      typeof context.getOutputTimestamp === 'function' ? context.getOutputTimestamp() : undefined;

    if (stamp?.contextTime !== undefined && stamp.performanceTime && stamp.performanceTime > 0) {
      return stamp.performanceTime + (audioTime - stamp.contextTime) * 1000;
    }

    const latency = context.outputLatency || context.baseLatency || 0;
    return performance.now() + (audioTime - context.currentTime + latency) * 1000;
  }

  getTotalDuration(): number {
    return this.totalDuration;
  }

  getPlaybackSkipSec(): number {
    return this.performance?.skipSec ?? 0;
  }

  /** The performance plan, for tests and tooling. */
  getPerformance(): Performance | null {
    return this.performance;
  }

  // ------------------------------------------------------------------ preview

  /**
   * Plays one drum, by its General MIDI percussion number, for drum entry. A drum typed on a
   * kit names itself, so there is no line or head to read it back from.
   */
  public async playDrum(unpitched: number, durationMs: number = 400): Promise<void> {
    try {
      this.unlockAudioContextSync();
      if (Tone.getContext().state !== 'running') await this.init();
      const kit = this.getDrumKit(
        -1,
        getInstrumentProfile(PRESET_INSTRUMENTS[InstrumentPreset.Drums]),
      );
      const voice = GM_PERCUSSION[unpitched] ?? DrumVoice.Snare;
      kit.play(voice, Tone.now(), 0.85, Math.min(Math.max(10, durationMs), 5000) / 1000);
    } catch (e) {
      console.warn('Drum preview failed', e);
    }
  }

  /**
   * Plays a single pitch, for note entry and instrument preview.
   */
  public async playPitch(
    pitch: Pitch,
    durationMs: number = 400,
    instrument?: Instrument,
  ): Promise<void> {
    try {
      this.unlockAudioContextSync();
      if (Tone.getContext().state !== 'running') await this.init();
      this.ensureMasterReverb();

      const safeDurationMs = Math.min(Math.max(10, durationMs), 5000);
      const inst = instrument || PRESET_INSTRUMENTS['piano'];
      const profile = getInstrumentProfile(inst);
      const soundingMidi = pitch.midiNumber + (inst.transposition || 0);

      if (profile.excitation === Excitation.Percussive) {
        const kit = this.getDrumKit(-1, profile);
        kit.play(resolveDrumVoice({ pitch } as never), Tone.now(), 0.85, safeDurationMs / 1000);
        return;
      }

      const ac = Tone.getContext().rawContext as unknown as AudioContext;
      const previewEvent = {
        midi: soundingMidi,
        startSec: 0,
        durationSec: safeDurationMs / 1000,
        velocity: 0.8,
      };

      const spessa = await this.ensureSpessaInstrument(-1, inst);

      if (spessa) {
        spessa.play(previewEvent, ac.currentTime);
        return;
      }

      const sampler = await this.ensureSampleInstrument(-1, inst);
      sampler.play(previewEvent, ac.currentTime);
    } catch {
      // Audio preview failures are never worth interrupting note entry for.
    }
  }

  // ---------------------------------------------------------------- recording

  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];

  public startRecordingAudio(): void {
    const rawCtx = Tone.getContext().rawContext as unknown as AudioContext;
    const mediaDest = rawCtx.createMediaStreamDestination();
    Tone.getDestination().connect(mediaDest);
    this.recordedChunks = [];
    this.mediaRecorder = new MediaRecorder(mediaDest.stream);
    this.mediaRecorder.ondataavailable = (e: BlobEvent) => {
      if (e.data && e.data.size > 0) this.recordedChunks.push(e.data);
    };
    this.mediaRecorder.start(100);
  }

  public async stopRecordingAudio(): Promise<string> {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
      await new Promise((r) => setTimeout(r, 600));
    }

    const blob = new Blob(this.recordedChunks, { type: 'audio/webm' });
    const reader = new FileReader();
    return new Promise((resolve) => {
      reader.onloadend = () => {
        resolve(((reader.result as string) || '').split(',')[1] || '');
      };
      reader.readAsDataURL(blob);
    });
  }
}
