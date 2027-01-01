"use client";

import { useId, useState } from "react";
import type { BowlerGroup } from "@/lib/contract/db";
import { int, plural } from "@/lib/format";
import { possessive } from "@/lib/names";
import { Label } from "../bits";
import { COLOR, Diamond, KIND, LevelSign, Similar, type Level } from "../getout/marks";
import type { StageView } from "./model";

type Metric = "runs" | "wickets";
type Item = StageView["items"][number];
const METRICS: { key: Metric; label: string }[] = [
  { key: "runs", label: "Runs an over" },
  { key: "wickets", label: "Wickets" },
];

const per100 = (outs: number, balls: number) => (100 * outs) / balls;
const valueOf = (x: Item, m: Metric) => (m === "runs" ? x.economy : per100(x.outs, x.balls));
const expectedOf = (x: Item, m: Metric) => (m === "runs" ? x.expected.economy : per100(x.expected.outs, x.balls));
/** For the batting side more runs are easy. Only a clear gap in the runs is marked; when wickets come does not tell bowlers apart. */
const levelOf = (x: Item, m: Metric): Level => (m === "wickets" || !x.clear || x.scoring === "even" ? "even" : x.scoring === "more" ? "easy" : "hard");

/** What a chart says, in words. */
export function stageHeadline(s: StageView, m: Metric, name: string, kind: string): string {
  if (m === "wickets") return `When the wickets come is much the same for all ${kind}, so no column is marked.${s.pattern ? ` They strike most often here: ${s.pattern}.` : ""}`;
  if (!s.judged) return `Runs come faster the longer a batter has been in, off nearly every bowler. ${name} is no different, so no column is marked.`;
  const marked = s.items.filter((x) => levelOf(x, m) !== "even");
  if (!marked.length) return `Nothing stands out: ${name} is close to what you would expect in every column, or luck could explain the gap.`;
  return marked.map((x) => `${x.scoring === "more" ? "More" : "Fewer"} runs than expected: ${x.label[0].toLowerCase()}${x.label.slice(1)}, ${x.economy.toFixed(1)} an over against ${x.expected.economy.toFixed(1)}.`).join(" ");
}

