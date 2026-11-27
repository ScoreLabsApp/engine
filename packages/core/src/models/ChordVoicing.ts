import { FretboardDiagram } from '../types/Fretboard.js';
import { STANDARD_GUITAR_TUNING, STANDARD_UKULELE_TUNING, Tuning } from '../types/Tuning.js';
import {
  ChordSymbol,
  chordPitchClasses,
  chordRootPitchClass,
  parseChordSymbol,
} from './ChordSymbol.js';

/**
 * Turning a chord symbol into a shape on the neck.
 *
 * Open-position chords are the ones players actually use, and they are irregular enough
 * that a search would get them subtly wrong — so the common ones are a lookup table, and
 * everything else falls back to a generated barre shape.
 */

/**
 * Frets per string for the open chords, string 1 (high E) first.
 * `-1` means the string is not played, `0` is open.
 */
const OPEN_GUITAR_SHAPES: Record<string, number[]> = {
  C: [0, 1, 0, 2, 3, -1],
  Cmaj7: [0, 0, 0, 2, 3, -1],
  C7: [0, 1, 3, 2, 3, -1],
  Cm: [3, 4, 5, 5, 3, -1],
  D: [2, 3, 2, 0, -1, -1],
  Dm: [1, 3, 2, 0, -1, -1],
  D7: [2, 1, 2, 0, -1, -1],
  Dmaj7: [2, 2, 2, 0, -1, -1],
  Dm7: [1, 1, 2, 0, -1, -1],
  Dsus4: [3, 3, 2, 0, -1, -1],
  Dsus2: [0, 3, 2, 0, -1, -1],
  E: [0, 0, 1, 2, 2, 0],
  Em: [0, 0, 0, 2, 2, 0],
  E7: [0, 3, 1, 0, 2, 0],
  Em7: [0, 3, 0, 2, 2, 0],
  Emaj7: [0, 0, 1, 1, 2, 0],
  F: [1, 1, 2, 3, 3, 1],
  Fmaj7: [0, 1, 2, 3, -1, -1],
  Fm: [1, 1, 1, 3, 3, 1],
  G: [3, 0, 0, 0, 2, 3],
  G7: [1, 0, 0, 0, 2, 3],
  Gmaj7: [2, 0, 0, 0, 2, 3],
  Gm: [3, 3, 3, 5, 5, 3],
  A: [0, 2, 2, 2, 0, -1],
  Am: [0, 1, 2, 2, 0, -1],
  A7: [0, 2, 0, 2, 0, -1],
  Am7: [0, 1, 0, 2, 0, -1],
  Amaj7: [0, 2, 1, 2, 0, -1],
  Asus4: [0, 3, 2, 2, 0, -1],
  Asus2: [0, 0, 2, 2, 0, -1],
  B: [2, 4, 4, 4, 2, -1],
  Bm: [2, 3, 4, 4, 2, -1],
  B7: [2, 0, 2, 1, 2, -1],
  Bm7: [2, 3, 2, 4, 2, -1],
};

const OPEN_UKULELE_SHAPES: Record<string, number[]> = {
  C: [3, 0, 0, 0],
  Cm: [3, 3, 3, 0],
  C7: [1, 0, 0, 0],
  D: [0, 2, 2, 2],
  Dm: [0, 1, 2, 2],
  D7: [2, 2, 2, 2],
  E: [2, 4, 4, 1],
  Em: [2, 3, 4, 0],
  E7: [2, 0, 2, 1],
  F: [1, 0, 1, 2],
  Fm: [1, 0, 1, 1],
  G: [2, 3, 2, 0],
  Gm: [1, 3, 2, 0],
  G7: [1, 2, 2, 0],
  A: [0, 1, 1, 2],
  Am: [0, 0, 0, 2],
  A7: [0, 1, 0, 0],
  B: [2, 3, 3, 4],
  Bm: [2, 2, 3, 4],
  B7: [2, 3, 2, 2],
};

/** Normalise a symbol to the key used in the shape tables (sharps, no slash bass). */
function shapeKey(chord: ChordSymbol): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const root = names[chordRootPitchClass(chord)];
  return root + chord.quality;
}

