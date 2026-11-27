import { useEffect, useState } from 'react';

import { MusicFontStyle, ensureMusicFont, isMusicFontReady } from '../../rendering/musicFont';

/**
 * Loads the requested SMuFL music font (`Standard` -> Bravura, `Leland` -> Leland,
 * `Jazz` -> Petaluma) and triggers a re-render once it is ready so canvases repaint
 * with the newly active SMuFL glyph metrics.
 */
export function useMusicFont(style: MusicFontStyle = 'Standard'): boolean {
  const [readyKey, setReadyKey] = useState<string>(() => (isMusicFontReady(style) ? style : ''));

  useEffect(() => {
    let cancelled = false;
    ensureMusicFont(style).then((loaded) => {
      if (!cancelled) setReadyKey(loaded ? style : '');
    });

    return () => {
      cancelled = true;
    };
  }, [style]);

  return readyKey === style;
}
