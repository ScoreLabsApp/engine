import {
  Clef,
  Duration,
  Dynamic,
  InstrumentPreset,
  Measure,
  Note,
  NoteSet,
  PRESET_INSTRUMENTS,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { buildPerformance } from './buildPerformance';
import { humanize, metricWeight } from './humanize';
import { applyExpressivePhrasing, detectPhrases } from './phrasing';

const KEY = { fifths: 0 };

function createTestScore(pitchSequence: number[]): Score {
  const notes = pitchSequence.map((midi) => {
    const octave = Math.floor(midi / 12) - 1;
    const step = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][midi % 12];
    return new NoteSet([new Note(Duration.Quarter, new Pitch(midi, step, 0, octave))]);
  });

  // Group into measures of 4 quarters
  const measures: Measure[] = [];

  for (let i = 0; i < notes.length; i += 4) {
    const chunk = notes.slice(i, i + 4);
    measures.push(new Measure([chunk], KEY, Clef.Treble));
  }

  const staff = new Staff(Clef.Treble, measures);
  const part = new Part('Violin', [staff]);
  return new Score('Phrasing Test', 'Test Composer', KEY, [part]);
}

describe('Phrasing Engine', () => {
  it('detects a continuous melodic phrase from sequential notes', () => {
    // 8-note rising and falling phrase (e.g. C4 to G4 and back)
    const pitches = [60, 62, 64, 65, 67, 65, 64, 60];
    const score = createTestScore(pitches);
    const performance = buildPerformance(score);

    const phrases = detectPhrases(performance);
    expect(phrases.length).toBe(1);
    expect(phrases[0].notes.length).toBe(8);
    expect(phrases[0].apexMidi).toBe(67); // G4 is melodic peak
  });

  it('splits phrases across a rest or long inter-note gap', () => {
    const phrase1 = [60, 62, 64, 65];
    const score = createTestScore(phrase1);
    // Add rest note
    const rest = new NoteSet([new Note(Duration.Half, undefined, true)]);
    score.parts[0].staves[0].measures[0].voices[0].push(rest);
    // Add second phrase
    const phrase2 = [67, 65, 64, 60];
    phrase2.forEach((midi) => {
      score.parts[0].staves[0].measures[0].voices[0].push(
        new NoteSet([new Note(Duration.Quarter, new Pitch(midi, 0, 0, 4))]),
      );
    });

    const performance = buildPerformance(score);
    const phrases = detectPhrases(performance);
    expect(phrases.length).toBeGreaterThanOrEqual(2);
  });

  it('shapes dynamic arc towards apex and softens cadence', () => {
    const pitches = [60, 62, 64, 65, 67, 65, 64, 60];
    const score = createTestScore(pitches);
    const basePerformance = buildPerformance(score);
    const initialVelocities = basePerformance.notes.map((n) => n.velocity);

    const phasedPerformance = applyExpressivePhrasing(basePerformance, { amount: 1.0 });

    const apexIdx = 4; // Note G4 (67)
    // The apex note should have increased velocity relative to baseline
    expect(phasedPerformance.notes[apexIdx].velocity).toBeGreaterThan(initialVelocities[apexIdx]);

    // Cadence note (last note) should soften
    const lastIdx = pitches.length - 1;
    expect(phasedPerformance.notes[lastIdx].velocity).toBeLessThan(
      phasedPerformance.notes[apexIdx].velocity,
    );
  });

  it('respects amount = 0 by leaving performance untouched', () => {
    const pitches = [60, 62, 64, 65, 67, 65, 64, 60];
    const score = createTestScore(pitches);
    const perf = buildPerformance(score);
    const velBefore = perf.notes.map((n) => n.velocity);
    const timesBefore = perf.notes.map((n) => n.startSec);

    applyExpressivePhrasing(perf, { amount: 0 });

    expect(perf.notes.map((n) => n.velocity)).toEqual(velBefore);
    expect(perf.notes.map((n) => n.startSec)).toEqual(timesBefore);
  });

  it('introduces an inter-phrase breath reset on subsequent phrases', () => {
    const phrase1 = [60, 62, 64, 65];
    const score = createTestScore(phrase1);
    const rest = new NoteSet([new Note(Duration.Half, undefined, true)]);
    score.parts[0].staves[0].measures[0].voices[0].push(rest);
    const phrase2 = [67, 65, 64, 60];
    phrase2.forEach((midi) => {
      score.parts[0].staves[0].measures[0].voices[0].push(
        new NoteSet([new Note(Duration.Quarter, new Pitch(midi, 0, 0, 4))]),
      );
    });

    const perf = buildPerformance(score);
    const noteStartBefore = perf.notes[4].startSec; // First note of phrase 2
    applyExpressivePhrasing(perf, { amount: 1.0 });
    const noteStartAfter = perf.notes[4].startSec;

    // First note of phrase 2 should have a breath offset applied
    expect(noteStartAfter).toBeGreaterThan(noteStartBefore);
  });

  it('weights metric accents by time signature (3/4 waltz vs 6/8 compound vs 4/4)', () => {
    const waltzVoice = [60, 62, 64].map(
      (m) => new NoteSet([new Note(Duration.Quarter, new Pitch(m, 0, 0, 4))]),
    );
    const waltzScore = new Score(
      'Waltz',
      'Composer',
      KEY,
      [new Part('Piano', [new Staff(Clef.Treble, [new Measure([waltzVoice], KEY, Clef.Treble)])])],
      120,
    ).withMeasureMetadata(0, { timeSignature: { beats: 3, beatType: 4 } });
    const waltzPerf = buildPerformance(waltzScore);
    // In 3/4: beat 1 (1.1) > beat 2 (0.98) > beat 3 (0.95)
    expect(metricWeight(waltzPerf.notes[0], waltzPerf)).toBeCloseTo(1.1, 2);
    expect(metricWeight(waltzPerf.notes[1], waltzPerf)).toBeCloseTo(0.98, 2);
    expect(metricWeight(waltzPerf.notes[2], waltzPerf)).toBeCloseTo(0.95, 2);

    // In 6/8: eighth 0 (beat 1 = 1.1) and eighth 3 (compound beat 2 at 1.5 quarters = 1.05) are accented
    const sixEightVoice = [60, 62, 64, 65, 67, 69].map(
      (m) => new NoteSet([new Note(Duration.Eighth, new Pitch(m, 0, 0, 4))]),
    );
    const sixEightScore = new Score(
      'Jig',
      'Composer',
      KEY,
      [
        new Part('Piano', [
          new Staff(Clef.Treble, [new Measure([sixEightVoice], KEY, Clef.Treble)]),
        ]),
      ],
      120,
    ).withMeasureMetadata(0, { timeSignature: { beats: 6, beatType: 8 } });
    const sixEightPerf = buildPerformance(sixEightScore);
    expect(metricWeight(sixEightPerf.notes[0], sixEightPerf)).toBeCloseTo(1.1, 2);
    expect(metricWeight(sixEightPerf.notes[3], sixEightPerf)).toBeCloseTo(1.05, 2);
    expect(metricWeight(sixEightPerf.notes[1], sixEightPerf)).toBeLessThan(1.0);
  });

  it('keeps simultaneous notes across parts and voices synchronized under agogic rubato', () => {
    const melodyNotes = [60, 62, 64, 67, 72, 69, 65, 60].map(
      (m) => new NoteSet([new Note(Duration.Quarter, new Pitch(m, 0, 0, 4))]),
    );
    const m1Melody = new Measure([melodyNotes.slice(0, 4)], KEY, Clef.Treble);
    const m2Melody = new Measure([melodyNotes.slice(4, 8)], KEY, Clef.Treble);

    // Accompaniment plays a single whole note at the start of measure 2 (noteCount = 2 < 3)
    const m1Bass = new Measure(
      [[new NoteSet([new Note(Duration.Whole, new Pitch(48, 0, 0, 3))])]],
      KEY,
      Clef.Bass,
    );
    const m2Bass = new Measure(
      [[new NoteSet([new Note(Duration.Whole, new Pitch(43, 0, 0, 2))])]],
      KEY,
      Clef.Bass,
    );

    const score = new Score(
      'Ensemble Sync',
      'Composer',
      KEY,
      [
        new Part('Violin', [new Staff(Clef.Treble, [m1Melody, m2Melody])]),
        new Part('Cello', [new Staff(Clef.Bass, [m1Bass, m2Bass])]),
      ],
      120,
    );

    const perf = applyExpressivePhrasing(buildPerformance(score), { amount: 1.0 });
    const m2Notes = perf.notes.filter((n) => n.measureIndex === 1 && n.noteIndex === 0);
    expect(m2Notes).toHaveLength(2);
    // Both the Violin melody note (at phrase apex) and the Cello whole note on beat 1 of bar 2
    // must receive the exact same agogic shift
    expect(m2Notes[0].startSec).toBeCloseTo(m2Notes[1].startSec, 6);
  });

  it('separates right-hand and left-hand phrases on grand-staff Solo Piano, voices cantabile melody above inner accompaniment, and rings undamped high treble', () => {
    const rhVoice = [72, 74, 76, 93].map(
      (m) => new NoteSet([new Note(Duration.Quarter, new Pitch(m, 0, 0, Math.floor(m / 12) - 1))]),
    );
    const lhVoice = [0, 1, 2, 3].map(
      () =>
        new NoteSet([
          new Note(Duration.Quarter, new Pitch(48, 0, 0, 3)),
          new Note(Duration.Quarter, new Pitch(55, 4, 0, 3)),
          new Note(Duration.Quarter, new Pitch(60, 0, 0, 4)),
        ]),
    );

    const rhStaff = new Staff(Clef.Treble, [new Measure([rhVoice], KEY, Clef.Treble)]);
    const lhStaff = new Staff(Clef.Bass, [new Measure([lhVoice], KEY, Clef.Bass)]);
    const pianoPart = new Part(
      'Piano',
      [rhStaff, lhStaff],
      'Pno.',
      PRESET_INSTRUMENTS[InstrumentPreset.Piano],
    );
    const score = new Score('Solo Piano', 'Composer', KEY, [pianoPart], 120);

    const rawPerf = buildPerformance(score);
    const phrases = detectPhrases(rawPerf);
    // Right hand (staffIndex 0) and Left hand (staffIndex 1) form separate phrases
    expect(phrases.some((p) => p.staffIndex === 0)).toBe(true);
    expect(phrases.some((p) => p.staffIndex === 1)).toBe(true);
    expect(phrases.every((p) => p.notes.every((n) => n.staffIndex === p.staffIndex))).toBe(true);

    // High-treble note A6 (MIDI 93 >= 90) rings past its written duration (undamped piano register)
    const highTreble = rawPerf.notes.find((n) => n.soundingMidi === 93)!;
    expect(highTreble.events[0].ringUntilSec).toBeGreaterThan(
      highTreble.events[0].startSec + highTreble.events[0].durationSec + 0.5,
    );

    // After humanization, RH melody on beat 1 (MIDI 72) is voiced noticeably louder and brighter than LH inner chord tones (55, 60)
    const humPerf = humanize(rawPerf, { amount: 1 });
    const beat1 = humPerf.notes.filter((n) => n.noteIndex === 0);
    const rhMelody = beat1.find((n) => n.soundingMidi === 72)!;
    const lhInner = beat1.find((n) => n.soundingMidi === 55)!;
    expect(rhMelody.velocity).toBeGreaterThan(lhInner.velocity * 1.12);
    expect(rhMelody.events[0].brightness ?? 1).toBeGreaterThan(lhInner.events[0].brightness ?? 1);
  });

  it('voices String Quartet outer lines above inner harmony, de-correlates player vibrato rates, and sweetens sustained major thirds', () => {
    const wholeNote = (midi: number, clef: Clef) =>
      new Staff(clef, [
        new Measure(
          [
            [
              new NoteSet([
                new Note(Duration.Whole, new Pitch(midi, 0, 0, Math.floor(midi / 12) - 1)),
              ]),
            ],
          ],
          KEY,
          clef,
        ),
      ]);

    // C major sustained chord across String Quartet: C3 (48 Cello), G3 (55 Viola), E4 (64 Violin II), C5 (72 Violin I)
    const quartet = new Score(
      'String Quartet',
      'Composer',
      KEY,
      [
        new Part(
          'Violin I',
          [wholeNote(72, Clef.Treble)],
          'Vln. I',
          PRESET_INSTRUMENTS[InstrumentPreset.Violin],
        ),
        new Part(
          'Violin II',
          [wholeNote(64, Clef.Treble)],
          'Vln. II',
          PRESET_INSTRUMENTS[InstrumentPreset.Violin],
        ),
        new Part(
          'Viola',
          [wholeNote(55, Clef.Alto)],
          'Vla.',
          PRESET_INSTRUMENTS[InstrumentPreset.Viola],
        ),
        new Part(
          'Cello',
          [wholeNote(48, Clef.Bass)],
          'Vc.',
          PRESET_INSTRUMENTS[InstrumentPreset.Cello],
        ),
      ],
      120,
    );

    const perf = humanize(buildPerformance(quartet), { amount: 1 });
    const vln1 = perf.notes.find((n) => n.partIndex === 0)!;
    const vln2 = perf.notes.find((n) => n.partIndex === 1)!;
    const vla = perf.notes.find((n) => n.partIndex === 2)!;
    const vc = perf.notes.find((n) => n.partIndex === 3)!;

    // 1. Violin I (soprano lead) and Cello (bass root) are voiced higher than inner Violin II & Viola
    expect(vln1.velocity).toBeGreaterThan(vln2.velocity);
    expect(vln1.velocity).toBeGreaterThan(vla.velocity);

    // 2. Per-player vibrato de-correlation: Violin I and Violin II do not vibrate at identical rateHz
    expect(vln1.events[0].vibrato?.rateHz).not.toBeCloseTo(vln2.events[0].vibrato?.rateHz ?? 0, 4);

    // 3. Harmonic intonation sweetening: Violin II playing E4 (major third above C3) is sweetened ~-6 cents relative to Cello root
    const vln2EndCents =
      vln2.events[0].pitchCurve?.[vln2.events[0].pitchCurve.length - 1]?.cents ?? 0;
    const vcEndCents = vc.events[0].pitchCurve?.[vc.events[0].pitchCurve.length - 1]?.cents ?? 0;
    expect(vln2EndCents - vcEndCents).toBeCloseTo(-6, 1);
  });

  it('carves low-mid mud in dense Orchestra tuttis, blends orchestral string sections, and blooms ff brass', () => {
    const makePart = (name: string, preset: InstrumentPreset, midi: number, dyn = Dynamic.F) =>
      new Part(
        name,
        [
          new Staff(Clef.Treble, [
            new Measure(
              [
                [
                  new NoteSet([
                    new Note(Duration.Whole, new Pitch(midi, 0, 0, Math.floor(midi / 12) - 1)),
                  ]).withDynamic(dyn),
                ],
              ],
              KEY,
              Clef.Treble,
            ),
          ]),
        ],
        name,
        PRESET_INSTRUMENTS[preset],
      );

    const orchestra = new Score(
      'Symphony Tutti',
      'Composer',
      KEY,
      [
        makePart('Flute', InstrumentPreset.Flute, 84),
        makePart('Oboe', InstrumentPreset.Oboe, 76),
        makePart('Clarinet', InstrumentPreset.Clarinet, 67),
        makePart('Horn 1', InstrumentPreset.FrenchHorn, 55, Dynamic.FF),
        makePart('Horn 2', InstrumentPreset.FrenchHorn, 52, Dynamic.PP),
        makePart('Violin I', InstrumentPreset.Violin, 79),
        makePart('Violin II', InstrumentPreset.Violin, 60),
        makePart('Viola', InstrumentPreset.Viola, 55),
        makePart('Cello', InstrumentPreset.Cello, 48),
        makePart('Double Bass', InstrumentPreset.DoubleBass, 36),
      ],
      120,
    );

    const rawOrch = buildPerformance(orchestra);
    const soloViolin = buildPerformance(
      new Score('Solo', 'Composer', KEY, [makePart('Violin', InstrumentPreset.Violin, 79)], 120),
    );

    // 1. Orchestral string section has softer blended bow attack than solo recital violin
    const orchVlnEvent = rawOrch.notes.find((n) => n.partIndex === 5)!.events[0];
    const soloVlnEvent = soloViolin.notes[0].events[0];
    expect(orchVlnEvent.attackSoftness ?? 1).toBeGreaterThan(soloVlnEvent.attackSoftness ?? 1);

    // 2. Nonlinear brass spectral bloom: ff Horn 1 is significantly brighter than pp Horn 2
    const ffHorn = rawOrch.notes.find((n) => n.partIndex === 3)!.events[0];
    const ppHorn = rawOrch.notes.find((n) => n.partIndex === 4)!.events[0];
    expect(ffHorn.brightness ?? 1).toBeGreaterThan((ppHorn.brightness ?? 1) * 1.25);

    // 3. Tutti anti-masking: high Flute lead (MIDI 84) is voiced higher than crowded low-mid Viola doubling (MIDI 55)
    const humOrch = humanize(rawOrch, { amount: 1 });
    const fluteLead = humOrch.notes.find((n) => n.partIndex === 0)!;
    const lowMidViola = humOrch.notes.find((n) => n.partIndex === 7)!;
    expect(fluteLead.velocity).toBeGreaterThan(lowMidViola.velocity * 1.1);
  });
});
