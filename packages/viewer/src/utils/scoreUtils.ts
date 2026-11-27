import { Instrument } from '../../models/Instrument';
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import {
  Accidental,
  Duration,
  StemDirection,
  TimeSignature,
  calculateDurationValue,
  decomposeDuration,
} from '../../models/types';
import { NoteSelection } from '../hooks/types';

export function getNoteFromScore(score: Score, loc: NoteSelection): NoteSet | null {
  const part = score.parts[loc.partIndex];
  if (!part) return null;
  const staff = part.staves[loc.staffIndex];
  if (!staff) return null;
  const measure = staff.measures[loc.measureIndex];
  if (!measure) return null;
  const vIdx = loc.voiceIndex || 0;
  const voice = measure.getVoice(vIdx);
  if (!voice) return null;
  return voice[loc.noteIndex] || null;
}

export function playSelectedNote(
  score: Score,
  loc: NoteSelection,
  audioPlayer?: {
    playPitch: (pitch: Pitch, durationMs?: number, instrument?: Instrument) => unknown;
    playDrum?: (unpitched: number, durationMs?: number) => unknown;
  } | null,
): void {
  if (!audioPlayer) return;
  const noteSet = getNoteFromScore(score, loc);
  if (!noteSet || noteSet.isRest) return;

  const instrument = score.parts[loc.partIndex]?.instrument;
  const notesToPlay =
    loc.pitchIndex !== undefined && loc.pitchIndex >= 0 && loc.pitchIndex < noteSet.notes.length
      ? [noteSet.notes[loc.pitchIndex]]
      : noteSet.notes;

  for (const n of notesToPlay) {
    if (n.isRest) continue;
    if (n.unpitched !== undefined && audioPlayer.playDrum) {
      audioPlayer.playDrum(n.unpitched);
    } else if (n.pitch) {
      audioPlayer.playPitch(n.pitch, undefined, instrument);
    }
  }
}

export function getDurationFromBeatType(beatType: number): Duration {
  switch (beatType) {
    case 1:
      return Duration.Whole;
    case 2:
      return Duration.Half;
    case 4:
      return Duration.Quarter;
    case 8:
      return Duration.Eighth;
    case 16:
      return Duration.Sixteenth;
    case 32:
      return Duration.ThirtySecond;
    default:
      return Duration.Quarter;
  }
}

export function updateNoteInScore(
  score: Score,
  loc: NoteSelection,
  modify: (n: NoteSet, pitchIndex?: number) => NoteSet,
): Score {
  const note = getNoteFromScore(score, loc);
  if (!note) return score;

  return score.replaceNote(
    loc.partIndex,
    loc.staffIndex,
    loc.measureIndex,
    loc.noteIndex,
    modify(note, loc.pitchIndex),
    loc.voiceIndex || 0,
  );
}

export function findNextNoteInStaff(score: Score, loc: NoteSelection): NoteSelection | null {
  const part = score.parts[loc.partIndex];
  if (!part) return null;
  const staff = part.staves[loc.staffIndex];
  if (!staff) return null;

  const vIdx = loc.voiceIndex || 0;
  const measure = staff.measures[loc.measureIndex];
  const currentVoice = measure?.getVoice(vIdx) ?? [];

  if (measure && loc.noteIndex < currentVoice.length - 1) {
    return { ...loc, noteIndex: loc.noteIndex + 1 };
  }
  for (let m = loc.measureIndex + 1; m < staff.measures.length; m++) {
    const nextMeasure = staff.measures[m];
    const nextVoice = nextMeasure.getVoice(vIdx);

    if (nextVoice && nextVoice.length > 0) {
      return {
        partIndex: loc.partIndex,
        staffIndex: loc.staffIndex,
        measureIndex: m,
        noteIndex: 0,
        voiceIndex: vIdx,
      };
    }
  }
  return null;
}

export function findPrevNoteInStaff(score: Score, loc: NoteSelection): NoteSelection | null {
  const part = score.parts[loc.partIndex];
  if (!part) return null;
  const staff = part.staves[loc.staffIndex];
  if (!staff) return null;

  const vIdx = loc.voiceIndex || 0;

  if (loc.noteIndex > 0) {
    return { ...loc, noteIndex: loc.noteIndex - 1 };
  }
  for (let m = loc.measureIndex - 1; m >= 0; m--) {
    const prevMeasure = staff.measures[m];
    const prevVoice = prevMeasure?.getVoice(vIdx);

    if (prevVoice && prevVoice.length > 0) {
      return {
        partIndex: loc.partIndex,
        staffIndex: loc.staffIndex,
        measureIndex: m,
        noteIndex: prevVoice.length - 1,
        voiceIndex: vIdx,
      };
    }
  }
  return null;
}

export function getNoteAt(score: Score, loc: NoteSelection): NoteSet | null {
  return getNoteFromScore(score, loc);
}

