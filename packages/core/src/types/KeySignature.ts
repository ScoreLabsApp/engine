import { SEMITONE_TO_FIFTHS } from '../constants.js';
import { Accidental } from './Accidental.js';

/**
 * One accidental of a key signature, stated outright.
 *
 * A traditional signature does not need this — `fifths` names the whole of it, and the
 * accidentals, their order and their octaves all follow. A non-traditional one has no such
 * chain to follow, so every accidental has to be written down: Bartók's signatures, modal and
 * synthetic scales, and the microtonal signatures that no number of fifths can reach
 * (Gould pp. 90–91).
 */
export interface KeySignatureAccidental {
  /** Diatonic step, 0 = C … 6 = B, as `Pitch` numbers them. */
  step: number;
  /**
   * The alteration in semitones. Fractional for microtones — ½ is a quarter-tone sharp —
   * which is the whole reason this is a number rather than an `Accidental`.
   */
  alter: number;
  /**
   * The sign to print, where `alter` does not name it on its own. Left out for the ordinary
   * signs, which are derived from `alter`.
   */
  accidental?: Accidental;
  /**
   * The octave to write it in, when the source pins one down (MusicXML's `<key-octave>`).
   * Left out, it is written where the traditional signature writes that letter.
   */
  octave?: number;
}

export interface KeySignature {
  fifths: number; // -7 to +7, 0 = C major / A minor
  /**
   * A non-traditional signature, accidental by accidental.
   *
   * Where this is present it *is* the signature — `fifths` is then only the nearest
   * traditional key, kept because transposition and chord analysis still want a number. An
   * empty array is a signature that deliberately prints nothing, which is not the same as
   * the open key: it is how a piece with no key signature at all is stated when the
   * surrounding music has one to cancel.
   */
  accidentals?: KeySignatureAccidental[];
}

/** C D E F G A B, as the diatonic step numbers used by `Pitch`. */
export const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6];
export const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];

/** Whether this signature is stated accidental by accidental rather than as a number of fifths. */
export function isCustomKeySignature(key?: KeySignature): boolean {
  return key?.accidentals !== undefined;
}

/**
 * A signature given either as a number of fifths or as the thing itself.
 *
 * Most callers have only a number, because until non-traditional signatures existed that was
 * all a key signature was — and a number still names every traditional one exactly. Only the
 * callers that can carry a custom signature pass the object, which is why the two are accepted
 * interchangeably rather than every call site being made to build one.
 */
export function toKeySignature(key?: number | KeySignature): KeySignature | undefined {
  if (key === undefined) return undefined;
  return typeof key === 'number' ? { fifths: key } : key;
}

/**
 * The traditional key nearest to a custom signature: as many sharps, or as many flats, as it
 * carries, whichever there are more of.
 *
 * Only an approximation, and meant as one — it is the number `KeySignature.fifths` keeps
 * beside a custom signature for transposition and chord analysis, which want a key to reason
 * from even when the signature is not one.
 */
export function nearestTraditionalFifths(accidentals: KeySignatureAccidental[]): number {
  const sharps = accidentals.filter((acc) => acc.alter > 0).length;
  const flats = accidentals.filter((acc) => acc.alter < 0).length;
  return sharps >= flats ? Math.min(7, sharps) : Math.max(-7, -flats);
}

/** How many accidentals a signature prints, cancellations aside. */
export function keySignatureAccidentalCount(key?: number | KeySignature): number {
  return keySignatureAccidentals(toKeySignature(key)).length;
}

/**
 * The accidentals a signature prints, in the order they are written.
 *
 * For a traditional key that is the circle-of-fifths chain, F C G D A E B for sharps and its
 * reverse for flats; for a custom one it is whatever was written down, in the order it was
 * written down, because nothing else can be inferred.
 */
export function keySignatureAccidentals(key?: KeySignature): KeySignatureAccidental[] {
  if (key?.accidentals) return key.accidentals;

  const fifths = key?.fifths ?? 0;
  const order = fifths > 0 ? SHARP_ORDER : FLAT_ORDER;
  const alter = fifths > 0 ? 1 : -1;
  const out: KeySignatureAccidental[] = [];

  for (let i = 0; i < Math.min(Math.abs(fifths), 7); i++) {
    out.push({ step: order[i], alter });
  }

  return out;
}

