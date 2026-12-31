"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ScrollRegion } from "@/components/ScrollRegion";
import { Explain, Term } from "@/components/Term";
import { LEVEL, divergingScale, ends, rankRows, type BreakdownView, type Diverging, type RowGroup } from "@/lib/breakdown";
import { int } from "@/lib/format";
import { GLOSSARY, type TermKey } from "@/lib/glossary";
import { possessive } from "@/lib/names";
import type { PlanClaim, PlanMetric, PlanRow, PlanSide } from "@/lib/plan";
import { PlayerHeatmap } from "./PlayerHeatmap";
import { ICON, Label, PLAIN, TONE, counts, figure, show, toneOf } from "./bits";

/** Grounds are listed as this many of the weakest and of the strongest; the table has them all. */
const ENDS = 5;

type Common = { side: PlanSide; metric: PlanMetric; name: string };

/** One split as a bar away from the player's overall figure: left is weaker, right is stronger. */
function Row({ r, scale, side, metric }: Common & { r: PlanRow; scale: Diverging | null }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const v = r.values[metric.key] ?? null;
  const tone = toneOf(v, metric);
  const to = scale && v !== null ? scale.at(v) : null;
  const claim: PlanClaim | undefined = [...side.attack, ...side.avoid].find((c) => c.row === r.key && c.metric === metric.key);
  return (
    <li className="border-t border-line first:border-t-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={`grid min-h-12 w-full grid-cols-[1fr_auto] items-center gap-x-3 px-4 py-2 text-left transition-colors hover:bg-surface-2 sm:px-5 sm:py-0 ${r.dimension === "venue" ? "sm:grid-cols-[minmax(0,15rem)_1fr_4.75rem]" : "sm:grid-cols-[minmax(0,11rem)_1fr_4.75rem]"}`}
      >
        <span className="min-w-0 py-1 leading-tight sm:py-2.5">
          <span className="text-sm font-medium">
            <Label text={r.label} />
          </span>{" "}
          <span className="block text-xs text-muted">
            {r.sub ? <>{r.sub} · </> : null}
            <span className="whitespace-nowrap">{r.balls.toLocaleString("en-GB")} balls</span>
          </span>
        </span>
        <span className="flex items-baseline justify-end gap-1 sm:order-3">
          {tone ? (
            <>
              <span aria-hidden="true" className="text-[0.625rem]" style={{ color: TONE[tone] }}>
                {ICON[tone]}
              </span>
              <span className="sr-only">{tone === "attack" ? "Weaker than overall: " : "Stronger than overall: "}</span>
            </>
          ) : null}
          <span className={v === null ? "text-sm text-muted" : "score text-xl"}>{figure(r, metric, side.discipline)}</span>
        </span>
        {scale ? (
          <span aria-hidden="true" className="relative col-span-2 h-4 self-stretch sm:order-2 sm:col-span-1 sm:h-auto">
            <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-control" style={{ left: `${100 * scale.centre}%` }} />
            {to !== null ? (
              <span
                className={`absolute top-1/2 h-2.5 -translate-y-1/2 transition-[left,width] duration-500 ${to < scale.centre ? "rounded-l-[4px]" : "rounded-r-[4px]"}`}
                style={{ left: `${100 * Math.min(to, scale.centre)}%`, width: `${100 * Math.abs(to - scale.centre)}%`, background: tone ? TONE[tone] : PLAIN }}
              />
            ) : null}
          </span>
        ) : null}
      </button>
      <div id={id} hidden={!open} className="bg-surface-2 px-4 py-3.5 text-sm sm:px-5">
        {open ? (
          <>
            <p className="leading-relaxed">
              From {counts(r, side.discipline)}.{claim ? ` The ${metric.label.toLowerCase()} stands out. ${claim.rank}` : ""}
              {claim?.mixed ? ` ${claim.mixed}` : ""}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
              {side.metrics.map((m) => (
                <div key={m.key}>
                  <dt className="text-xs text-muted">{m.label}</dt>
                  <dd className="tabular-nums">
                    <span className="font-semibold">{figure(r, m, side.discipline)}</span>
                    {m.overall !== null ? <span className="block text-xs text-muted">{show(m.overall, m)} overall</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : null}
      </div>
    </li>
  );
}

function BarCard({ group, scale, common, sub, strongestFirst = false }: { group: RowGroup; scale: Diverging | null; common: Common; sub?: string; strongestFirst?: boolean }) {
  const { side, metric } = common;
  const { ranked, small } = rankRows(group.rows, metric, side.gate);
  if (strongestFirst) ranked.reverse();
  return (
    <figure className="card m-0 h-fit overflow-hidden">
      <figcaption className="border-b border-line px-4 py-3.5 sm:px-5">
        <span className="sub-title block">{group.title}</span>
        {sub ? <span className="text-sm text-muted">{sub}</span> : null}
      </figcaption>
      {ranked.length ? (
        <ul>
          {ranked.map((r) => (
            <Row key={r.key} r={r} scale={scale} {...common} />
          ))}
        </ul>
      ) : null}
      {small.length ? (
        <div className={`px-4 py-3 text-xs text-muted sm:px-5 ${ranked.length ? "border-t border-line" : ""}`}>
          <p>Fewer than {side.gate} balls, too few to judge:</p>
          <ul className="mt-1.5 space-y-1">
            {small.map((r) => (
              <li key={r.key} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0">
                  {r.label} <span className="whitespace-nowrap">· {r.balls} balls</span>
                </span>
                <span className="shrink-0 tabular-nums">{figure(r, metric, side.discipline)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </figure>
  );
}

function Grounds({ venues, scale, common }: { venues: PlanRow[]; scale: Diverging | null; common: Common }) {
  const { side, metric } = common;
  const { ranked, small } = rankRows(venues, metric, side.gate);
  const two = ends(ranked, ENDS, metric, side.discipline);
  const rest = small.length ? `${small.length} more with fewer than ${side.gate} balls ${small.length === 1 ? "is" : "are"} in the table.` : undefined;
  if (!ranked.length)
    return (
      <p className="rounded-card border border-dashed border-line-strong bg-surface px-5 py-4 text-sm leading-relaxed text-muted lg:col-span-2">
        No single ground has the {side.gate} balls it takes to judge yet. The figures so far are in the table.
      </p>
    );
  if (!two) return <BarCard group={{ title: "Ground by ground", rows: ranked }} scale={scale} common={common} sub={rest} />;
  return (
    <>
      <BarCard group={{ title: "Weakest grounds", rows: two.weakest }} scale={scale} common={common} sub={`Of ${ranked.length} with at least ${side.gate} balls, allowing for the size of each sample`} />
      <BarCard group={{ title: "Strongest grounds", rows: two.strongest }} scale={scale} common={common} sub={rest ?? "The table has every ground"} strongestFirst />
    </>
  );
}

/** Where the kinds of ground come from, and which of them this format doesn't have. */
function GroundNote({ rated, inFormat }: { rated: PlanSide["rated"]; inFormat: string }) {
  const { assist, scoring } = rated;
  return (
    <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">
      {assist || scoring ? (
        <>
          The data has no pitch reports. Grounds are rated on past results:{" "}
          {assist ? (
            <>
              whether <Term id="pace">pace</Term> or <Term id="spin">spin</Term> has done better there than usual
            </>
          ) : null}
          {assist && scoring ? ", and " : null}
          {scoring ? "how freely runs have come" : null}.
          {assist && scoring ? null : ` ${scoring ? "Pace- and spin-friendly" : "High- and low-scoring"} grounds aren’t rated ${inFormat}.`}
        </>
      ) : (
        <>No ground is rated {inFormat} as pace- or spin-friendly, or as high- or low-scoring.</>
      )}{" "}
      <Link href="/method#grounds" className="link">
        How grounds are rated
      </Link>
    </p>
  );
}

/** Scorecard abbreviations, as in SplitTable (components/data.tsx). */
const ABBR: Partial<Record<TermKey, string>> = { battingAverage: "Ave", bowlingAverage: "Ave", strikeRate: "SR", bowlingStrikeRate: "SR", economy: "Econ", dotBallPct: "Dot %", boundaryPct: "Bdry %" };

/** As ColHead in components/data.tsx, which only server components can import (it reaches the database). */
function ColHead({ abbr, term, meaning }: { abbr?: string; term: string; meaning?: string }) {
  return (
    <th scope="col" className="num">
      <Explain term={term} meaning={meaning}>
        <span aria-hidden="true">{abbr}</span>
        <span className="sr-only">{term}</span>
      </Explain>
    </th>
  );
}

/** Keeps a bracket such as "(1-3)" on one line in the narrow first column. */
function Unbroken({ text }: { text: string }) {
  const at = text.search(/\([^)]*\)$/);
  return at < 1 ? text : <>{text.slice(0, at)}<span className="whitespace-nowrap">{text.slice(at)}</span></>;
}

function Table({ view, side, metric, name }: Common & { view: BreakdownView }) {
  const bat = side.discipline === "batting";
  const cols: { key: string; term: TermKey }[] = [...side.metrics, ...(bat ? [] : [{ key: "boundaryPct", term: "boundaryPct" as const }])];
  const byKey = new Map(side.metrics.map((m) => [m.key, m]));
  const boundary: PlanMetric = { key: "boundaryPct", label: "Boundary %", term: "boundaryPct", suffix: "%", digits: 1, higherIsBetter: bat, overall: null };
  const groups = [...view.groups, ...(view.venues.length ? [{ title: "Ground by ground", rows: view.venues }] : [])];
  const cells = (r: PlanRow) => (
    <>
      <td className="num">{int(r.balls)}</td>
      <td className="num">{int(r.runs)}</td>
      <td className="num">{int(r.outs)}</td>
      {cols.map((c) => (
        <td key={c.key} className={`num ${c.key === metric.key ? "font-semibold" : ""}`}>
          {figure(r, byKey.get(c.key) ?? boundary, side.discipline)}
        </td>
      ))}
    </>
  );
  const caption = `${name} ${bat ? "batting" : "bowling"}, by ${view.label.toLowerCase()}`;
  return (
    <div className="card overflow-hidden">
      <ScrollRegion label={caption}>
        <table className="data-table sticky-first">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{view.label}</th>
              <th scope="col" className="num">Balls</th>
              <th scope="col" className="num">Runs</th>
              {bat ? <ColHead abbr="Outs" term={view.key === "kind" ? "Dismissals while facing" : "Dismissals"} /> : <ColHead abbr="Wkts" term="Wickets" />}
              {cols.map((c) => (
                <ColHead key={c.key} abbr={ABBR[c.term]} {...GLOSSARY[c.term]} />
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{side.overall.label}</th>
              {cells(side.overall)}
            </tr>
          </tbody>
          {groups.map((g) => {
            const { ranked, small } = rankRows(g.rows, metric, side.gate);
            return (
              <tbody key={g.title}>
                {groups.length > 1 ? (
                  <tr>
                    <th scope="rowgroup" className="!bg-surface-2 text-label text-muted">{g.title}</th>
                    <td colSpan={3 + cols.length} className="!bg-surface-2" />
                  </tr>
                ) : null}
                {[...ranked, ...small].map((r) => (
                  <tr key={r.key} className={r.balls < side.gate ? "text-muted" : ""}>
                    <th scope="row">
                      <Unbroken text={r.label} />
                      {r.sub ? <span className="block text-xs font-normal text-muted">{r.sub}</span> : null}
                    </th>
                    {cells(r)}
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </ScrollRegion>
    </div>
  );
}

/**
 * The record cut by ball (or batter), ground, country and opposition. One
 * measure at a time, each split drawn as a bar away from the player's own
 * overall figure, weakest first.
 */
export function PlayerBreakdown({ side: whole, name, inFormat }: { side: PlanSide; name: string; inFormat: string }) {
  const [viewKey, setView] = useState(whole.views[0]?.key);
  const [metricKey, setMetric] = useState(whole.metrics[0].key);
  const view = whole.views.find((v) => v.key === viewKey) ?? whole.views[0];
  // Grounds, countries and opponents are compared with the career average, types of ball with the average while facing.
  const side = view?.key === "kind" ? whole : { ...whole, ...whole.match };
  const metric = side.metrics.find((m) => m.key === metricKey) ?? side.metrics[0];
  if (!view) return null;
  const bat = side.discipline === "batting";
  const common = { side, metric, name };
  // Single grounds reach far further than the kinds of ground, which would shrink to nothing on the same scale.
  const scaleOf = (rows: PlanRow[]) => divergingScale(metric, rows.filter((r) => r.balls >= side.gate).flatMap((r) => r.values[metric.key] ?? []));
  const scale = scaleOf(view.groups.flatMap((g) => g.rows));
  const cards = view.groups.map((g) => <BarCard key={`${view.key}-${g.title}`} group={g} scale={scale} common={common} />);
  const judged = [...view.groups.flatMap((g) => g.rows), ...view.venues].some((r) => r.balls >= side.gate);
  return (
    <section aria-labelledby={`${side.discipline}-breakdown`} className="mt-12">
      <h2 id={`${side.discipline}-breakdown`} className="section-title">
        {possessive(name)} {bat ? "batting" : "bowling"}, broken down
      </h2>
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3">
        <div>
          <p className="label mb-1.5" id={`${side.discipline}-by`}>By</p>
          <div className="segmented" role="group" aria-labelledby={`${side.discipline}-by`}>
            {side.views.map((v) => (
              <button key={v.key} type="button" aria-pressed={v.key === view.key} onClick={() => setView(v.key)}>
                {v.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="label mb-1.5" id={`${side.discipline}-measure`}>Measure</p>
          <div className="segmented" role="group" aria-labelledby={`${side.discipline}-measure`}>
            {side.metrics.map((m) => (
              <button key={m.key} type="button" aria-pressed={m.key === metric.key} onClick={() => setMetric(m.key)}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted">
        <span>
          <Term id={metric.term} />: {metric.higherIsBetter ? "higher" : "lower"} is better for {name}.
        </span>
        {metric.overall !== null && judged ? (
          <>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-2.5 w-4 rounded-l-[3px]" style={{ background: TONE.attack }} /> Left, weaker
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-3.5 w-0.5 bg-control" /> {name} overall: <b className="font-semibold text-fg">{show(metric.overall, metric)}</b>
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-2.5 w-4 rounded-r-[3px]" style={{ background: TONE.avoid }} /> Right, stronger
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-2.5 w-4 rounded-[3px]" style={{ background: PLAIN }} /> Within {100 * LEVEL}%
            </span>
          </>
        ) : metric.overall === null ? (
          <span>There is no overall figure to compare with, so there are no bars.</span>
        ) : null}
      </p>
      {view.key === "ground" ? <GroundNote rated={side.rated} inFormat={inFormat} /> : null}
      {!judged ? (
        <div className="mt-4 space-y-4">
          <p className="rounded-card border border-dashed border-line-strong bg-surface px-5 py-4 text-sm leading-relaxed text-muted">
            Nothing here has the {side.gate} balls it takes to judge yet, so there are no bars. These are the figures so far.
          </p>
          <Table view={view} {...common} />
        </div>
      ) : view.heat ? (
        // Two columns of cards rather than rows, so a short card leaves no hole beside a tall one.
        <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <div className="grid gap-4">{cards.filter((_, i) => i !== 2)}</div>
          <div className="grid gap-4">
            <PlayerHeatmap heat={view.heat} metric={metric} side={side} title={bat ? "Bowling type in each phase" : "Each hand in each phase"} />
            {cards[2]}
          </div>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {cards}
          {view.venues.length ? <Grounds key="venues" venues={view.venues} scale={scaleOf(view.venues)} common={common} /> : null}
        </div>
      )}
      {judged ? (
        <details className="group mt-3">
          <summary className="inline-flex min-h-10 items-center text-sm font-medium text-fg underline decoration-control underline-offset-4">
            <span className="group-open:hidden">See every number in a table</span>
            <span className="hidden group-open:inline">Hide the table</span>
          </summary>
          <div className="mt-2">
            <Table view={view} {...common} />
          </div>
        </details>
      ) : null}
    </section>
  );
}
