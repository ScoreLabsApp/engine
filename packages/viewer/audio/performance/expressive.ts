import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import {
  Accidental,
  Articulation,
  HarmonicType,
  Ornament,
  calculateDurationValue,
} from '../../models/types';
import { InstrumentProfile } from './instrumentProfiles';
import { expandPercussion } from './percussion';
import { ownBeams, readTremolo, tremoloStrokeCount } from './tremolo';
import { Excitation, PerformanceEvent, PitchPoint } from './types';

export interface ExpandArgs {
  note: Note;
  noteSet: NoteSet;
  /** Sounding pitch after transposition and ottava. */
  midi: number;
  startSec: number;
  durationSec: number;
  velocity: number;
  profile: InstrumentProfile;
  /** Key signature fifths, for diatonic ornament neighbours. */
  fifths: number;
  /** Where a glissando or slide from this note lands, if anywhere. */
  glissTargetMidi?: number;
  /** True when this note is under a slur, which suppresses a re-attack ornament. */
  slurred: boolean;
  /** True if this instrument is a vocal instrument. */
  isVoice?: boolean;
  /** Sounding midi of the immediately preceding note in this voice, if any. */
  prevMidi?: number;
  /** If this is a slurred continuation into this note from a previous note. */
  legatoTransition?: boolean;
  /**
   * Set when this note is one half of a two-note (fingered) tremolo. `startSec`
   * and `durationSec` then cover the whole pair, which sounds as `count` strokes
   * alternating between the two notes; this note takes the strokes whose index
   * has parity `phase`.
   */
  tremoloPair?: { count: number; phase: 0 | 1 };
  /** Instrument sound preset id (e.g. 'suspended-cymbal', 'snare-drum'). */
  instrumentSound?: string;
  /** Local tempo in milliseconds per quarter note (500 = 120 BPM). */
  msPerQuarter?: number;
}

/**
 * How fast a pitched player can repeat a note: a bowed or keyboard unmeasured
 * tremolo sits around sixteen to twenty strokes a second.
 */
export const UNMEASURED_STROKE_SEC = 0.055;
/** Below this a repeated attack stops reading as separate notes at all. */
const MIN_STROKE_SEC = 0.03;

const CHROMATIC_TO_DIATONIC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const DIATONIC_TO_CHROMATIC = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6];
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];

/** The scale step above or below a pitch, respecting the key signature. */
export function getDiatonicNeighbor(midiNumber: number, fifths: number, stepDir: number): number {
  const roundedMidi = Math.round(midiNumber);
  const octave = Math.floor(roundedMidi / 12) - 1;
  const step = CHROMATIC_TO_DIATONIC[((roundedMidi % 12) + 12) % 12];
  const targetStep = (((step + stepDir) % 7) + 7) % 7;
  const targetOctave = octave + Math.floor((step + stepDir) / 7);
  const targetMidi = (targetOctave + 1) * 12 + DIATONIC_TO_CHROMATIC[targetStep];

  let alter = 0;

  if (fifths > 0) {
    for (let i = 0; i < fifths; i++) if (SHARP_ORDER[i] === targetStep) alter = 1;
  } else if (fifths < 0) {
    for (let i = 0; i < Math.abs(fifths); i++) if (FLAT_ORDER[i] === targetStep) alter = -1;
  }
  return targetMidi + alter;
}

const ACCIDENTAL_ALTER: Partial<Record<Accidental, number>> = {
  [Accidental.Sharp]: 1,
  [Accidental.Flat]: -1,
  [Accidental.Natural]: 0,
  [Accidental.DoubleSharp]: 2,
  [Accidental.DoubleFlat]: -2,
  [Accidental.TripleSharp]: 3,
  [Accidental.TripleFlat]: -3,
  [Accidental.QuarterSharp]: 0.5,
  [Accidental.QuarterFlat]: -0.5,
  [Accidental.ThreeQuartersSharp]: 1.5,
  [Accidental.ThreeQuartersFlat]: -1.5,
};

/**
 * Resolves the sounding MIDI pitch of a note, including quarter-tone microtonal
 * accidentals (`±0.5`, `±1.5`) whether stored on `pitch.midiNumber`, `pitch.alter`,
 * or `note.accidental`.
 */
