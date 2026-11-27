import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';
import { Articulation, DURATION_VALUES, Duration } from '../../models/types';
import { MeasureTiming } from './types';

/**
 * Computes effective playback durations (in quarter notes) for a single voice,
 * warping feathered beam groups (`beamFan === 'accel' | 'rit'`, Behind Bars p. 158)
 * so that `'accel'` progressively shortens note durations and `'rit'` progressively
 * lengthens them while preserving the total duration of the beamed group.
 */
export function computeVoicePlaybackDurations(voice: NoteSet[]): number[] {
  const durations = voice.map((ns) => ns.getDurationValue());
  let i = 0;

  while (i < voice.length) {
    const first = voice[i];
    const group = first.notes[0]?.beamGroup;
    const initialFan = first.beamFan;

    if (group === undefined && !initialFan) {
      i++;
      continue;
    }

    let j = i;
    let fan = initialFan;

    if (group !== undefined) {
      while (j + 1 < voice.length && voice[j + 1].notes[0]?.beamGroup === group) {
        j++;
        if (!fan && voice[j].beamFan) {
          fan = voice[j].beamFan;
        }
      }
    } else if (initialFan) {
      while (j + 1 < voice.length && voice[j + 1].beamFan === initialFan) {
        j++;
      }
    }

    const count = j - i + 1;

    if (fan && count >= 2) {
      let totalQuarters = 0;
      const weights: number[] = [];

      for (let k = 0; k < count; k++) {
        const nom = durations[i + k];
        totalQuarters += nom;
        const t = k / (count - 1);
        const factor = fan === 'accel' ? 1.5 - t : 0.5 + t;
        weights.push(nom * factor);
      }

      const weightSum = weights.reduce((acc, w) => acc + w, 0);

      if (weightSum > 0) {
        for (let k = 0; k < count; k++) {
          durations[i + k] = (totalQuarters * weights[k]) / weightSum;
        }
      }
    }

    i = j + 1;
  }

  return durations;
}

/** How much longer a fermata holds the beat, relative to the written note. */
const FERMATA_HOLD_MULTIPLIER = 1.0;
/** A caesura is a fixed break, roughly a beat at the prevailing tempo. */
const CAESURA_QUARTERS = 0.75;

/**
 * A gradual tempo change is a ramp, not a step.
 *
 * The engine used to multiply the whole measure by 0.9 or 1.1 and jump straight
 * back afterwards, which reads as a tempo typo rather than a rallentando. These
 * are the tempo the span ends at, relative to the tempo it started from.
 */
const GRADUAL_END_FACTOR: Record<string, number> = {
  ritardando: 0.72,
  accelerando: 1.28,
};

/**
 * Seconds-to-position inside one bar, when the tempo moves linearly from one
 * bar edge to the other.
 *
 * Tempo is linear in bpm, so ms-per-quarter is hyperbolic across the bar and
 * the elapsed time is a logarithm. With no ramp (`msEnd === msStart`) this is
 * just `msStart * quarters`.
 */
export function msIntoMeasure(
  msStart: number,
  msEnd: number,
  lengthQuarters: number,
  quarters: number,
): number {
  const ratio = msStart / msEnd;
  if (Math.abs(ratio - 1) < 1e-9 || lengthQuarters <= 0) return msStart * quarters;
  return (
    ((msStart * lengthQuarters) / (ratio - 1)) *
    Math.log(1 + ((ratio - 1) * quarters) / lengthQuarters)
  );
}

/** The inverse of `msIntoMeasure`: which quarter of the bar a given elapsed time falls on. */
export function quartersIntoMeasure(
  msStart: number,
  msEnd: number,
  lengthQuarters: number,
  ms: number,
): number {
  const ratio = msStart / msEnd;
  if (Math.abs(ratio - 1) < 1e-9 || lengthQuarters <= 0) return ms / msStart;
  const exponent = (ms * (ratio - 1)) / (msStart * lengthQuarters);
  return (lengthQuarters * (Math.exp(exponent) - 1)) / (ratio - 1);
}

