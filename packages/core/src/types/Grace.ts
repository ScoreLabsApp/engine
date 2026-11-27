export interface GraceNote {
  slash?: boolean;
  stealTimePrevious?: number;
  stealTimeFollowing?: number;
  makeTime?: number;
  cueSize?: boolean;
  /** True when the grace note is an after-note (Nachschlag) terminating the preceding note (Behind Bars pp. 83–85). */
  isAfterNote?: boolean;
}
