import { describe, expect, it } from 'vitest';

import { Accidental, Articulation, Bowing, Duration, Ornament } from '../../models/types';
import {
  NOTE_LETTER_KEYS,
  PRESETS,
  RESERVED_KEY_STRINGS,
  SHORTCUT_CATEGORIES,
  type ShortcutProfile,
  buildKeyString,
  defaultScoreLabsProfile,
  findConflicts,
  formatKeyString,
  resolveKeyEvent,
  resolveShortcut,
} from '../../src/contexts/ShortcutsContext';

type KeyInit = {
  key: string;
  code?: string;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
};

const press = (init: KeyInit) =>
  buildKeyString({
    code: '',
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ctrlKey: false,
    ...init,
  });

describe('buildKeyString', () => {
  it('does not add a Shift suffix to characters that already encode it', () => {
    // Regression: these all used to resolve to "<key>_Shift", which no binding
    // could ever match, so sharp had no working keyboard shortcut at all.
    expect(press({ key: '#', code: 'Digit3', shiftKey: true })).toBe('#');
    expect(press({ key: 'B', code: 'KeyB', shiftKey: true })).toBe('B');
    expect(press({ key: '+', code: 'Equal', shiftKey: true })).toBe('+');
    expect(press({ key: '?', code: 'Slash', shiftKey: true })).toBe('?');
  });

  it('spells out Shift for named keys, which carry no case', () => {
    expect(press({ key: 'ArrowLeft', code: 'ArrowLeft', shiftKey: true })).toBe('ArrowLeft_Shift');
    expect(press({ key: 'ArrowLeft', code: 'ArrowLeft' })).toBe('ArrowLeft');
  });

  it('reads Alt combinations from the physical key', () => {
    // macOS reports Alt+A as "å", so e.key alone cannot identify the binding.
    expect(press({ key: 'å', code: 'KeyA', altKey: true })).toBe('a_Alt');
    expect(press({ key: 'Å', code: 'KeyA', altKey: true, shiftKey: true })).toBe('a_ShiftAlt');
  });

  it('combines modifiers in a stable order', () => {
    expect(press({ key: 'z', code: 'KeyZ', metaKey: true })).toBe('z_Cmd');
    expect(press({ key: 'z', code: 'KeyZ', metaKey: true, shiftKey: true })).toBe('z_Cmd');
    expect(press({ key: 'Z', code: 'KeyZ', metaKey: true, shiftKey: true })).toBe('Z_Cmd');
    expect(press({ key: 'Enter', code: 'Enter', metaKey: true })).toBe('Enter_Cmd');
  });

  it('round-trips through the display formatter', () => {
    expect(formatKeyString('ArrowUp')).toBe('↑');
    expect(formatKeyString('a_Alt')).toContain('A');
  });
});

describe('default profile', () => {
  it('leaves the letter row free for note entry', () => {
    // a/b/f used to be bound to accent, flat and fermata while the canvas also
    // read them as pitches A, B and F — both handlers ran and the last writer won.
    for (const profile of PRESETS) {
      for (const category of SHORTCUT_CATEGORIES) {
        for (const keyStr of Object.keys(profile[category])) {
          const [base, suffix = ''] = keyStr.split('_');
          const isLetter = (NOTE_LETTER_KEYS as readonly string[]).includes(base.toLowerCase());
          const isBare = !suffix.includes('Alt') && !suffix.includes('Cmd');
          expect(
            isLetter && isBare,
            `${profile.id} binds "${keyStr}" in ${category}, shadowing note entry`,
          ).toBe(false);
        }
      }
    }
  });

  it('binds each key to at most one action', () => {
    for (const profile of PRESETS) {
      const seen = new Map<string, string>();

      for (const category of SHORTCUT_CATEGORIES) {
        for (const [keyStr, action] of Object.entries(profile[category])) {
          const previous = seen.get(keyStr);
          expect(previous, `${profile.id}: "${keyStr}" is both ${previous} and ${action}`).toBe(
            undefined,
          );
          seen.set(keyStr, String(action));
        }
      }
    }
  });

  it('never binds a shortcut the application shell owns', () => {
    for (const profile of PRESETS) {
      for (const category of SHORTCUT_CATEGORIES) {
        for (const keyStr of Object.keys(profile[category])) {
          expect((RESERVED_KEY_STRINGS as readonly string[]).includes(keyStr)).toBe(false);
        }
      }
    }
  });

  it('has a reachable binding for every accidental it declares', () => {
    const sharp = Object.entries(defaultScoreLabsProfile.accidentals).find(
      ([, v]) => v === Accidental.Sharp,
    );
    expect(sharp?.[0]).toBe('+');
    expect(resolveShortcut('+', defaultScoreLabsProfile)).toEqual({
      type: 'accidental',
      value: Accidental.Sharp,
    });
  });
});

