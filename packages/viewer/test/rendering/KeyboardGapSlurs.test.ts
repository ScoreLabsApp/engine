import { DOMParser } from '@xmldom/xmldom';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { findCollisions } from '../../harness/inkCollisions';
import { createProbe } from '../../harness/inkProbe';
import { MusicXMLParser } from '../../importers/MusicXMLParser';
import { resolveViewLayoutConfig } from '../../layouts';
import { DEFAULT_LAYOUT_CONFIG } from '../../layouts/LayoutConfig';
import { calculateScoreLayout } from '../../layouts/ScoreLayout';
import { Score } from '../../models/Score';
import { ScoreRenderer } from '../../rendering/ScoreRenderer';

describe('Keyboard gap slurs in 35.xml (Faure Elegie)', () => {
  it('inspects slurs and collisions in 35.xml measure 2', () => {
    const xml = fs.readFileSync(
      path.resolve(__dirname, '../fixtures/audit-library/35.xml'),
      'utf8',
    );
    const score = Score.fromJSON(new MusicXMLParser(new DOMParser()).parse(xml));
    const config = resolveViewLayoutConfig(
      score,
      { ...DEFAULT_LAYOUT_CONFIG, ...score.layoutConfig },
      undefined,
    );
    const layout = calculateScoreLayout(score, config);

    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1000;
    probeCanvas.height = 1200;
    const probeCtx = probeCanvas.getContext('2d')!;

    if (!probeCtx.getTransform) {
      probeCtx.getTransform = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) as DOMMatrix;
    }

    const probe = createProbe(probeCtx);
    const pageRenderer = new ScoreRenderer(probe.ctx, config);
    pageRenderer.render(score, layout, 0);

    const ls = layout.layoutConfig?.staffLineSpacing ?? config.staffLineSpacing;
    const collisions = findCollisions(probe.ink, ls).filter((c) => c.rule !== 'mark-in-staff');

    // Collisions check (ignoring benign partname-on-staffline at page margin)
    expect(collisions).toHaveLength(0);

    // Verify Measure 2 slurs on Part 1 (Piano)
    const m2TrebleSlur = probe.ink.find(
      (ink) => ink.cat === 'curve' && ink.x1 >= 480 && ink.x2 <= 740 && ink.y2 < 250,
    );
    const m2BassSlur = probe.ink.find(
      (ink) => ink.cat === 'curve' && ink.x1 >= 480 && ink.x2 <= 740 && ink.y1 > 350,
    );

    // Both hands' slurs turn outward clear of the gap: RH curves up above treble staff,
    // LH curves down below bass staff, matching measure 1 and eliminating the cross in the gap.
    expect(m2TrebleSlur).toBeDefined();
    expect(m2BassSlur).toBeDefined();

    const m2GapSlur = probe.ink.find(
      (ink) =>
        ink.cat === 'curve' && ink.x1 >= 480 && ink.x2 <= 740 && ink.y1 >= 276 && ink.y2 <= 328,
    );
    expect(m2GapSlur).toBeUndefined();
  });

  it('leaves Moonlight Sonata (46.xml) cross-staff triplets and slurs intact', () => {
    const xml = fs.readFileSync(
      path.resolve(__dirname, '../fixtures/audit-library/46.xml'),
      'utf8',
    );
    const score = Score.fromJSON(new MusicXMLParser(new DOMParser()).parse(xml));
    const config = resolveViewLayoutConfig(
      score,
      { ...DEFAULT_LAYOUT_CONFIG, ...score.layoutConfig },
      undefined,
    );
    const layout = calculateScoreLayout(score, config);

    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1000;
    probeCanvas.height = 1200;
    const probeCtx = probeCanvas.getContext('2d')!;

    if (!probeCtx.getTransform) {
      probeCtx.getTransform = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) as DOMMatrix;
    }

    const probe = createProbe(probeCtx);
    const pageRenderer = new ScoreRenderer(probe.ctx, config);
    pageRenderer.render(score, layout, 0);

    const ls = layout.layoutConfig?.staffLineSpacing ?? config.staffLineSpacing;
    // rest-crowds-note reads glyph paths that jsdom leaves in their own local coordinates, so
    // rests and noteheads it cannot place pile up at the origin. The browser harness places them.
    const collisions = findCollisions(probe.ink, ls).filter(
      (c) => c.rule !== 'mark-in-staff' && c.rule !== 'rest-crowds-note',
    );
    expect(collisions).toHaveLength(0);

    // Staves distance on system 0: verify it matches baseline layout. 94.71 since the layout
    // reserves each stem the way it is drawn: the right hand's triplets are beamed stems up,
    // and the upper notes of each had a down-stem reserved into the gap between the hands.
    const sys0 = layout.pages[0].systemLayouts[0];
    const staffGap = sys0.staffLayouts[1].y - sys0.staffLayouts[0].y;
    expect(staffGap).toBeCloseTo(94.71, 1);
  });
});