export function moveNotes(
  score: Score,
  sources: NoteSelection[],
  target: {
    partIndex: number;
    staffIndex: number;
    measureIndex: number;
    noteIndex: number;
    voiceIndex?: number;
  },
  isFreeStyle?: boolean,
): Score {
  if (sources.length === 0) return score;

  // 1. Pre-calculate target onset before any modifications
  const targetMeasureOriginal =
    score.parts[target.partIndex].staves[target.staffIndex].measures[target.measureIndex];
  const targetVoiceIdx = target.voiceIndex ?? sources[0].voiceIndex ?? 0;
  const targetOnset = targetMeasureOriginal.getNoteOffset(targetVoiceIdx, target.noteIndex);

  // 2. Sort sources and collect notes to move
  const sortedSources = [...sources].sort((a, b) => {
    if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
    return (a.noteIndex || 0) - (b.noteIndex || 0);
  });

  const notesToMove: NoteSet[] = sortedSources
    .map((s) => getNoteFromScore(score, s)!)
    .filter((n) => n !== null);

  if (notesToMove.length === 0) return score;

  let newScore = score;

  // 3. Process Sources: Replace each with a rest to keep measure length constant
  const sourcesByMeasure = new Map<number, NoteSelection[]>();

  for (const s of sortedSources) {
    const list = sourcesByMeasure.get(s.measureIndex) || [];
    list.push(s);
    sourcesByMeasure.set(s.measureIndex, list);
  }

  for (const [mIdx, sList] of sourcesByMeasure.entries()) {
    let measure = newScore.parts[sList[0].partIndex].staves[sList[0].staffIndex].measures[mIdx];
    const vIdx = sList[0].voiceIndex || 0;

    const voice = [...(measure.getVoice(vIdx) || [])];

    // Replace each note with a rest of the same duration
    for (const s of sList) {
      if (voice[s.noteIndex]) {
        voice[s.noteIndex] = voice[s.noteIndex].withRest(true);
      }
    }

    measure = measure.withVoice(vIdx, voice);
    if (!isFreeStyle) {
      const ts = newScore.getTimeSignatureAt(mIdx);
      measure = measure.ensureIsValid(vIdx, ts);
    }

    newScore = newScore.replaceMeasure(
      sList[0].partIndex,
      sList[0].staffIndex,
      mIdx,
      measure,
      !isFreeStyle,
    );
  }

  // 4. Process Destination: Insert at target onset and consume overlapping notes
  let destMeasure =
    newScore.parts[target.partIndex].staves[target.staffIndex].measures[target.measureIndex];

  const voice = [...(destMeasure.getVoice(targetVoiceIdx) || [])];

  // Helper to flatten voice to onset-based stream
  const getStream = (v: NoteSet[]) => {
    let offset = 0;
    return v.map((ns) => {
      const d = ns.getDurationValue();
      const item = { ns, onset: offset, duration: d };
      offset += d;
      return item;
    });
  };

  const stream = getStream(voice);
  const totalMoveDur = notesToMove.reduce((sum, ns) => sum + ns.getDurationValue(), 0);
  const endOnset = targetOnset + totalMoveDur;

  // Split and filter the stream to make room for new notes
  const newStream: { ns: NoteSet; onset: number; duration: number }[] = [];

  for (const item of stream) {
    // Note is completely before move range
    if (item.onset + item.duration <= targetOnset + 0.001) {
      newStream.push(item);
    }
    // Note is completely after move range
    else if (item.onset >= endOnset - 0.001) {
      newStream.push(item);
    }
    // Note overlaps with move range
    else {
      // If it starts before, keep the part before
      if (item.onset < targetOnset - 0.001) {
        const durBefore = targetOnset - item.onset;
        let runningOffset = item.onset;
        decomposeDuration(durBefore).forEach(
          (d: { duration: Duration; dotCount: number }, idx: number, arr: unknown[]) => {
            const dValue = calculateDurationValue(d.duration, d.dotCount);
            newStream.push({
              ns: item.ns.withDuration(d.duration, d.dotCount).withTie(idx < arr.length - 1),
              onset: runningOffset,
              duration: dValue,
            });
            runningOffset += dValue;
          },
        );
      }

      // If it ends after, keep the part after but as a REST (as requested: "replace colliding notes with rests")
      if (item.onset + item.duration > endOnset + 0.001) {
        const durAfter = item.onset + item.duration - endOnset;
        let runningOffset = endOnset;
        decomposeDuration(durAfter).forEach((d: { duration: Duration; dotCount: number }) => {
          const dValue = calculateDurationValue(d.duration, d.dotCount);
          newStream.push({
            ns: new NoteSet([new Note(d.duration, undefined, true, d.dotCount)]),
            onset: runningOffset,
            duration: dValue,
          });
          runningOffset += dValue;
        });
      }
    }
  }

  // Insert moved notes into the stream
  let currentPos = targetOnset;
  const insertItems = notesToMove.map((ns) => {
    const d = ns.getDurationValue();
    const item = { ns, onset: currentPos, duration: d };
    currentPos += d;
    return item;
  });

  newStream.push(...insertItems);
  newStream.sort((a, b) => a.onset - b.onset);

  const finalVoice = newStream.map((s) => s.ns);
  destMeasure = destMeasure.withVoice(targetVoiceIdx, finalVoice);
  if (!isFreeStyle) {
    const destTs = newScore.getTimeSignatureAt(target.measureIndex);
    destMeasure = destMeasure.ensureIsValid(targetVoiceIdx, destTs);
  }

  newScore = newScore.replaceMeasure(
    target.partIndex,
    target.staffIndex,
    target.measureIndex,
    destMeasure,
    !isFreeStyle,
  );

  return newScore;
}

export function removeSlursForNote(score: Score, loc: NoteSelection): Score {
  const noteSet = getNoteFromScore(score, loc);
  if (!noteSet) return score;

  const slurNumbersToRemove = new Set<number>();
  const sls = noteSet.slurs || [];
  sls.forEach((s) => {
    if (s.number !== undefined) {
      slurNumbersToRemove.add(s.number);
    }
  });
  if (noteSet.slur && noteSet.slur.number !== undefined) {
    slurNumbersToRemove.add(noteSet.slur.number);
  }

  if (slurNumbersToRemove.size === 0) {
    return score;
  }

  let newScore = score;
  const part = newScore.parts[loc.partIndex];
  if (!part) return score;
  const staff = part.staves[loc.staffIndex];
  if (!staff) return score;

  staff.measures.forEach((measure, mIdx) => {
    measure.voices.forEach((voice, vIdx) => {
      voice.forEach((ns, nIdx) => {
        const currentSls = ns.slurs || [];
        const hasSlurToRemove =
          currentSls.some((s) => s.number !== undefined && slurNumbersToRemove.has(s.number)) ||
          (ns.slur?.number !== undefined && slurNumbersToRemove.has(ns.slur.number));

        if (hasSlurToRemove) {
          const filtered = currentSls.filter(
            (s) => s.number === undefined || !slurNumbersToRemove.has(s.number),
          );
          newScore = updateNoteInScore(
            newScore,
            {
              partIndex: loc.partIndex,
              staffIndex: loc.staffIndex,
              measureIndex: mIdx,
              voiceIndex: vIdx,
              noteIndex: nIdx,
            },
            (n) => n.withSlurs(filtered),
          );
        }
      });
    });
  });

  return newScore;
}

/**
 * Spanners written as a `start` on one note and a `stop` on a later one. Deleting either
 * end used to leave the other behind, and a start with no stop is drawn to the end of the
 * system.
 */
const PAIRED_SPANNERS: {
  get: (ns: NoteSet) => { placement: string } | undefined;
  clear: (ns: NoteSet) => NoteSet;
}[] = [
  { get: (ns) => ns.hairpin, clear: (ns) => ns.withHairpin(undefined) },
  { get: (ns) => ns.ottava, clear: (ns) => ns.withOttava(undefined) },
  { get: (ns) => ns.pedal, clear: (ns) => ns.withPedal(undefined) },
  { get: (ns) => ns.bracketLine, clear: (ns) => ns.withBracketLine(undefined) },
];

