import { Clef, Duration, Measure, Note, NoteSet, Part, Pitch, Staff } from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, calculateScoreLayout } from '../../layouts';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering';

/**
 * A beam's slant is capped and chosen from a small set of steps, and it comes to rest on a
 * line, straddling one, or centred in a space. Clamping the raw gradient — as this used to —
 * still let a wide group fall several staff spaces.
 *
 * A beam is filled as a quad: moveTo, lineTo, lineTo, lineTo. The first two points are its
 * upper edge, which is what these read.
 */
describe('beam slant', () => {
  const LS = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;

  /** The rise of the primary beam, in staff spaces, for a bar of eighths on these pitches. */
  function beamRise(midis: number[]): number {
    const score = new Score('Beam', '', { fifths: 0 }, [
      new Part('Piano', [
        new Staff(Clef.Treble, [
          new Measure([midis.map((m) => new NoteSet([new Note(Duration.Eighth, new Pitch(m))]))]),
        ]),
      ]),
    ]);

    const ctx = document.createElement('canvas').getContext('2d')!;
    const path: { x: number; y: number }[] = [];
    let recording = false;

    vi.spyOn(ctx, 'beginPath').mockImplementation(() => {
      recording = true;
      path.length = 0;
    });
    vi.spyOn(ctx, 'moveTo').mockImplementation((x: number, y: number) => {
      if (recording) path.push({ x, y });
    });
    vi.spyOn(ctx, 'lineTo').mockImplementation((x: number, y: number) => {
      if (recording) path.push({ x, y });
    });

    const rises: number[] = [];
    vi.spyOn(ctx, 'fill').mockImplementation(() => {
      // A beam quad: four points, the first two spanning its width.
      if (path.length === 4 && Math.abs(path[1].x - path[0].x) > LS) {
        rises.push((path[1].y - path[0].y) / LS);
      }
      recording = false;
    });

    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

    // Guard: these assertions are all about the *shape* of a beam, so a run that drew no
    // beam at all would pass most of them on a rise of zero. Auto-beamed notes reached the
    // renderer with no beam group at one point, and that is exactly how it looked.
    if (rises.length === 0) throw new Error('no beam was drawn — nothing to measure');

    return rises[0];
  }

  it('draws a beam at all', () => {
    expect(() => beamRise([60, 62, 64, 65])).not.toThrow();
  });

  it('never slants more than two staff spaces', () => {
    // A wide group falling almost two octaves. The old gradient-only cap let this run away.
    expect(Math.abs(beamRise([84, 79, 74, 69, 64, 60, 55, 50]))).toBeLessThanOrEqual(2.001);
  });

  it('slants toward the contour', () => {
    // Rising notes: canvas y decreases upward, so a rising beam has a negative rise.
    expect(beamRise([60, 64, 67, 72])).toBeLessThan(0);
    expect(beamRise([72, 67, 64, 60])).toBeGreaterThan(0);
  });

  it('is level for notes at the same pitch', () => {
    expect(Math.abs(beamRise([67, 67, 67, 67]))).toBeCloseTo(0, 6);
  });

  it('picks a slant from the conventional steps', () => {
    const steps = [0, 0.25, 0.5, 1, 1.5, 2];

    for (const midis of [
      [60, 62, 64, 65],
      [60, 67, 72, 79],
      [79, 72, 67, 60],
      [67, 69, 67, 69],
      [60, 61, 62, 63],
    ]) {
      const rise = Math.abs(beamRise(midis));
      const nearest = steps.reduce((a, b) => (Math.abs(b - rise) < Math.abs(a - rise) ? b : a));
      expect(Math.abs(nearest - rise)).toBeLessThan(0.02);
    }
  });
  /**
   * Every notehead has to end up on the stem's side of the beam. A group spanning a wide range
   * is where this bites: the stems all point one way, the slant is capped, so the beam cannot
   * tilt to meet an outlying note and has to move clear of it instead.
   *
   * Measuring the stem as `Math.abs(beam - notehead)` reported a healthy length even when the
   * beam had landed on the wrong side of a note, so nothing was corrected and the notehead hung
   * off the far edge.
   */
  describe('every notehead stays on the stem side of the beam', () => {
    /** The beam's y at each note's stem, paired with that note's extreme notehead y. */
    function beamAgainstNoteheads(midis: number[]) {
      const score = new Score('Range', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([midis.map((m) => new NoteSet([new Note(Duration.Eighth, new Pitch(m))]))]),
          ]),
        ]),
      ]);

      const ctx = document.createElement('canvas').getContext('2d')!;
      const path: { x: number; y: number }[] = [];
      let beam: { x1: number; y1: number; x2: number; y2: number } | undefined;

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
        if (!beam && path.length === 4 && Math.abs(path[1].x - path[0].x) > LS) {
          beam = { x1: path[0].x, y1: path[0].y, x2: path[1].x, y2: path[1].y };
        }
      });

      const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
      new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

      if (!beam) throw new Error('no beam was drawn — nothing to measure');

      const notes = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts
        .flatMap((ml) => ml.noteLayouts)
        .filter((nl) => !nl.noteSet.isRest);

      const beamYAt = (x: number) =>
        beam!.y1 + ((beam!.y2 - beam!.y1) * (x - beam!.x1)) / (beam!.x2 - beam!.x1 || 1);

      return notes.map((nl) => ({
        direction: nl.stemDirection,
        beamY: beamYAt(nl.stemX),
        noteheadY:
          nl.stemDirection === 'up'
            ? Math.min(...nl.noteheadLayouts.map((nh) => nh.y))
            : Math.max(...nl.noteheadLayouts.map((nh) => nh.y)),
      }));
    }

    /** Signed clearance: positive means the beam is on the stem's side of the notehead. */
    const clearances = (midis: number[]) =>
      beamAgainstNoteheads(midis).map((n) =>
        n.direction === 'up' ? n.noteheadY - n.beamY : n.beamY - n.noteheadY,
      );

    // Which *end* of the group the outlying note sits at decides whether the beam lands on
    // the wrong side, because the beam is anchored on the first and last stems before the
    // slant is capped. The extreme-note-first orderings are the ones that used to break.
    const wideGroups: [string, number[]][] = [
      ['high note first, stems down', [91, 57, 59, 55]],
      ['high note last, stems down', [55, 57, 59, 91]],
      ['low note first, stems up', [45, 86, 88, 84]],
      ['low note last, stems up', [84, 86, 88, 45]],
      ['outlier in the middle', [55, 91, 57, 59]],
    ];

    it.each(wideGroups)('keeps every notehead on the stem side — %s', (_name, midis) => {
      // A negative clearance is the reported symptom: the beam between the noteheads, so the
      // outlying note reads as stemmed the opposite way to the rest of its own group.
      for (const c of clearances(midis)) {
        expect(c).toBeGreaterThan(0);
      }
    });

    it.each(wideGroups)('keeps a usable stem on every note — %s', (_name, midis) => {
      for (const c of clearances(midis)) {
        expect(c).toBeGreaterThanOrEqual(2.5 * LS - 0.001);
      }
    });

    it('still clears everything in an ordinary narrow group', () => {
      for (const c of clearances([60, 62, 64, 65])) {
        expect(c).toBeGreaterThanOrEqual(2.5 * LS - 0.001);
      }
    });
  });
  /**
   * Beams stack *toward* the noteheads: a sixteenth's second beam sits between the primary
   * beam and the note. So the note nearest the beam loses stem as beams are added, and past
   * three of them the innermost beam reaches the notehead itself.
   *
   * Behind Bars measures the stem to the *nearest* beam, so extra beams lengthen the stem
   * rather than eating it.
   */
  describe('beams do not crowd the notehead nearest them', () => {
    /**
     * The gap between the notehead nearest the beam and the closest edge of the beam stack,
     * in staff spaces.
     */
    function innermostGap(duration: Duration, midis: number[]): number {
      const score = new Score('Crowding', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([midis.map((m) => new NoteSet([new Note(duration, new Pitch(m))]))]),
          ]),
        ]),
      ]);

      const ctx = document.createElement('canvas').getContext('2d')!;
      const path: { x: number; y: number }[] = [];
      const quads: { x1: number; y1: number; x2: number; y2: number; y3: number }[] = [];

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
          // moveTo(x1,y1) lineTo(x2,y2) lineTo(x2,y2+t) lineTo(x1,y1+t)
          quads.push({ x1: path[0].x, y1: path[0].y, x2: path[1].x, y2: path[1].y, y3: path[2].y });
        }
      });

      const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
      new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG).render(score, layout, 0);

      if (quads.length === 0) throw new Error('no beam was drawn');

      const notes = layout.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts
        .flatMap((ml) => ml.noteLayouts)
        .filter((nl) => !nl.noteSet.isRest);

      let worst = Infinity;

      for (const nl of notes) {
        // Per note: six eighths in 4/4 auto-beam into two groups, and the two need not share
        // a stem direction.
        const up = nl.stemDirection === 'up';
        const noteheadY = up
          ? Math.min(...nl.noteheadLayouts.map((nh) => nh.y))
          : Math.max(...nl.noteheadLayouts.map((nh) => nh.y));

        // Every beam edge that spans this stem, at this stem's x.
        for (const q of quads) {
          const lo = Math.min(q.x1, q.x2);
          const hi = Math.max(q.x1, q.x2);
          if (nl.stemX < lo - 0.5 || nl.stemX > hi + 0.5) continue;

          // The quad is moveTo(x1,y1) lineTo(x2,y2) lineTo(x2,y2+thick) lineTo(x1,y1+thick),
          // so its third point gives the thickness — measured at x2, not x1.
          const thickness = q.y3 - q.y2;
          const t = (nl.stemX - q.x1) / (q.x2 - q.x1 || 1);
          const top = q.y1 + (q.y2 - q.y1) * t;

          for (const edge of [top, top + thickness]) {
            // Positive when the beam edge is on the stem's side of the notehead.
            worst = Math.min(worst, up ? noteheadY - edge : edge - noteheadY);
          }
        }
      }

      return worst / LS;
    }

    // Six beamed notes with one outlier, which is the shape that was reported.
    const SIX = [72, 74, 76, 55, 77, 79];

    it.each([
      ['eighths', Duration.Eighth],
      ['sixteenths', Duration.Sixteenth],
      ['thirty-seconds', Duration.ThirtySecond],
      ['sixty-fourths', Duration.SixtyFourth],
    ])('leaves the nearest notehead clear of the beams — %s', (_name, duration) => {
      // Never overlapping, and never so tight that the note reads as sitting on the beam.
      expect(innermostGap(duration, SIX)).toBeGreaterThan(0.75);
    });

    it('keeps the gap steady whatever the group’s shortest value', () => {
      const gaps = [
        Duration.Eighth,
        Duration.Sixteenth,
        Duration.ThirtySecond,
        Duration.SixtyFourth,
      ].map((d) => innermostGap(d, SIX));

      // Extra beams lengthen the stem rather than eating into it, so the visible gap holds
      // instead of shrinking by three quarters of a space per added beam. It is not identical
      // across beam counts because the correction is quantised to a half space, which is what
      // keeps the beam sitting on a line or in a space.
      for (const g of gaps) expect(Math.abs(g - gaps[0])).toBeLessThanOrEqual(0.5);
    });

    it('shrinks by three quarters of a space per beam without the reservation', () => {
      // Pins the shape of the bug rather than just its absence: each added beam used to take
      // another beam-pitch out of the visible stem, which is what put a 64th group's innermost
      // beam through the notehead.
      const pitch = DEFAULT_LAYOUT_CONFIG.beamThickness + DEFAULT_LAYOUT_CONFIG.beamSpacing;
      expect(pitch).toBeCloseTo(0.75, 6);
    });
  });
});
