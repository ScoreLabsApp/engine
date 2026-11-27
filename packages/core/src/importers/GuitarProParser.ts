import JSZip from 'jszip';

import { MeasureJSON } from '../models/Measure.js';
import { NoteJSON } from '../models/Note.js';
import { NoteSetJSON } from '../models/NoteSet.js';
import { PartJSON } from '../models/Part.js';
import { ScoreJSON } from '../models/Score.js';
import { StaffJSON } from '../models/Staff.js';
import { Clef } from '../types/Clef.js';
import { Duration } from '../types/Duration.js';
import { HarmonicType } from '../types/Technical.js';

/**
 * Guitar Pro 7 and 8 (`.gp`) import.
 *
 * A `.gp` file is a ZIP whose `Content/score.gpif` is an XML document. Unlike MusicXML it is
 * heavily normalised: bars point at voices by id, voices at beats, beats at notes and a
 * rhythm, and every one of those lives in its own flat list. So the parser reads the tables
 * first and then walks the references.
 *
 * Not covered: the older binary `.gp3` / `.gp4` / `.gp5` formats and Guitar Pro 6's
 * compressed `.gpx` container, which are byte-level formats rather than XML.
 */
export class GuitarProParser {
  constructor(private readonly _domParser?: DOMParser) {}

  /** True when the bytes look like a Guitar Pro 7/8 archive. */
  static isGuitarProFile(name: string): boolean {
    return /\.gp$/i.test(name.trim());
  }

  async parseBinary(data: ArrayBuffer): Promise<ScoreJSON> {
    const zip = await JSZip.loadAsync(data);
    const entry = zip.file('Content/score.gpif') ?? zip.file(/score\.gpif$/i)[0] ?? null;

    if (!entry) {
      throw new Error('Not a Guitar Pro 7/8 file: no Content/score.gpif inside the archive.');
    }
    return this.parse(await entry.async('string'));
  }

  parse(gpif: string): ScoreJSON {
    const doc = this.parseXml(gpif);
    const root = doc.documentElement;
    if (!root) throw new Error('Guitar Pro file contains no XML.');

    // ── Flat tables, read once and then referenced by id ──
    const rhythms = this.indexById(root, 'Rhythms > Rhythm', 'Rhythm');
    const notes = this.indexById(root, 'Notes > Note', 'Note');
    const beats = this.indexById(root, 'Beats > Beat', 'Beat');
    const voices = this.indexById(root, 'Voices > Voice', 'Voice');
    const bars = this.indexById(root, 'Bars > Bar', 'Bar');

    const scoreEl = this.first(root, 'Score');
    const title = this.text(scoreEl, 'Title') || 'Untitled';
    const artist = this.text(scoreEl, 'Artist') || this.text(scoreEl, 'Music') || '';

    const tracks = this.all(root, 'Tracks > Track');
    const masterBars = this.all(root, 'MasterBars > MasterBar');

    const parts: PartJSON[] = tracks.map((track, trackIndex) => {
      const tuning = this.readTuning(track);
      const capo = this.readCapo(track);
      const isTab = tuning.length > 0;

      const measures: MeasureJSON[] = masterBars.map((masterBar) => {
        // <Bars> on a master bar lists one bar id per track, in track order.
        const barIds = this.numbers(this.text(masterBar, 'Bars'));
        const bar = bars.get(barIds[trackIndex]);
        return this.buildMeasure(bar, masterBar, voices, beats, notes, rhythms, tuning.length);
      });

      const staff: StaffJSON = {
        clef: isTab ? Clef.Tab : Clef.Treble,
        measures,
        lineCount: isTab ? tuning.length : 5,
        tuning: isTab ? tuning.map((midiNumber) => ({ midiNumber })) : undefined,
        capo: capo || undefined,
      };

      return {
        name: this.text(track, 'Name') || `Track ${trackIndex + 1}`,
        abbreviation: this.text(track, 'ShortName') || undefined,
        staves: [staff],
        instrument: this.guessInstrument(this.text(track, 'Name') || ''),
      } as PartJSON;
    });

    return {
      title,
      composer: artist,
      keySignature: { fifths: this.readKeyFifths(masterBars[0]) },
      parts,
      bpm: this.readTempo(root),
      measureMetadata: masterBars.map((mb) => ({
        timeSignature: this.readTime(mb),
        repeats: [],
        isPickup: false,
        systemBreak: false,
        pageBreak: false,
      })),
    } as ScoreJSON;
  }

