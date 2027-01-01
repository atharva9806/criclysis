/** The sections of the Compare page: career figures, years, situations, dismissals, percentiles and biodata, two players side by side. */
import type { ReactNode } from "react";
import { careerFacts, personFacts, playerOfMatch, awardText } from "@/lib/bio";
import { careerYears, hasRecord, type Discipline, type FullCareerRow } from "@/lib/career";
import { careerMeasures, dismissalShares, sharedFormats, splitPairs, tally, type Measure, type SplitSide } from "@/lib/compare";
import type { CareerYearRow, PlayerBreakdown, PlayerHeader, ProfileAxisRow } from "@/lib/contract/db";
import type { Fmt } from "@/lib/contract/pipeline";
import { FORMAT_LABEL, capitalise, dismissalLabel, int, num, splitLabel, type LabelContext } from "@/lib/format";
import { adjustedNote, axisTerm } from "@/lib/terms";
import { BioCredit } from "@/components/BioCredit";
import { ChartFrame, PercentileRadar } from "@/components/charts/Charts";
import { ordinal } from "@/components/numbers";
import { Muted, Section, TableWrap } from "@/components/data";
import { MeasureTable, PairBars, PairKey, type Names, type PairRow } from "./Versus";
import { PairYears, type PairYear } from "./PairYears";

const FORMATS = ["test", "odi", "t20i"] as const;
const TOP_OPPONENTS = 8;

export type Compared = { player: PlayerHeader; careers: FullCareerRow[]; breakdown: PlayerBreakdown; years: CareerYearRow[] };

const formatNames = (formats: readonly Fmt[]) => formats.map((f) => `${FORMAT_LABEL[f]}s`).join(" and ").replace(/ and (?=.* and )/, ", ");

/** "Kohli leads on 6 of 9 figures, Tendulkar on 3." */
function leadLine(rows: Measure[], names: Names): string | undefined {
  const t = tally(rows);
  const all = t.a + t.b;
  if (!all) return undefined;
  if (t.a === t.b) return `Level: each leads on ${t.a} of these figures.`;
  const [first, second] = t.a > t.b ? (["a", "b"] as const) : (["b", "a"] as const);
  return `${names[first]} leads on ${t[first]} of ${all} figures, ${names[second]} on ${t[second]}.`;
}

function Years({ a, b, names, d, fmt }: { a: Compared; b: Compared; names: Names; d: Discipline; fmt?: Fmt }) {
  const pick = (c: Compared) => new Map(careerYears(c.years.filter((y) => !fmt || y.format === fmt), d).years.map((y) => [y.year, y]));
  const [x, y] = [pick(a), pick(b)];
  const years = [...new Set([...x.keys(), ...y.keys()])].sort((m, n) => m - n);
  if (years.length < 2) return null;
  const innings = (m: typeof x, year: number) => {
    const row = m.get(year);
    if (!row) return null;
    const known = FORMATS.map((f) => row[`${f}Innings`]).filter((n): n is number => n !== null);
    return known.length ? known.reduce((s, n) => s + n, 0) : null;
  };
  const data: PairYear[] = Array.from({ length: years[years.length - 1] - years[0] + 1 }, (_, i) => {
    const year = years[0] + i;
    const [ai, bi] = [innings(x, year), innings(y, year)];
    return { year, a: ai === null ? null : (x.get(year)?.total ?? null), b: bi === null ? null : (y.get(year)?.total ?? null), aInnings: ai, bInnings: bi };
  });
  const unit = d === "batting" ? "runs" : "wickets";
  return (
    <div className="card p-4 sm:p-5">
      <h3 className="sub-title">{capitalise(unit)} by year</h3>
      <p className="mt-0.5 text-xs text-muted">{fmt ? `${FORMAT_LABEL[fmt]}s` : "All formats added up"}, in the matches with ball-by-ball data. Early years can be missing.</p>
      <PairKey names={names} className="mb-3 mt-2" />
      <ChartFrame
        label={`Line chart of ${unit} per year for ${names.a} and ${names.b}.`}
        className="h-64"
        table={
          <TableWrap caption={`${capitalise(unit)} by year`}>
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col" className="num">{names.a}</th>
                <th scope="col" className="num">{names.b}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.year}>
                  <th scope="row">{r.year}</th>
                  <td className="num">{int(r.a)}</td>
                  <td className="num">{int(r.b)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        }
      >
        <PairYears data={data} names={names} unit={unit} />
      </ChartFrame>
    </div>
  );
}

