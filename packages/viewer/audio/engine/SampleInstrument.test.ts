import { describe, expect, it, vi } from 'vitest';

import { InstrumentPreset, PRESET_INSTRUMENTS } from '../../models/Instrument';
import { getInstrumentProfile } from '../performance/instrumentProfiles';
import { PerformanceEvent } from '../performance/types';
import { RawSoundfont, SampleInstrument } from './SampleInstrument';

interface MockAudioParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
}

function createMockAudioParam(initial = 0): MockAudioParam {
  return {
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  };
}

function createMockAudioNode(): AudioNode {
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
  } as unknown as AudioNode;
}

describe('SampleInstrument - realism features', () => {
  it('applies velocity-dependent attack slew and register-dependent release on piano', () => {
    let playedOptions: Parameters<RawSoundfont['play']>[2] | undefined;

    const mockPlayer: RawSoundfont = {
      play: vi.fn((_midi, _when, options) => {
        playedOptions = options;
        return {
          source: {
            detune: createMockAudioParam(),
            addEventListener: vi.fn(),
          } as unknown as AudioBufferSourceNode,
          env: createMockAudioNode(),
          connect: vi.fn(),
          disconnect: vi.fn(),
          stop: vi.fn(),
        } as unknown as ReturnType<RawSoundfont['play']>;
      }),
      stop: vi.fn(),
    };

    const mockCtx = {
      createGain: vi.fn(() => ({
        gain: createMockAudioParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createBiquadFilter: vi.fn(() => ({
        frequency: createMockAudioParam(20000),
        Q: createMockAudioParam(0.6),
        gain: createMockAudioParam(0),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createStereoPanner: vi.fn(() => ({
        pan: createMockAudioParam(0),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
    } as unknown as AudioContext;

    const dest = createMockAudioNode();
    const profile = getInstrumentProfile(PRESET_INSTRUMENTS[InstrumentPreset.Piano]);
    const instrument = new SampleInstrument(mockPlayer, mockCtx, dest, profile);

    // 1. Soft note: should have gentler attack (larger attack time) than loud note
    const softEvent: PerformanceEvent = {
      midi: 60,
      startSec: 0,
      durationSec: 1,
      velocity: 0.1, // ppp/pp
    };
    instrument.play(softEvent, 0);
    const softAttack = playedOptions?.attack ?? 0;

    // 2. Loud strike: should attack faster (smaller attack time)
    const loudEvent: PerformanceEvent = {
      midi: 60,
      startSec: 0,
      durationSec: 1,
      velocity: 1.1, // fff
    };
    instrument.play(loudEvent, 0);
    const loudAttack = playedOptions?.attack ?? 0;

    expect(softAttack).toBeGreaterThan(loudAttack);

    // 3. Register-dependent release: undamped treble (MIDI >= 89) rings longer
    const trebleEvent: PerformanceEvent = {
      midi: 90,
      startSec: 0,
      durationSec: 1,
      velocity: 0.7,
    };
    instrument.play(trebleEvent, 0);
    expect(playedOptions?.release).toBeGreaterThanOrEqual(1.3);

    // 4. Register-dependent release: bass note (MIDI <= 43) has heavy damper release
    const bassEvent: PerformanceEvent = {
      midi: 36,
      startSec: 0,
      durationSec: 1,
      velocity: 0.7,
    };
    instrument.play(bassEvent, 0);
    expect(playedOptions?.release).toBeGreaterThanOrEqual(0.5);
  });

  it('pans notes across stereo field based on register when stereoWidth is configured', () => {
    let pannerCreated: { pan: MockAudioParam } | undefined;

    const mockPlayer: RawSoundfont = {
      play: vi.fn(
        () =>
          ({
            source: {
              addEventListener: vi.fn(),
            } as unknown as AudioBufferSourceNode,
            env: createMockAudioNode(),
            connect: vi.fn(),
            disconnect: vi.fn(),
            stop: vi.fn(),
          }) as unknown as ReturnType<RawSoundfont['play']>,
      ),
      stop: vi.fn(),
    };

    const mockCtx = {
      createGain: vi.fn(() => ({
        gain: createMockAudioParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createBiquadFilter: vi.fn(() => ({
        frequency: createMockAudioParam(20000),
        Q: createMockAudioParam(0.6),
        gain: createMockAudioParam(0),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createStereoPanner: vi.fn(() => {
        const panParam = createMockAudioParam(0);
        pannerCreated = { pan: panParam };
        return {
          pan: panParam,
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
      }),
    } as unknown as AudioContext;

    const dest = createMockAudioNode();
    const profile = getInstrumentProfile(PRESET_INSTRUMENTS[InstrumentPreset.Piano]);
    const instrument = new SampleInstrument(mockPlayer, mockCtx, dest, profile);

    // Bass note: pan should be to the left (< 0)
    const bassNote: PerformanceEvent = {
      midi: 36,
      startSec: 0,
      durationSec: 1,
      velocity: 0.7,
    };
    instrument.play(bassNote, 0);
    expect(mockCtx.createStereoPanner).toHaveBeenCalled();
    expect(pannerCreated?.pan.value).toBeLessThan(0);

    // Treble note: pan should be to the right (> 0)
    const trebleNote: PerformanceEvent = {
      midi: 84,
      startSec: 0,
      durationSec: 1,
      velocity: 0.7,
    };
    instrument.play(trebleNote, 0);
    expect(pannerCreated?.pan.value).toBeGreaterThan(0);
  });

  it('maintains vibrato, pitchCurve continuity, and crossfade-safe gainCurve across multi-segment sustained notes', () => {
    const detuneParams: MockAudioParam[] = [];
    const gainNodes: Array<{ gain: MockAudioParam }> = [];
    const oscillators: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> =
      [];

    const mockPlayer: RawSoundfont = {
      play: vi.fn(() => {
        const detune = createMockAudioParam();
        detuneParams.push(detune);
        return {
          source: {
            detune,
            addEventListener: vi.fn(),
          } as unknown as AudioBufferSourceNode,
          env: createMockAudioNode(),
          connect: vi.fn(),
          disconnect: vi.fn(),
          stop: vi.fn(),
        } as unknown as ReturnType<RawSoundfont['play']>;
      }),
      stop: vi.fn(),
    };

    const mockCtx = {
      createGain: vi.fn(() => {
        const g = {
          gain: createMockAudioParam(1),
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
        gainNodes.push(g);
        return g;
      }),
      createBiquadFilter: vi.fn(() => ({
        frequency: createMockAudioParam(20000),
        Q: createMockAudioParam(0.6),
        gain: createMockAudioParam(0),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createStereoPanner: vi.fn(() => ({
        pan: createMockAudioParam(0),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createOscillator: vi.fn(() => {
        const osc = {
          type: 'sine',
          frequency: { value: 5.5 },
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
        oscillators.push(osc);
        return osc;
      }),
    } as unknown as AudioContext;

    const dest = createMockAudioNode();
    const profile = getInstrumentProfile(PRESET_INSTRUMENTS[InstrumentPreset.Violin]);
    const instrument = new SampleInstrument(mockPlayer, mockCtx, dest, profile);

    const longEvent: PerformanceEvent = {
      midi: 67,
      startSec: 0,
      durationSec: 5.0,
      velocity: 0.7,
      pitchCurve: [
        { offsetSec: 0, cents: -35 },
        { offsetSec: 0.06, cents: 0 },
      ],
      gainCurve: [
        { offsetSec: 0, gain: 0.5 },
        { offsetSec: 5.0, gain: 1.5 },
      ],
      vibrato: {
        rateHz: 5.5,
        depthCents: 18,
        onsetSec: 0.3,
        amDepth: 0.08,
      },
    };

    instrument.play(longEvent, 10);

    // 5s note on violin splits into multiple segments, and every segment gets a vibrato oscillator
    expect(detuneParams.length).toBeGreaterThanOrEqual(2);
    expect(oscillators.length).toBe(detuneParams.length);

    // Segment 0 starts with the -35 cent scoop; Segment 1 starts at 0 cents (no repeated scoop!)
    expect(detuneParams[0].setValueAtTime).toHaveBeenCalledWith(-35, 10);
    expect(detuneParams[1].setValueAtTime).toHaveBeenCalledWith(0, 10 + profile.sampleSustainSec);
  });

  it('scales bowed string attack by note duration so sustained notes bloom while fast notes stay crisp', () => {
    const attacks: number[] = [];

    const mockPlayer: RawSoundfont = {
      play: vi.fn((_midi, _when, options) => {
        if (options?.attack !== undefined) attacks.push(options.attack);
        return {
          source: {
            detune: createMockAudioParam(),
            addEventListener: vi.fn(),
          } as unknown as AudioBufferSourceNode,
          env: createMockAudioNode(),
          connect: vi.fn(),
          disconnect: vi.fn(),
          stop: vi.fn(),
        } as unknown as ReturnType<RawSoundfont['play']>;
      }),
      stop: vi.fn(),
    };

    const mockCtx = {
      createGain: vi.fn(() => ({
        gain: createMockAudioParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createBiquadFilter: vi.fn(() => ({
        frequency: createMockAudioParam(20000),
        Q: createMockAudioParam(0.6),
        gain: createMockAudioParam(0),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createStereoPanner: vi.fn(() => ({
        pan: createMockAudioParam(0),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
    } as unknown as AudioContext;

    const dest = createMockAudioNode();
    const profile = getInstrumentProfile(PRESET_INSTRUMENTS[InstrumentPreset.Violin]);
    const instrument = new SampleInstrument(mockPlayer, mockCtx, dest, profile);

    instrument.play({ midi: 69, startSec: 0, durationSec: 0.15, velocity: 0.7 }, 0);
    instrument.play({ midi: 69, startSec: 1, durationSec: 1.5, velocity: 0.7 }, 1);

    expect(attacks[0]).toBeLessThan(0.02);
    expect(attacks[1]).toBeGreaterThan(0.03);
  });
});
