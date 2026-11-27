import { Articulation } from './Articulation.js';
import { NoteheadShape } from './NoteheadShape.js';

/**
 * One line of a percussion map: the drum that a notehead of this shape, on this
 * staff position, stands for.
 *
 * `unpitched` is a General MIDI percussion number (35-81), which is the currency
 * every part of the system speaks: MusicXML writes it as `<midi-unpitched>`, MIDI
 * export sends it on channel 10, and the synthesised kit looks up its voice from
 * it. Keeping one interchange number rather than an internal enum is what lets a
 * drum part survive a round trip.
 */
export interface PercussionMapEntry {
  /** Staff position, expressed as the MIDI number a pitch there would have. */
  staffPosition: number;
  /** Undefined matches an ordinary notehead. */
  notehead?: NoteheadShape;
  /**
   * A mark the note carries to mean this drum rather than its neighbour on the same line with
   * the same head: the open hi-hat is the hi-hat's cross with an `o` over it.
   */
  articulation?: Articulation;
  /** General MIDI percussion number. */
  unpitched: number;
}

/**
 * The conventional five-line drum-set map.
 *
 * Laid out after the Percussive Arts Society's *Guide to Standardized Drumset Notation*
 * (Weinberg), which is what drummers expect to read: bass drum in the bottom space, floor tom
 * in the second, snare in the third, toms above it; cymbals as crosses at and above the top
 * line, and the hi-hat played with the foot as a cross below the staff. Positions are written
 * as the treble-clef pitch of that line or space, because the percussion clef reads like one.
 *
 * Used only for notes that do not already name their own drum — hand-entered music,
 * essentially. It is a default rather than a rule: plenty of charts put the ride where this
 * expects a hi-hat, which is why a part can carry its own.
 */
export const DEFAULT_PERCUSSION_MAP: PercussionMapEntry[] = [
  // Metal, written with a cross at and above the top line.
  { staffPosition: 81, notehead: NoteheadShape.Cross, unpitched: 49 }, // crash — ledger line A5
  { staffPosition: 79, notehead: NoteheadShape.Cross, unpitched: 42 }, // closed hi-hat — space above
  {
    staffPosition: 79,
    notehead: NoteheadShape.Cross,
    articulation: Articulation.Open,
    unpitched: 46,
  }, // open hi-hat — the same, with an `o`
  { staffPosition: 77, notehead: NoteheadShape.Cross, unpitched: 51 }, // ride — top line
  { staffPosition: 77, notehead: NoteheadShape.Diamond, unpitched: 53 }, // ride bell — top line
  { staffPosition: 72, notehead: NoteheadShape.Cross, unpitched: 37 }, // cross-stick — snare space
  { staffPosition: 62, notehead: NoteheadShape.Cross, unpitched: 44 }, // hi-hat with foot — below

  // Drums, written with ordinary noteheads.
  { staffPosition: 76, unpitched: 50 }, // small tom — fourth space
  { staffPosition: 74, unpitched: 48 }, // middle tom — fourth line
  { staffPosition: 72, unpitched: 38 }, // snare — third space
  // Rimshot — the snare with a slashed head. General MIDI has no rimshot; its second snare is
  // the nearest sound, and what kits and pads send for one.
  { staffPosition: 72, notehead: NoteheadShape.Slashed, unpitched: 40 },
  { staffPosition: 71, unpitched: 45 }, // low tom — middle line
  { staffPosition: 69, unpitched: 43 }, // floor tom — second space
  { staffPosition: 67, unpitched: 41 }, // low floor tom — second line
  { staffPosition: 65, unpitched: 36 }, // bass drum — first space
  { staffPosition: 64, unpitched: 36 }, // bass drum as many charts write it — bottom line
];

/**
 * The middle line of a percussion staff, B4 — and so the only line of a one-line staff.
 *
 * A one-line staff draws every head on its line whatever pitch it carries, but the pitch
 * written underneath is still this one, so a single-instrument map is keyed on it.
 */
const SINGLE_LINE = 71;

/**
 * The single-instrument percussion that is written on a one-line staff.
 *
 * Gould (*Behind Bars*, "Stave allocation for percussion") and orchestral practice alike: an
 * unpitched instrument with one sound gets one line, with ordinary noteheads. The staff's name
 * already says what is being struck, so the shape of the head has nothing left to tell — a
 * cross on a cymbal line is redundant, and on a triangle line a triangle head is a pun, not a
 * convention. A cross is still read where it means a different *stroke*: the snare drum's
 * cross-stick.
 *
 * Keyed by preset id (`Instrument.sound`), so it can be read without importing the presets.
 */
