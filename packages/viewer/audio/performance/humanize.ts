import { getInstrumentProfile } from './instrumentProfiles';
import { applyExpressivePhrasing } from './phrasing';
import { Excitation, MeasureTiming, Performance, PerformanceNote } from './types';

/**
 * A small deterministic generator.
 *
 * Playback has to be reproducible: the MP3 export renders the score a second
 * time, and if the jitter were random the file would not match what the user
 * heard. Seeding from the note's own coordinates gives every note a stable
 * character that survives re-renders, seeking and speed changes.
 */
function noise(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
}

function seedOf(n: PerformanceNote, salt: number): number {
  return (
    n.partIndex * 7919 +
    n.staffIndex * 104729 +
    n.measureIndex * 1299709 +
    n.noteIndex * 15485863 +
    n.soundingMidi * 31 +
    salt
  );
}

/**
 * Timing seed omits `soundingMidi` so all notes of a simultaneous chord on the
 * same staff share one micro-timing offset and never scramble `chordRollSec`.
 */
function timingSeedOf(n: PerformanceNote): number {
  return (
    n.partIndex * 7919 +
    n.staffIndex * 104729 +
    n.measureIndex * 1299709 +
    n.noteIndex * 15485863 +
    1
  );
}

/**
 * Where a note falls in its bar, as a fraction of a beat.
 *
 * Metric accent is the reason a bar of even quavers does not sound like a
 * metronome when a person plays it: the downbeat is leaned on, the beats
 * between are lighter, and the offbeats lighter still.
 */
function measureAt(performance: Performance, sec: number): MeasureTiming | undefined {
  const timings = performance.measureTimings;
  let lo = 0;
  let hi = timings.length - 1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = timings[mid];
    if (sec < t.startTime - 1e-3) hi = mid - 1;
    else if (sec >= t.startTime + t.duration) lo = mid + 1;
    else return t;
  }
  return undefined;
}

export function metricWeight(note: PerformanceNote, performance: Performance): number {
  // Binary search rather than a scan: this runs once per note, and a long score
  // has thousands of notes and hundreds of measures.
  const timing = measureAt(performance, note.startSec);
  if (!timing || timing.msPerQuarter <= 0) return 1;

  const quartersIn = ((note.startSec - timing.startTime) * 1000) / timing.msPerQuarter;
  if (quartersIn < 0.05) return 1.1; // primary downbeat

  const beats = timing.beats ?? 4;
  const beatType = timing.beatType ?? 4;

  // Compound metres (6/8, 9/8, 12/8): pulse falls every dotted quarter (1.5 quarters)
  if (beatType === 8 && beats >= 6 && beats % 3 === 0) {
    const compoundBeat = Math.round(quartersIn / 1.5);

    if (Math.abs(quartersIn - compoundBeat * 1.5) < 0.05) {
      if (beats === 6 && compoundBeat === 1) return 1.05;
      if (beats === 12 && compoundBeat === 2) return 1.06;
      return 1.03;
    }

    const eighthIdx = Math.round(quartersIn * 2);
    if (Math.abs(quartersIn * 2 - eighthIdx) < 0.08) return 0.94;
    return 0.89;
  }

  // Asymmetric eighth metres (5/8, 7/8): secondary accent on 4th eighth (3+2 or 3+2+2)
  if (beatType === 8 && (beats === 5 || beats === 7)) {
    const eighthIdx = Math.round(quartersIn * 2);

    if (Math.abs(quartersIn * 2 - eighthIdx) < 0.08) {
      if (eighthIdx === 3) return 1.05;
      if (beats === 7 && eighthIdx === 5) return 1.03;
      return 0.94;
    }
    return 0.89;
  }

  const beatIndex = Math.round(quartersIn);
  const distanceFromBeat = Math.abs(quartersIn - beatIndex);

  if (distanceFromBeat < 0.05) {
    // Simple triple (3/4): beat 2 is medium-light, beat 3 is lightest
    if (beats === 3 && beatType === 4) {
      return beatIndex === 1 ? 0.98 : 0.95;
    }
    // Quintuple (5/4): secondary accent on beat 4 (3+2 grouping)
    if (beats === 5 && beatType === 4) {
      return beatIndex === 3 ? 1.05 : 1.0;
    }
    if (beatIndex === 2) return 1.05; // secondary metric accent in 4/4
    return 1.02; // regular beat
  }
  if (Math.abs((quartersIn % 1) - 0.5) < 0.05) return 0.94; // eighth offbeat
  return 0.89; // finer subdivisions
}

