import { describe, expect, it } from 'vitest';

import { Accidental, Articulation, Duration, NoteheadShape, Ornament } from '../../models/types';
import { accidentalGlyph } from '../../rendering/glyphs/AccidentalGlyphs';
import { articulationGlyph, ornamentGlyph } from '../../rendering/glyphs/ArticulationGlyphs';
import {
  flagGlyph,
  flagStemReach,
  noteheadExtents,
  noteheadGlyph,
} from '../../rendering/glyphs/NoteGlyphs';
import { SMUFL } from '../../rendering/glyphs/smufl';
import { isMusicFontReady } from '../../rendering/musicFont';

/**
 * Which engraved notehead each shape and duration asks for.
 *
 * The mapping is the part that can be wrong without anyone noticing: a codepoint one slot off
 * is still a real glyph, so it draws something plausible rather than failing. The shapes
 * themselves are a visual question and belong to the harness snapshot (`NHD-1`); what is
 * checkable here is that each duration selects the head it should.
 */
describe('SMuFL noteheads', () => {
  const shorter = [Duration.Quarter, Duration.Eighth, Duration.Sixteenth, Duration.ThirtySecond];

  it('gives the plain head its three genuinely different glyphs', () => {
    expect(noteheadGlyph(Duration.Whole, NoteheadShape.Normal)).toBe(SMUFL.noteheadWhole);
    expect(noteheadGlyph(Duration.Half, NoteheadShape.Normal)).toBe(SMUFL.noteheadHalf);
    expect(noteheadGlyph(Duration.Quarter, NoteheadShape.Normal)).toBe(SMUFL.noteheadBlack);
  });

  it('draws every duration shorter than a minim with the black head', () => {
    for (const duration of shorter) {
      expect(noteheadGlyph(duration, NoteheadShape.Normal), duration).toBe(SMUFL.noteheadBlack);
    }
  });

  it('keeps the cross duration-independent', () => {
    // SMuFL's whole and half X heads are an X inside an oval, not a hollow version of this
    // one, and percussion writing uses the plain X at every duration. Changing that would
    // silently alter every drum part the moment the font loaded.
    for (const duration of [Duration.Whole, Duration.Half, ...shorter]) {
      expect(noteheadGlyph(duration, NoteheadShape.Cross), duration).toBe(SMUFL.noteheadXBlack);
    }
  });

  it('has one circled cross, whatever the duration', () => {
    expect(noteheadGlyph(Duration.Whole, NoteheadShape.CircleX)).toBe(SMUFL.noteheadCircleX);
    expect(noteheadGlyph(Duration.Eighth, NoteheadShape.CircleX)).toBe(SMUFL.noteheadCircleX);
  });

  it.each([
    [
      NoteheadShape.Diamond,
      SMUFL.noteheadDiamondWhole,
      SMUFL.noteheadDiamondHalf,
      SMUFL.noteheadDiamondBlack,
    ],
    [
      NoteheadShape.Triangle,
      SMUFL.noteheadTriangleUpWhole,
      SMUFL.noteheadTriangleUpHalf,
      SMUFL.noteheadTriangleUpBlack,
    ],
    [
      NoteheadShape.Slash,
      SMUFL.noteheadSlashWhiteWhole,
      SMUFL.noteheadSlashWhiteHalf,
      SMUFL.noteheadSlashVerticalEnds,
    ],
  ])('follows the duration for %s', (shape, whole, half, black) => {
    expect(noteheadGlyph(Duration.Whole, shape)).toBe(whole);
    expect(noteheadGlyph(Duration.Half, shape)).toBe(half);
    expect(noteheadGlyph(Duration.Quarter, shape)).toBe(black);
  });

  it('opens the square for a minim and fills it for a crotchet', () => {
    // The one shape whose hollow and filled forms are a pair rather than a trio.
    expect(noteheadGlyph(Duration.Whole, NoteheadShape.Square)).toBe(SMUFL.noteheadSquareWhite);
    expect(noteheadGlyph(Duration.Half, NoteheadShape.Square)).toBe(SMUFL.noteheadSquareWhite);
    expect(noteheadGlyph(Duration.Quarter, NoteheadShape.Square)).toBe(SMUFL.noteheadSquareBlack);
  });

  it('opens the cluster block for a minim and fills it for a crotchet', () => {
    expect(noteheadGlyph(Duration.Whole, NoteheadShape.Cluster)).toBe(
      SMUFL.noteheadClusterSquareWhite,
    );
    expect(noteheadGlyph(Duration.Half, NoteheadShape.Cluster)).toBe(
      SMUFL.noteheadClusterSquareWhite,
    );
    expect(noteheadGlyph(Duration.Quarter, NoteheadShape.Cluster)).toBe(
      SMUFL.noteheadClusterSquareBlack,
    );
  });

  it('gives every shape a glyph from the music font’s own range', () => {
    // A missing codepoint draws *nothing* — it still advances, so a wrong one is invisible
    // rather than a tofu box. Every value here at least has to be in the range SMuFL reserves.
    for (const shape of Object.values(NoteheadShape)) {
      for (const duration of [Duration.Whole, Duration.Half, Duration.Quarter]) {
        const code = noteheadGlyph(duration, shape).codePointAt(0)!;
        expect(code, `${shape} ${duration}`).toBeGreaterThanOrEqual(0xe000);
        expect(code, `${shape} ${duration}`).toBeLessThanOrEqual(0xf8ff);
      }
    }
  });

  describe('extents without the font', () => {
    it('reports the hand-drawn box, since that is what gets drawn', () => {
      // jsdom loads no fonts, so the fallback path is the live one here — and the extents have
      // to describe whatever `drawNotehead` actually puts on the page, not the other branch.
      expect(isMusicFontReady()).toBe(false);

      const ls = 10;
      const black = noteheadExtents(Duration.Quarter, NoteheadShape.Normal, ls);
      const whole = noteheadExtents(Duration.Whole, NoteheadShape.Normal, ls);

      expect(black.right - black.left).toBeCloseTo((13 / 10.4) * ls, 6);
      expect(whole.right - whole.left).toBeGreaterThan(black.right - black.left);
      expect(black.top).toBeCloseTo(-black.bottom, 6);
    });
  });
});

