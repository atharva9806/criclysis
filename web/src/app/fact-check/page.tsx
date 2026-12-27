/**
 * The fact check of the current build: every check it had to pass, how our
 * career totals compare with Wikipedia's, how many official matches we hold
 * and where the sources disagree. Everything is read from the build's
 * manifest (pipeline/audit.py, pipeline/records.py), so the page is as fresh
 * as the data.
 */
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { FIGURE_LABEL, RECORD_GROUPS, coverageRows, recordGroups, totals } from "@/lib/quality";
import type { Quality, QualityCheck, RecordDisagreement } from "@/lib/contract/pipeline";
import { getDatasetMeta } from "@/lib/data";
import { FORMAT_LABEL, date, formatKeyLabel, genderWord, int, num, plural } from "@/lib/format";
import { EmptyState, Stat, StatGrid } from "@/components/ui";
import { Muted, PageHeader, Section, TableWrap } from "@/components/data";

// Rendered on demand: the build must not need the database.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fact check · Criclysis",
  description: "How every refresh of Criclysis is checked: totals worked out twice, career records compared with Wikipedia, and the matches still missing.",
};

const pct = (part: number, whole: number) => (whole ? (100 * part) / whole : 0);
/** One decimal, but never "100%" for something short of it, nor "0%" for something. */
const share = (part: number, whole: number) => {
  const p = pct(part, whole);
  if (part && p < 0.1) return "under 0.1%";
  if (part < whole && p > 99.9) return "over 99.9%";
  return `${num(p, p === 100 || p === 0 ? 0 : 1)}%`;
};

