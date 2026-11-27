/**
 * Turns a recorded keyboard performance into notated rhythm.
 *
 * A player never lands exactly on the grid, releases keys early (staccato) or
 * late (legato overlap), drifts away from the metronome, rolls chords and hits
 * the odd wrong key. The quantizer's job is to recover what they *meant* to
 * play, in five passes:
 *
 *   1. `removeAccidentalNotes` — merge key bounces, drop stray keys (short
 *      notes against a much longer one a few semitones away).
 *   2. `clusterOnsets` — notes struck together become one event; looser
 *      chords are merged later, when placing, if the timing supports it.
 *   3. `fitTimeMap` + `trackDrift` — the player's constant lag and tempo
 *      against the click, then slow drift followed note by note.
 *   4. `assignOnsets` — a Viterbi search over grid positions weighing timing
 *      error against rhythmic likelihood: straight or triplet per beat, long
 *      notes on beats, and — on a second pass — the take's own vocabulary of
 *      positions (`learnPositionCosts`) and gaps between onsets (`learnGapCosts`).
 *   5. `assignDurations` — a note lasts until the next event unless the player
 *      clearly left a silence, judged against their own articulation
 *      (`estimateArticulation`); a note held over later events is a second voice.
 *
 * Positions are in quarter notes from the recording's downbeat. The rules are
 * tuned against `test/transcription` (synthetic performances, with a held-out
 * set) — run its report before and after changing any constant here.
 */
import { decomposeDuration } from '../../models/types';

export interface RecordedMidiNote {
  midi: number;
  velocity: number;
  startMs: number;
  endMs: number;
}

export interface QuantizerOptions {
  /** How long a quarter note lasts at the tempo the take was played to. */
  quarterMs: number;
  /** Finest straight subdivision of a quarter note: 0.5 (8th), 0.25 (16th) or 0.125 (32nd). */
  finestSubdivision?: number;
  /** Allow eighth-note triplets. */
  allowTriplets?: boolean;
  /**
   * Where each measure starts, in quarter notes from the downbeat (ascending,
   * starting at 0). Lets the last note end at its barline instead of spilling
   * into an empty bar because the final key was held on.
   */
  measureStarts?: number[];
  /**
   * Where each beat falls, in quarter notes from the downbeat (ascending). A
   * dotted quarter in 6/8, a half note in 2/2. Defaults to every quarter note.
   */
  beats?: number[];
  /**
   * When true, timestamps are already beat-warped onto the canonical clock
   * (e.g. by `beatAndMeterTracker`), so constant-tempo refitting is skipped.
   */
  preWarpedBeats?: boolean;
}

export interface QuantizedNote {
  midi: number;
  velocity: number;
  /** Quarter notes from the downbeat. */
  onset: number;
  duration: number;
  /** 0 for the main voice, 1 for notes held under (or over) it. */
  voice: number;
}

export interface QuantizedPerformance {
  notes: QuantizedNote[];
  /** Beats (whole quarters from the downbeat) subdivided in triplets. */
  tripletBeats: Set<number>;
  /** The player's constant lag behind the metronome, in ms. */
  offsetMs: number;
  /** Played beat length / metronome beat length (> 1 is slower than the click). */
  tempoScale: number;
}

const EPS = 1e-6;

/** Shorter than this is a key bounce, not a note. */
const MIN_KEY_MS = 25;
/** A stray key is shorter than this… */
const STRAY_MAX_MS = 130;
/** …this close in pitch to a longer note sounding at the same time… */
const STRAY_MAX_SEMITONES = 4;
/** …and that note is at least this many times longer. */
const STRAY_LENGTH_RATIO = 2.5;
/** Struck this close to a longer note counts as struck with it. */
const STRUCK_TOGETHER_MS = 80;
/** A key bounce: a strike this short… */
const BOUNCE_MAX_MS = 45;
/** …released and struck again within this long. */
const BOUNCE_GAP_MS = 40;

/** Cost of placing an onset on each kind of grid position (lower = more likely). */
const COMPLEXITY = {
  beat: 0,
  eighth: 1,
  sixteenth: 2,
  thirtySecond: 3.5,
  triplet: 1.2,
};
/** Extra cost for subdividing a beat in triplets at all. */
const TRIPLET_BEAT_COST = 1.5;
/** …once the take has shown a complete triplet beat, triplets elsewhere are expected. */
const TRIPLET_BEAT_COST_IN_TRIPLET_PIECE = 0.3;
/**
 * A beat with a single triplet onset is usually a late straight eighth (or
 * swing), not a triplet: charged with the first triplet onset of a beat and
 * refunded by the second.
 */
const LONE_TRIPLET_COST = 2;
/** Two events placed on the same grid position (they become one chord). */
const MERGE_COST = 3;
/** Cap on one event's cost while fitting the time map, so outliers can't steer it. */
const FIT_COST_CAP = 9;

/** The share of the time to the next note a player of this style holds a key. */
const ARTICULATION_PERCENTILE = 0.75;

/** Shrinks the drift tracker's slope towards zero (in beats², see `driftAt`). */
const RIDGE = 10;

// ---------------------------------------------------------------------------
// 1. Clean-up
// ---------------------------------------------------------------------------

/**
 * A key that bounces — a very short strike, released and struck again almost
 * at once — is one note: the first strike's start, the second's release.
 */
export function mergeKeyBounces(notes: RecordedMidiNote[]): RecordedMidiNote[] {
  const ordered = [...notes].sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);
  const result: RecordedMidiNote[] = [];
  const lastByKey = new Map<number, RecordedMidiNote>();

  for (const note of ordered) {
    const previous = lastByKey.get(note.midi);

    if (
      previous &&
      previous.endMs - previous.startMs <= BOUNCE_MAX_MS &&
      note.startMs - previous.endMs <= BOUNCE_GAP_MS
    ) {
      previous.endMs = Math.max(previous.endMs, note.endMs);
      previous.velocity = Math.max(previous.velocity, note.velocity);
      continue;
    }

    const copy = { ...note };
    result.push(copy);
    lastByKey.set(note.midi, copy);
  }
  return result;
}

/**
 * Drops key bounces (too short to be a note) and stray keys. A stray is short
 * and sits against a much longer note a few semitones away: either brushed
 * while striking it (a step away, struck together, softer or tiny), or
 * sounding inside it — then it must also have been struck with it or be
 * clearly softer, so a deliberate passing note played over a held key stays.
 * In a take that is a single melodic line, any short note inside a nearby
 * longer one is a stray. Chord tones are as long as their chord, so they never
 * look like this.
 */
