import { ReverbLevel } from './ReverbLevel.js';

/**
 * Selectable playback sound engine / sample library per instrument channel.
 *
 * - `'spessasynth'`: Default off-main-thread `AudioWorklet` SoundFont 2/3 synthesizer
 *   (`SpessaSynth`, Apache 2.0) backed by `MuseScore_General.sf3` (MIT).
 * - `'fluid-r3'`: Classic General MIDI single-velocity SoundFont MP3s (lightweight fallback).
 */
export type SoundBankId = 'spessasynth' | 'fluid-r3';

export const SOUND_BANK_IDS: readonly SoundBankId[] = ['spessasynth', 'fluid-r3'] as const;

export const DEFAULT_SOUND_BANK: SoundBankId = 'spessasynth';

/**
 * One instrument's channel strip.
 *
 * Everything here is a mix decision rather than a notation one: it changes how the score
 * sounds, never what is on the page. Hiding a part is a *view* concern and lives in
 * `ScoreView`; silencing one lives here, so a part can be visible but silent and vice
 * versa — which is exactly what someone practising along to a backing part wants.
 */
export interface MixerChannel {
  /** Fader, as a percentage of the instrument's natural level. 100 is unity, 200 is +6 dB. */
  volume: number;
  /** Stereo placement: -100 hard left, 0 centre, 100 hard right. */
  pan: number;
  /** Silenced. Soloing works by muting everything else, so this is the whole truth. */
  muted: boolean;
  /** How much of this channel is sent to the score's reverb, 0-100. */
  reverb: number;
  /** Optional per-instrument sound source override (defaults to `'fluid-r3'`). */
  soundBank?: SoundBankId;
}

/** The master strip: what the whole mix passes through on its way out. */
export interface MixerMaster {
  /** Output fader, same scale as a channel's. */
  volume: number;
  /**
   * The room every channel's reverb send lands in. A character, not an amount — how much
   * each instrument sends is that channel's own `reverb`.
   */
  reverb: ReverbLevel;
}

/**
 * The `mixer` block of a score file.
 *
 * Channels are keyed by part id, not index, for the same reason `ScoreView` holds part
 * ids: reordering the score or deleting a part must not hand one instrument another's
 * fader. Only channels the user has actually touched are stored — an untouched part
 * simply has no entry and reads back as `DEFAULT_MIXER_CHANNEL`.
 */
export interface MixerJSON {
  master?: MixerMaster;
  channels: Record<string, MixerChannel>;
}

export const DEFAULT_MIXER_CHANNEL: MixerChannel = {
  volume: 100,
  pan: 0,
  muted: false,
  reverb: 25,
};

export const DEFAULT_MIXER_MASTER: MixerMaster = {
  volume: 100,
  reverb: ReverbLevel.Medium,
};

export const EMPTY_MIXER: MixerJSON = { channels: {} };

/** Faders run to +6 dB; past that the summed mix clips before anything sounds louder. */
export const MIXER_VOLUME_MAX = 200;

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** This part's strip, with every unset field filled in from the defaults. */
export function mixerChannel(mixer: MixerJSON | undefined, partId: string): MixerChannel {
  return { ...DEFAULT_MIXER_CHANNEL, ...(mixer?.channels?.[partId] ?? {}) };
}

export function mixerMaster(mixer: MixerJSON | undefined): MixerMaster {
  return { ...DEFAULT_MIXER_MASTER, ...(mixer?.master ?? {}) };
}

function isSoundBankId(value: unknown): value is SoundBankId {
  return typeof value === 'string' && (SOUND_BANK_IDS as readonly string[]).includes(value);
}

function isDefaultChannel(channel: MixerChannel): boolean {
  return (
    channel.volume === DEFAULT_MIXER_CHANNEL.volume &&
    channel.pan === DEFAULT_MIXER_CHANNEL.pan &&
    channel.muted === DEFAULT_MIXER_CHANNEL.muted &&
    channel.reverb === DEFAULT_MIXER_CHANNEL.reverb &&
    (!channel.soundBank || channel.soundBank === DEFAULT_SOUND_BANK)
  );
}

function isDefaultMaster(master: MixerMaster): boolean {
  return (
    master.volume === DEFAULT_MIXER_MASTER.volume && master.reverb === DEFAULT_MIXER_MASTER.reverb
  );
}

/** True when nothing has been touched, so the score can be written without a mixer block. */
export function isDefaultMixer(mixer: MixerJSON | undefined): boolean {
  if (!mixer) return true;
  if (mixer.master && !isDefaultMaster(mixerMaster(mixer))) return false;
  return Object.values(mixer.channels ?? {}).every(isDefaultChannel);
}

