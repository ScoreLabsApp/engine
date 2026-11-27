import type { SpectralEnvelope } from '../../../audio/transcribe/audioDsp';
import type { DecodedNoteEvent } from '../../../audio/transcribe/noteDecoder';
import type { TimeSignature } from '../../../models/types';

export interface BeatMapResult {
  bpm: number;
  timeSignature: TimeSignature;
  /** Length of opening pickup bar in quarter notes (0 when piece starts on downbeat). */
  pickupQuarters: number;
  /** Beat timestamps in seconds (`beatTimesSec[k]` = time of quarter-beat `k`). */
  beatTimesSec: number[];
  /** Maps real audio time (seconds) to continuous quarter-note position from score start. */
  secToQuarter: (sec: number) => number;
  /** Maps continuous quarter-note position back to real audio time (seconds) for bar playback! */
  quarterToSec: (quarter: number) => number;
  /** Residual RMS distance (in quarters) of note onsets from nearest 16th/triplet grid. */
  gridResidual: number;
}

interface OnsetCluster {
  sec: number;
  weight: number;
  minMidi: number;
  maxMidi: number;
  pitches: number[];
  maxDurSec: number;
}

function clusterNoteOnsets(notes: DecodedNoteEvent[]): OnsetCluster[] {
  if (notes.length === 0) return [];
  const sorted = notes.slice().sort((a, b) => a.onsetSec - b.onsetSec || a.midi - b.midi);
  const clusters: OnsetCluster[] = [];

  for (const n of sorted) {
    const dur = Math.max(0.05, n.notationOffsetSec - n.onsetSec);
    const velWeight = 0.5 + (n.velocity / 127) * 0.8;
    const durWeight = Math.min(1.8, 0.5 + Math.sqrt(dur));
    const bassBonus = n.midi < 55 ? 1.3 : 1.0;
    const w = velWeight * durWeight * bassBonus;

    const last = clusters[clusters.length - 1];
    // Also fold rolled-chord notes (strictly ascending/descending chord members within <=115ms that
    // sustain together for >=0.75s, e.g. Chopin/Schubert opening arpeggiated chords) into the chord head!
    const lastEndSec = last ? last.sec + last.maxDurSec : 0;
    const isRolledChordMember =
      last !== undefined &&
      n.onsetSec - last.sec <= 0.145 &&
      n.notationOffsetSec - n.onsetSec >= 0.65 &&
      last.maxDurSec >= 0.75 &&
      n.notationOffsetSec >= lastEndSec - 0.35 &&
      n.midi > last.maxMidi &&
      n.midi - last.maxMidi <= 9;

    if (last && (n.onsetSec - last.sec <= 0.038 || isRolledChordMember)) {
      if (!isRolledChordMember) {
        const wOld = last.weight * 1.3;
        const wNew = w * 0.7;
        last.sec = (last.sec * wOld + n.onsetSec * wNew) / (wOld + wNew);
      }
      last.weight += w;
      last.minMidi = Math.min(last.minMidi, n.midi);
      last.maxMidi = Math.max(last.maxMidi, n.midi);
      if (!last.pitches.includes(n.midi)) last.pitches.push(n.midi);
      last.maxDurSec = Math.max(last.maxDurSec, dur);
    } else {
      clusters.push({
        sec: n.onsetSec,
        weight: w,
        minMidi: n.midi,
        maxMidi: n.midi,
        pitches: [n.midi],
        maxDurSec: dur,
      });
    }
  }
  return clusters;
}

