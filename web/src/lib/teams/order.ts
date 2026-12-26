/** How often a player represented one side, in the formats being shown. */
export type SideCount = { side: string; matches: number; lastPlayed: string | null };

/** An invitational side picked from several countries: Cricsheet's "Asia XI", "Africa XI" and "ICC World XI". */
export function isCompositeSide(name: string): boolean {
  return /\sXI$/i.test(name.trim());
}

/**
 * A player's sides with their main one first, so `teams[0]` is the side to show
 * when there is room for one. National sides come before composite ones however
 * the matches fall; within each group, the side represented most often leads,
 * then the most recent. Sides without a count keep the order they came in.
 */
export function orderTeams(teams: readonly string[], counts: readonly SideCount[]): string[] {
  const bySide = new Map(counts.map((c) => [c.side, c]));
  return [...teams].sort((a, b) => {
    const [x, y] = [bySide.get(a), bySide.get(b)];
    return (
      Number(isCompositeSide(a)) - Number(isCompositeSide(b)) ||
      (y?.matches ?? 0) - (x?.matches ?? 0) ||
      (y?.lastPlayed ?? "").localeCompare(x?.lastPlayed ?? "")
    );
  });
}