/** One figure in each format both players have a record in. */
function ByFormat({ a, b, names, d }: { a: Compared; b: Compared; names: Names; d: Discipline }) {
  const formats = FORMATS.filter((f) => [a, b].some((p) => p.careers.some((c) => c.format === f && hasRecord(c, d))));
  if (formats.length < 2) return null;
  const by = formats.map((f) => ({ f, rows: careerMeasures(a.careers.filter((c) => c.format === f), b.careers.filter((c) => c.format === f), d) }));
  const wanted = d === "batting" ? ["average", "strikeRate", "runs", "hundreds"] : ["average", "economy", "wickets", "fiveWkts"];
  const low = d === "bowling" ? ["average", "economy"] : [];
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {wanted.map((key) => {
        const rows: PairRow[] = by.flatMap(({ f, rows }) => {
          const m = rows.find((r) => r.key === key);
          return m ? [{ key: f, label: FORMAT_LABEL[f], a: m.a, b: m.b }] : [];
        });
        const label = by.flatMap(({ rows }) => rows).find((m) => m.key === key)?.label;
        return rows.length ? <PairBars level="h3" key={key} title={`${label} by format`} sub={low.includes(key) ? "Lower is better." : undefined} rows={rows} names={names} /> : null;
      })}
    </div>
  );
}

function Situations({ a, b, names, d, fmt, ctx }: { a: Compared; b: Compared; names: Names; d: Discipline; fmt?: Fmt; ctx: LabelContext }) {
  const formats = sharedFormats(a.breakdown, b.breakdown, d, fmt);
  if (!formats.length) return null;
  const batting = d === "batting";
  const side = (s: SplitSide) => ({ value: s.average, text: num(s.average, 1), note: `${batting ? "SR" : "econ"} ${num(s.rate, batting ? 0 : 1)}` });
  const pairs = (dimension: string): PairRow[] =>
    splitPairs(a.breakdown, b.breakdown, d, dimension, formats).map((p) => ({
      key: `${dimension}-${p.key}`,
      label: (
        <>
          {splitLabel(dimension, p.key, null, ctx)}
          {fmt || p.formats.length === formats.length ? null : <span className="font-normal text-muted"> in {formatNames(p.formats)}</span>}
        </>
      ),
      a: side(p.a),
      b: side(p.b),
    }));
  const opponents = pairs("opposition");
  const cards: { title: string; rows: PairRow[] }[] = batting
    ? [
        { title: "Against each opponent", rows: opponents.slice(0, TOP_OPPONENTS) },
        { title: "Against pace and spin", rows: pairs("family") },
        { title: "Home and away", rows: pairs("home") },
        { title: "Batting first or chasing", rows: pairs("chase") },
      ]
    : [
        { title: "Against each opponent", rows: opponents.slice(0, TOP_OPPONENTS) },
        { title: "To right- and left-handers", rows: pairs("hand") },
        { title: "Home and away", rows: pairs("home") },
      ];
  const shown = cards.filter((c) => c.rows.length);
  if (!shown.length) return null;
  const [first, ...rest] = shown;
  return (
    <div>
      <h3 className="mb-1 text-xl font-semibold">In different situations</h3>
      <p className="mb-4 max-w-3xl text-sm text-muted">
        The bars show the {batting ? "batting average, with the strike rate beside it" : "bowling average (lower is better), with the economy rate beside it"}. {fmt ? "" : formats.length > 1 ? `${formatNames(formats)} are added up, or only the ones named beside a situation. ` : `Only ${formatNames(formats)}, the one format both have a record in. `}
        From ball-by-ball data; a format counts when both players have at least {batting ? "60 balls faced" : "90 balls bowled"} in that situation.
      </p>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <PairBars title={first.title} rows={first.rows} names={names} sub={opponents.length > TOP_OPPONENTS && first.rows.length === TOP_OPPONENTS ? `The ${TOP_OPPONENTS} opponents both have met most.` : undefined} />
        <div className="space-y-4">
          {rest.map((c) => (
            <PairBars key={c.title} title={c.title} rows={c.rows} names={names} />
          ))}
        </div>
      </div>
    </div>
  );
}

