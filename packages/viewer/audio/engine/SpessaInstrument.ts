import type { WorkletSynthesizer } from 'spessasynth_lib';

import { InstrumentPreset } from '../../models/Instrument';
import { PerformanceEvent } from '../performance/types';

export type SampleArticulation = 'sustain' | 'staccato' | 'pizzicato' | 'tremolo' | 'muted';

export interface PlayableInstrument {
  play(event: PerformanceEvent, when: number): void;
  stop(): void;
}

/** Standard General MIDI Program numbers (0-127) for ScoreLabs presets. */
const PRESET_TO_GM_PROGRAM: Record<string, number> = {
  [InstrumentPreset.Piano]: 0,
  [InstrumentPreset.Harpsichord]: 6,
  [InstrumentPreset.ElectricPiano]: 4,
  [InstrumentPreset.Organ]: 19,
  [InstrumentPreset.Celesta]: 8,
  [InstrumentPreset.Violin]: 40,
  [InstrumentPreset.Viola]: 41,
  [InstrumentPreset.Cello]: 42,
  [InstrumentPreset.DoubleBass]: 43,
  [InstrumentPreset.Harp]: 46,
  [InstrumentPreset.Ukulele]: 24,
  [InstrumentPreset.Mandolin]: 25,
  [InstrumentPreset.Banjo]: 105,
  [InstrumentPreset.Flute]: 73,
  [InstrumentPreset.Piccolo]: 72,
  [InstrumentPreset.Recorder]: 74,
  [InstrumentPreset.Oboe]: 68,
  [InstrumentPreset.Clarinet]: 71,
  [InstrumentPreset.BassClarinet]: 71,
  [InstrumentPreset.Bassoon]: 70,
  [InstrumentPreset.AltoSax]: 65,
  [InstrumentPreset.TenorSax]: 66,
  [InstrumentPreset.BaritoneSax]: 67,
  [InstrumentPreset.Trumpet]: 56,
  [InstrumentPreset.FrenchHorn]: 60,
  [InstrumentPreset.Trombone]: 57,
  [InstrumentPreset.Tuba]: 58,
  [InstrumentPreset.Guitar]: 24,
  [InstrumentPreset.ElectricGuitar]: 27,
  [InstrumentPreset.Bass]: 32,
  [InstrumentPreset.Timpani]: 47,
  [InstrumentPreset.Xylophone]: 13,
  [InstrumentPreset.Marimba]: 12,
  [InstrumentPreset.Vibraphone]: 11,
  [InstrumentPreset.Glockenspiel]: 9,
  [InstrumentPreset.Accordion]: 21,
  [InstrumentPreset.Harmonica]: 22,
  [InstrumentPreset.SynthLead]: 80,
  [InstrumentPreset.SynthPad]: 88,
  [InstrumentPreset.Soprano]: 52,
  [InstrumentPreset.MezzoSoprano]: 52,
  [InstrumentPreset.Alto]: 52,
  [InstrumentPreset.Tenor]: 52,
  [InstrumentPreset.BaritoneVoice]: 52,
  [InstrumentPreset.BassVoice]: 52,
  [InstrumentPreset.Voice]: 52,
};

const BOWED_STRINGS = new Set<string>([
  InstrumentPreset.Violin,
  InstrumentPreset.Viola,
  InstrumentPreset.Cello,
  InstrumentPreset.DoubleBass,
]);

export function gmProgramForSound(sound?: string, isSection = false): number {
  if (isSection && (sound === 'violin' || sound === 'viola' || sound === 'cello')) {
    return 48; // String Ensemble 1
  }

  if (sound && sound in PRESET_TO_GM_PROGRAM) {
    return PRESET_TO_GM_PROGRAM[sound];
  }

  return 0;
}

/**
 * Resolves an articulation-specific GM program override when available
 * (e.g. Pizzicato Strings = 45, Tremolo Strings = 44, Muted Trumpet = 59).
 */
export function articulationProgramOverride(
  sound: string | undefined,
  baseProgram: number,
  articulation?: SampleArticulation,
): number {
  if (!articulation || !sound) return baseProgram;

  if (BOWED_STRINGS.has(sound)) {
    if (articulation === 'pizzicato') return 45; // Pizzicato Strings
    if (articulation === 'tremolo') return 44; // Tremolo Strings
  }

  if (sound === InstrumentPreset.Trumpet && articulation === 'muted') {
    return 59; // Muted Trumpet
  }

  return baseProgram;
}

/**
 * Converts a pitch offset in cents into a 14-bit MIDI pitch-wheel value (0..16383, center 8192),
 * assuming the standard GM ±2 semitone (±200 cents) bend sensitivity.
 */
export function centsToPitchWheel(cents: number): number {
  const clamped = Math.max(-200, Math.min(200, cents));

  return Math.max(0, Math.min(16383, Math.round(8192 + (clamped / 200) * 8191)));
}

