import { expect, test } from '@playwright/test';
import fs from 'fs';

// Note: SCORE_TESTS_DIR should be relative to the workspace root or absolute.
// Here we use the path relative to the playwright.config.ts location (packages/viewer)
const SCORE_TESTS_DIR = './public/scores/score_tests';

// Get list of test scores
const testFiles = fs.existsSync(SCORE_TESTS_DIR)
  ? fs.readdirSync(SCORE_TESTS_DIR).filter((f) => f.endsWith('.json'))
  : [];

test.describe('Visual Regression: Score Rendering', () => {
  // Each of these loads the whole viewer app — module graph, React, the score, the music font
  // — and they run in parallel locally, where `workers` is left to the machine. Five cold app
  // loads at once comfortably pass the 30-second default on a busy machine, and the failure
  // that produces is a timeout in `page.evaluate`, not a pixel difference: the screenshot is
  // never taken, so `--update-snapshots` silently writes nothing and the baseline stays stale.
  // That is how four of these went a whole pass without being regenerated.
  test.describe.configure({ timeout: 90_000 });

  if (testFiles.length === 0) {
    test('no test files found', () => {
      console.warn('No test files found in', SCORE_TESTS_DIR);
    });
  }

  for (const file of testFiles) {
    test(`render score: ${file}`, async ({ page }) => {
      // 1. Visit the viewer with the specific score and testMode enabled
      // We also enforce paginated view for consistent single-page screenshots
      await page.goto(`/?score=scores/score_tests/${file}&testMode=true&view=paginated`);

      // 2. Wait for the canvas to signal it is rendered *and settled*.
      //
      // `data-rendered` alone is set on the first paint, which happens before the music font
      // has loaded — and the font changes the layout, not just the ink, because its glyphs are
      // different widths. Waiting only for that caught the page mid-transition, and the page
      // then settled differently from run to run: a stable pixel difference that looked like a
      // stale baseline and survived every regeneration. `data-music-font` is the settled
      // signal, so this waits for a fact rather than sleeping and hoping.
      const canvas = page.locator('canvas[data-rendered="true"][data-music-font="ready"]').first();
      await expect(canvas).toBeVisible({ timeout: 20000 });

      // 3. Ensure the rest of the page's fonts are loaded too.
      await page.evaluate(() => document.fonts.ready);

      // Give a tiny extra buffer for any post-render settling
      await page.waitForTimeout(500);

      // 4. Screenshot the canvas and compare with golden
      // Using .png as the suffix, Playwright will manage the platform-specific names
      // Absolute, and tight: these renders are deterministic on a pinned browser. The 2%
      // ratio this replaces was ~18,000 pixels of licence on a page — enough to absorb every
      // time signature on it changing shape and still report a pass.
      await expect(canvas).toHaveScreenshot(`${file}.png`, {
        maxDiffPixels: 10,
        animations: 'disabled',
      });
    });
  }
});