export function effectiveMidiNumber(note: Note): number {
  if (!note.pitch) return 60;
  const rawMidi = note.pitch.midiNumber;

  if (Math.abs(rawMidi - Math.round(rawMidi)) > 1e-4) {
    return rawMidi;
  }

  const baseMidi = (note.pitch.octave + 1) * 12 + (DIATONIC_TO_CHROMATIC[note.pitch.step] ?? 0);

  if (Math.abs(note.pitch.alter - Math.round(note.pitch.alter)) > 1e-4) {
    return baseMidi + note.pitch.alter;
  }

  if (note.accidental) {
    const accAlter = ACCIDENTAL_ALTER[note.accidental];

    if (accAlter !== undefined && Math.abs(accAlter - Math.round(accAlter)) > 1e-4) {
      return baseMidi + accAlter;
    }
  }

  return rawMidi;
}

/**
 * The upper and lower auxiliary notes of an ornament.
 *
 * An accidental printed above or below the sign overrides the key signature for
 * that neighbour — a trill on E in C major with a sharp over it trills to F#, not F.
 */
function ornamentNeighbors(args: ExpandArgs): { upper: number; lower: number } {
  const { note, noteSet, midi, fifths } = args;
  let upper = getDiatonicNeighbor(midi, fifths, 1);
  let lower = getDiatonicNeighbor(midi, fifths, -1);
  const marks = (note.ornamentDetails || noteSet.ornamentDetails)?.accidentalMarks ?? [];

  for (const mark of marks) {
    const alter = ACCIDENTAL_ALTER[mark.accidental];
    if (alter === undefined) continue;
    if (mark.placement === 'below') lower = getDiatonicNeighbor(midi, 0, -1) + alter;
    else upper = getDiatonicNeighbor(midi, 0, 1) + alter;
  }
  return { upper, lower };
}

type OrnamentStroke = { midi: number; offsetSec: number; durationSec: number };

/** Evenly spaced repeated strokes, capped so none is too short to be heard. */
function repeatedStrokes(
  midi: number,
  durationSec: number,
  count: number,
  phase?: 0 | 1,
): OrnamentStroke[] {
  // Keep an even count for a pair, so the alternation still ends on its second note.
  const cap = Math.floor(durationSec / MIN_STROKE_SEC);
  let n = Math.min(count, phase === undefined ? cap : cap - (cap % 2));
  if (n < 2) n = phase === undefined ? 1 : 2;
  const each = durationSec / n;
  const strokes: OrnamentStroke[] = [];

  for (let i = 0; i < n; i++) {
    if (phase !== undefined && i % 2 !== phase) continue;
    strokes.push({ midi, offsetSec: i * each, durationSec: each });
  }
  return strokes;
}

/**
 * Expands an ornament into the run of pitches it stands for.
 *
 * Speeds are derived from the note rather than fixed: the old engine trilled at
 * a hard-coded 80ms regardless of tempo, which turns into a machine-gun at slow
 * tempi and a pair of grace notes at fast ones.
 */
