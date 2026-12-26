/**
 * A player's overall career: headline figures over every format, one table per
 * discipline with a row per format and a total, and charts that compare the
 * formats. Leads with the player's main discipline. All the arithmetic is in
 * lib/career.ts.
 */
import { Suspense, type ReactNode } from "react";
import {
  MIN_BALLS_BOWLED,
  MIN_BALLS_FACED,
  MIN_WICKETS,
  battingTotal,
  bowlingTotal,
  careerCover,
  careerYears,
  formatList,
  hasRecord,
  isAllRounder,
  leadDiscipline,
  matchesTotal,
  withFullRecord,
  type BattingTotal,
  type BowlingTotal,
  type Discipline,
} from "@/lib/career";
import type { PlayerHeader } from "@/lib/contract/db";
import type { FullCareerRow as CareerRow } from "@/lib/career";
import type { Fmt } from "@/lib/contract/pipeline";
import { getCareerYears } from "@/lib/data";
import { DASH, FORMAT_LABEL, capitalise, int, num, plural } from "@/lib/format";
import { oversNotation } from "@/lib/metrics";
import { shortName } from "@/lib/names";
import { SectionSkeleton } from "@/components/Loading";
import { ColHead, Section, TableWrap } from "@/components/data";
import { CareerSource } from "@/components/career/CareerSource";
import { ChartFrame } from "@/components/charts/Charts";
import { RateByFormat, YearsByFormat, type FormatRate } from "@/components/charts/CareerCharts";
import { Term } from "@/components/Term";
import { Stat, StatGrid } from "@/components/ui";

const score = (runs: number | null, notOut: boolean | null) => (runs === null ? DASH : `${int(runs)}${notOut ? "*" : ""}`);
const figures = (b: { wickets: number; runs: number } | null) => (b ? `${b.wickets}/${b.runs}` : DASH);
const overs = (balls: number | null) => (balls === null ? DASH : oversNotation(balls));
/** "262 dismissals"; nothing when the count is unknown. */
const count = (n: number | null, one: string, many?: string) => (n === null ? null : plural(n, one, many));
const line = (...parts: (string | null)[]) => parts.filter(Boolean).join(", ");
/** Marks a figure that covers only the matches we have ball by ball (careerCover explains it under the section title). */
const DAGGER = "\u2020";
type Total = { partial: ReadonlySet<string>; rounded?: ReadonlySet<string> };
const mark = (t: Total, field: string, text: string) => (t.partial.has(field) && text !== DASH ? `${text}${DAGGER}` : text);
/** Two decimals, or one where rounded averages settle no more. */
const rateOf = (t: Total, field: string, v: number | null) => num(v, t.rounded?.has(field) ? 1 : 2);

// ---------------------------------------------------------------- headline

type Figure = { key: string; label: ReactNode; value: string; sample: string };

/** A count behind a figure; left out when it covers fewer matches than the figure does. */
const behind = (t: Total, field: string, n: number | null, one: string, many?: string) => (t.partial.has(field) ? null : count(n, one, many));

function battingFigures(t: BattingTotal, lead: boolean): Figure[] {
  const partial = t.partial.has("innings");
  return [
    lead || partial
      ? { key: "m", label: "Matches", value: int(t.matches), sample: line(behind(t, "innings", t.innings, "innings", "innings")) }
      : { key: "i", label: "Innings", value: int(t.innings), sample: line(count(t.notOuts, "not out", "not out")) },
    { key: "r", label: "Runs", value: mark(t, "runs", int(t.runs)), sample: line(behind(t, "balls", t.balls, "ball faced", "balls faced")) },
    { key: "a", label: <Term id="battingAverage" />, value: mark(t, "average", num(t.average)), sample: line("runs per dismissal", count(t.outs, "dismissal")) },
    { key: "s", label: <Term id="strikeRate" />, value: mark(t, "strikeRate", num(t.strikeRate)), sample: "runs per 100 balls" },
    { key: "h", label: "Hundreds / fifties", value: `${mark(t, "hundreds", int(t.hundreds))} / ${mark(t, "fifties", int(t.fifties))}`, sample: "scores of 100 or more / 50 to 99" },
    { key: "hs", label: "Highest score", value: mark(t, "highest", score(t.highest, t.highestNotOut)), sample: t.highestNotOut ? "not out" : "" },
  ];
}

