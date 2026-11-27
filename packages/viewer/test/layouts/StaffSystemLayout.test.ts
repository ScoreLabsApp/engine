import {
  Accidental,
  Articulation,
  Clef,
  Duration,
  Dynamic,
  HairpinType,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig } from '../../layouts/LayoutConfig';
import { calculateStaffSystemLayout } from '../../layouts/StaffSystemLayout';

describe('StaffSystemLayout', () => {
  const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);
  const timeSig = { beats: 4, beatType: 4 };
  const keySig = { fifths: 0 };

  it('should layout a single-staff system', () => {
    const staff = new Staff(Clef.Treble, [new Measure([[]])]);
    const part = new Part('Piano', [staff]);
    const score = new Score('Test Score', 'Composer', keySig, [part]);

    const layout = calculateStaffSystemLayout(
      score,
      0,
      0,
      500,
      0,
      4,
      keySig,
      timeSig,
      [Clef.Treble],
      config,
    );

    expect(layout.staffLayouts.length).toBe(1);
    expect(layout.height).toBeGreaterThan(0);
    expect(layout.measuresInSystem).toBe(1);
  });

  it('should align multiple staves horizontally', () => {
    const staff1 = new Staff(Clef.Treble, [new Measure([[]])]);
    const staff2 = new Staff(Clef.Bass, [new Measure([[]])]);
    const part = new Part('Piano', [staff1, staff2]);
    const score = new Score('Test Score', 'Composer', keySig, [part]);

    const layout = calculateStaffSystemLayout(
      score,
      0,
      0,
      500,
      0,
      4,
      keySig,
      timeSig,
      [Clef.Treble, Clef.Bass],
      config,
    );

    expect(layout.staffLayouts.length).toBe(2);
    expect(layout.staffLayouts[0].x).toBe(layout.staffLayouts[1].x);
    expect(layout.staffLayouts[0].width).toBe(layout.staffLayouts[1].width);
    expect(layout.staffLayouts[1].y).toBeGreaterThan(layout.staffLayouts[0].y);
  });

  it('reserves room over a rest the file places above the staff', () => {
    // Brindisi's snare part writes its upper voice's rests at C6, three spaces over the staff.
    // They carry no pitch, and the reserve skipped them, so the staff above was set onto them.
    const gapOver = (restDisplay?: { displayStep: number; displayOctave: number }) => {
      const upper = new Staff(Clef.Treble, [
        // Low enough that the music sets the gap, not the floor under it.
        new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(48))])]]),
      ]);
      const rest = Note.fromJSON({ duration: Duration.Whole, isRest: true, restDisplay });
      const lower = new Staff(Clef.Treble, [new Measure([[new NoteSet([rest])]])]);
      const score = new Score('Test Score', 'Composer', keySig, [
        new Part('P1', [upper]),
        new Part('P2', [lower]),
      ]);
      const layout = calculateStaffSystemLayout(
        score,
        0,
        0,
        500,
        0,
        4,
        keySig,
        timeSig,
        [Clef.Treble, Clef.Treble],
        config,
      );
      return layout.staffLayouts[1].y - layout.staffLayouts[0].y;
    };

    const ls = config.staffLineSpacing;
    // C6 is the fourth space over the top line; the rest reaches a space beyond it.
    expect(gapOver({ displayStep: 0, displayOctave: 6 })).toBeGreaterThan(gapOver() + 2 * ls);
  });

  it('holds a level for each hand where the hands are marked differently', () => {
    // L'Inverno opens f in the right hand against p in the left. Each takes a level of its own
    // between the staves, and reserving only the one line set the p on the left hand's note.
    const handsApart = (left: Dynamic) => {
      const hand = (pitch: number, dynamic: Dynamic, clef: Clef) =>
        new Staff(clef, [
          new Measure([
            [new NoteSet([new Note(Duration.Whole, new Pitch(pitch)).withDynamic(dynamic)])],
          ]),
        ]);
      const score = new Score('Test Score', 'Composer', keySig, [
        new Part('Piano', [hand(60, Dynamic.F, Clef.Treble), hand(60, left, Clef.Bass)]),
      ]);
      const layout = calculateStaffSystemLayout(
        score,
        0,
        0,
        500,
        0,
        4,
        keySig,
        timeSig,
        [Clef.Treble, Clef.Bass],
        config,
      );
      return layout.staffLayouts[1].y - layout.staffLayouts[0].y;
    };

    expect(handsApart(Dynamic.P)).toBeGreaterThan(handsApart(Dynamic.F) + config.staffLineSpacing);
  });

  it('reserves room for a tempo marking lifted over a high passage', () => {
    // The Pathétique's metronome marks stand over a right hand ledger lines up; the renderer
    // lifts them clear of it, and the system has to have kept the room, or they land in the
    // pedal row of the system above.
    const headroomOver = (pitch: number, withTempo: boolean) => {
      const staff = new Staff(Clef.Treble, [
        new Measure([[new NoteSet([new Note(Duration.Whole, new Pitch(pitch))])]]),
      ]);
      const plain = new Score('Test Score', 'Composer', keySig, [new Part('Piano', [staff])]);
      const score = withTempo
        ? plain.withMeasureMetadata(0, { tempo: { bpm: 60, duration: Duration.Eighth } } as never)
        : plain;
      return (
        calculateStaffSystemLayout(score, 0, 0, 500, 0, 4, keySig, timeSig, [Clef.Treble], config)
          .headroom ?? 0
      );
    };

    // Over C7, five ledger lines up, the marking stands on the note rather than beside it: the
    // system keeps more than the note alone asks for.
    expect(headroomOver(96, true)).toBeGreaterThan(
      headroomOver(96, false) + config.staffLineSpacing / 2,
    );
  });

  it('keeps a dynamic under one part clear of the slurs over the next', () => {
    // Brahms's Hungarian Dance: the first violins' sf, hung under their staff, was set on the
    // slur over the seconds'.
    const gapOverSlur = (slurred: boolean) => {
      const upper = new Staff(Clef.Treble, [
        new Measure([
          [
            new NoteSet([new Note(Duration.Half, new Pitch(72))]).withDynamic(Dynamic.SFZ),
            new NoteSet([new Note(Duration.Half, new Pitch(72))]),
          ],
        ]),
      ]);
      const first = new NoteSet([new Note(Duration.Half, new Pitch(79))]);
      const last = new NoteSet([new Note(Duration.Half, new Pitch(81))]);
      const lower = new Staff(Clef.Treble, [
        new Measure([
          [
            slurred ? first.withSlur({ placement: 'start', number: 1 }) : first,
            slurred ? last.withSlur({ placement: 'stop', number: 1 }) : last,
          ],
        ]),
      ]);
      const score = new Score('Test Score', 'Composer', keySig, [
        new Part('Violin I', [upper]),
        new Part('Violin II', [lower]),
      ]);
      const layout = calculateStaffSystemLayout(
        score,
        0,
        0,
        500,
        0,
        4,
        keySig,
        timeSig,
        [Clef.Treble, Clef.Treble],
        config,
      );
      return layout.staffLayouts[1].y - layout.staffLayouts[0].y;
    };

    expect(gapOverSlur(true)).toBeGreaterThan(gapOverSlur(false) + config.staffLineSpacing);
  });

  /** The distance between two parts' staves, the lower one's notes slurred or not. */
  const partGap = (
    upperNotes: number[],
    lowerNotes: [number[], number[]],
    slurred: boolean,
    upperDynamic?: Dynamic,
  ) => {
    const upperSets = upperNotes.map((m) => new NoteSet([new Note(Duration.Half, new Pitch(m))]));
    if (upperDynamic) upperSets[0] = upperSets[0].withDynamic(upperDynamic);
    const [first, last] = lowerNotes.map(
      (chord) => new NoteSet(chord.map((m) => new Note(Duration.Half, new Pitch(m)))),
    );
    const lower = new Staff(Clef.Treble, [
      new Measure([
        [
          slurred ? first.withSlur({ placement: 'start', number: 1 }) : first,
          slurred ? last.withSlur({ placement: 'stop', number: 1 }) : last,
        ],
      ]),
    ]);
    const score = new Score('Test Score', 'Composer', keySig, [
      new Part('Upper', [new Staff(Clef.Treble, [new Measure([upperSets])])]),
      new Part('Lower', [lower]),
    ]);
    const layout = calculateStaffSystemLayout(
      score,
      0,
      0,
      500,
      0,
      4,
      keySig,
      timeSig,
      [Clef.Treble, Clef.Treble],
      config,
    );
    return layout.staffLayouts[1].y - layout.staffLayouts[0].y;
  };

  it('keeps one part’s notes clear of the slur over the next part', () => {
    // A baritone sax's slur, over its high notes, was drawn up through the bass trombone's
    // beam: a slur over the staff below counted only under a dynamic or words.
    const low = [55, 57];
    const high: [number[], number[]] = [[81], [83]];
    expect(partGap(low, high, true)).toBeGreaterThan(partGap(low, high, false));
  });

  it('does not count a slur under the notes against the part above', () => {
    // Fauré's *Élégie*: the piano's slurs hang under its up-stemmed chords, and counted over
    // them they set the viola a page further away.
    const upper = [72, 72];
    const lowNotes: [number[], number[]] = [
      [64, 67],
      [65, 69],
    ];
    expect(partGap(upper, lowNotes, true, Dynamic.SFZ)).toBeCloseTo(
      partGap(upper, lowNotes, false, Dynamic.SFZ),
      5,
    );
  });

  it('keeps a dynamic under one part clear of the articulations over the next', () => {
    // Handel's continuo had the violas' f, hung under their staff, on its first staccato: the
    // marks on a note were not measured at all.
    const gapOverStaccato = (staccato: boolean) => {
      const upper = new Staff(Clef.Treble, [
        new Measure([
          [new NoteSet([new Note(Duration.Whole, new Pitch(72))]).withDynamic(Dynamic.F)],
        ]),
      ]);
      // A5 in the treble has its stem down, so the dot goes over it.
      const high = new Note(Duration.Whole, new Pitch(81));
      const lower = new Staff(Clef.Treble, [
        new Measure([
          [new NoteSet([staccato ? high.withArticulations([Articulation.Staccato]) : high])],
        ]),
      ]);
      const score = new Score('Test Score', 'Composer', keySig, [
        new Part('Viola', [upper]),
        new Part('Continuo', [lower]),
      ]);
      const layout = calculateStaffSystemLayout(
        score,
        0,
        0,
        500,
        0,
        4,
        keySig,
        timeSig,
        [Clef.Treble, Clef.Treble],
        config,
      );
      return layout.staffLayouts[1].y - layout.staffLayouts[0].y;
    };

    expect(gapOverStaccato(true)).toBeGreaterThan(
      gapOverStaccato(false) + config.staffLineSpacing / 2,
    );
  });

  it('sets a verse close under the staff, and under a low note only as far as it reaches', () => {
    // Soler's Christus factus est: with nothing below the staff the words stood four and a
    // half spaces under it, nearer the next staff than their own.
    const verseOffset = (midi: number) => {
      const note = new Note(Duration.Whole, new Pitch(midi)).withLyrics([{ text: 'la' }]);
      const staff = new Staff(Clef.Treble, [new Measure([[new NoteSet([note])]])]);
      const score = new Score('Test Score', 'Composer', keySig, [new Part('Soprano', [staff])]);
      const layout = calculateStaffSystemLayout(
        score,
        0,
        0,
        500,
        0,
        4,
        keySig,
        timeSig,
        [Clef.Treble],
        config,
      );
      return layout.staffLayouts[0].lyricsYOffset;
    };

    // B4 on the middle line: three spaces under the bottom one.
    expect(verseOffset(71)).toBe(5);
    // A3, two ledger lines down: further, clear of it.
    expect(verseOffset(57)).toBeGreaterThan(verseOffset(71));
  });

  it('reserves the accidental hanging under a low note', () => {
    // La puerta del vino: the mp between the hands was set on a natural under the right hand.
    const legroomWith = (accidental?: Accidental) => {
      // A3 under B4, so the chord's stem goes up and the A's natural is what hangs lowest.
      const low = new Note(Duration.Quarter, new Pitch(57));
      const staff = new Staff(Clef.Treble, [
        new Measure([
          [
            new NoteSet([
              accidental ? low.withAccidental(accidental) : low,
              new Note(Duration.Quarter, new Pitch(71)),
            ]),
          ],
        ]),
      ]);
      const score = new Score('Test Score', 'Composer', keySig, [new Part('Violin', [staff])]);
      return (
        calculateStaffSystemLayout(score, 0, 0, 500, 0, 4, keySig, timeSig, [Clef.Treble], config)
          .legroom ?? 0
      );
    };

    expect(legroomWith(Accidental.Natural)).toBeGreaterThan(legroomWith());
  });

  it('should filter invisible parts', () => {
    const staff1 = new Staff(Clef.Treble, [new Measure([[]])]);
    const staff2 = new Staff(Clef.Treble, [new Measure([[]])]);
    const part1 = new Part('P1', [staff1]);
    const part2 = new Part('P2', [staff2]);
    const score = new Score('Test Score', 'Composer', keySig, [part1, part2]);

    const layout = calculateStaffSystemLayout(
      score,
      0,
      0,
      500,
      0,
      4,
      keySig,
      timeSig,
      [Clef.Treble, Clef.Treble],
      config,
      1,
      [0],
    );

    expect(layout.staffLayouts.length).toBe(1);
    expect(layout.staffLayouts[0].staff).toBe(staff1);
  });

  it('does not emit cancellation naturals at score opening when staves have different key signatures', () => {
    // Score in G minor (-2 fifths), but Clarinet in Bb is written in C major (0 fifths)
    const mClarinet = new Measure([[]], { fifths: 0 });
    const mViolin = new Measure([[]], { fifths: -2 });
    const staffClarinet = new Staff(Clef.Treble, [mClarinet]);
    const staffViolin = new Staff(Clef.Treble, [mViolin]);
    const partClarinet = new Part('Clarinet', [staffClarinet]);
    const partViolin = new Part('Violin', [staffViolin]);
    const score = new Score('Score', 'Composer', { fifths: -2 }, [partClarinet, partViolin]);

    const layout = calculateStaffSystemLayout(
      score,
      0,
      0,
      500,
      0,
      1,
      { fifths: -2 },
      timeSig,
      [Clef.Treble, Clef.Treble],
      config,
    );

    expect(layout.staffLayouts.length).toBe(2);
    // Clarinet staff: keySignature 0, NO cancellation
    const pmlClarinet = layout.staffLayouts[0].preMeasureLayout.preMeasure;
    expect(pmlClarinet.keySignature?.fifths).toBe(0);
    expect(pmlClarinet.cancelKeySignature).toBeUndefined();

    // Violin staff: keySignature -2, NO cancellation
    const pmlViolin = layout.staffLayouts[1].preMeasureLayout.preMeasure;
    expect(pmlViolin.keySignature?.fifths).toBe(-2);
    expect(pmlViolin.cancelKeySignature).toBeUndefined();
  });

  it('allocates sufficient measure body width without robbing notes to pay for headers', () => {
    const notes1 = [
      new NoteSet([new Note(Duration.Quarter, new Pitch(60))]),
      new NoteSet([new Note(Duration.Quarter, new Pitch(62))]),
      new NoteSet([new Note(Duration.Quarter, new Pitch(64))]),
      new NoteSet([new Note(Duration.Quarter, new Pitch(65))]),
    ];
    const notes2 = [
      new NoteSet([new Note(Duration.Quarter, new Pitch(67))]),
      new NoteSet([new Note(Duration.Quarter, new Pitch(69))]),
      new NoteSet([new Note(Duration.Quarter, new Pitch(71))]),
      new NoteSet([new Note(Duration.Quarter, new Pitch(72))]),
    ];
    const m1 = new Measure([notes1]);
    const m2 = new Measure([notes2]);
    const staff = new Staff(Clef.Treble, [m1, m2]);
    const score = new Score('Header Allocation Test', '', keySig, [new Part('P1', [staff])]);

    const systemWidth = 600;
    const layout = calculateStaffSystemLayout(
      score,
      0,
      0,
      systemWidth,
      0,
      2,
      keySig,
      timeSig,
      [Clef.Treble],
      config,
    );

    const ml1 = layout.staffLayouts[0].measureLayouts[0];
    const ml2 = layout.staffLayouts[0].measureLayouts[1];

    expect(ml1.noteLayouts.length).toBe(4);
    expect(ml2.noteLayouts.length).toBe(4);

    for (let i = 0; i < 3; i++) {
      expect(ml1.noteLayouts[i + 1].x - ml1.noteLayouts[i].x).toBeGreaterThanOrEqual(
        config.staffLineSpacing * 2.0,
      );
      expect(ml2.noteLayouts[i + 1].x - ml2.noteLayouts[i].x).toBeGreaterThanOrEqual(
        config.staffLineSpacing * 2.0,
      );
    }
  });

  it('guarantees adequate clearance for shared dynamics between grand staff staves with chords', () => {
    // Staff 1 (upper): note with hairpin, above middle line so stem points down
    const upperNote = new Note(Duration.Quarter, new Pitch(72)); // C5 (+1 above middle line B4, stem down)
    const upperNoteSet = new NoteSet([upperNote]).withHairpin({
      type: HairpinType.Crescendo,
      placement: 'start',
    });
    const mUpper = new Measure([[upperNoteSet]]);

    // Staff 2 (lower): chord G2 (-4 in bass) and G3 (+3 in bass)
    // The chord's stem points UP because G2 is furthest from middle line D3.
    const chordNote1 = new Note(Duration.Quarter, new Pitch(43)); // G2 (-4)
    const chordNote2 = new Note(Duration.Quarter, new Pitch(55)); // G3 (+3)
    const lowerNoteSet = new NoteSet([chordNote1, chordNote2]);
    const mLower = new Measure([[lowerNoteSet]]);

    const staff1 = new Staff(Clef.Treble, [mUpper]);
    const staff2 = new Staff(Clef.Bass, [mLower]);
    const part = new Part('Piano', [staff1, staff2]);
    const score = new Score('Piano Dyn Test', '', keySig, [part]);

    const layout = calculateStaffSystemLayout(
      score,
      0,
      0,
      600,
      0,
      1,
      keySig,
      timeSig,
      [Clef.Treble, Clef.Bass],
      config,
    );

    const s0 = layout.staffLayouts[0];
    const s1 = layout.staffLayouts[1];
    const middleDist = s1.y - s0.y;

    // Minimum distance must accommodate upper reach down (6 pos = 3 ls), lower chord stem reach up (10 pos = 5 ls),
    // and the between-staves dynamic band (8.4 pos = 4.2 ls): (6 + 10 + 8.4) / 2 = 12.2 * ls.
    expect(middleDist).toBeGreaterThanOrEqual(config.staffLineSpacing * 12.0);
  });
});
