const BETA_AUDIO_STORAGE_KEY = 'scorelabs_beta_audio';

/**
 * Checks whether the Beta Audio features (per-instrument sound source selector in Mixer,
 * A-B loop & chord playback labs) are enabled.
 *
 * Enable via URL query (`?betaAudio=1` or `?beta=1`) or `localStorage.setItem('scorelabs_beta_audio', '1')`.
 * Disable via `?betaAudio=0` or `localStorage.removeItem('scorelabs_beta_audio')`.
 */
export function isBetaAudioEnabled(): boolean {
  if (typeof window === 'undefined') return false;

  try {
    const params = new URLSearchParams(window.location.search);
    const audioParam = params.get('betaAudio') ?? params.get('beta_audio');

    if (audioParam === '1' || audioParam === 'true') {
      window.localStorage.setItem(BETA_AUDIO_STORAGE_KEY, '1');
      return true;
    }
    if (audioParam === '0' || audioParam === 'false') {
      window.localStorage.removeItem(BETA_AUDIO_STORAGE_KEY);
      return false;
    }
    if (params.get('beta') === '1' || params.get('beta') === 'true') {
      return true;
    }
    return window.localStorage.getItem(BETA_AUDIO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setBetaAudioEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) window.localStorage.setItem(BETA_AUDIO_STORAGE_KEY, '1');
    else window.localStorage.removeItem(BETA_AUDIO_STORAGE_KEY);
  } catch {
    // Ignore storage quota / private mode errors.
  }
}