export interface Timeline {
  playbackSequence: number[];
  /** Per sequence index: the tempo at the bar's start. */
  msPerQuarterList: number[];
  /** Per sequence index: the tempo at the bar's end. Equal to `msPerQuarterList` unless a ramp runs through the bar. */
  msPerQuarterEndList: number[];
  measureQuarters: number[];
  /** Raw (unwarped, un-skipped) start of each measure, including the count-in. */
  measureStartRaw: number[];
  measureTimings: MeasureTiming[];
  countInSec: number;
  skipSec: number;
  totalSec: number;
  /**
   * Maps a raw timeline position to its final position, absorbing every hold
   * (fermatas, caesuras) and subtracting the skipped head of the score.
   *
   * Running both a note's start and its end through this is what makes a held
   * note stretch: the hold falls between them, so the duration grows by itself,
   * and every part sounding across the fermata stretches with it.
   */
  warp(rawSec: number): number;
  /** Warps an onset within a measure for swing feel. Identity when swing is off. */
  swingQuarters(quarters: number, beatType: number): number;
}

interface Hold {
  atRawSec: number;
  holdSec: number;
}

/** One bar's tempo: ms per quarter at each edge, and how many quarters it spans. */
interface BarTempo {
  msStart: number;
  msEnd: number;
  lengthQuarters: number;
}

/**
 * Swing pushes the second half of each beat later. Piecewise-linear through
 * (0,0), (0.5, 2/3) and (1,1), so eighths land on a triplet feel and finer
 * subdivisions bend with them instead of being quantised onto the beat.
 */
function swingFraction(frac: number): number {
  return frac < 0.5 ? frac * (4 / 3) : 2 / 3 + (frac - 0.5) * (2 / 3);
}

function swungQuarters(quarters: number): number {
  const beat = Math.floor(quarters);
  return beat + swingFraction(quarters - beat);
}

/**
 * When a point `quarters` into a bar is reached, in the performance's own seconds.
 *
 * This is the clock the notes are scheduled on — tempo, swing and every fermata or caesura
 * inside the bar — so what is placed by it is placed against what is heard. At a hold it
 * answers the moment the music moves on, not the moment it stopped.
 */
export function measureTimeAt(timing: MeasureTiming, quarters: number): number {
  const q = timing.swing ? swungQuarters(quarters) : quarters;
  const msEnd = timing.msPerQuarterEnd ?? timing.msPerQuarter;
  let sec =
    timing.startTime +
    msIntoMeasure(timing.msPerQuarter, msEnd, timing.lengthQuarters ?? 0, q) / 1000;

  for (const hold of timing.holds ?? []) {
    if (hold.quarter <= quarters + 1e-6) sec += hold.sec;
  }

  if (timing.rubatoShifts && timing.rubatoShifts.length > 0) {
    const targetBucketSec = Math.round(sec * 25) / 25;
    let matchedShift = 0;
    let bestDist = Infinity;

    for (const s of timing.rubatoShifts) {
      const dist = Math.abs(s.atSec - targetBucketSec);

      if (dist < bestDist && dist <= 0.03) {
        bestDist = dist;
        matchedShift = s.shiftSec;
      }
    }
    sec = Math.max(timing.startTime, sec + matchedShift);
  }

  return Math.min(sec, timing.startTime + timing.duration);
}

/**
 * Tempo factor at the start and at the end of each bar of the sequence.
 *
 * A gradual marking is a linear ramp from the base tempo at its first bar to the
 * target at the end of its last bar, so each bar's end factor is the next bar's
 * start factor. The bar-level stepping this replaced left a jump at every barline.
 */
function buildGradualFactors(
  score: Score,
  playbackSequence: number[],
): { start: number[]; end: number[] } {
  const startFactors = new Array<number>(playbackSequence.length).fill(1);
  const endFactors = new Array<number>(playbackSequence.length).fill(1);
  let i = 0;

  while (i < playbackSequence.length) {
    const gradual = score.measureMetadata[playbackSequence[i]]?.tempo?.gradual;

    if (!gradual || !GRADUAL_END_FACTOR[gradual]) {
      i++;
      continue;
    }

    // A gradual marking runs until it stops or a *new* tempo is written. Every
    // Tempo carries a bpm, so the span can only be broken by that bpm actually
    // changing, not by its mere presence on the measures the marking continues over.
    const baseBpm = score.measureMetadata[playbackSequence[i]]?.tempo?.bpm;
    let end = i;

    while (end + 1 < playbackSequence.length) {
      const next = score.measureMetadata[playbackSequence[end + 1]]?.tempo;
      if (next?.gradual !== gradual) break;
      if (next.bpm !== undefined && baseBpm !== undefined && next.bpm !== baseBpm) break;
      end++;
    }

    const target = GRADUAL_END_FACTOR[gradual];
    const span = end - i + 1;

    for (let k = i; k <= end; k++) {
      startFactors[k] = 1 + (target - 1) * ((k - i) / span);
      endFactors[k] = 1 + (target - 1) * ((k - i + 1) / span);
    }
    i = end + 1;
  }

  return { start: startFactors, end: endFactors };
}