function bowlingFigures(t: BowlingTotal, lead: boolean): Figure[] {
  return [
    { key: "w", label: "Wickets", value: mark(t, "wickets", int(t.wickets)), sample: line(lead || t.partial.has("innings") ? count(t.matches, "match", "matches") : null, behind(t, "innings", t.innings, "innings", "innings")) },
    { key: "a", label: <Term id="bowlingAverage" />, value: mark(t, "average", rateOf(t, "average", t.average)), sample: "runs per wicket" },
    { key: "e", label: <Term id="economy" />, value: mark(t, "economy", rateOf(t, "economy", t.economy)), sample: line("runs per over", t.balls === null ? null : `${overs(t.balls)} overs`) },
    { key: "s", label: <Term id="bowlingStrikeRate" />, value: mark(t, "strikeRate", num(t.strikeRate, 1)), sample: "balls per wicket" },
    { key: "b", label: <Term id="bestFigures" />, value: mark(t, "best", figures(t.best)), sample: "wickets / runs, one innings" },
    { key: "5", label: <Term id="fiveWickets">Five-wicket hauls</Term>, value: mark(t, "fiveWkts", int(t.fiveWkts)), sample: line(behind(t, "fourWkts", t.fourWkts, "four-wicket haul")) },
  ];
}

/** Scoreboard tiles for a main discipline; one quiet card for the other. */
function Headline({ items, prominent }: { items: Figure[]; prominent: boolean }) {
  if (prominent) {
    return (
      <StatGrid accent="var(--team-line)" className="sm:grid-cols-3 lg:grid-cols-6 sm:[&_.score]:text-[2.75rem]">
        {items.map((x) => (
          <Stat key={x.key} label={x.label} value={x.value} sample={x.sample || undefined} />
        ))}
      </StatGrid>
    );
  }
  return (
    <dl className="card grid grid-cols-2 gap-x-4 gap-y-5 p-4 sm:grid-cols-3 sm:p-5 lg:grid-cols-6 [&_.score]:text-[1.75rem]">
      {items.map((x) => (
        <Stat key={x.key} label={x.label} value={x.value} sample={x.sample || undefined} />
      ))}
    </dl>
  );
}

// ------------------------------------------------------------------ tables

type Column = { abbr: string; term: string; help?: string; strong?: boolean };

const BAT_COLUMNS: Column[] = [
  { abbr: "Mat", term: "Matches" },
  { abbr: "Inns", term: "Innings batted" },
  { abbr: "NO", term: "Not outs", help: "innings that ended undefeated" },
  { abbr: "Runs", term: "Runs scored", strong: true },
  { abbr: "HS", term: "Highest score", help: "an asterisk means not out" },
  { abbr: "Ave", term: "Batting average", help: "runs per dismissal", strong: true },
  { abbr: "BF", term: "Balls faced" },
  { abbr: "SR", term: "Strike rate", help: "runs per 100 balls", strong: true },
  { abbr: "100", term: "Hundreds" },
  { abbr: "50", term: "Fifties", help: "scores of 50 to 99" },
  { abbr: "4s", term: "Fours" },
  { abbr: "6s", term: "Sixes" },
];

const BOWL_COLUMNS: Column[] = [
  { abbr: "Mat", term: "Matches" },
  { abbr: "Inns", term: "Innings bowled in" },
  { abbr: "Overs", term: "Overs", help: "six balls each; 110.2 is 110 overs and 2 balls" },
  { abbr: "Mdns", term: "Maidens", help: "overs with no run conceded" },
  { abbr: "Runs", term: "Runs conceded" },
  { abbr: "Wkts", term: "Wickets", strong: true },
  { abbr: "BBI", term: "Best bowling in an innings", help: "wickets / runs conceded" },
  { abbr: "Ave", term: "Bowling average", help: "runs conceded per wicket", strong: true },
  { abbr: "Econ", term: "Economy rate", help: "runs conceded per over", strong: true },
  { abbr: "SR", term: "Bowling strike rate", help: "balls per wicket", strong: true },
  { abbr: "4w", term: "Four-wicket hauls", help: "innings with exactly four wickets" },
  { abbr: "5w", term: "Five-wicket hauls", help: "innings with five wickets or more" },
];

