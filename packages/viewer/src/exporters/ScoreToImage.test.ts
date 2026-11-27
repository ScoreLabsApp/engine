import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Measure } from '../../models/Measure';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Part } from '../../models/Part';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { Clef, Duration } from '../../models/types';
import { getActiveMusicFontFamily, setActiveMusicFontFamily } from '../../rendering/glyphs/smufl';
import { musicFontFamilyFor } from '../../rendering/musicFont';
import { ScoreToImage, computeExcerptBounds } from './ScoreToImage';

function makeTwoBarScore(): Score {
  const n = (midi: number) => new NoteSet([new Note(Duration.Quarter, new Pitch(midi))]);
  const m1 = new Measure([[n(60), n(62), n(64), n(65)]]);
  const m2 = new Measure([[n(67), n(69), n(71), n(72)]]);
  const staff = new Staff(Clef.Treble, [m1, m2]);
  const part = new Part('Piano', [staff]);

  return new Score('Test Score', '', { fifths: 0 }, [part], 120);
}

describe('SMuFL Music Font selection (Bravura, Leland, Petaluma)', () => {
  it('maps layout musicFont styles to the right SMuFL font family', () => {
    expect(musicFontFamilyFor('Standard')).toBe('Bravura');
    expect(musicFontFamilyFor('Leland')).toBe('Leland');
    expect(musicFontFamilyFor('Jazz')).toBe('Petaluma');
  });

  it('switches the active SMuFL font family cleanly', () => {
    setActiveMusicFontFamily('Petaluma');
    expect(getActiveMusicFontFamily()).toBe('Petaluma');
    setActiveMusicFontFamily('Leland');
    expect(getActiveMusicFontFamily()).toBe('Leland');
    setActiveMusicFontFamily('Bravura');
    expect(getActiveMusicFontFamily()).toBe('Bravura');
  });
});

describe('ScoreToImage SVG & excerpt export', () => {
  it('computes tighter excerpt bounds for a single measure than full page', () => {
    const score = makeTwoBarScore();
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const full = computeExcerptBounds(layout, 0);
    const bar1 = computeExcerptBounds(layout, 0, 0, 0, 16);

    expect(bar1.width).toBeGreaterThan(40);
    expect(bar1.width).toBeLessThan(full.width);
    expect(bar1.height).toBeGreaterThan(40);
    expect(bar1.height).toBeLessThan(full.height);
  });

  it('exports valid vector SVG markup with cropped viewBox for an excerpt', async () => {
    const score = makeTwoBarScore();
    const layout = calculateScoreLayout(score, DEFAULT_LAYOUT_CONFIG);
    const blob = await ScoreToImage.export(score, layout, DEFAULT_LAYOUT_CONFIG, {
      format: 'svg',
      pageIndex: 0,
      fromMeasure: 0,
      toMeasure: 0,
      transparent: false,
    });

    expect(blob.type).toContain('image/svg+xml');
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    expect(text).toContain('<svg ');
    expect(text).toContain('viewBox=');
    expect(text).toContain('data-music-font="Bravura"');
    expect(text).toContain('</svg>');
  });
});