export interface HumanizeOptions {
  /** 0 disables humanization entirely; 1 is the profile's full amount. */
  amount?: number;
}

/**
 * Nudges a mechanically-correct performance into a played one.
 *
 * None of this is notated anywhere in the score — it is what a player adds
 * without being asked, and its absence is most of what makes step-entered
 * playback sound like step-entered playback.
 */
export function humanize(performance: Performance, options: HumanizeOptions = {}): Performance {
  const amount = options.amount ?? 1;
  if (amount <= 0) return performance;

  const profiles = new Map(
    performance.parts.map((p) => [p.partIndex, getInstrumentProfile(p.instrument)]),
  );

  // Chord and grand-staff voicing: within one part, notes struck together (including across
  // a rolled chord or two-hand grand staff) are not equal. The top cantabile line is what a
  // listener follows and the bass root is what they stand on, so both are brought forward and
  // the inner chord / accompaniment voices step back transparently.
  const chords = new Map<string, PerformanceNote[]>();

  for (const note of performance.notes) {
    // Use a 40ms window (25 Hz) so rolled piano/harp/guitar chords (8-24ms per note) and
    // two-hand grand-staff attacks on the same beat are grouped into one chord cluster.
    const key = `${note.partIndex}-${Math.round(note.startSec * 25)}`;
    const list = chords.get(key);
    if (list) list.push(note);
    else chords.set(key, [note]);
  }

  const voicing = new Map<PerformanceNote, number>();
  const voicingBrightness = new Map<PerformanceNote, number>();
  const harmonicCents = new Map<PerformanceNote, number>();
  chords.forEach((group) => {
    if (group.length < 2) return;
    const pitches = group.map((n) => n.soundingMidi);
    const top = Math.max(...pitches);
    const bottom = Math.min(...pitches);
    const isMultiStaff = new Set(group.map((n) => n.staffIndex)).size > 1;

    group.forEach((n) => {
      if (n.soundingMidi === top) {
        voicing.set(n, isMultiStaff ? 1.09 : 1.07);
        voicingBrightness.set(n, isMultiStaff ? 1.05 : 1.02);
      } else if (n.soundingMidi === bottom) {
        voicing.set(n, 1.03);
      } else {
        voicing.set(n, isMultiStaff ? 0.9 : 0.94);
        if (isMultiStaff) voicingBrightness.set(n, 0.95);
      }
    });
  });

  // Cross-part ensemble vertical voicing & harmonic intonation sweetening:
  // In a string quartet, wind quintet, choir, or orchestra, each part often plays a single
  // line, so within-part chord voicing never sees the full vertical sonority. Grouping across
  // all pitched parts at each onset bucket lets outer voices (soprano lead & bass root) frame
  // the ensemble while inner harmonic voices blend inside, Carves low-mid mud in dense tuttis,
  // and tempers sustained major/minor thirds toward pure harmonic ratios.
  const ensembleSlices = new Map<number, PerformanceNote[]>();

  for (const note of performance.notes) {
    const profile = profiles.get(note.partIndex);
    if (!profile || profile.excitation === Excitation.Percussive) continue;
    const bucket = Math.round(note.startSec * 25);
    const list = ensembleSlices.get(bucket);
    if (list) list.push(note);
    else ensembleSlices.set(bucket, [note]);
  }

  ensembleSlices.forEach((slice) => {
    const distinctParts = new Set(slice.map((n) => n.partIndex)).size;
    if (distinctParts < 3) return;

    const pitches = slice.map((n) => n.soundingMidi);
    const top = Math.max(...pitches);
    const bottom = Math.min(...pitches);
    const isDenseTutti = distinctParts >= 6;

    slice.forEach((n) => {
      if (!voicing.has(n)) {
        if (n.soundingMidi === top) {
          voicing.set(n, 1.06);
          voicingBrightness.set(n, 1.03);
        } else if (n.soundingMidi === bottom) {
          voicing.set(n, 1.03);
        } else if (isDenseTutti && n.soundingMidi >= 48 && n.soundingMidi <= 62) {
          // Anti-masking in dense orchestral tuttis: carve low-mid inner doublings (C3-D4)
          voicing.set(n, 0.92);
          voicingBrightness.set(n, 0.93);
        } else {
          voicing.set(n, 0.95);
        }
      }

      // Just-intonation sweetening on sustained bowed-string, wind, brass, and vocal chords
      const prof = profiles.get(n.partIndex);

      if (
        prof?.excitation === Excitation.Sustained &&
        n.durationSec >= 0.45 &&
        n.soundingMidi > bottom
      ) {
        const interval = (((Math.round(n.soundingMidi) - Math.round(bottom)) % 12) + 12) % 12;

        if (interval === 4) {
          harmonicCents.set(n, -6 * Math.min(1, amount));
        } else if (interval === 3) {
          harmonicCents.set(n, 5 * Math.min(1, amount));
        }
      }
    });
  });

  // Melodic contour: group notes by part, staff, and voice into melodic phrases (delimited by
  // rests or pauses > 0.4s). Within each phrase, natural musical performance leans
  // into melodic peaks and eases off cadences.
  const melodicContour = new Map<PerformanceNote, number>();
  const byVoiceLine = new Map<string, PerformanceNote[]>();

  for (const note of performance.notes) {
    const key = `${note.partIndex}-${note.staffIndex}-${note.voiceIndex}`;
    const list = byVoiceLine.get(key);
    if (list) list.push(note);
    else byVoiceLine.set(key, [note]);
  }

  byVoiceLine.forEach((voiceNotes) => {
    // Break into phrases based on inter-note silence
    const phrases: PerformanceNote[][] = [];
    let currentPhrase: PerformanceNote[] = [];

    for (let i = 0; i < voiceNotes.length; i++) {
      const n = voiceNotes[i];

      if (currentPhrase.length === 0) {
        currentPhrase.push(n);
      } else {
        const prev = currentPhrase[currentPhrase.length - 1];
        const gap = n.startSec - (prev.startSec + prev.durationSec);

        if (gap > 0.45 || currentPhrase.length >= 16) {
          phrases.push(currentPhrase);
          currentPhrase = [n];
        } else {
          currentPhrase.push(n);
        }
      }
    }
    if (currentPhrase.length > 0) phrases.push(currentPhrase);

    phrases.forEach((phrase) => {
      if (phrase.length < 3) return;
      const pitches = phrase.map((n) => n.soundingMidi);
      const minPitch = Math.min(...pitches);
      const maxPitch = Math.max(...pitches);
      const pitchRange = maxPitch - minPitch;
      if (pitchRange < 3) return;

      phrase.forEach((note, idx) => {
        // High notes receive subtle dynamic emphasis (+4% to +7%)
        const heightFactor = (note.soundingMidi - minPitch) / pitchRange;
        // Phrase endings (cadence) gently soften (-3% to -5%)
        const isEnd = idx === phrase.length - 1;
        const cadentialEase = isEnd ? 0.96 : 1.0;
        const scale = (1.0 + (heightFactor - 0.5) * 0.08) * cadentialEase;
        melodicContour.set(note, scale);
      });
    });
  });

  // Compute metric weights before agogic rubato shifts note.startSec away from the grid,
  // then apply ensemble-synchronized expressive phrasing while onsets are still aligned.
  const metricWeights = new Map<PerformanceNote, number>();

  for (const note of performance.notes) {
    metricWeights.set(note, metricWeight(note, performance));
  }

  // Count how many distinct parts attack simultaneously at each beat bucket so ensemble
  // tuttis lock tightly to the conductor's beat instead of smearing across 30-40ms.
  const partsAtBucket = new Map<number, Set<number>>();

  for (const note of performance.notes) {
    const b = Math.round(note.startSec * 25);
    let set = partsAtBucket.get(b);

    if (!set) {
      set = new Set();
      partsAtBucket.set(b, set);
    }
    set.add(note.partIndex);
  }

  const noteEnsembleCount = new Map<PerformanceNote, number>();

  for (const note of performance.notes) {
    const b = Math.round(note.startSec * 25);
    noteEnsembleCount.set(note, partsAtBucket.get(b)?.size ?? 1);
  }

  applyExpressivePhrasing(performance, { amount });

  for (const note of performance.notes) {
    const profile = profiles.get(note.partIndex);
    if (!profile) continue;

    const ensembleParts = noteEnsembleCount.get(note) ?? 1;
    const maxTimingSec =
      ensembleParts >= 2
        ? Math.min(0.004, profile.humanize.timingSec / Math.sqrt(ensembleParts))
        : profile.humanize.timingSec;
    const timingJitter = noise(timingSeedOf(note)) * maxTimingSec * amount;
    const velJitter = noise(seedOf(note, 2)) * profile.humanize.velocity * amount;

    const weight = 1 + ((metricWeights.get(note) ?? 1) - 1) * amount;
    const voice = 1 + ((voicing.get(note) ?? 1) - 1) * amount;
    const contour = 1 + ((melodicContour.get(note) ?? 1) - 1) * amount;
    const velScale = Math.max(0.15, (1 + velJitter) * weight * voice * contour);

    // Never drag a note behind the start of the timeline, and never let jitter
    // reorder a deliberate chord roll.
    const shift = note.startSec + timingJitter < 0 ? 0 : timingJitter;
    const bScale = 1 + ((voicingBrightness.get(note) ?? 1) - 1) * amount;
    const sweetCents = harmonicCents.get(note) ?? 0;
    const vibRateDelta = noise(seedOf(note, 7)) * 0.35 * Math.min(1, amount);
    const vibDelayDelta = noise(seedOf(note, 11)) * 0.03 * Math.min(1, amount);

    note.startSec += shift;
    note.velocity = Math.max(0.03, Math.min(1.25, note.velocity * velScale));

    for (const event of note.events) {
      event.startSec = Math.max(0, event.startSec + shift);
      event.velocity = Math.max(0.03, Math.min(1.25, event.velocity * velScale));
      if (Math.abs(bScale - 1) > 0.005) {
        event.brightness = (event.brightness ?? 1) * bScale;
      }
      if (event.vibrato) {
        event.vibrato = {
          ...event.vibrato,
          rateHz: Math.max(3.8, Math.min(7.2, event.vibrato.rateHz + vibRateDelta)),
          onsetSec: Math.max(0.05, event.vibrato.onsetSec + vibDelayDelta),
        };
      }
      if (Math.abs(sweetCents) > 0.1) {
        if (!event.pitchCurve || event.pitchCurve.length === 0) {
          event.pitchCurve = [{ offsetSec: 0, cents: sweetCents }];
        } else {
          event.pitchCurve = event.pitchCurve.map((pt) => ({
            offsetSec: pt.offsetSec,
            cents: pt.cents + sweetCents,
          }));
        }
      }
      if (event.ringUntilSec !== undefined) event.ringUntilSec += shift;
    }
  }

  performance.notes.sort((a, b) => a.startSec - b.startSec);
  return performance;
}
