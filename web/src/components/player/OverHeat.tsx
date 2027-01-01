"use client";

import { useId, useState } from "react";
import { capitalise, int, plural } from "@/lib/format";
import { FEW_BALLS, heatRows, inOvers, overHeadline, type OverMap } from "@/lib/overs";

/** One hue from the surface to over half strength, where the text on it keeps its contrast in both themes. */
const shade = (heat: number | null) => (heat === null ? undefined : `color-mix(in oklab, var(--chart-1) ${Math.round(6 + 46 * heat)}%, var(--surface-2))`);

/**
 * A heat map of an innings: a column for every over or band of overs, and a
 * row each for how much, how fast and how often a wicket fell. The columns are
 * radio buttons, so the arrow keys walk through them.
 */
export function OverHeat({ m, name }: { m: OverMap; name: string }) {
  const id = useId();
  const bat = m.discipline === "batting";
  const rows = heatRows(m);
  const start = m.cells.reduce((b, c, i) => ((bat ? c.runs : c.balls) > (bat ? m.cells[b].runs : m.cells[b].balls) ? i : b), 0);
  const [at, setAt] = useState(start);
  const pick = m.cells[at];
  const dense = m.cells.length > 10;
  const wicket = bat ? "dismissal" : "wicket";
  return (
    <figure className="card m-0 min-w-0 p-4 sm:p-5">
      <figcaption>
        <h3 className="sub-title">{bat ? "With the bat" : "With the ball"}</h3>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed">{overHeadline(m, name)}</p>
      </figcaption>
      <div className="mt-5 flex gap-2">
        <div aria-hidden="true" className="flex w-9 shrink-0 flex-col gap-1 text-[0.6875rem] font-medium leading-tight text-muted sm:w-24 sm:text-xs">
          {rows.map((r) => (
            <span key={r.key} className="flex h-12 items-center sm:h-14">
              <span className="sm:hidden">{r.short}</span>
              <span className="max-sm:hidden">{r.label}</span>
            </span>
          ))}
          <span className="flex h-6 items-center">Over</span>
        </div>
        <fieldset className="min-w-0 flex-1">
          <legend className="sr-only">{name}, over by over. Pick one for its figures.</legend>
          <div className={`flex ${dense ? "gap-px sm:gap-0.5" : "gap-0.5 sm:gap-1"}`}>
            {m.cells.map((c, i) => (
              <label
                key={c.band}
                className={`flex min-w-0 flex-1 cursor-pointer flex-col gap-1 rounded-[4px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${i === at ? "outline-2 outline-offset-1 outline-fg/70" : ""}`}
              >
                <input type="radio" name={id} checked={i === at} onChange={() => setAt(i)} className="sr-only" />
                {rows.map((r) => (
                  <span
                    key={r.key}
                    className={`flex h-12 items-center justify-center overflow-hidden rounded-[3px] text-center text-xs font-semibold tabular-nums sm:h-14 ${r.heat[i] === null ? "border border-dashed border-line text-muted" : ""}`}
                    style={{ background: shade(r.heat[i]) }}
                  >
                    <span className="sr-only">{r.label}: </span>
                    <span className={dense ? "max-lg:sr-only" : "max-sm:text-[0.625rem]"}>{r.text[i]}</span>
                  </span>
                ))}
                <span className={`flex h-6 items-center justify-center whitespace-nowrap text-muted ${dense ? `text-[0.625rem] sm:text-xs ${i % 5 === 4 || i === 0 ? "" : "max-sm:sr-only"}` : "text-[0.625rem] sm:text-xs"}`}>
                  <span className="sr-only">{c.band.includes("-") || c.band.endsWith("+") ? "overs " : "over "}</span>
                  {/* On a phone only where a band begins: "11" for overs 11-15. */}
                  {dense ? c.band : <><span className="max-sm:sr-only">{c.band}</span><span aria-hidden="true" className="sm:hidden">{c.band.split("-")[0]}</span></>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <p className="mt-2 flex items-center justify-end gap-2 text-xs text-muted" aria-hidden="true">
        Less
        <span className="h-2.5 w-24 rounded-[3px]" style={{ background: `linear-gradient(to right, ${shade(0)}, ${shade(1)})` }} />
        More
      </p>
      <p className="mt-3 rounded-control bg-surface-2 px-3.5 py-3 text-sm leading-relaxed">
        <strong className="font-semibold">{capitalise(inOvers(pick.band))}:</strong>{" "}
        {pick.balls ? (
          <>
            {plural(pick.runs, "run")} {bat ? "off" : "conceded in"} {plural(pick.balls, "ball")}, {bat ? `${Math.round(pick.rate!)} per 100 balls` : `${pick.rate!.toFixed(1)} an over`}, and {plural(pick.outs, wicket)}
            {pick.outs ? `, one every ${Math.round(pick.balls / pick.outs)} balls` : ""}.{pick.few ? ` Fewer than ${FEW_BALLS} balls, so the rate is not coloured.` : ""}
          </>
        ) : (
          `${name} has not ${bat ? "faced" : "bowled"} a ball here.`
        )}
      </p>
      <details className="group mt-2">
        <summary className="inline-flex min-h-9 items-center text-sm font-medium text-fg underline decoration-control underline-offset-4">
          <span className="group-open:hidden">View as table</span>
          <span className="hidden group-open:inline">Hide table</span>
        </summary>
        <div className="overflow-x-auto" role="region" aria-label={`${bat ? "Batting" : "Bowling"} over by over, as a table`} tabIndex={0}>
          <table className="mt-1 w-full min-w-[22rem] max-w-2xl text-left text-xs sm:text-sm">
            <caption className="sr-only">{name}, {m.discipline}, over by over</caption>
            <thead>
              <tr className="text-xs text-muted">
                <th scope="col" className="py-1 font-medium">Overs</th>
                <th scope="col" className="py-1 pl-2 text-right font-medium">Balls</th>
                <th scope="col" className="py-1 pl-2 text-right font-medium">Runs</th>
                <th scope="col" className="py-1 pl-2 text-right font-medium">{bat ? "Strike rate" : "Runs an over"}</th>
                <th scope="col" className="py-1 pl-2 text-right font-medium">{bat ? "Dismissals" : "Wickets"}</th>
              </tr>
            </thead>
            <tbody>
              {m.cells.map((c) => (
                <tr key={c.band} className="border-t border-line">
                  <th scope="row" className="py-1.5 text-left font-medium">{c.band}</th>
                  <td className="py-1.5 pl-2 text-right">{int(c.balls)}</td>
                  <td className="py-1.5 pl-2 text-right">{int(c.runs)}</td>
                  <td className="py-1.5 pl-2 text-right">{c.rate === null ? "–" : bat ? c.rate.toFixed(0) : c.rate.toFixed(1)}</td>
                  <td className="py-1.5 pl-2 text-right">{int(c.outs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
