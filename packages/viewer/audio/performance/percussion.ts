import { Articulation, calculateDurationValue } from '../../models/types';
import { ExpandArgs } from './expressive';
import { ownBeams, readTremolo, tremoloStrokeCount } from './tremolo';
import { PerformanceEvent } from './types';

/** Roughly how fast a player buzzes a roll, in seconds between strokes. */
const BUZZ_STROKE_SEC = 0.03;
/** A ghost note is written small and played almost inaudibly. */
const GHOST_VELOCITY = 0.38;

/**
 * Turns one written percussion note into the strokes that sound it.
 *
 * Percussion needs its own expansion because almost nothing that shapes a
 * pitched note applies: there is no pitch to bend, no note to swell, and the
 * markings mean different things. A tremolo on a violin is a bowing; on a snare
 * it is a roll. A grace note before a crotchet is an ornament; before a snare
 * hit it is a flam, and its spacing is a property of the player's hands rather
 * than of the tempo.
 */
export function expandPercussion(args: ExpandArgs): PerformanceEvent[] {
  const { note, noteSet, midi, startSec, durationSec } = args;
  const articulations = noteSet.articulations || [];
  let velocity = args.velocity;

  // Ghost notes are the quiet strokes between the ones that count. They are
  // conventionally written cue-sized, which is the signal the model already has.
  // Drum charts write them in parentheses, and that reads as the same quiet stroke.
  if (noteSet.isCue || note.noteheadDisplay?.parenthesized) velocity *= GHOST_VELOCITY;

  // A cymbal grabbed by the hand stops dead; a drum cannot be shortened, so this
  // only reads as anything on the voices that actually ring.
  const choke =
    articulations.includes(Articulation.Staccatissimo) ||
    articulations.includes(Articulation.Staccato) ||
    articulations.includes(Articulation.Stopped);

  const single: PerformanceEvent[] = [
    { midi, startSec, durationSec, velocity, choke: choke || undefined },
  ];

  const tremolo = readTremolo(note.ornament || noteSet.ornament);
  if (!tremolo) return single;

  const writtenQuarters = calculateDurationValue(note.duration, note.dotCount);
  const beams = tremolo.strokes + ownBeams(note.duration);
  const strokes = tremoloStrokeCount(
    writtenQuarters,
    beams,
    tremolo.kind,
    durationSec,
    BUZZ_STROKE_SEC,
  );
  if (strokes < 2 || strokes > 256) return single;
  const each = durationSec / strokes;
  // Written strokes are hands alternating; a roll opens from its first stroke into
  // a connected buzz or cymbal shimmer. Only an explicitly accented roll cracks on stroke 0.
  const isRoll = strokes > Math.round(writtenQuarters * Math.pow(2, beams));
  const hasExplicitAccent =
    articulations.includes(Articulation.Accent) || articulations.includes(Articulation.Marcato);
  const isCymbal =
    args.instrumentSound === 'suspended-cymbal' ||
    args.instrumentSound === 'cymbals' ||
    note.unpitched === 49 ||
    note.unpitched === 57;

  return Array.from({ length: strokes }, (_, i) => {
    const progress = strokes > 1 ? i / (strokes - 1) : 1;
    let strokeScale: number;

    if (!isRoll) {
      strokeScale = i === 0 ? 1 : i % 2 === 1 ? 0.84 : 0.92;
    } else if (isCymbal) {
      // A suspended cymbal roll blooms gradually as the bronze plate builds resonance.
      const bloom = Math.min(1, progress / 0.35);
      const base = hasExplicitAccent && i === 0 ? 0.9 : 0.32 + 0.56 * bloom;
      strokeScale = base * (i % 2 === 1 ? 0.95 : 1.0);
    } else {
      const handBalance = i % 2 === 1 ? 0.72 : 0.78;
      strokeScale =
        i === 0
          ? hasExplicitAccent
            ? 1.0
            : 0.86
          : handBalance + Math.sin(progress * Math.PI) * 0.06;
    }

    return {
      midi,
      startSec: startSec + i * each,
      durationSec: isCymbal && isRoll ? Math.max(each * 2.5, 0.18) : each,
      velocity: velocity * strokeScale,
      choke: (i === strokes - 1 ? choke : false) || undefined,
    };
  });
}

/**
 * How long before the beat a flam's grace stroke falls.
 *
 * A flam is two hands landing almost together — a fixed span of a few tens of
 * milliseconds — and it does not get wider because the music is slow, which is
 * what treating it as an ordinary acciaccatura would do.
 */
export const FLAM_LEAD_SEC = 0.028;
export const FLAM_VELOCITY = 0.55;
