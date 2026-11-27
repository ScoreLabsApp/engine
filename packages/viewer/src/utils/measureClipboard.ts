import { Measure } from '../../models/Measure';
import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';
import { Clef, KeySignature, TimeSignature } from '../../models/types';
import { MusicalLocation, NoteSelection } from '../hooks/types';
import { getNoteFromScore } from './scoreUtils';

/**
 * Copy / cut / paste of whole measures.
 *
 * The rule everything here follows: a copied measure carries *music*, not *context*. The
 * notes, their lyrics and the barline come from the clipboard; the clef, key and meter in
 * force at the destination stay as they are, because those keep reading forward into every
 * measure that follows the paste. Writing them blindly is what used to make a pasted measure
 * grow a redundant clef, and what let a paste silently re-meter the rest of the score.
 *
 * The one exception is a paste that runs off the end of the score: the appended measures are
 * new, nothing follows them, so a copied key or time signature is carried over there.
 */

export interface CopiedMeasureStaffData {
  partIndex: number;
  staffIndex: number;
  /**
   * Position of the source staff in `score.getAllStaves()`. Staves are aligned on paste by
   * this flat index — part/staff pairs cannot be offset independently, since parts hold
   * different numbers of staves.
   */
  staffOrder: number;
  measure: Measure;
  /** Clef in force on the source staff just *before* this measure. */
  clefBefore: Clef;
}

export interface CopiedMeasureColumn {
  measureIndex: number;
  staves: CopiedMeasureStaffData[];
  keySignature?: KeySignature;
  timeSignature?: TimeSignature;
}

/**
 * The clef in force on a staff at `measureIndex`, i.e. the staff's own clef updated by every
 * clef change up to and including that measure. Pass -1 for the clef the staff starts in.
 */
export function getEffectiveClefAt(
  score: Score,
  partIndex: number,
  staffIndex: number,
  measureIndex: number,
): Clef {
  const part = score.parts[partIndex];
  const staff = part?.staves[staffIndex];
  if (!part || !staff) return Clef.Treble;

  // A mirror (a tab staff showing another staff's music) has no measures of its own, so its
  // clef changes are read from the staff it mirrors while the clef it starts in is its own.
  const source = part.staves[part.resolveStaffIndex(staffIndex)] ?? staff;
  let clef = staff.clef;

  for (let i = 0; i <= measureIndex && i < source.measures.length; i++) {
    const measureClef = source.measures[i]?.clef;
    if (measureClef) clef = measureClef;
  }
  return clef;
}

/** True when the selection covers whole measures rather than individual notes. */
export function isMeasureLevelSelection(
  score: Score,
  selection: NoteSelection[],
  isFullMeasureSelection: boolean,
): boolean {
  if (selection.length === 0) return false;
  if (isFullMeasureSelection) return true;

  const selectedNotesPerMeasure = new Map<string, Set<string>>();

  for (const sel of selection) {
    const key = `${sel.partIndex}-${sel.staffIndex}-${sel.measureIndex}`;
    if (!selectedNotesPerMeasure.has(key)) selectedNotesPerMeasure.set(key, new Set());
    selectedNotesPerMeasure.get(key)!.add(`${sel.voiceIndex || 0}-${sel.noteIndex}`);
  }

  for (const [key, selected] of selectedNotesPerMeasure.entries()) {
    const [pIdx, sIdx, mIdx] = key.split('-').map(Number);
    const measure = score.parts[pIdx]?.staves[sIdx]?.measures[mIdx];
    if (!measure) return false;
    const totalNotes = measure.voices.reduce((acc, voice) => acc + voice.length, 0);

    if (totalNotes > 0 && selected.size < totalNotes) return false;
  }
  return true;
}

/** The note sets a note-level selection refers to, in score order. */
export function copySelectedNotes(score: Score, selection: NoteSelection[]): NoteSet[] {
  const notes: NoteSet[] = [];

  for (const sel of sortSelection(selection)) {
    const noteSet = getNoteFromScore(score, sel);
    if (noteSet) notes.push(noteSet);
  }
  return notes;
}

