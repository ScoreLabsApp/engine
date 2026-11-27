import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, calculateScoreLayout } from '../../layouts';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering';

/**
 * A beam group split between the two staves of a piano part is drawn once, whole. It used to
 * be abandoned entirely whenever either staff held more than one of its notes — which is the
 * commonest shape of all: three notes in the right hand and one dipping to the left.
 */
describe('cross-staff beams', () => {
  const LS = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;

  /**
   * A piano part whose beam group `1` is split between the hands: `upper` notes on the treble
   * staff and `lower` on the bass, all sharing the group.
   */
  function pianoScore(upper: number[], lower: number[]) {
    const beamed = (midi: number) =>
      new NoteSet([new Note(Duration.Eighth, new Pitch(midi), false, 0, undefined, 1)]);

    return new Score('Cross staff', '', { fifths: 0 }, [
      new Part('Piano', [
        new Staff(Clef.Treble, [new Measure([upper.map(beamed)])]),
        new Staff(Clef.Bass, [new Measure([lower.map(beamed)])]),
      ]),
    ]);
  }

  /** Every filled quad wide enough to be a beam, as {x1, x2}. */
  function beamsOf(score: Score) {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const path: { x: number; y: number }[] = [];
    const beams: { x1: number; x2: number }[] = [];

    vi.spyOn(ctx, 'beginPath').mockImplementation(() => {
      path.length = 0;
    });
    vi.spyOn(ctx, 'moveTo').mockImplementation((x: number, y: number) => {
      path.push({ x, y });
    });
    vi.spyOn(ctx, 'lineTo').mockImplementation((x: number, y: number) => {
      path.push({ x, y });
    });
    vi.spyOn(ctx, 'fill').mockImplementation((arg?: unknown) => {
      if (arg !== undefined) return;
      if (path.length === 4 && Math.abs(path[1].x - path[0].x) > LS) {
        beams.push({ x1: path[0].x, x2: path[1].x });
      }
    });

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

    return beams;
  }

  it('draws a beam when three notes are in one hand and one in the other', () => {
    // The shape the old guard rejected outright.
    expect(beamsOf(pianoScore([72, 74, 76], [48]))).toHaveLength(1);
  });

  it('still draws the evenly split case', () => {
    expect(beamsOf(pianoScore([72, 74], [48, 50]))).toHaveLength(1);
  });

  it('draws exactly one beam, not one per staff', () => {
    // The per-staff pass must leave the group alone, or its share is drawn as a partial beam
    // on top of the whole one.
    expect(beamsOf(pianoScore([72, 74, 76], [48, 50]))).toHaveLength(1);
  });

  it('spans the whole group horizontally', () => {
    const score = pianoScore([72, 74, 76], [48]);
    const [beam] = beamsOf(score);
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

    const allX = layout.pages[0].systemLayouts[0].staffLayouts.flatMap((sl) =>
      sl.measureLayouts.flatMap((ml) => ml.noteLayouts.map((nl) => nl.stemX)),
    );

    expect(Math.min(beam.x1, beam.x2)).toBeCloseTo(Math.min(...allX), 0);
    expect(Math.max(beam.x1, beam.x2)).toBeCloseTo(Math.max(...allX), 0);
  });

  it('leaves an ordinary single-staff beam to the per-staff pass', () => {
    const score = new Score('One staff', '', { fifths: 0 }, [
      new Part('Flute', [
        new Staff(Clef.Treble, [
          new Measure([
            [72, 74, 76, 77].map(
              (m) => new NoteSet([new Note(Duration.Eighth, new Pitch(m), false, 0, undefined, 1)]),
            ),
          ]),
        ]),
      ]),
    ]);

    expect(beamsOf(score)).toHaveLength(1);
  });
});
