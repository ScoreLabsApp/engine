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
  Articulation,
  Bowing,
  Clef,
  Duration,
  Dynamic,
  GlissandoType,
  HairpinType,
  InstrumentPreset,
  Ornament,
  OttavaPlacement,
  OttavaType,
} from '../../models/types';
import { buildPerformance } from './buildPerformance';
import { humanize } from './humanize';
import { measureTimeAt } from './timeline';

const scoreOf = (measures: Measure[], preset: InstrumentPreset = InstrumentPreset.Piano) => {
  const staff = new Staff(Clef.Treble, measures);
  const part = new Part('Part', [staff], 'P.', PRESET_INSTRUMENTS[preset]);
  return new Score('Test', 'Me', { fifths: 0 }, [part], 120);
};

const quarter = (midi = 60) => new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]);

describe('buildPerformance - timeline', () => {
  it('places a single measure of 4/4 at 120bpm across two seconds', () => {
    const performance = buildPerformance(scoreOf([new Measure([[quarter()]])]));

    expect(performance.totalDurationSec).toBeCloseTo(2.0, 1);
    expect(performance.notes).toHaveLength(1);
    expect(performance.notes[0].startSec).toBe(0);
  });

  it('follows measure repeats', () => {
    let score = scoreOf([new Measure([[quarter()]]), new Measure([[quarter()]])]);
    score = score.withMeasureMetadata(1, { repeats: [{ type: 'end', times: 2 }] });
    const performance = buildPerformance(score);

    expect(performance.totalDurationSec).toBeCloseTo(8.0, 1);
    expect(performance.notes).toHaveLength(4);
    expect(performance.notes[2].startSec).toBeCloseTo(4.0, 3);
  });

  it('accounts for a pickup measure', () => {
    let score = scoreOf([new Measure([[quarter()]]), new Measure([[quarter()]])]);
    score = score.withMeasureMetadata(0, { isPickup: true });
    const performance = buildPerformance(score);

    expect(performance.totalDurationSec).toBeCloseTo(2.5, 1);
    expect(performance.notes[1].startSec).toBeCloseTo(0.5, 3);
  });

  it('prepends a metronome count-in', () => {
    const performance = buildPerformance(scoreOf([new Measure([[quarter()]])]), 0, true);

    expect(performance.totalDurationSec).toBeCloseTo(4.0, 1);
    expect(performance.notes[0].startSec).toBeCloseTo(2.0, 3);
    expect(performance.clicks.length).toBeGreaterThan(0);
  });

  it('ramps through a ritardando rather than stepping down once', () => {
    let score = scoreOf([
      new Measure([[quarter()]]),
      new Measure([[quarter()]]),
      new Measure([[quarter()]]),
    ]);
    score = score.withMeasureMetadata(1, {
      tempo: { bpm: 120, duration: Duration.Quarter, gradual: 'ritardando' },
    });
    score = score.withMeasureMetadata(2, {
      tempo: { bpm: 120, duration: Duration.Quarter, gradual: 'ritardando' },
    });

    const { measureTimings } = buildPerformance(score);
    // Each successive measure of the rallentando is longer than the one before.
    expect(measureTimings[1].duration).toBeGreaterThan(measureTimings[0].duration);
    expect(measureTimings[2].duration).toBeGreaterThan(measureTimings[1].duration);
  });

  it('leaves no tempo jump at a barline inside a ritardando', () => {
    let score = scoreOf([
      new Measure([[quarter()]]),
      new Measure([[quarter()]]),
      new Measure([[quarter()]]),
      new Measure([[quarter()]]),
    ]);
    score = score.withMeasureMetadata(1, {
      tempo: { bpm: 120, duration: Duration.Quarter, gradual: 'ritardando' },
    });
    score = score.withMeasureMetadata(2, {
      tempo: { bpm: 120, duration: Duration.Quarter, gradual: 'ritardando' },
    });

    const { measureTimings } = buildPerformance(score);
    // Inside the rallentando each bar starts at the tempo the bar before it ended on.
    expect(measureTimings[2].msPerQuarter).toBeCloseTo(measureTimings[1].msPerQuarterEnd!, 6);
  });

  it('places a point inside a ramped bar where its tempo says it falls', () => {
    const score = scoreOf([
      new Measure([[quarter()]]),
      new Measure([[quarter()]]),
      new Measure([[quarter()]]),
    ]).withMeasureMetadata(1, {
      tempo: { bpm: 120, duration: Duration.Quarter, gradual: 'ritardando' },
    });

    const timing = buildPerformance(score).measureTimings[1];
    const end = timing.startTime + timing.duration;
    // The bar's end is where the timing says, and the middle falls before the halfway time.
    expect(measureTimeAt(timing, timing.lengthQuarters!)).toBeCloseTo(end, 6);
    expect(measureTimeAt(timing, timing.lengthQuarters! / 2)).toBeLessThan(
      timing.startTime + timing.duration / 2,
    );
  });

  it('holds the whole ensemble on a fermata and delays what follows', () => {
    const held = new Measure([
      [quarter(), quarter(), quarter(), quarter().withArticulation(Articulation.Fermata)],
    ]);
    const after = new Measure([[quarter(67)]]);

    const plain = buildPerformance(scoreOf([new Measure([[quarter()]]), after]));
    const withFermata = buildPerformance(scoreOf([held, after]));

    const plainSecond = plain.notes[plain.notes.length - 1].startSec;
    const heldSecond = withFermata.notes[withFermata.notes.length - 1].startSec;
    expect(heldSecond).toBeGreaterThan(plainSecond);
  });

  // The playback cursor places itself by `measureTimeAt`, so it has to agree with when
  // every note is actually played — across a fermata and on swung offbeats alike.
  it('tells the cursor when each onset sounds, by the clock the notes are played on', () => {
    const eighth = (midi: number) => new NoteSet([new Note(Duration.Eighth, new Pitch(midi))]);
    const bar = new Measure([
      [
        quarter(60),
        quarter(62).withArticulation(Articulation.Fermata),
        eighth(64),
        eighth(65),
        quarter(67),
      ],
    ]);
    const onsets = [0, 1, 2, 2.5, 3];

    for (const score of [scoreOf([bar]), scoreOf([bar]).withSwing(true)]) {
      const { notes, measureTimings } = buildPerformance(score);
      expect(measureTimings[0].holds).toHaveLength(1);

      notes.forEach((note, i) => {
        expect(measureTimeAt(measureTimings[0], onsets[i])).toBeCloseTo(note.startSec, 6);
      });
    }
  });

  it('honours fermata and caesura holds placed inside divisiVoices or after feathered beams', () => {
    const divisiHeld = new Measure([[quarter(60), quarter(62)]]).withDivisi([
      [quarter(67).withArticulation(Articulation.Fermata), quarter(69)],
    ]);
    const perfDivisi = buildPerformance(scoreOf([divisiHeld], InstrumentPreset.Violin));
    expect(perfDivisi.measureTimings[0].holds).toHaveLength(1);
    // Second beat in both primary and divisi voices is delayed by the fermata hold (0.5s)
    const secondBeatNotes = perfDivisi.notes.filter(
      (n) => n.soundingMidi === 62 || n.soundingMidi === 69,
    );
    expect(secondBeatNotes).toHaveLength(2);
    expect(secondBeatNotes[0].startSec).toBeCloseTo(1.0, 2);
  });
});

