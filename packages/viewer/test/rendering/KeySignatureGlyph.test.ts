import { DEFAULT_LAYOUT_CONFIG } from '@scorelabs/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Accidental, Clef, KeySignature } from '../../models/types';
import { drawAccidental } from '../../rendering/glyphs/AccidentalGlyphs';
import { drawKeySignature } from '../../rendering/glyphs/SignatureGlyphs';

// Hoisted above the imports by Vitest, so the binding above is the mock. Only the drawing is
// replaced: the signature also asks this module how wide each sign is, to step from one to the
// next, and that has to be the real answer.
vi.mock('../../rendering/glyphs/AccidentalGlyphs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../rendering/glyphs/AccidentalGlyphs')>()),
  drawAccidental: vi.fn(),
}));

const LS = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
const MIDDLE_Y = 100;

/**
 * The staff position of each accidental a signature draws, in half staff spaces from the
 * middle line — the same unit `Pitch.getStaffPosition` returns, so these can be read against
 * the pitches the signature is meant to name.
 */
function positionsFor(clef: Clef, fifths: number): number[] {
  vi.mocked(drawAccidental).mockClear();

  const ctx = document.createElement('canvas').getContext('2d')!;
  drawKeySignature(ctx, 50, MIDDLE_Y, fifths, clef, LS);

  return vi
    .mocked(drawAccidental)
    .mock.calls.map(([, , accY]) => Math.round(((MIDDLE_Y - Number(accY)) / LS) * 2));
}

describe('key signature placement by clef', () => {
  beforeEach(() => vi.mocked(drawAccidental).mockClear());

  // Every clef anchors the same up-a-5th / down-a-4th chain to a different pitch, shifted by
  // an octave wherever that is what keeps the signature inside the staff.
  const sharps: [string, Clef, number[]][] = [
    ['treble', Clef.Treble, [4, 1, 5, 2, -1, 3, 0]],
    ['bass', Clef.Bass, [2, -1, 3, 0, -3, 1, -2]],
    ['alto', Clef.Alto, [3, 0, 4, 1, -2, 2, -1]],
    ['tenor', Clef.Tenor, [-2, 2, -1, 3, 0, 4, 1]],
  ];

  const flats: [string, Clef, number[]][] = [
    ['treble', Clef.Treble, [0, 3, -1, 2, -2, 1, -3]],
    ['bass', Clef.Bass, [-2, 1, -3, 0, -4, -1, -5]],
    ['alto', Clef.Alto, [-1, 2, -2, 1, -3, 0, -4]],
    ['tenor', Clef.Tenor, [1, 4, 0, 3, -1, 2, -2]],
  ];

  it.each(sharps)('%s clef places all seven sharps', (_name, clef, expected) => {
    expect(positionsFor(clef, 7)).toEqual(expected);
  });

  it.each(flats)('%s clef places all seven flats', (_name, clef, expected) => {
    expect(positionsFor(clef, -7)).toEqual(expected);
  });

  // The regression this file exists for: alto and tenor used to fall through to the
  // bass-clef table, so a viola part's signature contradicted its own notes.
  it('does not reuse the bass-clef table for C clefs', () => {
    const bass = positionsFor(Clef.Bass, 4);
    expect(positionsFor(Clef.Alto, 4)).not.toEqual(bass);
    expect(positionsFor(Clef.Tenor, 4)).not.toEqual(bass);
  });

  it('keeps every accidental within a step of the staff', () => {
    for (const clef of [Clef.Treble, Clef.Bass, Clef.Alto, Clef.Tenor]) {
      for (const fifths of [7, -7]) {
        for (const pos of positionsFor(clef, fifths)) {
          // -4..4 is the staff itself; one step beyond is the conventional overshoot that
          // treble's G♯ and bass's F♭ take.
          expect(Math.abs(pos)).toBeLessThanOrEqual(5);
        }
      }
    }
  });

  it('draws only as many accidentals as the key has', () => {
    expect(positionsFor(Clef.Treble, 3)).toHaveLength(3);
    expect(positionsFor(Clef.Tenor, -2)).toHaveLength(2);
    expect(positionsFor(Clef.Alto, 0)).toHaveLength(0);
  });

  it('draws sharps for a sharp key and flats for a flat key', () => {
    positionsFor(Clef.Tenor, 2);
    expect(vi.mocked(drawAccidental).mock.calls[0][3]).toBe(Accidental.Sharp);

    positionsFor(Clef.Tenor, -2);
    expect(vi.mocked(drawAccidental).mock.calls[0][3]).toBe(Accidental.Flat);
  });

  it('draws nothing on percussion or tablature staves', () => {
    expect(positionsFor(Clef.Percussion, 4)).toHaveLength(0);
    expect(positionsFor(Clef.Tab, 4)).toHaveLength(0);
  });
});
/**
 * A key change has to cancel whatever the outgoing key carried that the new one drops.
 * Without it, a change to C major printed nothing at all and the old accidentals silently
 * stayed in force.
 */
