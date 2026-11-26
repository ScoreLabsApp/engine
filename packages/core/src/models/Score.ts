import { InstrumentFamily } from '../types/InstrumentFamily.js';
import { EMPTY_MIXER, MixerJSON, isDefaultMixer, sanitizeMixer } from '../types/Mixer.js';
import {
  SCORE_VIEW_ID,
  ScoreView,
  ScoreViewsJSON,
  instrumentFamilyLabel,
  orderedInstrumentFamilies,
  sanitizeViewLayout,
} from '../types/ScoreView.js';
import { StaffGroup, sanitizeStaffGroups } from '../types/StaffGroup.js';
import {
  EMPTY_STAGE_LAYOUT,
  StageLayoutJSON,
  isDefaultStageLayout,
  sanitizeStageLayout,
} from '../types/StageLayout.js';
import { ViewMode, isPersistedViewMode } from '../types/ViewMode.js';
import { toRomanNumeral } from '../utils/string.js';
import { transposeChordSymbol } from './ChordSymbol.js';
import { Measure, OSSIA_VOICE_OFFSET } from './Measure.js';
import { NoteSet } from './NoteSet.js';
import { Part, PartBreakOverride, PartJSON } from './Part.js';
import { Staff } from './Staff.js';
import {
  Clef,
  Duration,
  Genre,
  KeySignature,
  LayoutConfig,
  MeasureMetadataJSON,
  TimeSignature,
  Tuplet,
  calculateDurationValue,
  decomposeDuration,
  sanitizeStoredLayoutConfig,
  transposeKeySignature,
  transposedKeyFifths,
} from './types.js';
import { MeasureMetadata, Tempo } from './types.js';

const DEFAULT_TIME_SIGNATURE: TimeSignature = { beats: 4, beatType: 4 };

/**
 * Represents a complete musical score.
 */
/**
 * Whether two notes belong to the same tuplet, for the purpose of spelling a rest between them.
 *
 * Only the ratio matters: `type` says where a note sits in the run, and two notes of one triplet
 * carry different types while sharing the group. Two notes with no tuplet at all match too,
 * which is what keeps ordinary notes on the untupleted path.
 */
function sameTupletRatio(a?: Tuplet, b?: Tuplet): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.actual === b.actual && a.normal === b.normal;
}

export interface MovementInfo {
  index: number;
  startMeasureIndex: number;
  endMeasureIndex: number;
  movementNumber?: string;
  movementTitle?: string;
}

const staffTimeSigChangesCache = new WeakMap<
  readonly Measure[],
  { idx: number; ts: TimeSignature }[]
>();

export class Score {
  public readonly measureMetadata: MeasureMetadata[];

  constructor(
    public readonly title: string,
    public readonly composer: string,
    public readonly keySignature: KeySignature,
    public readonly parts: Part[],
    public readonly bpm: number = 120,
    public readonly tempoDuration: Duration = Duration.Quarter,
    public readonly copyright: string = '',
    public readonly lyricist: string = '',
    public readonly swing: boolean = false,
    public readonly subtitle: string = '',
    public readonly genre: Genre = Genre.Unknown,
    public readonly tempoText: string = '',
    public readonly tempoDotCount: number = 0,
    public readonly layoutConfig: Partial<LayoutConfig> = {},
    measureMetadata: MeasureMetadata[] = [],
    public readonly arranger: string = '',
    public readonly hasCoverPage: boolean = false,
    public readonly date: string = '',
    public readonly dedication: string = '',
    /**
     * Saved ways of looking at this score — see `getViews`. Only the views the user has
     * actually customised are held here; the rest are derived from the parts on read.
     */
    public readonly scoreViews: ScoreViewsJSON = { items: [] },
    /**
     * Bracket groupings down the left of every system — see `StaffGroup`.
     * Referenced by part id, so a group survives reordering and renaming.
     */
    public readonly staffGroups: StaffGroup[] = [],
    /**
     * How the score sounds: one strip per part, plus the master. Keyed by part id — see
     * `MixerJSON`. Purely a playback concern; nothing here changes the page.
     */
    public readonly mixer: MixerJSON = EMPTY_MIXER,
    public readonly showOriginalPdf?: boolean,
    public readonly isConcertPitch?: boolean,
    /**
     * The conductor-mode seating someone arranged by hand — see `StageLayoutJSON`. Keyed by
     * part id; only the parts that were moved are stored.
     */
    public readonly stageLayout: StageLayoutJSON = EMPTY_STAGE_LAYOUT,
  ) {
    // Mirror staves store no music, but almost everything that reads a score walks
    // `parts[p].staves[s].measures[m]` directly. Filling mirrors in here means every reader
    // sees a normal staff, while writes still land on the source (see resolveStaffIndex)
    // and toJSON still persists mirrors empty — so the notes exist in exactly one place.
    this.parts = parts.map((part) => part.withResolvedMirrors());

    const metaCopy = [...measureMetadata];
    const defaultMeta: MeasureMetadata = {
      repeats: [],
      isPickup: false,
      systemBreak: false,
      pageBreak: false,
    };

    if (metaCopy.length === 0) {
      metaCopy.push({ ...defaultMeta, timeSignature: DEFAULT_TIME_SIGNATURE });
    } else if (!metaCopy[0].timeSignature) {
      metaCopy[0] = { ...metaCopy[0], timeSignature: DEFAULT_TIME_SIGNATURE };
    }
    this.measureMetadata = metaCopy;
  }

  public get timeSignature(): TimeSignature {
    return this.getTimeSignatureAt(0);
  }

  setInitialTimeSignature(timeSignature: TimeSignature): Score {
    return this.withMeasureMetadata(0, { timeSignature });
  }