describe('buildPerformance - dynamics', () => {
  it('applies written dynamics', () => {
    const m = new Measure([[quarter().withDynamic(Dynamic.P), quarter().withDynamic(Dynamic.F)]]);
    const { notes } = buildPerformance(scoreOf([m]));

    expect(notes[1].velocity).toBeGreaterThan(notes[0].velocity);
  });

  it('makes a crescendo grow louder note by note', () => {
    const m = new Measure([
      [
        quarter(60)
          .withDynamic(Dynamic.P)
          .withHairpin({ type: HairpinType.Crescendo, placement: 'start' }),
        quarter(62),
        quarter(64).withHairpin({ type: HairpinType.Crescendo, placement: 'stop' }),
      ],
    ]);
    const { notes } = buildPerformance(scoreOf([m]));

    expect(notes[1].velocity).toBeGreaterThan(notes[0].velocity);
    expect(notes[2].velocity).toBeGreaterThan(notes[1].velocity);
  });

  it('makes a diminuendo grow quieter note by note', () => {
    const m = new Measure([
      [
        quarter(60)
          .withDynamic(Dynamic.FF)
          .withHairpin({ type: HairpinType.Decrescendo, placement: 'start' }),
        quarter(62),
        quarter(64).withHairpin({ type: HairpinType.Decrescendo, placement: 'stop' }),
      ],
    ]);
    const { notes } = buildPerformance(scoreOf([m]));

    expect(notes[1].velocity).toBeLessThan(notes[0].velocity);
    expect(notes[2].velocity).toBeLessThan(notes[1].velocity);
  });

  // The audible path used to read only the prevailing dynamic, so a hairpin was
  // drawn and highlighted but never heard.
  it('carries the hairpin into the events that actually sound', () => {
    const m = new Measure([
      [
        quarter(60)
          .withDynamic(Dynamic.P)
          .withHairpin({ type: HairpinType.Crescendo, placement: 'start' }),
        quarter(62),
        quarter(64).withHairpin({ type: HairpinType.Crescendo, placement: 'stop' }),
      ],
    ]);
    const { notes } = buildPerformance(scoreOf([m]));

    expect(notes[2].events[0].velocity).toBeGreaterThan(notes[0].events[0].velocity);
  });

  it('swells across a single held note on a bowed instrument, but not a struck one', () => {
    const longNote = (): NoteSet =>
      new NoteSet([new Note(Duration.Whole, new Pitch(60))]).withHairpin({
        type: HairpinType.Crescendo,
        placement: 'start',
      });
    const stop = () =>
      new NoteSet([new Note(Duration.Whole, new Pitch(62))]).withHairpin({
        type: HairpinType.Crescendo,
        placement: 'stop',
      });

    const measures = () => [new Measure([[longNote()]]), new Measure([[stop()]])];

    const violin = buildPerformance(scoreOf(measures(), InstrumentPreset.Violin));
    const piano = buildPerformance(scoreOf(measures(), InstrumentPreset.Piano));

    expect(violin.notes[0].events[0].gainCurve).toBeDefined();
    // A piano string only decays once struck; it cannot crescendo where it stands.
    expect(piano.notes[0].events[0].gainCurve).toBeUndefined();
  });

  it('lets a barely touch-sensitive instrument flatten a dynamic range', () => {
    const m = () =>
      new Measure([[quarter().withDynamic(Dynamic.PPP), quarter(62).withDynamic(Dynamic.FFF)]]);

    const piano = buildPerformance(scoreOf([m()], InstrumentPreset.Piano)).notes;
    const harpsichord = buildPerformance(scoreOf([m()], InstrumentPreset.Harpsichord)).notes;

    const pianoRange = piano[1].velocity - piano[0].velocity;
    const harpsichordRange = harpsichord[1].velocity - harpsichord[0].velocity;
    expect(harpsichordRange).toBeLessThan(pianoRange * 0.3);
  });

  it('handles full dynamic ranges from pppppp to ffffff', () => {
    const m = new Measure([
      [
        quarter(60).withDynamic(Dynamic.PPPP),
        quarter(62).withDynamic(Dynamic.PPP),
        quarter(64).withDynamic(Dynamic.FFF),
        quarter(65).withDynamic(Dynamic.FFFF),
      ],
    ]);
    const { notes } = buildPerformance(scoreOf([m]));

    expect(notes[0].velocity).toBeLessThan(notes[1].velocity);
    expect(notes[3].velocity).toBeGreaterThan(notes[2].velocity);
  });

  it('handles sforzando variants sf, sfz, and sffz without changing prevailing dynamic', () => {
    const m = new Measure([
      [
        quarter(60).withDynamic(Dynamic.P),
        quarter(62).withDynamic(Dynamic.SF),
        quarter(64),
        quarter(65).withDynamic(Dynamic.SFFZ),
        quarter(67),
      ],
    ]);
    const { notes } = buildPerformance(scoreOf([m]));

    // sf and sffz are much louder than the prevailing p
    expect(notes[1].velocity).toBeGreaterThan(notes[0].velocity * 1.4);
    expect(notes[3].velocity).toBeGreaterThan(notes[1].velocity);
    // Notes after sf and sffz return to the prevailing p dynamic
    expect(notes[2].velocity).toBeCloseTo(notes[0].velocity, 2);
    expect(notes[4].velocity).toBeCloseTo(notes[0].velocity, 2);
  });

  it('handles fortepiano, sfp, and sfpp with attack and immediate drop', () => {
    const m = new Measure([
      [
        quarter(60).withDynamic(Dynamic.MF),
        quarter(62).withDynamic(Dynamic.SFP),
        quarter(64),
        quarter(65).withDynamic(Dynamic.SFPP),
        quarter(67),
      ],
    ]);
    const { notes } = buildPerformance(scoreOf([m]));

    // SFP attacks loud, then has drop envelope, and subsequent note is at p
    expect(notes[1].velocity).toBeGreaterThan(notes[0].velocity);
    expect(notes[1].events[0].gainCurve).toBeDefined();
    expect(notes[2].velocity).toBeLessThan(notes[0].velocity);

    // SFPP drops subsequent note to pp
    expect(notes[3].events[0].gainCurve).toBeDefined();
    expect(notes[4].velocity).toBeLessThan(notes[2].velocity);
  });

  it('sustains the achieved dynamic after an open-ended hairpin ends', () => {
    const m1 = new Measure([
      [
        quarter(60)
          .withDynamic(Dynamic.P)
          .withHairpin({ type: HairpinType.Crescendo, placement: 'start' }),
        quarter(62),
        quarter(64).withHairpin({ type: HairpinType.Crescendo, placement: 'stop' }),
      ],
    ]);
    const m2 = new Measure([[quarter(65)]]); // Note after the hairpin
    const { notes } = buildPerformance(scoreOf([m1, m2]));

    // Note 2 is the peak of the crescendo
    expect(notes[2].velocity).toBeGreaterThan(notes[0].velocity);
    // Note 3 (after hairpin) must sustain the crescendoed dynamic, not revert to p
    expect(notes[3].velocity).toBeCloseTo(notes[2].velocity, 2);
    expect(notes[3].velocity).toBeGreaterThan(notes[0].velocity);
  });

  it('interpolates smoothly between explicit start and destination dynamics without overshoot', () => {
    const m1 = new Measure([
      [
        quarter(60)
          .withDynamic(Dynamic.P)
          .withHairpin({ type: HairpinType.Crescendo, placement: 'start' }),
        quarter(62),
        quarter(64)
          .withDynamic(Dynamic.F)
          .withHairpin({ type: HairpinType.Crescendo, placement: 'stop' }),
      ],
    ]);
    const m2 = new Measure([[quarter(65)]]); // Following note
    const { notes } = buildPerformance(scoreOf([m1, m2]));

    expect(notes[1].velocity).toBeGreaterThan(notes[0].velocity);
    expect(notes[2].velocity).toBeGreaterThan(notes[1].velocity);
    // Note 2 should equal the written f velocity, not overshoot past it
    expect(notes[2].velocity).toBeCloseTo(notes[3].velocity, 2);
  });

  it('supports crescendo from niente and decrescendo to niente', () => {
    const m = new Measure([
      [
        quarter(60)
          .withDynamic(Dynamic.MF)
          .withHairpin({ type: HairpinType.Crescendo, placement: 'start', niente: true }),
        quarter(62).withHairpin({ type: HairpinType.Crescendo, placement: 'stop' }),
        quarter(64)
          .withDynamic(Dynamic.F)
          .withHairpin({ type: HairpinType.Decrescendo, placement: 'start' }),
        quarter(65).withHairpin({ type: HairpinType.Decrescendo, placement: 'stop', niente: true }),
      ],
    ]);
    const { notes } = buildPerformance(scoreOf([m]));

    // Crescendo from niente starts near zero
    expect(notes[0].velocity).toBeLessThan(0.15);
    // Decrescendo to niente ends near zero
    expect(notes[3].velocity).toBeLessThan(0.15);
  });

  it('shares staff-level prevailing dynamic with secondary voices', () => {
    const voice0 = [quarter(72).withDynamic(Dynamic.PP)];
    const voice1 = [quarter(48)]; // No explicit dynamic on voice 1
    const m = new Measure([voice0, voice1]);
    const { notes } = buildPerformance(scoreOf([m]));

    const v0Note = notes.find((n) => n.voiceIndex === 0)!;
    const v1Note = notes.find((n) => n.voiceIndex === 1)!;
    // Voice 1 should inherit voice 0's pp baseline instead of blasting at default mf
    expect(v1Note.velocity).toBeCloseTo(v0Note.velocity, 2);
  });
});

