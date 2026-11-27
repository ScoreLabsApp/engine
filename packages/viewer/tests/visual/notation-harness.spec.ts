import { expect, test } from '@playwright/test';

import { NOTATION_CASE_IDS } from '../../harness/notationCaseIds';

/**
 * A snapshot of every case in the notation harness.
 *
 * The five fixtures in `score-rendering.spec.ts` are whole pages of ordinary music, which is
 * the wrong shape of net for engraving work: a grace note beamed wrongly or a repeat ending
 * drawn over the wrong bars moves a handful of pixels on a page of hundreds, well inside the
 * diff tolerance. The harness cases are the opposite — each is one figure, cropped to the
 * system it is about and drawn oversampled, so the thing under test is most of the image.
 *
 * Each case is rendered on its own (`?case=ID`) rather than shooting one long page, so a
 * failure names the case and a change to one case cannot shift the others down the page.
 */
test.describe('Visual Regression: Notation Harness', () => {
  for (const id of NOTATION_CASE_IDS) {
    test(`harness case: ${id}`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(String(e)));

      await page.goto(`/harness/notation.html?case=${id}`);
      await page.waitForSelector('body[data-ready="true"]', { timeout: 30_000 });
      await page.evaluate(() => document.fonts.ready);

      const section = page.locator(`[id="case-${id}"]`);
      await expect(section).toBeVisible();

      // A case that throws renders its stack instead of a canvas. That is useful in the
      // browser and useless as a baseline, so it fails here rather than being snapshotted.
      await expect(section.locator('canvas')).toHaveCount(1);
      expect(errors, `page errors while rendering ${id}`).toEqual([]);

      // An absolute threshold, and a tight one. These are canvas renders pinned to one
      // browser and one platform, so they are deterministic; the only thing a tolerance buys
      // is the chance to miss something. It was a ratio of 1% to begin with, and swapping
      // every time signature from a serif numeral to an engraved one changed about 280 pixels
      // per case — a real change to every page, absorbed in full and reported as a pass.
      await expect(section).toHaveScreenshot(`${id}.png`, {
        maxDiffPixels: 10,
        animations: 'disabled',
      });
    });
  }
});
