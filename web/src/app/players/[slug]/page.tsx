import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import type { CareerRow, DismissalRow, InningsRow, PlayerHeader, SplitRow, TraitRow } from "@/lib/contract/db";
import { formatKey, type Fmt, type FormatKey, type Gender } from "@/lib/contract/pipeline";
import { getDatasetMeta, getFielding, getLatestMatches, getPlayerBreakdown, getPlayerHeader, getPlayerProfile, getRivals } from "@/lib/data";
import { fmtOfKey } from "@/lib/data/rows";
import { fullName } from "@/lib/bio";
import { leadDiscipline, withFullRecord, type Discipline, type FullCareerRow } from "@/lib/career";
import { DASH, FORMAT_LABEL, capitalise, date, dismissalLabel, formatKeyLabel, genderWord, int, num, plural, splitLabel, type LabelContext } from "@/lib/format";
import { batRates, bowlRates, oversNotation } from "@/lib/metrics";
import { overMap } from "@/lib/overs";
import { shortName } from "@/lib/names";
import { fmtParam, qs, type SearchParams } from "@/lib/params";
import { teamMark } from "@/lib/teams/flags";
import { teamVars } from "@/lib/teams/colors";
import { playerStyles } from "@/lib/styles";
import { dimensionTerm, metricTerm } from "@/lib/terms";
import { DataCredit } from "@/components/DataCredit";
import { OverallCareer } from "@/components/career/OverallCareer";
import { ColHead, FormatTabs, Muted, Section, SplitTable, TableWrap, genderHref } from "@/components/data";
import { ChartFrame, YearBars } from "@/components/charts/Charts";
import { MatchBars } from "@/components/charts/MatchBars";
import { ordinal } from "@/components/numbers";
import { SectionSkeleton, TableSkeleton } from "@/components/Loading";
import { OverHeat } from "@/components/player/OverHeat";
import { PlayerBioSection } from "@/components/PlayerBioSection";
import { PlayerPhoto } from "@/components/PlayerPhoto";
import { FieldingSection } from "@/components/player/Fielding";
import { LatestMatches } from "@/components/player/LatestMatches";
import { PercentileCard, PercentileTable, byDiscipline } from "@/components/player/Percentiles";
import { RivalTable, RivalsSection } from "@/components/player/Rivals";
import { Flag } from "@/components/broadcast/Flag";
import { TeamBand } from "@/components/broadcast/TeamBand";
import { Badge, SectionHeader, SegmentedLinks, Stat, StatGrid } from "@/components/ui";
import { plainClaim } from "@/lib/claims";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };

/** The team colour on the page, set as --team-line by the page wrapper (teamVars). */
const TEAM_LINE = "var(--team-line)";

/** The requested format if the player has it, otherwise the one with the most balls faced and bowled (as getPlayerProfile picks). */
function pickFormatKey(gender: Gender, careers: CareerRow[], fmt?: Fmt): FormatKey | null {
  if (fmt) {
    const fk = formatKey(fmt, gender);
    if (careers.some((c) => c.formatKey === fk)) return fk;
  }
  const best = [...careers].sort((a, b) => (b.balls ?? 0) + (b.bowlBalls ?? 0) - ((a.balls ?? 0) + (a.bowlBalls ?? 0)))[0];
  return best?.formatKey ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const h = await getPlayerHeader((await params).slug);
  if (!h) return { title: "Player not found · Criclysis" };
  const { name } = h.player;
  return {
    title: `${name} · Players · Criclysis`,
    description: `${name}'s international career record, with strengths and weaknesses measured against comparable players.`,
  };
}

const overs = (balls: number | null) => (balls === null ? DASH : oversNotation(balls));
const hs = (c: CareerRow) => (c.highest === null ? DASH : `${c.highest}${c.highestNotOut ? "*" : ""}`);
/** A figure that covers only the matches with ball-by-ball data; the note under the tiles says so. */
const DAGGER = "\u2020";

/** Null when either count is unknown, so a missing figure never reads as 0. */
const inningsStrikeRate = (i: InningsRow) =>
  i.runs === null || i.ballsFaced === null ? null : batRates({ runs: i.runs, balls: i.ballsFaced, outs: 0, dots: 0, fours: 0, sixes: 0 }).strikeRate;
const inningsEconomy = (i: InningsRow) =>
  i.runsConceded === null || i.ballsBowled === null ? null : bowlRates({ runs: i.runsConceded, balls: i.ballsBowled, wickets: 0, dots: 0, fours: 0, sixes: 0 }).economy;