describe('key change cancellation', () => {
  beforeEach(() => vi.mocked(drawAccidental).mockClear());

  /** The accidental kinds drawn, in order, for a change from one key to another. */
  function accidentalsFor(from: number, to: number, clef: Clef = Clef.Treble): Accidental[] {
    vi.mocked(drawAccidental).mockClear();
    const ctx = document.createElement('canvas').getContext('2d')!;
    drawKeySignature(ctx, 50, MIDDLE_Y, to, clef, LS, 1, from);
    return vi.mocked(drawAccidental).mock.calls.map(([, , , acc]) => acc as Accidental);
  }

  it('cancels the whole signature when changing to the open key', () => {
    expect(accidentalsFor(3, 0)).toEqual([
      Accidental.Natural,
      Accidental.Natural,
      Accidental.Natural,
    ]);
  });

  it('cancels only the accidentals the new key drops', () => {
    // Four sharps down to two: the last two sharps are cancelled, two remain.
    expect(accidentalsFor(4, 2)).toEqual([
      Accidental.Natural,
      Accidental.Natural,
      Accidental.Sharp,
      Accidental.Sharp,
    ]);
  });

  it('cancels the whole signature when crossing from sharps to flats', () => {
    expect(accidentalsFor(2, -1)).toEqual([
      Accidental.Natural,
      Accidental.Natural,
      Accidental.Flat,
    ]);
  });

  it('cancels nothing when the new key only adds accidentals', () => {
    expect(accidentalsFor(2, 4)).toEqual([
      Accidental.Sharp,
      Accidental.Sharp,
      Accidental.Sharp,
      Accidental.Sharp,
    ]);
  });

  it('cancels nothing when coming from the open key', () => {
    expect(accidentalsFor(0, 3)).toEqual([Accidental.Sharp, Accidental.Sharp, Accidental.Sharp]);
  });

  it('places the naturals at the outgoing key positions', () => {
    // Cancelling three sharps in treble puts naturals on F, C and G — the same positions
    // the sharps occupied.
    vi.mocked(drawAccidental).mockClear();
    const ctx = document.createElement('canvas').getContext('2d')!;
    drawKeySignature(ctx, 50, MIDDLE_Y, 0, Clef.Treble, LS, 1, 3);

    const positions = vi
      .mocked(drawAccidental)
      .mock.calls.map(([, , accY]) => Math.round(((MIDDLE_Y - Number(accY)) / LS) * 2));

    expect(positions).toEqual([4, 1, 5]);
  });

  it('uses the outgoing clef table for the naturals in a C clef', () => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    vi.mocked(drawAccidental).mockClear();
    drawKeySignature(ctx, 50, MIDDLE_Y, 0, Clef.Alto, LS, 1, 2);

    const positions = vi
      .mocked(drawAccidental)
      .mock.calls.map(([, , accY]) => Math.round(((MIDDLE_Y - Number(accY)) / LS) * 2));

    expect(positions).toEqual([3, 0]);
  });

  it('draws nothing when the key does not change', () => {
    expect(accidentalsFor(3, 3)).toEqual([Accidental.Sharp, Accidental.Sharp, Accidental.Sharp]);
  });
});

/**
 * A signature that states its own accidentals.
 *
 * The traditional chain decides the letters, their order and their octaves; a non-traditional
 * signature decides the first two for itself and still has to be *placed*, which is the whole
 * of what this layer does for it (Gould p. 91).
 */
