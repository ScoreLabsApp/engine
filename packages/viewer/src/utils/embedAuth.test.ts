import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  VIEWER_AUTH,
  getEmbedderOrigin,
  isTrustedAuthMessage,
  readLegacyUrlAuth,
} from './embedAuth';

/** Build a MessageEvent-alike; jsdom won't let us set `source`/`origin` directly. */
function authMessage(overrides: Partial<{ type: string; origin: string; source: unknown }> = {}) {
  return {
    data: { type: overrides.type ?? VIEWER_AUTH, jwtToken: 'jwt', tierToken: 'tier' },
    origin: overrides.origin ?? 'https://scorelabs.app',
    source: 'source' in overrides ? overrides.source : window.parent,
  } as unknown as MessageEvent;
}

describe('embedAuth', () => {
  const originalParent = window.parent;

  const setEmbedded = (embedded: boolean) => {
    Object.defineProperty(window, 'parent', {
      value: embedded ? ({} as Window) : window,
      configurable: true,
      writable: true,
    });
  };

  beforeEach(() => {
    Object.defineProperty(window, 'parent', {
      value: originalParent,
      configurable: true,
      writable: true,
    });
  });

  describe('isTrustedAuthMessage', () => {
    it('accepts credentials from the embedding parent on a ScoreLabs origin', () => {
      setEmbedded(true);
      expect(isTrustedAuthMessage(authMessage({ source: window.parent }))).toBe(true);
    });

    it('accepts a ScoreLabs subdomain', () => {
      setEmbedded(true);
      expect(
        isTrustedAuthMessage(
          authMessage({ source: window.parent, origin: 'https://www.scorelabs.app' }),
        ),
      ).toBe(true);
    });

    it('rejects a sender that is not our parent, even on a valid origin', () => {
      setEmbedded(true);
      // The load-bearing check: a hostile page can postMessage into our window, but it
      // cannot make itself window.parent.
      expect(isTrustedAuthMessage(authMessage({ source: {} as Window }))).toBe(false);
    });

    it('rejects a foreign origin', () => {
      setEmbedded(true);
      expect(
        isTrustedAuthMessage(authMessage({ source: window.parent, origin: 'https://evil.test' })),
      ).toBe(false);
    });

    it('rejects a lookalike domain', () => {
      setEmbedded(true);
      expect(
        isTrustedAuthMessage(
          authMessage({ source: window.parent, origin: 'https://notscorelabs.app' }),
        ),
      ).toBe(false);
    });

    it('rejects plain http for non-local origins', () => {
      setEmbedded(true);
      expect(
        isTrustedAuthMessage(
          authMessage({ source: window.parent, origin: 'http://scorelabs.app' }),
        ),
      ).toBe(false);
    });

    it('allows http on localhost for development', () => {
      setEmbedded(true);
      expect(
        isTrustedAuthMessage(
          authMessage({ source: window.parent, origin: 'http://localhost:5173' }),
        ),
      ).toBe(true);
    });

    it('allows Capacitor mobile shell origins on iOS and Android', () => {
      setEmbedded(true);
      expect(
        isTrustedAuthMessage(
          authMessage({ source: window.parent, origin: 'capacitor://localhost' }),
        ),
      ).toBe(true);
      expect(
        isTrustedAuthMessage(authMessage({ source: window.parent, origin: 'https://localhost' })),
      ).toBe(true);
    });

    it('rejects an opaque origin', () => {
      setEmbedded(true);
      expect(isTrustedAuthMessage(authMessage({ source: window.parent, origin: 'null' }))).toBe(
        false,
      );
    });

    it('ignores messages of another type', () => {
      setEmbedded(true);
      expect(isTrustedAuthMessage(authMessage({ type: 'SCORE_SAVE' }))).toBe(false);
    });

    it('rejects everything when not embedded', () => {
      setEmbedded(false);
      expect(isTrustedAuthMessage(authMessage({ source: window }))).toBe(false);
    });
  });

  describe('getEmbedderOrigin', () => {
    it('broadcasts the secret-free request', () => {
      vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://scorelabs.app/score?x=1');
      expect(getEmbedderOrigin()).toBe('*');
    });

    // The referrer inside an iframe that reloaded itself is the iframe's own URL, so
    // addressing the ping with it sent the message to the viewer's origin instead of the
    // embedder's — the browser dropped it and the handshake timed out.
    it('does not address the request at the viewer itself after a self-reload', () => {
      vi.spyOn(document, 'referrer', 'get').mockReturnValue('http://localhost:3000/?score=x');
      expect(getEmbedderOrigin()).not.toBe('http://localhost:3000');
    });
  });

  describe('readLegacyUrlAuth', () => {
    it('returns null when no credentials are on the URL', () => {
      expect(readLegacyUrlAuth('?score=abc')).toBeNull();
    });

    it('still honours the deprecated params for third-party embedders', () => {
      const auth = readLegacyUrlAuth('?accessToken=tier&jwtToken=jwt&userId=u1&isAdmin=true');
      expect(auth).toEqual({
        tierToken: 'tier',
        jwtToken: 'jwt',
        userId: 'u1',
        isAdmin: true,
        apiUrl: null,
      });
    });

    it('prefers the clearer tierToken alias over accessToken', () => {
      expect(readLegacyUrlAuth('?tierToken=new&accessToken=old')?.tierToken).toBe('new');
    });

    it('carries the embedder API url when a third-party embed passes one', () => {
      expect(readLegacyUrlAuth('?tierToken=t&apiUrl=https://example.test/api')?.apiUrl).toBe(
        'https://example.test/api',
      );
    });
  });
});
