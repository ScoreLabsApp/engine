import { DOMParser } from '@xmldom/xmldom';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

/**
 * `EYE-R4`: a rest set on another voice's tie clears the tie, matching the side where the
 * tie curves in polyphony, while rests clear of the tie envelope are not lifted needlessly.
 */
describe('rest clearing across voice ties', () => {
  /** Where bar 2's rests stood from their staff's middle line before any of this. */
  const STANDARD_OFFSET = 9;

  it('clears a bar rest off a lower voice tie without touching uncolliding rests', () => {
    // 29 (Debussy), Fagot: bars 6-7 where upper voice rest meets lower voice held B tie
    const xml29 = fs.readFileSync(
      path.resolve(__dirname, '../fixtures/audit-library/29.xml'),
      'utf8',
    );
    const score29 = Score.fromJSON(new MusicXMLParser(new DOMParser()).parse(xml29));
    const partP7 = score29.parts.find((p) => p.id === 'P7' || p.name.includes('Fagot'))!;
    const miniScore29 = new Score('Debussy', '', { fifths: score29.keySignature.fifths }, [partP7]);
    const layout29 = calculateScoreLayout(miniScore29, DEFAULT_LAYOUT_CONFIG);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const renderer29 = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer29.render(miniScore29, layout29, 0);

    // Measure 7: the rest was cleared upward off line 4 (from 495 down into 477)
    let m7RestY = 0;
    let m7NoteY = 0;

    for (const sys of layout29.pages[0].systemLayouts) {
      for (const m of sys.staffLayouts[0].measureLayouts) {
        if (m.measureIndex === 6) {
          const r = m.noteLayouts.find((nl) => nl.noteSet.isRest)!;
          const n = m.noteLayouts.find((nl) => !nl.noteSet.isRest)!;
          m7RestY = r.y;
          m7NoteY = n.y;
        }
      }
    }
    expect(m7RestY).toBeLessThan(m7NoteY);

    // 41 (Bach): bar 2 rests in voice 1 sit below voice 0's up-stem tie and are not displaced
    const xml41 = fs.readFileSync(
      path.resolve(__dirname, '../fixtures/audit-library/41.xml'),
      'utf8',
    );
    const score41 = Score.fromJSON(new MusicXMLParser(new DOMParser()).parse(xml41));
    const layout41 = calculateScoreLayout(score41, DEFAULT_LAYOUT_CONFIG);
    const renderer41 = new ScoreRenderer(ctx, DEFAULT_LAYOUT_CONFIG);
    renderer41.render(score41, layout41, 0);

    const m2Layout = layout41.pages[0].systemLayouts[0].staffLayouts[0].measureLayouts[1];
    const m2Rests = m2Layout.noteLayouts.filter(
      (nl) => nl.noteSet.isRest && nl.restSharedWithVoice === undefined,
    );
    expect(m2Rests).toHaveLength(3);
    // The three rests in bar 2 sit at standard position, measured from their staff so that a
    // change in the system's height above does not read as a displaced rest. A rest that would
    // touch a notehead or tie at standard position steps one space further from the staff, as
    // `rest-crowds-note` asks for (0.6 of a space of air), so each one may be one space lower.
    const staffY = layout41.pages[0].systemLayouts[0].staffLayouts[0].y;
    const ls = DEFAULT_LAYOUT_CONFIG.staffLineSpacing;

    for (const r of m2Rests) {
      const offset = r.y - staffY;
      expect(offset).toBeGreaterThanOrEqual(STANDARD_OFFSET - 0.1);
      expect(offset).toBeLessThanOrEqual(STANDARD_OFFSET + ls + 0.1);
    }
  });
});
