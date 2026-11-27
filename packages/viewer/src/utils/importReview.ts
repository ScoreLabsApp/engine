import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Clef, TimeSignature } from '../../models/types';

/**
 * Bars an import read with less confidence than this are offered for review. The confidence
 * model is calibrated so that bars below 0.5 are wrong most of the time (see the website's
 * pdfOcr/measureConfidence.ts).
 */
export const REVIEW_CONFIDENCE = 0.5;

/** One bar of an imported score that the person should look at, and why. */
export interface BarIssue {
  measureIndex: number;
  /**
   * How far the bar is from what its meter holds, counted in the meter's own beats (eighths
   * in 6/8, quarters in 3/4): positive when it holds too much, negative when too little.
   * `null` when every voice fits. Taken from the voice that is furthest off.
   */
  beatsOff: number | null;
  /** The import read this bar with low confidence and nobody has marked it as checked yet. */
  lowConfidence: boolean;
}

export interface AudioMeasureSpanInfo {
  measureIndex: number;
  startSec: number;
  endSec: number;
  confidence?: number;
}

/** What the importer stored on the score's layout about how it read each bar. */
export interface PdfImportLayout {
  measureSources?: unknown[];
  /** The import's confidence per bar (flat or per-lane), by bar index at import time. */
  measureConfidence?: (number | null)[] | (number | null)[][];
  /** Bars (by the top staff's measure uuid) the person marked as read correctly. */
  checkedBars?: string[];
  /** Original-audio `[startSec, endSec]` spans per bar for Audio-to-Score imports. */
  measureAudioSpans?: AudioMeasureSpanInfo[];
}

export const barConfidenceListOf = (
  raw: PdfImportLayout['measureConfidence'],
): (number | null)[] => {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  if (!Array.isArray(raw[0])) return raw as (number | null)[];
  const lanes = raw as (number | null)[][];
  const len = Math.max(0, ...lanes.map((l) => (Array.isArray(l) ? l.length : 0)));
  return Array.from({ length: len }, (_, m) => {
    let minVal: number | null = null;

    for (const lane of lanes) {
      const v = Array.isArray(lane) ? lane[m] : null;

      if (typeof v === 'number') {
        minVal = minVal === null ? v : Math.min(minVal, v);
      }
    }
    return minVal;
  });
};

export const pdfImportLayoutOf = (layoutConfig: unknown): PdfImportLayout | undefined => {
  const cfg = layoutConfig as Record<string, unknown> | undefined;
  const ocr = cfg?.pdfOcrV2 ?? cfg?.audioImportV1;
  return ocr && typeof ocr === 'object' ? (ocr as PdfImportLayout) : undefined;
};

export const importLayoutKeyOf = (layoutConfig: unknown): 'pdfOcrV2' | 'audioImportV1' => {
  const cfg = layoutConfig as Record<string, unknown> | undefined;
  if (cfg?.audioImportV1 && typeof cfg.audioImportV1 === 'object') return 'audioImportV1';
  return 'pdfOcrV2';
};

/** The id a bar is marked as checked under: its top staff's measure uuid. */
export const barCheckId = (score: Score, measureIndex: number): string | undefined =>
  score.parts[0]?.staves[0]?.measures[measureIndex]?.uuid;

const EPS = 0.001;

/** How far bar `measureIndex` is from its meter, in the meter's beats, or null if it fits. */
const barBeatsOff = (score: Score, measureIndex: number): number | null => {
  let worst: number | null = null;

  for (const part of score.parts) {
    for (const staff of part.staves) {
      if (staff.isMirror) continue;
      const measure = staff.measures[measureIndex];
      if (!measure || score.isMeasureValid(measure, measureIndex)) continue;

      const ts = measure.timeSignature ?? score.getTimeSignatureAt(measureIndex);
      const expected = ts ? (ts.beats * 4) / ts.beatType : 4;
      const toBeats = (ts?.beatType ?? 4) / 4;
      const isPickup = !!(score.measureMetadata[measureIndex]?.isPickup || measure.isPickup);
      const voiceCount = Math.max(1, measure.voices.length);

      for (let v = 0; v < voiceCount; v++) {
        const delta = measure.getTotalDuration(v, ts) - expected;
        // A pickup may be short; only an overfull one is wrong.
        if (Math.abs(delta) <= EPS || (isPickup && delta < 0)) continue;
        const beats = delta * toBeats;
        if (worst === null || Math.abs(beats) > Math.abs(worst)) worst = beats;
      }
    }
  }
  return worst;
};

