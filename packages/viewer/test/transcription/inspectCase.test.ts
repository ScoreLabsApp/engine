/**
 * Prints what the transcriber does with individual eval cases — the reference,
 * the fake recording, the quantized notes and the written bars — for tuning.
 * Skipped unless cases are named:
 *
 *   TRANSCRIPTION_CASES='triplets|jitter|120,eighths|sloppy|80|2' \
 *     npm run eval:transcription:inspect --workspace=@scorelabs/viewer
 *
 * A case is `melody|profile|bpm` with an optional `|seed` (0 = the ratchet's).
 */
import { describe, it } from 'vitest';

import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration } from '../../models/types';
import { quantizePerformance } from '../../src/utils/midiQuantizer';
import { applyTranscriptionToScore } from '../../src/utils/transcribe';
import { evaluateTranscription, readTranscription } from './evaluate';
import { PERFORMANCE_PROFILES, hashSeed, renderPerformance } from './fakePerformance';
import { REFERENCE_MELODIES } from './references';

const CASES = (process.env.TRANSCRIPTION_CASES ?? '').split(',').filter(Boolean);
const beats = (value: number) => value.toFixed(2);

describe.skipIf(CASES.length === 0)('inspect transcription cases', () => {
  it.each(CASES)('%s', (id) => {
    const [melodyId, profileId, bpmText, seedText] = id.split('|');
    const melody = REFERENCE_MELODIES.find((m) => m.id === melodyId);
    const profile = PERFORMANCE_PROFILES.find((p) => p.id === profileId);
    if (!melody || !profile) throw new Error(`Unknown case ${id}`);

    const bpm = Number(bpmText);
    const seed = Number(seedText ?? 0);
    const base = `${melodyId}|${profileId}|${bpmText}`;
    const recording = renderPerformance(
      melody,
      bpm,
      profile,
      hashSeed(seed ? `${base}#${seed}` : base),
    );
    const quarterMs = 60000 / bpm;
    const quantized = quantizePerformance(recording, { quarterMs });
    const measures = Array.from(
      { length: melody.measures },
      () =>
        new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]], { fifths: 0 }),
    );
    const score = new Score(
      'Inspect',
      '',
      { fifths: 0 },
      [new Part('Piano', [new Staff(Clef.Treble, measures)])],
      bpm,
    ).setInitialTimeSignature(melody.timeSignature) as Score;
    const written = applyTranscriptionToScore(
      score,
      { partIndex: 0, staffIndex: 0 },
      recording,
      100,
    );
    const metrics = evaluateTranscription(written, melody);

    console.log(
      [
        `${id}: exact measures ${metrics.measureAccuracy.toFixed(2)}, lag ${quantized.offsetMs.toFixed(0)}ms, ` +
          `tempo ×${quantized.tempoScale.toFixed(3)}, triplet beats [${[...quantized.tripletBeats]}]`,
        ' reference: ' +
          [...melody.notes]
            .sort((a, b) => a.onset - b.onset || a.midi - b.midi)
            .map((n) => `${n.midi}@${beats(n.onset)}/${beats(n.duration)}`)
            .join(' '),
        ' played:    ' +
          recording
            .map(
              (n) =>
                `${n.midi}@${beats(n.startMs / quarterMs)}-${beats(n.endMs / quarterMs)}v${n.velocity}`,
            )
            .join(' '),
        ' quantized: ' +
          quantized.notes
            .map((n) => `${n.midi}@${beats(n.onset)}/${beats(n.duration)}${n.voice ? 'v2' : ''}`)
            .join(' '),
        ' read back: ' +
          readTranscription(written)
            .map((n) => `${n.midi}@${beats(n.onset)}/${beats(n.duration)}`)
            .join(' '),
      ].join('\n'),
    );
  });
});
