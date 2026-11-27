import { describe, expect, it } from 'vitest';

import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import {
  fretToMidi,
  midiToFret,
  midisToChordFrets,
  resolveTuning,
} from '../../src/models/TabPosition.js';
import { Duration } from '../../src/types/Duration.js';
import {
  STANDARD_GUITAR_TUNING,
  getTuningPreset,
  matchTuningPreset,
  noteToMidi,
} from '../../src/types/Tuning.js';

const standard = STANDARD_GUITAR_TUNING;

describe('noteToMidi', () => {
  it('anchors on the usual reference pitches', () => {
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('E2')).toBe(40);
  });

  it('handles accidentals', () => {
    expect(noteToMidi('F#2')).toBe(42);
    expect(noteToMidi('Eb4')).toBe(63);
    expect(noteToMidi('Bb3')).toBe(58);
  });
});

describe('tuning presets', () => {
  it('spells standard guitar tuning high string first', () => {
    expect(standard.strings).toEqual([64, 59, 55, 50, 45, 40]); // E4 B3 G3 D3 A2 E2
  });

  it('drops only the sixth string for Drop D', () => {
    const dropD = getTuningPreset('guitar-drop-d')!;
    expect(dropD.strings.slice(0, 5)).toEqual(standard.strings.slice(0, 5));
    expect(dropD.strings[5]).toBe(standard.strings[5] - 2);
  });

  it('tunes every string down a semitone for Eb', () => {
    const halfDown = getTuningPreset('guitar-half-step-down')!;
    halfDown.strings.forEach((midi, i) => expect(midi).toBe(standard.strings[i] - 1));
  });

  it('keeps the ukulele high G re-entrant', () => {
    const uke = getTuningPreset('ukulele-standard')!;
    // The 4th string sounds above the 3rd — that is the point of re-entrant tuning.
    expect(uke.strings[3]).toBeGreaterThan(uke.strings[2]);
  });

  it('recognises a preset from its pitches', () => {
    expect(matchTuningPreset([...standard.strings])?.id).toBe('guitar-standard');
    expect(matchTuningPreset([1, 2, 3])).toBeUndefined();
  });
});

describe('fretToMidi', () => {
  it('maps open strings to their tuning', () => {
    expect(fretToMidi(standard, 6, 0)).toBe(40); // low E
    expect(fretToMidi(standard, 1, 0)).toBe(64); // high E
  });

  it('adds one semitone per fret', () => {
    expect(fretToMidi(standard, 6, 3)).toBe(43); // G on the low E string
    expect(fretToMidi(standard, 5, 2)).toBe(47); // B on the A string
  });

  it('treats fret 0 as the capoed open string', () => {
    expect(fretToMidi(standard, 6, 0, 2)).toBe(42);
    expect(fretToMidi(standard, 6, 3, 2)).toBe(45);
  });

  it('rejects positions that do not exist', () => {
    expect(fretToMidi(standard, 9, 0)).toBeNull();
    expect(fretToMidi(standard, 6, -1)).toBeNull();
  });
});

describe('midiToFret', () => {
  it('prefers open strings for the tuning pitches', () => {
    expect(midiToFret(standard, 64)).toEqual({ string: 1, fret: 0 });
    expect(midiToFret(standard, 55)).toEqual({ string: 3, fret: 0 });
  });

  it('picks the fingering a player would choose for middle C', () => {
    expect(midiToFret(standard, 60)).toEqual({ string: 2, fret: 1 });
  });

  it('stays near the hand when given a position hint', () => {
    // A4 (69) is string 1 fret 5, string 2 fret 10, or string 3 fret 14.
    expect(midiToFret(standard, 69)).toEqual({ string: 1, fret: 5 });
    expect(midiToFret(standard, 69, { preferredFret: 10 })).toEqual({ string: 2, fret: 10 });
  });

  it('skips strings already used by the rest of a chord', () => {
    const position = midiToFret(standard, 64, { usedStrings: new Set([1]) });
    expect(position).toEqual({ string: 2, fret: 5 });
  });

  it('returns null below the lowest string and above the top fret', () => {
    expect(midiToFret(standard, 30)).toBeNull();
    expect(midiToFret(standard, 120)).toBeNull();
    expect(midiToFret(standard, 64, { maxFret: 0, usedStrings: new Set([1]) })).toBeNull();
  });

  it('respects a capo, refusing notes below it', () => {
    expect(midiToFret(standard, 40, { capo: 2 })).toBeNull();
    expect(midiToFret(standard, 42, { capo: 2 })).toEqual({ string: 6, fret: 0 });
  });
});