/**
 * Clear the far end of every hairpin, ottava, pedal and bracket line anchored on `loc`, so
 * that deleting the note does not leave half a spanner behind. The partner is looked for
 * along the same voice; slurs have their own numbered pairing in `removeSlursForNote`.
 */
export function removeSpannerPartnersForNote(score: Score, loc: NoteSelection): Score {
  const noteSet = getNoteFromScore(score, loc);
  const staff = score.parts[loc.partIndex]?.staves[loc.staffIndex];
  if (!noteSet || !staff) return score;

  const vIdx = loc.voiceIndex || 0;
  const positions: NoteSelection[] = [];
  staff.measures.forEach((m, mIdx) =>
    (m.getVoice(vIdx) || []).forEach((_, nIdx) =>
      positions.push({
        partIndex: loc.partIndex,
        staffIndex: loc.staffIndex,
        measureIndex: mIdx,
        voiceIndex: vIdx,
        noteIndex: nIdx,
      }),
    ),
  );
  const here = positions.findIndex(
    (p) => p.measureIndex === loc.measureIndex && p.noteIndex === loc.noteIndex,
  );
  if (here < 0) return score;

  let newScore = score;

  for (const kind of PAIRED_SPANNERS) {
    const placement = kind.get(noteSet)?.placement;
    if (placement !== 'start' && placement !== 'stop') continue;

    const step = placement === 'start' ? 1 : -1;
    const partner = placement === 'start' ? 'stop' : 'start';

    for (let i = here + step; i >= 0 && i < positions.length; i += step) {
      const candidate = getNoteFromScore(newScore, positions[i]);
      const other = candidate ? kind.get(candidate) : undefined;
      if (!other) continue;

      if (other.placement === partner) {
        newScore = updateNoteInScore(newScore, positions[i], kind.clear);
        break;
      }
      // Another spanner of the same kind opening or closing first means this end had no
      // partner of its own; a pedal's "change" or "continue" is still inside it.
      if (other.placement === placement) break;
    }
  }

  return newScore;
}

/**
 * Where the cursor belongs after the note at `sel` has been deleted: on whatever now covers
 * the beat it started on — the rest it became, or the rest it merged into. Keeping a cursor
 * lets the next key act straight away instead of needing a click first.
 */
export function selectionAtOnsetAfterEdit(
  before: Score,
  after: Score,
  sel: NoteSelection,
): NoteSelection | null {
  const vIdx = sel.voiceIndex || 0;
  const beforeMeasure =
    before.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
  const afterVoice =
    after.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex]?.getVoice(vIdx);
  if (!beforeMeasure || !afterVoice || afterVoice.length === 0) return null;

  const onset = beforeMeasure.getNoteOffset(vIdx, sel.noteIndex);
  let offset = 0;

  for (let i = 0; i < afterVoice.length; i++) {
    const end = offset + afterVoice[i].getDurationValue();
    if (onset < end - 1e-6) return { ...sel, noteIndex: i, pitchIndex: undefined };
    offset = end;
  }

  return { ...sel, noteIndex: afterVoice.length - 1, pitchIndex: undefined };
}

export function isScoreValid(score: Score): boolean {
  return score.isValid();
}

interface PlausibleDuration {
  duration: Duration;
  dotCount: number;
  value: number;
  ticks: number;
}

const TICKS_PER_QUARTER = 16;

const PLAUSIBLE_DURATIONS: readonly PlausibleDuration[] = [
  // Whole
  { duration: Duration.Whole, dotCount: 1, value: 6.0, ticks: 96 },
  { duration: Duration.Whole, dotCount: 0, value: 4.0, ticks: 64 },
  // Half
  { duration: Duration.Half, dotCount: 2, value: 3.5, ticks: 56 },
  { duration: Duration.Half, dotCount: 1, value: 3.0, ticks: 48 },
  { duration: Duration.Half, dotCount: 0, value: 2.0, ticks: 32 },
  // Quarter
  { duration: Duration.Quarter, dotCount: 2, value: 1.75, ticks: 28 },
  { duration: Duration.Quarter, dotCount: 1, value: 1.5, ticks: 24 },
  { duration: Duration.Quarter, dotCount: 0, value: 1.0, ticks: 16 },
  // Eighth
  { duration: Duration.Eighth, dotCount: 2, value: 0.875, ticks: 14 },
  { duration: Duration.Eighth, dotCount: 1, value: 0.75, ticks: 12 },
  { duration: Duration.Eighth, dotCount: 0, value: 0.5, ticks: 8 },
  // 16th
  { duration: Duration.Sixteenth, dotCount: 1, value: 0.375, ticks: 6 },
  { duration: Duration.Sixteenth, dotCount: 0, value: 0.25, ticks: 4 },
  // 32nd
  { duration: Duration.ThirtySecond, dotCount: 0, value: 0.125, ticks: 2 },
  // 64th
  { duration: Duration.SixtyFourth, dotCount: 0, value: 0.0625, ticks: 1 },
];

function getDurationPenalty(ns: NoteSet, cand: PlausibleDuration): number {
  const currVal = ns.getDurationValue();
  if (Math.abs(currVal - cand.value) < 0.0001) return 0;

  const ratio = cand.value / currVal;
  const logDiff = Math.abs(Math.log2(ratio));
  let penalty = 2.0 * logDiff;

  const origDotCount = ns.notes[0]?.dotCount ?? 0;
  const isDotChange =
    (Math.abs(ratio - 1.5) < 0.02 || Math.abs(ratio - 1 / 1.5) < 0.02) &&
    cand.dotCount > 0 !== origDotCount > 0;

  if (isDotChange) {
    penalty = 0.8;
  }

  const isHeadConfusion =
    (Math.abs(ratio - 2.0) < 0.02 || Math.abs(ratio - 0.5) < 0.02) &&
    cand.dotCount === 0 &&
    origDotCount === 0;

  if (isHeadConfusion) {
    penalty = 1.0;
  }

  if (ns.isRest) {
    penalty *= 0.7;
  }

  const isBeamed =
    !ns.isRest &&
    (ns.notes[0]?.beamGroup !== undefined ||
      (ns.notes[0]?.beamLevels !== undefined && Object.keys(ns.notes[0].beamLevels).length > 0));

  if (isBeamed) {
    if (cand.value > 0.5 + 0.001) {
      penalty += 100.0;
    } else {
      penalty *= 0.8;
    }
  }

  return penalty;
}

function applyDuration(ns: NoteSet, cand: PlausibleDuration): NoteSet {
  return ns.withDuration(cand.duration, cand.dotCount);
}

