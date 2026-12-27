/** The bowlers who got the batter out most, each opening the two players' face to face. */
import Link from "next/link";
import type { GetOutRecord } from "@/lib/contract/db";
import type { Fmt, PlayerPhoto as Photo } from "@/lib/contract/pipeline";
import { int, plural } from "@/lib/format";
import { average, type Tally } from "@/lib/getout";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "@/components/broadcast/Flag";
import { PhotoCredits, PlayerPhoto } from "@/components/PlayerPhoto";
import { duelHref } from "@/components/player/Rivals";

export type Hunter = GetOutRecord["hunters"][number] & { photo: Photo | null };

export function Hunters({ rows, slug, name, fmt, usual, typeLabel }: { rows: Hunter[]; slug: string; name: string; fmt: Fmt; usual: Tally; typeLabel: (type: string) => string }) {
  const own = average(usual);
  return (
    <>
      <ol className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {rows.map((h) => {
          const avg = average(h)!;
          return (
            <li key={h.slug}>
              <Link href={duelHref(slug, h.slug, fmt)} prefetch={false} className="card card-link flex h-full items-center gap-3.5 p-3.5">
                <PlayerPhoto photo={h.photo} name={h.name} team={h.team} size="sm" credit="list" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-tight">{h.name}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                    {h.team ? <Flag mark={teamMark(h.team)} size="xs" /> : null}
                    <span>{[h.team, h.bowlingType ? typeLabel(h.bowlingType) : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="mt-2 block text-sm leading-snug">
                    <span className="sr-only">, </span>
                    {plural(h.runs, "run")} off {plural(h.balls, "ball")}
                    <span className="block text-muted">average {avg.toFixed(1)}</span>
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="score block text-[2.25rem]">{int(h.outs)}</span>
                  <span className="text-xs text-muted">wickets</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {own ? (
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">
          {name} averages {own.toFixed(1)} overall. A bowler who has bowled more balls has had more chances, so the most wickets does not always mean the best record.
        </p>
      ) : null}
      <PhotoCredits people={rows} className="mt-2" />
    </>
  );
}
