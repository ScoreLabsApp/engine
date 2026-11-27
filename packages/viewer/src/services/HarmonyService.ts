import type * as MM from '@magenta/music';

import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import {
  Clef,
  Duration,
  InstrumentPreset,
  PRESET_INSTRUMENTS,
  decomposeDuration,
} from '../../models/types';

/** Why a harmonization attempt could not produce notes. Maps 1:1 onto a user-facing message. */
export type HarmonizeFailureCode =
  | 'model-unavailable'
  | 'no-melody'
  | 'range-too-wide'
  | 'model-failed'
  | 'timed-out'
  | 'nothing-to-fill';

export class HarmonizeError extends Error {
  constructor(
    public readonly code: HarmonizeFailureCode,
    message: string,
  ) {
    super(message);
    this.name = 'HarmonizeError';
  }
}

/**
 * Coconet's pianoroll is fixed at 4 voices × 46 pitches starting at MIDI 36, and its
 * `sequenceToPianoroll` indexes `pianoroll[step][pitch - 36][voice]` with no bounds check —
 * anything outside the window throws deep inside the model. We transpose into the window
 * before calling it and undo the shift on the way out.
 */
const MODEL_VOICES = 4;
const MODEL_MIN_PITCH = 36; // C2
const MODEL_PITCH_COUNT = 46;
const MODEL_MAX_PITCH = MODEL_MIN_PITCH + MODEL_PITCH_COUNT - 1; // A5
const STEPS_PER_QUARTER = 4;
/** Generous enough for a slow machine on a long selection, short enough to not look frozen. */
const HARMONIZE_TIMEOUT_MS = 180_000;

/** Voices Coconet expects, in model order (0=Soprano … 3=Bass). */
const SATB_VOICES = [
  { preset: InstrumentPreset.Soprano, name: 'Soprano' },
  { preset: InstrumentPreset.Alto, name: 'Alto' },
  { preset: InstrumentPreset.Tenor, name: 'Tenor' },
  { preset: InstrumentPreset.BassVoice, name: 'Bass' },
];

/** One 16th-note step of a rebuilt voice. */
type Slot = {
  midi: number;
  /** The NoteSet this step came from, when it already existed — carries lyrics, articulations, chord tones. */
  origin: NoteSet | null;
  /** True on the first step of a note, so repeated pitches don't merge into one long note. */
  onset: boolean;
};

// Imported dynamically — @magenta/music bundles its own copy of Tone.js, so loading it
// eagerly would double up Tone.js on every page even when AI harmonization is never used.
export class HarmonyService {
  private static mm: typeof MM | null = null;
  private static model: MM.Coconet | null = null;
  private static MODEL_URL =
    'https://storage.googleapis.com/magentadata/js/checkpoints/coconet/bach';

  private static async init() {
    if (!this.mm) {
      this.mm = await import('@magenta/music');
    }
    if (!this.model) {
      this.model = new this.mm.Coconet(this.MODEL_URL);
      await this.model.initialize();
    }
  }

