import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DrumSampleBank } from './DrumSampleBank';
import { DrumVoice } from './drumVoices';

const MANIFEST = {
  [DrumVoice.Snare]: [
    { file: 'snare-soft-a.ogg' },
    { file: 'snare-soft-b.ogg' },
    { file: 'snare-mid.ogg', minVelocity: 0.34 },
    { file: 'snare-hard.ogg', minVelocity: 0.67 },
  ],
  [DrumVoice.Kick]: [{ file: 'kick.ogg' }],
};

/** Every decoded buffer is tagged with its file, so tests can say which one played. */
const bufferFor = (file: string) => ({ __file: file }) as unknown as AudioBuffer;

let fetched: string[] = [];

const makeCtx = () =>
  ({
    decodeAudioData: vi.fn(async (data: ArrayBuffer) =>
      bufferFor((data as never as { f: string }).f),
    ),
  }) as unknown as AudioContext;

beforeEach(() => {
  fetched = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      fetched.push(url);
      if (url.endsWith('manifest.json')) {
        return { ok: true, json: async () => MANIFEST } as unknown as Response;
      }

      const file = url.split('/').pop()!;
      return {
        ok: true,
        arrayBuffer: async () => ({ f: file }) as unknown as ArrayBuffer,
      } as unknown as Response;
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

const load = () => DrumSampleBank.load('https://kit.example/drums', makeCtx());

describe('DrumSampleBank - loading', () => {
  // A full kit is a few hundred files and a chart touches five or six drums, so
  // loading must not pull the whole thing down to play a backbeat.
  it('reads only the manifest up front', async () => {
    const bank = await load();

    expect(bank).not.toBeNull();
    expect(fetched).toEqual(['https://kit.example/drums/manifest.json']);
  });

  it('downloads only the drums it is asked to prime', async () => {
    const bank = await load();
    await bank!.prime([DrumVoice.Kick]);

    expect(fetched.filter((u) => u.includes('kick'))).toHaveLength(1);
    expect(fetched.filter((u) => u.includes('snare'))).toHaveLength(0);
  });

  it('fetches each drum at most once', async () => {
    const bank = await load();
    await Promise.all([bank!.prime([DrumVoice.Kick]), bank!.prime([DrumVoice.Kick])]);
    await bank!.prime([DrumVoice.Kick]);

    expect(fetched.filter((u) => u.includes('kick'))).toHaveLength(1);
  });

  it('treats a missing kit as no kit rather than an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false }) as unknown as Response),
    );
    await expect(DrumSampleBank.load('https://nope.example', makeCtx())).resolves.toBeNull();
  });
});

describe('DrumSampleBank - choosing a hit', () => {
  it('picks the loudest layer the velocity reaches', async () => {
    const bank = await load();
    await bank!.prime([DrumVoice.Snare]);

    const fileAt = (v: number) =>
      (bank!.get(DrumVoice.Snare, v) as unknown as { __file: string } | null)?.__file;

    expect(fileAt(0.9)).toBe('snare-hard.ogg');
    expect(fileAt(0.5)).toBe('snare-mid.ogg');
    expect(fileAt(0.1)).toMatch(/^snare-soft-[ab]\.ogg$/);
  });

  it('rotates through the alternates within a layer', async () => {
    const bank = await load();
    await bank!.prime([DrumVoice.Snare]);

    const picks = [0, 1, 2, 3].map(
      () => (bank!.get(DrumVoice.Snare, 0.1) as unknown as { __file: string }).__file,
    );
    // Two alternates, struck four times: each is used twice, never twice running.
    expect(new Set(picks).size).toBe(2);
    expect(picks[0]).not.toBe(picks[1]);
    expect(picks[0]).toBe(picks[2]);
  });

  it('returns nothing for a drum the kit does not cover', async () => {
    const bank = await load();
    await bank!.prime([DrumVoice.Crash]);

    expect(bank!.get(DrumVoice.Crash, 0.8)).toBeNull();
    expect(bank!.declares(DrumVoice.Crash)).toBe(false);
    expect(bank!.declares(DrumVoice.Snare)).toBe(true);
  });

  // The synthesised voice covers the hit while the download is in flight.
  it('returns nothing on a miss, and fetches in the background', async () => {
    const bank = await load();

    // First strike misses: nothing is decoded yet, so the synth covers it.
    expect(bank!.get(DrumVoice.Kick, 0.8)).toBeNull();
    expect(fetched.some((u) => u.includes('kick.ogg'))).toBe(true);

    // The download it kicked off then makes later strikes real.
    await vi.waitFor(() => expect(bank!.get(DrumVoice.Kick, 0.8)).not.toBeNull());
  });
});
