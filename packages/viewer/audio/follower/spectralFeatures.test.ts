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
import { ScoreFollowerEngine } from './ScoreFollowerEngine';
import {
  buildHarmonicChroma,
  chromaCosineSimilarity,
  compileScoreForFollower,
} from './scoreCompiler';
import { SpectralFeatureExtractor } from './spectralFeatures';
import { renderPcmObservationStream, synthesizeChordPcmBuffer } from './synthFollowerAudio';

function makeNoteSet(duration: Duration, midis: number[]): NoteSet {
  if (midis.length === 0) {
    return new NoteSet([new Note(duration, undefined, true)]);
  }
  return new NoteSet(midis.map((m) => new Note(duration, new Pitch(m), false)));
}

/** Builds a polyphonic 2-staff Piano score (Chords + Melody) across 4 measures. */
function buildPolyphonicPianoScore(bpm = 110): Score {
  // Right hand (Treble): C5-E5-G5, F4-A4-C5, G4-B4-D5, C5-E5-G5
  const rh0 = new Measure([
    [
      makeNoteSet(Duration.Half, [72, 76, 79]), // C major triad
      makeNoteSet(Duration.Half, [69, 72, 76]), // A minor triad
    ],
  ]);
  const rh1 = new Measure([
    [
      makeNoteSet(Duration.Half, [65, 69, 72]), // F major triad
      makeNoteSet(Duration.Half, [67, 71, 74]), // G major triad
    ],
  ]);
  const rh2 = new Measure([
    [
      makeNoteSet(Duration.Quarter, [64, 72]), // E4 + C5
      makeNoteSet(Duration.Quarter, [65, 74]), // F4 + D5
      makeNoteSet(Duration.Quarter, [67, 76]), // G4 + E5
      makeNoteSet(Duration.Quarter, [69, 77]), // A4 + F5
    ],
  ]);
  const rh3 = new Measure([
    [
      makeNoteSet(Duration.Half, [67, 71, 79]), // G major
      makeNoteSet(Duration.Half, [60, 64, 72]), // C major
    ],
  ]);

  // Left hand (Bass): octave roots
  const lh0 = new Measure([[makeNoteSet(Duration.Half, [48]), makeNoteSet(Duration.Half, [45])]]);
  const lh1 = new Measure([[makeNoteSet(Duration.Half, [41]), makeNoteSet(Duration.Half, [43])]]);
  const lh2 = new Measure([
    [makeNoteSet(Duration.Half, [48, 55]), makeNoteSet(Duration.Half, [41, 53])],
  ]);
  const lh3 = new Measure([
    [makeNoteSet(Duration.Half, [43]), makeNoteSet(Duration.Half, [36, 48])],
  ]);

  const pianoPart = new Part(
    'Piano',
    [new Staff(Clef.Treble, [rh0, rh1, rh2, rh3]), new Staff(Clef.Bass, [lh0, lh1, lh2, lh3])],
    'Pno.',
    PRESET_INSTRUMENTS['piano'],
  );

  return new Score('Piano Prelude', 'Test', { fifths: 0 }, [pianoPart], bpm);
}

/** Builds a Violin solo melody with double stops in the final measure. */
function buildViolinMelodyAndDoubleStopsScore(bpm = 115): Score {
  const m0 = new Measure([
    [
      makeNoteSet(Duration.Quarter, [62]), // D4
      makeNoteSet(Duration.Quarter, [66]), // F#4
      makeNoteSet(Duration.Quarter, [69]), // A4
      makeNoteSet(Duration.Quarter, [74]), // D5
    ],
  ]);
  const m1 = new Measure([
    [
      makeNoteSet(Duration.Quarter, [73]), // C#5
      makeNoteSet(Duration.Quarter, [71]), // B4
      makeNoteSet(Duration.Quarter, [69]), // A4
      makeNoteSet(Duration.Quarter, [67]), // G4
    ],
  ]);
  // Double-stops in bar 2!
  const m2 = new Measure([
    [
      makeNoteSet(Duration.Half, [66, 74]), // F#4 + D5 sixth
      makeNoteSet(Duration.Half, [64, 73]), // E4 + C#5 sixth
    ],
  ]);
  const m3 = new Measure([[makeNoteSet(Duration.Whole, [62, 69])]]); // D4 + A4 fifth

  const violinPart = new Part(
    'Violin',
    [new Staff(Clef.Treble, [m0, m1, m2, m3])],
    'Vln.',
    PRESET_INSTRUMENTS['violin'],
  );

  return new Score('Violin Caprice', 'Test', { fifths: 2 }, [violinPart], bpm);
}