describe('midisToChordFrets', () => {
  it('gives an open E minor chord its open-position shape', () => {
    // E2 B2 E3 G3 B3 E4 — the standard Em voicing.
    const midis = [40, 47, 52, 55, 59, 64];
    const positions = midisToChordFrets(standard, midis);
    expect(positions).toEqual([
      { string: 6, fret: 0 },
      { string: 5, fret: 2 },
      { string: 4, fret: 2 },
      { string: 3, fret: 0 },
      { string: 2, fret: 0 },
      { string: 1, fret: 0 },
    ]);
  });

  it('never places two notes on the same string', () => {
    const positions = midisToChordFrets(standard, [60, 64, 67]);
    const strings = positions.map((p) => p?.string);
    expect(new Set(strings).size).toBe(strings.length);
  });

  it('leaves unplayable notes without a position instead of guessing', () => {
    const positions = midisToChordFrets(standard, [40, 20]);
    expect(positions[0]).not.toBeNull();
    expect(positions[1]).toBeNull();
  });
});

describe('resolveTuning', () => {
  it('falls back by string count when a staff has no tuning', () => {
    expect(resolveTuning(undefined, 6).id).toBe('guitar-standard');
    expect(resolveTuning(undefined, 4).id).toBe('bass-standard');
    expect(resolveTuning(undefined, 7).id).toBe('guitar-7-string');
  });
});

describe('Note tab round-trip', () => {
  const quarter = (midi: number) =>
    new Note(Duration.Quarter, { midiNumber: midi } as never, false);

  it('recomputes the pitch when a fret changes', () => {
    const open = quarter(40).withTab(0, 6, standard);
    expect(open.pitch?.midiNumber).toBe(40);

    const third = open.withTab(3, 6, standard);
    expect(third.fret).toBe(3);
    expect(third.pitch?.midiNumber).toBe(43);
  });

  it('leaves the pitch alone when no tuning is supplied', () => {
    const note = quarter(40).withTab(5, 6);
    expect(note.fret).toBe(5);
    expect(note.pitch?.midiNumber).toBe(40);
  });

  it('recomputes the fret when the pitch changes', () => {
    // G2 is only reachable on the low E string, at the third fret.
    const note = quarter(43).withTabFromPitch(standard);
    expect(note.string).toBe(6);
    expect(note.fret).toBe(3);
  });

  it('picks the lowest fret when several strings could play the note', () => {
    // G3 (55) is string 3 open, string 4 fret 5, string 5 fret 10, string 6 fret 15.
    const note = quarter(55).withTabFromPitch(standard);
    expect(note.string).toBe(3);
    expect(note.fret).toBe(0);
  });

  it('clears the position when the pitch leaves the instrument range', () => {
    const note = quarter(40)
      .withTab(0, 6, standard)
      .copyWith({ pitch: { midiNumber: 20 } as never });
    const synced = note.withTabFromPitch(standard);
    expect(synced.fret).toBeUndefined();
    expect(synced.string).toBeUndefined();
  });
});

describe('NoteSet.withTabFromPitch', () => {
  it('assigns a chord across distinct strings', () => {
    const set = new NoteSet(
      [40, 47, 52].map((m) => new Note(Duration.Whole, { midiNumber: m } as never, false)),
    );
    const tabbed = set.withTabFromPitch(standard);
    expect(tabbed.notes.map((n) => n.string)).toEqual([6, 5, 4]);
    expect(tabbed.notes.map((n) => n.fret)).toEqual([0, 2, 2]);
  });
});
