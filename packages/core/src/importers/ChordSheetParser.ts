import { parseChordSymbol } from '../models/ChordSymbol.js';
import {
  NoteNaming,
  chordTokenToAnglo,
  detectNoteNaming,
  normalizeChordNames,
} from '../models/NoteNaming.js';

/**
 * Reads the two ways songs with chords are actually written down.
 *
 * **ChordPro** puts the chord in brackets right before the syllable it lands on:
 * `[Am]There [C]is a house`. Alignment is explicit, so nothing has to be guessed.
 *
 * **Chords-over-lyrics** — what nearly every lyrics site publishes — puts the chords on
 * their own line, positioned by column above the syllable:
 * ```
 * Am      C
 * There is a house
 * ```
 * Here alignment comes from character columns, which is why the parser keeps track of
 * where in the line each chord started.
 */

export interface ChordSheetSection {
  /** `verse`, `chorus`, `bridge`, or a free-text label from `{comment}`. */
  kind: string;
  label?: string;
  lines: ChordSheetLine[];
}

export interface ChordSheetLine {
  /** Ordered chord/lyric pairs. A pair may have only a chord, or only lyrics. */
  pairs: ChordLyricPair[];
  /** True for a line that carried chords but no lyrics — an intro riff, a turnaround. */
  isChordOnly: boolean;
}

export interface ChordLyricPair {
  chord?: string;
  text: string;
}

export interface ChordSheet {
  title?: string;
  artist?: string;
  key?: string;
  capo?: number;
  tempo?: number;
  time?: string;
  sections: ChordSheetSection[];
  /** The system the source wrote its chords in. Chords themselves are always anglo here. */
  naming?: NoteNaming;
  /**
   * A capo mentioned in prose rather than declared as a directive.
   *
   * Kept apart from {@link capo} on purpose. `{capo: 2}` states how the arrangement is
   * played, so it changes what the chords sound like; a sentence saying a capo on the third
   * fret makes the shapes easier is one reader's suggestion, and acting on it would
   * transpose the whole song on the strength of a guess.
   */
  capoHint?: number;
}

export interface ChordSheetParseOptions {
  /** Note-name system of the source. `'auto'` (the default) detects it. */
  naming?: NoteNaming | 'auto';
  /**
   * Zero-based indices of lines the source page marked up as chords (a `<u>`, a
   * `span.chord`). Markup is better evidence than any text heuristic, so these lines are
   * read as chord lines even when they carry a stray word.
   */
  chordLineIndices?: number[];
}

const DIRECTIVE = /^\s*\{\s*([a-zA-Z_]+)\s*(?::\s*(.*?))?\s*\}\s*$/;

const SECTION_STARTS: Record<string, string> = {
  start_of_verse: 'verse',
  sov: 'verse',
  start_of_chorus: 'chorus',
  soc: 'chorus',
  start_of_bridge: 'bridge',
  sob: 'bridge',
  start_of_tab: 'tab',
  sot: 'tab',
  start_of_grid: 'grid',
  sog: 'grid',
};

const SECTION_ENDS = new Set([
  'end_of_verse',
  'eov',
  'end_of_chorus',
  'eoc',
  'end_of_bridge',
  'eob',
  'end_of_tab',
  'eot',
  'end_of_grid',
  'eog',
]);

/** `[Verse 1]`, `[Chorus]` — the section headers plain-text sheets use. */
const BRACKET_SECTION =
  /^\s*\[?\s*((?:verse|chorus|bridge|intro|outro|solo|pre[- ]?chorus|refrain|interlude|coda|tag|estrofa|tornada|refrany|pont|estribillo|puente|couplet|strophe|zwischenspiel|final)\b[^\]]*)\]?\s*$/i;

/**
 * The English kind each localized section word maps onto, so a Catalan `Tornada` and an
 * English `Chorus` produce the same structure.
 */
const SECTION_SYNONYMS: Record<string, string> = {
  estrofa: 'verse',
  strophe: 'verse',
  couplet: 'verse',
  tornada: 'chorus',
  refrany: 'chorus',
  estribillo: 'chorus',
  refrain: 'chorus',
  pont: 'bridge',
  puente: 'bridge',
  final: 'outro',
  zwischenspiel: 'interlude',
};

/**
 * A line telling the player where to clamp the capo. Sites write this as prose rather than
 * a directive — Catalan `celleta`, Spanish `cejilla`, Italian `capotasto` — so it is worth
 * reading, both to set the capo and to keep the sentence out of the lyrics.
 */
const CAPO_HINT =
  /\b(?:capo|capot?astro?|capodastre?|celleta|cejilla|kapodaster|barr[eé])\b[^\d]{0,30}?(\d{1,2})(?:\s*(?:er|r|n|t|è|e|th|st|nd|rd|o|a)\b)?/i;

/** Lines a site adds for the reader that were never sung. */
const ANNOTATION_PREFIX =
  /^\s*(?:consell|consejo|tip|nota|note|hinweis|conseil|aviso|atenci[oó]n?|atenci[oó]|transpos)/i;

