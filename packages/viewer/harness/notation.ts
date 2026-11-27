/**
 * Visual harness for the grace-note, repeat and ornament engraving pass tracked in
 * `documents/NOTATION.md` → "Grace notes, repeats and signs".
 *
 * Unlike `engraving.ts` this one renders a single column: the cases here are about rules
 * that live in code rather than in a constant, so there is nothing to render a "before"
 * from. It is a looking tool — the assertions live in `test/layouts` and `test/rendering`.
 *
 * Served by the viewer's own dev server at `/harness/notation.html`. `?case=N` renders one
 * case on its own; `?only=<prefix>` renders every case whose id starts with the prefix.
 */
import { MusicXMLParser } from '../importers';
import { DEFAULT_LAYOUT_CONFIG, LayoutConfig, calculateScoreLayout } from '../layouts';
import { Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '../models';
import {
  Accidental,
  Arpeggio,
  Articulation,
  BarlineStyle,
  BeamValue,
  BracketLine,
  Clef,
  DEFAULT_PERCUSSION_MAP,
  Duration,
  Dynamic,
  FermataShape,
  GlissandoType,
  HairpinType,
  KeySignature,
  NoteheadShape,
  Ornament,
  OttavaType,
  StaffGroupSymbol,
  StemDirection,
} from '../models/types';
import { ScoreRenderer, ensureMusicFont } from '../rendering';
import importedXml from './imported.xml?raw';
import { NOTATION_CASE_IDS } from './notationCaseIds';

const CONFIG: LayoutConfig = { ...DEFAULT_LAYOUT_CONFIG };

const pitch = (midi: number) => new Pitch(midi);
const note = (d: Duration, midi: number) => new NoteSet([new Note(d, pitch(midi))]);
const rest = (d: Duration) => new NoteSet([new Note(d, undefined, true)]);
const chord = (d: Duration, midis: number[]) =>
  new NoteSet(midis.map((m) => new Note(d, pitch(m))));

/** A slashed grace note — an acciaccatura. */
const acc = (d: Duration, midi: number) =>
  new NoteSet([new Note(d, pitch(midi)).copyWith({ isGrace: true, grace: { slash: true } })]);

/** An unslashed grace note — an appoggiatura. */
const app = (d: Duration, midi: number) =>
  new NoteSet([new Note(d, pitch(midi)).copyWith({ isGrace: true, grace: { slash: false } })]);

const graceChord = (d: Duration, midis: number[], slash = true) =>
  new NoteSet(
    midis.map((m) => new Note(d, pitch(m)).copyWith({ isGrace: true, grace: { slash } })),
  );

interface Case {
  id: string;
  title: string;
  note: string;
  build: () => Score;
  /** Systems to show. Defaults to the first. */
  systems?: number;
  /** Cap the bars per system, to magnify what the case is about. */
  perLine?: number;
  /** Score settings the case is about — courtesy accidentals, multi-bar rests. */
  config?: Partial<LayoutConfig>;
}

/**
 * A signature mixing sharps and flats, of the kind Bart\u00f3k writes.
 *
 * Nothing about it can be inferred: not the accidentals, not their order, and not which side
 * of the circle it belongs to \u2014 so all of it is stated, and `fifths` is left as the nearest
 * traditional key for the things that still want a number.
 */
const BARTOK_KEY: KeySignature = {
  fifths: 2,
  accidentals: [
    { step: 3, alter: 1 }, // F sharp
    { step: 0, alter: 1 }, // C sharp
    { step: 6, alter: -1 }, // B flat
    { step: 2, alter: -1 }, // E flat
  ],
};

/** Maqam Rast on C: the third and the seventh each a quarter-tone flat. */
const RAST_KEY: KeySignature = {
  fifths: 0,
  accidentals: [
    { step: 2, alter: -0.5 }, // E half-flat
    { step: 6, alter: -0.5 }, // B half-flat
  ],
};

const CASES: Case[] = [
  // ── Grace notes ────────────────────────────────────────────────────────────
  {
    id: 'GRC-1',
    title: 'Single acciaccatura, high and low',
    note: 'A slashed grace note before each principal. Gould p. 125: grace-note stems point up whatever the pitch, and the grace sits close to its principal.',
    build: () =>
      score([
        graceBar(acc(Duration.Eighth, 71), 72),
        graceBar(acc(Duration.Eighth, 79), 81),
        graceBar(acc(Duration.Eighth, 60), 62),
        graceBar(acc(Duration.Eighth, 88), 86),
      ]),
  },
  {
    id: 'GRC-2',
    title: 'Appoggiatura — no slash',
    note: 'Unslashed grace notes of four values: eighth, sixteenth, thirty-second, quarter. Only the last has no flag.',
    build: () =>
      score([
        graceBar(app(Duration.Eighth, 71), 72),
        graceBar(app(Duration.Sixteenth, 71), 72),
        graceBar(app(Duration.ThirtySecond, 71), 72),
        graceBar(app(Duration.Quarter, 71), 72),
      ]),
  },
  {
    id: 'GRC-3',
    title: 'Beamed grace groups',
    note: 'Two, three and four grace notes before a principal, then a group of sixteenths. Gould p. 126: a group is beamed together, and the slash crosses the beam once — not once per note.',
    build: () =>
      score([
        graceBar([acc(Duration.Eighth, 69), acc(Duration.Eighth, 71)], 72),
        graceBar(
          [acc(Duration.Eighth, 67), acc(Duration.Eighth, 69), acc(Duration.Eighth, 71)],
          72,
        ),
        graceBar(
          [
            acc(Duration.Sixteenth, 65),
            acc(Duration.Sixteenth, 67),
            acc(Duration.Sixteenth, 69),
            acc(Duration.Sixteenth, 71),
          ],
          72,
        ),
        graceBar(
          [app(Duration.Sixteenth, 65), app(Duration.Sixteenth, 67), app(Duration.Sixteenth, 69)],
          72,
        ),
      ]),
  },
  {
    id: 'GRC-4',
    title: 'Grace notes with accidentals and a grace chord',
    note: 'An accidental on the grace itself, on the principal, on both, and a three-note grace chord.',
    build: () =>
      score([
        graceBar(acc(Duration.Eighth, 70), 72),
        graceBar(acc(Duration.Eighth, 71), 73),
        graceBar(acc(Duration.Eighth, 70), 73),
        graceBar(graceChord(Duration.Eighth, [64, 67, 71]), 72),
      ]),
  },
  {
    id: 'GRC-5',
    title: 'Grace at the start of a bar, and before a barline',
    note: 'Bar 1 opens on a grace, so it must clear the clef, key and time. Bar 2 ends on one: a grace written before the barline still belongs to the next note and must not crowd the barline.',
    build: () =>
      score(
        [
          new Measure([[acc(Duration.Eighth, 71), note(Duration.Half, 72), rest(Duration.Half)]]),
          new Measure([
            [note(Duration.Half, 67), rest(Duration.Quarter), acc(Duration.Eighth, 71)],
          ]),
          new Measure([[note(Duration.Whole, 72)]]),
        ],
        { fifths: 3 },
      ),
  },
  {
    id: 'GRC-6',
    title: 'Grace notes on a grand staff and in two voices',
    note: 'A grace in each hand at the same onset, and a bar with a grace in the upper voice only. Both must stay clear of the other voice.',
    build: () =>
      new Score('Grace', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([[acc(Duration.Eighth, 79), note(Duration.Half, 81), rest(Duration.Half)]]),
            new Measure([
              [acc(Duration.Eighth, 71), note(Duration.Half, 72), note(Duration.Half, 74)],
              [note(Duration.Half, 64), note(Duration.Half, 62)],
            ]),
          ]),
          new Staff(Clef.Bass, [
            new Measure([[acc(Duration.Eighth, 48), note(Duration.Half, 50), rest(Duration.Half)]]),
            new Measure([[note(Duration.Whole, 43)]]),
          ]),
        ]),
      ]),
  },
  {
    id: 'GRC-7',
    title: 'Grace note slurred to its principal',
    note: 'Gould p. 125: an acciaccatura is slurred to the note it decorates. The slur must start at the grace and land on the principal.',
    build: () =>
      score([
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Eighth, pitch(71)).copyWith({
                isGrace: true,
                grace: { slash: true },
                slurs: [{ placement: 'start', number: 1 }],
              }),
            ]),
            new NoteSet([
              new Note(Duration.Quarter, pitch(72)).copyWith({
                slurs: [{ placement: 'stop', number: 1 }],
              }),
            ]),
            note(Duration.Half, 74),
          ],
        ]),
        new Measure([[note(Duration.Whole, 72)]]),
      ]),
  },

  // ── Repeats ────────────────────────────────────────────────────────────────
  {
    id: 'RPT-1',
    title: 'Start and end repeat',
    note: 'Bars 2–3 are repeated. Gould p. 232: the dots sit in the two spaces either side of the middle line, thin line inside, heavy line outside.',
    build: () =>
      score([plain(60), plain(62), plain(64), plain(65)], { fifths: 0 }, (s) =>
        s
          .withMeasureMetadata(1, { repeats: [{ type: 'start' }] })
          .withMeasureMetadata(2, { repeats: [{ type: 'end' }] }),
      ),
  },
  {
    id: 'RPT-2',
    title: 'Back-to-back repeats',
    note: 'An end repeat and a start repeat meet at one barline. Gould p. 235: they share one barline group; the dots must not collide with the notes either side.',
    build: () =>
      score([sparse(60), sparse(62), sparse(64), sparse(65)], { fifths: 0 }, (s) =>
        s
          .withMeasureMetadata(0, { repeats: [{ type: 'end' }] })
          .withMeasureMetadata(1, { repeats: [{ type: 'start' }] }),
      ),
  },
  {
    id: 'RPT-2b',
    title: 'A repeat ending on the last bar of a system',
    note: 'The end sign closes the system and the start sign opens the next one — the pair is split by the break, and each half still has to be complete.',
    build: () =>
      score([plain(60), plain(62), plain(64), plain(65)], { fifths: 0 }, (s) =>
        s
          .withMeasureMetadata(1, { repeats: [{ type: 'end' }] })
          .withMeasureMetadata(2, { repeats: [{ type: 'start' }] }),
      ),
    perLine: 2,
    systems: 2,
  },
  {
    id: 'RPT-3b',
    title: 'A three-bar first ending',
    note: 'Only the first and last bars of the ending carry the marker. The bracket has to run over the bar in between as well, unbroken.',
    build: () =>
      score(
        [plain(60), plain(62), plain(64), plain(65), plain(67), plain(69)],
        { fifths: 0 },
        (s) =>
          s
            .withMeasureMetadata(0, { repeats: [{ type: 'start' }] })
            .withMeasureMetadata(1, { volta: { type: 'start', numbers: [1] } })
            .withMeasureMetadata(3, {
              volta: { type: 'stop', numbers: [1] },
              repeats: [{ type: 'end' }],
            })
            .withMeasureMetadata(4, { volta: { type: 'both', numbers: [2] } }),
      ),
    perLine: 6,
  },
  {
    id: 'RPT-3',
    title: 'First and second time bars over several measures each',
    note: 'A two-bar first ending and a two-bar second ending. The bracket has to run the whole length of its ending, not just the bar that carries the marker.',
    build: () =>
      score(
        [plain(60), plain(62), plain(64), plain(65), plain(67), plain(69)],
        { fifths: 0 },
        (s) =>
          s
            .withMeasureMetadata(0, { repeats: [{ type: 'start' }] })
            .withMeasureMetadata(2, { volta: { type: 'start', numbers: [1] } })
            .withMeasureMetadata(3, {
              volta: { type: 'stop', numbers: [1] },
              repeats: [{ type: 'end' }],
            })
            .withMeasureMetadata(4, { volta: { type: 'start', numbers: [2] } })
            .withMeasureMetadata(5, { volta: { type: 'stop', numbers: [2] } }),
      ),
  },
  {
    id: 'RPT-4',
    title: 'Single-bar endings and a play count',
    note: 'One-bar first and second endings, and a repeat played four times. The ×4 belongs just left of the sign, clear of anything above the staff.',
    build: () =>
      score([plain(60), plain(62), plain(64), plain(65)], { fifths: 0 }, (s) =>
        s
          .withMeasureMetadata(0, { repeats: [{ type: 'start' }] })
          .withMeasureMetadata(1, {
            volta: { type: 'both', numbers: [1, 2] },
            repeats: [{ type: 'end', times: 4 }],
          })
          .withMeasureMetadata(2, { volta: { type: 'both', numbers: [3] } }),
      ),
  },
  {
    id: 'RPT-5',
    title: 'Repeat barlines across a grand staff',
    note: 'The dots must land in the right spaces of each staff, and the heavy line runs the full height of the system.',
    build: () =>
      new Score('Repeats', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [plain(72), plain(74), plain(76)]),
          new Staff(Clef.Bass, [plain(48), plain(50), plain(52)]),
        ]),
      ])
        .withMeasureMetadata(1, { repeats: [{ type: 'start' }] })
        .withMeasureMetadata(2, { repeats: [{ type: 'end' }] }),
  },
  {
    id: 'RPT-6',
    title: 'Barline styles',
    note: 'Regular, double, final, dashed, dotted, heavy, tick and short.',
    build: () =>
      score([
        plain(60).withBarlineStyle(BarlineStyle.Regular),
        plain(62).withBarlineStyle(BarlineStyle.Double),
        plain(64).withBarlineStyle(BarlineStyle.Dashed),
        plain(65).withBarlineStyle(BarlineStyle.Dotted),
        plain(67).withBarlineStyle(BarlineStyle.Heavy),
        plain(69).withBarlineStyle(BarlineStyle.Tick),
        plain(71).withBarlineStyle(BarlineStyle.Short),
        plain(72).withBarlineStyle(BarlineStyle.Final),
      ]),
  },
  {
    id: 'RPT-7',
    title: 'Measure-repeat signs',
    note: 'A one-bar repeat sign, then a two-bar one. The slash is centred on the bar and the two-bar form carries a numeral.',
    build: () =>
      score([
        plain(60),
        plain(60).withMeasureRepeatCount(1),
        plain(62),
        plain(64),
        plain(62).withMeasureRepeatCount(2),
        plain(64),
      ]),
  },

  {
    id: 'OTH-1',
    title: 'Ottava lines',
    note: '8va above and 8vb below. The bracket runs from the first note it covers to the last, with a hook turning toward the staff.',
    build: () =>
      score([
        new Measure([
          [
            ott(Duration.Quarter, 84, OttavaType.OttavaAlta, 'start'),
            note(Duration.Quarter, 86),
            note(Duration.Quarter, 88),
            ott(Duration.Quarter, 86, OttavaType.OttavaAlta, 'stop'),
          ],
        ]),
        new Measure([
          [
            ott(Duration.Quarter, 48, OttavaType.OttavaBassa, 'start'),
            note(Duration.Quarter, 50),
            note(Duration.Quarter, 52),
            ott(Duration.Quarter, 50, OttavaType.OttavaBassa, 'stop'),
          ],
        ]),
      ]),
  },
  {
    id: 'OTH-2',
    title: 'Arpeggio and glissando',
    note: 'A rolled chord, a downward-rolled chord, a non-arpeggiate bracket, then a glissando between two notes.',
    build: () =>
      score([
        new Measure([
          [
            arpChord([60, 64, 67, 72], Arpeggio.Normal),
            rest(Duration.Half),
            rest(Duration.Quarter),
          ],
        ]),
        new Measure([
          [arpChord([60, 64, 67, 72], Arpeggio.Down), rest(Duration.Half), rest(Duration.Quarter)],
        ]),
        new Measure([
          [
            arpChord([60, 64, 67, 72], Arpeggio.NonArpeggiate),
            rest(Duration.Half),
            rest(Duration.Quarter),
          ],
        ]),
        new Measure([[gliss(Duration.Half, 60, 'start'), gliss(Duration.Half, 76, 'stop')]]),
      ]),
  },
  {
    id: 'OTH-3',
    title: 'Multi-measure rest',
    note: 'Eight bars of silence collapsed to one. The H-bar sits on the middle line with the count above it.',
    build: () =>
      score([
        plain(60),
        new Measure([[rest(Duration.Whole)]]).withMultiMeasureRestCount(8),
        ...Array.from({ length: 7 }, () => new Measure([[rest(Duration.Whole)]])),
        plain(64),
      ]),
  },
  {
    id: 'OTH-4',
    title: 'Segno, coda and a D.C.',
    note: 'The navigation signs above the staff: a segno at the top of the passage, "D.S. al Coda" at the end of it, and the coda section.',
    build: () =>
      score([plain(60), plain(62), plain(64), plain(65)], { fifths: 0 }, (s) =>
        s
          .withMeasureMetadata(0, { roadmapDirections: ['Segno'] })
          .withMeasureMetadata(1, { roadmapDirections: ['To Coda'] })
          .withMeasureMetadata(2, { roadmapDirections: ['D.S. al Coda'] })
          .withMeasureMetadata(3, { roadmapDirections: ['Coda'] }),
      ),
  },
  {
    id: 'OTH-5',
    title: 'Tuplets',
    note: 'A triplet of eighths, a triplet with a rest in it, a quintuplet of sixteenths, and a triplet of quarters that needs a bracket.',
    build: () =>
      score([
        new Measure([
          [
            ...tuplet(3, 2, [
              note(Duration.Eighth, 67),
              note(Duration.Eighth, 69),
              note(Duration.Eighth, 71),
            ]),
            note(Duration.Half, 72),
            note(Duration.Quarter, 71),
          ],
        ]),
        new Measure([
          [
            ...tuplet(3, 2, [
              note(Duration.Eighth, 67),
              rest(Duration.Eighth),
              note(Duration.Eighth, 71),
            ]),
            note(Duration.Half, 72),
            note(Duration.Quarter, 71),
          ],
        ]),
        new Measure([
          [
            ...tuplet(5, 4, [
              note(Duration.Sixteenth, 65),
              note(Duration.Sixteenth, 67),
              note(Duration.Sixteenth, 69),
              note(Duration.Sixteenth, 71),
              note(Duration.Sixteenth, 72),
            ]),
            note(Duration.Half, 72),
            note(Duration.Quarter, 71),
          ],
        ]),
        new Measure([
          [
            ...tuplet(3, 2, [
              note(Duration.Quarter, 67),
              note(Duration.Quarter, 71),
              note(Duration.Quarter, 74),
            ]),
            note(Duration.Half, 72),
          ],
        ]),
      ]),
  },
  {
    id: 'OTH-6',
    title: 'Ties over a barline',
    note: 'A tie into the next bar, and one whose second half falls on the next system.',
    build: () =>
      score([
        new Measure([[note(Duration.Half, 67), tied(Duration.Half, 72, 'start')]]),
        new Measure([[tied(Duration.Half, 72, 'stop'), note(Duration.Half, 69)]]),
        plain(60),
        plain(62),
      ]),
    systems: 2,
  },
  {
    id: 'RPT-8',
    title: 'Repeat signs on staves that are not five lines',
    note: 'A one-line percussion staff and six-line tablature. The barline runs the staff\u2019s own height and the dots straddle its middle.',
    build: () =>
      new Score('Lines', '', { fifths: 0 }, [
        new Part('Drum', [new Staff(Clef.Percussion, [plain(60), plain(60), plain(60)], 1)]),
        new Part('Guitar', [new Staff(Clef.Treble, [plain(60), plain(62), plain(64)], 5)]),
      ])
        .withMeasureMetadata(1, { repeats: [{ type: 'start' }] })
        .withMeasureMetadata(2, { repeats: [{ type: 'end' }] }),
  },
  {
    id: 'RPT-9',
    title: 'Repeat endings below the staff',
    note: 'A vocal part often carries its endings under the staff, clear of the words above it.',
    build: () =>
      score([sparse(60), sparse(62), sparse(64), sparse(65)], { fifths: 0 }, (s) =>
        s
          .withMeasureMetadata(0, { repeats: [{ type: 'start' }] })
          .withMeasureMetadata(1, {
            volta: { type: 'start', numbers: [1], placement: 'below' },
          })
          .withMeasureMetadata(2, {
            volta: { type: 'stop', numbers: [1], placement: 'below' },
            repeats: [{ type: 'end' }],
          }),
      ),
  },
  {
    id: 'ORN-4',
    title: 'Two-note tremolo',
    note: 'The beams go between the two stems, and each note is written at the full value of the pair.',
    build: () =>
      score([
        new Measure([[trem(Duration.Half, 67, 2, 'start'), trem(Duration.Half, 72, 2, 'stop')]]),
        new Measure([[trem(Duration.Half, 60, 3, 'start'), trem(Duration.Half, 64, 3, 'stop')]]),
      ]),
  },
  {
    id: 'ORN-5',
    title: 'Fermatas over a rest and a barline',
    note: 'A fermata over a whole-bar rest, and one over the final barline \u2014 the sign that ends a piece.',
    build: () =>
      score([
        new Measure([[note(Duration.Half, 67), note(Duration.Half, 69)]]),
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Whole, undefined, true).copyWith({
                articulations: [Articulation.Fermata],
              }),
            ]),
          ],
        ]),
        new Measure([[art(Duration.Whole, 72, Articulation.Fermata)]]),
      ]),
  },
  {
    id: 'GRC-8',
    title: 'Grace notes before a chord and inside a beamed run',
    note: 'A grace before a chord with an accidental, and a grace dropped into the middle of a beamed group \u2014 the beam has to carry on over it.',
    build: () =>
      score([
        new Measure([
          [acc(Duration.Eighth, 71), chord(Duration.Half, [60, 64, 67]), rest(Duration.Half)],
        ]),
        new Measure([
          [
            note(Duration.Eighth, 67),
            acc(Duration.Eighth, 74),
            note(Duration.Eighth, 69),
            note(Duration.Eighth, 71),
            note(Duration.Eighth, 72),
            rest(Duration.Half),
          ],
        ]),
      ]),
  },
  // ── Other signs ────────────────────────────────────────────────────────────
  {
    id: 'ORN-1',
    title: 'Ornaments',
    note: 'Trill, mordent, inverted mordent, turn, inverted turn.',
    build: () =>
      score([
        new Measure([[orn(Duration.Half, 71, Ornament.Trill), note(Duration.Half, 72)]]),
        new Measure([[orn(Duration.Half, 71, Ornament.Mordent), note(Duration.Half, 72)]]),
        new Measure([[orn(Duration.Half, 71, Ornament.InvertedMordent), note(Duration.Half, 72)]]),
        new Measure([[orn(Duration.Half, 71, Ornament.Turn), note(Duration.Half, 72)]]),
        new Measure([[orn(Duration.Half, 71, Ornament.InvertedTurn), note(Duration.Half, 72)]]),
      ]),
  },
  {
    id: 'ORN-7',
    title: 'The Baroque ornament table',
    note: 'Schleifer, the Haydn ornament and a tremblement, beside the short trill they are usually met with. The Pralltriller is not a fourth sign here: SMuFL calls it `ornamentShortTrill` and it is what `InvertedMordent` already draws.',
    build: () =>
      score([
        new Measure([[orn(Duration.Half, 71, Ornament.Schleifer), note(Duration.Half, 72)]]),
        new Measure([[orn(Duration.Half, 71, Ornament.Haydn), note(Duration.Half, 72)]]),
        new Measure([[orn(Duration.Half, 71, Ornament.Tremblement), note(Duration.Half, 72)]]),
        new Measure([[orn(Duration.Half, 71, Ornament.InvertedMordent), note(Duration.Half, 72)]]),
      ]),
  },
  {
    id: 'ART-3',
    title: 'Fermatas by length, and the marks of weight',
    note: 'The round fermata says only "pause"; the angled one is a shorter hold, the square ones longer (Gould p. 118). Then the analytical marks — a soft accent, which swells inside the note rather than striking it, and the strong and weak beats of stress and unstress.',
    build: () =>
      score([
        new Measure([
          [
            art(Duration.Quarter, 72, Articulation.Fermata),
            fermata(Duration.Quarter, 72, 'short'),
            fermata(Duration.Quarter, 72, 'long'),
            fermata(Duration.Quarter, 72, 'veryLong'),
          ],
        ]),
        new Measure([
          [
            art(Duration.Quarter, 67, Articulation.SoftAccent),
            art(Duration.Quarter, 67, Articulation.Stress),
            art(Duration.Quarter, 67, Articulation.Unstress),
            art(Duration.Quarter, 67, Articulation.Accent),
          ],
        ]),
        // Below the note as well: SMuFL cuts each as a pair, not as one glyph flipped.
        new Measure([
          [
            art(Duration.Quarter, 76, Articulation.SoftAccent),
            art(Duration.Quarter, 76, Articulation.Stress),
            art(Duration.Quarter, 76, Articulation.Unstress),
            fermata(Duration.Quarter, 76, 'long'),
          ],
        ]),
      ]),
  },
  {
    id: 'ORN-2',
    title: 'Tremolo',
    note: 'One, two and three slashes through the stem, then a measured tremolo between two notes.',
    build: () =>
      score([
        new Measure([
          [
            orn(Duration.Quarter, 71, Ornament.Tremolo1),
            note(Duration.Half, 72),
            rest(Duration.Quarter),
          ],
        ]),
        new Measure([
          [
            orn(Duration.Quarter, 71, Ornament.Tremolo2),
            orn(Duration.Half, 72, Ornament.Tremolo3),
            rest(Duration.Quarter),
          ],
        ]),
      ]),
  },
  {
    id: 'ORN-3',
    title: 'Fermata, breath mark and caesura',
    note: 'A fermata over a note, a breath mark and a caesura.',
    build: () =>
      score([
        new Measure([
          [
            art(Duration.Half, 71, Articulation.Fermata),
            art(Duration.Half, 72, Articulation.BreathMark),
          ],
        ]),
        new Measure([[art(Duration.Half, 74, Articulation.Caesura), note(Duration.Half, 72)]]),
      ]),
  },
  {
    id: 'XML-1',
    title: 'Imported from MusicXML',
    note: 'The same elements as they arrive from a file rather than built by hand: a slashed and an unslashed grace, a beamed grace pair, the four ornaments, and a repeat with a one-bar first ending whose two halves are written on the same measure.',
    build: () => Score.fromJSON(new MusicXMLParser().parse(importedXml)),
    systems: 3,
  },
  {
    id: 'OTH-7',
    title: 'Trill with a wavy line, and an accidental above it',
    note: 'A trill held across several notes runs a wavy line to the end of it. An accidental above the sign says which note the trill goes to.',
    build: () =>
      score([
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Quarter, pitch(71)).copyWith({
                ornament: Ornament.Trill,
                ornamentDetails: { wavyLine: { type: 'start', number: 1 } },
              }),
            ]),
            note(Duration.Quarter, 71),
            note(Duration.Quarter, 71),
            new NoteSet([
              new Note(Duration.Quarter, pitch(71)).copyWith({
                ornamentDetails: { wavyLine: { type: 'stop', number: 1 } },
              }),
            ]),
          ],
        ]),
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Half, pitch(71)).copyWith({
                ornament: Ornament.Trill,
                ornamentDetails: { accidentalMarks: [{ accidental: Accidental.Sharp }] },
              }),
            ]),
            note(Duration.Half, 72),
          ],
        ]),
      ]),
  },
  {
    id: 'OTH-8',
    title: 'Cue notes',
    note: 'A cue passage is written small, like a grace note but with real duration, and it keeps its own beams and rests.',
    build: () =>
      score([
        new Measure([
          [
            cue(Duration.Eighth, 67),
            cue(Duration.Eighth, 69),
            cue(Duration.Eighth, 71),
            cue(Duration.Eighth, 72),
            note(Duration.Half, 74),
          ],
        ]),
        plain(60),
      ]),
  },
  {
    id: 'OTH-9',
    title: 'Pedal lines',
    note: 'A sustain pedal bracket under the staff, released and re-taken.',
    build: () =>
      new Score('Pedal', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Bass, [
            new Measure([
              [
                ped(Duration.Quarter, 48, 'start'),
                note(Duration.Quarter, 52),
                note(Duration.Quarter, 55),
                ped(Duration.Quarter, 52, 'stop'),
              ],
            ]),
            new Measure([[ped(Duration.Half, 45, 'start'), ped(Duration.Half, 50, 'stop')]]),
          ]),
        ]),
      ]),
  },
  {
    id: 'OTH-10',
    title: 'Laissez vibrer and a slash-notation bar',
    note: 'An l.v. tie hanging off a chord, and a bar written as rhythm slashes.',
    build: () =>
      score([
        new Measure([
          [
            new NoteSet(
              [60, 64, 67].map((m) =>
                new Note(Duration.Half, pitch(m)).copyWith({ laissezVibrer: true }),
              ),
            ),
            rest(Duration.Half),
          ],
        ]),
        plain(60).withSlashNotation(true),
      ]),
  },
  {
    id: 'RPT-10',
    title: 'A key change at a repeat, with a courtesy signature',
    note: 'The new key is announced at the end of the system before it. The repeat sign belongs at the barline, not past the courtesy signature.',
    build: () =>
      score(
        [sparse(60), sparse(62), sparse(64).withKeySignature({ fifths: 3 }), sparse(66)],
        { fifths: 0 },
        (s) =>
          s
            .withMeasureMetadata(1, { repeats: [{ type: 'end' }] })
            .withMeasureMetadata(2, { repeats: [{ type: 'start' }] }),
      ),
    perLine: 2,
    systems: 2,
  },
  {
    id: 'RPT-11',
    title: 'A repeat ending that reaches a courtesy signature',
    note: 'The bracket stops at the barline, not at the far side of the courtesy key the bar reserves room for.',
    build: () =>
      score(
        [sparse(60), sparse(62), sparse(64), sparse(66).withKeySignature({ fifths: 2 })],
        { fifths: 0 },
        (s) =>
          s
            .withMeasureMetadata(0, { repeats: [{ type: 'start' }] })
            .withMeasureMetadata(1, {
              volta: { type: 'both', numbers: [1] },
              repeats: [{ type: 'end' }],
            })
            .withMeasureMetadata(2, { volta: { type: 'both', numbers: [2] } }),
      ),
    perLine: 3,
    systems: 2,
  },
  {
    id: 'GRC-9',
    title: 'A dotted grace note, and a grace tied to its principal',
    note: 'A dotted appoggiatura carries its dot at grace size, and a grace tied to the note it decorates is a written-out anticipation.',
    build: () =>
      score([
        graceBar(
          new NoteSet([
            new Note(Duration.Eighth, pitch(71), false, 1).copyWith({
              isGrace: true,
              grace: { slash: false },
            }),
          ]),
          72,
        ),
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Eighth, pitch(72)).copyWith({
                isGrace: true,
                grace: { slash: true },
                tieSpans: [{ placement: 'start', number: 1 }],
              }),
            ]),
            new NoteSet([
              new Note(Duration.Quarter, pitch(72)).copyWith({
                tieSpans: [{ placement: 'stop', number: 1 }],
              }),
            ]),
            rest(Duration.Half),
            rest(Duration.Quarter),
          ],
        ]),
      ]),
  },
  {
    id: 'GRC-10',
    title: 'Grace notes on a percussion staff',
    note: 'A flam: a single grace stroke before the principal, on a one-line staff.',
    build: () =>
      new Score('Drum', '', { fifths: 0 }, [
        new Part('Snare', [
          new Staff(
            Clef.Percussion,
            [
              graceBar(acc(Duration.Eighth, 60), 60),
              graceBar([acc(Duration.Eighth, 60), acc(Duration.Eighth, 60)], 60),
            ],
            1,
          ),
        ]),
      ]),
  },
  {
    id: 'GRC-11',
    title: 'Slurred grace notes in two voices',
    note: 'Gould p. 125: a grace slur runs head to head on the notehead side. Bar 1: graces in both voices, a sixth apart — the upper voice keeps the gap, the lower slurs beneath. Bar 2: principals a second apart, too close for the gap, so both go outward. Bar 3: a grace in the upper voice only. No slur may end on the other voice’s note, or loop around it.',
    build: () =>
      score([
        new Measure([
          [slurredGrace(76), slurredPrincipal(Duration.Half, 74), note(Duration.Half, 72)],
          [slurredGrace(67), slurredPrincipal(Duration.Half, 65), note(Duration.Half, 64)],
        ]),
        new Measure([
          [slurredGrace(74), slurredPrincipal(Duration.Half, 72), note(Duration.Half, 72)],
          [slurredGrace(72), slurredPrincipal(Duration.Half, 71), note(Duration.Half, 67)],
        ]),
        new Measure([
          [slurredGrace(76), slurredPrincipal(Duration.Half, 74), note(Duration.Half, 72)],
          [note(Duration.Half, 65), note(Duration.Half, 64)],
        ]),
      ]),
    perLine: 3,
    systems: 2,
  },
  {
    id: 'RPT-13',
    title: 'A second ending the file never closes',
    note: 'Endings 1 and 2, then a new repeated section. The second ending is started and never stopped, as in the library’s Für Elise; it must end, open, at the bar before the forward repeat rather than run over the next section.',
    build: () =>
      score(
        [plain(60), plain(62), plain(64), plain(65), plain(67), plain(69)],
        { fifths: 0 },
        (s) =>
          s
            .withMeasureMetadata(1, {
              repeats: [{ type: 'end' }],
              volta: { type: 'both', numbers: [1] },
            })
            .withMeasureMetadata(2, { volta: { type: 'start', numbers: [2] } })
            .withMeasureMetadata(3, { repeats: [{ type: 'start' }] })
            .withMeasureMetadata(5, { repeats: [{ type: 'end' }] }),
      ),
    perLine: 3,
    systems: 2,
  },
  {
    id: 'RPT-12',
    title: 'A courtesy key signature at a system end, with no repeat',
    note: 'The control for RPT-10: the same key change without a repeat sign at the barline.',
    build: () =>
      score([sparse(60), sparse(62), sparse(64).withKeySignature({ fifths: 3 }), sparse(66)]),
    perLine: 2,
    systems: 2,
  },
  {
    id: 'DYN-1',
    title: 'Dynamic markings',
    note: 'The eight the model carries, set on one line. Engraved dynamics are their own letterforms — not a serif italic f — and they share a baseline so a passage of them does not bob up and down.',
    build: () =>
      score([
        new Measure([
          [
            dyn(Duration.Quarter, 67, Dynamic.PPP),
            dyn(Duration.Quarter, 69, Dynamic.PP),
            dyn(Duration.Quarter, 71, Dynamic.P),
            dyn(Duration.Quarter, 72, Dynamic.MP),
          ],
        ]),
        new Measure([
          [
            dyn(Duration.Quarter, 72, Dynamic.MF),
            dyn(Duration.Quarter, 71, Dynamic.F),
            dyn(Duration.Quarter, 69, Dynamic.FF),
            dyn(Duration.Quarter, 67, Dynamic.FFF),
          ],
        ]),
        new Measure([[dyn(Duration.Half, 67, Dynamic.SFZ), dyn(Duration.Half, 72, Dynamic.FP)]]),
      ]),
    perLine: 3,
  },
  {
    id: 'DYN-2',
    title: 'Time signatures',
    note: 'Common and cut time, a simple meter, a compound one, a two-digit numerator and an additive one.',
    build: () =>
      score(
        [plain(60), plain(62).withKeySignature(undefined), plain(64), plain(65), plain(67)],
        { fifths: 0 },
        (s) =>
          s
            .withMeasureMetadata(0, { timeSignature: { beats: 4, beatType: 4, symbol: 'common' } })
            .withMeasureMetadata(1, { timeSignature: { beats: 2, beatType: 2, symbol: 'cut' } })
            .withMeasureMetadata(2, { timeSignature: { beats: 6, beatType: 8 } })
            .withMeasureMetadata(3, { timeSignature: { beats: 12, beatType: 8 } })
            .withMeasureMetadata(4, {
              timeSignature: { beats: 7, beatType: 8, beatGroups: [2, 2, 3] },
            }),
      ),
    perLine: 5,
  },
  {
    id: 'SIZ-1',
    title: 'A staff engraved smaller than the score',
    note: 'A cue-sized staff above a full-size one. Everything inside the small staff shrinks together \u2014 lines, noteheads, stems, beams, clef and signature \u2014 while the page and the gap between the staves stay in the score\u2019s own unit.',
    build: () =>
      new Score('Sizes', '', { fifths: 0 }, [
        new Part('Cue', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                note(Duration.Eighth, 72),
                note(Duration.Eighth, 74),
                note(Duration.Eighth, 76),
                note(Duration.Eighth, 77),
                note(Duration.Half, 79),
              ],
            ]),
            plain(72),
          ]).withSizeScale(0.7),
        ]),
        new Part('Flute', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                note(Duration.Eighth, 60),
                note(Duration.Eighth, 62),
                note(Duration.Eighth, 64),
                note(Duration.Eighth, 65),
                note(Duration.Half, 67),
              ],
            ]),
            plain(60),
          ]),
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'ORN-6',
    title: 'A fermata on a barline',
    note: 'The pause belongs to the silence at the end of the section, not to the last note before it, so the sign sits over the barline. Bar 2 closes a section; bar 4 carries an inverted one below the staff.',
    build: () =>
      score([sparse(60), sparse(62), sparse(64), sparse(66)], { fifths: 0 }, (s) =>
        s
          .withMeasureMetadata(1, { barlineFermata: {} })
          .withMeasureMetadata(3, { barlineFermata: { placement: 'below' } }),
      ),
    perLine: 4,
  },
  {
    id: 'POL-1',
    title: 'Polymeter \u2014 3/4 against 6/8',
    note: 'Two parts writing the same six eighths differently. Each states its own signature and beams by its own meter: the upper staff in threes, the lower in twos.',
    build: () => {
      const sixEighths = (base: number) =>
        new Measure([[0, 2, 4, 5, 7, 9].map((step) => note(Duration.Eighth, base + step))]);

      return new Score('Polymeter', '', { fifths: 0 }, [
        new Part('Flute', [
          new Staff(Clef.Treble, [
            sixEighths(72).withTimeSignature({ beats: 6, beatType: 8 }),
            sixEighths(72),
          ]),
        ]),
        new Part('Viola', [new Staff(Clef.Alto, [sixEighths(55), sixEighths(55)])]),
      ]).withMeasureMetadata(0, { timeSignature: { beats: 3, beatType: 4 } });
    },
    perLine: 2,
  },
  {
    id: 'KEY-1',
    title: 'A non-traditional key signature',
    note: 'F\u266f and C\u266f against B\u266d and E\u266d \u2014 a signature no number of fifths can reach, so it is written out accidental by accidental. Gould p. 91: each sign stands in the octave the traditional signature writes that letter in.',
    build: () => score([sparse(65), sparse(67), sparse(69), sparse(71)], BARTOK_KEY),
    perLine: 4,
  },
  {
    id: 'KEY-2',
    title: 'Changing into a non-traditional signature',
    note: 'A major for two bars, then the mixed signature. Only G\u266f is cancelled \u2014 it is the one accidental the new signature drops; F\u266f and C\u266f are restated rather than cancelled and rewritten.',
    build: () =>
      score([sparse(69), sparse(71), sparse(65).withKeySignature(BARTOK_KEY), sparse(67)], {
        fifths: 3,
      }),
    perLine: 4,
  },
  {
    id: 'KEY-3',
    title: 'A microtonal key signature',
    note: 'Maqam Rast on C: E and B each a quarter-tone flat. The half-flat is the flat reversed \u2014 a sign no `fifths` can name and no MIDI pitch can sound, which is why the signature carries the alteration as a number.',
    build: () => score([sparse(60), sparse(62), sparse(64), sparse(65)], RAST_KEY),
    perLine: 4,
  },
  {
    id: 'KEY-4',
    title: 'The same custom signature in four clefs',
    note: 'Each clef writes the chain in its own octaves, and a signature stated by letter has to follow the same table \u2014 otherwise the alto and tenor staves put their accidentals off the staff.',
    build: () =>
      new Score('Custom key', '', BARTOK_KEY, [
        new Part('Flute', [new Staff(Clef.Treble, [sparse(72), sparse(74)])]),
        new Part('Viola', [new Staff(Clef.Alto, [sparse(60), sparse(62)])]),
        new Part('Trombone', [new Staff(Clef.Tenor, [sparse(53), sparse(55)])]),
        new Part('Cello', [new Staff(Clef.Bass, [sparse(48), sparse(50)])]),
      ]),
    perLine: 2,
  },
  {
    id: 'NHD-1',
    title: 'Every notehead shape, at every duration that changes it',
    note: 'Semibreve, minim and crotchet of each shape. The whole point of a SMuFL font is that these are seven different engraved glyphs rather than one outline filled or stroked \u2014 and the cross is deliberately duration-independent, since the font\u2019s whole and half X heads are an X inside an oval, which is not what percussion writing uses.',
    build: () => {
      const shapes = [
        NoteheadShape.Normal,
        NoteheadShape.Cross,
        NoteheadShape.Diamond,
        NoteheadShape.Triangle,
        NoteheadShape.Square,
        NoteheadShape.CircleX,
        NoteheadShape.Slash,
      ];

      // One bar per shape: semibreve, then minim, then two crotchets, so each glyph is shown
      // at every duration that selects a different one.
      const barFor = (shape: NoteheadShape) =>
        new Measure([
          [new NoteSet([new Note(Duration.Whole, pitch(67)).copyWith({ notehead: shape })])],
        ]);

      const pairBar = (shape: NoteheadShape) =>
        new Measure([
          [
            new NoteSet([new Note(Duration.Half, pitch(67)).copyWith({ notehead: shape })]),
            new NoteSet([new Note(Duration.Quarter, pitch(67)).copyWith({ notehead: shape })]),
            new NoteSet([new Note(Duration.Quarter, pitch(67)).copyWith({ notehead: shape })]),
          ],
        ]);

      return score(shapes.flatMap((shape) => [barFor(shape), pairBar(shape)]));
    },
    perLine: 4,
    systems: 4,
  },
  {
    id: 'ACC-1',
    title: 'Every accidental, plain and cautionary',
    note: 'The five ordinary signs, the four quarter-tone ones, and the same again inside the font\u2019s own parentheses and brackets \u2014 which are cut to clear a sharp and weighted to match it, where the hand-drawn version borrows a serif face\u2019s punctuation.',
    build: () => {
      const DIATONIC = [0, 2, 4, 5, 7, 9, 11];
      const altered = (step: number, alter: number, octave = 4) =>
        new Pitch((octave + 1) * 12 + DIATONIC[step] + alter, step, alter, octave);

      /** A note whose sign is stated outright, so the quarter-tone ones can be shown at all. */
      const signed = (step: number, accidental: Accidental, display?: object, octave = 4) =>
        new NoteSet([
          new Note(Duration.Quarter, altered(step, 0, octave)).copyWith({
            accidental,
            // `editorial` forces the sign without an enclosure, which is the only way to show
            // a quarter-tone one: no pitch can carry a fractional alteration for it to derive.
            accidentalDisplay: display ?? { editorial: true },
          }),
        ]);

      const derived = (step: number, alter: number) =>
        new NoteSet([new Note(Duration.Quarter, altered(step, alter))]);

      return score([
        new Measure([
          [derived(0, 1), derived(1, -1), signed(2, Accidental.Natural), derived(3, 2)],
        ]),
        new Measure([
          [
            derived(4, -2),
            signed(5, Accidental.QuarterSharp),
            signed(6, Accidental.QuarterFlat),
            signed(0, Accidental.ThreeQuartersSharp),
          ],
        ]),
        new Measure([
          [
            signed(1, Accidental.ThreeQuartersFlat),
            signed(2, Accidental.Sharp, { parenthesized: true }),
            signed(3, Accidental.Flat, { parenthesized: true }),
            signed(4, Accidental.DoubleFlat, { parenthesized: true }),
          ],
        ]),
        new Measure([
          [
            signed(5, Accidental.Sharp, { bracketed: true }),
            signed(6, Accidental.Natural, { bracketed: true }),
            signed(0, Accidental.DoubleSharp, { bracketed: true }),
            signed(5, Accidental.Natural, undefined, 5),
          ],
        ]),
      ]);
    },
    perLine: 4,
    systems: 2,
  },
  {
    id: 'PED-1',
    title: 'The lettered pedal marking',
    note: 'The `Ped.` sign and its release, which is the pedal style the bracket cases do not exercise. Engraved it is a piece of script lettering, not the word set in a text face \u2014 which is what it was before the font.',
    build: () =>
      score([
        new Measure([
          [
            pedText(Duration.Quarter, 67, 'start'),
            note(Duration.Quarter, 69),
            note(Duration.Quarter, 71),
            pedText(Duration.Quarter, 72, 'stop'),
          ],
        ]),
        new Measure([[pedText(Duration.Half, 74, 'start'), pedText(Duration.Half, 76, 'stop')]]),
      ]),
    perLine: 2,
  },
  {
    id: 'LDG-1',
    title: 'Ledger lines above and below',
    note: 'Bravura `legerLineExtension` 0.4: a ledger line reaches 0.4 staff spaces past the notehead on each side, so its length follows the head rather than being a constant. The semibreve is half again as wide as a black head and its lines have to be longer to match.',
    build: () =>
      score([
        new Measure([
          [
            note(Duration.Quarter, 88),
            note(Duration.Quarter, 91),
            note(Duration.Quarter, 43),
            note(Duration.Quarter, 40),
          ],
        ]),
        new Measure([[new NoteSet([new Note(Duration.Whole, pitch(91))])]]),
      ]),
    perLine: 2,
  },
  {
    id: 'LDG-2',
    title: 'Ledger lines under a grace note',
    note: 'A grace note is drawn at 70%, so its ledger lines are 70% as long \u2014 they used to be full length, a stub of head with a long line either side of it.',
    build: () =>
      score([
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Eighth, pitch(88)).copyWith({
                isGrace: true,
                grace: { slash: true },
              }),
            ]),
            note(Duration.Quarter, 86),
            note(Duration.Half, 84),
            rest(Duration.Quarter),
          ],
        ]),
      ]),
  },
  {
    id: 'SLR-1',
    title: 'Slur weight and taper',
    note: 'Bravura `slurMidpointThickness` 0.22 and `slurEndpointThickness` 0.1. The curve swells toward the middle and ends blunt (Gould p. 105); it used to measure 0.1125 at the apex and taper to nothing.',
    build: () =>
      score([
        new Measure([
          [
            slurred(Duration.Quarter, 67, 'start'),
            slurred(Duration.Half, 72, 'stop'),
            rest(Duration.Quarter),
          ],
        ]),
        new Measure([[slurred(Duration.Half, 76, 'start'), slurred(Duration.Half, 69, 'stop')]]),
      ]),
    perLine: 2,
  },
  {
    id: 'PRC-1',
    title: 'A kit drawn from the percussion map',
    note: 'Every note here names its drum and none states a notehead \u2014 which is what an import gives us, MusicXML carrying the two in separate elements. The part\u2019s map supplies the shape: crosses on the hi-hat, ride and crash, a diamond on the ride bell, ordinary heads on snare, toms and kick. Before, all nine drew identically.',
    build: () =>
      new Score('Drum', '', { fifths: 0 }, [
        new Part('Drum kit', [
          new Staff(Clef.Percussion, [
            // Metal: crash, closed hi-hat, ride, ride bell.
            new Measure([[drum(49, 81), drum(42, 79), drum(51, 77), drum(53, 76)]]),
            // Drums: high tom, snare, low tom, kick.
            new Measure([[drum(50, 76), drum(38, 72), drum(45, 69), drum(36, 64)]]),
          ]),
        ]).withPercussionMap(DEFAULT_PERCUSSION_MAP),
      ]),
    perLine: 2,
  },
  {
    id: 'SLR-2',
    title: 'A slur arches in proportion to its span',
    note: 'Gould p. 107: a slur’s depth grows with its length. Four slurs over the same music — two notes, four, a bar, and two bars — so a curve that stops deepening is obvious against the one beside it.',
    build: () =>
      score([
        new Measure([
          [
            slurred(Duration.Quarter, 65, 'start'),
            slurred(Duration.Quarter, 67, 'stop'),
            slurred(Duration.Quarter, 69, 'start'),
            slurred(Duration.Quarter, 67, 'stop'),
          ],
        ]),
        new Measure([
          [
            slurred(Duration.Quarter, 65, 'start'),
            note(Duration.Quarter, 69),
            note(Duration.Quarter, 72),
            slurred(Duration.Quarter, 69, 'stop'),
          ],
        ]),
        new Measure([
          [
            slurred(Duration.Quarter, 65, 'start'),
            note(Duration.Quarter, 67),
            note(Duration.Quarter, 69),
            note(Duration.Quarter, 71),
          ],
        ]),
        new Measure([
          [
            note(Duration.Quarter, 72),
            note(Duration.Quarter, 71),
            note(Duration.Quarter, 69),
            slurred(Duration.Quarter, 67, 'stop'),
          ],
        ]),
      ]),
    perLine: 4,
  },
  {
    id: 'SLR-3',
    title: 'A slur clear of what it spans',
    note: 'The curve has to clear every notehead and stem under it, not ride along them. An arch that stops growing is pushed bodily off the notes instead, and a slur drawn as a straight line held clear reads as a line.',
    build: () =>
      score([
        new Measure([
          [
            slurred(Duration.Eighth, 65, 'start'),
            note(Duration.Eighth, 76),
            note(Duration.Eighth, 74),
            note(Duration.Eighth, 77),
            note(Duration.Eighth, 72),
            note(Duration.Eighth, 76),
            note(Duration.Eighth, 74),
            slurred(Duration.Eighth, 65, 'stop'),
          ],
        ]),
        new Measure([
          [
            slurred(Duration.Eighth, 72, 'start'),
            note(Duration.Eighth, 60),
            note(Duration.Eighth, 62),
            note(Duration.Eighth, 59),
            note(Duration.Eighth, 64),
            note(Duration.Eighth, 60),
            note(Duration.Eighth, 62),
            slurred(Duration.Eighth, 72, 'stop'),
          ],
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'SLR-4',
    title: 'A steep two-note slur keeps its curve',
    note: 'Gould p. 112. Two sixteenths an octave apart, rising and falling, the shape of Für Elise bar 14. Pushed straight up or down, the arch of a slur this steep lies almost along its own chord and reads as a thin straight stroke; it has to stand off the line between its ends and swell across it.',
    build: () =>
      score([
        new Measure([
          [
            slurred(Duration.Sixteenth, 64, 'start'),
            slurred(Duration.Sixteenth, 76, 'stop'),
            rest(Duration.Eighth),
            slurred(Duration.Sixteenth, 76, 'start'),
            slurred(Duration.Sixteenth, 88, 'stop'),
            rest(Duration.Eighth),
            slurred(Duration.Sixteenth, 84, 'start'),
            slurred(Duration.Sixteenth, 67, 'stop'),
            rest(Duration.Eighth),
            rest(Duration.Quarter),
          ],
        ]),
      ]),
  },
  {
    id: 'SLR-5',
    title: 'Slurs between the hands, and outward on the lower staff',
    note: 'Bar 1: a rising figure slurred from the left hand into the right, as the Moonlight Sonata writes its arpeggios — one slur joining two staves, not two halves running off the system. Bar 2: a left-hand slur over mixed stems goes below, away from the right hand, rather than into the gap between them.',
    build: () =>
      new Score('Slurs', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                rest(Duration.Quarter),
                rest(Duration.Eighth),
                note(Duration.Eighth, 72),
                slurred(Duration.Eighth, 76, 'stop'),
                rest(Duration.Eighth),
              ],
            ]),
            new Measure([[note(Duration.Half, 76), note(Duration.Half, 74)]]),
          ]),
          new Staff(Clef.Bass, [
            new Measure([
              [
                slurred(Duration.Eighth, 45, 'start'),
                note(Duration.Eighth, 52),
                note(Duration.Eighth, 57),
                rest(Duration.Eighth),
                rest(Duration.Quarter),
              ],
            ]),
            new Measure([
              [
                slurred(Duration.Quarter, 43, 'start'),
                note(Duration.Quarter, 55),
                note(Duration.Quarter, 60),
                slurred(Duration.Quarter, 48, 'stop'),
              ],
            ]),
          ]),
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'SLR-6',
    title: 'Slurs turned outward where the hands share a dynamic',
    note: 'A grand staff with an mf on the shared line between the hands. The right hand’s stems point up and the left hand’s down, so both slurs would face the gap and start inside the letters; with the line taken, each goes to the outside instead.',
    build: () =>
      new Score('Slurs', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                new NoteSet([
                  new Note(Duration.Quarter, pitch(64)).copyWith({
                    dynamic: Dynamic.MF,
                    slurs: [{ placement: 'start', number: 1 }],
                  }),
                ]),
                note(Duration.Quarter, 65),
                note(Duration.Quarter, 67),
                slurred(Duration.Quarter, 69, 'stop'),
              ],
            ]),
          ]),
          new Staff(Clef.Bass, [
            new Measure([
              [
                slurred(Duration.Quarter, 57, 'start'),
                note(Duration.Quarter, 55),
                note(Duration.Quarter, 53),
                slurred(Duration.Quarter, 52, 'stop'),
              ],
            ]),
          ]),
        ]),
      ]),
  },
  {
    id: 'SLR-7',
    title: 'A slur on a note with an accidental',
    note: 'Gould p. 110: a slur starts and ends on its notehead, and the accidental to the left of the head is not in its way. Each bar slurs a plain note and then the same note altered, and the two slurs should match. Bar 1: a slur leaves a B flat. Bar 2: a slur arrives on one. Bar 3: an F sharp, slurred underneath. A note used to claim the full height of its accidental, so a slur leaving a B flat started above the top of the flat, two spaces off its note. A natural or a sharp sits close enough to its head that its box still lifted the slur after that, until a slur end learned to ignore its own note’s accidental.',
    build: () =>
      score([
        new Measure([
          [
            slurred(Duration.Quarter, 83, 'start'),
            slurred(Duration.Quarter, 76, 'stop'),
            slurredSpelled(82, 6, -1, 5, 'start'),
            slurred(Duration.Quarter, 76, 'stop'),
          ],
        ]),
        new Measure([
          [
            slurred(Duration.Quarter, 76, 'start'),
            slurred(Duration.Quarter, 83, 'stop'),
            slurred(Duration.Quarter, 76, 'start'),
            slurredSpelled(82, 6, -1, 5, 'stop'),
          ],
        ]),
        new Measure([
          [
            slurred(Duration.Quarter, 65, 'start'),
            slurred(Duration.Quarter, 69, 'stop'),
            slurredSpelled(66, 3, 1, 4, 'start'),
            slurred(Duration.Quarter, 69, 'stop'),
          ],
        ]),
      ]),
    perLine: 2,
    systems: 2,
  },
  {
    id: 'BEA-1',
    title: 'Beam slant follows the interval',
    note: 'Gould p. 17 reads a beam’s slant off the interval between the outer notes of the group, not off where the stems happen to end: a second slants a quarter space, a third or fourth a half, a fifth or sixth a whole one, a seventh or octave one and a half. Eight groups, rising a second to an octave and then falling.',
    build: () =>
      score([
        new Measure([
          [
            ...pairBeam(1, 65, 2),
            ...pairBeam(2, 65, 4),
            ...pairBeam(3, 65, 7),
            ...pairBeam(4, 65, 9),
          ],
        ]),
        new Measure([
          [
            ...pairBeam(5, 65, 11),
            ...pairBeam(6, 65, 12),
            ...pairBeam(7, 72, -1),
            ...pairBeam(8, 72, -5),
          ],
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'BEA-2',
    title: 'A beam clear of the notes under it',
    note: 'A group whose middle reaches past its outer notes cannot tilt to meet them: the slant is capped, so the beam has to move clear instead. Every stem has to keep a usable length, the shortest included.',
    build: () =>
      score([
        new Measure([[...run(60, [0, 12, 2, 11, 4, 9, 5, 7])]]),
        new Measure([[...run(60, [12, 0, 11, 2, 9, 4, 7, 5])]]),
      ]),
    perLine: 2,
  },
  {
    id: 'BEA-3',
    title: 'Secondary beams broken at the beat',
    note: 'Eight sixteenths under one primary beam. The first bar breaks the secondary beam at the half, as an edition does; the second leaves it running, which is what an import that beams a whole bar at once asks for. Both are drawn, so a change to either shows.',
    build: () =>
      score([
        new Measure([[...sixteenthRun(1, 65, [0, 2, 4, 7, 9, 7, 4, 2], 4)]]),
        new Measure([[...sixteenthRun(2, 65, [0, 2, 4, 7, 9, 7, 4, 2])]]),
      ]),
    perLine: 2,
  },
  {
    id: 'BEA-4',
    title: 'Fractional beams',
    note: 'A dotted eighth and a sixteenth: the short note carries a hook rather than a beam of its own, and the hook points back into the group. Drawn both ways round — the short note last, where the hook points back, and first, where it points forward.',
    build: () =>
      score([
        new Measure([
          [
            ...hookPair(11, 67, 69),
            ...hookPair(12, 71, 72),
            ...hookPair(13, 74, 72),
            ...hookPair(14, 71, 69),
          ],
        ]),
        new Measure([
          [
            ...hookPair(15, 67, 69, true),
            ...hookPair(16, 71, 72, true),
            ...hookPair(17, 74, 72, true),
            ...hookPair(18, 71, 69, true),
          ],
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'BEA-5',
    title: 'A beam spanning two staves',
    note: 'The lowest note of each group is written on the lower staff and the other two on the upper, as Op. 27 writes its arpeggio. Gould (p. 316) sets such a beam in the gap between the staves: the upper staff’s notes stem down to it, the lower staff’s stem up, and the slant stays shallow — the notes are an octave and more apart, so their contour is no guide. The beam then moves off the middle of the gap until the shortest stem on each side is the same. Run from one staff’s notes to the other’s, it cut diagonally through the upper staff at the slope of the arpeggio.',
    build: () => {
      const beamed = (midi: number, group: number) =>
        new NoteSet([new Note(Duration.Eighth, pitch(midi)).copyWith({ beamGroup: group })]);

      const upper = new Measure([
        [
          rest(Duration.Eighth),
          beamed(60, 201),
          beamed(63, 201),
          rest(Duration.Eighth),
          beamed(60, 202),
          beamed(63, 202),
          rest(Duration.Quarter),
        ],
      ]);

      const lower = new Measure([
        [
          beamed(56, 201),
          rest(Duration.Eighth),
          rest(Duration.Eighth),
          beamed(53, 202),
          rest(Duration.Eighth),
          rest(Duration.Eighth),
          rest(Duration.Quarter),
        ],
      ]);

      return new Score('Cross-staff', '', { fifths: 0 }, [
        new Part('Piano', [new Staff(Clef.Treble, [upper]), new Staff(Clef.Bass, [lower])]),
      ]);
    },
    perLine: 1,
  },
  {
    id: 'BEA-7',
    title: 'Feathered beams',
    note: 'The stack opens through the group instead of running parallel, so the shape itself says the tempo is moving: `accel` widens left to right and `rit` narrows. The notes keep their written values — the fan is a picture of the change, not a count of anything, which is why it shows three beams at the open end whatever the value is.',
    build: () => {
      const fanned = (midi: number, group: number, fan: 'accel' | 'rit') =>
        new NoteSet([
          new Note(Duration.Eighth, pitch(midi)).copyWith({ beamGroup: group, beamFan: fan }),
        ]);

      const run = (base: number, group: number, fan: 'accel' | 'rit') =>
        [0, 2, 4, 5, 7, 5, 4, 2].map((step) => fanned(base + step, group, fan));

      return score([new Measure([run(60, 301, 'accel')]), new Measure([run(60, 302, 'rit')])]);
    },
    perLine: 1,
  },
  {
    id: 'BEA-6',
    title: 'Dynamics where a cross-staff beam fills the gap',
    note: 'The hairpin belongs between the hands, but here there is nothing between them: the beam sits in the middle of the gap and its stems run from there out to the notes on both staves. Clearing the beam alone left the wedge drawn across every stem hanging off it — on the audit corpus two hairpins crossed five stems each. With the gap full the dynamics leave it and go under the instrument (Gould p. 105).',
    build: () => {
      const beamed = (midi: number, group: number) =>
        new NoteSet([new Note(Duration.Eighth, pitch(midi)).copyWith({ beamGroup: group })]);

      const upper = new Measure([
        [
          rest(Duration.Eighth),
          beamed(72, 211),
          beamed(76, 211),
          rest(Duration.Eighth),
          beamed(72, 212),
          beamed(76, 212),
          rest(Duration.Quarter),
        ],
      ]);

      // The hairpin hangs on the lower staff, which is where a keyboard score writes it.
      const lower = new Measure([
        [
          beamed(45, 211).withHairpin({ type: HairpinType.Crescendo, placement: 'start' }),
          rest(Duration.Eighth),
          rest(Duration.Eighth),
          beamed(43, 212),
          rest(Duration.Eighth),
          rest(Duration.Eighth),
          rest(Duration.Quarter).withHairpin({
            type: HairpinType.Crescendo,
            placement: 'stop',
          }),
        ],
      ]);

      return new Score('Cross-staff dynamics', '', { fifths: 0 }, [
        new Part('Piano', [new Staff(Clef.Treble, [upper]), new Staff(Clef.Bass, [lower])]),
      ]);
    },
    perLine: 1,
  },
  {
    id: 'MET-1',
    title: 'An unmetered bar',
    note: 'Chant, a cadenza and most music written after 1950 are barred by phrase and not by beat: the barline is a breath, and how much time sits between two of them is the composer\u2019s business. The bar holds what is written in it, prints no meter, and is never reported as over- or under-full \u2014 so nothing pads it to a length it never had. The bars either side of it still answer to the score\u2019s 4/4.',
    build: () =>
      score([
        new Measure([
          [note(Duration.Quarter, 67), note(Duration.Half, 69), note(Duration.Quarter, 71)],
        ]),
        // Seven eighths, which is no meter this score is in.
        new Measure([
          [72, 74, 76, 77, 79, 77, 76].map((midi) => note(Duration.Eighth, midi)),
        ]).withUnmetered(true),
        new Measure([[note(Duration.Whole, 72)]]),
      ]),
    perLine: 3,
  },
  {
    id: 'LIN-1',
    title: 'Lines with the writer\u2019s own words',
    note: 'The named spanners \u2014 ottava, pedal, hairpin \u2014 cover the signs every score uses. This is for the rest: an instruction held across a phrase, a bracket marking a motif. Hooks turn toward the music, so one above the staff reaches down and one below reaches up (Gould p. 137); a line that only carries an instruction is written plain.',
    build: () => {
      const line = (midi: number, bracket: BracketLine) =>
        new NoteSet([new Note(Duration.Quarter, pitch(midi)).copyWith({ bracketLine: bracket })]);

      return score([
        new Measure([
          [
            line(72, { placement: 'start', text: 'sul pont.', lineType: 'dashed' }),
            note(Duration.Quarter, 74),
            note(Duration.Quarter, 76),
            line(74, { placement: 'stop' }),
          ],
        ]),
        new Measure([
          [
            line(72, { placement: 'start', text: 'rit.', lineType: 'dotted', lineEnd: 'none' }),
            note(Duration.Quarter, 71),
            note(Duration.Quarter, 69),
            line(67, { placement: 'stop', lineEnd: 'none' }),
          ],
        ]),
        new Measure([
          [
            line(64, { placement: 'start', lineEnd: 'down', placementSide: 'below' }),
            note(Duration.Quarter, 65),
            note(Duration.Quarter, 67),
            line(65, { placement: 'stop', placementSide: 'below' }),
          ],
        ]),
      ]);
    },
    perLine: 3,
  },
  {
    id: 'TIE-1',
    title: 'Ties on a chord fan outward',
    note: 'A chord’s ties do not all curve the same way: the notes above the middle arch over, those below arch under, so no tie runs through the notehead beyond it (Gould p. 63).',
    build: () =>
      score([
        new Measure([
          [
            tiedChord(Duration.Half, [60, 64, 67, 72], 'start'),
            tiedChord(Duration.Half, [60, 64, 67, 72], 'stop'),
          ],
        ]),
        new Measure([
          [
            tiedChord(Duration.Half, [55, 59, 62], 'start'),
            tiedChord(Duration.Half, [55, 59, 62], 'stop'),
          ],
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'TIE-2',
    title: 'A tie broken by a system break',
    note: 'Two short curves, one leaving the note at the end of one system and one arriving at it on the next (Gould p. 64) — not a line drawn to the edge of the system, which is what it was.',
    build: () =>
      score([
        new Measure([[note(Duration.Half, 64), tied(Duration.Half, 67, 'start')]]),
        new Measure([[tied(Duration.Half, 67, 'stop'), note(Duration.Half, 64)]]),
      ]),
    perLine: 1,
    systems: 2,
  },
  {
    id: 'TUP-1',
    title: 'Tuplet bracket and figure',
    note: 'A triplet of unbeamed quarters takes a bracket and its number; a beamed triplet of eighths takes the number alone, the beam already showing the group. Both sit outside the stems.',
    build: () =>
      score([
        new Measure([
          [
            ...tuplet(3, 2, [
              note(Duration.Quarter, 65),
              note(Duration.Quarter, 67),
              note(Duration.Quarter, 69),
            ]),
            rest(Duration.Quarter),
          ],
        ]),
        new Measure([
          [
            ...tuplet(3, 2, [
              note(Duration.Eighth, 65),
              note(Duration.Eighth, 67),
              note(Duration.Eighth, 69),
            ]),
            ...tuplet(3, 2, [
              note(Duration.Eighth, 72),
              note(Duration.Eighth, 71),
              note(Duration.Eighth, 69),
            ]),
            note(Duration.Half, 65),
          ],
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'TUP-2',
    title: 'A slurred triplet: the number outside the slur',
    note: 'Beamed triplets slurred from first note to last on the beam side, as a file states it or a second voice forces it — stems up with the slur over, stems down with the slur under. The slur ends stand on the notes and the number goes on the outside of the slur, at its middle (Behind Bars, tuplets with slurs). Placed first, the number had stood between beam and slur, and the slur was lifted onto it at both ends, three and a half spaces off its notes.',
    build: () => {
      const end = (midi: number, placement: 'start' | 'stop', direction: 'up' | 'down') =>
        new NoteSet([
          new Note(Duration.Eighth, pitch(midi)).copyWith({
            slurs: [{ placement, number: 1, direction }],
          }),
        ]);
      return score([
        new Measure([
          [
            ...tuplet(3, 2, [
              end(64, 'start', 'up'),
              note(Duration.Eighth, 67),
              end(71, 'stop', 'up'),
            ]),
            ...tuplet(3, 2, [
              end(65, 'start', 'up'),
              note(Duration.Eighth, 69),
              end(67, 'stop', 'up'),
            ]),
            ...tuplet(3, 2, [
              end(77, 'start', 'down'),
              note(Duration.Eighth, 74),
              end(72, 'stop', 'down'),
            ]),
            ...tuplet(3, 2, [
              end(79, 'start', 'down'),
              note(Duration.Eighth, 76),
              end(77, 'stop', 'down'),
            ]),
          ],
        ]),
      ]);
    },
    perLine: 1,
  },
  {
    id: 'RST-1',
    title: 'Where each rest sits on the staff',
    note: 'A whole rest hangs from the fourth line, a half rest sits on the third, and the rest of them are centred on it. Six durations in a row, so a glyph placed a step out is obvious against its neighbours.',
    build: () =>
      score([
        new Measure([[rest(Duration.Whole)]]),
        new Measure([[rest(Duration.Half), rest(Duration.Quarter), rest(Duration.Eighth)]]),
        new Measure([
          [
            rest(Duration.Sixteenth),
            rest(Duration.ThirtySecond),
            rest(Duration.Quarter),
            rest(Duration.Quarter),
            rest(Duration.Quarter),
            rest(Duration.Quarter),
          ],
        ]),
      ]),
    perLine: 3,
  },
  {
    id: 'RST-2',
    title: 'Rests in two voices clear each other',
    note: 'With two voices on a staff the upper voice’s rests lift and the lower voice’s drop, so that neither sits where the other’s notes are and the two cannot be read as one part.',
    build: () =>
      score([
        new Measure([
          [
            note(Duration.Quarter, 72),
            rest(Duration.Quarter),
            note(Duration.Quarter, 74),
            rest(Duration.Quarter),
          ],
          [
            rest(Duration.Quarter),
            note(Duration.Quarter, 59),
            rest(Duration.Quarter),
            note(Duration.Quarter, 57),
          ],
        ]),
      ]),
    perLine: 1,
  },
  {
    id: 'CLF-1',
    title: 'A clef change inside the system',
    note: 'The new clef is drawn smaller than the one at the head of the staff — it is a change of reading, not the start of one — and the notes after it are read from it.',
    build: () =>
      score([
        new Measure([[note(Duration.Half, 64), note(Duration.Half, 67)]]),
        new Measure([[note(Duration.Half, 48), note(Duration.Half, 52)]]).withClef(Clef.Bass),
        new Measure([[note(Duration.Half, 55), note(Duration.Half, 52)]]),
      ]),
    perLine: 3,
  },
  {
    id: 'CLF-3',
    title: 'A clef changed between a bar’s notes',
    note: 'The shape of Für Elise’s left hand: three notes in the bass, then the treble clef for the last note of the bar — a small clef just before that note, not at the barline, so the notes before it stay in the bass clef instead of hanging six ledger lines under a treble. The next bar is read in the treble without restating it.',
    build: () =>
      new Score('Clefs', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Bass, [
            new Measure(
              [
                [
                  note(Duration.Quarter, 40),
                  note(Duration.Quarter, 52),
                  note(Duration.Quarter, 64),
                  new NoteSet([
                    new Note(Duration.Quarter, pitch(64)).copyWith({ clefBefore: Clef.Treble }),
                  ]),
                ],
              ],
              { fifths: 0 },
              Clef.Bass,
            ),
            new Measure([[note(Duration.Half, 71), note(Duration.Half, 72)]]),
          ]),
        ]),
      ]),
    perLine: 2,
    systems: 2,
  },
  {
    id: 'CLF-2',
    title: 'A warning clef at the end of a system',
    note: 'The clef the next system opens with, shown at the end of this one — inside the bar, before the closing barline (Gould p. 10). It used to be drawn past the barline, which left the system with no line at its right edge.',
    build: () =>
      score([
        new Measure([[note(Duration.Half, 64), note(Duration.Half, 67)]]),
        new Measure([[note(Duration.Half, 48), note(Duration.Half, 52)]]).withClef(Clef.Bass),
      ]),
    perLine: 1,
    systems: 2,
  },
  {
    id: 'SYS-1',
    title: 'A grand staff whose hands reach towards each other in different bars',
    note: 'The right hand dips below its staff in bar 1 and the left hand rises above its own in bar 3, so the two never meet. The staves are spaced by what each bar actually needs, not by the deepest note anywhere in the system against the highest — which held them seventeen staff spaces apart where an engraved edition uses twelve.',
    build: () =>
      new Score('Spacing', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([[note(Duration.Half, 55), note(Duration.Half, 57)]]),
            new Measure([[note(Duration.Half, 74), note(Duration.Half, 76)]]),
            new Measure([[note(Duration.Half, 76), note(Duration.Half, 74)]]),
          ]),
          new Staff(Clef.Bass, [
            new Measure([[note(Duration.Half, 41), note(Duration.Half, 43)]]),
            new Measure([[note(Duration.Half, 43), note(Duration.Half, 41)]]),
            new Measure([[note(Duration.Half, 60), note(Duration.Half, 62)]]),
          ]),
        ]),
      ]),
    perLine: 3,
  },
  {
    id: 'SYS-2',
    title: 'One system under another',
    note: 'The gap between two systems is a distance, not air piled on top of whatever the music already reaches: the pedalling under the first system is part of what separates them. It used to be added to a full margin on top, setting Op. 27 thirteen staff spaces apart where an engraved edition uses ten.',
    build: () =>
      new Score('Spacing', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [plain(72), plain(74)]),
          new Staff(Clef.Bass, [
            new Measure([
              [
                ped(Duration.Quarter, 48, 'start'),
                note(Duration.Quarter, 50),
                note(Duration.Quarter, 52),
                ped(Duration.Quarter, 50, 'stop'),
              ],
            ]),
            plain(50),
          ]),
        ]),
      ]),
    perLine: 1,
    systems: 2,
  },
  {
    id: 'SYS-3',
    title: 'An instruction belonging to the lower staff',
    note: 'A `<words>` direction naming the second staff of a piano part is set above that staff, between the two, where it is read with the hand it speaks to — not above the whole system. The staves part far enough for it: the gap is measured with the instruction in it, or it would be set straight through the notes above.',
    build: () =>
      new Score('Instructions', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([[note(Duration.Half, 60), note(Duration.Half, 59)]]),
            new Measure([[note(Duration.Half, 60), note(Duration.Half, 62)]]),
          ]),
          new Staff(Clef.Bass, [
            new Measure([
              [
                new NoteSet([
                  new Note(Duration.Half, pitch(48)).copyWith({
                    staffText: 'sempre pp e senza sordino',
                  }),
                ]),
                note(Duration.Half, 50),
              ],
            ]),
            new Measure([[note(Duration.Half, 52), note(Duration.Half, 50)]]),
          ]),
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'SYS-4',
    title: 'An instruction written under its own staff',
    note: 'A `<words>` direction is printed on the side of the staff the file writes it on. `marcato` under the right hand of K545 belongs beside the `f` it qualifies, between the staves — not above the system, where every word used to go. It shares the room under the staff with the dynamics, so the two are never set on top of each other.',
    build: () =>
      new Score('Instructions', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                new NoteSet([
                  new Note(Duration.Half, pitch(71)).copyWith({
                    dynamic: Dynamic.F,
                    staffText: 'marcato',
                    staffTextPlacement: 'below',
                  }),
                ]),
                note(Duration.Half, 72),
              ],
            ]),
            new Measure([[note(Duration.Half, 71), note(Duration.Half, 69)]]),
          ]),
          new Staff(Clef.Bass, [
            new Measure([[note(Duration.Half, 48), note(Duration.Half, 50)]]),
            new Measure([[note(Duration.Half, 52), note(Duration.Half, 50)]]),
          ]),
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'SYS-5',
    title: 'A dynamic at the start of a bar whose music dips at the end of it',
    note: 'The `p` is set clear of the notes in its own column, not of the run two beats later — the renderer places it against what is under it, and the room reserved between the staves now agrees. Reading the deepest note anywhere in the bar held the staves two and a half spaces further apart than anything printed between them needed.',
    build: () =>
      new Score('Spacing', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                new NoteSet([new Note(Duration.Half, pitch(72)).copyWith({ dynamic: Dynamic.P })]),
                ...run(53, [0, 2, 4, 2]),
              ],
            ]),
            new Measure([[note(Duration.Half, 72), note(Duration.Half, 71)]]),
          ]),
          new Staff(Clef.Bass, [
            new Measure([[note(Duration.Half, 48), note(Duration.Half, 50)]]),
            new Measure([[note(Duration.Half, 52), note(Duration.Half, 50)]]),
          ]),
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'RST-3',
    title: "A bar's rest, in a metre no semibreve fits",
    note: 'A bar that is silent is shown by the semibreve rest whatever the metre (Gould p. 160): it states that the bar is silent rather than counting a duration out, so no dots go with it. Bars 2 and 4 are silent; the eighth rest opening bar 3 is not a bar\u2019s rest and keeps its own glyph. Drawn by duration, the silent bars of 3/8 came out as dotted crotchet rests.',
    build: () =>
      score([
        new Measure([run(69, [0, 2, 4])]),
        new Measure([
          [new NoteSet([new Note(Duration.Quarter, undefined, true).copyWith({ dotCount: 1 })])],
        ]),
        new Measure([[rest(Duration.Eighth), ...run(71, [0, 2])]]),
        new Measure([
          [new NoteSet([new Note(Duration.Quarter, undefined, true).copyWith({ dotCount: 1 })])],
        ]),
      ]).withMeasureMetadata(0, { timeSignature: { beats: 3, beatType: 8 } }),
    perLine: 4,
  },
  // ── Second Behind Bars pass: rules that choose which marks to print (`RUL-*`) ──
  {
    id: 'ACC-2',
    title: 'Courtesy accidentals',
    note: 'RUL-A1. Printed in parentheses where the score asks for them (Note › Accidental display). Bar 2: the barline cancelled bar 1’s F♯, and the first F reminds the reader — once. Bar 3: an F♯ in one octave does not reach the F an octave above, which is reminded only in the "across octaves" mode shown here. Bar 4: a sharp repeated in the next bar prints anyway, and is owed nothing.',
    build: () =>
      score([
        new Measure([
          [
            spelled(66, 3, 1),
            note(Duration.Quarter, 67),
            spelled(69, 5, 0),
            note(Duration.Quarter, 71),
          ],
        ]),
        new Measure([[spelled(65, 3, 0), spelled(65, 3, 0), note(Duration.Half, 67)]]),
        new Measure([[spelled(66, 3, 1), spelled(77, 3, 0, 5), note(Duration.Half, 76)]]),
        new Measure([[spelled(66, 3, 1), note(Duration.Quarter, 67), note(Duration.Half, 69)]]),
      ]),
    perLine: 4,
    systems: 2,
    config: { courtesyAccidentals: 'nextBarAndOctaves' },
  },
  {
    id: 'MMR-1',
    title: 'Empty bars condensed into multi-bar rests',
    note: 'RUL-M1. With "Condense empty bars" on (Measures › Measure), each run of silent bars is shown as one rest with its count — and broken where a player must be told something: here at rehearsal mark B. The model keeps all eight bars; switching the setting off shows them again.',
    build: () =>
      score([
        new Measure([[note(Duration.Whole, 67)]]),
        ...Array.from({ length: 3 }, () => new Measure([[rest(Duration.Whole)]])),
        ...Array.from({ length: 4 }, () => new Measure([[rest(Duration.Whole)]])),
        new Measure([[note(Duration.Whole, 72)]]),
      ]).withMeasureMetadata(4, { rehearsalMark: 'B' }),
    config: { groupMultiMeasureRests: true },
  },
  {
    id: 'RST-4',
    title: 'One rest where both voices rest',
    note: 'RUL-R1. Two voices on one staff. Where both are silent at the same moment for the same length, one rest is printed in the ordinary position (beat 3 of bar 1, all of bar 2) rather than two rests pushed apart. Where only one voice rests, its rest keeps to its side (bar 3).',
    build: () =>
      score([
        new Measure([
          [note(Duration.Half, 76), rest(Duration.Half)],
          [note(Duration.Half, 64), rest(Duration.Half)],
        ]),
        new Measure([[rest(Duration.Whole)], [rest(Duration.Whole)]]),
        new Measure([[note(Duration.Whole, 76)], [rest(Duration.Half), note(Duration.Half, 64)]]),
      ]),
    perLine: 3,
  },
  {
    id: 'BEA-8',
    title: 'Secondary beams break at the beat',
    note: 'RUL-B1. Bar 1: eight semiquavers of 2/4 joined under one beam — the first beam runs through, the second breaks at beat two so the beat can be seen. Bar 2: a dotted rhythm beamed across the beat; each partial beam points into its own beat. Bar 3: a break asked for by hand inside one beat (Engraving › Beaming › "Break inner beams here").',
    build: () =>
      score([
        new Measure([[67, 69, 71, 72, 74, 72, 71, 69].map((m) => sixteenthIn(m, 1))]),
        new Measure([
          [
            new NoteSet([new Note(Duration.Eighth, pitch(67), false, 1)]).withBeamGroup(2),
            sixteenthIn(69, 2),
            sixteenthIn(71, 2),
            new NoteSet([new Note(Duration.Eighth, pitch(72), false, 1)]).withBeamGroup(2),
          ],
        ]),
        new Measure([
          [
            sixteenthIn(67, 3),
            sixteenthIn(69, 3),
            sixteenthIn(71, 3).withSecondaryBeamBreak(true),
            sixteenthIn(72, 3),
            note(Duration.Quarter, 74),
          ],
        ]),
      ]).withMeasureMetadata(0, { timeSignature: { beats: 2, beatType: 4 } }),
    perLine: 3,
  },
  {
    id: 'BEA-9',
    title: 'A rest under a beam keeps clear of it',
    note: 'The opening of the Moonlight Sonata with the middle note of the second triplet deleted. The rest stays under the triplet\u2019s beam, which keeps the three positions reading as one group (Behind Bars, on rests within beamed groups) \u2014 but the beam dives from a ledger-line G\u266f through the middle of the staff, and a rest left at its ordinary height was drawn straight through it. It now steps down a whole space at a time until it clears; where that would take it more than a space outside the staff, the beam moves away from the notes instead.',
    build: () => {
      const key = { fifths: 4 };
      const trip = (type: 'start' | 'middle' | 'stop') => ({ actual: 3, normal: 2, type });
      const t = (
        midi: number,
        step: number,
        alter: number,
        octave: number,
        type: 'start' | 'middle' | 'stop',
      ) =>
        new NoteSet([new Note(Duration.Eighth, new Pitch(midi, step, alter, octave))]).withTuplet(
          trip(type),
        );
      const group = () => [
        t(56, 4, 1, 3, 'start'),
        t(61, 0, 1, 4, 'middle'),
        t(64, 2, 0, 4, 'stop'),
      ];
      const withRest = [
        t(56, 4, 1, 3, 'start'),
        new NoteSet([new Note(Duration.Eighth, undefined, true)]).withTuplet(trip('middle')),
        t(64, 2, 0, 4, 'stop'),
      ];
      return score([new Measure([[...group(), ...withRest, ...group(), ...group()]])], key);
    },
    perLine: 1,
  },
  {
    id: 'TIE-3',
    title: 'Ties kept off the staff lines',
    note: 'RUL-T1. G4 and D5 sit in spaces, E4 and B4 on lines, with stems both ways. Each arch lands in a space and each tip clears the line it starts beside. A tie on a note in a space used to run straight along the next line, and one on a line started on it.',
    build: () =>
      score([
        new Measure([[tied(Duration.Half, 67, 'start'), tied(Duration.Half, 67, 'stop')]]),
        new Measure([[tied(Duration.Half, 64, 'start'), tied(Duration.Half, 64, 'stop')]]),
        new Measure([[tied(Duration.Half, 74, 'start'), tied(Duration.Half, 74, 'stop')]]),
        new Measure([[tied(Duration.Half, 71, 'start'), tied(Duration.Half, 71, 'stop')]]),
      ]),
    perLine: 4,
  },
  {
    id: 'TIE-4',
    title: 'A tie into a second, and a tie with nowhere to go',
    note: 'Bar 1: a chord with a second tied to the same chord — each tie starts past the pair and ends before it, not through its neighbour. Bar 2: two voices a second apart, the upper tied into the next bar. Bar 3: a tie on a note whose next note is another pitch; it is a stub, not a line to wherever that pitch comes back (bar 4).',
    build: () =>
      score([
        new Measure([
          [tiedChord(Duration.Half, [67, 69], 'start'), tiedChord(Duration.Half, [67, 69], 'stop')],
        ]),
        new Measure([
          [note(Duration.Half, 72), tied(Duration.Half, 71, 'start')],
          [note(Duration.Half, 64), note(Duration.Half, 69)],
        ]),
        new Measure([
          [
            tied(Duration.Half, 71, 'stop'),
            tied(Duration.Quarter, 67, 'start'),
            note(Duration.Quarter, 72),
          ],
          [note(Duration.Whole, 64)],
        ]),
        new Measure([[tied(Duration.Half, 67, 'stop'), note(Duration.Half, 72)]]),
      ]),
    perLine: 2,
    systems: 2,
  },
  {
    id: 'RGP-1',
    title: 'Rhythm regrouped to show the beat',
    note: 'RUL-N1. Bars 1–2 as typed; bars 3–4 after Measures › Measure › "Regroup rhythm". A dotted minim from beat two hid the middle of the bar and is tied at it; a dotted crotchet from the half-beat is tied at the beat it crosses. The two accepted syncopations — crotchet–minim–crotchet, and quaver–crotchet–quaver inside half a bar — would be left as they are.',
    build: () => {
      const typed = [
        new Measure([
          [note(Duration.Quarter, 67), new NoteSet([new Note(Duration.Half, pitch(69), false, 1)])],
        ]),
        new Measure([
          [
            note(Duration.Eighth, 72),
            new NoteSet([new Note(Duration.Quarter, pitch(71), false, 1)]),
            note(Duration.Half, 69),
          ],
        ]),
      ];
      const four = { beats: 4, beatType: 4 };
      return score([...typed, ...typed.map((m) => m.regroupRhythm(four))]);
    },
    perLine: 4,
    systems: 2,
  },
  {
    id: 'DYN-3',
    title: 'Niente hairpins',
    note: 'RUL-H1. A crescendo out of nothing and a diminuendo to nothing: the circle stands at the hairpin’s point, where the silence is (Expression › Hairpins › Niente).',
    build: () =>
      score([
        new Measure([
          [
            note(Duration.Half, 67).withHairpin({
              type: HairpinType.Crescendo,
              placement: 'start',
              niente: true,
            }),
            note(Duration.Half, 69).withHairpin({
              type: HairpinType.Crescendo,
              placement: 'stop',
              niente: true,
            }),
          ],
        ]),
        new Measure([
          [
            note(Duration.Half, 71).withHairpin({
              type: HairpinType.Decrescendo,
              placement: 'start',
              niente: true,
            }),
            note(Duration.Half, 67).withHairpin({
              type: HairpinType.Decrescendo,
              placement: 'stop',
              niente: true,
            }),
          ],
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'FIV-1',
    title: 'Ties from dotted notes',
    note: 'FIV-T1. A tie leaving a dotted note starts after the dot, not on it — a dotted minim, a dotted crotchet, a double-dotted crotchet.',
    build: () =>
      score([
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Half, pitch(67), false, 1).copyWith({
                tieSpans: [{ placement: 'start', number: 1 }],
              }),
            ]),
            tied(Duration.Quarter, 67, 'stop'),
          ],
        ]),
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Quarter, pitch(72), false, 1).copyWith({
                tieSpans: [{ placement: 'start', number: 1 }],
              }),
            ]),
            tied(Duration.Eighth, 72, 'stop'),
            new NoteSet([
              new Note(Duration.Quarter, pitch(64), false, 2).copyWith({
                tieSpans: [{ placement: 'start', number: 1 }],
              }),
            ]),
            tied(Duration.Sixteenth, 64, 'stop'),
          ],
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'FIV-2',
    title: 'A hairpin on one note, and a dynamic inside a hairpin',
    note: 'FIV-H1, FIV-H2. A diminuendo opening and closing on one semibreve runs to the barline — it used to be a two-space stub that read as an accent. A crescendo with a p written two notes in stops before the p rather than being ruled through it.',
    build: () =>
      score([
        new Measure([
          [
            note(Duration.Whole, 72).withHairpin({
              type: HairpinType.Decrescendo,
              placement: 'startStop',
            }),
          ],
        ]),
        new Measure([
          [
            dyn(Duration.Quarter, 67, Dynamic.SFZ).withHairpin({
              type: HairpinType.Crescendo,
              placement: 'start',
            }),
            note(Duration.Quarter, 69),
            dyn(Duration.Quarter, 71, Dynamic.P),
            note(Duration.Quarter, 72).withHairpin({
              type: HairpinType.Crescendo,
              placement: 'stop',
            }),
          ],
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'FIV-3',
    title: 'A family bracketed, its barlines joined',
    note: 'FIV-B1. Two clarinets bracketed as a family draw their barlines straight through the gap between them; the singer below keeps a barline of its own. `StaffGroup.barlinesThrough` was stored and never drawn.',
    build: () => {
      const bar = () => new Measure([[note(Duration.Whole, 67)]]);
      const parts = [
        new Part('Clarinet 1', [new Staff(Clef.Treble, [bar(), bar()])]),
        new Part('Clarinet 2', [new Staff(Clef.Treble, [bar(), bar()])]),
        new Part('Voice', [new Staff(Clef.Treble, [bar(), bar()])]),
      ];
      return new Score('Family', '', { fifths: 0 }, parts).withStaffGroups([
        {
          id: 'winds',
          symbol: StaffGroupSymbol.Bracket,
          partIds: [parts[0].id, parts[1].id],
          barlinesThrough: true,
        },
      ]);
    },
    perLine: 2,
  },
  {
    id: 'FIV-4',
    title: 'A hairpin in one hand, a dynamic in the other',
    note: 'FIV-H2. The right hand swells across the bar; the left hand is marked mf on beat 3. Both are set on the line between the staves, so the crescendo stops before the mf — it used to be drawn first, staff by staff, and ruled straight through it.',
    build: () =>
      new Score('Hands', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                note(Duration.Quarter, 72).withHairpin({
                  type: HairpinType.Crescendo,
                  placement: 'start',
                }),
                note(Duration.Quarter, 74),
                note(Duration.Quarter, 76),
                note(Duration.Quarter, 77).withHairpin({
                  type: HairpinType.Crescendo,
                  placement: 'stop',
                }),
              ],
            ]),
          ]),
          new Staff(Clef.Bass, [
            new Measure([[note(Duration.Half, 48), dyn(Duration.Half, 43, Dynamic.MF)]]),
          ]),
        ]),
      ]),
    perLine: 1,
  },
];

