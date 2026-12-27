/** The last few matches a player played, whatever the format; each card opens the match. */
import Link from "next/link";
import type { PlayerMatchRow } from "@/lib/contract/db";
import { FORMAT_LABEL, date, formatKeyLabel, int } from "@/lib/format";
import { formatKey, type Gender } from "@/lib/contract/pipeline";
import { oversNotation } from "@/lib/metrics";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "@/components/broadcast/Flag";
import { Section } from "@/components/data";
import { Badge } from "@/components/ui";

/** "107*", or "46 & 12*" over the two innings of a Test. */
export const battingLine = (m: Pick<PlayerMatchRow, "batting">): string | null =>
  m.batting.length ? m.batting.map((b) => `${int(b.runs)}${b.out === false ? "*" : ""}`).join(" & ") : null;
/** "2/34", or "5/67 & 1/20". */
export const bowlingLine = (m: Pick<PlayerMatchRow, "bowling">): string | null =>
  m.bowling.length ? m.bowling.map((b) => `${int(b.wickets)}/${int(b.runs)}`).join(" & ") : null;

// Balls and overs only when they are known for every innings: those of one would read as those of both.
const balls = (m: PlayerMatchRow) => {
  const known = m.batting.filter((b) => b.balls !== null);
  return known.length && known.length === m.batting.length ? `off ${known.map((b) => int(b.balls)).join(" and ")} ${known.at(-1)!.balls === 1 ? "ball" : "balls"}` : null;
};
const overs = (m: PlayerMatchRow) => {
  const known = m.bowling.flatMap((b) => (b.balls === null ? [] : [oversNotation(b.balls)]));
  return known.length && known.length === m.bowling.length ? `in ${known.join(" and ")} ${known.at(-1) === "1" ? "over" : "overs"}` : null;
};

export function LatestMatches({ rows, gender, side }: { rows: PlayerMatchRow[]; gender: Gender; side: string | null }) {
  if (!rows.length) return null;
  return (
    <Section id="latest" title="Latest matches" sub="In every format, newest first. Tap a match to see its scorecard.">
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((m) => {
          const bat = battingLine(m);
          const bowl = bowlingLine(m);
          return (
            <li key={m.matchId}>
              <Link href={`/matches/${m.matchId}`} prefetch={false} className="card card-link flex h-full flex-col p-4 sm:p-5">
                <span className="flex items-center justify-between gap-3 text-sm text-muted">
                  <Badge tone="accent">{FORMAT_LABEL[m.format]}</Badge>
                  <span className="sr-only">, </span>
                  {date(m.playedOn)}
                </span>
                <span className="mt-3 flex items-center gap-2 font-semibold">
                  <Flag mark={teamMark(m.opponent)} size="sm" />
                  <span className="min-w-0">
                    {side ? `${side} v ` : "v "}
                    {m.opponent}
                  </span>
                </span>
                <span className="mt-3 flex flex-wrap items-baseline gap-x-6 gap-y-2">
                  {bat ? (
                    <span>
                      <span className="score block text-[2rem]">{bat}</span>
                      <span className="text-xs text-muted">runs{balls(m) ? ` ${balls(m)}` : ""}</span>
                    </span>
                  ) : null}
                  {bowl ? (
                    <span>
                      <span className="score block text-[2rem]">{bowl}</span>
                      <span className="text-xs text-muted">bowling{overs(m) ? ` ${overs(m)}` : ""}</span>
                    </span>
                  ) : null}
                </span>
                <span className="mt-auto pt-3 text-sm">
                  {m.result ? <span className="block">{m.result}</span> : null}
                  {m.venue ? <span className="block text-xs text-muted">{m.venue}</span> : null}
                  <span className="mt-2 block font-semibold text-accent">
                    See the match <span aria-hidden="true">→</span>
                    <span className="sr-only">: {formatKeyLabel(formatKey(m.format, gender))}</span>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