/**
 * A line is a chord line when every token on it parses as a chord. Chord lines are usually
 * sparse and short, so this also refuses lines that look like prose.
 */
export function isChordLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  return tokens.every((token) => {
    const bare = token.replace(/^\(|\)$/g, '').replace(/\|+/g, '');
    if (!bare) return true;
    if (bare === 'N.C.' || bare === 'NC') return true;
    return parseChordSymbol(bare) !== null;
  });
}

/** Chords on a line with the column each one starts at. */
function chordPositions(line: string): { chord: string; column: number }[] {
  const result: { chord: string; column: number }[] = [];
  const pattern = /\S+/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    const bare = match[0].replace(/^\(|\)$/g, '').replace(/\|+/g, '');
    if (!bare) continue;
    // A line the page marked up as chords can still carry a stray word — `(2x)`, a tempo
    // note. Only what parses as a chord becomes one.
    if (bare !== 'N.C.' && bare !== 'NC' && !parseChordSymbol(bare)) continue;
    result.push({ chord: bare, column: match.index });
  }
  return result;
}

/**
 * Move a split point to the start of the word it lands in.
 *
 * Chord lines are typed by eye, so a chord meant for "house" often sits a character or two
 * into it. Splitting at the raw column would cut the word into "ho" and "use", which is
 * unreadable once each fragment is laid out under its own chord. Snapping to the word start
 * keeps words whole, at the cost of not representing a chord change genuinely mid-word.
 */
function snapToWordStart(line: string, column: number): number {
  if (column <= 0 || column >= line.length) return Math.max(0, Math.min(column, line.length));
  if (/\s/.test(line[column])) return column;

  let start = column;
  while (start > 0 && !/\s/.test(line[start - 1])) start--;
  return start;
}

/**
 * Pair a chord line with the lyric line beneath it by column. Each chord takes effect at
 * its own column, snapped to a word boundary so lyrics stay readable.
 */
function pairByColumn(chordLine: string, lyricLine: string): ChordSheetLine {
  const chords = chordPositions(chordLine);
  const pairs: ChordLyricPair[] = [];

  if (chords.length === 0) {
    return { pairs: [{ text: lyricLine }], isChordOnly: false };
  }

  // Snap every boundary first, then drop chords that collapsed onto the same word so two
  // chords never fight over one syllable.
  const boundaries = chords.map((entry) => ({
    chord: entry.chord,
    column: snapToWordStart(lyricLine, entry.column),
  }));

  const merged: { chord: string; column: number }[] = [];

  boundaries.forEach((entry) => {
    const previous = merged[merged.length - 1];

    if (previous && previous.column === entry.column) {
      // Two chords over one word: keep both symbols so nothing is silently lost.
      previous.chord = `${previous.chord} ${entry.chord}`;
      return;
    }
    merged.push({ ...entry });
  });

  // Anything sung before the first chord.
  if (merged[0].column > 0) {
    const lead = lyricLine.slice(0, merged[0].column);
    if (lead.trim()) pairs.push({ text: lead });
  }

  merged.forEach((entry, i) => {
    const start = Math.min(entry.column, lyricLine.length);
    const end =
      i + 1 < merged.length ? Math.min(merged[i + 1].column, lyricLine.length) : lyricLine.length;
    pairs.push({ chord: entry.chord, text: lyricLine.slice(start, end) });
  });

  return { pairs, isChordOnly: lyricLine.trim().length === 0 };
}

/** Split a ChordPro line into its chord/lyric pairs. */
function parseChordProLine(line: string): ChordSheetLine {
  const pairs: ChordLyricPair[] = [];
  const pattern = /\[([^\]]*)\]/g;
  let lastIndex = 0;
  let pendingChord: string | undefined;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    const text = line.slice(lastIndex, match.index);
    if (text || pendingChord !== undefined) pairs.push({ chord: pendingChord, text });
    // `[*annotation]` is a note to the player, not a chord.
    pendingChord = match[1].startsWith('*') ? undefined : match[1];
    lastIndex = pattern.lastIndex;
  }

  const tail = line.slice(lastIndex);
  if (tail || pendingChord !== undefined) pairs.push({ chord: pendingChord, text: tail });

  return {
    pairs: pairs.length > 0 ? pairs : [{ text: line }],
    isChordOnly: pairs.every((p) => !p.text.trim()),
  };
}

function hasChordProMarkup(text: string): boolean {
  // A bracketed token that parses as a chord is the giveaway. Section headers like
  // "[Verse 1]" are bracketed too, so those must not count. Every naming system is tried,
  // because `[SOLm]` is as much a ChordPro chord as `[Gm]` is.
  const matches = text.match(/\[([^\]]+)\]/g);
  if (!matches) return false;

  return matches.some((m) => {
    const inner = m.slice(1, -1);
    if (parseChordSymbol(inner) !== null) return true;
    return (['latin', 'german'] as const).some((n) => chordTokenToAnglo(inner, n) !== null);
  });
}

