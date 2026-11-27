import { describe, expect, it } from 'vitest';

import { timeSignatureNumeralWidth } from '../../layouts/LayoutUtils';
import {
  MUSIC_FONT_FAMILY,
  SMUFL,
  STAFF_SPACES_PER_EM,
  dynamicToSmufl,
  musicFontSize,
} from '../../rendering/glyphs/smufl';
import { isMusicFontReady } from '../../rendering/musicFont';

/**
 * The SMuFL layer, tested for the things that can be wrong without anyone noticing.
 *
 * The glyphs themselves are a visual question and belong to the harness snapshots. What is
 * checkable here is the arithmetic the placement rests on, the mapping from a dynamic marking
 * to its letters, and — most important — that the whole thing stays switched off when the font
 * is not loaded, because that is what keeps every other rendering test valid.
 */
describe('SMuFL music font layer', () => {
  it('sizes one em to one staff', () => {
    // SMuFL fonts are drawn on a staff one em tall, which is what makes every glyph come out
    // at its engraved proportions with no scale factor anywhere.
    expect(STAFF_SPACES_PER_EM).toBe(4);
    expect(musicFontSize(10)).toBe(40);
    expect(musicFontSize(7.5)).toBe(30);
  });

  it('numbers the time-signature digits consecutively from U+E080', () => {
    expect(SMUFL.timeSigDigit(0)).toBe('\uE080');
    expect(SMUFL.timeSigDigit(4)).toBe('\uE084');
    expect(SMUFL.timeSigDigit(9)).toBe('\uE089');
  });

  describe('dynamic markings', () => {
    it('spells every dynamic the model carries', () => {
      for (const marking of ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sfz', 'fp']) {
        const spelled = dynamicToSmufl(marking);
        expect(spelled, marking).toBeDefined();
        expect(spelled!.length, marking).toBe(marking.length);
      }
    });

    it('uses the music font letters, not the text ones', () => {
      expect(dynamicToSmufl('mf')).toBe(`${SMUFL.dynamicMezzo}${SMUFL.dynamicForte}`);
    });

    it('refuses anything that is not spelled from the dynamic alphabet', () => {
      // "cresc." and "dolce" are words, and belong in the text font. Drawn from the dynamic
      // letters they would come out as a row of unrelated glyphs.
      expect(dynamicToSmufl('cresc.')).toBeUndefined();
      expect(dynamicToSmufl('dolce')).toBeUndefined();
      expect(dynamicToSmufl('pedal_down')).toBeUndefined();
      expect(dynamicToSmufl('')).toBeUndefined();
    });

    it('is case-insensitive, since a marking may be typed either way', () => {
      expect(dynamicToSmufl('MF')).toBe(dynamicToSmufl('mf'));
    });
  });

  describe('time-signature width', () => {
    const ls = 10;

    it('gives a plain meter about two staff spaces', () => {
      const width = timeSignatureNumeralWidth({ beats: 4, beatType: 4 }, ls);
      expect(width / ls).toBeCloseTo(1.88, 2);
    });

    it('doubles it for a two-digit numerator', () => {
      const width = timeSignatureNumeralWidth({ beats: 12, beatType: 8 }, ls);
      expect(width / ls).toBeCloseTo(3.76, 2);
    });

    it('counts the signs of an additive meter too', () => {
      // `2+2+3` is three numerals and two plus signs — nearly ten staff spaces, which is why
      // it has to be reserved rather than condensed into a plain meter's slot.
      const width = timeSignatureNumeralWidth({ beats: 7, beatType: 8, beatGroups: [2, 2, 3] }, ls);
      expect(width / ls).toBeCloseTo(3 * 1.88 + 2 * 2.0, 2);
    });

    it('reads the grouping, not the total', () => {
      const plain = timeSignatureNumeralWidth({ beats: 7, beatType: 8 }, ls);
      const additive = timeSignatureNumeralWidth(
        { beats: 7, beatType: 8, beatGroups: [2, 2, 3] },
        ls,
      );
      expect(additive).toBeGreaterThan(plain);
    });
  });

  it('reports the font as unavailable where there is no font loading', () => {
    // jsdom has none, so every renderer keeps its hand-drawn glyphs and every other rendering
    // test goes on measuring the same shapes it always did.
    expect(isMusicFontReady()).toBe(false);
  });

  it('names the family the loader registers', () => {
    expect(MUSIC_FONT_FAMILY).toBe('Bravura');
  });
});
