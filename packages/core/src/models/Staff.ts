import { Tuning } from '../types/Tuning.js';
import { Measure, MeasureJSON } from './Measure.js';
import { Note } from './Note.js';
import { Pitch } from './Pitch.js';
import { resolveTuning } from './TabPosition.js';
import { Clef, Duration } from './types.js';

/** Stable staff identity. Crypto where available, with a plain fallback for older hosts. */
function newStaffId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ?? `staff-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/**
 * Represents a single staff (one set of 5 lines with a clef).
 */
export class Staff {
  constructor(
    public readonly clef: Clef,
    public readonly measures: Measure[],
    public readonly lineCount: number = 5,
    public readonly tuning?: Pitch[],
    /** Capo position in frets; 0 or undefined means no capo. */
    public readonly capo?: number,
    /** Stable identity, so a mirror can point at this staff across edits. */
    public readonly id: string = newStaffId(),
    /**
     * When set, this staff owns no music of its own: it draws the staff with this id, in
     * the same part, using its own clef, line count and tuning. That is how a guitar part
     * shows notation and tablature of the same notes — the notes are stored once.
     */
    public readonly mirror?: string,
    /**
     * How large this staff is drawn, relative to the score's own staff size.
     *
     * 1 is the score's size and is what almost every staff has. A smaller value engraves the
     * whole staff — lines, notes, stems, beams, clef and all — at that fraction, which is what
     * a cue staff, an ossia and the small staff of a reduction are. Only the staff shrinks;
     * the page, its margins and the distance to the next staff are the score's business and
     * stay in the score's own unit.
     */
    public readonly sizeScale?: number,
  ) {}

  /**
   * This staff with some fields replaced.
   *
   * The constructor is positional and has eight parameters, which is a shape that loses
   * fields: every `withX` below used to re-list all of them, and `withCapo` listed five —
   * quietly giving the staff a new identity and dropping its mirror link every time a capo
   * was set. One place to add a field, and no way to forget one.
   */
  private copyWith(overrides: Partial<StaffFields>): Staff {
    return new Staff(
      overrides.clef ?? this.clef,
      overrides.measures ?? this.measures,
      overrides.lineCount ?? this.lineCount,
      'tuning' in overrides ? overrides.tuning : this.tuning,
      'capo' in overrides ? overrides.capo : this.capo,
      overrides.id ?? this.id,
      'mirror' in overrides ? overrides.mirror : this.mirror,
      'sizeScale' in overrides ? overrides.sizeScale : this.sizeScale,
    );
  }

  /** True when this staff is a view of another staff's music rather than its own. */
  get isMirror(): boolean {
    return this.mirror !== undefined;
  }

  /** A tablature view of this staff, sharing its music. */
  asMirror(clef: Clef, lineCount: number, tuning?: Pitch[], capo?: number): Staff {
    return new Staff(clef, [], lineCount, tuning, capo, undefined, this.id, this.sizeScale);
  }

  /** Adopt another staff's measures, for drawing a mirror. */
  withMirroredMeasures(measures: Measure[]): Staff {
    return this.copyWith({ measures });
  }

  /** True when this staff is drawn as tablature. */
  get isTab(): boolean {
    return this.clef === Clef.Tab;
  }

  /**
   * The staff's tuning as a resolved {@link Tuning}, falling back to the standard tuning
   * for its string count when the score never specified one.
   */
  getTuning(): Tuning {
    return resolveTuning(this.tuning, this.lineCount);
  }

  getMeasureCount(): number {
    return this.measures.length;
  }

  static fromJSON(data: StaffJSON): Staff {
    const measures = data.measures.map((m) => Measure.fromJSON(m));
    const tuning = data.tuning?.map((t) => new Pitch(t.midiNumber));
    return new Staff(
      data.clef as Clef,
      measures,
      data.lineCount ?? 5,
      tuning,
      data.capo,
      data.id,
      data.mirror,
      data.sizeScale,
    );
  }

  /**
   * Transpose the music. A tablature staff keeps its tuning and moves its fret numbers —
   * transposing a song means playing it elsewhere on the neck, not detuning the guitar.
   */
  transpose(semitones: number, diatonicSteps?: number): Staff {
    const transposed = this.copyWith({
      measures: this.measures.map((m) => m.transpose(semitones, diatonicSteps)),
    });
    return this.isTab ? transposed.withSyncedTabPositions() : transposed;
  }

  /**
   * Re-derive every fret number from the sounding pitches. Call this after any edit that
   * changes pitch on a tablature staff, so what is drawn and what is heard stay the same
   * fact. Notes that fall outside the instrument's range lose their position rather than
   * showing a fret that cannot be played.
   */
  withSyncedTabPositions(onlyMissing: boolean = false): Staff {
    const tuning = this.getTuning();
    const capo = this.capo ?? 0;

    const measures = this.measures.map((measure) => {
      let preferredFret: number | undefined;
      const voices = measure.voices.map((voice) =>
        voice.map((noteSet) => {
          if (noteSet.notes.every((n) => n.isRest)) return noteSet;
          const next = noteSet.withTabFromPitch(tuning, capo, preferredFret, onlyMissing);
          preferredFret = next.lowestFret ?? preferredFret;
          return next;
        }),
      );
      return measure.withVoices(voices);
    });

    return this.copyWith({ measures });
  }

  replaceNote(
    measureIndex: number,
    noteIndex: number,
    newNote: Note,
    voiceIndex: number = 0,
  ): Staff {
    if (measureIndex < 0 || measureIndex >= this.measures.length) return this;
    const newMeasures = [...this.measures];
    newMeasures[measureIndex] = newMeasures[measureIndex].replaceNote(
      noteIndex,
      newNote,
      voiceIndex,
    );
    return this.copyWith({ measures: newMeasures });
  }

  replaceMeasure(measureIndex: number, newMeasure: Measure): Staff {
    if (measureIndex < 0 || measureIndex >= this.measures.length) return this;
    const newMeasures = [...this.measures];
    newMeasures[measureIndex] = newMeasure;
    return this.copyWith({ measures: newMeasures });
  }

  deleteNote(
    measureIndex: number,
    noteIndex: number,
    voiceIndex: number = 0,
    pitchIndex?: number,
  ): Staff {
    if (measureIndex < 0 || measureIndex >= this.measures.length) return this;
    const newMeasures = [...this.measures];
    newMeasures[measureIndex] = newMeasures[measureIndex].deleteNote(
      noteIndex,
      voiceIndex,
      pitchIndex,
    );
    return this.copyWith({ measures: newMeasures });
  }

  changeNoteDuration(
    measureIndex: number,
    noteIndex: number,
    newDuration: Duration,
    dotCount: number = 0,
    voiceIndex: number = 0,
  ): Staff {
    if (measureIndex < 0 || measureIndex >= this.measures.length) return this;
    const newMeasures = [...this.measures];
    newMeasures[measureIndex] = newMeasures[measureIndex].changeNoteDuration(
      noteIndex,
      newDuration,
      dotCount,
      voiceIndex,
    );
    return this.copyWith({ measures: newMeasures });
  }

  toJSON(): StaffJSON {
    return {
      clef: this.clef,
      // A mirror is a view of another staff, so its measures are never written: the music
      // is stored once, on the staff that owns it.
      measures: this.mirror ? [] : this.measures.map((m) => m.toJSON()),
      lineCount: this.lineCount,
      tuning: this.tuning?.map((p) => ({ midiNumber: p.midiNumber })),
      capo: this.capo,
      id: this.id,
      mirror: this.mirror,
      sizeScale: this.sizeScale,
    };
  }

  /**
   * This staff drawn at a fraction of the score's staff size.
   *
   * `undefined` or 1 is the score's own size. A cue staff is about 0.75 and an ossia about
   * 0.65 (Gould p. 493); anything smaller stops being readable at a normal staff size.
   */
  withSizeScale(sizeScale: number | undefined): Staff {
    return this.copyWith({ sizeScale: sizeScale === 1 ? undefined : sizeScale });
  }

  withClef(clef: Clef): Staff {
    return this.copyWith({ clef });
  }

  withLineCount(lineCount: number): Staff {
    return this.copyWith({ lineCount });
  }

  withTuning(tuning: Pitch[] | Tuning): Staff {
    const pitches = Array.isArray(tuning)
      ? tuning
      : tuning.strings.map((midiNumber) => new Pitch(midiNumber));
    return this.copyWith({ tuning: pitches });
  }

  withCapo(capo: number | undefined): Staff {
    return this.copyWith({ capo: capo || undefined });
  }

  withMeasures(measures: Measure[]): Staff {
    return this.copyWith({ measures });
  }

  addMeasure(index: number, measure: Measure): Staff {
    const newMeasures = [...this.measures];
    const insertIndex = Math.min(Math.max(0, index), newMeasures.length);
    newMeasures.splice(insertIndex, 0, measure);
    return this.copyWith({ measures: newMeasures });
  }

  deleteMeasure(index: number): Staff {
    if (index < 0 || index >= this.measures.length) return this;
    const newMeasures = [...this.measures];
    newMeasures.splice(index, 1);
    return this.copyWith({ measures: newMeasures });
  }
}

export interface StaffJSON {
  clef: string;
  measures: MeasureJSON[];
  lineCount?: number;
  tuning?: { midiNumber: number }[];
  capo?: number;
  id?: string;
  mirror?: string;
  sizeScale?: number;
}

/** The constructor's parameters, by name, for {@link Staff.copyWith}. */
interface StaffFields {
  clef: Clef;
  measures: Measure[];
  lineCount: number;
  tuning?: Pitch[];
  capo?: number;
  id: string;
  mirror?: string;
  sizeScale?: number;
}