/** The x a PDF import recorded for a note's glyph (`coords:x,y` in its colour), if any. */
function importedX(ns: NoteSet): number | undefined {
  const match = /^coords:(-?[\d.]+),/.exec(ns.notes[0]?.color ?? '');
  return match ? Number(match[1]) : undefined;
}

/** How far the points sit from a line of the given slope (its height fitted): root-mean-square. */
function spreadAround(points: [number, number][], slope: number): number {
  const offsets = points.map(([t, x]) => x - slope * t);
  const mean = offsets.reduce((s, o) => s + o, 0) / offsets.length;
  return Math.sqrt(offsets.reduce((s, o) => s + (o - mean) ** 2, 0) / offsets.length);
}

/**
 * Page pixels per tick in the staff's good bars nearest `mIdx` that a PDF import placed (median of
 * up to four), or undefined when there are none to go by.
 */
export function importedPxPerTick(
  score: Pick<Score, 'isMeasureValid'>,
  staffMeasures: Measure[],
  mIdx: number,
): number | undefined {
  const slopes: { distance: number; slope: number }[] = [];
  staffMeasures.forEach((measure, i) => {
    if (i === mIdx || measure.voices.length !== 1 || !score.isMeasureValid(measure, i)) return;
    const voice = measure.voices[0];
    if (voice.length < 2) return;
    let at = 0;
    const points: [number, number][] = [];

    for (const ns of voice) {
      const x = importedX(ns);
      if (x === undefined) return;
      points.push([at, x]);
      at += ns.getDurationValue() * TICKS_PER_QUARTER;
    }

    const n = points.length;
    const mt = points.reduce((s, [t]) => s + t, 0) / n;
    const mx = points.reduce((s, [, x]) => s + x, 0) / n;
    const stt = points.reduce((s, [t]) => s + (t - mt) ** 2, 0);
    const slope = stt > 0 ? points.reduce((s, [t, x]) => s + (t - mt) * (x - mx), 0) / stt : 0;
    if (slope > 0) slopes.push({ distance: Math.abs(i - mIdx), slope });
  });
  const nearest = slopes
    .sort((p, q) => p.distance - q.distance)
    .slice(0, 4)
    .map((p) => p.slope);
  if (nearest.length === 0) return undefined;
  nearest.sort((p, q) => p - q);
  return nearest[Math.floor(nearest.length / 2)];
}

/**
 * A PDF import that misses a second voice puts both voices' notes in one, in page order, so the
 * bar holds exactly twice its meter (`B𝅗𝅥 𝄽 D𝅗𝅥 B♩` for `𝄽 D𝅗𝅥` over `B𝅗𝅥 B♩`). Shortening notes
 * until it fits, as the other repairs do, makes it add up but leaves it wrong. This splits it back
 * into two voices that each fill the bar with their durations untouched, choosing the split whose
 * onsets put the glyphs where the spacing of the staff's good bars (`pxPerTick`) says they go.
 *
 * A bar that is twice too long because a barline was missed is one line, spread over twice the
 * room: read as one voice it fits that spacing, so it is left for the other repairs.
 */
export function splitIntoTwoVoices(
  voice: NoteSet[],
  expectedDur: number,
  pxPerTick: number | undefined,
): [NoteSet[], NoteSet[]] | null {
  if (pxPerTick === undefined) return null;
  const n = voice.length;
  if (n < 3 || n > 16) return null;

  const ticks = voice.map((ns) => Math.round(ns.getDurationValue() * TICKS_PER_QUARTER));
  const target = Math.round(expectedDur * TICKS_PER_QUARTER);
  if (ticks.reduce((s, t) => s + t, 0) !== 2 * target) return null;

  const xs = voice.map(importedX);
  if (xs.some((x) => x === undefined)) return null;

  const single: [number, number][] = [];
  let at = 0;

  for (let i = 0; i < n; i++) {
    single.push([at, xs[i]!]);
    at += ticks[i];
  }

  const oneVoice = spreadAround(single, pxPerTick);

  let best: { mask: number; rms: number } | null = null;

  for (let mask = 1; mask < (1 << n) - 1; mask++) {
    const sums = [0, 0];
    const points: [number, number][] = [];

    for (let i = 0; i < n; i++) {
      const side = (mask >> i) & 1;
      points.push([sums[side], xs[i]!]);
      sums[side] += ticks[i];
    }
    if (sums[0] !== target || sums[1] !== target) continue;

    const rms = spreadAround(points, pxPerTick);
    if (!best || rms < best.rms) best = { mask, rms };
  }

  // Only when the page clearly reads as two voices: half the single-line misfit or less.
  if (!best || best.rms > oneVoice / 2) return null;

  // Stems follow the voice now, not the direction read off the page.
  const clean = (ns: NoteSet) =>
    ns.withNotes(ns.notes.map((note) => note.withStemDirection(undefined)));
  const sides: NoteSet[][] = [[], []];
  voice.forEach((ns, i) => sides[(best!.mask >> i) & 1].push(clean(ns)));

  const meanPitch = (v: NoteSet[]) => {
    const pitches = v.flatMap((ns) =>
      ns.isRest ? [] : ns.notes.map((note) => note.pitch?.midiNumber ?? 0),
    );
    return pitches.length ? pitches.reduce((s, p) => s + p, 0) / pitches.length : -Infinity;
  };
  if (sides.some((v) => v.every((ns) => ns.isRest))) return null;

  return meanPitch(sides[0]) >= meanPitch(sides[1]) ? [sides[0], sides[1]] : [sides[1], sides[0]];
}

/**
 * Makes one voice add up to `expectedDur` with the fewest, most plausible duration changes:
 * dropping or shrinking a rest, a triplet, one or two notes' durations, or a search over all of
 * them; a short voice is padded with rests when that costs less.
 */
