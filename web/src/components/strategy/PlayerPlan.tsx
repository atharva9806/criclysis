"use client";

import { useId, useState } from "react";
import { Term } from "@/components/Term";
import { possessive } from "@/lib/names";
import { GROUP_LABEL, signedPct, type PlanClaim, type PlanGroup, type PlanSide } from "@/lib/plan";
import { PlayerBreakdown } from "./PlayerBreakdown";
import { PlayerWeakSpots } from "./PlayerWeakSpots";
import { ThreatMap } from "./ThreatMap";
import { ICON, Label, PLAIN, TONE } from "./bits";

const FIRST = 5;

/** Three figures on one scale: here, overall and a typical comparable player. */
function Compare({ c, name }: { c: PlanClaim; name: string }) {
  const who = c.id.startsWith("bowling") ? "bowler" : "batter";
  const rows = [
    { key: "here", label: "Here", v: c.figures.here, text: c.text.here, color: TONE[c.kind], strong: true },
    ...(c.figures.overall !== null && c.text.overall ? [{ key: "overall", label: `${name} overall`, v: c.figures.overall, text: c.text.overall, color: PLAIN, strong: false }] : []),
    ...(c.text.typical ? [{ key: "typical", label: `Typical ${who} here`, v: c.figures.typical, text: c.text.typical, color: "var(--control)", strong: false }] : []),
  ];
  const max = Math.max(...rows.map((r) => r.v), 0.01);
  return (
    <div>
      <p className="text-sm font-medium">{c.term ? <Term id={c.term} /> : c.measure}</p>
      <dl className="mt-2 space-y-2">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[7.5rem_1fr] items-center gap-x-3 text-sm sm:grid-cols-[9.5rem_1fr]">
            <dt className={`leading-tight ${r.strong ? "font-semibold" : "text-muted"}`}>{r.label}</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" className="min-w-0 flex-1">
                <span className="wipe block h-2.5 rounded-r-[4px]" style={{ width: `${(100 * r.v) / max}%`, background: r.color }} />
              </span>
              <span className={`w-12 shrink-0 text-right tabular-nums ${r.strong ? "font-semibold" : "text-muted"}`}>{r.text}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ClaimRow({ c, name, max, open, onToggle }: { c: PlanClaim; name: string; max: number; open: boolean; onToggle: () => void }) {
  const id = useId();
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="group block w-full px-4 py-3 text-left transition-colors hover:bg-surface-2 sm:px-5">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block font-semibold leading-snug"><Label text={c.situation} /></span>
            <span className="mt-0.5 block text-sm leading-snug text-muted">{c.does}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {c.change !== null ? <span className="score text-[1.625rem]">{signedPct(c.change)}</span> : <span className="score text-[1.625rem]">{c.text.here}</span>}
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`text-muted transition-transform ${open ? "rotate-180" : ""}`}>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </span>
        {c.change !== null ? (
          <span aria-hidden="true" className="mt-2 block">
            <span className="block h-2.5 min-w-1 rounded-r-[4px] transition-[width] duration-500" style={{ width: `${(100 * Math.abs(c.change)) / max}%`, background: TONE[c.kind] }} />
          </span>
        ) : null}
        {c.mixed ? <span className="badge mt-2">Cuts both ways</span> : null}
      </button>
      <div id={id} hidden={!open} className="space-y-3 bg-surface-2 px-4 py-4 text-sm sm:px-5">
        {open ? (
          <>
            <p className="leading-relaxed">
              {c.situation}, {name} {c.does[0].toLowerCase() + c.does.slice(1)}: <strong className="font-semibold">{c.here}</strong>
              {c.text.overall ? ` against ${c.text.overall} overall` : ""}. {c.rank}
            </p>
            <Compare c={c} name={name} />
            {c.context ? <p className="leading-relaxed text-muted">{c.context}</p> : null}
            {c.mixed ? <p className="leading-relaxed text-muted">{c.mixed}</p> : null}
            <p className="text-xs text-muted">{c.sample}</p>
          </>
        ) : null}
      </div>
    </li>
  );
}

