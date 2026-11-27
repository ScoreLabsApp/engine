/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useEffect, useState } from 'react';

import { Accidental, Articulation, Bowing, Duration, Ornament } from '../../models/types';
import { paletteButtons } from '../config/paletteButtons';

/**
 * Bumped whenever the shape or the default bindings of a profile change in a way
 * that would leave a previously-persisted profile broken. Saved profiles from an
 * older version are discarded rather than merged — a half-migrated keymap is
 * harder to reason about than a reset one.
 */
export const SHORTCUT_PROFILE_VERSION = 2;

/**
 * The letter row is reserved for pitch entry: a-g type notes onto the staff, and
 * Shift+a-g add a pitch to the chord under the cursor. Nothing else may bind a
 * bare or shifted letter in that range, so accidentals live on +/-/= and the
 * ornament/articulation/bowing families live on Alt+letter.
 */
export const NOTE_LETTER_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const;

/**
 * Owned by the application shell rather than the score canvas, so that they keep
 * working in the piano-roll and kids views too. They are deliberately not
 * remappable: every one of them is an OS-level convention.
 */
export const RESERVED_KEY_STRINGS = ['z_Cmd', 'z_ShiftCmd', 'y_Cmd', 's_Cmd', 'f_Cmd'] as const;

export type SpecialAction =
  | 'play-pause'
  | 'delete'
  | 'move-left'
  | 'move-right'
  | 'pitch-up'
  | 'pitch-down'
  | 'select-extend-left'
  | 'select-extend-right'
  | 'navigate-up'
  | 'navigate-down'
  | 'cross-staff-up'
  | 'cross-staff-down'
  | 'cross-staff-reset'
  | 'toggle-dot'
  | 'rest-mode'
  | 'enharmonic'
  | 'repeat-selection'
  | 'slur'
  | 'tie'
  | 'flip'
  | 'toggle-repitch'
  | 'duration-up'
  | 'duration-down'
  | 'system-break'
  | 'page-break'
  | 'clear-selection'
  | 'shortcuts-dialog'
  | 'previous-bar'
  | 'next-bar'
  | 'score-start'
  | 'score-end'
  | 'extend-bar-left'
  | 'extend-bar-right'
  | 'go-to-bar'
  | 'remove-range'
  | 'filter-voice-1'
  | 'filter-voice-2'
  | 'filter-voice-3'
  | 'filter-voice-4'
  | 'paste-half'
  | 'paste-double'
  | TupletAction
  | IntervalAction;

