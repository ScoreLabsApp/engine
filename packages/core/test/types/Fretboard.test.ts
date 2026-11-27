import { describe, expect, it } from 'vitest';

import {
  STANDARD_GUITAR_CHORD_DIAGRAMS,
  defaultFretboardDiagramForChord,
} from '../../src/types/Fretboard.js';

describe('Fretboard chord diagrams', () => {
  it('validates all standard presets have 6 strings and valid dot coordinates', () => {
    const names = Object.keys(STANDARD_GUITAR_CHORD_DIAGRAMS);
    expect(names.length).toBeGreaterThanOrEqual(15);

    for (const name of names) {
      const diagram = STANDARD_GUITAR_CHORD_DIAGRAMS[name];
      expect(diagram.strings).toBe(6);
      expect(diagram.frets).toBeGreaterThanOrEqual(4);
      for (const dot of diagram.dots) {
        expect(dot.string).toBeGreaterThanOrEqual(1);
        expect(dot.string).toBeLessThanOrEqual(6);
        expect(dot.fret).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('returns deep clones for exact chords, slash chords, and unknown fallbacks', () => {
    const c = defaultFretboardDiagramForChord('C');
    const cSlash = defaultFretboardDiagramForChord('C/G');
    const cmaj = defaultFretboardDiagramForChord('Cmaj');
    const unknown = defaultFretboardDiagramForChord('Zdim9');

    expect(cSlash).toEqual(c);
    expect(cmaj).toEqual(c);
    expect(unknown).toEqual(c);

    // Mutating returned diagram must not mutate the shared preset
    c.dots[0].fret = 99;
    expect(STANDARD_GUITAR_CHORD_DIAGRAMS.C.dots[0].fret).not.toBe(99);
  });
});
