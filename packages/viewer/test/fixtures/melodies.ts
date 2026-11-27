import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '@scorelabs/core';
import type { MeasureMetadata } from '@scorelabs/core';

const C_MAJOR = { fifths: 0 };

const meta = (overrides: Partial<MeasureMetadata> = {}): MeasureMetadata => ({
  repeats: [],
  isPickup: false,
  systemBreak: false,
  pageBreak: false,
  timeSignature: { beats: 4, beatType: 4 },
  ...overrides,
});

/** A measure of quarter notes from MIDI numbers; `null` is a quarter rest. */
export const quarterMeasure = (midis: Array<number | null>): Measure =>
  new Measure([
    midis.map((midi) =>
      midi === null
        ? new NoteSet([new Note(Duration.Quarter, undefined, true)])
        : new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]),
    ),
  ]);

/** A measure holding a single whole rest — what an unwritten voice looks like. */
export const emptyMeasure = (): Measure =>
  new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]);

const melodyPart = (measures: Measure[], name = 'Melody', clef = Clef.Treble): Part =>
  new Part(name, [new Staff(clef, measures)]);

/**
 * The demo case: one treble staff, comfortably inside Coconet's C2–A5 window.
 * "Frère Jacques" opening — public domain.
 */
export const singleMelodyScore = (): Score =>
  new Score(
    'Frère Jacques',
    'Traditional',
    C_MAJOR,
    [
      melodyPart([
        quarterMeasure([60, 62, 64, 60]), // C D E C
        quarterMeasure([64, 65, 67, null]), // E F G
      ]),
    ],
    120,
    Duration.Quarter,
    '',
    '',
    false,
    '',
    undefined,
    '',
    0,
    {},
    [meta(), meta()],
  );

/** A soprano line reaching C6 (MIDI 84) — above Coconet's A5 ceiling, so it needs transposing. */
export const highMelodyScore = (): Score =>
  new Score(
    'High Soprano',
    'Test',
    C_MAJOR,
    [melodyPart([quarterMeasure([84, 86, 84, 81])])], // C6 D6 C6 A5
    120,
    Duration.Quarter,
    '',
    '',
    false,
    '',
    undefined,
    '',
    0,
    {},
    [meta()],
  );

/** Spans more than the model's 46-semitone window, so it cannot be represented at all. */
export const extremeRangeScore = (): Score =>
  new Score(
    'Extreme Range',
    'Test',
    C_MAJOR,
    [melodyPart([quarterMeasure([24, 100, 60, 62])])], // C1 up to E7
    120,
    Duration.Quarter,
    '',
    '',
    false,
    '',
    undefined,
    '',
    0,
    {},
    [meta()],
  );

/** Starts with a one-beat anacrusis — the case that used to misalign every later measure. */
export const pickupMelodyScore = (): Score =>
  new Score(
    'With Anacrusis',
    'Test',
    C_MAJOR,
    [
      melodyPart([
        new Measure(
          [[new NoteSet([new Note(Duration.Quarter, new Pitch(67))])]],
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          true,
        ),
        quarterMeasure([60, 62, 64, 65]),
      ]),
    ],
    120,
    Duration.Quarter,
    '',
    '',
    false,
    '',
    undefined,
    '',
    0,
    {},
    [meta({ isPickup: true }), meta()],
  );

/** A quarter-note NoteSet carrying a lyric syllable. */
const sungQuarter = (midi: number, text: string): NoteSet =>
  new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]).withLyric({ text });

/** Four written voices with lyrics on the inner parts — nothing here should be overwritten. */
export const fullSATBScore = (): Score => {
  const withLyric = sungQuarter;

  const voice = (midis: number[], words: string[], name: string, clef: Clef) =>
    new Part(name, [new Staff(clef, [new Measure([midis.map((m, i) => withLyric(m, words[i]))])])]);

  const words = ['A', 'ma', 'zing', 'grace'];

  return new Score(
    'Full SATB',
    'Test',
    C_MAJOR,
    [
      voice([72, 74, 76, 72], words, 'Soprano', Clef.Treble),
      voice([67, 69, 71, 67], words, 'Alto', Clef.Treble),
      voice([64, 65, 67, 64], words, 'Tenor', Clef.Treble),
      voice([48, 50, 52, 48], words, 'Bass', Clef.Bass),
    ],
    120,
    Duration.Quarter,
    '',
    '',
    false,
    '',
    undefined,
    '',
    0,
    {},
    [meta()],
  );
};

/**
 * An alto that genuinely repeats the same pitch twice. Written music carries real onsets, so
 * these must survive the rebuild as two notes rather than merging into one.
 */
export const repeatedNoteAltoScore = (): Score =>
  new Score(
    'Repeated Notes',
    'Test',
    C_MAJOR,
    [
      melodyPart([quarterMeasure([72, 74, 76, 72])], 'Soprano'),
      new Part('Alto', [new Staff(Clef.Treble, [quarterMeasure([67, 67, 64, 62])])]),
      // Left empty so there is something for the model to fill.
      new Part('Tenor', [new Staff(Clef.Treble, [emptyMeasure()])]),
      new Part('Bass', [new Staff(Clef.Bass, [quarterMeasure([48, 50, 52, 55])])]),
    ],
    120,
    Duration.Quarter,
    '',
    '',
    false,
    '',
    undefined,
    '',
    0,
    {},
    [meta()],
  );

/** Melody plus a half-written alto that carries lyrics — the rebuild must preserve them. */
export const partialAltoWithLyricsScore = (): Score => {
  const altoNote = new NoteSet([new Note(Duration.Half, new Pitch(67))]).withLyric({ text: 'Ky' });

  return new Score(
    'Partial Alto',
    'Test',
    C_MAJOR,
    [
      melodyPart([quarterMeasure([72, 74, 76, 72])], 'Soprano'),
      new Part('Alto', [
        new Staff(Clef.Treble, [
          new Measure([[altoNote, new NoteSet([new Note(Duration.Half, undefined, true)])]]),
        ]),
      ]),
      new Part('Tenor', [new Staff(Clef.Treble, [emptyMeasure()])]),
      new Part('Bass', [new Staff(Clef.Bass, [emptyMeasure()])]),
    ],
    120,
    Duration.Quarter,
    '',
    '',
    false,
    '',
    undefined,
    '',
    0,
    {},
    [meta()],
  );
};
