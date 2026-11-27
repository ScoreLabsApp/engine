import { Duration, Note, NoteSet, Pitch, Score } from '@scorelabs/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { HarmonizeError, HarmonyService } from '../../src/services/HarmonyService';
import {
  emptyMeasure,
  extremeRangeScore,
  fullSATBScore,
  highMelodyScore,
  partialAltoWithLyricsScore,
  pickupMelodyScore,
  quarterMeasure,
  repeatedNoteAltoScore,
  singleMelodyScore,
} from '../fixtures/melodies';

/** Test-controlled stand-in for Coconet, recording what the service actually sends it. */
const modelState: {
  initFails: boolean;
  infillThrows: boolean;
  infillHangs: boolean;
  lastInput: {
    notes: Array<{ pitch: number; instrument: number }>;
    totalQuantizedSteps: number;
  } | null;
  stepsPerQuarterArg: number | null;
  /** Notes the fake model "generates", added on top of whatever it received. */
  generate: (input: {
    notes: Array<{
      pitch: number;
      instrument: number;
      quantizedStartStep: number;
      quantizedEndStep: number;
    }>;
    totalQuantizedSteps: number;
  }) => Array<{
    pitch: number;
    instrument: number;
    quantizedStartStep: number;
    quantizedEndStep: number;
  }>;
} = {
  initFails: false,
  infillThrows: false,
  infillHangs: false,
  lastInput: null,
  stepsPerQuarterArg: null,
  generate: () => [],
};

vi.mock('@magenta/music', () => ({
  Coconet: class {
    async initialize() {
      if (modelState.initFails) throw new Error('checkpoint unreachable');
    }

    async infill(ns: never) {
      if (modelState.infillThrows) throw new Error('model exploded');
      if (modelState.infillHangs) return new Promise(() => {});
      const input = ns as unknown as Parameters<typeof modelState.generate>[0];
      modelState.lastInput = input;
      return { ...input, notes: [...input.notes, ...modelState.generate(input)] };
    }
  },
  sequences: {
    createQuantizedNoteSequence: (stepsPerQuarter: number) => {
      modelState.stepsPerQuarterArg = stepsPerQuarter;
      return {
        notes: [],
        quantizationInfo: { stepsPerQuarter },
        totalQuantizedSteps: 0,
      };
    },
  },
}));

/** The service caches the loaded model on the class, which would leak between tests. */
const resetModelCache = () => {
  const service = HarmonyService as unknown as { mm: unknown; model: unknown };
  service.mm = null;
  service.model = null;
};

/**
 * Fills voices 1-3 beat by beat with a fixed pitch. Coconet emits per-step notes across the
 * whole sequence, so a single sequence-long note would not exercise the same code paths.
 */
const fillAllVoices =
  (pitches: [number, number, number]) => (input: { totalQuantizedSteps: number }) => {
    const notes: Array<{
      pitch: number;
      instrument: number;
      quantizedStartStep: number;
      quantizedEndStep: number;
    }> = [];

    for (let start = 0; start < input.totalQuantizedSteps; start += 4) {
      for (const instrument of [1, 2, 3]) {
        notes.push({
          pitch: pitches[instrument - 1],
          instrument,
          quantizedStartStep: start,
          quantizedEndStep: Math.min(start + 4, input.totalQuantizedSteps),
        });
      }
    }

    return notes;
  };

const notesOf = (score: Score, partIndex: number, measureIndex = 0): NoteSet[] =>
  score.parts[partIndex].staves[0].measures[measureIndex].notes;

beforeEach(() => {
  modelState.initFails = false;
  modelState.infillThrows = false;
  modelState.infillHangs = false;
  modelState.lastInput = null;
  modelState.stepsPerQuarterArg = null;
  modelState.generate = fillAllVoices([67, 64, 48]);
  resetModelCache();
});

describe('HarmonyService.ensureSATB', () => {
  it('pads a single melody staff out to four voices', () => {
    const result = HarmonyService.ensureSATB(singleMelodyScore());

    expect(result.parts.map((p) => p.name)).toEqual(['Melody', 'Alto', 'Tenor', 'Bass']);
  });

  it('gives the added voices the same number of measures, all rests', () => {
    const source = singleMelodyScore();
    const result = HarmonyService.ensureSATB(source);

    for (const partIndex of [1, 2, 3]) {
      const measures = result.parts[partIndex].staves[0].measures;
      expect(measures).toHaveLength(source.getMeasureCount());
      expect(measures.every((m) => m.notes.every((n) => n.isRest))).toBe(true);
    }
  });

  it('puts the bass voice on a bass clef', () => {
    const result = HarmonyService.ensureSATB(singleMelodyScore());

    expect(result.parts[3].staves[0].clef).toBe('bass');
  });

  it('leaves a score that already has four parts untouched', () => {
    const source = fullSATBScore();

    expect(HarmonyService.ensureSATB(source)).toBe(source);
  });
});

