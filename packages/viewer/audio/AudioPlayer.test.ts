import * as Tone from 'tone';
import { describe, expect, it, vi } from 'vitest';

import { InstrumentPreset, PRESET_INSTRUMENTS } from '../models/Instrument';
import { Measure } from '../models/Measure';
import { Note } from '../models/Note';
import { NoteSet } from '../models/NoteSet';
import { Part } from '../models/Part';
import { Pitch } from '../models/Pitch';
import { Score } from '../models/Score';
import { Staff } from '../models/Staff';
import { Clef, Duration } from '../models/types';
import { AudioPlayer, inferEnsembleSpace } from './AudioPlayer';
import { setWebAudioSessionType, unlockRawAudioContextSync } from './iosAudioSession';

const quarter = (midi = 60) => new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]);

const scoreOf = (measures: Measure[]) => {
  const staff = new Staff(Clef.Treble, measures);
  const part = new Part('Part', [staff], 'P.', PRESET_INSTRUMENTS[InstrumentPreset.Piano]);
  return new Score('Test', 'Me', { fifths: 0 }, [part], 120);
};

vi.mock('tone', () => {
  const param = () => ({
    value: 0,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    linearRampTo: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    rampTo: vi.fn(),
    getValueAtTime: vi.fn().mockReturnValue(0),
  });

  function node() {
    return {
      connect: vi.fn().mockReturnThis(),
      toDestination: vi.fn().mockReturnThis(),
      disconnect: vi.fn(),
      dispose: vi.fn(),
      triggerAttackRelease: vi.fn(),
      releaseAll: vi.fn(),
      volume: param(),
      pan: param(),
      mute: false,
      wet: param(),
      roomSize: param(),
      dampening: 0,
      // Tone's aux-send bus: `send` opens a tap into a named bus and hands back its
      // gain, `receive` subscribes the return channel to it.
      send: vi.fn(() => ({ gain: param() })),
      receive: vi.fn().mockReturnThis(),
    };
  }

  const ctor = () =>
    vi.fn().mockImplementation(function () {
      return node();
    });

  return {
    start: vi.fn().mockResolvedValue(undefined),
    now: vi.fn().mockReturnValue(0),
    connect: vi.fn(),
    getContext: vi.fn().mockReturnValue({
      state: 'running',
      resume: vi.fn(),
      sampleRate: 44100,
      createBuffer: vi.fn(() => ({ copyToChannel: vi.fn() })),
      rawContext: { currentTime: 0, createGain: vi.fn(() => ({ connect: vi.fn() })) },
    }),
    getDestination: vi.fn().mockReturnValue(node()),
    getTransport: vi.fn().mockReturnValue({
      stop: vi.fn(),
      cancel: vi.fn(),
      start: vi.fn(),
      pause: vi.fn(),
      schedule: vi.fn(),
      seconds: 0,
      bpm: { value: 120 },
    }),
    Channel: ctor(),
    PolySynth: ctor(),
    Synth: ctor(),
    MembraneSynth: ctor(),
    NoiseSynth: ctor(),
    MetalSynth: ctor(),
    Filter: ctor(),
    Delay: ctor(),
    Convolver: ctor(),
    ToneAudioBuffer: vi.fn(function () {
      return {};
    }),
    Analyser: ctor(),
    Limiter: ctor(),
    Gain: ctor(),
    AMSynth: vi.fn(),
    FMSynth: vi.fn(),
    MonoSynth: vi.fn(),
  };
});

describe('AudioPlayer - percussion routing', () => {
  it('treats a Drums-preset instrument as percussion', () => {
    const player = new AudioPlayer();
    expect(player['isPercussionInstrument'](PRESET_INSTRUMENTS[InstrumentPreset.Drums])).toBe(true);
  });

  it('does not treat a melodic instrument as percussion', () => {
    const player = new AudioPlayer();
    expect(player['isPercussionInstrument'](PRESET_INSTRUMENTS[InstrumentPreset.Piano])).toBe(
      false,
    );
  });

  it('treats a missing instrument as non-percussion', () => {
    const player = new AudioPlayer();
    expect(player['isPercussionInstrument'](undefined)).toBe(false);
  });
});

/**
 * Part volume and mute used to be applied to a channel that only existed when
 * the synth engine was selected, so both controls silently did nothing during
 * ordinary sampled playback.
 */