export function repairVoiceToPlausible(
  voice: NoteSet[],
  expectedDur: number,
  measure: Measure,
  vIdx: number,
  ts: TimeSignature | undefined,
): NoteSet[] {
  if (voice.length === 0) {
    return measure.decomposeToRests(expectedDur, 0, ts);
  }

  const currentDur = voice.reduce((sum, ns) => sum + ns.getDurationValue(), 0);

  if (Math.abs(currentDur - expectedDur) <= 0.001) {
    return voice;
  }

  if (voice.every((ns) => ns.isRest)) {
    return measure.decomposeToRests(expectedDur, 0, ts);
  }

  const targetTicks = Math.round(expectedDur * TICKS_PER_QUARTER);
  let bestVoice: NoteSet[] | null = null;
  let bestScore = Infinity;

  // Option 1: Rest removal or shrink (when overfull)
  if (currentDur > expectedDur + 0.001) {
    const excess = currentDur - expectedDur;

    for (let i = 0; i < voice.length; i++) {
      if (!voice[i].isRest) continue;
      const restVal = voice[i].getDurationValue();

      if (Math.abs(restVal - excess) <= 0.001) {
        const cost = 0.5;

        if (cost < bestScore) {
          bestScore = cost;
          bestVoice = voice.filter((_, idx) => idx !== i);
        }
      } else if (restVal > excess + 0.001) {
        const remainingVal = restVal - excess;
        const matchingCand = PLAUSIBLE_DURATIONS.find(
          (c) => Math.abs(c.value - remainingVal) <= 0.001,
        );

        if (matchingCand) {
          const cost = getDurationPenalty(voice[i], matchingCand);

          if (cost < bestScore) {
            bestScore = cost;
            bestVoice = voice.map((ns, idx) => (idx === i ? applyDuration(ns, matchingCand) : ns));
          }
        }
      }
    }
  }

  // Option 2: Tuplet detection (3 consecutive equal non-rest notes without tuplet)
  if (currentDur > expectedDur + 0.001) {
    for (let i = 0; i <= voice.length - 3; i++) {
      const n0 = voice[i];
      const n1 = voice[i + 1];
      const n2 = voice[i + 2];
      const d0 = n0.getDurationValue();

      if (!n0.isRest && !n1.isRest && !n2.isRest && !n0.tuplet) {
        if (
          Math.abs(d0 - n1.getDurationValue()) <= 0.001 &&
          Math.abs(d0 - n2.getDurationValue()) <= 0.001
        ) {
          const saved = d0;

          if (Math.abs(currentDur - saved - expectedDur) <= 0.001) {
            const cost = 0.9;

            if (cost < bestScore) {
              bestScore = cost;
              bestVoice = voice.map((ns, idx) => {
                if (idx === i) return ns.withTuplet({ actual: 3, normal: 2, type: 'start' });
                if (idx === i + 1) return ns.withTuplet({ actual: 3, normal: 2, type: 'middle' });
                if (idx === i + 2) return ns.withTuplet({ actual: 3, normal: 2, type: 'stop' });
                return ns;
              });
            }
          }
        }
      }
    }
  }

  // Option 3: Single element duration adjustment
  for (let i = 0; i < voice.length; i++) {
    const curVal = voice[i].getDurationValue();
    const needed = curVal - (currentDur - expectedDur);

    if (needed > 0.03) {
      const cand = PLAUSIBLE_DURATIONS.find((c) => Math.abs(c.value - needed) <= 0.001);

      if (cand) {
        const cost = getDurationPenalty(voice[i], cand);

        if (cost < bestScore) {
          bestScore = cost;
          bestVoice = voice.map((ns, idx) => (idx === i ? applyDuration(ns, cand) : ns));
        }
      }
    }
  }

  // Option 4: Two elements duration adjustment (for N >= 2)
  if (voice.length >= 2 && voice.length <= 16) {
    const diffTicks = Math.round((currentDur - expectedDur) * TICKS_PER_QUARTER);

    for (let i = 0; i < voice.length - 1; i++) {
      const origTicksI = Math.round(voice[i].getDurationValue() * TICKS_PER_QUARTER);

      for (let j = i + 1; j < voice.length; j++) {
        const origTicksJ = Math.round(voice[j].getDurationValue() * TICKS_PER_QUARTER);
        const combinedTargetTicks = origTicksI + origTicksJ - diffTicks;
        if (combinedTargetTicks < 2) continue;

        for (const c1 of PLAUSIBLE_DURATIONS) {
          const neededTicksJ = combinedTargetTicks - c1.ticks;
          if (neededTicksJ < 1) continue;
          const c2 = PLAUSIBLE_DURATIONS.find((c) => c.ticks === neededTicksJ);
          if (!c2) continue;

          const cost = getDurationPenalty(voice[i], c1) + getDurationPenalty(voice[j], c2);

          if (cost < bestScore) {
            bestScore = cost;
            bestVoice = voice.map((ns, idx) => {
              if (idx === i) return applyDuration(ns, c1);
              if (idx === j) return applyDuration(ns, c2);
              return ns;
            });
          }
        }
      }
    }
  }

  // Option 5: Global DP over all elements. It costs notes × ticks × durations, so a long run of
  // semiquavers is still cheap; below that cap a busy bar would be cut at the barline instead.
  if (voice.length <= 48 && targetTicks <= 96) {
    const n = voice.length;
    // Grace notes take no time: they pass through as they are and need no tick of their own.
    const isGrace = voice.map((ns) => ns.getDurationValue() <= 0);
    const timedAfter = Array(n + 1).fill(0);

    for (let i = n - 1; i >= 0; i--) timedAfter[i] = timedAfter[i + 1] + (isGrace[i] ? 0 : 1);

    const dp: number[][] = Array.from({ length: n + 1 }, () =>
      Array(targetTicks + 1).fill(Infinity),
    );
    const parent: (PlausibleDuration | null)[][] = Array.from({ length: n + 1 }, () =>
      Array(targetTicks + 1).fill(null),
    );

    dp[0][0] = 0;

    for (let i = 0; i < n; i++) {
      const ns = voice[i];

      for (let t = 0; t <= targetTicks; t++) {
        if (dp[i][t] === Infinity) continue;

        if (isGrace[i]) {
          if (dp[i][t] < dp[i + 1][t]) dp[i + 1][t] = dp[i][t];
          continue;
        }

        for (const cand of PLAUSIBLE_DURATIONS) {
          const nt = t + cand.ticks;
          if (nt > targetTicks) continue;
          if (targetTicks - nt < timedAfter[i + 1]) continue;

          const pen = getDurationPenalty(ns, cand);
          const newCost = dp[i][t] + pen;

          if (newCost < dp[i + 1][nt]) {
            dp[i + 1][nt] = newCost;
            parent[i + 1][nt] = cand;
          }
        }
      }
    }

    if (dp[n][targetTicks] < bestScore) {
      bestScore = dp[n][targetTicks];
      const reconstructed: NoteSet[] = [];
      let currT = targetTicks;

      for (let i = n; i >= 1; i--) {
        if (isGrace[i - 1]) {
          reconstructed.unshift(voice[i - 1]);
          continue;
        }

        const cand = parent[i][currT]!;
        reconstructed.unshift(applyDuration(voice[i - 1], cand));
        currT -= cand.ticks;
      }
      bestVoice = reconstructed;
    }
  }

  // Option 6: Padding with rests (when underfull)
  if (currentDur < expectedDur - 0.001) {
    const gap = expectedDur - currentDur;
    const padCost = 0.4 * gap;

    if (padCost < bestScore) {
      bestScore = padCost;
      const rests = measure.decomposeToRests(gap, currentDur, ts);
      bestVoice = [...voice, ...rests];
    }
  }

  // Fallback: If nothing was found, use ensureIsValid to truncate/pad
  if (!bestVoice) {
    return measure.ensureIsValid(vIdx, ts).voices[vIdx] || voice;
  }

  const resultDur = bestVoice.reduce((sum, ns) => sum + ns.getDurationValue(), 0);

  if (Math.abs(resultDur - expectedDur) > 0.001) {
    const tempMeasure = measure.withVoices(
      measure.voices.map((v, i) => (i === vIdx ? bestVoice! : v)),
    );
    return tempMeasure.ensureIsValid(vIdx, ts).voices[vIdx] || bestVoice;
  }

  return bestVoice;
}

