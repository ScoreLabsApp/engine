import {
  Accidental,
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Note,
  NoteheadShape,
  Pitch,
  StemDirection,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import {
  ACCIDENTAL_CHORD_CLEARANCE,
  calculateNoteLayout,
  packAccidentalColumns,
} from '../../layouts/NoteLayout';
import { NoteSet } from '../../models/NoteSet';
import { noteheadExtents } from '../../rendering/glyphs/NoteGlyphs';
import { ENGRAVING_DEFAULTS } from '../../rendering/glyphs/engravingDefaults';

/**
 * The columns a chord's accidentals are set in, and how far apart.
 *
 * The signs are centred on the column offsets, so two neighbouring columns have to stand half of
 * each sign's width apart. Stepping only the second sign's width left Liszt's sharp and natural,
 * a sixth apart in two voices, a tenth of a space inside one another.
 */
describe('accidental columns', () => {
  const item = (midi: number, staffPosition: number, sign: Accidental) => ({
    staffPosition,
    note: new Note(Duration.Quarter, new Pitch(midi)),
    resolvedAccidental: sign,
  });

  it('sets a sharp and a natural a sixth apart in two columns, clear of each other', () => {
    const sharp = item(73, 1, Accidental.Sharp);
    const natural = item(64, -4, Accidental.Natural);
    const { columnOf, columnOffsets } = packAccidentalColumns([sharp, natural]);

    const [first, second] = [columnOf.get(sharp)!, columnOf.get(natural)!];
    expect(first).not.toBe(second);

    // The inner column's sign, the outer one's, and the step between their centres.
    const inner = columnOffsets[Math.min(first, second)];
    const step = columnOffsets[Math.max(first, second)] - inner;
    const onlyNatural = packAccidentalColumns([natural]).columnOffsets[0];
    const onlySharp = packAccidentalColumns([sharp]).columnOffsets[0];

    expect(step).toBeGreaterThanOrEqual((onlyNatural + onlySharp) / 2 - 1e-9);
  });

  it('gives a natural and a sharp the same clear air before the notehead and downward stem', () => {
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    const x = 100;

    const layoutFor = (midi: number, acc: Accidental) => {
      const note = new Note(Duration.Eighth, new Pitch(midi)).withAccidental(acc);
      return calculateNoteLayout({
        noteSet: new NoteSet([note]),
        x,
        staffY: 100,
        staffLineSpacing: ls,
        clef: Clef.Treble,
        stemXOffset: DEFAULT_LAYOUT_CONFIG.stemXOffset,
        forcedStemDirection: StemDirection.Down,
      });
    };

    // G5 (no ledger line, stem down): compare sharp and natural right edges against notehead left.
    const sharpLayout = layoutFor(79, Accidental.Sharp);
    const naturalLayout = layoutFor(79, Accidental.Natural);

    const sharpHalfWidth =
      packAccidentalColumns([item(79, 5, Accidental.Sharp)]).columnOffsets[0] * ls;
    const naturalHalfWidth =
      packAccidentalColumns([item(79, 5, Accidental.Natural)]).columnOffsets[0] * ls;

    const headLeft = x + noteheadExtents(Duration.Eighth, NoteheadShape.Normal, ls).left;
    const stemLeft = sharpLayout.stemX - (DEFAULT_LAYOUT_CONFIG.stemWidth * ls) / 2;

    const sharpRight = sharpLayout.noteheadLayouts[0].accidentalX! + sharpHalfWidth;
    const naturalRight = naturalLayout.noteheadLayouts[0].accidentalX! + naturalHalfWidth;

    expect(headLeft - naturalRight).toBeCloseTo(ACCIDENTAL_CHORD_CLEARANCE * ls, 5);
    expect(headLeft - sharpRight).toBeCloseTo(ACCIDENTAL_CHORD_CLEARANCE * ls, 5);
    expect(naturalRight).toBeLessThan(stemLeft);
  });

  it('keeps a natural on a ledger-line note clear of the ledger line and downward stem', () => {
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;
    const x = 100;
    // A5 sits on the first ledger line above the treble staff (staffPosition = 6), stem down.
    const note = new Note(Duration.Eighth, new Pitch(81)).withAccidental(Accidental.Natural);
    const layout = calculateNoteLayout({
      noteSet: new NoteSet([note]),
      x,
      staffY: 100,
      staffLineSpacing: ls,
      clef: Clef.Treble,
      stemXOffset: DEFAULT_LAYOUT_CONFIG.stemXOffset,
      forcedStemDirection: StemDirection.Down,
    });

    const naturalHalfWidth =
      packAccidentalColumns([item(81, 6, Accidental.Natural)]).columnOffsets[0] * ls;
    const naturalRight = layout.noteheadLayouts[0].accidentalX! + naturalHalfWidth;
    const headLeft = x + noteheadExtents(Duration.Eighth, NoteheadShape.Normal, ls).left;
    const ledgerLeft = headLeft - ENGRAVING_DEFAULTS.legerLineExtension * ls;

    expect(naturalRight).toBeLessThan(ledgerLeft);
  });
});
