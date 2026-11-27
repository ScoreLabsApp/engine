import { KeySignature, keySignatureAlters } from '@scorelabs/core';

import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Duration } from '../../models/types';
import { NoteSelection } from '../hooks/types';
import { topPitch } from './letterEntry';
import { sameNotePosition } from './selectRange';

// ---------------------------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------------------------

function voiceOf(score: Score, sel: NoteSelection): NoteSet[] {
  return (
    score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex]?.getVoice(
      sel.voiceIndex || 0,
    ) ?? []
  );
}

function barCount(score: Score, sel: NoteSelection): number {
  return score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures.length ?? 0;
}

/**
 * The first item of `measureIndex` on the staff of `sel`, in its voice when that voice has
 * anything in the bar and in voice 1 otherwise.
 */
export function barStart(score: Score, sel: NoteSelection, measureIndex: number): NoteSelection {
  const at = { ...sel, measureIndex, noteIndex: 0, pitchIndex: undefined };
  return voiceOf(score, at).length > 0 ? at : { ...at, voiceIndex: 0 };
}

/** Ctrl+→: the start of the next bar, or the end of the last one. */
export function nextBar(score: Score, sel: NoteSelection): NoteSelection {
  if (sel.measureIndex < barCount(score, sel) - 1) {
    return barStart(score, sel, sel.measureIndex + 1);
  }
  return scoreEnd(score, sel);
}

/** Ctrl+←: the start of this bar, or of the previous one when already there — as in a text editor. */
export function previousBar(score: Score, sel: NoteSelection): NoteSelection {
  if (sel.noteIndex > 0 || sel.measureIndex === 0) return barStart(score, sel, sel.measureIndex);
  return barStart(score, sel, sel.measureIndex - 1);
}

export function scoreStart(score: Score, sel: NoteSelection): NoteSelection {
  return barStart(score, sel, 0);
}

export function scoreEnd(score: Score, sel: NoteSelection): NoteSelection {
  const last = barStart(score, sel, Math.max(0, barCount(score, sel) - 1));
  return { ...last, noteIndex: Math.max(0, voiceOf(score, last).length - 1) };
}

/** The item at `measureNumber` (as printed, counting from 1), clamped into the score. */
export function goToBar(score: Score, sel: NoteSelection, measureNumber: number): NoteSelection {
  const bars = barCount(score, sel);
  const index = Math.min(Math.max(1, Math.round(measureNumber)), Math.max(1, bars)) - 1;
  return barStart(score, sel, index);
}

/** Every item of one voice from `from` to `to` inclusive, in reading order. */
function walkVoice(score: Score, from: NoteSelection, to: NoteSelection): NoteSelection[] {
  const [a, b] =
    from.measureIndex < to.measureIndex ||
    (from.measureIndex === to.measureIndex && from.noteIndex <= to.noteIndex)
      ? [from, to]
      : [to, from];
  const out: NoteSelection[] = [];

  for (let m = a.measureIndex; m <= b.measureIndex; m++) {
    const voice = voiceOf(score, { ...a, measureIndex: m });
    const first = m === a.measureIndex ? a.noteIndex : 0;
    const last = m === b.measureIndex ? b.noteIndex : voice.length - 1;

    for (let n = first; n <= last && n < voice.length; n++) {
      out.push({ ...a, measureIndex: m, noteIndex: n, pitchIndex: undefined });
    }
  }
  return out;
}

/**
 * Every bar the walk covers from its first item to its last, plus the items of the staff's
 * other voices in those bars. A bar range is the whole bar, as in MuseScore: copying a drum
 * groove has to take the feet (voice 2) along with the hands.
 */
function withWholeBars(score: Score, walked: NoteSelection[]): NoteSelection[] {
  const out = [...walked];
  const covered = new Map<number, number>();

  for (const sel of walked) covered.set(sel.measureIndex, (covered.get(sel.measureIndex) ?? 0) + 1);

  for (const [measureIndex, count] of covered) {
    const at = { ...walked[0], measureIndex };
    if (count < voiceOf(score, at).length) continue;

    const measure = score.parts[at.partIndex]?.staves[at.staffIndex]?.measures[measureIndex];
    measure?.voices.forEach((voice, voiceIndex) => {
      if (voiceIndex === (at.voiceIndex || 0)) return;
      voice.forEach((_, noteIndex) =>
        out.push({ ...at, voiceIndex, noteIndex, pitchIndex: undefined }),
      );
    });
  }
  return out;
}

