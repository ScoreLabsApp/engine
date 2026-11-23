import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { Duration } from '../../models/types';
import shortBarJson from '../utils/__fixtures__/shortBarScore.json';
import { commitPenSymbols, locateBar, nearStaff, scratchOut, symbolDuration } from './penCommit';
import type { PenNote, PenRest, PenSymbol } from './recognize';

/** Two bars of 4/4 in G major on a treble staff: an empty bar, then four quarter-note Cs. */
function makeScore(): Score {
  const json = structuredClone(shortBarJson) as Record<string, unknown> & {
    keySignature: { fifths: number };
    parts: { staves: { clef: string; measures: { voices: unknown[] }[] }[] }[];
  };
  json.keySignature = { fifths: 1 };
  const staff = json.parts[0].staves[0];
  staff.clef = 'treble';
  staff.measures[1].voices = staff.measures[0].voices;
  staff.measures[0].voices = [[{ notes: [{ duration: 'whole', isRest: true }] }]];
  return Score.fromJSON(json as never);
}

const note = (headX: number, positions: number[], extra: Partial<PenNote> = {}): PenNote => ({
  kind: 'note',
  x: headX - 5,
  headX,
  positions,
  filled: true,
  stem: true,
  flags: 0,
  dots: 0,
  ...extra,
});

const rest = (headX: number, value: PenRest['value']): PenRest => ({
  kind: 'rest',
  x: headX - 5,
  headX,
  value,
  dots: 0,
});

function barOf(score: Score, measureIndex: number) {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);

  for (const system of layout.pages[0].systemLayouts) {
    for (const staff of system.staffLayouts) {
      const m = staff.measureLayouts.find((ml) => ml.measureIndex === measureIndex);

      if (m) {
        const bar = locateBar(layout, 0, m.x + m.width / 2, staff.y);
        if (bar) return bar;
      }
    }
  }
  throw new Error('bar not laid out');
}

const voice = (score: Score, m: number) => score.parts[0].staves[0].measures[m].voices[0];

describe('symbolDuration', () => {
  it('reads hollow, filled, stems and flags the way they are written', () => {
    const hollow = (stem: boolean): PenSymbol => ({ ...note(0, [0]), filled: false, stem });
    expect(symbolDuration(hollow(false)).duration).toBe(Duration.Whole);
    expect(symbolDuration(hollow(true)).duration).toBe(Duration.Half);
    expect(symbolDuration(note(0, [0], { stem: false })).duration).toBe(Duration.Quarter);
    expect(symbolDuration(note(0, [0], { flags: 2 })).duration).toBe(Duration.Sixteenth);
    expect(symbolDuration(rest(0, 'eighth')).duration).toBe(Duration.Eighth);
  });
});

