import { changeStep } from "@/lib/breakdown";
import { num, plural } from "@/lib/format";
import type { PlanMetric, PlanRow } from "@/lib/plan";

/**
 * Orange: worse than this player's usual. Blue: better. The same two colours
 * mean the same thing in every chart of the plan, each with its own icon or
 * words, and they stay apart for colour-blind readers (red and green don't).
 */
export const TONE = { attack: "var(--chart-2)", avoid: "var(--chart-1)" } as const;
/** Level with the usual, or nothing to compare with. */
export const PLAIN = "var(--chart-6)";
export const ICON = { attack: "▼", avoid: "▲" } as const;

/** A label whose bracket, such as "(1-10)", never breaks across lines. */
export function Label({ text }: { text: string }) {
  const m = /^(.*\S)\s*(\([^)]+\))$/.exec(text);
  return m ? (
    <>
      {m[1]} <span className="whitespace-nowrap">{m[2]}</span>
    </>
  ) : (
    <>{text}</>
  );
}

type Side = "batting" | "bowling";

export const show = (v: number, m: PlanMetric) => `${num(v, m.digits)}${m.suffix}`;

/** Blue when better than the player's overall figure, orange when worse, null when about level or there is nothing to compare with. */
export function toneOf(v: number | null, m: PlanMetric): "attack" | "avoid" | null {
  const s = changeStep(v, m);
  return s === 0 ? null : s > 0 ? "avoid" : "attack";
}

/** A split's figure. An average has no value without a dismissal or a wicket: say so rather than show a dash. */
export function figure(r: PlanRow, m: PlanMetric, side: Side): string {
  const v = r.values[m.key];
  if (v !== null && v !== undefined) return show(v, m);
  return r.outs === 0 && !m.key.endsWith("Pct") ? (side === "batting" ? "never out" : "no wicket") : "–";
}

/** "1,456 balls, 1,031 runs, 27 dismissals" */
export function counts(r: PlanRow, side: Side): string {
  const outs = r.outs === null ? null : side === "batting" ? plural(r.outs, "dismissal") : plural(r.outs, "wicket");
  return [plural(r.balls, "ball"), plural(r.runs, "run"), outs].filter(Boolean).join(", ");
}
