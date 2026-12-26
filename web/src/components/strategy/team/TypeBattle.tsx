"use client";

import { useId, useState, type ReactNode } from "react";
import { int, num, plural } from "@/lib/format";
import type { TermKey } from "@/lib/glossary";
import { LEVEL, MIN_AVERAGE_WICKETS, versusUsual, type TypeBattle as Battle, type TypeMetricKey, type TypePair } from "@/lib/teamplan";
import { Term } from "@/components/Term";
import { PLAIN, TONE } from "../bits";
import { SideTag, Tables } from "./parts";
import type { PlanSide } from "./types";

export type TypeView = { bat: PlanSide; bowl: PlanSide; battle: Battle; table: ReactNode };

type Metric = { key: TypeMetricKey; label: string; /** On the button, where the long one would wrap on a phone. */ short?: string; term: TermKey; digits: number; suffix: string; higherIsBetter: boolean };
const METRICS: Metric[] = [
  { key: "average", label: "Batting average", short: "Average", term: "battingAverage", digits: 1, suffix: "", higherIsBetter: true },
  { key: "strikeRate", label: "Strike rate", term: "strikeRate", digits: 1, suffix: "", higherIsBetter: true },
  { key: "dotPct", label: "Dot-ball %", term: "dotBallPct", digits: 1, suffix: "%", higherIsBetter: false },
];

/** The charted figure: an average needs a few wickets behind it, the others only the balls every row has. */
const charted = (r: TypePair, key: TypeMetricKey) => (key === "average" && r.bat.wickets < MIN_AVERAGE_WICKETS ? null : r.bat[key]);

const show = (v: number | null, m: Metric) => (v === null ? "no wicket" : `${num(v, m.digits)}${m.suffix}`);

