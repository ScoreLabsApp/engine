import { describe, expect, it } from 'vitest';

import {
  chordSymbolFromInput,
  chordSymbolLabel,
  chordTokenFromAnglo,
  chordTokenToAnglo,
  detectNoteNaming,
  normalizeChordNames,
} from '../../src/models/NoteNaming.js';

describe('chordTokenToAnglo', () => {
  it('converts latin roots', () => {
    expect(chordTokenToAnglo('DO', 'latin')).toBe('C');
    expect(chordTokenToAnglo('SOLm', 'latin')).toBe('Gm');
    expect(chordTokenToAnglo('RE#', 'latin')).toBe('D#');
    expect(chordTokenToAnglo('LA#', 'latin')).toBe('A#');
    expect(chordTokenToAnglo('SIb7', 'latin')).toBe('Bb7');
    expect(chordTokenToAnglo('FAmaj7', 'latin')).toBe('Fmaj7');
  });

  it('matches SOL before SI and DO before RE', () => {
    expect(chordTokenToAnglo('SOL', 'latin')).toBe('G');
    expect(chordTokenToAnglo('SI', 'latin')).toBe('B');
  });

  it('converts both sides of a slash chord', () => {
    expect(chordTokenToAnglo('SOL/SI', 'latin')).toBe('G/B');
    expect(chordTokenToAnglo('DO/MI', 'latin')).toBe('C/E');
  });

  it('keeps the decoration a chord line writes around a chord', () => {
    expect(chordTokenToAnglo('(LAm)', 'latin')).toBe('(Am)');
    expect(chordTokenToAnglo('|DO|', 'latin')).toBe('|C|');
  });

  it('refuses lowercase roots, which are ordinary words', () => {
    expect(chordTokenToAnglo('la', 'latin')).toBeNull();
    expect(chordTokenToAnglo('mi', 'latin')).toBeNull();
    expect(chordTokenToAnglo('sol', 'latin')).toBeNull();
  });

  it('reads German B as B flat and H as B', () => {
    expect(chordTokenToAnglo('H', 'german')).toBe('B');
    expect(chordTokenToAnglo('Hm', 'german')).toBe('Bm');
    expect(chordTokenToAnglo('B', 'german')).toBe('Bb');
    expect(chordTokenToAnglo('Cis', 'german')).toBe('C#');
    expect(chordTokenToAnglo('Es', 'german')).toBe('Eb');
  });

  it('leaves an already-anglo German flat alone', () => {
    expect(chordTokenToAnglo('Bb', 'german')).toBe('Bb');
  });

  it('rejects anything that is not a chord', () => {
    expect(chordTokenToAnglo('SOLDAT', 'latin')).toBeNull();
    expect(chordTokenToAnglo('Chorus', 'anglo')).toBeNull();
  });
});

describe('detectNoteNaming', () => {
  it('detects latin from full chord lines', () => {
    const sheet = ['SOLm  DOm   FA', 'aaa bbb ccc ddd', 'RE#      LA#', 'eee fff ggg'].join('\n');
    expect(detectNoteNaming(sheet)).toBe('latin');
  });

  it('stays anglo for an anglo sheet', () => {
    const sheet = ['Am      C     D', 'aaa bbb ccc ddd', 'F       G', 'eee fff ggg'].join('\n');
    expect(detectNoteNaming(sheet)).toBe('anglo');
  });

  it('is not fooled by lyrics that contain solfege words', () => {
    // Lowercase "la mi re" is sung, not played.
    const sheet = ['Am      C', 'la mi re la mi re', 'F       G', 'la la la mi'].join('\n');
    expect(detectNoteNaming(sheet)).toBe('anglo');
  });

  it('needs a root with no anglo reading before calling a sheet German', () => {
    const ambiguous = ['C  Am  F  G', 'aaa bbb ccc'].join('\n');
    expect(detectNoteNaming(ambiguous)).toBe('anglo');

    const german = ['C  Am  H  G', 'aaa bbb ccc', 'Es  As  H7', 'ddd eee'].join('\n');
    expect(detectNoteNaming(german)).toBe('german');
  });
});

