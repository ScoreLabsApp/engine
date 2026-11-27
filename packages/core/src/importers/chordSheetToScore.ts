import { chordRootPitchClass, parseChordSymbol } from '../models/ChordSymbol.js';
import { chordDiagram, chordTabPositions } from '../models/ChordVoicing.js';
import { PRESET_INSTRUMENTS } from '../models/Instrument.js';
import { Measure } from '../models/Measure.js';
import { Note } from '../models/Note.js';
import { NoteSet } from '../models/NoteSet.js';
import { Part } from '../models/Part.js';
import { Pitch } from '../models/Pitch.js';
import { Score } from '../models/Score.js';
import { Staff } from '../models/Staff.js';
import { Clef } from '../types/Clef.js';
import { Duration, decomposeDuration } from '../types/Duration.js';
import { Genre } from '../types/Genre.js';
import { InstrumentPreset } from '../types/InstrumentPreset.js';
import { KeySignature } from '../types/KeySignature.js';
import { Lyric } from '../types/Lyric.js';
import { MeasureMetadata } from '../types/MeasureMetadata.js';
import { TimeSignature } from '../types/TimeSignature.js';
import { STANDARD_GUITAR_TUNING, Tuning } from '../types/Tuning.js';
import { ChordSheet, ChordSheetLine, parseChordSheet } from './ChordSheetParser.js';

/**
 * How a chord is played out over its share of a bar.
 *
 * A chord sheet says what to play and roughly where in the words, never when — so a
 * tablature has to invent a rhythm. These are the shapes worth inventing; the import is
 * an ordinary editable Score, so a wrong guess is a starting point rather than a wall.
 */
export type StrumPattern = 'whole' | 'half' | 'quarters' | 'downUp8' | 'arpeggio';

/** `chart` keeps the one-chord-per-bar song sheet; `tab` and `both` write real tablature. */
export type ChordSheetLayout = 'chart' | 'tab' | 'both';

export interface ChordSheetImportOptions {
  /** Add a fretboard diagram to the first appearance of each chord. */
  includeDiagrams?: boolean;
  /** Tuning the diagrams and fret numbers are worked out for. */
  tuning?: Tuning;
  /** Instrument for the resulting part. */
  instrument?: InstrumentPreset;
  /** What to build. Defaults to the chord chart, which is what the paste dialog has always made. */
  layout?: ChordSheetLayout;
  /** Rhythm each chord is realised with on a tab staff. */
  strum?: StrumPattern;
  timeSignature?: TimeSignature;
  /** How many chords share a bar. `'auto'` decides per line from how many there are. */
  chordsPerBar?: 1 | 2 | 4 | 'auto';
  /** Whether a chord's words are spread across its strums or left on the first one. */
  lyricFit?: 'firstEvent' | 'words';
}

interface ResolvedOptions {
  includeDiagrams: boolean;
  tuning: Tuning;
  instrument: InstrumentPreset;
  layout: ChordSheetLayout;
  strum: StrumPattern;
  timeSignature: TimeSignature;
  chordsPerBar: 1 | 2 | 4 | 'auto';
  lyricFit: 'firstEvent' | 'words';
}

/** One chord and the words sung under it — the unit a bar is built from. */
interface Slot {
  chord?: string;
  text: string;
}

/**
 * Turn a chord sheet into a Score.
 *
 * `layout: 'chart'` (the default) lays it out as a song sheet: one measure per chord, the
 * symbol above it, the words underneath. `'tab'` and `'both'` go further and write the
 * chord's voicing onto a tablature staff in time, which is what makes an imported song
 * playable rather than just readable.
 *
 * The result is deliberately a normal Score — that is what lets the existing editor,
 * transposer, and player work on an imported song sheet without any special-casing.
 */
