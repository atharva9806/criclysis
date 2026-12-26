"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { changeStep, type Heat } from "@/lib/breakdown";
import { capitalise } from "@/lib/format";
import type { PlanMetric, PlanSide } from "@/lib/plan";
import { partner, weakestRow } from "@/lib/weakspots";
import { ICON, Label, TONE, counts, figure, show, toneOf } from "./bits";

const mix = (tone: string, share: number) => `color-mix(in srgb, ${tone} ${share}%, var(--surface))`;
const FILL = { [-2]: mix(TONE.attack, 45), [-1]: mix(TONE.attack, 20), 0: "var(--surface-2)", 1: mix(TONE.avoid, 20), 2: mix(TONE.avoid, 45) } as const;

/**
 * Bowling type by phase for a batter, the batter's hand by phase for a bowler.
 * Every square is a button, with one tab stop for the whole grid and the
 * arrow keys to move about in it. A square below `gate` balls has its figure
 * but no colour.
 */
export function PlayerHeatmap({ heat, metric, side, title }: { heat: Heat; metric: PlanMetric; side: PlanSide; title: string }) {
  const { discipline, gate, overall } = side;
  const table = useRef<HTMLTableElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const grid = [{ key: "all", label: discipline === "batting" ? "All bowling" : "All batters", cells: [...heat.all, overall] }, ...heat.rows.map((r) => ({ key: r.key, label: r.label, cells: [...r.cells, r.all] }))];
  const columns = [...heat.columns, "All phases"];
  const name = (r: number, c: number) => `${grid[r].label}, ${c === columns.length - 1 ? "all phases" : columns[c].toLowerCase()}`;

  // The square to start on: the weakest pairing with enough balls.
  const weakest = weakestRow(heat.rows.flatMap((r) => r.cells.filter((x) => x !== null)), metric, side);
  const wr = weakest ? heat.rows.findIndex((r) => r.cells.includes(weakest)) : -1;
  const start = weakest ? `${wr + 1}-${heat.rows[wr].cells.indexOf(weakest)}` : null;
  const at = picked ?? start ?? `0-${columns.length - 1}`;
  const [ar, ac] = at.split("-").map(Number);
  const cell = grid[ar].cells[ac];
  const next = partner(metric, discipline, side.metrics);

  function move(e: KeyboardEvent) {
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    const from = (e.target as HTMLElement).closest<HTMLElement>("[data-at]")?.dataset.at;
    if (!step || !from) return;
    e.preventDefault();
    let [r, c] = from.split("-").map(Number);
    do {
      r += step[0];
      c += step[1];
    } while (grid[r] && c >= 0 && c < columns.length && !grid[r].cells[c]);
    const to = table.current?.querySelector<HTMLElement>(`[data-at="${r}-${c}"]`);
    if (!to) return;
    setPicked(`${r}-${c}`);
    to.focus();
  }

  return (
    <figure className="card m-0 overflow-hidden">
      <figcaption className="px-4 pt-4 sm:px-5">
        <span className="sub-title block">{title}</span>
        <span className="text-sm text-muted">{metric.label}, with the balls behind it. Tap a square for more.</span>
      </figcaption>
      <table ref={table} onKeyDown={move} className="mt-3 w-full table-fixed border-separate border-spacing-[3px] px-2 text-sm sm:px-4">
        <caption className="sr-only">
          {title}: {metric.label}
        </caption>
        <thead>
          <tr>
            <td className="w-[31%] sm:w-[34%]" />
            {columns.map((c) => (
              <th key={c} scope="col" className="px-0.5 pb-1 align-bottom font-display text-xs font-semibold uppercase leading-tight tracking-[0.02em] text-muted">
                <Label text={c} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row, r) => (
            <tr key={row.key}>
              <th scope="row" className={`pr-1 text-left text-xs leading-tight sm:text-sm ${r === 0 ? "font-semibold" : "font-medium"}`}>
                {row.label}
              </th>
              {row.cells.map((x, c) => {
                const id = `${r}-${c}`;
                if (!x)
                  return (
                    <td key={id} className="p-0 text-center text-muted">
                      <span aria-hidden="true">·</span>
                      <span className="sr-only">too few balls</span>
                    </td>
                  );
                const v = x.values[metric.key] ?? null;
                const enough = x.balls >= gate;
                const tone = enough ? toneOf(v, metric) : null;
                const step = enough ? changeStep(v, metric) : 0;
                const on = id === at;
                return (
                  <td key={id} className="p-0">
                    <button
                      type="button"
                      data-at={id}
                      tabIndex={on ? 0 : -1}
                      aria-pressed={on}
                      aria-label={`${name(r, c)}: ${figure(x, metric, discipline)}${tone === "attack" ? ", worse than overall" : tone === "avoid" ? ", better than overall" : ""}, ${x.balls.toLocaleString("en-GB")} balls${enough ? "" : ", too few to judge"}`}
                      onClick={() => setPicked(id)}
                      className={`flex min-h-12 w-full flex-col items-center justify-center rounded-[4px] px-0.5 py-1 leading-none transition-shadow focus-visible:relative focus-visible:z-[1] ${enough ? "" : "border border-dashed border-line-strong text-muted"} ${on ? "shadow-[inset_0_0_0_2px_var(--fg)]" : "hover:shadow-[inset_0_0_0_1px_var(--muted)]"}`}
                      style={{ background: enough ? FILL[step] : undefined }}
                    >
                      <span className="flex items-center gap-0.5">
                        {step && tone ? (
                          <span aria-hidden="true" className="text-[0.5rem]">
                            {ICON[tone]}
                          </span>
                        ) : null}
                        <span className={v === null ? "text-[0.6875rem] leading-tight" : `font-display text-base font-bold tabular-nums sm:text-lg ${enough ? "" : "font-medium"}`}>{figure(x, metric, discipline)}</span>
                      </span>
                      <span className="mt-0.5 text-[0.6875rem] tabular-nums">{x.balls.toLocaleString("en-GB")}</span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mx-4 mt-3 min-h-[4.3rem] text-sm leading-relaxed sm:mx-5 sm:min-h-11" aria-live="polite">
        {cell ? (
          <>
            {at === start ? <span className="mr-1 font-semibold">Weakest pairing:</span> : null}
            <b className="font-semibold">{at === start ? lowerFirst(name(ar, ac)) : capitalise(name(ar, ac))}.</b> {metric.label} {figure(cell, metric, discipline)}
            {metric.overall !== null && cell !== overall ? ` against ${show(metric.overall, metric)} overall` : ""}
            {next ? `, ${next.label.toLowerCase()} ${figure(cell, next, discipline)}` : ""}, from {counts(cell, discipline)}.{cell.balls < gate ? " Too few balls to judge." : ""}
          </>
        ) : null}
      </p>
      <p className="mx-4 mb-4 mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted sm:mx-5">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="flex">
            <span className="h-3 w-3 rounded-l-[3px]" style={{ background: FILL[-1] }} />
            <span className="h-3 w-3 rounded-r-[3px]" style={{ background: FILL[-2] }} />
          </span>
          ▼ Weaker, 20% or more in the darker shade
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="flex">
            <span className="h-3 w-3 rounded-l-[3px]" style={{ background: FILL[1] }} />
            <span className="h-3 w-3 rounded-r-[3px]" style={{ background: FILL[2] }} />
          </span>
          ▲ Stronger
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-3 w-3 rounded-[3px] border border-dashed border-line-strong" /> Fewer than {gate} balls
        </span>
      </p>
    </figure>
  );
}

const lowerFirst = (s: string) => s[0].toLowerCase() + s.slice(1);