/** Ctrl/Cmd+Alt+2–9: turn the selection into that tuplet. */
export type TupletAction = `tuplet-${2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;
/** Alt+2–9: add that interval above the note, as in MuseScore. */
export type IntervalAction = `interval-${2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

export const TUPLET_NUMBERS = [2, 3, 4, 5, 6, 7, 8, 9] as const;
export const INTERVAL_NUMBERS = [2, 3, 4, 5, 6, 7, 8, 9] as const;

export interface ShortcutProfile {
  id: string;
  name: string;
  version?: number;
  durations: Partial<Record<string, Duration>>;
  accidentals: Partial<Record<string, Accidental>>;
  articulations: Partial<Record<string, Articulation>>;
  ornaments: Partial<Record<string, Ornament>>;
  bowing: Partial<Record<string, Bowing>>;
  special: Partial<Record<string, SpecialAction>>;
}

export type ShortcutCategory = Exclude<keyof ShortcutProfile, 'id' | 'name' | 'version'>;

export const SHORTCUT_CATEGORIES: ShortcutCategory[] = [
  'durations',
  'accidentals',
  'articulations',
  'ornaments',
  'bowing',
  'special',
];

export const DEFAULT_SHORTCUTS: Record<string, SpecialAction> = {
  '.': 'toggle-dot',
  '0': 'rest-mode',
  j: 'enharmonic',
  r: 'repeat-selection',
  s: 'slur',
  ',': 'tie',
  X: 'flip',
  R: 'toggle-repitch',
  ']': 'duration-up',
  '[': 'duration-down',
  Delete: 'delete',
  Backspace: 'delete',
  ArrowLeft: 'move-left',
  ArrowRight: 'move-right',
  ArrowUp: 'pitch-up',
  ArrowDown: 'pitch-down',
  ArrowLeft_Shift: 'select-extend-left',
  ArrowRight_Shift: 'select-extend-right',
  ArrowUp_Alt: 'navigate-up',
  ArrowDown_Alt: 'navigate-down',
  ArrowUp_ShiftCmd: 'cross-staff-up',
  ArrowDown_ShiftCmd: 'cross-staff-down',
  Backspace_ShiftCmd: 'cross-staff-reset',
  Delete_ShiftCmd: 'cross-staff-reset',
  Enter: 'system-break',
  Enter_Cmd: 'page-break',
  ' ': 'play-pause',
  Escape: 'clear-selection',
  '?': 'shortcuts-dialog',
  ArrowLeft_Cmd: 'previous-bar',
  ArrowRight_Cmd: 'next-bar',
  Home_Cmd: 'score-start',
  End_Cmd: 'score-end',
  ArrowLeft_ShiftCmd: 'extend-bar-left',
  ArrowRight_ShiftCmd: 'extend-bar-right',
  // Sibelius's Go to Bar.
  g_AltCmd: 'go-to-bar',
  // MuseScore's Remove selected range.
  Backspace_Cmd: 'remove-range',
  Delete_Cmd: 'remove-range',
  // Sibelius filters voices on Ctrl+Shift+Alt+number.
  '1_ShiftAltCmd': 'filter-voice-1',
  '2_ShiftAltCmd': 'filter-voice-2',
  '3_ShiftAltCmd': 'filter-voice-3',
  '4_ShiftAltCmd': 'filter-voice-4',
  // MuseScore pastes at half/double speed on Ctrl+Shift+Q/W, but browsers keep those (quit,
  // close window) and never pass them to the page; these sit beside plain paste instead.
  v_AltCmd: 'paste-half',
  v_ShiftAltCmd: 'paste-double',
  // Ctrl/Cmd+number alone belongs to the browser (switching tabs) and never reaches the
  // page, so tuplets add Alt — the way web editors such as Google Docs place their
  // numbered shortcuts.
  ...Object.fromEntries(TUPLET_NUMBERS.map((n) => [`${n}_AltCmd`, `tuplet-${n}` as const])),
  ...Object.fromEntries(INTERVAL_NUMBERS.map((n) => [`${n}_Alt`, `interval-${n}` as const])),
};

const SHARED_SPECIAL = DEFAULT_SHORTCUTS;

export const defaultScoreLabsProfile: ShortcutProfile = {
  id: 'scorelabs',
  name: 'ScoreLabs (Default)',
  version: SHORTCUT_PROFILE_VERSION,
  durations: {
    '1': Duration.Whole,
    '2': Duration.Half,
    '3': Duration.Quarter,
    '4': Duration.Eighth,
    '5': Duration.Sixteenth,
    '6': Duration.ThirtySecond,
    '7': Duration.SixtyFourth,
    '8': Duration.OneHundredTwentyEighth,
    '9': Duration.TwoHundredFiftySixth,
  },
  // a-g are pitch entry, so the accidentals sit on the +/-/= cluster the way
  // Noteflight and Flat.io place them.
  accidentals: {
    '+': Accidental.Sharp,
    '-': Accidental.Flat,
    '=': Accidental.Natural,
    x: Accidental.DoubleSharp,
    x_Alt: Accidental.DoubleFlat,
  },
  articulations: {
    a_Alt: Articulation.Accent,
    t_Alt: Articulation.Tenuto,
    m_Alt: Articulation.Marcato,
    f_Alt: Articulation.Fermata,
    i_Alt: Articulation.Staccatissimo,
    s_Alt: Articulation.Staccato,
  },
  ornaments: {
    r_Alt: Ornament.Trill,
    o_Alt: Ornament.Mordent,
    o_ShiftAlt: Ornament.InvertedMordent,
    u_Alt: Ornament.Turn,
    u_ShiftAlt: Ornament.InvertedTurn,
  },
  bowing: {
    v_Alt: Bowing.DownBow,
    v_ShiftAlt: Bowing.UpBow,
  },
  special: { ...SHARED_SPECIAL },
};

export const museScoreProfile: ShortcutProfile = {
  ...defaultScoreLabsProfile,
  id: 'musescore',
  name: 'MuseScore',
  durations: {
    '1': Duration.SixtyFourth,
    '2': Duration.ThirtySecond,
    '3': Duration.Sixteenth,
    '4': Duration.Eighth,
    '5': Duration.Quarter,
    '6': Duration.Half,
    '7': Duration.Whole,
    '8': Duration.Breve,
    '9': Duration.Longa,
  },
  accidentals: {
    '+': Accidental.Sharp,
    '-': Accidental.Flat,
    '=': Accidental.Natural,
  },
  special: (() => {
    const base = { ...SHARED_SPECIAL };
    delete base[','];
    delete base['X'];
    return {
      ...base,
      t: 'tie',
      x: 'flip',
    };
  })(),
};

export const doricoProfile: ShortcutProfile = {
  ...defaultScoreLabsProfile,
  id: 'dorico',
  name: 'Dorico',
  durations: {
    '1': Duration.OneHundredTwentyEighth,
    '2': Duration.SixtyFourth,
    '3': Duration.ThirtySecond,
    '4': Duration.Sixteenth,
    '5': Duration.Eighth,
    '6': Duration.Quarter,
    '7': Duration.Half,
    '8': Duration.Whole,
    '9': Duration.Breve,
  },
  accidentals: {
    '+': Accidental.Sharp,
    '=': Accidental.Sharp,
    '-': Accidental.Flat,
    '0': Accidental.Natural,
    x: Accidental.DoubleSharp,
    x_Alt: Accidental.DoubleFlat,
  },
  special: (() => {
    const base = { ...SHARED_SPECIAL };
    delete base['0'];
    delete base[','];
    delete base['R'];
    return {
      ...base,
      ',': 'rest-mode' as const,
      t: 'tie' as const,
      l: 'toggle-repitch' as const,
    };
  })(),
};

export const sibeliusProfile: ShortcutProfile = {
  ...defaultScoreLabsProfile,
  id: 'sibelius',
  name: 'Sibelius',
  durations: {
    '1': Duration.ThirtySecond,
    '2': Duration.Sixteenth,
    '3': Duration.Eighth,
    '4': Duration.Quarter,
    '5': Duration.Half,
    '6': Duration.Whole,
    '7': Duration.Breve,
    '8': Duration.Longa,
    '9': Duration.SixtyFourth,
  },
  accidentals: {
    '+': Accidental.Sharp,
    '-': Accidental.Flat,
    '=': Accidental.Natural,
    x_ShiftAlt: Accidental.DoubleSharp,
    x_Alt: Accidental.DoubleFlat,
  },
  special: (() => {
    const base = { ...SHARED_SPECIAL };
    delete base[','];
    delete base['X'];
    return {
      ...base,
      t: 'tie' as const,
      x: 'flip' as const,
    };
  })(),
};

export const noteflightProfile: ShortcutProfile = {
  ...defaultScoreLabsProfile,
  id: 'noteflight',
  name: 'Noteflight',
  durations: {
    '1': Duration.Whole,
    '2': Duration.Half,
    '3': Duration.Quarter,
    '4': Duration.Eighth,
    '5': Duration.Sixteenth,
    '6': Duration.ThirtySecond,
    '7': Duration.SixtyFourth,
  },
  accidentals: {
    '+': Accidental.Sharp,
    '-': Accidental.Flat,
    '=': Accidental.Natural,
  },
  special: { ...SHARED_SPECIAL },
};

export const PRESETS = [
  defaultScoreLabsProfile,
  museScoreProfile,
  doricoProfile,
  sibeliusProfile,
  noteflightProfile,
];

/**
 * Canonical string for a key press, shared by the resolver and the remapping
 * dialog so the two can never disagree about what a binding is called.
 *
 * Shift is only recorded for keys that do not already encode it in `e.key`:
 * pressing Shift+3 reports "#" and Shift+b reports "B", so adding a suffix there
 * would produce a binding no key press can ever match. Named keys ("ArrowLeft")
 * and Alt combinations do need it, the latter because Alt rewrites `e.key` on
 * macOS and so has to be read from the physical `e.code` instead.
 */
export function buildKeyString(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey'>,
): string {
  const isCmd = e.metaKey || e.ctrlKey;
  const isAlt = e.altKey;
  const isShift = e.shiftKey;

  let base = e.key;

  if (isAlt) {
    // Alt+A arrives as "å" on macOS, so fall back to the physical key.
    const letter = /^Key([A-Z])$/.exec(e.code || '');
    const digit = /^Digit([0-9])$/.exec(e.code || '');
    if (letter) base = letter[1].toLowerCase();
    else if (digit) base = digit[1];
  }

  // A named key ("ArrowLeft") carries no case, and an Alt base was rebuilt from
  // e.code, so in both cases Shift has to be spelled out.
  const needsShiftSuffix = isShift && (base.length > 1 || isAlt);

  const suffix = `${needsShiftSuffix ? 'Shift' : ''}${isAlt ? 'Alt' : ''}${isCmd ? 'Cmd' : ''}`;
  return suffix ? `${base}_${suffix}` : base;
}

/** Human-readable rendering of a key string produced by {@link buildKeyString}. */
export function formatKeyString(keyStr: string): string {
  const isMac =
    typeof navigator !== 'undefined' && navigator.platform?.toUpperCase().indexOf('MAC') >= 0;
  const [base, suffix = ''] = keyStr.split('_');

  const parts: string[] = [];
  if (suffix.includes('Cmd')) parts.push(isMac ? '⌘' : 'Ctrl');
  if (suffix.includes('Alt')) parts.push(isMac ? '⌥' : 'Alt');
  if (suffix.includes('Shift')) parts.push(isMac ? '⇧' : 'Shift');

  const keyNames: Record<string, string> = {
    ' ': 'Space',
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Escape: 'Esc',
    Delete: 'Del',
  };

  parts.push(keyNames[base] || (base.length === 1 ? base.toUpperCase() : base));
  return parts.join(isMac ? '' : '+');
}

/** @deprecated Prefer {@link formatKeyString}, which understands full key strings. */
export function getShortcutLabel(key: string, modifiers?: { shift?: boolean; cmd?: boolean }) {
  const suffix = `${modifiers?.shift ? 'Shift' : ''}${modifiers?.cmd ? 'Cmd' : ''}`;
  return formatKeyString(suffix ? `${key}_${suffix}` : key);
}

const PALETTE_ID_TO_SPECIAL: Record<string, SpecialAction> = {
  rest: 'rest-mode',
  dot1: 'toggle-dot',
  tie: 'tie',
  slur: 'slur',
  enharmonic: 'enharmonic',
  flipDirection: 'flip',
  repitchMode: 'toggle-repitch',
  systemBreak: 'system-break',
  pageBreak: 'page-break',
};

const PALETTE_ID_TO_BOWING: Record<string, Bowing> = {
  upbow: Bowing.UpBow,
  downbow: Bowing.DownBow,
};

const findProfileKey = (
  map: Partial<Record<string, string>>,
  target: string,
): string | undefined => {
  for (const [key, val] of Object.entries(map)) {
    if (val === target) return formatKeyString(key);
  }
  return undefined;
};

/**
 * Resolves the human-readable shortcut for a palette item from the active
 * ShortcutProfile, so tooltips always match the user's chosen preset
 * (e.g. `5` for Quarter in MuseScore vs `3` in ScoreLabs).
 */
export function getShortcutForPaletteItem(
  profile: ShortcutProfile | undefined,
  item: { id: string; value?: unknown; shortcut?: string },
): string | undefined {
  if (!profile) return item.shortcut;

  const special = PALETTE_ID_TO_SPECIAL[item.id];
  if (special) return findProfileKey(profile.special, special);

  const bowing = PALETTE_ID_TO_BOWING[item.id];
  if (bowing) return findProfileKey(profile.bowing, bowing);

  if (typeof item.value === 'string') {
    const val = item.value;

    if (Object.values(Duration).includes(val as Duration)) {
      return findProfileKey(profile.durations, val);
    }
    if (Object.values(Accidental).includes(val as Accidental)) {
      return findProfileKey(profile.accidentals, val);
    }
    if (Object.values(Articulation).includes(val as Articulation)) {
      return findProfileKey(profile.articulations, val);
    }
    if (Object.values(Ornament).includes(val as Ornament)) {
      return findProfileKey(profile.ornaments, val);
    }
  }

  return item.shortcut;
}

export type ShortcutAction =
  | { type: 'duration'; value: Duration }
  | { type: 'accidental'; value: Accidental }
  | { type: 'articulation'; value: Articulation }
  | { type: 'ornament'; value: Ornament }
  | { type: 'bowing'; value: Bowing }
  | { type: 'special'; value: SpecialAction };

// Derived from the palette's `isAdvanced` flags, so a key never reaches a note
// the Basic palette hides.
const advancedValues = <T,>(group: string): T[] =>
  (paletteButtons[group] as { value?: unknown; isAdvanced?: boolean }[])
    .filter((item) => item.isAdvanced)
    .map((item) => item.value as T);

const ADVANCED_DURATIONS = advancedValues<Duration>('durations');
const ADVANCED_ACCIDENTALS = advancedValues<Accidental>('accidentals');
const ADVANCED_ARTICULATIONS = advancedValues<Articulation>('articulations');

/**
 * Maps a key press onto the action the active profile binds to it, or null when
 * nothing is bound. Pure, so the dispatch order in the canvas stays testable.
 */
export function resolveShortcut(
  keyStr: string,
  profile: ShortcutProfile,
  options: { advancedPalette?: boolean } = {},
): ShortcutAction | null {
  const { advancedPalette = false } = options;

  const duration = profile.durations[keyStr];

  if (duration) {
    if (!advancedPalette && ADVANCED_DURATIONS.includes(duration)) return null;
    return { type: 'duration', value: duration };
  }

  const accidental = profile.accidentals[keyStr];

  if (accidental) {
    if (!advancedPalette && ADVANCED_ACCIDENTALS.includes(accidental)) return null;
    return { type: 'accidental', value: accidental };
  }

  const articulation = profile.articulations[keyStr];

  if (articulation) {
    if (!advancedPalette && ADVANCED_ARTICULATIONS.includes(articulation)) return null;
    return { type: 'articulation', value: articulation };
  }

  const ornament = profile.ornaments[keyStr];

  if (ornament) {
    if (!advancedPalette) return null;
    return { type: 'ornament', value: ornament };
  }

  const bowing = profile.bowing[keyStr];

  if (bowing) {
    if (!advancedPalette) return null;
    return { type: 'bowing', value: bowing };
  }

  const special = profile.special[keyStr];
  if (special) return { type: 'special', value: special };

  return null;
}

/**
 * Special actions that answer to their bare key whether or not a modifier is
 * held, so a modified press falls back to the unmodified binding.
 *
 * Transposition needs it because its handler reads Shift (semitone), Cmd
 * (octave) and Alt+Shift (tablature fret) for itself. Duration stepping needs it
 * because Cmd+[ and Cmd+] have always been accepted aliases for [ and ].
 */
export const MODIFIER_TOLERANT_ACTIONS: SpecialAction[] = [
  'pitch-up',
  'pitch-down',
  'duration-up',
  'duration-down',
];

/**
 * Resolves a key press against the profile, retrying without modifiers for the
 * actions that tolerate them. This is what the canvas dispatches on.
 */
export function resolveKeyEvent(
  e: Parameters<typeof buildKeyString>[0],
  profile: ShortcutProfile,
  options: { advancedPalette?: boolean } = {},
): ShortcutAction | null {
  const direct = resolveShortcut(buildKeyString(e), profile, options);
  if (direct) return direct;

  const bare = resolveShortcut(e.key, profile, options);
  if (bare?.type === 'special' && MODIFIER_TOLERANT_ACTIONS.includes(bare.value)) return bare;

  return null;
}

/**
 * The key a profile binds to a special action, formatted for display, or null
 * when nothing is bound to it. The inverse of {@link resolveShortcut}, for UI
 * that wants to show the shortcut next to the button that does the same thing.
 *
 * Several keys can share an action (Delete and Backspace both delete); the
 * first in profile order wins, which is the one the profile lists as primary.
 */
export function findShortcutLabel(profile: ShortcutProfile, action: SpecialAction): string | null {
  const entry = Object.entries(profile.special).find(([, value]) => value === action);

  return entry ? formatKeyString(entry[0]) : null;
}

export interface ShortcutConflict {
  category: ShortcutCategory;
  actionValue: string;
}

/**
 * Everything the given key string already means, ignoring one binding so the
 * dialog can tell "this key is taken" apart from "this key is already mine".
 */
export function findConflicts(
  profile: ShortcutProfile,
  keyStr: string,
  ignore?: { category: ShortcutCategory; actionValue: string },
): ShortcutConflict[] {
  const conflicts: ShortcutConflict[] = [];

  const [base, suffix = ''] = keyStr.split('_');
  const isPlainOrShiftedLetter =
    NOTE_LETTER_KEYS.includes(base.toLowerCase() as (typeof NOTE_LETTER_KEYS)[number]) &&
    !suffix.includes('Alt') &&
    !suffix.includes('Cmd');

  if (isPlainOrShiftedLetter) {
    conflicts.push({ category: 'special', actionValue: 'note entry (A-G)' });
  }

  if ((RESERVED_KEY_STRINGS as readonly string[]).includes(keyStr)) {
    conflicts.push({ category: 'special', actionValue: 'application shortcut' });
  }

  for (const category of SHORTCUT_CATEGORIES) {
    const bindings = profile[category] as Record<string, string>;
    const bound = bindings?.[keyStr];
    if (!bound) continue;
    if (ignore && ignore.category === category && ignore.actionValue === bound) continue;
    conflicts.push({ category, actionValue: bound });
  }

  return conflicts;
}

interface ShortcutsContextType {
  activeProfile: ShortcutProfile;
  setPreset: (presetId: string) => void;
  updateKeybinding: (category: ShortcutCategory, actionValue: string, newKey: string) => void;
  getShortcutFor: (category: ShortcutCategory, actionValue: string) => string | undefined;
  getDurationShortcut: (duration: Duration) => string | undefined;
  getAccidentalShortcut: (accidental: Accidental) => string | undefined;
  getArticulationShortcut: (articulation: Articulation) => string | undefined;
  getOrnamentShortcut: (ornament: Ornament) => string | undefined;
  getBowingShortcut: (bowing: Bowing) => string | undefined;
}

export const ShortcutsContext = createContext<ShortcutsContextType | undefined>(undefined);

const STORAGE_KEY = 'scorelabs_shortcuts';

/**
 * Adds the default bindings of actions introduced after the profile was saved. A saved profile
 * keeps every choice it made: an action it already binds, or a key it already uses, is left
 * alone — so new shortcuts reach existing users without resetting their keymap.
 */
export function withNewDefaults(profile: ShortcutProfile): ShortcutProfile {
  const bound = new Set(Object.values(profile.special));
  const usedKeys = new Set(SHORTCUT_CATEGORIES.flatMap((c) => Object.keys(profile[c] ?? {})));
  const added = Object.entries(DEFAULT_SHORTCUTS).filter(
    ([key, action]) => !bound.has(action) && !usedKeys.has(key),
  );

  return added.length === 0
    ? profile
    : { ...profile, special: { ...profile.special, ...Object.fromEntries(added) } };
}

function loadProfile(): ShortcutProfile {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaultScoreLabsProfile;
    const parsed = JSON.parse(saved) as ShortcutProfile;
    // Profiles saved before the letter row was reserved for pitch entry bind
    // a/b/f to articulations and accidentals, which now collides with note
    // input. There is nothing safe to salvage, so start clean.
    if (parsed?.version !== SHORTCUT_PROFILE_VERSION) return defaultScoreLabsProfile;
    return withNewDefaults(parsed);
  } catch {
    return defaultScoreLabsProfile;
  }
}

