/**
 * MIDI-transcription eval: renders every reference melody as a fake keyboard
 * recording at several tempos and with several kinds of human imperfection,
 * transcribes it with `applyTranscriptionToScore`, and scores the result.
 *
 * The scores are ratcheted against `baseline.json`: a case may get better but
 * never worse. After an intentional change, rewrite the baseline with
 *
 *   npm run eval:transcription:update --workspace=@scorelabs/viewer
 *
 * and print the full report with
 *
 *   npm run eval:transcription --workspace=@scorelabs/viewer
 *
 * The ratchet runs one seed per case. The report averages
 * `TRANSCRIPTION_EVAL_SEEDS` seeds (default 3) — a single seed can swing a
 * cell by 20 points — and reports held-out melodies separately: they are not
 * tuned against, so they show whether a change generalises.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration } from '../../models/types';
import { applyTranscriptionToScore } from '../../src/utils/transcribe';
import { TranscriptionMetrics, evaluateTranscription } from './evaluate';
import { PERFORMANCE_PROFILES, hashSeed, renderPerformance } from './fakePerformance';
import { REFERENCE_MELODIES, ReferenceMelody } from './references';

const EVAL_TEMPOS = [40, 60, 80, 100, 120];

const BASELINE_PATH = path.resolve(__dirname, 'baseline.json');
const UPDATE = process.env.TRANSCRIPTION_EVAL_UPDATE === '1';
const REPORT = process.env.TRANSCRIPTION_EVAL_REPORT === '1';
const REPORT_SEEDS = Number(process.env.TRANSCRIPTION_EVAL_SEEDS ?? 3);
/** Optional path to also write the report's numbers as JSON, to diff two runs. */
const SUMMARY_PATH = process.env.TRANSCRIPTION_EVAL_SUMMARY;

/** What the baseline keeps per case: [noteF1, exactNoteF1, measureAccuracy, invalidMeasures, fragments]. */
type BaselineEntry = [number, number, number, number, number];

interface EvalCase {
  id: string;
  melody: ReferenceMelody;
  profileId: string;
  bpm: number;
  seed: number;
  metrics: TranscriptionMetrics;
}

function blankScore(melody: ReferenceMelody, bpm: number): Score {
  const measures = Array.from(
    { length: melody.measures },
    () => new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], { fifths: 0 }),
  );
  const part = new Part('Piano', [new Staff(Clef.Treble, measures)]);
  return new Score('Eval', '', { fifths: 0 }, [part], bpm).setInitialTimeSignature(
    melody.timeSignature,
  ) as Score;
}

function runCase(melody: ReferenceMelody, profileId: string, bpm: number, seed = 0): EvalCase {
  const id = `${melody.id}|${profileId}|${bpm}`;
  const profile = PERFORMANCE_PROFILES.find((p) => p.id === profileId);
  if (!profile) throw new Error(`Unknown profile ${profileId}`);

  const recording = renderPerformance(
    melody,
    bpm,
    profile,
    hashSeed(seed === 0 ? id : `${id}#${seed}`),
  );
  const score = blankScore(melody, bpm);
  const transcribed = applyTranscriptionToScore(
    score,
    { partIndex: 0, staffIndex: 0 },
    recording,
    100,
  );
  return { id, melody, profileId, bpm, seed, metrics: evaluateTranscription(transcribed, melody) };
}

const round = (value: number) => Math.round(value * 1000) / 1000;

function toEntry(metrics: TranscriptionMetrics): BaselineEntry {
  return [
    round(metrics.noteF1),
    round(metrics.exactNoteF1),
    round(metrics.measureAccuracy),
    metrics.invalidMeasures,
    metrics.fragments,
  ];
}

function writeBaseline(cases: EvalCase[]): void {
  const lines = cases.map(
    (c) => `  ${JSON.stringify(c.id)}: ${JSON.stringify(toEntry(c.metrics))}`,
  );
  writeFileSync(BASELINE_PATH, `{\n${lines.join(',\n')}\n}\n`);
}

function readBaseline(): Record<string, BaselineEntry> {
  if (!existsSync(BASELINE_PATH)) return {};
  return JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as Record<string, BaselineEntry>;
}

const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
const pct = (value: number) => `${Math.round(value * 100)}%`.padStart(5);

function overall(cases: EvalCase[]) {
  const all = cases.map((c) => c.metrics);
  return {
    noteF1: mean(all.map((m) => m.noteF1)),
    exactNoteF1: mean(all.map((m) => m.exactNoteF1)),
    exactMeasures: mean(all.map((m) => m.measureAccuracy)),
    invalidCases: all.filter((m) => m.invalidMeasures > 0).length,
    fragments: all.reduce((sum, m) => sum + m.fragments, 0),
    spuriousTuplets: all.reduce((sum, m) => sum + m.spuriousTuplets, 0),
    cases: all.length,
  };
}

function overallLine(label: string, cases: EvalCase[]): string {
  const o = overall(cases);
  return (
    `${label}: note F1 ${pct(o.noteF1)}, exact-note F1 ${pct(o.exactNoteF1)}, ` +
    `exact measures ${pct(o.exactMeasures)}, cases with invalid measures ${o.invalidCases}/${o.cases}, ` +
    `fragments ${o.fragments}, spurious tuplets ${o.spuriousTuplets}`
  );
}

