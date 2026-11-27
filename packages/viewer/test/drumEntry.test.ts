import {
  Articulation,
  Clef,
  Duration,
  InstrumentPreset,
  Measure,
  Note,
  NoteSet,
  NoteheadShape,
  PRESET_INSTRUMENTS,
  Part,
  Score,
  Staff,
  StemDirection,
  kitPieceForKey,
  percussionMapFor,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { NoteSelection } from '../src/hooks/types';
import {
  addDrumToChord,
  drumForPad,
  enterDrum,
  insertDrum,
  kitPieceAtPosition,
  kitPiecesForPart,
  overwriteDrum,
  stepDrum,
  strikeDrum,
} from '../src/utils/drumEntry';

const wholeRest = () => new NoteSet([new Note(Duration.Whole, undefined, true)]);

function drumScore(preset = InstrumentPreset.Drums, bars = 2): Score {
  const inst = PRESET_INSTRUMENTS[preset];
  return new Score('t', 'c', { fifths: 0 }, [
    new Part(
      'Drums',
      [
        new Staff(
          Clef.Percussion,
          Array.from({ length: bars }, () => new Measure([[wholeRest()]])),
          inst.lineCount,
        ),
      ],
      '',
      inst,
    ).withPercussionMap(percussionMapFor(inst)),
  ]);
}

const at = (measureIndex: number, noteIndex: number, voiceIndex = 0): NoteSelection => ({
  partIndex: 0,
  staffIndex: 0,
  measureIndex,
  noteIndex,
  voiceIndex,
});

/** A voice of a bar as "gm,gm:duration" per hit and "r:duration" per rest. */
function voice(score: Score, measureIndex: number, voiceIndex: number): string[] {
  const v = score.parts[0].staves[0].measures[measureIndex].voices[voiceIndex] ?? [];
  return v.map((ns) =>
    ns.isRest ? `r:${ns.duration}` : `${ns.notes.map((n) => n.unpitched).join(',')}:${ns.duration}`,
  );
}

/**
 * Types a sequence of keys the way the editor does: a letter enters at the cursor, ⇧ and a
 * letter adds to the note just entered.
 */
function type(keys: string[], duration = Duration.Eighth, preset = InstrumentPreset.Drums) {
  let score = drumScore(preset);
  const pieces = kitPiecesForPart(score, 0)!;
  let cursor = at(0, 0);
  let entered: NoteSelection | undefined;

  for (const key of keys) {
    const shifted = key.startsWith('⇧');
    const piece = kitPieceForKey(pieces, shifted ? key.slice(1) : key)!;

    if (shifted && entered) {
      const added = addDrumToChord(score, entered, piece, pieces)!;
      score = added.score;
      entered = added.entered;
    } else {
      const result = enterDrum(score, cursor, piece, pieces, duration, 0);
      score = result.score;
      cursor = result.cursor;
      entered = result.entered;
    }
  }
  return { score, cursor, entered: entered!, pieces };
}

describe('drum entry', () => {
  it('writes a hand drum in the hands’ voice, with its line, head and drum', () => {
    const { score, cursor } = type(['a']);
    const hit = score.parts[0].staves[0].measures[0].voices[0][0].notes[0];

    expect(hit.unpitched).toBe(42);
    expect(hit.notehead).toBe(NoteheadShape.Cross);
    expect(hit.pitch?.midiNumber).toBe(79);
    expect(voice(score, 0, 0)[0]).toBe('42:eighth');
    expect(cursor).toMatchObject({ measureIndex: 0, noteIndex: 1, voiceIndex: 0 });
  });

  it('writes the bass drum in the feet’s voice, and walks the cursor on in the hands’', () => {
    const { score, cursor, entered } = type(['b']);

    expect(voice(score, 0, 1)[0]).toBe('36:eighth');
    expect(voice(score, 0, 0)[0]).toBe('r:eighth');
    expect(cursor).toMatchObject({ noteIndex: 1, voiceIndex: 0 });
    // What ⇧ and ↑/↓ act on next is the bass drum, in its own voice.
    expect(entered).toMatchObject({ noteIndex: 0, voiceIndex: 1 });
  });

  it('types a rock beat: hi-hat eighths, bass drum on 1 and 3, snare on 2 and 4', () => {
    const { score } = type(['a', '⇧b', 'a', 'a', '⇧d', 'a', 'a', '⇧b', 'a', 'a', '⇧d', 'a']);

    expect(voice(score, 0, 0)).toEqual([
      '42:eighth',
      '42:eighth',
      '42,38:eighth',
      '42:eighth',
      '42:eighth',
      '42:eighth',
      '42,38:eighth',
      '42:eighth',
    ]);
    // The feet: a bass drum under the first and fifth hi-hat, rests between.
    const feet = voice(score, 0, 1);
    expect(feet.filter((s) => !s.startsWith('r:'))).toEqual(['36:eighth', '36:eighth']);
    const bar = score.parts[0].staves[0].measures[0];
    const onsets = bar.voices[1]
      .map((ns, i) => (ns.isRest ? -1 : bar.getNoteOffset(1, i)))
      .filter((o) => o >= 0);
    expect(onsets).toEqual([0, 2]);
  });

  it('alternates feet and hands, each on its own beat', () => {
    const { score, cursor } = type(['b', 'a', 'b', 'a']);
    const bar = score.parts[0].staves[0].measures[0];
    const hitsAt = (v: number) =>
      bar.voices[v]
        .map((ns, i) => (ns.isRest ? '' : `${ns.notes[0].unpitched}@${bar.getNoteOffset(v, i)}`))
        .filter(Boolean);

    expect(hitsAt(0)).toEqual(['42@0.5', '42@1.5']);
    expect(hitsAt(1)).toEqual(['36@0', '36@1']);
    expect(bar.getNoteOffset(0, cursor.noteIndex)).toBe(2);
    // Both voices still add up to the bar.
    expect(bar.getTotalDuration(0)).toBeCloseTo(4);
    expect(bar.getTotalDuration(1)).toBeCloseTo(4);
  });

  it('spells the feet’s rests against the beat', () => {
    const { score } = type(['a', '⇧b', 'a', 'a', 'a', 'a', '⇧b']);
    const feet = score.parts[0].staves[0].measures[0].voices[1].map(
      (ns) => `${ns.isRest ? 'r' : ns.notes[0].unpitched}:${ns.duration}${ns.dotCount ? '.' : ''}`,
    );
    // Bass drum on 1 and 3: no dotted rest across beat 2, no crotchet rest across beat 4.
    expect(feet).toEqual([
      '36:eighth',
      'r:eighth',
      'r:quarter',
      '36:eighth',
      'r:eighth',
      'r:quarter',
    ]);
  });

  it('turns hands’ stems up and feet’s down, even when the other voice rests', () => {
    const { score } = type(['d', 'g', 'b']);
    const bar = score.parts[0].staves[0].measures[0];
    expect(bar.voices[0][0].notes[0].stemDirection).toBe(StemDirection.Up); // snare
    expect(bar.voices[0][1].notes[0].stemDirection).toBe(StemDirection.Up); // tom
    expect(bar.voices[1].find((ns) => !ns.isRest)?.notes[0].stemDirection).toBe(StemDirection.Down); // bass drum
  });

  it('leaves a single-line instrument’s stems to the staff', () => {
    const { score } = type(['d'], Duration.Quarter, InstrumentPreset.SnareDrum);
    expect(
      score.parts[0].staves[0].measures[0].voices[0][0].notes[0].stemDirection,
    ).toBeUndefined();
  });

  it('stacks the hi-hat pedal onto the bass drum in the feet’s voice', () => {
    const { score, pieces, entered } = type(['b']);
    const pedal = pieces.find((p) => p.unpitched === 44)!;
    const added = addDrumToChord(score, entered, pedal, pieces)!;

    expect(voice(added.score, 0, 1)[0]).toBe('36,44:eighth');
  });

  it('does not add the same drum twice', () => {
    const { score } = type(['a', '⇧a']);
    expect(voice(score, 0, 0)[0]).toBe('42:eighth');
  });

  it('cuts a feet hit at the barline rather than tying it into the next bar', () => {
    let score = drumScore();
    const pieces = kitPiecesForPart(score, 0)!;
    const kick = kitPieceForKey(pieces, 'b')!;
    // The cursor on the last quarter of the bar, entering a half note.
    const hands = enterDrum(
      score,
      at(0, 0),
      kitPieceForKey(pieces, 'a')!,
      pieces,
      Duration.Half,
      0,
    );
    score = enterDrum(
      hands.score,
      hands.cursor,
      kitPieceForKey(pieces, 'a')!,
      pieces,
      Duration.Quarter,
      0,
    ).score;
    const result = enterDrum(score, at(0, 2), kick, pieces, Duration.Half, 0);

    const feet = voice(result.score, 0, 1);
    expect(feet[feet.length - 1]).toBe('36:quarter');
    expect(voice(result.score, 1, 1)).toEqual([]);
  });
});

describe('stepping through the kit with ↑/↓', () => {
  const pieces = kitPiecesForPart(drumScore(), 0)!;
  const hitOn = (key: string) => type([key]).score.parts[0].staves[0].measures[0].voices[0][0];

  it('turns a snare into a cross-stick: same space, a cross', () => {
    const moved = stepDrum(hitOn('d'), pieces, 'up')!;
    expect(moved.notes[0].unpitched).toBe(37);
    expect(moved.notes[0].notehead).toBe(NoteheadShape.Cross);
    expect(moved.notes[0].pitch?.midiNumber).toBe(72);
  });

  it('opens the hi-hat with an o, and closes it again', () => {
    const open = stepDrum(hitOn('a'), pieces, 'up')!;
    expect(open.notes[0].unpitched).toBe(46);
    expect(open.notes[0].articulations).toContain(Articulation.Open);

    const closed = stepDrum(open, pieces, 'down')!;
    expect(closed.notes[0].unpitched).toBe(42);
    expect(closed.notes[0].articulations).not.toContain(Articulation.Open);
  });

  it('keeps an accent through the step', () => {
    const accented = hitOn('d').withNotes([
      hitOn('d').notes[0].withArticulations([Articulation.Accent]),
    ]);
    const moved = stepDrum(accented, pieces, 'up')!;
    expect(moved.notes[0].articulations).toEqual([Articulation.Accent]);
  });

  it('stops at the top of the kit', () => {
    expect(stepDrum(hitOn('c'), pieces, 'up')).toBeUndefined();
  });
});

describe('single-line instruments', () => {
  it('enters the instrument whatever the letter, in the cursor’s own voice', () => {
    const { score, cursor } = type(['g', 'b'], Duration.Quarter, InstrumentPreset.Triangle);

    expect(voice(score, 0, 0).slice(0, 2)).toEqual(['81:quarter', '81:quarter']);
    expect(score.parts[0].staves[0].measures[0].voices[1]).toBeUndefined();
    expect(cursor).toMatchObject({ noteIndex: 2, voiceIndex: 0 });
  });

  it('is not a drum part when the instrument is pitched', () => {
    const xylophone = new Score('t', 'c', { fifths: 0 }, [
      new Part(
        'X',
        [new Staff(Clef.Treble, [new Measure([[wholeRest()]])])],
        '',
        PRESET_INSTRUMENTS[InstrumentPreset.Xylophone],
      ),
    ]);
    expect(kitPiecesForPart(xylophone, 0)).toBeUndefined();
  });
});

describe('retyping and inserting', () => {
  const hitsAt = (score: Score, v: number) => {
    const bar = score.parts[0].staves[0].measures[0];
    return (bar.voices[v] ?? [])
      .map((ns, i) =>
        ns.isRest ? '' : `${ns.notes.map((n) => n.unpitched).join('+')}@${bar.getNoteOffset(v, i)}`,
      )
      .filter(Boolean);
  };

  it('retypes a hand note as a hand drum in place', () => {
    const { score, pieces } = type(['a', 'a', 'a', 'a']);
    const snare = kitPieceForKey(pieces, 'd')!;
    const result = overwriteDrum(score, at(0, 1), snare, pieces);

    expect(hitsAt(result.score, 0)).toEqual(['42@0', '38@0.5', '42@1', '42@1.5']);
    expect(result.cursor).toMatchObject({ noteIndex: 2, voiceIndex: 0 });
  });

  it('retypes a hi-hat as a bass drum: a rest above, the bass drum below, same rhythm', () => {
    const { score, pieces } = type(['a', 'a', 'a', 'a']);
    const kick = kitPieceForKey(pieces, 'b')!;
    const result = overwriteDrum(score, at(0, 1), kick, pieces);

    expect(hitsAt(result.score, 0)).toEqual(['42@0', '42@1', '42@1.5']);
    expect(hitsAt(result.score, 1)).toEqual(['36@0.5']);
    expect(result.entered).toMatchObject({ voiceIndex: 1 });
    const bar = result.score.parts[0].staves[0].measures[0];
    expect(bar.getTotalDuration(0)).toBeCloseTo(4);
    expect(bar.getTotalDuration(1)).toBeCloseTo(4);
  });

  it('inserts a bass drum by pushing both voices along together', () => {
    const { score, pieces } = type(['a', '⇧b', 'a', 'a', 'a']);
    const kick = kitPieceForKey(pieces, 'b')!;
    const result = insertDrum(score, at(0, 1), kick, pieces, Duration.Eighth, 0);

    // The hi-hats after the cursor moved on an eighth; so did nothing in the feet, which only
    // had the first bass drum, and the new one lands at the cursor's beat.
    expect(hitsAt(result.score, 0)).toEqual(['42@0', '42@1', '42@1.5', '42@2']);
    expect(hitsAt(result.score, 1)).toEqual(['36@0', '36@0.5']);
  });

  it('inserts a hand drum into the hands’ voice', () => {
    const { score, pieces } = type(['a', 'a']);
    const snare = kitPieceForKey(pieces, 'd')!;
    const result = insertDrum(score, at(0, 1), snare, pieces, Duration.Eighth, 0);

    expect(hitsAt(result.score, 0)).toEqual(['42@0', '38@0.5', '42@1']);
  });
});

describe('drum pads', () => {
  const kit = kitPiecesForPart(drumScore(), 0)!;

  it('enters the drum a pad names', () => {
    expect(drumForPad(kit, 42)?.unpitched).toBe(42);
    expect(drumForPad(kit, 53)?.unpitched).toBe(53); // ride bell
  });

  it('folds the second bass drum and extra cymbals onto the kit’s own', () => {
    expect(drumForPad(kit, 35)?.unpitched).toBe(36);
    expect(drumForPad(kit, 40)?.unpitched).toBe(40); // the rimshot, a piece of its own
    expect(drumForPad(kit, 57)?.unpitched).toBe(49);
    expect(drumForPad(kit, 59)?.unpitched).toBe(51);
  });

  it('ignores a pad the kit has nothing for', () => {
    expect(drumForPad(kit, 39)).toBeUndefined(); // hand clap
  });

  it('enters a single-line instrument from any pad', () => {
    const triangle = kitPiecesForPart(drumScore(InstrumentPreset.Triangle), 0)!;
    expect(drumForPad(triangle, 38)?.unpitched).toBe(81);
  });
});

describe('one stroke, from any source', () => {
  /** Replays pads the way the MIDI handler does: pads struck together join the last beat. */
  function playPads(beats: number[][], insertMode = false) {
    let score = drumScore();
    const pieces = kitPiecesForPart(score, 0)!;
    let cursor = at(0, 0);
    let entered: NoteSelection | null = null;

    for (const beat of beats) {
      beat.forEach((midi, i) => {
        const piece = drumForPad(pieces, midi);
        if (!piece) return;
        const together = i > 0 && entered;
        const result = strikeDrum(score, cursor, piece, pieces, {
          chordTarget: together ? entered : null,
          duration: Duration.Eighth,
          dotCount: 0,
          insertMode,
          tieOverBarline: true,
        })!;
        score = result.score;
        cursor = result.cursor;
        entered = result.entered;
      });
    }
    return score;
  }

  it('plays a groove in from pads, struck together where they land together', () => {
    const score = playPads([[42, 36], [42], [42, 38], [42], [42, 35], [42], [42, 40], [46]]);

    expect(voice(score, 0, 0)).toEqual([
      '42:eighth',
      '42:eighth',
      '42,38:eighth',
      '42:eighth',
      '42:eighth',
      '42:eighth',
      '42,40:eighth', // the rimshot pad
      '46:eighth',
    ]);
    const feet = voice(score, 0, 1).filter((s) => !s.startsWith('r:'));
    expect(feet).toEqual(['36:eighth', '36:eighth']); // the second bass drum pad too
  });

  it('skips a pad the kit has nothing for, without moving the cursor', () => {
    const score = playPads([[42], [39], [42]]);
    expect(voice(score, 0, 0).slice(0, 2)).toEqual(['42:eighth', '42:eighth']);
  });
});

describe('two-line instruments', () => {
  it('types high and low wood blocks onto their own lines', () => {
    const { score } = type(['c', 'a', 'a', 'c'], Duration.Quarter, InstrumentPreset.WoodBlock);
    const notes = score.parts[0].staves[0].measures[0].voices[0].map((ns) => ns.notes[0]);

    expect(score.parts[0].staves[0].lineCount).toBe(2);
    expect(notes.map((n) => n.unpitched)).toEqual([76, 77, 77, 76]);
    expect(notes.map((n) => n.pitch?.midiNumber)).toEqual([72, 69, 69, 72]);
  });

  it('enters the block on the line clicked', () => {
    const blocks = kitPiecesForPart(drumScore(InstrumentPreset.WoodBlock), 0)!;
    expect(kitPieceAtPosition(blocks, 72)?.unpitched).toBe(76);
    expect(kitPieceAtPosition(blocks, 69)?.unpitched).toBe(77);
    expect(kitPieceAtPosition(blocks, 74)?.unpitched).toBe(76); // above the staff: nearest
  });

  it('plays each block from its own pad', () => {
    const blocks = kitPiecesForPart(drumScore(InstrumentPreset.WoodBlock), 0)!;
    expect(drumForPad(blocks, 76)?.unpitched).toBe(76);
    expect(drumForPad(blocks, 77)?.unpitched).toBe(77);
    expect(drumForPad(blocks, 38)?.unpitched).toBeDefined(); // any other pad: the instrument
  });
});
