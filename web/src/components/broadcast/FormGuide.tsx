import Link from "next/link";
import type { MatchRow } from "@/lib/contract/db";
import { date } from "@/lib/format";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "./Flag";

type Outcome = { letter: "W" | "L" | "T" | "D" | "NR"; word: string };

/** This side's result in a match, from the official result only. */
function outcome(m: MatchRow, teamId: string): Outcome {
  const r = m.result;
  if (r.type === "win") return r.winnerId === teamId ? { letter: "W", word: "Won" } : { letter: "L", word: "Lost" };
  if (r.type === "tie") return { letter: "T", word: "Tied" };
  if (r.type === "draw") return { letter: "D", word: "Drawn" };
  return { letter: "NR", word: "No result" };
}

const OUTCOME_TONE: Record<Outcome["letter"], string> = {
  W: "bg-positive text-bg",
  L: "bg-negative text-bg",
  T: "bg-surface-3 text-fg",
  D: "bg-surface-3 text-fg",
  NR: "bg-surface-3 text-muted",
};

/** The last results as a broadcast form guide, newest first. */
export function FormGuide({ matches, teamId, label = "Recent results, newest first", cols = "grid-cols-5" }: { matches: MatchRow[]; teamId: string; label?: string; cols?: string }) {
  if (!matches.length) return <p className="text-sm text-muted">No matches in this format.</p>;
  return (
    <ol className={`grid gap-2 ${cols}`} aria-label={label}>
      {matches.map((m) => {
        const o = outcome(m, teamId);
        const opp = m.team1Id === teamId ? m.team2 : m.team1;
        const mark = teamMark(opp);
        return (
          <li key={m.id}>
            <Link href={`/matches/${m.id}`} className="group flex min-h-10 flex-col items-center gap-1.5 rounded-control p-1 hover:bg-surface-2">
              <span className={`score grid h-10 w-full place-items-center rounded-[0.375rem] text-xl transition-transform motion-safe:group-hover:-translate-y-0.5 ${OUTCOME_TONE[o.letter]}`}>
                <span aria-hidden="true">{o.letter}</span>
              </span>
              <span aria-hidden="true" className="flex items-center gap-1 font-display text-xs font-semibold uppercase tracking-[0.04em] text-muted">
                <Flag mark={mark} size="xs" />
                {mark.code}
              </span>
              <span className="sr-only">
                {o.word} against {opp}, {date(m.endDate)}
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
