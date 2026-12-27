/** The batters who did best against the bowler, each opening the two players' face to face. */
import Link from "next/link";
import type { FaceRecord } from "@/lib/contract/db";
import type { Fmt, PlayerPhoto as Photo } from "@/lib/contract/pipeline";
import { int, plural } from "@/lib/format";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "@/components/broadcast/Flag";
import { PhotoCredits, PlayerPhoto } from "@/components/PlayerPhoto";
import { duelHref } from "@/components/player/Rivals";

export type Master = FaceRecord["masters"][number] & { photo: Photo | null };
const HAND: Record<string, string> = { left: "Left-hander", right: "Right-hander" };

export function Masters({ rows, slug, fmt }: { rows: Master[]; slug: string; fmt: Fmt }) {
  return (
    <>
      <ol className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {rows.map((h) => (
          <li key={h.slug}>
            <Link href={duelHref(h.slug, slug, fmt)} prefetch={false} className="card card-link flex h-full items-center gap-3.5 p-3.5">
              <PlayerPhoto photo={h.photo} name={h.name} team={h.team} size="sm" credit="list" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-tight">{h.name}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                  {h.team ? <Flag mark={teamMark(h.team)} size="xs" /> : null}
                  <span>{[h.team, h.hand ? HAND[h.hand] : null].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="mt-2 block text-sm leading-snug">
                  <span className="sr-only">, </span>
                  {plural(h.balls, "ball")}, {h.outs ? `out ${h.outs === 1 ? "once" : `${h.outs} times`}` : "never out"}
                  <span className="block text-muted">{h.outs ? `average ${(h.runs / h.outs).toFixed(1)}, ` : ""}strike rate {((100 * h.runs) / h.balls).toFixed(0)}</span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="score block text-[2.25rem]">{int(h.runs)}</span>
                <span className="text-xs text-muted">runs</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <PhotoCredits people={rows} className="mt-2" />
    </>
  );
}
