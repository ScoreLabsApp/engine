import { describe, expect, it } from 'vitest';

import { Measure } from '../../src/models/Measure';
import { Note } from '../../src/models/Note';
import { NoteSet } from '../../src/models/NoteSet';
import { Part } from '../../src/models/Part';
import { Staff } from '../../src/models/Staff';
import { Clef, Duration } from '../../src/models/types';

describe('Part', () => {
  const createEmptyMeasure = () =>
    new Measure([[new NoteSet([new Note(Duration.Quarter, undefined, true)])]]);
  const createEmptyStaff = () => new Staff(Clef.Treble, [createEmptyMeasure()]);
  const createEmptyPart = () => new Part('Piano', [createEmptyStaff()]);

  it('should initialize with correct values', () => {
    const part = createEmptyPart();
    expect(part.name).toBe('Piano');
    expect(part.staves.length).toBe(1);
  });

  it('should detect multi-staff', () => {
    const part = createEmptyPart();
    expect(part.isMultiStaff()).toBe(false);
    const multiStaffPart = new Part('Organ', [createEmptyStaff(), createEmptyStaff()]);
    expect(multiStaffPart.isMultiStaff()).toBe(true);
  });

  it('should get measure count from first staff', () => {
    const part = createEmptyPart();
    expect(part.getMeasureCount()).toBe(1);
  });

  it('should add/delete measure from all staves', () => {
    const part = new Part('Duo', [createEmptyStaff(), createEmptyStaff()]);
    const updated = part.addMeasure(1, createEmptyMeasure());
    expect(updated.staves[0].measures.length).toBe(2);
    expect(updated.staves[1].measures.length).toBe(2);

    const deleted = updated.deleteMeasure(0);
    expect(deleted.staves[0].measures.length).toBe(1);
  });
});
