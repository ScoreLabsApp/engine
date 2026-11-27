import {
  Clef,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Staff,
  StemDirection,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { getKeySignatureWidth } from '../../layouts/LayoutUtils';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';

/**
 * Repeat structures span bars, and the engine draws bar by bar — so every one of them needs a
 * rule about what happens at the two places a span can be interrupted: the barline between
 * its bars, and a system break through the middle of it.
 */
describe('repeat structures across bars', () => {
  const bar = (midi: number) =>
    new Measure([
      [
        new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]),
        new NoteSet([new Note(Duration.Quarter, new Pitch(midi + 2))]),
        new NoteSet([new Note(Duration.Half, new Pitch(midi + 4))]),
      ],
    ]);

  const scoreOf = (measures: Measure[]) =>
    new Score('Repeats', '', { fifths: 0 }, [
      new Part('Flute', [new Staff(Clef.Treble, measures)]),
    ]);

  /** Which system each bar index landed on. */
  const systemOfMeasure = (score: Score, config = DEFAULT_LAYOUT_CONFIG) => {
    const byMeasure = new Map<number, number>();
    let system = 0;

    for (const page of calculateScoreLayout(score, config).pages) {
      for (const sys of page.systemLayouts) {
        for (const ml of sys.staffLayouts[0].measureLayouts) byMeasure.set(ml.measureIndex, system);
        system++;
      }
    }

    return byMeasure;
  };

  it('never breaks a system inside a multi-bar measure-repeat group', () => {
    // Narrow enough that the breaker has to put a break somewhere in the middle.
    const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 3 };
    const measures = Array.from({ length: 9 }, (_, i) => bar(60 + i));
    const score = scoreOf(measures.map((m, i) => (i === 2 ? m.withMeasureRepeatCount(2) : m)));

    const systems = systemOfMeasure(score, config);

    // The sign is drawn once, centred across both bars: they have to stay together.
    expect(systems.get(2)).toBe(systems.get(3));
  });

  it('leaves an ordinary score to break wherever it likes', () => {
    const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 3 };
    const score = scoreOf(Array.from({ length: 9 }, (_, i) => bar(60 + i)));
    const systems = systemOfMeasure(score, config);

    expect(new Set(systems.values()).size).toBeGreaterThan(1);
  });

  it('resolves a repeat ending that runs past a system break into one span', () => {
    const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 2 };
    const score = scoreOf(Array.from({ length: 6 }, (_, i) => bar(60 + i)))
      .withMeasureMetadata(1, { volta: { type: 'start', numbers: [1] } })
      .withMeasureMetadata(3, { volta: { type: 'stop', numbers: [1] } });

    const systems = systemOfMeasure(score, config);

    // The point of the case: the ending's two markers are on different systems, so the
    // bracket has to be drawn from a span rather than from the bars that carry a marker.
    expect(systems.get(1)).not.toBe(systems.get(3));
  });

  it('keeps every bar of a measure-repeat group in the score, notes and all', () => {
    // The notes are suppressed at draw time, not removed: playback and export read them.
    const measures = [bar(60), bar(62).withMeasureRepeatCount(2), bar(64)];
    const score = scoreOf(measures);
    const staff = score.parts[0].staves[0];

    expect(staff.measures[2].voices[0].length).toBeGreaterThan(0);
  });

  it('gives both notes of a two-note tremolo the same stem direction', () => {
    // The beams are drawn between the two stems, so a pair straddling the middle line used to
    // end up with one stem up and one down and the beams attached to neither.
    const trem = (midi: number, placement: 'start' | 'stop') =>
      new NoteSet([
        new Note(Duration.Half, new Pitch(midi)).copyWith({ tremoloSpan: { beams: 2, placement } }),
      ]);
    const measure = new Measure([[trem(67, 'start'), trem(72, 'stop')]]);
    const score = scoreOf([measure]);
    const { noteLayouts } = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG).pages[0]
      .systemLayouts[0].staffLayouts[0].measureLayouts[0];

    expect(noteLayouts).toHaveLength(2);
    expect(noteLayouts[0].stemDirection).toBe(noteLayouts[1].stemDirection);
  });

  it('lets an explicit stem direction on either tremolo note win for both', () => {
    const trem = (midi: number, placement: 'start' | 'stop', dir?: StemDirection) =>
      new NoteSet([
        new Note(Duration.Half, new Pitch(midi)).copyWith({
          tremoloSpan: { beams: 2, placement },
          stemDirection: dir,
        }),
      ]);
    const measure = new Measure([[trem(84, 'start', StemDirection.Up), trem(86, 'stop')]]);
    const score = scoreOf([measure]);
    const { noteLayouts } = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG).pages[0]
      .systemLayouts[0].staffLayouts[0].measureLayouts[0];

    // Both notes are well above the middle line, so the rule alone would stem them down.
    expect(noteLayouts[0].stemDirection).toBe(StemDirection.Up);
    expect(noteLayouts[1].stemDirection).toBe(StemDirection.Up);
  });

  it('keeps a courtesy key signature inside the staff it is drawn on', () => {
    // Announced at the end of the system before the change. The gap after the barline is part
    // of what the signature needs; reserving only the glyphs put its last accidental a staff
    // space past the end of the staff lines.
    const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 2 };
    const measures = [bar(60), bar(62), bar(64).withKeySignature({ fifths: 3 }), bar(66)];
    const staffLayout = calculateScoreLayout(scoreOf(measures), config).pages[0].systemLayouts[0]
      .staffLayouts[0];
    const last = staffLayout.measureLayouts[staffLayout.measureLayouts.length - 1];

    expect(last.courtesyConfig?.keySigX).toBeDefined();

    // The courtesy signature is drawn at 80% size — the same scale the reservation uses.
    const glyphWidth = getKeySignatureWidth(3, config, undefined, 0.8);
    const signatureRight = last.courtesyConfig!.keySigX! + glyphWidth;

    // Flush with the end of the staff is a pass: the signature has to not spill past it, not
    // to leave room to spare. These bars print a sharp, so they claim the width for it and the
    // signature lands exactly on the edge — where only floating-point noise separates the two.
    expect(signatureRight).toBeLessThanOrEqual(staffLayout.x + staffLayout.width + 1e-6);
  });

  it('does not draw courtesy key, time, or clef signatures at the end of a movement (Behind Bars pp. 10, 182, 248)', () => {
    const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 2 };
    const measures = [
      bar(60),
      bar(62),
      bar(64).withClef(Clef.Bass).withKeySignature({ fifths: 3 }),
      bar(66),
    ];
    const score = scoreOf(measures).withMeasureMetadata(2, {
      movementNumber: 'II',
      movementTitle: 'Andante',
      timeSignature: { beats: 3, beatType: 4 },
    });

    const staffLayout = calculateScoreLayout(score, config).pages[0].systemLayouts[0]
      .staffLayouts[0];
    const last = staffLayout.measureLayouts[staffLayout.measureLayouts.length - 1];

    // At the end of Movement I (measure index 1), no warning signatures should be rendered
    expect(last.courtesyConfig).toBeUndefined();
  });
});
