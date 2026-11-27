import { describe, expect, it } from 'vitest';

import { PRESET_INSTRUMENTS } from '../../models/Instrument';
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import {
  Accidental,
  Arpeggio,
  Articulation,
  Clef,
  Duration,
  InstrumentPreset,
  Ornament,
} from '../../models/types';
import { buildPerformance } from './buildPerformance';

// 120 bpm throughout: a crotchet is half a second.
const scoreOf = (voice: NoteSet[], preset: InstrumentPreset = InstrumentPreset.Piano) => {
  const staff = new Staff(Clef.Treble, [new Measure([voice])]);
  const part = new Part('Part', [staff], 'P.', PRESET_INSTRUMENTS[preset]);
  return new Score('Test', 'Me', { fifths: 0 }, [part], 120);
};

const single = (note: Note, preset?: InstrumentPreset) =>
  buildPerformance(scoreOf([new NoteSet([note])], preset)).notes[0];

describe('playback - single-stem tremolo', () => {
  it('counts a measured tremolo from the written value, not a fixed halving', () => {
    const half = single(
      new Note(Duration.Half, new Pitch(60)).withOrnament(Ornament.TremoloMeasured1),
    );
    // One stroke on a minim is quavers: four of them.
    expect(half.events).toHaveLength(4);

    const dotted = single(
      new Note(Duration.Quarter, new Pitch(60), undefined, 1).withOrnament(
        Ornament.TremoloMeasured1,
      ),
    );
    expect(dotted.events).toHaveLength(3);

    const quaver = single(
      new Note(Duration.Eighth, new Pitch(60)).withOrnament(Ornament.TremoloMeasured1),
    );
    // The quaver's own flag counts: one stroke makes semiquavers.
    expect(quaver.events).toHaveLength(2);
  });

  it('plays three strokes on a minim as at least demisemiquavers', () => {
    const note = single(new Note(Duration.Half, new Pitch(60)).withOrnament(Ornament.Tremolo3));
    expect(note.events.length).toBeGreaterThanOrEqual(16);
    expect(note.events.every((e) => e.midi === 60)).toBe(true);
  });

  it('reads one or two strokes without the measured sign as written repeats', () => {
    const note = single(new Note(Duration.Quarter, new Pitch(60)).withOrnament(Ornament.Tremolo1));
    expect(note.events).toHaveLength(2);
  });

  it('plays a bare unmeasured tremolo as a fast repetition rather than one note', () => {
    const note = single(new Note(Duration.Quarter, new Pitch(60)).withOrnament(Ornament.Tremolo));
    expect(note.events.length).toBeGreaterThanOrEqual(8);
  });

  it('counts guitar tremolo picking from the written value', () => {
    const note = single(
      new Note(Duration.Half, new Pitch(52)).withTremoloPicking(1),
      InstrumentPreset.Guitar,
    );
    expect(note.events).toHaveLength(4);
  });
});

describe('playback - two-note tremolo', () => {
  // Written as in MusicXML: each note at the pair's full value, scaled 2:1.
  const pairNote = (midi: number, placement: 'start' | 'stop') =>
    new NoteSet([
      new Note(Duration.Half, new Pitch(midi))
        .withTuplet({ actual: 2, normal: 1, type: placement })
        .withTremoloSpan({ beams: 3, placement }),
    ]);

  it('alternates the two notes across the whole pair', () => {
    const perf = buildPerformance(scoreOf([pairNote(60, 'start'), pairNote(67, 'stop')]));
    const [first, second] = perf.notes;

    expect(first.events.every((e) => e.midi === 60)).toBe(true);
    expect(second.events.every((e) => e.midi === 67)).toBe(true);
    // Two minims-as-one with three beams are sixteen demisemiquavers in all.
    expect(first.events.length + second.events.length).toBeGreaterThanOrEqual(16);
    expect(first.events.length).toBe(second.events.length);

    const all = [...first.events, ...second.events].sort((a, b) => a.startSec - b.startSec);
    all.forEach((e, i) => expect(e.midi).toBe(i % 2 === 0 ? 60 : 67));
    expect(all[0].startSec).toBeCloseTo(0, 3);
    const last = all[all.length - 1];
    expect(last.startSec + last.durationSec).toBeCloseTo(1.0, 2);
  });

  it('keeps each note at its written place for the cursor', () => {
    const perf = buildPerformance(scoreOf([pairNote(60, 'start'), pairNote(67, 'stop')]));
    expect(perf.notes[0].startSec).toBeCloseTo(0, 3);
    expect(perf.notes[1].startSec).toBeCloseTo(0.5, 3);
  });
});