export const ShortcutsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeProfile, setActiveProfile] = useState<ShortcutProfile>(loadProfile);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(activeProfile));
    } catch {
      // Private browsing and storage-blocked contexts simply do not persist.
    }
  }, [activeProfile]);

  const setPreset = (presetId: string) => {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (preset) setActiveProfile(preset);
  };

  const updateKeybinding = (category: ShortcutCategory, actionValue: string, newKey: string) => {
    setActiveProfile((prev) => {
      const newCategory = { ...prev[category] } as Record<string, unknown>;
      // Drop the previous key for this action so an action never has two.
      Object.keys(newCategory).forEach((key) => {
        if (newCategory[key] === actionValue) delete newCategory[key];
      });
      if (newKey) newCategory[newKey] = actionValue;
      return {
        ...prev,
        id: 'custom',
        name: 'Custom',
        version: SHORTCUT_PROFILE_VERSION,
        [category]: newCategory,
      };
    });
  };

  const getShortcutFor = (category: ShortcutCategory, actionValue: string) => {
    const bindings = activeProfile[category] as Record<string, string>;
    return Object.entries(bindings || {}).find(([, v]) => v === actionValue)?.[0];
  };

  return (
    <ShortcutsContext.Provider
      value={{
        activeProfile,
        setPreset,
        updateKeybinding,
        getShortcutFor,
        getDurationShortcut: (d) => getShortcutFor('durations', d),
        getAccidentalShortcut: (a) => getShortcutFor('accidentals', a),
        getArticulationShortcut: (a) => getShortcutFor('articulations', a),
        getOrnamentShortcut: (o) => getShortcutFor('ornaments', o),
        getBowingShortcut: (b) => getShortcutFor('bowing', b),
      }}
    >
      {children}
    </ShortcutsContext.Provider>
  );
};

export const useShortcuts = () => {
  const context = useContext(ShortcutsContext);

  if (!context) {
    throw new Error('useShortcuts must be used within a ShortcutsProvider');
  }
  return context;
};