function printReport(cases: EvalCase[]): void {
  const lines: string[] = [];
  const pad = (text: string, width: number) => text.padEnd(width);
  const exact = (subset: EvalCase[]) => pct(mean(subset.map((c) => c.metrics.measureAccuracy)));
  const seeds = Math.max(...cases.map((c) => c.seed)) + 1;
  const tuning = cases.filter((c) => !c.melody.holdout);
  const holdout = cases.filter((c) => c.melody.holdout);

  lines.push('', `MIDI transcription eval — exact measures, mean over ${seeds} seed(s)`, '');
  lines.push(
    pad('profile', 16) +
      EVAL_TEMPOS.map((bpm) => pad(`${bpm}bpm`, 8)).join('') +
      pad('tuning', 9) +
      'held-out',
  );

  for (const profile of PERFORMANCE_PROFILES) {
    const of = (subset: EvalCase[]) => subset.filter((c) => c.profileId === profile.id);
    lines.push(
      pad(profile.id, 16) +
        EVAL_TEMPOS.map((bpm) => pad(exact(of(tuning).filter((c) => c.bpm === bpm)), 8)).join('') +
        pad(exact(of(tuning)), 9) +
        exact(of(holdout)),
    );
  }

  lines.push('', 'Exact measures by melody (mean over tempos and seeds)', '');
  lines.push(
    pad('melody', 24) + PERFORMANCE_PROFILES.map((p) => pad(p.id.slice(0, 6), 7)).join(''),
  );

  for (const melody of REFERENCE_MELODIES) {
    if (melody.holdout) continue;
    lines.push(
      pad(melody.id, 24) +
        PERFORMANCE_PROFILES.map((profile) =>
          pad(exact(cases.filter((c) => c.melody === melody && c.profileId === profile.id)), 7),
        ).join(''),
    );
  }

  lines.push('', overallLine('Tuning  ', tuning), overallLine('Held-out', holdout), '');

  const cleanMisses = cases.filter(
    (c) => c.profileId === 'clean' && c.seed === 0 && c.metrics.measureAccuracy < 1,
  );

  if (cleanMisses.length) {
    lines.push(`Clean performances not transcribed exactly (${cleanMisses.length}):`);
    lines.push(...cleanMisses.map((c) => `  ${c.id}`), '');
  }
  console.log(lines.join('\n'));

  if (SUMMARY_PATH) {
    const byProfile = Object.fromEntries(
      PERFORMANCE_PROFILES.map((p) => [
        p.id,
        {
          tuning: overall(tuning.filter((c) => c.profileId === p.id)),
          holdout: overall(holdout.filter((c) => c.profileId === p.id)),
        },
      ]),
    );
    writeFileSync(
      SUMMARY_PATH,
      JSON.stringify({ tuning: overall(tuning), holdout: overall(holdout), byProfile }, null, 2),
    );
  }
}

describe('MIDI transcription eval', () => {
  let cases: EvalCase[] = [];

  beforeAll(() => {
    cases = REFERENCE_MELODIES.flatMap((melody) =>
      PERFORMANCE_PROFILES.flatMap((profile) =>
        EVAL_TEMPOS.map((bpm) => runCase(melody, profile.id, bpm)),
      ),
    );
    if (UPDATE) writeBaseline(cases);

    if (REPORT || UPDATE) {
      const extraSeeds = REPORT
        ? REFERENCE_MELODIES.flatMap((melody) =>
            PERFORMANCE_PROFILES.flatMap((profile) =>
              EVAL_TEMPOS.flatMap((bpm) =>
                Array.from({ length: Math.max(0, REPORT_SEEDS - 1) }, (_, k) =>
                  runCase(melody, profile.id, bpm, k + 1),
                ),
              ),
            ),
          )
        : [];
      printReport([...cases, ...extraSeeds]);
    }
  }, 600_000);

  it('does not regress any case below the baseline', () => {
    const baseline = readBaseline();
    const regressions: string[] = [];
    const improvements: string[] = [];
    const missing: string[] = [];
    const names = ['note F1', 'exact-note F1', 'exact measures', 'invalid measures', 'fragments'];

    for (const c of cases) {
      const before = baseline[c.id];

      if (!before) {
        missing.push(c.id);
        continue;
      }

      const now = toEntry(c.metrics);

      now.forEach((value, i) => {
        // The first three are "higher is better", the last two "lower is better".
        const delta = i < 3 ? value - before[i] : before[i] - value;
        const change = `${c.id}: ${names[i]} ${before[i]} → ${value}`;
        if (delta < -1e-9) regressions.push(change);
        else if (delta > 1e-9) improvements.push(change);
      });
    }

    if (improvements.length && !UPDATE) {
      console.log(
        `${improvements.length} transcription metrics improved — run eval:transcription:update to lock them in:\n  ` +
          improvements.slice(0, 40).join('\n  '),
      );
    }

    expect(missing, 'cases missing from baseline.json — run eval:transcription:update').toEqual([]);
    expect(regressions).toEqual([]);
  });
});
