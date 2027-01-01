import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { PlayerSort, RoleFilter } from "@/lib/contract/db";
import { formatKey, type Fmt, type Gender } from "@/lib/contract/pipeline";
import { getDatasetMeta, listPlayers, listTeams } from "@/lib/data";
import { formatKeyLabel, int, num, plural } from "@/lib/format";
import { fmtParam, genderParam, intParam, qs, roleParam, sortParam, str, type SearchParams } from "@/lib/params";
import { ColHead, FilterForm, GenderToggle, Muted, NoGenderData, PageHeader, Pagination, Select, TableWrap, genderHref } from "@/components/data";
import { TableSkeleton } from "@/components/Loading";
import { PhotoCredits, PlayerPhoto } from "@/components/PlayerPhoto";
import { PlayerSearch } from "@/components/PlayerSearch";
import { TeamFlag } from "@/components/broadcast/TeamMark";

export const metadata: Metadata = {
  title: "Players · Criclysis",
  description: "International cricketers, sorted by runs, wickets, averages and more, and filtered by format, team and role.",
};

const SORT_LABEL: Record<PlayerSort, string> = {
  runs: "Runs",
  wickets: "Wickets",
  batAvg: "Batting average",
  batSr: "Strike rate",
  bowlAvg: "Bowling average",
  econ: "Economy",
  catches: "Catches",
  stumpings: "Stumpings",
  dismissals: "Catches and stumpings",
  name: "Name",
};

type Query = { search?: string; gender: Gender; format?: Fmt; teamId?: string; role?: RoleFilter; sort: PlayerSort; page: number };

/** Keepers are listed by what only they do; everyone else by runs. */
const usualSort = (role?: RoleFilter): PlayerSort => (role === "wicketkeeper" ? "dismissals" : "runs");

function urlParams(q: Query) {
  return { q: q.search, gender: q.gender === "female" ? "women" : undefined, format: q.format, team: q.teamId, role: q.role, sort: q.sort === usualSort(q.role) ? undefined : q.sort };
}

