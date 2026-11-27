/**
 * Reference melodies for the MIDI-transcription eval: what the player *meant*
 * to play. Onsets and durations are in quarter notes from the downbeat of the
 * first measure; chords are separate notes that share an onset.
 *
 * Melodies are written in a compact text notation, one string per voice:
 *
 *   `C4:q`        a quarter-note middle C        (w h q e s = whole … 16th)
 *   `F#4:e.`      a dotted eighth F#4            (each `.` adds a dot)
 *   `Bb3:et`      an eighth-note triplet         (`t` = 2/3 of the value)
 *   `r:q`         a quarter rest
 *   `C4+E4+G4:h`  a chord
 *   `E4:h~ | E4:q` a note tied over the barline   (`~` joins the next token)
 *   `|`           a barline — checked to fall exactly on a measure boundary
 */
import { TimeSignature } from '../../models/types';

export interface ReferenceNote {
  midi: number;
  onset: number;
  duration: number;
}

export interface ReferenceMelody {
  id: string;
  description: string;
  timeSignature: TimeSignature;
  measures: number;
  notes: ReferenceNote[];
  /**
   * Held out from tuning: reported separately and never inspected case by
   * case, so it shows whether a change generalises or only fits the rest.
   */
  holdout?: boolean;
}

const FOUR_FOUR: TimeSignature = { beats: 4, beatType: 4 };
const THREE_FOUR: TimeSignature = { beats: 3, beatType: 4 };
const TWO_FOUR: TimeSignature = { beats: 2, beatType: 4 };
const SIX_EIGHT: TimeSignature = { beats: 6, beatType: 8 };

const STEP_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const VALUE_QUARTERS: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };

function parsePitch(name: string): number {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!match) throw new Error(`Bad pitch "${name}"`);
  const alter = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  return 12 * (Number(match[3]) + 1) + STEP_SEMITONES[match[1]] + alter;
}

function parseDuration(text: string): number {
  const match = /^([whqes])(\.*)(t?)$/.exec(text);
  if (!match) throw new Error(`Bad duration "${text}"`);
  let value = VALUE_QUARTERS[match[1]];
  let add = value;

  for (let i = 0; i < match[2].length; i++) {
    add /= 2;
    value += add;
  }
  return match[3] ? (value * 2) / 3 : value;
}

/** Parses one voice; returns its notes and how many measures it spans. */
function parseVoice(
  text: string,
  measureQuarters: number,
): { notes: ReferenceNote[]; measures: number } {
  const notes: ReferenceNote[] = [];
  const pendingTies = new Map<number, ReferenceNote>();
  let onset = 0;
  let measures = 0;

  for (const token of text.trim().split(/\s+/)) {
    if (token === '|') {
      measures++;
      if (Math.abs(onset - measures * measureQuarters) > 1e-6) {
        throw new Error(`Measure ${measures} of "${text}" holds ${onset} quarters`);
      }
      continue;
    }

    const [pitches, rhythm] = token.split(':');
    const tied = rhythm.endsWith('~');
    const duration = parseDuration(tied ? rhythm.slice(0, -1) : rhythm);

    if (pitches !== 'r') {
      for (const midi of pitches.split('+').map(parsePitch)) {
        const continued = pendingTies.get(midi);
        const note = continued ?? { midi, onset, duration: 0 };
        note.duration += duration;
        if (!continued) notes.push(note);
        if (tied) pendingTies.set(midi, note);
        else pendingTies.delete(midi);
      }
    }
    onset += duration;
  }

  return { notes, measures };
}

function melody(
  id: string,
  description: string,
  timeSignature: TimeSignature,
  ...voices: string[]
): ReferenceMelody {
  const measureQuarters = timeSignature.beats * (4 / timeSignature.beatType);
  const parsed = voices.map((voice) => parseVoice(voice, measureQuarters));
  return {
    id,
    description,
    timeSignature,
    measures: Math.max(...parsed.map((voice) => voice.measures)),
    notes: parsed.flatMap((voice) => voice.notes),
  };
}

const heldOut = (reference: ReferenceMelody): ReferenceMelody => ({ ...reference, holdout: true });

