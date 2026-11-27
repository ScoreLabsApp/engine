import type {
  MusicBlock,
  MusicBlockCategory,
  MusicBlockMood,
} from '@scorelabs/core/types/MusicBlock';
import type { TimeSignature } from '@scorelabs/core/types/TimeSignature';

import type { MeasureJSON } from '../../models/Measure';

type NoteSpec = number | number[] | 'rest';

const pitch = (midiNumber: number) => ({
  midiNumber,
  octave: Math.floor(midiNumber / 12) - 1,
  step: [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][midiNumber % 12],
  alter:
    (midiNumber % 12) -
    [0, 2, 4, 5, 7, 9, 11][[0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][midiNumber % 12]],
});

/**
 * `beamGroupSize`, when given, explicitly beams every `beamGroupSize` notes
 * together (skipping this measure's `Measure.autoBeam()` pass entirely — see
 * MeasureLayout's `hasManualBeaming` check) instead of leaving grouping to
 * the shared auto-beam algorithm, which beams simple-time eighths in
 * half-measure chunks rather than per-beat.
 */
const measure = (
  notes: NoteSpec[],
  duration: string | string[] = 'quarter',
  beamGroupSize?: number,
): MeasureJSON => ({
  voices: [
    notes.map((note, index) => ({
      notes: (note === 'rest' ? [undefined] : Array.isArray(note) ? note : [note]).map((value) => ({
        // One duration for the whole bar, or one per note when a bar mixes them.
        duration: Array.isArray(duration) ? duration[index] : duration,
        ...(value === undefined ? { isRest: true } : { pitch: pitch(value) }),
        ...(beamGroupSize && value !== undefined
          ? { beamGroup: Math.floor(index / beamGroupSize) }
          : {}),
      })),
    })),
  ],
});

const block = (
  id: string,
  title: string,
  category: MusicBlockCategory,
  color: string,
  measures: MeasureJSON[],
  description: string,
  mood: MusicBlockMood = 'happy',
  key = 'C',
  measureTimeSignature?: TimeSignature,
): MusicBlock => ({
  id,
  title,
  category,
  color,
  measures,
  description,
  mood,
  key,
  timeSignature: '4/4',
  ...(measureTimeSignature ? { measureTimeSignature } : {}),
  difficulty: 1,
});

/**
 * The starter library intentionally lives in the viewer: Kids mode works
 * immediately, offline, and without depending on a curated-server response.
 */
