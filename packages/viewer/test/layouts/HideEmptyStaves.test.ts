import {
  Clef,
  DEFAULT_LAYOUT_CONFIG,
  Duration,
  Measure,
  Note,
  NoteSet,
  Part,
  Pitch,
  Score,
  Staff,
} from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { calculateScoreLayout } from '../../layouts/ScoreLayout';

const sounding = () => new NoteSet([new Note(Duration.Whole, new Pitch(60, 0, 0, 4))]);
const silent = () => new NoteSet([new Note(Duration.Whole, undefined, true)]);

/** `pattern` is one entry per measure: true where the part plays. */
function part(name: string, pattern: boolean[]): Part {
  return new Part(name, [
    new Staff(
      Clef.Treble,
      pattern.map((plays) => new Measure([[plays ? sounding() : silent()]], { fifths: 0 })),
    ),
  ]);
}

/** Every staff drawn on each system, as part names. */
function stavesPerSystem(score: Score, hideEmptyStaves: boolean | undefined): string[][] {
  const config = { ...DEFAULT_LAYOUT_CONFIG, hideEmptyStaves, measuresPerLine: 2 };
  const layout = calculateScoreLayout(score, config);

  return layout.pages
    .flatMap((page) => page.systemLayouts)
    .map((system) =>
      system.staffLayouts.map((sl) => score.parts[sl.partIndex]?.name ?? String(sl.partIndex)),
    );
}

describe('hideEmptyStaves', () => {
  // Flute plays throughout; Oboe rests through the second system.
  const score = () =>
    new Score(
      'Orchestral',
      '',
      { fifths: 0 },
      [part('Flute', [true, true, true, true]), part('Oboe', [true, true, false, false])],
      120,
      Duration.Quarter,
    );

  it('shows every staff when off', () => {
    const systems = stavesPerSystem(score(), false);
    expect(systems.length).toBeGreaterThan(1);
    for (const staves of systems) {
      expect(staves).toContain('Flute');
      expect(staves).toContain('Oboe');
    }
  });

  it('drops a part that rests for a whole system', () => {
    const systems = stavesPerSystem(score(), true);
    expect(systems[1]).toContain('Flute');
    expect(systems[1]).not.toContain('Oboe');
  });

  it('always shows every part on the first system', () => {
    // Even a part that is silent from the very start appears once, so the
    // reader learns the instrumentation.
    const silentThroughout = new Score(
      'Orchestral',
      '',
      { fifths: 0 },
      [part('Flute', [true, true, true, true]), part('Oboe', [false, false, false, false])],
      120,
      Duration.Quarter,
    );

    expect(stavesPerSystem(silentThroughout, true)[0]).toContain('Oboe');
  });

  it('never empties a system entirely', () => {
    const allSilent = new Score(
      'Silence',
      '',
      { fifths: 0 },
      [part('Flute', [true, false, false, false]), part('Oboe', [true, false, false, false])],
      120,
      Duration.Quarter,
    );

    for (const staves of stavesPerSystem(allSilent, true)) {
      expect(staves.length).toBeGreaterThan(0);
    }
  });

  /** FIV-E1: unset, a full score hides its silent staves and a small one keeps them. */
  it('decides by the size of the score when left unset', () => {
    const players = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        part(`P${i}`, i === 0 ? [true, true, true, true] : [true, true, false, false]),
      );
    const make = (n: number) =>
      new Score('S', '', { fifths: 0 }, players(n), 120, Duration.Quarter);

    const full = stavesPerSystem(make(12), undefined);
    const small = stavesPerSystem(make(4), undefined);

    expect(full[0]).toHaveLength(12);
    expect(full[1]).toEqual(['P0']);
    expect(small[1]).toHaveLength(4);
  });
});

/**
 * PAG-Z2: a full score's staves stand closer than a keyboard's two hands. The six-and-a-half
 * space floor came from piano music, and at forty-four staves it cost the Nutcracker a fifth of
 * its staff size.
 */
describe('staff distance in a full score', () => {
  /** Distance between the first two staves' top lines, in staff spaces. */
  const firstGap = (parts: number): number => {
    const score = new Score(
      'Full',
      '',
      { fifths: 0 },
      Array.from({ length: parts }, (_, i) => part(`P${i}`, [true, true])),
      120,
      Duration.Quarter,
    );
    const config = { ...DEFAULT_LAYOUT_CONFIG, measuresPerLine: 2 };
    const staves = calculateScoreLayout(score, config).pages[0].systemLayouts[0].staffLayouts;
    return (staves[1].y - staves[0].y) / config.staffLineSpacing;
  };

  it('sets the staves of twelve instruments closer than those of two', () => {
    expect(firstGap(12)).toBeLessThan(firstGap(2));
  });
});