const SF3_IDB_NAME = 'scorelabs-soundfonts';
const SF3_IDB_STORE = 'banks';

function openSf3Db(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SF3_IDB_NAME, 1);

      req.onupgradeneeded = () => {
        const db = req.result;

        if (!db.objectStoreNames.contains(SF3_IDB_STORE)) {
          db.createObjectStore(SF3_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readCachedSf3(key: string): Promise<ArrayBuffer | null> {
  const db = await openSf3Db();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SF3_IDB_STORE, 'readonly');
      const req = tx.objectStore(SF3_IDB_STORE).get(key);

      req.onsuccess = () => {
        const val = req.result;

        resolve(val instanceof ArrayBuffer && val.byteLength > 0 ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeCachedSf3(key: string, data: ArrayBuffer): Promise<void> {
  const db = await openSf3Db();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SF3_IDB_STORE, 'readwrite');
      tx.objectStore(SF3_IDB_STORE).put(data, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function fetchSf3WithCache(sf3Url: string): Promise<ArrayBuffer> {
  const cached = await readCachedSf3(sf3Url);
  if (cached) return cached;

  const res = await fetch(sf3Url, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`Failed to fetch SF3: ${res.status}`);
  const buf = await res.arrayBuffer();
  // Persist asynchronously so playback starts immediately.
  void writeCachedSf3(sf3Url, buf.slice(0));

  return buf;
}

export interface SpessaChannelMix {
  volumePercent: number;
  pan: number;
  reverb: number;
  muted: boolean;
  reverbRoomScale?: number;
}

type SpessaCc = Parameters<WorkletSynthesizer['controllerChange']>[1];

/**
 * Shared singleton host for `WorkletSynthesizer` (`spessasynth_lib`, Apache 2.0)
 * per AudioContext, loading `/samples/sf3/MuseScore_General.sf3` (MIT) with
 * IndexedDB caching and full MIDI expressivity (CC1, CC7, CC10, CC11, CC91, pitchWheel).
 */
export class SpessaSynthHost {
  private static hosts = new WeakMap<AudioContext, Promise<SpessaSynthHost | null>>();

  private readonly pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly channelPrograms = new Map<number, number>();

  private constructor(
    private readonly ctx: AudioContext,
    private readonly synth: WorkletSynthesizer,
  ) {}

  static async getOrCreate(
    ctx: AudioContext,
    connectOutput: (node: AudioNode) => void,
    workletUrl = '/worklets/spessasynth_processor.min.js',
    sf3Url = '/samples/sf3/MuseScore_General.sf3',
  ): Promise<SpessaSynthHost | null> {
    if (typeof ctx.audioWorklet?.addModule !== 'function') {
      return null;
    }

    const existing = SpessaSynthHost.hosts.get(ctx);
    if (existing) return existing;

    const initPromise = (async (): Promise<SpessaSynthHost | null> => {
      try {
        await ctx.audioWorklet.addModule(workletUrl);
        const { WorkletSynthesizer: WS } = await import('spessasynth_lib');
        const synth = new WS(ctx);
        const outputGain = ctx.createGain();
        synth.connect(outputGain);
        connectOutput(outputGain);

        const buf = await fetchSf3WithCache(sf3Url);
        await synth.soundBankManager.addSoundBank(buf, 'musescore-general');
        await synth.isReady;

        return new SpessaSynthHost(ctx, synth);
      } catch (err) {
        console.warn('SpessaSynth initialization failed, falling back:', err);
        SpessaSynthHost.hosts.delete(ctx);

        return null;
      }
    })();

    SpessaSynthHost.hosts.set(ctx, initPromise);

    return initPromise;
  }

  /** Map a ScoreLabs part index to a melodic MIDI channel (0-8, 10-15). */
  channelForPart(partIndex: number): number {
    const slot = Math.abs(partIndex) % 15;

    return slot >= 9 ? slot + 1 : slot;
  }

  private setChannelProgramIfChanged(channel: number, program: number): void {
    if (this.channelPrograms.get(channel) === program) return;
    this.channelPrograms.set(channel, program);
    this.synth.programChange(channel, program);
  }

  configureChannel(channel: number, program: number, opts: SpessaChannelMix): void {
    this.setChannelProgramIfChanged(channel, program);

    const volCc = opts.muted
      ? 0
      : Math.max(0, Math.min(127, Math.round((opts.volumePercent / 120) * 100)));
    const panCc = Math.max(0, Math.min(127, Math.round(((opts.pan + 100) / 200) * 127)));
    const roomScale = opts.reverbRoomScale ?? 0.85;
    const revCc = opts.muted
      ? 0
      : Math.max(0, Math.min(127, Math.round((opts.reverb / 100) * 100 * roomScale)));

    this.synth.controllerChange(channel, 7 as SpessaCc, volCc);
    this.synth.controllerChange(channel, 10 as SpessaCc, panCc);
    this.synth.controllerChange(channel, 91 as SpessaCc, revCc);
  }

  private scheduleAt(delayMs: number, fn: () => void): void {
    if (delayMs <= 4) {
      fn();

      return;
    }

    const timer = setTimeout(() => {
      this.pendingTimers.delete(timer);
      fn();
    }, delayMs);
    this.pendingTimers.add(timer);
  }

  scheduleNote(channel: number, program: number, event: PerformanceEvent, when: number): void {
    const now = this.ctx.currentTime;
    const delayMs = Math.max(0, (when - now) * 1000);
    const endSec = Math.max(
      event.durationSec,
      event.ringUntilSec != null ? event.ringUntilSec - event.startSec : 0,
    );
    const durationMs = Math.max(25, endSec * 1000);

    // Split sounding pitch into integer MIDI + fractional microtonal cents.
    const midi = Math.max(0, Math.min(127, Math.round(event.midi)));
    const microCents = (event.midi - midi) * 100;
    const velocity = Math.max(1, Math.min(127, Math.round(event.velocity * 105)));

    const fireOn = () => {
      this.setChannelProgramIfChanged(channel, program);

      // Reset expression & apply initial pitch bend (microtones / bend start).
      const initialCents = microCents + (event.pitchCurve?.[0]?.cents ?? 0);

      if (Math.abs(initialCents) > 0.5) {
        this.synth.pitchWheel(channel, centsToPitchWheel(initialCents));
      } else {
        this.synth.pitchWheel(channel, 8192);
      }
      this.synth.controllerChange(channel, 11 as SpessaCc, 127);

      // Engage gentle vibrato (CC1 Mod Wheel) if the performance asks for it.
      if (event.vibrato && event.vibrato.depthCents > 0) {
        const modVal = Math.max(10, Math.min(90, Math.round(event.vibrato.depthCents * 1.4)));
        const onsetMs = Math.max(0, event.vibrato.onsetSec * 1000);
        this.scheduleAt(onsetMs, () => {
          this.synth.controllerChange(channel, 1 as SpessaCc, modVal);
        });
      }

      // Schedule continuous mid-note hairpins / swells via CC11 Expression.
      if (event.gainCurve && event.gainCurve.length > 0) {
        for (const pt of event.gainCurve) {
          if (pt.offsetSec <= 0 || pt.offsetSec >= endSec) continue;
          const exprVal = Math.max(20, Math.min(127, Math.round(pt.gain * 110)));
          this.scheduleAt(pt.offsetSec * 1000, () => {
            this.synth.controllerChange(channel, 11 as SpessaCc, exprVal);
          });
        }
      }

      // Schedule continuous pitch curves (bends, glissandi) via pitchWheel.
      if (event.pitchCurve && event.pitchCurve.length > 1) {
        for (let i = 1; i < event.pitchCurve.length; i++) {
          const pt = event.pitchCurve[i];
          if (pt.offsetSec <= 0 || pt.offsetSec >= endSec) continue;
          const wheel = centsToPitchWheel(microCents + pt.cents);
          this.scheduleAt(pt.offsetSec * 1000, () => {
            this.synth.pitchWheel(channel, wheel);
          });
        }
      }

      this.synth.noteOn(channel, midi, velocity);

      this.scheduleAt(durationMs, () => {
        this.synth.noteOff(channel, midi);
        if (event.vibrato && event.vibrato.depthCents > 0) {
          this.synth.controllerChange(channel, 1 as SpessaCc, 0);
        }
      });
    };

    this.scheduleAt(delayMs, fireOn);
  }

  stopChannel(channel: number): void {
    this.synth.controllerChange(channel, 123 as SpessaCc, 0);
    this.synth.controllerChange(channel, 1 as SpessaCc, 0);
    this.synth.pitchWheel(channel, 8192);
  }

  stopAll(): void {
    this.pendingTimers.forEach((t) => clearTimeout(t));
    this.pendingTimers.clear();
    this.synth.stopAll();
  }
}

/** Per-part adapter implementing `PlayableInstrument` on top of the shared `SpessaSynthHost`. */
export class SpessaInstrument implements PlayableInstrument {
  private readonly channel: number;

  constructor(
    private readonly host: SpessaSynthHost,
    partIndex: number,
    private readonly sound: string | undefined,
    private readonly baseProgram: number,
    mix: SpessaChannelMix,
  ) {
    this.channel = host.channelForPart(partIndex);
    this.updateMix(mix);
  }

  updateMix(mix: SpessaChannelMix): void {
    this.host.configureChannel(this.channel, this.baseProgram, mix);
  }

  play(event: PerformanceEvent, when: number): void {
    const program = articulationProgramOverride(this.sound, this.baseProgram, event.articulation);
    this.host.scheduleNote(this.channel, program, event, when);
  }

  stop(): void {
    this.host.stopChannel(this.channel);
  }
}