  withTitle(title: string): Score {
    return new Score(
      title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withComposer(composer: string): Score {
    return new Score(
      this.title,
      composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withArranger(arranger: string): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withHasCoverPage(hasCoverPage: boolean): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withShowOriginalPdf(showOriginalPdf: boolean): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withIsConcertPitch(isConcertPitch?: boolean): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      isConcertPitch,
      this.stageLayout,
    );
  }

  withCoverPage(hasCoverPage: boolean): Score {
    return this.withHasCoverPage(hasCoverPage);
  }

  withDate(date: string): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withSubtitle(subtitle: string): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withGenre(genre: Genre): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withLayoutConfig(layoutConfig: Partial<LayoutConfig>): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      sanitizeStoredLayoutConfig({ ...this.layoutConfig, ...layoutConfig }),
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withBpm(bpm: number): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withDedication(dedication: string): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  getMeasureCount(): number {
    return this.getFirstPart()?.getFirstStaff()?.getMeasureCount() ?? 0;
  }

  private _movements?: MovementInfo[];
  private _allStaves?: { partIndex: number; staffIndex: number; staff: Staff }[];

  /**
   * Returns a list of movements in the score.
   * If no explicit movements are defined, returns a single movement spanning the whole score.
   */
  getMovements(): MovementInfo[] {
    if (this._movements !== undefined) return this._movements;

    const totalMeasures = this.getMeasureCount();

    if (totalMeasures === 0) {
      this._movements = [];
      return this._movements;
    }

    const startIndices: number[] = [0];

    for (let m = 1; m < totalMeasures; m++) {
      const meta = this.measureMetadata[m];

      if (meta?.movementNumber || meta?.movementTitle) {
        startIndices.push(m);
      }
    }

    const movements = startIndices.map((startIdx, i) => {
      const nextStartIdx = startIndices[i + 1] ?? totalMeasures;
      const meta = this.measureMetadata[startIdx];
      return {
        index: i,
        startMeasureIndex: startIdx,
        endMeasureIndex: nextStartIdx - 1,
        movementNumber: meta?.movementNumber,
        movementTitle: meta?.movementTitle,
      };
    });
    this._movements = movements;
    return movements;
  }

  /**
   * Returns the movement that contains the specified measure index.
   */
  getMovementAt(measureIndex: number): MovementInfo | undefined {
    const movements = this.getMovements();
    return movements.find(
      (m) => measureIndex >= m.startMeasureIndex && measureIndex <= m.endMeasureIndex,
    );
  }

  /**
   * Reorders movements in the score, moving the movement at fromIndex to toIndex.
   * This reorders all measures in all staves across all parts, as well as the
   * corresponding measure metadata, ensuring proper page/system breaks and Roman numerals.
   */
  reorderMovements(fromIndex: number, toIndex: number): Score {
    const movements = this.getMovements();

    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      fromIndex >= movements.length ||
      toIndex < 0 ||
      toIndex >= movements.length ||
      movements.length <= 1
    ) {
      return this;
    }

    const orderedMovements = [...movements];
    const [movedItem] = orderedMovements.splice(fromIndex, 1);
    orderedMovements.splice(toIndex, 0, movedItem);

    // Reconstruct parts and staves
    const newParts = this.parts.map((part) => {
      const newStaves = part.staves.map((staff) => {
        const reorderedMeasures: Measure[] = [];

        orderedMovements.forEach((mvt) => {
          const slice = staff.measures.slice(mvt.startMeasureIndex, mvt.endMeasureIndex + 1);

          if (slice.length > 0) {
            // Determine clef in effect at movement's original start
            let clefInEffect: Clef = staff.clef;

            for (let m = 0; m <= mvt.startMeasureIndex; m++) {
              if (staff.measures[m]?.clef) {
                clefInEffect = staff.measures[m].clef as Clef;
              }
            }

            const mvtKey = this.getKeySignatureAt(mvt.startMeasureIndex);
            slice[0] = slice[0].withClef(clefInEffect).withKeySignature(mvtKey);
          }

          reorderedMeasures.push(...slice);
        });

        return staff.withMeasures(reorderedMeasures);
      });

      return part.withStaves(newStaves);
    });

    // Reconstruct measure metadata
    const reorderedMetadata: MeasureMetadata[] = [];
    orderedMovements.forEach((mvt, newIdx) => {
      const mvtMeasureCount = mvt.endMeasureIndex - mvt.startMeasureIndex + 1;
      const metaSlice: MeasureMetadata[] = [];

      for (let m = 0; m < mvtMeasureCount; m++) {
        const origMIdx = mvt.startMeasureIndex + m;
        const existing = this.measureMetadata[origMIdx];
        metaSlice.push(
          existing
            ? { ...existing }
            : {
                repeats: [],
                isPickup: false,
                systemBreak: false,
                pageBreak: false,
              },
        );
      }

      if (metaSlice.length > 0) {
        metaSlice[0] = {
          ...metaSlice[0],
          movementNumber: toRomanNumeral(newIdx + 1),
          movementTitle: mvt.movementTitle,
          timeSignature: this.getTimeSignatureAt(mvt.startMeasureIndex),
          pageBreak: false,
          systemBreak: false,
        };

        if (newIdx < orderedMovements.length - 1) {
          const lastIdx = metaSlice.length - 1;
          metaSlice[lastIdx] = {
            ...metaSlice[lastIdx],
            pageBreak: true,
            systemBreak: true,
          };
        } else {
          const lastIdx = metaSlice.length - 1;
          metaSlice[lastIdx] = {
            ...metaSlice[lastIdx],
            pageBreak: false,
            systemBreak: false,
          };
        }
      }

      reorderedMetadata.push(...metaSlice);
    });

    const initialKey = this.getKeySignatureAt(orderedMovements[0].startMeasureIndex);
    const newFirstMeta = reorderedMetadata[0];
    const initialBpm = newFirstMeta?.tempo?.bpm ?? this.bpm;
    const initialTempoDur = newFirstMeta?.tempo?.duration ?? this.tempoDuration;
    const initialTempoText = newFirstMeta?.tempo?.text ?? this.tempoText;

    let updatedConfig = this.layoutConfig;

    if (
      this.layoutConfig?.hiddenMovementIndices &&
      this.layoutConfig.hiddenMovementIndices.length > 0
    ) {
      updatedConfig = {
        ...this.layoutConfig,
        hiddenMovementIndices: this.layoutConfig.hiddenMovementIndices.map((idx) => {
          if (idx === fromIndex) return toIndex;
          if (fromIndex < toIndex && idx > fromIndex && idx <= toIndex) return idx - 1;
          if (fromIndex > toIndex && idx >= toIndex && idx < fromIndex) return idx + 1;
          return idx;
        }),
      };
    }

    return new Score(
      this.title,
      this.composer,
      initialKey,
      newParts,
      initialBpm,
      initialTempoDur,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      initialTempoText,
      this.tempoDotCount,
      updatedConfig,
      reorderedMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  /**
   * The meter in force at a bar.
   *
   * Pass the staff to get *that staff's* meter, which is how polymeter is read: a staff may
   * carry its own signature on a measure, and it then holds until the staff states another.
   * Without a staff — and for the overwhelming majority of scores, which have one meter at a
   * time — this is the score's own, from `measureMetadata`.
   */
  getTimeSignatureAt(measureIndex: number, staff?: Staff): TimeSignature {
    if (staff) {
      const own = Score.staffTimeSignatureAt(staff, measureIndex);
      if (own) return own;
    }

    let current: TimeSignature = DEFAULT_TIME_SIGNATURE;

    for (let i = 0; i <= measureIndex && i < this.measureMetadata.length; i++) {
      if (this.measureMetadata[i]?.timeSignature) {
        current = this.measureMetadata[i].timeSignature!;
      }
    }
    return current;
  }

  /**
   * The most recent meter this staff stated for itself at or before a bar, if any.
   *
   * A staff that has stated one keeps it until it states another; one that has never stated one
   * follows the score, which is what makes the field absent in every ordinary score.
   */
  static staffTimeSignatureAt(staff: Staff, measureIndex: number): TimeSignature | undefined {
    let changes = staffTimeSigChangesCache.get(staff.measures);

    if (changes === undefined) {
      changes = [];
      for (let i = 0; i < staff.measures.length; i++) {
        const ts = staff.measures[i]?.timeSignature;
        if (ts) changes.push({ idx: i, ts });
      }
      staffTimeSigChangesCache.set(staff.measures, changes);
    }

    if (changes.length === 0) return undefined;

    for (let i = changes.length - 1; i >= 0; i--) {
      if (changes[i].idx <= measureIndex) return changes[i].ts;
    }
    return undefined;
  }

  getMeasureMetadataAt(measureIndex: number): MeasureMetadata {
    return (
      this.measureMetadata[measureIndex] || {
        repeats: [],
        isPickup: false,
        systemBreak: false,
        pageBreak: false,
      }
    );
  }

  isMeasureValid(measure: Measure, measureIndex: number): boolean {
    // An unmetered bar holds what is written in it. There is no length for it to be wrong by.
    if (measure.unmetered) return true;

    // A staff writing its own meter is measured against that one. The bar still holds the same
    // amount of time either way — 6/8 and 3/4 are both six eighths — so this rarely changes the
    // verdict, but it is the meter the bar is written in that decides what fills it.
    const activeTs = measure.timeSignature ?? this.getTimeSignatureAt(measureIndex);
    const expectedDur = activeTs ? (activeTs.beats * 4) / activeTs.beatType : 4.0;
    const isPickup = !!(this.measureMetadata[measureIndex]?.isPickup || measure.isPickup);

    if (measure.voices.length === 0 && !isPickup) {
      return false;
    }

    for (let vIdx = 0; vIdx < measure.voices.length; vIdx++) {
      const totalDur = measure.getTotalDuration(vIdx);

      if (isPickup) {
        if (totalDur > expectedDur + 0.001) {
          return false;
        }
      } else {
        if (Math.abs(totalDur - expectedDur) > 0.001) {
          return false;
        }
      }
    }

    return true;
  }

  isValid(): boolean {
    for (const part of this.parts) {
      for (const staff of part.staves) {
        if (staff.isMirror) continue;
        for (let mIdx = 0; mIdx < staff.measures.length; mIdx++) {
          if (!this.isMeasureValid(staff.measures[mIdx], mIdx)) {
            return false;
          }
        }
      }
    }
    return true;
  }

  getFirstPart(): Part | undefined {
    return this.parts.length > 0 ? this.parts[0] : undefined;
  }

  getTempoAt(measureIndex: number): Tempo | undefined {
    let current: Tempo | undefined;

    for (let i = 0; i <= measureIndex && i < this.measureMetadata.length; i++) {
      if (this.measureMetadata[i]?.tempo) {
        current = this.measureMetadata[i].tempo;
      }
    }
    return current;
  }

  withAutoBeam(force: boolean = false): Score {
    const newParts = this.parts.map((part) => {
      const newStaves = part.staves.map((staff) => {
        const newMeasures = staff.measures.map((measure, mIdx) => {
          if (!force) {
            const hasManualBeaming = measure.voices.some((v) =>
              v.some(
                (ns) =>
                  ns.beamGroup !== undefined || ns.notes.some((n) => n.beamLevels !== undefined),
              ),
            );

            if (hasManualBeaming) return measure;
          }

          const ts = this.getTimeSignatureAt(mIdx);
          return measure.autoBeam(ts);
        });
        return staff.withMeasures(newMeasures);
      });
      return part.withStaves(newStaves);
    });
    return this.withParts(newParts);
  }

  getKeySignatureAt(measureIndex: number): KeySignature {
    let current = this.keySignature;
    const part = this.parts[0];

    if (part && part.staves[0]) {
      const measures = part.staves[0].measures;

      for (let i = 0; i <= measureIndex && i < measures.length; i++) {
        if (measures[i].keySignature) current = measures[i].keySignature!;
      }
    }
    return current;
  }

  /**
   * Redirect a staff index to the staff that actually owns the music.
   *
   * Mirror staves draw another staff's notes, so an edit made while looking at the tab half
   * of a guitar part has to land on the notation half. Every mutation below funnels through
   * here, which is what makes selecting and editing on a mirror work without each edit path
   * knowing mirrors exist.
   */
  resolveStaffIndex(partIndex: number, staffIndex: number): number {
    return this.parts[partIndex]?.resolveStaffIndex(staffIndex) ?? staffIndex;
  }

  getAllStaves(): { partIndex: number; staffIndex: number; staff: Staff }[] {
    if (this._allStaves !== undefined) return this._allStaves;

    const result: { partIndex: number; staffIndex: number; staff: Staff }[] = [];
    this.parts.forEach((part, partIndex) => {
      // Mirrors are filled in with their source's measures here, so layout, rendering and
      // hit-testing all see a staff with real notes and need no mirror handling of their own.
      const resolved = part.withResolvedMirrors();
      resolved.staves.forEach((staff, staffIndex) => {
        result.push({ partIndex, staffIndex, staff });
      });
    });
    this._allStaves = result;
    return result;
  }

  /**
   * Remove a staff, and any mirror that was showing it. A tab staff left pointing at a
   * deleted notation staff would draw nothing and edit nowhere.
   */
  deleteStaff(partIndex: number, staffIndex: number): Score {
    const part = this.parts[partIndex];
    if (!part || staffIndex < 0 || staffIndex >= part.staves.length) return this;

    const doomed = new Set<number>([staffIndex, ...part.mirrorsOf(staffIndex)]);
    const remaining = part.staves.filter((_, i) => !doomed.has(i));
    if (remaining.length === 0) return this;

    const newParts = [...this.parts];
    newParts[partIndex] = new Part(
      part.name,
      remaining,
      part.abbreviation,
      part.instrument,
      part.id,
    );
    return this.withParts(newParts);
  }

  // ── Views ──────────────────────────────────────────────────────────────────
  //
  // A view is a saved way of looking at the score: which parts are on the page, and how
  // big they are drawn. A 20-stave orchestral score has to shrink to ~3px per staff space
  // to fit; the same flute line alone wants ~9px. Both are right, so note size belongs to
  // the view rather than to the score.
  //
  // Only customised views are stored. `getViews()` derives the rest from the parts, so a
  // score that has never been touched still offers a full picker.

  /** Reads and sanitises the `views` block of a score file. */
  static parseViews(raw: unknown): ScoreViewsJSON {
    if (!raw || typeof raw !== 'object') return { items: [] };
    const source = raw as { activeId?: unknown; viewMode?: unknown; items?: unknown };
    const items = Array.isArray(source.items) ? source.items : [];

    return {
      ...(typeof source.activeId === 'string' ? { activeId: source.activeId } : {}),
      ...(isPersistedViewMode(source.viewMode) ? { viewMode: source.viewMode } : {}),
      items: items.flatMap((entry): ScoreView[] => {
        if (!entry || typeof entry !== 'object') return [];
        const view = entry as Record<string, unknown>;
        if (typeof view.id !== 'string') return [];
        const kind =
          view.kind === 'score' || view.kind === 'group' || view.kind === 'part'
            ? view.kind
            : 'group';
        const noteSize =
          view.noteSize === 'auto' || typeof view.noteSize === 'number'
            ? (view.noteSize as ScoreView['noteSize'])
            : undefined;

        return [
          {
            id: view.id,
            kind,
            ...(typeof view.name === 'string' ? { name: view.name } : {}),
            ...(Array.isArray(view.partIds)
              ? { partIds: view.partIds.filter((id): id is string => typeof id === 'string') }
              : {}),
            ...(noteSize !== undefined ? { noteSize } : {}),
            layout: sanitizeViewLayout(view.layout),
          },
        ];
      }),
    };
  }

  /**
   * Every view this score offers, in picker order: the full score, then instrument
   * groups, then one view per part.
   *
   * Groups default to instrument families, but only for a score big enough for them to
   * mean anything — grouping a piano/voice duet by family is noise. Stored views win over
   * derived ones with the same id, and stored groups the user invented are kept as-is.
   */
  getViews(): ScoreView[] {
    const stored = new Map(this.scoreViews.items.map((v) => [v.id, v]));

    const merge = (derived: ScoreView): ScoreView => {
      const saved = stored.get(derived.id);
      if (!saved) return derived;
      stored.delete(derived.id);
      return {
        ...derived,
        ...saved,
        // A saved group keeps its own membership; a part view can never be re-pointed.
        partIds: derived.kind === 'part' ? derived.partIds : (saved.partIds ?? derived.partIds),
        name: saved.name ?? derived.name,
        isDefaultName: !saved.name,
      };
    };

    const views: ScoreView[] = [
      merge({
        id: SCORE_VIEW_ID,
        kind: 'score',
        name: 'Full score',
        noteSize: undefined,
        isDefaultName: true,
      }),
    ];

    for (const group of this.defaultGroupViews()) {
      views.push(merge(group));
    }

    // Groups the user created themselves have no derived counterpart.
    for (const leftover of stored.values()) {
      if (leftover.kind === 'group') views.push(leftover);
    }

    for (const part of this.parts) {
      views.push(
        merge({
          id: part.id,
          kind: 'part',
          name: part.name,
          partIds: [part.id],
          noteSize: 'auto',
          // A part view is named after its part, which is already the user's own wording.
          isDefaultName: false,
        }),
      );
    }

    return views;
  }

  /** Family groups, when the score is large and varied enough for them to be useful. */
  private defaultGroupViews(): ScoreView[] {
    const byFamily = new Map<InstrumentFamily, string[]>();

    for (const part of this.parts) {
      const family = part.instrument.family;
      const existing = byFamily.get(family);
      if (existing) existing.push(part.id);
      else byFamily.set(family, [part.id]);
    }

    if (this.parts.length < 6 || byFamily.size < 2) return [];

    return orderedInstrumentFamilies()
      .filter((family) => (byFamily.get(family)?.length ?? 0) > 0)
      .map((family) => ({
        id: `family-${family}`,
        kind: 'group' as const,
        name: instrumentFamilyLabel(family),
        partIds: byFamily.get(family) ?? [],
        noteSize: 'auto' as const,
        isDefaultName: true,
      }));
  }

  getView(viewId: string | undefined): ScoreView | undefined {
    if (!viewId) return undefined;
    return this.getViews().find((v) => v.id === viewId);
  }

  /**
   * Indices into `parts` for a view, in score order.
   *
   * A part that has since been deleted simply drops out, and a group left with nothing
   * falls back to the whole score rather than rendering an empty page.
   */
  partIndicesForView(viewId: string | undefined): number[] {
    const all = this.parts.map((_, i) => i);
    const view = this.getView(viewId);
    if (!view || view.kind === 'score' || !view.partIds) return all;

    const wanted = new Set(view.partIds);
    const indices = all.filter((i) => wanted.has(this.parts[i].id));

    return indices.length > 0 ? indices : all;
  }

  /** The id of the view whose parts are exactly `partIndices`, if one exists. */
  findViewByPartIndices(partIndices: number[]): string | undefined {
    if (partIndices.length === this.parts.length) return SCORE_VIEW_ID;
    const wanted = [...partIndices].sort((a, b) => a - b).join(',');

    return this.getViews().find(
      (view) =>
        view.kind !== 'score' &&
        this.partIndicesForView(view.id)
          .sort((a, b) => a - b)
          .join(',') === wanted,
    )?.id;
  }

  /** Adds or replaces a view. `isDefaultName` is a render-time hint and is not stored. */
  withView(view: ScoreView): Score {
    const items = this.scoreViews.items.filter((v) => v.id !== view.id);
    const { isDefaultName: _isDefaultName, ...stored } = view;
    return this.withScoreViews({ ...this.scoreViews, items: [...items, stored] });
  }

  /** Drops a saved view. A derived one (a family group, a part) reverts to its default. */
  withoutView(viewId: string): Score {
    return this.withScoreViews({
      ...this.scoreViews,
      items: this.scoreViews.items.filter((v) => v.id !== viewId),
    });
  }

  withActiveViewId(activeId: string | undefined): Score {
    if (this.scoreViews.activeId === activeId) return this;
    return this.withScoreViews({ ...this.scoreViews, activeId });
  }

  /** Records the on-screen view mode to save with the score; see `ScoreViewsJSON.viewMode`. */
  withViewMode(viewMode: ViewMode | undefined): Score {
    const next = isPersistedViewMode(viewMode) ? viewMode : undefined;
    if (this.scoreViews.viewMode === next) return this;
    const { viewMode: _previous, ...rest } = this.scoreViews;
    return this.withScoreViews(next ? { ...rest, viewMode: next } : rest);
  }

  withStaffGroups(staffGroups: StaffGroup[]): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withMixer(mixer: MixerJSON): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withStageLayout(stageLayout: StageLayoutJSON): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      stageLayout,
    );
  }

  withPartLayoutOverride(
    partIndex: number,
    measureIndex: number,
    override: PartBreakOverride,
  ): Score {
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    const nextParts = [...this.parts];
    nextParts[partIndex] = nextParts[partIndex].withLayoutOverride(measureIndex, override);
    return this.withParts(nextParts);
  }

  withScoreViews(scoreViews: ScoreViewsJSON): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  static empty(): Score {
    return new Score('', '', { fifths: 0 }, []);
  }

  static fromJSON(data: ScoreJSON): Score {
    const parts = data.parts.map((p) => Part.fromJSON(p));

    // Backward compatibility: build measureMetadata from legacy properties if missing
    let measureMetadata: MeasureMetadata[] =
      (data.measureMetadata as MeasureMetadata[] | undefined) || [];

    if (measureMetadata.length === 0 && parts.length > 0 && parts[0].staves.length > 0) {
      const legacyMeasures = data.parts[0].staves[0].measures;
      measureMetadata = legacyMeasures.map((m) => ({
        timeSignature: m.timeSignature,
        tempo: m.tempo,
        repeats: m.repeats || (m.repeat ? [m.repeat] : []),
        volta: m.volta,
        barlineFermata: m.barlineFermata,
        isPickup: !!m.isPickup,
        systemBreak: !!m.systemBreak,
        pageBreak: !!m.pageBreak,
        rehearsalMark: m.rehearsalMark,
        systemText: m.systemText,
        roadmapDirections: m.roadmapDirections,
        systemDistance: m.systemDistance,
        topSystemDistance: m.topSystemDistance,
        movementNumber: m.movementNumber,
        movementTitle: m.movementTitle,
      }));
    }

    let score = new Score(
      data.title,
      data.composer,
      data.keySignature,
      parts,
      data.bpm ?? 120,
      data.tempoDuration ?? Duration.Quarter,
      data.copyright ?? '',
      data.lyricist ?? '',
      data.swing ?? false,
      data.subtitle ?? '',
      data.genre || Genre.Unknown,
      data.tempoText ?? '',
      data.tempoDotCount ?? (data.tempoIsDotted ? 1 : 0),
      sanitizeStoredLayoutConfig(data.layout || {}),
      measureMetadata,
      data.arranger ?? '',
      data.hasCoverPage ?? false,
      data.date ?? '',
      data.dedication ?? '',
      Score.parseViews(data.views),
      sanitizeStaffGroups(
        (data as { staffGroups?: unknown }).staffGroups,
        parts.map((p) => p.id),
      ),
      sanitizeMixer(
        (data as { mixer?: unknown }).mixer,
        parts.map((p) => p.id),
      ),
      data.showOriginalPdf,
      data.isConcertPitch ?? data.layout?.isConcertPitch,
      sanitizeStageLayout(
        (data as { stage?: unknown }).stage,
        parts.map((p) => p.id),
      ),
    );

    if (data.timeSignature && !measureMetadata[0]?.timeSignature) {
      score = score.setInitialTimeSignature(data.timeSignature);
    }

    return score;
  }

  transpose(semitones: number): Score {
    const newFifths = transposedKeyFifths(this.keySignature.fifths, semitones);

    // Chord symbols name the harmony the notes make, so they move with it, spelled for the
    // new key: B-flat's F7 becomes G's D7, not a chord left behind in the old key.
    const useFlats = newFifths < 0;
    const parts = this.parts.map((p) => {
      const moved = p.transpose(semitones);
      return moved.withStaves(
        moved.staves.map((staff) =>
          staff.withMeasures(
            staff.measures.map((m) =>
              m.withVoices(
                m.voices.map((voice) =>
                  voice.map((ns) => {
                    const chord = ns.chord;
                    return chord
                      ? ns.withChord(transposeChordSymbol(chord, semitones, useFlats))
                      : ns;
                  }),
                ),
              ),
            ),
          ),
        ),
      );
    });

    return new Score(
      this.title,
      this.composer,
      transposeKeySignature(this.keySignature, semitones, newFifths),
      parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withLanguage(language: string): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts.map((p) => p.withLanguage(language)),
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  insertNote(
    partIndex: number,
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    newNote: NoteSet,
    voiceIndex: number = 0,
    autoBeam: boolean = true,
  ): Score {
    staffIndex = this.resolveStaffIndex(partIndex, staffIndex);
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    const measure = this.parts[partIndex].staves[staffIndex].measures[measureIndex];
    const updatedMeasure = measure.insertNoteSet(noteIndex, newNote, voiceIndex);
    const shouldAutoBeam = autoBeam && !this.layoutConfig.isFreeStyle;
    const movement = this.getMovementAt(measureIndex);

    const replaced = this.replaceMeasure(
      partIndex,
      staffIndex,
      measureIndex,
      updatedMeasure,
      shouldAutoBeam,
    );

    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      return replaced;
    }
    return replaced.reflow(measureIndex, shouldAutoBeam, movement?.endMeasureIndex);
  }

  replaceNote(
    partIndex: number,
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    newNote: NoteSet,
    voiceIndex: number = 0,
    preserveMeasureGaps: boolean = false,
  ): Score {
    staffIndex = this.resolveStaffIndex(partIndex, staffIndex);
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    const measure = this.parts[partIndex].staves[staffIndex].measures[measureIndex];
    const ts = this.getTimeSignatureAt(measureIndex);
    const updatedMeasure = measure.replaceNoteSet(
      noteIndex,
      newNote,
      voiceIndex,
      preserveMeasureGaps,
      ts,
    );
    if (updatedMeasure === measure) return this;
    return this.replaceMeasure(
      partIndex,
      staffIndex,
      measureIndex,
      updatedMeasure,
      !this.layoutConfig.isFreeStyle,
    );
  }

  withKeySignature(keySig: KeySignature): Score {
    return new Score(
      this.title,
      this.composer,
      keySig,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  /**
   * Give one part its own meter from a bar onward — polymeter — or, with `undefined`, have it
   * follow the score's again.
   *
   * The meter goes on every staff of the part, since a piano's two hands are one instrument
   * in one meter. It must last as long as the score's bar (6/8 against 3/4): bars are modelled
   * as holding the same time in every part, so this regroups a bar rather than lengthening it,
   * and the notes are rebeamed rather than reflowed.
   */
  withPartTimeSignature(
    partIndex: number,
    measureIndex: number,
    timeSig: TimeSignature | undefined,
  ): Score {
    const part = this.parts[partIndex];
    if (!part) return this;

    const scoreTs = this.getTimeSignatureAt(measureIndex);

    const staves = part.staves.map((staff) => {
      const measure = staff.measures[measureIndex];
      if (!measure) return staff;

      // Going back to the score's meter clears the override — unless an earlier bar of this
      // staff states one, which would otherwise carry on through; the score's is restated then.
      const earlier =
        measureIndex > 0 ? Score.staffTimeSignatureAt(staff, measureIndex - 1) : undefined;
      const own = timeSig ?? (earlier ? scoreTs : undefined);

      let updated = measure.withTimeSignature(own);
      if (!this.layoutConfig.isFreeStyle) updated = updated.autoBeam(own ?? scoreTs);

      const measures = [...staff.measures];
      measures[measureIndex] = updated;
      return staff.withMeasures(measures);
    });

    const parts = [...this.parts];
    parts[partIndex] = part.withStaves(staves);
    return this.withParts(parts);
  }

  withTimeSignature(timeSig: TimeSignature): Score {
    return this.updateMeasureSignatures(0, { timeSignature: timeSig });
  }

  updateMeasureSignatures(
    measureIndex: number,
    signatures: { keySignature?: KeySignature; timeSignature?: TimeSignature; clef?: Clef },
    autoBeam: boolean = true,
    scopeToMovement: boolean = true,
  ): Score {
    const shouldAutoBeam = autoBeam && !this.layoutConfig.isFreeStyle;
    const totalMeasures = this.getMeasureCount();
    const movement = scopeToMovement ? this.getMovementAt(measureIndex) : undefined;
    const nextMovementStart =
      movement && movement.endMeasureIndex + 1 < totalMeasures
        ? movement.endMeasureIndex + 1
        : undefined;

    // When scoping to movement, preserve the subsequent movement's signature if not explicitly set
    const nextKeySig =
      nextMovementStart !== undefined && signatures.keySignature !== undefined
        ? this.getKeySignatureAt(nextMovementStart)
        : undefined;
    const nextTimeSig =
      nextMovementStart !== undefined && signatures.timeSignature !== undefined
        ? this.getTimeSignatureAt(nextMovementStart)
        : undefined;

    const newParts = this.parts.map((part) => {
      const newStaves = part.staves.map((staff) => {
        const newMeasures = [...staff.measures];
        const currentMsr = newMeasures[measureIndex];

        if (currentMsr) {
          let updatedMsr = currentMsr;

          if (signatures.keySignature !== undefined) {
            updatedMsr = updatedMsr.withKeySignature(signatures.keySignature);
          }
          if (signatures.clef !== undefined) {
            updatedMsr = updatedMsr.withClef(signatures.clef);
          }
          // A staff writing its own meter keeps it until it states another, so a meter set for
          // the whole score would pass it by. Restating the new one on that staff is what makes
          // "the whole score" include it.
          if (
            signatures.timeSignature !== undefined &&
            Score.staffTimeSignatureAt(staff, measureIndex)
          ) {
            updatedMsr = updatedMsr.withTimeSignature(signatures.timeSignature);
          }
          if (shouldAutoBeam) {
            const ts = signatures.timeSignature ?? this.getTimeSignatureAt(measureIndex, staff);
            updatedMsr = updatedMsr.autoBeam(ts);
          }

          newMeasures[measureIndex] = updatedMsr;
        }

        // Preserve next movement key signature so it doesn't accidentally inherit this movement's new key
        if (nextMovementStart !== undefined && nextKeySig !== undefined) {
          const nextMsr = newMeasures[nextMovementStart];

          if (nextMsr && nextMsr.keySignature === undefined) {
            newMeasures[nextMovementStart] = nextMsr.withKeySignature(nextKeySig);
          }
        }

        return staff.withMeasures(newMeasures);
      });
      return part.withStaves(newStaves);
    });

    const newMeasureMetadata = [...this.measureMetadata];

    while (newMeasureMetadata.length <= (nextMovementStart ?? measureIndex)) {
      newMeasureMetadata.push({
        repeats: [],
        isPickup: false,
        systemBreak: false,
        pageBreak: false,
      });
    }

    if (signatures.timeSignature !== undefined) {
      newMeasureMetadata[measureIndex] = {
        ...newMeasureMetadata[measureIndex],
        timeSignature: signatures.timeSignature,
      };

      if (nextMovementStart !== undefined && nextTimeSig !== undefined) {
        if (!newMeasureMetadata[nextMovementStart]?.timeSignature) {
          newMeasureMetadata[nextMovementStart] = {
            ...newMeasureMetadata[nextMovementStart],
            timeSignature: nextTimeSig,
          };
        }
      }
    }

    const newScore = new Score(
      this.title,
      this.composer,
      this.keySignature,
      newParts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      newMeasureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );

    if (signatures.timeSignature !== undefined) {
      return newScore.reflow(measureIndex, shouldAutoBeam, movement?.endMeasureIndex);
    }
    return newScore;
  }

  /**
   * Reflows the notes starting from a specific measure index.
   * This is useful when time signatures change and notes need to be redistributed.
   * Can be bounded by toMeasureIndex (e.g. for movement scoping).
   */
  reflow(fromMeasureIndex: number, autoBeam: boolean = true, toMeasureIndex?: number): Score {
    const shouldAutoBeam = autoBeam && !this.layoutConfig.isFreeStyle;
    const allStaves = this.getAllStaves();

    const scoreAfterReflow = allStaves.reduce<Score>(
      (accScore, { partIndex, staffIndex }) =>
        accScore.reflowStaff(
          partIndex,
          staffIndex,
          fromMeasureIndex,
          shouldAutoBeam,
          toMeasureIndex,
        ),
      this,
    );

    // Harmonize measure count across all staves
    const maxMeasures = Math.max(
      ...scoreAfterReflow.parts.flatMap((p) => p.staves.map((s) => s.measures.length)),
    );
    const minMeasures = Math.min(
      ...scoreAfterReflow.parts.flatMap((p) => p.staves.map((s) => s.measures.length)),
    );

    if (maxMeasures !== minMeasures) {
      return scoreAfterReflow.parts.reduce<Score>((accScore1, part, pIdx) => {
        return part.staves.reduce<Score>((accScore2, staff, sIdx) => {
          if (staff.measures.length < maxMeasures) {
            const updatedMsrs = [...staff.measures];

            for (let i = staff.measures.length; i < maxMeasures; i++) {
              const ts = accScore2.getTimeSignatureAt(i);
              const targetDur = ts.beats * (4 / ts.beatType);
              updatedMsrs.push(new Measure([[]]).fillVoiceWithRests(0, targetDur, ts));
            }
            return accScore2.replaceStaff(pIdx, sIdx, staff.withMeasures(updatedMsrs));
          }
          return accScore2;
        }, accScore1);
      }, scoreAfterReflow);
    }

    return scoreAfterReflow;
  }

  private isTied(ns: NoteSet): boolean {
    return !!ns.notes[0].tie;
  }

  private areSamePitch(ns1: NoteSet, ns2: NoteSet): boolean {
    if (ns1.isRest !== ns2.isRest) return false;
    if (ns1.isRest) return true;
    if (ns1.notes.length !== ns2.notes.length) return false;
    const p1 = ns1.notes.map((n) => n.pitch?.midiNumber || -1).sort((a, b) => a - b);
    const p2 = ns2.notes.map((n) => n.pitch?.midiNumber || -1).sort((a, b) => a - b);
    return p1.every((v, i) => v === p2[i]);
  }

  private reflowStaff(
    pIdx: number,
    sIdx: number,
    fromMeasureIndex: number,
    autoBeam: boolean,
    toMeasureIndex?: number,
  ): Score {
    const staff = this.parts[pIdx].staves[sIdx];
    const measures = staff.measures;

    const maxVoices = Math.max(...measures.map((m) => m.voices.length), 1);
    const updatedMeasures = [...measures];
    const endMIdx =
      toMeasureIndex !== undefined
        ? Math.min(measures.length, toMeasureIndex + 1)
        : measures.length;

    for (let vIdx = 0; vIdx < maxVoices; vIdx++) {
      // 1. Collect notes and merge tied notes into logical streams
      const stream: { ns: NoteSet; duration: number }[] = [];

      for (let mIdx = fromMeasureIndex; mIdx < endMIdx; mIdx++) {
        const msr = measures[mIdx];
        const voice = msr.voices[vIdx] || [];

        for (const ns of voice) {
          const d = ns.getDurationValue();

          if (
            stream.length > 0 &&
            this.isTied(stream[stream.length - 1].ns) &&
            this.areSamePitch(stream[stream.length - 1].ns, ns)
          ) {
            stream[stream.length - 1].duration += d;
          } else {
            stream.push({ ns, duration: d });
          }
        }
      }

      // 2. Redistribute logical notes into measures according to time signatures
      let currentMIdx = fromMeasureIndex;
      let streamIdx = 0;

      while (streamIdx < stream.length) {
        if (currentMIdx >= updatedMeasures.length) {
          updatedMeasures.push(new Measure([[]]));
        }

        let msr = updatedMeasures[currentMIdx];
        const ts = this.getTimeSignatureAt(currentMIdx);
        const targetDur = ts.beats * (4 / ts.beatType);

        const newVoices = [...msr.voices];
        while (newVoices.length <= vIdx) newVoices.push([]);
        newVoices[vIdx] = [];
        msr = msr.withVoices(newVoices);

        let currentDur = 0;

        while (
          streamIdx < stream.length &&
          (currentDur < targetDur - 0.001 || stream[streamIdx].duration === 0)
        ) {
          const logicalNote = stream[streamIdx];

          if (logicalNote.duration === 0) {
            // Grace note or zero-duration element
            msr = msr.withVoices(
              msr.voices.map((v, i) => (i === vIdx ? [...v, logicalNote.ns] : v)),
            );
            streamIdx++;
            continue;
          }

          const remainingRoom = targetDur - currentDur;
          const toTake = Math.min(logicalNote.duration, remainingRoom);

          let newNoteSets: NoteSet[] = [];

          if (logicalNote.ns.isRest) {
            newNoteSets = msr.decomposeToRests(toTake, currentDur, ts);
          } else {
            const parts = decomposeDuration(toTake);
            newNoteSets = parts.map((p, idx) => {
              const isLastOfLogical =
                Math.abs(toTake - logicalNote.duration) < 0.001 && idx === parts.length - 1;
              return logicalNote.ns
                .withDuration(p.duration, p.dotCount)
                .withTie(isLastOfLogical ? !!logicalNote.ns.notes[0].tie : true);
            });
          }

          msr = msr.withVoices(msr.voices.map((v, i) => (i === vIdx ? [...v, ...newNoteSets] : v)));

          logicalNote.duration -= toTake;
          currentDur += toTake;
          if (logicalNote.duration < 0.001) {
            streamIdx++;
          }
        }

        // Fill with rests if score is not full or simplify rests
        if (currentDur < targetDur - 0.001) {
          msr = msr.fillVoiceWithRests(vIdx, targetDur, ts);
        } else {
          msr = msr.simplifyRests(vIdx, ts);
        }

        if (autoBeam) {
          msr = msr.autoBeam(ts);
        }

        updatedMeasures[currentMIdx] = msr;
        currentMIdx++;
      }

      // Ensure any remaining measures in this staff are also cleared/filled with rests for this voice
      for (let mIdx = currentMIdx; mIdx < endMIdx; mIdx++) {
        const ts = this.getTimeSignatureAt(mIdx);
        const targetDur = ts.beats * (4 / ts.beatType);
        updatedMeasures[mIdx] = updatedMeasures[mIdx]
          .withVoices(updatedMeasures[mIdx].voices.map((v, i) => (i === vIdx ? [] : v)))
          .fillVoiceWithRests(vIdx, targetDur, ts);
        if (autoBeam) {
          updatedMeasures[mIdx] = updatedMeasures[mIdx].autoBeam(ts);
        }
      }
    }

    return this.replaceStaff(pIdx, sIdx, staff.withMeasures(updatedMeasures));
  }

  replaceMeasure(
    partIndex: number,
    staffIndex: number,
    measureIndex: number,
    newMeasure: Measure,
    autoBeam: boolean = true,
  ): Score {
    staffIndex = this.resolveStaffIndex(partIndex, staffIndex);
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    let measureToUse = newMeasure;
    const shouldAutoBeam = autoBeam && !this.layoutConfig.isFreeStyle;

    if (shouldAutoBeam) {
      const ts = this.getTimeSignatureAt(measureIndex);
      measureToUse = newMeasure.autoBeam(ts);
    }

    const newParts = [...this.parts];

    const hasNotes = measureToUse.voices.flat().some((n) => !n.isRest);

    if (hasNotes) {
      const staff = this.parts[partIndex].staves[staffIndex];
      let rStart = -1;

      for (let i = measureIndex; i >= 0; i--) {
        const m = staff.measures[i];

        if (m?.multiMeasureRestCount !== undefined) {
          if (i + m.multiMeasureRestCount > measureIndex) {
            rStart = i;
          }
          break;
        }
      }

      if (rStart !== -1) {
        for (let sIdx = 0; sIdx < newParts[partIndex].staves.length; sIdx++) {
          if (rStart === measureIndex && sIdx === staffIndex) {
            measureToUse = measureToUse.withMultiMeasureRestCount(undefined);
          } else {
            const m = newParts[partIndex].staves[sIdx].measures[rStart];

            if (m?.multiMeasureRestCount !== undefined) {
              newParts[partIndex] = newParts[partIndex].replaceMeasure(
                sIdx,
                rStart,
                m.withMultiMeasureRestCount(undefined),
              );
            }
          }
        }
      }
    }

    newParts[partIndex] = newParts[partIndex].replaceMeasure(
      staffIndex,
      measureIndex,
      measureToUse,
    );
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      newParts,
      this.bpm,
      this.tempoDuration,

      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  deleteNote(
    partIndex: number,
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    voiceIndex: number = 0,
    pitchIndex?: number,
    preserveMeasureGaps: boolean = false,
  ): Score {
    staffIndex = this.resolveStaffIndex(partIndex, staffIndex);
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    const measure = this.parts[partIndex].staves[staffIndex].measures[measureIndex];
    const ts = this.getTimeSignatureAt(measureIndex);
    const updatedMeasure = measure.deleteNote(noteIndex, voiceIndex, pitchIndex, ts);
    return this.replaceMeasure(
      partIndex,
      staffIndex,
      measureIndex,
      updatedMeasure,
      !preserveMeasureGaps,
    );
  }

  changeNoteDuration(
    partIndex: number,
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    newDuration: Duration,
    dotCount: number = 0,
    voiceIndex: number = 0,
    preserveMeasureGaps: boolean = false,
  ): Score {
    staffIndex = this.resolveStaffIndex(partIndex, staffIndex);
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    const measure = this.parts[partIndex].staves[staffIndex].measures[measureIndex];
    const ts = this.getTimeSignatureAt(measureIndex);
    const updatedMeasure = measure.changeNoteDuration(
      noteIndex,
      newDuration,
      dotCount,
      voiceIndex,
      preserveMeasureGaps,
      ts,
    );
    if (updatedMeasure === measure) return this;
    return this.replaceMeasure(
      partIndex,
      staffIndex,
      measureIndex,
      updatedMeasure,
      !preserveMeasureGaps,
    );
  }

  decreaseSelectionNoteDurations(
    selection: {
      partIndex: number;
      staffIndex: number;
      measureIndex: number;
      noteIndex: number;
      voiceIndex?: number;
    }[],
  ): Score {
    if (selection.length === 0) return this;

    const seen = new Set<string>();
    const uniqueSelection = selection.filter((sel) => {
      const key = `${sel.partIndex}-${sel.staffIndex}-${sel.measureIndex}-${sel.voiceIndex || 0}-${sel.noteIndex}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const grouped = new Map<
      string,
      {
        partIndex: number;
        staffIndex: number;
        measureIndex: number;
        notes: { noteIndex: number; voiceIndex: number }[];
      }
    >();

    for (const sel of uniqueSelection) {
      const key = `${sel.partIndex}-${sel.staffIndex}-${sel.measureIndex}`;

      if (!grouped.has(key)) {
        grouped.set(key, {
          partIndex: sel.partIndex,
          staffIndex: sel.staffIndex,
          measureIndex: sel.measureIndex,
          notes: [],
        });
      }
      grouped.get(key)!.notes.push({
        noteIndex: sel.noteIndex,
        voiceIndex: sel.voiceIndex || 0,
      });
    }

    return Array.from(grouped.values()).reduce((accScore, group) => {
      const { partIndex, staffIndex, measureIndex, notes } = group;
      const part = accScore.parts[partIndex];
      if (!part) return accScore;
      const staff = part.staves[staffIndex];
      if (!staff) return accScore;
      const measure = staff.measures[measureIndex];
      if (!measure) return accScore;

      const ts = accScore.getTimeSignatureAt(measureIndex);

      const notesByVoice = new Map<number, number[]>();

      for (const n of notes) {
        if (!notesByVoice.has(n.voiceIndex)) {
          notesByVoice.set(n.voiceIndex, []);
        }
        notesByVoice.get(n.voiceIndex)!.push(n.noteIndex);
      }

      let updatedMsr = measure;

      for (const [vIdx, noteIndices] of notesByVoice.entries()) {
        const sortedAsc = Array.from(new Set(noteIndices)).sort((a, b) => a - b);
        if (sortedAsc.length === 0) continue;

        const blocks: number[][] = [];
        let currentBlock: number[] = [sortedAsc[0]];

        for (let i = 1; i < sortedAsc.length; i++) {
          if (sortedAsc[i] === sortedAsc[i - 1] + 1) {
            currentBlock.push(sortedAsc[i]);
          } else {
            blocks.push(currentBlock);
            currentBlock = [sortedAsc[i]];
          }
        }
        blocks.push(currentBlock);

        const voice = [...(updatedMsr.getVoice(vIdx) || [])];

        for (let bIdx = blocks.length - 1; bIdx >= 0; bIdx--) {
          const block = blocks[bIdx];
          const nEnd = block[block.length - 1];
          /**
           * Time freed by the halving, in *written* note values.
           *
           * Halving works on what is written rather than on what sounds, which for an ordinary
           * note is the same number and for a tuplet note is not. A triplet quaver sounds a
           * third of a beat; halving that gives a sixth, which no note value can spell, so the
           * old code wrote the nearest one it could find — a demisemiquaver — and then the
           * tuplet multiplied *that* by two thirds as well. The note came out a quarter of its
           * old length instead of a half, the bar no longer added up, and the leftover was
           * handed to a rest filler that cannot place anything at a third-of-a-beat offset, so
           * it emitted its smallest rest over and over. Halving the written value instead keeps
           * the arithmetic inside the tuplet: a triplet quaver becomes a triplet semiquaver.
           */
          let freedWritten = 0;
          /** The tuplet the freed time belongs to, when the whole block shares one. */
          let freedTuplet: Tuplet | undefined;
          let freedTupletMixed = false;

          for (const nIdx of block) {
            const noteSet = voice[nIdx];
            if (!noteSet) continue;

            const writtenDur = calculateDurationValue(
              noteSet.notes[0].duration,
              noteSet.notes[0].dotCount,
            );
            const halvedWritten = writtenDur / 2;
            if (halvedWritten < 0.015625) continue;

            const decomposed = decomposeDuration(halvedWritten);
            if (decomposed.length === 0) continue;

            const tuplet = noteSet.tuplet;
            if (freedTuplet === undefined) freedTuplet = tuplet;
            else if (!sameTupletRatio(freedTuplet, tuplet)) freedTupletMixed = true;

            voice[nIdx] = noteSet.withDuration(decomposed[0].duration, decomposed[0].dotCount);
            freedWritten += writtenDur - halvedWritten;
          }

          if (freedWritten > 0.001) {
            // One place knows how to spell a gap: `Measure.restsForGap`, which writes it in
            // the group's own values when it falls inside a tuplet and against the beat when
            // it does not. `freedWritten` is counted in written values, so it is converted to
            // what that much time actually sounds before being handed over.
            const ratio =
              freedTuplet && !freedTupletMixed && freedTuplet.actual > 0
                ? freedTuplet.normal / freedTuplet.actual
                : 1;
            const freedRests = measure.restsForGap(
              freedWritten * ratio,
              voice.slice(0, nEnd + 1).reduce((sum, ns) => sum + ns.getDurationValue(), 0),
              ts,
              freedTupletMixed ? undefined : freedTuplet,
            );

            if (freedTuplet && !freedTupletMixed && voice[nEnd]?.tuplet?.type === 'stop') {
              // The rest now closes the run, so the note it follows hands the mark over rather
              // than the group being closed twice.
              voice[nEnd] = voice[nEnd].withTuplet({ ...voice[nEnd].tuplet!, type: 'middle' });
              if (freedRests.length > 0) {
                const lastIdx = freedRests.length - 1;
                freedRests[lastIdx] = freedRests[lastIdx].withTuplet({
                  ...freedRests[lastIdx].tuplet!,
                  type: 'stop',
                });
              }
            }
            voice.splice(nEnd + 1, 0, ...freedRests);
          }
        }

        updatedMsr = updatedMsr.withVoice(vIdx, voice).simplifyRests(vIdx, ts);
      }

      return accScore.replaceMeasure(partIndex, staffIndex, measureIndex, updatedMsr, true);
    }, this as Score);
  }

  increaseSelectionNoteDurations(
    selection: {
      partIndex: number;
      staffIndex: number;
      measureIndex: number;
      noteIndex: number;
      voiceIndex?: number;
    }[],
  ): Score {
    if (selection.length === 0) return this;

    const seen = new Set<string>();
    const uniqueSelection = selection.filter((sel) => {
      const key = `${sel.partIndex}-${sel.staffIndex}-${sel.measureIndex}-${sel.voiceIndex || 0}-${sel.noteIndex}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const grouped = new Map<
      string,
      {
        partIndex: number;
        staffIndex: number;
        measureIndex: number;
        notes: { noteIndex: number; voiceIndex: number }[];
      }
    >();

    for (const sel of uniqueSelection) {
      const key = `${sel.partIndex}-${sel.staffIndex}-${sel.measureIndex}`;

      if (!grouped.has(key)) {
        grouped.set(key, {
          partIndex: sel.partIndex,
          staffIndex: sel.staffIndex,
          measureIndex: sel.measureIndex,
          notes: [],
        });
      }
      grouped.get(key)!.notes.push({
        noteIndex: sel.noteIndex,
        voiceIndex: sel.voiceIndex || 0,
      });
    }

    let minMeasureIndex = Infinity;

    const updatedScore = Array.from(grouped.values()).reduce((accScore, group) => {
      const { partIndex, staffIndex, measureIndex, notes } = group;
      minMeasureIndex = Math.min(minMeasureIndex, measureIndex);

      const part = accScore.parts[partIndex];
      if (!part) return accScore;
      const staff = part.staves[staffIndex];
      if (!staff) return accScore;
      const measure = staff.measures[measureIndex];
      if (!measure) return accScore;

      const notesByVoice = new Map<number, number[]>();

      for (const n of notes) {
        if (!notesByVoice.has(n.voiceIndex)) {
          notesByVoice.set(n.voiceIndex, []);
        }
        notesByVoice.get(n.voiceIndex)!.push(n.noteIndex);
      }

      let updatedMsr = measure;

      for (const [vIdx, noteIndices] of notesByVoice.entries()) {
        const sortedIndices = [...noteIndices].sort((a, b) => b - a);
        const voice = [...(updatedMsr.getVoice(vIdx) || [])];

        for (const nIdx of sortedIndices) {
          const noteSet = voice[nIdx];
          if (!noteSet) continue;

          const currentDur = noteSet.getDurationValue();
          const doubledDur = currentDur * 2;
          const decomposed = decomposeDuration(doubledDur);
          if (decomposed.length === 0) continue;

          if (vIdx >= OSSIA_VOICE_OFFSET) {
            const ts = accScore.getTimeSignatureAt(measureIndex);
            updatedMsr = updatedMsr.changeNoteDuration(
              nIdx,
              decomposed[0].duration,
              decomposed[0].dotCount,
              vIdx,
              false,
              ts,
            );
          } else {
            const doubledNote = noteSet.withDuration(
              decomposed[0].duration,
              decomposed[0].dotCount,
            );
            voice[nIdx] = doubledNote;
          }
        }

        if (vIdx < OSSIA_VOICE_OFFSET) {
          updatedMsr = updatedMsr.withVoice(vIdx, voice);
        }
      }

      return accScore.replaceMeasure(partIndex, staffIndex, measureIndex, updatedMsr, false);
    }, this as Score);

    if (minMeasureIndex !== Infinity) {
      return updatedScore.reflow(minMeasureIndex, true);
    }

    return updatedScore;
  }

  resetMeasure(partIndex: number, staffIndex: number, measureIndex: number): Score {
    staffIndex = this.resolveStaffIndex(partIndex, staffIndex);
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    const staff = this.parts[partIndex]?.staves[staffIndex];
    if (!staff) return this;
    const oldMsr = staff.measures[measureIndex];
    if (!oldMsr) return this;

    const ts = this.getTimeSignatureAt(measureIndex);
    const targetDur = ts ? (ts.beats * 4) / ts.beatType : 4.0;
    const resetMsr = oldMsr
      .withVoices([[]])
      .fillVoiceWithRests(0, targetDur, ts)
      .simplifyRests(0, ts);

    return this.replaceMeasure(partIndex, staffIndex, measureIndex, resetMsr);
  }

  resetMeasureAllStaves(measureIndex: number): Score {
    return this.parts.reduce((accScore, part, pIdx) => {
      return part.staves.reduce((staffAcc, _, sIdx) => {
        return staffAcc.resetMeasure(pIdx, sIdx, measureIndex);
      }, accScore);
    }, this as Score);
  }

  moveNoteToVoice(
    partIndex: number,
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    fromVoiceIndex: number,
    toVoiceIndex: number,
  ): Score {
    staffIndex = this.resolveStaffIndex(partIndex, staffIndex);
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    const measure = this.parts[partIndex].staves[staffIndex].measures[measureIndex];
    if (!measure) return this;

    const ts = this.getTimeSignatureAt(measureIndex);
    const updatedMeasure = measure.moveNoteToVoice(fromVoiceIndex, noteIndex, toVoiceIndex, ts);
    return this.replaceMeasure(partIndex, staffIndex, measureIndex, updatedMeasure, true);
  }

  /**
   * Move a note to another staff of the same part, keeping its rhythmic position.
   *
   * This is what makes piano writing possible: a bass-clef run that climbs above
   * middle C belongs on the treble staff while still being the left hand's music.
   * The note leaves a rest behind, so both staves stay rhythmically complete, and
   * lands at the same onset on the destination — splitting a rest there if it has
   * to. Cross-staff beams already draw themselves once notes of one beam group sit
   * on two staves.
   *
   * Mirrored staves (the tablature view of a guitar part) share their music with
   * the staff they mirror, so moving between them would be meaningless; the
   * resolved indices are compared to catch that.
   */
  moveNoteToStaff(
    partIndex: number,
    fromStaffIndex: number,
    measureIndex: number,
    noteIndex: number,
    toStaffIndex: number,
    voiceIndex: number = 0,
  ): Score {
    const part = this.parts[partIndex];
    if (!part) return this;

    const from = this.resolveStaffIndex(partIndex, fromStaffIndex);
    const to = this.resolveStaffIndex(partIndex, toStaffIndex);
    if (from === to) return this;

    const fromStaff = part.staves[from];
    const toStaff = part.staves[to];
    if (!fromStaff || !toStaff) return this;

    const fromMeasure = fromStaff.measures[measureIndex];
    const toMeasure = toStaff.measures[measureIndex];
    if (!fromMeasure || !toMeasure) return this;

    const noteSet = fromMeasure.voices[voiceIndex]?.[noteIndex];
    if (!noteSet || noteSet.isRest) return this;

    const onset = fromMeasure.getNoteOffset(voiceIndex, noteIndex);
    const ts = this.getTimeSignatureAt(measureIndex);

    // Track origin staff so cross-staff notes can be cleanly reset back to their home staff.
    const originStaff = noteSet.homeStaffIndex ?? from;
    const isBackHome = originStaff === to;
    const preparedNoteSet = isBackHome
      ? noteSet.withHomeStaffIndex(undefined)
      : noteSet.withHomeStaffIndex(originStaff);

    const vacated = fromMeasure.deleteNote(noteIndex, voiceIndex);
    const landed = toMeasure.placeAtOnset(voiceIndex, onset, preparedNoteSet, ts);

    let updated = this.replaceMeasure(partIndex, from, measureIndex, vacated, true);
    updated = updated.replaceMeasure(partIndex, to, measureIndex, landed, true);
    return updated;
  }

  /**
   * Reset a cross-staff note back to its original home staff.
   */
  resetNoteToHomeStaff(
    partIndex: number,
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    voiceIndex: number = 0,
  ): Score {
    const part = this.parts[partIndex];
    if (!part) return this;
    const from = this.resolveStaffIndex(partIndex, staffIndex);
    const fromStaff = part.staves[from];
    if (!fromStaff) return this;
    const fromMeasure = fromStaff.measures[measureIndex];
    if (!fromMeasure) return this;
    const noteSet = fromMeasure.voices[voiceIndex]?.[noteIndex];
    if (!noteSet || noteSet.isRest || noteSet.homeStaffIndex === undefined) return this;

    return this.moveNoteToStaff(
      partIndex,
      from,
      measureIndex,
      noteIndex,
      noteSet.homeStaffIndex,
      voiceIndex,
    );
  }

  /**
   * Set or toggle cross-staff routing on a note without altering measure duration
   * or breaking beam groups.
   */
  setCrossStaff(
    partIndex: number,
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    direction?: 'up' | 'down',
    voiceIndex: number = 0,
  ): Score {
    const part = this.parts[partIndex];
    if (!part || part.staves.length < 2) return this;

    const resolvedStaff = this.resolveStaffIndex(partIndex, staffIndex);
    const staff = part.staves[resolvedStaff];
    if (!staff) return this;

    const measure = staff.measures[measureIndex];
    if (!measure) return this;

    const voice = measure.voices[voiceIndex];
    if (!voice || noteIndex < 0 || noteIndex >= voice.length) return this;

    const noteSet = voice[noteIndex];
    if (!noteSet || noteSet.isRest) return this;

    if (direction !== undefined) {
      const target = resolvedStaff + (direction === 'up' ? -1 : 1);
      if (target < 0 || target >= part.staves.length) return this;
    }

    // Toggle: if already in this direction, clear it
    const newDir = noteSet.crossStaff === direction ? undefined : direction;
    const updatedNoteSet = noteSet.withCrossStaff(newDir);
    const updatedMeasure = measure.replaceNoteSet(noteIndex, updatedNoteSet, voiceIndex);

    // Keep autoBeam false so existing beam group IDs are strictly preserved
    return this.replaceMeasure(partIndex, resolvedStaff, measureIndex, updatedMeasure, false);
  }

  pasteNotes(
    partIndex: number,
    staffIndex: number,
    measureIndex: number,
    noteIndex: number,
    notesToPaste: NoteSet[],
  ): Score {
    staffIndex = this.resolveStaffIndex(partIndex, staffIndex);
    if (partIndex < 0 || partIndex >= this.parts.length) return this;

    const state = {
      score: this as Score,
      mIdx: measureIndex,
      nIdx: noteIndex,
      queue: [...notesToPaste],
    };

    while (state.queue.length > 0) {
      const noteToPaste = state.queue.shift()!;
      const part = state.score.parts[partIndex];
      if (!part) break;
      const staff = part.staves[staffIndex];
      if (!staff || state.mIdx >= staff.measures.length) break;
      const measure = staff.measures[state.mIdx];

      if (state.nIdx >= measure.notes.length) {
        state.mIdx++;
        state.nIdx = 0;
        state.queue.unshift(noteToPaste);
        continue;
      }

      let available = 0;
      for (let i = state.nIdx; i < measure.notes.length; i++)
        available += measure.notes[i].getDurationValue();
      const needed = noteToPaste.getDurationValue();

      if (needed <= available + 0.001) {
        state.score = state.score.changeNoteDuration(
          partIndex,
          staffIndex,
          state.mIdx,
          state.nIdx,
          noteToPaste.duration,
          noteToPaste.dotCount,
        );
        state.score = state.score.replaceNote(
          partIndex,
          staffIndex,
          state.mIdx,
          state.nIdx,
          noteToPaste,
        );
        state.nIdx++;
      } else {
        const parts = decomposeDuration(available);

        if (parts.length === 0) {
          state.mIdx++;
          state.nIdx = 0;
          state.queue.unshift(noteToPaste);
          continue;
        }

        const fillPart = parts[0];
        const filledNote = noteToPaste
          .withDuration(fillPart.duration, fillPart.dotCount)
          .withTie(true);
        state.score = state.score.changeNoteDuration(
          partIndex,
          staffIndex,
          state.mIdx,
          state.nIdx,
          fillPart.duration,
          fillPart.dotCount,
        );
        state.score = state.score.replaceNote(
          partIndex,
          staffIndex,
          state.mIdx,
          state.nIdx,
          filledNote,
        );
        const remainderParts = decomposeDuration(needed - fillPart.val);
        const remainderNotes = remainderParts.map((p, idx) => {
          const isLast = idx === remainderParts.length - 1;
          return noteToPaste
            .withDuration(p.duration, p.dotCount)
            .withTie(isLast ? !!noteToPaste.notes[0].tie : true);
        });
        state.queue.unshift(...remainderNotes);
        state.nIdx++;
      }
    }
    return state.score;
  }

  /** The opening tempo. `tempoText` — *Adagio sostenuto* — is kept unless a new one is given. */
  withTempo(
    bpm: number,
    duration: Duration,
    dotCount: number = 0,
    tempoText: string = this.tempoText,
  ): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      bpm,
      duration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      tempoText,
      dotCount,
      withScoreTempoShown(this.layoutConfig),
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withTempoText(text: string): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      text,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withSwing(swing: boolean): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,

      this.copyright,
      this.lyricist,
      swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withLyricist(lyricist: string): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,

      this.copyright,
      lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withCopyright(copyright: string): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,

      copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  withParts(parts: Part[]): Score {
    const partIds = parts.map((p) => p.id);
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      parts,
      this.bpm,
      this.tempoDuration,

      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      sanitizeStaffGroups(this.staffGroups, partIds),
      sanitizeMixer(this.mixer, partIds),
      this.showOriginalPdf,
      this.isConcertPitch,
      sanitizeStageLayout(this.stageLayout, partIds),
    );
  }

  toJSON(): ScoreJSON {
    return {
      title: this.title,
      composer: this.composer,
      arranger: this.arranger,
      hasCoverPage: this.hasCoverPage,
      date: this.date,
      timeSignature: this.timeSignature,
      keySignature: this.keySignature,
      parts: this.parts.map((p) => p.toJSON()),
      bpm: this.bpm,
      tempoDuration: this.tempoDuration,
      copyright: this.copyright,
      lyricist: this.lyricist,
      swing: this.swing,
      subtitle: this.subtitle,
      genre: this.genre,
      tempoText: this.tempoText,
      tempoDotCount: this.tempoDotCount,
      layout: this.layoutConfig,
      measureMetadata: this.measureMetadata,
      dedication: this.dedication,
      // Omitted entirely for a score whose views are all still the derived defaults, so
      // untouched files keep the shape they had before views existed.
      ...(this.scoreViews.items.length > 0 || this.scoreViews.activeId || this.scoreViews.viewMode
        ? { views: this.scoreViews }
        : {}),
      // Same reasoning as views: a score with no bracket groups writes nothing.
      ...(this.staffGroups.length > 0 ? { staffGroups: this.staffGroups } : {}),
      // Likewise a mix left entirely at unity — nothing to say, so nothing written.
      ...(isDefaultMixer(this.mixer) ? {} : { mixer: this.mixer }),
      ...(this.showOriginalPdf !== undefined ? { showOriginalPdf: this.showOriginalPdf } : {}),
      ...(this.isConcertPitch !== undefined ? { isConcertPitch: this.isConcertPitch } : {}),
      // Only a stage someone actually rearranged is written.
      ...(isDefaultStageLayout(this.stageLayout) ? {} : { stage: this.stageLayout }),
    };
  }

  replacePart(partIndex: number, newPart: Part): Score {
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    const newParts = [...this.parts];
    newParts[partIndex] = newPart;
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      newParts,
      this.bpm,
      this.tempoDuration,

      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  addPart(newPart: Part): Score {
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      [...this.parts, newPart],
      this.bpm,
      this.tempoDuration,

      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  removePart(partIndex: number): Score {
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    const deletedPart = this.parts[partIndex];
    const newParts = this.parts.filter((_, i) => i !== partIndex);
    const newPartIds = newParts.map((p) => p.id);
    const newViews: ScoreViewsJSON = {
      ...this.scoreViews,
      activeId: this.scoreViews.activeId === deletedPart.id ? undefined : this.scoreViews.activeId,
      items: this.scoreViews.items
        .filter((item) => item.id !== deletedPart.id)
        .map((item) => ({
          ...item,
          ...(item.partIds ? { partIds: item.partIds.filter((id) => id !== deletedPart.id) } : {}),
        })),
    };

    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      newParts,
      this.bpm,
      this.tempoDuration,

      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      newViews,
      sanitizeStaffGroups(this.staffGroups, newPartIds),
      sanitizeMixer(this.mixer, newPartIds),
      this.showOriginalPdf,
      this.isConcertPitch,
      sanitizeStageLayout(this.stageLayout, newPartIds),
    );
  }

  replaceStaff(partIndex: number, staffIndex: number, newStaff: Staff): Score {
    if (partIndex < 0 || partIndex >= this.parts.length) return this;
    const newParts = [...this.parts];
    newParts[partIndex] = newParts[partIndex].replaceStaff(staffIndex, newStaff);
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      newParts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      this.measureMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  addMeasure(index: number, measure: Measure): Score {
    const newMetadata = [...this.measureMetadata];
    const defaultMeta: MeasureMetadata = {
      repeats: [],
      isPickup: false,
      systemBreak: false,
      pageBreak: false,
    };

    // Pad the metadata array if it's shorter than the insertion index
    while (newMetadata.length < index) {
      newMetadata.push({ ...defaultMeta });
    }

    if (index === 0) {
      defaultMeta.timeSignature = this.getTimeSignatureAt(0);
    }

    newMetadata.splice(index, 0, defaultMeta);

    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts.map((p) => p.addMeasure(index, measure)),
      this.bpm,
      this.tempoDuration,

      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      newMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  addMeasureAtTheEnd(): Score {
    const lastIndex = Math.max(0, this.getMeasureCount() - 1);
    const ts = this.getTimeSignatureAt(lastIndex);
    const emptyMeasure = new Measure([[]]).ensureIsValid(0, ts);

    return this.addMeasure(this.getMeasureCount(), emptyMeasure);
  }

  /**
   * Adds an empty measure at the end of the specified movement,
   * properly preserving movement page breaks and metadata boundaries.
   */
  addMeasureToEndOfMovement(movementIndex: number): { score: Score; newMeasureIndex: number } {
    const movements = this.getMovements();
    const movement = movements[movementIndex];

    if (!movement) {
      const newScore = this.addMeasureAtTheEnd();

      return { score: newScore, newMeasureIndex: this.getMeasureCount() };
    }

    const insertAt = movement.endMeasureIndex + 1;
    const ts = this.getTimeSignatureAt(movement.endMeasureIndex);
    const emptyMeasure = new Measure([[]]).ensureIsValid(0, ts);

    let updatedScore = this.addMeasure(insertAt, emptyMeasure);

    // Transfer pageBreak and systemBreak from the old end to the newly inserted end
    const oldEndMeta = this.measureMetadata[movement.endMeasureIndex];

    if (oldEndMeta?.pageBreak || oldEndMeta?.systemBreak) {
      updatedScore = updatedScore.withMeasureMetadata(movement.endMeasureIndex, {
        pageBreak: false,
        systemBreak: false,
      });
      updatedScore = updatedScore.withMeasureMetadata(insertAt, {
        pageBreak: oldEndMeta.pageBreak,
        systemBreak: oldEndMeta.systemBreak,
      });
    }

    return { score: updatedScore, newMeasureIndex: insertAt };
  }

  deleteMeasure(index: number): Score {
    if (this.getMeasureCount() <= 1) {
      return this.resetMeasureAllStaves(0);
    }

    const newMetadata = [...this.measureMetadata];
    let deletedTs: TimeSignature | undefined;

    if (index >= 0 && index < newMetadata.length) {
      deletedTs = newMetadata[index]?.timeSignature;
      newMetadata.splice(index, 1);
    }

    if (index === 0 && deletedTs && newMetadata.length > 0 && !newMetadata[0]?.timeSignature) {
      newMetadata[0] = { ...newMetadata[0], timeSignature: deletedTs };
    }

    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts.map((p) => p.deleteMeasure(index)),
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      newMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  deleteMeasures(startIndex: number, endIndex: number): Score {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let currentScore: Score = this;
    const start = Math.min(startIndex, endIndex);
    const end = Math.max(startIndex, endIndex);

    for (let i = end; i >= start; i--) {
      if (currentScore.getMeasureCount() <= 1) {
        currentScore = currentScore.resetMeasureAllStaves(0);
        break;
      }
      currentScore = currentScore.deleteMeasure(i);
    }
    return currentScore;
  }

  /**
   * Inserts one or more measures from a Kids-mode music block at the given
   * measure index.  The measures are appended across all staves/parts that
   * the score has, using the block's first-part measures for voice content and
   * inheriting the score's current time/key signature for subsequent staves.
   *
   * @param measures - Array of Measure objects to splice in.
   * @param atIndex  - Index to insert before.  Pass getMeasureCount() to append.
   */
  insertBlocks(measures: Measure[], atIndex: number): Score {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let currentScore: Score = this;
    const insertAt = Math.min(Math.max(0, atIndex), currentScore.getMeasureCount());

    for (let i = 0; i < measures.length; i++) {
      currentScore = currentScore.addMeasure(insertAt + i, measures[i]);
    }
    return currentScore;
  }

  getPlaybackSequence(): number[] {
    const measures = this.parts[0]?.staves[0]?.measures || [];
    const totalMeasures = measures.length;
    if (totalMeasures === 0) return [];

    // Scan metadata for roadmap directions
    let segnoIndex = -1;
    const codaIndices: number[] = [];
    let toCodaIndex = -1;

    for (let m = 0; m < totalMeasures; m++) {
      const dirs = this.measureMetadata[m]?.roadmapDirections || [];
      const sysText = this.measureMetadata[m]?.systemText || '';
      const allText = [...dirs, sysText];

      for (const d of allText) {
        const norm = d.toLowerCase().replace(/\s+/g, ' ');

        if (segnoIndex === -1 && (norm.includes('segno') || norm.includes('𝄋'))) {
          segnoIndex = m;
        }

        if (toCodaIndex === -1 && (norm.includes('to coda') || norm.includes('al coda'))) {
          toCodaIndex = m;
        }

        if (norm.includes('coda') || norm.includes('𝄌')) {
          if (
            !norm.includes('to coda') &&
            !norm.includes('al coda') &&
            !norm.includes('d.s.') &&
            !norm.includes('d.c.')
          ) {
            codaIndices.push(m);
          }
        }
      }
    }

    let jumpToCodaMeasure = toCodaIndex;
    let codaSectionMeasure = -1;

    if (codaIndices.length >= 2) {
      if (jumpToCodaMeasure === -1) jumpToCodaMeasure = codaIndices[0];
      codaSectionMeasure = codaIndices[codaIndices.length - 1];
    } else if (codaIndices.length === 1) {
      codaSectionMeasure = codaIndices[0];
    }

    const sequence: number[] = [];
    let i = 0;
    const startRepeatStack: number[] = [0]; // Implicit start at 0
    const iterationMap = new Map<number, number>(); // startMeasureIndex -> currentIteration
    iterationMap.set(0, 1);

    const repeatJumpCount = new Map<number, number>(); // endMeasureIndex -> count
    const executedRoadmapJumps = new Set<string>();
    let inRoadmapPass = false;

    let safetyCounter = 0;
    const MAX_SEQUENCE = 10000;
    let activeVoltaNumbers: number[] = [];
    let pendingPop = false;

    while (i < totalMeasures && safetyCounter < MAX_SEQUENCE) {
      safetyCounter++;

      const meta = this.measureMetadata[i] || {
        repeats: [],
        isPickup: false,
        systemBreak: false,
        pageBreak: false,
      };

      const dirs = meta.roadmapDirections || [];
      const sysText = meta.systemText || '';
      const allText = [...dirs, sysText];

      const hasDS = allText.some((d) => {
        const n = d.toLowerCase().replace(/\s+/g, ' ');
        return n.includes('d.s.') || n.includes('dal segno') || n.includes('dalsegno');
      });
      const hasDC = allText.some((d) => {
        const n = d.toLowerCase().replace(/\s+/g, ' ');
        return n.includes('d.c.') || n.includes('da capo') || n.includes('dacapo');
      });
      const hasFine = allText.some((d) => {
        const n = d.toLowerCase().trim();
        return n === 'fine' || n.endsWith(' fine');
      });
      const isToCoda =
        jumpToCodaMeasure === i ||
        allText.some((d) => {
          const n = d.toLowerCase().replace(/\s+/g, ' ');
          return n.includes('to coda') || n.includes('al coda');
        });

      // If we are in a roadmap pass (D.S. / D.C.) and hit a Coda jump:
      if (inRoadmapPass && isToCoda && codaSectionMeasure !== -1 && codaSectionMeasure !== i) {
        sequence.push(i);
        i = codaSectionMeasure;
        inRoadmapPass = false;
        activeVoltaNumbers = [];
        pendingPop = false;
        continue;
      }

      // If we are in a roadmap pass and hit Fine:
      if (inRoadmapPass && hasFine) {
        sequence.push(i);
        break;
      }

      // If we finished a repeat pass but the next measure still has a volta,
      // we delay popping the stack so the volta logic can see the correct iteration count.
      if (pendingPop && !meta.volta) {
        if (startRepeatStack.length > 1) {
          startRepeatStack.pop();
        }
        pendingPop = false;
      }

      // 1. Handle Start Repeat (only in normal pass, not in D.S. / D.C. pass)
      if (!inRoadmapPass && (meta.repeats || []).some((r) => r.type === 'start')) {
        if (startRepeatStack[startRepeatStack.length - 1] !== i) {
          startRepeatStack.push(i);
          iterationMap.set(i, 1);
        }
      }

      // 2. Identify current repetition context
      const currentStartIdx = startRepeatStack[startRepeatStack.length - 1];
      const iteration = iterationMap.get(currentStartIdx) || 1;

      // 3. Volta Logic
      if (meta.volta) {
        if (meta.volta.type === 'start' || meta.volta.type === 'both') {
          activeVoltaNumbers = meta.volta.numbers;
        }
      }

      const effectiveNumbers =
        meta.volta && meta.volta.numbers.length > 0 ? meta.volta.numbers : activeVoltaNumbers;

      const hasVoltaContext = meta.volta || activeVoltaNumbers.length > 0;
      const shouldSkip =
        !inRoadmapPass &&
        hasVoltaContext &&
        effectiveNumbers.length > 0 &&
        !effectiveNumbers.includes(iteration);

      if (!shouldSkip) {
        sequence.push(i);
      }

      // 4. Reset volta if stopped
      if (meta.volta && (meta.volta.type === 'stop' || meta.volta.type === 'both')) {
        activeVoltaNumbers = [];
      }

      // 5. Handle End Repeat (only in normal pass)
      const endRepeat = !inRoadmapPass && (meta.repeats || []).find((r) => r.type === 'end');

      if (endRepeat) {
        const maxTimes = endRepeat.times || 2;
        const currentCount = repeatJumpCount.get(i) || 0;

        if (currentCount + 1 < maxTimes) {
          repeatJumpCount.set(i, currentCount + 1);
          iterationMap.set(currentStartIdx, iteration + 1);
          i = currentStartIdx;
          activeVoltaNumbers = []; // Reset volta context when jumping back
          pendingPop = false;
          continue; // Jump back
        } else {
          // Finished this repeat group
          repeatJumpCount.set(i, 0);
          pendingPop = true;
          activeVoltaNumbers = [];
        }
      }

      // 6. Handle D.S. / D.C. Roadmap Jump (after repeat handling for this measure)
      if (hasDS && !executedRoadmapJumps.has(`DS_${i}`)) {
        executedRoadmapJumps.add(`DS_${i}`);
        inRoadmapPass = true;
        i = segnoIndex >= 0 ? segnoIndex : 0;
        activeVoltaNumbers = [];
        pendingPop = false;
        continue;
      }

      if (hasDC && !executedRoadmapJumps.has(`DC_${i}`)) {
        executedRoadmapJumps.add(`DC_${i}`);
        inRoadmapPass = true;
        i = 0;
        activeVoltaNumbers = [];
        pendingPop = false;
        continue;
      }

      i++;
    }
    return sequence;
  }

  withMeasureMetadata(measureIndex: number, updates: Partial<MeasureMetadata>): Score {
    const newMetadata = [...this.measureMetadata];

    while (newMetadata.length <= measureIndex) {
      newMetadata.push({ repeats: [], isPickup: false, systemBreak: false, pageBreak: false });
    }
    newMetadata[measureIndex] = { ...newMetadata[measureIndex], ...updates };
    return new Score(
      this.title,
      this.composer,
      this.keySignature,
      this.parts,
      this.bpm,
      this.tempoDuration,
      this.copyright,
      this.lyricist,
      this.swing,
      this.subtitle,
      this.genre,
      this.tempoText,
      this.tempoDotCount,
      this.layoutConfig,
      newMetadata,
      this.arranger,
      this.hasCoverPage,
      this.date,
      this.dedication,
      this.scoreViews,
      this.staffGroups,
      this.mixer,
      this.showOriginalPdf,
      this.isConcertPitch,
      this.stageLayout,
    );
  }

  /**
   * Marks (or unmarks) a measure as a pickup/anacrusis bar and adjusts its rests so its
   * written length matches `pickupDurationQuarters` (when enabling) or the full meter
   * (when disabling).
   */
  withPickupMeasure(
    measureIndex: number,
    isPickup: boolean,
    pickupDurationQuarters?: number,
  ): Score {
    const ts = this.getTimeSignatureAt(measureIndex);
    const barQuarters = (ts.beats * 4) / ts.beatType;
    const targetQuarters =
      isPickup &&
      typeof pickupDurationQuarters === 'number' &&
      pickupDurationQuarters > 0 &&
      pickupDurationQuarters < barQuarters - 0.001
        ? pickupDurationQuarters
        : undefined;

    const updated = this.withMeasureMetadata(measureIndex, { isPickup });

    const fitVoiceToPickup = (
      measure: Measure,
      voice: NoteSet[],
      target: number,
      measureTs: TimeSignature,
    ): NoteSet[] => {
      if (voice.length === 0 || voice.every((ns) => ns.isRest)) {
        return measure.decomposeToRests(target, 0, measureTs);
      }

      const next = [...voice];
      let total = next.reduce((sum, ns) => sum + ns.getDurationValue(), 0);

      while (total > target + 0.001 && next.length > 0 && next[next.length - 1].isRest) {
        const last = next.pop()!;
        total -= last.getDurationValue();
        if (total < target - 0.001) {
          next.push(...measure.decomposeToRests(target - total, total, measureTs));
          total = target;
          break;
        }
      }
      if (total < target - 0.001) {
        next.push(...measure.decomposeToRests(target - total, total, measureTs));
      }
      return next;
    };

    const newParts = updated.parts.map((part) => {
      const newStaves = part.staves.map((staff) => {
        if (staff.isMirror) return staff;
        const measure = staff.measures[measureIndex];
        if (!measure) return staff;

        let nextMeasure = measure.withPickup(isPickup);
        const measureTs = nextMeasure.timeSignature ?? ts;

        if (isPickup && targetQuarters !== undefined) {
          const voiceCount = Math.max(1, nextMeasure.voices.length);
          const newVoices: NoteSet[][] = [];

          for (let v = 0; v < voiceCount; v++) {
            const voice = nextMeasure.voices[v] ?? [];
            newVoices.push(fitVoiceToPickup(nextMeasure, voice, targetQuarters, measureTs));
          }
          nextMeasure = nextMeasure.withVoices(newVoices).autoBeam(measureTs);
        } else if (!isPickup) {
          const voiceCount = Math.max(1, nextMeasure.voices.length);

          for (let v = 0; v < voiceCount; v++) {
            nextMeasure = nextMeasure.ensureIsValid(v, measureTs);
          }
          nextMeasure = nextMeasure.autoBeam(measureTs);
        }

        const newMeasures = [...staff.measures];
        newMeasures[measureIndex] = nextMeasure;
        return staff.withMeasures(newMeasures);
      });
      return part.withStaves(newStaves);
    });

    return new Score(
      updated.title,
      updated.composer,
      updated.keySignature,
      newParts,
      updated.bpm,
      updated.tempoDuration,
      updated.copyright,
      updated.lyricist,
      updated.swing,
      updated.subtitle,
      updated.genre,
      updated.tempoText,
      updated.tempoDotCount,
      updated.layoutConfig,
      updated.measureMetadata,
      updated.arranger,
      updated.hasCoverPage,
      updated.date,
      updated.dedication,
      updated.scoreViews,
      updated.staffGroups,
      updated.mixer,
      updated.showOriginalPdf,
      updated.isConcertPitch,
      updated.stageLayout,
    );
  }

  withMeasureMarkingOffset(
    measureIndex: number,
    key: string,
    offset?: { dx: number; dy: number },
  ): Score {
    const meta = this.getMeasureMetadataAt(measureIndex);
    const next: Record<string, { dx: number; dy: number }> = { ...(meta.markingOffsets ?? {}) };

    if (!offset || (Math.abs(offset.dx) < 1e-4 && Math.abs(offset.dy) < 1e-4)) {
      delete next[key];
    } else {
      next[key] = { dx: Math.round(offset.dx * 100) / 100, dy: Math.round(offset.dy * 100) / 100 };
    }
    return this.withMeasureMetadata(measureIndex, {
      markingOffsets: Object.keys(next).length > 0 ? next : undefined,
    });
  }

  /**
   * Forces measures `[startMeasure..endMeasure]` (inclusive) onto a single locked system
   * (`Make Into System` / `Lock System`, `ENG-LOCK`).
   *
   * If `partIndex` is provided, writes to that part's `layoutOverrides` instead of global
   * `measureMetadata`.
   */
  makeIntoSystem(startMeasure: number, endMeasure: number, partIndex?: number): Score {
    const lo = Math.max(0, Math.min(startMeasure, endMeasure));
    const hi = Math.min(this.getMeasureCount() - 1, Math.max(startMeasure, endMeasure));
    if (lo > hi) return this;

    if (partIndex !== undefined && this.parts[partIndex]) {
      let part = this.parts[partIndex];

      if (lo > 0) {
        part = part.withLayoutOverride(lo - 1, { systemBreak: true, keepWithNext: false });
      }
      for (let m = lo; m < hi; m++) {
        part = part.withLayoutOverride(m, {
          systemBreak: false,
          pageBreak: false,
          keepWithNext: true,
        });
      }
      part = part.withLayoutOverride(hi, { systemBreak: true, keepWithNext: false });
      return this.replacePart(partIndex, part);
    }

    let updated = this.withMeasureMetadata(hi, { systemBreak: true, keepWithNext: false });

    if (lo > 0) {
      updated = updated.withMeasureMetadata(lo - 1, { systemBreak: true, keepWithNext: false });
    }
    for (let m = lo; m < hi; m++) {
      updated = updated.withMeasureMetadata(m, {
        systemBreak: false,
        pageBreak: false,
        keepWithNext: true,
      });
    }
    return updated;
  }

  /**
   * Clears system/page locks and breaks across `[startMeasure..endMeasure]` (`ENG-LOCK`).
   */
  unlockSystemRange(startMeasure: number, endMeasure: number, partIndex?: number): Score {
    const lo = Math.max(0, Math.min(startMeasure, endMeasure));
    const hi = Math.min(this.getMeasureCount() - 1, Math.max(startMeasure, endMeasure));
    if (lo > hi) return this;

    if (partIndex !== undefined && this.parts[partIndex]) {
      let part = this.parts[partIndex];

      for (let m = lo; m <= hi; m++) {
        part = part.withLayoutOverride(m, {
          systemBreak: false,
          pageBreak: false,
          keepWithNext: false,
        });
      }
      return this.replacePart(partIndex, part);
    }

    let updated = this.withMeasureMetadata(lo, {
      systemBreak: false,
      pageBreak: false,
      keepWithNext: false,
    });

    for (let m = lo + 1; m <= hi; m++) {
      updated = updated.withMeasureMetadata(m, {
        systemBreak: false,
        pageBreak: false,
        keepWithNext: false,
      });
    }
    return updated;
  }
}

export interface ScoreJSON {
  title: string;
  /** Bracket groupings — see `StaffGroup`. Validated on read by `sanitizeStaffGroups`. */
  staffGroups?: StaffGroup[];
  composer: string;
  arranger?: string;
  hasCoverPage?: boolean;
  date?: string;
  timeSignature?: TimeSignature;
  keySignature: KeySignature;
  parts: PartJSON[];
  bpm?: number;
  tempoDuration?: Duration;
  tempoDotCount?: number;
  tempoIsDotted?: boolean;
  copyright?: string;
  lyricist?: string;
  swing?: boolean;
  subtitle?: string;
  genre?: Genre;
  tempoText?: string;
  layout?: Partial<LayoutConfig>;
  measureMetadata?: MeasureMetadataJSON[];
  dedication?: string;
  /** Saved views (score / instrument groups / single parts) — see ScoreView. */
  views?: ScoreViewsJSON;
  /** Per-part faders, pans, mutes and reverb sends — see MixerJSON. */
  mixer?: MixerJSON;
  /** Conductor-mode seating arranged by hand — see StageLayoutJSON. */
  stage?: StageLayoutJSON;
  showOriginalPdf?: boolean;
  isConcertPitch?: boolean;
}

/** A layout that prints the score's tempo: setting one is asking to see it. */
function withScoreTempoShown(layout: Partial<LayoutConfig>): Partial<LayoutConfig> {
  if (!layout.hideScoreTempo) return layout;
  const { hideScoreTempo: _hidden, ...shown } = layout;
  return shown;
}
