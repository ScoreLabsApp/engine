import { describe, expect, it } from 'vitest';

import { Measure } from '../../models/Measure';
import { KIDS_MUSIC_BLOCKS } from './kidsMusicBlocks';

describe('KIDS_MUSIC_BLOCKS', () => {
  // A block's bars become real bars of the score, so each must fill its signature: a short one
  // is an incomplete bar under 4/4 in the notation the child sees ("Twinkle start" was 7 beats).
  it.each(
    KIDS_MUSIC_BLOCKS.filter((block) => !block.isRepeatMarker).map((block) => [block.id, block]),
  )('%s fills every bar', (_id, block) => {
    const ts = block.measureTimeSignature ?? { beats: 4, beatType: 4 };
    const quarters = (ts.beats * 4) / ts.beatType;

    for (const data of block.measures) {
      for (const voice of Measure.fromJSON(data).voices) {
        const total = voice.reduce((sum, noteSet) => sum + noteSet.getDurationValue(), 0);
        expect(total).toBeCloseTo(quarters);
      }
    }
  });
});