/**
 * ChordPro states its chords in brackets, so nothing depends on columns — the roots inside
 * each bracket are simply rewritten in place.
 */
function normalizeChordProNames(
  text: string,
  naming: NoteNaming | 'auto' | undefined,
): { text: string; naming: NoteNaming } {
  const bracketed = (text.match(/\[([^\]]+)\]/g) ?? []).map((m) => m.slice(1, -1));
  const resolved = !naming || naming === 'auto' ? detectNoteNaming(bracketed.join('\n')) : naming;
  if (resolved === 'anglo') return { text, naming: resolved };

  return {
    text: text.replace(/\[([^\]]+)\]/g, (whole, inner: string) => {
      const converted = chordTokenToAnglo(inner, resolved);
      return converted ? `[${converted}]` : whole;
    }),
    naming: resolved,
  };
}

/**
 * Parse a chord sheet in either ChordPro or chords-over-lyrics form. The format is detected
 * from the content, so callers can hand over whatever the user pasted.
 */
export function parseChordSheet(input: string, options: ChordSheetParseOptions = {}): ChordSheet {
  const chordPro = hasChordProMarkup(input);
  const normalized = chordPro
    ? normalizeChordProNames(input, options.naming)
    : normalizeChordNames(input, {
        naming: options.naming,
        chordLineIndices: options.chordLineIndices,
      });

  const lines = normalized.text.replace(/\r\n?/g, '\n').split('\n');
  const marked = new Set(options.chordLineIndices ?? []);
  const sheet: ChordSheet = { sections: [], naming: normalized.naming };

  let current: ChordSheetSection = { kind: 'verse', lines: [] };

  const pushSection = () => {
    if (current.lines.length > 0) sheet.sections.push(current);
    current = { kind: 'verse', lines: [] };
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    // ── Directives ──
    const directive = DIRECTIVE.exec(raw);

    if (directive) {
      const name = directive[1].toLowerCase();
      const value = directive[2]?.trim();

      if (name === 'title' || name === 't') sheet.title = value;
      else if (name === 'artist' || name === 'subtitle' || name === 'st') sheet.artist ||= value;
      else if (name === 'key') sheet.key = value;
      else if (name === 'capo') sheet.capo = value ? parseInt(value, 10) : undefined;
      else if (name === 'tempo') sheet.tempo = value ? parseInt(value, 10) : undefined;
      else if (name === 'time') sheet.time = value;
      else if (SECTION_STARTS[name]) {
        pushSection();
        current.kind = SECTION_STARTS[name];
        current.label = value;
      } else if (SECTION_ENDS.has(name)) {
        pushSection();
      } else if (name === 'comment' || name === 'c') {
        pushSection();
        current.kind = 'comment';
        current.label = value;
      }
      continue;
    }

    if (raw.trimStart().startsWith('#')) continue; // ChordPro comment

    // ── Blank line ends the current block ──
    if (!trimmed) {
      pushSection();
      continue;
    }

    // ── Advice to the player: where the capo goes, who transposed it ──
    if (!isChordLine(raw) && (ANNOTATION_PREFIX.test(trimmed) || CAPO_HINT.test(trimmed))) {
      const capo = CAPO_HINT.exec(trimmed);
      if (capo && sheet.capoHint === undefined) sheet.capoHint = parseInt(capo[1], 10);
      // It was never sung, so it must not become a lyric.
      continue;
    }

    // ── Plain-text section headers ──
    if (!chordPro) {
      const header = BRACKET_SECTION.exec(trimmed);

      if (header && !isChordLine(trimmed)) {
        pushSection();
        const word = header[1].toLowerCase().split(/[\s\d]/)[0] || 'verse';
        current.kind = SECTION_SYNONYMS[word] ?? word;
        current.label = header[1].trim();
        continue;
      }
    }

    if (chordPro) {
      current.lines.push(parseChordProLine(raw));
      continue;
    }

    // ── Chords-over-lyrics: look ahead for the line the chords belong to ──
    if (isChordLine(raw) || marked.has(i)) {
      const next = lines[i + 1];
      const nextIsLyric =
        next !== undefined && next.trim() !== '' && !isChordLine(next) && !marked.has(i + 1);

      if (nextIsLyric) {
        current.lines.push(pairByColumn(raw, next));
        i++; // consume the lyric line
      } else {
        current.lines.push({
          pairs: chordPositions(raw).map((c) => ({ chord: c.chord, text: '' })),
          isChordOnly: true,
        });
      }
      continue;
    }

    current.lines.push({ pairs: [{ text: raw }], isChordOnly: false });
  }

  pushSection();
  return sheet;
}

/** Every distinct chord used, in order of first appearance — for a chord-diagram row. */
export function collectChords(sheet: ChordSheet): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const section of sheet.sections) {
    for (const line of section.lines) {
      for (const pair of line.pairs) {
        if (pair.chord && !seen.has(pair.chord)) {
          seen.add(pair.chord);
          result.push(pair.chord);
        }
      }
    }
  }
  return result;
}