/** A note spelled by letter, so the courtesy case says F and F♯ rather than guessing. */
function spelled(midi: number, step: number, alter: number, octave = 4): NoteSet {
  return new NoteSet([new Note(Duration.Quarter, new Pitch(midi, step, alter, octave))]);
}

/** A semiquaver in a beam group stated by hand. */
function sixteenthIn(midi: number, group: number): NoteSet {
  return note(Duration.Sixteenth, midi).withBeamGroup(group);
}

/**
 * A beamed group of eighths, given as offsets from a starting pitch.
 *
 * Left unbeamed in the model: a measure with no explicit beam group is auto-beamed to its
 * metre on the way into the layout, which is what an ordinary edition does and what the beam
 * cases here are about.
 */
function run(base: number, offsets: number[]): NoteSet[] {
  return offsets.map((o) => note(Duration.Eighth, base + o));
}

/**
 * Two eighths beamed together, an interval apart.
 *
 * Each pair gets its own group id so the auto-beamer cannot join them: the case is about how
 * one group slants, and four groups merged into one would slant only once.
 */
function pairBeam(group: number, base: number, interval: number): NoteSet[] {
  return [base, base + interval].map(
    (m) => new NoteSet([new Note(Duration.Eighth, pitch(m)).copyWith({ beamGroup: group })]),
  );
}

