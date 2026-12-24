import Link from "next/link";
import type { SplitRow, TraitRow } from "@/lib/contract/db";
import { plainClaim } from "@/lib/claims";
import { buildMatchupPlan, buildPlayerDossier, getDatasetMeta, listPlayers, listTeams } from "@/lib/data";
import { fmtOfKey } from "@/lib/data/rows";
import { FORMAT_LABEL, formatKeyLabel, int, planUnavailable, plural, splitLabel, type LabelContext } from "@/lib/format";
import { fmtParam, qs, str, type SearchParams } from "@/lib/params";
import { MatchGrid, Muted, PageHeader, Section, Select, SplitTable } from "@/components/data";

function Evidence({ title, claims, empty }: { title: string; claims: TraitRow[]; empty: string }) {
  return (
    <div className="card p-5">
      <h3 className="sub-title">{title}</h3>
      {claims.length ? (
        <ul className="mt-3 space-y-3 text-sm">
          {claims.map((c) => (
            <li key={`${c.kind}-${c.rank}`}>
              <p>{plainClaim(c)}</p>
              <p className="text-xs text-muted">
                Based on {plural(c.balls, "ball")} · {c.confidence} confidence
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">{empty}</p>
      )}
    </div>
  );
}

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
                <p key={t.rank} className="mt-1 text-xs text-muted">{plainClaim(t)}</p>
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
        sub="Every line below is something a player or team has actually done in past matches, with how many balls or matches it rests on. Nothing here is a prediction."
      />
      <nav className="segmented" aria-label="Mode">
        <Link href="/strategy?mode=player" aria-current={mode === "player" ? "true" : undefined}>Plan for a player</Link>
        <Link href="/strategy?mode=team" aria-current={mode === "team" ? "true" : undefined}>Plan for a match</Link>
      </nav>
      {mode === "player" ? <PlayerMode p={str(sp.p)} fmt={fmt} meta={meta} /> : <TeamMode team={str(sp.team)} opp={str(sp.opp)} fmt={fmt} minMatches={meta?.thresholds.teamMinMatches ?? 5} />}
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
  const f = dossier ? fmtOfKey(dossier.formatKey) : null;
  const ctx: LabelContext = { bowlingTypes: meta?.bowlingTypes ?? {}, phases: f ? (meta?.phases[f] ?? []) : [] };
  const lab = (r: SplitRow) => splitLabel(r.dimension, r.subject, r.label, ctx);
  const batEmpty = `Not enough balls yet: a record is shown once they have faced ${meta?.thresholds.minBallsSplit ?? 60} balls.`;
  const bowlEmpty = `Not enough balls yet: a record is shown once they have bowled ${meta?.thresholds.minBallsBowledSplit ?? 90} balls.`;

  return (
    <>
      <form method="get" action="/strategy" className="card mt-6 grid grid-cols-2 items-end gap-3 p-4 md:flex md:flex-wrap">
        <input type="hidden" name="mode" value="player" />
        <label className="field col-span-2 min-w-56 flex-1">
          Player
          <input name="p" defaultValue={slug ?? ""} placeholder="Name or profile id" className="input" />
        </label>
        <Select name="f" label="Format" value={fmt} options={[["", "Main format"], ["test", "Test"], ["odi", "ODI"], ["t20i", "T20I"]]} />
        <button type="submit" className="btn-primary col-span-2 md:col-span-1">Show the plan</button>
      </form>

      {!slug ? (
        <div className="mt-6"><Muted>Pick a player to see how to bowl to them and how to bat against them, based on their record.</Muted></div>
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
        <>
          <Section title={`${dossier.player.name}, ${formatKeyLabel(dossier.formatKey)}`} sub={<Link href={`/players/${dossier.player.slug}${qs({ f })}`} className="link">Full profile →</Link>}>
            <p className="mb-4 max-w-3xl text-sm text-muted">
              How to read this: a strength or weakness is a situation where the player does much better or much worse than their own
              normal, by more than most comparable players do. Each one needs enough balls behind it before it is shown.
            </p>
            {dossier.batting ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Evidence title="When they bat: where to attack them" claims={dossier.batting.attack} empty="No clear batting weakness in this format: none has enough balls behind it and a big enough difference." />
                <Evidence title="When they bat: what to avoid" claims={dossier.batting.avoid} empty="No clear batting strength in this format: none has enough balls behind it and a big enough difference." />
              </div>
            ) : null}
            {dossier.bowling ? (
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <Evidence title="When they bowl: where to score off them" claims={dossier.bowling.weaknesses} empty="No clear bowling weakness in this format: none has enough balls behind it and a big enough difference." />
                <Evidence title="When they bowl: where to be careful" claims={dossier.bowling.strengths} empty="No clear bowling strength in this format: none has enough balls behind it and a big enough difference." />
              </div>
            ) : null}
          </Section>
          {dossier.batting ? (
            <Section title="Their batting record against each type of bowling, and in each part of the innings">
              <div className="space-y-6">
                <SplitTable rows={dossier.batting.vsType} label={lab} subjectHeader="Bowling type" empty={batEmpty} />
                <SplitTable rows={dossier.batting.byPhase} label={lab} caption="Batting: phase" subjectHeader="Phase" empty={batEmpty} />
              </div>
            </Section>
          ) : null}
          {dossier.bowling ? (
            <Section title="Their bowling record against right- and left-handed batters, and in each part of the innings">
              <div className="space-y-6">
                <SplitTable rows={dossier.bowling.byHand} label={lab} subjectHeader="Batter" empty={bowlEmpty} />
                <SplitTable rows={dossier.bowling.byPhase} label={lab} caption="Bowling: phase" subjectHeader="Phase" empty={bowlEmpty} />
              </div>
            </Section>
          ) : null}
        </>
      )}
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
