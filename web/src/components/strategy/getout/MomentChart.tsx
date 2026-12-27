"use client";

import { useId, useState, type ReactNode } from "react";
import { plural } from "@/lib/format";
import { RANK_OUTS } from "@/lib/getout";
import { Label } from "../bits";
import { COLOR, Diamond, LevelSign } from "./marks";
import type { MomentView } from "./model";

const per100 = (n: number) => n.toFixed(1);

/** The column to open on: the clearest call, or simply the first when none stands out, so that luck is never pointed at. */
export function startOf(items: MomentView["items"]): number {
  return Math.max(0, items.reduce((b, x, i) => (x.clear && (b < 0 || x.chance > items[b].chance) ? i : b), -1));
}

/**
 * How often a ball brings a wicket in each part of an innings: a column per
 * part, a dashed line for the batter's usual and a diamond for similar
 * batters. The columns are radio buttons, so the arrow keys walk through them.
 */
export function MomentChart({ m, name, headline, table }: { m: MomentView; name: string; headline: string; table: ReactNode }) {
  const id = useId();
  const [at, setAt] = useState(() => startOf(m.items));
  const own = (100 * m.usual.outs) / m.usual.balls;
  const max = Math.max(own, ...m.items.map((x) => Math.max(x.chance, x.typical ?? 0))) * 1.06;
  const pick = m.items[at];
  return (
    <figure className="card m-0 flex min-w-0 flex-col p-4 sm:p-5">
      <figcaption>
        <h3 className="sub-title">{m.title}</h3>
        <p className="mt-1 text-sm leading-relaxed">{headline}</p>
      </figcaption>
      <fieldset className="relative mt-5 min-w-0">
        <legend className="sr-only">{m.title}: wickets per 100 balls. Pick one for its figures.</legend>
        <div className="relative flex gap-1.5 sm:gap-2.5">
          {m.items.map((x, i) => (
            <label
              key={x.key}
              className={`group relative flex min-w-0 flex-1 cursor-pointer flex-col rounded-control px-0.5 pb-1.5 pt-1 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${i === at ? "bg-surface-3" : "hover:bg-surface-2"}`}
            >
              <input type="radio" name={id} checked={i === at} onChange={() => setAt(i)} className="sr-only" />
              <span aria-hidden="true" className="relative mx-auto block h-36 w-full max-w-16 border-b border-line-strong sm:h-44">
                <span className="absolute inset-x-[18%] bottom-0 rounded-t-[4px]" style={{ height: `${(100 * x.chance) / max}%`, background: x.clear ? COLOR.hard : COLOR.even }} />
                {x.typical !== null ? <Diamond className="absolute left-1/2 -translate-x-1/2 translate-y-1/2" style={{ bottom: `${(100 * x.typical) / max}%` }} /> : null}
              </span>
              <span className="mt-2 text-center">
                <span className="score block text-xl">
                  {x.clear ? <span className="mr-0.5 text-[0.6em]"><LevelSign level="hard" /></span> : null}
                  {per100(x.chance)}
                </span>
                <span className={`mt-1 block text-xs leading-tight text-muted ${x.short.includes(" ") ? "" : "whitespace-nowrap"}`}>
                  <span className="sr-only">wickets per 100 balls, </span>
                  <Label text={x.short} />
                </span>
              </span>
            </label>
          ))}
          {/* The usual, across every column. The box has the height of the plot alone. */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1 h-36 sm:h-44">
            <span className="absolute inset-x-0 border-t-2 border-dashed border-fg/70" style={{ bottom: `${(100 * own) / max}%` }} />
          </span>
        </div>
      </fieldset>
      <p className="mt-1.5 text-center font-display text-xs font-semibold uppercase tracking-[0.08em] text-muted">{m.axis}</p>
      <p className="mt-3 rounded-control bg-surface-2 px-3.5 py-3 text-sm leading-relaxed">
        <strong className="font-semibold">{pick.label}:</strong> {plural(pick.outs, "dismissal")} in {plural(pick.balls, "ball")}, which is {per100(pick.chance)} per 100 balls.
        {pick.typical !== null ? ` Similar batters: ${per100(pick.typical)}.` : ""}
        {pick.outs >= RANK_OUTS ? ` ${name} averages ${(pick.runs / pick.outs).toFixed(1)} on these balls.` : ""}
      </p>
      {m.note ? <p className="mt-2 text-xs leading-relaxed text-muted">{m.note}</p> : null}
      {table}
    </figure>
  );
}
