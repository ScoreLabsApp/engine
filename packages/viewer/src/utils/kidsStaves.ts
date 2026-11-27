import { Measure } from '../../models/Measure';
import type { Score } from '../../models/Score';

/**
 * Inserts a block's bars on one staff of an instrument that has several (piano): the bass staff
 * when the block sits below middle C (the chord blocks), the top staff otherwise, with the other
 * staves resting. `Score.insertBlocks` writes the same bar to every staff, which put each block
 * on both staves of the piano, an octave-confusing double.
 */
export function insertBlockMeasures(score: Score, measures: Measure[], at: number): Score {
  let updated = score.insertBlocks(measures, at);
  const staves = updated.parts[0]?.staves ?? [];
  if (staves.length < 2) return updated;

  const pitches = measures.flatMap((measure) =>
    measure.voices
      .flat()
      .flatMap((noteSet) =>
        noteSet.isRest ? [] : noteSet.notes.map((note) => note.pitch?.midiNumber ?? 60),
      ),
  );
  const mean = pitches.length ? pitches.reduce((sum, p) => sum + p, 0) / pitches.length : 60;
  const home = mean < 60 ? 1 : 0;

  measures.forEach((measure, offset) => {
    const quarters = measure.getTotalDuration(0);
    const rests = new Measure([[]]).decomposeToRests(quarters, 0, {
      beats: Math.round(quarters),
      beatType: 4,
    });
    staves.forEach((staff, staffIndex) => {
      if (staffIndex === home || staff.isMirror) return;
      updated = updated.replaceMeasure(0, staffIndex, at + offset, new Measure([rests]));
    });
  });
  return updated;
}

/** Each bar as the composer placed it: from whichever staff holds its notes (see above). */
export function soundingMeasures(score: Score): Measure[] {
  const staves = score.parts[0]?.staves ?? [];
  const top = staves[0]?.measures ?? [];
  return top.map((measure, index) => {
    if (!measure.voices.flat().every((noteSet) => noteSet.isRest)) return measure;
    const other = staves
      .slice(1)
      .map((staff) => staff.measures[index])
      .find(
        (candidate) => candidate && !candidate.voices.flat().every((noteSet) => noteSet.isRest),
      );
    return other ?? measure;
  });
}