async function Results({ q }: { q: Query }) {
  const result = await listPlayers(q);
  const { sort } = result;
  const bold = (s: PlayerSort) => (sort === s ? "font-semibold" : "");
  const keepers = q.role === "wicketkeeper" && result.fielding;
  const scope = q.format ? formatKeyLabel(formatKey(q.format, q.gender)) : `${q.gender === "female" ? "Women's" : "Men's"} Tests, ODIs and T20Is combined`;
  const filtered = Boolean(q.search || q.teamId || q.role || q.format);
  const narrowed = Boolean(q.teamId || q.role || q.format || result.minBalls);

  if (!result.total && !filtered) return <NoGenderData gender={q.gender} what="players" menHref="/players" />;
  return (
    <>
      <p className="mb-3 text-sm text-muted" role="status">
        {plural(result.total, "player")} · {scope}
        {result.minBalls ? ` · ranked by ${SORT_LABEL[sort].toLowerCase()} among players with at least ${int(result.minBalls)} balls` : ""}
      </p>
      {q.role === "wicketkeeper" ? (
        <p className="mb-3 max-w-3xl text-sm text-muted">
          {keepers
            ? "Catches may include some taken in the field: the data does not say who kept wicket in a match. "
            : "Catches and stumpings are not in the data yet. They come with the next refresh. "}
          <Link href="/method#fielding" className="link">
            How this is counted
          </Link>
        </p>
      ) : null}
      {result.loose && result.rows.length ? (
        // The player asked for may be on the other gender's list, or left out by a filter.
        <p className="mb-3 text-sm font-semibold">
          No {q.gender === "female" ? "women's" : "men's"} player{narrowed ? " with these filters" : ""} is called “{q.search}”. Showing the closest names:
        </p>
      ) : null}
      {result.rows.length ? (
        <TableWrap caption={`Players, ${scope}, sorted by ${SORT_LABEL[sort].toLowerCase()}`} className="[&_td]:align-middle">
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col" className="num">Mat</th>
              <th scope="col" className="num">Inns</th>
              <th scope="col" className="num">Runs</th>
              <th scope="col" className="num">Avg</th>
              <th scope="col" className="num">SR</th>
              <th scope="col" className="num">100s</th>
              <th scope="col" className="num">HS</th>
              {keepers ? (
                <>
                  <ColHead abbr="Ct+St" term="Catches and stumpings" />
                  <ColHead abbr="Ct" term="Catches" />
                  <ColHead abbr="St" term="Stumpings" />
                  <ColHead abbr="Field inns" term="Innings in the field" help="in our ball-by-ball matches" />
                  <ColHead abbr="Per inns" term="Catches and stumpings per innings in the field" help="in our ball-by-ball matches" />
                </>
              ) : (
                <>
                  <th scope="col" className="num">Wkts</th>
                  <th scope="col" className="num">Bowl avg</th>
                  <th scope="col" className="num">Econ</th>
                  {result.fielding ? <ColHead abbr="Ct" term="Catches" /> : null}
                  {result.fielding && (sort === "stumpings" || sort === "dismissals") ? <ColHead abbr="St" term="Stumpings" /> : null}
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((r) => (
              <tr key={r.slug}>
                <th scope="row">
                  <div className="flex items-center gap-2.5 sm:gap-3">
                    <PlayerPhoto photo={r.photo} name={r.name} team={r.teams[0] ?? r.country} size="xs" credit="list" />
                    <div className="min-w-0">
                      <Link href={`/players/${r.slug}${qs({ f: q.format })}`} className="link-quiet font-semibold leading-tight">
                        {r.name}
                      </Link>
                      <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs font-normal text-muted">
                        {r.teams[0] ?? r.country ? <TeamFlag name={(r.teams[0] ?? r.country)!} size="xs" /> : null}
                        <span className="truncate">
                          {r.teams.join(", ") || r.country}
                          {r.role ? <span className="max-sm:hidden">{` · ${r.role}`}</span> : null}
                        </span>
                      </span>
                    </div>
                  </div>
                </th>
                <td className="num">
                  {int(r.matches)}
                  {r.fullRecord ? "\u2020" : ""}
                </td>
                <td className="num">{int(r.batInnings)}</td>
                <td className={`num ${bold("runs")}`}>{int(r.runs)}</td>
                <td className={`num ${bold("batAvg")}`}>{num(r.batAvg)}</td>
                <td className={`num ${bold("batSr")}`}>{num(r.batSr)}</td>
                <td className="num">{int(r.hundreds)}</td>
                <td className="num">{int(r.highest)}</td>
                {keepers ? (
                  <>
                    <td className={`num ${bold("dismissals")}`}>{int(r.dismissals)}</td>
                    <td className={`num ${bold("catches")}`}>{int(r.catches)}</td>
                    <td className={`num ${bold("stumpings")}`}>{int(r.stumpings)}</td>
                    <td className="num">{int(r.fieldInnings)}</td>
                    <td className="num">{num(r.dismissalsPerInnings)}</td>
                  </>
                ) : (
                  <>
                    <td className={`num ${bold("wickets")}`}>{int(r.wickets)}</td>
                    <td className={`num ${bold("bowlAvg")}`}>{num(r.bowlAvg)}</td>
                    <td className={`num ${bold("econ")}`}>{num(r.econ)}</td>
                    {result.fielding ? <td className={`num ${bold("catches")}`}>{int(r.catches)}</td> : null}
                    {result.fielding && (sort === "stumpings" || sort === "dismissals") ? <td className={`num ${bold("stumpings")}`}>{int(r.stumpings)}</td> : null}
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      ) : (
        <Muted>{result.total ? `Page ${result.page} is past the end of this list; the link below goes back.` : "No players match these filters."}</Muted>
      )}
      <PhotoCredits people={result.rows} className="mt-3" />
      <Pagination page={result.page} pageSize={result.pageSize} total={result.total} href={(p) => `/players${qs({ ...urlParams(q), page: p })}`} />
    </>
  );
}

export default async function PlayersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const role = roleParam(sp.role);
  const q: Query = {
    search: str(sp.q),
    gender: genderParam(sp.gender) ?? "male",
    format: fmtParam(sp.format),
    teamId: str(sp.team),
    role,
    sort: sortParam(sp.sort) ?? usualSort(role),
    page: intParam(sp.page) ?? 1,
  };
  const [teams, meta] = await Promise.all([listTeams(q.gender), getDatasetMeta()]);
  const t = meta?.thresholds;
  const params = urlParams(q);

  return (
    <div className="page">
      <PageHeader
        title={`Every ${q.gender === "female" ? "women's" : "men's"} international ${q.role === "wicketkeeper" ? "wicketkeeper" : "cricketer"} in the data`}
        sub={`Career totals are the full record: from Wikipedia where Cricsheet's ball-by-ball data does not have every match (marked \u2020, and credited on each profile). Innings, strike rate and rates per innings always come from ball-by-ball data. Rate sorts list players from ${int(t?.minBallsCohort ?? 600)} balls faced or ${int(t?.minBallsBowledCohort ?? 900)} bowled.`}
        actions={<GenderToggle gender={q.gender} href={(g) => genderHref("/players", g, { q: q.search })} />}
      />

      <FilterForm action="/players" label="Filter players">
        {q.gender === "female" ? <input type="hidden" name="gender" value="women" /> : null}
        <label className="field col-span-2 md:min-w-56 md:flex-1">
          Name
          <PlayerSearch key={q.search ?? ""} name="q" defaultValue={q.search ?? ""} href={`/players/{slug}${qs({ f: q.format })}`} />
        </label>
        <Select name="format" label="Format" value={q.format} options={[["", "All formats"], ["test", "Test"], ["odi", "ODI"], ["t20i", "T20I"]]} />
        <Select
          name="role"
          label="Role"
          value={q.role}
          options={[["", "All roles"], ["batter", "Batters"], ["bowler", "Bowlers"], ["allrounder", "All-rounders"], ["wicketkeeper", "Wicketkeepers"]]}
        />
        {teams.length ? <Select name="team" label="Team" value={q.teamId} options={[["", "All teams"], ...teams.map((t) => [t.id, t.label] as [string, string])]} /> : null}
        <Select name="sort" label="Sort by" value={q.sort === usualSort(q.role) ? "" : q.sort} options={[["", "Usual order"], ...(Object.entries(SORT_LABEL) as [string, string][])]} />
      </FilterForm>

      <div className="mt-6">
        <Suspense key={JSON.stringify(params) + q.page} fallback={<TableSkeleton label="Loading players" rows={12} cols={8} />}>
          <Results q={q} />
        </Suspense>
      </div>
    </div>
  );
}