function shapeToDiagram(frets: number[], stringCount: number): FretboardDiagram {
  const played = frets.filter((f) => f > 0);
  const minFret = played.length > 0 ? Math.min(...played) : 1;
  const maxFret = played.length > 0 ? Math.max(...played) : 1;
  // Diagrams start at the nut unless the shape sits too high to show there.
  const startingFret = maxFret > 4 ? minFret : 1;
  const offset = startingFret - 1;

  return {
    strings: stringCount,
    frets: 5,
    startingFret: startingFret > 1 ? startingFret : undefined,
    dots: frets
      .map((fret, i) => ({ fret: fret - offset, string: i + 1, raw: fret }))
      .filter((d) => d.raw > 0)
      .map(({ fret, string }) => ({ fret, string })),
    openStrings: frets
      .map((f, i) => ({ f, s: i + 1 }))
      .filter((x) => x.f === 0)
      .map((x) => x.s),
    mutedStrings: frets
      .map((f, i) => ({ f, s: i + 1 }))
      .filter((x) => x.f < 0)
      .map((x) => x.s),
  };
}

/**
 * Search the neck for a playable voicing when the chord is not in the table. Prefers shapes
 * inside a four-fret hand span that include the root and cover the chord's notes.
 */
function findVoicing(chord: ChordSymbol, tuning: Tuning, maxFret: number = 12): number[] | null {
  const wanted = new Set(chordPitchClasses(chord));
  const root = chordRootPitchClass(chord);
  const stringCount = tuning.strings.length;

  let best: { frets: number[]; score: number } | null = null;

  for (let base = 0; base <= maxFret; base++) {
    const frets: number[] = [];

    for (let string = 1; string <= stringCount; string++) {
      const open = tuning.strings[string - 1];
      let chosen = -1;

      // Within the hand span, take the lowest fret that lands on a chord tone.
      for (let fret = base; fret < base + 4; fret++) {
        const pc = (open + fret) % 12;

        if (wanted.has(pc)) {
          chosen = fret;
          break;
        }
      }
      // The open string counts too when it fits the chord.
      if (base > 0 && wanted.has(open % 12)) chosen = chosen === -1 ? 0 : Math.min(chosen, 0);
      frets.push(chosen);
    }

    const sounding = frets.filter((f) => f >= 0);
    if (sounding.length < 3) continue;

    const covered = new Set(
      frets.map((f, i) => (f < 0 ? -1 : (tuning.strings[i] + f) % 12)).filter((pc) => pc >= 0),
    );
    if (![...wanted].every((pc) => covered.has(pc))) continue;

    // The lowest-sounding string should be the root for a chord that reads clearly.
    const lowestIndex = frets
      .map((f, i) => ({ f, i }))
      .filter((x) => x.f >= 0)
      .pop();
    const bassIsRoot =
      lowestIndex !== undefined &&
      (tuning.strings[lowestIndex.i] + frets[lowestIndex.i]) % 12 === root;

    const score = (bassIsRoot ? 0 : 8) + base + (stringCount - sounding.length) * 2;
    if (!best || score < best.score) best = { frets, score };
  }

  return best?.frets ?? null;
}

/**
 * A fretboard diagram for a chord symbol. Returns null when the symbol is not a chord
 * (`N.C.`, a section label) or nothing playable was found.
 */
export function chordDiagram(
  symbol: string,
  tuning: Tuning = STANDARD_GUITAR_TUNING,
): FretboardDiagram | null {
  const chord = parseChordSymbol(symbol);
  if (!chord) return null;

  const isUkulele = tuning.family === 'ukulele';
  const table = isUkulele ? OPEN_UKULELE_SHAPES : OPEN_GUITAR_SHAPES;
  const isStandard =
    tuning.id === STANDARD_GUITAR_TUNING.id || tuning.id === STANDARD_UKULELE_TUNING.id;

  // Slash chords change the bass note, so the plain shape would be wrong for them.
  if (isStandard && !chord.bass) {
    const shape = table[shapeKey(chord)];
    if (shape) return shapeToDiagram(shape, tuning.strings.length);
  }

  const found = findVoicing(chord, tuning);
  return found ? shapeToDiagram(found, tuning.strings.length) : null;
}

/** The tab position of each note in a chord voicing, for writing it onto a tab staff. */
export function chordTabPositions(
  symbol: string,
  tuning: Tuning = STANDARD_GUITAR_TUNING,
): { string: number; fret: number }[] {
  const diagram = chordDiagram(symbol, tuning);
  if (!diagram) return [];

  const offset = (diagram.startingFret ?? 1) - 1;
  const positions = [
    ...(diagram.openStrings || []).map((string) => ({ string, fret: 0 })),
    ...diagram.dots.map((d) => ({ string: d.string, fret: d.fret + offset })),
  ];
  return positions.sort((a, b) => a.string - b.string);
}
