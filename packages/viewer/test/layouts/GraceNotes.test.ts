import { Clef, Duration, Measure, Note, NoteSet, Pitch } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig } from '../../layouts/LayoutConfig';
import { calculateMeasureLayout, collectSpacingSegments } from '../../layouts/MeasureLayout';
import type { NoteLayout } from '../../layouts/NoteLayout';

/**
 * Where grace notes end up, which is a question about horizontal space rather than about
 * glyphs. A grace note has no duration, so nothing in the ordinary spacing arithmetic knows
 * it is there: every rule about it has to be written down separately, and the cases here are
 * the ones that were wrong — a grace crushed against the accidental of the note it decorates,
 * a grace at the end of a bar sitting on the barline, and a grace shunting another voice's
 * note sideways because zero duration put the two at the same onset.
 */
describe('grace note layout', () => {
  const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);
  const ts = { beats: 4, beatType: 4 };
  const ls = config.staffLineSpacing;

  const note = (d: Duration, midi: number) => new NoteSet([new Note(d, new Pitch(midi))]);
  const rest = (d: Duration) => new NoteSet([new Note(d, undefined, true)]);
  const grace = (midi: number) =>
    new NoteSet([
      new Note(Duration.Eighth, new Pitch(midi)).copyWith({
        isGrace: true,
        grace: { slash: true },
      }),
    ]);

  const layoutOf = (m: Measure, key?: { fifths: number }) =>
    calculateMeasureLayout(
      m,
      1,
      2,
      100,
      400,
      100,
      Clef.Treble,
      ts,
      config,
      5,
      false,
      key ?? { fifths: 0 },
    );

  /** Leftmost ink of a laid-out note: its accidental when it prints one, else its notehead. */
  const leftInk = (nl: NoteLayout) =>
    Math.min(
      ...nl.noteheadLayouts.map((nh) =>
        nh.accidentalX !== undefined ? nh.accidentalX : nh.x - ls * 0.6,
      ),
    );

  it('clears an accidental the bar context puts in front of the principal', () => {
    // A major: the C is a C natural against the key's C sharp, so a natural is printed even
    // though nothing in the file says so. The grace has to be placed left of that sign.
    const m = new Measure([[grace(71), note(Duration.Half, 72), rest(Duration.Half)]]);
    const [g, principal] = layoutOf(m, { fifths: 3 }).noteLayouts;

    expect(principal.noteheadLayouts[0].accidentalX).toBeDefined();

    const graceRight = g.noteheadLayouts[0].x + ls * config.graceNoteScale * 0.6;
    expect(graceRight).toBeLessThan(leftInk(principal));
  });

  it('widens the gap when the principal prints an accidental', () => {
    const bare = new Measure([[grace(71), note(Duration.Half, 72), rest(Duration.Half)]]);
    const withSign = new Measure([[grace(71), note(Duration.Half, 72), rest(Duration.Half)]]);

    const plainGap = (() => {
      const [g, p] = layoutOf(bare).noteLayouts;
      return p.x - g.x;
    })();
    const signGap = (() => {
      const [g, p] = layoutOf(withSign, { fifths: 3 }).noteLayouts;
      return p.x - g.x;
    })();

    // The accidental costs its own width and nothing else.
    expect(signGap).toBeGreaterThan(plainGap);
  });

  it('keeps a grace note written at the end of a bar inside the barline', () => {
    const m = new Measure([[note(Duration.Half, 67), rest(Duration.Quarter), grace(71)]]);
    const layout = layoutOf(m);
    const trailing = layout.noteLayouts[layout.noteLayouts.length - 1];
    const barlineX = layout.x + layout.width;

    expect(trailing.noteSet.isGrace).toBe(true);
    // A staff space of daylight at least — it used to be placed exactly on the barline.
    expect(trailing.noteheadLayouts[0].x).toBeLessThan(barlineX - ls);
  });

  it('budgets width for a run of grace notes at the end of a bar', () => {
    const withGraces = new Measure([
      [note(Duration.Half, 67), note(Duration.Half, 69), grace(71), grace(72)],
    ]);
    const without = new Measure([[note(Duration.Half, 67), note(Duration.Half, 69)]]);

    const total = (m: Measure) =>
      collectSpacingSegments(m, config).reduce((sum, s) => sum + s.minWidth, 0);

    expect(total(withGraces)).toBeGreaterThan(total(without));
  });

  it('does not shift another voice’s note at the same onset', () => {
    // The grace is a second below the principal it decorates. Zero duration used to put it on
    // that principal's onset, where the polyphony pass read the second as a collision between
    // two voices and moved the principal a notehead to the right, breaking its alignment with
    // the lower voice.
    const withGrace = new Measure([
      [grace(71), note(Duration.Half, 72), note(Duration.Half, 74)],
      [note(Duration.Half, 64), note(Duration.Half, 62)],
    ]);
    const withoutGrace = new Measure([
      [note(Duration.Half, 72), note(Duration.Half, 74)],
      [note(Duration.Half, 64), note(Duration.Half, 62)],
    ]);

    const firstOfEachVoice = (m: Measure) => {
      const { voiceLayouts } = layoutOf(m);
      const upper = voiceLayouts[0].find((nl) => !nl.noteSet.isGrace)!;
      return upper.x - voiceLayouts[1][0].x;
    };

    expect(firstOfEachVoice(withGrace)).toBeCloseTo(firstOfEachVoice(withoutGrace), 5);
  });

  it('still separates two voices that really do collide', () => {
    // A genuine second between the voices at one onset — the case the pass exists for.
    const m = new Measure([
      [note(Duration.Half, 72), note(Duration.Half, 74)],
      [note(Duration.Half, 71), note(Duration.Half, 69)],
    ]);
    const { voiceLayouts } = layoutOf(m);

    // Under Behind Bars p. 49, the higher pitch (Voice 0, C5) is placed to the right
    // of the lower pitch (Voice 1, B4) with opposing stems so stems stay outside.
    expect(voiceLayouts[0][0].x).toBeGreaterThan(voiceLayouts[1][0].x);
  });

  it('beams a run of grace notes and gives the group one stem direction', () => {
    const m = new Measure([[grace(67), grace(69), grace(71), note(Duration.Whole, 72)]]);
    const graces = layoutOf(m).noteLayouts.filter((nl) => nl.noteSet.isGrace);

    expect(graces).toHaveLength(3);
    expect(new Set(graces.map((g) => g.noteSet.beamGroup)).size).toBe(1);
    expect(graces[0].noteSet.beamGroup).toBeDefined();
    // Gould p. 126 — grace notes point up.
    expect(new Set(graces.map((g) => g.stemDirection))).toEqual(new Set(['up']));
  });

  it('stacks a run leftward from the note it decorates, in order', () => {
    const m = new Measure([[grace(67), grace(69), grace(71), note(Duration.Whole, 72)]]);
    const { noteLayouts } = layoutOf(m);
    const xs = noteLayouts.map((nl) => nl.x);

    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
    expect(xs[2]).toBeLessThan(xs[3]);
  });
});