/**
 * The bars of an imported score to review, in order: those whose notes do not add up to the
 * meter, and those the import was unsure of that have not been marked as checked.
 */
export const findBarIssues = (
  score: Score,
  options: {
    confidence?: (number | null)[];
    checked?: ReadonlySet<string>;
    threshold?: number;
  } = {},
): BarIssue[] => {
  const { confidence = [], checked, threshold = REVIEW_CONFIDENCE } = options;
  const barCount = Math.max(
    0,
    ...score.parts.flatMap((p) => p.staves.map((s) => s.measures.length)),
  );
  const issues: BarIssue[] = [];

  for (let i = 0; i < barCount; i++) {
    const c = confidence[i];
    const id = barCheckId(score, i);
    const lowConfidence =
      typeof c === 'number' && c < threshold && !(id !== undefined && checked?.has(id));
    const beatsOff = barBeatsOff(score, i);
    if (lowConfidence || beatsOff !== null)
      issues.push({ measureIndex: i, beatsOff, lowConfidence });
  }
  return issues;
};

const FRACTIONS: [number, string][] = [
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [3 / 8, '⅜'],
  [1 / 2, '½'],
  [5 / 8, '⅝'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [7 / 8, '⅞'],
];

/** `+1½`, `−¼`: a signed beat count as a musician would write it. */
export const formatBeatsOff = (beats: number): string => {
  const sign = beats < 0 ? '−' : '+';
  const abs = Math.abs(beats);
  const whole = Math.floor(abs + EPS);
  const rest = abs - whole;
  if (rest <= EPS) return `${sign}${whole}`;
  const frac = FRACTIONS.find(([v]) => Math.abs(v - rest) <= EPS);
  if (!frac) return `${sign}${Number(abs.toFixed(2))}`;
  if (whole === 0) return `${sign}${frac[1]}`;
  return `${sign}${whole}${frac[1]}`;
};

/**
 * The meter a short bar seems to be written in: its longest voice, counted in the bar's own
 * beat unit, when that is a whole number of beats (a 2-quarter bar in 4/4 is 2/4). Null when
 * the bar already has that many beats, or the content does not add up to whole beats.
 */
export const suggestedMeter = (
  score: Score,
  measureIndex: number,
): { beats: number; beatType: number } | null => {
  const ts = score.getTimeSignatureAt(measureIndex);
  const beatType = ts?.beatType ?? 4;
  const current = ts?.beats ?? 4;
  let longest = 0;

  for (const part of score.parts) {
    for (const staff of part.staves) {
      if (staff.isMirror) continue;
      const measure = staff.measures[measureIndex];
      if (!measure) continue;
      for (let v = 0; v < Math.max(1, measure.voices.length); v++) {
        longest = Math.max(longest, measure.getTotalDuration(v, ts));
      }
    }
  }

  const beats = (longest * beatType) / 4;

  if (Math.abs(beats - Math.round(beats)) > EPS || beats < 1 || Math.round(beats) === current) {
    return null;
  }
  return { beats: Math.round(beats), beatType };
};

/**
 * Sets the meter of one bar only. A meter carries forward to the bars after it, so the bar
 * after keeps the meter it had before, unless it states its own. Only the metadata changes:
 * rewriting the bar's signature would reflow the notes of the bars after it.
 */
export const withBarMeter = (score: Score, measureIndex: number, meter: TimeSignature): Score => {
  const before = score.getTimeSignatureAt(measureIndex);
  const following = measureIndex + 1;
  const movement = score.getMovementAt(measureIndex);
  const sameMovement = !movement || following <= movement.endMeasureIndex;

  let next = score.withMeasureMetadata(measureIndex, { timeSignature: meter });

  if (
    sameMovement &&
    following < score.getMeasureCount() &&
    !score.measureMetadata[following]?.timeSignature
  ) {
    next = next.withMeasureMetadata(following, { timeSignature: before });
  }
  return next;
};

/**
 * Fills every voice of bar `measureIndex` that is short of its meter with silent rests at its
 * end, as the autocorrect does for the whole score. A pickup is left as it is.
 */
export const fillBarWithRests = (score: Score, measureIndex: number): Score => {
  if (score.measureMetadata[measureIndex]?.isPickup) return score;
  const ts = score.getTimeSignatureAt(measureIndex);
  let next = score;

  score.parts.forEach((part, partIndex) => {
    part.staves.forEach((staff, staffIndex) => {
      const measure = staff.measures[measureIndex];
      if (!measure || staff.isMirror || measure.isPickup) return;
      let filled = measure;

      for (let v = 0; v < measure.voices.length; v++) {
        filled = filled.ensureIsValid(v, ts);
      }
      if (filled !== measure) {
        next = next.replaceMeasure(partIndex, staffIndex, measureIndex, filled, true);
      }
    });
  });
  return next;
};

/**
 * Trims every overfull voice of bar `measureIndex` down to its meter, dropping excess rests
 * from the end of the voice before shortening or dropping pitched notes.
 */
export const trimBarToMeter = (score: Score, measureIndex: number): Score => {
  const ts = score.getTimeSignatureAt(measureIndex);
  const expected = ts ? (ts.beats * 4) / ts.beatType : 4;
  let next = score;

  score.parts.forEach((part, partIndex) => {
    part.staves.forEach((staff, staffIndex) => {
      const measure = staff.measures[measureIndex];
      if (!measure || staff.isMirror) return;
      const measureTs = measure.timeSignature ?? ts;
      const measureExpected = measureTs ? (measureTs.beats * 4) / measureTs.beatType : expected;
      let trimmed = measure;

      for (let v = 0; v < trimmed.voices.length; v++) {
        let excess = trimmed.getTotalDuration(v, measureTs) - measureExpected;
        if (excess <= EPS) continue;

        // First strip excess rests from the back of the voice so pitched notes survive.
        const voice = [...trimmed.voices[v]];

        for (let idx = voice.length - 1; idx >= 0 && excess > EPS; idx--) {
          const ns = voice[idx];
          if (!ns.isRest) continue;
          const dur = ns.getDurationValue();

          if (dur <= excess + EPS) {
            voice.splice(idx, 1);
            excess -= dur;
          }
        }

        const newVoices = [...trimmed.voices];
        newVoices[v] = voice;
        trimmed = trimmed.withVoices(newVoices).ensureIsValid(v, measureTs);
      }

      if (trimmed !== measure) {
        next = next.replaceMeasure(partIndex, staffIndex, measureIndex, trimmed, true);
      }
    });
  });
  return next;
};

const DIATONIC_SEMIS = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F, C, G, D, A, E, B
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3]; // B, E, A, D, G, C, F

