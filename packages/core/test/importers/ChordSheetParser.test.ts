import { describe, expect, it } from 'vitest';

import {
  collectChords,
  isChordLine,
  parseChordSheet,
} from '../../src/importers/ChordSheetParser.js';

describe('isChordLine', () => {
  it('accepts a line of nothing but chords', () => {
    expect(isChordLine('Am      C      D')).toBe(true);
    expect(isChordLine('G/B  Dsus4')).toBe(true);
    expect(isChordLine('| Am | C |')).toBe(true);
  });

  it('rejects lyrics', () => {
    expect(isChordLine('There is a house in New Orleans')).toBe(false);
    expect(isChordLine('')).toBe(false);
  });

  it('rejects a lyric line that happens to start with a note letter', () => {
    // "A" alone is a chord, but the rest of the sentence is not.
    expect(isChordLine('A house in the sun')).toBe(false);
  });
});

describe('ChordPro', () => {
  const source = `{title: House of the Rising Sun}
{artist: Traditional}
{key: Am}
{capo: 2}

{start_of_verse}
[Am]There is a [C]house in [D]New Or-[F]leans
[Am]They call the [C]Rising [E7]Sun
{end_of_verse}`;

  it('reads the metadata', () => {
    const sheet = parseChordSheet(source);
    expect(sheet.title).toBe('House of the Rising Sun');
    expect(sheet.artist).toBe('Traditional');
    expect(sheet.key).toBe('Am');
    expect(sheet.capo).toBe(2);
  });

  it('splits lyrics at each chord', () => {
    const sheet = parseChordSheet(source);
    const first = sheet.sections[0].lines[0];
    expect(first.pairs.map((p) => p.chord)).toEqual(['Am', 'C', 'D', 'F']);
    expect(first.pairs[0].text).toBe('There is a ');
    expect(first.pairs[1].text).toBe('house in ');
  });

  it('labels the section', () => {
    const sheet = parseChordSheet(source);
    expect(sheet.sections[0].kind).toBe('verse');
    expect(sheet.sections[0].lines).toHaveLength(2);
  });

  it('treats [*text] as an annotation, not a chord', () => {
    const sheet = parseChordSheet('[*softly][Am]Hello');
    const chords = sheet.sections[0].lines[0].pairs.map((p) => p.chord).filter(Boolean);
    expect(chords).toEqual(['Am']);
  });
});

describe('chords over lyrics', () => {
  const source = `[Verse 1]
Am      C       D        F
There is a house in New Orleans

Am       C      E7
They call the Rising Sun`;

  it('pairs each chord with the syllable under it', () => {
    const sheet = parseChordSheet(source);
    const line = sheet.sections[0].lines[0];
    expect(line.pairs.map((p) => p.chord)).toEqual(['Am', 'C', 'D', 'F']);
    expect(line.pairs.map((p) => p.text.trim())).toEqual([
      'There is',
      'a house',
      'in New',
      'Orleans',
    ]);
  });

  it('never cuts a word in half', () => {
    const sheet = parseChordSheet(source);
    const rejoined = sheet.sections[0].lines[0].pairs.map((p) => p.text).join('');
    expect(rejoined).toBe('There is a house in New Orleans');
    for (const pair of sheet.sections[0].lines[0].pairs) {
      expect(pair.text.trim()).toMatch(/^(\S+(\s\S+)*)?$/);
    }
  });

  it('reads the section header', () => {
    const sheet = parseChordSheet(source);
    expect(sheet.sections[0].label).toBe('Verse 1');
    expect(sheet.sections[0].kind).toBe('verse');
  });

  it('separates blocks on a blank line', () => {
    const sheet = parseChordSheet(source);
    expect(sheet.sections).toHaveLength(2);
  });

  it('keeps a chord-only line as an instrumental', () => {
    const sheet = parseChordSheet('Am  C  D\n\nSome words');
    expect(sheet.sections[0].lines[0].isChordOnly).toBe(true);
    expect(sheet.sections[0].lines[0].pairs.map((p) => p.chord)).toEqual(['Am', 'C', 'D']);
  });

  it('keeps lyrics sung before the first chord', () => {
    const sheet = parseChordSheet('        C\nThere is a house');
    const texts = sheet.sections[0].lines[0].pairs.map((p) => p.text.trim());
    expect(texts[0]).toBe('There is');
    expect(texts[1]).toBe('a house');
  });

  it('keeps both chords when two land on the same word', () => {
    const sheet = parseChordSheet('Am C\nHello');
    const chords = sheet.sections[0].lines[0].pairs.map((p) => p.chord);
    expect(chords).toEqual(['Am C']);
  });

  it('handles a lyric line with no chords above it', () => {
    const sheet = parseChordSheet('Just a spoken line');
    expect(sheet.sections[0].lines[0].pairs).toEqual([{ text: 'Just a spoken line' }]);
  });
});

