import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';
import { Duration, calculateDurationValue, decomposeDuration } from '../../models/types';
import { NoteSelection } from '../hooks/types';

const EPSILON = 0.001;

export interface EnteredNote {
  score: Score;
  /** Where the entered note starts — the note arrows and accidentals should act on next. */
  entered: NoteSelection;
  /** The slot the next typed note goes into. */
  cursor: NoteSelection;
}

/** Length of a bar in quarter notes. */
function barLength(score: Score, measureIndex: number): number {
  const ts = score.getTimeSignatureAt(measureIndex);
  return (ts.beats * 4) / ts.beatType;
}

function voiceAt(score: Score, sel: NoteSelection): NoteSet[] | undefined {
  return score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex]?.getVoice(
    sel.voiceIndex || 0,
  );
}

/**
 * A bar whose voice is shorter than its meter (an import that missed notes, or a bar the person
 * is still filling) gets silent rests for the missing time, so typing can carry on into it. A
 * pickup may be short on purpose, so it is left alone.
 */
function padShortBar(score: Score, sel: NoteSelection): Score {
  const measure = score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
  if (!measure) return score;

  const vIdx = sel.voiceIndex || 0;
  const ts = score.getTimeSignatureAt(sel.measureIndex);
  const isPickup = !!(score.measureMetadata[sel.measureIndex]?.isPickup || measure.isPickup);
  if (
    isPickup ||
    measure.getTotalDuration(vIdx, ts) >= barLength(score, sel.measureIndex) - EPSILON
  )
    return score;

  return score.replaceMeasure(
    sel.partIndex,
    sel.staffIndex,
    sel.measureIndex,
    measure.ensureIsValid(vIdx, ts),
  );
}

/**
 * The slot after `sel`: the next item in its voice, else the first of the next bar. At the end
 * of the movement a bar is added, so typing never runs off the end of the score. Leaving the
 * last note of a short bar lands on the silence that fills its missing time.
 */
export function nextEntrySlot(
  score: Score,
  sel: NoteSelection,
): { score: Score; sel: NoteSelection } {
  if (sel.noteIndex >= (voiceAt(score, sel) || []).length - 1) {
    const padded = padShortBar(score, sel);
    const paddedVoice = voiceAt(padded, sel) || [];

    if (sel.noteIndex < paddedVoice.length - 1) {
      return {
        score: padded,
        sel: { ...sel, noteIndex: sel.noteIndex + 1, pitchIndex: undefined },
      };
    }
    score = padded;
  }

  const voice = voiceAt(score, sel) || [];

  if (sel.noteIndex < voice.length - 1) {
    return { score, sel: { ...sel, noteIndex: sel.noteIndex + 1, pitchIndex: undefined } };
  }

  const movement = score.getMovementAt(sel.measureIndex);
  const staff = score.parts[sel.partIndex]?.staves[sel.staffIndex];
  const isLastBar = movement
    ? sel.measureIndex === movement.endMeasureIndex
    : sel.measureIndex === (staff?.measures.length ?? 0) - 1;

  if (!isLastBar) {
    const candidate: NoteSelection = {
      ...sel,
      measureIndex: sel.measureIndex + 1,
      noteIndex: 0,
      pitchIndex: undefined,
    };
    return {
      score,
      sel: voiceAt(score, candidate)?.length ? candidate : { ...candidate, voiceIndex: 0 },
    };
  }

  const res = score.addMeasureToEndOfMovement(movement ? movement.index : 0);
  const candidate: NoteSelection = {
    ...sel,
    measureIndex: res.newMeasureIndex,
    noteIndex: 0,
    pitchIndex: undefined,
  };

  return {
    score: res.score,
    sel: voiceAt(res.score, candidate)?.length ? candidate : { ...candidate, voiceIndex: 0 },
  };
}