  // ── Measure construction ──────────────────────────────────────────────────

  private buildMeasure(
    bar: Element | undefined,
    masterBar: Element,
    voices: Map<number, Element>,
    beats: Map<number, Element>,
    notes: Map<number, Element>,
    rhythms: Map<number, Element>,
    stringCount: number,
  ): MeasureJSON {
    const built: NoteSetJSON[][] = [];

    // <Voices> is four slots; -1 means the voice is unused in this bar.
    const voiceIds = bar ? this.numbers(this.text(bar, 'Voices')) : [];

    voiceIds.forEach((voiceId) => {
      if (voiceId < 0) return;
      const voice = voices.get(voiceId);
      if (!voice) return;

      const noteSets: NoteSetJSON[] = [];

      this.numbers(this.text(voice, 'Beats')).forEach((beatId) => {
        const beat = beats.get(beatId);
        if (!beat) return;
        noteSets.push(this.buildNoteSet(beat, notes, rhythms, stringCount));
      });

      if (noteSets.length > 0) built.push(noteSets);
    });

    if (built.length === 0) {
      built.push([{ notes: [{ duration: Duration.Whole, isRest: true }] } as NoteSetJSON]);
    }

    return {
      voices: built,
      timeSignature: this.readTime(masterBar),
    } as MeasureJSON;
  }

  private buildNoteSet(
    beat: Element,
    notes: Map<number, Element>,
    rhythms: Map<number, Element>,
    stringCount: number,
  ): NoteSetJSON {
    const rhythmRef = this.first(beat, 'Rhythm')?.getAttribute('ref');
    const rhythm = rhythmRef ? rhythms.get(parseInt(rhythmRef, 10)) : undefined;
    const { duration, dotCount, tuplet } = this.readRhythm(rhythm);

    const noteIds = this.numbers(this.text(beat, 'Notes'));

    if (noteIds.length === 0) {
      return { notes: [{ duration, dotCount, isRest: true }] } as NoteSetJSON;
    }

    const built: NoteJSON[] = [];

    noteIds.forEach((id) => {
      const note = notes.get(id);
      if (!note) return;
      built.push(this.buildNote(note, duration, dotCount, tuplet, stringCount));
    });

    if (built.length === 0) {
      return { notes: [{ duration, dotCount, isRest: true }] } as NoteSetJSON;
    }
    return { notes: built } as NoteSetJSON;
  }

