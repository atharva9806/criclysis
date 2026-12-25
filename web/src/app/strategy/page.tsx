import Link from "next/link";
import type { CareerRow, PlayerDossier, PlayerHeader, SplitRow, TraitRow } from "@/lib/contract/db";
import type { FormatKey } from "@/lib/contract/pipeline";
import { plainClaim } from "@/lib/claims";
import { buildMatchupPlan, buildPlayerDossier, getDatasetMeta, getPlayerHeader, listPlayers, listTeams } from "@/lib/data";
import { fmtOfKey } from "@/lib/data/rows";
import { FORMAT_LABEL, formatKeyLabel, int, planUnavailable, plural, splitLabel, type LabelContext } from "@/lib/format";
import { displayName, possessive, shortName } from "@/lib/names";
import { fmtParam, qs, str, type SearchParams } from "@/lib/params";
import { bannerStats, mainSide, planSide } from "@/lib/plan";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "@/components/broadcast/Flag";
import { TeamBand } from "@/components/broadcast/TeamBand";
import { FormatTabs, MatchGrid, Muted, PageHeader, Section, Select, SplitTable } from "@/components/data";
import { PlayerPhoto } from "@/components/PlayerPhoto";
import PlayerPlan from "@/components/strategy/PlayerPlan";

function KeyPlayers({ title, f, players }: { title: string; f: string; players: { playerId: string; name: string; slug: string | null; stat: string; traits: TraitRow[] }[] }) {
  return (
    <div className="card p-5">
      <h3 className="sub-title">{title}</h3>
      {players.length ? (
        <ul className="mt-3 space-y-3 text-sm">
          {players.map((p) => (
            <li key={p.playerId}>
              {p.slug ? (
                <Link href={`/players/${p.slug}${qs({ f })}`} className="link-quiet font-medium">{p.name}</Link>
              ) : (
                <span className="font-medium">{p.name}</span>
              )}
              <span className="text-muted"> · {p.stat}</span>
              {p.traits.map((t) => (
                <p key={t.rank} className="mt-1 text-xs text-muted">{plainClaim(t, shortName(p.name))}</p>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">No player records for this team yet.</p>
      )}
    </div>
  );
}


export default async function StrategyPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const mode = str(sp.mode) === "team" ? "team" : "player";
  const fmt = fmtParam(sp.f);
  const meta = await getDatasetMeta();

  return (
    <div className="page">
      <PageHeader
        eyebrow="Strategy"
        title="Game plans from the record."
        // With a player chosen, the plan comes first; its own "How this plan is made" says the same.
        sub={mode === "player" && str(sp.p) ? undefined : "Every line below is something a player or team has actually done in past matches, with how many balls or matches it rests on. Nothing here is a prediction."}
      />
      <nav className="segmented" aria-label="Mode">
        <Link href="/strategy?mode=player" aria-current={mode === "player" ? "true" : undefined}>Plan for a player</Link>
        <Link href="/strategy?mode=team" aria-current={mode === "team" ? "true" : undefined}>Plan for a match</Link>
      </nav>
      {mode === "player" ? <PlayerMode p={str(sp.p)} fmt={fmt} meta={meta} /> : <TeamMode team={str(sp.team)} opp={str(sp.opp)} fmt={fmt} minMatches={meta?.thresholds.teamMinMatches ?? 5} />}
    </div>
  );
}

/** Who the plan is for: the photo, the name, the format switch and a line of career numbers, on the team's colours. */
function PlanBanner({ player, name, formatKey, careers, career, side }: { player: PlayerHeader; name: string; formatKey: FormatKey; careers: CareerRow[]; career: CareerRow | null; side: "batting" | "bowling" }) {
  const team = player.teams.join(", ") || player.country;
  const mark = teamMark(player.teams[0] ?? player.country ?? null);
  const f = fmtOfKey(formatKey);
  return (
    <div className="mt-8 overflow-hidden rounded-panel">
      <TeamBand mark={mark} label={`${name}, ${team ?? "team not recorded"}`}>
        <div className="flex items-start gap-4 sm:gap-7">
          <PlayerPhoto photo={player.photo} name={name} team={team} size="lg" tone="inherit" avatar={{ background: mark.deep, color: mark.on }} className="rise [&_img]:border-transparent" />
          <div className="min-w-0 flex-1">
            <p className="rise flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-sm font-bold uppercase tracking-[0.08em]">
              <Flag mark={mark} size="md" />
              <span>{team ?? "Team not recorded"}</span>
              <span aria-hidden="true">·</span>
              <span>{formatKeyLabel(formatKey)}</span>
            </p>
            <h2 className="rise rise-1 mt-2 font-display text-title text-balance break-words uppercase">{name}</h2>
            <p className="rise rise-2 mt-2 text-sm">
              <Link href={`/players/${player.slug}${qs({ f })}`} className="font-semibold underline underline-offset-4">
                Full profile <span aria-hidden="true">→</span>
              </Link>
            </p>
          </div>
        </div>
        <dl className="rise rise-2 mt-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-10">
          {bannerStats(career, side).map((x) => (
            <div key={x.label}>
              <dt className="font-display text-xs font-semibold uppercase tracking-[0.08em]">{x.label}</dt>
              <dd className="score mt-1 text-[2rem]">{x.value}</dd>
            </div>
          ))}
        </dl>
        {careers.length > 1 ? (
          <div className="rise rise-3 theme-dark mt-6">
            <FormatTabs formats={careers.map((c) => c.format)} active={f} href={(x) => `/strategy${qs({ mode: "player", p: player.slug, f: x })}`} label="Format of this plan" />
          </div>
        ) : null}
      </TeamBand>
    </div>
  );
}

async function PlayerMode({ p, fmt, meta }: { p?: string; fmt?: ReturnType<typeof fmtParam>; meta: Awaited<ReturnType<typeof getDatasetMeta>> }) {
  let slug = p;
  let suggestions: { slug: string; name: string; teams: string[] }[] = [];
  let dossier = slug ? await buildPlayerDossier(slug, fmt) : null;
  if (slug && !dossier) {
    const found = await listPlayers({ search: slug, pageSize: 8 });
    if (found.rows.length === 1) {
      slug = found.rows[0].slug;
      dossier = await buildPlayerDossier(slug, fmt);
    } else suggestions = found.rows;
  }

  return (
    <>
      <form method="get" action="/strategy" className="card mt-6 grid grid-cols-2 items-end gap-3 p-4 md:flex md:flex-wrap">
        <input type="hidden" name="mode" value="player" />
        <label className="field col-span-2 min-w-56 flex-1">
          Player
          <input name="p" defaultValue={dossier ? displayName(dossier.player.name, dossier.player.fullName) : (slug ?? "")} placeholder="Name, e.g. Virat Kohli" className="input" />
        </label>
        <Select name="f" label="Format" value={fmt} options={[["", "Main format"], ["test", "Test"], ["odi", "ODI"], ["t20i", "T20I"]]} />
        <button type="submit" className="btn-primary col-span-2 md:col-span-1">Show the plan</button>
      </form>

      {!slug ? (
        <div className="mt-6"><Muted>Pick a player to see where to attack them and where to be careful, based on their record.</Muted></div>
      ) : !dossier ? (
        <div className="mt-6">
          {suggestions.length ? (
            <div className="card p-5 text-sm">
              <p className="text-muted">Did you mean:</p>
              <ul className="mt-1 space-y-1">
                {suggestions.map((r) => (
                  <li key={r.slug}>
                    <Link className="link" href={`/strategy${qs({ mode: "player", p: r.slug, f: fmt })}`}>{r.name}</Link>{" "}
                    <span className="text-muted">{r.teams.join(", ")}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Muted>No player matches “{slug}”.</Muted>
          )}
        </div>
      ) : (
        <Plan dossier={dossier} meta={meta} />
      )}
    </>
  );
}

async function Plan({ dossier, meta }: { dossier: PlayerDossier; meta: Awaited<ReturnType<typeof getDatasetMeta>> }) {
  const { player, career } = dossier;
  const header = await getPlayerHeader(player.slug);
  const phases = meta?.phases[fmtOfKey(dossier.formatKey)] ?? [];
  const ctx: LabelContext = { bowlingTypes: meta?.bowlingTypes ?? {}, phases };
  const lab = (r: SplitRow) => splitLabel(r.dimension, r.subject, r.label, ctx);
  const name = shortName(player.name);
  const title = displayName(player.name, player.fullName);
  const order = phases.map((x) => x.key);
  const batting = planSide(dossier, "batting", name, lab, order);
  const bowling = planSide(dossier, "bowling", name, lab, order);
  const sides = [batting, bowling].filter((s) => s !== null);
  const start = mainSide(career, batting, bowling);
  const inFormat = `in ${formatKeyLabel(dossier.formatKey).replace(/^[MW]/, (c) => c.toLowerCase())}s`;
  const batEmpty = `Not enough balls yet: a record is shown once ${name} has faced ${meta?.thresholds.minBallsSplit ?? 60} balls.`;
  const bowlEmpty = `Not enough balls yet: a record is shown once ${name} has bowled ${meta?.thresholds.minBallsBowledSplit ?? 90} balls.`;
  const missing = !sides.length
    ? `${title} has not batted or bowled enough ${inFormat} for a plan yet.`
    : dossier.batting && !batting
      ? `${name} has not faced enough balls ${inFormat} for a batting plan.`
      : dossier.bowling && !bowling
        ? `${name} has not bowled enough ${inFormat} for a bowling plan.`
        : null;

  return (
    <>
      <PlanBanner player={player} name={title} formatKey={dossier.formatKey} careers={header?.careers ?? []} career={career} side={start} />
      {sides.length ? (
        <PlayerPlan
          key={`${player.slug}-${dossier.formatKey}`}
          sides={sides}
          start={start}
          name={name}
          fullTitle={title}
          tables={{
            batting: dossier.batting ? (
              <>
                <SplitTable rows={dossier.batting.byPhase} label={lab} caption={`${title} batting, by part of the innings`} subjectHeader="Part of the innings" empty={batEmpty} />
                <SplitTable rows={dossier.batting.vsType} label={lab} caption={`${title} batting, by type of bowling`} subjectHeader="Bowling type" empty={batEmpty} />
              </>
            ) : undefined,
            bowling: dossier.bowling ? (
              <>
                <SplitTable rows={dossier.bowling.byPhase} label={lab} caption={`${title} bowling, by part of the innings`} subjectHeader="Part of the innings" empty={bowlEmpty} />
                <SplitTable rows={dossier.bowling.byHand} label={lab} caption={`${title} bowling, by the batter's hand`} subjectHeader="Batter" empty={bowlEmpty} />
              </>
            ) : undefined,
          }}
        />
      ) : null}
      {missing ? <div className="mt-6"><Muted>{missing}</Muted></div> : null}
      {sides.length ? (
        <details className="card mt-12 p-5 text-sm leading-relaxed">
          <summary className="font-semibold">How this plan is made</summary>
          <div className="mt-3 max-w-3xl space-y-3 text-muted">
            <p>
              A situation is listed only when {name} does much better or much worse there than {possessive(name)} own overall figure, by more
              than most comparable players do, and with enough balls behind it. Every number comes from past matches. None of it is a
              prediction.
            </p>
            <p>
              “The plan in brief” leads with the strongest situation a captain can choose: the overs, or the type of bowler or batter. It leaves
              out any situation that cuts both ways, such as one where a batter scores faster but also gets out more.
            </p>
            <p>
              Runs per dismissal here counts only the times {name} got out while facing the ball, so it can differ a little from the batting
              average on the profile page. <Link href="/method" className="link">More on the method</Link>
            </p>
          </div>
        </details>
      ) : null}
    </>
  );
}

async function TeamMode({ team, opp, fmt, minMatches }: { team?: string; opp?: string; fmt?: ReturnType<typeof fmtParam>; minMatches: number }) {
  const teams = await listTeams();
  if (!teams.length) {
    return <div className="mt-6"><Muted>Team records are not in this build yet.</Muted></div>;
  }
  const f = fmt ?? "odi";
  // Say why there is no plan rather than fall back to another format.
  const unavailable = team && opp ? planUnavailable(teams.find((t) => t.id === team), teams.find((t) => t.id === opp), f) : null;
  const plan = team && opp && !unavailable ? await buildMatchupPlan(team, opp, f) : null;
  const options = teams.map((t) => [t.id, t.label] as [string, string]);

  return (
    <>
      <form method="get" action="/strategy" className="card mt-6 grid grid-cols-2 items-end gap-3 p-4 md:flex md:flex-wrap">
        <input type="hidden" name="mode" value="team" />
        <Select name="team" label="Team" value={team} options={[["", "Choose a team"], ...options]} />
        <Select name="opp" label="Opponent" value={opp} options={[["", "Choose an opponent"], ...options]} />
        <Select name="f" label="Format" value={f} options={[["test", "Test"], ["odi", "ODI"], ["t20i", "T20I"]]} />
        <button type="submit" className="btn-primary col-span-2 md:col-span-1">Show the plan</button>
      </form>
      {!team || !opp ? (
        <div className="mt-6"><Muted>Pick two teams, both men&apos;s or both women&apos;s, to see their record against each other and how the opponent usually plays.</Muted></div>
      ) : !plan ? (
        <div className="mt-6"><Muted>{unavailable ?? `No ${FORMAT_LABEL[f]} data for this pairing.`}</Muted></div>
      ) : (
        <>
          <Section title={`${plan.team.label} v ${plan.opponent.label}, ${formatKeyLabel(plan.formatKey)}`} sub={`A win percentage is shown once there are ${minMatches} matches with a result.`}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {plan.lines.map((g) => (
                <div key={g.heading} className="card p-5">
                  <h3 className="sub-title">{g.heading}</h3>
                  <ul className="mt-3 space-y-2 text-sm">
                    {g.items.map((l, i) => (
                      <li key={i}>
                        {l.text} <span className="text-xs text-muted">({l.sample})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Section>
          <Section title={`${plan.opponent.label}'s leading players`} sub="Each player's two biggest weaknesses in this format, where they have played enough for one to show.">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <KeyPlayers title="Batters" f={f} players={plan.opponentBatters.map((b) => ({ ...b, stat: `${int(b.runs)} runs in ${plural(b.innings, "innings", "innings")}` }))} />
              <KeyPlayers title="Bowlers" f={f} players={plan.opponentBowlers.map((b) => ({ ...b, stat: `${int(b.wickets)} wickets in ${plural(b.innings, "innings", "innings")}` }))} />
            </div>
          </Section>
          <Section title="Recent meetings">
            <MatchGrid matches={plan.recent} empty="These teams have not met in this format in the data." />
            <p className="mt-4 text-sm">
              <Link href={`/teams/${plan.team.id}/vs/${plan.opponent.id}${qs({ f })}`} className="link">Full head to head →</Link>
            </p>
          </Section>
        </>
      )}
    </>
  );
}