export function chordSheetToScore(
  input: string | ChordSheet,
  options: ChordSheetImportOptions = {},
): Score {
  const sheet = typeof input === 'string' ? parseChordSheet(input) : input;

  const resolved: ResolvedOptions = {
    includeDiagrams: options.includeDiagrams ?? true,
    tuning: options.tuning ?? STANDARD_GUITAR_TUNING,
    instrument: options.instrument ?? InstrumentPreset.Guitar,
    layout: options.layout ?? 'chart',
    strum: options.strum ?? 'quarters',
    timeSignature: options.timeSignature ?? { beats: 4, beatType: 4 },
    chordsPerBar: options.chordsPerBar ?? 'auto',
    lyricFit: options.lyricFit ?? 'words',
  };

  const built =
    resolved.layout === 'chart' ? buildChart(sheet, resolved) : buildTab(sheet, resolved);

  const tuningPitches = resolved.tuning.strings.map((midiNumber) => new Pitch(midiNumber));
  const preset = PRESET_INSTRUMENTS[resolved.instrument];
  const staves = buildStaves(built.measures, tuningPitches, sheet.capo, resolved);
  const part = new Part(preset.name, staves, preset.shortName, preset);

  const metadata = built.metadata;
  metadata[0] = { ...metadata[0], timeSignature: resolved.timeSignature };

  // A capo written as prose is advice, not part of the arrangement — showing it beats
  // silently transposing the whole song on the strength of a sentence.
  if (sheet.capoHint !== undefined && sheet.capo === undefined) {
    metadata[0] = { ...metadata[0], systemText: `Capo ${sheet.capoHint}` };
  }

  return new Score(
    sheet.title || 'Untitled',
    sheet.artist || '',
    parseKeySignature(sheet.key),
    [part],
    sheet.tempo || 120,
    Duration.Quarter,
    '',
    '',
    false,
    '',
    Genre.Unknown,
    '',
    0,
    resolved.layout === 'chart'
      ? // Chord-chart layout is the whole point: chord symbols and diagrams above, words below.
        { scoreType: 'chordChart' }
      : { scoreType: 'classic' },
    metadata,
  );
}

/** An empty sheet should still open as something editable rather than a blank page. */
function emptyMeasure(): Measure {
  return new Measure([[new NoteSet([new Note(Duration.Whole, undefined, true)])]]);
}

function defaultMetadata(): MeasureMetadata {
  return { repeats: [], isPickup: false, systemBreak: false, pageBreak: false };
}

interface BuiltMeasures {
  measures: Measure[];
  metadata: MeasureMetadata[];
}

/** The song-sheet layout: one whole-note measure per chord. */
function buildChart(sheet: ChordSheet, options: ResolvedOptions): BuiltMeasures {
  const measures: Measure[] = [];
  const metadata: MeasureMetadata[] = [];
  const diagrammed = new Set<string>();

  for (const section of sheet.sections) {
    let first = true;

    for (const line of section.lines) {
      for (const pair of line.pairs) {
        const text = pair.text.trim();
        // A pair with neither a chord nor a word carries nothing to show.
        if (!pair.chord && !text) continue;

        let note = new Note(Duration.Whole, undefined, true);
        if (pair.chord) note = note.withChord(pair.chord);
        if (text) note = note.withLyric({ text } as Lyric);
        note = withDiagram(note, pair.chord, diagrammed, options);

        measures.push(new Measure([[new NoteSet([note])]]));
        metadata.push(sectionMetadata(section.label, first));
        first = false;
      }
    }
  }

  if (measures.length === 0) {
    measures.push(emptyMeasure());
    metadata.push(defaultMetadata());
  }
  return { measures, metadata };
}

/**
 * The tablature layout: every chord becomes its voicing, strummed across its share of a bar,
 * with the words it carries spread over those strums.
 */
function buildTab(sheet: ChordSheet, options: ResolvedOptions): BuiltMeasures {
  const measures: Measure[] = [];
  const metadata: MeasureMetadata[] = [];
  const diagrammed = new Set<string>();
  const barBeats = (options.timeSignature.beats * 4) / options.timeSignature.beatType;

  for (const section of sheet.sections) {
    let firstOfSection = true;
    // A lyric line under a line of chords keeps sounding the last chord named.
    let lastChord: string | undefined;

    for (const line of section.lines) {
      const slots = lineSlots(line);
      if (slots.length === 0) continue;

      const perBar = chordsPerBarFor(slots, options.chordsPerBar);

      for (let i = 0; i < slots.length; i += perBar) {
        const bar = slots.slice(i, i + perBar);
        const noteSets: NoteSet[] = [];

        bar.forEach((slot) => {
          if (slot.chord) lastChord = slot.chord;
          const chord = slot.chord ?? lastChord;
          noteSets.push(
            ...slotNoteSets(chord, slot.text, barBeats / bar.length, diagrammed, options),
          );
        });

        if (noteSets.length === 0) continue;
        measures.push(new Measure([noteSets]));
        metadata.push(sectionMetadata(section.label, firstOfSection));
        firstOfSection = false;
      }
    }
  }

  if (measures.length === 0) {
    measures.push(emptyMeasure());
    metadata.push(defaultMetadata());
  }
  return { measures, metadata };
}