  private buildNote(
    note: Element,
    duration: Duration,
    dotCount: number,
    tuplet: NoteJSON['tuplet'],
    stringCount: number,
  ): NoteJSON {
    const props = this.properties(note);
    const gpString = this.propNumber(props, 'String');
    const fret = this.propNumber(props, 'Fret');

    // Guitar Pro numbers strings from 0 upward starting at the LOWEST-sounding string, and
    // lists <Pitches> low to high. ScoreLabs numbers from 1 at the highest string, so the
    // two run in opposite directions. Getting this backwards would mirror every tab
    // vertically, which is why it is spelled out rather than inlined.
    const string = gpString !== undefined && stringCount > 0 ? stringCount - gpString : undefined;

    const tie = this.first(note, 'Tie');
    const tieDestination = tie?.getAttribute('destination') === 'true';
    const tieOrigin = tie?.getAttribute('origin') === 'true';

    const built: NoteJSON = {
      duration,
      dotCount,
      tuplet,
      fret: fret ?? undefined,
      string,
      tie: tieOrigin || undefined,
      tieSpans: tieOrigin
        ? [{ placement: tieDestination ? 'continue' : 'start', number: 1 }]
        : tieDestination
          ? [{ placement: 'stop', number: 1 }]
          : undefined,
    } as NoteJSON;

    if (this.propEnabled(props, 'PalmMuted')) built.palmMute = 'single';
    if (this.propEnabled(props, 'Muted')) built.deadNote = true;
    if (this.propEnabled(props, 'Tapped')) built.tapping = true;
    if (this.propEnabled(props, 'LetRing')) built.letRing = 'single';

    // Hammer-on and pull-off share one flag in Guitar Pro; which one it is depends on
    // whether the next note is higher, and that is not knowable from this note alone.
    if (this.propEnabled(props, 'HopoOrigin')) built.hammerOn = 'start';
    if (this.propEnabled(props, 'HopoDestination')) built.hammerOn = 'stop';

    const harmonicType = this.propString(props, 'HarmonicType');

    if (harmonicType) {
      built.harmonic = {
        type: harmonicType === 'Natural' ? HarmonicType.Natural : HarmonicType.Artificial,
      };
    }

    if (this.propEnabled(props, 'Bended')) {
      // Bend values are in cents-like units of 25 per quarter tone; 100 is a whole tone.
      const destination = this.propNumber(props, 'BendDestinationValue') ?? 100;
      built.bend = { alter: Math.round((destination / 100) * 2) / 1 };
    }

    const slide = this.propNumber(props, 'Slide');

    if (slide !== undefined && slide > 0) {
      // Bit 1 is a shift slide, bit 2 legato; the rest are scoops and falls.
      built.slide = { type: slide & 2 ? 'legato' : 'shift', placement: 'start', number: 1 };
    }

    return built;
  }

  // ── Small readers ─────────────────────────────────────────────────────────

  private readRhythm(rhythm: Element | undefined): {
    duration: Duration;
    dotCount: number;
    tuplet?: NoteJSON['tuplet'];
  } {
    const map: Record<string, Duration> = {
      Whole: Duration.Whole,
      Half: Duration.Half,
      Quarter: Duration.Quarter,
      Eighth: Duration.Eighth,
      '16th': Duration.Sixteenth,
      '32nd': Duration.ThirtySecond,
      '64th': Duration.SixtyFourth,
      '128th': Duration.OneHundredTwentyEighth,
      '256th': Duration.TwoHundredFiftySixth,
    };
    const value = this.text(rhythm, 'NoteValue') || 'Quarter';
    const dots = this.first(rhythm, 'AugmentationDot');
    const tupletEl = this.first(rhythm, 'PrimaryTuplet');
    const actual = tupletEl ? parseInt(tupletEl.getAttribute('num') || '0', 10) : 0;
    const normal = tupletEl ? parseInt(tupletEl.getAttribute('den') || '0', 10) : 0;

    return {
      duration: map[value] ?? Duration.Quarter,
      dotCount: dots ? parseInt(dots.getAttribute('count') || '1', 10) : 0,
      tuplet:
        actual > 0 && normal > 0
          ? ({ actual, normal, type: 'start' } as NoteJSON['tuplet'])
          : undefined,
    };
  }

  private readTuning(track: Element): number[] {
    const props = this.all(track, 'Property');
    const tuningProp = props.find((p) => p.getAttribute('name') === 'Tuning');
    const pitches = tuningProp ? this.text(tuningProp, 'Pitches') : null;
    if (!pitches) return [];
    // <Pitches> runs low string to high; ScoreLabs stores high string first.
    return this.numbers(pitches).reverse();
  }

  private readCapo(track: Element): number {
    const props = this.all(track, 'Property');
    const capo = props.find((p) => p.getAttribute('name') === 'CapoFret');
    return capo ? (this.number(this.text(capo, 'Fret')) ?? 0) : 0;
  }

