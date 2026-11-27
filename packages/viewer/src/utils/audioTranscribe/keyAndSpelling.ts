/**
 * Duration- and downbeat-weighted Krumhansl-Temperley key signature estimation
 * (`fifths` in -7..+7) and context-aware enharmonic spelling.
 */

// Temperley (1999) improved major & minor key profiles (C=0 .. B=11)
const MAJOR_PROFILE = [5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0];
const MINOR_PROFILE = [5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0];

// Circle-of-fifths value for each tonic pitch class (0=C .. 11=B)
const MAJOR_TONIC_TO_FIFTHS = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
const MINOR_TONIC_TO_FIFTHS = [-3, 4, -1, -6, 1, -4, 3, -2, 5, 0, -5, 2];

export interface WeightedNoteForKey {
  midi: number;
  onsetQuarter: number;
  durationQuarter: number;
}

function pearsonCorrelation(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  let meanA = 0;
  let meanB = 0;

  for (let i = 0; i < n; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;

  let num = 0;
  let denA = 0;
  let denB = 0;

  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }

  const den = Math.sqrt(denA * denB);
  return den > 1e-9 ? num / den : 0;
}

export function estimateKeyFifths(
  notes: WeightedNoteForKey[],
  beatsPerMeasure = 4,
): { fifths: number; mode: 'major' | 'minor'; confidence: number } {
  if (notes.length === 0) {
    return { fifths: 0, mode: 'major', confidence: 0 };
  }

  const pcHist = new Array<number>(12).fill(0);
  const maxOnset = Math.max(...notes.map((n) => n.onsetQuarter));

  for (const n of notes) {
    const pc = ((Math.round(n.midi) % 12) + 12) % 12;
    const isDownbeat =
      Math.abs(n.onsetQuarter / beatsPerMeasure - Math.round(n.onsetQuarter / beatsPerMeasure)) <
      0.15;
    const isCadenceTail = n.onsetQuarter >= maxOnset - beatsPerMeasure;
    const bassWeight = n.midi < 55 ? 1.3 : 1.0;
    const metricWeight = isDownbeat ? 1.35 : 1.0;
    const cadenceWeight = isCadenceTail ? 1.4 : 1.0;
    pcHist[pc] += Math.max(0.15, n.durationQuarter) * bassWeight * metricWeight * cadenceWeight;
  }

  let bestFifths = 0;
  let bestMode: 'major' | 'minor' = 'major';
  let bestScore = -Infinity;
  let secondScore = -Infinity;

  for (let tonic = 0; tonic < 12; tonic++) {
    const rotatedMajor = new Array<number>(12);
    const rotatedMinor = new Array<number>(12);

    for (let i = 0; i < 12; i++) {
      rotatedMajor[(tonic + i) % 12] = MAJOR_PROFILE[i];
      rotatedMinor[(tonic + i) % 12] = MINOR_PROFILE[i];
    }

    const fMaj = MAJOR_TONIC_TO_FIFTHS[tonic];
    const fMin = MINOR_TONIC_TO_FIFTHS[tonic];
    // Slight simplicity preference against 6-7 sharps/flats on ties
    const majScore = pearsonCorrelation(pcHist, rotatedMajor) - 0.004 * Math.abs(fMaj);
    const minScore = pearsonCorrelation(pcHist, rotatedMinor) - 0.004 * Math.abs(fMin);

    for (const [score, fifths, mode] of [
      [majScore, fMaj, 'major'],
      [minScore, fMin, 'minor'],
    ] as const) {
      if (score > bestScore) {
        secondScore = bestScore;
        bestScore = score;
        bestFifths = fifths;
        bestMode = mode;
      } else if (score > secondScore) {
        secondScore = score;
      }
    }
  }

  return {
    fifths: bestFifths,
    mode: bestMode,
    confidence: Math.max(0, Math.min(1, (bestScore - secondScore) * 4)),
  };
}
