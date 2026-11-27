import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import {
  Clef,
  Duration,
  KitPiece,
  StemDirection,
  TimeSignature,
  adjacentKitPiece,
  calculateDurationValue,
  decomposeDuration,
  isDrumKit,
  isUnpitchedInstrument,
  kitPiecesFor,
  resolveUnpitched,
} from '../../models/types';
import { NoteSelection } from '../hooks/types';
import { EnteredNote, enterNote, nextEntrySlot } from './noteEntry';

const EPSILON = 0.001;

/**
 * The drums the part at `partIndex` enters, or undefined for a part written at pitch.
 *
 * A part is a drum part when its instrument is unpitched, or — for an imported part whose
 * instrument was not recognised — when its first staff has a percussion clef.
 */
export function kitPiecesForPart(score: Score, partIndex: number): KitPiece[] | undefined {
  const part = score.parts[partIndex];
  if (!part) return undefined;
  const unpitched =
    isUnpitchedInstrument(part.instrument) || part.staves[0]?.clef === Clef.Percussion;
  return unpitched ? kitPiecesFor(part.instrument, part.percussionMap) : undefined;
}

/**
 * The piece a click at a staff position enters: the one written on that line or space — the
 * plain-headed one where two share it (the snare, not the cross-stick) — or else the nearest.
 * On a single-instrument line every position is the instrument.
 */
export function kitPieceAtPosition(
  pieces: KitPiece[],
  staffPosition: number,
): KitPiece | undefined {
  // A single-instrument line: every position is the instrument. An instrument on more than
  // one line — the two wood blocks — is read by line like a kit.
  if (!isDrumKit(pieces) && new Set(pieces.map((p) => p.staffPosition)).size <= 1) {
    return pieces[0];
  }

  // `pieces` is ordered plain-head-first along each line, so the first match is the plain one.
  const exact = pieces.find((p) => p.staffPosition === staffPosition);
  if (exact) return exact;

  let best: KitPiece | undefined;

  for (const p of pieces) {
    const d = Math.abs(p.staffPosition - staffPosition);
    if (!best || d < Math.abs(best.staffPosition - staffPosition)) best = p;
  }
  return best;
}

/**
 * General MIDI drums a kit writes as one of its own: pads often send the second bass drum or the
 * second crash and ride where a chart has only one of each. (The second snare, 40, is not here:
 * it is the rimshot, which a kit has a piece for.)
 */
const PAD_ALIASES: Readonly<Record<number, number>> = {
  35: 36, // acoustic bass drum → bass drum
  52: 49, // Chinese cymbal → crash
  55: 49, // splash → crash
  57: 49, // crash 2 → crash
  59: 51, // ride 2 → ride
};

/**
 * The piece a drum pad enters, from the General MIDI number it sends. On a single-instrument
 * line every pad is the instrument; on a kit, a pad the kit has no piece for enters nothing.
 */
export function drumForPad(pieces: KitPiece[], midi: number): KitPiece | undefined {
  const own =
    pieces.find((p) => p.unpitched === midi) ??
    pieces.find((p) => p.unpitched === PAD_ALIASES[midi]);
  // A pad naming one of an instrument's own sounds plays it — the high or low block; any other
  // pad on a single instrument plays its main sound.
  if (!isDrumKit(pieces)) return own ?? pieces[0];
  return own;
}

/**
 * A written hit on `piece`: its line, its head, its mark, and the drum it names.
 *
 * The note names its own drum (`unpitched`), so playback and export never have to work it back
 * out of the line and head — the same thing an imported note carries.
 */
export function drumNote(piece: KitPiece, duration: Duration, dotCount = 0, inKit = false): Note {
  const note = new Note(duration, new Pitch(piece.staffPosition), false, dotCount)
    .withNotehead(piece.notehead)
    .withUnpitched(piece.unpitched)
    .withArticulations(piece.articulation ? [piece.articulation] : []);
  // In a kit the stem says whose hit it is — hands up, feet down — whether or not the other
  // voice is playing in that bar; left to the pitch, a tom fill with the feet resting had its
  // stems turned down like a bass drum's.
  if (!inKit) return note;
  return note.withStemDirection(piece.limb === 'foot' ? StemDirection.Down : StemDirection.Up);
}

