import { describe, expect, it } from 'vitest';

import { detectPitchMpm } from './mpm';

const SAMPLE_RATE = 44100;

function synth(
  frequency: number,
  {
    harmonics = [1],
    length = 2048,
    noise = 0,
  }: { harmonics?: number[]; length?: number; noise?: number } = {},
): Float32Array {
  const buf = new Float32Array(length);

  for (let i = 0; i < length; i++) {
    let sample = 0;
    harmonics.forEach((amp, h) => {
      sample += amp * Math.sin((2 * Math.PI * frequency * (h + 1) * i) / SAMPLE_RATE);
    });
    buf[i] = sample / harmonics.length + noise * (Math.random() * 2 - 1);
  }
  return buf;
}

describe('detectPitchMpm', () => {
  it('detects a pure sine wave to within a few cents', () => {
    const result = detectPitchMpm(synth(220), SAMPLE_RATE);
    expect(result).not.toBeNull();
    expect(result!.frequency).toBeCloseTo(220, 0);
    expect(result!.clarity).toBeGreaterThan(0.95);
  });

  it('detects the fundamental of a harmonically rich tone (no octave error)', () => {
    // A tone with a weak fundamental and strong upper harmonics — the classic
    // octave-error trap for bare autocorrelation.
    const result = detectPitchMpm(synth(130.81, { harmonics: [0.3, 1, 0.8, 0.6] }), SAMPLE_RATE);
    expect(result).not.toBeNull();
    expect(result!.frequency).toBeGreaterThan(125);
    expect(result!.frequency).toBeLessThan(137);
  });

  it('tracks pitch across the vocal range', () => {
    for (const freq of [98, 146.83, 261.63, 440, 659.25]) {
      const result = detectPitchMpm(synth(freq, { harmonics: [1, 0.5, 0.25] }), SAMPLE_RATE);
      expect(result, `freq ${freq}`).not.toBeNull();
      const cents = 1200 * Math.log2(result!.frequency / freq);
      expect(Math.abs(cents), `freq ${freq} off by ${cents} cents`).toBeLessThan(35);
    }
  });

  it('reports low clarity for noise', () => {
    const noise = new Float32Array(2048);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
    const result = detectPitchMpm(noise, SAMPLE_RATE);
    if (result) expect(result.clarity).toBeLessThan(0.9);
  });

  it('rejects frequencies outside the configured band', () => {
    const result = detectPitchMpm(synth(50), SAMPLE_RATE, { minFrequency: 80 });
    expect(result).toBeNull();
  });

  it('reuses a scratch buffer without changing the result', () => {
    const scratch = new Float32Array(4096);
    const a = detectPitchMpm(synth(330), SAMPLE_RATE);
    const b = detectPitchMpm(synth(330), SAMPLE_RATE, {}, scratch);
    expect(b!.frequency).toBeCloseTo(a!.frequency, 4);
  });
});
