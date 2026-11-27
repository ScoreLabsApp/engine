import { Score } from '../../models/Score';
import { NoteSelection } from '../hooks/types';

const samePosition = (a: NoteSelection, b: NoteSelection) =>
  a.partIndex === b.partIndex &&
  a.staffIndex === b.staffIndex &&
  a.measureIndex === b.measureIndex &&
  (a.voiceIndex || 0) === (b.voiceIndex || 0) &&
  a.noteIndex === b.noteIndex;

function neighbour(score: Score, edge: NoteSelection, forward: boolean): NoteSelection | null {
  const staff = score.parts[edge.partIndex]?.staves[edge.staffIndex];
  if (!staff) return null;

  const vIdx = edge.voiceIndex || 0;
  const voice = staff.measures[edge.measureIndex]?.getVoice(vIdx) || [];

  if (forward && edge.noteIndex < voice.length - 1) {
    return { ...edge, noteIndex: edge.noteIndex + 1 };
  }
  if (forward && edge.measureIndex < staff.measures.length - 1) {
    const nextVoice = staff.measures[edge.measureIndex + 1]?.getVoice(vIdx);

    if (nextVoice && nextVoice.length > 0) {
      return { ...edge, measureIndex: edge.measureIndex + 1, noteIndex: 0 };
    }
    return null;
  }
  if (!forward && edge.noteIndex > 0) {
    return { ...edge, noteIndex: edge.noteIndex - 1 };
  }
  if (!forward && edge.measureIndex > 0) {
    const prev = staff.measures[edge.measureIndex - 1]?.getVoice(vIdx) || [];

    if (prev.length > 0) {
      return { ...edge, measureIndex: edge.measureIndex - 1, noteIndex: prev.length - 1 };
    }
  }
  return null;
}

/**
 * Shift+Arrow along a voice, the way a text caret extends a selection: the anchor stays put
 * and the far end moves — away from the anchor to grow, back towards it to shrink.
 *
 * `selection` is in reading order. `anchor` is where the extension began; when it is not
 * one of the selection's ends (a drag, a click, nothing yet) the end opposite the direction
 * of travel is taken, so a first Shift+Arrow always grows.
 */
export function extendSelection(
  score: Score,
  selection: NoteSelection[],
  anchor: NoteSelection | null,
  forward: boolean,
): { selection: NoteSelection[]; anchor: NoteSelection } | null {
  if (selection.length === 0) return null;

  const first = selection[0];
  const last = selection[selection.length - 1];
  const anchorAtStart =
    anchor && selection.length > 1
      ? samePosition(anchor, first)
        ? true
        : samePosition(anchor, last)
          ? false
          : forward
      : forward;
  const fixed = anchorAtStart ? first : last;

  // Moving back towards the anchor gives up the far end.
  if (selection.length > 1 && forward !== anchorAtStart) {
    return {
      selection: anchorAtStart ? selection.slice(0, -1) : selection.slice(1),
      anchor: fixed,
    };
  }

  const next = neighbour(score, forward ? last : first, forward);
  if (!next) return null;

  return { selection: forward ? [...selection, next] : [next, ...selection], anchor: fixed };
}
