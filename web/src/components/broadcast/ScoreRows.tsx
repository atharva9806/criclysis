/**
 * The two sides of a match as scorebook lines: the flag, the name and each
 * innings total, in batting order. Server component: it looks the sides up
 * by name.
 */
import type { MatchRow } from "@/lib/contract/db";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "./Flag";

type Side = { team: string; innings: { runs: number; wickets: number; overs: string; declared: boolean }[] };

/** Sides in batting order, then any side that did not bat. */
export function sides(m: Pick<MatchRow, "team1" | "team2" | "innings">): Side[] {
  const order = [...new Set([...m.innings.map((i) => i.team), m.team1, m.team2])];
  return order.map((team) => ({ team, innings: m.innings.filter((i) => i.team === team) }));
}

const total = (i: Side["innings"][number]) => `${i.runs}${i.wickets >= 10 ? "" : `/${i.wickets}`}${i.declared ? "d" : ""}`;

export function ScoreRows({ m, size = "md" }: { m: Pick<MatchRow, "team1" | "team2" | "innings" | "format" | "result">; size?: "md" | "lg" }) {
  const limited = m.format !== "test";
  return (
    <span className="block space-y-1.5">
      {sides(m).map((s) => {
        const mark = teamMark(s.team);
        const won = m.result.winner === s.team;
        const lost = Boolean(m.result.winner) && !won;
        return (
          <span key={s.team} className="flex items-center gap-2.5">
            <Flag mark={mark} size="sm" />
            <span className={`min-w-0 flex-1 text-balance leading-snug ${size === "lg" ? "text-base" : "text-sm"} ${won ? "font-semibold" : lost ? "text-muted" : "font-medium"}`}>
              {s.team}
              {won ? <span className="sr-only"> (won)</span> : null}
            </span>
            <span className="shrink-0 text-right">
              {s.innings.length ? (
                s.innings.map((i, k) => (
                  <span key={k} className="whitespace-nowrap">
                    {k ? <span className="mx-1 text-muted">&amp;</span> : null}
                    <span className={`score ${size === "lg" ? "text-2xl" : "text-xl"} ${won ? "text-fg" : lost ? "text-muted" : ""}`}>{total(i)}</span>
                    {limited ? <span className="ml-1 text-xs text-muted">({i.overs})</span> : null}
                  </span>
                ))
              ) : (
                <span className="text-sm text-muted">Did not bat</span>
              )}
            </span>
          </span>
        );
      })}
    </span>
  );
}