function detectPitchGroupPeriodicity(clusters: OnsetCluster[]): {
  fastIoiSec: number;
  pulseConcentration: number;
  dominantGroup: 2 | 3 | 4 | 6 | 8 | null;
} {
  if (clusters.length < 12) {
    return { fastIoiSec: 0.25, pulseConcentration: 0, dominantGroup: null };
  }

  const iois: number[] = [];

  for (let i = 1; i < clusters.length; i++) {
    const dt = clusters[i].sec - clusters[i - 1].sec;
    if (dt >= 0.052 && dt <= 1.2) iois.push(dt);
  }
  if (iois.length < 8) {
    return { fastIoiSec: 0.25, pulseConcentration: 0, dominantGroup: null };
  }

  const sortedIoi = iois.slice().sort((a, b) => a - b);
  // Median of the fastest 40% of IOIs captures the piece's steady subdivision pulse cleanly!
  const fastCount = Math.max(4, Math.floor(sortedIoi.length * 0.4));
  const fastIoiSec = sortedIoi[Math.floor(fastCount * 0.5)];
  const nearFast = iois.filter((d) => d >= fastIoiSec * 0.8 && d <= fastIoiSec * 1.2).length;
  const pulseConcentration = nearFast / iois.length;

  if (fastIoiSec > 0.48) {
    return { fastIoiSec, pulseConcentration, dominantGroup: null };
  }

  const isClusterAccented = (c: OnsetCluster): boolean => c.pitches.length >= 2 || c.minMidi < 56;

  const lagMatchScore = (lag: number): number => {
    let matches = 0;
    let total = 0;

    for (let i = 0; i + lag < clusters.length; i++) {
      const spanSec = clusters[i + lag].sec - clusters[i].sec;
      if (Math.abs(spanSec - lag * fastIoiSec) > 0.22 * lag * fastIoiSec) continue;
      total++;
      const a = clusters[i];
      const b = clusters[i + lag];

      if (a.minMidi === b.minMidi || a.maxMidi === b.maxMidi) {
        matches += 1.0;
        continue;
      }

      // Check periodic downbeat/chord/bass accents (`oom-pah-pah` / `3/8` / `6/8` / Alberti chord heads)
      if (isClusterAccented(a) && isClusterAccented(b)) {
        let interiorUnaccented = 0;

        for (let m = 1; m < lag; m++) {
          if (!isClusterAccented(clusters[i + m])) interiorUnaccented++;
        }
        if (interiorUnaccented === lag - 1) {
          matches += 0.95;
          continue;
        }
      }

      if (Math.abs(a.minMidi - b.minMidi) <= 2) {
        matches += 0.3;
      }
    }
    return total >= 6 ? matches / total : 0;
  };

  const s2 = lagMatchScore(2);
  const s3 = lagMatchScore(3);
  const s4 = lagMatchScore(4);
  const s6 = lagMatchScore(6);
  const s8 = lagMatchScore(8);

  if (s3 > 0.31 && s3 > s2 * 1.25 && s3 > s4 * 1.2) {
    return { fastIoiSec, pulseConcentration, dominantGroup: 3 };
  }
  if (fastIoiSec < 0.135 && s6 > 0.32 && s6 >= s4 * 1.05) {
    return { fastIoiSec: fastIoiSec * 2, pulseConcentration, dominantGroup: 3 };
  }
  if (fastIoiSec < 0.085 && s8 > 0.32 && s8 >= s6) {
    return { fastIoiSec, pulseConcentration, dominantGroup: 8 };
  }
  if (s4 > 0.35 && s4 > s3 * 1.2 && fastIoiSec < 0.24) {
    return { fastIoiSec, pulseConcentration, dominantGroup: 4 };
  }
  if (s2 > 0.35 && s2 > s3 * 1.2 && fastIoiSec < 0.38) {
    return { fastIoiSec, pulseConcentration, dominantGroup: 2 };
  }
  return { fastIoiSec, pulseConcentration, dominantGroup: null };
}

/**
 * Estimates median harmonic/bass change interval in seconds: in tonal music across
 * Piano & Bowed Strings, bass/harmony shifts every ~1.5 to 4 quarter beats.
 */
function estimateHarmonyChangeIntervalSec(notes: DecodedNoteEvent[], maxSec: number): number {
  if (notes.length < 8 || maxSec < 2) return 1.6;

  const winSec = 0.25;
  const nWins = Math.max(4, Math.ceil(maxSec / winSec));
  const chromas: Float32Array[] = Array.from({ length: nWins }, () => new Float32Array(12));

  for (const n of notes) {
    const pc = ((n.midi % 12) + 12) % 12;
    const bassBoost = n.midi < 55 ? 2.2 : 1.0;
    const wStart = Math.max(0, Math.floor(n.onsetSec / winSec));
    const wEnd = Math.min(nWins - 1, Math.ceil(n.offsetSec / winSec));

    for (let w = wStart; w <= wEnd; w++) {
      chromas[w][pc] += bassBoost;
    }
  }

  for (const ch of chromas) {
    let norm = 0;
    for (let i = 0; i < 12; i++) norm += ch[i] * ch[i];
    norm = Math.sqrt(norm);
    if (norm > 1e-6) {
      for (let i = 0; i < 12; i++) ch[i] /= norm;
    }
  }

  const changeSecs: number[] = [0];

  for (let w = 2; w < nWins - 1; w++) {
    let dot = 0;
    for (let i = 0; i < 12; i++) dot += chromas[w][i] * chromas[w - 2][i];
    const dist = 1 - dot;
    const tSec = w * winSec;

    if (dist > 0.38 && tSec - changeSecs[changeSecs.length - 1]! >= 0.65) {
      changeSecs.push(tSec);
    }
  }

  if (changeSecs.length < 3) return 1.8;
  const diffs: number[] = [];

  for (let i = 1; i < changeSecs.length; i++) {
    diffs.push(changeSecs[i] - changeSecs[i - 1]);
  }
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length * 0.5)];
}

