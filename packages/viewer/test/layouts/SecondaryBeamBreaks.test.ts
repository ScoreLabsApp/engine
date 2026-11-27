import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

/**
 * `RUL-B1`: where a beam is carried across a beat, only the first beam goes over it; the
 * secondary beams break to show where the beat falls. The writer can ask for a break the
 * meter cannot predict with `Note.secondaryBeamBreak`.
 */
const sixteenth = (midi: number, group?: number) =>
  new NoteSet([new Note(Duration.Sixteenth, new Pitch(midi))]).withBeamGroup(group);

function scoreOf(measures: Measure[], beats = 2) {
  return new Score('Beams', '', { fifths: 0 }, [
    new Part('Flute', [new Staff(Clef.Treble, measures)]),
  ]).withMeasureMetadata(0, { timeSignature: { beats, beatType: 4 } });
}

function flagsOf(score: Score) {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const bar = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[0];
  return bar.voiceLayouts[0].map((nl) => !!nl.breaksSecondaryBeams);
}

function fillsOf(score: Score) {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const fill = vi.spyOn(ctx, 'fill');
  new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);
  return fill.mock.calls.length;
}

const EIGHT_MIDIS = [67, 69, 71, 72, 74, 72, 71, 69];

describe('secondary beams break at the beat', () => {
  it('breaks where a group beamed across two beats reaches the second', () => {
    // Eight semiquavers of 2/4 joined under one beam by hand.
    const bar = new Measure([EIGHT_MIDIS.map((m) => sixteenth(m, 7))]);
    expect(flagsOf(scoreOf([bar]))).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
    ]);
  });

  it('breaks nothing inside a single beat', () => {
    const bar = new Measure([[67, 69, 71, 72].map((m) => sixteenth(m, 7))]);
    expect(flagsOf(scoreOf([bar], 1))).toEqual([false, false, false, false]);
  });

  it('breaks where the writer asks, even inside a beat', () => {
    const notes = [67, 69, 71, 72].map((m) => sixteenth(m, 7));
    notes[2] = notes[2].withSecondaryBeamBreak(true);
    expect(flagsOf(scoreOf([new Measure([notes])], 1))).toEqual([false, false, true, false]);
  });

  it('draws the second beam as two pieces once it is broken', () => {
    const plain = [67, 69, 71, 72].map((m) => sixteenth(m, 7));
    const broken = plain.map((ns, i) => (i === 2 ? ns.withSecondaryBeamBreak(true) : ns));

    const before = fillsOf(scoreOf([new Measure([plain])], 1));
    const after = fillsOf(scoreOf([new Measure([broken])], 1));
    expect(after).toBe(before + 1);
  });

  it('never breaks at a note outside the group', () => {
    // Two groups of four, auto-beamed by beat: the fifth note opens a new group, so there is
    // nothing to break.
    const bar = new Measure([EIGHT_MIDIS.map((m) => sixteenth(m))]);
    expect(flagsOf(scoreOf([bar])).every((f) => !f)).toBe(true);
  });
});