describe('AudioPlayer - part mixing', () => {
  it('applies a stored volume to a channel created later', () => {
    const player = new AudioPlayer();
    player.setPartVolume(0, 50);

    const channel = player['getPartChannel'](0);
    expect(channel.volume.value).toBeCloseTo(20 * Math.log10(0.5), 4);
  });

  it('applies a stored mute to a channel created later', () => {
    const player = new AudioPlayer();
    player.setPartMuted(0, true);
    expect(player['getPartChannel'](0).mute).toBe(true);
  });

  it('updates a channel that already exists', () => {
    const player = new AudioPlayer();
    const channel = player['getPartChannel'](0);

    player.setPartVolume(0, 25);
    expect(channel.volume.value).toBeCloseTo(20 * Math.log10(0.25), 4);

    player.setPartMuted(0, true);
    expect(channel.mute).toBe(true);
  });

  it('reuses one channel per part', () => {
    const player = new AudioPlayer();
    expect(player['getPartChannel'](0)).toBe(player['getPartChannel'](0));
  });

  it('pans a part according to its instrument profile', () => {
    const player = new AudioPlayer();
    const channel = player['getPartChannel'](1, { pan: -0.35 } as never);

    expect(channel.pan.value).toBeCloseTo(-0.35, 4);
  });
});

describe('AudioPlayer - mixer', () => {
  it('overrides the instrument profile pan with the mixer pan', () => {
    const player = new AudioPlayer();
    const channel = player['getPartChannel'](0, { pan: -0.35 } as never);

    player.setPartPan(0, 100);
    expect(channel.pan.value).toBeCloseTo(1, 4);
  });

  it('clamps pan to the stereo field', () => {
    const player = new AudioPlayer();
    const channel = player['getPartChannel'](0);

    player.setPartPan(0, 400);
    expect(channel.pan.value).toBe(1);
  });

  it('sets the reverb send from the channel amount', () => {
    const player = new AudioPlayer();
    player['getPartChannel'](0);

    player.setPartReverb(0, 50);
    expect(player['partSends'].get(0)!.gain.value).toBeCloseTo(20 * Math.log10(0.5), 4);
  });

  it('silences the reverb send of a muted part, so no tail survives the mute', () => {
    const player = new AudioPlayer();
    player['getPartChannel'](0);

    player.setPartReverb(0, 80);
    player.setPartMuted(0, true);
    expect(player['partSends'].get(0)!.gain.value).toBe(-Infinity);
  });

  it('taps the reverb bus once per part, however often its settings change', () => {
    const player = new AudioPlayer();
    const channel = player['getPartChannel'](0);

    player.setPartReverb(0, 10);
    player.setPartReverb(0, 90);
    expect(channel.send).toHaveBeenCalledTimes(1);
  });

  it('applies a mixer by part id rather than by position', () => {
    const player = new AudioPlayer();
    const first = player['getPartChannel'](0);
    const second = player['getPartChannel'](1);

    const mixer = {
      channels: { flute: { volume: 50, pan: -50, muted: false, reverb: 0 } },
    };
    // 'flute' is the second part here, so the first channel must be left alone.
    player.applyMixer(mixer, ['viola', 'flute']);

    expect(first.volume.value).toBeCloseTo(0, 4);
    expect(second.volume.value).toBeCloseTo(20 * Math.log10(0.5), 4);
    expect(second.pan.value).toBeCloseTo(-0.5, 4);
  });

  it('mutes the channels the mixer says are muted', () => {
    const player = new AudioPlayer();
    const heard = player['getPartChannel'](0);
    const silenced = player['getPartChannel'](1);

    const channel = { volume: 100, pan: 0, reverb: 25 };
    player.applyMixer(
      { channels: { lead: { ...channel, muted: false }, pad: { ...channel, muted: true } } },
      ['lead', 'pad'],
    );

    expect(heard.mute).toBe(false);
    expect(silenced.mute).toBe(true);
  });

  it('sets the master fader from the mixer master', () => {
    const player = new AudioPlayer();
    player.applyMixer({ master: { volume: 50, reverb: 'high' as never }, channels: {} }, []);

    expect(player['reverbReturn']!.volume.value).toBe(4);
  });

  it('routes part channels and reverb return through the master limiter chain', () => {
    const player = new AudioPlayer();
    const master = player['ensureMasterChain']();
    expect(master).toBeDefined();
    expect(player['masterLimiter']).toBeDefined();

    const channel = player['getPartChannel'](0);
    expect(channel.connect).toHaveBeenCalledWith(master);
  });

  it('routes reverb return through acoustic pre-delay and lowpass filter before masterReverb', () => {
    const player = new AudioPlayer();
    player['ensureMasterReverb']();
    expect(player['masterReverb']).toBeDefined();
    expect(player['reverbPreDelay']).toBeDefined();
    expect(player['reverbFilter']).toBeDefined();
    expect(player['reverbReturn']).toBeDefined();
  });
});

