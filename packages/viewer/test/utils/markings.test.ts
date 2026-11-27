import {
  Articulation,
  Clef,
  Duration,
  Dynamic,
  HairpinType,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { MarkingAnchor, MarkingBox, MarkingKind } from '../../rendering/Markings';
import {
  canDeleteMarking,
  canMoveMarking,
  deleteMarking,
  describeMarking,
  dynamicFlip,
  flipDynamic,
  markingExists,
  moveMarking,
  replaceDynamic,
  resolveMarking,
  retargetSpan,
} from '../../src/utils/markings';
import { getNoteFromScore } from '../../src/utils/scoreUtils';

const n = (midi: number, d = Duration.Quarter) => new NoteSet([new Note(d, new Pitch(midi))]);

const at = (measureIndex: number, noteIndex: number, staffIndex = 0, voiceIndex = 0) =>
  ({ partIndex: 0, staffIndex, measureIndex, voiceIndex, noteIndex }) as MarkingAnchor;

/** The piece of a mark the renderer would report for a click at `anchor`. */
const piece = (
  kind: MarkingKind,
  anchor: MarkingAnchor,
  extra: Partial<MarkingBox> = {},
): MarkingBox => ({ ...anchor, kind, left: 0, right: 0, top: 0, bottom: 0, ...extra });

const scoreOf = (...staves: Staff[]) =>
  new Score('T', '', { fifths: 0 }, [new Part('Piano', staves)]);

const noteAt = (score: Score, anchor: MarkingAnchor) => getNoteFromScore(score, anchor)!;

describe('resolveMarking', () => {
  const hairpinScore = () =>
    scoreOf(
      new Staff(Clef.Treble, [
        new Measure([
          [
            n(60).withHairpin({ type: HairpinType.Crescendo, placement: 'start' }),
            n(62),
            n(64),
            n(65),
          ],
        ]),
        new Measure([
          [
            n(67).withHairpin({ type: HairpinType.Crescendo, placement: 'stop' }),
            n(65),
            n(64),
            n(62),
          ],
        ]),
      ]),
    );

  it('finds the far end of a span clicked at its start', () => {
    const sel = resolveMarking(hairpinScore(), piece('hairpin', at(0, 0)));
    expect(sel.start).toEqual(at(0, 0));
    expect(sel.end).toEqual(at(1, 0));
  });

  it('finds the near end of a span clicked on the half that arrives on the next system', () => {
    const sel = resolveMarking(hairpinScore(), piece('hairpin', at(1, 0), { arriving: true }));
    expect(sel.start).toEqual(at(0, 0));
    expect(sel.end).toEqual(at(1, 0));
  });

  it('pairs numbered slurs by their number, not by what comes next', () => {
    const score = scoreOf(
      new Staff(Clef.Treble, [
        new Measure([
          [
            n(60).withSlurs([{ placement: 'start', number: 1 }]),
            n(62).withSlurs([{ placement: 'start', number: 2 }]),
            n(64).withSlurs([{ placement: 'stop', number: 2 }]),
            n(65).withSlurs([{ placement: 'stop', number: 1 }]),
          ],
        ]),
      ]),
    );

    const outer = resolveMarking(score, piece('slur', at(0, 0), { detail: 1 }));
    expect(outer.end).toEqual(at(0, 3));
    const inner = resolveMarking(score, piece('slur', at(0, 1), { detail: 2 }));
    expect(inner.end).toEqual(at(0, 2));
  });

  it('leaves a mark on one note as just that note', () => {
    const score = scoreOf(new Staff(Clef.Treble, [new Measure([[n(60).withDynamic(Dynamic.MF)]])]));
    const sel = resolveMarking(score, piece('dynamic', at(0, 0)));
    expect(sel).toEqual({ kind: 'dynamic', start: at(0, 0) });
  });
});

describe('deleteMarking', () => {
  it('takes both ends of a hairpin off, so no half of it is left drawn to the system edge', () => {
    const score = scoreOf(
      new Staff(Clef.Treble, [
        new Measure([
          [
            n(60).withHairpin({ type: HairpinType.Decrescendo, placement: 'start' }),
            n(62),
            n(64).withHairpin({ type: HairpinType.Decrescendo, placement: 'stop' }),
            n(65),
          ],
        ]),
      ]),
    );

    const next = deleteMarking(score, resolveMarking(score, piece('hairpin', at(0, 0))))!;
    expect(noteAt(next, at(0, 0)).hairpin).toBeUndefined();
    expect(noteAt(next, at(0, 2)).hairpin).toBeUndefined();
  });

  it('removes every copy of a dynamic written once per staff of the instrument', () => {
    // Exporters write one direction per voice; the renderer prints the shared `mf` once.
    const upper = new Staff(Clef.Treble, [
      new Measure([[n(72, Duration.Whole).withDynamic(Dynamic.MF)]]),
    ]);
    const lower = new Staff(Clef.Bass, [
      new Measure([[n(48, Duration.Whole).withDynamic(Dynamic.MF)]]),
    ]);
    const score = scoreOf(upper, lower);

    const next = deleteMarking(score, { kind: 'dynamic', start: at(0, 0) })!;
    expect(noteAt(next, at(0, 0)).notes[0].dynamic).toBeUndefined();
    expect(noteAt(next, at(0, 0, 1)).notes[0].dynamic).toBeUndefined();
  });

  it('leaves a different dynamic on the other staff alone', () => {
    const upper = new Staff(Clef.Treble, [
      new Measure([[n(72, Duration.Whole).withDynamic(Dynamic.MF)]]),
    ]);
    const lower = new Staff(Clef.Bass, [
      new Measure([[n(48, Duration.Whole).withDynamic(Dynamic.P)]]),
    ]);
    const score = scoreOf(upper, lower);

    const next = deleteMarking(score, { kind: 'dynamic', start: at(0, 0) })!;
    expect(noteAt(next, at(0, 0, 1)).notes[0].dynamic).toBe('p');
  });

  it('removes one articulation and keeps the rest', () => {
    const ns = n(60).withNotes([
      new Note(Duration.Quarter, new Pitch(60)).withArticulations([
        Articulation.Staccato,
        Articulation.Accent,
      ]),
    ]);
    const score = scoreOf(new Staff(Clef.Treble, [new Measure([[ns]])]));

    const next = deleteMarking(score, {
      kind: 'articulation',
      detail: Articulation.Accent,
      start: at(0, 0),
    })!;
    expect(noteAt(next, at(0, 0)).notes[0].articulations).toEqual([Articulation.Staccato]);
  });

  it('removes only the numbered slur, and only on its own two notes', () => {
    const score = scoreOf(
      new Staff(Clef.Treble, [
        new Measure([
          [
            n(60).withSlurs([{ placement: 'start', number: 1 }]),
            n(62).withSlurs([{ placement: 'start', number: 2 }]),
            n(64).withSlurs([{ placement: 'stop', number: 2 }]),
            n(65).withSlurs([{ placement: 'stop', number: 1 }]),
          ],
        ]),
      ]),
    );

    const inner = resolveMarking(score, piece('slur', at(0, 1), { detail: 2 }));
    const next = deleteMarking(score, inner)!;
    expect(noteAt(next, at(0, 1)).slurs).toEqual([]);
    expect(noteAt(next, at(0, 2)).slurs).toEqual([]);
    expect(noteAt(next, at(0, 0)).slurs).toEqual([{ placement: 'start', number: 1 }]);
    expect(noteAt(next, at(0, 3)).slurs).toEqual([{ placement: 'stop', number: 1 }]);
  });

  it('unties one pitch of a chord and keeps the tie on the other', () => {
    const chord = (tied: boolean) =>
      new NoteSet([
        new Note(Duration.Half, new Pitch(60), false, 0, undefined, undefined, [], undefined, tied),
        new Note(Duration.Half, new Pitch(64), false, 0, undefined, undefined, [], undefined, tied),
      ]);
    const score = scoreOf(new Staff(Clef.Treble, [new Measure([[chord(true), chord(false)]])]));

    const sel = resolveMarking(score, piece('tie', at(0, 0), { detail: 64 }));
    const next = deleteMarking(score, sel)!;
    const [c, e] = noteAt(next, at(0, 0)).notes;
    expect(c.tie).toBe(true);
    expect(e.tie).toBeFalsy();
  });

  it('keeps the other verses when one lyric is removed', () => {
    const ns = n(60).withLyrics([{ text: 'one' }, { text: 'two' }]);
    const score = scoreOf(new Staff(Clef.Treble, [new Measure([[ns]])]));

    const last = deleteMarking(score, { kind: 'lyric', detail: 1, start: at(0, 0) })!;
    expect(noteAt(last, at(0, 0)).allLyrics.map((l) => l.text)).toEqual(['one']);

    const first = deleteMarking(score, { kind: 'lyric', detail: 0, start: at(0, 0) })!;
    // The second verse stays on its own line rather than moving up into the first.
    expect(noteAt(first, at(0, 0)).allLyrics.map((l) => l.text)).toEqual(['', 'two']);
  });

  it('removes a tempo change, a rehearsal mark and system text from their bar', () => {
    const score = scoreOf(
      new Staff(Clef.Treble, [new Measure([[n(60, Duration.Whole)]])]),
    ).withMeasureMetadata(0, {
      tempo: { bpm: 80, duration: Duration.Quarter },
      rehearsalMark: 'A',
      systemText: 'rit.',
    });
    const bar = at(0, -1);

    const noTempo = deleteMarking(score, { kind: 'tempo', start: bar })!;
    expect(noTempo.measureMetadata[0].tempo).toBeUndefined();
    expect(noTempo.measureMetadata[0].rehearsalMark).toBe('A');

    expect(
      deleteMarking(score, { kind: 'rehearsalMark', start: bar })!.measureMetadata[0].rehearsalMark,
    ).toBeUndefined();
    expect(
      deleteMarking(score, { kind: 'systemText', start: bar })!.measureMetadata[0].systemText,
    ).toBeUndefined();
  });

  it("never deletes the score's own tempo", () => {
    const score = scoreOf(new Staff(Clef.Treble, [new Measure([[n(60, Duration.Whole)]])]));
    const sel = { kind: 'tempo' as const, detail: 'score', start: at(0, -1) };

    expect(canDeleteMarking(sel)).toBe(false);
    expect(deleteMarking(score, sel)).toBeNull();
  });
});

describe('replaceDynamic', () => {
  it('rewrites the selected dynamic and its copies at the same beat', () => {
    const upper = new Staff(Clef.Treble, [
      new Measure([[n(72, Duration.Whole).withDynamic(Dynamic.P)]]),
    ]);
    const lower = new Staff(Clef.Bass, [
      new Measure([[n(48, Duration.Whole).withDynamic(Dynamic.P)]]),
    ]);
    const score = scoreOf(upper, lower);

    const next = replaceDynamic(score, { kind: 'dynamic', start: at(0, 0) }, Dynamic.MF)!;
    expect(noteAt(next, at(0, 0)).notes[0].dynamic).toBe('mf');
    expect(noteAt(next, at(0, 0, 1)).notes[0].dynamic).toBe('mf');
  });

  it('refuses a selection that is not a dynamic', () => {
    const score = scoreOf(new Staff(Clef.Treble, [new Measure([[n(60, Duration.Whole)]])]));
    expect(replaceDynamic(score, { kind: 'dynamic', start: at(0, 0) }, Dynamic.MF)).toBeNull();
    expect(replaceDynamic(score, { kind: 'lyric', start: at(0, 0) }, Dynamic.MF)).toBeNull();
  });
});

describe('flipDynamic', () => {
  const piano = (upperDynamic?: Dynamic, lowerDynamic?: Dynamic) => {
    const upper = new Staff(Clef.Treble, [
      new Measure([
        [upperDynamic ? n(72, Duration.Whole).withDynamic(upperDynamic) : n(72, Duration.Whole)],
      ]),
    ]);
    const lower = new Staff(Clef.Bass, [
      new Measure([
        [lowerDynamic ? n(48, Duration.Whole).withDynamic(lowerDynamic) : n(48, Duration.Whole)],
      ]),
    ]);
    return scoreOf(upper, lower);
  };

  it('moves a left-hand dynamic under the bass staff and back between the hands', () => {
    const score = piano(undefined, Dynamic.P);
    const sel = { kind: 'dynamic' as const, start: at(0, 0, 1) };
    expect(dynamicFlip(score, sel)).toEqual({ to: 'below', label: 'below' });

    const flipped = flipDynamic(score, sel)!;
    expect(noteAt(flipped, at(0, 0, 1)).notes[0].dynamicPlacement).toBe('below');
    expect(dynamicFlip(flipped, sel)).toEqual({ to: undefined, label: 'between' });

    const back = flipDynamic(flipped, sel)!;
    expect(noteAt(back, at(0, 0, 1)).notes[0].dynamicPlacement).toBeUndefined();
  });

  it('moves a right-hand dynamic over the treble staff', () => {
    const score = piano(Dynamic.F);
    const flipped = flipDynamic(score, { kind: 'dynamic', start: at(0, 0) })!;
    expect(noteAt(flipped, at(0, 0)).notes[0].dynamicPlacement).toBe('above');
  });

  it("leaves the other hand's copy where it is", () => {
    const score = piano(Dynamic.P, Dynamic.P);
    const flipped = flipDynamic(score, { kind: 'dynamic', start: at(0, 0, 1) })!;
    expect(noteAt(flipped, at(0, 0)).notes[0].dynamicPlacement).toBeUndefined();
  });

  it('offers no flip on a single staff', () => {
    const score = scoreOf(
      new Staff(Clef.Treble, [new Measure([[n(60, Duration.Whole).withDynamic(Dynamic.P)]])]),
    );
    expect(dynamicFlip(score, { kind: 'dynamic', start: at(0, 0) })).toBeNull();
  });
});

describe('markingExists', () => {
  it('follows the score, so an undone or deleted mark lets go of its selection', () => {
    const score = scoreOf(new Staff(Clef.Treble, [new Measure([[n(60).withDynamic(Dynamic.F)]])]));
    const sel = { kind: 'dynamic' as const, start: at(0, 0) };

    expect(markingExists(score, sel)).toBe(true);
    expect(markingExists(deleteMarking(score, sel)!, sel)).toBe(false);
  });
});

describe('describeMarking', () => {
  it('names a hairpin by its direction and a dynamic by its letters', () => {
    const score = scoreOf(
      new Staff(Clef.Treble, [
        new Measure([
          [
            n(60)
              .withDynamic(Dynamic.PP)
              .withHairpin({ type: HairpinType.Crescendo, placement: 'startStop' }),
          ],
        ]),
      ]),
    );

    expect(describeMarking(score, { kind: 'hairpin', start: at(0, 0) })).toEqual({
      key: 'markingCrescendo',
    });
    expect(describeMarking(score, { kind: 'dynamic', start: at(0, 0) })).toEqual({
      key: 'markingDynamic',
      value: 'pp',
    });
  });
});

describe('moveMarking', () => {
  const line = (...notes: NoteSet[]) => scoreOf(new Staff(Clef.Treble, [new Measure([notes])]));

  it('carries a dynamic to another note and keeps it selected there', () => {
    const score = line(n(60).withDynamic(Dynamic.MF), n(62), n(64), n(65));
    const moved = moveMarking(score, { kind: 'dynamic', start: at(0, 0) }, at(0, 2))!;

    expect(noteAt(moved.score, at(0, 0)).notes[0].dynamic).toBeUndefined();
    expect(noteAt(moved.score, at(0, 2)).notes[0].dynamic).toBe(Dynamic.MF);
    expect(moved.selection).toEqual({ kind: 'dynamic', start: at(0, 2) });
  });

  it('refuses to drop a mark on a note that already has one, rather than lose it', () => {
    const score = line(n(60).withDynamic(Dynamic.MF), n(62).withDynamic(Dynamic.P), n(64), n(65));
    expect(moveMarking(score, { kind: 'dynamic', start: at(0, 0) }, at(0, 1))).toBeNull();
  });

  it('will not put an articulation on a rest', () => {
    const rest = new NoteSet([new Note(Duration.Quarter, undefined, true)]);
    const staccato = n(60).withNotes([
      new Note(Duration.Quarter, new Pitch(60)).withArticulations([Articulation.Staccato]),
    ]);
    const score = line(staccato, rest, n(64), n(65));
    const sel = { kind: 'articulation' as const, detail: Articulation.Staccato, start: at(0, 0) };

    expect(moveMarking(score, sel, at(0, 1))).toBeNull();
    const moved = moveMarking(score, sel, at(0, 2))!;
    expect(noteAt(moved.score, at(0, 2)).notes[0].articulations).toEqual([Articulation.Staccato]);
    expect(noteAt(moved.score, at(0, 0)).notes[0].articulations).toEqual([]);
  });

  it('moves a whole pedal span, keeping its length in time', () => {
    const score = line(
      n(60).withPedal({ type: 'sustain', placement: 'start' }),
      n(62).withPedal({ type: 'sustain', placement: 'stop' }),
      n(64),
      n(65),
    );
    const sel = resolveMarking(score, piece('pedal', at(0, 0)));
    const moved = moveMarking(score, sel, at(0, 2))!;

    expect(noteAt(moved.score, at(0, 0)).pedal).toBeUndefined();
    expect(noteAt(moved.score, at(0, 1)).pedal).toBeUndefined();
    expect(noteAt(moved.score, at(0, 2)).pedal?.placement).toBe('start');
    expect(noteAt(moved.score, at(0, 3)).pedal?.placement).toBe('stop');
    expect(moved.selection).toMatchObject({ start: at(0, 2), end: at(0, 3) });
  });

  it('moves a tempo change to another bar', () => {
    const score = scoreOf(
      new Staff(Clef.Treble, [
        new Measure([[n(60, Duration.Whole)]]),
        new Measure([[n(60, Duration.Whole)]]),
      ]),
    ).withMeasureMetadata(0, { tempo: { bpm: 80, duration: Duration.Quarter } });

    const moved = moveMarking(score, { kind: 'tempo', start: at(0, -1) }, at(1, 0))!;
    expect(moved.score.measureMetadata[0].tempo).toBeUndefined();
    expect(moved.score.measureMetadata[1].tempo?.bpm).toBe(80);
    expect(moved.selection.start.measureIndex).toBe(1);
  });

  it('does not move ties or the score tempo', () => {
    expect(canMoveMarking({ kind: 'tie', detail: 60, start: at(0, 0) })).toBe(false);
    expect(canMoveMarking({ kind: 'tempo', detail: 'score', start: at(0, -1) })).toBe(false);
  });
});

describe('retargetSpan', () => {
  const pedalled = () =>
    scoreOf(
      new Staff(Clef.Treble, [
        new Measure([
          [
            n(60).withHairpin({ type: HairpinType.Crescendo, placement: 'start' }),
            n(62).withHairpin({ type: HairpinType.Crescendo, placement: 'stop' }),
            n(64),
            n(65),
          ],
        ]),
      ]),
    );

  it('stretches a hairpin by moving its end', () => {
    const score = pedalled();
    const sel = resolveMarking(score, piece('hairpin', at(0, 0)));
    const edit = retargetSpan(score, sel, sel.start, at(0, 3))!;

    expect(noteAt(edit.score, at(0, 1)).hairpin).toBeUndefined();
    expect(noteAt(edit.score, at(0, 3)).hairpin).toMatchObject({
      type: HairpinType.Crescendo,
      placement: 'stop',
    });
    expect(edit.selection.end).toEqual(at(0, 3));
  });

  it('swaps the ends when the start is dragged past the end', () => {
    const score = pedalled();
    const sel = resolveMarking(score, piece('hairpin', at(0, 0)));
    const edit = retargetSpan(score, sel, at(0, 3), sel.end)!;

    expect(edit.selection.start).toEqual(at(0, 1));
    expect(edit.selection.end).toEqual(at(0, 3));
  });

  it('collapses a hairpin onto one note, and stretches it back out', () => {
    const score = pedalled();
    const sel = resolveMarking(score, piece('hairpin', at(0, 0)));
    const single = retargetSpan(score, sel, at(0, 0), at(0, 0))!;
    expect(noteAt(single.score, at(0, 0)).hairpin?.placement).toBe('startStop');

    const reselected = resolveMarking(single.score, piece('hairpin', at(0, 0)));
    expect(reselected.end).toEqual(at(0, 0));
    const stretched = retargetSpan(single.score, reselected, at(0, 0), at(0, 2))!;
    expect(noteAt(stretched.score, at(0, 0)).hairpin?.placement).toBe('start');
    expect(noteAt(stretched.score, at(0, 2)).hairpin?.placement).toBe('stop');
  });

  it('will not stretch a span into another of the same kind', () => {
    const score = scoreOf(
      new Staff(Clef.Treble, [
        new Measure([
          [
            n(60).withHairpin({ type: HairpinType.Crescendo, placement: 'start' }),
            n(62).withHairpin({ type: HairpinType.Crescendo, placement: 'stop' }),
            n(64).withHairpin({ type: HairpinType.Crescendo, placement: 'start' }),
            n(65).withHairpin({ type: HairpinType.Crescendo, placement: 'stop' }),
          ],
        ]),
      ]),
    );
    const sel = resolveMarking(score, piece('hairpin', at(0, 0)));
    expect(retargetSpan(score, sel, sel.start, at(0, 3))).toBeNull();
  });

  it('keeps a slur its number and direction when an end moves', () => {
    const score = scoreOf(
      new Staff(Clef.Treble, [
        new Measure([
          [
            n(60).withSlurs([{ placement: 'start', number: 2, direction: 'down' }]),
            n(62).withSlurs([{ placement: 'stop', number: 2 }]),
            n(64),
            n(65),
          ],
        ]),
      ]),
    );
    const sel = resolveMarking(score, piece('slur', at(0, 0), { detail: 2 }));
    const edit = retargetSpan(score, sel, sel.start, at(0, 3))!;

    expect(noteAt(edit.score, at(0, 0)).slurs).toEqual([
      { placement: 'start', number: 2, direction: 'down' },
    ]);
    expect(noteAt(edit.score, at(0, 3)).slurs).toEqual([{ placement: 'stop', number: 2 }]);
  });
});

describe('stretching pedals', () => {
  const pedal = (placement: 'start' | 'stop' | 'change') => ({
    type: 'sustain' as const,
    placement,
  });
  const bar = (...notes: NoteSet[]) => scoreOf(new Staff(Clef.Bass, [new Measure([notes])]));
  const placements = (score: Score) =>
    score.parts[0].staves[0].measures[0].voices[0].map((ns) => ns.pedal?.placement ?? '-');

  it('makes a change of a release dropped where the next pedal goes down', () => {
    const score = bar(
      n(48).withPedal(pedal('start')),
      n(50).withPedal(pedal('stop')),
      n(52).withPedal(pedal('start')),
      n(53).withPedal(pedal('stop')),
    );
    const sel = resolveMarking(score, piece('pedal', at(0, 0)));
    const edit = retargetSpan(score, sel, sel.start, at(0, 2))!;

    expect(placements(edit.score)).toEqual(['start', '-', 'change', 'stop']);
    expect(edit.selection.end).toEqual(at(0, 2));
  });

  it('moves a change as one sign: the pedal before it and the pedal after it both follow', () => {
    const score = bar(
      n(48).withPedal(pedal('start')),
      n(50).withPedal(pedal('change')),
      n(52),
      n(53).withPedal(pedal('stop')),
    );
    const first = resolveMarking(score, piece('pedal', at(0, 0)));
    expect(first.end).toEqual(at(0, 1));

    // Dragging where the first pedal comes up moves the change later…
    const later = retargetSpan(score, first, at(0, 0), at(0, 2))!;
    expect(placements(later.score)).toEqual(['start', '-', 'change', 'stop']);

    // …and dragging where the second goes down moves it back.
    const second = resolveMarking(later.score, piece('pedal', at(0, 2)));
    expect(second.end).toEqual(at(0, 3));
    const earlier = retargetSpan(later.score, second, at(0, 1), second.end)!;
    expect(placements(earlier.score)).toEqual(['start', 'change', '-', 'stop']);
    expect(earlier.selection).toMatchObject({ start: at(0, 1), end: at(0, 3) });
  });

  it('refuses to move a change past the pedal on its other side', () => {
    const score = bar(
      n(48).withPedal(pedal('start')),
      n(50).withPedal(pedal('change')),
      n(52),
      n(53).withPedal(pedal('stop')),
    );
    const second = resolveMarking(score, piece('pedal', at(0, 1)));
    // Down before the first pedal went down: the first pedal would be left without a start.
    const shifted = scoreOf(
      new Staff(Clef.Bass, [
        new Measure([[n(47), ...score.parts[0].staves[0].measures[0].voices[0]]]),
      ]),
    );
    const s2 = resolveMarking(shifted, piece('pedal', at(0, 2)));
    expect(retargetSpan(shifted, s2, at(0, 0), s2.end)).toBeNull();
    expect(second.end).toEqual(at(0, 3));
  });

  it('moves the copy a keyboard part carries on its other staff too', () => {
    const upper = new Staff(Clef.Treble, [
      new Measure([
        [n(72).withPedal(pedal('start')), n(74).withPedal(pedal('stop')), n(76), n(77)],
      ]),
    ]);
    const lower = new Staff(Clef.Bass, [
      new Measure([
        [n(48).withPedal(pedal('start')), n(50).withPedal(pedal('stop')), n(52), n(53)],
      ]),
    ]);
    const score = scoreOf(upper, lower);
    const sel = resolveMarking(score, piece('pedal', at(0, 0, 1)));
    const edit = retargetSpan(score, sel, sel.start, at(0, 3, 1))!;

    expect(noteAt(edit.score, at(0, 1, 0)).pedal).toBeUndefined();
    expect(noteAt(edit.score, at(0, 0, 0)).pedal).toBeUndefined();
    expect(noteAt(edit.score, at(0, 3, 1)).pedal?.placement).toBe('stop');
  });
});
