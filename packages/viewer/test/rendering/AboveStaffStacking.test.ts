import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

/**
 * Labels above the staff are the outermost layer: a rehearsal mark is a
 * navigation landmark and system text applies to the whole system, so nothing
 * should sit over either of them, and they should not sit over each other.
 *
 * Both used to draw at a fixed offset from the staff line, which meant a high
 * note simply appeared through them.
 */
function render(score: Score) {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 800;
  const ctx = canvas.getContext('2d')!;

  const texts: { text: string; y: number }[] = [];
  const boxes: { y: number; h: number }[] = [];

  vi.spyOn(ctx, 'fillText').mockImplementation((text: string, _x: number, y: number) => {
    texts.push({ text, y });
  });
  vi.spyOn(ctx, 'strokeRect').mockImplementation((_x: number, y: number, _w: number, h: number) => {
    boxes.push({ y, h });
  });

  new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);
  // Where the staff is: the system makes room over a high note, so the staff itself moves and
  // a mark is only lifted relative to it.
  const staffY = layout.pages[0].systemLayouts[0].staffLayouts[0].y;
  return { texts, boxes, staffY };
}

/** One measure whose first note sits at `midi`, with the given metadata. */
function scoreWith(midi: number, metadata: Record<string, unknown>): Score {
  const note = new Note(Duration.Whole, new Pitch(midi, 0, 0, Math.floor(midi / 12) - 1));
  const measure = new Measure([[new NoteSet([note])]], { fifths: 0 }, Clef.Treble);
  const part = new Part('Violin', [new Staff(Clef.Treble, [measure])]);
  const score = new Score('Stacking', '', { fifths: 0 }, [part], 120, Duration.Quarter);
  return score.withMeasureMetadata(0, metadata as never);
}

const findY = (texts: { text: string; y: number }[], needle: string) =>
  texts.find((t) => t.text.includes(needle))?.y;

describe('above-staff stacking', () => {
  /**
   * The two were placed the other way round until the vertical-stacking pass
   * (`STK-Y1`): system text sat above the rehearsal mark. Behind Bars puts the
   * rehearsal mark outermost of everything except the volta bracket — it is the
   * sign a conductor has to find at a glance — and a system instruction reads
   * with the tempo, below it. What both orderings share, and what this file was
   * written to protect, is that the two never print into each other.
   */
  it('puts the rehearsal mark above system text, clear of it', () => {
    const { texts, boxes } = render(scoreWith(60, { rehearsalMark: 'A', systemText: 'Slowly' }));

    const systemY = findY(texts, 'Slowly');
    const markBox = boxes[0];

    expect(systemY).toBeDefined();
    expect(markBox).toBeDefined();
    // Smaller Y is higher on the page: the box sits above the text's baseline...
    expect(markBox.y).toBeLessThan(systemY!);
    // ...and clear of it, rather than merely ordered.
    expect(markBox.y + markBox.h).toBeLessThanOrEqual(systemY!);
  });

  it('lifts the rehearsal mark clear of a high note', () => {
    const lowRender = render(scoreWith(60, { rehearsalMark: 'A' }));
    // Three octaves up — well above the staff, with ledger lines.
    const highRender = render(scoreWith(96, { rehearsalMark: 'A' }));
    const low = lowRender.boxes[0];
    const high = highRender.boxes[0];

    expect(low).toBeDefined();
    expect(high).toBeDefined();
    expect(high.y - highRender.staffY).toBeLessThan(low.y - lowRender.staffY);
  });

  it('lifts system text clear of a high note', () => {
    const lowRender = render(scoreWith(60, { systemText: 'Slowly' }));
    const highRender = render(scoreWith(96, { systemText: 'Slowly' }));
    const low = findY(lowRender.texts, 'Slowly');
    const high = findY(highRender.texts, 'Slowly');

    expect(low).toBeDefined();
    expect(high).toBeDefined();
    expect(high! - highRender.staffY).toBeLessThan(low! - lowRender.staffY);
  });
});