describe('resolveShortcut', () => {
  const profile = defaultScoreLabsProfile;

  it('resolves each family', () => {
    expect(resolveShortcut('3', profile)).toEqual({
      type: 'duration',
      value: Duration.Quarter,
    });
    expect(resolveShortcut('a_Alt', profile)).toEqual({
      type: 'articulation',
      value: Articulation.Accent,
    });
    expect(resolveShortcut('ArrowUp', profile)).toEqual({ type: 'special', value: 'pitch-up' });
    expect(resolveShortcut('ArrowUp_Alt', profile)).toEqual({
      type: 'special',
      value: 'navigate-up',
    });
  });

  it('hides advanced notation behind the advanced palette', () => {
    expect(resolveShortcut('r_Alt', profile)).toBeNull();
    expect(resolveShortcut('r_Alt', profile, { advancedPalette: true })).toEqual({
      type: 'ornament',
      value: Ornament.Trill,
    });
    expect(resolveShortcut('v_Alt', profile, { advancedPalette: true })).toEqual({
      type: 'bowing',
      value: Bowing.DownBow,
    });
    expect(resolveShortcut('9', profile)).toBeNull();
  });

  it('returns null for unbound keys', () => {
    expect(resolveShortcut('a', profile)).toBeNull();
    expect(resolveShortcut('q', profile)).toBeNull();
  });

  it('honours a remapped key', () => {
    const custom: ShortcutProfile = {
      ...profile,
      durations: { w: Duration.Whole },
    };
    expect(resolveShortcut('w', custom)).toEqual({ type: 'duration', value: Duration.Whole });
    expect(resolveShortcut('1', custom)).toBeNull();
  });
});

describe('findConflicts', () => {
  it('reports a key already bound in another category', () => {
    const conflicts = findConflicts(defaultScoreLabsProfile, '.');
    expect(conflicts.map((c) => c.actionValue)).toContain('toggle-dot');
  });

  it('ignores the binding being edited', () => {
    expect(
      findConflicts(defaultScoreLabsProfile, '.', {
        category: 'special',
        actionValue: 'toggle-dot',
      }),
    ).toEqual([]);
  });

  it('protects the letter row and the application shortcuts', () => {
    expect(findConflicts(defaultScoreLabsProfile, 'c')).toHaveLength(1);
    expect(findConflicts(defaultScoreLabsProfile, 'C')).toHaveLength(1);
    expect(findConflicts(defaultScoreLabsProfile, 'z_Cmd')).toHaveLength(1);
    // Alt and Cmd lift the letter reservation, since note entry ignores them.
    expect(findConflicts(defaultScoreLabsProfile, 'c_Alt')).toEqual([]);
  });
});

describe('resolveKeyEvent', () => {
  const profile = defaultScoreLabsProfile;
  const ev = (init: KeyInit) => ({
    code: '',
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ctrlKey: false,
    ...init,
  });

  it('keeps Cmd+[ and Cmd+] stepping the duration', () => {
    // Regression: before the shortcut profile drove dispatch, the bracket branch
    // had no Cmd guard, so both the bare and the Cmd form stepped the duration.
    for (const mods of [{}, { metaKey: true }, { ctrlKey: true }]) {
      expect(resolveKeyEvent(ev({ key: ']', code: 'BracketRight', ...mods }), profile)).toEqual({
        type: 'special',
        value: 'duration-up',
      });
      expect(resolveKeyEvent(ev({ key: '[', code: 'BracketLeft', ...mods }), profile)).toEqual({
        type: 'special',
        value: 'duration-down',
      });
    }
  });

  it('lets transposition see its own modifiers', () => {
    for (const mods of [{}, { shiftKey: true }, { metaKey: true }]) {
      expect(resolveKeyEvent(ev({ key: 'ArrowUp', code: 'ArrowUp', ...mods }), profile)).toEqual({
        type: 'special',
        value: 'pitch-up',
      });
    }
  });

  it('does not let a modifier leak into actions that are not tolerant of one', () => {
    // Alt+Up is staff navigation, and must not fall back to transposition.
    expect(resolveKeyEvent(ev({ key: 'ArrowUp', code: 'ArrowUp', altKey: true }), profile)).toEqual(
      {
        type: 'special',
        value: 'navigate-up',
      },
    );
    // Cmd+. must not toggle the dot, and Cmd+J must not respell the note.
    expect(resolveKeyEvent(ev({ key: '.', code: 'Period', metaKey: true }), profile)).toBeNull();
    expect(resolveKeyEvent(ev({ key: 'j', code: 'KeyJ', metaKey: true }), profile)).toBeNull();
  });

  it('resolves an unmodified press exactly as the key string would', () => {
    expect(resolveKeyEvent(ev({ key: '3', code: 'Digit3' }), profile)).toEqual({
      type: 'duration',
      value: Duration.Quarter,
    });
  });
});