/**
 * A copy of `mixer` with one channel changed.
 *
 * A strip that ends up back at its defaults is dropped rather than stored, so undoing a
 * mix by hand leaves the file exactly as it was before anyone opened the mixer.
 */
export function withMixerChannel(
  mixer: MixerJSON | undefined,
  partId: string,
  patch: Partial<MixerChannel>,
): MixerJSON {
  const base = mixer ?? EMPTY_MIXER;
  const next: MixerChannel = { ...mixerChannel(base, partId), ...patch };

  if (next.soundBank === DEFAULT_SOUND_BANK) {
    delete next.soundBank;
  }

  const channels = { ...base.channels };

  if (isDefaultChannel(next)) delete channels[partId];
  else channels[partId] = next;

  return { ...base, channels };
}

export function withMixerMaster(
  mixer: MixerJSON | undefined,
  patch: Partial<MixerMaster>,
): MixerJSON {
  const base = mixer ?? EMPTY_MIXER;
  const next = { ...mixerMaster(base), ...patch };
  const { master: _dropped, ...rest } = base;

  return isDefaultMaster(next) ? { ...rest, channels: base.channels } : { ...base, master: next };
}

/**
 * Whether this part is the only one currently heard — which is what "soloed" means here.
 *
 * Solo is an action rather than a stored flag: it mutes everything else. The state of the
 * button is therefore read back off the mutes rather than remembered separately, so
 * muting the last other part by hand correctly lights up this part's Solo button.
 */
export function isSoloed(mixer: MixerJSON | undefined, partId: string, partIds: string[]): boolean {
  if (partIds.length < 2 || !partIds.includes(partId)) return false;
  return partIds.every((id) => (id === partId) === !mixerChannel(mixer, id).muted);
}

/**
 * Solo this part: mute every other one, and make sure this one is heard.
 *
 * Clicking solo on the part that is already alone lifts it instead and brings the whole
 * score back — otherwise the only way out would be to unmute each part by hand.
 */
export function withSoloedChannel(
  mixer: MixerJSON | undefined,
  partId: string,
  partIds: string[],
): MixerJSON {
  const lift = isSoloed(mixer, partId, partIds);

  return partIds.reduce(
    (acc, id) => withMixerChannel(acc, id, { muted: lift ? false : id !== partId }),
    mixer ?? EMPTY_MIXER,
  );
}

/**
 * Repair stored mixer JSON.
 *
 * Score files are hand-editable and can come from an older version, so out-of-range
 * faders are clamped and channels naming a part that no longer exists are dropped —
 * otherwise a stale entry would silently silence a newly added part that happened to be
 * given a recycled id.
 */
export function sanitizeMixer(raw: unknown, knownPartIds: string[]): MixerJSON {
  if (!raw || typeof raw !== 'object') return { channels: {} };

  const source = raw as { master?: unknown; channels?: unknown };
  const known = new Set(knownPartIds);
  const channels: Record<string, MixerChannel> = {};

  if (source.channels && typeof source.channels === 'object') {
    for (const [partId, value] of Object.entries(source.channels as Record<string, unknown>)) {
      if (!known.has(partId) || !value || typeof value !== 'object') continue;
      const c = value as Record<string, unknown>;

      const soundBank =
        isSoundBankId(c.soundBank) && c.soundBank !== DEFAULT_SOUND_BANK ? c.soundBank : undefined;

      channels[partId] = {
        volume: clamp(c.volume as number, 0, MIXER_VOLUME_MAX, DEFAULT_MIXER_CHANNEL.volume),
        pan: clamp(c.pan as number, -100, 100, DEFAULT_MIXER_CHANNEL.pan),
        muted: c.muted === true,
        reverb: clamp(c.reverb as number, 0, 100, DEFAULT_MIXER_CHANNEL.reverb),
        ...(soundBank ? { soundBank } : {}),
      };
    }
  }

  const out: MixerJSON = { channels };
  const master = source.master as Record<string, unknown> | undefined;

  if (master && typeof master === 'object') {
    const reverb = master.reverb as ReverbLevel;
    out.master = {
      volume: clamp(master.volume as number, 0, MIXER_VOLUME_MAX, DEFAULT_MIXER_MASTER.volume),
      reverb: Object.values(ReverbLevel).includes(reverb) ? reverb : DEFAULT_MIXER_MASTER.reverb,
    };
  }

  return out;
}