describe('playback - ornaments', () => {
  it('honours an accidental printed over a trill', () => {
    const note = single(
      new Note(Duration.Half, new Pitch(64)).withOrnament(Ornament.Trill).withOrnamentDetails({
        accidentalMarks: [{ accidental: Accidental.Sharp, placement: 'above' }],
      }),
    );
    const pitches = new Set(note.events.map((e) => e.midi));
    expect(pitches).toEqual(new Set([64, 66]));
  });

  it('begins a tremblement from the note above', () => {
    const note = single(new Note(Duration.Half, new Pitch(60)).withOrnament(Ornament.Tremblement));
    expect(note.events[0].midi).toBe(62);
    expect(note.events[note.events.length - 1].midi).toBe(60);
  });

  it('plays a Haydn ornament as a turn begun on the note', () => {
    const note = single(new Note(Duration.Half, new Pitch(60)).withOrnament(Ornament.Haydn));
    expect(note.events.map((e) => e.midi)).toEqual([60, 62, 60, 59, 60]);
  });

  it('slides into a schleifer from two steps below', () => {
    const note = single(new Note(Duration.Half, new Pitch(60)).withOrnament(Ornament.Schleifer));
    expect(note.events.map((e) => e.midi)).toEqual([57, 59, 60]);
  });

  it('plays wind/brass 3-beam tremolo as flutter-tongue modulation and dwells on trill opening note', () => {
    const fluteFlutter = single(
      new Note(Duration.Half, new Pitch(72)).withOrnament(Ornament.Tremolo3),
      InstrumentPreset.Flute,
    );
    expect(fluteFlutter.events).toHaveLength(1);
    expect(fluteFlutter.events[0].vibrato?.rateHz).toBeGreaterThanOrEqual(20);
    expect(fluteFlutter.events[0].vibrato?.amDepth).toBeGreaterThan(0.3);

    const trilled = single(new Note(Duration.Half, new Pitch(60)).withOrnament(Ornament.Trill));
    expect(trilled.events[0].durationSec).toBeGreaterThan(trilled.events[2].durationSec);
  });

  it('terminates long trills with a Nachschlag turn and scales ornament speeds with tempo', () => {
    const longTrill = single(new Note(Duration.Whole, new Pitch(64)).withOrnament(Ornament.Trill));
    const evs = longTrill.events;
    expect(evs.length).toBeGreaterThanOrEqual(12);
    // Concludes with main (64) -> lower neighbor (62) -> main resolution (64)
    expect(evs[evs.length - 3].midi).toBe(64);
    expect(evs[evs.length - 2].midi).toBe(62);
    expect(evs[evs.length - 1].midi).toBe(64);
    // Opening note is weighted more strongly than interior rapid alternations
    expect(evs[0].velocity).toBeGreaterThan(evs[1].velocity);

    // A turn in Adagio (60 BPM) takes longer per ornamental step than in Presto (168 BPM)
    const turnNote = new NoteSet([
      new Note(Duration.Whole, new Pitch(60)).withOrnament(Ornament.Turn),
    ]);
    const adagioScore = new Score(
      'Adagio',
      'Me',
      { fifths: 0 },
      [
        new Part(
          'P',
          [new Staff(Clef.Treble, [new Measure([[turnNote]])])],
          'P.',
          PRESET_INSTRUMENTS[InstrumentPreset.Piano],
        ),
      ],
      60,
    );
    const prestoScore = new Score(
      'Presto',
      'Me',
      { fifths: 0 },
      [
        new Part(
          'P',
          [new Staff(Clef.Treble, [new Measure([[turnNote]])])],
          'P.',
          PRESET_INSTRUMENTS[InstrumentPreset.Piano],
        ),
      ],
      168,
    );
    const adagioTurn = buildPerformance(adagioScore).notes[0].events;
    const prestoTurn = buildPerformance(prestoScore).notes[0].events;
    expect(adagioTurn[0].durationSec).toBeGreaterThan(prestoTurn[0].durationSec * 1.5);
  });
});

