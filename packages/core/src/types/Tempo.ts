import { Duration } from './Duration.js';

/**
 * A metric modulation: "the old quarter equals the new dotted quarter".
 *
 * It states an equivalence between two note values across a tempo change, which
 * is how a player finds the new speed — so it is a property of the tempo mark
 * rather than free text, and both halves need their own dots.
 */
export interface MetricModulation {
  fromDuration: Duration;
  fromDots?: number;
  toDuration: Duration;
  toDots?: number;
}

export interface Tempo {
  bpm: number;
  duration: Duration;
  dotCount?: number;
  text?: string;
  /** When true (and `text` is present), show only the tempo words without `♩ = BPM`. */
  hideMetronome?: boolean;
  gradual?: 'ritardando' | 'accelerando';
  metricModulation?: MetricModulation;
}
