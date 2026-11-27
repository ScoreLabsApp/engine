import { useMemo } from 'react';

import { AudioPlayer } from '../../../audio/AudioPlayer';

/** Part indices with a note sounding at `currentTime`. */
export function useActivePartIndices(
  audioPlayer: AudioPlayer | null | undefined,
  currentTime: number,
): Set<number> {
  return useMemo(() => {
    const active = new Set<number>();
    if (!audioPlayer) return active;

    const tracked = audioPlayer.getTrackedNotes();

    for (let i = 0; i < tracked.length; i++) {
      const tn = tracked[i];
      // Chronological order: all subsequent notes haven't started yet
      if (tn.startTimeSec > currentTime) break;
      if (currentTime < tn.startTimeSec + tn.durationMs / 1000) active.add(tn.partIndex);
    }
    return active;
  }, [audioPlayer, currentTime]);
}
