import { describe, expect, it } from 'vitest';

import { PreMeasure } from '../../src/models/PreMeasure';
import { Clef } from '../../src/models/types';

describe('PreMeasure', () => {
  it('should create a PreMeasure with provided data', () => {
    const pm = new PreMeasure(Clef.Treble, { fifths: 0 }, { beats: 4, beatType: 4 });
    expect(pm.clef).toBe(Clef.Treble);
    expect(pm.keySignature?.fifths).toBe(0);
    expect(pm.timeSignature?.beats).toBe(4);
  });

  it('should convert to and from JSON', () => {
    const data = {
      clef: Clef.Bass,
      keySignature: { fifths: -3 },
      timeSignature: { beats: 3, beatType: 4 },
    };
    const pm = PreMeasure.fromJSON(data);
    expect(pm.clef).toBe(Clef.Bass);
    expect(pm.keySignature?.fifths).toBe(-3);
    expect(pm.timeSignature?.beats).toBe(3);

    const json = pm.toJSON();
    expect(json).toEqual(data);
  });

  it('should handle optional fields in fromJSON', () => {
    const pm = PreMeasure.fromJSON({ clef: Clef.Alto });
    expect(pm.clef).toBe(Clef.Alto);
    expect(pm.keySignature).toBeUndefined();
    expect(pm.timeSignature).toBeUndefined();
  });
});