const keyAlterForStep = (fifths: number, step: number): number => {
  if (fifths > 0) {
    return SHARP_ORDER.slice(0, Math.min(7, fifths)).includes(step) ? 1 : 0;
  }
  if (fifths < 0) {
    return FLAT_ORDER.slice(0, Math.min(7, -fifths)).includes(step) ? -1 : 0;
  }
  return 0;
};

export const activeClefOnStaff = (
  measures: ReadonlyArray<{ clef?: Clef }>,
  staffClef: Clef,
  atIndex: number,
): Clef => {
  let c = staffClef;

  for (let i = 0; i <= atIndex && i < measures.length; i++) {
    if (measures[i]?.clef) c = measures[i].clef!;
  }
  return c;
};

export const activeFifthsOnStaff = (
  measures: ReadonlyArray<{ keySignature?: { fifths: number } }>,
  scoreFifths: number,
  atIndex: number,
): number => {
  let f = scoreFifths;

  for (let i = 0; i <= atIndex && i < measures.length; i++) {
    if (measures[i]?.keySignature !== undefined) f = measures[i].keySignature!.fifths;
  }
  return f;
};

/**
 * One-click OMR clef repair: re-interprets the staff positions of all pitched notes on
 * `(partIndex, staffIndex)` from `measureIndex` forward (up to the next explicit clef change
 * in the same movement) under `newClef`, applying the active key signature to un-accidentalized
 * notes while preserving chromatic accidentals.
 */