function ClaimCard({ claims, all, kind, title, name, max, empty, filtered }: { claims: PlanClaim[]; all: number; kind: "attack" | "avoid"; title: string; name: string; max: number; empty: string; filtered: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const long = claims.length > FIRST + 1;
  const shown = more || !long ? claims : claims.slice(0, FIRST);
  return (
    <section className="card h-fit overflow-hidden">
      <h3 className="sub-title flex items-center gap-2.5 border-b border-line px-4 py-4 sm:px-5">
        <span aria-hidden="true" style={{ color: TONE[kind] }}>{ICON[kind]}</span>
        <span className="min-w-0 flex-1">{title}</span>
        {all ? <span className="font-sans text-sm font-normal normal-case tracking-normal text-muted">{claims.length}</span> : null}
      </h3>
      {shown.length ? (
        <ul>
          {shown.map((c) => (
            <ClaimRow key={c.id} c={c} name={name} max={max} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-4 text-sm text-muted sm:px-5">{filtered && all ? "Nothing stands out for this filter." : empty}</p>
      )}
      {long ? (
        <div className="border-t border-line p-2 text-center">
          <button type="button" className="btn-ghost w-full" onClick={() => setMore(!more)} aria-expanded={more}>
            {more ? "Show fewer" : `Show all ${claims.length}`}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function Side({ side, name, title, inFormat }: { side: PlanSide; name: string; title: string; inFormat: string }) {
  const [group, setGroup] = useState<PlanGroup | "all">("all");
  const bat = side.discipline === "batting";
  const inGroup = (c: PlanClaim) => group === "all" || c.group === group;
  // One scale for both lists, and it stays put when the filter changes.
  const max = Math.max(...[...side.attack, ...side.avoid].map((c) => Math.abs(c.change ?? 0)), 1);
  const none = (what: string) => `No clear ${side.discipline} ${what} in this format: none has enough balls behind it and a big enough difference.`;
  const some = side.attack.length + side.avoid.length > 0;
  return (
    <>
      <PlayerWeakSpots
        spots={side.weakSpots}
        name={name}
        discipline={side.discipline}
        sub={`The plan in brief, from ${side.overall.balls.toLocaleString("en-GB")} balls ${bat ? "faced" : "bowled"} ${inFormat}.${side.weakSpots.some((s) => s.weakest || s.strongest) ? ` Each card sets the weak spot against ${possessive(name)} overall figure and the strongest situation.` : ""}`}
      />
      <PlayerBreakdown side={side} name={name} inFormat={inFormat} />
      {side.map ? <ThreatMap map={side.map} name={name} discipline={side.discipline} gate={side.gate} /> : null}
      <section aria-labelledby={`${side.discipline}-plan`} className="mt-12 first:mt-8">
        <h2 id={`${side.discipline}-plan`} className="section-title">
          {title}
        </h2>
        {some ? (
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">
            Each bar shows how much {possessive(name)} figure changes in that situation, compared with {possessive(name)} overall figure, biggest change first. Tap a bar for the numbers behind it.
          </p>
        ) : null}
        {side.groups.length > 1 ? (
          <div className="segmented mt-4" role="group" aria-label="Show">
            <button type="button" aria-pressed={group === "all"} onClick={() => setGroup("all")}>
              All
            </button>
            {side.groups.map((g) => (
              <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}>
                {GROUP_LABEL[g]}
              </button>
            ))}
          </div>
        ) : null}
        {some ? (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <ClaimCard key={`attack-${group}`} claims={side.attack.filter(inGroup)} all={side.attack.length} filtered={group !== "all"} kind="attack" title={bat ? `Where to attack ${name}` : `Where to score off ${name}`} name={name} max={max} empty={none("weakness")} />
            <ClaimCard key={`avoid-${group}`} claims={side.avoid.filter(inGroup)} all={side.avoid.length} filtered={group !== "all"} kind="avoid" title={bat ? `What to avoid against ${name}` : `Where to be careful against ${name}`} name={name} max={max} empty={none("strength")} />
          </div>
        ) : (
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted">
            No {side.discipline} strength or weakness stands out in this format yet: none has enough balls behind it and a big enough difference.
          </p>
        )}
      </section>
    </>
  );
}

/**
 * The interactive plan for one player: a batting/bowling switch when there is
 * something to show for both, the weakest spots, the record broken down in
 * charts, the threat map, and the claims as bars that open for the detail.
 */
export default function PlayerPlan({
  sides,
  start,
  name,
  fullTitle,
  inFormat,
}: {
  sides: PlanSide[];
  start: "batting" | "bowling";
  /** For running text: "Kohli". */
  name: string;
  /** For headings: "Virat Kohli". */
  fullTitle: string;
  /** "in men's ODIs" */
  inFormat: string;
}) {
  const [which, setWhich] = useState(start);
  const side = sides.find((s) => s.discipline === which) ?? sides[0];
  return (
    <>
      {sides.length > 1 ? (
        <div className="segmented mt-6" role="group" aria-label="Batting or bowling">
          {sides.map((s) => (
            <button key={s.discipline} type="button" aria-pressed={s.discipline === side.discipline} onClick={() => setWhich(s.discipline)}>
              When {name} {s.discipline === "batting" ? "bats" : "bowls"}
            </button>
          ))}
        </div>
      ) : null}
      <Side key={side.discipline} side={side} name={name} title={`When ${fullTitle} ${side.discipline === "batting" ? "bats" : "bowls"}`} inFormat={inFormat} />
    </>
  );
}