export function removeAccidentalNotes(notes: RecordedMidiNote[]): RecordedMidiNote[] {
  const played = mergeKeyBounces(notes)
    .filter((note) => note.endMs - note.startMs >= MIN_KEY_MS)
    .sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);
  const singleLine = isSingleLine(played);

  return played.filter((note) => {
    const length = note.endMs - note.startMs;
    if (length > STRAY_MAX_MS) return true;

    const strayAgainst = played.some((other) => {
      if (other === note || other.midi === note.midi) return false;
      const distance = Math.abs(other.midi - note.midi);
      if (distance > STRAY_MAX_SEMITONES) return false;
      // In a single melodic line nothing sounds under a note, so a short note
      // entirely inside another one is a slip, however firmly it was struck.
      // (A legato overlap is not inside: the next note outlasts the previous.)
      if (
        singleLine &&
        note.startMs > other.startMs + STRUCK_TOGETHER_MS / 2 &&
        note.endMs <= other.endMs + 10 &&
        other.endMs - other.startMs >= 1.5 * length
      ) {
        return true;
      }

      const otherLength = other.endMs - other.startMs;
      const tiny = length <= 0.25 * otherLength;
      const together = Math.abs(other.startMs - note.startMs) <= STRUCK_TOGETHER_MS;

      // Brushed: a step away, struck with the note, softer than it or tiny.
      if (distance <= 2 && together && otherLength >= 2 * length) {
        if (note.velocity <= 0.8 * other.velocity || tiny) return true;
      }

      // Inside: mostly within the other note's sound.
      if (otherLength < STRAY_LENGTH_RATIO * length) return false;
      const overlap = Math.min(note.endMs, other.endMs) - Math.max(note.startMs, other.startMs);
      if (overlap < 0.5 * length) return false;
      const soft = note.velocity <= 0.75 * other.velocity;
      // A tiny slip comes right after striking; a passing note later in a held one stays.
      const early = note.startMs - other.startMs <= 0.5 * otherLength;
      return (
        (together && (note.velocity <= 0.9 * other.velocity || tiny)) || soft || (tiny && early)
      );
    });

    return !strayAgainst;
  });
}

/**
 * Whether a take is one melodic line: hardly any note shares most of its
 * sound with another (chords do), and no note sounds inside another one far
 * away in pitch (a held melody over an accompaniment, however short its
 * notes). A few slips near the melody and legato overlaps don't change that.
 */
function isSingleLine(notes: RecordedMidiNote[]): boolean {
  if (notes.length < 6) return false;
  let shared = 0;

  for (const note of notes) {
    const length = note.endMs - note.startMs;
    let sharesSound = false;

    for (const other of notes) {
      if (other === note) continue;
      const overlap = Math.min(note.endMs, other.endMs) - Math.max(note.startMs, other.startMs);
      if (overlap <= 0.5 * length) continue;
      if (Math.abs(other.midi - note.midi) > STRAY_MAX_SEMITONES) return false;
      if (overlap > 0.5 * (other.endMs - other.startMs)) sharesSound = true;
    }
    if (sharesSound) shared++;
  }
  return shared <= 0.1 * notes.length;
}

// ---------------------------------------------------------------------------
// 2. Chords
// ---------------------------------------------------------------------------

export interface OnsetEvent {
  notes: RecordedMidiNote[];
  /** When the event was struck: its earliest note, so a rolled chord starts with its first note. */
  timeMs: number;
}

/**
 * Groups notes struck together. A group spans at most `spanMs` from its first
 * note and never holds the same key twice (a repeated key is a new event).
 */
export function clusterOnsets(notes: RecordedMidiNote[], spanMs: number): OnsetEvent[] {
  const events: OnsetEvent[] = [];
  const ordered = [...notes].sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);

  for (const note of ordered) {
    const last = events[events.length - 1];

    if (
      last &&
      note.startMs - last.timeMs <= spanMs &&
      !last.notes.some((other) => other.midi === note.midi)
    ) {
      last.notes.push(note);
      continue;
    }
    events.push({ notes: [note], timeMs: note.startMs });
  }

  return events;
}

// ---------------------------------------------------------------------------
// Grid helpers
// ---------------------------------------------------------------------------

function fractionOfBeat(position: number): number {
  const frac = position - Math.floor(position + EPS);
  return frac < EPS || frac > 1 - EPS ? 0 : frac;
}

function isMultiple(value: number, step: number): boolean {
  return Math.abs(value / step - Math.round(value / step)) < 1e-4;
}

function isTripletPosition(position: number): boolean {
  const frac = fractionOfBeat(position);
  return frac > 0 && isMultiple(frac, 1 / 3) && !isMultiple(frac, 0.125);
}

type PositionClass = keyof typeof COMPLEXITY;
/** What placing an onset on each kind of grid position costs. */
export type PositionCosts = Record<PositionClass, number>;

function positionClass(position: number): PositionClass {
  if (isTripletPosition(position)) return 'triplet';
  const frac = fractionOfBeat(position);
  if (frac === 0) return 'beat';
  if (isMultiple(frac, 0.5)) return 'eighth';
  if (isMultiple(frac, 0.25)) return 'sixteenth';
  return 'thirtySecond';
}

/** Default cost of a straight grid position. */
function straightComplexity(position: number): number {
  return COMPLEXITY[positionClass(position)];
}

function complexity(position: number, costs: PositionCosts = COMPLEXITY): number {
  return costs[positionClass(position)];
}

/** Pseudo-counts behind the default costs when learning a piece's own. */
const VOCABULARY_PRIOR_WEIGHT = 4;

/**
 * The rhythmic vocabulary of this take: how often its onsets fell on beats,
 * eighths, sixteenths… in a first placement, blended with the default costs
 * (as `VOCABULARY_PRIOR_WEIGHT` pseudo-onsets) and turned back into costs. In
 * a piece of quarters and eighths a note near a sixteenth is then most likely
 * a timing slip, while a run of sixteenths makes the next one cheap.
 */
