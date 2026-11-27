export interface Repeat {
  type: 'start' | 'end';
  times?: number;
}

/**
 * A fermata written on a barline rather than on a note.
 *
 * It marks the end of a section or a piece: the pause belongs to the silence at the barline,
 * not to the last note before it (Gould p. 240). MusicXML writes it as a `<fermata>` inside
 * `<barline>`, which is the only place the format lets a mark attach to something other than a
 * note — everything else in ScoreLabs attaches to a note, which is why this needs its own field
 * rather than being an `Articulation`.
 *
 * Always the *closing* barline of the measure that carries it: a fermata on a measure's left
 * barline is the same barline as the previous measure's right, and is normalised to it on the
 * way in so that nothing downstream has to know there were two ways to write it.
 */
export interface BarlineFermata {
  /** `'below'` for MusicXML's inverted fermata, under the staff. Defaults to above. */
  placement?: 'above' | 'below';
}

export interface Volta {
  type: 'start' | 'stop' | 'both';
  numbers: number[];
  placement?: 'above' | 'below';
}

export function hasStartRepeat(repeats?: Repeat[]): boolean {
  return repeats?.some((r) => r.type === 'start') ?? false;
}

export function hasEndRepeat(repeats?: Repeat[]): boolean {
  return repeats?.some((r) => r.type === 'end') ?? false;
}

/**
 * One repeat-ending bracket, resolved to the run of bars it actually covers.
 *
 * A `Volta` is a marker on a barline, which is how MusicXML writes it: the first bar of an
 * ending carries `start` and the last carries `stop`, and the bars in between carry nothing
 * at all. A bracket is a span, so anything that draws one has to reconstruct it — otherwise a
 * three-bar first ending prints as two disconnected brackets with a hole in the middle.
 */
export interface VoltaSpan {
  /** Index of the first bar the bracket covers. */
  start: number;
  /** Index of the last bar it covers, inclusive. */
  end: number;
  numbers: number[];
  placement?: 'above' | 'below';
  /** Whether the bracket turns down at its right-hand end. A final ending is left open. */
  closed: boolean;
}

/**
 * Resolve a score's per-bar volta markers into the spans they describe.
 *
 * `both` is read from context, because the two things that produce it mean different things:
 * on its own it is a one-bar ending and closes with a hook, while arriving on top of an open
 * span it is MusicXML's `discontinue` — the bracket stops here, without one. An ending still
 * open at the last bar runs to it, open, as a final ending does.
 *
 * An ending never runs into a new repeated section: a bar that opens with a forward repeat
 * ends whatever is still open, at the bar before it, without a hook. Files that start a second
 * ending and never stop it are common, and the bracket was otherwise drawn over the whole of
 * the next section — thirteen bars of Für Elise, labelled `2.`. `repeatStarts[i]` says whether
 * bar `i` opens with a forward repeat.
 */
export function voltaSpans(
  voltas: readonly (Volta | undefined)[],
  repeatStarts: readonly boolean[] = [],
): VoltaSpan[] {
  const spans: VoltaSpan[] = [];
  let open: VoltaSpan | undefined;

  voltas.forEach((volta, index) => {
    if (open && repeatStarts[index] && index > open.start) {
      open.end = index - 1;
      open = undefined;
    }

    if (!volta) return;

    if (volta.type === 'start') {
      // A new ending beginning while one is still open ends it, with no hook: the two run
      // into each other and the second bracket's own left hook is the division.
      if (open) open.end = index - 1;
      open = {
        start: index,
        end: index,
        numbers: volta.numbers,
        placement: volta.placement,
        closed: false,
      };
      spans.push(open);
      return;
    }

    if (open) {
      open.end = index;
      open.closed = volta.type === 'stop';
      open = undefined;
      return;
    }

    // A `stop` or `both` with nothing open is a one-bar ending: the same bar opens and closes
    // it, which is what a single `<ending>` pair on one measure comes in as.
    spans.push({
      start: index,
      end: index,
      numbers: volta.numbers,
      placement: volta.placement,
      closed: true,
    });
  });

  if (open) open.end = voltas.length - 1;

  return spans.filter((span) => span.end >= span.start);
}

/**
 * How an ending's numbers are written above its bracket.
 *
 * A single number, a run of consecutive ones abbreviated with an en dash, and anything else
 * listed — `1.`, `1.–3.`, `1., 3.` (Gould p. 236).
 */
export function formatVoltaNumbers(numbers: readonly number[]): string {
  if (numbers.length === 0) return '';
  if (numbers.length === 1) return `${numbers[0]}.`;

  const sorted = [...numbers].sort((a, b) => a - b);
  const consecutive = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);

  if (consecutive) return `${sorted[0]}.–${sorted[sorted.length - 1]}.`;

  return sorted.map((n) => `${n}.`).join(' ');
}
