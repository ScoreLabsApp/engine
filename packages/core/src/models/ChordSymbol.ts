/**
 * Chord symbols: parsing the text a guitarist writes (`Am7`, `C#m7b5`, `G/B`) into
 * something the app can transpose, voice on a fretboard, and write back out as MusicXML.
 *
 * The symbol string stays the source of truth on `Note.chord` — this module is the lens
 * that turns it into structure and back, so nothing has to be stored twice.
 */

const STEP_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const STEP_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

export interface ChordSymbol {
  /** Diatonic step index, 0 = C. */
  step: number;
  /** Chromatic alteration of the root: -1 flat, +1 sharp. */
  alter: number;
  /** MusicXML `<kind>` value, e.g. `major`, `minor-seventh`, `suspended-fourth`. */
  kind: string;
  /** Everything after the root that named the quality, e.g. `m7`, `sus4`, `add9`. */
  quality: string;
  bass?: { step: number; alter: number };
  /** The symbol as originally written. */
  text: string;
}

/**
 * Quality suffixes, longest first so `maj7` is matched before `maj` and `m7b5` before `m7`.
 * Each maps to the MusicXML kind and the semitones above the root it implies.
 */
const QUALITIES: { suffix: string; kind: string; intervals: number[] }[] = [
  { suffix: 'maj7', kind: 'major-seventh', intervals: [0, 4, 7, 11] },
  { suffix: 'maj9', kind: 'major-ninth', intervals: [0, 4, 7, 11, 14] },
  { suffix: 'M7', kind: 'major-seventh', intervals: [0, 4, 7, 11] },
  { suffix: 'm7b5', kind: 'half-diminished', intervals: [0, 3, 6, 10] },
  { suffix: 'm7♭5', kind: 'half-diminished', intervals: [0, 3, 6, 10] },
  { suffix: 'dim7', kind: 'diminished-seventh', intervals: [0, 3, 6, 9] },
  { suffix: 'dim', kind: 'diminished', intervals: [0, 3, 6] },
  { suffix: 'sus4', kind: 'suspended-fourth', intervals: [0, 5, 7] },
  { suffix: 'sus2', kind: 'suspended-second', intervals: [0, 2, 7] },
  { suffix: 'sus', kind: 'suspended-fourth', intervals: [0, 5, 7] },
  { suffix: 'add9', kind: 'major', intervals: [0, 4, 7, 14] },
  { suffix: 'm11', kind: 'minor-11th', intervals: [0, 3, 7, 10, 14, 17] },
  { suffix: 'm9', kind: 'minor-ninth', intervals: [0, 3, 7, 10, 14] },
  { suffix: 'm7', kind: 'minor-seventh', intervals: [0, 3, 7, 10] },
  { suffix: 'm6', kind: 'minor-sixth', intervals: [0, 3, 7, 9] },
  { suffix: 'min', kind: 'minor', intervals: [0, 3, 7] },
  { suffix: 'm', kind: 'minor', intervals: [0, 3, 7] },
  { suffix: '13', kind: 'dominant-13th', intervals: [0, 4, 7, 10, 14, 21] },
  { suffix: '11', kind: 'dominant-11th', intervals: [0, 4, 7, 10, 17] },
  { suffix: '9', kind: 'dominant-ninth', intervals: [0, 4, 7, 10, 14] },
  { suffix: '7', kind: 'dominant', intervals: [0, 4, 7, 10] },
  { suffix: '6', kind: 'major-sixth', intervals: [0, 4, 7, 9] },
  { suffix: '5', kind: 'power', intervals: [0, 7] },
  { suffix: 'aug', kind: 'augmented', intervals: [0, 4, 8] },
  { suffix: '+', kind: 'augmented', intervals: [0, 4, 8] },
  { suffix: '°', kind: 'diminished', intervals: [0, 3, 6] },
  { suffix: 'ø', kind: 'half-diminished', intervals: [0, 3, 6, 10] },
  { suffix: '', kind: 'major', intervals: [0, 4, 7] },
];

/**
 * Whether what follows the quality is plausible chord decoration rather than a word.
 *
 * This guard is what stops ordinary words from being read as chords. Every quality list
 * ends with an empty suffix so a bare `C` parses, and without this check that same entry
 * would happily accept `Chorus`, `Dear` or `Face` — which then turns section headings and
 * lyrics into chord symbols.
 */
