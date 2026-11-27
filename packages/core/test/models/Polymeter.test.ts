import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Part } from '../../src/models/Part.js';
import { Pitch } from '../../src/models/Pitch.js';
import { Score } from '../../src/models/Score.js';
import { Staff } from '../../src/models/Staff.js';
import { BarlineStyle, Clef, Duration } from '../../src/models/types.js';

/**
 * One part in 6/8 while another is in 3/4: the same six eighths of time, grouped differently,
 * and the grouping is what each player reads.
 *
 * The meter lives on `MeasureMetadata`, which is indexed by bar and shared by every part — so a
 * staff that wants its own carries it on its own measure instead. Everything here is about that
 * override winning where it exists and being invisible where it does not, which is every
 * ordinary score.
 */
describe('polymeter', () => {
  const sixEighths = (base: number) =>
    new Measure([
      [0, 2, 4, 5, 7, 9].map((s) => new NoteSet([new Note(Duration.Eighth, new Pitch(base + s))])),
    ]);

  const scoreOf = (upper: Measure, lower: Measure) =>
    new Score('Polymeter', '', { fifths: 0 }, [
      new Part('Flute', [new Staff(Clef.Treble, [upper])]),
      new Part('Viola', [new Staff(Clef.Alto, [lower])]),
    ]).withMeasureMetadata(0, { timeSignature: { beats: 3, beatType: 4 } });

  /** Group sizes in order, by group id, ignoring notes left unbeamed. */
  const groupSizes = (m: Measure): number[] => {
    const counts = new Map<number, number>();

    for (const ns of m.voices[0]) {
      if (ns.beamGroup === undefined) continue;
      counts.set(ns.beamGroup, (counts.get(ns.beamGroup) ?? 0) + 1);
    }
    return [...counts.values()];
  };

  it('reads a staff’s own meter where it states one', () => {
    const score = scoreOf(
      sixEighths(72).withTimeSignature({ beats: 6, beatType: 8 }),
      sixEighths(55),
    );

    expect(score.getTimeSignatureAt(0, score.parts[0].staves[0])).toEqual({
      beats: 6,
      beatType: 8,
    });
    expect(score.getTimeSignatureAt(0, score.parts[1].staves[0])).toEqual({
      beats: 3,
      beatType: 4,
    });
  });

  it('keeps the score’s meter for a staff that states none', () => {
    const score = scoreOf(sixEighths(72), sixEighths(55));

    for (const part of score.parts) {
      expect(score.getTimeSignatureAt(0, part.staves[0])).toEqual({ beats: 3, beatType: 4 });
    }
  });

  it('answers the score’s meter when asked without a staff at all', () => {
    const score = scoreOf(
      sixEighths(72).withTimeSignature({ beats: 6, beatType: 8 }),
      sixEighths(55),
    );

    expect(score.getTimeSignatureAt(0)).toEqual({ beats: 3, beatType: 4 });
  });

  it('beams each staff by its own meter', () => {
    // The whole point: six eighths beam 3 + 3 in 6/8 and 2 + 2 + 2 in 3/4.
    expect(groupSizes(sixEighths(72).autoBeam({ beats: 6, beatType: 8 }))).toEqual([3, 3]);
    expect(groupSizes(sixEighths(55).autoBeam({ beats: 3, beatType: 4 }))).toEqual([2, 2, 2]);
  });

  it('holds a staff’s meter until that staff states another', () => {
    const staff = new Staff(Clef.Treble, [
      sixEighths(72).withTimeSignature({ beats: 6, beatType: 8 }),
      sixEighths(72),
      sixEighths(72).withTimeSignature({ beats: 3, beatType: 4 }),
      sixEighths(72),
    ]);

    expect(Score.staffTimeSignatureAt(staff, 1)).toEqual({ beats: 6, beatType: 8 });
    expect(Score.staffTimeSignatureAt(staff, 3)).toEqual({ beats: 3, beatType: 4 });
  });

  it('measures a bar against the meter it is written in', () => {
    // Six eighths fill a bar of 6/8 and a bar of 3/4 alike — they are the same amount of time.
    const score = scoreOf(
      sixEighths(72).withTimeSignature({ beats: 6, beatType: 8 }),
      sixEighths(55),
    );

    expect(score.isMeasureValid(score.parts[0].staves[0].measures[0], 0)).toBe(true);
    expect(score.isMeasureValid(score.parts[1].staves[0].measures[0], 0)).toBe(true);
  });

  it('survives a round trip through JSON', () => {
    const measure = sixEighths(72).withTimeSignature({ beats: 7, beatType: 8 });

    expect(Measure.fromJSON(measure.toJSON()).timeSignature).toEqual({ beats: 7, beatType: 8 });
  });

  it('is absent from an ordinary measure, so nothing is persisted for it', () => {
    expect(sixEighths(72).timeSignature).toBeUndefined();
    expect(sixEighths(72).toJSON().staffTimeSignature).toBeUndefined();
  });

  /**
   * `Measure`'s constructor is positional with twelve parameters, and every `withX` used to
   * re-list all of them — the shape that had already lost `Staff.withCapo` its identity.
   */
  describe('rebuilding a measure keeps the fields it was not asked to change', () => {
    const full = () =>
      sixEighths(72)
        .withTimeSignature({ beats: 6, beatType: 8 })
        .withKeySignature({ fifths: 3 })
        .withClef(Clef.Bass)
        .withStaffText('pizz.')
        .withBarlineStyle(BarlineStyle.Final)
        .withStaffDistance(12)
        .withSlashNotation(true)
        .withMeasureRepeatCount(2)
        .withMultiMeasureRestCount(4);

    it.each([
      ['withKeySignature', (m: Measure) => m.withKeySignature({ fifths: 1 })],
      ['withClef', (m: Measure) => m.withClef(Clef.Treble)],
      ['withStaffText', (m: Measure) => m.withStaffText('arco')],
      ['withBarlineStyle', (m: Measure) => m.withBarlineStyle(BarlineStyle.Double)],
      ['withStaffDistance', (m: Measure) => m.withStaffDistance(20)],
      ['withSlashNotation', (m: Measure) => m.withSlashNotation(false)],
      ['withMeasureRepeatCount', (m: Measure) => m.withMeasureRepeatCount(1)],
      ['withMultiMeasureRestCount', (m: Measure) => m.withMultiMeasureRestCount(8)],
      ['withVoices', (m: Measure) => m.withVoices(m.voices)],
    ])('keeps the staff meter and the uuid through %s', (_name, change) => {
      const before = full();
      const after = change(before);

      expect(after.timeSignature).toEqual({ beats: 6, beatType: 8 });
      expect(after.uuid).toBe(before.uuid);
    });
  });

  describe('setting a part’s meter from the editor', () => {
    const fourBars = (base: number) => [0, 1, 2, 3].map(() => sixEighths(base));
    const twoParts = () =>
      new Score('Polymeter', '', { fifths: 0 }, [
        new Part('Flute', [new Staff(Clef.Treble, fourBars(72))]),
        new Part('Piano', [
          new Staff(Clef.Treble, fourBars(72)),
          new Staff(Clef.Bass, fourBars(48)),
        ]),
      ]).withMeasureMetadata(0, { timeSignature: { beats: 3, beatType: 4 } });

    it('puts the meter on every staff of that part and nowhere else', () => {
      const score = twoParts().withPartTimeSignature(1, 1, { beats: 6, beatType: 8 });

      for (const staff of score.parts[1].staves) {
        expect(score.getTimeSignatureAt(1, staff)).toEqual({ beats: 6, beatType: 8 });
        expect(groupSizes(staff.measures[1])).toEqual([3, 3]);
      }
      expect(score.getTimeSignatureAt(1, score.parts[0].staves[0])).toEqual({
        beats: 3,
        beatType: 4,
      });
    });

    it('clears the override when the part follows the score again from the same bar', () => {
      const score = twoParts()
        .withPartTimeSignature(1, 1, { beats: 6, beatType: 8 })
        .withPartTimeSignature(1, 1, undefined);

      expect(score.parts[1].staves[0].measures[1].timeSignature).toBeUndefined();
      expect(score.getTimeSignatureAt(3, score.parts[1].staves[0])).toEqual({
        beats: 3,
        beatType: 4,
      });
    });

    it('restates the score’s meter when an earlier bar of the part set its own', () => {
      const score = twoParts()
        .withPartTimeSignature(1, 0, { beats: 6, beatType: 8 })
        .withPartTimeSignature(1, 2, undefined);

      const staff = score.parts[1].staves[0];
      expect(score.getTimeSignatureAt(1, staff)).toEqual({ beats: 6, beatType: 8 });
      expect(score.getTimeSignatureAt(2, staff)).toEqual({ beats: 3, beatType: 4 });
      expect(groupSizes(staff.measures[2])).toEqual([2, 2, 2]);
    });

    it('a meter set for the whole score overrides a part’s own from that bar on', () => {
      const score = twoParts()
        .withPartTimeSignature(1, 0, { beats: 6, beatType: 8 })
        .updateMeasureSignatures(2, { timeSignature: { beats: 3, beatType: 4 } });

      const staff = score.parts[1].staves[0];
      expect(score.getTimeSignatureAt(1, staff)).toEqual({ beats: 6, beatType: 8 });
      expect(score.getTimeSignatureAt(2, staff)).toEqual({ beats: 3, beatType: 4 });
      // A part that never had its own is untouched.
      expect(score.parts[0].staves[0].measures[2].timeSignature).toBeUndefined();
    });
  });
});
