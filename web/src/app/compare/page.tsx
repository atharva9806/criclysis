import Link from "next/link";
import { withFullRecord, type FullCareerRow } from "@/lib/career";
import type { CareerRow, PlayerListRow, PlayerSummary } from "@/lib/contract/db";
import { formatKey, type Fmt } from "@/lib/contract/pipeline";
import { getLeaders, getPlayerSummary, listPlayers } from "@/lib/data";
import { FORMAT_LABEL, formatKeyLabel, genderWord, int, num } from "@/lib/format";
import { fmtParam, qs, str, type SearchParams } from "@/lib/params";
import { Muted, PageHeader, Section, Select, TableWrap } from "@/components/data";
import { ChartFrame, PercentileRadar } from "@/components/charts/Charts";
import { PlayerPhoto } from "@/components/PlayerPhoto";
import { TeamFlag } from "@/components/broadcast/TeamMark";

type Side = { query: string | undefined; summary: PlayerSummary | null; suggestions: PlayerListRow[] };

/** Resolve a URL value that is either a player slug or a name to search for. */
async function resolve(value: string | undefined, fmt: Fmt | undefined): Promise<Side> {
  if (!value) return { query: value, summary: null, suggestions: [] };
  const summary = await getPlayerSummary(value, fmt);
  if (summary) return { query: value, summary, suggestions: [] };
  const found = await listPlayers({ search: value, sort: "runs", pageSize: 8 });
  if (found.rows.length === 1) return { query: value, summary: await getPlayerSummary(found.rows[0].slug, fmt), suggestions: [] };
  return { query: value, summary: null, suggestions: found.rows };
}

type Field = { [K in keyof CareerRow]: CareerRow[K] extends number | null ? K : never }[keyof CareerRow];
const ROWS: { label: string; key: Field; digits?: number; lowerIsBetter?: boolean }[] = [
  { label: "Matches", key: "matches" },
  { label: "Batting innings", key: "batInnings" },
  { label: "Runs", key: "runs" },
  { label: "Batting average", key: "batAvg", digits: 2 },
  { label: "Strike rate", key: "batSr", digits: 2 },
  { label: "Hundreds", key: "hundreds" },
  { label: "Fifties", key: "fifties" },
  { label: "Balls bowled", key: "bowlBalls" },
  { label: "Wickets", key: "wickets" },
  { label: "Bowling average", key: "bowlAvg", digits: 2, lowerIsBetter: true },
  { label: "Economy rate", key: "bowlEcon", digits: 2, lowerIsBetter: true },
  { label: "Bowling strike rate", key: "bowlSr", digits: 1, lowerIsBetter: true },
];

/** The career in one format as the profile shows it. */
const careerIn = (s: Side, fmt: Fmt): FullCareerRow | null =>
  s.summary ? (withFullRecord(s.summary.careers, s.summary.player.record, s.summary.player.gender).find((c) => c.format === fmt) ?? null) : null;

