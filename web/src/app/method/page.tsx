import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { FORMAT_KEYS, type FormatKey, type ScoreSummary, type Thresholds } from "@/lib/contract/pipeline";
import { getDatasetMeta, listWinModels, type WinModelSummary } from "@/lib/data";
import { date, formatKeyLabel, identityNote, int, num, pct } from "@/lib/format";
import { PageHeader, Section, TableWrap } from "@/components/data";
import CalibrationChart, { type CalibrationPoint } from "@/components/charts/Calibration";
import { ChartFrame } from "@/components/charts/Charts";
import { Term } from "@/components/Term";
import { EmptyState, Stat } from "@/components/ui";
import { SHRINK_K } from "@/lib/breakdown";
import { MIN_BALLS } from "@/lib/duel";
import { FACE_BALLS } from "@/lib/face";
import { MIN_INNINGS_FIELDED } from "@/lib/fielding";
import { RANK_BALLS, RANK_OUTS } from "@/lib/getout";

export const metadata: Metadata = {
  title: "Method and data · Criclysis",
  description: "Where Criclysis's numbers come from: Cricsheet data and licence, names, biodata and photos, the refresh every 6 hours, how strengths, weaknesses and grounds are rated, who has had the better of a face to face, and how the win-probability model is validated.",
};

// Rendered per request (data cached under the dataset tag), so the build never needs the database.
export const dynamic = "force-dynamic";

const TOC: [string, string][] = [
  ["data", "Data and licence"],
  ["people", "Names, biodata and photos"],
  ["live", "Refresh and “live”"],
  ["traits", "Strengths and weaknesses"],
  ["percentiles", "Percentiles"],
  ["face-to-face", "Face to face"],
  ["get-out", "Get a player out"],
  ["face-bowler", "Face a bowler"],
  ["beat-a-team", "Beat a team"],
  ["grounds", "Grounds"],
  ["winprob", "Win probability"],
];

const THRESHOLDS: { key: keyof Thresholds; label: string; unit: string; note: string }[] = [
  { key: "minBallsSplit", label: "Batting split shown", unit: "balls faced", note: "A batting split (against a bowling type, in a phase, at a venue) is shown from this sample; below it the page says “not enough balls”." },
  { key: "minBallsBowledSplit", label: "Bowling split shown", unit: "balls bowled", note: "The same rule for bowling splits." },
  { key: "minBallsClaim", label: "Batting claim", unit: "balls faced", note: "A split needs this sample before it can become a strength or weakness." },
  { key: "minBallsBowledClaim", label: "Bowling claim", unit: "balls bowled", note: "The same rule for bowling claims." },
  { key: "minBallsCohort", label: "Batting cohort", unit: "balls faced", note: "Players with at least this many balls in the format form the batting comparison group." },
  { key: "minBallsBowledCohort", label: "Bowling cohort", unit: "balls bowled", note: "The same rule for the bowling comparison group." },
  { key: "strengthPercentile", label: "Strength", unit: "percentile or above", note: "Where a split must rank among comparable players to be called a strength." },
  { key: "weaknessPercentile", label: "Weakness", unit: "percentile or below", note: "Where a split must rank to be called a weakness." },
  { key: "teamMinMatches", label: "Team win %", unit: "decided matches", note: "A team's win percentage is shown from this many won, lost, tied or drawn matches." },
  { key: "venueMinInnings", label: "Venue average", unit: "innings", note: "A ground's first-innings average is shown from this many innings." },
];

/**
 * How ground labels made from each ground's earlier matches did on its later
 * ones. Printed by scripts/analysis/ground_ratings.py on the full archives and
 * copied here by hand; rerun it if the rules in pipeline/grounds.py change.
 */
const GROUND_CHECK_AS_OF = "2026-12-21";
const GROUND_CHECK_MATCHES = 10177;
const GROUND_CHECKS: { formatKey: FormatKey; what: string; labelled: number; right: number; gap: string }[] = [
  { formatKey: "test-m", what: "Pace or spin", labelled: 27, right: 22, gap: "44%" },
  { formatKey: "odi-m", what: "Pace or spin", labelled: 10, right: 7, gap: "46%" },
  { formatKey: "t20i-m", what: "Pace or spin", labelled: 11, right: 8, gap: "20%" },
  { formatKey: "odi-m", what: "Scoring", labelled: 8, right: 7, gap: "10%" },
  { formatKey: "t20i-m", what: "Scoring", labelled: 46, right: 40, gap: "16%" },
  { formatKey: "t20i-w", what: "Scoring", labelled: 24, right: 16, gap: "9%" },
];

function Prose({ children }: { children: ReactNode }) {
  return <div className="max-w-prose space-y-3 text-[15px] leading-relaxed text-muted [&_strong]:font-semibold [&_strong]:text-fg">{children}</div>;
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="card flex gap-4 p-4 sm:p-5">
      <span className="score grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-base text-fg" aria-hidden="true">
        {n}
      </span>
      <div className="min-w-0">
        <h3 className="sub-title">{title}</h3>
        <div className="mt-1 text-sm leading-relaxed text-muted">{children}</div>
      </div>
    </li>
  );
}

const brier = (v: number | null | undefined) => num(v, 3);
const skill = (v: number | null | undefined) => (v == null ? "–" : pct(v * 100, 0));

/** Calibration bins with a prediction and an outcome; empty bins are dropped, never drawn at zero. */
function points(s: ScoreSummary): CalibrationPoint[] {
  return (s.calibration ?? []).flatMap((c) => (c.predicted == null || c.observed == null || !c.states ? [] : [{ bin: c.bin, states: c.states, predicted: c.predicted, observed: c.observed }]));
}

