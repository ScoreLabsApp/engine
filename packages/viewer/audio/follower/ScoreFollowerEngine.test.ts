import { describe, expect, it } from 'vitest';

import { PRESET_INSTRUMENTS } from '../../models/Instrument';
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration } from '../../models/types';
import { FollowerObservationFrame, ScoreFollowerEngine } from './ScoreFollowerEngine';
import {
  CompiledFollowerScore,
  buildHarmonicChroma,
  compileScoreForFollower,
  normalizeChroma,
} from './scoreCompiler';

/** Helper to construct a NoteSet from MIDI numbers. */
function makeNoteSet(duration: Duration, midis: number[]): NoteSet {
  if (midis.length === 0) {
    return new NoteSet([new Note(duration, undefined, true)]);
  }
  return new NoteSet(midis.map((m) => new Note(duration, new Pitch(m), false)));
}

/** Builds a test Violin solo score (4 measures, 4/4). */
function buildViolinTestScore(bpm = 120): Score {
  // Bar 0: G4 A4 B4 C5 (quarters)
  // Bar 1: D5 E5 F#5 G5 (quarters)
  // Bar 2: Whole rest (4 quarters)
  // Bar 3: G5 E5 C5 G4 (quarters)
  const m0 = new Measure([
    [
      makeNoteSet(Duration.Quarter, [67]),
      makeNoteSet(Duration.Quarter, [69]),
      makeNoteSet(Duration.Quarter, [71]),
      makeNoteSet(Duration.Quarter, [72]),
    ],
  ]);
  const m1 = new Measure([
    [
      makeNoteSet(Duration.Quarter, [74]),
      makeNoteSet(Duration.Quarter, [76]),
      makeNoteSet(Duration.Quarter, [78]),
      makeNoteSet(Duration.Quarter, [79]),
    ],
  ]);
  const m2 = new Measure([[makeNoteSet(Duration.Whole, [])]]);
  const m3 = new Measure([
    [
      makeNoteSet(Duration.Quarter, [79]),
      makeNoteSet(Duration.Quarter, [76]),
      makeNoteSet(Duration.Quarter, [72]),
      makeNoteSet(Duration.Quarter, [67]),
    ],
  ]);

  const violinPart = new Part(
    'Violin',
    [new Staff(Clef.Treble, [m0, m1, m2, m3])],
    'Vln.',
    PRESET_INSTRUMENTS['violin'],
  );

  return new Score('Violin Etude', 'Test', { fifths: 1 }, [violinPart], bpm);
}

/** Builds a 2-part Violin + Piano chamber score where Violin rests in Bar 1 while Piano plays. */
function buildChamberScore(bpm = 100): Score {
  // Violin: Bar 0 plays melody, Bar 1 rests, Bar 2 plays melody
  const v0 = new Measure([
    [
      makeNoteSet(Duration.Half, [72]), // C5
      makeNoteSet(Duration.Half, [74]), // D5
    ],
  ]);
  const v1 = new Measure([[makeNoteSet(Duration.Whole, [])]]); // Full-bar rest
  const v2 = new Measure([
    [
      makeNoteSet(Duration.Half, [76]), // E5
      makeNoteSet(Duration.Half, [79]), // G5
    ],
  ]);

  // Piano: plays chords in all 3 bars (including during Violin's rest in Bar 1)
  const p0 = new Measure([
    [
      makeNoteSet(Duration.Half, [48, 60, 64]), // C major
      makeNoteSet(Duration.Half, [50, 62, 65]), // D minor
    ],
  ]);
  const p1 = new Measure([
    [
      makeNoteSet(Duration.Quarter, [55, 59, 67]), // G major
      makeNoteSet(Duration.Quarter, [57, 60, 69]), // A minor
      makeNoteSet(Duration.Quarter, [53, 60, 65]), // F major
      makeNoteSet(Duration.Quarter, [55, 62, 67]), // G major
    ],
  ]);
  const p2 = new Measure([
    [
      makeNoteSet(Duration.Half, [48, 64, 67]), // C major
      makeNoteSet(Duration.Half, [48, 60, 67]),
    ],
  ]);

  const violinPart = new Part(
    'Violin',
    [new Staff(Clef.Treble, [v0, v1, v2])],
    'Vln.',
    PRESET_INSTRUMENTS['violin'],
  );
  const pianoPart = new Part(
    'Piano',
    [new Staff(Clef.Treble, [p0, p1, p2])],
    'Pno.',
    PRESET_INSTRUMENTS['piano'],
  );

  return new Score('Chamber Sonata', 'Test', { fifths: 0 }, [violinPart, pianoPart], bpm);
}