describe('normalizeChordNames', () => {
  it('keeps every chord in its original column', () => {
    const line = 'SOLm      DOm        FA';
    const { text } = normalizeChordNames(line + '\naaa bbb ccc ddd eee', { naming: 'latin' });
    const [chords] = text.split('\n');

    expect(chords.indexOf('Gm')).toBe(line.indexOf('SOLm'));
    expect(chords.indexOf('Cm')).toBe(line.indexOf('DOm'));
    expect(chords.indexOf('F')).toBe(line.indexOf('FA'));
    expect(chords.length).toBe(line.length);
  });

  it('leaves lyric lines untouched', () => {
    const sheet = ['SOLm   DOm', 'la mi re sol fa'].join('\n');
    const { text } = normalizeChordNames(sheet, { naming: 'latin' });
    expect(text.split('\n')[1]).toBe('la mi re sol fa');
  });

  it('converts a line the page marked up as chords even when the heuristic misses it', () => {
    const sheet = ['SOLm  DOm  (2x lentament)', 'aaa bbb'].join('\n');
    const plain = normalizeChordNames(sheet, { naming: 'latin' });
    expect(plain.text.split('\n')[0]).toContain('SOLm');

    const hinted = normalizeChordNames(sheet, { naming: 'latin', chordLineIndices: [0] });
    expect(hinted.text.split('\n')[0]).toContain('Gm');
    expect(hinted.text.split('\n')[0]).toContain('lentament');
  });

  it('detects the system when none is given', () => {
    const sheet = ['SOLm  DOm  FA', 'aaa bbb ccc'].join('\n');
    const { naming, text } = normalizeChordNames(sheet);
    expect(naming).toBe('latin');
    expect(text.split('\n')[0]).toContain('Gm');
  });

  it('passes an anglo sheet through unchanged', () => {
    const sheet = ['Am   C   G', 'aaa bbb ccc'].join('\n');
    expect(normalizeChordNames(sheet).text).toBe(sheet);
  });
});

describe('chordTokenFromAnglo', () => {
  it('writes chords back in the source system', () => {
    expect(chordTokenFromAnglo('Gm', 'latin')).toBe('SOLm');
    expect(chordTokenFromAnglo('D#', 'latin')).toBe('RE#');
    expect(chordTokenFromAnglo('G/B', 'latin')).toBe('SOL/SI');
    expect(chordTokenFromAnglo('B', 'german')).toBe('H');
    expect(chordTokenFromAnglo('Am', 'anglo')).toBe('Am');
  });
});

describe('chord symbols in the reader’s naming', () => {
  it('labels stored chords in solfege and leaves letters alone otherwise', () => {
    expect(chordSymbolLabel('Bbm7/F', 'solfege')).toBe('Si♭m7/Fa');
    expect(chordSymbolLabel('G', 'solfege')).toBe('Sol');
    expect(chordSymbolLabel('Bbm7/F', 'alphabetical')).toBe('Bbm7/F');
    expect(chordSymbolLabel('N.C.', 'solfege')).toBe('N.C.');
  });

  it('stores what a solfege reader typed in letter names', () => {
    expect(chordSymbolFromInput('Solm7', 'solfege')).toBe('Gm7');
    expect(chordSymbolFromInput('Si♭m7/Fa', 'solfege')).toBe('Bbm7/F');
    // Letter spellings still mean what they say.
    expect(chordSymbolFromInput('Bb7', 'solfege')).toBe('Bb7');
    expect(chordSymbolFromInput('Dm', 'solfege')).toBe('Dm');
    expect(chordSymbolFromInput('Solm7', 'alphabetical')).toBe('Solm7');
  });

  it('round-trips a label back to the stored chord', () => {
    for (const chord of ['C', 'F#m', 'Ebmaj7', 'G7/B', 'Absus4']) {
      expect(chordSymbolFromInput(chordSymbolLabel(chord, 'solfege'), 'solfege')).toBe(chord);
    }
  });
});