function scoreCandidateBeatSec(
  clusters: OnsetCluster[],
  beatSec: number,
  harmonySec: number,
  periodicity: {
    fastIoiSec: number;
    pulseConcentration: number;
    dominantGroup: 2 | 3 | 4 | 6 | 8 | null;
  },
): number {
  if (clusters.length < 2) return 0;

  const iois: number[] = [];

  for (let i = 1; i < clusters.length; i++) {
    const dt = clusters[i].sec - clusters[i - 1].sec;
    if (dt >= 0.045 && dt <= 4.0) iois.push(dt / beatSec);
  }
  if (iois.length === 0) return 0;

  let subdivScore = 0;
  const hasTripletPeriodicity = periodicity.dominantGroup === 3 || periodicity.dominantGroup === 6;
  const targets = hasTripletPeriodicity
    ? [1 / 6, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1, 1.5, 2, 3, 4]
    : periodicity.dominantGroup === 8
      ? [0.125, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1, 1.5, 2, 3, 4]
      : [0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1, 1.5, 2, 3, 4];

  for (const q of iois) {
    let bestErr = Infinity;
    let bestTarget = 1;

    for (const t of targets) {
      const err = Math.abs(q - t);

      if (err < bestErr) {
        bestErr = err;
        bestTarget = t;
      }
    }

    const isTripletTarget =
      Math.abs(bestTarget - 1 / 6) < 0.01 ||
      Math.abs(bestTarget - 1 / 3) < 0.01 ||
      Math.abs(bestTarget - 2 / 3) < 0.01;
    const prior =
      bestTarget === 1 || bestTarget === 0.5
        ? 1.0
        : isTripletTarget
          ? hasTripletPeriodicity
            ? 0.95
            : 0.54
          : bestTarget === 0.25 || bestTarget === 0.125 || bestTarget === 1.5 || bestTarget === 2
            ? 0.9
            : 0.68;
    subdivScore += prior * Math.exp(-(bestErr * bestErr) / (2 * 0.08 * 0.08));
  }
  subdivScore /= iois.length;

  // Guard strictly against the 5-quintuplets-per-beat dead zone (`fastIoiSec` is the 20th-percentile
  // IOI, so 4-per-beat rubato sits up to ~4.75 while true 5-per-beat sits around 4.88..5.55!):
  let deadZonePenalty = 1.0;

  if (periodicity.pulseConcentration >= 0.4 && periodicity.fastIoiSec <= 0.25) {
    const nPerBeat = beatSec / periodicity.fastIoiSec;

    if (nPerBeat >= 4.55 && nPerBeat <= 5.55) {
      deadZonePenalty = 0.52;
    }
  }

  // 1. Pitch-group periodicity lock (solves 3x triplet pieces like Moonlight Sonata & 2x/4x Alberti bass!)
  let groupBonus = 1.0;

  if (periodicity.dominantGroup !== null) {
    const impliedBeat = periodicity.fastIoiSec * periodicity.dominantGroup;
    const relErr = Math.abs(beatSec - impliedBeat) / impliedBeat;

    if (relErr <= 0.12) {
      groupBonus = 1.45;
    } else if (Math.abs(beatSec - periodicity.fastIoiSec) / periodicity.fastIoiSec <= 0.12) {
      // Penalize treating every fast arpeggio/triplet subdivision as a full quarter beat!
      groupBonus = 0.62;
    }
  }

  // 2. Harmonic rhythm consistency: harmony typically changes every 1.5 .. 4.2 beats
  const beatsPerHarmony = harmonySec / beatSec;
  let harmonyPrior = 1.0;

  if (beatsPerHarmony >= 1.3 && beatsPerHarmony <= 4.3) {
    harmonyPrior = 1.15;
  } else if (beatsPerHarmony > 5.0) {
    // Tempo is likely 2x or 3x too fast!
    harmonyPrior = 0.72;
  } else if (beatsPerHarmony < 0.85) {
    // Tempo is likely 0.5x too slow!
    harmonyPrior = 0.76;
  }

  // 3. Median IOI & perceptual tempo range [52 .. 132 BPM preferred]
  const sortedQ = iois.slice().sort((a, b) => a - b);
  const medQ = sortedQ[Math.floor(sortedQ.length * 0.5)];
  let octavePrior = 1.0;
  if (medQ < 0.21) octavePrior = 0.55;
  else if (medQ > 1.75) octavePrior = 0.65;
  else if (medQ >= 0.32 && medQ <= 1.15) octavePrior = 1.1;

  const bpm = 60 / beatSec;
  const logDiff = Math.log2(bpm / 88);
  const humanTempoPrior = Math.exp(-(logDiff * logDiff) / (2 * 0.58 * 0.58));

  return (
    subdivScore *
    deadZonePenalty *
    groupBonus *
    harmonyPrior *
    octavePrior *
    (0.76 + 0.24 * humanTempoPrior)
  );
}