function battingCells(t: BattingTotal): string[] {
  return [
    int(t.matches), mark(t, "innings", int(t.innings)), mark(t, "notOuts", int(t.notOuts)), mark(t, "runs", int(t.runs)),
    mark(t, "highest", score(t.highest, t.highestNotOut)), mark(t, "average", num(t.average)), mark(t, "balls", int(t.balls)), mark(t, "strikeRate", num(t.strikeRate)),
    mark(t, "hundreds", int(t.hundreds)), mark(t, "fifties", int(t.fifties)), mark(t, "fours", int(t.fours)), mark(t, "sixes", int(t.sixes)),
  ];
}

function bowlingCells(t: BowlingTotal): string[] {
  return [
    int(t.matches), mark(t, "innings", int(t.innings)), mark(t, "balls", overs(t.balls)), mark(t, "maidens", int(t.maidens)), mark(t, "conceded", int(t.conceded)),
    mark(t, "wickets", int(t.wickets)), mark(t, "best", figures(t.best)), mark(t, "average", rateOf(t, "average", t.average)), mark(t, "economy", rateOf(t, "economy", t.economy)),
    mark(t, "strikeRate", num(t.strikeRate, 1)), mark(t, "fourWkts", int(t.fourWkts)), mark(t, "fiveWkts", int(t.fiveWkts)),
  ];
}

const TOO_FEW: Record<Discipline, string> = {
  batting: `Under ${MIN_BALLS_FACED} balls faced: not counted`,
  bowling: `Under ${MIN_BALLS_BOWLED} balls bowled and under ${MIN_WICKETS} wickets: not counted`,
};

