import { Measure } from '../models/Measure';
import { Score } from '../models/Score';
import { InstrumentPreset } from '../models/types';

/**
 * Whether an instrument's part is printed with a key signature.
 *
 * Timpani are not: the drums are tuned to a few notes for the piece, and each accidental is
 * written where it is played (Gould, *Behind Bars*, "Timpani"). Unpitched percussion has no key
 * either, but its percussion clef already leaves the key out.
 */
export function printsKeySignature(instrument?: { sound?: string; key?: string }): boolean {
  return (instrument?.sound || instrument?.key) !== InstrumentPreset.Timpani;
}

const C_MAJOR = { fifths: 0 };

/** The bars as a keyless part reads them, per source bar, so unchanged bars keep their identity. */
const openingBars = new WeakMap<Measure, Measure>();
const laterBars = new WeakMap<Measure, Measure>();
const keylessScores = new WeakMap<Score, Score>();

function keyless(measure: Measure, opening: boolean): Measure {
  const cache = opening ? openingBars : laterBars;
  const cached = cache.get(measure);
  if (cached) return cached;

  // The opening bar says "no sharps or flats"; every later key change is dropped.
  const next = opening
    ? measure.withKeySignature(C_MAJOR)
    : measure.keySignature
      ? measure.withKeySignature(undefined)
      : measure;
  cache.set(measure, next);
  return next;
}

/**
 * The score as the layout reads it: the staves of a part printed without a key signature are
 * written in C, so no key is drawn on them, none of their bars changes key, and their
 * accidentals are worked out against C — a timpani F sharp in D major is printed with its sharp.
 *
 * A presentation of the score, like the condensed multi-bar rests, not an edit to it: the
 * model keeps the key, so typing a letter and playing it back still mean the key's notes.
 */
export function withKeylessStaves(score: Score): Score {
  if (score.parts.every((part) => printsKeySignature(part.instrument))) return score;

  const cached = keylessScores.get(score);
  if (cached) return cached;

  const parts = score.parts.map((part) =>
    printsKeySignature(part.instrument)
      ? part
      : part.withStaves(
          part.staves.map((staff) =>
            staff.withMeasures(staff.measures.map((m, i) => keyless(m, i === 0))),
          ),
        ),
  );
  const result = score.withParts(parts);
  keylessScores.set(score, result);
  return result;
}