describe('HarmonyService.resolveMeasureRange', () => {
  it('expands a first-measure-only selection to the whole score', () => {
    // Clicking one note in bar 1 means "harmonize this piece", not "harmonize one bar".
    const score = singleMelodyScore(); // 2 measures

    expect(HarmonyService.resolveMeasureRange(score, [0])).toEqual([0, 1]);
  });

  it('expands when several notes are selected but all in the first measure', () => {
    expect(HarmonyService.resolveMeasureRange(singleMelodyScore(), [0, 0, 0])).toEqual([0, 1]);
  });

  it('takes any other single-measure selection literally', () => {
    expect(HarmonyService.resolveMeasureRange(singleMelodyScore(), [1])).toEqual([1, 1]);
  });

  it('keeps a genuine multi-measure selection as-is', () => {
    const score = pickupMelodyScore(); // 2 measures

    expect(HarmonyService.resolveMeasureRange(score, [0, 1])).toEqual([0, 1]);
  });

  it('falls back to the whole score when nothing is selected', () => {
    expect(HarmonyService.resolveMeasureRange(singleMelodyScore(), [])).toEqual([0, 1]);
  });

  it('handles a single-measure score without producing a negative range', () => {
    expect(HarmonyService.resolveMeasureRange(fullSATBScore(), [0])).toEqual([0, 0]);
  });
});

