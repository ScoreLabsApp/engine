export enum ViewMode {
  Paginated = 'paginated',
  Flow = 'flow',
  Performance = 'performance',
  PianoRoll = 'piano-roll',
  Strip = 'strip',
  Maestro = 'maestro',
  /** Pageless: the page's width, with every system on one sheet that grows downwards. */
  Scroll = 'scroll',
}

/**
 * The modes that are ways of laying out the page, and so worth reopening a score in.
 * Maestro and the piano roll are experiences entered on purpose, not a reading preference.
 */
export const PERSISTED_VIEW_MODES: readonly ViewMode[] = [
  ViewMode.Flow,
  ViewMode.Paginated,
  ViewMode.Strip,
  ViewMode.Scroll,
  ViewMode.Performance,
];

export function isPersistedViewMode(value: unknown): value is ViewMode {
  return PERSISTED_VIEW_MODES.includes(value as ViewMode);
}
