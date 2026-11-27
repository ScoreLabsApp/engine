import { Articulation } from '../../models/types';
import { Performance, PerformanceNote } from './types';

/**
 * A detected musical phrase across a single melodic or accompaniment line.
 */
export interface MusicalPhrase {
  id: string;
  partIndex: number;
  staffIndex: number;
  voiceIndex: number;
  notes: PerformanceNote[];
  startSec: number;
  endSec: number;
  durationSec: number;
  /** Index of the note that serves as the phrase apex (climax). */
  apexIndex: number;
  /** Sounding MIDI pitch of the apex. */
  apexMidi: number;
  /** Time of the apex in seconds. */
  apexTimeSec: number;
  /** Pitch range covered in this phrase. */
  pitchRange: number;
}

export type ExpressionMode = 'strict' | 'natural' | 'concert';

export interface PhrasingOptions {
  /**
   * Expressiveness multiplier:
   * 0 = strict / metronomic (zero rubato, flat phrase dynamics)
   * 1 = natural (subtle human phrasing and metric weight)
   * 1.5+ = concert (rich rubato, phrase arcs, expressive breath)
   */
  amount?: number;
  mode?: ExpressionMode;
}

/**
 * Identifies melodic phrases within each part and voice.
 *
 * Phrases are delineated by:
 * 1. Silence/rest gaps between notes (> 0.35 seconds)
 * 2. Explicit breath marks or caesuras
 * 3. Major slur phrase completions
 * 4. Maximum phrase span (capping phrases at 16-24 notes to mirror human lung/bow capacity)
 */
export function detectPhrases(performance: Performance): MusicalPhrase[] {
  const byVoice = new Map<string, PerformanceNote[]>();

  for (const note of performance.notes) {
    const key = `${note.partIndex}-${note.staffIndex}-${note.voiceIndex}`;
    const list = byVoice.get(key);
    if (list) list.push(note);
    else byVoice.set(key, [note]);
  }

  const allPhrases: MusicalPhrase[] = [];
  let phraseCounter = 0;

  byVoice.forEach((voiceNotes, voiceKey) => {
    if (voiceNotes.length === 0) return;

    const [partIdxStr, staffIdxStr, voiceIdxStr] = voiceKey.split('-');
    const partIndex = Number(partIdxStr);
    const staffIndex = Number(staffIdxStr);
    const voiceIndex = Number(voiceIdxStr);

    let currentGroup: PerformanceNote[] = [];

    for (let i = 0; i < voiceNotes.length; i++) {
      const note = voiceNotes[i];
      const prev = currentGroup[currentGroup.length - 1];

      if (!prev) {
        currentGroup.push(note);
        continue;
      }

      const gapSec = note.startSec - (prev.startSec + prev.durationSec);
      const prevArtics = prev.noteSet.articulations || [];
      const hasBreath =
        prevArtics.includes(Articulation.BreathMark) || prevArtics.includes(Articulation.Caesura);

      // Boundary condition: gap between notes, breath mark, or phrase length limit
      const isBoundary = gapSec > 0.32 || hasBreath || currentGroup.length >= 18;

      if (isBoundary) {
        if (currentGroup.length > 0) {
          allPhrases.push(
            buildPhrase(currentGroup, partIndex, staffIndex, voiceIndex, ++phraseCounter),
          );
        }
        currentGroup = [note];
      } else {
        currentGroup.push(note);
      }
    }

    if (currentGroup.length > 0) {
      allPhrases.push(
        buildPhrase(currentGroup, partIndex, staffIndex, voiceIndex, ++phraseCounter),
      );
    }
  });

  return allPhrases;
}

function buildPhrase(
  notes: PerformanceNote[],
  partIndex: number,
  staffIndex: number,
  voiceIndex: number,
  idNum: number,
): MusicalPhrase {
  const startSec = notes[0].startSec;
  const last = notes[notes.length - 1];
  const endSec = last.startSec + last.durationSec;
  const durationSec = Math.max(0.01, endSec - startSec);

  // Find the phrase apex: melodic peak weighted towards the golden section (60-70% through)
  let bestScore = -Infinity;
  let apexIndex = 0;

  const pitches = notes.map((n) => n.soundingMidi);
  const minMidi = Math.min(...pitches);
  const maxMidi = Math.max(...pitches);
  const pitchRange = maxMidi - minMidi;

  notes.forEach((note, idx) => {
    const timeProgress = (note.startSec - startSec) / durationSec;
    // Prefer peaks between 50% and 75% into the phrase
    const timeCenterBonus = 1 - Math.abs(timeProgress - 0.65) * 1.2;
    const pitchBonus = pitchRange > 0 ? (note.soundingMidi - minMidi) / pitchRange : 0.5;
    const durationBonus = Math.min(1, note.durationSec / 0.5) * 0.3;

    const score = pitchBonus * 2.0 + timeCenterBonus * 1.0 + durationBonus;

    if (score > bestScore) {
      bestScore = score;
      apexIndex = idx;
    }
  });

  return {
    id: `phrase-${partIndex}-${staffIndex}-${voiceIndex}-${idNum}`,
    partIndex,
    staffIndex,
    voiceIndex,
    notes,
    startSec,
    endSec,
    durationSec,
    apexIndex,
    apexMidi: notes[apexIndex].soundingMidi,
    apexTimeSec: notes[apexIndex].startSec,
    pitchRange,
  };
}

