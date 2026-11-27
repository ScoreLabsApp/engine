import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Duration } from '../../src/types/Duration.js';
import type { TimeSignature } from '../../src/types/TimeSignature.js';

/**
 * Beam grouping follows the metre. The cases here are the ones the engine used to get wrong:
 * irregular meters beamed by a uniform beat, and cut time never subdividing for sixteenths.
 */
describe('Measure.autoBeam', () => {
  const run = (durations: Duration[], ts: TimeSignature) =>
    new Measure([[...durations.map((d) => new NoteSet([new Note(d)]))]]).autoBeam(ts);

  /** Group sizes in order, ignoring notes left unbeamed. */
  const groupSizes = (m: Measure): number[] => {
    const sizes: number[] = [];
    let current: number | undefined;
    let count = 0;

    for (const ns of m.voices[0]) {
      if (ns.beamGroup === undefined) {
        if (count > 0) sizes.push(count);
        current = undefined;
        count = 0;
        continue;
      }
      if (ns.beamGroup !== current) {
        if (count > 0) sizes.push(count);
        current = ns.beamGroup;
        count = 0;
      }
      count++;
    }
    if (count > 0) sizes.push(count);

    return sizes;
  };

  const eighths = (n: number) => Array.from({ length: n }, () => Duration.Eighth);

  describe('regular meters — unchanged behaviour', () => {
    it('beams 4/4 eighths in half-bars', () => {
      expect(groupSizes(run(eighths(8), { beats: 4, beatType: 4 }))).toEqual([4, 4]);
    });

    it('beams 6/8 by the dotted quarter', () => {
      expect(groupSizes(run(eighths(6), { beats: 6, beatType: 8 }))).toEqual([3, 3]);
    });

    it('beams 3/4 eighths in pairs', () => {
      expect(groupSizes(run(eighths(6), { beats: 3, beatType: 4 }))).toEqual([2, 2, 2]);
    });

    it('beams 12/8 by the dotted quarter', () => {
      expect(groupSizes(run(eighths(12), { beats: 12, beatType: 8 }))).toEqual([3, 3, 3, 3]);
    });
  });

  describe('irregular meters follow the stated grouping', () => {
    it('beams 7/8 as 2+2+3 when the signature says so', () => {
      const ts: TimeSignature = { beats: 7, beatType: 8, beatGroups: [2, 2, 3] };
      expect(groupSizes(run(eighths(7), ts))).toEqual([2, 2, 3]);
    });

    it('beams 7/8 as 3+2+2 when the signature says that instead', () => {
      const ts: TimeSignature = { beats: 7, beatType: 8, beatGroups: [3, 2, 2] };
      expect(groupSizes(run(eighths(7), ts))).toEqual([3, 2, 2]);
    });

    it('beams 5/8 as 3+2 by default, not 2+2+1', () => {
      expect(groupSizes(run(eighths(5), { beats: 5, beatType: 8 }))).toEqual([3, 2]);
    });

    it('beams 5/8 as 2+3 when the signature says so', () => {
      const ts: TimeSignature = { beats: 5, beatType: 8, beatGroups: [2, 3] };
      expect(groupSizes(run(eighths(5), ts))).toEqual([2, 3]);
    });

    it('defaults 7/8 to 2+2+3 with no grouping stated', () => {
      expect(groupSizes(run(eighths(7), { beats: 7, beatType: 8 }))).toEqual([2, 2, 3]);
    });

    it('ignores a grouping that does not add up to the bar', () => {
      // 3+3 is not 7 beats. Rather than beam to a grouping the metre contradicts, fall back
      // to the conventional default for 7/8.
      const ts: TimeSignature = { beats: 7, beatType: 8, beatGroups: [3, 3] };
      expect(groupSizes(run(eighths(7), ts))).toEqual([2, 2, 3]);
    });
  });

  describe('cut time subdivides for sixteenths', () => {
    const sixteenths = (n: number) => Array.from({ length: n }, () => Duration.Sixteenth);

    it('beams 2/2 eighths by the half note', () => {
      expect(groupSizes(run(eighths(8), { beats: 2, beatType: 2 }))).toEqual([4, 4]);
    });

    it('does not put eight sixteenths under one beam in 2/2', () => {
      const sizes = groupSizes(run(sixteenths(8), { beats: 2, beatType: 2 }));
      expect(sizes).toEqual([4, 4]);
      expect(Math.max(...sizes)).toBeLessThanOrEqual(4);
    });
  });
  describe('beams carry through a rest inside a beat', () => {
    /** Beam-group id per note set, with rests marked. */
    const shape = (m: Measure) =>
      m.voices[0].map((ns) => (ns.beamGroup === undefined ? '.' : ns.isRest ? 'r' : 'n')).join('');

    const runMixed = (items: [Duration, boolean][], ts: TimeSignature) =>
      new Measure([
        items.map(([d, isRest]) => new NoteSet([new Note(d, undefined, isRest)])),
      ]).autoBeam(ts);

    const E: [Duration, boolean] = [Duration.Eighth, false];
    const S: [Duration, boolean] = [Duration.Sixteenth, false];
    const SR: [Duration, boolean] = [Duration.Sixteenth, true];

    it('keeps the beam over an eighth rest between two eighths', () => {
      // One beat of 4/4: eighth, eighth rest... the beam used to break at the rest.
      const m = runMixed([S, SR, S, S, E, E, E, E, E, E], { beats: 4, beatType: 4 });
      expect(shape(m).slice(0, 4)).toBe('nrnn');
    });

    it('does not leave a beam hanging over a trailing rest', () => {
      // The rest ends the beat, so there is no note after it to beam to.
      const m = runMixed([S, S, S, SR, E, E, E, E, E, E], { beats: 4, beatType: 4 });
      expect(shape(m).slice(0, 4)).toBe('nnn.');
    });

    it('does not start a beam on a rest', () => {
      const m = runMixed([SR, S, S, S, E, E, E, E, E, E], { beats: 4, beatType: 4 });
      expect(shape(m).slice(0, 4)).toBe('.nnn');
    });

    it('still breaks the beam at a rest that fills the beat', () => {
      const m = runMixed([E, E, [Duration.Quarter, true], E, E], { beats: 4, beatType: 4 });
      const s = shape(m);
      expect(s[2]).toBe('.');
    });

    it('does not beam a lone note to a rest', () => {
      // One note plus a rest is not a beam — the group needs two notes.
      const m = runMixed([S, SR, SR, SR, E, E, E, E, E, E], { beats: 4, beatType: 4 });
      expect(shape(m).slice(0, 4)).toBe('....');
    });

    it('breaks the beam at an eighth rest in 3/8, rather than bridging the whole bar', () => {
      // 3/8 collapses to a single compound beat spanning the whole bar (for grouping runs of
      // notes together), but that must not widen how much silence a beam can bridge: an eighth
      // rest here used to get folded into one beam spanning the whole bar.
      const ER: [Duration, boolean] = [Duration.Eighth, true];
      const m = runMixed([S, S, ER, S, S], { beats: 3, beatType: 8 });
      expect(shape(m)).toBe('nn.nn');
    });

    it('does not beam an eighth note across a sixteenth rest to following sixteenths in 3/8 (Für Elise pattern)', () => {
      // In 3/8, beat 1 is an eighth note, beat 2 begins with a 16th rest followed by a 16th note,
      // and beat 3 has two 16th notes. The 8th note on beat 1 must not be beamed across the rest;
      // only the three 16th notes are beamed together (Behind Bars p. 157, 165).
      const m = runMixed([E, SR, S, S, S], { beats: 3, beatType: 8 });
      expect(shape(m)).toBe('..nnn');
    });
  });
  describe('beam group ids', () => {
    const bar = () => new Measure([[...eighths(8).map((d) => new NoteSet([new Note(d)]))]]);

    it('are stable across repeated layouts of the same measure', () => {
      const m = bar();
      const first = m.autoBeam({ beats: 4, beatType: 4 }).voices[0].map((ns) => ns.beamGroup);
      const second = m.autoBeam({ beats: 4, beatType: 4 }).voices[0].map((ns) => ns.beamGroup);

      expect(second).toEqual(first);
    });

    it('differ between measures, so a system cannot merge two unrelated groups', () => {
      // Cross-staff beaming groups by id across every staff of a system, so an id shared by
      // two unrelated groups would be drawn as one beam.
      const a = bar().autoBeam({ beats: 4, beatType: 4 }).voices[0][0].beamGroup;
      const b = bar().autoBeam({ beats: 4, beatType: 4 }).voices[0][0].beamGroup;

      expect(a).not.toEqual(b);
    });

    it('differ between the two groups of one bar', () => {
      const groups = bar()
        .autoBeam({ beats: 4, beatType: 4 })
        .voices[0].map((ns) => ns.beamGroup);
      expect(groups[0]).not.toEqual(groups[4]);
    });

    it('differ between voices of the same measure', () => {
      const two = new Measure([
        [...eighths(8).map((d) => new NoteSet([new Note(d)]))],
        [...eighths(8).map((d) => new NoteSet([new Note(d)]))],
      ]).autoBeam({ beats: 4, beatType: 4 });

      expect(two.voices[0][0].beamGroup).not.toEqual(two.voices[1][0].beamGroup);
    });

    it('are safe integers', () => {
      const groups = bar().autoBeam({ beats: 4, beatType: 4 }).voices[0];

      for (const ns of groups) {
        expect(Number.isSafeInteger(ns.beamGroup)).toBe(true);
      }
    });
  });

  /**
   * Grace notes take no time, so the beat arithmetic that groups principal notes cannot see
   * them: every one begins and ends on the same offset. They are beamed among themselves
   * instead — a run of them is one group (Gould p. 126) — and they never join, or break, the
   * beam of the notes they decorate.
   */
  describe('grace notes', () => {
    const grace = (d: Duration) =>
      new NoteSet([new Note(d).copyWith({ isGrace: true, grace: { slash: true } })]);
    const plain = (d: Duration) => new NoteSet([new Note(d)]);
    const beam = (sets: NoteSet[]) => new Measure([sets]).autoBeam({ beats: 4, beatType: 4 });

    it('beams a run of grace notes together', () => {
      const m = beam([
        grace(Duration.Eighth),
        grace(Duration.Eighth),
        grace(Duration.Eighth),
        plain(Duration.Quarter),
      ]);

      expect(groupSizes(m)).toEqual([3]);
    });

    it('does not beam a grace note to its principal', () => {
      const m = beam([grace(Duration.Eighth), plain(Duration.Eighth), plain(Duration.Eighth)]);
      const [g, a, b] = m.voices[0];

      expect(g.beamGroup).not.toEqual(a.beamGroup);
      expect(a.beamGroup).toEqual(b.beamGroup);
    });

    it('leaves a single grace note unbeamed, so it keeps its flag', () => {
      const m = beam([grace(Duration.Eighth), plain(Duration.Quarter)]);

      expect(m.voices[0][0].beamGroup).toBeUndefined();
    });

    it('starts a new group for each run separated by a principal note', () => {
      const m = beam([
        grace(Duration.Eighth),
        grace(Duration.Eighth),
        plain(Duration.Quarter),
        grace(Duration.Eighth),
        grace(Duration.Eighth),
        plain(Duration.Quarter),
      ]);

      expect(groupSizes(m)).toEqual([2, 2]);
      expect(m.voices[0][0].beamGroup).not.toEqual(m.voices[0][3].beamGroup);
    });

    it("does not break the principals' beam when a grace note falls inside it", () => {
      const m = beam([
        plain(Duration.Eighth),
        grace(Duration.Eighth),
        plain(Duration.Eighth),
        plain(Duration.Eighth),
        plain(Duration.Eighth),
      ]);
      const voice = m.voices[0];

      expect(voice[0].beamGroup).toEqual(voice[2].beamGroup);
      expect(voice[0].beamGroup).toEqual(voice[4].beamGroup);
      expect(voice[1].beamGroup).not.toEqual(voice[0].beamGroup);
    });

    it('leaves a quarter-note appoggiatura unbeamed and does not disturb the bar', () => {
      const m = beam([plain(Duration.Eighth), grace(Duration.Quarter), plain(Duration.Eighth)]);
      const voice = m.voices[0];

      expect(voice[1].beamGroup).toBeUndefined();
      expect(voice[0].beamGroup).toEqual(voice[2].beamGroup);
    });
  });
});