/**
 * A run of sixteenths under one primary beam, with the secondary beam optionally broken.
 *
 * `breakAfter` is the index the secondary beam stops at and restarts after — how an edition
 * shows the beat inside a long group. Left out, both levels run the whole way, which is what
 * a file that beams a bar at a time gives us.
 */
function sixteenthRun(
  group: number,
  base: number,
  offsets: number[],
  breakAfter?: number,
): NoteSet[] {
  const last = offsets.length - 1;

  return offsets.map((o, i) => {
    const primary: BeamValue = i === 0 ? 'begin' : i === last ? 'end' : 'continue';
    const secondary: BeamValue =
      i === 0 || (breakAfter !== undefined && i === breakAfter)
        ? 'begin'
        : i === last || (breakAfter !== undefined && i === breakAfter - 1)
          ? 'end'
          : 'continue';

    return new NoteSet([
      new Note(Duration.Sixteenth, pitch(base + o)).copyWith({
        beamGroup: group,
        beamLevels: { 1: primary, 2: secondary },
      }),
    ]);
  });
}

/**
 * A dotted eighth and a sixteenth beamed together, the sixteenth carrying a hook.
 *
 * `shortFirst` puts the short note at the head of the group, where its hook has to point the
 * other way — which side of the stem it lands on is what the case is about.
 */