/**
 * The chords and words of one line, as bars-to-be.
 *
 * Pairs carrying neither a chord nor a word are dropped. Two chords written over the same
 * word arrive merged — the parser keeps `Eb Bb` rather than lose one of them — and are split
 * back apart here: on a chart they are one label, but a tablature has to play both, and
 * `Eb Bb` is not a chord anybody can voice.
 */
function lineSlots(line: ChordSheetLine): Slot[] {
  const slots: Slot[] = [];

  for (const pair of line.pairs) {
    const text = pair.text.trim();
    const chords = pair.chord ? pair.chord.split(/\s+/).filter(Boolean) : [];

    if (chords.length === 0) {
      if (text) slots.push({ text });
      continue;
    }

    // The words belong to the first of the chords; the rest are changes underneath them.
    chords.forEach((chord, index) => slots.push({ chord, text: index === 0 ? text : '' }));
  }

  return slots;
}

/**
 * How many chords share a bar.
 *
 * `'auto'` reads the line: one chord over a whole line of words is being held, and a line
 * crowded with chords is moving twice as fast. This is a guess, and the import dialog is
 * where it gets corrected.
 */
function chordsPerBarFor(slots: Slot[], setting: 1 | 2 | 4 | 'auto'): number {
  if (setting !== 'auto') return setting;
  const chords = slots.filter((s) => s.chord).length;
  if (chords > 4) return 2;
  return 1;
}

/** The note sets one chord occupies, strummed across `beats` quarter-beats. */
function slotNoteSets(
  chord: string | undefined,
  text: string,
  beats: number,
  diagrammed: Set<string>,
  options: ResolvedOptions,
): NoteSet[] {
  const events = eventBeats(beats, options.strum);
  const positions = chord ? chordTabPositions(chord, options.tuning) : [];
  const lyrics = splitLyric(text, events.length, options.lyricFit);
  const result: NoteSet[] = [];

  events.forEach((eventValue, eventIndex) => {
    // An event whose length is not a single notehead (a 7/8 bar's odd beat) is written as
    // tied notes rather than rounded away.
    const parts = decomposeDuration(eventValue);

    parts.forEach((part, partIndex) => {
      const isHead = eventIndex === 0 && partIndex === 0;
      const notes = eventNotes(positions, part.duration, part.dotCount, eventIndex, options);

      let decorated = notes.map((note, noteIndex) => {
        let out = note;
        if (partIndex < parts.length - 1) out = out.withTie(true);
        if (noteIndex > 0) return out;

        if (isHead && chord) {
          out = out.withChord(chord);
          out = withDiagram(out, chord, diagrammed, options);
        }

        const lyric = partIndex === 0 ? lyrics[eventIndex] : undefined;
        if (lyric) out = out.withLyric({ text: lyric } as Lyric);
        return out;
      });

      // A chord with no playable shape still gets its bar, carrying the symbol and words.
      if (decorated.length === 0) {
        let rest = new Note(part.duration, undefined, true, part.dotCount);
        if (isHead && chord) rest = rest.withChord(chord);
        const lyric = partIndex === 0 ? lyrics[eventIndex] : undefined;
        if (lyric) rest = rest.withLyric({ text: lyric } as Lyric);
        decorated = [rest];
      }

      result.push(new NoteSet(decorated));
    });
  });

  return result;
}

