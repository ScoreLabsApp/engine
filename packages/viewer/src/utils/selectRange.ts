import { DIVISI_VOICE_OFFSET, OSSIA_VOICE_OFFSET } from '@scorelabs/core';

import { Score } from '../../models/Score';
import { NoteSelection } from '../hooks/types';

export const sameNotePosition = (a: NoteSelection, b: NoteSelection) =>
  a.partIndex === b.partIndex &&
  a.staffIndex === b.staffIndex &&
  a.measureIndex === b.measureIndex &&
  (a.voiceIndex || 0) === (b.voiceIndex || 0) &&
  a.noteIndex === b.noteIndex;

/** Where a note starts, as (measure, offset into it) — comparable across voices and staves. */
function onsetOf(score: Score, sel: NoteSelection): { measureIndex: number; offset: number } {
  const measure = score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
  const offset = measure ? measure.getNoteOffset(sel.voiceIndex || 0, sel.noteIndex) : 0;
  return { measureIndex: sel.measureIndex, offset };
}

const compareOnsets = (
  a: { measureIndex: number; offset: number },
  b: { measureIndex: number; offset: number },
) => a.measureIndex - b.measureIndex || a.offset - b.offset;

const staffOrder = (staves: ReturnType<Score['getAllStaves']>, sel: NoteSelection) =>
  staves.findIndex((s) => s.partIndex === sel.partIndex && s.staffIndex === sel.staffIndex);

/**
 * Shift+Click between two notes: everything that starts between them (or is still sounding
 * when the first one starts), in every voice of every staff from the anchor's staff to the
 * target's, in reading order. A range within one
 * staff therefore stays on that staff; one that crosses staves takes the staves in between.
 */
export function selectNoteRange(
  score: Score,
  anchor: NoteSelection,
  target: NoteSelection,
): NoteSelection[] {
  const a = onsetOf(score, anchor);
  const b = onsetOf(score, target);
  const [start, end] = compareOnsets(a, b) <= 0 ? [a, b] : [b, a];

  const staves = score.getAllStaves();
  const anchorStaff = staffOrder(staves, anchor);
  const targetStaff = staffOrder(staves, target);
  if (anchorStaff < 0 || targetStaff < 0) return [target];
  const firstStaff = Math.min(anchorStaff, targetStaff);
  const lastStaff = Math.max(anchorStaff, targetStaff);

  const result: NoteSelection[] = [];

  const aVoice = anchor.voiceIndex || 0;
  const bVoice = target.voiceIndex || 0;
  const isDivisiRange = aVoice >= DIVISI_VOICE_OFFSET && bVoice >= DIVISI_VOICE_OFFSET;
  const isOssiaRange =
    !isDivisiRange &&
    aVoice >= OSSIA_VOICE_OFFSET &&
    aVoice < DIVISI_VOICE_OFFSET &&
    bVoice >= OSSIA_VOICE_OFFSET &&
    bVoice < DIVISI_VOICE_OFFSET;
  const voiceOffset = isDivisiRange ? DIVISI_VOICE_OFFSET : isOssiaRange ? OSSIA_VOICE_OFFSET : 0;

  for (let mIdx = start.measureIndex; mIdx <= end.measureIndex; mIdx++) {
    for (let sIdx = firstStaff; sIdx <= lastStaff; sIdx++) {
      const { partIndex, staffIndex, staff } = staves[sIdx];
      const measure = staff.measures[mIdx];
      if (!measure) continue;

      const voicesToScan = isDivisiRange
        ? (measure.divisiVoices ?? [])
        : isOssiaRange
          ? (measure.ossiaVoices ?? [])
          : measure.voices;

      voicesToScan.forEach((voice, vIdx) => {
        const voiceIndex = voiceOffset + vIdx;
        let offset = 0;

        voice.forEach((noteSet, noteIndex) => {
          const onset = { measureIndex: mIdx, offset };
          offset += noteSet.getDurationValue();
          // Still sounding when the range starts, like a whole rest under a clicked beat.
          const overlapsStart = mIdx === start.measureIndex && offset > start.offset;

          if (
            (compareOnsets(onset, start) >= 0 || overlapsStart) &&
            compareOnsets(onset, end) <= 0
          ) {
            result.push({ partIndex, staffIndex, measureIndex: mIdx, noteIndex, voiceIndex });
          }
        });
      });
    }
  }

  return result.length > 0 ? result : [target];
}