/**
 * The voice a hit is written in.
 *
 * A kit is written in two voices: the hands above with their stems up, the feet below with
 * theirs down, so a groove's hi-hat and bass drum are beamed apart and read at a glance. That
 * is the convention whenever the cursor is in either of those two voices. A cursor in a third
 * voice or beyond is a writer who has taken the voices into their own hands, and is left there;
 * and a single-instrument line has no feet to separate.
 */
export function hitVoice(pieces: KitPiece[], piece: KitPiece, cursorVoice: number): number {
  if (!isDrumKit(pieces) || cursorVoice > 1) return cursorVoice;
  return piece.limb === 'foot' ? 1 : 0;
}

function barLength(ts: TimeSignature): number {
  return (ts.beats * 4) / ts.beatType;
}

/** Splits whatever straddles `position` in a voice, so a boundary falls exactly there. */
function splitAt(measure: Measure, voiceIndex: number, position: number): Measure {
  const voice = measure.voices[voiceIndex] ?? [];
  let offset = 0;

  for (let i = 0; i < voice.length; i++) {
    const length = voice[i].getDurationValue();

    if (position > offset + EPSILON && position < offset + length - EPSILON) {
      return measure.splitNote(voiceIndex, i, position - offset);
    }
    offset += length;
  }
  return measure;
}

/**
 * Writes a hit on `piece` into one voice of a bar, at `onset`, lasting `duration` at most.
 *
 * The voice is created and padded with rests if the bar does not have it yet. If a note already
 * starts there, the hit joins it as a chord — the bass drum and the hi-hat pedal on one beat.
 * Otherwise it takes the place of the rests it lands on, cut short if a note follows sooner.
 * Returns the bar and the index the hit ended up at.
 */
export function placeHit(
  measure: Measure,
  voiceIndex: number,
  onset: number,
  piece: KitPiece,
  duration: Duration,
  dotCount: number,
  ts: TimeSignature,
  inKit = false,
): { measure: Measure; noteIndex: number } {
  const room = barLength(ts) - onset;
  if (room <= EPSILON) return { measure, noteIndex: -1 };
  const end = onset + Math.min(calculateDurationValue(duration, dotCount), room);

  let m = measure.fillVoiceWithRests(voiceIndex, barLength(ts), ts);
  m = splitAt(m, voiceIndex, onset);
  m = splitAt(m, voiceIndex, end);

  const voice = m.voices[voiceIndex];
  let offset = 0;
  let index = 0;

  while (index < voice.length && offset < onset - EPSILON) {
    offset += voice[index].getDurationValue();
    index++;
  }
  if (index >= voice.length) return { measure, noteIndex: -1 };

  const here = voice[index];
  let written: NoteSet[];
  let replaced = 1;

  if (!here.isRest) {
    // A chord: the hit takes the rhythm of the note it joins.
    if (here.notes.some((n) => n.unpitched === piece.unpitched)) {
      return { measure: m, noteIndex: index };
    }
    written = [
      here.withNotes([...here.notes, drumNote(piece, here.duration, here.dotCount, inKit)]),
    ];
  } else {
    // The rests from the onset up to the end, or to the first note sooner than that.
    let span = 0;
    replaced = 0;

    while (
      index + replaced < voice.length &&
      voice[index + replaced].isRest &&
      onset + span < end - EPSILON
    ) {
      span += voice[index + replaced].getDurationValue();
      replaced++;
    }

    const take = Math.min(span, end - onset);
    const [first] = decomposeDuration(take);
    if (!first) return { measure, noteIndex: -1 };

    written = [
      new NoteSet([drumNote(piece, first.duration, first.dotCount, inKit)]),
      ...m.decomposeToRests(span - first.val, onset + first.val, ts),
    ];
  }

  const voices = [...m.voices];
  voices[voiceIndex] = [...voice.slice(0, index), ...written, ...voice.slice(index + replaced)];

  // Splitting the rests at the hit's edges spelled them by length alone — a dotted crotchet rest
  // from the second quaver of the bar hides beat two. Re-spelled against the beat, the rests
  // either side of the hit can change in number, so the hit is found again by where it starts.
  const respelled = m.withVoices(voices).simplifyRests(voiceIndex, ts);
  return { measure: respelled, noteIndex: indexAtOnset(respelled, voiceIndex, onset) };
}

