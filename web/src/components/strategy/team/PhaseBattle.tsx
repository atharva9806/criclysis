"use client";

import { useState, type ReactNode } from "react";
import { num } from "@/lib/format";
import type { PhaseCell, PhasePair } from "@/lib/teamplan";
import { Term } from "@/components/Term";
import { Label } from "../bits";
import { SideKey, Tables } from "./parts";
import type { PlanSide } from "./types";

/** `table` is rendered on the server with the same figures. */
export type PhaseView = { bat: PlanSide; bowl: PlanSide; rows: PhasePair[]; table: ReactNode };

type Metric = "runRate" | "ballsPerWicket";
const DIGITS: Record<Metric, number> = { runRate: 2, ballsPerWicket: 1 };

/** A pair of columns per phase: the batting side's own figure beside what the bowling side usually allows. */
function PairColumns({ view, metric }: { view: PhaseView; metric: Metric }) {
  const max = Math.max(...view.rows.flatMap((r) => [r.bat?.[metric] ?? 0, r.bowl?.[metric] ?? 0]), 0.01) * 1.15;
  const column = (side: PlanSide, cell: PhaseCell | null) => {
    const v = cell?.[metric] ?? null;
    return (
      <div className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
        <span className={v === null ? "mb-1 text-center text-xs leading-tight text-muted" : "score mb-1 text-lg sm:text-xl"}>{v !== null ? num(v, DIGITS[metric]) : cell ? "no wicket" : "too few balls"}</span>
        <span aria-hidden="true" className="block w-full max-w-12 rounded-t-[4px] transition-[height] duration-500" style={{ height: `${v === null ? 0 : (100 * v) / max}%`, background: side.color }} />
      </div>
    );
  };
  return (
    <div>
      <div className="flex h-52 gap-4 border-b border-line-strong sm:gap-8">
        {view.rows.map((r) => (
          <div key={r.key} className="flex h-full min-w-0 flex-1 gap-1">
            {column(view.bat, r.bat)}
            {column(view.bowl, r.bowl)}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-4 sm:gap-8">
        {view.rows.map((r) => (
          <div key={r.key} className="min-w-0 flex-1 text-center">
            <p className="flex gap-1">
              {[view.bat, view.bowl].map((s) => (
                <span key={s.id} aria-hidden="true" className="flex-1 font-display text-xs font-bold uppercase tracking-[0.04em] text-muted">
                  {s.code}
                </span>
              ))}
            </p>
            <p className="mt-1 text-sm font-medium leading-snug">
              <Label text={r.label} />
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

const total = (view: PhaseView, k: "bat" | "bowl") => view.rows.reduce((n, r) => n + (r[k]?.balls ?? 0), 0).toLocaleString("en-GB");

/** One side's batting next to the other's bowling, phase by phase, with a switch for who bats. */
export default function PhaseBattle({ views }: { views: PhaseView[] }) {
  const [at, setAt] = useState(0);
  const view = views[at] ?? views[0];
  return (
    <>
      {views.length > 1 ? (
        <div className="segmented" role="group" aria-label="Who bats">
          {views.map((v, i) => (
            <button key={v.bat.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
              When {v.bat.name} bat
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-4 space-y-1.5">
        <SideKey sides={[view.bat, view.bowl]} does={["batting", "bowling"]} />
        <p className="text-sm text-muted">
          The higher a column, the better for {view.bat.name}. From {total(view, "bat")} balls {view.bat.name} faced and {total(view, "bowl")} {view.bowl.name} bowled, against every opponent.
        </p>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <figure className="card m-0 p-4 sm:p-5">
          <figcaption className="mb-4">
            <span className="sub-title block"><Term id="runRate" /></span>
            <span className="text-sm text-muted">What {view.bat.name} score and {view.bowl.name} concede per over</span>
          </figcaption>
          <PairColumns view={view} metric="runRate" />
        </figure>
        <figure className="card m-0 p-4 sm:p-5">
          <figcaption className="mb-4">
            <span className="sub-title block"><Term id="ballsPerWicket" /></span>
            <span className="text-sm text-muted">How long {view.bat.name} go between wickets, and how long {view.bowl.name} need to take one</span>
          </figcaption>
          <PairColumns view={view} metric="ballsPerWicket" />
        </figure>
      </div>
      <Tables>{view.table}</Tables>
    </>
  );
}