/**
 * Shift+Ctrl+Arrow: moves the far end of the selection to the edge of its bar, or of the next
 * bar when it is already on that edge. The anchor stays put, so the selection can shrink back.
 * The walk follows one voice; bars it covers whole come with their other voices too.
 */
export function extendSelectionByBar(
  score: Score,
  selection: NoteSelection[],
  anchor: NoteSelection | null,
  forward: boolean,
): { selection: NoteSelection[]; anchor: NoteSelection } | null {
  if (selection.length === 0) return null;

  // Only the walked voice decides where the selection's ends are: the other voices a previous
  // extension pulled in come along again at the end.
  const walkedVoice = (anchor ?? selection[0]).voiceIndex || 0;
  const own = selection.filter((s) => (s.voiceIndex || 0) === walkedVoice);
  const first = own[0] ?? selection[0];
  const last = own[own.length - 1] ?? selection[selection.length - 1];
  const fixed =
    anchor && (sameNotePosition(anchor, first) || sameNotePosition(anchor, last))
      ? anchor
      : forward
        ? first
        : last;
  const edge = sameNotePosition(fixed, first) ? last : first;

  let target: NoteSelection;

  if (forward) {
    const barEnd = { ...edge, noteIndex: voiceOf(score, edge).length - 1 };
    target =
      edge.noteIndex < barEnd.noteIndex
        ? barEnd
        : edge.measureIndex < barCount(score, edge) - 1
          ? {
              ...edge,
              measureIndex: edge.measureIndex + 1,
              noteIndex:
                voiceOf(score, { ...edge, measureIndex: edge.measureIndex + 1 }).length - 1,
            }
          : barEnd;
  } else {
    target =
      edge.noteIndex > 0
        ? { ...edge, noteIndex: 0 }
        : edge.measureIndex > 0
          ? { ...edge, measureIndex: edge.measureIndex - 1, noteIndex: 0 }
          : edge;
  }

  return { selection: withWholeBars(score, walkVoice(score, fixed, target)), anchor: fixed };
}

// ---------------------------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------------------------

type Kind = 'note' | 'rest';

const kindOf = (ns: NoteSet): Kind => (ns.isRest ? 'rest' : 'note');

function everyItem(
  score: Score,
  keep: (sel: NoteSelection, ns: NoteSet) => boolean,
): NoteSelection[] {
  const out: NoteSelection[] = [];

  score.parts.forEach((part, partIndex) =>
    part.staves.forEach((staff, staffIndex) =>
      staff.measures.forEach((measure, measureIndex) =>
        measure.voices.forEach((voice, voiceIndex) =>
          voice.forEach((ns, noteIndex) => {
            const sel = { partIndex, staffIndex, measureIndex, noteIndex, voiceIndex };
            if (keep(sel, ns)) out.push(sel);
          }),
        ),
      ),
    ),
  );
  return out;
}

/**
 * Select similar: every note — or every rest — like the ones selected, on the same staff. When
 * the selection already is exactly that, it widens to the whole score, so pressing the
 * shortcut twice goes staff, then score.
 */
export function selectSimilar(score: Score, selection: NoteSelection[]): NoteSelection[] {
  const kinds = new Set<Kind>();

  for (const sel of selection) {
    const ns = voiceOf(score, sel)[sel.noteIndex];
    if (ns) kinds.add(kindOf(ns));
  }
  if (kinds.size === 0) return selection;

  const staves = new Set(selection.map((s) => `${s.partIndex}:${s.staffIndex}`));
  const onStaff = everyItem(
    score,
    (sel, ns) => kinds.has(kindOf(ns)) && staves.has(`${sel.partIndex}:${sel.staffIndex}`),
  );
  const alreadyStaff =
    onStaff.length === selection.length &&
    onStaff.every((s) => selection.some((t) => sameNotePosition(s, t)));

  return alreadyStaff ? everyItem(score, (_, ns) => kinds.has(kindOf(ns))) : onStaff;
}

/** Narrows a selection to one voice (0-based), or to its notes or its rests. */
export function filterSelection(
  score: Score,
  selection: NoteSelection[],
  filter: { voiceIndex?: number; kind?: Kind },
): NoteSelection[] {
  return selection.filter((sel) => {
    if (filter.voiceIndex !== undefined && (sel.voiceIndex || 0) !== filter.voiceIndex)
      return false;
    const ns = voiceOf(score, sel)[sel.noteIndex];
    return !!ns && (filter.kind === undefined || kindOf(ns) === filter.kind);
  });
}

