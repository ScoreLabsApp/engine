import { describe, expect, it } from 'vitest';

import { PRESET_INSTRUMENTS } from '../../src/models/Instrument.js';
import { Measure } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Part } from '../../src/models/Part.js';
import { Pitch } from '../../src/models/Pitch.js';
import { Score } from '../../src/models/Score.js';
import { Staff } from '../../src/models/Staff.js';
import { Clef, Duration } from '../../src/models/types.js';
import {
  DEFAULT_MIXER_CHANNEL,
  isSoloed,
  mixerChannel,
  sanitizeMixer,
  withMixerChannel,
  withMixerMaster,
  withSoloedChannel,
} from '../../src/types/Mixer.js';
import { ReverbLevel } from '../../src/types/ReverbLevel.js';

function makePart(name: string, instrumentKey: string): Part {
  return new Part(
    name,
    [
      new Staff(Clef.Treble, [
        new Measure(
          [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
          { fifths: 0 },
          Clef.Treble,
        ),
      ]),
    ],
    undefined,
    PRESET_INSTRUMENTS[instrumentKey],
  );
}

function makeDuet(): Score {
  return new Score('Duet', 'C', { fifths: 0 }, [
    makePart('Flute', 'flute'),
    makePart('Cello', 'cello'),
  ]);
}

describe('mixer channels', () => {
  it('reads an untouched part back as the defaults', () => {
    expect(mixerChannel({ channels: {} }, 'nobody')).toEqual(DEFAULT_MIXER_CHANNEL);
  });

  it('fills in the fields a stored channel does not mention', () => {
    const mixer = withMixerChannel({ channels: {} }, 'flute', { pan: -40 });

    expect(mixerChannel(mixer, 'flute')).toEqual({ ...DEFAULT_MIXER_CHANNEL, pan: -40 });
  });

  it('drops a strip that has been put back to its defaults', () => {
    const moved = withMixerChannel({ channels: {} }, 'flute', { volume: 40 });
    const restored = withMixerChannel(moved, 'flute', { volume: DEFAULT_MIXER_CHANNEL.volume });

    expect(Object.keys(restored.channels)).toEqual([]);
  });

  it('leaves the other strips alone', () => {
    const mixer = withMixerChannel(
      withMixerChannel({ channels: {} }, 'flute', { volume: 40 }),
      'cello',
      { volume: 60 },
    );

    expect(mixerChannel(mixer, 'flute').volume).toBe(40);
    expect(mixerChannel(mixer, 'cello').volume).toBe(60);
  });
});

describe('mixer solo', () => {
  const parts = ['flute', 'cello', 'horn'];
  const soloed = withSoloedChannel({ channels: {} }, 'flute', parts);

  it('mutes every other part and leaves the soloed one sounding', () => {
    expect(mixerChannel(soloed, 'flute').muted).toBe(false);
    expect(mixerChannel(soloed, 'cello').muted).toBe(true);
    expect(mixerChannel(soloed, 'horn').muted).toBe(true);
  });

  it('unmutes a part that was muted before it was soloed', () => {
    const muted = withMixerChannel({ channels: {} }, 'cello', { muted: true });

    expect(mixerChannel(withSoloedChannel(muted, 'cello', parts), 'cello').muted).toBe(false);
  });

  it('brings the whole score back when the soloed part is soloed again', () => {
    const lifted = withSoloedChannel(soloed, 'flute', parts);

    expect(parts.every((id) => !mixerChannel(lifted, id).muted)).toBe(true);
    expect(lifted.channels).toEqual({});
  });

  it('moves the solo when a different part is soloed', () => {
    const moved = withSoloedChannel(soloed, 'horn', parts);

    expect(mixerChannel(moved, 'horn').muted).toBe(false);
    expect(mixerChannel(moved, 'flute').muted).toBe(true);
  });

  it('reads the button state back off the mutes', () => {
    expect(isSoloed(soloed, 'flute', parts)).toBe(true);
    expect(isSoloed(soloed, 'cello', parts)).toBe(false);
    expect(isSoloed({ channels: {} }, 'flute', parts)).toBe(false);
  });

  it('leaves the other faders alone', () => {
    const mixed = withMixerChannel({ channels: {} }, 'cello', { volume: 40, pan: -20 });
    const after = withSoloedChannel(mixed, 'flute', parts);

    expect(mixerChannel(after, 'cello').volume).toBe(40);
    expect(mixerChannel(after, 'cello').pan).toBe(-20);
  });

  it('is never on for a score with a single part', () => {
    expect(isSoloed({ channels: {} }, 'flute', ['flute'])).toBe(false);
  });
});

describe('mixer persistence', () => {
  it('writes no mixer block for a score nobody has mixed', () => {
    expect(makeDuet().toJSON().mixer).toBeUndefined();
  });

  it('round-trips a mix through JSON', () => {
    const score = makeDuet();
    const fluteId = score.parts[0].id;
    const mixed = score.withMixer(
      withMixerMaster(
        withMixerChannel(score.mixer, fluteId, { volume: 60, pan: -80, reverb: 70 }),
        {
          reverb: ReverbLevel.High,
        },
      ),
    );

    const reloaded = Score.fromJSON(JSON.parse(JSON.stringify(mixed.toJSON())));

    expect(reloaded.mixer.master?.reverb).toBe(ReverbLevel.High);
    expect(mixerChannel(reloaded.mixer, fluteId)).toEqual({
      ...DEFAULT_MIXER_CHANNEL,
      volume: 60,
      pan: -80,
      reverb: 70,
    });
  });

  it('keeps a strip with its part when the score is reordered', () => {
    const score = makeDuet();
    const celloId = score.parts[1].id;
    const mixed = score.withMixer(withMixerChannel(score.mixer, celloId, { volume: 30 }));
    const reordered = mixed.withParts([mixed.parts[1], mixed.parts[0]]);

    expect(reordered.parts[0].id).toBe(celloId);
    expect(mixerChannel(reordered.mixer, celloId).volume).toBe(30);
  });
});

describe('sanitizeMixer', () => {
  it('drops channels naming a part that is no longer in the score', () => {
    const raw = { channels: { gone: { volume: 10 }, here: { volume: 20 } } };

    expect(Object.keys(sanitizeMixer(raw, ['here']).channels)).toEqual(['here']);
  });

  it('clamps faders and pans that are out of range', () => {
    const raw = { channels: { a: { volume: 5000, pan: -900, reverb: 400 } } };
    const clean = sanitizeMixer(raw, ['a']).channels.a;

    expect(clean.volume).toBe(200);
    expect(clean.pan).toBe(-100);
    expect(clean.reverb).toBe(100);
  });

  it('falls back to the defaults for values that are not numbers', () => {
    const raw = { channels: { a: { volume: 'loud', pan: null } } };

    expect(sanitizeMixer(raw, ['a']).channels.a).toEqual(DEFAULT_MIXER_CHANNEL);
  });

  it('replaces an unknown reverb level rather than trusting it', () => {
    const raw = { master: { volume: 100, reverb: 'cathedral' }, channels: {} };

    expect(sanitizeMixer(raw, []).master?.reverb).toBe(ReverbLevel.Medium);
  });

  it('treats a missing or malformed mixer as an empty one', () => {
    expect(sanitizeMixer(undefined, [])).toEqual({ channels: {} });
    expect(sanitizeMixer('nonsense', [])).toEqual({ channels: {} });
  });
});