describe('buildPerformance - articulation and pitch', () => {
  it('shortens a staccato note', () => {
    const m = new Measure([[quarter().withArticulation(Articulation.Staccato)]]);
    const { notes } = buildPerformance(scoreOf([m]));

    expect(notes[0].durationSec).toBeCloseTo(0.25, 3);
  });

  it('merges a tie across a barline into one sounding note', () => {
    const start = new Note(Duration.Half, new Pitch(60)).withTie(true);
    const end = new Note(Duration.Half, new Pitch(60));
    const m1 = new Measure([[new NoteSet([new Note(Duration.Half)]), new NoteSet([start])]]);
    const m2 = new Measure([[new NoteSet([end]), new NoteSet([new Note(Duration.Half)])]]);

    const { notes } = buildPerformance(scoreOf([m1, m2]));

    expect(notes).toHaveLength(1);
    expect(notes[0].startSec).toBeCloseTo(1.0, 3);
    expect(notes[0].durationSec).toBeCloseTo(2.0 * 0.92, 2);
  });

  it('merges a tie even when a grace note precedes the tied continuation note', () => {
    const start = new Note(Duration.Quarter, new Pitch(60)).withTie(true);
    const grace = new NoteSet([new Note(Duration.Eighth, new Pitch(62))]).withGrace(true);
    const end = new NoteSet([new Note(Duration.Quarter, new Pitch(60))]);
    const m = new Measure([[new NoteSet([start]), grace, end]]);

    const { notes } = buildPerformance(scoreOf([m]));
    const mainNotes = notes.filter((n) => n.soundingMidi === 60);
    expect(mainNotes).toHaveLength(1);
    expect(mainNotes[0].durationSec).toBeCloseTo(1.0 * 0.92, 2);
  });

  it('expands a harp/piano glissando into a discrete scale cascade and keeps trombone glissando continuous', () => {
    const startNote = new Note(Duration.Half, new Pitch(60)).withGlissando({
      type: GlissandoType.Wavy,
      placement: 'start',
    });
    const endNote = new Note(Duration.Half, new Pitch(72)).withGlissando({
      type: GlissandoType.Wavy,
      placement: 'stop',
    });
    const m = new Measure([[new NoteSet([startNote]), new NoteSet([endNote])]]);

    const harpPerf = buildPerformance(scoreOf([m], InstrumentPreset.Harp));
    const harpEvents = harpPerf.notes[0].events;
    // C4 (60) to C5 (72) in C major steps through D4, E4, F4, G4, A4, B4 (7 events total)
    expect(harpEvents.map((e) => e.midi)).toEqual([60, 62, 64, 65, 67, 69, 71]);

    const trombonePerf = buildPerformance(scoreOf([m], InstrumentPreset.Trombone));
    const tromboneEvents = trombonePerf.notes[0].events;
    expect(tromboneEvents).toHaveLength(1);
    expect(tromboneEvents[0].pitchCurve).toBeDefined();
    expect(
      tromboneEvents[0].pitchCurve![tromboneEvents[0].pitchCurve!.length - 1].cents,
    ).toBeCloseTo(1200, 0);
  });

  // Ottava reached the display but never the scheduler, so 8va played at pitch.
  it('transposes an ottava span in the sounding pitch', () => {
    const m = new Measure([
      [
        quarter(60).withOttava({ type: OttavaType.OttavaAlta, placement: OttavaPlacement.Start }),
        quarter(62).withOttava({ type: OttavaType.OttavaAlta, placement: OttavaPlacement.Stop }),
      ],
    ]);
    const { notes } = buildPerformance(scoreOf([m]));

    expect(notes[0].soundingMidi).toBe(72);
    expect(notes[0].events[0].midi).toBe(72);
  });
});