function expandOrnament(
  args: ExpandArgs,
): { midi: number; offsetSec: number; durationSec: number; velocityScale?: number }[] | null {
  const { note, noteSet, midi, durationSec, tremoloPair } = args;

  // A fingered tremolo is the one alternation that is not an ornament sign, and
  // it overrides whatever else the note carries.
  if (tremoloPair) {
    return repeatedStrokes(midi, durationSec, tremoloPair.count, tremoloPair.phase);
  }

  const ornament = note.ornament || noteSet.ornament;
  if (!ornament) return null;

  const single = [{ midi, offsetSec: 0, durationSec }];

  const tremolo = readTremolo(ornament);

  if (tremolo) {
    // On woodwinds and brass, a 3-stroke or unmeasured tremolo is flutter-tonguing (frullato)
    // on a continuous air column rather than detached note re-attacks.
    if (
      (args.profile.woodwind || args.profile.brass) &&
      (ornament === Ornament.Tremolo3 || ornament === Ornament.Tremolo)
    ) {
      return single;
    }

    const count = tremoloStrokeCount(
      calculateDurationValue(note.duration, note.dotCount),
      tremolo.strokes + ownBeams(note.duration),
      tremolo.kind,
      durationSec,
      UNMEASURED_STROKE_SEC,
    );
    return repeatedStrokes(midi, durationSec, count);
  }

  const { upper, lower } = ornamentNeighbors(args);
  // Tempo-adaptive ornament speed: unhurried and lyrical in Adagio, crisp in Presto.
  const tempoScale = Math.max(0.7, Math.min(1.4, (args.msPerQuarter ?? 500) / 500));

  if (ornament === Ornament.Trill || ornament === Ornament.Tremblement) {
    // A trill gets faster on longer notes but never unplayably so.
    const speed = Math.min(0.09, Math.max(0.055, durationSec / 12));
    const count = Math.floor(durationSec / speed);
    if (count < 3) return single;

    // A tremblement is the Baroque trill, begun from the note above.
    // Real trills dwell on the opening appoggiatura/principal note, accelerate
    // progressively into the interior shimmer, and broaden into the resolution.
    const fromAbove = ornament === Ornament.Tremblement;
    const hasLowerMark =
      note.ornamentDetails?.accidentalMarks?.some((m) => m.placement === 'below') ?? false;
    const hasNachschlag = count >= 6 && (hasLowerMark || (durationSec >= 1.5 && count >= 10));

    const rawWeights = Array.from({ length: count }, (_, i) => {
      if (i === 0) return 1.38;
      if (i === 1) return 1.16;
      if (i === 2) return 1.02;
      if (i === count - 1) return 1.18;
      if (i === count - 2) return 1.04;
      return 0.85;
    });
    const weightSum = rawWeights.reduce((acc, w) => acc + w, 0);
    let cursorOffset = 0;
    const events = rawWeights.map((w, i) => {
      const strokeDur = (durationSec * w) / weightSum;
      let strokeMidi: number;

      if (i === count - 1) {
        strokeMidi = midi;
      } else if (hasNachschlag && i === count - 2) {
        strokeMidi = lower;
      } else if (hasNachschlag && i === count - 3) {
        strokeMidi = midi;
      } else {
        strokeMidi = i % 2 === (fromAbove ? 1 : 0) ? midi : upper;
      }

      const velocityScale = i === 0 ? 1.04 : i === count - 1 ? 0.98 : i % 2 === 1 ? 0.9 : 0.95;
      const ev = {
        midi: strokeMidi,
        offsetSec: cursorOffset,
        durationSec: i === count - 1 ? Math.max(0.01, durationSec - cursorOffset) : strokeDur,
        velocityScale,
      };
      cursorOffset += strokeDur;
      return ev;
    });
    return events;
  }

  if (ornament === Ornament.Turn || ornament === Ornament.InvertedTurn) {
    const speed = Math.min(durationSec / 4, 0.11 * tempoScale);
    const pitches =
      ornament === Ornament.Turn ? [upper, midi, lower, midi] : [lower, midi, upper, midi];
    const velScales = [1.03, 0.92, 0.89, 0.98];
    const events = pitches.slice(0, 3).map((m, i) => ({
      midi: m,
      offsetSec: i * speed,
      durationSec: speed,
      velocityScale: velScales[i],
    }));
    events.push({
      midi: pitches[3],
      offsetSec: 3 * speed,
      durationSec: durationSec - 3 * speed,
      velocityScale: velScales[3],
    });
    return events;
  }

  if (ornament === Ornament.DelayedTurn) {
    // The turn happens late, after the written note has been held.
    const speed = Math.min(durationSec / 8, 0.1 * tempoScale);
    const hold = Math.max(0, durationSec - 4 * speed);
    return [
      { midi, offsetSec: 0, durationSec: hold, velocityScale: 1.0 },
      { midi: upper, offsetSec: hold, durationSec: speed, velocityScale: 0.94 },
      { midi, offsetSec: hold + speed, durationSec: speed, velocityScale: 0.9 },
      { midi: lower, offsetSec: hold + 2 * speed, durationSec: speed, velocityScale: 0.88 },
      {
        midi,
        offsetSec: hold + 3 * speed,
        durationSec: durationSec - hold - 3 * speed,
        velocityScale: 0.98,
      },
    ];
  }

  if (ornament === Ornament.Haydn) {
    // The Haydn ornament is a turn begun on the note itself: main, upper, main,
    // lower, main — the stroke through the sign is the note it starts from.
    const speed = Math.min(durationSec / 5, 0.09 * tempoScale);
    const pitches = [midi, upper, midi, lower];
    const velScales = [1.04, 0.93, 0.9, 0.88];
    const events = pitches.map((m, i) => ({
      midi: m,
      offsetSec: i * speed,
      durationSec: speed,
      velocityScale: velScales[i],
    }));
    events.push({
      midi,
      offsetSec: 4 * speed,
      durationSec: durationSec - 4 * speed,
      velocityScale: 0.98,
    });
    return events;
  }

  if (ornament === Ornament.Schleifer) {
    // A slide up into the note from the two scale steps below it, taken from
    // the start of the note.
    const speed = Math.min(durationSec / 4, 0.07 * tempoScale);
    const lower2 = getDiatonicNeighbor(lower, args.fifths, -1);
    return [
      { midi: lower2, offsetSec: 0, durationSec: speed, velocityScale: 0.86 },
      { midi: lower, offsetSec: speed, durationSec: speed, velocityScale: 0.93 },
      { midi, offsetSec: speed * 2, durationSec: durationSec - speed * 2, velocityScale: 1.02 },
    ];
  }

  if (ornament === Ornament.Mordent || ornament === Ornament.InvertedMordent) {
    const speed = Math.min(durationSec / 3, 0.075 * tempoScale);
    const neighbor = ornament === Ornament.Mordent ? lower : upper;
    return [
      { midi, offsetSec: 0, durationSec: speed, velocityScale: 1.04 },
      { midi: neighbor, offsetSec: speed, durationSec: speed, velocityScale: 0.88 },
      { midi, offsetSec: speed * 2, durationSec: durationSec - speed * 2, velocityScale: 0.99 },
    ];
  }

  return null;
}