/** The headline numbers for one format as scoreboard tiles, each with the sample behind it; the main discipline first. */
function CareerTiles({ c, fk, lead }: { c: FullCareerRow; fk: FormatKey; lead: Discipline | null }) {
  const batted = (c.balls ?? 0) > 0;
  const bowled = (c.bowlBalls ?? 0) > 0;
  const part = (k: keyof CareerRow) => c.partial?.has(k) ?? false;
  const mark = (k: keyof CareerRow, v: string) => (part(k) && v !== DASH ? `${v}${DAGGER}` : v);
  const batting: ReactNode[] = [<Stat key="m" label="Matches" value={int(c.matches)} sample={formatKeyLabel(fk)} />];
  const bowling: ReactNode[] = [];
  if (batted) {
    batting.push(
      <Stat key="r" label="Runs" value={mark("runs", int(c.runs))} sample={part("batInnings") ? "over the whole career" : `${plural(c.batInnings ?? 0, "innings", "innings")}, ${int(c.notOuts)} not out`} />,
      <Stat key="a" label="Batting average" value={mark("batAvg", num(c.batAvg))} sample={c.outs === null ? "runs per dismissal" : `runs per dismissal, ${plural(c.outs, "dismissal")}`} />,
      <Stat key="s" label="Strike rate" value={mark("batSr", num(c.batSr))} sample={`runs per 100 balls, ${plural(c.balls ?? 0, "ball")}`} />,
      <Stat key="h" label="Hundreds / fifties" value={`${mark("hundreds", int(c.hundreds))} / ${mark("fifties", int(c.fifties))}`} sample={`highest score ${mark("highest", hs(c))}`} />,
    );
  }
  if (bowled) {
    bowling.push(
      <Stat key="w" label="Wickets" value={mark("wickets", int(c.wickets))} sample={part("bowlInnings") ? "over the whole career" : `${plural(c.bowlInnings ?? 0, "innings", "innings")} bowled`} />,
      <Stat key="ba" label="Bowling average" value={mark("bowlAvg", num(c.bowlAvg))} sample={`runs per wicket, ${plural(c.wickets ?? 0, "wicket")}`} />,
      <Stat key="e" label="Economy rate" value={mark("bowlEcon", num(c.bowlEcon))} sample={`runs per over, ${plural(c.bowlBalls ?? 0, "ball")}`} />,
      <Stat key="bs" label="Bowling strike rate" value={mark("bowlSr", num(c.bowlSr, 1))} sample="balls per wicket" />,
      <Stat key="b" label="Best figures" value={mark("best", c.best ? `${c.best.wickets}/${c.best.runs}` : DASH)} sample={part("fiveWkts") ? "wickets / runs" : `${plural(c.fiveWkts ?? 0, "five-wicket haul")}`} />,
    );
  }
  const tiles = lead === "bowling" ? [...bowling, ...batting] : [...batting, ...bowling];
  return (
    <StatGrid className={`${tiles.length === 6 ? "sm:grid-cols-3 lg:grid-cols-6" : "sm:grid-cols-2 lg:grid-cols-5"} sm:[&_.score]:text-[2.75rem]`}>
      {tiles}
    </StatGrid>
  );
}

/** Where the percentile sits on 0-100, with the cohort median marked. Labelled in text, so the bar is decoration. */
function PercentileBar({ value, good }: { value: number; good: boolean }) {
  const v = Math.min(100, Math.max(0, value));
  return (
    <div className="relative mt-1 h-2.5 rounded-full bg-surface-3" aria-hidden="true">
      <div className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
      <div className={`absolute inset-y-0 rounded-full ${good ? "bg-positive/35" : "bg-negative/35"}`} style={good ? { left: "50%", width: `${Math.max(0, v - 50)}%` } : { left: `${v}%`, width: `${Math.max(0, 50 - v)}%` }} />
      <div className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface ${good ? "bg-positive" : "bg-negative"}`} style={{ left: `${v}%` }} />
    </div>
  );
}

function Claims({ title, claims, kind, empty, who }: { title: string; claims: TraitRow[]; kind: "strength" | "weakness"; empty: string; who: string }) {
  const good = kind === "strength";
  return (
    <div>
      <h3 className="mb-3 flex items-center gap-2 text-xl font-semibold">
        <span aria-hidden="true" className={good ? "text-positive" : "text-negative"}>
          {good ? "▲" : "▼"}
        </span>
        {title}
        <span className="text-sm font-normal text-muted">({claims.length})</span>
      </h3>
      {claims.length ? (
        <ul className="space-y-3">
          {claims.map((t) => (
            <li key={`${t.kind}-${t.rank}`} className={`card relative overflow-hidden p-4 pl-5 sm:p-5 sm:pl-6`}>
              <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${good ? "bg-positive" : "bg-negative"}`} />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{t.subject}</p>
                  <p className="text-sm text-muted">
                    {dimensionTerm(t)} · {metricTerm(t)}
                  </p>
                </div>
                <p className="shrink-0 text-right">
                  <span className={`score block text-[2rem] ${good ? "text-positive" : "text-negative"}`}>{t.percentile < 0.5 ? "<1" : ordinal(t.percentile)}</span>
                  <span className="label block">percentile</span>
                </p>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="text-xs text-muted">This split</dt>
                  <dd className="font-semibold tabular-nums">{num(t.value)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Own baseline</dt>
                  <dd className="tabular-nums">{num(t.baseline)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Cohort median</dt>
                  <dd className="tabular-nums">{num(t.cohortMedian)}</dd>
                </div>
              </dl>
              <div className="mt-3">
                <p className="sr-only">{t.percentile < 0.5 ? "Below the 1st" : ordinal(t.percentile)} percentile among comparable players</p>
                <PercentileBar value={t.percentile} good={good} />
                <p className="mt-1 flex justify-between text-[11px] text-muted" aria-hidden="true">
                  <span>0</span>
                  <span>median</span>
                  <span>100</span>
                </p>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-muted">{plainClaim(t, who)}</p>
              <p className="mt-3 flex flex-wrap gap-1.5">
                <Badge>{plural(t.balls, "ball")}</Badge>
                <Badge>{capitalise(t.confidence)} confidence</Badge>
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <Muted>{empty}</Muted>
      )}
    </div>
  );
}