function hookPair(
  group: number,
  longMidi: number,
  shortMidi: number,
  shortFirst = false,
): NoteSet[] {
  const long = new NoteSet([
    new Note(Duration.Eighth, pitch(longMidi)).copyWith({
      dotCount: 1,
      beamGroup: group,
      beamLevels: { 1: shortFirst ? 'end' : 'begin' },
    }),
  ]);
  const short = new NoteSet([
    new Note(Duration.Sixteenth, pitch(shortMidi)).copyWith({
      beamGroup: group,
      beamLevels: shortFirst ? { 1: 'begin', 2: 'forward hook' } : { 1: 'end', 2: 'backward hook' },
    }),
  ]);

  return shortFirst ? [short, long] : [long, short];
}

/** A chord under one tie, so the fan of directions has something to fan across. */
function tiedChord(d: Duration, midis: number[], placement: 'start' | 'stop'): NoteSet {
  return new NoteSet(
    midis.map((m) => new Note(d, pitch(m)).copyWith({ tieSpans: [{ placement, number: 1 }] })),
  );
}

/** A 4/4 bar of one principal note preceded by its grace notes, padded out with rests. */
/** An unslashed grace note opening slur 1. */
function slurredGrace(midi: number): NoteSet {
  return new NoteSet([
    new Note(Duration.Sixteenth, pitch(midi)).copyWith({
      isGrace: true,
      grace: { slash: false },
      slurs: [{ placement: 'start', number: 1 }],
    }),
  ]);
}