/** A row per format, and a total when at least two formats have a record. */
function CareerTable({ id, careers, d }: { id: string; careers: CareerRow[]; d: Discipline }) {
  const columns = d === "batting" ? BAT_COLUMNS : BOWL_COLUMNS;
  const cells = (rows: CareerRow[]) => {
    if (d === "batting") {
      const t = battingTotal(rows);
      return t && battingCells(t);
    }
    const t = bowlingTotal(rows);
    return t && bowlingCells(t);
  };
  const recorded = careers.filter((c) => hasRecord(c, d)).map((c) => c.format);
  const total = recorded.length > 1 ? cells(careers) : null;
  return (
    <div id={id} tabIndex={-1} className="mt-4">
      {/* The format names are short, so the fixed first column can be too: more of the table shows on a phone. */}
      <TableWrap caption={`${capitalise(d)} by format`} className="[&_th:first-child]:min-w-0 [&_th:first-child]:whitespace-nowrap">
        <thead>
          <tr>
            <th scope="col">Format</th>
            {columns.map((c) => (
              <ColHead key={c.abbr} abbr={c.abbr} term={c.term} help={c.help} />
            ))}
          </tr>
        </thead>
        <tbody>
          {careers.map((c) => {
            const row = cells([c]);
            return (
              <tr key={c.formatKey}>
                <th scope="row">{FORMAT_LABEL[c.format]}</th>
                {row ? (
                  row.map((v, i) => (
                    <td key={columns[i].abbr} className={`num ${columns[i].strong ? "font-semibold" : ""}`}>
                      {v}
                    </td>
                  ))
                ) : (
                  <>
                    <td className="num">{int(c.matches)}</td>
                    <td colSpan={columns.length - 1} className="text-muted">
                      {/* Narrow enough to read on a phone without scrolling the table. */}
                      <span className="block max-w-32 sm:max-w-none">{TOO_FEW[d]}</span>
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
        {total ? (
          <tfoot>
            <tr className="[&>*]:border-b-0 [&>*]:border-t [&>*]:border-t-line-strong [&>*]:bg-surface-2 [&>*]:font-bold">
              <th scope="row">{recorded.length === careers.length ? "All formats" : recorded.map((f) => FORMAT_LABEL[f]).join(" + ")}</th>
              {total.map((v, i) => (
                <td key={columns[i].abbr} className="num">
                  {v}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </TableWrap>
    </div>
  );
}

function ColumnGuide({ disciplines }: { disciplines: Discipline[] }) {
  return (
    <details className="group card mt-4 px-4 py-2">
      <summary className="flex min-h-10 items-center justify-between gap-3 text-sm font-semibold">
        What the columns mean, and what is counted
        <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">
          ⌄
        </span>
      </summary>
      <div className="grid gap-6 pb-3 pt-2 md:grid-cols-2">
        {disciplines.map((d) => (
          <div key={d}>
            <h4 className="label">{capitalise(d)}</h4>
            <dl className="mt-2 space-y-1 text-sm">
              {(d === "batting" ? BAT_COLUMNS : BOWL_COLUMNS).map((c) => (
                <div key={c.abbr} className="grid grid-cols-[3.25rem_1fr] gap-2">
                  <dt className="font-semibold">{c.abbr}</dt>
                  <dd className="text-muted">
                    {c.term}
                    {c.help ? `: ${c.help}` : ""}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <p className="border-t border-line py-3 text-sm leading-relaxed text-muted">
        A format&apos;s batting record starts at {MIN_BALLS_FACED} balls faced, and its bowling record at {MIN_BALLS_BOWLED} balls bowled or {MIN_WICKETS} wickets. Smaller
        records are not kept, so they are not in the totals. Combined averages, strike rates and economy rates are worked out from the total runs, balls, dismissals
        and wickets, not by averaging the formats. A dagger ({DAGGER}) marks a figure that covers only the matches with ball-by-ball data.
      </p>
    </details>
  );
}

// ------------------------------------------------------------------ charts

function rates(careers: CareerRow[], d: Discipline): { title: string; unit: string; note: string; data: FormatRate[] }[] {
  const rows = careers.filter((c) => hasRecord(c, d));
  const rate = (c: CareerRow, value: number | null, sample: string | null): FormatRate => ({ format: c.format, value, text: num(value), sample: sample ?? "" });
  if (d === "batting") {
    const of = rows.map((c) => ({ c, t: battingTotal([c])! }));
    return [
      { title: "Batting average", unit: "runs per dismissal", note: "runs per dismissal", data: of.map(({ c, t }) => rate(c, t.average, count(t.outs, "dismissal"))) },
      { title: "Strike rate", unit: "runs per 100 balls", note: "runs per 100 balls", data: of.map(({ c, t }) => rate(c, t.strikeRate, line(count(t.balls, "ball"), t.partial.has("strikeRate") ? "ball-by-ball matches only" : null))) },
    ];
  }
  const of = rows.map((c) => ({ c, t: bowlingTotal([c])! }));
  return [
    { title: "Bowling average", unit: "runs per wicket", note: "runs per wicket, lower is better", data: of.map(({ c, t }) => rate(c, t.average, count(t.wickets, "wicket"))) },
    { title: "Economy rate", unit: "runs per over", note: "runs per over, lower is better", data: of.map(({ c, t }) => rate(c, t.economy, count(t.balls, "ball"))) },
  ];
}

function RatesCard({ careers, d, tableId }: { careers: CareerRow[]; d: Discipline; tableId: string }) {
  const panels = rates(careers, d);
  const label = panels
    .map((p) => `${p.title} by format (${p.note}): ${p.data.map((r) => `${FORMAT_LABEL[r.format]} ${r.text} from ${r.sample}`).join(", ")}.`)
    .join(" ");
  return (
    <div className="card p-4 sm:p-5">
      <h4 className="sub-title">{d === "batting" ? "Average and strike rate" : "Average and economy rate"} by format</h4>
      <ChartFrame label={label} tableId={tableId} className="mt-3 space-y-4">
        {panels.map((p) => (
          <div key={p.title}>
            <p className="text-sm font-semibold">
              {p.title} <span className="text-xs font-normal text-muted">{p.note}</span>
            </p>
            <div className="mt-1" style={{ height: Math.max(100, 40 * p.data.length) }}>
              <RateByFormat data={p.data} unit={p.unit} />
            </div>
          </div>
        ))}
      </ChartFrame>
    </div>
  );
}

async function YearsCard({ slug, d, careerSum }: { slug: string; d: Discipline; careerSum: number | null }) {
  const { years, formats, sum } = careerYears(await getCareerYears(slug), d);
  const unit = d === "batting" ? "runs" : "wickets";
  return (
    <div className="card flex h-full flex-col p-4 sm:p-5">
      <h4 className="sub-title">{capitalise(unit)} by year and format</h4>
      {years.length ? (
        <>
          {careerSum !== null && sum !== careerSum ? (
            <p className="mt-1 text-xs text-muted">
              These years add up to {int(sum)} of the {int(careerSum)} career {unit}: only matches with ball-by-ball data can be placed in a year.
            </p>
          ) : null}
          <div className="mt-3">
            <ChartFrame
              className="h-72"
              label={`Stacked bar chart of ${unit} per calendar year by format: ${years.filter((y) => formats.some((f) => y[f] !== null)).map((y) => `${y.year} ${int(y.total)}`).join(", ")}.`}
              table={
                <TableWrap caption={`${capitalise(unit)} by year and format`}>
                  <thead>
                    <tr>
                      <th scope="col">Year</th>
                      {formats.map((f) => (
                        <th key={f} scope="col" className="num">{FORMAT_LABEL[f]}</th>
                      ))}
                      <th scope="col" className="num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {years.map((y) => (
                      <tr key={y.year}>
                        <th scope="row">{y.year}</th>
                        {formats.map((f) => (
                          <td key={f} className="num">{int(y[f])}</td>
                        ))}
                        <td className="num font-semibold">{formats.some((f) => y[f] !== null) ? int(y.total) : DASH}</td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              }
            >
              <YearsByFormat id={`years-${d}`} data={years} formats={formats} unit={unit} />
            </ChartFrame>
          </div>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted">No yearly records.</p>
      )}
    </div>
  );
}

// ----------------------------------------------------------------- section

function DisciplineBlock({ d, prominent, careers, slug }: { d: Discipline; prominent: boolean; careers: CareerRow[]; slug: string }) {
  const bat = d === "batting" ? battingTotal(careers) : null;
  const bowl = d === "bowling" ? bowlingTotal(careers) : null;
  const total = bat ?? bowl;
  if (!total) return null;
  const several = total.formats.length > 1;
  const tableId = `overall-${d}`;
  return (
    <div className="mt-8 first:mt-0">
      <h3 className="mb-3 flex flex-wrap items-baseline gap-x-3 font-display text-xl font-bold uppercase tracking-[0.03em]">
        {capitalise(d)}
        {careers.length > 1 ? <span className="font-sans text-sm font-normal normal-case tracking-normal text-muted">{formatList(total.formats)}{several ? " combined" : " only"}</span> : null}
      </h3>
      <Headline prominent={prominent} items={bat ? battingFigures(bat, prominent) : bowlingFigures(bowl!, prominent)} />
      <CareerTable id={tableId} careers={careers} d={d} />
      {prominent && several ? (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[3fr_2fr]">
          <Suspense fallback={<SectionSkeleton label="Loading the career by year" height="h-96" />}>
            <YearsCard slug={slug} d={d} careerSum={bat ? bat.runs : bowl!.wickets} />
          </Suspense>
          <RatesCard careers={careers} d={d} tableId={tableId} />
        </div>
      ) : null}
    </div>
  );
}

export function OverallCareer({ player, careers: own }: { player: PlayerHeader; careers: CareerRow[] }) {
  const careers = withFullRecord(own, player.record, player.gender);
  const cover = careerCover(own, player.record);
  const lead = leadDiscipline(player.role, careers);
  if (!lead) return null;
  const order: Discipline[] = lead === "batting" ? ["batting", "bowling"] : ["bowling", "batting"];
  const disciplines = order.filter((d) => careers.some((c) => hasRecord(c, d)));
  const allRounder = isAllRounder(player.role);
  const matches = matchesTotal(careers);
  const formats: Fmt[] = careers.map((c) => c.format);
  const who = shortName(player.name);
  const side = player.gender === "female" ? "women's" : "men's";
  const several = formats.length > 1;
  const total = disciplines.some((d) => careers.filter((c) => hasRecord(c, d)).length > 1);

  let intro: ReactNode;
  if (several) intro = `${who} in ${side} ${formatList(formats)} together${matches === null ? "" : `: ${plural(matches, "match", "matches")}`}.`;
  else intro = `${who} has a record in one format in this data, ${side} ${formatList(formats)}, so these are both the overall and the ${FORMAT_LABEL[formats[0]]} figures.`;

  return (
    <Section
      id="overall"
      title="Overall career"
      sub={
        <>
          {intro}
          {total ? " Each format is played so differently that the per-format rows are the fairer comparison." : ""}
        </>
      }
    >
      <CareerSource who={who} record={player.record} cover={cover} careers={own} gender={player.gender} />
      {disciplines.map((d) => (
        <DisciplineBlock key={d} d={d} prominent={d === lead || allRounder} careers={careers} slug={player.slug} />
      ))}
      <ColumnGuide disciplines={disciplines} />
    </Section>
  );
}

export default OverallCareer;