function CalibrationTable({ m }: { m: WinModelSummary }) {
  const bins = [...new Set([...(m.chase.calibration ?? []), ...(m.firstInnings.calibration ?? [])].map((c) => c.bin))];
  const find = (s: ScoreSummary, bin: string) => s.calibration?.find((c) => c.bin === bin);
  const cell = (v: number | null | undefined) => (v == null ? "–" : pct(v * 100, 0));
  return (
    <TableWrap caption={`${formatKeyLabel(m.formatKey)} calibration by predicted-probability bin`}>
      <thead>
        <tr>
          <th scope="col" rowSpan={2} className="align-bottom">
            Predicted bin
          </th>
          <th scope="colgroup" colSpan={3} className="!border-b-0 !pb-0 text-center">
            Chase
          </th>
          <th scope="colgroup" colSpan={3} className="!border-b-0 !pb-0 text-center">
            First innings
          </th>
        </tr>
        <tr>
          <th scope="col" className="num">States</th>
          <th scope="col" className="num">Predicted</th>
          <th scope="col" className="num">Won</th>
          <th scope="col" className="num">States</th>
          <th scope="col" className="num">Predicted</th>
          <th scope="col" className="num">Won</th>
        </tr>
      </thead>
      <tbody>
        {bins.map((b) => {
          const c = find(m.chase, b);
          const f = find(m.firstInnings, b);
          return (
            <tr key={b}>
              <th scope="row">{b}</th>
              <td className="num">{int(c?.states)}</td>
              <td className="num">{cell(c?.predicted)}</td>
              <td className="num font-semibold">{cell(c?.observed)}</td>
              <td className="num">{int(f?.states)}</td>
              <td className="num">{cell(f?.predicted)}</td>
              <td className="num font-semibold">{cell(f?.observed)}</td>
            </tr>
          );
        })}
      </tbody>
    </TableWrap>
  );
}

function ModelCard({ m }: { m: WinModelSummary }) {
  const chase = points(m.chase);
  const first = points(m.firstInnings);
  const label = formatKeyLabel(m.formatKey);
  return (
    <article aria-labelledby={`model-${m.formatKey}`} className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={`model-${m.formatKey}`} className="text-2xl font-semibold">
          {label}
        </h3>
        <p className="text-xs text-muted">
          {int(m.testMatches)} holdout matches{m.holdoutFrom ? ` from ${date(m.holdoutFrom)}` : ""} · trained on {int(m.trainMatches)}
        </p>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-5">
        <Stat label="Chase Brier" value={brier(m.chase.brier)} sample={`vs ${brier(m.chase.baselineBrier)} baseline (skill ${skill(m.chase.skill)}) · ${int(m.chase.states)} ball states`} />
        <Stat label="First-innings Brier" value={brier(m.firstInnings.brier)} sample={`vs ${brier(m.firstInnings.baselineBrier)} baseline (skill ${skill(m.firstInnings.skill)}) · ${int(m.firstInnings.states)} ball states (every 6th)`} />
        <Stat label="Par" value={int(m.par)} unit="runs" sample={`format par; model fitted on ${int(m.matches)} matches`} />
        <Stat label="Recency half-life" value={m.halfLifeYears == null ? "None" : num(m.halfLifeYears, 0)} unit={m.halfLifeYears == null ? undefined : "years"} sample={m.halfLifeYears == null ? "every match weighted equally; the search found no gain from favouring recent ones" : "how fast older matches lose weight"} />
      </dl>
      <div className="mt-6">
        <p className="label">Calibration on the holdout</p>
        <p className="mb-2 mt-1 text-xs text-muted">
          Across: the model&apos;s predicted chance, in 10% bins. Up: how often that side actually won. On the dashed line, predictions match outcomes.
        </p>
        {chase.length || first.length ? (
          <ChartFrame
            className="h-72"
            label={`Calibration chart for the ${label} model: predicted win probability against how often that side won, for chase and first-innings states in the holdout. Points near the dashed diagonal are well calibrated.`}
            table={<CalibrationTable m={m} />}
          >
            <CalibrationChart chase={chase} firstInnings={first} />
          </ChartFrame>
        ) : (
          <p className="text-sm text-muted">This model was stored without calibration bins.</p>
        )}
      </div>
    </article>
  );
}

