import {
  Accidental,
  Clef,
  CourtesyAccidentalMode,
  KeySignature,
  keySignatureAccidentals,
} from '../types/index.js';
import type { Measure } from './Measure.js';
import type { Note } from './Note.js';

/**
 * Which accidentals a bar actually prints.
 *
 * Nothing decided this before: `Note.accidental` is derived from the pitch's `alter` when a
 * score is imported, so it says "this note is altered", not "print a sign here". Drawing it
 * unconditionally means a bar of C♯ C♯ C♯ prints three sharps, and a note altered in one bar
 * carries no reminder in the next.
 *
 * The rules encoded here are the standard ones:
 *
 *  - the key signature sets what each letter sounds like to begin with;
 *  - an accidental holds for the rest of the bar, but only for its own octave;
 *  - the barline cancels it, so the next bar starts from the key signature again;
 *  - a note tied across a barline is not restated — it is the same sounding note;
 *  - a *new* note of the same pitch after such a tie does need restating.
 *
 * Courtesy accidentals (`RUL-A1`) are decided here too, but only when asked: *Behind Bars*
 * recommends them, and how many a score wants is a house style, so the choice travels as a
 * `CourtesyAccidentalMode` from the layout settings rather than being hard-coded.
 */

/** What the bar before this one needs to have said for a courtesy accidental to be owed. */
export interface CourtesyAccidentalContext {
  mode: CourtesyAccidentalMode;
  /** The bar before, on the same staff, and the key signature that governed it. */
  previous?: { measure: Measure; keySignature?: KeySignature };
}

/**
 * What each letter sounds like under a key signature, before any accidental in the bar.
 *
 * A non-traditional signature says this outright, letter by letter, rather than leaving it to
 * be read off the circle of fifths — so both kinds are resolved to the same list first and
 * this reads whichever it is given.
 */
export function keySignatureAlters(keySignature?: KeySignature): Map<number, number> {
  const alters = new Map<number, number>();

  for (const { step, alter } of keySignatureAccidentals(keySignature)) {
    if (alter === 0) alters.delete(step);
    else alters.set(step, alter);
  }

  return alters;
}

/**
 * The chromatic alteration an accidental asks for.
 *
 * The inverse of `accidentalForAlter`. An accidental button in an editor sets this on the
 * pitch: `Note.accidental` alone only labels the note, and what actually prints is decided
 * from `pitch.alter` by `resolveMeasureAccidentals`.
 */
export function alterForAccidental(accidental?: Accidental): number {
  switch (accidental) {
    case Accidental.TripleSharp:
      return 3;
    case Accidental.DoubleSharp:
      return 2;
    case Accidental.ThreeQuartersSharp:
      return 1.5;
    case Accidental.Sharp:
      return 1;
    case Accidental.QuarterSharp:
      return 0.5;
    case Accidental.QuarterFlat:
      return -0.5;
    case Accidental.Flat:
      return -1;
    case Accidental.ThreeQuartersFlat:
      return -1.5;
    case Accidental.DoubleFlat:
      return -2;
    case Accidental.TripleFlat:
      return -3;
    case Accidental.Natural:
    default:
      return 0;
  }
}

/**
 * The sign that writes an alteration, or `undefined` where none does.
 *
 * Exported because a key signature needs the same answer: an accidental stated as a number of
 * semitones has to be turned back into something drawable, and the two must agree or a bar
 * would restate the sign its own signature already carries.
 */
export function accidentalForAlter(alter: number): Accidental | undefined {
  switch (alter) {
    case 3:
      return Accidental.TripleSharp;
    case 2:
      return Accidental.DoubleSharp;
    case 1.5:
      return Accidental.ThreeQuartersSharp;
    case 1:
      return Accidental.Sharp;
    case 0.5:
      return Accidental.QuarterSharp;
    case 0:
      return Accidental.Natural;
    case -0.5:
      return Accidental.QuarterFlat;
    case -1:
      return Accidental.Flat;
    case -1.5:
      return Accidental.ThreeQuartersFlat;
    case -2:
      return Accidental.DoubleFlat;
    case -3:
      return Accidental.TripleFlat;
    default:
      return undefined;
  }
}