describe('SpectralFeatureExtractor & End-to-End PCM Synthesis (Milestone 2)', () => {
  it('extracts accurate 12-bin Chroma from synthesized polyphonic Piano chords', () => {
    const extractor = new SpectralFeatureExtractor({
      sampleRate: 44100,
      fftSize: 2048,
      instrumentProfile: 'piano',
    });

    // Synthesize a C-major triad (C3 + E4 + G4 + C5 = [48, 64, 67, 72])
    const cMajorMidis = [48, 64, 67, 72];
    const pcmC = synthesizeChordPcmBuffer(cMajorMidis, 'piano', 0.5);
    const frameC = extractor.extractFrame(pcmC, 0.5);

    const expectedC = buildHarmonicChroma(cMajorMidis);
    const expectedFSharp = buildHarmonicChroma([54, 66, 70, 73]); // F# major triad

    expect(frameC.chroma).toBeDefined();
    const simRight = chromaCosineSimilarity(frameC.chroma!, expectedC);
    const simWrong = chromaCosineSimilarity(frameC.chroma!, expectedFSharp);

    expect(simRight).toBeGreaterThan(0.85);
    expect(simWrong).toBeLessThan(0.3);
  });

  it('isolates newly attacked notes via Onset-Diff Chroma when previous chord rings over', () => {
    const extractor = new SpectralFeatureExtractor({
      sampleRate: 44100,
      fftSize: 2048,
      instrumentProfile: 'piano',
    });

    // Frame 1 & 2: C major chord ringing strongly
    const cMajor = [48, 60, 64, 67];
    extractor.extractFrame(synthesizeChordPcmBuffer(cMajor, 'piano', 0.0), 0.0);
    extractor.extractFrame(synthesizeChordPcmBuffer(cMajor, 'piano', 0.03), 0.03);

    // Frame 3: Attack D minor ([50, 62, 65, 69]) while C major still rings at 50% sustain tail
    const dMinor = [50, 62, 65, 69];
    const pcmTransition = synthesizeChordPcmBuffer(dMinor, 'piano', 0.06, {
      isAttackFrame: true,
      tailMidis: cMajor,
      sustainTailFactor: 0.5,
    });
    const frameAttack = extractor.extractFrame(pcmTransition, 0.06);

    const dMinorTemplate = buildHarmonicChroma(dMinor);
    const onsetSim = chromaCosineSimilarity(frameAttack.onsetChroma!, dMinorTemplate);

    expect(frameAttack.onsetStrength).toBeGreaterThan(0.35);
    expect(onsetSim).toBeGreaterThan(0.75);
  });

  it('tracks a 2-staff polyphonic Piano score end-to-end from raw 44.1kHz PCM audio with rubato and sustain tail', () => {
    const score = buildPolyphonicPianoScore(110);
    const compiled = compileScoreForFollower(score, { partIndex: 0 });
    const engine = new ScoreFollowerEngine(compiled, { instrumentProfile: 'piano' });

    const pcmStream = renderPcmObservationStream(compiled, {
      instrumentProfile: 'piano',
      sustainTailFactor: 0.3,
      noiseAmplitude: 0.004,
      tempoMultiplier: (stepIdx) => 1.0 + 0.2 * Math.cos(stepIdx * 0.8),
    });

    let withinOneBeat = 0;

    for (const item of pcmStream) {
      const state = engine.stepFrame(item.frame);
      const trueCumQuarters =
        compiled.steps[item.trueStep].cumulativeQuarters +
        (item.trueBeat - compiled.steps[item.trueStep].onsetQuarters);

      if (Math.abs(state.cumulativeQuarters - trueCumQuarters) <= 1.2) {
        withinOneBeat++;
      }
    }

    expect(withinOneBeat / pcmStream.length).toBeGreaterThan(0.85);
    expect(engine.getState().measureIndex).toBe(3);
  });

  it('tracks a Violin score with both monophonic vibrato passages and double-stops from raw PCM audio', () => {
    const score = buildViolinMelodyAndDoubleStopsScore(115);
    const compiled = compileScoreForFollower(score, { partIndex: 0 });
    const engine = new ScoreFollowerEngine(compiled, { instrumentProfile: 'violin' });

    const pcmStream = renderPcmObservationStream(compiled, {
      instrumentProfile: 'violin',
      vibratoCents: 30,
      noiseAmplitude: 0.004,
      tempoMultiplier: (stepIdx) => (stepIdx % 2 === 0 ? 0.85 : 1.15),
    });

    let withinOneBeat = 0;

    for (const item of pcmStream) {
      const state = engine.stepFrame(item.frame);
      const trueCumQuarters =
        compiled.steps[item.trueStep].cumulativeQuarters +
        (item.trueBeat - compiled.steps[item.trueStep].onsetQuarters);

      if (Math.abs(state.cumulativeQuarters - trueCumQuarters) <= 1.2) {
        withinOneBeat++;
      }
    }

    expect(withinOneBeat / pcmStream.length).toBeGreaterThan(0.88);
    expect(engine.getState().measureIndex).toBe(3);
  });
});