/** The index of the item that starts at `onset` in a voice, or -1. */
function indexAtOnset(measure: Measure, voiceIndex: number, onset: number): number {
  const voice = measure.voices[voiceIndex] ?? [];
  let offset = 0;

  for (let i = 0; i < voice.length; i++) {
    if (Math.abs(offset - onset) < EPSILON) return i;
    offset += voice[i].getDurationValue();
  }
  return -1;
}

/** Writes `measure` back into the score at `sel`'s part, staff and bar. */
function withMeasure(score: Score, sel: NoteSelection, measure: Measure): Score {
  return score.replaceMeasure(sel.partIndex, sel.staffIndex, sel.measureIndex, measure);
}

/**
 * Enters a hit on `piece` at the cursor and moves the cursor on, the way a typed note is.
 *
 * When the hit belongs in the cursor's own voice this is ordinary note entry: the chosen
 * duration, tied over the barline if it runs past it. When it belongs in the other voice of a
 * kit — a bass drum typed while the cursor walks the hands' voice — the hit is written there,
 * at the cursor's beat, and the cursor's own voice gets a rest of the same length so the cursor
 * moves on through the bar exactly as if a note had been typed. The entered note (what ⇧ and
 * ↑/↓ act on next) is the hit, wherever it went.
 */
export function enterDrum(
  score: Score,
  sel: NoteSelection,
  piece: KitPiece,
  pieces: KitPiece[],
  duration: Duration,
  dotCount: number,
  { tieOverBarline = true }: { tieOverBarline?: boolean } = {},
): EnteredNote {
  const cursorVoice = sel.voiceIndex || 0;
  const home = hitVoice(pieces, piece, cursorVoice);

  if (home === cursorVoice) {
    const hit = new NoteSet([drumNote(piece, duration, dotCount, isDrumKit(pieces))]);
    return enterNote(score, sel, hit, duration, dotCount, { tieOverBarline });
  }

  const measure = score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
  if (!measure) return { score, entered: sel, cursor: sel };
  const ts = score.getTimeSignatureAt(sel.measureIndex);
  const onset = measure.getNoteOffset(cursorVoice, sel.noteIndex);
  // A hit in the other voice is never tied over the barline: it stops at the bar's end.
  const end = Math.min(onset + calculateDurationValue(duration, dotCount), barLength(ts));

  const placed = placeHit(measure, home, onset, piece, duration, dotCount, ts, isDrumKit(pieces));
  if (placed.noteIndex < 0) return { score, entered: sel, cursor: sel };

  // The cursor's own voice rests while the other plays, for the same length, and the cursor
  // moves past that rest exactly as it would past a typed note.
  const rested = restThrough(placed.measure, cursorVoice, onset, end, ts);
  let next = withMeasure(score, sel, rested.measure);
  let cursor: NoteSelection = { ...sel, noteIndex: rested.nextIndex, pitchIndex: undefined };

  if (end >= barLength(ts) - EPSILON) {
    const voice = rested.measure.voices[cursorVoice];
    const moved = nextEntrySlot(next, { ...sel, noteIndex: voice.length - 1 });
    next = moved.score;
    cursor = moved.sel;
  }

  return {
    score: next,
    entered: { ...sel, voiceIndex: home, noteIndex: placed.noteIndex, pitchIndex: undefined },
    cursor,
  };
}