export function learnPositionCosts(positions: number[]): PositionCosts {
  const classes = Object.keys(COMPLEXITY) as PositionClass[];
  const unique = [...new Set(positions.map((p) => Math.round(p * 48)))].map((k) => k / 48);
  const prior = Object.fromEntries(
    classes.map((c) => [c, Math.exp(-COMPLEXITY[c] / 2)]),
  ) as PositionCosts;
  const priorTotal = classes.reduce((sum, c) => sum + prior[c], 0);
  const counts = Object.fromEntries(classes.map((c) => [c, 0])) as PositionCosts;
  for (const position of unique) counts[positionClass(position)] += 1;

  const probability = (c: PositionClass) =>
    (counts[c] + (VOCABULARY_PRIOR_WEIGHT * prior[c]) / priorTotal) /
    (unique.length + VOCABULARY_PRIOR_WEIGHT);
  const likeliest = Math.max(...classes.map(probability));

  return Object.fromEntries(
    classes.map((c) => [c, 2 * Math.log(likeliest / probability(c))]),
  ) as PositionCosts;
}

/**
 * Typical timing noise, in beats: a fixed motor jitter plus a share of the beat
 * (people are proportionally less precise at slow tempos too).
 */
export function timingSigma(quarterMs: number): number {
  return (20 + 0.04 * quarterMs) / quarterMs;
}

/**
 * Timing noise measured from a first pass's residuals. Snapping to the nearest
 * slot hides part of the error, hence the inflation; capped so a hopelessly
 * loose take still has some rhythm left to find.
 */
function measuredSigma(residuals: number[], quarterMs: number): number {
  if (residuals.length < 4) return timingSigma(quarterMs);
  const rms = Math.sqrt(residuals.reduce((sum, r) => sum + r * r, 0) / residuals.length);
  return Math.min(0.15, Math.max(timingSigma(quarterMs), 1.4 * rms));
}

function straightCandidates(x: number, step: number, reach: number): number[] {
  const out: number[] = [];

  for (let k = Math.floor((x - reach) / step); k <= Math.ceil((x + reach) / step); k++) {
    out.push(k * step);
  }
  return out;
}

