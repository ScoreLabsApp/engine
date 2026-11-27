import { useEffect, useState } from 'react';

import { ensureMusicFont, isMusicFontReady } from '../../rendering/musicFont';

/**
 * Whether the SMuFL music font is loaded, re-rendering the caller when it arrives.
 *
 * The font is a network resource and rendering is synchronous, so the first paint of a page
 * happens without it and draws the hand-drawn glyphs. Canvases include this in their render
 * effect's dependencies so that paint is replaced by the engraved one as soon as the font is
 * there, rather than the page keeping the fallback until something else happens to change.
 */
export function useMusicFont(): boolean {
  const [ready, setReady] = useState(isMusicFontReady);

  useEffect(() => {
    if (ready) return;

    let cancelled = false;
    ensureMusicFont().then((loaded) => {
      if (!cancelled) setReady(loaded);
    });

    return () => {
      cancelled = true;
    };
  }, [ready]);

  return ready;
}