/**
 * Makes `[onset, end)` of a voice one run of rests, spelled for where it falls, and re-spells the
 * rests after it up to the next note. Returns the bar and the index just past the run.
 *
 * Leaving the rests as one long rest — what writing a rest into a rest does — would leave the
 * cursor nowhere to step to.
 */
function restThrough(
  measure: Measure,
  voiceIndex: number,
  onset: number,
  end: number,
  ts: TimeSignature,
): { measure: Measure; nextIndex: number } {
  let m = measure.fillVoiceWithRests(voiceIndex, barLength(ts), ts);
  m = splitAt(m, voiceIndex, onset);
  m = splitAt(m, voiceIndex, end);
  const voice = m.voices[voiceIndex];

  let offset = 0;
  let index = 0;

  while (index < voice.length && offset < onset - EPSILON) {
    offset += voice[index].getDurationValue();
    index++;
  }

  // The run to rewrite: [onset, end), which after the splits is whole notes or rests.
  let stop = index;
  let reach = offset;

  while (stop < voice.length && reach < end - EPSILON) {
    reach += voice[stop].getDurationValue();
    stop++;
  }

  const inRun = voice.slice(index, stop);
  if (inRun.some((ns) => !ns.isRest)) return { measure: m, nextIndex: stop };

  // And the rests that follow it, up to the next note.
  let after = stop;
  let afterLength = 0;

  while (after < voice.length && voice[after].isRest && !voice[after].tuplet) {
    afterLength += voice[after].getDurationValue();
    after++;
  }

  const run = m.decomposeToRests(end - onset, onset, ts);
  const following = afterLength > EPSILON ? m.decomposeToRests(afterLength, end, ts) : [];
  const voices = [...m.voices];
  voices[voiceIndex] = [...voice.slice(0, index), ...run, ...following, ...voice.slice(after)];

  return { measure: m.withVoices(voices), nextIndex: index + run.length };
}

/**
 * Adds a hit on `piece` to the note at `target`, on the same beat and for the same length — ⇧
 * with a letter. In a kit the hit still goes to its own limb's voice, so ⇧B after a hi-hat puts
 * the bass drum under it in the feet's voice rather than into the hi-hat's chord.
 */
export function addDrumToChord(
  score: Score,
  target: NoteSelection,
  piece: KitPiece,
  pieces: KitPiece[],
): { score: Score; entered: NoteSelection } | undefined {
  const targetVoice = target.voiceIndex || 0;
  const measure =
    score.parts[target.partIndex]?.staves[target.staffIndex]?.measures[target.measureIndex];
  const here = measure?.voices[targetVoice]?.[target.noteIndex];
  if (!measure || !here) return undefined;

  const onset = measure.getNoteOffset(targetVoice, target.noteIndex);
  const home = hitVoice(pieces, piece, targetVoice);
  const ts = score.getTimeSignatureAt(target.measureIndex);
  const placed = placeHit(
    measure,
    home,
    onset,
    piece,
    here.duration,
    here.dotCount,
    ts,
    isDrumKit(pieces),
  );
  if (placed.noteIndex < 0) return undefined;

  return {
    score: withMeasure(score, target, placed.measure),
    entered: { ...target, voiceIndex: home, noteIndex: placed.noteIndex, pitchIndex: undefined },
  };
}

/**
 * Moves a hit one kit piece up or down — ↑/↓ on a drum staff, where a semitone means nothing.
 * Every hit of the chord moves unless one is picked out by `pitchIndex`. Returns undefined when
 * nothing could move (a rest, or the end of the kit).
 */