function estimateBaseBeatSec(
  notes: DecodedNoteEvent[],
  clusters: OnsetCluster[],
  env?: SpectralEnvelope,
): number {
  if (clusters.length < 3) return 0.55;

  const fps = 200;
  const maxSec = clusters[clusters.length - 1]!.sec + 1.0;
  const nFrames = Math.max(64, Math.ceil(maxSec * fps));
  const novelty = new Float32Array(nFrames);

  for (const c of clusters) {
    const center = Math.round(c.sec * fps);

    for (let d = -3; d <= 3; d++) {
      const idx = center + d;

      if (idx >= 0 && idx < nFrames) {
        novelty[idx] += c.weight * Math.exp(-(d * d) / 2.5);
      }
    }
  }

  if (env && env.onsetFlux.length > 0) {
    for (let i = 0; i < nFrames; i++) {
      const sec = i / fps;
      const eIdx = Math.min(env.onsetFlux.length - 1, Math.round(sec * env.fps));
      novelty[i] += 0.3 * env.onsetFlux[eIdx];
    }
  }

  const minLag = Math.round(0.28 * fps);
  const maxLag = Math.min(nFrames >> 1, Math.round(1.45 * fps));
  if (maxLag <= minLag + 2) return 0.6;

  const acf = new Float32Array(maxLag + 1);
  let maxAcf = 1e-9;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const limit = nFrames - lag;

    for (let t = 0; t < limit; t++) {
      sum += novelty[t] * novelty[t + lag];
    }

    const norm = sum / Math.max(1, limit);
    acf[lag] = norm;
    if (norm > maxAcf) maxAcf = norm;
  }

  const periodicity = detectPitchGroupPeriodicity(clusters);
  const harmonySec = estimateHarmonyChangeIntervalSec(notes, maxSec);

  const candidateBeatSecs = new Set<number>();

  // Always seed integer subdivision multiples of `fastIoiSec` so fast 16th/triplet/sextuplet/32nd
  // pieces evaluate exact subdivision-locked beats even if blurred ACF shifted slightly!
  if (periodicity.fastIoiSec >= 0.05 && periodicity.fastIoiSec <= 0.48) {
    for (const mult of [2, 3, 4, 8]) {
      const implied = periodicity.fastIoiSec * mult;

      if (implied >= 0.26 && implied <= 1.45) {
        candidateBeatSecs.add(Math.round(implied * 1000) / 1000);
      }
    }
  }

  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (acf[lag] >= 0.4 * maxAcf && acf[lag] >= acf[lag - 1] && acf[lag] >= acf[lag + 1]) {
      const base = lag / fps;

      for (const mult of [0.5, 2 / 3, 1.0, 1.5, 2.0, 3.0]) {
        const cand = base * mult;

        if (cand >= 0.33 && cand <= 1.45) {
          candidateBeatSecs.add(Math.round(cand * 1000) / 1000);
        }
      }
    }
  }

  if (candidateBeatSecs.size === 0) {
    for (let bpm = 52; bpm <= 156; bpm += 4) {
      candidateBeatSecs.add(60 / bpm);
    }
  }

  let bestBeatSec = 0.6;
  let bestScore = -Infinity;

  for (const beatSec of candidateBeatSecs) {
    const lag = Math.round(beatSec * fps);
    const acfSupport = lag >= minLag && lag <= maxLag ? acf[lag] / maxAcf : 0.6;
    const musicalScore = scoreCandidateBeatSec(clusters, beatSec, harmonySec, periodicity);
    const total = musicalScore * (0.74 + 0.26 * acfSupport);

    if (total > bestScore) {
      bestScore = total;
      bestBeatSec = beatSec;
    }
  }

  return bestBeatSec;
}

