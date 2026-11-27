import { Clef, Duration, Measure, Note, NoteSet, Pitch } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { collectSpacingSegments } from '../../layouts/MeasureLayout';

const note = (d: Duration, midi: number) => new NoteSet([new Note(d, new Pitch(midi))]);

describe('Optical Horizontal Spacing (OPT-1, Behind Bars pp. 42–49)', () => {
  it('allocates wider horizontal spacing between consecutive multi-ledger-line notes so ledger lines never fuse', () => {
    const inStaffMeasure = new Measure([
      [
        note(Duration.Sixteenth, 67), // G4 (in staff)
        note(Duration.Sixteenth, 69), // A4 (in staff)
      ],
    ]);
    const highLedgerMeasure = new Measure([
      [
        note(Duration.Sixteenth, 84), // C6 (2 ledger lines above treble staff)
        note(Duration.Sixteenth, 86), // D6 (2 ledger lines above treble staff)
      ],
    ]);

    const inStaffSegs = collectSpacingSegments(inStaffMeasure, DEFAULT_LAYOUT_CONFIG, Clef.Treble);
    const ledgerSegs = collectSpacingSegments(
      highLedgerMeasure,
      DEFAULT_LAYOUT_CONFIG,
      Clef.Treble,
    );

    expect(ledgerSegs[0].minWidth).toBeGreaterThan(inStaffSegs[0].minWidth);
    expect(ledgerSegs[0].floor!).toBeGreaterThan(inStaffSegs[0].floor!);
  });

  it('allocates optical stem-facing clearance when an up-stem note is followed by a down-stem note', () => {
    // Up-stem (G4, pos -2) followed by Down-stem (C5, pos +1): stems face each other across the gap
    const facingStems = new Measure([[note(Duration.Eighth, 67), note(Duration.Eighth, 72)]]);
    // Down-stem (C5, pos +1) followed by Up-stem (G4, pos -2): stems are on outer edges of heads
    const divergingStems = new Measure([[note(Duration.Eighth, 72), note(Duration.Eighth, 67)]]);

    const facingSegs = collectSpacingSegments(facingStems, DEFAULT_LAYOUT_CONFIG, Clef.Treble);
    const divergingSegs = collectSpacingSegments(
      divergingStems,
      DEFAULT_LAYOUT_CONFIG,
      Clef.Treble,
    );

    expect(facingSegs[0].minWidth).toBeGreaterThan(divergingSegs[0].minWidth);
  });
});