/**
 * Every note of every staff in the measures from `anchorMeasure` to `targetMeasure`. An empty
 * measure (a chord chart's, say) is stood for by its first slot, as a plain click on it does,
 * so the range still shows and can be extended from.
 */
export function selectMeasureRange(
  score: Score,
  anchorMeasure: number,
  targetMeasure: number,
): NoteSelection[] {
  const startM = Math.min(anchorMeasure, targetMeasure);
  const endM = Math.max(anchorMeasure, targetMeasure);
  const staves = score.getAllStaves();
  const result: NoteSelection[] = [];

  for (let mIdx = startM; mIdx <= endM; mIdx++) {
    staves.forEach(({ partIndex, staffIndex, staff }) => {
      const measure = staff.measures[mIdx];
      if (!measure) return;
      const before = result.length;

      measure.voices.forEach((voice, voiceIndex) => {
        voice.forEach((_, noteIndex) => {
          result.push({ partIndex, staffIndex, measureIndex: mIdx, noteIndex, voiceIndex });
        });
      });
      if (result.length === before) {
        result.push({ partIndex, staffIndex, measureIndex: mIdx, noteIndex: 0, voiceIndex: 0 });
      }
    });
  }

  return result;
}

/**
 * Selects every note of every measure in a staff (or all staves of a part).
 */
export function selectStaff(score: Score, partIndex: number, staffIndex?: number): NoteSelection[] {
  const part = score.parts[partIndex];
  if (!part) return [];

  const hiddenSet = new Set(score.layoutConfig?.hiddenMovementIndices ?? []);
  const hiddenMeasureIndices = new Set<number>();

  if (hiddenSet.size > 0) {
    const allMvts = score.getMovements();
    allMvts.forEach((mvt) => {
      if (hiddenSet.has(mvt.index)) {
        for (let m = mvt.startMeasureIndex; m <= mvt.endMeasureIndex; m++) {
          hiddenMeasureIndices.add(m);
        }
      }
    });
  }

  const result: NoteSelection[] = [];
  const measureCount = score.getMeasureCount();
  const startStaff = staffIndex !== undefined ? staffIndex : 0;
  const endStaff = staffIndex !== undefined ? staffIndex : part.staves.length - 1;

  for (let sIdx = startStaff; sIdx <= endStaff; sIdx++) {
    const staff = part.staves[sIdx];
    if (!staff) continue;

    for (let mIdx = 0; mIdx < measureCount; mIdx++) {
      if (hiddenMeasureIndices.has(mIdx)) continue;
      const msr = staff.measures[mIdx];

      if (msr && msr.voices && msr.voices.length > 0) {
        let hasNotes = false;
        msr.voices.forEach((v, vIdx) => {
          if (v && v.length > 0) {
            hasNotes = true;
            v.forEach((_, nIdx) => {
              result.push({
                partIndex,
                staffIndex: sIdx,
                measureIndex: mIdx,
                noteIndex: nIdx,
                voiceIndex: vIdx,
              });
            });
          }
        });
        if (!hasNotes) {
          result.push({
            partIndex,
            staffIndex: sIdx,
            measureIndex: mIdx,
            noteIndex: 0,
            voiceIndex: 0,
          });
        }
      } else {
        result.push({
          partIndex,
          staffIndex: sIdx,
          measureIndex: mIdx,
          noteIndex: 0,
          voiceIndex: 0,
        });
      }
    }
  }

  return result;
}