/**
 * Elastic rubato beat tracker with adaptive local tempo & fermata handling:
 * tracks human classical/vocal rubato (`0.60x .. 1.65x` beat stretching) so beats
 * stay phase-locked onto real note onsets rather than drifting across barlines.
 */
function trackRubatoBeats(
  clusters: OnsetCluster[],
  baseBeatSec: number,
  totalDurationSec: number,
): number[] {
  if (clusters.length === 0) {
    const beats: number[] = [];
    for (let t = 0; t <= totalDurationSec + baseBeatSec; t += baseBeatSec) beats.push(t);
    return beats;
  }

  const fps = 200; // 5 ms resolution
  const firstSec = clusters[0].sec;
  const endSec = Math.max(totalDurationSec, clusters[clusters.length - 1]!.sec + baseBeatSec * 2);
  const nFrames = Math.ceil((endSec + baseBeatSec) * fps) + 4;

  const salience = new Float32Array(nFrames);

  for (const c of clusters) {
    const center = Math.round(c.sec * fps);

    for (let d = -5; d <= 5; d++) {
      const idx = center + d;

      if (idx >= 0 && idx < nFrames) {
        salience[idx] += c.weight * Math.exp(-(d * d) / 4.0);
      }
    }
  }

  const baseLag = Math.max(12, Math.round(baseBeatSec * fps));
  const minLag = Math.max(8, Math.round(baseLag * 0.76));
  const maxLag = Math.round(baseLag * 1.35);

  const dp = new Float64Array(nFrames);
  const back = new Int32Array(nFrames).fill(-1);
  const localPeriod = new Float64Array(nFrames).fill(baseLag);

  for (let t = 0; t < nFrames; t++) {
    dp[t] = salience[t];
    let bestPrev = -1;
    let bestScore = -1e12;
    let bestLag = baseLag;
    const pMin = Math.max(0, t - maxLag);
    const pMax = t - minLag;

    for (let p = pMin; p <= pMax; p++) {
      const lag = t - p;
      // Smoothly track genuine 5-15% phrase rubato while blocking 25% syncopated off-beat hijacks!
      const expectedLag = 0.7 * localPeriod[p] + 0.3 * baseLag;
      const logLocal = Math.log(lag / expectedLag);
      const logGlobal = Math.log(lag / baseLag);
      const penalty = 85 * logLocal * logLocal + 45 * logGlobal * logGlobal;
      const cand = dp[p] - penalty;

      if (cand > bestScore) {
        bestScore = cand;
        bestPrev = p;
        bestLag = lag;
      }
    }
    if (bestPrev >= 0 && bestScore > -1e9) {
      dp[t] = salience[t] + bestScore;
      back[t] = bestPrev;
      localPeriod[t] = 0.55 * localPeriod[bestPrev] + 0.45 * bestLag;
    }
  }

  const lastNoteFrame = Math.min(nFrames - 1, Math.round(clusters[clusters.length - 1]!.sec * fps));
  let bestEnd = lastNoteFrame;
  let bestEndVal = -1e12;
  const searchStart = Math.max(0, lastNoteFrame - baseLag);
  const searchEnd = Math.min(nFrames - 1, lastNoteFrame + baseLag);

  for (let t = searchStart; t <= searchEnd; t++) {
    if (dp[t] > bestEndVal) {
      bestEndVal = dp[t];
      bestEnd = t;
    }
  }

  const beatFrames: number[] = [];
  let cur = bestEnd;

  while (cur >= 0) {
    beatFrames.push(cur);
    cur = back[cur];
  }
  beatFrames.reverse();

  const beatSecs = beatFrames.map((f) => f / fps);

  while (beatSecs.length > 2 && beatSecs[1] < firstSec - 0.06) {
    beatSecs.shift();
  }
  if (beatSecs.length >= 2) {
    const openStep = beatSecs[1] - beatSecs[0];

    while (beatSecs[0] > firstSec + 0.08 && beatSecs[0] - openStep >= 0) {
      beatSecs.unshift(beatSecs[0] - openStep);
    }
  }

  const tailStep =
    beatSecs.length >= 2
      ? beatSecs[beatSecs.length - 1]! - beatSecs[beatSecs.length - 2]!
      : baseBeatSec;

  while (beatSecs[beatSecs.length - 1]! < endSec + tailStep) {
    beatSecs.push(beatSecs[beatSecs.length - 1]! + Math.max(0.2, tailStep));
  }

  return beatSecs;
}

