import { describe, expect, it } from 'vitest';

import { Note } from '../../src/models/Note';
import { Pitch } from '../../src/models/Pitch';
import { Duration, Dynamic } from '../../src/models/types';

describe('Note.dynamicPlacement', () => {
  const note = () => new Note(Duration.Quarter, new Pitch(60)).withDynamic(Dynamic.P);

  it('survives a save and load', () => {
    const placed = note().withDynamicPlacement('below');
    expect(Note.fromJSON(placed.toJSON()).dynamicPlacement).toBe('below');
  });

  it('is kept when the dynamic changes and dropped when it is removed', () => {
    const placed = note().withDynamicPlacement('below');
    expect(placed.withDynamic(Dynamic.MF).dynamicPlacement).toBe('below');
    expect(placed.withDynamic(undefined).dynamicPlacement).toBeUndefined();
  });
});