/** What {@link autocorrectWithReport} did, counted in bars (a bar counts once across staves). */
export interface AutocorrectReport {
  score: Score;
  /** Bars where a voice was adjusted or filled out with rests. */
  filledBars: number;
  /** Bars still holding more than their meter (0 when fully corrected). */
  tooLongBars: number;
  /** Total number of invalid bars that were repaired. */
  correctedBars: number;
}

/**
 * Repairs every invalid measure in the score so that the score is 100% valid.
 * For measures that are not 100% correct, it uses the most plausible values
 * for the elements (notes, rests, tuplets).
 */
export function autocorrectWithReport(score: Score): AutocorrectReport {
  let newScore = score;
  const corrected = new Set<number>();
  const tooLong = new Set<number>();

  for (let partIdx = 0; partIdx < newScore.parts.length; partIdx++) {
    const part = newScore.parts[partIdx];

    for (let staffIdx = 0; staffIdx < part.staves.length; staffIdx++) {
      const staff = part.staves[staffIdx];
      if (staff.isMirror) continue;

      for (let mIdx = 0; mIdx < staff.measures.length; mIdx++) {
        let measure = staff.measures[mIdx];
        if (newScore.isMeasureValid(measure, mIdx)) continue;

        const ts = measure.timeSignature ?? newScore.getTimeSignatureAt(mIdx);
        const expected = ts ? (ts.beats * 4) / ts.beatType : 4;
        const isPickup = !!(newScore.measureMetadata[mIdx]?.isPickup || measure.isPickup);

        if (measure.voices.length === 0 && !isPickup) {
          measure = new Measure([[]]).ensureIsValid(0, ts);
          corrected.add(mIdx);
          newScore = newScore.replaceMeasure(partIdx, staffIdx, mIdx, measure, true);
          continue;
        }

        let measureChanged = false;
        let newVoices = [...measure.voices];

        const split =
          !isPickup && newVoices.length === 1
            ? splitIntoTwoVoices(
                newVoices[0],
                expected,
                importedPxPerTick(newScore, staff.measures, mIdx),
              )
            : null;

        if (split) {
          newVoices = split;
          measureChanged = true;
        }

        for (let vIdx = 0; vIdx < newVoices.length; vIdx++) {
          const voice = newVoices[vIdx] || [];
          const total = voice.reduce((sum, ns) => sum + ns.getDurationValue(), 0);

          if (isPickup) {
            if (total > expected + 0.001) {
              newVoices[vIdx] = repairVoiceToPlausible(voice, expected, measure, vIdx, ts);
              measureChanged = true;
            }
          } else {
            if (Math.abs(total - expected) > 0.001) {
              newVoices[vIdx] = repairVoiceToPlausible(voice, expected, measure, vIdx, ts);
              measureChanged = true;
            }
          }
        }

        if (measureChanged) {
          measure = measure.withVoices(newVoices);
          corrected.add(mIdx);
          newScore = newScore.replaceMeasure(partIdx, staffIdx, mIdx, measure, true);
        }
      }
    }
  }

  // Final check: ensure every measure passes isMeasureValid, applying ensureIsValid if needed
  for (let partIdx = 0; partIdx < newScore.parts.length; partIdx++) {
    const part = newScore.parts[partIdx];

    for (let staffIdx = 0; staffIdx < part.staves.length; staffIdx++) {
      const staff = part.staves[staffIdx];
      if (staff.isMirror) continue;
      for (let mIdx = 0; mIdx < staff.measures.length; mIdx++) {
        let measure = staff.measures[mIdx];

        if (!newScore.isMeasureValid(measure, mIdx)) {
          const ts = measure.timeSignature ?? newScore.getTimeSignatureAt(mIdx);
          const voiceCount = Math.max(1, measure.voices.length);

          for (let v = 0; v < voiceCount; v++) {
            measure = measure.ensureIsValid(v, ts);
          }
          corrected.add(mIdx);
          newScore = newScore.replaceMeasure(partIdx, staffIdx, mIdx, measure, true);
        }
      }
    }
  }

  return {
    score: newScore,
    filledBars: corrected.size,
    tooLongBars: tooLong.size,
    correctedBars: corrected.size,
  };
}

export function autocorrectScore(score: Score): Score {
  return autocorrectWithReport(score).score;
}

export function applySelectionColorToScore(
  score: Score,
  selection: NoteSelection[],
  isFullMeasureSelection: boolean,
  color: string = '#2aaa59',
): Score {
  if (!selection || selection.length === 0 || isFullMeasureSelection) {
    return score;
  }

  const selectionMap = new Map<string, Map<number, Set<number | undefined>>>();

  selection.forEach((s) => {
    const msrKey = `${s.partIndex}-${s.staffIndex}-${s.measureIndex}`;

    if (!selectionMap.has(msrKey)) {
      selectionMap.set(msrKey, new Map());
    }

    const noteMap = selectionMap.get(msrKey)!;

    if (!noteMap.has(s.noteIndex)) {
      noteMap.set(s.noteIndex, new Set());
    }
    noteMap.get(s.noteIndex)!.add(s.pitchIndex);
  });

  const newParts = score.parts.map((part, pIdx) => {
    const partModified = false;
    const newStaves = part.staves.map((staff, sIdx) => {
      let staffModified = false;
      const newMeasures = staff.measures.map((measure, mIdx) => {
        const msrKey = `${pIdx}-${sIdx}-${mIdx}`;
        const noteMap = selectionMap.get(msrKey);
        if (!noteMap) return measure;

        staffModified = true;
        let measureModified = false;

        const newVoices = measure.voices.map((voice) => {
          let voiceModified = false;
          const newNotes = voice.map((noteSet, nIdx) => {
            const pitchSet = noteMap.get(nIdx);
            if (!pitchSet) return noteSet;

            voiceModified = true;
            measureModified = true;

            if (pitchSet.has(undefined)) {
              return noteSet.withColor(color);
            }

            const updatedNotes = noteSet.notes.map((note, pitchIdx) => {
              if (pitchSet.has(pitchIdx)) {
                return note.withColor(color);
              }
              return note;
            });
            return noteSet.withNotes(updatedNotes);
          });

          return voiceModified ? newNotes : voice;
        });

        return measureModified ? measure.withVoices(newVoices) : measure;
      });

      return staffModified ? staff.withMeasures(newMeasures) : staff;
    });

    return partModified || newStaves.some((s, idx) => s !== part.staves[idx])
      ? part.withStaves(newStaves)
      : part;
  });

  return score.withParts(newParts);
}

