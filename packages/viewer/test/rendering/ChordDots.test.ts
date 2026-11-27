import { Clef, Duration, Note, NoteSet, Pitch, StemDirection } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig } from '../../layouts/LayoutConfig';
import { calculateNoteLayout } from '../../layouts/NoteLayout';
import { NoteRenderer } from '../../rendering';

/**
 * Augmentation dots in a chord line up in one column clear of the whole chord, each in its
 * own space. Placing each dot from its own notehead made them zig-zag whenever a head was
 * displaced across the stem, and two notes a second apart both claimed the same space.
 */
describe('chord augmentation dots', () => {
  const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);
  const LS = config.staffLineSpacing;

  /** Every dot drawn for a chord, as {x, y}. */
  function dotsFor(midis: number[], stem: StemDirection) {
    const noteSet = new NoteSet(
      midis.map((m) => new Note(Duration.Quarter, new Pitch(m), false, 1)),
    );
    const layout = calculateNoteLayout({
      noteSet,
      x: 200,
      staffY: 100,
      staffLineSpacing: LS,
      clef: Clef.Treble,
      forcedStemDirection: stem,
    });

    const ctx = document.createElement('canvas').getContext('2d')!;
    const dots: { x: number; y: number }[] = [];

    vi.spyOn(ctx, 'arc').mockImplementation((x: number, y: number) => {
      dots.push({ x, y });
    });

    new NoteRenderer(ctx, config).drawNoteSet(layout);

    return { dots, layout };
  }

  it('puts every dot of a chord at the same x', () => {
    // A cluster, so at least one notehead is displaced across the stem.
    const { dots } = dotsFor([71, 72, 76], StemDirection.Down);
    expect(dots.length).toBeGreaterThanOrEqual(3);

    for (const d of dots) expect(d.x).toBeCloseTo(dots[0].x, 4);
  });

  it('places the column clear of the widest notehead', () => {
    const { dots, layout } = dotsFor([71, 72, 76], StemDirection.Down);
    const rightmost = Math.max(...layout.noteheadLayouts.map((nh) => nh.x));

    for (const d of dots) expect(d.x).toBeGreaterThan(rightmost);
  });

  it('gives two notes a second apart their own space', () => {
    // B4 and C5 are adjacent; both want the space above B4 under the simple rule.
    const { dots } = dotsFor([71, 72], StemDirection.Up);
    const ys = [...new Set(dots.map((d) => Math.round(d.y * 100)))];

    expect(ys).toHaveLength(2);
    expect(Math.abs(ys[0] - ys[1]) / 100).toBeCloseTo(LS, 1);
  });

  it('keeps a single dotted note in the space above its line', () => {
    // B4 is the middle line, so its dot goes into the space above it.
    const { dots, layout } = dotsFor([71], StemDirection.Down);
    expect(dots).toHaveLength(1);
    expect(dots[0].y).toBeCloseTo(layout.noteheadLayouts[0].y - LS / 2, 4);
  });

  it('leaves a note already in a space where it is', () => {
    // C5 sits in a space, so its dot stays level with the notehead.
    const { dots, layout } = dotsFor([72], StemDirection.Down);
    expect(dots[0].y).toBeCloseTo(layout.noteheadLayouts[0].y, 4);
  });
});