/** A smooth ramp of pitch points between two cent values. */
function ramp(fromCents: number, toCents: number, startSec: number, spanSec: number): PitchPoint[] {
  const steps = 10;
  return Array.from({ length: steps + 1 }, (_, i) => ({
    offsetSec: startSec + (spanSec * i) / steps,
    cents: fromCents + ((toCents - fromCents) * i) / steps,
  }));
}

/**
 * Applies guitar and fretted-string technique.
 *
 * Bends and slides are now continuous pitch curves rather than the chromatic
 * staircase the old engine had to use — the sample engine can detune a voice
 * while it sounds, so a bend bends.
 */
function applyFrettedTechnique(
  args: ExpandArgs,
  events: PerformanceEvent[],
): { events: PerformanceEvent[]; velocity: number } {
  const { note, durationSec, velocity } = args;
  let vel = velocity;
  let result = events;

  // A dead note has no pitch to speak of: a damped click on the string.
  if (note.deadNote) {
    return {
      events: [{ ...events[0], durationSec: Math.min(0.07, durationSec), choke: true }],
      velocity: vel * 0.5,
    };
  }

  // Not picked: the string is already ringing when it is sounded.
  if (note.hammerOn === 'stop' || note.pullOff === 'stop' || note.slide?.placement === 'stop') {
    vel *= 0.62;
  }
  if (note.tapping) vel *= 0.75;

  if (note.tremoloPicking && result.length === 1) {
    // Picking slashes read like any single-stem tremolo: one or two on a crotchet
    // are written quavers or semiquavers, three are as fast as the hand goes.
    const count = tremoloStrokeCount(
      calculateDurationValue(note.duration, note.dotCount),
      note.tremoloPicking + ownBeams(note.duration),
      'conventional',
      durationSec,
      UNMEASURED_STROKE_SEC,
    );
    const base = result[0];
    result = repeatedStrokes(base.midi, durationSec, count).map((s) => ({
      ...base,
      startSec: base.startSec + s.offsetSec,
      durationSec: s.durationSec,
    }));
  }

  if (note.bend && note.bend.alter !== 0) {
    const targetCents = note.bend.alter * 100;
    result = result.map((ev) => {
      if (note.bend!.preBend) {
        return { ...ev, pitchCurve: [{ offsetSec: 0, cents: targetCents }] };
      }

      const rise = Math.min(ev.durationSec * 0.35, 0.28);
      const curve = ramp(0, targetCents, 0, rise);

      if (note.bend!.release) {
        const holdEnd = ev.durationSec * 0.6;
        curve.push({ offsetSec: holdEnd, cents: targetCents });
        curve.push(...ramp(targetCents, 0, holdEnd, ev.durationSec - holdEnd));
      }
      return { ...ev, pitchCurve: curve };
    });
  } else if (note.whammyBar) {
    result = result.map((ev) => {
      if (note.whammyBar === 'dive') {
        const departAt = ev.durationSec * 0.3;
        return {
          ...ev,
          pitchCurve: [
            { offsetSec: 0, cents: 0 },
            ...ramp(0, -500, departAt, Math.max(0.02, ev.durationSec - departAt)),
          ],
        };
      }
      if (note.whammyBar === 'scoop') {
        const rise = Math.min(0.18, ev.durationSec * 0.45);
        return {
          ...ev,
          pitchCurve: [...ramp(-200, 0, 0, rise), { offsetSec: ev.durationSec, cents: 0 }],
        };
      }

      // 'dip': quick drop and return
      const halfDip = Math.min(0.12, ev.durationSec * 0.25);
      return {
        ...ev,
        pitchCurve: [
          ...ramp(0, -200, 0, halfDip),
          ...ramp(-200, 0, halfDip, halfDip),
          { offsetSec: ev.durationSec, cents: 0 },
        ],
      };
    });
  }

  // Palm muting chokes the string; letting it ring does the opposite.
  if (note.palmMute) {
    result = result.map((ev) => ({
      ...ev,
      durationSec: ev.durationSec * 0.4,
      choke: true,
      brightness: 0.45,
    }));
    vel *= 0.82;
  } else if (note.letRing) {
    result = result.map((ev, i) =>
      i === result.length - 1 ? { ...ev, durationSec: ev.durationSec * 2.2 } : ev,
    );
  }

  // A guitar rake drags the pick across palm-muted lower strings immediately before the target note.
  if (note.rake && result.length > 0) {
    const target = result[0];
    const scrapeDur = 0.018;
    const leadStart = Math.max(0, target.startSec - scrapeDur * 2);
    const scrapes: PerformanceEvent[] = [
      {
        midi: Math.max(28, target.midi - 7),
        startSec: leadStart,
        durationSec: scrapeDur,
        velocity: vel * 0.36,
        choke: true,
        brightness: 0.48,
      },
      {
        midi: Math.max(28, target.midi - 3),
        startSec: leadStart + scrapeDur,
        durationSec: scrapeDur,
        velocity: vel * 0.44,
        choke: true,
        brightness: 0.55,
      },
    ];
    result = [...scrapes, ...result];
  }

  return { events: result, velocity: vel };
}

