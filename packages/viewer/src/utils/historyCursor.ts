import { Measure } from '../../models/Measure';
import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';
import { NoteSelection } from '../hooks/types';

/**
 * What a note is, ignoring how it is beamed. Beaming is recomputed across the whole bar after
 * any edit, so comparing it would flag every note before the one that actually changed.
 */
function signature(ns: NoteSet): string {
  return JSON.stringify(
    ns.notes.map((n) => {
      const { beamGroup: _group, beamLevels: _levels, ...rest } = n.toJSON();
      return rest;
    }),
  );
}

/** The first place `staffIndex` of `partIndex` reads differently in `next` than in `prev`. */
function firstChangeInStaff(
  prev: Score,
  next: Score,
  partIndex: number,
  staffIndex: number,
  voiceIndex: number,
): NoteSelection | null {
  const before = prev.parts[partIndex]?.staves[staffIndex]?.measures;
  const after = next.parts[partIndex]?.staves[staffIndex]?.measures;
  if (!before || !after) return null;

  for (let m = 0; m < Math.max(before.length, after.length); m++) {
    if (before[m] === after[m]) continue;
    const base = { partIndex, staffIndex, voiceIndex, pitchIndex: undefined };

    // Bars went away: land on the end of what is left.
    if (m >= after.length) {
      const last = after.length - 1;
      const voice = after[last]?.getVoice(voiceIndex) ?? [];

      return { ...base, measureIndex: last, noteIndex: Math.max(0, voice.length - 1) };
    }

    const was = before[m]?.getVoice(voiceIndex) ?? [];
    const now = after[m].getVoice(voiceIndex) ?? [];

    for (let n = 0; n < now.length; n++) {
      if (!was[n] || signature(was[n]) !== signature(now[n])) {
        return { ...base, measureIndex: m, noteIndex: n };
      }
    }

    if (was.length !== now.length && now.length > 0) {
      return { ...base, measureIndex: m, noteIndex: now.length - 1 };
    }
  }

  return null;
}

function isValid(score: Score, sel: NoteSelection): boolean {
  return !!score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex]?.getVoice(
    sel.voiceIndex || 0,
  )?.[sel.noteIndex];
}

/** The nearest position that exists in `score`, walking back from `sel`. */
function clamp(score: Score, sel: NoteSelection): NoteSelection | null {
  const partIndex = Math.min(sel.partIndex, score.parts.length - 1);
  const staves = score.parts[partIndex]?.staves ?? [];
  const staffIndex = Math.min(sel.staffIndex, staves.length - 1);
  const measures = staves[staffIndex]?.measures ?? [];
  if (partIndex < 0 || staffIndex < 0 || measures.length === 0) return null;

  const measureIndex = Math.min(sel.measureIndex, measures.length - 1);
  const measure = measures[measureIndex];
  const requestedVoice = sel.voiceIndex || 0;
  const voiceIndex = measure.getVoice(requestedVoice)?.length ? requestedVoice : 0;
  const voice = measure.getVoice(voiceIndex) ?? [];
  if (voice.length === 0) return null;

  return {
    partIndex,
    staffIndex,
    measureIndex,
    voiceIndex,
    noteIndex: Math.min(sel.noteIndex, voice.length - 1),
  };
}

/**
 * Where the cursor belongs after undo or redo moved the score from `prev` to `next`: on the
 * first note that changed, so typing carries on from the spot the step touched, as it does in
 * MuseScore. The selected staff is looked at first, then every other one. When nothing in the
 * music changed, the selection stays, pulled back inside the score if it now points past it.
 */
export function cursorAfterHistoryStep(
  prev: Score,
  next: Score,
  selection: NoteSelection[],
): NoteSelection[] {
  const anchor = selection[0];
  const voiceIndex = anchor?.voiceIndex || 0;

  if (anchor) {
    const here = firstChangeInStaff(prev, next, anchor.partIndex, anchor.staffIndex, voiceIndex);
    if (here && isValid(next, here)) return [here];
  }

  for (let p = 0; p < next.parts.length; p++) {
    for (let s = 0; s < next.parts[p].staves.length; s++) {
      if (anchor && p === anchor.partIndex && s === anchor.staffIndex) continue;
      const there = firstChangeInStaff(prev, next, p, s, 0);
      if (there && isValid(next, there)) return [there];
    }
  }

  if (selection.every((sel) => isValid(next, sel))) return selection;
  const clamped = anchor && clamp(next, anchor);

  return clamped ? [clamped] : [];
}

