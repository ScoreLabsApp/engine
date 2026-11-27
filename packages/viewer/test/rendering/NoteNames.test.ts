import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Dynamic,
  Measure,
  Note,
  NoteSet,
  NoteheadShape,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it, vi } from 'vitest';

import { LayoutConfig } from '../../layouts';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

/** C4 D4 E4, plus whatever extra notes a case needs. */
function scoreOf(notes: Note[]): Score {
  const part = new Part('Piano', [
    new Staff(Clef.Treble, [
      new Measure([notes.map((n) => new NoteSet([n]))], { fifths: 0 }, Clef.Treble),
    ]),
  ]);
  return new Score('Names', '', { fifths: 0 }, [part], 120, Duration.Quarter);
}

function renderedTexts(score: Score, config: LayoutConfig): string[] {
  const layout = calculateScoreLayout(score, config);
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const spy = vi.spyOn(ctx, 'fillText');

  new ScoreRenderer(ctx, config).render(score, layout, 0);

  return spy.mock.calls.map((call) => String(call[0]));
}

const CDE = [
  new Note(Duration.Quarter, new Pitch(60, 0, 0, 4)),
  new Note(Duration.Quarter, new Pitch(62, 1, 0, 4)),
  new Note(Duration.Quarter, new Pitch(64, 2, 0, 4)),
];

describe("noteNamePlacement: 'notehead'", () => {
  it('draws nothing extra when off (the default)', () => {
    const texts = renderedTexts(scoreOf(CDE), DEFAULT_LAYOUT_CONFIG);
    expect(texts).not.toContain('C');
    expect(texts).not.toContain('D');
    expect(texts).not.toContain('E');
  });

  it('a solfege reader alone does not turn names on', () => {
    const texts = renderedTexts(scoreOf(CDE), {
      ...DEFAULT_LAYOUT_CONFIG,
      noteNameStyle: 'solfege',
    });
    expect(texts).not.toContain('Do');
    expect(texts).not.toContain('Re');
  });

  it('writes letter names into the noteheads by default when on', () => {
    const texts = renderedTexts(scoreOf(CDE), {
      ...DEFAULT_LAYOUT_CONFIG,
      noteNamePlacement: 'notehead',
    });
    expect(texts).toContain('C');
    expect(texts).toContain('D');
    expect(texts).toContain('E');
  });

  it("writes solfege names when that is the reader's style", () => {
    const texts = renderedTexts(scoreOf(CDE), {
      ...DEFAULT_LAYOUT_CONFIG,
      noteNamePlacement: 'notehead',
      noteNameStyle: 'solfege',
    });
    expect(texts).toContain('Do');
    expect(texts).toContain('Re');
    expect(texts).toContain('Mi');
  });

  it('names a note by its written spelling, not its pitch class', () => {
    // E flat: midi 63 spelled as step 2 (E) with alter -1. It must read "E",
    // because the flat is already drawn beside it — respelling it "D#" would
    // contradict the accidental on the page.
    const eFlat = new Note(Duration.Quarter, new Pitch(63, 2, -1, 4));
    const texts = renderedTexts(scoreOf([eFlat]), {
      ...DEFAULT_LAYOUT_CONFIG,
      noteNamePlacement: 'notehead',
    });
    expect(texts).toContain('E');
    expect(texts).not.toContain('D');
  });

  it('leaves rests unnamed', () => {
    const rest = new Note(Duration.Quarter, undefined, true);
    const texts = renderedTexts(scoreOf([rest]), {
      ...DEFAULT_LAYOUT_CONFIG,
      noteNamePlacement: 'notehead',
    });
    expect(texts.filter((t) => /^[A-G]$/.test(t))).toHaveLength(0);
  });

  it('leaves slash noteheads unnamed, since they are deliberately pitchless', () => {
    const slash = new Note(Duration.Quarter, new Pitch(60, 0, 0, 4)).copyWith({
      notehead: NoteheadShape.Slash,
    });
    const texts = renderedTexts(scoreOf([slash]), {
      ...DEFAULT_LAYOUT_CONFIG,
      noteNamePlacement: 'notehead',
    });
    expect(texts).not.toContain('C');
  });
});

/** Every text the renderer draws, with where it put it. */
function renderedAt(score: Score, config: LayoutConfig): { text: string; x: number; y: number }[] {
  const layout = calculateScoreLayout(score, config);
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 600;
  const ctx = canvas.getContext('2d')!;
  const spy = vi.spyOn(ctx, 'fillText');

  new ScoreRenderer(ctx, config).render(score, layout, 0);

  return spy.mock.calls.map((call) => ({
    text: String(call[0]),
    x: Number(call[1]),
    y: Number(call[2]),
  }));
}

function staffOf(score: Score, config: LayoutConfig) {
  return calculateScoreLayout(score, config).pages[0].systemLayouts[0].staffLayouts[0];
}