  private readTempo(root: Element): number {
    const automations = this.all(root, 'Automation');
    const tempo = automations.find((a) => this.text(a, 'Type') === 'Tempo');
    // <Value> is "bpm beatUnit", e.g. "120 2".
    const value = tempo ? this.text(tempo, 'Value') : null;
    return value ? (this.number(value.split(/\s+/)[0]) ?? 120) : 120;
  }

  private readTime(masterBar: Element | undefined): { beats: number; beatType: number } {
    const raw = this.text(masterBar, 'Time') || '4/4';
    const [beats, beatType] = raw.split('/').map((n) => parseInt(n, 10));
    return { beats: beats || 4, beatType: beatType || 4 };
  }

  private readKeyFifths(masterBar: Element | undefined): number {
    const key = this.first(masterBar, 'Key');
    return this.number(this.text(key, 'AccidentalCount')) ?? 0;
  }

  private guessInstrument(name: string): PartJSON['instrument'] {
    const lower = name.toLowerCase();
    if (lower.includes('bass')) return { key: 'bass', sound: 'bass' } as PartJSON['instrument'];
    if (lower.includes('ukulele')) {
      return { key: 'ukulele', sound: 'ukulele' } as PartJSON['instrument'];
    }
    if (lower.includes('electric')) {
      return { key: 'electric-guitar', sound: 'electric-guitar' } as PartJSON['instrument'];
    }
    return { key: 'guitar', sound: 'guitar' } as PartJSON['instrument'];
  }

  // ── XML helpers ───────────────────────────────────────────────────────────

  private parseXml(xml: string): Document {
    if (/<!ENTITY\s+\w+\s+(SYSTEM|PUBLIC)/i.test(xml)) {
      throw new Error('Security Error: External entity declarations are forbidden.');
    }

    const parser =
      this._domParser ?? (typeof DOMParser !== 'undefined' ? new DOMParser() : undefined);

    if (!parser) {
      throw new Error('No DOMParser available. Please provide one in the constructor.');
    }
    return parser.parseFromString(xml, 'application/xml');
  }

  /** Direct children of `root` matching a `Parent > Child` path, keyed by their id. */
  private indexById(root: Element, selector: string, tag: string): Map<number, Element> {
    const result = new Map<number, Element>();
    this.all(root, selector).forEach((el) => {
      const id = this.number(el.getAttribute('id'));
      if (id !== undefined) result.set(id, el);
    });
    void tag;
    return result;
  }

  private all(scope: Element | undefined, selector: string): Element[] {
    if (!scope) return [];
    return Array.from(scope.querySelectorAll(selector));
  }

  private first(scope: Element | undefined, selector: string): Element | undefined {
    return scope?.querySelector(selector) ?? undefined;
  }

  private text(scope: Element | undefined, selector: string): string | null {
    return this.first(scope, selector)?.textContent?.trim() ?? null;
  }

  private number(value: string | null | undefined): number | undefined {
    if (value === null || value === undefined || value.trim() === '') return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  private numbers(value: string | null): number[] {
    if (!value) return [];
    return value
      .trim()
      .split(/\s+/)
      .map((n) => parseInt(n, 10))
      .filter((n) => !Number.isNaN(n));
  }

  private properties(note: Element): Element[] {
    return this.all(note, 'Property');
  }

  private propertyNamed(props: Element[], name: string): Element | undefined {
    return props.find((p) => p.getAttribute('name') === name);
  }

  private propEnabled(props: Element[], name: string): boolean {
    const prop = this.propertyNamed(props, name);
    return !!prop && !!prop.querySelector('Enable');
  }

  private propNumber(props: Element[], name: string): number | undefined {
    const prop = this.propertyNamed(props, name);
    if (!prop) return undefined;
    // The value sits in a child named after the property, e.g. <Fret>3</Fret>.
    const child = prop.firstElementChild;
    return this.number(child?.textContent ?? null);
  }

  private propString(props: Element[], name: string): string | null {
    const prop = this.propertyNamed(props, name);
    return prop?.firstElementChild?.textContent?.trim() ?? null;
  }
}
