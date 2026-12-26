/** Win percentages by situation for both sides, the toss and first-innings scores. Server components. */
import type { ReactNode } from "react";
import type { MatchupPlan } from "@/lib/contract/db";
import type { Record5 } from "@/lib/contract/pipeline";
import { decided, num, pct, plural } from "@/lib/format";
import type { Situation } from "@/lib/teamplan";
import { Term } from "@/components/Term";
import { SideTag } from "./parts";
import type { PlanSide } from "./types";

type Sides = [PlanSide, PlanSide];

/** One labelled bar: the side, the bar and the figure with its sample. */
function Row({ side, width, value, sample }: { side: PlanSide; width: number | null; value: ReactNode; sample: string }) {
  return (
    <div className="grid grid-cols-[3.75rem_1fr_auto] items-center gap-x-2.5">
      <SideTag side={side} />
      <span aria-hidden="true" className="h-3 overflow-hidden rounded-r-[4px] bg-surface-2">
        {width !== null ? <span className="wipe block h-full rounded-r-[4px]" style={{ width: `${width}%`, background: side.color }} /> : null}
      </span>
      <span className="w-[6.75rem] text-right leading-tight">
        <span className={width === null ? "text-sm text-muted" : "score text-xl"}>{value}</span> <span className="block text-xs text-muted">{sample}</span>
      </span>
    </div>
  );
}

function winRow(side: PlanSide, r: Record5 | null, min: number) {
  const n = r ? decided(r) : 0;
  const enough = r !== null && n >= min && r.winPct !== null;
  return <Row key={side.id} side={side} width={enough ? r.winPct : null} value={enough ? pct(r.winPct) : n ? "too few" : "–"} sample={n ? `won ${r!.won} of ${n}` : "no results"} />;
}

export function WinCard({ title, rows, sides, minMatches }: { title: ReactNode; rows: Situation[]; sides: Sides; minMatches: number }) {
  return (
    <div className="card h-full p-4 sm:p-5">
      <h3 className="sub-title">{title}</h3>
      <div className="mt-4 space-y-4">
        {rows.map((r) => (
          <div key={r.key}>
            <p className="mb-1.5 text-sm font-medium">{r.term ? <Term id={r.term}>{r.label}</Term> : r.label}</p>
            <div className="space-y-2">
              {winRow(sides[0], r.team, minMatches)}
              {winRow(sides[1], r.opponent, minMatches)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Whether either side has enough first innings for an average. */
export function hasFirstInnings(plan: MatchupPlan, minInnings: number): boolean {
  return [plan.team, plan.opponent].some((s) => Object.values(s.figures?.firstInnings ?? {}).some((c) => c.n >= minInnings));
}

/** What each side makes batting first and concedes bowling first. */
export function FirstInningsCard({ plan, sides, minInnings }: { plan: MatchupPlan; sides: Sides; minInnings: number }) {
  const [a, b] = [plan.team.figures?.firstInnings, plan.opponent.figures?.firstInnings];
  const groups = [
    { key: "scored", label: "Made, batting first", cells: [a?.scored, b?.scored] },
    { key: "conceded", label: "Conceded, bowling first", cells: [a?.conceded, b?.conceded] },
  ];
  const max = Math.max(...groups.flatMap((g) => g.cells.map((c) => (c && c.n >= minInnings ? (c.avg ?? 0) : 0))), 1);
  return (
    <div className="card h-full p-4 sm:p-5">
      <h3 className="sub-title">
        Average <Term id="firstInningsScore">first-innings score</Term>
      </h3>
      <div className="mt-4 space-y-4">
        {groups.map((g) => (
          <div key={g.key}>
            <p className="mb-1.5 text-sm font-medium">{g.label}</p>
            <div className="space-y-2">
              {g.cells.map((c, i) => {
                const enough = c && c.n >= minInnings && c.avg !== null;
                return <Row key={sides[i].id} side={sides[i]} width={enough ? (100 * c.avg!) / max : null} value={enough ? num(c.avg, 0) : c?.n ? "too few" : "–"} sample={plural(c?.n ?? 0, "innings", "innings")} />;
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Whether either side has won enough tosses for its choices to say something. */
export function hasTosses(plan: MatchupPlan, minMatches: number): boolean {
  return [plan.team, plan.opponent].some((s) => (s.figures?.toss.won ?? 0) >= minMatches);
}

/** What each side chooses when it wins the toss, and how that has gone. */
export function TossCard({ plan, sides, minMatches }: { plan: MatchupPlan; sides: Sides; minMatches: number }) {
  return (
    <div className="card h-full p-4 sm:p-5">
      <h3 className="sub-title">
        When they win the <Term id="toss">toss</Term>
      </h3>
      <div className="mt-4 space-y-6">
        {[plan.team, plan.opponent].map((t, i) => {
          const d = t.figures?.toss.decisions;
          const [bat, field] = [d?.bat.matches ?? 0, d?.field.matches ?? 0];
          const share = (r: Record5 | undefined) => (r && decided(r) >= minMatches ? `won ${pct(r.winPct)}` : r && decided(r) ? `won ${r.won} of ${decided(r)}` : "no results");
          return (
            <div key={t.id}>
              <p className="flex items-baseline justify-between gap-3">
                <SideTag side={sides[i]} />
                <span className="text-xs text-muted">{plural(t.figures?.toss.won ?? 0, "toss", "tosses")} won</span>
              </p>
              {bat + field ? (
                <>
                  <div aria-hidden="true" className="wipe mt-2 flex h-4 gap-0.5 overflow-hidden rounded-[4px]">
                    {bat ? <span className="h-full" style={{ flexGrow: bat, flexBasis: 0, background: sides[i].color }} /> : null}
                    {field ? <span className="h-full border-2 bg-surface" style={{ flexGrow: field, flexBasis: 0, borderColor: sides[i].color }} /> : null}
                  </div>
                  <div className="mt-1.5 flex justify-between gap-3 text-sm">
                    <p>
                      Bat first <b className="font-semibold">{bat}</b>
                      <span className="block text-xs text-muted">{bat ? share(d?.bat) : "never"}</span>
                    </p>
                    <p className="text-right">
                      Field first <b className="font-semibold">{field}</b>
                      <span className="block text-xs text-muted">{field ? share(d?.field) : "never"}</span>
                    </p>
                  </div>
                </>
              ) : (
                <p className="mt-1.5 text-sm text-muted">No tosses won in this period.</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
