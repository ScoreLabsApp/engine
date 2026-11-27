import { describe, expect, it } from 'vitest';

import {
  chordPitchClasses,
  parseChordSymbol,
  transposeChordSymbol,
} from '../../src/models/ChordSymbol.js';

describe('parseChordSymbol', () => {
  it('reads a bare major triad', () => {
    const chord = parseChordSymbol('C')!;
    expect(chord.step).toBe(0);
    expect(chord.alter).toBe(0);
    expect(chord.kind).toBe('major');
  });

  it('reads minor, seventh and minor-seventh', () => {
    expect(parseChordSymbol('Am')!.kind).toBe('minor');
    expect(parseChordSymbol('G7')!.kind).toBe('dominant');
    expect(parseChordSymbol('Dm7')!.kind).toBe('minor-seventh');
  });

  it('prefers the longer quality when suffixes overlap', () => {
    // "maj7" must win over "m"/"7", and "m7b5" over "m7".
    expect(parseChordSymbol('Cmaj7')!.kind).toBe('major-seventh');
    expect(parseChordSymbol('Bm7b5')!.kind).toBe('half-diminished');
    expect(parseChordSymbol('Csus4')!.kind).toBe('suspended-fourth');
  });

  it('reads accidentals in the root', () => {
    const sharp = parseChordSymbol('F#m')!;
    expect(sharp.alter).toBe(1);
    expect(sharp.kind).toBe('minor');

    const flat = parseChordSymbol('Bb')!;
    expect(flat.alter).toBe(-1);
  });

  it('reads slash chords', () => {
    const chord = parseChordSymbol('G/B')!;
    expect(chord.kind).toBe('major');
    expect(chord.bass).toEqual({ step: 6, alter: 0 });
  });

  it('returns null for things that are not chords', () => {
    expect(parseChordSymbol('')).toBeNull();
    expect(parseChordSymbol(undefined)).toBeNull();
    expect(parseChordSymbol('Verse 1')).toBeNull();
    expect(parseChordSymbol('N.C.')).toBeNull();
  });

  it('does not mistake ordinary words that start with a note letter', () => {
    // These all begin with A-G and would otherwise fall through to the bare-major entry,
    // turning section headings and lyrics into chords.
    for (const word of ['Chorus', 'Dear', 'Face', 'Gone', 'Every', 'Bridge', 'And', 'Girl']) {
      expect(parseChordSymbol(word)).toBeNull();
    }
  });

  it('still accepts real chords with extensions after the quality', () => {
    expect(parseChordSymbol('C7sus4')).not.toBeNull();
    expect(parseChordSymbol('Cadd9')).not.toBeNull();
    expect(parseChordSymbol('C7b9')).not.toBeNull();
    expect(parseChordSymbol('Am7')).not.toBeNull();
    expect(parseChordSymbol('F#m7b5')).not.toBeNull();
    expect(parseChordSymbol('C(9)')).not.toBeNull();
  });
});

describe('chordPitchClasses', () => {
  it('spells a major triad', () => {
    expect(chordPitchClasses(parseChordSymbol('C')!)).toEqual([0, 4, 7]);
  });

  it('spells a minor seventh', () => {
    expect(chordPitchClasses(parseChordSymbol('Am7')!)).toEqual([9, 0, 4, 7]);
  });

  it('spells a power chord as root and fifth only', () => {
    expect(chordPitchClasses(parseChordSymbol('E5')!)).toEqual([4, 11]);
  });
});

describe('transposeChordSymbol', () => {
  it('moves the root and keeps the quality', () => {
    expect(transposeChordSymbol('C', 2)).toBe('D');
    expect(transposeChordSymbol('Am', 3)).toBe('Cm');
    expect(transposeChordSymbol('G7', 5)).toBe('C7');
  });

  it('transposes the bass of a slash chord too', () => {
    expect(transposeChordSymbol('G/B', 2)).toBe('A/C#');
  });

  it('can spell with flats', () => {
    expect(transposeChordSymbol('C', 1, true)).toBe('Db');
    expect(transposeChordSymbol('C', 1, false)).toBe('C#');
  });

  it('wraps around the octave', () => {
    expect(transposeChordSymbol('B', 1)).toBe('C');
  });

  it('leaves non-chords alone', () => {
    expect(transposeChordSymbol('N.C.', 2)).toBe('N.C.');
  });
});
