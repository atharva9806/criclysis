import type { FinalRow, MatchRow } from "@/lib/contract/db";

/** Finals of one event this close together are one best-of-three: a cup is never decided twice in a month. */
const SERIES_DAYS = 31;
const DAY = 86_400_000;

/**
 * The finals a team played, newest first, with a best-of-three counted once and
 * won by the side ahead in it. A tie goes to the side that won the Super Over.
 */
export function groupFinals(matches: readonly MatchRow[], teamId: string): FinalRow[] {
  const groups: { rows: MatchRow[]; key: string }[] = [];
  for (const m of [...matches].sort((a, b) => a.endDate.localeCompare(b.endDate) || a.id.localeCompare(b.id))) {
    const key = [m.eventName, m.formatKey, [m.team1Id, m.team2Id].sort().join()].join("|");
    const last = groups.findLast((g) => g.key === key);
    if (last && m.eventName && Date.parse(m.endDate) - Date.parse(last.rows.at(-1)!.endDate) <= SERIES_DAYS * DAY) last.rows.push(m);
    else groups.push({ rows: [m], key });
  }
  return groups
    .map(({ rows }) => {
      const m = rows.at(-1)!;
      const winner = (r: MatchRow) => r.result.winnerId ?? (r.result.eliminator === r.team1 ? r.team1Id : r.result.eliminator === r.team2 ? r.team2Id : null);
      const won = rows.filter((r) => winner(r) === teamId).length;
      const lost = rows.filter((r) => winner(r) !== null && winner(r) !== teamId).length;
      return {
        event: `${m.eventName ?? "Tournament"}${m.eventStage && m.eventStage !== "Final" ? ` (${m.eventStage})` : ""}`,
        season: m.season,
        date: m.endDate,
        format: m.format,
        opponent: m.team1Id === teamId ? m.team2 : m.team1,
        outcome: won > lost ? "won" : lost > won ? "lost" : "none",
        matchIds: rows.map((r) => r.id),
      } satisfies FinalRow;
    })
    .reverse();
}
