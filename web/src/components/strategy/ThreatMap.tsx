"use client";

import { useState } from "react";
import { Term } from "@/components/Term";
import { num } from "@/lib/format";
import { possessive } from "@/lib/names";
import { mapVerdict, type MapPoint, type PlanMap, type PlanMetric } from "@/lib/plan";
import { Label, PLAIN, TONE } from "./bits";

const WORDS = {
  batting: {
    right: "Scores faster",
    up: "Harder to get out",
    avoid: "Danger zone",
    attack: "Attack here",
    topLeft: "Slow but steady",
    bottomRight: "Fast but risky",
    intro: (n: string) => `Top right is where ${n} is most dangerous: scoring fast and hard to get out. Bottom left is where to attack.`,
  },
  bowling: {
    right: "Harder to score off",
    up: "Takes wickets more often",
    avoid: "Danger zone",
    attack: "Score here",
    topLeft: "Wickets, but runs too",
    bottomRight: "Tight, few wickets",
    intro: (n: string) => `Top right is where ${n} is most dangerous: hard to score off and taking wickets often. Bottom left is where to score.`,
  },
} as const;

/** The orange is a touch darker here, so the white number on it reaches 4.5:1 in the light theme. */
const FILL = { mixed: PLAIN, avoid: TONE.avoid, attack: `color-mix(in srgb, ${TONE.attack} 92%, black)` };
const fill = (z: MapPoint["zone"]) => FILL[z];

/**
 * Places a measure on 0-1 so that further right (or up) is always better for
 * the player. It always spans at least 10% either side of the overall figure,
 * so near-identical figures don't look far apart.
 */
function scale(m: PlanMetric, values: number[]): (v: number) => number {
  const centre = m.overall ?? values[0];
  const all = [...values, 0.9 * centre, 1.1 * centre];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = (hi - lo || 1) * 0.24; // keeps the dots off the corner labels on a phone
  return (v) => {
    const f = (v - lo + pad) / (hi - lo + 2 * pad);
    return m.higherIsBetter ? f : 1 - f;
  };
}

/** Dot width in pixels: area follows the balls behind it, with a floor that keeps it readable and easy to tap. */
const size = (balls: number, most: number) => Math.round(Math.max(26, 46 * Math.sqrt(balls / most)));

/**
 * A two-way map of the player's record: strike rate (or economy rate) across,
 * batting average (or bowling strike rate) going up, with the lines crossing at their overall
 * figures. Every dot is numbered and listed beside the map with its figures,
 * so nothing depends on colour, hovering or reading a position.
 */