/**
 * Returns true if the measure contains a secondary cue voice (Behind Bars pp. 564–570).
 */
export function measureHasCueVoice(measure: Measure | undefined): boolean {
  if (!measure) return false;
  return measure.voices.some((voice, vIdx) => vIdx > 0 && voice.some((ns) => ns.isCue));
}

/**
 * Automatically generates or removes a cue voice on `measureIndex` of `(partIndex, staffIndex)`
 * by copying the sounding voice from another part/staff in `score` and marking it with
 * `isCue: true` plus the source instrument label (Behind Bars pp. 564–570, CUE-GEN).
 */
export function toggleMeasureCueNotes(
  score: Score,
  partIndex: number,
  staffIndex: number,
  measureIndex: number,
  enabled?: boolean,
): Score {
  const targetPart = score.parts[partIndex];
  const targetStaff = targetPart?.staves[staffIndex];
  const targetMeasure = targetStaff?.measures[measureIndex];
  if (!targetMeasure) return score;

  const currentlyHasCue = measureHasCueVoice(targetMeasure);
  const shouldEnable = enabled !== undefined ? enabled : !currentlyHasCue;

  if (!shouldEnable) {
    const remainingVoices = targetMeasure.voices.filter(
      (voice, vIdx) => vIdx === 0 || !voice.some((ns) => ns.isCue),
    );
    const updatedMeasure = targetMeasure
      .withVoices(remainingVoices.length > 0 ? remainingVoices : [targetMeasure.voices[0] || []])
      .withStaffText(undefined);
    return score.replaceMeasure(partIndex, staffIndex, measureIndex, updatedMeasure);
  }

  // Find the first other part/staff with sounding notes in this measure
  let sourceVoice: NoteSet[] | undefined;
  let sourceLabel: string | undefined;

  for (let pIdx = 0; pIdx < score.parts.length; pIdx++) {
    const p = score.parts[pIdx];

    for (let sIdx = 0; sIdx < p.staves.length; sIdx++) {
      if (pIdx === partIndex && sIdx === staffIndex) continue;
      const m = p.staves[sIdx]?.measures[measureIndex];
      const v0 = m?.voices[0];

      if (v0 && v0.some((ns) => !ns.isRest)) {
        sourceVoice = v0;
        sourceLabel = p.abbreviation || p.name || 'Cue';
        break;
      }
    }
    if (sourceVoice) break;
  }

  if (!sourceVoice) {
    sourceVoice = targetMeasure.voices[0] || [];
    sourceLabel = targetPart?.abbreviation || targetPart?.name || 'Cue';
  }

  const cueVoice = sourceVoice.map((ns, idx) => {
    const cloned = NoteSet.fromJSON(ns.toJSON()).withCue(true);
    return idx === 0 && sourceLabel ? cloned.withStaffText(sourceLabel) : cloned;
  });

  const nonCueVoices = targetMeasure.voices.filter(
    (voice, vIdx) => vIdx === 0 || !voice.some((ns) => ns.isCue),
  );
  const updatedMeasure = targetMeasure
    .withVoices([...nonCueVoices, cueVoice])
    .withStaffText(sourceLabel);

  return score.replaceMeasure(partIndex, staffIndex, measureIndex, updatedMeasure);
}

const CONDENSING_LABELS = new Set(['a 2', 'I.', 'II.', 'I. / II.']);

export function measureIsCondensed(measure: Measure | undefined): boolean {
  if (!measure) return false;
  if (measure.staffText && CONDENSING_LABELS.has(measure.staffText)) return true;
  const firstSounding = measure.voices[0]?.find((ns) => !ns.isRest);
  return Boolean(firstSounding?.staffText && CONDENSING_LABELS.has(firstSounding.staffText));
}

function voicesAreUnison(v1: NoteSet[], v2: NoteSet[]): boolean {
  if (v1.length !== v2.length || v1.length === 0) return false;
  return v1.every((ns1, idx) => {
    const ns2 = v2[idx];
    if (ns1.isRest !== ns2.isRest) return false;
    if (Math.abs(ns1.getDurationValue() - ns2.getDurationValue()) > 1e-4) return false;
    if (ns1.isRest) return true;
    const p1 = ns1.notes.map((n) => n.pitch?.midiNumber).sort();
    const p2 = ns2.notes.map((n) => n.pitch?.midiNumber).sort();
    return p1.length === p2.length && p1.every((m, i) => m === p2[i]);
  });
}

/**
 * Automatically condenses a companion staff/part into `(partIndex, staffIndex, measureIndex)`
 * with standard orchestral condensing labels (`"a 2"`, `"I."`, `"II."`, `"I. / II."`,
 * Behind Bars pp. 509–514, COND-1), or reverts condensing when toggled off.
 */
