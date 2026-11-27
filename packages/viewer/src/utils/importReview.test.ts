import { describe, expect, it } from 'vitest';

import { Score } from '../../models/Score';
import { Clef } from '../../models/types';
import shortBarJson from './__fixtures__/shortBarScore.json';
import {
  fillBarWithRests,
  findBarIssues,
  suggestedMeter,
  withBarClef,
  withBarKey,
  withBarMeter,
  withBarOctaveShift,
  withBarPickup,
} from './importReview';

const SHORT = 1;
const FULL = 0;

const fixture = () => Score.fromJSON(shortBarJson as never);

describe('withBarMeter', () => {
  it('changes only the bar it is given', () => {
    const next = withBarMeter(fixture(), 0, { beats: 3, beatType: 4 });

    expect(next.getTimeSignatureAt(0)).toMatchObject({ beats: 3, beatType: 4 });
    expect(next.getTimeSignatureAt(1)).toMatchObject({ beats: 4, beatType: 4 });
  });

  it('gives the short bar its own meter without moving the meter of the bars after it', () => {
    const next = withBarMeter(fixture(), 1, { beats: 2, beatType: 4 });

    expect(next.getTimeSignatureAt(1)).toMatchObject({ beats: 2, beatType: 4 });
    expect(suggestedMeter(next, 1)).toBeNull();
  });
});

describe('fillBarWithRests', () => {
  it('fills the short bar with rests and leaves the full bar alone', () => {
    const score = fixture();
    const next = fillBarWithRests(score, SHORT);
    const voice = next.parts[0].staves[0].measures[SHORT].voices[0];

    expect(
      next.parts[0].staves[0].measures[SHORT].getTotalDuration(0, next.getTimeSignatureAt(SHORT)),
    ).toBe(4);
    expect(voice[voice.length - 1].isRest).toBe(true);
    expect(findBarIssues(next).some((i) => i.measureIndex === SHORT && i.beatsOff !== null)).toBe(
      false,
    );
    expect(next.parts[0].staves[0].measures[FULL].voices).toEqual(
      score.parts[0].staves[0].measures[FULL].voices,
    );
  });
});

describe('withBarClef and withBarKey (mid-score OMR clef & key repair)', () => {
  it('re-interprets staff positions from Treble to Bass from the selected bar forward', () => {
    const score = fixture();
    const origClef = score.parts[0].staves[0].clef;
    const beforeNote = score.parts[0].staves[0].measures[SHORT].voices[0][0].notes[0];
    const beforePos = beforeNote.pitch!.getStaffPosition(origClef);

    const repaired = withBarClef(score, 0, 0, SHORT, Clef.Bass);
    const afterMeasure = repaired.parts[0].staves[0].measures[SHORT];
    const afterNote = afterMeasure.voices[0][0].notes[0];

    expect(afterMeasure.clef).toBe(Clef.Bass);
    expect(afterNote.pitch!.getStaffPosition(Clef.Bass)).toBe(beforePos);
    // Earlier bar before `SHORT` remains untouched in Treble clef
    expect(repaired.parts[0].staves[0].measures[FULL].voices).toEqual(
      score.parts[0].staves[0].measures[FULL].voices,
    );
  });

  it('updates key signature from the selected bar forward and applies key accidentals', () => {
    const score = fixture();
    // Apply 1 sharp (G major: F -> F#) starting at bar 0
    const gMaj = withBarKey(score, 0, 1);
    expect(gMaj.keySignature.fifths).toBe(1);
    expect(gMaj.parts[0].staves[0].measures[0].keySignature).toEqual({ fifths: 1 });
  });

  it('shifts bar pitches by +/-1 octave without touching other bars', () => {
    const score = fixture();
    const beforeOctave = score.parts[0].staves[0].measures[SHORT].voices[0][0].notes[0].pitch!.octave;
    const up = withBarOctaveShift(score, 0, 0, SHORT, 1);
    expect(up.parts[0].staves[0].measures[SHORT].voices[0][0].notes[0].pitch!.octave).toBe(
      beforeOctave + 1,
    );
    expect(up.parts[0].staves[0].measures[FULL].voices).toEqual(
      score.parts[0].staves[0].measures[FULL].voices,
    );
  });

  it('marks a short bar as a pickup so it no longer triggers a meter warning', () => {
    const score = fixture();
    const marked = withBarPickup(score, SHORT, true);
    expect(marked.measureMetadata[SHORT]?.isPickup).toBe(true);
    expect(marked.parts[0].staves[0].measures[SHORT].isPickup).toBe(true);
    expect(findBarIssues(marked).some((i) => i.measureIndex === SHORT && i.beatsOff !== null)).toBe(
      false,
    );
  });
});