/** Builds a score with a repeat section and 1st/2nd endings (voltas). */
function buildRepeatVoltaScore(bpm = 120): Score {
  // Bar 0: start repeat (C4 D4 E4 F4)
  // Bar 1: 1st ending + end repeat (G4 A4 B4 C5)
  // Bar 2: 2nd ending (D5 C5 B4 A4)
  // Bar 3: Finale (G4 C5)
  const m0 = new Measure([
    [
      makeNoteSet(Duration.Quarter, [60]),
      makeNoteSet(Duration.Quarter, [62]),
      makeNoteSet(Duration.Quarter, [64]),
      makeNoteSet(Duration.Quarter, [65]),
    ],
  ]);
  const m1 = new Measure([
    [
      makeNoteSet(Duration.Quarter, [67]),
      makeNoteSet(Duration.Quarter, [69]),
      makeNoteSet(Duration.Quarter, [71]),
      makeNoteSet(Duration.Quarter, [72]),
    ],
  ]);
  const m2 = new Measure([
    [
      makeNoteSet(Duration.Quarter, [74]),
      makeNoteSet(Duration.Quarter, [72]),
      makeNoteSet(Duration.Quarter, [71]),
      makeNoteSet(Duration.Quarter, [69]),
    ],
  ]);
  const m3 = new Measure([[makeNoteSet(Duration.Half, [67]), makeNoteSet(Duration.Half, [72])]]);

  const part = new Part('Piano', [new Staff(Clef.Treble, [m0, m1, m2, m3])]);
  let score = new Score('Repeat Piece', 'Test', { fifths: 0 }, [part], bpm);
  score = score.withMeasureMetadata(0, { repeats: [{ type: 'start' }] });
  score = score.withMeasureMetadata(1, {
    repeats: [{ type: 'end', times: 2 }],
    volta: { numbers: [1], type: 'both' },
  });
  score = score.withMeasureMetadata(2, {
    volta: { numbers: [2], type: 'both' },
  });

  return score;
}

/**
 * Simulates a stream of acoustic observation frames from a compiled score,
 * allowing tempo scaling, vibrato, wrong-note rate, and sustain-pedal bleed.
 */
function simulateFrames(
  compiled: CompiledFollowerScore,
  options: {
    frameHopSec?: number;
    tempoMultiplier?: (stepIdx: number) => number;
    vibratoCents?: number;
    wrongNoteStepIndices?: Set<number>;
    skippedStepIndices?: Set<number>;
    sustainBleedFactor?: number;
    includeAccompanimentInAudio?: boolean;
  } = {},
): Array<{
  frame: FollowerObservationFrame;
  trueStep: number;
  trueMeasure: number;
  trueBeat: number;
}> {
  const {
    frameHopSec = 0.03,
    tempoMultiplier = () => 1.0,
    vibratoCents = 0,
    wrongNoteStepIndices = new Set(),
    skippedStepIndices = new Set(),
    sustainBleedFactor = 0,
    includeAccompanimentInAudio = false,
  } = options;

  const frames: Array<{
    frame: FollowerObservationFrame;
    trueStep: number;
    trueMeasure: number;
    trueBeat: number;
  }> = [];

  let timeSec = 0;
  let prevChroma: Float32Array = new Float32Array(12);

  for (const step of compiled.steps) {
    if (skippedStepIndices.has(step.stepIndex)) {
      continue;
    }

    const mult = tempoMultiplier(step.stepIndex);
    const stepDurSec = step.expectedDurationSec / mult;
    const numFrames = Math.max(2, Math.round(stepDurSec / frameHopSec));

    // Determine which MIDI notes are actually played in this simulated step
    let playedMidis = [...step.soundingMidis];

    if (wrongNoteStepIndices.has(step.stepIndex) && playedMidis.length > 0) {
      // Play a wrong note 5 semitones away!
      playedMidis = playedMidis.map((m) => m + 5);
    }

    const audioMidis = includeAccompanimentInAudio
      ? [...playedMidis, ...step.accompanimentMidis]
      : playedMidis;

    const cleanChroma = buildHarmonicChroma(audioMidis);

    for (let f = 0; f < numFrames; f++) {
      const frac = f / numFrames;
      const isSilence = audioMidis.length === 0;

      // Apply sustain-pedal bleed from previous chord if requested
      const frameChroma = new Float32Array(12);

      if (!isSilence) {
        for (let c = 0; c < 12; c++) {
          frameChroma[c] = cleanChroma[c] + sustainBleedFactor * prevChroma[c];
        }
        normalizeChroma(frameChroma);
      }

      // Compute Onset-Diff Chroma on first 2 frames of a new step
      const onsetChroma = new Float32Array(12);

      if (f <= 1 && !isSilence) {
        for (let c = 0; c < 12; c++) {
          onsetChroma[c] = Math.max(0, cleanChroma[c] - prevChroma[c] * 0.5);
        }
        normalizeChroma(onsetChroma);
      } else {
        onsetChroma.set(frameChroma);
      }

      // Monophonic pitch with optional vibrato wobble
      const vibratoSemitones = (vibratoCents / 100) * Math.sin(2 * Math.PI * 6.0 * timeSec);
      const pitchMidiFloat = playedMidis.length === 1 ? playedMidis[0] + vibratoSemitones : null;

      frames.push({
        frame: {
          timeSec,
          rms: isSilence ? 0.002 : 0.25,
          pitchMidiFloat,
          pitchClarity: pitchMidiFloat !== null ? 0.92 : 0.3,
          chroma: frameChroma,
          onsetChroma,
          onsetStrength: f === 0 && !isSilence ? 0.85 : 0.1,
        },
        trueStep: step.stepIndex,
        trueMeasure: step.measureIndex,
        trueBeat: step.onsetQuarters + frac * step.durationQuarters,
      });

      timeSec += frameHopSec;
    }

    if (audioMidis.length > 0) {
      prevChroma = cleanChroma;
    }
  }

  return frames;
}

