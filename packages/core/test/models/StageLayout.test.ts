import { describe, expect, it } from 'vitest';

import { PRESET_INSTRUMENTS } from '../../src/models/Instrument.js';
import { Measure } from '../../src/models/Measure.js';
import { Note } from '../../src/models/Note.js';
import { NoteSet } from '../../src/models/NoteSet.js';
import { Part } from '../../src/models/Part.js';
import { Pitch } from '../../src/models/Pitch.js';
import { Score } from '../../src/models/Score.js';
import { Staff } from '../../src/models/Staff.js';
import { Clef, Duration } from '../../src/models/types.js';
import {
  EMPTY_STAGE_LAYOUT,
  STAGE_MAX_X,
  sanitizeStageLayout,
  withStagePosition,
  withStageVenue,
} from '../../src/types/StageLayout.js';

function makePart(name: string, instrumentKey: string): Part {
  return new Part(
    name,
    [
      new Staff(Clef.Treble, [
        new Measure(
          [[new NoteSet([new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))])]],
          { fifths: 0 },
          Clef.Treble,
        ),
      ]),
    ],
    undefined,
    PRESET_INSTRUMENTS[instrumentKey],
  );
}

function makeDuet(): Score {
  return new Score('Duet', 'C', { fifths: 0 }, [
    makePart('Flute', 'flute'),
    makePart('Cello', 'cello'),
  ]);
}

describe('stage layout', () => {
  it('leaves an untouched score file without a stage block', () => {
    expect(makeDuet().toJSON().stage).toBeUndefined();
  });

  it('round-trips a moved part through the score file', () => {
    const score = makeDuet();
    const cello = score.parts[1].id;
    const arranged = score.withStageLayout(
      withStagePosition(EMPTY_STAGE_LAYOUT, cello, { x: 2.5, z: -4 }),
    );

    const reloaded = Score.fromJSON(JSON.parse(JSON.stringify(arranged.toJSON())));

    expect(reloaded.stageLayout.positions[cello]).toEqual({ x: 2.5, z: -4 });
  });

  it('keeps the seating through unrelated edits', () => {
    const score = makeDuet();
    const flute = score.parts[0].id;
    const arranged = score.withStageLayout(
      withStagePosition(EMPTY_STAGE_LAYOUT, flute, { x: -1, z: -5 }),
    );

    expect(arranged.withTitle('Renamed').stageLayout.positions[flute]).toEqual({ x: -1, z: -5 });
  });

  it('forgets the seat of a deleted part', () => {
    const score = makeDuet();
    const [flute, cello] = score.parts.map((p) => p.id);
    let layout = withStagePosition(EMPTY_STAGE_LAYOUT, flute, { x: -1, z: -5 });
    layout = withStagePosition(layout, cello, { x: 1, z: -5 });

    const remaining = score.withStageLayout(layout).removePart(0);

    expect(Object.keys(remaining.stageLayout.positions)).toEqual([cello]);
  });

  it('drops malformed entries and keeps seats on the stage', () => {
    const layout = sanitizeStageLayout(
      { positions: { a: { x: 99, z: 3 }, b: { x: 'left', z: -2 }, ghost: { x: 0, z: -3 } } },
      ['a', 'b'],
    );

    expect(layout.positions).toEqual({ a: { x: STAGE_MAX_X, z: -1 } });
  });

  it('puts a part back to its automatic seat', () => {
    const moved = withStagePosition(EMPTY_STAGE_LAYOUT, 'a', { x: 1, z: -3 });

    expect(withStagePosition(moved, 'a', null)).toEqual(EMPTY_STAGE_LAYOUT);
  });

  it('round-trips the hall through the score file, and keeps it when a part is removed', () => {
    const score = makeDuet().withStageLayout(withStageVenue(EMPTY_STAGE_LAYOUT, 'palau'));

    const reloaded = Score.fromJSON(JSON.parse(JSON.stringify(score.toJSON())));

    expect(reloaded.stageLayout.venue).toBe('palau');
    expect(reloaded.removePart(0).stageLayout.venue).toBe('palau');
  });

  it('keeps the hall when a seat moves, and the seats when the hall changes', () => {
    let layout = withStageVenue(EMPTY_STAGE_LAYOUT, 'palau');
    layout = withStagePosition(layout, 'a', { x: 1, z: -3 });
    expect(layout.venue).toBe('palau');

    layout = withStageVenue(layout, null);
    expect(layout).toEqual({ positions: { a: { x: 1, z: -3 } } });
    expect(withStagePosition(layout, 'a', null)).toEqual(EMPTY_STAGE_LAYOUT);
  });

  it('drops a malformed hall id', () => {
    expect(sanitizeStageLayout({ venue: '<script>' }, []).venue).toBeUndefined();
    expect(sanitizeStageLayout({ venue: 'la-scala' }, []).venue).toBe('la-scala');
  });
});
