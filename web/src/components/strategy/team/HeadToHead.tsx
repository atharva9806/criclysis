/** The two sides' record against each other as labelled bars, and each side's last results. */
import type { H2HRow, MatchupPlan } from "@/lib/contract/db";
import { date, decided, pct, plural } from "@/lib/format";
import { windowLabel } from "@/lib/teamplan";
import { FormGuide } from "@/components/broadcast/FormGuide";
import type { PlanSide } from "./types";
import { SideTag } from "./parts";

function Bar({ title, h, sides, minMatches, none }: { title: string; h: H2HRow | null; sides: [PlanSide, PlanSide]; minMatches: number; none: string }) {
  if (!h || !h.matches) {
    return (
      <div>
        <p className="label">{title}</p>
        <p className="mt-1.5 text-sm text-muted">{none}</p>
      </div>
    );
  }
  const other = [
    [h.drawn, "drawn"],
    [h.tied, "tied"],
    [h.noResult, "no result"],
  ].filter(([n]) => n) as [number, string][];
  const wins = [h.won, h.lost];
  const enough = decided(h) >= minMatches;
  const parts = [
    { key: "a", n: h.won, color: sides[0].color },
    // Striped, so it never reads as either side's colour.
    { key: "other", n: h.drawn + h.tied + h.noResult, color: "repeating-linear-gradient(135deg, var(--chart-6) 0 2px, var(--surface-2) 2px 6px)" },
    { key: "b", n: h.lost, color: sides[1].color },
  ].filter((p) => p.n);
  return (
    <div>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="label">{title}</span>
        <span className="text-xs text-muted">{plural(h.matches, "match", "matches")}</span>
      </p>
      <div className="mt-2 flex items-end justify-between gap-3">
        {sides.map((s, i) => (
          <p key={s.id} className={i ? "text-right" : ""}>
            <span className="score block text-[2.5rem]">{wins[i]}</span>
            <span className={`mt-1 flex flex-wrap items-center gap-x-2 text-sm ${i ? "justify-end" : ""}`}>
              <SideTag side={s} /> won{enough ? <span className="text-muted">{pct((100 * wins[i]) / decided(h))}</span> : null}
            </span>
          </p>
        ))}
      </div>
      <div aria-hidden="true" className="wipe mt-2.5 flex h-4 gap-0.5 overflow-hidden rounded-[4px]">
        {parts.map((p) => (
          <span key={p.key} className="h-full" style={{ flexGrow: p.n, flexBasis: 0, background: p.color }} />
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">{[...other.map(([n, w]) => `${n} ${w}`), `last met ${date(h.lastDate)}`].join(" · ")}</p>
    </div>
  );
}

export function HeadToHead({ plan, sides, minMatches }: { plan: MatchupPlan; sides: [PlanSide, PlanSide]; minMatches: number }) {
  const w = plan.window;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="card h-full p-4 sm:p-5">
        <h3 className="sub-title">Against each other</h3>
        <div className="mt-4 space-y-6">
          {plan.hasRecent ? <Bar title={w ? windowLabel(w.months) : "Last 2 years"} h={plan.headToHead.recent} sides={sides} minMatches={minMatches} none="They have not met in this format in this time." /> : null}
          <Bar title="All time" h={plan.headToHead.all} sides={sides} minMatches={minMatches} none="They have not met in this format in the data." />
        </div>
      </div>
      <div className="card h-full p-4 sm:p-5">
        <h3 className="sub-title">Recent form</h3>
        <p className="text-sm text-muted">Results against every opponent, newest first. Tap one for the scorecard.</p>
        <div className="mt-4 space-y-5">
          {[plan.team, plan.opponent].map((t, i) => (
            <div key={t.id}>
              <p className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="flex items-center gap-2 font-semibold">
                  <span aria-hidden="true" className="h-3 w-3 rounded-[3px]" style={{ background: sides[i].color }} />
                  {t.name}
                </span>
                {t.form.length ? (
                  <span className="text-xs text-muted">
                    {date(t.form[t.form.length - 1].endDate)} to {date(t.form[0].endDate)}
                  </span>
                ) : null}
              </p>
              <FormGuide matches={t.form} teamId={t.id} label={`${t.name}: recent results, newest first`} cols="grid-cols-5 sm:grid-cols-10" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
