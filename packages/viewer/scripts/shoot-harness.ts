/**
 * Screenshot each case of a harness page to its own PNG, so the rendering can be looked at
 * without a browser in the loop.
 *
 *   npx tsx scripts/shoot-harness.ts <outDir> [caseIdPrefix] [page] [extraQuery]
 *
 * Expects the viewer's dev server on :3000 (`npm run dev`). Each `.case` section is shot on
 * its own and named after its id, which is what makes a run diff-able against the last one.
 * `extraQuery` is appended to the page's query string — see `harness/notation.ts` for the
 * parameters it understands (`ls`, `perLine`, `systems`).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [outDir, prefix = '', pageName = 'notation', extra = ''] = process.argv.slice(2);

if (!outDir) {
  console.error('usage: npx tsx scripts/shoot-harness.ts <outDir> [caseIdPrefix] [page] [query]');
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

const errors: string[] = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(`http://localhost:3000/harness/${pageName}.html?only=${prefix}&${extra}`, {
  waitUntil: 'networkidle',
});
// Set once every case has painted; a case that throws still renders its stack, so a timeout
// here means the page itself never loaded rather than that one case failed.
await page.waitForSelector('body[data-ready="true"]', { timeout: 30_000 }).catch(() => {});

const ids = await page.$$eval('.case', (els) => els.map((e) => e.id));

for (const id of ids) {
  const el = await page.$(`[id="${id}"]`);
  if (el) await el.screenshot({ path: join(outDir, `${id}.png`) });
}

console.log(`shot ${ids.length} cases -> ${outDir}`);

if (errors.length) {
  console.log('--- page errors ---');
  for (const e of errors) console.log(e);
}

await browser.close();
