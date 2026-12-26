/** "The plan in brief": up to three findings, each with its comparison and sample. The rule is in lib/teamplan.ts. */
import type { Finding, FindingBar } from "@/lib/teamplan";
import { Term } from "@/components/Term";
import { PLAIN, TONE } from "../bits";

const FILL: Record<FindingBar["tone"], string> = { worse: TONE.attack, better: TONE.avoid, plain: PLAIN };
const ICON: Record<FindingBar["tone"], string> = { worse: "▼", better: "▲", plain: "" };

function BriefCard({ f }: { f: Finding }) {
  const lead = f.bars[0].tone;
  const percent = f.bars[0].text.endsWith("%");
  const max = percent ? 100 : Math.max(...f.bars.map((b) => b.value));
  return (
    <article className="card relative flex h-full flex-col overflow-hidden p-5 sm:p-6">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: FILL[lead] }} />
      <p className="label flex items-center gap-2">
        <span aria-hidden="true" style={{ color: FILL[lead] }}>{ICON[lead]}</span>
        {f.label}
      </p>
      <h3 className="mt-2 font-display text-[2rem] font-extrabold uppercase leading-[0.98]">{f.title}</h3>
      {f.detail ? <p className="mt-1 text-sm text-muted">{f.detail}</p> : null}
      <p className="mt-3 text-base font-medium leading-snug">{f.summary}</p>
      <div className="mt-auto pt-4">
        <p className="label">
          <Term id={f.term} />
          {percent && f.term !== "winPct" ? ", win %" : ""}
        </p>
        <dl className="mt-2 space-y-2.5">
          {f.bars.map((b) => (
            <div key={b.label} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className={b.tone === "plain" ? "text-muted" : "font-semibold"}>{b.label}</dt>
                <dd className={b.tone === "plain" ? "score text-lg text-muted" : "score text-xl"}>{b.text}</dd>
              </div>
              <span aria-hidden="true" className="mt-1 block h-2 rounded-r-[4px] bg-surface-2">
                <span className="wipe block h-full rounded-r-[4px]" style={{ width: `${(100 * b.value) / max}%`, background: FILL[b.tone] }} />
              </span>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          {f.sample} · {f.confidence} confidence
        </p>
      </div>
    </article>
  );
}

export function Brief({ findings }: { findings: Finding[] }) {
  return (
    <ul className={`grid grid-cols-1 gap-4 ${findings.length > 2 ? "lg:grid-cols-3" : findings.length === 2 ? "md:grid-cols-2" : "max-w-2xl"}`}>
      {findings.map((f) => (
        <li key={f.kind}>
          <BriefCard f={f} />
        </li>
      ))}
    </ul>
  );
}