/** The principal closing slur 1. */
function slurredPrincipal(duration: Duration, midi: number): NoteSet {
  return new NoteSet([
    new Note(duration, pitch(midi)).copyWith({ slurs: [{ placement: 'stop', number: 1 }] }),
  ]);
}

function graceBar(grace: NoteSet | NoteSet[], principal: number): Measure {
  const graces = Array.isArray(grace) ? grace : [grace];
  return new Measure([
    [...graces, note(Duration.Quarter, principal), rest(Duration.Half), rest(Duration.Quarter)],
  ]);
}

/** A two-note bar, narrow enough that several fit on one system. */
function sparse(midi: number): Measure {
  return new Measure([[note(Duration.Half, midi), note(Duration.Half, midi + 4)]]);
}

function ott(d: Duration, midi: number, type: OttavaType, placement: 'start' | 'stop'): NoteSet {
  return new NoteSet([new Note(d, pitch(midi)).copyWith({ ottava: { type, placement } })]);
}

function arpChord(midis: number[], arpeggio: Arpeggio): NoteSet {
  return new NoteSet(midis.map((m) => new Note(Duration.Quarter, pitch(m)).copyWith({ arpeggio })));
}

function gliss(d: Duration, midi: number, placement: 'start' | 'stop'): NoteSet {
  return new NoteSet([
    new Note(d, pitch(midi)).copyWith({
      glissando: { type: GlissandoType.Straight, placement },
    }),
  ]);
}