describe('non-traditional key signatures', () => {
  beforeEach(() => vi.mocked(drawAccidental).mockClear());

  /** F♯ C♯ against B♭ E♭ — Bartók's kind, and impossible on the circle of fifths. */
  const MIXED: KeySignature = {
    fifths: 2,
    accidentals: [
      { step: 3, alter: 1 },
      { step: 0, alter: 1 },
      { step: 6, alter: -1 },
      { step: 2, alter: -1 },
    ],
  };

  function drawnFor(
    key: number | KeySignature,
    clef: Clef = Clef.Treble,
    cancel: number | KeySignature = 0,
  ) {
    vi.mocked(drawAccidental).mockClear();
    const ctx = document.createElement('canvas').getContext('2d')!;
    drawKeySignature(ctx, 50, MIDDLE_Y, key, clef, LS, 1, cancel);

    return vi.mocked(drawAccidental).mock.calls.map(([, x, accY, acc]) => ({
      x: Number(x),
      position: Math.round(((MIDDLE_Y - Number(accY)) / LS) * 2),
      accidental: acc as Accidental,
    }));
  }

  it('draws each accidental it was given, in the order it was given', () => {
    expect(drawnFor(MIXED).map((d) => d.accidental)).toEqual([
      Accidental.Sharp,
      Accidental.Sharp,
      Accidental.Flat,
      Accidental.Flat,
    ]);
  });

  it('writes each letter where the traditional signature writes it', () => {
    // F♯ and C♯ take the sharp positions, B♭ and E♭ the flat ones — which is what keeps a
    // stated signature inside the staff without anyone choosing octaves by hand.
    expect(drawnFor(MIXED).map((d) => d.position)).toEqual([4, 1, 0, 3]);
  });

  it('follows each clef’s own table', () => {
    expect(drawnFor(MIXED, Clef.Bass).map((d) => d.position)).toEqual([2, -1, -2, 1]);
    expect(drawnFor(MIXED, Clef.Alto).map((d) => d.position)).toEqual([3, 0, -1, 2]);
  });

  it('puts an accidental in the octave the signature pinned it to', () => {
    // <key-octave> is the one way a source can insist, and it has to win over the table.
    const pinned: KeySignature = { fifths: 0, accidentals: [{ step: 3, alter: 1, octave: 4 }] };

    // F4 is the bottom space in treble, three steps below the middle line — not the F5 on
    // the top line that the traditional chain would have reached for.
    expect(drawnFor(pinned).map((d) => d.position)).toEqual([-3]);
  });

  it('draws the quarter-tone sign a microtonal signature asks for', () => {
    const rast: KeySignature = {
      fifths: 0,
      accidentals: [
        { step: 2, alter: -0.5 },
        { step: 6, alter: -0.5 },
      ],
    };

    expect(drawnFor(rast).map((d) => d.accidental)).toEqual([
      Accidental.QuarterFlat,
      Accidental.QuarterFlat,
    ]);
  });

  it('cancels only what the stated signature does not restate', () => {
    // A major is F♯ C♯ G♯; the mixed signature keeps the first two, so one natural goes
    // ahead of it — on G, where the sharp it cancels stood.
    const drawn = drawnFor(MIXED, Clef.Treble, 3);

    expect(drawn.map((d) => d.accidental)).toEqual([
      Accidental.Natural,
      Accidental.Sharp,
      Accidental.Sharp,
      Accidental.Flat,
      Accidental.Flat,
    ]);
    expect(drawn[0].position).toBe(5);
  });

  it('leaves a gap between the cancellation and the signature it precedes', () => {
    const drawn = drawnFor(MIXED, Clef.Treble, 3);
    const step = drawn[2].x - drawn[1].x;

    expect(drawn[1].x - drawn[0].x).toBeGreaterThan(step);
  });

  it('cancels a key that is itself stated outright', () => {
    // Leaving the mixed signature for the open key: four naturals, at the four positions
    // its own accidentals stood on.
    const drawn = drawnFor(0, Clef.Treble, MIXED);

    expect(drawn.map((d) => d.accidental)).toEqual(Array(4).fill(Accidental.Natural));
    expect(drawn.map((d) => d.position)).toEqual([4, 1, 0, 3]);
  });

  it('prints nothing for a signature stated as empty', () => {
    expect(drawnFor({ fifths: 0, accidentals: [] })).toEqual([]);
  });

  it('reads a bare number of fifths exactly as it always did', () => {
    // The union is the compatibility that keeps every existing call site honest.
    expect(drawnFor({ fifths: 3 })).toEqual(drawnFor(3));
  });
});