export function stepDrum(
  noteSet: NoteSet,
  pieces: KitPiece[],
  direction: 'up' | 'down',
  pitchIndex?: number,
): NoteSet | undefined {
  if (noteSet.isRest) return undefined;
  let moved = false;

  const notes = noteSet.notes.map((note, i) => {
    if (pitchIndex !== undefined && i !== pitchIndex) return note;
    const next = adjacentKitPiece(pieces, resolveUnpitched(note, pieces), direction);
    if (!next) return note;
    moved = true;

    const current = pieces.find((p) => p.unpitched === resolveUnpitched(note, pieces));
    // The old piece's mark goes; the new one's comes. Accents and the like stay.
    const kept = note.articulations.filter((a) => a !== current?.articulation);

    return note
      .withPitch(new Pitch(next.staffPosition))
      .withNotehead(next.notehead)
      .withUnpitched(next.unpitched)
      .withArticulations(next.articulation ? [...kept, next.articulation] : kept);
  });

  return moved ? noteSet.withNotes(notes) : undefined;
}

/** A rest standing where `noteSet` stood, for as long, inside the same tuplet if any. */
function restLike(noteSet: NoteSet): NoteSet {
  const rest = new NoteSet([new Note(noteSet.duration, undefined, true, noteSet.dotCount)]);
  return noteSet.tuplet ? rest.withTuplet(noteSet.tuplet) : rest;
}

/**
 * Types a drum over the note at the cursor, keeping its rhythm — a letter retyped onto a note.
 *
 * In a kit the drum still goes to its own limb's voice: a hi-hat retyped as a bass drum leaves
 * a rest in the hands' voice and puts the bass drum, for the same length, in the feet's.
 */
export function overwriteDrum(
  score: Score,
  sel: NoteSelection,
  piece: KitPiece,
  pieces: KitPiece[],
): EnteredNote {
  const cursorVoice = sel.voiceIndex || 0;
  const measure = score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
  const target = measure?.voices[cursorVoice]?.[sel.noteIndex];
  if (!measure || !target) return { score, entered: sel, cursor: sel };

  const home = hitVoice(pieces, piece, cursorVoice);
  const replace = (s: Score, ns: NoteSet) =>
    s.replaceNote(sel.partIndex, sel.staffIndex, sel.measureIndex, sel.noteIndex, ns, cursorVoice);

  if (home === cursorVoice) {
    const hit = new NoteSet([drumNote(piece, target.duration, target.dotCount, isDrumKit(pieces))]);
    const placed = replace(score, target.tuplet ? hit.withTuplet(target.tuplet) : hit);
    const next = nextEntrySlot(placed, sel);
    return { score: next.score, entered: sel, cursor: next.sel };
  }

  const onset = measure.getNoteOffset(cursorVoice, sel.noteIndex);
  const silenced = replace(score, restLike(target));
  const bar = silenced.parts[sel.partIndex].staves[sel.staffIndex].measures[sel.measureIndex];
  const ts = silenced.getTimeSignatureAt(sel.measureIndex);
  const placed = placeHit(
    bar,
    home,
    onset,
    piece,
    target.duration,
    target.dotCount,
    ts,
    isDrumKit(pieces),
  );
  const written = placed.noteIndex < 0 ? silenced : withMeasure(silenced, sel, placed.measure);
  const next = nextEntrySlot(written, sel);

  return {
    score: next.score,
    entered:
      placed.noteIndex < 0
        ? sel
        : { ...sel, voiceIndex: home, noteIndex: placed.noteIndex, pitchIndex: undefined },
    cursor: next.sel,
  };
}

/**
 * Inserts a drum at the cursor, pushing what follows along — insert mode.
 *
 * In a kit, when the drum belongs in the other voice, both voices are pushed along by the same
 * length — a rest in the cursor's voice, the drum in its own — so hands and feet stay together.
 */
