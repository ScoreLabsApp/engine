import { Clef, Duration, Measure, Note, NoteSet, Pitch, StemDirection } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig } from '../../layouts/LayoutConfig';
import { calculateMeasureLayout } from '../../layouts/MeasureLayout';

describe('Multi-voice collisions (Behind Bars pp. 49-51)', () => {
  const config = resolveLayoutConfig(DEFAULT_LAYOUT_CONFIG);
  const currentTimeSig = { beats: 4, beatType: 4 };

  it('places higher pitch (stem up) to the right of lower pitch (stem down) for seconds', () => {
    // Voice 0 (Stem Up): G4 (pitch 67)
    // Voice 1 (Stem Down): F4 (pitch 65)
    // Staff positions in Treble clef: G4 is staffPosition 4, F4 is staffPosition 3 (diff = 1)
    const voice0 = [new NoteSet([new Note(Duration.Quarter, new Pitch(67))])];
    const voice1 = [new NoteSet([new Note(Duration.Quarter, new Pitch(65))])];
    const measure = new Measure([voice0, voice1]);

    const layout = calculateMeasureLayout(
      measure,
      0,
      1,
      0,
      200,
      100,
      Clef.Treble,
      currentTimeSig,
      config,
    );

    const nl0 = layout.noteLayouts.find((nl) => nl.voiceIndex === 0)!;
    const nl1 = layout.noteLayouts.find((nl) => nl.voiceIndex === 1)!;

    expect(nl0).toBeDefined();
    expect(nl1).toBeDefined();
    expect(nl0.stemDirection).toBe(StemDirection.Up);
    expect(nl1.stemDirection).toBe(StemDirection.Down);

    // Behind Bars p. 49:
    // "the note with the higher pitch must be placed to the right of the note with the lower pitch.
    // In this way, the stems remain on the outside of the cluster: the lower note has stem down on the left,
    // the higher note has stem up on the right."
    expect(nl0.x).toBeGreaterThan(nl1.x);
    expect(nl0.noteheadLayouts[0].x).toBeGreaterThan(nl1.noteheadLayouts[0].x);
  });

  it('places stem-up note on the left and stem-down note on the right for unisons', () => {
    // Voice 0 (Stem Up): Half note G4 (hollow notehead)
    // Voice 1 (Stem Down): Quarter note G4 (filled notehead)
    // Same pitch (unison), but cannot share notehead due to hollow vs filled
    const voice0 = [new NoteSet([new Note(Duration.Half, new Pitch(67))])];
    const voice1 = [new NoteSet([new Note(Duration.Quarter, new Pitch(67))])];
    const measure = new Measure([voice0, voice1]);

    const layout = calculateMeasureLayout(
      measure,
      0,
      1,
      0,
      200,
      100,
      Clef.Treble,
      currentTimeSig,
      config,
    );

    const nl0 = layout.noteLayouts.find((nl) => nl.voiceIndex === 0)!;
    const nl1 = layout.noteLayouts.find((nl) => nl.voiceIndex === 1)!;

    expect(nl0).toBeDefined();
    expect(nl1).toBeDefined();

    // Behind Bars p. 51:
    // "The note with stem up is placed to the left, and the note with stem down to the right."
    expect(nl0.x).toBeLessThan(nl1.x);
    expect(nl0.noteheadLayouts[0].x).toBeLessThan(nl1.noteheadLayouts[0].x);
  });
});