export default async function MethodPage() {
  const [meta, models] = await Promise.all([getDatasetMeta(), listWinModels()]);
  const t = meta?.thresholds;
  const coverage = FORMAT_KEYS.flatMap((fk) => (meta?.formats[fk] ? [meta.formats[fk]] : []));
  const cohortKeys = FORMAT_KEYS.filter((fk) => meta?.cohorts?.[fk]);
  const identity = meta?.provenance?.identity;
  const sources = Object.entries(meta?.sources ?? {});
  const holdouts = [...new Set(models.map((m) => m.holdoutFrom).filter(Boolean))] as string[];
  const has = (fk: FormatKey) => models.some((m) => m.formatKey === fk);
  const missingWomen = !has("odi-w") && !has("t20i-w");

  return (
    <div className="page">
      <PageHeader
        title="How the numbers are made"
        sub="Figures on Criclysis are computed from Cricsheet's ball-by-ball records, except career totals where Cricsheet lacks matches: those come from Wikipedia and are marked. This page explains where the data comes from, how often it changes, how strengths and weaknesses are found, how a batter and a bowler are compared, how grounds are rated, and how well the win-probability model does on matches it never saw. Every result below is read from the current build, except the check on ground ratings, which carries its own date."
      />

      <nav aria-label="On this page" className="mb-10">
        <ul className="flex flex-wrap gap-2">
          {TOC.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="btn-secondary">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Section id="data" title="Data and licence">
        <Prose>
          <p>
            Every delivery comes from{" "}
            <a href="https://cricsheet.org" className="link">
              Cricsheet
            </a>
            : the batter, bowler, runs, extras and dismissal for every ball of every international in its archive. Cricsheet publishes it under the{" "}
            <a href="https://opendatacommons.org/licenses/by/1-0/" className="link">
              Open Data Commons Attribution Licence (ODC-By 1.0)
            </a>
            , which is why every data view on this site credits it.
          </p>
          <p>
            <strong>Ball-by-ball coverage does not reach back to the start of international cricket.</strong> Splits, form and
            strategy for a career that began earlier cover only the matches from that point on.
          </p>
          <p>
            <strong>Career totals are checked, and completed, against Wikipedia.</strong> Each player&apos;s matches, runs, wickets, averages, hundreds and best
            performances are compared with the career table in their English Wikipedia article (
            <a href="https://creativecommons.org/licenses/by-sa/4.0/" className="link">
              CC BY-SA 4.0
            </a>
            ), found by ESPNcricinfo id. Where it covers more matches than Cricsheet has, that full record is shown and the article is linked. Where each has
            matches the other lacks, the higher figure is shown. Everything else, including strike rates, splits, strengths, weaknesses and strategy, uses
            only ball-by-ball data.{" "}
            <Link href="/fact-check" className="link">
              See what the last check found
            </Link>
            .
          </p>
          <p>
            <strong>There are no Afghanistan men&apos;s matches.</strong> Cricsheet&apos;s policy is to{" "}
            <a href="https://cricsheet.org/withheld-matches" className="link">
              withhold them
            </a>
            , so the site has no Afghanistan men&apos;s team, and other teams&apos; records and players&apos; splits leave out their matches against Afghanistan.
          </p>
          <p>
            Players are keyed by Cricsheet&apos;s person id, never by name, so two cricketers with the same name stay separate.
            {identity ? <> {identityNote(identity)}</> : null}
          </p>
          <p>
            <strong>Flags and team colours.</strong> Flags are from{" "}
            <a href="https://github.com/lipis/flag-icons" className="link">
              flag-icons
            </a>{" "}
            (copyright 2013 Panayiotis Lipiridis,{" "}
            <a href="https://github.com/lipis/flag-icons/blob/main/LICENSE" className="link">
              MIT licence
            </a>
            ). Sides without a national flag of their own, such as West Indies, composite XIs and Ireland (which represents the whole island), are shown
            with a badge in their colours instead. Team colours are the sides&apos; familiar kit colours, used for decoration only; no team or board logos
            are shown.
          </p>
        </Prose>

        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[1.3fr_1fr]">
          <div>
            <h3 className="sub-title mb-3">Coverage in this build</h3>
            {coverage.length ? (
              <TableWrap caption="Coverage by format">
                <thead>
                  <tr>
                    <th scope="col">Format</th>
                    <th scope="col" className="num">Matches</th>
                    <th scope="col" className="num">Players</th>
                    <th scope="col" className="num">Deliveries</th>
                    <th scope="col" className="num">First</th>
                    <th scope="col" className="num">Last</th>
                  </tr>
                </thead>
                <tbody>
                  {coverage.map((f) => (
                    <tr key={f.formatKey}>
                      <th scope="row">{formatKeyLabel(f.formatKey)}</th>
                      <td className="num font-semibold">{int(f.matches)}</td>
                      <td className="num">{int(f.players)}</td>
                      <td className="num">{int(f.deliveries)}</td>
                      <td className="num">{date(f.firstDate)}</td>
                      <td className="num">{date(f.lastDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            ) : (
              <EmptyState title="No data has been imported yet" />
            )}
            {coverage.length && !coverage.some((f) => f.gender === "female") ? (
              <p className="mt-2 text-sm text-muted">This build has no women&apos;s internationals; they appear after a refresh that imports them.</p>
            ) : null}
          </div>
          <div>
            <h3 className="sub-title mb-3">Sources</h3>
            {sources.length ? (
              <ul className="space-y-3">
                {sources.map(([id, s]) => (
                  <li key={id} className="card p-4 text-sm">
                    <p className="sub-title">
                      {s.base.startsWith("http") ? (
                        <a href={s.base} className="link">
                          {s.name}
                        </a>
                      ) : (
                        s.name
                      )}
                    </p>
                    <p className="mt-1 leading-relaxed text-muted">{s.role}</p>
                    <p className="mt-2 text-xs text-muted">
                      <span className="font-semibold text-fg">Licence:</span> {s.licence}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">The build did not record its sources.</p>
            )}
          </div>
        </div>
      </Section>

      <Section
        id="people"
        title="Names, biodata and photos"
        sub="These are not Cricsheet data. They come from Wikipedia, Wikidata and Wikimedia Commons, and no batting, bowling or match figure is worked out from them."
      >
        <Prose>
          <p>
            <strong>How a player is found.</strong> By id, never by name. Cricsheet&apos;s people register gives each player&apos;s ESPNcricinfo id, and{" "}
            <a href="https://www.wikidata.org" className="link">
              Wikidata
            </a>{" "}
            links that id to the player&apos;s Wikipedia article and image. An id that leads to more than one Wikidata entry is left out rather than guessed.
          </p>
          <p>
            <strong>Names.</strong> Cricsheet names most players as a scorecard does, such as &ldquo;JE Root&rdquo;. The site shows the name people use,
            &ldquo;Joe Root&rdquo;. It is the title of the player&apos;s English Wikipedia article or, without an article, the name on their Wikidata entry. For
            anyone else we use the full name we have, if it is short enough to show. Where we have only initials, they stay. Search accepts either name, and
            suggests players with the same surname when it finds no exact match.
          </p>
          <p>
            <strong>Biodata.</strong> Dates and places of birth, heights, nicknames, debuts, last matches and domestic teams are read from the fact box in the
            player&apos;s English Wikipedia article (
            <a href="https://creativecommons.org/licenses/by-sa/4.0/" className="link">
              CC BY-SA 4.0
            </a>
            ). So are a team&apos;s captains, coach, ICC status and best results at world tournaments. A value that cannot be read plainly is left out, and so is a
            date that our own matches show to be wrong, such as a debut after a match the player had already played. A team&apos;s world titles are compared with
            the finals we have. The rest cannot be checked against match data, and Wikipedia can be wrong or out of date. Each page links the article and says
            when it was read.
          </p>
          <p>
            <strong>Awards.</strong> Awards such as Wisden Cricketer of the Year come from Wikidata, which does not list every award. Player-of-the-match awards
            are counted from Cricsheet, so they cover only the matches we have.
          </p>
          <p>
            <strong>Photos.</strong> They come from{" "}
            <a href="https://commons.wikimedia.org" className="link">
              Wikimedia Commons
            </a>
            . The picture in the player&apos;s Wikipedia article is tried first, then the one on Wikidata. We take the first that is not a wide shot, because the
            middle of a wide action photo can be the crowd instead of the player. If there are only wide ones, the photo is shown whole. Only images released
            under CC0, into the public domain, or under CC BY, CC BY-SA or the Government Open Data Licence – India are used, each credited with its author and
            licence and linked to the file&apos;s page on Commons. The site fetches a photo once and keeps a copy for up to 30 days, because Commons turns some
            browsers away. A player without a usable photo is shown with their initials.
          </p>
        </Prose>
      </Section>

      <Section id="live" title="The refresh and what &ldquo;live&rdquo; means">
        <Prose>
          <p>
            Criclysis has <strong>no live-score API</strong>, uses no API keys and scrapes no websites. &ldquo;Live&rdquo; means two things:
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              <strong>A refresh every 6 hours.</strong> A scheduled GitHub Action downloads Cricsheet&apos;s public files four times a day. When they have
              changed, it rebuilds every aggregate and the win-probability models, and updates the database in small, hash-checked steps. A match appears
              here within hours of Cricsheet publishing it.
              If any step fails, the site keeps serving the previous build.
            </li>
            <li>
              <strong>Replays.</strong> Any match with ball-by-ball data can be played back one delivery at a time, with the scoreboard, win probability,
              projected and par scores, and each batter&apos;s record against the bowling. Replays are real matches; nothing is simulated.
            </li>
          </ol>
          <p>
            Player context in a replay (strengths, weaknesses and matchups) uses career figures as of the build date, so for older matches it includes
            what happened afterwards.
          </p>
        </Prose>
        {meta ? (
          <dl className="card mt-6 grid grid-cols-1 gap-x-6 gap-y-4 p-5 sm:grid-cols-3">
            <Stat label="Data runs to" value={<time dateTime={meta.dataAsOf}>{date(meta.dataAsOf)}</time>} sample="the latest match in this build" />
            <Stat label="Built" value={<time dateTime={meta.generatedAt}>{date(meta.generatedAt)}</time>} sample={`build ${meta.buildId}`} />
            <Stat label="Imported" value={meta.importedAt ? <time dateTime={meta.importedAt}>{date(meta.importedAt)}</time> : "–"} sample="into the database" />
          </dl>
        ) : null}
      </Section>

      <Section
        id="traits"
        title="Strengths and weaknesses"
        sub="A raw split is not a finding. A batter's average against one bowling type means little until you know what they average overall, and how other players of the same standing fare against the same bowling."
      >
        <ol className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Step n={1} title="Split every ball">
            Each player&apos;s balls are split by bowling type and family, phase of the innings, time at the crease, opposition, venue,{" "}
            <a href="#grounds" className="link">
              how the ground has played
            </a>
            , home or away, chasing or setting, batting position, and the individual bowlers or batters faced.
            {t ? ` Batting splits are shown from ${int(t.minBallsSplit)} balls faced and bowling splits from ${int(t.minBallsBowledSplit)} balls bowled.` : ""}{" "}
            Splits about the match (opponent, country, ground, year) count every dismissal. Splits about the ball (bowling type, phase) count only dismissals while
            facing it, so a run-out at the other end is left out of those.
          </Step>
          <Step n={2} title="Choose a comparable cohort">
            Players are compared only with players of the same gender in the same format, never across men&apos;s and women&apos;s cricket.
            {t ? ` The cohort is everyone with at least ${int(t.minBallsCohort)} balls faced (batting) or ${int(t.minBallsBowledCohort)} balls bowled (bowling).` : ""}
          </Step>
          <Step n={3} title="Shrink small samples">
            Each split is pulled towards the player&apos;s own overall figure in proportion to how few balls it rests on, so a short spell against one type of
            bowling cannot produce an extreme claim.
          </Step>
          <Step n={4} title="Rank the change, not the raw number">
            The ranking is of the change from the player&apos;s own baseline, against how much the rest of the cohort changes in the same split. That asks
            the useful question: relative to how good this player is, are they better or worse against this?
          </Step>
          <Step n={5} title="Apply the thresholds">
            {t
              ? `A claim needs ${int(t.minBallsClaim)} balls faced or ${int(t.minBallsBowledClaim)} bowled, a clear change from the player's baseline, and a rank at or above the ${num(t.strengthPercentile, 0)}th percentile (strength) or at or below the ${num(t.weaknessPercentile, 0)}th (weakness).`
              : "A claim needs a minimum sample, a clear change from the player's baseline, and a rank in the tail of the cohort."}{" "}
            Too-small cohorts produce no claim at all.
          </Step>
          <Step n={6} title="Show the evidence">
            Every claim carries its value, the player&apos;s baseline, the cohort median, the percentile and the balls behind it. Confidence rises with the
            sample relative to the claim threshold.
          </Step>
        </ol>

        {t ? (
          <div className="mt-8">
            <h3 className="sub-title mb-3">Sample thresholds in this build</h3>
            <TableWrap caption="Sample thresholds">
              <thead>
                <tr>
                  <th scope="col">Rule</th>
                  <th scope="col" className="num">Value</th>
                  <th scope="col">Unit</th>
                  <th scope="col" className="min-w-72">What it does</th>
                </tr>
              </thead>
              <tbody>
                {THRESHOLDS.map((r) => (
                  <tr key={r.key}>
                    <th scope="row">{r.label}</th>
                    <td className="num font-semibold">{num(t[r.key], 0)}</td>
                    <td className="whitespace-nowrap text-muted">{r.unit}</td>
                    <td className="text-muted">{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        ) : null}

        {cohortKeys.length ? (
          <div className="mt-8">
            <h3 className="sub-title mb-3">Cohort sizes</h3>
            <TableWrap caption="Cohort sizes by format">
              <thead>
                <tr>
                  <th scope="col">Format</th>
                  <th scope="col" className="num">Batters</th>
                  <th scope="col" className="num">Bowlers</th>
                  <th scope="col" className="num">Median batting avg</th>
                  <th scope="col" className="num">Median economy</th>
                </tr>
              </thead>
              <tbody>
                {cohortKeys.map((fk) => {
                  const c = meta!.cohorts![fk]!;
                  return (
                    <tr key={fk}>
                      <th scope="row">{formatKeyLabel(fk)}</th>
                      <td className="num font-semibold">{int(c["batting.average"]?.n)}</td>
                      <td className="num font-semibold">{int(c["bowling.economy"]?.n)}</td>
                      <td className="num">{num(c["batting.average"]?.p50)}</td>
                      <td className="num">{num(c["bowling.economy"]?.p50)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
            <p className="mt-2 text-sm text-muted">
              The players who meet the cohort thresholds above, per format; medians are of those players&apos; career figures. A dash means no cohort
              for that discipline in this build.
            </p>
          </div>
        ) : null}
      </Section>

      <Section id="percentiles" title="Percentiles on profiles and the Compare page">
        <Prose>
          <p>
            A <Term id="percentile">percentile</Term> says where a player&apos;s figure in one format, over all the balls we have, ranks among the cohort
            described above. 50 is the middle. Higher is always better, also for measures where a low figure is good, such as <Term id="economy">economy rate</Term>.
          </p>
          <p>
            <strong>Batting and bowling are ranked apart,</strong> because the comparison is with different players: batters who have faced enough balls, and
            bowlers who have bowled enough. The two are never added together.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Batting:</strong> batting average, strike rate, average against pace and against spin, balls per dismissal, boundary % and dot-ball %.
            </li>
            <li>
              <strong>Bowling:</strong> bowling average, economy rate, bowling strike rate, average against right-handers and against left-handers, and dot-ball %.
            </li>
          </ul>
          <p>
            <strong>Four of them cover only part of a record:</strong> the averages against pace, against spin, to right-handers and to left-handers. A few
            lucky balls can move those a long way, so each is pulled towards the player&apos;s overall average before it is ranked, and the same is done for everyone in
            the cohort. With {SHRINK_K.batting} balls faced, or {SHRINK_K.bowling} bowled, the two count equally; with fewer, the overall average counts for more. The page shows
            the average itself, so a good one from a few balls can rank low.
            {t ? ` They need ${int(t.minBallsSplit)} balls faced or ${int(t.minBallsBowledSplit)} bowled.` : ""}
          </p>
          <p>
            {t ? `A player is ranked from ${int(t.minBallsClaim)} balls faced or ${int(t.minBallsBowledClaim)} bowled in the format. ` : ""}
            Compare shows only the measures that both players have, in one format. A man and a woman are each ranked among their own cohort, so their
            percentiles do not compare directly.
          </p>
        </Prose>
      </Section>

      <Section id="fielding" title="Fielding and wicketkeeping" sub="A count of what the scorecards credit to a player. It is not a rating of everything they do in the field.">
        {/* The rules are pipeline/fielding.py and web/src/lib/fielding.ts. */}
        <Prose>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>What counts.</strong> Cricsheet names who took each catch, made each stumping and had a part in each run-out. Caught and bowled is a catch. What
              a substitute did is left out, and so are Super Overs. When a run-out names two players, both are credited. When no name is given, nobody is.
            </li>
            <li>
              <strong>How players are ranked.</strong> By catches for each innings their side bowled in, because a Test has two. It takes {int(MIN_INNINGS_FIELDED)} such
              innings. Wicketkeepers are ranked by catches and stumpings, and only against other wicketkeepers.
            </li>
            <li>
              <strong>Who is a wicketkeeper.</strong> The data does not say who kept in a match. We go by the player&apos;s listed role or, without one, by a stumping.
              A player listed as something else who has made a stumping has done both jobs, and is not ranked. A keeper&apos;s catches can include some taken in the field.
            </li>
            <li>
              <strong>What is missing.</strong> Dropped catches, runs saved and where a player stood. A slip fielder gets more chances than one on the boundary, and
              we can&apos;t allow for that. So there is no map of where anyone fields.
            </li>
            <li>
              <strong>Lists and leaders.</strong> Where a career record from Wikipedia is shown, its catches and stumpings are used when they are higher than ours.
              Profiles show both, apart.
            </li>
          </ul>
        </Prose>
      </Section>

      <Section
        id="face-to-face"
        title="Face to face: who has had the better of it"
        sub="Every batter's record against every bowler comes from the balls that one bowled to the other. The verdict asks one question: for the runs scored, has the bowler got the batter out more or less often than both records suggest?"
      >
        {/* The rules are lib/duel.ts (MIN_BALLS, STEADY, EDGE, RARE) and the counting is pipeline/aggregate.py (_add_meetings). */}
        <ol className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Step n={1} title="Count the balls between them">
            A <Term id="ballFaced">ball faced</Term> is any ball except a wide; a no-ball counts. Runs are those off the bat, so byes, leg byes and wides are left
            out. A dismissal counts only when the bowler gets the wicket. A run-out never does; a stumping does, even off a wide. Super Overs are left out.
          </Step>
          <Step n={2} title="Look up what is usual for each">
            We take the batter&apos;s average against all bowlers in that format, and the bowler&apos;s average against all batters. Each is pulled towards the
            average of the whole format, as if the player had ten more dismissals or wickets at that average. A short career then cannot decide the answer.
          </Step>
          <Step n={3} title="Work out the expected dismissals">
            The average to expect from the pair is the batter&apos;s times the bowler&apos;s, divided by the format&apos;s. The runs scored, divided by that, are the{" "}
            <Term id="expectedDismissals">expected dismissals</Term>. This is done for each format and added up.
          </Step>
          <Step n={4} title="Compare with what happened">
            Fewer dismissals than expected is good for the batter, more is good for the bowler. A side is on top when chance alone would open such a gap less than 1
            time in 10. It has a slight edge when one number is at least a quarter bigger than the other, after half a dismissal is added to both so that a pair without
            one can be compared. Anything closer is honours even. Below {int(MIN_BALLS)} balls it is too early to say.
          </Step>
        </ol>
        <div className="mt-6">
          <Prose>
            <h3 className="sub-title text-fg">What this cannot tell you</h3>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>It does not say who is the better player.</strong> It says who has done better in this match-up than their own record suggests.
              </li>
              <li>
                <strong>It is no forecast.</strong> We split the meetings of about 4,800 pairs in two. Whoever had been ahead in the first half did hardly any better in the
                second than the players&apos; own records suggest.
              </li>
              <li>
                <strong>It does not look at the speed of scoring.</strong> The strike rate is shown beside the verdict, but plays no part in it.
              </li>
              <li>
                <strong>Some meetings are missing.</strong> Matches without ball-by-ball data are not there. In a format where the batter has no record on this
                site, which takes 60 balls faced, 240 balls bowled or 5 wickets, you see only the totals. If the bowler has none there either, the meetings are not shown.
              </li>
              <li>
                <strong>We know the result of each ball, not the ball itself.</strong> The data does not record where it pitched, how fast it was or what it did.
              </li>
            </ul>
          </Prose>
        </div>
      </Section>

      <Section
        id="get-out"
        title="Get a player out: what counts as a weakness"
        sub="The plan on the Strategy page puts grounds, bowling and moments in order, from the hardest for the batter to the easiest. It says what has happened, not what will happen."
      >
        {/* The rules are lib/getout.ts (RANK_BALLS, RANK_OUTS, STEADY, LEVEL, RARE) and components/strategy/getout/model.ts (LUCK_ONLY). */}
        <Prose>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Hard or easy.</strong> A kind of ground or bowling is hard when the batter&apos;s average there is at least 10% below usual, and easy when it is
              at least 10% above. Each is first pulled towards the usual, as if it had five more dismissals at the batter&apos;s own average, so a handful of
              cheap wickets does not beat a long record. Below {RANK_BALLS} balls or {RANK_OUTS} dismissals it is not ranked.
            </li>
            <li>
              <strong>Clear gap, or may be luck.</strong> Something always comes first in a list, even by luck. A gap is called clear only when luck alone would put
              one like it there less than 1 time in 10. We tested the rule on 258 records of 2,000 balls or more. With the same wickets dealt out at
              random, about 6% of them showed a clear weakness against a type of bowling; as they really happened, about 15% did. Most steps are therefore marked “May be luck”.
            </li>
            <li>
              <strong>Similar batters</strong> are everyone with 300 balls or more in the format, in two groups: those who mostly bat in the top seven, and those below.
            </li>
            <li>
              <strong>What makes no difference.</strong> We tested whether some batters get out more on a certain ball of the over, or after a dot ball or a
              boundary. They differ only as much as luck would make them. How long a batter has been in, and pace against spin, do tell batters apart.
            </li>
            <li>
              <strong>We know the result of each ball, not where it pitched.</strong> Bowled and lbw are the exception that helps: the ball hit the stumps, or was
              going to.
            </li>
          </ul>
        </Prose>
      </Section>

      <Section
        id="face-bowler"
        title="Face a bowler: what is special to one bowler"
        sub="Every bowler goes for more runs at the death, so a plain average would call the death overs everyone's weakness. We ask what is left over."
      >
        {/* The rules are lib/face.ts (FACE_BALLS, FACE_WICKETS, SWING) and the tests are written up in docs/ARCHITECTURE.md. */}
        <Prose>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>What to expect.</strong> For each phase, hand and kind of ground we take what similar bowlers do there, pace or spin, and scale it to this
              bowler&apos;s own record. When we do not know which of the two someone bowls, we take all bowlers instead, and the plan says so. The plan speaks only of the gap between that and what happened. Below {FACE_BALLS} balls a part is not judged.
            </li>
            <li>
              <strong>Good and bad days.</strong> From one innings to the next a bowler&apos;s runs swing about twice as much as the balls alone would make them,
              because the pitch and the batters change. A gap in the runs has to be wide enough to allow for that.
            </li>
            <li>
              <strong>What we do not say.</strong> We tested whether some bowlers strike more in one phase, one over of a spell, on one ball of the over, or
              against a new batter. They differ there only as much as luck would make them. So “Get through your first 20 balls” is said of all pace bowlers, all
              spinners or, for a bowler of unknown style, all bowlers together, and only in a format where it holds: in Tests, for example, but not in T20 internationals.
            </li>
          </ul>
        </Prose>
      </Section>

      <Section id="beat-a-team" title="Beat a team: adding up a side" sub="The plan is for the players a side has now, not for its name.">
        {/* The rules are lib/beat.ts; who is in the side is lib/data/beat.ts (LAST_MATCHES, MIN_PLAYED). */}
        <Prose>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>The side</strong> is everyone who batted or bowled in at least two of its last ten matches in the format. We do not know who is injured, rested
              or newly picked. Their figures are from their whole careers in the format.
            </li>
            <li>
              <strong>Never one pot.</strong> A side that sends its best batters against spin would look good against spin. So each player is compared with their own
              record first, and only the differences are added up. “Their own records suggest 50” means: if every batter had done against this bowling what they do
              overall.
            </li>
            <li>
              <strong>Why a side&apos;s gaps are clearer.</strong> One batter has 30 dismissals against a type of bowling, a side has 100 or more. The rule for “clear
              gap” is the same. We tested it on 28 sides: with the same wickets dealt out at random, 7% of them showed a clear weakness against a kind of bowling; as
              they really fell, 36% did.
            </li>
            <li>
              <strong>Match-ups</strong> use the rules of the <a href="#face-to-face" className="link">face to face</a>.
            </li>
          </ul>
        </Prose>
      </Section>

      <Section
        id="grounds"
        title="How grounds are rated"
        sub="Cricsheet does not record the pitch or where the ball landed, so nothing here is a pitch report. Labels such as “spin-friendly” and “high-scoring” are worked out from the results of the matches played at the ground."
      >
        <Prose>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Pace or spin.</strong> We take the runs per wicket of the pace bowlers at a ground and of the spin bowlers there, and compare the two
              with the same comparison at a typical ground in the format. A ground is spin-friendly when spin has done better there, against pace, than it
              usually does. Only bowlers whose style is known are counted.
            </li>
            <li>
              <strong>Scoring.</strong> We compare the runs made at a ground with what the same teams usually make from as many balls in the same years. The
              years matter because scoring has risen, so an old ground should not look slow for its age. The teams matter because some grounds mostly host
              stronger sides than others.
            </li>
            <li>
              <strong>Small samples.</strong> Every figure is pulled towards normal, and more so when a ground has few matches. A pace-or-spin label needs
              about 40 wickets by each kind of bowler, or more of one to make up for fewer of the other. A scoring label needs 8 matches.
            </li>
            <li>
              <strong>Labels.</strong> After that pull, a ground takes a side when it is about 7% away from normal for pace or spin, or about 4% for
              scoring. In between it is called even, or average-scoring.
            </li>
          </ul>
          <p>
            Men&apos;s and women&apos;s matches are rated separately, and so is each format: a ground can be spin-friendly in Tests and not in T20Is.
          </p>
        </Prose>

        <h3 className="sub-title mb-2 mt-8">Do the labels hold up?</h3>
        <Prose>
          <p>
            To find out, we labelled each ground from the earlier half of its matches and then looked at the later half. If labels were only luck, about half
            would land on the wrong side. This used {int(GROUND_CHECK_MATCHES)} matches up to {date(GROUND_CHECK_AS_OF)}.
          </p>
        </Prose>
        <div className="mt-4">
          <TableWrap caption="Ground labels from earlier matches, checked against later matches">
            <thead>
              <tr>
                <th scope="col">Format</th>
                <th scope="col">Label</th>
                <th scope="col" className="num">Right side later</th>
                <th scope="col" className="num">Gap later</th>
              </tr>
            </thead>
            <tbody>
              {GROUND_CHECKS.map((c) => (
                <tr key={c.formatKey + c.what}>
                  <th scope="row">{formatKeyLabel(c.formatKey)}</th>
                  <td>{c.what}</td>
                  <td className="num font-semibold">
                    {int(c.right)} of {int(c.labelled)}
                  </td>
                  <td className="num">{c.gap}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <p className="mt-2 max-w-prose text-sm text-muted">
            &ldquo;Right side later&rdquo; counts the labelled grounds that landed on the side of their label. &ldquo;Gap later&rdquo; is how far apart the two kinds of ground were in the later matches: how much better spin did, against pace, at grounds
            labelled spin-friendly than at grounds labelled pace-friendly, or how many more runs came at high-scoring grounds than at low-scoring ones.
          </p>
        </div>

        <Prose>
          <h3 className="sub-title mt-8 text-fg">What this cannot tell you</h3>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Some formats have no label.</strong> Scoring labels for men&apos;s Tests, and pace-or-spin labels for women&apos;s T20Is, did not hold up
              in this check, so we do not show them. Women&apos;s ODIs and Tests have too few matches at each ground to check at all.
            </li>
            <li>
              <strong>Pace or spin in ODIs and T20Is is weaker evidence.</strong> Few grounds clear the bar, and for men&apos;s T20Is the 8 of 11 above could
              still be luck. Read those labels as a lean, not a rule.
            </li>
            <li>
              <strong>A label covers every match on record.</strong> It does not know about a relaid pitch, the weather, or the pitch for the next match. It also
              reflects who bowled there: a home side with great spinners makes its own ground look better for spin.
            </li>
            <li>
              <strong>The check is a little generous.</strong> We chose the minimums above after looking at these same matches.
            </li>
          </ul>
        </Prose>
      </Section>

      <Section id="winprob" title="Win probability, projected score and par">
        <Prose>
          <p>
            The model is learned from Cricsheet history; nothing in it is tuned by hand. It knows only the state of the match (runs, balls and wickets),
            not team strength, conditions or the players at the crease.
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              <strong>Resources.</strong> For a side with a given number of legal balls left and wickets down, how many more runs do teams usually score? A
              Duckworth-Lewis-style curve is fitted for each wicket count from every completed first innings. It gives the projected score, and the spread of
              real outcomes around it gives the range shown with the projection.
            </li>
            <li>
              <strong>The chase.</strong> A logistic regression on how much of the remaining resources the target still demands (the log of runs needed over
              expected runs), with terms for the share of the innings left and wickets lost.
            </li>
            <li>
              <strong>The first innings.</strong> There is no target yet, so the model takes the spread of possible final totals from the resources curve and
              asks the chase model how often each would be defended.
            </li>
            <li>
              <strong>Par</strong> is the first-innings total that gives the side batting first an even chance. A ground&apos;s par shifts by how much more or
              less teams score there, shrunk towards the format par where a ground has few matches.
            </li>
          </ol>
          <p>
            Win probability, projected score and par are shown only for ODIs and T20Is played over their full scheduled overs and not decided by a rain
            rule; otherwise the page says why they are missing.
          </p>
        </Prose>

        <h3 className="sub-title mb-2 mt-8">Validation on matches the model never saw</h3>
        <Prose>
          <p>
            Each model is trained on matches before {holdouts.length === 1 ? date(holdouts[0]) : "its holdout date"} and scored on the
            later matches: every ball state of each chase, and every sixth ball state of each first innings. The <strong>Brier score</strong> is the mean squared error of the probability, so lower is better. The <strong>baseline</strong> is
            a constant forecast: how often the side batting first, or chasing, won in the training matches. <strong>Skill</strong> is 1 &minus; Brier &divide;
            baseline. The published model is then refitted on every match, including the holdout.
          </p>
          <p>
            Ball states within one match are strongly related, so the effective sample is closer to the number of holdout matches than to the number of
            states. First-innings skill is lower for a real reason: at the halfway point nobody knows how the chase will go.
          </p>
        </Prose>

        {models.length ? (
          <>
            <div className="mt-5">
              <TableWrap caption="Win-probability validation by format">
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col" className="num">Holdout matches</th>
                    <th scope="col" className="num">Chase Brier</th>
                    <th scope="col" className="num">Baseline</th>
                    <th scope="col" className="num">Skill</th>
                    <th scope="col" className="num">1st-inns Brier</th>
                    <th scope="col" className="num">Baseline</th>
                    <th scope="col" className="num">Skill</th>
                    <th scope="col" className="num">Par</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((m) => (
                    <tr key={m.formatKey}>
                      <th scope="row">
                        {formatKeyLabel(m.formatKey)}
                        {m.holdoutFrom ? <span className="block text-xs font-normal text-muted">from {date(m.holdoutFrom)}</span> : null}
                      </th>
                      <td className="num">{int(m.testMatches)}</td>
                      <td className="num font-semibold">{brier(m.chase.brier)}</td>
                      <td className="num text-muted">{brier(m.chase.baselineBrier)}</td>
                      <td className="num">{skill(m.chase.skill)}</td>
                      <td className="num font-semibold">{brier(m.firstInnings.brier)}</td>
                      <td className="num text-muted">{brier(m.firstInnings.baselineBrier)}</td>
                      <td className="num">{skill(m.firstInnings.skill)}</td>
                      <td className="num">{int(m.par)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
              {missingWomen ? <p className="mt-2 text-sm text-muted">This build has no women&apos;s win models; they are fitted when women&apos;s matches are imported.</p> : null}
            </div>
            <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
              {models.map((m) => (
                <ModelCard key={m.formatKey} m={m} />
              ))}
            </div>
          </>
        ) : (
          <div className="mt-5">
            <EmptyState title="No win-probability models in this build">Models are fitted when ODI or T20I matches are imported.</EmptyState>
          </div>
        )}
      </Section>

      <p className="mt-12 text-sm text-muted">
        Questions about a number?{" "}
        <Link href="/matches" className="link">
          Every match
        </Link>{" "}
        links to its full scorecard, built from the same records.
      </p>
    </div>
  );
}
