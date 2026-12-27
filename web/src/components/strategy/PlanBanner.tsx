/** The banner on top of a player's plan, on /strategy. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { PlayerHeader } from "@/lib/contract/db";
import type { Fmt, FormatKey } from "@/lib/contract/pipeline";
import { fmtOfKey } from "@/lib/data/rows";
import { formatKeyLabel } from "@/lib/format";
import { qs } from "@/lib/params";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "@/components/broadcast/Flag";
import { TeamBand } from "@/components/broadcast/TeamBand";
import { FormatTabs } from "@/components/data";
import { PlayerPhoto } from "@/components/PlayerPhoto";

/** Who a plan is for: the photo, the title, what stands out, a line of figures and the format switch, on the team's colours. */
export function PlanBanner({
  player,
  title,
  formatKey,
  formats,
  mode,
  list,
  marked = true,
  stats,
  note,
}: {
  player: PlayerHeader;
  title: string;
  formatKey: FormatKey;
  /** The formats to switch between. */
  formats: Fmt[];
  /** The tab of /strategy this banner belongs to. */
  mode: "player" | "out" | "face";
  /** What stands out, in big letters: "Weakest when batting". */
  list: { title: string; items: string[] };
  /** Whether each of them is a weakness, and so carries ▼. */
  marked?: boolean;
  stats: { label: string; value: string }[];
  /** Said under the figures, e.g. which matches they cover. */
  note?: ReactNode;
}) {
  const team = player.teams.join(", ") || player.country;
  const mark = teamMark(player.teams[0] ?? player.country ?? null);
  const f = fmtOfKey(formatKey);
  return (
    <div className="mt-6 overflow-hidden rounded-panel md:mt-8">
      <TeamBand mark={mark} label={`${player.name}, ${team ?? "team not recorded"}`}>
        <div className="flex items-start gap-4 sm:gap-7">
          <PlayerPhoto photo={player.photo} name={player.name} team={team} size="lg" tone="inherit" avatar={{ background: mark.deep, color: mark.on }} className="rise [&_img]:border-transparent" />
          <div className="min-w-0 flex-1">
            <p className="rise flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-sm font-bold uppercase tracking-[0.08em]">
              <Flag mark={mark} size="md" />
              <span>{team ?? "Team not recorded"}</span>
              <span aria-hidden="true">·</span>
              <span>{formatKeyLabel(formatKey)}</span>
            </p>
            <h2 className="rise rise-1 mt-2 font-display text-title text-balance break-words uppercase">{title}</h2>
            <p className="rise rise-2 mt-2 text-sm">
              <Link href={`/players/${player.slug}${qs({ f })}`} className="font-semibold underline underline-offset-4">
                Full profile <span aria-hidden="true">→</span>
              </Link>
            </p>
          </div>
        </div>
        {list.items.length ? (
          <div className="rise rise-2 mt-5">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.08em]">{list.title}</h3>
            <ul className="mt-1.5 flex flex-wrap gap-x-8 gap-y-1 font-display text-[1.625rem] font-extrabold uppercase leading-[1.05] sm:text-[2rem]">
              {list.items.map((x) => (
                <li key={x}>
                  {marked ? <span aria-hidden="true" className="mr-2 text-[0.6em]">▼</span> : null}
                  {x}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <dl className="rise rise-2 mt-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-10">
          {stats.map((x) => (
            <div key={x.label}>
              <dt className="font-display text-xs font-semibold uppercase tracking-[0.08em]">{x.label}</dt>
              <dd className="score mt-1 text-[2rem]">{x.value}</dd>
            </div>
          ))}
        </dl>
        {note ? <p className="mt-3 max-w-prose text-sm">{note}</p> : null}
        {formats.length > 1 ? (
          <div className="rise rise-3 theme-dark mt-6">
            <FormatTabs formats={formats} active={f} href={(x) => `/strategy${qs({ mode, p: player.slug, f: x })}`} label="Format of this plan" />
          </div>
        ) : null}
      </TeamBand>
    </div>
  );
}