/**
 * Which engraved sign each accidental asks for.
 *
 * Same hazard as the noteheads: a codepoint one slot off is still a real glyph. The quarter-tone
 * signs matter most here, because they are the ones nobody would recognise as wrong at a glance.
 */
describe('SMuFL accidentals', () => {
  it('maps every accidental the model has to a sign', () => {
    for (const accidental of Object.values(Accidental)) {
      expect(accidentalGlyph(accidental), accidental).toBeDefined();
    }
  });

  it('gives each one a distinct sign', () => {
    const glyphs = Object.values(Accidental).map((a) => accidentalGlyph(a));
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });

  it('spells the quarter-tone signs as Stein and Zimmermann, not as the whole-tone ones', () => {
    // The half sharp is a sharp with one upright and the half flat a reversed flat — related
    // to the whole-tone signs but not the same codepoint, which is the easy mistake.
    expect(accidentalGlyph(Accidental.QuarterSharp)).not.toBe(accidentalGlyph(Accidental.Sharp));
    expect(accidentalGlyph(Accidental.QuarterFlat)).not.toBe(accidentalGlyph(Accidental.Flat));
    expect(accidentalGlyph(Accidental.ThreeQuartersSharp)).not.toBe(
      accidentalGlyph(Accidental.DoubleSharp),
    );
    expect(accidentalGlyph(Accidental.ThreeQuartersFlat)).not.toBe(
      accidentalGlyph(Accidental.DoubleFlat),
    );
  });

  it('keeps every sign inside the range SMuFL reserves', () => {
    for (const accidental of Object.values(Accidental)) {
      const code = accidentalGlyph(accidental)!.codePointAt(0)!;
      expect(code, accidental).toBeGreaterThanOrEqual(0xe000);
      expect(code, accidental).toBeLessThanOrEqual(0xf8ff);
    }
  });
});

/**
 * Ornaments and articulations.
 *
 * The mordent pair is the one with history: the stroke belongs to the *mordent*, which drops to
 * the note below, and the plain zigzag is the inverted one. They were drawn the wrong way round
 * once (`NOT-O1` in NOTATION.md), and playback was right throughout — so every mordent sounded
 * the lower note while reading as an upper mordent. SMuFL's names invite the same mistake,
 * because the plain zigzag is called `ornamentShortTrill`.
 */
