"use client";

import { useState, type ReactNode } from "react";
import { Term } from "@/components/Term";
import { int, plural } from "@/lib/format";
import { possessive } from "@/lib/names";
import { COLOR, Diamond, LevelSign, LuckMark, Similar, levelText } from "./marks";
import { othersThere, showValue, valueOf, type LadderView, type Metric, type Row } from "./model";

const METRICS: { key: Metric; label: string }[] = [
  { key: "average", label: "Average" },
  { key: "balls", label: "Balls per wicket" },
];
const WORD: Record<Metric, string> = { average: "average", balls: "balls per wicket" };

const Chevron = () => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mt-2.5 shrink-0 text-muted transition-transform group-open/row:rotate-180">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

/** What a row says about luck and about similar batters, in one or two sentences. */
function verdict(r: Row, l: LadderView, m: Metric, name: string): string {
  const theirs = othersThere(r.typical, l.typicalUsual, m);
  const ranked = l.rows[m].filter((x) => !x.few).length;
  const own =
    r.level === "even"
      ? `Close to ${possessive(name)} usual.`
      : r.clear
        ? `${r.level === "hard" ? "Harder" : "Easier"} than usual for ${name}, and luck alone would seldom open such a gap${ranked > 1 ? `, even in a list of ${ranked}` : ""}.`
        : `${r.level === "hard" ? "Harder" : "Easier"} than usual for ${name} so far, but ${r.outs < 30 ? `with ${plural(r.outs, "dismissal")} ` : ""}a gap like this can be luck.`;
  if (!theirs) return own;
  const them = theirs === "even" ? "For similar batters it makes little difference." : `Similar batters find it ${theirs === "hard" ? "harder" : "easier"} than usual ${theirs === r.level ? "too" : "there"}.`;
  return `${own} ${them}`;
}