function tripletCandidates(x: number, reach: number): number[] {
  const out: number[] = [];

  for (let k = Math.floor((x - reach) * 3); k <= Math.ceil((x + reach) * 3); k++) {
    const position = k / 3;
    if (isTripletPosition(position)) out.push(position);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 3. Time map
// ---------------------------------------------------------------------------

export interface TimeMap {
  offsetMs: number;
  beatMs: number;
}

const toBeats = (timeMs: number, map: TimeMap) => (timeMs - map.offsetMs) / map.beatMs;

/** Best grid cost of one onset, ignoring order — used to score a time map. */
function snapCost(x: number, step: number, sigma: number, allowTriplets: boolean): number {
  let best = Number.POSITIVE_INFINITY;

  for (const c of straightCandidates(x, step, step)) {
    const err = (x - c) / sigma;
    best = Math.min(best, err * err + straightComplexity(c));
  }
  if (allowTriplets) {
    // Half the per-beat triplet cost: a triplet beat usually holds two such onsets.
    for (const c of tripletCandidates(x, 0.34)) {
      const err = (x - c) / sigma;
      best = Math.min(best, err * err + COMPLEXITY.triplet + TRIPLET_BEAT_COST / 2);
    }
  }
  return Math.min(best, FIT_COST_CAP);
}

/**
 * Finds the constant lag and beat length that make the onsets land most
 * plausibly on the grid. Lag is limited to what latency and reaction time can
 * explain (it must not be able to shift the whole take by a grid step), and the
 * tempo to ±5% of the metronome (slower drift is left to `trackDrift`; a
 * wider global range lets a long take slip by a whole beat and still fit).
 * Both carry a prior: a player following a click is usually a little late
 * (latency) and close to its tempo — without it, a few loosely timed notes
 * are enough to "explain" them with a wrong tempo. Searched coarse to fine.
 */
export function fitTimeMap(
  eventTimesMs: number[],
  quarterMs: number,
  step: number,
  sigma: number,
  allowTriplets: boolean,
): TimeMap {
  const minOffset = -Math.min(120, 0.25 * quarterMs);
  const maxOffset = Math.min(200, 0.3 * quarterMs);
  let best: TimeMap = { offsetMs: 0, beatMs: quarterMs };
  let bestCost = Number.POSITIVE_INFINITY;
  if (eventTimesMs.length === 0) return best;

  const search = (scales: [number, number, number], offsets: [number, number, number]) => {
    for (let scale = scales[0]; scale <= scales[1] + EPS; scale += scales[2]) {
      for (let offsetMs = offsets[0]; offsetMs <= offsets[1] + EPS; offsetMs += offsets[2]) {
        const map = { offsetMs, beatMs: quarterMs * scale };
        let cost = ((offsetMs - 20) / 60) ** 2 + ((scale - 1) / 0.015) ** 2;

        for (const t of eventTimesMs) {
          cost += snapCost(toBeats(t, map), step, sigma, allowTriplets);
          if (cost >= bestCost) break;
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = map;
        }
      }
    }
  };

  // Coarse, then fine around the best coarse fit.
  search([0.95, 1.05, 0.006], [minOffset, maxOffset, 15]);
  const coarse = best;
  const coarseScale = coarse.beatMs / quarterMs;
  search(
    [Math.max(0.95, coarseScale - 0.006), Math.min(1.05, coarseScale + 0.006), 0.002],
    [Math.max(minOffset, coarse.offsetMs - 15), Math.min(maxOffset, coarse.offsetMs + 15), 5],
  );

  return best;
}

// ---------------------------------------------------------------------------
// 4. Onsets
// ---------------------------------------------------------------------------

interface Candidate {
  position: number;
  cost: number;
  triplet: boolean;
}

/**
 * Long notes tend to start on a beat; the places between beats belong mostly
 * to short ones. A note the player held for most of a beat or longer pays a
 * little extra to sit between beats — ramping in from 0.6 to 1.2 beats held.
 */
function offBeatCost(position: number, heldBeats: number): number {
  if (heldBeats < 0.6) return 0;
  const weight = Math.min(1, (heldBeats - 0.6) / 0.6);
  const kind = positionClass(position);
  if (kind === 'beat') return 0;
  return (kind === 'eighth' ? 0.5 : 1.5) * weight;
}

function candidatesFor(
  x: number,
  step: number,
  sigma: number,
  allowTriplets: boolean,
  lenientWhenLate = false,
  costs: PositionCosts = COMPLEXITY,
  heldBeats = 0,
): Candidate[] {
  const reach = 0.75;
  const positions = [
    ...straightCandidates(x, step, reach),
    ...(allowTriplets ? tripletCandidates(x, reach) : []),
  ];
  const all = positions.map((position) => {
    const late = x > position;
    const err = (x - position) / (lenientWhenLate && late ? 2 * sigma : sigma);
    return {
      position,
      cost: err * err + complexity(position, costs) + offBeatCost(position, heldBeats),
      triplet: isTripletPosition(position),
    };
  });
  const cheapest = Math.min(...all.map((c) => c.cost));
  return all.filter((c) => c.cost <= cheapest + 16);
}

/** What the time between two consecutive onsets costs, in the same units as position costs. */
export type GapCosts = (gap: number) => number;

const noGapCosts: GapCosts = () => 0;

/** Weight of the learned gap costs against timing error and position costs. */
const GAP_COST_WEIGHT = 0.5;

/**
 * The gaps between onsets this take uses — a quarter-note melody moves in
 * quarters, so reading two notes as 0.75 + 1.25 beats needs strong evidence —
 * learned from a first placement like `learnPositionCosts`, over a prior that
 * prefers gaps that are simple positions and single note values.
 */
export function learnGapCosts(positions: number[], step: number): GapCosts {
  const unique = [...new Set(positions.map((p) => Math.round(p * 48)))].sort((a, b) => a - b);
  const counts = new Map<number, number>();

  for (let i = 1; i < unique.length; i++) {
    const key = unique[i] - unique[i - 1];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const total = unique.length - 1;
  if (total < 3) return noGapCosts;

  const priorWeight = (gap: number) => Math.exp(-(complexity(gap) + lengthComplexity(gap)) / 2);
  const support = new Set<number>();
  for (let k = 1; k * step <= 4 + EPS; k++) support.add(Math.round(k * step * 48));
  for (let k = 1; k <= 12; k++) support.add(Math.round((k / 3) * 48));
  const priorTotal = [...support].reduce((sum, key) => sum + priorWeight(key / 48), 0);
  const probability = (key: number) =>
    ((counts.get(key) ?? 0) + (VOCABULARY_PRIOR_WEIGHT * priorWeight(key / 48)) / priorTotal) /
    (total + VOCABULARY_PRIOR_WEIGHT);
  const likeliest = Math.max(...[...support, ...counts.keys()].map(probability));

  return (gap) => GAP_COST_WEIGHT * 2 * Math.log(likeliest / probability(Math.round(gap * 48)));
}

interface Transition {
  cost: number;
  /** The beat just entered has a single triplet onset so far (its lone charge is open). */
  loneOpen: boolean;
}

/**
 * The cost of stepping from one placed onset to the next. Triplet accounting:
 * opening a triplet beat costs `tripletBeatCost` plus a lone-triplet charge,
 * refunded when a second triplet onset joins the same beat — or when the
 * figure continues as a quarter-note triplet (two thirds into the next beat).
 * The search tracks whether a charge is open, so it is refunded at most once.
 */
function transition(
  prev: Candidate,
  loneOpen: boolean,
  next: Candidate,
  prevMidis: Set<number>,
  nextMidis: number[],
  tripletBeatCost: number,
  gapCosts: GapCosts,
): Transition {
  if (next.position < prev.position - EPS) return { cost: Number.POSITIVE_INFINITY, loneOpen };

  if (Math.abs(next.position - prev.position) < EPS) {
    // Same slot: the two events become one chord — not possible if they share a key.
    if (nextMidis.some((midi) => prevMidis.has(midi))) {
      return { cost: Number.POSITIVE_INFINITY, loneOpen };
    }
    return { cost: MERGE_COST, loneOpen };
  }

  const sameBeat = Math.floor(prev.position + EPS) === Math.floor(next.position + EPS);

  // A beat is either straight or in triplets: mixing them leaves gaps (a
  // twelfth of a beat) that no note value can write.
  if (
    sameBeat &&
    fractionOfBeat(prev.position) > 0 &&
    fractionOfBeat(next.position) > 0 &&
    prev.triplet !== next.triplet
  ) {
    return { cost: Number.POSITIVE_INFINITY, loneOpen };
  }

  let cost = gapCosts(next.position - prev.position);
  let open = false;

  if (next.triplet) {
    const continuesBeat = sameBeat && prev.triplet;
    const quarterTripletStep =
      !sameBeat && prev.triplet && Math.abs(next.position - prev.position - 2 / 3) < EPS;

    if (continuesBeat || quarterTripletStep) {
      if (loneOpen) cost -= LONE_TRIPLET_COST;
    } else {
      cost += tripletBeatCost + LONE_TRIPLET_COST;
      open = true;
    }
  }
  return { cost, loneOpen: open };
}

/**
 * Places each event on the grid: a Viterbi pass over a handful of candidate
 * positions per event, minimising timing error + position, gap and triplet
 * costs, with onsets kept in order. Returns one position per event (equal
 * positions mean the events merge into a chord).
 */
export function assignOnsets(
  events: OnsetEvent[],
  positionsInBeats: number[],
  step: number,
  sigma: number,
  allowTriplets: boolean,
  tripletBeatCost = TRIPLET_BEAT_COST,
  positionCosts: PositionCosts = COMPLEXITY,
  gapCosts: GapCosts = noGapCosts,
  heldBeats: number[] = [],
): number[] {
  if (events.length === 0) return [];
  // Coming in late on the first note is common (reacting to the count-in), so
  // lateness there is judged at twice the usual tolerance.
  const candidates = positionsInBeats.map((x, i) =>
    candidatesFor(x, step, sigma, allowTriplets, i === 0, positionCosts, heldBeats[i] ?? 0),
  );
  const midis = events.map((event) => event.notes.map((note) => note.midi));

  // Viterbi over (candidate, lone charge open?) states: state = 2 * candidate + open.
  // The first event pays for opening a triplet beat like any other.
  let costs: number[] = [];
  candidates[0].forEach((c) => {
    costs.push(c.triplet ? Number.POSITIVE_INFINITY : c.cost);
    costs.push(c.triplet ? c.cost + tripletBeatCost + LONE_TRIPLET_COST : Number.POSITIVE_INFINITY);
  });
  const back: number[][] = [costs.map(() => -1)];

  for (let i = 1; i < events.length; i++) {
    const prevMidis = new Set(midis[i - 1]);
    const nextCosts = new Array<number>(2 * candidates[i].length).fill(Number.POSITIVE_INFINITY);
    const nextBack = new Array<number>(2 * candidates[i].length).fill(-1);

    candidates[i - 1].forEach((prev, j) => {
      for (const open of [false, true]) {
        const from = 2 * j + (open ? 1 : 0);
        if (!Number.isFinite(costs[from])) continue;

        candidates[i].forEach((candidate, k) => {
          const move = transition(
            prev,
            open,
            candidate,
            prevMidis,
            midis[i],
            tripletBeatCost,
            gapCosts,
          );
          const to = 2 * k + (move.loneOpen ? 1 : 0);
          const total = costs[from] + move.cost + candidate.cost;

          if (total < nextCosts[to]) {
            nextCosts[to] = total;
            nextBack[to] = from;
          }
        });
      }
    });
    costs = nextCosts;
    back.push(nextBack);
  }

  let state = costs.indexOf(Math.min(...costs));
  const positions: number[] = new Array<number>(events.length);

  for (let i = events.length - 1; i >= 0; i--) {
    positions[i] = candidates[i][Math.floor(state / 2)].position;
    state = back[i][state];
    // A dead end (every path infinite) can only happen with absurd input; fall back to rounding.
    if (state === -1 && i > 0) {
      for (let k = i - 1; k >= 0; k--) positions[k] = Math.round(positionsInBeats[k] / step) * step;
      break;
    }
  }

  return positions;
}

interface DriftSample {
  /** Grid position of an already placed event. */
  position: number;
  /** How far it was played from that position, in beats. */
  residual: number;
  /** The drift that was expected there, so outliers are judged against the trend. */
  expected: number;
}

/**
 * The drift expected at `position`: a straight line through the residuals of
 * the events placed in the 6 beats *before* it (the last 4 events when notes
 * are sparse, up to 16 beats back), extrapolated forwards — a gradual
 * slow-down shows in the notes already played, so the next one is expected
 * later still. Looking only backwards keeps a wrongly placed note from
 * vouching for itself. Notes too far from the expected drift to be timing
 * noise are left out (judged against the trend, so a drift that has grown
 * past that limit is still followed), and the slope is shrunk so a short or
 * noisy history barely tilts the line.
 */
function driftAt(history: DriftSample[], position: number): number {
  const earlier = history
    .filter((sample) => Math.abs(sample.residual - sample.expected) < 0.3)
    .map((sample) => ({ position: sample.position - position, residual: sample.residual }))
    .filter((p) => p.position < -EPS && p.position >= -16 - EPS)
    .sort((a, b) => b.position - a.position);
  // The last 6 beats — or, when notes are sparse, the last 4 notes.
  const recent = earlier.filter((p) => p.position >= -6 - EPS);
  const window = recent.length >= 4 ? recent : earlier.slice(0, 4);
  if (window.length < 4) return 0;

  const n = window.length;
  const meanX = window.reduce((sum, p) => sum + p.position, 0) / n;
  const meanY = window.reduce((sum, p) => sum + p.residual, 0) / n;
  const sxx = window.reduce((sum, p) => sum + (p.position - meanX) ** 2, 0);
  const sxy = window.reduce((sum, p) => sum + (p.position - meanX) * (p.residual - meanY), 0);
  const slope = sxy / (sxx + RIDGE);
  return meanY - slope * meanX;
}

/**
 * Follows slow tempo drift the global fit cannot, one event at a time: each
 * event is corrected by the drift of the events before it, placed on the
 * cheapest grid slot, and becomes history for the next. Walking forwards lets
 * the correction keep up with a drift that grows through a long take.
 */
function trackDrift(raw: number[], step: number, sigma: number, allowTriplets: boolean): number[] {
  const history: DriftSample[] = [];
  const corrections: number[] = [];
  let previous = Number.NEGATIVE_INFINITY;

  raw.forEach((x, i) => {
    const correction = driftAt(history, x - (corrections[i - 1] ?? 0));
    const options = candidatesFor(x - correction, step, sigma, allowTriplets, i === 0).filter(
      (c) => c.position >= previous - EPS,
    );
    const cost = (c: Candidate) => c.cost + (c.triplet ? TRIPLET_BEAT_COST + LONE_TRIPLET_COST : 0);
    const best = options.reduce<Candidate | null>(
      (winner, c) => (!winner || cost(c) < cost(winner) ? c : winner),
      null,
    );

    corrections.push(correction);
    if (!best) return;
    history.push({ position: best.position, residual: x - best.position, expected: correction });
    previous = best.position;
  });

  return corrections;
}

/** The same correction for a finished placement: every event against the events before it. */
function localCorrections(raw: number[], grid: number[], previous: number[]): number[] {
  const history = grid.map((position, k) => ({
    position,
    residual: raw[k] - position,
    expected: previous[k],
  }));
  return grid.map((position, i) => driftAt(history.slice(0, i), position));
}

// ---------------------------------------------------------------------------
// 5. Durations and voices
// ---------------------------------------------------------------------------

interface PlacedEvent {
  position: number;
  notes: RecordedMidiNote[];
  /** Beat position of each note's start and release, after the time map. */
  starts: number[];
  releases: number[];
}

/**
 * How awkward a note length is to write: a single value (plain or dotted) is
 * free, every extra tied value costs.
 */
function lengthComplexity(length: number): number {
  if (isMultiple(length, 1 / 3) && !isMultiple(length, 0.125)) return 0;
  return 1.5 * Math.max(0, decomposeDuration(length).length - 1);
}

/**
 * Picks where a note ends, near `target`: weighs the distance against how
 * awkward the resulting length and end position are. Releases are sloppier
 * the longer a key is held, so the tolerance grows with the length.
 */
function snapEnd(
  start: number,
  target: number,
  low: number,
  high: number,
  step: number,
  sigma: number,
  tripletBeats: Set<number>,
  looseRelease = false,
  barline?: number,
): number {
  // Inside a triplet beat only beat and triplet positions can end a note.
  const candidates = straightCandidates(target, step, 1).filter(
    (c) =>
      c >= low - EPS &&
      c <= high + EPS &&
      (fractionOfBeat(c) === 0 || !tripletBeats.has(Math.floor(c + EPS))),
  );

  for (const c of tripletCandidates(target, 1)) {
    if (tripletBeats.has(Math.floor(c)) && c >= low - EPS && c <= high + EPS) candidates.push(c);
  }
  if (candidates.length === 0) return Math.max(low, Math.min(high, target));

  let best = candidates[0];
  let bestCost = Number.POSITIVE_INFINITY;

  // A loose release (the last note's) is judged more leniently and leans
  // harder on where the beats fall.
  const tolerance = Math.max(sigma, (looseRelease ? 0.25 : 0.12) * (target - start));
  const positionWeight = looseRelease ? 1 : 0.5;

  for (const c of candidates) {
    const err = (target - c) / tolerance;
    // A take's last note most often rings to the end of its bar.
    const atBarline = barline !== undefined && Math.abs(c - barline) < EPS ? 1.5 : 0;
    const cost =
      err * err + positionWeight * complexity(c) + lengthComplexity(c - start) - atBarline;

    if (cost < bestCost) {
      bestCost = cost;
      best = c;
    }
  }
  return best;
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

/** The metre's beats, for telling a syncopation from an ordinary note. */
class BeatGrid {
  private readonly beats: number[] | undefined;

  constructor(beats?: number[]) {
    this.beats = beats && beats.length > 0 ? beats : undefined;
  }

  isOnBeat(position: number): boolean {
    if (!this.beats) return fractionOfBeat(position) === 0;
    return this.beats.some((beat) => Math.abs(beat - position) < 1e-4);
  }

  /** The first beat after `position`. */
  nextBeat(position: number): number {
    if (!this.beats) return Math.floor(position + EPS) + 1;
    return this.beats.find((beat) => beat > position + EPS) ?? Number.POSITIVE_INFINITY;
  }

  /** A note starting off the beat and lasting past the next one. */
  syncopates(start: number, end: number): boolean {
    return !this.isOnBeat(start) && this.nextBeat(start) < end - EPS;
  }
}

interface Articulation {
  /** Share of the time to the next note a key is held (after any overhang). */
  ratio: number;
  /** Beats a legato player holds a key past the next note's start. */
  overhang: number;
  /** Smallest silence, as a share of the time to the next note, that counts as a rest. */
  tolerance: number;
}

/**
 * How this player releases keys. A legato player holds each key a little into
 * the next note (the overhang, read from the notes that overlap their
 * successor); everyone else holds some share of the time to the next note.
 * The spread of those shares sets how big a silence must be to be a rest.
 */
function estimateArticulation(events: PlacedEvent[], beats: BeatGrid, sigma: number): Articulation {
  const holds: Array<{ held: number; ioi: number; past: number; syncopating: boolean }> = [];

  events.forEach((event, i) => {
    const next = events[i + 1];
    if (!next) return;
    const ioi = next.position - event.position;
    const syncopating = beats.syncopates(event.position, next.position);
    event.notes.forEach((_, k) => {
      const held = event.releases[k] - event.starts[k];

      if (held / ioi <= 1.6) {
        holds.push({ held, ioi, past: event.releases[k] - next.position, syncopating });
      }
    });
  });
  if (holds.length === 0) return { ratio: 0.9, overhang: 0, tolerance: 0.25 };

  // A legato player overlaps most notes that aren't followed by a rest, by
  // more than timing noise could: jitter alone makes fast notes overlap an
  // early successor now and then, by about the size of the noise.
  const overlapping = holds.filter((h) => h.past > 0 && h.past < 0.6).map((h) => h.past);
  const typicalPast = overlapping.length ? percentile(overlapping, 0.5) : 0;
  const overhang =
    overlapping.length >= 0.3 * holds.length && typicalPast >= Math.max(0.04, 1.5 * sigma)
      ? typicalPast
      : 0;
  const ratios = holds.map((h) => Math.max(0, h.held - overhang) / h.ioi);
  // How long keys are held is read from notes that would *not* become
  // syncopations if held to the next note: an off-beat note released half way
  // is as likely an eighth before a rest as a detached syncopation, so those
  // notes can't tell a staccato player from a legato one. With too few other
  // notes, assume an ordinary, nearly legato touch.
  const plain = holds
    .filter((h) => !h.syncopating)
    .map((h) => Math.max(0, h.held - overhang) / h.ioi);
  const ratio =
    plain.length >= 3
      ? Math.max(0.45, Math.min(1, percentile(plain, ARTICULATION_PERCENTILE)))
      : 0.9;
  // How consistently this player releases: a robust spread (median absolute
  // deviation) of the ratios near the typical one. Clearly lower ratios are
  // notes followed by real rests, which say nothing about consistency.
  const pool = plain.length >= 3 ? plain : ratios;
  const middle = percentile(pool, 0.5);
  const near = pool.filter((r) => r >= middle - 0.15 && r <= middle + 0.5);
  const deviations = near.map((r) => Math.abs(r - middle));
  const spread = deviations.length >= 3 ? 1.4826 * percentile(deviations, 0.5) : 0.1;

  return { ratio, overhang, tolerance: Math.min(0.45, 0.12 + 1.4 * spread) };
}

function assignDurations(
  events: PlacedEvent[],
  step: number,
  sigma: number,
  tripletBeats: Set<number>,
  measureStarts: number[] | undefined,
  beatPositions: number[] | undefined,
): QuantizedNote[] {
  const endSigma = Math.max(2 * sigma, 0.15);
  const unit = (position: number) => (tripletBeats.has(Math.floor(position + EPS)) ? 1 / 3 : step);
  const beats = new BeatGrid(beatPositions);
  const { ratio: articulation, overhang, tolerance } = estimateArticulation(events, beats, sigma);

  const result: QuantizedNote[] = [];
  let lowerVoiceBusyUntil = Number.NEGATIVE_INFINITY;

  events.forEach((event, i) => {
    const next = events[i + 1];
    const start = event.position;
    const minEnd = start + unit(start);
    const heldFor = (k: number) => Math.max(0, event.releases[k] - event.starts[k] - overhang);
    const written = event.notes.map((_, k) => heldFor(k) / articulation);

    if (!next) {
      // The final release is the least reliable moment of a take: no spilling
      // past the barline unless the key was held well into the next bar.
      const longest = Math.max(...written);
      const barEnd = measureStarts?.find((barline) => barline > start + EPS);
      const high =
        barEnd !== undefined && start + longest < barEnd + 0.75 * (barEnd - start)
          ? Math.max(minEnd, barEnd)
          : start + longest + 2;
      const end = snapEnd(
        start,
        Math.min(start + longest, high),
        minEnd,
        high,
        step,
        endSigma,
        tripletBeats,
        true,
        barEnd,
      );
      event.notes.forEach((note) => result.push(toQuantized(note, start, end - start, 0)));
      return;
    }

    const ioi = next.position - start;
    const held: number[] = [];
    const sustained: number[] = [];

    event.notes.forEach((_, k) => {
      const holdsOver =
        event.releases[k] - overhang > next.position + Math.max(0.35, 1.5 * step) &&
        written[k] >= 1.5 * ioi;
      (holdsOver ? sustained : held).push(k);
    });

    // A note held over later notes becomes the second voice — if that voice is free.
    if (sustained.length > 0 && start >= lowerVoiceBusyUntil - EPS) {
      const longest = Math.max(...sustained.map((k) => written[k]));
      const end = snapEnd(
        start,
        start + longest,
        next.position + unit(next.position),
        start + longest + 2,
        step,
        endSigma,
        tripletBeats,
      );
      sustained.forEach((k) => result.push(toQuantized(event.notes[k], start, end - start, 1)));
      lowerVoiceBusyUntil = end;
    } else {
      held.push(...sustained);
    }

    if (held.length === 0) return;

    // Articulation is not rhythm: the note lasts until the next one unless the
    // player clearly left a silence, and only then is a rest written. "Clearly"
    // scales with how consistent this player's releases are.
    const longest = Math.max(...held.map((k) => written[k]));
    const silence = ioi - longest;
    const end =
      silence < Math.max(0.75 * unit(start), tolerance * ioi)
        ? next.position
        : snapEnd(start, start + longest, minEnd, next.position, step, endSigma, tripletBeats);
    held.forEach((k) => result.push(toQuantized(event.notes[k], start, end - start, 0)));
  });

  return result;
}

function toQuantized(
  note: RecordedMidiNote,
  onset: number,
  duration: number,
  voice: number,
): QuantizedNote {
  return { midi: note.midi, velocity: note.velocity, onset, duration, voice };
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

function hasCompleteTripletBeat(grid: number[]): boolean {
  const slots = new Set(grid.map((position) => Math.round(position * 3)));
  return grid.some((position) => {
    const third = Math.round(position * 3);
    return (
      Math.abs(position * 3 - third) < 1e-4 &&
      third % 3 === 1 &&
      slots.has(third - 1) &&
      slots.has(third + 1)
    );
  });
}

/**
 * Turns a recorded performance (times relative to the take's first downbeat)
 * into notes on a rhythmic grid, in quarter notes from that downbeat. See the
 * top of this file for the passes.
 */
export function quantizePerformance(
  recorded: RecordedMidiNote[],
  options: QuantizerOptions,
): QuantizedPerformance {
  const { quarterMs } = options;
  const step = options.finestSubdivision ?? 0.25;
  const allowTriplets = options.allowTriplets ?? true;

  // Anything struck more than half a beat before the downbeat is count-in noodling.
  // When `preWarpedBeats` is true (neural Audio-to-Score), skip MIDI-keyboard "fat-finger key brush"
  // removal so contrapuntal moving voices next to held notes are never dropped!
  const notes = (
    options.preWarpedBeats
      ? mergeKeyBounces(recorded).filter((note) => note.endMs - note.startMs >= MIN_KEY_MS)
      : removeAccidentalNotes(recorded)
  ).filter((note) => note.startMs >= -0.5 * quarterMs);
  const events = clusterOnsets(notes, Math.min(60, 0.35 * step * quarterMs));
  const empty = { notes: [], tripletBeats: new Set<number>(), offsetMs: 0, tempoScale: 1 };
  if (events.length === 0) return empty;

  const times = events.map((event) => event.timeMs);
  let sigma = timingSigma(quarterMs);
  let map = options.preWarpedBeats
    ? { offsetMs: 0, beatMs: quarterMs }
    : fitTimeMap(times, quarterMs, step, sigma, allowTriplets);
  let raw: number[] = [];
  let corrections: number[] = [];
  let grid: number[] = [];

  // Two rounds: the second uses the timing noise measured in the first, so a
  // loose player's notes aren't mistaken for finer rhythms (or a tempo change).
  for (let round = 0; round < 2; round++) {
    const mapped = times.map((t) => toBeats(t, map));
    raw = mapped;
    corrections = options.preWarpedBeats
      ? raw.map(() => 0)
      : trackDrift(raw, step, sigma, allowTriplets);
    grid = assignOnsets(
      events,
      raw.map((x, i) => x - corrections[i]),
      step,
      sigma,
      allowTriplets,
    );

    if (!options.preWarpedBeats) {
      for (let pass = 0; pass < 2; pass++) {
        corrections = localCorrections(raw, grid, corrections);
        grid = assignOnsets(
          events,
          raw.map((x, i) => x - corrections[i]),
          step,
          sigma,
          allowTriplets,
        );
      }
    }
    if (round === 1 || options.preWarpedBeats) break;

    const measured = measuredSigma(
      raw.map((x, i) => x - corrections[i] - grid[i]),
      quarterMs,
    );
    if (measured <= sigma + EPS) break;
    sigma = measured;
    map = fitTimeMap(times, quarterMs, step, sigma, allowTriplets);
  }

  const corrected = raw.map((x, i) => x - corrections[i]);
  // A beat holding all three triplet onsets is unambiguous evidence that the
  // piece uses triplets; looser triplet beats elsewhere are then likely too.
  const tripletBeatCost =
    allowTriplets && hasCompleteTripletBeat(grid)
      ? TRIPLET_BEAT_COST_IN_TRIPLET_PIECE
      : TRIPLET_BEAT_COST;

  // Place again with this take's own rhythmic vocabulary.
  grid = assignOnsets(
    events,
    corrected,
    step,
    sigma,
    allowTriplets,
    tripletBeatCost,
    learnPositionCosts(grid),
    learnGapCosts(grid, step),
    events.map(
      (event) => Math.max(...event.notes.map((note) => note.endMs - note.startMs)) / map.beatMs,
    ),
  );

  // Merge events that landed on the same slot, and keep nothing before the downbeat.
  const placed: PlacedEvent[] = [];

  events.forEach((event, i) => {
    const position = Math.max(0, grid[i]);
    const toPosition = (timeMs: number) => toBeats(timeMs, map) - corrections[i];
    const starts = event.notes.map((note) => toPosition(note.startMs));
    const releases = event.notes.map((note) => toPosition(note.endMs));
    const last = placed[placed.length - 1];

    if (last && Math.abs(last.position - position) < EPS) {
      event.notes.forEach((note, k) => {
        if (last.notes.some((other) => other.midi === note.midi)) return;
        last.notes.push(note);
        last.starts.push(starts[k]);
        last.releases.push(releases[k]);
      });
      return;
    }
    placed.push({ position, notes: [...event.notes], starts, releases });
  });

  const tripletBeats = new Set<number>();

  for (const event of placed) {
    if (isTripletPosition(event.position)) tripletBeats.add(Math.floor(event.position + EPS));
  }

  return {
    notes: assignDurations(placed, step, sigma, tripletBeats, options.measureStarts, options.beats),
    tripletBeats,
    offsetMs: map.offsetMs,
    tempoScale: map.beatMs / quarterMs,
  };
}

export interface PlacedSliceNote {
  midi: number;
  velocity: number;
  onsetQuarter: number;
  durationQuarter: number;
  startBeat: number;
  releaseBeat: number;
}

/**
 * Synchronized 2-hand Piano quantizer: places all events onto ONE shared rhythmic
 * grid & triplet map so RH and LH never drift out of sync, partitions notes into
 * Right Hand and Left Hand via `partitionFn`, and assigns durations & inner voices
 * (`voice: 0 | 1`) independently per hand!
 */
export function quantizeTwoHandPerformance(
  recorded: RecordedMidiNote[],
  options: QuantizerOptions,
  partitionFn: (notes: PlacedSliceNote[]) => {
    rightHand: PlacedSliceNote[];
    leftHand: PlacedSliceNote[];
  },
): {
  rightHand: QuantizedNote[];
  leftHand: QuantizedNote[];
  tripletBeats: Set<number>;
} {
  const { quarterMs } = options;
  const step = options.finestSubdivision ?? 0.25;
  const allowTriplets = options.allowTriplets ?? true;

  const cleaned = (
    options.preWarpedBeats
      ? mergeKeyBounces(recorded).filter((n) => n.endMs - n.startMs >= MIN_KEY_MS)
      : removeAccidentalNotes(recorded)
  ).filter((n) => n.startMs >= -0.5 * quarterMs);
  const events = clusterOnsets(cleaned, Math.min(60, 0.35 * step * quarterMs));

  if (events.length === 0) {
    return { rightHand: [], leftHand: [], tripletBeats: new Set<number>() };
  }

  const times = events.map((e) => e.timeMs);
  const sigma = timingSigma(quarterMs);
  const map = options.preWarpedBeats
    ? { offsetMs: 0, beatMs: quarterMs }
    : fitTimeMap(times, quarterMs, step, sigma, allowTriplets);
  const raw = times.map((t) => toBeats(t, map));
  const corrections = options.preWarpedBeats
    ? raw.map(() => 0)
    : trackDrift(raw, step, sigma, allowTriplets);
  const corrected = raw.map((x, i) => x - corrections[i]);

  let grid = assignOnsets(events, corrected, step, sigma, allowTriplets);
  const tripletBeatCost =
    allowTriplets && hasCompleteTripletBeat(grid)
      ? TRIPLET_BEAT_COST_IN_TRIPLET_PIECE
      : TRIPLET_BEAT_COST;

  grid = assignOnsets(
    events,
    corrected,
    step,
    sigma,
    allowTriplets,
    tripletBeatCost,
    learnPositionCosts(grid),
    learnGapCosts(grid, step),
    events.map(
      (event) => Math.max(...event.notes.map((note) => note.endMs - note.startMs)) / map.beatMs,
    ),
  );

  const sliceNotes: PlacedSliceNote[] = [];
  events.forEach((event, i) => {
    const pos = Math.max(0, grid[i]);
    const toPos = (ms: number) => toBeats(ms, map) - corrections[i];

    for (const note of event.notes) {
      const sBeat = toPos(note.startMs);
      const rBeat = Math.max(sBeat + 0.08, toPos(note.endMs));
      sliceNotes.push({
        midi: note.midi,
        velocity: note.velocity,
        onsetQuarter: pos,
        durationQuarter: Math.max(0.125, rBeat - sBeat),
        startBeat: sBeat,
        releaseBeat: rBeat,
      });
    }
  });

  const { rightHand: rhRaw, leftHand: lhRaw } = partitionFn(sliceNotes);

  const toPlacedEvents = (handNotes: PlacedSliceNote[]): PlacedEvent[] => {
    const sorted = handNotes
      .slice()
      .sort((a, b) => a.onsetQuarter - b.onsetQuarter || a.midi - b.midi);
    const placed: PlacedEvent[] = [];

    for (const item of sorted) {
      const rec: RecordedMidiNote = {
        midi: item.midi,
        velocity: item.velocity,
        startMs: item.startBeat * quarterMs,
        endMs: item.releaseBeat * quarterMs,
      };
      const last = placed[placed.length - 1];

      if (last && Math.abs(last.position - item.onsetQuarter) < EPS) {
        if (!last.notes.some((o) => o.midi === item.midi)) {
          last.notes.push(rec);
          last.starts.push(item.startBeat);
          last.releases.push(item.releaseBeat);
        }
      } else {
        placed.push({
          position: item.onsetQuarter,
          notes: [rec],
          starts: [item.startBeat],
          releases: [item.releaseBeat],
        });
      }
    }
    return placed;
  };

  const placedRH = toPlacedEvents(rhRaw);
  const placedLH = toPlacedEvents(lhRaw);
  const tripletBeats = new Set<number>();

  for (const ev of [...placedRH, ...placedLH]) {
    if (isTripletPosition(ev.position)) tripletBeats.add(Math.floor(ev.position + EPS));
  }

  return {
    rightHand:
      placedRH.length > 0
        ? assignDurations(placedRH, step, sigma, tripletBeats, options.measureStarts, options.beats)
        : [],
    leftHand:
      placedLH.length > 0
        ? assignDurations(placedLH, step, sigma, tripletBeats, options.measureStarts, options.beats)
        : [],
    tripletBeats,
  };
}