function tied(d: Duration, midi: number, placement: 'start' | 'stop'): NoteSet {
  return new NoteSet([new Note(d, pitch(midi)).copyWith({ tieSpans: [{ placement, number: 1 }] })]);
}

/** Mark a run of note sets as one tuplet. */
function tuplet(actual: number, normal: number, sets: NoteSet[]): NoteSet[] {
  return sets.map(
    (ns, i) =>
      new NoteSet(
        ns.notes.map((n) =>
          n.copyWith({
            tuplet: {
              actual,
              normal,
              type: i === 0 ? 'start' : i === sets.length - 1 ? 'stop' : 'middle',
            },
          }),
        ),
      ),
  );
}

function trem(d: Duration, midi: number, beams: number, placement: 'start' | 'stop'): NoteSet {
  return new NoteSet([new Note(d, pitch(midi)).copyWith({ tremoloSpan: { beams, placement } })]);
}

function cue(d: Duration, midi: number): NoteSet {
  return new NoteSet([new Note(d, pitch(midi)).copyWith({ isCue: true })]);
}

function ped(d: Duration, midi: number, placement: 'start' | 'stop'): NoteSet {
  return new NoteSet([
    new Note(d, pitch(midi)).copyWith({ pedal: { type: 'sustain', placement, style: 'bracket' } }),
  ]);
}

