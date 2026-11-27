import {
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  Pitch,
  StemDirection,
  Syllabic,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig } from '../../layouts/LayoutConfig';
import { lyricFontOf, measureText } from '../../layouts/LayoutUtils';
import {
  calculateMeasureLayout,
  collectSpacingSegments,
  distributeSpacing,
  measureRhythmicWidth,
  mergeSpacingSegments,
  spacingWeight,
  systemRhythmicWidth,
} from '../../layouts/MeasureLayout';

describe('MeasureLayout', () => {
  const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);
  const currentTimeSig = { beats: 4, beatType: 4 };

  describe('collectSpacingSegments', () => {
    it('should collect segments for a simple measure', () => {
      const v = [
        new NoteSet([new Note(Duration.Quarter)]),
        new NoteSet([new Note(Duration.Quarter)]),
      ];
      const m = new Measure([v]);
      const segments = collectSpacingSegments(m, config);

      expect(segments.length).toBe(2);
      expect(segments[0].onset).toBe(0);
      expect(segments[0].nextOnset).toBe(1);
    });

    it('should add extra width for accidentals and dots', () => {
      const noteWithDot = new NoteSet([new Note(Duration.Quarter)]).withDuration(
        Duration.Quarter,
        1,
      );
      const m = new Measure([[noteWithDot]]);

      const segments = collectSpacingSegments(m, config);
      expect(segments[0].minWidth).toBeGreaterThan(config.minNoteSpacing);
    });

    /**
     * Whether a sign prints is decided by the bar's context, not by `Note.accidental` — which
     * says the note is altered, not that anything is drawn. Budgeting from the field alone
     * reserved room for 95 signs that were never drawn across the audit corpus and left 69
     * that were, which is how a natural came to be printed through the previous notehead.
     */
    const twoNotes = (first: Pitch, second: Pitch) =>
      new Measure([
        [
          new NoteSet([new Note(Duration.Quarter, first)]),
          new NoteSet([new Note(Duration.Quarter, second)]),
        ],
      ]);

    /** The width of the segment that runs up to the second note. */
    const secondSegment = (m: Measure, keySignature?: { fifths: number }) =>
      collectSpacingSegments(m, config, Clef.Treble, keySignature)[0].minWidth;

    it('pays for a sign the bar resolves even where the note carries none', () => {
      // C4 then F#4 in C major: nothing set F#'s `accidental`, but the bar prints a sharp.
      const withSharp = secondSegment(twoNotes(new Pitch(60), new Pitch(66)));
      const plain = secondSegment(twoNotes(new Pitch(60), new Pitch(65)));

      expect(withSharp).toBeGreaterThan(plain);
    });

    it('does not pay for a sign the key signature already states', () => {
      // The same F#4, now in G major, where the signature says it and nothing is printed.
      const inC = secondSegment(twoNotes(new Pitch(60), new Pitch(66)));
      const inG = secondSegment(twoNotes(new Pitch(60), new Pitch(66)), { fifths: 1 });

      expect(inG).toBeLessThan(inC);
    });

    it('does not pay twice for a sign the bar has already printed', () => {
      const once = secondSegment(twoNotes(new Pitch(60), new Pitch(66)));
      const restated = secondSegment(twoNotes(new Pitch(66), new Pitch(66)));

      expect(restated).toBeLessThan(once);
    });
  });

  describe('systemRhythmicWidth', () => {
    const ls = config.staffLineSpacing;
    const rest = (d: Duration) => new NoteSet([new Note(d, undefined, true)]);
    const note = (d: Duration) => new NoteSet([new Note(d, new Pitch(71, 6, 0, 4))]);
    // A run of short rests, as note entry leaves behind a very short note.
    const run = [
      Duration.TwoHundredFiftySixth,
      Duration.OneHundredTwentyEighth,
      Duration.SixtyFourth,
      Duration.ThirtySecond,
    ];
    const segmentsOf = (voice: NoteSet[]) =>
      collectSpacingSegments(new Measure([voice]), config, Clef.Treble);

    // The same run on beat one of one staff and on beat two of the other.
    const early = [
      note(Duration.TwoHundredFiftySixth),
      ...run.map(rest),
      rest(Duration.Sixteenth),
      rest(Duration.Eighth),
      rest(Duration.Quarter),
      rest(Duration.Half),
    ];
    const late = [
      note(Duration.Quarter),
      note(Duration.TwoHundredFiftySixth),
      ...run.map(rest),
      rest(Duration.Sixteenth),
      rest(Duration.Eighth),
      rest(Duration.Quarter),
    ];

    it('pays for interleaved rhythms on both staves, not just the wider', () => {
      const a = segmentsOf(early);
      const b = segmentsOf(late);
      const widest = Math.max(measureRhythmicWidth(a, ls), measureRhythmicWidth(b, ls));
      const merged = systemRhythmicWidth([a, b], ls);

      // Each run of rests needs its width in its own columns.
      expect(merged).toBeGreaterThan(widest * 1.4);
    });

    it('is the widest staff when the staves move together', () => {
      const a = segmentsOf(early);
      expect(systemRhythmicWidth([a, a], ls)).toBeCloseTo(measureRhythmicWidth(a, ls), 6);
    });

    it('holds every staff to its own minimums once merged', () => {
      const a = segmentsOf(early);
      const b = segmentsOf(late);
      const merged = mergeSpacingSegments([...a, ...b]);
      const x = distributeSpacing(merged, systemRhythmicWidth([a, b], ls));

      for (const seg of [...a, ...b]) {
        expect(x.get(seg.nextOnset)! - x.get(seg.onset)!).toBeGreaterThanOrEqual(
          seg.minWidth - 1e-6,
        );
      }
    });
  });

  describe('distributeSpacing', () => {
    // Two segments, the second twice as long as the first, with equal minimums.
    const segments = () => [
      { onset: 0, nextOnset: 1, minWidth: 20 },
      { onset: 1, nextOnset: 3, minWidth: 20 },
    ];

    it('fills exactly the width it is given', () => {
      expect(distributeSpacing(segments(), 100).get(3)).toBeCloseTo(100, 6);
    });

    it('gives the longer note more space than the shorter one', () => {
      const x = distributeSpacing(segments(), 100);
      const first = x.get(1)!;
      const second = x.get(3)! - first;
      expect(second).toBeGreaterThan(first);
    });

    it('gives it less than double, which is the point of the curve', () => {
      // Behind Bars: each doubling of duration earns progressively *less* than double the
      // space. A linear division is what this replaced.
      const x = distributeSpacing(segments(), 100);
      const first = x.get(1)!;
      const second = x.get(3)! - first;
      expect(second).toBeLessThan(2 * first);
    });

    it('reproduces the old linear division at an exponent of 1', () => {
      const x = distributeSpacing(segments(), 100, 1);
      expect(x.get(1)).toBeCloseTo(40, 6);
      expect(x.get(3)).toBeCloseTo(100, 6);
    });

    it('flattens toward equal spacing as the exponent falls', () => {
      const ratio = (exponent: number) => {
        const x = distributeSpacing(segments(), 100, exponent);
        const first = x.get(1)!;
        return (x.get(3)! - first) / first;
      };

      expect(ratio(0.3)).toBeLessThan(ratio(0.5));
      expect(ratio(0.5)).toBeLessThan(ratio(1));
    });

    it('shrinks everything proportionally when the minimums do not fit', () => {
      // 40 units of minimum into 20 units of space: nothing is discretionary, so the curve
      // does not enter into it and the result still fills the width exactly.
      const x = distributeSpacing(segments(), 20);
      expect(x.get(1)).toBeCloseTo(10, 6);
      expect(x.get(3)).toBeCloseTo(20, 6);
    });
  });

  describe('spacingWeight', () => {
    it('is 1 for a quarter note, whatever the exponent', () => {
      expect(spacingWeight(1)).toBeCloseTo(1, 6);
      expect(spacingWeight(1, 0.3)).toBeCloseTo(1, 6);
    });

    it('gives a whole note twice a quarter at the default exponent', () => {
      expect(spacingWeight(4) / spacingWeight(1)).toBeCloseTo(2, 6);
    });

    it('gives an eighth about 0.71 of a quarter', () => {
      expect(spacingWeight(0.5)).toBeCloseTo(0.7071, 3);
    });

    it('clamps an exponent outside the musically meaningful range', () => {
      expect(spacingWeight(4, 5)).toBeCloseTo(spacingWeight(4, 1), 6);
      expect(spacingWeight(4, 0)).toBeCloseTo(spacingWeight(4, 0.3), 6);
    });

    it('is zero for a zero or negative duration', () => {
      expect(spacingWeight(0)).toBe(0);
      expect(spacingWeight(-1)).toBe(0);
    });
  });

  describe('calculateMeasureLayout', () => {
    it('should create a valid layout object', () => {
      const m = new Measure([[new NoteSet([new Note(Duration.Whole)])]]);
      const layout = calculateMeasureLayout(
        m,
        0,
        1,
        0,
        200,
        100,
        Clef.Treble,
        currentTimeSig,
        config,
      );

      expect(layout.measure.voices).toBeDefined();
      expect(layout.width).toBe(200);
      expect(layout.noteLayouts.length).toBe(1);
    });
  });
  /**
   * Behind Bars: a rest filling a whole bar is centred in it, whatever the metre — it is a
   * statement about the bar, not an event at beat one.
   */
  describe('whole-bar rests', () => {
    const restBar = (duration: Duration) =>
      new Measure([[new NoteSet([new Note(duration, undefined, true)])]]);

    const layoutOf = (m: Measure, x = 100, width = 300) =>
      calculateMeasureLayout(m, 1, 2, x, width, 100, Clef.Treble, currentTimeSig, config);

    /** Where the music body starts: after the header padding for a mid-system bar. */
    const bodyStart = (x: number) => x + config.staffLineSpacing * 2.2;

    it('centres a whole rest between the barlines', () => {
      const x = 100;
      const width = 300;
      const rest = layoutOf(restBar(Duration.Whole), x, width).noteLayouts[0];

      // An ordinary bar has no signature at its start, so the rest sits at the exact midpoint
      // of the bar. Measuring from the end of the *header* — which also holds the generic
      // spacing padding every bar gets — put it about a staff space right of centre.
      expect(rest.x).toBeCloseTo(x + width / 2, 4);
    });

    it('is not thrown off by the spacing padding before the first note', () => {
      const rest = layoutOf(restBar(Duration.Whole), 100, 300).noteLayouts[0];
      expect(rest.x).not.toBeCloseTo((bodyStart(100) + 400) / 2, 1);
    });

    it('centres it regardless of the metre it fills', () => {
      const inFour = layoutOf(restBar(Duration.Whole)).noteLayouts[0].x;
      const inThree = calculateMeasureLayout(
        restBar(Duration.Whole),
        1,
        2,
        100,
        300,
        100,
        Clef.Treble,
        { beats: 3, beatType: 4 },
        config,
      ).noteLayouts[0].x;

      expect(inFour).toBeCloseTo(inThree, 4);
    });

    it('centres a bar whose only content is a rest of any duration', () => {
      const rest = layoutOf(restBar(Duration.Half)).noteLayouts[0];
      expect(rest.x).toBeCloseTo(100 + 300 / 2, 4);
    });

    it('shifts right of centre past a key signature the bar carries', () => {
      // A key change belongs to the bar but is not its music, so the rest centres in what is
      // left rather than under the accidentals.
      const withKey = restBar(Duration.Whole).withKeySignature({ fifths: 4 });
      const plain = layoutOf(restBar(Duration.Whole)).noteLayouts[0];
      const shifted = layoutOf(withKey).noteLayouts[0];

      expect(shifted.x).toBeGreaterThan(plain.x);
    });

    it('leaves a rest that shares its bar with notes at its onset', () => {
      const m = new Measure([
        [
          new NoteSet([new Note(Duration.Half, undefined, true)]),
          new NoteSet([new Note(Duration.Half)]),
        ],
      ]);
      const rest = layoutOf(m).noteLayouts[0];

      // First event of the bar: at the start of the body, nowhere near the centre.
      expect(rest.x).toBeCloseTo(bodyStart(100), 4);
    });

    it('moves the stem anchor with it', () => {
      // The anchor keeps its own offset from the note's x — centring translates the whole
      // layout rather than collapsing the two together.
      const uncentred = layoutOf(
        new Measure([
          [
            new NoteSet([new Note(Duration.Half, undefined, true)]),
            new NoteSet([new Note(Duration.Half)]),
          ],
        ]),
      ).noteLayouts[0];
      const centred = layoutOf(restBar(Duration.Whole)).noteLayouts[0];

      expect(centred.stemX - centred.x).toBeCloseTo(uncentred.stemX - uncentred.x, 4);
      expect(centred.x).toBeGreaterThan(uncentred.x);
    });
  });

  describe('polyphonic tuplet alignment', () => {
    it('aligns simultaneous notes across voices when tuplets accumulate floating-point rounding', () => {
      // Voice 0: 6 eighth-note triplets (duration 2.0) followed by another triplet
      const triplet = () =>
        new NoteSet([
          new Note(Duration.Eighth).withTuplet({ actual: 3, normal: 2, type: 'start' }),
        ]);
      const v0 = [triplet(), triplet(), triplet(), triplet(), triplet(), triplet(), triplet()];

      // Voice 1: Half note (duration 2.0) followed by a quarter note
      const v1 = [
        new NoteSet([new Note(Duration.Half)]),
        new NoteSet([new Note(Duration.Quarter)]),
      ];

      const m = new Measure([v0, v1]);
      const segments = collectSpacingSegments(m, config);

      // Verify that no ghost micro-segment exists around beat 2
      const onsets = segments.map((s) => s.onset);
      expect(onsets).toContain(2);
      expect(onsets.some((o) => Math.abs(o - 2) < 1e-4 && o !== 2)).toBe(false);

      // Verify that layout places note 6 of voice 0 and note 1 of voice 1 at the exact same x
      const ml = calculateMeasureLayout(m, 1, 2, 0, 200, 100, Clef.Treble, currentTimeSig, config);
      const v0Note6 = ml.voiceLayouts[0][6];
      const v1Note1 = ml.voiceLayouts[1][1];

      expect(v0Note6.x).toBeCloseTo(v1Note1.x, 4);
    });
  });

  describe('polyphonic rest collision avoidance', () => {
    it('places upper voice rests above lower voice notes with downward stems without collision', () => {
      // Voice 0 (lower accompaniment): down-stem eighth notes in bass clef
      const v0Note = (step: number, octave: number) => {
        const n = new Note(Duration.Eighth, new Pitch(60, step, 0, octave)).withStemDirection(
          StemDirection.Down,
        );
        return new NoteSet([n]);
      };

      const v0 = [
        v0Note(2, 3), // E3
        v0Note(4, 3), // G#3
        v0Note(0, 4), // C#4
      ];

      // Voice 1 (upper melody entering later): half rest on beats 1-2, then up-stem melody
      const restNote = new Note(Duration.Half, undefined, true);
      const melodyNote = new Note(Duration.Quarter, new Pitch(68, 4, 1, 4)).withStemDirection(
        StemDirection.Up,
      );
      const v1 = [new NoteSet([restNote]), new NoteSet([melodyNote])];

      const m = new Measure([v0, v1]);
      const staffY = 200;
      const ml = calculateMeasureLayout(m, 0, 1, 0, 300, staffY, Clef.Bass, currentTimeSig, config);

      const restLayout = ml.voiceLayouts[1][0];
      const v0FirstNote = ml.voiceLayouts[0][0];

      // Upper voice rest should be placed above the lower voice notes (y < staffY, where staffY is middle line)
      expect(restLayout.y).toBeLessThan(staffY);
      expect(restLayout.stemDirection).toBe(StemDirection.Up);
      // Rest must sit clear of the lower voice notehead and stem
      expect(restLayout.y).toBeLessThan(v0FirstNote.stemTopY);
    });
  });

  /**
   * FIV-A1: a bar that changes key reads its notes in the new key. The layout is handed the key
   * the bar was *entered* in (for its cancellation naturals), and used to resolve the bar's
   * accidentals against that too — G major's B and F♯ printed as B♮ and F♯.
   */
  it('resolves a key-change bar against its own key, not the one before it', () => {
    const m = new Measure(
      [
        [
          new NoteSet([new Note(Duration.Quarter, new Pitch(71))]),
          new NoteSet([new Note(Duration.Quarter, new Pitch(66))]),
        ],
      ],
      { fifths: 1 },
    );
    const layout = calculateMeasureLayout(
      m,
      5,
      6,
      0,
      300,
      100,
      Clef.Treble,
      currentTimeSig,
      config,
      5,
      false,
      { fifths: -3 },
    );
    const signs = layout.noteLayouts.flatMap((nl) =>
      nl.noteheadLayouts.map((h) => h.resolvedAccidental ?? null),
    );

    expect(signs).toEqual([null, null]);
    expect(layout.cancelKeySignature).toEqual({ fifths: -3 });
  });

  /**
   * FIV-L2: under semiquavers two words were set closer than their own widths, and "bres dans"
   * printed as one word. Neighbouring syllables need half of each plus a gap.
   */
  it('spreads notes until their syllables clear each other', () => {
    const words = ['brumeuses', 'rivières'];
    const sixteenth = (text: string, syllabic: Syllabic) =>
      new NoteSet([new Note(Duration.Sixteenth, new Pitch(64))]).withLyric({ text, syllabic });
    const m = new Measure([
      [sixteenth(words[0], Syllabic.Single), sixteenth(words[1], Syllabic.Single)],
    ]);

    const [first] = collectSpacingSegments(m, config);
    const font = lyricFontOf(config);
    const need = (measureText(words[0], font) + measureText(words[1], font)) / 2;

    expect(need).toBeGreaterThan(0);
    expect(first.minWidth).toBeGreaterThanOrEqual(need + config.staffLineSpacing * 0.9 - 0.01);
  });
});
