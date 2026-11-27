import { describe, expect, it } from 'vitest';

import { PRESET_INSTRUMENTS } from '../../models/Instrument';
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Articulation, Clef, Duration, InstrumentPreset, Ornament } from '../../models/types';
import { buildPerformance } from './buildPerformance';

const kit = (measures: Measure[]) =>
  new Score(
    'Kit',
    'me',
    { fifths: 0 },
    [
      new Part(
        'Drums',
        [new Staff(Clef.Percussion, measures)],
        'Dr.',
        PRESET_INSTRUMENTS[InstrumentPreset.Drums],
      ),
    ],
    120,
  );

const hit = (midi = 72, duration = Duration.Quarter) =>
  new NoteSet([new Note(duration, new Pitch(midi))]);

describe('percussion - rolls', () => {
  it('expands a measured tremolo into exactly its written subdivisions', () => {
    const rolled = new NoteSet([
      new Note(Duration.Quarter, new Pitch(72)).withOrnament(Ornament.TremoloMeasured2),
    ]);
    const { notes } = buildPerformance(kit([new Measure([[rolled]])]));

    // Two slashes quarter the written value.
    expect(notes[0].events).toHaveLength(4);
  });

  it('expands an unmeasured tremolo into a dense buzz roll', () => {
    const rolled = new NoteSet([
      new Note(Duration.Half, new Pitch(72)).withOrnament(Ornament.Tremolo),
    ]);
    const { notes } = buildPerformance(kit([new Measure([[rolled, hit()]])]));

    // A half note at 120bpm is a second; a buzz fits far more than a subdivision would.
    expect(notes[0].events.length).toBeGreaterThan(20);
  });

  it('accents the first stroke of a roll and lightens the rest', () => {
    const rolled = new NoteSet([
      new Note(Duration.Half, new Pitch(72)).withOrnament(Ornament.Tremolo),
    ]);
    const { notes } = buildPerformance(kit([new Measure([[rolled, hit()]])]));
    const events = notes[0].events;

    expect(events[0].velocity).toBeGreaterThan(events[1].velocity);
    expect(events[2].velocity).toBeLessThan(events[0].velocity);
  });
});

describe('percussion - flams', () => {
  // A flam is two hands landing together. Its spacing is a property of the
  // player, not of the tempo, so it must not stretch when the music slows down.
  it('spaces a flam the same at any tempo', () => {
    const build = (bpm: number) => {
      const grace = new NoteSet([new Note(Duration.Eighth, new Pitch(72))]).withIsGrace(true);
      const score = new Score(
        'Kit',
        'me',
        { fifths: 0 },
        [
          new Part(
            'Drums',
            [new Staff(Clef.Percussion, [new Measure([[grace, hit()]])])],
            'Dr.',
            PRESET_INSTRUMENTS[InstrumentPreset.Drums],
          ),
        ],
        bpm,
      );
      const { notes } = buildPerformance(score);
      return notes[1].startSec - notes[0].startSec;
    };

    expect(build(60)).toBeCloseTo(build(180), 3);
  });

  it('plays the grace stroke more quietly than the note it leads into', () => {
    const grace = new NoteSet([new Note(Duration.Eighth, new Pitch(72))]).withIsGrace(true);
    const { notes } = buildPerformance(kit([new Measure([[grace, hit()]])]));

    expect(notes[0].velocity).toBeLessThan(notes[1].velocity);
  });
});

describe('percussion - dynamics and technique', () => {
  it('plays a cue-sized note as a ghost stroke', () => {
    const ghost = new NoteSet([new Note(Duration.Quarter, new Pitch(72))]).withCue(true);
    const plain = hit();
    const { notes } = buildPerformance(kit([new Measure([[ghost, plain]])]));

    expect(notes[0].events[0].velocity).toBeLessThan(notes[1].events[0].velocity * 0.5);
  });

  it('chokes a cymbal marked staccato', () => {
    const choked = hit(81).withArticulation(Articulation.Staccatissimo);
    const { notes } = buildPerformance(kit([new Measure([[choked]])]));

    expect(notes[0].events[0].choke).toBe(true);
  });

  it('leaves an ordinary hit unchoked and unornamented', () => {
    const { notes } = buildPerformance(kit([new Measure([[hit()]])]));

    expect(notes[0].events).toHaveLength(1);
    expect(notes[0].events[0].choke).toBeUndefined();
    expect(notes[0].events[0].vibrato).toBeUndefined();
  });
});
