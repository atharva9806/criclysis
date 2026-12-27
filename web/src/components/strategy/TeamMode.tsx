/** "Plan for a match" on /strategy: two sides' records drawn against each other, for the last two years or all time. */
import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import type { MatchupPlan, PlanPeriod } from "@/lib/contract/db";
import type { Fmt } from "@/lib/contract/pipeline";
import { buildMatchupPlan, listTeams, type getDatasetMeta } from "@/lib/data";
import { fmtOfKey } from "@/lib/data/rows";
import { FORMAT_LABEL, formatKeyLabel, planUnavailable } from "@/lib/format";
import { possessive } from "@/lib/names";
import { qs } from "@/lib/params";
import { teamVars } from "@/lib/teams/colors";
import { pairMarks } from "@/lib/teams/flags";
import { assistSituations, batterLines, bowlerLines, findings, orderSituations, phasePairs, placeSituations, readable, RULES, scoringSituations, thinPeriod, typeBattle, weakSpots, windowLabel, type Situation } from "@/lib/teamplan";
import { MatchGrid, Muted, Section, Select } from "@/components/data";
import { CardGridSkeleton, SectionSkeleton } from "@/components/Loading";
import { Term } from "@/components/Term";
import { EmptyState } from "@/components/ui";
import { Brief } from "./team/Brief";
import { HeadToHead } from "./team/HeadToHead";
import KeyPlayers from "./team/KeyPlayers";
import { MatchupBanner } from "./team/MatchupBanner";
import { SideKey, Tables } from "./team/parts";
import PhaseBattle, { type PhaseView } from "./team/PhaseBattle";
import { FirstInningsCard, hasFirstInnings, hasTosses, TossCard, WinCard } from "./team/Situations";
import { BATTER_HEADS, BOWLER_HEADS, PhaseTable, RecordTable, TypeTable } from "./team/tables";
import TypeBattle, { type TypeView } from "./team/TypeBattle";
import type { PlanSide } from "./team/types";
import { WeakSpots } from "./team/WeakSpots";

/** One card stays readable, two or three share the row. */
const cardGrid = (cards: number) => `grid grid-cols-1 gap-4 ${cards > 1 ? "md:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none" : "max-w-2xl"}`;

type Meta = Awaited<ReturnType<typeof getDatasetMeta>>;
const FMTS: Fmt[] = ["test", "odi", "t20i"];

export async function TeamMode({ team, opp, fmt, period, meta }: { team?: string; opp?: string; fmt?: Fmt; period: PlanPeriod; meta: Meta }) {
  const teams = await listTeams();
  if (!teams.length) {
    return <div className="mt-6"><Muted>Team records are not in this build yet.</Muted></div>;
  }
  const f = fmt ?? "odi";
  const [a, b] = [teams.find((t) => t.id === team), teams.find((t) => t.id === opp)];
  // Say why there is no plan rather than fall back to another format.
  const unavailable = team && opp ? planUnavailable(a, b, f) : null;
  const options = teams.map((t) => [t.id, t.label] as [string, string]);

  return (
    <>
      <form method="get" action="/strategy" className="card mt-6 grid grid-cols-2 items-end gap-3 p-4 md:flex md:flex-wrap">
        <input type="hidden" name="mode" value="team" />
        {period === "all" ? <input type="hidden" name="period" value="all" /> : null}
        <Select name="team" label="Team" value={team} options={[["", "Choose a team"], ...options]} />
        <Select name="opp" label="Opponent" value={opp} options={[["", "Choose an opponent"], ...options]} />
        <Select name="f" label="Format" value={f} options={[["test", "Test"], ["odi", "ODI"], ["t20i", "T20I"]]} />
        <button type="submit" className="btn-primary">Show the plan</button>
      </form>
      {!team || !opp ? (
        <div className="mt-6"><Muted>Pick two teams, both men&apos;s or both women&apos;s, to see where one can hurt the other: phase by phase, against each type of bowling, and player by player.</Muted></div>
      ) : unavailable || !a || !b ? (
        <div className="mt-6"><Muted>{unavailable ?? `No ${FORMAT_LABEL[f]} data for this pairing.`}</Muted></div>
      ) : (
        <Suspense
          fallback={
            <div className="mt-8 space-y-10">
              <SectionSkeleton label={`Loading the plan for ${a.label} v ${b.label}`} height="h-56" />
              <CardGridSkeleton label="Loading the plan in brief" count={3} height="h-72" />
              <SectionSkeleton label="Loading the charts" height="h-72" />
            </div>
          }
        >
          <Plan team={team} opp={opp} f={f} period={period} meta={meta} formats={FMTS.filter((x) => a.formats[x] && b.formats[x])} />
        </Suspense>
      )}
    </>
  );
}