export const withBarClef = (
  score: Score,
  partIndex: number,
  staffIndex: number,
  measureIndex: number,
  newClef: Clef,
): Score => {
  const part = score.parts[partIndex];
  const staff = part?.staves[staffIndex];

  if (!staff || staff.isMirror || measureIndex < 0 || measureIndex >= staff.measures.length) {
    return score;
  }

  const oldClef = activeClefOnStaff(staff.measures, staff.clef, measureIndex);
  if (oldClef === newClef) return score;

  const shiftSteps = Pitch.staffPositionOf(0, 4, oldClef) - Pitch.staffPositionOf(0, 4, newClef);
  const movement = score.getMovementAt(measureIndex);
  const maxBar = movement ? movement.endMeasureIndex : staff.measures.length - 1;

  let next = score;

  for (let mIdx = measureIndex; mIdx <= maxBar && mIdx < staff.measures.length; mIdx++) {
    const curStaff = next.parts[partIndex].staves[staffIndex];
    const measure = curStaff.measures[mIdx];
    if (!measure) break;
    if (mIdx > measureIndex && measure.clef !== undefined) break;

    const oldFifths = activeFifthsOnStaff(curStaff.measures, next.keySignature.fifths, mIdx);
    const updatedVoices = measure.voices.map((voice) =>
      voice.map((ns) => {
        if (ns.isRest) return ns;
        const updatedNotes = ns.notes.map((n) => {
          if (n.isRest || !n.pitch) return n;
          const oldAbs = n.pitch.octave * 7 + n.pitch.step;
          const newAbs = oldAbs + shiftSteps;
          const newStep = ((newAbs % 7) + 7) % 7;
          const newOctave = Math.floor((newAbs - newStep) / 7);
          const hadExplicitAccidental = n.pitch.alter !== keyAlterForStep(oldFifths, n.pitch.step);
          const newAlter = hadExplicitAccidental
            ? n.pitch.alter
            : keyAlterForStep(oldFifths, newStep);
          const newMidi = (newOctave + 1) * 12 + DIATONIC_SEMIS[newStep] + newAlter;
          return n.withPitch(new Pitch(newMidi, newStep, newAlter, newOctave));
        });
        return ns.withNotes(updatedNotes);
      }),
    );

    let updatedMeasure = measure.withVoices(updatedVoices);

    if (mIdx === measureIndex) {
      updatedMeasure = updatedMeasure.withClef(newClef);
    }
    next = next.replaceMeasure(partIndex, staffIndex, mIdx, updatedMeasure, true);
  }

  if (measureIndex === 0) {
    const updatedPart = next.parts[partIndex];
    const updatedStaves = updatedPart.staves.map((st, sIdx) =>
      sIdx === staffIndex ? st.withClef(newClef) : st,
    );
    next = next.replacePart(partIndex, updatedPart.withStaves(updatedStaves));
  }

  return next;
};

/**
 * One-click OMR key-signature repair: sets the key signature to `fifths` from `measureIndex`
 * forward (up to the next explicit key change in the same movement) across all pitched staves,
 * updating notes governed by the prior key signature while preserving explicit chromatic accidentals.
 */
