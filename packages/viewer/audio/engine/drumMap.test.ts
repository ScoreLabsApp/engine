import { describe, expect, it } from 'vitest';

import { Note } from '../../models/Note';
import { Pitch } from '../../models/Pitch';
import { Duration, NoteheadShape, PercussionMapEntry } from '../../models/types';
import { DrumVoice, resolveDrumVoice } from './drumMap';

const at = (midi: number, notehead?: NoteheadShape) =>
  new Note(Duration.Quarter, new Pitch(midi)).withNotehead(notehead);

describe('resolveDrumVoice - notes that name their own drum', () => {
  // An imported score carries General MIDI percussion numbers. Reading them is
  // exact; the staff-position guess that used to run instead turned every
  // imported kit into a kick drum.
  it.each([
    [36, DrumVoice.Kick],
    [38, DrumVoice.Snare],
    [42, DrumVoice.HihatClosed],
    [46, DrumVoice.HihatOpen],
    [49, DrumVoice.Crash],
    [51, DrumVoice.Ride],
    [54, DrumVoice.Tambourine],
    [56, DrumVoice.Cowbell],
    [75, DrumVoice.Claves],
    [81, DrumVoice.TriangleOpen],
  ])('reads GM %i as %s', (gm, expected) => {
    expect(resolveDrumVoice(at(60).withUnpitched(gm))).toBe(expected);
  });

  it('prefers the named drum over the staff position', () => {
    // Drawn on the kick's line, but explicitly a crash.
    expect(resolveDrumVoice(at(60).withUnpitched(49))).toBe(DrumVoice.Crash);
  });

  it('falls back to the position when the number is not a GM drum', () => {
    expect(resolveDrumVoice(at(72).withUnpitched(200))).toBe(DrumVoice.Snare);
  });
});

describe('resolveDrumVoice - hand-entered notes', () => {
  it('reads the conventional drum-set positions', () => {
    // PAS: bass drum in the first space, floor tom in the second, snare in the third.
    expect(resolveDrumVoice(at(65))).toBe(DrumVoice.Kick);
    expect(resolveDrumVoice(at(60))).toBe(DrumVoice.Kick); // below the staff: still the kick
    expect(resolveDrumVoice(at(72))).toBe(DrumVoice.Snare);
    expect(resolveDrumVoice(at(69))).toBe(DrumVoice.FloorTomHigh);
  });

  it('reads a cross notehead as metal, by height', () => {
    expect(resolveDrumVoice(at(79, NoteheadShape.Cross))).toBe(DrumVoice.HihatClosed);
    expect(resolveDrumVoice(at(77, NoteheadShape.Cross))).toBe(DrumVoice.Ride);
    expect(resolveDrumVoice(at(81, NoteheadShape.Cross))).toBe(DrumVoice.Crash);
    expect(resolveDrumVoice(at(62, NoteheadShape.Cross))).toBe(DrumVoice.HihatPedal);
  });

  it('never confuses a drum with a cymbal on the same line', () => {
    expect(resolveDrumVoice(at(72))).toBe(DrumVoice.Snare);
    expect(resolveDrumVoice(at(72, NoteheadShape.Cross))).toBe(DrumVoice.SideStick);
  });

  it('honours a part that writes its ride where the convention puts a hi-hat', () => {
    const map: PercussionMapEntry[] = [
      { staffPosition: 79, notehead: NoteheadShape.Cross, unpitched: 51 },
    ];
    expect(resolveDrumVoice(at(79, NoteheadShape.Cross), map)).toBe(DrumVoice.Ride);
    expect(resolveDrumVoice(at(79, NoteheadShape.Cross))).toBe(DrumVoice.HihatClosed);
  });
});
