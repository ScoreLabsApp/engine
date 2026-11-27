import {
  Accidental,
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, calculateScoreLayout } from '../../layouts';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering';
import { drawAccidental } from '../../rendering/glyphs/AccidentalGlyphs';

// Hoisted above the imports by Vitest, so the binding above is the mock. The rest of the
// module is kept, because the renderer draws other glyphs from it.
vi.mock('../../rendering/glyphs/AccidentalGlyphs', async (importOriginal) => {
  const actual = await importOriginal<object>();
  return { ...actual, drawAccidental: vi.fn() };
});

/**
 * End-to-end cover for the accidental resolution pass: the decisions have to survive the trip
 * through the layout into the renderer, not just be correct in isolation.
 */
describe('accidentals through the full render', () => {
  const cSharp = () =>
    new Note(Duration.Quarter, new Pitch(61, 0, 1, 4), false, 0, Accidental.Sharp);
  const cNatural = () => new Note(Duration.Quarter, new Pitch(60, 0, 0, 4));

  /** Every accidental actually drawn, in order. */
  function drawnFor(bars: Note[][]) {
    vi.mocked(drawAccidental).mockClear();

    const score = new Score('Accidentals', '', { fifths: 0 }, [
      new Part('Flute', [
        new Staff(
          Clef.Treble,
          bars.map((notes) => new Measure([notes.map((n) => new NoteSet([n]))])),
        ),
      ]),
    ]);

    const ctx = document.createElement('canvas').getContext('2d')!;
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

    return vi.mocked(drawAccidental).mock.calls.map((c) => c[3] as Accidental);
  }

  it('prints one sharp for a bar of three C sharps', () => {
    expect(drawnFor([[cSharp(), cSharp(), cSharp()]])).toEqual([Accidental.Sharp]);
  });

  it('restates it in the next bar', () => {
    expect(drawnFor([[cSharp()], [cSharp()]])).toEqual([Accidental.Sharp, Accidental.Sharp]);
  });

  it('cancels within a bar with a natural', () => {
    expect(drawnFor([[cSharp(), cNatural()]])).toEqual([Accidental.Sharp, Accidental.Natural]);
  });

  it('prints nothing for an unaltered bar', () => {
    expect(drawnFor([[cNatural(), cNatural()]])).toEqual([]);
  });

  it('honours an accidental the source explicitly asked for', () => {
    // A cautionary the user added by hand is not the resolver's to remove.
    const marked = cSharp().withAccidentalDisplay({ cautionary: true });
    expect(drawnFor([[cSharp(), marked]])).toEqual([Accidental.Sharp, Accidental.Sharp]);
  });
});