/** The lettered pedal marking — `Ped.` and its release — rather than the bracket. */
function pedText(d: Duration, midi: number, placement: 'start' | 'stop'): NoteSet {
  return new NoteSet([
    new Note(d, pitch(midi)).copyWith({ pedal: { type: 'sustain', placement, style: 'text' } }),
  ]);
}

/**
 * A percussion note as an import delivers one: it names its drum and says nothing about how it
 * should look, leaving that to the part's map.
 */
function drum(unpitched: number, staffPosition: number): NoteSet {
  return new NoteSet([new Note(Duration.Quarter, pitch(staffPosition)).copyWith({ unpitched })]);
}

function slurred(d: Duration, midi: number, placement: 'start' | 'stop'): NoteSet {
  return new NoteSet([new Note(d, pitch(midi)).copyWith({ slurs: [{ placement, number: 1 }] })]);
}

/** A slurred crotchet spelled by letter, so its accidental is printed. */
function slurredSpelled(
  midi: number,
  step: number,
  alter: number,
  octave: number,
  placement: 'start' | 'stop',
): NoteSet {
  return new NoteSet([
    new Note(Duration.Quarter, new Pitch(midi, step, alter, octave)).copyWith({
      slurs: [{ placement, number: 1 }],
    }),
  ]);
}

function dyn(d: Duration, midi: number, dynamic: Dynamic): NoteSet {
  return new NoteSet([new Note(d, pitch(midi)).copyWith({ dynamic })]);
}

function plain(midi: number): Measure {
  return new Measure([
    [
      note(Duration.Quarter, midi),
      note(Duration.Quarter, midi + 2),
      note(Duration.Quarter, midi + 4),
      note(Duration.Quarter, midi + 2),
    ],
  ]);
}

function orn(d: Duration, midi: number, ornament: Ornament): NoteSet {
  return new NoteSet([new Note(d, pitch(midi)).copyWith({ ornament })]);
}

/** A fermata of a stated length. */
function fermata(d: Duration, midi: number, shape: FermataShape): NoteSet {
  return new NoteSet([
    new Note(d, pitch(midi)).copyWith({
      articulations: [Articulation.Fermata],
      fermataShape: shape,
    }),
  ]);
}

function art(d: Duration, midi: number, articulation: Articulation): NoteSet {
  return new NoteSet([new Note(d, pitch(midi)).copyWith({ articulations: [articulation] })]);
}

function score(
  measures: Measure[],
  key: KeySignature = { fifths: 0 },
  tweak?: (s: Score) => Score,
): Score {
  const s = new Score('Harness', '', key, [new Part('Flute', [new Staff(Clef.Treble, measures)])]);
  return tweak ? tweak(s) : s;
}

/**
 * Render the page oversampled and blit the band the first system occupies.
 *
 * Fitting a whole page into a browser column makes every difference this harness exists to
 * show invisible, so the page is drawn at 3× and the system's own band is enlarged from it.
 */
function render(container: HTMLElement, config: LayoutConfig, score: Score, systems: number) {
  const layout = calculateScoreLayout(score, config);
  const page = layout.pages[0];
  const oversample = 3;

  const full = document.createElement('canvas');
  full.width = page.width * oversample;
  full.height = page.height * oversample;

  const fctx = full.getContext('2d')!;
  fctx.scale(oversample, oversample);
  fctx.fillStyle = '#fff';
  fctx.fillRect(0, 0, page.width, page.height);
  new ScoreRenderer(fctx, config).render(score, layout, 0);

  const shown = page.systemLayouts.slice(0, systems);
  const pad = config.staffLineSpacing * 5;
  const top = Math.max(0, Math.min(...shown.map((s) => s.y)) - pad * 1.6);
  const bottom = Math.min(page.height, Math.max(...shown.map((s) => s.y + s.height)) + pad * 1.2);
  const crop = { x: 8, y: top, w: page.width - 16, h: bottom - top };

  const out = document.createElement('canvas');
  out.width = crop.w * oversample;
  out.height = crop.h * oversample;
  out.style.aspectRatio = `${crop.w} / ${crop.h}`;

  const octx = out.getContext('2d')!;
  octx.fillStyle = '#fff';
  octx.fillRect(0, 0, out.width, out.height);
  octx.drawImage(
    full,
    crop.x * oversample,
    crop.y * oversample,
    crop.w * oversample,
    crop.h * oversample,
    0,
    0,
    out.width,
    out.height,
  );

  full.width = 0;
  full.height = 0;

  container.appendChild(out);
}

/**
 * The ids the visual suite enumerates, checked against the cases themselves.
 *
 * The suite runs in Node and cannot import this module, so the list lives in one that imports
 * nothing. This is the other half of that arrangement: add a case without adding its id and
 * the harness says so immediately, rather than the case going quietly unsnapshotted.
 */
export function caseIdMismatch(): string | undefined {
  const declared = NOTATION_CASE_IDS.join(',');
  const actual = CASES.map((c) => c.id).join(',');
  if (declared === actual) return undefined;
  return `harness/notationCaseIds.ts is out of date.\n  declared: ${declared}\n  actual:   ${actual}`;
}

export { CASES };

