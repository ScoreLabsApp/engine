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
import { ensureMusicFont } from '../../rendering/musicFont';

/**
 * `EYE-H4`: A text hairpin ("cresc. - - -", "dim. - - -") on the shared line between the hands
 * is reserved before curves are drawn, so slurs facing the gap turn outward (`clearOfSharedDynamics`)
 * and the stack engine keeps endpoints and curves clear of the text.
 */
describe('Text hairpin under slur (EYE-H4)', () => {
  it('turns a slur outward clear of a text hairpin on the shared dynamic line in 28.xml', async () => {
    const xml = fs.readFileSync(
      path.resolve(__dirname, '../fixtures/audit-library/28.xml'),
      'utf8',
    );
    const score = Score.fromJSON(new MusicXMLParser(new DOMParser()).parse(xml));
    const config = resolveViewLayoutConfig(
      score,
      { ...DEFAULT_LAYOUT_CONFIG, ...score.layoutConfig },
      undefined,
    );
    const layout = calculateScoreLayout(score, config);

    // Page 0 contains measures 9 (cresc.) and 14 (dim.)
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1000;
    probeCanvas.height = 1200;
    const probeCtx = probeCanvas.getContext('2d')!;

    if (!probeCtx.getTransform) {
      probeCtx.getTransform = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) as DOMMatrix;
    }

    const probe = createProbe(probeCtx);
    await ensureMusicFont();
    const pageRenderer = new ScoreRenderer(probe.ctx, config);
    pageRenderer.render(score, layout, 0);

    const ls = layout.layoutConfig?.staffLineSpacing ?? config.staffLineSpacing;
    const collisions = findCollisions(probe.ink, ls).filter(
      (c) =>
        (c.a === 'curve' && c.b === 'texthairpin') || (c.a === 'texthairpin' && c.b === 'curve'),
    );

    expect(collisions.length).toBe(0);
  });
});