function Passed({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-semibold ${ok ? "text-positive" : "text-warning"}`}>
      <span aria-hidden="true">{ok ? "✓" : "!"}</span>
      {children}
    </span>
  );
}

function Checks({ checks }: { checks: QualityCheck[] }) {
  return (
    <TableWrap caption="Checks of the current build">
      <thead>
        <tr>
          <th scope="col">What is checked</th>
          <th scope="col" className="num">Checked</th>
          <th scope="col" className="num">Wrong</th>
          <th scope="col">Result</th>
        </tr>
      </thead>
      <tbody>
        {checks.map((c) => (
          <tr key={c.key}>
            <th scope="row" className="!font-normal">{c.label}</th>
            <td className="num">{int(c.checked)}</td>
            <td className="num font-semibold">{int(c.failed)}</td>
            <td>
              <Passed ok={!c.failed}>{!c.failed ? "All correct" : c.kind === "records" ? "Gaps on Wikipedia" : "Slips in the source"}</Passed>
            </td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

function Records({ records }: { records: NonNullable<Quality["records"]> }) {
  const rows = recordGroups(records);
  return (
    <>
      <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {RECORD_GROUPS.map((g) => (
          <li key={g.key} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="h-3 w-3 rounded-[3px]" style={{ background: g.color }} />
            {g.label}
          </li>
        ))}
      </ul>
      <div className="card space-y-5 p-4 sm:p-5">
        {rows.map((r) => (
          <div key={r.format}>
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold">{FORMAT_LABEL[r.format]}</span>
              <span className="text-xs text-muted">{int(r.total)} careers compared</span>
            </p>
            <div className="mt-1.5 flex h-6 gap-0.5 overflow-hidden rounded-[4px]" role="img" aria-label={`${FORMAT_LABEL[r.format]}: ${r.groups.map((g) => `${g.label.toLowerCase()} ${int(g.count)}`).join(", ")}.`}>
              {r.groups.filter((g) => g.count).map((g) => (
                <div key={g.key} style={{ width: `${pct(g.count, r.total)}%`, background: g.color }} title={`${g.label}: ${int(g.count)}`} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <TableWrap caption="Career records compared with Wikipedia" className="mt-4">
        <thead>
          <tr>
            <th scope="col">Result</th>
            {rows.map((r) => (
              <th key={r.format} scope="col" className="num">{FORMAT_LABEL[r.format]}</th>
            ))}
            <th scope="col">What the site shows</th>
          </tr>
        </thead>
        <tbody>
          {RECORD_GROUPS.map((g, i) => (
            <tr key={g.key}>
              <th scope="row" className="!font-normal">{g.label}</th>
              {rows.map((r) => (
                <td key={r.format} className="num">{int(r.groups[i].count)}</td>
              ))}
              <td className="min-w-56 text-muted">{g.shows}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </>
  );
}

function Coverage({ coverage }: { coverage: NonNullable<Quality["coverage"]> }) {
  const rows = coverageRows(coverage);
  return (
    <TableWrap caption="International matches held, by format">
      <thead>
        <tr>
          <th scope="col">Format</th>
          <th scope="col" className="min-w-40">Share we have</th>
          <th scope="col" className="num">Held</th>
          <th scope="col" className="num">Official</th>
          <th scope="col" className="num">Missing</th>
          <th scope="col">Between</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, c }) => (
          <tr key={key}>
            <th scope="row">{formatKeyLabel(key)}</th>
            <td>
              <span className="flex items-center gap-3">
                <span aria-hidden="true" className="block h-2.5 min-w-20 flex-1 overflow-hidden rounded-full bg-surface-3">
                  <span className="wipe block h-2.5 rounded-full" style={{ width: `${pct(c.held, c.official)}%`, background: "var(--chart-1)" }} />
                </span>
                <span className="w-14 text-right font-semibold tabular-nums">{share(c.held, c.official)}</span>
              </span>
            </td>
            <td className="num">{int(c.held)}</td>
            <td className="num">{int(c.official)}</td>
            <td className="num">{int(c.official - c.held)}</td>
            <td className="whitespace-nowrap text-muted">
              {date(c.firstDate)} and {date(c.lastDate)}
            </td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

const figure = (key: string, v: number) => (/Avg$/.test(key) ? num(v) : int(v));

function DisagreementTable({ rows, caption }: { rows: RecordDisagreement[]; caption: string }) {
  return (
    <TableWrap caption={caption}>
      <thead>
        <tr>
          <th scope="col">Player</th>
          <th scope="col">Format</th>
          <th scope="col" className="num">Matches: ours</th>
          <th scope="col" className="num">Wikipedia</th>
          <th scope="col">What differs (ours, then Wikipedia)</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((d) => (
          <tr key={`${d.slug}-${d.format}`}>
            <th scope="row">
              <Link href={`/players/${d.slug}`} className="link-quiet font-semibold">
                {d.name}
              </Link>
            </th>
            <td className="whitespace-nowrap">
              {genderWord(d.gender)}&apos;s {FORMAT_LABEL[d.format]}
            </td>
            <td className="num">{int(d.matches[0])}</td>
            <td className="num">
              <a href={d.url} className="link">
                {int(d.matches[1])}
              </a>
            </td>
            <td className="min-w-64">
              {Object.entries(d.figures).map(([k, [a, b]]) => `${FIGURE_LABEL[k] ?? k} ${figure(k, a)} / ${figure(k, b)}`).join(", ")}
            </td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

const FIRST = 15;

function Disagreements({ rows, what }: { rows: RecordDisagreement[]; what: string }) {
  if (!rows.length) return <Muted>None in this build.</Muted>;
  const sorted = [...rows].sort((a, b) => b.matches[0] - a.matches[0] || a.name.localeCompare(b.name));
  return (
    <>
      <DisagreementTable rows={sorted.slice(0, FIRST)} caption={`${what}, most matches first`} />
      {sorted.length > FIRST ? (
        <details className="group mt-4">
          <summary className="btn-secondary inline-flex cursor-pointer">
            Show the other {int(sorted.length - FIRST)}
          </summary>
          <div className="mt-4">
            <DisagreementTable rows={sorted.slice(FIRST)} caption={`${what}, the others`} />
          </div>
        </details>
      ) : null}
    </>
  );
}

function SourceSlips({ checks }: { checks: QualityCheck[] }) {
  const items = checks.filter((c) => c.kind === "source").flatMap((c) => c.examples.map((e) => ({ ...e, key: `${c.key}-${e.match}-${e.detail}` })));
  if (!items.length) return <Muted>None in this build.</Muted>;
  return (
    <ul className="card divide-y divide-line text-sm">
      {items.map((e) => (
        <li key={e.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
          <span>{e.detail[0].toUpperCase() + e.detail.slice(1)}.</span>
          {e.match ? (
            <Link href={`/matches/${e.match}`} className="link whitespace-nowrap">
              {e.date ? `Match of ${date(e.date)}` : "The match"}
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export default async function FactCheckPage() {
  const meta = await getDatasetMeta();
  const q = meta?.quality ?? null;
  const t = totals(q);
  return (
    <div className="page">
      <PageHeader
        eyebrow="Fact check"
        title="Is the data right?"
        sub="Every time the data is refreshed, every total is worked out a second way and every career is compared with the player's record on Wikipedia. A build with a wrong sum is not published. This page shows the result for the data you are looking at now."
      />
      {!q || !t ? (
        <EmptyState title="No fact check yet">The current data was built before the fact check was added. It will appear here after the next refresh.</EmptyState>
      ) : (
        <>
          <StatGrid className="mb-10 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Sums checked" value={int(t.checked)} sample={`${plural(t.wrongSums, "wrong sum")} in our own arithmetic`} />
            <Stat label="Careers compared" value={int(t.players)} sample="players found on Wikipedia" />
            <Stat label="No contradiction" value={share(t.careers - t.disagree, t.careers)} sample={`${int(t.careers - t.disagree)} of ${int(t.careers)} format careers`} />
            <Stat label="Last checked" value={q.checkedAt ? date(q.checkedAt.slice(0, 10)) : "Not recorded"} sample="checked at every refresh" />
          </StatGrid>

          {q.checks?.length ? (
            <Section
              id="checks"
              title="Checked at every refresh"
              sub="Totals, averages and records are worked out again from the innings and matches behind them and compared with what the site shows. If one of our own sums is wrong, the refresh stops and the site keeps its last good data."
            >
              <Checks checks={q.checks} />
            </Section>
          ) : null}

          {q.records ? (
            <Section
              id="careers"
              title="Career records against Wikipedia"
              sub="Cricsheet does not have every match, so a total from it can be too low. Each player's international figures are compared, format by format, with the career table in their English Wikipedia article. Players are matched by ESPNcricinfo id, never by name."
            >
              <Records records={q.records} />
            </Section>
          ) : null}

          {q.coverage ? (
            <Section
              id="coverage"
              title="Matches we have, and matches we don't"
              sub="Official matches are numbered, so the gaps in the numbers show how many are missing. Cricsheet withholds every men's match involving Afghanistan, and has no ball-by-ball data for others, mostly older ones."
            >
              <Coverage coverage={q.coverage} />
            </Section>
          ) : null}

          {q.records ? (
            <Section
              id="both-incomplete"
              title="Where both miss matches"
              sub="Each source has matches the other lacks: an article may be some months old, and Cricsheet withholds some matches. A career total only grows, so the site shows the higher figure. These players' true totals can be higher still."
            >
              <Disagreements rows={q.records.disagreements.filter((d) => d.status === "mixed")} what="Careers where both sources miss matches" />
            </Section>
          ) : null}

          {q.records ? (
            <Section
              id="disagreements"
              title="Where the two disagree"
              sub="Missing matches do not explain these differences. Most are a few balls or runs: scoring corrections, or mistakes on Wikipedia. Some may be ours. The site shows our own figures for them, which can be traced to every innings."
            >
              <Disagreements rows={q.records.disagreements.filter((d) => d.status !== "mixed")} what="Careers where our figures and Wikipedia's disagree" />
            </Section>
          ) : null}

          {q.checks?.length ? (
            <Section id="source" title="Slips in the source" sub="Matches where Cricsheet's own ball-by-ball record does not add up to the result it states. They are shown as recorded, not corrected.">
              <SourceSlips checks={q.checks} />
            </Section>
          ) : null}
        </>
      )}

      <Section id="limits" title="What this cannot promise">
        <ul className="max-w-prose list-disc space-y-2 pl-5 leading-relaxed text-muted">
          <li>No source is perfect. Wikipedia is written by volunteers and can lag a few days behind, and Cricsheet corrects its files from time to time.</li>
          <li>Wikipedia&apos;s career table gives matches, runs, wickets, averages, hundreds and best performances. Strike rates, innings and boundaries come only from the ball-by-ball data.</li>
          <li>Strengths, weaknesses, the face to face and strategy use only matches with ball-by-ball data, because nothing else says who bowled to whom.</li>
          <li>Biodata is only partly checked. Debuts, last matches and dates of birth and death that our matches rule out are left out, and a team&apos;s world titles are compared with the finals we have. A height, a birthplace or a captain is as Wikipedia gives it.</li>
        </ul>
        <p className="mt-5 text-sm text-muted">
          Career figures and biodata from Wikipedia are used under{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" className="link">
            CC BY-SA 4.0
          </a>
          ; each profile and team page links the article they came from.{" "}
          <Link href="/method" className="link">
            How everything else is worked out
          </Link>
        </p>
      </Section>
    </div>
  );
}