function Figures({ r, l, name, group }: { r: Row; l: LadderView; name: string; group: "top" | "lower" }) {
  const lines = [
    { key: "here", label: `${name} here`, t: r, strong: true },
    { key: "overall", label: `${name} overall`, t: l.usual, strong: false },
    ...(r.typical ? [{ key: "similar", label: <Similar group={group}>Similar batters here</Similar>, t: r.typical, strong: false }] : []),
    ...(r.typical && l.typicalUsual ? [{ key: "all", label: "Similar batters overall", t: l.typicalUsual, strong: false }] : []),
  ];
  return (
    <table className="w-full text-left text-xs sm:text-sm">
      <caption className="sr-only">{r.label}: the figures</caption>
      <thead>
        <tr className="align-bottom text-xs text-muted">
          <td />
          <th scope="col" className="py-1 pl-2 text-right font-medium">Average</th>
          <th scope="col" className="py-1 pl-2 text-right font-medium">Balls per wicket</th>
          <th scope="col" className="py-1 pl-2 text-right font-medium">Dismissals</th>
          <th scope="col" className="py-1 pl-2 text-right font-medium">Balls</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((x) => (
          <tr key={x.key} className={`border-t border-line ${x.strong ? "font-semibold" : ""}`}>
            <th scope="row" className={`py-1.5 pr-1 text-left leading-tight ${x.strong ? "font-semibold" : "font-normal"}`}>{x.label}</th>
            <td className="py-1.5 pl-2 text-right">{showValue(valueOf(x.t, "average"), "average")}</td>
            <td className="py-1.5 pl-2 text-right">{showValue(valueOf(x.t, "balls"), "balls")}</td>
            <td className="py-1.5 pl-2 text-right">{int(x.t.outs)}</td>
            <td className="py-1.5 pl-2 text-right">{int(x.t.balls)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Rung({ r, n, l, m, max, name, group }: { r: Row; n: number; l: LadderView; m: Metric; max: number; name: string; group: "top" | "lower" }) {
  const at = (v: number | null) => `${(100 * (v ?? 0)) / max}%`;
  const v = valueOf(r, m);
  const theirs = r.typical && valueOf(r.typical, m);
  return (
    <li className="border-t border-line first:border-t-0">
      <details className="group/row">
        <summary className="flex list-none items-start gap-2.5 px-3 py-3 transition-colors hover:bg-surface-2 sm:px-4 [&::-webkit-details-marker]:hidden">
          <span className="score w-5 shrink-0 pt-1.5 text-lg text-muted">{n}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="font-semibold leading-snug">{r.label}</span>
              <span className="score text-[1.625rem]">
                <span className="sr-only">{WORD[m]} </span>
                {showValue(v, m)}
              </span>
            </span>
            <span aria-hidden="true" className="relative my-2 block h-3 rounded-r-[4px] bg-surface-2">
              <span className="absolute inset-0 block">
                <span className="block h-full rounded-r-[4px] transition-[width] duration-500" style={{ width: at(v), background: COLOR[r.level] }} />
              </span>
              <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-fg" style={{ left: at(valueOf(l.usual, m)) }} />
              {theirs ? <Diamond className="absolute top-[1px] -translate-x-1/2" style={{ left: at(theirs) }} /> : null}
            </span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="whitespace-nowrap font-medium text-fg">
                <LevelSign level={r.level} /> {levelText(r.level, name)}
              </span>
              {r.level === "even" ? null : <LuckMark clear={r.clear} />}
              <span>
                {plural(r.outs, "dismissal")}, {m === "average" ? `one every ${showValue(valueOf(r, "balls"), "balls")} balls` : `average ${showValue(valueOf(r, "average"), "average")}`}
              </span>
            </span>
          </span>
          <Chevron />
        </summary>
        <div className="space-y-3 bg-surface-2 px-3 py-4 text-sm sm:px-4">
          <p className="leading-relaxed">{verdict(r, l, m, name)}</p>
          <Figures r={r} l={l} name={name} group={group} />
        </div>
      </details>
    </li>
  );
}

/** Rows too small to rank: the figures, and no bar that would make them look like the rest. */
function Few({ rows }: { rows: Row[] }) {
  if (!rows.length) return null;
  return (
    <details className="border-t border-line px-3 text-sm sm:px-4">
      <summary className="flex min-h-11 items-center font-medium text-muted hover:text-fg">Too few balls to rank: {rows.length}</summary>
      <ul className="space-y-1.5 pb-4 leading-snug">
        {rows.map((r) => (
          <li key={r.key}>
            {r.label}: <span className="text-muted">{r.outs ? `${plural(r.outs, "dismissal")} in ${plural(r.balls, "ball")}, average ${showValue(valueOf(r, "average"), "average")}` : `never out in ${plural(r.balls, "ball")}, ${plural(r.runs, "run")}`}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Ladder({ l, m, name, group, fold }: { l: LadderView; m: Metric; name: string; group: "top" | "lower"; fold?: number }) {
  const rows = l.rows[m].filter((r) => !r.few);
  // One scale for the whole ladder, its line and its diamonds.
  const max = Math.max(1, ...[...rows, l.usual, ...rows.flatMap((r) => r.typical ?? [])].map((t) => valueOf(t, m) ?? 0));
  const rung = (r: Row, i: number) => <Rung key={r.key} r={r} n={i + 1} l={l} m={m} max={max} name={name} group={group} />;
  const cut = fold && rows.length > fold + 1 ? fold : rows.length;
  return (
    <section aria-labelledby={`ladder-${l.id}`} className="card h-fit min-w-0 overflow-hidden">
      <h3 id={`ladder-${l.id}`} className="sub-title border-b border-line px-3 py-3.5 sm:px-4">{l.title}</h3>
      <ol>{rows.slice(0, cut).map(rung)}</ol>
      {cut < rows.length ? (
        <details className="group border-t border-line">
          <summary className="flex min-h-11 list-none items-center justify-center gap-2 px-4 text-sm font-semibold text-fg underline decoration-control underline-offset-4 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Show the other {rows.length - cut}</span>
            <span className="hidden group-open:inline">Show fewer</span>
          </summary>
          <ol start={cut + 1} className="border-t border-line">{rows.slice(cut).map((r, i) => rung(r, i + cut))}</ol>
        </details>
      ) : null}
      <Few rows={l.rows[m].filter((r) => r.few)} />
    </section>
  );
}

const isRanked = (l: LadderView) => l.rows.average.some((r) => !r.few);

/**
 * Parts of a record from the hardest for the batter to the easiest, with one
 * switch for the measure. Every row opens for the figures behind it, also
 * without JavaScript.
 */
export function LadderBoard({ ladders, name, group, fold, columns, children }: { ladders: LadderView[]; name: string; group: "top" | "lower"; fold?: number; columns: string; children?: ReactNode }) {
  const [m, setM] = useState<Metric>("average");
  // A ladder needs a row with enough behind it; the rest are only named.
  const [shown, small] = [ladders.filter(isRanked), ladders.filter((l) => !isRanked(l))];
  const rest = small.length ? (
    <p className={`text-sm leading-relaxed text-muted ${shown.length ? "mt-4" : "card p-5"}`}>
      {small.map((l) => l.title).join(", ")}: {name} has too few balls or dismissals in any row to put them in order.
    </p>
  ) : null;
  if (!shown.length) return rest;
  const similar = shown.some((l) => l.rows.average.some((r) => r.typical));
  const usual = shown[0].usual;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="segmented" role="group" aria-label="Rank by">
          {METRICS.map((x) => (
            <button key={x.key} type="button" aria-pressed={m === x.key} onClick={() => setM(x.key)}>
              {x.label}
            </button>
          ))}
        </div>
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
          <li>
            Bar: <Term id={m === "average" ? "battingAverage" : "ballsPerDismissal"}>{m === "average" ? "batting average" : "balls per wicket"}</Term>, short is good for the bowling side
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-4 w-0.5 bg-fg" /> {name} overall, {showValue(valueOf(usual, m), m)}
          </li>
          {similar ? (
            <li className="flex items-center gap-2">
              <Diamond /> <Similar group={group}>Similar batters there</Similar>
            </li>
          ) : null}
        </ul>
      </div>
      <div className={`grid grid-cols-1 gap-4 ${shown.length > 1 || children ? columns : "max-w-3xl"}`}>
        {shown.map((l) => (
          <Ladder key={l.id} l={l} m={m} name={name} group={group} fold={fold} />
        ))}
        {children}
      </div>
      {rest}
    </>
  );
}
