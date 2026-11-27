import { describe, expect, it } from 'vitest';

import { Note } from '../../src/models/Note.js';
import { Pitch } from '../../src/models/Pitch.js';
import { Duration } from '../../src/types/Duration.js';
import { NoteheadShape } from '../../src/types/NoteheadShape.js';

const note = () => new Note(Duration.Quarter, new Pitch(64));

describe('guitar technique flags', () => {
  it('marks a dead note and gives it a cross notehead', () => {
    const dead = note().withDeadNote(true);
    expect(dead.deadNote).toBe(true);
    expect(dead.notehead).toBe(NoteheadShape.Cross);
  });

  it('clears the notehead again when the dead note is turned off', () => {
    const revived = note().withDeadNote(true).withDeadNote(false);
    expect(revived.deadNote).toBeUndefined();
    expect(revived.notehead).toBe(NoteheadShape.Normal);
  });

  it('stores slides, let ring, tapping and rake', () => {
    expect(note().withSlide({ type: 'legato' }).slide).toEqual({ type: 'legato' });
    expect(note().withLetRing('single').letRing).toBe('single');
    expect(note().withTapping(true).tapping).toBe(true);
    expect(note().withRake(true).rake).toBe(true);
  });

  it('clamps tremolo picking to the drawable range', () => {
    expect(note().withTremoloPicking(2).tremoloPicking).toBe(2);
    expect(note().withTremoloPicking(9).tremoloPicking).toBe(3);
    expect(note().withTremoloPicking(0).tremoloPicking).toBeUndefined();
  });

  it('keeps unrelated fields when copyWith changes one', () => {
    const original = note().withTab(3, 6).withLetRing('single').withTapping(true);
    const moved = original.copyWith({ fret: 5 });
    expect(moved.fret).toBe(5);
    expect(moved.string).toBe(6);
    expect(moved.letRing).toBe('single');
    expect(moved.tapping).toBe(true);
    expect(moved.pitch?.midiNumber).toBe(64);
  });

  it('clears only what it is told to clear', () => {
    const cleared = note().withTab(3, 6).withTapping(true).copyWith({}, ['fret']);
    expect(cleared.fret).toBeUndefined();
    expect(cleared.string).toBe(6);
    expect(cleared.tapping).toBe(true);
  });
});
