/**
 * The sign drawn down the left edge of a group of staves.
 *
 * Engraving distinguishes these, and they are not interchangeable:
 *  - `brace` is the curly `{` of a grand staff — piano, harp, organ manuals.
 *  - `bracket` is the heavy bar that gathers an instrument family: all the
 *    horns, all the first violins.
 *  - `squareBracket` is the lighter `[` with horizontal arms, used where a
 *    bracket would be too emphatic.
 *  - `line` is a plain thin rule, for a sub-grouping inside a bracketed family
 *    (a divisi pair, say) where a second bracket would read as a new family.
 */
export enum StaffGroupSymbol {
  Brace = 'brace',
  Bracket = 'bracket',
  SquareBracket = 'square-bracket',
  Line = 'line',
}

/**
 * A named group of parts sharing a bracket down the left of every system.
 *
 * Parts are referenced by id rather than index so a group survives reordering
 * and renaming, the same reason `ScoreView` holds part ids.
 *
 * Groups may nest — woodwinds bracketed as a family, with a thin line joining
 * the two flutes inside it — so a part may appear in more than one. Nesting
 * depth decides how far left each sign is drawn.
 */
export interface StaffGroup {
  id: string;
  symbol: StaffGroupSymbol;
  /** Part ids, in score order. A group of fewer than two parts draws nothing. */
  partIds: string[];
  /** Shown to the left of the group on the first system, e.g. "Woodwinds". */
  name?: string;
  /**
   * Draw barlines straight through the gaps between this group's staves, as an
   * orchestral score does for a family. Off by default: most groups want the
   * bracket without the joined barlines.
   */
  barlinesThrough?: boolean;
}

/** Stable id for a new group. */
export function newStaffGroupId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ?? `group-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/**
 * Strip anything unusable from stored group JSON.
 *
 * Score files are user-editable and can come from older versions, so a group
 * naming an unknown symbol, or parts that no longer exist, is repaired rather
 * than trusted — a bad group would otherwise draw a bracket around nothing.
 */
export function sanitizeStaffGroups(groups: unknown, knownPartIds: string[]): StaffGroup[] {
  if (!Array.isArray(groups)) return [];

  const known = new Set(knownPartIds);
  const symbols = new Set<string>(Object.values(StaffGroupSymbol));

  return groups
    .filter((g): g is Record<string, unknown> => !!g && typeof g === 'object')
    .map((g) => ({
      id: typeof g.id === 'string' ? g.id : newStaffGroupId(),
      symbol: symbols.has(g.symbol as string)
        ? (g.symbol as StaffGroupSymbol)
        : StaffGroupSymbol.Bracket,
      partIds: Array.isArray(g.partIds)
        ? (g.partIds as unknown[]).filter(
            (id): id is string => typeof id === 'string' && known.has(id),
          )
        : [],
      name: typeof g.name === 'string' && g.name ? g.name : undefined,
      barlinesThrough: g.barlinesThrough === true ? true : undefined,
    }))
    .filter((g) => g.partIds.length >= 2);
}