describe('collectChords', () => {
  it('lists each chord once, in order of first use', () => {
    const sheet = parseChordSheet('[Am]a [C]b [Am]c [G]d');
    expect(collectChords(sheet)).toEqual(['Am', 'C', 'G']);
  });
});

describe('sheets that are not in English', () => {
  it('reads a solfege sheet', () => {
    const sheet = parseChordSheet(['SOLm        DOm', 'aaa bbb ccc ddd'].join('\n'));
    expect(sheet.naming).toBe('latin');
    expect(sheet.sections[0].lines[0].pairs.map((p) => p.chord)).toEqual(['Gm', 'Cm']);
  });

  it('maps localized section names onto the same kinds', () => {
    const sheet = parseChordSheet(
      ['[Tornada]', 'Am', 'aaa', '', '[Estrofa 2]', 'C', 'bbb'].join('\n'),
    );
    expect(sheet.sections.map((s) => s.kind)).toEqual(['chorus', 'verse']);
    expect(sheet.sections[0].label).toBe('Tornada');
  });

  it('takes a capo out of the prose and keeps it out of the lyrics', () => {
    const sheet = parseChordSheet(
      ['CONSEJO: pon la cejilla en el 2o traste.', 'Am', 'aaa'].join('\n'),
    );
    expect(sheet.capoHint).toBe(2);
    const text = sheet.sections.flatMap((s) => s.lines).flatMap((l) => l.pairs.map((p) => p.text));
    expect(text.join(' ')).not.toContain('cejilla');
  });

  it('keeps a ChordPro capo directive as the arrangement, not a hint', () => {
    const sheet = parseChordSheet('{capo: 2}\n[Am]aaa');
    expect(sheet.capo).toBe(2);
    expect(sheet.capoHint).toBeUndefined();
  });

  it('converts solfege inside ChordPro brackets', () => {
    const sheet = parseChordSheet('[SOLm]aaa [RE#]bbb');
    expect(sheet.sections[0].lines[0].pairs.map((p) => p.chord)).toEqual(['Gm', 'D#']);
  });
});

describe('markup hints from the page', () => {
  it('reads a marked-up line as chords even when it carries a stray word', () => {
    const source = ['Am    C    (2x)', 'aaa bbb ccc ddd'].join('\n');
    const plain = parseChordSheet(source);
    // Without the hint the line is prose: "(2x)" is not a chord.
    expect(plain.sections[0].lines[0].pairs[0].chord).toBeUndefined();

    const hinted = parseChordSheet(source, { chordLineIndices: [0] });
    expect(hinted.sections[0].lines[0].pairs.map((p) => p.chord)).toEqual(['Am', 'C']);
  });

  it('does not pair two marked chord lines with each other', () => {
    const source = ['Am   C', 'F    G', 'aaa bbb'].join('\n');
    const sheet = parseChordSheet(source, { chordLineIndices: [0, 1] });
    expect(sheet.sections[0].lines[0].isChordOnly).toBe(true);
    expect(sheet.sections[0].lines[1].pairs.map((p) => p.chord)).toEqual(['F', 'G']);
  });
});
