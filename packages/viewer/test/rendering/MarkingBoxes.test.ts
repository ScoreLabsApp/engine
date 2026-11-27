import {
  Arpeggio,
  Articulation,
  Bowing,
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Dynamic,
  GlissandoType,
  HairpinType,
  Measure,
  Note,
  NoteSet,
  Ornament,
  OttavaPlacement,
  OttavaType,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import {
  MarkingBox,
  MarkingSelection,
  SELECTED_MARKING_COLOR,
  findMarkingBoxAt,
} from '../../rendering/Markings';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

/**
 * Everything on the page that is not a note has to be clickable where it is drawn. The stack
 * engine settles each mark's place at paint time, so the renderer records a box for every mark
 * as it draws it — and draws the selected one in the selection colour.
 */

const n = (midi: number, d = Duration.Quarter) => new NoteSet([new Note(d, new Pitch(midi))]);
const withArts = (ns: NoteSet, arts: Articulation[]) =>
  ns.withNotes(ns.notes.map((x) => x.withArticulations(arts)));

function markingsScore(): Score {
  const upper = new Staff(Clef.Treble, [
    new Measure([
      [
        withArts(n(72), [Articulation.Staccato, Articulation.Accent])
          .withDynamic(Dynamic.P)
          .withHairpin({ type: HairpinType.Crescendo, placement: 'start' })
          .withFingering(1)
          .withLyrics([{ text: 'Hel' }]),
        withArts(n(74), [Articulation.Tenuto]),
        n(76).withOrnament(Ornament.Trill),
        withArts(n(77), [Articulation.Fermata])
          .withDynamic(Dynamic.F)
          .withHairpin({ type: HairpinType.Crescendo, placement: 'stop' }),
      ],
    ]),
    new Measure([
      [
        n(79, Duration.Half)
          .withSlur({ placement: 'start', number: 1 })
          .withOttava({ type: OttavaType.OttavaAlta, placement: OttavaPlacement.Start }),
        n(81),
        n(83)
          .withSlur({ placement: 'stop', number: 1 })
          .withOttava({ type: OttavaType.OttavaAlta, placement: OttavaPlacement.Stop }),
      ],
    ]),
    new Measure([
      [
        n(72, Duration.Half).withTie(true).withStaffText('dolce').withChord('C'),
        n(72, Duration.Half).withBowing(Bowing.UpBow),
      ],
    ]),
    new Measure([
      [
        n(67).withGlissando({ type: GlissandoType.Straight, placement: 'start' }),
        n(74).withGlissando({ type: GlissandoType.Straight, placement: 'stop' }),
        new NoteSet([60, 64, 67].map((m) => new Note(Duration.Half, new Pitch(m)))).withArpeggio(
          Arpeggio.Normal,
        ),
      ],
    ]),
  ]);
  const lower = new Staff(Clef.Bass, [
    new Measure([[n(48, Duration.Whole).withPedal({ type: 'sustain', placement: 'start' })]]),
    new Measure([[n(43, Duration.Whole).withPedal({ type: 'sustain', placement: 'stop' })]]),
    new Measure([[n(48, Duration.Whole)]]),
    new Measure([[n(43, Duration.Whole)]]),
  ]);

  return new Score('Markings', '', { fifths: 0 }, [new Part('Piano', [upper, lower])])
    .withMeasureMetadata(1, { rehearsalMark: 'A' })
    .withMeasureMetadata(2, { tempo: { bpm: 90, duration: Duration.Quarter, text: 'Andante' } })
    .withMeasureMetadata(3, { systemText: 'con moto' });
}

function render(score: Score, selection: MarkingSelection | null = null) {
  const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1600;
  const ctx = canvas.getContext('2d')!;
  const renderer = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
  renderer.setSelectedMarking(selection);
  return { ctx, renderer, draw: () => renderer.render(score, layout, 0) };
}

const describeBox = (b: MarkingBox) =>
  `${b.kind}${b.detail !== undefined ? `(${b.detail})` : ''}@${b.staffIndex}:${b.measureIndex}:${b.noteIndex}`;

describe('marking boxes', () => {
  it('records every mark, anchored to the note or bar it belongs to', () => {
    const { renderer, draw } = render(markingsScore());
    draw();
    const drawn = renderer.markingBoxes.map(describeBox);

    expect(drawn).toEqual(
      expect.arrayContaining([
        'dynamic@0:0:0',
        'dynamic@0:0:3',
        'hairpin@0:0:0',
        'articulation(staccato)@0:0:0',
        'articulation(accent)@0:0:0',
        'articulation(tenuto)@0:0:1',
        'articulation(fermata)@0:0:3',
        'ornament@0:0:2',
        'fingering(0)@0:0:0',
        'lyric(0)@0:0:0',
        'slur(1)@0:1:0',
        'ottava@0:1:0',
        'tie(72)@0:2:0',
        'staffText@0:2:0',
        'chordSymbol@0:2:0',
        'bowing@0:2:1',
        'glissando@0:3:0',
        'arpeggio@0:3:2',
        'pedal@1:0:0',
        'rehearsalMark@0:1:-1',
        'tempo(score)@0:0:-1',
        'tempo@0:2:-1',
        'systemText@0:3:-1',
      ]),
    );

    for (const box of renderer.markingBoxes) {
      expect(box.right).toBeGreaterThanOrEqual(box.left);
      expect(box.bottom).toBeGreaterThanOrEqual(box.top);
    }
  });

  it('starts every render with an empty list', () => {
    const { renderer, draw } = render(markingsScore());
    draw();
    const once = renderer.markingBoxes.length;
    draw();
    expect(renderer.markingBoxes).toHaveLength(once);
  });

  it('gives a curve the points it is drawn through, so a click has to land on the line', () => {
    const { renderer, draw } = render(markingsScore());
    draw();
    const slur = renderer.markingBoxes.find((b) => b.kind === 'slur')!;

    expect(slur.path!.length).toBeGreaterThan(2);
    // The middle of the box is under the arch, among the notes — not on the slur.
    const middle = { x: (slur.left + slur.right) / 2, y: slur.bottom + 20 };
    expect(findMarkingBoxAt([slur], middle.x, middle.y, 4)).toBeNull();
    const onLine = slur.path![Math.floor(slur.path!.length / 2)];
    expect(findMarkingBoxAt([slur], onLine.x, onLine.y, 4)).toBe(slur);
  });

  it('draws only the selected mark in the selection colour', () => {
    const score = markingsScore();

    const ink = (selection: MarkingSelection | null) => {
      const { ctx, draw } = render(score, selection);
      const colours = new Map<string, string>();
      const fillText = vi.spyOn(ctx, 'fillText');
      fillText.mockImplementation(function (this: CanvasRenderingContext2D, text: string) {
        colours.set(String(text), String(this.fillStyle));
      });
      draw();
      return colours;
    };

    const anchor = { partIndex: 0, staffIndex: 0, measureIndex: 2, voiceIndex: 0, noteIndex: 0 };
    const plain = ink(null);
    const selected = ink({ kind: 'staffText', start: anchor });

    expect(plain.get('dolce')).not.toBe(SELECTED_MARKING_COLOR);
    expect(selected.get('dolce')).toBe(SELECTED_MARKING_COLOR);
    // The chord symbol on the same note is a different mark and keeps its colour.
    expect(selected.get('C')).toBe(plain.get('C'));

    const tempo = ink({ kind: 'tempo', start: { ...anchor, noteIndex: -1 } });
    expect(tempo.get('Andante')).toBe(SELECTED_MARKING_COLOR);
    expect(tempo.get('dolce')).toBe(plain.get('dolce'));
  });
});

describe('findMarkingBoxAt', () => {
  const box = (
    kind: MarkingBox['kind'],
    left: number,
    top: number,
    right: number,
    bottom: number,
  ) =>
    ({
      kind,
      partIndex: 0,
      staffIndex: 0,
      measureIndex: 0,
      voiceIndex: 0,
      noteIndex: 0,
      left,
      top,
      right,
      bottom,
    }) as MarkingBox;

  it('finds nothing away from every mark', () => {
    expect(findMarkingBoxAt([box('dynamic', 0, 0, 10, 10)], 50, 50, 3)).toBeNull();
  });

  it('forgives a click just outside the ink', () => {
    const dot = box('articulation', 10, 10, 12, 12);
    expect(findMarkingBoxAt([dot], 14, 11, 3)).toBe(dot);
  });

  it('prefers the smallest of overlapping marks', () => {
    const wide = box('bracketLine', 0, 0, 200, 20);
    const small = box('fingering', 50, 5, 60, 15);
    expect(findMarkingBoxAt([wide, small], 55, 10, 2)).toBe(small);
    expect(findMarkingBoxAt([small, wide], 55, 10, 2)).toBe(small);
  });
});
