/**
 * Smart 2-Hand Piano Grand-Staff Partitioner (`splitPianoHandsViterbi`):
 *
 * Solves a global Viterbi dynamic program over simultaneous chord slices balancing:
 *   1. Playable intra-hand span (<= 12 st free, 13-14 st soft cost, >= 15 st split)
 *   2. Active-Sustained-Note Span Constraint: if RH is currently holding a long high
 *      melody note across beats (`onset < slice.onsetQ < end`), any middle-register
 *      accompaniment note >13 semitones below that held RH note physically MUST go
 *      to LH (and symmetrically when LH holds a low bass octave)!
 *   3. Horizontal voice-leading smoothness of RH & LH pitch centroids
 *   4. Internal chord-gap splitting near middle register [E3..G4]
 *   5. Soft C4 register tie-breaker only when intervals and voice-leading are ambiguous
 */

export interface NoteForHandSplit {
  midi: number;
  onsetQuarter: number;
  durationQuarter: number;
  velocity: number;
}

export interface HandSplitResult<T extends NoteForHandSplit> {
  rightHand: T[];
  leftHand: T[];
  meanAmbiguity: number;
}

interface Slice<T extends NoteForHandSplit> {
  onsetQ: number;
  notes: T[]; // sorted ascending by midi
}

interface PartitionCandidate {
  splitIdx: number;
  lhMean: number | null;
  rhMean: number | null;
  lhMin: number | null;
  lhMax: number | null;
  rhMin: number | null;
  rhMax: number | null;
  localCost: number;
}

function handSpanPenalty(minMidi: number, maxMidi: number, count: number): number {
  const span = maxMidi - minMidi;
  let cost = 0;

  if (span > 12 && span <= 14) {
    cost += (span - 12) * (span - 12) * 2.5;
  } else if (span === 15) {
    cost += 18;
  } else if (span > 15) {
    cost += 44 + (span - 15) * 9;
  }
  // Prefer distributing 4+ note chords across both hands (2+2 or 3+3) rather than cramming 4-5 notes into one hand!
  if (count >= 4) {
    cost += (count - 3) * 2.4;
  }
  if (count > 5) {
    cost += (count - 5) * 25;
  }
  return cost;
}

function enumerateSlicePartitions<T extends NoteForHandSplit>(
  slice: Slice<T>,
): PartitionCandidate[] {
  const m = slice.notes.length;
  const candidates: PartitionCandidate[] = [];

  for (let k = 0; k <= m; k++) {
    const lh = slice.notes.slice(0, k);
    const rh = slice.notes.slice(k);

    let localCost = 0;
    let lhMean: number | null = null;
    let rhMean: number | null = null;
    let lhMin: number | null = null;
    let lhMax: number | null = null;
    let rhMin: number | null = null;
    let rhMax: number | null = null;

    if (lh.length > 0) {
      lhMin = lh[0].midi;
      lhMax = lh[lh.length - 1].midi;
      lhMean = lh.reduce((s, n) => s + n.midi, 0) / lh.length;
      localCost += handSpanPenalty(lhMin, lhMax, lh.length);
      if (lhMax > 65) localCost += (lhMax - 65) * 0.34;
      if (lhMean > 61) localCost += (lhMean - 61) * 0.24;
    }

    if (rh.length > 0) {
      rhMin = rh[0].midi;
      rhMax = rh[rh.length - 1].midi;
      rhMean = rh.reduce((s, n) => s + n.midi, 0) / rh.length;
      localCost += handSpanPenalty(rhMin, rhMax, rh.length);
      if (rhMin < 54) localCost += (54 - rhMin) * 0.36;
      if (rhMean < 59) localCost += (59 - rhMean) * 0.24;
    }

    if (k > 0 && k < m) {
      const gap = rh[0].midi - lh[lh.length - 1].midi;

      if (gap >= 7) {
        localCost -= Math.min(3.5, (gap - 5) * 0.38);
      } else if (gap <= 2) {
        localCost += 1.9;
      }
    } else if (m >= 3) {
      // Putting all >=3 simultaneous notes into one hand while leaving the other hand idle
      // is unusual unless the chord sits in an extreme register (e.g. > C5 or < Bb2).
      if (k === 0 && (rhMin ?? 60) < 70) {
        localCost += 1.7 + (m - 3) * 1.6;
      } else if (k === m && (lhMax ?? 60) > 48) {
        localCost += 1.7 + (m - 3) * 1.6;
      }
    }

    candidates.push({
      splitIdx: k,
      lhMean,
      rhMean,
      lhMin,
      lhMax,
      rhMin,
      rhMax,
      localCost,
    });
  }

  return candidates;
}