describe('noteNamePlacement: above / below', () => {
  const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;

  it('writes names under the staff, clear of its lines', () => {
    const config: LayoutConfig = { ...DEFAULT_LAYOUT_CONFIG, noteNamePlacement: 'below' };
    const score = scoreOf(CDE);
    const staffY = staffOf(score, config).y;
    const names = renderedAt(score, config).filter((t) => ['C', 'D', 'E'].includes(t.text));

    expect(names.map((t) => t.text)).toEqual(['C', 'D', 'E']);
    // The staff's middle line is `y`; its bottom line is two spaces below.
    for (const name of names) expect(name.y).toBeGreaterThan(staffY + 2 * ls);
  });

  it('writes names over the staff, clear of the stems that rise out of it', () => {
    const config: LayoutConfig = { ...DEFAULT_LAYOUT_CONFIG, noteNamePlacement: 'above' };
    const score = scoreOf(CDE);
    const staffY = staffOf(score, config).y;
    const names = renderedAt(score, config).filter((t) => ['C', 'D', 'E'].includes(t.text));

    expect(names).toHaveLength(3);
    // C4–E4 carry up-stems reaching above the top line; the names clear them.
    for (const name of names) expect(name.y).toBeLessThan(staffY - 2 * ls);
  });

  it('draws no notehead labels when names are beside the notes', () => {
    const texts = renderedTexts(scoreOf(CDE), {
      ...DEFAULT_LAYOUT_CONFIG,
      noteNamePlacement: 'below',
    });
    // One C, one D, one E — not a second copy inside each head.
    expect(texts.filter((t) => t === 'C')).toHaveLength(1);
  });

  it("names a chord top to bottom, with the accidental, in the reader's style", () => {
    const chord = new NoteSet([
      new Note(Duration.Quarter, new Pitch(62, 1, 0, 4)),
      new Note(Duration.Quarter, new Pitch(66, 3, 1, 4)),
      new Note(Duration.Quarter, new Pitch(69, 5, 0, 4)),
    ]);
    const part = new Part('Piano', [
      new Staff(Clef.Treble, [new Measure([[chord]], { fifths: 0 }, Clef.Treble)]),
    ]);
    const score = new Score('Chord', '', { fifths: 0 }, [part], 120, Duration.Quarter);
    const drawn = renderedAt(score, {
      ...DEFAULT_LAYOUT_CONFIG,
      noteNamePlacement: 'below',
      noteNameStyle: 'solfege',
    }).filter((t) => ['La', 'Fa♯', 'Re'].includes(t.text));

    expect(drawn.map((t) => t.text)).toEqual(['La', 'Fa♯', 'Re']);
    expect(drawn[0].y).toBeLessThan(drawn[1].y);
    expect(drawn[1].y).toBeLessThan(drawn[2].y);
  });

  it('pushes lyrics and dynamics out below the names', () => {
    const notes = [
      new Note(Duration.Quarter, new Pitch(60, 0, 0, 4))
        .withLyrics([{ text: 'la' }])
        .withDynamic(Dynamic.MF),
      new Note(Duration.Quarter, new Pitch(62, 1, 0, 4)).withLyrics([{ text: 'lo' }]),
    ];
    const config: LayoutConfig = { ...DEFAULT_LAYOUT_CONFIG, noteNamePlacement: 'below' };
    const drawn = renderedAt(scoreOf(notes), config);
    const name = drawn.find((t) => t.text === 'C')!;
    const lyric = drawn.find((t) => t.text === 'la')!;

    expect(name).toBeDefined();
    expect(lyric.y).toBeGreaterThan(name.y + ls);
  });

  it('lifts chord symbols above the names, and the headroom with them', () => {
    const notes = [new Note(Duration.Quarter, new Pitch(72, 0, 0, 5)).copyWith({ chord: 'Am7' })];
    const config: LayoutConfig = { ...DEFAULT_LAYOUT_CONFIG, noteNamePlacement: 'above' };
    const drawn = renderedAt(scoreOf(notes), config);
    const name = drawn.find((t) => t.text === 'C')!;
    const chord = drawn.find((t) => t.text.startsWith('A'))!;

    expect(name).toBeDefined();
    expect(chord).toBeDefined();
    expect(chord.y).toBeLessThan(name.y - ls);

    const plain = calculateScoreLayout(scoreOf(notes), DEFAULT_LAYOUT_CONFIG).pages[0]
      .systemLayouts[0];
    const named = calculateScoreLayout(scoreOf(notes), config).pages[0].systemLayouts[0];
    expect(named.headroom ?? 0).toBeGreaterThan(plain.headroom ?? 0);
  });

  it('reserves room under the staff for the names and moves the lyric line down', () => {
    const notes = [new Note(Duration.Quarter, new Pitch(60, 0, 0, 4)).withLyrics([{ text: 'la' }])];
    const plain = staffOf(scoreOf(notes), DEFAULT_LAYOUT_CONFIG);
    const named = staffOf(scoreOf(notes), {
      ...DEFAULT_LAYOUT_CONFIG,
      noteNamePlacement: 'below',
    });

    expect(named.lyricsYOffset).toBeGreaterThan(plain.lyricsYOffset);
  });

  it('leaves rests unnamed', () => {
    const rest = new Note(Duration.Quarter, undefined, true);
    const texts = renderedTexts(scoreOf([rest]), {
      ...DEFAULT_LAYOUT_CONFIG,
      noteNamePlacement: 'above',
    });
    expect(texts.filter((t) => /^[A-G]$/.test(t))).toHaveLength(0);
  });
});