export const SHOWCASE_CASES: Case[] = [
  {
    id: 'OSS-1',
    title: 'Ossia staff above a measure (OSS-1, OSS-EDIT)',
    note: 'A 0.75× auxiliary 5-line staff floating above bar 2 with its own clef, solid barlines, and dashed vertical guidelines connecting its barlines to the parent staff (Behind Bars pp. 556–559). Notes on the ossia staff can be clicked, edited, and beamed directly.',
    build: () => {
      const m1 = plain(60);
      const m2 = new Measure([
        [
          note(Duration.Eighth, 72),
          note(Duration.Eighth, 76),
          note(Duration.Eighth, 79),
          note(Duration.Eighth, 84),
          note(Duration.Eighth, 83),
          note(Duration.Eighth, 79),
          note(Duration.Eighth, 76),
          note(Duration.Eighth, 72),
        ],
      ]).withOssia([
        [
          note(Duration.Quarter, 72),
          note(Duration.Quarter, 79),
          note(Duration.Quarter, 84),
          note(Duration.Quarter, 79),
        ],
      ]);
      const m3 = new Measure([[note(Duration.Whole, 72)]]);
      return score([m1, m2, m3]);
    },
    perLine: 3,
  },
  {
    id: 'DIV-1',
    title: 'Divisi staff split and unisono return (DIV-1, DIV-EDIT, DIV-PLAY)',
    note: 'When a string section divides onto separate staves mid-system, a companion staff opens below the parent staff with a square sub-bracket and italic "div.", then closes with "unis." when the section reunites (Behind Bars pp. 502–508). Both staves sound simultaneously in playback.',
    build: () => {
      const m1 = plain(64);
      const m2 = new Measure([
        [note(Duration.Quarter, 76), note(Duration.Quarter, 79), note(Duration.Half, 81)],
      ]).withDivisi([
        [note(Duration.Quarter, 67), note(Duration.Quarter, 71), note(Duration.Half, 72)],
      ]);
      const m3 = new Measure([[note(Duration.Whole, 76)]]);
      return new Score('Divisi', '', { fifths: 0 }, [
        new Part('Violins I', [new Staff(Clef.Treble, [m1, m2, m3])]),
      ]);
    },
    perLine: 3,
  },
  {
    id: 'POLY-1',
    title: 'Polymeter with independent barlines and local beaming (POLY-1, POLY-REFLOW)',
    note: 'Upper staff in 3/4 with staff-local barlines inside a 4/4 system bar (Behind Bars pp. 180–181). Eighth-note beams break at the internal 3/4 barline at beat 3 rather than beaming across it.',
    build: () => {
      const upper = new Measure([
        [72, 74, 76, 77, 79, 81, 79, 77].map((m) => note(Duration.Eighth, m)),
      ])
        .withTimeSignature({ beats: 3, beatType: 4 })
        .withPolymeterBarlines([3])
        .autoBeam({ beats: 4, beatType: 4 });
      const lower = new Measure([
        [
          note(Duration.Quarter, 48),
          note(Duration.Quarter, 55),
          note(Duration.Quarter, 52),
          note(Duration.Quarter, 48),
        ],
      ]);
      return new Score('Polymeter', '', { fifths: 0 }, [
        new Part('Flute', [new Staff(Clef.Treble, [upper])]),
        new Part('Cello', [new Staff(Clef.Bass, [lower])]),
      ]);
    },
    perLine: 1,
  },
  {
    id: 'OPT-1',
    title: 'Optical horizontal spacing: ledger lines & opposing stems (OPT-1)',
    note: 'Consecutive high notes with 3+ ledger lines on the same side of the staff receive extra horizontal optical room so their ledger lines never visually fuse into a single continuous line, and up-stem followed by down-stem pairs widen slightly where their stems face each other (Behind Bars pp. 42–49).',
    build: () =>
      score([
        new Measure([
          [
            note(Duration.Quarter, 84),
            note(Duration.Quarter, 86),
            note(Duration.Quarter, 88),
            note(Duration.Quarter, 84),
          ],
        ]),
        new Measure([
          [
            note(Duration.Quarter, 67).withStemDirection(StemDirection.Up),
            note(Duration.Quarter, 74).withStemDirection(StemDirection.Down),
            note(Duration.Quarter, 67).withStemDirection(StemDirection.Up),
            note(Duration.Quarter, 74).withStemDirection(StemDirection.Down),
          ],
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'SLR-S1',
    title: 'S-shaped / inflected Bezier slurs (SLR-S1)',
    note: 'An S-shaped slur (`sCurve: true`) inflects its second Bezier control point in the opposite vertical direction, producing a smooth wave across wide intervals or cross-staff phrases (Behind Bars pp. 114–115).',
    build: () =>
      score([
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Quarter, pitch(60)).copyWith({
                slurs: [{ placement: 'start', number: 1, sCurve: true }],
              }),
            ]),
            note(Duration.Quarter, 67),
            note(Duration.Quarter, 74),
            new NoteSet([
              new Note(Duration.Quarter, pitch(81)).copyWith({
                slurs: [{ placement: 'stop', number: 1 }],
              }),
            ]),
          ],
        ]),
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Quarter, pitch(81)).copyWith({
                slurs: [{ placement: 'start', number: 1, sCurve: true }],
              }),
            ]),
            note(Duration.Quarter, 74),
            note(Duration.Quarter, 67),
            new NoteSet([
              new Note(Duration.Quarter, pitch(60)).copyWith({
                slurs: [{ placement: 'stop', number: 1 }],
              }),
            ]),
          ],
        ]),
      ]),
    perLine: 2,
  },
  {
    id: 'SLR-DASH',
    title: 'Editorial dashed & dotted slurs and ties (SLR-DASH)',
    note: 'Editorial slurs and ties distinguish an editor’s additions from the composer’s original markings using dashed (`lineType: "dashed"`) or dotted (`lineType: "dotted"`) curves (Behind Bars p. 122).',
    build: () =>
      score([
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Quarter, pitch(67)).copyWith({
                slurs: [{ placement: 'start', number: 1, lineType: 'dashed' }],
              }),
            ]),
            note(Duration.Quarter, 69),
            note(Duration.Quarter, 71),
            new NoteSet([
              new Note(Duration.Quarter, pitch(72)).copyWith({
                slurs: [{ placement: 'stop', number: 1 }],
              }),
            ]),
          ],
        ]),
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Half, pitch(72)).copyWith({
                tieSpans: [{ placement: 'start', number: 1, lineType: 'dashed' }],
              }),
            ]),
            new NoteSet([
              new Note(Duration.Half, pitch(72)).copyWith({
                tieSpans: [{ placement: 'stop', number: 1, lineType: 'dashed' }],
              }),
            ]),
          ],
        ]),
        new Measure([
          [
            new NoteSet([
              new Note(Duration.Quarter, pitch(76)).copyWith({
                slurs: [{ placement: 'start', number: 1, lineType: 'dotted' }],
              }),
            ]),
            note(Duration.Quarter, 74),
            note(Duration.Quarter, 72),
            new NoteSet([
              new Note(Duration.Quarter, pitch(71)).copyWith({
                slurs: [{ placement: 'stop', number: 1 }],
              }),
            ]),
          ],
        ]),
      ]),
    perLine: 3,
  },
  {
    id: 'FTH-PLAY',
    title: 'Feathered beams with accelerating & decelerating playback (BEA-7, FTH-PLAY)',
    note: 'Fanned secondary beams (`beamFan: "accel"` and `"rit"`) visually fan open or closed and warp playback durations across the beamed group while preserving total beat alignment (Behind Bars p. 158).',
    build: () => {
      const fanned = (midi: number, group: number, fan: 'accel' | 'rit') =>
        new NoteSet([
          new Note(Duration.Eighth, pitch(midi)).copyWith({ beamGroup: group, beamFan: fan }),
        ]);
      const fannedRun = (base: number, group: number, fan: 'accel' | 'rit') =>
        [0, 2, 4, 5, 7, 5, 4, 2].map((step) => fanned(base + step, group, fan));
      return score([
        new Measure([fannedRun(60, 401, 'accel')]),
        new Measure([fannedRun(60, 402, 'rit')]),
      ]);
    },
    perLine: 2,
  },
  {
    id: 'CUE-GEN',
    title: 'Automatic cue note generation with instrument label (CUE-GEN)',
    note: 'A cue-sized secondary voice (`isCue: true`) generated from another sounding part, complete with the source instrument label ("Fl.") above the staff and a full-measure rest in the resting player’s main voice (Behind Bars pp. 564–570).',
    build: () => {
      const mainVoice = [rest(Duration.Whole)];
      const cueVoice = [
        cue(Duration.Quarter, 72).withStaffText('Fl.'),
        cue(Duration.Quarter, 74),
        cue(Duration.Quarter, 76),
        cue(Duration.Quarter, 79),
      ];
      return new Score('Cue Notes', '', { fifths: 0 }, [
        new Part('Oboe', [
          new Staff(Clef.Treble, [
            new Measure([mainVoice, cueVoice]),
            new Measure([
              [note(Duration.Quarter, 67), note(Duration.Quarter, 69), note(Duration.Half, 71)],
            ]),
          ]),
        ]),
      ]);
    },
    perLine: 2,
  },
  {
    id: 'COND-1',
    title: 'Orchestral condensing & part reduction: "a 2", "I.", "II.", "I. / II." (COND-1)',
    note: 'Two wind players condensed onto a single staff: bar 1 in unison ("a 2"), bar 2 Player 1 solo ("I."), bar 3 Player 2 solo ("II."), and bar 4 two independent voices with opposite stems ("I. / II.", Behind Bars pp. 509–514).',
    build: () =>
      new Score('Condensing', '', { fifths: 0 }, [
        new Part('Flutes 1.2', [
          new Staff(Clef.Treble, [
            new Measure([[note(Duration.Half, 72).withStaffText('a 2'), note(Duration.Half, 76)]]),
            new Measure([[note(Duration.Half, 79).withStaffText('I.'), note(Duration.Half, 77)]]),
            new Measure([[note(Duration.Half, 71).withStaffText('II.'), note(Duration.Half, 72)]]),
            new Measure([
              [
                note(Duration.Half, 79)
                  .withStaffText('I. / II.')
                  .withStemDirection(StemDirection.Up),
                note(Duration.Half, 81).withStemDirection(StemDirection.Up),
              ],
              [
                note(Duration.Half, 72).withStemDirection(StemDirection.Down),
                note(Duration.Half, 76).withStemDirection(StemDirection.Down),
              ],
            ]),
          ]),
        ]),
      ]),
    perLine: 4,
  },
  {
    id: 'HRP-1',
    title: 'Harp pedal diagrams: D C B | E F G A (HRP-1)',
    note: 'Standard 7-pedal harp diagrams (`| | | ┃ | | | |`) showing left-foot (D, C, B) and right-foot (E, F, G, A) pedal notches above (flat, -1), across (natural, 0), or below (sharp, +1) the horizontal line (Behind Bars pp. 366–369).',
    build: () =>
      new Score('Harp Pedals', '', { fifths: 0 }, [
        new Part('Harp', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                note(Duration.Quarter, 60),
                note(Duration.Quarter, 64),
                note(Duration.Quarter, 67),
                note(Duration.Quarter, 72),
              ],
            ]).withHarpPedals([0, 0, -1, -1, 0, 0, 0]),
            new Measure([
              [
                note(Duration.Quarter, 62),
                note(Duration.Quarter, 66),
                note(Duration.Quarter, 69),
                note(Duration.Quarter, 74),
              ],
            ]).withHarpPedals([0, 1, 0, 0, 1, 0, 0]),
            new Measure([[note(Duration.Whole, 71)]]).withHarpPedals([-1, 0, -1, 1, 0, 1, -1]),
          ]),
        ]),
      ]),
    perLine: 3,
  },
  {
    id: 'HRP-2',
    title:
      'Harp pedal diagram collision avoidance: low ledger lines, down-stems & dynamics (HRP-1)',
    note: 'Harp pedal diagrams automatically clear deep ledger-line notes below the staff (bar 1: F3–A3–C4), downward stems (bar 2), and below-staff slurs, articulations, and dynamics (bar 3) via VerticalStackEngine and NoteLayout bounds.',
    build: () => {
      const slurredStart = new NoteSet([
        new Note(Duration.Quarter, pitch(60)).copyWith({
          articulations: [Articulation.Staccato],
          dynamic: Dynamic.MP,
          slur: { placement: 'start' },
        }),
      ]);
      const slurredMid = new NoteSet([
        new Note(Duration.Quarter, pitch(57)).copyWith({
          articulations: [Articulation.Accent],
        }),
      ]);
      const slurredEnd = new NoteSet([
        new Note(Duration.Half, pitch(62)).copyWith({
          slur: { placement: 'stop' },
        }),
      ]);
      return new Score('Harp Collision Test', '', { fifths: 0 }, [
        new Part('Harp', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                note(Duration.Quarter, 53), // F3 (3 ledger lines below treble staff)
                note(Duration.Quarter, 57), // A3 (2 ledger lines below)
                note(Duration.Quarter, 60), // C4 (1 ledger line below)
                note(Duration.Quarter, 64), // E4
              ],
            ]).withHarpPedals([-1, 0, -1, 0, 1, 0, 1]),
            new Measure([
              [
                note(Duration.Quarter, 62).withStemDirection(StemDirection.Down),
                note(Duration.Quarter, 64).withStemDirection(StemDirection.Down),
                note(Duration.Quarter, 67),
                note(Duration.Quarter, 71),
              ],
            ]).withHarpPedals([0, 1, 0, 0, 1, 0, 0]),
            new Measure([[slurredStart, slurredMid, slurredEnd]]).withHarpPedals([
              -1, -1, -1, 1, 1, 1, 0,
            ]),
          ]),
        ]),
      ]);
    },
    perLine: 3,
  },
];

const root = document.getElementById('cases');
const params = new URLSearchParams(location.search);
const only = params.get('case');
const prefix = params.get('only');
const isShowcase = params.get('showcase') === '1';
/** `?perLine=2` magnifies every case by forcing fewer bars into each system. */
const urlPerLine = params.get('perLine') ? Number(params.get('perLine')) : undefined;
/** `?ls=16` grows the staff itself, which is the only way to judge a glyph's shape. */
const urlLs = params.get('ls') ? Number(params.get('ls')) : undefined;
/** `?systems=3` shows more of the page than the first system. */
const urlSystems = params.get('systems') ? Number(params.get('systems')) : undefined;

const sourceCases = isShowcase ? SHOWCASE_CASES : CASES;
const selected = only
  ? [...CASES, ...SHOWCASE_CASES].filter((c) => c.id === only)
  : prefix
    ? sourceCases.filter((c) => c.id.startsWith(prefix))
    : sourceCases;

/**
 * Nothing to draw into when this module is loaded by a test rather than by the page.
 *
 * The font is awaited before the first render rather than repainting afterwards: the harness
 * paints once, and the visual suite shoots what that paint produced.
 */
if (root) {
  await ensureMusicFont();

  const mismatch = caseIdMismatch();

  if (mismatch) {
    const warning = document.createElement('pre');
    warning.style.color = '#b91c1c';
    warning.textContent = mismatch;
    root.appendChild(warning);
  }

  for (const c of selected) {
    const section = document.createElement('div');
    section.className = 'case';
    section.id = `case-${c.id}`;

    const h = document.createElement('h3');
    h.textContent = `${c.id} — ${c.title}`;
    section.appendChild(h);

    const p = document.createElement('p');
    p.className = 'note';
    p.textContent = c.note;
    section.appendChild(p);

    const holder = document.createElement('div');
    holder.className = 'shot';
    section.appendChild(holder);
    root.appendChild(section);

    try {
      const perLine = urlPerLine ?? c.perLine;
      let config = { ...CONFIG, ...c.config };
      if (perLine) config = { ...config, measuresPerLine: perLine };
      if (urlLs) config = { ...config, staffLineSpacing: urlLs };
      render(holder, config, c.build(), urlSystems ?? c.systems ?? 1);
    } catch (err) {
      const pre = document.createElement('pre');
      pre.style.color = '#b91c1c';
      pre.textContent = String(err instanceof Error ? err.stack : err);
      holder.appendChild(pre);
    }
  }

  // Signals the screenshot script and the visual suite that every case has painted.
  document.body.dataset.ready = 'true';
}

export { StemDirection };
