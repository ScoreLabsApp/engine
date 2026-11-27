import { describe, expect, it } from 'vitest';

import { InstrumentPreset, PRESET_INSTRUMENTS } from '../../models/Instrument';
import { Measure } from '../../models/Measure';
import { Part } from '../../models/Part';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef } from '../../models/types';
import { KIDS_MUSIC_BLOCKS } from '../data/kidsMusicBlocks';
import { insertBlockMeasures, soundingMeasures } from './kidsStaves';

const blockMeasures = (id: string): Measure[] =>
  KIDS_MUSIC_BLOCKS.find((block) => block.id === id)!.measures.map((data) =>
    Measure.fromJSON(data),
  );
const allRests = (measure: Measure) => measure.voices.flat().every((noteSet) => noteSet.isRest);

describe('Kids blocks on a piano', () => {
  const piano = (): Score =>
    new Score('Song', '', { fifths: 0 }, [
      new Part(
        'Piano',
        [new Staff(Clef.Treble, []), new Staff(Clef.Bass, [])],
        '',
        PRESET_INSTRUMENTS[InstrumentPreset.Piano],
      ),
    ]);

  it('puts a melody on the top staff only, and a low chord on the bass staff only', () => {
    let score = insertBlockMeasures(piano(), blockMeasures('quarter-climb'), 0);
    score = insertBlockMeasures(score, blockMeasures('c-major-hold'), 1);
    const [treble, bass] = score.parts[0].staves;

    expect(allRests(treble.measures[0])).toBe(false);
    expect(allRests(bass.measures[0])).toBe(true);
    expect(allRests(treble.measures[1])).toBe(true);
    expect(allRests(bass.measures[1])).toBe(false);
    expect(bass.measures[0].getTotalDuration(0)).toBeCloseTo(4);
    expect(treble.measures[1].getTotalDuration(0)).toBeCloseTo(4);
  });

  it('reads each bar back from the staff that holds its notes', () => {
    let score = insertBlockMeasures(piano(), blockMeasures('quarter-climb'), 0);
    score = insertBlockMeasures(score, blockMeasures('c-major-hold'), 1);
    const [climb, chord] = soundingMeasures(score);

    expect(allRests(climb)).toBe(false);
    expect(allRests(chord)).toBe(false);
    expect(chord).toBe(score.parts[0].staves[1].measures[1]);
  });

  it('leaves a one-staff instrument as it was', () => {
    const violin = new Score('Song', '', { fifths: 0 }, [
      new Part('Violin', [new Staff(Clef.Treble, [])]),
    ]);
    const score = insertBlockMeasures(violin, blockMeasures('c-major-hold'), 0);
    expect(allRests(score.parts[0].staves[0].measures[0])).toBe(false);
  });
});