export function sortSelection(selection: NoteSelection[]): NoteSelection[] {
  return [...selection].sort((a, b) => {
    if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
    if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
    if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
    return a.noteIndex - b.noteIndex;
  });
}

/** Snapshot of the selected measures, one column per measure index. */
export function copyMeasureColumns(
  score: Score,
  selection: NoteSelection[],
  isFullMeasureSelection: boolean,
): CopiedMeasureColumn[] {
  const allStaves = score.getAllStaves();
  const orderOf = (partIndex: number, staffIndex: number) =>
    allStaves.findIndex((s) => s.partIndex === partIndex && s.staffIndex === staffIndex);

  const measureIndices = Array.from(new Set(selection.map((s) => s.measureIndex))).sort(
    (a, b) => a - b,
  );
  const columns: CopiedMeasureColumn[] = [];

  for (const mIdx of measureIndices) {
    const selForMeasure = selection.filter((s) => s.measureIndex === mIdx);
    const selectedOrders = Array.from(
      new Set(selForMeasure.map((s) => orderOf(s.partIndex, s.staffIndex))),
    )
      .filter((order) => order !== -1)
      .sort((a, b) => a - b);

    if (selectedOrders.length === 0) continue;

    // A whole-measure selection copies the block of staves it spans, gaps included, so a
    // staff whose measure happens to be empty does not shift the ones below it on paste.
    const orders = isFullMeasureSelection
      ? Array.from(
          { length: selectedOrders[selectedOrders.length - 1] - selectedOrders[0] + 1 },
          (_, i) => selectedOrders[0] + i,
        )
      : selectedOrders;

    const staves: CopiedMeasureStaffData[] = [];

    for (const order of orders) {
      const entry = allStaves[order];
      if (!entry) continue;
      const measure = entry.staff.measures[mIdx];
      if (!measure) continue;

      staves.push({
        partIndex: entry.partIndex,
        staffIndex: entry.staffIndex,
        staffOrder: order,
        measure,
        clefBefore: getEffectiveClefAt(score, entry.partIndex, entry.staffIndex, mIdx - 1),
      });
    }

    if (staves.length === 0) continue;

    columns.push({
      measureIndex: mIdx,
      staves,
      keySignature: score.getKeySignatureAt(mIdx),
      timeSignature: score.getTimeSignatureAt(mIdx),
    });
  }
  return columns;
}

/** Empties the measures a cut took, leaving their clef, key and barline in place. */
export function clearCopiedMeasures(score: Score, columns: CopiedMeasureColumn[]): Score {
  return columns.reduce(
    (acc, col) =>
      col.staves.reduce(
        (staffAcc, staffData) =>
          staffAcc.resetMeasure(staffData.partIndex, staffData.staffIndex, col.measureIndex),
        acc,
      ),
    score,
  );
}

const isSameTimeSignature = (a?: TimeSignature, b?: TimeSignature): boolean =>
  !!a && !!b && a.beats === b.beats && a.beatType === b.beatType;

const isSameKeySignature = (a?: KeySignature, b?: KeySignature): boolean =>
  !!a && !!b && a.fifths === b.fifths;

/** Trims or pads each voice that no longer matches the meter it is being pasted into. */
function fitToMeter(
  measure: Measure,
  timeSignature: TimeSignature,
  isPickup: boolean = false,
): Measure {
  if (isPickup) return measure;
  const expected = (timeSignature.beats * 4) / timeSignature.beatType;
  let fitted = measure;

  for (let voiceIndex = 0; voiceIndex < measure.voices.length; voiceIndex++) {
    if (measure.voices[voiceIndex].length === 0) continue;
    const duration = fitted.getTotalDuration(voiceIndex, timeSignature);

    if (Math.abs(duration - expected) > 0.001) {
      fitted = fitted.ensureIsValid(voiceIndex, timeSignature);
    }
  }
  return fitted;
}

/**
 * Writes copied measures into the score starting at `target`, and returns the resulting score
 * together with a selection covering what was pasted.
 */
