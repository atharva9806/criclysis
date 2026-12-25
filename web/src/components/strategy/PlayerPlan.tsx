"use client";

import { useId, useState, type ReactNode } from "react";
import { ThreatMap } from "./ThreatMap";
import { Label, PLAIN, TONE } from "./bits";
import { num } from "@/lib/format";
import { possessive } from "@/lib/names";
import { GROUP_LABEL, signedPct, versusOverall, type PlanChart, type PlanClaim, type PlanGroup, type PlanHeadline, type PlanMetric, type PlanSide } from "@/lib/plan";

const FIRST = 5;

const ICON = { attack: "▼", avoid: "▲" } as const;

/** Two or three figures on one scale: here, overall and, optionally, a typical comparable player. */
function Compare({ c, name, typical = true }: { c: PlanClaim; name: string; typical?: boolean }) {
  const who = c.id.startsWith("bowling") ? "bowler" : "batter";
  const rows = [
    { key: "here", label: "Here", v: c.figures.here, text: c.text.here, color: TONE[c.kind], strong: true },
    ...(c.figures.overall !== null && c.text.overall ? [{ key: "overall", label: `${name} overall`, v: c.figures.overall, text: c.text.overall, color: PLAIN, strong: false }] : []),
    ...(typical && c.text.typical ? [{ key: "typical", label: `Typical ${who} here`, v: c.figures.typical, text: c.text.typical, color: "var(--control)", strong: false }] : []),
  ];
  const max = Math.max(...rows.map((r) => r.v), 0.01);
  return (
    <div>
      <p className="label">{c.measure}</p>
      <dl className="mt-2 space-y-2">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[7.5rem_1fr] items-center gap-x-3 text-sm sm:grid-cols-[9.5rem_1fr]">
            <dt className={`leading-tight ${r.strong ? "font-semibold" : "text-muted"}`}>{r.label}</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" className="min-w-0 flex-1">
                <span className="wipe block h-2.5 rounded-r-[4px]" style={{ width: `${(100 * r.v) / max}%`, background: r.color }} />
              </span>
              <span className={`w-12 shrink-0 text-right tabular-nums ${r.strong ? "font-semibold" : "text-muted"}`}>{r.text}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function HeadlineCard({ h, kind, label, name }: { h: PlanHeadline; kind: "attack" | "avoid"; label: string; name: string }) {
  const m = /^(.*?)\s*\(([^)]+)\)$/.exec(h.situation);
  return (
    <article className="card relative overflow-hidden p-5 sm:p-6">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: TONE[kind] }} />
      <p className="label flex items-center gap-2">
        <span aria-hidden="true" style={{ color: TONE[kind] }}>{ICON[kind]}</span>
        {label}
      </p>
      <h3 className="mt-2 font-display text-[2rem] font-extrabold uppercase leading-[0.98] sm:text-[2.5rem]">{m ? m[1] : h.situation}</h3>
      {m ? <p className="mt-1 text-sm text-muted">{m[2]}</p> : null}
      <p className="mt-3 text-base font-medium">{h.summary}</p>
      <div className="mt-4 space-y-4">
        {h.claims.map((c) => (
          <Compare key={c.id} c={c} name={name} typical={false} />
        ))}
      </div>
      <p className="mt-4 text-xs text-muted">{h.claims[0].sample}</p>
    </article>
  );
}

