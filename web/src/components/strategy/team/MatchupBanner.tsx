/** Who the match plan is for: both sides, the format and period switches, and what the figures cover. */
import Link from "next/link";
import type { MatchupPlan, PlanPeriod } from "@/lib/contract/db";
import type { Fmt, Record5 } from "@/lib/contract/pipeline";
import { fmtOfKey } from "@/lib/data/rows";
import { date, decided, FORMAT_LABEL, formatKeyLabel, pct, plural } from "@/lib/format";
import { windowLabel } from "@/lib/teamplan";
import type { TeamMark } from "@/lib/teams/flags";
import { FaceOff } from "@/components/broadcast/FaceOff";
import { SegmentedLinks } from "@/components/ui";
import { PendingLabel } from "./PendingLabel";

export function MatchupBanner({ plan, marks, formats, minMatches, href }: { plan: MatchupPlan; marks: [TeamMark, TeamMark]; formats: Fmt[]; minMatches: number; href: (x: { f?: Fmt; period?: PlanPeriod; swap?: boolean }) => string }) {
  const f = fmtOfKey(plan.formatKey);
  const word = FORMAT_LABEL[f];
  const { team, opponent, window: w } = plan;
  const recent = plan.period === "recent";
  const span = w ? windowLabel(w.months) : "Last 2 years";
  // Out of the matches with a result, so the two counts give the percentage beside them.
  const won = (r: Record5) => `Won ${r.won} of ${decided(r)}${decided(r) >= minMatches ? ` (${pct(r.winPct)})` : ""}${r.noResult ? `, ${r.noResult} no result` : ""}`;
  const note = (s: typeof team) => <p className="mt-1.5 text-sm font-medium">{s.figures ? won(s.figures.record) : "No matches in this period"}</p>;
  const met = (recent ? plan.headToHead.recent : plan.headToHead.all)?.matches ?? 0;
  const count = (s: typeof team) => `${s.name} ${plural(s.figures?.record.matches ?? 0, "match", "matches")}${!recent && s.figures ? ` (${date(s.figures.first)} to ${date(s.figures.last)})` : ""}`;
  return (
    <section aria-label={`${team.label} v ${opponent.label}, ${formatKeyLabel(plan.formatKey)}`} className="mt-8">
      <FaceOff a={marks[0]} b={marks[1]} hrefA={`/teams/${team.id}?f=${f}`} hrefB={`/teams/${opponent.id}?f=${f}`} noteA={note(team)} noteB={note(opponent)} />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {formats.length > 1 ? (
          <SegmentedLinks label="Format of this plan" items={formats.map((x) => ({ key: x, href: href({ f: x }), label: <PendingLabel>{FORMAT_LABEL[x]}</PendingLabel>, active: x === f }))} />
        ) : null}
        {plan.hasRecent ? (
          <SegmentedLinks
            label="Period"
            items={[
              { key: "recent", href: href({ period: "recent" }), label: <PendingLabel>{span}</PendingLabel>, active: recent },
              { key: "all", href: href({ period: "all" }), label: <PendingLabel>All time</PendingLabel>, active: !recent },
            ]}
          />
        ) : null}
        <Link href={href({ swap: true })} scroll={false} className="btn-secondary sm:ml-auto">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
          </svg>
          <PendingLabel>Plan for {opponent.name}</PendingLabel>
        </Link>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        {recent && w ? (
          <>
            <span className="font-medium text-fg">
              {word}s from {date(w.from)} to {date(w.to)}:
            </span>{" "}
          </>
        ) : (
          <span className="font-medium text-fg">{recent ? `${word}s in the last 2 years: ` : `Every ${word} in the data: `}</span>
        )}
        {count(team)}, {count(opponent)}, {met ? `${met.toLocaleString("en-GB")} against each other` : "none against each other"}.
        {!plan.hasRecent ? " Figures for the last 2 years will appear after the next data refresh." : ""}
      </p>
    </section>
  );
}