describe('AudioPlayer - playback and startMeasure', () => {
  it('synchronously updates lastStartMeasure and measure timings starting from startMeasure', async () => {
    const player = new AudioPlayer();
    const score = scoreOf([
      new Measure([[quarter()]]),
      new Measure([[quarter()]]),
      new Measure([[quarter()]]),
    ]);

    expect(player.getIsPlaying()).toBe(false);
    expect(player.getLastStartMeasure()).toBe(0);

    const playPromise = player.play(score, 1);
    expect(player.getLastStartMeasure()).toBe(1);
    expect(player.getMeasureTimings()[0]?.measureIndex).toBe(1);

    await playPromise;
    expect(player.getIsPlaying()).toBe(true);
    player.stop();
    expect(player.getIsPlaying()).toBe(false);
  });

  it('honours ringUntilSec for sustain-pedaled and laissez-vibrer notes in synth mode', () => {
    const player = new AudioPlayer();
    player.setPlaybackEngine('synth');

    const pedaledMeasure = new Measure([
      [
        quarter(60).withPedal({ type: 'sustain', placement: 'start' }),
        quarter(64),
        quarter(67).withPedal({ type: 'sustain', placement: 'stop' }),
      ],
    ]);
    const score = scoreOf([pedaledMeasure]);

    const scheduledCallbacks: Array<(time: number) => void> = [];
    const fakeTransport = {
      schedule: vi.fn((cb: (time: number) => void) => {
        scheduledCallbacks.push(cb);
      }),
    };

    player.scheduleTransportEvents(score, 0, false, 100, fakeTransport as never);
    expect(scheduledCallbacks.length).toBeGreaterThanOrEqual(3);

    // First quarter note (0.5s written) is held by the sustain pedal through beat 3 (~1.5s)
    const firstNoteEvent = player['performance']?.notes[0]?.events[0];
    expect(firstNoteEvent).toBeDefined();
    const effectiveDur =
      firstNoteEvent!.ringUntilSec != null
        ? Math.max(
            firstNoteEvent!.durationSec,
            firstNoteEvent!.ringUntilSec - firstNoteEvent!.startSec,
          )
        : firstNoteEvent!.durationSec;
    expect(effectiveDur).toBeGreaterThan(1.2);
  });

  it('spreads multi-part orchestral sections across the stereo stage and preserves explicit mixer overrides', () => {
    const player = new AudioPlayer();
    const m = new Measure([[quarter(67)]]);
    const violin1 = new Part(
      'Violin I',
      [new Staff(Clef.Treble, [m])],
      'Vln. I',
      PRESET_INSTRUMENTS[InstrumentPreset.Violin],
    );
    const violin2 = new Part(
      'Violin II',
      [new Staff(Clef.Treble, [m])],
      'Vln. II',
      PRESET_INSTRUMENTS[InstrumentPreset.Violin],
    );
    const horn1 = new Part(
      'Horn 1',
      [new Staff(Clef.Treble, [m])],
      'Hn. 1',
      PRESET_INSTRUMENTS[InstrumentPreset.FrenchHorn],
    );
    const horn2 = new Part(
      'Horn 2',
      [new Staff(Clef.Treble, [m])],
      'Hn. 2',
      PRESET_INSTRUMENTS[InstrumentPreset.FrenchHorn],
    );

    const score = new Score(
      'Orchestra',
      'Me',
      { fifths: 0 },
      [violin1, violin2, horn1, horn2],
      120,
    );
    player.stageScoreParts(score);

    const settings = player.getPartSettings();
    // Violin I sits outer-left (-55), Violin II sits inner-left (-25)
    expect(settings.get(0)?.pan).toBe(-55);
    expect(settings.get(1)?.pan).toBe(-25);
    expect(settings.get(1)?.reverb).toBeGreaterThan(settings.get(0)?.reverb ?? 0);

    // Horn 1 and Horn 2 are spread apart rather than stacked at the same pan
    expect(settings.get(2)?.pan).not.toBe(settings.get(3)?.pan);

    // Explicit user pan override is preserved across re-staging
    player.setPartPan(0, 40);
    player.stageScoreParts(score);
    expect(settings.get(0)?.pan).toBe(40);
  });

  it('silences active voices and resets handedThroughSec when seeking', () => {
    const player = new AudioPlayer();
    player['totalDuration'] = 10;
    player['handedThroughSec'] = 6.5;
    const silenceSpy = vi.spyOn(player, 'silence');

    player.seek(2.0);
    expect(silenceSpy).toHaveBeenCalledTimes(1);
    expect(player['handedThroughSec']).toBe(2.0);
  });

  it('infers the acoustic space archetype across studio, recital, chamber, orchestral, and choral scores', () => {
    const m = new Measure([[quarter(60)]]);
    const partOf = (preset: InstrumentPreset) =>
      new Part(preset, [new Staff(Clef.Treble, [m])], preset, PRESET_INSTRUMENTS[preset]);

    const soloPiano = new Score('Solo', 'Me', { fifths: 0 }, [partOf(InstrumentPreset.Piano)], 120);
    const rockBand = new Score(
      'Rock',
      'Me',
      { fifths: 0 },
      [
        partOf(InstrumentPreset.ElectricGuitar),
        partOf(InstrumentPreset.Bass),
        partOf(InstrumentPreset.Drums),
      ],
      120,
    );
    const stringQuartet = new Score(
      'Quartet',
      'Me',
      { fifths: 0 },
      [
        partOf(InstrumentPreset.Violin),
        partOf(InstrumentPreset.Violin),
        partOf(InstrumentPreset.Viola),
        partOf(InstrumentPreset.Cello),
      ],
      120,
    );
    const orchestra = new Score(
      'Orchestra',
      'Me',
      { fifths: 0 },
      [
        partOf(InstrumentPreset.Flute),
        partOf(InstrumentPreset.Oboe),
        partOf(InstrumentPreset.FrenchHorn),
        partOf(InstrumentPreset.Trumpet),
        partOf(InstrumentPreset.Timpani),
        partOf(InstrumentPreset.Violin),
        partOf(InstrumentPreset.Cello),
        partOf(InstrumentPreset.DoubleBass),
      ],
      120,
    );
    const choir = new Score(
      'Choir',
      'Me',
      { fifths: 0 },
      [
        partOf(InstrumentPreset.Soprano),
        partOf(InstrumentPreset.Alto),
        partOf(InstrumentPreset.Tenor),
        partOf(InstrumentPreset.BassVoice),
      ],
      120,
    );

    expect(inferEnsembleSpace(soloPiano)).toBe('recital');
    expect(inferEnsembleSpace(rockBand)).toBe('studio');
    expect(inferEnsembleSpace(stringQuartet)).toBe('chamber');
    expect(inferEnsembleSpace(orchestra)).toBe('orchestral');
    expect(inferEnsembleSpace(choir)).toBe('choral');

    const player = new AudioPlayer();
    player.stageScoreParts(rockBand);
    expect(player.getEnsembleSpace()).toBe('studio');
    const studioParams = player['getReverbParams']('medium');

    player.stageScoreParts(orchestra);
    expect(player.getEnsembleSpace()).toBe('orchestral');
    const orchestralParams = player['getReverbParams']('medium');
    const orchSettings = new Map(player.getPartSettings());

    // Orchestral hall has longer RT60 and longer stage pre-delay than a tight studio room
    expect(orchestralParams.rt60).toBeGreaterThan(studioParams.rt60 * 1.5);
    expect(orchestralParams.preDelaySec).toBeGreaterThan(studioParams.preDelaySec);

    // Double Bass (part 7) sends less reverb than Violin (part 5) to prevent low-end hall mud
    expect(orchSettings.get(7)!.reverb).toBeLessThan(orchSettings.get(5)!.reverb);

    player.stageScoreParts(choir);
    expect(player.getEnsembleSpace()).toBe('choral');
    const choralParams = player['getReverbParams']('medium');
    expect(choralParams.rt60).toBeGreaterThan(orchestralParams.rt60);

    // Ensemble headroom scales down for large orchestras vs solo/duo to prevent limiter pumping
    player.stageScoreParts(soloPiano);
    expect(player.getEnsembleHeadroomGain()).toBe(1);
    player.stageScoreParts(orchestra);
    expect(player.getEnsembleHeadroomGain()).toBeLessThan(0.7);
  });
});