/** Whether this note continues a tie from an earlier one, and so is not restated. */
function isTieContinuation(note: Note): boolean {
  const spans = note.tieSpans ?? [];
  return spans.some((s) => s.placement === 'stop' || s.placement === 'continue');
}

/**
 * The accidental each note of a bar should print, or `null` for none.
 *
 * Only notes whose accidental is *derived* appear here. A note carrying an explicit
 * `accidentalDisplay` was asked for by the source — an imported `<accidental>` element, or a
 * cautionary the user added by hand — and is left alone.
 *
 * Keyed by `Note` identity, which is stable because notes are immutable.
 */
export function resolveMeasureAccidentals(
  measure: Measure,
  keySignature?: KeySignature,
  _clef?: Clef,
  courtesy?: CourtesyAccidentalContext,
): Map<Note, Accidental | null> {
  const { resolved, courtesy: owed } = walkMeasure(measure, keySignature, courtesy);

  if (owed.size === 0) return resolved;

  // A courtesy sign is spelled like any other: from the pitch, natural included.
  const withCourtesy = new Map(resolved);

  for (const note of owed) {
    withCourtesy.set(note, accidentalForAlter(note.pitch!.alter) ?? Accidental.Natural);
  }

  return withCourtesy;
}

/**
 * The notes of a bar that carry a courtesy accidental, and nothing else.
 *
 * Kept apart from `resolveMeasureAccidentals` because a courtesy sign is drawn as one — in
 * parentheses — and the renderer has to know which of the printed signs it is.
 */
export function courtesyAccidentalNotes(
  measure: Measure,
  keySignature: KeySignature | undefined,
  courtesy: CourtesyAccidentalContext | undefined,
): Set<Note> {
  return walkMeasure(measure, keySignature, courtesy).courtesy;
}

/** Every pitched note of a bar in time order, across voices, with its onset. */
function barEvents(measure: Measure): { onset: number; note: Note }[] {
  const events: { onset: number; note: Note }[] = [];

  for (const voice of measure.voices) {
    let onset = 0;

    for (const noteSet of voice) {
      for (const note of noteSet.notes) {
        if (!note.isRest && note.pitch) events.push({ onset, note });
      }
      if (!noteSet.isGrace) onset += noteSet.getDurationValue();
    }
  }

  return events.sort((a, b) => a.onset - b.onset);
}

interface WalkMeasureResult {
  resolved: Map<Note, Accidental | null>;
  endState: Map<string, number>;
  courtesy: Set<Note>;
}

const walkMeasureCache = new WeakMap<Measure, Map<number, WalkMeasureResult>>();

/**
 * One pass over a bar: which sign each note prints, what each letter-and-octave is left
 * sounding at the barline, and which notes are owed a courtesy sign.
 */