export function ThreatMap({ map, name, discipline, gate }: { map: PlanMap; name: string; discipline: "batting" | "bowling"; gate: number }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [viewKey, setViewKey] = useState(map.views[0].key);
  const view = map.views.find((v) => v.key === viewKey) ?? map.views[0];
  const w = WORDS[discipline];
  const x = scale(view.x, view.points.map((p) => p.x));
  const y = scale(view.y, view.points.map((p) => p.y));
  const most = Math.max(...view.points.map((p) => p.balls));
  const at = view.points.find((p) => p.key === picked);
  const cx = 100 * x(view.x.overall!);
  const cy = 100 * y(view.y.overall!);
  const toggle = (k: string) => setPicked(picked === k ? null : k);
  const corner = "pointer-events-none absolute max-w-[42%] font-display text-[0.6875rem] font-bold uppercase leading-tight tracking-[0.06em] sm:text-sm";
  return (
    <section aria-labelledby={`${discipline}-map`} className="mt-12">
      <h2 id={`${discipline}-map`} className="section-title">
        {possessive(name)} threat map
      </h2>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">{w.intro(name)} A bigger dot means more balls.</p>
      {map.views.length > 1 ? (
        <div className="segmented mt-4" role="group" aria-label="Show on the map">
          {map.views.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={v.key === view.key}
              onClick={() => {
                setViewKey(v.key);
                setPicked(null);
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr]">
        <div className="card p-3 sm:p-5">
          <p className="label mb-2" aria-hidden="true">
            ↑ {w.up}
          </p>
          <div className="relative aspect-square overflow-hidden rounded-control border border-line bg-surface-2 sm:aspect-[4/3]">
            <span aria-hidden="true" className="absolute right-0 top-0 opacity-[0.16]" style={{ left: `${cx}%`, height: `${100 - cy}%`, background: TONE.avoid }} />
            <span aria-hidden="true" className="absolute bottom-0 left-0 opacity-[0.16]" style={{ width: `${cx}%`, height: `${cy}%`, background: TONE.attack }} />
            <span aria-hidden="true" className="absolute inset-y-0 w-px bg-line-strong" style={{ left: `${cx}%` }} />
            <span aria-hidden="true" className="absolute inset-x-0 h-px bg-line-strong" style={{ bottom: `${cy}%` }} />
            <span className={`${corner} right-2 top-2 text-right sm:right-3 sm:top-3`}>▲ {w.avoid}</span>
            <span className={`${corner} bottom-2 left-2 sm:bottom-3 sm:left-3`}>▼ {w.attack}</span>
            <span className={`${corner} left-2 top-2 text-muted sm:left-3 sm:top-3`}>{w.topLeft}</span>
            <span className={`${corner} bottom-2 right-2 text-right text-muted sm:bottom-3 sm:right-3`}>{w.bottomRight}</span>
            {[...view.points]
              .sort((a, b) => b.balls - a.balls)
              .map((p) => {
                const d = size(p.balls, most);
                const on = picked === p.key;
                return (
                  // The list beside the map holds the button for each dot (dots can overlap), so these are a shortcut for touch and mouse only.
                  <span
                    key={p.key}
                    aria-hidden="true"
                    title={p.label}
                    onClick={() => toggle(p.key)}
                    className={`absolute grid -translate-x-1/2 translate-y-1/2 cursor-pointer place-items-center rounded-full font-display text-sm font-bold ring-2 ring-surface transition-[background-color,transform] duration-200 hover:z-[5] hover:scale-110 ${on ? "z-[6] scale-125 !ring-[3px] !ring-fg" : "z-[1]"} ${picked && !on ? "text-fg" : "text-surface"}`}
                    style={{ left: `${100 * x(p.x)}%`, bottom: `${100 * y(p.y)}%`, width: d, height: d, background: picked && !on ? `color-mix(in srgb, ${fill(p.zone)} 30%, var(--surface-2))` : fill(p.zone) }}
                  >
                    {p.n}
                  </span>
                );
              })}
          </div>
          <p className="label mt-2 text-right" aria-hidden="true">
            {w.right} →
          </p>
          <p className="mt-2 min-h-[4.3rem] text-sm leading-relaxed sm:min-h-11" aria-live="polite">
            {at ? (
              <>
                <b className="font-semibold">{at.label}:</b> {view.x.label.toLowerCase()} {num(at.x, view.x.digits)}, {view.y.label.toLowerCase()} {num(at.y, view.y.digits)}. {mapVerdict(at, view, name, discipline)}
              </>
            ) : (
              <span className="text-muted">Tap a dot to see what it is.</span>
            )}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            The lines cross at {possessive(name)} overall figures: <Term id={view.x.term}>{view.x.label.toLowerCase()}</Term> {num(view.x.overall, view.x.digits)} and{" "}
            <Term id={view.y.term}>{view.y.label.toLowerCase()}</Term> {num(view.y.overall, view.y.digits)}.
          </p>
        </div>
        <div className="card h-fit overflow-hidden">
          <div className="grid grid-cols-[1fr_4rem_4rem] items-end gap-x-2 border-b border-line bg-surface-2 px-4 py-2.5 text-xs leading-tight text-muted" aria-hidden="true">
            <span />
            <span className="text-right">{view.x.label}</span>
            <span className="text-right">{view.y.label}</span>
          </div>
          <ul>
            {view.points.map((p) => (
              <li key={p.key} className="border-t border-line first:border-t-0">
                <button
                  type="button"
                  aria-pressed={picked === p.key}
                  onClick={() => toggle(p.key)}
                  className={`grid min-h-12 w-full grid-cols-[1fr_4rem_4rem] items-center gap-x-2 px-4 py-2 text-left text-sm transition-colors hover:bg-surface-2 ${picked === p.key ? "bg-surface-3" : ""}`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full font-display text-xs font-bold text-surface" style={{ background: fill(p.zone) }}>
                      {p.n}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-medium leading-tight"><Label text={p.label} /></span>
                      <span className="text-xs text-muted">{p.balls.toLocaleString("en-GB")} balls</span>
                    </span>
                  </span>
                  <span className="text-right tabular-nums">
                    <span className="sr-only">{view.x.label}: </span>
                    {num(p.x, view.x.digits)}
                  </span>
                  <span className="text-right tabular-nums">
                    <span className="sr-only">{view.y.label}: </span>
                    {num(p.y, view.y.digits)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {view.missing.length || view.small.length ? (
            <div className="space-y-1 border-t border-line px-4 py-3 text-xs leading-relaxed text-muted">
              {view.missing.length ? (
                <p>
                  Not on the map, because {name} {discipline === "batting" ? "has not got out there" : "has no wicket there"}: {view.missing.join(", ")}.
                </p>
              ) : null}
              {view.small.length ? (
                <p>
                  Not on the map, with fewer than {gate} balls: {view.small.join(", ")}.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