describe('HarmonyService.infill', () => {
  it('harmonizes a lone melody staff without the user adding parts first', async () => {
    const result = await HarmonyService.infill(singleMelodyScore(), 0, 1);

    expect(result.parts).toHaveLength(4);
    for (const partIndex of [1, 2, 3]) {
      expect(notesOf(result, partIndex).some((n) => !n.isRest)).toBe(true);
    }
  });

  it('passes stepsPerQuarter — not the voice count — to createQuantizedNoteSequence', async () => {
    await HarmonyService.infill(singleMelodyScore(), 0, 0);

    expect(modelState.stepsPerQuarterArg).toBe(4);
  });

  describe('pitch range', () => {
    it('transposes a melody above the model ceiling into range before calling it', async () => {
      await HarmonyService.infill(highMelodyScore(), 0, 0);

      const pitches = modelState.lastInput!.notes.map((n) => n.pitch);
      expect(Math.max(...pitches)).toBeLessThanOrEqual(81);
      expect(Math.min(...pitches)).toBeGreaterThanOrEqual(36);
    });

    it('shifts by whole octaves so the music keeps its pitch classes', async () => {
      await HarmonyService.infill(highMelodyScore(), 0, 0);

      // Fixture starts on C6 (84); any shift applied must be a multiple of 12.
      const first = modelState.lastInput!.notes.find((n) => n.instrument === 0)!;
      expect((84 - first.pitch) % 12).toBe(0);
    });

    it('undoes the shift so generated notes land in the original register', async () => {
      modelState.generate = fillAllVoices([79, 76, 60]);
      const result = await HarmonyService.infill(highMelodyScore(), 0, 0);

      // Input was shifted down an octave, so output must be shifted back up by the same amount.
      const alto = notesOf(result, 1).find((n) => !n.isRest)!;
      expect(alto.pitch!.midiNumber).toBe(79 + (84 - modelState.lastInput!.notes[0].pitch));
    });

    it('rejects a selection wider than the model window instead of crashing inside it', async () => {
      await expect(HarmonyService.infill(extremeRangeScore(), 0, 0)).rejects.toMatchObject({
        code: 'range-too-wide',
      });
    });
  });

  describe('failure reporting', () => {
    it('reports a model that will not load', async () => {
      modelState.initFails = true;

      await expect(HarmonyService.infill(singleMelodyScore(), 0, 0)).rejects.toMatchObject({
        code: 'model-unavailable',
      });
    });

    it('reports a model that throws on the input', async () => {
      modelState.infillThrows = true;

      await expect(HarmonyService.infill(singleMelodyScore(), 0, 0)).rejects.toMatchObject({
        code: 'model-failed',
      });
    });

    it('reports an empty selection rather than silently doing nothing', async () => {
      const silent = new Score('Empty', 'Test', { fifths: 0 }, [
        singleMelodyScore().parts[0].withStaves([
          singleMelodyScore().parts[0].staves[0].withMeasures([emptyMeasure()]),
        ]),
      ]);

      await expect(HarmonyService.infill(silent, 0, 0)).rejects.toMatchObject({
        code: 'no-melody',
      });
    });

    it('reports a fully written SATB score as having nothing to fill', async () => {
      await expect(HarmonyService.infill(fullSATBScore(), 0, 0)).rejects.toMatchObject({
        code: 'nothing-to-fill',
      });
    });

    it('gives up on a run that never finishes instead of spinning forever', async () => {
      // Coconet yields through requestAnimationFrame, which is suspended in a hidden tab —
      // a backgrounded run would otherwise hang with the spinner up indefinitely.
      vi.useFakeTimers();
      modelState.infillHangs = true;

      const attempt = HarmonyService.infill(singleMelodyScore(), 0, 0);
      const assertion = expect(attempt).rejects.toMatchObject({ code: 'timed-out' });

      await vi.advanceTimersByTimeAsync(180_000);
      await assertion;

      vi.useRealTimers();
    });

    it('raises HarmonizeError, so callers can map the code to a message', async () => {
      modelState.infillThrows = true;

      await expect(HarmonyService.infill(singleMelodyScore(), 0, 0)).rejects.toBeInstanceOf(
        HarmonizeError,
      );
    });
  });

  describe('notation quality', () => {
    it('ties rather than re-articulates when a duration needs two noteheads', async () => {
      // 5 sixteenths = quarter + sixteenth, which cannot be one notehead.
      modelState.generate = () => [
        { pitch: 67, instrument: 1, quantizedStartStep: 0, quantizedEndStep: 5 },
      ];

      const result = await HarmonyService.infill(singleMelodyScore(), 0, 0);
      const sounded = notesOf(result, 1).filter((n) => !n.isRest);

      expect(sounded.length).toBeGreaterThan(1);
      expect(sounded[0].tie).toBe(true);
      expect(sounded[sounded.length - 1].tie).toBeFalsy();
    });

    it('merges the model’s per-step output into held notes', async () => {
      // Coconet emits one note per 16th step with no onset information, so eight adjacent
      // steps of the same pitch are one held note — not eight sixteenths.
      modelState.generate = () =>
        Array.from({ length: 8 }, (_, step) => ({
          pitch: 67,
          instrument: 1,
          quantizedStartStep: step,
          quantizedEndStep: step + 1,
        }));

      const result = await HarmonyService.infill(singleMelodyScore(), 0, 0);
      const sounded = notesOf(result, 1).filter((n) => !n.isRest && n.pitch?.midiNumber === 67);

      expect(sounded).toHaveLength(1);
      expect(sounded[0].getDurationValue()).toBe(2); // a half note
    });

    it('keeps notes the score already had from merging with their neighbours', async () => {
      // Real onsets exist in written music, so two repeated quarters must stay two notes.
      modelState.generate = fillAllVoices([65, 62, 47]);

      const repeated = repeatedNoteAltoScore();
      const result = await HarmonyService.infill(repeated, 0, 0);
      const sounded = notesOf(result, 1).filter((n) => !n.isRest && n.pitch?.midiNumber === 67);

      expect(sounded).toHaveLength(2);
    });

    it('preserves lyrics already written into an inner voice', async () => {
      modelState.generate = fillAllVoices([65, 62, 47]);

      const result = await HarmonyService.infill(partialAltoWithLyricsScore(), 0, 0);
      const altoLyrics = notesOf(result, 1)
        .map((n) => n.notes[0].lyric?.text)
        .filter(Boolean);

      expect(altoLyrics).toContain('Ky');
    });

    it('does not overwrite notes an inner voice already has', async () => {
      modelState.generate = fillAllVoices([65, 62, 47]);

      const result = await HarmonyService.infill(partialAltoWithLyricsScore(), 0, 0);
      const alto = notesOf(result, 1).filter((n) => !n.isRest);

      // The written half note on G4 must survive; only the empty half gets filled.
      expect(alto[0].pitch!.midiNumber).toBe(67);
    });
  });

  describe('pickup measures', () => {
    it('measures an anacrusis by its content, not its time signature', async () => {
      await HarmonyService.infill(pickupMelodyScore(), 0, 1);

      // 1 beat of pickup + 4 beats = 5 quarters = 20 sixteenth steps.
      expect(modelState.lastInput!.totalQuantizedSteps).toBe(20);
    });

    it('keeps later measures aligned after an anacrusis', async () => {
      await HarmonyService.infill(pickupMelodyScore(), 0, 1);

      // The second measure's first note starts right after the 4-step pickup.
      const melodyNotes = modelState
        .lastInput!.notes.filter((n) => n.instrument === 0)
        .map((n) => (n as unknown as { quantizedStartStep: number }).quantizedStartStep);

      expect(melodyNotes).toContain(4);
    });
  });

  it('leaves the melody part untouched', async () => {
    const source = singleMelodyScore();
    const result = await HarmonyService.infill(source, 0, 1);

    expect(notesOf(result, 0).map((n) => n.pitch?.midiNumber)).toEqual(
      notesOf(source, 0).map((n) => n.pitch?.midiNumber),
    );
  });

  it('only writes into the measures that were selected', async () => {
    const source = singleMelodyScore();
    const result = await HarmonyService.infill(source, 1, 1);

    expect(notesOf(result, 1, 0).every((n) => n.isRest)).toBe(true);
    expect(notesOf(result, 1, 1).some((n) => !n.isRest)).toBe(true);
  });
});

describe('fixtures', () => {
  it('builds a quarter-note measure from midi numbers', () => {
    const measure = quarterMeasure([60, null]);

    expect(measure.notes[0].pitch!.midiNumber).toBe(60);
    expect(measure.notes[1].isRest).toBe(true);
    expect(measure.notes[0].getDurationValue()).toBe(
      new NoteSet([new Note(Duration.Quarter, new Pitch(60))]).getDurationValue(),
    );
  });
});