function TypeRow({ r, view, metric, max, maxShare }: { r: TypePair; view: TypeView; metric: Metric; max: number; maxShare: number }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { bat, bowl, battle } = view;
  const v = charted(r, metric.key);
  const usual = battle.usual[metric.key];
  const versus = v === null ? 0 : versusUsual(v, usual, metric.higherIsBetter);
  const share = r.bowl?.share ?? 0;
  const [icon, word, color] = versus < 0 ? ["▼", "worse than usual", TONE.attack] : versus > 0 ? ["▲", "better than usual", TONE.avoid] : ["", "about as usual", PLAIN];
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="grid w-full grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2 px-4 py-3 text-left text-sm transition-colors hover:bg-surface-2 sm:px-5 lg:grid-cols-[13rem_1fr_1fr_auto]">
        <span className="min-w-0">
          <span className="block font-semibold leading-snug">{r.label}</span>
          <span className="block text-xs text-muted">{plural(r.bat.balls, "ball")} faced</span>
        </span>
        <span className="col-span-2 row-start-2 flex items-center gap-3 lg:col-span-1 lg:row-start-auto">
          <SideTag side={bat} className="w-14 lg:hidden" />
          <span aria-hidden="true" className="relative h-3 min-w-0 flex-1">
            <span className="block h-full rounded-r-[4px] transition-[width,background-color] duration-500" style={{ width: `${v === null ? 0 : (100 * v) / max}%`, background: color }} />
            {usual !== null ? <span className="absolute -inset-y-1 w-0.5 bg-fg shadow-[0_0_0_1.5px_var(--surface)] transition-[left] duration-500" style={{ left: `min(${(100 * usual) / max}%, calc(100% - 2px))` }} /> : null}
          </span>
          <span className="flex w-20 shrink-0 items-baseline justify-end gap-1.5">
            <span aria-hidden="true" className="text-xs" style={{ color }}>{icon}</span>
            <span className={v === null ? "text-xs text-muted" : "score text-xl"}>{v === null ? plural(r.bat.wickets, "wicket") : show(v, metric)}</span>
            <span className="sr-only">{v === null ? `, too few for a batting average for ${bat.name}.` : ` ${metric.label.toLowerCase()} for ${bat.name}, ${word}.`}</span>
          </span>
        </span>
        <span className="col-span-2 row-start-3 flex items-center gap-3 lg:col-span-1 lg:row-start-auto">
          <SideTag side={bowl} className="w-14 lg:hidden" />
          <span aria-hidden="true" className="h-3 min-w-0 flex-1">
            <span className="block h-full rounded-r-[4px]" style={{ width: `${(100 * share) / maxShare}%`, background: bowl.color }} />
          </span>
          <span className="w-20 shrink-0 text-right">
            <span className={r.bowl ? "score text-xl" : "text-xs text-muted"}>{!r.bowl ? "none" : share < 0.5 ? "<1%" : `${num(share, 0)}%`}</span>
            <span className="sr-only"> of the balls {bowl.name} bowl.</span>
          </span>
        </span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`col-start-2 row-start-1 text-muted transition-transform lg:col-start-4 ${open ? "rotate-180" : ""}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div id={id} hidden={!open} className="space-y-2 bg-surface-2 px-4 py-4 text-sm leading-relaxed sm:px-5">
        {open ? (
          <>
            <p>
              <strong className="font-semibold">{bat.name} against it:</strong> batting average {show(r.bat.average, METRICS[0])}, strike rate {show(r.bat.strikeRate, METRICS[1])}, {show(r.bat.dotPct, METRICS[2])} dot balls ({plural(r.bat.wickets, "wicket")} in {plural(r.bat.balls, "ball")}). Against all bowling: {show(battle.usual.average, METRICS[0])}, {show(battle.usual.strikeRate, METRICS[1])} and {show(battle.usual.dotPct, METRICS[2])}.
            </p>
            {r.bowl ? (
              <p>
                <strong className="font-semibold">{bowl.name} with it:</strong> bowling average {num(r.bowl.average, 1)}, economy rate {num(r.bowl.economy)}, bowling strike rate {num(r.bowl.strikeRate, 1)} ({plural(r.bowl.wickets, "wicket")} in {plural(r.bowl.balls, "ball")}).
                {r.bowlers.length ? ` Leading wicket-takers of this type: ${r.bowlers.join(", ")}.` : ""}
              </p>
            ) : (
              <p>{bowl.name} have not bowled any of it in this period.</p>
            )}
          </>
        ) : null}
      </div>
    </li>
  );
}

/** How the batting side does against each bowling type, beside how much of that bowling the other side has. */
export default function TypeBattle({ views, start = 0 }: { views: TypeView[]; start?: number }) {
  const [at, setAt] = useState(start);
  const [key, setKey] = useState<TypeMetricKey>("average");
  const view = views[at] ?? views[0];
  const { bat, bowl, battle } = view;
  const metric = METRICS.find((m) => m.key === key)!;
  const value = (r: TypePair) => charted(r, key);
  const max = Math.max(...battle.rows.map((r) => value(r) ?? 0), battle.usual[key] ?? 0, 0.01);
  const maxShare = Math.max(...battle.rows.map((r) => r.bowl?.share ?? 0), 1);
  // Hardest for the batting side first; a type without a figure goes last.
  const rows = [...battle.rows].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return metric.higherIsBetter ? x - y : y - x;
  });
  return (
    <>
      <div className="flex flex-wrap gap-3">
        {views.length > 1 ? (
          <div className="segmented" role="group" aria-label="Who bats">
            {views.map((v, i) => (
              <button key={v.bat.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
                When {v.bat.name} bat
              </button>
            ))}
          </div>
        ) : null}
        <div className="segmented" role="group" aria-label="Measure">
          {METRICS.map((m) => (
            <button key={m.key} type="button" aria-pressed={m.key === key} onClick={() => setKey(m.key)}>
              {m.short ?? m.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted">
        <span>
          <Term id={metric.term} /> for {bat.name}, hardest type first.
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" style={{ color: TONE.attack }}>▼</span> Worse than usual
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" style={{ color: TONE.avoid }}>▲</span> Better
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-4 rounded-r-[3px]" style={{ background: PLAIN }} /> Within {LEVEL}%
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-3.5 w-0.5 bg-fg" /> Against all bowling: {show(battle.usual[key], metric)}
        </span>
      </p>
      <div className="card mt-4 overflow-hidden">
        {/* Column headings when wide; when narrow, what each side's bar stands for. */}
        <div aria-hidden="true" className="label grid gap-x-6 gap-y-1 border-b border-line bg-surface-2 px-4 py-2.5 sm:px-5 lg:grid-cols-[13rem_1fr_1fr_auto]">
          <span className="max-lg:hidden">Bowling type</span>
          <span>{bat.name}: {metric.label}</span>
          <span>{bowl.name}: share of balls bowled</span>
          <span className="w-3.5 max-lg:hidden" />
        </div>
        <ul>
          {rows.map((r) => (
            <TypeRow key={`${bat.id}-${r.key}`} r={r} view={view} metric={metric} max={max} maxShare={maxShare} />
          ))}
        </ul>
        {battle.few.length ? <p className="border-t border-line px-4 py-3 text-xs leading-relaxed text-muted sm:px-5">Left out, because {bat.name} have faced too few balls of it: {battle.few.join(", ")}.</p> : null}
      </div>
      <p className="mt-2 text-xs text-muted">Counts balls from bowlers whose type is known: {int(battle.usual.balls)} faced by {bat.name}.</p>
      <Tables>{view.table}</Tables>
    </>
  );
}
