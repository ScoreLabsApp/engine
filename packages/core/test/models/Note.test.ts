import { describe, expect, it } from 'vitest';

import { Note } from '../../src/models/Note';
import { Pitch } from '../../src/models/Pitch';
import { Duration } from '../../src/models/types';

describe('Note', () => {
  it('should calculate duration value correctly', () => {
    const quarter = new Note(Duration.Quarter);
    expect(quarter.getDurationValue()).toBe(1);

    const dottedQuarter = new Note(Duration.Quarter, undefined, false, true);
    expect(dottedQuarter.getDurationValue()).toBe(1.5);

    const whole = new Note(Duration.Whole);
    expect(whole.getDurationValue()).toBe(4);
  });

  it('should handle grace notes duration as 0', () => {
    const grace = new Note(
      Duration.Quarter,
      undefined,
      false,
      false,
      undefined,
      undefined,
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      true,
    );
    expect(grace.getDurationValue()).toBe(0);
  });

  it('should transpose correctly', () => {
    const c4 = new Note(Duration.Quarter, new Pitch(60));
    const d4 = c4.transpose(2);
    expect(d4.pitch?.midiNumber).toBe(62);
  });

  it('should not transpose rests', () => {
    const rest = new Note(Duration.Quarter, undefined, true);
    const transposed = rest.transpose(2);
    expect(transposed).toBe(rest);
  });

  it('should standardize lyrics', () => {
    const note = new Note(
      Duration.Quarter,
      undefined,
      false,
      false,
      undefined,
      undefined,
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      false, // isGrace
      false, // isCue
      { text: 'test' }, // lyric
    );
    expect(note.allLyrics).toEqual([{ text: 'test' }]);
  });
});
