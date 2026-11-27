import { Instrument, PRESET_INSTRUMENTS } from './Instrument.js';
import { Measure } from './Measure.js';
import { Note } from './Note.js';
import { Staff, StaffJSON } from './Staff.js';
import { Duration, PercussionMapEntry } from './types.js';

/** Stable part identity. Crypto where available, with a plain fallback for older hosts. */
function newPartId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ?? `part-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/**
 * Resolved-mirror copies, keyed by the part they came from. See
 * {@link Part.withResolvedMirrors}.
 */
const resolvedMirrorCache = new WeakMap<Part, Part>();

export interface PartBreakOverride {
  systemBreak?: boolean;
  pageBreak?: boolean;
  keepWithNext?: boolean;
}

/**
 * Represents a musical part (instrument/voice) which can have multiple staves.
 */
export class Part {
  constructor(
    public readonly name: string,
    public readonly staves: Staff[],
    public readonly abbreviation: string = name.substring(0, Math.min(name.length, 3)) + '.',
    public readonly instrument: Instrument = PRESET_INSTRUMENTS['piano'],
    /**
     * Stable identity, so a saved view keeps pointing at this part across renames,
     * reorderings and edits. Every `with*` method carries it over: a part that is
     * edited is still the same part.
     */
    public readonly id: string = newPartId(),
    /**
     * How this part's staff positions map to drums.
     *
     * Only meaningful for percussion. Absent means the conventional drum-set
     * map, which is right for most charts but not all — a part that writes its
     * ride where the convention puts a hi-hat carries its own map instead.
     */
    public readonly percussionMap?: PercussionMapEntry[],
    /**
     * Whether this part's name is printed down the left of a system.
     *
     * MusicXML says so with `print-object="no"` on `<part-name>`, and files that split one
     * instrument across two parts — a piano written as a "Piano" and a "Klavier" staff, which
     * is how a good deal of the library arrives — use it to keep both labels off the page.
     * The name is still the part's name everywhere else: in the mixer, the part list and the
     * instrument it was guessed from.
     */
    public readonly nameVisible: boolean = true,
    /**
     * Part-specific system and page break overrides keyed by measure index (`PRT-LINK`),
     * allowing an extracted instrument part to have its own system/page breaks independent
     * of the full conductor score.
     */
    public readonly layoutOverrides?: Record<number, PartBreakOverride>,
  ) {}

  isMultiStaff(): boolean {
    return this.staves.length > 1;
  }

  getMeasureCount(): number {
    return this.staves[0]?.getMeasureCount() ?? 0;
  }

  getFirstStaff(): Staff | undefined {
    return this.staves.length > 0 ? this.staves[0] : undefined;
  }

  /**
   * The staff that actually owns the music at `staffIndex`.
   *
   * A mirror staff draws another staff's notes, so every read and write has to land on the
   * source. Resolving here means callers never have to know whether they are looking at a
   * mirror. A mirror whose source has gone is treated as owning its own (empty) music
   * rather than throwing, so a malformed score still opens.
   */
  resolveStaffIndex(staffIndex: number): number {
    const staff = this.staves[staffIndex];
    if (!staff?.mirror) return staffIndex;
    const sourceIndex = this.staves.findIndex((s) => s.id === staff.mirror && !s.mirror);
    return sourceIndex === -1 ? staffIndex : sourceIndex;
  }

  /** The staff owning the music shown at `staffIndex`. */
  resolveStaff(staffIndex: number): Staff | undefined {
    return this.staves[this.resolveStaffIndex(staffIndex)];
  }

  /** Indices of every staff mirroring the staff at `staffIndex`. */
  mirrorsOf(staffIndex: number): number[] {
    const id = this.staves[staffIndex]?.id;
    if (!id) return [];
    return this.staves.map((s, i) => (s.mirror === id ? i : -1)).filter((i) => i !== -1);
  }

  /** A copy of this staff list with mirrors filled in from their sources, for layout. */
  withResolvedMirrors(): Part {
    if (!this.staves.some((s) => s.mirror)) return this;

    // Memoised on the part itself. Layout calls this once per system per relayout, and
    // every call used to mint fresh Staff and Measure objects — which broke the object
    // identity the layout cache uses to tell what actually changed, so a score with a tab
    // staff could never reuse anything. Parts are immutable, so one resolved copy is
    // valid for the life of the part.
    const cached = resolvedMirrorCache.get(this);
    if (cached) return cached;

    const resolved = new Part(
      this.name,
      this.staves.map((staff, i) => {
        if (!staff.mirror) return staff;
        const filled = staff.withMirroredMeasures(this.resolveStaff(i)?.measures ?? []);
        // A tab mirror needs a fret for every note. Notes written on the notation half carry
        // only a pitch, so positions are derived here — against the mirror's own tuning, and
        // only where none was chosen, so a player's own string choices survive.
        return filled.isTab ? filled.withSyncedTabPositions(true) : filled;
      }),
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
    resolvedMirrorCache.set(this, resolved);
    return resolved;
  }

  static fromJSON(data: PartJSON): Part {
    const staves = data.staves.map((s) => Staff.fromJSON(s));
    const instrument = Instrument.fromJSON(data.instrument);
    return new Part(
      data.name,
      staves,
      data.abbreviation,
      instrument,
      data.id,
      undefined,
      data.nameVisible ?? true,
      data.layoutOverrides,
    );
  }

  transpose(semitones: number, diatonicSteps?: number): Part {
    return new Part(
      this.name,
      this.staves.map((s) => s.transpose(semitones, diatonicSteps)),
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  replaceNote(
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    newNote: Note,
    voiceIndex: number = 0,
  ): Part {
    if (staffIndex < 0 || staffIndex >= this.staves.length) return this;
    const newStaves = [...this.staves];
    newStaves[staffIndex] = newStaves[staffIndex].replaceNote(
      measureIndex,
      noteIndex,
      newNote,
      voiceIndex,
    );
    return new Part(
      this.name,
      newStaves,
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  replaceMeasure(staffIndex: number, measureIndex: number, newMeasure: Measure): Part {
    if (staffIndex < 0 || staffIndex >= this.staves.length) return this;
    const newStaves = [...this.staves];
    newStaves[staffIndex] = newStaves[staffIndex].replaceMeasure(measureIndex, newMeasure);
    return new Part(
      this.name,
      newStaves,
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  deleteNote(
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    voiceIndex: number = 0,
    pitchIndex?: number,
  ): Part {
    if (staffIndex < 0 || staffIndex >= this.staves.length) return this;
    const newStaves = [...this.staves];
    newStaves[staffIndex] = newStaves[staffIndex].deleteNote(
      measureIndex,
      noteIndex,
      voiceIndex,
      pitchIndex,
    );
    return new Part(
      this.name,
      newStaves,
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  changeNoteDuration(
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    newDuration: Duration,
    dotCount: number = 0,
    voiceIndex: number = 0,
  ): Part {
    if (staffIndex < 0 || staffIndex >= this.staves.length) return this;
    const newStaves = [...this.staves];
    newStaves[staffIndex] = newStaves[staffIndex].changeNoteDuration(
      measureIndex,
      noteIndex,
      newDuration,
      dotCount,
      voiceIndex,
    );
    return new Part(
      this.name,
      newStaves,
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  toJSON(): PartJSON {
    return {
      name: this.name,
      staves: this.staves.map((s) => s.toJSON()),
      abbreviation: this.abbreviation,
      instrument: this.instrument,
      id: this.id,
      percussionMap: this.percussionMap,
      nameVisible: this.nameVisible,
      ...(this.layoutOverrides && Object.keys(this.layoutOverrides).length > 0
        ? { layoutOverrides: this.layoutOverrides }
        : {}),
    };
  }

  /** Replaces how this part's staff positions map to drums. */
  withPercussionMap(percussionMap?: PercussionMapEntry[]): Part {
    return new Part(
      this.name,
      this.staves,
      this.abbreviation,
      this.instrument,
      this.id,
      percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  withInstrument(instrument: Instrument): Part {
    return new Part(
      this.name,
      this.staves,
      this.abbreviation,
      instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  replaceStaff(staffIndex: number, newStaff: Staff): Part {
    if (staffIndex < 0 || staffIndex >= this.staves.length) return this;
    const newStaves = [...this.staves];
    newStaves[staffIndex] = newStaff;
    return new Part(
      this.name,
      newStaves,
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  withStaves(staves: Staff[]): Part {
    return new Part(
      this.name,
      staves,
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  withName(name: string): Part {
    return new Part(
      name,
      this.staves,
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  withAbbreviation(abbreviation: string): Part {
    return new Part(
      this.name,
      this.staves,
      abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }

  withLayoutOverride(measureIndex: number, override: PartBreakOverride): Part {
    const nextOverrides: Record<number, PartBreakOverride> = {
      ...(this.layoutOverrides ?? {}),
    };
    const merged: PartBreakOverride = {
      ...(nextOverrides[measureIndex] ?? {}),
      ...override,
    };

    if (!merged.systemBreak && !merged.pageBreak && !merged.keepWithNext) {
      delete nextOverrides[measureIndex];
    } else {
      nextOverrides[measureIndex] = merged;
    }
    return new Part(
      this.name,
      this.staves,
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
    );
  }

  addMeasure(index: number, measure: Measure): Part {
    let shiftedOverrides: Record<number, PartBreakOverride> | undefined;

    if (this.layoutOverrides) {
      shiftedOverrides = {};
      for (const [k, v] of Object.entries(this.layoutOverrides)) {
        const m = Number(k);
        shiftedOverrides[m >= index ? m + 1 : m] = v;
      }
    }
    return new Part(
      this.name,
      this.staves.map((s) => s.addMeasure(index, measure)),
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      shiftedOverrides,
    );
  }

  deleteMeasure(index: number): Part {
    let shiftedOverrides: Record<number, PartBreakOverride> | undefined;

    if (this.layoutOverrides) {
      shiftedOverrides = {};
      for (const [k, v] of Object.entries(this.layoutOverrides)) {
        const m = Number(k);
        if (m === index) continue;
        shiftedOverrides[m > index ? m - 1 : m] = v;
      }
      if (Object.keys(shiftedOverrides).length === 0) shiftedOverrides = undefined;
    }
    return new Part(
      this.name,
      this.staves.map((s) => s.deleteMeasure(index)),
      this.abbreviation,
      this.instrument,
      this.id,
      this.percussionMap,
      this.nameVisible,
      shiftedOverrides,
    );
  }

  withLanguage(language: string): Part {
    return new Part(
      this.name,
      this.staves,
      this.abbreviation,
      this.instrument.withLanguage(language),
      this.id,
      this.percussionMap,
      this.nameVisible,
      this.layoutOverrides,
    );
  }
}

export interface PartJSON {
  name: string;
  staves: StaffJSON[];
  abbreviation?: string;
  instrument?: Record<string, unknown> | Instrument;
  /** Stable identity; absent in scores written before views existed (see Score.fromJSON). */
  id?: string;
  /** Percussion only: how this part's staff positions map to drums. */
  percussionMap?: PercussionMapEntry[];
  nameVisible?: boolean;
  layoutOverrides?: Record<number, PartBreakOverride>;
}

/** Replaces this part's percussion map. */
export type { PercussionMapEntry };
