/** The plan itself: what to do, in order, each step with its figures on one scale and an honest word about luck. */
import { possessive } from "@/lib/names";
import { PLAIN } from "../bits";
import { COLOR, LuckMark } from "./marks";
import type { StepView } from "./model";

const FILL = { overall: PLAIN, similar: "var(--control)" } as const;

/** One step of a plan: what to do, why, its figures on one scale and whether it may be luck. */
export type PlanStep = {
  id: string;
  text: string;
  why: string;
  /** Said after `why`, more quietly. */
  aside?: string | null;
  clear: boolean;
  /** Orange: hard for the batter. Blue: easy. */
  tone: "hard" | "easy";
  measure: string;
  figures: { label: string; value: number; text: string; kind: "here" | "overall" | "similar" }[];
};

function Figures({ s }: { s: PlanStep }) {
  if (!s.figures.length) return null;
  const max = Math.max(...s.figures.map((f) => f.value), 0.01);
  const here = COLOR[s.tone];
  return (
    <div>
      <p className="text-xs font-medium text-muted">{s.measure}</p>
      <dl className="mt-1.5 space-y-1.5">
        {s.figures.map((f) => (
          <div key={f.kind} className="grid grid-cols-[7.75rem_1fr_2.75rem] items-center gap-x-3 text-sm">
            <dt className={`leading-tight ${f.kind === "here" ? "font-semibold" : "text-muted"}`}>{f.label}</dt>
            <dd aria-hidden="true">
              <span className="wipe block h-2.5 min-w-1 rounded-r-[4px]" style={{ width: `${(100 * f.value) / max}%`, background: f.kind === "here" ? here : FILL[f.kind] }} />
            </dd>
            <dd className={`text-right ${f.kind === "here" ? "score text-xl" : "text-muted"}`}>{f.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const OTHERS = { hard: "Similar batters find it harder than usual too.", even: "For similar batters it makes little difference.", easy: "Similar batters find it easier than usual." };

/** "Similar batters ..." beside a step, worded for whether they agree with it. */
export function othersText(s: { id: string; others: StepView["others"] }): string | null {
  if (!s.others) return null;
  return s.id === "avoid" && s.others !== "even" ? (s.others === "easy" ? "Similar batters find it easier than usual too." : "Similar batters find it harder than usual.") : OTHERS[s.others];
}

/** How much of the plan rests on gaps that luck would seldom open. */
export function planNote(steps: readonly Pick<StepView, "clear">[], name: string, plan: "out" | "face" = "out"): string {
  const about = `What the record says about ${plan === "out" ? `getting ${name} out` : `facing ${name}`}.`;
  const clear = steps.filter((s) => s.clear).length;
  if (!clear) return `${about} Luck alone could have opened any of these gaps, so read them as leads, not as proof.`;
  if (clear === steps.length) return `${about} Luck alone would seldom open gaps like these.`;
  return `${about} ${clear === 1 ? "The step marked “Clear gap” rests" : `The ${clear} steps marked “Clear gap” rest`} on a gap that luck alone would seldom open; the others may be luck.`;
}

export function PlanSteps({ steps, name, inFormat }: { steps: StepView[]; name: string; inFormat: string }) {
  return (
    <StepList
      steps={steps.map((s) => ({ ...s, aside: othersText(s), tone: s.id === "avoid" ? "easy" : "hard" }))}
      note={planNote(steps, name)}
      none={`No ground, bowling or moment has troubled ${name} much more than the rest ${inFormat}, or the ones that did had too few balls behind them. ${possessive(name)} figures are all below.`}
    />
  );
}

export function StepList({ steps, note, none }: { steps: PlanStep[]; note: string; none: string }) {
  return (
    <section aria-labelledby="plan-title" id="plan" className="mt-8">
      <h2 id="plan-title" className="section-title">The plan</h2>
      {steps.length ? (
        <>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">{note}</p>
          <ol className="card mt-4 overflow-hidden">
            {steps.map((s, i) => (
              <li key={s.id} className="grid grid-cols-[2.75rem_1fr] gap-x-3 border-t border-line px-4 py-5 first:border-t-0 sm:grid-cols-[4rem_1fr] sm:px-6 lg:grid-cols-[4.5rem_1fr_minmax(0,25rem)] lg:items-center lg:gap-x-6 print:grid-cols-[2rem_1fr_16rem] print:items-center print:py-2">
                <span aria-hidden="true" className="score text-[3rem] text-accent sm:text-[3.75rem] print:text-[2rem]">{i + 1}</span>
                <div className="min-w-0">
                  <h3 className="font-display text-[1.625rem] font-extrabold uppercase leading-[1.02] text-balance sm:text-[2rem] print:text-xl">{s.text}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed">
                    {s.why} {s.aside ? <span className="text-muted">{s.aside}</span> : null}
                  </p>
                  <p className="mt-2">
                    <LuckMark clear={s.clear} />
                  </p>
                </div>
                <div className="col-span-2 mt-4 sm:col-span-1 sm:col-start-2 lg:col-start-3 lg:mt-0 print:col-span-1 print:col-start-3 print:mt-0">
                  <Figures s={s} />
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="card mt-4 p-5 text-sm leading-relaxed">
          <strong className="font-semibold">Nothing stands out.</strong> {none}
        </p>
      )}
    </section>
  );
}
