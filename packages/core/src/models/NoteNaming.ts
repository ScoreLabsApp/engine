import { type NoteNameStyle, spelledNoteName } from '../types/NoteNameStyle.js';
import { parseChordSymbol } from './ChordSymbol.js';

/**
 * The systems people write chord roots in.
 *
 * A Catalan or Italian songbook writes `Am` as `LAm`; a German one writes B flat as `B` and
 * the note we call B as `H`. Everything downstream — voicings, transposition, MusicXML —
 * speaks anglo names, so the job here is to rewrite roots into anglo *before* the chord
 * parser sees them.
 *
 * The one hard constraint is columns. In a chords-over-lyrics sheet the only thing saying
 * which syllable a chord lands on is the character it starts at, so a rewrite that shortens
 * `SOLm` to `Gm` has to leave the line the same length — otherwise every chord after it
 * slides onto the wrong word.
 */
export type NoteNaming = 'anglo' | 'latin' | 'german';

/** Longest root first, so `SOL` is matched before `SI` and `DO` before `D`. */
const LATIN_ROOTS: readonly [string, string][] = [
  ['SOL', 'G'],
  ['DO', 'C'],
  ['UT', 'C'],
  ['RE', 'D'],
  ['MI', 'E'],
  ['FA', 'F'],
  ['LA', 'A'],
  ['SI', 'B'],
];

const GERMAN_ROOTS: readonly [string, string][] = [
  ['CES', 'Cb'],
  ['DES', 'Db'],
  ['FES', 'Fb'],
  ['GES', 'Gb'],
  ['CIS', 'C#'],
  ['DIS', 'D#'],
  ['EIS', 'E#'],
  ['FIS', 'F#'],
  ['GIS', 'G#'],
  ['AIS', 'A#'],
  ['ES', 'Eb'],
  ['AS', 'Ab'],
  ['H', 'B'],
  ['B', 'Bb'],
];

/** Tokens that sit on a chord line without being chords. */
const CHORD_LINE_FILLER = /^(?:[|:.\-()[\]/]+|N\.?C\.?|%|x\d+|\d+x)$/i;

function rootsFor(naming: NoteNaming): readonly [string, string][] {
  if (naming === 'latin') return LATIN_ROOTS;
  if (naming === 'german') return GERMAN_ROOTS;
  return [];
}

/**
 * Convert one root at the start of `text`.
 *
 * Roots must be written with a capital: in Catalan and Spanish `la`, `mi` and `re` are
 * ordinary words, and a lowercase match would turn sung words into chords.
 */
function convertRoot(text: string, naming: NoteNaming): { anglo: string; rest: string } | null {
  if (!/^[A-Z]/.test(text)) return null;
  const upper = text.toUpperCase();

  for (const [from, anglo] of rootsFor(naming)) {
    if (!upper.startsWith(from)) continue;
    const rest = text.slice(from.length);

    // German `B` means B flat only when it stands alone — a sheet that already writes `Bb`
    // is using anglo spelling for that chord and must not become `Bbb`.
    if (naming === 'german' && (from === 'B' || from === 'H') && /^[b#♭♯]/.test(rest)) continue;
    return { anglo, rest };
  }
  return null;
}

/** Punctuation a chord can be wrapped in on a chord line: `(Am)`, `|Am|`, `Am,`. */
function splitDecoration(token: string): { lead: string; core: string; trail: string } {
  const match = /^([([|]*)(.*?)([)\]|,.]*)$/.exec(token);
  if (!match) return { lead: '', core: token, trail: '' };
  return { lead: match[1], core: match[2], trail: match[3] };
}

/**
 * Rewrite a single chord token into anglo names, or return null when it is not a chord in
 * this naming system. Slash basses are converted on both sides (`SOL/SI` → `G/B`).
 */
export function chordTokenToAnglo(token: string, naming: NoteNaming): string | null {
  const { lead, core, trail } = splitDecoration(token.trim());
  if (!core) return null;
  if (naming === 'anglo') return parseChordSymbol(core) ? token.trim() : null;

  const parts = core.split('/');
  const converted: string[] = [];

  for (const part of parts) {
    const root = convertRoot(part, naming);

    if (!root) {
      // Sheets mix systems: a Catalan page can still write `Bb`, and a German one that
      // already spells a chord the anglo way means exactly what it says.
      if (!parseChordSymbol(part)) return null;
      converted.push(part);
      continue;
    }
    converted.push(root.anglo + root.rest);
  }

  const result = converted.join('/');
  return parseChordSymbol(result) ? lead + result + trail : null;
}

/** True when every token on the line is a chord (or chord-line punctuation) in `naming`. */
function isChordLineIn(line: string, naming: NoteNaming): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;

  let chords = 0;

  for (const token of tokens) {
    if (CHORD_LINE_FILLER.test(token)) continue;
    if (chordTokenToAnglo(token, naming) === null) return false;
    chords++;
  }
  return chords > 0;
}

/**
 * Which naming system a sheet is written in.
 *
 * Decided per sheet rather than per token, because in isolation `LA` could be a lyric and
 * `B` could be either B or B flat. Only lines that are chord lines *end to end* vote, and a
 * foreign system has to win outright — anything ambiguous stays anglo, which is what the
 * rest of the codebase already assumes.
 */
export function detectNoteNaming(text: string): NoteNaming {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const votes: Record<NoteNaming, number> = { anglo: 0, latin: 0, german: 0 };
  let germanEvidence = 0;

  for (const line of lines) {
    if (!line.trim()) continue;

    if (isChordLineIn(line, 'anglo')) votes.anglo++;
    if (isChordLineIn(line, 'latin')) votes.latin++;

    if (isChordLineIn(line, 'german')) {
      votes.german++;
      // `H`, `Es`, `Cis` have no anglo reading, so they are what actually proves German.
      // Without one, a plain `C Am F G` line would read as German just as well as anglo.
      if (/\b(?:H|[CDEFGA](?:is|es)|As|Es)\d*m?\b/.test(line)) germanEvidence++;
    }
  }

  if (votes.latin > votes.anglo) return 'latin';
  if (germanEvidence > 0 && votes.german >= votes.anglo) return 'german';
  return 'anglo';
}

/**
 * Replace every whitespace-delimited token, keeping each one's starting column.
 *
 * A shorter replacement is padded on the right, so the chord still begins over the same
 * character. A longer one eats the spaces that follow it where it can, and only shifts the
 * rest of the line when there is nothing to eat.
 */
function replaceTokensKeepingColumns(
  line: string,
  replace: (token: string) => string | null,
): string {
  let result = '';
  let cursor = 0;
  const pattern = /\S+/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    const token = match[0];
    const replacement = replace(token);

    result += line.slice(cursor, match.index);
    cursor = match.index + token.length;

    if (replacement === null || replacement === token) {
      result += token;
      continue;
    }

    if (replacement.length <= token.length) {
      result += replacement.padEnd(token.length, ' ');
      continue;
    }

    // Longer: borrow from the run of spaces that follows.
    const extra = replacement.length - token.length;
    const following = /^ */.exec(line.slice(cursor))?.[0].length ?? 0;
    result += replacement;
    cursor += Math.min(extra, following);
  }

  return result + line.slice(cursor);
}