/**
 * The accidentals of `from` that a natural has to cancel before `to` is written.
 *
 * An accidental in the outgoing key that the incoming key does not carry stays in force
 * unless it is cancelled, so the rule is a set difference by letter: anything the new
 * signature does not restate, in the order the old signature wrote it.
 *
 * For two traditional keys this is exactly the classical answer — moving along one side of
 * the circle cancels the accidentals the new key drops, and crossing to the other side, or
 * to the open key, cancels all of them. It is stated as a difference rather than as
 * arithmetic on `fifths` so that a custom signature on either side is covered by the same
 * rule (Gould p. 91).
 *
 * The entries are the *outgoing* accidentals, not the naturals that replace them, because a
 * natural is written where the sign it cancels stood — which only the outgoing accidental
 * knows.
 */
export function keySignatureCancellations(
  from?: KeySignature,
  to?: KeySignature,
): KeySignatureAccidental[] {
  const outgoing = keySignatureAccidentals(from);
  if (outgoing.length === 0) return [];

  const restated = new Map(keySignatureAccidentals(to).map((acc) => [acc.step, acc.alter]));

  return outgoing.filter((acc) => acc.alter !== 0 && restated.get(acc.step) !== acc.alter);
}

/** Whether two signatures print the same thing, so that neither cancels nor restates the other. */
export function sameKeySignature(a?: KeySignature, b?: KeySignature): boolean {
  const custom = isCustomKeySignature(a) || isCustomKeySignature(b);
  if (!custom) return (a?.fifths ?? 0) === (b?.fifths ?? 0);

  const left = keySignatureAccidentals(a);
  const right = keySignatureAccidentals(b);

  if (left.length !== right.length) return false;

  return left.every((acc, i) => {
    const other = right[i];
    return (
      acc.step === other.step &&
      acc.alter === other.alter &&
      acc.accidental === other.accidental &&
      acc.octave === other.octave
    );
  });
}

/**
 * The traditional key a transposition by `semitones` lands in, kept within seven sharps or
 * flats — the key `Score.transpose` writes, so a preview of it can name the same one.
 */
export function transposedKeyFifths(fifths: number, semitones: number): number {
  let newFifths = fifths + SEMITONE_TO_FIFTHS[((semitones % 12) + 12) % 12];
  while (newFifths > 7) newFifths -= 12;
  while (newFifths < -7) newFifths += 12;
  return newFifths;
}

/** The semitone each letter stands at, counting from C. */
const DIATONIC_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

/**
 * How many letters a transposition moves, counted round the octave.
 *
 * A fifth is four letters up, so the letter follows from how many fifths the interval is —
 * unless the caller has said outright which letter it wants, which is how an enharmonic
 * transposition is asked for and has to be obeyed here as it is for the notes.
 */
function letterShift(semitones: number, diatonicSteps?: number): number {
  const steps =
    diatonicSteps !== undefined
      ? diatonicSteps
      : SEMITONE_TO_FIFTHS[((semitones % 12) + 12) % 12] * 4;

  return ((steps % 7) + 7) % 7;
}

/**
 * The same signature written a transposition away.
 *
 * `newFifths` is the caller's own answer for the traditional key, which is all a traditional
 * signature needs — this exists for the other kind, where there is no chain to slide along and
 * every accidental has to be moved on its own. Each keeps the interval it stood at above its
 * key: the letter moves by the transposition's own letter interval, and the alteration takes up
 * whatever that letter does not already account for, so a raised fourth stays a raised fourth.
 *
 * `diatonicSteps` overrides the letter the interval would otherwise move by, the same way it
 * does for the notes: it is how a caller asks for one enharmonic spelling over the other, and
 * a signature that disagreed with the notes underneath it would be worse than either.
 */
export function transposeKeySignature(
  key: KeySignature,
  semitones: number,
  newFifths: number,
  diatonicSteps?: number,
): KeySignature {
  if (!key.accidentals) return { fifths: newFifths };

  const shift = letterShift(semitones, diatonicSteps);

  const accidentals = key.accidentals.map((acc) => {
    const step = (acc.step + shift) % 7;

    // Whatever the new letter does not already sound is what the accidental has to supply.
    let alter = DIATONIC_SEMITONES[acc.step] + acc.alter + semitones - DIATONIC_SEMITONES[step];
    while (alter > 6) alter -= 12;
    while (alter < -6) alter += 12;

    const moved: KeySignatureAccidental = { step, alter, accidental: acc.accidental };

    if (acc.octave !== undefined) {
      // A pinned octave follows the sound: the octave that puts the new spelling nearest to
      // where the old one landed after transposing.
      const target = (acc.octave + 1) * 12 + DIATONIC_SEMITONES[acc.step] + acc.alter + semitones;
      moved.octave = Math.round((target - 12 - DIATONIC_SEMITONES[step] - alter) / 12);
    }

    return moved;
  });

  return { fifths: newFifths, accidentals };
}