describe('ScoreFollowerCompiler & ScoreFollowerEngine (Milestone 1)', () => {
  it('waits in "waiting-for-start" state during initial room silence before locking on first note', () => {
    const score = buildViolinTestScore(120);
    const compiled = compileScoreForFollower(score, { partIndex: 0 });
    const engine = new ScoreFollowerEngine(compiled, { instrumentProfile: 'violin' });

    // 2 seconds of silence / room noise before playing starts
    for (let i = 0; i < 40; i++) {
      const state = engine.stepFrame({
        timeSec: i * 0.05,
        rms: 0.004,
        pitchMidiFloat: null,
        pitchClarity: 0,
      });
      expect(state.status).toBe('waiting-for-start');
      expect(state.measureIndex).toBe(0);
      expect(state.onsetQuarters).toBe(0);
    }

    // Now play the first note (G4 = MIDI 67)
    const chromaG4 = buildHarmonicChroma([67]);
    engine.stepFrame({
      timeSec: 2.05,
      rms: 0.2,
      pitchMidiFloat: 67.0,
      pitchClarity: 0.95,
      chroma: chromaG4,
      onsetStrength: 0.9,
    });
    const lockedState = engine.stepFrame({
      timeSec: 2.08,
      rms: 0.22,
      pitchMidiFloat: 67.05,
      pitchClarity: 0.95,
      chroma: chromaG4,
      onsetStrength: 0.2,
    });

    expect(lockedState.status).toBe('tracking');
    expect(lockedState.measureIndex).toBe(0);
    expect(lockedState.confidence).toBeGreaterThan(0.4);
  });

  it('tracks a Violin performance with expressive vibrato (±35 cents), rubato (±30% tempo), and a full-bar rest', () => {
    const score = buildViolinTestScore(120);
    const compiled = compileScoreForFollower(score, { partIndex: 0 });
    const engine = new ScoreFollowerEngine(compiled, { instrumentProfile: 'violin' });

    // Sinusoidal tempo rubato between 0.75x and 1.3x speed
    const sim = simulateFrames(compiled, {
      vibratoCents: 35,
      tempoMultiplier: (stepIdx) => 1.0 + 0.28 * Math.sin(stepIdx * 0.7),
    });

    let withinOneBeatCount = 0;

    for (const item of sim) {
      const state = engine.stepFrame(item.frame);
      const trueCumQuarters =
        compiled.steps[item.trueStep].cumulativeQuarters +
        (item.trueBeat - compiled.steps[item.trueStep].onsetQuarters);
      const beatError = Math.abs(state.cumulativeQuarters - trueCumQuarters);

      if (beatError <= 1.0) {
        withinOneBeatCount++;
      }
    }

    const accuracy = withinOneBeatCount / sim.length;
    expect(accuracy).toBeGreaterThan(0.9);
    expect(engine.getState().measureIndex).toBe(3);
  });

  it('recovers smoothly from wrong notes (15% error rate) and a dropped note on Piano with sustain bleed', () => {
    const score = buildViolinTestScore(110);
    const compiled = compileScoreForFollower(score, { partIndex: 0 });
    const engine = new ScoreFollowerEngine(compiled, { instrumentProfile: 'piano' });

    // Inject wrong notes at steps 2 and 6, and completely skip step 5
    const sim = simulateFrames(compiled, {
      wrongNoteStepIndices: new Set([2, 6]),
      skippedStepIndices: new Set([5]),
      sustainBleedFactor: 0.35,
    });

    let withinOnePointFiveBeats = 0;

    for (const item of sim) {
      const state = engine.stepFrame(item.frame);
      const trueCumQuarters =
        compiled.steps[item.trueStep].cumulativeQuarters +
        (item.trueBeat - compiled.steps[item.trueStep].onsetQuarters);
      const beatError = Math.abs(state.cumulativeQuarters - trueCumQuarters);

      if (beatError <= 1.5) {
        withinOnePointFiveBeats++;
      }
    }

    const accuracy = withinOnePointFiveBeats / sim.length;
    expect(accuracy).toBeGreaterThan(0.85);
    expect(engine.getState().measureIndex).toBe(3);
  });

  it('respects skipRepeats: false (default) vs skipRepeats: true on scores with repeats and voltas', () => {
    const score = buildRepeatVoltaScore(120);

    const withRepeats = compileScoreForFollower(score, {
      partIndex: 0,
      skipRepeats: false,
    });
    // Expected measure order with repeats: Bar 0 -> Bar 1 (1st ending) -> Bar 0 -> Bar 2 (2nd ending) -> Bar 3
    expect(withRepeats.playbackSequence).toEqual([0, 1, 0, 2, 3]);

    const withoutRepeats = compileScoreForFollower(score, {
      partIndex: 0,
      skipRepeats: true,
    });
    // Expected measure order skipping repeats & 1st ending: Bar 0 -> Bar 2 (2nd ending) -> Bar 3
    expect(withoutRepeats.playbackSequence).toEqual([0, 2, 3]);

    // Verify engine tracks through the repeated sequence accurately
    const engine = new ScoreFollowerEngine(withRepeats, { instrumentProfile: 'piano' });
    const sim = simulateFrames(withRepeats);
    const visitedMeasures: number[] = [];

    for (const item of sim) {
      const state = engine.stepFrame(item.frame);

      if (
        visitedMeasures.length === 0 ||
        visitedMeasures[visitedMeasures.length - 1] !== state.measureIndex
      ) {
        visitedMeasures.push(state.measureIndex);
      }
    }

    expect(visitedMeasures).toEqual([0, 1, 0, 2, 3]);
  });

  it('tracks live Piano accompaniment during Violin multi-bar rests when hearAccompaniment is true', () => {
    const score = buildChamberScore(100);
    const compiled = compileScoreForFollower(score, {
      partIndex: 0, // Violin
      hearAccompaniment: true,
    });

    // Check that Bar 1 (where Violin rests and Piano plays 4 quarter chords) was subdivided into 4 accompaniment-active steps
    const bar1Steps = compiled.steps.filter((s) => s.measureIndex === 1);
    expect(bar1Steps.length).toBe(4);
    expect(bar1Steps.every((s) => s.isRest && s.hasAccompanimentNotes)).toBe(true);

    const engine = new ScoreFollowerEngine(compiled, { instrumentProfile: 'violin' });
    // Pianist slows down to 0.7x tempo during the Violin's rest in Bar 1!
    const sim = simulateFrames(compiled, {
      includeAccompanimentInAudio: true,
      tempoMultiplier: (stepIdx) => (compiled.steps[stepIdx].measureIndex === 1 ? 0.7 : 1.0),
    });

    let sawTrackingAccompaniment = false;
    let withinOneBeat = 0;

    for (const item of sim) {
      const state = engine.stepFrame(item.frame);

      if (state.status === 'tracking-accompaniment') {
        sawTrackingAccompaniment = true;
      }

      const trueCumQuarters =
        compiled.steps[item.trueStep].cumulativeQuarters +
        (item.trueBeat - compiled.steps[item.trueStep].onsetQuarters);

      if (Math.abs(state.cumulativeQuarters - trueCumQuarters) <= 1.0) {
        withinOneBeat++;
      }
    }

    expect(sawTrackingAccompaniment).toBe(true);
    expect(withinOneBeat / sim.length).toBeGreaterThan(0.9);
    expect(engine.getState().measureIndex).toBe(2);
  });

  it('automatically recovers via Global N-gram Jump Detection when the musician jumps back to Bar 0 mid-piece (Milestone 4.1)', () => {
    const score = buildViolinTestScore(120);
    const compiled = compileScoreForFollower(score, { partIndex: 0 });
    const engine = new ScoreFollowerEngine(compiled, { instrumentProfile: 'violin' });

    const fullSim = simulateFrames(compiled);
    // Play through Bar 0 and Bar 1 (first 8 steps), then suddenly jump back to Bar 0 (steps 0..3)!
    const bar0And1Frames = fullSim.filter((f) => f.trueStep <= 7);
    const jumpBackBar0Frames = fullSim
      .filter((f) => f.trueStep <= 3)
      .map((f, idx) => ({
        ...f,
        frame: {
          ...f.frame,
          timeSec:
            (bar0And1Frames[bar0And1Frames.length - 1]?.frame.timeSec ?? 4) + (idx + 1) * 0.03,
        },
      }));

    for (const item of bar0And1Frames) {
      engine.stepFrame(item.frame);
    }
    expect(engine.getState().measureIndex).toBe(1);

    for (const item of jumpBackBar0Frames) {
      engine.stepFrame(item.frame);
    }
    // Engine should have detected the 4-note N-gram of Bar 0 and snapped back to Measure 0!
    expect(engine.getState().measureIndex).toBe(0);
  });

  it('spontaneously follows the musician when they skip a repeat despite skipRepeats being false (Milestone 4.2)', () => {
    const score = buildRepeatVoltaScore(120);
    const compiledWithRepeats = compileScoreForFollower(score, {
      partIndex: 0,
      skipRepeats: false,
    });
    const compiledStraight = compileScoreForFollower(score, {
      partIndex: 0,
      skipRepeats: true,
    });

    // Engine is configured with skipRepeats: false ([0, 1, 0, 2, 3]),
    // but the musician plays Bar 0 -> Bar 1 -> Bar 2 -> Bar 3 (skipping the repeat back to Bar 0)!
    const engine = new ScoreFollowerEngine(compiledWithRepeats, { instrumentProfile: 'piano' });
    const bar0And1 = simulateFrames(compiledWithRepeats).filter((f) => f.trueStep <= 7);
    const bar2And3 = simulateFrames(compiledStraight)
      .filter((f) => f.trueMeasure >= 2)
      .map((f, idx) => ({
        ...f,
        frame: {
          ...f.frame,
          timeSec: (bar0And1[bar0And1.length - 1]?.frame.timeSec ?? 4) + (idx + 1) * 0.03,
        },
      }));

    for (const item of [...bar0And1, ...bar2And3]) {
      engine.stepFrame(item.frame);
    }

    expect(engine.getState().measureIndex).toBe(3);
  });

  it('counts through 3 opening measures of rests at tempo when startFromCurrentStep() is triggered', () => {
    const r0 = new Measure([[makeNoteSet(Duration.Whole, [])]]);
    const r1 = new Measure([[makeNoteSet(Duration.Whole, [])]]);
    const r2 = new Measure([[makeNoteSet(Duration.Whole, [])]]);
    const entranceBar = new Measure([
      [
        makeNoteSet(Duration.Quarter, [67]),
        makeNoteSet(Duration.Quarter, [69]),
        makeNoteSet(Duration.Quarter, [71]),
        makeNoteSet(Duration.Quarter, [72]),
      ],
    ]);

    const violinPart = new Part(
      'Violin 1',
      [new Staff(Clef.Treble, [r0, r1, r2, entranceBar])],
      'Vln. 1',
      PRESET_INSTRUMENTS['violin'],
    );
    const score = new Score('Violin Opening Rests Test', 'Test', { fifths: 0 }, [violinPart], 120);

    const compiled = compileScoreForFollower(score, { partIndex: 0 });
    const engine = new ScoreFollowerEngine(compiled, { instrumentProfile: 'violin' });

    expect(engine.getState().status).toBe('waiting-for-start');
    expect(engine.getState().measureIndex).toBe(0);

    // User clicks "▶ Start from Bar 1" in the HUD
    const startedState = engine.startFromCurrentStep();
    expect(startedState.status).toBe('coasting');
    expect(startedState.measureIndex).toBe(0);

    // Simulate all 4 bars (3 bars of silence/rests + 1 bar of Violin playing)
    const frames = simulateFrames(compiled);

    for (const item of frames) {
      engine.stepFrame(item.frame);
    }

    // Follower should have coasted through Bars 0, 1, 2 and tracked Violin 1 through the end of Bar 3!
    expect(engine.getState().measureIndex).toBe(3);
    expect(engine.getState().onsetQuarters).toBe(3);
  });
});
