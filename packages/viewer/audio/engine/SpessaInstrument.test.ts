import {
  DEFAULT_SOUND_BANK,
  EMPTY_MIXER,
  isDefaultMixer,
  sanitizeMixer,
  withMixerChannel,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import {
  articulationProgramOverride,
  centsToPitchWheel,
  gmProgramForSound,
} from './SpessaInstrument';

describe('SpessaInstrument GM program & articulation mapping', () => {
  it('maps solo strings vs orchestral sections accurately', () => {
    expect(gmProgramForSound('violin', false)).toBe(40);
    expect(gmProgramForSound('violin', true)).toBe(48);
    expect(gmProgramForSound('piano', false)).toBe(0);
    expect(gmProgramForSound('trumpet', false)).toBe(56);
  });

  it('switches GM programs for bowed string pizzicato/tremolo and muted trumpet', () => {
    expect(articulationProgramOverride('violin', 40, 'pizzicato')).toBe(45);
    expect(articulationProgramOverride('cello', 42, 'tremolo')).toBe(44);
    expect(articulationProgramOverride('trumpet', 56, 'muted')).toBe(59);
    expect(articulationProgramOverride('piano', 0, 'pizzicato')).toBe(0);
    expect(articulationProgramOverride('violin', 40, 'sustain')).toBe(40);
  });

  it('converts cents to 14-bit MIDI pitch wheel values cleanly', () => {
    expect(centsToPitchWheel(0)).toBe(8192);
    expect(centsToPitchWheel(200)).toBe(16383);
    expect(centsToPitchWheel(-200)).toBe(1);
    expect(centsToPitchWheel(50)).toBe(10240);
    expect(centsToPitchWheel(500)).toBe(16383);
    expect(centsToPitchWheel(-500)).toBe(1);
  });
});

describe('MixerChannel default soundBank (SpessaSynth)', () => {
  it('defaults to spessasynth and drops default overrides cleanly', () => {
    expect(DEFAULT_SOUND_BANK).toBe('spessasynth');

    const updated = withMixerChannel(EMPTY_MIXER, 'p1', { soundBank: 'fluid-r3' });
    expect(updated.channels.p1?.soundBank).toBe('fluid-r3');
    expect(isDefaultMixer(updated)).toBe(false);

    const reset = withMixerChannel(updated, 'p1', { soundBank: DEFAULT_SOUND_BANK });
    expect(reset.channels.p1).toBeUndefined();
    expect(isDefaultMixer(reset)).toBe(true);
  });

  it('sanitizes valid and invalid soundBank values', () => {
    const clean = sanitizeMixer(
      {
        channels: {
          p1: { volume: 100, pan: 0, muted: false, reverb: 25, soundBank: 'fluid-r3' },
          p2: { volume: 100, pan: 0, muted: false, reverb: 25, soundBank: 'spessasynth' },
          p3: { volume: 100, pan: 0, muted: false, reverb: 25, soundBank: 'studio-hd' },
        },
      },
      ['p1', 'p2', 'p3'],
    );
    expect(clean.channels.p1?.soundBank).toBe('fluid-r3');
    expect(clean.channels.p2?.soundBank).toBeUndefined();
    expect(clean.channels.p3?.soundBank).toBeUndefined();
  });
});
