import {
  Accidental,
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  PRESET_INSTRUMENTS,
  Part,
  Pitch,
  Score,
  Staff,
  withMixerChannel,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { buildPerformance } from '../../audio/performance/buildPerformance';
import { MIDIExporter, type MidiExportSequence } from '../../src/exporters/MIDIExporter';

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

async function exportSequence(score: Score): Promise<MidiExportSequence> {
  return MIDIExporter.buildSequence(score);
}

describe('MIDI export of the mixer', () => {
  it('writes no controllers for a score nobody has mixed', async () => {
    expect((await exportSequence(makeDuet())).controlChanges).toEqual([]);
  });

  it('writes a fader as CC7, normalised for the MIDI writer', async () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[1].id, { volume: 50 }),
    ) as Score;

    const cc = (await exportSequence(mixed)).controlChanges;

    expect(cc).toHaveLength(1);
    expect(cc[0].controlNumber).toBe(7);
    expect(cc[0].instrument).toBe(1);
    expect(cc[0].controlValue).toBeCloseTo(50 / 127, 4);
  });

  it('writes pan as CC10, hard left reaching the bottom of the range', async () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[0].id, { pan: -100 }),
    ) as Score;

    const cc = (await exportSequence(mixed)).controlChanges;

    expect(cc[0].controlNumber).toBe(10);
    expect(cc[0].controlValue).toBeCloseTo(1 / 127, 4);
  });

  it('centres pan at 64', async () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[0].id, { pan: 50 }),
    ) as Score;

    expect((await exportSequence(mixed)).controlChanges[0].controlValue).toBeCloseTo(96 / 127, 4);
  });

  it('leaves a muted part out of the file entirely', async () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[0].id, { muted: true }),
    ) as Score;

    const sequence = await exportSequence(mixed);

    expect(sequence.notes.every((n) => n.instrument === 1)).toBe(true);
    expect(sequence.notes.length).toBeGreaterThan(0);
    expect(sequence.controlChanges).toEqual([]);
  });

  it('exports divisi voices alongside primary voices', async () => {
    const m = new Measure(
      [[new NoteSet([new Note(Duration.Whole, new Pitch(67, 4, 0, 4))])]],
      { fifths: 0 },
      Clef.Treble,
    ).withDivisi([[new NoteSet([new Note(Duration.Whole, new Pitch(60, 0, 0, 4))])]]);

    const score = new Score('Divisi Strings', 'C', { fifths: 0 }, [
      new Part('Violins', [new Staff(Clef.Treble, [m])], undefined, PRESET_INSTRUMENTS['violin']),
    ]);

    const sequence = await exportSequence(score);
    const pitches = sequence.notes.map((n) => n.pitch).sort((a, b) => a - b);
    expect(pitches).toEqual([60, 67]);
  });

  it('warps note step durations for feathered beams (accel / rit) in MIDI export', async () => {
    const accelNotes = [60, 62, 64, 65].map((midi) =>
      new NoteSet([new Note(Duration.Eighth, new Pitch(midi, 0, 0, 4))])
        .withBeamGroup(1)
        .withBeamFan('accel'),
    );
    const m = new Measure([accelNotes], { fifths: 0 }, Clef.Treble);
    const score = new Score('Feathered MIDI', 'C', { fifths: 0 }, [
      new Part('Flute', [new Staff(Clef.Treble, [m])], undefined, PRESET_INSTRUMENTS['flute']),
    ]);

    const sequence = await exportSequence(score);
    expect(sequence.notes).toHaveLength(4);
    const firstDurSteps = sequence.notes[0].quantizedEndStep - sequence.notes[0].quantizedStartStep;
    const lastDurSteps = sequence.notes[3].quantizedEndStep - sequence.notes[3].quantizedStartStep;
    expect(firstDurSteps).toBeGreaterThan(lastDurSteps);
  });

  it('emits pitch-bend messages for quarter-tone accidentals and whammy-bar contours', async () => {
    const quarterSharpNote = new Note(Duration.Quarter, new Pitch(60, 0, 0, 4)).applyAccidental(
      Accidental.QuarterSharp,
    );
    const diveNote = new Note(Duration.Half, new Pitch(64, 2, 0, 4)).withWhammyBar('dive');
    const m = new Measure(
      [[new NoteSet([quarterSharpNote]), new NoteSet([diveNote])]],
      { fifths: 0 },
      Clef.Treble,
    );
    const score = new Score('Microtones & Whammy', 'C', { fifths: 0 }, [
      new Part(
        'Electric Guitar',
        [new Staff(Clef.Treble, [m])],
        undefined,
        PRESET_INSTRUMENTS['electric-guitar'],
      ),
    ]);

    const sequence = await exportSequence(score);
    const bends = sequence.pitchBends ?? [];
    // Quarter-sharp (+0.5 semitone) emits +2048 pitch bend and resets to 0
    expect(bends.some((b) => b.bend === 2048)).toBe(true);
    // Whammy dive emits negative pitch bends down to -8192
    expect(bends.some((b) => b.bend === -8192)).toBe(true);

    // Also verify buildPerformance produces microtonal MIDI and whammy pitchCurve
    const perf = buildPerformance(score);
    expect(perf.notes).toHaveLength(2);
    expect(perf.notes[0].soundingMidi - Math.floor(perf.notes[0].soundingMidi)).toBeCloseTo(0.5, 2);
    const diveCurve = perf.notes[1].events[0].pitchCurve ?? [];
    expect(diveCurve.length).toBeGreaterThan(1);
    expect(Math.min(...diveCurve.map((p) => p.cents))).toBeLessThanOrEqual(-400);
  });

  it('encodes valid SMF Type 1 binary bytes with header, conductor track, and part tracks', async () => {
    const score = makeDuet();
    const mixed = score.withMixer(
      withMixerChannel(score.mixer, score.parts[1].id, { volume: 50 }),
    ) as Score;

    const bytes = await MIDIExporter.export(mixed);
    // Header "MThd", length 6, format 1, 3 tracks (conductor + Flute + Cello), division 480
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('MThd');
    expect(bytes[7]).toBe(6);
    expect((bytes[8] << 8) | bytes[9]).toBe(1);
    expect((bytes[10] << 8) | bytes[11]).toBe(3);
    expect((bytes[12] << 8) | bytes[13]).toBe(480);

    // Count MTrk headers and verify End-of-Track marker at end
    let mtrkCount = 0;

    for (let i = 14; i <= bytes.length - 4; i++) {
      if (
        bytes[i] === 0x4d &&
        bytes[i + 1] === 0x54 &&
        bytes[i + 2] === 0x72 &&
        bytes[i + 3] === 0x6b
      ) {
        mtrkCount++;
      }
    }
    expect(mtrkCount).toBe(3);
    expect(Array.from(bytes.slice(-3))).toEqual([0xff, 0x2f, 0x00]);
  });
});