function buildPiecewiseWarp(beatTimesSec: number[]) {
  const n = beatTimesSec.length;
  const defaultStep = n >= 2 ? beatTimesSec[1] - beatTimesSec[0] : 0.5;

  const secToQuarter = (sec: number): number => {
    if (n === 0) return sec / 0.5;
    if (sec <= beatTimesSec[0]) {
      return (sec - beatTimesSec[0]) / Math.max(0.1, defaultStep);
    }

    const lastSec = beatTimesSec[n - 1];

    if (sec >= lastSec) {
      const tailStep = n >= 2 ? lastSec - beatTimesSec[n - 2] : defaultStep;
      return n - 1 + (sec - lastSec) / Math.max(0.1, tailStep);
    }

    let lo = 0;
    let hi = n - 1;

    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (beatTimesSec[mid] <= sec) lo = mid;
      else hi = mid;
    }

    const span = Math.max(1e-4, beatTimesSec[lo + 1] - beatTimesSec[lo]);
    return lo + (sec - beatTimesSec[lo]) / span;
  };

  const quarterToSec = (q: number): number => {
    if (n === 0) return q * 0.5;
    if (q <= 0) return beatTimesSec[0] + q * defaultStep;
    if (q >= n - 1) {
      const tailStep = n >= 2 ? beatTimesSec[n - 1] - beatTimesSec[n - 2] : defaultStep;
      return beatTimesSec[n - 1] + (q - (n - 1)) * tailStep;
    }

    const idx = Math.floor(q);
    const frac = q - idx;
    return beatTimesSec[idx] + frac * (beatTimesSec[idx + 1] - beatTimesSec[idx]);
  };

  return { secToQuarter, quarterToSec };
}

function inferMeterAndPickup(
  clusters: OnsetCluster[],
  secToQuarter: (sec: number) => number,
  totalBeats: number,
): { timeSignature: TimeSignature; pickupQuarters: number } {
  if (clusters.length < 4 || totalBeats < 4) {
    return { timeSignature: { beats: 4, beatType: 4 }, pickupQuarters: 0 };
  }

  const beatAccent = new Float64Array(totalBeats + 4);
  let tripletSubdivHits = 0;
  let binarySubdivHits = 0;

  for (const c of clusters) {
    const q = Math.max(0, secToQuarter(c.sec));
    const nearestBeat = Math.round(q);
    const frac = q - Math.floor(q);

    if (Math.abs(q - nearestBeat) <= 0.16 && nearestBeat < beatAccent.length) {
      const bassBoost = c.minMidi < 53 ? 1.55 : c.minMidi < 60 ? 1.2 : 1.0;
      const longBoost = Math.min(1.6, 0.8 + c.maxDurSec * 0.6);
      beatAccent[nearestBeat] += c.weight * bassBoost * longBoost;
    } else {
      const distThird = Math.min(Math.abs(frac - 1 / 3), Math.abs(frac - 2 / 3));
      const distBinary = Math.min(
        Math.abs(frac - 0.5),
        Math.abs(frac - 0.25),
        Math.abs(frac - 0.75),
      );
      if (distThird < 0.09 && distThird < distBinary) tripletSubdivHits++;
      else if (distBinary < 0.09) binarySubdivHits++;
    }
  }

  let bestPeriod = 4;
  let bestDownbeatIdx = 0;
  let bestScore = -Infinity;

  for (const period of [4, 3]) {
    for (let phase = 0; phase < period; phase++) {
      let downbeatSum = 0;
      let downbeatCount = 0;
      let otherSum = 0;
      let otherCount = 0;

      for (let b = 0; b < totalBeats; b++) {
        if ((b - phase + period * 100) % period === 0) {
          downbeatSum += beatAccent[b];
          downbeatCount++;
        } else {
          otherSum += beatAccent[b];
          otherCount++;
        }
      }

      const downMean = downbeatCount > 0 ? downbeatSum / downbeatCount : 0;
      const otherMean = otherCount > 0 ? otherSum / otherCount : 0;
      const periodPrior = period === 4 ? 1.08 : 0.96;
      const noPickupPrior = phase === 0 ? 1.12 : 0.95;
      const score = (downMean - 0.45 * otherMean) * periodPrior * noPickupPrior;

      if (score > bestScore) {
        bestScore = score;
        bestPeriod = period;
        bestDownbeatIdx = phase;
      }
    }
  }

  const totalOffbeat = tripletSubdivHits + binarySubdivHits;
  const isCompound68 =
    totalOffbeat >= 10 && tripletSubdivHits / totalOffbeat >= 0.75 && bestPeriod === 4;

  const firstClusterQ = Math.max(0, secToQuarter(clusters[0].sec));
  let pickupQuarters = 0;

  if (bestDownbeatIdx > 0 && bestDownbeatIdx < bestPeriod) {
    const rawPickup = bestDownbeatIdx - Math.round(firstClusterQ * 2) / 2;

    if (rawPickup >= 0.5 && rawPickup < bestPeriod - 0.25) {
      pickupQuarters = rawPickup;
    }
  }

  if (isCompound68) {
    return {
      timeSignature: { beats: 6, beatType: 8 },
      pickupQuarters: pickupQuarters > 0 ? Math.min(2.5, pickupQuarters) : 0,
    };
  }

  return {
    timeSignature: { beats: bestPeriod, beatType: 4 },
    pickupQuarters,
  };
}

