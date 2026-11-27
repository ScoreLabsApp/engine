import type { ScoreJSON } from '../../models/Score';
import { describe, expect, it } from 'vitest';

import { changedMeasureIndices } from './scoreDiff';

/** A score with one part per entry in `parts`, each a list of bars of note pitches. */
function makeScore(parts: string[][][], uuidSeed = 'a'): ScoreJSON {
  return {
    title: 'Etude',
    composer: '',
    keySignature: { fifths: 0 },
    parts: parts.map((bars, p) => ({
      name: `Part ${p}`,
      id: `${uuidSeed}-part-${p}`,
      staves: [
        {
          clef: 'treble',
          id: `${uuidSeed}-staff-${p}`,
          measures: bars.map((notes, m) => ({
            uuid: `${uuidSeed}-${p}-${m}`,
            notes: notes.map((pitch, n) => ({
              id: `${uuidSeed}-${p}-${m}-${n}`,
              pitch,
              duration: 'quarter',
            })),
          })),
        },
      ],
    })),
  } as unknown as ScoreJSON;
}

describe('changedMeasureIndices', () => {
  it('ignores identity keys, so a reloaded copy with fresh uuids matches', () => {
    const original = makeScore([[['C4'], ['D4']]], 'a');
    const copy = makeScore([[['C4'], ['D4']]], 'b');
    expect(changedMeasureIndices(original, copy)).toEqual([]);
  });

  it('reports the bars whose notes changed, in any part', () => {
    const original = makeScore([
      [['C4'], ['D4'], ['E4']],
      [['C3'], ['D3'], ['E3']],
    ]);
    const edited = makeScore([
      [['C4'], ['F4'], ['E4']],
      [['C3'], ['D3'], ['G3']],
    ]);
    expect(changedMeasureIndices(original, edited)).toEqual([1, 2]);
  });

  it('counts bars added at the end as changed', () => {
    const original = makeScore([[['C4']]]);
    const edited = makeScore([[['C4'], ['D4']]]);
    expect(changedMeasureIndices(original, edited)).toEqual([1]);
  });

  it('does not depend on key order', () => {
    const original = makeScore([[['C4']]]);
    const edited = makeScore([[['C4']]]);
    const note = (edited.parts[0].staves[0].measures[0] as unknown as { notes: object[] }).notes;
    note[0] = { duration: 'quarter', pitch: 'C4' };
    expect(changedMeasureIndices(original, edited)).toEqual([]);
  });
});