/**
 * Collects every point where the whole ensemble waits: fermatas and caesuras.
 *
 * These are global by nature — a fermata is not one player holding a note while
 * the others carry on — so they are gathered across all parts and the longest
 * hold at a given moment wins rather than the holds stacking up.
 */
function collectHolds(
  score: Score,
  playbackSequence: number[],
  bars: BarTempo[],
  measureStartRaw: number[],
): Hold[] {
  const byTime = new Map<number, number>();

  score.parts.forEach((part) => {
    part.staves.forEach((staff) => {
      if (staff.mirror) return;

      playbackSequence.forEach((mIdx, mSeqIdx) => {
        const measure = staff.measures[mIdx];
        if (!measure) return;
        const bar = bars[mSeqIdx];
        const msAt = (quarters: number) =>
          msIntoMeasure(bar.msStart, bar.msEnd, bar.lengthQuarters, quarters);

        const allVoices = [...measure.voices, ...(measure.divisiVoices ?? [])];
        allVoices.forEach((voice) => {
          let onset = 0;
          const effectiveDurations = computeVoicePlaybackDurations(voice);
          voice.forEach((ns, nsIdx) => {
            const durQuarters = effectiveDurations[nsIdx] ?? ns.getDurationValue();
            const articulations = ns.articulations || ns.notes[0]?.articulations || [];
            const endRaw = measureStartRaw[mSeqIdx] + msAt(onset + durQuarters) / 1000;

            if (articulations.includes(Articulation.Fermata)) {
              const holdSec =
                ((msAt(onset + durQuarters) - msAt(onset)) * FERMATA_HOLD_MULTIPLIER) / 1000;
              const key = Math.round(endRaw * 1000);
              byTime.set(key, Math.max(byTime.get(key) ?? 0, holdSec));
            }
            if (articulations.includes(Articulation.Caesura)) {
              const holdSec = (CAESURA_QUARTERS * bar.msStart) / 1000;
              const key = Math.round(endRaw * 1000);
              byTime.set(key, Math.max(byTime.get(key) ?? 0, holdSec));
            }
            onset += durQuarters;
          });
        });
      });
    });
  });

  return Array.from(byTime.entries())
    .map(([key, holdSec]) => ({ atRawSec: key / 1000, holdSec }))
    .sort((a, b) => a.atRawSec - b.atRawSec);
}

