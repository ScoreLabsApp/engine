import { describe, expect, it } from 'vitest';

import { chordSymbolDisplay } from '../../rendering/NoteRenderer';

/** Chord symbols print their accidentals as signs: Brahms's lullaby printed "Eb" and "Bb7". */
describe('chord symbol display', () => {
  it.each([
    ['Eb', 'E♭'],
    ['Bb7', 'B♭7'],
    ['F#m7(b5)', 'F♯m7(♭5)'],
    ['Ab/Eb', 'A♭/E♭'],
    ['Cmaj7#11', 'Cmaj7♯11'],
    ['E7b9', 'E7♭9'],
    ['C', 'C'],
    ['Dsus4', 'Dsus4'],
    ['Abdim', 'A♭dim'],
  ])('%s is printed %s', (written, printed) => {
    expect(chordSymbolDisplay(written)).toBe(printed);
  });
});