describe('playback - articulations', () => {
  it('bends into a scoop and away on a fall or doit', () => {
    const at = (a: Articulation) =>
      single(new Note(Duration.Half, new Pitch(60)).withArticulations([a]), InstrumentPreset.Piano)
        .events[0].pitchCurve!;

    expect(at(Articulation.Scoop)[0].cents).toBeLessThan(0);
    expect(at(Articulation.Plop)[0].cents).toBeGreaterThan(0);
    const end = (a: Articulation) => at(a)[at(a).length - 1].cents;
    expect(end(Articulation.Fall)).toBeLessThan(-300);
    expect(end(Articulation.Doit)).toBeGreaterThan(300);
  });

  it('plays spiccato shorter than an unmarked note', () => {
    const plain = single(new Note(Duration.Quarter, new Pitch(67)), InstrumentPreset.Violin);
    const spicc = single(
      new Note(Duration.Quarter, new Pitch(67)).withArticulations([Articulation.Spiccato]),
      InstrumentPreset.Violin,
    );
    expect(spicc.durationSec).toBeLessThan(plain.durationSec * 0.6);
  });

  it('does not roll a chord under a non-arpeggio bracket', () => {
    const chord = new NoteSet(
      [60, 64, 67].map((m) =>
        new Note(Duration.Half, new Pitch(m)).withArpeggio(Arpeggio.NonArpeggiate),
      ),
    );
    const starts = buildPerformance(scoreOf([chord])).notes.map((n) => n.startSec);
    expect(new Set(starts).size).toBe(1);
  });

  it('prepends muted string scrapes on a guitar rake and softens cue/parenthesized notes', () => {
    const raked = single(
      new Note(Duration.Quarter, new Pitch(64)).withRake(true),
      InstrumentPreset.ElectricGuitar,
    );
    expect(raked.events.length).toBe(3);
    expect(raked.events[0].choke).toBe(true);
    expect(raked.events[1].choke).toBe(true);
    expect(raked.events[2].midi).toBe(64);

    const normalNote = single(new Note(Duration.Quarter, new Pitch(60)), InstrumentPreset.Flute);
    const ghostNote = single(
      new Note(Duration.Quarter, new Pitch(60)).withNoteheadDisplay({ parenthesized: true }),
      InstrumentPreset.Flute,
    );
    const cueStaff = new Staff(Clef.Treble, [
      new Measure([[new NoteSet([new Note(Duration.Quarter, new Pitch(60))])]]),
    ]).withSizeScale(0.75);
    const cueScore = new Score(
      'Cue',
      'Me',
      { fifths: 0 },
      [new Part('Flute', [cueStaff], 'Fl.', PRESET_INSTRUMENTS[InstrumentPreset.Flute])],
      120,
    );
    const cueNote = buildPerformance(cueScore).notes[0];

    expect(cueNote.velocity).toBeLessThan(normalNote.velocity);
    expect(ghostNote.velocity).toBeLessThan(cueNote.velocity);
  });
});