function Chart({ s, m, name, kind }: { s: StageView; m: Metric; name: string; kind: string }) {
  const id = useId();
  const [at, setAt] = useState(0);
  const max = Math.max(...s.items.map((x) => Math.max(valueOf(x, m), expectedOf(x, m)))) * 1.06;
  const pick = s.items[Math.min(at, s.items.length - 1)];
  return (
    <figure className="card m-0 flex min-w-0 flex-col p-4 sm:p-5">
      <figcaption>
        <h3 className="sub-title">{s.title}</h3>
        <p className="mt-1 text-sm leading-relaxed">{stageHeadline(s, m, name, kind)}</p>
      </figcaption>
      <fieldset className="relative mt-5 min-w-0">
        <legend className="sr-only">
          {s.title}: {m === "runs" ? "runs an over" : "wickets per 100 balls"}. Pick one for its figures.
        </legend>
        <div className="flex gap-1.5 sm:gap-2.5">
          {s.items.map((x, i) => {
            const level = levelOf(x, m);
            return (
              <label
                key={x.key}
                className={`relative flex min-w-0 flex-1 cursor-pointer flex-col rounded-control px-0.5 pb-1.5 pt-1 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${x === pick ? "bg-surface-3" : "hover:bg-surface-2"}`}
              >
                <input type="radio" name={id} checked={x === pick} onChange={() => setAt(i)} className="sr-only" />
                <span aria-hidden="true" className="relative mx-auto block h-36 w-full max-w-16 border-b border-line-strong sm:h-44">
                  <span className="absolute inset-x-[18%] bottom-0 rounded-t-[4px] transition-[height] duration-500 motion-reduce:transition-none" style={{ height: `${(100 * valueOf(x, m)) / max}%`, background: COLOR[level] }} />
                  <Diamond className="absolute left-1/2 -translate-x-1/2 translate-y-1/2" style={{ bottom: `${(100 * expectedOf(x, m)) / max}%` }} />
                </span>
                <span className="mt-2 text-center">
                  <span className="score block text-xl">
                    {level === "even" ? null : <span className="mr-0.5 text-[0.6em]"><LevelSign level={level} /></span>}
                    {valueOf(x, m).toFixed(1)}
                  </span>
                  <span className="mt-1 block text-xs leading-tight text-muted">
                    <span className="sr-only">{m === "runs" ? "runs an over, " : "wickets per 100 balls, "}</span>
                    <Label text={x.short} />
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <p className="mt-1.5 text-center text-xs font-semibold text-muted">{s.axis}</p>
      <p className="mt-3 rounded-control bg-surface-2 px-3.5 py-3 text-sm leading-relaxed">
        <strong className="font-semibold">{pick.label}:</strong> {plural(pick.outs, "wicket")} and {plural(pick.runs, "run")} in {plural(pick.balls, "ball")}. That is {pick.economy.toFixed(1)} an over, with {pick.expected.economy.toFixed(1)} to be expected
        {pick.expected.outs ? `, and a wicket ${pick.ballsPerWicket === null ? "has not come" : `every ${Math.round(pick.ballsPerWicket)} balls`}, with one every ${Math.round(pick.expected.ballsPerWicket!)} to be expected` : ""}.{pick.few ? " Too few balls to judge." : ""}
      </p>
      <Table s={s} />
    </figure>
  );
}

function Table({ s }: { s: StageView }) {
  return (
    <details className="group mt-3">
      <summary className="inline-flex min-h-9 items-center text-sm font-medium text-fg underline decoration-control underline-offset-4">
        <span className="group-open:hidden">View as table</span>
        <span className="hidden group-open:inline">Hide table</span>
      </summary>
      <div className="overflow-x-auto" role="region" aria-label={`${s.title}, as a table`} tabIndex={0}>
        <table className="mt-1 w-full min-w-[26rem] text-left text-xs sm:text-sm">
          <caption className="sr-only">{s.title}: runs and wickets</caption>
          <thead>
            <tr className="align-bottom text-xs text-muted">
              <th scope="col" className="py-1 font-medium">{s.axis}</th>
              <th scope="col" className="py-1 pl-2 text-right font-medium">Balls</th>
              <th scope="col" className="py-1 pl-2 text-right font-medium">Runs an over</th>
              <th scope="col" className="py-1 pl-2 text-right font-medium">Expected</th>
              <th scope="col" className="py-1 pl-2 text-right font-medium">Wickets</th>
              <th scope="col" className="py-1 pl-2 text-right font-medium">Expected</th>
            </tr>
          </thead>
          <tbody>
            {s.items.map((x) => (
              <tr key={x.key} className="border-t border-line">
                <th scope="row" className="py-1.5 pr-1 text-left font-medium leading-tight">{x.label}</th>
                <td className="py-1.5 pl-2 text-right">{int(x.balls)}</td>
                <td className="py-1.5 pl-2 text-right font-semibold">{x.economy.toFixed(1)}</td>
                <td className="py-1.5 pl-2 text-right">{x.expected.economy.toFixed(1)}</td>
                <td className="py-1.5 pl-2 text-right font-semibold">{int(x.outs)}</td>
                <td className="py-1.5 pl-2 text-right">{x.expected.outs.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Every stage of an innings and a spell, by the runs the bowler goes for or by the wickets, beside what to expect. */
export function StageBoard({ stages, name, family }: { stages: StageView[]; name: string; family: BowlerGroup }) {
  const [m, setM] = useState<Metric>("runs");
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="segmented" role="group" aria-label="Show">
          {METRICS.map((x) => (
            <button key={x.key} type="button" aria-pressed={m === x.key} onClick={() => setM(x.key)}>
              {x.label}
            </button>
          ))}
        </div>
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
          <li>Column: {m === "runs" ? "runs an over, tall is good for the batting side" : "wickets per 100 balls, short is good for the batting side"}</li>
          <li className="flex items-center gap-2">
            <Diamond className="shrink-0" /> <span>What to expect: {possessive(name)} record, spread as for <Similar group={family}>{family === "all" ? "all" : "similar"} bowlers</Similar></span>
          </li>
        </ul>
      </div>
      <div className={`grid grid-cols-1 gap-4 ${stages.length > 1 ? "md:grid-cols-2" : "max-w-2xl"}`}>
        {stages.map((s) => (
          <Chart key={s.id} s={s} m={m} name={name} kind={KIND[family]} />
        ))}
      </div>
    </>
  );
}
