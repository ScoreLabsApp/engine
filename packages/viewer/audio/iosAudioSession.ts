/**
 * iOS / iPadOS WebKit (Mobile Safari & WKWebView) Web Audio unlock and session routing helpers.
 *
 * Addresses three WebKit-specific failure modes on physical iPhones and iPads:
 * 1. Ring/Silent switch muting (`WebKit Bug #216879`): Web Audio defaults to the `ambient`
 *    session category inside WebKit's out-of-process GPU daemon, silencing Tone.js whenever
 *    the hardware Silent Mode switch is active unless `navigator.audioSession.type = 'playback'`
 *    (iOS 17+) or an HTML5 `<audio>` media element (iOS 15/16) promotes the session.
 * 2. `standardized-audio-context` `_state = 'suspended'` deadlock when `nativeAudioContext.state`
 *    starts `'running'` in `WKWebView` without firing a `'statechange'` event, which otherwise
 *    causes `Tone.start()` (`AudioContext.resume()`) to await forever.
 * 3. WebKit's non-standard `'interrupted'` `AudioContextState` after lock-screen, Siri, phone
 *    call, or app-switching interruptions, plus synchronous 1-sample buffer priming within a
 *    user gesture.
 */

export type WebAudioSessionType = 'auto' | 'playback' | 'play-and-record' | 'ambient';

interface NavigatorAudioSession {
  type: WebAudioSessionType;
}

interface NavigatorWithAudioSession {
  audioSession?: NavigatorAudioSession;
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}

interface AudioContextLike {
  state?: string;
  resume?: () => Promise<void>;
  destination?: AudioNode;
  createBuffer?: (numberOfChannels: number, length: number, sampleRate: number) => AudioBuffer;
  createBufferSource?: () => AudioBufferSourceNode;
}

interface StandardizedWrapperLike extends AudioContextLike {
  _state?: string | null;
  _nativeAudioContext?: AudioContextLike;
  _nativeContext?: AudioContextLike;
}

// Minimal 46-byte 1-sample 8kHz 16-bit mono PCM silent WAV file for iOS < 17 fallback
const SILENT_WAV_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x26, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20,
  0x10, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x40, 0x1f, 0x00, 0x00, 0x80, 0x3e, 0x00, 0x00,
  0x02, 0x00, 0x10, 0x00, 0x64, 0x61, 0x74, 0x61, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00,
]);

let legacyHtmlAudioUnlocked = false;

function isAppleTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as unknown as NavigatorWithAudioSession;
  const ua = nav.userAgent ?? '';
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1;
}

/**
 * Sets WebKit's W3C `navigator.audioSession.type` when supported (iOS/iPadOS 17+).
 * When `preserveRecord` is true, an active `'play-and-record'` microphone session is kept intact.
 */
export function setWebAudioSessionType(
  type: WebAudioSessionType,
  preserveRecord: boolean = true,
): boolean {
  if (typeof navigator === 'undefined') return false;
  const session = (navigator as unknown as NavigatorWithAudioSession).audioSession;
  if (!session) return false;

  try {
    if (preserveRecord && type === 'playback' && session.type === 'play-and-record') {
      return true;
    }
    if (session.type !== type) {
      session.type = type;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Ensures WebKit's media session ignores the hardware Ring/Silent switch during score playback.
 * Uses `navigator.audioSession.type = 'playback'` on iOS 17+, falling back to a one-shot silent
 * HTML5 `<audio>` play on iOS 15/16 inside a user gesture.
 */
export function ensurePlaybackAudioSessionSync(): void {
  const handledByAudioSessionApi = setWebAudioSessionType('playback', true);
  if (handledByAudioSessionApi || legacyHtmlAudioUnlocked) return;
  if (!isAppleTouchDevice() || typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }
  if (typeof URL.createObjectURL !== 'function') return;

  try {
    const blob = new Blob([SILENT_WAV_BYTES], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const el = document.createElement('audio');
    el.setAttribute('playsinline', 'true');
    el.setAttribute('webkit-playsinline', 'true');
    el.preload = 'auto';
    el.src = url;
    const cleanup = () => {
      URL.revokeObjectURL(url);
      el.removeAttribute('src');
    };

    const playPromise = el.play();

    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          legacyHtmlAudioUnlocked = true;
          setTimeout(cleanup, 250);
        })
        .catch(() => {
          cleanup();
        });
    } else {
      legacyHtmlAudioUnlocked = true;
      setTimeout(cleanup, 250);
    }
  } catch {
    // Ignore fallback errors in non-DOM test environments.
  }
}

/**
 * Unwraps `standardized-audio-context` (used by Tone.js) to reach the underlying native WebKit
 * `AudioContext`, clears any stuck `_state = 'suspended'` wrapper deadlock, resumes from both
 * `'suspended'` and WebKit's `'interrupted'` states, and primes a 1-frame silent buffer
 * synchronously inside the current user gesture.
 */
export function unlockRawAudioContextSync(rawContext: unknown): void {
  ensurePlaybackAudioSessionSync();
  if (!rawContext || typeof rawContext !== 'object') return;

  const wrapper = rawContext as StandardizedWrapperLike;
  const nativeCtx: AudioContextLike =
    wrapper._nativeAudioContext ?? wrapper._nativeContext ?? wrapper;

  // Break standardized-audio-context Bug #34 deadlock in WKWebView where nativeCtx starts
  // 'running' and never emits 'statechange', leaving wrapper._state stuck at 'suspended'.
  if (wrapper._state === 'suspended' && nativeCtx.state === 'running') {
    wrapper._state = null;
  }

  if (nativeCtx.state !== 'running') {
    try {
      const p = nativeCtx.resume?.();

      if (p && typeof p.catch === 'function') {
        void p.catch(() => {});
      }
    } catch {
      // Ignore synchronous WebKit state errors outside gestures.
    }

    // Prime WebKit's hardware output unit synchronously with a 1-sample silent buffer.
    if (
      typeof nativeCtx.createBuffer === 'function' &&
      typeof nativeCtx.createBufferSource === 'function' &&
      nativeCtx.destination
    ) {
      try {
        const buffer = nativeCtx.createBuffer(1, 1, 22050);
        const source = nativeCtx.createBufferSource();
        source.buffer = buffer;
        source.connect(nativeCtx.destination);
        source.start(0);
      } catch {
        // Ignore if destination/source is mocked or unavailable.
      }
    }
  }

  if (wrapper !== nativeCtx && wrapper.state !== 'running') {
    if (wrapper._state === 'suspended' && nativeCtx.state === 'running') {
      wrapper._state = null;
    } else {
      try {
        const p = wrapper.resume?.();

        if (p && typeof p.catch === 'function') {
          void p.catch(() => {});
        }
      } catch {
        // Ignore wrapper resume errors.
      }
    }
  }
}