export default async function ComparePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const fmt = fmtParam(sp.f) ?? "odi";
  let a = str(sp.a);
  let b = str(sp.b);
  if (!a && !b) {
    // A starting pair: the two leading run scorers in men's ODIs in this build.
    const top = await getLeaders(formatKey(fmt, "male"), "runs", 2);
    a = top[0]?.slug;
    b = top[1]?.slug;
  }
  const [A, B] = await Promise.all([resolve(a, fmt), resolve(b, fmt)]);
  const ca = careerIn(A, fmt);
  const cb = careerIn(B, fmt);
  const marked = [ca, cb].some((c) => c?.partial?.size);
  const both = A.summary && B.summary;
  // Profiles only line up when both are for the chosen format (a summary falls back to the player's main format).
  const inFmt = (s: Side) => s.summary?.formatKey?.startsWith(`${fmt}-`) ?? false;
  const axes = both && inFmt(A) && inFmt(B) ? A.summary!.profile.filter((x) => B.summary!.profile.some((y) => y.axis === x.axis)) : [];

  const sideForm = (s: Side, name: "a" | "b") => (
    <div className="card flex-1 p-5">
      <label className="field">
        Player {name.toUpperCase()}
        <input name={name} defaultValue={s.summary?.player.slug ?? s.query ?? ""} placeholder="Name or profile id" className="input" />
      </label>
      {s.summary ? (
        <div className="mt-4 flex items-start gap-4">
          <PlayerPhoto photo={s.summary.player.photo} name={s.summary.player.name} team={s.summary.player.teams[0] ?? s.summary.player.country} size="md" credit="compact" />
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-[0.06em] text-muted">
              <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: name === "a" ? "var(--chart-1)" : "var(--chart-2)" }} />
              Player {name.toUpperCase()}
            </p>
            <Link href={`/players/${s.summary.player.slug}${qs({ f: fmt })}`} className="link-quiet mt-1 block font-display text-2xl font-bold uppercase leading-tight">
              {s.summary.player.name}
            </Link>
            <p className="mt-1 flex items-center gap-2 text-sm text-muted">
              {s.summary.player.teams[0] ?? s.summary.player.country ? <TeamFlag name={(s.summary.player.teams[0] ?? s.summary.player.country)!} size="xs" /> : null}
              {genderWord(s.summary.player.gender)} · {s.summary.player.teams.join(", ") || s.summary.player.country}
            </p>
          </div>
        </div>
      ) : s.query ? (
        <div className="mt-4 text-sm">
          {s.suggestions.length ? (
            <>
              <p className="text-muted">Did you mean:</p>
              <ul className="mt-1 space-y-1">
                {s.suggestions.map((r) => (
                  <li key={r.slug}>
                    <Link className="link" href={`/compare${qs({ a: name === "a" ? r.slug : a, b: name === "b" ? r.slug : b, f: fmt })}`}>
                      {r.name}
                    </Link>{" "}
                    <span className="text-muted">{r.teams.join(", ")}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-muted">No player matches “{s.query}”.</p>
          )}
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="page">
      <PageHeader eyebrow="Compare" title="Two players, side by side." sub="Career records in one format, and where each ranks among comparable players." />
      <form method="get" action="/compare" aria-label="Choose two players" className="flex flex-col gap-4 md:flex-row md:items-start">
        {sideForm(A, "a")}
        {sideForm(B, "b")}
        <div className="flex flex-wrap items-end gap-3 md:flex-col md:items-stretch">
          <Select name="f" label="Format" value={fmt} options={[["test", "Test"], ["odi", "ODI"], ["t20i", "T20I"]]} />
          <button type="submit" className="btn-primary">Compare</button>
        </div>
      </form>

      {both ? (
        <>
          {A.summary!.player.gender !== B.summary!.player.gender ? (
            <p role="note" className="mt-6 rounded-card bg-warning-soft p-4 text-sm text-warning">
              These players are measured against different cohorts (men&apos;s and women&apos;s cricket), so their percentiles are not directly comparable.
            </p>
          ) : null}
          <Section
            title={`${FORMAT_LABEL[fmt]} careers`}
            sub={marked ? "Career figures are the full record, from Wikipedia where our ball-by-ball data does not have every match. \u2020 covers only the matches with ball-by-ball data. Each profile has the details and the credit." : undefined}
          >
            {ca || cb ? (
              <TableWrap caption="Career comparison">
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    <th scope="col" className="num">
                      <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: "var(--chart-1)" }} />
                      {A.summary!.player.name}
                    </th>
                    <th scope="col" className="num">
                      <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: "var(--chart-2)" }} />
                      {B.summary!.player.name}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((r) => {
                    const va = ca?.[r.key] ?? null;
                    const vb = cb?.[r.key] ?? null;
                    const show = (c: FullCareerRow | null, v: number | null) => `${r.digits ? num(v, r.digits) : int(v)}${v !== null && c?.partial?.has(r.key) ? "\u2020" : ""}`;
                    const better = (x: number | null, y: number | null) => x !== null && y !== null && (r.lowerIsBetter ? x < y : x > y);
                    return (
                      <tr key={r.label}>
                        <th scope="row" className="!font-normal">{r.label}</th>
                        <td className={`text-right tabular-nums ${better(va, vb) ? "font-semibold" : ""}`}>{show(ca, va)}</td>
                        <td className={`text-right tabular-nums ${better(vb, va) ? "font-semibold" : ""}`}>{show(cb, vb)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </TableWrap>
            ) : (
              <Muted>Neither player has {FORMAT_LABEL[fmt]} records in the data.</Muted>
            )}
          </Section>
          <Section
            title="Percentile profiles"
            sub={A.summary!.formatKey && B.summary!.formatKey ? (A.summary!.formatKey === B.summary!.formatKey ? `Both measured against the ${formatKeyLabel(A.summary!.formatKey)} cohort; 50 is the median.` : `${formatKeyLabel(A.summary!.formatKey)} and ${formatKeyLabel(B.summary!.formatKey)} cohorts.`) : undefined}
          >
            {axes.length ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="card p-4">
                  <ChartFrame
                    label={`Radar chart comparing percentiles of ${A.summary!.player.name} and ${B.summary!.player.name}.`}
                    tableId="compare-table"
                    className="h-80"
                  >
                    <PercentileRadar
                      data={axes.map((x) => ({ label: x.label, a: x.percentile, b: B.summary!.profile.find((y) => y.axis === x.axis)!.percentile }))}
                      series={[
                        { key: "a", name: A.summary!.player.name },
                        { key: "b", name: B.summary!.player.name },
                      ]}
                    />
                  </ChartFrame>
                </div>
                <div id="compare-table" tabIndex={-1}>
                <TableWrap caption="Percentiles">
                  <thead>
                    <tr>
                      <th scope="col">Measure</th>
                      <th scope="col" className="num">{A.summary!.player.name}</th>
                      <th scope="col" className="num">{B.summary!.player.name}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {axes.map((x) => {
                      const y = B.summary!.profile.find((p) => p.axis === x.axis)!;
                      return (
                        <tr key={x.axis}>
                          <th scope="row" className="!font-normal">{x.label}</th>
                          <td className="num">{num(x.percentile, 1)} <span className="text-xs text-muted">({int(x.balls)} b)</span></td>
                          <td className="num">{num(y.percentile, 1)} <span className="text-xs text-muted">({int(y.balls)} b)</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TableWrap>
                </div>
              </div>
            ) : (
              <Muted>The two players share no profile measure in {FORMAT_LABEL[fmt]}s.</Muted>
            )}
          </Section>
        </>
      ) : (
        <div className="mt-8">
          <Muted>Choose two players to compare. Type a name or paste the id from a profile address (for example v-kohli-ba607b88).</Muted>
        </div>
      )}
    </div>
  );
}