/**
 * Applies dynamic phrase arcs, agogic rubato, and cadential easing to a performance.
 *
 * In musical performance:
 * - Dynamic Shaping: Phrases have an overarching swell towards their apex (+5% to +14%)
 *   and a delicate cadential softening (-4% to -8%) at phrase endings.
 * - Agogic Rubato: Tempo subtly leans forward during the melodic ascent (+1.5% to +3%),
 *   broadens at the apex note (-2% to -4% stretch), and eases into the cadence.
 * - Vibrato Bloom: Long notes near the apex bloom with warmer, deeper vibrato.
 */
export function applyExpressivePhrasing(
  performance: Performance,
  options: PhrasingOptions = {},
): Performance {
  const amount = options.amount ?? 1;
  if (amount <= 0) return performance;

  const phrases = detectPhrases(performance);
  if (phrases.length === 0) return performance;

  // Map notes to their phrase context and voice phrase index
  const notePhraseMap = new Map<
    PerformanceNote,
    { phrase: MusicalPhrase; index: number; phraseNumber: number }
  >();

  const voicePhraseCounters = new Map<string, number>();

  for (const phrase of phrases) {
    const key = `${phrase.partIndex}-${phrase.staffIndex}-${phrase.voiceIndex}`;
    const pNum = voicePhraseCounters.get(key) ?? 0;
    voicePhraseCounters.set(key, pNum + 1);

    phrase.notes.forEach((note, index) => {
      notePhraseMap.set(note, { phrase, index, phraseNumber: pNum });
    });
  }

  // Collect per-onset-bucket agogic impulses so the entire ensemble breathes and
  // leans together on simultaneous beats instead of drifting apart across parts/hands.
  const bucketImpulses = new Map<
    number,
    { deltas: number[]; allFirst: boolean; anyLaterPhrase: boolean; seenNoteSets: Set<string> }
  >();

  for (const note of performance.notes) {
    const ctx = notePhraseMap.get(note);
    if (!ctx) continue;

    const { phrase, index, phraseNumber } = ctx;
    const noteCount = phrase.notes.length;
    if (noteCount < 3) continue;

    const isApex = index === phrase.apexIndex;
    const isFirst = index === 0;
    const isLast = index === noteCount - 1;
    const isCadence = index >= noteCount - 2;

    // Progress relative to apex
    const isPreApex = index < phrase.apexIndex;

    // 1. Dynamic Phrase Arc:
    // Symmetrical bell curve centered at the apex
    let dynamicFactor = 1.0;

    if (isApex) {
      dynamicFactor = 1.0 + 0.12 * amount;
    } else if (isPreApex) {
      const riseProgress = phrase.apexIndex > 0 ? index / phrase.apexIndex : 0;
      dynamicFactor = 1.0 + (0.02 + 0.08 * riseProgress) * amount;
    } else {
      // Post-apex decrescendo / cadential release
      const fallSteps = noteCount - 1 - phrase.apexIndex;
      const fallProgress = fallSteps > 0 ? (index - phrase.apexIndex) / fallSteps : 1;
      dynamicFactor = 1.0 + (0.08 * (1 - fallProgress) - 0.06 * fallProgress) * amount;
    }

    if (isLast) {
      dynamicFactor *= 1.0 - 0.05 * amount; // Cadential softening
    }

    // Apply dynamic factor to note and its events
    note.velocity = Math.max(0.04, Math.min(1.28, note.velocity * dynamicFactor));
    for (const ev of note.events) {
      ev.velocity = Math.max(0.04, Math.min(1.28, ev.velocity * dynamicFactor));
    }

    // 2. Agogic Rubato (Micro-timing & Tempo Elasticity):
    let agogicDeltaSec = 0;

    if (isFirst) {
      if (phraseNumber > 0) {
        agogicDeltaSec = Math.min(0.035, 0.028 * amount);
      }
    } else if (isApex && note.durationSec >= 0.25) {
      agogicDeltaSec = Math.min(0.035, note.durationSec * 0.06) * amount;
    } else if (isCadence && note.durationSec >= 0.3) {
      agogicDeltaSec = Math.min(0.028, note.durationSec * 0.05) * amount;
    } else if (isPreApex) {
      agogicDeltaSec = -Math.min(0.015, note.durationSec * 0.03) * amount;
    }

    const bucket = Math.round(note.startSec * 25);
    const noteSetKey = `${note.partIndex}-${note.staffIndex}-${note.voiceIndex}-${note.measureIndex}-${note.noteIndex}`;
    const existing = bucketImpulses.get(bucket);

    if (existing) {
      if (!existing.seenNoteSets.has(noteSetKey)) {
        existing.seenNoteSets.add(noteSetKey);
        existing.deltas.push(agogicDeltaSec);
        existing.allFirst = existing.allFirst && isFirst;
        existing.anyLaterPhrase = existing.anyLaterPhrase || (isFirst && phraseNumber > 0);
      }
    } else {
      bucketImpulses.set(bucket, {
        deltas: [agogicDeltaSec],
        allFirst: isFirst,
        anyLaterPhrase: isFirst && phraseNumber > 0,
        seenNoteSets: new Set([noteSetKey]),
      });
    }

    // 3. Vibrato Bloom:
    // Notes near the phrase apex bloom with deeper vibrato
    if (
      note.durationSec >= 0.35 &&
      (isApex || (index >= phrase.apexIndex - 1 && index <= phrase.apexIndex + 1))
    ) {
      for (const ev of note.events) {
        if (ev.vibrato) {
          ev.vibrato.depthCents = Math.min(35, ev.vibrato.depthCents * (1 + 0.35 * amount));
          ev.vibrato.rateHz = Math.min(6.5, ev.vibrato.rateHz * (1 + 0.08 * amount));
        }
      }
    }
  }

  // Build the shared ensemble agogic shift curve across all note onset buckets
  const allBuckets = Array.from(
    new Set(performance.notes.map((n) => Math.round(n.startSec * 25))),
  ).sort((a, b) => a - b);

  const shiftByBucket = new Map<number, number>();
  let accumulatedShiftSec = 0;
  let lastBucketSec = 0;

  for (const bucket of allBuckets) {
    const bucketSec = bucket / 25;
    const timeSinceLast = bucketSec - lastBucketSec;

    if (timeSinceLast > 0.4) {
      accumulatedShiftSec *= 0.5;
    }
    lastBucketSec = bucketSec;

    const impulse = bucketImpulses.get(bucket);

    if (impulse) {
      if (impulse.allFirst) {
        accumulatedShiftSec = 0;
      }

      const meanDelta =
        impulse.deltas.reduce((sum, d) => sum + d, 0) / Math.max(1, impulse.deltas.length);
      accumulatedShiftSec = Math.max(-0.04, Math.min(0.05, accumulatedShiftSec + meanDelta));
    }

    shiftByBucket.set(bucket, accumulatedShiftSec);
  }

  for (const note of performance.notes) {
    const bucket = Math.round(note.startSec * 25);
    const effectiveShift = shiftByBucket.get(bucket) ?? 0;

    if (Math.abs(effectiveShift) > 0.001) {
      note.startSec = Math.max(0, note.startSec + effectiveShift);
      for (const ev of note.events) {
        ev.startSec = Math.max(0, ev.startSec + effectiveShift);
        if (ev.ringUntilSec !== undefined) {
          ev.ringUntilSec = Math.max(0, ev.ringUntilSec + effectiveShift);
        }
      }
    }
  }

  // Record the ensemble rubato shifts onto each MeasureTiming so `measureTimeAt`
  // (and therefore the visual playback cursor) reaches each onset column at the
  // exact rubato-adjusted moment the note sounds.
  for (const timing of performance.measureTimings) {
    const barStart = timing.startTime;
    const barEnd = timing.startTime + timing.duration;
    const shifts: { atSec: number; shiftSec: number }[] = [];

    for (const [bucket, shiftSec] of shiftByBucket.entries()) {
      if (Math.abs(shiftSec) <= 0.001) continue;
      const atSec = bucket / 25;

      if (atSec >= barStart - 0.02 && atSec <= barEnd + 0.02) {
        shifts.push({ atSec, shiftSec });
      }
    }

    if (shifts.length > 0) {
      timing.rubatoShifts = shifts;
    }
  }

  // Re-sort notes by start time after agogic adjustments
  performance.notes.sort((a, b) => a.startSec - b.startSec);
  return performance;
}
