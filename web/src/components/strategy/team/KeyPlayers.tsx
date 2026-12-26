"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DASH, int, num } from "@/lib/format";
import type { BatterLine, BowlerLine } from "@/lib/teamplan";
import { ScrollRegion } from "@/components/ScrollRegion";
import type { PlanSide } from "./types";

type Line = { id: string; name: string; slug: string | null; type?: string | null };
type Column<T> = { key: keyof T & string; digits?: number; /** Set for the columns a table can be ranked by. */ rank?: string; /** Its name on a phone, when the full ones would wrap. */ short?: string; /** Smaller figures rank first. */ low?: boolean };

// In the order of BATTER_HEADS and BOWLER_HEADS (tables.tsx).
const BATTING: Column<BatterLine>[] = [
  { key: "runs", rank: "Runs" },
  { key: "average", digits: 1, rank: "Average" },
  { key: "strikeRate", digits: 1, rank: "Strike rate" },
  { key: "hundreds" },
  { key: "fifties" },
  { key: "highest" },
  { key: "innings" },
];
const BOWLING: Column<BowlerLine>[] = [
  { key: "wickets", rank: "Wickets" },
  { key: "average", digits: 1, rank: "Average", low: true },
  { key: "economy", digits: 2, rank: "Economy", low: true },
  { key: "strikeRate", digits: 1, rank: "Strike rate", short: "SR", low: true },
  { key: "fiveWickets" },
  { key: "innings" },
];

/** A ranked table with a bar for the figure it is ranked by, best first. */
function RankTable<T extends Line>({ title, rows, columns, heads, first, caption, color, f }: { title: string; rows: T[]; columns: Column<T>[]; heads: ReactNode; first: string; caption: string; color: string; f: string }) {
  const [by, setBy] = useState<string>(columns[0].key);
  const column = columns.find((c) => c.key === by)!;
  const read = (r: T, key: keyof T) => r[key] as number | null;
  const sorted = [...rows].sort((a, b) => {
    const [x, y] = [read(a, column.key), read(b, column.key)];
    // No figure (never out, no wicket) always goes last.
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return column.low ? x - y : y - x;
  });
  const max = Math.max(...rows.map((r) => read(r, column.key) ?? 0), 0.01);
  return (
    <section className="card h-fit overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
        <h3 className="sub-title">{title}</h3>
        <div className="segmented" role="group" aria-label={`Rank ${title.toLowerCase()} by`}>
          {columns
            .filter((c) => c.rank)
            .map((c) => (
              <button key={c.key} type="button" aria-pressed={c.key === by} onClick={() => setBy(c.key)} className="!px-2.5">
                {c.short ? (
                  <>
                    <span className="max-sm:hidden">{c.rank}</span>
                    <span className="sm:hidden">{c.short}</span>
                  </>
                ) : (
                  c.rank
                )}
              </button>
            ))}
        </div>
      </div>
      <ScrollRegion label={caption} className="border-t border-line">
        <table className="data-table sticky-first">
          <caption className="sr-only">
            {caption}, ranked by {column.rank!.toLowerCase()}
          </caption>
          <thead>
            <tr>
              <th scope="col">{first}</th>
              {heads}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  {r.slug ? (
                    <Link href={`/strategy?mode=player&p=${r.slug}&f=${f}`} className="link-quiet">{r.name}</Link>
                  ) : (
                    r.name
                  )}
                  {r.type ? <span className="block text-xs font-normal leading-snug text-muted">{r.type}</span> : null}
                  <span aria-hidden="true" className="mt-1.5 block h-1.5 max-w-40">
                    <span className="block h-full rounded-r-[3px] transition-[width] duration-500" style={{ width: `${(100 * (read(r, column.key) ?? 0)) / max}%`, background: color }} />
                  </span>
                </th>
                {columns.map((c) => {
                  const v = read(r, c.key);
                  return (
                    <td key={c.key} className={`num ${c.key === by ? "font-semibold" : ""}`}>
                      {v === null ? DASH : c.digits === undefined ? int(v) : num(v, c.digits)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </section>
  );
}

export type PlayersView = { side: PlanSide; batters: BatterLine[]; bowlers: BowlerLine[] };

/** Both sides' leading batters and bowlers in the plan's period, one side at a time. The headings come from the server (ColHead). */
export default function KeyPlayers({ views, f, start = 0, batterHeads, bowlerHeads }: { views: PlayersView[]; f: string; start?: number; batterHeads: ReactNode; bowlerHeads: ReactNode }) {
  const [at, setAt] = useState(start);
  const { side, batters, bowlers } = views[at] ?? views[0];
  const none = (what: string) => <p className="card h-fit px-5 py-4 text-sm text-muted">No {what} records for {side.name} in this period.</p>;
  return (
    <>
      {views.length > 1 ? (
        <div className="segmented" role="group" aria-label="Whose players">
          {views.map((v, i) => (
            <button key={v.side.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
              {v.side.name}
            </button>
          ))}
        </div>
      ) : (
        <p className="flex items-center gap-2 font-semibold">
          <span aria-hidden="true" className="h-3 w-3 rounded-[3px]" style={{ background: side.color }} />
          {side.name}
        </p>
      )}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        {batters.length ? <RankTable key={`${side.id}-bat`} title="Batters" rows={batters} columns={BATTING} heads={batterHeads} first="Batter" caption={`${side.name}'s leading batters`} color={side.color} f={f} /> : none("batting")}
        {bowlers.length ? <RankTable key={`${side.id}-bowl`} title="Bowlers" rows={bowlers} columns={BOWLING} heads={bowlerHeads} first="Bowler" caption={`${side.name}'s leading bowlers`} color={side.color} f={f} /> : none("bowling")}
      </div>
    </>
  );
}