export interface NormalizeOptions {
  /** Force a system. `'auto'` (the default) detects it from the text. */
  naming?: NoteNaming | 'auto';
  /**
   * Line indices the source page marked up as chord lines. Markup beats heuristics: a line
   * of two chords over a long lyric is indistinguishable from prose to a text-only reader.
   */
  chordLineIndices?: number[];
}

/**
 * Rewrite a whole chord sheet's roots into anglo names, leaving columns untouched.
 *
 * Only lines that read as chord lines end to end are rewritten. A lyric line that happens to
 * contain `la` or `mi` is left exactly as it was sung.
 */
export function normalizeChordNames(
  text: string,
  options: NormalizeOptions = {},
): { text: string; naming: NoteNaming } {
  const naming =
    !options.naming || options.naming === 'auto' ? detectNoteNaming(text) : options.naming;
  if (naming === 'anglo') return { text, naming };

  const marked = new Set(options.chordLineIndices ?? []);
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  const converted = lines.map((line, index) => {
    if (!marked.has(index) && !isChordLineIn(line, naming)) return line;
    return replaceTokensKeepingColumns(line, (token) => chordTokenToAnglo(token, naming));
  });

  return { text: converted.join('\n'), naming };
}

/**
 * Write an anglo chord symbol back in another system, for showing an imported sheet the way
 * its source did.
 */
export function chordTokenFromAnglo(token: string, naming: NoteNaming): string {
  if (naming === 'anglo') return token;
  const chord = parseChordSymbol(token);
  if (!chord) return token;

  const back = (roots: readonly [string, string][], anglo: string): string => {
    const hit = roots.find(([, to]) => to === anglo);
    return hit ? hit[0] : anglo;
  };

  const roots = rootsFor(naming);

  const spellRoot = (step: number, alter: number): string => {
    const names = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
    const accidental = alter > 0 ? '#'.repeat(alter) : 'b'.repeat(-alter);
    const full = names[step] + accidental;
    // German spells its accidentals into the root name; latin keeps them as a suffix.
    if (naming === 'german') return back(roots, full) !== full ? back(roots, full) : full;
    return back(roots, names[step]) + accidental;
  };

  const root = spellRoot(chord.step, chord.alter);
  const bass = chord.bass ? '/' + spellRoot(chord.bass.step, chord.bass.alter) : '';
  return root + chord.quality + bass;
}

/**
 * A stored chord symbol as the reader names notes, for labels: `Bbm7/F` → `Si♭m7/Fa`.
 * Anything that is not a chord symbol comes back untouched.
 */
export function chordSymbolLabel(text: string, style: NoteNameStyle): string {
  if (style !== 'solfege') return text;
  const chord = parseChordSymbol(text);
  if (!chord) return text;
  const bass = chord.bass ? '/' + spelledNoteName(chord.bass.step, chord.bass.alter, style) : '';
  return spelledNoteName(chord.step, chord.alter, style) + chord.quality + bass;
}

/**
 * What a user typed as a chord symbol, in the letter names the score stores: `Solm7` → `Gm7`.
 * Letter spellings are accepted in either style; text that is not a chord is kept as typed.
 */
export function chordSymbolFromInput(text: string, style: NoteNameStyle): string {
  if (style !== 'solfege') return text;
  const anglo = chordTokenToAnglo(text, 'latin');
  // Stored the way a letter-name user would type it, so both end up as the same text.
  return anglo === null ? text : anglo.replace(/♯/g, '#').replace(/♭/g, 'b');
}
