import { Score } from '../models/Score';
import { MusicXMLExporter } from '../src/exporters/MusicXMLExporter';
import { HarmonizeError, HarmonyService } from '../src/services/HarmonyService';
import {
  extremeRangeScore,
  fullSATBScore,
  highMelodyScore,
  partialAltoWithLyricsScore,
  pickupMelodyScore,
  singleMelodyScore,
} from '../test/fixtures/melodies';

/**
 * Real-model harness. The unit tests mock Coconet, so nothing there proves the harmonization is
 * musically sensible — this runs the actual checkpoint against each fixture so the output can be
 * read as notation. Browser-only: @magenta/music ships a broken `main` entry, so it resolves
 * only through a bundler's `module` field.
 */

export type FixtureExpectation = 'harmonizes' | 'range-too-wide' | 'nothing-to-fill';

export interface HarnessCase {
  name: string;
  what: string;
  expect: FixtureExpectation;
  build: () => Score;
  /** Measures to harmonize; defaults to the whole score. */
  range?: [number, number];
  /** Measures a user selected, run through the same expansion the editor applies. */
  selectedMeasures?: number[];
}

export interface HarnessResult {
  name: string;
  what: string;
  expected: FixtureExpectation;
  outcome: 'harmonized' | 'failed';
  code?: string;
  pass: boolean;
  elapsedMs: number;
  /** Per-voice MIDI numbers of the generated parts, for eyeballing the voicing. */
  voices?: Array<{ part: string; pitches: Array<number | null> }>;
  musicXML?: string;
  error?: string;
}

export const HARNESS_CASES: HarnessCase[] = [
  {
    name: 'single-melody',
    what: 'One treble staff in range — the demo flow. Should grow to SATB.',
    expect: 'harmonizes',
    build: singleMelodyScore,
  },
  {
    name: 'first-measure-selection',
    what: 'User selected only bar 1. Every measure should come back harmonized, not just the first.',
    expect: 'harmonizes',
    build: singleMelodyScore,
    selectedMeasures: [0],
  },
  {
    name: 'high-soprano',
    what: 'Melody above the model ceiling (C6). Should transpose, harmonize, transpose back.',
    expect: 'harmonizes',
    build: highMelodyScore,
  },
  {
    name: 'pickup',
    what: 'Anacrusis first measure. Later measures must stay aligned.',
    expect: 'harmonizes',
    build: pickupMelodyScore,
  },
  {
    name: 'partial-alto-lyrics',
    what: 'Alto half-written with a lyric. The lyric must survive, the gap must fill.',
    expect: 'harmonizes',
    build: partialAltoWithLyricsScore,
  },
  {
    name: 'full-satb',
    what: 'Nothing to do — every voice already written.',
    expect: 'nothing-to-fill',
    build: fullSATBScore,
  },
  {
    name: 'extreme-range',
    what: 'Wider than the model window. Must refuse cleanly, not crash.',
    expect: 'range-too-wide',
    build: extremeRangeScore,
  },
];

const summarizeVoices = (score: Score) =>
  score.parts.map((part, partIndex) => ({
    part: part.name,
    pitches: score.parts[partIndex].staves[0].measures.flatMap((measure) =>
      measure.notes.map((noteSet) => (noteSet.isRest ? null : (noteSet.pitch?.midiNumber ?? null))),
    ),
  }));

export async function runCase(testCase: HarnessCase): Promise<HarnessResult> {
  const score = testCase.build();
  const [start, end] =
    testCase.selectedMeasures !== undefined
      ? HarmonyService.resolveMeasureRange(score, testCase.selectedMeasures)
      : (testCase.range ?? [0, score.getMeasureCount() - 1]);
  const startedAt = performance.now();

  try {
    const result = await HarmonyService.infill(score, start, end);

    return {
      name: testCase.name,
      what: testCase.what,
      expected: testCase.expect,
      outcome: 'harmonized',
      pass: testCase.expect === 'harmonizes',
      elapsedMs: Math.round(performance.now() - startedAt),
      voices: summarizeVoices(result),
      musicXML: MusicXMLExporter.export(result),
    };
  } catch (err) {
    const code = err instanceof HarmonizeError ? err.code : undefined;

    return {
      name: testCase.name,
      what: testCase.what,
      expected: testCase.expect,
      outcome: 'failed',
      code,
      pass: code === testCase.expect,
      elapsedMs: Math.round(performance.now() - startedAt),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runAllCases(
  onProgress?: (result: HarnessResult) => void,
): Promise<HarnessResult[]> {
  const results: HarnessResult[] = [];

  for (const testCase of HARNESS_CASES) {
    const result = await runCase(testCase);
    results.push(result);
    onProgress?.(result);
  }

  return results;
}
