export interface FretboardDot {
  string: number;
  fret: number;
  label?: string;
}

export interface FretboardBarre {
  fret: number;
  startString: number;
  endString: number;
}

export interface FretboardDiagram {
  strings: number;
  frets: number;
  startingFret?: number;
  dots: FretboardDot[];
  barres?: FretboardBarre[];
  openStrings?: number[];
  mutedStrings?: number[];
}

/**
 * Standard 6-string guitar chord voicing presets (*Behind Bars* p. 360).
 * String 6 = low E (left), String 1 = high E (right).
 */
export const STANDARD_GUITAR_CHORD_DIAGRAMS: Record<string, FretboardDiagram> = {
  C: {
    strings: 6,
    frets: 4,
    mutedStrings: [6],
    openStrings: [3, 1],
    dots: [
      { string: 5, fret: 3 },
      { string: 4, fret: 2 },
      { string: 2, fret: 1 },
    ],
  },
  Cm: {
    strings: 6,
    frets: 5,
    mutedStrings: [6],
    dots: [
      { string: 5, fret: 3 },
      { string: 4, fret: 5 },
      { string: 3, fret: 5 },
      { string: 2, fret: 4 },
      { string: 1, fret: 3 },
    ],
    barres: [{ fret: 3, startString: 5, endString: 1 }],
  },
  Cmaj7: {
    strings: 6,
    frets: 4,
    mutedStrings: [6],
    openStrings: [3, 2, 1],
    dots: [
      { string: 5, fret: 3 },
      { string: 4, fret: 2 },
    ],
  },
  C7: {
    strings: 6,
    frets: 4,
    mutedStrings: [6],
    openStrings: [1],
    dots: [
      { string: 5, fret: 3 },
      { string: 4, fret: 2 },
      { string: 3, fret: 3 },
      { string: 2, fret: 1 },
    ],
  },
  D: {
    strings: 6,
    frets: 4,
    mutedStrings: [6, 5],
    openStrings: [4],
    dots: [
      { string: 3, fret: 2 },
      { string: 2, fret: 3 },
      { string: 1, fret: 2 },
    ],
  },
  Dm: {
    strings: 6,
    frets: 4,
    mutedStrings: [6, 5],
    openStrings: [4],
    dots: [
      { string: 3, fret: 2 },
      { string: 2, fret: 3 },
      { string: 1, fret: 1 },
    ],
  },
  Dmaj7: {
    strings: 6,
    frets: 4,
    mutedStrings: [6, 5],
    openStrings: [4],
    dots: [
      { string: 3, fret: 2 },
      { string: 2, fret: 2 },
      { string: 1, fret: 2 },
    ],
    barres: [{ fret: 2, startString: 3, endString: 1 }],
  },
  D7: {
    strings: 6,
    frets: 4,
    mutedStrings: [6, 5],
    openStrings: [4],
    dots: [
      { string: 3, fret: 2 },
      { string: 2, fret: 1 },
      { string: 1, fret: 2 },
    ],
  },
  E: {
    strings: 6,
    frets: 4,
    openStrings: [6, 2, 1],
    dots: [
      { string: 5, fret: 2 },
      { string: 4, fret: 2 },
      { string: 3, fret: 1 },
    ],
  },
  Em: {
    strings: 6,
    frets: 4,
    openStrings: [6, 3, 2, 1],
    dots: [
      { string: 5, fret: 2 },
      { string: 4, fret: 2 },
    ],
  },
  E7: {
    strings: 6,
    frets: 4,
    openStrings: [6, 4, 2, 1],
    dots: [
      { string: 5, fret: 2 },
      { string: 3, fret: 1 },
    ],
  },
  F: {
    strings: 6,
    frets: 4,
    dots: [
      { string: 6, fret: 1 },
      { string: 5, fret: 3 },
      { string: 4, fret: 3 },
      { string: 3, fret: 2 },
      { string: 2, fret: 1 },
      { string: 1, fret: 1 },
    ],
    barres: [{ fret: 1, startString: 6, endString: 1 }],
  },
  Fm: {
    strings: 6,
    frets: 4,
    dots: [
      { string: 6, fret: 1 },
      { string: 5, fret: 3 },
      { string: 4, fret: 3 },
      { string: 3, fret: 1 },
      { string: 2, fret: 1 },
      { string: 1, fret: 1 },
    ],
    barres: [{ fret: 1, startString: 6, endString: 1 }],
  },
  Fmaj7: {
    strings: 6,
    frets: 4,
    mutedStrings: [6, 5],
    openStrings: [1],
    dots: [
      { string: 4, fret: 3 },
      { string: 3, fret: 2 },
      { string: 2, fret: 1 },
    ],
  },
  G: {
    strings: 6,
    frets: 4,
    openStrings: [4, 3, 2],
    dots: [
      { string: 6, fret: 3 },
      { string: 5, fret: 2 },
      { string: 1, fret: 3 },
    ],
  },
  Gm: {
    strings: 6,
    frets: 5,
    dots: [
      { string: 6, fret: 3 },
      { string: 5, fret: 5 },
      { string: 4, fret: 5 },
      { string: 3, fret: 3 },
      { string: 2, fret: 3 },
      { string: 1, fret: 3 },
    ],
    barres: [{ fret: 3, startString: 6, endString: 1 }],
  },
  G7: {
    strings: 6,
    frets: 4,
    openStrings: [4, 3, 2],
    dots: [
      { string: 6, fret: 3 },
      { string: 5, fret: 2 },
      { string: 1, fret: 1 },
    ],
  },
  A: {
    strings: 6,
    frets: 4,
    mutedStrings: [6],
    openStrings: [5, 1],
    dots: [
      { string: 4, fret: 2 },
      { string: 3, fret: 2 },
      { string: 2, fret: 2 },
    ],
  },
  Am: {
    strings: 6,
    frets: 4,
    mutedStrings: [6],
    openStrings: [5, 1],
    dots: [
      { string: 4, fret: 2 },
      { string: 3, fret: 2 },
      { string: 2, fret: 1 },
    ],
  },
  A7: {
    strings: 6,
    frets: 4,
    mutedStrings: [6],
    openStrings: [5, 3, 1],
    dots: [
      { string: 4, fret: 2 },
      { string: 2, fret: 2 },
    ],
  },
  B: {
    strings: 6,
    frets: 4,
    mutedStrings: [6],
    dots: [
      { string: 5, fret: 2 },
      { string: 4, fret: 4 },
      { string: 3, fret: 4 },
      { string: 2, fret: 4 },
      { string: 1, fret: 2 },
    ],
    barres: [{ fret: 2, startString: 5, endString: 1 }],
  },
  Bm: {
    strings: 6,
    frets: 4,
    mutedStrings: [6],
    dots: [
      { string: 5, fret: 2 },
      { string: 4, fret: 4 },
      { string: 3, fret: 4 },
      { string: 2, fret: 3 },
      { string: 1, fret: 2 },
    ],
    barres: [{ fret: 2, startString: 5, endString: 1 }],
  },
  B7: {
    strings: 6,
    frets: 4,
    mutedStrings: [6],
    openStrings: [2],
    dots: [
      { string: 5, fret: 2 },
      { string: 4, fret: 1 },
      { string: 3, fret: 2 },
      { string: 1, fret: 2 },
    ],
  },
};

/**
 * Returns a standard 6-string fretboard chord diagram for a given chord symbol
 * (falling back to C major when the chord is unknown or omitted).
 */
export function defaultFretboardDiagramForChord(chordName?: string): FretboardDiagram {
  const cleaned = (chordName ?? '')
    .trim()
    .split('/')[0]
    .replace(/maj(?![0-9])/i, '');
  const preset =
    STANDARD_GUITAR_CHORD_DIAGRAMS[cleaned] ??
    STANDARD_GUITAR_CHORD_DIAGRAMS[cleaned.slice(0, 2)] ??
    STANDARD_GUITAR_CHORD_DIAGRAMS[cleaned.slice(0, 1)] ??
    STANDARD_GUITAR_CHORD_DIAGRAMS.C;
  return {
    strings: preset.strings,
    frets: preset.frets,
    startingFret: preset.startingFret,
    dots: preset.dots.map((d) => ({ ...d })),
    barres: preset.barres?.map((b) => ({ ...b })),
    openStrings: preset.openStrings ? [...preset.openStrings] : undefined,
    mutedStrings: preset.mutedStrings ? [...preset.mutedStrings] : undefined,
  };
}