export function toggleMeasureCondensing(
  score: Score,
  partIndex: number,
  staffIndex: number,
  measureIndex: number,
  enabled?: boolean,
): Score {
  const targetPart = score.parts[partIndex];
  const targetStaff = targetPart?.staves[staffIndex];
  const targetMeasure = targetStaff?.measures[measureIndex];
  if (!targetMeasure) return score;

  const currentlyCondensed = measureIsCondensed(targetMeasure);
  const shouldEnable = enabled !== undefined ? enabled : !currentlyCondensed;

  if (!shouldEnable) {
    const cleanedV0 = (targetMeasure.voices[0] || []).map((ns) =>
      ns.staffText && CONDENSING_LABELS.has(ns.staffText) ? ns.withStaffText(undefined) : ns,
    );
    const nextStaffText =
      targetMeasure.staffText && CONDENSING_LABELS.has(targetMeasure.staffText)
        ? undefined
        : targetMeasure.staffText;
    const updatedMeasure = targetMeasure.withVoices([cleanedV0]).withStaffText(nextStaffText);
    return score.replaceMeasure(partIndex, staffIndex, measureIndex, updatedMeasure);
  }

  const companionStaff =
    targetPart?.staves[staffIndex + 1] ??
    score.parts[partIndex + 1]?.staves[0] ??
    score.parts.find((_, idx) => idx !== partIndex)?.staves[0];
  const companionVoice =
    companionStaff?.measures[measureIndex]?.voices[0] ?? targetMeasure.voices[1];

  const v1 = targetMeasure.voices[0] || [];
  const v1HasNotes = v1.some((ns) => !ns.isRest);
  const v2HasNotes = Boolean(companionVoice && companionVoice.some((ns) => !ns.isRest));

  const labelFirstSounding = (voice: NoteSet[], label: string): NoteSet[] => {
    let labelled = false;
    return voice.map((ns) => {
      const cloned = NoteSet.fromJSON(ns.toJSON());

      if (!labelled && !cloned.isRest) {
        labelled = true;
        return cloned.withStaffText(label);
      }
      return cloned;
    });
  };

  if (!companionVoice || (v1HasNotes && v2HasNotes && voicesAreUnison(v1, companionVoice))) {
    const nextV0 = labelFirstSounding(v1, 'a 2');
    const updatedMeasure = targetMeasure.withVoices([nextV0]).withStaffText('a 2');
    return score.replaceMeasure(partIndex, staffIndex, measureIndex, updatedMeasure);
  }

  if (v1HasNotes && !v2HasNotes) {
    const nextV0 = labelFirstSounding(v1, 'I.');
    const updatedMeasure = targetMeasure.withVoices([nextV0]).withStaffText('I.');
    return score.replaceMeasure(partIndex, staffIndex, measureIndex, updatedMeasure);
  }

  if (!v1HasNotes && v2HasNotes) {
    const nextV0 = labelFirstSounding(companionVoice, 'II.');
    const updatedMeasure = targetMeasure.withVoices([nextV0]).withStaffText('II.');
    return score.replaceMeasure(partIndex, staffIndex, measureIndex, updatedMeasure);
  }

  // Two distinct sounding lines: Voice 1 stem-up (Player I) and Voice 2 stem-down (Player II)
  const stemUpV1 = labelFirstSounding(v1, 'I. / II.').map((ns) =>
    ns.isRest ? ns : ns.withStemDirection(StemDirection.Up),
  );
  const stemDownV2 = companionVoice.map((ns) => {
    const cloned = NoteSet.fromJSON(ns.toJSON());
    return cloned.isRest ? cloned : cloned.withStemDirection(StemDirection.Down);
  });
  const updatedMeasure = targetMeasure.withVoices([stemUpV1, stemDownV2]).withStaffText('I. / II.');
  return score.replaceMeasure(partIndex, staffIndex, measureIndex, updatedMeasure);
}

const HARP_STEP_ORDER = ['D', 'C', 'B', 'E', 'F', 'G', 'A'] as const;
const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'] as const;
const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'] as const;
const MIDI_DIATONIC_STEP: Record<number, { step: string; alter: number }> = {
  0: { step: 'C', alter: 0 },
  1: { step: 'C', alter: 1 },
  2: { step: 'D', alter: 0 },
  3: { step: 'E', alter: -1 },
  4: { step: 'E', alter: 0 },
  5: { step: 'F', alter: 0 },
  6: { step: 'F', alter: 1 },
  7: { step: 'G', alter: 0 },
  8: { step: 'A', alter: -1 },
  9: { step: 'A', alter: 0 },
  10: { step: 'B', alter: -1 },
  11: { step: 'B', alter: 0 },
};

/**
 * Derives the 7 harp pedal positions `[D, C, B, E, F, G, A]` (`-1` flat, `0` natural, `1` sharp)
 * from the active key signature and any explicit accidentals in the measure (*Behind Bars* pp. 366–369).
 */
export function deriveHarpPedalsForMeasure(
  score: Score,
  partIndex: number,
  staffIndex: number,
  measureIndex: number,
): number[] {
  const staff = score.parts[partIndex]?.staves[staffIndex];
  const measure = staff?.measures[measureIndex];
  const ks = measure?.keySignature ?? score.getKeySignatureAt(measureIndex);
  const fifths = ks?.fifths ?? 0;

  const stepMap: Record<string, number> = {
    D: 0,
    C: 0,
    B: 0,
    E: 0,
    F: 0,
    G: 0,
    A: 0,
  };

  if (fifths > 0) {
    for (let i = 0; i < Math.min(7, fifths); i++) {
      stepMap[SHARP_ORDER[i]] = 1;
    }
  } else if (fifths < 0) {
    for (let i = 0; i < Math.min(7, -fifths); i++) {
      stepMap[FLAT_ORDER[i]] = -1;
    }
  }

  if (measure) {
    for (const voice of measure.voices) {
      for (const ns of voice) {
        if (ns.isRest) continue;
        for (const note of ns.notes) {
          if (!note.pitch || !note.accidental) continue;
          const pc = ((note.pitch.midiNumber % 12) + 12) % 12;
          const base = MIDI_DIATONIC_STEP[pc];
          if (!base) continue;
          if (note.accidental === Accidental.Sharp) stepMap[base.step] = 1;
          else if (note.accidental === Accidental.Flat) stepMap[base.step] = -1;
          else if (note.accidental === Accidental.Natural) stepMap[base.step] = 0;
        }
      }
    }
  }

  return HARP_STEP_ORDER.map((step) => stepMap[step] ?? 0);
}

/**
 * Toggles a 7-pedal harp diagram on `(partIndex, staffIndex, measureIndex)` (HRP-1).
 */
export function toggleMeasureHarpPedals(
  score: Score,
  partIndex: number,
  staffIndex: number,
  measureIndex: number,
  enabled?: boolean,
): Score {
  const measure = score.parts[partIndex]?.staves[staffIndex]?.measures[measureIndex];
  if (!measure) return score;

  const currentlyHas = Boolean(measure.harpPedals && measure.harpPedals.length === 7);
  const shouldEnable = enabled !== undefined ? enabled : !currentlyHas;

  const nextPedals = shouldEnable
    ? deriveHarpPedalsForMeasure(score, partIndex, staffIndex, measureIndex)
    : undefined;

  return score.replaceMeasure(
    partIndex,
    staffIndex,
    measureIndex,
    measure.withHarpPedals(nextPedals),
  );
}
