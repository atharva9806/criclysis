/** "Beat a team" on /strategy: a whole side's plan, its batters and bowlers one by one, and the match-ups with your own side. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { PlanPeriod, SideRecord, TeamListRow } from "@/lib/contract/db";
import type { Fmt } from "@/lib/contract/pipeline";
import { getSide, getSideMeetings, getTeam, listTeams, type getDatasetMeta } from "@/lib/data";
import { fmtOfKey } from "@/lib/data/rows";
import { FORMAT_LABEL, date, decided, formatKeyLabel, pct, planUnavailable, type LabelContext } from "@/lib/format";
import { possessive } from "@/lib/names";
import { qs } from "@/lib/params";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "@/components/broadcast/Flag";
import { TeamBand } from "@/components/broadcast/TeamBand";
import { Muted, Section, Select } from "@/components/data";
import { SegmentedLinks } from "@/components/ui";
import { PLAIN } from "../bits";
import { StepList } from "../getout/PlanSteps";
import { LevelSign } from "../getout/marks";
import { MeetingTable } from "./MeetingTable";
import { PlayerCards } from "./PlayerCards";
import { PrintButton } from "./PrintButton";
import { isBowler, meetingGrid, sideView, type SideView } from "./model";

type Meta = Awaited<ReturnType<typeof getDatasetMeta>>;
const FMTS: Fmt[] = ["test", "odi", "t20i"];
const BIG = ["india-m", "australia-m", "england-m", "south-africa-m", "new-zealand-m", "pakistan-m", "australia-w", "england-w", "india-w", "south-africa-w"];
/** How many batters and bowlers the match-up tables show. */
const ROWS = 8;
const COLUMNS = 6;

const beatHref = (x: { opp?: string; team?: string; f?: Fmt; period?: PlanPeriod }) => `/strategy${qs({ mode: "beat", opp: x.opp, team: x.team, f: x.f, period: x.period === "all" ? "all" : undefined })}`;

export async function BeatMode({ opp, team, fmt, period, meta }: { opp?: string; team?: string; fmt?: Fmt; period: PlanPeriod; meta: Meta }) {
  const teams = await listTeams();
  if (!teams.length) return <div className="mt-6"><Muted>Team records are not in this build yet.</Muted></div>;
  const [o, t] = [teams.find((x) => x.id === opp), teams.find((x) => x.id === team)];
  const f = fmt && (!o || o.formats[fmt]) ? fmt : (["odi", "test", "t20i"] as const).find((x) => o?.formats[x]) ?? fmt ?? "odi";
  const options = teams.map((x) => [x.id, x.label] as [string, string]);
  const problem = o && t ? planUnavailable(t, o, f) : opp && !o ? "That team is not in the data." : null;
  return (
    <>
      <form method="get" action="/strategy" className="card mt-6 grid grid-cols-2 items-end gap-3 p-4 md:flex md:flex-wrap print:hidden">
        <input type="hidden" name="mode" value="beat" />
        {period === "all" ? <input type="hidden" name="period" value="all" /> : null}
        <Select name="opp" label="Team to beat" value={o?.id} options={[["", "Choose a team"], ...options]} />
        <Select name="team" label="Your team (optional)" value={t?.id} options={[["", "No team"], ...options]} />
        <Select name="f" label="Format" value={f} options={FMTS.map((x) => [x, FORMAT_LABEL[x]])} />
        <button type="submit" className="btn-primary">Make the plan</button>
      </form>
      {!o ? <Start teams={teams} fmt={fmt} problem={problem} /> : <Dossier o={o} t={problem ? undefined : t} problem={problem} f={f} period={period} meta={meta} />}
    </>
  );
}