export const SINGLE_LINE_PERCUSSION_MAPS: Record<string, PercussionMapEntry[]> = {
  'snare-drum': [
    { staffPosition: SINGLE_LINE, unpitched: 38 },
    { staffPosition: SINGLE_LINE, notehead: NoteheadShape.Cross, unpitched: 37 },
    { staffPosition: SINGLE_LINE, notehead: NoteheadShape.Slashed, unpitched: 40 }, // rimshot
  ],
  'bass-drum': [{ staffPosition: SINGLE_LINE, unpitched: 36 }],
  cymbals: [{ staffPosition: SINGLE_LINE, unpitched: 49 }],
  'suspended-cymbal': [
    { staffPosition: SINGLE_LINE, unpitched: 57 },
    { staffPosition: SINGLE_LINE, notehead: NoteheadShape.Diamond, unpitched: 53 }, // the bell
  ],
  // The muted triangle is the triangle held while it is struck, written with a `+`.
  triangle: [
    { staffPosition: SINGLE_LINE, unpitched: 81 },
    { staffPosition: SINGLE_LINE, articulation: Articulation.Stopped, unpitched: 80 },
  ],
  tambourine: [{ staffPosition: SINGLE_LINE, unpitched: 54 }],
  // Two blocks, high and low, on a two-line staff: the high one on the top line (C5), the low
  // one on the bottom (A4) — the lines of a two-line staff are where a five-line staff's third
  // space and second space would be, either side of the middle.
  'wood-block': [
    { staffPosition: 72, unpitched: 76 },
    { staffPosition: 69, unpitched: 77 },
  ],
};

/**
 * Whether an instrument is written as unpitched percussion — a drum kit or a single-line
 * instrument — rather than at pitch.
 *
 * Not the same question as "is it in the percussion family". Timpani, xylophone, marimba,
 * vibraphone and glockenspiel are percussion too, but their notes are pitches: they are
 * played from the soundfont, exported as `<pitch>`, and sent on an ordinary MIDI channel.
 * Asking about the family instead sent a xylophone melody through the drum kit.
 */
export function isUnpitchedInstrument(instrument?: { sound?: string; key?: string }): boolean {
  if (!instrument) return false;
  const id = instrument.sound || instrument.key;
  return id === 'drums' || (id !== undefined && id in SINGLE_LINE_PERCUSSION_MAPS);
}

/**
 * The percussion map a new part of this instrument should carry.
 *
 * Undefined for the drum kit, which reads `DEFAULT_PERCUSSION_MAP` without storing it — so a
 * correction to the default reaches kit parts already written — and for anything pitched.
 */
export function percussionMapFor(instrument?: {
  sound?: string;
  key?: string;
}): PercussionMapEntry[] | undefined {
  const id = instrument?.sound || instrument?.key;
  return id ? SINGLE_LINE_PERCUSSION_MAPS[id] : undefined;
}

/**
 * Whether a notehead shape belongs to the metal half of the kit.
 *
 * The map is keyed on a staff position *and* a shape together, because the two halves overlap:
 * the third space is a cross-stick or a snare depending only on how the head is drawn.
 * So this is what decides which half of the map a written note is looking in, and it has to
 * name every shape the map actually uses — a shape missing from here sends its note to the
 * drums, which is how a diamond ride bell would resolve to a tom.
 */
const isMetalHead = (notehead?: NoteheadShape): boolean =>
  notehead === NoteheadShape.Cross ||
  notehead === NoteheadShape.Triangle ||
  notehead === NoteheadShape.Diamond ||
  notehead === NoteheadShape.CircleX;

/**
 * The General MIDI percussion number a written note stands for.
 *
 * A note that names its own drum is believed outright — that is what an imported
 * score gives us. Otherwise the part's map is read by staff position and
 * notehead, falling back to the nearest entry of the same kind so that a note a
 * line away from the convention still lands on a sensible drum rather than
 * nothing at all.
 */