export function splitPianoHandsViterbi<T extends NoteForHandSplit>(notes: T[]): HandSplitResult<T> {
  if (notes.length === 0) {
    return { rightHand: [], leftHand: [], meanAmbiguity: 0 };
  }

  const ordered = notes.slice().sort((a, b) => a.onsetQuarter - b.onsetQuarter || a.midi - b.midi);
  const slices: Slice<T>[] = [];

  for (const n of ordered) {
    const last = slices[slices.length - 1];

    if (last && n.onsetQuarter - last.onsetQ <= 0.085) {
      last.notes.push(n);
      last.notes.sort((a, b) => a.midi - b.midi);
    } else {
      slices.push({ onsetQ: n.onsetQuarter, notes: [n] });
    }
  }

  const nSlices = slices.length;
  const sliceCands = slices.map(enumerateSlicePartitions);

  interface HeldNote {
    midi: number;
    endQ: number;
  }

  interface ViterbiState {
    cost: number;
    lhCenter: number;
    rhCenter: number;
    heldLh: HeldNote[];
    heldRh: HeldNote[];
    back: number;
  }

  const buildHeld = (prevHeld: HeldNote[], added: T[], nowQ: number): HeldNote[] => {
    const active = prevHeld.filter((h) => h.endQ > nowQ + 0.08);

    for (const n of added) {
      const endQ = n.onsetQuarter + n.durationQuarter;

      if (endQ > nowQ + 0.12) {
        active.push({ midi: n.midi, endQ });
      }
    }
    return active;
  };

  const layers: ViterbiState[][] = [];
  const s0 = slices[0];
  layers.push(
    sliceCands[0].map((c) => ({
      cost: c.localCost,
      lhCenter: c.lhMean ?? 48,
      rhCenter: c.rhMean ?? 69,
      heldLh: buildHeld([], s0.notes.slice(0, c.splitIdx), s0.onsetQ),
      heldRh: buildHeld([], s0.notes.slice(c.splitIdx), s0.onsetQ),
      back: -1,
    })),
  );

  let ambiguitySum = 0;

  for (let t = 1; t < nSlices; t++) {
    const prevStates = layers[t - 1];
    const nowQ = slices[t].onsetQ;
    const rawDtQ = Math.max(0, nowQ - slices[t - 1].onsetQ);
    const dtQ = Math.max(0.1, rawDtQ);
    const decay = Math.exp(-dtQ / 3.5);
    const prevCands = sliceCands[t - 1];
    const curCands = sliceCands[t];
    const curLayer: ViterbiState[] = [];

    for (let cIdx = 0; cIdx < curCands.length; cIdx++) {
      const cand = curCands[cIdx];
      let bestCost = Infinity;
      let bestPrevIdx = 0;

      for (let pIdx = 0; pIdx < prevStates.length; pIdx++) {
        const prev = prevStates[pIdx];
        const prevCand = prevCands[pIdx];
        let transCost = 0;

        if (cand.lhMean !== null) {
          transCost += 0.18 * decay * Math.abs(cand.lhMean - prev.lhCenter);
        }
        if (cand.rhMean !== null) {
          transCost += 0.18 * decay * Math.abs(cand.rhMean - prev.rhCenter);
        }

        // Rapid interlocking triad alternation (`toccata` / martellato): a single hand cannot cleanly
        // jump between distinct >=3-note triads in <= 0.36 beats while the other hand sits idle!
        if (rawDtQ <= 0.36 && slices[t - 1].notes.length >= 3 && slices[t].notes.length >= 3) {
          const bothAllRh =
            prevCand.lhMean === null &&
            cand.lhMean === null &&
            prev.heldLh.length === 0 &&
            Math.abs((cand.rhMean ?? 0) - (prevCand.rhMean ?? 0)) >= 0.6;
          const bothAllLh =
            prevCand.rhMean === null &&
            cand.rhMean === null &&
            prev.heldRh.length === 0 &&
            Math.abs((cand.lhMean ?? 0) - (prevCand.lhMean ?? 0)) >= 0.6;

          if (bothAllRh || bothAllLh) {
            transCost += 9.5;
          }
        }

        // Physical grip constraint against notes STILL HELD from earlier slices!
        if (cand.lhMax !== null && prev.heldLh.length > 0) {
          for (const h of prev.heldLh) {
            if (h.endQ > nowQ + 0.08) {
              const span =
                Math.max(cand.lhMax, h.midi) - Math.min(cand.lhMin ?? cand.lhMax, h.midi);
              if (span > 13) transCost += (span - 13) * 3.2;
            }
          }
        }
        if (cand.rhMin !== null && prev.heldRh.length > 0) {
          for (const h of prev.heldRh) {
            if (h.endQ > nowQ + 0.08) {
              const span =
                Math.max(cand.rhMax ?? cand.rhMin, h.midi) - Math.min(cand.rhMin, h.midi);
              if (span > 13) transCost += (span - 13) * 3.2;
            }
          }
        }

        // Cross-over guard
        if (cand.lhMax !== null && cand.lhMax > prev.rhCenter + 2) {
          transCost += (cand.lhMax - prev.rhCenter) * 0.45 * decay;
        }
        if (cand.rhMin !== null && cand.rhMin < prev.lhCenter - 2) {
          transCost += (prev.lhCenter - cand.rhMin) * 0.45 * decay;
        }

        const total = prev.cost + transCost + cand.localCost;

        if (total < bestCost) {
          bestCost = total;
          bestPrevIdx = pIdx;
        }
      }

      const chosenPrev = prevStates[bestPrevIdx];
      const nextLh =
        cand.lhMean !== null
          ? 0.65 * cand.lhMean + 0.35 * chosenPrev.lhCenter
          : 0.92 * chosenPrev.lhCenter + 0.08 * 48;
      const nextRh =
        cand.rhMean !== null
          ? 0.65 * cand.rhMean + 0.35 * chosenPrev.rhCenter
          : 0.92 * chosenPrev.rhCenter + 0.08 * 69;

      curLayer.push({
        cost: bestCost,
        lhCenter: nextLh,
        rhCenter: nextRh,
        heldLh: buildHeld(chosenPrev.heldLh, slices[t].notes.slice(0, cand.splitIdx), nowQ),
        heldRh: buildHeld(chosenPrev.heldRh, slices[t].notes.slice(cand.splitIdx), nowQ),
        back: bestPrevIdx,
      });
    }

    const sortedCosts = curLayer
      .map((s) => s.cost)
      .slice()
      .sort((a, b) => a - b);

    if (sortedCosts.length >= 2) {
      const margin = sortedCosts[1] - sortedCosts[0];
      ambiguitySum += Math.exp(-margin / 2.0);
    }

    layers.push(curLayer);
  }

  const chosenIdx = new Array<number>(nSlices);
  let bestEndIdx = 0;
  let bestEndCost = Infinity;
  const lastLayer = layers[nSlices - 1];

  for (let i = 0; i < lastLayer.length; i++) {
    if (lastLayer[i].cost < bestEndCost) {
      bestEndCost = lastLayer[i].cost;
      bestEndIdx = i;
    }
  }
  chosenIdx[nSlices - 1] = bestEndIdx;
  for (let t = nSlices - 1; t >= 1; t--) {
    chosenIdx[t - 1] = layers[t][chosenIdx[t]].back;
  }

  const leftHand: T[] = [];
  const rightHand: T[] = [];

  for (let t = 0; t < nSlices; t++) {
    const k = sliceCands[t][chosenIdx[t]].splitIdx;
    const slNotes = slices[t].notes;
    for (let i = 0; i < k; i++) leftHand.push(slNotes[i]);
    for (let i = k; i < slNotes.length; i++) rightHand.push(slNotes[i]);
  }

  return {
    rightHand,
    leftHand,
    meanAmbiguity: nSlices > 1 ? ambiguitySum / (nSlices - 1) : 0,
  };
}