/**
 * Writes `note` at `sel` with the given duration, the way a typed note lands in overwrite mode.
 *
 * The duration is always the one asked for. A note longer than what is left of the bar is
 * split at the barline and tied over, as MuseScore and Dorico do, instead of being cut short
 * — adding a bar at the end of the movement if it has to. Without `tieOverBarline` (free-style
 * layouts), or inside a tuplet, it is instead cut to fill what is left of the bar.
 */
export function enterNote(
  score: Score,
  sel: NoteSelection,
  note: NoteSet,
  duration: Duration,
  dotCount: number,
  { tieOverBarline = true }: { tieOverBarline?: boolean } = {},
): EnteredNote {
  const vIdx = sel.voiceIndex || 0;
  const measure = score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
  const target = voiceAt(score, sel)?.[sel.noteIndex];

  if (!measure || !target) return { score, entered: sel, cursor: sel };

  const requested = calculateDurationValue(duration, dotCount);
  const remaining = barLength(score, sel.measureIndex) - measure.getNoteOffset(vIdx, sel.noteIndex);
  const fits = requested <= remaining + EPSILON;

  if (fits || !tieOverBarline || target.tuplet || note.tuplet) {
    const [cut] = fits ? [] : decomposeDuration(remaining);

    // A note that is shorter than the silence it replaces leaves the rest of that silence
    // behind, so the bar keeps its length and typing carries on after the note.
    const leftover =
      target.isRest && fits && !target.tuplet && !note.tuplet
        ? target.getDurationValue() - requested
        : 0;

    // That leftover is written below. `replaceNote` must not write its own gap as well, or the
    // silence is counted twice and the bar overflows, pushing everything after it along.
    let placed = score.replaceNote(
      sel.partIndex,
      sel.staffIndex,
      sel.measureIndex,
      sel.noteIndex,
      cut ? note.withDuration(cut.duration, cut.dotCount) : note.withDuration(duration, dotCount),
      vIdx,
      leftover > EPSILON,
    );

    if (placed === score && target.isRest) {
      placed = score.replaceNote(
        sel.partIndex,
        sel.staffIndex,
        sel.measureIndex,
        sel.noteIndex,
        note.withDuration(target.duration, target.dotCount),
        vIdx,
      );
    }

    if (leftover > EPSILON) {
      decomposeDuration(leftover).forEach((piece, i) => {
        placed = placed.insertNote(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex + 1 + i,
          target.withRest(true).withDuration(piece.duration, piece.dotCount),
          vIdx,
          false,
        );
      });
    }

    const next = nextEntrySlot(placed, sel);

    return { score: next.score, entered: sel, cursor: next.sel };
  }

  // Lay the note down piece by piece, each piece tied to the next.
  let current = score;
  let pos: NoteSelection = { ...sel, pitchIndex: undefined };
  let left = requested;
  let last: NoteSelection = pos;

  while (left > EPSILON) {
    const bar = current.parts[pos.partIndex].staves[pos.staffIndex].measures[pos.measureIndex];
    const room = barLength(current, pos.measureIndex) - bar.getNoteOffset(vIdx, pos.noteIndex);
    const pieces = decomposeDuration(Math.min(left, room));
    if (pieces.length === 0) break;

    for (const piece of pieces) {
      left -= piece.val;
      current = current.replaceNote(
        pos.partIndex,
        pos.staffIndex,
        pos.measureIndex,
        pos.noteIndex,
        note.withDuration(piece.duration, piece.dotCount).withTie(left > EPSILON),
        vIdx,
      );
      last = pos;
      if (left <= EPSILON) break;

      const next = nextEntrySlot(current, pos);
      current = next.score;
      pos = next.sel;

      // An added bar may not carry this voice; stop at the barline rather than tie into nothing.
      if (!voiceAt(current, pos)?.[pos.noteIndex]) {
        current = current.replaceNote(
          last.partIndex,
          last.staffIndex,
          last.measureIndex,
          last.noteIndex,
          voiceAt(current, last)![last.noteIndex].withTie(false),
          vIdx,
        );
        left = 0;
        break;
      }
    }
  }

  const next = nextEntrySlot(current, last);

  return { score: next.score, entered: sel, cursor: next.sel };
}