describe('AudioPlayer - iOS WebKit audio unlock and timeline preparation', () => {
  it('populates totalDuration and trackedNotes synchronously on prepare() without awaiting Tone.start()', () => {
    const startMock = vi.mocked(Tone.start);
    startMock.mockClear();
    startMock.mockImplementationOnce(() => new Promise<void>(() => {}));

    const player = new AudioPlayer();
    player.setPlaybackEngine('synth');
    const score = scoreOf([new Measure([[quarter(60), quarter(64), quarter(67), quarter(72)]])]);

    const prepPromise = player.prepare(score, 100);
    // Available synchronously before prepare() settles so <PlaybackTimeline> has spikes immediately
    expect(player.getTotalDuration()).toBeGreaterThan(0);
    expect(player.getTrackedNotes().length).toBe(4);
    // Must not call Tone.start() during mount-time prepare() outside a user gesture
    expect(startMock).not.toHaveBeenCalled();

    return prepPromise;
  });

  it('clears standardized-audio-context _state="suspended" deadlock and resumes WebKit interrupted contexts', () => {
    const deadlockedWrapper = {
      _state: 'suspended' as string | null,
      state: 'suspended',
      resume: vi.fn(),
      _nativeAudioContext: {
        state: 'running',
        resume: vi.fn(),
      },
    };
    unlockRawAudioContextSync(deadlockedWrapper);
    expect(deadlockedWrapper._state).toBeNull();

    const bufferStart = vi.fn();
    const bufferConnect = vi.fn();
    const interruptedNative = {
      state: 'interrupted',
      resume: vi.fn().mockResolvedValue(undefined),
      destination: {} as AudioNode,
      createBuffer: vi.fn(() => ({}) as AudioBuffer),
      createBufferSource: vi.fn(
        () =>
          ({
            buffer: null,
            connect: bufferConnect,
            start: bufferStart,
          }) as unknown as AudioBufferSourceNode,
      ),
    };
    unlockRawAudioContextSync({
      state: 'suspended',
      _nativeAudioContext: interruptedNative,
      resume: vi.fn().mockResolvedValue(undefined),
    });

    expect(interruptedNative.resume).toHaveBeenCalledTimes(1);
    expect(bufferConnect).toHaveBeenCalledWith(interruptedNative.destination);
    expect(bufferStart).toHaveBeenCalledWith(0);
  });

  it('switches navigator.audioSession to playback while preserving active play-and-record microphone capture', () => {
    const fakeSession = { type: 'auto' };
    Object.defineProperty(globalThis, 'navigator', {
      value: { audioSession: fakeSession },
      configurable: true,
      writable: true,
    });

    expect(setWebAudioSessionType('playback')).toBe(true);
    expect(fakeSession.type).toBe('playback');

    expect(setWebAudioSessionType('play-and-record', false)).toBe(true);
    expect(fakeSession.type).toBe('play-and-record');

    // Playback unlock must not clobber an active microphone session
    expect(setWebAudioSessionType('playback', true)).toBe(true);
    expect(fakeSession.type).toBe('play-and-record');
  });

  it('does not hang play() indefinitely when Tone.start() fails to resolve in a cross-origin iframe', async () => {
    vi.useFakeTimers();
    try {
      const baseCtx = Tone.getContext();
      vi.mocked(Tone.getContext).mockReturnValueOnce({
        ...baseCtx,
        state: 'suspended',
      } as never);
      vi.mocked(Tone.getContext).mockReturnValueOnce({
        ...baseCtx,
        state: 'suspended',
      } as never);
      vi.mocked(Tone.start).mockImplementationOnce(() => new Promise<void>(() => {}));

      const player = new AudioPlayer();
      player.setPlaybackEngine('synth');
      const score = scoreOf([new Measure([[quarter(60)]])]);

      const playPromise = player.play(score, 0, false, 100);
      await vi.advanceTimersByTimeAsync(550);
      const duration = await playPromise;

      expect(duration).toBeGreaterThan(0);
      expect(Tone.getTransport().start).toHaveBeenCalled();
      player.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