describe('commitPenSymbols', () => {
  it('writes notes into an empty bar, in the key, and fills the rest with silence', () => {
    const score = makeScore();
    const bar = barOf(score, 0);
    const left = bar.measure.x + 10;
    // Middle line is B; one step down is A; the top line is F, which G major makes F sharp.
    const result = commitPenSymbols(score, bar, 0, [
      note(left, [0]),
      note(left + 30, [-1], { dots: 1 }),
      note(left + 60, [4], { flags: 1 }),
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const v = voice(result.score, 0);
    expect(v[0].notes[0].pitch?.midiNumber).toBe(71); // B4
    expect(v[1].notes[0].pitch?.midiNumber).toBe(69); // A4
    expect(v[1].dotCount).toBe(1);
    expect(v[2].notes[0].pitch?.midiNumber).toBe(78); // F#5
    expect(v[2].duration).toBe(Duration.Eighth);
    expect(v.slice(3).every((ns) => ns.isRest)).toBe(true);
    expect(
      result.score.parts[0].staves[0].measures[0].getTotalDuration(
        0,
        result.score.getTimeSignatureAt(0),
      ),
    ).toBe(4);
    expect(result.cursor).toMatchObject({ measureIndex: 0, noteIndex: 3 });
    expect(result).toMatchObject({ notes: 3, rests: 0, chords: 0 });
  });

  it('writes a chord when heads share a stem', () => {
    const score = makeScore();
    const bar = barOf(score, 0);
    const result = commitPenSymbols(score, bar, 0, [note(bar.measure.x + 10, [-5, -3, 0])]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(voice(result.score, 0)[0].notes.map((n) => n.pitch?.midiNumber)).toEqual([62, 66, 71]);
    expect(result.chords).toBe(1);
  });

  it('overwrites the note the ink was written on', () => {
    const score = makeScore();
    const bar = barOf(score, 1);
    const third = bar.measure.noteLayouts.find((nl) => nl.noteIndex === 2)!;
    const result = commitPenSymbols(score, bar, 0, [rest(third.x, 'quarter')]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(voice(result.score, 1).map((ns) => ns.isRest)).toEqual([false, false, true, false]);
  });

  it('replaces a note with the two eighths written on it', () => {
    const score = makeScore();
    const bar = barOf(score, 1);
    const second = bar.measure.noteLayouts.find((nl) => nl.noteIndex === 1)!;
    const result = commitPenSymbols(score, bar, 0, [
      note(second.x + 2, [2], { flags: 1 }),
      note(second.x + 14, [3], { flags: 1 }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const v = voice(result.score, 1);
    expect(v.map((ns) => ns.duration)).toEqual([
      Duration.Quarter,
      Duration.Eighth,
      Duration.Eighth,
      Duration.Quarter,
      Duration.Quarter,
    ]);
    expect(v.every((ns) => !ns.isRest)).toBe(true);
  });

  it('adds a note written after the last one into the rest, without replacing it', () => {
    const score = makeScore();
    let bar = barOf(score, 0);
    const first = commitPenSymbols(score, bar, 0, [note(bar.measure.x + 10, [0])]);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // Re-laid out: the note just written and the rests after it.
    bar = barOf(first.score, 0);
    const written = bar.measure.noteLayouts.find((nl) => nl.noteIndex === 0)!;
    const restAfter = bar.measure.noteLayouts.find((nl) => nl.noteIndex === 1)!;
    // Nearer the note than the rest, but clear of its head.
    const x = written.x + bar.frame.space * 2;
    expect(Math.abs(x - written.x)).toBeLessThan(Math.abs(x - restAfter.x));

    const second = commitPenSymbols(first.score, bar, 0, [note(x, [2])]);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const v = voice(second.score, 0);
    expect(v[0].notes[0].pitch?.midiNumber).toBe(71); // B4 kept
    expect(v[1].notes[0].pitch?.midiNumber).toBe(74); // D5 added after it
    expect(v.slice(2).every((ns) => ns.isRest)).toBe(true);
  });

  it('writes what fits in the bar and leaves out the rest', () => {
    const score = makeScore();
    const bar = barOf(score, 0);
    const hollow: PenNote = { ...note(bar.measure.x + 10, [0]), filled: false, stem: false };
    const result = commitPenSymbols(score, bar, 0, [hollow, note(bar.measure.x + 40, [0])]);
    expect(result).toMatchObject({ ok: true, notes: 1, dropped: 1 });
    if (!result.ok) return;
    const v = voice(result.score, 0);
    expect(v).toHaveLength(1);
    expect(v[0].duration).toBe(Duration.Whole);
    expect(voice(result.score, 1).every((ns) => !ns.isRest)).toBe(true); // next bar untouched
  });

  it('writes nothing when not even the first symbol fits', () => {
    const score = makeScore();
    const bar = barOf(score, 1);
    const last = bar.measure.noteLayouts.find((nl) => nl.noteIndex === 3)!;
    const half: PenNote = { ...note(last.x, [0]), filled: false };
    expect(commitPenSymbols(score, bar, 0, [half])).toEqual({ ok: false, reason: 'overflow' });
  });

  it('writes accidentals, and keeps them to the end of the bar', () => {
    const score = makeScore();
    const bar = barOf(score, 0);
    const left = bar.measure.x + 10;
    const result = commitPenSymbols(score, bar, 0, [
      note(left, [0], { accidentals: [{ position: 0, sign: 'flat' }] }),
      note(left + 30, [0]),
      // The top line is F sharp in G major; a natural makes it F.
      note(left + 60, [4], { accidentals: [{ position: 4, sign: 'natural' }] }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const v = voice(result.score, 0);
    expect(v[0].notes[0].pitch?.midiNumber).toBe(70); // B flat
    expect(v[0].notes[0].accidental).toBe('flat');
    expect(v[1].notes[0].pitch?.midiNumber).toBe(70); // still B flat, no sign
    expect(v[1].notes[0].accidental).toBeUndefined();
    expect(v[2].notes[0].pitch?.midiNumber).toBe(77); // F natural
  });

  it('ties two notes already on the page', () => {
    const score = makeScore();
    const bar = barOf(score, 1);
    const [a, b] = bar.measure.noteLayouts.filter((nl) => nl.noteIndex <= 1);
    const result = commitPenSymbols(score, bar, 0, [], [{ x1: a.x + 4, x2: b.x - 4, y: a.y }]);
    expect(result).toMatchObject({ ok: true, ties: 1, cursor: null });
    if (!result.ok) return;
    const v = voice(result.score, 1);
    expect(v[0].notes[0].tie).toBe(true);
    expect(v[1].notes[0].tie).toBeFalsy();
  });

  it('ties notes written in the same ink', () => {
    const score = makeScore();
    const bar = barOf(score, 0);
    const left = bar.measure.x + 10;
    const result = commitPenSymbols(
      score,
      bar,
      0,
      [note(left, [0]), note(left + 40, [0])],
      [{ x1: left + 4, x2: left + 36, y: 0 }],
    );
    expect(result).toMatchObject({ ok: true, ties: 1, notes: 2 });
    if (!result.ok) return;
    expect(voice(result.score, 0)[0].notes[0].tie).toBe(true);
  });

  it('reads an arc between notes of different pitches as a slur', () => {
    const score = makeScore();
    const bar = barOf(score, 0);
    const left = bar.measure.x + 10;
    const result = commitPenSymbols(
      score,
      bar,
      0,
      [note(left, [0]), note(left + 40, [2])],
      [{ x1: left + 4, x2: left + 36, y: 0 }],
    );
    expect(result).toMatchObject({ ok: true, ties: 1 });
    if (!result.ok) return;
    const v = voice(result.score, 0);
    expect(v[0].notes[0].tie).toBeFalsy();
    expect(v[0].slurs).toMatchObject([{ placement: 'start' }]);
    expect(v[1].slurs).toMatchObject([{ placement: 'stop', number: v[0].slurs[0].number }]);
  });

  it('slurs across several notes already on the page', () => {
    const score = makeScore();
    const bar = barOf(score, 1);
    const xs = bar.measure.noteLayouts.map((nl) => nl.x);
    const result = commitPenSymbols(score, bar, 0, [], [{ x1: xs[0] + 3, x2: xs[3] - 3, y: 0 }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const v = voice(result.score, 1);
    expect(v[0].slurs).toMatchObject([{ placement: 'start' }]);
    expect(v[3].slurs).toMatchObject([{ placement: 'stop' }]);
  });

  it('puts a dynamic, a hairpin and an articulation on the notes they were written by', () => {
    const score = makeScore();
    const bar = barOf(score, 1);
    const xs = bar.measure.noteLayouts.map((nl) => nl.x);
    const y = bar.staff.y;
    const result = commitPenSymbols(
      score,
      bar,
      0,
      [],
      [],
      [
        { kind: 'dynamic', value: 'mf', others: [], x1: xs[0] - 6, x2: xs[0] + 8, y: y + 50 },
        { kind: 'hairpin', type: 'crescendo', x1: xs[1], x2: xs[3], y: y + 50 },
        { kind: 'articulation', articulation: 'staccato', x: xs[2] + 1, y: y - 20 },
      ],
    );
    expect(result).toMatchObject({ ok: true, marks: 3 });
    if (!result.ok) return;
    const v = voice(result.score, 1);
    expect(v[0].dynamic).toBe('mf');
    expect(v[1].hairpin).toMatchObject({ type: 'crescendo', placement: 'start' });
    expect(v[3].hairpin).toMatchObject({ type: 'crescendo', placement: 'stop' });
    expect(v[2].notes[0].articulations).toEqual(['staccato']);
  });

  it('writes notes under a 3 as a triplet in the time of two', () => {
    const score = makeScore();
    const bar = barOf(score, 0);
    const left = bar.measure.x + 10;
    const eighth = (x: number) => note(x, [0], { flags: 1 });
    const result = commitPenSymbols(
      score,
      bar,
      0,
      [eighth(left), eighth(left + 15), eighth(left + 30)],
      [],
      [{ kind: 'tuplet', actual: 3, bracket: false, x1: left + 12, x2: left + 20, y: 100 }],
    );
    expect(result).toMatchObject({ ok: true, notes: 3, marks: 1 });
    if (!result.ok) return;
    const v = voice(result.score, 0);
    expect(v.slice(0, 3).map((ns) => ns.tuplet?.type)).toEqual(['start', 'middle', 'stop']);
    expect(v[0].tuplet).toMatchObject({ actual: 3, normal: 2 });
    expect(v.slice(0, 3).every((ns) => ns.duration === Duration.Eighth)).toBe(true);
    // The triplet takes one beat: three beats of silence follow.
    const m = result.score.parts[0].staves[0].measures[0];
    expect(m.getTotalDuration(0, result.score.getTimeSignatureAt(0))).toBeCloseTo(4);
    expect(m.getNoteOffset(0, 3)).toBeCloseTo(1);
  });

  it('makes notes already on the page into a triplet, filling the time they give up', () => {
    const score = makeScore();
    const bar = barOf(score, 1);
    const xs = bar.measure.noteLayouts.map((nl) => nl.x);
    const result = commitPenSymbols(
      score,
      bar,
      0,
      [],
      [],
      [{ kind: 'tuplet', actual: 3, bracket: false, x1: xs[1] - 3, x2: xs[1] + 3, y: 100 }],
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const v = voice(result.score, 1);
    expect(v.slice(0, 3).map((ns) => ns.tuplet?.type)).toEqual(['start', 'middle', 'stop']);
    expect(v[3].isRest).toBe(true); // the beat three quarters in the time of two give back
    expect(v[4].isRest).toBe(false);
    const m = result.score.parts[0].staves[0].measures[1];
    expect(m.getTotalDuration(0, result.score.getTimeSignatureAt(1))).toBeCloseTo(4);
  });

  it('writes nothing when a mark is near no note', () => {
    const score = makeScore();
    const bar = barOf(score, 0);
    const result = commitPenSymbols(
      score,
      bar,
      0,
      [],
      [],
      [{ kind: 'articulation', articulation: 'accent', x: bar.measure.x + 5, y: 0 }],
    );
    expect(result).toEqual({ ok: false, reason: 'no-target' });
  });
});

describe('scratchOut', () => {
  it('silences the notes under the scratch and leaves the others', () => {
    const score = makeScore();
    const bar = barOf(score, 1);
    const [a, b] = bar.measure.noteLayouts.filter((nl) => nl.noteIndex <= 1);
    const box = {
      minX: Math.min(a.x, b.x) - 5,
      maxX: Math.max(a.x, b.x) + 5,
      minY: a.y - 10,
      maxY: a.y + 10,
    };
    const result = scratchOut(score, bar, 0, box);
    expect(result?.count).toBe(2);
    expect(voice(result!.score, 1).map((ns) => ns.isRest)).toEqual([true, true, false, false]);
  });

  it('reports a scratch over empty space as nothing done', () => {
    const score = makeScore();
    const bar = barOf(score, 1);
    const box = { minX: 0, maxX: 1, minY: 0, maxY: 1 };
    expect(scratchOut(score, bar, 0, box)).toBeNull();
  });

  it('collapses a bar back to a single whole-bar rest when every note is scratched out', () => {
    const score = makeScore();
    const bar = barOf(score, 1);
    const xs = bar.measure.noteLayouts.map((nl) => nl.x);
    const ys = bar.measure.noteLayouts.map((nl) => nl.y);
    const box = {
      minX: Math.min(...xs) - 5,
      maxX: Math.max(...xs) + 5,
      minY: Math.min(...ys) - 10,
      maxY: Math.max(...ys) + 10,
    };
    const result = scratchOut(score, bar, 0, box);
    expect(result?.count).toBe(4);
    const v = voice(result!.score, 1);
    expect(v).toHaveLength(1);
    expect(v[0].isRest).toBe(true);
    expect(v[0].duration).toBe(Duration.Whole);
  });
});

describe('spatial beat placement and preview pitches', () => {
  it('auto-inserts leading rests when writing past beat 1 in an empty bar', () => {
    const score = makeScore();
    const bar = barOf(score, 0);
    // Write a quarter note ~60% across the empty 4/4 bar -> beat 3 (2 beats of leading rest).
    const beat3X = bar.measure.x + bar.frame.space + (bar.measure.width - bar.frame.space) * 0.6;
    const result = commitPenSymbols(score, bar, 0, [note(beat3X, [0])]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const v = voice(result.score, 0);
    expect(v[0].isRest).toBe(true);
    expect(v[0].duration).toBe(Duration.Half);
    expect(v[1].isRest).toBe(false);
    expect(v[1].notes[0].pitch?.midiNumber).toBe(71); // B4
    expect(result.previewPitches.map((p) => p.midiNumber)).toEqual([71]);
    expect(result.partIndex).toBe(0);
    expect(result.measureIndex).toBe(0);
  });

  it('keeps a whole note on beat 1 even when drawn in the middle of an empty bar', () => {
    const score = makeScore();
    const bar = barOf(score, 0);
    const midX = bar.measure.x + bar.measure.width * 0.55;
    const result = commitPenSymbols(score, bar, 0, [
      note(midX, [0], { filled: false, stem: false }),
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const v = voice(result.score, 0);
    expect(v).toHaveLength(1);
    expect(v[0].isRest).toBe(false);
    expect(v[0].duration).toBe(Duration.Whole);
  });
});

describe('nearStaff', () => {
  it('takes strokes on or near a staff and ignores ones far from all of them', () => {
    const score = makeScore();
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const staff = layout.pages[0].systemLayouts[0].staffLayouts[0];
    const space = staff.staffLineSpacing;
    const m = staff.measureLayouts[0];
    const x = m.x + m.width / 2;

    expect(nearStaff(layout, 0, x, staff.y, 7)).toBe(true);
    // A stem started well above the staff still counts.
    expect(nearStaff(layout, 0, x, staff.y - 2 * space - 6 * space, 7)).toBe(true);
    expect(nearStaff(layout, 0, x, staff.y + 2 * space + 30 * space, 7)).toBe(false);
    // Out in the left margin, before the first bar.
    expect(nearStaff(layout, 0, staff.measureLayouts[0].x - 10 * space, staff.y, 7)).toBe(false);
  });
});