function isChordTail(tail: string): boolean {
  if (!tail) return true;
  return /^(?:\((?:[^)]*)\)|(?:add|sus|maj|min|dim|aug|alt|omit|no)\d{0,2}|[#b♯♭+-]\d{1,2}|\d{1,2})+$/.test(
    tail,
  );
}

function parseRoot(text: string): { step: number; alter: number; rest: string } | null {
  const match = /^([A-Ga-g])([#♯b♭]{0,2})(.*)$/.exec(text.trim());
  if (!match) return null;
  const [, letter, accidentals, rest] = match;
  let alter = 0;
  for (const ch of accidentals) alter += ch === '#' || ch === '♯' ? 1 : -1;
  return { step: STEP_NAMES.indexOf(letter.toUpperCase()), alter, rest };
}

/** Parse a chord symbol. Returns null for anything that is not a chord. */
export function parseChordSymbol(text: string | undefined): ChordSymbol | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  const [beforeSlash, afterSlash] = trimmed.split('/');
  const root = parseRoot(beforeSlash);
  if (!root || root.step < 0) return null;

  const quality = QUALITIES.find(
    (q) => root.rest.startsWith(q.suffix) && isChordTail(root.rest.slice(q.suffix.length)),
  );
  if (!quality) return null;

  // Anything left after the quality (like `add9` on a seventh chord) is kept in the text
  // but does not change the kind — good enough for notation, and never wrong.
  let bass: { step: number; alter: number } | undefined;

  if (afterSlash) {
    const parsedBass = parseRoot(afterSlash);

    if (parsedBass && parsedBass.step >= 0) {
      bass = { step: parsedBass.step, alter: parsedBass.alter };
    }
  }

  return {
    step: root.step,
    alter: root.alter,
    kind: quality.kind,
    quality: root.rest,
    bass,
    text: trimmed,
  };
}

/** Root pitch class, 0-11. */
export function chordRootPitchClass(chord: ChordSymbol): number {
  return (((STEP_SEMITONES[chord.step] + chord.alter) % 12) + 12) % 12;
}

/** The pitch classes the chord contains, for building a voicing. */
export function chordPitchClasses(chord: ChordSymbol): number[] {
  const quality =
    QUALITIES.find((q) => q.suffix === chord.quality) ??
    QUALITIES.find((q) => q.kind === chord.kind) ??
    QUALITIES[QUALITIES.length - 1];
  const root = chordRootPitchClass(chord);
  return quality.intervals.map((i) => (root + i) % 12);
}

/** Render a chord symbol back to text, preferring the spelling that was written. */
export function formatChordSymbol(chord: ChordSymbol, useFlats: boolean = false): string {
  const accidental = chord.alter > 0 ? '#'.repeat(chord.alter) : 'b'.repeat(-chord.alter);
  const root = STEP_NAMES[chord.step] + accidental;
  const bass = chord.bass
    ? '/' +
      STEP_NAMES[chord.bass.step] +
      (chord.bass.alter > 0 ? '#'.repeat(chord.bass.alter) : 'b'.repeat(-chord.bass.alter))
    : '';
  void useFlats;
  return root + chord.quality + bass;
}

const SHARP_SPELLING = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
  [2, 0],
  [3, 0],
  [3, 1],
  [4, 0],
  [4, 1],
  [5, 0],
  [5, 1],
  [6, 0],
];
const FLAT_SPELLING = [
  [0, 0],
  [1, -1],
  [1, 0],
  [2, -1],
  [2, 0],
  [3, 0],
  [4, -1],
  [4, 0],
  [5, -1],
  [5, 0],
  [6, -1],
  [6, 0],
];

/** Transpose a chord symbol by semitones, respelling the root. */
export function transposeChordSymbol(
  text: string,
  semitones: number,
  useFlats: boolean = false,
): string {
  const chord = parseChordSymbol(text);
  if (!chord) return text;

  const spell = (step: number, alter: number) => {
    const pc = (((STEP_SEMITONES[step] + alter + semitones) % 12) + 12) % 12;
    const [newStep, newAlter] = (useFlats ? FLAT_SPELLING : SHARP_SPELLING)[pc];
    return { step: newStep, alter: newAlter };
  };

  const root = spell(chord.step, chord.alter);
  const bass = chord.bass ? spell(chord.bass.step, chord.bass.alter) : undefined;

  return formatChordSymbol({ ...chord, ...root, bass }, useFlats);
}

/** MusicXML `<kind>` for a symbol, used by the exporter. */
export function chordKindForMusicXML(chord: ChordSymbol): string {
  return chord.kind;
}