export function resolveUnpitched(
  note: {
    unpitched?: number;
    notehead?: NoteheadShape;
    pitch?: { midiNumber: number };
    articulations?: readonly Articulation[];
  },
  map: PercussionMapEntry[] = DEFAULT_PERCUSSION_MAP,
): number {
  if (note.unpitched !== undefined) return note.unpitched;

  const position = note.pitch?.midiNumber ?? 72;
  const wantsMetal = isMetalHead(note.notehead);
  const sameKind = map.filter((e) => isMetalHead(e.notehead) === wantsMetal);
  // A single-instrument map may have nothing of the asked-for kind — a cross on a triangle
  // line is still the triangle, not a snare out of nowhere.
  const candidates = sameKind.length > 0 ? sameKind : map;
  if (candidates.length === 0) return 38; // a snare is the least surprising default

  const shape = note.notehead ?? NoteheadShape.Normal;
  // The marks this note carries that some entry of the map is told apart by.
  const marks = new Set(
    (note.articulations ?? []).filter((a) => map.some((e) => e.articulation === a)),
  );
  // Distance first; an exact shape breaks a tie, and then the marks. The ride and its bell
  // share the top line and differ only in a cross or a diamond; the closed and open hi-hat
  // share line and head, and differ only in the open hi-hat's `o`.
  const cost = (entry: PercussionMapEntry): number =>
    Math.abs(entry.staffPosition - position) * 4 +
    ((entry.notehead ?? NoteheadShape.Normal) === shape ? 0 : 2) +
    (entry.articulation ? (marks.has(entry.articulation) ? 0 : 1) : marks.size > 0 ? 1 : 0);

  let best = candidates[0];
  let bestCost = cost(best);

  for (const entry of candidates) {
    const c = cost(entry);

    if (c < bestCost) {
      best = entry;
      bestCost = c;
    }
  }
  return best.unpitched;
}

/**
 * The notehead a percussion note should be drawn with.
 *
 * `resolveUnpitched` reads the map in the direction a *writer* works — this shape, on this
 * line, means that drum. This reads it the way a *reader* does: the note already names its
 * drum, so what should it look like? An imported part is full of notes like that. MusicXML
 * carries the drum in `<unpitched>` and the shape in a separate `<notehead>` element, and
 * plenty of exporters write the first without the second — at which point every piece of the
 * kit drew as an ordinary notehead and a hi-hat was indistinguishable from a snare.
 *
 * A note that states its own shape keeps it: an explicit `<notehead>` is the writer overriding
 * the map, and that is exactly what a map is for.
 *
 * There is deliberately no fallback to staff position. The map is keyed on position *and*
 * shape together, so position alone is ambiguous by construction — 72 is a cross-stick and
 * an ordinary snare, 77 a ride and its bell. With nothing but a line to go on there
 * is no shape to return, and an ordinary notehead is the right answer rather than a guess.
 */
export function resolveNotehead(
  note: { unpitched?: number; notehead?: NoteheadShape },
  map: PercussionMapEntry[] = DEFAULT_PERCUSSION_MAP,
): NoteheadShape | undefined {
  if (note.notehead !== undefined) return note.notehead;
  if (note.unpitched === undefined) return undefined;

  return map.find((entry) => entry.unpitched === note.unpitched)?.notehead;
}

/** Which limb plays a drum — the kit's two voices, hands above and feet below. */
export type Limb = 'hand' | 'foot';

/** The kit pieces played with the feet: bass drums and the hi-hat pedal. */
const FOOT_DRUMS = new Set([35, 36, 44]);

/**
 * The letter that enters each core kit piece on a drum-kit staff.
 *
 * Note names mean nothing on a kit, so A–G name drums there instead, mostly by their initial:
 * **B**ass drum, **C**rash, **D**rum (the snare), **F**loor tom; the hi-hat takes **A**, the
 * ride **E**, the high tom **G**. Everything else is reached from these with ↑/↓.
 */
export const DRUM_KIT_KEYS: Readonly<Record<string, number>> = {
  a: 42,
  b: 36,
  c: 49,
  d: 38,
  e: 51,
  f: 43,
  g: 50,
};

/** One drum a composer can enter: where it is written, how, and by which limb. */
export interface KitPiece extends PercussionMapEntry {
  limb: Limb;
  /** The letter that enters it, if it has one. */
  key?: string;
}

/**
 * The drums a part can enter, in the order ↑/↓ walks them: up the staff, and on one line from
 * the plain head to the marked ones (snare before cross-stick, ride before its bell).
 *
 * Read from the part's own map when it has one, so a chart that writes its ride where the
 * convention puts a hi-hat enters it there. A drum the map lists twice (the bass drum is on the
 * first space and, as many charts write it, the bottom line) is offered once, at its first.
 */