describe('SMuFL ornaments and articulations', () => {
  it('gives the mordent the stroked sign and the inverted mordent the plain one', () => {
    expect(ornamentGlyph(Ornament.Mordent)).toBe(SMUFL.ornamentMordent);
    expect(ornamentGlyph(Ornament.InvertedMordent)).toBe(SMUFL.ornamentShortTrill);
  });

  it('never gives the two mordents the same sign', () => {
    expect(ornamentGlyph(Ornament.Mordent)).not.toBe(ornamentGlyph(Ornament.InvertedMordent));
  });

  it('turns the inverted turn the other way', () => {
    expect(ornamentGlyph(Ornament.Turn)).toBe(SMUFL.ornamentTurn);
    expect(ornamentGlyph(Ornament.InvertedTurn)).toBe(SMUFL.ornamentTurnInverted);
    expect(ornamentGlyph(Ornament.Turn)).not.toBe(ornamentGlyph(Ornament.InvertedTurn));
  });

  it('leaves the tremolos hand-drawn, since they are strokes across a stem', () => {
    for (const ornament of [
      Ornament.Tremolo,
      Ornament.Tremolo1,
      Ornament.Tremolo3,
      Ornament.TremoloMeasured2,
    ]) {
      expect(ornamentGlyph(ornament), ornament).toBeUndefined();
    }
  });

  it('takes a different sign above the note than below it', () => {
    // SMuFL cuts each pair separately — an accent below is redrawn, not flipped — so asking
    // for the wrong side is a visible error rather than a mirrored one.
    for (const articulation of [
      Articulation.Staccato,
      Articulation.Accent,
      Articulation.Tenuto,
      Articulation.Marcato,
      Articulation.Staccatissimo,
      Articulation.Portato,
      Articulation.Fermata,
    ]) {
      const above = articulationGlyph(articulation, true);
      const below = articulationGlyph(articulation, false);

      expect(above, articulation).toBeDefined();
      expect(below, articulation).toBeDefined();
      expect(above, articulation).not.toBe(below);
    }
  });

  it('uses one sign for the marks that have no side', () => {
    for (const articulation of [
      Articulation.BreathMark,
      Articulation.Caesura,
      Articulation.Stopped,
      Articulation.Open,
    ]) {
      expect(articulationGlyph(articulation, true), articulation).toBe(
        articulationGlyph(articulation, false),
      );
    }
  });

  it('leaves the jazz inflections and legato hand-drawn', () => {
    // Curves whose length and angle the caller decides, not stamps of a fixed size.
    for (const articulation of [
      Articulation.Doit,
      Articulation.Fall,
      Articulation.Scoop,
      Articulation.Plop,
      Articulation.Legato,
    ]) {
      expect(articulationGlyph(articulation, true), articulation).toBeUndefined();
    }
  });
});

/** Flags, which hang from the stem tip and come in separately cut up and down forms. */
describe('SMuFL flags', () => {
  it('has no flag for the values that do not take one', () => {
    for (const duration of [Duration.Whole, Duration.Half, Duration.Quarter]) {
      expect(flagGlyph(duration, 'up'), duration).toBeUndefined();
      expect(flagGlyph(duration, 'down'), duration).toBeUndefined();
    }
  });

  it('gives every flagged value its own pair', () => {
    const flagged = [
      Duration.Eighth,
      Duration.Sixteenth,
      Duration.ThirtySecond,
      Duration.SixtyFourth,
      Duration.OneHundredTwentyEighth,
      Duration.TwoHundredFiftySixth,
    ];
    const seen = new Set<string>();

    for (const duration of flagged) {
      const up = flagGlyph(duration, 'up');
      const down = flagGlyph(duration, 'down');

      expect(up, duration).toBeDefined();
      expect(down, duration).toBeDefined();
      // Up is not down reflected — they are separate cuts, and swapping them is invisible
      // until someone looks at a page.
      expect(up, duration).not.toBe(down);
      seen.add(up!);
      seen.add(down!);
    }

    expect(seen.size).toBe(flagged.length * 2);
  });

  it('asks for no extra stem without the font', () => {
    // jsdom loads none, so the hand-drawn flag is what gets drawn and it stacks inside the
    // stem's own length. Lengthening the stem there would leave it poking out of its flag.
    for (const duration of [Duration.Eighth, Duration.ThirtySecond]) {
      expect(flagStemReach(duration, 'up', 10), duration).toBe(0);
      expect(flagStemReach(duration, 'down', 10), duration).toBe(0);
    }
  });
});
