/**
 * Turns a reference melody into a fake keyboard recording — the
 * `RecordedMidiNote[]` the MIDI-transcribe hook would have captured — with the
 * imperfections of a real player: timing jitter, a constant latency, tempo
 * drift, staccato or overlapping legato releases, rolled or loosely struck
 * chords, brushed wrong keys, stray extra keys, double strikes, hesitations,
 * rushed subdivisions and swing. Everything is driven by a seeded RNG so every
 * case is reproducible (and a profile only draws random numbers for the
 * imperfections it uses, so adding one never changes the others).
 *
 * Times are relative to the recording's time zero (the first downbeat after the
 * count-in). Jitter can push the first note slightly *before* zero, as a real
 * player does; those notes are kept with a negative `startMs`.
 */
import { RecordedMidiNote } from '../../src/utils/transcribe';
import { ReferenceMelody } from './references';

export interface PerformanceProfile {
  id: string;
  description: string;
  /** Constant timing noise on every onset, in ms (standard deviation). */
  jitterMs?: number;
  /** Tempo-relative timing noise, as a fraction of a quarter note (standard deviation). */
  jitterBeats?: number;
  /** Every event arrives this much late (output + input latency, reaction time). */
  latencyMs?: number;
  /** By the end of the take the beat is this much longer (+) or shorter (−): 0.08 = 8% slower. */
  tempoDrift?: number;
  /** How much of each written duration the key is held: 0.5 staccato, 0.95 normal. */
  articulation?: number;
  /** Random spread around `articulation` (uniform ±). */
  articulationSpread?: number;
  /**
   * Legato overlap: when set, each key is released this many ms *after* the
   * written end of the note (so it overlaps the next one), and `articulation` is ignored.
   */
  overlapMs?: number;
  /** Chord notes are struck this many ms apart, lowest first (a rolled chord). */
  rollMs?: number;
  /** Chance per note of also brushing a neighbouring key briefly and softly. */
  wrongNoteRate?: number;
  /** Each note of a chord gets its own extra timing noise (standard deviation, ms). */
  chordSpreadMs?: number;
  /**
   * Chance per note of a stray key somewhere near it: up to 4 semitones away,
   * 40–120ms long, at any loudness from soft to nearly normal.
   */
  extraNoteRate?: number;
  /** Chance per note that the key bounces: a short first strike, then the real one 10–30ms later. */
  doubleStrikeRate?: number;
  /** Chance per note of hesitating: that note alone comes 12–25% of a beat late. */
  hesitationRate?: number;
  /**
   * Rushing within the beat: a note at fraction `f` of a beat is played at
   * `f^(1 + rush)` — subdivisions crowd towards the beat they start from.
   */
  rushSubdivisions?: number;
  /** Swing: off-beat eighths land at this fraction of the beat (0.5 = straight). */
  swingTo?: number;
  /** Legato overlap in beats (instead of ms): each key is held this far into the next note. */
  overlapBeats?: number;
  /** The last note is held this many times its written length. */
  finalHoldFactor?: number;
}

