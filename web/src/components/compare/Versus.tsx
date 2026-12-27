/** The two-player building blocks of the Compare page: a colour key, a table with bars from the middle, and paired bars. Player A is always blue, B orange. */
import type { ReactNode } from "react";
import { DAGGER, MIN_OUTS, MIN_RATE_BALLS, type Measure } from "@/lib/compare";
import { Term } from "@/components/Term";

export const PAIR = { a: "var(--chart-1)", b: "var(--chart-2)" } as const;
export type Names = { a: string; b: string };

export function PairKey({ names, className = "" }: { names: Names; className?: string }) {
  return (
    <p className={`flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium ${className}`}>
      {(["a", "b"] as const).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-3 w-3 rounded-[2px]" style={{ background: PAIR[s] }} />
          {names[s]}
        </span>
      ))}
    </p>
  );
}

/** Values either side of the measure's name, with a bar for each growing out from the middle; the better figure is highlighted. */
export function MeasureTable({ rows, names, caption }: { rows: Measure[]; names: Names; caption: string }) {
  const cell = (m: Measure, s: "a" | "b") => (
    <td className={`w-[24%] px-2 py-3 align-middle sm:px-4 ${s === "a" ? "text-left" : "text-right"}`}>
      <span className={`score inline-block rounded-control px-2 py-1 text-xl sm:text-2xl ${m.lead === s ? "bg-positive-soft text-positive" : ""}`}>{m[s].text}</span>
      {m.lead === s ? <span className="sr-only"> (better)</span> : null}
    </td>
  );
  const few = rows.some((m) => m.few);
  const partial = rows.some((m) => m.a.text.endsWith(DAGGER) || m.b.text.endsWith(DAGGER));
  return (
    <div className="card overflow-hidden">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line bg-surface-2">
            <th scope="col" className="w-[24%] px-3 py-2.5 text-left font-display text-sm font-bold uppercase leading-tight tracking-[0.03em] sm:px-5">
              <span aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: PAIR.a }} />
              {names.a}
            </th>
            <th scope="col" className="px-2 py-2.5 text-center text-xs font-medium text-muted">
              Better figure highlighted
            </th>
            <th scope="col" className="w-[24%] px-3 py-2.5 text-right font-display text-sm font-bold uppercase leading-tight tracking-[0.03em] sm:px-5">
              <span aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: PAIR.b }} />
              {names.b}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const max = Math.max(m.a.value ?? 0, m.b.value ?? 0) || 1;
            const width = (v: number | null) => `${(100 * (v ?? 0)) / max}%`;
            return (
              <tr key={m.key} className="border-b border-line last:border-b-0">
                {cell(m, "a")}
                <th scope="row" className="px-1 py-3 text-center text-sm font-medium">
                  {m.term ? <Term id={m.term}>{m.label}</Term> : m.label}
                  <span className="mt-1.5 grid grid-cols-2 gap-[2px]" aria-hidden="true">
                    <span className="flex h-2 justify-end rounded-l-full bg-surface-3">
                      <span className="wipe h-2 rounded-l-full" style={{ width: width(m.a.value), background: PAIR.a }} />
                    </span>
                    <span className="flex h-2 rounded-r-full bg-surface-3">
                      <span className="wipe h-2 rounded-r-full" style={{ width: width(m.b.value), background: PAIR.b }} />
                    </span>
                  </span>
                </th>
                {cell(m, "b")}
              </tr>
            );
          })}
        </tbody>
      </table>
      {partial || few ? (
        <p className="border-t border-line px-4 py-2.5 text-xs leading-relaxed text-muted sm:px-5">
          {partial ? `${DAGGER} covers only the matches with ball-by-ball data, so no side is highlighted there; everything else is the full career. ` : ""}
          {few ? `An average is only called better from ${MIN_OUTS} dismissals or wickets on both sides, and a rate from ${MIN_RATE_BALLS} balls.` : ""}
        </p>
      ) : null}
    </div>
  );
}

export type PairRow = { key: string; label: ReactNode; a: PairValue; b: PairValue };
export type PairValue = { value: number | null; text: string; note?: string };

/** Two bars per row from the same zero, each with its value and the sample behind it. */
export function PairBars({ title, sub, rows, names, max, level: Heading = "h4" }: { title: ReactNode; sub?: ReactNode; rows: PairRow[]; names: Names; max?: number; level?: "h3" | "h4" }) {
  const top = max ?? (Math.max(...rows.flatMap((r) => [r.a.value ?? 0, r.b.value ?? 0])) || 1);
  return (
    <div className="card p-4 sm:p-5">
      <Heading className="sub-title">{title}</Heading>
      {sub ? <p className="mt-0.5 text-xs leading-relaxed text-muted">{sub}</p> : null}
      <PairKey names={names} className="mt-2" />
      <ul className="mt-3 space-y-3.5">
        {rows.map((r) => (
          <li key={r.key}>
            <p className="text-sm font-medium">{r.label}</p>
            {(["a", "b"] as const).map((s) => (
              <p key={s} className="mt-1 grid grid-cols-[minmax(0,1fr)_7.25rem] items-center gap-3">
                <span className="sr-only">{names[s]}: </span>
                <span aria-hidden="true" className="h-2.5 rounded-r-[3px] bg-surface-3">
                  <span className="wipe block h-2.5 rounded-r-[3px]" style={{ width: `${Math.min(100, (100 * (r[s].value ?? 0)) / top)}%`, background: PAIR[s] }} />
                </span>
                <span className="text-right text-xs tabular-nums text-muted">
                  <span className="text-sm font-semibold text-fg">{r[s].text}</span>
                  {r[s].note ? <span className="ml-1.5">{r[s].note}</span> : null}
                </span>
              </p>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