export const REFERENCE_MELODIES: ReferenceMelody[] = [
  melody(
    'quarters',
    'C-major scale up and down in quarter notes',
    FOUR_FOUR,
    'C4:q D4:q E4:q F4:q | G4:q F4:q E4:q D4:q |',
  ),
  melody(
    'eighths',
    'Running eighth notes',
    FOUR_FOUR,
    'C4:e D4:e E4:e F4:e G4:e A4:e B4:e C5:e | B4:e A4:e G4:e F4:e E4:q C4:q |',
  ),
  melody(
    'dotted',
    'Ode to Joy: quarters, dotted quarter + eighth, half',
    FOUR_FOUR,
    'E4:q E4:q F4:q G4:q | G4:q F4:q E4:q D4:q | C4:q C4:q D4:q E4:q | E4:q. D4:e D4:h |',
  ),
  melody(
    'sixteenths',
    'Sixteenth-note groups mixed with eighths and quarters',
    FOUR_FOUR,
    'C4:s D4:s E4:s F4:s G4:e G4:e A4:s G4:s F4:s E4:s D4:q | E4:e D4:s C4:s D4:q C4:h |',
  ),
  melody(
    'rests',
    'Phrases separated by quarter and eighth rests',
    FOUR_FOUR,
    'G4:q r:q F4:q E4:q | D4:e r:e E4:e r:e C4:q r:q |',
  ),
  melody(
    'syncopation',
    'Eighth-quarter-eighth syncopation and a note tied over the barline',
    FOUR_FOUR,
    'C4:e D4:q E4:e F4:q G4:q | A4:e G4:q F4:e E4:h~ | E4:q D4:q C4:h |',
  ),
  melody(
    'triplets',
    'Eighth-note triplets on beats 2 and 4',
    FOUR_FOUR,
    'C4:q D4:et E4:et F4:et G4:q F4:et E4:et D4:et | C4:q E4:et G4:et C5:et G4:h |',
  ),
  melody(
    'chords',
    'Block chords in half and quarter notes',
    FOUR_FOUR,
    'C4+E4+G4:h C4+F4+A4:h | B3+D4+G4:q B3+D4+F4:q C4+E4+G4:h |',
  ),
  melody(
    'waltz',
    '3/4: dotted halves, quarters and a half + quarter',
    THREE_FOUR,
    'G4:h. | E4:q F4:q G4:q | A4:h G4:q | E4:h. |',
  ),
  melody(
    'long-mixed',
    'Eight measures mixing quarters, eighths, dotted rhythms, 16ths, rests and a tie',
    FOUR_FOUR,
    'G4:q E4:e F4:e G4:q C5:q | A4:q. G4:e F4:h | E4:e F4:e G4:e A4:e G4:q r:q | ' +
      'C5:q B4:e A4:e G4:h | F4:q A4:q G4:e. F4:s E4:q | D4:e E4:e F4:e D4:e C4:h~ | ' +
      'C4:q E4:q G4:q E4:q | F4:q D4:q C4:h |',
  ),
  melody(
    'melody-over-bass',
    'Quarter-note melody over a whole-note bass in the same staff',
    FOUR_FOUR,
    'E4:q F4:q G4:q E4:q | D4:q F4:q E4:h |',
    'C3:w | G2:w |',
  ),
  melody(
    'pickup-quarter',
    'Starts with a quarter-note pickup on beat 4',
    FOUR_FOUR,
    'r:h. G4:q | C5:q B4:q A4:q G4:q | A4:q G4:q E4:h |',
  ),
  melody(
    'pickup-eighths',
    'Starts with two eighth-note pickups on beat 4',
    FOUR_FOUR,
    'r:h. G4:e A4:e | B4:q C5:q D5:q B4:q | C5:w |',
  ),
  melody(
    'offbeat-eighths',
    'Every note on the "and" of the beat',
    FOUR_FOUR,
    'r:e C5:e r:e D5:e r:e E5:e r:e F5:e | r:e G5:e r:e E5:e r:e C5:e r:q |',
  ),
  melody(
    'offbeat-start',
    'Phrases that start on the "and" of beat 1',
    FOUR_FOUR,
    'r:e E4:e G4:q E4:e D4:e C4:q | r:e D4:e F4:q E4:h |',
  ),
  melody(
    'dotted-eighths',
    'Dotted eighth + sixteenth figures',
    FOUR_FOUR,
    'C4:e. D4:s E4:e. F4:s G4:q G4:q | A4:e. G4:s F4:e. E4:s D4:h |',
  ),
  melody(
    'repeated-notes',
    'The same key repeated in eighths and sixteenths',
    FOUR_FOUR,
    'G4:e G4:e G4:e G4:e A4:q A4:q | G4:s G4:s G4:s G4:s G4:q F4:e F4:e F4:q | E4:w |',
  ),
  melody(
    'chord-melody',
    'Two- and three-note chords in quarters, eighths and halves',
    FOUR_FOUR,
    'C4+E4:q D4+F4:q E4+G4:q C4+E4:q | F4+A4:h E4+G4:h | ' +
      'D4+F4+B4:q C4+E4+C5:e D4+G4:e C4+E4+G4:h |',
  ),
  melody(
    'alberti',
    'Alberti bass in eighths',
    FOUR_FOUR,
    'C3:e G3:e E3:e G3:e C3:e G3:e E3:e G3:e | D3:e G3:e F3:e G3:e C3:e G3:e E3:e G3:e | C3:w |',
  ),
  melody(
    'waltz-accomp',
    '3/4 accompaniment: bass note then two chords',
    THREE_FOUR,
    'C3:q E4+G4:q E4+G4:q | G2:q D4+F4:q D4+F4:q | C3:q E4+G4:q r:q |',
  ),
  melody(
    'six-eight',
    '6/8: quarter-eighth patterns and dotted quarters',
    SIX_EIGHT,
    'C4:q E4:e G4:q E4:e | F4:e A4:e F4:e E4:q. | D4:e E4:e F4:e G4:q E4:e | C4:q. r:q. |',
  ),
  melody(
    'sixteenth-rests',
    'Beats that start with a sixteenth rest',
    FOUR_FOUR,
    'r:s C5:s D5:s E5:s F5:q r:s E5:s D5:s C5:s D5:q | r:s B4:s C5:s D5:s C5:q. r:e C5:q |',
  ),
  melody(
    'quarter-triplets',
    'Quarter-note triplets across two beats',
    FOUR_FOUR,
    'C4:qt D4:qt E4:qt F4:h | G4:h A4:qt G4:qt F4:qt | E4:w |',
  ),
  melody(
    'two-hands',
    'Right-hand melody over left-hand half notes',
    FOUR_FOUR,
    'E5:q D5:e C5:e D5:q E5:q | F5:e E5:e D5:e C5:e B4:h | C5:w |',
    'C3:h G3:h | F3:h G3:h | C3:w |',
  ),
  melody(
    'whole-notes',
    'Slow whole and half notes, one tied over the barline',
    FOUR_FOUR,
    'C4:w | D4:h E4:h | F4:w~ | F4:h G4:h | C4:w |',
  ),
  melody(
    'chord-rhythms',
    'Short chords separated by rests, then a dotted chord rhythm',
    FOUR_FOUR,
    'C4+E4+G4:e r:e C4+E4+G4:e r:e F4+A4:q r:q | G3+B3+D4:q. G3+B3+D4:e C4+E4:h |',
  ),
  melody(
    'fast-run',
    'Sixteenth-note scale runs',
    FOUR_FOUR,
    'C4:s D4:s E4:s F4:s G4:s A4:s B4:s C5:s D5:s C5:s B4:s A4:s G4:q | ' +
      'F4:s E4:s D4:s C4:s D4:e E4:e C4:h |',
  ),
  melody(
    'long-ties',
    'Ties across the barline and across the middle of the bar',
    FOUR_FOUR,
    'C4:q D4:h E4:q~ | E4:q F4:e G4:e~ G4:h |',
  ),
  melody(
    'polka',
    '2/4 eighths and quarters',
    TWO_FOUR,
    'C4:e E4:e G4:e E4:e | F4:q D4:q | E4:e G4:e C5:e G4:e | C5:h |',
  ),

  // Held out from tuning.
  heldOut(
    melody(
      'h-happy-birthday',
      '3/4 with a dotted-eighth + sixteenth pickup',
      THREE_FOUR,
      'r:h G4:e. G4:s | A4:q G4:q C5:q | B4:h G4:e. G4:s | A4:q G4:q D5:q | C5:h r:q |',
    ),
  ),
  heldOut(
    melody(
      'h-march',
      '2/4 dotted march rhythms',
      TWO_FOUR,
      'C4:e. C4:s E4:e. E4:s | G4:q G4:q | A4:e. G4:s F4:e. E4:s | D4:h |',
    ),
  ),
  heldOut(
    melody(
      'h-chorale',
      'Three- and four-note chords',
      FOUR_FOUR,
      'C4+E4+G4:q C4+F4+A4:q D4+G4+B4:q C4+E4+C5:q | A3+C4+F4:h G3+B3+D4+G4:h | C4+E4+G4:w |',
    ),
  ),
  heldOut(
    melody(
      'h-boogie',
      'Boogie bass line in eighths with flats',
      FOUR_FOUR,
      'C3:e E3:e G3:e A3:e Bb3:e A3:e G3:e E3:e | F3:e A3:e C4:e D4:e Eb4:e D4:e C4:e A3:e | C3:w |',
    ),
  ),
  heldOut(
    melody(
      'h-triplet-mix',
      'Eighth-note triplets mixed with straight eighths',
      FOUR_FOUR,
      'C5:e B4:e A4:et G4:et F4:et E4:q G4:q | F4:et E4:et D4:et C4:e D4:e E4:h |',
    ),
  ),
  heldOut(
    melody(
      'h-pop-sync',
      'Pop syncopation: off-beat entries tied over beats',
      FOUR_FOUR,
      'r:e C5:e~ C5:e D5:e E5:q. C5:e | D5:e. C5:s~ C5:q r:h |',
    ),
  ),
  heldOut(
    melody(
      'h-jig',
      '6/8 jig',
      SIX_EIGHT,
      'G4:e A4:e B4:e D5:q B4:e | A4:q G4:e E4:q. | D4:e E4:e G4:e A4:q B4:e | G4:q. r:q. |',
    ),
  ),
  heldOut(
    melody(
      'h-melody-broken-chords',
      'Held melody over a broken-chord bass in eighths',
      FOUR_FOUR,
      'G4:h. A4:q | G4:h E4:h |',
      'C3:e G3:e C4:e G3:e C3:e G3:e C4:e G3:e | C3:e G3:e C4:e G3:e C3:e G3:e C4:e G3:e |',
    ),
  ),
];