function walkMeasure(
  measure: Measure,
  keySignature: KeySignature | undefined,
  courtesy?: CourtesyAccidentalContext,
): WalkMeasureResult {
  const mode = courtesy?.mode ?? 'none';
  const cacheable = mode === 'none' || !courtesy?.previous;
  const cacheKey = (keySignature?.fifths ?? 0) + (mode === 'nextBarAndOctaves' ? 100 : 0);

  if (cacheable) {
    const byKey = walkMeasureCache.get(measure);
    const cached = byKey?.get(cacheKey);
    if (cached) return cached;
  }

  const resolved = new Map<Note, Accidental | null>();
  const owed = new Set<Note>();
  const keyAlters = keySignatureAlters(keySignature);

  /** What each letter *in a given octave* currently sounds like, within this bar. */
  const state = new Map<string, number>();

  // What the previous bar left in force, letter and octave, wherever it differs from what this
  // bar's key signature now says. The barline cancelled it; the reader may not have noticed.
  const cancelledAtBarline = new Map<string, number>();

  if (mode !== 'none' && courtesy?.previous) {
    const prev = walkMeasure(courtesy.previous.measure, courtesy.previous.keySignature);
    prev.endState.forEach((alter, key) => {
      const step = Number(key.split(':')[0]);
      if (alter !== (keyAlters.get(step) ?? 0)) cancelledAtBarline.set(key, alter);
    });
  }

  /** Letters (any octave) altered by an accidental earlier in this bar: step → octave → alter. */
  const alteredByOctave = new Map<number, Map<number, number>>();
  /** Letter-and-octaves already given an octave reminder in this bar. */
  const reminded = new Set<string>();

  for (const { note } of barEvents(measure)) {
    const pitch = note.pitch!;
    const key = `${pitch.step}:${pitch.octave}`;
    const sounding = state.get(key) ?? keyAlters.get(pitch.step) ?? 0;

    if (isTieContinuation(note)) {
      // The same sounding note, held. It neither prints nor changes what is in force.
      resolved.set(note, null);
      continue;
    }

    if (pitch.alter !== sounding) {
      resolved.set(note, accidentalForAlter(pitch.alter) ?? null);
      state.set(key, pitch.alter);
      cancelledAtBarline.delete(key);
      reminded.delete(key);

      if (!alteredByOctave.has(pitch.step)) alteredByOctave.set(pitch.step, new Map());
      alteredByOctave.get(pitch.step)!.set(pitch.octave, pitch.alter);
      continue;
    }

    resolved.set(note, null);

    // A note the source asked a sign of has one already; nothing to add.
    if (note.accidentalDisplay) continue;

    // The bar before altered this letter in this octave: remind the reader, once.
    const carried = cancelledAtBarline.get(key);

    if (carried !== undefined && carried !== pitch.alter) {
      owed.add(note);
      cancelledAtBarline.delete(key);
      continue;
    }

    // An accidental in another octave, earlier in this bar, does not reach this note — say so.
    if (mode === 'nextBarAndOctaves' && !reminded.has(key)) {
      const others = alteredByOctave.get(pitch.step);
      const differs = others
        ? [...others].some(([octave, alter]) => octave !== pitch.octave && alter !== pitch.alter)
        : false;

      if (differs) {
        // Once said, it holds for the bar like any accidental.
        owed.add(note);
        reminded.add(key);
      }
    }
  }

  const result: WalkMeasureResult = { resolved, endState: state, courtesy: owed };

  if (cacheable) {
    let byKey = walkMeasureCache.get(measure);

    if (!byKey) {
      byKey = new Map();
      walkMeasureCache.set(measure, byKey);
    }
    byKey.set(cacheKey, result);
  }
  return result;
}

/**
 * The sign a notehead actually prints, or nothing.
 *
 * `Note.accidental` is derived from the pitch, so on its own it would print a sign on every
 * altered note — three sharps across a bar of C♯, and none restated after a barline. What the
 * bar's context says wins, unless the source asked for the sign outright.
 *
 * "Asked outright" means the file carried an `<accidental>` element *and* the sign it named
 * survived import. A note can end up with an `accidentalDisplay` whose `accidental` is gone —
 * `cleanAccidentals` strips signs it thinks a reader does not need, letter by letter and
 * without regard for octave — and an empty display is not a request for a sign nobody named.
 * Reading it as one printed nothing at all where the file printed a natural.
 *
 * Every pass that reserves room for a sign, draws one, or reads one back has to agree, so they
 * all come through here rather than restating the rule.
 */
export function printedAccidental(
  note: Note,
  resolvedAccidental?: Accidental | null,
): Accidental | undefined {
  const display = note.accidentalDisplay;
  const asked = display ? note.accidental : undefined;

  const sign =
    asked ??
    (resolvedAccidental !== undefined ? (resolvedAccidental ?? undefined) : note.accidental);

  if (sign) return sign;

  // A cautionary or enclosed sign is a request in its own right: the source wants it seen even
  // where the bar has already said it, so it is spelled from the pitch when no sign came with it.
  if (!display?.cautionary && !display?.parenthesized && !display?.bracketed) return undefined;
  if (!note.pitch) return undefined;

  return accidentalForAlter(note.pitch.alter);
}
