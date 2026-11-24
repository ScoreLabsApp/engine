import { Clef } from '@scorelabs/core';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import {
  getClefWidth,
  getFontString,
  getKeySignatureWidth,
  measureText,
} from '../../layouts/LayoutUtils';

describe('LayoutUtils', () => {
  const config = DEFAULT_LAYOUT_CONFIG;
  const ls = config.staffLineSpacing;

  describe('getClefWidth', () => {
    it('should return correct width for Treble clef', () => {
      const width = getClefWidth(Clef.Treble, config);
      expect(width).toBeGreaterThan(0);
    });

    it('should return correct width for Bass clef', () => {
      const width = getClefWidth(Clef.Bass, config);
      expect(width).toBeGreaterThan(0);
    });

    it('should return correct width for Alto clef', () => {
      const width = getClefWidth(Clef.Alto, config);
      expect(width).toBe(ls * 3.2);
    });

    it('should return base width for unknown clef', () => {
      const width = getClefWidth('unknown' as unknown as Parameters<typeof getClefWidth>[0], config);
      expect(width).toBe(ls * 2.0);
    });
  });

  describe('getKeySignatureWidth', () => {
    it('should return 0 for C major (0 fifths)', () => {
      expect(getKeySignatureWidth(0, config)).toBe(0);
    });

    it('should return 0 for Percussion clef', () => {
      expect(getKeySignatureWidth(3, config, Clef.Percussion)).toBe(0);
    });

    it('should return correct width for 1 sharp', () => {
      const width = getKeySignatureWidth(1, config);
      expect(width).toBe(ls * 0.8);
    });

    it('should return correct width for 3 sharps', () => {
      const width = getKeySignatureWidth(3, config);
      expect(width).toBe(2 * config.staffLineSpacing * 0.9 + config.staffLineSpacing * 0.8);
    });
  });

  describe('getFontString', () => {
    const style = {
      fontFamily: 'serif',
      fontSize: 16,
      fontWeight: 'bold' as const,
      fontStyle: 'italic' as const,
    };

    it('should return standard font string', () => {
      const fontStr = getFontString(style, 'Standard');
      expect(fontStr).toBe('bold italic 16px serif');
    });

    it('should return Jazz font string', () => {
      const fontStr = getFontString(style, 'Jazz');
      expect(fontStr).toBe('bold italic 16px "Patrick Hand", cursive');
    });
  });

  describe('measureText', () => {
    it('should return 0 for empty text', () => {
      expect(measureText('', '16px serif')).toBe(0);
    });

    it('should measure text width (using mocked canvas)', () => {
      const originalCreate = document.createElement;
      document.createElement = ((tagName: string) => {
        if (tagName === 'canvas') {
          return {
            getContext: () => ({
              measureText: (text: string) => ({ width: text.length * 10 }),
              font: '',
            }),
          };
        }
        return originalCreate.call(document, tagName);
      }) as unknown as typeof document.createElement;

      const width = measureText('Hello', '16px serif');
      expect(width).toBe(50);

      document.createElement = originalCreate;
    });
  });
});
