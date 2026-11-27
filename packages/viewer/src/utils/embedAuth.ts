/**
 * Auth handshake between the viewer and the page embedding it.
 *
 * The viewer used to take `accessToken` and `jwtToken` straight off its own query string,
 * which meant the host page had to put a JWT into an iframe `src` — and therefore into
 * browser history, the referrer chain, and any logging that records URLs.
 *
 * Instead the viewer asks its embedder for credentials over `postMessage`. The asymmetry
 * matters: the *request* carries no secret and may go to `'*'`, but the *reply* carries a
 * JWT and is only ever accepted from the real embedder.
 */

export interface EmbedAuth {
  /** Subscription tier supplied by the trusted embedder (`'free'` or `'premium'`). */
  userTier?: 'free' | 'premium';
  /**
   * Real JWT, used as the Authorization bearer for ScoreLabs API calls. Null on ScoreLabs' own
   * sites, where the session is a cookie (`cookieSession`).
   */
  jwtToken: string | null;
  /**
   * The user is signed in through the API's HttpOnly session cookie. Neither the embedder nor
   * the viewer can read it; requests to the API are sent with credentials and the browser
   * attaches it. Only meaningful when the viewer and the API are on the same site.
   */
  cookieSession?: boolean;
  userId: string | null;
  isAdmin: boolean;
  /**
   * API the embedder itself talks to.
   *
   * A token is only valid against the deployment that issued it, so the viewer must call the
   * same API as the page it is embedded in. It used to resolve its own `VITE_API_URL` and
   * fall back to the production lambda, which meant a local dev session presented a local JWT
   * to production: `401 Unauthorized: Invalid token` on every school call, turn-in included.
   */
  apiUrl: string | null;
}

/**
 * How the viewer is signed in to the API: a bearer token, `COOKIE_SESSION` for the API's own
 * cookie, or null when it is not. One value, so "signed in?" and effect dependencies stay a
 * single check wherever the token used to be.
 */
export type ApiSession = string | null;
export const COOKIE_SESSION = 'cookie';

export function apiSessionOf(auth: EmbedAuth | null): ApiSession {
  if (auth?.jwtToken) return auth.jwtToken;
  return auth?.cookieSession ? COOKIE_SESSION : null;
}

/** `fetch` options that carry the session to the ScoreLabs API, with any extra headers. */
export function apiAuthInit(
  session: ApiSession,
  headers: Record<string, string> = {},
): { headers: Record<string, string>; credentials?: RequestCredentials } {
  if (session === COOKIE_SESSION) return { headers, credentials: 'include' };
  if (session) return { headers: { ...headers, Authorization: `Bearer ${session}` } };
  return { headers };
}

/** Viewer → embedder: "I'm up, send credentials." Contains nothing secret. */
export const VIEWER_AUTH_REQUEST = 'VIEWER_AUTH_REQUEST';
/** Embedder → viewer: the credentials. Always sent to a pinned origin. */
export const VIEWER_AUTH = 'VIEWER_AUTH';

/**
 * How long to wait for an embedder that never answers before loading anyway.
 *
 * A public score in an embed that doesn't implement the handshake must still render, so this
 * fails open rather than hanging the viewer. Private scores will 401 in that case, which is
 * the correct outcome — the embedder never proved who the user was.
 */
export const AUTH_HANDSHAKE_TIMEOUT_MS = 4000;

export const isEmbedded = (): boolean => typeof window !== 'undefined' && window.parent !== window;

/**
 * Where to address the credential *request*.
 *
 * Always the wildcard, deliberately. The request carries nothing secret — the security
 * property lives in the reply, which is pinned to the viewer's origin by the embedder and
 * checked again by `isTrustedAuthMessage`.
 *
 * This used to derive the embedder's origin from `document.referrer`, which is wrong in the
 * one case that matters: when the viewer reloads itself (as it does after a student turns an
 * assignment in) the referrer becomes the *viewer's own* URL, so the ping was addressed to
 * the viewer's origin instead of the embedder's — and the browser silently dropped it. The
 * handshake then timed out, the viewer reloaded unauthenticated, and the student's submitted
 * score came back as an empty "New Score".
 */
export function getEmbedderOrigin(): string {
  return '*';
}

/**
 * Is this message a credential payload from the page that actually embedded us?
 *
 * `event.source === window.parent` is the load-bearing check: a hostile page can post to our
 * window, but it cannot make itself our parent. The origin allowlist is defence in depth for
 * the case where the viewer is embedded by a ScoreLabs page inside another frame.
 */
export function isTrustedAuthMessage(event: MessageEvent): boolean {
  if (event.data?.type !== VIEWER_AUTH) return false;
  if (!isEmbedded() || event.source !== window.parent) return false;

  return isScoreLabsOrigin(event.origin);
}

/** A ScoreLabs page (or a local dev server): the only embedders the viewer trusts. */
export function isScoreLabsOrigin(origin: string | null | undefined): boolean {
  if (!origin || origin === 'null') return false;
  // iOS Capacitor serves the app shell from `capacitor://localhost`, whose non-special scheme
  // parses with an empty `hostname` under the WHATWG URL spec in WebKit.
  if (origin === 'capacitor://localhost') return true;

  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol !== 'https:' && hostname !== 'localhost' && hostname !== '127.0.0.1') return false;
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === 'scorelabs.app' ||
      hostname.endsWith('.scorelabs.app')
    );
  } catch {
    return false;
  }
}

/**
 * Credentials still present on the query string.
 *
 * `packages/viewer` is published to npm and deployed standalone, so the params are a public
 * contract we cannot simply drop. They remain supported as a deprecated fallback for
 * embedders that have not adopted the handshake; ScoreLabs' own pages no longer send them.
 */
export function readLegacyUrlAuth(search: string = window.location.search): EmbedAuth | null {
  const params = new URLSearchParams(search);
  const jwtToken = params.get('jwtToken');
  const rawTier = params.get('userTier');
  const userTier: 'free' | 'premium' | undefined =
    rawTier === 'premium' || rawTier === 'school'
      ? 'premium'
      : rawTier === 'free'
        ? 'free'
        : undefined;

  if (!jwtToken && !userTier) return null;

  if (import.meta.env?.DEV) {
    console.warn(
      '[ScoreLabs viewer] Credentials received via URL parameters. This is deprecated and ' +
        `leaks tokens into browser history — reply to the "${VIEWER_AUTH_REQUEST}" message instead.`,
    );
  }

  return {
    userTier,
    jwtToken,
    userId: params.get('userId'),
    isAdmin: params.get('isAdmin') === 'true',
    apiUrl: params.get('apiUrl'),
  };
}
