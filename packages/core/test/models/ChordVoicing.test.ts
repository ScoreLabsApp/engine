import { describe, expect, it } from 'vitest';

import { chordDiagram, chordTabPositions } from '../../src/models/ChordVoicing.js';
import { STANDARD_GUITAR_TUNING, getTuningPreset } from '../../src/types/Tuning.js';

describe('chordDiagram', () => {
  it('gives the open shapes players actually use', () => {
    const em = chordDiagram('Em')!;
    // Em: strings 4 and 5 at the second fret, everything else open.
    expect(em.dots).toEqual([
      { string: 4, fret: 2 },
      { string: 5, fret: 2 },
    ]);
    expect(em.openStrings).toEqual([1, 2, 3, 6]);
    expect(em.mutedStrings).toEqual([]);
  });

  it('mutes the low E on an open A minor', () => {
    const am = chordDiagram('Am')!;
    expect(am.mutedStrings).toEqual([6]);
    expect(am.openStrings).toEqual([1, 5]);
  });

  it('knows the barre chords too', () => {
    const f = chordDiagram('F')!;
    expect(f.mutedStrings).toEqual([]);
    expect(f.dots).toHaveLength(6);
  });

  it('returns null for things that are not chords', () => {
    expect(chordDiagram('N.C.')).toBeNull();
    expect(chordDiagram('Verse 1')).toBeNull();
  });

  it('finds a shape for a chord outside the table', () => {
    const diagram = chordDiagram('C#m7b5');
    expect(diagram).not.toBeNull();
    expect(diagram!.dots.length + (diagram!.openStrings?.length ?? 0)).toBeGreaterThanOrEqual(3);
  });

  it('uses ukulele shapes for a ukulele tuning', () => {
    const uke = chordDiagram('C', getTuningPreset('ukulele-standard')!)!;
    expect(uke.strings).toBe(4);
    expect(uke.dots).toEqual([{ string: 1, fret: 3 }]);
  });
});

describe('chordTabPositions', () => {
  it('lays an open chord onto the strings', () => {
    const positions = chordTabPositions('Em', STANDARD_GUITAR_TUNING);
    expect(positions).toEqual([
      { string: 1, fret: 0 },
      { string: 2, fret: 0 },
      { string: 3, fret: 0 },
      { string: 4, fret: 2 },
      { string: 5, fret: 2 },
      { string: 6, fret: 0 },
    ]);
  });

  it('skips muted strings', () => {
    const positions = chordTabPositions('Am');
    expect(positions.map((p) => p.string)).not.toContain(6);
  });
});