async function Plan({ team, opp, f, period, meta, formats }: { team: string; opp: string; f: Fmt; period: PlanPeriod; meta: Meta; formats: Fmt[] }) {
  const plan = await buildMatchupPlan(team, opp, f, period);
  if (!plan) return <div className="mt-6"><Muted>No {FORMAT_LABEL[f]} data for this pairing.</Muted></div>;

  const min = {
    minBallsSplit: meta?.thresholds.minBallsSplit ?? 60,
    minBallsBowledClaim: meta?.thresholds.minBallsBowledClaim ?? 240,
    teamMinMatches: meta?.thresholds.teamMinMatches ?? 5,
    venueMinInnings: meta?.thresholds.venueMinInnings ?? 3,
  };
  const typeLabel = (k: string) => meta?.bowlingTypes[k]?.label ?? k.toUpperCase();
  const word = FORMAT_LABEL[fmtOfKey(plan.formatKey)];
  const { team: T, opponent: O } = plan;

  const byName = pairMarks(T.name, O.name);
  const marks = [byName[T.name], byName[O.name]] as const;
  // Two sides without colours of their own would both be slate, so they take the chart palette's pink and yellow.
  const plain = marks.every((m) => !m.known);
  const side = (s: MatchupPlan["team"], i: 0 | 1): PlanSide => {
    const { name, code, primary, on, flagSrc } = marks[i];
    return { id: s.id, name: s.name, code, mark: { name, code, primary, on, flagSrc }, color: plain ? `var(--chart-${i ? 5 : 4})` : `var(--${i ? "opp" : "team"}-line)` };
  };
  const [t, o] = [side(T, 0), side(O, 1)];
  const sides: [PlanSide, PlanSide] = [t, o];
  const vars = { ...teamVars(marks[0], "team"), ...teamVars(marks[1], "opp") } as CSSProperties;

  const href = (x: { f?: Fmt; period?: PlanPeriod; swap?: boolean }) =>
    `/strategy${qs({ mode: "team", team: x.swap ? opp : team, opp: x.swap ? team : opp, f: x.f ?? f, period: (x.period ?? period) === "all" ? "all" : undefined })}`;

  const own = findings(plan, min, typeLabel);
  // Two years can be too short for anything to stand out; the longer record may still say something, marked as such.
  const longer = own.length || plan.period === "all" ? null : await buildMatchupPlan(team, opp, f, "all");
  const older = longer ? findings(longer, min, typeLabel, plan) : [];
  const thin = thinPeriod(plan, min.teamMinMatches, `${word}s`);

  // A comparison needs both sides; when one has not played in the period, the notice above offers all time instead.
  const both = T.figures !== null && O.figures !== null;
  const phases = both ? (meta?.phases[f] ?? []) : [];
  const phaseView = (bat: MatchupPlan["team"], bowl: MatchupPlan["team"], x: PlanSide, y: PlanSide): PhaseView => {
    const rows = phasePairs(bat, bowl, phases, min.minBallsSplit);
    return { bat: x, bowl: y, rows, table: <PhaseTable bat={x} bowl={y} rows={rows} /> };
  };
  const phaseViews = [phaseView(T, O, t, o), phaseView(O, T, o, t)].filter((v) => v.rows.some((r) => r.bat && r.bowl));

  const typeView = (bat: MatchupPlan["team"], bowl: MatchupPlan["team"], x: PlanSide, y: PlanSide): TypeView[] => {
    const battle = both ? typeBattle(bat, bowl, plan.people, min.minBallsSplit, typeLabel) : null;
    return battle ? [{ bat: x, bowl: y, battle, table: <TypeTable bat={x} bowl={y} battle={battle} /> }] : [];
  };
  const typeViews = [...typeView(T, O, t, o), ...typeView(O, T, o, t)];

  const shown = (rows: Situation[]) => (both && readable(rows, min.teamMinMatches) ? rows : []);
  const order = shown(orderSituations(plan));
  const toss = both && hasTosses(plan, min.teamMinMatches);
  const firstInnings = both && hasFirstInnings(plan, min.venueMinInnings);
  const orderCards = [order.length > 0, toss, firstInnings].filter(Boolean).length;
  const places = shown(placeSituations(plan));
  const assist = shown(assistSituations(plan));
  const scoring = shown(scoringSituations(plan));
  const groundCards = [places, assist, scoring].filter((x) => x.length).length;
  // Weaknesses come from whole careers, so in either period they are shown for the players of the last two years.
  const current = plan.period === "all" && plan.hasRecent ? await buildMatchupPlan(team, opp, f, "recent") : plan;
  const active = current?.opponent.figures ? current : plan;
  const spots = weakSpots(active, 6);
  const views = [
    { side: t, batters: batterLines(T.figures?.topBatters ?? [], 8), bowlers: bowlerLines(T.figures?.topBowlers ?? [], 8, plan.people, typeLabel) },
    { side: o, batters: batterLines(O.figures?.topBatters ?? [], 8), bowlers: bowlerLines(O.figures?.topBowlers ?? [], 8, plan.people, typeLabel) },
  ].filter((v) => v.batters.length || v.bowlers.length);

  const when = plan.period === "recent" ? (plan.window ? windowLabel(plan.window.months) : "Last 2 years") : "All time";
  const allTime = (
    <Link href={href({ period: "all" })} scroll={false} className="btn-secondary">
      Show all-time figures
    </Link>
  );
  const key = <SideKey sides={sides} />;
  const jump = [
    { id: "h2h", label: "Head to head", on: true },
    { id: "phases", label: "Phases", on: phaseViews.length > 0 },
    { id: "types", label: "Bowling types", on: typeViews.length > 0 },
    { id: "order", label: f === "test" ? "Bat first or second" : "Bat first or chase", on: orderCards > 0 },
    { id: "grounds", label: "Grounds", on: groundCards > 0 },
    { id: "players", label: "Key players", on: views.length > 0 },
    { id: "meetings", label: "Recent meetings", on: true },
  ].filter((x) => x.on);

  return (
    <div style={vars}>
      <MatchupBanner plan={plan} marks={[marks[0], marks[1]]} formats={formats} minMatches={min.teamMinMatches} href={href} />

      {thin ? (
        <div className="card mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 text-sm sm:p-5">
          <p className="min-w-0 max-w-2xl flex-1 basis-64 leading-relaxed">
            <span className="font-semibold">Not much to go on.</span> {thin}
          </p>
          {allTime}
        </div>
      ) : null}

      <div className="mt-10">
        <Section id="brief" title="The plan in brief" sub={`Where ${T.name} can gain most from ${O.name}. ${older.length ? "All time" : when}, against every opponent.`}>
          {own.length ? (
            <Brief findings={own} />
          ) : older.length ? (
            <>
              <div className="mb-4">
                <Muted>
                  {thin ? "There is too little from the last 2 years to lead a plan." : "No gap in the last 2 years is both big enough and backed by enough matches to lead a plan."} <strong className="font-semibold text-fg">{older.length > 1 ? "These come" : "This comes"} from every {word} in the data.</strong>
                  {both ? " Any that the last 2 years contradict are left out." : ""}
                </Muted>
              </div>
              <Brief findings={older} />
            </>
          ) : (
            <EmptyState title="Nothing stands out">
              No gap between {T.name} and {O.name} is both big enough and backed by enough matches to lead a plan. The comparisons below still show both records.
            </EmptyState>
          )}
          <nav aria-label="Sections of this plan" className="mt-5 flex flex-wrap gap-2">
            {jump.map((x) => (
              <a key={x.id} href={`#${x.id}`} className="chip min-h-10 hover:border-fg/60">{x.label}</a>
            ))}
          </nav>
        </Section>

        <p className="mt-6 text-sm">
          <Link href={`/strategy${qs({ mode: "beat", opp, team, f })}`} className="link inline-flex min-h-10 items-center font-semibold">Beat {O.name}: every batter and bowler, one by one&nbsp;→</Link>
        </p>

        <Section id="h2h" title="Head to head">
          <HeadToHead plan={plan} sides={sides} minMatches={min.teamMinMatches} />
        </Section>

        {phaseViews.length ? (
          <Section
            id="phases"
            title="The phase battle"
            sub={
              f === "test" ? (
                <>One side&apos;s batting beside the other&apos;s bowling, with the <Term id="newBall">new ball</Term>, the <Term id="oldBall">old ball</Term> and the <Term id="secondNewBall">second new ball</Term>.</>
              ) : (
                <>One side&apos;s batting beside the other&apos;s bowling, in the <Term id="powerplay">powerplay</Term>, the <Term id="middleOvers">middle overs</Term> and the <Term id="deathOvers">death overs</Term>.</>
              )
            }
          >
            <PhaseBattle key={`${T.id}-${O.id}-${f}`} views={phaseViews} />
          </Section>
        ) : null}

        {typeViews.length ? (
          <Section id="types" title="Against each bowling type" sub="How one side bats against each type, beside how much of it the other side bowls. Tap a type for the figures and the bowlers.">
            {/* Opens on the opponent's batting: what do we bowl at them? */}
            <TypeBattle key={`${T.id}-${O.id}-${f}`} views={typeViews} start={typeViews.length - 1} />
          </Section>
        ) : null}

        {orderCards ? (
          <Section id="order" title={f === "test" ? "Bat first or second" : "Bat first or chase"} sub={<><Term id="winPct" /> is shown from {min.teamMinMatches} matches with a result.</>} actions={key}>
            <div className={cardGrid(orderCards)}>
              {order.length ? <WinCard title="Matches won" rows={order} sides={sides} minMatches={min.teamMinMatches} /> : null}
              {toss ? <TossCard plan={plan} sides={sides} minMatches={min.teamMinMatches} /> : null}
              {firstInnings ? <FirstInningsCard plan={plan} sides={sides} minInnings={min.venueMinInnings} /> : null}
            </div>
            {order.length ? (
              <Tables>
                <RecordTable caption="Record batting first and second" rows={order} sides={sides} minMatches={min.teamMinMatches} />
              </Tables>
            ) : null}
          </Section>
        ) : null}

        {groundCards ? (
          <Section
            id="grounds"
            title="Where they win"
            sub={
              assist.length || scoring.length ? (
                <>
                  Matches won at each kind of ground. Kinds are worked out from results there, not from pitch reports: <Link href="/method#grounds" className="link">how grounds are rated</Link>.
                </>
              ) : (
                "Matches won at home, away and on neutral grounds."
              )
            }
            actions={key}
          >
            <div className={cardGrid(groundCards)}>
              {places.length ? <WinCard title="Home or away" rows={places} sides={sides} minMatches={min.teamMinMatches} /> : null}
              {assist.length ? <WinCard title="Pace or spin" rows={assist} sides={sides} minMatches={min.teamMinMatches} /> : null}
              {scoring.length ? <WinCard title="High or low scoring" rows={scoring} sides={sides} minMatches={min.teamMinMatches} /> : null}
            </div>
            <Tables>
              <RecordTable caption="Record by kind of ground" rows={[...places, ...assist, ...scoring]} sides={sides} minMatches={min.teamMinMatches} />
            </Tables>
          </Section>
        ) : null}

        {views.length ? (
          <Section id="players" title="Key players" sub={`The eight leading run-scorers and wicket-takers of each side. ${when}. Only matches with ball-by-ball data are counted. Tap a name for that player's plan.`}>
            <KeyPlayers
              key={`${T.id}-${O.id}-${f}-${plan.period}`}
              views={views}
              f={f}
              start={views.length - 1}
              batterHeads={BATTER_HEADS}
              bowlerHeads={BOWLER_HEADS}
            />
            {spots.batters.length || spots.bowlers.length ? (
              <div className="mt-10">
                <h3 className="font-display text-xl font-bold uppercase tracking-[0.02em]">Where {possessive(O.name)} players are weakest</h3>
                <p className="mb-4 mt-1 max-w-3xl text-sm leading-relaxed text-muted">
                  The most unusual weakness of each leading player{active.period === "recent" ? " of the last 2 years" : ""}, from all their {formatKeyLabel(plan.formatKey).replace(/^[MW]/, (c) => c.toLowerCase())}s in the data. The big figure is the change from their own overall record.
                </p>
                <WeakSpots spots={spots} f={f} team={T.name} />
              </div>
            ) : null}
          </Section>
        ) : null}

        <Section id="meetings" title="Recent meetings">
          {/* Three on a phone, where each takes most of a screen; the link has them all. */}
          <div className="max-sm:[&_li:nth-child(n+4)]:hidden">
            <MatchGrid matches={plan.meetings} empty="These teams have not met in this format in the data." />
          </div>
          <p className="mt-4 text-sm">
            <Link href={`/teams/${T.id}/vs/${O.id}${qs({ f })}`} className="link inline-flex min-h-10 items-center">Full head to head →</Link>
          </p>
        </Section>

        <details className="card mt-12 p-5 text-sm leading-relaxed">
          <summary className="font-semibold">How this plan is made</summary>
          <div className="mt-3 max-w-3xl space-y-3 text-muted">
            <p>
              Every number is a count or a rate from past matches, against all opponents unless the page says otherwise. None of it is a prediction, and there are no win
              probabilities here.
            </p>
            <p>
              “The plan in brief” looks for five things: overs where {O.name} concede runs faster than {T.name} do, overs where {O.name} lose wickets more often than{" "}
              {T.name} do, the bowling type {O.name} average least against (if {T.name} bowl it for at least {RULES.minTypeShare}% of their balls), batting first or {f === "test" ? "second" : "chasing"} when both records point
              the same way by {RULES.minOrderEach} points or more, and the kind of ground where {T.name} improve more than {O.name}.
            </p>
            <p>
              Each needs {Math.max(RULES.minBalls, min.minBallsBowledClaim)} balls and {RULES.minWickets} wickets, or {min.teamMinMatches} matches with a result, on both sides. The gap must be at least {RULES.minGap.score}% for run rates, {RULES.minGap.wickets}% for wickets and
              averages, or {RULES.minGap.order} points for win percentages, and at least {RULES.minClarity} times its margin of error. The clearest one with the bat, with the ball and for the match is
              shown; “high confidence” means three times the margin of error, “medium” twice. A low-confidence gap can still be chance.
            </p>
            <p>
              When the last 2 years give nothing, the plan looks at every match in the data instead and says so. It then leaves out anything the last 2 years contradict. <Link href="/method" className="link">More on the method</Link>
            </p>
          </div>
        </details>
      </div>
    </div>
  );
}