/** The notes sounding on one strum: the whole voicing, or a single string when arpeggiated. */
function eventNotes(
  positions: { string: number; fret: number }[],
  duration: Duration,
  dotCount: number,
  eventIndex: number,
  options: ResolvedOptions,
): Note[] {
  if (positions.length === 0) return [];
  const capo = 0;

  const place = (position: { string: number; fret: number }): Note =>
    new Note(duration, undefined, false, dotCount).withTab(
      position.fret,
      position.string,
      options.tuning,
      capo,
    );

  if (options.strum === 'arpeggio') {
    // Lowest string first, the way a picked chord is rolled out.
    const ordered = [...positions].sort((a, b) => b.string - a.string);
    return [place(ordered[eventIndex % ordered.length])];
  }
  return positions.map(place);
}

/** The length of each strum in a slot of `beats` quarter-beats. */
function eventBeats(beats: number, strum: StrumPattern): number[] {
  switch (strum) {
    case 'whole':
      return [beats];
    case 'half':
      return splitInto(beats, beats / 2);
    case 'quarters':
      return splitInto(beats, 1);
    case 'downUp8':
    case 'arpeggio':
      return splitInto(beats, 0.5);
  }
}

/** Fill `beats` with events of `unit`, the last one absorbing whatever is left over. */
function splitInto(beats: number, unit: number): number[] {
  if (unit <= 0) return [beats];
  const events: number[] = [];
  let remaining = beats;

  while (remaining > unit + 1e-6) {
    events.push(unit);
    remaining -= unit;
  }
  if (remaining > 1e-6) events.push(remaining);
  return events.length > 0 ? events : [beats];
}

/**
 * Spread a chord's words across its strums.
 *
 * One word per strum is crude but singable, and — unlike dropping the extra words — it
 * never loses anything: whatever does not fit rides along on the last strum.
 */
function splitLyric(
  text: string,
  events: number,
  fit: 'firstEvent' | 'words',
): (string | undefined)[] {
  const slots: (string | undefined)[] = new Array(events).fill(undefined);
  const trimmed = text.trim();
  if (!trimmed) return slots;

  if (fit === 'firstEvent' || events === 1) {
    slots[0] = trimmed;
    return slots;
  }

  const words = trimmed.split(/\s+/);

  words.forEach((word, index) => {
    if (index < events - 1) {
      slots[index] = word;
      return;
    }

    const last = events - 1;
    slots[last] = slots[last] ? `${slots[last]} ${word}` : word;
  });

  return slots;
}

function withDiagram(
  note: Note,
  chord: string | undefined,
  diagrammed: Set<string>,
  options: ResolvedOptions,
): Note {
  if (!options.includeDiagrams || !chord || diagrammed.has(chord)) return note;
  const diagram = chordDiagram(chord, options.tuning);
  if (!diagram) return note;

  diagrammed.add(chord);
  return note.withFretboardDiagram(diagram);
}

/** A section's first measure carries its name and starts a new system. */
function sectionMetadata(label: string | undefined, isFirst: boolean): MeasureMetadata {
  if (!isFirst) return defaultMetadata();
  return { ...defaultMetadata(), systemBreak: !!label, rehearsalMark: label };
}

function buildStaves(
  measures: Measure[],
  tuningPitches: Pitch[],
  capo: number | undefined,
  options: ResolvedOptions,
): Staff[] {
  if (options.layout === 'tab') {
    return [new Staff(Clef.Tab, measures, tuningPitches.length, tuningPitches, capo)];
  }

  const pitched = new Staff(Clef.Treble, measures, 5, tuningPitches, capo);
  if (options.layout === 'chart') return [pitched];

  // Notation on top, tablature below — the order players read them in. The tab staff owns
  // no music of its own, so the notes exist in exactly one place.
  return [pitched, pitched.asMirror(Clef.Tab, tuningPitches.length, tuningPitches, capo)];
}

/** Key signatures written as `Am`, `C`, `F#m` — the way a chord sheet names its key. */
function parseKeySignature(key: string | undefined): KeySignature {
  if (!key) return { fifths: 0 };
  const chord = parseChordSymbol(key);
  if (!chord) return { fifths: 0 };

  const majorFifths = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
  const pc = chordRootPitchClass(chord);
  const isMinor = chord.kind.startsWith('minor');
  // A minor key shares its signature with the major a minor third above.
  const effective = isMinor ? (pc + 3) % 12 : pc;
  const index = majorFifths.indexOf(effective);
  const fifths = index <= 6 ? index : index - 12;

  return { fifths };
}
