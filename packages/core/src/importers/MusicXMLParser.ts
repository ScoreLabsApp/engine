import JSZip from 'jszip';

import { Instrument, getInstrumentByProgram, guessInstrumentByName } from '../models/Instrument.js';
import { Measure, MeasureJSON } from '../models/Measure.js';
import { NoteJSON } from '../models/Note.js';
import { NoteSetJSON } from '../models/NoteSet.js';
import { PartJSON } from '../models/Part.js';
import { ScoreJSON } from '../models/Score.js';
import { Staff, StaffJSON } from '../models/Staff.js';
import {
  Accidental,
  Arpeggio,
  Articulation,
  BarlineStyle,
  Bend,
  Bowing,
  BracketLine,
  Clef,
  Duration,
  Dynamic,
  FermataShape,
  FretboardBarre,
  FretboardDiagram,
  FretboardDot,
  Glissando,
  GlissandoType,
  GraceNote,
  Hairpin,
  HairpinType,
  Harmonic,
  HarmonicType,
  KeySignature,
  KeySignatureAccidental,
  Lyric,
  MixerChannel,
  MixerJSON,
  NoteheadDisplay,
  NoteheadShape,
  Ornament,
  Ottava,
  OttavaPlacement,
  OttavaType,
  Pedal,
  Placement,
  Repeat,
  Slur,
  StaffGroup,
  StaffGroupSymbol,
  StemDirection,
  Syllabic,
  Tempo,
  TieSpan,
  TimeSignature,
  Tuplet,
  Volta,
  calculateDurationValue,
  decomposeDuration,
  fermataShapeFromMusicXML,
  isDefaultMixer,
  keySignatureAccidentals,
  nearestTraditionalFifths,
  newStaffGroupId,
  withMixerChannel,
} from '../models/types.js';
import { InstrumentFamily } from '../types/InstrumentFamily.js';
import { InstrumentPreset } from '../types/InstrumentPreset.js';
import { LayoutConfig, PAPER_DIMENSIONS, PaperSize } from '../types/LayoutConfig.js';
import { MeasureMetadataJSON } from '../types/MeasureMetadata.js';
import { MusicXMLImportOptions } from '../types/MusicXMLImportOptions.js';
import { BarlineFermata } from '../types/Repeat.js';
import { Slide } from '../types/Slide.js';
import { toRomanNumeral } from '../utils/string.js';

/** The part of JSZip's `StreamHelper` used to inflate a zip entry chunk by chunk. */
interface JSZipStreamHelper {
  on(event: 'data', cb: (chunk: Uint8Array) => void): JSZipStreamHelper;
  on(event: 'error', cb: (err: Error) => void): JSZipStreamHelper;
  on(event: 'end', cb: () => void): JSZipStreamHelper;
  pause(): JSZipStreamHelper;
  resume(): JSZipStreamHelper;
}

interface JSZipEntryWithStream {
  internalStream(type: 'uint8array'): JSZipStreamHelper;
}

/**
 * Pixels to the millimetre on a page.
 *
 * Every paper size we stock is stated at 96 dpi, so this one number converts the millimetres
 * a MusicXML file measures itself in to the pixels we lay it out in, whatever the sheet.
 */
const PX_PER_MM = 96 / 25.4;

/** Standard tempo terms, optionally followed by a qualifier ("Adagio non troppo", "Allegro."). */
const TEMPO_TERM =
  /^(?:grave|largo|larghetto|lento|adagio|adagietto|andante|andantino|moderato|allegretto|allegro|vivace|vivacissimo|presto|prestissimo|tempo|sostenuto|maestoso|agitato|con moto|lively|slow|fast|moderate)\b.{0,30}$/i;