// ---------------------------------------------------------------------------------------------
// Editing
// ---------------------------------------------------------------------------------------------

/**
 * Removes the selected items and closes the gap: what follows in the bar moves back and the
 * bar is topped up with rests at its end. Items inside a tuplet are left alone, since pulling
 * a tuplet apart would leave its arithmetic broken.
 */
export function removeRange(
  score: Score,
  selection: NoteSelection[],
): { score: Score; cursor: NoteSelection | null } {
  const groups = new Map<string, NoteSelection[]>();

  for (const sel of selection) {
    const key = `${sel.partIndex}:${sel.staffIndex}:${sel.measureIndex}:${sel.voiceIndex || 0}`;
    groups.set(key, [...(groups.get(key) ?? []), sel]);
  }

  let result = score;
  let cursor: NoteSelection | null = null;

  for (const sels of groups.values()) {
    const { partIndex, staffIndex, measureIndex } = sels[0];
    const vIdx = sels[0].voiceIndex || 0;
    const measure = result.parts[partIndex]?.staves[staffIndex]?.measures[measureIndex];
    const voice = measure?.getVoice(vIdx);
    if (!measure || !voice) continue;

    const drop = new Set(sels.filter((s) => !voice[s.noteIndex]?.tuplet).map((s) => s.noteIndex));
    if (drop.size === 0) continue;

    const filteredVoice = voice.filter((_, i) => !drop.has(i));
    const refilled = measure
      .withVoice(vIdx, filteredVoice)
      .ensureIsValid(vIdx, result.getTimeSignatureAt(measureIndex));
    result = result.replaceMeasure(partIndex, staffIndex, measureIndex, refilled);

    const firstDropped = Math.min(...drop);
    const refilledVoice = refilled.getVoice(vIdx) ?? [];
    const candidate = {
      ...sels[0],
      noteIndex: Math.min(firstDropped, Math.max(0, refilledVoice.length - 1)),
      pitchIndex: undefined,
    };

    if (
      !cursor ||
      candidate.measureIndex < cursor.measureIndex ||
      (candidate.measureIndex === cursor.measureIndex && candidate.noteIndex < cursor.noteIndex)
    ) {
      cursor = candidate;
    }
  }

  return { score: result, cursor };
}

const LETTERS = 'CDEFGAB';

/**
 * Alt+number: adds the interval of that number above the chord's top note — 3 a third, 5 a
 * fifth — counted in letter names and spelt the way the key has them, as MuseScore does.
 */
export function addIntervalAbove(
  ns: NoteSet,
  interval: number,
  keySignature?: KeySignature,
): NoteSet {
  const top = topPitch(ns);
  if (ns.isRest || !top || interval < 2) return ns;

  const absolute = top.getAbsoluteDiatonicStep() + (interval - 1);
  const step = ((absolute % 7) + 7) % 7;
  const pitch: Pitch = Pitch.fromNoteName(LETTERS[step], Math.floor(absolute / 7)).withAlter(
    keySignatureAlters(keySignature).get(step) ?? 0,
  );

  if (ns.notes.some((n) => n.pitch?.midiNumber === pitch.midiNumber)) return ns;
  return ns.withNotes([...ns.notes, new Note(ns.duration, pitch, false, ns.dotCount)]);
}

/** The usual "in the time of" for an n-tuplet: 3 in 2, 5 in 4, 2 in 3 and so on. */
export function tupletNormal(actual: number): number {
  const normals: Record<number, number> = { 2: 3, 3: 2, 4: 3, 5: 4, 6: 4, 7: 4, 8: 6, 9: 8 };
  return normals[actual] ?? Math.max(1, 2 ** Math.floor(Math.log2(actual)));
}

const DURATION_ORDER: Duration[] = [
  Duration.Breve,
  Duration.Whole,
  Duration.Half,
  Duration.Quarter,
  Duration.Eighth,
  Duration.Sixteenth,
  Duration.ThirtySecond,
  Duration.SixtyFourth,
  Duration.OneHundredTwentyEighth,
  Duration.TwoHundredFiftySixth,
];

/** The next shorter note value — a tuplet's notes when it is made from one note. */
export function halfDuration(duration: Duration): Duration {
  const index = DURATION_ORDER.indexOf(duration);
  return index >= 0 && index < DURATION_ORDER.length - 1 ? DURATION_ORDER[index + 1] : duration;
}
