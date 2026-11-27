import { DrumVoice } from './drumVoices';

/** One recorded hit. */
interface SampleLayer {
  file: string;
  /** Lowest velocity this layer covers, 0-1. Absent means it covers everything. */
  minVelocity?: number;
}

/**
 * What a kit directory advertises.
 *
 * Several files under one voice at the same velocity are alternates, played in
 * rotation — the round robin that stops a repeated hit sounding photocopied.
 */
export type DrumKitManifest = Partial<Record<DrumVoice, SampleLayer[]>>;

/**
 * A bank of recorded drum hits, fetched per drum rather than all at once.
 *
 * Synthesis distinguishes the instruments; only recordings really sound like
 * them. Nothing ships with the app, so this is empty until a kit is pointed at,
 * and every voice it cannot supply falls back to the synthesised one — which
 * means a partial kit, just a good kick and snare, is a perfectly valid thing to
 * install.
 *
 * A full kit is a few hundred files, and a given chart usually touches five or
 * six drums, so only the voices actually needed are ever downloaded.
 */
export class DrumSampleBank {
  private buffers: Map<string, AudioBuffer> = new Map();
  private layers: DrumKitManifest = {};
  private rotation: Map<DrumVoice, number> = new Map();
  private inFlight: Map<DrumVoice, Promise<void>> = new Map();
  private failed: Set<string> = new Set();

  private constructor(
    private readonly baseUrl: string,
    private readonly ctx: AudioContext,
  ) {}

  /**
   * Reads a kit's manifest. No audio is fetched here.
   *
   * Resolves to null rather than throwing when there is no kit at that address:
   * a missing kit is a configuration choice, not an error, and playback has to
   * carry on regardless.
   */
  static async load(baseUrl: string, ctx: AudioContext): Promise<DrumSampleBank | null> {
    const bank = new DrumSampleBank(baseUrl.replace(/\/$/, ''), ctx);

    try {
      const res = await fetch(`${bank.baseUrl}/manifest.json`, { cache: 'force-cache' });
      if (!res.ok) return null;
      bank.layers = (await res.json()) as DrumKitManifest;
    } catch {
      return null;
    }

    return Object.keys(bank.layers).length > 0 ? bank : null;
  }

  private async decode(file: string): Promise<void> {
    if (this.buffers.has(file) || this.failed.has(file)) return;

    try {
      const res = await fetch(`${this.baseUrl}/${file}`, { cache: 'force-cache' });
      if (!res.ok) throw new Error(String(res.status));
      this.buffers.set(file, await this.ctx.decodeAudioData(await res.arrayBuffer()));
    } catch {
      // One missing hit falls back to synthesis; it must not fail the whole kit.
      this.failed.add(file);
    }
  }

  /** Fetches every layer of one drum, at most once. */
  private ensureVoice(voice: DrumVoice): Promise<void> {
    const existing = this.inFlight.get(voice);
    if (existing) return existing;

    const files = (this.layers[voice] ?? []).map((l) => l.file);
    const work = Promise.all(files.map((f) => this.decode(f))).then(() => undefined);
    this.inFlight.set(voice, work);
    return work;
  }

  /**
   * Downloads the drums a piece actually uses, before it starts.
   *
   * Without this the first hit on each drum would fall back to the synthesised
   * voice while its sample was still in flight — audible, and worse on the
   * downbeat than anywhere else.
   */
  async prime(voices: Iterable<DrumVoice>): Promise<void> {
    const wanted = Array.from(new Set(voices)).filter((v) => this.layers[v]);
    await Promise.all(wanted.map((v) => this.ensureVoice(v)));
  }

  /**
   * The recording to use for this hit, or null if the kit cannot supply it yet.
   *
   * Picks the loudest layer the velocity reaches — so a hard hit gets the hard
   * recording, not the soft one turned up — then rotates through that layer's
   * alternates. A miss starts the download in the background and lets the
   * synthesised voice cover this hit.
   */
  get(voice: DrumVoice, velocity: number): AudioBuffer | null {
    const layers = this.layers[voice];
    if (!layers || layers.length === 0) return null;

    let best: SampleLayer[] = [];
    let bestFloor = -1;

    for (const layer of layers) {
      const floor = layer.minVelocity ?? 0;
      if (floor > velocity + 1e-6) continue;
      if (floor > bestFloor) {
        bestFloor = floor;
        best = [layer];
      } else if (floor === bestFloor) {
        best.push(layer);
      }
    }
    if (best.length === 0) best = [layers[0]];

    const index = (this.rotation.get(voice) ?? 0) % best.length;
    const buffer = this.buffers.get(best[index].file);

    if (!buffer) {
      void this.ensureVoice(voice);
      return null;
    }

    this.rotation.set(voice, index + 1);
    return buffer;
  }

  /** Whether the kit's manifest claims this drum at all. */
  declares(voice: DrumVoice): boolean {
    return !!this.layers[voice]?.length;
  }
}
