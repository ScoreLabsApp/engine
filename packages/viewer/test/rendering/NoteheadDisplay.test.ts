import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  NoteheadShape,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

function scoreOf(notes: Note[]): Score {
  const part = new Part('Piano', [
    new Staff(Clef.Treble, [
      new Measure([notes.map((n) => new NoteSet([n]))], { fifths: 0 }, Clef.Treble),
    ]),
  ]);
  return new Score('Heads', '', { fifths: 0 }, [part], 120, Duration.Quarter);
}

/** Renders the score and reports what was drawn as text and how many fills ran. */
function render(score: Score) {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const fillText = vi.spyOn(ctx, 'fillText');
  const fill = vi.spyOn(ctx, 'fill');

  new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

  return {
    texts: fillText.mock.calls.map((c) => String(c[0])),
    fillCount: fill.mock.calls.length,
  };
}

const middleC = () => new Note(Duration.Quarter, new Pitch(60, 0, 0, 4));

describe('NoteheadDisplay', () => {
  it('draws parentheses around a parenthesized notehead', () => {
    const { texts } = render(scoreOf([middleC().withNoteheadDisplay({ parenthesized: true })]));
    expect(texts).toContain('(');
    expect(texts).toContain(')');
  });

  it('draws brackets around a bracketed notehead', () => {
    const { texts } = render(scoreOf([middleC().withNoteheadDisplay({ bracketed: true })]));
    expect(texts).toContain('[');
    expect(texts).toContain(']');
  });

  it('draws no enclosure on a plain notehead', () => {
    const { texts } = render(scoreOf([middleC()]));
    expect(texts).not.toContain('(');
    expect(texts).not.toContain('[');
  });

  it('skips drawing a hidden notehead', () => {
    const visible = render(scoreOf([middleC()]));
    const hidden = render(scoreOf([middleC().withNoteheadDisplay({ hidden: true })]));

    // The head is a filled path; hiding it means strictly fewer fills.
    expect(hidden.fillCount).toBeLessThan(visible.fillCount);
  });

  it('is orthogonal to shape — a diamond can be parenthesized', () => {
    const diamond = middleC()
      .withNotehead(NoteheadShape.Diamond)
      .withNoteheadDisplay({ parenthesized: true });

    expect(diamond.notehead).toBe(NoteheadShape.Diamond);
    expect(diamond.noteheadDisplay?.parenthesized).toBe(true);

    const { texts } = render(scoreOf([diamond]));
    expect(texts).toContain('(');
  });

  it('survives a round trip through JSON', () => {
    const note = middleC().withNoteheadDisplay({ parenthesized: true });
    const restored = Note.fromJSON(JSON.parse(JSON.stringify(note.toJSON())));

    expect(restored.noteheadDisplay?.parenthesized).toBe(true);
  });

  it('survives an unrelated edit', () => {
    // Guards the same trailing-field drop that `setFields` fixed: the modifier
    // is the last constructor field, so it is the first thing a positional
    // rebuild would lose.
    const note = middleC().withNoteheadDisplay({ parenthesized: true });
    expect(note.withDuration(Duration.Half).noteheadDisplay?.parenthesized).toBe(true);
  });
});
