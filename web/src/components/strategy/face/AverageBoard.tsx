/** Kinds of batter, grounds and places by the runs each wicket cost there, best for the batting side first. Every row opens for its figures, also without JavaScript. */
import { Term } from "@/components/Term";
import type { BowlerGroup } from "@/lib/contract/db";
import { bowlingAverage, economy } from "@/lib/face";
import { int, plural } from "@/lib/format";
import { possessive } from "@/lib/names";
import { COLOR, Diamond, LevelSign, LuckMark, Similar, type Level } from "../getout/marks";
import type { AverageView } from "./model";

type Row = AverageView["rows"][number];
const LEVEL: Record<Row["level"], Level> = { good: "easy", even: "even", bad: "hard" };
const WORD: Record<Row["level"], string> = { good: "Good for batting", even: "As expected", bad: "Hard for batting" };
const show = (v: number | null) => (v === null ? "no wicket" : v.toFixed(1));

function Rung({ r, n, max, name, usual, group }: { r: Row; n: number; max: number; name: string; usual: number; group: BowlerGroup }) {
  const at = (v: number) => `${Math.min(100, (100 * v) / max)}%`;
  const eco = economy(r);
  const theirs = r.typical?.outs ? r.typical.runs / r.typical.outs : null;
  return (
    <li className="border-t border-line first:border-t-0">
      <details className="group/row">
        <summary className="flex list-none items-start gap-2.5 px-3 py-3 transition-colors hover:bg-surface-2 sm:px-4 [&::-webkit-details-marker]:hidden">
          <span className="score w-5 shrink-0 pt-1.5 text-lg text-muted">{n}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="font-semibold leading-snug">{r.label}</span>
              <span className="score text-[1.625rem]">
                <span className="sr-only">runs per wicket </span>
                {r.average === null ? "–" : r.average.toFixed(1)}
              </span>
            </span>
            <span aria-hidden="true" className="relative my-2 block h-3 rounded-r-[4px] bg-surface-2">
              <span className="absolute inset-0 block">
                <span className="block h-full rounded-r-[4px]" style={{ width: at(r.average ?? max), background: COLOR[LEVEL[r.level]] }} />
              </span>
              {r.expected ? <Diamond className="absolute top-[1px] -translate-x-1/2" style={{ left: at(r.expected) }} /> : null}
            </span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="whitespace-nowrap font-medium text-fg">
                <LevelSign level={LEVEL[r.level]} /> {WORD[r.level]}
              </span>
              {r.level === "even" ? null : <LuckMark clear={r.clear} />}
              <span>
                {plural(r.outs, "wicket")}, {eco!.toFixed(1)} an over
              </span>
            </span>
          </span>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mt-2.5 shrink-0 text-muted transition-transform group-open/row:rotate-180">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        <div className="space-y-2 bg-surface-2 px-3 py-4 text-sm leading-relaxed sm:px-4">
          <p>
            {plural(r.outs, "wicket")} for {plural(r.runs, "run")} in {int(r.balls)} balls. {possessive(name)} average is {show(r.average)} here and {show(usual)} overall
            {r.expected ? `; ${r.expected.toFixed(1)} is to be expected here` : ""}.
          </p>
          {theirs ? (
            <p className="text-muted">
              <Similar group={group} /> average {theirs.toFixed(1)} here.
            </p>
          ) : null}
        </div>
      </details>
    </li>
  );
}

function Ladder({ v, name, usual, group, fold }: { v: AverageView; name: string; usual: number; group: BowlerGroup; fold?: number }) {
  const rows = v.rows.filter((r) => !r.few);
  const few = v.rows.filter((r) => r.few);
  // One long bar must not squeeze the others: a bar stops at three times the usual.
  const max = Math.min(3 * usual, Math.max(...rows.flatMap((r) => [r.average ?? 0, r.expected ?? 0]), 1));
  const cut = fold && rows.length > fold + 1 ? fold : rows.length;
  const rung = (r: Row, i: number) => <Rung key={r.key} r={r} n={i + 1} max={max} name={name} usual={usual} group={group} />;
  return (
    <section aria-labelledby={`face-${v.id}`} className="card h-fit min-w-0 overflow-hidden">
      <h3 id={`face-${v.id}`} className="sub-title border-b border-line px-3 py-3.5 sm:px-4">{v.title}</h3>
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
      {few.length ? (
        <details className="border-t border-line px-3 text-sm sm:px-4">
          <summary className="flex min-h-11 items-center font-medium text-muted hover:text-fg">Too few balls to rank: {few.length}</summary>
          <ul className="space-y-1.5 pb-4 leading-snug">
            {few.map((r) => (
              <li key={r.key}>
                {r.label}: <span className="text-muted">{plural(r.outs, "wicket")} for {plural(r.runs, "run")} in {plural(r.balls, "ball")}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

export const isRanked = (v: AverageView) => v.rows.filter((r) => !r.few).length > 1;

export function AverageBoard({ views, name, usual, group, fold, columns }: { views: AverageView[]; name: string; usual: Parameters<typeof bowlingAverage>[0]; group: BowlerGroup; fold?: number; columns: string }) {
  const shown = views.filter(isRanked);
  const own = bowlingAverage(usual);
  if (!shown.length || own === null) return <p className="card p-5 text-sm leading-relaxed text-muted">{name} has too few balls or wickets in these to put them in order.</p>;
  return (
    <>
      <ul className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
        <li>
          Bar: <Term id="bowlingAverage">runs per wicket</Term>, long is good for the batting side
        </li>
        <li className="flex items-center gap-2">
          <Diamond className="shrink-0" /> <span>What to expect: {possessive(name)} record, spread as for <Similar group={group}>{group === "all" ? "all" : "similar"} bowlers</Similar></span>
        </li>
      </ul>
      <div className={`grid grid-cols-1 gap-4 ${shown.length > 1 ? columns : "max-w-3xl"}`}>
        {shown.map((v) => (
          <Ladder key={v.id} v={v} name={name} usual={own} group={group} fold={fold} />
        ))}
      </div>
    </>
  );
}