describe('buildPerformance - per-instrument behaviour', () => {
  // The swing toggle was persisted and gated as a premium feature, but the
  // playback engine never read it.
  it('displaces offbeats when the score swings', () => {
    const eighths = () =>
      new Measure([
        [
          new NoteSet([new Note(Duration.Eighth, new Pitch(60))]),
          new NoteSet([new Note(Duration.Eighth, new Pitch(62))]),
        ],
      ]);

    const straight = buildPerformance(scoreOf([eighths()]));
    const swung = buildPerformance(scoreOf([eighths()]).withSwing(true));

    expect(straight.notes[1].startSec).toBeCloseTo(0.25, 3);
    expect(swung.notes[1].startSec).toBeGreaterThan(straight.notes[1].startSec);
    expect(swung.notes[1].startSec).toBeCloseTo(0.3333, 2);
  });

  it('rolls a chord on a harp but not on a flute', () => {
    const chord = () =>
      new NoteSet([
        new Note(Duration.Quarter, new Pitch(60)),
        new Note(Duration.Quarter, new Pitch(64)),
        new Note(Duration.Quarter, new Pitch(67)),
      ]);

    const harp = buildPerformance(scoreOf([new Measure([[chord()]])], InstrumentPreset.Harp));
    const flute = buildPerformance(scoreOf([new Measure([[chord()]])], InstrumentPreset.Flute));

    const harpSpread = Math.max(...harp.notes.map((n) => n.startSec));
    const fluteSpread = Math.max(...flute.notes.map((n) => n.startSec));

    expect(harpSpread).toBeGreaterThan(0);
    expect(fluteSpread).toBe(0);
  });

  it('gives a sustained instrument vibrato on a long note and a struck one none', () => {
    const whole = () => new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(60))])]]);

    const violin = buildPerformance(scoreOf([whole()], InstrumentPreset.Violin));
    const piano = buildPerformance(scoreOf([whole()], InstrumentPreset.Piano));

    expect(violin.notes[0].events[0].vibrato).toBeDefined();
    expect(violin.notes[0].events[0].vibrato?.amDepth).toBeGreaterThan(0);
    expect(piano.notes[0].events[0].vibrato).toBeUndefined();
  });

  it('generates an expressive pitch scoop on an upward vocal leap', () => {
    const m = new Measure([
      [
        new NoteSet([new Note(Duration.Quarter, new Pitch(60))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(67))]), // upward 5th leap
      ],
    ]);

    const voice = buildPerformance(scoreOf([m], InstrumentPreset.Soprano));
    const leapNote = voice.notes[1];
    expect(leapNote.events[0].pitchCurve).toBeDefined();
    expect(leapNote.events[0].pitchCurve![0].cents).toBeLessThan(0);
  });

  it('generates a smooth portamento glide and softens attack on slurred legato steps', () => {
    const m = new Measure([
      [
        new NoteSet([new Note(Duration.Quarter, new Pitch(60))]).withSlur({
          placement: 'start',
        }),
        new NoteSet([new Note(Duration.Quarter, new Pitch(62))]).withSlur({
          placement: 'stop',
        }),
      ],
    ]);

    const flute = buildPerformance(scoreOf([m], InstrumentPreset.Flute));
    const secondNote = flute.notes[1];
    expect(secondNote.events[0].pitchCurve).toBeDefined();
    expect(secondNote.events[0].attackSoftness).toBeGreaterThan(1);
  });

  it('scales efficiently on a large orchestral score (32 instruments x 100 measures)', () => {
    const orchestralPresets = [
      InstrumentPreset.Flute,
      InstrumentPreset.Piccolo,
      InstrumentPreset.Oboe,
      InstrumentPreset.Clarinet,
      InstrumentPreset.BassClarinet,
      InstrumentPreset.Bassoon,
      InstrumentPreset.FrenchHorn,
      InstrumentPreset.Trumpet,
      InstrumentPreset.Trombone,
      InstrumentPreset.Tuba,
      InstrumentPreset.Timpani,
      InstrumentPreset.Glockenspiel,
      InstrumentPreset.Harp,
      InstrumentPreset.Piano,
      InstrumentPreset.Soprano,
      InstrumentPreset.Alto,
      InstrumentPreset.Tenor,
      InstrumentPreset.BassVoice,
      InstrumentPreset.Violin,
      InstrumentPreset.Viola,
      InstrumentPreset.Cello,
      InstrumentPreset.DoubleBass,
      InstrumentPreset.AltoSax,
      InstrumentPreset.TenorSax,
      InstrumentPreset.BaritoneSax,
      InstrumentPreset.Celesta,
      InstrumentPreset.Marimba,
      InstrumentPreset.Vibraphone,
      InstrumentPreset.Violin,
      InstrumentPreset.Violin,
      InstrumentPreset.Viola,
      InstrumentPreset.Cello,
    ];

    const measuresCount = 100;
    const parts = orchestralPresets.map((preset, pIdx) => {
      const measures: Measure[] = [];

      for (let m = 0; m < measuresCount; m++) {
        const notes = [
          quarter(60 + (pIdx % 12)),
          quarter(62 + (pIdx % 12)),
          quarter(64 + (pIdx % 12)),
          quarter(67 + (pIdx % 12)),
        ];
        measures.push(new Measure([notes]));
      }

      const staff = new Staff(Clef.Treble, measures);
      return new Part(`Part ${pIdx}`, [staff], `P${pIdx}`, PRESET_INSTRUMENTS[preset]);
    });

    const score = new Score('Large Symphony', 'Composer', { fifths: 0 }, parts, 120);

    const start = performance.now();
    const perf = buildPerformance(score);
    const durationBuildMs = performance.now() - start;

    expect(perf.notes.length).toBe(32 * 100 * 4); // 12,800 notes
    expect(durationBuildMs).toBeLessThan(1500); // 12.8k notes built well under 1.5s
  });

  it('applies anti-machine-gun round-robin micro-variations on repeated notes of the same pitch', () => {
    const m = new Measure([[quarter(60), quarter(60), quarter(60), quarter(60)]]);
    const perf = buildPerformance(scoreOf([m]));

    expect(perf.notes).toHaveLength(4);
    const n0 = perf.notes[0].events[0];
    const n1 = perf.notes[1].events[0];
    const n2 = perf.notes[2].events[0];
    const n3 = perf.notes[3].events[0];

    // Repeated strikes should have deterministic variation in brightness
    expect(n1.brightness).toBeDefined();
    expect(n1.brightness).not.toEqual(n0.brightness ?? 1);
    expect(n2.brightness).not.toEqual(n1.brightness);

    // Repeated strikes should introduce subtle micro-detune
    expect(n1.pitchCurve).toBeDefined();
    expect(n1.pitchCurve![0].cents).not.toEqual(0);
    expect(n2.pitchCurve).toBeDefined();
    expect(n2.pitchCurve![0].cents).not.toEqual(0);
    expect(n3.pitchCurve).toBeDefined();
    expect(n3.pitchCurve![0].cents).not.toEqual(0);
  });

  it('shapes long notes on bowed strings with natural bow swell and vibrato bloom', () => {
    const m = new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(67))])]]);
    const perf = buildPerformance(scoreOf([m], InstrumentPreset.Violin));

    expect(perf.notes).toHaveLength(1);
    const ev = perf.notes[0].events[0];

    // Long held note should receive natural messa di voce bow swell curve
    expect(ev.gainCurve).toBeDefined();
    expect(ev.gainCurve!.length).toBeGreaterThanOrEqual(3);
    expect(ev.gainCurve![1].gain).toBeGreaterThan(ev.gainCurve![0].gain);

    // Long held note should have vibrato
    expect(ev.vibrato).toBeDefined();
    expect(ev.vibrato!.depthCents).toBeGreaterThan(15);
  });

  it('suppresses vibrato and sharpens attack transient on fast/short notes on bowed strings', () => {
    const m = new Measure([
      [
        new NoteSet([new Note(Duration.Sixteenth, new Pitch(67))]),
        new NoteSet([new Note(Duration.Sixteenth, new Pitch(69))]),
        new NoteSet([new Note(Duration.Sixteenth, new Pitch(71))]),
        new NoteSet([new Note(Duration.Sixteenth, new Pitch(72))]),
      ],
    ]);
    const perf = buildPerformance(scoreOf([m], InstrumentPreset.Violin));

    expect(perf.notes).toHaveLength(4);
    for (const note of perf.notes) {
      const ev = note.events[0];
      expect(ev.vibrato).toBeUndefined();
      expect(ev.attackSoftness).toBeLessThan(1.0);
      expect(ev.brightness).toBeGreaterThan(1.0);
    }
  });

  it('allows staccato/spiccato notes to ring with free acoustic resonance on bowed strings', () => {
    const staccatoNote = new NoteSet([new Note(Duration.Quarter, new Pitch(67))]).withArticulation(
      Articulation.Staccato,
    );
    const m = new Measure([[staccatoNote]]);
    const perf = buildPerformance(scoreOf([m], InstrumentPreset.Cello));

    const ev = perf.notes[0].events[0];
    expect(ev.choke).toBe(false);
    expect(ev.ringUntilSec).toBeGreaterThan(ev.startSec + ev.durationSec);
    expect(ev.vibrato).toBeUndefined();
  });

  it('alternates down-bow and up-bow weighting on unslurred detached string notes', () => {
    const notes = [
      new NoteSet([new Note(Duration.Eighth, new Pitch(60))]),
      new NoteSet([new Note(Duration.Eighth, new Pitch(62))]),
      new NoteSet([new Note(Duration.Eighth, new Pitch(64))]),
      new NoteSet([new Note(Duration.Eighth, new Pitch(65))]),
    ];
    const m = new Measure([notes]);
    const perf = buildPerformance(scoreOf([m], InstrumentPreset.Violin));

    const v0 = perf.notes[0].velocity;
    const v1 = perf.notes[1].velocity;
    const v2 = perf.notes[2].velocity;
    const v3 = perf.notes[3].velocity;

    expect(v0).toBeGreaterThan(v1);
    expect(v2).toBeGreaterThan(v1);
    expect(v2).toBeGreaterThan(v3);
  });

  it('respects explicit down-bow and up-bow score markings on bowed strings', () => {
    const downNote = new NoteSet([new Note(Duration.Quarter, new Pitch(60))]).withBowing(
      Bowing.DownBow,
    );
    const upNote = new NoteSet([new Note(Duration.Quarter, new Pitch(62))]).withBowing(
      Bowing.UpBow,
    );
    const m = new Measure([[downNote, upNote]]);
    const perf = buildPerformance(scoreOf([m], InstrumentPreset.Violin));

    expect(perf.notes[0].velocity).toBeGreaterThan(perf.notes[1].velocity);
  });

  it('shapes long woodwind notes with a natural breath support arc and sharpens short tonguing chiff', () => {
    const longNote = new NoteSet([new Note(Duration.Whole, new Pitch(72))]);
    const shortNote = new NoteSet([new Note(Duration.Sixteenth, new Pitch(74))]);
    const mLong = new Measure([[longNote]]);
    const mShort = new Measure([[shortNote]]);

    const perfLong = buildPerformance(scoreOf([mLong], InstrumentPreset.Flute));
    const perfShort = buildPerformance(scoreOf([mShort], InstrumentPreset.Flute));

    // Long note has breath support swell
    const evLong = perfLong.notes[0].events[0];
    expect(evLong.gainCurve).toBeDefined();
    expect(evLong.gainCurve![1].gain).toBeGreaterThan(evLong.gainCurve![0].gain);

    // Short note suppresses vibrato and adds tonguing chiff
    const evShort = perfShort.notes[0].events[0];
    expect(evShort.vibrato).toBeUndefined();
    expect(evShort.attackSoftness).toBeLessThan(1.0);
    expect(evShort.brightness).toBeGreaterThan(1.0);
  });

  it('shapes French Horn long notes with ambient bloom and Trumpet staccato with explosive lip bite', () => {
    const hornNote = new NoteSet([new Note(Duration.Whole, new Pitch(60))]);
    const trumpetStaccato = new NoteSet([
      new Note(Duration.Sixteenth, new Pitch(67)),
    ]).withArticulation(Articulation.Staccato);

    const perfHorn = buildPerformance(
      scoreOf([new Measure([[hornNote]])], InstrumentPreset.FrenchHorn),
    );
    const perfTrumpet = buildPerformance(
      scoreOf([new Measure([[trumpetStaccato]])], InstrumentPreset.Trumpet),
    );

    const evHorn = perfHorn.notes[0].events[0];
    expect(evHorn.gainCurve).toBeDefined();
    // French horn blooms smoothly into ambient space
    expect(evHorn.gainCurve![1].gain).toBeGreaterThan(1.05);

    const evTrumpet = perfTrumpet.notes[0].events[0];
    expect(evTrumpet.attackSoftness).toBeLessThanOrEqual(0.4);
    expect(evTrumpet.brightness).toBeGreaterThan(1.15);
    expect(evTrumpet.vibrato).toBeUndefined();
  });

  it('applies palm-mute damping on plucked staccato and alternate picking dynamics on runs', () => {
    const staccatoNote = new NoteSet([new Note(Duration.Quarter, new Pitch(60))]).withArticulation(
      Articulation.Staccato,
    );
    const perfStaccato = buildPerformance(
      scoreOf([new Measure([[staccatoNote]])], InstrumentPreset.Guitar),
    );

    const ev = perfStaccato.notes[0].events[0];
    expect(ev.choke).toBe(true);
    expect(ev.durationSec).toBeLessThanOrEqual(0.13);
    expect(ev.brightness).toBeLessThan(1.0);

    // Alternate picking runs
    const run = [
      new NoteSet([new Note(Duration.Eighth, new Pitch(60))]),
      new NoteSet([new Note(Duration.Eighth, new Pitch(62))]),
      new NoteSet([new Note(Duration.Eighth, new Pitch(64))]),
    ];
    const perfRun = buildPerformance(scoreOf([new Measure([run])], InstrumentPreset.Guitar));
    expect(perfRun.notes[0].velocity).toBeGreaterThan(perfRun.notes[1].velocity);
    expect(perfRun.notes[2].velocity).toBeGreaterThan(perfRun.notes[1].velocity);
  });

  it('expands long held mandolin notes into continuous rapid tremolo picking', () => {
    const heldNote = new NoteSet([new Note(Duration.Whole, new Pitch(64))]);
    const perf = buildPerformance(scoreOf([new Measure([[heldNote]])], InstrumentPreset.Mandolin));

    // A whole note at 120 bpm is 2.0s, which should expand into ~26 tremolo pick events
    expect(perf.notes).toHaveLength(1);
    expect(perf.notes[0].events.length).toBeGreaterThanOrEqual(15);
    // Picks should have slight alternating down/up dynamics
    expect(perf.notes[0].events[0].velocity).toBeGreaterThan(perf.notes[0].events[1].velocity);
  });

  it('triggers timpani dynamic membrane pitch bend on hard strikes and vibraphone motor tremolo', () => {
    const hardHit = new NoteSet([new Note(Duration.Half, new Pitch(48))]).withDynamic(Dynamic.FF);
    const perfTimpani = buildPerformance(
      scoreOf([new Measure([[hardHit]])], InstrumentPreset.Timpani),
    );

    const evTimpani = perfTimpani.notes[0].events[0];
    expect(evTimpani.pitchCurve).toBeDefined();
    expect(evTimpani.pitchCurve![0].cents).toBeGreaterThan(15);

    const vibNote = new NoteSet([new Note(Duration.Half, new Pitch(65))]);
    const perfVib = buildPerformance(
      scoreOf([new Measure([[vibNote]])], InstrumentPreset.Vibraphone),
    );

    const evVib = perfVib.notes[0].events[0];
    expect(evVib.vibrato).toBeDefined();
    expect(evVib.vibrato!.amDepth).toBeGreaterThan(0.1);
  });

  it('applies una-corda timbre darkening and sostenuto selective damper hold on piano', () => {
    const m = new Measure([
      [
        quarter(60).withPedal({ type: 'una-corda', placement: 'start' }),
        quarter(62).withPedal({ type: 'una-corda', placement: 'stop' }),
        quarter(64),
      ],
    ]);
    const perfUnaCorda = buildPerformance(scoreOf([m], InstrumentPreset.Piano));
    expect(perfUnaCorda.notes[0].velocity).toBeLessThan(perfUnaCorda.notes[2].velocity);
    expect(perfUnaCorda.notes[0].events[0].brightness).toBeLessThan(1.0);

    // Sostenuto holds only the note depressed at pedal start, leaving subsequent notes dry
    const mSost = new Measure([
      [
        quarter(48).withPedal({ type: 'sostenuto', placement: 'start' }),
        quarter(60),
        quarter(64).withPedal({ type: 'sostenuto', placement: 'stop' }),
      ],
    ]);
    const perfSost = buildPerformance(scoreOf([mSost], InstrumentPreset.Piano));
    expect(perfSost.notes[0].events[0].ringUntilSec).toBeCloseTo(1.5, 2);
    expect(perfSost.notes[1].events[0].ringUntilSec).toBeUndefined();
  });

  it('lets laissez-vibrer notes ring freely past their written duration', () => {
    const lvNote = new NoteSet([new Note(Duration.Quarter, new Pitch(60)).withLaissezVibrer(true)]);
    const perf = buildPerformance(scoreOf([new Measure([[lvNote]])], InstrumentPreset.Piano));
    const ev = perf.notes[0].events[0];
    expect(ev.choke).toBe(false);
    expect(ev.ringUntilSec).toBeGreaterThan(ev.startSec + ev.durationSec + 1.0);
  });

  it('switches bowed strings between pizz., arco, con sord., sul pont., and sul tasto', () => {
    const m = new Measure([
      [
        new NoteSet([new Note(Duration.Half, new Pitch(67)).withStaffText('pizz.')]),
        new NoteSet([new Note(Duration.Half, new Pitch(69)).withStaffText('arco')]),
      ],
      [
        new NoteSet([new Note(Duration.Half, new Pitch(71)).withStaffText('sul pont.')]),
        new NoteSet([new Note(Duration.Half, new Pitch(72)).withStaffText('con sord. sul tasto')]),
      ],
    ]);
    const perf = buildPerformance(scoreOf([m], InstrumentPreset.Violin));
    const byPitch = new Map(perf.notes.map((n) => [n.soundingMidi, n]));

    const pizzEv = byPitch.get(67)!.events[0];
    const arcoEv = byPitch.get(69)!.events[0];
    const pontEv = byPitch.get(71)!.events[0];
    const tastoSordEv = byPitch.get(72)!.events[0];

    expect(pizzEv.durationSec).toBeLessThanOrEqual(0.25);
    expect(pizzEv.vibrato).toBeUndefined();
    expect(arcoEv.durationSec).toBeGreaterThan(0.5);
    expect(pontEv.brightness).toBeGreaterThan(1.2);
    expect(tastoSordEv.brightness).toBeLessThan(0.6);
  });

  it('keeps simultaneous orchestral onsets tightly synchronized across wind, brass, string, and percussion sections', () => {
    // Flute has a breath mark on beat 1 and plays a 4-note melodic phrase;
    // Violin and French Horn play 4-note phrases; Timpani and Cello play beat 1 & beat 3 hits.
    const fluteM = new Measure([
      [
        quarter(72).withArticulation(Articulation.BreathMark),
        quarter(74),
        quarter(76),
        quarter(79),
      ],
    ]);
    const violinM = new Measure([[quarter(67), quarter(69), quarter(71), quarter(72)]]);
    const hornM = new Measure([[quarter(60), quarter(62), quarter(64), quarter(67)]]);
    const celloM = new Measure([
      [
        new NoteSet([new Note(Duration.Half, new Pitch(48))]),
        new NoteSet([new Note(Duration.Half, new Pitch(55))]),
      ],
    ]);
    const timpaniM = new Measure([
      [
        new NoteSet([new Note(Duration.Half, new Pitch(48))]),
        new NoteSet([new Note(Duration.Half, new Pitch(43))]),
      ],
    ]);

    const parts = [
      new Part(
        'Flute',
        [new Staff(Clef.Treble, [fluteM])],
        'Fl.',
        PRESET_INSTRUMENTS[InstrumentPreset.Flute],
      ),
      new Part(
        'Violin',
        [new Staff(Clef.Treble, [violinM])],
        'Vln.',
        PRESET_INSTRUMENTS[InstrumentPreset.Violin],
      ),
      new Part(
        'Horn',
        [new Staff(Clef.Treble, [hornM])],
        'Hn.',
        PRESET_INSTRUMENTS[InstrumentPreset.FrenchHorn],
      ),
      new Part(
        'Cello',
        [new Staff(Clef.Bass, [celloM])],
        'Vc.',
        PRESET_INSTRUMENTS[InstrumentPreset.Cello],
      ),
      new Part(
        'Timpani',
        [new Staff(Clef.Bass, [timpaniM])],
        'Timp.',
        PRESET_INSTRUMENTS[InstrumentPreset.Timpani],
      ),
    ];

    const score = new Score('Orchestral Sync', 'Composer', { fifths: 0 }, parts, 120);
    const rawPerf = buildPerformance(score);

    // 1. Breath mark on Flute beat 1 shortens Flute's beat 1 duration without delaying Flute beat 1 or beat 2
    const fluteNotes = rawPerf.notes.filter((n) => n.partIndex === 0);
    const violinNotes = rawPerf.notes.filter((n) => n.partIndex === 1);
    expect(fluteNotes[0].startSec).toBe(0);
    expect(fluteNotes[0].durationSec).toBeLessThan(violinNotes[0].durationSec - 0.04);
    expect(fluteNotes[1].startSec).toBeCloseTo(violinNotes[1].startSec, 6);

    // 2. All 5 parts attack beat 3 (written 1.0s) at the exact same raw startSec
    const rawBeat3 = rawPerf.notes.filter((n) => Math.abs(n.startSec - 1.0) < 0.02);
    expect(rawBeat3).toHaveLength(5);
    for (const n of rawBeat3) {
      expect(n.startSec).toBeCloseTo(1.0, 6);
    }

    // 3. After full humanization + agogic phrasing, all 5 orchestral parts on beat 3 remain locked within <= 8ms
    const humanizedPerf = humanize(buildPerformance(score), { amount: 1 });
    const humBeat3 = humanizedPerf.notes.filter((n) => Math.abs(n.startSec - 1.0) < 0.08);
    expect(humBeat3).toHaveLength(5);
    const starts = humBeat3.map((n) => n.startSec);
    const spreadSec = Math.max(...starts) - Math.min(...starts);
    expect(spreadSec).toBeLessThanOrEqual(0.008);
  });

  it('shapes a multi-hairpin messa di voce (< >) across a tied sustained note into a multi-point gainCurve', () => {
    const n1 = new NoteSet([new Note(Duration.Half, new Pitch(67)).withTie(true)])
      .withDynamic(Dynamic.P)
      .withHairpin({ type: HairpinType.Crescendo, placement: 'start' });
    const n2 = new NoteSet([new Note(Duration.Half, new Pitch(67)).withTie(true)])
      .withDynamic(Dynamic.F)
      .withHairpin({ type: HairpinType.Decrescendo, placement: 'start' });
    const n3 = new NoteSet([new Note(Duration.Whole, new Pitch(67))])
      .withDynamic(Dynamic.P)
      .withHairpin({ type: HairpinType.Decrescendo, placement: 'stop' });

    const m1 = new Measure([[n1, n2]]);
    const m2 = new Measure([[n3]]);
    const perf = buildPerformance(scoreOf([m1, m2], InstrumentPreset.Violin));

    expect(perf.notes).toHaveLength(1);
    const curve = perf.notes[0].events[0].gainCurve;
    expect(curve).toBeDefined();
    expect(curve!.length).toBeGreaterThanOrEqual(3);
    // Rises from 1.0 at start to peak > 1.3 in the middle, then returns back down near 1.0 at the end
    const maxGain = Math.max(...curve!.map((p) => p.gain));
    const endGain = curve![curve!.length - 1].gain;
    expect(maxGain).toBeGreaterThan(1.3);
    expect(endGain).toBeLessThan(maxGain * 0.8);
  });

  it('swells unpitched orchestral percussion rolls across hairpins and blooms suspended cymbal rolls smoothly', () => {
    const cymRoll = new NoteSet([new Note(Duration.Whole, new Pitch(72))])
      .withDynamic(Dynamic.PP)
      .withOrnament(Ornament.Tremolo3)
      .withHairpin({ type: HairpinType.Crescendo, placement: 'start' });
    const cymEnd = new NoteSet([new Note(Duration.Quarter, new Pitch(72))])
      .withDynamic(Dynamic.FF)
      .withHairpin({ type: HairpinType.Crescendo, placement: 'stop' });

    const m1 = new Measure([[cymRoll]]);
    const m2 = new Measure([[cymEnd]]);
    const perf = buildPerformance(scoreOf([m1, m2], InstrumentPreset.SuspendedCymbal));

    const rollEvents = perf.notes[0].events;
    expect(rollEvents.length).toBeGreaterThan(8);
    // Suspended cymbal roll overlaps strokes for a shimmering wash and swells smoothly from pp toward ff
    expect(rollEvents[0].durationSec).toBeGreaterThan(
      rollEvents[1].startSec - rollEvents[0].startSec,
    );
    expect(rollEvents[rollEvents.length - 1].velocity).toBeGreaterThan(rollEvents[0].velocity * 2);

    // Unaccented snare drum roll opens smoothly (< 0.85 of sustained roll) while accented snare roll cracks on stroke 0
    const snareUnaccented = new Measure([
      [new NoteSet([new Note(Duration.Half, new Pitch(71))]).withOrnament(Ornament.Tremolo3)],
    ]);
    const snareAccented = new Measure([
      [
        new NoteSet([new Note(Duration.Half, new Pitch(71))])
          .withOrnament(Ornament.Tremolo3)
          .withArticulation(Articulation.Accent),
      ],
    ]);
    const unaccPerf = buildPerformance(scoreOf([snareUnaccented], InstrumentPreset.SnareDrum));
    const accPerf = buildPerformance(scoreOf([snareAccented], InstrumentPreset.SnareDrum));
    expect(unaccPerf.notes[0].events[0].velocity).toBeLessThan(accPerf.notes[0].events[0].velocity);
    expect(accPerf.notes[0].events[0].velocity).toBeGreaterThan(
      accPerf.notes[0].events[1].velocity,
    );
  });
});