export function insertDrum(
  score: Score,
  sel: NoteSelection,
  piece: KitPiece,
  pieces: KitPiece[],
  duration: Duration,
  dotCount: number,
  autoBeam = true,
): EnteredNote {
  const cursorVoice = sel.voiceIndex || 0;
  const home = hitVoice(pieces, piece, cursorVoice);
  const insert = (s: Score, ns: NoteSet, voice: number, noteIndex: number) =>
    s.insertNote(sel.partIndex, sel.staffIndex, sel.measureIndex, noteIndex, ns, voice, autoBeam);
  const hit = new NoteSet([drumNote(piece, duration, dotCount, isDrumKit(pieces))]);

  if (home === cursorVoice) {
    const next = nextEntrySlot(insert(score, hit, cursorVoice, sel.noteIndex), sel);
    return { score: next.score, entered: sel, cursor: next.sel };
  }

  const measure = score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
  if (!measure) return { score, entered: sel, cursor: sel };
  const onset = measure.getNoteOffset(cursorVoice, sel.noteIndex);
  const ts = score.getTimeSignatureAt(sel.measureIndex);

  // Give the other voice a boundary at the cursor's beat to insert at, creating it if need be.
  const prepared = splitAt(measure.fillVoiceWithRests(home, barLength(ts), ts), home, onset);
  const homeIndex = indexAtOnset(prepared, home, onset);
  if (homeIndex < 0) return { score, entered: sel, cursor: sel };

  const silence = new NoteSet([new Note(duration, undefined, true, dotCount)]);
  let next = insert(score, silence, cursorVoice, sel.noteIndex);
  // The cursor's voice as just pushed along; the other as prepared for the insert, created if
  // the bar did not have it.
  const pushed = next.parts[sel.partIndex].staves[sel.staffIndex].measures[sel.measureIndex];
  const voices = [...pushed.voices];
  voices[home] = prepared.voices[home];
  next = withMeasure(next, sel, pushed.withVoices(voices));
  next = insert(next, hit, home, homeIndex);
  const moved = nextEntrySlot(next, sel);

  return {
    score: moved.score,
    entered: { ...sel, voiceIndex: home, noteIndex: homeIndex, pitchIndex: undefined },
    cursor: moved.sel,
  };
}

/** What a drum key, palette button or pad did: the new score, and where entry stands now. */
export interface DrumStroke {
  score: Score;
  entered: NoteSelection;
  /** Where the cursor goes; the same as before for a hit added to a chord. */
  cursor: NoteSelection;
}

/**
 * One drum entered the way the editor enters it from any source — a letter, a palette button or
 * a pad — so the three cannot drift apart.
 *
 * With `chordTarget` (⇧, a ⇧-click, or pads struck together) the drum joins that note's beat
 * and the cursor stays. Otherwise: on a rest it is entered at the chosen duration; in insert
 * mode it pushes what follows along; on a note it takes that note's place and rhythm. A kit
 * sends every hit to its limb's voice whichever way it came.
 */
export function strikeDrum(
  score: Score,
  cursor: NoteSelection,
  piece: KitPiece,
  pieces: KitPiece[],
  options: {
    chordTarget?: NoteSelection | null;
    duration: Duration;
    dotCount: number;
    insertMode: boolean;
    tieOverBarline: boolean;
  },
): DrumStroke | undefined {
  if (options.chordTarget) {
    const added = addDrumToChord(score, options.chordTarget, piece, pieces);
    if (added) return { ...added, cursor };
    // Nothing to stack onto: entered plainly instead.
  }

  const here =
    score.parts[cursor.partIndex]?.staves[cursor.staffIndex]?.measures[cursor.measureIndex]?.voices[
      cursor.voiceIndex || 0
    ]?.[cursor.noteIndex];
  if (!here) return undefined;

  if (options.insertMode) {
    return insertDrum(
      score,
      cursor,
      piece,
      pieces,
      options.duration,
      options.dotCount,
      options.tieOverBarline,
    );
  }
  if (here.isRest) {
    return enterDrum(score, cursor, piece, pieces, options.duration, options.dotCount, {
      tieOverBarline: options.tieOverBarline,
    });
  }
  return overwriteDrum(score, cursor, piece, pieces);
}
