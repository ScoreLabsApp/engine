import { describe, expect, it } from 'vitest';

import { Score } from '../../src/models/Score.js';
import { transposedKeyFifths } from '../../src/types/KeySignature.js';
import { sanitizeStoredLayoutConfig } from '../../src/types/LayoutConfig.js';
import {
  enharmonicPitchClassName,
  majorKeyTonicName,
  midiNoteName,
  parseNoteNameStyle,
  pitchClassName,
  spelledNoteName,
  stepName,
} from '../../src/types/NoteNameStyle.js';

describe('parseNoteNameStyle', () => {
  it('reads solfege, and anything else — including the old "none" — as letters', () => {
    expect(parseNoteNameStyle('solfege')).toBe('solfege');
    expect(parseNoteNameStyle('alphabetical')).toBe('alphabetical');
    expect(parseNoteNameStyle('none')).toBe('alphabetical');
    expect(parseNoteNameStyle(undefined)).toBe('alphabetical');
    expect(parseNoteNameStyle(null)).toBe('alphabetical');
  });
});

describe('note names', () => {
  it('names diatonic steps in both styles', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((s) => stepName(s, 'alphabetical')).join(' ')).toBe(
      'C D E F G A B',
    );
    expect([0, 1, 2, 3, 4, 5, 6].map((s) => stepName(s, 'solfege')).join(' ')).toBe(
      'Do Re Mi Fa Sol La Si',
    );
  });

  it('spells accidentals with the music symbols', () => {
    expect(spelledNoteName(3, 1, 'solfege')).toBe('Fa♯');
    expect(spelledNoteName(6, -1, 'alphabetical')).toBe('B♭');
    expect(spelledNoteName(0, 2, 'alphabetical')).toBe('C𝄪');
  });

  it('names pitch classes and MIDI notes, sharps unless flats are asked for', () => {
    expect(pitchClassName(1, 'alphabetical')).toBe('C♯');
    expect(pitchClassName(1, 'solfege', true)).toBe('Re♭');
    expect(midiNoteName(60, 'alphabetical')).toBe('C4');
    expect(midiNoteName(69, 'solfege')).toBe('La4');
    expect(midiNoteName(21, 'alphabetical')).toBe('A0');
    expect(enharmonicPitchClassName(10, 'solfege')).toBe('La♯/Si♭');
    expect(enharmonicPitchClassName(0, 'solfege')).toBe('Do');
  });
});

describe('majorKeyTonicName', () => {
  it("spells every key's tonic the way its signature does", () => {
    const tonics = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7].map((f) =>
      majorKeyTonicName(f, 'alphabetical'),
    );
    expect(tonics.join(' ')).toBe('C♭ G♭ D♭ A♭ E♭ B♭ F C G D A E B F♯ C♯');
  });

  it('reads Do major rather than C major for a solfege reader', () => {
    expect(majorKeyTonicName(0, 'solfege')).toBe('Do');
    expect(majorKeyTonicName(-2, 'solfege')).toBe('Si♭');
    expect(majorKeyTonicName(6, 'solfege')).toBe('Fa♯');
  });
});

describe('transposedKeyFifths', () => {
  it('lands where Score.transpose does', () => {
    expect(transposedKeyFifths(0, 7)).toBe(1); // C → G
    expect(transposedKeyFifths(0, 2)).toBe(2); // C → D
    expect(transposedKeyFifths(0, -2)).toBe(-2); // C → B♭
    expect(transposedKeyFifths(5, 1)).toBe(0); // B → C, not B♯
  });
});

describe('sanitizeStoredLayoutConfig', () => {
  it('keeps names visible for a score saved with the old three-way setting', () => {
    expect(sanitizeStoredLayoutConfig({ noteNameMode: 'solfege' } as never)).toEqual({
      noteNamePlacement: 'notehead',
    });
    expect(sanitizeStoredLayoutConfig({ noteNameMode: 'alphabetical' } as never)).toEqual({
      noteNamePlacement: 'notehead',
    });
    expect(sanitizeStoredLayoutConfig({ noteNameMode: 'none' } as never)).toEqual({
      noteNamePlacement: 'none',
    });
  });

  it('never stores the reader’s naming style in a score', () => {
    const score = new Score('', '', { fifths: 0 }, []).withLayoutConfig({
      noteNamePlacement: 'below',
      noteNameStyle: 'solfege',
    });
    expect(score.layoutConfig).toEqual({ noteNamePlacement: 'below' });
    expect('noteNameStyle' in score.toJSON().layout!).toBe(false);
  });

  it('migrates on load', () => {
    const json = new Score('', '', { fifths: 0 }, []).toJSON();
    const loaded = Score.fromJSON({
      ...json,
      layout: { noteNameMode: 'solfege' } as never,
    });
    expect(loaded.layoutConfig).toEqual({ noteNamePlacement: 'notehead' });
  });

  it('leaves a clean config as the same object', () => {
    const config = { noteNamePlacement: 'above' as const };
    expect(sanitizeStoredLayoutConfig(config)).toBe(config);
  });
});