export function buildTimeline(
  score: Score,
  startMeasure: number,
  metronomeEnabled: boolean,
  playbackSpeed: number,
): Timeline {
  const playbackSequence = score.getPlaybackSequence();
  const swing = !!score.swing;

  const msPerBeatAt = (bpm: number, dur: Duration, dotted: boolean): number => {
    const msPerBeat = 60000 / (bpm * (playbackSpeed / 100));
    let beatValue = DURATION_VALUES[dur] || 1;
    if (dotted) beatValue *= 1.5;
    return msPerBeat / beatValue;
  };

  let currentBpm = score.bpm || 120;
  let currentTempoDur = score.tempoDuration || Duration.Quarter;
  let currentTempoIsDotted = (score.tempoDotCount || 0) > 0;

  const gradualFactors = buildGradualFactors(score, playbackSequence);
  const bars: BarTempo[] = [];
  const msPerQuarterList: number[] = [];
  const msPerQuarterEndList: number[] = [];
  const measureQuarters: number[] = [];

  playbackSequence.forEach((mIdx, mSeqIdx) => {
    const tempo = score.measureMetadata[mIdx]?.tempo;

    if (tempo?.bpm) {
      currentBpm = tempo.bpm;
      currentTempoDur = tempo.duration;
      currentTempoIsDotted = (tempo.dotCount || 0) > 0;
    }

    const msStart = msPerBeatAt(
      currentBpm * gradualFactors.start[mSeqIdx],
      currentTempoDur,
      currentTempoIsDotted,
    );
    const msEnd = msPerBeatAt(
      currentBpm * gradualFactors.end[mSeqIdx],
      currentTempoDur,
      currentTempoIsDotted,
    );

    const measure = score.parts[0]?.staves[0]?.measures[mIdx];
    const ts = score.getTimeSignatureAt(mIdx);
    const lengthQuarters =
      score.measureMetadata[mIdx]?.isPickup && measure
        ? measure.getTotalDuration(0)
        : ts.beats * (4 / ts.beatType);

    bars.push({ msStart, msEnd, lengthQuarters });
    msPerQuarterList.push(msStart);
    msPerQuarterEndList.push(msEnd);
    measureQuarters.push(lengthQuarters);
  });

  /** Elapsed ms from a bar's start to the given quarter of it, honouring any ramp. */
  const barMs = (seqIdx: number, quarters: number): number => {
    const bar = bars[seqIdx];
    return msIntoMeasure(bar.msStart, bar.msEnd, bar.lengthQuarters, quarters);
  };

  let countInSec = 0;

  if (metronomeEnabled && playbackSequence.length > 0) {
    const startSeqIdx = Math.max(0, playbackSequence.indexOf(startMeasure));
    const firstTs = score.getTimeSignatureAt(startMeasure);
    const firstMsPerQuarter = msPerQuarterList[startSeqIdx] ?? msPerQuarterList[0];
    countInSec = (firstTs.beats * (4 / firstTs.beatType) * firstMsPerQuarter) / 1000;
  }

  const measureStartRaw: number[] = [];
  let cursor = countInSec;
  let skipRaw = countInSec;
  let skipFound = false;

  playbackSequence.forEach((mIdx, mSeqIdx) => {
    measureStartRaw.push(cursor);
    if (!skipFound && mIdx === startMeasure) {
      skipRaw = cursor;
      skipFound = true;
    }
    cursor += barMs(mSeqIdx, measureQuarters[mSeqIdx]) / 1000;
  });
  const totalRawSec = cursor;

  const holds = collectHolds(score, playbackSequence, bars, measureStartRaw);

  // Cumulative hold before each hold point, so warping is a binary search rather
  // than a scan over every fermata for every note in the score.
  const cumulative: number[] = [];
  let running = 0;

  for (const h of holds) {
    running += h.holdSec;
    cumulative.push(running);
  }

  const holdBefore = (rawSec: number): number => {
    if (holds.length === 0) return 0;
    let lo = 0;
    let hi = holds.length - 1;
    let idx = -1;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;

      if (holds[mid].atRawSec <= rawSec + 1e-6) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return idx >= 0 ? cumulative[idx] : 0;
  };

  // The count-in is prepended to the final timeline, so it must survive the skip.
  const skipSec = skipRaw - countInSec;
  const warp = (rawSec: number): number => rawSec + holdBefore(rawSec) - skipSec;

  const measureTimings: MeasureTiming[] = [];
  playbackSequence.forEach((mIdx, mSeqIdx) => {
    const startWarped = warp(measureStartRaw[mSeqIdx]);
    const endRaw = measureStartRaw[mSeqIdx] + barMs(mSeqIdx, measureQuarters[mSeqIdx]) / 1000;

    if (startWarped >= -0.001) {
      const startRaw = measureStartRaw[mSeqIdx];
      const bar = bars[mSeqIdx];
      const inBar = holds
        .filter((h) => h.atRawSec > startRaw + 1e-6 && h.atRawSec <= endRaw + 1e-6)
        .map((h) => ({
          quarter: quartersIntoMeasure(
            bar.msStart,
            bar.msEnd,
            bar.lengthQuarters,
            (h.atRawSec - startRaw) * 1000,
          ),
          sec: h.holdSec,
        }));

      const ts = score.getTimeSignatureAt(mIdx);
      measureTimings.push({
        measureIndex: mIdx,
        startTime: Math.max(0, startWarped),
        duration: Math.max(0.001, warp(endRaw) - startWarped),
        msPerQuarter: bar.msStart,
        msPerQuarterEnd: bar.msEnd,
        lengthQuarters: bar.lengthQuarters,
        beats: ts.beats,
        beatType: ts.beatType,
        ...(swing && ts.beatType === 4 ? { swing: true } : {}),
        ...(inBar.length > 0 ? { holds: inBar } : {}),
      });
    }
  });

  return {
    playbackSequence,
    msPerQuarterList,
    msPerQuarterEndList,
    measureQuarters,
    measureStartRaw,
    measureTimings,
    countInSec,
    skipSec,
    totalSec: Math.max(0, warp(totalRawSec)),
    warp,
    swingQuarters: (quarters: number, beatType: number): number => {
      if (!swing) return quarters;
      // Swing is felt against the notated beat; in compound or half-note metres
      // the eighths are already uneven, so leave them alone.
      if (beatType !== 4) return quarters;
      return swungQuarters(quarters);
    },
  };
}