  /**
   * Coconet's Gibbs sampler awaits `tf.nextFrame()` three times per iteration, and
   * requestAnimationFrame does not fire in a hidden tab — so switching tabs mid-run suspends
   * it indefinitely. Without this the spinner would stay up forever with nothing to report.
   */
  private static withTimeout<T>(work: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(
          new HarmonizeError('timed-out', 'Harmonization did not finish within the time limit.'),
        );
      }, HARMONIZE_TIMEOUT_MS);

      work.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        },
      );
    });
  }

  /**
   * Turns the measures a selection touches into the range to harmonize.
   *
   * Selecting only the opening measure means "harmonize this piece" — one harmonized measure
   * followed by an empty score is never what someone wants from a single click. Selecting any
   * other single measure is taken literally, so a targeted fix-up stays possible.
   */
  static resolveMeasureRange(score: Score, measureIndices: number[]): [number, number] {
    const lastMeasure = Math.max(0, score.getMeasureCount() - 1);

    if (measureIndices.length === 0) return [0, lastMeasure];

    const min = Math.min(...measureIndices);
    const max = Math.max(...measureIndices);

    if (min === 0 && max === 0) return [0, lastMeasure];

    return [min, max];
  }

  /**
   * Pads a score out to the four voices Coconet needs, so a single melody staff can be
   * harmonized without the user hand-adding Alto/Tenor/Bass first. Added staves are all
   * rests, which the model reads as "fill this in".
   */
  static ensureSATB(score: Score): Score {
    if (score.parts.length >= MODEL_VOICES) return score;

    const measureCount = score.getMeasureCount();
    let result = score;

    for (let voice = score.parts.length; voice < MODEL_VOICES; voice++) {
      const { preset, name } = SATB_VOICES[voice];
      const instrument = PRESET_INSTRUMENTS[preset];
      const clef = instrument.preferredClefs?.[0] ?? Clef.Treble;

      const measures = Array.from({ length: measureCount }, (_, mIdx) => {
        const reference = score.parts[0]?.staves[0]?.measures[mIdx];
        return new Measure(
          [[new NoteSet([new Note(Duration.Whole, undefined, true)])]],
          reference?.keySignature,
        );
      });

      result = result.addPart(new Part(name, [new Staff(clef, measures)], undefined, instrument));
    }

    return result;
  }

  /**
   * Steps in a measure. Pickup (anacrusis) measures are shorter than their time signature
   * claims; using the nominal length there would shift every later measure out of alignment.
   */
  private static measureSteps(score: Score, mIdx: number): number {
    const timeSignature = score.measureMetadata[mIdx]?.timeSignature;
    const beats = timeSignature?.beats || 4;
    const beatType = timeSignature?.beatType || 4;
    const nominal = Math.max(1, Math.round(beats * (4 / beatType) * STEPS_PER_QUARTER));

    const measure = score.parts[0]?.staves[0]?.measures[mIdx];

    // The layout engine treats measureMetadata as authoritative; Measure carries its own flag
    // for scores built directly. Either marking it is enough.
    if (measure && (score.measureMetadata[mIdx]?.isPickup || measure.isPickup)) {
      const actual = measure.notes.reduce((sum, n) => sum + n.getDurationValue(), 0);
      const steps = Math.round(actual * STEPS_PER_QUARTER);
      if (steps > 0) return Math.min(steps, nominal);
    }

    return nominal;
  }

  /**
   * How far to transpose so every input pitch lands inside Coconet's window. Octave-sized
   * shifts keep the harmony valid; anything wider than the window can't be represented.
   */
  private static pitchShiftFor(pitches: number[]): number {
    if (pitches.length === 0) return 0;

    const min = Math.min(...pitches);
    const max = Math.max(...pitches);

    if (max - min >= MODEL_PITCH_COUNT) {
      throw new HarmonizeError(
        'range-too-wide',
        `Selection spans ${max - min + 1} semitones; the model handles at most ${MODEL_PITCH_COUNT}.`,
      );
    }

    let shift = 0;
    while (min + shift < MODEL_MIN_PITCH) shift += 12;
    while (max + shift > MODEL_MAX_PITCH) shift -= 12;

    if (min + shift < MODEL_MIN_PITCH || max + shift > MODEL_MAX_PITCH) {
      throw new HarmonizeError(
        'range-too-wide',
        'Selection cannot be transposed into the range the model supports.',
      );
    }

    return shift;
  }

  /**
   * Infills harmony for a range of measures, generating Alto/Tenor/Bass under the melody in
   * part 0. Existing notes are kept — only gaps are filled.
   */
  static async infill(score: Score, startMeasure: number, endMeasure: number): Promise<Score> {
    const prepared = this.ensureSATB(score);

    const actualStart = isNaN(startMeasure) ? 0 : Math.max(0, startMeasure);
    const actualEnd = isNaN(endMeasure) ? 0 : Math.min(prepared.getMeasureCount() - 1, endMeasure);

    if (actualStart > actualEnd) {
      throw new HarmonizeError('no-melody', 'Invalid measure range.');
    }

    // Gather input pitches first, so an out-of-range melody fails cleanly instead of
    // throwing from inside the model.
    const inputPitches: number[] = [];

    for (let mIdx = 0; mIdx <= actualEnd; mIdx++) {
      for (let pIdx = 0; pIdx < MODEL_VOICES; pIdx++) {
        const measure = prepared.parts[pIdx]?.staves[0]?.measures[mIdx];
        if (!measure) continue;

        measure.notes.forEach((noteSet) => {
          if (!noteSet.isRest && noteSet.pitch) inputPitches.push(noteSet.pitch.midiNumber);
        });
      }
    }

    if (inputPitches.length === 0) {
      throw new HarmonizeError('no-melody', 'There are no notes to harmonize.');
    }

    const shift = this.pitchShiftFor(inputPitches);

    try {
      await this.init();
    } catch (err) {
      console.error('Coconet model failed to load:', err);
      throw new HarmonizeError('model-unavailable', 'The harmonization model could not be loaded.');
    }

    const ns = this.mm!.sequences.createQuantizedNoteSequence(STEPS_PER_QUARTER);
    // Explicitly initialize notes array to prevent "setting '0' on undefined" errors in Magenta
    ns.notes = [];
    ns.quantizationInfo = { stepsPerQuarter: STEPS_PER_QUARTER };

    let totalSteps = 0;

    for (let mIdx = 0; mIdx <= actualEnd; mIdx++) {
      totalSteps += this.measureSteps(prepared, mIdx);
    }
    ns.totalQuantizedSteps = Math.max(1, totalSteps);

    let currentMeasureStartStep = 0;

    for (let mIdx = 0; mIdx <= actualEnd; mIdx++) {
      const measureSteps = this.measureSteps(prepared, mIdx);

      for (let pIdx = 0; pIdx < MODEL_VOICES; pIdx++) {
        const measure = prepared.parts[pIdx]?.staves[0]?.measures[mIdx];
        if (!measure) continue;

        let stepInMeasure = 0;

        measure.notes.forEach((noteSet) => {
          const durSteps = Math.round(noteSet.getDurationValue() * STEPS_PER_QUARTER);

          // Clamp to the measure — an overfull measure would otherwise push notes past
          // totalQuantizedSteps, which Magenta rejects outright.
          const start = stepInMeasure;
          const end = Math.min(stepInMeasure + durSteps, measureSteps);

          if (!noteSet.isRest && noteSet.pitch && start < measureSteps && end > start) {
            ns.notes!.push({
              pitch: noteSet.pitch.midiNumber + shift,
              instrument: pIdx,
              program: 0,
              quantizedStartStep: currentMeasureStartStep + start,
              quantizedEndStep: currentMeasureStartStep + end,
            } as MM.NoteSequence.INote);
          }

          stepInMeasure += durSteps;
        });
      }

      currentMeasureStartStep += measureSteps;
    }

    let outputNs: MM.INoteSequence;

    try {
      outputNs = await this.withTimeout(this.model!.infill(ns));
    } catch (err) {
      if (err instanceof HarmonizeError) throw err;
      console.error('Magenta Coconet infill failed internally:', err);
      throw new HarmonizeError('model-failed', 'The harmonization model failed on this input.');
    }

    if (!outputNs?.notes?.length) {
      throw new HarmonizeError('model-failed', 'The harmonization model returned no notes.');
    }

    let updatedScore = prepared;
    let filledSteps = 0;
    currentMeasureStartStep = 0;

    for (let mIdx = 0; mIdx <= actualEnd; mIdx++) {
      const measureSteps = this.measureSteps(prepared, mIdx);

      if (mIdx >= actualStart) {
        for (let pIdx = 1; pIdx < MODEL_VOICES; pIdx++) {
          const currentMeasure = prepared.parts[pIdx]?.staves[0]?.measures[mIdx];
          if (!currentMeasure) continue;

          const timeline: Array<Slot | null> = new Array(measureSteps).fill(null);

          // Existing notes win over model output, and carry their own NoteSet forward so
          // lyrics/articulations/chord tones survive the rebuild.
          let stepInMeasure = 0;
          currentMeasure.notes.forEach((noteSet) => {
            const durSteps = Math.round(noteSet.getDurationValue() * STEPS_PER_QUARTER);

            if (!noteSet.isRest && noteSet.pitch) {
              for (let s = 0; s < durSteps && stepInMeasure + s < measureSteps; s++) {
                timeline[stepInMeasure + s] = {
                  midi: noteSet.pitch.midiNumber,
                  origin: noteSet,
                  onset: s === 0,
                };
              }
            }

            stepInMeasure += durSteps;
          });

          const measureNotes = (outputNs.notes || [])
            .filter(
              (n) =>
                n.instrument === pIdx &&
                n.quantizedStartStep! >= currentMeasureStartStep &&
                n.quantizedStartStep! < currentMeasureStartStep + measureSteps,
            )
            .sort((a, b) => (a.quantizedStartStep! || 0) - (b.quantizedStartStep! || 0));

          for (const modelNote of measureNotes) {
            if (modelNote.pitch === undefined || modelNote.pitch === null) continue;

            const start = Math.max(
              0,
              (modelNote.quantizedStartStep || 0) - currentMeasureStartStep,
            );
            const end = Math.min(
              measureSteps,
              (modelNote.quantizedEndStep || 0) - currentMeasureStartStep,
            );

            for (let s = start; s < end; s++) {
              if (timeline[s] !== null) continue;
              // Coconet emits one note per 16th step and has no notion of onsets, so adjacent
              // steps of the same pitch are a held note, never a repeat. Marking them as onsets
              // would turn every harmony line into a stream of 16ths.
              timeline[s] = { midi: modelNote.pitch - shift, origin: null, onset: false };
              filledSteps++;
            }
          }

          const voiceNotes = this.timelineToNoteSets(timeline);
          const newVoices = [...currentMeasure.voices];
          newVoices[0] = voiceNotes;
          updatedScore = updatedScore.replaceMeasure(
            pIdx,
            0,
            mIdx,
            currentMeasure.withVoices(newVoices),
            true, // autoBeam
          );
        }
      }

      currentMeasureStartStep += measureSteps;
    }

    if (filledSteps === 0) {
      throw new HarmonizeError(
        'nothing-to-fill',
        'Every voice in the selection already has notes.',
      );
    }

    return updatedScore;
  }

  /**
   * Collapses a step timeline into notes, tying rather than re-articulating when a duration
   * needs more than one notehead.
   */
  private static timelineToNoteSets(timeline: Array<Slot | null>): NoteSet[] {
    const result: NoteSet[] = [];
    let idx = 0;

    while (idx < timeline.length) {
      const slot = timeline[idx];
      let end = idx + 1;

      while (end < timeline.length) {
        const next = timeline[end];

        if (slot === null) {
          if (next !== null) break;
        } else if (next === null || next.midi !== slot.midi || next.onset) {
          break;
        }
        end++;
      }

      const steps = end - idx;
      const durationParts = decomposeDuration(steps / STEPS_PER_QUARTER);

      if (slot === null) {
        for (const part of durationParts) {
          result.push(new NoteSet([new Note(part.duration, undefined, true, part.dotCount)]));
        }
      } else {
        const base = slot.origin ?? new NoteSet([new Note(Duration.Quarter, new Pitch(slot.midi))]);

        // A single notehead of exactly the original length can be reused untouched.
        if (
          slot.origin &&
          durationParts.length === 1 &&
          Math.round(slot.origin.getDurationValue() * STEPS_PER_QUARTER) === steps
        ) {
          result.push(slot.origin);
        } else {
          durationParts.forEach((part, i) => {
            const isLast = i === durationParts.length - 1;
            const tie = isLast ? !!slot.origin?.tie : true;
            result.push(base.withDuration(part.duration, part.dotCount).withTie(tie));
          });
        }
      }

      idx = end;
    }

    return result;
  }
}
