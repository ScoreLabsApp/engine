export interface TimeSignature {
  /**
   * Total beats in the bar. For an additive meter this is the sum of
   * `beatGroups` — the two must agree, and `withBeatGroups` keeps them so.
   */
  beats: number;
  beatType: number;
  symbol?: 'common' | 'cut' | 'normal';
  hidden?: boolean;
  /**
   * An additive meter's groups, printed as `3+2` over the beat type.
   *
   * 7/8 grouped 2+2+3 and 7/8 grouped 3+2+2 hold the same seven eighths but are
   * different music, and the grouping is what a player reads to phrase it. Absent
   * for an ordinary meter, which is simply `beats` over `beatType`.
   */
  beatGroups?: number[];
  /**
   * Second meter of an alternating / dual time signature (*Behind Bars* pp. 172–174),
   * printed side-by-side with the primary time signature (e.g. `3/4 2/4` or `6/8 3/4`).
   */
  alternating?: {
    beats: number;
    beatType: number;
  };
}

/** The printed top number: `3+2` for an additive meter, `5` for a plain one. */
export function timeSignatureNumerator(timeSignature: TimeSignature): string {
  const groups = timeSignature.beatGroups;
  return groups && groups.length > 1 ? groups.join('+') : String(timeSignature.beats);
}

/**
 * Set (or clear) an additive grouping, keeping `beats` equal to the sum.
 *
 * Everything downstream — bar-length validation, playback, beaming — reads
 * `beats`, so a grouping that disagreed with it would make bars that look right
 * and fail to fill.
 */
export function withBeatGroups(timeSignature: TimeSignature, beatGroups?: number[]): TimeSignature {
  const valid = beatGroups?.filter((n) => Number.isInteger(n) && n > 0) ?? [];

  if (valid.length < 2) {
    const { beatGroups: _dropped, ...rest } = timeSignature;
    return rest;
  }

  return {
    ...timeSignature,
    beatGroups: valid,
    beats: valid.reduce((sum, n) => sum + n, 0),
  };
}

export function isSymbolicTimeSignature(timeSignature: TimeSignature): boolean {
  return timeSignature.symbol === 'common' || timeSignature.symbol === 'cut';
}