function Start({ teams, fmt, problem }: { teams: TeamListRow[]; fmt?: Fmt; problem: string | null }) {
  const big = BIG.flatMap((id) => teams.find((t) => t.id === id) ?? []);
  return (
    <div className="mt-6">
      {problem ? <Muted>{problem}</Muted> : null}
      <h2 className="section-title mt-6">Which team do you have to beat?</h2>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">Choose a team and you get one plan for the whole side, then its present batters and bowlers one by one. Add your own team to see how your players have done against theirs.</p>
      {big.length ? (
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {big.map((x) => (
            <li key={x.id}>
              <Link href={beatHref({ opp: x.id, f: fmt })} prefetch={false} className="card card-link flex h-full items-center gap-3 p-3.5">
                <Flag mark={teamMark(x.name)} size="md" />
                <span className="font-display text-lg font-bold uppercase leading-tight tracking-[0.02em]">{x.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

async function Dossier({ o, t, problem, f, period, meta }: { o: TeamListRow; t?: TeamListRow; problem: string | null; f: Fmt; period: PlanPeriod; meta: Meta }) {
  const [side, page, ours] = await Promise.all([getSide(o.id, f), getTeam(o.id, f), t ? getSide(t.id, f) : null]);
  if (!side || !side.players.length) return <div className="mt-6"><Muted>{o.label} has no {FORMAT_LABEL[f]} matches in the data.</Muted></div>;
  const labels: LabelContext = { bowlingTypes: meta?.bowlingTypes ?? {}, phases: meta?.phases[f] ?? [] };
  const v = sideView(side, page && page.formatKey === side.formatKey ? page : null, period, labels);
  const mark = teamMark(side.team.name);
  const typeLabel = (type: string) => labels.bowlingTypes[type]?.label ?? type;
  const grids = ours ? await meetings(side, ours, f) : null;
  const clear = v.steps.filter((s) => s.clear).length;
  const note = `What the records of ${possessive(v.name)} present players say, added up.${clear ? ` ${clear === 1 ? "The step marked “Clear gap” rests on a gap" : `The ${clear} steps marked “Clear gap” rest on gaps`} that luck alone would seldom open${clear < v.steps.length ? "; the others may be luck" : ""}.` : v.steps.length ? " Luck alone could have opened any of these gaps, so read them as leads, not as proof." : ""}`;
  const hasRecent = page?.detail.recent !== undefined;
  const sections = [
    { id: "batters", label: "Their batters", on: v.batters.length > 0 },
    { id: "bowlers", label: "Their bowlers", on: v.bowlers.length > 0 },
    { id: "matchups", label: "Match-ups", on: grids !== null },
    { id: "results", label: "When they win", on: v.results.length > 0 },
  ].filter((x) => x.on);

  return (
    <div className="beat">
      <div className="mt-6 overflow-hidden rounded-panel md:mt-8">
        <TeamBand mark={mark} label={side.team.label}>
          <p className="rise flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-sm font-bold uppercase tracking-[0.08em]">
            <Flag mark={mark} size="md" />
            <span>{formatKeyLabel(side.formatKey)}</span>
          </p>
          <h2 className="rise rise-1 mt-2 font-display text-title text-balance uppercase">Beat {side.team.name}</h2>
          <p className="rise rise-2 mt-3 max-w-prose text-sm font-medium leading-relaxed">
            {v.record ? `Won ${v.record.won} of ${decided(v.record)} ${v.period}${decided(v.record) ? ` (${pct(v.record.winPct)})` : ""}. ` : ""}
            The side below is everyone who batted or bowled in at least two of the last {side.matches} matches, {date(side.from)} to {date(side.to)}.
          </p>
          <div className="rise rise-3 theme-dark mt-5 flex flex-wrap items-center gap-3 print:hidden">
            <SegmentedLinks label="Format of this plan" items={FMTS.filter((x) => o.formats[x] && (!t || t.formats[x])).map((x) => ({ key: x, href: beatHref({ opp: o.id, team: t?.id, f: x, period }), label: FORMAT_LABEL[x], active: x === f }))} />
          </div>
        </TeamBand>
      </div>
      {problem ? <div className="mt-6"><Muted>{problem} The plan below is for {o.label} alone.</Muted></div> : null}

      <StepList steps={v.steps} note={note} none={`Added up, ${possessive(v.name)} players have been much the same against every kind of bowling, in every phase and on every kind of ground as their own records suggest. Player by player there is more to find below.`} />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <nav aria-label="On this page">
          <ul className="flex flex-wrap gap-2">
            {sections.map((x) => (
              <li key={x.id}><a href={`#${x.id}`} className="chip min-h-10 hover:border-fg/60 hover:bg-surface-2">{x.label}</a></li>
            ))}
          </ul>
        </nav>
        <div className="flex flex-wrap gap-3">
          {t ? <Link href={`/strategy${qs({ mode: "team", team: t.id, opp: o.id, f })}`} className="btn-secondary">Compare the two sides</Link> : null}
          <PrintButton />
        </div>
      </div>

      <div className="mt-12">
        {v.batters.length ? (
          <Section id="batters" title="Get their batters out" sub={`In batting order. Under each name are the clearest things in the whole ${formatKeyLabel(side.formatKey).replace(/^[MW]/, (c) => c.toLowerCase())} career, against that player's own usual. ▼ is hard for the batter, ▲ easy.`}>
            <PlayerCards cards={v.batters} kind="out" fmt={f} team={side.team.name} matches={side.matches} typeLabel={typeLabel} />
          </Section>
        ) : null}
        {v.bowlers.length ? (
          <Section id="bowlers" title="Face their bowlers" sub={`Those who bowl most come first. ▲ is good for your batters, ▼ a warning.${v.hardStart ? " In this format a batter's first 20 balls are the hardest against every kind of bowler, so that is left off the cards." : ""}`}>
            <PlayerCards cards={v.bowlers} kind="face" fmt={f} team={side.team.name} matches={side.matches} typeLabel={typeLabel} />
          </Section>
        ) : null}
        {grids && ours ? (
          <Section
            id="matchups"
            title={`${side.team.name} v ${ours.team.name}, player by player`}
            sub={
              <>
                Every meeting of the present players in this format. <LevelSign level="hard" /> the bowler has the better of it, <LevelSign level="easy" /> the batter has, for the runs scored and both players&apos; own records; ✓ means luck alone would seldom open the gap. Below 60 balls it is too early to say. Tap a pair for every meeting.
              </>
            }
          >
            <h3 className="sub-title mb-3">Their batters against your bowlers</h3>
            {grids.theirs.rows.some((r) => r.cells.some(Boolean)) ? <MeetingTable grid={grids.theirs} fmt={f} caption={`${side.team.name} batters against ${ours.team.name} bowlers`} /> : <Muted>These players have not met in this format in our data.</Muted>}
            <h3 className="sub-title mb-3 mt-8">Your batters against their bowlers</h3>
            {grids.ours.rows.some((r) => r.cells.some(Boolean)) ? <MeetingTable grid={grids.ours} fmt={f} caption={`${ours.team.name} batters against ${side.team.name} bowlers`} /> : <Muted>These players have not met in this format in our data.</Muted>}
          </Section>
        ) : null}
        {v.results.length ? (
          <Section
            id="results"
            title={`When ${side.team.name} win and lose`}
            sub={`Matches won ${v.period}. Kinds of ground are worked out from past results, not from pitch reports.`}
            actions={
              hasRecent ? (
                <div className="print:hidden"><SegmentedLinks
                  label="Period"
                  items={[
                    { key: "recent", href: beatHref({ opp: o.id, team: t?.id, f }), label: "Last 2 years", active: period === "recent" },
                    { key: "all", href: beatHref({ opp: o.id, team: t?.id, f, period: "all" }), label: "All time", active: period === "all" },
                  ]}
                /></div>
              ) : undefined
            }
          >
            <Results results={v.results} />
          </Section>
        ) : null}
      </div>

      <details className="card mt-12 p-5 text-sm leading-relaxed print:hidden">
        <summary className="font-semibold">How this plan is made</summary>
        <div className="mt-3 max-w-3xl space-y-3 text-muted">
          <p>Every number is counted from past matches. None of it is a prediction, and it does not know who is injured, rested or newly picked.</p>
          <p>
            <strong className="text-fg">The side.</strong> Everyone who batted or bowled in at least two of the last {side.matches} matches. Their figures are from their whole careers in the format, so a weakness from years ago counts as much as a recent one; only “in 2 years” is recent.
          </p>
          <p>
            <strong className="text-fg">To be expected.</strong> We never put a whole side into one pot: a side that sends its best batters against spin would then look good against spin. Each player is compared with their own record first, and only the differences are added up.
          </p>
          <p>
            <strong className="text-fg">Clear gap or luck.</strong> A gap is called clear only when luck alone would open one like it less than 1 time in 10, and a longer list asks for a wider gap. A whole side has more balls behind it than one player, so its gaps can be clear when the single players&apos; are not.
          </p>
          <p>
            <Link href="/method#beat-a-team" className="link">More on the method</Link>
          </p>
        </div>
      </details>
    </div>
  );
}

async function meetings(side: SideRecord, ours: SideRecord, f: Fmt) {
  const batters = (s: SideRecord) => s.players.filter((p) => p.position !== null).sort((a, b) => a.position! - b.position! || b.recent.bat.runs - a.recent.bat.runs).slice(0, ROWS);
  const bowlers = (s: SideRecord) => s.players.filter(isBowler).sort((a, b) => b.recent.bowl.balls - a.recent.bowl.balls).slice(0, COLUMNS);
  const id = (p: { sourceId: string }) => p.sourceId;
  const [tb, ow, ob, tw] = [batters(side), bowlers(ours), batters(ours), bowlers(side)];
  const [a, b] = await Promise.all([getSideMeetings(tb.map(id), ow.map(id), side.formatKey), getSideMeetings(ob.map(id), tw.map(id), side.formatKey)]);
  return { theirs: meetingGrid(tb, ow, a, f), ours: meetingGrid(ob, tw, b, f) };
}

function Results({ results }: { results: SideView["results"] }): ReactNode {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3 print:grid-cols-3">
      {results.map((x) => (
        <div key={x.title} className="card h-fit p-4 sm:p-5 print:break-inside-avoid">
          <h3 className="sub-title">{x.title}</h3>
          <dl className="mt-4 space-y-3.5">
            {x.rows.map(({ key, label, r }) => {
              const n = decided(r);
              const enough = n >= 5 && r.winPct !== null;
              return (
                <div key={key}>
                  <dt className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium">{label}</span>
                    <span className={enough ? "score text-xl" : "text-sm text-muted"} aria-hidden="true">{enough ? pct(r.winPct) : "too few"}</span>
                  </dt>
                  <dd>
                    <span aria-hidden="true" className="mt-1.5 block h-2.5 rounded-r-[4px] bg-surface-2">
                      {enough ? <span className="wipe block h-full min-w-1 rounded-r-[4px]" style={{ width: `${r.winPct}%`, background: PLAIN }} /> : null}
                    </span>
                    <span className="mt-1 block text-xs text-muted">
                      won {r.won} of {n}{enough ? <span className="sr-only">, {pct(r.winPct)}</span> : null}{r.drawn ? `, ${r.drawn} drawn` : ""}
                    </span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      ))}
    </div>
  );
}