function ClaimRow({ c, name, max, open, onToggle }: { c: PlanClaim; name: string; max: number; open: boolean; onToggle: () => void }) {
  const id = useId();
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="group block w-full px-4 py-3 text-left transition-colors hover:bg-surface-2 sm:px-5">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block font-semibold leading-snug"><Label text={c.situation} /></span>
            <span className="mt-0.5 block text-sm leading-snug text-muted">{c.does}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {c.change !== null ? <span className="score text-[1.625rem]">{signedPct(c.change)}</span> : <span className="score text-[1.625rem]">{c.text.here}</span>}
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`text-muted transition-transform ${open ? "rotate-180" : ""}`}>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </span>
        {c.change !== null ? (
          <span aria-hidden="true" className="mt-2 block">
            <span className="block h-2.5 min-w-1 rounded-r-[4px] transition-[width] duration-500" style={{ width: `${(100 * Math.abs(c.change)) / max}%`, background: TONE[c.kind] }} />
          </span>
        ) : null}
        {c.mixed ? <span className="badge mt-2">Cuts both ways</span> : null}
      </button>
      <div id={id} hidden={!open} className="space-y-3 bg-surface-2 px-4 py-4 text-sm sm:px-5">
        {open ? (
          <>
            <p className="leading-relaxed">
              {c.situation}, {name} {c.does[0].toLowerCase() + c.does.slice(1)}: <strong className="font-semibold">{c.here}</strong>
              {c.text.overall ? `, against ${c.text.overall} overall` : ""}. {c.rank}
            </p>
            <Compare c={c} name={name} />
            {c.context ? <p className="leading-relaxed text-muted">{c.context}</p> : null}
            {c.mixed ? <p className="leading-relaxed text-muted">{c.mixed}</p> : null}
            <p className="text-xs text-muted">{c.sample}</p>
          </>
        ) : null}
      </div>
    </li>
  );
}

