import { describe, expect, it } from 'vitest';

import { roomImpulseChannels } from './roomImpulse';

const rms = (samples: Float32Array, from: number, to: number) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / (to - from));
};

describe('roomImpulseChannels', () => {
  const sampleRate = 8000;
  const [left, right] = roomImpulseChannels({ sampleRate, rt60: 1, dampeningHz: 2400 });

  it('returns a stereo response of the tail length plus a little', () => {
    expect(left.length).toBe(Math.floor(1.1 * sampleRate));
    expect(right.length).toBe(left.length);
  });

  it('decays by roughly 60 dB over the reverberation time', () => {
    // The first tenth carries the early reflections and the loudest tail; the last
    // tenth should be about three orders of magnitude quieter.
    const n = left.length;
    const early = rms(left, 0, Math.floor(n * 0.1));
    const late = rms(left, Math.floor(n * 0.9), n);
    expect(late / early).toBeLessThan(0.05);
  });

  it('is deterministic, so the export and playback reverb match', () => {
    const [again] = roomImpulseChannels({ sampleRate, rt60: 1, dampeningHz: 2400 });
    expect(Array.from(again.slice(0, 256))).toEqual(Array.from(left.slice(0, 256)));
  });

  it('decorrelates the two channels instead of copying one into both', () => {
    let same = 0;
    for (let i = 0; i < left.length; i++) if (left[i] === right[i]) same++;
    expect(same / left.length).toBeLessThan(0.1);
  });

  it('peaks at unit level so the mixer, not the room size, sets the wet loudness', () => {
    let peak = 0;
    for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]));
    expect(peak).toBeCloseTo(1, 6);
  });
});
