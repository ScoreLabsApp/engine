import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { CASES, caseIdMismatch } from '../../harness/notation';
import { NOTATION_CASE_IDS } from '../../harness/notationCaseIds';

/**
 * The notation harness and the list the visual suite enumerates have to agree.
 *
 * The suite runs in Node and cannot import the harness, so the ids are declared twice. This is
 * what stops the second copy going stale: add a case and forget its id and the case would be
 * rendered in the browser but never snapshotted — a hole in the net that nothing else reports.
 */
describe('notation harness cases', () => {
  it('declares every case id the harness renders, in order', () => {
    expect(caseIdMismatch()).toBeUndefined();
  });

  it('has a unique id for every case', () => {
    expect(new Set(NOTATION_CASE_IDS).size).toBe(NOTATION_CASE_IDS.length);
  });

  it('builds every case without throwing', () => {
    // The harness catches a build error and renders the stack, which is right in the browser
    // and would leave the visual suite snapshotting an error message. This catches it first.
    for (const c of CASES) {
      expect(() => c.build(), `case ${c.id}`).not.toThrow();
    }
  });

  it('gives every case a title and a note explaining what it is for', () => {
    for (const c of CASES) {
      expect(c.title.length, `case ${c.id}`).toBeGreaterThan(0);
      expect(c.note.length, `case ${c.id}`).toBeGreaterThan(0);
    }
  });

  /**
   * The baselines are written by Playwright on a developer's machine and are platform-named,
   * so they cannot be regenerated in the unit suite. What the unit suite *can* do — on any
   * platform, with no browser — is notice that a case has no baseline at all, which is the
   * hole that let the last engraving pass go a month without a working net.
   */
  it('has a visual baseline for every case', () => {
    const dir = join(import.meta.dirname, '../../tests/visual/notation-harness.spec.ts-snapshots');
    const missing = NOTATION_CASE_IDS.filter(
      (id) => !existsSync(join(dir, `${id}-chromium-darwin.png`)),
    );

    expect(
      missing,
      'run `npm run test:visual:update --workspace=@scorelabs/viewer` to write them',
    ).toEqual([]);
  });
});