/** Matches chord symbols written as plain <words> directions instead of <harmony>. */
const CHORD_WORDS_REGEX =
  /^[A-G][b#♭♯]?(?:m|maj|min|dim|aug|sus\d?|add\d*|M|\+|°|ø)?\d*(?:b5)?(?:\/[A-G][b#♭♯]?)?$/;

/** A staff space, in the tenths MusicXML states every length in. */
const TENTHS_PER_STAFF_SPACE = 10;
/** The smallest and largest staff space a file's `<scaling>` is honoured at, in pixels. */
const MIN_FILE_STAFF_SPACE_PX = 3;
const MAX_FILE_STAFF_SPACE_PX = 16;

export type { MusicXMLImportOptions };

/**
 * MusicXML Parser
 *
 * Shared implementation for both frontend and backend.
 * Expects a DOMParser-compatible constructor in Node.js environments.
 */
/** What the `<part-list>` tells us about a part, before its music is read. */
interface PartListEntry {
  name: string;
  /** `false` when `<part-name print-object="no">` keeps the label off the page. */
  nameVisible: boolean;
  /** `<part-abbreviation>`, the name printed on every system after the first. */
  abbreviation?: string;
  /** The file wrote one and asked for it not to be printed: no fallback is invented. */
  abbreviationHidden?: boolean;
  instrument: Instrument;
  /** Level and stereo position from `<midi-instrument>`, absent when the file says nothing. */
  mix?: Partial<MixerChannel>;
  transposition?: number;
}

/** Same shape as `Part`'s own generator; imported parts need ids before the model exists. */
function newPartIdForImport(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ?? `part-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export class MusicXMLParser {
  private currentKeySignature: KeySignature = { fifths: 0 };
  /**
   * The next beam-group id, counted across the whole score rather than per part.
   *
   * A beam group is identified by this number alone, and the renderer treats one id appearing
   * on more than one staff as a *cross-staff* beam — which is a real thing inside a piano part.
   * So ids have to be unique between parts and shared within one. Restarting the counter at
   * each part made every part reuse 1, 2, 3…, and a four-part score then had hundreds of
   * collisions, each drawn as one beam stretched between two staves.
   */
  private nextBeamGroupId = 1;
  private currentBeats: number = 4;
  private currentBeatGroups: number[] | undefined = undefined;
  private currentBeatType: number = 4;
  private currentSymbol: 'common' | 'cut' | 'normal' = 'normal';
  private instrumentPitchMap = new Map<string, number>();
  private _domParser: DOMParser | unknown;
  private activeWedgeTypes = new Map<number, HairpinType>();
  /**
   * Worded hairpins still open, by staff and line number: `cresc.` or `dim.` followed by
   * `<dashes>`, which MusicXML writes as words and a line, and which is a hairpin in words.
   */
  private openTextHairpins = new Map<string, HairpinType>();
  /**
   * The staff a wedge's start actually went on, by the staff the file named for it — kept until
   * its stop, which may be a bar later. A start moved to the other staff (see `startInStream`)
   * takes its stop with it, or the two halves land on different staves and neither pairs.
   */
  private wedgeStaff = new Map<number, number>();
  /** The first bar's `<sound tempo>`, the playback tempo of a file that writes no metronome. */
  private openingSoundTempo: number | undefined;
  private hasOpeningMetronomeMark = false;
  /**
   * Whether a tuplet in this part has printed its figure yet.
   *
   * A file may suppress every tuplet number it writes — MuseScore does for the triplets of
   * Op. 27 — and a page of twelve eighths to a 4/4 bar with nothing to say they are triplets
   * asks the reader to work the metre out. Gould (*Behind Bars*, tuplets) allows the figure
   * to be dropped once a passage has established itself, not before it: the first tuplet of a
   * part is printed whatever the file says, and the file is obeyed from then on.
   */
  private tupletFigureShown = false;
  private options: MusicXMLImportOptions = {};
  private singleMeasureSplitOnsets: number[] | undefined = undefined;

  constructor(domParserInstance?: DOMParser | unknown) {
    this._domParser =
      domParserInstance || (typeof DOMParser !== 'undefined' ? new DOMParser() : null);
  }

  private querySelector(el: Element | Document, selector: string): Element | null {
    if (el.querySelector) return el.querySelector(selector);
    const parts = selector.split(' ');
    let current: unknown = el;

    for (const part of parts) {
      if (!current) return null;
      const results = (current as Element).getElementsByTagName(part);
      if (results.length === 0) return null;
      current = results[0];
    }
    return current as Element;
  }

  private getChildren(el: Element | Document): Element[] {
    const parent = el as unknown as ParentNode;
    if (parent.children) return Array.from(parent.children);
    return Array.from(el.childNodes).filter((node) => (node as Node).nodeType === 1) as Element[];
  }

  /**
   * The Unicode Private Use Area, which is where SMuFL puts its music glyphs.
   *
   * A codepoint in here is meaningless without the font it was written for, and a
   * `<words>` element is not where a music glyph belongs.
   */
  private static readonly PRIVATE_USE = /[-]/g;

  /** `<words>` that spell out a metronome mark rather than saying anything. */
  private static readonly METRONOME_IN_WORDS = /^[=\s\d.,()[\]]+$/;

  /**
   * The one instruction a direction's `<words>` runs spell, or `''` when they say nothing.
   *
   * MuseScore exports a metronome mark twice: as a real `<metronome>` element, and again as
   * `<words>` — a private-use codepoint standing in for the note glyph, then " = ", then the
   * number — so that a reader ignoring the element still sees something. We read the element,
   * so the copy is pure duplication; and the codepoint, drawn in a text face that has nothing
   * at U+ECA5, came out as a missing-glyph box printed just after the mark it duplicates.
   *
   * Worse than the box: the fragment took the measure's single free-text slot, and the real
   * direction that followed it — `sempre pp e senza sordino`, the whole character of the
   * movement — was dropped for want of somewhere to go.
   */
  /** The hairpin a line's words name, when they are nothing but `cresc.` or `dim.`. */
  private static hairpinWord(words: string | undefined): HairpinType | undefined {
    const w = words?.trim().toLowerCase();
    if (!w) return undefined;
    if (/^cresc(\.|endo)?$/.test(w)) return HairpinType.Crescendo;
    if (/^dim(\.|inuendo)?$/.test(w)) return HairpinType.Decrescendo;
    return undefined;
  }

  private static readWords(nodes: Element[]): string {
    const joined = nodes
      .map((n) => (n.textContent || '').replace(MusicXMLParser.PRIVATE_USE, ''))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();

    return MusicXMLParser.METRONOME_IN_WORDS.test(joined) ? '' : joined;
  }

  /**
   * Recombine a `<per-minute>` value that MuseScore split across `<metronome>` and the
   * immediately following `<direction-type><words>` (e.g. `<per-minute>7</per-minute>`
   * followed by `<words>6 (…</words>` alongside `<sound tempo="76"/>`).
   */
  private reconcileSplitPerMinute(
    metronome: Element,
    directionTypes: Element[],
    perMinuteText: string | null | undefined,
    bpm: number,
    duration: Duration,
    dotCount: number,
    soundTempo: number,
  ): { bpm: number; consumed?: { firstNode: Element; digits: string } } {
    const trimmed = (perMinuteText || '').trim();
    if (!/^\d+$/.test(trimmed)) return { bpm };

    const metroDtIdx = directionTypes.findIndex(
      (dt) => this.querySelector(dt, 'metronome') === metronome,
    );
    const nextDt = metroDtIdx >= 0 ? directionTypes[metroDtIdx + 1] : undefined;
    const nextWords = nextDt ? this.querySelectorAll(nextDt, 'words') : [];
    if (nextWords.length === 0) return { bpm };

    const nextWordsRaw = nextWords
      .map((n) => (n.textContent || '').replace(MusicXMLParser.PRIVATE_USE, ''))
      .join('');
    const match = nextWordsRaw.match(/^(\s*)(\d+)/);
    if (!match) return { bpm };

    const [, leadingSpace, trailingDigits] = match;
    const recombined = parseInt(trimmed + trailingDigits, 10);
    const beatQuarters = calculateDurationValue(duration, dotCount);
    const hasSoundTempo = Number.isFinite(soundTempo) && soundTempo > 0;

    const matchesSoundTempo =
      hasSoundTempo &&
      Math.abs(recombined * beatQuarters - soundTempo) <= 1 &&
      Math.abs(bpm * beatQuarters - soundTempo) > 1;
    const implausibleWithoutSound =
      !hasSoundTempo &&
      leadingSpace === '' &&
      bpm < 20 &&
      recombined >= 20 &&
      recombined <= 400 &&
      !/^\d+\s*(?:st|nd|rd|th)\b/i.test(nextWordsRaw);

    if (matchesSoundTempo || implausibleWithoutSound) {
      return {
        bpm: recombined,
        consumed: { firstNode: nextWords[0], digits: trailingDigits },
      };
    }

    return { bpm };
  }

  /**
   * Decide whether a staff's notes keep the stem directions the file gave them.
   *
   * On a staff with one voice the engine's own rule is the better one — it follows the note
   * furthest from the middle line and unifies a beam group, which is what `Behind Bars` asks
   * and what many exports get wrong. That is why `useOriginalStemDirections` is off by
   * default, and it stays off here.
   *
   * On a staff with two or more voices the file is the only thing that knows which voice is
   * the upper one. The engine's fallback there is the voice *number* — first voice up, second
   * down — which is the convention only when the writer followed it. MuseScore does not: in
   * Op. 27 the accompanying triplets are voice 1 and the melody above them voice 2, each with
   * an explicit `<stem>` saying so. Ranked by number, the melody was stemmed down through the
   * accompaniment and the two parts read as one tangled line.
   */
  private applyStemPolicy(voices: NoteSetJSON[][]): void {
    const sounding = voices.filter((v) => v.length > 0);
    if (this.options.useOriginalStemDirections || sounding.length > 1) return;

    for (const voice of voices) {
      for (const noteSet of voice) {
        for (const note of noteSet.notes) note.stemDirection = undefined;
      }
    }
  }

  /**
   * How much of a bar a voice has filled, in quarters.
   *
   * A tuplet note lasts less than it is written: three triplet eighths fill one beat, not one
   * and a half. Measured at face value, a bar of them looks overfull — or, on a staff carrying
   * only part of one, far shorter than it is.
   */
  /**
   * How far into its bar an element stands, in divisions: notes advance the count (a chord's
   * later notes do not), `<backup>` takes it back and `<forward>` on.
   */
  static divisionsBefore(children: Element[], target: Element): number {
    let divs = 0;

    for (const child of children) {
      if (child === target) break;
      const parts = Array.from(child.childNodes ?? []) as Element[];
      const duration = Number(parts.find((n) => n.nodeName === 'duration')?.textContent ?? 0);
      const isChord = parts.some((n) => n.nodeName === 'chord');

      if (child.nodeName === 'note' && !isChord) divs += duration || 0;
      else if (child.nodeName === 'backup') divs = Math.max(0, divs - (duration || 0));
      else if (child.nodeName === 'forward') divs += duration || 0;
    }

    return divs;
  }

  /** Where in the bar each staff's notes begin, in divisions (a chord's later notes not counted). */
  static staffOnsets(children: Element[]): Map<number, number[]> {
    const onsets = new Map<number, number[]>();
    let divs = 0;

    for (const child of children) {
      const parts = Array.from(child.childNodes ?? []) as Element[];
      const duration = Number(parts.find((n) => n.nodeName === 'duration')?.textContent ?? 0);
      const isChord = parts.some((n) => n.nodeName === 'chord');

      if (child.nodeName === 'note' && !isChord) {
        const staff = Number(parts.find((n) => n.nodeName === 'staff')?.textContent ?? 1) || 1;
        if (!onsets.has(staff)) onsets.set(staff, []);
        onsets.get(staff)!.push(divs);
        divs += duration || 0;
      } else if (child.nodeName === 'backup') divs = Math.max(0, divs - (duration || 0));
      else if (child.nodeName === 'forward') divs += duration || 0;
    }

    return onsets;
  }

  private static voiceQuarters(voice: NoteSetJSON[]): number {
    return voice.reduce((sum, noteSet) => {
      const first = noteSet.notes[0];
      const ratio = first.tuplet ? first.tuplet.normal / first.tuplet.actual : 1;

      return sum + calculateDurationValue(first.duration as Duration, first.dotCount || 0) * ratio;
    }, 0);
  }

  /**
   * The rests that fill a gap, written so that the beats of the bar can still be counted.
   *
   * `decomposeDuration` answers with the fewest symbols it can, which for the first three
   * beats of a 4/4 bar is a single dotted half rest — a rest the reader has to divide by hand
   * to find beat three. Gould (*Behind Bars*, rests) asks instead that rests show the metre:
   * in simple duple and quadruple time nothing but a full-bar rest may cross the middle of the
   * bar. A gap that crosses it is therefore split there first, giving the half and the quarter
   * an edition would print.
   */
  private static restsForGap(
    startQuarters: number,
    quarters: number,
    barQuarters: number,
  ): { duration: Duration; dotCount: number }[] {
    const end = startQuarters + quarters;
    const middle = barQuarters / 2;
    const fillsBar = startQuarters < 0.001 && Math.abs(quarters - barQuarters) < 0.001;
    // Only where the halves are themselves whole beats: 3/4 and 6/8 have no such midpoint, and
    // splitting them there would invent a rest tied across the beat it is meant to show.
    const splitsEvenly = Math.abs(middle - Math.round(middle)) < 0.001;

    if (!fillsBar && splitsEvenly && startQuarters < middle - 0.001 && end > middle + 0.001) {
      return [...decomposeDuration(middle - startQuarters), ...decomposeDuration(end - middle)];
    }

    return decomposeDuration(quarters);
  }

  private querySelectorAll(el: Element | Document, selector: string): Element[] {
    if (el.querySelectorAll) return Array.from(el.querySelectorAll(selector));
    const parts = selector.split(' ');

    if (parts.length === 1) {
      return Array.from(
        (
          el as unknown as { getElementsByTagName: (tag: string) => Element[] }
        ).getElementsByTagName(parts[0]),
      );
    }
    // Simple nested selector support (only two levels for now as needed)
    if (parts.length === 2) {
      const firstLevel = Array.from(
        (
          el as unknown as { getElementsByTagName: (tag: string) => Element[] }
        ).getElementsByTagName(parts[0]),
      );
      const results: Element[] = [];
      firstLevel.forEach((parent) => {
        const children = Array.from(
          (
            parent as unknown as { getElementsByTagName: (tag: string) => Element[] }
          ).getElementsByTagName(parts[1]),
        );
        results.push(...(children as Element[]));
      });
      return results;
    }
    return [];
  }

  private parseFromString(xmlString: string): Document {
    if (!this._domParser) {
      throw new Error(
        'No DOMParser available. Please provide one in the constructor for Node.js environments.',
      );
    }
    return (this._domParser as DOMParser).parseFromString(xmlString, 'application/xml');
  }

  /**
   * Largest score file an `.mxl` may unzip to. Big orchestral scores are a few tens of MB of XML;
   * the cap stops a small zip bomb from inflating until the process runs out of memory, since the
   * sizes a zip declares for its entries can be forged.
   */
  static MAX_MXL_ENTRY_BYTES = 64 * 1024 * 1024;

  /** Inflates one zip entry as text, giving up as soon as it passes `maxBytes`. */
  private static readZipEntryText(entry: JSZip.JSZipObject, maxBytes: number): Promise<string> {
    return new Promise((resolve, reject) => {
      // Decode each inflated chunk incrementally via streaming TextDecoder instead of
      // buffering all chunks and allocating one contiguous `new Uint8Array(total)` at
      // the end — large orchestral scores can otherwise hit `RangeError: Array buffer
      // allocation failed` under browser memory pressure.
      const decoder = new TextDecoder();
      const textParts: string[] = [];
      let total = 0;
      let settled = false;
      // `internalStream` is public JSZip API (it inflates in chunks) but missing from its typings.
      const stream = (entry as unknown as JSZipEntryWithStream).internalStream('uint8array');

      stream
        .on('data', (chunk: Uint8Array) => {
          if (settled) return;
          total += chunk.length;

          if (total > maxBytes) {
            settled = true;
            stream.pause();
            reject(new Error(`Invalid MXL: ${entry.name} unzips to more than ${maxBytes} bytes`));
            return;
          }
          try {
            const decoded = decoder.decode(chunk, { stream: true });
            if (decoded) textParts.push(decoded);
          } catch (err) {
            settled = true;
            stream.pause();
            reject(err);
          }
        })
        .on('error', (err: Error) => {
          if (settled) return;
          settled = true;
          reject(err);
        })
        .on('end', () => {
          if (settled) return;
          settled = true;
          try {
            const tail = decoder.decode();
            if (tail) textParts.push(tail);
            resolve(textParts.join(''));
          } catch (err) {
            reject(err);
          }
        })
        .resume();
    });
  }

  static async getXMLFromBinary(
    data: ArrayBuffer,
    domParser?: DOMParser | unknown,
  ): Promise<string> {
    const uint8 = new Uint8Array(data);

    if (uint8[0] === 0x50 && uint8[1] === 0x4b) {
      const zip = await JSZip.loadAsync(data);
      const containerEntry = zip.file('META-INF/container.xml');
      const containerXml = containerEntry
        ? await MusicXMLParser.readZipEntryText(containerEntry, 1024 * 1024)
        : undefined;
      if (!containerXml) throw new Error('Invalid MXL: Missing META-INF/container.xml');

      const _parser = domParser || (typeof DOMParser !== 'undefined' ? new DOMParser() : null);
      if (!_parser) throw new Error('No DOMParser available');

      const containerDoc = (_parser as DOMParser).parseFromString(containerXml, 'application/xml');
      const rootfile = new MusicXMLParser(_parser).querySelector(containerDoc, 'rootfile');
      const fullPath = rootfile?.getAttribute('full-path');
      if (!fullPath) throw new Error('Invalid MXL: Could not find main score file path');

      const scoreEntry = zip.file(fullPath);
      const scoreXml = scoreEntry
        ? await MusicXMLParser.readZipEntryText(scoreEntry, MusicXMLParser.MAX_MXL_ENTRY_BYTES)
        : undefined;
      if (!scoreXml) throw new Error(`Invalid MXL: Could not find file ${fullPath}`);
      return scoreXml;
    } else {
      const decoder = new TextDecoder();
      return decoder.decode(data);
    }
  }

  async parseBinary(data: ArrayBuffer, options?: MusicXMLImportOptions): Promise<ScoreJSON> {
    const scoreXml = await MusicXMLParser.getXMLFromBinary(data, this._domParser);
    return this.parse(scoreXml, options);
  }

  parse(xmlString: string, options?: MusicXMLImportOptions): ScoreJSON {
    this.options = options || {};
    this.instrumentPitchMap.clear();
    this.openingSoundTempo = undefined;
    this.hasOpeningMetronomeMark = false;
    this.singleMeasureSplitOnsets = undefined;

    // Strip potential BOM and leading garbage
    const firstBracket = xmlString.indexOf('<');

    if (firstBracket === -1) {
      const preview = xmlString.trim().substring(0, 50).replace(/\n/g, ' ');
      throw new Error(`Invalid MusicXML: No '<' found in content. Content: "${preview}..."`);
    }

    xmlString = xmlString.substring(firstBracket).trim();

    // Guard against XML External Entity (XXE) and SSRF attacks
    if (/<!ENTITY\s+\w+\s+SYSTEM/i.test(xmlString) || /<!ENTITY\s+\w+\s+PUBLIC/i.test(xmlString)) {
      throw new Error('Security Error: External entity declarations are forbidden.');
    }

    const doctypeMatch = xmlString.match(/<!DOCTYPE[^>]*>/i);

    if (doctypeMatch) {
      const doctype = doctypeMatch[0];

      if (/SYSTEM/i.test(doctype) && !/musicxml\.org|w3\.org/i.test(doctype)) {
        throw new Error('Security Error: Custom DTD system resolutions are forbidden.');
      }
    }

    const doc = this.parseFromString(xmlString);
    const parseError = this.querySelector(doc, 'parsererror');

    if (parseError) {
      const preview = xmlString.substring(0, 100).replace(/\n/g, ' ');
      throw new Error(
        `XML parsing error: ${parseError.textContent}. Content preview: "${preview}..."`,
      );
    }

    const root = doc.documentElement;
    if (root.tagName !== 'score-partwise') throw new Error(`Unsupported format: ${root.tagName}`);

    const title = this.parseTitle(doc);
    const subtitle = this.parseSubtitle(doc);
    const composer = this.parseComposer(doc);
    const lyricist = this.parseLyricist(doc);
    const copyright = this.parseCopyright(doc);
    const partInfo = this.parsePartList(doc);
    const parts = this.parseParts(doc, partInfo);
    this.detectAndApplyMovements(doc, parts);

    let globalBpm = 120;
    let globalTempoDuration = Duration.Quarter;
    let globalTempoIsDotted = false;
    let globalTempoText = '';
    let globalTempoDotCount = 0;

    if (parts.length > 0 && parts[0].staves.length > 0 && parts[0].staves[0].measures.length > 0) {
      const firstMeasure = parts[0].staves[0].measures[0];

      if (firstMeasure.tempo) {
        globalBpm = firstMeasure.tempo.bpm;
        globalTempoDuration = firstMeasure.tempo.duration;
        globalTempoText = firstMeasure.tempo.text || '';
        globalTempoDotCount = firstMeasure.tempo.dotCount || 0;
        globalTempoIsDotted = globalTempoDotCount > 0;
      } else if (this.openingSoundTempo !== undefined && this.openingSoundTempo > 0) {
        // No mark written, but the file says how fast to play it.
        globalBpm = Math.round(this.openingSoundTempo);
      }
    }

    // A file that writes no metronome mark opens with none: the tempo is only for playback.
    const opensWithoutTempoMark = !this.hasOpeningMetronomeMark;

    // Staff groups reference parts by id, and an imported part has none yet, so
    // ids are minted here and shared with the group parser below. `Part.fromJSON`
    // honours `PartJSON.id`, so these survive into the model.
    const partIds = parts.map((part) => {
      if (!part.id) part.id = newPartIdForImport();
      return part.id;
    });

    // The mixer is keyed by part id, and `<midi-instrument>` hangs off the part list, so
    // the two are joined here through the `<part>` elements' own ids — the same order
    // `parseParts` walked, which is what makes the index line up.
    let mixer: MixerJSON = { channels: {} };

    Array.from(this.querySelectorAll(doc, 'part')).forEach((partElement, index) => {
      const mix = partInfo.get(partElement.getAttribute('id') ?? '')?.mix;
      const partId = partIds[index];
      if (mix && partId) mixer = withMixerChannel(mixer, partId, mix);
    });

    const layout = this.parsePageLayout(doc);

    const measureCount = parts[0]?.staves[0]?.measures?.length || 0;
    const measureMetadata: MeasureMetadataJSON[] = [];

    for (let i = 0; i < measureCount; i++) {
      const m = parts[0]?.staves[0]?.measures[i];

      if (m) {
        measureMetadata.push({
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
          systemBlock: m.systemBlock,
          roadmapDirections: m.roadmapDirections,
          systemDistance: m.systemDistance,
          topSystemDistance: m.topSystemDistance,
          movementNumber: m.movementNumber,
          movementTitle: m.movementTitle,
        });
      }
    }

    // Preserve per-part polymeter when a secondary part specifies its own time signature
    if (parts.length > 1) {
      let scoreTs: TimeSignature = {
        beats: this.currentBeats,
        beatType: this.currentBeatType,
        symbol: this.currentSymbol !== 'normal' ? this.currentSymbol : undefined,
        beatGroups: this.currentBeatGroups,
      };

      for (let i = 0; i < measureCount; i++) {
        const metaTs = measureMetadata[i]?.timeSignature;
        if (metaTs) scoreTs = metaTs;
        for (let pIdx = 0; pIdx < parts.length; pIdx++) {
          for (const staff of parts[pIdx].staves) {
            const m = staff.measures[i];

            if (
              m?.timeSignature &&
              (m.timeSignature.beats !== scoreTs.beats ||
                m.timeSignature.beatType !== scoreTs.beatType ||
                JSON.stringify(m.timeSignature.beatGroups) !== JSON.stringify(scoreTs.beatGroups))
            ) {
              m.staffTimeSignature = m.timeSignature;
            }
          }
        }
      }
    }

    const score: ScoreJSON = {
      title,
      subtitle,
      composer,
      timeSignature: {
        beats: this.currentBeats,
        beatType: this.currentBeatType,
        symbol: this.currentSymbol !== 'normal' ? this.currentSymbol : undefined,
        beatGroups: this.currentBeatGroups,
      },
      keySignature: this.currentKeySignature,
      parts,
      staffGroups: (() => {
        const declared = MusicXMLParser.subBracketBracedSections(
          this.parsePartGroups(doc, partIds),
          parts,
        );
        return declared.length > 0 ? declared : MusicXMLParser.inferFamilyGroups(parts);
      })(),
      bpm: globalBpm,
      tempoDuration: globalTempoDuration,
      tempoText: globalTempoText,
      tempoDotCount: globalTempoDotCount || (globalTempoIsDotted ? 1 : 0),
      copyright,
      lyricist,
      isConcertPitch: this.parseConcertPitch(doc),
      ...(measureMetadata.length > 0 ? { measureMetadata } : {}),
      ...(isDefaultMixer(mixer) ? {} : { mixer }),
      ...(layout === undefined && !opensWithoutTempoMark
        ? {}
        : {
            layout: {
              ...(layout ?? {}),
              ...(opensWithoutTempoMark ? { hideScoreTempo: true } : {}),
            },
          }),
    };

    return this.postProcess(score);
  }

  /**
   * The whole text of a credit. A credit can be written as several runs of `<credit-words>`,
   * each with its own formatting — "(from ", *Il trovatore*, ")" — and reading only the first
   * printed Verdi's subtitle as "(from" (VER-T1).
   */
  private creditWords(credit: Element): string {
    return this.querySelectorAll(credit, 'credit-words')
      .map((w) => w.textContent ?? '')
      .join('')
      .trim();
  }

  private parseSubtitle(doc: Document): string {
    let subtitle = this.getText(doc.documentElement, 'movement-subtitle');
    if (subtitle) return subtitle;
    const work = this.querySelector(doc, 'work');

    if (work) {
      subtitle = this.getText(work, 'work-subtitle');
      if (subtitle) return subtitle;
      subtitle = this.getText(work, 'work-number');
      if (subtitle) return subtitle;
    }

    const credits = this.querySelectorAll(doc, 'credit');

    for (const credit of Array.from(credits)) {
      const type = this.querySelector(credit, 'credit-type');

      if (type?.textContent?.toLowerCase() === 'subtitle') {
        const words = this.creditWords(credit);
        if (words) return words;
      }
    }
    return '';
  }

  private parseTitle(doc: Document): string {
    for (const el of Array.from(this.querySelectorAll(doc.documentElement, 'work-title'))) {
      const text = el.textContent?.trim();
      if (text) return text;
    }

    for (const el of Array.from(this.querySelectorAll(doc.documentElement, 'movement-title'))) {
      const text = el.textContent?.trim();
      if (text) return text;
    }
    return 'Untitled';
  }

  private parseCopyright(doc: Document): string {
    const identification = this.querySelector(doc, 'identification');

    if (identification) {
      const rights = this.getText(identification, 'rights');
      if (rights) return rights;
    }

    const credits = this.querySelectorAll(doc, 'credit');

    for (const credit of Array.from(credits)) {
      const type = this.querySelector(credit, 'credit-type');

      if (
        type?.textContent?.toLowerCase() === 'rights' ||
        type?.textContent?.toLowerCase() === 'copyright'
      ) {
        const words = this.creditWords(credit);
        if (words) return words;
      }
    }
    return '';
  }

  private parseComposer(doc: Document): string {
    const creators = Array.from(this.querySelectorAll(doc, 'identification creator'));

    for (const creator of creators) {
      if (creator.getAttribute('type')?.toLowerCase() === 'composer') {
        return creator.textContent ?? 'Unknown';
      }
    }

    const untypedCreators = creators.filter((c) => !c.getAttribute('type'));

    // If no type="composer", but there is only one untyped creator, assume it's the composer
    if (untypedCreators.length === 1 && creators.length === 1) {
      return untypedCreators[0].textContent ?? 'Unknown';
    }

    // Check credits for composer type
    const credits = this.querySelectorAll(doc, 'credit');

    for (const credit of Array.from(credits)) {
      const type = this.querySelector(credit, 'credit-type');

      if (type?.textContent?.toLowerCase() === 'composer') {
        const words = this.creditWords(credit);
        if (words) return words;
      }
    }

    return untypedCreators.length > 0 ? (untypedCreators[0].textContent ?? 'Unknown') : 'Unknown';
  }

  private parseLyricist(doc: Document): string {
    const creators = Array.from(this.querySelectorAll(doc, 'identification creator'));

    for (const creator of creators) {
      const type = creator.getAttribute('type')?.toLowerCase();
      if (type === 'lyricist' || type === 'poet') return creator.textContent ?? '';
    }

    // Check credits for lyricist/poet type
    const credits = this.querySelectorAll(doc, 'credit');

    for (const credit of Array.from(credits)) {
      const type = this.querySelector(credit, 'credit-type')?.textContent?.toLowerCase();

      if (type === 'lyricist' || type === 'poet') {
        const words = this.creditWords(credit);
        if (words) return words;
      }
    }

    return '';
  }

  /**
   * Bracket groupings, from the `<part-group>` markers interleaved with
   * `<score-part>` in the part list.
   *
   * MusicXML writes them as start/stop events rather than as containers, so the
   * list is walked once keeping a stack of open groups and every part seen is
   * added to each group currently open.
   */
  private parsePartGroups(doc: Document, partIdOrder: string[]): StaffGroup[] {
    const partList = this.querySelector(doc, 'part-list');
    if (!partList) return [];

    const open = new Map<
      string,
      { symbol: string; name?: string; barlinesThrough?: boolean; partIds: string[] }
    >();
    const finished: StaffGroup[] = [];
    let seenParts = 0;

    for (const child of this.getChildren(partList)) {
      if (child.nodeName === 'part-group') {
        const number = child.getAttribute('number') ?? '1';

        if (child.getAttribute('type') === 'stop') {
          const group = open.get(number);

          if (group) {
            finished.push({
              id: newStaffGroupId(),
              symbol: this.mapGroupSymbol(group.symbol),
              partIds: group.partIds,
              name: group.name,
              ...(group.barlinesThrough !== undefined
                ? { barlinesThrough: group.barlinesThrough }
                : {}),
            });
            open.delete(number);
          }
        } else {
          const barlineAttr = (this.getText(child, 'group-barline') ?? '').trim().toLowerCase();
          const barlinesThrough =
            barlineAttr === 'yes' ? true : barlineAttr === 'no' ? false : undefined;
          open.set(number, {
            symbol: this.getText(child, 'group-symbol') || 'bracket',
            name: this.getText(child, 'group-name') || undefined,
            barlinesThrough,
            partIds: [],
          });
        }
      } else if (child.nodeName === 'score-part') {
        const id = partIdOrder[seenParts];
        seenParts++;
        if (id) for (const group of open.values()) group.partIds.push(id);
      }
    }

    return finished.filter((g) => g.partIds.length >= 2);
  }

  /**
   * The short name for a part the file gives none for: the instrument's own, where the part's
   * name is that instrument, with any desk or player number the name carries.
   *
   * Without this `Part` falls back to the first three letters: *Piano* printed `Pia.` and
   * *Violino I* `Vio.`, where the instrument table knows `Pno.` and `Vln.` A part named for a
   * character (*Rigoletto*) or in words the table does not share (*Flauto*) keeps the old
   * fallback rather than being given the wrong instrument's name.
   */
  static instrumentShortName(
    partName: string,
    instrument?: { name?: string; key?: string; shortName?: string },
  ): string | undefined {
    const short = instrument?.shortName;
    if (!short) return undefined;

    const lower = partName.toLowerCase();
    const words = `${instrument.name ?? ''} ${instrument.key ?? ''}`
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((word) => word.length >= 4);

    if (!words.some((word) => lower.includes(word.slice(0, 5)))) return undefined;

    const number = partName
      .split(/\s+/)
      .slice(1)
      .find((token) => /^([IVX]{1,4}|\d{1,2})\.?$/.test(token));

    return number ? `${short} ${number}` : short;
  }

  /**
   * Family brackets for a file that declares no `<part-group>` at all.
   *
   * Gould brackets each family of an ensemble score — woodwind, brass, percussion, strings,
   * and the singers — and joins the family's barlines, the singers' excepted so the words run
   * clear. A file with no groups printed a ten-part opera excerpt as ten loose staves with a
   * barline each. A run of two or more consecutive parts of one family is bracketed; a solo, a
   * piano trio or anything under three parts is left as it was, and a file that declares any
   * group at all is taken at its word.
   */
  static inferFamilyGroups(
    parts: { id?: string; instrument?: { family?: string }; staves?: unknown[] }[],
  ): StaffGroup[] {
    // One keyboard written as two parts — a staff each, the right hand and the left. Joined by
    // nothing, the most-viewed score in the library, a Für Elise exported as `Piano` and
    // `Klavier`, printed its hands as two loose staves with no brace. Two adjacent single-staff
    // keyboard parts in a file that declares no groups are one instrument: braced, with the
    // barlines through, as a keyboard's two staves always are.
    const keyboardHands: StaffGroup[] = [];
    const isHand = (part: (typeof parts)[number] | undefined) =>
      !!part?.id &&
      part.instrument?.family === InstrumentFamily.Keyboard &&
      (part.staves?.length ?? 0) === 1;

    for (let i = 0; i < parts.length - 1; i++) {
      if (!isHand(parts[i]) || !isHand(parts[i + 1])) continue;
      keyboardHands.push({
        id: newStaffGroupId(),
        symbol: StaffGroupSymbol.Brace,
        partIds: [parts[i].id!, parts[i + 1].id!],
        barlinesThrough: true,
      });
      i++;
    }

    if (parts.length < 3) return keyboardHands;

    const bracketed = new Set<string>([
      InstrumentFamily.Woodwind,
      InstrumentFamily.Brass,
      InstrumentFamily.Percussion,
      InstrumentFamily.String,
      InstrumentFamily.Voice,
    ]);
    const groups: StaffGroup[] = [];
    let run: { family: string; ids: string[] } | undefined;

    const close = () => {
      if (run && run.ids.length >= 2) {
        groups.push({
          id: newStaffGroupId(),
          symbol: StaffGroupSymbol.Bracket,
          partIds: run.ids,
          barlinesThrough: run.family !== InstrumentFamily.Voice,
        });
      }
      run = undefined;
    };

    for (const part of parts) {
      const family = part.instrument?.family;

      if (!part.id || !family || !bracketed.has(family)) {
        close();
        continue;
      }
      if (run?.family !== family) {
        close();
        run = { family, ids: [] };
      }
      run!.ids.push(part.id);
    }
    close();

    return [...keyboardHands, ...groups];
  }

  /**
   * A brace joins the staves of one player — a keyboard, a harp, a marimba. Files also brace
   * two *sections* together, the first and second violins of an orchestral score, and drawn
   * as written that is a piano's sign across two string parts, as tall as both staves and the
   * gap between (VER-G2). Inside a bracketed family, between parts of other instruments, it
   * is a sub-bracket (Gould, *Behind Bars* p. 519), which is what is kept.
   */
  private static subBracketBracedSections(groups: StaffGroup[], parts: PartJSON[]): StaffGroup[] {
    const byId = new Map(parts.map((part) => [part.id, part]));

    return groups.map((group) => {
      if (group.symbol !== StaffGroupSymbol.Brace) return group;
      // Only where the file sets the pair inside a family's bracket, which is what makes them
      // sections of it. A brace standing on its own is someone's choice, and is kept.
      const inFamily = groups.some(
        (other) =>
          other !== group &&
          other.symbol === StaffGroupSymbol.Bracket &&
          other.partIds.length > group.partIds.length &&
          group.partIds.every((id) => other.partIds.includes(id)),
      );
      if (!inFamily) return group;
      const allBraced = group.partIds.every((id) => {
        const instrument = byId.get(id)?.instrument as
          | { family?: string; sound?: string; key?: string }
          | undefined;

        return (
          instrument?.family === InstrumentFamily.Keyboard ||
          instrument?.family === InstrumentFamily.Synth ||
          instrument?.family === InstrumentFamily.Percussion ||
          instrument?.sound === InstrumentPreset.Harp ||
          instrument?.key === InstrumentPreset.Harp
        );
      });

      return allBraced ? group : { ...group, symbol: StaffGroupSymbol.SquareBracket };
    });
  }

  private mapGroupSymbol(symbol: string): StaffGroupSymbol {
    switch (symbol) {
      case 'brace':
        return StaffGroupSymbol.Brace;
      case 'line':
        return StaffGroupSymbol.Line;
      case 'square':
        return StaffGroupSymbol.SquareBracket;
      default:
        return StaffGroupSymbol.Bracket;
    }
  }

  /**
   * The page the file was engraved on: its paper size and its staff size.
   *
   * `<scaling>` says how many millimetres a number of tenths is worth, and a staff space is
   * ten tenths — so the file states its rastral exactly, in millimetres, and an engraved
   * edition of it uses that size. Our pages are all 96 dpi, so millimetres convert to pixels
   * by one constant whatever the paper.
   *
   * The paper comes with it, because the two only mean something together: a 1.76 mm staff is
   * a normal piano rastral on A4 and a miniature-score one on A3. Reading the size while
   * ignoring the sheet it was measured against would reproduce neither the note size nor the
   * number of bars in a line.
   *
   * Without any of this the size was whatever the viewer's auto-fit landed on, which only ever
   * asks whether a page overflows: for a short piece it grew the staff until one did, and
   * Mozart's K545 — a file asking for 1.59 mm — came out at 2.25 mm, two bars to a system
   * against the reference edition's four.
   */
  /**
   * What a `<dynamics>` element says: the mark it prints, and any words written with it.
   *
   * Its children are the marks themselves — `<p/>`, `<sf/>` — so a child's name is the
   * dynamic. `<other-dynamics>` is the exception: its *text* is the content. Taking its element
   * name as the dynamic, as this did, printed the words "other-dynamics" in bold italic where
   * the file had *dolente*, and kept only the first child, so `( p )` written as three children
   * lost its `p`. Text that spells a mark we can set is kept as that mark; brackets around a
   * mark are dropped with it; anything else is returned as words.
   */
  static readDynamics(dynamics: Element): { dynamic?: Dynamic; words?: string } {
    let dynamic: Dynamic | undefined;
    const words: string[] = [];

    const children = Array.from(dynamics.childNodes).filter(
      (node) => (node as Node).nodeType === 1,
    ) as Element[];

    for (const el of children) {
      const name = el.nodeName.toLowerCase();

      if (name !== 'other-dynamics') {
        dynamic ??= name as Dynamic;
        continue;
      }

      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!text) continue;

      if (/^[a-z]{1,6}$/.test(text) && /^[pmfsrzn]+$/.test(text) && !dynamic) {
        dynamic = text as Dynamic;
      } else {
        words.push(text);
      }
    }

    const joined = words.join(' ').trim();
    // A bracket on its own only encloses the mark it was written around.
    const onlyBrackets = /^[()[\]\s]*$/.test(joined);

    return { dynamic, words: joined && !(onlyBrackets && dynamic) ? joined : undefined };
  }

  private parsePageLayout(doc: Document): Partial<LayoutConfig> | undefined {
    const scaling = this.querySelector(doc, 'defaults scaling');
    if (!scaling) return undefined;

    const millimeters = this.getNumber(scaling, 'millimeters');
    const tenths = this.getNumber(scaling, 'tenths');
    if (!millimeters || !tenths) return undefined;

    /** Millimetres per tenth, the unit every other length in `<defaults>` is written in. */
    const mmPerTenth = millimeters / tenths;
    const staffLineSpacing = mmPerTenth * TENTHS_PER_STAFF_SPACE * PX_PER_MM;

    // A file with nonsense scaling should not be able to produce an unreadable page.
    // Half the smallest size we draw is not a small rastral but a wrong number.
    if (!Number.isFinite(staffLineSpacing) || staffLineSpacing < MIN_FILE_STAFF_SPACE_PX / 2) {
      return undefined;
    }

    // A size outside what we will draw is brought to the nearest one we will, not thrown away.
    // Discarding it — as this did for anything under 3 px — also discarded the paper, which is
    // read below with it: *The Nutcracker*'s full score asks for a 0.76 mm space on 216×355 mm
    // paper, and came out at the 9 px default on A4, three times the size, one system per page
    // with 32 of its 44 staves off the bottom of the sheet.
    const clamped = Math.min(
      MAX_FILE_STAFF_SPACE_PX,
      Math.max(MIN_FILE_STAFF_SPACE_PX, staffLineSpacing),
    );

    const layout: Partial<LayoutConfig> = {
      staffLineSpacing: Math.round(clamped * 100) / 100,
    };
    const paper = this.parsePaperSize(doc, mmPerTenth);

    return paper ? { ...layout, ...paper } : layout;
  }

  /** The nearest paper we stock to the one `<page-layout>` names, if it names a usable one. */
  private parsePaperSize(doc: Document, mmPerTenth: number): Partial<LayoutConfig> | undefined {
    const pageLayout = this.querySelector(doc, 'defaults page-layout');
    if (!pageLayout) return undefined;

    const widthTenths = this.getNumber(pageLayout, 'page-width');
    const heightTenths = this.getNumber(pageLayout, 'page-height');
    if (!widthTenths || !heightTenths || widthTenths <= 0 || heightTenths <= 0) return undefined;

    const width = Math.round(widthTenths * mmPerTenth * PX_PER_MM);
    const height = Math.round(heightTenths * mmPerTenth * PX_PER_MM);
    if (width < 200 || height < 200 || width > 4000 || height > 4000) return undefined;

    const orientation = width > height ? 'landscape' : 'portrait';

    // Snapped to a size we stock when it is one, so the page menu shows the sheet by name and
    // an export picks the right tray. A few millimetres of slack absorbs the rounding that a
    // file which stores its page in tenths has already been through.
    const SNAP_PX = 12;

    for (const [name, dims] of Object.entries(PAPER_DIMENSIONS) as [
      PaperSize,
      { width: number; height: number },
    ][]) {
      const w = orientation === 'landscape' ? dims.height : dims.width;
      const h = orientation === 'landscape' ? dims.width : dims.height;

      if (Math.abs(width - w) <= SNAP_PX && Math.abs(height - h) <= SNAP_PX) {
        return {
          paperSize: name,
          orientation,
          pageWidth: w,
          pageHeight: h,
          ...this.parsePageMargins(pageLayout, mmPerTenth, w, h),
        };
      }
    }

    return {
      paperSize: 'Custom',
      orientation,
      pageWidth: width,
      pageHeight: height,
      ...this.parsePageMargins(pageLayout, mmPerTenth, width, height),
    };
  }

  /**
   * The margins the file prints its page with.
   *
   * Stated per side, and in the same tenths as everything else in `<defaults>`. A file may
   * give a different set for odd and even pages; we print one frame, so the one marked for
   * both pages wins, and failing that the first stated.
   *
   * Ignored, our own frame was used instead — 13mm at the head against the 10 the Mozart file
   * asks for and the 5 of Op. 27, so every imported score was set lower on the page than its
   * publisher had it.
   */
  private parsePageMargins(
    pageLayout: Element,
    mmPerTenth: number,
    pageWidth: number,
    pageHeight: number,
  ): Partial<LayoutConfig> {
    const sets = this.querySelectorAll(pageLayout, 'page-margins');
    const margins = sets.find((m) => m.getAttribute('type') === 'both') ?? sets[0];
    if (!margins) return {};

    const side = (name: string): number | undefined => {
      const tenths = this.getNumber(margins, name);
      if (tenths === null || tenths === undefined || tenths < 0) return undefined;

      return Math.round(tenths * mmPerTenth * PX_PER_MM);
    };

    const marginTop = side('top-margin');
    const marginBottom = side('bottom-margin');
    const marginLeft = side('left-margin');
    const marginRight = side('right-margin');

    // A frame that leaves less than half the sheet to print on is not a frame, it is a bad
    // number, and the page is better off with our own.
    const vertical = (marginTop ?? 0) + (marginBottom ?? 0);
    const horizontal = (marginLeft ?? 0) + (marginRight ?? 0);
    if (vertical > pageHeight / 2 || horizontal > pageWidth / 2) return {};

    return {
      ...(marginTop === undefined ? {} : { marginTop }),
      ...(marginBottom === undefined ? {} : { marginBottom }),
      ...(marginLeft === undefined ? {} : { marginLeft }),
      ...(marginRight === undefined ? {} : { marginRight }),
    };
  }

  private parsePartList(doc: Document): Map<string, PartListEntry> {
    const partInfo = new Map<string, PartListEntry>();
    const scoreParts = this.querySelectorAll(doc, 'part-list score-part');

    for (const scorePart of Array.from(scoreParts)) {
      const id = scorePart.getAttribute('id');
      const name = this.getText(scorePart, 'part-name') || 'Part';
      // `print-object="no"` is the file saying this label stays off the page. Files that
      // split one instrument across two parts rely on it; ignoring it printed "Piano" and
      // "Klavier" down the left of a solo piano piece and indented the first system past them.
      const nameVisible =
        this.querySelector(scorePart, 'part-name')?.getAttribute('print-object') !== 'no';

      let instrument: Instrument | undefined;

      // Find first midi-instrument to determine main instrument
      const firstMidiInst = this.querySelector(scorePart, 'midi-instrument');

      if (firstMidiInst) {
        const programStr = this.getText(firstMidiInst, 'midi-program');

        if (programStr) {
          const program = parseInt(programStr);
          instrument = getInstrumentByProgram(Math.max(0, program - 1));
        }
      }

      // By name — the part's, then the instrument's. The program is a playback setting, and a
      // file whose sounds were reassigned keeps its names: the Nutcracker's trumpets carry
      // programs for a double bass and a harp, its first trombone a choir's, and were
      // bracketed, transposed and played as those. Where the name names another family than
      // the program, the name wins; where they agree the program stays, being the more
      // specific of the two (a muted trumpet, a string ensemble).
      //
      // Not a name that could mean something else: `Alto`, `Tenor`, `Bass`, `Soprano` are
      // voices, saxophones and a viola by turns, and there the program is the better witness.
      const named = [name, this.getText(scorePart, 'instrument-name') ?? '']
        .map((text) => ({ text, guess: guessInstrumentByName(text) }))
        .find(({ guess }) => guess.sound !== 'piano');
      // "Voice" itself, though, says what it is: Manrico, a tenor whose file names him `Voice`
      // with a bassoon's program, was played as a bassoon (VER-I1). And a part that sings words
      // (`<lyric>`) is a voice even when the arranger gave `Canto`, `Alto`, `Tenor`, `Basso` the
      // MIDI programs of an oboe, clarinet and bassoon for playback (`q126`, QUE-1).
      const partEl = id
        ? Array.from(this.querySelectorAll(doc, 'part')).find((p) => p.getAttribute('id') === id)
        : undefined;
      const hasLyrics = partEl ? this.querySelector(partEl, 'lyric') !== null : false;
      const ambiguous =
        !!named &&
        ((named.guess.family === InstrumentFamily.Voice &&
          !hasLyrics &&
          !/\b(voice|voix|voce|stimme|vocal)\b/i.test(named.text)) ||
          (named.guess.sound === InstrumentPreset.Viola && !/viol|bratsche/i.test(named.text)));

      if (
        named &&
        (!instrument ||
          instrument.sound === 'piano' ||
          (!ambiguous && instrument.sound !== named.guess.sound))
      ) {
        instrument = named.guess;
      }

      // Final default
      if (!instrument) {
        instrument = getInstrumentByProgram(0);
      }

      if (id) {
        // The short name the file gives for every system after the first — `Cl. Si♭`, not
        // the first three letters of *Clarinetto in Si♭*, which would name all three
        // clarinets of an opera score `Cla.`
        const abbrEl = this.querySelector(scorePart, 'part-abbreviation');
        const abbreviation =
          abbrEl && abbrEl.getAttribute('print-object') !== 'no'
            ? (abbrEl.textContent ?? '').replace(/\s+/g, ' ').trim() || undefined
            : undefined;

        let partTransposeSemitones: number | undefined = undefined;
        const partTranspose = this.querySelector(scorePart, 'for-part part-transpose');

        if (partTranspose) {
          const chromatic = this.getNumber(partTranspose, 'chromatic');

          if (chromatic !== null) {
            const octaveChange = this.getNumber(partTranspose, 'octave-change') || 0;
            partTransposeSemitones = chromatic + octaveChange * 12;
          }
        }

        partInfo.set(id, {
          name: name.trim(),
          nameVisible,
          abbreviation,
          abbreviationHidden: abbrEl?.getAttribute('print-object') === 'no',
          instrument,
          mix: this.parseMidiMix(firstMidiInst),
          transposition: partTransposeSemitones,
        });
      }

      const midiInstruments = this.querySelectorAll(scorePart, 'midi-instrument');

      for (const midiInst of Array.from(midiInstruments)) {
        const instId = midiInst.getAttribute('id');
        const unpitched = this.getNumber(midiInst, 'midi-unpitched');
        if (instId && unpitched !== null) this.instrumentPitchMap.set(instId, unpitched);
      }
    }
    return partInfo;
  }

  /**
   * The mix a `<midi-instrument>` carries, as a patch for that part's channel strip.
   *
   * Only what actually differs from a flat mix comes back, so a file that says nothing
   * about volume or pan imports with no mixer entry at all — and a score nobody mixed
   * survives a round trip through MusicXML unchanged.
   */
  private parseMidiMix(midiInst: Element | null): Partial<MixerChannel> | undefined {
    if (!midiInst) return undefined;

    const patch: Partial<MixerChannel> = {};
    const volume = this.getNumber(midiInst, 'volume');
    const pan = this.getNumber(midiInst, 'pan');

    if (volume !== null && Number.isFinite(volume)) {
      // MusicXML has no mute, so silence is written as volume 0. Reading it back as a
      // mute rather than a fader on the floor is both what our exporter meant by it and
      // the more useful of the two: a mute is one click to undo.
      if (volume <= 0) patch.muted = true;
      else if (Math.round(volume) !== 100) patch.volume = Math.round(volume);
    }

    // Degrees, -90 hard left through 90 hard right. MusicXML allows a full circle around
    // the listener; anything behind them folds onto the nearest side, because a score has
    // a stereo field rather than a sphere.
    if (pan !== null && Number.isFinite(pan) && Math.round(pan) !== 0) {
      patch.pan = Math.max(-100, Math.min(100, Math.round(pan / 0.9)));
    }

    return Object.keys(patch).length > 0 ? patch : undefined;
  }

  private parseConcertPitch(doc: Document): boolean {
    const concertScore = this.querySelector(doc, 'concert-score');

    if (concertScore) {
      const text = concertScore.textContent?.trim().toLowerCase();

      if (text === 'false' || text === '0' || text === 'no') {
        return false;
      }
      return true;
    }

    const concertPitch =
      this.querySelector(doc, 'concert-pitch') || this.querySelector(doc, 'concertpitch');

    if (concertPitch) {
      const text = concertPitch.textContent?.trim().toLowerCase();

      if (text === 'false' || text === '0' || text === 'no') {
        return false;
      }
      return true;
    }

    return false;
  }

  private parseParts(doc: Document, partInfo: Map<string, PartListEntry>): PartJSON[] {
    this.singleMeasureSplitOnsets = undefined;
    const isConcertScore = this.parseConcertPitch(doc);
    const parts: PartJSON[] = [];
    const partElements = this.querySelectorAll(doc, 'part');

    for (const partElement of Array.from(partElements)) {
      const id = partElement.getAttribute('id');
      const info = partInfo.get(id ?? '');
      const name = info?.name ?? 'Part';
      const instrument = info?.instrument;
      const transposeSemitones = this.parseTransposeSemitones(partElement);
      const effectiveTranspose =
        transposeSemitones !== null ? transposeSemitones : info?.transposition;
      const instrumentWithTranspose =
        instrument && effectiveTranspose !== undefined && effectiveTranspose !== null
          ? { ...instrument, transposition: effectiveTranspose }
          : instrument;
      const abbreviation =
        info?.abbreviation ??
        (info?.abbreviationHidden
          ? undefined
          : MusicXMLParser.instrumentShortName(name, instrument));

      let staves = this.parsePart(partElement);

      if (isConcertScore && instrumentWithTranspose?.transposition) {
        const trans = instrumentWithTranspose.transposition;
        staves = staves.map((staff) => {
          const s = Staff.fromJSON(staff);
          return s.transpose(-trans).toJSON();
        });
      }

      parts.push({
        name,
        ...(abbreviation ? { abbreviation } : {}),
        nameVisible: info?.nameVisible ?? true,
        staves,
        instrument: instrumentWithTranspose,
      });
    }
    return parts;
  }

  private detectAndApplyMovements(doc: Document, parts: PartJSON[]): void {
    if (parts.length === 0 || !parts[0].staves[0]) return;
    const firstPartEl = this.querySelector(doc, 'part');
    if (!firstPartEl) return;
    const measureElements = Array.from(this.querySelectorAll(firstPartEl, 'measure'));
    if (measureElements.length <= 1) return;

    interface DetectedMovement {
      measureIndex: number;
      title?: string;
      explicitRoman?: string;
    }

    const detected: DetectedMovement[] = [];
    let prevNum: number | null = null;
    let prevHadFinalBar = false;

    for (let mIdx = 0; mIdx < measureElements.length; mIdx++) {
      const mEl = measureElements[mIdx];
      const rawNum = mEl.getAttribute('number') || '';
      const parsedNum = parseInt(rawNum, 10);
      const num = Number.isNaN(parsedNum) ? null : parsedNum;

      // Check closing barline style (a final barline without repeat indicates movement end)
      let hasFinalBarWithoutRepeat = false;

      for (const bl of Array.from(this.querySelectorAll(mEl, 'barline'))) {
        const bs = this.getText(bl, 'bar-style');
        const hasRepeat = this.querySelector(bl, 'repeat') !== null;

        if ((bs === 'light-heavy' || bs === 'heavy-light' || bs === 'heavy-heavy') && !hasRepeat) {
          hasFinalBarWithoutRepeat = true;
        }
      }

      // Check for words that could serve as movement title / character
      let wordsTitle: string | undefined = undefined;

      for (const wordsEl of Array.from(this.querySelectorAll(mEl, 'words'))) {
        const txt = MusicXMLParser.readWords([wordsEl]).trim();

        if (
          txt &&
          !wordsTitle &&
          !/^(cresc|dim|p{1,4}|f{1,4}|mp|mf|rit|accel|dolce|legato|staccato|sempre|tenuto|espr)\b/i.test(
            txt,
          )
        ) {
          wordsTitle = txt;
        }
      }

      let isNewMovement = false;

      if (mIdx === 0) {
        isNewMovement = true;
      } else {
        if ((num === 1 || num === 0) && (prevNum === null || prevNum > 1 || prevHadFinalBar)) {
          isNewMovement = true;
        } else if (num !== null && prevNum !== null && num < prevNum) {
          isNewMovement = true;
        } else if (
          prevHadFinalBar &&
          (wordsTitle ||
            this.querySelector(mEl, 'attributes time') ||
            this.querySelector(mEl, 'attributes key') ||
            this.querySelector(mEl, 'direction sound'))
        ) {
          isNewMovement = true;
        }
      }

      if (isNewMovement) {
        let explicitRoman: string | undefined = undefined;
        let cleanTitle = wordsTitle;

        if (cleanTitle) {
          const romanMatch = cleanTitle.match(/^([IVXLCDM]+)[.\s\-:]+\s*(.*)$/i);

          if (romanMatch) {
            explicitRoman = romanMatch[1].toUpperCase();
            cleanTitle = romanMatch[2]?.trim() || undefined;
          }
        }
        detected.push({ measureIndex: mIdx, title: cleanTitle, explicitRoman });
      }

      prevNum = num;
      prevHadFinalBar = hasFinalBarWithoutRepeat;
    }

    if (detected.length <= 1) return;

    for (let k = 0; k < detected.length; k++) {
      const mvt = detected[k];
      const roman = mvt.explicitRoman || toRomanNumeral(k + 1);
      const mIdx = mvt.measureIndex;

      // 1) Force a page break and system break on the measure before the new movement
      if (k > 0) {
        const prevMIdx = mIdx - 1;

        for (const part of parts) {
          for (const staff of part.staves) {
            const prevMeasure = staff.measures[prevMIdx];

            if (prevMeasure) {
              prevMeasure.pageBreak = true;
              prevMeasure.systemBreak = true;
            }
          }
        }
      }

      // 2) Set movement number and title on the movement start measure
      for (const part of parts) {
        for (const staff of part.staves) {
          const currMeasure = staff.measures[mIdx];

          if (currMeasure) {
            currMeasure.movementNumber = roman;
            if (mvt.title) currMeasure.movementTitle = mvt.title;
          }
        }
      }
    }
  }

  private parseTransposeSemitones(partElement: Element): number | null {
    const transpose = this.querySelector(partElement, 'measure attributes transpose');
    if (!transpose) return null;

    const chromatic = this.getNumber(transpose, 'chromatic');
    if (chromatic === null) return null;

    const octaveChange = this.getNumber(transpose, 'octave-change') || 0;
    return chromatic + octaveChange * 12;
  }

  private parsePart(partElement: Element): StaffJSON[] {
    this.tupletFigureShown = false;
    const measureElements = Array.from(this.querySelectorAll(partElement, 'measure'));
    let numStaves = 1;

    // Scan for numStaves in all measures if first measure doesn't have it (robustness)
    for (const measure of measureElements) {
      const stavesNode = this.querySelector(measure, 'attributes staves');

      if (stavesNode) {
        numStaves = parseInt(stavesNode.textContent || '1');
        break;
      }
    }

    const staves: StaffJSON[] = Array.from({ length: numStaves }, () => ({
      clef: 'treble',
      measures: [],
    }));
    const staffClefs: Clef[] = Array(numStaves).fill(Clef.Treble);
    const lastVoicePerStaff: Map<number, string> = new Map();
    let divisions = 1;
    const initialClefsSet = Array(numStaves).fill(false);
    /** A clef written after a bar's last note: it takes effect at the next barline. */
    const deferredClefs = new Map<number, Clef>();
    /**
     * The octave shift in force on each staff, in semitones from sounding to written pitch.
     *
     * MusicXML's `<pitch>` under an `<octave-shift>` is the true, sounding pitch; ScoreLabs
     * stores the written one and sounds the ottava in playback. Stored as sounding, notes under
     * an 8va were drawn an octave too high — the ledger lines the sign exists to spare — and
     * played two octaves up.
     */
    const ottavaShift = new Map<number, number>();
    /** The kind of octave shift open on each staff, which its stop closes. */
    const ottavaOpenType = new Map<number, OttavaType>();
    /**
     * Which voice each open ottava was started on, and the last note read of every voice. An
     * ottava covers a voice's notes, and its stop goes on the last of them — not on the next
     * note in the file, which after a `<backup>` is the other hand's (EYE-O4).
     */
    const ottavaVoice = new Map<number, string>();
    const lastNoteOfVoice = new Map<string, NoteJSON>();

    for (const [mIdx, measureElement] of Array.from(measureElements).entries()) {
      let measureTimeSignature: TimeSignature | undefined;
      let measureKeySignature: KeySignature | undefined;
      let multiMeasureRestCount: number | undefined;
      let measureRepeatCount: number | undefined;
      let slashNotation: boolean | undefined;
      let unmetered: boolean | undefined;
      let isPickup = measureElement.getAttribute('implicit') === 'yes';
      let currentSystemDistance: number | undefined;
      let currentTopSystemDistance: number | undefined;
      const currentStaffDistances = new Map<number, number>();
      const explicitClefs: (Clef | undefined)[] = Array(numStaves).fill(undefined);
      for (const [idx, clef] of deferredClefs) explicitClefs[idx] = clef;
      deferredClefs.clear();

      const attributes = this.querySelector(measureElement, 'attributes');
      // Where in the bar the first `<attributes>` stands. Past the barline its clef is a change
      // between notes, read in the loop over the bar below — not the bar's own clef.
      const firstAttributesMidBar =
        !!attributes &&
        MusicXMLParser.divisionsBefore(this.getChildren(measureElement), attributes) > 0;

      if (attributes) {
        const divNode = this.querySelector(attributes, 'divisions');
        if (divNode) divisions = parseInt(divNode.textContent || '1');
        const keyElement = this.querySelector(attributes, 'key');
        const parsedKey = keyElement ? this.parseKeySignature(keyElement) : null;

        if (parsedKey) {
          this.currentKeySignature = parsedKey;
          measureKeySignature = parsedKey;
        }

        // An additive meter writes <beats>3+2</beats>, so the text is parsed
        // rather than read as a single number — `getNumber` would give up on it.
        const beatsText = this.getText(attributes, 'time beats') ?? '';
        const beatGroups = beatsText
          .split('+')
          .map((part) => Number(part.trim()))
          .filter((n) => Number.isInteger(n) && n > 0);
        const beats = beatGroups.length > 0 ? beatGroups.reduce((sum, n) => sum + n, 0) : null;
        const beatType = this.getNumber(attributes, 'time beat-type');
        const timeElement = this.querySelector(attributes, 'time');

        if (timeElement && this.querySelector(timeElement, 'senza-misura') !== null) {
          unmetered = true;
        } else if (beats !== null) {
          this.currentBeats = beats;
          this.currentBeatGroups = beatGroups.length > 1 ? beatGroups : undefined;
          if (beatType !== null) this.currentBeatType = beatType;

          let alternating: { beats: number; beatType: number } | undefined;

          if (timeElement) {
            const symAttr = timeElement.getAttribute('symbol');
            if (symAttr === 'common') this.currentSymbol = 'common';
            else if (symAttr === 'cut') this.currentSymbol = 'cut';
            else this.currentSymbol = 'normal';

            const allBeatsEls = this.querySelectorAll(timeElement, 'beats');
            const allBeatTypeEls = this.querySelectorAll(timeElement, 'beat-type');

            if (allBeatsEls.length >= 2 && allBeatTypeEls.length >= 2) {
              const altBeats = parseInt(allBeatsEls[1].textContent || '0', 10);
              const altBeatType = parseInt(allBeatTypeEls[1].textContent || '0', 10);

              if (altBeats > 0 && altBeatType > 0) {
                alternating = { beats: altBeats, beatType: altBeatType };
              }
            }
          }
          measureTimeSignature = {
            beats: this.currentBeats,
            beatType: this.currentBeatType,
            symbol: this.currentSymbol !== 'normal' ? this.currentSymbol : undefined,
            beatGroups: this.currentBeatGroups,
            ...(alternating ? { alternating } : {}),
          };
        }

        const clefElements = firstAttributesMidBar ? [] : this.querySelectorAll(attributes, 'clef');
        clefElements.forEach((clef) => {
          const numberAttrs = clef.getAttribute('number');
          const number = numberAttrs ? parseInt(numberAttrs) : 1;
          const sign = this.getText(clef, 'sign');

          if (sign && number <= numStaves) {
            const line = this.getNumber(clef, 'line') || 0;
            const octaveChange = this.getNumber(clef, 'clef-octave-change') || 0;
            const mapped = this.mapClef(sign, line, octaveChange);
            staffClefs[number - 1] = mapped;
            explicitClefs[number - 1] = mapped;
          }
        });
        const staffDetails = this.querySelectorAll(attributes, 'staff-details');
        staffDetails.forEach((sd) => {
          const number = parseInt(sd.getAttribute('number') || '1');
          if (number > numStaves) return;
          const lines = this.getNumber(sd, 'staff-lines');
          if (lines !== null) staves[number - 1].lineCount = lines;

          const staffSize = this.getNumber(sd, 'staff-size');

          if (staffSize !== null && staffSize > 0 && staffSize !== 100) {
            staves[number - 1].sizeScale = staffSize / 100;
          }

          const capo = this.getNumber(sd, 'capo');

          if (capo !== null && capo > 0) {
            staves[number - 1].capo = capo;
          }

          // <staff-tuning line="N"> gives the open pitch of each tablature string, with
          // line 1 the bottom line of the staff. Staff.tuning is stored in string-number
          // order instead (index 0 = string 1 = highest-sounding), matching Note.string.
          const tuningEls = this.querySelectorAll(sd, 'staff-tuning');

          if (tuningEls.length > 0) {
            const byLine = new Map<number, number>();
            tuningEls.forEach((tn) => {
              const line = parseInt(tn.getAttribute('line') || '0');
              const step = this.getText(tn, 'tuning-step');
              const octave = this.getNumber(tn, 'tuning-octave');
              if (!line || !step || octave === null) return;
              const alter = this.getNumber(tn, 'tuning-alter') ?? 0;
              byLine.set(line, this.pitchToMidi(step, octave, alter));
            });

            const stringCount = Math.max(...byLine.keys(), 0);
            const tuning: { midiNumber: number }[] = [];

            for (let line = stringCount; line >= 1; line--) {
              const midiNumber = byLine.get(line);
              if (midiNumber === undefined) break; // incomplete tuning: ignore it
              tuning.push({ midiNumber });
            }

            if (tuning.length === stringCount && stringCount > 0) {
              staves[number - 1].tuning = tuning;
            }
          }
        });

        const multipleRest = this.getNumber(attributes, 'measure-style multiple-rest');

        if (multipleRest !== null && multipleRest > 1) {
          multiMeasureRestCount = multipleRest;
        }

        // <measure-repeat> carries the number of bars being repeated, and is
        // written on the first bar of the group with type="start".
        const repeatEl = this.querySelector(attributes, 'measure-repeat');

        if (repeatEl && repeatEl.getAttribute('type') !== 'stop') {
          const bars = parseInt(repeatEl.textContent || '1', 10);
          if (Number.isFinite(bars) && bars > 0) measureRepeatCount = bars;
        }

        const slashEl = this.querySelector(attributes, 'measure-style slash');

        if (slashEl && slashEl.getAttribute('type') !== 'stop') {
          slashNotation = true;
        }
      }

      let measureTempo: Tempo | undefined = undefined;
      let rehearsalMark: string | undefined = undefined;
      let systemText: string | undefined = undefined;
      let systemBlock: string | undefined = undefined;
      const roadmapDirections: string[] = [];
      /**
       * A dynamic waiting for the next note on its staff. A `<direction>` sits at the current
       * position, which is where the *next* note begins; hanging it on the note before, as this
       * did, moved every mid-bar dynamic one note early — Rigoletto's *mf* on beat 3 printed
       * under the minim rest on beat 1.
       */
      const pendingDynamics = new Map<number, Dynamic>();
      const pendingOssiaVoices = new Map<number, NoteSetJSON[][]>();
      const pendingDivisiVoices = new Map<number, NoteSetJSON[][]>();
      const pendingPolymeterBars = new Map<number, number[]>();
      const pendingHarpPedals = new Map<number, number[]>();

      const { repeats, volta, barlineStyle, barlineFermata, openingBarlineFermata } =
        this.parseBarlines(measureElement);
      // Pre-compute voices that cross staves in this measure
      const crossStaffVoices = new Set<string>();

      if (numStaves > 1) {
        const notes = this.querySelectorAll(measureElement, 'note');
        const stavesByVoice = new Map<string, Set<number>>();

        for (const n of notes) {
          const s = Math.max(0, Math.min(numStaves - 1, (this.getNumber(n, 'staff') ?? 1) - 1));
          const v = this.getText(n, 'voice') || '1';
          if (!stavesByVoice.has(v)) stavesByVoice.set(v, new Set());
          stavesByVoice.get(v)!.add(s);
        }
        for (const [v, staves] of stavesByVoice) {
          if (staves.size > 1) crossStaffVoices.add(v);
        }
      }

      // Map of staffIndex -> Map of voiceId -> NoteSetJSON[]
      const staffVoices: Map<number, Map<string, NoteSetJSON[]>> = new Map();
      for (let i = 0; i < numStaves; i++) staffVoices.set(i, new Map());

      let currentMeasureDivs = 0;
      let lastStaffIdx = 0;
      let lastVoiceId = '1';
      /** Clef changes written between notes, waiting for the first note at their time. */
      const pendingClefs = new Map<number, { clef: Clef; divs: number }>();

      const children = this.getChildren(measureElement);
      let pendingChord: { symbol: string; diagram?: FretboardDiagram } | undefined = undefined;
      // <figured-bass> precedes the note it belongs to, like <harmony>.
      let pendingFiguredBass: string[] | undefined = undefined;
      let pendingRomanNumeral: string | undefined = undefined;
      let pendingStaffText:
        | { text: string; staffIdx: number; placement?: 'above' | 'below' }
        | undefined = undefined;
      const currentNoteSetMap: Map<
        string,
        { staffIdx: number; voiceId: string; notes: NoteJSON[]; extraNoteSets?: NoteSetJSON[] }
      > = new Map();
      const beamGroupIdMap: Map<number, number> = new Map();
      const beamGroupIdByVoice: Map<string, number> = new Map();
      const currentHairpins = new Map<number, Hairpin>();
      const lastNoteOnStaff = new Map<number, NoteJSON>();
      /**
       * A wedge start waiting for the next note in the file's stream, whatever its staff —
       * forgotten at a `<backup>` or `<forward>`, where the stream jumps in time.
       *
       * A wedge names a staff and goes on that staff's notes. Where the named staff has nothing
       * left in the bar, though — the Moonlight's bars 41–42 write the right hand's triplets on
       * the lower staff, the wedges between them still naming the upper — the start went on a
       * note a bar later and the stop on the bar's opening rest, and two wedges were drawn
       * across the system through the `p`. There the start takes the note it stands before in
       * the file, and its stop follows it to that staff (`wedgeStaff`). Only there: *Asturias*
       * alternates the staves note by note in one voice, and its wedges belong to the staff
       * they name, a semiquaver on.
       */
      const onsetsByStaff = MusicXMLParser.staffOnsets(children);
      let startInStream: number | undefined = undefined;
      /** Where in the bar that note stops sounding, in divisions. */
      const lastNoteEndOnStaff = new Map<number, number>();
      /**
       * An ottava's start waiting for its first note — the next one in the file, whatever staff
       * the direction names: a left-hand voice written on the upper staff is shifted by a
       * direction on the lower one (Chopin's Ballade, bar 253). Its stop goes on the last note
       * of that voice instead (`lastNoteOfVoice`).
       */
      let pendingOttava: { shift: Ottava; staff: number } | undefined = undefined;
      /**
       * A line's start or stop waiting for its note, by staff, with where in the bar it was
       * written. It goes on the next note of its own staff at or after that moment: a stop written
       * after the right hand's last note, taken by the next note in the file — the left hand's,
       * after the `<backup>` — never closed the right hand's line, which ran on to the end of
       * the piece.
       */
      const pendingBracketLines = new Map<number, { line: BracketLine; divs: number }>();
      /** The words of the `<direction>` a bracket shares, which are its label. */
      let pendingBracketText: string | undefined = undefined;
      // One object rather than two locals. The pedal state is written inside the `forEach`
      // below and has to be read again after it, and control-flow analysis does not follow
      // assignments into a callback: a local would read back as `undefined`, where a property
      // narrowing is reset by the call.
      const pedalCursor: {
        pending?: Pedal;
        staff: number;
        /** Where in the bar the mark was written, in divisions. */
        divs: number;
        firstAfter?: NoteJSON;
        /** The last note on each staff that took a pedal mark in this bar. */
        lastMarked: Map<number, NoteJSON>;
      } = { staff: 1, divs: 0, lastMarked: new Map() };

      /**
       * A `<forward>` whose rests have nowhere to go yet.
       *
       * `<forward>` skips time without writing notes; the gap it leaves is filled with rests.
       * Which voice those rests belong to is the question, and MusicXML answers it with the
       * element's own `<voice>` — or, when there is none, with the notes that *follow*: a
       * forward is written to get out of the way of what comes next. Reading it as the voice
       * that came *before* put a bar's worth of rests on the end of the voice that had just
       * finished, and left the voice the gap was cut for starting on beat one. In Op. 27's
       * fifth bar that is the melody itself, entering three beats early.
       */
      const forwardCursor: {
        pending?: { quarters: number; staffIdx?: number; voiceId?: string };
      } = {};
      let contiguousNoteCursor: { staffIdx: number; voiceId: string } | undefined = undefined;

      /**
       * Whether a gap in this voice prints its rests.
       *
       * A `<forward>` — or a voice that begins after the barline — writes no rest (MusicXML:
       * it moves the cursor, it does not print), and a second voice's gap is where the first
       * voice carries the music on its own. Printing rests there set two quaver rests on top of
       * each other in Corelli's Op. 4 No. 2, bar 13: the one the file wrote for the upper voice,
       * and one we made up for the lower. The staff's first voice is the exception, as it is in
       * the engravers that write these files: its gaps are the staff's own silence, and they
       * are printed.
       */
      const gapIsSilent = (voiceMap: Map<string, NoteSetJSON[]>, voiceId: string): boolean =>
        voiceMap.keys().next().value !== voiceId;

      /** Write a skipped span as rests into the voice it turned out to belong to. */
      const flushForward = (
        forward: { quarters: number; staffIdx?: number; voiceId?: string },
        fallbackStaffIdx: number,
        fallbackVoiceId: string,
      ): void => {
        const sIdx = forward.staffIdx ?? fallbackStaffIdx;
        const voiceId = forward.voiceId ?? fallbackVoiceId;
        const voiceMap = staffVoices.get(sIdx);
        if (!voiceMap) return;

        if (!voiceMap.has(voiceId)) voiceMap.set(voiceId, []);
        const voice = voiceMap.get(voiceId)!;
        const barQuarters = (this.currentBeats * 4) / this.currentBeatType;
        const hidden = gapIsSilent(voiceMap, voiceId) || crossStaffVoices.has(voiceId);

        voice.push(
          ...MusicXMLParser.restsForGap(
            MusicXMLParser.voiceQuarters(voice),
            forward.quarters,
            barQuarters,
          ).map((d) => ({
            notes: [
              {
                duration: d.duration,
                isRest: true,
                dotCount: d.dotCount,
                noteheadDisplay: hidden ? { hidden: true } : undefined,
              } as NoteJSON,
            ],
          })),
        );
      };

      children.forEach((child) => {
        if (child.nodeName === 'attributes') {
          // The bar's first `<attributes>` at the barline was read above. Any other — later in
          // the bar, or a second one — was dropped, and a clef change in it with it, so the
          // rest of the piece was read in the old clef.
          if (child === attributes && !firstAttributesMidBar) return;

          this.querySelectorAll(child, 'clef').forEach((clefEl) => {
            // `||`, not `??`: a DOM without the attribute may hand back '' rather than null.
            const number = parseInt(clefEl.getAttribute('number') || '1', 10);
            const sign = this.getText(clefEl, 'sign');
            if (!sign || !(number >= 1 && number <= numStaves)) return;

            const mapped = this.mapClef(
              sign,
              this.getNumber(clefEl, 'line') || 0,
              this.getNumber(clefEl, 'clef-octave-change') || 0,
            );
            staffClefs[number - 1] = mapped;

            if (currentMeasureDivs > 0) {
              pendingClefs.set(number - 1, { clef: mapped, divs: currentMeasureDivs });
            } else {
              explicitClefs[number - 1] = mapped;
            }
          });
          return;
        }

        if (child.nodeName === 'sound') {
          const soundTempo = parseFloat(child.getAttribute('tempo') || '');

          if (mIdx === 0 && Number.isFinite(soundTempo) && this.openingSoundTempo === undefined) {
            this.openingSoundTempo = soundTempo;
          }
          return;
        }

        if (child.nodeName === 'harmony' && this.querySelector(child, 'function')) {
          // `<function>` is functional analysis (a roman numeral), which is a
          // different thing from the `<root>`/`<kind>` of a chord symbol.
          const numeral = this.getText(child, 'function');
          if (numeral) pendingRomanNumeral = numeral;
        } else if (child.nodeName === 'figured-bass') {
          const figures = this.querySelectorAll(child, 'figure')
            .map((figure) => {
              const prefix = this.getText(figure, 'prefix') ?? '';
              const number = this.getText(figure, 'figure-number') ?? '';
              const sign =
                prefix === 'sharp'
                  ? '#'
                  : prefix === 'flat'
                    ? 'b'
                    : prefix === 'natural'
                      ? '\u266E'
                      : '';
              return `${sign}${number}`.trim();
            })
            .filter((f) => f.length > 0);

          if (figures.length > 0) pendingFiguredBass = figures;
        } else if (child.nodeName === 'harmony') {
          const harmonyData = this.parseHarmony(child);
          if (harmonyData) pendingChord = harmonyData;
        } else if (child.nodeName === 'direction') {
          const directionTypes = this.querySelectorAll(child, 'direction-type');
          const metronome = this.querySelector(child, 'metronome');

          const soundTempo = parseFloat(
            this.querySelector(child, 'sound')?.getAttribute('tempo') || '',
          );

          if (mIdx === 0 && Number.isFinite(soundTempo) && this.openingSoundTempo === undefined) {
            this.openingSoundTempo = soundTempo;
          }

          let consumedSplitDigits: { firstNode: Element; digits: string } | undefined;

          if (metronome) {
            if (mIdx === 0) this.hasOpeningMetronomeMark = true;
            const beatUnits = this.querySelectorAll(metronome, 'beat-unit');
            const beatUnit = beatUnits[0]?.textContent?.trim() || 'quarter';
            const perMinuteText = this.getText(metronome, 'per-minute');

            if (beatUnits.length >= 2 && !perMinuteText) {
              // Metric modulation: two <beat-unit> elements and no <per-minute>
              const children = this.getChildren(metronome);
              const secondIdx = children.indexOf(beatUnits[1]);
              const fromDots = children
                .slice(0, secondIdx)
                .filter((el) => el.nodeName === 'beat-unit-dot').length;
              const toDots = children
                .slice(secondIdx + 1)
                .filter((el) => el.nodeName === 'beat-unit-dot').length;
              const toUnit = this.mapDuration(beatUnits[1]?.textContent?.trim() || 'quarter');
              const fromUnit = this.mapDuration(beatUnit);
              measureTempo = {
                bpm: measureTempo?.bpm || 120,
                duration: fromUnit,
                dotCount: fromDots || undefined,
                text: measureTempo?.text,
                metricModulation: {
                  fromDuration: fromUnit,
                  fromDots: fromDots || undefined,
                  toDuration: toUnit,
                  toDots: toDots || undefined,
                },
              };
            } else {
              const duration = this.mapDuration(beatUnit);
              const dotCount = this.querySelectorAll(metronome, 'beat-unit-dot').length;
              const parsedBpm = parseInt(perMinuteText || '120', 10);
              const reconciled = this.reconcileSplitPerMinute(
                metronome,
                directionTypes,
                perMinuteText,
                parsedBpm,
                duration,
                dotCount,
                soundTempo,
              );
              consumedSplitDigits = reconciled.consumed;
              measureTempo = {
                bpm: reconciled.bpm,
                duration,
                dotCount,
                text: measureTempo?.text,
                metricModulation: measureTempo?.metricModulation,
              };
            }
          }

          const rehearsal = this.querySelector(child, 'rehearsal');
          if (rehearsal) rehearsalMark = rehearsal.textContent || undefined;
          // Several `<words>` inside one `<direction-type>` are one instruction split into
          // runs — a font change, a line break — so they are read as the one string they
          // spell. Separate `<direction-type>` elements are separate marks and stay apart.
          const wordsRuns = directionTypes
            .map((dt) => this.querySelectorAll(dt, 'words'))
            .filter((run) => run.length > 0);

          /*
           * Words sharing a `<direction>` with a bracket or dashes are that line's label, not
           * an instruction of their own — `sul pont.` followed by the line it runs along is
           * one mark. Read as two, the words were printed at the note and the line started
           * beside them with nothing to say.
           */
          const labelsALine =
            this.querySelector(child, 'bracket') !== null ||
            this.querySelector(child, 'dashes') !== null;

          if (labelsALine && wordsRuns.length > 0) {
            pendingBracketText = MusicXMLParser.readWords(wordsRuns[0]).trim() || undefined;
          }

          for (const wordsNodes of labelsALine ? [] : wordsRuns) {
            let wordsText = MusicXMLParser.readWords(wordsNodes);

            if (
              consumedSplitDigits &&
              wordsNodes[0] === consumedSplitDigits.firstNode &&
              wordsText.startsWith(consumedSplitDigits.digits)
            ) {
              const remainder = wordsText.slice(consumedSplitDigits.digits.length).trim();
              wordsText = MusicXMLParser.METRONOME_IN_WORDS.test(remainder) ? '' : remainder;
            }

            const normalizedWords = wordsText.toLowerCase();
            let roadmapWord: string | undefined;

            if (/\bd\.?\s*c\.?\b|\bdacapo\b/.test(normalizedWords)) {
              roadmapWord = 'D.C.';
            } else if (/\bd\.?\s*s\.?\b|\bdal segno\b|\bdalsegno\b/.test(normalizedWords)) {
              roadmapWord = 'D.S.';
            } else if (/\bto coda\b|\bal coda\b/.test(normalizedWords)) {
              roadmapWord = 'To Coda';
            } else if (/\bfine\b/.test(normalizedWords)) {
              roadmapWord = 'Fine';
            }

            if (!wordsText) {
              // Nothing legible: a duplicated metronome mark, and not a direction at all.
              continue;
            }

            // Which staff the instruction belongs to. MusicXML names it, and an instruction
            // on the lower staff of a piano part sits between the staves where it can be read
            // with the hand it speaks to — `sempre pp e senza sordino` under the right hand of
            // Op. 27, not floating above the whole system where we used to put every word.
            const wordsStaff = this.getNumber(child, 'staff');
            const wordsStaffIdx =
              wordsStaff === null || wordsStaff === undefined
                ? 0
                : Math.max(0, Math.min(numStaves - 1, wordsStaff - 1));

            // Which side of the staff the file asks for. "marcato il canto" under the left
            // hand of *Asturias* is written below its staff; read as the default `above` it
            // was set in the gap between the hands, on top of the right hand's low notes.
            const placementAttr = child.getAttribute('placement');
            const wordsPlacement =
              placementAttr === 'below' ? 'below' : placementAttr === 'above' ? 'above' : undefined;
            const wordsEnclosure = this.querySelector(child, 'words')?.getAttribute('enclosure');

            if (roadmapWord && !roadmapDirections.includes(roadmapWord)) {
              roadmapDirections.push(roadmapWord);
            } else if (wordsEnclosure && /^[A-Z\d]+$/.test(wordsText.trim()) && !rehearsalMark) {
              rehearsalMark = wordsText.trim();
            } else if (wordsEnclosure === 'rectangle' && !systemBlock) {
              systemBlock = wordsText.trim();
            } else if (TEMPO_TERM.test(wordsText)) {
              if (measureTempo && !measureTempo.text) {
                measureTempo.text = wordsText;
              } else if (!measureTempo) {
                const bpm =
                  mIdx === 0 && this.openingSoundTempo !== undefined
                    ? Math.round(this.openingSoundTempo)
                    : 120;
                measureTempo = { bpm, duration: Duration.Quarter, text: wordsText };
              }
            } else if (
              wordsPlacement !== 'below' &&
              CHORD_WORDS_REGEX.test(wordsText.trim()) &&
              !wordsEnclosure
            ) {
              pendingChord = { symbol: wordsText.trim() };
            } else if (wordsStaffIdx > 0 || (numStaves === 1 && wordsPlacement === 'below')) {
              // Carried to the next note on that staff, the way a chord symbol or a figured
              // bass is, so it is set where the passage it labels begins.
              pendingStaffText = {
                text: wordsText,
                staffIdx: wordsStaffIdx,
                placement: wordsPlacement,
              };
            } else if (!systemText) {
              systemText = wordsText;
            }
          }

          if (this.querySelector(child, 'segno') && !roadmapDirections.includes('𝄋 Segno')) {
            roadmapDirections.push('𝄋 Segno');
          }
          if (this.querySelector(child, 'coda') && !roadmapDirections.includes('𝄌 Coda')) {
            roadmapDirections.push('𝄌 Coda');
          }

          const harpPedalsEl = this.querySelector(child, 'harp-pedals');

          if (harpPedalsEl) {
            const sNum = this.getNumber(child, 'staff') || 1;
            const sIdx = Math.max(0, Math.min(numStaves - 1, sNum - 1));
            const stepOrder = ['D', 'C', 'B', 'E', 'F', 'G', 'A'];
            const pedals = [0, 0, 0, 0, 0, 0, 0];
            this.querySelectorAll(harpPedalsEl, 'pedal-tuning').forEach((pt) => {
              const step = (this.getText(pt, 'pedal-step') || '').trim().toUpperCase();
              const alter = this.getNumber(pt, 'pedal-alter') ?? 0;
              const idx = stepOrder.indexOf(step);

              if (idx >= 0) {
                pedals[idx] = alter < 0 ? -1 : alter > 0 ? 1 : 0;
              }
            });
            pendingHarpPedals.set(sIdx, pedals);
          }

          const otherDir = this.querySelector(child, 'other-direction');

          if (otherDir) {
            const rawOther = (otherDir.textContent ?? '').trim();
            const sNum = this.getNumber(child, 'staff') || 1;
            const sIdx = Math.max(0, Math.min(numStaves - 1, sNum - 1));

            if (rawOther.startsWith('ossia:')) {
              try {
                const parsedOssia = JSON.parse(rawOther.slice('ossia:'.length)) as NoteSetJSON[][];

                if (Array.isArray(parsedOssia) && parsedOssia.length > 0) {
                  pendingOssiaVoices.set(sIdx, parsedOssia);
                }
              } catch {
                // Ignore malformed ossia payload
              }
            } else if (rawOther.startsWith('divisi:')) {
              try {
                const parsedDivisi = JSON.parse(
                  rawOther.slice('divisi:'.length),
                ) as NoteSetJSON[][];

                if (Array.isArray(parsedDivisi) && parsedDivisi.length > 0) {
                  pendingDivisiVoices.set(sIdx, parsedDivisi);
                }
              } catch {
                // Ignore malformed divisi payload
              }
            } else if (rawOther.startsWith('polymeter-bars:')) {
              try {
                const parsedBars = JSON.parse(rawOther.slice('polymeter-bars:'.length)) as number[];

                if (Array.isArray(parsedBars) && parsedBars.length > 0) {
                  pendingPolymeterBars.set(sIdx, parsedBars);
                }
              } catch {
                // Ignore malformed polymeter-bars payload
              }
            }
          }

          const soundNode = this.querySelector(child, 'sound');

          if (soundNode) {
            if (soundNode.getAttribute('dacapo') === 'yes' && !roadmapDirections.includes('D.C.')) {
              roadmapDirections.push('D.C.');
            }
            if (
              soundNode.getAttribute('dalsegno') === 'yes' &&
              !roadmapDirections.includes('D.S.')
            ) {
              roadmapDirections.push('D.S.');
            }
            if (
              soundNode.getAttribute('tocoda') === 'yes' &&
              !roadmapDirections.includes('To Coda')
            ) {
              roadmapDirections.push('To Coda');
            }
            if (soundNode.getAttribute('fine') === 'yes' && !roadmapDirections.includes('Fine')) {
              roadmapDirections.push('Fine');
            }
          }

          const placeHairpin = (hp: Hairpin, staffNum: number) => {
            // If it's a stop, and we just had a note on this staff, attach it immediately.
            if (hp.placement === 'stop' && lastNoteOnStaff.has(staffNum)) {
              const moved = this.wedgeStaff.get(staffNum);
              this.wedgeStaff.delete(staffNum);
              const crossed =
                moved !== undefined && moved !== staffNum ? lastNoteOnStaff.get(moved) : undefined;
              const lastNote = crossed ?? lastNoteOnStaff.get(staffNum)!;
              // Written once that note had finished: the wedge reaches the end of it (CHO-C10).
              const end = lastNoteEndOnStaff.get(staffNum);

              if (!crossed && end !== undefined && currentMeasureDivs >= end) {
                hp = { ...hp, endsAfter: true };
              }

              // If the last note already has the 'start' of this hairpin (single-note hairpin),
              // upgrade its placement to 'startStop' instead of overwriting with a bare 'stop'.
              if (lastNote.hairpin?.placement === 'start' && lastNote.hairpin.type === hp.type) {
                lastNote.hairpin = {
                  ...lastNote.hairpin,
                  placement: 'startStop',
                  ...(hp.niente ? { niente: true } : {}),
                };
              } else {
                lastNote.hairpin = hp;
              }
            } else {
              currentHairpins.set(staffNum, hp);
              if (hp.placement !== 'stop') this.wedgeStaff.set(staffNum, staffNum);
              const silentFromHere = !(onsetsByStaff.get(staffNum) ?? []).some(
                (onset) => onset >= currentMeasureDivs,
              );
              if (hp.placement !== 'stop' && silentFromHere) startInStream = staffNum;
            }
          };

          const wedge = this.querySelector(child, 'wedge');

          if (wedge) {
            const typeAttr = wedge.getAttribute('type');
            const staffNum = this.getNumber(child, 'staff') || 1;

            if (
              typeAttr === 'crescendo' ||
              typeAttr === 'diminuendo' ||
              typeAttr === 'stop' ||
              typeAttr === 'continue'
            ) {
              if (typeAttr === 'crescendo') {
                this.activeWedgeTypes.set(staffNum, HairpinType.Crescendo);
              } else if (typeAttr === 'diminuendo') {
                this.activeWedgeTypes.set(staffNum, HairpinType.Decrescendo);
              }

              const type = this.activeWedgeTypes.get(staffNum) || HairpinType.Crescendo;

              const hp: Hairpin = {
                type,
                placement: typeAttr === 'stop' ? 'stop' : 'start',
                // On whichever wedge meets the silence: a crescendo's start, a diminuendo's stop.
                ...(wedge.getAttribute('niente') === 'yes' ? { niente: true } : {}),
              };

              placeHairpin(hp, staffNum);
            }
          }

          /*
           * A line with the writer's own words. MusicXML calls it `<bracket>` when it has
           * hooks and `<dashes>` when it does not, and the words travel in a `<words>` of the
           * same `<direction>` — which is why the text is picked up first and handed to
           * whichever of the two follows it.
           */
          const bracketEl =
            this.querySelector(child, 'bracket') ?? this.querySelector(child, 'dashes');

          if (bracketEl) {
            const typeAttr = bracketEl.getAttribute('type');
            const isDashes = bracketEl.tagName.toLowerCase() === 'dashes';
            const staffNum = this.getNumber(child, 'staff') || 1;
            const lineKey = `${staffNum}:${bracketEl.getAttribute('number') ?? '1'}`;
            const wordedType =
              typeAttr === 'start' && isDashes
                ? MusicXMLParser.hairpinWord(pendingBracketText)
                : undefined;
            const openWorded = typeAttr === 'stop' ? this.openTextHairpins.get(lineKey) : undefined;

            /*
             * `cresc. - - -` is a crescendo in words (Gould p. 103), and belongs on the
             * dynamics' line with the `p` it grows from. Read as a line with a label, it was
             * set below the dynamics — in a trio sonata's close staves, on the next staff's top
             * line with its words among that staff's notes. Only the plain words become one: a
             * text hairpin prints its own `cresc.` or `dim.`, so `poco a poco cresc.` stays a
             * worded line and keeps what the writer wrote.
             */
            if (wordedType) {
              this.openTextHairpins.set(lineKey, wordedType);
              placeHairpin({ type: wordedType, placement: 'start', style: 'text' }, staffNum);
            } else if (openWorded) {
              this.openTextHairpins.delete(lineKey);
              placeHairpin({ type: openWorded, placement: 'stop', style: 'text' }, staffNum);
            } else if (typeAttr === 'start' || typeAttr === 'stop') {
              const lineTypeAttr = bracketEl.getAttribute('line-type');
              const lineEndAttr = bracketEl.getAttribute('line-end');
              const numberAttr = parseInt(bracketEl.getAttribute('number') ?? '1', 10);

              const line: BracketLine = {
                placement: typeAttr,
                number: Number.isFinite(numberAttr) ? numberAttr : 1,
                text: typeAttr === 'start' ? pendingBracketText : undefined,
                // `<dashes>` is a dashed line by definition, and says so by its name rather
                // than by `line-type`; read by the attribute alone it came in solid.
                lineType:
                  lineTypeAttr === 'dashed' || lineTypeAttr === 'dotted'
                    ? lineTypeAttr
                    : isDashes
                      ? 'dashed'
                      : 'solid',
                // `<dashes>` is the plain line; only `<bracket>` carries hooks.
                lineEnd: isDashes
                  ? 'none'
                  : lineEndAttr === 'up' || lineEndAttr === 'none'
                    ? lineEndAttr
                    : 'down',
                placementSide: child.getAttribute('placement') === 'below' ? 'below' : 'above',
              };
              pendingBracketLines.set(staffNum, { line, divs: currentMeasureDivs });
            }
            pendingBracketText = undefined;
          }

          const octShift = this.querySelector(child, 'octave-shift');

          if (octShift) {
            const typeAttr = octShift.getAttribute('type');
            const size = parseInt(octShift.getAttribute('size') || '8');

            if (typeAttr === 'up' || typeAttr === 'down' || typeAttr === 'stop') {
              // `type` says which way the written notes are shifted from their true pitch:
              // written *down* is an 8va, written *up* an 8vb. Read the other way round, the
              // Verdi song's left-hand 8vb was drawn as an 8va above the staff.
              const alta = typeAttr === 'down';
              const shiftStaff = Math.max(0, (this.getNumber(child, 'staff') || 1) - 1);
              const written =
                size === 22
                  ? alta
                    ? OttavaType.VigesimaSecondaAlta
                    : OttavaType.VigesimaSecondaBassa
                  : size === 15
                    ? alta
                      ? OttavaType.QuindicesimaAlta
                      : OttavaType.QuindicesimaBassa
                    : alta
                      ? OttavaType.OttavaAlta
                      : OttavaType.OttavaBassa;
              // A stop says only that the shift ends, so it is the kind of the one it closes.
              // Read as `down`-or-not, every stop was an 8vb, and an 8va broken across a system
              // carried on under the staff as an 8vb — through the carol's words.
              const type =
                typeAttr === 'stop' ? (ottavaOpenType.get(shiftStaff) ?? written) : written;
              if (typeAttr === 'stop') ottavaOpenType.delete(shiftStaff);
              else ottavaOpenType.set(shiftStaff, written);

              const shift: Ottava = {
                type,
                placement: typeAttr === 'stop' ? OttavaPlacement.Stop : OttavaPlacement.Start,
              };
              // A stop ends the line on the last note it covers, in the voice it began on.
              const voice = ottavaVoice.get(shiftStaff);
              const last = voice !== undefined ? lastNoteOfVoice.get(voice) : undefined;

              if (typeAttr === 'stop' && last && pendingOttava === undefined) {
                // Over one note alone the stop lands on the note it started on.
                last.ottava =
                  last.ottava?.placement === OttavaPlacement.Start
                    ? { ...last.ottava, placement: OttavaPlacement.StartStop }
                    : shift;
                ottavaVoice.delete(shiftStaff);
              } else {
                pendingOttava = { shift, staff: shiftStaff };
              }

              if (typeAttr === 'stop') ottavaShift.delete(shiftStaff);
              else
                ottavaShift.set(
                  shiftStaff,
                  (alta ? -1 : 1) * (size === 22 ? 36 : size === 15 ? 24 : 12),
                );
            }
          }

          const pedalNode = this.querySelector(child, 'pedal');

          if (pedalNode) {
            const typeAttr = pedalNode.getAttribute('type');

            if (
              typeAttr === 'start' ||
              typeAttr === 'stop' ||
              typeAttr === 'change' ||
              typeAttr === 'continue'
            ) {
              // Always import as the readable "Ped." text mark rather than a bracket/line —
              // bracket-style pedal notation (MusicXML line="yes") reads poorly at normal
              // engraving size. Bracket style is still available as a manual option in the
              // note input toolbar for users who want it.
              // A release with a depression right behind it and no note in between is one
              // event, not two: the pedal comes up and goes straight back down on the same
              // beat. Left as two, the second overwrote the first and the release vanished
              // from the model — and from anything reading it, playback included.
              const isHalfPedal = pedalNode.getAttribute('abbreviated') === 'half';
              const retake = isHalfPedal
                ? ('half' as const)
                : typeAttr === 'start' && pedalCursor.pending?.placement === 'stop'
                  ? ('change' as const)
                  : undefined;

              pedalCursor.pending = {
                type: 'sustain',
                placement:
                  retake ?? (typeAttr as 'start' | 'stop' | 'change' | 'continue' | 'half'),
                style: 'text',
              };
              pedalCursor.staff = this.getNumber(child, 'staff') || 1;
              pedalCursor.divs = currentMeasureDivs;
            }
          }

          const dynamics = this.querySelector(child, 'dynamics');

          if (dynamics) {
            const { dynamic: dyn, words } = MusicXMLParser.readDynamics(dynamics);
            const staffNum = this.getNumber(child, 'staff') || 1;

            if (dyn) pendingDynamics.set(staffNum, dyn);

            // Expressive words written as `<other-dynamics>` — *dolente*, *rit.*, *sine Ped.* —
            // are set as the staff text they are (Gould sets them in italic beside the
            // dynamics), on the next note of their staff.
            if (words) {
              const staffIdx = Math.max(0, Math.min(numStaves - 1, staffNum - 1));
              const placementAttr = child.getAttribute('placement');
              const placement =
                placementAttr === 'below'
                  ? 'below'
                  : placementAttr === 'above'
                    ? 'above'
                    : undefined;

              // Above the top staff it is an instruction to the whole system, as `<words>` are
              // (Chopin writes *Moderato* this way); anywhere else it belongs to its staff.
              if (placement !== 'below' && staffIdx === 0 && !systemText) {
                systemText = words;
              } else
                pendingStaffText =
                  pendingStaffText && pendingStaffText.staffIdx === staffIdx
                    ? { ...pendingStaffText, text: `${pendingStaffText.text} ${words}` }
                    : { text: words, staffIdx, placement };
            }
          }
        } else if (child.nodeName === 'print') {
          if (this.options.useOriginalSystemBreaksAndLayouts) {
            const newSystem = child.getAttribute('new-system') === 'yes';
            const newPage = child.getAttribute('new-page') === 'yes';

            if (mIdx > 0) {
              if (newSystem || newPage) {
                staves.forEach((s) => {
                  const prev = s.measures[mIdx - 1];

                  if (prev) {
                    if (newSystem) prev.systemBreak = true;
                    if (newPage) prev.pageBreak = true;
                  }
                });
              }
            }

            const systemLayout = this.querySelector(child, 'system-layout');

            if (systemLayout) {
              const systemDistance = this.getNumber(systemLayout, 'system-distance');
              if (systemDistance !== null) currentSystemDistance = systemDistance;
              const topSystemDistance = this.getNumber(systemLayout, 'top-system-distance');
              if (topSystemDistance !== null) currentTopSystemDistance = topSystemDistance;
            }

            const staffLayouts = this.querySelectorAll(child, 'staff-layout');
            staffLayouts.forEach((sl) => {
              const staffNum = parseInt(sl.getAttribute('number') || '1');
              const staffDistance = this.getNumber(sl, 'staff-distance');
              if (staffDistance !== null) currentStaffDistances.set(staffNum, staffDistance);
            });
          }
        } else if (child.nodeName === 'note') {
          const staffNum = parseInt(this.getText(child, 'staff') || '1');
          const staffIdx = Math.min(Math.max(staffNum - 1, 0), numStaves - 1);
          const voiceId = this.getText(child, 'voice') || '1';
          const isChord = this.querySelector(child, 'chord') !== null;
          const note = this.parseNote(child, divisions, staffClefs[staffIdx] === Clef.Tab);
          const shift = ottavaShift.get(staffIdx);

          if (note?.pitch && shift) {
            note.pitch = {
              ...note.pitch,
              midiNumber: note.pitch.midiNumber + shift,
              octave: note.pitch.octave + shift / 12,
            };
          }

          if (note) {
            if (!isChord) {
              // A start written in the stream just before a note of another staff.
              if (startInStream !== undefined && startInStream !== staffNum) {
                const hp = currentHairpins.get(startInStream);
                if (hp) note.hairpin = hp;
                currentHairpins.delete(startInStream);
                this.wedgeStaff.set(startInStream, staffNum);
              }
              startInStream = undefined;
              lastNoteOnStaff.set(staffNum, note);
              lastNoteOfVoice.set(voiceId, note);
            }

            const beamElements = this.querySelectorAll(child, 'beam');
            const beamLevels: Record<
              number,
              'begin' | 'continue' | 'end' | 'forward hook' | 'backward hook'
            > = {};

            beamElements.forEach((beamEl) => {
              const numberAttr = beamEl.getAttribute('number');
              const level = numberAttr ? parseInt(numberAttr, 10) : 1;

              // The fan is written on one beam of the group and describes all of them.
              const fanAttr = beamEl.getAttribute('fan');
              if (fanAttr === 'accel' || fanAttr === 'rit') note.beamFan = fanAttr;

              if (!Number.isFinite(level) || level < 1) return;
              const beamTypeRaw = (beamEl.textContent || '').trim().toLowerCase();

              if (
                beamTypeRaw === 'begin' ||
                beamTypeRaw === 'continue' ||
                beamTypeRaw === 'end' ||
                beamTypeRaw === 'forward hook' ||
                beamTypeRaw === 'backward hook'
              ) {
                beamLevels[level] = beamTypeRaw;
              }
            });

            if (Object.keys(beamLevels).length > 0) {
              note.beamLevels = beamLevels;
            }

            const primaryBeamType = beamLevels[1];

            if (primaryBeamType) {
              if (primaryBeamType === 'begin') {
                const newId = this.nextBeamGroupId++;
                beamGroupIdByVoice.set(voiceId, newId);
                beamGroupIdMap.set(staffIdx, newId);
                note.beamGroup = newId;
              } else if (primaryBeamType === 'continue' || primaryBeamType === 'end') {
                const currentId = beamGroupIdByVoice.get(voiceId) ?? beamGroupIdMap.get(staffIdx);

                if (currentId !== undefined) {
                  note.beamGroup = currentId;
                  beamGroupIdMap.set(staffIdx, currentId);
                  if (primaryBeamType === 'end') {
                    if (beamGroupIdByVoice.get(voiceId) === currentId) {
                      beamGroupIdByVoice.delete(voiceId);
                    }
                    for (const [st, id] of beamGroupIdMap) {
                      if (id === currentId) {
                        beamGroupIdMap.delete(st);
                      }
                    }
                  }
                }
              }
            }
            if (pendingChord) {
              note.chord = pendingChord.symbol;
              if (pendingChord.diagram) note.fretboardDiagram = pendingChord.diagram;
              pendingChord = undefined;
            }
            if (pendingFiguredBass) {
              note.figuredBass = pendingFiguredBass;
              pendingFiguredBass = undefined;
            }
            if (pendingRomanNumeral) {
              note.romanNumeral = pendingRomanNumeral;
              pendingRomanNumeral = undefined;
            }
            if (pendingStaffText && pendingStaffText.staffIdx === staffIdx) {
              note.staffText = pendingStaffText.text;
              note.staffTextPlacement = pendingStaffText.placement;
              pendingStaffText = undefined;
            }
            if (!isChord) {
              const dynamic = pendingDynamics.get(staffNum);

              if (dynamic) {
                note.dynamic = dynamic;
                pendingDynamics.delete(staffNum);
              }
              if (currentHairpins.has(staffNum)) {
                note.hairpin = currentHairpins.get(staffNum);
                currentHairpins.delete(staffNum);
              }
            }

            const bracket = pendingBracketLines.get(staffNum);

            if (bracket && currentMeasureDivs >= bracket.divs) {
              note.bracketLine = bracket.line;
              pendingBracketLines.delete(staffNum);
            }
            if (pendingOttava) {
              note.ottava = pendingOttava.shift;
              if (pendingOttava.shift.placement === OttavaPlacement.Start) {
                ottavaVoice.set(pendingOttava.staff, voiceId);
              } else {
                ottavaVoice.delete(pendingOttava.staff);
              }
              pendingOttava = undefined;
            }
            /*
             * On the next note of the pedal's own staff. The next note in the file may be on the
             * other one: the Polonaise's release comes after the right hand's last note and before
             * the left hand's, and taken by the left hand's first note it was drawn over the
             * depression at the start of the bar as a second `Ped.`, with no release at all.
             */
            if (pedalCursor.pending) {
              // …and at or after the moment it was written: after a `<backup>` the next note of
              // the same staff can be another voice back at the start of the bar.
              if (staffNum === pedalCursor.staff && currentMeasureDivs >= pedalCursor.divs) {
                note.pedal = pedalCursor.pending;
                pedalCursor.lastMarked.set(staffNum, note);
                pedalCursor.pending = undefined;
                pedalCursor.firstAfter = undefined;
              } else {
                pedalCursor.firstAfter ??= note;
              }
            }

            lastStaffIdx = staffIdx;
            lastVoiceId = voiceId;
            lastVoicePerStaff.set(staffIdx, voiceId);
            const voiceMap = staffVoices.get(staffIdx)!;
            if (!voiceMap.has(voiceId)) voiceMap.set(voiceId, []);
            const voiceNoteSets = voiceMap.get(voiceId)!;

            // The gap a `<forward>` left, filled in the voice it was cut for — this one,
            // unless the element named another.
            if (forwardCursor.pending) {
              flushForward(forwardCursor.pending, staffIdx, voiceId);
              forwardCursor.pending = undefined;
              contiguousNoteCursor = undefined;
            }

            const noteKey = `${staffIdx}-${voiceId}`;

            if (isChord) {
              const existing = currentNoteSetMap.get(noteKey);
              if (existing) existing.notes.push(note);
              else currentNoteSetMap.set(noteKey, { staffIdx, voiceId, notes: [note] });
            } else {
              const existing = currentNoteSetMap.get(noteKey);

              if (existing) {
                voiceNoteSets.push({ notes: existing.notes });
                if (existing.extraNoteSets) voiceNoteSets.push(...existing.extraNoteSets);
              }
              currentNoteSetMap.delete(noteKey);

              const isContiguousSameVoiceAndStaff =
                contiguousNoteCursor?.staffIdx === staffIdx &&
                contiguousNoteCursor?.voiceId === voiceId;
              contiguousNoteCursor = { staffIdx, voiceId };

              // If this voice has an elapsed time gap before this note, fill it so onsets are correct.
              // Consecutive notes in the same voice and staff with no intervening <backup> or <forward>
              // have no time gap between them even if integer <duration> drifted ahead of sub-division <type>.
              if (!isContiguousSameVoiceAndStaff && divisions > 0) {
                const noteStartQuarters = currentMeasureDivs / divisions;
                const currentVoiceQuarters = MusicXMLParser.voiceQuarters(voiceNoteSets);

                if (noteStartQuarters > currentVoiceQuarters + 0.001) {
                  const gap = noteStartQuarters - currentVoiceQuarters;
                  const barQuarters = (this.currentBeats * 4) / this.currentBeatType;
                  const lastWasHidden =
                    voiceNoteSets[voiceNoteSets.length - 1]?.notes[0]?.noteheadDisplay?.hidden ===
                    true;
                  const hideGap =
                    crossStaffVoices.has(voiceId) ||
                    gapIsSilent(voiceMap, voiceId) ||
                    lastWasHidden;
                  const gapRests = MusicXMLParser.restsForGap(
                    currentVoiceQuarters,
                    gap,
                    barQuarters,
                  ).map((d) => ({
                    notes: [
                      {
                        duration: d.duration,
                        isRest: true,
                        dotCount: d.dotCount,
                        noteheadDisplay: hideGap ? { hidden: true } : undefined,
                      } as NoteJSON,
                    ],
                  }));
                  voiceNoteSets.push(...gapRests);
                }
              }

              const pendingClef = pendingClefs.get(staffIdx);

              if (pendingClef && currentMeasureDivs >= pendingClef.divs) {
                note.clefBefore = pendingClef.clef;
                pendingClefs.delete(staffIdx);
              }

              const noteDivs = this.getNumber(child, 'duration') || 0;
              const parsedQuarters = calculateDurationValue(
                note.duration as Duration,
                note.dotCount || 0,
              );
              const hasExplicitType = this.querySelector(child, 'type') !== null;
              const hasTimeModification = this.querySelector(child, 'time-modification') !== null;
              const effectiveDivs =
                hasExplicitType &&
                !hasTimeModification &&
                divisions > 0 &&
                parsedQuarters > 0 &&
                parsedQuarters * divisions < noteDivs - 0.001
                  ? parsedQuarters * divisions
                  : noteDivs;
              currentMeasureDivs += effectiveDivs;
              if (lastNoteOnStaff.get(staffNum) === note) {
                lastNoteEndOnStaff.set(staffNum, currentMeasureDivs);
              }

              let extraNoteSets: NoteSetJSON[] | undefined;

              if (note.isRest && divisions > 0 && effectiveDivs > 0) {
                const restQuarters = effectiveDivs / divisions;

                if (restQuarters > parsedQuarters + 0.001) {
                  const extraQuarters = restQuarters - parsedQuarters;
                  const barQuarters = (this.currentBeats * 4) / this.currentBeatType;
                  const startQ = MusicXMLParser.voiceQuarters(voiceNoteSets) + parsedQuarters;
                  extraNoteSets = MusicXMLParser.restsForGap(
                    startQ,
                    extraQuarters,
                    barQuarters,
                  ).map((d) => ({
                    notes: [
                      {
                        duration: d.duration,
                        isRest: true,
                        dotCount: d.dotCount,
                        noteheadDisplay: note.noteheadDisplay,
                      } as NoteJSON,
                    ],
                  }));
                }
              }

              currentNoteSetMap.set(noteKey, { staffIdx, voiceId, notes: [note], extraNoteSets });
            }
          }
        } else if (child.nodeName === 'backup' || child.nodeName === 'forward') {
          startInStream = undefined;
          contiguousNoteCursor = undefined;
          for (const entry of currentNoteSetMap.values()) {
            if (entry.notes.length > 0) {
              const voiceMap = staffVoices.get(entry.staffIdx)!;
              if (!voiceMap.has(entry.voiceId)) voiceMap.set(entry.voiceId, []);
              const v = voiceMap.get(entry.voiceId)!;
              v.push({ notes: entry.notes });
              if (entry.extraNoteSets) v.push(...entry.extraNoteSets);
            }
          }
          currentNoteSetMap.clear();

          if (child.nodeName === 'backup') {
            const backupDivs = this.getNumber(child, 'duration') || 0;
            currentMeasureDivs = Math.max(0, currentMeasureDivs - backupDivs);
          } else if (child.nodeName === 'forward') {
            const forwardDivs = this.getNumber(child, 'duration') || 0;
            currentMeasureDivs += forwardDivs;

            if (forwardDivs > 0 && divisions > 0) {
              const staffText = this.getText(child, 'staff');
              const voiceText = this.getText(child, 'voice');
              const declaredStaff =
                staffText === null || staffText === undefined
                  ? undefined
                  : Math.max(0, Math.min(numStaves - 1, parseInt(staffText, 10) - 1));

              forwardCursor.pending = {
                quarters: forwardDivs / divisions,
                staffIdx: declaredStaff,
                voiceId: voiceText || undefined,
              };
            }
          }
        }
      });

      // A clef written after the bar's last note on its staff is the next bar's.
      for (const [idx, { clef }] of pendingClefs) deferredClefs.set(idx, clef);

      // A pedal release written after the last note of the bar — the usual shape for a pedal
      // held through a whole measure, and the one MuseScore exports. Nothing follows it to
      // consume it, so until now the whole release was dropped and every pedal in such a file
      // was left hanging open. It belongs to the bar, not to a note: flag it and let the
      // renderer set it against the barline.
      // A `<forward>` with no note after it: a gap at the end of the bar, which belongs to
      // whichever voice was last writing on its staff.
      const trailingForward = forwardCursor.pending;

      if (trailingForward) {
        const sIdx = trailingForward.staffIdx ?? lastStaffIdx;
        flushForward(
          trailingForward,
          sIdx,
          trailingForward.voiceId ?? lastVoicePerStaff.get(sIdx) ?? lastVoiceId,
        );
        forwardCursor.pending = undefined;
      }

      // A dynamic written after the last note of its staff has nothing after it to sit on in
      // this bar; it stays with the last note, which is where it used to go.
      pendingDynamics.forEach((dynamic, staffNum) => {
        const holder = lastNoteOnStaff.get(staffNum);
        if (holder) holder.dynamic = dynamic;
      });

      // A line that stops after the last note of its staff stops on that note — or, where it
      // started on that note, covers it alone.
      pendingBracketLines.forEach(({ line }, staffNum) => {
        const holder = lastNoteOnStaff.get(staffNum);
        if (line.placement !== 'stop' || !holder) return;

        if (!holder.bracketLine) holder.bracketLine = line;
        else if (holder.bracketLine.placement === 'start')
          holder.bracketLine = { ...holder.bracketLine, closesOnItsNote: true };
      });

      const trailing = pedalCursor.pending;

      // A depression with no note of its own staff after it in the bar goes on the first note
      // after it on any staff, as every pedal mark used to.
      if (trailing && trailing.placement !== 'stop' && pedalCursor.firstAfter) {
        pedalCursor.firstAfter.pedal = trailing;
        pedalCursor.pending = undefined;
      }
      pedalCursor.firstAfter = undefined;

      if (trailing?.placement === 'stop') {
        // With the pedalling it closes: the note that took the staff's last pedal mark, not
        // whichever voice happened to be written last. In Liszt's study the last voice on the
        // staff is another, whose last note stands on the same beat as the final retake, and
        // the release put a second mark on top of it.
        const holder =
          pedalCursor.lastMarked.get(pedalCursor.staff) ?? lastNoteOnStaff.get(pedalCursor.staff);

        if (holder) {
          holder.pedal =
            holder.pedal?.placement === 'start' || holder.pedal?.placement === 'change'
              ? { ...holder.pedal, atMeasureEnd: true }
              : { ...trailing, atMeasureEnd: true };
        }
        pedalCursor.pending = undefined;
      }

      // Cleanup: push remaining notes
      for (const entry of currentNoteSetMap.values()) {
        if (entry.notes.length > 0) {
          const voiceMap = staffVoices.get(entry.staffIdx)!;
          if (!voiceMap.has(entry.voiceId)) voiceMap.set(entry.voiceId, []);
          const v = voiceMap.get(entry.voiceId)!;
          v.push({ notes: entry.notes });
          if (entry.extraNoteSets) v.push(...entry.extraNoteSets);
        }
      }

      // Check if it's a pickup measure if mIdx is 0 and implicit is not set
      if (mIdx === 0 && !isPickup) {
        // Calculate the actual duration of the first staff's first voice
        const vMap0 = staffVoices.get(0)!;
        const v1 = vMap0.get('1') || vMap0.get(Array.from(vMap0.keys())[0]);

        if (v1) {
          // Check duration of first voice in first staff
          const expectedDivisions = this.currentBeats * ((divisions * 4) / this.currentBeatType);

          let totalMeasureDivs = 0;
          const notes = this.querySelectorAll(measureElement, 'note');

          // Find first voice in first staff
          for (const n of notes) {
            if (
              (this.getText(n, 'staff') || '1') === '1' &&
              (this.getText(n, 'voice') || '1') === (Array.from(vMap0.keys())[0] || '1')
            ) {
              if (this.querySelector(n, 'chord')) continue;
              totalMeasureDivs += this.getNumber(n, 'duration') || 0;
            }
          }

          if (totalMeasureDivs > 0 && totalMeasureDivs < expectedDivisions - 1) {
            isPickup = true;
          }
        }
      }

      for (let i = 0; i < numStaves; i++) {
        const vMap = staffVoices.get(i)!;
        let voicesIndices = Array.from(vMap.keys()).sort();
        if (voicesIndices.length === 0) voicesIndices = ['1'];
        const voices = voicesIndices.map((id) => vMap.get(id) || []);

        this.applyStemPolicy(voices);

        const measure: MeasureJSON = {
          voices: voices,
          timeSignature: measureTimeSignature,
          keySignature: measureKeySignature,
          isPickup: isPickup || undefined,
          clef: explicitClefs[i],
          tempo: i === 0 ? measureTempo : undefined,
          repeats: repeats.length > 0 ? repeats : undefined,
          volta: i === 0 ? volta : undefined,
          barlineFermata: i === 0 ? barlineFermata : undefined,
          rehearsalMark: i === 0 ? rehearsalMark : undefined,
          systemText: i === 0 ? systemText : undefined,
          systemBlock: i === 0 ? systemBlock : undefined,
          multiMeasureRestCount,
          measureRepeatCount,
          slashNotation: slashNotation || undefined,
          unmetered: unmetered || undefined,
          ossiaVoices: pendingOssiaVoices.get(i),
          divisiVoices: pendingDivisiVoices.get(i),
          polymeterBarlines: pendingPolymeterBars.get(i),
          harpPedals: pendingHarpPedals.get(i),
          roadmapDirections:
            i === 0 && roadmapDirections.length > 0 ? roadmapDirections : undefined,
          barlineStyle,
          systemDistance:
            this.options.useOriginalSystemBreaksAndLayouts && i === 0
              ? currentSystemDistance
              : undefined,
          staffDistance: this.options.useOriginalSystemBreaksAndLayouts
            ? currentStaffDistances.get(i + 1)
            : undefined,
          topSystemDistance:
            this.options.useOriginalSystemBreaksAndLayouts && i === 0
              ? currentTopSystemDistance
              : undefined,
        };

        if (!initialClefsSet[i] && (mIdx === 0 || explicitClefs[i])) {
          staves[i].clef = explicitClefs[i] || staffClefs[i];
          if (explicitClefs[i] || mIdx > 0) initialClefsSet[i] = true;
        }

        // Padding with rests if not a pickup or unmetered bar
        if (!isPickup && !unmetered) {
          const targetDur = (this.currentBeats * 4) / this.currentBeatType;

          // Whether a voice on this staff already accounts for the whole bar.
          //
          // Where one does, a second voice that stops early needs no rests after its last
          // note: the bar is counted out by the voice that fills it, and an edition leaves
          // the other silent (Gould p. 78, on omitting rests). Op. 27's melody enters on a
          // single crotchet over a bar of triplets, and the file writes exactly that — one
          // note in that voice and no rests at all. We were inventing a crotchet rest and a
          // minim rest to fill the bar out, and printing both over the accompaniment.
          //
          // Only the tail is dropped. A gap *before* a note still gets its rests, because
          // that is what puts the note on the right beat.
          const barIsAccountedFor = measure.voices!.some(
            (v: NoteSetJSON[]) => MusicXMLParser.voiceQuarters(v) >= targetDur - 0.001,
          );

          measure.voices = measure.voices!.map((v: NoteSetJSON[], vIdx: number) => {
            if (barIsAccountedFor && v.length > 0) return v;

            const isCrossStaff = crossStaffVoices.has(voicesIndices[vIdx]);
            const currentDur = MusicXMLParser.voiceQuarters(v);

            if (currentDur < targetDur - 0.001) {
              const gap = targetDur - currentDur;
              const rests = MusicXMLParser.restsForGap(currentDur, gap, targetDur).map(
                (d: { duration: Duration; dotCount: number }) => ({
                  notes: [
                    {
                      duration: d.duration,
                      isRest: true,
                      dotCount: d.dotCount,
                      noteheadDisplay: isCrossStaff ? { hidden: true } : undefined,
                    } as NoteJSON,
                  ],
                }),
              );
              return [...v, ...rests];
            }
            return v;
          });
        }

        // A fermata on this measure's *opening* barline is a fermata on the previous measure's
        // closing one — the same barline, written from the other side. Normalised here so that
        // nothing downstream has to know MusicXML allows both spellings.
        if (i === 0 && openingBarlineFermata) {
          const previous = staves[i].measures[staves[i].measures.length - 1];
          if (previous) previous.barlineFermata = openingBarlineFermata;
        }

        if (measureElements.length === 1) {
          const targetDur = (this.currentBeats * 4) / this.currentBeatType;

          if (!this.singleMeasureSplitOnsets) {
            this.singleMeasureSplitOnsets = this.calculateOversizedMeasureSplits(
              measure,
              targetDur,
            );
          }
          if (this.singleMeasureSplitOnsets) {
            staves[i].measures.push(
              ...this.applyMeasureSplits(measure, this.singleMeasureSplitOnsets),
            );
          } else {
            staves[i].measures.push(measure);
          }
        } else {
          staves[i].measures.push(measure);
        }
      }
    }
    return staves;
  }

  /**
   * Splits an oversized single measure (e.g. unbarlined Renaissance polyphony or chant where
   * an entire piece was exported as one measure without barlines) into manageable unbarlined
   * measures so that the notation engine can flow it across systems without crushing notes.
   *
   * Behind Bars p. 177: unmetered music must be broken across systems, using invisible barlines.
   */
  private calculateOversizedMeasureSplits(
    measure: MeasureJSON,
    targetDur: number,
  ): number[] | undefined {
    if (!measure.voices || measure.voices.length === 0) return undefined;
    const maxDur = Math.max(...measure.voices.map((v) => MusicXMLParser.voiceQuarters(v)));
    if (maxDur < targetDur * 2.5) return undefined;

    const voice0 = measure.voices[0];
    if (!voice0 || voice0.length === 0) return undefined;

    const splitOnsets: number[] = [0];
    let currentQ = 0;
    let lastSplitQ = 0;

    for (const ns of voice0) {
      const dur = MusicXMLParser.voiceQuarters([ns]);
      currentQ += dur;
      if (currentQ >= lastSplitQ + targetDur && currentQ < maxDur - 0.001) {
        splitOnsets.push(currentQ);
        lastSplitQ = currentQ;
      }
    }

    return splitOnsets.length > 1 ? splitOnsets : undefined;
  }

  private applyMeasureSplits(measure: MeasureJSON, splitOnsets: number[]): MeasureJSON[] {
    const result: MeasureJSON[] = [];

    for (let k = 0; k < splitOnsets.length; k++) {
      const startQ = splitOnsets[k];
      const endQ = k + 1 < splitOnsets.length ? splitOnsets[k + 1] : Infinity;

      const newVoices: NoteSetJSON[][] = (measure.voices ?? []).map((v) => {
        const chunk: NoteSetJSON[] = [];
        let q = 0;

        for (const ns of v) {
          const noteStart = q;
          const dur = MusicXMLParser.voiceQuarters([ns]);
          const noteEnd = q + dur;
          q = noteEnd;

          if (noteStart >= startQ - 0.001 && noteStart < endQ - 0.001) {
            chunk.push(ns);
          }
        }
        return chunk;
      });

      const isFirst = k === 0;
      const isLast = k === splitOnsets.length - 1;

      result.push({
        ...measure,
        timeSignature: isFirst ? measure.timeSignature : undefined,
        keySignature: isFirst ? measure.keySignature : undefined,
        clef: isFirst ? measure.clef : undefined,
        tempo: isFirst ? measure.tempo : undefined,
        rehearsalMark: isFirst ? measure.rehearsalMark : undefined,
        systemText: isFirst ? measure.systemText : undefined,
        roadmapDirections: isFirst ? measure.roadmapDirections : undefined,
        systemDistance: isFirst ? measure.systemDistance : undefined,
        topSystemDistance: isFirst ? measure.topSystemDistance : undefined,
        staffDistance: isFirst ? measure.staffDistance : undefined,
        isPickup: isFirst ? measure.isPickup : false,
        multiMeasureRestCount: isFirst ? measure.multiMeasureRestCount : undefined,
        measureRepeatCount: isFirst ? measure.measureRepeatCount : undefined,
        unmetered: isFirst ? measure.unmetered : true,
        voices: newVoices,
        barlineStyle: isLast ? measure.barlineStyle : BarlineStyle.None,
      });
    }

    return result;
  }

  private parseTuplet(noteElement: Element, notations: Element | null): Tuplet | undefined {
    let tuplet: Tuplet | undefined = undefined;
    const timeMod = this.querySelector(noteElement, 'time-modification');

    if (timeMod) {
      const actual = this.getNumber(timeMod, 'actual-notes') || 3;
      const normal = this.getNumber(timeMod, 'normal-notes') || 2;
      tuplet = { actual, normal, type: 'middle' };
    }
    if (notations) {
      const tupletEl = this.querySelector(notations, 'tuplet');

      if (tupletEl && tuplet) {
        const type = tupletEl.getAttribute('type');
        if (type === 'start') tuplet.type = 'start';
        else if (type === 'stop') tuplet.type = 'stop';

        const numberAttr = tupletEl.getAttribute('number');
        const number = numberAttr ? parseInt(numberAttr, 10) : undefined;

        if (Number.isFinite(number)) {
          tuplet.number = number;
        }

        const placement = tupletEl.getAttribute('placement');

        if (placement === 'above' || placement === 'below') {
          tuplet.placement = placement;
        }

        const bracket = tupletEl.getAttribute('bracket');

        if (bracket === 'yes' || bracket === 'no') {
          tuplet.bracket = bracket;
        } else {
          tuplet.bracket = 'auto';
        }

        const showNumber = tupletEl.getAttribute('show-number');

        if (showNumber === 'none' || showNumber === 'actual' || showNumber === 'both') {
          tuplet.showNumber = showNumber;
        } else {
          tuplet.showNumber = 'actual';
        }

        if (tuplet.type === 'start') {
          if (tuplet.showNumber === 'none' && !this.tupletFigureShown) {
            tuplet.showNumber = 'actual';
          }
          if (tuplet.showNumber !== 'none') this.tupletFigureShown = true;
        }

        const actualDisplay = this.getNumber(tupletEl, 'tuplet-actual tuplet-number');

        if (actualDisplay !== null) {
          tuplet.actualDisplay = actualDisplay;
        }

        const normalDisplay = this.getNumber(tupletEl, 'tuplet-normal tuplet-number');

        if (normalDisplay !== null) {
          tuplet.normalDisplay = normalDisplay;
        }
      }
    }
    return tuplet;
  }

  private parseNote(
    noteElement: Element,
    divisions: number,
    isTabStaff: boolean = false,
  ): NoteJSON | null {
    const isRest = this.querySelector(noteElement, 'rest') !== null;
    const restNode = this.querySelector(noteElement, 'rest');
    const graceEl = this.querySelector(noteElement, 'grace');
    const isGrace = graceEl !== null;
    const type = this.getText(noteElement, 'type');
    const typeEl = this.querySelector(noteElement, 'type');
    const isCue =
      this.querySelector(noteElement, 'cue') !== null || typeEl?.getAttribute('size') === 'cue';
    let duration = type ? this.mapDuration(type) : Duration.Quarter;
    let dotCount = this.querySelectorAll(noteElement, 'dot').length;

    if (!type) {
      const numDuration = this.getNumber(noteElement, 'duration');

      if (numDuration !== null && divisions > 0) {
        const qBeats = numDuration / divisions;

        // A whole bar of 12/8 is six crotchets — a dotted semibreve, not a semibreve with a
        // minim left over for the bar-filling to print as a second rest. Vivaldi's *Siciliana*
        // set every silent bar as a semibreve rest and a minim rest that way.
        if (qBeats >= 16) {
          duration = Duration.Longa;
          dotCount = 0;
        } else if (qBeats >= 12) {
          duration = Duration.Breve;
          dotCount = 1;
        } else if (qBeats >= 8) {
          duration = Duration.Breve;
          dotCount = 0;
        } else if (qBeats >= 7) {
          duration = Duration.Whole;
          dotCount = 2;
        } else if (qBeats >= 6) {
          duration = Duration.Whole;
          dotCount = 1;
        } else if (qBeats >= 4) {
          duration = Duration.Whole;
          dotCount = 0;
        } else if (qBeats >= 3) {
          duration = Duration.Half;
          dotCount = 1;
        } else if (qBeats >= 2) {
          duration = Duration.Half;
          dotCount = 0;
        } else if (qBeats >= 1.5) {
          duration = Duration.Quarter;
          dotCount = 1;
        } else if (qBeats >= 1) {
          duration = Duration.Quarter;
          dotCount = 0;
        } else if (qBeats >= 0.75) {
          duration = Duration.Eighth;
          dotCount = 1;
        } else if (qBeats >= 0.5) {
          duration = Duration.Eighth;
          dotCount = 0;
        } else if (qBeats >= 0.25) {
          duration = Duration.Sixteenth;
          dotCount = 0;
        }
      }
    }

    const notations = this.querySelector(noteElement, 'notations');
    const tuplet = this.parseTuplet(noteElement, notations);

    if (isRest) {
      const displayStepText = this.getText(restNode || noteElement, 'display-step');
      const displayOctave = this.getNumber(restNode || noteElement, 'display-octave') ?? undefined;
      const placement = this.getPlacement(noteElement);

      const restDisplay =
        displayStepText ||
        displayOctave !== undefined ||
        placement?.defaultY !== undefined ||
        placement?.relativeY !== undefined
          ? {
              displayStep: displayStepText ? this.stepToNumber(displayStepText) : undefined,
              displayOctave,
              defaultY: placement?.defaultY,
              relativeY: placement?.relativeY,
            }
          : undefined;

      const noteheadDisplay: NoteheadDisplay = {};

      if (noteElement.getAttribute('print-object') === 'no') {
        noteheadDisplay.hidden = true;
      }

      const fermataEl = notations ? this.querySelector(notations, 'fermata') : null;
      let fermataShape: FermataShape | undefined = undefined;
      const articulations: Articulation[] = [];

      if (fermataEl) {
        articulations.push(Articulation.Fermata);
        const shape = fermataShapeFromMusicXML(fermataEl.textContent);
        if (shape !== 'normal') fermataShape = shape;
      }

      let stemlet: boolean | undefined = undefined;
      const restTechnical = notations ? this.querySelector(notations, 'technical') : null;

      if (restTechnical) {
        this.querySelectorAll(restTechnical, 'other-technical').forEach((otEl) => {
          if ((otEl.textContent || '').trim().toLowerCase() === 'stemlet') {
            stemlet = true;
          }
        });
      }

      return {
        duration,
        isRest: true,
        dotCount,
        restDisplay,
        placement,
        tuplet,
        noteheadDisplay: Object.keys(noteheadDisplay).length > 0 ? noteheadDisplay : undefined,
        articulations: articulations.length > 0 ? articulations : undefined,
        fermataShape,
        stemlet,
      };
    }

    let grace: GraceNote | undefined;

    if (graceEl) {
      const slashAttr = graceEl.getAttribute('slash');
      const stealTimePreviousAttr = graceEl.getAttribute('steal-time-previous');
      const stealTimeFollowingAttr = graceEl.getAttribute('steal-time-following');
      const makeTimeAttr = graceEl.getAttribute('make-time');
      const stealTimePrevious = stealTimePreviousAttr
        ? parseInt(stealTimePreviousAttr, 10)
        : undefined;
      const stealTimeFollowing = stealTimeFollowingAttr
        ? parseInt(stealTimeFollowingAttr, 10)
        : undefined;
      const makeTime = makeTimeAttr ? parseInt(makeTimeAttr, 10) : undefined;
      const cueSize = typeEl?.getAttribute('size') === 'cue';

      grace = {
        slash: slashAttr === 'yes',
        stealTimePrevious: Number.isFinite(stealTimePrevious) ? stealTimePrevious : undefined,
        stealTimeFollowing: Number.isFinite(stealTimeFollowing) ? stealTimeFollowing : undefined,
        makeTime: Number.isFinite(makeTime) ? makeTime : undefined,
        cueSize: cueSize || undefined,
        isAfterNote:
          (Number.isFinite(stealTimePrevious) &&
            (stealTimePrevious ?? 0) > 0 &&
            !Number.isFinite(stealTimeFollowing)) ||
          undefined,
      };
    }

    let step = 'C',
      octave = 4,
      alter = 0;
    const unpitchedEl = this.querySelector(noteElement, 'unpitched');

    if (unpitchedEl) {
      step = this.getText(unpitchedEl, 'display-step') || 'C';
      octave = this.getNumber(unpitchedEl, 'display-octave') ?? 4;
    } else {
      const pitch = this.querySelector(noteElement, 'pitch');
      if (!pitch) return null;
      step = this.getText(pitch, 'step') || 'C';
      octave = this.getNumber(pitch, 'octave') ?? 4;
      alter = this.getNumber(pitch, 'alter') ?? 0;
    }

    const midiNumber = this.pitchToMidi(step, octave, alter);

    // A percussion note names its drum through <instrument>, which resolves to a
    // General MIDI percussion number. That is *which drum*, not *where it is
    // drawn* — the display step and octave above are the position — so it is kept
    // as its own field. Overwriting the pitch with it, as this used to, made every
    // imported kit render below the staff and play the wrong instrument.
    let unpitched: number | undefined;
    const instrument = this.querySelector(noteElement, 'instrument');

    if (instrument) {
      const instId = instrument.getAttribute('id');

      if (instId && this.instrumentPitchMap.has(instId)) {
        unpitched = this.instrumentPitchMap.get(instId);
      }
    }

    let accidental = this.mapAccidental(alter);
    const accidentalNode = this.querySelector(noteElement, 'accidental');
    const accidentalEl = accidentalNode?.textContent?.trim() || '';
    const cautionary = accidentalNode?.getAttribute('cautionary') === 'yes' || undefined;
    const editorial = accidentalNode?.getAttribute('editorial') === 'yes' || undefined;
    const parenthesized = accidentalNode?.getAttribute('parentheses') === 'yes' || undefined;
    const bracketed = accidentalNode?.getAttribute('bracket') === 'yes' || undefined;
    const accidentalDisplay =
      cautionary || editorial || parenthesized || bracketed
        ? { cautionary, editorial, parenthesized, bracketed }
        : undefined;

    if (accidentalEl) {
      if (accidentalEl === 'sharp') accidental = Accidental.Sharp;
      else if (accidentalEl === 'flat') accidental = Accidental.Flat;
      else if (accidentalEl === 'natural') accidental = Accidental.Natural;
      else if (accidentalEl === 'double-sharp' || accidentalEl === 'sharp-sharp')
        accidental = Accidental.DoubleSharp;
      else if (accidentalEl === 'flat-flat' || accidentalEl === 'double-flat')
        accidental = Accidental.DoubleFlat;
      else if (accidentalEl === 'triple-sharp') accidental = Accidental.TripleSharp;
      else if (accidentalEl === 'triple-flat') accidental = Accidental.TripleFlat;
      else if (accidentalEl === 'quarter-sharp') accidental = Accidental.QuarterSharp;
      else if (accidentalEl === 'quarter-flat') accidental = Accidental.QuarterFlat;
      else if (accidentalEl === 'three-quarters-sharp') accidental = Accidental.ThreeQuartersSharp;
      else if (accidentalEl === 'three-quarters-flat') accidental = Accidental.ThreeQuartersFlat;
    }

    let notehead: NoteheadShape | undefined = undefined;
    const noteheadEl = this.getText(noteElement, 'notehead');

    if (noteheadEl) {
      if (noteheadEl === 'x') notehead = NoteheadShape.Cross;
      else if (
        [
          'diamond',
          'triangle',
          'slash',
          'square',
          'circle-x',
          'slashed',
          'cluster',
          'do',
          're',
          'mi',
          'fa',
          'so',
          'la',
          'ti',
        ].includes(noteheadEl)
      )
        notehead = noteheadEl as NoteheadShape;
    }

    // How the head is presented, separately from its shape. MusicXML puts
    // parentheses/brackets on the <notehead> element and invisibility on the <note>.
    const noteheadNode = this.querySelector(noteElement, 'notehead');
    const noteheadDisplay: NoteheadDisplay = {};

    if (noteheadNode?.getAttribute('parentheses') === 'yes') {
      noteheadDisplay.parenthesized = true;
    }
    if (noteheadNode?.getAttribute('bracket') === 'yes') {
      noteheadDisplay.bracketed = true;
    }
    if (noteElement.getAttribute('print-object') === 'no') {
      noteheadDisplay.hidden = true;
    }

    const color = noteElement.getAttribute('color') || undefined;

    // `<stem>` is always read here; whether it is kept is decided once the measure is whole,
    // in `applyStemPolicy`, which needs to know how many voices share the staff.
    const stem = this.getText(noteElement, 'stem');
    let stemDirection: StemDirection | undefined = undefined;

    if (stem === 'up') stemDirection = StemDirection.Up;
    else if (stem === 'down') stemDirection = StemDirection.Down;

    const slurs: Slur[] = [];

    if (notations) {
      const notationsPlacement = notations.getAttribute('placement');
      this.querySelectorAll(notations, 'slur').forEach((slurEl) => {
        const type = slurEl.getAttribute('type');
        if (type !== 'start' && type !== 'stop') return;
        const orientation = slurEl.getAttribute('orientation');
        const slurPlacement = slurEl.getAttribute('placement') || notationsPlacement;

        let direction: 'up' | 'down' | undefined = undefined;

        if (this.options.useOriginalSlurDirections) {
          if (orientation === 'over' || slurPlacement === 'above') direction = 'up';
          else if (orientation === 'under' || slurPlacement === 'below') direction = 'down';
        }

        const numberAttr = slurEl.getAttribute('number');
        const number = numberAttr ? parseInt(numberAttr, 10) : 1;
        const lineTypeAttr = slurEl.getAttribute('line-type');
        const lineType =
          lineTypeAttr === 'dashed' || lineTypeAttr === 'dotted' ? lineTypeAttr : undefined;
        const sCurveAttr = slurEl.getAttribute('s-curve');
        const bezierY = parseFloat(slurEl.getAttribute('bezier-y') || '0');
        const bezierY2 = parseFloat(slurEl.getAttribute('bezier-y2') || '0');
        const sCurve =
          sCurveAttr === 'yes' ||
          (Number.isFinite(bezierY) &&
            Number.isFinite(bezierY2) &&
            bezierY !== 0 &&
            bezierY2 !== 0 &&
            Math.sign(bezierY) !== Math.sign(bezierY2)) ||
          undefined;
        slurs.push({
          placement: type as 'start' | 'stop',
          direction,
          number: Number.isFinite(number) ? number : 1,
          ...(lineType ? { lineType } : {}),
          ...(sCurve ? { sCurve: true } : {}),
        });
      });
    }

    const dedupedSlurs: Slur[] = [];
    const slurKeys = new Set<string>();
    slurs.forEach((s) => {
      const key = `${s.placement}:${s.number || 1}`;

      if (!slurKeys.has(key)) {
        slurKeys.add(key);
        dedupedSlurs.push(s);
      }
    });

    const slur = dedupedSlurs.find((s) => s.placement === 'start') || dedupedSlurs[0];

    const tieSpans: TieSpan[] = [];
    let laissezVibrer: boolean | undefined = undefined;

    this.querySelectorAll(noteElement, 'tie').forEach((tieEl) => {
      const type = tieEl.getAttribute('type');

      if (type === 'let-ring') {
        laissezVibrer = true;
      } else if (type === 'start' || type === 'stop' || type === 'continue') {
        tieSpans.push({ placement: type, number: 1 });
      }
    });

    if (notations) {
      this.querySelectorAll(notations, 'tied').forEach((tiedEl) => {
        const type = tiedEl.getAttribute('type');

        if (type === 'let-ring') {
          laissezVibrer = true;
          return;
        }
        if (type !== 'start' && type !== 'stop' && type !== 'continue') return;
        const numberAttr = tiedEl.getAttribute('number');
        const number = numberAttr ? parseInt(numberAttr, 10) : 1;
        const lineTypeAttr = tiedEl.getAttribute('line-type');
        const lineType =
          lineTypeAttr === 'dashed' || lineTypeAttr === 'dotted' ? lineTypeAttr : undefined;
        tieSpans.push({
          placement: type,
          number: Number.isFinite(number) ? number : 1,
          ...(lineType ? { lineType } : {}),
        });
      });
    }

    const dedupedTieSpans: TieSpan[] = [];
    const tieSpanMap = new Map<string, TieSpan>();
    tieSpans.forEach((span) => {
      const key = `${span.placement}:${span.number || 1}`;
      const existing = tieSpanMap.get(key);

      if (!existing) {
        const entry: TieSpan = { ...span };
        tieSpanMap.set(key, entry);
        dedupedTieSpans.push(entry);
      } else if (span.lineType && !existing.lineType) {
        existing.lineType = span.lineType;
      }
    });
    const tie =
      dedupedTieSpans.some((span) => span.placement === 'start' || span.placement === 'continue') ||
      undefined;
    const articulations: Articulation[] = [];
    const articEl = notations ? this.querySelector(notations, 'articulations') : null;

    if (articEl) {
      if (this.querySelector(articEl, 'staccato')) articulations.push(Articulation.Staccato);
      if (this.querySelector(articEl, 'accent')) articulations.push(Articulation.Accent);
      if (this.querySelector(articEl, 'tenuto')) articulations.push(Articulation.Tenuto);
      if (this.querySelector(articEl, 'marcato') || this.querySelector(articEl, 'strong-accent'))
        articulations.push(Articulation.Marcato);
      if (this.querySelector(articEl, 'staccatissimo'))
        articulations.push(Articulation.Staccatissimo);
      if (this.querySelector(articEl, 'caesura')) articulations.push(Articulation.Caesura);
      if (this.querySelector(articEl, 'breath-mark')) articulations.push(Articulation.BreathMark);
      if (this.querySelector(articEl, 'detached-legato') || this.querySelector(articEl, 'portato'))
        articulations.push(Articulation.Portato);
      this.querySelectorAll(articEl, 'other-articulation').forEach((otherEl) => {
        if ((otherEl.textContent || '').trim().toLowerCase() === 'legato') {
          articulations.push(Articulation.Legato);
        }
      });
      // Jazz inflections. MusicXML calls a fall "falloff".
      if (this.querySelector(articEl, 'doit')) articulations.push(Articulation.Doit);
      if (this.querySelector(articEl, 'falloff')) articulations.push(Articulation.Fall);
      if (this.querySelector(articEl, 'scoop')) articulations.push(Articulation.Scoop);
      if (this.querySelector(articEl, 'plop')) articulations.push(Articulation.Plop);
      if (this.querySelector(articEl, 'spiccato')) articulations.push(Articulation.Spiccato);
      // The analytical marks: how the note is weighted, not how it is attacked.
      if (this.querySelector(articEl, 'soft-accent')) articulations.push(Articulation.SoftAccent);
      if (this.querySelector(articEl, 'stress')) articulations.push(Articulation.Stress);
      if (this.querySelector(articEl, 'unstress')) articulations.push(Articulation.Unstress);
    }

    const fermataEl = notations ? this.querySelector(notations, 'fermata') : null;
    let fermataShape: FermataShape | undefined = undefined;

    if (fermataEl) {
      articulations.push(Articulation.Fermata);
      // The shape *is* the element's text: "angled" is a shorter hold, "square" a longer one.
      // Absent, and for the shapes this does not draw, it is the ordinary round fermata.
      const shape = fermataShapeFromMusicXML(fermataEl.textContent);
      if (shape !== 'normal') fermataShape = shape;
    }

    let arpeggio: Arpeggio | undefined = undefined;
    const arpeggiateEl = notations ? this.querySelector(notations, 'arpeggiate') : null;
    const nonArpeggiateEl = notations ? this.querySelector(notations, 'non-arpeggiate') : null;

    if (arpeggiateEl) {
      const dir = arpeggiateEl.getAttribute('direction');
      const isCross = arpeggiateEl.getAttribute('cross-staff') === 'yes';
      if (isCross) arpeggio = Arpeggio.CrossStaff;
      else if (dir === 'up') arpeggio = Arpeggio.Up;
      else if (dir === 'down') arpeggio = Arpeggio.Down;
      else arpeggio = Arpeggio.Normal;
    } else if (nonArpeggiateEl) {
      arpeggio = Arpeggio.NonArpeggiate;
    }

    const ornaments = notations ? this.querySelector(notations, 'ornaments') : null;
    let ornament: Ornament | undefined = undefined;
    let ornamentDetails: NoteJSON['ornamentDetails'] | undefined = undefined;

    let vibrato: 'start' | 'stop' | 'single' | undefined = undefined;
    let tremoloSpan: NoteJSON['tremoloSpan'] | undefined = undefined;

    if (ornaments) {
      if (this.querySelector(ornaments, 'trill-mark')) ornament = Ornament.Trill;
      else if (this.querySelector(ornaments, 'mordent')) ornament = Ornament.Mordent;
      else if (this.querySelector(ornaments, 'inverted-mordent'))
        ornament = Ornament.InvertedMordent;
      else if (this.querySelector(ornaments, 'delayed-turn')) ornament = Ornament.DelayedTurn;
      else if (this.querySelector(ornaments, 'turn')) ornament = Ornament.Turn;
      else if (this.querySelector(ornaments, 'inverted-turn')) ornament = Ornament.InvertedTurn;
      else if (this.querySelector(ornaments, 'schleifer')) ornament = Ornament.Schleifer;
      else if (this.querySelector(ornaments, 'haydn')) ornament = Ornament.Haydn;
      // MusicXML has no element of its own for a tremblement; Finale and Sibelius both write
      // it as a vertical turn, which is the nearest thing in the vocabulary.
      else if (this.querySelector(ornaments, 'vertical-turn')) ornament = Ornament.Tremblement;
      else if (this.querySelector(ornaments, 'tremolo')) {
        const tremoloEl = this.querySelector(ornaments, 'tremolo');
        const type = tremoloEl?.getAttribute('type') || 'single';
        const rawStrokes = parseInt((tremoloEl?.textContent || '3').trim(), 10);
        const strokes = Number.isFinite(rawStrokes) ? Math.max(1, Math.min(4, rawStrokes)) : 3;

        if (type === 'start' || type === 'stop') {
          // `type="start"`/`"stop"` is the two-note tremolo: the beams go
          // between a pair of stems. It was previously read as a single-stem
          // measured tremolo, which is a different notation entirely.
          tremoloSpan = { beams: Math.min(3, strokes), placement: type };
        } else if (type === 'continue') {
          // A middle note of a longer tremolo chain. Only the outer pair is
          // modelled, so there is nothing to record here.
          ornament = undefined;
        } else if (type === 'unmeasured') {
          // MusicXML's unmeasured tremolo is the Z on the stem: the buzz roll.
          ornament = Ornament.BuzzRoll;
        } else {
          const unmeasuredMap: Record<number, Ornament> = {
            1: Ornament.Tremolo1,
            2: Ornament.Tremolo2,
            3: Ornament.Tremolo3,
            4: Ornament.Tremolo4,
          };
          ornament = unmeasuredMap[strokes] || Ornament.Tremolo;
        }
      }

      const wavyLineEl = this.querySelector(ornaments, 'wavy-line');

      if (wavyLineEl) {
        const typeAttr = wavyLineEl.getAttribute('type');
        const type =
          typeAttr === 'start' || typeAttr === 'stop' || typeAttr === 'continue'
            ? typeAttr
            : undefined;
        const numberAttr = wavyLineEl.getAttribute('number');
        const number = numberAttr ? parseInt(numberAttr, 10) : undefined;

        if (type) {
          ornamentDetails = {
            ...(ornamentDetails || {}),
            wavyLine: {
              type,
              number: Number.isFinite(number) ? number : undefined,
            },
          };
        }
      }

      const accidentalMarks: { accidental: Accidental; placement?: 'above' | 'below' }[] = [];
      this.querySelectorAll(ornaments, 'accidental-mark').forEach((markEl) => {
        const text = (markEl.textContent || '').trim();
        let accidental: Accidental | undefined;
        if (text === 'sharp') accidental = Accidental.Sharp;
        else if (text === 'flat') accidental = Accidental.Flat;
        else if (text === 'natural') accidental = Accidental.Natural;
        else if (text === 'double-sharp' || text === 'sharp-sharp')
          accidental = Accidental.DoubleSharp;
        else if (text === 'flat-flat' || text === 'double-flat') accidental = Accidental.DoubleFlat;
        else if (text === 'triple-sharp') accidental = Accidental.TripleSharp;
        else if (text === 'triple-flat') accidental = Accidental.TripleFlat;
        else if (text === 'quarter-sharp') accidental = Accidental.QuarterSharp;
        else if (text === 'quarter-flat') accidental = Accidental.QuarterFlat;
        else if (text === 'three-quarters-sharp') accidental = Accidental.ThreeQuartersSharp;
        else if (text === 'three-quarters-flat') accidental = Accidental.ThreeQuartersFlat;
        if (!accidental) return;

        const placementAttr = markEl.getAttribute('placement');
        const placement: 'above' | 'below' | undefined =
          placementAttr === 'above' || placementAttr === 'below' ? placementAttr : undefined;
        accidentalMarks.push({ accidental, placement });
      });

      if (this.querySelector(ornaments, 'vibrato')) {
        const vibEl = this.querySelector(ornaments, 'vibrato');
        const type = vibEl?.getAttribute('type');
        vibrato = type === 'start' || type === 'stop' ? type : 'single';
      }

      if (accidentalMarks.length > 0) {
        ornamentDetails = {
          ...(ornamentDetails || {}),
          accidentalMarks,
        };
      }
    }

    const technical = notations ? this.querySelector(notations, 'technical') : null;
    let bowing: Bowing | undefined = undefined;
    let fingering: number | undefined = undefined;
    let fingeringPlacement: 'above' | 'below' | undefined = undefined;
    let fret: number | undefined = undefined;
    let stringNumber: number | undefined = undefined;
    let isStringCircled: boolean | undefined = undefined;
    let palmMute: 'start' | 'stop' | 'single' | undefined = undefined;
    let letRing: 'start' | 'stop' | 'single' | undefined = undefined;
    let tapping: boolean | undefined = undefined;
    let rake: boolean | undefined = undefined;
    let deadNote: boolean | undefined = undefined;
    let tremoloPicking: number | undefined = undefined;
    let sticking: 'L' | 'R' | undefined = undefined;
    let secondaryBeamBreak: boolean | undefined = undefined;
    let stemlet: boolean | undefined = undefined;
    let frenchBeam: boolean | undefined = undefined;
    let nestedTuplets: Tuplet[] | undefined = undefined;
    let crossBarlineBeam: 'start' | 'stop' | boolean | undefined = undefined;
    let otherSlideType: Slide['type'] | undefined = undefined;
    let whammyBar: 'dive' | 'scoop' | 'dip' | undefined = undefined;
    let hammerOn: 'start' | 'stop' | undefined = undefined;
    let pullOff: 'start' | 'stop' | undefined = undefined;
    let harmonic: Harmonic | undefined = undefined;
    let bend: Bend | undefined = undefined;

    if (technical) {
      // MusicXML files these under <technical>, but they are
      // `Articulation` values in our model — see the exporter's matching split.
      if (this.querySelector(technical, 'stopped')) articulations.push(Articulation.Stopped);
      if (this.querySelector(technical, 'open')) articulations.push(Articulation.Open);
      if (this.querySelector(technical, 'snap-pizzicato')) {
        articulations.push(Articulation.SnapPizzicato);
      }
      if (this.querySelector(technical, 'toe')) articulations.push(Articulation.OrganToe);
      if (this.querySelector(technical, 'heel')) articulations.push(Articulation.OrganHeel);
      if (this.querySelector(technical, 'thumb-position')) {
        articulations.push(Articulation.ThumbPosition);
      }
      if (this.querySelector(technical, 'damp')) {
        articulations.push(Articulation.HarpDamped);
      }

      if (this.querySelector(technical, 'up-bow')) bowing = Bowing.UpBow;
      else if (this.querySelector(technical, 'down-bow')) bowing = Bowing.DownBow;
      const fingeringEl = this.querySelector(technical, 'fingering');

      if (fingeringEl) {
        fingering = parseInt(fingeringEl.textContent || '0');
        // `||`, not `??`: a DOM without the attribute may hand back '' rather than null.
        const side = fingeringEl.getAttribute('placement') || '';
        if (side === 'above' || side === 'below') fingeringPlacement = side;
      }

      const fretEl = this.querySelector(technical, 'fret');
      if (fretEl) fret = parseInt(fretEl.textContent || '0');
      const stringEl = this.querySelector(technical, 'string');

      if (stringEl) {
        stringNumber = parseInt(stringEl.textContent || '0');
        // Circled string indications belong on pitched staves only: in tablature the
        // line the fret number sits on already tells you the string.
        isStringCircled = isTabStaff ? undefined : true;
      }

      const palmMuteEl = this.querySelector(technical, 'palm-mute');
      if (palmMuteEl) palmMute = (palmMuteEl.getAttribute('type') as 'start' | 'stop') || 'start';
      const hammerOnEl = this.querySelector(technical, 'hammer-on');
      if (hammerOnEl) hammerOn = (hammerOnEl.getAttribute('type') as 'start' | 'stop') || 'start';
      const pullOffEl = this.querySelector(technical, 'pull-off');
      if (pullOffEl) pullOff = (pullOffEl.getAttribute('type') as 'start' | 'stop') || 'start';
      if (this.querySelector(technical, 'tap')) tapping = true;

      this.querySelectorAll(technical, 'other-technical').forEach((otEl) => {
        const raw = (otEl.textContent || '').trim();
        const lower = raw.toLowerCase();

        if (lower.startsWith('palm-mute')) {
          const arg = lower.replace(/^palm-mute\s*/, '');
          palmMute = arg === 'stop' || arg === 'single' ? arg : 'start';
        } else if (lower.startsWith('let-ring')) {
          const arg = lower.replace(/^let-ring\s*/, '');
          letRing = arg === 'stop' || arg === 'single' ? arg : 'start';
        } else if (lower === 'rake') {
          rake = true;
        } else if (lower === 'dead-note') {
          deadNote = true;
        } else if (lower.startsWith('tremolo-picking')) {
          const count = parseInt(lower.replace(/^tremolo-picking\s*/, ''), 10);
          if (Number.isFinite(count) && count >= 1 && count <= 3) tremoloPicking = count;
        } else if (lower.startsWith('sticking')) {
          const hand = raw
            .replace(/^sticking\s*/i, '')
            .trim()
            .toUpperCase();
          if (hand === 'L' || hand === 'R') sticking = hand;
        } else if (lower === 'secondary-beam-break') {
          secondaryBeamBreak = true;
        } else if (lower === 'stemlet') {
          stemlet = true;
        } else if (lower === 'french-beam') {
          frenchBeam = true;
        } else if (lower === 'sul-pont-glyph') {
          articulations.push(Articulation.SulPonticello);
        } else if (lower === 'sul-tasto-glyph') {
          articulations.push(Articulation.SulTasto);
        } else if (
          lower === 'choke' ||
          lower === 'beater-soft-yarn' ||
          lower === 'beater-hard-yarn' ||
          lower === 'beater-wood' ||
          lower === 'beater-metal' ||
          lower === 'beater-wire-brush' ||
          lower === 'beater-soft-timpani' ||
          lower === 'beater-hand' ||
          lower === 'pict-suspended-cymbal' ||
          lower === 'pict-tam-tam' ||
          lower === 'pict-triangle' ||
          lower === 'pict-wood-block' ||
          lower === 'harp-damped' ||
          lower === 'half-stopped' ||
          lower === 'mute-straight' ||
          lower === 'mute-cup' ||
          lower === 'mute-harmon' ||
          lower === 'sprechstimme'
        ) {
          articulations.push(lower as Articulation);
        } else if (lower.startsWith('nested-tuplet ')) {
          const parts = lower.replace(/^nested-tuplet\s+/, '').split(':');
          const actual = parseInt(parts[0] || '3', 10);
          const normal = parseInt(parts[1] || '2', 10);
          const tType = (
            parts[2] === 'start' || parts[2] === 'stop' ? parts[2] : 'middle'
          ) as Tuplet['type'];
          const num = parseInt(parts[3] || '2', 10);
          if (!nestedTuplets) nestedTuplets = [];
          nestedTuplets.push({
            actual: Number.isFinite(actual) ? actual : 3,
            normal: Number.isFinite(normal) ? normal : 2,
            type: tType,
            number: Number.isFinite(num) ? num : 2,
            bracket: 'yes',
            showNumber: 'actual',
          });
        } else if (lower.startsWith('cross-barline-beam')) {
          const arg = lower.replace(/^cross-barline-beam\s*/, '').trim();
          crossBarlineBeam = arg === 'stop' ? 'stop' : arg === 'start' ? 'start' : true;
        } else if (lower.startsWith('slide ')) {
          const sType = lower.replace(/^slide\s+/, '');

          if (
            sType === 'legato' ||
            sType === 'shift' ||
            sType === 'in-below' ||
            sType === 'in-above' ||
            sType === 'out-down' ||
            sType === 'out-up'
          ) {
            otherSlideType = sType;
          }
        } else if (lower === 'whammy-dive' || lower === 'whammy-scoop' || lower === 'whammy-dip') {
          whammyBar = lower.replace(/^whammy-/, '') as 'dive' | 'scoop' | 'dip';
        }
      });

      const harmonicEl = this.querySelector(technical, 'harmonic');

      if (harmonicEl) {
        const natural = this.querySelector(harmonicEl, 'natural');
        harmonic = { type: natural ? HarmonicType.Natural : HarmonicType.Artificial };
      }

      const bendEl = this.querySelector(technical, 'bend');

      if (bendEl) {
        const alterEl = this.querySelector(bendEl, 'bend-alter');
        const alter = alterEl ? parseFloat(alterEl.textContent || '0') : 0;
        const release =
          this.querySelector(bendEl, 'release') || this.querySelector(technical, 'release');
        const preBend = this.querySelector(bendEl, 'pre-bend') !== null;
        bend = { alter, release: !!release, ...(preBend ? { preBend: true } : {}) };
      }
    }

    let glissando: Glissando | undefined = undefined;
    let slide: Slide | undefined = undefined;
    const slideEl = notations ? this.querySelector(notations, 'slide') : null;
    const glissEl = notations ? this.querySelector(notations, 'glissando') || slideEl : null;

    // A <slide> is a fretted-instrument gesture and a <glissando> is not, so the distinction
    // is kept rather than folding both into one. The glissando line is still populated,
    // because that is what draws the connecting line between the two notes.
    if (slideEl) {
      const placement = slideEl.getAttribute('type');
      const lineType = slideEl.getAttribute('line-type');
      slide = {
        type: otherSlideType ?? (lineType === 'dashed' ? 'shift' : 'legato'),
        placement: placement === 'stop' ? 'stop' : 'start',
        number: parseInt(slideEl.getAttribute('number') || '1'),
      };
    } else if (otherSlideType) {
      slide = { type: otherSlideType };
    }

    if (glissEl) {
      const type = glissEl.getAttribute('type');
      const lineType = glissEl.getAttribute('line-type');
      const glissText = glissEl.textContent?.trim() || undefined;
      const arrowAttr = glissEl.getAttribute('arrow') === 'yes';

      if (type === 'start' || type === 'stop') {
        const isSolid =
          glissEl.nodeName === 'slide' || lineType === 'solid' || lineType === 'straight';
        glissando = {
          type: arrowAttr
            ? GlissandoType.Arrow
            : glissText === 'port.'
              ? GlissandoType.StraightPort
              : glissText === 'gliss.' && isSolid
                ? GlissandoType.StraightGliss
                : isSolid
                  ? GlissandoType.Straight
                  : GlissandoType.Wavy,
          placement: type,
          text: glissText,
          arrow: arrowAttr || undefined,
        };
      }
    }

    const notesDyn = notations ? this.querySelector(notations, 'dynamics') : null;
    const dynamic = notesDyn ? MusicXMLParser.readDynamics(notesDyn).dynamic : undefined;

    const lyrics: Lyric[] = [];
    this.querySelectorAll(noteElement, 'lyric').forEach((lyricEl) => {
      const textEls = this.querySelectorAll(lyricEl, 'text');
      const hasElision = this.querySelector(lyricEl, 'elision') !== null;
      const rawText =
        textEls.length > 1 && hasElision
          ? Array.from(textEls)
              .map((el) => el.textContent || '')
              .join('‿')
          : this.getText(lyricEl, 'text') || '';
      const text = rawText.replace(/_/g, '‿');
      const syllabic = this.getText(lyricEl, 'syllabic') as Syllabic | null;
      const extend = this.querySelector(lyricEl, 'extend') !== null;
      const number = parseInt(lyricEl.getAttribute('number') || '1');

      if (text || extend) {
        lyrics[number - 1] = {
          text,
          syllabic: syllabic || undefined,
          isExtension: extend || undefined,
          placement: this.getPlacement(lyricEl),
        };
      }
    });

    return {
      duration,
      pitch: { midiNumber, step: this.stepToNumber(step), alter, octave },
      unpitched,
      dotCount,
      accidental,
      accidentalDisplay,
      fermataShape,
      slur,
      tie,
      tieSpans: dedupedTieSpans.length > 0 ? dedupedTieSpans : undefined,
      laissezVibrer,
      slurs: dedupedSlurs.length > 0 ? dedupedSlurs : undefined,
      articulations: articulations.length > 0 ? articulations : undefined,
      dynamic,
      arpeggio,
      lyrics: lyrics.length > 0 ? lyrics : undefined,
      notehead,
      color,
      // Omitted entirely when nothing is set, so a plain note stays plain in
      // the saved JSON rather than carrying an empty object around.
      noteheadDisplay: Object.keys(noteheadDisplay).length > 0 ? noteheadDisplay : undefined,
      isGrace: isGrace || undefined,
      isCue: isCue || undefined,
      grace,
      tuplet,
      ornament,
      ornamentDetails,
      tremoloSpan,
      bowing,
      fingering,
      fingeringPlacement,
      stemDirection,
      glissando,
      slide,
      fret,
      string: stringNumber,
      isStringCircled,
      palmMute,
      letRing,
      tapping,
      rake,
      deadNote,
      tremoloPicking,
      sticking,
      secondaryBeamBreak,
      stemlet,
      frenchBeam,
      nestedTuplets,
      crossBarlineBeam,
      whammyBar,
      hammerOn,
      pullOff,
      harmonic,
      bend,
      vibrato,
      placement: this.getPlacement(noteElement),
    };
  }

  private parseHarmony(
    harmonyElement: Element,
  ): { symbol: string; diagram?: FretboardDiagram } | null {
    const root = this.querySelector(harmonyElement, 'root');
    if (!root) return null;
    const step = this.getText(root, 'root-step');
    if (!step) return null;
    const alter = this.getNumber(root, 'root-alter') || 0;
    const kind = this.getText(harmonyElement, 'kind') || 'major';
    let accidental = '';
    if (alter === 1) accidental = '#';
    else if (alter === -1) accidental = 'b';
    else if (alter === 2) accidental = '##';
    else if (alter === -2) accidental = 'bb';

    let kindNotation = '';

    switch (kind) {
      case 'major':
        kindNotation = '';
        break;
      case 'minor':
        kindNotation = 'm';
        break;
      case 'dominant':
        kindNotation = '7';
        break;
      case 'major-seventh':
        kindNotation = 'maj7';
        break;
      case 'minor-seventh':
        kindNotation = 'm7';
        break;
      case 'diminished':
        kindNotation = 'dim';
        break;
      case 'diminished-seventh':
        kindNotation = 'dim7';
        break;
      case 'half-diminished':
        kindNotation = 'm7b5';
        break;
      case 'augmented':
        kindNotation = '+';
        break;
      case 'suspended-fourth':
        kindNotation = 'sus4';
        break;
      case 'suspended-second':
        kindNotation = 'sus2';
        break;
      case 'major-sixth':
        kindNotation = '6';
        break;
      case 'minor-sixth':
        kindNotation = 'm6';
        break;
    }

    // Parse Frame (Fretboard Diagram)
    let diagram: FretboardDiagram | undefined = undefined;
    const frame = this.querySelector(harmonyElement, 'frame');

    if (frame) {
      diagram = this.parseFrame(frame);
    }

    const bass = this.querySelector(harmonyElement, 'bass');
    let bassPart = '';

    if (bass) {
      const bStep = this.getText(bass, 'bass-step');
      const bAlter = this.getNumber(bass, 'bass-alter') || 0;

      if (bStep) {
        let bAcc = '';
        if (bAlter === 1) bAcc = '#';
        else if (bAlter === -1) bAcc = 'b';
        bassPart = '/' + bStep + bAcc;
      }
    }
    return { symbol: step + accidental + kindNotation + bassPart, diagram };
  }

  private parseFrame(frame: Element): FretboardDiagram | undefined {
    const strings = this.getNumber(frame, 'frame-strings') || 6;
    const frets = this.getNumber(frame, 'frame-frets') || 5;
    const firstFret = this.getNumber(frame, 'first-fret') || 1;

    const dots: FretboardDot[] = [];
    const barres: FretboardBarre[] = [];
    const openStrings: number[] = [];
    const mutedStrings: number[] = [];

    const openBarres = new Map<number, number>(); // fret -> startString

    this.querySelectorAll(frame, 'frame-note').forEach((fn) => {
      const string = this.getNumber(fn, 'string');
      const fret = this.getNumber(fn, 'fret');
      const fingering = this.getText(fn, 'fingering');
      const barre = this.querySelector(fn, 'barre')?.getAttribute('type'); // start/stop

      if (string !== null && fret !== null) {
        if (fret === 0) {
          openStrings.push(string);
        } else if (fret < 0) {
          mutedStrings.push(string);
        } else {
          dots.push({ string, fret, label: fingering || undefined });
        }

        if (barre === 'start') {
          openBarres.set(fret, string);
        } else if (barre === 'stop') {
          const startString = openBarres.get(fret);

          if (startString !== undefined) {
            barres.push({
              fret,
              startString: Math.min(startString, string),
              endString: Math.max(startString, string),
            });
            openBarres.delete(fret);
          }
        }
      }
    });

    // MusicXML handling of barres is complex (start/stop on strings).
    // Simple implementation: Group dots/barres later or parse strictly if provided.
    // For now, let's extract basic dots.
    // Note: Real parsing of barres requires tracking the 'start' and 'stop' across strings for the same fret.

    return {
      strings,
      frets,
      startingFret: firstFret,
      dots,
      barres: barres.length > 0 ? barres : undefined,
      openStrings: openStrings.length > 0 ? openStrings : undefined,
      mutedStrings: mutedStrings.length > 0 ? mutedStrings : undefined,
    };
  }

  private parseBarlines(measureElement: Element): {
    repeats: Repeat[];
    volta?: Volta;
    barlineStyle: BarlineStyle;
    /** A fermata on this measure's *closing* barline. */
    barlineFermata?: BarlineFermata;
    /** A fermata on its *opening* one, which is the previous measure's closing barline. */
    openingBarlineFermata?: BarlineFermata;
  } {
    const repeats: Repeat[] = [];
    let volta: Volta | undefined = undefined;
    let barlineStyle: BarlineStyle = BarlineStyle.Regular;
    let barlineFermata: BarlineFermata | undefined = undefined;
    let openingBarlineFermata: BarlineFermata | undefined = undefined;
    this.querySelectorAll(measureElement, 'barline').forEach((barline) => {
      const location = barline.getAttribute('location') || 'right';
      const barStyle = this.getText(barline, 'bar-style');

      // The one place MusicXML lets a mark attach to something other than a note: a fermata
      // on the barline itself, marking the end of a section. Dropped entirely until now.
      const fermataEl = this.querySelector(barline, 'fermata');

      if (fermataEl) {
        const fermata: BarlineFermata =
          fermataEl.getAttribute('type') === 'inverted' ? { placement: 'below' } : {};
        if (location === 'left') openingBarlineFermata = fermata;
        else barlineFermata = fermata;
      }

      if (location === 'right') {
        if (barStyle === 'light-light') barlineStyle = BarlineStyle.Double;
        else if (barStyle === 'light-heavy') barlineStyle = BarlineStyle.Final;
        else if (barStyle === 'dotted') barlineStyle = BarlineStyle.Dotted;
        else if (barStyle === 'dashed') barlineStyle = BarlineStyle.Dashed;
        else if (barStyle === 'heavy') barlineStyle = BarlineStyle.Heavy;
        else if (barStyle === 'none') barlineStyle = BarlineStyle.None;
        else if (barStyle === 'tick') barlineStyle = BarlineStyle.Tick;
        else if (barStyle === 'short') barlineStyle = BarlineStyle.Short;
      }

      const repeatEl = this.querySelector(barline, 'repeat');

      if (repeatEl) {
        const direction = repeatEl.getAttribute('direction');
        const times = repeatEl.getAttribute('times');
        repeats.push({
          type: direction === 'forward' ? 'start' : 'end',
          times: times ? parseInt(times) : undefined,
        });
      }

      const ending = this.querySelector(barline, 'ending');

      if (ending) {
        const type = ending.getAttribute('type');
        const numberAttr = ending.getAttribute('number');
        // Handle "1,2" or "1 2"
        const numbers = numberAttr
          ? numberAttr
              .split(/[,\s]+/)
              .map((n) => parseInt(n))
              .filter((n) => !isNaN(n))
          : [];
        const placement = ending.getAttribute('placement') as 'above' | 'below' | null;

        // A one-bar ending writes both halves on the same measure — `start` on its left
        // barline and `stop` on its right. Letting the second overwrite the first, as this
        // did, threw away the ending's number along with its opening hook, and printed a
        // bracket that closed without ever having begun.
        const openedHere = volta?.type === 'start';

        if (type === 'start') volta = { type: 'start', numbers, placement: placement || undefined };
        else if (type === 'stop')
          volta = {
            type: openedHere ? 'both' : 'stop',
            numbers: openedHere ? volta!.numbers : numbers,
            placement: placement || volta?.placement || undefined,
          };
        else if (type === 'discontinue')
          volta = {
            type: 'both',
            numbers: openedHere ? volta!.numbers : numbers,
            placement: placement || volta?.placement || undefined,
          };
      }
    });
    return { repeats, volta, barlineStyle, barlineFermata, openingBarlineFermata };
  }

  private postProcess(score: ScoreJSON): ScoreJSON {
    this.cleanAccidentals(score);
    this.applyAutoBeaming(score);
    this.closeDanglingSyllables(score);
    return score;
  }

  /**
   * A verse's last syllable ends its word, whatever the file says.
   *
   * Exporters leave a word open at the end of a piece — Verdi's "rò." is written `middle` — and
   * a syllable that begins or continues a word is drawn with a hyphen after it, reaching for a
   * next syllable that never comes: a lone dash after the final word (VER-L2).
   */
  private closeDanglingSyllables(score: ScoreJSON): void {
    for (const part of score.parts) {
      for (const staff of part.staves) {
        const last = new Map<string, { note: NoteJSON; verse: number }>();

        for (const measure of staff.measures) {
          (measure.voices || []).forEach((voice: NoteSetJSON[], voiceIndex: number) => {
            for (const ns of voice) {
              const note = ns.notes[0];
              (note?.lyrics ?? []).forEach((lyric, verse) => {
                if (lyric?.text?.trim()) last.set(`${voiceIndex}:${verse}`, { note, verse });
              });
            }
          });
        }

        for (const { note, verse } of last.values()) {
          const lyric = note.lyrics![verse];

          if (lyric.syllabic === Syllabic.Begin) {
            note.lyrics![verse] = { ...lyric, syllabic: Syllabic.Single };
          } else if (lyric.syllabic === Syllabic.Middle) {
            note.lyrics![verse] = { ...lyric, syllabic: Syllabic.End };
          }
        }
      }
    }
  }

  private applyAutoBeaming(score: ScoreJSON): void {
    const timeSig = score.timeSignature || { beats: 4, beatType: 4 };

    score.parts.forEach((part: PartJSON, partIndex: number) => {
      part.staves.forEach((staff: StaffJSON, staffIndex: number) => {
        let currentTimeSig: TimeSignature = {
          beats: timeSig.beats,
          beatType: timeSig.beatType,
        };

        staff.measures.forEach((measure: MeasureJSON, measureIndex: number) => {
          if (measure.timeSignature) {
            currentTimeSig = {
              beats: measure.timeSignature.beats,
              beatType: measure.timeSignature.beatType,
            };
          }

          // If the measure has NO manual beaming tags at all, auto-beam it
          const hasManualBeaming = (measure.voices || []).some((voice: NoteSetJSON[]) =>
            voice.some((ns: NoteSetJSON) =>
              ns.notes.some(
                (n: NoteJSON) => n.beamGroup !== undefined || n.beamLevels !== undefined,
              ),
            ),
          );

          if (!hasManualBeaming) {
            // One implementation of beam grouping, not two. The copy that used to live here
            // had drifted a long way from `Measure.autoBeam`: it counted a grace note's
            // written value as real time — so every beat after one in the bar was measured
            // from the wrong place — beamed grace notes to the principals they decorate, and
            // handed out `Math.random()` group ids, which is exactly what `ENG-B7` fixed on
            // the other side. Only the groups are taken back; the JSON is otherwise untouched.
            // Pass a deterministic position-based seed so auto-beam group IDs stay stable
            // across parses and round-trips while remaining distinct across parts/staves/bars.
            const beamed = Measure.fromJSON({
              ...measure,
              uuid: `auto:${partIndex}:${staffIndex}:${measureIndex}`,
            }).autoBeam(currentTimeSig);

            (measure.voices || []).forEach((voice: NoteSetJSON[], voiceIndex: number) => {
              voice.forEach((ns: NoteSetJSON, noteIndex: number) => {
                const group = beamed.voices[voiceIndex]?.[noteIndex]?.beamGroup;
                for (const n of ns.notes) n.beamGroup = group;
              });
            });
          }
        });
      });
    });
  }

  private cleanAccidentals(score: ScoreJSON): void {
    const stepNames = MusicXMLParser.KEY_STEPS;

    // What each letter sounds like under the signature the score opens in. Read from the
    // signature's own accidentals so that a non-traditional one — where no number of fifths
    // describes what is written — governs the bar's accidentals as its own key.
    const getKeyMap = () => {
      const map: Record<string, number> = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };

      for (const acc of keySignatureAccidentals(score.keySignature)) {
        map[stepNames[acc.step]] = acc.alter;
      }
      return map;
    };
    score.parts.forEach((part: PartJSON) => {
      part.staves.forEach((staff: StaffJSON) => {
        staff.measures.forEach((measure: MeasureJSON) => {
          const state = getKeyMap();
          (measure.voices || []).forEach((voice: NoteSetJSON[]) => {
            voice.forEach((ns: NoteSetJSON) => {
              ns.notes.forEach((note: NoteJSON) => {
                if (note.isRest || !note.pitch) return;
                const step = stepNames[note.pitch.step];
                const alter = note.pitch.alter ?? 0;
                const hasIncomingTie = (note.tieSpans || []).some(
                  (span) => span.placement === 'stop' || span.placement === 'continue',
                );
                const isCourtesyAccidental =
                  !!note.accidentalDisplay?.cautionary ||
                  !!note.accidentalDisplay?.editorial ||
                  !!note.accidentalDisplay?.parenthesized;

                if (hasIncomingTie && !isCourtesyAccidental) {
                  note.accidental = undefined;
                  state[step] = alter;
                  return;
                }

                if (note.accidental) {
                  if (state[step] === alter && !isCourtesyAccidental) note.accidental = undefined;
                  else state[step] = alter;
                } else if (state[step] !== alter) {
                  note.accidental =
                    alter === 0
                      ? Accidental.Natural
                      : alter === 1
                        ? Accidental.Sharp
                        : Accidental.Flat;
                  state[step] = alter;
                }
              });
            });
          });
        });
      });
    });
  }

  private pitchToMidi(step: string, octave: number, alter: number = 0): number {
    const steps: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    return (octave + 1) * 12 + (steps[step.toUpperCase()] ?? 0) + alter;
  }

  private mapDuration(type: string): Duration {
    const map: Record<string, Duration> = {
      maxima: Duration.Longa,
      long: Duration.Longa,
      longa: Duration.Longa,
      breve: Duration.Breve,
      whole: Duration.Whole,
      half: Duration.Half,
      quarter: Duration.Quarter,
      eighth: Duration.Eighth,
      '16th': Duration.Sixteenth,
      '32nd': Duration.ThirtySecond,
      '64th': Duration.SixtyFourth,
      '128th': Duration.OneHundredTwentyEighth,
      '256th': Duration.TwoHundredFiftySixth,
    };
    return map[type] ?? Duration.Quarter;
  }

  private mapClef(sign: string, line: number = 0, octaveChange: number = 0): Clef {
    switch (sign.toUpperCase()) {
      case 'G':
        if (line === 1) return Clef.FrenchViolin;
        if (octaveChange >= 2) return Clef.Treble15maAlta;
        if (octaveChange === 1) return Clef.Treble8vaAlta;
        return octaveChange === -1 ? Clef.Treble8vaBassa : Clef.Treble;
      case 'F':
        if (line === 3) return Clef.Baritone;
        if (octaveChange <= -2) return Clef.Bass15maBassa;
        if (octaveChange === 1) return Clef.Bass8vaAlta;
        return octaveChange === -1 ? Clef.Bass8vaBassa : Clef.Bass;
      case 'C':
        if (line === 1) return Clef.Soprano;
        if (line === 2) return Clef.MezzoSoprano;
        if (line === 5) return Clef.Baritone;
        return line === 4 ? Clef.Tenor : Clef.Alto;
      case 'PERCUSSION':
        return Clef.Percussion;
      case 'TAB':
        return Clef.Tab;
      default:
        return Clef.Treble;
    }
  }

  private mapAccidental(alter: number): Accidental | undefined {
    if (alter === 1) return Accidental.Sharp;
    if (alter === -1) return Accidental.Flat;
    if (alter === 0) return Accidental.Natural;
    if (alter === 2) return Accidental.DoubleSharp;
    if (alter === -2) return Accidental.DoubleFlat;
    if (alter === 3) return Accidental.TripleSharp;
    if (alter === -3) return Accidental.TripleFlat;
    if (alter === 0.5) return Accidental.QuarterSharp;
    if (alter === -0.5) return Accidental.QuarterFlat;
    if (alter === 1.5) return Accidental.ThreeQuartersSharp;
    if (alter === -1.5) return Accidental.ThreeQuartersFlat;
    return undefined;
  }

  private stepToNumber(step: string): number {
    const map: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
    return map[step.toUpperCase()] ?? 0;
  }

  /** C = 0 … B = 6, as `Pitch` numbers the letters. */
  private static readonly KEY_STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

  /**
   * MusicXML's `<accidental>` and `<key-accidental>` vocabulary, for the signs a number of
   * semitones does not name on its own.
   */
  private static readonly KEY_ACCIDENTALS: Record<string, Accidental> = {
    sharp: Accidental.Sharp,
    flat: Accidental.Flat,
    natural: Accidental.Natural,
    'double-sharp': Accidental.DoubleSharp,
    'sharp-sharp': Accidental.DoubleSharp,
    'flat-flat': Accidental.DoubleFlat,
    'double-flat': Accidental.DoubleFlat,
    'triple-sharp': Accidental.TripleSharp,
    'triple-flat': Accidental.TripleFlat,
    'quarter-sharp': Accidental.QuarterSharp,
    'quarter-flat': Accidental.QuarterFlat,
    'three-quarters-sharp': Accidental.ThreeQuartersSharp,
    'three-quarters-flat': Accidental.ThreeQuartersFlat,
  };

  /**
   * A `<key>` element, traditional or not.
   *
   * MusicXML writes a key one of two ways, and they are mutually exclusive: `<fifths>` names a
   * traditional key outright, or a run of `<key-step>`/`<key-alter>` pairs states a
   * non-traditional one accidental by accidental. The pairs are positional — the nth step goes
   * with the nth alter, and `<key-octave number="n">` pins the nth of them to an octave — so
   * the children are read in document order rather than plucked out by name.
   *
   * A custom signature still gets a `fifths`, estimated from the accidentals it carries, since
   * transposition and chord analysis have nothing else to go on.
   */
  private parseKeySignature(keyElement: Element): KeySignature | null {
    const fifths = this.getNumber(keyElement, 'fifths');
    if (fifths !== null) return { fifths };

    const steps: number[] = [];
    const alters: number[] = [];
    const accidentals: (Accidental | undefined)[] = [];

    // `childNodes` rather than `children`, which the Node-side DOM does not implement — and
    // reading it as empty would turn every non-traditional signature into C major in silence.
    for (const node of Array.from(keyElement.childNodes ?? [])) {
      if (node.nodeType !== 1) continue;
      const child = node as Element;
      const text = child.textContent?.trim() ?? '';

      if (child.tagName === 'key-step') {
        steps.push(MusicXMLParser.KEY_STEPS.indexOf(text.toUpperCase()));
        // An accidental of its own is optional, so the slot is reserved as the step arrives
        // and filled in only if one follows.
        while (accidentals.length < steps.length) accidentals.push(undefined);
      } else if (child.tagName === 'key-alter') {
        alters.push(parseFloat(text));
      } else if (child.tagName === 'key-accidental') {
        if (steps.length > 0) accidentals[steps.length - 1] = MusicXMLParser.KEY_ACCIDENTALS[text];
      }
    }

    if (steps.length === 0) return null;

    const list: KeySignatureAccidental[] = steps
      .map((step, i) => ({ step, alter: alters[i] ?? 0, accidental: accidentals[i] }))
      .filter((acc) => acc.step >= 0);

    // <key-octave number="n"> is 1-based, and counts the accidentals in the order above.
    for (const el of this.querySelectorAll(keyElement, 'key-octave')) {
      const index = parseInt(el.getAttribute('number') ?? '', 10) - 1;
      const octave = parseInt(el.textContent?.trim() ?? '', 10);

      if (list[index] && Number.isFinite(octave)) list[index].octave = octave;
    }

    return { fifths: nearestTraditionalFifths(list), accidentals: list };
  }

  private getText(element: Element | Document, tagName: string): string | null {
    const child = this.querySelector(element, tagName);
    return child?.textContent ?? null;
  }

  private getNumber(element: Element, tagName: string): number | null {
    const text = this.getText(element, tagName);
    return text !== null ? parseFloat(text) : null;
  }

  private getPlacement(element: Element): Placement | undefined {
    const placement = element.getAttribute('placement');
    const aboveBelow = placement === 'above' || placement === 'below' ? placement : undefined;

    if (!this.options.useOriginalTextPositions) {
      return aboveBelow ? { aboveBelow } : undefined;
    }

    const defaultX = element.getAttribute('default-x');
    const defaultY = element.getAttribute('default-y');
    const relativeX = element.getAttribute('relative-x');
    const relativeY = element.getAttribute('relative-y');

    if (
      defaultX === null &&
      defaultY === null &&
      relativeX === null &&
      relativeY === null &&
      placement === null
    ) {
      return undefined;
    }

    const parseAttr = (val: string | null): number | undefined => {
      if (val === null || val === undefined || val.trim() === '') return undefined;
      const parsed = parseFloat(val);
      return Number.isNaN(parsed) ? undefined : parsed;
    };

    return {
      defaultX: parseAttr(defaultX),
      defaultY: parseAttr(defaultY),
      relativeX: parseAttr(relativeX),
      relativeY: parseAttr(relativeY),
      aboveBelow,
    };
  }
}