export function kitPiecesFor(
  instrument?: { sound?: string; key?: string },
  map?: PercussionMapEntry[],
): KitPiece[] {
  const source = map ?? percussionMapFor(instrument) ?? DEFAULT_PERCUSSION_MAP;
  const isKit = source.some((e) => FOOT_DRUMS.has(e.unpitched));
  const seen = new Set<number>();
  const keyOf = new Map(Object.entries(DRUM_KIT_KEYS).map(([k, gm]) => [gm, k]));
  const pieces: KitPiece[] = [];

  for (const entry of source) {
    if (seen.has(entry.unpitched)) continue;
    seen.add(entry.unpitched);
    pieces.push({
      ...entry,
      limb: isKit && FOOT_DRUMS.has(entry.unpitched) ? 'foot' : 'hand',
      key: isKit ? keyOf.get(entry.unpitched) : undefined,
    });
  }

  const shapeRank = (p: KitPiece): number =>
    (p.notehead && p.notehead !== NoteheadShape.Normal ? 1 : 0) + (p.articulation ? 1 : 0);

  return pieces.sort((a, b) => a.staffPosition - b.staffPosition || shapeRank(a) - shapeRank(b));
}

/** Whether a set of pieces is a kit, whose hands and feet are written in two voices. */
export function isDrumKit(pieces: KitPiece[]): boolean {
  return pieces.some((p) => p.limb === 'foot');
}

/**
 * The piece a letter enters. On a kit, the piece bound to it; on a single-instrument line,
 * whatever the letter, the instrument itself — every note on a triangle line is the triangle.
 */
export function kitPieceForKey(pieces: KitPiece[], letter: string): KitPiece | undefined {
  const key = letter.toLowerCase();
  if (isDrumKit(pieces)) return pieces.find((p) => p.key === key);
  if (!hasSeveralLines(pieces)) return pieces[0];

  // An instrument written on more than one line — the two wood blocks — takes the letter as
  // the line's own note name, as on any staff: C the top line, A the bottom. Any other letter
  // enters the highest, which is where a single block would be written.
  const onLetter = pieces.find((p) => NOTE_LETTERS[p.staffPosition % 12] === key && !p.notehead);
  return onLetter ?? highestPlain(pieces);
}

/** The letter of each natural pitch class, for reading a line by its note name. */
const NOTE_LETTERS: Readonly<Record<number, string>> = {
  0: 'c',
  2: 'd',
  4: 'e',
  5: 'f',
  7: 'g',
  9: 'a',
  11: 'b',
};

/** Whether an instrument's sounds are written on more than one line or space. */
function hasSeveralLines(pieces: KitPiece[]): boolean {
  return new Set(pieces.map((p) => p.staffPosition)).size > 1;
}

/** The highest piece with an ordinary head. */
function highestPlain(pieces: KitPiece[]): KitPiece | undefined {
  const plain = pieces.filter((p) => !p.notehead && !p.articulation);
  return (plain.length > 0 ? plain : pieces)[(plain.length > 0 ? plain : pieces).length - 1];
}

/**
 * The piece one step up or down from `current`, among those played by the same limb, so the
 * step never has to move a note between the hands' voice and the feet's. Stops at the ends.
 */
export function adjacentKitPiece(
  pieces: KitPiece[],
  current: number,
  direction: 'up' | 'down',
): KitPiece | undefined {
  const here = pieces.find((p) => p.unpitched === current);
  if (!here) return undefined;
  const sameLimb = pieces.filter((p) => p.limb === here.limb);
  const index = sameLimb.indexOf(here) + (direction === 'up' ? 1 : -1);
  return sameLimb[index];
}

/** English names for the drums the maps use, for anything that has no translation to hand. */
export const DRUM_NAMES_EN: Readonly<Record<number, string>> = {
  35: 'Bass drum 2',
  36: 'Bass drum',
  37: 'Cross-stick',
  38: 'Snare',
  40: 'Rimshot',
  41: 'Low floor tom',
  42: 'Hi-hat',
  43: 'Floor tom',
  44: 'Hi-hat pedal',
  45: 'Low tom',
  46: 'Open hi-hat',
  48: 'Mid tom',
  49: 'Crash',
  50: 'High tom',
  51: 'Ride',
  53: 'Ride bell',
  54: 'Tambourine',
  57: 'Suspended cymbal',
  76: 'High wood block',
  77: 'Low wood block',
  80: 'Muted triangle',
  81: 'Triangle',
};