export const withBarKey = (score: Score, measureIndex: number, fifths: number): Score => {
  const movement = score.getMovementAt(measureIndex);
  const maxBar = movement ? movement.endMeasureIndex : score.getMeasureCount() - 1;
  let next = score;

  next.parts.forEach((part, partIndex) => {
    part.staves.forEach((staff, staffIndex) => {
      if (staff.isMirror || staff.clef === Clef.Percussion || staff.clef === Clef.Tab) return;
      const oldFifths = activeFifthsOnStaff(staff.measures, next.keySignature.fifths, measureIndex);

      if (oldFifths === fifths && staff.measures[measureIndex]?.keySignature?.fifths === fifths) {
        return;
      }

      for (let mIdx = measureIndex; mIdx <= maxBar && mIdx < staff.measures.length; mIdx++) {
        const curStaff = next.parts[partIndex].staves[staffIndex];
        const measure = curStaff.measures[mIdx];
        if (!measure) break;
        if (mIdx > measureIndex && measure.keySignature !== undefined) break;

        const updatedVoices = measure.voices.map((voice) =>
          voice.map((ns) => {
            if (ns.isRest) return ns;
            const updatedNotes = ns.notes.map((n) => {
              if (n.isRest || !n.pitch) return n;
              const expectedOldAlter = keyAlterForStep(oldFifths, n.pitch.step);
              if (n.pitch.alter !== expectedOldAlter) return n;
              const newAlter = keyAlterForStep(fifths, n.pitch.step);
              if (newAlter === n.pitch.alter) return n;
              const newMidi = (n.pitch.octave + 1) * 12 + DIATONIC_SEMIS[n.pitch.step] + newAlter;
              return n.withPitch(new Pitch(newMidi, n.pitch.step, newAlter, n.pitch.octave));
            });
            return ns.withNotes(updatedNotes);
          }),
        );

        let updatedMeasure = measure.withVoices(updatedVoices);

        if (mIdx === measureIndex) {
          updatedMeasure = updatedMeasure.withKeySignature({ fifths });
        }
        next = next.replaceMeasure(partIndex, staffIndex, mIdx, updatedMeasure, true);
      }
    });
  });

  if (measureIndex === 0) {
    next = next.withKeySignature({ fifths });
  }

  return next;
};

/**
 * One-click OMR pickup repair: marks (or unmarks) `measureIndex` as an anacrusis across both
 * `measureMetadata` and each staff's `Measure`, resolving short opening-bar warnings without
 * padding trailing rests after the upbeat notes.
 */
export const withBarPickup = (score: Score, measureIndex: number, isPickup = true): Score => {
  if (measureIndex < 0 || measureIndex >= score.getMeasureCount()) return score;
  let next = score.withMeasureMetadata(measureIndex, { isPickup });

  next.parts.forEach((part, partIndex) => {
    part.staves.forEach((staff, staffIndex) => {
      if (staff.isMirror) return;
      const measure = staff.measures[measureIndex];
      if (!measure) return;
      next = next.replaceMeasure(
        partIndex,
        staffIndex,
        measureIndex,
        measure.withPickup(isPickup),
        true,
      );
    });
  });

  return next;
};

/**
 * One-click OMR octave repair: shifts all pitched notes in `measureIndex` on
 * `(partIndex, staffIndex)` by `octaves` (`+1` or `-1` octave), preserving step and alter.
 */
export const withBarOctaveShift = (
  score: Score,
  partIndex: number,
  staffIndex: number,
  measureIndex: number,
  octaves: 1 | -1,
): Score => {
  const part = score.parts[partIndex];
  const staff = part?.staves[staffIndex];

  if (!staff || staff.isMirror || measureIndex < 0 || measureIndex >= staff.measures.length) {
    return score;
  }

  const measure = staff.measures[measureIndex];
  if (!measure) return score;

  let changed = false;
  const updatedVoices = measure.voices.map((voice) =>
    voice.map((ns) => {
      if (ns.isRest) return ns;
      const updatedNotes = ns.notes.map((n) => {
        if (n.isRest || !n.pitch) return n;
        const newOctave = Math.max(0, Math.min(9, n.pitch.octave + octaves));
        if (newOctave === n.pitch.octave) return n;
        changed = true;
        const newMidi = (newOctave + 1) * 12 + DIATONIC_SEMIS[n.pitch.step] + n.pitch.alter;
        return n.withPitch(new Pitch(newMidi, n.pitch.step, n.pitch.alter, newOctave));
      });
      return ns.withNotes(updatedNotes);
    }),
  );

  if (!changed) return score;
  return score.replaceMeasure(
    partIndex,
    staffIndex,
    measureIndex,
    measure.withVoices(updatedVoices),
    true,
  );
};