function HowOut({ a, b, names, fmt }: { a: Compared; b: Compared; names: Names; fmt?: Fmt }) {
  const formats = FORMATS.filter((f) => (!fmt || f === fmt) && [a, b].every((c) => c.breakdown.dismissals.some((r) => r.kind === "how" && r.format === f)));
  const { rows, totals } = dismissalShares(a.breakdown, b.breakdown, formats);
  if (!totals.a || !totals.b) return null;
  return (
    <PairBars
      title="How they got out"
      sub={`Share of each player's dismissals${fmt ? "" : ` in ${formatNames(formats)}`}: ${int(totals.a)} for ${names.a}, ${int(totals.b)} for ${names.b}.`}
      names={names}
      rows={rows.slice(0, 6).map((r) => ({ key: r.key, label: dismissalLabel(r.key), a: { value: r.a.pct, text: `${Math.round(r.a.pct)}%`, note: `(${int(r.a.count)})` }, b: { value: r.b.pct, text: `${Math.round(r.b.pct)}%`, note: `(${int(r.b.count)})` } }))}
    />
  );
}

/** Everything about one discipline. Nothing when neither player has a record in it. */
export function DisciplineSection({ d, a, b, names, fmt, ctx }: { d: Discipline; a: Compared; b: Compared; names: Names; fmt?: Fmt; ctx: LabelContext }) {
  const only = (c: Compared) => c.careers.filter((r) => !fmt || r.format === fmt);
  const rows = careerMeasures(only(a), only(b), d);
  const has = { a: only(a).some((c) => hasRecord(c, d)), b: only(b).some((c) => hasRecord(c, d)) };
  if (!rows.length || (!has.a && !has.b)) return null;
  const played = FORMATS.filter((f) => [a, b].some((c) => c.careers.some((r) => r.format === f && hasRecord(r, d))));
  const scope = fmt ? `${FORMAT_LABEL[fmt]}s` : `${formatNames(played)}${played.length > 1 ? " added up" : ""}`;
  const missing = !has.a ? names.a : !has.b ? names.b : null;
  // Added up, one player can have a format that the other does not.
  const lacks = fmt || missing ? [] : ([["a", a], ["b", b]] as const).flatMap(([s, c]) => {
    const without = played.filter((f) => !c.careers.some((r) => r.format === f && hasRecord(r, d)));
    return without.length ? [`${names[s]} has no ${d} record in ${formatNames(without)} here.`] : [];
  });
  return (
    <Section id={d} title={capitalise(d)} sub={`${scope}. ${missing ? `${missing} has no ${d} record here.` : [leadLine(rows, names), ...lacks].filter(Boolean).join(" ")}`}>
      <div className="space-y-6">
        <MeasureTable rows={rows} names={names} caption={`${capitalise(d)} figures of ${names.a} and ${names.b}`} />
        {missing ? null : (
          <>
            {fmt ? null : <ByFormat a={a} b={b} names={names} d={d} />}
            <Years a={a} b={b} names={names} d={d} fmt={fmt} />
            <Situations a={a} b={b} names={names} d={d} fmt={fmt} ctx={ctx} />
            {d === "batting" ? <HowOut a={a} b={b} names={names} fmt={fmt} /> : null}
          </>
        )}
      </div>
    </Section>
  );
}

const DISCIPLINES: Discipline[] = ["batting", "bowling"];

function Adjusted({ d, axes }: { d: Discipline; axes: ProfileAxisRow[] }) {
  const note = adjustedNote(d, axes);
  return note ? <p className="mt-3 text-sm text-muted">{note}</p> : null;
}

