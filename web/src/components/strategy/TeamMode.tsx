/** "Plan for a match" on /strategy: two teams, their records and the opponent's leading players. */
import Link from "next/link";
import type { TraitRow } from "@/lib/contract/db";
import { plainClaim } from "@/lib/claims";
import { buildMatchupPlan, listTeams } from "@/lib/data";
import { FORMAT_LABEL, formatKeyLabel, int, planUnavailable, plural } from "@/lib/format";
import { shortName } from "@/lib/names";
import { qs, type fmtParam } from "@/lib/params";
import { MatchGrid, Muted, Section, Select } from "@/components/data";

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

export async function TeamMode({ team, opp, fmt, minMatches }: { team?: string; opp?: string; fmt?: ReturnType<typeof fmtParam>; minMatches: number }) {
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