export const PERFORMANCE_PROFILES: PerformanceProfile[] = [
  { id: 'clean', description: 'Perfect timing, 95% legato', articulation: 0.95 },
  {
    id: 'jitter',
    description: 'Good player: ±15ms + 3% of a beat timing noise',
    jitterMs: 15,
    jitterBeats: 0.03,
    articulation: 0.9,
    articulationSpread: 0.05,
  },
  {
    id: 'sloppy',
    description: 'Beginner: ±30ms + 6% of a beat timing noise, uneven releases',
    jitterMs: 30,
    jitterBeats: 0.06,
    articulation: 0.8,
    articulationSpread: 0.15,
  },
  { id: 'staccato', description: 'Keys released at 50% of the written value', articulation: 0.5 },
  {
    id: 'legato-overlap',
    description: 'Each key released 60ms after the next one starts',
    overlapMs: 60,
  },
  { id: 'late', description: 'Whole take 100ms late (latency)', latencyMs: 100, articulation: 0.9 },
  {
    id: 'drag',
    description: 'Tempo slows by 10% over the take',
    tempoDrift: 0.1,
    articulation: 0.9,
  },
  {
    id: 'rush',
    description: 'Tempo speeds up by 8% over the take',
    tempoDrift: -0.08,
    articulation: 0.9,
  },
  {
    id: 'wrong-notes',
    description: '15% of notes also brush a neighbouring key (30–90ms, soft)',
    wrongNoteRate: 0.15,
    articulation: 0.9,
  },
  {
    id: 'rolled-chords',
    description: 'Chord notes struck 25ms apart',
    rollMs: 25,
    articulation: 0.9,
  },
  {
    id: 'chord-spread',
    description: 'Chord notes struck at independent times (±25ms each)',
    chordSpreadMs: 25,
    articulation: 0.9,
  },
  {
    id: 'extra-notes',
    description: '12% of notes come with a stray nearby key, soft to nearly normal loudness',
    extraNoteRate: 0.12,
    articulation: 0.9,
  },
  {
    id: 'double-strike',
    description: '10% of keys bounce: a short first strike, then the real one',
    doubleStrikeRate: 0.1,
    articulation: 0.9,
  },
  {
    id: 'hesitant',
    description: '8% of notes come 12–25% of a beat late, ±10ms jitter otherwise',
    hesitationRate: 0.08,
    jitterMs: 10,
    articulation: 0.9,
  },
  {
    id: 'rushed',
    description: 'Subdivisions rushed towards the beat (f → f^1.25), ±10ms jitter',
    rushSubdivisions: 0.25,
    jitterMs: 10,
    articulation: 0.9,
  },
  {
    id: 'light-swing',
    description: 'Off-beat eighths a little late (at 0.58 of the beat)',
    swingTo: 0.58,
    articulation: 0.9,
  },
  {
    id: 'heavy-legato',
    description: 'Each key held a quarter of a beat into the next note, last note held 1.5×',
    overlapBeats: 0.25,
    finalHoldFactor: 1.5,
  },
  {
    id: 'beginner',
    description:
      'Mix: ±25ms + 5% jitter, 40ms late, chords ±20ms, 5% stray keys, 4% bounces, 4% hesitations, uneven releases',
    jitterMs: 25,
    jitterBeats: 0.05,
    latencyMs: 40,
    chordSpreadMs: 20,
    extraNoteRate: 0.05,
    doubleStrikeRate: 0.04,
    hesitationRate: 0.04,
    articulation: 0.8,
    articulationSpread: 0.15,
  },
  {
    id: 'realistic',
    description:
      'Mix: ±20ms + 4% jitter, 50ms late, 5% drag, uneven releases, 5% wrong notes, 15ms rolls',
    jitterMs: 20,
    jitterBeats: 0.04,
    latencyMs: 50,
    tempoDrift: 0.05,
    articulation: 0.85,
    articulationSpread: 0.1,
    wrongNoteRate: 0.05,
    rollMs: 15,
  },
];

/** mulberry32 — small, fast, deterministic. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text: string): number {
  let hash = 2166136261;

  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function gaussian(rng: () => number): number {
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Real time (ms) of a position in quarter notes, with the beat length changing
 * linearly from `quarterMs` to `quarterMs * (1 + drift)` across `totalQuarters`.
 */
function timeAt(quarters: number, quarterMs: number, drift: number, totalQuarters: number): number {
  return quarterMs * (quarters + (drift * quarters * quarters) / (2 * totalQuarters));
}

