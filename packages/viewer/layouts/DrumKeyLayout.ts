import { Score } from '../models/Score';
import {
  DRUM_NAMES_EN,
  KitPiece,
  isDrumKit,
  kitPiecesFor,
  resolveUnpitched,
} from '../models/types';
import { LayoutConfig } from './LayoutConfig';

/** The drum key at the head of a drum chart, as the page layout places it. */
export interface DrumKeyLayout {
  /** The top of the block the key occupies. */
  y: number;
  /** The drums, in staff order (lowest first), each with the name printed beneath it. */
  entries: { piece: KitPiece; name: string }[];
}

/** How tall the key's block is, in staff spaces: ledger room above, the staff, names below. */
export const DRUM_KEY_SPACES = { above: 3, staff: 4, below: 5 } as const;

export function drumKeyHeight(staffLineSpacing: number): number {
  const { above, staff, below } = DRUM_KEY_SPACES;
  return (above + staff + below) * staffLineSpacing;
}

/**
 * The drums the key lists: those the score's drum kit actually plays, in the kit's order.
 *
 * Only a kit needs a key — a single-instrument line names its instrument at the start of the
 * staff. A kit with nothing written in it yet lists its lettered core, so turning the key on in
 * an empty chart shows something to place.
 */
export function drumKeyEntries(
  score: Score,
  config: Pick<LayoutConfig, 'drumKeyLabels'>,
): DrumKeyLayout['entries'] | undefined {
  for (const part of score.parts) {
    const pieces = kitPiecesFor(part.instrument, part.percussionMap);
    if (!isDrumKit(pieces)) continue;

    const used = new Set<number>();

    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        for (const voice of measure.voices) {
          for (const noteSet of voice) {
            for (const note of noteSet.notes) {
              if (!note.isRest) used.add(resolveUnpitched(note, pieces));
            }
          }
        }
      }
    }

    const listed =
      used.size > 0 ? pieces.filter((p) => used.has(p.unpitched)) : pieces.filter((p) => p.key);
    if (listed.length === 0) continue;

    return listed.map((piece) => ({
      piece,
      name:
        config.drumKeyLabels?.[String(piece.unpitched)] ??
        DRUM_NAMES_EN[piece.unpitched] ??
        `#${piece.unpitched}`,
    }));
  }
  return undefined;
}