const serializedMeasure = new WeakMap<Measure, string>();

function serializeMeasure(measure: Measure): string {
  let json = serializedMeasure.get(measure);

  if (json === undefined) {
    json = JSON.stringify(measure.toJSON());
    serializedMeasure.set(measure, json);
  }

  return json;
}

function sameMeasureContent(a: Measure, b: Measure): boolean {
  if (a === b) return true;
  if (!a || !b || a.voices.length !== b.voices.length) return false;
  for (let v = 0; v < a.voices.length; v++) {
    if (a.voices[v].length !== b.voices[v].length) return false;
  }
  return serializeMeasure(a) === serializeMeasure(b);
}

/**
 * Whether two scores hold the same document. Edits hand back a new score even when they
 * change nothing — an accidental on a rest, a duration a bar has no room for — and those
 * should not become undo steps.
 *
 * Uses structural equality and reference equality down to the measure level, avoiding
 * serializing the entire score into a massive JSON string.
 */
export function sameScoreContent(a: Score, b: Score): boolean {
  if (a === b) return true;

  if (
    a.title !== b.title ||
    a.composer !== b.composer ||
    a.arranger !== b.arranger ||
    a.lyricist !== b.lyricist ||
    a.subtitle !== b.subtitle ||
    a.copyright !== b.copyright ||
    a.date !== b.date ||
    a.dedication !== b.dedication ||
    a.genre !== b.genre ||
    a.bpm !== b.bpm ||
    a.swing !== b.swing ||
    a.tempoDuration !== b.tempoDuration ||
    a.tempoText !== b.tempoText ||
    a.tempoDotCount !== b.tempoDotCount ||
    a.hasCoverPage !== b.hasCoverPage ||
    a.isConcertPitch !== b.isConcertPitch ||
    a.showOriginalPdf !== b.showOriginalPdf ||
    a.keySignature?.fifths !== b.keySignature?.fifths ||
    a.timeSignature?.beats !== b.timeSignature?.beats ||
    a.timeSignature?.beatType !== b.timeSignature?.beatType
  ) {
    return false;
  }

  if (
    a.parts === b.parts &&
    a.measureMetadata === b.measureMetadata &&
    a.layoutConfig === b.layoutConfig
  ) {
    return true;
  }

  if (a.parts.length !== b.parts.length) return false;

  for (let p = 0; p < a.parts.length; p++) {
    const pA = a.parts[p];
    const pB = b.parts[p];
    if (pA === pB) continue;
    if (
      pA.name !== pB.name ||
      pA.abbreviation !== pB.abbreviation ||
      pA.staves.length !== pB.staves.length
    ) {
      return false;
    }

    for (let s = 0; s < pA.staves.length; s++) {
      const sA = pA.staves[s];
      const sB = pB.staves[s];
      if (sA === sB) continue;
      if (
        sA.clef !== sB.clef ||
        sA.lineCount !== sB.lineCount ||
        sA.capo !== sB.capo ||
        sA.mirror !== sB.mirror ||
        sA.sizeScale !== sB.sizeScale ||
        sA.measures.length !== sB.measures.length
      ) {
        return false;
      }

      for (let m = 0; m < sA.measures.length; m++) {
        const mA = sA.measures[m];
        const mB = sB.measures[m];
        if (mA === mB) continue;
        if (!sameMeasureContent(mA, mB)) {
          return false;
        }
      }
    }
  }

  if (a.measureMetadata !== b.measureMetadata) {
    if (a.measureMetadata.length !== b.measureMetadata.length) return false;
    if (JSON.stringify(a.measureMetadata) !== JSON.stringify(b.measureMetadata)) return false;
  }

  if (
    a.layoutConfig !== b.layoutConfig &&
    JSON.stringify(a.layoutConfig) !== JSON.stringify(b.layoutConfig)
  ) {
    return false;
  }
  if (
    a.scoreViews !== b.scoreViews &&
    JSON.stringify(a.scoreViews) !== JSON.stringify(b.scoreViews)
  ) {
    return false;
  }
  if (
    a.staffGroups !== b.staffGroups &&
    JSON.stringify(a.staffGroups) !== JSON.stringify(b.staffGroups)
  ) {
    return false;
  }
  if (a.mixer !== b.mixer && JSON.stringify(a.mixer) !== JSON.stringify(b.mixer)) {
    return false;
  }
  if (
    a.stageLayout !== b.stageLayout &&
    JSON.stringify(a.stageLayout) !== JSON.stringify(b.stageLayout)
  ) {
    return false;
  }

  return true;
}