export const KIDS_MUSIC_BLOCKS: readonly MusicBlock[] = [
  // Basics — note values, rests, and a scale. The building blocks kids meet
  // first when learning to read music, kept separate from actual melodies.
  block(
    'basic-whole-note',
    'Whole note',
    'basic',
    '#D9A521',
    [measure([69], 'whole')],
    'One long note that fills the whole bar — count to 4.',
    'happy',
  ),
  block(
    'basic-half-notes',
    'Half notes',
    'basic',
    '#D9A521',
    [measure([60, 60], 'half')],
    'Two notes sharing the bar — count to 2, twice.',
    'happy',
  ),
  block(
    'basic-quarter-note',
    'Quarter note',
    'basic',
    '#D9A521',
    [measure([69], 'quarter')],
    'One note, one beat — a whole bar in 1/4.',
    'happy',
    'C',
    { beats: 1, beatType: 4 },
  ),
  block(
    'basic-quarter-notes',
    'Quarter notes',
    'basic',
    '#D9A521',
    [measure([60, 60, 60, 60], 'quarter')],
    'Four steady notes — one for every beat.',
  ),
  block(
    'basic-eighth-note',
    'Eighth note',
    'basic',
    '#D9A521',
    [measure([69], 'eighth')],
    'One quick note, half a beat — a whole bar in 1/8.',
    'happy',
    'C',
    { beats: 1, beatType: 8 },
  ),
  block(
    'basic-eighth-notes',
    'Eighth notes',
    'basic',
    '#D9A521',
    [measure(Array(8).fill(60), 'eighth', 2)],
    'Eight quick notes — two for every beat.',
    'happy',
  ),
  block(
    'basic-sixteenth-note',
    'Sixteenth note',
    'basic',
    '#D9A521',
    [measure([69], 'sixteenth')],
    'One tiny note, a quarter of a beat — a whole bar in 1/16.',
    'happy',
    'C',
    { beats: 1, beatType: 16 },
  ),
  block(
    'basic-sixteenth-notes',
    'Sixteenth notes',
    'basic',
    '#D9A521',
    [measure(Array(16).fill(60), 'sixteenth', 4)],
    'Sixteen tiny notes — four for every beat.',
    'happy',
  ),
  block(
    'basic-whole-rest',
    'Whole rest',
    'basic',
    '#D9A521',
    [measure(['rest'], 'whole')],
    'Silence for the whole bar — count to 4 and wait.',
    'mysterious',
  ),
  block(
    'basic-half-rest',
    'Half rest',
    'basic',
    '#D9A521',
    [measure(['rest'], 'half')],
    'A rest that lasts two beats — a whole bar in 2/4.',
    'mysterious',
    'C',
    { beats: 2, beatType: 4 },
  ),
  block(
    'basic-quarter-rest',
    'Quarter rest',
    'basic',
    '#D9A521',
    [measure(['rest'], 'quarter')],
    'A rest that lasts one beat — a whole bar in 1/4.',
    'mysterious',
    'C',
    { beats: 1, beatType: 4 },
  ),
  block(
    'basic-c-major-scale',
    'C major scale',
    'basic',
    '#D9A521',
    [measure([60, 62, 64, 65]), measure([67, 69, 71, 72])],
    'Do, re, mi, fa, sol, la, ti, do — climb the scale one step at a time.',
  ),

  block(
    'whole-notes-four',
    'Four whole notes',
    'melody',
    '#4A90D9',
    [
      measure([60], 'whole'),
      measure([62], 'whole'),
      measure([64], 'whole'),
      measure([65], 'whole'),
    ],
    'Four steady notes — a simple place to begin.',
    'happy',
  ),
  block(
    'quarter-climb',
    'Quarter-note climb',
    'melody',
    '#4A90D9',
    [measure([60, 62, 64, 67])],
    'A bright four-note climb.',
  ),
  block(
    'eighth-bounce',
    'Eighth-note bounce',
    'melody',
    '#4A90D9',
    [measure([60, 64, 62, 65, 64, 67, 65, 69], 'eighth')],
    'A playful, bouncy melody.',
    'happy',
  ),
  block(
    'twinkle-start',
    'Twinkle start',
    'melody',
    '#4A90D9',
    // "Twin-kle twin-kle lit-tle star": the star is a half note, so the second bar is full.
    [measure([60, 60, 67, 67]), measure([69, 69, 67], ['quarter', 'quarter', 'half'])],
    'The familiar opening of a song.',
    'happy',
  ),
  // Chord progressions — curated per mood (mirrors the 3 mood options in the
  // Kids create-score dialog). Happy stays in C major, Sad/Mysterious sit in
  // A minor (C major's relative minor) so every chord is diatonic — no
  // accidentals needed anywhere. See the shared triad table below.
  //
  //   C  (I / III)     C3 E3 G3   [48, 52, 55]
  //   Dm (ii / iv)     D3 F3 A3   [50, 53, 57]
  //   Em (iii / v)     E3 G3 B3   [52, 55, 59]
  //   F  (IV / VI)     F3 A3 C4   [53, 57, 60]
  //   G  (V / VII)     G3 B3 D4   [55, 59, 62]
  //   Am (vi / i)      A3 C4 E4   [57, 60, 64]
  //   B° (vii° / ii°)  B3 D4 F4   [59, 62, 65]
  block(
    'c-major-hold',
    'C major hold',
    'chord',
    '#4E9F5B',
    [measure([[48, 52, 55]], 'whole')],
    'A warm C-major chord that lasts a full bar.',
    'happy',
  ),
  block(
    'four-chord-loop',
    'C · F · G · C',
    'chord',
    '#4E9F5B',
    [
      measure([[48, 52, 55]], 'whole'),
      measure([[53, 57, 60]], 'whole'),
      measure([[55, 59, 62]], 'whole'),
      measure([[48, 52, 55]], 'whole'),
    ],
    'A four-bar chord loop for a complete song.',
    'happy',
  ),
  block(
    'pop-loop',
    'C · G · Am · F',
    'chord',
    '#4E9F5B',
    [
      measure([[48, 52, 55]], 'whole'),
      measure([[55, 59, 62]], 'whole'),
      measure([[57, 60, 64]], 'whole'),
      measure([[53, 57, 60]], 'whole'),
    ],
    "The upbeat 'pop song' progression heard in tons of your favorite tunes.",
    'happy',
  ),
  block(
    'doo-wop-loop',
    'C · Am · F · G',
    'chord',
    '#4E9F5B',
    [
      measure([[48, 52, 55]], 'whole'),
      measure([[57, 60, 64]], 'whole'),
      measure([[53, 57, 60]], 'whole'),
      measure([[55, 59, 62]], 'whole'),
    ],
    'A sweet, swaying loop from classic doo-wop songs.',
    'happy',
  ),
  block(
    'circle-shine-loop',
    'C · Em · F · G',
    'chord',
    '#4E9F5B',
    [
      measure([[48, 52, 55]], 'whole'),
      measure([[52, 55, 59]], 'whole'),
      measure([[53, 57, 60]], 'whole'),
      measure([[55, 59, 62]], 'whole'),
    ],
    'A bright loop with a touch of shimmer.',
    'happy',
  ),
  block(
    'a-minor-hold',
    'A minor hold',
    'chord',
    '#4E9F5B',
    [measure([[57, 60, 64]], 'whole')],
    'A gentle, wistful chord that lasts a full bar.',
    'sad',
    'Am',
  ),
  block(
    'sad-andalusian-loop',
    'Am · G · F · Em',
    'chord',
    '#4E9F5B',
    [
      measure([[57, 60, 64]], 'whole'),
      measure([[55, 59, 62]], 'whole'),
      measure([[53, 57, 60]], 'whole'),
      measure([[52, 55, 59]], 'whole'),
    ],
    'A slow, aching loop that drifts downward.',
    'sad',
    'Am',
  ),
  block(
    'melancholy-walk-loop',
    'Am · Dm · G · C',
    'chord',
    '#4E9F5B',
    [
      measure([[57, 60, 64]], 'whole'),
      measure([[50, 53, 57]], 'whole'),
      measure([[55, 59, 62]], 'whole'),
      measure([[48, 52, 55]], 'whole'),
    ],
    'A heavy-hearted walk through minor chords.',
    'sad',
    'Am',
  ),
  block(
    'falling-rain-loop',
    'Am · F · C · G',
    'chord',
    '#4E9F5B',
    [
      measure([[57, 60, 64]], 'whole'),
      measure([[53, 57, 60]], 'whole'),
      measure([[48, 52, 55]], 'whole'),
      measure([[55, 59, 62]], 'whole'),
    ],
    'A tender, teary loop for a quiet moment.',
    'sad',
    'Am',
  ),
  block(
    'longing-loop',
    'Am · Dm · Am · Em',
    'chord',
    '#4E9F5B',
    [
      measure([[57, 60, 64]], 'whole'),
      measure([[50, 53, 57]], 'whole'),
      measure([[57, 60, 64]], 'whole'),
      measure([[52, 55, 59]], 'whole'),
    ],
    'A soft back-and-forth sigh.',
    'sad',
    'Am',
  ),
  block(
    'diminished-hold',
    'B diminished hold',
    'chord',
    '#4E9F5B',
    [measure([[59, 62, 65]], 'whole')],
    "A tense, unsettled chord — something's about to happen…",
    'mysterious',
    'Am',
  ),
  block(
    'shadow-steps-loop',
    'Am · B° · Am · Em',
    'chord',
    '#4E9F5B',
    [
      measure([[57, 60, 64]], 'whole'),
      measure([[59, 62, 65]], 'whole'),
      measure([[57, 60, 64]], 'whole'),
      measure([[52, 55, 59]], 'whole'),
    ],
    'Creeps forward, then wobbles on an uneasy chord.',
    'mysterious',
    'Am',
  ),
  block(
    'hidden-passage-loop',
    'Am · F · B° · Em',
    'chord',
    '#4E9F5B',
    [
      measure([[57, 60, 64]], 'whole'),
      measure([[53, 57, 60]], 'whole'),
      measure([[59, 62, 65]], 'whole'),
      measure([[52, 55, 59]], 'whole'),
    ],
    'Sneaks through the shadows before fading away.',
    'mysterious',
    'Am',
  ),
  block(
    'foggy-path-loop',
    'Am · G · Am · B°',
    'chord',
    '#4E9F5B',
    [
      measure([[57, 60, 64]], 'whole'),
      measure([[55, 59, 62]], 'whole'),
      measure([[57, 60, 64]], 'whole'),
      measure([[59, 62, 65]], 'whole'),
    ],
    'Ends on a question mark, left hanging in the air.',
    'mysterious',
    'Am',
  ),
  block(
    'distant-echo-loop',
    'Dm · Am · G · B°',
    'chord',
    '#4E9F5B',
    [
      measure([[50, 53, 57]], 'whole'),
      measure([[57, 60, 64]], 'whole'),
      measure([[55, 59, 62]], 'whole'),
      measure([[59, 62, 65]], 'whole'),
    ],
    'Opens in an unfamiliar place and never quite settles.',
    'mysterious',
    'Am',
  ),
  block(
    'steady-beat',
    'Steady beat',
    'rhythm',
    '#E08A24',
    [measure([48, 48, 48, 48])],
    'Four even beats to keep time.',
    'happy',
  ),
  block(
    'clap-clap-rest',
    'Clap, clap, rest',
    'rhythm',
    '#E08A24',
    [measure([48, 48, 'rest', 48])],
    'A simple rhythm with breathing room.',
  ),
  block(
    'big-finish',
    'Big finish',
    'fx',
    '#9B59B6',
    // Both chords in one bar: as two bars of one half note each, both bars were half empty.
    [
      measure(
        [
          [48, 52, 55],
          [48, 52, 55],
        ],
        'half',
      ),
    ],
    'Two strong C-major chords to end the song.',
    'happy',
  ),
  block(
    'soft-ending',
    'Soft ending',
    'fx',
    '#9B59B6',
    [measure([67, 65], 'half'), measure([60], 'whole')],
    'A gentle two-step down to a quiet close.',
    'sad',
  ),
  block(
    'sparkle-run',
    'Sparkle run',
    'fx',
    '#9B59B6',
    [measure([60, 62, 64, 65, 67, 69, 71, 72], 'eighth', 4)],
    'A quick, sparkly run up the scale.',
    'happy',
  ),
  block(
    'rising-tension',
    'Rising tension',
    'fx',
    '#9B59B6',
    [measure([57, 60, 64, 69], 'quarter')],
    'A rising, suspenseful build-up.',
    'mysterious',
  ),

  // Repeat markers — structural blocks with no musical content of their own.
  // Dropping one toggles a repeat barline on the measure right next to it.
  {
    id: 'repeat-start',
    title: 'Start repeat',
    category: 'special',
    color: '#3A3F44',
    measures: [],
    description: 'Marks where a repeated section begins.',
    mood: 'happy',
    key: 'C',
    timeSignature: '4/4',
    difficulty: 1,
    isRepeatMarker: 'start',
  },
  {
    id: 'repeat-end',
    title: 'End repeat',
    category: 'special',
    color: '#3A3F44',
    measures: [],
    description: 'Marks where a repeated section ends and loops back.',
    mood: 'happy',
    key: 'C',
    timeSignature: '4/4',
    difficulty: 1,
    isRepeatMarker: 'end',
  },
  block(
    'grand-pause',
    'Grand pause',
    'special',
    '#3A3F44',
    [measure(['rest'], 'whole')],
    'Everyone stops together — a dramatic full-bar silence.',
    'mysterious',
  ),
];