export function renderPerformance(
  melody: ReferenceMelody,
  bpm: number,
  profile: PerformanceProfile,
  seed: number,
): RecordedMidiNote[] {
  const rng = createRng(seed);
  const quarterMs = 60000 / bpm;
  const measureQuarters = melody.timeSignature.beats * (4 / melody.timeSignature.beatType);
  const totalQuarters = melody.measures * measureQuarters;
  const drift = profile.tempoDrift ?? 0;
  const at = (q: number) => timeAt(q, quarterMs, drift, totalQuarters);
  const latency = profile.latencyMs ?? 0;
  const jitterSd = (profile.jitterMs ?? 0) + (profile.jitterBeats ?? 0) * quarterMs;
  const minHoldMs = 30;

  // One shared timing error per onset, so chord notes move together.
  const onsetError = new Map<number, number>();

  const errorFor = (onset: number) => {
    const key = Math.round(onset * 48);
    if (!onsetError.has(key)) onsetError.set(key, jitterSd > 0 ? gaussian(rng) * jitterSd : 0);
    return onsetError.get(key) ?? 0;
  };

  // Where a written position is actually played: swing and rushing bend the
  // position within its beat before the tempo map turns it into time.
  const played = (q: number) => {
    const beat = Math.floor(q + 1e-9);
    let frac = q - beat;
    if (frac < 1e-9) return q;
    if (profile.swingTo !== undefined && Math.abs(frac - 0.5) < 1e-6) frac = profile.swingTo;
    if (profile.rushSubdivisions) frac = frac ** (1 + profile.rushSubdivisions);
    return beat + frac;
  };

  const ordered = [...melody.notes].sort((a, b) => a.onset - b.onset || a.midi - b.midi);
  const recorded: RecordedMidiNote[] = [];
  const chordIndex = new Map<number, number>();
  const chordSize = new Map<number, number>();

  for (const note of ordered) {
    const key = Math.round(note.onset * 48);
    chordSize.set(key, (chordSize.get(key) ?? 0) + 1);
  }

  const lastOnset = Math.max(...ordered.map((note) => note.onset));
  const hesitation = new Map<number, number>();

  for (const note of ordered) {
    const key = Math.round(note.onset * 48);
    const indexInChord = chordIndex.get(key) ?? 0;
    chordIndex.set(key, indexInChord + 1);
    const inChord = (chordSize.get(key) ?? 1) > 1;

    if (profile.hesitationRate && !hesitation.has(key)) {
      hesitation.set(key, rng() < profile.hesitationRate ? (0.12 + rng() * 0.13) * quarterMs : 0);
    }

    const startMs =
      at(played(note.onset)) +
      errorFor(note.onset) +
      latency +
      (hesitation.get(key) ?? 0) +
      indexInChord * (profile.rollMs ?? 0) +
      (profile.chordSpreadMs && inChord ? gaussian(rng) * profile.chordSpreadMs : 0);
    const writtenEndMs = at(played(note.onset + note.duration)) + latency;

    let endMs: number;

    if (profile.overlapBeats !== undefined) {
      endMs = writtenEndMs + profile.overlapBeats * quarterMs;
    } else if (profile.overlapMs !== undefined) {
      endMs = writtenEndMs + profile.overlapMs;
    } else {
      const spread = profile.articulationSpread ?? 0;
      const articulation = (profile.articulation ?? 0.95) + (rng() * 2 - 1) * spread;
      endMs = startMs + (writtenEndMs - (at(note.onset) + latency)) * articulation;
    }

    if (profile.finalHoldFactor && Math.abs(note.onset - lastOnset) < 1e-9) {
      endMs = startMs + (endMs - startMs) * profile.finalHoldFactor;
    }

    const velocity = Math.round(70 + rng() * 30);
    endMs = Math.max(startMs + minHoldMs, endMs);

    if (profile.doubleStrikeRate && rng() < profile.doubleStrikeRate) {
      // The key bounces: a short first strike, released and struck again.
      const bounceEnd = startMs + 15 + rng() * 25;
      const restrike = bounceEnd + 10 + rng() * 20;
      recorded.push({ midi: note.midi, velocity, startMs, endMs: bounceEnd });
      recorded.push({
        midi: note.midi,
        velocity: Math.round(velocity * 0.9),
        startMs: restrike,
        endMs: Math.max(restrike + minHoldMs, endMs),
      });
    } else {
      recorded.push({ midi: note.midi, velocity, startMs, endMs });
    }

    if (profile.extraNoteRate && rng() < profile.extraNoteRate) {
      const offset = (rng() < 0.5 ? -1 : 1) * (1 + Math.floor(rng() * 4));
      const strayStart = startMs + (rng() * 2 - 1) * 60 + rng() * 0.3 * quarterMs;
      recorded.push({
        midi: note.midi + offset,
        velocity: Math.round(35 + rng() * 45),
        startMs: strayStart,
        endMs: strayStart + 40 + rng() * 80,
      });
    }

    if (profile.wrongNoteRate && rng() < profile.wrongNoteRate) {
      const offset = (rng() < 0.5 ? -1 : 1) * (rng() < 0.7 ? 1 : 2);
      const wrongStart = startMs + (rng() * 2 - 1) * 25;
      recorded.push({
        midi: note.midi + offset,
        velocity: Math.round(25 + rng() * 25),
        startMs: wrongStart,
        endMs: wrongStart + 30 + rng() * 60,
      });
    }
  }

  return recorded.sort((a, b) => a.startMs - b.startMs);
}