function ClaimCard({ claims, all, kind, title, name, max, empty, filtered }: { claims: PlanClaim[]; all: number; kind: "attack" | "avoid"; title: string; name: string; max: number; empty: string; filtered: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const long = claims.length > FIRST + 1;
  const shown = more || !long ? claims : claims.slice(0, FIRST);
  return (
    <section className="card h-fit overflow-hidden">
      <h3 className="sub-title flex items-center gap-2.5 border-b border-line px-4 py-4 sm:px-5">
        <span aria-hidden="true" style={{ color: TONE[kind] }}>{ICON[kind]}</span>
        <span className="min-w-0 flex-1">{title}</span>
        {all ? <span className="font-sans text-sm font-normal normal-case tracking-normal text-muted">{claims.length}</span> : null}
      </h3>
      {shown.length ? (
        <ul>
          {shown.map((c) => (
            <ClaimRow key={c.id} c={c} name={name} max={max} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-4 text-sm text-muted sm:px-5">{filtered && all ? "Nothing stands out for this filter." : empty}</p>
      )}
      {long ? (
        <div className="border-t border-line p-2 text-center">
          <button type="button" className="btn-ghost w-full" onClick={() => setMore(!more)} aria-expanded={more}>
            {more ? "Show fewer" : `Show all ${claims.length}`}
          </button>
        </div>
      ) : null}
    </section>
  );
}

const show = (v: number, m: PlanMetric) => `${num(v, m.digits)}${m.suffix}`;

/** Per-dismissal and per-wicket rates have no value without one; say so rather than show a dash. */
const without = (side: PlanSide["discipline"]) => (side === "batting" ? "never out" : "no wicket");

/** Blue when better than the player's overall figure, orange when worse, grey when level or there is nothing to compare with. */
function toneOf(v: number, m: PlanMetric): string {
  const s = versusOverall(v, m);
  return s === 0 ? PLAIN : s > 0 ? TONE.avoid : TONE.attack;
}

/** One column per part of the innings, in playing order, with the overall figure as a line across. */
function Columns({ chart, metric, none }: { chart: PlanChart; metric: PlanMetric; none: string }) {
  const vals = chart.rows.map((r) => r.values[metric.key]).filter((v): v is number => v !== null);
  const max = Math.max(...vals, metric.overall ?? 0, 0.01) * 1.12;
  return (
    <div>
      <div className="relative flex h-52 items-end gap-3 border-b border-line-strong sm:gap-6">
        {metric.overall !== null && vals.length ? (
          <div aria-hidden="true" className="absolute inset-x-0 z-[1] border-t-2 border-fg transition-[bottom] duration-500" style={{ bottom: `${(100 * metric.overall) / max}%` }} />
        ) : null}
        {chart.rows.map((r) => {
          const v = r.values[metric.key];
          return (
            <div key={r.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              <span className={`relative z-[2] mb-1 rounded bg-surface px-1 ${v === null ? "text-sm text-muted" : "score text-2xl"}`}>{v === null ? none : show(v, metric)}</span>
              <span aria-hidden="true" className="block w-full max-w-14 rounded-t-[4px] transition-[height,background-color] duration-500" style={{ height: `${v === null ? 0 : (100 * v) / max}%`, background: v === null ? "transparent" : toneOf(v, metric) }} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-3 sm:gap-6">
        {chart.rows.map((r) => (
          <p key={r.key} className="min-w-0 flex-1 text-center text-xs leading-snug">
            <span className="block text-sm font-medium"><Label text={r.label} /></span>
            <span className="text-muted">{r.balls.toLocaleString("en-GB")} balls</span>
          </p>
        ))}
      </div>
    </div>
  );
}

/** One bar per row on a shared scale, with the overall figure marked on each. */
function Bars({ chart, metric, none }: { chart: PlanChart; metric: PlanMetric; none: string }) {
  const vals = chart.rows.map((r) => r.values[metric.key]).filter((v): v is number => v !== null);
  const max = Math.max(...vals, metric.overall ?? 0, 0.01);
  return (
    <ul className="space-y-3.5">
      {chart.rows.map((r) => {
        const v = r.values[metric.key];
        return (
          <li key={r.key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0">
                <span className="font-medium"><Label text={r.label} /></span> <span className="whitespace-nowrap text-xs text-muted">{r.balls.toLocaleString("en-GB")} balls</span>
              </span>
              <span className={`shrink-0 ${v === null ? "text-sm text-muted" : "score text-xl"}`}>{v === null ? none : show(v, metric)}</span>
            </div>
            <div aria-hidden="true" className="relative mt-1.5 h-2.5">
              {v !== null ? <div className="h-full rounded-r-[4px] transition-[width,background-color] duration-500" style={{ width: `${(100 * v) / max}%`, background: toneOf(v, metric) }} /> : null}
              {metric.overall !== null && v !== null ? (
                <div className="absolute -inset-y-1 w-0.5 bg-fg shadow-[0_0_0_1.5px_var(--surface)] transition-[left] duration-500" style={{ left: `min(${(100 * metric.overall) / max}%, calc(100% - 2px))` }} />
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Charts({ side, name, tables }: { side: PlanSide; name: string; tables: ReactNode }) {
  const [key, setKey] = useState(side.metrics[0].key);
  const metric = side.metrics.find((m) => m.key === key) ?? side.metrics[0];
  if (!side.charts.length) return null;
  const better = metric.higherIsBetter ? "Higher" : "Lower";
  return (
    <section aria-labelledby={`${side.discipline}-charts`} className="mt-12">
      <h2 id={`${side.discipline}-charts`} className="section-title">
        How {name} {side.discipline === "batting" ? "bats" : "bowls"}, in charts
      </h2>
      <p className="mt-1 text-sm text-muted">Pick a measure and both charts change.</p>
      <div className="segmented mt-4" role="group" aria-label="Measure">
        {side.metrics.map((m) => (
          <button key={m.key} type="button" aria-pressed={m.key === metric.key} onClick={() => setKey(m.key)}>
            {m.label}
          </button>
        ))}
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted">
        <span>
          {better} is better for {name}.
        </span>
        {metric.overall !== null ? (
          <>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-2.5 w-4 rounded-r-[3px]" style={{ background: TONE.avoid }} /> Better than overall
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-2.5 w-4 rounded-r-[3px]" style={{ background: TONE.attack }} /> Worse
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-3.5 w-0.5 bg-fg" /> {possessive(name)} overall: {show(metric.overall, metric)}
            </span>
          </>
        ) : null}
      </p>
      <div className={`mt-4 grid grid-cols-1 gap-4 ${side.charts.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {side.charts.map((c) => (
          <figure key={c.key} className="card m-0 h-fit p-4 sm:p-5">
            <figcaption className="mb-5">
              <span className="sub-title block">{c.title}</span>
              <span className="text-sm text-muted">
                {metric.label}
              </span>
            </figcaption>
            {c.shape === "columns" ? <Columns chart={c} metric={metric} none={without(side.discipline)} /> : <Bars chart={c} metric={metric} none={without(side.discipline)} />}
          </figure>
        ))}
      </div>
      <details className="group mt-4">
        <summary className="inline-flex min-h-10 items-center text-sm font-medium text-accent">
          <span className="group-open:hidden">See every number in a table</span>
          <span className="hidden group-open:inline">Hide the tables</span>
        </summary>
        <div className="mt-3 space-y-6">{tables}</div>
      </details>
    </section>
  );
}

function Side({ side, name, title, tables }: { side: PlanSide; name: string; title: string; tables: ReactNode }) {
  const [group, setGroup] = useState<PlanGroup | "all">("all");
  const bat = side.discipline === "batting";
  const inGroup = (c: PlanClaim) => group === "all" || c.group === group;
  // One scale for both lists, and it stays put when the filter changes.
  const max = Math.max(...[...side.attack, ...side.avoid].map((c) => Math.abs(c.change ?? 0)), 1);
  const none = (what: string) => `No clear ${side.discipline} ${what} in this format: none has enough balls behind it and a big enough difference.`;
  const some = side.attack.length + side.avoid.length > 0;
  return (
    <>
      {side.bestAttack || side.biggestDanger ? (
        <section aria-labelledby={`${side.discipline}-brief`} className="mt-8">
          <h2 id={`${side.discipline}-brief`} className="section-title">
            The plan in brief
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {side.bestAttack ? <HeadlineCard h={side.bestAttack} kind="attack" label={bat ? `Best way to attack ${name}` : `Best time to score off ${name}`} name={name} /> : null}
            {side.biggestDanger ? <HeadlineCard h={side.biggestDanger} kind="avoid" label={`Where ${name} is most dangerous`} name={name} /> : null}
          </div>
        </section>
      ) : null}
      {side.map ? <ThreatMap map={side.map} name={name} discipline={side.discipline} /> : null}
      <section aria-labelledby={`${side.discipline}-plan`} className="mt-12 first:mt-8">
        <h2 id={`${side.discipline}-plan`} className="section-title">
          {title}
        </h2>
        {some ? (
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">
            Each bar shows how much {possessive(name)} figure changes in that situation, compared with {possessive(name)} overall figure, biggest change first. Tap a bar for the numbers behind it.
          </p>
        ) : null}
        {side.groups.length > 1 ? (
          <div className="segmented mt-4" role="group" aria-label="Show">
            <button type="button" aria-pressed={group === "all"} onClick={() => setGroup("all")}>
              All
            </button>
            {side.groups.map((g) => (
              <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}>
                {GROUP_LABEL[g]}
              </button>
            ))}
          </div>
        ) : null}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <ClaimCard key={`attack-${group}`} claims={side.attack.filter(inGroup)} all={side.attack.length} filtered={group !== "all"} kind="attack" title={bat ? `Where to attack ${name}` : `Where to score off ${name}`} name={name} max={max} empty={none("weakness")} />
          <ClaimCard key={`avoid-${group}`} claims={side.avoid.filter(inGroup)} all={side.avoid.length} filtered={group !== "all"} kind="avoid" title={bat ? `What to avoid against ${name}` : `Where to be careful against ${name}`} name={name} max={max} empty={none("strength")} />
        </div>
      </section>
      <Charts side={side} name={name} tables={tables} />
    </>
  );
}

/**
 * The interactive plan for one player: a batting/bowling switch when there is
 * something to show for both, the plan in brief, the claims as bars that open
 * for the detail, and charts by phase and by type of bowling (or batter).
 */
export default function PlayerPlan({
  sides,
  start,
  name,
  fullTitle,
  tables,
}: {
  sides: PlanSide[];
  start: "batting" | "bowling";
  /** For running text: "Kohli". */
  name: string;
  /** For headings: "Virat Kohli". */
  fullTitle: string;
  tables: { batting?: ReactNode; bowling?: ReactNode };
}) {
  const [which, setWhich] = useState(start);
  const side = sides.find((s) => s.discipline === which) ?? sides[0];
  return (
    <>
      {sides.length > 1 ? (
        <div className="segmented mt-6" role="group" aria-label="Batting or bowling">
          {sides.map((s) => (
            <button key={s.discipline} type="button" aria-pressed={s.discipline === side.discipline} onClick={() => setWhich(s.discipline)}>
              When {name} {s.discipline === "batting" ? "bats" : "bowls"}
            </button>
          ))}
        </div>
      ) : null}
      <Side key={side.discipline} side={side} name={name} title={`When ${fullTitle} ${side.discipline === "batting" ? "bats" : "bowls"}`} tables={tables[side.discipline]} />
    </>
  );
}