export function pasteMeasureColumns(
  score: Score,
  columns: CopiedMeasureColumn[],
  target: MusicalLocation,
): { score: Score; selection: NoteSelection[] } {
  if (columns.length === 0) return { score, selection: [] };

  const allStaves = score.getAllStaves();
  const targetOrder = allStaves.findIndex(
    (s) => s.partIndex === target.partIndex && s.staffIndex === target.staffIndex,
  );
  const sourceOrders = columns.flatMap((col) => col.staves.map((s) => s.staffOrder));
  if (targetOrder === -1 || sourceOrders.length === 0) return { score, selection: [] };

  const minSourceOrder = Math.min(...sourceOrders);
  const measureCountBefore = score.getMeasureCount();
  const clefsInForce = new Map<number, Clef>();
  const pastedAt: Array<{ order: number; measureIndex: number }> = [];
  let newScore = score;

  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    const destMIdx = target.measureIndex + i;

    while (newScore.getMeasureCount() <= destMIdx) {
      newScore = newScore.addMeasureAtTheEnd();
    }

    // Only measures this paste appended are free of a "rest of the score" to disturb, so only
    // there does the copied key/meter get carried over.
    const isAppended = destMIdx >= measureCountBefore;
    const keySigBefore = newScore.getKeySignatureAt(destMIdx - 1);
    const tsBefore = newScore.getTimeSignatureAt(destMIdx - 1);
    const needKeySigChange =
      isAppended &&
      Boolean(col.keySignature) &&
      !isSameKeySignature(col.keySignature, keySigBefore);
    const needTimeSigChange =
      isAppended && Boolean(col.timeSignature) && !isSameTimeSignature(col.timeSignature, tsBefore);
    const destTimeSignature = needTimeSigChange
      ? col.timeSignature!
      : newScore.getTimeSignatureAt(destMIdx);

    const pendingWrites: Array<{
      partIndex: number;
      staffIndex: number;
      measureIndex: number;
      measure: Measure;
    }> = [];

    for (const staffData of col.staves) {
      const destOrder = targetOrder + (staffData.staffOrder - minSourceOrder);
      const dest = allStaves[destOrder];
      if (!dest) continue;
      const destStaffIndex = newScore.resolveStaffIndex(dest.partIndex, dest.staffIndex);
      const existing = newScore.parts[dest.partIndex]?.staves[destStaffIndex]?.measures[destMIdx];
      const source = staffData.measure;

      const clefInForce =
        clefsInForce.get(destOrder) ??
        getEffectiveClefAt(newScore, dest.partIndex, dest.staffIndex, destMIdx - 1);

      // A clef change already written at the destination stays put — it governs every later
      // measure too. Otherwise a clef is written only when the copied measure was itself a
      // clef change and that clef is not already the one in force here.
      const sourceClefChange =
        source.clef && source.clef !== staffData.clefBefore ? source.clef : undefined;
      const clef =
        existing?.clef ??
        (sourceClefChange && sourceClefChange !== clefInForce ? sourceClefChange : undefined);
      clefsInForce.set(destOrder, clef ?? clefInForce);

      const written = fitToMeter(
        new Measure(
          source.voices,
          needKeySigChange ? col.keySignature : existing?.keySignature,
          clef,
          source.staffText,
          source.multiMeasureRestCount,
          source.barlineStyle,
          undefined,
          // Staff spacing and pickup status belong to where the measure sits, not to the
          // music that was copied into it.
          existing?.staffDistance,
          existing?.isPickup,
        ),
        destTimeSignature,
        // A pickup measure is short on purpose, so it is never padded out to a full bar.
        Boolean(existing?.isPickup),
      );

      pendingWrites.push({
        partIndex: dest.partIndex,
        staffIndex: destStaffIndex,
        measureIndex: destMIdx,
        measure: written,
      });
      pastedAt.push({ order: destOrder, measureIndex: destMIdx });
    }

    if (pendingWrites.length === 1) {
      const w = pendingWrites[0];
      newScore = newScore.replaceMeasure(w.partIndex, w.staffIndex, w.measureIndex, w.measure);
    } else if (pendingWrites.length > 1) {
      const byPart = new Map<number, Map<number, Map<number, Measure>>>();

      for (const w of pendingWrites) {
        let byStaff = byPart.get(w.partIndex);

        if (!byStaff) {
          byStaff = new Map();
          byPart.set(w.partIndex, byStaff);
        }

        let byMeasure = byStaff.get(w.staffIndex);

        if (!byMeasure) {
          byMeasure = new Map();
          byStaff.set(w.staffIndex, byMeasure);
        }
        byMeasure.set(w.measureIndex, w.measure);
      }

      const updatedParts = newScore.parts.map((part, pIdx) => {
        const byStaff = byPart.get(pIdx);
        if (!byStaff) return part;
        const updatedStaves = part.staves.map((staff, sIdx) => {
          const byMeasure = byStaff.get(sIdx);
          if (!byMeasure) return staff;
          const updatedMeasures = staff.measures.slice();
          byMeasure.forEach((m, mIdx) => {
            updatedMeasures[mIdx] = m;
          });
          return staff.withMeasures(updatedMeasures);
        });
        return part.withStaves(updatedStaves);
      });
      newScore = newScore.withParts(updatedParts);
    }

    if (needKeySigChange || needTimeSigChange) {
      newScore = newScore.updateMeasureSignatures(destMIdx, {
        keySignature: needKeySigChange ? col.keySignature : undefined,
        timeSignature: needTimeSigChange ? col.timeSignature : undefined,
      });
    }
  }

  newScore = settleClefAfterPaste(
    newScore,
    score,
    allStaves,
    clefsInForce,
    target.measureIndex + columns.length,
  );
  return { score: newScore, selection: buildMeasureSelection(newScore, pastedAt) };
}

