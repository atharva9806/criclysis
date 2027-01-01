/** How the wickets came: each way out beside similar batters, the stumps on their own, and pace against spin. */
import type { HowOut as Way } from "@/lib/getout";
import { plural } from "@/lib/format";
import { possessive } from "@/lib/names";
import { Diamond, Similar, type Group } from "./marks";
import type { GetOutView } from "./model";

/** Neutral colours: orange and blue mean hard and easy on this page. */
const FILL: Record<string, string> = { caught: "var(--chart-3)", straight: "var(--chart-5)", other: "var(--chart-6)" };
const groupOf = (key: string) => (key === "bowled" || key === "lbw" ? "straight" : key.startsWith("caught") ? "caught" : "other");
/** Wickets split in two, such as against pace and against spin, or of left- and right-handers. */
export type Split = { key: string; label: string; all: number; groups: { key: string; label: string; count: number; share: number }[] };
/** What is counted: a batter's dismissals or a bowler's wickets. */
type Unit = "dismissal" | "wicket";
const share = (n: number) => (n > 0 && n < 0.5 ? "<1%" : `${Math.round(n)}%`);

function Stumps() {
  return (
    <svg aria-hidden="true" width="56" height="56" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeLinecap="round" className="shrink-0 text-muted">
      <path d="M14 14v28M24 14v28M34 14v28" strokeWidth="4" />
      <path d="M13 10h10M25 10h10" strokeWidth="3" />
    </svg>
  );
}

function Straight({ at, total, similar, unit }: { at: NonNullable<GetOutView["straight"]>; total: number; similar: React.ReactNode; unit: Unit }) {
  return (
    <div className="card p-4 sm:p-5">
      <h3 className="sub-title">Wickets of straight balls</h3>
      <div className="mt-4 flex items-center gap-4">
        <Stumps />
        <p>
          <span className="score block text-[3.5rem]">{share(at.share)}</span>
          <span className="mt-1 block text-sm text-muted">bowled or lbw, {at.count} of {plural(total, unit)}</span>
        </p>
      </div>
      {at.typical !== null ? (
        <p className="mt-3 text-sm">
          {similar}: <strong className="font-semibold">{share(at.typical)}</strong>
        </p>
      ) : null}
      <p className="mt-3 text-sm leading-relaxed text-muted">Bowled means the ball hit the stumps, lbw that it was going on to hit them: mostly the wickets of straight balls.</p>
    </div>
  );
}

function Ways({ rows, name, similar, others, unit }: { rows: Way[]; name: string; similar: React.ReactNode; /** The same in plain words, for screen readers. */ others: string; unit: Unit }) {
  const max = Math.max(...rows.map((r) => Math.max(r.share, r.typical ?? 0)));
  const theirs = rows.some((r) => r.typical !== null);
  return (
    <div className="card p-4 sm:p-5">
      <h3 className="sub-title">{unit === "wicket" ? "Every kind of wicket" : "Every way out"}</h3>
      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span>Bar: share of {possessive(name)} {unit}s</span>
        {theirs ? <span className="flex items-center gap-2"><Diamond /> {similar}</span> : null}
      </p>
      <ul className="mt-4 space-y-3.5">
        {rows.map((r) => (
          <li key={r.key} className="text-sm">
            <span className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{r.label} <span className="font-normal text-muted">{r.count}</span></span>
              <span className="flex items-baseline gap-2">
                {r.typical !== null ? <span className="text-xs text-muted"><span className="sr-only">{others} </span>{share(r.typical)}<span aria-hidden="true"> ◇</span></span> : null}
                <span className="score w-12 text-right text-xl">{share(r.share)}</span>
              </span>
            </span>
            <span aria-hidden="true" className="relative mt-1.5 block h-2.5 rounded-r-[4px] bg-surface-2">
              <span className="absolute inset-0 block">
                <span className="block h-full min-w-1 rounded-r-[4px]" style={{ width: `${(100 * r.share) / max}%`, background: FILL[groupOf(r.key)] }} />
              </span>
              {r.typical !== null ? <Diamond className="absolute top-0 -translate-x-1/2" style={{ left: `${(100 * r.typical) / max}%` }} /> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Splits({ rows, title, sub, note, unit }: { rows: Split[]; title: string; sub: string; note: string; unit: Unit }) {
  return (
    <div className="card p-4 sm:p-5">
      <h3 className="sub-title">{title}</h3>
      <p className="mt-1 text-xs text-muted">{sub}</p>
      <div className="mt-4 space-y-6">
        {rows.map((f) => (
          <div key={f.key}>
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold">{f.label}</span>
              <span className="text-muted">{plural(f.all, unit)}</span>
            </p>
            <div aria-hidden="true" className="mt-1.5 flex h-5 gap-0.5 overflow-hidden rounded-[4px]">
              {f.groups.map((g) => (g.count ? <span key={g.key} style={{ width: `${g.share}%`, background: FILL[g.key] }} /> : null))}
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {f.groups.map((g) => (
                <li key={g.key} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px]" style={{ background: FILL[g.key] }} />
                  {g.label} <strong className="font-semibold">{share(g.share)}</strong> <span className="text-muted">({g.count})</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted">{note}</p>
    </div>
  );
}

export function WicketKinds({ how, straight, name, group, unit, split }: { how: Way[]; straight: GetOutView["straight"]; name: string; group: Group; unit: Unit; split: Omit<Parameters<typeof Splits>[0], "unit"> }) {
  const total = how.reduce((n, r) => n + r.count, 0);
  const similar = <Similar group={group} />;
  return (
    <div className={`grid grid-cols-1 items-start gap-4 md:grid-cols-2 ${split.rows.length ? "lg:grid-cols-3" : ""}`}>
      {straight ? <Straight at={straight} total={total} similar={similar} unit={unit} /> : null}
      <Ways rows={how} name={name} similar={similar} others={group === "all" ? "all bowlers" : unit === "wicket" ? "similar bowlers" : "similar batters"} unit={unit} />
      {split.rows.length ? <Splits {...split} unit={unit} /> : null}
    </div>
  );
}

export function HowOut({ v }: { v: Pick<GetOutView, "how" | "straight" | "families" | "name" | "group"> }) {
  return (
    <WicketKinds
      how={v.how}
      straight={v.straight}
      name={v.name}
      group={v.group}
      unit="dismissal"
      split={{
        rows: v.families.map((f) => ({ key: f.family, label: `Facing ${f.family}`, all: f.all, groups: f.groups })),
        title: "Pace against spin",
        sub: "How the wickets came, each kind of bowling on its own. Dismissals while facing.",
        note: `Caught includes caught and bowled.${v.families.length === 1 ? ` Only ${v.families[0].family} has got a wicket here.` : ""}`,
      }}
    />
  );
}
