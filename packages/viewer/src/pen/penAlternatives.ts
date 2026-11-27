import type { AccidentalSign, PenNote, PenSymbol, Recognition } from './recognize';

/**
 * Another way the same ink could have been read, offered after a write so a misreading is one
 * tap to fix instead of a scratch-out and a second try.
 */
export type PenAlternative =
  /** One head a step higher or lower: it sat about halfway between a line and a space. */
  | { kind: 'pitch'; symbols: PenSymbol[]; index: number }
  /** One note a different length: a head filled or not, a flag more or fewer. */
  | { kind: 'duration'; symbols: PenSymbol[]; index: number }
  /** The ink read with the sign taken as part of the notes, not as an accidental. */
  | { kind: 'without-sign'; symbols: PenSymbol[]; sign: AccidentalSign };

/** At most this many: a row of choices should be read at a glance. */
const MAX_ALTERNATIVES = 3;

const replaceAt = (symbols: PenSymbol[], index: number, next: PenSymbol) =>
  symbols.map((s, i) => (i === index ? next : s));

/** The other lengths a single written note is most often mistaken for. */
function durationVariants(n: PenNote): PenNote[] {
  if (!n.filled) {
    // A hollow head that should have been filled, or a whole note that lost its stem.
    return n.stem ? [{ ...n, filled: true }] : [{ ...n, stem: true }];
  }
  if (n.flags === 0)
    return [
      { ...n, filled: false, stem: true },
      { ...n, flags: 1 },
    ];
  return [
    { ...n, flags: n.flags - 1 },
    { ...n, flags: n.flags + 1 },
  ];
}

export function penAlternatives(read: Recognition): PenAlternative[] {
  const out: PenAlternative[] = [];
  const { symbols } = read;

  const plain = read.alternatives[0];
  const sign = symbols.find((s): s is PenNote => s.kind === 'note' && !!s.accidentals?.length)
    ?.accidentals?.[0]?.sign;
  if (plain && sign) out.push({ kind: 'without-sign', symbols: plain, sign });

  symbols.forEach((s, index) => {
    if (s.kind !== 'note') return;

    for (const { position, other } of s.ambiguous ?? []) {
      if (s.positions.includes(other)) continue;
      const positions = s.positions.map((p) => (p === position ? other : p)).sort((a, b) => a - b);
      const accidentals = s.accidentals?.map((a) =>
        a.position === position ? { ...a, position: other } : a,
      );
      out.push({
        kind: 'pitch',
        symbols: replaceAt(symbols, index, { ...s, positions, accidentals }),
        index,
      });
    }
  });

  // Lengths only for a single note: with several, the bar's total usually settles it.
  if (symbols.length === 1 && symbols[0].kind === 'note') {
    for (const v of durationVariants(symbols[0])) {
      out.push({ kind: 'duration', symbols: [v], index: 0 });
    }
  }

  return out.slice(0, MAX_ALTERNATIVES);
}