/** Counts as horizontal bars with their share of the total; the numbers are in the text. */
function CountBars({ rows, label, caption }: { rows: { key: string; label: string; count: number }[]; label: string; caption: string }) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="card p-5">
      <h3 className="text-lg font-semibold">{label}</h3>
      <p className="text-xs text-muted">{caption.replace("{n}", int(total))}</p>
      <ul className="mt-4 space-y-2.5">
        {rows.map((r) => (
          <li key={r.key} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span>{r.label}</span>
              <span className="tabular-nums">
                <span className="font-semibold">{int(r.count)}</span>
                <span className="ml-1.5 text-xs text-muted">{total ? `${Math.round((100 * r.count) / total)}%` : ""}</span>
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-surface-3" aria-hidden="true">
              <div className="h-1.5 rounded-full" style={{ width: `${(100 * r.count) / max}%`, background: TEAM_LINE }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A heading that groups the page into "the picture" (charts) and "the numbers" (tables). */
function Part({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="mt-14 first:mt-0">
      <div className="mb-6 border-b border-line pb-3">
        <p className="label">{eyebrow}</p>
        <h2 id={`${id}-title`} className="mt-1 text-[2rem] font-semibold leading-none">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

const matchHref = (id: string) => `/matches/${id}`;

/** The way from an innings to its match, in words. */
function ScorecardLink({ i }: { i: InningsRow }) {
  return (
    <Link href={matchHref(i.matchId)} prefetch={false} className="link whitespace-nowrap">
      Scorecard<span className="sr-only">, v {i.opponent}, {date(i.playedOn)}</span>
    </Link>
  );
}

/** What does not depend on a format: the latest matches, who the player is, what they do in the field, and the opponents met most. */
async function Story({ player, side, lead }: { player: PlayerHeader; side: string | null; lead: Discipline | null }) {
  const [latest, breakdown, rivals, fielding, meta] = await Promise.all([
    getLatestMatches(player.slug, 6), getPlayerBreakdown(player.slug), getRivals(player.slug), getFielding(player.slug), getDatasetMeta(),
  ]);
  return (
    <div className="mb-14">
      <LatestMatches rows={latest} gender={player.gender} />
      <PlayerBioSection player={player} styles={playerStyles(player, meta?.bowlingTypes ?? {})} playerOfMatch={breakdown?.playerOfMatch ?? {}} today={new Date().toISOString().slice(0, 10)} />
      <FieldingSection rows={fielding} role={player.role} record={player.record} gender={player.gender} who={shortName(player.scorecardName)} />
      {rivals ? <RivalsSection slug={player.slug} who={shortName(player.scorecardName)} rivals={rivals} lead={lead} /> : null}
    </div>
  );
}

async function Analysis({ slug, fmt, gender, teamCode }: { slug: string; fmt: Fmt; gender: Gender; teamCode: string }) {
  const [p, meta, rivals] = await Promise.all([getPlayerProfile(slug, fmt), getDatasetMeta(), getRivals(slug, fmt)]);
  const fk = p?.formatKey;
  if (!p || !fk) return <Muted>No format has enough data for analysis.</Muted>;
  const ctx: LabelContext = { bowlingTypes: meta?.bowlingTypes ?? {}, phases: meta?.phases[fmt] ?? [] };
  const t = meta?.thresholds;
  // Career averages are the whole career's; everything split up below covers the ball-by-ball matches.
  const career = withFullRecord(p.careers, p.player.record, p.player.gender).find((c) => c.formatKey === fk) ?? null;
  const bat = (d: string) => p.splits.filter((s) => s.discipline === "batting" && s.dimension === d);
  const bowl = (d: string) => p.splits.filter((s) => s.discipline === "bowling" && s.dimension === d);
  const lab = (r: SplitRow) => splitLabel(r.dimension, r.subject, r.label, ctx);
  const batEmpty = `Not enough balls: batting splits are shown from ${t?.minBallsSplit ?? 60} balls faced.`;
  const bowlEmpty = `Not enough balls: bowling splits are shown from ${t?.minBallsBowledSplit ?? 90} balls bowled.`;
  const who = shortName(p.player.scorecardName);
  const batted = (career?.balls ?? 0) > 0;
  const bowled = (career?.bowlBalls ?? 0) > 0;
  const rows = (ds: DismissalRow[], name: (s: string) => string) => ds.map((d) => ({ key: d.subject, label: name(d.subject), count: d.count }));
  const how = p.dismissals.filter((d) => d.kind === "how");
  const byType = p.dismissals.filter((d) => d.kind === "byType");
  const kinds = p.dismissals.filter((d) => d.kind === "wicketKind");
  // The form and yearly charts show the player's main discipline in this format: wickets for a bowler who also bats.
  const batLead = career ? leadDiscipline(p.player.role, [career]) !== "bowling" : batted;
  const primary = batLead ? "runs" : "wickets";
  const maps = (batLead ? (["batting", "bowling"] as const) : (["bowling", "batting"] as const)).flatMap((d) => overMap(p.splits, d, fmt) ?? []);
  const yearData = p.yearly.map((y) => ({ year: y.year, value: (batLead ? y.runs : y.wickets) ?? 0, innings: batLead ? y.batInnings : y.bowlInnings }));
  // Recent innings, oldest first, for the form chart.
  const recent: InningsRow[] = (batLead ? p.recentBatting : p.recentBowling).filter((i) => (batLead ? i.runs : i.wickets) !== null).reverse();
  const formData = recent.map((i, k) => ({
    key: `${i.matchId}-${i.inningsNo ?? k}-${k}`,
    href: matchHref(i.matchId),
    value: (batLead ? i.runs : i.wickets) ?? 0,
    text: batLead ? `${int(i.runs)}${i.out === false ? "*" : ""}` : int(i.wickets),
    hollow: batLead && i.out === false,
    label: batLead
      ? `${int(i.runs)}${i.out === false ? "*" : ""} ${i.ballsFaced === null ? "" : `off ${plural(i.ballsFaced, "ball")} `}v ${i.opponent}, ${date(i.playedOn)}`
      : `${int(i.wickets)}/${int(i.runsConceded)} ${i.ballsBowled === null ? "" : `in ${overs(i.ballsBowled)} ${i.ballsBowled === 6 ? "over" : "overs"} `}v ${i.opponent}, ${date(i.playedOn)}`,
  }));
  const percentiles = byDiscipline(p.profile, batLead ? "batting" : "bowling");
  const recentTable = (id: string, title: string, children: ReactNode) => (
    <div key={id} id={id} tabIndex={-1}>
      <h3 className="mb-3 text-lg font-semibold">{title}</h3>
      <TableWrap caption={`Recent ${FORMAT_LABEL[fmt]} innings: ${title.toLowerCase()}`}>{children}</TableWrap>
    </div>
  );
  const battingTable = p.recentBatting.length ? (
    recentTable("recent-batting", "Batting", <>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Format</th>
            <th scope="col" className="num">Runs</th>
            <th scope="col">Opposition</th>
            <ColHead abbr="BF" term="Balls faced" />
            <ColHead abbr="SR" term="Strike rate" help="runs per 100 balls" />
            <ColHead abbr="4s" term="Fours" />
            <ColHead abbr="6s" term="Sixes" />
            <ColHead abbr="Pos" term="Batting position" />
            <th scope="col">Dismissal</th>
            <th scope="col">Match</th>
          </tr>
        </thead>
        <tbody>
          {p.recentBatting.map((i) => (
            <tr key={`${i.matchId}-${i.inningsNo}`}>
              <th scope="row" className="whitespace-nowrap !font-normal">
                <Link href={`/matches/${i.matchId}`} className="link-quiet">
                  {date(i.playedOn)}
                </Link>
              </th>
              <td>{FORMAT_LABEL[fmt]}</td>
              <td className="num font-semibold">
                {int(i.runs)}
                {i.out === false ? "*" : ""}
              </td>
              <td>
                <span className="inline-flex items-center gap-2">
                  <Flag mark={teamMark(i.opponent)} size="xs" />
                  {i.opponent}
                </span>
                {i.venue ? <span className="block text-xs text-muted">{i.venue}</span> : null}
              </td>
              <td className="num">{int(i.ballsFaced)}</td>
              <td className="num">{num(inningsStrikeRate(i))}</td>
              <td className="num">{int(i.fours)}</td>
              <td className="num">{int(i.sixes)}</td>
              <td className="num">{int(i.position)}</td>
              <td className="whitespace-nowrap">{i.out === false ? "not out" : (i.dismissal ?? DASH)}</td>
              <td>
                <ScorecardLink i={i} />
              </td>
            </tr>
          ))}
        </tbody>
      </>)
  ) : null;
  const bowlingTable = p.recentBowling.length ? (
    recentTable("recent-bowling", "Bowling", <>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Format</th>
            <ColHead abbr="Wkts" term="Wickets" />
            <ColHead abbr="Runs" term="Runs conceded" />
            <th scope="col">Opposition</th>
            <th scope="col" className="num">Overs</th>
            <ColHead abbr="Mdns" term="Maidens" />
            <ColHead abbr="Econ" term="Economy rate" help="runs per over" />
            <th scope="col">Match</th>
          </tr>
        </thead>
        <tbody>
          {p.recentBowling.map((i, k) => (
            <tr key={`${i.matchId}-${k}`}>
              <th scope="row" className="whitespace-nowrap !font-normal">
                <Link href={`/matches/${i.matchId}`} className="link-quiet">
                  {date(i.playedOn)}
                </Link>
              </th>
              <td>{FORMAT_LABEL[fmt]}</td>
              <td className="num font-semibold">{int(i.wickets)}</td>
              <td className="num">{int(i.runsConceded)}</td>
              <td>
                <span className="inline-flex items-center gap-2">
                  <Flag mark={teamMark(i.opponent)} size="xs" />
                  {i.opponent}
                </span>
              </td>
              <td className="num">{overs(i.ballsBowled)}</td>
              <td className="num">{int(i.maidens)}</td>
              <td className="num">{num(inningsEconomy(i))}</td>
              <td>
                <ScorecardLink i={i} />
              </td>
            </tr>
          ))}
        </tbody>
      </>)
  ) : null;
  const lastBowl = p.form.bowling;
  const bowlForm = lastBowl && bowlRates({ balls: lastBowl.balls, runs: lastBowl.runsConceded, wickets: lastBowl.wickets, dots: 0, fours: 0, sixes: 0 });
  const formTable = batLead ? "recent-batting" : "recent-bowling";

  return (
    <>
      <Part id="picture" eyebrow={`${formatKeyLabel(fk)} · ${teamCode}`} title="The picture">
        <Section
          id="traits"
          title="Strengths and weaknesses"
          sub={`Measured against ${genderWord(gender).toLowerCase()}'s ${FORMAT_LABEL[fmt]} players with comparable samples. Strengths sit at or above the ${num(t?.strengthPercentile ?? 70, 0)}th percentile, weaknesses at or below the ${num(t?.weaknessPercentile ?? 30, 0)}th. `}
        >
          <p className="-mt-2 mb-4 text-sm">
            <Link href="/method#traits" className="link">
              How these are computed
            </Link>
          </p>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Claims who={who} title="Strengths" kind="strength" claims={p.strengths} empty="None in this format: no split clears the sample and percentile thresholds." />
            <Claims who={who} title="Weaknesses" kind="weakness" claims={p.weaknesses} empty="None in this format: no split clears the sample and percentile thresholds." />
          </div>
        </Section>

        {maps.length ? (
          <Section
            id="overs"
            title="Over by over"
            sub={`Every ball ${who} has ${maps.map((m) => (m.discipline === "batting" ? "faced" : "bowled")).join(" or ")} in ${FORMAT_LABEL[fmt]}s in our data, by the over of the innings. The stronger the blue, the more. It shows when, not where: our data does not record where a ball pitched or where it was hit. Tap a column for its figures.`}
          >
            <div className="grid grid-cols-1 gap-6">
              {maps.map((m) => (
                <OverHeat key={m.discipline} m={m} name={who} />
              ))}
            </div>
          </Section>
        ) : null}

        <Section id="form" title={`${FORMAT_LABEL[fmt]} form`} sub={`The last ${plural(recent.length, "innings", "innings")} in ${FORMAT_LABEL[fmt]}s, oldest on the left, next to the ${FORMAT_LABEL[fmt]} career figures.`}>
          {p.form.batting || p.form.bowling ? (
            <dl className={`tiles mb-4 grid grid-cols-1 gap-3 ${p.form.batting && p.form.bowling ? "sm:grid-cols-2" : ""}`} style={{ "--tile-accent": TEAM_LINE } as CSSProperties}>
              {p.form.batting ? (
                <Stat
                  label={`Last ${p.form.batting.innings} innings batting`}
                  value={int(p.form.batting.runs)}
                  unit={`runs, ${plural(p.form.batting.outs, "dismissal")}`}
                  sample={
                    <>
                      Batting average {num(p.form.batting.average)} (career {num(career?.batAvg)}) · strike rate {num(p.form.batting.strikeRate)} (career{" "}
                      {num(career?.batSr)}) · {date(p.form.batting.from)} to {date(p.form.batting.to)}
                    </>
                  }
                />
              ) : null}
              {p.form.bowling ? (
                <Stat
                  label={`Last ${p.form.bowling.innings} innings bowling`}
                  value={int(p.form.bowling.wickets)}
                  unit={`${p.form.bowling.wickets === 1 ? "wicket" : "wickets"} for ${int(p.form.bowling.runsConceded)} runs`}
                  sample={`Bowling average ${num(bowlForm?.average)} (career ${num(career?.bowlAvg)}) · economy rate ${num(bowlForm?.economy)} (career ${num(career?.bowlEcon)}) · ${oversNotation(p.form.bowling.balls)} overs · ${date(p.form.bowling.from)} to ${date(p.form.bowling.to)}`}
                />
              ) : null}
            </dl>
          ) : null}
          {formData.length ? (
            <div className="card p-4 sm:p-5">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-lg font-semibold">{FORMAT_LABEL[fmt]} {batLead ? "runs per innings" : "wickets per innings"}</h3>
                {batLead ? (
                  <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                    <span className="inline-flex items-center gap-2">
                      <span aria-hidden="true" className="inline-block h-3 w-3 rounded-[2px] border-[1.5px]" style={{ borderColor: TEAM_LINE }} />
                      Hollow bar: not out
                    </span>
                    {career?.batAvg != null ? (
                      <span className="inline-flex items-center gap-2">
                        <span aria-hidden="true" className="inline-block w-4 border-t-2 border-dashed border-fg/60" />
                        {FORMAT_LABEL[fmt]} batting average {num(career.batAvg)}
                      </span>
                    ) : null}
                  </p>
                ) : null}
              </div>
              <MatchBars data={formData} color={TEAM_LINE} average={batLead ? (career?.batAvg ?? null) : null} />
              <p className="mt-3 text-sm">
                <a href={`#${formTable}`} className="link">
                  See these innings as a table
                </a>
              </p>
            </div>
          ) : (
            <Muted>No recent innings in this format.</Muted>
          )}
        </Section>

        <Section id="profile" title={`${FORMAT_LABEL[fmt]} percentiles and career by year`} sub="Where each measure ranks among comparable players: 50 is the cohort median, and higher is always better, including for measures where a low figure is good (economy rate, bowling average).">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {percentiles.map((g) => (
              <PercentileCard key={g.d} d={g.d} axes={g.axes} name={p.player.name} color={TEAM_LINE} />
            ))}
            {percentiles.length ? null : <Muted>Not enough balls in this format to rank the player among comparable players.</Muted>}
            <div className={`card p-4 sm:p-5 ${percentiles.length === 2 ? "lg:col-span-2" : ""}`}>
              <h3 className="sub-title">
                {FORMAT_LABEL[fmt]} {primary} by year
              </h3>
              {p.yearly.length ? (
                <ChartFrame label={`Bar chart of ${primary} per year: ${yearData.map((y) => `${y.year} ${y.value}`).join(", ")}.`} tableId="year-table" className="h-72 sm:h-80">
                  <YearBars data={yearData} unit={primary} color={TEAM_LINE} />
                </ChartFrame>
              ) : (
                <p className="mt-3 text-sm text-muted">No yearly records.</p>
              )}
            </div>
          </div>
        </Section>

        {how.length || kinds.length || byType.length ? (
          <Section id="dismissals" title="Dismissals">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {how.length ? <CountBars label="Mode of dismissal" caption={`How ${who} got out: {n} dismissals`} rows={rows(how, dismissalLabel)} /> : null}
              {byType.length ? <CountBars label="Dismissed by bowling type" caption="{n} dismissals where the bowler's type is known" rows={rows(byType, (s) => ctx.bowlingTypes[s]?.label ?? s)} /> : null}
              {kinds.length ? <CountBars label="Wickets by mode of dismissal" caption={`How ${who} took wickets: {n} wickets`} rows={rows(kinds, dismissalLabel)} /> : null}
            </div>
          </Section>
        ) : null}
      </Part>

      <Part id="numbers" eyebrow="Every figure behind the charts" title="The numbers">
        {percentiles.length ? (
          <Section id="profile-numbers" title={`${FORMAT_LABEL[fmt]} percentiles`}>
            <div className="space-y-6">
              {percentiles.map((g) => (
                <PercentileTable key={g.d} d={g.d} axes={g.axes} format={FORMAT_LABEL[fmt]} />
              ))}
            </div>
          </Section>
        ) : null}

        <Section id="recent" title={`Recent ${FORMAT_LABEL[fmt]} innings`} sub="The date and the last column open the match.">
          <div className="space-y-6">{batLead ? [battingTable, bowlingTable] : [bowlingTable, battingTable]}</div>
          {!p.recentBatting.length && !p.recentBowling.length ? <Muted>No recent innings in this format.</Muted> : null}
        </Section>

        <Section id="years" title={`${FORMAT_LABEL[fmt]} career by year`} sub="Every figure, with the innings behind it.">
          {p.yearly.length ? (
            <div id="year-table" tabIndex={-1}>
              <TableWrap caption={`${FORMAT_LABEL[fmt]} career by year`}>
                <thead>
                  <tr>
                    <th scope="col">Year</th>
                    <ColHead abbr="Inns" term="Innings batted" />
                    <th scope="col" className="num">Runs</th>
                    <ColHead abbr="Bat ave" term="Batting average" help="runs per dismissal" />
                    <ColHead abbr="Bat SR" term="Strike rate" help="runs per 100 balls" />
                    <ColHead abbr="Inns bowled" term="Innings bowled in" />
                    <ColHead abbr="Wkts" term="Wickets" />
                    <ColHead abbr="Bowl ave" term="Bowling average" help="runs per wicket" />
                    <ColHead abbr="Econ" term="Economy rate" help="runs per over" />
                  </tr>
                </thead>
                <tbody>
                  {p.yearly.map((y) => (
                    <tr key={y.year}>
                      <th scope="row">{y.year}</th>
                      <td className="num">{int(y.batInnings)}</td>
                      <td className="num">{int(y.runs)}</td>
                      <td className="num">{num(y.average)}</td>
                      <td className="num">{num(y.strikeRate)}</td>
                      <td className="num">{int(y.bowlInnings)}</td>
                      <td className="num">{int(y.wickets)}</td>
                      <td className="num">{num(y.bowlAverage)}</td>
                      <td className="num">{num(y.economy)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </div>
          ) : (
            <Muted>No yearly records.</Muted>
          )}
        </Section>

        {batted ? (
          <>
            <Section id="matchups" title="Batting matchups" sub="Against each bowling type, and pace or spin; by phase of the innings; and by how many balls the batter has already faced.">
              <div className="space-y-6">
                <SplitTable rows={bat("type")} label={lab} caption="Batting: bowling type" subjectHeader="Bowling type" empty={batEmpty} />
                <SplitTable rows={bat("family")} label={lab} caption="Batting: pace or spin" subjectHeader="Pace or spin" empty={batEmpty} />
                <SplitTable rows={bat("phase")} label={lab} caption="Batting: phase" subjectHeader="Phase" empty={batEmpty} />
                <SplitTable rows={bat("typePhase")} label={lab} caption="Batting: bowling type and phase" subjectHeader="Bowling type and phase" empty={batEmpty} />
                <SplitTable rows={bat("entry")} label={lab} caption="Batting: stage of innings" subjectHeader="Stage of innings" empty={batEmpty} />
              </div>
            </Section>
            <Section id="context" title="Batting by opposition, venue and position">
              <div className="space-y-6">
                <SplitTable rows={bat("opposition")} label={lab} caption="Batting: opposition" subjectHeader="Opposition" empty={batEmpty} />
                <SplitTable rows={[...bat("home"), ...bat("chase")]} label={lab} caption="Batting: home or away, batting first or chasing" subjectHeader="Home, away or chasing" empty={batEmpty} />
                <SplitTable rows={bat("position").sort((a, b) => Number(a.subject) - Number(b.subject))} label={lab} caption="Batting: batting position" subjectHeader="Batting position" empty={batEmpty} />
                <SplitTable rows={bat("inningsNo")} label={lab} caption="Batting: innings of the match" subjectHeader="Innings of the match" empty={batEmpty} />
                <details className="group card p-4">
                  <summary className="flex min-h-8 items-center justify-between text-lg font-semibold">
                    Venues and host countries
                    <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">
                      ⌄
                    </span>
                  </summary>
                  <div className="mt-4 space-y-6">
                    <SplitTable rows={bat("venue")} label={lab} caption="Batting: venue" subjectHeader="Venue" empty={batEmpty} />
                    <SplitTable rows={bat("country")} label={lab} caption="Batting: host country" subjectHeader="Host country" empty={batEmpty} />
                  </div>
                </details>
              </div>
            </Section>
            <Section id="vs-bowlers" title="Head to head with bowlers" sub={`The bowlers ${who} has faced most in ${FORMAT_LABEL[fmt]}s. Tap a name to see every meeting.`}>
              {rivals ? (
                rivals.bowlers.length ? <RivalTable slug={slug} fmt={fmt} rows={rivals.bowlers} side="bowler" caption={`${FORMAT_LABEL[fmt]} batting: head to head with bowlers`} /> : <Muted>{batEmpty}</Muted>
              ) : (
                <SplitTable rows={bat("vsBowler")} label={lab} caption="Batting: head to head with bowlers" subjectHeader="Bowler" empty={batEmpty} />
              )}
            </Section>
          </>
        ) : null}

        {bowled ? (
          <>
            <Section id="bowling" title="Bowling by batting hand, phase and opposition">
              <div className="space-y-6">
                <SplitTable rows={bowl("hand")} label={lab} caption="Bowling: batting hand" subjectHeader="Batting hand" empty={bowlEmpty} />
                <SplitTable rows={bowl("phase")} label={lab} caption="Bowling: phase" subjectHeader="Phase" empty={bowlEmpty} />
                <SplitTable rows={bowl("opposition")} label={lab} caption="Bowling: opposition" subjectHeader="Opposition" empty={bowlEmpty} />
                <SplitTable rows={[...bowl("home"), ...bowl("inningsNo")]} label={lab} caption="Bowling: home or away, and innings of the match" subjectHeader="Home, away or innings" empty={bowlEmpty} />
                <SplitTable rows={bowl("country")} label={lab} caption="Bowling: host country" subjectHeader="Host country" empty={bowlEmpty} />
              </div>
            </Section>
            <Section id="vs-batters" title="Head to head with batters" sub={`The batters ${who} has bowled to most in ${FORMAT_LABEL[fmt]}s. Tap a name to see every meeting.`}>
              {rivals ? (
                rivals.batters.length ? <RivalTable slug={slug} fmt={fmt} rows={rivals.batters} side="batter" caption={`${FORMAT_LABEL[fmt]} bowling: head to head with batters`} /> : <Muted>{bowlEmpty}</Muted>
              ) : (
                <SplitTable rows={bowl("vsBatter")} label={lab} caption="Bowling: head to head with batters" subjectHeader="Batter" empty={bowlEmpty} />
              )}
            </Section>
          </>
        ) : null}
      </Part>

      <nav aria-label="More on this player" className="mt-12 flex flex-wrap gap-2">
        <Link href={`/compare${qs({ a: slug, f: fmt })}`} className="btn-secondary">
          Compare with another player <span aria-hidden="true">→</span>
        </Link>
        <Link href={`/strategy${qs({ mode: "player", p: slug, f: fmt })}`} className="btn-secondary">
          Scouting dossier <span aria-hidden="true">→</span>
        </Link>
      </nav>
    </>
  );
}

export default async function PlayerPage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  // Existence first, before any Suspense boundary streams, so an unknown slug is a real 404.
  const [h, meta] = await Promise.all([getPlayerHeader(slug), getDatasetMeta()]);
  if (!h) notFound();
  const { player, careers } = h;
  const fk = pickFormatKey(player.gender, careers, fmtParam(sp.f));
  const fmt = fk ? fmtOfKey(fk) : null;
  const coverage = fk ? meta?.formats[fk]?.firstDate : undefined;
  const side = player.teams[0] ?? player.country ?? null;
  const team = player.teams.join(", ") || player.country;
  const mark = teamMark(side);
  const career = fk ? (withFullRecord(careers, player.record, player.gender).find((c) => c.formatKey === fk) ?? null) : null;
  const held = careers.find((c) => c.formatKey === fk)?.matches ?? null;
  const several = careers.length > 1;
  const full = fullName(player);
  const facts = [
    player.role,
    player.battingHand ? `${capitalise(player.battingHand)}-hand bat` : null,
    player.bowlingType ? (meta?.bowlingTypes[player.bowlingType]?.label ?? player.bowlingType) : null,
  ].filter((x): x is string => Boolean(x));

  return (
    <div style={teamVars(mark) as CSSProperties}>
      <TeamBand mark={mark} label={`${player.name}, ${team ?? "team not recorded"}`}>
        <Link href={genderHref("/players", player.gender)} className="-ml-1 mb-4 inline-flex min-h-10 items-center gap-1.5 rounded-control px-1 text-sm font-semibold underline-offset-4 hover:underline">
          <span aria-hidden="true">←</span> All players
        </Link>
        <div className="flex items-start gap-4 sm:gap-7">
          <PlayerPhoto
            photo={player.photo}
            name={player.name}
            team={team}
            size="xl"
            tone="inherit"
            avatar={{ background: mark.deep, color: mark.on }}
          />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm font-semibold sm:text-base">
              <Flag mark={mark} size="md" />
              <span>{team ?? "Team not recorded"}</span>
              <span aria-hidden="true">·</span>
              <span>{genderWord(player.gender)}&apos;s cricket</span>
            </p>
            <h1 className="mt-2 text-title text-balance break-words">{player.name}</h1>
            {full && full !== player.name ? <p className="mt-2 text-base font-medium sm:text-lg">{full}</p> : null}
            {facts.length ? (
              <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Role and style">
                {facts.map((f) => (
                  <li key={f} className="rounded-[0.25rem] bg-surface-2 px-2 py-1 text-xs font-medium sm:text-sm">
                    {f}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="mt-3 text-sm">
              First match in the data {date(player.debut)} · last {date(player.lastPlayed)}
              {coverage && fk ? ` · ${formatKeyLabel(fk)} ball-by-ball coverage since ${date(coverage)}` : ""}
            </p>
          </div>
        </div>
        {careers.length ? (
          <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span aria-hidden="true" className="text-sm font-semibold">
              Jump to
            </span>
            <div>
              <SegmentedLinks
                label="Jump to a part of the page"
                scroll
                items={[
                  { key: "overall", href: "#overall", label: "Overall", active: false },
                  { key: "latest", href: "#latest", label: "Latest", active: false },
                  { key: "biodata", href: "#biodata", label: "Biodata", active: false },
                  { key: "fielding", href: "#fielding", label: /^wicketkeeper/i.test(player.role ?? "") ? "Wicketkeeping" : "Fielding", active: false },
                  { key: "rivals", href: "#rivals", label: "Face to face", active: false },
                  ...(several ? careers : []).map((c) => ({ key: c.format, href: `/players/${slug}${qs({ f: c.format })}#format`, label: FORMAT_LABEL[c.format], active: false })),
                ]}
              />
            </div>
          </div>
        ) : null}
      </TeamBand>

      <div className="page">
        <DataCredit className="-mt-2 mb-6" />
        {careers.length ? (
          <div className="mb-14">
            <OverallCareer player={player} careers={careers} />
          </div>
        ) : null}
        <Suspense fallback={<SectionSkeleton label={`Loading ${player.name}'s latest matches and biodata`} height="h-72" />}>
          <Story player={player} side={side} lead={leadDiscipline(player.role, withFullRecord(careers, player.record, player.gender))} />
        </Suspense>

        {/* With one format, the overall section already is that format's record. */}
        {several && career && fk && fmt ? (
          <section id="format" aria-labelledby="format-title" className="mb-14 border-t border-line pt-10">
            <SectionHeader
              id="format-title"
              title={`${formatKeyLabel(fk)} career`}
              sub="Everything from here down is for this format only."
              actions={<FormatTabs formats={careers.map((c) => c.format)} active={fmt} href={(f) => `/players/${slug}${qs({ f })}`} label="Format shown below" />}
            />
            <CareerTiles c={career} fk={fk} lead={leadDiscipline(player.role, [career])} />
            {career.partial?.size ? (
              <p className="mt-3 text-sm text-muted">
                These are full career figures,{" "}
                <a href="#overall" className="link">
                  from Wikipedia
                </a>
                . Our ball-by-ball data has {int(held)} of the {int(career.matches)} matches: figures marked {DAGGER} and everything below cover only those.
              </p>
            ) : null}
          </section>
        ) : null}

        {fmt ? (
          <Suspense
            key={fmt}
            fallback={
              <div className="space-y-10">
                <SectionSkeleton label={`Loading ${player.name}'s ${FORMAT_LABEL[fmt]} analysis`} height="h-72" />
                <SectionSkeleton label="Loading the charts" height="h-64" />
                <TableSkeleton label="Loading the tables" />
              </div>
            }
          >
            <Analysis slug={slug} fmt={fmt} gender={player.gender} teamCode={mark.code} />
          </Suspense>
        ) : (
          <>
            <Muted>No format has enough data for analysis.</Muted>
          </>
        )}
      </div>
    </div>
  );
}