/**
 * Turns one written note into the events that sound it.
 *
 * Everything that changes what is *heard* rather than what is *scheduled* lives
 * here: ornaments, fretted technique, harmonics, vibrato and glissando.
 */
export function expandNote(args: ExpandArgs): PerformanceEvent[] {
  const { note, noteSet, midi, startSec, durationSec, profile, glissTargetMidi, slurred } = args;
  let velocity = args.velocity;

  // Percussion shares almost none of what follows: there is no pitch to bend and
  // no note to swell, and the same marking means something else entirely.
  if (profile.excitation === Excitation.Percussive) {
    return expandPercussion(args);
  }

  const ornamentEvents = expandOrnament(args);
  let baseEvents = ornamentEvents;

  // Mandolin continuous tremolo picking on held unslurred notes (Italian folk/classical tradition)
  if (!baseEvents && profile.mandolinTremolo && durationSec >= 0.55 && !slurred) {
    const pickSec = 0.075;
    const count = Math.floor(durationSec / pickSec);

    if (count >= 3) {
      baseEvents = Array.from({ length: count }, (_, i) => ({
        midi,
        offsetSec: i * pickSec,
        durationSec: i === count - 1 ? durationSec - i * pickSec : pickSec,
      }));
    }
  }

  let events: PerformanceEvent[] = (
    baseEvents ?? [{ midi, offsetSec: 0, durationSec, velocityScale: 1 }]
  ).map((e, idx) => ({
    midi: e.midi,
    startSec: startSec + e.offsetSec,
    durationSec: e.durationSec,
    velocity:
      profile.mandolinTremolo && !ornamentEvents && idx % 2 === 1
        ? velocity * 0.92
        : velocity * (e.velocityScale ?? 1),
  }));

  const fretted = applyFrettedTechnique(args, events);
  events = fretted.events;
  velocity = fretted.velocity;

  // A harmonic sounds an octave or a twelfth above the stopped pitch, much
  // quieter and far purer than the fundamental.
  const harmonic = note.harmonic || noteSet.harmonic;

  if (harmonic) {
    const shift = harmonic.type === HarmonicType.Artificial ? 12 : 19;
    events = events.map((ev) => ({
      ...ev,
      midi: ev.midi + shift,
      brightness: 1.4,
    }));
    velocity *= 0.55;
  }

  // Glissando and legato slides: discrete scale/chromatic cascade on keyboard, harp,
  // and mallet percussion; continuous pitch sweep on sustained, timpani, and fretted instruments.
  const gliss = note.glissando || noteSet.glissando;
  const slide = note.slide;

  if ((gliss?.placement === 'start' || slide?.placement === 'start') && glissTargetMidi != null) {
    const isDiscreteGliss =
      gliss?.placement === 'start' &&
      !slide &&
      profile.excitation === Excitation.Struck &&
      !profile.timpani &&
      (!profile.plucked || profile.chordRollSec >= 0.04 || !profile.pedalable);

    const lastEv = events[events.length - 1];

    if (isDiscreteGliss && lastEv && Math.abs(glissTargetMidi - lastEv.midi) >= 2) {
      const startPitch = Math.round(lastEv.midi);
      const endPitch = Math.round(glissTargetMidi);
      const dir = endPitch > startPitch ? 1 : -1;
      const text = note.staffText || noteSet.staffText;
      const isChromatic = !!(text && /chrom/i.test(text));
      const steps: number[] = [];
      let curr = startPitch;
      let guard = 0;

      while (guard++ < 88) {
        const nextPitch = isChromatic ? curr + dir : getDiatonicNeighbor(curr, args.fifths, dir);
        if ((dir > 0 && nextPitch >= endPitch) || (dir < 0 && nextPitch <= endPitch)) break;
        steps.push(nextPitch);
        curr = nextPitch;
      }

      if (steps.length > 0) {
        const holdDur = lastEv.durationSec * 0.35;
        const runSpan = lastEv.durationSec - holdDur;
        const stepDur = runSpan / steps.length;
        const head = events.slice(0, -1);
        const cascade: PerformanceEvent[] = [
          {
            ...lastEv,
            durationSec: Math.max(0.02, holdDur),
          },
          ...steps.map((stepMidi, idx) => {
            const stepStart = lastEv.startSec + holdDur + idx * stepDur;
            return {
              midi: stepMidi,
              startSec: stepStart,
              durationSec: Math.max(0.025, stepDur * 1.15),
              velocity: velocity * (0.72 + 0.22 * ((idx + 1) / steps.length)),
              ringUntilSec: lastEv.startSec + lastEv.durationSec + 0.12,
            };
          }),
        ];
        events = [...head, ...cascade];
      }
    } else {
      events = events.map((ev, i) =>
        i === events.length - 1
          ? {
              ...ev,
              // The sweep occupies the back half of the note, so the departure
              // pitch is still heard clearly before it moves.
              pitchCurve: [
                { offsetSec: 0, cents: 0 },
                ...ramp(
                  0,
                  (glissTargetMidi - ev.midi) * 100,
                  ev.durationSec * 0.45,
                  ev.durationSec * 0.55,
                ),
              ],
            }
          : ev,
      );
    }
  }

  // Jazz inflections. Scoop and plop bend *into* the note, so they shape its
  // first stroke; doit and fall bend away *after* it speaks, so they shape its last.
  const inflections = noteSet.articulations || note.articulations || [];
  const first = events[0];
  const last = events[events.length - 1];

  if (first && !first.pitchCurve) {
    if (inflections.includes(Articulation.Scoop)) {
      const span = Math.min(0.14, first.durationSec * 0.4);
      first.pitchCurve = [...ramp(-180, 0, 0, span), { offsetSec: first.durationSec, cents: 0 }];
    } else if (inflections.includes(Articulation.Plop)) {
      const span = Math.min(0.1, first.durationSec * 0.35);
      first.pitchCurve = [...ramp(500, 0, 0, span), { offsetSec: first.durationSec, cents: 0 }];
    }
  }

  const doit = inflections.includes(Articulation.Doit);
  const fall = inflections.includes(Articulation.Fall);

  if (last && (doit || fall) && (!last.pitchCurve || last === first)) {
    // The written pitch is held first, then the bend runs off the end of the
    // note, fading as it goes.
    const departAt = last.durationSec * 0.5;
    const span = last.durationSec - departAt;
    const bend = ramp(0, doit ? 500 : -700, departAt, span);
    const head = (last.pitchCurve ?? []).filter((p) => p.offsetSec < departAt);
    last.pitchCurve = [...head, { offsetSec: departAt, cents: 0 }, ...bend];
    last.gainCurve = [
      { offsetSec: 0, gain: 1 },
      { offsetSec: departAt, gain: 1 },
      { offsetSec: last.durationSec, gain: 0.25 },
    ];
  }

  // Vibrato: the instrument's own, on notes long enough to develop it, or
  // wherever the score explicitly asks for it.
  const explicitVibrato = note.vibrato || noteSet.vibrato;
  const wantsVibrato = explicitVibrato && explicitVibrato !== 'stop';
  const vib = profile.vibrato;
  const articulations = noteSet.articulations || note.articulations || [];
  const isStaccato =
    articulations.includes(Articulation.Staccato) ||
    articulations.includes(Articulation.Staccatissimo) ||
    articulations.includes(Articulation.Spiccato) ||
    articulations.includes(Articulation.SnapPizzicato);

  if (
    vib &&
    (wantsVibrato ||
      (profile.excitation === Excitation.Sustained && !note.bend) ||
      (vib.amDepth ?? 0) > 0)
  ) {
    events = events.map((ev) => {
      // Wind, brass, and string players never vibrate on short notes (runs, staccato)
      if (
        (profile.bowedString || profile.woodwind || profile.brass) &&
        (ev.durationSec < 0.42 || isStaccato)
      ) {
        return ev;
      }
      if (ev.durationSec < vib.onsetSec + 0.12 && (vib.amDepth ?? 0) === 0) return ev;
      return {
        ...ev,
        vibrato: {
          depthCents: wantsVibrato ? vib.depthCents * 1.35 : vib.depthCents,
          rateHz: vib.rateHz,
          // A slurred note is already moving, so vibrato arrives sooner.
          onsetSec: slurred ? vib.onsetSec * 0.6 : vib.onsetSec,
          amDepth: vib.amDepth,
        },
      };
    });
  }

  // Flutter-tonguing (frullato) on woodwind and brass: rapid 22 Hz amplitude/pitch modulation
  // on a continuous air column when marked with Tremolo3/Tremolo or frull./flz. text.
  const ornamentMark = note.ornament || noteSet.ornament;
  const noteText = note.staffText || noteSet.staffText;
  const isFlutterTongue =
    (profile.woodwind || profile.brass) &&
    !args.tremoloPair &&
    (ornamentMark === Ornament.Tremolo3 ||
      ornamentMark === Ornament.Tremolo ||
      !!(noteText && /\b(?:frull(?:\.|ato)?|flz\.?|flutter)/i.test(noteText)));

  if (isFlutterTongue) {
    events = events.map((ev) => ({
      ...ev,
      brightness: (ev.brightness ?? 1) * 1.22,
      vibrato: {
        depthCents: 14,
        rateHz: 22,
        onsetSec: 0.015,
        amDepth: 0.38,
      },
    }));
  }
  if (args.isVoice && events.length === 1 && !events[0].pitchCurve && durationSec >= 0.18) {
    const leapUp = args.prevMidi != null && midi - args.prevMidi >= 2;

    if (leapUp || (!args.legatoTransition && durationSec >= 0.35)) {
      const scoopDuration = Math.min(0.065, durationSec * 0.3);
      const scoopCents = leapUp ? -35 : -22;
      events[0].pitchCurve = [
        ...ramp(scoopCents, 0, 0, scoopDuration),
        { offsetSec: durationSec, cents: 0 },
      ];
    }
  }

  // Smart legato portamento: on slurred sustained instruments with small interval steps (1-3 semitones),
  // glide smoothly from previous note's pitch into target note over 25-35ms.
  if (
    args.legatoTransition &&
    args.prevMidi != null &&
    Math.abs(midi - args.prevMidi) >= 1 &&
    Math.abs(midi - args.prevMidi) <= 3 &&
    profile.excitation === Excitation.Sustained &&
    events.length === 1 &&
    !events[0].pitchCurve
  ) {
    const glideSpan = Math.min(0.035, durationSec * 0.35);
    const startOffsetCents = (args.prevMidi - midi) * 100;
    events[0].pitchCurve = [
      ...ramp(startOffsetCents, 0, 0, glideSpan),
      { offsetSec: durationSec, cents: 0 },
    ];
    events[0].attackSoftness = 2.0;
  } else if (args.legatoTransition && profile.excitation === Excitation.Sustained) {
    // Even without a pitch glide, soften attack on slurred transitions
    events.forEach((ev) => {
      ev.attackSoftness = 1.8;
    });
  }

  // Bowed string physics (corda fregada): long sustained notes (messa di voce) vs short notes (rosin bite / spiccato)
  if (profile.bowedString && !harmonic) {
    if (events.length === 1 && !events[0].gainCurve && durationSec >= 0.45 && !isStaccato) {
      // Long sustained notes: natural bow hair friction swell & gentle stroke tapering
      events[0].gainCurve = [
        { offsetSec: 0, gain: 0.94 },
        { offsetSec: durationSec * 0.45, gain: 1.08 },
        { offsetSec: durationSec * 0.92, gain: 0.98 },
        { offsetSec: durationSec, gain: 0.92 },
      ];
    } else if (durationSec < 0.35 || isStaccato) {
      // Short notes & spiccato: rosin grip transient bite + open acoustic string ring
      events.forEach((ev) => {
        if (!slurred) {
          ev.attackSoftness = isStaccato ? 0.35 : 0.55;
          ev.brightness = (ev.brightness ?? 1) * 1.14;
        }
        if (isStaccato) {
          ev.choke = false;
          ev.ringUntilSec =
            ev.startSec +
            ev.durationSec +
            (articulations.includes(Articulation.Staccatissimo) ? 0.09 : 0.15);
        }
      });
    }
  }

  // Woodwind physics (vent fusta: flute, oboe, clarinet, bassoon, sax):
  // Long notes (breath support arc) vs short notes (tonguing chiff)
  if (profile.woodwind) {
    if (events.length === 1 && !events[0].gainCurve && durationSec >= 0.45 && !isStaccato) {
      // Breath support arc: organic rise into tone, sustained core, gentle release
      events[0].gainCurve = [
        { offsetSec: 0, gain: 0.95 },
        { offsetSec: durationSec * 0.35, gain: 1.06 },
        { offsetSec: durationSec * 0.85, gain: 0.98 },
        { offsetSec: durationSec, gain: 0.94 },
      ];
    } else if (durationSec < 0.35 || isStaccato) {
      // Short unslurred notes: crisp tonguing chiff transient
      events.forEach((ev) => {
        if (!slurred) {
          ev.attackSoftness = isStaccato ? 0.45 : 0.6;
          ev.brightness = (ev.brightness ?? 1) * 1.12;
        }
        if (isStaccato) {
          ev.choke = false;
          ev.ringUntilSec = ev.startSec + ev.durationSec + 0.05;
        }
      });
    }
  }

  // Brass physics (vent metall: trumpet, French horn, trombone, tuba):
  // Long notes (heroic core swell or horn bloom) vs short notes (explosive lip buzz bite)
  if (profile.brass) {
    if (events.length === 1 && !events[0].gainCurve && durationSec >= 0.45 && !isStaccato) {
      const isHorn = profile.envelope.attack >= 0.08;

      if (isHorn) {
        // French Horn: backward bell, ambient golden bloom into the hall
        events[0].gainCurve = [
          { offsetSec: 0, gain: 0.91 },
          { offsetSec: durationSec * 0.45, gain: 1.1 },
          { offsetSec: durationSec * 0.88, gain: 0.98 },
          { offsetSec: durationSec, gain: 0.94 },
        ];
      } else {
        // Trumpet, Trombone, Tuba: direct projection & firm core support
        events[0].gainCurve = [
          { offsetSec: 0, gain: 0.94 },
          { offsetSec: durationSec * 0.3, gain: 1.07 },
          { offsetSec: durationSec * 0.85, gain: 0.98 },
          { offsetSec: durationSec, gain: 0.95 },
        ];
      }
    } else if (durationSec < 0.35 || isStaccato) {
      // Fanfares and staccato: explosive lip buzz transient bite
      events.forEach((ev) => {
        if (!slurred) {
          ev.attackSoftness = isStaccato ? 0.35 : 0.5;
          ev.brightness = (ev.brightness ?? 1) * 1.18;
        }
      });
    }
  }

  // Plucked / Fretted Strings (corda polsada: guitar, bass, banjo, ukulele, harp, harpsichord):
  // Staccato palm/finger damping
  if (profile.plucked && isStaccato) {
    events.forEach((ev) => {
      ev.durationSec = Math.min(ev.durationSec, 0.12);
      ev.brightness = (ev.brightness ?? 1) * 0.88;
      ev.choke = true;
    });
  }

  // Bartók pizzicato: the string slaps the fingerboard — a hard, bright crack
  // that is gone almost at once.
  if (articulations.includes(Articulation.SnapPizzicato)) {
    events.forEach((ev) => {
      ev.attackSoftness = 0.25;
      ev.brightness = (ev.brightness ?? 1) * 1.35;
      ev.durationSec = Math.min(ev.durationSec, 0.18);
      ev.choke = true;
      ev.ringUntilSec = undefined;
    });
  }

  // A hand-stopped horn note is pinched and metallic, and quieter than an open one.
  if (articulations.includes(Articulation.Stopped) && profile.brass) {
    events.forEach((ev) => {
      ev.brightness = (ev.brightness ?? 1) * 1.3;
    });
    velocity *= 0.8;
  }

  // Timpani membrane strike physics: high-velocity impact stretches tension membrane,
  // producing an instantaneous transient pitch spike (+20-35 cents) settling in 40ms.
  if (profile.timpani && velocity >= 0.7 && events.length === 1 && !events[0].pitchCurve) {
    const bendCents = Math.round(20 + Math.min(1, (velocity - 0.7) / 0.3) * 18);
    const bendSpan = Math.min(0.045, durationSec * 0.25);
    events[0].pitchCurve = ramp(bendCents, 0, 0, bendSpan);
  }

  const velRatio = args.velocity > 0 ? velocity / args.velocity : 1;
  return events.map((ev) => ({ ...ev, velocity: ev.velocity * velRatio }));
}
