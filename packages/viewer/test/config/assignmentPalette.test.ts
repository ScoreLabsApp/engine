import { describe, expect, it } from 'vitest';

import { resolveSubmenuItems } from '../../src/components/Toolbar/paletteResolver';
import { paletteSubmenus } from '../../src/config/paletteButtons';
import { viewerTranslations } from '../../src/i18n/translations';

/** A toolbar with every handler wired, so nothing is dropped for lack of one. */
const props = (assignmentWork?: 'student' | 'review') =>
  new Proxy({ assignmentWork } as Record<string, unknown>, {
    get: (target, key) => {
      if (typeof key === 'string' && key in target) return target[key];
      if (typeof key === 'string' && key.startsWith('on')) return () => {};
      return undefined;
    },
  }) as never;

const ids = Object.values(paletteSubmenus)
  .flat()
  .flatMap((submenu) => submenu.items);

const shown = (assignmentWork?: 'student' | 'review') =>
  new Set(
    resolveSubmenuItems(ids, props(assignmentWork), {
      advancedPalette: true,
      t: viewerTranslations.en as unknown as Record<string, string>,
    }).map((item) => item.id),
  );

describe('the palette in assignment work', () => {
  const scoreWide = ['manageInstruments', 'transposeScore', 'scoreInfo', 'duplicateScore'];

  it('offers the score-wide controls outside an assignment', () => {
    const everything = shown();
    for (const id of [...scoreWide, 'saveScore']) expect(everything.has(id)).toBe(true);
  });

  it('leaves them out of a student’s copy, which they still save', () => {
    const student = shown('student');
    for (const id of scoreWide) expect(student.has(id)).toBe(false);
    expect(student.has('saveScore')).toBe(true);
  });

  it('leaves saving out too for a teacher reviewing it', () => {
    expect(shown('review').has('saveScore')).toBe(false);
  });
});
