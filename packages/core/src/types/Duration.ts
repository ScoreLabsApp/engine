export enum Duration {
  Longa = 'longa',
  Breve = 'breve',
  Whole = 'whole',
  Half = 'half',
  Quarter = 'quarter',
  Eighth = 'eighth',
  Sixteenth = 'sixteenth',
  ThirtySecond = 'thirty-second',
  SixtyFourth = 'sixty-fourth',
  OneHundredTwentyEighth = 'one-hundred-twenty-eighth',
  TwoHundredFiftySixth = 'two-hundred-fifty-sixth',
}

// Duration values in terms of quarter note = 1
export const DURATION_VALUES: Record<Duration, number> = {
  [Duration.Longa]: 16,
  [Duration.Breve]: 8,
  [Duration.Whole]: 4,
  [Duration.Half]: 2,
  [Duration.Quarter]: 1,
  [Duration.Eighth]: 0.5,
  [Duration.Sixteenth]: 0.25,
  [Duration.ThirtySecond]: 0.125,
  [Duration.SixtyFourth]: 0.0625,
  [Duration.OneHundredTwentyEighth]: 0.03125,
  [Duration.TwoHundredFiftySixth]: 0.015625,
};

/**
 * Calculates the numeric duration value (quarter = 1) for a given duration and dot count.
 */
export function calculateDurationValue(duration: Duration, dotCount: number = 0): number {
  const base = DURATION_VALUES[duration];
  let multiplier = 1;
  let dotValue = 0.5;

  for (let i = 0; i < dotCount; i++) {
    multiplier += dotValue;
    dotValue /= 2;
  }
  return base * multiplier;
}

/**
 * Decomposes a duration value (quarter = 1) into a list of duration/dot pairs.
 */
export function decomposeDuration(
  value: number,
): { duration: Duration; dotCount: number; val: number }[] {
  const result: { duration: Duration; dotCount: number; val: number }[] = [];
  let remaining = value;

  const options = [
    { val: 24, dur: Duration.Longa, dot: 1 },
    { val: 16, dur: Duration.Longa, dot: 0 },
    { val: 12, dur: Duration.Breve, dot: 1 },
    { val: 8, dur: Duration.Breve, dot: 0 },
    { val: 6, dur: Duration.Whole, dot: 1 },
    { val: 4, dur: Duration.Whole, dot: 0 },
    { val: 3, dur: Duration.Half, dot: 1 },
    { val: 2, dur: Duration.Half, dot: 0 },
    { val: 1.5, dur: Duration.Quarter, dot: 1 },
    { val: 1, dur: Duration.Quarter, dot: 0 },
    { val: 0.75, dur: Duration.Eighth, dot: 1 },
    { val: 0.5, dur: Duration.Eighth, dot: 0 },
    { val: 0.375, dur: Duration.Sixteenth, dot: 1 },
    { val: 0.25, dur: Duration.Sixteenth, dot: 0 },
    { val: 0.1875, dur: Duration.ThirtySecond, dot: 1 },
    { val: 0.125, dur: Duration.ThirtySecond, dot: 0 },
    { val: 0.09375, dur: Duration.SixtyFourth, dot: 1 },
    { val: 0.0625, dur: Duration.SixtyFourth, dot: 0 },
    { val: 0.046875, dur: Duration.OneHundredTwentyEighth, dot: 1 },
    { val: 0.03125, dur: Duration.OneHundredTwentyEighth, dot: 0 },
    { val: 0.0234375, dur: Duration.TwoHundredFiftySixth, dot: 1 },
    { val: 0.015625, dur: Duration.TwoHundredFiftySixth, dot: 0 },
  ];

  // Protect against infinite loop with max iterations
  let loops = 0;

  while (remaining > 0.001 && loops < 100) {
    const match = options.find((o) => o.val <= remaining + 0.001);

    if (match) {
      result.push({ duration: match.dur, dotCount: match.dot, val: match.val });
      remaining -= match.val;
    } else {
      break;
    }
    loops++;
  }
  return result;
}