/**
 * Keeps a clef change that came in with the paste from repainting the rest of the staff: the
 * first measure past the paste gets back the clef it was reading in. The mirror case is a
 * clef mark there that the paste just made redundant — that one is dropped, since a clef is
 * only ever drawn where it changes something.
 */
function settleClefAfterPaste(
  score: Score,
  scoreBeforePaste: Score,
  allStaves: ReturnType<Score['getAllStaves']>,
  clefsInForce: Map<number, Clef>,
  afterMeasureIndex: number,
): Score {
  if (afterMeasureIndex >= scoreBeforePaste.getMeasureCount()) return score;
  let settled = score;

  for (const [staffOrder, clefNowInForce] of clefsInForce) {
    const staff = allStaves[staffOrder];
    if (!staff) continue;
    const resolved = settled.resolveStaffIndex(staff.partIndex, staff.staffIndex);
    const after = settled.parts[staff.partIndex]?.staves[resolved]?.measures[afterMeasureIndex];
    if (!after) continue;

    const clefBeforePaste = getEffectiveClefAt(
      scoreBeforePaste,
      staff.partIndex,
      staff.staffIndex,
      afterMeasureIndex,
    );

    if (after.clef ? after.clef === clefNowInForce : clefNowInForce !== clefBeforePaste) {
      settled = settled.replaceMeasure(
        staff.partIndex,
        staff.staffIndex,
        afterMeasureIndex,
        after.withClef(after.clef ? undefined : clefBeforePaste),
      );
    }
  }
  return settled;
}

/** A whole-measure selection over the measures that were just written. */
function buildMeasureSelection(
  score: Score,
  pastedAt: Array<{ order: number; measureIndex: number }>,
): NoteSelection[] {
  const allStaves = score.getAllStaves();
  const selection: NoteSelection[] = [];

  for (const { order, measureIndex } of pastedAt) {
    const entry = allStaves[order];
    if (!entry) continue;
    const measure = entry.staff.measures[measureIndex];
    if (!measure) continue;
    const base = { partIndex: entry.partIndex, staffIndex: entry.staffIndex, measureIndex };
    let noteCount = 0;

    measure.voices.forEach((voice, voiceIndex) => {
      voice.forEach((_, noteIndex) => {
        noteCount++;
        selection.push({ ...base, noteIndex, voiceIndex });
      });
    });

    if (noteCount === 0) selection.push({ ...base, noteIndex: 0, voiceIndex: 0 });
  }
  return selection;
}