export interface EstimateBeatMapOptions {
  knownBpm?: number;
  knownTimeSignature?: TimeSignature;
  clickAligned?: boolean;
}

export function estimateBeatAndMeter(
  notes: DecodedNoteEvent[],
  totalDurationSec: number,
  env?: SpectralEnvelope,
  options: EstimateBeatMapOptions = {},
): BeatMapResult {
  const clusters = clusterNoteOnsets(notes);

  if (options.clickAligned && options.knownBpm) {
    const beatSec = 60 / options.knownBpm;
    const beatTimesSec: number[] = [];

    for (let t = 0; t <= totalDurationSec + beatSec * 2; t += beatSec) {
      beatTimesSec.push(t);
    }

    const { secToQuarter, quarterToSec } = buildPiecewiseWarp(beatTimesSec);
    return {
      bpm: Math.round(options.knownBpm),
      timeSignature: options.knownTimeSignature ?? { beats: 4, beatType: 4 },
      pickupQuarters: 0,
      beatTimesSec,
      secToQuarter,
      quarterToSec,
      gridResidual: 0.04,
    };
  }

  const baseBeatSec = options.knownBpm
    ? 60 / options.knownBpm
    : estimateBaseBeatSec(notes, clusters, env);
  const beatTimesSec = trackRubatoBeats(clusters, baseBeatSec, totalDurationSec);
  const { secToQuarter, quarterToSec } = buildPiecewiseWarp(beatTimesSec);

  const diffs: number[] = [];

  for (let i = 1; i < beatTimesSec.length; i++) {
    diffs.push(beatTimesSec[i] - beatTimesSec[i - 1]);
  }

  const sortedDiffs = diffs.slice().sort((a, b) => a - b);
  const medBeatSec =
    sortedDiffs.length > 0 ? sortedDiffs[Math.floor(sortedDiffs.length * 0.5)] : baseBeatSec;
  const bpm = Math.max(40, Math.min(208, Math.round(60 / Math.max(0.25, medBeatSec))));

  const meterInfo = options.knownTimeSignature
    ? { timeSignature: options.knownTimeSignature, pickupQuarters: 0 }
    : inferMeterAndPickup(clusters, secToQuarter, beatTimesSec.length);

  let resSum = 0;

  for (const c of clusters) {
    const q = secToQuarter(c.sec);
    const err16 = Math.abs(q * 4 - Math.round(q * 4)) / 4;
    const err12 = Math.abs(q * 3 - Math.round(q * 3)) / 3;
    resSum += Math.min(err16, err12);
  }

  const gridResidual = clusters.length > 0 ? resSum / clusters.length : 0;

  return {
    bpm,
    timeSignature: meterInfo.timeSignature,
    pickupQuarters: meterInfo.pickupQuarters,
    beatTimesSec,
    secToQuarter,
    quarterToSec,
    gridResidual,
  };
}
