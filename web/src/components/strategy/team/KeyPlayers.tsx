"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DASH, int, num } from "@/lib/format";
import type { BatterLine, BowlerLine } from "@/lib/teamplan";
import { ScrollRegion } from "@/components/ScrollRegion";
import type { PlanSide } from "./types";

type Line = { id: string; name: string; slug: string | null; type?: string | null };
type Column<T> = { key: keyof T & string; label: string; full: string; digits?: number; /** Smaller figures rank first. */ low?: boolean };

const BATTING: Column<BatterLine>[] = [
  { key: "innings", label: "Inns", full: "Innings" },
  { key: "runs", label: "Runs", full: "Runs" },
  { key: "average", label: "Avg", full: "Batting average", digits: 1 },
  { key: "strikeRate", label: "SR", full: "Strike rate", digits: 1 },
  { key: "hundreds", label: "100s", full: "Hundreds" },
  { key: "fifties", label: "50s", full: "Fifties" },
  { key: "highest", label: "HS", full: "Highest score" },
];
const BOWLING: Column<BowlerLine>[] = [
  { key: "innings", label: "Inns", full: "Innings" },
  { key: "wickets", label: "Wkts", full: "Wickets" },
  { key: "average", label: "Avg", full: "Bowling average", digits: 1, low: true },
  { key: "economy", label: "Econ", full: "Economy rate", digits: 2, low: true },
  { key: "strikeRate", label: "SR", full: "Bowling strike rate", digits: 1, low: true },
  { key: "fiveWickets", label: "5w", full: "Five-wicket hauls" },
];

/** A ranked table; tapping a heading ranks by that column, best first, and tapping it again turns the order round. */
function RankTable<T extends Line>({ rows, columns, main, first, caption, color, f }: { rows: T[]; columns: Column<T>[]; main: keyof T & string; first: string; caption: string; color: string; f: string }) {
  const [by, setBy] = useState<{ key: string; flip: boolean }>({ key: main, flip: false });
  const column = columns.find((c) => c.key === by.key)!;
  const read = (r: T, key: keyof T) => r[key] as number | null;
  const upward = Boolean(column.low) !== by.flip;
  const sorted = [...rows].sort((a, b) => {
    const [x, y] = [read(a, column.key), read(b, column.key)];
    // No figure (never out, no wicket) always goes last.
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return upward ? x - y : y - x;
  });
  const max = Math.max(...rows.map((r) => read(r, main) ?? 0), 1);
  return (
    <div className="card overflow-hidden">
      <ScrollRegion label={caption}>
        <table className="data-table sticky-first">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{first}</th>
              {columns.map((c) => {
                const on = c.key === column.key;
                return (
                  <th key={c.key} scope="col" className="num !p-0" aria-sort={on ? (upward ? "ascending" : "descending") : undefined}>
                    <button type="button" title={`Rank by ${c.full.toLowerCase()}`} onClick={() => setBy({ key: c.key, flip: on && !by.flip })} className={`inline-flex min-h-10 w-full items-center justify-end gap-1 px-2.5 uppercase hover:text-fg ${on ? "text-fg" : ""}`}>
                      <span aria-hidden="true">{c.label}</span>
                      <span className="sr-only">{c.full}</span>
                      <span aria-hidden="true" className={`text-[0.625rem] ${on ? "" : "opacity-0"}`}>{on && upward ? "▲" : "▼"}</span>
                    </button>
                  </th>
                );
              })}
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
                    <span className="block h-full rounded-r-[3px]" style={{ width: `${(100 * (read(r, main) ?? 0)) / max}%`, background: color }} />
                  </span>
                </th>
                {columns.map((c) => {
                  const v = read(r, c.key);
                  return (
                    <td key={c.key} className={`num !px-2.5 ${c.key === column.key ? "font-semibold" : ""}`}>
                      {v === null ? DASH : c.digits === undefined ? int(v) : num(v, c.digits)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </div>
  );
}

export type PlayersView = { side: PlanSide; batters: BatterLine[]; bowlers: BowlerLine[] };

/** Both sides' leading batters and bowlers in the plan's period, one side at a time. */
export default function KeyPlayers({ views, f, intro }: { views: PlayersView[]; f: string; intro: ReactNode }) {
  const [at, setAt] = useState(0);
  const { side, batters, bowlers } = views[at] ?? views[0];
  const none = <p className="card px-5 py-4 text-sm text-muted">No records in this period.</p>;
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
      ) : null}
      {intro}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        {batters.length ? <RankTable key={`${side.id}-bat`} rows={batters} columns={BATTING} main="runs" first="Batter" caption={`${side.name}'s leading batters`} color={side.color} f={f} /> : none}
        {bowlers.length ? <RankTable key={`${side.id}-bowl`} rows={bowlers} columns={BOWLING} main="wickets" first="Bowler" caption={`${side.name}'s leading bowlers`} color={side.color} f={f} /> : none}
      </div>
    </>
  );
}
