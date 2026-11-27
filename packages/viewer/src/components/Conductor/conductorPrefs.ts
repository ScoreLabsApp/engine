const CAMERA_INTRO_STORAGE_KEY = 'scorelabs_maestro_camera_intro_seen';

/** The camera intro is shown once per browser; after that the button asks the browser directly. */
export function hasSeenCameraIntro(): boolean {
  try {
    return localStorage.getItem(CAMERA_INTRO_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function rememberCameraIntro(): void {
  try {
    localStorage.setItem(CAMERA_INTRO_STORAGE_KEY, 'true');
  } catch {
    // Private mode: the intro shows again next time, which is harmless.
  }
}

export type StageView = '3d' | '2d';

const STAGE_VIEW_STORAGE_KEY = 'scorelabs_maestro_stage_view';

/** The 3D stage unless this browser asked for the flat one. */
export function savedStageView(): StageView {
  try {
    return localStorage.getItem(STAGE_VIEW_STORAGE_KEY) === '2d' ? '2d' : '3d';
  } catch {
    return '3d';
  }
}

export function rememberStageView(view: StageView): void {
  try {
    localStorage.setItem(STAGE_VIEW_STORAGE_KEY, view);
  } catch {
    // Private mode: the stage opens in 3D next time.
  }
}

export type StripZoom = number | 'fit';

/** The sizes the stand steps through, as a share of the normal staff size. */
export const STRIP_ZOOM_STEPS = [0.4, 0.5, 0.6, 0.75, 0.9, 1, 1.25, 1.5];

/** The next size up or down from `current`, which may sit between steps (a fitted size). */
export function nextStripZoom(current: number, direction: 1 | -1): number {
  if (direction > 0) return STRIP_ZOOM_STEPS.find((z) => z > current + 0.001) ?? current;
  return [...STRIP_ZOOM_STEPS].reverse().find((z) => z < current - 0.001) ?? current;
}

const STRIP_ZOOM_STORAGE_KEY = 'scorelabs_maestro_strip_zoom';

/** How big the music on the stand is: 'fit' (every part in view) unless someone chose a size. */
export function savedStripZoom(): StripZoom {
  try {
    const stored = localStorage.getItem(STRIP_ZOOM_STORAGE_KEY);
    const n = stored === null || stored === 'fit' ? NaN : Number(stored);
    return Number.isFinite(n) && n > 0 ? n : 'fit';
  } catch {
    return 'fit';
  }
}

export function rememberStripZoom(zoom: StripZoom): void {
  try {
    localStorage.setItem(STRIP_ZOOM_STORAGE_KEY, String(zoom));
  } catch {
    // Private mode: the stand opens fitted next time.
  }
}

/** Conduct: you beat time and the orchestra follows. Listen: it plays the score as written. */
export type StageMode = 'conduct' | 'listen';

const STAGE_MODE_STORAGE_KEY = 'scorelabs_maestro_mode';

/** Conducting unless this browser last chose to listen. */
export function savedStageMode(): StageMode {
  try {
    return localStorage.getItem(STAGE_MODE_STORAGE_KEY) === 'listen' ? 'listen' : 'conduct';
  } catch {
    return 'conduct';
  }
}

export function rememberStageMode(mode: StageMode): void {
  try {
    localStorage.setItem(STAGE_MODE_STORAGE_KEY, mode);
  } catch {
    // Private mode: the stage opens for conducting next time.
  }
}

/** Each mode explains itself once, the first time it's chosen. */
export const MODE_CARD_STORAGE_KEYS: Record<StageMode, string> = {
  conduct: 'scorelabs_maestro_card_conduct',
  listen: 'scorelabs_maestro_card_listen',
};

export function hasSeenModeCard(mode: StageMode): boolean {
  try {
    return localStorage.getItem(MODE_CARD_STORAGE_KEYS[mode]) === 'true';
  } catch {
    return true;
  }
}

export function rememberModeCard(mode: StageMode): void {
  try {
    localStorage.setItem(MODE_CARD_STORAGE_KEYS[mode], 'true');
  } catch {
    // Private mode: the card shows again next time.
  }
}