/** Percentiles against comparable players, batting and bowling apart. */
export function PercentileSection({ a, b, names, fmt, sameCohort }: { a: ProfileAxisRow[]; b: ProfileAxisRow[]; names: Names; fmt: Fmt; sameCohort: boolean }) {
  const groups = DISCIPLINES.map((d) => ({
    d,
    axes: a.filter((x) => x.discipline === d).flatMap((x) => {
      const y = b.find((o) => o.discipline === d && o.axis === x.axis);
      return y ? [{ x, y }] : [];
    }),
  })).filter((g) => g.axes.length);
  return (
    <Section
      id="percentiles"
      title={`${FORMAT_LABEL[fmt]} percentiles`}
      sub={`Where each player ranks among comparable ${FORMAT_LABEL[fmt]} players, from 0 to 100: 50 is the middle, and higher is always better.${sameCohort ? "" : " One is ranked among men and the other among women, so these are not directly comparable."}`}
    >
      {groups.length ? (
        <div className="space-y-6">
          {groups.map(({ d, axes }) => (
            <div key={d}>
              <h3 className="mb-3 text-xl font-semibold">{capitalise(d)}</h3>
              <div className={`grid grid-cols-1 gap-4 ${axes.length > 2 ? "lg:grid-cols-2" : ""}`}>
                {axes.length > 2 ? (
                  <div className="card flex flex-col p-4 sm:p-5">
                    <h4 className="sub-title">The shape of it</h4>
                    <PairKey names={names} className="mt-2" />
                    <ChartFrame label={`Radar chart of ${d} percentiles: ${axes.map(({ x, y }) => `${axisTerm(x).term} ${names.a} ${ordinal(x.percentile)}, ${names.b} ${ordinal(y.percentile)}`).join("; ")}.`} className="h-80 sm:h-[26rem]">
                      <PercentileRadar data={axes.map(({ x, y }) => ({ label: axisTerm(x).term, a: x.percentile, b: y.percentile }))} series={[{ key: "a", name: names.a }, { key: "b", name: names.b }]} />
                    </ChartFrame>
                  </div>
                ) : null}
                <PairBars
                  title="Measure by measure"
                  names={names}
                  max={100}
                  rows={axes.map(({ x, y }) => ({
                    key: x.axis,
                    label: axisTerm(x).term,
                    a: { value: x.percentile, text: ordinal(x.percentile), note: num(x.value, 1) },
                    b: { value: y.percentile, text: ordinal(y.percentile), note: num(y.value, 1) },
                  }))}
                />
              </div>
              <Adjusted d={d} axes={axes.map(({ x }) => x)} />
            </div>
          ))}
        </div>
      ) : (
        <Muted>The two players share no measure in {FORMAT_LABEL[fmt]}s: a percentile needs enough balls faced or bowled in the format.</Muted>
      )}
    </Section>
  );
}

/** Two biodata sheets in one table. */
export function BioSection({ a, b, names, styles, today }: { a: Compared; b: Compared; names: Names; styles: { a: { batting: string | null; bowling: string | null }; b: { batting: string | null; bowling: string | null } }; today: string }) {
  const facts = (c: Compared, s: "a" | "b") => {
    const pom = playerOfMatch(c.breakdown.playerOfMatch);
    const awards = c.player.bio?.awards ?? [];
    return [
      ...personFacts(c.player, styles[s], today),
      ...careerFacts(c.player),
      ...(pom ? [{ key: "pom", label: "Player of the match", value: pom.text, note: undefined }] : []),
      ...(awards.length ? [{ key: "awards", label: "Awards", value: awards.map(awardText).join("; "), note: undefined }] : []),
    ];
  };
  const [x, y] = [facts(a, "a"), facts(b, "b")];
  const order = ["fullName", "born", "birthPlace", "died", "height", "nicknames", "role", "batting", "bowling", "span", "debut-test", "debut-odi", "debut-t20i", "last-test", "last-odi", "last-t20i", "pom", "awards"];
  const cell = (list: typeof x, key: string): ReactNode => {
    const f = list.find((i) => i.key === key);
    return f ? (
      <>
        {f.value}
        {f.note ? <span className="text-muted"> · {f.note}</span> : null}
      </>
    ) : (
      <span className="text-muted">–</span>
    );
  };
  const rows = order.flatMap((key) => {
    const label = [...x, ...y].find((f) => f.key === key)?.label;
    return label ? [{ key, label }] : [];
  });
  const sources = [a, b].flatMap((c) => (c.player.bio ? [c.player.bio.source] : []));
  return (
    <Section id="biodata" title="Who they are">
      <TableWrap caption="Biodata of both players">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Fact</span>
            </th>
            <th scope="col">{names.a}</th>
            <th scope="col">{names.b}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" className="!font-normal text-muted">{r.label}</th>
              <td className="min-w-44 align-top">{cell(x, r.key)}</td>
              <td className="min-w-44 align-top">{cell(y, r.key)}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      {sources.length ? (
        <p className="mt-3 text-xs leading-relaxed text-muted">
          Biodata from{" "}
          {sources.map((s, i) => (
            <span key={s.url}>
              {i ? "; and " : ""}
              <BioCredit source={s} />
            </span>
          ))}
          . Other awards are from Wikidata (CC0). Player-of-the-match awards are counted from Cricsheet, in the matches in our data.
        </p>
      ) : null}
    </Section>
  );
}
