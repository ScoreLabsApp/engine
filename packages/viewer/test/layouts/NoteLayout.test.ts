import { Accidental, Clef, Duration, Note, NoteSet, Pitch, StemDirection } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { calculateNoteLayout } from '../../layouts/NoteLayout';

describe('NoteLayout', () => {
  const staffY = 100;
  const ls = 10;

  it('should calculate correct vertical position for Treble clef C4', () => {
    const note = new Note(Duration.Quarter, new Pitch(60)); // C4
    const noteSet = new NoteSet([note]);
    const layout = calculateNoteLayout({
      noteSet,
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
    });

    expect(layout.noteheadLayouts[0].staffPosition).toBe(-6);
    expect(layout.noteheadLayouts[0].y).toBe(staffY - (-6 * ls) / 2); // 100 + 30 = 130
  });

  it('should determine stem direction based on staff position', () => {
    // Note above middle line -> Stem Down
    const highNote = new Note(Duration.Quarter, new Pitch(72)); // C5
    const layoutHigh = calculateNoteLayout({
      noteSet: new NoteSet([highNote]),
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
    });
    expect(layoutHigh.stemDirection).toBe(StemDirection.Down);

    // Note below middle line -> Stem Up
    const lowNote = new Note(Duration.Quarter, new Pitch(60)); // C4
    const layoutLow = calculateNoteLayout({
      noteSet: new NoteSet([lowNote]),
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
    });
    expect(layoutLow.stemDirection).toBe(StemDirection.Up);
  });

  it('should handle polyphony stem directions', () => {
    const note = new Note(Duration.Quarter, new Pitch(71)); // B4
    const noteSet = new NoteSet([note]);

    // Voice 0 -> Stem Up
    const layoutV0 = calculateNoteLayout({
      noteSet,
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
      lineCount: 5,
      voiceIndex: 0,
      noteIndex: 0,
      measureIndex: 0,
      stemXOffset: 0.5,
      stemYOffset: 0,
      forcedStemDirection: undefined,
      graceNoteScale: 0.7,
      activeVoices: 2,
    });
    expect(layoutV0.stemDirection).toBe(StemDirection.Up);

    // Voice 1 -> Stem Down
    const layoutV1 = calculateNoteLayout({
      noteSet,
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
      lineCount: 5,
      voiceIndex: 1,
      noteIndex: 0,
      measureIndex: 0,
      stemXOffset: 0.5,
      stemYOffset: 0,
      forcedStemDirection: undefined,
      graceNoteScale: 0.7,
      activeVoices: 2,
    });
    expect(layoutV1.stemDirection).toBe(StemDirection.Down);
  });

  it('should handle seconds in a chord (shifting)', () => {
    const note1 = new Note(Duration.Quarter, new Pitch(71)); // B4
    const note2 = new Note(Duration.Quarter, new Pitch(72)); // C5
    const noteSet = new NoteSet([note1, note2]);

    const x = 50;
    const layout = calculateNoteLayout({
      noteSet,
      x,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
    });

    const nhLow = layout.noteheadLayouts.find((n) => n.note === note1)!;
    const nhHigh = layout.noteheadLayouts.find((n) => n.note === note2)!;

    expect(nhHigh.x).toBe(x);
    expect(nhLow.x).toBeLessThan(x);
  });

  it('should stagger accidentals in a tight chord', () => {
    // Tight chord with accidentals: C#4, D#4
    const note1 = new Note(Duration.Quarter, new Pitch(61), false, 0, Accidental.Sharp); // C#4
    const note2 = new Note(Duration.Quarter, new Pitch(63), false, 0, Accidental.Sharp); // D#4
    const noteSet = new NoteSet([note1, note2]);

    const layout = calculateNoteLayout({
      noteSet,
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
    });

    const acc1 = layout.noteheadLayouts[0].accidentalX;
    const acc2 = layout.noteheadLayouts[1].accidentalX;

    expect(acc1).toBeDefined();
    expect(acc2).toBeDefined();
    expect(acc1).not.toBe(acc2); // Should be staggered
  });

  it('should handle rests vertical position in polyphony', () => {
    const rest = new Note(Duration.Quarter, undefined, true);
    const noteSet = new NoteSet([rest]);

    const layoutV0 = calculateNoteLayout({
      noteSet,
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
      lineCount: 5,
      voiceIndex: 0,
      noteIndex: 0,
      measureIndex: 0,
      stemXOffset: 0.5,
      stemYOffset: 0,
      forcedStemDirection: undefined,
      graceNoteScale: 0.7,
      activeVoices: 2,
    });
    expect(layoutV0.noteheadLayouts.length).toBe(0);
    expect(layoutV0.y).toBeLessThan(staffY);
  });

  it('should honor MusicXML rest display-step/display-octave positioning', () => {
    const rest = Note.fromJSON({
      duration: Duration.Quarter,
      isRest: true,
      restDisplay: { displayStep: 6, displayOctave: 4 }, // B4
    });
    const noteSet = new NoteSet([rest]);

    const layout = calculateNoteLayout({
      noteSet,
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
    });

    expect(layout.y).toBeCloseTo(staffY);
  });

  it('should spread rests further for third voice in polyphony', () => {
    const rest = new Note(Duration.Quarter, undefined, true);
    const noteSet = new NoteSet([rest]);

    const v0 = calculateNoteLayout({
      noteSet,
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
      voiceIndex: 0,
      activeVoices: 3,
    });
    const v2 = calculateNoteLayout({
      noteSet,
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
      voiceIndex: 2,
      activeVoices: 3,
    });

    expect(v2.y).toBeLessThan(v0.y);
  });

  it('should scale cue note geometry relative to normal notes', () => {
    const normal = new NoteSet([new Note(Duration.Eighth, new Pitch(64))]);
    const cue = new NoteSet([new Note(Duration.Eighth, new Pitch(64)).withCue(true)]);

    const normalLayout = calculateNoteLayout({
      noteSet: normal,
      x: 50,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
      cueNoteScale: 0.8,
    });
    const cueLayout = calculateNoteLayout({
      noteSet: cue,
      x: 80,
      staffY,
      staffLineSpacing: ls,
      clef: Clef.Treble,
      cueNoteScale: 0.8,
    });

    const normalStemLength = Math.abs(normalLayout.stemBottomY - normalLayout.stemTopY);
    const cueStemLength = Math.abs(cueLayout.stemBottomY - cueLayout.stemTopY);

    expect(cueStemLength).toBeLessThan(normalStemLength);
  });

  it('should extend stem length progressively for ultra-short notes (32nd, 64th, 128th, 256th)', () => {
    // Pitch 60 (C4) on Treble Clef has staffPosition -6 (below middle line), stemDirection Up.
    // Base stem length = 3.25 * ls. Stem bottom attaches around notehead, top extends up.
    const createLayout = (duration: Duration) => {
      const note = new Note(duration, new Pitch(60));
      return calculateNoteLayout({
        noteSet: new NoteSet([note]),
        x: 50,
        staffY,
        staffLineSpacing: ls,
        clef: Clef.Treble,
      });
    };

    const eighthLayout = createLayout(Duration.Eighth);
    const sixteenthLayout = createLayout(Duration.Sixteenth);
    const thirtySecondLayout = createLayout(Duration.ThirtySecond);
    const sixtyFourthLayout = createLayout(Duration.SixtyFourth);
    const oneTwentyEighthLayout = createLayout(Duration.OneHundredTwentyEighth);
    const twoFiftySixthLayout = createLayout(Duration.TwoHundredFiftySixth);

    const getStemLen = (layout: ReturnType<typeof createLayout>) =>
      Math.abs(layout.stemBottomY - layout.stemTopY);

    // Standard stem is one octave (3.5 * ls = 35) + attachment offset (0.1 * ls = 1.0) = 36
    expect(getStemLen(eighthLayout)).toBeCloseTo(36);
    expect(getStemLen(sixteenthLayout)).toBeCloseTo(36);
    // 32nd: + 0.5 * ls = 41
    expect(getStemLen(thirtySecondLayout)).toBeCloseTo(41);
    // 64th: + 1.5 * ls = 51
    expect(getStemLen(sixtyFourthLayout)).toBeCloseTo(51);
    // 128th: + 2.5 * ls = 61
    expect(getStemLen(oneTwentyEighthLayout)).toBeCloseTo(61);
    // 256th: + 3.5 * ls = 71
    expect(getStemLen(twoFiftySixthLayout)).toBeCloseTo(71);

    // Also verify downward stems for high notes (A5, pitch 81)
    const createDownLayout = (duration: Duration) => {
      const note = new Note(duration, new Pitch(81));
      return calculateNoteLayout({
        noteSet: new NoteSet([note]),
        x: 50,
        staffY,
        staffLineSpacing: ls,
        clef: Clef.Treble,
      });
    };

    const downOneTwentyEighth = createDownLayout(Duration.OneHundredTwentyEighth);
    const downTwoFiftySixth = createDownLayout(Duration.TwoHundredFiftySixth);

    expect(getStemLen(downOneTwentyEighth)).toBeCloseTo(61);
    expect(getStemLen(downTwoFiftySixth)).toBeCloseTo(71);
  });
  /**
   * Behind Bars: the note furthest from the middle line sets the stem direction; a tie goes
   * down. The engine used to average the chord's positions, which smooths away exactly the
   * lopsidedness the rule is about.
   */
  describe('stem direction', () => {
    const layoutOf = (midis: number[]) =>
      calculateNoteLayout({
        noteSet: new NoteSet(midis.map((m) => new Note(Duration.Quarter, new Pitch(m)))),
        x: 50,
        staffY,
        staffLineSpacing: ls,
        clef: Clef.Treble,
      });

    it('points a note on the middle line down', () => {
      // B4 is the middle line in treble; a tie resolves down.
      expect(layoutOf([71]).stemDirection).toBe(StemDirection.Down);
    });

    it('points a note above the middle line down and one below it up', () => {
      expect(layoutOf([72]).stemDirection).toBe(StemDirection.Down);
      expect(layoutOf([69]).stemDirection).toBe(StemDirection.Up);
    });

    it('follows the furthest note, not the average', () => {
      // D4, C5, D5, E5 — staff positions -6, 1, 2, 3. The average sits on the middle line,
      // which the old rule read as "down", but the chord reaches a sixth below and only a
      // third above, so the stem belongs up.
      expect(layoutOf([62, 72, 74, 76]).stemDirection).toBe(StemDirection.Up);
    });

    it('resolves a chord reaching equally far both ways downward', () => {
      // A4 and C5 sit one step either side of the middle line.
      expect(layoutOf([69, 72]).stemDirection).toBe(StemDirection.Down);
    });
  });

  /**
   * A cluster alternates away from the note at the stem end, which stays in normal position.
   * Counting from the bottom in both directions — as this used to — is right for two notes
   * and mirrored for any odd-sized cluster.
   */
  describe('seconds and clusters', () => {
    const clusterOf = (midis: number[], stem: StemDirection) =>
      calculateNoteLayout({
        noteSet: new NoteSet(midis.map((m) => new Note(Duration.Quarter, new Pitch(m)))),
        x: 50,
        staffY,
        staffLineSpacing: ls,
        clef: Clef.Treble,
        forcedStemDirection: stem,
      }).noteheadLayouts;

    it('keeps the lower note in place and displaces the upper one right, stem up', () => {
      const heads = clusterOf([71, 72], StemDirection.Up);
      expect(heads[0].x).toBe(50);
      expect(heads[1].x).toBeGreaterThan(50);
    });

    it('keeps the upper note in place and displaces the lower one left, stem down', () => {
      const heads = clusterOf([71, 72], StemDirection.Down);
      expect(heads[1].x).toBe(50);
      expect(heads[0].x).toBeLessThan(50);
    });

    it('puts the top note of a three-note cluster in normal position, stem down', () => {
      // B4 C5 D5. Counting from the stem end: top normal, next left, next normal.
      const heads = clusterOf([71, 72, 74], StemDirection.Down);
      expect(heads[2].x).toBe(50);
      expect(heads[1].x).toBeLessThan(50);
      expect(heads[0].x).toBe(50);
    });

    it('puts the bottom note of a three-note cluster in normal position, stem up', () => {
      const heads = clusterOf([71, 72, 74], StemDirection.Up);
      expect(heads[0].x).toBe(50);
      expect(heads[1].x).toBeGreaterThan(50);
      expect(heads[2].x).toBe(50);
    });

    it('never leaves a displaced head on the far side of the stem', () => {
      // Whichever way the stem points, the outermost note of the cluster is the one that
      // stays on the stem.
      for (const size of [2, 3, 4, 5]) {
        const midis = Array.from({ length: size }, (_, i) => 71 + i * 2);
        expect(clusterOf(midis, StemDirection.Up)[0].x).toBe(50);
        expect(clusterOf(midis, StemDirection.Down)[size - 1].x).toBe(50);
      }
    });
  });

  /**
   * Accidentals belong to the left of the whole chord. Measuring them from the note group's
   * origin left a head displaced by a second sitting on top of its own accidental.
   */
  describe('accidental placement in a cluster', () => {
    it('clears a notehead displaced across the stem', () => {
      const noteSet = new NoteSet([
        new Note(Duration.Quarter, new Pitch(70), false, 0, Accidental.Flat),
        new Note(Duration.Quarter, new Pitch(72), false, 0, Accidental.Sharp),
      ]);
      const layout = calculateNoteLayout({
        noteSet,
        x: 50,
        staffY,
        staffLineSpacing: ls,
        clef: Clef.Treble,
        forcedStemDirection: StemDirection.Down,
      });

      const leftmostHead = Math.min(...layout.noteheadLayouts.map((h) => h.x));

      for (const head of layout.noteheadLayouts) {
        expect(head.accidentalX).toBeDefined();
        expect(head.accidentalX!).toBeLessThan(leftmostHead);
      }
    });
  });

  describe('a rest the file placed with default-y', () => {
    const restAt = (defaultY: number, lineCount = 5, duration = Duration.Eighth) =>
      calculateNoteLayout({
        noteSet: new NoteSet([
          Note.fromJSON({ duration, isRest: true, restDisplay: { defaultY } }),
        ]),
        x: 50,
        staffY,
        staffLineSpacing: ls,
        clef: Clef.Treble,
        lineCount,
      });

    it('measures default-y from the top line, not the middle', () => {
      // MuseScore writes a rest on the middle line of five as -20.
      expect(restAt(-20).stemTopY).toBe(staffY);
      expect(restAt(0).stemTopY).toBe(staffY - 2 * ls);
      expect(restAt(10).stemTopY).toBe(staffY - 3 * ls);
    });

    it('measures from the only line of a one-line staff', () => {
      expect(restAt(0, 1).stemTopY).toBe(staffY);
    });

    it('ignores a default-y that would set the rest far off its own staff', () => {
      // Measured from the top of the system: a horn under a flute, a piano under both.
      const plain = restAt(-20).stemTopY;
      expect(restAt(-89.61, 5, Duration.Eighth).stemTopY).toBe(plain);
      expect(restAt(-252.8, 5, Duration.Eighth).stemTopY).toBe(plain);
      expect(restAt(-179.22, 1, Duration.Eighth).stemTopY).toBe(staffY);
    });

    it('still takes a rest placed above or below the staff in reach of it', () => {
      expect(restAt(30).stemTopY).toBe(staffY - 5 * ls);
      expect(restAt(-70).stemTopY).toBe(staffY + 5 * ls);
    });
  });
});
